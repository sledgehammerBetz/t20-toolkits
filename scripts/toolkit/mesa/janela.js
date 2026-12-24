/**
 * Janela de uso do sistema: Manobra, Flanqueando, Dano máximo e mínimo, e Escolher 0/10/20 nos testes de perícia.
 *
 * Manobra, Flanqueando e Dano máximo/mínimo são efeitos de uso do próprio sistema que o Toolkit põe na ficha
 * (desligados, com `flags.t20-toolkit.janela`). A janela de uso já sabe aplicá-los: +2 ou o modificador de tamanho
 * no ataque, e o "max"/"min" que o sistema usa para maximizar o dano. O Toolkit só cria o efeito na primeira vez,
 * mostra a linha quando vale para o item e marca o Flanqueando sozinho quando o alvo está flanqueado.
 *
 * Escolher 0/10/20: a janela de teste de perícia ganha um seletor; depois da rolagem, o d20 da mensagem vira o valor
 * escolhido (sem crítico nem falha), com uma linha no cartão.
 * Sem trocar métodos do sistema: só ganchos.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { MANEUVERS } from '../testes/testes-rules.js';
import { aimRow } from '../combate/criticos-actions.js';
import { d20Status } from './mesa-rules.js';
import {
  TOOL_KINDS, TOOL_EFFECTS, toolEffectData, relevantKinds, maneuverModifier, naturalReach, weaponReach,
  flankingAlly, parseTake, takeFormula, TAKE_LABELS, BOOK
} from './janela-rules.js';

const log = (...a) => console.error('[T20 Toolkit] Janela de uso:', ...a);
const rules = () => getTableRules();
const kindOf = effect => effect?.flags?.[MODULE_ID]?.janela ?? '';
const powerNames = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => i.name);
const sizeOf = actor => actor?.system?.tracos?.tamanho ?? 'med';

/* ---------- efeitos do Toolkit na ficha ---------- */

export const toolEffects = actor => [...(actor?.effects ?? [])].filter(e => TOOL_KINDS.includes(kindOf(e)));

/** Cria os efeitos que faltam e acerta o valor da Manobra pelo tamanho. Devolve { [kind]: ActiveEffect }. */
export async function ensureToolEffects(actor, kinds) {
  const have = Object.fromEntries(toolEffects(actor).map(e => [kindOf(e), e]));
  const value = maneuverModifier(sizeOf(actor));
  const missing = kinds.filter(k => !have[k]).map(k => toolEffectData(k, { origin: actor.uuid, value, moduleId: MODULE_ID }));
  if (missing.length && actor.isOwner) {
    const made = await actor.createEmbeddedDocuments('ActiveEffect', missing);
    for (const e of made) have[kindOf(e)] = e;
  }
  const man = have.manobra;
  if (man && actor.isOwner) {
    const want = String(value);
    if (man.changes?.[0]?.value !== want) await man.update({ changes: TOOL_EFFECTS.manobra.changes(value) });
  }
  return have;
}

/* ---------- flanco no mapa ---------- */

const ALIVE_BLOCK = ['morto', 'inconsciente', 'dead', 'unconscious'];

/** Retângulo do token em quadrados: { x, y, w, h }. */
export function rectOf(token) {
  const doc = token.document ?? token;
  const grid = canvas.grid;
  const { i, j } = grid.getOffset({ x: doc.x + 1, y: doc.y + 1 });
  return { x: j, y: i, w: Math.max(1, Math.round(Number(doc.width) || 1)), h: Math.max(1, Math.round(Number(doc.height) || 1)) };
}

export const standing = token => {
  const a = token.actor;
  if (!a) return false;
  if (ALIVE_BLOCK.some(s => a.statuses?.has?.(s))) return false;
  const pv = a.system?.attributes?.pv?.value;
  return pv === undefined || Number(pv) > 0;
};

/** Token do personagem na cena: o selecionado dele, senão o primeiro ativo. */
export function tokenOf(actor) {
  const controlled = (canvas?.tokens?.controlled ?? []).find(t => t.actor === actor || t.actor?.id === actor?.id);
  return controlled ?? actor?.token?.object ?? actor?.getActiveTokens?.(true)?.[0] ?? null;
}

/**
 * Quem flanqueia: para cada alvo, o aliado que forma o flanco com o atacante (ou null).
 * Só em cena com grade quadrada. `item` decide o alcance do atacante (arma alongada).
 */
export function flankReport(actor, item, targets = [...(game.user?.targets ?? [])]) {
  if (!canvas?.ready || !canvas.grid?.isSquare || !targets.length) return [];
  const me = tokenOf(actor);
  if (!me) return [];
  const attacker = rectOf(me);
  const attackerReach = weaponReach(sizeOf(actor), item?.system);
  const disp = me.document.disposition;
  const allies = canvas.tokens.placeables
    .filter(t => t !== me && t.document.disposition === disp && disp !== CONST.TOKEN_DISPOSITIONS.SECRET && standing(t))
    .map(t => ({ id: t.id, name: t.name, rect: rectOf(t), reach: naturalReach(sizeOf(t.actor)) }));
  return targets.map(t => {
    if (t === me || t.document?.disposition === disp) return { target: t, ally: null };
    const ally = flankingAlly({ attacker, attackerReach, target: rectOf(t), allies: allies.filter(a => a.id !== t.id) });
    return { target: t, ally };
  });
}

