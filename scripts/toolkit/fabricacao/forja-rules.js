/**
 * Forja: itens superiores (melhorias) e itens encantados (encantos). Funções puras.
 *
 * Itens superiores (JdA p. 164–167):
 * - de uma a quatro melhorias; preço +T$ 300 / 3.000 / 9.000 / 18.000 e CD +5 / +10 / +15 / +20 (Tabela 3-7);
 * - só armas, armaduras e escudos, ferramentas, vestuário e esotéricos; cada melhoria uma vez por item (Tabela 3-8);
 * - material especial é uma melhoria, mais o preço do material (Tabela 3-9);
 * - fabricar segue a regra de Ofício (matéria-prima um terço do preço); só com Fabricar Item Superior (Inventor, p. 68);
 * - adicionar melhorias a um item: paga um terço da diferença de preço, testa contra a CD do novo total
 *   e, se falhar por 5 ou mais, estraga o item.
 * Ofício (JdA p. 121): CD 15 para itens simples (armas simples, munições, armaduras leves, escudos) e 20 para complexos
 * (armas marciais, exóticas ou de fogo, armaduras pesadas, ferramentas, vestuários, esotéricos); uma semana para não
 * consumíveis comuns e um mês para superiores e/ou mágicos. Armeiro: armas, armaduras e escudos; artesão: ferramentas e
 * esotéricos; alfaiate: vestuário.
 * Itens encantados (JdA p. 334): como superiores, mas com encantos: menor 1, médio 2, maior 3; preço +T$ 18.000 /
 * 36.000 / 72.000 e CD +10 / +15 / +20 (Tabela 8-7); sacrifica 1 / 2 / 3 PM para sempre (recupera se destruir o item).
 * Um item pode ser superior e encantado (soma preço e CD). Itens específicos não recebem encantos.
 * Heróis de Arton p. 260 e 262: esotéricos e acessórios (itens gerais: aqui, ferramentas e vestuário) também são
 * encantados, com encantos próprios e as mesmas regras de preço, CD e PM. O sistema não tem lista nem efeito para
 * esses encantos: eles vêm dos itens "(encanto)" da Biblioteca de Arton (compendio-rules.js) e ficam gravados nos
 * mesmos campos `system.upgrades.encanto1–3`, que o modelo de dados do sistema tem para todo equipamento (a aba de
 * melhorias do sistema só não os mostra nesses tipos).
 */
import { toTC } from '../core/wallet.js';
import { missingRequirement } from '../melhorias/compendio-rules.js';
import { fasterTime } from './tempo-rules.js';

export const UPGRADE_PRICE = Object.freeze([0, 300, 3000, 9000, 18000]);
export const UPGRADE_DC = Object.freeze([0, 5, 10, 15, 20]);
export const ENCHANT_PRICE = Object.freeze([0, 18000, 36000, 72000]);
export const ENCHANT_DC = Object.freeze([0, 10, 15, 20]);
export const ENCHANT_PM = Object.freeze([0, 1, 2, 3]);
export const ENCHANT_TIER = Object.freeze(['', 'menor', 'médio', 'maior']);
export const MAX_UPGRADES = 4;
export const MAX_ENCHANTS = 3;
export const TIME_COMMON = '1 semana';
export const TIME_SUPERIOR = '1 mês';
/** Falhar por 5 ou mais ao adicionar melhorias (ou encantos) estraga o item. */
export const RUIN_MARGIN = 5;

/** Categorias da forja (campo do sistema: arma; consumivel ammo; equipamento leve/pesada/escudo/esoterico/ferramenta/traje). */
export const CATEGORIES = Object.freeze({
  arma: Object.freeze({ id: 'arma', label: 'Arma', skill: 'arme', enchant: 'weapon' }),
  municao: Object.freeze({ id: 'municao', label: 'Munição', skill: 'arme', enchant: 'weapon' }),
  leve: Object.freeze({ id: 'leve', label: 'Armadura leve', skill: 'arme', enchant: 'armor' }),
  pesada: Object.freeze({ id: 'pesada', label: 'Armadura pesada', skill: 'arme', enchant: 'armor' }),
  escudo: Object.freeze({ id: 'escudo', label: 'Escudo', skill: 'arme', enchant: 'shield' }),
  esoterico: Object.freeze({ id: 'esoterico', label: 'Esotérico', skill: 'arte', enchant: 'esoteric' }),
  ferramenta: Object.freeze({ id: 'ferramenta', label: 'Ferramenta', skill: 'arte', enchant: 'accessory' }),
  traje: Object.freeze({ id: 'traje', label: 'Vestuário', skill: 'alfa', enchant: 'accessory' })
});

