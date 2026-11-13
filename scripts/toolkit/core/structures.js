/**
 * Estruturas (bases, negócios, domínios): benefícios de uma mesma estrutura se acumulam entre si, mas não com os
 * de outras estruturas (Heróis de Arton p. 245; Fim dos Tempos p. 310). Cada personagem recebe um efeito só,
 * "Estruturas", em que cada chave vale o maior total entre as estruturas que a dão.
 *
 * As ferramentas registram um fornecedor: `fn(actor)` devolve as estruturas que valem para aquele personagem,
 * [{ key: 'base:<id>', name, changes: [{ key, mode, value }], sources: [{ name, text }] }].
 * Só o mestre (ou quem controla a ficha) grava.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from './t20.js';

const F = MODULE_ID;
const providers = new Map();

export function registerStructureProvider(id, fn) { providers.set(id, fn); }

/** Estruturas que valem para o personagem, de todos os fornecedores. */
export function actorStructures(actor) {
  const out = [];
  for (const [id, fn] of providers) {
    try { out.push(...(fn(actor) ?? [])); } catch (e) { console.error(`[T20 Toolkit] Estruturas (${id}):`, e); }
  }
  return out.filter(s => s?.changes?.length || s?.sources?.length);
}

/** Soma as mudanças de uma estrutura (mesma chave). Valores não numéricos ficam no primeiro. */
export function sumChanges(changes = []) {
  const out = new Map();
  for (const ch of changes) {
    const prev = out.get(ch.key);
    const v = Number(ch.value);
    if (prev && Number.isFinite(v) && Number.isFinite(Number(prev.value))) prev.value = String(Number(prev.value) + v);
    else if (!prev) out.set(ch.key, { key: ch.key, mode: ch.mode ?? 2, value: String(ch.value), priority: null });
  }
  return [...out.values()];
}

/**
 * Junta as estruturas: dentro de cada uma soma; entre elas, cada chave fica com o maior valor.
 * Devolve { changes, winners: Map(chave → nome da estrutura) }.
 */
export function combineStructures(structures = []) {
  const best = new Map();
  for (const s of structures) {
    for (const ch of sumChanges(s.changes)) {
      const v = Number(ch.value);
      const cur = best.get(ch.key);
      if (!cur || (Number.isFinite(v) && v > Number(cur.change.value))) best.set(ch.key, { change: ch, from: s.name });
    }
  }
  return { changes: [...best.values()].map(b => b.change), winners: new Map([...best].map(([k, b]) => [k, b.from])) };
}

const isStructureEffect = e => !!e.flags?.[F]?.estruturas || !!e.flags?.[F]?.base;

/** Dados do efeito "Estruturas" do personagem (null se nada mexe na ficha). */
export function structureEffectData(actor, structures = actorStructures(actor)) {
  const { changes } = combineStructures(structures);
  if (!changes.length) return null;
  const list = structures.map(s => `<li><strong>${escapeHtml(s.name)}</strong>: ${(s.sources ?? []).map(x => `${escapeHtml(x.name)} (${escapeHtml(x.text)})`).join('; ') || '—'}</li>`).join('');
  return {
    name: 'Estruturas', img: 'icons/svg/castle.svg', disabled: false, transfer: false, changes,
    description: `<p>Benefícios de bases, negócios e domínios. Dentro de uma estrutura eles somam; entre estruturas diferentes vale o maior.</p><ul>${list}</ul>`,
    flags: { [F]: { estruturas: structures.map(s => s.key) } }
  };
}

/** O efeito gravado já é igual ao calculado? (homebrew e configurações refazem todos os personagens de uma vez) */
function sameEffect(effect, data) {
  const a = effect.changes ?? [];
  const b = data.changes;
  const keys = effect.flags?.[F]?.estruturas ?? [];
  const want = data.flags[F].estruturas;
  return effect.name === data.name && !effect.disabled && effect.description === data.description
    && a.length === b.length && a.every((c, i) => c.key === b[i].key && Number(c.mode) === Number(b[i].mode) && String(c.value) === String(b[i].value))
    && keys.length === want.length && keys.every((k, i) => k === want[i]);
}

const queues = new Map();
function queued(id, fn) {
  const prev = queues.get(id) ?? Promise.resolve();
  const next = prev.catch(() => null).then(fn);
  queues.set(id, next.finally(() => { if (queues.get(id) === next) queues.delete(id); }));
  return next;
}

/** Refaz o efeito "Estruturas" de um personagem (e apaga efeitos antigos de base da PR #36). */
export function syncActorStructures(actor) {
  if (!actor || actor.type !== 'character') return Promise.resolve(null);
  return queued(actor.id, async () => {
    const data = structureEffectData(actor);
    const mine = [...actor.effects].filter(isStructureEffect);
    const [first, ...extra] = mine.filter(e => e.flags?.[F]?.estruturas);
    const stale = [...extra, ...mine.filter(e => !e.flags?.[F]?.estruturas)];
    if (stale.length) await actor.deleteEmbeddedDocuments('ActiveEffect', stale.map(e => e.id));
    if (!data) { if (first) await first.delete(); return null; }
    if (first && sameEffect(first, data)) return data;
    if (first) await first.update({ name: data.name, changes: data.changes, description: data.description, disabled: false, [`flags.${F}.estruturas`]: data.flags[F].estruturas });
    else await actor.createEmbeddedDocuments('ActiveEffect', [data]);
    return data;
  });
}

/** Refaz os personagens indicados e todos os que já têm o efeito (para tirar de quem saiu). */
export async function syncStructures(ids = []) {
  const want = new Set(ids);
  for (const a of game.actors) if (a.type === 'character' && [...a.effects].some(isStructureEffect)) want.add(a.id);
  for (const id of want) await syncActorStructures(game.actors.get(id));
}
