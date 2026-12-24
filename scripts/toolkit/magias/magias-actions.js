/**
 * Magias e PM (Fase 3 do roadmap de automações) — ganchos no Foundry.
 *
 * 1. PM antes de lançar: o portão de uso (core/events.js) confere o custo da magia contra os PM e o limite por magia
 *    (o nível; nas ameaças, o ND); a janela de uso do sistema ganha uma linha com o custo somado dos aprimoramentos marcados, que fica
 *    vermelha quando falta PM ou passa do limite. Avisar (pergunta) ou impedir (o mestre ainda pode lançar).
 * 2. Área: o molde do sistema (canvas/ability-template.mjs) passa a levar o item; ao pôr o molde, quem lançou marca os
 *    tokens dentro dele e o Toolkit grava esses alvos no cartão do item, no cartão de ataque e no de resistência.
 * 3. Efeitos nos alvos: item sem resistência com efeitos no cartão ganha a faixa "Efeitos" com Aplicar por alvo (o
 *    botão do sistema aplica nos tokens selecionados, não nos alvos). Com resistência, quem aplica é o cartão de testes.
 * 4. Conjurações ativas: magia com duração ganha um id (`flags.t20-toolkit.conjuracao`) gravado no cartão e em cada
 *    efeito que ela cria (botão do sistema, cartão de testes ou esta faixa). A ficha de quem lançou guarda o registro
 *    (`magiasAtivas`); Encerrar apaga todos os efeitos e moldes daquela conjuração. O Painel de Automações lista.
 * 5. Sustentadas: no início do turno de quem sustenta, um cartão com "Pagar 1 PM" e "Encerrar" por magia (no lugar do
 *    aviso "Sustentar Magia" do sistema); sem pagar até o fim do turno, a magia acaba (opção da mesa). Só uma magia
 *    sustentada por vez: lançar outra encerra a anterior (habilidades sustentadas podem ser várias).
 *
 * 6. Celebrar Ritual: quem tem o poder ganha uma caixa na janela da magia. Limite de PM dobrado, T$ 10 por PM cobrados da
 *    ficha quando o cartão sai e, com a regra opcional da 1ª edição, metade dos PM de volta.
 *
 * Quem grava: quem lança grava o cartão, o registro e os alvos da área; o mestre ativo apaga efeitos de outros, cobra o
 * PM do cartão de sustentar e varre as conjurações vencidas. Regras em magias-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, actorLevel, hasPower } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { coinsOf, totalTC, toTC, pay } from '../core/wallet.js';
import { isActiveGM, registerGmAction, gmCall } from '../core/socket.js';
import { hookName } from '../core/events-rules.js';
import { registerUseGate, clock } from '../core/events.js';
import { defyLimit } from '../combate/morte-actions.js';
import { chatCard } from '../ui/chat.js';
import {
  MAGIAS_EVENTS, castCost, baseCastCost, pmLimit, writtenPmLimit, limitBasis, sustainedToReplace, pmCheck, ritualPlan, ritualCheck, costLine, pointInTemplate, tokenSquares, areaFilter, AREA_MODES,
  tracksDuration, castingRecord, castingExpired, castingDurationText, castingList, normalizeSustain, withSustainState,
  pendingSustain, SUSTAIN_MODES, BOOK
} from './magias-rules.js';

import { askCastChecks, installDificil } from './dificil-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

export const SETTING_PM = 'magiasPM';
export const SETTING_AREA = 'magiasArea';
export const SETTING_SUSTAIN = 'magiasSustentar';
export const SETTING_EFFECTS = 'magiasEfeitos';
export const CAST_FLAG = 'conjuracao';
export const ACTIVE_FLAG = 'magiasAtivas';
export const SUSTAIN_FLAG = 'sustentar';
export const AREA_FLAG = 'area';
export const APPLIED_FLAG = 'efeitosAplicados';
export const RITUAL_FLAG = 'ritual';

const log = error => console.error('[T20 Toolkit] Magias:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const pmMode = () => setting(SETTING_PM, 'avisar');
const areaMode = () => setting(SETTING_AREA, 'todos');
const sustainMode = () => setting(SETTING_SUSTAIN, 'cartao');
const effectsOn = () => setting(SETTING_EFFECTS, true) !== false;
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };
const SAVES_SETTING = 'testesResistencia';

/* ---------- configurações ---------- */

