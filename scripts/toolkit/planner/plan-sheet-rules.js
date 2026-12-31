/** Folha do plano (funções puras): projeção de um plano num nível, posições da Trilha e comparação de planos. */
import { fold } from '../core/t20.js';

/** Bônus de treinamento pelo nível (JdA, cap. 2). */
export const trainingBonus = level => (level >= 15 ? 6 : level >= 7 ? 4 : 2);

/**
 * Como o personagem fica no nível `level` com este plano. `now`: { level, pv, pm, attrs, skills: { chave: { value, trained, attr } } };
 * `rows`: níveis futuros [{ level, cls, attr (aumento do nível, ou lista) }]; `classOf(nome)` → { pv, pm } por nível.
 * PV e PM somam o que cada classe dá; Constituição a mais vale para todos os níveis. Sem equipamento nem efeitos.
 */
export function projectPlan(now, rows, level, classOf) {
  const attrs = { ...now.attrs };
  let { pv, pm } = now, at = now.level;
  for (const r of rows) {
    if (r.level <= now.level || r.level > level || !r.cls) continue;
    for (const a of [r.attr ?? []].flat()) {
      attrs[a] = (Number(attrs[a]) || 0) + 1;
      if (a === 'con') pv += at;
    }
    const c = classOf(r.cls) ?? {};
    pv += Math.max(1, (Number(c.pv) || 0) + (Number(attrs.con) || 0));
    pm += Number(c.pm) || 0;
    at = r.level;
  }
  const half = Math.floor(at / 2) - Math.floor(now.level / 2), train = trainingBonus(at) - trainingBonus(now.level);
  const skills = Object.fromEntries(Object.entries(now.skills ?? {}).map(([k, s]) => [k, (Number(s.value) || 0) + half + (s.trained ? train : 0) + ((Number(attrs[s.attr]) || 0) - (Number(now.attrs[s.attr]) || 0))]));
  return { level: at, pv, pm, attrs, skills };
}

/** Índices com o maior valor quando há diferença ([] = empate). */
export function best(values) {
  const nums = values.map(Number), top = Math.max(...nums);
  return nums.every(n => n === top) ? [] : nums.flatMap((n, i) => (n === top ? [i] : []));
}

/** Níveis em que as escolhas de dois planos diferem: [{ level, a: [nomes], b: [nomes] }]. */
export function planDiff(a, b) {
  const levels = [...new Set([...Object.keys(a), ...Object.keys(b)].map(Number))].sort((x, y) => x - y);
  const key = l => [...(l ?? [])].map(fold).sort().join('|');
  return levels.filter(l => key(a[l]) !== key(b[l])).map(l => ({ level: l, a: a[l] ?? [], b: b[l] ?? [] }));
}

/**
 * Trilha: linha (de cima para baixo) de cada escolha, sem sobrepor as vizinhas. Quem pede outra escolha do plano fica
 * na mesma linha dela, ligada. `chips`: [{ level, name, needs: [nomes] }]; `span`: níveis que um cartão ocupa.
 */
export function trailLanes(chips, span = 3) {
  const list = [...chips].sort((a, b) => a.level - b.level), lanes = [], links = [], where = new Map();
  // Nas pontas o cartão é empurrado para dentro: ocupa o lugar do nível 2 ou do 19.
  const at = level => Math.min(19, Math.max(2, level));
  const free = (lane, level) => (lanes[lane] ?? []).every(l => Math.abs(at(l) - at(level)) >= span);
  const out = list.map(c => {
    const from = (c.needs ?? []).map(n => where.get(fold(n))).filter(x => x && x.level < c.level).sort((x, y) => y.level - x.level)[0];
    let lane = from && free(from.lane, c.level) ? from.lane : 0;
    if (!(from && lane === from.lane && free(lane, c.level))) while (!free(lane, c.level)) lane++;
    (lanes[lane] ??= []).push(c.level);
    const placed = { ...c, lane };
    where.set(fold(c.name), placed);
    if (from) links.push({ from: { level: from.level, lane: from.lane }, to: { level: c.level, lane }, ok: c.state !== 'unmet' });
    return placed;
  });
  return { chips: out, links, lanes: Math.max(1, lanes.length) };
}
