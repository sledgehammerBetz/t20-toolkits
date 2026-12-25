/**
 * Mesa: regras puras (sem Foundry) para rerolar e inserir resultados, Desfazer de dano, cura e mana,
 * prévia da janela de uso e régua de alcance.
 */

/* ---------- crítico ---------- */

/** O d20 (ou 2d20 com kh/kl) que decide crítico e falha crítica, como o sistema marca: options.critical / fumble. */
export function d20Status(roll) {
  const d = roll?.dice?.[0];
  if (!d || Number(d.faces) !== 20) return null;
  const kept = (d.results ?? []).filter(r => r.active !== false).map(r => Number(r.result));
  const value = kept.length ? kept[0] : Number(d.total);
  const critical = Number(d.options?.critical) || 20;
  const fumble = Number(d.options?.fumble) || 1;
  return { value, critical: value >= critical, fumble: value <= fumble };
}

/** Opções do d20 que o sistema guarda nos termos e que se perdem ao refazer a rolagem a partir da fórmula. */
export const D20_OPTION_KEYS = Object.freeze(['critical', 'fumble', 'target']);

/* ---------- inserir resultado ---------- */

/**
 * Lê os valores digitados para um dado ("3, 17" ou "3 17").
 * @returns {{ ok:boolean, values?:number[], error?:string }}
 */
export function parseDieValues(text, { faces, count }) {
  const parts = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== count) return { ok: false, error: `Informe ${count} valor${count > 1 ? 'es' : ''} para ${count}d${faces}.` };
  const values = parts.map(Number);
  if (values.some(v => !Number.isInteger(v) || v < 1 || v > faces)) return { ok: false, error: `Cada valor precisa ser um número de 1 a ${faces}.` };
  return { ok: true, values };
}

/* ---------- Desfazer ---------- */

const POOLS = ['pv', 'pm'];
const num = v => Number(v) || 0;

/** Retrato dos pontos de vida e de mana de uma ficha (system.attributes). */
export function poolSnapshot(attributes = {}) {
  const out = {};
  for (const k of POOLS) out[k] = { value: num(attributes?.[k]?.value), temp: num(attributes?.[k]?.temp), min: Number(attributes?.[k]?.min ?? -Infinity), max: Number(attributes?.[k]?.max ?? Infinity) };
  return out;
}

/** A atualização mexe em PV ou PM (valor ou temporários)? */
export function touchesPools(change = {}) {
  const a = change?.system?.attributes ?? {};
  const flat = Object.keys(change ?? {});
  return POOLS.some(k => a[k] && ('value' in a[k] || 'temp' in a[k]))
    || flat.some(k => /^system\.attributes\.(pv|pm)\.(value|temp)$/.test(k));
}

/** Diferenças entre dois retratos: { pv: { value, temp }, pm: { value, temp } } (depois − antes). */
export function poolDiff(before, after) {
  const out = {};
  for (const k of POOLS) out[k] = { value: num(after?.[k]?.value) - num(before?.[k]?.value), temp: num(after?.[k]?.temp) - num(before?.[k]?.temp) };
  return out;
}

export const hasDiff = diff => POOLS.some(k => diff?.[k]?.value || diff?.[k]?.temp);

/**
 * Desfazer: devolve a diferença sobre os valores de agora (não sobre os antigos), para não apagar o que
 * aconteceu depois. Fica dentro dos limites da ficha; temporários nunca abaixo de 0.
 * @returns {Record<string, number>} atualização em notação de ponto
 */
export function undoUpdate(diff, current) {
  const out = {};
  for (const k of POOLS) {
    const d = diff?.[k] ?? {};
    const c = current?.[k] ?? {};
    if (d.value) {
      const lo = Number.isFinite(c.min) ? c.min : -Infinity;
      const hi = Number.isFinite(c.max) ? c.max : Infinity;
      out[`system.attributes.${k}.value`] = Math.min(hi, Math.max(lo, num(c.value) - d.value));
    }
    if (d.temp) out[`system.attributes.${k}.temp`] = Math.max(0, num(c.temp) - d.temp);
  }
  return out;
}

/** Refazer: aplica de novo a diferença desfeita, sobre os valores de agora e nos mesmos limites. */
export function redoUpdate(diff, current) {
  const neg = {};
  for (const k of POOLS) neg[k] = { value: -num(diff?.[k]?.value), temp: -num(diff?.[k]?.temp) };
  return undoUpdate(neg, current);
}

/**
 * Rolagens alteradas de uma mensagem: índice → resultado original (o `from` da primeira mudança).
 * Linhas antigas, sem índice, ficam de fora (o cartão só mostra o histórico).
 */
export function changedRolls(history = []) {
  const out = new Map();
  const note = (index, from) => { if (Number.isInteger(index) && Number.isFinite(Number(from)) && !out.has(index)) out.set(index, Number(from)); };
  for (const h of history ?? []) {
    note(h?.index, h?.from);
    if (h?.damage) note(h.damage.index, h.damage.from);
  }
  return out;
}

