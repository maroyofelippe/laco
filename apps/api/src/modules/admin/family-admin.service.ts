import { Injectable, Logger } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuditService } from '../../common/audit.service';
import type { RequestMeta } from '../../common/context';
import { Errors } from '../../common/errors';
import { StorageService } from '../../common/storage.service';
import { randomToken } from '../../common/util';
import { InjectDb, type Db } from '../../db/database';
import { ARGON } from '../auth/auth.service';

const sqlTs = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

/**
 * Ciclo de vida das famílias, só para o administrador do sistema:
 * listar (sem dados financeiros), excluir definitivamente e resetar os dados.
 * As duas operações destrutivas exigem que o nome da família seja digitado de novo.
 */
@Injectable()
export class FamilyAdminService {
  private readonly logger = new Logger('FamilyAdmin');
  constructor(@InjectDb() private readonly db: Db, private readonly audit: AuditService, private readonly storage: StorageService) {}

  /** Famílias com quantidade de pessoas e quem administra (nada de lançamentos ou valores). */
  async list() {
    const families = await this.db
      .selectFrom('families as f')
      .select(['f.id', 'f.name', 'f.created_at as createdAt', 'f.data_reset_at as dataResetAt'])
      .select((eb) => eb.selectFrom('family_members as m').select(eb.fn.countAll<number>().as('n')).whereRef('m.family_id', '=', 'f.id').where('m.status', '=', 'ACTIVE').as('members'))
      .where('f.deleted_at', 'is', null)
      .orderBy('f.name')
      .execute();
    const admins = await this.db
      .selectFrom('family_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select(['m.family_id', 'u.name'])
      .where('m.role', '=', 'ADMIN')
      .where('m.status', '=', 'ACTIVE')
      .execute();
    return families.map((f) => ({ ...f, members: Number(f.members ?? 0), admins: admins.filter((a) => a.family_id === f.id).map((a) => a.name) }));
  }

  async detail(familyId: string) {
    const family = await this.db.selectFrom('families').select(['id', 'name', 'created_at as createdAt', 'data_reset_at as dataResetAt']).where('id', '=', familyId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!family) throw Errors.notFound('Família');
    const members = await this.db
      .selectFrom('family_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select(['u.id as userId', 'u.name', 'u.email', 'u.status as userStatus', 'm.role', 'm.status', 'm.joined_at as joinedAt'])
      .where('m.family_id', '=', familyId)
      .where('m.status', '<>', 'REMOVED')
      .orderBy('m.joined_at')
      .execute();
    return { ...family, members };
  }

  /**
   * Apaga os dados financeiros (lançamentos, contas, cartões, faturas, orçamentos, limites, alertas,
   * importações e anexos). Mantém a família, as pessoas, os convites, as categorias e a auditoria.
   */
  async reset(actorId: string, familyId: string, confirmName: string, meta: RequestMeta) {
    const files = await this.db.transaction().execute(async (trx) => {
      const fam = await this.lockForDestruction(trx, familyId, confirmName);
      const files = await this.purgeFinancialData(trx, familyId);
      await trx.updateTable('families').set({ data_reset_at: sqlTs(new Date()) }).where('id', '=', familyId).execute();
      await this.audit.log({ familyId, actorUserId: actorId, action: 'admin.family_reset', entityType: 'family', entityId: familyId, diff: { name: fam.name, files: files.length }, meta }, trx);
      return files;
    });
    await this.removeDiskFiles(files);
  }

  /**
   * Exclusão definitiva: apaga a família e tudo dela. Quem só participava desta família perde a conta
   * (apagada de vez; ou anonimizada, se ainda houver histórico em outra família).
   */
  async remove(actorId: string, familyId: string, confirmName: string, meta: RequestMeta) {
    const result = await this.db.transaction().execute(async (trx) => {
      const fam = await this.lockForDestruction(trx, familyId, confirmName);
      const memberIds = (await trx.selectFrom('family_members').select('user_id').where('family_id', '=', familyId).execute()).map((m) => m.user_id);
      const files = await this.purgeFinancialData(trx, familyId);
      await trx.deleteFrom('category_rules').where('family_id', '=', familyId).execute();
      await trx.updateTable('categories').set({ parent_id: null }).where('family_id', '=', familyId).execute();
      await trx.deleteFrom('categories').where('family_id', '=', familyId).execute();
      await trx.deleteFrom('family_invitations').where('family_id', '=', familyId).execute();
      await trx.deleteFrom('family_members').where('family_id', '=', familyId).execute();
      await trx.deleteFrom('audit_logs').where('family_id', '=', familyId).execute();
      await trx.deleteFrom('families').where('id', '=', familyId).execute();

      let deletedUsers = 0;
      let anonymizedUsers = 0;
      for (const userId of memberIds) {
        const u = await trx.selectFrom('users').select(['is_admin', 'deleted_at']).where('id', '=', userId).executeTakeFirst();
        if (!u || u.is_admin) continue;
        // Histórico em outra família (participação antiga) segura a conta: só anonimiza
        const elsewhere = await trx.selectFrom('family_members').select('family_id').where('user_id', '=', userId).executeTakeFirst();
        if (elsewhere) {
          if (u.deleted_at) continue;
          await this.anonymize(trx, userId);
          anonymizedUsers++;
          continue;
        }
        await trx.updateTable('families').set({ created_by: actorId }).where('created_by', '=', userId).execute();
        await trx.updateTable('family_invitations').set({ invited_by: actorId }).where('invited_by', '=', userId).execute();
        await trx.deleteFrom('alert_receipts').where('user_id', '=', userId).execute();
        await trx.deleteFrom('idempotency_keys').where('user_id', '=', userId).execute();
        await trx.deleteFrom('users').where('id', '=', userId).execute(); // aparelhos, sessões e links saem em cascata
        deletedUsers++;
      }
      await this.audit.log(
        { familyId: null, actorUserId: actorId, action: 'admin.family_delete', entityType: 'family', entityId: familyId, diff: { name: fam.name, deletedUsers, anonymizedUsers, files: files.length }, meta },
        trx,
      );
      return { files, deletedUsers, anonymizedUsers };
    });
    await this.removeDiskFiles(result.files);
    return { deletedUsers: result.deletedUsers, anonymizedUsers: result.anonymizedUsers };
  }

  private async lockForDestruction(trx: Db, familyId: string, confirmName: string) {
    const fam = await trx.selectFrom('families').select(['id', 'name']).where('id', '=', familyId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!fam) throw Errors.notFound('Família');
    if ((confirmName ?? '').trim() !== fam.name.trim()) {
      throw Errors.unprocessable('CONFIRMATION_MISMATCH', 'Para confirmar, digite o nome da família exatamente como aparece.');
    }
    return fam;
  }

  /** Remove os dados financeiros na ordem das chaves estrangeiras; devolve os arquivos em disco a apagar. */
  private async purgeFinancialData(trx: Db, familyId: string) {
    const files = await trx.selectFrom('files').select(['storage_bucket', 'storage_key']).where('family_id', '=', familyId).execute();
    const del = (t: Parameters<Db['deleteFrom']>[0]) => trx.deleteFrom(t as 'transactions').where('family_id', '=', familyId).execute();
    await del('transaction_attachments');
    await del('import_items');
    await del('import_batches');
    await trx.deleteFrom('alert_receipts').where('alert_id', 'in', (eb) => eb.selectFrom('alerts').select('id').where('family_id', '=', familyId)).execute();
    await del('alerts');
    await del('transactions');
    await del('installment_plans');
    await del('recurrence_rules');
    await del('card_statements');
    await del('member_resource_permissions');
    await del('credit_cards');
    await del('accounts');
    await del('budgets');
    await del('spending_limits');
    await del('files');
    const dbKeys = files.filter((f) => f.storage_bucket === 'db').map((f) => f.storage_key);
    if (dbKeys.length) await trx.deleteFrom('file_blobs').where('storage_key', 'in', dbKeys).execute();
    return files.filter((f) => f.storage_bucket !== 'db');
  }

  /** Arquivos em disco só saem depois do commit (se a transação falhar, continuam lá). */
  private async removeDiskFiles(files: { storage_bucket: string; storage_key: string }[]) {
    for (const f of files) {
      await this.storage.remove(f.storage_bucket, f.storage_key).catch((err) => this.logger.warn({ err }, `Arquivo ${f.storage_key} não pôde ser apagado`));
    }
  }

  private async anonymize(trx: Db, userId: string) {
    const now = sqlTs(new Date());
    await trx.updateTable('refresh_tokens').set({ revoked_at: now }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
    await trx.deleteFrom('devices').where('user_id', '=', userId).execute();
    await trx.deleteFrom('user_tokens').where('user_id', '=', userId).execute();
    await trx
      .updateTable('users')
      .set({ status: 'BLOCKED', email: `removido+${userId}@laco.invalid`, password_hash: await argon2.hash(randomToken(32), ARGON), deleted_at: now })
      .where('id', '=', userId)
      .execute();
  }
}
