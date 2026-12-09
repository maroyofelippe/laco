import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DB, type Db } from '../src/db/database';
import { addMember, api, bootApp, register, setupFamily, type Session } from './helpers';

/**
 * Varredura de isolamento entre famílias.
 *
 * Descobre sozinha TODAS as rotas registradas com :familyId (uma rota nova entra no teste sem
 * precisar lembrar dela) e ataca a família A de três jeitos:
 *  1. pessoa de fora (sem família) usando o caminho da família A;
 *  2. administrador do sistema que não é membro da família A;
 *  3. titular da família B usando o caminho da PRÓPRIA família com IDs da família A (IDOR).
 * Ao final, os dados da família A precisam estar idênticos e nenhuma resposta de sucesso pode
 * conter um identificador da família A.
 */

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
interface Route { method: Method; path: string }

/** Rotas do Express 5 que o Nest registrou, sem o prefixo /api/v1. */
function familyRoutes(app: INestApplication): Route[] {
  const router = (app.getHttpAdapter().getInstance() as { router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] } }).router;
  const out: Route[] = [];
  for (const layer of router.stack) {
    if (!layer.route || !layer.route.path.includes(':familyId')) continue;
    for (const m of Object.keys(layer.route.methods)) {
      if (['get', 'post', 'patch', 'put', 'delete'].includes(m)) out.push({ method: m as Method, path: layer.route.path.replace(/^\/api\/v1/, '') });
    }
  }
  return out;
}

/** PNG 2×2 válido para o anexo. */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000020000000208020000fdd49a730000001649444154789c63f8cfc0f01f0418c0c4f0ff3f000a8a03fd5b8b3a6e0000000049454e44ae426082', 'hex');

