/**
 * Devoção na mesa — ações na ficha (regras em devocao-rules.js).
 *
 * - Painel de Automações: linha do devoto com "Violou", "Penitência" e, para o mestre, "Liberar os PM". Com os PM presos,
 *   qualquer aumento de PM na ficha é desfeito antes de gravar.
 * - Início do combate: o mestre ativo rola o d6 de Aharadak e de Nimb e aplica a condição (regra da mesa `devoteeOmens`).
 * - Deus menor: os PM que as classes divinas ganham no lugar do segundo poder concedido ficam num efeito na ficha.
 * - Subiu de nível: cartão com a oferenda de Kallyadranoch e o botão que cobra da ficha.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, actorLevel, actorClasses } from '../core/t20.js';
import { clock } from '../core/events.js';
import { hookName } from '../core/events-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { coinsOf, totalTC, toTC, pay } from '../core/wallet.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { chatCard, postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { minorDevoteePm } from '../core/gods.js';
import { minorGod, minorGodLabel } from '../core/minor-gods.js';
import { classInfo } from '../planner/planner-rules.js';
import { PENANCE_PER_LEVEL, noObligations, violationLock, isLocked, sceneOmen, kallyOffering } from './devocao-rules.js';

const LOCK = 'devocaoBloqueio';
const OFFERING = 'oferenda';
const log = error => console.error('[T20 Toolkit] Devoção:', error);
const PM = 'system.attributes.pm.value';

export const godOf = actor => (actor?.type === 'character' ? String(actor.system?.detalhes?.divindade ?? '').trim() : '');
const violations = actor => Number(actor?.flags?.[MODULE_ID]?.aventura?.violacoes) || 0;
const lockOf = actor => actor?.flags?.[MODULE_ID]?.[LOCK] ?? null;
export const pmLocked = actor => isLocked(lockOf(actor), clock().dia);

/* ---------- Obrigações & Restrições ---------- */

/** Linhas do Painel de Automações. `keep`: não some sozinha nem entra em "Encerrar todos". */
export function devotionRows(actor) {
  const god = godOf(actor);
  if (noObligations(god)) return [];
  const n = violations(actor);
  const locked = pmLocked(actor);
  const lock = lockOf(actor);
  const value = !locked ? (n ? `${n} violação nesta aventura` : 'em dia') : lock.ate === 'penitencia' ? 'sem PM até a penitência' : 'sem PM até amanhã';
  const rows = [{ key: 'devocao.violar', label: `Obrigações de ${god}`, value, clear: 'Violou', keep: true }];
  if (locked && lock.ate === 'penitencia') rows.push({ key: 'devocao.penitencia', label: 'Penitência', value: `T$ ${PENANCE_PER_LEVEL * actorLevel(actor)} ou missão`, clear: 'Cumprir', keep: true });
  if (locked && game.user?.isGM) rows.push({ key: 'devocao.liberar', label: 'PM presos', value: 'decisão do mestre', clear: 'Liberar os PM', keep: true });
  return rows;
}

/** Violou as Obrigações & Restrições: zera os PM e prende a recuperação. Devolve o bloqueio, ou null se desistiu. */
export async function violate(actor, { ask = true } = {}) {
  const god = godOf(actor);
  if (noObligations(god)) throw new Error(`${actor.name} não perde PM por Obrigações & Restrições.`);
  const count = violations(actor) + 1;
  const lock = violationLock(count, clock().dia);
  const until = lock.ate === 'penitencia' ? 'até fazer uma penitência' : 'até amanhã';
  if (ask && !(await toolkitDialog().confirm({
    window: { title: 'Obrigações & Restrições' },
    content: `<p>${escapeHtml(actor.name)} violou as Obrigações & Restrições de <b>${escapeHtml(god)}</b>? Perde todos os PM e não os recupera ${until}.</p>`, rejectClose: false
  }))) return null;
  await actor.update({ [PM]: 0, [`flags.${MODULE_ID}.aventura.violacoes`]: count, [`flags.${MODULE_ID}.${LOCK}`]: lock });
  await postCard(actor, { tool: 'mesa', tone: 'error', title: `${actor.name} violou as Obrigações de ${god}`, rows: [['Violações na aventura', String(count)], ['PM', `0, sem recuperar ${until}`]] });
  return lock;
}

export const releasePm = actor => actor.update({ [`flags.${MODULE_ID}.-=${LOCK}`]: null });

