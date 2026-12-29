/**
 * Loja: categorias, preços, barganha e acerto do balcão. Funções puras (tudo em TC, inteiros).
 *
 * Regras:
 * - Barganha (Diplomacia, diário "Perícias" do sistema 1.5.015 / JdA): teste de Diplomacia oposto pela Vontade do
 *   negociante. Passou: o preço muda 10% a seu favor; passou por 10 ou mais: 20%. Falhou por 5 ou mais: o negociante
 *   fica ofendido e não trata com você por pelo menos uma semana. Alguns comerciantes não podem baixar preços.
 * - Negociação (origem Mercador, JdA p. 93) e Comerciante (Inventor, JdA p. 69): vende itens 10% mais caro, não
 *   cumulativo com barganha.
 * - Negociante Nato (Burguês, Heróis de Arton p. 27): Diplomacia CD 20 na comunidade; vende por 60% do preço (em vez de
 *   50%), +10% a cada 10 pontos acima da CD, até 100%. Não se acumula com barganha.
 * - Contatos no Submundo (Ladino, JdA p. 73): itens mundanos, poções e pergaminhos com 20% de desconto, não cumulativo
 *   com barganha e outros descontos.
 * - Fornecedor de Smokestone (Pistoleiro, Heróis de Arton): armas de fogo e munições com 20% de desconto, não cumulativo
 *   com barganha e outros descontos.
 * - Membro do Principado (origem regional, Atlas de Arton): Diplomacia CD 20 na cidade; 10% de desconto em todos os
 *   itens, cumulativo com barganha (soma: barganha 20% + 10% = 30%).
 * - Quebra-galho (origem Pivete, JdA p. 93): em cidades ou metrópoles, itens mundanos não superiores pela metade do
 *   preço; não podem ser matérias-primas nem revendidos (o item comprado assim não aparece em Vender).
 * - Autoridade Eclesiástica (Clérigo, JdA p. 56): metade do preço em itens alquímicos e poções no templo da sua
 *   divindade (o mestre marca o deus do templo na loja); no templo de Wynna também pergaminhos (Deuses de Arton).
 * - Bazar (Negócio ou construção de Domínio): itens mundanos (não superiores, não mágicos) com o preço 10% a seu favor,
 *   comprando ou vendendo. Forjaria (Negócio): 20% de desconto em itens superiores. Empório (Domínio): uma vez por
 *   aventura, um item superior com o preço 10% a seu favor (o jogador marca no balcão; vale para o mais caro).
 * Quebra-galho e Autoridade não dizem se somam com barganha: como os outros, valem como alternativa (o melhor).
 * Bazar, Forjaria e Empório também não dizem: idem.
 * - Venda: o mestre define a fração do preço que a loja paga (padrão metade).
 * - Magias como pergaminho ou poção (JdA cap. 8): preço T$ 30 × PM² (o custo da magia; na poção, mais os
 *   aprimoramentos escolhidos). Poção só de magia com alvo ou área (Granada se tiver área, Óleo se o alvo for objeto).
 * - Itens superiores e encantados (JdA p. 164–167 e 334): preço do item + T$ 300 / 3.000 / 9.000 / 18.000 pelas
 *   melhorias, mais o material especial, mais T$ 18.000 / 36.000 / 72.000 pelos encantos. Aprimorar um item que o
 *   personagem já tem custa a diferença entre o preço novo e o antigo.
 * Quando dois ajustes não se acumulam, vale o melhor para o personagem.
 */