export const FORGE_SKILLS = Object.freeze({
  arme: 'Ofício (armeiro)', arte: 'Ofício (artesão)', alfa: 'Ofício (alfaiate)', mist: 'Misticismo', reli: 'Religião'
});

/** Categoria de um item (documento, dados ou entrada de índice), ou null se não pode ser forjado. */
export function forgeCategory(item) {
  const s = item?.system ?? {};
  if (item?.type === 'arma') return ['natural', 'improvisada'].includes(s.proficiencia) ? null : 'arma';
  if (item?.type === 'consumivel') return s.tipo === 'ammo' ? 'municao' : null;
  if (item?.type === 'equipamento') return CATEGORIES[s.tipo] && s.tipo !== 'arma' && s.tipo !== 'municao' ? s.tipo : null;
  return null;
}

/** CD base de Ofício (JdA p. 121). */
export function baseDC(item) {
  const cat = forgeCategory(item);
  if (cat === 'arma') return (item?.system?.proficiencia ?? 'simples') === 'simples' ? 15 : 20;
  if (['municao', 'leve', 'escudo'].includes(cat)) return 15;
  return 20;
}

/* ---------- melhorias (Tabela 3-8) ---------- */

const U = (key, label, extra = {}) => Object.freeze({ key, label, ...extra });
const GENERAL = [U('golden', 'Banhado a ouro'), U('gems', 'Cravejado de gemas'), U('discreet', 'Discreto'), U('macabre', 'Macabro')];
const WEAPON = [
  U('accurate', 'Certeira'), U('pungent', 'Pungente', { requires: 'accurate' }), U('cruel', 'Cruel'), U('atrocious', 'Atroz', { requires: 'cruel' }),
  U('balanced', 'Equilibrada'), U('harmonized', 'Harmonizada', { requiresAny: true }), U('injection', 'Injeção alquímica'),
  U('massive', 'Maciça', { excludes: 'precise' }), U('specialmaterial', 'Material especial'),
  U('scope', 'Mira telescópica', { note: 'Só armas de disparo (exceto fundas).' }), U('precise', 'Precisa', { excludes: 'massive' })
];
const ARMOR = [
  U('adjusted', 'Ajustada'), U('undermeasure', 'Sob medida', { requires: 'adjusted' }),
  U('delicate', 'Delicada', { only: ['pesada'], excludes: 'reinforced' }), U('thorny', 'Espinhosa'), U('specialmaterial', 'Material especial'),
  U('polished', 'Polida'), U('reinforced', 'Reforçada', { excludes: 'delicate' }), U('sealed', 'Selada', { only: ['pesada'] })
];
const SHIELD = [
  U('adjusted', 'Ajustada'), U('undermeasure', 'Sob medida', { requires: 'adjusted' }), U('thorny', 'Espinhoso'),
  U('specialmaterial', 'Material especial'), U('polished', 'Polida'), U('reinforced', 'Reforçada')
];
const ESOTERIC = [
  U('channeler', 'Canalizador'), U('energetic', 'Energético'), U('harmonized', 'Harmonizado'), U('specialmaterial', 'Material especial'),
  U('powerful', 'Poderoso'), U('vigilant', 'Vigilante')
];
const TOOL = [U('enhanced', 'Aprimorado', { note: 'Só em ferramenta ou vestuário que modifique uma perícia.' }),
  U('specialmaterial', 'Material especial', { only: ['traje'], note: 'Tixonessica (Revista Tormenta20 #16).' })];
// Melhorias de suplemento que o sistema 1.5.015 já tem na aba de melhorias (chaves do sistema).
WEAPON.push(U('penetrating', 'Penetrante', { note: 'Ameaças de Arton p. 399.' }));
ESOTERIC.push(U('enhancer', 'Potencializador', { note: 'O limite de PM que você pode gastar em magias aumenta em +1 (Heróis de Arton p. 240).' }));
TOOL.push(U('multifunctional', 'Multifuncional', { note: 'Ameaças de Arton p. 399.' }));

export const UPGRADES = Object.freeze({
  arma: Object.freeze([...WEAPON, ...GENERAL]),
  municao: Object.freeze([...WEAPON, ...GENERAL]),
  leve: Object.freeze([...ARMOR, ...GENERAL]),
  pesada: Object.freeze([...ARMOR, ...GENERAL]),
  escudo: Object.freeze([...SHIELD, ...GENERAL]),
  esoterico: Object.freeze([...ESOTERIC, ...GENERAL]),
  ferramenta: Object.freeze([...TOOL, ...GENERAL]),
  traje: Object.freeze([...TOOL, ...GENERAL])
});

