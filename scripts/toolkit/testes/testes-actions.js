/**
 * Testes de perícia e atributo (fase 1 do roadmap de automações) — ganchos no Foundry.
 *
 * Resistência pedida aos alvos: ouve `t20Toolkit.roll` (core/events.js). Quando o autor usa uma magia, poder ou
 * item com resistência ("Reflexos reduz à metade"), o Toolkit põe no chat um cartão com a CD e um botão por alvo
 * marcado. Cada dono rola a própria resistência pela rolagem do sistema (com a janela de aprimoramentos); o mestre
 * ativo anota o resultado e aplica a consequência: dano inteiro ou metade (applyDamageV2 do sistema, que já desconta
 * RD) e os efeitos do cartão do item. Regras da consequência em testes-rules.js.
 *
 * Teste oposto: cartão com um botão para cada lado; o mestre anota e decide (maior total, maior bônus, rolar de novo).
 *
 * Quem grava: só o mestre ativo escreve nos cartões (gmCall). Não mexe em core/events.js nem no casting-guard.
 * Fica de fora o que já tem automação própria: Aura de Medo e Aura de Paz (poderes/aura-devoto.js) e venenos
 * (poderes/veneno.js), para não pedir o teste duas vezes.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorPowers, fold } from '../core/t20.js';
import { applyRolls, chanceForMessage, chanceText, ignoresMessage, ignoresStatus, saveBonusAgainst } from '../combate/dano-actions.js';
import { isActiveGM, registerGmAction, registerClientAction, gmCall, sendToUsers } from '../core/socket.js';
import { hookName, d20Info } from '../core/events-rules.js';
import { chatCard } from '../ui/chat.js';
import { getTableRules } from '../core/table-rules.js';
import { currentUpgrades } from '../fabricacao/forja-rules.js';
import { isMagicItem } from '../melhorias/melhorias-actions.js';
import { ITEM_DC, magicTier } from '../mestre/cenario-rules.js';
import { maneuverModifier } from '../mesa/janela-rules.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { devotoKind } from '../poderes/aura-rules.js';
import { poisonByName } from '../poderes/veneno-rules.js';
import {
  SAVES, SAVE_EFFECTS, parseSave, saveDC, normalizeSaveRequest, withSaveResult, withApplied, summarizeSave,
  targetConsequence, needsChoice, nothingToApply, damageText, OPPOSED_PAIRS, MANEUVERS, maneuverBonus, opposedOutcome, normalizeOpposed, withOpposedResult, isMinion
} from './testes-rules.js';

export const SAVE_FLAG = 'saveRequest';
export const OPPOSED_FLAG = 'opposedTest';
export const SETTING_SAVES = 'testesResistencia';
export const SETTING_APPLY = 'testesAplicar';
export const SETTING_NPC = 'testesNpcAuto';

const log = error => console.error('[T20 Toolkit] Testes:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const savesOn = () => setting(SETTING_SAVES, 'auto') !== 'off';
const autoApply = () => setting(SETTING_APPLY, 'botao') === 'auto';
const npcAuto = () => !!setting(SETTING_NPC, false);
const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };

/** Pula a janela de aprimoramentos do sistema (UsageConfig "default": Shift pula; nos outros modos, sem Shift). */
const skipDialogEvent = () => {
  let mode = 'default';
  try { mode = game.settings.get('tormenta20', 'UsageConfig'); } catch { /* sistema sem a opção */ }
  return { shiftKey: mode === 'default' };
};

export const saveRequestOf = message => {
  const raw = message?.flags?.[MODULE_ID]?.[SAVE_FLAG];
  return raw ? normalizeSaveRequest(raw) : null;
};
export const opposedOf = message => {
  const raw = message?.flags?.[MODULE_ID]?.[OPPOSED_FLAG];
  return raw ? normalizeOpposed(raw) : null;
};

/* ---------- configurações ---------- */