export function registerMagiasSettings() {
  game.settings.register(MODULE_ID, SETTING_PM, {
    name: 'Magias: PM e limite por magia',
    hint: 'Antes de lançar, o Toolkit confere se há PM para o custo (com os aprimoramentos marcados e o modificador de custo da ficha) e se o custo passa do limite de PM por magia (o nível do personagem; nas ameaças, o limite escrito na habilidade Magias ou, sem ele, o ND). A janela de uso mostra a conta.',
    scope: 'world', config: true, type: String, default: 'avisar',
    choices: { avisar: 'Avisar e perguntar', bloquear: 'Impedir (o mestre ainda pode lançar)', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_AREA, {
    name: 'Magias: alvos dentro da área',
    hint: 'Ao pôr o molde de área de uma magia ou item, quem lançou marca sozinho os tokens dentro dele, e o cartão de ataque e o de resistência passam a usar esses alvos.',
    scope: 'world', config: true, type: String, default: 'todos', choices: { ...AREA_MODES }
  });
  game.settings.register(MODULE_ID, SETTING_SUSTAIN, {
    name: 'Magias sustentadas',
    hint: 'No início do turno de quem sustenta uma magia, um cartão com "Pagar 1 PM" e "Encerrar" para cada uma (no lugar do aviso "Sustentar Magia" do sistema). Só uma magia sustentada por vez: lançar outra encerra a anterior.',
    scope: 'world', config: true, type: String, default: 'cartao', choices: { ...SUSTAIN_MODES }
  });
  game.settings.register(MODULE_ID, SETTING_EFFECTS, {
    name: 'Magias: efeitos nos alvos',
    hint: 'O cartão de um item sem teste de resistência e com efeitos ganha "Aplicar em" para cada alvo marcado na hora de usar (o botão do sistema aplica nos tokens selecionados).',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

/* ---------- 1. PM e limite ---------- */

const hasCost = item => Number(item?.system?.ativacao?.custo) > 0;
const isSpell = item => item?.type === 'magia';

/**
 * "limite de PM N" escrito nas habilidades da ameaça (itens `poder`, como a habilidade Magias do Ameaças de Arton).
 * A habilidade chamada Magias vem primeiro. Exportada para testes.
 */
export function npcWrittenLimit(actor) {
  if (actor?.type !== 'npc') return null;
  const powers = [...(actor.items ?? [])].filter(i => i.type === 'poder');
  powers.sort((a, b) => (b.name?.trim().toLowerCase() === 'magias') - (a.name?.trim().toLowerCase() === 'magias'));
  for (const i of powers) {
    const v = writtenPmLimit(i.system?.description?.value ?? '');
    if (v) return v;
  }
  return null;
}

/** Quem desafia a morte (regra opcional, Heróis de Arton p. 297) tem +2 no limite. */
const raised = (limit, actor) => (limit === null ? null : limit + defyLimit(actor));

/** Fatos da ficha para conferir o custo. */
function pmFacts(actor) {
  const pm = actor?.system?.attributes?.pm ?? {};
  const written = npcWrittenLimit(actor);
  return {
    pm: Number(pm.value) || 0, temp: Number(pm.temp) || 0, custoPM: Number(actor?.system?.modificadores?.custoPM) || 0,
    limit: raised(pmLimit({ type: actor?.type, level: actorLevel(actor), nd: actor?.system?.attributes?.nd, written }), actor),
    basis: limitBasis(actor?.type, written)
  };
}

const autoSpend = () => { try { return game.settings.get('tormenta20', 'automaticManaSpend') !== false; } catch { return true; } };

const halfRitual = () => !!getTableRules().ritualHalf;
const canRitual = (actor, item) => isSpell(item) && hasPower(actor, 'Celebrar Ritual');

/** Confere o custo `cost` na ficha. Sem gasto automático do sistema, só o limite vale. Exportada para testes. */
export function checkCost(actor, cost, { spell = true, ritual = false } = {}) {
  const f = pmFacts(actor);
  if (ritual) {
    // Sem o gasto automático do sistema, só o limite e o dinheiro contam.
    return ritualCheck({ cost, pm: autoSpend() ? f.pm : Math.max(f.pm, cost), temp: f.temp, limit: f.limit, basis: f.basis, half: halfRitual(), tibares: totalTC(coinsOf(actor)) / 10 });
  }
  const r = pmCheck({ cost, pm: f.pm, temp: f.temp, limit: spell ? f.limit : null, basis: f.basis });
  if (autoSpend() || !r.short) return r;
  // Sem o gasto automático do sistema, faltar PM não impede: só o limite por magia conta.
  const text = r.over ? `passa do limite de ${r.limit} PM por magia (${f.basis})` : '';
  return { ...r, short: false, ok: !r.over, text };
}

/** Checagem do portão de uso: custo sem aprimoramentos. false cancela. Exportada para testes. */
export async function pmGate(item) {
  const mode = pmMode();
  const actor = item?.actor;
  if (mode === 'off' || !actor || !hasCost(item) || !['magia', 'poder'].includes(item.type)) return true;
  const cost = baseCastCost({ custo: item.system.ativacao.custo, custoPM: pmFacts(actor).custoPM });
  const r = checkCost(actor, cost, { spell: isSpell(item) });
  if (r.ok || (canRitual(actor, item) && checkCost(actor, cost, { ritual: true }).ok)) return true;
  if (mode === 'bloquear' && !game.user.isGM) {
    ui.notifications.warn(`${item.name}: ${r.text}.`);
    return false;
  }
  return toolkitDialog().confirm({
    window: { title: `${item.name}: PM` },
    content: `<p>${escapeHtml(`${actor.name} — ${r.text}.`)}</p><p>Lançar mesmo assim?</p>`,
    rejectClose: false, modal: true
  });
}

/** Custo da janela de uso do sistema com o que está marcado agora. */
export function dialogCost(form, item) {
  const actor = item?.actor;
  const rows = [];
  let half = false;
  for (const input of form.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const id = input.name.split('.')[1];
    const qty = input.type === 'checkbox' ? (input.checked ? 1 : 0) : Number(input.value) || 0;
    if (!qty) continue;
    const cost = form.querySelector(`input[name="aprs.${CSS.escape(id)}.custo"]`)?.value ?? '';
    rows.push({ cost, qty });
    const effect = actor?.effects?.get?.(id) ?? item?.effects?.get?.(id);
    if ((effect?.changes ?? []).some(c => c.key === 'custo' && String(c.value).trim() === '/2')) half = true;
  }
  const ajuste = Number(form.querySelector('input[name="ajustecusto"]')?.value) || 0;
  return castCost({ base: Number(item?.system?.ativacao?.custo) || 0, rows, ajuste, custoPM: pmFacts(actor).custoPM, half });
}

function onAbilityDialog(app, html) {
  const mode = pmMode();
  const item = app?.item;
  const ritualOk = canRitual(item?.actor, item);
  if ((mode === 'off' && !ritualOk) || !item?.actor || !['magia', 'poder'].includes(item.type)) return;
  const el = app.element?.[0] ?? html?.[0] ?? html;
  const form = el?.querySelector?.('form');
  if (!form || form.querySelector('.t20tk-magia-pm')) return;
  const line = document.createElement('p');
  line.className = 't20tk-magia-pm notes';
  (form.querySelector('.total-cost') ?? form.lastElementChild)?.after(line);
  let current = null;
  const ritual = ritualOk ? ritualBox(app, item, line) : null;
  const refresh = () => {
    const c = dialogCost(form, item);
    if (!c.hasCost && !c.truque) { line.hidden = true; current = null; return; }
    current = checkCost(item.actor, c.total, { spell: isSpell(item), ritual: !!ritual?.checked });
    line.hidden = false;
    line.dataset.state = current.ok ? 'ok' : 'warn';
    line.textContent = `${c.truque ? 'Truque: sem custo' : costLine(current)}${current.tibares ? ` · T$ ${current.tibares}` : ''}${c.half ? ' (metade do custo)' : ''}${current.ok ? '' : ` — ${current.text}`}`;
    app.setPosition?.({ height: 'auto' });
  };
  form.addEventListener('change', refresh);
  form.addEventListener('input', refresh);
  el.querySelectorAll('.numCtrl').forEach(b => b.addEventListener('click', () => setTimeout(refresh, 0)));
  refresh();
  if (mode !== 'bloquear' || game.user.isGM) return;
  const stop = ev => {
    if (!current || current.ok) return false;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    ui.notifications.warn(`${item.name}: ${current.text}.`);
    return true;
  };
  el.addEventListener('click', ev => { if (ev.target.closest?.('[data-button="use"],[data-button="brew"]')) stop(ev); }, true);
  const onKey = ev => {
    if (!el.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
    if (ev.key === 'Enter' && !(ev.target instanceof HTMLTextAreaElement)) stop(ev);
  };
  window.addEventListener('keydown', onKey, true);
}

/* ---------- ritual ---------- */

/** Magias marcadas como ritual na janela, até o cartão sair: uuid do item. */
const rituals = new Set();

/** Caixa "Celebrar como ritual" na janela da magia. Fechar sem lançar desmarca. Devolve o input. */
function ritualBox(app, item, line) {
  rituals.delete(item.uuid);
  const label = document.createElement('label');
  label.className = 't20tk-magia-ritual notes';
  label.innerHTML = `<input type="checkbox"> Celebrar como ritual: execução de 1 hora, limite de PM dobrado e T$ 10 por PM${halfRitual() ? '; metade dos PM volta' : ''}`;
  line.before(label);
  const input = label.querySelector('input');
  const el = app.element?.[0] ?? app.element;
  let used = false;
  input.addEventListener('change', () => { if (input.checked) rituals.add(item.uuid); else rituals.delete(item.uuid); });
  el.addEventListener('click', ev => {
    if (ev.target.closest?.('[data-button="use"]')) used = true;
    if (ev.target.closest?.('[data-button="brew"]') && input.checked) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ui.notifications.warn('Magia lançada como ritual não pode ser guardada em item (JdA p. 131).');
    }
  }, true);
  const onKey = ev => { if (ev.key === 'Enter' && !(ev.target instanceof HTMLTextAreaElement)) used = true; };
  window.addEventListener('keydown', onKey, true);
  const hook = Hooks.on('closeAbilityUseDialog', closed => {
    if (closed !== app) return;
    Hooks.off('closeAbilityUseDialog', hook);
    window.removeEventListener('keydown', onKey, true);
    if (!used) rituals.delete(item.uuid);
  });
  return input;
}

/** Cartão da magia marcada na janela: leva a marca de ritual. */
function stampRitual(message, userId) {
  if (userId !== game.user?.id || !rituals.size || !message.flags?.tormenta20?.itemData) return;
  const item = messageItem(speakerActor(message), message);
  if (item && rituals.delete(item.uuid)) message.updateSource({ [`flags.${MODULE_ID}.${RITUAL_FLAG}`]: true });
}

/** Acerta o ritual depois do cartão: cobra os T$, devolve metade dos PM (regra opcional) e explica no chat. */
export async function settleRitual(actor, item, message) {
  const t20 = message.flags?.tormenta20 ?? {};
  const { usedAsTruque } = await import('../mesa/mesa-rules.js');
  const { halfCostRefundFor } = await import('../mesa/mesa-actions.js');
  const custo = Number(t20.itemData?.ativacao?.custo) || 0;
  if (usedAsTruque(item.type, t20.onUseEffects) || !(custo > 0)) return null;
  const spent = Math.max(1, custo) + pmFacts(actor).custoPM;
  const reduced = getTableRules().halfCostFix ? halfCostRefundFor(actor, item, message) : 0;
  const plan = ritualPlan({ cost: spent - reduced, half: halfRitual() });
  const refund = autoSpend() ? Math.max(0, spent - plan.pm) : 0;
  const paid = await pay(actor, toTC(plan.tibares));
  if (refund) {
    const pm = actor.system.attributes.pm;
    await actor.update({ 'system.attributes.pm.value': Math.min(Number(pm.max) || 0, (Number(pm.value) || 0) + refund) });
  }
  const rows = [['Execução', '1 hora (ou o dobro, se for maior)'], ['Custo', `${plan.pm} PM${refund ? ` (${refund} de volta)` : ''}`],
    ['Oferendas', paid ? `T$ ${plan.tibares} pagos` : `faltam T$ ${plan.tibares}: nada foi cobrado`]];
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: `Ritual: ${item.name}`, tone: paid ? 'info' : 'warning', rows }),
    ...(actor.hasPlayerOwner ? {} : { whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id) })
  });
  return { ...plan, refund, paid: !!paid };
}

