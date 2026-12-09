import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Banner, Card, PageHeader } from '@/components/ui';
import { moneyField, str } from '@/lib/actions';
import { api, ApiError } from '@/lib/api';
import { getFamily, getLookups } from '@/lib/family';
import { date, isAdmin, money, TYPE_LABEL } from '@/lib/format';
import { getSession } from '@/lib/server-session';
import type { Tx } from '@/lib/types';

const safeBack = (v: string | undefined, familyId: string) => (v && v.startsWith(`/f/${familyId}/`) ? v : `/f/${familyId}/lancamentos`);

async function updateTx(fd: FormData) {
  'use server';
  const familyId = str(fd, 'familyId')!;
  const id = str(fd, 'id')!;
  const back = safeBack(str(fd, 'back'), familyId);
  const self = `/f/${familyId}/lancamentos/${id}?back=${encodeURIComponent(back)}`;
  const scope = str(fd, 'scope') ?? 'this';

  // Só envia o que mudou: a API recusa, por exemplo, valor em transferências ou data em "esta e as próximas parcelas"
  const cur = await api<Tx>(`/families/${familyId}/transactions/${id}`);
  const [kind, meansId] = (str(fd, 'means') ?? '').split(':');
  const next = {
    description: str(fd, 'description'),
    notes: String(fd.get('notes') ?? '').trim(),
    amount: moneyField(fd, 'amount'),
    occurredOn: str(fd, 'occurredOn'),
    categoryId: str(fd, 'categoryId'),
    memberUserId: str(fd, 'memberUserId'),
    status: str(fd, 'status'),
  };
  const body: Record<string, string> = {};
  if (next.description && next.description !== cur.description) body.description = next.description;
  if (next.notes !== (cur.notes ?? '')) body.notes = next.notes;
  if (next.amount && next.amount !== cur.amount) body.amount = next.amount;
  if (next.occurredOn && next.occurredOn !== cur.occurredOn) body.occurredOn = next.occurredOn;
  if (next.categoryId && next.categoryId !== cur.category.id) body.categoryId = next.categoryId;
  if (next.memberUserId && next.memberUserId !== cur.member?.id) body.memberUserId = next.memberUserId;
  if (next.status && next.status !== cur.status) body.status = next.status;
  if (meansId && kind === 'acc' && meansId !== cur.account?.id) body.accountId = meansId;
  if (meansId && kind === 'card' && meansId !== cur.card?.id) body.cardId = meansId;

  let target: string;
  if (!Object.keys(body).length) target = `${back}${back.includes('?') ? '&' : '?'}ok=${encodeURIComponent('Nada mudou no lançamento')}`;
  else {
    try {
      await api(`/families/${familyId}/transactions/${id}`, { method: 'PATCH', query: { scope }, headers: { 'If-Match': String(cur.version) }, body });
      revalidatePath(`/f/${familyId}`, 'layout');
      target = `${back}${back.includes('?') ? '&' : '?'}ok=${encodeURIComponent('Lançamento atualizado')}`;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      target = `${self}&err=${encodeURIComponent(e.userMessage)}`;
    }
  }
  redirect(target);
}