describe('Varredura de isolamento entre famílias', () => {
  let app: INestApplication;
  let db: Db;
  beforeAll(async () => {
    app = await bootApp();
    db = app.get<Db>(DB);
  });
  afterAll(() => app.close());

  const today = new Date().toISOString().slice(0, 10);

  /** Família A com um exemplo de cada recurso que tem rota própria. */
  async function richFamily(owner: Session) {
    const f = await setupFamily(app, owner);
    const F = `/families/${f.familyId}`;
    const a = api(app, owner);
    const tx = (await a.post(`${F}/transactions`).send({ type: 'EXPENSE', amount: '50.00', description: 'Segredo A', categoryId: f.cat('Mercado'), accountId: f.accountId, occurredOn: today }).expect(201)).body;
    const file = (await a.post(`${F}/transactions/${tx.id}/attachments`).attach('file', PNG, 'nota.png').expect(201)).body;
    await a.post(`${F}/transactions`).send({ type: 'EXPENSE', amount: '30.00', description: 'Cartão A', categoryId: f.cat('Mercado'), cardId: f.cardId, occurredOn: today }).expect(201);
    const statements = (await a.get(`${F}/cards/${f.cardId}/statements`).expect(200)).body as { id: string }[];
    const limit = (await a.post(`${F}/limits`).send({ name: 'Limite A', scopeType: 'FAMILY', period: 'MONTHLY', amount: '1.00' }).expect(201)).body;
    await a.post(`${F}/limits/reevaluate`).expect((r) => expect(r.status).toBeLessThan(300));
    const alerts = (await a.get(`${F}/alerts`).expect(200)).body;
    const alertList = (Array.isArray(alerts) ? alerts : (alerts.items ?? alerts.active ?? alerts.data ?? [])) as { id: string }[];
    const rec = (await a.post(`${F}/recurrences`).send({ type: 'EXPENSE', amount: '20.00', description: 'Recorrente A', categoryId: f.cat('Mercado'), accountId: f.accountId, frequency: 'MONTHLY', startDate: today }).expect(201)).body;
    const viewer = await addMember(app, owner, f.familyId, 'VIEWER', 'LeitoraA');
    const inv = (await a.post(`${F}/invitations`).send({ email: `convite.${randomUUID()}@teste.com`, role: 'MEMBER' }).expect(201)).body;
    return {
      ...f,
      ids: {
        transactions: tx.id as string,
        files: file.id as string,
        attachments: file.id as string,
        accounts: f.accountId,
        cards: f.cardId,
        categories: f.cat('Mercado'),
        statements: statements[0]?.id ?? randomUUID(),
        limits: limit.id as string,
        alerts: alertList[0]?.id ?? randomUUID(),
        recurrences: rec.id as string,
        members: viewer.userId,
        invitations: inv.id as string,
        imports: randomUUID(),
        items: randomUUID(),
      } as Record<string, string>,
    };
  }

  /** Troca cada parâmetro pelo ID da família A do recurso indicado pelo segmento anterior. */
  function fill(path: string, familyId: string, ids: Record<string, string>) {
    const parts = path.split('/');
    return parts
      .map((seg, i) => {
        if (seg === ':familyId') return familyId;
        if (!seg.startsWith(':')) return seg;
        return ids[parts[i - 1]] ?? randomUUID();
      })
      .join('/');
  }

  /** Tudo o que pertence à família A, para comparar antes e depois dos ataques. */
  async function snapshot(familyId: string) {
    const tables = ['families', 'family_members', 'family_invitations', 'categories', 'accounts', 'credit_cards', 'card_statements', 'recurrence_rules', 'transactions', 'budgets', 'spending_limits', 'alerts', 'files', 'transaction_attachments', 'member_resource_permissions'] as const;
    const out: Record<string, unknown> = {};
    for (const t of tables) {
      const col = t === 'families' ? 'id' : 'family_id';
      out[t] = await db.selectFrom(t as 'families').selectAll().where(col as 'id', '=', familyId).orderBy(col as 'id').execute();
    }
    return JSON.stringify(out);
  }

  /** Corpo plausível para passar da validação e chegar à checagem de família. */
  function bodyFor(method: Method, path: string, fb: { cat: (n: string) => string; accountId: string }) {
    if (method === 'get' || method === 'delete') return undefined;
    if (path.endsWith('/transactions')) return { type: 'EXPENSE', amount: '1.00', description: 'ataque', categoryId: fb.cat('Mercado'), accountId: fb.accountId, occurredOn: today };
    if (/\/(transactions|accounts|cards|categories|limits|recurrences)\/:id$/.test(path)) return { description: 'ataque', name: 'ataque' };
    if (path.endsWith('/payments')) return { amount: '1.00', accountId: fb.accountId, paidOn: today };
    if (path.includes('/members/:userId')) return { role: 'VIEWER', items: [] };
    return {};
  }

  it('cobre todas as rotas de família da API', () => {
    const routes = familyRoutes(app);
    // Proteção contra a descoberta quebrar em silêncio (ex.: mudança no Express)
    expect(routes.length).toBeGreaterThan(60);
  });

  it('pessoa de fora, admin do sistema e outra família não leem nem alteram nada da família A', async () => {
    const ownerA = await register(app, 'TitularA');
    const A = await richFamily(ownerA);
    const before = await snapshot(A.familyId);
    const secretIds = Object.values(A.ids).concat(A.familyId);

    const outsider = await register(app, 'Fora');
    const sysAdmin = await register(app, 'SysAdmin');
    await db.updateTable('users').set({ is_admin: true }).where('id', '=', sysAdmin.userId).execute();
    const ownerB = await register(app, 'TitularB');
    const B = await setupFamily(app, ownerB);

    const routes = familyRoutes(app);
    const failures: string[] = [];
    const call = (s: Session, method: Method, url: string, body?: object) => {
      const r = api(app, s)[method](url);
      if (method === 'patch') r.set('If-Match', '1');
      return body ? r.send(body) : r;
    };

    for (const { method, path } of routes) {
      const urlA = fill(path, A.familyId, A.ids);
      // 1 e 2: sem participação na família A → sempre 404 (não revela nem que a família existe)
      for (const [who, s] of [['fora', outsider], ['admin do sistema', sysAdmin]] as const) {
        const res = await call(s, method, urlA, bodyFor(method, path, B));
        if (res.status !== 404) failures.push(`${who}: ${method.toUpperCase()} ${path} → ${res.status} (esperado 404)`);
      }
      // 3: titular de B, caminho da própria família com IDs de A → nunca vaza dado de A
      if (path.split('/').some((seg) => seg.startsWith(':') && seg !== ':familyId')) {
        const urlB = fill(path, B.familyId, A.ids);
        const res = await call(ownerB, method, urlB, bodyFor(method, path, B));
        const text = JSON.stringify(res.body ?? '') + (res.text ?? '');
        const leaked = secretIds.find((id) => text.includes(id));
        if (res.status < 300 && method !== 'get') failures.push(`família B: ${method.toUpperCase()} ${path} com IDs de A → ${res.status} (alteração aceita)`);
        if (res.status < 300 && leaked) failures.push(`família B: ${method.toUpperCase()} ${path} com IDs de A → ${res.status} e devolveu dado de A`);
      }
    }

    // Listagens da família B não trazem nada de A
    for (const { method, path } of routes.filter((r) => r.method === 'get' && !r.path.split('/').some((s) => s.startsWith(':') && s !== ':familyId'))) {
      const res = await api(app, ownerB).get(fill(path, B.familyId, {}));
      const text = JSON.stringify(res.body ?? '');
      const leaked = secretIds.find((id) => text.includes(id));
      if (leaked) failures.push(`família B: ${method.toUpperCase()} ${path} listou dado de A`);
    }

    expect(failures).toEqual([]);
    // Nenhuma tentativa mudou qualquer dado da família A
    expect(await snapshot(A.familyId)).toBe(before);
  });

  it('rotas do administrador do sistema recusam quem não é admin do sistema', async () => {
    const titular = await register(app, 'Titular');
    await setupFamily(app, titular);
    const router = (app.getHttpAdapter().getInstance() as { router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] } }).router;
    const adminRoutes = router.stack.filter((l) => l.route?.path.startsWith('/api/v1/admin')).flatMap((l) => Object.keys(l.route!.methods).map((m) => ({ m: m as Method, p: l.route!.path.replace(/^\/api\/v1/, '').replace(/:[a-zA-Z]+/g, randomUUID()) })));
    expect(adminRoutes.length).toBeGreaterThan(0);
    for (const { m, p } of adminRoutes) {
      const res = await api(app, titular)[m](p).send({});
      expect([`${m.toUpperCase()} ${p}`, res.status]).toEqual([`${m.toUpperCase()} ${p}`, 403]);
    }
  });
});
