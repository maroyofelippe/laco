import type { Metadata } from 'next';
import { LacoSymbol } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { loginAction } from './actions';

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-indigo-profundo p-12 lg:flex">
        <div className="flex items-center gap-3">
          <LacoSymbol size={40} />
          <span className="text-2xl font-extrabold tracking-tight text-enfase">Laço</span>
        </div>
        <div className="relative z-10 max-w-md">
          <h2 className="text-[2.75rem] font-extrabold leading-[1.08] tracking-tight text-enfase">Finanças da família, em harmonia.</h2>
          <p className="mt-5 text-lg leading-relaxed text-apoio">Enxergue o todo, combinem prioridades e cuidem do dinheiro com mais clareza.</p>
          <ul className="mt-10 space-y-3 text-sm text-tinta">
            {['Organizar juntos', 'Planejar com clareza', 'Viver melhor'].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="h-2 w-2 rounded-full bg-ciano shadow-[0_0_10px_var(--c-ciano)]" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-xs text-apoio">Painel da família</p>
        {/* O símbolo em grande escala: a casa some no indigo, o laço em ciano fica como assinatura */}
        <div className="pointer-events-none absolute -bottom-24 -right-20 opacity-90" style={{ ['--enfase' as string]: 'var(--c-indigo-elevado)' }} aria-hidden="true">
          <LacoSymbol size={420} />
        </div>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
            <LacoSymbol size={48} className="lg:hidden" />
            <h1 className="mt-3 text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase lg:mt-0">Que bom ter você aqui</h1>
            <p className="mt-1 text-sm text-apoio">Entre para acompanhar o mês da família.</p>
          </div>
          <form action={loginAction} className="space-y-4 rounded-lg border border-borda bg-superficie p-6">
            {sp.expired && <p className="rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta-texto">Sua sessão terminou por inatividade. É só entrar de novo.</p>}
            {sp.ok && <p className="rounded-md bg-receita-claro px-3 py-2 text-sm text-receita">{sp.ok}</p>}
            {sp.err && <p className="rounded-md bg-despesa-claro px-3 py-2 text-sm text-despesa">{sp.err}</p>}
            <input type="hidden" name="next" value={sp.next ?? ''} />
            <div>
              <label className="label" htmlFor="email">E-mail</label>
              <input className="input" id="email" name="email" type="email" required autoComplete="username" defaultValue={sp.email ?? ''} />
            </div>
            <div>
              <label className="label" htmlFor="password">Senha</label>
              <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
            </div>
            <SubmitButton className="btn w-full" pendingText="Entrando...">Entrar</SubmitButton>
          </form>
        </div>
      </section>
    </main>
  );
}
