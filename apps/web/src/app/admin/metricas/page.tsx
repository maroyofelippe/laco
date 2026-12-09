import type { Metadata } from 'next';
import { AdminHeader } from '@/components/AdminHeader';
import { Card, PageHeader, Stat } from '@/components/ui';
import { requireSystemAdmin } from '@/lib/admin';
import { api } from '@/lib/api';
import { dateTime, money, monthLabel } from '@/lib/format';

export const metadata: Metadata = { title: 'Métricas' };

const BACK = '/admin/metricas';

type Money = { income: string; expense: string } | null;
interface Metrics {
  generatedAt: string;
  minFamiliesForMoney: number;
  families: { total: number; withMovementLast30Days: number; withoutAdmin: number };
  users: { total: number; active: number; pending: number; blocked: number; seenLast7Days: number; seenLast30Days: number; byRole: Record<'ADMIN' | 'MEMBER' | 'VIEWER', number> };
  transactions: { total: number; last30Days: number };
  storage: { files: number; bytes: number };
  moneyLast30Days: Money;
  months: { month: string; familiesWithMovement: number; transactions: number; money: Money }[];
}

const int = new Intl.NumberFormat('pt-BR');
const bytes = (b: number) => (b < 1024 * 1024 ? `${int.format(Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);

export default async function MetricsPage() {
  await requireSystemAdmin();
  const m = await api<Metrics>('/admin/metrics');
  const hidden = `Oculto: menos de ${m.minFamiliesForMoney} famílias com movimento`;

  return (
    <div className="mx-auto max-w-6xl p-4 pt-16 md:p-8 md:pt-16">
      <AdminHeader back={BACK} />
      <PageHeader
        title="Métricas da plataforma"
        subtitle={`Somente totais, sem identificar famílias. Valores em dinheiro aparecem quando há ao menos ${m.minFamiliesForMoney} famílias com movimento no período. Atualizado em ${dateTime(m.generatedAt)}.`}
      />

      <h2 className="mb-2 text-sm font-bold text-tinta">Famílias e pessoas</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Famílias" value={int.format(m.families.total)} hint={`${int.format(m.families.withMovementLast30Days)} com movimento em 30 dias`} highlight />
        <Stat label="Pessoas" value={int.format(m.users.total)} hint={`${int.format(m.users.active)} ativas · ${int.format(m.users.pending)} aguardando ativação`} />
        <Stat label="Acessaram em 7 dias" value={int.format(m.users.seenLast7Days)} hint={`${int.format(m.users.seenLast30Days)} em 30 dias`} />
        <Stat label="Papéis" value={`${int.format(m.users.byRole.ADMIN)} · ${int.format(m.users.byRole.MEMBER)} · ${int.format(m.users.byRole.VIEWER)}`} hint="administradores · membros · leitores" />
      </div>

      <h2 className="mb-2 text-sm font-bold text-tinta">Uso nos últimos 30 dias</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Lançamentos" value={int.format(m.transactions.last30Days)} hint={`${int.format(m.transactions.total)} no total`} />
        <Stat label="Receitas lançadas" value={m.moneyLast30Days ? money(m.moneyLast30Days.income) : '—'} hint={m.moneyLast30Days ? 'soma de todas as famílias' : hidden} />
        <Stat label="Despesas lançadas" value={m.moneyLast30Days ? money(m.moneyLast30Days.expense) : '—'} hint={m.moneyLast30Days ? 'soma de todas as famílias' : hidden} />
        <Stat label="Anexos guardados" value={int.format(m.storage.files)} hint={bytes(m.storage.bytes)} />
      </div>

      {(m.families.withoutAdmin > 0 || m.users.blocked > 0) && (
        <p className="mb-6 rounded-md border border-alerta/50 bg-alerta-claro px-4 py-3 text-sm text-alerta-texto">
          {m.families.withoutAdmin > 0 && <>{int.format(m.families.withoutAdmin)} família(s) sem administrador. </>}
          {m.users.blocked > 0 && <>{int.format(m.users.blocked)} conta(s) bloqueada(s).</>}
        </p>
      )}

      <Card title="Últimos 6 meses">
        <div className="-mx-5 overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Mês</th><th className="text-right">Famílias com movimento</th><th className="text-right">Lançamentos</th><th className="text-right">Receitas</th><th className="text-right">Despesas</th></tr>
            </thead>
            <tbody>
              {[...m.months].reverse().map((r) => (
                <tr key={r.month}>
                  <td className="font-medium">{monthLabel(r.month)}</td>
                  <td className="tabular text-right">{int.format(r.familiesWithMovement)}</td>
                  <td className="tabular text-right">{int.format(r.transactions)}</td>
                  {r.money ? (
                    <><td className="tabular text-right">{money(r.money.income)}</td><td className="tabular text-right">{money(r.money.expense)}</td></>
                  ) : (
                    <td colSpan={2} className="text-right text-xs text-apoio">{r.familiesWithMovement ? hidden : 'Sem movimento'}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-apoio">Contam receitas e despesas lançadas (transferências e pagamentos de fatura ficam de fora), pela data do lançamento.</p>
      </Card>
    </div>
  );
}
