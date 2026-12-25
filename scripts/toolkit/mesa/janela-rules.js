/**
 * Janela de uso: regras puras (sem Foundry) para manobra, flanquear, dano máximo ou mínimo e Escolher 0/10/20.
 *
 * Fontes (Tormenta20 JdA):
 * - Tamanho (Tabela 1-21, p. 106): modificador de manobra Minúsculo −5, Pequeno −2, Médio 0, Grande +2, Enorme +5,
 *   Colossal +10; alcance natural 1,5 m até Médio, 3 m Grande, 4,5 m Enorme, 9 m Colossal.
 * - Manobras de combate (p. 234): teste de ataque corpo a corpo oposto; não há manobra com ataque à distância.
 * - Flanquear (p. 239 e Tabela 5-3): você luta corpo a corpo contra o oponente e um aliado faz o mesmo do lado oposto,
 *   com o inimigo entre vocês. Os dois recebem +2 nos testes de ataque contra ele. Não se flanqueia à distância nem
 *   com ataque desarmado (a menos que tenha Briga ou Estilo Desarmado).
 * - Ataque Furtivo (p. 73): vale contra criatura desprevenida (corpo a corpo ou alcance curto) ou que você esteja
 *   flanqueando.
 * - Escolher 0, 10 e 20 (p. 221): 0 quando o bônus já alcança a CD (passa sem rolar); 10 sem pressão; 20 sem pressão
 *   e sem consequência por falhar, gastando vinte vezes o tempo.
 * A régua do Toolkit ignora a diagonal para alcance; aqui o alcance também é contado assim (quadrados em qualquer
 * direção).
 */
import { fold } from '../core/t20.js';

export const BOOK = Object.freeze({
  manobra: 'Tormenta20 JdA p. 234 e Tabela 1-21 (p. 106)',
  flanco: 'Tormenta20 JdA p. 239',
  escolher: 'Tormenta20 JdA p. 221'
});

/** Modificador de manobra pelo tamanho do sistema (`system.tracos.tamanho`). */
export const MANEUVER_BY_SIZE = Object.freeze({ min: -5, peq: -2, med: 0, gra: 2, eno: 5, col: 10 });
export const maneuverModifier = size => MANEUVER_BY_SIZE[size] ?? 0;

/** Alcance natural em quadrados de 1,5 m. */
export const REACH_BY_SIZE = Object.freeze({ min: 1, peq: 1, med: 1, gra: 2, eno: 3, col: 6 });
export const naturalReach = size => REACH_BY_SIZE[size] ?? 1;

const MELEE = ['corpo-a-corpo', 'corpo-a-corpo-arremesso'];
/** Arma de corpo a corpo (o sistema guarda em `system.proposito`). */
export const isMeleeWeapon = system => MELEE.includes(system?.proposito ?? 'corpo-a-corpo');

/** Ataque desarmado (nome do item do sistema). */
export const isUnarmed = name => /^(ataque )?desarmado\b/.test(fold(name));

/** Pode flanquear com este item? Arma corpo a corpo; desarmado só com Briga ou Estilo Desarmado. */
export function canFlankWith(item, powerNames = []) {
  if (item?.type !== 'arma' || !isMeleeWeapon(item.system)) return false;
  if (!isUnarmed(item.name)) return true;
  const names = powerNames.map(fold);
  return names.includes('briga') || names.includes('estilo desarmado');
}

/** Alcance do atacante com a arma: natural, dobrado por arma alongada. */
export const weaponReach = (size, system) => naturalReach(size) * (system?.propriedades?.alo ? 2 : 1);

/* ---------- geometria do flanco (em quadrados) ---------- */

/** Quadrados ocupados por um retângulo { x, y, w, h } (coluna, linha, largura, altura). */
export function squaresOf(rect) {
  const out = [];
  for (let dx = 0; dx < Math.max(1, rect.w); dx++) for (let dy = 0; dy < Math.max(1, rect.h); dy++) out.push({ x: rect.x + dx, y: rect.y + dy });
  return out;
}

/** Distância em quadrados de um quadrado até um retângulo (a diagonal conta como um quadrado). 0 = dentro. */
export function distanceTo(square, rect) {
  const dx = Math.max(0, rect.x - square.x, square.x - (rect.x + Math.max(1, rect.w) - 1));
  const dy = Math.max(0, rect.y - square.y, square.y - (rect.y + Math.max(1, rect.h) - 1));
  return Math.max(dx, dy);
}

