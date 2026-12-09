const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const money = (v: string | number | null | undefined) => brl.format(Number(v ?? 0));
export const date = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
export const dateTime = (d: string | null | undefined) =>
  d ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(d)) : '—';
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
export const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const monthRange = (d = todayISO()) => {
  const [y, m] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${d.slice(0, 7)}-01`, to: `${d.slice(0, 7)}-${String(last).padStart(2, '0')}` };
};

export const ROLE_LABEL: Record<string, string> = { ADMIN: 'Administrador', MEMBER: 'Membro', VIEWER: 'Leitor' };
/** Limite de administradores por família (regra da API). */
export const MAX_FAMILY_ADMINS = 2;
export const TYPE_LABEL: Record<string, string> = { INCOME: 'Receita', EXPENSE: 'Despesa', TRANSFER_IN: 'Transf. entrada', TRANSFER_OUT: 'Transf. saída', CARD_PAYMENT: 'Pag. fatura' };
export const SCOPE_LABEL: Record<string, string> = { FAMILY: 'Família', CATEGORY: 'Categoria', ACCOUNT: 'Conta', CARD: 'Cartão', MEMBER: 'Membro' };
export const PERIOD_LABEL: Record<string, string> = { WEEKLY: 'Semanal', MONTHLY: 'Mensal', CARD_CYCLE: 'Ciclo da fatura', CUSTOM: 'Personalizado' };
export const STATUS_LABEL: Record<string, string> = { OPEN: 'Aberta', CLOSED: 'Fechada', PAID: 'Paga', PARTIAL: 'Parcial', OVERDUE: 'Vencida' };
export const isAdmin = (role: string) => role === 'ADMIN';

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" ou a data, para datas antigas. */
export const relativeTime = (d: string | null | undefined, now = Date.now()) => {
  if (!d) return null;
  const min = Math.floor((now - new Date(d).getTime()) / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return dateTime(d);
};