/** Penitência: T$ 100 por nível ou missão sagrada. Devolve 'pago', 'missao' ou null. */
export async function doPenance(actor) {
  const cost = PENANCE_PER_LEVEL * actorLevel(actor);
  const how = await toolkitDialog().wait({
    window: { title: 'Penitência' },
    content: `<p>O rito de penitência (Religião, CD 20) pede um sacrifício de <b>T$ ${cost}</b> ou uma missão sagrada, de acordo com o mestre.</p>`,
    buttons: [{ action: 'pago', label: `Pagar T$ ${cost}`, default: true, callback: () => 'pago' }, { action: 'missao', label: 'Cumpriu a missão', callback: () => 'missao' }], rejectClose: false
  });
  if (!how) return null;
  if (how === 'pago' && !(await pay(actor, toTC(cost)))) { ui.notifications.warn(`${actor.name} não tem T$ ${cost}.`); return null; }
  await releasePm(actor);
  await postCard(actor, { tool: 'mesa', tone: 'success', title: 'Penitência cumprida', subtitle: actor.name, rows: [['Sacrifício', how === 'pago' ? `T$ ${cost}` : 'missão sagrada'], ['PM', 'volta a recuperar']] });
  return how;
}

/** Correção vinda do Painel de Automações ("devocao.<ação>"). */
export const applyDevotionEdit = (actor, action) => (action === 'violar' ? violate(actor) : action === 'penitencia' ? doPenance(actor) : releasePm(actor));

/** PM presos: tira da gravação qualquer aumento de PM. */
function holdPm(actor, change) {
  const next = foundry.utils.getProperty(change, PM);
  if (next === undefined || !lockOf(actor) || !pmLocked(actor) || foundry.utils.hasProperty(change, `flags.${MODULE_ID}.${LOCK}`)) return;
  const now = Number(actor.system?.attributes?.pm?.value) || 0;
  if (!(Number(next) > now)) return;
  foundry.utils.setProperty(change, PM, now);
  ui.notifications.warn(`${actor.name} violou suas Obrigações e não recupera PM ${lockOf(actor).ate === 'penitencia' ? 'até a penitência' : 'hoje'}.`);
}

/* ---------- início da cena de ação ---------- */