import { toTC } from '../core/wallet.js';
import { fold } from '../core/t20.js';
import { bookOf } from '../core/books.js';
import { searchWords, matchesWords, sortByRelevance } from '../core/search.js';
import { typeMatches } from '../core/spells/spell-filter.js';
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
  Object.freeze({ id: 'servicos', label: 'Serviços e atividades', icon: 'fa-bell-concierge' }),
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
  intense: false,          // barganha intensa (Aslavi, Coração de Rubi p. 49): 15% ou 30%, e quem perde feio é enganado
  search: false,           // procurar itens raros (Compras em Vectora, Atlas de Arton p. 169): Investigação antes de comprar
  sector: '',              // setor de Vectora (Uma Visita a Vectora p. 8): muda a procura para a regra desse livro
  magic: false,            // vende itens mágicos permanentes
  potions: true,           // vende poções e pergaminhos
  spells: true,            // faz pergaminhos e poções de qualquer magia (aba Magias)
  spellCircle: 5,          // círculo máximo dessas magias
  superior: true,          // vende e aprimora itens superiores (encantos só se também vender itens mágicos)
  temple: ''               // deus do templo (Autoridade Eclesiástica); vazio = não é templo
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
      type: String(e.type ?? ''), tipo: String(e.tipo ?? ''), proficiencia: String(e.proficiencia ?? ''), pack: String(e.pack ?? ''), data: e.data && typeof e.data === 'object' ? e.data : null
    });
  }
  return out;
}

/**
 * Setores de Vectora (Uma Visita a Vectora p. 8 a 31) e as categorias em que cada um é especializado: +5 para procurar
 * essas, −5 para as outras. Avaris não tem especialização. Nas Profundezas (itens perigosos) o mestre dá o +5 à mão.
 */
export const SECTORS = Object.freeze([
  { id: 'avaris', name: 'Avaris', cats: null }, { id: 'bara', name: 'Bara', cats: ['alimentacao'], match: /instrumento/ }, { id: 'mucro', name: 'Mucro', cats: ['armas', 'protecao', 'municao'] },
  { id: 'numen', name: 'Numen', cats: ['esoterico'], match: /catalisador/ }, { id: 'magus', name: 'Magus', cats: ['esoterico', 'alquimia', 'pocoes', 'magicos'] },
  { id: 'galmi', name: "Gal'mi", cats: ['aventura'] }, { id: 'profundezas', name: 'Mercado das Profundezas', cats: null }
].map(Object.freeze));

/** Bônus do setor para procurar `entry`: +5, −5 ou 0. */
export function sectorBonus(sector, entry) {
  const s = SECTORS.find(x => x.id === sector);
  if (!s?.cats) return 0;
  const forged = { arma: 'armas' }[entry?.type] ?? (['leve', 'pesada', 'escudo'].includes(entry?.tipo) ? 'protecao' : entry?.category);
  return s.cats.includes(entry?.category) || s.cats.includes(forged) || s.match?.test(String(entry?.name ?? '').toLowerCase()) ? 5 : -5;
}

/** Dado do preço em Vectora: 1d10, um passo menor a cada 5 pontos acima da CD, até 1d4. */
export const priceDie = (total, cd) => Math.max(4, 10 - 2 * Math.floor(Math.max(0, total - cd) / 5));
/** Dado → ajuste em %: (dado − 4) × 10. */
export const pricePct = die => (die - 4) * 10;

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
    intense: !!s.intense,
    search: !!s.search,
    sector: SECTORS.some(x => x.id === s.sector) ? s.sector : '',
    magic: !!s.magic,
    potions: s.potions !== false,
    spells: s.spells !== false,
    spellCircle: clampPct(s.spellCircle, 1, 5, DEFAULT_SHOP.spellCircle),
    superior: s.superior !== false,
    temple: String(s.temple ?? '').trim().slice(0, 60),
    // Quem atende (o mestre escolhe): nome, ofício, imagem e fala.
    merchantName: String(s.merchantName ?? '').trim().slice(0, 60),
    merchantRole: String(s.merchantRole ?? '').trim().slice(0, 80),
    merchantImg: String(s.merchantImg ?? '').trim().slice(0, 400),
    merchantLine: String(s.merchantLine ?? '').trim().slice(0, 200)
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
  else if (pack === 'servicos') category = 'servicos';
  else if (pack === 'pocoes' || (type === 'consumivel' && ['potion', 'scroll'].includes(tipo))) category = 'pocoes';
  else if (type === 'arma') category = 'armas';
  else if (type === 'equipamento') category = ['leve', 'pesada', 'escudo'].includes(tipo) ? 'protecao' : tipo === 'traje' ? 'vestuario' : tipo === 'esoterico' ? 'esoterico' : 'aventura';
  else if (type === 'consumivel') category = tipo === 'food' ? 'alimentacao' : tipo === 'alchemy' ? 'alquimia' : tipo === 'ammo' ? 'municao' : 'diversos';
  else category = 'aventura';
  return { category, magic: category === 'magicos', mundane: !['magicos', 'servicos'].includes(category) };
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
 * `intense` (opcional, por loja): 15% ou 30%; perder por 5 ou mais não ofende, engana (`cheated`): o que foi comprado
 * não tem valor real.
 * Devolve { pct: 0|10|20|15|30, offended, cheated, margin, won }.
 */
