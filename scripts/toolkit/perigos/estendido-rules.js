/**
 * Testes estendidos — regras puras (JdA p. 222–223, Tabela 5-2).
 * O grupo acumula sucessos antes de três falhas (falha total). Opções do livro: teste aberto (os jogadores escolhem a
 * perícia, cada uma só uma vez), várias perícias com sucessos exigidos em cada, CD +2 a cada teste feito, e a
 * penalidade por falha: −2 cumulativo (aqui, CD +2 por falha, que dá no mesmo) ou dano em quem falhou.
 *
 * Estado (flag da mensagem): { title, need, maxFails, cd, step, failStep, damage, damageType, secret, open,
 *   skills: [{ key, label, need }], actors: [{ uuid, name }], log: [{ uuid, name, key, label, total, cd, passed }], ended }.
 */
export const COMPLEXITIES = Object.freeze([
  Object.freeze({ need: 3, label: 'Baixa (3 sucessos)' }),
  Object.freeze({ need: 5, label: 'Média (5 sucessos)' }),
  Object.freeze({ need: 7, label: 'Alta (7 sucessos)' })
]);
export const MAX_FAILS = 3;

const int = (v, min, max, fallback) => { const n = Math.floor(Number(v)); return v !== '' && v !== null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

export function normalizeExtended(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const open = !!r.open;
  const seen = new Set();
  const skills = open ? [] : (Array.isArray(r.skills) ? r.skills : []).filter(s => s?.key && !seen.has(s.key) && seen.add(s.key))
    .map(s => ({ key: String(s.key), label: String(s.label ?? s.key), need: int(s.need, 0, 20, 0) }));
  // Cada perícia com a sua conta: o total exigido é a soma. Com alguma livre, vale o maior entre a soma e a complexidade.
  const quota = skills.reduce((n, s) => n + s.need, 0);
  const chosen = int(r.need, 1, 50, 5);
  return {
    title: String(r.title ?? '').trim() || 'Teste estendido', open, skills,
    need: quota && skills.every(s => s.need) ? quota : Math.max(chosen, quota),
    maxFails: int(r.maxFails, 1, 20, MAX_FAILS), cd: int(r.cd, 1, 99, 20),
    step: int(r.step, 0, 20, 0), failStep: int(r.failStep, 0, 20, 0),
    damage: String(r.damage ?? '').trim(), damageType: String(r.damageType ?? ''), secret: !!r.secret,
    actors: (Array.isArray(r.actors) ? r.actors : []).filter(a => a?.uuid).map(a => ({ uuid: String(a.uuid), name: String(a.name ?? '') })),
    log: (Array.isArray(r.log) ? r.log : []).map(e => ({ ...e })),
    ended: ['sucesso', 'falha', 'encerrado'].includes(r.ended) ? r.ended : ''
  };
}

export const successes = (t, key = null) => t.log.filter(e => e.passed && (key === null || e.key === key)).length;
export const failures = t => t.log.filter(e => !e.passed).length;
/** CD do próximo teste. */
export const currentDC = t => t.cd + t.step * t.log.length + t.failStep * failures(t);
/** Testes que cada participante já fez. */
const turns = (t, uuid) => t.log.filter(e => e.uuid === uuid).length;
/** Rodada atual: em cada uma, cada participante faz um teste. */
export const roundOf = t => (t.actors.length ? Math.min(...t.actors.map(a => turns(t, a.uuid))) + 1 : 1);
export const playedThisRound = (t, uuid) => turns(t, uuid) >= roundOf(t);

/** Por que a perícia não serve agora, ou ''. */
export function skillBlock(t, key) {
  if (t.open) return t.log.some(e => e.key === key) ? 'já foi usada neste teste' : '';
  const s = t.skills.find(x => x.key === key);
  if (!s) return 'não faz parte deste teste';
  return s.need && successes(t, key) >= s.need ? 'já tem os sucessos exigidos' : '';
}

/** Anota um teste e fecha se chegou ao fim. */
export function recordTest(t, { uuid, key, label = key, total }) {
  if (t.ended) throw new Error('Este teste estendido já acabou.');
  const who = t.actors.find(a => a.uuid === uuid);
  if (!who) throw new Error('Esse personagem não está neste teste estendido.');
  const block = skillBlock(t, key);
  if (block) throw new Error(`${label} ${block}.`);
  if (!Number.isFinite(Number(total))) throw new Error('Resultado inválido.');
  const cd = currentDC(t);
  const next = { ...t, log: [...t.log, { uuid, name: who.name, key, label, total: Number(total), cd, passed: Number(total) >= cd }] };
  return settle(next);
}

function settle(t) {
  const done = successes(t) >= t.need && t.skills.every(s => successes(t, s.key) >= s.need);
  return { ...t, ended: failures(t) >= t.maxFails ? 'falha' : done ? 'sucesso' : '' };
}

/** Tira o último teste (engano, nova rolagem). */
export const undoLast = t => settle({ ...t, log: t.log.slice(0, -1) });

/** Linhas de regra do cartão. */
export function extendedNotes(t) {
  return [
    t.open ? 'aberto: cada perícia só uma vez' : '', t.step ? `CD +${t.step} a cada teste` : '', t.failStep ? `CD +${t.failStep} por falha` : '',
    t.damage ? `quem falha sofre ${t.damage}` : ''
  ].filter(Boolean);
}
