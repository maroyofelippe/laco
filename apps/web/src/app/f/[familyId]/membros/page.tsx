import type { Metadata } from 'next';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { CopyButton } from '@/components/CopyButton';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Banner, Card, PageHeader } from '@/components/ui';
import { runAction, str } from '@/lib/actions';
import { api, ApiError } from '@/lib/api';
import { getFamily } from '@/lib/family';
import { date, dateTime, isAdmin, MAX_FAMILY_ADMINS, ROLE_LABEL } from '@/lib/format';
import { getSession } from '@/lib/server-session';
import type { Member } from '@/lib/types';

// O link do convite aparece na URL desta página: não vazar por Referer
export const metadata: Metadata = { referrer: 'no-referrer' };

interface Invitation { id: string; email: string; role: string; status: string; expiresAt: string; createdAt: string; invitedBy: string }

const INVITE_STATUS: Record<string, string> = { PENDING: 'Pendente', ACCEPTED: 'Aceito', REVOKED: 'Cancelado', EXPIRED: 'Expirado' };

/** Cria o convite e volta com o link para ser encaminhado (não há envio de e-mail). */
async function invite(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId')!;
  const back = `/f/${familyId}/membros`;
  let target: string;
  try {
    const r = await api<{ email: string; inviteUrl: string }>(`/families/${familyId}/invitations`, { method: 'POST', body: { email: str(fd, 'email'), role: str(fd, 'role') } });
    revalidatePath(back);
    target = `${back}?link=${encodeURIComponent(r.inviteUrl)}&para=${encodeURIComponent(r.email)}`;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    target = `${back}?err=${encodeURIComponent(e.userMessage)}`;
  }
  redirect(target);
}

async function changeRole(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId')!;
  await runAction(`/f/${familyId}/membros`, 'Papel atualizado', async () => {
    await api(`/families/${familyId}/members/${str(fd, 'userId')}`, { method: 'PATCH', body: { role: str(fd, 'role') } });
    revalidatePath(`/f/${familyId}`, 'layout');
  });
}

async function removeMember(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId')!;
  await runAction(`/f/${familyId}/membros`, 'Pessoa removida da família', async () => {
    await api(`/families/${familyId}/members/${str(fd, 'userId')}`, { method: 'DELETE' });
    revalidatePath(`/f/${familyId}`, 'layout');
  });
}

async function revokeInvite(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId')!;
  await runAction(`/f/${familyId}/membros`, 'Convite cancelado', async () => {
    await api(`/families/${familyId}/invitations/${str(fd, 'id')}`, { method: 'DELETE' });
  });
}

