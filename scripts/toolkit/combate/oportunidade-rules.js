/**
 * Ataques de oportunidade (regra opcional, Heróis de Arton p. 296). Regras puras, sem Foundry.
 * Um ataque corpo a corpo como reação quando um inimigo ao alcance ataca à distância, se levanta, lança uma magia (menos
 * como reação ou ação livre), sai de um quadrado ameaçado ou usa um item complexo.
 */
import { distanceTo, squaresOf } from '../mesa/janela-rules.js';

export const BOOK = 'Heróis de Arton p. 296';

export const REASONS = Object.freeze({
  distancia: 'fez um ataque à distância',
  levantar: 'se levantou',
  magia: 'lançou uma magia',
  mover: 'saiu de um quadrado ameaçado',
  item: 'usou um item complexo'
});

/** Quem está assim não reage. */
const HELPLESS = ['morto', 'inconsciente', 'paralisado', 'petrificado', 'atordoado', 'surpreendido', 'cego'];
export const canReact = statuses => !HELPLESS.some(s => statuses?.has?.(s));

/** Ataques de oportunidade por rodada: 1 para personagens; ameaças, pelo patamar do ND (S e S+: sem limite). */
export function attacksPerRound({ type = 'character', nd = null } = {}) {
  if (type === 'character') return 1;
  const s = String(nd ?? '').trim().toUpperCase();
  if (s.startsWith('S')) return 99;
  const n = Number(s) || 0;
  return n >= 17 ? 4 : n >= 11 ? 3 : n >= 5 ? 2 : 1;
}

/**
 * O que o uso de um item provoca, ou ''. `item`: { type, system }; `powers`: nomes dos poderes de quem usa.
 * Disparo Preciso: ataques à distância não provocam. Poção e item alquímico contam como item complexo.
 */
export function provokes(item, powers = []) {
  const s = item?.system ?? {};
  if (item?.type === 'arma') return ['disparo', 'arremesso'].includes(s.proposito) && !powers.includes('Disparo Preciso') ? 'distancia' : '';
  if (['reaction', 'free'].includes(s.ativacao?.execucao)) return '';
  if (item?.type === 'magia') return 'magia';
  if (item?.type === 'consumivel') return ['alchemy', 'potion', 'scroll'].includes(s.tipo) ? 'item' : '';
  return '';
}

const near = (rect, enemy) => { const d = Math.min(...squaresOf(rect).map(q => distanceTo(q, enemy.rect))); return d >= 1 && d <= enemy.reach; };
/** Inimigos que alcançam `rect`. `enemies`: [{ id, rect, reach }]. */
export const threatsAt = (rect, enemies = []) => enemies.filter(e => near(rect, e));

/** Inimigos que ameaçavam algum quadrado de onde a criatura saiu. `path`: retângulos na ordem, com o de chegada no fim. */
export const threatsLeft = (path = [], enemies = []) => enemies.filter(e => path.slice(0, -1).some(r => near(r, e)));

/** Conjuração defensiva: Vontade CD 20 + PM da magia. */
export const defensiveDC = pm => 20 + Math.max(0, Number(pm) || 0);