export function registerTestesSettings() {
  game.settings.register(MODULE_ID, SETTING_SAVES, {
    name: 'Testes de resistência pedidos aos alvos',
    hint: 'Ao usar uma magia, poder ou item com resistência (ex.: "Reflexos reduz à metade"), o Toolkit põe no chat um cartão com a CD e um botão de rolar para cada alvo marcado.',
    scope: 'world', config: true, type: String, default: 'auto',
    choices: { auto: 'Ligado: cartão no chat ao usar o item', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_APPLY, {
    name: 'Consequência da resistência',
    hint: 'Automática: ao rolar, o mestre aplica sozinho o dano inteiro ou a metade e os efeitos de quem falhou. Por botão: o cartão mostra o que aplicar e o mestre confirma. Casos que dependem da descrição (parcial) sempre pedem o botão.',
    scope: 'world', config: true, type: String, default: 'botao',
    choices: { botao: 'Por botão do mestre', auto: 'Automática' }
  });
  game.settings.register(MODULE_ID, SETTING_NPC, {
    name: 'Rolar sozinho a resistência dos NPCs',
    hint: 'Ligado, o mestre rola na hora a resistência dos alvos sem dono jogador (sem a janela de aprimoramentos).',
    scope: 'world', config: true, type: Boolean, default: false
  });
}

/* ---------- pedido de resistência ---------- */

function casterData(actor) {
  const s = actor?.system ?? {};
  const atributos = {};
  for (const [k, v] of Object.entries(s.atributos ?? {})) atributos[k] = Number(v?.value) || 0;
  return { type: actor?.type ?? '', cd: Number(s.attributes?.cd) || 0, nivel: Number(s.attributes?.nivel?.value) || 0, atributos };
}

/** Linha de alvo do pedido a partir do uuid de um token (ou de uma ficha fora da cena). */
export function targetRow(uuid) {
  const doc = globalThis.fromUuidSync?.(uuid, { strict: false }) ?? null;
  if (doc?.documentName === 'Actor') return { id: doc.id, uuid: doc.uuid, name: doc.name, actor: doc.uuid, img: doc.img ?? '', player: !!doc.hasPlayerOwner, autoFail: minionOf(doc) };
  const token = doc?.documentName === 'Token' ? doc : doc?.document?.documentName === 'Token' ? doc.document : null;
  if (!token?.actor) return null;
  return { id: token.id, uuid: token.uuid, name: token.name, actor: token.actor.uuid, img: token.texture?.src ?? token.actor.img ?? '', player: !!token.actor.hasPlayerOwner, autoFail: minionOf(token.actor, token.name) };
}

/** Capanga (falha automática em resistência e teste oposto): marca da ficha ou "capanga" no nome do token/ficha. */
export function minionOf(actor, tokenName = '') {
  const flag = actor?.getFlag?.(MODULE_ID, 'capanga') ?? actor?.flags?.[MODULE_ID]?.capanga;
  if (flag === true || flag === false) return flag;
  return isMinion({ name: tokenName }) || isMinion({ name: actor?.name });
}

/** Marca (ou desmarca) a ficha como capanga. `on`: true, false ou null (volta a valer o nome). */
export async function setMinion(actor, on = true) {
  if (!actor) throw new Error('T20 Toolkit: personagem não encontrado.');
  if (on === null || on === undefined) return actor.unsetFlag(MODULE_ID, 'capanga');
  return actor.setFlag(MODULE_ID, 'capanga', !!on);
}

/** O item tem automação própria de resistência? (não pedir duas vezes). */
const handledElsewhere = item => !!(devotoKind(item?.name) || poisonByName(item?.name));

/** Regra opcional: a CD de um item mágico permanente vem da categoria dele. 0 quando não vale. */
function fixedItemDC(item) {
  if (!item || !getTableRules().itemDC || !isMagicItem(item)) return 0;
  return ITEM_DC[magicTier({ enchants: currentUpgrades(item).enchants.length, price: Number(item.system?.preco) || 0 })];
}

/**
 * Monta o pedido a partir da leitura do cartão do item (`readMessage`/payload de t20Toolkit.roll).
 * Devolve null quando o item não tem resistência.
 */
export function buildSaveRequest(info, { targets = null } = {}) {
  const message = info?.message;
  const itemData = message?.flags?.tormenta20?.itemData;
  const save = itemData?.resistencia;
  if (!save?.txt) return null;
  const parsed = parseSave(save.txt, save.pericia);
  if (!parsed) return null;
  const actor = info.actor ?? null;
  const cd = fixedItemDC(info.item) || saveDC({ save, caster: casterData(actor), content: message.content });
  const uuids = targets ?? info.targets ?? [];
  const rows = uuids.map(targetRow).filter(Boolean);
  const effects = (message.flags?.tormenta20?.effects ?? []).filter(Boolean).length;
  return normalizeSaveRequest({
    key: parsed.key, effect: parsed.effect, text: parsed.text, cd,
    item: info.item?.uuid ?? '', itemName: info.item?.name ?? message.flags?.tormenta20?.itemData?.name ?? '',
    source: actor?.uuid ?? '', sourceName: actor?.name ?? '', origin: message.id,
    damage: info.damage ? { total: info.damage.total } : null, effects, targets: rows
  });
}

/** Posta o cartão do pedido. */
export async function postSaveRequest(request, { speaker = null } = {}) {
  const r = normalizeSaveRequest(request);
  const sub = [`${r.label}${r.cd ? ` CD ${r.cd}` : ''}`, r.text && r.text !== r.label ? r.text : ''].filter(Boolean).join(' · ');
  const html = `<p class="t20tk-chat-sub">${escapeHtml(sub)}</p><div class="t20tk-test-list" data-t20tk-save-list></div>`;
  const message = await ChatMessage.create({
    speaker: speaker ?? { alias: r.sourceName || 'Mestre' },
    content: chatCard({ tool: 'mesa', title: `Resistência: ${r.itemName || r.label}`, html, note: SAVE_EFFECTS[r.effect] }),
    flags: { [MODULE_ID]: { [SAVE_FLAG]: r } }
  });
  if (message) emit('saveRequest', { message, request: r, writer: true });
  return message;
}

/** Gancho: cartão de item com resistência → pedido. Só o autor da mensagem posta. */
async function onRoll(payload) {
  if (!payload?.writer || !savesOn()) return;
  if (!payload.kinds?.some(k => k === 'magia' || k === 'poder' || k === 'item')) return;
  if (payload.message?.flags?.[MODULE_ID]?.[SAVE_FLAG]) return;
  if (handledElsewhere(payload.item)) return;
  const request = buildSaveRequest(payload);
  if (!request) return;
  await postSaveRequest(request, { speaker: payload.message?.speaker ?? null });
}

/**
 * Pede a resistência de uma mensagem de item já postada (macro; sem mensagem, a última de item com resistência).
 * `alvos`: uuids de tokens; sem nada, os alvos gravados na mensagem e, sem eles, os alvos marcados agora.
 */
export async function requestSaveFromMessage(message = null, { alvos = null } = {}) {
  const m = typeof message === 'string' ? game.messages.get(message)
    : message ?? [...game.messages.contents].reverse().find(x => x.flags?.tormenta20?.itemData?.resistencia?.txt);
  if (!m) throw new Error('T20 Toolkit: nenhuma mensagem de item com resistência no chat.');
  const { readMessage } = await import('../core/events.js');
  const info = readMessage(m);
  if (!info) throw new Error('T20 Toolkit: essa mensagem não é de item.');
  const mine = [...(game.user?.targets ?? [])].map(t => t.document?.uuid).filter(Boolean);
  const targets = alvos ?? (info.targets.length ? info.targets : mine);
  const request = buildSaveRequest(info, { targets });
  if (!request) throw new Error('T20 Toolkit: o item dessa mensagem não tem teste de resistência.');
  return postSaveRequest(request, { speaker: m.speaker });
}

/* ---------- rolar a resistência ---------- */

const tokenActor = async uuid => docActor(await fromUuid(uuid));

/** Soma um bônus com nome a uma rolagem já feita. */
async function addTerm(roll, { label, value }) {
  const { OperatorTerm, NumericTerm } = foundry.dice.terms;
  const op = new OperatorTerm({ operator: '+' }), n = new NumericTerm({ number: value, options: { flavor: label } });
  for (const t of [op, n]) t._evaluated = true;
  roll.terms.push(op, n);
  roll._formula = roll.constructor.getFormula(roll.terms);
  roll._total = roll._evaluateTotal();
}

/** Rola a resistência de um alvo do pedido pela rolagem do sistema e manda o total ao mestre. */
export async function rollSave(messageId, targetId, event = null) {
  const message = game.messages.get(messageId);
  const r = saveRequestOf(message);
  if (!r) throw new Error('Pedido de resistência não encontrado.');
  const target = r.targets.find(t => t.id === targetId);
  if (!target) throw new Error('Alvo fora do pedido.');
  if (r.results[targetId]) return null;
  const actor = await tokenActor(target.uuid);
  if (!actor) throw new Error(`${target.name} não está mais na cena.`);
  if (!actor.isOwner) { ui.notifications.warn(`Só o dono de ${target.name} (ou o mestre) rola esta resistência.`); return null; }
  const roll = await actor.rollPericia(r.key, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  // O bônus depende da fonte (magia, necromancia, frio...), que a janela da perícia não conhece: entra na rolagem pronta.
  const against = saveBonusAgainst(actor, game.messages.get(r.origin), r.key);
  if (against.dois) {
    const die = roll.dice?.[0], again = await new Roll('1d20').evaluate(), diff = again.total - (Number(die?.total) || 0);
    if (die?.faces === 20 && diff > 0) { Object.assign(die.results.find(x => x.active) ?? {}, { result: again.total }); roll._total = roll._evaluateTotal(); }
  }
  for (const b of against.bonus) await addTerm(roll, b);
  const natural = d20Info(roll)?.natural ?? null;
  const doc = await fromUuid(target.uuid);
  const token = doc?.documentName === 'Actor' ? undefined : doc;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor, token }),
    flavor: `${r.label}${r.cd ? ` (CD ${r.cd})` : ''} contra ${r.itemName || 'o efeito'}${r.sourceName ? ` de ${r.sourceName}` : ''}`,
    flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: r.key }, saveFor: messageId } }
  });
  return gmCall('testes.resultado', { messageId, targetId, total: roll.total, natural });
}