/* ---------- 2. área ---------- */

/** O molde do sistema passa a levar quem lançou e o item. */
function wrapTemplate() {
  const cls = game.tormenta20?.canvas?.AbilityTemplate;
  if (!cls?.fromItem || cls.fromItem.t20tkArea) return;
  const original = cls.fromItem;
  const wrapped = function (item, ...rest) {
    const object = original.call(this, item, ...rest);
    try {
      object?.document?.updateSource({ [`flags.${MODULE_ID}.${AREA_FLAG}`]: { item: item?.id ?? '', actor: item?.actor?.uuid ?? '', name: item?.name ?? '', at: Date.now() } });
    } catch (error) { log(error); }
    return object;
  };
  wrapped.t20tkArea = true;
  cls.fromItem = wrapped;
}

const gridOf = scene => ({ size: Number(scene?.grid?.size) || 100, distance: Number(scene?.grid?.distance) || 1.5 });

/** Tokens da cena dentro do molde (usa a forma desenhada quando o mapa está na tela). Exportada para testes. */
export function tokensInTemplate(templateDoc) {
  const scene = templateDoc?.parent;
  if (!scene) return [];
  const { size, distance } = gridOf(scene);
  const t = { t: templateDoc.t, x: templateDoc.x, y: templateDoc.y, distance: templateDoc.distance, direction: templateDoc.direction, angle: templateDoc.angle, width: templateDoc.width };
  const shape = canvas?.ready && canvas.scene?.id === scene.id ? templateDoc.object?.shape : null;
  const inside = token => {
    const squares = tokenSquares({ x: token.x, y: token.y, width: token.width, height: token.height }, size);
    if (shape?.contains) return squares.some(([px, py]) => shape.contains(px - t.x, py - t.y));
    return squares.some(([px, py]) => pointInTemplate(t, px, py, size / distance));
  };
  return [...scene.tokens].filter(tk => tk.actor && (game.user.isGM || !tk.hidden) && inside(tk));
}

