/**
 * Poderes de grupo (Heróis de Arton p. 92 a 95) — regras puras, sem Foundry. Só valem com outro personagem com o mesmo
 * poder na cena. Conforto Familiar fica no descanso e Dinheiro Atrai Dinheiro no tesouro.
 */
const int = v => Math.floor(Number(v) || 0);

/** Barragem de Golpes: novo acúmulo contra `target`. `s`: { target, n, round }. Trocar de alvo guarda um por alvo. */
export function barrage(s = {}, target, { round = 0, level = 1 } = {}) {
  const old = s[target];
  return { ...s, [target]: { n: Math.min(Math.max(1, int(level)), (old?.n ?? 0) + 1), round: int(round) } };
}
/** Tira os alvos em que ninguém causou dano na rodada que passou. */
export const staleBarrage = (s = {}, round = 0) => Object.fromEntries(Object.entries(s).filter(([, v]) => int(round) - v.round <= 1));

/**
 * Espírito de União: reparte o total de PV entre os participantes, na proporção do máximo de cada um, para ninguém
 * cair antes de o total acabar. `list`: [{ id, pv, max }]. Total 0 ou menos: todos em 0.
 */
export function sharePool(list = []) {
  const total = list.reduce((n, a) => n + int(a.pv), 0), cap = list.reduce((n, a) => n + Math.max(1, int(a.max)), 0);
  if (total <= 0) return list.map(a => ({ id: a.id, pv: 0 }));
  const out = list.map(a => ({ id: a.id, max: Math.max(1, int(a.max)), pv: Math.min(Math.max(1, int(a.max)), Math.max(1, Math.floor((total * Math.max(1, int(a.max))) / cap))) }));
  let left = total - out.reduce((n, a) => n + a.pv, 0);
  for (const a of out) while (left > 0 && a.pv < a.max) { a.pv += 1; left -= 1; }
  for (const a of [...out].sort((x, y) => y.pv - x.pv)) while (left < 0 && a.pv > 1) { a.pv -= 1; left += 1; }
  return out.map(({ id, pv }) => ({ id, pv }));
}

/** Fim da cena: divide igualmente o que sobrou, sem passar do máximo de cada um. */
export function splitEqual(list = []) {
  let left = Math.max(0, list.reduce((n, a) => n + int(a.pv), 0));
  const out = list.map(a => ({ id: a.id, max: int(a.max), pv: 0 }));
  while (left > 0) {
    const open = out.filter(a => a.pv < a.max);
    if (!open.length) break;
    const each = Math.max(1, Math.floor(left / open.length));
    for (const a of open) { const n = Math.min(each, a.max - a.pv, left); a.pv += n; left -= n; }
  }
  return out.map(({ id, pv }) => ({ id, pv }));
}

/** Perícias de Carisma, para a Presença Luminosa. */
export const CHARISMA = Object.freeze(['ades', 'atua', 'dipl', 'enga', 'inti', 'joga']);
/** Presença Luminosa: quanto falta a cada um para o maior valor de cada perícia. `list`: [{ id, skills: { ades: 5, ... } }]. */
export function brightest(list = []) {
  const best = Object.fromEntries(CHARISMA.map(k => [k, Math.max(...list.map(a => int(a.skills?.[k])))]));
  return list.map(a => ({ id: a.id, plus: Object.fromEntries(CHARISMA.map(k => [k, best[k] - int(a.skills?.[k])]).filter(([, v]) => v > 0)) }));
}

/** Saúde Coletiva: PV a mais, +2 por dado de cura. */
export const sharedHealing = dice => 2 * Math.max(0, int(dice));

/** Parede de Escudos: quem continua ligado a `id` por adjacência. `rects`: { id: { x, y, w, h } } em quadrados. */
export function wallOf(id, rects = {}) {
  const near = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  const seen = new Set([id]), queue = [id];
  while (queue.length) {
    const at = rects[queue.pop()];
    for (const [k, r] of Object.entries(rects)) if (at && !seen.has(k) && near(at, r)) { seen.add(k); queue.push(k); }
  }
  return seen.size > 1 ? [...seen] : [];
}