/** Todos os alvos estão flanqueados? Devolve os nomes dos aliados, ou null. */
export function flankedAll(actor, item, targets) {
  const report = flankReport(actor, item, targets);
  if (!report.length || report.some(r => !r.ally)) return null;
  return [...new Set(report.map(r => r.ally.name))];
}

/* ---------- linhas na janela ---------- */

/** Linha no formato da janela do sistema (o nome do campo é o que o sistema lê para aplicar o efeito). */
function rowHtml(effect, note = '') {
  return `<li class="item flexrow t20tk-janela-row" data-t20tk-janela="${escapeHtml(kindOf(effect))}">
    <div class="item-cost flexrow"><input type="checkbox" name="aprs.${escapeHtml(effect.id)}.aplica" value="1"> -
      <input type="hidden" name="aprs.${escapeHtml(effect.id)}.custo" value="0"></div>
    <h4 class="item-name" style="flex: 2">${escapeHtml(effect.name)}${note ? ` <small>${escapeHtml(note)}</small>` : ''}</h4>
    <small>Toolkit</small></li>`;
}

/** Lista de aprimoramentos da janela; cria uma se o item não tiver nenhum. */
function effectList(form) {
  let list = form.querySelector('.aprimoramentos-list');
  if (list) return list;
  const group = document.createElement('div');
  group.className = 'form-group';
  group.innerHTML = '<ul class="item-list effects-list aprimoramentos-list"><li class="items-header item flexrow"><h3>Aplicar</h3><h3 style="flex: 2">Nome</h3></li></ul>';
  (form.querySelector('.total-cost') ?? form.lastElementChild)?.before(group);
  return group.querySelector('ul');
}

/**
 * Linha "Pedir manobra": troca o ataque por um cartão de teste oposto contra o alvo marcado, com tamanho, poderes e arma e o
 * resultado pronto para aplicar. Fecha a janela sem usar a arma (o ataque é substituído pela manobra).
 */
function maneuverRow(app, list, item) {
  const actor = item.actor;
  if (list.querySelector('[data-t20tk-maneuver-row]')) return;
  const options = Object.entries(MANEUVERS).filter(([id]) => id !== 'manobra')
    .map(([id, m]) => `<option value="${id}">${escapeHtml(m.label)}${m.hint ? ` (${escapeHtml(m.hint)})` : ''}</option>`).join('');
  list.insertAdjacentHTML('beforeend', `<li class="item flexrow t20tk-janela-row" data-t20tk-maneuver-row>
    <select data-t20tk-maneuver-id aria-label="Manobra">${options}</select>
    <button type="button" data-t20tk-maneuver-go title="Teste de Luta oposto contra o alvo marcado, no lugar do ataque (${escapeHtml(BOOK.manobra)})">Pedir manobra</button></li>`);
  const row = list.querySelector('[data-t20tk-maneuver-row]');
  row.querySelector('[data-t20tk-maneuver-go]').addEventListener('click', async ev => {
    ev.preventDefault();
    if (!game.user?.targets?.size) { ui.notifications.warn('Marque o alvo da manobra no mapa.'); return; }
    try {
      const { requestOpposed } = await import('../testes/testes-actions.js');
      await requestOpposed({ actor: tokenOf(actor)?.document ?? actor, maneuver: row.querySelector('select').value, weapon: item });
      await app.close();
    } catch (error) { log(error); ui.notifications.error(error.message); }
  });
}

const inputFor = (form, effect) => form.querySelector(`input[name="aprs.${effect.id}.aplica"]`);

