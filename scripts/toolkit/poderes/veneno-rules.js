/**
 * Venenos de perda de vida recorrente — regras puras (sem Foundry).
 * JdA p. 160–161: a criatura exposta faz Fortitude; se falha, sofre o efeito (entre parênteses, o efeito de quem
 * passa). Efeitos que não são instantâneos, como perda de PV recorrente, deixam a vítima envenenada; curar a
 * condição encerra todos os efeitos de veneno. Perda de vida recorrente por venenos é cumulativa (condição
 * Envenenado, JdA p. 395).
 * O Toolkit aplica a primeira perda na hora da falha e as outras no início de cada turno da vítima.
 */
import { fold } from '../core/t20.js';

export const BOOK = 'JdA p. 160–161';

/** Venenos do livro com perda de PV por rodada. `cd`: aumento na CD. */
export const POISONS = Object.freeze([
  { id: 'cicuta', name: 'Cicuta', via: 'ingestão', formula: '1d12', rounds: 3 },
  { id: 'nevoa', name: 'Névoa Tóxica', via: 'inalação', formula: '1d12', rounds: 3 },
  { id: 'concentrada', name: 'Peçonha Concentrada', via: 'contato', formula: '1d12', rounds: 3 },
  { id: 'potente', name: 'Peçonha Potente', via: 'contato', formula: '2d12', rounds: 3 },
  { id: 'lich', name: 'Pó de Lich', via: 'ingestão', formula: '4d12', rounds: 5, cd: 5 },
  // Heróis de Arton p. 235 e Ameaças de Arton p. 397 (itens na Biblioteca de Arton).
  { id: 'seiva', name: 'Seiva Necrótica', via: 'contato', formula: '2d6', rounds: 3, note: 'Os PV perdidos só se recuperam com efeitos mágicos de luz.', book: 'Heróis de Arton p. 235' },
  { id: 'ancia', name: 'Peçonha Anciã', via: 'contato', formula: '3d12', rounds: 3, ignoresImmunity: true, book: 'Ameaças de Arton p. 397' }
]);

/** Veneno do catálogo pelo nome do item. */
export const poisonByName = name => POISONS.find(p => fold(name).startsWith(fold(p.name))) ?? null;

/** Imune a veneno: a condição envenenado ou a categoria veneno nas imunidades (`system.tracos.ic.value`).
 * Com `poison.ignoresImmunity` (Peçonha Anciã), ninguém é imune. */
export function isImmune(ic, poison = null) {
  if (poison?.ignoresImmunity) return false;
  const list = ic instanceof Set ? [...ic] : Array.isArray(ic) ? ic : [];
  return list.some(v => ['envenenado', 'veneno'].includes(v));
}

/** Entrada nova da lista de venenos ativos depois da falha (a primeira perda já saiu). */
export const failedEntry = (poison, id) => ({ id, name: poison.name, formula: poison.formula, rounds: Math.max(0, poison.rounds - 1) });

/**
 * Início do turno da vítima: cada veneno perde a sua rodada.
 * @returns {{ roll: Array, keep: Array }}  `roll`: venenos que causam perda agora; `keep`: os que continuam depois
 */
export function tick(active = []) {
  const roll = active.filter(v => Number(v.rounds) > 0);
  const keep = roll.map(v => ({ ...v, rounds: Number(v.rounds) - 1 })).filter(v => v.rounds > 0);
  return { roll, keep };
}
