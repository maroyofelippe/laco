import type { INestApplication } from '@nestjs/common';
import { DB, type Db } from '../src/db/database';
import { addMember, api, bootApp, login, register, setupFamily, systemAdmin, type Session } from './helpers';

/** Administração de famílias pelo administrador do sistema: pessoas, reset de dados e exclusão definitiva. */
describe('Administração de famílias', () => {
  let app: INestApplication;
  let db: Db;
  beforeAll(async () => {
    app = await bootApp();
    db = app.get<Db>(DB);
  });
  afterAll(() => app.close());

  const FINANCIAL = ['transactions', 'accounts', 'credit_cards', 'card_statements', 'spending_limits', 'alerts', 'budgets'] as const;
  async function counts(familyId: string) {
    const out: Record<string, number> = {};
    for (const t of [...FINANCIAL, 'categories', 'family_members', 'family_invitations'] as const) {
      const r = await db.selectFrom(t as 'transactions').select((eb) => eb.fn.countAll<number>().as('n')).where('family_id', '=', familyId).executeTakeFirstOrThrow();
      out[t] = Number(r.n);
    }
    return out;
  }

  /** Família com conta, cartão (gera fatura), limite com alerta, orçamento, categoria própria e convite. */
  async function populated(admin: Session) {
    const f = await setupFamily(app, admin);
    const base = `/families/${f.familyId}`;
    const own = (await api(app, admin).post(`${base}/categories`).send({ name: 'Pet', kind: 'EXPENSE' }).expect(201)).body;
    await api(app, admin).post(`${base}/limits`).send({ name: 'Lazer', scopeType: 'CATEGORY', scopeId: f.cat('Lazer'), period: 'MONTHLY', amount: '5.00' }).expect(201);
    await api(app, admin).post(`${base}/transactions`).send({ type: 'EXPENSE', amount: '50.00', description: 'cinema', categoryId: f.cat('Lazer'), accountId: f.accountId, occurredOn: '2026-10-10' }).expect(201);
    await api(app, admin).post(`${base}/transactions`).send({ type: 'EXPENSE', amount: '30.00', description: 'ração', categoryId: own.id, cardId: f.cardId, occurredOn: '2026-10-11' }).expect(201);
    await api(app, admin).put(`${base}/budgets?month=2026-10`).send({ items: [{ categoryId: f.cat('Lazer'), plannedAmount: '100.00' }] }).expect(200);
    await api(app, admin).post(`${base}/invitations`).send({ email: `pendente${Date.now()}@teste.com`, role: 'MEMBER' }).expect(201);
    return { ...f, ownCategoryId: own.id as string };
  }

  it('lista famílias sem dados financeiros e gerencia administradores', async () => {
    const sys = await systemAdmin(app);
    const admin = await register(app, 'AdminLista');
    const f = await setupFamily(app, admin);
    const m = await addMember(app, admin, f.familyId, 'MEMBER', 'MembroLista');

    const row = ((await api(app, sys).get('/admin/families').expect(200)).body as { id: string }[]).find((x) => x.id === f.familyId)!;
    expect(row).toMatchObject({ members: 2, admins: ['AdminLista'] });
    expect(Object.keys(row).sort()).toEqual(['admins', 'createdAt', 'dataResetAt', 'id', 'members', 'name']);
    const detail = (await api(app, sys).get(`/admin/families/${f.familyId}`).expect(200)).body;
    expect(detail.members.map((x: { userId: string }) => x.userId).sort()).toEqual([admin.userId, m.userId].sort());
    // dono de família não usa estas rotas
    await api(app, admin).get('/admin/families').expect(403);

    // o administrador do sistema troca administradores (o que um admin familiar não pode fazer com o outro)
    await api(app, sys).patch(`/admin/families/${f.familyId}/members/${m.userId}`).send({ role: 'ADMIN' }).expect(204);
    expect((await api(app, sys).patch(`/admin/families/${f.familyId}/members/${admin.userId}`).send({ role: 'MEMBER' }).expect(204)));
    await api(app, sys).delete(`/admin/families/${f.familyId}/members/${admin.userId}`).expect(204);
    // o último administrador de uma família com pessoas não sai
    await api(app, sys).post(`/admin/families/${f.familyId}/members`).send({ userId: (await register(app, 'Leitor')).userId, role: 'VIEWER' }).expect(204);
    expect((await api(app, sys).delete(`/admin/families/${f.familyId}/members/${m.userId}`).expect(422)).body.code).toBe('LAST_ADMIN');
  });

  it('reset apaga os dados financeiros e mantém pessoas, convites e categorias', async () => {
    const sys = await systemAdmin(app);
    const admin = await register(app, 'AdminReset');
    const f = await populated(admin);
    const other = await populated(await register(app, 'AdminVizinho'));
    const otherBefore = await counts(other.familyId);
    const before = await counts(f.familyId);
    expect(before.transactions).toBeGreaterThan(0);
    expect(before.card_statements).toBeGreaterThan(0);
    expect(before.alerts).toBeGreaterThan(0);
    const cursor = (await api(app, admin).get(`/families/${f.familyId}/sync/changes`).expect(200)).body.cursor;

    const wrong = await api(app, sys).post(`/admin/families/${f.familyId}/reset`).send({ confirmName: 'Outra' }).expect(422);
    expect(wrong.body.code).toBe('CONFIRMATION_MISMATCH');
    expect((await counts(f.familyId)).transactions).toBe(before.transactions);

    await api(app, sys).post(`/admin/families/${f.familyId}/reset`).send({ confirmName: 'Família Teste' }).expect(204);
    const after = await counts(f.familyId);
    for (const t of FINANCIAL) expect(after[t]).toBe(0);
    expect(after.categories).toBe(before.categories);
    expect(after.family_members).toBe(before.family_members);
    expect(after.family_invitations).toBe(before.family_invitations);
    expect(await db.selectFrom('categories').select('id').where('id', '=', f.ownCategoryId).executeTakeFirst()).toBeDefined();
    // a vizinha não foi tocada
    expect(await counts(other.familyId)).toEqual(otherBefore);
    // o app com cursor antigo recebe carga completa e o aviso de reset
    const sync = (await api(app, admin).get(`/families/${f.familyId}/sync/changes?since=${encodeURIComponent(cursor)}`).expect(200)).body;
    expect(sync.reset).toBe(true);
    expect(sync.transactions).toHaveLength(0);
    // a família continua utilizável
    await api(app, admin).post(`/families/${f.familyId}/accounts`).send({ type: 'CHECKING', name: 'Nova', openingBalance: '0.00', openingDate: '2026-11-01' }).expect(201);
  });

  it('exclusão definitiva apaga a família e as contas de quem só participava dela', async () => {
    const sys = await systemAdmin(app);
    const admin = await register(app, 'AdminExclui');
    const f = await populated(admin);
    const member = await addMember(app, admin, f.familyId, 'MEMBER', 'MembroExclui');
    await api(app, member).post(`/families/${f.familyId}/transactions`).send({ type: 'EXPENSE', amount: '5.00', description: 'meu', categoryId: f.cat('Lazer'), accountId: f.accountId, occurredOn: '2026-10-12' }).expect(201);

    // quem tem histórico em outra família só é anonimizado
    const adminB = await register(app, 'AdminB');
    const fb = await setupFamily(app, adminB);
    const veterano = await addMember(app, adminB, fb.familyId, 'MEMBER', 'Veterano');
    await api(app, veterano).post(`/families/${fb.familyId}/transactions`).send({ type: 'EXPENSE', amount: '7.00', description: 'antigo', categoryId: fb.cat('Lazer'), accountId: fb.accountId, occurredOn: '2026-10-01' }).expect(201);
    await api(app, adminB).delete(`/families/${fb.familyId}/members/${veterano.userId}`).expect(204);
    const inv = (await api(app, admin).post(`/families/${f.familyId}/invitations`).send({ email: veterano.email, role: 'MEMBER' }).expect(201)).body;
    await api(app, veterano).post('/invitations/accept').send({ token: inv.devInviteToken }).expect(200);
    const otherBefore = await counts(fb.familyId);

    expect((await api(app, sys).post(`/admin/families/${f.familyId}/delete`).send({ confirmName: 'familia teste' }).expect(422)).body.code).toBe('CONFIRMATION_MISMATCH');
    const r = await api(app, sys).post(`/admin/families/${f.familyId}/delete`).send({ confirmName: 'Família Teste' }).expect(200);
    expect(r.body).toEqual({ deletedUsers: 2, anonymizedUsers: 1 });

    expect(await db.selectFrom('families').select('id').where('id', '=', f.familyId).executeTakeFirst()).toBeUndefined();
    const left = await counts(f.familyId);
    for (const n of Object.values(left)) expect(n).toBe(0);
    expect(await db.selectFrom('users').select('id').where('id', 'in', [admin.userId, member.userId]).execute()).toHaveLength(0);
    const vet = await db.selectFrom('users').select(['status', 'email', 'deleted_at']).where('id', '=', veterano.userId).executeTakeFirstOrThrow();
    expect(vet.status).toBe('BLOCKED');
    expect(vet.email).toMatch(/@laco\.invalid$/);
    // contas apagadas não entram mais; a outra família segue intacta, com o histórico do veterano
    await api(app).post('/auth/login').send({ email: admin.email, password: 'Senha@1234' }).expect(401);
    await api(app).post('/auth/refresh').send({ refreshToken: admin.refreshToken }).expect(401);
    expect(await counts(fb.familyId)).toEqual(otherBefore);
    await login(app, adminB.email);
    await api(app, sys).get(`/admin/families/${f.familyId}`).expect(404);
  });
});
