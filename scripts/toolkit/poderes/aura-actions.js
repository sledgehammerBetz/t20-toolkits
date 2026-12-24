/**
 * Aura Sagrada e poderes de aura — ganchos no Foundry.
 * Quem cuida das cópias da aura nos aliados é o mestre (pode editar qualquer ficha): a cada movimento de token,
 * token criado/apagado ou aura ligada/desligada, o Toolkit recalcula quem está no raio.
 * No início do turno do paladino, o chat traz botões de Aura de Cura e Aura Ardente.
 * A Aura de Invencibilidade corta o primeiro dano da cena no próprio update de PV.
 * Auras dos devotos (Medo, Paz, Restauradora) em aura-devoto.js; a Aura de Medo é recalculada junto.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { isActiveGM } from '../core/socket.js';
import { enabled, sceneKey } from './poderes-actions.js';
import { installDevoto, syncMedo } from './aura-devoto.js';
import { installAuraModelo } from './aura-modelo.js';
import { AURA_NAME, isAuraSource, auraRadius, auraAmount, burnsIn, healHurts, planAura, diffMirrors, isDamage } from './aura-rules.js';

const auraFlag = e => e?.flags?.[MODULE_ID]?.aura ?? null;
const car = actor => Number(actor?.system?.atributos?.car?.value) || 0;

/**
 * O efeito "Aura Sagrada" é do próprio paladino (origem num item dele). Se o jogador aplicou o efeito do sistema
 * também nos aliados pelo chat, as cópias têm origem na ficha do paladino e não contam como fonte.
 */
const ownAura = (actor, e) => isAuraSource(e, MODULE_ID) && (!e.origin || String(e.origin).includes(actor.id));
const sourceEffect = actor => [...(actor?.effects ?? [])].find(e => ownAura(actor, e));
export const auraActive = actor => !!sourceEffect(actor);

/** Distância em metros entre os centros de dois tokens (régua do Foundry na cena aberta; senão, em linha reta). */
export function tokenDistance(a, b) {
  if (!a || !b) return Infinity;
  const grid = a.parent?.grid ?? canvas?.grid;
  const size = Number(grid?.size) || 100;
  const center = t => t.object?.center ?? { x: t.x + (Number(t.width) || 1) * size / 2, y: t.y + (Number(t.height) || 1) * size / 2 };
  const ca = center(a), cb = center(b);
  if (a.parent && a.parent === canvas?.scene && canvas.grid?.measurePath) {
    try { return canvas.grid.measurePath([ca, cb]).distance; } catch { /* segue em linha reta */ }
  }
  return Math.hypot(ca.x - cb.x, ca.y - cb.y) / size * (Number(grid?.distance) || 1.5);
}

/** Tokens de paladino com a aura ativa na cena. */
export function auraSources(scene = canvas?.scene) {
  return [...(scene?.tokens ?? [])].filter(t => t.actor && auraActive(t.actor)).map(t => ({
    id: t.id, token: t, actor: t.actor, disposition: t.disposition, car: car(t.actor),
    radius: auraRadius(hasPower(t.actor, 'Aura Poderosa')), invencivel: hasPower(t.actor, 'Aura de Invencibilidade')
  }));
}

/** Tokens dentro da aura de um paladino (sem ele), na cena do token dele. `filter` decide quem entra. */
export function tokensInAura(source, filter = () => true, scene = source.token?.parent ?? canvas?.scene) {
  return [...(scene?.tokens ?? [])].filter(t => t.id !== source.id && t.actor && filter(t) && tokenDistance(source.token, t) <= source.radius);
}

function mirrorData(source) {
  const e = sourceEffect(source.actor);
  return {
    name: `${AURA_NAME} (${source.token.name})`, img: e?.img || 'icons/svg/aura.svg', type: 'base', disabled: false, transfer: false,
    origin: source.actor.uuid,
    description: `Dentro da Aura Sagrada de ${source.token.name}: soma o Carisma dele (${source.car}) nos testes de resistência.`,
    changes: [{ key: 'system.modificadores.pericias.resistencia', mode: 2, value: String(source.car), priority: 0 }],
    flags: { [MODULE_ID]: { aura: { source: source.id, invencivel: source.invencivel } } }
  };
}

