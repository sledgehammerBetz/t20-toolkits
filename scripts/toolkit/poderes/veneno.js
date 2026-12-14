/**
 * Venenos de perda de vida recorrente — ganchos no Foundry.
 * Quando um personagem usa um dos venenos do catálogo (Cicuta, Névoa Tóxica, Peçonha Concentrada, Peçonha Potente,
 * Pó de Lich), o Toolkit posta um cartão com os alvos e os botões Falhou / Passou (o teste de Fortitude é da mesa).
 *  - Falhou: perde PV na hora, fica envenenado e perde de novo no início de cada turno até acabar as rodadas.
 *  - Passou: perde PV uma vez (o efeito entre parênteses do livro).
 *  - Imune a veneno (condição ou categoria nas imunidades): nada.
 * Curar a condição envenenado encerra todos os venenos. Vários venenos se acumulam. Regras em veneno-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, isToolkitMessage } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { hookName } from '../core/events-rules.js';
import { POISONS, BOOK, poisonByName, isImmune, failedEntry, tick } from './veneno-rules.js';

const FLAG = 'venenos';
const TICK = 'venenosTurno';
const STATUS = 'envenenado';

export const activePoisons = actor => [...(actor?.getFlag?.(MODULE_ID, FLAG) ?? [])];
const immune = (actor, poison) => isImmune(actor?.system?.tracos?.ic?.value, poison);
const actorOf = uuid => { const d = fromUuidSync(uuid); return d?.actor ?? d ?? null; };

/** Perda de vida (ignora RD) pelo sistema. */
async function lose(actor, formula) {
  const roll = await new Roll(`${formula}[perda]`).evaluate();
  await actor.applyDamageV2(roll, 1, 'dano');
  return roll.total;
}

/**
 * Aplica o resultado do teste de Fortitude contra um veneno.
 * @param {Actor} actor
 * @param {object|string} poison  entrada de POISONS ou nome
 * @param {boolean} failed
 * @returns {{ immune?:boolean, lost?:number, rounds?:number }}
 */
export async function applyPoison(actor, poison, failed) {
  const p = typeof poison === 'string' ? poisonByName(poison) : poison;
  if (!actor || !p) return {};
  if (immune(actor, p)) return { immune: true };
  const lost = await lose(actor, p.formula);
  if (!failed) return { lost };
  const entry = failedEntry(p, foundry.utils.randomID());
  if (entry.rounds > 0) {
    await actor.setFlag(MODULE_ID, FLAG, [...activePoisons(actor), entry]);
    if (!actor.statuses?.has?.(STATUS)) await actor.toggleStatusEffect(STATUS, { active: true });
  }
  return { lost, rounds: entry.rounds };
}

/** Início do turno da vítima: rola cada veneno ativo. Devolve as linhas do cartão. */
export async function poisonTurn(actor) {
  const active = activePoisons(actor);
  if (!active.length) return [];
  const { roll, keep } = tick(active);
  const lines = [];
  for (const v of roll) lines.push([v.name, `perdeu ${await lose(actor, v.formula)} PV${v.rounds > 1 ? ` (faltam ${v.rounds - 1})` : ' (acabou)'}`]);
  await actor.setFlag(MODULE_ID, FLAG, keep);
  if (!keep.length && actor.statuses?.has?.(STATUS)) await actor.toggleStatusEffect(STATUS, { active: false });
  return lines;
}

function cardHtml(poison, targets) {
  const rows = targets.map((t, i) => `<li><b>${escapeHtml(t.name)}</b>
    <button type="button" data-t20tk-veneno="fail" data-i="${i}">Falhou</button>
    <button type="button" data-t20tk-veneno="pass" data-i="${i}">Passou</button></li>`).join('');
  const text = `${poison.via}: perde ${poison.formula} PV por rodada durante ${poison.rounds} rodadas (quem passa perde ${poison.formula} PV uma vez)${poison.cd ? `; CD +${poison.cd}` : ''}.`;
  return `<p>${escapeHtml(text)}</p>${targets.length ? `<ul class="t20tk-veneno-list">${rows}</ul>` : '<p class="t20tk-chat-note">Marque os alvos (tecla T) antes de usar o veneno para o Toolkit acompanhar as rodadas.</p>'}`;
}