// Uma gravação por cartão de cada vez (dois alvos rolando juntos leriam o mesmo pedido).
const queues = new Map();
function queued(messageId, fn) {
  const run = (queues.get(messageId) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(messageId, run);
  run.finally(() => { if (queues.get(messageId) === run) queues.delete(messageId); }).catch(() => null);
  return run;
}

async function recordSave({ messageId, targetId, total, natural }, user) {
  const message = game.messages.get(messageId);
  const r = saveRequestOf(message);
  if (!r) throw new Error('Pedido de resistência não encontrado.');
  const target = r.targets.find(t => t.id === targetId);
  if (!target) throw new Error('Alvo fora do pedido.');
  const actor = await tokenActor(target.uuid);
  if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Você não controla esse alvo.');
  const next = withSaveResult(r, targetId, { total, natural, userId: user?.id ?? null });
  await message.update({ [`flags.${MODULE_ID}.==${SAVE_FLAG}`]: next });
  const res = next.results[targetId];
  const c = targetConsequence(next, targetId);
  emit('saveResult', { message, request: next, target, actor, total: res.total, natural: res.natural, passed: res.passed, consequence: c, writer: true });
  // Quem aplica é o mestre que está gravando (este cliente), não o jogador que mandou o resultado.
  if (autoApply() && !needsChoice(c) && !nothingToApply(c)) await applyNow(messageId, targetId, {}, game.user);
  return { total: res.total, passed: res.passed };
}

/* ---------- consequência ---------- */

function damageRolls(origin) {
  return (origin?.rolls ?? []).filter(r => r?.options?.type === 'damage');
}

async function applyEffects(actor, origin, sourceUuid) {
  const list = (origin?.flags?.tormenta20?.effects ?? []).filter(Boolean);
  let n = 0;
  for (const entry of list) {
    const group = (Array.isArray(entry) ? entry : [entry]).map(e => {
      const data = foundry.utils.deepClone(e?.toObject?.() ?? e);
      delete data._id;
      if (data.duration?.seconds) data.duration.startTime = game.time.worldTime;
      data.origin ??= sourceUuid || null;
      return data;
    });
    // Quem ignora fogo ou veneno não recebe a condição que vem deles.
    if (!group.length || group.some(g => (g.statuses ?? []).some(id => ignoresStatus(actor, id)))) continue;
    await actor.createEmbeddedDocuments('ActiveEffect', group);
    n += group.length;
  }
  return n;
}

/**
 * Mestre: aplica a consequência num alvo. Sem `damage`/`effects`, usa a regra (testes-rules.js consequence);
 * com eles, o que o mestre escolheu no botão.
 */
async function applyNow(messageId, targetId, choice = {}, user = game.user) {
  if (!user?.isGM) throw new Error('Só o mestre aplica a consequência.');
  const message = game.messages.get(messageId);
  const r = saveRequestOf(message);
  if (!r) throw new Error('Pedido de resistência não encontrado.');
  const target = r.targets.find(t => t.id === targetId);
  const res = r.results[targetId];
  if (!target || !res) throw new Error('Esse alvo ainda não rolou.');
  if (res.applied) return res.applied;
  const c = targetConsequence(r, targetId);
  const mult = choice.damage ?? c.damage;
  const fx = choice.effects ?? c.effects;
  if (mult === null || fx === null) throw new Error('Escolha no cartão o que aplicar.');
  const actor = await tokenActor(target.uuid);
  if (!actor) throw new Error(`${target.name} não está mais na cena.`);
  const origin = game.messages.get(r.origin) ?? null;
  const chance = origin && (mult > 0 || fx) ? chanceForMessage(origin, actor) : null;
  const ignored = ignoresMessage(actor, origin) || (chance?.falhou ? chanceText(chance) : '');
  if (ignored) ui.notifications.info(`${target.name}: ${chance?.falhou ? ignored : `ignora ${ignored}`}. Nada foi aplicado.`);
  if (mult > 0) {
    const rolls = damageRolls(origin);
    if (!rolls.length) ui.notifications.warn('O cartão do item não tem mais a rolagem de dano; aplique o dano à mão.');
    if (!ignored) await applyRolls(actor, rolls, mult, { chance });
  }
  const added = fx && !ignored ? await applyEffects(actor, origin, r.item || r.source) : 0;
  const applied = { damage: mult > 0 && damageRolls(origin).length ? mult : 0, effects: added > 0 };
  await message.update({ [`flags.${MODULE_ID}.==${SAVE_FLAG}`]: withApplied(r, targetId, applied) });
  emit('saveApplied', { message, request: r, target, actor, applied, writer: true });
  return applied;
}

/** Aplica em todos os que já rolaram e ainda não receberam (só os de consequência automática). */
export async function applyAll(messageId) {
  const r = saveRequestOf(game.messages.get(messageId));
  if (!r) return 0;
  let n = 0;
  for (const id of summarizeSave(r).unapplied) {
    const c = targetConsequence(r, id);
    if (needsChoice(c)) continue;
    await queued(messageId, () => applyNow(messageId, id));
    n += 1;
  }
  return n;
}

/** Mestre: rola de uma vez a resistência dos alvos sem dono jogador que faltam. */
export async function rollNpcSaves(messageId, { dialog = false } = {}) {
  if (!game.user?.isGM) throw new Error('Só o mestre rola pelos NPCs.');
  const r = saveRequestOf(game.messages.get(messageId));
  if (!r) return 0;
  let n = 0;
  for (const t of r.targets.filter(x => !x.player && !r.results[x.id])) {
    try { if (await rollSave(messageId, t.id, dialog ? null : skipDialogEvent())) n += 1; }
    catch (error) { log(error); ui.notifications.warn(`${t.name}: ${error.message}`); }
  }
  return n;
}

/** Quem jogou marca os alvos depois de usar o item: grava os alvos marcados agora no cartão. */
async function setTargetsNow(message) {
  const r = saveRequestOf(message);
  if (!r) return;
  if (!(game.user.isGM || message.isAuthor)) return ui.notifications.warn('Só quem usou o item (ou o mestre) escolhe os alvos.');
  const rows = [...(game.user?.targets ?? [])].map(t => targetRow(t.document?.uuid)).filter(Boolean);
  if (!rows.length) return ui.notifications.warn('Marque os alvos no mapa (tecla T) e clique de novo.');
  await message.update({ [`flags.${MODULE_ID}.==${SAVE_FLAG}`]: normalizeSaveRequest({ ...r, targets: rows, results: {} }) });
}

/**
 * Área de magia (Fase 3): troca os alvos do pedido de resistência feito a partir da mensagem `originId` pelos tokens
 * dentro do molde, se ninguém rolou ainda. Só quem postou o pedido (ou o mestre) grava. Devolve quantos alvos ficaram.
 */
export async function retargetSaveFor(originId, uuids = []) {
  const message = [...game.messages.contents].reverse().find(m => saveRequestOf(m)?.origin === originId);
  const r = saveRequestOf(message);
  if (!r || Object.keys(r.results).length) return 0;
  if (!(game.user.isGM || message.isAuthor)) return 0;
  const rows = uuids.map(targetRow).filter(Boolean);
  await message.update({ [`flags.${MODULE_ID}.==${SAVE_FLAG}`]: normalizeSaveRequest({ ...r, targets: rows, results: {} }) });
  return rows.length;
}

/* ---------- cartão no chat: resistência ---------- */

function saveRows(message, r) {
  const isGM = !!game.user?.isGM;
  if (!r.targets.length) {
    return `<p class="t20tk-chat-note">Nenhum alvo marcado. Marque os alvos e clique abaixo.</p><button type="button" class="t20tk-test-remind" data-t20tk-save="targets"><i class="fa-solid fa-crosshairs" inert></i> Usar os alvos marcados</button>`;
  }
  const rows = r.targets.map(t => {
    const res = r.results[t.id];
    const actor = globalThis.fromUuidSync?.(t.actor, { strict: false }) ?? null;
    const canRoll = isGM || !!actor?.isOwner;
    if (!res) {
      const bonus = Number(actor?.system?.pericias?.[r.key]?.value);
      const button = canRoll
        ? `<button type="button" data-t20tk-save="roll" data-target="${escapeHtml(t.id)}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(t.name)}: ${escapeHtml(r.label)}${canRoll && Number.isFinite(bonus) ? ` ${sign(bonus)}` : ''}</button>`
        : `<button type="button" disabled>${escapeHtml(t.name)}</button>`;
      return `<div class="t20tk-test-row">${button}<span class="t20tk-test-status" data-state="pending">${t.autoFail ? 'capanga: falha automática' : 'falta rolar'}</span></div>`;
    }
    const state = res.passed === true ? 'pass' : res.passed === false ? 'fail' : 'done';
    const verdictText = res.passed === null ? '' : res.passed ? 'passou' : t.autoFail ? 'falhou (capanga)' : 'falhou';
    let extra = '';
    if (isGM) {
      const c = targetConsequence(r, t.id);
      if (res.applied) extra = `<span class="t20tk-test-status" data-state="done">aplicado</span>`;
      else if (nothingToApply(c)) extra = '';
      else if (!needsChoice(c)) {
        const what = [c.damage ? damageText(r.damage?.total, c.damage) : '', c.effects ? 'efeitos' : ''].filter(Boolean).join(' e ');
        extra = `<div class="t20tk-test-row"><button type="button" data-t20tk-save="apply" data-target="${escapeHtml(t.id)}"><i class="fa-solid fa-check" inert></i> Aplicar em ${escapeHtml(t.name)}: ${escapeHtml(what)}</button></div>`;
      } else {
        const opts = [];
        if (r.damage) {
          opts.push(['1', '0', `dano inteiro (${r.damage.total})`], ['0.5', '0', damageText(r.damage.total, 0.5)]);
        }
        if (r.effects) opts.push(['0', '1', 'só os efeitos']);
        opts.push(['0', '0', 'nada']);
        extra = `<div class="t20tk-test-row">${opts.map(([d, e, label]) => `<button type="button" data-t20tk-save="apply" data-target="${escapeHtml(t.id)}" data-damage="${d}" data-effects="${e}">${escapeHtml(label)}</button>`).join('')}</div>`;
      }
    }
    return `<div class="t20tk-test-row"><span>${escapeHtml(t.name)}</span><span class="t20tk-test-status" data-state="${state}">${escapeHtml([res.total, verdictText].filter(v => v !== '').join(' · '))}</span></div>${extra}`;
  }).join('');
  const sum = summarizeSave(r);
  const gmButtons = [];
  if (isGM && r.targets.some(t => !t.player && !r.results[t.id])) gmButtons.push(`<button type="button" class="t20tk-test-remind" data-t20tk-save="npcs"><i class="fa-solid fa-dice" inert></i> Rolar pelos NPCs</button>`);
  if (isGM && sum.unapplied.filter(id => { const c = targetConsequence(r, id); return !needsChoice(c) && !nothingToApply(c); }).length > 1) {
    gmButtons.push(`<button type="button" class="t20tk-test-remind" data-t20tk-save="all"><i class="fa-solid fa-check-double" inert></i> Aplicar em todos que rolaram</button>`);
  }
  const tally = sum.done.length ? `<p class="t20tk-chat-note">${sum.passed} passou · ${sum.failed} falhou${sum.pending.length ? ` · ${sum.pending.length} falta` : ''}</p>` : '';
  return rows + gmButtons.join('') + tally;
}

async function onSaveClick(message, button, ev) {
  const d = button.dataset;
  if (d.t20tkSave === 'roll') return rollSave(message.id, d.target, ev);
  if (d.t20tkSave === 'npcs') return rollNpcSaves(message.id, { dialog: !!ev?.shiftKey });
  if (d.t20tkSave === 'all') return applyAll(message.id);
  if (d.t20tkSave === 'targets') return setTargetsNow(message);
  if (d.t20tkSave === 'apply') {
    const choice = d.damage !== undefined ? { damage: Number(d.damage), effects: d.effects === '1' } : {};
    return queued(message.id, () => applyNow(message.id, d.target, choice));
  }
  return null;
}

/* ---------- teste oposto ---------- */

const docActor = doc => (doc?.documentName === 'Actor' ? doc : doc?.actor ?? null);
/** Bônus da manobra de um lado, com os poderes da ficha e a arma usada (rules.maneuverBonus). */
function maneuverSide(actor, id, role, weapon = null) {
  const powers = actorPowers(actor).map(p => ({ name: p.name, tormenta: fold(p.system?.subtipo) === 'tormenta' }));
  const upgrades = item => Object.values(item?.system?.upgrades ?? {});
  const worn = [...(actor.items ?? [])].filter(i => i.type === 'equipamento' && (i.system?.equipado || i.system?.equipado2?.slot > 0));
  const thorny = worn.some(i => ['leve', 'pesada'].includes(i.system?.tipo) && upgrades(i).includes('thorny'));
  return maneuverBonus(id, {
    thorny: thorny ? Number(actor.system?.atributos?.for?.value) || 0 : 0,
    slick: worn.some(i => upgrades(i).includes('slick')),
    role, size: maneuverModifier(actor.system?.tracos?.tamanho), powers, weapon: weapon ? { name: weapon.name, balanced: upgrades(weapon).includes('balanced'), destructive: upgrades(weapon).includes('destructive'), wire: currentUpgrades(weapon).material === 'bib-fio-de-aco' } : null
  });
}

const sideOf = (doc, skill) => {
  const actor = docActor(doc);
  if (!actor) throw new Error('T20 Toolkit: personagem do teste oposto não encontrado.');
  const p = actor.system?.pericias?.[skill];
  if (!p) throw new Error(`T20 Toolkit: ${actor.name} não tem a perícia ${skill}.`);
  const label = game.i18n?.localize?.(p.label) || p.label || skill;
  const tokenDoc = doc?.documentName === 'Token' ? doc : doc?.document?.documentName === 'Token' ? doc.document : null;
  return { name: tokenDoc?.name ?? actor.name, uuid: (tokenDoc ?? actor).uuid, skill, label, img: tokenDoc?.texture?.src ?? actor.img, player: !!actor.hasPlayerOwner, autoFail: minionOf(actor, tokenDoc?.name) };
};

/**
 * Posta um teste oposto. `actor` e `target`: ficha ou token (sem `actor`: o token selecionado; sem `target`: o
 * primeiro alvo marcado). `pair`: id de OPPOSED_PAIRS ("enganar", "esconder"...) ou `skill` e `targetSkill`.
 * `maneuver`: id de MANEUVERS (agarrar, derrubar...): Luta contra Luta com o tamanho e os poderes dos dois.
 * `weapon`: arma usada na manobra (item), para Equilibrada e as armas versáteis.
 */
export async function requestOpposed({ actor = null, target = null, pair = null, skill = null, targetSkill = null, maneuver = null, weapon = null, title = '' } = {}) {
  if (maneuver && !MANEUVERS[maneuver]) throw new Error(`T20 Toolkit: manobra desconhecida "${maneuver}". Use: ${Object.keys(MANEUVERS).join(', ')}.`);
  const p = pair ? OPPOSED_PAIRS.find(x => x.id === pair) : null;
  if (pair && !p) throw new Error(`T20 Toolkit: par desconhecido "${pair}". Use: ${OPPOSED_PAIRS.map(x => x.id).join(', ')}.`);
  const a = actor ?? canvas?.tokens?.controlled?.[0]?.document ?? game.user?.character ?? null;
  const b = target ?? [...(game.user?.targets ?? [])][0]?.document ?? null;
  if (!a || !b) throw new Error('T20 Toolkit: selecione quem testa e marque o oponente.');
  const man = maneuver ?? p?.maneuver ?? '';
  if (man) { skill ??= 'luta'; targetSkill ??= 'luta'; }
  const value = (doc, k) => Number(docActor(doc)?.system?.pericias?.[k]?.value) || 0;
  let ka = skill ?? p?.a;
  if (!skill && p?.aOr && value(a, p.aOr) > value(a, ka)) ka = p.aOr;
  let kb = targetSkill ?? p?.b ?? ka;
  if (!targetSkill && p?.bOr && value(b, p.bOr) > value(b, kb)) kb = p.bOr;
  if (!ka) throw new Error('T20 Toolkit: escolha a perícia (skill) ou um par (pair).');
  const sa = sideOf(a, ka), sb = sideOf(b, kb);
  let follow = '';
  if (man) {
    for (const [side, doc, role] of [[sa, a, 'a'], [sb, b, 'b']]) {
      const r = maneuverSide(docActor(doc), man, role, role === 'a' ? weapon : null);
      Object.assign(side, { mod: r.mod, modText: r.parts.map(p => `${sign(p.value)} ${p.label}`).join(', ') });
      if (r.follow && !follow.includes(r.follow)) follow = [follow, r.follow].filter(Boolean).join(' ');
    }
  }
  if (!game.user.isGM && !docActor(a)?.isOwner) throw new Error(`T20 Toolkit: você não controla ${sa.name}.`);
  const test = normalizeOpposed({ title: title || (maneuver ? MANEUVERS[maneuver].label : p?.label) || `${sa.label} × ${sb.label}`, a: sa, b: sb, maneuver: man, follow });
  const html = `<p class="t20tk-chat-sub">${escapeHtml(`${sa.name} (${sa.label}) × ${sb.name} (${sb.label})`)}</p><div class="t20tk-test-list" data-t20tk-opposed-list></div>`;
  const message = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: docActor(a) }),
    content: chatCard({ tool: 'mesa', title: `Teste oposto: ${test.title}`, html, note: 'Maior resultado vence; empate, maior bônus; igual, rolam de novo. Capanga falha automaticamente.' }),
    flags: { [MODULE_ID]: { [OPPOSED_FLAG]: test } }
  });
  // Capanga contra quem não é: o teste já nasce decidido (quem criou o cartão grava, como o autor de uma rolagem).
  if (test.winner) emit('opposedResult', { message, test, winner: test[test.winner], loser: test[test.winner === 'a' ? 'b' : 'a'], writer: true });
  return message;
}

