/**
 * Teste na tela do jogador para Bases, Negócios e Domínios.
 *
 * Quando o mestre faz uma ação com teste pela ficha de um personagem que tem jogador conectado, o teste vai para a
 * tela desse jogador (janela pequena com Rolar). A rolagem do jogador vai ao chat marcada com o pedido; o mestre
 * lê o total da própria mensagem, só se quem a criou for o jogador escolhido e a fórmula for a mesma.
 * Se o jogador deixar o mestre rolar, fechar a janela ou demorar mais de 3 minutos, o mestre rola na hora.
 * Regras da mesa: `testPopup` (a mesma chave do pedido de teste do Grupo). Sem isso, quem pediu rola, como antes.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from './t20.js';
import { getTableRules } from './table-rules.js';
import { registerGmAction, registerClientAction, gmCall, sendToUsers } from './socket.js';
import { chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';

const FLAG = 'remoteRoll';
const WAIT = 180000;
const waiting = new Map();   // id → { userId, formula, resolve, timer }
const prompts = new Map();   // id → janela do jogador
let installed = false;

const popupOn = () => { try { return getTableRules().testPopup !== false; } catch { return true; } };
const sameFormula = (a, b) => String(a ?? '').replace(/\s/g, '') === String(b ?? '').replace(/\s/g, '');

/** Texto do resultado no cartão da rolagem: contra a CD, ou só o total (com unidade, como "TO"). */
export function rollResultText({ label = '', dc = 0, unit = '' } = {}, total = 0) {
  if (dc) return `${label} contra CD ${dc}: ${total >= dc ? 'sucesso' : 'falha'}`;
  return `${label}: ${total}${unit ? ` ${unit}` : ''}`;
}

/** Quem rola pelo personagem: o jogador conectado cujo personagem é este; senão outro jogador dono conectado. */
export function pickRoller(actor, users = globalThis.game?.users ?? []) {
  const owners = [...users].filter(u => u.active && !u.isGM && actor?.testUserPermission?.(u, 'OWNER'));
  return owners.find(u => u.character?.id === actor?.id) ?? owners[0] ?? null;
}

export function installRemoteRolls() {
  if (installed) return;
  installed = true;
  registerClientAction('core.rollPrompt', payload => openRollPrompt(payload));
  registerClientAction('core.rollPromptDone', ({ id }) => { prompts.get(id)?.close?.(); prompts.delete(id); });
  registerGmAction('core.rollDeclined', ({ id }, user) => { declined(id, user); return { ok: true }; });
  Hooks.on('createChatMessage', message => {
    const f = message?.flags?.[MODULE_ID]?.[FLAG];
    if (f?.id && game.user?.isGM) receiveRemoteRoll(f.id, message);
  });
}

async function rollHere(actor, formula, info) {
  const roll = await new Roll(formula).evaluate();
  const total = roll.total;
  const success = info.dc ? total >= info.dc : true;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: info.tool, title: info.title, result: rollResultText(info, total), tone: success ? 'success' : 'error' }) });
  return total;
}

/**
 * Rola `formula` pelo personagem: na tela do jogador, se for o mestre pedindo por um personagem de jogador conectado;
 * senão aqui mesmo. Devolve { total, success, by }.
 * @param {Actor} actor
 * @param {object} info  { formula, tool, title, label, dc, unit }
 * @param {object} [opts] para os testes: `roller` (usuário), `send` (troca o envio pelo socket), `wait` (ms)
 */
export async function rollAsOwner(actor, { formula, tool = 'hub', title = '', label = '', dc = 0, unit = '' } = {}, { roller = undefined, send = sendToUsers, wait = WAIT } = {}) {
  const info = { tool, title, label, dc: Number(dc) || 0, unit };
  const user = roller === undefined ? (game.user?.isGM && popupOn() ? pickRoller(actor) : null) : roller;
  let total = null, by = game.user?.name ?? '';
  if (user && actor) {
    const id = foundry.utils.randomID();
    ui.notifications?.info?.(`Esperando ${user.name} rolar: ${title}.`);
    total = await new Promise(resolve => {
      const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, wait);
      waiting.set(id, { userId: user.id, formula, resolve, timer });
      send('core.rollPrompt', { id, actorId: actor.id, formula, ...info }, [user.id]);
    });
    if (total === null) {
      try { send('core.rollPromptDone', { id }, [user.id]); } catch { /* sem jogador */ }
    } else by = user.name;
  }
  if (total === null) total = await rollHere(actor, formula, info);
  return { total, success: info.dc ? total >= info.dc : true, by };
}

/** Mestre: chegou a rolagem do jogador. Vale só a do jogador escolhido, com a mesma fórmula. */
export function receiveRemoteRoll(id, message) {
  const w = waiting.get(id);
  if (!w) return false;
  const author = message.author?.id ?? message.author ?? message.user?.id;
  const roll = message.rolls?.[0];
  if (author !== w.userId || !roll || !sameFormula(roll.formula, w.formula)) return false;
  finish(id, roll.total);
  return true;
}

function declined(id, user) {
  const w = waiting.get(id);
  if (w && (user?.isGM || user?.id === w.userId)) finish(id, null);
}

function finish(id, total) {
  const w = waiting.get(id);
  if (!w) return;
  waiting.delete(id);
  clearTimeout(w.timer);
  w.resolve(total);
}

export const waitingRolls = () => [...waiting.keys()];

/* ---------- jogador ---------- */

async function openRollPrompt({ id, actorId, formula, tool, title, label, dc, unit }) {
  const actor = game.actors.get(actorId);
  const DialogV2 = toolkitDialog();
  let rolled = false;
  const dialog = new DialogV2({
    window: { title: 'Teste pedido pelo mestre', icon: 'fa-solid fa-dice-d20' },
    content: `<p>${escapeHtml(actor?.name ?? 'Seu personagem')}: <b>${escapeHtml(title)}</b></p><p>${escapeHtml(label)} (${escapeHtml(formula)})${dc ? `, CD ${Number(dc)}` : ''}</p>`,
    buttons: [
      { action: 'roll', label: 'Rolar', icon: 'fa-solid fa-dice-d20', default: true },
      { action: 'gm', label: 'O mestre rola', icon: 'fa-solid fa-user-shield' }
    ],
    submit: async result => {
      if (result !== 'roll') return;
      rolled = true;
      const roll = await new Roll(formula).evaluate();
      const success = dc ? roll.total >= dc : true;
      await roll.toMessage({
        speaker: actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker(),
        flavor: chatFlavor({ tool, title, result: rollResultText({ label, dc, unit }, roll.total), tone: success ? 'success' : 'error' }),
        flags: { [MODULE_ID]: { [FLAG]: { id } } }
      });
    }
  });
  dialog.addEventListener?.('close', () => {
    prompts.delete(id);
    if (!rolled) gmCall('core.rollDeclined', { id }).catch(() => null);
  });
  prompts.set(id, dialog);
  await dialog.render({ force: true });
  return dialog;
}
