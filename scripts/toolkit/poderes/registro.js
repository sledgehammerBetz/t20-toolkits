/**
 * Poderes: usos limitados e registro declarativo (Fase 3 do roadmap de automações) — ganchos no Foundry.
 *
 * Usos: poder com "uma vez por rodada/cena/dia" no texto (ou `flags.t20-toolkit.limite` no item) ganha contador.
 * O portão de uso (core/events.js) avisa ou impede quando esgotou; o uso conta quando o cartão do poder chega ao
 * chat; o cartão mostra "1/1 nesta cena"; o Painel de Automações mostra e corrige. Zera sozinho quando muda a
 * rodada, a cena ou o dia (contadores de core/events.js).
 *
 * Registro: gatilho + condição + efeito (regras em registro-rules.js). Gatilhos lidos do barramento:
 * critico/acerto/erro (t20Toolkit.roll do autor, Defesa gravada pelo cartão de ataque), abate (inimigo a 0 PV no seu
 * turno, detectado em poderes-actions.js), danoSofrido (PV caíram, no cliente que mudou), queda (t20Toolkit.downed),
 * inicioTurno (t20Toolkit.turnStart, mestre ativo), usou (t20Toolkit.roll do próprio poder). Entradas de janela marcam
 * sozinhas um efeito de uso na janela do sistema; as decisões prontas (Marca da Presa, Ataque Furtivo, Sangue dos
 * Inimigos, Estudar o Adversário, Sanguinário, Sequência de Golpes, Tiro de Abate, Inimigo de, Espreitar) também são
 * entradas daqui, com a regra em poderes-rules.js `decide`. Um só ouvinte da janela para todas.
 * Reações (Rolamento Defensivo, Bloqueio Divino...): entradas `reacao`, perguntadas ao dono por reacoes.js.
 * Sede Sanguinária e a janela do Primeiro Sangue saíram do código próprio e vivem aqui.
 * O mestre grava entradas novas para a mesa toda com `game.t20Toolkit.poderes.registrar(def, { salvar: true })`.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { hookName, periodKey } from '../core/events-rules.js';
import { registerUseGate, usesUsed, spendActorUse, clock } from '../core/events.js';
import {
  itemLimit, useText, useKey, PER_TEXT, normalizeEntry, BUILTIN, firing, windowEntries, windowEntryFor, conditionsHold,
  recovery, resultLine, REGISTRY_EVENTS, TRIGGERS, CONDITIONS, EFFECT_TYPES, REACTION_TRIGGERS, DECISIONS
} from './registro-rules.js';
import { kindOf } from './poderes-rules.js';
import { registerReacoesSettings, installReacoes } from './reacoes.js';
import { toolkitDialog } from '../ui/dialog.js';
import { firstAttack, hurtThisRound, installAlvos } from './alvos.js';

export const SETTING_USES = 'poderesUsos';
export const SETTING_REGISTRY = 'poderesRegistro';
export const LIMIT_FLAG = 'limite';
const USES_FLAG = 'usos';
const MESSAGE_FLAG = 'usoPoder';

const log = error => console.error('[T20 Toolkit] Registro de poderes:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const usesMode = () => setting(SETTING_USES, 'avisar');
const automationOn = () => setting('powerAutomation', true) !== false;
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };

export function registerRegistroSettings() {
  game.settings.register(MODULE_ID, SETTING_USES, {
    name: 'Poderes: usos por rodada, cena ou dia',
    hint: 'Poderes com "uma vez por rodada", "duas vezes por cena" ou "por dia" no texto ganham contador. Ao esgotar, o Toolkit avisa ou impede o uso; o contador zera sozinho quando muda o período.',
    scope: 'world', config: true, type: String, default: 'avisar',
    choices: { avisar: 'Avisar e perguntar', bloquear: 'Impedir (o mestre ainda pode usar)', contar: 'Só contar (sem avisar)', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_REGISTRY, { scope: 'world', config: false, type: Array, default: [] });
  registerReacoesSettings();
}

/* ---------- usos limitados ---------- */

const description = item => item?.system?.description?.value ?? item?.system?.descricao?.value ?? item?.system?.description ?? '';

/** Limite de usos do item ({ max, per, source }) ou null. */
export function limitOf(item) {
  if (!item || !['poder', 'equipamento', 'consumivel', 'magia', 'arma'].includes(item.type)) return null;
  const flag = item.flags?.[MODULE_ID]?.[LIMIT_FLAG];
  if (item.type !== 'poder' && !flag) return null;
  return itemLimit({ flag, description: description(item) });
}