/** Melhorias do mestre (Homebrew), no formato { key, label, cats, note }. Trocadas por setHomebrewUpgrades. */
let HOMEBREW_UPGRADES = [];
export function setHomebrewUpgrades(list = []) {
  HOMEBREW_UPGRADES = (Array.isArray(list) ? list : []).map(u => Object.freeze({ ...u, homebrew: true }));
}

/** Melhorias dos compêndios (Biblioteca de Arton), no formato { key, label, cats, note, req }. Trocadas por setCompendiumUpgrades. */
let COMPENDIUM_UPGRADES = [];
export function setCompendiumUpgrades(list = []) {
  COMPENDIUM_UPGRADES = (Array.isArray(list) ? list : []).map(u => Object.freeze({ ...u, compendium: true }));
}
/**
 * Encantos para esotéricos e acessórios (Heróis de Arton p. 260 e 262), lidos dos compêndios: [{ key, label, cats, note }].
 * Trocados por setCompendiumEnchants. Sem eles a Forja não tem o que oferecer nesses tipos.
 */
let COMPENDIUM_ENCHANTS = [];
export function setCompendiumEnchants(list = []) {
  COMPENDIUM_ENCHANTS = (Array.isArray(list) ? list : []).map(e => Object.freeze({ ...e, compendium: true }));
}
/**
 * Encantos para acessórios que só servem num tipo de item geral (Heróis de Arton p. 262: "o vestuário…", "a ferramenta…").
 * Compacto, Ligeiro e Prontidão servem nos dois. Chaves como as dos compêndios (augmentKey).
 */
export const ACCESSORY_ENCHANT_ONLY = Object.freeze({
  'bib-aconchegante': ['traje'], 'bib-autoritario': ['traje'], 'bib-imaculado': ['traje'], 'bib-insinuante': ['traje'],
  'bib-ajudante': ['ferramenta']
});
/** Encantos dos compêndios que a categoria aceita (esotérico, ferramenta, vestuário). */
export const compendiumEnchantsFor = cat => COMPENDIUM_ENCHANTS
  .filter(e => e.cats?.includes(cat) && (!ACCESSORY_ENCHANT_ONLY[e.key] || ACCESSORY_ENCHANT_ONLY[e.key].includes(cat)));

/** Pré-requisitos dos encantos dos compêndios: { [chave]: { all, oneOf, any } }. */
let COMPENDIUM_ENCHANT_REQ = {};
export function setCompendiumEnchantRequires(map = {}) { COMPENDIUM_ENCHANT_REQ = { ...(map ?? {}) }; }

/** Melhorias que a categoria aceita (as do livro, as dos compêndios e as do mestre). */
export const upgradesFor = cat => [...(UPGRADES[cat] ?? []), ...COMPENDIUM_UPGRADES.filter(u => u.cats?.includes(cat)), ...HOMEBREW_UPGRADES.filter(u => u.cats?.includes(cat))]
  .filter(u => !u.only || u.only.includes(cat));

/* ---------- materiais especiais (Tabela 3-9 e suplementos) ---------- */

/** NS: o material serve na categoria, mas não é vendido (vem de criatura ou de aventura): não soma preço. */
export const NOT_SOLD = 'NS';
const M = (label, arma, leve, pesada, escudo, esoterico, { prices = {}, ...extra } = {}) => {
  const raw = { arma, municao: arma, leve, pesada, escudo, esoterico, traje: null, ...prices };
  const notSold = Object.entries(raw).filter(([, v]) => v === NOT_SOLD).map(([k]) => k);
  const price = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v === NOT_SOLD ? 0 : v]));
  return Object.freeze({ label, price: Object.freeze(price), notSold: Object.freeze(notSold), ...extra });
};
const NS = NOT_SOLD;
/**
 * Chaves de CONFIG.T20.specialMaterials do sistema 1.5.015. Ameaças de Arton p. 399–401 (nomes do livro: o sistema
 * chama o lanajuste de "Ferro Coral" e a quitina razza de "Quitina Quelicerossauro"); metal arco-íris de Fim dos Tempos.
 * `pieces`: peças do material que o item exige (materiais de criatura). Os efeitos fixos estão em melhorias-rules.js.
 */
