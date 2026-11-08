/**
 * Habilidades que crescem com o nível, na ficha: ao aplicar um nível, troca o valor antigo pelo novo
 * no item que o personagem já tem (Ataque Furtivo 1d6 → 2d6). Regras puras em scaling-rules.js.
 */
import { fold } from '../core/t20.js';
import { gainsAt } from './planner-rules.js';
import { scalingLadder, scalingStep, scalingPatch } from './scaling-rules.js';

/** Ganhos da mesma habilidade em todos os níveis da classe. */
export function abilityLadder(cls, item) {
  const out = [];
  for (let l = 1; l <= 20; l++) {
    for (const g of gainsAt(cls, l).gains ?? []) if (g.kind === 'ability' && fold(g.item) === fold(item)) out.push({ level: l, label: g.label });
  }
  return scalingLadder(out);
}

/**
 * O que muda na ficha ao chegar em `classLevel` da classe `cls`.
 * @returns {{item:Item, step:{to:string,from:string[]}, patch:object, label:string}[]}
 */
export function scalingFor(actor, cls, classLevel) {
  const out = [];
  for (const g of gainsAt(cls, classLevel).gains ?? []) {
    if (g.kind !== 'ability') continue;
    const item = [...(actor?.items ?? [])].find(i => i.type === 'poder' && fold(i.name) === fold(g.item));
    if (!item) continue;
    const step = scalingStep(abilityLadder(cls, g.item), classLevel);
    if (!step) continue;
    const patch = scalingPatch(item.toObject(), step);
    out.push({ item, step, patch, label: g.label });
  }
  return out;
}

/** Grava as trocas e devolve o que guardar no histórico para desfazer. */
export async function applyScaling(entries) {
  const undo = [];
  for (const { item, patch } of entries) {
    if (!patch.changed) continue;
    if (patch.rolls) await item.update({ 'system.rolls': patch.rolls });
    if (patch.effects?.length) await item.updateEmbeddedDocuments('ActiveEffect', patch.effects);
    undo.push({ id: item.id, rolls: patch.before.rolls ?? null, effects: patch.before.effects ?? [] });
  }
  return undo;
}

/** Volta os valores guardados por applyScaling. */
export async function undoScaling(actor, undo = []) {
  for (const u of undo) {
    const item = actor.items.get(u.id);
    if (!item) continue;
    if (u.rolls) await item.update({ 'system.rolls': u.rolls });
    const effects = (u.effects ?? []).filter(e => item.effects.get(e._id));
    if (effects.length) await item.updateEmbeddedDocuments('ActiveEffect', effects);
  }
}
