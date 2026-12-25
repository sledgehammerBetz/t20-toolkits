/**
 * Cálculo de dano por acerto: crítico, furtivo, RD, imunidades e chances (funções puras, testáveis em Node).
 *
 * Dois tipos de imunidade:
 * - Ignorar DANO DE X: só o dano daquela fonte vira zero; o resto do efeito acontece. É a "imunidade" do sistema
 *   (`tracos.resistencias.<tipo>.imunidade`) e a lista `semDano` da janela Defesas.
 * - Ignorar X: a fonte inteira não vale para a criatura, com dano e efeitos. É a lista `ignora`, mais as categorias
 *   de `tracos.ic.value` (veneno, medo, mental...).
 * Chances (d100, uma vez por ataque e por alvo):
 * - Fortificação (elmos, aço-rubi, Fortificado, Anatomia Insana...): se passa, o alvo conta como imune a crítico e
 *   furtivo naquele ataque: o dano adicional sai e o resto continua.
 * - Chance de falha (camuflagem, matéria vermelha...): se acontece, o ataque erra. As fontes se somam até 75% (JdA p. 226).
 * Itens não acumulam com itens, nem magias com magias; habilidades acumulam (JdA p. 226).
 *
 * O sistema 1.5.015 cobra a RD por rolagem, não conhece crítico na hora de aplicar e muda a RD da ficha quando a
 * rolagem a ignora. Aqui um acerto é uma conta só, sobre uma cópia da RD. Ganchos em dano-actions.js.
 */
import { fold } from '../core/t20.js';
import { gearRD } from './acumulo-rules.js';

/** Tipos de dano do sistema (CONFIG.T20.damageTypes), sem "dano" e "perda". */
export const DAMAGE_TYPES = Object.freeze({
  acido: 'ácido', corte: 'corte', eletricidade: 'eletricidade', essencia: 'essência', fogo: 'fogo', frio: 'frio',
  impacto: 'impacto', luz: 'luz', perfuracao: 'perfuração', psiquico: 'psíquico', trevas: 'trevas'
});
/** Fontes que uma criatura pode ignorar por inteiro, além dos tipos de dano. */
export const SOURCE_TAGS = Object.freeze({
  critico: 'acertos críticos', furtivo: 'ataques furtivos', magico: 'magia', arcano: 'magia arcana', divino: 'magia divina',
  veneno: 'veneno', medo: 'medo', mental: 'efeitos mentais', metabolismo: 'metabolismo', metamorfose: 'metamorfose',
  movimento: 'movimento', cansaco: 'cansaço', atordoamento: 'atordoamento', sentidos: 'sentidos', climatico: 'clima',
  encantamento: 'encantamento', ilusao: 'ilusão', necromancia: 'necromancia', naoletal: 'dano não letal'
});
export const tagLabel = t => DAMAGE_TYPES[t] ?? SOURCE_TAGS[t] ?? t;

/** Condição que é o próprio efeito de um tipo de fonte: quem ignora a fonte não a recebe. */
export const CONDITION_SOURCE = Object.freeze({
  emchamas: 'fogo', congelado: 'frio', arrefecido: 'frio', eletrizado: 'eletricidade', eletrificado: 'eletricidade', envenenado: 'veneno'
});

/** JdA p. 238–239. `densa`: a camuflagem leve com chance de 50% (Camuflagem Ilusória, +3 PM, JdA p. 183). */
export const CONCEALMENT = Object.freeze({ leve: 20, densa: 50, total: 50 });
/** Chance de falha nunca acumula acima disto (JdA p. 226). */
export const MAX_MISS = 75;

const HEAL = Object.freeze({ curapv: 'heal', curatpv: 'tempHP', curapm: 'manaGain', curatpm: 'tempMP' });
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = v => Math.max(0, Math.min(100, Math.round(num(v))));

/* ---------- ler a rolagem ---------- */

