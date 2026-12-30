/**
 * Camada comum de eventos do T20 Toolkit (Fase 0 do roadmap de automações).
 *
 * O módulo escuta o Foundry e o Tormenta20 1.5.015 uma vez, classifica o que aconteceu e repassa com
 * `Hooks.callAll('t20Toolkit.<evento>', dados)`. As automações ouvem esses eventos em vez de cada uma ler o chat
 * e o combate do seu jeito. Lista dos eventos em EVENTS (core/events-rules.js).
 *
 * Regra única de quem grava: todo evento chega com `writer`. Só o cliente com `writer: true` grava documentos
 * (o mestre ativo nos eventos de combate, cena e dia; o autor da mensagem nas rolagens; quem descansou no descanso).
 * Quem não é dono do documento pede ao mestre com gmCall (core/socket.js).
 *
 * Fontes conferidas no sistema 1.5.015:
 * - Rolagens: cartão do item (flags tormenta20.itemData, data-item-id) e cartão de perícia/atributo do ator
 *   (flags tormenta20.rollTotal, sem a chave da perícia: o Toolkit grava a chave em preCreateChatMessage).
 *   roll.options.type = attack | damage. Os alvos são gravados na mensagem por quem rola, no momento da rolagem.
 * - Turnos: combatTurnChange (Foundry V13, todos os clientes, depois da troca).
 * - Cena: o botão "Terminar Cena" (apps/time-segment.mjs) não chama gancho e só limpa efeitos de cena de personagens;
 *   reconhecemos o cartão "Cena Finalizada" que ele posta e limpamos os NPCs também (opção do mundo).
 * - Dia: updateWorldTime. Descanso: Actor#descanso(modificador, modPV, modPM, ...).
 * - Uso de item: o sistema não tem gancho antes de usar um item; envolvemos Item#roll (portão de uso).
 */
import { MODULE_ID } from '../../constants.js';
import { isActiveGM, registerGmAction, gmCall } from './socket.js';
import { messageItem, escapeHtml, useData } from './t20.js';
import {
  hookName, classifyMessage, isSceneEndContent, turnTransition, daysCrossed, dayIndex,
  periodKey, usedIn, spendUse, restCondition
} from './events-rules.js';

export const CLOCK_SETTING = 'eventosRelogio';
export const NPC_SCENE_SETTING = 'eventosCenaNpcs';
const USES_FLAG = 'usos';
const LOG_SIZE = 40;

let installed = false;
const cache = new Map();
const log = [];
let pendingTest = null;
const gates = [];

/* ---------- emitir ---------- */

function emit(name, data) {
  const payload = Object.freeze({ event: name, at: Date.now(), ...data });
  log.push({ event: name, at: payload.at, writer: !!payload.writer, resumo: summary(name, payload) });
  if (log.length > LOG_SIZE) log.shift();
  try { Hooks.callAll(hookName(name), payload); }
  catch (error) { console.error(`[T20 Toolkit] Evento ${name}:`, error); }
  return payload;
}

function summary(name, p) {
  if (name === 'roll') return `${p.actor?.name ?? '?'}: ${p.kinds?.join('+')}${p.key ? ` (${p.key})` : ''}${p.total != null ? ` = ${p.total}` : ''}`;
  if (name === 'turnStart' || name === 'turnEnd') return `${p.combatant?.name ?? '?'}, rodada ${p.round}`;
  if (name === 'roundStart') return `rodada ${p.round}`;
  if (name === 'sceneEnd') return `cena ${p.scene} (${p.source})`;
  if (name === 'dayPass') return `${p.days} dia(s), dia ${p.day}`;
  if (name === 'rest') return `${p.actor?.name ?? '?'}: ${p.condicao}`;
  return '';
}

/** Últimos eventos deste cliente (para diagnóstico). */
export const eventLog = () => log.map(e => ({ ...e }));

/* ---------- relógio de cena e dia ---------- */