export const MATERIALS = Object.freeze({
  'ruby-steel': M('Aço-rubi', 6000, 3000, 6000, 3000, 6000),
  adamant: M('Adamante', 3000, 6000, 18000, 6000, 3000),
  'everlasting-ice': M('Gelo eterno', 600, 1500, 3000, 1500, 3000),
  'dark-wood': M('Madeira Tollon', 1500, null, null, 1500, 1500, { note: 'Só armas de madeira (arcos, bordões, clavas, lanças, piques e tacapes), escudos leves e esotéricos.' }),
  'red-matter': M('Matéria vermelha', 1500, 6000, 18000, 6000, 3000),
  mithril: M('Mitral', 1500, 1500, 12000, 1500, 3000),
  'monster-hull': M('Casco de monstro', 750, 750, 6000, 750, 6000, { source: 'Ameaças de Arton p. 399' }),
  'iron-coral': M('Lanajuste', 600, 1500, 3000, 1500, 3000, { source: 'Ameaças de Arton p. 400' }),
  silver: M('Prata', 600, 1500, 3000, 1500, 400, { source: 'Ameaças de Arton p. 400–401', note: 'Pode ser combinada com um segundo material (cada um conta como melhoria): anote o segundo na ficha.' }),
  'dragon-leather': M('Couro de dragão', null, NS, NS, NS, NS, { source: 'JdA p. 312', pieces: { leve: 1, escudo: 1, pesada: 3, esoterico: 1 } }),
  'kaiju-plating': M('Couraça de kaiju', NS, NS, NS, NS, NS, { source: 'Ameaças de Arton p. 399', pieces: { arma: 1, leve: 1, escudo: 1, esoterico: 1, pesada: 3 } }),
  'bulette-leather': M('Couro de bulette', null, NS, NS, null, NS, { source: 'Ameaças de Arton p. 399–400', pieces: { leve: 1, pesada: 3, esoterico: 1 } }),
  'sun-crystal': M('Cristal de sol', NS, NS, NS, NS, NS, { source: 'Ameaças de Arton p. 400', pieces: { arma: 1, leve: 1, pesada: 1, escudo: 1, esoterico: 1 } }),
  'kraken-feather': M('Pena de kraken', NS, NS, NS, NS, NS, { source: 'Ameaças de Arton p. 400', pieces: { arma: 1, leve: 1, escudo: 1, esoterico: 1, pesada: 3 } }),
  'razza-chitin': M('Quitina razza', NS, NS, NS, NS, NS, { source: 'Ameaças de Arton p. 401', pieces: { arma: 1, leve: 1, escudo: 1, esoterico: 1, pesada: 3 } }),
  'rainbow-metal': M('Metal arco-íris', NS, NS, NS, NS, null, { source: 'Fim dos Tempos, Arco 1 p. 70', note: 'Quantidade: 1 unidade (arma leve), 2 (uma mão), 4 (duas mãos ou armadura leve), 8 (armadura pesada).' }),
  // Materiais que o sistema não tem (itens na Biblioteca de Arton). Chave `bib-`: o Toolkit os põe em CONFIG.T20.specialMaterials.
  'bib-aco-sillariano': M('Aço sillariano', NS, null, null, null, null, { prices: { municao: null }, source: 'Revista Tormenta20 #26 p. 17', note: 'Forjado com estilhas fullgori: cada 10 estilhas compram uma qualidade antidivina. Só funciona com o portador para quem foi feito.' }),
  'bib-vidro-selentino': M('Vidro selentino', 600, null, null, 600, 600, { prices: { municao: null }, source: 'Revista Tormenta20 #01 p. 13', note: 'Só armas corpo a corpo. Arma: +5 em Enganação para fintar. Escudo: +1 na margem de ameaça contra quem o atacou corpo a corpo nesta rodada ou na anterior. Esotérico: +5 em Misticismo para detectar magia.' }),
  'bib-tixonessica': M('Tixonessica', null, null, null, null, null, { prices: { municao: null, traje: 7000 }, source: 'Revista Tormenta20 #16 p. 11', note: '+2 na Defesa; o item ocupa 2 espaços.' }),
  'bib-carapaca-de-ankthyr': M('Carapaça de ankthyr', null, 2000, 6000, 2000, null, { source: 'Bestiário de Arton p. 25', pieces: { leve: 1, escudo: 1, pesada: 3 }, note: 'Só armaduras de placas (couraça, meia armadura, armadura de placas, armadura de quitina) e escudos. Uma peça vale T$ 2.000.' }),
  'bib-cera-de-abelha-grifo': M('Cera de abelha-grifo', null, 1500, null, 1500, null, { source: 'Bestiário de Arton p. 19', note: 'Sem penalidade de armadura em Furtividade.' }),
  'bib-goradio': M('Gorádio', 250, null, null, null, null, { prices: { municao: null }, source: 'Dragão Brasil #184 p. 36', note: 'Só armas leves. Comer a arma (ação de movimento) dá os benefícios de um gorad quente; metade dos PV e vulnerável a fogo.' }),
  'bib-fio-de-aco': M('Fio-de-aço', 300, null, null, null, null, { prices: { municao: null }, source: 'Dragão Brasil #184 p. 37', note: 'Só armas leves. +2 em manobras e em Atletismo para escalar. Feito com Ofício (artesão).' }),
  'bib-chifre-de-monstro': M('Chifre de monstro', 9000, null, null, null, null, { prices: { municao: null }, source: 'Dragão Brasil #183 p. 46', note: 'Só espadas. Extrair o chifre: Sobrevivência CD 15 + ND do monstro.' }),
  'bib-hajalbar': M('Hajalbar', 3000, null, null, null, null, { prices: { municao: null }, source: 'Dragão Brasil #183 p. 49', note: 'Só espadas de corte. Conta como mágica para RD e imunidades.' }),
  'bib-vitarium': M('Vitarium', null, null, null, null, 4500, { source: 'Só Aventuras p. 151', note: 'Magias de cura de luz curam +1 PV por dado.' })
});

