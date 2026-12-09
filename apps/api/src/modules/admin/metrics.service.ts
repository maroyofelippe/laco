import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectDb, type Db } from '../../db/database';

/** Valores em dinheiro só aparecem quando há famílias suficientes para não identificar nenhuma delas. */
export const MIN_FAMILIES_FOR_MONEY = 2;

/** Lançamento que conta como movimento: receita ou despesa ativa (transferências e pagamentos de fatura não entram). */
const MOVEMENT = sql`t.deleted_at IS NULL AND t.type IN ('INCOME', 'EXPENSE')`;

interface MonthRow { month: string; families: string; transactions: string; income: string | null; expense: string | null }

/**
 * Métricas da plataforma para o administrador do sistema: só totais agregados, nunca por família.
 * Somas em dinheiro de um período só são mostradas com ao menos MIN_FAMILIES_FOR_MONEY famílias com movimento nele.
 */
@Injectable()
export class MetricsService {
  constructor(@InjectDb() private readonly db: Db) {}

  async platform(months = 6) {
    const families = (
      await sql<{ total: string; without_admin: string }>`
        SELECT count(*) AS total,
               count(*) FILTER (WHERE NOT EXISTS (
                 SELECT 1 FROM family_members m WHERE m.family_id = f.id AND m.role = 'ADMIN' AND m.status = 'ACTIVE')) AS without_admin
          FROM families f WHERE f.deleted_at IS NULL`.execute(this.db)
    ).rows[0];

    const users = (
      await sql<Record<string, string>>`
        SELECT count(*) AS total,
               count(*) FILTER (WHERE status = 'ACTIVE') AS active,
               count(*) FILTER (WHERE status = 'PENDING') AS pending,
               count(*) FILTER (WHERE status = 'BLOCKED') AS blocked,
               count(*) FILTER (WHERE last_seen_at >= now() - interval '7 days') AS seen_7d,
               count(*) FILTER (WHERE last_seen_at >= now() - interval '30 days') AS seen_30d
          FROM users WHERE deleted_at IS NULL AND NOT is_admin`.execute(this.db)
    ).rows[0];

    const roles = (
      await sql<{ role: string; n: string }>`
        SELECT m.role, count(*) AS n FROM family_members m JOIN families f ON f.id = m.family_id
         WHERE m.status = 'ACTIVE' AND f.deleted_at IS NULL GROUP BY m.role`.execute(this.db)
    ).rows;

    const last30 = (
      await sql<{ families: string; transactions: string; income: string; expense: string }>`
        SELECT count(DISTINCT t.family_id) AS families, count(*) AS transactions,
               coalesce(sum(t.amount) FILTER (WHERE t.type = 'INCOME'), 0) AS income,
               coalesce(sum(t.amount) FILTER (WHERE t.type = 'EXPENSE'), 0) AS expense
          FROM transactions t WHERE ${MOVEMENT} AND t.occurred_on > current_date - 30 AND t.occurred_on <= current_date`.execute(this.db)
    ).rows[0];

    const total = (await sql<{ n: string }>`SELECT count(*) AS n FROM transactions t WHERE ${MOVEMENT}`.execute(this.db)).rows[0];
    const storage = (await sql<{ files: string; bytes: string }>`SELECT count(*) AS files, coalesce(sum(size_bytes), 0) AS bytes FROM files`.execute(this.db)).rows[0];

    // Meses completos e o atual, do mais antigo ao mais recente, inclusive meses sem movimento
    const monthRows = (
      await sql<MonthRow>`
        WITH meses AS (
          SELECT to_char(d, 'YYYY-MM') AS month
            FROM generate_series(date_trunc('month', current_date) - make_interval(months => ${months - 1}), date_trunc('month', current_date), interval '1 month') AS d
        )
        SELECT meses.month,
               count(DISTINCT t.family_id) AS families,
               count(t.id) AS transactions,
               sum(t.amount) FILTER (WHERE t.type = 'INCOME') AS income,
               sum(t.amount) FILTER (WHERE t.type = 'EXPENSE') AS expense
          FROM meses
          LEFT JOIN transactions t ON to_char(t.occurred_on, 'YYYY-MM') = meses.month AND ${MOVEMENT}
         GROUP BY meses.month ORDER BY meses.month`.execute(this.db)
    ).rows;

    const n = (v: string | null | undefined) => Number(v ?? 0);
    const money = (fams: number, income: string | null, expense: string | null) =>
      fams >= MIN_FAMILIES_FOR_MONEY ? { income: Number(income ?? 0).toFixed(2), expense: Number(expense ?? 0).toFixed(2) } : null;

    return {
      generatedAt: new Date().toISOString(),
      minFamiliesForMoney: MIN_FAMILIES_FOR_MONEY,
      families: { total: n(families.total), withMovementLast30Days: n(last30.families), withoutAdmin: n(families.without_admin) },
      users: {
        total: n(users.total), active: n(users.active), pending: n(users.pending), blocked: n(users.blocked),
        seenLast7Days: n(users.seen_7d), seenLast30Days: n(users.seen_30d),
        byRole: { ADMIN: 0, MEMBER: 0, VIEWER: 0, ...Object.fromEntries(roles.map((r) => [r.role, n(r.n)])) },
      },
      transactions: { total: n(total.n), last30Days: n(last30.transactions) },
      storage: { files: n(storage.files), bytes: n(storage.bytes) },
      // null = poucas famílias com movimento no período: o valor identificaria uma família
      moneyLast30Days: money(n(last30.families), last30.income, last30.expense),
      months: monthRows.map((r) => ({ month: r.month, familiesWithMovement: n(r.families), transactions: n(r.transactions), money: money(n(r.families), r.income, r.expense) })),
    };
  }
}
