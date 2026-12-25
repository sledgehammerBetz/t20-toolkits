/**
 * Contador de ações por turno (JdA p. 233), sem Foundry. Uma ação padrão e uma de movimento; a padrão pode virar outra
 * de movimento e a completa gasta as duas. Só ajuda a lembrar: nada aqui impede uma ação.
 *
 * Estado: { r: rodada, a: já atacou neste turno, s: [{ t: 'p' | 'm' | 'x', on: gasta, w: padrão trocada por movimento }] }.
 * O estado de outra rodada vale como novo, então ninguém precisa zerar nada quando o turno começa.
 */
export const BOOK = 'JdA p. 233';
export const LABELS = Object.freeze({ p: 'Padrão', m: 'Movimento', x: 'Extra' });
export const MAX_EXTRA = 4;

const fresh = round => ({ r: round, a: false, s: [{ t: 'p', on: false, w: false }, { t: 'm', on: false, w: false }] });
/** Estado da rodada `round`: o guardado, se for dela, ou um novo. */
export function turnState(stored, round) {
  if (!stored || stored.r !== round || !Array.isArray(stored.s)) return fresh(round);
  return { r: round, a: !!stored.a, s: stored.s.filter(x => LABELS[x?.t]).map(x => ({ t: x.t, on: !!x.on, w: x.t === 'p' && !!x.w })) };
}
export const slotLabel = slot => (slot.w ? LABELS.m : LABELS[slot.t]);

/** Clique num marcador: gasta ou devolve. A extra sai no segundo clique. */
export function toggleSlot(state, i) {
  const slot = state.s[i];
  if (!slot) return state;
  if (slot.t === 'x' && slot.on) return { ...state, s: state.s.filter((_, j) => j !== i) };
  return { ...state, s: state.s.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) };
}
export const canSwap = state => state.s.some(x => x.t === 'p' && !x.on);
/** Troca a padrão livre por uma de movimento, ou desfaz a troca. */
export const swapSlot = state => ({ ...state, s: state.s.map(x => (x.t === 'p' && !x.on ? { ...x, w: !x.w } : x)) });
/** Ação a mais, de um poder ou de uma base. */
export const addExtra = state => (state.s.filter(x => x.t === 'x').length >= MAX_EXTRA ? state : { ...state, s: [...state.s, { t: 'x', on: false, w: false }] });

/**
 * O que um uso gasta: 'action', 'move' ou 'full' (chaves de execução do sistema), 'attack' para o ataque com arma,
 * ou '' quando não conta. `info`: o que core/events.js leu da mensagem; `execution`: a execução já com aprimoramentos.
 */
export function actionOf({ itemType = '', attack = null, execution = '' } = {}) {
  if (itemType === 'magia') return ['action', 'move', 'full'].includes(execution) ? execution : '';
  return itemType === 'arma' && attack ? 'attack' : '';
}

/**
 * Marca um uso. Devolve { state, over }: `over` diz que não havia ação livre (só para avisar).
 * Do segundo ataque em diante não marca de novo: ataques a mais vêm da mesma ação ou de poderes.
 */
export function spendAction(state, kind) {
  if (kind === 'attack' && state.a) return { state, over: false };
  const s = state.s.map(x => ({ ...x })), free = test => s.find(x => !x.on && test(x));
  const standard = () => free(x => x.t === 'p' && !x.w) ?? free(x => x.t === 'x') ?? free(x => x.t === 'p');
  const move = () => free(x => x.t === 'm' || x.w) ?? free(x => x.t === 'x') ?? free(x => x.t === 'p');
  let over = false;
  const use = (slot, asMove = false) => { if (!slot) { over = true; return; } slot.on = true; if (slot.t === 'p') slot.w = asMove; };
  if (kind === 'move') use(move(), true);
  else { use(standard()); if (kind === 'full') use(free(x => x.t === 'm' || x.w) ?? free(x => x.t === 'x')); }
  return { state: { ...state, a: state.a || kind === 'attack', s }, over };
}
