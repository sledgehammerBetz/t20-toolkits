/**
 * Condições (Fase 2 do roadmap de automações) — ganchos no Foundry.
 *
 * 1. Aplicar e tirar condições pelo Toolkit (`aplicar`/`remover`), com duração em rodadas, turno, cena, dia ou
 *    tempo do relógio e respeitando a imunidade do sistema e a imunidade temporária ("imune por um dia").
 * 2. Durações acabam sozinhas: o mestre ativo apaga os efeitos cuja duração do Foundry (rodadas, turnos, segundos)
 *    ou a marca "até o dia n" do Toolkit passou, nos eventos t20Toolkit.turnStart/roundStart/combatEnd/dayPass e
 *    quando o relógio do mundo anda. Efeitos com rodadas, sem início marcado, ganham o início ao serem criados.
 * 3. Início do turno: para Em Chamas, Sangrando e Confuso o mestre ativo põe um cartão com o que fazer. O sistema já
 *    rola o dano de Em Chamas e de Sangrando (combat.mjs); o cartão aplica essa rolagem (não rola outra), pede o
 *    teste de Constituição do Sangrando e tira a condição quando acaba. Outra criatura pode estabilizar quem sangra
 *    com Cura (CD 15), no cartão ou pela API (`estabilizar`). O 1d6 do Confuso é rolado aqui (o sistema não rola) e o
 *    6 encerra a condição.
 *
 * Quem grava: o mestre ativo (writer dos eventos de turno, cena e dia); o jogador pede pelo gmCall.
 * Não mexe em core/events.js, core/expiry.js nem na fase de testes. Regras em condicoes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { isActiveGM, registerGmAction, gmCall } from '../core/socket.js';
import { hookName, d20Info } from '../core/events-rules.js';
import { clock } from '../core/events.js';
import { unlinkedActors, someEffect } from '../core/scene-actors.js';
import { EXPIRY_FLAG, turnOf, untilNext, expiryFlags } from '../core/expiry.js';
import { chatCard } from '../ui/chat.js';
import { ignoresStatus } from '../combate/dano-actions.js';
import {
  BOOK, SECONDS, SYSTEM_CONDITIONS, TURN_RULES, turnConditions, confusedResult, direction, turnTestPassed,
  parseDuration, durationExpired, durationData, dayExpired, systemImmune, immuneNow, immunityEntry,
  normalizeTurnCard, withTurnDone, sceneExpired, conditionDurationFrom, rollSimple, remainingText, roundsLeft
} from './condicoes-rules.js';

export const SETTING_TURN = 'condicoesTurno';
export const SETTING_DAMAGE = 'condicoesDano';
export const SETTING_DURATION = 'condicoesDuracao';
export const TURN_FLAG = 'condTurn';
export const SETTING_TEXT = 'condicoesDoTexto';
export const DAY_FLAG = 'expiraDia';
/** Número da cena em que o efeito já não vale ("3 cenas"). */
export const SCENE_FLAG = 'expiraCena';
/** Duração dada em rodadas fora de combate: passa a contar em rodadas quando o combate começa. */
export const ROUNDS_FLAG = 'emRodadas';
export const IMMUNITY_FLAG = 'imunidades';

const log = error => console.error('[T20 Toolkit] Condições:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const turnOn = () => setting(SETTING_TURN, 'auto') !== 'off';
const autoDamage = () => setting(SETTING_DAMAGE, 'botao') === 'auto';
const durationOn = () => setting(SETTING_DURATION, true) !== false;
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };

/* ---------- configurações ---------- */

