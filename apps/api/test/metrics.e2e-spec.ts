import type { INestApplication } from '@nestjs/common';
import { api, bootApp, register, setupFamily, systemAdmin, uniq } from './helpers';

/** Métricas da plataforma: só agregados; dinheiro só com ao menos 2 famílias com movimento no período. */
describe('Métricas da plataforma', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await bootApp();
  });
  afterAll(() => app.close());

  // Mês de 4 meses atrás: dentro da janela de 6 meses e fora das datas usadas pelos outros testes
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 4);
  const month = d.toISOString().slice(0, 7);

  type Metrics = { months: { month: string; familiesWithMovement: number; transactions: number; money: { income: string; expense: string } | null }[] } & Record<string, unknown>;
  const metricsOf = async () => (await api(app, await systemAdmin(app)).get('/admin/metrics').expect(200)).body as Metrics;
  const monthOf = (m: Metrics) => m.months.find((x) => x.month === month)!;

  async function familyWithExpense(amount: string) {
    const name = uniq('Fam');
    const admin = await register(app, name);
    const f = await setupFamily(app, admin);
    await api(app, admin).post(`/families/${f.familyId}/transactions`).send({ type: 'EXPENSE', amount, description: 'gasto', categoryId: f.cat('Lazer'), accountId: f.accountId, occurredOn: `${month}-15` }).expect(201);
    return { admin, ...f };
  }

  it('só o administrador do sistema vê; os valores aparecem a partir de 2 famílias com movimento', async () => {
    const outsider = await register(app, 'Curioso');
    await api(app, outsider).get('/admin/metrics').expect(403);

    const before = monthOf(await metricsOf());
    expect(before.familiesWithMovement).toBe(0);
    expect(before.money).toBeNull();

    const a = await familyWithExpense('123.45');
    const one = await metricsOf();
    expect(monthOf(one)).toMatchObject({ familiesWithMovement: 1, transactions: 1, money: null });
    expect(one.months).toHaveLength(6);

    await familyWithExpense('76.55');
    const two = await metricsOf();
    expect(monthOf(two)).toMatchObject({ familiesWithMovement: 2, transactions: 2, money: { income: '0.00', expense: '200.00' } });
    expect(two).toMatchObject({ minFamiliesForMoney: 2 });

    // nenhum identificador de família na resposta
    const json = JSON.stringify(two);
    expect(json).not.toContain(a.familyId);
    expect(json).not.toContain(a.admin.email);
    expect(json).not.toContain('Família Teste');
  });
});
