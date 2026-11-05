/**
 * Teste pedido pelo mestre — regras puras: o pedido guardado na mensagem, quem recebe a janela, resultado e resumo.
 *
 * O pedido fica em `flags.t20-toolkit.testRequest` da mensagem do chat:
 * { skill, label, cd, secret, rollMode, actors: [actorId], results: { [actorId]: { total, passed, userId } } }.
 * `secret`: a CD não aparece para os jogadores (nem o "passou/falhou"); só o mestre vê o veredito.
 * `rollMode`: 'publicroll' (todos veem), 'gmroll' (o jogador e o mestre), 'blindroll' (só o mestre vê o resultado).
 */

export const ROLL_MODES = Object.freeze([
  Object.freeze({ value: 'publicroll', label: 'Todos veem' }),
  Object.freeze({ value: 'gmroll', label: 'Jogador e mestre' }),
  Object.freeze({ value: 'blindroll', label: 'Só o mestre vê' })
]);
const MODE_VALUES = ROLL_MODES.map(m => m.value);

const positiveInt = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : null; };

/** Pedido limpo (o que vai para os flags da mensagem). */
export function normalizeRequest(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const cd = positiveInt(r.cd);
  const actors = [...new Set((Array.isArray(r.actors) ? r.actors : []).filter(id => typeof id === 'string' && id))];
  const results = {};
  for (const [id, res] of Object.entries(r.results && typeof r.results === 'object' ? r.results : {})) {
    if (!actors.includes(id) || !res || typeof res !== 'object' || !Number.isFinite(Number(res.total))) continue;
    const total = Number(res.total);
    results[id] = { total, passed: cd ? total >= cd : null, userId: typeof res.userId === 'string' ? res.userId : null };
  }
  return {
    skill: String(r.skill ?? ''), label: String(r.label ?? r.skill ?? ''), cd,
    secret: !!(cd && r.secret), rollMode: MODE_VALUES.includes(r.rollMode) ? r.rollMode : 'publicroll',
    actors, results
  };
}

/** Resultado de um personagem: passou se o total alcança a CD; sem CD, `null`. */
export const verdict = (total, cd) => (positiveInt(cd) ? Number(total) >= positiveInt(cd) : null);

/** Grava (ou troca) o resultado de um personagem, conferindo se ele faz parte do pedido. */
export function withResult(request, actorId, total, userId = null) {
  const r = normalizeRequest(request);
  if (!r.actors.includes(actorId)) throw new Error('Esse personagem não está no pedido.');
  if (!Number.isFinite(Number(total))) throw new Error('Resultado inválido.');
  return normalizeRequest({ ...r, results: { ...r.results, [actorId]: { total: Number(total), userId } } });
}

/** Quem já rolou, quem falta e quantos passaram. */
export function summarize(request) {
  const r = normalizeRequest(request);
  const done = r.actors.filter(id => r.results[id]);
  const pending = r.actors.filter(id => !r.results[id]);
  const passed = done.filter(id => r.results[id].passed === true).length;
  const failed = done.filter(id => r.results[id].passed === false).length;
  return { done, pending, passed, failed, complete: !pending.length };
}

/**
 * Quem recebe a janela: usuários conectados, que não são mestre, donos de algum personagem do pedido que ainda não
 * rolou. `owns(user, actor)` diz se o usuário controla a ficha. Devolve { [userId]: [actorId] }.
 */
export function recipients(request, users = [], actors = [], owns = () => false) {
  const r = normalizeRequest(request);
  const out = {};
  for (const user of users) {
    if (!user?.active || user.isGM) continue;
    const mine = actors.filter(a => a && r.actors.includes(a.id) && !r.results[a.id] && owns(user, a)).map(a => a.id);
    if (mine.length) out[user.id] = mine;
  }
  return out;
}

/** O que o usuário pode ver de um resultado: o total some numa rolagem às cegas; o veredito some com CD secreta. */
export function visibleResult(request, actorId, { isGM = false } = {}) {
  const r = normalizeRequest(request);
  const res = r.results[actorId];
  if (!res) return null;
  return {
    total: isGM || r.rollMode !== 'blindroll' ? res.total : null,
    passed: isGM || !r.secret ? res.passed : null
  };
}

/** Texto curto da CD para quem vê: "CD 15", "CD secreta" ou "". */
export function cdText(request, { isGM = false } = {}) {
  const r = normalizeRequest(request);
  if (!r.cd) return '';
  return r.secret && !isGM ? 'CD secreta' : `CD ${r.cd}${r.secret ? ' (secreta)' : ''}`;
}
