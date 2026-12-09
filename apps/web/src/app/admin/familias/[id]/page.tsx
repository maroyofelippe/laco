import type { Metadata } from 'next';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { AdminHeader } from '@/components/AdminHeader';
import { ConfirmButton } from '@/components/ConfirmButton';
import { CopyButton } from '@/components/CopyButton';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Banner, Card, PageHeader } from '@/components/ui';
import { runAction, str } from '@/lib/actions';
import { requireSystemAdmin } from '@/lib/admin';
import { api, ApiError } from '@/lib/api';
import { date, MAX_FAMILY_ADMINS, ROLE_LABEL } from '@/lib/format';

// O link de ativação aparece na URL desta página: não vazar por Referer
export const metadata: Metadata = { title: 'Família', referrer: 'no-referrer' };

interface FamilyDetail {
  id: string; name: string; createdAt: string; dataResetAt: string | null;
  members: { userId: string; name: string; email: string; userStatus: string; role: string; status: string; joinedAt: string }[];
}
interface AdminUser { id: string; name: string; email: string; status: string; isAdmin: boolean }

const ROLES = ['ADMIN', 'MEMBER', 'VIEWER'];
const page = (id: string) => `/admin/familias/${id}`;

async function changeRole(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  await runAction(page(id), 'Papel atualizado', async () => {
    await api(`/admin/families/${id}/members/${str(fd, 'userId')}`, { method: 'PATCH', body: { role: str(fd, 'role') } });
    revalidatePath(page(id));
  });
}

async function removeMember(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  await runAction(page(id), 'Pessoa retirada da família', async () => {
    await api(`/admin/families/${id}/members/${str(fd, 'userId')}`, { method: 'DELETE' });
    revalidatePath(page(id));
  });
}

async function addExisting(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  await runAction(page(id), 'Pessoa incluída na família', async () => {
    await api(`/admin/families/${id}/members`, { method: 'POST', body: { userId: str(fd, 'userId'), role: str(fd, 'role') } });
    revalidatePath(page(id));
  });
}

/** Cria a conta já dentro da família e volta com o link de ativação para ser encaminhado. */
async function createPerson(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  let target: string;
  try {
    const r = await api<{ email: string; activationUrl: string }>('/admin/users', { method: 'POST', body: { name: str(fd, 'name'), email: str(fd, 'email'), familyId: id, role: str(fd, 'role') } });
    target = `${page(id)}?link=${encodeURIComponent(r.activationUrl)}&para=${encodeURIComponent(r.email)}`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = `${page(id)}?err=${encodeURIComponent(e.userMessage)}`;
  }
  redirect(target);
}

async function resetData(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  await runAction(page(id), 'Dados financeiros apagados. Pessoas e categorias foram mantidas.', async () => {
    await api(`/admin/families/${id}/reset`, { method: 'POST', body: { confirmName: String(fd.get('confirmName') ?? '') } });
  });
}

async function deleteFamily(fd: FormData) {
  'use server';
  const id = str(fd, 'familyId')!;
  let target: string;
  try {
    const r = await api<{ deletedUsers: number; anonymizedUsers: number }>(`/admin/families/${id}/delete`, { method: 'POST', body: { confirmName: String(fd.get('confirmName') ?? '') } });
    const people = r.deletedUsers + r.anonymizedUsers;
    target = `/admin/familias?ok=${encodeURIComponent(`Família excluída definitivamente${people ? `, com ${people} conta(s) de quem só participava dela` : ''}.`)}`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = `${page(id)}?err=${encodeURIComponent(e.userMessage)}`;
  }
  redirect(target);
}

