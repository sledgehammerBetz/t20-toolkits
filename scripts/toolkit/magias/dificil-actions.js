/**
 * Conjuração em dificuldade — cartão no chat (regra da mesa `castChecks`).
 * Quem lança uma magia caído, agarrado ou (arcana) de armadura recebe um cartão com os testes, a CD já somada e o botão
 * para rolar. Se um deles falha, o cartão avisa que a magia se perdeu e encerra a conjuração ativa dela.
 * Fúria e Transformação de Guerra impedem conjurar: o Toolkit pergunta antes (um poder pode dar exceção).
 * Regras em dificil-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, actorClasses } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { registerUseGate } from '../core/events.js';
import { chatCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { castChecks, castOutcome, withCheckResult } from './dificil-rules.js';

export const DIFICIL_FLAG = 'conjuracaoDificil';
const log = error => console.error('[T20 Toolkit] Conjuração em dificuldade:', error);
const OTHER_SOURCES = ['raca', 'poder', 'usurpar'];
const worn = item => !!(item.system?.equipado || item.system?.equipado2?.slot > 0);
const requestOf = message => message?.flags?.[MODULE_ID]?.[DIFICIL_FLAG] ?? null;

/** Testes que esta conjuração pede (lê a ficha e o cartão do sistema). */
export function checksFor(actor, item, message) {
  const t20 = message?.flags?.tormenta20 ?? {};
  const armor = [...(actor?.items ?? [])].find(i => i.type === 'equipamento' && ['leve', 'pesada'].includes(i.system?.tipo) && worn(i));
  const learnedBy = item?.flags?.[MODULE_ID]?.learnedBy ?? '';
  const casters = actorClasses(actor).map(c => c.key).filter(k => k === 'arcanista' || k === 'bardo');
  const player = actor?.type === 'character';
  return castChecks({
    cost: Number(t20.itemData?.ativacao?.custo) || 0,
    statuses: actor?.statuses ?? [],
    arcane: player && item?.system?.tipo === 'arc',
    armor: armor?.system?.tipo ?? '',
    penalty: actor?.system?.attributes?.defesa?.pda,
    exempt: OTHER_SOURCES.includes(learnedBy),
    bard: learnedBy === 'bardo' || (casters.length === 1 && casters[0] === 'bardo'),
    discreet: (t20.onUseEffects ?? []).some(e => fold(e?.name ?? e?.label ?? '').includes('magia discreta'))
  });
}

/** Posta o cartão dos testes, se a conjuração pede algum. `castId`: conjuração ativa que acaba se a magia se perder. */
export async function askCastChecks(actor, item, message, castId = '') {
  if (!getTableRules().castChecks || !actor || !item) return null;
  const checks = checksFor(actor, item, message);
  if (!checks.length) return null;
  const request = { actor: actor.uuid, name: actor.name, spell: item.name, castId, checks, results: {} };
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: `Conjurar em dificuldade: ${item.name}`, tone: 'warning', html: '<div class="t20tk-test-list" data-t20tk-dificil></div>', note: 'Falhou: a magia se perde e os PM são gastos mesmo assim.' }),
    flags: { [MODULE_ID]: { [DIFICIL_FLAG]: request } },
    ...(actor.hasPlayerOwner ? {} : { whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id) })
  });
}

/** Rola um dos testes do cartão. Só quem controla quem lançou e pode mudar o cartão. */
export async function rollCastCheck(messageId, id, event = null) {
  const message = game.messages.get(messageId);
  const request = requestOf(message);
  const check = request?.checks.find(c => c.id === id);
  if (!check || request.results?.[id]) return null;
  const doc = await fromUuid(request.actor);
  const actor = doc?.documentName === 'Token' ? doc.actor : doc;
  if (!actor?.isOwner || !message.isOwner) { ui.notifications.warn('Quem lançou a magia (ou o mestre) rola este teste.'); return null; }
  const roll = await actor.rollPericia(check.skill, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  const total = roll.total + check.mod;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${labelOf(actor, check.skill)} para conjurar ${request.spell} (CD ${check.dc})${check.mod ? `; ${check.mod} de armadura, total ${total}` : ''}`,
    flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: check.skill } } }
  });
  const next = withCheckResult(requestOf(message), id, total);
  await message.update({ [`flags.${MODULE_ID}.${DIFICIL_FLAG}`]: next });
  if (castOutcome(next) === 'perdida' && next.castId) {
    const { activeCastings, endCasting } = await import('./magias-actions.js');
    if (activeCastings(actor).some(c => c.id === next.castId)) await endCasting(actor, next.castId, { motivo: 'magia perdida' });
  }
  return next;
}

const labelOf = (actor, skill) => {
  const label = actor?.system?.pericias?.[skill]?.label;
  return (label && game.i18n?.localize?.(label)) || label || { vont: 'Vontade', mist: 'Misticismo' }[skill];
};

function decorate(message, html) {
  const request = requestOf(message);
  const box = request && html?.querySelector?.('[data-t20tk-dificil]');
  if (!box || box.childElementCount) return;
  const end = castOutcome(request);
  box.innerHTML = request.checks.map(c => {
    const done = request.results?.[c.id];
    const text = `${escapeHtml(c.reason)}: ${{ vont: 'Vontade', mist: 'Misticismo' }[c.skill]} CD ${c.dc}${c.mod ? ` (${c.mod} de armadura)` : ''}`;
    if (done) return `<p>${text}: <b>${done.total}, ${done.passed ? 'passou' : 'falhou'}</b></p>`;
    return end || !message.isOwner ? `<p>${text}</p>` : `<p>${text} <button type="button" data-t20tk-dificil-roll="${escapeHtml(c.id)}">Rolar</button></p>`;
  }).join('') + (end ? `<p><b>${end === 'perdida' ? 'A magia se perdeu.' : 'A magia foi lançada.'}</b></p>` : '');
  for (const button of box.querySelectorAll('[data-t20tk-dificil-roll]')) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      button.disabled = true;
      try { await rollCastCheck(message.id, button.dataset.t20tkDificilRoll, ev); } catch (error) { log(error); ui.notifications.error(error.message); }
      finally { if (button.isConnected) button.disabled = false; }
    });
  }
}

/** Efeito ligado que impede lançar magias (Fúria, JdA p. 41; Transformação de Guerra), ou ''. */
export const castBlocker = actor => [...(actor?.appliedEffects ?? actor?.effects ?? [])]
  .find(e => !e.disabled && /^(furia( divina)?|transformacao de guerra)$/.test(fold(e.name).trim()))?.name ?? '';

async function blockerGate(item) {
  if (item?.type !== 'magia' || !getTableRules().castChecks) return true;
  const name = castBlocker(item.actor);
  if (!name) return true;
  return !!(await toolkitDialog().confirm({
    window: { title: 'Conjuração impedida' },
    content: `<p>${escapeHtml(item.actor.name)} está sob efeito de <b>${escapeHtml(name)}</b> e não pode lançar magias.</p><p>Lançar mesmo assim?</p>`,
    rejectClose: false
  }));
}

let installed = false;
export function installDificil() {
  if (installed) return;
  installed = true;
  registerUseGate('conjuracaoImpedida', blockerGate);
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