/**
 * Área no posicionamento (Alt + roda): um quadrado a mais ou a menos por passo, nunca abaixo de um.
 * Quadrado/cubo: o sistema guarda a diagonal (direção 45°), então o passo é a diagonal de um quadrado.
 */
export function resizedArea({ t, distance } = {}, sign = 1, gridDistance = 1.5) {
  const unit = Number(gridDistance) > 0 ? Number(gridDistance) : 1.5;
  const step = t === 'rect' ? unit * Math.SQRT2 : unit;
  const next = num(distance) + Math.sign(sign) * step;
  return Math.round(Math.max(step, next) * 1000) / 1000;
}

const signed = n => (n > 0 ? `+${n}` : `${n}`);

/** Linhas do cartão: [['PV', '32 → 24 (−8)'], ['PV temporários', '5 → 0 (−5)']]. */
export function diffRows(before, after, diff = poolDiff(before, after)) {
  const rows = [];
  const label = { pv: 'PV', pm: 'PM' };
  for (const k of POOLS) {
    if (diff[k].value) rows.push([label[k], `${before[k].value} → ${after[k].value} (${signed(diff[k].value).replace('-', '−')})`]);
    if (diff[k].temp) rows.push([`${label[k]} temporários`, `${before[k].temp} → ${after[k].temp} (${signed(diff[k].temp).replace('-', '−')})`]);
  }
  return rows;
}

/** Título do cartão conforme o que mudou. */
export function diffTitle(diff) {
  const pv = num(diff?.pv?.value) + num(diff?.pv?.temp);
  const pm = num(diff?.pm?.value) + num(diff?.pm?.temp);
  const parts = [];
  if (pv < 0) parts.push(`sofreu ${-pv} de dano`);
  else if (pv > 0) parts.push(`recuperou ${pv} PV`);
  if (pm < 0) parts.push(`gastou ${-pm} PM`);
  else if (pm > 0) parts.push(`recuperou ${pm} PM`);
  if (!parts.length && (diff?.pv?.value || diff?.pv?.temp || diff?.pm?.value || diff?.pm?.temp)) parts.push('teve PV/PM ajustados');
  return parts.join(' e ');
}

/** Tom do cartão: dano em vermelho, cura em verde, mana em azul (info). */
export function diffTone(diff) {
  const pv = num(diff?.pv?.value) + num(diff?.pv?.temp);
  if (pv < 0) return 'error';
  if (pv > 0) return 'success';
  return 'info';
}

/* ---------- prévia ---------- */

/** "4–11" ou "7" quando mínimo e máximo coincidem. */
export function formatRange(min, max) {
  const a = Math.round(Number(min)), b = Math.round(Number(max));
  return a === b ? `${a}` : `${a}–${b}`;
}

/** Fórmula limpa para a prévia: sem marcadores de tipo [corte], sem espaços sobrando. */
export function cleanFormula(formula) {
  return String(formula ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').replace(/\+\s*-/g, '- ').trim();
}

/** Margem de crítico como o sistema mostra: "19" ou "19/3x". */
export function critLabel(margin, mult) {
  const m = Number(margin) || 20;
  const x = Number(mult) || 2;
  return x === 2 ? `${m}` : `${m}/${x}x`;
}

/* ---------- régua de alcance ---------- */

/** Quadrados entre duas casas contando a diagonal como 1 (1,5 m), como no alcance. */
export const stepSquares = (a, b) => Math.max(Math.abs(num(b?.i) - num(a?.i)), Math.abs(num(b?.j) - num(a?.j)));

/** Quadrados ao longo de um caminho de casas ({ i, j }). */
export function pathSquares(offsets = []) {
  let n = 0;
  for (let k = 1; k < offsets.length; k++) n += stepSquares(offsets[k - 1], offsets[k]);
  return n;
}

/* ---------- metade do custo ---------- */

/**
 * Metade do custo em PM (Alta Arcana, Artista Completo): o efeito de uso tem a mudança `custo` = "/2".
 * O sistema 1.5.015 mostra a metade no cartão, mas gasta o custo cheio (máximo(custo, 1) + custoPM).
 * Devolve a diferença, sem deixar o custo abaixo de 1 PM. `custo`: custo depois dos aprimoramentos;
 * `baseCusto`: custo do item sem eles (o sistema só gasta quando um dos dois passa de 0).
 */
export function halfCostRefund({ custo, baseCusto = 0, custoPM = 0, truque = false } = {}) {
  if (truque || !(Number(custo) > 0 || Number(baseCusto) > 0)) return 0;
  const spent = Math.max(Number(custo) || 0, 1) + (Number(custoPM) || 0);
  const due = Math.max(1, Math.floor(spent / 2));
  return Math.max(0, spent - due);
}

/** Truque como o sistema decide: magia com um aprimoramento de custo não numérico (aí não gasta PM). -1 é desconto. */
export const usedAsTruque = (type, onUseEffects = []) => type === 'magia'
  && onUseEffects.some(e => e?.cost !== '' && e?.cost !== undefined && !Number.isFinite(Number(e.cost)));

/** É a mudança que corta o custo pela metade. */
export const isHalfCostChange = ch => ch?.key === 'custo' && String(ch?.value ?? '').trim() === '/2';