export function registerCondicoesSettings() {
  game.settings.register(MODULE_ID, SETTING_TURN, {
    name: 'Condições no início do turno',
    hint: 'Em Chamas, Sangrando e Confuso ganham um cartão no início do turno: aplicar o dano que o sistema rolou, apagar o fogo, rolar Constituição (CD 15) para estancar e a tabela do Confuso.',
    scope: 'world', config: true, type: String, default: 'auto',
    choices: { auto: 'Ligado: cartão no início do turno', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_DAMAGE, {
    name: 'Dano das condições no turno',
    hint: 'Automático: o mestre aplica sozinho o dano de Em Chamas e a perda de quem falhou no teste do Sangrando. Por botão: o cartão mostra o botão e o mestre confirma.',
    scope: 'world', config: true, type: String, default: 'botao',
    choices: { botao: 'Por botão', auto: 'Automático' }
  });
  game.settings.register(MODULE_ID, SETTING_DURATION, {
    name: 'Durações acabam sozinhas',
    hint: 'Efeitos com duração em rodadas, turnos, minutos, horas, dias ou várias cenas são apagados quando o tempo passa (o mestre recebe a lista no chat). Condições "até o fim da cena" continuam com o botão Terminar Cena.',
    scope: 'world', config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, SETTING_TEXT, {
    name: 'Condições usam a duração do poder ou da magia',
    hint: 'O sistema põe toda condição até o fim da cena, mesmo quando o texto diz "atordoado por 1 rodada". Ligado, o Toolkit lê a duração no texto (ou no campo de duração do item) e a grava na condição.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

/* ---------- utilidades ---------- */

const statusEffect = id => (CONFIG.statusEffects ?? []).find(s => s.id === id) ?? null;
const conditionName = id => statusEffect(id)?.name ? game.i18n.localize(statusEffect(id).name) : (TURN_RULES[id]?.name ?? id);
const effectsOf = (actor, id) => [...(actor?.effects ?? [])].filter(e => e.statuses?.has?.(id));

/** Ator de um token, de uma ficha ou de um UUID. */
async function actorFrom(ref) {
  if (!ref) return null;
  if (typeof ref === 'string') {
    const doc = await fromUuid(ref);
    return doc?.actor ?? (doc?.documentName === 'Actor' ? doc : null);
  }
  return ref.actor ?? (ref.documentName === 'Actor' ? ref : null);
}

/** Momento atual para as durações. */
function nowState() {
  const c = clock();
  const combat = game.combat?.started ? game.combat : null;
  return { combat: combat?.id ?? null, round: combat ? Number(combat.round) || 0 : 0, turn: combat ? Number(combat.turn) || 0 : 0, worldTime: Number(game.time?.worldTime) || 0, dia: c.dia, cena: c.cena, rodada: c.rodada, combate: c.combate };
}

/* ---------- imunidade temporária ---------- */

/** Remover condições e dar imunidade: só o dono da ficha ou o mestre (para aplicar, basta enxergar o alvo). */
const OWNER_ONLY = Object.freeze({
  remover: 'Só o dono da ficha ou o mestre pode remover condições.',
  imunizar: 'Só o dono da ficha ou o mestre pode dar imunidade.'
});
const canWrite = (actor, user) => !!(user?.isGM || actor?.testUserPermission?.(user, 'OWNER'));

const immunities = actor => actor?.flags?.[MODULE_ID]?.[IMMUNITY_FLAG] ?? {};

/** Está imune a `key` (condição ou nome de efeito) por uma imunidade temporária do Toolkit? */
export const isTemporarilyImmune = (actor, key) => immuneNow(immunities(actor)[key], clock());

/** Dá imunidade a `key` até o fim do período (`per`: cena, dia ou rodada). */
export async function grantImmunity(actor, key, { per = 'dia' } = {}) {
  if (!actor || !key) throw new Error('T20 Toolkit: informe o personagem e a condição (ou efeito).');
  if (!actor.isOwner) { ui.notifications.warn(OWNER_ONLY.imunizar); return null; }
  await actor.update({ [`flags.${MODULE_ID}.${IMMUNITY_FLAG}.${key}`]: immunityEntry(per, clock()) });
  return { key, per };
}

/* ---------- aplicar e tirar ---------- */

/**
 * Aplica a condição `id` (ids do sistema: abalado, emchamas, sangrando...).
 * `duracao`: texto ("1d4 rodadas", "1 dia", "cena", "até o fim do seu próximo turno") ou { type, n }; sem nada, a
 * duração padrão do sistema (até o fim da cena). `origem`: UUID de quem causou. `turnoDe`: de quem é o "próximo
 * turno" (padrão: quem recebe). `ignorarImunidade`: aplica mesmo imune (o sistema ainda suprime pela imunidade).
 * Devolve { applied, immune?, effect?, duration? }.
 */
export async function applyCondition(ref, id, opts = {}) {
  const actor = await actorFrom(ref);
  if (!actor) throw new Error('T20 Toolkit: personagem não encontrado.');
  if (!statusEffect(id)) throw new Error(`T20 Toolkit: condição desconhecida: ${id}. Use um id do sistema (${SYSTEM_CONDITIONS.slice(0, 4).join(', ')}...).`);
  if (!actor.isOwner) {
    const turnoDe = opts.turnoDe ? (await actorFrom(opts.turnoDe))?.uuid ?? null : null;
    return gmCall('condicoes.aplicar', { uuid: actor.uuid, id, duracao: opts.duracao ?? null, origem: opts.origem ?? null, turnoDe, ignorarImunidade: !!opts.ignorarImunidade });
  }
  return applyNow(actor, id, opts);
}

/** Duração escrita (ou já lida), com os dados rolados. Sem duração: null. */
async function readDuration(duracao) {
  const parsed = typeof duracao === 'string' ? parseDuration(duracao) : duracao;
  if (duracao && !parsed) throw new Error(`T20 Toolkit: não entendi a duração "${duracao}".`);
  if (!parsed?.formula) return parsed;
  const roll = await new Roll(parsed.formula).evaluate();
  return { ...parsed, formula: undefined, n: Math.max(1, roll.total) * (parsed.per ?? 1) };
}

/** Põe a duração nos dados de um efeito. `owner`: de quem é o "próximo turno". */
function writeDuration(data, parsed, owner) {
  const d = durationData(parsed, nowState());
  data.duration = { ...(data.duration ?? {}), rounds: null, turns: null, seconds: null, combat: null, startRound: null, startTurn: null, startTime: null, ...d.duration };
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, { tormenta20: { durationScene: d.scene }, [MODULE_ID]: { duracaoDada: true } });
  if (d.dia !== null) foundry.utils.setProperty(data, `flags.${MODULE_ID}.${DAY_FLAG}`, d.dia);
  if (d.cena) foundry.utils.setProperty(data, `flags.${MODULE_ID}.${SCENE_FLAG}`, d.cena);
  if (d.rodadas) foundry.utils.setProperty(data, `flags.${MODULE_ID}.${ROUNDS_FLAG}`, true);
  if (d.turn) data.flags = foundry.utils.mergeObject(data.flags, expiryFlags(untilNext(turnOf(owner), d.turn)));
  return data;
}

/** Cria um efeito qualquer (não é condição) com uma duração escrita como a das condições. Só o dono da ficha ou o mestre. */
export async function applyTimedEffect(ref, data, duracao) {
  const actor = await actorFrom(ref);
  if (!actor) throw new Error('T20 Toolkit: personagem não encontrado.');
  const effect = foundry.utils.mergeObject({ flags: { tormenta20: { onuse: false } } }, data);
  const parsed = await readDuration(duracao);
  if (parsed) writeDuration(effect, parsed, actor);
  const [created] = await actor.createEmbeddedDocuments('ActiveEffect', [effect]);
  return created ?? null;
}

/** Efeito `id` (ou condição `id`) de um personagem. */
const findEffect = (actor, id) => actor?.effects?.get?.(id) ?? effectsOf(actor, id)[0] ?? null;

/**
 * Troca a duração de um efeito que já está na ficha. `id`: id do efeito ou da condição; `duracao`: o mesmo texto de
 * `aplicar` ("2 rodadas", "3 cenas", "1 dia", "permanente"). Conta a partir de agora. Devolve o texto do que falta.
 */
export async function setEffectDuration(ref, id, duracao, { turnoDe = null } = {}) {
  const actor = await actorFrom(ref);
  if (!actor?.isOwner) throw new Error('T20 Toolkit: só o dono da ficha ou o mestre muda a duração.');
  const effect = findEffect(actor, id);
  if (!effect) throw new Error(`T20 Toolkit: ${actor.name} não tem esse efeito.`);
  const parsed = await readDuration(duracao);
  if (!parsed) throw new Error('T20 Toolkit: escreva a duração.');
  const data = writeDuration({ duration: {}, flags: {} }, parsed, turnoDe ? (await actorFrom(turnoDe)) ?? actor : actor);
  const mine = data.flags[MODULE_ID];
  const patch = { _id: effect.id, duration: data.duration, 'flags.tormenta20.durationScene': !!data.flags.tormenta20.durationScene };
  for (const k of [DAY_FLAG, SCENE_FLAG, ROUNDS_FLAG, EXPIRY_FLAG]) patch[mine[k] === undefined || mine[k] === null ? `flags.${MODULE_ID}.-=${k}` : `flags.${MODULE_ID}.${k}`] = mine[k] ?? null;
  await actor.updateEmbeddedDocuments('ActiveEffect', [patch]);
  return remainingOf(actor.effects.get(effect.id));
}

/** Quanto falta de um efeito, em texto. */
export function remainingOf(effect) {
  const f = effect?.flags?.[MODULE_ID] ?? {};
  return remainingText({
    duration: effect?._source?.duration ?? effect?.duration ?? {}, scene: !!effect?.flags?.tormenta20?.durationScene,
    dia: f[DAY_FLAG] ?? null, cena: f[SCENE_FLAG] ?? null, turno: f[EXPIRY_FLAG] ?? null
  }, nowState());
}

/** Efeitos com fim marcado de um personagem: [{ id, name, condition, left }]. */
export async function listDurations(ref) {
  const actor = await actorFrom(ref);
  return [...(actor?.effects ?? [])].filter(e => !e.disabled && !e.flags?.tormenta20?.onuse)
    .map(e => ({ id: e.id, name: e.name, condition: !!e.statuses?.size, left: remainingOf(e) })).filter(e => e.left);
}

/** Quem trata uma condição aplicada de novo em quem já a tem (condicoes-db-actions.js). `fn(actor, id)` → true se tratou. */
let repeatHandler = null;
export const setRepeatHandler = fn => { repeatHandler = fn; };

async function applyNow(actor, id, { duracao = null, origem = null, turnoDe = null, ignorarImunidade = false } = {}) {
  const status = statusEffect(id);
  if (!ignorarImunidade) {
    const category = status?.flags?.tormenta20?.category ?? null;
    if (systemImmune(actor.system?.tracos?.ic?.value, id, category)) return { applied: false, immune: 'sistema' };
    if (isTemporarilyImmune(actor, id)) return { applied: false, immune: 'temporaria' };
    const source = ignoresStatus(actor, id);
    if (source) return { applied: false, immune: source };
  }
  const parsed = await readDuration(duracao);
  if (actor.statuses?.has?.(id) && await repeatHandler?.(actor, id)) return { applied: true, changed: true, effect: null, duration: null };
  if (!parsed && actor.statuses?.has?.(id)) return { applied: false, already: true };
  const effect = await ActiveEffect.implementation.fromStatusEffect(id);
  const data = effect.toObject();
  delete data._id;
  if (origem) data.origin = origem;
  if (parsed) writeDuration(data, parsed, turnoDe ? (await actorFrom(turnoDe)) ?? actor : actor);
  const [created] = await actor.createEmbeddedDocuments('ActiveEffect', [data]);
  emit('conditionApplied', { actor, id, effect: created ?? null, duration: parsed ?? null, writer: true });
  return { applied: !!created, effect: created?.uuid ?? null, duration: parsed ?? null };
}

/** Dados da condição `id` com a duração escrita, para um cartão que a aplica depois. */
export async function conditionData(id, duracao = null, { origem = null } = {}) {
  const data = (await ActiveEffect.implementation.fromStatusEffect(id)).toObject();
  delete data._id;
  if (origem) data.origin = origem;
  const parsed = await readDuration(duracao);
  return parsed ? writeDuration(data, parsed, null) : data;
}

/** Tira a condição `id` do personagem. Devolve quantos efeitos saíram. */
export async function removeCondition(ref, id, { motivo = '' } = {}) {
  const actor = await actorFrom(ref);
  if (!actor) throw new Error('T20 Toolkit: personagem não encontrado.');
  if (!actor.isOwner) { ui.notifications.warn(OWNER_ONLY.remover); return 0; }
  return removeNow(actor, id, motivo);
}

async function removeNow(actor, id, motivo = '') {
  const ids = effectsOf(actor, id).map(e => e.id);
  if (!ids.length) return 0;
  await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  emit('conditionRemoved', { actor, id, motivo, writer: true });
  return ids.length;
}

/** Condições ativas do personagem: [{ id, name, turn }] (turn: tem efeito no início do turno). */
export async function activeConditions(ref) {
  const actor = await actorFrom(ref);
  return [...(actor?.statuses ?? [])].filter(id => statusEffect(id)).map(id => ({ id, name: conditionName(id), turn: !!TURN_RULES[id] }));
}

/* ---------- durações ---------- */

function actorsInPlay({ all = false } = {}) {
  const set = new Set();
  for (const c of game.combat?.combatants ?? []) if (c.actor) set.add(c.actor);
  for (const t of (canvas?.scene ?? game.scenes?.viewed)?.tokens ?? []) if (t.actor) set.add(t.actor);
  if (all) for (const a of game.actors ?? []) set.add(a);
  return [...set];
}

/** Efeitos que acabaram (o expira de core/expiry.js e o "até o fim da cena" ficam com quem já cuida deles). */
function expiredEffects(actor, now, { endedCombat = null } = {}) {
  const out = [];
  for (const e of actor.effects ?? []) {
    if (e.flags?.[MODULE_ID]?.[EXPIRY_FLAG]) continue;
    if (e.getFlag?.('tormenta20', 'durationScene')) continue;
    const d = e._source?.duration ?? e.duration ?? {};
    const rounds = Number(d.rounds) || 0, turns = Number(d.turns) || 0;
    const byCombat = !!endedCombat && (rounds || turns) && rounds < 999 && d.combat === endedCombat;
    if (byCombat || durationExpired(d, now) || dayExpired(e.flags?.[MODULE_ID]?.[DAY_FLAG], now.dia) || sceneExpired(e.flags?.[MODULE_ID]?.[SCENE_FLAG], now.cena)) out.push(e);
  }
  return out;
}

let sweeping = Promise.resolve();
/** Mestre ativo: apaga os efeitos que acabaram e manda a lista ao mestre. */
export function sweepDurations(reason = '', opts = {}) {
  const run = sweeping.catch(() => null).then(() => sweepNow(reason, opts));
  sweeping = run;
  return run;
}

async function sweepNow(reason, { all = false, endedCombat = null, cena = null } = {}) {
  if (!isActiveGM() || !durationOn()) return [];
  const now = { ...nowState(), ...(cena ? { cena } : {}) };
  const removed = [];
  for (const actor of actorsInPlay({ all })) {
    const effects = expiredEffects(actor, now, { endedCombat });
    if (!effects.length) continue;
    const ids = effects.map(e => e.id).filter(id => actor.effects.has(id));
    if (!ids.length) continue;
    try {
      await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
      removed.push({ actor, nomes: effects.map(e => e.name) });
    } catch (error) { log(error); }
  }
  if (removed.length) {
    emit('effectsExpired', { reason, removed, writer: true });
    const gms = game.users.filter(u => u.isGM).map(u => u.id);
    await ChatMessage.create({
      whisper: gms, speaker: { alias: 'T20 Toolkit' },
      content: chatCard({ tool: 'hub', title: 'Efeitos que acabaram', subtitle: reason, rows: removed.map(r => [r.actor.name, r.nomes.join(', ')]) })
    }).catch(log);
  }
  return removed.map(r => ({ actor: r.actor.name, efeitos: r.nomes }));
}

/**
 * Efeito com rodadas ou segundos sem início marcado: marca o início agora (quem cria).
 * O Foundry 13 já preenche startRound/startTurn ao criar, mas deixa duration.combat vazio: sem o combate, a duração
 * não acaba no fim do combate nem é contada pela rodada. Aqui o combate entra mesmo quando o início já veio.
 * Também garante flags.tormenta20 ({ onuse: false }): o gancho de turno do sistema (combat.mjs) lê ae.flags.tormenta20.onuse sem
 * conferir, e um efeito sem essa flag (criado por macro ou módulo) derruba as rolagens de Em Chamas e Sangrando.
 */
function stampItemDuration(effect) {
  const src = effect._source ?? {};
  const id = [...(src.statuses ?? [])][0];
  const rounds = Number(src.duration?.rounds) || 0;
  if (!id || !statusEffect(id) || setting(SETTING_TEXT, true) === false) return;
  // Só a condição que saiu de um item, sem duração própria: a do sistema vem com 999 rodadas ou vazia.
  if (src.flags?.[MODULE_ID]?.duracaoDada || (rounds && rounds < 999) || Number(src.duration?.seconds) > 0 || !/Item\.\w+$/.test(src.origin ?? '')) return;
  const item = globalThis.fromUuidSync?.(src.origin, { strict: false });
  let parsed = item?.system ? parseDuration(conditionDurationFrom(item.system, id)) : null;
  if (!parsed || ['instantanea', 'permanente', 'cena', 'sustentada'].includes(parsed.type)) return;
  if (parsed.formula) parsed = { type: parsed.type, n: rollSimple(parsed.formula, faces => Math.floor(CONFIG.Dice.randomUniform() * faces) + 1) * (parsed.per ?? 1) };
  const data = writeDuration({ duration: {}, flags: {} }, parsed, effect.parent);
  effect.updateSource({ duration: data.duration, flags: data.flags });
}

function stampDuration(effect, _data, _options, userId) {
  if (userId !== game.user?.id || effect.parent?.documentName !== 'Actor') return;
  stampItemDuration(effect);
  const d = effect._source?.duration ?? {};
  const rounds = Number(d.rounds) || 0, turns = Number(d.turns) || 0;
  const patch = {};
  // Objeto vazio some no merge do Foundry: onuse false (o mesmo que faltar) garante que a flag fica gravada.
  if (!effect._source?.flags?.tormenta20) patch['flags.tormenta20'] = { onuse: false };
  const combat = game.combat?.started ? game.combat : null;
  if ((rounds || turns) && rounds < 999 && combat && (d.startRound == null || !d.combat)) {
    Object.assign(patch, { 'duration.combat': combat.id, 'duration.startRound': Number(combat.round) || 0, 'duration.startTurn': Number(combat.turn) || 0 });
  }
  if ((rounds || turns) && rounds < 99 && !combat && !effect._source?.flags?.tormenta20?.durationScene && durationOn()) {
    // Fora de combate não há rodada para contar: vale o relógio (6 segundos por rodada) até um combate começar.
    Object.assign(patch, { 'duration.rounds': null, 'duration.turns': null, 'duration.seconds': Math.max(1, rounds || turns) * SECONDS.rodada, 'duration.startTime': Number(game.time?.worldTime) || 0, [`flags.${MODULE_ID}.${ROUNDS_FLAG}`]: true });
  }
  if (Number(d.seconds) > 0 && d.startTime == null) patch['duration.startTime'] = Number(game.time?.worldTime) || 0;
  if (Object.keys(patch).length) effect.updateSource(patch);
}

/** Mestre ativo, no começo do combate: o que foi dado em rodadas fora de combate passa a contar em rodadas. */
export async function startCounting(combat) {
  if (!isActiveGM() || !durationOn() || !combat?.started) return 0;
  const worldTime = Number(game.time?.worldTime) || 0;
  let n = 0;
  for (const actor of new Set([...combat.combatants].map(c => c.actor).filter(Boolean))) {
    const patches = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[ROUNDS_FLAG] && Number(e._source?.duration?.seconds) > 0).map(e => ({
      _id: e.id, [`flags.${MODULE_ID}.-=${ROUNDS_FLAG}`]: null,
      duration: { rounds: roundsLeft(e._source.duration, worldTime), turns: 0, seconds: null, startTime: null, combat: combat.id, startRound: Number(combat.round) || 1, startTurn: Number(combat.turn) || 0 }
    }));
    if (patches.length) { await actor.updateEmbeddedDocuments('ActiveEffect', patches); n += patches.length; }
  }
  return n;
}

/**
 * Mestre ativo, ao abrir o mundo: põe flags.tormenta20 = { onuse: false } nos efeitos de ator que não têm (criados antes desta
 * correção, por macro ou por outro módulo). Sem ela o gancho de turno do sistema dá erro e não rola Em Chamas nem
 * Sangrando de ninguém. Fichas do mundo e tokens sem vínculo de todas as cenas. Devolve quantos efeitos corrigiu.
 */
export async function fixMissingSystemFlags() {
  if (!isActiveGM()) return 0;
  const missing = e => !(e._source ?? e).flags?.tormenta20;
  const actors = new Set([...(game.actors ?? []), ...unlinkedActors(data => someEffect(data, missing))]);
  let n = 0;
  for (const actor of actors) {
    const ids = [...(actor.effects ?? [])].filter(missing).map(e => e.id);
    if (!ids.length) continue;
    try {
      await actor.updateEmbeddedDocuments('ActiveEffect', ids.map(_id => ({ _id, 'flags.tormenta20': { onuse: false } })));
      n += ids.length;
    } catch (error) { log(error); }
  }
  if (n) console.info(`[T20 Toolkit] Condições: ${n} efeito(s) antigo(s) ganharam a marca do sistema (flags.tormenta20).`);
  return n;
}

/* ---------- início do turno ---------- */

export const turnCardOf = message => {
  const raw = message?.flags?.[MODULE_ID]?.[TURN_FLAG];
  return raw ? normalizeTurnCard(raw) : null;
};

const posted = new Set();

/** A rolagem que o sistema fez no início do turno para essa condição (combat.mjs: Roll com flavor = nome do efeito). */
function systemRollFor(actor, id, since, skip = new Set()) {
  const names = new Set([TURN_RULES[id]?.name, ...effectsOf(actor, id).map(e => e.name)].filter(Boolean));
  const list = game.messages?.contents ?? [];
  for (let i = list.length - 1; i >= 0 && i >= list.length - 40; i--) {
    const m = list[i];
    if (Number(m.timestamp) < since - 10000) break;
    if (skip.has(m.id) || m.flags?.[MODULE_ID]?.[TURN_FLAG] || m.flags?.tormenta20?.itemData) continue;
    const roll = m.rolls?.[0];
    if (!roll) continue;
    const flavor = roll.options?.flavor ?? m.flavor ?? '';
    if (names.has(flavor)) return { message: m, roll };
  }
  return null;
}

/** Fórmula do dano no efeito (change "dano" do sistema) ou a da tabela. */
const damageFormula = (actor, id) => effectsOf(actor, id).flatMap(e => e.changes ?? []).find(c => c.key === 'dano')?.value || TURN_RULES[id]?.systemRoll || null;

/** Mestre: aplica no ator a rolagem do sistema (ou rola, se não achar) e devolve { total, rolled }. */
async function applyTurnDamage(actor, id, card) {
  const used = new Set(card.items.map(it => it.result?.roll).filter(Boolean));
  let found = systemRollFor(actor, id, card.at, used);
  let rolled = false;
  if (!found) {
    const formula = damageFormula(actor, id);
    if (!formula) throw new Error('Sem fórmula de dano para essa condição.');
    const roll = await new Roll(formula, {}, { flavor: conditionName(id) }).evaluate();
    const message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: conditionName(id) });
    found = { roll, message };
    rolled = true;
  }
  const before = Number(actor.system?.attributes?.pv?.value) || 0;
  await actor.applyDamageV2(found.roll, 1);
  const after = Number(actor.system?.attributes?.pv?.value) || 0;
  return { roll: found.message?.id ?? null, total: Number(found.roll.total) || 0, lost: Math.max(0, before - after), rolled };
}

/** Dano todo turno até uma ação encerrar (Em Chamas, Eletrificado). */
const burns = id => !!TURN_RULES[id]?.endAction;

async function postTurnCard(payload) {
  const actor = payload.actor;
  const combat = payload.combat;
  const key = `${combat?.id}:${payload.round}:${payload.turn}:${actor?.id}`;
  if (posted.has(key)) return null;
  const { skipsBleeding } = await import('../combate/ameacas-morte.js');
  const ids = turnConditions(actor?.statuses).filter(id => id !== 'sangrando' || !skipsBleeding(actor));
  if (!ids.length) return null;
  posted.add(key);
  if (posted.size > 200) posted.delete(posted.values().next().value);
  const items = ids.map(id => ({ id, done: null, result: null }));
  const rolls = [];
  // Confuso: o sistema não rola; a tabela sai aqui.
  const conf = items.find(it => it.id === 'confuso');
  if (conf) {
    const r = await new Roll('1d6', {}, { flavor: 'Confuso' }).evaluate();
    rolls.push(r);
    const res = confusedResult(r.total);
    let dir = null;
    if (res.direction) { const d8 = await new Roll('1d8', {}, { flavor: 'Direção' }).evaluate(); rolls.push(d8); dir = direction(d8.total); }
    conf.result = { roll: null, n: r.total, text: res.text, dir };
    conf.done = res.ends ? 'acabou' : 'nada';
    if (res.ends) await removeNow(actor, 'confuso', 'tabela do Confuso (6)');
  }
  const card = normalizeTurnCard({ actor: actor.uuid, name: actor.name, combat: combat?.id ?? null, round: payload.round, turn: payload.turn, at: Date.now(), items });
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'hub', title: `Início do turno: ${actor.name}`, subtitle: 'Condições', html: '<div data-t20tk-cond-list></div>', note: BOOK }),
    rolls,
    flags: { [MODULE_ID]: { [TURN_FLAG]: card } }
  });
  emit('conditionTurn', { message, actor, conditions: ids, writer: true });
  if (autoDamage()) for (const id of ids.filter(burns)) {
    // A rolagem do sistema sai no cliente de quem passou o turno: espera um pouco por ela.
    for (let i = 0; i < 20 && !systemRollFor(actor, id, card.at); i++) await new Promise(r => { setTimeout(r, 200); });
    await queued(message.id, () => resolveTurn({ messageId: message.id, id, action: 'dano' }, game.user)).catch(log);
  }
  return message;
}

