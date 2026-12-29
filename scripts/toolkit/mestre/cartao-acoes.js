/**
 * Cartão de chat com botões e estado, para cenas que não merecem uma janela própria (arena, masmorra de cartas, combate
 * naval, testes úteis...). Cada tipo descreve o que mostrar e o que cada botão faz; o estado fica na mensagem e só o
 * mestre grava. O jogador rola a perícia na janela do sistema e manda o total.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { gmCall, registerGmAction } from '../core/socket.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { rollSkill } from '../poderes/efeitos-actions.js';
import { chatCard, chatRow } from '../ui/chat.js';
import { askForm, selectField, requireGM } from './ferramentas-actions.js';

const FLAG = 'cartaoAcoes', PATH = `flags.${MODULE_ID}.==${FLAG}`;
const TYPES = new Map();
const log = error => console.error('[T20 Toolkit] Cartão de ações:', error);

/**
 * `type`: {
 *   body(state) → html já escapado,
 *   buttons(state) → [{ id, label, gm: só o mestre, skills: ['atle'] (rola a escolhida; 'ofic' vale por qualquer Ofício), pick: (state, actor) => [[valor, texto]] }],
 *   act(state, { id, actor, uuid, total, pick, d }) → { state, lines }  // async, só no mestre
 * }
 */
export function registerActionCard(kind, type) { TYPES.set(kind, type); }

export const cardState = message => message?.flags?.[MODULE_ID]?.[FLAG] ?? null;

export async function startActionCard(kind, title, state, { whisper = null } = {}) {
  requireGM();
  if (!TYPES.has(kind)) throw new Error(`Cartão desconhecido: ${kind}.`);
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title, html: '<div data-t20tk-acoes></div>' }),
    ...(whisper ? { whisper } : {}), flags: { [MODULE_ID]: { [FLAG]: { kind, title, log: [], ended: '', ...state } } }
  });
}

/** Quem age: o token controlado, senão o personagem do jogador. Com `parts` no cartão, tem de ser um deles. */
async function chooseActor(state) {
  const parts = state.parts ?? null, owned = a => a && (game.user.isGM || a.isOwner);
  const inCard = a => !parts || parts.some(p => p.uuid === a.uuid || p.actor === a.uuid);
  const now = [globalThis.canvas?.tokens?.controlled?.[0]?.actor, game.user.character].find(a => owned(a) && inCard(a));
  if (now) return now;
  const list = parts ? (await Promise.all(parts.filter(p => !p.out).map(p => fromUuid(p.uuid)))).map(d => d?.actor ?? d).filter(owned) : [];
  if (list.length < 2) { if (list[0]) return list[0]; throw new Error('Selecione o token de quem vai agir.'); }
  const data = await askForm('Quem age?', selectField('i', 'Personagem', list.map((a, i) => [i, a.name])), 'Escolher');
  return data ? list[Number(data.i)] : null;
}

/** Aperta o botão `id`. `actor`: quem age, quando a janela já sabe. */
export async function pressCard(message, id, { actor: chosen = null } = {}) {
  const state = cardState(message), type = TYPES.get(state?.kind);
  if (!type || state.ended) return null;
  const button = type.buttons(state).find(b => b.id === id);
  if (!button || (button.gm && !game.user.isGM)) return null;
  const actor = button.gm && !button.actor ? null : chosen ?? await chooseActor(state);
  if (!actor && !(button.gm && !button.actor)) return null;
  let pick = null, total = null;
  if (button.pick) {
    const options = button.pick(state, actor);
    if (!options?.length) throw new Error('Nada para escolher agora.');
    const data = options.length === 1 ? { pick: options[0][0] } : await askForm(button.label, selectField('pick', 'Escolha', options), 'Confirmar');
    if (!data) return null;
    pick = data.pick;
  }
  if (button.skills) {
    const pool = sheetSkills(actor).filter(s => button.skills.includes(s.key) || (button.skills.includes('ofic') && /^of[ií]cio/i.test(s.label))).sort((a, b) => b.value - a.value);
    let key = pool[0]?.key ?? button.skills[0];
    if (pool.length > 1) {
      const data = await askForm(button.label, selectField('key', 'Perícia', pool.map(s => [s.key, `${s.label} ${s.value >= 0 ? '+' : ''}${s.value}`])), 'Rolar');
      if (!data) return null;
      key = data.key;
    }
    total = await rollSkill(actor, key, button.label, button.cd ? `contra CD ${button.cd}` : '');
    if (total === null) return null;
  }
  return gmCall('mestre.cartao', { messageId: message.id, id, uuid: actor?.uuid ?? '', total, pick });
}

