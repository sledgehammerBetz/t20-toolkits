/**
 * Seta Infalível de Talude — ganchos no Foundry.
 * Quando a magia rola o dano, o Toolkit posta um cartão com cada seta e o alvo de cada uma (em rodízio entre os
 * alvos marcados). Quem lançou troca o alvo de uma seta; quem pode mexer nas fichas (o mestre) aplica o dano:
 * cada alvo sofre a soma das suas setas, do tipo do dano da magia. Regras em seta-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, isToolkitMessage } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { isSeta, arrowsFrom, defaultAssignment, damagePerTarget, BOOK } from './seta-rules.js';

const FLAG = 'seta';
const damageRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'damage') ?? null;

/** Dados do cartão a partir da rolagem e dos alvos ({ uuid, name }). */
export function setaData(roll, targets = []) {
  const { arrows, extra, faces } = arrowsFrom(roll);
  if (!arrows.length) return null;
  const type = roll.terms?.[0]?.options?.flavor || 'essencia';
  const list = targets.map(t => ({ uuid: t.uuid, name: t.name }));
  return { arrows, extra, faces, type, targets: list, assign: defaultAssignment(arrows.length, list.length), applied: false };
}

export async function postSetaCard(actor, data) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'poderes', title: 'Seta Infalível de Talude', subtitle: `${data.arrows.length} ${data.faces === 8 ? 'lanças' : 'setas'}`, html: '<div class="t20tk-seta"></div>', note: `Bônus no dano da magia vai em uma seta só (${BOOK}).` }),
    flags: { [MODULE_ID]: { [FLAG]: data } }
  });
}

function bodyHtml(message, data) {
  const canEdit = message.isOwner && !data.applied;
  const opts = sel => data.targets.map((t, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('');
  const arrows = data.arrows.map((a, i) => {
    const bonus = i === 0 && data.extra ? ` <small>(${data.extra > 0 ? '+' : ''}${data.extra} de bônus)</small>` : '';
    const target = data.targets.length
      ? `<select data-t20tk-seta-arrow="${i}" ${canEdit ? '' : 'disabled'}>${opts(Number(data.assign[i]) || 0)}</select>`
      : '<em>sem alvo</em>';
    return `<li><b>${a.value}</b>${bonus} → ${target}</li>`;
  }).join('');
  const totals = damagePerTarget(data, data.assign, data.targets.length);
  const sum = data.targets.map((t, i) => `<div><dt>${escapeHtml(t.name)}</dt><dd>${Math.max(0, totals[i])} de ${escapeHtml(data.type)}</dd></div>`).join('');
  const button = !data.targets.length ? '<p class="t20tk-chat-note">Marque os alvos (tecla T) antes de lançar para o Toolkit distribuir as setas.</p>'
    : data.applied ? '<p class="t20tk-chat-note">Dano aplicado.</p>'
      : '<button type="button" data-t20tk-seta-apply><i class="fa-solid fa-burst" inert></i> Aplicar o dano</button>';
  return `<ol class="t20tk-seta-list">${arrows}</ol>${sum ? `<dl class="t20tk-chat-rows">${sum}</dl>` : ''}${button}`;
}

/** Aplica o dano de cada alvo. Só quem pode mexer em todas as fichas (o mestre, em geral). */
export async function applySeta(message) {
  const data = message.getFlag(MODULE_ID, FLAG);
  if (!data || data.applied) return [];
  const totals = damagePerTarget(data, data.assign, data.targets.length);
  const actors = data.targets.map(t => { const d = fromUuidSync(t.uuid); return d?.actor ?? d ?? null; });
  if (actors.some(a => a && !a.isOwner)) { ui.notifications.warn('Seta Infalível: só quem controla os alvos (o mestre) aplica o dano.'); return []; }
  const done = [];
  for (const [i, actor] of actors.entries()) {
    const n = Math.max(0, totals[i]);
    if (!actor || !n) continue;
    const roll = await new Roll(`${n}[${data.type}]`).evaluate();
    await actor.applyDamageV2(roll, 1, 'dano');
    done.push({ name: data.targets[i].name, damage: n });
  }
  await message.setFlag(MODULE_ID, FLAG, { ...data, applied: true });
  return done;
}

let installed = false;
export function installSeta(enabled) {
  if (installed) return;
  installed = true;
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id || !enabled() || isToolkitMessage(message)) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const item = actor && messageItem(actor, message);
    const roll = damageRoll(message);
    if (!isSeta(item) || !roll) return;
    const targets = [...(game.user?.targets ?? [])].map(t => ({ uuid: t.document?.uuid ?? '', name: t.name }));
    const data = setaData(roll, targets);
    if (data) await postSetaCard(actor, data).catch(error => console.error('[T20 Toolkit] Seta Infalível:', error));
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const box = html?.querySelector?.('.t20tk-seta');
    const data = message.getFlag?.(MODULE_ID, FLAG);
    if (!box || !data) return;
    box.innerHTML = bodyHtml(message, data);
    for (const select of box.querySelectorAll('[data-t20tk-seta-arrow]')) {
      select.addEventListener('change', async () => {
        const assign = [...data.assign];
        assign[Number(select.dataset.t20tkSetaArrow)] = Number(select.value);
        await message.setFlag(MODULE_ID, FLAG, { ...data, assign });
      });
    }
    box.querySelector('[data-t20tk-seta-apply]')?.addEventListener('click', async ev => {
      ev.currentTarget.disabled = true;
      try { await applySeta(message); }
      catch (error) { console.error('[T20 Toolkit] Seta Infalível:', error); ev.currentTarget.disabled = false; }
    });
  });
}