export function registerEventsSettings() {
  game.settings.register(MODULE_ID, CLOCK_SETTING, {
    scope: 'world', config: false, type: Object, default: { cena: 1, inicio: 0 }
  });
  game.settings.register(MODULE_ID, NPC_SCENE_SETTING, {
    name: 'Terminar Cena: limpar NPCs também',
    hint: 'O botão "Terminar Cena" do sistema só tira os efeitos "até o fim da cena" dos personagens. Ligado, o Toolkit tira também os dos NPCs da cena.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

const secondsPerDay = () => {
  const d = game.time?.calendar?.days;
  const s = (Number(d?.hoursPerDay) || 24) * (Number(d?.minutesPerHour) || 60) * (Number(d?.secondsPerMinute) || 60);
  return s > 0 ? s : 86400;
};

/** Relógio atual: { cena, inicio, dia, combate, rodada }. */
export function clock() {
  let stored = {};
  try { stored = game.settings.get(MODULE_ID, CLOCK_SETTING) ?? {}; } catch {}
  const combat = game.combat?.started ? game.combat : null;
  return {
    cena: Math.max(1, Number(stored.cena) || 1),
    inicio: Number(stored.inicio) || 0,
    dia: dayIndex(game.time?.worldTime, secondsPerDay()),
    combate: combat?.id ?? null,
    rodada: combat ? Number(combat.round) || 0 : 0
  };
}

const sceneActors = () => {
  const set = new Set();
  for (const t of (canvas?.scene ?? game.scenes?.viewed)?.tokens ?? []) if (t.actor) set.add(t.actor);
  return [...set];
};

const sceneEffects = actor => [...(actor?.effects ?? [])].filter(e => e.getFlag?.('tormenta20', 'durationScene'));

/** Tira os efeitos "até o fim da cena" dos atores da cena. Devolve [{ actor, nomes }]. */
async function clearSceneEffects({ npcsOnly = false } = {}) {
  const out = [];
  for (const actor of sceneActors()) {
    if (npcsOnly && actor.type === 'character') continue;
    const effects = sceneEffects(actor);
    if (!effects.length) continue;
    try {
      await actor.deleteEmbeddedDocuments('ActiveEffect', effects.map(e => e.id));
      out.push({ actor, nomes: effects.map(e => e.name) });
    } catch (error) { console.error('[T20 Toolkit] Fim da cena:', error); }
  }
  return out;
}

const npcCleanup = () => { try { return game.settings.get(MODULE_ID, NPC_SCENE_SETTING) !== false; } catch { return true; } };

/**
 * Encerra a cena pelo Toolkit (mestre): tira os efeitos de cena de todos os atores da cena, posta o cartão
 * "Cena Finalizada" e dispara t20Toolkit.sceneEnd em todos os clientes.
 */
export async function endScene() {
  if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre encerra a cena.');
  const removed = await clearSceneEffects();
  const lines = removed.map(r => `<br><b>${escapeHtml(r.actor.name)}</b> ${r.nomes.map(n => `<i>${escapeHtml(n)}</i>`).join(', ')}`).join('');
  const content = `<div class='tormenta20 chat-card item-card'>
    <header class='card-header flexrow'><h3 class="item-name"><i class="fa-solid fa-clapperboard"></i> Cena Finalizada</h3></header>
    <div class='card-content'>A cena atual foi terminada pelo mestre.${lines ? ` Os seguintes efeitos foram removidos:${lines}` : ''}</div>
  </div>`;
  return ChatMessage.create({ content, speaker: ChatMessage.getSpeaker(), flags: { [MODULE_ID]: { sceneEnd: true } } });
}

/** O mestre passa `dias` dias no relógio do mundo (dispara t20Toolkit.dayPass). */
export async function passDays(dias = 1) {
  if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre passa o tempo.');
  const n = Math.floor(Number(dias) || 0);
  if (n < 1) throw new Error('T20 Toolkit: passe pelo menos 1 dia.');
  return game.time.advance(n * secondsPerDay());
}

function isSceneEndMessage(message) {
  if (!message?.author?.isGM) return false;
  return !!message.flags?.[MODULE_ID]?.sceneEnd || isSceneEndContent(message.content);
}

async function onSceneEnd(message) {
  const fromToolkit = !!message.flags?.[MODULE_ID]?.sceneEnd;
  const now = clock();
  const writer = isActiveGM();
  if (writer) {
    // O botão do sistema já limpou os personagens; os NPCs ficam por nossa conta.
    if (!fromToolkit && npcCleanup()) await clearSceneEffects({ npcsOnly: true });
    await game.settings.set(MODULE_ID, CLOCK_SETTING, { cena: now.cena + 1, inicio: Number(game.time?.worldTime) || 0 }).catch(error => console.error('[T20 Toolkit] Relógio de cena:', error));
  }
  emit('sceneEnd', { scene: now.cena, next: now.cena + 1, sceneDoc: canvas?.scene ?? game.scenes?.viewed ?? null, message, source: fromToolkit ? 'toolkit' : 'sistema', writer });
}

/* ---------- usos por cena, dia ou rodada ---------- */

const usesOf = actor => actor?.flags?.[MODULE_ID]?.[USES_FLAG] ?? {};

/** Usos já gastos de `key` no período (`per`: cena, dia ou rodada). */
export function usesUsed(actor, key, per = 'cena') {
  return usedIn(usesOf(actor)[key], periodKey(per, clock()));
}

/** Quantos usos restam com limite `max`. */
export const usesLeft = (actor, key, { per = 'cena', max = 1 } = {}) => Math.max(0, (Number(max) || 0) - usesUsed(actor, key, per));

async function writeUse(actor, key, per, max, amount) {
  const period = periodKey(per, clock());
  const r = spendUse(usesOf(actor)[key], period, { max, amount });
  if (r.ok) await actor.update({ [`flags.${MODULE_ID}.${USES_FLAG}.${key}`]: r.next });
  return { ok: r.ok, used: r.used, left: r.left, period };
}

/**
 * Gasta um uso de `key` ("1 vez por cena"). Devolve { ok, used, left, period }; ok false quando já esgotou.
 * Jogador sem ser dono da ficha pede ao mestre.
 */
export async function spendActorUse(actor, key, { per = 'cena', max = 1, amount = 1 } = {}) {
  if (!actor || !key) throw new Error('T20 Toolkit: informe o personagem e o nome do uso.');
  if (actor.isOwner) return writeUse(actor, key, per, max, amount);
  return gmCall('eventos.usar', { uuid: actor.uuid, key, per, max, amount });
}

/** Zera um contador (ou todos, sem `key`). */
export async function resetActorUses(actor, key = null) {
  if (!actor?.isOwner) throw new Error(`T20 Toolkit: você não controla ${actor?.name ?? 'essa ficha'}.`);
  if (key) return actor.update({ [`flags.${MODULE_ID}.${USES_FLAG}.-=${key}`]: null });
  return actor.update({ [`flags.${MODULE_ID}.-=${USES_FLAG}`]: null });
}

/* ---------- rolagens ---------- */

/**
 * Lê a mensagem uma vez e guarda o resultado (por id). renderChatMessageHTML e as automações usam isto em vez de
 * reclassificar. Devolve null quando a mensagem não é rolagem nem cartão de item.
 */
export function readMessage(message) {
  if (!message) return null;
  if (message.id && cache.has(message.id)) return cache.get(message.id);
  const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null) ?? null;
  const item = messageItem(actor, message);
  const info = classifyMessage({
    t20: message.flags?.tormenta20 ?? {},
    tk: message.flags?.[MODULE_ID] ?? {},
    rolls: message.rolls ?? [],
    itemType: item?.type ?? null
  });
  const out = info ? Object.freeze({ ...info, actor, item, message, user: message.author ?? null }) : null;
  if (message.id) {
    cache.set(message.id, out);
    if (cache.size > 300) cache.delete(cache.keys().next().value);
  }
  return out;
}

/** Quem rola grava na mensagem a perícia rolada, os alvos marcados e o que a janela de uso mudou no item. */
function stampMessage(message, data, _options, userId) {
  if (userId !== game.user?.id) return;
  // O sistema cria a mensagem com chaves "tormenta20.rollTotal"; no documento elas já vêm expandidas.
  const t20 = message.flags?.tormenta20 ?? {};
  const hasRolls = (message.rolls ?? []).length > 0;
  if (!hasRolls && !t20.itemData) return;
  const stamp = {};
  const p = pendingTest;
  if (p && 'rollTotal' in t20 && message.speaker?.actor === p.actorId) stamp.roll = { kind: p.kind, key: p.key };
  const targets = [...(game.user?.targets ?? [])].map(t => t.document?.uuid).filter(Boolean);
  if (targets.length) stamp.targets = targets;
  // Só o item vivo do sistema traz as mudanças; mensagem copiada ou importada vem com dados simples.
  const used = data?.flags?.tormenta20?.itemData ?? data?.flags?.['tormenta20.itemData'];
  if (used?._source) stamp.uso = useData(used);
  if (Object.keys(stamp).length) message.updateSource({ [`flags.${MODULE_ID}`]: { ...(message.flags?.[MODULE_ID] ?? {}), ...stamp } });
}

function onCreateMessage(message) {
  if (isSceneEndMessage(message)) { onSceneEnd(message).catch(error => console.error('[T20 Toolkit] Fim da cena:', error)); return; }
  const info = readMessage(message);
  if (!info) return;
  emit('roll', { ...info, writer: message.author?.id === game.user?.id });
}

/** Perícia e atributo: o cartão do sistema não guarda a chave; anotamos enquanto a rolagem acontece. */
function wrapTests() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto || proto.rollPericia?.t20tkEvents) return;
  for (const [method, kind] of [['rollPericia', 'pericia'], ['rollAtributo', 'atributo']]) {
    const original = proto[method];
    if (typeof original !== 'function') continue;
    const wrapped = async function (key, ...rest) {
      const mine = { actorId: this.id, kind, key };
      pendingTest = mine;
      try { return await original.call(this, key, ...rest); }
      finally { if (pendingTest === mine) pendingTest = null; }
    };
    wrapped.t20tkEvents = true;
    proto[method] = wrapped;
  }
}

