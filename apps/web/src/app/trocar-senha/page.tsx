import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LacoLogo } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { str } from '@/lib/actions';
import { api, ApiError } from '@/lib/api';
import { getSession } from '@/lib/server-session';
import { logoutAction, storeSession, type SessionResponse } from '../login/actions';

export const metadata: Metadata = { title: 'Alterar senha' };

async function changePassword(fd: FormData) {
  'use server';
  const currentPassword = String(fd.get('currentPassword') ?? '');
  const newPassword = String(fd.get('newPassword') ?? '');
  const confirm = String(fd.get('confirm') ?? '');
  const back = str(fd, 'back');
  const fail = (msg: string) => redirect(`/trocar-senha?err=${encodeURIComponent(msg)}`);
  if (newPassword.length < 8) fail('A nova senha precisa ter pelo menos 8 caracteres.');
  if (newPassword !== confirm) fail('A confirmação não confere com a nova senha.');
  let target: string;
  try {
    const r = await api<SessionResponse>('/me/password', { method: 'POST', body: { currentPassword, newPassword, client: 'WEB' } });
    await storeSession(r);
    const home = back && back.startsWith('/') && !back.startsWith('//') ? back : r.families.length === 1 ? `/f/${r.families[0].id}/dashboard` : '/familias';
    target = `${home}${home.includes('?') ? '&' : '?'}ok=${encodeURIComponent('Senha alterada. As outras sessões foram encerradas.')}`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = `/trocar-senha?err=${encodeURIComponent(e.userMessage)}`;
  }
  redirect(target);
}

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await getSession();
  const forced = !!session?.user.mustChangePassword;
  return (
    <main className="mx-auto max-w-sm p-6 pt-16">
      <div className="mb-8"><LacoLogo size={36} /></div>
      <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">{forced ? 'Crie sua senha' : 'Alterar senha'}</h1>
      <p className="mt-1 text-sm text-apoio">
        {forced ? 'Você entrou com uma senha provisória. Defina uma senha só sua para continuar.' : 'Depois da troca, os outros aparelhos conectados precisarão entrar de novo.'}
      </p>
      <form action={changePassword} className="mt-6 space-y-4 rounded-lg border border-borda bg-superficie p-6">
        <Banner err={sp.err} />
        <input type="hidden" name="back" value={sp.back ?? ''} />
        <input type="hidden" name="username" value={session?.user.email ?? ''} autoComplete="username" />
        <div>
          <label className="label" htmlFor="currentPassword">{forced ? 'Senha provisória' : 'Senha atual'}</label>
          <input className="input" id="currentPassword" name="currentPassword" type="password" required autoComplete="current-password" />
        </div>
        <div>
          <label className="label" htmlFor="newPassword">Nova senha</label>
          <input className="input" id="newPassword" name="newPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          <p className="mt-1 text-xs text-apoio">Pelo menos 8 caracteres.</p>
        </div>
        <div>
          <label className="label" htmlFor="confirm">Confirme a nova senha</label>
          <input className="input" id="confirm" name="confirm" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
        </div>
        <SubmitButton className="btn w-full" pendingText="Salvando...">Salvar nova senha</SubmitButton>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        {forced ? <span /> : <Link href={sp.back ?? '/familias'} className="text-apoio hover:text-acento-texto">Voltar</Link>}
        <form action={logoutAction}><button className="text-apoio hover:text-despesa">Sair</button></form>
      </div>
    </main>
  );
}
