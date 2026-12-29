/**
 * Loja — dados e ações: configuração da loja (mestre), catálogo dos compêndios, inventário vendável,
 * barganha (Diplomacia contra a Vontade do negociante) e o acerto do balcão (paga, recebe, entrega e tira itens).
 * O jogador mexe só na própria ficha (dinheiro e itens): não precisa do mestre conectado.
 */
import { toolkitDialog } from '../ui/dialog.js';
import { MODULE_ID } from '../../constants.js';
import { fold, actorPowers } from '../core/t20.js';
import { getCompendiumIndex, magicFolderIds, serviceFolderIds, looksMagic } from '../core/spell-index.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { coinsOf, totalTC, toTC, formatTC, formatCoins, settlePay, settleReceive, MONEY_OPTION } from '../core/wallet.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import {
  CATEGORY, PHYSICAL_TYPES, normalizeShop, packKind, classifyItem, shopSells, buyUnitTC, sellUnitTC,
  barganhaResult, traderPerks, buyTags, natoPct, settle, lineAdjText, coinDelta, sellUnits, OFFENDED_SECONDS, sellsSpells, catalogSpell, spellOffer,
  forgeOffer, searchDC, sectorBonus, priceDie, pricePct, upgradeQuote, upgradeKey, shopForgeProblems, pickLabel
} from './loja-rules.js';
import { forgeCategory, currentUpgrades, upgradeFields } from '../fabricacao/forja-rules.js';
import { getSpellCatalog } from '../core/spells/spell-catalog.js';
import { businessesFor } from '../negocios/negocios-actions.js';
import { activeAssets } from '../negocios/negocios-rules.js';
import { getDomains, beneficiaryOf } from '../dominios/dominios-actions.js';

export const SETTING = 'loja';

export function registerLojaSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Loja', hint: 'Configuração da Loja do Toolkit (aba Mestre da janela).',
    scope: 'world', config: false, type: Object, default: {},
    onChange: () => { for (const app of foundry.applications.instances.values()) if (app.id?.startsWith?.('t20tk-loja-') && app.rendered) app.render(); }
  });
}

export const getShop = () => { try { return normalizeShop(game.settings.get(MODULE_ID, SETTING)); } catch { return normalizeShop(); } };
export async function setShop(patch) {
  if (!game.user?.isGM) throw new Error('Só o mestre muda a loja.');
  return game.settings.set(MODULE_ID, SETTING, normalizeShop({ ...getShop(), ...patch }));
}

/* ---------- catálogo ---------- */

let catalog = null;

/**
 * Itens com preço de todos os compêndios de Item: [{ uuid, name, key, img, price, qty, type, tipo, category, mundane, book, packLabel, core }].
 * Refeito quando o índice comum muda (inclusive pelo "Recarregar compêndios" de outra janela).
 */