/** Madeira Tollon (JdA p. 167): só armas de madeira, escudos leves e esotéricos. Pelo nome do item. */
const WOODEN_WEAPON = /\b(arco|bord[ãa]o|clava|lan[çc]a|pique|tacape)/i;
export function woodenOk(cat, name = '') {
  if (cat === 'arma' || cat === 'municao') return WOODEN_WEAPON.test(name);
  if (cat === 'escudo') return /\bleve\b/i.test(name);
  return true;
}

/** Materiais do Toolkit que o sistema não tem, para pôr em CONFIG.T20.specialMaterials: { chave: nome }. */
export const EXTRA_MATERIALS = Object.freeze(Object.fromEntries(Object.entries(MATERIALS).filter(([k]) => k.startsWith('bib-')).map(([k, m]) => [k, m.label])));

/** O material não é vendido nesta categoria (só de criatura ou de aventura)? */
export const materialNotSold = (key, cat) => !!MATERIALS[key]?.notSold?.includes(cat);

/** Texto curto para a lista de materiais: "+T$ 600", "não é vendido (3 peças)". */
export function materialPriceLabel(key, cat) {
  const p = materialPrice(key, cat);
  if (p === null) return '';
  if (!materialNotSold(key, cat)) return `+T$ ${p.toLocaleString('pt-BR')}`;
  const n = MATERIALS[key]?.pieces?.[cat];
  return `não é vendido${n ? ` (${n} peça${n > 1 ? 's' : ''})` : ''}`;
}

/** Preço extra do material para a categoria (null se não pode). */
export const materialPrice = (key, cat) => MATERIALS[key]?.price?.[cat] ?? null;

/* ---------- encantos ---------- */

/** Pré-requisitos dos encantos (JdA p. 335–339), pelas chaves do sistema. */
export const ENCHANT_REQUIRES = Object.freeze({
  weapon: Object.freeze({ energy: 'formidable', magnificent: 'formidable', lancinating: 'lacerating' }),
  armor: Object.freeze({ guardian: 'defending' }),
  shield: Object.freeze({ guardian: 'defending' })
});

/* ---------- quem fabrica ---------- */

const foldName = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const WEAPONS = ['arma', 'municao'];
const ARMORS = ['arma', 'municao', 'leve', 'pesada', 'escudo'];

/** Melhorias do Fabricar Item Superior pelo nível de inventor (2, 5, 8, 11). */
export const inventorUpgrades = level => (level >= 11 ? 4 : level >= 8 ? 3 : level >= 5 ? 2 : level >= 2 ? 1 : 0);
/** Encantos do Fabricar Item Mágico pelo nível de inventor (9, 13, 17). */
export const inventorEnchants = level => (level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0);

/**
 * O que a ficha permite forjar.
 * @param {{ powers?: Array<{name:string, subtipo?:string}>, inventorLevel?: number, trained?: Record<string,boolean> }} o
 * Devolve { superior: [{ label, max, cats }], magic: [{ label, max, onlyExisting, skills }], genio, quarter: [{ label, cats }] }.
 */
