import { Injectable, Logger } from '@nestjs/common';
import { config } from '../../config';
import { AuditService } from '../../common/audit.service';
import { atLeast, MAX_FAMILY_ADMINS, type AuthUser, type Client, type FamilyContext, type RequestMeta } from '../../common/context';
import { Errors } from '../../common/errors';
import { newId, randomToken, sha256 } from '../../common/util';
import { InjectDb, type Db } from '../../db/database';
import { withoutFamilyScope } from '../../db/scope';
import type { Role } from '../../db/types';
import { AuthService } from '../auth/auth.service';
import { DEFAULT_CATEGORIES } from './default-categories';
import type { CreateInvitationDto, InvitationSignupDto, SetPermissionsDto, UpdateMemberDto } from './families.dto';

const INVITE_DAYS = 7;
const sqlTs = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class FamiliesService {
  private readonly logger = new Logger('Families');
  constructor(@InjectDb() private readonly db: Db, private readonly audit: AuditService, private readonly auth: AuthService) {}

  /** Criação livre de família foi desativada: quem cria é o administrador do sistema (/admin/families). */
  create(): never {
    throw Errors.forbidden('Famílias são criadas pelo administrador do sistema.', 'FAMILY_CREATION_RESTRICTED');
  }

  /** Cria a família com as categorias padrão, sem membros (usado pelo administrador do sistema). */
  async createBySystemAdmin(actorId: string, name: string, meta: RequestMeta) {
    const familyId = newId();
    await this.db.transaction().execute(async (trx) => {
      await trx.insertInto('families').values({ id: familyId, name: name.trim(), created_by: actorId }).execute();
      for (const c of DEFAULT_CATEGORIES) {
        const parentId = newId();
        await trx
          .insertInto('categories')
          .values({ id: parentId, family_id: familyId, name: c.name, kind: c.kind, icon: c.icon, color: c.color, is_system: !!c.system, is_active: true })
          .execute();
        for (const child of c.children ?? []) {
          await trx
            .insertInto('categories')
            .values({ id: newId(), family_id: familyId, parent_id: parentId, name: child, kind: c.kind, color: c.color, is_system: false, is_active: true })
            .execute();
        }
      }
      await this.audit.log({ familyId, actorUserId: actorId, action: 'family.create', entityType: 'family', entityId: familyId, diff: { name }, meta }, trx);
    });
    return { id: familyId, name: name.trim() };
  }

  /** Inclui uma pessoa já cadastrada na família (administrador do sistema). */
  async addExistingUser(actorId: string, familyId: string, userId: string, role: Role, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      await this.addMemberInTx(trx, familyId, userId, role);
      await this.audit.log({ familyId, actorUserId: actorId, action: 'admin.member_add', entityType: 'member', entityId: userId, diff: { role }, meta }, trx);
    });
  }

  async get(ctx: FamilyContext) {
    const fam = await this.db
      .selectFrom('families')
      .select(['id', 'name', 'currency', 'timezone', 'created_at as createdAt'])
      .where('id', '=', ctx.familyId)
      .executeTakeFirstOrThrow();
    const members = await this.db
      .selectFrom('family_members')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('family_id', '=', ctx.familyId)
      .where('status', '=', 'ACTIVE')
      .executeTakeFirstOrThrow();
    return { ...fam, myRole: ctx.role, activeMembers: Number(members.n) };
  }

  async update(ctx: FamilyContext, name: string | undefined, meta: RequestMeta) {
    if (name) {
      await this.db.updateTable('families').set({ name: name.trim() }).where('id', '=', ctx.familyId).execute();
      await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: 'family.update', entityType: 'family', entityId: ctx.familyId, diff: { name }, meta });
    }
    return this.get(ctx);
  }

  listMembers(ctx: FamilyContext) {
    return this.db
      .selectFrom('family_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select(['u.id as userId', 'u.name', 'u.email', 'm.display_name as displayName', 'm.role', 'm.status', 'm.joined_at as joinedAt'])
      .where('m.family_id', '=', ctx.familyId)
      .where('m.status', '<>', 'REMOVED')
      .orderBy('m.joined_at')
      .execute();
  }

  async updateMember(ctx: FamilyContext, userId: string, dto: UpdateMemberDto, meta: RequestMeta) {
    const target = await this.member(ctx.familyId, userId);
    this.assertCanManage(ctx, userId, target.role);
    await this.db.transaction().execute(async (trx) => {
      await this.lockFamily(trx, ctx.familyId);
      if (dto.role === 'ADMIN' && target.role !== 'ADMIN') await this.assertAdminSlot(trx, ctx.familyId);
      await trx
        .updateTable('family_members')
        .set({
          ...(dto.role ? { role: dto.role } : {}),
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.displayName !== undefined ? { display_name: dto.displayName } : {}),
        })
        .where('family_id', '=', ctx.familyId)
        .where('user_id', '=', userId)
        .execute();
      await this.assertHasAdmin(trx, ctx.familyId);
      await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: 'member.update', entityType: 'member', entityId: userId, diff: { before: { role: target.role, status: target.status }, after: dto }, meta }, trx);
    });
    return (await this.listMembers(ctx)).find((m) => m.userId === userId);
  }

  async removeMember(ctx: FamilyContext, userId: string, meta: RequestMeta) {
    const target = await this.member(ctx.familyId, userId);
    const leaving = userId === ctx.userId;
    if (!leaving) {
      if (!atLeast(ctx.role, 'ADMIN')) throw Errors.forbidden();
      this.assertCanManage(ctx, userId, target.role);
    }
    await this.db.transaction().execute(async (trx) => {
      await this.lockFamily(trx, ctx.familyId);
      await trx.updateTable('family_members').set({ status: 'REMOVED' }).where('family_id', '=', ctx.familyId).where('user_id', '=', userId).execute();
      await trx.deleteFrom('member_resource_permissions').where('family_id', '=', ctx.familyId).where('user_id', '=', userId).execute();
      await this.assertHasAdmin(trx, ctx.familyId);
      await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: leaving ? 'member.leave' : 'member.remove', entityType: 'member', entityId: userId, meta }, trx);
    });
  }

  async getPermissions(ctx: FamilyContext, userId: string) {
    await this.member(ctx.familyId, userId);
    return this.db
      .selectFrom('member_resource_permissions')
      .select(['resource_type as resourceType', 'resource_id as resourceId', 'access'])
      .where('family_id', '=', ctx.familyId)
      .where('user_id', '=', userId)
      .execute();
  }

  async setPermissions(ctx: FamilyContext, userId: string, dto: SetPermissionsDto, meta: RequestMeta) {
    await this.member(ctx.familyId, userId);
    const accIds = dto.items.filter((i) => i.resourceType === 'ACCOUNT').map((i) => i.resourceId);
    const cardIds = dto.items.filter((i) => i.resourceType === 'CARD').map((i) => i.resourceId);
    // resource_id não tem FK (aponta para duas tabelas): valida pertencimento à família aqui
    if (accIds.length) {
      const n = await this.db.selectFrom('accounts').select('id').where('family_id', '=', ctx.familyId).where('id', 'in', accIds).execute();
      if (n.length !== new Set(accIds).size) throw Errors.unprocessable('INVALID_REFERENCE', 'Conta inexistente nesta família.');
    }
    if (cardIds.length) {
      const n = await this.db.selectFrom('credit_cards').select('id').where('family_id', '=', ctx.familyId).where('id', 'in', cardIds).execute();
      if (n.length !== new Set(cardIds).size) throw Errors.unprocessable('INVALID_REFERENCE', 'Cartão inexistente nesta família.');
    }
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('member_resource_permissions').where('family_id', '=', ctx.familyId).where('user_id', '=', userId).execute();
      if (dto.items.length) {
        await trx
          .insertInto('member_resource_permissions')
          .values(dto.items.map((i) => ({ family_id: ctx.familyId, user_id: userId, resource_type: i.resourceType, resource_id: i.resourceId, access: i.access })))
          .execute();
      }
      await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: 'member.permissions', entityType: 'member', entityId: userId, diff: dto.items, meta }, trx);
    });
    return this.getPermissions(ctx, userId);
  }

  // ------------------------------------------------------------- Convites
  async invite(ctx: FamilyContext, dto: CreateInvitationDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();
    if (dto.role === 'ADMIN') await this.assertAdminSlot(this.db, ctx.familyId);
    const person = await this.db.selectFrom('users').select(['id', 'is_admin']).where('email', '=', email).executeTakeFirst();
    if (person?.is_admin) throw Errors.unprocessable('SYSTEM_ADMIN_NOT_MEMBER', 'O administrador do sistema não participa de famílias.');
    const already = await this.db
      .selectFrom('family_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select('m.user_id')
      .where('m.family_id', '=', ctx.familyId)
      .where('u.email', '=', email)
      .where('m.status', '<>', 'REMOVED')
      .executeTakeFirst();
    if (already) throw Errors.conflict('ALREADY_MEMBER', 'Esta pessoa já faz parte da família.');
    // Olha as outras famílias de propósito: fora do escopo da família (RLS)
    if (person) await withoutFamilyScope(() => this.assertNoOtherFamily(this.db, person.id, ctx.familyId));

    const token = `inv_${randomToken(24)}`;
    const id = newId();
    await this.db.transaction().execute(async (trx) => {
      // Um convite pendente por e-mail: novos convites substituem o anterior
      await trx.updateTable('family_invitations').set({ status: 'REVOKED' as never }).where('family_id', '=', ctx.familyId).where('email', '=', email).where('status', '=', 'PENDING').execute();
      await trx
        .insertInto('family_invitations')
        .values({ id, family_id: ctx.familyId, email, role: dto.role, token_hash: sha256(token), invited_by: ctx.userId, expires_at: sqlTs(new Date(Date.now() + INVITE_DAYS * 86_400_000)) })
        .execute();
      await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: 'invitation.create', entityType: 'invitation', entityId: id, diff: { email, role: dto.role }, meta }, trx);
    });
    // Sem serviço de e-mail: quem convida recebe o link do painel web e o encaminha à pessoa
    const inviteUrl = `${config.webUrl}/convite?token=${encodeURIComponent(token)}`;
    if (!config.isProd) this.logger.log(`Convite para ${email}: ${inviteUrl}`);
    const inv = (await this.listInvitations(ctx)).find((i) => i.id === id)!;
    return config.isProd ? { ...inv, inviteUrl } : { ...inv, inviteUrl, devInviteToken: token, devInviteLink: inviteUrl };
  }

  /** Dados do convite para a página pública do link (quem tem o link é a pessoa convidada). */
  async previewInvitation(token: string) {
    const inv = await this.pendingInvitation(token);
    const fam = await this.db.selectFrom('families').select('name').where('id', '=', inv.family_id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!fam) throw Errors.notFound('Convite');
    const user = await this.db.selectFrom('users').select('id').where('email', '=', inv.email).where('deleted_at', 'is', null).executeTakeFirst();
    return { familyName: fam.name, email: inv.email, role: inv.role, expiresAt: inv.expires_at, hasAccount: !!user };
  }

  listInvitations(ctx: FamilyContext) {
    return this.db
      .selectFrom('family_invitations as i')
      .innerJoin('users as u', 'u.id', 'i.invited_by')
      .select(['i.id', 'i.email', 'i.role', 'i.status', 'i.expires_at as expiresAt', 'i.created_at as createdAt', 'u.name as invitedBy'])
      .where('i.family_id', '=', ctx.familyId)
      .orderBy('i.created_at', 'desc')
      .limit(100)
      .execute();
  }

  async revokeInvitation(ctx: FamilyContext, id: string, meta: RequestMeta) {
    const r = await this.db
      .updateTable('family_invitations')
      .set({ status: 'REVOKED' as never })
      .where('family_id', '=', ctx.familyId)
      .where('id', '=', id)
      .where('status', '=', 'PENDING')
      .executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw Errors.notFound('Convite pendente');
    await this.audit.log({ familyId: ctx.familyId, actorUserId: ctx.userId, action: 'invitation.revoke', entityType: 'invitation', entityId: id, meta });
  }

  /** Aceita o convite com uma conta já existente (o e-mail precisa ser o convidado). */
  async accept(user: AuthUser, token: string, meta: RequestMeta) {
    const inv = await this.pendingInvitation(token);
    if (inv.email !== user.email.toLowerCase()) {
      throw Errors.forbidden('Este convite foi enviado para outro e-mail.', 'INVITATION_EMAIL_MISMATCH');
    }
    await this.db.transaction().execute((trx) => this.join(trx, inv, user.id, meta));
    return this.get({ familyId: inv.family_id, userId: user.id, role: inv.role });
  }

  /**
   * Cria a conta pelo link do convite (sem cadastro aberto, é assim que a pessoa convidada entra).
   * O convite só vale para a família em que foi gerado e para o e-mail convidado.
   */
  async signupByInvitation(dto: InvitationSignupDto, meta: RequestMeta) {
    const inv = await this.pendingInvitation(dto.token);
    const client: Client = dto.client ?? 'WEB';
    if (inv.role === 'VIEWER' && client !== 'WEB') {
      throw Errors.forbidden('O acesso de leitor é pelo painel web. Abra o convite no navegador.', 'VIEWER_WEB_ONLY');
    }
    const userId = await this.db.transaction().execute(async (trx) => {
      const id = await this.auth.createAccount({ name: dto.name, email: inv.email, password: dto.password }, meta, trx);
      await this.join(trx, inv, id, meta);
      return id;
    });
    return this.auth.issueSession(userId, client, null);
  }

  private async pendingInvitation(token: string) {
    const inv = await this.db.selectFrom('family_invitations').selectAll().where('token_hash', '=', sha256(token)).executeTakeFirst();
    if (!inv || inv.status !== 'PENDING') throw Errors.notFound('Convite');
    if (new Date(inv.expires_at) < new Date()) {
      await this.db.updateTable('family_invitations').set({ status: 'EXPIRED' as never }).where('id', '=', inv.id).execute();
      throw Errors.unprocessable('INVITATION_EXPIRED', 'Este convite expirou. Peça um novo.');
    }
    return inv;
  }

  private async join(trx: Db, inv: { id: string; family_id: string; role: Role }, userId: string, meta: RequestMeta) {
    await this.addMemberInTx(trx, inv.family_id, userId, inv.role);
    await trx.updateTable('family_invitations').set({ status: 'ACCEPTED' as never, accepted_by: userId }).where('id', '=', inv.id).execute();
    await this.audit.log({ familyId: inv.family_id, actorUserId: userId, action: 'invitation.accept', entityType: 'invitation', entityId: inv.id, meta }, trx);
  }

  // -------------------------------------------------------------- Regras
  private async member(familyId: string, userId: string) {
    const m = await this.db
      .selectFrom('family_members')
      .select(['role', 'status'])
      .where('family_id', '=', familyId)
      .where('user_id', '=', userId)
      .where('status', '<>', 'REMOVED')
      .executeTakeFirst();
    if (!m) throw Errors.notFound('Membro');
    return m;
  }

  /** O administrador familiar gerencia membros e leitores; outro administrador só o administrador do sistema. */
  private assertCanManage(ctx: FamilyContext, targetUserId: string, targetRole: Role) {
    if (targetRole === 'ADMIN' && targetUserId !== ctx.userId) {
      throw Errors.forbidden('Um administrador da família não altera outro administrador. Fale com o administrador do sistema.', 'ADMIN_PROTECTED');
    }
  }

  /** Administrador do sistema muda o papel de qualquer pessoa da família (inclusive administradores). */
  async adminUpdateMember(actorId: string, familyId: string, userId: string, role: Role, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      await this.lockFamily(trx, familyId);
      const target = await trx.selectFrom('family_members').select('role').where('family_id', '=', familyId).where('user_id', '=', userId).where('status', '<>', 'REMOVED').executeTakeFirst();
      if (!target) throw Errors.notFound('Membro');
      if (role === 'ADMIN' && target.role !== 'ADMIN') await this.assertAdminSlot(trx, familyId);
      await trx.updateTable('family_members').set({ role }).where('family_id', '=', familyId).where('user_id', '=', userId).execute();
      await this.assertHasAdminIfPeople(trx, familyId);
      await this.audit.log({ familyId, actorUserId: actorId, action: 'admin.member_update', entityType: 'member', entityId: userId, diff: { from: target.role, to: role }, meta }, trx);
    });
  }

  /** Administrador do sistema tira uma pessoa da família (o histórico de lançamentos é mantido). */
  async adminRemoveMember(actorId: string, familyId: string, userId: string, meta: RequestMeta) {
    await this.db.transaction().execute(async (trx) => {
      await this.lockFamily(trx, familyId);
      const r = await trx.updateTable('family_members').set({ status: 'REMOVED' }).where('family_id', '=', familyId).where('user_id', '=', userId).where('status', '<>', 'REMOVED').executeTakeFirst();
      if (Number(r.numUpdatedRows) === 0) throw Errors.notFound('Membro');
      await trx.deleteFrom('member_resource_permissions').where('family_id', '=', familyId).where('user_id', '=', userId).execute();
      await this.assertHasAdminIfPeople(trx, familyId);
      await this.audit.log({ familyId, actorUserId: actorId, action: 'admin.member_remove', entityType: 'member', entityId: userId, meta }, trx);
    });
  }

  /** Família com pessoas precisa de um administrador; uma família vazia pode ficar sem nenhum. */
  private async assertHasAdminIfPeople(trx: Db, familyId: string) {
    const someone = await trx.selectFrom('family_members').select('user_id').where('family_id', '=', familyId).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (someone) await this.assertHasAdmin(trx, familyId);
  }

  /** Inclui a pessoa na família dentro de uma transação, aplicando todas as regras de participação. */
  async addMemberInTx(trx: Db, familyId: string, userId: string, role: Role) {
    await this.lockFamily(trx, familyId);
    await this.assertCanJoin(trx, userId, familyId);
    if (role === 'ADMIN') await this.assertAdminSlot(trx, familyId);
    await this.upsertMembership(trx, familyId, userId, role);
  }

  /** Serializa mudanças de participação da mesma família (contagem de administradores). */
  private async lockFamily(trx: Db, familyId: string) {
    const f = await trx.selectFrom('families').select('id').where('id', '=', familyId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!f) throw Errors.notFound('Família');
  }

  private async assertAdminSlot(db: Db, familyId: string) {
    const r = await db
      .selectFrom('family_members')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('family_id', '=', familyId)
      .where('role', '=', 'ADMIN')
      .where('status', '<>', 'REMOVED')
      .executeTakeFirstOrThrow();
    if (Number(r.n) >= MAX_FAMILY_ADMINS) {
      throw Errors.unprocessable('ADMIN_LIMIT', `A família já tem ${MAX_FAMILY_ADMINS} administradores, o máximo permitido.`);
    }
  }

  private async assertHasAdmin(trx: Db, familyId: string) {
    const admin = await trx
      .selectFrom('family_members')
      .select('user_id')
      .where('family_id', '=', familyId)
      .where('role', '=', 'ADMIN')
      .where('status', '=', 'ACTIVE')
      .executeTakeFirst();
    if (!admin) throw Errors.unprocessable('LAST_ADMIN', 'A família precisa de ao menos um administrador ativo.');
  }

  /** Cada pessoa pertence a uma única família (também garantido por índice único no banco). */
  private async assertNoOtherFamily(db: Db, userId: string, familyId: string) {
    const other = await db
      .selectFrom('family_members')
      .select('family_id')
      .where('user_id', '=', userId)
      .where('status', '<>', 'REMOVED')
      .where('family_id', '<>', familyId)
      .executeTakeFirst();
    if (other) throw Errors.conflict('ALREADY_IN_FAMILY', 'Esta pessoa já participa de outra família. Cada pessoa pertence a uma única família.');
  }

  private async assertCanJoin(trx: Db, userId: string, familyId: string) {
    const u = await trx.selectFrom('users').select('is_admin').where('id', '=', userId).executeTakeFirst();
    if (!u) throw Errors.notFound('Usuário');
    if (u.is_admin) throw Errors.unprocessable('SYSTEM_ADMIN_NOT_MEMBER', 'O administrador do sistema não participa de famílias.');
    await this.assertNoOtherFamily(trx, userId, familyId);
    const existing = await trx.selectFrom('family_members').select('status').where('family_id', '=', familyId).where('user_id', '=', userId).executeTakeFirst();
    if (existing && existing.status !== 'REMOVED') throw Errors.conflict('ALREADY_MEMBER', 'Esta pessoa já faz parte desta família.');
  }

  private async upsertMembership(trx: Db, familyId: string, userId: string, role: Role) {
    const existing = await trx.selectFrom('family_members').select('status').where('family_id', '=', familyId).where('user_id', '=', userId).executeTakeFirst();
    if (existing) {
      await trx.updateTable('family_members').set({ status: 'ACTIVE', role }).where('family_id', '=', familyId).where('user_id', '=', userId).execute();
    } else {
      await trx.insertInto('family_members').values({ family_id: familyId, user_id: userId, role }).execute();
    }
  }
}