export default async function AdminFamilyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireSystemAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let family: FamilyDetail;
  try {
    family = await api<FamilyDetail>(`/admin/families/${id}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
  const users = await api<AdminUser[]>('/admin/users');
  const inFamily = new Set(family.members.map((m) => m.userId));
  const candidates = users.filter((u) => !u.isAdmin && u.status === 'ACTIVE' && !inFamily.has(u.id));
  const admins = family.members.filter((m) => m.role === 'ADMIN').length;
  const fid = <input type="hidden" name="familyId" value={family.id} />;

  return (
    <div className="mx-auto max-w-6xl p-4 pt-16 md:p-8 md:pt-16">
      <AdminHeader back={page(family.id)} />
      <Link href="/admin/familias" className="text-sm text-apoio hover:text-acento-texto">← Famílias</Link>
      <PageHeader title={family.name} subtitle={`Criada em ${date(family.createdAt)}${family.dataResetAt ? ` · dados resetados em ${date(family.dataResetAt)}` : ''}`} />
      <Banner ok={sp.ok} err={sp.err} />
      {sp.link && (
        <div role="status" className="mb-5 rounded-md border border-acento/50 bg-acento/10 p-4 text-sm text-tinta">
          <p className="font-semibold">Conta criada{sp.para ? ` para ${sp.para}` : ''}.</p>
          <p className="mt-1 text-apoio">Envie o link de ativação só para essa pessoa. Ela define a própria senha ao abrir. Se o link se perder, gere outro em Usuários.</p>
          <div className="mt-3 flex gap-2">
            <input className="input font-mono text-xs" value={sp.link} readOnly aria-label="Link de ativação" />
            <CopyButton text={sp.link} label="Copiar link" />
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={`Pessoas (${family.members.length})`}>
            <p className="mb-3 text-xs text-apoio">Administradores: {admins} de {MAX_FAMILY_ADMINS}. Uma família com pessoas precisa de ao menos um administrador.</p>
            <div className="-mx-5 overflow-x-auto">
              <table className="table">
                <thead><tr><th>Nome</th><th>Papel</th><th>Conta</th><th>Desde</th><th /></tr></thead>
                <tbody>
                  {family.members.map((m) => (
                    <tr key={m.userId}>
                      <td><div className="font-medium">{m.name}</div><div className="text-xs text-apoio">{m.email}</div></td>
                      <td>
                        <form action={changeRole} className="flex items-center gap-1">
                          {fid}<input type="hidden" name="userId" value={m.userId} />
                          <select name="role" defaultValue={m.role} className="input !w-36 !py-1" aria-label={`Papel de ${m.name}`}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                          <button className="btn-secondary !py-1 text-xs">Salvar</button>
                        </form>
                      </td>
                      <td><Badge color={m.userStatus === 'ACTIVE' ? 'green' : 'amber'}>{m.userStatus === 'ACTIVE' ? 'Ativa' : m.userStatus === 'PENDING' ? 'Aguardando ativação' : 'Bloqueada'}</Badge></td>
                      <td className="text-apoio">{date(m.joinedAt)}</td>
                      <td className="text-right">
                        <form action={removeMember}>{fid}<input type="hidden" name="userId" value={m.userId} />
                          <ConfirmButton className="btn-danger" label={`Retirar ${m.name}`} message={`Retirar ${m.name} da família? Os lançamentos já feitos continuam no histórico.`}>Retirar</ConfirmButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {!family.members.length && <tr><td colSpan={5} className="text-center text-apoio">Ninguém ainda. Inclua o administrador da família ao lado.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Zona de risco" className="border-despesa/40">
            <div className="grid gap-6 md:grid-cols-2">
              <form action={resetData} className="space-y-2">
                {fid}
                <h3 className="text-sm font-bold text-tinta">Resetar dados</h3>
                <p className="text-xs text-apoio">Apaga lançamentos, contas, cartões, faturas, orçamentos, limites, alertas, importações e anexos. Mantém a família, as pessoas, os convites e as categorias (inclusive as criadas pela família).</p>
                <label className="label" htmlFor="resetName">Digite <strong>{family.name}</strong> para confirmar</label>
                <input className="input" id="resetName" name="confirmName" required autoComplete="off" />
                <ConfirmButton className="btn-danger" label="Resetar dados" message={`Apagar todos os dados financeiros de ${family.name}? Não há como desfazer.`}>Resetar dados</ConfirmButton>
              </form>
              <form action={deleteFamily} className="space-y-2">
                {fid}
                <h3 className="text-sm font-bold text-despesa">Excluir família</h3>
                <p className="text-xs text-apoio">Exclusão definitiva: apaga a família, todos os dados e as contas de quem só participava dela. Não há como desfazer.</p>
                <label className="label" htmlFor="deleteName">Digite <strong>{family.name}</strong> para confirmar</label>
                <input className="input" id="deleteName" name="confirmName" required autoComplete="off" />
                <ConfirmButton className="btn-danger" label="Excluir família" message={`Excluir ${family.name} definitivamente, com todos os dados e as contas de quem só participava dela?`}>Excluir definitivamente</ConfirmButton>
              </form>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Nova pessoa" className="h-fit">
            <form action={createPerson} className="space-y-3">
              {fid}
              <div><label className="label" htmlFor="name">Nome</label><input className="input" id="name" name="name" required minLength={2} maxLength={120} /></div>
              <div><label className="label" htmlFor="email">E-mail</label><input className="input" id="email" name="email" type="email" required /></div>
              <div><label className="label" htmlFor="role">Papel</label><select className="input" id="role" name="role" defaultValue={admins ? 'MEMBER' : 'ADMIN'}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
              <SubmitButton className="btn w-full">Criar conta</SubmitButton>
              <p className="text-xs text-apoio">Gera um link de ativação para a pessoa definir a senha.</p>
            </form>
          </Card>
          {candidates.length > 0 && (
            <Card title="Incluir conta existente" className="h-fit">
              <form action={addExisting} className="space-y-3">
                {fid}
                <div><label className="label" htmlFor="userId">Pessoa</label><select className="input" id="userId" name="userId" required>{candidates.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.email}</option>)}</select></div>
                <div><label className="label" htmlFor="role2">Papel</label><select className="input" id="role2" name="role" defaultValue="MEMBER">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
                <SubmitButton className="btn w-full">Incluir</SubmitButton>
                <p className="text-xs text-apoio">Quem já participa de outra família não pode ser incluído.</p>
              </form>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