// Uma gravação por cartão de cada vez.
const queues = new Map();
function queued(id, fn) {
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(id, run);
  run.finally(() => { if (queues.get(id) === run) queues.delete(id); }).catch(() => null);
  return run;
}

/**
 * Mestre: resolve uma condição do cartão.
 * action: 'dano' (Em Chamas e Eletrificado, ou forçar a perda do Sangrando), 'apagar' (as mesmas), 'teste' (Sangrando, com total
 * e natural), 'passou' / 'falhou' (Sangrando, o mestre marca sem rolar), 'cura' (Sangrando: Cura CD 15 de outra
 * criatura, com total, natural e `healer`, o UUID de quem rolou; falhou: nada muda e dá para tentar de novo).
 */
async function resolveTurn({ messageId, id, action, total = null, natural = null, healer = null }, user) {
  const message = game.messages.get(messageId);
  const card = turnCardOf(message);
  if (!card) throw new Error('Cartão de turno não encontrado.');
  const item = card.items.find(it => it.id === id);
  if (!item) throw new Error('Condição fora do cartão.');
  if (item.done) return { done: item.done };
  const actor = await actorFrom(card.actor);
  if (!actor) throw new Error(`${card.name} não está mais na cena.`);
  if (id === 'sangrando' && action === 'cura') return stabilizeOnCard({ message, card, actor, total, natural, healer }, user);
  if (!(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error(`Você não controla ${actor.name}.`);
  if (['passou', 'falhou'].includes(action) && !user?.isGM) throw new Error('Só o mestre marca o resultado sem rolar.');
  let done, result = null;
  if (burns(id) && action === 'dano') { result = await applyTurnDamage(actor, id, card); done = 'dano'; }
  else if (burns(id) && action === 'apagar') { await removeNow(actor, id, TURN_RULES[id].endAction); done = 'apagou'; }
  else if (id === 'sangrando' && ['teste', 'passou', 'falhou', 'dano'].includes(action)) {
    const test = TURN_RULES.sangrando.test;
    const passed = action === 'passou' ? true : action === 'falhou' || action === 'dano' ? false : turnTestPassed(total, test.cd, natural);
    if (passed) { await removeNow(actor, id, `passou em ${test.label} (CD ${test.cd})`); done = 'passou'; result = { total }; }
    else if (autoDamage() || action === 'dano' || user?.isGM) { result = { total, ...(await applyTurnDamage(actor, id, card)) }; done = 'falhou'; }
    else { result = { total }; done = 'falhou-pendente'; }
  } else throw new Error(`Ação desconhecida para ${id}: ${action}.`);
  // Falhou no teste sem o mestre ter aplicado: fica o botão de dano para o mestre.
  if (done === 'falhou-pendente') {
    const next = normalizeTurnCard(card);
    next.items.find(it => it.id === id).result = { ...result, pending: true };
    await message.update({ [`flags.${MODULE_ID}.==${TURN_FLAG}`]: next });
    return { done: 'falhou', pending: true };
  }
  await message.update({ [`flags.${MODULE_ID}.==${TURN_FLAG}`]: withTurnDone(card, id, done, result) });
  return { done, ...result };
}

/** Mestre: Cura (CD 15) de outra criatura no cartão do turno. Passou: tira o sangrando e marca o cartão. */
async function stabilizeOnCard({ message, card, actor, total, natural, healer }, user) {
  const medic = healer ? await actorFrom(healer) : null;
  if (!medic) throw new Error('Quem fez o teste de Cura não foi encontrado.');
  if (!(user?.isGM || medic.testUserPermission?.(user, 'OWNER'))) throw new Error(`Você não controla ${medic.name}.`);
  const test = TURN_RULES.sangrando.stabilize;
  if (!turnTestPassed(total, test.cd, natural)) return { done: null, failed: true, total, by: medic.name };
  await removeNow(actor, 'sangrando', `${medic.name} passou em ${test.label} (CD ${test.cd})`);
  const result = { total, by: medic.name };
  await message.update({ [`flags.${MODULE_ID}.==${TURN_FLAG}`]: withTurnDone(card, 'sangrando', 'estabilizou', result) });
  return { done: 'estabilizou', ...result };
}

/** Quem faz a Cura: o token selecionado ou o personagem do usuário, de que ele é dono, sem ser quem sangra. */
function healerFor(target) {
  const picks = [...(canvas?.tokens?.controlled ?? [])].map(t => t.actor).filter(Boolean);
  if (game.user?.character) picks.push(game.user.character);
  return picks.find(a => a.isOwner && a !== target && a.uuid !== target?.uuid) ?? null;
}

/** Rola Cura (CD 15) de `healer` para estabilizar quem sangra. Devolve { roll, total, natural, passed } ou null. */
async function rollCure(target, healer, event = null) {
  const test = TURN_RULES.sangrando.stabilize;
  const roll = await healer.rollPericia(test.key, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: healer }), flavor: `${test.label} (CD ${test.cd}) para estabilizar ${target.name}`, flags: { [MODULE_ID]: { roll: { kind: test.kind, key: test.key } } } });
  const natural = d20Info(roll)?.natural ?? null;
  return { roll, total: roll.total, natural, passed: turnTestPassed(roll.total, test.cd, natural) };
}

