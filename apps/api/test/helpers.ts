import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { DB, type Db } from '../src/db/database';
import { AuthService } from '../src/modules/auth/auth.service';

export async function bootApp(): Promise<INestApplication> {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

let n = 0;
export const uniq = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;

export interface Session {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
}

export const PASSWORD = 'Senha@1234';
const meta = { ip: '127.0.0.1', userAgent: 'e2e', requestId: 'e2e' };

/** Cadastro aberto foi desativado: a conta é criada direto pelo serviço e a sessão vem do login. */
export async function register(app: INestApplication, name = 'Teste', client: 'ANDROID' | 'WEB' = 'ANDROID'): Promise<Session> {
  const email = `${uniq(name.toLowerCase().replace(/[^a-z0-9]/g, ''))}@teste.com`;
  const userId = await app.get(AuthService).createAccount({ name, email, password: PASSWORD }, meta);
  return { ...(await login(app, email, client)), userId };
}

export async function login(app: INestApplication, email: string, client: 'ANDROID' | 'WEB' = 'ANDROID'): Promise<Session> {
  const r = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: PASSWORD, client }).expect(200);
  return { token: r.body.accessToken, refreshToken: r.body.refreshToken, userId: r.body.user.id, email };
}

/** Administrador do sistema (único por execução de testes). */
let sysAdmin: Promise<Session> | undefined;
export function systemAdmin(app: INestApplication): Promise<Session> {
  sysAdmin ??= (async () => {
    const s = await register(app, 'SysAdmin', 'WEB');
    await app.get<Db>(DB).updateTable('users').set({ is_admin: true }).where('id', '=', s.userId).execute();
    return s;
  })();
  return sysAdmin;
}

/** Cria a família pelo administrador do sistema e põe `admin` como administrador familiar. */
export async function createFamily(app: INestApplication, admin: Session, name = 'Família Teste'): Promise<string> {
  const sys = await systemAdmin(app);
  const fam = (await api(app, sys).post('/admin/families').send({ name }).expect(201)).body;
  await api(app, sys).post(`/admin/families/${fam.id}/members`).send({ userId: admin.userId, role: 'ADMIN' }).expect(204);
  return fam.id as string;
}

export function api(app: INestApplication, s?: Session) {
  const agent = request(app.getHttpServer());
  const auth = (r: request.Test) => (s ? r.set('Authorization', `Bearer ${s.token}`) : r);
  return {
    get: (u: string) => auth(agent.get(`/api/v1${u}`)),
    post: (u: string) => auth(agent.post(`/api/v1${u}`)),
    patch: (u: string) => auth(agent.patch(`/api/v1${u}`)),
    put: (u: string) => auth(agent.put(`/api/v1${u}`)),
    delete: (u: string) => auth(agent.delete(`/api/v1${u}`)),
  };
}

/** Família com conta, cartão (fecha dia 3, vence dia 10) e mapa de categorias. */
export async function setupFamily(app: INestApplication, s: Session) {
  const fam = { id: await createFamily(app, s) };
  const cats = (await api(app, s).get(`/families/${fam.id}/categories`).expect(200)).body as { id: string; name: string }[];
  const cat = (name: string) => cats.find((c) => c.name === name)!.id;
  const account = (await api(app, s).post(`/families/${fam.id}/accounts`).send({ type: 'CHECKING', name: 'Conta', openingBalance: '1000.00', openingDate: '2026-01-01' }).expect(201)).body;
  const card = (await api(app, s).post(`/families/${fam.id}/cards`).send({ name: 'Cartão', creditLimit: '5000.00', closingDay: 3, dueDay: 10 }).expect(201)).body;
  return { familyId: fam.id as string, cat, accountId: account.id as string, cardId: card.id as string };
}

/** Convida e aceita, devolvendo a sessão do novo membro. */
export async function addMember(app: INestApplication, owner: Session, familyId: string, role: 'ADMIN' | 'MEMBER' | 'VIEWER', name = 'Membro') {
  // Leitor só entra pelo painel web
  const s = await register(app, name, role === 'VIEWER' ? 'WEB' : 'ANDROID');
  const inv = (await api(app, owner).post(`/families/${familyId}/invitations`).send({ email: s.email, role }).expect(201)).body;
  await api(app, s).post('/invitations/accept').send({ token: inv.devInviteToken }).expect(200);
  return s;
}