export default async function MembersPage({ params, searchParams }: { params: Promise<{ familyId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { familyId } = await params;
  const sp = await searchParams;
  const family = await getFamily(familyId);
  if (!isAdmin(family.myRole)) notFound();
  const [members, invitations, session] = await Promise.all([api<Member[]>(`/families/${familyId}/members`), api<Invitation[]>(`/families/${familyId}/invitations`), getSession()]);
  const me = session?.user.id;
  const active = members.filter((m) => m.status !== 'REMOVED');
  const admins = active.filter((m) => m.role === 'ADMIN').length;
  const pendingAdminInvites = invitations.filter((i) => i.status === 'PENDING' && i.role === 'ADMIN').length;
  const adminSlot = admins < MAX_FAMILY_ADMINS;
  const inviteRoles = ['MEMBER', 'VIEWER', ...(adminSlot ? ['ADMIN'] : [])];
  const hidden = (userId: string) => (<><input type="hidden" name="familyId" value={familyId} /><input type="hidden" name="userId" value={userId} /></>);

  return (
    <>
      <PageHeader title="Pessoas da família" subtitle="Convide, mude o papel ou remova membros e leitores. Cada pessoa participa de uma única família." />
      <Banner ok={sp.ok} err={sp.err} />
      {sp.link && (
        <div role="status" className="mb-5 rounded-md border border-acento/50 bg-acento/10 p-4 text-sm text-tinta">
          <p className="font-semibold">Convite criado{sp.para ? ` para ${sp.para}` : ''}.</p>
          <p className="mt-1 text-apoio">Envie este link para a pessoa (por WhatsApp, por exemplo). Ele vale por 7 dias, só para este e-mail e só para esta família. Por segurança, ele não aparece de novo depois que você sair desta tela.</p>
          <div className="mt-3 flex gap-2">
            <input className="input font-mono text-xs" value={sp.link} readOnly aria-label="Link do convite" />
            <CopyButton text={sp.link} label="Copiar link" />
          </div>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={`Pessoas (${active.length})`}>
            <p className="mb-3 text-xs text-apoio">Administradores: {admins} de {MAX_FAMILY_ADMINS}. Só o administrador do sistema altera ou remove outro administrador.</p>
            <div className="-mx-5 overflow-x-auto">
              <table className="table">
                <thead><tr><th>Nome</th><th>Papel</th><th>Status</th><th>Desde</th><th /></tr></thead>
                <tbody>
                  {active.map((m) => {
                    const self = m.userId === me;
                    const otherAdmin = m.role === 'ADMIN' && !self;
                    const roles = m.role === 'ADMIN' ? ['ADMIN', 'MEMBER', 'VIEWER'] : ['MEMBER', 'VIEWER', ...(adminSlot ? ['ADMIN'] : [])];
                    // Admin pode deixar o papel só se outro administrador continuar
                    const canChange = !otherAdmin && (!self || admins > 1);
                    return (
                      <tr key={m.userId}>
                        <td><div className="font-medium">{m.name}{self && <span className="ml-1 text-xs text-apoio">(você)</span>}</div><div className="text-xs text-apoio">{m.email}</div></td>
                        <td>
                          {canChange ? (
                            <form action={changeRole} className="flex items-center gap-1">
                              {hidden(m.userId)}
                              <select name="role" defaultValue={m.role} className="input !w-36 !py-1" aria-label={`Papel de ${m.name}`}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                              <button className="btn-secondary !py-1 text-xs">Salvar</button>
                            </form>
                          ) : <Badge color={m.role === 'ADMIN' ? 'blue' : 'gray'}>{ROLE_LABEL[m.role] ?? m.role}</Badge>}
                        </td>
                        <td><Badge color={m.status === 'ACTIVE' ? 'green' : 'amber'}>{m.status === 'ACTIVE' ? 'Ativo' : 'Suspenso'}</Badge></td>
                        <td className="text-apoio">{date(m.joinedAt)}</td>
                        <td className="text-right">
                          {!self && !otherAdmin && (
                            <form action={removeMember}>{hidden(m.userId)}<button className="btn-danger">Remover</button></form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Convites">
            <div className="-mx-5 overflow-x-auto">
              <table className="table">
                <thead><tr><th>E-mail</th><th>Papel</th><th>Status</th><th>Expira</th><th>Por</th><th /></tr></thead>
                <tbody>
                  {invitations.map((i) => (
                    <tr key={i.id}>
                      <td>{i.email}</td><td>{ROLE_LABEL[i.role] ?? i.role}</td>
                      <td><Badge color={i.status === 'PENDING' ? 'amber' : i.status === 'ACCEPTED' ? 'green' : 'gray'}>{INVITE_STATUS[i.status] ?? i.status}</Badge></td>
                      <td className="text-apoio">{dateTime(i.expiresAt)}</td><td className="text-apoio">{i.invitedBy}</td>
                      <td className="text-right">
                        {i.status === 'PENDING' && (
                          <div className="flex justify-end gap-2">
                            {/* Um novo convite para o mesmo e-mail substitui o anterior e gera outro link */}
                            <form action={invite}><input type="hidden" name="familyId" value={familyId} /><input type="hidden" name="email" value={i.email} /><input type="hidden" name="role" value={i.role} /><button className="btn-secondary">Novo link</button></form>
                            <form action={revokeInvite}><input type="hidden" name="familyId" value={familyId} /><input type="hidden" name="id" value={i.id} /><button className="btn-danger">Cancelar</button></form>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!invitations.length && <tr><td colSpan={6} className="text-center text-apoio">Nenhum convite enviado.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
        <Card title="Convidar alguém" className="h-fit">
          <form action={invite} className="space-y-3">
            <input type="hidden" name="familyId" value={familyId} />
            <div><label className="label" htmlFor="email">E-mail</label><input className="input" type="email" id="email" name="email" required /></div>
            <div>
              <label className="label" htmlFor="role">Papel</label>
              <select className="input" id="role" name="role" defaultValue="MEMBER">{inviteRoles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            </div>
            <SubmitButton className="btn w-full">Gerar convite</SubmitButton>
            <ul className="list-disc space-y-1 pl-4 text-xs text-apoio">
              <li><strong>Membro</strong>: lança e edita só os próprios lançamentos e vê os relatórios.</li>
              <li><strong>Leitor</strong>: só consulta, e apenas pelo painel web.</li>
              <li><strong>Administrador</strong>: gerencia a família e as pessoas{adminSlot ? '' : ' (limite de administradores atingido)'}.</li>
            </ul>
            {pendingAdminInvites > 0 && <p className="text-xs text-apoio">Há {pendingAdminInvites} convite(s) de administrador pendente(s): ele(s) só será(ão) aceito(s) se ainda houver vaga.</p>}
          </form>
        </Card>
      </div>
    </>
  );
}
