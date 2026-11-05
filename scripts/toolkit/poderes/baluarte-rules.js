/**
 * Baluarte do Cavaleiro (JdA p. 53) — regras puras (sem Foundry).
 * Quando sofre um ataque ou faz um teste de resistência: 1 PM por +2 na Defesa e nos testes de resistência
 * até o início do seu próximo turno. A cada quatro níveis (5º, 9º, 13º, 17º), +1 PM aumenta o bônus em +2.
 * 7º nível: +2 PM dá o mesmo bônus aos aliados adjacentes. 15º nível: +5 PM, aos aliados em alcance curto.
 * Os efeitos de uso são os do sistema; o Toolkit limita pelo nível e entrega o bônus aos aliados.
 */
import { fold } from '../core/t20.js';

export const BALUARTE_BOOK = 'Jogo do Ano p. 53';
export const SHORT_RANGE = 9;

/** Papel do efeito de uso no Baluarte, pelo nome do sistema. */
export function baluarteKind(name) {
  const n = fold(name);
  if (n.startsWith('aumenta o bonus')) return 'aumenta';
  if (n.startsWith('afeta aliados adjacentes')) return 'adjacentes';
  if (n.startsWith('afeta aliados em alcance curto')) return 'curto';
  return '';
}

/** Quantas vezes pode aumentar o bônus no nível do cavaleiro. */
export const maxAumentos = level => Math.max(0, Math.floor(((Number(level) || 1) - 1) / 4));

/** Nível mínimo de cada opção de aliados. */
export const ALLY_LEVEL = Object.freeze({ adjacentes: 7, curto: 15 });

/**
 * O que fazer com o efeito na janela de uso.
 * @returns {{max?:number, disable?:boolean, check?:boolean, note?:string}|null}
 */
export function baluarteDecide(kind, level) {
  if (kind === 'aumenta') {
    const max = maxAumentos(level);
    return { max, note: max ? `Baluarte: até ${max} aumento${max > 1 ? 's' : ''} no ${level}º nível (+${2 + 2 * max} no máximo).` : 'Baluarte: o primeiro aumento vem no 5º nível.' };
  }
  const min = ALLY_LEVEL[kind];
  if (!min) return null;
  if ((Number(level) || 0) < min) return { check: false, disable: true, note: `Baluarte: aliados ${kind === 'curto' ? 'em alcance curto' : 'adjacentes'} a partir do ${min}º nível.` };
  return null;
}

/** Quem recebe: 'curto' (até 9 m) vence 'adjacentes'. */
export function allyReach(usedKinds = []) {
  if (usedKinds.includes('curto')) return 'curto';
  if (usedKinds.includes('adjacentes')) return 'adjacentes';
  return '';
}

/**
 * Dois retângulos de token (em quadrados: x, y, w, h) se tocam (adjacentes, diagonal inclusive)?
 */
export function touching(a, b) {
  const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0);
  const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0);
  return gapX < 0.01 && gapY < 0.01;
}

/** Até o início do próximo turno do cavaleiro. */
export const untilNextTurnStart = ({ combat, round, turn }) => (combat ? { combat, round: (Number(round) || 0) + 1, turn: Number(turn) || 0 } : null);

/** Já começou o próximo turno? */
export function startedNextTurn(until, { combat, round, turn }) {
  if (!until) return false;
  if (!combat || combat !== until.combat) return true;
  const r = Number(round) || 0;
  return r > until.round || (r === until.round && (Number(turn) || 0) >= until.turn);
}
