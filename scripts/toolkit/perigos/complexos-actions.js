/**
 * Perigos complexos na mesa (regras em complexos-rules.js): cartão no chat com a rodada, o que cada um já fez e um
 * botão por participante. O jogador escolhe a ação e rola pela janela do sistema; o mestre fecha a rodada, e o
 * Toolkit conta os sucessos e aplica o dano e as condições. A Jornada pelos ermos fica em estendido-actions.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { naturalOf } from '../core/system-roll.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { chatCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { runModifier } from './perseguicao-rules.js';
import { speedOf, triggerHazard } from './perigos-actions.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { COMPLEX, NOTICE, startComplex, choices, actionsOf, addPick, resolveRound, beginRound, actionDC, skillFree } from './complexos-rules.js';

export const COMPLEX_FLAG = 'complexo';
const PATH = `flags.${MODULE_ID}.==${COMPLEX_FLAG}`;
const log = error => console.error('[T20 Toolkit] Perigo complexo:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz perigos complexos.'); };
const actorOf = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
const d6 = async () => (await new Roll('1d6').evaluate()).total;
const die = n => Math.floor(CONFIG.Dice.randomUniform() * n) + 1;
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

/** Começa `id` (avalanche, sala, tempestade, vento, pantano, cataclismo). `extra`: quem percebeu antes. Devolve a mensagem. */
export async function startComplexHazard(uuids = [], id, { extra = [] } = {}) {
  requireGM();
  const def = COMPLEX[id];
  if (!def) throw new Error(`Perigo complexo desconhecido: ${id}. Use: ${Object.keys(COMPLEX).join(', ')}.`);
  const parts = await participants(uuids);
  const first = beginRound(startComplex(id, parts, { d6: def.die ? die(def.die) : await d6(), wave: await nextWave(def), extra }), die);
  const state = first.state;
  const message = await ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: `${def.label} (ND ${def.nd})`, html: '<div data-t20tk-complexo></div>' }),
    flags: { [MODULE_ID]: { [COMPLEX_FLAG]: state } }
  });
  if (def.begin) {
    const lines = [...first.lines];
    await applyEffects(first.effects, state, lines);
    await roundCard(`${def.label}: rodada 1`, lines);
  }
  return message;
}

const roundCard = (title, lines, note = '') => (lines.length || note ? ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title, items: lines.map(name => ({ name })), note }) }) : null);

/** Fatigado; quem já estava, exausto; quem já estava exausto, inconsciente. */
const tire = actor => applyCondition(actor, actor.statuses?.has?.('exausto') ? 'inconsciente' : actor.statuses?.has?.('fatigado') ? 'exausto' : 'fatigado', { duracao: 'permanente' });

/** Aplica os efeitos da rodada (tipos em divinos-rules.js) e completa `lines` com o que aconteceu. */
async function applyEffects(effects, state, lines) {
  const { applyBatch } = await import('../mestre/mestre-actions.js');
  for (const e of effects) {
    try {
      if (e.hazard) { await triggerHazard(e.uuids, e.hazard, { cd: e.cd }); continue; }
      const actor = await actorOf(e.uuid);
      if (!actor) continue;
      if (e.attack) {
        const roll = await new Roll(`1d20 + ${e.attack}`).evaluate(), natural = naturalOf(roll);
        const defense = Number(actor.system?.attributes?.defesa?.value) || 0;
        const hits = natural === 20 || (natural !== 1 && roll.total >= defense);
        lines.push(`${e.label} contra ${actor.name}: ${roll.total}, ${hits ? 'acertou' : 'errou'}.`);
        if (!hits) continue;
      } else if (e.test) {
        const r = await rollAsOwner(actor, { formula: `1d20 ${signed(Number(actor.system?.pericias?.[e.test]?.value) || 0)}`, tool: 'mestre', title: e.label, label: sheetSkills(actor).find(s => s.key === e.test)?.label ?? e.test, dc: e.cd });
        if (!r.success) await tire(actor);
        continue;
      }
      if (e.tire) { await tire(actor); lines.push(`${actor.name} se cansou.`); }
      else if (e.half) {
        const { pv, pm } = actor.system.attributes, half = v => Math.max(0, Math.ceil((Number(v) || 0) / 2));
        await actor.update({ 'system.attributes.pv.value': Math.min(Number(pv.value) || 0, half(pv.value)), 'system.attributes.pm.value': half(pm.value) });
        lines.push(`${actor.name} perdeu metade dos PV e PM.`);
      } else if (e.pm) { const lost = await applyBatch([e.uuid], { modo: 'pmMenos', valor: e.pm }); lines.push(`${actor.name}: ${lost.total} PM perdidos.`); }
      else if (e.cond) await applyCondition(actor, e.cond, { duracao: 'permanente' });
      else { const hit = await applyBatch([e.uuid], { modo: 'dano', valor: e.damage, tipo: e.type }); lines.push(`${actor.name}: ${hit.total} de ${e.type === 'perda' ? 'perda de PV' : 'dano'} (${e.damage}).`); }
    } catch (error) { log(error); ui.notifications?.warn?.(error.message); }
  }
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
    const list = tests.filter(key => skillFree(state, a, key)).map(key => (key === 'for' ? { key, label: 'Força', value: strength(actor) } : skills.find(s => s.key === key))).filter(Boolean);
    return { action: a, tests: list };
  });
}