export default async function EditTransactionPage({ params, searchParams }: { params: Promise<{ familyId: string; txId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { familyId, txId } = await params;
  const sp = await searchParams;
  const family = await getFamily(familyId);
  if (family.myRole === 'VIEWER') notFound();
  const [lookups, tx, session] = await Promise.all([
    getLookups(familyId),
    api<Tx>(`/families/${familyId}/transactions/${txId}`).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    getSession(),
  ]);
  const admin = isAdmin(family.myRole);
  // Membro só edita os próprios lançamentos (a API confere de novo)
  if (!admin && tx.member?.id !== session?.user.id) notFound();
  const back = safeBack(sp.back, familyId);
  // Transferências e pagamentos de fatura: só descrição e observações
  const locked = !!tx.transferGroupId || tx.type === 'CARD_PAYMENT';
  const installment = !!tx.installment;
  const kind = tx.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const cats = lookups.categories.filter((c) => c.kind === kind && (c.isActive || c.id === tx.category.id));
  const label = (id: string) => {
    const c = lookups.categories.find((x) => x.id === id)!;
    const p = c.parentId ? lookups.categories.find((x) => x.id === c.parentId) : null;
    return p ? `${p.name} › ${c.name}` : c.name;
  };
  const negative = ['EXPENSE', 'TRANSFER_OUT', 'CARD_PAYMENT'].includes(tx.type);

  return (
    <>
      <PageHeader title="Editar lançamento" subtitle={`${TYPE_LABEL[tx.type] ?? tx.type} de ${date(tx.occurredOn)} · ${negative ? '−' : '+'} ${money(tx.amount)}`} />
      <Banner err={sp.err} />
      <Card className="max-w-2xl">
        <form action={updateTx} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="familyId" value={familyId} />
          <input type="hidden" name="id" value={tx.id} />
          <input type="hidden" name="back" value={back} />

          {(locked || installment) && (
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 rounded-md bg-areia/60 px-3 py-2 text-xs text-apoio">
              {locked && <><Badge>{TYPE_LABEL[tx.type]}</Badge> Aqui dá para mudar só a descrição e as observações. Para mudar valores, exclua e lance de novo.</>}
              {installment && <><Badge color="blue">Parcela {tx.installment!.number}</Badge> Valor, data e meio de pagamento mudam só nesta parcela.</>}
            </div>
          )}

          <div className="sm:col-span-2"><label className="label" htmlFor="e-description">Descrição</label><input className="input" id="e-description" name="description" defaultValue={tx.description} required maxLength={200} /></div>

          {!locked && (
            <>
              <div><label className="label" htmlFor="e-amount">Valor (R$)</label><input className="input" id="e-amount" name="amount" defaultValue={tx.amount.replace('.', ',')} inputMode="decimal" required /></div>
              <div><label className="label" htmlFor="e-occurredOn">Data</label><input className="input" type="date" id="e-occurredOn" name="occurredOn" defaultValue={tx.occurredOn} required /></div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="e-categoryId">Categoria</label>
                <select className="input" id="e-categoryId" name="categoryId" defaultValue={tx.category.id}>{cats.map((c) => <option key={c.id} value={c.id}>{label(c.id)}</option>)}</select>
              </div>
              <div>
                <label className="label" htmlFor="e-means">Conta ou cartão</label>
                <select className="input" id="e-means" name="means" defaultValue={tx.card ? `card:${tx.card.id}` : `acc:${tx.account?.id}`}>
                  <optgroup label="Contas">{lookups.accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}</optgroup>
                  {kind === 'EXPENSE' && <optgroup label="Cartões">{lookups.cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</optgroup>}
                </select>
              </div>
              {admin && (
                <div>
                  <label className="label" htmlFor="e-memberUserId">Membro</label>
                  <select className="input" id="e-memberUserId" name="memberUserId" defaultValue={tx.member?.id ?? ''}>{lookups.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select>
                </div>
              )}
              <div>
                <label className="label" htmlFor="e-status">Situação</label>
                <select className="input" id="e-status" name="status" defaultValue={tx.status}><option value="CLEARED">Efetivado</option><option value="PENDING">Pendente</option></select>
              </div>
              {installment && (
                <div>
                  <label className="label" htmlFor="e-scope">Aplicar descrição e categoria em</label>
                  <select className="input" id="e-scope" name="scope" defaultValue="this">
                    <option value="this">Só esta parcela</option>
                    <option value="future">Esta e as próximas</option>
                    <option value="all">Todas as parcelas</option>
                  </select>
                </div>
              )}
            </>
          )}

          <div className="sm:col-span-2"><label className="label" htmlFor="e-notes">Observações</label><textarea className="input min-h-20" id="e-notes" name="notes" defaultValue={tx.notes ?? ''} maxLength={2000} /></div>

          <div className="sm:col-span-2 flex items-center justify-end gap-2">
            <Link href={back} className="btn-secondary">Cancelar</Link>
            <SubmitButton>Salvar alterações</SubmitButton>
          </div>
        </form>
      </Card>
    </>
  );
}
