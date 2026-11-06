/**
 * Seta Infalível de Talude — regras puras (sem Foundry).
 * JdA p. 205: duas setas de 1d4+1 de essência cada (aprimoramentos: três, cinco ou dez; lanças de 1d8+1).
 * As setas vão em alvos diferentes ou no mesmo alvo. Bônus no dano de magias vale em uma seta só
 * (vale para a magia, não para cada alvo).
 * O sistema rola tudo junto (2d4+2 e bônus); aqui cada dado vira uma seta (dado + 1) e o que sobra do total
 * (os bônus) vai na primeira seta.
 */
import { fold } from '../core/t20.js';

export const BOOK = 'JdA p. 205';

export const isSeta = item => item?.type === 'magia' && fold(item.name).startsWith('seta infalivel');

/** Setas de uma rolagem de dano: [{ die, value }] e o bônus que sobra (vai na primeira). */
export function arrowsFrom(roll) {
  const term = (roll?.dice ?? []).find(d => [4, 8].includes(Number(d.faces)));
  const results = (term?.results ?? []).filter(r => r.active !== false && !r.discarded).map(r => Number(r.result) || 0);
  if (!results.length) return { arrows: [], extra: 0, faces: 0 };
  const arrows = results.map(die => ({ die, value: die + 1 }));
  const base = arrows.reduce((n, a) => n + a.value, 0);
  const extra = (Number(roll.total) || 0) - base;
  return { arrows, extra, faces: Number(term.faces) };
}

/** Distribuição inicial: uma seta para cada alvo, em rodízio. Devolve o índice do alvo de cada seta. */
export const defaultAssignment = (arrowCount, targetCount) => Array.from({ length: arrowCount }, (_, i) => (targetCount ? i % targetCount : 0));

/**
 * Dano por alvo: soma das setas de cada um; o bônus vai junto da primeira seta.
 * @returns {number[]} total de cada alvo (pela posição)
 */
export function damagePerTarget({ arrows = [], extra = 0 }, assignment = [], targetCount = 1) {
  const out = Array.from({ length: Math.max(1, targetCount) }, () => 0);
  arrows.forEach((a, i) => {
    const t = Math.min(Math.max(0, Number(assignment[i]) || 0), out.length - 1);
    out[t] += a.value + (i === 0 ? extra : 0);
  });
  return out;
}
