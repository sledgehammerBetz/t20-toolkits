/**
 * PV e PM temporários — ganchos no Foundry (regras em temporarios-rules.js).
 *
 * - `conceder(actor, { id, nome, pv, pm, expira, ate, efeito, soma })`: fica o maior (não acumula) e anota a fonte.
 *   Todas as ferramentas do Toolkit que dão temporários passam por aqui (Missas, refeições, Ala dos Criados,
 *   Drenar dos encantos, Sifão do Golpe Pessoal).
 * - Consumo: o sistema já tira dos temporários primeiro (applyDamage, applyDamageV2, spendMana). Nada a fazer.
 * - Cura "PV/PM temporários" do sistema (tipos curatpv/curatpm em applyDamageV2, usada pelos botões do chat e pela
 *   faixa de ataques): o sistema soma; aqui vira "fica o maior" e a rolagem vira uma fonte com a duração padrão.
 * - Vencimento: fim da cena (t20Toolkit.sceneEnd), fim do dia (t20Toolkit.dayPass), efeito de origem apagado,
 *   fim da aventura (`fimDaAventura()`, do mestre) ou à mão (`limpar`).
 * Opções: temporariosAuto (liga tudo isso), temporariosPadrao (duração de quem não diz: cena, dia ou à mão).
 */
import { MODULE_ID } from '../../constants.js';
import { hookName } from './events-rules.js';
import { clock } from './events.js';
import { isActiveGM, registerGmAction, gmCall } from './socket.js';
import { damageParts } from '../ataques/ataques-rules.js';
import {
  TEMP_FLAG, POOLS, EXPIRA, TEMP_EVENTS, sourceList, grantPlan, expirePlan, expiresBy, prunePlan, rollTempGain,
  nonStacking, sourceKey, sourceText, sourceLines
} from './temporarios-rules.js';

export const SETTING_AUTO = 'temporariosAuto';
export const SETTING_DEFAULT = 'temporariosPadrao';
const PATH = `flags.${MODULE_ID}.${TEMP_FLAG}.fontes`;
const OPT = 't20tkTemp';

const log = error => console.error('[T20 Toolkit] Temporários:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const enabled = () => setting(SETTING_AUTO, true) !== false;
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };
const int = v => Math.max(0, Math.floor(Number(v) || 0));

/* ---------- configurações ---------- */