/* ---------- descanso ---------- */

function wrapRest() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.descanso || proto.descanso.t20tkEvents) return;
  const original = proto.descanso;
  const wrapped = async function (modificador = 1, ...rest) {
    const before = { pv: Number(this.system?.attributes?.pv?.value) || 0, pm: Number(this.system?.attributes?.pm?.value) || 0 };
    const result = await original.call(this, modificador, ...rest);
    const after = { pv: Number(this.system?.attributes?.pv?.value) || 0, pm: Number(this.system?.attributes?.pm?.value) || 0 };
    emit('rest', { actor: this, modificador: Number(modificador), condicao: restCondition(modificador), recuperou: { pv: after.pv - before.pv, pm: after.pm - before.pm }, writer: true });
    return result;
  };
  wrapped.t20tkEvents = true;
  proto.descanso = wrapped;
}

/* ---------- portão de uso de item ---------- */

/**
 * Registra uma checagem antes de usar um item. `fn(item, { actor, args })` pode ser assíncrona (perguntar ao jogador)
 * e devolve false para cancelar o uso. As checagens rodam em ordem de registro; a primeira que cancela para tudo.
 */
export function registerUseGate(name, fn) {
  const i = gates.findIndex(g => g.name === name);
  if (i >= 0) gates.splice(i, 1);
  gates.push({ name, fn });
}