/** Cartão do item que pôs o molde: o mais recente deste usuário com o mesmo item, nos últimos 10 minutos. */
function messageForTemplate(flag) {
  const now = Date.now();
  return [...game.messages.contents].reverse().find(m => {
    if (m.author?.id !== game.user.id || !m.flags?.tormenta20?.itemData) return false;
    if (now - (Number(m.timestamp) || 0) > 600000) return false;
    const actor = m.speakerActor ?? (m.speaker?.actor ? game.actors?.get(m.speaker.actor) : null);
    if (flag.actor && actor && actor.uuid !== flag.actor && !flag.actor.endsWith(`Actor.${actor.id}`)) return false;
    return messageItem(actor, m)?.id === flag.item || m.flags?.tormenta20?.itemData?.name === flag.name;
  }) ?? null;
}

function markTargets(tokens) {
  if (!canvas?.ready) return;
  const objects = tokens.map(t => t.object).filter(Boolean);
  for (const t of game.user.targets ?? []) t.setTarget(false, { releaseOthers: false, groupSelection: true });
  objects.forEach(o => o.setTarget(true, { releaseOthers: false, groupSelection: true }));
  game.user.broadcastActivity?.({ targets: [...game.user.targets].map(t => t.id) });
}

/**
 * Grava os alvos da área no cartão do item e nos cartões de ataque e de resistência dele (se ninguém aplicou ainda).
 * Exportada para testes e para a API (`magias.alvosDaArea`).
 */
export async function retargetFromArea(message, tokens, templateDoc = null) {
  if (!message) return 0;
  const uuids = tokens.map(t => t.uuid);
  const castId = message.flags?.[MODULE_ID]?.[CAST_FLAG] ?? null;
  await message.update({ [`flags.${MODULE_ID}.targets`]: uuids, [`flags.${MODULE_ID}.areaTemplate`]: templateDoc?.uuid ?? null });
  if (templateDoc?.isOwner) await templateDoc.update({ [`flags.${MODULE_ID}.${AREA_FLAG}.message`]: message.id, [`flags.${MODULE_ID}.${AREA_FLAG}.cast`]: castId }).catch(log);
  try {
    const at = await import('../ataques/ataques-actions.js');
    if (at.attackCardOf(message)) await at.setTargetsFromTokens(message, tokens);
  } catch (error) { log(error); }
  try {
    const ts = await import('../testes/testes-actions.js');
    await ts.retargetSaveFor(message.id, uuids);
  } catch (error) { log(error); }
  if (castId) {
    const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null);
    if (actor?.isOwner && actor.flags?.[MODULE_ID]?.[ACTIVE_FLAG]?.[castId]) {
      await actor.update({ [`flags.${MODULE_ID}.${ACTIVE_FLAG}.${castId}.targets`]: uuids }).catch(log);
    }
  }
  return uuids.length;
}

async function onTemplateCreated(doc, _options, userId) {
  if (userId !== game.user?.id) return;
  const flag = doc.flags?.[MODULE_ID]?.[AREA_FLAG];
  const mode = areaMode();
  if (!flag || mode === 'off') return;
  const message = messageForTemplate(flag);
  const casterTokenId = message?.speaker?.token ?? null;
  const caster = casterTokenId ? doc.parent?.tokens?.get(casterTokenId) : null;
  const inside = tokensInTemplate(doc);
  const chosen = areaFilter(inside.map(t => ({ id: t.id, disposition: t.disposition, doc: t })), caster ? { id: caster.id, disposition: caster.disposition } : null, mode).map(x => x.doc);
  markTargets(chosen);
  if (message) await retargetFromArea(message, chosen, doc);
  emit('areaTargets', { template: doc, message, tokens: chosen, writer: true });
  if (!chosen.length) ui.notifications.info(`${flag.name || 'Área'}: nenhum token dentro do molde.`);
}