export function registerTemporariosSettings() {
  game.settings.register(MODULE_ID, SETTING_AUTO, {
    name: 'PV/PM temporários: não acumulam e vencem com a fonte',
    hint: 'De duas fontes, fica o maior (também na cura "temporários" do sistema). Cada fonte vence sozinha: fim da cena, fim do dia, quando o efeito acaba ou no fim da aventura. O sistema já gasta os temporários primeiro.',
    scope: 'world', config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, SETTING_DEFAULT, {
    name: 'PV/PM temporários: duração quando a fonte não diz',
    hint: 'Vale para a cura "PV/PM temporários" das rolagens do sistema e para macros que não dizem a duração.',
    scope: 'world', config: true, type: String, default: 'cena',
    choices: { cena: 'Até o fim da cena', dia: 'Até o fim do dia', manual: 'Até alguém limpar' }
  });
}

/* ---------- leitura ---------- */

const current = actor => {
  const a = actor?.system?.attributes ?? {};
  return { pv: int(a.pv?.temp), pm: int(a.pm?.temp) };
};
const fontesOf = actor => actor?.flags?.[MODULE_ID]?.[TEMP_FLAG]?.fontes ?? {};

/** Fontes anotadas no ator: [{ id, nome, pv, pm, expira, ate?, efeito?, texto }]. */
export const tempSources = actor => sourceList(fontesOf(actor)).map(f => ({ ...f, texto: sourceText(f) }));

/** Linhas da ficha: { pv: [...], pm: [...] }. */
export const tempLines = actor => Object.fromEntries(POOLS.map(p => [p, sourceLines(fontesOf(actor), p)]));

/* ---------- conceder ---------- */

const defaultExpiry = () => { const v = setting(SETTING_DEFAULT, 'cena'); return EXPIRA[v] ? v : 'cena'; };

async function grantLocal(actor, src = {}, options = {}) {
  const before = current(actor);
  const expira = EXPIRA[src.expira] ? src.expira : defaultExpiry();
  const ate = src.ate ?? (expira === 'dia' ? clock().dia + Math.max(1, int(src.dias) || 1) : undefined);
  const plan = grantPlan(before, fontesOf(actor), { ...src, expira, ate, em: game.time?.worldTime ?? 0 });
  if (!plan.changed) return { pv: 0, pm: 0, fonte: plan.key };
  const update = { [`${PATH}.${plan.key}`]: plan.source };
  for (const [pool, v] of Object.entries(plan.next)) update[`system.attributes.${pool}.temp`] = v;
  await actor.update(update, { ...options, [OPT]: true });
  emit('tempGranted', { actor, fonte: plan.source, antes: before, depois: current(actor), writer: true });
  return { ...plan.added, fonte: plan.key };
}

/**
 * Dá PV/PM temporários sem acumular e anota a fonte.
 * @param {Actor} actor
 * @param {{ id?, nome?, pv?, pm?, expira?: 'cena'|'dia'|'aventura'|'efeito'|'manual', dias?, ate?, efeito?, soma? }} src
 * @param {object} [options]  opções do update (ex.: { t20tkUndo: true } para não sair o cartão da Mesa)
 * @returns {Promise<{ pv, pm, fonte }>} quanto subiu de fato
 */
export async function grantTemp(actor, src = {}, options = {}) {
  if (!actor) throw new Error('Ficha não encontrada.');
  if (!int(src.pv) && !int(src.pm)) return { pv: 0, pm: 0, fonte: null };
  if (actor.isOwner) return grantLocal(actor, src, options);
  return gmCall('temporarios.conceder', { uuid: actor.uuid, src, options });
}

/* ---------- vencer ---------- */

async function expireLocal(actor, vence, motivo, options = {}) {
  const fontes = fontesOf(actor);
  if (!Object.keys(fontes).length) return null;
  const before = current(actor);
  const plan = expirePlan(before, fontes, vence);
  if (!plan.removed.length) return null;
  const update = {};
  for (const f of plan.removed) update[`${PATH}.-=${sourceKey(f.id)}`] = null;
  for (const [pool, v] of Object.entries(plan.next)) update[`system.attributes.${pool}.temp`] = v;
  await actor.update(update, { t20tkUndo: true, ...options, [OPT]: true });
  emit('tempExpired', { actor, fontes: plan.removed, motivo, antes: before, depois: current(actor), writer: true });
  return plan;
}

/** Vence as fontes de um motivo ('cena', 'dia', 'aventura', 'tudo') ou de um efeito ({ efeito: id }). */
export async function expireTemp(actor, motivo = 'tudo', { efeito = null } = {}) {
  if (!actor) return null;
  if (!actor.isOwner) return gmCall('temporarios.vencer', { uuid: actor.uuid, motivo, efeito });
  return expireLocal(actor, expiresBy(motivo, { dia: clock().dia, efeito }), motivo);
}

/** Zera os temporários (todos ou de um recurso) e apaga as fontes. */
export async function clearTemp(actor, pool = null) {
  if (!actor) return null;
  if (!actor.isOwner) return gmCall('temporarios.limpar', { uuid: actor.uuid, pool });
  const pools = pool ? [pool] : POOLS;
  const update = {};
  for (const p of pools) update[`system.attributes.${p}.temp`] = 0;
  const { remove, update: keep } = prunePlan(Object.fromEntries(POOLS.map(p => [p, pools.includes(p) ? 0 : current(actor)[p]])), fontesOf(actor));
  for (const id of remove) update[`${PATH}.-=${sourceKey(id)}`] = null;
  for (const f of keep) update[`${PATH}.${sourceKey(f.id)}`] = f;
  await actor.update(update, { [OPT]: true });
  return { cleared: pools };
}

/** Atores com fontes anotadas: os do mundo e os dos tokens não vinculados das cenas. */
function trackedActors() {
  const out = new Set();
  for (const a of game.actors ?? []) if (Object.keys(fontesOf(a)).length) out.add(a);
  for (const s of game.scenes ?? []) for (const t of s.tokens ?? []) {
    if (t.actorLink || !t.actor) continue;
    if (Object.keys(fontesOf(t.actor)).length) out.add(t.actor);
  }
  return [...out];
}

/** Mestre: vence as fontes de um motivo em todos os atores. Devolve quantos mudaram. */
export async function sweepTemp(motivo) {
  const vence = expiresBy(motivo, { dia: clock().dia });
  let n = 0;
  for (const a of trackedActors()) { try { if (await expireLocal(a, vence, motivo)) n++; } catch (error) { log(error); } }
  return n;
}

/** Mestre: fim da aventura (Ala dos Criados e o que mais durar "até o fim da aventura"). Riqueza e Título voltam a render; os castigos de busca saem. */
export async function endAdventure() {
  if (!game.user?.isGM) throw new Error('Só o mestre encerra a aventura.');
  const { clearPunishments } = await import('../fabricacao/entreaventuras-actions.js');
  for (const a of game.actors ?? []) {
    try { await clearPunishments(a); } catch (error) { log(error); }
    if (!a.flags?.[MODULE_ID]?.aventura) continue;
    try { await a.update({ [`flags.${MODULE_ID}.-=aventura`]: null }); } catch (error) { log(error); }
  }
  return sweepTemp('aventura');
}

/* ---------- ganchos ---------- */

/** Recursos zerados (dano, gasto ou à mão): as fontes deles saem. */
async function onUpdateActor(actor, changes, options, userId) {
  if (userId !== game.user?.id || options?.[OPT]) return;
  const attrs = changes?.system?.attributes;
  if (!attrs || !POOLS.some(p => attrs[p] && 'temp' in attrs[p])) return;
  const fontes = fontesOf(actor);
  if (!Object.keys(fontes).length) return;
  const { remove, update: keep } = prunePlan(current(actor), fontes);
  if (!remove.length && !keep.length) return;
  const update = {};
  for (const id of remove) update[`${PATH}.-=${sourceKey(id)}`] = null;
  for (const f of keep) update[`${PATH}.${sourceKey(f.id)}`] = f;
  await actor.update(update, { [OPT]: true, t20tkUndo: true });
}

async function onDeleteEffect(effect, options, userId) {
  if (userId !== game.user?.id) return;
  const actor = effect?.parent;
  if (actor?.documentName !== 'Actor') return;
  if (!sourceList(fontesOf(actor)).some(f => f.efeito === effect.id)) return;
  await expireLocal(actor, expiresBy('efeito', { efeito: effect.id }), 'efeito');
}

/** applyDamageV2 do sistema: a cura "temporários" passa a não acumular e vira uma fonte. */
function wrapApplyDamageV2() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.applyDamageV2 || proto.applyDamageV2.t20tkTemp) return;
  const original = proto.applyDamageV2;
  const wrapped = async function (roll, multiplier = 1, type = 'dano', ...rest) {
    if (!enabled()) return original.call(this, roll, multiplier, type, ...rest);
    let gain = { pv: 0, pm: 0 };
    try { gain = rollTempGain(damageParts(roll?.terms ?? [], type), multiplier); } catch (error) { log(error); }
    if (!gain.pv && !gain.pm) return original.call(this, roll, multiplier, type, ...rest);
    const nome = String(roll?.options?.flavor || roll?.options?.title || 'Cura temporária').replace(/<[^>]*>/g, '').trim() || 'Cura temporária';
    this._t20tkTempV2 = { before: current(this), gain, nome };
    try { return await original.call(this, roll, multiplier, type, ...rest); }
    finally { delete this._t20tkTempV2; }
  };
  wrapped.t20tkTemp = true;
  proto.applyDamageV2 = wrapped;
}

