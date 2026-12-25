/**
 * Ataques de oportunidade na mesa (regras em oportunidade-rules.js): durante um combate, o Toolkit percebe o que provoca o
 * ataque, confere no mapa quem ameaça e posta um cartão com um botão por inimigo que ainda pode reagir na rodada.
 * O ataque é rolado na ficha. Regra opcional, desligada por padrão; precisa de cena com grade quadrada.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { spendActorUse, usesLeft } from '../core/events.js';
import { rectOf, standing, tokenOf } from '../mesa/janela.js';
import { naturalReach, weaponReach } from '../mesa/janela-rules.js';
import { chatCard } from '../ui/chat.js';
import { BOOK, REASONS, attacksPerRound, canReact, provokes, threatsAt, threatsLeft, defensiveDC } from './oportunidade-rules.js';

export const OPPORTUNITY_FLAG = 'oportunidade';
const log = error => console.error('[T20 Toolkit] Ataque de oportunidade:', error);
const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const active = () => !!(getTableRules().opportunity && game.combat?.started && canvas?.ready && canvas.grid?.isSquare);
const maxFor = actor => attacksPerRound({ type: actor?.type, nd: actor?.system?.attributes?.nd });

function reachOf(actor) {
  const size = actor?.system?.tracos?.tamanho ?? 'med';
  const long = [...(actor?.items ?? [])].some(i => i.type === 'arma' && i.system?.propriedades?.alo && (i.system.equipado || i.system.equipado2?.slot));
  return long ? weaponReach(size, { propriedades: { alo: true } }) : naturalReach(size);
}

/** Inimigos de `token` na cena que ainda podem reagir. */
function enemiesOf(token) {
  const { HOSTILE, FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
  const other = { [HOSTILE]: FRIENDLY, [FRIENDLY]: HOSTILE }[token.document.disposition];
  if (other === undefined) return [];
  return canvas.tokens.placeables
    .filter(t => t !== token && t.document.disposition === other && !t.document.hidden && standing(t) && canReact(t.actor.statuses) && usesLeft(t.actor, OPPORTUNITY_FLAG, { per: 'rodada', max: maxFor(t.actor) }) > 0)
    .map(t => ({ id: t.id, uuid: t.document.uuid, name: t.name, rect: rectOf(t), reach: reachOf(t.actor) }));
}

function post(token, reason, threats, note = '') {
  if (!threats.length) return null;
  return ChatMessage.create({
    speaker: { alias: 'Combate' },
    content: chatCard({ tool: 'mesa', tone: 'warning', title: `${token.name} ${REASONS[reason]}`, subtitle: 'ataque de oportunidade', html: '<div data-t20tk-oport></div>', note: [note, BOOK].filter(Boolean).join(' ') }),
    flags: { [MODULE_ID]: { [OPPORTUNITY_FLAG]: { round: game.combat.round, threats: threats.map(({ uuid, name }) => ({ uuid, name })) } } }
  });
}

async function onRoll({ writer, item, actor, attack, targets = [] }) {
  if (!writer || !active() || !item) return;
  const reason = provokes(item, [...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => i.name));
  if (!reason || (reason === 'distancia' && !attack)) return;
  const token = tokenOf(actor);
  if (!token) return;
  // Magia de toque não provoca do próprio alvo.
  const touch = reason === 'magia' && item.system?.alcance === 'touch';
  const threats = threatsAt(rectOf(token), enemiesOf(token)).filter(t => !(touch && targets.includes(t.uuid)));
  await post(token, reason, threats, reason === 'magia' ? `Conjuração defensiva: Vontade CD ${defensiveDC(item.system?.ativacao?.custo)} mais os aprimoramentos; se falhar, a magia se perde.` : '');
}

const turnMoves = new Map();   // token → { turn, path, seen }

async function onMove(document, movement, _operation, user) {
  if (user?.id !== game.user?.id || !active() || game.combat.combatant?.tokenId !== document.id) return;
  const token = document.object;
  if (!token) return;
  const turn = `${game.combat.id}.${game.combat.round}.${game.combat.turn}`;
  let entry = turnMoves.get(document.id);
  const size = rectOf(token);
  const at = o => ({ x: o.j, y: o.i, w: size.w, h: size.h });
  const points = [movement.origin, ...(movement.passed?.waypoints ?? [])].map(p => ({ x: p.x + 1, y: p.y + 1 }));
  const path = canvas.grid.getDirectPath(points).map(at);
  if (path.length < 2) return;
  if (entry?.turn !== turn) { entry = { turn, path: [], seen: new Set() }; turnMoves.set(document.id, entry); }
  entry.path = entry.path.length ? [...entry.path, ...path.slice(1)] : path;
  // Um quadrado só pode ser a ação Reposicionar, que não provoca.
  if (entry.path.length < 3) return;
  const threats = threatsLeft(entry.path, enemiesOf(token)).filter(t => !entry.seen.has(t.uuid));
  threats.forEach(t => entry.seen.add(t.uuid));
  await post(token, 'mover', threats, 'Não vale para Recuar, para o movimento de Bater e Correr ou Carga de Cavalaria, nem contra quem foi vencido em Acrobacia.');
}

async function onStandUp(effect, _options, userId) {
  if (userId !== game.user?.id || !active() || !effect.statuses?.has?.('caido')) return;
  const actor = effect.parent?.documentName === 'Actor' ? effect.parent : null;
  if (!actor || game.combat.combatant?.actor?.uuid !== actor.uuid) return;
  const token = tokenOf(actor);
  if (token) await post(token, 'levantar', threatsAt(rectOf(token), enemiesOf(token)), 'Não vale se foi ação livre.');
}

function decorate(message, html) {
  const card = message.flags?.[MODULE_ID]?.[OPPORTUNITY_FLAG], box = card && html?.querySelector?.('[data-t20tk-oport]');
  if (!box) return;
  const now = game.combat?.started && game.combat.round === card.round;
  box.innerHTML = `<div class="t20tk-test-row">${card.threats.map((t, i) => {
    const actor = actorNow(t.uuid);
    const ok = now && actor?.isOwner && usesLeft(actor, OPPORTUNITY_FLAG, { per: 'rodada', max: maxFor(actor) }) > 0;
    return `<button type="button" data-t20tk-oport-de="${i}" ${ok ? '' : 'disabled'}>${escapeHtml(t.name)} ataca</button>`;
  }).join('')}</div>`;
  for (const b of box.querySelectorAll('[data-t20tk-oport-de]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    b.disabled = true;
    try {
      const actor = actorNow(card.threats[Number(b.dataset.t20tkOportDe)].uuid);
      const r = await spendActorUse(actor, OPPORTUNITY_FLAG, { per: 'rodada', max: maxFor(actor) });
      if (!r?.ok) { ui.notifications.warn(`${actor.name} já usou os ataques de oportunidade desta rodada.`); return; }
      ui.notifications.info(`${actor.name}: role um ataque corpo a corpo na ficha.`);
      actor.sheet?.render(true);
    } catch (error) { log(error); ui.notifications.error(error.message); }
  });
}

let installed = false;
export function installOportunidade() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('roll'), p => { onRoll(p).catch(log); });
  Hooks.on('moveToken', (...args) => { onMove(...args).catch(log); });
  Hooks.on('deleteActiveEffect', (...args) => { onStandUp(...args).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
