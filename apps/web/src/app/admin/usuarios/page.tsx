import type { Metadata } from 'next';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CopyButton } from '@/components/CopyButton';
import { LacoLogo } from '@/components/Logo';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Banner, Card, PageHeader } from '@/components/ui';
import { runAction, str } from '@/lib/actions';
import { api } from '@/lib/api';
import { dateTime, ROLE_LABEL } from '@/lib/format';
import { getSession } from '@/lib/server-session';
import { logoutAction } from '../../login/actions';

export const metadata: Metadata = { title: 'Usuários' };

const BACK = '/admin/usuarios';
/** O link gerado é mostrado uma vez, logo após a ação, por um cookie curto (não vai para a URL nem para o histórico). */
const LINK_COOKIE = 'laco_activation_link';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'BLOCKED' | 'PENDING';
  isAdmin: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  activationExpiresAt: string | null;
}
interface LinkResult { name: string; email: string; activationUrl: string; activationExpiresAt: string }

const STATUS: Record<AdminUser['status'], { label: string; color: 'green' | 'amber' | 'gray' }> = {
  ACTIVE: { label: 'Ativo', color: 'green' },
  PENDING: { label: 'Aguardando ativação', color: 'amber' },
  BLOCKED: { label: 'Bloqueado', color: 'gray' },
};

async function keepLink(r: LinkResult) {
  (await cookies()).set(LINK_COOKIE, JSON.stringify({ name: r.name, email: r.email, url: r.activationUrl, expiresAt: r.activationExpiresAt }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: BACK,
    maxAge: 600,
  });
}

async function createUser(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId');
  await runAction(BACK, 'Usuário criado. Copie o link abaixo e encaminhe para a pessoa.', async () => {
    const r = await api<LinkResult>('/admin/users', {
      method: 'POST',
      body: { name: str(fd, 'name'), email: str(fd, 'email'), ...(familyId ? { familyId, role: str(fd, 'role') ?? 'MEMBER' } : {}) },
    });
    await keepLink(r);
    revalidatePath(BACK);
  });
}

async function newLink(fd: FormData) {
  'use server';
  await runAction(BACK, 'Novo link gerado. O link anterior deixou de valer.', async () => {
    await keepLink(await api<LinkResult>(`/admin/users/${str(fd, 'id')}/activation-link`, { method: 'POST' }));
    revalidatePath(BACK);
  });
}

async function setBlocked(fd: FormData) {
  'use server';
  const block = str(fd, 'op') === 'block';
  await runAction(BACK, block ? 'Acesso bloqueado' : 'Acesso liberado', async () => {
    await api(`/admin/users/${str(fd, 'id')}/${block ? 'block' : 'unblock'}`, { method: 'POST' });
    revalidatePath(BACK);
  });
}

async function removeUser(fd: FormData) {
  'use server';
  await runAction(BACK, 'Usuário excluído', async () => {
    await api(`/admin/users/${str(fd, 'id')}`, { method: 'DELETE' });
    revalidatePath(BACK);
  });
}

async function dismissLink() {
  'use server';
  (await cookies()).delete({ name: LINK_COOKIE, path: BACK });
  revalidatePath(BACK);
}