/** Roda o gancho `t20Toolkit.preUseItem` e as checagens. true = pode usar. Exportada para testes. */
export async function allowUse(item, args = []) {
  const ctx = { actor: item?.actor ?? null, args };
  if (Hooks.call(hookName('preUseItem'), item, ctx) === false) return false;
  for (const gate of gates) {
    try { if (await gate.fn(item, ctx) === false) return false; }
    catch (error) { console.error(`[T20 Toolkit] Antes de usar (${gate.name}):`, error); }
  }
  return true;
}

function installUseGate() {
  const proto = CONFIG.Item?.documentClass?.prototype;
  if (!proto?.roll || proto.roll.t20tkGate) return;
  const original = proto.roll;
  const wrapped = async function (...args) {
    if (!(await allowUse(this, args))) return undefined;
    return original.apply(this, args);
  };
  wrapped.t20tkGate = true;
  proto.roll = wrapped;
}

/* ---------- combate ---------- */

function onTurnChange(combat, prior, current) {
  const t = turnTransition(prior, current);
  if (!t.forward) return;
  const writer = isActiveGM();
  const base = { combat, writer };
  if (t.endPrior) {
    const c = combat.combatants.get(prior.combatantId) ?? null;
    emit('turnEnd', { ...base, combatant: c, actor: c?.actor ?? null, round: Number(prior.round) || 0, turn: Number(prior.turn) || 0 });
  }
  if (t.newRound) emit('roundStart', { ...base, round: Number(current.round) || 0, previous: Number(prior?.round) || 0 });
  if (t.startCurrent) {
    const c = combat.combatants.get(current.combatantId) ?? null;
    emit('turnStart', { ...base, combatant: c, actor: c?.actor ?? null, round: Number(current.round) || 0, turn: Number(current.turn) || 0 });
  }
}

/* ---------- instalar ---------- */

/** Liga os ganchos (no `setup`, antes das automações que os usam). */
export function installEvents() {
  if (installed) return;
  installed = true;
  installUseGate();
  wrapTests();
  wrapRest();
  Hooks.on('preCreateChatMessage', (...args) => { try { stampMessage(...args); } catch (error) { console.error('[T20 Toolkit] Eventos (alvos):', error); } });
  Hooks.on('createChatMessage', message => { try { onCreateMessage(message); } catch (error) { console.error('[T20 Toolkit] Eventos (rolagem):', error); } });
  Hooks.on('updateChatMessage', message => { if (message?.id) cache.delete(message.id); });
  Hooks.on('deleteChatMessage', message => { if (message?.id) cache.delete(message.id); });
  Hooks.on('combatTurnChange', (combat, prior, current) => { try { onTurnChange(combat, prior, current); } catch (error) { console.error('[T20 Toolkit] Eventos (turno):', error); } });
  Hooks.on('deleteCombat', combat => emit('combatEnd', { combat, started: !!combat?.started, round: Number(combat?.round) || 0, writer: isActiveGM() }));
  Hooks.on('updateWorldTime', (worldTime, dt) => {
    const spd = secondsPerDay();
    const days = daysCrossed((Number(worldTime) || 0) - (Number(dt) || 0), worldTime, spd);
    if (days > 0) emit('dayPass', { days, day: dayIndex(worldTime, spd), worldTime, writer: isActiveGM() });
  });
  registerGmAction('eventos.usar', async ({ uuid, key, per, max, amount }, user) => {
    const actor = await fromUuid(uuid);
    if (!actor) throw new Error('Ficha não encontrada.');
    if (!actor.testUserPermission?.(user, 'OBSERVER')) throw new Error(`Você não enxerga ${actor.name}.`);
    return writeUse(actor, key, per, max, amount);
  });
}