/* ---------- 3. efeitos nos alvos ---------- */

const messageEffects = message => (message?.flags?.tormenta20?.effects ?? []).filter(e => (Array.isArray(e) ? e.length : !!e));
const savesHandle = message => !!message?.flags?.tormenta20?.itemData?.resistencia?.txt && setting(SAVES_SETTING, 'auto') !== 'off';
const stampedTargets = message => (Array.isArray(message?.flags?.[MODULE_ID]?.targets) ? message.flags[MODULE_ID].targets : []);

function targetRow(uuid) {
  const doc = globalThis.fromUuidSync?.(uuid, { strict: false }) ?? null;
  const token = doc?.documentName === 'Token' ? doc : doc?.document?.documentName === 'Token' ? doc.document : null;
  return token?.actor ? { id: token.id, uuid: token.uuid, name: token.name } : null;
}

/** Dados dos efeitos do cartão prontos para criar num ator (com o id da conjuração e a origem). */
export function effectDataFrom(message, sourceUuid = null) {
  const castId = message?.flags?.[MODULE_ID]?.[CAST_FLAG] ?? null;
  const out = [];
  for (const entry of messageEffects(message)) {
    for (const e of Array.isArray(entry) ? entry : [entry]) {
      const data = foundry.utils.deepClone(e?.toObject?.() ?? e);
      delete data._id;
      if (data.duration?.seconds) data.duration.startTime = game.time.worldTime;
      data.origin ??= sourceUuid || null;
      if (castId) foundry.utils.setProperty(data, `flags.${MODULE_ID}.${CAST_FLAG}`, castId);
      out.push(data);
    }
  }
  return out;
}

async function applyEffectsNow({ messageId, targetIds = [] }, user) {
  const message = game.messages.get(messageId);
  if (!message) throw new Error('Cartão não encontrado.');
  if (!(user?.isGM || message.author?.id === user?.id)) throw new Error('Só quem usou o item (ou o mestre) aplica estes efeitos.');
  const applied = { ...(message.flags?.[MODULE_ID]?.[APPLIED_FLAG] ?? {}) };
  const rows = stampedTargets(message).map(targetRow).filter(Boolean).filter(r => targetIds.includes(r.id) && !applied[r.id]);
  const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null);
  const source = messageItem(actor, message)?.uuid ?? actor?.uuid ?? null;
  let n = 0;
  for (const r of rows) {
    const target = (await fromUuid(r.uuid))?.actor;
    if (!target) continue;
    const data = effectDataFrom(message, source);
    if (!data.length) break;
    await target.createEmbeddedDocuments('ActiveEffect', data);
    applied[r.id] = user?.name ?? true;
    n += 1;
  }
  if (n) await message.update({ [`flags.${MODULE_ID}.${APPLIED_FLAG}`]: applied });
  return n;
}

/** Aplica os efeitos do cartão nos alvos (sem `targetIds`: todos os que faltam). Jogador autor pede ao mestre. */
export async function applyEffectsToTargets(messageId, targetIds = null) {
  const message = game.messages.get(messageId);
  const ids = targetIds ?? stampedTargets(message).map(targetRow).filter(Boolean).map(r => r.id);
  return gmCall('magias.efeitos', { messageId, targetIds: ids });
}

function effectsStrip(message) {
  const rows = stampedTargets(message).map(targetRow).filter(Boolean);
  const applied = message.flags?.[MODULE_ID]?.[APPLIED_FLAG] ?? {};
  const can = !!(game.user?.isGM || message.isAuthor);
  if (!rows.length) return '';
  const names = messageEffects(message).flatMap(e => (Array.isArray(e) ? e : [e])).map(e => e?.name).filter(Boolean);
  const body = rows.map(r => {
    const done = applied[r.id];
    const tail = done ? '<span class="t20tk-test-status" data-state="done">aplicado</span>'
      : can ? `<span class="t20tk-atk-btns"><button type="button" data-t20tk-fx="one" data-target="${escapeHtml(r.id)}" data-main>Aplicar</button></span>` : '';
    return `<div class="t20tk-atk-row" data-state="done"><span class="t20tk-atk-name">${escapeHtml(r.name)}</span>${tail}</div>`;
  }).join('');
  const pending = rows.filter(r => !applied[r.id]).length;
  const all = can && pending > 1 ? `<button type="button" class="t20tk-atk-wide" data-t20tk-fx="all"><i class="fa-solid fa-check-double" inert></i> Aplicar em todos (${pending})</button>` : '';
  return `<div class="t20tk-atk t20tk-fx"><p class="t20tk-atk-head">Efeitos nos alvos${names.length ? `: ${escapeHtml([...new Set(names)].join(', '))}` : ''}</p>${body}${all}</div>`;
}

/* ---------- 4. conjurações ativas ---------- */

function now() {
  const c = clock();
  return { combate: c.combate, rodada: c.rodada, turno: game.combat?.started ? Number(game.combat.turn) || 0 : 0, cena: c.cena, tempo: Number(game.time?.worldTime) || 0 };
}

const speakerActor = message => message?.speakerActor ?? (message?.speaker?.actor ? game.actors?.get(message.speaker.actor) : null) ?? null;

