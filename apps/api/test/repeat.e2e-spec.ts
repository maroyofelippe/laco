import type { INestApplication } from '@nestjs/common';
import { api, bootApp, register, setupFamily } from './helpers';

describe('Repetição mensal de lançamentos e orçamentos', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await bootApp()));
  afterAll(() => app.close());

  it('repete o lançamento nos meses seguintes no mesmo dia (limitado ao fim do mês)', async () => {
    const s = await register(app, 'Repete');
    const f = await setupFamily(app, s);
    const r = await api(app, s)
      .post(`/families/${f.familyId}/transactions`)
      .send({ type: 'EXPENSE', amount: '150.00', description: 'Academia', categoryId: f.cat('Saúde'), accountId: f.accountId, occurredOn: '2027-01-31', repeatMonths: 3 })
      .expect(201);
    expect(r.body.occurredOn).toBe('2027-01-31');

    const list = (await api(app, s).get(`/families/${f.familyId}/transactions`).query({ from: '2027-01-01', to: '2027-12-31', q: 'academia' }).expect(200)).body;
    const dates = (list.data as { occurredOn: string; amount: string; status: string }[]).map((t) => t.occurredOn).sort();
    expect(dates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(list.totals.expense).toBe('600.00');
    // lançamentos de datas futuras não mexem no saldo de hoje da conta
    const acc = (await api(app, s).get(`/families/${f.familyId}/accounts/${f.accountId}`).expect(200)).body;
    expect(acc.balance).toBe('1000.00');
  });

  it('repete no cartão: cada mês cai na sua fatura', async () => {
    const s = await register(app, 'RepeteCartao');
    const f = await setupFamily(app, s);
    await api(app, s)
      .post(`/families/${f.familyId}/transactions`)
      .send({ type: 'EXPENSE', amount: '39.90', description: 'Streaming', categoryId: f.cat('Lazer'), cardId: f.cardId, occurredOn: '2027-02-15', repeatMonths: 2 })
      .expect(201);
    const statements = (await api(app, s).get(`/families/${f.familyId}/cards/${f.cardId}/statements`).expect(200)).body as { totalAmount: string }[];
    expect(statements.filter((st) => st.totalAmount === '39.90')).toHaveLength(3);
  });

  it('orçamento de despesa de todo mês vale no mês escolhido e nos seguintes', async () => {
    const s = await register(app, 'Orcamento');
    const f = await setupFamily(app, s);
    await api(app, s).put(`/families/${f.familyId}/budgets`).query({ month: '2027-11' }).send({ items: [{ categoryId: f.cat('Moradia'), plannedAmount: '2000.00', repeatMonths: 2 }] }).expect(200);
    for (const month of ['2027-11', '2027-12', '2028-01']) {
      const b = (await api(app, s).get(`/families/${f.familyId}/budgets`).query({ month }).expect(200)).body;
      expect(b.items.find((i: { categoryId: string }) => i.categoryId === f.cat('Moradia')).planned).toBe('2000.00');
    }
    const after = (await api(app, s).get(`/families/${f.familyId}/budgets`).query({ month: '2028-02' }).expect(200)).body;
    expect(after.items.find((i: { categoryId: string }) => i.categoryId === f.cat('Moradia')).planned).toBe('0.00');
  });
});
