import 'server-only';
import { notFound } from 'next/navigation';
import { getSession } from './server-session';

/** Telas de administração só existem para o administrador do sistema (a API confere de novo). */
export async function requireSystemAdmin() {
  const session = await getSession();
  if (!session?.user.isAdmin) notFound();
  return session;
}