/**
 * Parcelas de uma rolagem: [{ type, value, dice, critico, furtivo, materia }]. `critico`, `furtivo` e `materia`: quanto
 * do valor é dano adicional daquele tipo (nunca contado duas vezes: o dobro do furtivo conta só como furtivo).
 *
 * `ctx.critico`: multiplicador quando a rolagem saiu multiplicada (0: não). O sistema multiplica o primeiro dado; dados
 * "danoMultiplicavel" ficam com flavor vazio depois; "danoCritico" só existe no crítico; Lancinante multiplica os
 * números (`ctx.lancinante`). `ctx.marcas`: { [índice do termo]: 'furtivo' | 'materia' }.
 */
export function readTerms(terms = [], ctx = {}, fallback = 'dano') {
  const list = [...(terms ?? [])];
  const flavorOf = t => t?.options?.flavor ?? t?.flavor;
  const real = f => f && !['danoCritico', 'danoMultiplicavel'].includes(f);
  const main = real(flavorOf(list[0])) ? flavorOf(list[0]) : fallback;
  const x = Math.max(1, num(ctx?.critico) || 1);
  const out = [];
  let sign = 1;
  list.forEach((t, i) => {
    if (t?.operator) { sign = t.operator === '-' ? -1 : 1; return; }
    const total = Number(t?.total);
    if (!Number.isFinite(total)) return;
    const f = flavorOf(t);
    const dice = t.faces ? num(t.number) : 0;
    const part = { type: real(f) ? f : main, value: sign * total, dice, critico: 0, furtivo: 0, materia: 0 };
    const mark = ctx?.marcas?.[i];
    if (mark === 'furtivo' || mark === 'materia') part[mark] = part.value;
    else if (x > 1) {
      if (f === 'danoCritico') part.critico = part.value;
      else if (t.faces && (i === 0 || f === '')) part.critico = sign * criticalShare(t, x);
      else if (!t.faces && ctx.lancinante) part.critico = part.value - Math.trunc(part.value / x);
    }
    sign = 1;
    out.push(part);
  });
  return out;
}

/** Quanto um dado multiplicado soma além dos dados de antes do crítico (os primeiros resultados são os básicos). */
export function criticalShare(term, x) {
  const total = num(term?.total);
  const base = Math.round(num(term?.number) / x);
  const kept = (term?.results ?? []).filter(r => r.active !== false && !r.discarded).map(r => num(r.count ?? r.result));
  if (!kept.length) return total - Math.round(total / x);
  // Dados que explodem entram no fim da lista: a parte deles se divide na mesma proporção.
  const extra = kept.slice(num(term.number)).reduce((n, v) => n + v, 0);
  const basic = kept.slice(0, base).reduce((n, v) => n + v, 0) + Math.round(extra / x);
  return Math.max(0, total - basic);
}

/** Junta as parcelas por tipo: { [tipo]: { value, dice, critico, furtivo, materia } }. */
export function byType(parts = []) {
  const out = {};
  for (const p of parts) {
    const o = (out[p.type] ??= { value: 0, dice: 0, critico: 0, furtivo: 0, materia: 0 });
    for (const k of Object.keys(o)) o[k] += num(p[k]);
  }
  return out;
}

/**
 * Índices dos dados que vieram de um poder ou material: `extras` = [{ marca, formula: '2d6' }]. O primeiro termo é o
 * dano da arma e nunca conta. Cada dado serve a um extra só.
 */
export function markTerms(terms = [], extras = []) {
  const out = {};
  for (const e of extras) {
    const m = /^\s*(\d*)d(\d+)/i.exec(String(e?.formula ?? ''));
    if (!m) continue;
    const n = Number(m[1] || 1), faces = Number(m[2]);
    const i = terms.findIndex((t, k) => k > 0 && !(k in out) && Number(t?.faces) === faces && Number(t?.number) === n);
    if (i > 0) out[i] = e.marca;
  }
  return out;
}

/* ---------- defesas do alvo ---------- */

export const EMPTY_DEFENSES = Object.freeze({ fortificacao: [], falha: [], ignora: {}, semDano: {}, rdMagica: 0, rdItens: [], cura: {}, incorporeo: '' });

