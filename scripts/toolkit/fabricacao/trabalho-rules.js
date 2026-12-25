/**
 * Trabalho: ganhar dinheiro com perícias e consertar itens. Funções puras.
 *
 * - Sustento (Ofício, JdA p. 122): uma semana de trabalho, CD 15; ganha T$ 1, mais T$ 1 por ponto que passar da CD.
 *   "De acordo com o mestre, outras perícias podem ser usadas para sustento, como Adestramento, Cura ou Sobrevivência."
 *   Sem os instrumentos do Ofício, −5.
 * - Apresentação (Atuação, só treinado, JdA p. 116): um dia, CD 20; T$ 1d6, mais T$ 1d6 para cada 5 pontos acima da CD.
 *   Lugar inadequado: metade; especialmente propício: o dobro.
 * - Apostar (Jogatina, só treinado, JdA p. 120): paga a aposta (T$ 1d10; o mestre pode mudar) e recebe pela tabela.
 * - Consertar (Ofício, JdA p. 121): CD de fabricar o item, uma hora e um décimo do preço por tentativa; na falha,
 *   perde o tempo e o dinheiro.
 * - Punguista (origem criminoso, JdA p. 89): sustento com Ladinagem em um dia e com o dobro do dinheiro.
 * - Apostador (bucaneiro, JdA p. 47): um dia; T$ 100 com CD 15, e o valor dobra a cada +5 na CD. Passou ganha, falhou perde.
 * - Riqueza (nobre, JdA p. 80): uma vez por aventura, 1d20 + Carisma + nível de nobre em Tibares de ouro.
 * - Título (cavaleiro ou nobre, JdA p. 55 e 80): no início de cada aventura, 20 TO por nível da classe.
 */
import { toTC } from '../core/wallet.js';

export const LIVING_DC = 15;
export const SHOW_DC = 20;

/** Perícias que o livro cita para sustento além de Ofício. */
export const LIVING_EXTRA = Object.freeze(['ades', 'cura', 'sobr']);

/** Sustento: T$ ganhos com o total do teste (0 na falha). */
export const livingGain = total => (Number(total) >= LIVING_DC ? 1 + Math.floor(Number(total) - LIVING_DC) : 0);

export const VENUES = Object.freeze([
  Object.freeze({ id: 'comum', label: 'Lugar propício', factor: 1 }),
  Object.freeze({ id: 'ruim', label: 'Inadequado (metade)', factor: 0.5 }),
  Object.freeze({ id: 'otimo', label: 'Especialmente propício (dobro)', factor: 2 })
]);

/** Apresentação: quantos d6 de T$ (0 na falha). */
export const showDice = total => (Number(total) >= SHOW_DC ? 1 + Math.floor((Number(total) - SHOW_DC) / 5) : 0);
/** Apresentação: TC recebidos pelo valor dos dados e pelo lugar. */
export const showGain = (dice, venue = 'comum') => Math.floor((Number(dice) || 0) * 10 * (VENUES.find(v => v.id === venue)?.factor ?? 1));

/** Apostas básicas do livro. */
export const BETS = Object.freeze([
  Object.freeze({ id: 'porto', label: 'Taverna no porto', formula: '1d3' }),
  Object.freeze({ id: 'comum', label: 'Aposta comum', formula: '1d10' }),
  Object.freeze({ id: 'cassino', label: 'Cassino de luxo', formula: '1d10 * 1000' })
]);
/** Maior aposta possível, em T$: precisa caber na carteira antes de rolar. */
export const betMax = id => ({ porto: 3, comum: 10, cassino: 10000 })[id] ?? 10;

/** Jogatina: multiplicador da aposta que volta para a mão, pela tabela do livro (15 a 19 empata). */
export function betMultiplier(total) {
  const t = Number(total) || 0;
  return t >= 40 ? 5 : t >= 30 ? 3 : t >= 20 ? 2 : t >= 15 ? 1 : t >= 10 ? 0.5 : 0;
}

/** Aposta em T$ e total do teste → { paid, back, net } em TC. */
export function betResult(bet, total) {
  const paid = toTC(bet);
  const back = Math.floor(paid * betMultiplier(total));
  return { paid, back, net: back - paid };
}

/** Noite de wyrt na Véu Escarlate (Uma Visita a Vectora p. 34): aposta 3d6 × `unit` (T$), CD do dado + 20. */
export const WYRT = Object.freeze([
  Object.freeze({ id: 'salao', label: 'Salão comunal', unit: 10, dc: '1d10 + 20', text: '3d6 × T$ 10, CD 1d10+20' }),
  Object.freeze({ id: 'privada', label: 'Sala privada', unit: 100, dc: '2d10 + 20', text: '3d6 × TO 10, CD 2d10+20' })
]);
/** Bônus em Jogatina pelo truque: blefar (Enganação CD 20) dá +2 e +1 a cada 5 acima, ou −5; trapacear (Ladinagem CD 25), +10. */
export const wyrtTrick = (kind, total) => (kind === 'blefar' ? (total >= 20 ? 2 + Math.floor((total - 20) / 5) : -5) : kind === 'trapacear' && total >= 25 ? 10 : 0);
/** Quantas vezes a aposta entra (negativo: sai) no fim da noite. */
export const wyrtNet = (total, dc) => (total >= dc + 10 ? 4 : total >= dc ? 1 : -1);

/** Punguista: sustento de Ladinagem, em um dia e com o dobro do ganho. */
export const thiefGain = total => livingGain(total) * 2;

/** Mesas do Apostador: T$ 100 (CD 15), 200 (20), 400 (25)... */
export const GAMBLES = Object.freeze(Array.from({ length: 8 }, (_, i) => Object.freeze({ id: String(i), stake: 100 * 2 ** i, dc: 15 + 5 * i })));

/** Tibares de ouro por nível no poder Título. */
export const TITLE_GOLD = 20;

export const REPAIR_TIME = '1 hora';
/** Consertar: matéria-prima em TC, um décimo do preço do item. */
export const repairCost = price => toTC((Number(price) || 0) / 10);