async function onAbilityDialog(app, html) {
  const item = app?.item;
  const actor = item?.actor;
  if (!actor || ['pericia', 'atributo'].includes(item.type)) return;
  const root = html?.[0] ?? html;
  const form = root?.querySelector?.('form');
  if (!form || form.dataset.t20tkJanela) return;
  form.dataset.t20tkJanela = '1';
  const r = rules();
  const want = relevantKinds(item, { powerNames: powerNames(actor), rules: r });
  const kinds = TOOL_KINDS.filter(k => want[k]);
  // Linhas que o sistema mostrou mas não valem para este item (arma à distância, poder sem dano, chave desligada).
  for (const e of toolEffects(actor)) if (!want[kindOf(e)]) inputFor(form, e)?.closest('li')?.remove();
  if (!kinds.length) return;
  const have = await ensureToolEffects(actor, kinds);
  const notes = { manobra: (() => { const v = maneuverModifier(sizeOf(actor)); return v ? `(${v > 0 ? '+' : ''}${v} pelo tamanho)` : '(Médio: sem modificador)'; })() };
  const list = effectList(form);
  for (const k of kinds) {
    const e = have[k];
    if (!e) continue;
    const input = inputFor(form, e);
    if (input) { if (notes[k]) input.closest('li')?.querySelector('.item-name')?.insertAdjacentHTML('beforeend', ` <small>${escapeHtml(notes[k])}</small>`); continue; }
    list.insertAdjacentHTML('beforeend', rowHtml(e, notes[k]));
  }
  if (kinds.includes('manobra')) maneuverRow(app, list, item);
  if (have.mira && have.miraCabeca && kinds.includes('mira')) aimRow(app, list, { actor, limb: inputFor(form, have.mira), head: inputFor(form, have.miraCabeca) });
  // Dano máximo e mínimo não andam juntos.
  const maxIn = have.max && inputFor(form, have.max), minIn = have.min && inputFor(form, have.min);
  if (maxIn && minIn) {
    maxIn.addEventListener('change', () => { if (maxIn.checked && minIn.checked) { minIn.checked = false; minIn.dispatchEvent(new Event('change', { bubbles: true })); } });
    minIn.addEventListener('change', () => { if (minIn.checked && maxIn.checked) { maxIn.checked = false; maxIn.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  // Flanco automático pelo mapa.
  const flank = have.flanco && inputFor(form, have.flanco);
  if (flank) {
    const allies = flankedAll(actor, item);
    flank.checked = !!allies;
    const li = flank.closest('li');
    li?.setAttribute('title', allies
      ? `Flanqueando com ${allies.join(', ')}: +2 no ataque (${BOOK.flanco}).`
      : `Nenhum aliado do lado oposto do alvo; marque à mão se o mapa não mostra a cena (${BOOK.flanco}).`);
    if (allies) li?.querySelector('.item-name')?.insertAdjacentHTML('beforeend', ` <small>(com ${escapeHtml(allies.join(', '))})</small>`);
    flank.dispatchEvent(new Event('change', { bubbles: true }));
  }
  app.setPosition?.({ height: 'auto' });
}

/* ---------- Escolher 0, 10 e 20 ---------- */

const pendingTake = new Map();   // uuid do ator → { value, at }

function onSkillDialog(app, html) {
  const item = app?.item;
  const actor = item?.actor;
  if (!actor || !['pericia', 'atributo'].includes(item.type) || !rules().takeChoice) return;
  const root = html?.[0] ?? html;
  const form = root?.querySelector?.('form');
  if (!form || form.querySelector('[name="t20tkTake"]')) return;
  const group = document.createElement('div');
  group.className = 'form-group t20tk-janela-take';
  group.innerHTML = `<label>Escolher</label><select name="t20tkTake" title="${escapeHtml(BOOK.escolher)}">${Object.entries(TAKE_LABELS)
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : Number(a) - Number(b)))
    .map(([v, l]) => `<option value="${v}">${escapeHtml(l)}</option>`).join('')}</select>`;
  (form.querySelector('select[name="rollKeep"]')?.closest('.form-group') ?? form.lastElementChild)?.before(group);
  const select = group.querySelector('select');
  const record = () => {
    const value = parseTake(select.value);
    if (value === null) pendingTake.delete(actor.uuid);
    else pendingTake.set(actor.uuid, { value, at: Date.now() });
  };
  const app$ = root.closest?.('.app, .application') ?? root;
  app$.addEventListener('click', ev => { if (ev.target.closest?.('[data-button="use"]')) record(); }, true);
  form.addEventListener('keydown', ev => { if (ev.key === 'Enter') record(); }, true);
  app.setPosition?.({ height: 'auto' });
}

/** Troca o d20 da rolagem do teste pelo valor escolhido. */
export async function applyTake(message, value) {
  const index = message.rolls.findIndex(r => r.dice?.some(d => Number(d.faces) === 20));
  if (index < 0) return false;
  const old = message.rolls[index];
  const formula = takeFormula(old.formula, value);
  if (formula === null) return false;
  const roll = await new Roll(formula).evaluate();
  roll.options = { ...old.options };
  const { replaceRoll } = await import('./mesa-actions.js');
  await replaceRoll(message, index, roll, { kind: 'take', value, user: game.user.name, title: old.options?.title || old.options?.flavor || '', from: old.total, to: roll.total, die: d20Status(old)?.value ?? null });
  return true;
}

async function onCreateMessage(message, _options, userId) {
  if (userId !== game.user.id || !pendingTake.size) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  const pending = actor && pendingTake.get(actor.uuid);
  if (!pending) return;
  pendingTake.delete(actor.uuid);
  if (Date.now() - pending.at > 15000) return;
  await applyTake(message, pending.value);
}

/* ---------- ganchos ---------- */

let installed = false;
export function installJanela() {
  if (installed) return;
  installed = true;
  Hooks.on('renderAbilityUseDialog', (app, html) => {
    try { onSkillDialog(app, html); } catch (error) { log(error); }
    onAbilityDialog(app, html).catch(log);
  });
  Hooks.on('createChatMessage', (...args) => { onCreateMessage(...args).catch(log); });
}
