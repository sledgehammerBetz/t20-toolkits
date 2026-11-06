/**
 * Loja: categorias, preços, barganha e acerto do balcão. Funções puras (tudo em TC, inteiros).
 *
 * Regras:
 * - Barganha (Diplomacia, diário "Perícias" do sistema 1.5.015 / JdA): teste de Diplomacia oposto pela Vontade do
 *   negociante. Passou: o preço muda 10% a seu favor; passou por 10 ou mais: 20%. Falhou por 5 ou mais: o negociante
 *   fica ofendido e não trata com você por pelo menos uma semana. Alguns comerciantes não podem baixar preços.
 * - Negociação (origem Mercador, JdA p. 93) e Comerciante (Inventor, JdA p. 69): vende itens 10% mais caro, não
 *   cumulativo com barganha.
 * - Contatos no Submundo (Ladino, JdA p. 73): itens mundanos, poções e pergaminhos com 20% de desconto, não cumulativo
 *   com barganha e outros descontos.
 * - Venda: o mestre define a fração do preço que a loja paga (padrão metade).
 * - Magias como pergaminho ou poção (JdA cap. 8): preço T$ 30 × PM² (o custo da magia; na poção, mais os
 *   aprimoramentos escolhidos). Poção só de magia com alvo ou área (Granada se tiver área, Óleo se o alvo for objeto).
 * - Itens superiores e encantados (JdA p. 164–167 e 334): preço do item + T$ 300 / 3.000 / 9.000 / 18.000 pelas
 *   melhorias, mais o material especial, mais T$ 18.000 / 36.000 / 72.000 pelos encantos. Aprimorar um item que o
 *   personagem já tem custa a diferença entre o preço novo e o antigo.
 * Quando dois ajustes não se acumulam, vale o melhor para o personagem.
 */
import { toTC } from '../core/wallet.js';
import { magicRecipe, augmentTag } from '../fabricacao/fabricacao-rules.js';
import { CATEGORIES as FORGE_CATS, forgeCategory, forgeQuote, forgeProblems, upgradesFor, MATERIALS } from '../fabricacao/forja-rules.js';

export const CATEGORIES = Object.freeze([
  Object.freeze({ id: 'armas', label: 'Armas', icon: 'fa-khanda' }),
  Object.freeze({ id: 'protecao', label: 'Armaduras e escudos', icon: 'fa-shield-halved' }),
  Object.freeze({ id: 'aventura', label: 'Equipamento', icon: 'fa-toolbox' }),
  Object.freeze({ id: 'vestuario', label: 'Vestuário', icon: 'fa-shirt' }),
  Object.freeze({ id: 'esoterico', label: 'Esotéricos', icon: 'fa-wand-magic' }),
  Object.freeze({ id: 'alimentacao', label: 'Alimentação', icon: 'fa-utensils' }),
  Object.freeze({ id: 'alquimia', label: 'Alquímicos', icon: 'fa-flask' }),
  Object.freeze({ id: 'municao', label: 'Munição', icon: 'fa-bullseye' }),
  Object.freeze({ id: 'pocoes', label: 'Poções e pergaminhos', icon: 'fa-flask-vial' }),
  Object.freeze({ id: 'magicos', label: 'Itens mágicos', icon: 'fa-hat-wizard' }),
  Object.freeze({ id: 'diversos', label: 'Materiais e diversos', icon: 'fa-box-open' })
]);
export const CATEGORY = Object.freeze(Object.fromEntries(CATEGORIES.map(c => [c.id, c])));

/** Tipos de item físico do sistema (têm `system.preco` e `system.qtd`). */
export const PHYSICAL_TYPES = Object.freeze(['arma', 'equipamento', 'consumivel', 'tesouro']);