const queues = new Map();
/** Uma ação por vez em cada cartão, para dois cliques juntos não se apagarem. */
function serial(id, fn) {
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(fn);
  queues.set(id, next);
  return next;
}
async function runAction({ messageId, id, uuid, total, pick }, user) {
  const message = game.messages.get(messageId), state = structuredClone(cardState(message)), type = TYPES.get(state?.kind);
  if (!type || state.ended) return null;
  const button = type.buttons(state).find(b => b.id === id);
  if (!button || (button.gm && !user?.isGM)) throw new Error('Essa ação não está disponível.');
  const actor = uuid ? await fromUuid(uuid) : null;
  if (actor && !user?.isGM && !actor.testUserPermission?.(user, 'OWNER')) throw new Error('Você não controla essa ficha.');
  const result = await type.act(state, { id, actor, uuid, total: total === null ? null : Number(total) || 0, pick });
  if (!result) return null;
  const next = result.state ?? state;
  next.log = [...(next.log ?? []), ...(result.lines ?? [])].slice(-12);
  await message.update({ [PATH]: next });
  return true;
}

function decorate(message, html) {
  const state = cardState(message), type = TYPES.get(state?.kind), box = type && html?.querySelector?.('[data-t20tk-acoes]');
  if (!box) return;
  const buttons = state.ended ? [] : type.buttons(state).filter(b => !b.gm || game.user.isGM);
  box.innerHTML = `${type.body(state)}${cardLog(state.log)}${state.ended ? `<p class="t20tk-chat-note"><b>${escapeHtml(state.ended)}</b></p>` : cardButtons(buttons.map(b => ({ ...b, attrs: `data-acao="${escapeHtml(b.id)}"` })))}`;
  for (const b of box.querySelectorAll('[data-acao]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    b.disabled = true;
    try { await pressCard(message, b.dataset.acao); } catch (error) { log(error); ui.notifications.error(error.message); }
    if (b.isConnected) b.disabled = false;
  });
}

/** Linhas de nome e valor do corpo do cartão. */
export const bodyRows = rows => `<dl class="t20tk-chat-rows">${rows.filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => chatRow(k, v)).join('')}</dl>`;

/** Histórico do cartão, do mais novo para o mais antigo. */
export const cardLog = (lines, max = 6) => (lines?.length ? `<ol class="t20tk-chat-log" aria-label="Histórico">${lines.slice(-max).reverse().map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ol>` : '');

/** Botões de quem joga e, à parte, os do mestre. `buttons`: [{ label, gm, attrs }], com `attrs` já escapado. */
export function cardButtons(buttons) {
  const list = gm => buttons.filter(b => !!b.gm === gm).map(b => `<button type="button" ${b.attrs}>${escapeHtml(b.label)}</button>`).join('');
  const players = list(false), master = list(true);
  return `${players ? `<div class="t20tk-test-list">${players}</div>` : ''}${master ? `<div class="t20tk-chat-gm"><small>Só o mestre</small><div>${master}</div></div>` : ''}`;
}

let installed = false;
export function installCartaoAcoes() {
  if (installed) return;
  installed = true;
  registerGmAction('mestre.cartao', (payload, user) => serial(payload?.messageId, () => runAction(payload ?? {}, user)));
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