export function forgeRights({ powers = [], inventorLevel = 0, trained = {} } = {}) {
  const names = new Set(powers.map(p => foldName(p?.name ?? p)));
  const has = n => names.has(foldName(n));
  const superior = [];
  const quarter = [];
  const invSup = inventorUpgrades(inventorLevel) || (has('Fabricar Item Superior') ? 1 : 0);
  if (invSup) superior.push({ label: 'Fabricar Item Superior', max: invSup, cats: null });
  if (has('Metalurgia Hobgoblin') && trained.arme) { superior.push({ label: 'Metalurgia Hobgoblin', max: 1, cats: ARMORS }); quarter.push({ label: 'Metalurgia Hobgoblin', cats: ARMORS }); }
  if (has('Armeiro Armado')) { superior.push({ label: 'Armeiro Armado', max: 1, cats: WEAPONS }); quarter.push({ label: 'Armeiro Armado', cats: WEAPONS }); }
  if (has('Oficio do Mosteiro') || has('Ofício do Mosteiro')) superior.push({ label: 'Ofício do Mosteiro', max: 1, cats: ['traje', 'ferramenta', 'esoterico'] });
  if (has('Flecheiro')) superior.push({ label: 'Flecheiro', max: 1, cats: ['municao'] });
  if (has('Virtude do Forjador')) {
    // "Para cada outro poder da distinção que possuir, pode fabricar armas com uma melhoria adicional (até 4)."
    const others = powers.filter(p => /forjador lit[uú]rgico/i.test(String(p?.subtipo ?? '')) && foldName(p?.name) !== foldName('Virtude do Forjador')).length;
    superior.push({ label: 'Virtude do Forjador', max: Math.min(MAX_UPGRADES, 1 + others), cats: WEAPONS });
  }
  const magic = [];
  const invMag = inventorEnchants(inventorLevel) || (has('Fabricar Item Mágico') ? 1 : 0);
  if (invMag) magic.push({ label: 'Fabricar Item Mágico', max: invMag, onlyExisting: false, skills: null });
  // Heróis de Arton p. 82: encantar um item que já possui, com Misticismo (arcanas) ou Religião (divinas) no lugar de Ofício.
  const enc = has('Encantar Itens Maiores') ? 3 : has('Encantar Itens Medios') ? 2 : has('Encantar Itens Menores') ? 1 : 0;
  if (enc) magic.push({ label: ['', 'Encantar Itens Menores', 'Encantar Itens Médios', 'Encantar Itens Maiores'][enc], max: enc, onlyExisting: true, skills: ['mist', 'reli'] });
  return { superior, magic, esmeralda: has('Toque de Esmeralda'), artista: has('Artista das Armas'), genio: has('Gênio Inovador'), golpe: has('Golpe de Gênio'), forjador: has('Virtude do Forjador'), quarter };
}

/** Maior número de melhorias que a ficha fabrica nesta categoria (Gênio Inovador: +1 gratuita, só pelo Inventor). */
export function upgradeLimit(rights, cat) {
  let max = 0;
  let inventor = false;
  for (const s of rights?.superior ?? []) {
    if (s.cats && !s.cats.includes(cat)) continue;
    if (s.max > max) max = s.max;
    if (!s.cats) inventor = true;
  }
  return max + (rights?.genio && inventor ? 1 : 0);
}

/** Item comum, sem melhorias: basta ser treinado no Ofício da categoria (JdA p. 121). */
export const canForgeCommon = (trained, cat) => !!trained?.[CATEGORIES[cat]?.skill];

/** Maior número de encantos (e se só vale para item já existente, e com quais perícias). */
export function enchantLimit(rights, { existing = false } = {}) {
  let best = { max: 0, skills: null, label: '' };
  for (const m of rights?.magic ?? []) {
    if (m.onlyExisting && !existing) continue;
    if (m.max > best.max || (m.max === best.max && !m.skills)) best = { max: m.max, skills: m.skills, label: m.label };
  }
  return best;
}

/** A matéria-prima das melhorias sai a ¼ (Metalurgia Hobgoblin, Armeiro Armado) quando outra habilidade também fabrica. */
export function quarterUpgrades(rights, cat) {
  const q = (rights?.quarter ?? []).find(x => x.cats.includes(cat));
  if (!q) return null;
  const others = (rights?.superior ?? []).filter(s => s.label !== q.label && (!s.cats || s.cats.includes(cat)));
  return others.length ? q.label : null;
}

/* ---------- conferir escolhas ---------- */

/**
 * Chaves já no item: { upgrades: [...], material, enchants: [...] } a partir de system.upgrades.
 * O sistema só tem quatro campos de melhoria: a quinta (Gênio Inovador) fica em `flags.<módulo>.forged.extra`.
 */
export function currentUpgrades(item, moduleId = 't20-toolkit') {
  const u = item?.system?.upgrades ?? {};
  const list = k => [1, 2, 3, 4].map(i => u[`${k}${i}`]).filter(Boolean);
  const upgrades = list('melhoria');
  const extra = item?.flags?.[moduleId]?.forged?.extra;
  for (const k of Array.isArray(extra) ? extra : []) if (k && !upgrades.includes(k)) upgrades.push(k);
  return { upgrades, material: u.material || '', enchants: list('encanto') };
}

