import type { INestApplication } from '@nestjs/common';
import { addMember, api, bootApp, createFamily, login, register, setupFamily, systemAdmin, uniq } from './helpers';

/** Matriz de perfis: administrador do sistema, administrador familiar (máx. 2), membro e leitor (só web). */
describe('Perfis e regras de participação', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await bootApp();
  });
  afterAll(() => app.close());

  const tx = (f: Awaited<ReturnType<typeof setupFamily>>, description: string) => ({
    type: 'EXPENSE', amount: '10.00', description, categoryId: f.cat('Lazer'), accountId: f.accountId, occurredOn: '2026-10-10',
  });

  it('cadastro aberto e criação livre de família estão fechados', async () => {
    const r = await api(app).post('/auth/register').send({ name: 'Pessoa', email: `${uniq('p')}@teste.com`, password: 'Senha@1234' }).expect(403);
    expect(r.body.code).toBe('REGISTRATION_CLOSED');
    const s = await register(app, 'Qualquer');
    expect((await api(app, s).post('/families').send({ name: 'Minha' }).expect(403)).body.code).toBe('FAMILY_CREATION_RESTRICTED');
  });

  it('administrador do sistema cria famílias mas não participa delas nem enxerga seus dados', async () => {
    const sys = await systemAdmin(app);
    const admin = await register(app, 'AdminFam');
    const f = await setupFamily(app, admin);
    // não entra como membro, nem por /admin nem por convite
    const add = await api(app, sys).post(`/admin/families/${f.familyId}/members`).send({ userId: sys.userId, role: 'MEMBER' }).expect(422);
    expect(add.body.code).toBe('SYSTEM_ADMIN_NOT_MEMBER');
    const inv = await api(app, admin).post(`/families/${f.familyId}/invitations`).send({ email: sys.email, role: 'MEMBER' }).expect(422);
    expect(inv.body.code).toBe('SYSTEM_ADMIN_NOT_MEMBER');
    // dados da família ficam fora do alcance
    await api(app, sys).get(`/families/${f.familyId}/transactions`).expect(404);
    await api(app, sys).get(`/families/${f.familyId}`).expect(404);
  });

  it('cada pessoa pertence a uma única família', async () => {
    const sys = await systemAdmin(app);
    const a = await register(app, 'AdminA');
    const b = await register(app, 'AdminB');
    const famA = await createFamily(app, a, 'Família A');
    const famB = await createFamily(app, b, 'Família B');
    const m = await addMember(app, a, famA, 'MEMBER', 'MembroA');
    // convite de outra família para quem já participa de uma
    const inv = await api(app, b).post(`/families/${famB}/invitations`).send({ email: m.email, role: 'MEMBER' }).expect(409);
    expect(inv.body.code).toBe('ALREADY_IN_FAMILY');
    const add = await api(app, sys).post(`/admin/families/${famB}/members`).send({ userId: m.userId, role: 'MEMBER' }).expect(409);
    expect(add.body.code).toBe('ALREADY_IN_FAMILY');
    // convite gerado antes de a pessoa entrar em outra família também não vale mais
    const solta = await register(app, 'Solta');
    const invB = (await api(app, b).post(`/families/${famB}/invitations`).send({ email: solta.email, role: 'MEMBER' }).expect(201)).body;
    const invA = (await api(app, a).post(`/families/${famA}/invitations`).send({ email: solta.email, role: 'MEMBER' }).expect(201)).body;
    await api(app, solta).post('/invitations/accept').send({ token: invA.devInviteToken }).expect(200);
    expect((await api(app, solta).post('/invitations/accept').send({ token: invB.devInviteToken }).expect(409)).body.code).toBe('ALREADY_IN_FAMILY');
  });

  it('no máximo 2 administradores; um administrador não altera nem remove o outro', async () => {
    const sys = await systemAdmin(app);
    const a1 = await register(app, 'Admin1');
    const famId = await createFamily(app, a1);
    const a2 = await addMember(app, a1, famId, 'ADMIN', 'Admin2');
    const m = await addMember(app, a1, famId, 'MEMBER', 'Membro');

    expect((await api(app, a1).post(`/families/${famId}/invitations`).send({ email: `${uniq('x')}@teste.com`, role: 'ADMIN' }).expect(422)).body.code).toBe('ADMIN_LIMIT');
    expect((await api(app, a1).patch(`/families/${famId}/members/${m.userId}`).send({ role: 'ADMIN' }).expect(422)).body.code).toBe('ADMIN_LIMIT');
    const extra = await register(app, 'Extra');
    expect((await api(app, sys).post(`/admin/families/${famId}/members`).send({ userId: extra.userId, role: 'ADMIN' }).expect(422)).body.code).toBe('ADMIN_LIMIT');

    expect((await api(app, a1).patch(`/families/${famId}/members/${a2.userId}`).send({ role: 'MEMBER' }).expect(403)).body.code).toBe('ADMIN_PROTECTED');
    expect((await api(app, a1).delete(`/families/${famId}/members/${a2.userId}`).expect(403)).body.code).toBe('ADMIN_PROTECTED');

    // admin gerencia membros e leitores
    await api(app, a1).patch(`/families/${famId}/members/${m.userId}`).send({ role: 'VIEWER' }).expect(200);
    await api(app, a1).delete(`/families/${famId}/members/${m.userId}`).expect(204);

    // pode deixar de ser admin se o outro continua; o último não
    await api(app, a2).patch(`/families/${famId}/members/${a2.userId}`).send({ role: 'MEMBER' }).expect(200);
    expect((await api(app, a1).patch(`/families/${famId}/members/${a1.userId}`).send({ role: 'MEMBER' }).expect(422)).body.code).toBe('LAST_ADMIN');
    // com a vaga liberada, promover volta a funcionar
    await api(app, a1).patch(`/families/${famId}/members/${a2.userId}`).send({ role: 'ADMIN' }).expect(200);
  });

  it('membro lança, edita e exclui só os próprios lançamentos', async () => {
    const admin = await register(app, 'AdminLanc');
    const f = await setupFamily(app, admin);
    const m1 = await addMember(app, admin, f.familyId, 'MEMBER', 'Membro1');
    const m2 = await addMember(app, admin, f.familyId, 'MEMBER', 'Membro2');
    const base = `/families/${f.familyId}/transactions`;

    const mine = (await api(app, m1).post(base).send(tx(f, 'meu')).expect(201)).body;
    const other = (await api(app, m2).post(base).send(tx(f, 'do outro')).expect(201)).body;
    const byAdmin = (await api(app, admin).post(base).send(tx(f, 'do admin')).expect(201)).body;

    // em nome de outra pessoa, não
    expect((await api(app, m1).post(base).send({ ...tx(f, 'x'), memberUserId: m2.userId }).expect(403)).body.code).toBe('OWN_TRANSACTIONS_ONLY');

    await api(app, m1).patch(`${base}/${mine.id}`).set('If-Match', String(mine.version)).send({ description: 'meu editado' }).expect(200);
    for (const t of [other, byAdmin]) {
      expect((await api(app, m1).patch(`${base}/${t.id}`).set('If-Match', String(t.version)).send({ description: 'invadido' }).expect(403)).body.code).toBe('OWN_TRANSACTIONS_ONLY');
      expect((await api(app, m1).delete(`${base}/${t.id}`).expect(403)).body.code).toBe('OWN_TRANSACTIONS_ONLY');
    }
    await api(app, m1).delete(`${base}/${mine.id}`).expect(200);
    // relatórios continuam visíveis ao membro
    await api(app, m1).get(`${base}?q=outro`).expect(200);
    // administrador da família altera qualquer lançamento
    await api(app, admin).delete(`${base}/${other.id}`).expect(200);
  });

  it('leitor só lê e só entra pelo painel web', async () => {
    const admin = await register(app, 'AdminLeitor');
    const f = await setupFamily(app, admin);
    const v = await addMember(app, admin, f.familyId, 'VIEWER', 'Leitor');

    await api(app, v).get(`/families/${f.familyId}/transactions`).expect(200);
    await api(app, v).post(`/families/${f.familyId}/transactions`).send(tx(f, 'x')).expect(403);

    const r = await api(app).post('/auth/login').send({ email: v.email, password: 'Senha@1234', client: 'ANDROID' }).expect(403);
    expect(r.body.code).toBe('VIEWER_WEB_ONLY');
    await api(app).post('/auth/login').send({ email: v.email, password: 'Senha@1234' }).expect(403);
    // sessão web renova normalmente
    const web = await login(app, v.email, 'WEB');
    await api(app).post('/auth/refresh').send({ refreshToken: web.refreshToken }).expect(200);
  });

  it('convite por link cria a conta só para a família em que foi gerado', async () => {
    const admin = await register(app, 'AdminConvite');
    const famId = await createFamily(app, admin);
    const email = `${uniq('convidada')}@teste.com`;
    const inv = (await api(app, admin).post(`/families/${famId}/invitations`).send({ email, role: 'MEMBER' }).expect(201)).body;
    expect(inv.inviteUrl).toMatch(/\/convite\?token=inv_/);
    // a página pública do link mostra família, e-mail e papel
    const preview = (await api(app).get(`/invitations/${inv.devInviteToken}`).expect(200)).body;
    expect(preview).toMatchObject({ familyName: 'Família Teste', email, role: 'MEMBER', hasAccount: false });
    await api(app).get('/invitations/inv_token_que_nao_existe_000000').expect(404);

    const s = await api(app).post('/invitations/signup').send({ token: inv.devInviteToken, name: 'Convidada', password: 'Minha@1234', client: 'ANDROID' }).expect(201);
    expect(s.body.user.email).toBe(email);
    expect(s.body.families.map((f: { id: string }) => f.id)).toEqual([famId]);
    // link usado não vale de novo
    await api(app).post('/invitations/signup').send({ token: inv.devInviteToken, name: 'De novo', password: 'Minha@1234' }).expect(404);

    // leitor convidado não cria conta pelo app
    const vEmail = `${uniq('leitora')}@teste.com`;
    const vInv = (await api(app, admin).post(`/families/${famId}/invitations`).send({ email: vEmail, role: 'VIEWER' }).expect(201)).body;
    expect((await api(app).post('/invitations/signup').send({ token: vInv.devInviteToken, name: 'Leitora', password: 'Minha@1234', client: 'ANDROID' }).expect(403)).body.code).toBe('VIEWER_WEB_ONLY');
    await api(app).post('/invitations/signup').send({ token: vInv.devInviteToken, name: 'Leitora', password: 'Minha@1234' }).expect(201);

    // e-mail que já tem conta usa o aceite com login, não o cadastro
    const existente = await register(app, 'Existente');
    const eInv = (await api(app, admin).post(`/families/${famId}/invitations`).send({ email: existente.email, role: 'MEMBER' }).expect(201)).body;
    expect((await api(app).get(`/invitations/${eInv.devInviteToken}`).expect(200)).body.hasAccount).toBe(true);
    expect((await api(app).post('/invitations/signup').send({ token: eInv.devInviteToken, name: 'Xis', password: 'Minha@1234' }).expect(409)).body.code).toBe('EMAIL_IN_USE');
  });
});