/** Recalcula as cópias da aura em todos os tokens da cena. Só o mestre grava. */
export async function syncAuras(scene = canvas?.scene) {
  if (!game.user?.isGM || !scene || !enabled()) return;
  const sources = auraSources(scene);
  const byId = new Map(sources.map(s => [s.id, s]));
  const tokens = [...scene.tokens].filter(t => t.actor);
  const plan = planAura(sources, tokens.map(t => ({ id: t.id, disposition: t.disposition })), (a, b) => tokenDistance(scene.tokens.get(a), scene.tokens.get(b)));
  for (const t of tokens) {
    // Bônus da mesma habilidade não acumulam: vale a aura com o maior Carisma.
    const best = (plan.get(t.id) ?? []).map(id => byId.get(id)).sort((a, b) => b.car - a.car)[0];
    const existing = [...t.actor.effects].filter(e => auraFlag(e)).map(e => ({ id: e.id, source: auraFlag(e).source, car: e.changes?.[0]?.value }));
    const wanted = best ? [best.id] : [];
    const { add, remove } = diffMirrors(wanted, existing);
    // Carisma mudou: recria a cópia.
    for (const e of existing) if (best && e.source === best.id && e.car !== String(best.car)) { remove.push(e.id); add.push(best.id); }
    if (remove.length) await t.actor.deleteEmbeddedDocuments('ActiveEffect', remove);
    if (add.length) await t.actor.createEmbeddedDocuments('ActiveEffect', add.map(id => mirrorData(byId.get(id))));
  }
  await syncMedo(scene);
}

let timer = null;
export function queueSync() {
  if (!isActiveGM()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncAuras().catch(error => console.error('[T20 Toolkit] Aura:', error)), 250);
}

/* ---------- início do turno do paladino ---------- */

const isAlly = (source, t) => t.disposition === source.disposition;
const hurtByHeal = a => healHurts({
  tipo: a?.system?.detalhes?.tipo, race: a?.system?.detalhes?.raca,
  powers: [...(a?.items ?? [])].filter(i => i.type === 'poder').map(i => i.name)
});

/** Cartão do início do turno. Devolve null se não houver nada a fazer. */
export function turnCardData(source) {
  const a = source.actor;
  const amount = auraAmount(source.car);
  const heal = hasPower(a, 'Aura de Cura') ? [source.token, ...tokensInAura(source, t => isAlly(source, t))] : [];
  const burn = hasPower(a, 'Aura Ardente') ? tokensInAura(source, t => !isAlly(source, t) && burnsIn(t.actor?.system?.detalhes?.tipo)) : [];
  const notes = [];
  if (hasPower(a, 'Aura Antimagia')) notes.push('Aura Antimagia: você e os aliados na aura podem rolar de novo um teste de resistência contra magia.');
  if (!heal.length && !burn.length && !notes.length) return null;
  return { amount, heal, burn, notes };
}

async function postTurnCard(source) {
  const d = turnCardData(source);
  if (!d) return;
  const btn = (kind, t, label) => `<button type="button" data-t20tk-aura="${kind}" data-token="${escapeHtml(t.uuid)}" data-amount="${d.amount}"><i class="fa-solid ${kind === 'heal' ? 'fa-heart' : 'fa-sun'}" inert></i> ${escapeHtml(label)}</button>`;
  const html = [
    d.heal.length ? `<p class="t20tk-chat-sub">Aura de Cura (${d.amount} PV)</p>${d.heal.map(t => (hurtByHeal(t.actor) ? btn('burn', t, `${t.name} (sofre dano de luz)`) : btn('heal', t, t.name))).join('')}` : '',
    d.burn.length ? `<p class="t20tk-chat-sub">Aura Ardente (${d.amount} de luz)</p>${d.burn.map(t => btn('burn', t, t.name)).join('')}` : '',
    d.notes.map(n => `<p class="t20tk-chat-note">${escapeHtml(n)}</p>`).join('')
  ].join('');
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: source.actor, token: source.token }),
    content: chatCard({ tool: 'poderes', title: AURA_NAME, subtitle: 'Início do turno: escolha quem recebe', html })
  });
}