/** Configuração padrão da loja (o mestre muda na aba Mestre). */
export const DEFAULT_SHOP = Object.freeze({
  name: 'Loja',
  mode: 'catalogo',        // 'catalogo' = tudo dos compêndios; 'vitrine' = só o que o mestre escolheu
  stock: Object.freeze([]),
  price: 100,              // % do preço do livro
  sell: 50,                // % do preço que a loja paga
  barganha: true,          // o negociante aceita barganhar
  will: 2,                 // bônus de Vontade do negociante
  magic: false,            // vende itens mágicos permanentes
  potions: true,           // vende poções e pergaminhos
  spells: true,            // faz pergaminhos e poções de qualquer magia (aba Magias)
  spellCircle: 5,          // círculo máximo dessas magias
  superior: true           // vende e aprimora itens superiores (encantos só se também vender itens mágicos)
});

const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clampPct = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);

/**
 * Vitrine: [{ uuid, name, img, price, type, tipo, pack, data }]. `data` só existe para itens do mundo (a cópia do item,
 * porque o jogador pode não ter permissão de ver o original); itens de compêndio são lidos do compêndio na compra.
 */
export function normalizeStock(stock) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(stock) ? stock : []) {
    const e = typeof raw === 'string' ? { uuid: raw } : raw;
    if (!e?.uuid || typeof e.uuid !== 'string' || seen.has(e.uuid)) continue;
    seen.add(e.uuid);
    out.push({
      uuid: e.uuid, name: String(e.name ?? ''), img: String(e.img ?? ''), price: Math.max(0, n(e.price)),
      type: String(e.type ?? ''), tipo: String(e.tipo ?? ''), pack: String(e.pack ?? ''), data: e.data && typeof e.data === 'object' ? e.data : null
    });
  }
  return out;
}

/** Junta a configuração salva com o padrão e corrige valores fora da faixa. */
export function normalizeShop(raw = {}) {
  const s = { ...DEFAULT_SHOP, ...(raw && typeof raw === 'object' ? raw : {}) };
  return {
    name: String(s.name || DEFAULT_SHOP.name).slice(0, 80),
    mode: s.mode === 'vitrine' ? 'vitrine' : 'catalogo',
    stock: normalizeStock(s.stock),
    price: clampPct(s.price, 0, 1000, DEFAULT_SHOP.price),
    sell: clampPct(s.sell, 0, 100, DEFAULT_SHOP.sell),
    barganha: s.barganha !== false,
    will: clampPct(s.will, -10, 40, DEFAULT_SHOP.will),
    magic: !!s.magic,
    potions: s.potions !== false,
    spells: s.spells !== false,
    spellCircle: clampPct(s.spellCircle, 1, 5, DEFAULT_SHOP.spellCircle),
    superior: s.superior !== false
  };
}