const EPS = 1e-9;

/**
 * A linha entre os centros de dois quadrados atravessa o retângulo entrando por um lado e saindo pelo oposto?
 * Só tocar um canto não conta. Um canto de entrada vale pelos dois lados que forma.
 */
export function crossesOpposite(a, b, rect) {
  const p = { x: a.x + 0.5, y: a.y + 0.5 }, q = { x: b.x + 0.5, y: b.y + 0.5 };
  const x0 = rect.x, x1 = rect.x + Math.max(1, rect.w), y0 = rect.y, y1 = rect.y + Math.max(1, rect.h);
  const inside = pt => pt.x > x0 + EPS && pt.x < x1 - EPS && pt.y > y0 + EPS && pt.y < y1 - EPS;
  if (inside(p) || inside(q)) return false;
  // Liang–Barsky: trecho da linha dentro do retângulo.
  const dx = q.x - p.x, dy = q.y - p.y;
  let t0 = 0, t1 = 1;
  for (const [pk, qk] of [[-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y]]) {
    if (Math.abs(pk) < EPS) { if (qk < 0) return false; continue; }
    const t = qk / pk;
    if (pk < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  if (t1 - t0 < EPS) return false;
  const at = t => ({ x: p.x + dx * t, y: p.y + dy * t });
  const sides = pt => ({
    l: Math.abs(pt.x - x0) < 1e-6, r: Math.abs(pt.x - x1) < 1e-6, t: Math.abs(pt.y - y0) < 1e-6, b: Math.abs(pt.y - y1) < 1e-6
  });
  const s = sides(at(t0)), e = sides(at(t1));
  // Passar só ao longo de uma borda (entra e sai pelo mesmo lado) não é atravessar.
  const sameEdge = (s.l && e.l) || (s.r && e.r) || (s.t && e.t) || (s.b && e.b);
  if (sameEdge) return false;
  return (s.l && e.r) || (s.r && e.l) || (s.t && e.b) || (s.b && e.t);
}

/**
 * O atacante flanqueia o alvo com este aliado?
 * `attacker`, `ally`, `target`: { x, y, w, h } em quadrados. `attackerReach`, `allyReach`: alcance em quadrados.
 * Cada criatura precisa alcançar o alvo; criaturas grandes testam a linha a partir de cada quadrado.
 */
export function flanksWith({ attacker, ally, target, attackerReach = 1, allyReach = 1 }) {
  const near = (sq, reach) => { const d = distanceTo(sq, target); return d >= 1 && d <= reach; };
  const mine = squaresOf(attacker).filter(sq => near(sq, attackerReach));
  const theirs = squaresOf(ally).filter(sq => near(sq, allyReach));
  return mine.some(a => theirs.some(b => crossesOpposite(a, b, target)));
}

/** Primeiro aliado que flanqueia o alvo junto com o atacante (ou null). `allies`: [{ id, name, rect, reach }]. */
export function flankingAlly({ attacker, attackerReach, target, allies = [] }) {
  return allies.find(a => flanksWith({ attacker, ally: a.rect, target, attackerReach, allyReach: a.reach })) ?? null;
}

/* ---------- efeitos de uso do Toolkit ---------- */

const ONUSE = { onuse: true, self: false, skill: false, ability: false, aumenta: false, custo: '', durationScene: false, items: '' };

/**
 * Efeitos de uso que o Toolkit põe na ficha (desligados; a janela de uso marca quando vale).
 * - flanco: +2 no ataque (armas).
 * - manobra: modificador de tamanho no ataque (armas); o valor acompanha o tamanho da ficha.
 * - max / min: dano máximo ou mínimo (o próprio sistema maximiza com a mudança "max"/"min").
 */
export const TOOL_EFFECTS = Object.freeze({
  flanco: Object.freeze({
    name: 'Flanqueando', img: 'icons/svg/combat.svg', targets: { attack: true },
    description: `Você e um aliado estão em lados opostos do alvo, lutando corpo a corpo: +2 no ataque (${BOOK.flanco}).`,
    changes: () => [{ key: 'ataque', mode: 2, value: '2', priority: 0 }]
  }),
  manobra: Object.freeze({
    name: 'Manobra', img: 'icons/svg/thrust.svg', targets: { attack: true },
    description: `Teste de manobra: ataque corpo a corpo oposto, com o modificador de tamanho (${BOOK.manobra}). O dano rolado não se aplica.`,
    changes: (value = 0) => [{ key: 'ataque', mode: 2, value: String(value), priority: 0 }]
  }),
  mira: Object.freeze({
    name: 'Mirando', img: 'icons/svg/target.svg', targets: { attack: true },
    description: 'Ataque mirado em perna, braço ou tronco: −5 no ataque (regra opcional, Heróis de Arton p. 297).',
    changes: () => [{ key: 'ataque', mode: 2, value: '-5', priority: 0 }]
  }),
  miraCabeca: Object.freeze({
    name: 'Mirando na cabeça', img: 'icons/svg/target.svg', targets: { attack: true },
    description: 'Ataque mirado na cabeça: −10 no ataque (regra opcional, Heróis de Arton p. 297).',
    changes: () => [{ key: 'ataque', mode: 2, value: '-10', priority: 0 }]
  }),
  max: Object.freeze({
    name: 'Dano máximo', img: 'icons/svg/upgrade.svg', targets: { attack: true, spell: true, power: true, consumable: true, equipment: true },
    description: 'O dano sai no valor máximo de cada dado (poderes e efeitos que maximizam o dano, ou decisão do mestre).',
    changes: () => [{ key: 'dano', mode: 0, value: 'max', priority: 0 }]
  }),
  min: Object.freeze({
    name: 'Dano mínimo', img: 'icons/svg/downgrade.svg', targets: { attack: true, spell: true, power: true, consumable: true, equipment: true },
    description: 'O dano sai no valor mínimo de cada dado (efeitos que minimizam o dano, ou decisão do mestre).',
    changes: () => [{ key: 'dano', mode: 0, value: 'min', priority: 0 }]
  })
});

export const TOOL_KINDS = Object.freeze(Object.keys(TOOL_EFFECTS));

/** Dados do ActiveEffect de um tipo (`kind`). `value`: modificador da manobra. */
export function toolEffectData(kind, { origin = null, value = 0, moduleId = 't20-toolkit' } = {}) {
  const def = TOOL_EFFECTS[kind];
  if (!def) return null;
  const targets = { attack: false, spell: false, power: false, consumable: false, equipment: false, ...def.targets };
  return {
    name: def.name, img: def.img, type: 'base', disabled: true, transfer: false, origin, description: def.description,
    changes: def.changes(value),
    flags: { tormenta20: { ...ONUSE, ...targets }, [moduleId]: { janela: kind } }
  };
}

/** Quais efeitos do Toolkit valem para este item: { flanco, manobra, mira, miraCabeca, max, min } (booleanos). */
export function relevantKinds(item, { powerNames = [], rules = {} } = {}) {
  const melee = item?.type === 'arma' && isMeleeWeapon(item.system);
  const hasDamage = (item?.system?.rolls ?? []).some(r => r?.type === 'dano' && r.parts?.[0]?.[0]);
  const aim = !!(rules.aimedAttacks && item?.type === 'arma');
  return {
    flanco: !!(rules.autoFlank && canFlankWith(item, powerNames)),
    manobra: !!(rules.maneuver && melee),
    mira: aim, miraCabeca: aim,
    max: !!(rules.damageExtremes && hasDamage),
    min: !!(rules.damageExtremes && hasDamage)
  };
}

/* ---------- Escolher 0, 10 e 20 ---------- */

export const TAKE_VALUES = Object.freeze([0, 10, 20]);

export const TAKE_LABELS = Object.freeze({
  '': 'Rolar o dado',
  0: 'Escolher 0 (só se o bônus já alcança a CD)',
  10: 'Escolher 10 (sem pressão)',
  20: 'Escolher 20 (sem pressão nem risco; 20 vezes o tempo)'
});

/** Valor de Escolher lido do formulário ('' = rolar). */
export function parseTake(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  return TAKE_VALUES.includes(n) ? n : null;
}

const D20 = /(^|[^\w])(\d*)d20(?:k[hl]\d*)?(?![\w])/i;

/**
 * Fórmula com o d20 trocado por um valor fixo: "1d20 + 8" → "10 + 8". Escolher 0 tira o dado ("8").
 * Devolve null se a fórmula não tem d20.
 */
export function takeFormula(formula, value) {
  const f = String(formula ?? '');
  if (!D20.test(f)) return null;
  if (value === 0) {
    const out = f.replace(D20, '$1').replace(/^\s*[+]\s*/, '').replace(/\(\s*[+]\s*/, '(').trim();
    return out || '0';
  }
  return f.replace(D20, `$1${value}`);
}
