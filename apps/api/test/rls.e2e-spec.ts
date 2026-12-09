import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, type Db } from '../src/db/database';
import { newId } from '../src/common/util';
import { runInRequestScope, setFamilyScope, withoutFamilyScope } from '../src/db/scope';
import { FamiliesService } from '../src/modules/families/families.service';
import { api, bootApp, register, setupFamily, type Session } from './helpers';

/** Mesmo papel do banco que a API usa (laco_app), num escopo de família como o do FamilyGuard. */
const inFamily = <T>(familyId: string, fn: () => Promise<T>) =>
  runInRequestScope(() => {
    setFamilyScope(familyId);
    return fn();
  });

describe('Isolamento no banco (RLS)', () => {
  let app: INestApplication;
  let db: Db;
  let fa: Awaited<ReturnType<typeof setupFamily>>;
  let fb: Awaited<ReturnType<typeof setupFamily>>;
  let txB: string;
  let a: Session;

  beforeAll(async () => {
    app = await bootApp();
    db = app.get(DB);
    a = await register(app, 'Rita');
    const b = await register(app, 'Saulo');
    fa = await setupFamily(app, a);
    fb = await setupFamily(app, b);
    const lanc = (f: typeof fa) => ({ type: 'EXPENSE', amount: '10.00', description: 'rls', categoryId: f.cat('Mercado'), accountId: f.accountId, occurredOn: '2026-10-10' });
    await api(app, a).post(`/families/${fa.familyId}/transactions`).send(lanc(fa)).expect(201);
    txB = (await api(app, b).post(`/families/${fb.familyId}/transactions`).send(lanc(fb)).expect(201)).body.id;
  });
  afterAll(() => app.close());

  it('as tabelas da família estão com RLS ligado', async () => {
    const rows = await sql<{ tablename: string; rowsecurity: boolean }>`select tablename, rowsecurity from pg_tables where schemaname = 'public'`.execute(db);
    const on = new Set(rows.rows.filter((r) => r.rowsecurity).map((r) => r.tablename));
    for (const t of ['families', 'family_members', 'family_invitations', 'categories', 'accounts', 'credit_cards', 'transactions', 'budgets', 'files', 'audit_logs']) {
      expect([t, on.has(t)]).toEqual([t, true]);
    }
  });

  it('no escopo de uma família, as linhas de outra família não aparecem', async () => {
    const seen = await inFamily(fa.familyId, () => db.selectFrom('transactions').select('family_id').where('family_id', 'in', [fa.familyId, fb.familyId]).execute());
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((r) => r.family_id === fa.familyId)).toBe(true);

    // Mesmo pedindo pelo id, sem filtro de família
    expect(await inFamily(fa.familyId, () => db.selectFrom('transactions').select('id').where('id', '=', txB).executeTakeFirst())).toBeUndefined();
    expect(await inFamily(fa.familyId, () => db.selectFrom('families').select('id').where('id', '=', fb.familyId).executeTakeFirst())).toBeUndefined();
    expect(await inFamily(fa.familyId, () => db.selectFrom('categories').select('id').where('family_id', '=', fb.familyId).execute())).toHaveLength(0);
  });

  it('no escopo de uma família, não altera nem apaga linhas de outra família', async () => {
    const upd = await inFamily(fa.familyId, () => db.updateTable('transactions').set({ description: 'invadido' }).where('id', '=', txB).executeTakeFirst());
    expect(Number(upd.numUpdatedRows)).toBe(0);
    const del = await inFamily(fa.familyId, () => db.deleteFrom('budgets').where('family_id', '=', fb.familyId).executeTakeFirst());
    expect(Number(del.numDeletedRows)).toBe(0);
    const still = await db.selectFrom('transactions').select('description').where('id', '=', txB).executeTakeFirstOrThrow();
    expect(still.description).toBe('rls');
  });

  it('no escopo de uma família, não grava linhas em outra família', async () => {
    await expect(
      inFamily(fa.familyId, () => db.insertInto('categories').values({ id: newId(), family_id: fb.familyId, kind: 'EXPENSE', name: `Intrusa ${Date.now()}` } as never).execute()),
    ).rejects.toThrow(/row-level security/);
    // Mover uma linha da própria família para outra também é recusado
    await expect(
      inFamily(fa.familyId, () => db.updateTable('categories').set({ family_id: fb.familyId }).where('id', '=', fa.cat('Mercado')).execute()),
    ).rejects.toThrow(/row-level security|violates|foreign key/);
  });

  it('auditoria sem família pode ser gravada no escopo de uma família', async () => {
    await inFamily(fa.familyId, () =>
      db.insertInto('audit_logs').values({ family_id: null, actor_user_id: null, action: 'rls.test', entity_type: 'test', entity_id: 'x' } as never).execute(),
    );
  });

  it('fora do escopo de família (login, admin do sistema, tarefas), não há filtro', async () => {
    const all = await db.selectFrom('transactions').select('family_id').where('family_id', 'in', [fa.familyId, fb.familyId]).execute();
    expect(new Set(all.map((r) => r.family_id))).toEqual(new Set([fa.familyId, fb.familyId]));
    // withoutFamilyScope sai do filtro dentro de uma requisição de família
    const cross = await inFamily(fa.familyId, () => withoutFamilyScope(() => db.selectFrom('families').select('id').where('id', '=', fb.familyId).executeTakeFirst()));
    expect(cross?.id).toBe(fb.familyId);
  });

  it('a conexão reaproveitada volta ao escopo certo a cada requisição', async () => {
    for (let i = 0; i < 3; i++) {
      expect(await inFamily(fb.familyId, () => db.selectFrom('transactions').select('id').where('id', '=', txB).executeTakeFirst())).toBeDefined();
      expect(await inFamily(fa.familyId, () => db.selectFrom('transactions').select('id').where('id', '=', txB).executeTakeFirst())).toBeUndefined();
      expect(await db.selectFrom('transactions').select('id').where('id', '=', txB).executeTakeFirst()).toBeDefined();
    }
  });

  it('numa requisição de família, a conexão recebe a família da rota', async () => {
    const svc = app.get(FamiliesService);
    const scope = async () => (await sql<{ v: string | null }>`select current_setting('app.family_id', true) as v`.execute(db)).rows[0].v;
    const spy = jest.spyOn(svc, 'get').mockImplementation((async () => ({ scope: await scope() })) as never);
    try {
      expect((await api(app, a).get(`/families/${fa.familyId}`).expect(200)).body.scope).toBe(fa.familyId);
    } finally {
      spy.mockRestore();
    }
    // Fora da requisição, a conexão não fica presa ao escopo da família
    expect(await scope()).toBe('');
  });
});
