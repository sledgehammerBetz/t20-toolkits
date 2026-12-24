/**
 * Combate avançado, morte (Heróis de Arton p. 297 e 300–304): Morte Alternativa, Lesões, Ferimento Permanente e
 * Desafiando a Morte. Regras puras, sem Foundry. Os ganchos ficam em morte-actions.js.
 */
export const BOOK = Object.freeze({ morte: 'Heróis de Arton p. 300', lesoes: 'Heróis de Arton p. 304', desafio: 'Heróis de Arton p. 297' });
export const INJURY_MODES = Object.freeze(['off', 'lesao', 'permanente']);
export const INJURY_PENALTY = -2;
const int = v => Math.max(0, Math.floor(Number(v)) || 0);

/** Estado guardado na ficha, valendo para a cena `cena`: { cena, quedas, testes, ativo, desafio }. */
export function dyingState(raw = {}, cena = 1) {
  const same = Number(raw?.cena) === Number(cena);
  return { cena, quedas: same ? int(raw.quedas) : 0, testes: same ? int(raw.testes) : 0, ativo: !!raw?.ativo, desafio: Number(raw?.desafio) || 0 };
}

/** Caiu de novo a 0 PV: mais uma queda na cena. */
export const fallDown = state => ({ ...state, quedas: state.quedas + 1, ativo: true });

/** CD do teste de Constituição: 10, +2 por queda além da primeira e +2 por teste já feito na cena. */
export const deathDC = state => 10 + 2 * Math.max(0, int(state.quedas) - 1) + 2 * int(state.testes);

/** Tabela 4-5. Devolve 'morre' | 'lesao' | 'continua' | 'estavel' | 'acorda'. */
export function deathOutcome(total, cd) {
  const diff = Number(total) - Number(cd);
  if (diff <= -10) return 'morre';
  if (diff <= -5) return 'lesao';
  if (diff < 0) return 'continua';
  return diff >= 5 ? 'acorda' : 'estavel';
}
export const OUTCOME_TEXT = Object.freeze({
  morre: 'Falhou por 10 ou mais: morreu.',
  lesao: 'Falhou por 5 ou mais: sofreu uma lesão e continua moribundo.',
  permanente: 'Falhou por 5 ou mais: sofreu um ferimento permanente e continua moribundo.',
  continua: 'Falhou: continua moribundo.',
  estavel: 'Passou: não está mais moribundo e acorda em 1d4 horas com 1 PV.',
  acorda: 'Passou por 5 ou mais: acorda com 1 PV.',
  socorro: 'Recebeu primeiros socorros: não está mais moribundo.'
});

/** Mudança do efeito de `n` lesões (−2 por lesão em testes de perícia). */
export const injuryChanges = n => [{ key: 'system.modificadores.pericias.geral', mode: 2, value: String(INJURY_PENALTY * int(n)), priority: 0 }];
/** Lesões que sobram depois de uma noite: menos uma, ou duas com cuidados prolongados. */
export const healInjuries = (n, { care = false } = {}) => Math.max(0, int(n) - (care ? 2 : 1));

/** Atributo do ferimento permanente (1d6). */
export const WOUND_ATTRS = Object.freeze([['for', 'Força'], ['des', 'Destreza'], ['con', 'Constituição'], ['int', 'Inteligência'], ['sab', 'Sabedoria'], ['car', 'Carisma']]);
export const woundAttr = n => WOUND_ATTRS[Math.min(6, Math.max(1, Number(n) || 1)) - 1];

/** Desafiando a Morte: +2 no limite de PM e 2d6 PM temporários por patamar até o fim da cena. */
export const DEFY = Object.freeze({ limit: 2, dice: tier => `${2 * Math.max(1, Number(tier) || 1)}d6` });
