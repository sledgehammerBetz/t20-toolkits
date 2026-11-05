/**
 * Baluarte do Cavaleiro (JdA p. 53) — ganchos no Foundry.
 *  - Janela de uso: o aumento de +2 fica limitado pelo nível (5º, 9º, 13º, 17º) e as opções de aliados só
 *    abrem no 7º (adjacentes) e no 15º (alcance curto).
 *  - Depois do uso: o bônus calculado pelo sistema vai para o cavaleiro e, com a opção de aliados, para os
 *    aliados adjacentes ou a até 9 m (o mestre aplica pelo socket nas fichas de outros jogadores).
 *  - O mestre tira esses efeitos no início do próximo turno do cavaleiro.
 * Regras em baluarte-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, actorClasses, actorLevel } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { enabled } from './poderes-actions.js';
import { tokenDistance } from './aura-actions.js';
import { BALUARTE_BOOK, SHORT_RANGE, baluarteKind, baluarteDecide, allyReach, touching, untilNextTurnStart, startedNextTurn } from './baluarte-rules.js';

const FLAG = 'baluarteAte';
const log = error => console.error('[T20 Toolkit] Baluarte:', error);
const isBaluarte = item => item?.type === 'poder' && fold(item.name) === 'baluarte';

/** Nível de cavaleiro (o poder pode ter vindo de outra fonte: aí vale o nível de personagem). */
export function baluarteLevel(actor) {
  const cav = actorClasses(actor).find(c => c.key.startsWith('cavaleiro'));
  return cav?.level ?? actorLevel(actor);
}

/* ---------- janela de uso ---------- */