async function pickAction(actor, state, part) {
  const groups = optionsFor(actor, state, part);
  const option = (a, s) => `<option value="${a.id}|${escapeHtml(s?.key ?? '')}">${escapeHtml(s ? `${a.label}: ${s.label} ${s.value >= 0 ? '+' : ''}${s.value}${a.otherCd ? ` (CD ${actionDC(a, s.key)})` : ''}` : a.label)}</option>`;
  const divine = !!COMPLEX[state.id].begin;
  const others = state.parts.filter(p => (divine ? !p.out : p.uuid !== part.uuid && Math.abs(p.wins - part.wins) <= 1));
  const carries = groups.some(g => g.action.target);
  return toolkitDialog().prompt({
    window: { title: `${COMPLEX[state.id].label}: ${actor.name}` },
    content: `<div class="form-group"><label>Ação</label><select name="pick">${groups.map(({ action: a, tests }) => `<optgroup label="${a.label}${a.cd && !a.helps && !a.otherCd ? ` (CD ${a.cd})` : ''}">${a.tests.length ? tests.map(s => option(a, s)).join('') : option(a, null)}</optgroup>`).join('')}</select></div>
      ${carries ? `<div class="form-group"><label>${divine ? 'Para quem' : 'Quem carregar'}</label><select name="target">${others.map(p => `<option value="${escapeHtml(p.uuid)}" ${p.uuid === part.uuid ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select><p class="hint">${divine ? 'Só para as ações que ajudam alguém. No pântano, só com o mesmo número de avanços ou um a menos.' : 'Só para Carregar outro: alguém com no máximo um sucesso de diferença.'}</p></div>` : ''}`,
    ok: { label: 'Rolar', callback: (_e, button) => { const f = button.form.elements; const [action, key] = f.pick.value.split('|'); return { action, key, target: f.target?.value ?? '' }; } }, rejectClose: false
  });
}

async function rollTest(actor, key, title, bonus = 0, why = 'pelo deslocamento') {
  const roll = key === 'for' ? await new Roll(`1d20 ${signed(strength(actor))}`).evaluate() : await actor.rollPericia(key, { message: false, event: { shiftKey: false } });
  if (!roll) return null;
  const label = key === 'for' ? 'Força' : sheetSkills(actor).find(s => s.key === key)?.label ?? key;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'mestre', title, result: bonus ? `${label}, ${bonus > 0 ? '+' : '−'}${Math.abs(bonus)} ${why}` : label }) });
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
  addPick(complexOf(message), { uuid, action: chosen.action, key: chosen.key });
  if (typeof action.target === 'string' && action.target.startsWith('near')) {
    const other = state.parts.find(p => p.uuid === chosen.target), gap = other ? part.wins - other.wins : 0;
    if (!other || (action.target === 'near' && other === part)) throw new Error('Escolha um aliado próximo.');
    if (other !== part && gap !== 0 && gap !== 1) throw new Error(`${other.name} não está perto: precisa do mesmo número de avanços, ou um a menos.`);
  }
  if (action.pm && (Number(actor.system?.attributes?.pm?.value) || 0) < action.pm) throw new Error(`${actor.name} não tem ${action.pm} PM.`);
  let save = null;
  if (def.waves && !part.sea && !state.pending.some(r => r.uuid === uuid && r.save)) {
    save = await rollTest(actor, 'refl', `${def.label}: onda, CD ${chosen.action === 'esconder' ? 20 : state.wave}`);
    if (!save) return null;
  }
  if (action.first) {
    save = await rollTest(actor, action.first, `${def.label}: ${action.label.toLowerCase()}, CD ${action.cd}`);
    if (!save) return null;
  }
  const god = fold(actor.system?.detalhes?.divindade ?? '');
  const devout = !!god && !!action.gods?.some(g => g === '*' || g === god);
  let test = { total: 0, natural: null };
  if (action.tests.length) {
    test = await rollTest(actor, chosen.key || action.tests[0], `${def.label}: ${action.label.toLowerCase()}`, devout ? 5 : action.run && chosen.key === 'atle' ? runModifier(speedOf(actor)) : 0, devout ? 'pela devoção' : undefined);
    if (!test) return null;
  }
  if (action.pm) await actor.spendMana(action.pm, 0, false);
  return gmCall('mestre.complexo', { messageId: message.id, uuid, action: action.id, key: chosen.key || '', target: chosen.target || null, ...test, save });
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

function writePick({ messageId, uuid, action, key, target, total, natural, save }, user) {
  return enqueue(messageId, async () => {
    const message = game.messages.get(messageId);
    const state = complexOf(message);
    if (!state) throw new Error('Perigo complexo não encontrado.');
    const actor = await actorOf(uuid);
    if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Você não controla esse personagem.');
    const test = cleanRoll({ total, natural });
    if (!test) throw new Error('Resultado inválido.');
    await message.update({ [PATH]: addPick(state, { uuid, action, key: String(key ?? ''), target: target ?? null, ...test, save: cleanRoll(save) }) });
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
    const { state: done, effects, lines } = resolveRound(state, await nextWave(def), die);
    // Perigos com eventos: a rodada seguinte já começa com o dela.
    const opening = beginRound(done, die), next = opening.state;
    await message.update({ [PATH]: next });
    await applyEffects(effects, next, lines);
    await roundCard(`${def.label}: rodada ${next.round}`, lines, next.text || (lines.length ? '' : 'Ninguém agiu.'));
    if (def.begin && !next.ended) {
      const start = [...opening.lines];
      await applyEffects(opening.effects, next, start);
      await roundCard(`${def.label}: começa a rodada ${next.round + 1}`, start);
    }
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
  const status = p => p.out || (p.sea ? `no mar${p.swim ? ', junto ao casco' : ''}` : def.wins ? `${p.wins} ${def.wins}${p.wins === 1 ? '' : 's'}${p.guide ? ', caminho achado (+5)' : ''}` : state.id === 'avalanche' ? `${p.wins} sucesso${p.wins === 1 ? '' : 's'}${state.bonus5.includes(p.uuid) ? ', caminho achado (+5)' : ''}` : '');
  const acted = p => state.pending.filter(r => r.uuid === p.uuid).map(r => labels[r.action]);
  const totals = Object.entries(state.successes).map(([k, n]) => `${labels[k]}: ${n}`).join(', ');
  const left = Math.max(0, state.limit - state.round);
  const time = state.id === 'sala' ? (left ? `${left} rodada${left === 1 ? '' : 's'} antes do esmagamento` : 'as paredes estão esmagando') : def.wins ? '' : `faltam ${left}`;
  const sub = state.ended ? '' : [`Rodada ${state.round + 1}`, time, def.waves ? `ondas CD ${state.wave}` : '', def.pardons ? `perdões: ${state.pardons} de 7` : '', totals].filter(Boolean).join(' · ');
  box.innerHTML = `${sub ? `<p class="t20tk-chat-sub">${escapeHtml(sub)}</p>` : ''}<p class="t20tk-chat-note">${escapeHtml(def.goal)}${def.notice && !state.round ? ` ${NOTICE}` : ''}</p>
    ${state.ended ? `<dl class="t20tk-chat-rows">${state.parts.map(p => `<div><dt>${escapeHtml(p.name)}</dt><dd>${escapeHtml(status(p) || 'a salvo')}</dd></div>`).join('')}</dl><p class="t20tk-chat-note"><b>${escapeHtml(state.text)}</b></p>`
    : `<div class="t20tk-test-list">${state.parts.map(p => {
      const did = acted(p), free = !p.out && did.length < actionsOf(state, p.uuid);
      return `<div class="t20tk-test-row"><button type="button" data-cx-act="${escapeHtml(p.uuid)}" ${free && actorNow(p.uuid)?.isOwner ? '' : 'disabled'}><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(p.name)}</button><span class="t20tk-test-status">${escapeHtml([status(p), did.length ? did.join(', ') : p.out ? '' : 'falta agir'].filter(Boolean).join(' · '))}</span></div>`;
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
