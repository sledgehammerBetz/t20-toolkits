/**
 * Acúmulo de efeitos de itens (JdA p. 226) — funções puras.
 *
 * "Efeitos de itens [...] acumulam com os de outras fontes, mas não entre si": de dois itens com o mesmo bônus vale o
 * maior. Dentro de um item, material, melhorias e encantos somam como já vêm calculados. Exceção do livro: o bônus na
 * Defesa de armadura e escudo soma com o de um outro item. Os Rubis da Virtude dizem que acumulam e ficam de fora.
 */
import { num as n } from '../core/util.js';
import { fold } from '../core/t20.js';
const ARMOR = ['leve', 'pesada', 'escudo'];
export const STACK_TYPES = Object.freeze(['arma', 'equipamento']);
const RD_KEY = /^system\.tracos\.resistencias\.(\w+)\.(?:bonus|value)$/;
const SKILL_KEY = /^system\.pericias\.\w+\.bonus$/;
const SAVES = 'system.modificadores.pericias.resistencia';
const DEFENSE = 'system.attributes.defesa.bonus';

/** Itens cujo texto diz que o bônus se acumula com os outros: Rubis da Virtude ("cumulativos, inclusive com outros rubis"). */
export const alwaysStacks = (item, effect) => [item?.name, effect?.name].some(n => /^(?:os )?rubis? da virtude\b/.test(fold(n ?? '')));

/** Chave em que o excesso é descontado, ou '' quando os itens podem somar ali. */
export function stackKey(key, cat = '') {
  const rd = RD_KEY.exec(key ?? '');
  if (rd) return `system.tracos.resistencias.${rd[1]}.bonus`;
  if (key === SAVES || SKILL_KEY.test(key ?? '')) return key;
  return key === DEFENSE && !ARMOR.includes(cat) ? key : '';
}

/**
 * Soma por chave e por item: { chave: [{ id, name, mais, menos }] }.
 * `rows`: [{ item: { id, name, cat }, changes }]. Só mudanças numéricas do modo somar; fórmulas ficam como estão.
 */
export function itemTotals(rows = []) {
  const out = {};
  for (const { item, changes } of rows) for (const c of changes ?? []) {
    const key = stackKey(c.key, item.cat), value = String(c.value ?? '').trim() === '' ? NaN : Number(c.value);
    if (!key || Number(c.mode) !== 2 || !Number.isFinite(value) || !value) continue;
    const list = (out[key] ??= []);
    let own = list.find(x => x.id === item.id);
    if (!own) list.push(own = { id: item.id, name: item.name, mais: 0, menos: 0 });
    own[value > 0 ? 'mais' : 'menos'] += value;
  }
  return out;
}

/** O que sobra acima do melhor item (e abaixo do pior, nas penalidades): { chave: correção a somar }. */
export function stackFix(totals = {}) {
  const out = {};
  for (const [key, list] of Object.entries(totals)) {
    const sum = k => list.reduce((n, x) => n + x[k], 0);
    const fix = Math.max(...list.map(x => x.mais)) - sum('mais') + Math.min(...list.map(x => x.menos)) - sum('menos');
    if (fix) out[key] = fix;
  }
  return out;
}

/**
 * Quanto a RD geral muda contra este ataque, sabendo que na ficha só está o melhor item.
 * `rows`: [{ total, kaiju, prata, proxima }] por item: `kaiju` é a parte "/mágico" do total; `prata` e `proxima` (casco de
 * monstro) não estão na ficha.
 */
export function gearRD(rows = [], { magico = false, prata = false } = {}) {
  if (!rows.length) return 0;
  const base = Math.max(0, ...rows.map(r => r.total || 0));
  const now = Math.max(0, ...rows.map(r => (r.total || 0) - (magico ? r.kaiju || 0 : 0) + (prata ? r.prata || 0 : 0) + (r.proxima || 0)));
  return now - base;
}

/* ---------- reduções de PM ---------- */

/**
 * "Reduções no custo de PM não são cumulativas. Uma habilidade nunca pode ter seu custo reduzido para menos de 1 PM."
 * Devolve o desconto que vale (0 ou negativo). `costs`: custos usados, já vezes a quantidade; `base`: custo do próprio
 * item. Na magia e no poder tudo é uma habilidade só; no ataque cada opção é uma, e o desconto cabe na mais cara.
 */
export function bestDiscount({ base = 0, costs = [], single = true } = {}) {
  const off = Math.min(0, ...costs.map(n)), pay = costs.map(n).filter(c => c > 0);
  const room = single ? n(base) + pay.reduce((a, b) => a + b, 0) : Math.max(0, n(base), ...pay);
  return Math.max(off, Math.min(0, 1 - room)) || 0;
}

/**
 * PM a cobrar depois do uso, quando mais de um desconto entrou ou um só zerou o custo. `custo`: o que o sistema somou
 * (base, opções e descontos). O sistema gasta max(custo, 1) quando o custo ou a base passam de 0, e nada nos outros casos.
 */
export function discountDebt({ base = 0, custo = 0, costs = [], single = true } = {}) {
  const off = costs.map(n).filter(c => c < 0).reduce((a, b) => a + b, 0);
  if (!off) return 0;
  const full = n(custo) - off;
  if (full <= 0) return 0;
  const due = Math.max(1, full + bestDiscount({ base, costs, single }));
  const spent = n(custo) > 0 || n(base) > 0 ? Math.max(1, n(custo)) : 0;
  return Math.max(0, due - spent);
}
