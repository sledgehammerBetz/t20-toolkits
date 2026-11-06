/**
 * Monitor de dinheiro (Regras da mesa `moneyMonitor`): quando as moedas de uma ficha mudam, o mestre recebe um cartão
 * sussurrado com antes, mudança e agora. Mudanças seguidas da mesma ficha viram um cartão só (espera 3 s de calma).
 * 'players': só o que os jogadores mudam; 'all': também o que o mestre e as macros mudam.
 * As ferramentas do Toolkit que já postam o próprio cartão (Loja, Fabricação, Forja) marcam o update com MONEY_OPTION
 * e não geram aviso repetido.
 */
import { MODULE_ID } from '../../constants.js';
import { getTableRules } from './table-rules.js';
import { MONEY_OPTION, totalTC, formatTC } from './wallet.js';
import { chatCard } from '../ui/chat.js';

export const MONEY_KEYS = Object.freeze(['to', 'tp', 'tc', 'tl']);
const LABEL = { to: 'TO', tp: 'T$', tc: 'TC', tl: 'TL' };
export const GROUP_MS = 3000;

const num = v => Math.floor(Number(v) || 0);

/** Moedas (com TL) de `system.dinheiro`. */
export const moneyOf = d => Object.fromEntries(MONEY_KEYS.map(k => [k, num(d?.[k])]));

/** Diferença moeda a moeda: { to, tp, tc, tl }. */
export const moneyDelta = (before, after) => Object.fromEntries(MONEY_KEYS.map(k => [k, num(after?.[k]) - num(before?.[k])]));

export const hasDelta = d => MONEY_KEYS.some(k => d?.[k]);

/** "+2 TO, −15 T$" (só o que mudou). */
export function formatDelta(d) {
  return MONEY_KEYS.filter(k => d?.[k]).map(k => `${d[k] > 0 ? '+' : '−'}${Math.abs(d[k])} ${LABEL[k]}`).join(', ');
}

/** "2 TO, 5 T$, 0 TC" (TL só se houver). */
export const formatMoney = m => MONEY_KEYS.filter(k => k !== 'tl' || m?.tl).map(k => `${num(m?.[k])} ${LABEL[k]}`).join(', ');

/** Este update entra no aviso? Pura, para os testes. */
export function shouldAnnounce({ mode = 'off', byGM = false, option = false } = {}) {
  if (option || mode === 'off') return false;
  return mode === 'all' || !byGM;
}

/** Cartão do monitor (HTML). */
export function monitorCard(name, before, after) {
  const d = moneyDelta(before, after);
  const net = totalTC(after) - totalTC(before);
  return chatCard({
    tool: 'loja', tone: net >= 0 ? 'success' : 'warning', title: `${name}: moedas mudaram`,
    rows: [['Antes', formatMoney(before)], ['Mudança', `${formatDelta(d)}${net ? ` (${net > 0 ? '+' : '−'}${formatTC(Math.abs(net))})` : ''}`], ['Agora', formatMoney(after)]]
  });
}

const snapshots = new Map();   // uuid → moedas antes deste update
const pending = new Map();     // uuid → { before, timer }

const touchesMoney = change => !!change?.system?.dinheiro || Object.keys(change ?? {}).some(k => k.startsWith('system.dinheiro'));

function onPreUpdate(actor, change) {
  if (!actor || !touchesMoney(change)) return;
  snapshots.set(actor.uuid, moneyOf(actor.system?.dinheiro));
}

function onUpdate(actor, change, options, userId) {
  if (!actor || !touchesMoney(change)) return;
  const prior = snapshots.get(actor.uuid);
  snapshots.delete(actor.uuid);
  if (userId !== game.user?.id) return;
  let mode = 'off';
  try { mode = getTableRules().moneyMonitor; } catch { /* sem regras */ }
  const byGM = !!game.users?.get(userId)?.isGM;
  if (!shouldAnnounce({ mode, byGM, option: !!options?.[MONEY_OPTION] })) return;
  let entry = pending.get(actor.uuid);
  if (!entry) {
    if (!prior) return;
    entry = { before: prior };
    pending.set(actor.uuid, entry);
  }
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    pending.delete(actor.uuid);
    flush(actor.uuid, entry.before).catch(error => console.error('[T20 Toolkit] Monitor de dinheiro:', error));
  }, GROUP_MS);
}

async function flush(uuid, before) {
  const actor = await fromUuid(uuid);
  if (!actor) return;
  const after = moneyOf(actor.system?.dinheiro);
  if (!hasDelta(moneyDelta(before, after))) return;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: monitorCard(actor.name, before, after),
    whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id),
    flags: { [MODULE_ID]: { moneyMonitor: { actor: uuid, before, after } } }
  });
}

let installed = false;
export function installMoneyMonitor() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateActor', onPreUpdate);
  Hooks.on('updateActor', onUpdate);
}