/** preCreateChatMessage: magia com duração ganha o id da conjuração no cartão e em cada efeito dele. */
function stampCasting(message, _data, _options, userId) {
  if (userId !== game.user?.id) return;
  const t20 = message.flags?.tormenta20 ?? {};
  if (!t20.itemData || message.flags?.[MODULE_ID]?.[CAST_FLAG]) return;
  const actor = speakerActor(message);
  const item = messageItem(actor, message);
  if (item?.type !== 'magia' || !tracksDuration(t20.itemData?.duracao?.units)) return;
  const castId = foundry.utils.randomID();
  const tag = e => {
    const data = foundry.utils.deepClone(e?.toObject?.() ?? e ?? {});
    foundry.utils.setProperty(data, `flags.${MODULE_ID}.${CAST_FLAG}`, castId);
    return data;
  };
  // Mesmo formato do sistema (lista de grupos): o botão de aplicar do chat lê chatEffect[0].
  const effects = (t20.effects ?? []).map(entry => (Array.isArray(entry) ? entry.map(tag) : tag(entry)));
  message.updateSource({ [`flags.${MODULE_ID}.${CAST_FLAG}`]: castId, 'flags.tormenta20.effects': effects });
}

const activeOf = actor => actor?.flags?.[MODULE_ID]?.[ACTIVE_FLAG] ?? {};

/** Conjurações ativas de uma ficha, em ordem de início. */
export const activeCastings = actor => castingList(activeOf(actor));

/** t20Toolkit.roll do autor: magia com duração → registro na ficha de quem lançou. */
async function onRoll(payload) {
  if (!payload?.writer || !payload.kinds?.includes('magia')) return;
  const message = payload.message;
  const castId = message?.flags?.[MODULE_ID]?.[CAST_FLAG];
  const actor = payload.actor;
  if (message?.flags?.[MODULE_ID]?.[RITUAL_FLAG] && actor?.isOwner && payload.item) await settleRitual(actor, payload.item, message).catch(log);
  if (actor?.isOwner && payload.item && isSpell(payload.item)) await askCastChecks(actor, payload.item, message, castId ?? '').catch(log);
  if (!castId || !actor?.isOwner || activeOf(actor)[castId]) return;
  const itemData = message.flags?.tormenta20?.itemData ?? {};
  const rec = castingRecord({
    id: castId, item: { id: payload.item?.id, name: payload.item?.name ?? itemData.name, img: payload.item?.img }, duracao: itemData.duracao,
    now: now(), targets: payload.targets ?? [], message: message.id, cost: Number(itemData.ativacao?.custo) || 0
  });
  if (!rec) return;
  await actor.update({ [`flags.${MODULE_ID}.${ACTIVE_FLAG}.${castId}`]: rec });
  emit('castStart', { actor, casting: rec, message, writer: true });
  if (rec.sustained) await replaceSustained(actor, castId);
}

/** Só uma magia sustentada por vez: começar a sustentar `castId` encerra as outras magias sustentadas da ficha. */
async function replaceSustained(actor, castId) {
  if (sustainMode() === 'off') return [];
  const old = sustainedToReplace(activeOf(actor), castId);
  for (const c of old) await endCasting(actor, c.id, { motivo: 'outra magia sustentada' }).catch(log);
  if (old.length) ui.notifications?.info(`${actor.name}: só uma magia sustentada por vez. Encerrada: ${old.map(c => c.name).join(', ')}.`);
  return old.map(c => c.id);
}

function actorsInPlay() {
  const set = new Set(game.actors ?? []);
  for (const c of game.combat?.combatants ?? []) if (c.actor) set.add(c.actor);
  for (const scene of game.scenes ?? []) for (const t of scene.tokens ?? []) if (!t.actorLink && t.actor) set.add(t.actor);
  return [...set];
}