/** Fortificação e chance de falha por material (JdA p. 166–167). */
const MATERIAL_DEF = Object.freeze({
  'ruby-steel': { grupo: 'fortificacao', leve: 25, escudo: 25, pesada: 50 },
  'red-matter': { grupo: 'falha', leve: 10, escudo: 10, pesada: 25 }
});

/** Itens equipados com defesa fixa, pelo nome inteiro. */
const ITEM_DEF = Object.freeze({
  'elmo leve': { fortificacao: 25 }, 'elmo pesado': { fortificacao: 50 }, muralha: { fortificacao: 50 },
  'escudo de vime': { camuflagem: 'leve' }
});

/** Poderes sempre ligados. `t`: poderes da Tormenta na ficha; `n`: cópias do poder. */
const POWER_DEF = Object.freeze({
  'anatomia insana': ({ t }) => ({ fortificacao: 25 * (1 + Math.floor(Math.max(0, t - 1) / 2)) }),
  incorporeo: () => ({ incorporeo: true }),
  'borrao de tigre-de-hyninn': ({ n }) => ({ falha: n > 1 ? 50 : 25 })
});

/** Efeitos ligados na ficha, pelo começo do nome. */
const EFFECT_DEF = Object.freeze([
  ['corpo de areia', () => ({ fortificacao: 25, ignora: ['movimento'] })],
  // Magias de Heróis de Arton (p. 252 e 254).
  ['ossos de adamante', () => ({ fortificacao: 25, origem: 'magia' })],
  ['coracao imortal', () => ({ fortificacao: 100, origem: 'magia' })],
  ['vingador santificado', () => ({ ignora: ['critico'] })],
  ['camuflagem ilusoria', () => ({ camuflagem: 'leve' })],
  ['invisibilidade', () => ({ camuflagem: 'total' })],
  ['cortina de poeira', () => ({ camuflagem: 'leve' })],
  ['misterio nebuloso', () => ({ camuflagem: 'leve' })],
  ['sombra dos ermos', () => ({ camuflagem: 'leve' })],
  ['mais la do que aqui', () => ({ camuflagem: 'leve' })],
  ['presa de hyninn', () => ({ falha: 25, tudo: true })],
  ['desprezar a realidade', ({ t }) => ({ falha: Math.min(50, 20 + 5 * Math.floor(Math.max(0, t - 1) / 2)), tudo: true })]
]);

const NAMES = Object.freeze({
  'acertos criticos': 'critico', criticos: 'critico', 'ataques furtivos': 'furtivo', 'ataque furtivo': 'furtivo', magia: 'magico', magias: 'magico',
  'dano nao letal': 'naoletal', 'efeitos mentais': 'mental', ...Object.fromEntries([...Object.keys(DAMAGE_TYPES), ...Object.keys(SOURCE_TAGS)].map(k => [k, k]))
});

/**
 * Imunidades escritas no texto de uma criatura: "imune a acertos críticos, ácido e veneno" →
 * { ignora: ['critico','acido','veneno'], semDano: [] }. "imune a dano de fogo" entra em `semDano`.
 */
