import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { config } from '../../config';
import { AuditService } from '../../common/audit.service';
import type { RequestMeta } from '../../common/context';
import { Errors } from '../../common/errors';
import { TokenService } from '../../common/token.service';
import { newId, randomToken, sha256 } from '../../common/util';
import { InjectDb, type Db } from '../../db/database';
import type { ActivateDto, ChangePasswordDto, LoginDto, RegisterDto } from './auth.dto';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
export const ARGON = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

const sqlTs = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class AuthService {
  constructor(@InjectDb() private readonly db: Db, private readonly tokens: TokenService, private readonly audit: AuditService) {}

  /**
   * Cadastro aberto desativado: contas nascem pelo administrador do sistema, pelo administrador
   * da família (painel web) ou pelo link de convite da família. Mantido só para responder com
   * uma mensagem clara a versões antigas do app.
   */
  async register(_dto: RegisterDto, _meta: RequestMeta): Promise<never> {
    throw Errors.forbidden('O cadastro é feito por quem administra a família. Peça um convite.', 'REGISTRATION_CLOSED');
  }

  /** Cria a conta (usado pelo convite da família); a participação é responsabilidade de quem chama. */
  async createAccount(dto: { name: string; email: string; password: string }, meta: RequestMeta, trx?: Db) {
    const db = trx ?? this.db;
    const email = dto.email.trim().toLowerCase();
    const exists = await db.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst();
    if (exists) throw Errors.conflict('EMAIL_IN_USE', 'Este e-mail já está cadastrado. Entre com ele e aceite o convite.');
    const id = newId();
    await db
      .insertInto('users')
      .values({ id, email, name: dto.name.trim(), password_hash: await argon2.hash(dto.password, ARGON) })
      .execute();
    await this.audit.log({ actorUserId: id, action: 'user.register', entityType: 'user', entityId: id, meta }, db);
    return id;
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst();
    // Mesmo tempo de resposta para e-mail inexistente (evita enumeração de usuários)
    if (!user) {
      await argon2.hash(dto.password, ARGON);
      throw Errors.unauthorized('INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }
    if (user.status === 'PENDING') {
      throw Errors.forbidden('Sua conta ainda não foi ativada. Use o link de ativação que você recebeu.', 'USER_PENDING');
    }
    if (user.status !== 'ACTIVE') throw Errors.forbidden('Usuário bloqueado.', 'USER_BLOCKED');
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw Errors.locked('Muitas tentativas. Tente novamente em alguns minutos.');
    }
    if (!(await argon2.verify(user.password_hash, dto.password))) {
      const failed = user.failed_logins + 1;
      await this.db
        .updateTable('users')
        .set({
          failed_logins: failed >= MAX_FAILED ? 0 : failed,
          locked_until: failed >= MAX_FAILED ? sqlTs(new Date(Date.now() + LOCK_MINUTES * 60_000)) : null,
        })
        .where('id', '=', user.id)
        .execute();
      await this.audit.log({ actorUserId: user.id, action: 'auth.login_failed', entityType: 'user', entityId: user.id, meta });
      throw Errors.unauthorized('INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }
    await this.db.updateTable('users').set({ failed_logins: 0, locked_until: null, last_login_at: sqlTs(new Date()) }).where('id', '=', user.id).execute();
    await this.audit.log({ actorUserId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, meta });
    return this.issueSession(user.id, dto.client ?? 'ANDROID', dto.deviceId ?? null);
  }

  /** Rotação: cada refresh só vale uma vez. Reuso de token já rotacionado revoga a cadeia inteira. */
  async refresh(refreshToken: string) {
    const row = await this.db
      .selectFrom('refresh_tokens')
      .selectAll()
      .where('token_hash', '=', sha256(refreshToken))
      .executeTakeFirst();
    if (!row) throw Errors.unauthorized('REFRESH_INVALID', 'Sessão inválida. Entre novamente.');
    if (row.revoked_at) {
      await this.revokeChain(row.chain_id);
      await this.audit.log({ actorUserId: row.user_id, action: 'auth.refresh_reuse_detected', entityType: 'refresh_token', entityId: row.id });
      throw Errors.unauthorized('REFRESH_REUSED', 'Sessão encerrada por segurança. Entre novamente.');
    }
    if (new Date(row.expires_at) < new Date()) throw Errors.unauthorized('REFRESH_EXPIRED', 'Sessão expirada. Entre novamente.');
    const user = await this.db.selectFrom('users').select(['id', 'status']).where('id', '=', row.user_id).executeTakeFirst();
    if (!user || user.status !== 'ACTIVE') throw Errors.unauthorized('REFRESH_INVALID', 'Sessão inválida.');

    const next = await this.createRefresh(row.user_id, row.client, row.device_id, row.chain_id);
    const upd = await this.db
      .updateTable('refresh_tokens')
      .set({ revoked_at: sqlTs(new Date()), replaced_by: next.id })
      .where('id', '=', row.id)
      .where('revoked_at', 'is', null)
      .executeTakeFirst();
    if (Number(upd.numUpdatedRows) === 0) {
      // Corrida: outro refresh simultâneo venceu; trata como reuso
      await this.revokeChain(row.chain_id);
      throw Errors.unauthorized('REFRESH_REUSED', 'Sessão encerrada por segurança. Entre novamente.');
    }
    await this.assertClientAllowed(row.user_id, row.client);
    const u = await this.db.selectFrom('users').select(['email', 'must_change_password']).where('id', '=', row.user_id).executeTakeFirstOrThrow();
    return {
      accessToken: await this.tokens.signAccess({ id: row.user_id, email: u.email, mustChangePassword: u.must_change_password, client: row.client }),
      accessTokenExpiresIn: config.jwt.accessTtl,
      refreshToken: next.token,
    };
  }

  /** Troca a senha (voluntária ou obrigatória). Encerra as outras sessões e devolve uma sessão nova. */
  async changePassword(userId: string, dto: ChangePasswordDto, meta: RequestMeta) {
    const user = await this.db.selectFrom('users').select(['id', 'password_hash']).where('id', '=', userId).executeTakeFirst();
    if (!user) throw Errors.unauthorized();
    if (!(await argon2.verify(user.password_hash, dto.currentPassword))) {
      throw Errors.badRequest('INVALID_CURRENT_PASSWORD', 'A senha atual está incorreta.');
    }
    if (dto.currentPassword === dto.newPassword) throw Errors.badRequest('SAME_PASSWORD', 'A nova senha precisa ser diferente da atual.');
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('users')
        .set({ password_hash: await argon2.hash(dto.newPassword, ARGON), must_change_password: false, failed_logins: 0, locked_until: null })
        .where('id', '=', userId)
        .execute();
      // Quem tinha a senha antiga perde o acesso em todos os aparelhos
      await trx.updateTable('refresh_tokens').set({ revoked_at: sqlTs(new Date()) }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
      await this.audit.log({ actorUserId: userId, action: 'user.password_change', entityType: 'user', entityId: userId, meta }, trx);
    });
    return this.issueSession(userId, dto.client ?? 'ANDROID', null);
  }

  /** Dados mostrados na tela de ativação (nome e e-mail), sem consumir o token. */
  async activationInfo(token: string) {
    const { user } = await this.findActivation(token);
    return { name: user.name, email: user.email };
  }

  /** O usuário criado pelo admin define a própria senha e já entra. O token vale uma vez. */
  async activate(dto: ActivateDto, meta: RequestMeta) {
    const { row, user } = await this.findActivation(dto.token);
    await this.db.transaction().execute(async (trx) => {
      const used = await trx
        .updateTable('user_tokens')
        .set({ used_at: sqlTs(new Date()) })
        .where('id', '=', row.id)
        .where('used_at', 'is', null)
        .executeTakeFirst();
      if (Number(used.numUpdatedRows) === 0) throw Errors.notFound('Link de ativação');
      await trx
        .updateTable('users')
        .set({
          password_hash: await argon2.hash(dto.password, ARGON),
          status: 'ACTIVE',
          email_verified_at: sqlTs(new Date()),
          must_change_password: false,
          failed_logins: 0,
          locked_until: null,
          last_login_at: sqlTs(new Date()),
        })
        .where('id', '=', user.id)
        .execute();
      await this.audit.log({ actorUserId: user.id, action: 'user.activate', entityType: 'user', entityId: user.id, meta }, trx);
    });
    return this.issueSession(user.id, dto.client ?? 'ANDROID', null);
  }

  private async findActivation(token: string) {
    const row = await this.db
      .selectFrom('user_tokens')
      .selectAll()
      .where('token_hash', '=', sha256(token))
      .where('purpose', '=', 'ACTIVATION')
      .executeTakeFirst();
    if (!row || row.used_at) throw Errors.notFound('Link de ativação');
    if (new Date(row.expires_at) < new Date()) {
      throw Errors.unprocessable('ACTIVATION_EXPIRED', 'Este link de ativação expirou. Peça um novo ao administrador.');
    }
    const user = await this.db.selectFrom('users').select(['id', 'name', 'email', 'status']).where('id', '=', row.user_id).executeTakeFirst();
    if (!user || user.status !== 'PENDING') throw Errors.notFound('Link de ativação');
    return { row, user };
  }

  async logout(refreshToken: string) {
    const row = await this.db.selectFrom('refresh_tokens').select(['chain_id']).where('token_hash', '=', sha256(refreshToken)).executeTakeFirst();
    if (row) await this.revokeChain(row.chain_id);
  }

  private async revokeChain(chainId: string) {
    await this.db
      .updateTable('refresh_tokens')
      .set({ revoked_at: sqlTs(new Date()) })
      .where('chain_id', '=', chainId)
      .where('revoked_at', 'is', null)
      .execute();
  }

  private async createRefresh(userId: string, client: 'ANDROID' | 'WEB', deviceId: string | null, chainId?: string) {
    const token = `rt_${randomToken(32)}`;
    const id = newId();
    await this.db
      .insertInto('refresh_tokens')
      .values({
        id,
        user_id: userId,
        token_hash: sha256(token),
        chain_id: chainId ?? id,
        client,
        device_id: deviceId,
        expires_at: sqlTs(new Date(Date.now() + config.jwt.refreshTtlDays * 86_400_000)),
      })
      .execute();
    return { id, token };
  }

  /** O leitor da família só entra pelo painel web (decisão de produto). */
  private async assertClientAllowed(userId: string, client: 'ANDROID' | 'WEB') {
    if (client === 'WEB') return;
    const viewer = await this.db
      .selectFrom('family_members')
      .select('role')
      .where('user_id', '=', userId)
      .where('status', '=', 'ACTIVE')
      .where('role', '=', 'VIEWER')
      .executeTakeFirst();
    if (viewer) throw Errors.forbidden('O acesso de leitor é pelo painel web. Entre pelo navegador.', 'VIEWER_WEB_ONLY');
  }

  async issueSession(userId: string, client: 'ANDROID' | 'WEB', deviceId: string | null) {
    await this.assertClientAllowed(userId, client);
    const u = await this.db
      .selectFrom('users')
      .select(['id', 'name', 'email', 'is_admin', 'must_change_password'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    const user = { id: u.id, name: u.name, email: u.email, isAdmin: u.is_admin, mustChangePassword: u.must_change_password };
    const refresh = await this.createRefresh(userId, client, deviceId);
    const families = await this.db
      .selectFrom('family_members as m')
      .innerJoin('families as f', 'f.id', 'm.family_id')
      .select(['f.id', 'f.name', 'm.role'])
      .where('m.user_id', '=', userId)
      .where('m.status', '=', 'ACTIVE')
      .where('f.deleted_at', 'is', null)
      .orderBy('f.name')
      .execute();
    return {
      accessToken: await this.tokens.signAccess({ id: user.id, email: user.email, mustChangePassword: user.mustChangePassword, client }),
      accessTokenExpiresIn: config.jwt.accessTtl,
      refreshToken: refresh.token,
      user,
      families,
    };
  }
}