/** Conta só as melhorias que custam (Gênio Inovador: a quinta não conta no preço nem na CD). */
const pricedCount = n => Math.min(MAX_UPGRADES, Math.max(0, n));

/**
 * Problemas nas escolhas (lista de textos; vazia = ok).
 * @param {string} cat
 * @param {{ upgrades: string[], material: string, enchants: string[] }} pick (estado final do item)
 * @param {{ upgradeMax?: number, enchantMax?: number, specific?: boolean, label?: (key:string)=>string }} limits (label: nome do encanto)
 */
/**
 * Melhorias dadas por um poder, fora do limite, da CD e do preço por quantidade: Toque de Esmeralda (Deuses Menores p. 18,
 * banhado a ouro ou cravejado de gemas por T$ 100) e Artista das Armas (p. 38). Ficam em `flags.<módulo>.forged.free`.
 */
export const GIFT_COST = 100;
export const EMERALD_UPGRADES = Object.freeze(['golden', 'gems']);
export const freeUpgrades = (item, moduleId = 't20-toolkit') => [...(item?.flags?.[moduleId]?.forged?.free ?? [])];

/** O que Artista das Armas pode dar a uma arma que já tem `upgrades`: os pré-requisitos têm de estar cumpridos. */
export function artistChoices(cat, upgrades = [], itemName = '') {
  const have = new Set(upgrades);
  return upgradesFor(cat).filter(u => u.key !== 'specialmaterial' && !have.has(u.key)
    && !forgeProblems(cat, { upgrades: [...upgrades, u.key], material: upgrades.includes('specialmaterial') ? 'x' : '', enchants: [] }, { upgradeMax: 99, itemName }).length);
}

export function forgeProblems(cat, pick, { upgradeMax = MAX_UPGRADES, enchantMax = MAX_ENCHANTS, specific = false, label = k => k, itemName = '', free = [] } = {}) {
  const out = [];
  const ups = pick.upgrades ?? [];
  const set = new Set(ups);
  const known = new Map(upgradesFor(cat).map(u => [u.key, u]));
  if (set.size !== ups.length) out.push('Cada melhoria só pode ser aplicada uma vez.');
  if (ups.filter(k => !free.includes(k)).length > upgradeMax) out.push(`Você fabrica itens com até ${upgradeMax} melhoria(s) nesta categoria.`);
  for (const k of ups) {
    const u = known.get(k);
    if (!u) continue;
    if (u.requires && !set.has(u.requires)) out.push(`${u.label} exige ${known.get(u.requires)?.label ?? u.requires}.`);
    if (u.requiresAny && ups.length < 2) out.push(`${u.label} exige outra melhoria.`);
    if (u.req) { const miss = missingRequirement(k, u.req, ups, x => known.get(x)?.label ?? x); if (miss) out.push(miss); }
    if (u.excludes && set.has(u.excludes) && k < u.excludes) out.push(`Um item não pode ser ${u.label.toLowerCase()} e ${(known.get(u.excludes)?.label ?? '').toLowerCase()}.`);
  }
  if (pick.material && !set.has('specialmaterial')) out.push('Material especial exige a melhoria material especial.');
  if (set.has('specialmaterial') && !pick.material) out.push('Escolha o material especial.');
  if (pick.material && materialPrice(pick.material, cat) === null && MATERIALS[pick.material]) out.push(`${MATERIALS[pick.material].label} não serve para ${CATEGORIES[cat]?.label.toLowerCase() ?? 'este item'}.`);
  if (pick.material === 'dark-wood' && itemName && !woodenOk(cat, itemName)) out.push('Madeira Tollon só serve para armas de madeira (arcos, bordões, clavas, lanças, piques e tacapes), escudos leves e esotéricos (JdA p. 167).');
  const ench = pick.enchants ?? [];
  if (ench.length) {
    if (!CATEGORIES[cat]?.enchant) out.push('Este tipo de item não recebe encantos.');
    if (specific) out.push('Itens mágicos específicos não recebem encantos.');
    if (new Set(ench).size !== ench.length) out.push('Cada encanto só pode ser aplicado uma vez.');
    if (ench.length > enchantMax) out.push(enchantMax ? `Você fabrica itens mágicos com até ${enchantMax} encanto(s).` : 'Você não sabe fabricar itens mágicos.');
    const req = ENCHANT_REQUIRES[CATEGORIES[cat]?.enchant] ?? {};
    for (const k of ench) if (req[k] && !ench.includes(req[k])) out.push(`${label(k)} exige ${label(req[k])}.`);
    for (const k of ench) { const miss = missingRequirement(k, COMPENDIUM_ENCHANT_REQ[k], ench, label); if (miss) out.push(miss); }
  }
  return out;
}

