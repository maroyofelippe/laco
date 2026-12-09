import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LacoLogo } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { ApiError, publicApi, publicGet } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/format';
import { apiUrl } from '@/lib/session';
import { homeFor, storeSession, type SessionResponse } from '../login/actions';

export const metadata: Metadata = { title: 'Convite', referrer: 'no-referrer' };

interface InvitePreview { familyName: string; email: string; role: string; expiresAt: string; hasAccount: boolean }

const backTo = (token: string, msg: string) => `/convite?token=${encodeURIComponent(token)}&err=${encodeURIComponent(msg)}`;

/** Pessoa sem conta: cria a conta pelo link e já entra na família. */
async function signup(fd: FormData) {
  'use server';
  const token = String(fd.get('token') ?? '');
  const name = String(fd.get('name') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (name.length < 2) redirect(backTo(token, 'Informe seu nome.'));
  if (password.length < 8) redirect(backTo(token, 'A senha precisa ter pelo menos 8 caracteres.'));
  if (password !== String(fd.get('confirm') ?? '')) redirect(backTo(token, 'A confirmação não confere com a senha.'));
  let target: string;
  try {
    const r = await publicApi<SessionResponse>('/invitations/signup', { token, name, password, client: 'WEB' });
    await storeSession(r);
    target = await homeFor(r);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = backTo(token, e.userMessage);
  }
  redirect(target);
}

/** Pessoa que já tem conta: entra com a senha e aceita o convite. */
async function loginAndAccept(fd: FormData) {
  'use server';
  const token = String(fd.get('token') ?? '');
  const email = String(fd.get('email') ?? '');
  const password = String(fd.get('password') ?? '');
  let target: string;
  try {
    const r = await publicApi<SessionResponse>('/auth/login', { email, password, client: 'WEB' });
    const res = await fetch(`${apiUrl()}/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${r.accessToken}` },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.code ?? 'ERROR', data.detail ?? 'Não foi possível aceitar o convite.');
    await storeSession(r);
    target = r.user.mustChangePassword ? '/trocar-senha' : `/f/${data.id}/dashboard`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = backTo(token, e.userMessage);
  }
  redirect(target);
}

export default async function InvitePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const token = sp.token ?? '';
  let info: InvitePreview | null = null;
  let problem = '';
  if (!token) problem = 'Link de convite incompleto. Confira se você copiou o endereço inteiro.';
  else {
    try {
      info = await publicGet<InvitePreview>(`/invitations/${encodeURIComponent(token)}`);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      problem = e.status === 404 ? 'Este convite não é válido, já foi usado ou foi cancelado. Peça um novo a quem administra a família.' : e.userMessage;
    }
  }

  if (!info) {
    return (
      <main className="mx-auto max-w-sm p-6 pt-16">
        <div className="mb-8"><LacoLogo size={36} /></div>
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Convite</h1>
        <p className="mt-4 rounded-md border border-despesa/40 bg-despesa/10 px-4 py-3 text-sm text-despesa">{problem}</p>
        <Link href="/login" className="mt-4 inline-block text-sm text-apoio hover:text-acento-texto">Ir para o login</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-sm p-6 pt-16">
      <div className="mb-8"><LacoLogo size={36} /></div>
      <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Você foi convidado para a {info.familyName}</h1>
      <p className="mt-1 text-sm text-apoio">
        Papel: <strong className="text-tinta">{ROLE_LABEL[info.role] ?? info.role}</strong>.{' '}
        {info.role === 'VIEWER' ? 'Leitores acompanham tudo pelo painel web, sem fazer alterações.' : 'Depois de entrar, você também pode usar o app no celular com o mesmo e-mail e senha.'}
      </p>
      {info.hasAccount ? (
        <form action={loginAndAccept} className="mt-6 space-y-4 rounded-lg border border-borda bg-superficie p-6">
          <Banner err={sp.err} />
          <p className="text-sm text-apoio">Você já tem uma conta. Entre com sua senha para aceitar.</p>
          <input type="hidden" name="token" value={token} />
          <div>
            <label className="label" htmlFor="email">E-mail</label>
            <input className="input !bg-areia" id="email" name="email" type="email" value={info.email} readOnly autoComplete="username" />
          </div>
          <div>
            <label className="label" htmlFor="password">Senha</label>
            <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <SubmitButton className="btn w-full" pendingText="Entrando...">Entrar e aceitar</SubmitButton>
        </form>
      ) : (
        <form action={signup} className="mt-6 space-y-4 rounded-lg border border-borda bg-superficie p-6">
          <Banner err={sp.err} />
          <input type="hidden" name="token" value={token} />
          <div>
            <label className="label" htmlFor="email">E-mail</label>
            <input className="input !bg-areia" id="email" name="email" type="email" value={info.email} readOnly autoComplete="username" />
          </div>
          <div>
            <label className="label" htmlFor="name">Seu nome</label>
            <input className="input" id="name" name="name" required minLength={2} maxLength={120} autoComplete="name" />
          </div>
          <div>
            <label className="label" htmlFor="password">Crie uma senha</label>
            <input className="input" id="password" name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
            <p className="mt-1 text-xs text-apoio">Pelo menos 8 caracteres.</p>
          </div>
          <div>
            <label className="label" htmlFor="confirm">Confirme a senha</label>
            <input className="input" id="confirm" name="confirm" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          </div>
          <SubmitButton className="btn w-full" pendingText="Criando conta...">Criar conta e entrar</SubmitButton>
        </form>
      )}
    </main>
  );
}
