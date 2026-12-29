/**
 * Ataques e dano por alvo (Fase 1 do roadmap de automações) — ganchos no Foundry.
 *
 * 1. Quem rola um item com ataque ou dano grava na mensagem os alvos marcados naquele momento, com a Defesa de cada
 *    um (`flags.t20-toolkit.ataque`). Trocar de alvo depois não muda o cartão.
 * 2. O cartão do item do sistema ganha uma faixa por alvo: Defesa, acertou/errou/crítico (lido das rolagens da
 *    mensagem, então um Rerolar da Mesa atualiza tudo), a estimativa do dano depois da RD e os botões Dano, ½, 2× e
 *    Cura. "Aplicar nos que acertaram" aplica de uma vez. Quem aplica é o applyDamageV2 do sistema (RD, imunidade,
 *    vulnerabilidade); o cartão de Desfazer da Mesa aparece como em qualquer mudança de PV.
 * 3. PV a 0 ou menos: inconsciente e sangrando; no mínimo de PV do sistema (−metade dos PV máximos): morto. NPCs
 *    seguem a opção da mesa (morrem a 0 PV por padrão). Voltar a ter PV tira inconsciente e sangrando. Ainda a 0 PV ou
 *    menos, qualquer cura de 1 PV ou mais estabiliza (tira o sangrando); perder mais PV estável faz voltar a sangrar.
 *
 * Quem grava: o autor da mensagem grava os alvos; o mestre ativo aplica o dano (o jogador autor pede pelo gmCall).
 * Itens com teste de resistência ficam com o cartão da fase de testes para o dano (aqui só o acerto). Seta Infalível
 * tem cartão próprio e fica de fora. Não mexe em core/events.js. Regras em ataques-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem } from '../core/t20.js';
import { isActiveGM, registerGmAction, gmCall } from '../core/socket.js';
import { hookName, classifyMessage } from '../core/events-rules.js';
import { chatCard } from '../ui/chat.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { onDown, OPT as DEATH_OPT } from '../combate/morte-actions.js';
import { damageOn, applyRolls, previewRolls, chanceForMessage, chanceText, nonLethalOf } from '../combate/dano-actions.js';
import { isSeta } from '../poderes/seta-rules.js';
import {
  ATTACK_EVENTS, MULTIPLIERS, hitVerdict, multLabel, verdictText, verdictState, damageParts, mergeParts, estimateDamage, estimateText,
  isHealing, normalizeAttackCard, withApplied, targetRows, pendingHits, summarizeAttack, downTransition, NPC_DOWN_MODES
} from './ataques-rules.js';

export const ATTACK_FLAG = 'ataque';
export const SETTING_ON = 'ataquesPorAlvo';
export const SETTING_DEFENSE = 'ataquesDefesa';
export const SETTING_APPLY = 'ataquesAplicar';
export const SETTING_DOWN = 'ataquesQueda';
export const SETTING_NPC = 'ataquesQuedaNpc';
const SAVES_SETTING = 'testesResistencia';

const log = error => console.error('[T20 Toolkit] Ataques:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const enabled = () => setting(SETTING_ON, 'auto') !== 'off';
const hideDefense = () => setting(SETTING_DEFENSE, 'mostrar') === 'ocultar';
const autoApply = () => setting(SETTING_APPLY, 'botao') === 'auto';
const downOn = () => setting(SETTING_DOWN, true) !== false;
const npcMode = () => setting(SETTING_NPC, 'morto');
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };

export const attackCardOf = message => {
  const raw = message?.flags?.[MODULE_ID]?.[ATTACK_FLAG];
  return raw ? normalizeAttackCard(raw) : null;
};

/* ---------- configurações ---------- */

