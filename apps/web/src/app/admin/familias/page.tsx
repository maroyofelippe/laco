import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdminHeader } from '@/components/AdminHeader';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner, Card, PageHeader } from '@/components/ui';
import { str } from '@/lib/actions';
import { api, ApiError } from '@/lib/api';
import { date } from '@/lib/format';
import { requireSystemAdmin } from '@/lib/admin';

export const metadata: Metadata = { title: 'Famílias' };

const BACK = '/admin/familias';

interface AdminFamily { id: string; name: string; createdAt: string; dataResetAt: string | null; members: number; admins: string[] }

async function createFamily(fd: FormData) {
  'use server';
  let target: string;
  try {
    const fam = await api<{ id: string }>('/admin/families', { method: 'POST', body: { name: str(fd, 'name') } });
    target = `${BACK}/${fam.id}?ok=${encodeURIComponent('Família criada. Agora inclua quem vai administrá-la.')}`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = `${BACK}?err=${encodeURIComponent(e.userMessage)}`;
  }
  redirect(target);
}

export default async function AdminFamiliesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSystemAdmin();
  const sp = await searchParams;
  const families = await api<AdminFamily[]>('/admin/families');
  return (
    <div className="mx-auto max-w-6xl p-4 pt-16 md:p-8 md:pt-16">
      <AdminHeader back={BACK} />
      <PageHeader title="Famílias" subtitle="Crie famílias e defina quem as administra. Os dados financeiros de cada família não aparecem aqui." />
      <Banner ok={sp.ok} err={sp.err} />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card title={`Famílias (${families.length})`}>
          <div className="-mx-5 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Família</th><th>Administradores</th><th>Pessoas</th><th>Criada em</th><th /></tr></thead>
              <tbody>
                {families.map((f) => (
                  <tr key={f.id}>
                    <td className="font-semibold">{f.name}{f.dataResetAt && <div className="text-xs font-normal text-apoio">Dados resetados em {date(f.dataResetAt)}</div>}</td>
                    <td className="text-apoio">{f.admins.length ? f.admins.join(', ') : <span className="text-despesa">Sem administrador</span>}</td>
                    <td>{f.members}</td>
                    <td className="text-apoio">{date(f.createdAt)}</td>
                    <td className="text-right"><Link href={`${BACK}/${f.id}`} className="btn-secondary">Gerenciar</Link></td>
                  </tr>
                ))}
                {!families.length && <tr><td colSpan={5} className="text-center text-apoio">Nenhuma família ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Nova família" className="h-fit">
          <form action={createFamily} className="space-y-3">
            <div><label className="label" htmlFor="name">Nome</label><input className="input" id="name" name="name" placeholder="Ex.: Família Silva" required minLength={2} maxLength={120} /></div>
            <SubmitButton className="btn w-full">Criar família</SubmitButton>
            <p className="text-xs text-apoio">A família começa com as categorias padrão e sem ninguém. Depois, inclua o administrador da família.</p>
          </form>
        </Card>
      </div>
    </div>
  );
}