/** Botão do cartão: quem clica rola Cura com o token selecionado (ou o seu personagem) e manda ao mestre. */
export async function rollTurnStabilize(messageId, event = null) {
  const card = turnCardOf(game.messages.get(messageId));
  if (!card) throw new Error('Cartão de turno não encontrado.');
  const target = await actorFrom(card.actor);
  if (!target) throw new Error(`${card.name} não está mais na cena.`);
  const healer = healerFor(target);
  if (!healer) { ui.notifications.warn(`Selecione o token de quem vai fazer o teste de Cura em ${card.name}.`); return null; }
  const r = await rollCure(target, healer, event);
  if (!r) return null;
  return gmCall('condicoes.turno', { messageId, id: 'sangrando', action: 'cura', total: r.total, natural: r.natural, healer: healer.uuid });
}

/**
 * Estabiliza `alvo` com Cura (CD 15) de `curandeiro` (sem ele: o token selecionado ou o seu personagem).
 * Passou: tira o sangrando. Devolve { passed, total } ou null se o teste foi cancelado.
 */
export async function stabilize(ref, healerRef = null, { event = null } = {}) {
  const target = await actorFrom(ref);
  if (!target) throw new Error('T20 Toolkit: personagem não encontrado.');
  const healer = healerRef ? await actorFrom(healerRef) : healerFor(target);
  if (!healer?.isOwner) throw new Error('T20 Toolkit: informe quem faz o teste de Cura (um personagem seu).');
  if (!target.statuses?.has?.('sangrando')) return { passed: true, total: null, already: true };
  const r = await rollCure(target, healer, event);
  if (!r) return null;
  if (r.passed) {
    // Quem cura não precisa ser dono de quem sangra: o mestre confere o teste e tira o sangrando.
    if (target.isOwner) await removeNow(target, 'sangrando', `${healer.name} passou em Cura (CD 15)`);
    else await gmCall('condicoes.estabilizar', { uuid: target.uuid, healer: healer.uuid, total: r.total, natural: r.natural });
  }
  return { passed: r.passed, total: r.total };
}