/**
 * Preço, CD, matéria-prima (TC), PM e tempo da forja.
 * @param {{ basePrice:number, cat:string, baseDC:number, before?:{upgrades,material,enchants}, after:{upgrades,material,enchants},
 *   quarter?: boolean, forjador?: boolean, fast?: boolean }} o (fast: regra opcional Fabricação acelerada)
 * `before` = o que o item já tinha (adicionar melhorias a um item existente paga só a diferença).
 */
export function forgeQuote({ basePrice = 0, cat, baseDC: dc0 = 15, before = null, after, quarter = false, forjador = false, fast = false, free = [] }) {
  const gift = new Set(free);
  const priceOf = st => {
    const n = pricedCount((st?.upgrades ?? []).filter(k => !gift.has(k)).length);
    const m = Math.min(MAX_ENCHANTS, st?.enchants?.length ?? 0);
    const mat = st?.material ? (materialPrice(st.material, cat) ?? 0) : 0;
    return { upgrades: UPGRADE_PRICE[n], material: mat, enchants: ENCHANT_PRICE[m], total: (Number(basePrice) || 0) + UPGRADE_PRICE[n] + mat + ENCHANT_PRICE[m], n, m };
  };
  const now = priceOf(after);
  const old = before ? priceOf(before) : null;
  const diff = k => now[k] - (old ? old[k] : 0);
  const baseDiff = old ? 0 : (Number(basePrice) || 0);
  // Um terço do preço (ou da diferença); com Metalurgia Hobgoblin / Armeiro Armado, as melhorias saem a um quarto.
  const tp = (baseDiff + diff('material') + diff('enchants')) / 3 + diff('upgrades') / (quarter ? 4 : 3);
  const cost = Math.max(0, toTC(tp));
  const dc = dc0 + UPGRADE_DC[now.n] + ENCHANT_DC[now.m];
  const pm = Math.max(0, ENCHANT_PM[now.m] - (old ? ENCHANT_PM[old.m] : 0));
  const special = now.n > 0 || now.m > 0;
  const full = special ? (forjador && cat === 'arma' && !now.m ? '2 semanas (Virtude do Forjador)' : TIME_SUPERIOR) : TIME_COMMON;
  const faster = fasterTime(full);
  const time = fast && faster ? faster : full;
  return { price: now.total, oldPrice: old?.total ?? null, cost, dc, pm, time, faster, upgrades: now.n, enchants: now.m, tier: ENCHANT_TIER[now.m] };
}

/** Estragou? (só ao melhorar um item que já existe; JdA p. 167) */
export const ruined = (total, dc) => Number(total) <= Number(dc) - RUIN_MARGIN;

/** Melhorias que não cabem nos quatro campos do sistema (a quinta, do Gênio Inovador). */
export const extraUpgrades = pick => (pick?.upgrades ?? []).slice(MAX_UPGRADES);

/** Dados de system.upgrades para o estado final. */
export function upgradeFields(pick) {
  const out = {};
  for (let i = 0; i < 4; i++) out[`melhoria${i + 1}`] = pick.upgrades?.[i] ?? '';
  out.material = pick.material ?? '';
  for (let i = 0; i < 3; i++) out[`encanto${i + 1}`] = pick.enchants?.[i] ?? '';
  return out;
}

/** Chaves novas (para criar os efeitos do sistema só das que entraram agora). */
export const added = (before, after) => {
  const had = new Set([...(before?.upgrades ?? []), ...(before?.enchants ?? [])]);
  return [...(after?.upgrades ?? []), ...(after?.enchants ?? [])].filter(k => !had.has(k));
};

/* ---------- comidas: pratos para várias pessoas (JdA p. 162 e origens) ---------- */

/**
 * Pratos especiais (JdA p. 162): 1 hora e Ofício (cozinheiro) CD 15; −5 para fazer até cinco pratos (pagando todos).
 * Gororoba (Taverneiro, p. 95): sem −5 para um prato adicional (dois pratos).
 * Água no Feijão (p. 90): sem −5 e sem matéria-prima adicional para pratos para cinco pessoas.
 * Devolve { penalty, paidUnits }.
 */
export function mealBatch(units, { gororoba = false, feijao = false } = {}) {
  const n = Math.max(1, Math.min(5, Math.floor(Number(units) || 1)));
  if (n === 1) return { penalty: 0, paidUnits: 1 };
  if (feijao && n === 5) return { penalty: 0, paidUnits: 1 };
  if (gororoba && n === 2) return { penalty: 0, paidUnits: 2 };
  return { penalty: -5, paidUnits: n };
}
export const MEAL_TIME = '1 hora';
export const MAX_MEALS = 5;
