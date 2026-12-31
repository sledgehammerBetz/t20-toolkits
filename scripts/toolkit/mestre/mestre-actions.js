/**
 * Ferramentas do Mestre (Fase 4 do roadmap de automações) — ganchos no Foundry.
 *
 * 1. Fila de pedidos: core/socket.js guarda na ficha de usuário do jogador o pedido feito sem mestre conectado
 *    (flag `fila`). Quando o mestre entra, a fila aparece no Painel do Mestre (ou roda sozinha, conforme a opção) e
 *    cada pedido roda como se o jogador tivesse pedido agora, com as mesmas conferências de permissão.
 * 2. Registro do combate: o mestre ativo soma, por personagem, o dano sofrido e causado, as curas, os PM gastos e as
 *    quedas; no fim do combate posta o resumo. O registro fica numa flag do combate (sobrevive a recarregar).
 * 3. Histórico de aplicações: o mestre ativo anota as mudanças de PV, PM e efeitos de todas as fichas (de qualquer
 *    usuário), agrupadas por clique, e o Desfazer geral volta a última (ou uma escolhida). Fica na memória da sessão.
 * 4. Lote do Painel: dano, metade, dobro e cura pelo applyDamageV2 do sistema (RD, imunidade e vulnerabilidade do
 *    tipo escolhido), PM pelo spendMana, condições pelo motor de condições.
 *
 * Quem grava: só o mestre ativo (isActiveGM). O que o jogador vê no chat chega por cartões sussurrados.
 * Regras em mestre-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { isActiveGM, runAs, QUEUE_FLAG, QUEUE_SETTING } from '../core/socket.js';
import { hookName, emitter } from '../core/events-rules.js';
import { escapeHtml, replaceFlag } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { poolSnapshot, poolDiff, hasDiff, undoUpdate } from '../mesa/mesa-rules.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { rollNames } from './nomes-rules.js';
import {
  MESTRE_EVENTS, QUEUE_MODES, BATCH_MODES, normalizeQueue, dequeue, emptyCombatLog, logPool, logDealt, logDown,
  combatRows, combatTotals, combatLine, pushHistory, lastUndoable, undoOrder, historyText, damageFormula
} from './mestre-rules.js';

export const SETTING_QUEUE = QUEUE_SETTING;
export const SETTING_LOG = 'mestreRegistro';
export const SETTING_HISTORY = 'mestreHistorico';
export const LOG_FLAG = 'registroCombate';
export const UNDO_OPTION = 't20tkUndo';
export const REFRESH_HOOK = 't20Toolkit.mestreRefresh';

const log = error => console.error('[T20 Toolkit] Painel do Mestre:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key) ?? fallback; } catch { return fallback; } };
const emit = emitter(log);
const refresh = () => { try { Hooks.callAll(REFRESH_HOOK); } catch (error) { log(error); } };
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

let installed = false;

/* ---------- configurações ---------- */

