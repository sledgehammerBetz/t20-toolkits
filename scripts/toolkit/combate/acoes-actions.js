/**
 * Contador de ações por turno, na ordem de iniciativa (regras em acoes-rules.js; Regras da mesa: `actionCounter`).
 * Mostra só o turno em curso. Ataque com arma e magia marcam sozinhos; o resto é um clique, que também desfaz.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { getTableRules, TABLE_RULES_SETTING } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { gmCall, registerGmAction } from '../core/socket.js';
import { BOOK, actionOf, addExtra, canSwap, slotLabel, spendAction, swapSlot, toggleSlot, turnState } from './acoes-rules.js';

const FLAG = 'acoesDoTurno', PATH = `flags.${MODULE_ID}.==${FLAG}`;
const log = error => console.error('[T20 Toolkit] Ações do turno:', error);
const on = () => !!getTableRules().actionCounter;

/** Estado do turno de um combatente na rodada atual. */
export const turnActions = combatant => turnState(combatant?.flags?.[MODULE_ID]?.[FLAG], Number(combatant?.combat?.round ?? combatant?.parent?.round) || 0);

async function write(combatant, state) {
  if (combatant.isOwner) { await combatant.update({ [PATH]: state }); return; }
  await gmCall('combate.acoes', { combat: (combatant.combat ?? combatant.parent).id, id: combatant.id, state });
}

/** O combatente do turno em curso, se for este token ou esta ficha. */
function currentFor(actor, tokenId) {
  for (const combat of game.combats ?? []) {
    const c = combat.started ? combat.combatant : null;
    if (c && (tokenId && c.tokenId ? c.tokenId === tokenId : !!actor && c.actor?.uuid === actor.uuid)) return c;
  }
  return null;
}

/** Marca um uso de `kind` (attack, action, move, full) e avisa se passou do turno. */
export async function markAction(combatant, kind) {
  const { state, over } = spendAction(turnActions(combatant), kind);
  await write(combatant, state);
  if (over) ui.notifications.warn(`${combatant.name} já tinha usado as ações deste turno. É só um aviso: se um poder dá outra ação, use o + na ordem de iniciativa.`);
  return state;
}

async function onRoll(p) {
  if (!p?.writer || !p.item || !on()) return;
  const kind = actionOf({ itemType: p.item.type, attack: p.attack, execution: p.message?.flags?.tormenta20?.itemData?.ativacao?.execucao ?? p.item.system?.ativacao?.execucao });
  const combatant = kind ? currentFor(p.actor, p.message?.speaker?.token) : null;
  if (combatant?.isOwner) await markAction(combatant, kind);
}

/* ---------- ordem de iniciativa ---------- */

function markersHTML(state, edit) {
  const chips = state.s.map((x, i) => {
    const label = slotLabel(x), tip = `${label}: ${x.on ? 'usada' : 'livre'}`;
    return edit
      ? `<button type="button" class="t20tk-act" data-t20tk-act="${i}" aria-pressed="${x.on}" data-tooltip="${escapeHtml(`${tip}. ${x.on ? (x.t === 'x' ? 'Clique para tirar.' : 'Clique para devolver.') : 'Clique para gastar.'}`)}">${escapeHtml(label)}</button>`
      : `<span class="t20tk-act" data-used="${x.on}" aria-label="${escapeHtml(tip)}">${escapeHtml(label)}</span>`;
  }).join('');
  const back = state.s.some(x => x.w && !x.on);
  return `${chips}${edit ? `${canSwap(state) ? `<button type="button" class="t20tk-act t20tk-act--tool" data-t20tk-act="troca" data-tooltip="${back ? 'Voltar a ser ação padrão' : `Trocar a padrão por outra de movimento (${BOOK})`}" aria-label="Trocar a ação padrão"><i class="fa-solid fa-right-left" inert></i></button>` : ''}<button type="button" class="t20tk-act t20tk-act--tool" data-t20tk-act="mais" data-tooltip="Ação a mais, de um poder ou de uma base. A completa gasta padrão e movimento." aria-label="Ação extra"><i class="fa-solid fa-plus" inert></i></button>` : ''}`;
}

/** Põe os marcadores na linha de quem está agindo. Jogador vê os dos personagens; os das ameaças, só o mestre. */
export function decorateTracker(root, combat) {
  if (!root?.querySelectorAll) return;
  for (const old of root.querySelectorAll('.t20tk-acts')) old.remove();
  const c = on() && combat?.started ? combat.combatant : null;
  if (!c || !(c.isOwner || c.hasPlayerOwner)) return;
  const row = root.querySelector(`[data-combatant-id="${c.id}"]`), slot = row?.querySelector('.token-name') ?? row;
  if (!slot) return;
  const box = document.createElement('div');
  box.className = 't20tk-acts';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Ações do turno');
  box.innerHTML = markersHTML(turnActions(c), c.isOwner);
  // Sem isto, o clique chega à linha e seleciona o token.
  for (const type of ['click', 'dblclick', 'pointerdown']) box.addEventListener(type, ev => ev.stopPropagation());
  for (const b of box.querySelectorAll('[data-t20tk-act]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    for (const x of box.querySelectorAll('button')) x.disabled = true;
    const state = turnActions(c), op = b.dataset.t20tkAct;
    try { await write(c, op === 'troca' ? swapSlot(state) : op === 'mais' ? addExtra(state) : toggleSlot(state, Number(op))); }
    catch (error) { if (error.queued) ui.notifications.info(error.message); else { log(error); ui.notifications.error(error.message); } }
    refresh();
  });
  slot.append(box);
}
function refresh() {
  for (const app of [ui.combat, ui.combat?.popout]) if (app?.element) decorateTracker(app.element, app.viewed ?? game.combat);
}

let installed = false;
export function installAcoes() {
  if (installed) return;
  installed = true;
  registerGmAction('combate.acoes', async ({ combat, id, state }, user) => {
    const c = game.combats.get(combat)?.combatants.get(id);
    if (!c) throw new Error('Combatente não encontrado.');
    if (!user?.isGM && !c.actor?.testUserPermission?.(user, 'OWNER')) throw new Error('Você não controla esse combatente.');
    await c.update({ [PATH]: turnState(state, Number(state?.r) || 0) });
    return true;
  });
  Hooks.on(hookName('roll'), p => { onRoll(p).catch(log); });
  Hooks.on('renderCombatTracker', (app, html) => { try { decorateTracker(html?.querySelectorAll ? html : app.element, app.viewed ?? game.combat); } catch (error) { log(error); } });
  Hooks.on('updateCombatant', (_c, changed) => { if (changed?.flags?.[MODULE_ID]) refresh(); });
  Hooks.on('updateSetting', s => { if (s.key === `${MODULE_ID}.${TABLE_RULES_SETTING}`) refresh(); });
  refresh();
}