/** Estado do contador: { max, per, used, left, text } ou null. */
export function useState(actor, item) {
  const lim = limitOf(item);
  if (!lim || !actor) return null;
  const used = usesUsed(actor, useKey(item.id), lim.per);
  return { ...lim, used, left: Math.max(0, lim.max - used), text: useText(used, lim.max, lim.per) };
}

/** Poderes limitados da ficha com o contador. */
export function limitedPowers(actor) {
  return [...(actor?.items ?? [])].map(i => ({ item: i, state: useState(actor, i) })).filter(x => x.state);
}

/** Troca o limite do item ({ max, per }; null volta a ler o texto; false desliga). */
export async function setLimit(item, limit) {
  if (!item?.isOwner) throw new Error('T20 Toolkit: você não controla esse item.');
  if (limit === null || limit === undefined) return item.update({ [`flags.${MODULE_ID}.-=${LIMIT_FLAG}`]: null });
  if (limit === false) return item.setFlag(MODULE_ID, LIMIT_FLAG, false);
  if (!PER_TEXT[limit.per] || !(Number(limit.max) > 0)) throw new Error("T20 Toolkit: limite { max: 1, per: 'rodada' | 'cena' | 'dia' }.");
  return item.setFlag(MODULE_ID, LIMIT_FLAG, { max: Math.floor(Number(limit.max)), per: limit.per });
}

/** Corrige o contador: `used` usos gastos no período atual (0 libera). */
export async function setUsed(actor, item, used) {
  const lim = limitOf(item);
  if (!lim) throw new Error(`T20 Toolkit: ${item?.name ?? 'o item'} não tem limite de usos.`);
  if (!actor?.isOwner) throw new Error(`T20 Toolkit: você não controla ${actor?.name ?? 'essa ficha'}.`);
  const n = Math.max(0, Math.floor(Number(used) || 0));
  const key = useKey(item.id);
  if (!n) return actor.update({ [`flags.${MODULE_ID}.${USES_FLAG}.-=${key}`]: null });
  return actor.update({ [`flags.${MODULE_ID}.${USES_FLAG}.${key}`]: { p: periodKey(lim.per, clock()), n } });
}

/** Portão de uso: esgotado → avisa ou impede. Exportada para testes. */
export async function usesGate(item) {
  const mode = usesMode();
  if (mode === 'off' || mode === 'contar') return true;
  const s = useState(item?.actor, item);
  if (!s || s.left > 0) return true;
  const why = `${item.name}: ${s.text} (${s.max} por ${PER_TEXT[s.per]}).`;
  if (mode === 'bloquear' && !game.user.isGM) { ui.notifications.warn(why); return false; }
  return toolkitDialog().confirm({
    window: { title: `${item.name}: usos` }, content: `<p>${escapeHtml(why)}</p><p>Usar mesmo assim?</p>`, rejectClose: false, modal: true
  });
}

/** Cartão do item chegou (autor): conta o uso e anota no cartão. */
async function countUse(payload) {
  if (usesMode() === 'off') return;
  const { actor, item, message } = payload;
  const lim = limitOf(item);
  if (!lim || !actor?.isOwner || message?.flags?.[MODULE_ID]?.[MESSAGE_FLAG]) return;
  const r = await spendActorUse(actor, useKey(item.id), { per: lim.per, max: lim.max });
  const used = r.ok ? r.used : usesUsed(actor, useKey(item.id), lim.per);
  await message.update({ [`flags.${MODULE_ID}.${MESSAGE_FLAG}`]: { used, max: lim.max, per: lim.per, over: !r.ok } }).catch(log);
}

function decorateUse(message, html) {
  const u = message?.flags?.[MODULE_ID]?.[MESSAGE_FLAG];
  if (!u || !html?.querySelector) return;
  const content = html.querySelector('.message-content');
  if (!content || content.querySelector('.t20tk-uso')) return;
  const text = u.over ? `acima do limite: ${u.max} por ${PER_TEXT[u.per]}` : `usos: ${useText(u.used, u.max, u.per)}`;
  content.insertAdjacentHTML('beforeend', `<p class="t20tk-uso t20tk-atk-note" data-state="${u.over || u.used >= u.max ? 'warn' : 'ok'}"><i class="fa-solid fa-hourglass-half" inert></i> ${escapeHtml(text)}</p>`);
}

/* ---------- registro ---------- */

let custom = new Map();     // entradas registradas por macro/módulo neste cliente
const saved = () => {
  const out = [];
  for (const raw of setting(SETTING_REGISTRY, []) ?? []) { try { out.push(normalizeEntry(raw)); } catch (error) { console.warn('[T20 Toolkit] Registro de poderes: entrada salva inválida.', error.message); } }
  return out;
};