function onPreUpdateActor(actor, changes) {
  const ctx = actor?._t20tkTempV2;
  if (!ctx) return;
  const flat = foundry.utils.flattenObject(changes);
  const expira = defaultExpiry();
  const ate = expira === 'dia' ? clock().dia + 1 : undefined;
  const src = { id: `cura:${sourceKey(ctx.nome).toLowerCase()}`, nome: ctx.nome, expira, ate, pv: 0, pm: 0, em: game.time?.worldTime ?? 0 };
  let touched = false;
  for (const pool of POOLS) {
    const path = `system.attributes.${pool}.temp`;
    if (!ctx.gain[pool] || !(path in flat)) continue;
    const value = nonStacking(ctx.before[pool], flat[path], ctx.gain[pool]);
    foundry.utils.setProperty(changes, path, value);
    src[pool] = ctx.gain[pool];
    touched = true;
  }
  if (!touched) return;
  const key = sourceKey(src.id);
  foundry.utils.setProperty(changes, `${PATH}.${key}`, { ...src, id: key });
  delete actor._t20tkTempV2;                       // uma vez por chamada
}

/* ---------- instalação ---------- */

let installed = false;
export function installTemporarios() {
  if (installed) return;
  installed = true;
  registerGmAction('temporarios.conceder', async ({ uuid, src, options }, user) => {
    const actor = await fromUuid(uuid);
    if (!actor) throw new Error('Ficha não encontrada.');
    if (!actor.testUserPermission?.(user, 'OBSERVER')) throw new Error(`Você não enxerga ${actor.name}.`);
    return grantLocal(actor, src, options ?? {});
  });
  registerGmAction('temporarios.vencer', async ({ uuid, motivo, efeito }, user) => {
    const actor = await fromUuid(uuid);
    if (!actor?.testUserPermission?.(user, 'OWNER')) throw new Error('Só o dono ou o mestre mexe nos temporários.');
    return expireLocal(actor, expiresBy(motivo, { dia: clock().dia, efeito }), motivo);
  });
  registerGmAction('temporarios.limpar', async ({ uuid, pool }, user) => {
    const actor = await fromUuid(uuid);
    if (!actor?.testUserPermission?.(user, 'OWNER')) throw new Error('Só o dono ou o mestre mexe nos temporários.');
    return clearTemp(actor, pool);
  });
  try { wrapApplyDamageV2(); } catch (error) { log(error); }
  Hooks.on('preUpdateActor', (actor, changes) => { try { onPreUpdateActor(actor, changes); } catch (error) { log(error); } });
  Hooks.on('preUpdateActorDelta', (delta, changes) => { try { onPreUpdateActor(delta?.parent?.actor, changes); } catch (error) { log(error); } });
  Hooks.on('updateActor', (actor, changes, options, userId) => { if (enabled()) onUpdateActor(actor, changes, options, userId).catch(log); });
  Hooks.on('deleteActiveEffect', (effect, options, userId) => { if (enabled()) onDeleteEffect(effect, options, userId).catch(log); });
  Hooks.on(hookName('sceneEnd'), p => { if (p?.writer && enabled()) sweepTemp('cena').catch(log); });
  Hooks.on(hookName('dayPass'), p => { if (p?.writer && enabled()) sweepTemp('dia').catch(log); });
}

export { EXPIRA, TEMP_EVENTS, isActiveGM };
