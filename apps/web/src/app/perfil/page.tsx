import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LacoLogo } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { str } from '@/lib/actions';
import { api, ApiError } from '@/lib/api';
import { getSession, saveSession } from '@/lib/server-session';

export const metadata: Metadata = { title: 'Meu perfil' };

const safeBack = (b?: string) => (b && b.startsWith('/') && !b.startsWith('//') ? b : '/familias');

async function updateProfile(fd: FormData) {
  'use server';
  const back = safeBack(str(fd, 'back'));
  const name = str(fd, 'name') ?? '';
  const here = (k: string, v: string) => `/perfil?back=${encodeURIComponent(back)}&${k}=${encodeURIComponent(v)}`;
  if (name.length < 2) redirect(here('err', 'Informe um nome com pelo menos 2 letras.'));
  let target: string;
  try {
    const me = await api<{ name: string }>('/me', { method: 'PATCH', body: { name } });
    // O nome aparece no menu: atualiza também a sessão do navegador
    const s = await getSession();
    if (s) await saveSession({ ...s, user: { ...s.user, name: me.name } });
    target = here('ok', 'Nome atualizado.');
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = here('err', e.userMessage);
  }
  redirect(target);
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const back = safeBack(sp.back);
  const me = await api<{ name: string; email: string }>('/me');
  return (
    <main className="mx-auto max-w-sm p-6 pt-16">
      <div className="mb-8"><LacoLogo size={36} /></div>
      <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Meu perfil</h1>
      <p className="mt-1 text-sm text-apoio">É assim que as outras pessoas da família veem você.</p>
      <form action={updateProfile} className="mt-6 space-y-4 rounded-lg border border-borda bg-superficie p-6">
        <Banner ok={sp.ok} err={sp.err} />
        <input type="hidden" name="back" value={back} />
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input className="input !bg-areia" id="email" type="email" value={me.email} readOnly />
        </div>
        <div>
          <label className="label" htmlFor="name">Nome</label>
          <input className="input" id="name" name="name" defaultValue={me.name} required minLength={2} maxLength={120} autoComplete="name" />
        </div>
        <SubmitButton className="btn w-full" pendingText="Salvando...">Salvar</SubmitButton>
      </form>
      <Link href={back} className="mt-4 inline-block text-sm text-apoio hover:text-acento-texto">Voltar</Link>
    </main>
  );
}
