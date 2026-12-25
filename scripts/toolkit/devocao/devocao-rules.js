/**
 * Devoção na mesa — regras puras (JdA p. 96–105 e 122).
 *
 * - Violar as Obrigações & Restrições: perde todos os PM e só os recupera a partir do dia seguinte; de novo na mesma
 *   aventura, só depois de uma penitência (T$ 100 por nível ou uma missão sagrada). Devotos de Nimb não perdem PM assim.
 * - Aharadak: no início de cada cena de ação, 1d6; ímpar deixa fascinado na primeira rodada (mesmo imune).
 * - Nimb: no início de cada cena de ação, 1d6; 1 deixa confuso (mesmo imune).
 * - Kallyadranoch: para subir de nível, oferenda de 20% da diferença do dinheiro inicial entre os níveis (na 1ª edição, metade).
 */
import { fold } from '../core/t20.js';
import { startingMoney } from '../planner/starting-gear.js';

export const PENANCE_PER_LEVEL = 100;
export const noObligations = god => !fold(god) || fold(god) === 'nimb';

/** Violação número `count` (1, 2...) na aventura → até quando os PM ficam presos. */
export const violationLock = (count, day) => (count >= 2 ? { ate: 'penitencia', dia: day } : { ate: 'dia', dia: day });

/** O bloqueio ainda vale no dia `day`? */
export const isLocked = (lock, day) => !!lock && (lock.ate === 'penitencia' || Number(day) <= Number(lock.dia));

/** Teste do início da cena de ação: { die: '1d6', hits(n), condition, duration } ou null. */
export function sceneOmen(god) {
  const g = fold(god);
  if (g === 'aharadak') return { hits: n => n % 2 === 1, condition: 'fascinado', duration: '1 rodada', text: 'ímpar: fascinado na primeira rodada' };
  if (g === 'nimb') return { hits: n => n === 1, condition: 'confuso', duration: 'cena', text: '1: confuso' };
  return null;
}

const money = level => (level <= 1 ? 0 : Number(startingMoney(level)) || 0);
/** Oferenda a Kallyadranoch para ir do nível `from` ao `to`, em T$. */
export const kallyOffering = (from, to, { half = false } = {}) => (to > from && from >= 1 ? Math.round((money(to) - money(from)) * (half ? 0.5 : 0.2)) : 0);