export async function rollOpposed(messageId, which, event = null) {
  const message = game.messages.get(messageId);
  const t = opposedOf(message);
  if (!t) throw new Error('Teste oposto não encontrado.');
  if (t.winner || t.results[which]) return null;
  const s = t[which];
  const actor = docActor(await fromUuid(s.uuid));
  if (!actor) throw new Error(`${s.name} não foi encontrado.`);
  if (!actor.isOwner) { ui.notifications.warn(`Só o dono de ${s.name} (ou o mestre) rola este lado.`); return null; }
  const roll = await actor.rollPericia(s.skill, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  // Manobra: tamanho, poderes e arma entram no total e no bônus de desempate (JdA p. 106 e 234).
  const bonus = (Number(actor.system?.pericias?.[s.skill]?.value) || 0) + s.mod;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${s.label}: teste oposto (${t.title})${s.mod ? `; ${s.modText || sign(s.mod)}, total ${roll.total + s.mod}` : ''}`,
    flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: s.skill }, opposedFor: messageId } }
  });
  return gmCall('testes.oposto', { messageId, which, total: roll.total + s.mod, bonus });
}

/** Aplica o fim da manobra: põe caído ou agarrado no alvo, ou tira o agarrado de quem se soltou. Só o mestre. */
export async function applyManeuver(messageId) {
  if (!game.user?.isGM) return null;
  const message = game.messages.get(messageId);
  const t = opposedOf(message);
  const out = opposedOutcome(t);
  if (!out?.on || t.applied) return null;
  const actor = docActor(await fromUuid(t[out.on].uuid));
  if (!actor) throw new Error(`${t[out.on].name} não foi encontrado.`);
  if (out.apply) {
    const res = await applyCondition(actor, out.apply, { origem: docActor(await fromUuid(t.a.uuid))?.uuid ?? null });
    if (res?.immune) ui.notifications.info(`${t[out.on].name} é imune a essa condição.`);
  } else await removeCondition(actor, out.remove);
  await message.update({ [`flags.${MODULE_ID}.==${OPPOSED_FLAG}`]: { ...t, applied: true } });
  return out;
}

async function recordOpposed({ messageId, which, total, bonus }, user) {
  const message = game.messages.get(messageId);
  const t = opposedOf(message);
  if (!t) throw new Error('Teste oposto não encontrado.');
  const s = t[which];
  const actor = docActor(await fromUuid(s?.uuid ?? ''));
  if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Você não controla esse lado.');
  const next = withOpposedResult(t, which, { total, bonus, userId: user?.id ?? null });
  await message.update({ [`flags.${MODULE_ID}.==${OPPOSED_FLAG}`]: next });
  if (next.winner) emit('opposedResult', { message, test: next, winner: next[next.winner], loser: next[next.winner === 'a' ? 'b' : 'a'], writer: true });
  return { winner: next.winner, round: next.round };
}

function opposedRows(t) {
  const isGM = !!game.user?.isGM;
  const row = which => {
    const s = t[which];
    const res = t.results[which];
    const actor = docActor(globalThis.fromUuidSync?.(s.uuid, { strict: false }) ?? null);
    const canRoll = isGM || !!actor?.isOwner;
    if (!res && t.winner && s.autoFail) {
      return `<div class="t20tk-test-row"><span>${escapeHtml(s.name)} (${escapeHtml(s.label)})</span><span class="t20tk-test-status" data-state="fail">capanga: falha automática</span></div>`;
    }
    if (!res && t.winner) {
      return `<div class="t20tk-test-row"><span>${escapeHtml(s.name)} (${escapeHtml(s.label)})</span><span class="t20tk-test-status" data-state="pass">venceu (o oponente é capanga)</span></div>`;
    }
    if (!res) {
      const button = canRoll && !t.winner
        ? `<button type="button" data-t20tk-opposed="${which}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(s.name)}: ${escapeHtml(s.label)}</button>`
        : `<button type="button" disabled>${escapeHtml(s.name)}: ${escapeHtml(s.label)}</button>`;
      return `<div class="t20tk-test-row">${button}<span class="t20tk-test-status" data-state="pending">falta rolar</span></div>`;
    }
    const state = t.winner ? (t.winner === which ? 'pass' : 'fail') : 'done';
    const label = [String(res.total), t.winner ? (t.winner === which ? 'venceu' : 'perdeu') : ''].filter(Boolean).join(' · ');
    return `<div class="t20tk-test-row"><span>${escapeHtml(s.name)} (${escapeHtml(s.label)})</span><span class="t20tk-test-status" data-state="${state}">${escapeHtml(label)}</span></div>`;
  };
  const tie = t.ties && !t.results.a && !t.results.b ? `<p class="t20tk-chat-note">Empate com o mesmo bônus: rolem de novo (rodada ${t.round}).</p>` : '';
  const out = opposedOutcome(t);
  const end = out ? `<p class="t20tk-chat-note">${escapeHtml(out.text)}</p>${isGM && out.on ? `<div class="t20tk-test-row">${t.applied
    ? '<span class="t20tk-test-status" data-state="done">aplicado</span>'
    : `<button type="button" data-t20tk-maneuver><i class="fa-solid fa-check" inert></i> ${out.apply ? 'Aplicar em' : 'Soltar'} ${escapeHtml(t[out.on].name)}</button>`}</div>` : ''}` : '';
  return row('a') + row('b') + tie + end;
}

