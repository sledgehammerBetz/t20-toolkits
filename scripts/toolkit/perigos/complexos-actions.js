/**
 * Perigos complexos na mesa (regras em complexos-rules.js): cartão no chat com a rodada, o que cada um já fez e um
 * botão por participante. O jogador escolhe a ação e rola pela janela do sistema; o mestre fecha a rodada, e o
 * Toolkit conta os sucessos e aplica o dano e as condições. A Jornada pelos ermos fica em estendido-actions.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { naturalOf } from '../core/system-roll.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { chatCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { runModifier } from './perseguicao-rules.js';
import { speedOf } from './perigos-actions.js';
import { COMPLEX, NOTICE, startComplex, choices, actionsOf, addPick, resolveRound } from './complexos-rules.js';

export const COMPLEX_FLAG = 'complexo';
const PATH = `flags.${MODULE_ID}.==${COMPLEX_FLAG}`;
const log = error => console.error('[T20 Toolkit] Perigo complexo:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz perigos complexos.'); };
const actorOf = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
const d6 = async () => (await new Roll('1d6').evaluate()).total;
/** CD das ondas: 20 + 1d6 por rodada. */
const nextWave = async def => (def.waves ? 20 + await d6() : 0);

export const complexOf = message => message?.flags?.[MODULE_ID]?.[COMPLEX_FLAG] ?? null;

/* ---------- começar ---------- */

async function participants(uuids) {
  const out = [];
  for (const uuid of new Set(uuids)) { const actor = await actorOf(uuid); if (actor) out.push({ uuid, name: actor.name }); }
  if (!out.length) throw new Error('Marque pelo menos um personagem.');
  return out;
}

/** Começa `id` (avalanche, sala, tempestade). `extra`: quem percebeu antes. Devolve a mensagem. */
export async function startComplexHazard(uuids = [], id, { extra = [] } = {}) {
  requireGM();
  const def = COMPLEX[id];
  if (!def) throw new Error(`Perigo complexo desconhecido: ${id}. Use: ${Object.keys(COMPLEX).join(', ')}.`);
  const state = startComplex(id, await participants(uuids), { d6: await d6(), wave: await nextWave(def), extra });
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: `${def.label} (ND ${def.nd})`, html: '<div data-t20tk-complexo></div>' }),
    flags: { [MODULE_ID]: { [COMPLEX_FLAG]: state } }
  });
}

/** Janela: qual perigo e quem percebeu antes. Devolve a mensagem, ou null se cancelou. */
export async function setupComplex(uuids = []) {
  requireGM();
  const who = await participants(uuids);
  const data = await toolkitDialog().prompt({
    window: { title: 'Perigo complexo' },
    content: `<div class="form-group"><label>Perigo</label><select name="id">${Object.entries(COMPLEX).map(([k, d]) => `<option value="${k}">${d.label} (ND ${d.nd})</option>`).join('')}</select></div>
      <p class="hint">Avalanche e tempestade: Sobrevivência CD 20 para perceber antes. Marque quem passou; ganha uma ação a mais na primeira rodada.</p>
      ${who.map((w, i) => `<div class="form-group"><label>${escapeHtml(w.name)}</label><input type="checkbox" name="x${i}"></div>`).join('')}`,
    ok: { label: 'Começar', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  if (!data) return null;
  const extra = COMPLEX[data.id]?.notice ? who.filter((_, i) => data[`x${i}`]).map(w => w.uuid) : [];
  return startComplexHazard(uuids, data.id, { extra });
}

/* ---------- agir ---------- */

const strength = actor => Number(actor.system?.atributos?.for?.value) || 0;

/** Opções da janela: uma por ação e perícia, a melhor primeiro. */
function optionsFor(actor, state, part) {
  const skills = sheetSkills(actor).sort((a, b) => b.value - a.value);
  return choices(state, part).map(a => {
    const tests = a.tests.includes('*') ? skills.map(s => s.key) : a.tests;
    const list = tests.map(key => (key === 'for' ? { key, label: 'Força', value: strength(actor) } : skills.find(s => s.key === key))).filter(Boolean);
    return { action: a, tests: list };
  });
}

async function pickAction(actor, state, part) {
  const groups = optionsFor(actor, state, part);
  const option = (a, s) => `<option value="${a.id}|${escapeHtml(s?.key ?? '')}">${escapeHtml(s ? `${a.label}: ${s.label} ${s.value >= 0 ? '+' : ''}${s.value}` : a.label)}</option>`;
  const others = state.parts.filter(p => p.uuid !== part.uuid && Math.abs(p.wins - part.wins) <= 1);
  const carries = groups.some(g => g.action.target);
  return toolkitDialog().prompt({
    window: { title: `${COMPLEX[state.id].label}: ${actor.name}` },
    content: `<div class="form-group"><label>Ação</label><select name="pick">${groups.map(({ action: a, tests }) => `<optgroup label="${a.label}${a.cd ? ` (CD ${a.cd})` : ''}">${a.tests.length ? tests.map(s => option(a, s)).join('') : option(a, null)}</optgroup>`).join('')}</select></div>
      ${carries ? `<div class="form-group"><label>Quem carregar</label><select name="target">${others.map(p => `<option value="${escapeHtml(p.uuid)}">${escapeHtml(p.name)}</option>`).join('')}</select><p class="hint">Só para Carregar outro: alguém com no máximo um sucesso de diferença.</p></div>` : ''}`,
    ok: { label: 'Rolar', callback: (_e, button) => { const f = button.form.elements; const [action, key] = f.pick.value.split('|'); return { action, key, target: f.target?.value ?? '' }; } }, rejectClose: false
  });
}

async function rollTest(actor, key, title, bonus = 0) {
  const roll = key === 'for' ? await new Roll(`1d20 ${signed(strength(actor))}`).evaluate() : await actor.rollPericia(key, { message: false, event: { shiftKey: false } });
  if (!roll) return null;
  const label = key === 'for' ? 'Força' : sheetSkills(actor).find(s => s.key === key)?.label ?? key;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'mestre', title, result: bonus ? `${label}, ${bonus > 0 ? '+' : '−'}${Math.abs(bonus)} pelo deslocamento` : label }) });
  return { total: roll.total + bonus, natural: naturalOf(roll) };
}