export function barganhaResult({ total, bonus = 0, willTotal, willBonus = 0, intense = false }) {
  const margin = n(total) - n(willTotal);
  const won = margin > 0 || (margin === 0 && n(bonus) > n(willBonus));
  const pct = won ? (margin >= 10 ? 20 : 10) * (intense ? 1.5 : 1) : 0;
  const lost = margin <= -5;
  return { pct, offended: lost && !intense, cheated: lost && intense, margin, won };
}

/** Nome sem acento, minúsculo. */
const foldName = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Negociante Nato (burguês): passou na Diplomacia CD 20 → vende por 60%, +10% a cada 10 pontos acima, até 100%. 0 = falhou. */
export const natoPct = total => (n(total) >= 20 ? Math.min(100, 60 + 10 * Math.floor((n(total) - 20) / 10)) : 0);

/**
 * Ajustes do personagem. `powerNames`: nomes dos poderes da ficha; `origin`: texto da origem; `god`: divindade.
 * Ativos na comunidade (o jogador marca no balcão): `contactsActive`, `smokestoneActive`, `principadoActive`,
 * `quebraGalho` (comprando usados); `nato`: % do Negociante Nato (0 = sem teste); `temple`: deus do templo da loja.
 */
export function traderPerks(powerNames = [], { contactsActive = false, smokestoneActive = false, principadoActive = false, quebraGalho = false, nato = 0, origin = '', god = '', temple = '', structures = {}, emporioActive = false } = {}) {
  const names = powerNames.map(foldName);
  const has = k => names.includes(k);
  const sellers = ['negociacao', 'comerciante'].filter(has);
  const hasPrincipado = has('membro do principado') || /principado/.test(foldName(origin));
  const hasAutoridade = has('autoridade eclesiastica');
  const atTemple = !!temple && !!god && foldName(temple) === foldName(god);
  return {
    sellBonus: sellers.length ? 10 : 0,
    sellSource: sellers.length ? (sellers[0] === 'negociacao' ? 'Negociação' : 'Comerciante') : '',
    contacts: has('contatos no submundo') && contactsActive ? 20 : 0,
    hasContacts: has('contatos no submundo'),
    smokestone: has('fornecedor de smokestone') && smokestoneActive ? 20 : 0,
    hasSmokestone: has('fornecedor de smokestone'),
    principado: hasPrincipado && principadoActive ? 10 : 0,
    hasPrincipado,
    quebraGalho: has('quebra-galho') && !!quebraGalho,
    hasQuebraGalho: has('quebra-galho'),
    nato: has('negociante nato') ? Math.min(100, Math.max(0, n(nato))) : 0,
    hasNato: has('negociante nato'),
    hasAutoridade,
    autoridade: hasAutoridade && atTemple,
    autoridadeScrolls: hasAutoridade && atTemple && foldName(temple) === 'wynna',
    bazar: structures.bazar ? 10 : 0,
    forjaria: structures.forjaria ? 20 : 0,
    hasEmporio: !!structures.emporio,
    emporio: !!structures.emporio && !!emporioActive
  };
}