export function registerMestreSettings() {
  game.settings.register(MODULE_ID, SETTING_QUEUE, {
    name: 'Fila de pedidos sem mestre',
    hint: 'Quando nenhum mestre está conectado, pedidos do jogador que dependem do mestre (estoque do grupo, entregas, resultado de teste pedido, aplicar dano) ficam guardados e rodam quando o mestre entrar.',
    scope: 'world', config: true, type: String, default: 'perguntar', choices: { ...QUEUE_MODES }
  });
  game.settings.register(MODULE_ID, SETTING_LOG, {
    name: 'Resumo do combate',
    hint: 'No fim do combate, o Toolkit posta dano sofrido e causado, curas, PM gastos e quedas de cada personagem.',
    scope: 'world', config: true, type: String, default: 'mestre',
    choices: { mestre: 'Só para o mestre', todos: 'Para todos', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_HISTORY, {
    name: 'Desfazer geral no Painel do Mestre',
    hint: 'O mestre ativo anota as últimas mudanças de PV, PM e efeitos (de qualquer jogador) e pode desfazer pelo Painel do Mestre.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

/* ---------- criaturas da cena ---------- */

const viewedScene = () => globalThis.canvas?.scene ?? game.scenes?.viewed ?? null;

function statusInfo(id) {
  const s = CONFIG.statusEffects?.find?.(e => e.id === id);
  return s ? { id, name: game.i18n?.localize?.(s.name ?? s.label ?? id) ?? id, img: s.img ?? s.icon ?? '' } : null;
}

/** Linha do painel para um token (ou uma ficha fora da cena). */
function rowFor(actor, token = null, { inCombat = false, offScene = false } = {}) {
  const a = actor.system?.attributes ?? {};
  const pool = k => ({ value: Number(a[k]?.value) || 0, max: Number(a[k]?.max) || 0, temp: Number(a[k]?.temp) || 0 });
  return {
    uuid: token?.uuid ?? actor.uuid,
    actorUuid: actor.uuid,
    actorId: actor.isToken ? null : actor.id,
    name: token?.name ?? actor.name,
    img: token?.texture?.src || actor.img || '',
    kind: actor.type === 'character' ? 'character' : 'npc',
    player: !!actor.hasPlayerOwner,
    hidden: !!token?.hidden,
    inCombat, offScene,
    pv: pool('pv'), pm: pool('pm'),
    defesa: Number(a.defesa?.value) || 0,
    conds: [...(actor.statuses ?? [])].map(statusInfo).filter(Boolean)
  };
}

/**
 * Criaturas que o painel mostra: os tokens da cena vista (ficha ligada aparece uma vez) e, depois, os membros do
 * grupo que não estão nela.
 */
export async function panelRows() {
  const scene = viewedScene();
  const combat = game.combat;
  const fighting = new Set([...(combat?.combatants ?? [])].map(c => c.tokenId).filter(Boolean));
  const seen = new Set();
  const rows = [];
  for (const token of scene?.tokens ?? []) {
    const actor = token.actor;
    if (!actor) continue;
    if (!actor.isToken) { if (seen.has(actor.id)) continue; seen.add(actor.id); }
    rows.push(rowFor(actor, token, { inCombat: fighting.has(token.id) }));
  }
  try {
    const { groupMembers } = await import('../grupo/grupo-actions.js');
    for (const m of groupMembers()) if (!seen.has(m.id)) { seen.add(m.id); rows.push(rowFor(m, null, { offScene: true })); }
  } catch (error) { log(error); }
  return rows;
}

/** Ficha a partir do UUID de um token ou de uma ficha. */
async function actorOf(uuid) {
  const doc = await fromUuid(uuid);
  return doc?.documentName === 'Token' ? doc.actor : doc?.documentName === 'Actor' ? doc : null;
}

/**
 * As linhas do painel mais as fichas pedidas que não estão nele (herói fora da cena e do grupo). Devolve também os
 * pedidos com o UUID da linha: a ficha pedida pode estar na cena como token.
 */
export async function castRows(uuids = []) {
  const rows = await panelRows(), marked = [];
  for (const uuid of new Set(uuids)) {
    let row = rows.find(r => r.uuid === uuid || r.actorUuid === uuid);
    if (!row) {
      const actor = await actorOf(uuid);
      if (!actor) continue;
      rows.push(row = rowFor(actor, null, { offScene: true }));
    }
    marked.push(row.uuid);
  }
  return { rows, marked };
}

/* ---------- lote ---------- */

const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre usa o Painel do Mestre.'); };

/**
 * Aplica em lote. `modo`: dano | metade | dobro | cura | pmMenos | pmMais. `valor`: número ou fórmula (uma rolagem
 * só, a mesma para todos). `tipo`: tipo de dano do sistema (fogo, frio...; vazio = dano comum).
 * Devolve { total, count, formula }.
 */
export async function applyBatch(uuids = [], { modo = 'dano', valor = '', tipo = '' } = {}) {
  requireGM();
  const mode = BATCH_MODES[modo];
  if (!mode) throw new Error(`T20 Toolkit: modo desconhecido: ${modo}.`);
  const actors = (await Promise.all([...new Set(uuids)].map(actorOf))).filter(Boolean);
  if (!actors.length) throw new Error('T20 Toolkit: marque pelo menos uma criatura no painel.');
  const formula = damageFormula(valor, mode.pm ? '' : modo === 'cura' ? '' : tipo);
  const roll = await new Roll(formula).evaluate();
  const total = Math.max(0, Math.floor(Number(roll.total) || 0));
  for (const actor of actors) {
    try {
      if (mode.pm) await actor.spendMana(total, 0, mode.pm > 0);
      else await actor.applyDamageV2(roll, mode.mult);
    } catch (error) { log(error); ui.notifications?.warn?.(`${actor.name}: ${error.message}`); }
  }
  emit('batchApplied', { modo, total, formula, actors, writer: true });
  return { total, count: actors.length, formula };
}

/** Condição em lote: `acao` aplicar | remover. Devolve quantos mudaram. */
export async function conditionBatch(uuids = [], id, { acao = 'aplicar', duracao = '' } = {}) {
  requireGM();
  if (!id) throw new Error('T20 Toolkit: escolha a condição.');
  let n = 0;
  for (const uuid of new Set(uuids)) {
    const actor = await actorOf(uuid);
    if (!actor) continue;
    try {
      if (acao === 'remover') n += (await removeCondition(actor, id, { motivo: 'Painel do Mestre' })) ? 1 : 0;
      else n += (await applyCondition(actor, id, duracao ? { duracao } : {}))?.applied ? 1 : 0;
    } catch (error) { log(error); ui.notifications?.warn?.(`${actor.name}: ${error.message}`); }
  }
  emit('batchApplied', { modo: `condicao.${acao}`, id, count: n, writer: true });
  return n;
}

/** Dá um nome sorteado (nomes-rules.js) a cada token de NPC marcado; personagens ficam como estão. [{ antes, nome }]. */
export async function renameTokens(uuids = [], { raca = 'humano', genero = '' } = {}) {
  requireGM();
  const docs = (await Promise.all([...new Set(uuids)].map(u => fromUuid(u)))).filter(d => d?.documentName === 'Token' && d.actor?.type !== 'character');
  const used = [...new Set(docs.flatMap(d => [...(d.parent?.tokens ?? [])].map(t => t.name)))];
  const names = rollNames(raca, { gender: genero, count: docs.length, used });
  const out = [];
  for (const [i, d] of docs.entries()) {
    const antes = d.name;
    await d.update({ name: names[i] });
    out.push({ antes, nome: names[i] });
  }
  return out;
}

/** Pedido de teste (perícia ou resistência) às fichas marcadas. Tokens sem ficha própria ficam de fora. */
export async function requestBatchTest(uuids = [], { skill, cd = null, secret = false, rollMode = 'publicroll' } = {}) {
  requireGM();
  const actors = (await Promise.all([...new Set(uuids)].map(actorOf))).filter(Boolean);
  const ids = [...new Set(actors.filter(a => !a.isToken).map(a => a.id))];
  const skipped = actors.length - actors.filter(a => !a.isToken).length;
  if (!ids.length) throw new Error('T20 Toolkit: marque personagens com ficha própria (NPCs sem vínculo rolam pela ficha do token).');
  const { requestTest } = await import('../grupo/grupo-actions.js');
  const message = await requestTest({ skill, cd: cd === '' ? null : cd, actorIds: ids, secret: !!secret, rollMode });
  return { message, count: ids.length, skipped };
}

/** Descanso do sistema com as fichas marcadas (sem marcadas: o grupo). */
export async function restBatch(uuids = []) {
  requireGM();
  const { groupMembers, restGroup } = await import('../grupo/grupo-actions.js');
  const actors = (await Promise.all([...new Set(uuids)].map(actorOf))).filter(a => a?.type === 'character');
  return restGroup(actors.length ? [...new Set(actors)] : groupMembers());
}

/* ---------- fila de pedidos ---------- */

const queueMode = () => setting(SETTING_QUEUE, 'perguntar');
const queueOf = user => normalizeQueue(user?.getFlag?.(MODULE_ID, QUEUE_FLAG));
const running = new Set();

/** Pedidos guardados de todos os jogadores, mais antigos primeiro: [{ id, action, label, at, payload, userId, userName }]. */
export function pendingQueue() {
  return game.users.filter(u => !u.isGM).flatMap(u => queueOf(u).map(e => ({ ...e, userId: u.id, userName: u.name })))
    .sort((a, b) => a.at - b.at);
}

/**
 * Mestre: executa (ou recusa) pedidos de um jogador. Sem `ids`, todos dele. Cada pedido roda com as permissões de quem
 * pediu; o resultado vai num cartão sussurrado ao jogador e aos mestres. Devolve [{ id, label, ok, error, refused }].
 */
export async function runQueue(userId, ids = null, { recusar = false } = {}) {
  requireGM();
  const user = game.users.get(userId);
  if (!user) throw new Error('T20 Toolkit: jogador não encontrado.');
  if (running.has(userId)) return [];
  running.add(userId);
  try {
    const list = queueOf(user);
    const pick = ids ? list.filter(e => [].concat(ids).includes(e.id)) : list;
    if (!pick.length) return [];
    // Tira da fila antes de rodar: um segundo mestre (ou um clique duplo) não executa o mesmo pedido de novo.
    await user.update({ [`flags.${MODULE_ID}.${QUEUE_FLAG}`]: dequeue(list, pick.map(e => e.id)) });
    const out = [];
    for (const e of pick) {
      if (recusar) { out.push({ id: e.id, label: e.label, ok: false, refused: true }); continue; }
      try { await runAs(e.action, e.payload, user); out.push({ id: e.id, label: e.label, ok: true }); }
      catch (error) { out.push({ id: e.id, label: e.label, ok: false, error: error?.message ?? String(error) }); }
    }
    for (const r of out) emit('queueRun', { user, result: r, writer: true });
    await ChatMessage.create({
      speaker: { alias: 'Mestre' }, whisper: [...new Set([user.id, ...gmIds()])],
      content: chatCard({
        tool: 'mestre', tone: out.every(r => r.ok) ? 'success' : out.some(r => r.ok) ? 'warning' : 'error',
        title: recusar ? 'Pedidos recusados' : 'Pedidos feitos sem mestre', subtitle: user.name,
        rows: out.map(r => [r.label, r.ok ? 'feito' : r.refused ? 'recusado pelo mestre' : `não deu: ${r.error}`])
      }),
      flags: { [MODULE_ID]: { filaResultado: true } }
    });
    refresh();
    return out;
  } finally { running.delete(userId); }
}

/** Mestre: executa a fila de todos. Devolve quantos pedidos rodaram. */
export async function runAllQueues() {
  requireGM();
  let n = 0;
  for (const u of game.users.filter(x => !x.isGM && queueOf(x).length)) n += (await runQueue(u.id)).length;
  return n;
}

async function onGmArrives() {
  if (!isActiveGM() || queueMode() === 'off') return;
  const list = pendingQueue();
  if (!list.length) return;
  if (queueMode() === 'auto') { await runAllQueues(); return; }
  ui.notifications?.info?.(`T20 Toolkit: ${list.length} pedido${list.length === 1 ? '' : 's'} de jogadores esperando o mestre. Veja no Painel do Mestre.`);
  await ChatMessage.create({
    speaker: { alias: 'T20 Toolkit' }, whisper: [game.user.id],
    content: chatCard({ tool: 'mestre', tone: 'warning', title: 'Pedidos esperando o mestre', rows: list.slice(0, 8).map(e => [e.userName, e.label]), note: 'Abra o Painel do Mestre para executar ou recusar.' })
  });
}

function onUserUpdate(user, change) {
  if (user?.isGM || !isActiveGM()) return;
  const flat = foundry.utils.flattenObject(change ?? {});
  if (!Object.keys(flat).some(k => k.startsWith(`flags.${MODULE_ID}.${QUEUE_FLAG}`))) return;
  refresh();
  // Pedido que chegou enquanto o mestre entrava (o jogador ainda não via o mestre).
  if (queueMode() === 'auto' && queueOf(user).length) runQueue(user.id).catch(log);
}

/* ---------- histórico de aplicações e registro do combate ---------- */

const pools = new Map();   // uuid da ficha → último retrato de PV/PM visto por este cliente
let history = [];
const logs = new Map();    // id do combate → registro
const saveTimers = new Map();

const historyOn = () => setting(SETTING_HISTORY, true) !== false;
const remember = actor => { if (actor?.uuid && !pools.has(actor.uuid)) pools.set(actor.uuid, poolSnapshot(actor.system?.attributes)); };

function seedPools() {
  for (const a of game.actors ?? []) remember(a);
  for (const t of viewedScene()?.tokens ?? []) if (t.actor) remember(t.actor);
}

function record(op, userId) {
  if (!historyOn()) return;
  const user = game.users.get(userId);
  history = pushHistory(history, op, { user: userId ?? '', userName: user?.name ?? '' });
  refresh();
}

/** Histórico de aplicações deste mestre: [{ id, at, userName, text, done }], mais novo primeiro. */
export const historyList = () => [...history].reverse().map(g => ({ id: g.id, at: g.at, userName: g.userName, text: historyText(g), done: g.done, ops: g.ops.length }));

const combatFor = actor => {
  const c = game.combat;
  if (!c?.started || !actor) return null;
  return [...c.combatants].some(x => x.actor === actor || x.actor?.uuid === actor.uuid || x.actorId === actor.id) ? c : null;
};

function logOf(combat) {
  if (!logs.has(combat.id)) logs.set(combat.id, combat.getFlag?.(MODULE_ID, LOG_FLAG) ?? emptyCombatLog());
  return logs.get(combat.id);
}

function saveLog(combat, next) {
  logs.set(combat.id, next);
  clearTimeout(saveTimers.get(combat.id));
  saveTimers.set(combat.id, setTimeout(() => {
    saveTimers.delete(combat.id);
    if (game.combats.get(combat.id)) replaceFlag(combat, MODULE_ID, LOG_FLAG, logs.get(combat.id)).catch(log);
  }, 1500));
  refresh();
}

/** Registro do combate atual (ou de `combat`): { rodadas, linhas, totais }. */
export function combatLog(combat = game.combat) {
  if (!combat) return null;
  const l = logOf(combat);
  return { rodadas: Number(combat.round) || l.rodadas || 0, linhas: combatRows(l), totais: combatTotals(l) };
}

function onPoolChange(actor, options, userId) {
  if (!actor?.uuid || !isActiveGM()) return;
  const before = pools.get(actor.uuid);
  const after = poolSnapshot(actor.system?.attributes);
  pools.set(actor.uuid, after);
  if (!before) return;
  const diff = poolDiff(before, after);
  if (!hasDiff(diff)) return;
  emit('poolChanged', { actor, diff, before, after, userId, undo: !!options?.[UNDO_OPTION], reaction: !!options?.t20tkReaction, writer: true });
  if (!options?.[UNDO_OPTION]) record({ type: 'pool', actor: actor.uuid, name: actor.name, diff }, userId);
  const combat = combatFor(actor);
  if (combat) saveLog(combat, logPool(logOf(combat), actor.uuid, actor.name, diff));
}

function onEffect(kind, effect, options, userId) {
  if (!isActiveGM() || options?.[UNDO_OPTION]) return;
  const actor = effect?.parent;
  if (actor?.documentName !== 'Actor') return;
  // Cópias de efeitos de itens (transferência antiga) vêm junto com o item; não são aplicações.
  if (effect.transfer) return;
  if (kind === 'created') record({ type: 'effectCreated', actor: actor.uuid, name: actor.name, effectId: effect.id, effectName: effect.name }, userId);
  else record({ type: 'effectDeleted', actor: actor.uuid, name: actor.name, data: effect.toObject(), effectName: effect.name }, userId);
}

/** O cartão de Desfazer da Mesa para a mesma mudança fica marcado como desfeito (senão daria para desfazer duas vezes). */
async function markMesaCard(op) {
  const key = JSON.stringify(op.diff);
  const message = [...game.messages.contents].reverse().slice(0, 40).find(m => {
    const u = m.flags?.[MODULE_ID]?.mesa?.undo;
    return u && !u.done && u.actor === op.actor && JSON.stringify(u.diff) === key;
  });
  if (message) await message.update({ [`flags.${MODULE_ID}.mesa.undo.done`]: game.user.name });
}

/**
 * Desfaz um grupo do histórico (sem `id`: o último ainda não desfeito). PV e PM voltam pela diferença sobre os
 * valores de agora; efeitos criados saem; efeitos apagados voltam. Devolve { text, ops }.
 */
export async function undoLast(id = null) {
  requireGM();
  const group = id ? history.find(g => g.id === id) : lastUndoable(history);
  if (!group) throw new Error('T20 Toolkit: nada para desfazer.');
  if (group.done) throw new Error('T20 Toolkit: isso já foi desfeito.');
  // Marca antes de mexer: um segundo clique não desfaz a mesma mudança de novo.
  history = history.map(g => (g.id === group.id ? { ...g, done: game.user.name } : g));
  let ops = 0;
  for (const op of undoOrder(group)) {
    const actor = await fromUuid(op.actor);
    if (!actor) continue;
    try {
      if (op.type === 'pool') {
        const update = undoUpdate(op.diff, poolSnapshot(actor.system?.attributes));
        if (Object.keys(update).length) { await actor.update(update, { [UNDO_OPTION]: true }); ops += 1; }
        await markMesaCard(op).catch(log);
      } else if (op.type === 'effectCreated') {
        if (actor.effects.get(op.effectId)) { await actor.deleteEmbeddedDocuments('ActiveEffect', [op.effectId], { [UNDO_OPTION]: true }); ops += 1; }
      } else if (op.type === 'effectDeleted') {
        if (!actor.effects.get(op.data?._id)) { await actor.createEmbeddedDocuments('ActiveEffect', [op.data], { keepId: true, [UNDO_OPTION]: true }); ops += 1; }
      }
    } catch (error) { log(error); }
  }
  const text = historyText(group);
  emit('undone', { group: { id: group.id, text }, ops, writer: true });
  refresh();
  return { text, ops };
}

/** Esquece o histórico (testes, ou o mestre quer recomeçar). */
export function clearHistory() { history = []; refresh(); }

async function onCombatEnd(payload) {
  const combat = payload?.combat;
  if (!payload?.writer || !combat?.id) return;
  clearTimeout(saveTimers.get(combat.id));
  const l = logs.get(combat.id) ?? combat.flags?.[MODULE_ID]?.[LOG_FLAG] ?? null;
  logs.delete(combat.id);
  if (!l || !payload.started) return;
  const rows = combatRows(l);
  const totals = combatTotals(l);
  emit('combatSummary', { combat, rows, totals, rounds: payload.round, writer: true });
  const mode = setting(SETTING_LOG, 'mestre');
  if (mode === 'off' || !rows.length) return;
  await ChatMessage.create({
    speaker: { alias: 'Mestre' },
    ...(mode === 'mestre' ? { whisper: gmIds() } : {}),
    content: chatCard({
      tool: 'mestre', title: 'Resumo do combate', subtitle: `${payload.round || l.rodadas || 0} rodada${(payload.round || l.rodadas) === 1 ? '' : 's'}`,
      rows: rows.map(r => [r.nome, combatLine(r)]),
      note: `Total: ${totals.dano} de dano, ${totals.cura} PV curados, ${totals.pm} PM gastos, ${totals.quedas} queda${totals.quedas === 1 ? '' : 's'}.`
    }),
    flags: { [MODULE_ID]: { resumoCombate: { rows, totals } } }
  });
}

function onDamageApplied(p) {
  if (!p?.writer || !(p.lost > 0)) return;
  const attacker = p.message?.speakerActor ?? (p.message?.speaker?.actor ? game.actors.get(p.message.speaker.actor) : null);
  const combat = combatFor(p.actor) ?? combatFor(attacker);
  if (!attacker || !combat) return;
  saveLog(combat, logDealt(logOf(combat), attacker.uuid, attacker.name, p.lost));
}

function onDowned(p) {
  if (!p?.writer || !['caido', 'morto'].includes(p.state)) return;
  const combat = combatFor(p.actor);
  if (combat) saveLog(combat, logDown(logOf(combat), p.actor.uuid, p.actor.name));
}

/* ---------- instalar ---------- */

export function installMestre() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateActor', actor => remember(actor));
  Hooks.on('preUpdateActorDelta', delta => remember(delta?.parent?.actor));
  Hooks.on('updateActor', (actor, _change, options, userId) => { try { onPoolChange(actor, options, userId); } catch (error) { log(error); } });
  Hooks.on('updateActorDelta', (delta, _change, options, userId) => { try { onPoolChange(delta?.parent?.actor, options, userId); } catch (error) { log(error); } });
  Hooks.on('createActor', actor => remember(actor));
  Hooks.on('createToken', token => remember(token?.actor));
  Hooks.on('canvasReady', () => seedPools());
  Hooks.on('createActiveEffect', (effect, options, userId) => { try { onEffect('created', effect, options, userId); } catch (error) { log(error); } });
  Hooks.on('deleteActiveEffect', (effect, options, userId) => { try { onEffect('deleted', effect, options, userId); } catch (error) { log(error); } });
  Hooks.on(hookName('damageApplied'), p => { try { onDamageApplied(p); } catch (error) { log(error); } });
  Hooks.on(hookName('downed'), p => { try { onDowned(p); } catch (error) { log(error); } });
  Hooks.on(hookName('combatEnd'), p => { onCombatEnd(p).catch(log); });
  Hooks.on('updateUser', (user, change) => { try { onUserUpdate(user, change); } catch (error) { log(error); } });
  Hooks.once('ready', () => {
    seedPools();
    // As ações dos pedidos são registradas por arquivos que carregam no `setup`: espera um pouco.
    if (game.user?.isGM) setTimeout(() => { onGmArrives().catch(log); }, 3000);
  });
}

export { MESTRE_EVENTS, escapeHtml };