export async function getShopCatalog({ refresh = false } = {}) {
  const src = getCompendiumIndex({ refresh });
  if (catalog?.src === src) return catalog.list;
  const out = [];
  for (const { pack, entries } of await src) {
    const label = pack.metadata?.label ?? pack.collection;
    const kind = packKind(pack.collection, label);
    // Suplementos misturam itens comuns e mágicos no mesmo compêndio: os mágicos ficam em pastas próprias.
    const magicFolders = magicFolderIds(pack), serviceFolders = serviceFolderIds(pack);
    for (const e of entries) {
      if (!PHYSICAL_TYPES.includes(e.type)) continue;
      const price = Number(e.system?.preco);
      if (!(price > 0)) continue;
      out.push(Object.freeze(catalogEntry({ ...e, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}` }, { kind: magicFolders.has(e.folder) ? 'magicos' : serviceFolders.has(e.folder) ? 'servicos' : kind || (looksMagic(e) ? 'magicos' : ''), label, core: pack.collection.startsWith('tormenta20.') })));
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (b.core - a.core));
  catalog = { src, list: Object.freeze(out) };
  return catalog.list;
}

function catalogEntry(e, { kind = '', label = '', core = false } = {}) {
  const c = classifyItem(e, kind);
  return {
    uuid: e.uuid, name: e.name, key: fold(e.name), img: e.img, price: Number(e.system?.preco) || 0,
    qty: Math.max(1, Number(e.system?.qtd) || 1), type: e.type, tipo: e.system?.tipo ?? '', proficiencia: e.system?.proficiencia ?? '', pack: kind,
    category: c.category, mundane: c.mundane, book: e.system?.source ?? '', packLabel: label, core
  };
}

/** Item de vitrine (configuração) → entrada de catálogo. */
export const stockEntry = s => ({
  ...catalogEntry({ uuid: s.uuid, name: s.name, img: s.img, type: s.type, system: { preco: s.price, tipo: s.tipo, proficiencia: s.proficiencia || s.data?.system?.proficiencia || '', qtd: s.data?.system?.qtd } }, { kind: s.pack, label: s.data ? 'Mundo' : '' }),
  data: s.data ?? null
});

/** O que a loja tem à venda agora (catálogo inteiro ou vitrine), já sem as categorias que ela não vende. */
export async function shopGoods(shop = getShop()) {
  let list;
  if (shop.mode === 'vitrine') {
    // Vitrines salvas antes de guardar a proficiência: lê do catálogo (Fornecedor de Smokestone precisa saber se é arma de fogo).
    const cat = shop.stock.some(s => s.type === 'arma' && !s.proficiencia && !s.data) ? new Map((await getShopCatalog()).map(e => [e.uuid, e.proficiencia])) : null;
    list = shop.stock.map(s => stockEntry(cat && !s.proficiencia ? { ...s, proficiencia: cat.get(s.uuid) ?? '' } : s));
  } else list = await getShopCatalog();
  return list.filter(e => shopSells(shop, e.category));
}

/** Entrada de vitrine a partir de um item (documento de compêndio ou do mundo). */
export function toStock(doc) {
  const world = !doc.pack;
  const folder = doc.folder?.id ?? doc.folder ?? '';
  const kind = !doc.pack ? '' : magicFolderIds(doc.compendium).has(folder) ? 'magicos' : serviceFolderIds(doc.compendium).has(folder) ? 'servicos'
    : packKind(doc.pack, doc.compendium?.metadata?.label ?? '') || (looksMagic(doc) ? 'magicos' : '');
  const data = world ? (() => { const d = doc.toObject(); delete d._id; delete d.folder; delete d.ownership; d.flags ??= {}; return d; })() : null;
  return { uuid: doc.uuid, name: doc.name, img: doc.img, price: Number(doc.system?.preco) || 0, type: doc.type, tipo: doc.system?.tipo ?? '', proficiencia: doc.system?.proficiencia ?? '', pack: kind, data };
}

/* ---------- magias ---------- */

/** Magias que a loja faz como pergaminho ou poção (registros do catálogo), até o círculo da loja. */
export async function shopSpells(shop = getShop()) {
  if (!sellsSpells(shop)) return [];
  const { spells } = await getSpellCatalog();
  return spells.filter(s => (s.circle ?? 1) <= shop.spellCircle);
}

/** Oferta de uma magia do catálogo pelo UUID. */
export async function spellOfferFor(uuid, kind, chosen = {}) {
  const s = (await getSpellCatalog()).byUuid.get(uuid);
  return s ? spellOffer(catalogSpell(s), kind, chosen) : null;
}

/** Entradas de vitrine das magias que estão no balcão (`cart.spell`: { chave: { uuid, kind, chosen } }). */
export async function spellGoods(cart, shop = getShop()) {
  const metas = Object.entries(cart?.spell ?? {}).filter(([key]) => cart.buy?.[key]);
  if (!metas.length || !sellsSpells(shop)) return [];
  const out = [];
  for (const [, m] of metas) {
    const o = await spellOfferFor(m.uuid, m.kind, m.chosen);
    if (o && o.circle <= shop.spellCircle) out.push(o);
  }
  return out;
}

/** Põe uma magia no balcão. Devolve a chave. */
export async function addSpellToCart(cart, uuid, kind, chosen = {}, qty = 1) {
  const o = await spellOfferFor(uuid, kind, chosen);
  if (!o) return null;
  cart.spell ??= {};
  cart.spell[o.uuid] = o.spell;
  cart.buy[o.uuid] = (cart.buy[o.uuid] ?? 0) + qty;
  return o.uuid;
}

/* ---------- itens superiores e encantados ---------- */

const forjaActions = () => import('../fabricacao/forja-actions.js');

/** Nome do encanto pela lista do sistema (precisa do CONFIG). */
export async function enchantNamer(cat) {
  const { enchantLabel } = await forjaActions();
  return k => enchantLabel(cat, k);
}

/** Entradas de vitrine dos itens superiores no balcão (`cart.forge`: { chave: { uuid, pick } }), a partir de `goods`. */
export async function forgeGoods(cart, goods, shop = getShop()) {
  const out = [];
  if (!shop.superior) return out;
  for (const [key, m] of Object.entries(cart?.forge ?? {})) {
    if (!cart.buy?.[key]) continue;
    const base = goods.find(g => g.uuid === m.uuid);
    if (!base) continue;
    const cat = forgeCategory({ type: base.type, system: { tipo: base.tipo, proficiencia: base.proficiencia } });
    const label = await enchantNamer(cat);
    if (shopForgeProblems(shop, cat, m.pick, { label }).length) continue;
    const o = forgeOffer(base, m.pick, { label });
    if (o) out.push(o);
  }
  return out;
}

/** Põe no balcão um item da vitrine com melhorias e encantos. Devolve a chave, ou null se a loja não aceita. */
export async function addForgeToCart(cart, entry, pick, shop = getShop()) {
  const o = forgeOffer(entry, pick);
  if (!o || !shop.superior || shopForgeProblems(shop, o.forge.cat, pick).length) return null;
  cart.forge ??= {};
  cart.forge[o.uuid] = { uuid: entry.uuid, pick: o.forge.pick };
  cart.buy[o.uuid] = (cart.buy[o.uuid] ?? 0) + 1;
  return o.uuid;
}

/** Itens da ficha que a loja aprimora: [{ item, cat, state, basePrice }]. */
export async function upgradeable(actor) {
  const { sheetForgeables, baseItemPrice, isSpecificMagic } = await forjaActions();
  return sheetForgeables(actor).map(item => ({ item, cat: forgeCategory(item), state: currentUpgrades(item), basePrice: baseItemPrice(item), specific: isSpecificMagic(item) }));
}

/** Oferta de aprimoramento de um item da ficha: entrada de vitrine com `upgrade`, ou null. */
export async function upgradeOffer(actor, itemId, add, shop = getShop()) {
  const { baseItemPrice, isSpecificMagic } = await forjaActions();
  const item = actor?.items?.get(itemId);
  const cat = forgeCategory(item);
  if (!item || !cat || !shop.superior) return null;
  const q = upgradeQuote({ cat, before: currentUpgrades(item), add, basePrice: baseItemPrice(item) });
  if (!q) return null;
  const label = await enchantNamer(cat);
  const problems = shopForgeProblems(shop, cat, q.after, { label });
  if (q.after.enchants.length > q.before.enchants.length && isSpecificMagic(item)) problems.push('Itens mágicos específicos não recebem encantos.');
  if (problems.length) return { problems };
  const newOnes = { upgrades: q.after.upgrades.filter(k => !q.before.upgrades.includes(k)), material: q.after.material !== q.before.material ? q.after.material : '', enchants: q.after.enchants.filter(k => !q.before.enchants.includes(k)) };
  return {
    uuid: upgradeKey(item.id, newOnes), name: `Aprimorar ${item.name}: ${pickLabel(cat, newOnes, { label })}`, img: item.img, price: q.diff, qty: 1,
    category: 'aprimorar', mundane: !q.after.enchants.length, upgrade: { itemId: item.id, ...q, add: newOnes }, problems: []
  };
}

/** Entradas de vitrine dos aprimoramentos no balcão (`cart.upgrade`: { chave: { itemId, add } }). */
export async function upgradeGoods(actor, cart, shop = getShop()) {
  const out = [];
  for (const [key, m] of Object.entries(cart?.upgrade ?? {})) {
    if (!cart.buy?.[key]) continue;
    const o = await upgradeOffer(actor, m.itemId, m.add, shop);
    if (o && !o.problems.length) out.push({ ...o, uuid: key });
  }
  return out;
}

/** Põe um aprimoramento no balcão. Devolve { key } ou { problems }. */
export async function addUpgradeToCart(actor, cart, itemId, add, shop = getShop()) {
  const o = await upgradeOffer(actor, itemId, add, shop);
  if (!o) return { problems: ['Nada a aprimorar.'] };
  if (o.problems.length) return { problems: o.problems };
  cart.upgrade ??= {};
  cart.upgrade[o.uuid] = { itemId, add: o.upgrade.add };
  cart.buy[o.uuid] = 1;
  return { key: o.uuid };
}

/** Tudo o que pode estar no balcão além da vitrine: magias, itens superiores e aprimoramentos. */
export async function extraGoods(actor, cart, goods, shop = getShop()) {
  return [...await spellGoods(cart, shop), ...await forgeGoods(cart, goods, shop), ...(actor ? await upgradeGoods(actor, cart, shop) : [])];
}

/* ---------- ficha ---------- */

/**
 * Construções que mexem em preço e valem para o personagem: { bazar, forjaria, emporio, sources: [nomes] }.
 * Negócios: ativos do negócio que o personagem aproveita (dono ou grupo). Domínios: construção cujo beneficiário é ele
 * (indicado ou, sem indicação, o regente).
 */
export function priceStructures(actor) {
  const out = { bazar: false, forjaria: false, emporio: false, sources: [] };
  if (!actor) return out;
  try {
    for (const b of businessesFor(actor)) {
      const ids = activeAssets(b).map(a => a.id);
      for (const k of ['bazar', 'forjaria']) if (ids.includes(k)) { out[k] = true; out.sources.push(`${k === 'bazar' ? 'Bazar' : 'Forjaria'} (negócio ${b.name})`); }
    }
    for (const d of getDomains()) {
      for (const k of ['bazar', 'emporio']) {
        if (d.buildings?.includes(k) && beneficiaryOf(d, k) === actor.id) { out[k] = true; out.sources.push(`${k === 'bazar' ? 'Bazar' : 'Empório'} (domínio ${d.name})`); }
      }
    }
  } catch (err) { console.warn('[T20 Toolkit] Loja: não consegui ler negócios e domínios.', err); }
  return out;
}

/**
 * O que a janela precisa da ficha. `deal`: o que o jogador marcou no balcão ({ contactsActive, smokestoneActive,
 * principadoActive, quebraGalho, nato }); o templo vem da loja.
 */
export function traderInfo(actor, deal = {}, shop = getShop()) {
  const dipl = sheetSkills(actor).find(s => s.key === 'dipl') ?? { key: 'dipl', label: 'Diplomacia', value: 0 };
  const det = actor?.system?.detalhes ?? {};
  const origin = [det.origem, ...[...(actor?.items ?? [])].filter(i => i.type === 'origem').map(i => i.name)].filter(Boolean).join(' ');
  const structures = priceStructures(actor);
  const perks = traderPerks(actorPowers(actor).map(p => p.name), { ...deal, origin, god: det.divindade ?? '', temple: shop?.temple ?? '', structures });
  const coins = coinsOf(actor);
  return { coins, money: totalTC(coins), dipl, perks, structures, offended: offendedUntil(actor) };
}

/** Até quando o negociante está ofendido com o personagem (segundos do mundo), ou 0. */
export function offendedUntil(actor, shop = getShop()) {
  const f = actor?.getFlag?.(MODULE_ID, 'loja')?.offended;
  if (!f || f.shop !== shop.name) return 0;
  const now = game.time?.worldTime ?? 0;
  return Number(f.until) > now ? Number(f.until) : 0;
}

/** Itens da ficha que dá para vender: físicos, com preço e quantidade (os usados do Quebra-galho não se revendem). [{ item, category, units, price, pack, unitTC }]. */
export function sellable(actor, shop = getShop()) {
  return [...(actor?.items ?? [])].filter(i => PHYSICAL_TYPES.includes(i.type) && !i.flags?.[MODULE_ID]?.bought?.used).map(item => {
    const { category } = classifyItem(item);
    const u = sellUnits(item, category);
    return { item, category, ...u, unitTC: sellUnitTC(u.price, shop), equipped: !!item.system?.equipado };
  }).filter(r => r.price > 0 && r.units > 0)
    .sort((a, b) => a.item.name.localeCompare(b.item.name, 'pt-BR'));
}

/* ---------- barganha ---------- */

/**
 * Teste de Diplomacia oposto pela Vontade do negociante. Rola os dois, posta no chat e, se o personagem falhar por 5
 * ou mais, marca o negociante como ofendido por uma semana. Devolve o resultado de `barganhaResult` (+ totais), ou null.
 */
export async function rollBarganha(actor, { extra = 0, shop = getShop() } = {}) {
  if (!shop.barganha) { ui.notifications.warn(`${shop.name} não baixa os preços.`); return null; }
  const dipl = sheetSkills(actor).find(s => s.key === 'dipl') ?? { label: 'Diplomacia', value: 0 };
  const bonus = (Number(dipl.value) || 0) + (Number(extra) || 0);
  const mine = await new Roll(`1d20 + ${bonus}`).evaluate();
  const theirs = await new Roll(`1d20 + ${shop.will}`).evaluate();
  const r = barganhaResult({ total: mine.total, bonus, willTotal: theirs.total, willBonus: shop.will, intense: shop.intense });
  const text = r.pct ? `preço ${r.pct}% a seu favor` : r.offended ? 'negociante ofendido' : r.cheated ? 'enganado: o que comprar aqui não tem valor real' : 'sem mudança';
  await mine.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'loja', title: `Barganha com ${shop.name}`, result: `Diplomacia ${mine.total} contra Vontade ${theirs.total}: ${text}`, tone: r.pct ? 'success' : r.offended || r.cheated ? 'error' : 'info' }) });
  if (r.offended) await actor.setFlag(MODULE_ID, 'loja', { offended: { shop: shop.name, until: (game.time?.worldTime ?? 0) + OFFENDED_SECONDS } });
  return { ...r, total: mine.total, willTotal: theirs.total };
}

/**
 * Teste de Diplomacia CD 20 de Membro do Principado ou Negociante Nato. Posta no chat.
 * Devolve { total, ok, pct } (pct: % de venda do Negociante Nato), ou null.
 */
export async function rollPerkTest(actor, kind, { shop = getShop() } = {}) {
  const dipl = sheetSkills(actor).find(s => s.key === 'dipl') ?? { value: 0 };
  const roll = await new Roll(`1d20 + ${Number(dipl.value) || 0}`).evaluate();
  const ok = roll.total >= 20;
  const pct = kind === 'nato' ? natoPct(roll.total) : 0;
  const title = kind === 'nato' ? 'Negociante Nato' : 'Membro do Principado';
  const result = kind === 'nato'
    ? (ok ? `Diplomacia ${roll.total} contra CD 20: vende por ${pct}% do preço nesta comunidade` : `Diplomacia ${roll.total} contra CD 20: sem efeito`)
    : (ok ? `Diplomacia ${roll.total} contra CD 20: 10% de desconto nesta cidade (soma com barganha)` : `Diplomacia ${roll.total} contra CD 20: sem desconto`);
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'loja', title: `${title} em ${shop.name}`, result, tone: ok ? 'success' : 'info' }) });
  return { total: roll.total, ok, pct };
}

const searchKey = entry => String(entry.uuid).replace(/[^\w-]/g, '_');
/** O item raro já foi procurado nesta aventura? true (achou), false (não há), número (achou com esse ajuste em %, em Vectora) ou null. */
export const searched = (actor, entry) => actor?.flags?.[MODULE_ID]?.aventura?.procura?.[searchKey(entry)] ?? null;

/**
 * Procura um item raro (Atlas de Arton p. 169): Investigação contra a CD, 1d4+1 horas. O resultado vale até o fim da
 * aventura. Devolve true se o item está à venda. Com setor de Vectora, veja `searchVectora`.
 */
export async function searchItem(actor, entry, shop = getShop()) {
  if (shop.sector) return searchVectora(actor, entry, shop);
  const cd = searchDC(entry), known = searched(actor, entry);
  if (!cd || known !== null) return !cd || known !== false;
  const roll = await actor.rollPericia('inve', { message: false, event: { shiftKey: false } });
  if (!roll) return false;
  const ok = roll.total >= cd, hours = (await new Roll('1d4 + 1').evaluate()).total;
  await actor.update({ [`flags.${MODULE_ID}.aventura.procura.${searchKey(entry)}`]: ok });
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'loja', title: `Procurar ${entry.name}`, result: `Investigação CD ${cd}, ${hours} horas: ${ok ? 'achou' : 'não há nesta aventura'}`, tone: ok ? 'success' : 'error' }) });
  return ok;
}

/**
 * Procura em Vectora (Uma Visita a Vectora p. 9): Investigação com o bônus do setor. Quem acha recebe um ajuste de preço de
 * (1d10 − 4) × 10%; quem falha, ou não gosta do preço, gasta outra ação e procura de novo.
 */
async function searchVectora(actor, entry, shop) {
  const cd = searchDC(entry, shop.sector), known = searched(actor, entry);
  if (!cd) return true;
  if (typeof known === 'number') {
    const keep = await toolkitDialog().confirm({ window: { title: entry.name }, content: `<p>Já achou, com ${known >= 0 ? '+' : ''}${known}% no preço. Fica com esse preço? Não: gasta outra ação de exploração e procura de novo.</p>`, rejectClose: false });
    if (keep === null) return false;
    if (keep) return true;
  }
  const bonus = sectorBonus(shop.sector, entry);
  const roll = await actor.rollPericia('inve', { message: false, event: { shiftKey: false } });
  if (!roll) return false;
  const total = roll.total + bonus, ok = total >= cd;
  const die = priceDie(total, cd), pct = ok ? pricePct((await new Roll(`1d${die}`).evaluate()).total) : null;
  await actor.update({ [`flags.${MODULE_ID}.aventura.procura.${searchKey(entry)}`]: pct });
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'loja', title: `Procurar ${entry.name}`, result: `Investigação ${total}${bonus ? ` (${bonus > 0 ? '+' : ''}${bonus} do setor)` : ''} contra CD ${cd}: ${ok ? `achou, ${pct >= 0 ? '+' : ''}${pct}% no preço (1d${die})` : 'não achou; pode gastar outra ação'}`, tone: ok ? 'success' : 'error' }) });
  return ok;
}

/** Ajuste em % do preço que o personagem achou em Vectora para `entry` (0 fora de lá). */
export function foundPct(actor, entry, shop = getShop()) {
  const known = shop.search && shop.sector ? searched(actor, entry) : null;
  return typeof known === 'number' ? known : 0;
}

/** Mestre: desfaz a ofensa. */
export const forgive = actor => actor.unsetFlag(MODULE_ID, 'loja');

/* ---------- balcão ---------- */

/**
 * Linhas do balcão prontas para `settle`.
 * `cart`: { buy: { uuid: qty }, sell: { itemId: qty } }; `goods`: de `shopGoods`.
 */
export function cartLines(actor, cart, goods, shop = getShop()) {
  const lines = [];
  for (const [uuid, qty] of Object.entries(cart.buy ?? {})) {
    const g = goods.find(x => x.uuid === uuid);
    if (g && qty > 0) lines.push({ side: 'buy', uuid, name: g.name, img: g.img, qty: g.upgrade ? 1 : qty, unitTC: Math.ceil(buyUnitTC(g.price, shop) * (100 + foundPct(actor, g, shop)) / 100), mundane: g.mundane, ...buyTags(g), pack: g.qty, entry: g, ...(g.upgrade ? { max: 1 } : {}) });
  }
  const mine = sellable(actor, shop);
  for (const [id, qty] of Object.entries(cart.sell ?? {})) {
    const s = mine.find(x => x.item.id === id);
    if (!s || !(qty > 0)) continue;
    const st = currentUpgrades(s.item);
    const special = st.upgrades.length > 0 || st.enchants.length > 0 || !!st.material;
    const plain = !special && !['magicos', 'pocoes'].includes(s.category);
    const superior = (st.upgrades.length > 0 || !!st.material) && !st.enchants.length && s.category !== 'magicos';
    lines.push({ side: 'sell', id, name: s.item.name, img: s.item.img, qty: Math.min(qty, s.units), unitTC: s.unitTC, listTC: toTC(s.price), plain, superior, pack: s.pack, max: s.units });
  }
  return lines;
}

/** Dados do item comprado, com a quantidade do pacote vezes `qty`. */
async function boughtData(line) {
  let data;
  if (line.entry?.spell) data = await spellItemData(line.entry);
  else if (line.entry?.forge) data = await forgedItemData(line.entry);
  else if (line.entry?.data) data = foundry.utils.deepClone(line.entry.data);
  else {
    const doc = await fromUuid(line.uuid);
    if (!doc) throw new Error(`Não encontrei ${line.name} no compêndio.`);
    data = game.items.fromCompendium(doc);
  }
  delete data._id;
  foundry.utils.setProperty(data, 'system.qtd', Math.max(1, Number(data.system?.qtd) || 1) * line.qty);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.bought`, { shop: getShop().name, ...(line.used ? { used: true } : {}) });
  return data;
}

/** Pergaminho ou poção pronto, feito pela Fabricação a partir da magia do compêndio, marcado como comprado. */
async function spellItemData(entry) {
  const { magicRecipe } = await import('../fabricacao/fabricacao-rules.js');
  const { magicItemData } = await import('../fabricacao/fabricacao-actions.js');
  const doc = await fromUuid(entry.spell.uuid);
  if (!doc) throw new Error(`Não encontrei a magia de ${entry.name}.`);
  const recipe = magicRecipe(doc, entry.spell.kind, { chosen: entry.spell.chosen });
  const data = magicItemData(doc, recipe, { units: 1 });
  const crafted = data.flags?.[MODULE_ID]?.crafted ?? {};
  data.flags[MODULE_ID] = { magicBought: { kind: crafted.kind, spell: crafted.spell, pm: crafted.pm, augments: crafted.augments } };
  return data;
}

/** Item da vitrine com as melhorias, o material e os encantos gravados como a Forja grava (preço base na flag). */
async function forgedItemData(entry) {
  const f = entry.forge;
  let data;
  if (entry.data) data = foundry.utils.deepClone(entry.data);
  else {
    const doc = await fromUuid(f.uuid);
    if (!doc) throw new Error(`Não encontrei ${entry.name} no compêndio.`);
    data = game.items.fromCompendium(doc);
  }
  foundry.utils.setProperty(data, 'system.upgrades', { ...(data.system?.upgrades ?? {}), ...upgradeFields(f.pick) });
  foundry.utils.setProperty(data, 'system.preco', f.price);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.basePrice`, f.basePrice);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.shopForged`, true);
  return data;
}

/** Item igual já na ficha para empilhar: consumíveis e tesouros de mesmo nome, que não foram fabricados. */
const stackTarget = (actor, data) => (['consumivel', 'tesouro'].includes(data.type) && !data.flags?.[MODULE_ID]?.shopForged
  ? [...actor.items].find(i => i.type === data.type && i.name === data.name && !i.flags?.[MODULE_ID]?.crafted
    && (i.flags?.[MODULE_ID]?.magicBought?.augments ?? '') === (data.flags?.[MODULE_ID]?.magicBought?.augments ?? '')
    && !!i.flags?.[MODULE_ID]?.bought?.used === !!data.flags?.[MODULE_ID]?.bought?.used) ?? null
  : null);

/**
 * Fecha o negócio: confere o dinheiro, ajusta as moedas (troco em prata e cobre), entrega os itens comprados e tira
 * os vendidos. Com o troco realista (Regras da mesa), as moedas entregues e o troco seguem o limiar de ouro.
 * Devolve { result, before, after, paid, change } ou null.
 */
export async function checkout(actor, cart, { barganha = 0, shop = getShop(), goods = null, ...deal } = {}) {
  if (!actor?.isOwner) { ui.notifications.warn('Você não pode alterar esta ficha.'); return null; }
  if (offendedUntil(actor, shop) && !game.user.isGM) { ui.notifications.warn(`${shop.name} não quer negociar com ${actor.name}.`); return null; }
  goods ??= await shopGoods(shop);
  goods = [...goods, ...await extraGoods(actor, cart, goods, shop)];
  const lines = cartLines(actor, cart, goods, shop);
  if (!lines.length) { ui.notifications.info('O balcão está vazio.'); return null; }
  const perks = traderInfo(actor, deal, shop).perks;
  const result = settle(lines, { barganha, perks, buyAdj: deal.buyAdj, sellAdj: deal.sellAdj });
  const before = coinsOf(actor);
  let after, paid = null, change = null;
  if (result.net > 0) {
    const r = settlePay(before, result.net);
    if (!r) { ui.notifications.warn(`Dinheiro insuficiente: faltam ${formatTC(result.net - totalTC(before))}.`); return null; }
    ({ coins: after, paid, change } = r);
  } else after = settleReceive(before, -result.net);

  // Itens primeiro (se algo falhar, o dinheiro não muda).
  const create = [];
  const upgrades = result.lines.filter(x => x.side === 'buy' && x.entry?.upgrade);
  for (const l of result.lines.filter(x => x.side === 'buy' && !x.entry?.upgrade)) {
    const data = await boughtData(l);
    const existing = stackTarget(actor, data);
    if (existing) await existing.update({ 'system.qtd': (Number(existing.system?.qtd) || 0) + data.system.qtd });
    else create.push(data);
  }
  const created = create.length ? await actor.createEmbeddedDocuments('Item', create) : [];
  if (created.some(i => i.flags?.[MODULE_ID]?.shopForged)) {
    const { addUpgradeEffects } = await forjaActions();
    for (const item of created.filter(i => i.flags?.[MODULE_ID]?.shopForged)) {
      const st = currentUpgrades(item);
      await addUpgradeEffects(item, [...st.upgrades, ...st.enchants]);
    }
  }
  if (upgrades.length) {
    const { applyForge } = await forjaActions();
    for (const l of upgrades) {
      const u = l.entry.upgrade;
      const item = actor.items.get(u.itemId);
      if (item) await applyForge(item, { before: u.before, after: u.after, price: u.price, basePrice: u.basePrice, actorName: shop.name });
    }
  }
  const remove = [];
  for (const l of result.lines.filter(x => x.side === 'sell')) {
    const item = actor.items.get(l.id);
    if (!item) continue;
    const left = (Number(item.system?.qtd) || 0) - l.qty * l.pack;
    if (left > 0) await item.update({ 'system.qtd': left });
    else remove.push(item.id);
  }
  if (remove.length) await actor.deleteEmbeddedDocuments('Item', remove);
  await actor.update({ 'system.dinheiro.tc': after.tc, 'system.dinheiro.tp': after.tp, 'system.dinheiro.to': after.to }, { [MONEY_OPTION]: true });

  const delta = paid ? { paid, got: change } : coinDelta(before, after);
  const coinsText = c => (c.to || c.tp || c.tc ? formatCoins(c) : 'nenhum');
  const fmt = l => `${l.qty > 1 || l.pack > 1 ? `${l.qty * (l.side === 'buy' ? Math.max(1, l.entry?.qty ?? 1) : l.pack)}× ` : ''}${l.name}`;
  const note = l => `${formatTC(l.total)}${l.pct ? ` (${lineAdjText(l)})` : ''}${l.used ? ' · usado, não revende' : ''}`;
  await postCard(actor, {
    tool: 'loja', tone: 'success', title: result.net > 0 ? 'Compra feita' : result.buy ? 'Troca feita' : 'Venda feita', subtitle: `${actor.name} · ${shop.name}`,
    rows: [
      ...(result.buy ? [['Compras', formatTC(result.buy)]] : []),
      ...(result.sell ? [['Vendas', formatTC(result.sell)]] : []),
      [result.net > 0 ? 'Pagou' : 'Recebeu', formatTC(Math.abs(result.net))],
      ...(result.net > 0 ? [['Moedas entregues', coinsText(delta.paid)], ['Troco', coinsText(delta.got)]] : []),
      ['Bolsa agora', formatCoins(after)]
    ],
    items: result.lines.map(l => ({ name: `${l.side === 'sell' ? 'Vendeu' : 'Comprou'} ${fmt(l)}`, img: l.img, note: note(l) }))
  });
  if (result.buy) Hooks.callAll('t20Toolkit.purchase', { actor, tc: result.buy });
  return { result, before, after, paid, change };
}

export { CATEGORY };