/** O dono do personagem escolhe a ação e rola. `pick`: { action, key, target } pula a janela. */
export async function actComplex(message, uuid, pick = null) {
  const state = complexOf(message);
  const part = state?.parts.find(p => p.uuid === uuid);
  if (!part || state.ended) return null;
  const actor = await actorOf(uuid);
  if (!actor?.isOwner) throw new Error('Você não controla esse personagem.');
  const chosen = pick ?? await pickAction(actor, state, part);
  if (!chosen) return null;
  const def = COMPLEX[state.id], action = def.actions.find(a => a.id === chosen.action);
  // Antes de rolar: outro jogador pode ter ocupado a vaga da ação.
  addPick(complexOf(message), { uuid, action: chosen.action });
  let save = null;
  if (def.waves && !part.sea && !state.pending.some(r => r.uuid === uuid && r.save)) {
    save = await rollTest(actor, 'refl', `${def.label}: onda, CD ${chosen.action === 'esconder' ? 20 : state.wave}`);
    if (!save) return null;
  }
  let test = { total: 0, natural: null };
  if (action.tests.length) {
    test = await rollTest(actor, chosen.key || action.tests[0], `${def.label}: ${action.label.toLowerCase()}`, action.run && chosen.key === 'atle' ? runModifier(speedOf(actor)) : 0);
    if (!test) return null;
  }
  return gmCall('mestre.complexo', { messageId: message.id, uuid, action: action.id, target: chosen.target || null, ...test, save });
}

// Uma gravação por cartão de cada vez: dois jogadores juntos leriam o mesmo estado e um apagaria o outro.
const queues = new Map();
function enqueue(id, fn) {
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(id, run);
  run.finally(() => { if (queues.get(id) === run) queues.delete(id); }).catch(() => null);
  return run;
}
const cleanRoll = r => (r && Number.isFinite(Number(r.total)) ? { total: Number(r.total), natural: r.natural === null || r.natural === undefined ? null : Number(r.natural) } : null);

function writePick({ messageId, uuid, action, target, total, natural, save }, user) {
  return enqueue(messageId, async () => {
    const message = game.messages.get(messageId);
    const state = complexOf(message);
    if (!state) throw new Error('Perigo complexo não encontrado.');
    const actor = await actorOf(uuid);
    if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Você não controla esse personagem.');
    const test = cleanRoll({ total, natural });
    if (!test) throw new Error('Resultado inválido.');
    await message.update({ [PATH]: addPick(state, { uuid, action, target: target ?? null, ...test, save: cleanRoll(save) }) });
    return true;
  });
}

