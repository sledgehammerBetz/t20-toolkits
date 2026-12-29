/**
 * Parceiros na ficha: a lista fica em `flags.t20-toolkit.parceiros` do personagem. Quem acompanha vira efeito ativo
 * (bônus fixo) e, para dano extra, um bônus para marcar na janela de ataque. Só quem controla a ficha muda.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml, fold } from '../core/t20.js';
import { oneUse } from '../poderes/efeitos-actions.js';
import { isResident, stateOf, worldBases } from '../bases/bases-actions.js';
import { hasRoom } from '../bases/bases-rules.js';
import { getDomains, beneficiaryOf } from '../dominios/dominios-actions.js';
import { has as domainHas } from '../dominios/dominios-rules.js';
import { businessesFor } from '../negocios/negocios-actions.js';
import { has as businessHas } from '../negocios/negocios-rules.js';
import { SOURCES, effectsOf, fits, limitOf, normalizeList, normalizePartner, signature } from './parceiros-rules.js';

const FLAG = 'parceiros', EFFECT = 'parceiro';
const BOOK = 'JdA p. 260';
const quiet = (fn, fallback) => { try { return fn(); } catch (error) { console.error('[T20 Toolkit] Parceiros:', error); return fallback; } };

export const partnersOf = actor => normalizeList(actor?.flags?.[MODULE_ID]?.[FLAG]);
/** Construções e negócios que mudam o limite. */
export const extrasOf = actor => ({
  palace: quiet(() => getDomains().some(d => domainHas(d, 'palacio') && beneficiaryOf(d, 'palacio') === actor.id), false),
  stable: quiet(() => businessesFor(actor).some(b => businessHas(b, 'cocheira')), false)
});
export const partnerLimit = (actor, list = partnersOf(actor)) => limitOf(list, actorLevel(actor) || 1, extrasOf(actor));
export const partnerFits = (actor, p, list = partnersOf(actor)) => fits(list, p, actorLevel(actor) || 1, extrasOf(actor));

/** Parceiros que os lugares e a origem oferecem e ainda não estão na lista: [{ source, ...SOURCES }]. */
export function offers(actor) {
  const homes = quiet(() => worldBases().filter(b => isResident(b, actor)).map(stateOf), []);
  const origin = fold([...(actor.items ?? [])].filter(i => i.type === 'origem').map(i => i.name).concat(String(actor.system?.detalhes?.origem ?? '')).join(' '));
  const found = {
    capitao: homes.some(s => hasRoom(s, 'quarto-do-capitao', { working: true })), guardas: homes.some(s => hasRoom(s, 'casa-da-guarda', { working: true })),
    gargula: homes.some(s => s.furniture.some(f => f.id === 'gargula-animada' && f.room === 'exterior')),
    estrebaria: quiet(() => getDomains().some(d => domainHas(d, 'estrebaria') && beneficiaryOf(d, 'estrebaria') === actor.id), false),
    academia: quiet(() => businessesFor(actor).some(b => businessHas(b, 'academia')), false),
    grifo: origin.includes('recruta da fenix'), gato: origin.includes('cacador de ratos')
  };
  const have = new Set(partnersOf(actor).map(p => p.source));
  return Object.entries(SOURCES).filter(([id]) => found[id] && !have.has(id)).map(([source, s]) => ({ source, ...s }));
}

const change = c => ({ key: c.key, mode: 2, value: String(c.value), priority: null });
/** Efeitos que a ficha deve ter por causa de `p`. */
function wantedEffects(p) {
  if (!p.along) return [];
  return effectsOf(p).flatMap(fx => {
    const mark = { [EFFECT]: { id: p.id, sig: signature(p) } }, name = `${p.name}: ${fx.label}`, img = 'icons/svg/mystery-man.svg', out = [];
    out.push({ name, img, description: `<p>${escapeHtml(fx.text)} (${BOOK})</p>`, changes: fx.changes.map(change), flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: mark } });
    if (fx.use) {
      const use = oneUse(`${name} (${fx.use.label})`, [change(fx.use)], { attack: true, durationScene: false }, 'icons/svg/sword.svg');
      use.disabled = true;   // uma vez por rodada: marca na janela de ataque
      use.flags[MODULE_ID] = mark;
      out.push(use);
    }
    return out;
  });
}
const running = new Map();
/** Deixa os efeitos da ficha iguais à lista. Uma vez de cada por ficha. */
function sync(actor) {
  const run = (running.get(actor.id) ?? Promise.resolve()).catch(() => null).then(async () => {
    const list = partnersOf(actor), mine = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[EFFECT]);
    const good = e => { const m = e.flags[MODULE_ID][EFFECT], p = list.find(x => x.id === m.id); return !!p?.along && signature(p) === m.sig; };
    const drop = mine.filter(e => !good(e)), kept = new Set(mine.filter(good).map(e => e.flags[MODULE_ID][EFFECT].id));
    if (drop.length) await actor.deleteEmbeddedDocuments('ActiveEffect', drop.map(e => e.id));
    const add = list.filter(p => !kept.has(p.id)).flatMap(wantedEffects);
    if (add.length) await actor.createEmbeddedDocuments('ActiveEffect', add);
  });
  running.set(actor.id, run);
  return run;
}
async function save(actor, list) {
  if (!actor?.isOwner) throw new Error('Você não controla esta ficha.');
  await actor.update({ [`flags.${MODULE_ID}.==${FLAG}`]: list });
  await sync(actor);
}

/** Cria ou muda um parceiro. Devolve o parceiro guardado. */
export async function savePartner(actor, data) {
  const list = partnersOf(actor), old = list.find(p => p.id === data.id), p = normalizePartner({ ...(old ?? {}), ...data, id: old?.id ?? foundry.utils.randomID() });
  if (p.along && !old?.along && !partnerFits(actor, p, list)) throw new Error('O limite de parceiros está cheio.');
  await save(actor, old ? list.map(x => (x === old ? p : x)) : [...list, p]);
  return p;
}
/** Leva ou deixa na base. `swap`: quem fica no lugar dele quando o limite está cheio. */
export async function movePartner(actor, id, along, { swap = '' } = {}) {
  const list = partnersOf(actor).map(p => (p.id === swap ? { ...p, along: false } : p)), p = list.find(x => x.id === id);
  if (!p) throw new Error('Parceiro não encontrado.');
  if (along && !p.types.length) throw new Error('Escolha o tipo antes de levar.');
  if (along && !partnerFits(actor, p, list)) throw new Error('O limite de parceiros está cheio.');
  await save(actor, list.map(x => (x === p ? { ...p, along } : x)));
}
export const dropPartner = (actor, id) => save(actor, partnersOf(actor).filter(p => p.id !== id));
