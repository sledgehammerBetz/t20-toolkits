/** Faixa do combate (Figma, Integrações): grupo de um lado, ameaças do outro. Funções puras. */

/** Vida em palavras: a palavra mais alta que a porcentagem alcança. Jogadores só veem isto das ameaças. */
export const LIFE_WORDS = Object.freeze([
  { id: 'inteiro', label: 'Inteiro', from: 100, tone: 'success' },
  { id: 'ferido', label: 'Ferido', from: 50.0001, tone: 'success' },
  { id: 'muito', label: 'Muito ferido', from: 25.0001, tone: 'warning' },
  { id: 'quase', label: 'Quase caindo', from: 0.0001, tone: 'error' },
  { id: 'caido', label: 'Caído', from: -Infinity, tone: 'soft' }
]);
export function lifeWord(value, max) {
  const v = Number(value) || 0, m = Number(max) || 0;
  const pct = m > 0 ? v / m * 100 : v > 0 ? 100 : 0;
  return LIFE_WORDS.find(w => pct >= w.from);
}

/**
 * Lados e vez. `list`: combatentes na ordem da iniciativa [{ id, name, group, out, hidden }]; `turn`: índice da vez.
 * Quem está `hidden` só aparece se `gm`. `out`: caído ou marcado como derrotado; não conta como próximo.
 * Devolve { current, next, group, threats }, cada entrada com `status`.
 */
export function bandOf(list = [], turn = 0, { gm = false } = {}) {
  const shown = c => gm || !c.hidden;
  const real = list[turn] ?? null;
  const order = [...list.slice(turn + 1), ...list.slice(0, Math.max(0, turn))].filter(c => shown(c) && !c.out);
  const next = order[0] ?? null;
  const tagged = list.map((c, i) => ({ ...c, active: c === real, status: c === real ? 'Age agora' : c.out ? 'Fora do combate' : c === next ? 'Próximo' : i < turn ? 'Já agiu' : 'Espera a vez' })).filter(shown);
  return { current: real && shown(real) ? real : null, secret: !!real && !shown(real), next, group: tagged.filter(c => c.group), threats: tagged.filter(c => !c.group) };
}