/**
 * Marcas de uma entrada da vitrine para os poderes de compra: { firearm, used, alchemy, potion, scroll }.
 * firearm: arma de fogo ou munição de arma de fogo (Fornecedor de Smokestone). used: item mundano não superior que não é
 * matéria-prima (Quebra-galho). alchemy/potion/scroll: Autoridade Eclesiástica.
 */
export function buyTags(entry = {}) {
  const name = foldName(entry.name);
  const firearm = (entry.type === 'arma' && entry.proficiencia === 'fogo') || (entry.category === 'municao' && /bala|polvora|cartucho/.test(name));
  const special = !!(entry.forge || entry.upgrade || entry.spell);
  const used = !special && !['magicos', 'pocoes', 'aprimorar'].includes(entry.category) && !/materia-prima|materias-primas/.test(name);
  const scroll = entry.category === 'pocoes' && entry.tipo === 'scroll';
  const plain = !special && !['magicos', 'pocoes', 'aprimorar'].includes(entry.category);
  const superior = (!!entry.forge && !entry.forge.pick?.enchants?.length) || (!!entry.upgrade && !entry.upgrade.after?.enchants?.length);
  return { firearm: !!firearm, used, plain, superior, alchemy: entry.category === 'alquimia', potion: entry.category === 'pocoes' && !scroll, scroll };
}

/**
 * Acerto do balcão.
 * `lines`: [{ side: 'buy'|'sell', unitTC, qty, mundane, firearm, used, alchemy, potion, scroll, listTC }] (unitTC já com
 * o % da loja; listTC = preço do livro em TC, para o Negociante Nato). `barganha`: % ganho (0, 10 ou 20); `perks`: de
 * `traderPerks`.
 * Compra: vale o maior desconto entre barganha (+ Membro do Principado, que soma com ela), Contatos no Submundo (itens
 * mundanos, poções e pergaminhos), Fornecedor de Smokestone (armas de fogo e munição), Quebra-galho (metade, item usado)
 * e Autoridade Eclesiástica (metade em alquímicos e poções, e pergaminhos no templo de Wynna), Bazar (mundanos, 10%),
 * Forjaria (superiores, 20%) e Empório (o superior mais caro, 10%). Venda: vale o melhor entre
 * barganha, Negociação/Comerciante (+10%), Negociante Nato (% do preço do livro), Bazar e Empório.
 * `buyAdj` / `sellAdj`: ajuste manual (fatores de fora do sistema), em % do preço, somado no fim: compra −10 = 10% mais
 * barato; venda +10 = recebe 10% a mais (sobre o que a loja paga).
 * Devolve { lines: [{ ...line, base, total, pct, why, used }], buy, sell, net } (net > 0 = o personagem paga).
 */
