import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as argon2 from 'argon2';
import { config } from '../../config';
import { AuditService } from '../../common/audit.service';
import type { RequestMeta } from '../../common/context';
import { ONLINE_WINDOW_MS } from '../../common/presence.service';
import { Errors } from '../../common/errors';
import { newId, randomToken, sha256 } from '../../common/util';
import { InjectDb, type Db } from '../../db/database';
import { ARGON } from '../auth/auth.service';
import { FamiliesService } from '../families/families.service';
import type { CreateUserDto } from './admin.controller';

const sqlTs = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class AdminService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Admin');
  constructor(@InjectDb() private readonly db: Db, private readonly audit: AuditService, private readonly families: FamiliesService) {}

  /** Garante o administrador inicial (ADMIN_EMAIL / ADMIN_PASSWORD). Nunca altera a senha de quem já existe. */
  async onApplicationBootstrap() {
    const { email, name, password } = config.admin;
    if (!email || config.isTest) return;
    try {
      const user = await this.db.selectFrom('users').select(['id', 'is_admin']).where('email', '=', email).executeTakeFirst();
      if (user) {
        if (!user.is_admin) {
          const member = await this.db.selectFrom('family_members').select('family_id').where('user_id', '=', user.id).where('status', '<>', 'REMOVED').executeTakeFirst();
          if (member) {
            this.logger.warn(`ADMIN_EMAIL=${email} participa de uma família e não pode ser administrador do sistema: use uma conta própria`);
            return;
          }
          await this.db.updateTable('users').set({ is_admin: true }).where('id', '=', user.id).execute();
          this.logger.log(`${email} promovido a administrador do sistema`);
        }
        return;
      }
      if (!password) {
        this.logger.warn(`ADMIN_EMAIL=${email} não existe e ADMIN_PASSWORD está vazia: administrador não criado`);
        return;
      }
      const id = newId();
      await this.db
        .insertInto('users')
        .values({
          id,
          email,
          name,
          password_hash: await argon2.hash(password, ARGON),
          email_verified_at: sqlTs(new Date()),
          is_admin: true,
          must_change_password: true,
        })
        .execute();
      await this.audit.log({ actorUserId: id, action: 'user.bootstrap_admin', entityType: 'user', entityId: id });
      this.logger.log(`Administrador inicial ${email} criado (troca de senha obrigatória no primeiro acesso)`);
    } catch (err) {
      // Banco ainda sem a migração 002, por exemplo: a API sobe mesmo assim
      this.logger.error({ err }, 'Não foi possível garantir o administrador inicial');
    }
  }

  async listUsers() {
    const users = await this.db
      .selectFrom('users as u')
      .select([
        'u.id', 'u.name', 'u.email', 'u.status', 'u.is_admin as isAdmin', 'u.must_change_password as mustChangePassword',
        'u.created_at as createdAt', 'u.last_login_at as lastLoginAt', 'u.last_seen_at as lastSeenAt',
      ])
      .where('u.deleted_at', 'is', null)
      .orderBy('u.created_at', 'desc')
      .limit(500)
      .execute();
    const tokens = await this.db
      .selectFrom('user_tokens')
      .select(['user_id', 'expires_at'])
      .where('purpose', '=', 'ACTIVATION')
      .where('used_at', 'is', null)
      .execute();
    const expires = new Map(tokens.map((t) => [t.user_id, t.expires_at]));
    const onlineSince = Date.now() - ONLINE_WINDOW_MS;
    return users.map((u) => ({
      ...u,
      online: u.status === 'ACTIVE' && !!u.lastSeenAt && new Date(u.lastSeenAt).getTime() >= onlineSince,
      activationExpiresAt: u.status === 'PENDING' ? (expires.get(u.id) ?? null) : null,
    }));
  }

  listFamilies() {
    return this.db.selectFrom('families').select(['id', 'name']).where('deleted_at', 'is', null).orderBy('name').execute();
  }

  async createUser(actorId: string, dto: CreateUserDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();
    const exists = await this.db.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst();
    if (exists) throw Errors.conflict('EMAIL_IN_USE', 'Este e-mail já está cadastrado.');
    if (dto.familyId) {
      const fam = await this.db.selectFrom('families').select('id').where('id', '=', dto.familyId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!fam) throw Errors.notFound('Família');
    }
    const id = newId();
    const token = `act_${randomToken(32)}`;
    const expiresAt = new Date(Date.now() + config.activationDays * 86_400_000);
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('users')
        .values({
          id,
          email,
          name: dto.name.trim(),
          // Senha inutilizável até a ativação: ninguém conhece este valor
          password_hash: await argon2.hash(randomToken(32), ARGON),
          status: 'PENDING',
        })
        .execute();
      if (dto.familyId) await this.families.addMemberInTx(trx, dto.familyId, id, dto.role ?? 'MEMBER');
      await trx
        .insertInto('user_tokens')
        .values({ id: newId(), user_id: id, purpose: 'ACTIVATION', token_hash: sha256(token), expires_at: sqlTs(expiresAt), created_by: actorId })
        .execute();
      await this.audit.log(
        { familyId: dto.familyId ?? null, actorUserId: actorId, action: 'admin.user_create', entityType: 'user', entityId: id, diff: { email, familyId: dto.familyId, role: dto.familyId ? (dto.role ?? 'MEMBER') : undefined }, meta },
        trx,
      );
    });
    return { id, name: dto.name.trim(), email, status: 'PENDING', activationUrl: this.link(token), activationExpiresAt: expiresAt.toISOString() };
  }

  async newActivationLink(actorId: string, userId: string, meta: RequestMeta) {
    const user = await this.db.selectFrom('users').select(['id', 'name', 'email', 'status']).where('id', '=', userId).executeTakeFirst();
    if (!user) throw Errors.notFound('Usuário');
    if (user.status !== 'PENDING') throw Errors.unprocessable('USER_ALREADY_ACTIVE', 'Esta conta já foi ativada.');
    const token = `act_${randomToken(32)}`;
    const expiresAt = new Date(Date.now() + config.activationDays * 86_400_000);
    await this.db.transaction().execute(async (trx) => {
      // Só o link mais recente vale
      await trx.deleteFrom('user_tokens').where('user_id', '=', userId).where('purpose', '=', 'ACTIVATION').where('used_at', 'is', null).execute();
      await trx
        .insertInto('user_tokens')
        .values({ id: newId(), user_id: userId, purpose: 'ACTIVATION', token_hash: sha256(token), expires_at: sqlTs(expiresAt), created_by: actorId })
        .execute();
      await this.audit.log({ actorUserId: actorId, action: 'admin.activation_link', entityType: 'user', entityId: userId, meta }, trx);
    });
    return { id: user.id, name: user.name, email: user.email, status: user.status, activationUrl: this.link(token), activationExpiresAt: expiresAt.toISOString() };
  }

  async setBlocked(actorId: string, userId: string, blocked: boolean, meta: RequestMeta) {
    if (actorId === userId) throw Errors.unprocessable('CANNOT_BLOCK_SELF', 'Você não pode bloquear a própria conta.');
    const user = await this.db.selectFrom('users').select(['status', 'deleted_at']).where('id', '=', userId).executeTakeFirst();
    if (!user || user.deleted_at) throw Errors.notFound('Usuário');
    if (blocked && user.status !== 'ACTIVE') throw Errors.unprocessable('INVALID_STATUS', 'Só contas ativas podem ser bloqueadas.');
    if (!blocked && user.status !== 'BLOCKED') throw Errors.unprocessable('INVALID_STATUS', 'Esta conta não está bloqueada.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ status: blocked ? 'BLOCKED' : 'ACTIVE', failed_logins: 0, locked_until: null }).where('id', '=', userId).execute();
      if (blocked) {
        await trx.updateTable('refresh_tokens').set({ revoked_at: sqlTs(new Date()) }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
      }
      await this.audit.log({ actorUserId: actorId, action: blocked ? 'admin.user_block' : 'admin.user_unblock', entityType: 'user', entityId: userId, meta }, trx);
    });
  }

  /**
   * Conta pendente: apagada de vez. Conta com uso: remoção lógica — sai das famílias, perde o acesso,
   * libera o e-mail para um novo cadastro e mantém o nome no histórico (lançamentos, auditoria).
   */
  async removeUser(actorId: string, userId: string, meta: RequestMeta) {
    if (actorId === userId) throw Errors.unprocessable('CANNOT_REMOVE_SELF', 'Você não pode remover a própria conta.');
    const user = await this.db.selectFrom('users').select(['status', 'email', 'name', 'deleted_at']).where('id', '=', userId).executeTakeFirst();
    if (!user || user.deleted_at) throw Errors.notFound('Usuário');

    if (user.status === 'PENDING') {
      await this.db.transaction().execute(async (trx) => {
        await trx.deleteFrom('family_members').where('user_id', '=', userId).execute();
        await trx.deleteFrom('users').where('id', '=', userId).execute();
        await this.audit.log({ actorUserId: actorId, action: 'admin.user_delete', entityType: 'user', entityId: userId, diff: { email: user.email }, meta }, trx);
      });
      return;
    }

    // Família com outras pessoas não pode ficar sem administrador
    const orphan = await this.db
      .selectFrom('family_members as m')
      .innerJoin('families as f', 'f.id', 'm.family_id')
      .select('f.name')
      .where('m.user_id', '=', userId)
      .where('m.role', '=', 'ADMIN')
      .where('m.status', '=', 'ACTIVE')
      .where('f.deleted_at', 'is', null)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom('family_members as o').select('o.user_id').whereRef('o.family_id', '=', 'm.family_id').where('o.role', '=', 'ADMIN').where('o.status', '=', 'ACTIVE').where('o.user_id', '<>', userId))),
      )
      .where(({ exists, selectFrom }) =>
        exists(selectFrom('family_members as x').select('x.user_id').whereRef('x.family_id', '=', 'm.family_id').where('x.status', '=', 'ACTIVE').where('x.user_id', '<>', userId)),
      )
      .executeTakeFirst();
    if (orphan) {
      throw Errors.unprocessable('LAST_ADMIN', `${user.name} é o único administrador da família "${orphan.name}". Defina outro administrador antes de remover.`);
    }

    const now = sqlTs(new Date());
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('family_members').set({ status: 'REMOVED' }).where('user_id', '=', userId).execute();
      await trx.updateTable('refresh_tokens').set({ revoked_at: now }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
      await trx.deleteFrom('devices').where('user_id', '=', userId).execute();
      await trx.deleteFrom('user_tokens').where('user_id', '=', userId).execute();
      await trx
        .updateTable('users')
        .set({
          status: 'BLOCKED',
          is_admin: false,
          email: `removido+${userId}@laco.invalid`,
          password_hash: await argon2.hash(randomToken(32), ARGON),
          deleted_at: now,
        })
        .where('id', '=', userId)
        .execute();
      await this.audit.log({ actorUserId: actorId, action: 'admin.user_remove', entityType: 'user', entityId: userId, diff: { email: user.email }, meta }, trx);
    });
  }

  private link(token: string) {
    return `${config.webUrl}/ativar?token=${encodeURIComponent(token)}`;
  }
}