function onAbilityDialog(app, html) {
  if (!enabled()) return;
  const item = app?.item;
  const actor = item?.actor;
  if (!actor || !isBaluarte(item)) return;
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  const level = baluarteLevel(actor);
  const notes = [];
  for (const input of root.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const id = input.name.split('.')[1];
    const effect = item.effects?.get?.(id) ?? actor.effects?.get?.(id);
    const kind = baluarteKind(effect?.name);
    const d = kind ? baluarteDecide(kind, level) : null;
    if (!d) continue;
    if (d.max !== undefined && input.type === 'number') {
      input.max = String(d.max);
      const clamp = () => { if (Number(input.value) > d.max) { input.value = String(d.max); input.dispatchEvent(new Event('change', { bubbles: true })); } };
      input.addEventListener('change', clamp);
      input.addEventListener('input', clamp);
      clamp();
      if (!d.max) input.disabled = true;
    }
    if (d.check !== undefined && input.type === 'checkbox') { input.checked = d.check; input.dispatchEvent(new Event('change', { bubbles: true })); }
    if (d.disable) input.disabled = true;
    if (d.note) { input.closest('li')?.setAttribute('title', d.note); notes.push(d.note); }
  }
  if (notes.length) root.querySelector('form')?.insertAdjacentHTML('afterbegin', `<p class="notes t20tk-poderes-notes">${notes.map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- depois do uso ---------- */

function tokenOf(actor, speaker) {
  if (speaker?.token) {
    const t = game.scenes?.get(speaker.scene)?.tokens?.get(speaker.token);
    if (t) return t;
  }
  return actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;
}

const rect = t => {
  const size = Number(t.parent?.grid?.size) || 100;
  return { x: t.x / size, y: t.y / size, w: Number(t.width) || 1, h: Number(t.height) || 1 };
};

/** Aliados do cavaleiro que recebem o bônus (mesma disposição, sem ele). */
export function baluarteAllies(sourceToken, reach) {
  if (!sourceToken?.parent || !reach) return [];
  return [...sourceToken.parent.tokens].filter(t => t.id !== sourceToken.id && t.actor && t.actor !== sourceToken.actor
    && t.disposition === sourceToken.disposition
    && (reach === 'curto' ? tokenDistance(sourceToken, t) <= SHORT_RANGE : touching(rect(sourceToken), rect(t))));
}

function turnNow(actor) {
  const c = game.combat?.started ? game.combat : null;
  if (!c) return { combat: null, round: 0, turn: 0 };
  const idx = c.turns.findIndex(t => t.actor?.id === actor?.id);
  return { combat: c.id, round: Number(c.round) || 0, turn: idx >= 0 ? idx : Number(c.turn) || 0 };
}

/** Dados do efeito para uma ficha (copia o efeito que o sistema montou, com a duração do Toolkit). */
export function baluarteEffectData(effect, { until, origin, from }) {
  const data = foundry.utils.deepClone(effect);
  delete data._id;
  data.name = from ? `Baluarte (${from})` : (data.name || 'Baluarte');
  data.origin = origin;
  data.disabled = false;
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, { tormenta20: { durationScene: !until }, [MODULE_ID]: { [FLAG]: until ?? null, baluarte: true } });
  return data;
}

async function createOn(actor, data) {
  // Um Baluarte por vez: o novo substitui o anterior.
  const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.baluarte && e.name === data.name).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  await actor.createEmbeddedDocuments('ActiveEffect', [data]);
}

async function gmApply({ sourceUuid, targetUuids = [], data }, user) {
  const source = await fromUuid(sourceUuid);
  if (!source?.testUserPermission?.(user, 'OWNER')) throw new Error('Sem permissão.');
  let n = 0;
  for (const uuid of targetUuids) {
    const t = await fromUuid(uuid);
    if (t?.actor) { await createOn(t.actor, data); n++; }
  }
  return n;
}

/** Lê o uso do Baluarte e entrega o bônus. Devolve as linhas do cartão. */
export async function afterBaluarte(actor, message, { token = tokenOf(actor, message?.speaker) } = {}) {
  const effects = message?.flags?.tormenta20?.effects ?? [];
  const effect = effects.map(e => e?.[0]).find(e => fold(e?.name) === 'baluarte') ?? effects[0]?.[0];
  if (!effect) return [];
  const used = (message.flags?.tormenta20?.onUseEffects ?? []).map(u => baluarteKind(u?.description)).filter(Boolean);
  const reach = allyReach(used);
  const until = untilNextTurnStart(turnNow(actor));
  const bonus = effect.changes?.find?.(c => c.key === 'system.attributes.defesa.bonus')?.value;
  const lasts = until ? 'até o início do seu próximo turno' : 'até o fim da cena (fora de combate)';
  await createOn(actor, baluarteEffectData(effect, { until, origin: actor.uuid }));
  const lines = [['Baluarte', `${actor.name}: ${bonus ?? '+2'} na Defesa e nos testes de resistência ${lasts}.`]];
  if (!reach) return lines;
  const allies = baluarteAllies(token, reach);
  if (!allies.length) {
    lines.push(['Aliados', reach === 'curto' ? 'nenhum aliado a até 9 m.' : 'nenhum aliado adjacente.']);
    return lines;
  }
  const data = baluarteEffectData(effect, { until, origin: actor.uuid, from: actor.name });
  const mine = allies.filter(t => t.actor.isOwner), others = allies.filter(t => !t.actor.isOwner);
  for (const t of mine) await createOn(t.actor, data);
  let failed = [];
  if (others.length) {
    try { await gmCall('poderes.baluarte', { sourceUuid: actor.uuid, targetUuids: others.map(t => t.uuid), data }); }
    catch (error) { log(error); failed = others; }
  }
  const ok = allies.filter(t => !failed.includes(t));
  if (ok.length) lines.push(['Aliados', `${ok.map(t => t.name).join(', ')} recebem o mesmo bônus.`]);
  if (failed.length) lines.push(['Aliados', `aplique à mão em ${failed.map(t => t.name).join(', ')} (precisa de um mestre conectado).`]);
  return lines;
}

async function postLines(actor, lines) {
  if (!lines.length) return;
  const html = `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl><p class="t20tk-chat-note">Já aplicado: não precisa clicar no efeito do cartão do sistema.</p>`;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Baluarte', subtitle: BALUARTE_BOOK, html }), flags: { [MODULE_ID]: { baluarte: true } } });
}

const messageItem = (actor, message) => {
  const id = String(message?.content ?? '').match(/data-item-id="([^"]+)"/)?.[1];
  return id ? actor.items.get(id) : null;
};

/* ---------- fim da duração ---------- */

export async function expireBaluarte(combat = game.combat) {
  if (!game.user?.isGM || !combat) return;
  const now = { combat: combat.id, round: Number(combat.round) || 0, turn: Number(combat.turn) || 0 };
  for (const actor of new Set([...(canvas?.scene?.tokens ?? [])].map(t => t.actor).concat(combat.combatants.map(c => c.actor)).filter(Boolean))) {
    const ids = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.baluarte && startedNextTurn(e.flags[MODULE_ID][FLAG], now)).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids).catch(log);
  }
}

/* ---------- ganchos ---------- */

let installed = false;
export function installBaluarte() {
  if (installed) return;
  installed = true;
  registerGmAction('poderes.baluarte', gmApply);
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onAbilityDialog(app, html); } catch (error) { log(error); } });
  Hooks.on('createChatMessage', async (message, _o, userId) => {
    if (userId !== game.user.id || !enabled() || message.flags?.[MODULE_ID]) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor?.isOwner || !isBaluarte(messageItem(actor, message))) return;
    try { await postLines(actor, await afterBaluarte(actor, message)); } catch (error) { log(error); }
  });
  Hooks.on('updateCombat', (combat, change) => {
    if (!('turn' in (change ?? {}) || 'round' in (change ?? {}))) return;
    expireBaluarte(combat).catch(log);
  });
  Hooks.on('deleteCombat', async combat => {
    if (!game.user?.isGM) return;
    const actors = new Set([...(game.actors ?? [])].concat([...(canvas?.scene?.tokens ?? [])].map(t => t.actor)).filter(Boolean));
    for (const actor of actors) {
      const ids = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.baluarte && e.flags[MODULE_ID][FLAG]?.combat === combat.id).map(e => e.id);
      if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids).catch(log);
    }
  });
}
