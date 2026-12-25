/**
 * Conjuração em dificuldade — regras puras (JdA p. 170–171, 173).
 *
 * - Concentração (Vontade): condição ruim, como caído, CD 15 + PM; condição terrível, como agarrado, CD 20 + PM; ferido
 *   durante a execução, CD igual ao dano.
 * - Magia arcana de armadura: Misticismo com a penalidade de armadura, CD 20 + PM. Não vale para magias de raça, poder ou
 *   item, nem para o bardo de armadura leve (JdA p. 44).
 * Falhou: a magia se perde e os PM são gastos mesmo assim.
 */
export const CONDITION_DC = Object.freeze({ ruim: 15, terrivel: 20 });
export const ARMOR_DC = 20;

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Testes que a conjuração pede: [{ id, skill, dc, mod, reason }].
 * @param {object} o
 *   cost: PM da magia; statuses: condições de quem lança; arcane: a magia é arcana; armor: '', 'leve' ou 'pesada';
 *   penalty: penalidade de armadura; exempt: magia de raça, poder ou item; bard: magia de bardo;
 *   discreet: usou Magia Discreta (dispensa o teste de armadura).
 */
export function castChecks({ cost = 0, statuses = [], arcane = false, armor = '', penalty = 0, exempt = false, bard = false, discreet = false } = {}) {
  const has = new Set(statuses);
  const pm = Math.max(0, num(cost));
  const out = [];
  if (has.has('agarrado')) out.push({ id: 'concentracao', skill: 'vont', dc: CONDITION_DC.terrivel + pm, mod: 0, reason: 'Agarrado' });
  else if (has.has('caido')) out.push({ id: 'concentracao', skill: 'vont', dc: CONDITION_DC.ruim + pm, mod: 0, reason: 'Caído' });
  if (arcane && armor && !exempt && !discreet && !(bard && armor === 'leve')) {
    out.push({ id: 'armadura', skill: 'mist', dc: ARMOR_DC + pm, mod: -Math.abs(num(penalty)), reason: armor === 'leve' ? 'Armadura leve' : 'Armadura pesada' });
  }
  return out;
}

/** Junta o resultado de um teste ao pedido: { ...request, results: { [id]: { total, passed } } }. */
export function withCheckResult(request, id, total) {
  const check = request?.checks?.find(c => c.id === id);
  if (!check || request.results?.[id]) return request;
  return { ...request, results: { ...request.results, [id]: { total: num(total), passed: num(total) >= check.dc } } };
}

/** 'perdida' quando um teste falhou, 'lancada' quando todos passaram, '' enquanto falta rolar. */
export function castOutcome(request) {
  const results = Object.values(request?.results ?? {});
  if (results.some(r => !r.passed)) return 'perdida';
  return results.length && results.length === request.checks.length ? 'lancada' : '';
}