/* ---------- decorar cartões e instalar ---------- */

function bindButtons(html, selector, handler) {
  for (const button of html.querySelectorAll(selector)) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      try { await handler(button, ev); }
      catch (error) { log(error); ui.notifications.error(`Testes: ${error.message}`); }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
}

function decorate(message, html) {
  if (!html?.querySelector) return;
  const r = saveRequestOf(message);
  const saveList = r && html.querySelector('[data-t20tk-save-list]');
  if (saveList) {
    saveList.innerHTML = saveRows(message, r);
    bindButtons(saveList, '[data-t20tk-save]', (button, ev) => onSaveClick(message, button, ev));
  }
  const t = opposedOf(message);
  const opList = t && html.querySelector('[data-t20tk-opposed-list]');
  if (opList) {
    opList.innerHTML = opposedRows(t);
    bindButtons(opList, '[data-t20tk-opposed]', (button, ev) => rollOpposed(message.id, button.dataset.t20tkOpposed, ev));
    bindButtons(opList, '[data-t20tk-maneuver]', () => applyManeuver(message.id));
  }
}

/** Mestre ativo, ao nascer um pedido: avisa os jogadores donos dos alvos e, se a mesa quer, rola pelos NPCs. */
async function onCreateRequest(message) {
  const r = saveRequestOf(message);
  if (!r || !isActiveGM()) return;
  const notify = {};
  for (const t of r.targets.filter(x => x.player)) {
    const actor = globalThis.fromUuidSync?.(t.actor, { strict: false }) ?? null;
    for (const user of game.users) if (user.active && !user.isGM && actor?.testUserPermission?.(user, 'OWNER')) notify[user.id] = true;
  }
  const ids = Object.keys(notify);
  if (ids.length) sendToUsers('testes.aviso', { messageId: message.id }, ids);
  if (npcAuto()) await rollNpcSaves(message.id);
}

let installed = false;
/** Liga a fase de testes (no `setup`, depois de core/events.js). */
export function installTestes() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('roll'), payload => { onRoll(payload).catch(log); });
  Hooks.on('createChatMessage', message => { if (message?.flags?.[MODULE_ID]?.[SAVE_FLAG]) onCreateRequest(message).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  registerGmAction('testes.resultado', (payload, user) => queued(payload?.messageId ?? '', () => recordSave(payload, user)));
  registerGmAction('testes.oposto', (payload, user) => queued(payload?.messageId ?? '', () => recordOpposed(payload, user)));
  registerClientAction('testes.aviso', ({ messageId }) => {
    const r = saveRequestOf(game.messages.get(messageId));
    if (!r) return;
    const mine = r.targets.filter(t => !r.results[t.id] && (globalThis.fromUuidSync?.(t.actor, { strict: false })?.isOwner));
    if (mine.length) ui.notifications.info(`${mine.map(t => t.name).join(', ')}: teste de ${r.label}${r.cd ? ` (CD ${r.cd})` : ''} contra ${r.itemName || 'um efeito'}. Clique no botão do cartão no chat.`);
  });
}

export { SAVES, OPPOSED_PAIRS };