export async function postPoisonCard(actor, poison, targets) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'poderes', title: poison.name, subtitle: 'Teste de Fortitude', html: cardHtml(poison, targets), note: `Curar a condição envenenado encerra o veneno (${BOOK}).` }),
    flags: { [MODULE_ID]: { veneno: { id: poison.id, targets, done: [] } } }
  });
}

async function onButton(message, button) {
  const data = message.getFlag(MODULE_ID, 'veneno');
  const poison = POISONS.find(p => p.id === data?.id);
  const i = Number(button.dataset.i);
  const target = data?.targets?.[i];
  if (!poison || !target || data.done?.includes(i)) return;
  const actor = actorOf(target.uuid);
  if (!actor?.isOwner) { ui.notifications.warn('Veneno: só quem controla o alvo (o mestre) aplica o resultado.'); return; }
  const r = await applyPoison(actor, poison, button.dataset.t20tkVeneno === 'fail');
  if (message.isOwner || game.user.isGM) await message.setFlag(MODULE_ID, 'veneno', { ...data, done: [...(data.done ?? []), i] });
  const text = r.immune ? 'é imune a veneno' : `perdeu ${r.lost} PV${r.rounds ? ` e fica envenenado por mais ${r.rounds} rodada${r.rounds > 1 ? 's' : ''}` : ''}${poison.note ? `. ${poison.note}` : ''}`;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: poison.name, rows: [[actor.name, text]] }) });
}

let installed = false;
export function installVeneno(enabled) {
  if (installed) return;
  installed = true;
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id || !enabled() || isToolkitMessage(message)) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const item = actor && messageItem(actor, message);
    const poison = item && poisonByName(item.name);
    if (!poison) return;
    const targets = [...(game.user?.targets ?? [])].map(t => ({ uuid: t.document?.uuid ?? '', name: t.name }));
    await postPoisonCard(actor, poison, targets).catch(error => console.error('[T20 Toolkit] Veneno:', error));
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const data = message.getFlag?.(MODULE_ID, 'veneno');
    if (!data) return;
    for (const button of html?.querySelectorAll?.('[data-t20tk-veneno]') ?? []) {
      if (data.done?.includes(Number(button.dataset.i))) { button.disabled = true; continue; }
      button.addEventListener('click', async ev => {
        ev.preventDefault();
        button.disabled = true;
        try { await onButton(message, button); }
        catch (error) { console.error('[T20 Toolkit] Veneno:', error); button.disabled = false; }
      });
    }
  });
  // Início do turno da vítima: evento t20Toolkit.turnStart da camada de eventos (só o mestre ativo grava, uma vez por turno).
  Hooks.on(hookName('turnStart'), async ({ writer, combat, actor, round, turn }) => {
    if (!writer || !enabled()) return;
    if (!actor || !activePoisons(actor).length) return;
    const key = `${combat?.id}:${round}:${turn}`;
    if (actor.getFlag(MODULE_ID, TICK) === key) return;
    await actor.setFlag(MODULE_ID, TICK, key);
    try {
      const lines = await poisonTurn(actor);
      if (lines.length) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Veneno', rows: lines }) });
    } catch (error) { console.error('[T20 Toolkit] Veneno:', error); }
  });
  // Curou a condição: os venenos acabam.
  Hooks.on('deleteActiveEffect', async (effect, _options, userId) => {
    if (userId !== game.user.id || !effect.statuses?.has?.(STATUS)) return;
    const actor = effect.parent;
    if (actor?.documentName === 'Actor' && activePoisons(actor).length) await actor.setFlag(MODULE_ID, FLAG, []);
  });
}