async function endNow({ uuid, id, motivo = 'encerrada' }, user = game.user) {
  if (!game.user?.isGM) throw new Error('Só o mestre apaga os efeitos da conjuração.');
  const actor = await fromUuid(uuid);
  const caster = actor?.documentName === 'Token' ? actor.actor : actor;
  if (!caster) throw new Error('Ficha de quem lançou não encontrada.');
  if (user && !user.isGM && !caster.testUserPermission?.(user, 'OWNER')) throw new Error(`Você não controla ${caster.name}.`);
  const rec = activeOf(caster)[id] ?? null;
  const removed = [];
  for (const a of actorsInPlay()) {
    const ids = [...(a.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[CAST_FLAG] === id).map(e => e.id);
    if (!ids.length) continue;
    try { await a.deleteEmbeddedDocuments('ActiveEffect', ids); removed.push(a.name); } catch (error) { log(error); }
  }
  for (const scene of game.scenes ?? []) {
    const ids = [...scene.templates].filter(t => t.flags?.[MODULE_ID]?.[AREA_FLAG]?.cast === id).map(t => t.id);
    if (ids.length) await scene.deleteEmbeddedDocuments('MeasuredTemplate', ids).catch(log);
  }
  if (rec) await caster.update({ [`flags.${MODULE_ID}.${ACTIVE_FLAG}.-=${id}`]: null });
  emit('castEnd', { actor: caster, casting: rec, motivo, removidos: removed, writer: true });
  return { casting: rec?.name ?? null, removidos: removed };
}

/** Encerra a conjuração `id` de `actor`: apaga os efeitos e os moldes dela. Jogador dono pede ao mestre. */
export async function endCasting(actor, id, { motivo = 'encerrada' } = {}) {
  if (!actor || !id) throw new Error('T20 Toolkit: informe a ficha e a conjuração.');
  return gmCall('magias.encerrar', { uuid: actor.uuid, id, motivo });
}

/** Mestre ativo: tira da ficha as conjurações que acabaram pela duração (o sistema já apaga os efeitos). */
async function sweepCastings(reason = '') {
  if (!isActiveGM()) return 0;
  const n0 = now();
  let n = 0;
  for (const actor of actorsInPlay()) {
    const list = activeCastings(actor);
    if (!list.length) continue;
    for (const c of list) {
      const sceneOver = reason === 'sceneEnd' && (c.units === 'sust' || c.units === 'scene' || !c.start?.combate && ['round', 'turn'].includes(c.units));
      if (sceneOver && c.units === 'sust') { await endNow({ uuid: actor.uuid, id: c.id, motivo: 'fim da cena' }).catch(log); n += 1; continue; }
      if (sceneOver || castingExpired(c, n0)) {
        await actor.update({ [`flags.${MODULE_ID}.${ACTIVE_FLAG}.-=${c.id}`]: null }).catch(log);
        emit('castEnd', { actor, casting: c, motivo: 'duração', removidos: [], writer: true });
        n += 1;
      }
    }
  }
  return n;
}

/* ---------- 5. sustentadas ---------- */

export const sustainCardOf = message => {
  const raw = message?.flags?.[MODULE_ID]?.[SUSTAIN_FLAG];
  return raw ? normalizeSustain(raw) : null;
};

/** O que `actor` sustenta agora: conjurações sustentadas e efeitos do sistema com a mudança "sustentado". */
export function sustainedOf(actor) {
  const castings = activeCastings(actor).filter(c => c.sustained);
  const tracked = new Set(castings.map(c => c.id));
  const effects = [...(actor?.effects ?? [])].filter(e => !e.disabled && !e.flags?.tormenta20?.onuse
    && (e.changes ?? []).some(c => c.key === 'sustentado') && !tracked.has(e.flags?.[MODULE_ID]?.[CAST_FLAG]));
  return [
    ...castings.map(c => ({ id: c.id, name: c.name, kind: 'casting' })),
    ...effects.map(e => ({ id: e.id, name: e.name, kind: 'effect' }))
  ];
}

const ownersOf = actor => game.users.filter(u => u.isGM || actor.testUserPermission?.(u, 'OWNER')).map(u => u.id);

async function onTurnStart(payload) {
  if (!payload?.writer || sustainMode() === 'off') return;
  const actor = payload.actor;
  if (!actor) return;
  const items = sustainedOf(actor);
  if (!items.length) return;
  const card = normalizeSustain({ actor: actor.uuid, name: actor.name, combat: payload.combat?.id ?? null, round: payload.round, turn: payload.turn, items });
  const pm = actor.system?.attributes?.pm ?? {};
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: payload.combatant?.token ?? null }),
    whisper: ownersOf(actor),
    content: chatCard({ tool: 'grimorio', title: `Sustentar: ${actor.name}`, subtitle: `PM ${Number(pm.value) || 0}/${Number(pm.max) || 0}`, html: '<div class="t20tk-atk t20tk-sust"></div>', note: `${BOOK.sustentada}.${sustainMode() === 'cartao' ? ' Sem pagar até o fim do turno, a magia acaba.' : ''}` }),
    flags: { [MODULE_ID]: { [SUSTAIN_FLAG]: card } }
  });
}

async function sustainNow({ messageId, id, acao }, user) {
  if (!game.user?.isGM) throw new Error('Só o mestre grava o cartão de sustentar.');
  const message = game.messages.get(messageId);
  const card = sustainCardOf(message);
  if (!card) throw new Error('Cartão de sustentar não encontrado.');
  const entry = card.items.find(i => i.id === id);
  if (!entry || entry.state !== 'pending') return entry?.state ?? null;
  const actor = await fromUuid(card.actor);
  const caster = actor?.documentName === 'Token' ? actor.actor : actor;
  if (!caster) throw new Error('Ficha não encontrada.');
  if (!(user?.isGM || caster.testUserPermission?.(user, 'OWNER'))) throw new Error(`Você não controla ${caster.name}.`);
  if (acao === 'pagar') {
    const pm = caster.system?.attributes?.pm ?? {};
    if ((Number(pm.value) || 0) + (Number(pm.temp) || 0) < 1) throw new Error(`${caster.name} não tem PM para sustentar ${entry.name}.`);
    await caster.spendMana(1, 0, false);
    if (entry.kind === 'casting' && activeOf(caster)[id]) await caster.update({ [`flags.${MODULE_ID}.${ACTIVE_FLAG}.${id}.paidRound`]: card.round });
    await message.update({ [`flags.${MODULE_ID}.==${SUSTAIN_FLAG}`]: withSustainState(card, id, 'paid', user?.name ?? '') });
    emit('sustainPaid', { actor: caster, casting: activeOf(caster)[id] ?? entry, message, writer: true });
    return 'paid';
  }
  await endEntry(caster, entry, 'encerrada');
  await message.update({ [`flags.${MODULE_ID}.==${SUSTAIN_FLAG}`]: withSustainState(card, id, 'ended', user?.name ?? '') });
  return 'ended';
}

async function endEntry(caster, entry, motivo) {
  if (entry.kind === 'casting') return endNow({ uuid: caster.uuid, id: entry.id, motivo });
  if (caster.effects.get(entry.id)) await caster.deleteEmbeddedDocuments('ActiveEffect', [entry.id]);
  return null;
}