/** Rola o teste do Sangrando pelo sistema (com a janela, salvo Shift) e manda ao mestre. */
export async function rollTurnTest(messageId, id = 'sangrando', event = null) {
  const card = turnCardOf(game.messages.get(messageId));
  const test = TURN_RULES[id]?.test;
  if (!card || !test) throw new Error('Esse cartão não pede teste.');
  const actor = await actorFrom(card.actor);
  if (!actor?.isOwner) { ui.notifications.warn(`Só o dono de ${card.name} (ou o mestre) rola este teste.`); return null; }
  const method = test.kind === 'atributo' ? 'rollAtributo' : 'rollPericia';
  const roll = await actor[method](test.key, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${test.label} (CD ${test.cd}) contra ${conditionName(id)}`, flags: { [MODULE_ID]: { roll: { kind: test.kind, key: test.key }, condFor: messageId } } });
  return gmCall('condicoes.turno', { messageId, id, action: 'teste', total: roll.total, natural: d20Info(roll)?.natural ?? null });
}

/* ---------- cartão ---------- */

const DONE_LABEL = {
  dano: r => `Sofreu ${r?.total ?? '?'} de dano${r?.lost != null && r.lost !== r.total ? ` (perdeu ${r.lost} PV)` : ''}.`,
  apagou: (_r, rule) => rule.endText,
  passou: r => `Passou${r?.total != null ? ` (${r.total})` : ''}: a condição terminou.`,
  estabilizou: r => `${r?.by ?? 'Alguém'} passou em Cura${r?.total != null ? ` (${r.total})` : ''}: estabilizou, a condição terminou.`,
  falhou: r => `Falhou${r?.total != null ? ` (${r.total})` : ''}: perdeu ${r?.lost ?? r?.total ?? '?'} PV e continua sangrando.`,
  acabou: r => `${r?.n ?? ''}: ${r?.text ?? ''}`,
  nada: r => `${r?.n ?? ''}: ${r?.text ?? ''}${r?.dir ? ` Direção: ${r.dir}.` : ''}`
};

function turnRows(card) {
  const gm = game.user?.isGM;
  return card.items.map(it => {
    const rule = TURN_RULES[it.id];
    const head = `<div class="t20tk-test-row"><b>${escapeHtml(rule.name)}</b></div><p class="t20tk-chat-note">${escapeHtml(rule.text)}</p>`;
    if (it.done) return `${head}<div class="t20tk-test-row"><span class="t20tk-test-status" data-state="${['passou', 'apagou', 'acabou', 'estabilizou'].includes(it.done) ? 'pass' : 'fail'}">${escapeHtml(DONE_LABEL[it.done]?.(it.result, rule) ?? it.done)}</span></div>`;
    const b = (action, label) => `<button type="button" data-t20tk-cond="${action}" data-cond="${it.id}">${escapeHtml(label)}</button>`;
    let buttons = '';
    if (burns(it.id)) buttons = b('dano', 'Aplicar o dano rolado') + b('apagar', rule.endAction);
    if (it.id === 'sangrando') {
      if (it.result?.pending) buttons = `<span class="t20tk-test-status" data-state="fail">Falhou (${escapeHtml(it.result.total)}).</span>${gm ? b('dano', 'Aplicar a perda') : ''}`;
      else buttons = b('teste', `Rolar ${rule.test.label} (CD ${rule.test.cd})`) + (gm ? b('passou', 'Passou') + b('falhou', 'Falhou') : '')
        + b('cura', `Estabilizar com ${rule.stabilize.label} (CD ${rule.stabilize.cd})`);
    }
    return `${head}<div class="t20tk-test-row">${buttons}</div>`;
  }).join('');
}

function decorate(message, html) {
  const card = turnCardOf(message);
  const list = card && html?.querySelector?.('[data-t20tk-cond-list]');
  if (!list) return;
  list.innerHTML = turnRows(card);
  for (const button of list.querySelectorAll('[data-t20tk-cond]')) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      try {
        const action = button.dataset.t20tkCond, id = button.dataset.cond;
        if (action === 'teste') await rollTurnTest(message.id, id, ev);
        else if (action === 'cura') {
          const r = await rollTurnStabilize(message.id, ev);
          if (r?.failed) ui.notifications.info(`${r.by} não passou em Cura (${r.total}): ${turnCardOf(message)?.name ?? ''} continua sangrando.`);
        } else await gmCall('condicoes.turno', { messageId: message.id, id, action });
      } catch (error) { log(error); ui.notifications.error(`Condições: ${error.message}`); }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
}

/* ---------- duração no menu do token ---------- */

const HUD_CHOICES = ['1 rodada', '2 rodadas', '3 rodadas', '1d4 rodadas', '1d6 rodadas', 'fim do próximo turno', '1 minuto', '10 minutos', '1 hora', '1 dia', '2 cenas', '3 cenas'];
let hudChoice = '';

/**
 * Botão direito no token, ícone de condições: um seletor de duração em cima dos ícones. Com uma duração escolhida, o
 * clique na condição a aplica com esse tempo nos tokens selecionados; em condição que já está lá, troca o tempo.
 * "Do sistema" deixa o clique como era.
 */
function hudDuration(app, html) {
  const root = html?.[0] ?? html;
  const palette = root?.querySelector?.('.status-effects');
  if (!palette || palette.querySelector('[data-t20tk-hud-dur]')) return;
  palette.insertAdjacentHTML('afterbegin', `<label class="t20tk-hud-dur" data-t20tk-hud-dur><span>Duração</span><select aria-label="Duração da condição">${['', ...HUD_CHOICES].map(v => `<option value="${v}"${v === hudChoice ? ' selected' : ''}>${v || 'do sistema'}</option>`).join('')}</select></label>`);
  const select = palette.querySelector('[data-t20tk-hud-dur] select');
  select.addEventListener('change', () => { hudChoice = select.value; });
  for (const ev of ['click', 'pointerdown', 'contextmenu']) select.parentElement.addEventListener(ev, e => e.stopPropagation());
  palette.addEventListener('click', ev => {
    const id = ev.target?.closest?.('[data-status-id]')?.dataset.statusId;
    if (!hudChoice || !id || !statusEffect(id)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const tokens = canvas?.tokens?.controlled?.length ? canvas.tokens.controlled : [app.object].filter(Boolean);
    (async () => {
      for (const actor of new Set(tokens.map(t => t.actor).filter(Boolean))) {
        const has = effectsOf(actor, id).length > 0;
        if (has) { await setEffectDuration(actor, id, hudChoice); continue; }
        const r = await applyCondition(actor, id, { duracao: hudChoice });
        if (r?.immune) ui.notifications.info(`${actor.name} é imune a ${conditionName(id)}.`);
      }
    })().catch(error => { log(error); ui.notifications.error(`Condições: ${error.message}`); });
  }, true);
}

/* ---------- instalar ---------- */

let installed = false;
/** Liga as condições (no `setup`, depois de core/events.js). */
export function installCondicoes() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('turnStart'), p => {
    if (!p?.writer) return;
    sweepDurations('Início do turno').catch(log);
    if (turnOn() && p.actor) postTurnCard(p).catch(log);
  });
  Hooks.on(hookName('combatEnd'), p => { if (p?.writer) sweepDurations('Fim do combate', { endedCombat: p.combat?.id ?? null }).catch(log); });
  Hooks.on(hookName('roundStart'), p => { if (p?.writer && !p.previous) startCounting(p.combat).catch(log); });
  Hooks.on(hookName('sceneEnd'), p => { if (p?.writer) sweepDurations('Fim da cena', { all: true, cena: p.next }).catch(log); });
  Hooks.on(hookName('dayPass'), p => { if (p?.writer) sweepDurations(`Passou ${p.days} dia(s)`, { all: true }).catch(log); });
  // Minutos e horas: o relógio do mundo andou sem virar o dia.
  Hooks.on('updateWorldTime', (_t, dt) => { if (Number(dt) > 0 && isActiveGM()) sweepDurations('O tempo passou').catch(log); });
  Hooks.on('preCreateActiveEffect', (...args) => { try { stampDuration(...args); } catch (error) { log(error); } });
  Hooks.once('ready', () => { fixMissingSystemFlags().catch(log); });
  Hooks.on('renderTokenHUD', (app, html) => { try { hudDuration(app, html); } catch (error) { log(error); } });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  registerGmAction('condicoes.turno', (payload, user) => queued(payload?.messageId ?? '', () => resolveTurn(payload, user)));
  registerGmAction('condicoes.aplicar', async ({ uuid, id, ...opts }, user) => {
    const actor = await actorFrom(uuid);
    if (!actor) throw new Error('Personagem não encontrado.');
    if (!user?.isGM && !actor.testUserPermission?.(user, 'OBSERVER')) throw new Error(`Você não enxerga ${actor.name}.`);
    return applyNow(actor, id, opts);
  });
  registerGmAction('condicoes.remover', async ({ uuid, id, motivo }, user) => {
    const actor = await actorFrom(uuid);
    if (!actor) throw new Error('Personagem não encontrado.');
    if (!canWrite(actor, user)) throw new Error(OWNER_ONLY.remover);
    return removeNow(actor, id, motivo);
  });
  // Estabilizar com Cura (condicoes.estabilizar): quem cura é do jogador; quem sangra pode não ser.
  registerGmAction('condicoes.estabilizar', async ({ uuid, healer, total, natural }, user) => {
    const actor = await actorFrom(uuid);
    if (!actor) throw new Error('Personagem não encontrado.');
    const medic = healer ? await actorFrom(healer) : null;
    if (!medic) throw new Error('Quem fez o teste de Cura não foi encontrado.');
    if (!canWrite(medic, user)) throw new Error(`Você não controla ${medic.name}.`);
    const test = TURN_RULES.sangrando.stabilize;
    if (!turnTestPassed(Number(total), test.cd, natural ?? null)) return 0;
    return removeNow(actor, 'sangrando', `${medic.name} passou em ${test.label} (CD ${test.cd})`);
  });
  registerGmAction('condicoes.imunizar', async ({ uuid, key, per }, user) => {
    const actor = await actorFrom(uuid);
    if (!actor) throw new Error('Personagem não encontrado.');
    if (!canWrite(actor, user)) throw new Error(OWNER_ONLY.imunizar);
    await actor.update({ [`flags.${MODULE_ID}.${IMMUNITY_FLAG}.${key}`]: immunityEntry(per, clock()) });
    return { key, per };
  });
}

export { TURN_RULES, SYSTEM_CONDITIONS };
