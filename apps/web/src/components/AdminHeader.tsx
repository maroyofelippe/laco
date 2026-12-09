import Link from 'next/link';
import { LacoLogo } from '@/components/Logo';
import { logoutAction } from '@/app/login/actions';

/** Cabeçalho das telas do administrador do sistema. */
export function AdminHeader({ back }: { back: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <LacoLogo size={30} />
      <nav className="flex flex-wrap items-center gap-4 text-sm">
        <Link href="/admin/familias" className="font-semibold text-apoio hover:text-acento-texto">Famílias</Link>
        <Link href="/admin/usuarios" className="font-semibold text-apoio hover:text-acento-texto">Usuários</Link>
        <Link href="/admin/metricas" className="font-semibold text-apoio hover:text-acento-texto">Métricas</Link>
        <Link href={`/perfil?back=${back}`} className="font-semibold text-apoio hover:text-acento-texto">Meu perfil</Link>
        <Link href={`/trocar-senha?back=${back}`} className="font-semibold text-apoio hover:text-acento-texto">Alterar senha</Link>
        <form action={logoutAction}><button className="font-semibold text-apoio hover:text-despesa">Sair</button></form>
      </nav>
    </div>
  );
}
