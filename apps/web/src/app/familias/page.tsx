import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LacoLogo } from '@/components/Logo';
import { Banner } from '@/components/ui';
import { api } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/format';
import { getSession } from '@/lib/server-session';
import type { MyFamily } from '@/lib/types';
import { logoutAction } from '../login/actions';

export default async function FamiliesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await getSession();
  // Administrador do sistema não participa de famílias: o lugar dele é o painel de administração
  if (session?.user.isAdmin) redirect('/admin/usuarios');
  const families = await api<MyFamily[]>('/me/families');
  // Cada pessoa participa de uma única família
  if (families.length === 1 && !sp.ok && !sp.err) redirect(`/f/${families[0].id}/dashboard`);
  return (
    <main className="mx-auto max-w-xl p-6 pt-16">
      <div className="mb-8"><LacoLogo size={36} /></div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-enfase">Olá, {session?.user.name}</h1>
          <p className="text-sm text-apoio">Sua família no Laço</p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Link href="/perfil?back=/familias" className="font-semibold text-apoio hover:text-acento-texto">Meu perfil</Link>
          <Link href="/trocar-senha?back=/familias" className="font-semibold text-apoio hover:text-acento-texto">Alterar senha</Link>
          <form action={logoutAction}><button className="btn-secondary">Sair</button></form>
        </div>
      </div>
      <Banner ok={sp.ok} err={sp.err} />
      <ul className="space-y-2">
        {families.map((f) => (
          <li key={f.id}>
            <Link href={`/f/${f.id}/dashboard`} className="flex items-center justify-between rounded-lg border border-borda bg-superficie p-4 transition hover:border-acento">
              <span className="font-semibold text-tinta">{f.name}</span>
              <span className="text-xs text-apoio">{ROLE_LABEL[f.role]}</span>
            </Link>
          </li>
        ))}
        {!families.length && <li className="rounded-lg border border-dashed border-borda p-6 text-center text-sm text-apoio">Você ainda não faz parte de uma família. Peça a quem administra a sua família um link de convite.</li>}
      </ul>
    </main>
  );
}