export function registerAtaquesSettings() {
  game.settings.register(MODULE_ID, SETTING_ON, {
    name: 'Ataque e dano por alvo',
    hint: 'O cartão de ataque mostra, para cada alvo marcado na hora da rolagem, se acertou ou errou a Defesa (e o crítico), quanto de dano sobra depois da RD e os botões Dano, ½, 2× e Cura.',
    scope: 'world', config: true, type: String, default: 'auto',
    choices: { auto: 'Ligado', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_DEFENSE, {
    name: 'Defesa dos NPCs para os jogadores',
    hint: 'Oculta: os jogadores veem só "acertou" ou "errou" contra NPCs, sem o número da Defesa nem a conta da RD. O mestre vê tudo.',
    scope: 'world', config: true, type: String, default: 'mostrar',
    choices: { mostrar: 'Mostrar', ocultar: 'Ocultar' }
  });
  game.settings.register(MODULE_ID, SETTING_APPLY, {
    name: 'Aplicar o dano de quem acertou',
    hint: 'Automático: o mestre aplica sozinho o dano nos alvos acertados assim que o cartão chega. Por botão: alguém (o mestre ou quem atacou) clica no cartão.',
    scope: 'world', config: true, type: String, default: 'botao',
    choices: { botao: 'Por botão', auto: 'Automático' }
  });
  game.settings.register(MODULE_ID, SETTING_DOWN, {
    name: 'Queda a 0 PV',
    hint: 'Ligado: a 0 PV ou menos o personagem fica inconsciente e sangrando; no mínimo de PV do sistema (metade dos PV máximos, negativo) fica morto. Estabiliza com o teste do Sangrando, com Cura (CD 15) ou com qualquer cura de 1 PV ou mais; perder mais PV faz voltar a sangrar. Voltar a ter PV tira inconsciente e sangrando.',
    scope: 'world', config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, SETTING_NPC, {
    name: 'Queda a 0 PV dos NPCs',
    hint: 'O que acontece com um NPC (ficha que não é de personagem) quando os PV chegam a 0.',
    scope: 'world', config: true, type: String, default: 'morto',
    choices: { ...NPC_DOWN_MODES }
  });
}

/* ---------- alvos gravados na rolagem ---------- */

const defenseModifiers = [];
/**
 * Ajuste de Defesa que depende de quem ataca (posição, escalar). `fn({ attacker, target, item })` recebe os
 * TokenDocuments e devolve [{ value, label }].
 */
export const registerDefenseModifier = fn => { defenseModifiers.push(fn); };
function defenseAdjust(attacker, target, item) {
  return defenseModifiers.flatMap(fn => { try { return fn({ attacker, target, item }) ?? []; } catch (error) { log(error); return []; } });
}
const attackerToken = actor => actor?.token ?? actor?.getActiveTokens?.(true, true)?.[0] ?? null;

function targetRow(tokenDoc, { attacker = null, item = null } = {}) {
  const token = tokenDoc?.documentName === 'Token' ? tokenDoc : tokenDoc?.document ?? null;
  const actor = token?.actor;
  if (!actor) return null;
  const defesa = Number(actor.system?.attributes?.defesa?.value);
  const mods = attacker ? defenseAdjust(attacker, token, item) : [];
  return { id: token.id, uuid: token.uuid, name: token.name, actor: actor.uuid, player: !!actor.hasPlayerOwner, defesa: Number.isFinite(defesa) ? defesa + mods.reduce((n, m) => n + m.value, 0) : null, ajuste: mods.map(m => `${m.value > 0 ? '+' : '−'}${Math.abs(m.value)} ${m.label}`).join(', ') };
}

const currentTargets = (actor = null, item = null) => { const attacker = attackerToken(actor); return [...(game.user?.targets ?? [])].map(t => targetRow(t.document, { attacker, item })).filter(Boolean); };

/** O item tem automação própria de dano por alvo? */
const handledElsewhere = item => { try { return !!item && isSeta(item); } catch { return false; } };

/** O dano deste item vai pelo cartão de resistência (fase de testes)? */
const saveHandlesDamage = itemData => !!itemData?.resistencia?.txt && setting(SAVES_SETTING, 'auto') !== 'off';

/** Chances de falha e de fortificação de cada alvo que o ataque acertaria: { [id do alvo]: chances }. */
function rollTargetChances(message, targets, attack) {
  const out = {};
  if (!damageOn()) return out;
  for (const t of targets) {
    if (attack && hitVerdict(attack, t.defesa).hit === false) continue;
    try { const c = chanceForMessage(message, syncActor(t.uuid)?.actor ?? syncActor(t.actor)); if (c) out[t.id] = c; } catch (error) { log(error); }
  }
  return out;
}

/** preCreateChatMessage: o autor grava os alvos e a Defesa de cada um. */
function stampAttack(message, _data, _options, userId) {
  if (userId !== game.user?.id || !enabled()) return;
  const t20 = message.flags?.tormenta20 ?? {};
  if (!t20.itemData || message.flags?.[MODULE_ID]?.[ATTACK_FLAG]) return;
  const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null);
  const item = messageItem(actor, message);
  if (handledElsewhere(item)) return;
  const info = classifyMessage({ t20, tk: {}, rolls: message.rolls ?? [], itemType: item?.type ?? null });
  if (!info?.attack && !info?.damage) return;
  const targets = currentTargets(actor, info.attack ? item : null);
  const card = normalizeAttackCard({ targets, save: saveHandlesDamage(t20.itemData), chances: rollTargetChances(message, targets, info.attack) });
  message.updateSource({ [`flags.${MODULE_ID}.${ATTACK_FLAG}`]: card });
}

/* ---------- leitura das rolagens ---------- */

const damageRolls = message => (message?.rolls ?? []).filter(r => r?.options?.type === 'damage');

/** Parcelas de dano do cartão (todas as rolagens de dano somadas por tipo). */
export function messageDamageParts(message) {
  return mergeParts(damageRolls(message).map(r => damageParts(r.terms ?? [])));
}

const rdIgnored = message => Math.max(0, ...damageRolls(message).map(r => Math.abs(Number(r.options?.rd) || 0)));

/** Estimativa do dano (ou cura) num ator, sem aplicar. */
export function estimateFor(message, actor, mult = 1, chance = null) {
  if (!actor) return null;
  if (damageOn()) return previewRolls(actor, damageRolls(message), mult, chance);
  return estimateDamage(messageDamageParts(message), mult, actor.system?.tracos?.resistencias ?? {}, rdIgnored(message));
}

/** Ataque lido das rolagens de agora (sem o cache do barramento: um Rerolar da Mesa muda o total). */
const attackOf = message => (message ? classifyMessage({ t20: message.flags?.tormenta20 ?? {}, rolls: message.rolls ?? [], itemType: 'item' })?.attack ?? null : null);
const tokenActor = async uuid => (await fromUuid(uuid))?.actor ?? null;
const syncActor = uuid => globalThis.fromUuidSync?.(uuid, { strict: false }) ?? null;
const pvOf = actor => (Number(actor?.system?.attributes?.pv?.value) || 0) + (Number(actor?.system?.attributes?.pv?.temp) || 0);

/** Resultado por alvo de uma mensagem: [{ id, name, defesa, verdict, applied }]. */
export function attackResult(message) {
  const m = typeof message === 'string' ? game.messages.get(message) : message;
  const card = attackCardOf(m);
  return card ? targetRows(card, attackOf(m)) : null;
}

/* ---------- aplicar ---------- */

// Uma gravação por cartão de cada vez (dois cliques juntos leriam o mesmo cartão).
const queues = new Map();
function queued(messageId, fn) {
  const run = (queues.get(messageId) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(messageId, run);
  run.finally(() => { if (queues.get(messageId) === run) queues.delete(messageId); }).catch(() => null);
  return run;
}

async function applyNow({ messageId, targetId, mult = 1, force = false }, user = game.user) {
  if (!game.user?.isGM) throw new Error('Só o mestre aplica o dano.');
  const message = game.messages.get(messageId);
  const card = attackCardOf(message);
  if (!card) throw new Error('Cartão de ataque não encontrado.');
  if (!(user?.isGM || message.author?.id === user?.id)) throw new Error('Só quem atacou (ou o mestre) aplica o dano deste cartão.');
  if (card.save) throw new Error('O dano deste item vai pelo cartão de resistência.');
  const target = card.targets.find(t => t.id === targetId);
  if (!target) throw new Error('Alvo fora do cartão.');
  if (card.applied[targetId] && !force) return card.applied[targetId];
  const m = Number(mult);
  if (!MULTIPLIERS.some(x => x.mult === m)) throw new Error(`Multiplicador inválido: ${mult}.`);
  const rolls = damageRolls(message);
  if (!rolls.length) throw new Error('Este cartão não tem rolagem de dano.');
  const actor = await tokenActor(target.uuid);
  if (!actor) throw new Error(`${target.name} não está mais na cena.`);
  const before = pvOf(actor);
  // Botão clicado num alvo que a chance de falha salvou: o mestre decidiu aplicar mesmo assim.
  const chance = card.chances?.[targetId] ?? null;
  const notes = await applyRolls(actor, rolls, m, { chance: chance?.falhou ? null : chance });
  const lost = before - pvOf(actor);
  const entry = { mult: m, by: user?.name ?? '', lost, notes };
  await message.update({ [`flags.${MODULE_ID}.==${ATTACK_FLAG}`]: withApplied(card, targetId, entry) });
  emit('damageApplied', { message, target, actor, mult: m, lost, user, writer: true });
  return entry;
}

/** Aplica o dano do cartão num alvo (mult: 1, 0.5, 2 ou -1 para cura). Jogador autor pede ao mestre. */
export async function applyToTarget(messageId, targetId, mult = 1, { forcar = false } = {}) {
  const payload = { messageId, targetId, mult: Number(mult), force: !!forcar };
  if (game.user?.isGM) return queued(messageId, () => applyNow(payload, game.user));
  return gmCall('ataques.aplicar', payload);
}

/** Aplica o dano inteiro em todos os alvos acertados (sem ataque: todos) que ainda não receberam; cura cura. */
export async function applyHits(messageId) {
  const message = game.messages.get(messageId);
  const card = attackCardOf(message);
  if (!card) return 0;
  const mult = isHealing(messageDamageParts(message)) ? -1 : 1;
  let n = 0;
  for (const id of pendingHits(card, attackOf(message))) {
    try { await applyToTarget(messageId, id, mult); n += 1; }
    catch (error) { log(error); ui.notifications.warn(`Ataques: ${error.message}`); }
  }
  return n;
}

/** Quem atacou marca os alvos depois: grava os alvos marcados agora (só se ninguém recebeu dano ainda). */
export async function setTargetsNow(messageOrId) {
  const message = typeof messageOrId === 'string' ? game.messages.get(messageOrId) : messageOrId;
  const card = attackCardOf(message);
  if (!card) throw new Error('Cartão de ataque não encontrado.');
  if (!(game.user.isGM || message.isAuthor)) throw new Error('Só quem atacou (ou o mestre) escolhe os alvos.');
  if (Object.keys(card.applied).length) throw new Error('Este cartão já aplicou dano; marque os alvos antes de aplicar.');
  const speaker = message.speakerActor ?? game.actors?.get(message.speaker?.actor);
  const attack = attackOf(message);
  const rows = currentTargets(speaker, messageItem(speaker, message));
  if (!rows.length) throw new Error('Marque os alvos no mapa (tecla T) e clique de novo.');
  await message.update({ [`flags.${MODULE_ID}.==${ATTACK_FLAG}`]: normalizeAttackCard({ ...card, targets: rows, applied: {}, chances: rollTargetChances(message, rows, attack) }) });
  return rows.length;
}

/**
 * Troca os alvos do cartão pelos tokens dados (área de magia: core da Fase 3, magias-actions.js), com a Defesa de
 * agora. Não mexe num cartão que já aplicou dano. Devolve quantos alvos ficaram.
 */
export async function setTargetsFromTokens(messageOrId, tokens = []) {
  const message = typeof messageOrId === 'string' ? game.messages.get(messageOrId) : messageOrId;
  const card = attackCardOf(message);
  if (!card || Object.keys(card.applied).length) return 0;
  if (!(game.user.isGM || message.isAuthor)) return 0;
  const rows = tokens.map(t => targetRow(t)).filter(Boolean);
  await message.update({ [`flags.${MODULE_ID}.==${ATTACK_FLAG}`]: normalizeAttackCard({ ...card, targets: rows, applied: {}, chances: rollTargetChances(message, rows, attackOf(message)) }) });
  return rows.length;
}

/* ---------- faixa no cartão ---------- */

const canApply = message => !!(game.user?.isGM || message.isAuthor);

function defenseVisible(target) {
  if (game.user?.isGM || target.player) return true;
  if (!hideDefense()) return true;
  return !!syncActor(target.actor)?.isOwner;
}

function rowHtml(message, card, row, { hasDamage, heal, attack }) {
  const showDef = defenseVisible(row);
  const def = attack && showDef && row.defesa !== null ? `<span class="t20tk-atk-def" title="${escapeHtml(row.ajuste ? `Defesa: ${row.ajuste}` : 'Defesa')}">Def ${row.defesa}${row.ajuste ? '*' : ''}</span>` : '';
  const verdict = row.verdict
    ? `<span class="t20tk-test-status" data-state="${verdictState(row.verdict)}" title="${escapeHtml(row.verdict.margin === null || !showDef ? '' : `${row.verdict.margin >= 0 ? '+' : ''}${row.verdict.margin} sobre a Defesa`)}">${escapeHtml(verdictText(row.verdict))}</span>`
    : '';
  let tail = '';
  if (hasDamage && !card.save) {
    if (row.applied) {
      const lost = row.applied.lost;
      const what = lost === null ? multLabel(row.applied.mult) : lost > 0 ? `−${lost} PV` : lost < 0 ? `+${-lost} PV` : 'sem efeito';
      tail = `<span class="t20tk-test-status" data-state="done" title="${escapeHtml(`${multLabel(row.applied.mult)}${row.applied.by ? `, por ${row.applied.by}` : ''}${row.applied.notes?.length ? `. ${row.applied.notes.join('; ')}` : ''}`)}">aplicado: ${escapeHtml(what)}</span>`;
    } else if (canApply(message)) {
      const actor = syncActor(row.actor);
      const est = showDef && actor ? estimateText(estimateFor(message, actor, heal ? -1 : 1, row.chance)) : '';
      const missed = row.verdict?.hit === false;
      const buttons = MULTIPLIERS.filter(x => (heal ? x.mult < 0 : true))
        .map(x => `<button type="button" data-t20tk-atk="apply" data-target="${escapeHtml(row.id)}" data-mult="${x.mult}" title="${escapeHtml(x.title)}"${x.mult === (heal ? -1 : 1) && !missed ? ' data-main' : ''}>${escapeHtml(heal ? 'Curar' : x.label)}</button>`).join('');
      tail = `${est ? `<span class="t20tk-atk-est" title="Estimativa depois das defesas do alvo">${escapeHtml(est)}</span>` : ''}<span class="t20tk-atk-btns">${buttons}</span>`;
    }
  }
  const chance = row.chance ? `<small class="t20tk-atk-chance">${escapeHtml(showDef ? chanceText(row.chance) : row.chance.falhou ? 'errou por chance de falha' : row.chance.fort?.ok ? 'ignorou o dano adicional' : '')}</small>` : '';
  return `<div class="t20tk-atk-row" data-state="${row.verdict ? verdictState(row.verdict) : 'done'}"><span class="t20tk-atk-name">${escapeHtml(row.name)}</span>${def}${verdict}${tail}${chance}</div>`;
}

const mark = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;

/** Moldura do acerto crítico e do 1 natural (Figma, Chat): só com ameaça que acertou (ou sem alvo para conferir) e com o 1. */
function momentHtml(message, attack, rows) {
  if (!attack) return '';
  if (attack.fumble) return `<p class="t20tk-atk-moment" data-moment="fumble">${mark('x')}<b>Erro automático</b><small>1 natural</small><span>Com 1 natural o ataque erra, mesmo que o total passe da Defesa.</span></p>`;
  if (!attack.critical) return '';
  const known = rows.filter(r => r.verdict && r.verdict.hit !== null), hit = known.some(r => r.verdict.critical && !r.verdict.anulado);
  if (known.length && !hit) return '';
  const mult = Math.max(2, Number(message.flags?.tormenta20?.itemData?.criticoX) || 2);
  return `<p class="t20tk-atk-moment" data-moment="crit">${mark('star')}<b>${hit ? 'Acerto crítico' : 'Ameaça de crítico'}</b><small>dano ×${mult}</small><span>${escapeHtml(`${attack.natural ?? '?'} no dado. ${hit ? 'Os' : 'Se o ataque acertar, os'} dados de dano da arma são multiplicados por ${mult}.`)}</span></p>`;
}

export function stripHtml(message, card = attackCardOf(message)) {
  if (!card) return '';
  const attack = attackOf(message);
  const hasDamage = damageRolls(message).length > 0;
  const heal = hasDamage && isHealing(messageDamageParts(message));
  const rows = targetRows(card, attack);
  const head = attack
    ? `Ataque ${attack.total ?? '?'}${attack.natural !== null && attack.natural !== undefined ? ` (d20: ${attack.natural}${attack.critical ? ', ameaça' : ''}${attack.fumble ? ', 1 natural' : ''})` : ''}`
    : heal ? 'Cura por alvo' : 'Dano por alvo';
  if (!rows.length) {
    const btn = canApply(message) ? `<button type="button" class="t20tk-atk-wide" data-t20tk-atk="targets"><i class="fa-solid fa-crosshairs" inert></i> Usar os alvos marcados</button>` : '';
    return `<div class="t20tk-atk"><p class="t20tk-atk-head">${escapeHtml(head)} · nenhum alvo marcado</p>${momentHtml(message, attack, rows)}${btn}</div>`;
  }
  const body = rows.map(r => rowHtml(message, card, r, { hasDamage, heal, attack })).join('');
  const sum = summarizeAttack(card, attack);
  const tally = attack ? `${sum.hits} acerto${sum.hits === 1 ? '' : 's'} · ${sum.misses} erro${sum.misses === 1 ? '' : 's'}${sum.crits ? ` · ${sum.crits} crítico${sum.crits === 1 ? '' : 's'}` : ''}` : '';
  const pending = hasDamage && !card.save && canApply(message) ? pendingHits(card, attack) : [];
  const all = pending.length > 1 || (pending.length === 1 && rows.length > 1)
    ? `<button type="button" class="t20tk-atk-wide" data-t20tk-atk="all"><i class="fa-solid fa-check-double" inert></i> ${escapeHtml(attack ? `Aplicar nos que acertaram (${pending.length})` : `${heal ? 'Curar' : 'Aplicar em'} todos (${pending.length})`)}</button>`
    : '';
  const saveNote = card.save && hasDamage ? '<p class="t20tk-atk-note">O dano vai pelo cartão de resistência.</p>' : '';
  return `<div class="t20tk-atk"><p class="t20tk-atk-head">${escapeHtml(head)}${tally ? ` · ${escapeHtml(tally)}` : ''}</p>${momentHtml(message, attack, rows)}${body}${all}${saveNote}</div>`;
}

function bindButtons(root, message) {
  for (const button of root.querySelectorAll('[data-t20tk-atk]')) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (button.disabled) return;
      button.disabled = true;
      const d = button.dataset;
      try {
        if (d.t20tkAtk === 'apply') await applyToTarget(message.id, d.target, Number(d.mult));
        else if (d.t20tkAtk === 'all') await applyHits(message.id);
        else if (d.t20tkAtk === 'targets') await setTargetsNow(message);
      } catch (error) { log(error); ui.notifications.error(`Ataques: ${error.message}`); }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
}

function decorate(message, html) {
  if (!html?.querySelector || !message?.isContentVisible) return;
  const card = attackCardOf(message);
  if (!card) return;
  const content = html.querySelector('.message-content');
  if (!content || content.querySelector('.t20tk-atk')) return;
  content.insertAdjacentHTML('beforeend', stripHtml(message, card));
  bindButtons(content.querySelector('.t20tk-atk'), message);
  const moment = content.querySelector('.t20tk-atk-moment')?.dataset.moment;
  if (moment) html.classList?.add(`t20tk-has-${moment}`);
}

/** Cartão novo: o autor avisa os ouvintes; o mestre ativo aplica sozinho quando a mesa quer. */
async function onCreate(message) {
  const card = attackCardOf(message);
  if (!card) return;
  const attack = attackOf(message);
  if (message.author?.id === game.user?.id) emit('attackResolved', { message, card, attack, rows: targetRows(card, attack), writer: true });
  if (!isActiveGM() || !autoApply() || card.save || !attack || !damageRolls(message).length) return;
  for (const id of pendingHits(card, attack)) await queued(message.id, () => applyNow({ messageId: message.id, targetId: id, mult: 1 }, message.author ?? game.user)).catch(log);
}

/* ---------- queda a 0 PV ---------- */

const pvBefore = new Map();   // uuid do ator → { pv, at }

function rememberPv(actor, change) {
  if (!actor || foundry.utils.getProperty(change, 'system.attributes.pv.value') === undefined) return;
  pvBefore.set(actor.uuid, { pv: Number(actor.system?.attributes?.pv?.value), soft: nonLethalOf(actor), at: Date.now() });
}

const downedText = { caido: 'caiu: inconsciente e sangrando', morto: 'morreu', desmaiou: 'caiu inconsciente (dano não letal)', recuperou: 'voltou a ter PV', estabilizou: 'estabilizou com a cura', sangrando: 'perdeu mais PV e voltou a sangrar' };
const TONE = { recuperou: 'success', estabilizou: 'success' };

async function onPvChange(actor, _change, options, userId) {
  if (userId !== game.user?.id) return;
  const snap = pvBefore.get(actor?.uuid);
  pvBefore.delete(actor?.uuid);
  if (!snap || options?.[DEATH_OPT] || Date.now() - snap.at > 10000 || !downOn()) return;
  const pv = actor.system?.attributes?.pv ?? {};
  const t = downTransition({ before: snap.pv, after: Number(pv.value), min: pv.min, npc: actor.type !== 'character', npcMode: npcMode(), softBefore: snap.soft, softAfter: nonLethalOf(actor) });
  // Regras opcionais de morte (Heróis de Arton) resolvem a queda do jeito delas.
  if (t?.state !== 'desmaiou' && Number(pv.value) !== snap.pv && await onDown(actor, { before: snap.pv, after: Number(pv.value), dead: t?.state === 'morto' })) return;
  if (!t) return;
  const ref = actor.token ?? actor;
  const had = t.remove.filter(id => actor.statuses?.has?.(id));
  const missing = t.add.filter(id => !actor.statuses?.has?.(id));
  // Só vale para quem caiu (está inconsciente): ficha que só está com 0 PV não muda. Estável ou ainda sangrando
  // (a perda do próprio Sangrando, por exemplo): nada muda, sem cartão.
  if (['estabilizou', 'sangrando'].includes(t.state) && (!actor.statuses?.has?.('inconsciente') || (!had.length && !missing.length))) return;
  for (const id of had) await removeCondition(ref, id, { motivo: t.state }).catch(log);
  for (const id of missing) await applyCondition(ref, id).catch(log);
  emit('downed', { actor, state: t.state, before: snap.pv, after: Number(pv.value), writer: true });
  if (t.state === 'recuperou' && !had.length) return;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
    content: chatCard({ tool: 'mesa', title: `${actor.name} ${downedText[t.state]}`, tone: TONE[t.state] ?? 'error', rows: [['PV', `${snap.pv} → ${pv.value}`]] }),
    flags: { [MODULE_ID]: { downed: t.state } },
    ...(actor.hasPlayerOwner ? {} : { whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id) })
  }).catch(log);
}

/* ---------- instalar ---------- */

let installed = false;
/** Liga a fase de ataques (no `setup`, depois de core/events.js e das condições). */
export function installAtaques() {
  if (installed) return;
  installed = true;
  Hooks.on('preCreateChatMessage', (...args) => { try { stampAttack(...args); } catch (error) { log(error); } });
  Hooks.on('createChatMessage', message => { onCreate(message).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  Hooks.on('preUpdateActor', (actor, change) => { try { rememberPv(actor, change); } catch (error) { log(error); } });
  // Token sem vínculo: a mudança pode chegar só pelo delta (igual ao cartão de Desfazer da Mesa).
  Hooks.on('preUpdateActorDelta', (delta, change) => { try { rememberPv(delta?.parent?.actor, change); } catch (error) { log(error); } });
  Hooks.on('updateActor', (...args) => { onPvChange(...args).catch(log); });
  registerGmAction('ataques.aplicar', (payload, user) => queued(payload?.messageId ?? '', () => applyNow(payload ?? {}, user)));
}

export { ATTACK_EVENTS, MULTIPLIERS };
