import Link from 'next/link';
import { LacoLogo, LacoSymbol } from '@/components/Logo';
import { MobileNav } from '@/components/MobileNav';
import { Nav } from '@/components/Nav';
import { api } from '@/lib/api';
import { getFamily } from '@/lib/family';
import { isAdmin, ROLE_LABEL } from '@/lib/format';
import { getSession } from '@/lib/server-session';
import type { AlertPage } from '@/lib/types';
import { logoutAction } from '../../login/actions';

export default async function FamilyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ familyId: string }> }) {
  const { familyId } = await params;
  const [family, session, alerts] = await Promise.all([
    getFamily(familyId),
    getSession(),
    api<AlertPage>(`/families/${familyId}/alerts`, { query: { status: 'ACTIVE', limit: 1 } }),
  ]);

  // Mesmo conteúdo no menu lateral (telas largas) e na gaveta do hambúrguer (celular e tablet)
  const menu = (
    <>
      <div className="mb-5 px-2"><LacoLogo size={30} /></div>
      <Link href="/familias" className="mb-5 block rounded-md border border-borda bg-areia px-3 py-2 transition hover:border-acento" title="Trocar de família">
        <span className="block truncate text-sm font-bold text-tinta">{family.name}</span>
        <span className="block text-xs text-apoio">{ROLE_LABEL[family.myRole]} · trocar</span>
      </Link>
      <Nav familyId={familyId} isAdmin={isAdmin(family.myRole)} unread={alerts.unreadCount} />
      <div className="mt-auto border-t border-borda pt-4">
        <div className="px-2 text-sm font-semibold text-tinta">{session?.user.name}</div>
        <div className="truncate px-2 text-xs text-apoio">{session?.user.email}</div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 px-2 text-xs font-semibold">
          <Link href={`/trocar-senha?back=/f/${familyId}/dashboard`} className="py-1 text-apoio hover:text-acento-texto">Alterar senha</Link>
          {session?.user.isAdmin && <Link href="/admin/usuarios" className="py-1 text-apoio hover:text-acento-texto">Usuários</Link>}
          <form action={logoutAction}><button className="py-1 text-apoio hover:text-despesa">Sair</button></form>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="moldura sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-borda p-4 lg:flex">
        {menu}
      </aside>
      <div className="min-w-0 flex-1">
        <MobileNav
          title={
            <Link href={`/f/${familyId}/dashboard`} className="flex min-w-0 items-center gap-2 font-bold text-enfase">
              <LacoSymbol size={26} className="shrink-0" />
              <span className="truncate">{family.name}</span>
            </Link>
          }
        >
          {menu}
        </MobileNav>
        {/* Em telas largas o topo fica livre para o botão de tema, fixo no canto superior direito */}
        <main className="mx-auto max-w-6xl p-4 md:p-8 lg:pt-16">{children}</main>
      </div>
    </div>
  );
}
