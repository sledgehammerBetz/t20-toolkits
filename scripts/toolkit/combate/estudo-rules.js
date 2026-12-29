/**
 * Ameaça estudada (Figma, Diálogos): o que o grupo já lembrou de uma criatura. Funções puras.
 * Identificar criatura: CD 15 + ND; quem passa lembra uma característica, mais uma a cada 5 pontos acima da CD.
 */
export const STUDY_TYPES = Object.freeze([
  ['corte', 'Corte'], ['impacto', 'Impacto'], ['perfuracao', 'Perfuração'], ['acido', 'Ácido'], ['eletricidade', 'Elétrico'],
  ['fogo', 'Fogo'], ['frio', 'Frio'], ['luz', 'Luz'], ['trevas', 'Trevas']
]);
const LABEL = { ...Object.fromEntries(STUDY_TYPES), eletricidade: 'eletricidade', essencia: 'essência', psiquico: 'psíquico' };

/** ND escrito na ficha ("1/4", "3", "S+") em número. */
export function ndNumber(nd) {
  const s = String(nd ?? '').trim(), f = /^(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (f) return Number(f[1]) / Number(f[2]);
  if (/^s\+?$/i.test(s)) return 20;
  return Math.max(0, Number(s.replace(',', '.')) || 0);
}
/** ND abaixo de 1 não aumenta a CD. */
export const studyDC = nd => 15 + Math.floor(ndNumber(nd));
export const recalled = (total, dc) => (total < dc ? 0 : 1 + Math.floor((total - dc) / 5));
/** Total que lembraria uma característica a mais. */
export const nextRecall = (total, dc) => (total < dc ? dc : dc + 5 * recalled(total, dc));

const list = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`);
const names = keys => list(keys.map(k => (LABEL[k] ?? k).toLowerCase()));

/**
 * O que dá para descobrir: [{ id, title, text, hint, types }]. `types`: { corte: 'RD 5' }, para o quadro.
 * `resist`: { tipo: { value, imunidade, vulnerabilidade } }; `conditions`: nomes; `items`: [{ id, name, type }].
 */
export function traitsOf({ resist = {}, conditions = [], items = [] } = {}) {
  const out = [], byRd = new Map(), immune = [], weak = [];
  for (const [k, r] of Object.entries(resist)) {
    if (!r || typeof r !== 'object') continue;
    const v = Number(r.value) || 0;
    if (r.imunidade) immune.push(k);
    else if (v > 0) byRd.set(v, [...(byRd.get(v) ?? []), k]);
    if (r.vulnerabilidade) weak.push(k);
  }
  const mark = (keys, word) => Object.fromEntries(keys.map(k => [k, word]));
  const fills = n => (n === 1 ? 'Preenche uma resistência no quadro' : `Preenche ${n} resistências no quadro`);
  for (const [v, keys] of [...byRd].sort((a, b) => b[0] - a[0])) {
    if (keys.includes('dano')) out.push({ id: `rd:dano:${v}`, title: `Reduz ${v} de todo dano`, text: `Redução de dano ${v}.`, hint: 'Redução de dano geral', types: { dano: `RD ${v}` } });
    const only = keys.filter(k => k !== 'dano');
    if (only.length) out.push({ id: `rd:${only.join('+')}:${v}`, title: `Resiste a ${names(only)}`, text: `Reduz ${v} do dano.`, hint: fills(only.length), types: mark(only, `RD ${v}`) });
  }
  if (immune.length) out.push({ id: `im:${immune.join('+')}`, title: `Imune a ${names(immune)}`, text: immune.length > 1 ? 'Esses tipos não causam dano.' : 'Esse tipo não causa dano.', hint: fills(immune.length), types: mark(immune, 'imune') });
  if (weak.length) out.push({ id: `vu:${weak.join('+')}`, title: `Fraqueza: ${names(weak)}`, text: 'Sofre 50% a mais de dano.', hint: 'Fraqueza', types: mark(weak, 'fraca') });
  if (conditions.length) out.push({ id: `ic:${conditions.join('+')}`, title: `Imune a ${list(conditions).toLowerCase()}`, text: 'Essas condições não têm efeito.', hint: 'Condições', types: {} });
  const kinds = { arma: 'Ataque', magia: 'Magia', poder: 'Habilidade' };
  for (const i of items) if (kinds[i.type]) out.push({ id: `it:${i.id}`, title: i.name, text: `${kinds[i.type]} da criatura.`, hint: kinds[i.type], types: {} });
  return out;
}

/** Forma guardada: { known: [{ id, title, text, types, by, when }], last: { who, skill, total, dc, count } | null }. */
export function normalizeStudy(raw) {
  const known = Array.isArray(raw?.known) ? raw.known.filter(k => k?.id && k.title) : [];
  return { known, last: raw?.last?.who ? raw.last : null };
}
/** Quadro de resistências com o que o grupo sabe. Redução geral vale para todo tipo ainda sem resposta. */
export function boardOf(known = []) {
  const all = Object.assign({}, ...known.map(k => k.types ?? {}));
  return STUDY_TYPES.map(([key, label]) => ({ key, label, value: all[key] ?? all.dano ?? '' }));
}
export function lastLine(last) {
  if (!last) return '';
  const got = last.count ? `lembrou ${last.count === 1 ? '1 característica' : `${last.count} características`}` : 'não lembrou nada';
  return `${last.who} tirou ${last.total} em ${last.skill} contra CD ${last.dc} e ${got}. Com ${nextRecall(last.total, last.dc)}, lembraria ${recalled(last.total, last.dc) + 1}.`;
}