export function settle(lines = [], { barganha = 0, perks = {}, buyAdj = 0, sellAdj = 0 } = {}) {
  const bAdj = n(buyAdj), sAdj = n(sellAdj);
  // Empório: uma vez por aventura, o item superior mais caro do balcão (compra ou venda).
  const emporioAt = perks.emporio ? lines.reduce((best, l, i) => (l.superior && n(l.unitTC) * n(l.qty) > (best < 0 ? -1 : n(lines[best].unitTC) * n(lines[best].qty)) ? i : best), -1) : -1;
  const out = lines.map((l, i) => {
    const qty = Math.max(0, Math.floor(n(l.qty)));
    const base = Math.max(0, Math.floor(n(l.unitTC))) * qty;
    if (l.side === 'sell') {
      // Cada opção leva o % nominal (o que o poder diz); só o Negociante Nato, que é % do preço do livro, tem o % calculado.
      const opts = [[n(barganha), 'barganha'], [n(perks.sellBonus), perks.sellSource || 'Negociação'], [l.plain ? n(perks.bazar) : 0, 'Bazar'], [i === emporioAt ? 10 : 0, 'Empório']]
        .filter(([p]) => p > 0).map(([p, why]) => ({ p, why, total: Math.floor(base * (100 + p) / 100) }));
      if (n(perks.nato) > 0 && n(l.listTC) > 0) {
        const natoTotal = Math.floor(n(l.listTC) * qty * n(perks.nato) / 100);
        if (natoTotal > base) opts.push({ p: base ? Math.round((natoTotal - base) * 100 / base) : 0, why: `Negociante Nato (${perks.nato}%)`, total: natoTotal, nato: true });
      }
      const best = opts.sort((a, b) => b.total - a.total || b.p - a.p)[0];
      const pct = (best?.p ?? 0) + sAdj;
      const total = Math.max(0, best?.nato ? Math.floor(best.total + base * sAdj / 100) : Math.floor(base * (100 + pct) / 100));
      return { ...l, qty, base, pct, why: [best?.why, sAdj ? 'ajuste' : ''].filter(Boolean).join(' + '), total };
    }
    const pr = n(perks.principado);
    const opts = [[n(barganha) + pr, [barganha > 0 ? 'barganha' : '', pr ? 'Membro do Principado' : ''].filter(Boolean).join(' + ')]];
    if (l.mundane !== false) opts.push([n(perks.contacts), 'Contatos no Submundo']);
    if (l.firearm) opts.push([n(perks.smokestone), 'Fornecedor de Smokestone']);
    if (l.plain && n(perks.bazar)) opts.push([n(perks.bazar), 'Bazar']);
    if (l.superior && n(perks.forjaria)) opts.push([n(perks.forjaria), 'Forjaria']);
    if (i === emporioAt) opts.push([10, 'Empório']);
    if (perks.autoridade && (l.alchemy || l.potion || (perks.autoridadeScrolls && l.scroll))) opts.push([50, 'Autoridade Eclesiástica']);
    if (l.used && perks.quebraGalho) opts.push([50, 'Quebra-galho']); // por último: no empate, melhor o item que se revende
    const [pct, why] = opts.filter(([p]) => p > 0).sort((a, b) => b[0] - a[0])[0] ?? [0, ''];
    const finalPct = pct - bAdj;
    return { ...l, qty, base, pct: finalPct, why: [why, bAdj ? 'ajuste' : ''].filter(Boolean).join(' + '), used: why === 'Quebra-galho', total: Math.max(0, Math.ceil(base * (100 - finalPct) / 100)) };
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

/** Ordens da vitrine. Sem ordem por preço, vale o nome (e, na busca, o nome mais parecido primeiro). */
export const SHOP_SORTS = Object.freeze([['', 'Nome'], ['barato', 'Mais barato'], ['caro', 'Mais caro']]);

/** Itens da vitrine com a busca, a categoria, o livro e a ordem escolhidos; vazio não filtra. */
export function filterShopGoods(goods, { query = '', category = '', book = '', sort = '' } = {}) {
  const words = searchWords(query);
  const found = (goods ?? []).filter(r => (!category || r.category === category) && (!book || bookOf(r) === book)
    && (!words.length || matchesWords(words, r.key, fold(r.book), fold(r.packLabel))));
  const out = sortByRelevance(found, query);
  return sort ? out.sort((a, b) => (sort === 'caro' ? b.price - a.price : a.price - b.price)) : out;
}

/**
 * Magias da aba com a busca, o círculo, o tipo ('arc' | 'div') e a escola escolhidos; vazio não filtra.
 * As universais entram em Arcanas e em Divinas, como no Buscador.
 */
export function filterShopSpells(spells, { query = '', circle = 0, type = '', school = '' } = {}) {
  const words = searchWords(query);
  return sortByRelevance((spells ?? []).filter(s => (!circle || (s.circle ?? 1) === circle)
    && (!type || typeMatches(s.type, type)) && (!school || s.school === school) && matchesWords(words, s.key)), query);
}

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
  if (p.enchants.length && !FORGE_CATS[cat]?.enchant) out.push('Este tipo de item não recebe encantos.');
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

/**
 * CD de Investigação para achar um item raro (Compras em Vectora, Atlas de Arton p. 169), ou 0 se está à mostra.
 * Com setor (Uma Visita a Vectora p. 9), poção e pergaminho pedem CD 25 e arma de fogo comum não pede teste.
 * Acessório mágico pelo preço das Tabelas 8-13 a 8-15: menor até T$ 9.000, maior a partir de T$ 30.000.
 */
export function searchDC(entry, sector = '') {
  const pick = entry?.forge?.pick;
  if (pick?.enchants?.length) return [30, 35, 40][Math.min(3, pick.enchants.length) - 1];
  if (pick) return (pick.upgrades?.length ?? 0) > 2 ? 30 : 25;
  if (entry?.category === 'magicos') {
    if (entry.type === 'arma' || ['leve', 'pesada', 'escudo'].includes(entry.tipo)) return 40;
    return n(entry.price) >= 30000 ? 40 : n(entry.price) > 9000 ? 35 : 30;
  }
  if (sector) return entry?.category === 'pocoes' ? 25 : 0;
  return buyTags(entry).firearm ? 20 : 0;
}

/** Uma semana em segundos (negociante ofendido). */
export const OFFENDED_SECONDS = 7 * 86400;

/**
 * Porcentagens finais do preço do livro, para a barra do balcão: { buy, sell, buyParts, sellParts }.
 * Compra: preço da loja × (100 − barganha − Principado + ajuste). Venda: o melhor entre a taxa da loja com barganha ou
 * Negociação e o Negociante Nato, mais o ajuste. Descontos de categoria (Contatos, Smokestone, Quebra-galho, Autoridade)
 * aparecem em cada linha, não aqui.
 */
export function shopRates(shop = DEFAULT_SHOP, { barganha = 0, perks = {}, buyAdj = 0, sellAdj = 0 } = {}) {
  const r1 = v => Math.round(Math.max(0, v) * 10) / 10;
  const price = clampPct(shop.price, 0, 1000, 100), sellPct = clampPct(shop.sell, 0, 100, 50);
  const general = n(barganha) + n(perks.principado);
  const sellBest = Math.max(n(barganha), n(perks.sellBonus));
  const sellBase = Math.max(sellPct * (100 + sellBest) / 100, n(perks.nato));
  return {
    buy: r1(price * (100 - general + n(buyAdj)) / 100),
    sell: r1(sellBase + sellPct * n(sellAdj) / 100),
    buyParts: [`loja ${price}%`, n(barganha) ? `barganha −${n(barganha)}%` : '', n(perks.principado) ? `Principado −${n(perks.principado)}%` : '', n(buyAdj) ? `ajuste ${n(buyAdj) > 0 ? '+' : '−'}${Math.abs(n(buyAdj))}%` : ''].filter(Boolean),
    sellParts: [`loja ${sellPct}%`, sellBase > sellPct ? (n(perks.nato) >= sellPct * (100 + sellBest) / 100 ? `Negociante Nato ${n(perks.nato)}%` : `${n(barganha) >= n(perks.sellBonus) ? 'barganha' : perks.sellSource || 'Negociação'} +${sellBest}%`) : '', n(sellAdj) ? `ajuste ${n(sellAdj) > 0 ? '+' : '−'}${Math.abs(n(sellAdj))}%` : ''].filter(Boolean)
  };
}

/** Texto do ajuste de uma linha do balcão: "−20% barganha", "+10% Negociação"; na compra, % positivo é desconto. */
export const lineAdjText = l => (l.pct ? `${(l.side === 'sell') === (l.pct > 0) ? '+' : '−'}${Math.abs(l.pct)}% ${l.why}` : '');