function readLink(raw: string | undefined): { name: string; email: string; url: string; expiresAt: string } | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default async function UsersAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await getSession();
  if (!session?.user.isAdmin) notFound();
  const [users, families] = await Promise.all([api<AdminUser[]>('/admin/users'), api<{ id: string; name: string }[]>('/admin/families')]);
  const link = readLink((await cookies()).get(LINK_COOKIE)?.value);

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="mb-6 flex items-center justify-between">
        <LacoLogo size={30} />
        <div className="flex items-center gap-4 text-sm">
          <Link href="/familias" className="font-semibold text-apoio hover:text-verde">Famílias</Link>
          <Link href={`/trocar-senha?back=${BACK}`} className="font-semibold text-apoio hover:text-verde">Alterar senha</Link>
          <form action={logoutAction}><button className="font-semibold text-apoio hover:text-despesa">Sair</button></form>
        </div>
      </div>
      <PageHeader title="Usuários do sistema" subtitle="Crie contas e encaminhe o link de ativação. A pessoa define a própria senha ao abrir o link." />
      <Banner ok={sp.ok} err={sp.err} />

      {link && (
        <div className="mb-6 rounded-lg border border-verde-borda bg-verde-claro p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-semibold text-verde">Link de ativação de {link.name}</p>
              <p className="text-xs text-apoio">{link.email} · vale até {dateTime(link.expiresAt)} · só pode ser usado uma vez</p>
            </div>
            <form action={dismissLink}><button className="text-xs font-semibold text-apoio hover:text-tinta">Fechar</button></form>
          </div>
          <div className="mt-3 flex gap-2">
            <input className="input font-mono text-xs" value={link.url} readOnly aria-label="Link de ativação" />
            <CopyButton text={link.url} />
          </div>
          <p className="mt-2 text-xs text-apoio">Envie por WhatsApp ou outro canal só para essa pessoa: quem tiver o link pode ativar a conta. Este aviso some em 10 minutos; depois, use &quot;Novo link&quot;.</p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card title={`Usuários (${users.length})`}>
          <div className="-mx-5 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Nome</th><th>Status</th><th>Criado em</th><th /></tr></thead>
              <tbody>
                {users.map((u) => {
                  const self = u.id === session.user.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="font-medium">{u.name} {u.isAdmin && <Badge color="blue">Admin</Badge>}</div>
                        <div className="text-xs text-apoio">{u.email}</div>
                      </td>
                      <td>
                        <Badge color={STATUS[u.status].color}>{STATUS[u.status].label}</Badge>
                        {u.status === 'PENDING' && (
                          <div className="mt-1 text-xs text-apoio">{u.activationExpiresAt ? (new Date(u.activationExpiresAt) < new Date() ? 'Link expirado' : `Link até ${dateTime(u.activationExpiresAt)}`) : 'Sem link válido'}</div>
                        )}
                        {u.status === 'ACTIVE' && u.mustChangePassword && <div className="mt-1 text-xs text-apoio">Senha provisória</div>}
                      </td>
                      <td className="text-apoio">{dateTime(u.createdAt)}</td>
                      <td>
                        <div className="flex justify-end gap-2">
                          {u.status === 'PENDING' && (
                            <>
                              <form action={newLink}><input type="hidden" name="id" value={u.id} /><button className="btn-secondary !py-1 text-xs">Novo link</button></form>
                              <form action={removeUser}><input type="hidden" name="id" value={u.id} /><button className="btn-danger">Excluir</button></form>
                            </>
                          )}
                          {!self && u.status === 'ACTIVE' && (
                            <form action={setBlocked}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="block" /><button className="btn-danger">Bloquear</button></form>
                          )}
                          {u.status === 'BLOCKED' && (
                            <form action={setBlocked}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="unblock" /><button className="btn-secondary !py-1 text-xs">Desbloquear</button></form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Novo usuário" className="h-fit">
          <form action={createUser} className="space-y-3">
            <div><label className="label" htmlFor="name">Nome</label><input className="input" id="name" name="name" required minLength={2} maxLength={120} /></div>
            <div><label className="label" htmlFor="email">E-mail</label><input className="input" type="email" id="email" name="email" required maxLength={255} /></div>
            <div>
              <label className="label" htmlFor="familyId">Família (opcional)</label>
              <select className="input" id="familyId" name="familyId" defaultValue="">
                <option value="">Nenhuma por enquanto</option>
                {families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="role">Papel na família</label>
              <select className="input" id="role" name="role" defaultValue="MEMBER">
                {['ADMIN', 'MEMBER', 'VIEWER'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </div>
            <SubmitButton className="btn w-full" pendingText="Criando...">Criar e gerar link</SubmitButton>
            <p className="text-xs text-apoio">Sem serviço de e-mail, o link aparece aqui para você copiar e encaminhar. Ele vale por 7 dias.</p>
          </form>
        </Card>
      </div>
    </div>
  );
}