/** Fim do turno: o que não foi pago acaba (modo "cartao"); o cartão fecha. */
async function onTurnEnd(payload) {
  if (!payload?.writer || sustainMode() === 'off' || !payload.actor) return;
  const uuid = payload.actor.uuid;
  const message = [...game.messages.contents].reverse().find(m => {
    const c = sustainCardOf(m);
    return c && !c.closed && c.actor === uuid && c.combat === (payload.combat?.id ?? null) && c.round === Number(payload.round);
  });
  if (!message) return;
  let card = sustainCardOf(message);
  if (sustainMode() === 'cartao') {
    for (const entry of pendingSustain(card)) {
      await endEntry(payload.actor, entry, 'sem pagar').catch(log);
      card = withSustainState(card, entry.id, 'lapsed');
    }
  }
  await message.update({ [`flags.${MODULE_ID}.==${SUSTAIN_FLAG}`]: { ...card, closed: true } });
}

/** O aviso "Sustentar Magia" do sistema (combat.mjs) dá lugar ao cartão do Toolkit. */
function dropSystemReminder(message) {
  if (sustainMode() === 'off') return true;
  const text = String(message?.content ?? '').trim();
  if (text === 'Sustentar Magia' && !(message.rolls ?? []).length) return false;
  return true;
}

/** Paga ou encerra uma magia do cartão de sustentar. */
export async function sustain(messageId, id, acao = 'pagar') {
  return gmCall('magias.sustentar', { messageId, id, acao });
}

const STATE_TEXT = { paid: 'sustentada (1 PM)', ended: 'encerrada', lapsed: 'acabou: não pagou' };

function sustainHtml(message, card) {
  const actor = globalThis.fromUuidSync?.(card.actor, { strict: false });
  const caster = actor?.documentName === 'Token' ? actor.actor : actor;
  const can = !!(game.user?.isGM || caster?.isOwner);
  return card.items.map(i => {
    const tail = i.state !== 'pending' ? `<span class="t20tk-test-status" data-state="${i.state === 'paid' ? 'pass' : 'fail'}">${escapeHtml(STATE_TEXT[i.state])}</span>`
      : can && !card.closed ? `<span class="t20tk-atk-btns"><button type="button" data-t20tk-sust="pagar" data-id="${escapeHtml(i.id)}" data-main><i class="fa-solid fa-hand-sparkles" inert></i> Pagar 1 PM</button><button type="button" data-t20tk-sust="encerrar" data-id="${escapeHtml(i.id)}">Encerrar</button></span>`
        : '<span class="t20tk-test-status" data-state="pending">falta decidir</span>';
    return `<div class="t20tk-atk-row" data-state="${i.state === 'paid' ? 'hit' : i.state === 'pending' ? 'done' : 'fail'}"><span class="t20tk-atk-name">${escapeHtml(i.name)}</span>${tail}</div>`;
  }).join('');
}

/* ---------- chat ---------- */

function bind(root, message) {
  for (const button of root.querySelectorAll('[data-t20tk-fx],[data-t20tk-sust]')) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (button.disabled) return;
      button.disabled = true;
      const d = button.dataset;
      try {
        if (d.t20tkFx === 'one') await applyEffectsToTargets(message.id, [d.target]);
        else if (d.t20tkFx === 'all') await applyEffectsToTargets(message.id);
        else if (d.t20tkSust) await sustain(message.id, d.id, d.t20tkSust);
      } catch (error) { log(error); ui.notifications.error(`Magias: ${error.message}`); }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
}

function decorate(message, html) {
  if (!html?.querySelector || !message?.isContentVisible) return;
  const content = html.querySelector('.message-content');
  if (!content) return;
  const sust = sustainCardOf(message);
  if (sust) {
    const box = content.querySelector('.t20tk-sust');
    if (box && !box.childElementCount) { box.innerHTML = sustainHtml(message, sust); bind(box, message); }
    return;
  }
  if (!effectsOn() || content.querySelector('.t20tk-fx') || !message.flags?.tormenta20?.itemData) return;
  if (!messageEffects(message).length || savesHandle(message)) return;
  const strip = effectsStrip(message);
  if (!strip) return;
  content.insertAdjacentHTML('beforeend', strip);
  bind(content.querySelector('.t20tk-fx'), message);
}

/* ---------- instalar ---------- */

let installed = false;
/** Liga a fase de magias (no `setup`, depois de core/events.js, testes, condições e ataques). */
export function installMagias() {
  if (installed) return;
  installed = true;
  registerUseGate('magias', pmGate);
  installDificil();
  try { wrapTemplate(); } catch (error) { log(error); }
  Hooks.once('ready', () => { try { wrapTemplate(); } catch (error) { log(error); } });
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onAbilityDialog(app, html); } catch (error) { log(error); } });
  Hooks.on('preCreateChatMessage', (...args) => {
    if (!dropSystemReminder(args[0])) return false;
    try { stampRitual(args[0], args[3]); stampCasting(...args); } catch (error) { log(error); }
    return true;
  });
  Hooks.on('createMeasuredTemplate', (...args) => { onTemplateCreated(...args).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  Hooks.on(hookName('roll'), payload => { onRoll(payload).catch(log); });
  Hooks.on(hookName('turnStart'), payload => { onTurnStart(payload).catch(log); });
  Hooks.on(hookName('turnEnd'), payload => { onTurnEnd(payload).catch(log); });
  for (const ev of ['roundStart', 'sceneEnd', 'dayPass', 'combatEnd']) {
    Hooks.on(hookName(ev), payload => { if (payload?.writer) sweepCastings(ev).catch(log); });
  }
  Hooks.on('updateWorldTime', () => { if (isActiveGM()) sweepCastings('tempo').catch(log); });
  registerGmAction('magias.encerrar', (payload, user) => endNow(payload ?? {}, user));
  registerGmAction('magias.sustentar', (payload, user) => sustainNow(payload ?? {}, user));
  registerGmAction('magias.efeitos', (payload, user) => applyEffectsNow(payload ?? {}, user));
}

export { MAGIAS_EVENTS, castingDurationText, sweepCastings };