/** Aplica um botão do cartão: cura (PV, até o máximo) ou dano de luz (com a RD do alvo, pelo sistema). */
export async function applyAuraButton(kind, tokenUuid, amount) {
  const token = await fromUuid(tokenUuid);
  const actor = token?.actor;
  if (!actor) return null;
  if (!actor.isOwner) { ui.notifications.warn('Só o mestre ou o dono da ficha aplica.'); return null; }
  const n = Number(amount) || 0;
  if (kind === 'heal') return actor.applyDamage(-n);
  const roll = await new Roll(`${n}[luz]`).evaluate();
  return typeof actor.applyDamageV2 === 'function' ? actor.applyDamageV2(roll) : actor.applyDamage(n, 1, true);
}

/* ---------- Aura de Invencibilidade ---------- */

/** O personagem está protegido agora? (paladino com a aura e o poder, ou aliado com a cópia de quem tem). */
export function invencivelNow(actor) {
  if (auraActive(actor) && hasPower(actor, 'Aura de Invencibilidade')) return true;
  return [...(actor?.effects ?? [])].some(e => auraFlag(e)?.invencivel && !e.disabled);
}

function onPreUpdateActor(actor, change) {
  if (!enabled()) return;
  const flat = foundry.utils.flattenObject(change);
  const next = { value: flat['system.attributes.pv.value'], temp: flat['system.attributes.pv.temp'] };
  const pv = actor.system?.attributes?.pv ?? {};
  if (!isDamage(pv, next) || !invencivelNow(actor)) return;
  const key = sceneKey();
  if (actor.getFlag(MODULE_ID, 'invencivel') === key) return;
  // Desfaz a perda de PV desta atualização e marca o uso da cena.
  const keep = (path, value) => {
    if (path in change) change[path] = value;
    else foundry.utils.setProperty(change, path, value);
  };
  if (next.value !== undefined) keep('system.attributes.pv.value', pv.value);
  if (next.temp !== undefined) keep('system.attributes.pv.temp', pv.temp);
  keep(`flags.${MODULE_ID}.invencivel`, key);
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Aura de Invencibilidade', html: `<p class="t20tk-chat-note">${escapeHtml(actor.name)} ignorou o primeiro dano da cena.</p>` }) });
}

/* ---------- ganchos ---------- */

const isAuraDoc = e => fold(e?.name).startsWith(fold(AURA_NAME)) && !auraFlag(e);

let installed = false;
export function installAuras() {
  if (installed) return;
  installed = true;
  installDevoto();
  installAuraModelo();
  Hooks.on('canvasReady', queueSync);
  Hooks.on('updateToken', (doc, change) => { if ('x' in change || 'y' in change || 'disposition' in change || 'hidden' in change) queueSync(); });
  Hooks.on('createToken', queueSync);
  Hooks.on('deleteToken', queueSync);
  for (const h of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) Hooks.on(h, e => { if (isAuraDoc(e)) queueSync(); });
  Hooks.on('updateActor', (actor, change) => { if (foundry.utils.hasProperty(change, 'system.atributos') && auraActive(actor)) queueSync(); });
  Hooks.on('preUpdateActor', onPreUpdateActor);
  Hooks.on('updateCombat', async (combat, change) => {
    if (!isActiveGM() || !enabled() || !('turn' in change || 'round' in change)) return;
    const c = combat.combatant;
    if (!c?.token || !c.actor || !auraActive(c.actor)) return;
    const source = auraSources(c.token.parent).find(s => s.id === c.token.id);
    if (source) await postTurnCard(source).catch(error => console.error('[T20 Toolkit] Aura:', error));
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    for (const button of html?.querySelectorAll?.('[data-t20tk-aura]') ?? []) {
      button.addEventListener('click', async ev => {
        ev.preventDefault();
        button.disabled = true;
        try { await applyAuraButton(button.dataset.t20tkAura, button.dataset.token, button.dataset.amount); }
        catch (error) { console.error('[T20 Toolkit] Aura:', error); button.disabled = false; }
      });
    }
  });
}
