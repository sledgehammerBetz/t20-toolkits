/**
 * Criação de personagem (Tormenta20 JdA, cap. 1). Funções puras.
 * - Atributos por pontos: todos em 0, 10 pontos (gastar exatamente); custo 1→1, 2→2, 3→4, 4→7; qualquer atributo pode ir a −1 e devolve 1 ponto.
 * - Atributos por rolagem: 6× (4d6, descarta o menor) convertidos pela Tabela 1-1; se a soma for < 6, rola de novo o menor.
 * - Perícias da classe: as fixas, uma de cada "A ou B", mais N à escolha da lista; Int positiva dá Int perícias extras (quaisquer).
 * - Origem: 2 benefícios da lista (perícias e/ou poderes).
 */
import { fold } from '../core/t20.js';

export const ATTRS = Object.freeze(['for', 'des', 'con', 'int', 'sab', 'car']);
export const ATTR_LABELS = Object.freeze({ for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma' });
export const POINT_COST = Object.freeze({ '-1': -1, 0: 0, 1: 1, 2: 2, 3: 4, 4: 7 });
export const POINT_BUDGET = 10;

export function pointsSpent(base) {
  return ATTRS.reduce((s, a) => s + (POINT_COST[base?.[a] ?? 0] ?? Infinity), 0);
}

/** Somas que a compra consegue gastar (seis atributos de −1 a +4). */
const SPENDABLE = [...ATTRS.reduce(sums => new Set([...sums].flatMap(s => Object.values(POINT_COST).map(c => s + c))), new Set([0]))];

/**
 * Pontos que precisam ser gastos: o orçamento da mesa ou, se nenhuma compra fecha nele (acima de 37), a maior soma
 * possível até ali. Tudo em +4 custa 42: passar disso não trava a criação.
 */
export function spendTarget(budget = POINT_BUDGET) {
  return Math.max(...SPENDABLE.filter(s => s <= budget));
}

export function validatePoints(base, budget = POINT_BUDGET) {
  const errors = [];
  for (const a of ATTRS) if (!(String(base?.[a] ?? 0) in POINT_COST)) errors.push(`${ATTR_LABELS[a]}: use valores de −1 a 4.`);
  const spent = pointsSpent(base);
  const target = spendTarget(budget);
  const left = target - spent;
  if (left < 0) errors.push(`Gastou ${spent} de ${target} pontos.`);
  else if (left > 0) errors.push(`Faltam ${left} ponto${left > 1 ? 's' : ''} para gastar (é preciso gastar exatamente ${target}).`);
  return { ok: errors.length === 0, errors, spent, left };
}

/**
 * Atributos mínimos de um texto de pré-requisito ("For 1, treinado em Luta" → [{ attr: 'for', min: 1 }]).
 * Só as partes que pedem um atributo sozinho: "For 1 ou Des 1" fica de fora (a escolha é do jogador).
 */
export function attributeRequirements(text) {
  const out = [];
  for (const piece of String(text ?? '').split(/,|\se\s(?=[A-ZÁÉÍÓÚ0-9])/).map(s => s.trim()).filter(Boolean)) {
    if (/\sou\s/i.test(piece)) continue;
    const m = fold(piece).match(/^(for|des|con|int|sab|car)\s*(-?\d+)$/);
    if (m) out.push({ attr: m[1], min: Number(m[2]) });
  }
  return out;
}

/**
 * Partes "A ou B" só de atributos ("For 1 ou Des 1"): o jogador escolhe qual cumprir.
 * @returns {{i:number, text:string, alts:{attr:string, min:number}[]}[]}  `i` = posição da parte no texto
 */
export function attributeChoices(text) {
  const out = [];
  String(text ?? '').split(/,|\se\s(?=[A-ZÁÉÍÓÚ0-9])/).map(s => s.trim()).filter(Boolean).forEach((piece, i) => {
    if (!/\sou\s/i.test(piece)) return;
    const alts = piece.split(/\s+ou\s+/i).map(s => fold(s).trim().match(/^(for|des|con|int|sab|car)\s*(-?\d+)$/));
    if (alts.every(Boolean)) out.push({ i, text: piece, alts: alts.map(m => ({ attr: m[1], min: Number(m[2]) })) });
  });
  return out;
}

/**
 * Pisos de atributo pedidos pelos poderes: o maior mínimo de cada atributo e quanto a base precisa ter
 * descontando os bônus (raça, idade, origem, efeitos de poderes).
 * @param {{attr:string, min:number, power:string}[]} reqs
 * @param {Record<string,number>} bonus  tudo o que soma à base no total final
 * @returns {Record<string,{min:number, base:number, powers:string[]}>}
 */
export function attributeFloors(reqs, bonus = {}) {
  const out = {};
  for (const r of reqs ?? []) {
    if (!ATTRS.includes(r.attr)) continue;
    const f = out[r.attr] ??= { min: -Infinity, base: 0, powers: [] };
    if (r.min > f.min) { f.min = r.min; f.powers = []; }
    if (r.min === f.min && r.power && !f.powers.includes(r.power)) f.powers.push(r.power);
  }
  for (const [a, f] of Object.entries(out)) f.base = f.min - (Number(bonus[a]) || 0);
  return out;
}

/**
 * Compra de pontos com os pisos: cada atributo sobe até a base pedida (no máximo 4).
 * Não mexe no que o jogador gravou: tirando o poder, o valor dele volta.
 * @returns {{base:Record<string,number>, raised:string[], impossible:string[]}}
 */
export function applyFloors(base, floors) {
  const out = Object.fromEntries(ATTRS.map(a => [a, Number(base?.[a] ?? 0)]));
  const raised = [], impossible = [];
  for (const [a, f] of Object.entries(floors ?? {})) {
    if (f.base > 4) impossible.push(a);
    const want = Math.min(4, f.base);
    if (out[a] < want) { out[a] = want; raised.push(a); }
  }
  return { base: out, raised, impossible };
}

/**
 * Rolagem: põe nos atributos pedidos pelos poderes o menor resultado que cumpre (ou o maior, se nenhum cumpre),
 * do mínimo mais alto para o mais baixo; os outros atributos ficam com o que tinham ou com o que sobrou.
 * @param {number[]} values  valor de cada resultado rolado
 * @param {Record<string,number|string>} assign  atributo → índice do resultado
 * @param {Record<string,{base:number}>} floors  base necessária por atributo
 * @returns {Record<string,number>}
 */
export function placeRollsForFloors(values, assign = {}, floors = {}) {
  const free = new Set(values.map((_, i) => i));
  const out = {};
  const wanted = Object.entries(floors).filter(([a]) => ATTRS.includes(a)).sort((x, y) => y[1].base - x[1].base);
  for (const [a, f] of wanted) {
    const pool = [...free].sort((i, j) => values[i] - values[j]);
    const i = pool.find(k => values[k] >= f.base) ?? pool.at(-1);
    if (i === undefined) continue;
    out[a] = i; free.delete(i);
  }
  for (const a of ATTRS) {
    if (a in out) continue;
    const cur = assign?.[a] === '' || assign?.[a] === undefined ? null : Number(assign[a]);
    if (cur !== null && free.has(cur)) { out[a] = cur; free.delete(cur); }
  }
  for (const a of ATTRS) {
    if (a in out || !free.size) continue;
    const had = assign?.[a] !== '' && assign?.[a] !== undefined;
    if (!had) continue; // quem não tinha resultado continua sem
    const i = [...free][0]; out[a] = i; free.delete(i);
  }
  return out;
}

/** Próximo valor ao subir/descer um atributo na compra de pontos (−1 a 4). */
export function stepPoint(value, delta) {
  const v = Math.max(-1, Math.min(4, (Number(value) || 0) + Math.sign(delta)));
  return v;
}

/** Tabela 1-1: resultado de 4d6 (descartando o menor) → valor do atributo. */
export function rollToValue(total) {
  if (total <= 7) return -2;
  if (total <= 9) return -1;
  if (total <= 11) return 0;
  if (total <= 13) return 1;
  if (total <= 15) return 2;
  if (total <= 17) return 3;
  return 4;
}

/** Rola os seis atributos. `d6` pode ser trocado em testes. */
export function rollAttributes(d6 = () => 1 + Math.floor(Math.random() * 6)) {
  const roll = () => { const dice = [d6(), d6(), d6(), d6()].sort((a, b) => a - b); return dice.slice(1).reduce((s, x) => s + x, 0); };
  const totals = Array.from({ length: 6 }, roll);
  let guard = 0;
  while (totals.map(rollToValue).reduce((s, x) => s + x, 0) < 6 && guard++ < 100) {
    const i = totals.indexOf(Math.min(...totals));
    totals[i] = roll();
  }
  return totals.map(t => ({ total: t, value: rollToValue(t) }));
}

/**
 * Texto de perícias da classe → estrutura.
 * "Luta (For) ou Pontaria (Des), Fortitude (Con), mais 2 a sua escolha entre A (Car), B (For) e C (Des)."
 */
export function parseClassSkills(text, count = 0) {
  const clean = String(text ?? '').replace(/-\s+/g, '').replace(/\s*\((For|Des|Con|Int|Sab|Car)\)/g, '').replace(/\.$/, '');
  const [fixedPart, choicePart = ''] = clean.split(/,?\s*mais\s+\d+\s+a\s+sua\s+escolha\s+entre\s+/i);
  const list = s => s.split(/,|\s+e\s+/).map(x => x.trim()).filter(Boolean);
  const fixed = [], oneOf = [];
  for (const piece of fixedPart.split(/,|\s+e\s+(?=[A-ZÁÉÍÓÚ])/).map(x => x.trim()).filter(Boolean)) {
    if (/\sou\s/.test(piece)) oneOf.push(piece.split(/\s+ou\s+/).map(x => x.trim()));
    else fixed.push(piece);
  }
  const options = [...new Set(list(choicePart).flatMap(x => x.split(/\s+(?=[A-ZÁÉÍÓÚ][a-záéíóúãç]+$)/)).map(x => x.trim()))];
  return { fixed, oneOf, options, count: Number(count) || 0 };
}

/** Perícias extras por Inteligência positiva. */
export function intBonusSkills(intValue) {
  return Math.max(0, Number(intValue) || 0);
}

/**
 * Nome de perícia do livro → chave no sistema.
 * @param {string} name     ex.: "Misticismo", "Ofício (alquimista)", "Ofício"
 * @param {Record<string,string>} labels  chave → rótulo (ex.: alqu → "Ofício: Alquimista")
 * @returns {{key:string|null, custom?:string, anyCraft?:boolean}}
 */
export function skillKeyFor(name, labels) {
  const f = fold(name).replace(/[()]/g, ' ').replace(/[:\s]+/g, ' ').trim();
  if (f === 'oficio') return { key: null, anyCraft: true };
  for (const [key, label] of Object.entries(labels)) {
    const l = fold(label).replace(/[():]/g, ' ').replace(/\s+/g, ' ').trim();
    if (l === f) return { key };
  }
  const m = f.match(/^oficio (.+)$/);
  if (m) return { key: null, custom: `Ofício: ${m[1].charAt(0).toUpperCase()}${m[1].slice(1)}` };
  return { key: null };
}
