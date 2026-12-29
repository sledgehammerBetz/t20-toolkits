/**
 * Aviso na ficha: um poder que cumpria o pré-requisito e deixou de cumprir (atributo baixou, poder ou classe saiu,
 * perícia destreinada). Compara antes e depois da mudança, só no cliente que fez a mudança, e posta no chat.
 * Não tira nada da ficha: o mestre decide (JdA: sem o pré-requisito, o poder não pode ser usado).
 */
import { fold, actorClasses, arcanistPaths } from '../core/t20.js';
import { buildCasterProfiles } from '../core/caster-rules.js';
import { classLevelMap, grantedAbilityKeys } from '../core/class-levels.js';
import { crossClassExtra } from '../core/caster-context.js';
import { powerNames } from '../core/spell-index.js';
import { evaluatePower } from './planner-rules.js';
import { postCard } from '../ui/chat.js';

const norm = v => fold(v).replace(/[^a-z0-9º ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Contexto de pré-requisitos só com o que está na ficha. */
export function actorPrereqContext(actor, index) {
  const classes = actorClasses(actor);
  const ownClasses = classes.map(c => ({ name: c.name, level: c.level }));
  const powers = new Set([...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => fold(i.name)));
  for (const k of grantedAbilityKeys([...powers])) powers.add(k);
  const skills = new Set();
  for (const [key, sk] of Object.entries(actor?.system?.pericias ?? {})) {
    if (!sk?.treinado) continue;
    const label = sk.label || globalThis.CONFIG?.T20?.pericias?.[key]?.label || key;
    skills.add(norm(game.i18n?.localize?.(label) ?? label));
  }
  const profiles = buildCasterProfiles({ classes: ownClasses, arcanistPaths: arcanistPaths(actor), extra: crossClassExtra(actor, ownClasses), god: actor?.system?.detalhes?.divindade });
  return {
    attributes: Object.fromEntries(Object.entries(actor?.system?.atributos ?? {}).map(([k, v]) => [k, Number(v?.value) || 0])),
    classLevels: classLevelMap(ownClasses), ownClasses: ownClasses.map(c => fold(c.name)),
    totalLevel: ownClasses.reduce((s, c) => s + c.level, 0), powers, skills,
    maxCircle: Math.max(0, ...profiles.map(p => p.maxCircle)),
    race: [...(actor?.items ?? [])].find(i => i.type === 'race')?.name ?? '',
    knownPowerNames: new Set(index.powers.map(p => p.key))
  };
}

/** Poderes da ficha que não cumprem o pré-requisito: Map(id do item → { name, parts }). */
export function unmetPowers(actor, index) {
  const ctx = actorPrereqContext(actor, index);
  const out = new Map();
  for (const item of actor?.items ?? []) {
    if (item.type !== 'poder') continue;
    const p = { tipo: item.system?.tipo, subtipo: item.system?.subtipo ?? '', description: item.system?.description?.value ?? '' };
    // O próprio poder não conta como pré-requisito dele mesmo.
    const own = fold(item.name);
    const ev = evaluatePower(p, { ...ctx, powers: new Set([...ctx.powers].filter(k => k !== own)) });
    if (ev.status === 'missing') out.set(item.id, { name: item.name, parts: ev.parts.filter(x => x.ok === false).map(x => x.text) });
  }
  return out;
}

/** O que passou a faltar: entradas de `after` que não estavam em `before`. */
export function newlyUnmet(before, after) {
  return [...after].filter(([id]) => !before.has(id)).map(([, v]) => v);
}

let INDEX = null;
/** Nomes dos poderes, lidos na primeira mudança que interessa (entrar no mundo não carrega nada por causa deste aviso). */
function powerIndex() {
  if (!INDEX) { const powers = powerNames(); if (!powers.length) return null; INDEX = { powers }; }
  return INDEX;
}
const pending = new Map(); // actor.id → poderes sem pré-requisito antes da mudança

/** Retrato antes da mudança (os pre* do Foundry são síncronos e só rodam no cliente que mudou). */
function snapshot(doc) {
  const actor = actorOf(doc);
  if (actor?.type !== 'character' || !actor.isOwner) return;
  try { const index = powerIndex(); if (index) pending.set(actor.id, unmetPowers(actor, index)); } catch (error) { console.warn('[T20 Toolkit] Pré-requisitos:', error); }
}

async function compare(doc, userId) {
  const actor = actorOf(doc);
  if (!actor || userId !== game.user.id) return;
  const before = pending.get(actor.id);
  if (!before) return;
  pending.delete(actor.id);
  const lost = newlyUnmet(before, unmetPowers(actor, INDEX));
  if (!lost.length) return;
  await postCard(actor, {
    tool: 'planner', title: 'Pré-requisito perdido', subtitle: actor.name,
    rows: lost.map(x => [x.name, `pede ${x.parts.join(', ')}`]),
    note: 'O poder fica na ficha, mas sem o pré-requisito não pode ser usado (combine com o mestre ou retreine no Planejador).'
  });
  ui.notifications?.warn(`${actor.name}: ${lost.map(x => x.name).join(', ')} deixou de cumprir o pré-requisito.`);
}

const actorOf = doc => (doc?.documentName === 'Actor' ? doc : doc?.parent?.documentName === 'Actor' ? doc.parent : null);
const relevantItem = item => ['poder', 'classe', 'race'].includes(item?.type);

export function installPrereqWatch() {
  Hooks.on('preUpdateActor', (actor, change) => { if (foundry.utils.hasProperty(change, 'system.atributos') || foundry.utils.hasProperty(change, 'system.pericias')) snapshot(actor); });
  Hooks.on('updateActor', (actor, change, opts, userId) => compare(actor, userId));
  Hooks.on('preDeleteItem', item => { if (relevantItem(item)) snapshot(item); });
  Hooks.on('deleteItem', (item, opts, userId) => { if (relevantItem(item)) compare(item, userId); });
  Hooks.on('preUpdateItem', item => { if (item?.type === 'classe') snapshot(item); });
  Hooks.on('updateItem', (item, change, opts, userId) => { if (item?.type === 'classe') compare(item, userId); });
}
