import type { INestApplication } from '@nestjs/common';
import { DB, type Db } from '../src/db/database';
import { api, bootApp, register, uniq, type Session } from './helpers';

describe('Administração de usuários e senhas', () => {
  let app: INestApplication;
  let db: Db;
  beforeAll(async () => {
    app = await bootApp();
    db = app.get<Db>(DB);
  });
  afterAll(() => app.close());

  /** Usuário com senha provisória e papel de admin do sistema, como o criado no boot. */
  async function provisionalAdmin(): Promise<Session> {
    const s = await register(app, 'Admin');
    await db.updateTable('users').set({ is_admin: true, must_change_password: true }).where('id', '=', s.userId).execute();
    const login = await api(app).post('/auth/login').send({ email: s.email, password: 'Senha@1234' }).expect(200);
    expect(login.body.user).toMatchObject({ isAdmin: true, mustChangePassword: true });
    return { ...s, token: login.body.accessToken, refreshToken: login.body.refreshToken };
  }

  it('senha provisória bloqueia tudo até a troca; a troca encerra as sessões antigas', async () => {
    const admin = await provisionalAdmin();
    const blocked = await api(app, admin).get('/me/families').expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect((await api(app, admin).get('/me').expect(200)).body.mustChangePassword).toBe(true);

    const wrong = await api(app, admin).post('/me/password').send({ currentPassword: 'errada123', newPassword: 'Nova@12345' }).expect(400);
    expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD');
    const same = await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Senha@1234' }).expect(400);
    expect(same.body.code).toBe('SAME_PASSWORD');

    const changed = await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Nova@12345' }).expect(200);
    expect(changed.body.user.mustChangePassword).toBe(false);
    const fresh = { ...admin, token: changed.body.accessToken };
    await api(app, fresh).get('/me/families').expect(200);
    // refresh token anterior à troca foi revogado
    await api(app).post('/auth/refresh').send({ refreshToken: admin.refreshToken }).expect(401);
    await api(app).post('/auth/login').send({ email: admin.email, password: 'Senha@1234' }).expect(401);
    await api(app).post('/auth/login').send({ email: admin.email, password: 'Nova@12345' }).expect(200);
  });

  it('admin cria usuário pendente; o link de ativação vale uma vez e já coloca a pessoa na família', async () => {
    const admin = await provisionalAdmin();
    const pwd = await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Nova@12345' }).expect(200);
    const a = { ...admin, token: pwd.body.accessToken };
    const fam = (await api(app, a).post('/families').send({ name: 'Família Admin' }).expect(201)).body;

    const email = `${uniq('nova')}@teste.com`;
    const created = await api(app, a).post('/admin/users').send({ name: 'Nova Pessoa', email, familyId: fam.id, role: 'MEMBER' }).expect(201);
    expect(created.body.status).toBe('PENDING');
    expect(created.body.activationUrl).toMatch(/\/ativar\?token=act_/);
    const token = new URL(created.body.activationUrl).searchParams.get('token')!;

    // pendente não entra e não pode ser recriado
    expect((await api(app).post('/auth/login').send({ email, password: 'qualquer123' }).expect(403)).body.code).toBe('USER_PENDING');
    expect((await api(app, a).post('/admin/users').send({ name: 'Outra', email }).expect(409)).body.code).toBe('EMAIL_IN_USE');

    // novo link invalida o anterior
    const again = await api(app, a).post(`/admin/users/${created.body.id}/activation-link`).expect(200);
    const token2 = new URL(again.body.activationUrl).searchParams.get('token')!;
    await api(app).get(`/auth/activation/${token}`).expect(404);
    expect((await api(app).get(`/auth/activation/${token2}`).expect(200)).body).toEqual({ name: 'Nova Pessoa', email });

    const activated = await api(app).post('/auth/activate').send({ token: token2, password: 'Minha@1234' }).expect(200);
    expect(activated.body.user).toMatchObject({ email, mustChangePassword: false, isAdmin: false });
    expect(activated.body.families.map((f: { id: string }) => f.id)).toContain(fam.id);
    await api(app).post('/auth/activate').send({ token: token2, password: 'Outra@1234' }).expect(404);
    await api(app).post('/auth/login').send({ email, password: 'Minha@1234' }).expect(200);

    const list = (await api(app, a).get('/admin/users').expect(200)).body as { email: string; status: string }[];
    expect(list.find((u) => u.email === email)?.status).toBe('ACTIVE');
  });

  it('bloqueio derruba o acesso; só admin do sistema usa /admin', async () => {
    const admin = await provisionalAdmin();
    const a = { ...admin, token: (await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Nova@12345' }).expect(200)).body.accessToken };
    const user = await register(app, 'Comum');

    expect((await api(app, user).get('/admin/users').expect(403)).body.code).toBe('ADMIN_REQUIRED');
    await api(app, a).post(`/admin/users/${a.userId}/block`).expect(422);

    await api(app, a).post(`/admin/users/${user.userId}/block`).expect(204);
    expect((await api(app).post('/auth/login').send({ email: user.email, password: 'Senha@1234' }).expect(403)).body.code).toBe('USER_BLOCKED');
    await api(app).post('/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
    await api(app, a).post(`/admin/users/${user.userId}/unblock`).expect(204);
    await api(app).post('/auth/login').send({ email: user.email, password: 'Senha@1234' }).expect(200);
  });

  it('mostra último login e quem está online; remove usuário preservando o histórico e liberando o e-mail', async () => {
    const admin = await provisionalAdmin();
    const a = { ...admin, token: (await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Nova@12345' }).expect(200)).body.accessToken };
    const owner = await register(app, 'Titular');
    const fam = (await api(app, owner).post('/families').send({ name: 'Família Remoção' }).expect(201)).body;
    const login = await api(app).post('/auth/login').send({ email: owner.email, password: 'Senha@1234' }).expect(200);
    await api(app, { ...owner, token: login.body.accessToken }).get('/me').expect(200);
    await new Promise((r) => setTimeout(r, 300)); // presença é gravada sem bloquear a requisição

    type Row = { id: string; email: string; online: boolean; lastLoginAt: string | null; lastSeenAt: string | null };
    const row = ((await api(app, a).get('/admin/users').expect(200)).body as Row[]).find((u) => u.id === owner.userId)!;
    expect(row.lastLoginAt).not.toBeNull();
    expect(row.online).toBe(true);

    await api(app, a).delete(`/admin/users/${a.userId}`).expect(422);
    await api(app, a).delete(`/admin/users/${owner.userId}`).expect(204);
    const after = (await api(app, a).get('/admin/users').expect(200)).body as Row[];
    expect(after.find((u) => u.id === owner.userId)).toBeUndefined();
    await api(app).post('/auth/login').send({ email: owner.email, password: 'Senha@1234' }).expect(401);
    await api(app).post('/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(401);
    // família e histórico continuam no banco; o e-mail pode ser usado de novo
    expect(await db.selectFrom('families').select('id').where('id', '=', fam.id).executeTakeFirst()).toBeDefined();
    await api(app, a).post('/admin/users').send({ name: 'De volta', email: owner.email }).expect(201);
  });

  it('não remove a única pessoa titular de uma família com outros membros', async () => {
    const admin = await provisionalAdmin();
    const a = { ...admin, token: (await api(app, admin).post('/me/password').send({ currentPassword: 'Senha@1234', newPassword: 'Nova@12345' }).expect(200)).body.accessToken };
    const owner = await register(app, 'Titular');
    const fam = (await api(app, owner).post('/families').send({ name: 'Família Cheia' }).expect(201)).body;
    const other = await register(app, 'Outro');
    const inv = (await api(app, owner).post(`/families/${fam.id}/invitations`).send({ email: other.email, role: 'MEMBER' }).expect(201)).body;
    await api(app, other).post('/invitations/accept').send({ token: inv.devInviteToken }).expect(200);
    expect((await api(app, a).delete(`/admin/users/${owner.userId}`).expect(422)).body.code).toBe('LAST_OWNER');
  });
});
