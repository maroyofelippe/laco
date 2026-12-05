'use server';
import { redirect } from 'next/navigation';
import { ApiError, publicApi } from '@/lib/api';
import { str } from '@/lib/actions';
import { clearSession, getSession, saveSession } from '@/lib/server-session';
import { apiUrl } from '@/lib/session';

export interface SessionResponse {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  user: { id: string; name: string; email: string; isAdmin: boolean; mustChangePassword: boolean };
  families: { id: string }[];
}

/** Grava a sessão devolvida pela API (login, ativação, troca de senha). */
export async function storeSession(r: SessionResponse) {
  await saveSession({ at: r.accessToken, rt: r.refreshToken, exp: Date.now() + r.accessTokenExpiresIn * 1000, last: Date.now(), user: r.user });
}

/** Destino depois de entrar: troca de senha obrigatória, a única família ou a lista de famílias. */
export async function homeFor(r: SessionResponse) {
  if (r.user.mustChangePassword) return '/trocar-senha';
  return r.families.length === 1 ? `/f/${r.families[0].id}/dashboard` : '/familias';
}

export async function loginAction(formData: FormData) {
  const email = str(formData, 'email') ?? '';
  const password = String(formData.get('password') ?? '');
  const next = str(formData, 'next');
  let target: string;
  try {
    const r = await publicApi<SessionResponse>('/auth/login', { email, password, client: 'WEB' });
    await storeSession(r);
    // Só aceita caminhos internos (evita open redirect)
    target = !r.user.mustChangePassword && next && next.startsWith('/') && !next.startsWith('//') ? next : await homeFor(r);
  } catch (e) {
    const msg = e instanceof ApiError ? e.detail : 'Não foi possível conectar à API.';
    target = `/login?err=${encodeURIComponent(msg)}&email=${encodeURIComponent(email)}`;
  }
  redirect(target);
}

export async function logoutAction() {
  const s = await getSession();
  if (s) {
    await fetch(`${apiUrl()}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: s.rt }), cache: 'no-store' }).catch(() => null);
  }
  await clearSession();
  redirect('/login');
}
