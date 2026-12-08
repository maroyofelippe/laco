'use client';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
// Cores pelas variáveis do tema: os gráficos acompanham o claro/escuro sem re-renderizar.
// Receitas e despesas nas cores semânticas; barras neutras na cor dos 30% (berinjela / lilás).
const C = { receita: 'var(--receita)', despesa: 'var(--despesa)', neutra: 'var(--enfase)', grade: 'var(--borda)', eixo: 'var(--apoio)', cursor: 'var(--c-grafico-cursor)', semCor: 'var(--apoio)' };
const TIP = {
  contentStyle: { borderRadius: 10, borderColor: 'var(--borda)', background: 'var(--c-campo)', color: 'var(--tinta)', fontFamily: 'inherit' },
  labelStyle: { color: 'var(--tinta)', fontWeight: 700 },
  itemStyle: { color: 'var(--tinta)' },
};
const short = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(v));
const fmt = (v: unknown) => brl2.format(Number(v));

export function TimeseriesChart({ data }: { data: { label: string; income: number; expense: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={C.grade} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke={C.eixo} />
        <YAxis tickFormatter={short} tickLine={false} axisLine={false} fontSize={12} stroke={C.eixo} width={56} />
        <Tooltip {...TIP} formatter={fmt} cursor={{ fill: C.cursor }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: 'var(--apoio)' }} />
        <Bar dataKey="income" name="Receitas" fill={C.receita} radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Bar dataKey="expense" name="Despesas" fill={C.despesa} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryChart({ data }: { data: { name: string; amount: number; color: string | null; pct: number }[] }) {
  const top = data.slice(0, 8);
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="h-[170px] w-[170px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={top} dataKey="amount" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={1.5} stroke="none">
              {top.map((d, i) => <Cell key={i} fill={d.color ?? C.semCor} />)}
            </Pie>
            <Tooltip {...TIP} formatter={fmt} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full min-w-0 space-y-1.5 text-sm">
        {top.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: d.color ?? C.semCor }} />
            <span className="min-w-0 flex-1 truncate text-apoio">{d.name}</span>
            <span className="shrink-0 tabular text-tinta">{brl.format(d.amount)}</span>
            <span className="w-11 shrink-0 text-right text-xs tabular text-apoio">{d.pct.toLocaleString('pt-BR')}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Gastos por pessoa: nome inteiro em cima (quebra linha se for longo, nunca corta) e a barra logo abaixo.
 * A barra mais longa é a de quem mais gastou; as demais são proporcionais a ela.
 */
export function MemberChart({ data }: { data: { name: string; expense: number }[] }) {
  const max = Math.max(...data.map((d) => d.expense), 0);
  const total = data.reduce((s, d) => s + d.expense, 0);
  return (
    <ul className="space-y-4">
      {data.map((d) => {
        const width = max > 0 ? Math.max((d.expense / max) * 100, d.expense > 0 ? 2 : 0) : 0;
        const share = total > 0 ? Math.round((d.expense / total) * 100) : 0;
        return (
          <li key={d.name}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words text-sm font-semibold text-tinta">{d.name}</span>
              <span className="shrink-0 text-sm tabular text-tinta">
                {brl.format(d.expense)}
                <span className="ml-1.5 text-xs text-apoio">{share}%</span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-areia" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${width}%`, background: C.neutra }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
