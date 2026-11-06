/**
 * Grupo: quanto o jogador vê de PV e PM dos colegas e quando uma entrega precisa do aceite de quem recebe.
 * Funções puras (testadas na bateria t20-toolkit.grupo).
 */

/** PV e PM dos colegas: números, só a barra, só uma palavra ou nada. O mestre e os donos da ficha veem tudo. */
export const VITALS_MODES = Object.freeze([
  { value: 'all', label: 'Números' },
  { value: 'bars', label: 'Só a barra' },
  { value: 'status', label: 'Só o estado' },
  { value: 'none', label: 'Nada' }
]);
const VITALS = VITALS_MODES.map(m => m.value);
export const normalizeVitals = v => (VITALS.includes(v) ? v : 'all');

const PV_WORDS = ['Caído', 'Muito ferido', 'Ferido', 'Ileso'];
const PM_WORDS = ['Sem PM', 'Pouco PM', 'Mais da metade', 'PM cheio'];

/** Palavra do estado: cheio, acima da metade, acima de zero, zero ou menos. */
export function vitalsWord(kind, { value = 0, max = 0 } = {}) {
  const words = kind === 'PM' ? PM_WORDS : PV_WORDS;
  const v = Number(value) || 0, m = Number(max) || 0;
  if (v <= 0) return words[0];
  if (m > 0 && v >= m) return words[3];
  if (m > 0 && v > m / 2) return words[2];
  return words[1];
}

/**
 * Como mostrar uma barra de PV ou PM.
 * @returns {{ show: 'full'|'bar'|'word'|'none', pct: number, text: string }}
 */
export function vitalsView(kind, pool = {}, mode = 'all', full = false) {
  const value = Number(pool.value) || 0, max = Number(pool.max) || 0;
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  const m = full ? 'all' : normalizeVitals(mode);
  if (m === 'all') return { show: 'full', pct, text: `${value}/${max}` };
  if (m === 'bars') return { show: 'bar', pct, text: '' };
  if (m === 'status') return { show: 'word', pct: 0, text: vitalsWord(kind, { value, max }) };
  return { show: 'none', pct: 0, text: '' };
}

/**
 * Entrega com aceite: só quando a mesa liga, e só se a ficha de destino tem um jogador dono que não é quem entrega.
 * Estoque do grupo e fichas sem jogador recebem direto.
 * @param {object} o
 * @param {boolean} o.confirm         regra do grupo ligada
 * @param {string[]} o.receivers      ids dos jogadores (não mestres) donos da ficha de destino
 * @param {string} o.giver            id de quem entrega
 * @param {boolean} [o.stash]         destino é o estoque do grupo
 */
export function needsAcceptance({ confirm = false, receivers = [], giver = '', stash = false } = {}) {
  if (!confirm || stash) return false;
  return receivers.some(id => id && id !== giver);
}

export const OFFER_STATES = Object.freeze(['pending', 'accepted', 'declined']);

/** Oferta guardada na mensagem, normalizada (null se faltar o essencial). */
export function normalizeOffer(raw) {
  if (!raw || typeof raw !== 'object' || !raw.fromId || !raw.toId || !raw.by) return null;
  const tc = Math.floor(Number(raw.tc) || 0);
  if (!raw.itemId && !(tc > 0)) return null;
  return {
    fromId: String(raw.fromId), toId: String(raw.toId), by: String(raw.by),
    itemId: raw.itemId ? String(raw.itemId) : null,
    qty: Number.isFinite(Number(raw.qty)) && raw.qty !== null ? Math.max(1, Math.floor(Number(raw.qty))) : null,
    tc: raw.itemId ? 0 : tc,
    label: String(raw.label ?? ''),
    state: OFFER_STATES.includes(raw.state) ? raw.state : 'pending',
    doneBy: raw.doneBy ? String(raw.doneBy) : null
  };
}

/** Quem pode aceitar (dono do destino ou mestre) e quem pode recusar (também quem entregou, para cancelar). */
export function offerRights(offer, { userId = '', isGM = false, ownsTarget = false } = {}) {
  const open = offer?.state === 'pending';
  return { accept: open && (isGM || ownsTarget), decline: open && (isGM || ownsTarget || userId === offer?.by) };
}