export async function rollOmen(actor) {
  const omen = sceneOmen(godOf(actor));
  if (!omen) return null;
  const roll = await new Roll('1d6').evaluate();
  const hit = omen.hits(roll.total);
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Devoto de ${escapeHtml(godOf(actor))} no início da cena de ação (${omen.text})${hit ? '' : ': nada acontece'}` });
  if (hit) await applyCondition(actor, omen.condition, { duracao: omen.duration, ignorarImunidade: true });
  return hit;
}

async function onRoundStart(p) {
  if (!p?.writer || Number(p.round) !== 1 || !getTableRules().devoteeOmens) return;
  const seen = new Set();
  for (const c of p.combat?.combatants ?? []) {
    if (!c.actor || seen.has(c.actor.uuid)) continue;
    seen.add(c.actor.uuid);
    await rollOmen(c.actor).catch(log);
  }
}

/* ---------- deus menor: PM no lugar do segundo poder concedido ---------- */

const MINOR_PM = 'deusMenorPm';
const minorTimers = new Map();

/** Deixa na ficha o efeito com os PM do deus menor (Guia de Deuses Menores p. 4), do tamanho certo para o nível. */
export async function syncMinorPm(actor) {
  if (!actor?.isOwner || actor.type !== 'character') return 0;
  const god = godOf(actor);
  const classes = actorClasses(actor).map(c => ({ name: c.name, variantOf: classInfo(c.name)?.variantOf ?? null }));
  const pm = minorDevoteePm(god, classes, actorLevel(actor));
  const [old, ...extra] = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[MINOR_PM] !== undefined);
  const drop = [...extra, ...(old && !pm ? [old] : [])].map(e => e.id);
  if (drop.length) await actor.deleteEmbeddedDocuments('ActiveEffect', drop);
  if (!pm) return 0;
  const data = { name: `Devoto de ${god}: +${pm} PM`, changes: [{ key: 'system.attributes.pm.bonus.total', mode: 2, value: String(pm) }], flags: { tormenta20: { durationScene: false }, [MODULE_ID]: { [MINOR_PM]: pm } } };
  if (!old) {
    await actor.createEmbeddedDocuments('ActiveEffect', [{ ...data, img: 'icons/svg/angel.svg' }]);
    ui.notifications.info(`${actor.name}: +${pm} PM por ser devoto de ${god}. Se você já somava esses PM à mão, tire-os da ficha.`);
  } else if (old.name !== data.name) await old.update(data);
  return pm;
}

const isPaladin = actor => actorClasses(actor).some(c => fold(c.name) === 'paladino');
/** Outro personagem do mundo que já é o paladino único desse deus menor (Guia de Deuses Menores p. 4). */
export function minorPaladin(god, except = null) {
  const g = minorGod(god);
  return g ? game.actors.find(a => a.type === 'character' && a.id !== except?.id && minorGod(godOf(a)) === g && isPaladin(a)) ?? null : null;
}
function warnPaladin(actor) {
  const other = actor && isPaladin(actor) ? minorPaladin(godOf(actor), actor) : null;
  if (other) ui.notifications.warn(`${minorGodLabel(minorGod(godOf(actor)))} só pode ter um paladino por vez, e ${other.name} já é (Guia de Deuses Menores p. 4).`);
}

/** Mudou o deus ou o nível nesta máquina: refaz o efeito depois que as gravações assentarem. */
function queueMinorPm(actor, userId, warn = false) {
  if (userId !== game.user?.id || actor?.type !== 'character' || actor.pack) return;
  clearTimeout(minorTimers.get(actor.uuid));
  minorTimers.set(actor.uuid, setTimeout(() => { minorTimers.delete(actor.uuid); syncMinorPm(game.actors.get(actor.id)).catch(log); if (warn) warnPaladin(game.actors.get(actor.id)); }, 800));
}
const queueByClass = (item, userId, warn = false) => { if (item?.type === 'classe') queueMinorPm(item.actor, userId, warn); };

/* ---------- oferenda a Kallyadranoch ---------- */

const pendingLevels = new Map(); // ficha → { from, timer }

function noteLevel(item, userId) {
  const actor = item?.actor;
  if (userId !== game.user?.id || item?.type !== 'classe' || fold(godOf(actor)) !== 'kallyadranoch') return;
  if (!pendingLevels.has(actor.uuid)) pendingLevels.set(actor.uuid, { from: actorLevel(actor) });
}

function settleLevel(item) {
  const entry = pendingLevels.get(item?.actor?.uuid);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    pendingLevels.delete(item.actor.uuid);
    askOffering(item.actor, entry.from, actorLevel(item.actor)).catch(log);
  }, 1500);
}

export async function askOffering(actor, from, to) {
  const value = kallyOffering(from, to, { half: getTableRules().kallyHalf });
  if (!value) return null;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: 'Oferenda a Kallyadranoch', subtitle: actor.name, rows: [['Nível', `${from}º para ${to}º`], ['Valor', `T$ ${value.toLocaleString('pt-BR')}`]], html: '<div data-t20tk-oferenda></div>' }),
    flags: { [MODULE_ID]: { [OFFERING]: { actor: actor.uuid, value } } }
  });
}

export async function payOffering(message) {
  const data = message?.flags?.[MODULE_ID]?.[OFFERING];
  const actor = data && !data.paid ? await fromUuid(data.actor) : null;
  if (!actor?.isOwner) return false;
  if (totalTC(coinsOf(actor)) < toTC(data.value) || !(await pay(actor, toTC(data.value)))) { ui.notifications.warn(`${actor.name} não tem T$ ${data.value}.`); return false; }
  await message.update({ [`flags.${MODULE_ID}.${OFFERING}.paid`]: true });
  return true;
}

function decorate(message, html) {
  const data = message.flags?.[MODULE_ID]?.[OFFERING];
  const box = data && html?.querySelector?.('[data-t20tk-oferenda]');
  if (!box || box.childElementCount) return;
  if (data.paid) { box.innerHTML = '<p>Oferenda paga.</p>'; return; }
  if (!message.isOwner) return;
  box.innerHTML = '<button type="button">Pagar a oferenda</button>';
  const button = box.firstElementChild;
  button.addEventListener('click', async ev => {
    ev.preventDefault();
    button.disabled = true;
    try { await payOffering(message); } catch (error) { log(error); }
    if (button.isConnected) button.disabled = false;
  });
}

let installed = false;
export function installDevocao() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateActor', (actor, change) => { try { holdPm(actor, change); } catch (error) { log(error); } });
  Hooks.on(hookName('roundStart'), p => { onRoundStart(p).catch(log); });
  Hooks.on('preUpdateItem', (item, change, _o, userId) => { if (change?.system && 'niveis' in change.system) noteLevel(item, userId); });
  Hooks.on('preCreateItem', (item, _d, _o, userId) => noteLevel(item, userId));
  Hooks.on('updateItem', (item, _c, _o, userId) => { settleLevel(item); queueByClass(item, userId); });
  Hooks.on('createItem', (item, _o, userId) => { settleLevel(item); queueByClass(item, userId, true); });
  Hooks.on('deleteItem', (item, _o, userId) => queueByClass(item, userId));
  Hooks.on('updateActor', (actor, change, _o, userId) => { if (foundry.utils.hasProperty(change, 'system.detalhes.divindade')) queueMinorPm(actor, userId, true); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