/**
 * Todas as entradas: as do Toolkit, as salvas no mundo e as registradas neste cliente (a mesma id: vale a última).
 * `ativo: false` desliga a entrada daquela id; `{ desligadas: true }` lista também as desligadas.
 */
export function registryEntries({ desligadas = false } = {}) {
  const map = new Map(BUILTIN.map(e => [e.id, e]));
  for (const e of saved()) map.set(e.id, e);
  for (const e of custom.values()) map.set(e.id, e);
  const all = [...map.values()];
  return desligadas ? all : all.filter(e => e.ativo !== false);
}

/**
 * Registra uma entrada (ver registro-rules.js). `salvar: true` (mestre) grava no mundo para todos os clientes;
 * sem isso, vale só neste cliente até recarregar (macro de mundo ou outro módulo no `ready`).
 */
export async function registerEntry(def, { salvar = false } = {}) {
  const e = normalizeEntry(def);
  if (salvar) {
    if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre salva entradas no mundo.');
    const list = (setting(SETTING_REGISTRY, []) ?? []).filter(x => x?.id !== e.id);
    list.push(JSON.parse(JSON.stringify(def)));
    await game.settings.set(MODULE_ID, SETTING_REGISTRY, list);
  } else custom.set(e.id, e);
  return e;
}

/** Tira uma entrada (deste cliente e, para o mestre, do mundo). */
export async function unregisterEntry(id) {
  custom.delete(id);
  if (game.user?.isGM) {
    const list = setting(SETTING_REGISTRY, []) ?? [];
    if (list.some(x => x?.id === id)) await game.settings.set(MODULE_ID, SETTING_REGISTRY, list.filter(x => x?.id !== id));
  }
}

const powerNames = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => i.name);

/** Contexto das condições. */
async function contextOf(actor, target = null) {
  const { inFury } = await import('./poderes-actions.js');
  const a = actor?.system?.attributes ?? {};
  const c = game.combat?.started ? game.combat : null;
  return { inFury: inFury(actor), round: c ? Number(c.round) || 0 : 0, pv: a.pv?.value, pvMax: a.pv?.max, pm: a.pm?.value, pmMax: a.pm?.max,
    torcida: [...(actor?.effects ?? [])].some(e => !e.disabled && !e.flags?.tormenta20?.onuse && e.name.toLowerCase().startsWith('torcida')),
    primeiroAtaque: firstAttack(actor, target), alvoFerido: hurtThisRound(target) };
}

async function apply(entry, actor, { target = null } = {}) {
  const e = entry.efeito;
  if (e.tipo === 'recuperar') {
    const a = actor.system?.attributes ?? {};
    const next = recovery({ pv: a.pv?.value, pvMax: a.pv?.max, pm: a.pm?.value, pmMax: a.pm?.max }, e);
    const gained = { pv: next.pv - (Number(a.pv?.value) || 0), pm: next.pm - (Number(a.pm?.value) || 0) };
    if (gained.pv || gained.pm) await actor.update({ 'system.attributes.pv.value': next.pv, 'system.attributes.pm.value': next.pm });
    return { gained };
  }
  if (e.tipo === 'condicao') {
    const who = e.em === 'alvo' ? target : actor;
    if (!who) return { applied: false, reason: 'sem alvo' };
    const { applyCondition } = await import('../condicoes/condicoes-actions.js');
    const r = await applyCondition(who, e.id, { duracao: e.duracao ?? null, origem: actor.uuid });
    return { applied: !!r?.applied, who: who.name ?? who.actor?.name, reason: r?.immune ? 'imune' : r?.already ? 'já tinha' : '' };
  }
  return {};
}

/**
 * Dispara o gatilho para `actor`: aplica as entradas que valem e posta uma linha por entrada.
 * Quem chama precisa poder gravar na ficha (dono ou mestre). Exportada para a API e para poderes-actions.js.
 */
