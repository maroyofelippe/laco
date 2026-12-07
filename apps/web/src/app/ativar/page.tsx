import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LacoLogo } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { ApiError, publicApi, publicGet } from '@/lib/api';
import { homeFor, storeSession, type SessionResponse } from '../login/actions';

export const metadata: Metadata = { title: 'Ativar conta', referrer: 'no-referrer' };

async function activate(fd: FormData) {
  'use server';
  const token = String(fd.get('token') ?? '');
  const password = String(fd.get('password') ?? '');
  const confirm = String(fd.get('confirm') ?? '');
  const back = (msg: string) => `/ativar?token=${encodeURIComponent(token)}&err=${encodeURIComponent(msg)}`;
  if (password.length < 8) redirect(back('A senha precisa ter pelo menos 8 caracteres.'));
  if (password !== confirm) redirect(back('A confirmação não confere com a senha.'));
  let target: string;
  try {
    const r = await publicApi<SessionResponse>('/auth/activate', { token, password, client: 'WEB' });
    await storeSession(r);
    target = await homeFor(r);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = back(e.userMessage);
  }
  redirect(target);
}

export default async function ActivatePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const token = sp.token ?? '';
  let info: { name: string; email: string } | null = null;
  let problem = '';
  if (!token) problem = 'Link de ativação incompleto. Confira se você copiou o endereço inteiro.';
  else {
    try {
      info = await publicGet<{ name: string; email: string }>(`/auth/activation/${encodeURIComponent(token)}`);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      problem = e.status === 404 ? 'Este link de ativação não é válido ou já foi usado. Peça um novo ao administrador.' : e.userMessage;
    }
  }
  return (
    <main className="mx-auto max-w-sm p-6 pt-16">
      <div className="mb-8"><LacoLogo size={36} /></div>
      {info ? (
        <>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Boas-vindas, {info.name}</h1>
          <p className="mt-1 text-sm text-apoio">Crie uma senha para ativar sua conta.</p>
          <form action={activate} className="mt-6 space-y-4 rounded-lg border border-borda bg-superficie p-6">
            <Banner err={sp.err} />
            <input type="hidden" name="token" value={token} />
            <div>
              <label className="label" htmlFor="email">E-mail</label>
              <input className="input !bg-areia" id="email" name="email" type="email" value={info.email} readOnly autoComplete="username" />
            </div>
            <div>
              <label className="label" htmlFor="password">Senha</label>
              <input className="input" id="password" name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
              <p className="mt-1 text-xs text-apoio">Pelo menos 8 caracteres.</p>
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirme a senha</label>
              <input className="input" id="confirm" name="confirm" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
            </div>
            <SubmitButton className="btn w-full" pendingText="Ativando...">Ativar conta</SubmitButton>
          </form>
        </>
      ) : (
        <>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Ativar conta</h1>
          <p className="mt-4 rounded-md border border-despesa/40 bg-despesa/10 px-4 py-3 text-sm text-despesa">{problem}</p>
          <Link href="/login" className="mt-4 inline-block text-sm text-apoio hover:text-acento-texto">Ir para o login</Link>
        </>
      )}
    </main>
  );
}