/** Compêndio de itens mágicos (sistema: equipamentos-magicos) ou de poções (sistema: pocoes), pelo nome. */
export function packKind(collection = '', label = '') {
  const t = `${collection} ${label}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/poc(ao|oes)|potion/.test(t)) return 'pocoes';
  if (/magic/.test(t)) return 'magicos';
  return '';
}

/**
 * Categoria de um item (entrada de índice ou item da ficha): { category, magic, mundane }.
 * `pack`: tipo do compêndio de `packKind`. `mundane` = vale o desconto de Contatos no Submundo
 * (itens mundanos, poções e pergaminhos).
 */
export function classifyItem(entry, pack = '') {
  const type = entry?.type;
  const tipo = String(entry?.system?.tipo ?? '');
  let category;
  if (pack === 'magicos') category = 'magicos';
  else if (pack === 'pocoes' || (type === 'consumivel' && ['potion', 'scroll'].includes(tipo))) category = 'pocoes';
  else if (type === 'arma') category = 'armas';
  else if (type === 'equipamento') category = ['leve', 'pesada', 'escudo'].includes(tipo) ? 'protecao' : tipo === 'traje' ? 'vestuario' : tipo === 'esoterico' ? 'esoterico' : 'aventura';
  else if (type === 'consumivel') category = tipo === 'food' ? 'alimentacao' : tipo === 'alchemy' ? 'alquimia' : tipo === 'ammo' ? 'municao' : 'diversos';
  else category = 'aventura';
  return { category, magic: category === 'magicos', mundane: category !== 'magicos' };
}

/** A loja vende esta categoria? */
export function shopSells(shop, category) {
  if (category === 'magicos') return !!shop.magic;
  if (category === 'pocoes') return shop.potions !== false;
  return true;
}

/** Preço de uma unidade na loja, em TC (preço do livro × % da loja; arredonda a favor da loja). */
export const buyUnitTC = (price, shop = DEFAULT_SHOP) => Math.ceil(toTC(n(price)) * clampPct(shop.price, 0, 1000, 100) / 100);

/** Quanto a loja paga por uma unidade, em TC (fração da loja; arredonda a favor da loja). */
export const sellUnitTC = (price, shop = DEFAULT_SHOP) => Math.floor(toTC(n(price)) * clampPct(shop.sell, 0, 100, 50) / 100);

/**
 * Resultado da barganha (teste oposto). Empate: vence quem tem o maior bônus; persistindo, nada muda.
 * Devolve { pct: 0|10|20, offended, margin, won }.
 */
export function barganhaResult({ total, bonus = 0, willTotal, willBonus = 0 }) {
  const margin = n(total) - n(willTotal);
  const won = margin > 0 || (margin === 0 && n(bonus) > n(willBonus));
  const pct = won ? (margin >= 10 ? 20 : 10) : 0;
  return { pct, offended: margin <= -5, margin, won };
}

/** Ajustes do personagem: { sellBonus: 10 se Negociação/Comerciante, contacts: 20 se Contatos no Submundo ativo }. */
export function traderPerks(powerNames = [], { contactsActive = false } = {}) {
  const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const names = powerNames.map(fold);
  const sellers = ['negociacao', 'comerciante'].filter(k => names.includes(k));
  const contacts = names.includes('contatos no submundo');
  return {
    sellBonus: sellers.length ? 10 : 0,
    sellSource: sellers.length ? (sellers[0] === 'negociacao' ? 'Negociação' : 'Comerciante') : '',
    contacts: contacts && contactsActive ? 20 : 0,
    hasContacts: contacts
  };
}

/**
 * Acerto do balcão.
 * `lines`: [{ side: 'buy'|'sell', unitTC, qty, mundane }] (unitTC já com o % da loja).
 * `barganha`: % ganho na barganha (0, 10 ou 20); `perks`: de `traderPerks`.
 * Compra: desconto = o maior entre barganha e Contatos (este só em itens mundanos). Venda: acréscimo = o maior entre
 * barganha e Negociação/Comerciante.
 * Devolve { lines: [{ ...line, base, total, pct, why }], buy, sell, net } (net > 0 = o personagem paga).
 */
export function settle(lines = [], { barganha = 0, perks = {} } = {}) {
  const out = lines.map(l => {
    const qty = Math.max(0, Math.floor(n(l.qty)));
    const base = Math.max(0, Math.floor(n(l.unitTC))) * qty;
    if (l.side === 'sell') {
      const opts = [[barganha, 'barganha'], [n(perks.sellBonus), perks.sellSource || 'Negociação']].filter(([p]) => p > 0).sort((a, b) => b[0] - a[0]);
      const [pct, why] = opts[0] ?? [0, ''];
      return { ...l, qty, base, pct, why, total: Math.floor(base * (100 + pct) / 100) };
    }
    const opts = [[barganha, 'barganha'], [l.mundane !== false ? n(perks.contacts) : 0, 'Contatos no Submundo']].filter(([p]) => p > 0).sort((a, b) => b[0] - a[0]);
    const [pct, why] = opts[0] ?? [0, ''];
    return { ...l, qty, base, pct, why, total: Math.ceil(base * (100 - pct) / 100) };
  });
  const buy = out.filter(l => l.side !== 'sell').reduce((s, l) => s + l.total, 0);
  const sell = out.filter(l => l.side === 'sell').reduce((s, l) => s + l.total, 0);
  return { lines: out, buy, sell, net: buy - sell };
}

/** Diferença de moedas entre antes e depois, para o chat: { paid: {tc,tp,to}, got: {tc,tp,to} }. */
export function coinDelta(before = {}, after = {}) {
  const paid = {}, got = {};
  for (const k of ['to', 'tp', 'tc']) {
    const d = n(after[k]) - n(before[k]);
    paid[k] = d < 0 ? -d : 0;
    got[k] = d > 0 ? d : 0;
  }
  return { paid, got };
}

/** Munição é vendida em pacotes (Flechas e Virotes: 20 por T$ 1). */
export const AMMO_PACK = 20;

/** Unidades vendáveis e preço de cada uma de um item da ficha: { units, price } (munição em pacotes). */
export function sellUnits(item, category) {
  const qtd = Math.max(0, Math.floor(n(item?.system?.qtd)));
  const price = Math.max(0, n(item?.system?.preco));
  if (category === 'municao') return { units: Math.floor(qtd / AMMO_PACK), price, pack: AMMO_PACK };
  return { units: qtd, price, pack: 1 };
}

/* ---------- magias como pergaminho ou poção ---------- */

/** A loja tem a aba Magias? */
export const sellsSpells = shop => !!shop?.spells && shop?.potions !== false;

/** Chave do balcão de uma magia: tipo, aprimoramentos e UUID. */
export const spellKey = (uuid, kind, tag = '') => `magia|${kind}|${tag}|${uuid}`;

/** Registro do catálogo de magias → o formato que a Fabricação lê ({ id, uuid, name, img, system, effects }). */
export function catalogSpell(s) {
  return {
    id: s?.id ?? null, uuid: s?.uuid ?? '', name: s?.name ?? '', img: s?.img ?? '',
    system: { circulo: s?.circle ?? 1, ativacao: { custo: s?.cost ?? 0 }, alvo: s?.target ?? '', area: s?.area ?? '' },
    effects: s?._eng6RawEffects ?? []
  };
}

/**
 * Oferta de uma magia como pergaminho ('pergaminho') ou poção ('pocao'), com os aprimoramentos `chosen` ({ id: vezes },
 * só na poção). Devolve uma entrada de vitrine ({ uuid: chave do balcão, name, price, category, mundane, spell, ... })
 * ou null se a magia não vira esse item.
 */
export function spellOffer(spell, kind, chosen = {}) {
  const r = magicRecipe(spell, kind, { chosen: kind === 'pocao' ? chosen : {} });
  if (!r || (kind === 'pocao' && !r.potionOk)) return null;
  const tag = augmentTag(r.chosen);
  const picked = Object.fromEntries(r.chosen.map(a => [a.id, a.times]));
  return {
    uuid: spellKey(spell.uuid, kind, tag), name: `${r.name}${kind === 'pocao' && r.chosen.length ? ` (${r.pm} PM)` : ''}`, key: '',
    img: spell.img ?? '', price: r.price, qty: 1, type: 'consumivel', tipo: kind === 'pocao' ? 'potion' : 'scroll', pack: '',
    category: 'pocoes', mundane: true, book: '', packLabel: '', core: false,
    pm: r.pm, circle: r.circle, kindLabel: r.kindLabel, augments: r.augments, chosen: r.chosen,
    spell: { uuid: spell.uuid, kind, chosen: picked }
  };
}

/* ---------- itens superiores e encantados ---------- */

/** Escolhas normalizadas: { upgrades: [...], material, enchants: [...] }. */
export const normalizePick = p => ({
  upgrades: [...new Set((p?.upgrades ?? []).filter(Boolean))], material: p?.material || '', enchants: [...new Set((p?.enchants ?? []).filter(Boolean))]
});

const pickTag = p => `${p.upgrades.join('+')}~${p.material}~${p.enchants.join('+')}`;
export const forgeKey = (uuid, pick) => `forja|${pickTag(normalizePick(pick))}|${uuid}`;
export const upgradeKey = (itemId, pick) => `aprimorar|${pickTag(normalizePick(pick))}|${itemId}`;
export const hasPick = p => !!(p?.upgrades?.length || p?.enchants?.length);

/** Categoria da forja de uma entrada da vitrine (null para itens mágicos específicos e o que não se forja). */
export function shopForgeCat(entry) {
  if (!entry || entry.category === 'magicos') return null;
  return forgeCategory({ type: entry.type, system: { tipo: entry.tipo, proficiencia: entry.proficiencia } });
}

/** A loja aceita estas escolhas? Lista de problemas (vazia = ok). `label`: nome do encanto. */
export function shopForgeProblems(shop, cat, pick, { label = k => k } = {}) {
  const p = normalizePick(pick);
  const out = forgeProblems(cat, p, { label });
  if (p.enchants.length && !shop?.magic) out.push('Esta loja não vende itens mágicos: sem encantos.');
  if (p.enchants.length && !FORGE_CATS[cat]?.enchant) out.push('Só armas, armaduras e escudos recebem encantos.');
  return [...new Set(out)];
}

/** Rótulo curto das escolhas, com os nomes das melhorias e do material (encantos por `label`). */
export function pickLabel(cat, pick, { label = k => k } = {}) {
  const p = normalizePick(pick);
  const ups = new Map(upgradesFor(cat).map(u => [u.key, u.label]));
  return [...p.upgrades.filter(k => k !== 'specialmaterial').map(k => ups.get(k) ?? k), p.material ? MATERIALS[p.material]?.label ?? p.material : '', ...p.enchants.map(label)]
    .filter(Boolean).join(', ');
}

/**
 * Oferta de um item da vitrine com melhorias, material e encantos: entrada de vitrine com `forge`, ou null.
 * Preço = preço do item + melhorias + material + encantos (forgeQuote).
 */
export function forgeOffer(entry, pick, { label = k => k } = {}) {
  const cat = shopForgeCat(entry);
  const p = normalizePick(pick);
  if (!cat || !hasPick(p)) return null;
  const q = forgeQuote({ basePrice: entry.price, cat, after: p });
  return {
    ...entry, uuid: forgeKey(entry.uuid, p), name: `${entry.name} (${pickLabel(cat, p, { label })})`, price: q.price,
    category: p.enchants.length ? 'magicos' : entry.category, mundane: !p.enchants.length,
    forge: { uuid: entry.uuid, cat, pick: p, basePrice: entry.price, price: q.price }
  };
}

/**
 * Aprimorar um item da ficha: { cat, before, after, basePrice, price, oldPrice, diff } ou null.
 * `after` são as escolhas novas somadas ao que o item já tem (a loja não tira melhorias).
 */
export function upgradeQuote({ cat, before, add, basePrice }) {
  const b = normalizePick(before);
  const a = normalizePick({ upgrades: [...b.upgrades, ...(add?.upgrades ?? [])], material: b.material || add?.material || '', enchants: [...b.enchants, ...(add?.enchants ?? [])] });
  if (a.upgrades.length === b.upgrades.length && a.enchants.length === b.enchants.length && a.material === b.material) return null;
  const q = forgeQuote({ basePrice, cat, before: b, after: a });
  return { cat, before: b, after: a, basePrice, price: q.price, oldPrice: q.oldPrice, diff: Math.max(0, q.price - q.oldPrice) };
}

/** Uma semana em segundos (negociante ofendido). */
export const OFFENDED_SECONDS = 7 * 86400;