export function immunitiesInText(text) {
  const out = { ignora: new Set(), semDano: new Set() };
  const t = fold(String(text ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  for (const m of t.matchAll(/\bimun(?:e|es|idade) a ([^.;()]+)/g)) {
    let dano = false;
    for (const raw of m[1].split(/\s*,\s*|\s+e(?:\/ou)?\s+/)) {
      let w = raw.trim().replace(/^(?:a|ao|aos|as|efeitos? de)\s+/, '');
      if (/^(?:reducao|rd|resistencia|vulnerabilidade|fortificacao|cura acelerada)\b/.test(w)) break; // outra defesa da lista
      const d = /^danos? (?:de|por) (.+)$/.exec(w);
      if (d) { dano = true; w = d[1]; }
      const key = NAMES[w];
      if (key) (dano && DAMAGE_TYPES[key] ? out.semDano : out.ignora).add(key);
    }
  }
  return { ignora: [...out.ignora], semDano: [...out.semDano] };
}

/**
 * Tudo o que protege o alvo:
 * @param {object} o
 * @param {{ name, type, equipped, cat, material, enchants, text, imunes, rd, proxima }[]} o.items  `imunes`: tipos que os
 *   efeitos do item dão; `rd`: RD geral que ele dá na ficha; `proxima`: RD contra o próximo dano (casco de monstro)
 * @param {{ name, changes: {key,value}[] }[]} o.effects  efeitos ligados
 * @param {string[]} o.statuses
 * @param {string[]} o.ic            `system.tracos.ic.value`
 * @param {number} o.tormenta        poderes da Tormenta na ficha
 * @param {boolean} o.npc
 * @param {string} o.texto           linha de resistências da ficha de criatura
 * @param {object} o.manual          janela Defesas: { fortificacao, falha, falhaTudo, camuflagem, ignora[], semDano[], rdMagica }
 */
export function readDefenses({ items = [], effects = [], statuses = [], ic = [], tormenta = 0, npc = false, texto = '', manual = {} } = {}) {
  const d = { fortificacao: [], falha: [], ignora: {}, semDano: {}, rdMagica: 0, rdItens: [], cura: {}, incorporeo: '' };
  const cover = [];
  const add = (def, label) => {
    if (num(def.fortificacao) > 0) d.fortificacao.push({ value: pct(def.fortificacao), label, origem: def.origem ?? 'habilidade', fonte: def.fonte ?? label });
    if (def.incorporeo) d.incorporeo ||= label;
    if (num(def.falha) > 0) d.falha.push({ value: pct(def.falha), label, tudo: !!def.tudo });
    if (CONCEALMENT[def.camuflagem]) cover.push({ tipo: def.camuflagem, label });
    for (const k of def.ignora ?? []) d.ignora[k] ??= label;
    for (const k of def.semDano ?? []) d.semDano[k] ??= label;
    d.rdMagica += num(def.rdMagica);
  };
  const done = new Set();
  for (const it of items) {
    const name = fold(it.name);
    if (it.type === 'poder') {
      const fn = POWER_DEF[name];
      if (fn && !done.has(name)) { done.add(name); add(fn({ t: tormenta, n: items.filter(i => i.type === 'poder' && fold(i.name) === name).length }), it.name); }
      if (npc && /imun/.test(name)) add(immunitiesInText(it.text), it.name);
      // Golem: dano mágico do elemento dele vira cura de metade (JdA p. 27).
      if (name.startsWith('fonte elemental')) for (const t of it.imunes ?? []) d.cura[t] ??= it.name;
      continue;
    }
    if (!it.equipped) continue;
    const fonte = `${it.name}#${items.indexOf(it)}`;
    if (ITEM_DEF[name]) add({ ...ITEM_DEF[name], origem: 'item', fonte }, it.name);
    const body = ['leve', 'pesada', 'escudo'].includes(it.cat), big = it.cat === 'pesada';
    const kaiju = body && it.material === 'kaiju-plating' ? (big ? 20 : 10) : 0, prata = body && it.material === 'silver' ? (big ? 10 : 5) : 0;
    const total = num(it.rd ?? kaiju), proxima = num(it.proxima);
    if (total || prata || proxima) d.rdItens.push({ label: it.name, total, kaiju: Math.min(kaiju, total), prata, proxima });
    if (!it.cat) continue;
    const m = MATERIAL_DEF[it.material];
    if (m?.[it.cat]) add({ [m.grupo]: m[it.cat], origem: 'material', fonte }, `${it.name} (${it.material === 'ruby-steel' ? 'aço-rubi' : 'matéria vermelha'})`);
    if (body) {
      const has = k => !!it.enchants?.includes(k); // "ortification" é a chave do sistema 1.5.015 (falta o f)
      if (['ortification', 'fortification'].some(has) && name !== 'muralha') add({ fortificacao: it.cat === 'escudo' ? 25 : 50, origem: 'encanto', fonte }, `${it.name} (Fortificado)`);
      if (has('bib-geomantico')) add({ fortificacao: 25, origem: 'encanto', fonte }, `${it.name} (Geomântico)`);
    }
  }
  for (const e of effects) {
    const name = fold(e.name);
    const hit = EFFECT_DEF.find(([k]) => name.startsWith(k));
    if (hit) add(hit[1]({ t: tormenta }), e.name);
    const magia = e.magia || hit?.[1]({ t: tormenta }).origem === 'magia';
    for (const c of e.changes ?? []) {
      const k = /^flags\.t20-toolkit\.def\.(\w+)$/.exec(c.key ?? '')?.[1];
      if (!k) continue;
      if (k === 'ignora' || k === 'semDano') add({ [k]: String(c.value).split(/[\s,]+/).filter(Boolean) }, e.name);
      else if (k === 'camuflagem') add({ camuflagem: String(c.value) }, e.name);
      else if (k === 'falhaTudo') add({ falha: c.value, tudo: true }, e.name);
      else add({ [k]: c.value, ...(magia ? { origem: 'magia' } : {}) }, e.name);
    }
  }
  if (npc && texto) {
    add(immunitiesInText(texto), 'ficha');
    if (/\bincorpore[oa]\b/.test(fold(texto))) d.incorporeo ||= 'Incorpóreo';
  }
  if (statuses.includes('invisivel')) cover.push({ tipo: 'total', label: 'Invisível' });
  const MAN = 'Defesas da ficha';
  add({ fortificacao: manual.fortificacao, falha: manual.falha, camuflagem: manual.camuflagem, ignora: manual.ignora, semDano: manual.semDano, rdMagica: manual.rdMagica }, MAN);
  if (num(manual.falhaTudo) > 0) add({ falha: manual.falhaTudo, tudo: true }, MAN);
  for (const k of ic) if (k in SOURCE_TAGS) d.ignora[k] ??= 'imunidades da ficha';
  // "Uma criatura imune a acertos críticos também é imune a ataques furtivos" (Ataque Furtivo, JdA p. 73).
  if (d.ignora.critico) d.ignora.furtivo ??= d.ignora.critico;
  // Camuflagem não soma consigo mesma: vale a melhor.
  const best = cover.find(c => c.tipo === 'total') ?? cover.find(c => c.tipo === 'densa') ?? cover[0];
  if (best) {
    const expert = items.some(i => i.type === 'poder' && fold(i.name) === 'especialista em camuflagens');
    d.falha.push({ value: expert ? { leve: 50, densa: 50, total: 70 }[best.tipo] : CONCEALMENT[best.tipo], label: best.label, camuflagem: best.tipo === 'total' ? 'total' : 'leve', tudo: items.some(i => i.type === 'poder' && fold(i.name) === 'camuflagem do cacador') });
  }
  return d;
}

const sumOf = list => list.reduce((n, f) => n + f.value, 0);
const maxIn = list => Math.max(0, ...list.map(f => f.value));

/**
 * Fortificação total, até 100%. Acúmulo (JdA p. 226): habilidades somam entre si; de magias, só a maior; de itens, só o
 * melhor item, com duas exceções escritas: aço-rubi é "cumulativo entre si" (p. 166) e o material soma com o encanto
 * (p. 334: bônus de encantos não se acumulam, mas somam com os das melhorias).
 */
export function fortTotal(def) {
  const list = def?.fortificacao ?? [], of = o => list.filter(f => f.origem === o);
  const gear = Math.max(maxIn(of('item')), sumOf(of('material')) + maxIn(of('encanto')));
  const other = list.filter(f => !['item', 'material', 'encanto', 'magia'].includes(f.origem));
  return pct(sumOf(other) + maxIn(of('magia')) + gear);
}

/**
 * Chance de falha que vale contra este ataque: [] ou [{ label, value, outras, camuflagem }]. Tudo soma num dado só, até
 * 75% (JdA p. 226). `outras`: a parte que não vem de camuflagem.
 * `atk`: { ignoraCamuflagem, faro, reduzCamuflagem, lefeu, cego }.
 */
export function missChances(def, atk = {}, { ataque = true } = {}) {
  const list = (def?.falha ?? []).filter(f => (ataque || f.tudo) && !(atk.lefeu && /matéria vermelha/.test(f.label)));
  const other = list.filter(f => !f.camuflagem);
  const outras = sumOf(other), labels = other.map(f => f.label);
  let hidden = 0;
  let cover = list.find(f => f.camuflagem);
  if (ataque && atk.cego && cover?.camuflagem !== 'total') cover = { value: CONCEALMENT.total, camuflagem: 'total', label: 'atacante cego' };
  if (cover && !atk.ignoraCamuflagem) {
    let v = cover.value;
    if (atk.faro && cover.camuflagem === 'total') v = Math.min(v, CONCEALMENT.leve);
    hidden = pct(v - num(atk.reduzCamuflagem));
    if (hidden) labels.push(`camuflagem ${cover.camuflagem} (${cover.label})`);
  }
  const value = Math.min(MAX_MISS, outras + hidden);
  return value ? [{ label: labels.join(' + '), value, outras: Math.min(value, outras), camuflagem: hidden > 0 }] : [];
}

/**
 * Rola as chances de um alvo. `d100`: função que devolve 1 a 100 (injetada: o Foundry usa o gerador dele).
 * `forcado`: o ataque passa pela imunidade a crítico (a fortificação, que é outra coisa, ainda rola).
 * Devolve { falhas: [{ label, value, roll, ok }], falhou, fort: { value, roll, ok } | null }. `ok`: a chance aconteceu.
 */
export function rollChances({ def, atk = {}, ataque = true, extra = false, repete = false, forcado = false }, d100) {
  const falhas = [];
  for (const c of missChances(def, atk, { ataque })) {
    let roll = d100();
    // Sentidos Aguçados / Olhos do Vigia: rola de novo o dado da falha por camuflagem.
    const again = repete && c.camuflagem && roll > c.outras && roll <= c.value ? d100() : null;
    falhas.push({ ...c, roll, ...(again !== null ? { again } : {}), ok: (again ?? roll) <= c.value });
    if (falhas.at(-1).ok) break;
  }
  const falhou = falhas.some(f => f.ok);
  let fort = null;
  const value = extra && !falhou && !atk.ignoraFortificacao ? fortTotal(def) : 0;
  if (value && (!def.ignora?.critico || forcado)) { const roll = d100(); fort = { value, roll, ok: roll <= value }; }
  return { falhas, falhou, fort };
}

/** Texto das chances: "camuflagem leve 20%: 13, errou". */
export function chanceText(c) {
  if (!c) return '';
  const out = c.falhas.map(f => `${f.label} ${f.value}%: ${f.roll}${f.again !== undefined ? ` e ${f.again}` : ''}, ${f.ok ? 'errou' : 'não impediu'}`);
  if (c.fort) out.push(`fortificação ${c.fort.value}%: ${c.fort.roll}, ${c.fort.ok ? 'ignorou o dano adicional' : 'não ignorou'}`);
  return out.join(' · ');
}

/* ---------- a fonte ---------- */

const SCHOOL_TAG = Object.freeze({ enc: 'encantamento', ilu: 'ilusao', nec: 'necromancia' });
/** Etiquetas da fonte do efeito, pelo item: magia, escola, veneno e as etiquetas do próprio item. */
export function sourceTags(item) {
  const s = item?.system ?? {};
  const out = new Set();
  if (item?.type === 'magia') {
    out.add('magico');
    if (s.tipo === 'arc') out.add('arcano');
    if (s.tipo === 'div') out.add('divino');
    if (SCHOOL_TAG[s.escola]) out.add(SCHOOL_TAG[s.escola]);
  }
  for (const t of [...(Array.isArray(s.tags) ? s.tags : []), s.subtipo]) { const k = NAMES[fold(t)]; if (k) out.add(k); }
  if (item?.type === 'consumivel' && /\bveneno|\bpeconha/.test(fold(`${item.name} ${s.subtipo ?? ''}`))) out.add('veneno');
  return [...out];
}

/**
 * O alvo ignora a fonte inteira? Devolve o nome da defesa ou ''. `types`: tipos de dano da fonte; com mais de um tipo,
 * só se ignora todos (o que sobra ainda vale).
 */
export function ignoresSource(def, { tags = [], types = [] } = {}) {
  const ig = def?.ignora ?? {};
  const tag = tags.find(t => ig[t]);
  if (tag) return tagLabel(tag);
  if (types.length && types.every(t => ig[t])) return types.map(tagLabel).join(' e ');
  return '';
}

/** O alvo ignora esta condição porque ignora a fonte dela? Devolve o rótulo ou ''. */
export const ignoresCondition = (def, id) => (def?.ignora?.[CONDITION_SOURCE[id]] ? tagLabel(CONDITION_SOURCE[id]) : '');

/* ---------- a conta ---------- */

/**
 * Dano de um acerto depois das defesas. Não muda nada do que recebe.
 * @param {object} o
 * @param {object[]} o.parts          saída de readTerms (de todas as rolagens do acerto)
 * @param {number} o.mult             1, 0.5, 2 ou negativo (cura)
 * @param {object} o.resistencias     system.tracos.resistencias
 * @param {number} o.rdIgnorada       RD que o ataque ignora
 * @param {object} o.def              saída de readDefenses
 * @param {object} o.ctx              { arma, magico, tags, contra: tipo de criatura do atacante, ignoraImunidade: ['critico'], ignoraDanoImune, aberrante, incorporeo }
 * @param {object} o.chance           saída de rollChances
 * @returns {{ damage, loss, heal, tempHP, manaGain, tempMP, rd, raw, immune, vulnerable, tirado, missed, notes, byType }}
 */
export function resolveDamage({ parts = [], mult = 1, resistencias = {}, rdIgnorada = 0, def = EMPTY_DEFENSES, ctx = {}, chance = null } = {}) {
  const res = { damage: 0, loss: 0, heal: 0, tempHP: 0, manaGain: 0, tempMP: 0, rd: 0, raw: 0, immune: [], vulnerable: [], tirado: 0, missed: false, notes: [], byType: {} };
  const m = num(mult);
  const types = byType(parts);
  for (const [k, field] of Object.entries(HEAL)) {
    if (!types[k]) continue;
    res[field] += Math.floor(types[k].value * Math.abs(m || 1));
    delete types[k];
  }
  if (m < 0) {
    for (const t of Object.values(types)) res.heal += Math.max(0, t.value) * Math.abs(m);
    res.heal = Math.floor(res.heal);
    return res;
  }
  if (chance?.falhou) {
    res.missed = true;
    res.notes.push(`errou por ${chance.falhas.find(f => f.ok).label}`);
    return res;
  }
  const whole = ignoresSource(def, { tags: ctx.tags ?? [] });
  if (whole) {
    if (Object.keys(types).length) { res.immune.push(whole); res.notes.push(`ignora ${whole}`); }
    return res;
  }
  // Incorpóreo: só armas e efeitos mágicos, ou criaturas incorpóreas, o afetam (JdA p. 229).
  if (def.incorporeo && ctx.arma && !ctx.magico && !ctx.incorporeo) {
    res.immune.push('arma não mágica');
    res.notes.push('incorpóreo: arma não mágica não o afeta');
    return res;
  }
  // Dano adicional de crítico e furtivo: sai com a imunidade ou com a fortificação que passou.
  const force = new Set(ctx.ignoraImunidade ?? []);
  const fort = !!chance?.fort?.ok;
  const noCrit = fort || (!!def.ignora?.critico && !force.has('critico'));
  const noSneak = fort || (!!def.ignora?.furtivo && !force.has('critico') && !force.has('furtivo'));
  const cut = { critico: 0, furtivo: 0, materia: 0 };
  for (const t of Object.values(types)) {
    for (const [k, off] of [['critico', noCrit], ['furtivo', noSneak], ['materia', !!ctx.aberrante]]) {
      if (!off || !t[k]) continue;
      t.value -= t[k];
      cut[k] += t[k];
    }
  }
  res.tirado = cut.critico + cut.furtivo + cut.materia;
  const why = fort ? 'fortificação' : 'imune';
  if (cut.critico) res.notes.push(`${why}: −${cut.critico} do crítico`);
  if (cut.furtivo) res.notes.push(`${why}: −${cut.furtivo} do furtivo`);
  if (cut.materia) res.notes.push(`−${cut.materia} da matéria vermelha`);

  if (types.perda) {
    if (def.ignora?.perda) res.immune.push('perda');
    else res.loss = Math.floor(Math.max(0, types.perda.value) * m);
    delete types.perda;
  }

  const rdOf = k => Math.max(0, num(resistencias?.[k]?.value));
  let ignore = Math.abs(num(rdIgnorada));
  const less = v => { const cutRd = Math.min(v, ignore); ignore -= cutRd; return v - cutRd; };
  const gear = def.rdItens ?? [], prata = ['esp', 'mor'].includes(ctx.contra);
  let general = Math.max(0, rdOf('dano') - (ctx.magico ? num(def.rdMagica) : 0) + gearRD(gear, { magico: !!ctx.magico, prata }));
  if (ctx.magico && (num(def.rdMagica) || gear.some(r => r.kaiju))) res.notes.push('ataque mágico: ignora a RD /mágico');
  if (prata) for (const r of gear.filter(x => x.prata)) res.notes.push(`RD ${r.prata} (${r.label}, prata)`);
  for (const r of gear.filter(x => x.proxima)) res.notes.push(`RD ${r.proxima} contra este dano (${r.label})`);
  general = less(general);
  const except = Object.entries(resistencias ?? {}).filter(([, v]) => num(v?.excecao) > 0);
  const exKeys = new Set(except.map(([k]) => k));
  const exValue = except.length ? less(Math.max(...except.map(([, v]) => num(v.excecao)))) : 0;

  const pieces = [];
  for (const [type, t] of Object.entries(types)) {
    const r = resistencias?.[type] ?? {};
    let v = Math.max(0, t.value);
    res.raw += Math.floor(v * m);
    if (ctx.magico && def.cura?.[type]) {
      const back = Math.floor(Math.floor(v * m) / 2);
      res.heal += back; res.byType[type] = 0; res.immune.push(type);
      if (back) res.notes.push(`${def.cura[type]}: recupera ${back} PV`);
      continue;
    }
    if (!ctx.ignoraDanoImune && (def.ignora?.[type] || def.semDano?.[type] || r.imunidade)) { if (v) res.immune.push(type); res.byType[type] = 0; continue; }
    // O resultado do teste de resistência entra primeiro; multiplicadores se juntam num só: ×2 e ×1,5 dão ×2,5 (JdA p. 226).
    if (r.vulnerabilidade) { v = m < 1 ? Math.floor(Math.floor(v * m) * 1.5) : Math.floor(v * (m + 0.5)); res.vulnerable.push(type); }
    else v = Math.floor((v + (r.danoPorDado ? t.dice : 0)) * m);
    if (type !== 'dano') {
      const rd = Math.min(v, less(rdOf(type)));
      v -= rd; res.rd += rd;
    }
    pieces.push([type, v]);
  }
  // RD geral e "RD X/tipo" contam uma vez por acerto, não uma por tipo nem uma por rolagem.
  const take = (amount, ok) => {
    let left = amount;
    for (const p of pieces) {
      if (!left) break;
      if (!ok(p[0])) continue;
      const n = Math.min(p[1], left);
      p[1] -= n; left -= n; res.rd += n;
    }
  };
  take(exValue, k => !exKeys.has(k));
  take(general, () => true);
  for (const [k, v] of pieces) { res.byType[k] = v; res.damage += v; }
  return res;
}
