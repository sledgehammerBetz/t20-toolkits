/**
 * Fabricação acelerada (regra opcional). Funções puras.
 *
 * Tormenta20, 1ª edição (2020), p. 121, Ofício: "Você pode sofrer uma penalidade de –5 no teste para fabricar o item
 * em uma categoria de tempo menor (uma hora para itens de até T$ 10, um dia para itens de até T$ 100 etc.)."
 * No Jogo do Ano o tempo depende do tipo do item, não do preço (um dia, uma semana ou um mês), e a frase saiu.
 * A regra opcional usa os tempos do Jogo do Ano e desce um degrau: um dia vira uma hora, uma semana vira um dia e um
 * mês vira uma semana. Só um degrau por item; o que já leva uma hora (pratos) não desce. A penalidade soma com as outras.
 */
export const FAST_PENALTY = -5;
export const FAST_LABEL = 'Tempo menor';

/** Categorias de tempo, da menor para a maior: [rótulo, segundos no relógio do mundo]. */
export const TIME_STEPS = Object.freeze([
  Object.freeze(['1 hora', 3600]), Object.freeze(['1 dia', 86400]), Object.freeze(['1 semana', 604800]), Object.freeze(['1 mês', 2592000])
]);

/** Tempo um degrau abaixo ("1 semana" → "1 dia"), ou null se não há (uma hora, ou tempo já reduzido por um poder). */
export function fasterTime(time) {
  const i = TIME_STEPS.findIndex(([label]) => label === time);
  return i > 0 ? TIME_STEPS[i - 1][0] : null;
}

/** Segundos de uma categoria de tempo (0 se não for uma das quatro). */
export const timeSeconds = time => TIME_STEPS.find(([label]) => label === time)?.[1] ?? 0;