/** Mestre: fecha a rodada e aplica o que o perigo faz. Devolve o novo estado. */
export function closeRound(message) {
  requireGM();
  return enqueue(message.id, async () => {
    const state = complexOf(message);
    if (!state || state.ended) return null;
    const def = COMPLEX[state.id];
    const { state: next, effects, lines } = resolveRound(state, await nextWave(def));
    await message.update({ [PATH]: next });
    const { applyBatch } = await import('../mestre/mestre-actions.js');
    for (const e of effects) {
      const name = next.parts.find(p => p.uuid === e.uuid)?.name ?? '';
      if (e.cond) { const actor = await actorOf(e.uuid); if (actor) await applyCondition(actor, e.cond, { duracao: 'permanente' }).catch(log); }
      else { const hit = await applyBatch([e.uuid], { modo: 'dano', valor: e.damage, tipo: e.type }); lines.push(`${name}: ${hit.total} de dano (${e.damage}).`); }
    }
    await ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: `${def.label}: rodada ${next.round}`, items: lines.map(name => ({ name })), note: next.text || (lines.length ? '' : 'Ninguém agiu.') }) });
    return next;
  });
}

/** Mestre: encerra sem resultado. */
export function endComplex(message) {
  requireGM();
  return enqueue(message.id, async () => {
    const state = complexOf(message);
    if (state && !state.ended) await message.update({ [PATH]: { ...state, ended: 'encerrado', text: 'Encerrado pelo mestre.' } });
  });
}

/* ---------- cartão ---------- */

function decorate(message, html) {
  const state = complexOf(message);
  const box = state && html?.querySelector?.('[data-t20tk-complexo]');
  if (!box) return;
  const def = COMPLEX[state.id], isGM = !!game.user?.isGM;
  const labels = Object.fromEntries(def.actions.map(a => [a.id, a.label]));
  const status = p => p.out || (p.sea ? `no mar${p.swim ? ', junto ao casco' : ''}` : state.id === 'avalanche' ? `${p.wins} sucesso${p.wins === 1 ? '' : 's'}${state.bonus5.includes(p.uuid) ? ', caminho achado (+5)' : ''}` : '');
  const acted = p => state.pending.filter(r => r.uuid === p.uuid).map(r => labels[r.action]);
  const totals = Object.entries(state.successes).map(([k, n]) => `${labels[k]}: ${n}`).join(', ');
  const left = Math.max(0, state.limit - state.round);
  const time = state.id === 'sala' ? (left ? `${left} rodada${left === 1 ? '' : 's'} antes do esmagamento` : 'as paredes estão esmagando') : `faltam ${left}`;
  const sub = state.ended ? '' : [`Rodada ${state.round + 1}`, time, def.waves ? `ondas CD ${state.wave}` : '', totals].filter(Boolean).join(' · ');
  box.innerHTML = `${sub ? `<p class="t20tk-chat-sub">${escapeHtml(sub)}</p>` : ''}<p class="t20tk-chat-note">${escapeHtml(def.goal)}${def.notice && !state.round ? ` ${NOTICE}` : ''}</p>
    ${state.ended ? `<dl class="t20tk-chat-rows">${state.parts.map(p => `<div><dt>${escapeHtml(p.name)}</dt><dd>${escapeHtml(status(p) || 'a salvo')}</dd></div>`).join('')}</dl><p class="t20tk-chat-note"><b>${escapeHtml(state.text)}</b></p>`
    : `<div class="t20tk-test-list">${state.parts.map(p => {
      const did = acted(p), free = did.length < actionsOf(state, p.uuid);
      return `<div class="t20tk-test-row"><button type="button" data-cx-act="${escapeHtml(p.uuid)}" ${free && actorNow(p.uuid)?.isOwner ? '' : 'disabled'}><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(p.name)}</button><span class="t20tk-test-status">${escapeHtml([status(p), did.length ? did.join(', ') : 'falta agir'].filter(Boolean).join(' · '))}</span></div>`;
    }).join('')}</div>${isGM ? '<div class="t20tk-test-list"><button type="button" data-cx-gm="fechar">Fechar a rodada</button><button type="button" data-cx-gm="encerrar">Encerrar</button></div>' : ''}`}`;
  const run = (button, fn) => button.addEventListener('click', async ev => {
    ev.preventDefault();
    button.disabled = true;
    try { await fn(); } catch (error) { log(error); ui.notifications.error(`${def.label}: ${error.message}`); }
    if (button.isConnected) button.disabled = false;
  });
  for (const b of box.querySelectorAll('[data-cx-act]')) run(b, () => actComplex(message, b.dataset.cxAct));
  for (const b of box.querySelectorAll('[data-cx-gm]')) run(b, () => (b.dataset.cxGm === 'fechar' ? closeRound(message) : endComplex(message)));
}

let installed = false;
export function installComplexos() {
  if (installed) return;
  installed = true;
  registerGmAction('mestre.complexo', (payload, user) => writePick(payload ?? {}, user));
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