export async function fireTrigger(trigger, actor, { target = null, usedPower = '', post = true } = {}) {
  if (!actor?.isOwner || !automationOn() || !TRIGGERS[trigger]) return [];
  const ctx = await contextOf(actor, target);
  const list = firing(registryEntries(), { trigger, powers: powerNames(actor), ctx, usedPower });
  const lines = [];
  for (const entry of list) {
    try {
      if (entry.limite) {
        const r = await spendActorUse(actor, `reg-${entry.id}`, entry.limite);
        if (!r.ok) continue;
      }
      const result = await apply(entry, actor, { target });
      lines.push(resultLine(entry, result));
      emit('powerTriggered', { actor, entry, trigger, result, writer: true });
    } catch (error) { log(error); }
  }
  if (post && lines.length) {
    const html = `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Poderes', html }), flags: { [MODULE_ID]: { registro: trigger } } }).catch(log);
  }
  return lines;
}

/* ---------- fontes dos gatilhos ---------- */

/** Ataque do autor: crítico, acerto ou erro (Defesa gravada pelo cartão de ataque). */
async function onRoll(payload) {
  if (!payload?.writer || !payload.actor?.isOwner) return;
  const { actor, item, message } = payload;
  if (item?.type === 'poder') await fireTrigger('usou', actor, { usedPower: item.name });
  const attack = payload.attack;
  if (!attack) return;
  const targets = message?.flags?.[MODULE_ID]?.ataque?.targets ?? [];
  const known = targets.filter(t => Number.isFinite(Number(t.defesa)) && t.defesa !== null);
  const hit = known.length ? known.some(t => Number(attack.total) >= Number(t.defesa)) : null;
  const target = known.length === 1 ? globalThis.fromUuidSync?.(known[0].uuid, { strict: false }) ?? null : null;
  if (attack.critical && hit !== false) await fireTrigger('critico', actor, { target });
  if (hit === true) await fireTrigger('acerto', actor, { target });
  if (hit === false) await fireTrigger('erro', actor, { target });
}

/** PV caíram por este cliente (o cliente que mudou a ficha). */
function onUpdateActor(actor, change, options, userId) {
  if (userId !== game.user?.id || !options?.t20tkLoss) return;
  fireTrigger('danoSofrido', actor).catch(log);
}

/* ---------- janela de uso ---------- */

/**
 * Um ouvinte para a janela de uso do sistema: para cada efeito de uso, a entrada do registro que cuida dele.
 * Decisão pronta (poderes-actions.js `windowDecision`): marca, desmarca, bloqueia ou põe o valor do acúmulo.
 * Entrada de efeito (Primeiro Sangue e as do mestre): marca quando as condições valem, senão bloqueia com a nota.
 */
async function onAbilityDialog(app, html) {
  if (!automationOn()) return;
  const item = app?.item;
  const actor = item?.actor;
  if (!actor) return;
  const entries = windowEntries(registryEntries(), powerNames(actor));
  if (!entries.length) return;
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  const P = await import('./poderes-actions.js');
  let ctx = null, shared = null;
  const notes = [];
  const rows = {};
  for (const input of root.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const id = input.name.split('.')[1];
    const effect = actor.effects?.get?.(id) ?? item.effects?.get?.(id);
    if (!effect) continue;
    const kind = kindOf(effect, MODULE_ID);
    const entry = windowEntryFor(entries, { kind, effectName: effect.name, itemType: item.type });
    if (!entry) continue;
    if (entry.janela.decisao) {
      shared ??= P.windowShared(actor, item);
      const d = await P.windowDecision(entry.janela.decisao, { actor, item, effect, ...shared });
      const note = P.applyDecision(input, d);
      if (note) notes.push(note);
      rows[entry.janela.decisao] = { input, effect };
      continue;
    }
    if (input.type !== 'checkbox') continue;
    ctx ??= await contextOf(actor);
    const held = conditionsHold(entry, ctx);
    input.checked = held.ok;
    if (!held.ok) {
      input.disabled = true;
      const note = entry.janela.nota || `${entry.poderes[0]}: ${held.falta.join(', ')}.`;
      input.closest('li')?.setAttribute('title', note);
      notes.push(note);
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (rows.abate) P.wireAbate(rows.abate.input, rows.abate.effect, rows.marca?.input, rows.marca?.effect);
  if (notes.length) root.querySelector('form')?.insertAdjacentHTML('afterbegin', `<p class="notes t20tk-poderes-notes">${notes.map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- instalar ---------- */

let installed = false;
export function installRegistro() {
  if (installed) return;
  installed = true;
  registerUseGate('usos', usesGate);
  Hooks.on(hookName('roll'), payload => {
    if (!payload?.writer || !payload.item) return;
    countUse(payload).catch(log);
    onRoll(payload).catch(log);
  });
  Hooks.on(hookName('turnStart'), payload => { if (payload?.writer && payload.actor) fireTrigger('inicioTurno', payload.actor).catch(log); });
  Hooks.on(hookName('downed'), payload => { if (payload?.writer && ['caido', 'morto'].includes(payload.state)) fireTrigger('queda', payload.actor).catch(log); });
  Hooks.on('updateActor', onUpdateActor);
  Hooks.on('renderAbilityUseDialog', (app, html) => { onAbilityDialog(app, html).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorateUse(message, html); } catch (error) { log(error); } });
  installReacoes();
  installAlvos();
}

export { REGISTRY_EVENTS, TRIGGERS, CONDITIONS, EFFECT_TYPES, REACTION_TRIGGERS, DECISIONS, messageItem };
