/**
 * Melhorias e encantos no item — regras (funções puras).
 *
 * Preço (JdA p. 164–167 e 334): o item superior custa o preço base mais T$ 300 / 3.000 / 9.000 / 18.000 pelas
 * melhorias (Tabela 3-7), mais o preço do material especial (Tabela 3-9); o encantado soma T$ 18.000 / 36.000 / 72.000
 * pelos encantos (Tabela 8-7). O sistema não guarda o preço base: o Toolkit o deduz do preço atual na primeira mudança
 * e o guarda em `flags.t20-toolkit.basePrice`.
 *
 * Homebrew do mestre: melhorias e encantos próprios entram nas listas da aba de melhorias do sistema
 * (CONFIG.T20.weaponUpgrades etc.) e, quando têm bônus, nos efeitos automáticos (CONFIG.T20.upgrades), que o
 * sistema cria quando a automação de melhorias do item está ligada.
 */
import {
  forgeQuote, currentUpgrades, materialPrice, MATERIALS, UPGRADE_PRICE, UPGRADE_DC, ENCHANT_PRICE, ENCHANT_DC, ENCHANT_PM,
  ENCHANT_TIER, MAX_UPGRADES, MAX_ENCHANTS
} from '../fabricacao/forja-rules.js';
import { ITEM_TARGETS, ID_PREFIX } from '../homebrew/homebrew-rules.js';

export const BOOK = 'JdA p. 164–167 e 334';
export const UPGRADE_SLOTS = Object.freeze(['melhoria1', 'melhoria2', 'melhoria3', 'melhoria4', 'material', 'encanto1', 'encanto2', 'encanto3']);

/* ---------- preço ---------- */

/** Estado { upgrades, material, enchants } de um objeto system.upgrades. */
export const stateOf = upgrades => currentUpgrades({ system: { upgrades: upgrades ?? {} } });

/** Preço só das melhorias, do material e dos encantos. */
export const extrasPrice = (cat, state) => forgeQuote({ basePrice: 0, cat, after: state ?? {} }).price;

/** A mudança (achatada: 'system.upgrades.melhoria1') mexe nas melhorias? */
export const touchesUpgrades = flat => Object.keys(flat ?? {}).some(k => k === 'system.upgrades' || k.startsWith('system.upgrades.'));

/** system.upgrades depois da mudança achatada. */
export function mergedUpgrades(current = {}, flat = {}) {
  const out = { ...current };
  for (const [k, v] of Object.entries(flat)) {
    if (k === 'system.upgrades' && v && typeof v === 'object') Object.assign(out, v);
    else if (k.startsWith('system.upgrades.')) out[k.slice('system.upgrades.'.length)] = v ?? '';
  }
  return out;
}

const validBase = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;

/** Preço base: o guardado, ou o preço atual menos o que as melhorias de agora custam. */
export function basePriceFrom({ cat, price, base = null, state }) {
  if (validBase(base)) return Number(base);
  return Math.max(0, (Number(price) || 0) - extrasPrice(cat, state));
}

/** Preço novo depois de trocar as melhorias: { base, price, changed }. */
export function repriceUpgrades({ cat, price, base = null, before, after }) {
  if (!cat) return null;
  const b = basePriceFrom({ cat, price, base, state: before });
  const next = b + extrasPrice(cat, after);
  return { base: b, price: next, changed: next !== (Number(price) || 0) };
}

/**
 * Quadro de preço da aba: linhas { key, label, value }, total, CD extra de fabricação, PM sacrificados e categoria
 * do item mágico.
 */
export function priceBreakdown({ cat, base = 0, state, label = k => k }) {
  const st = { upgrades: state?.upgrades ?? [], material: state?.material ?? '', enchants: state?.enchants ?? [] };
  const n = Math.min(MAX_UPGRADES, st.upgrades.length);
  const m = Math.min(MAX_ENCHANTS, st.enchants.length);
  const rows = [{ key: 'base', label: 'Preço base', value: Number(base) || 0 }];
  if (st.upgrades.length) {
    rows.push({ key: 'upgrades', label: `${st.upgrades.length} melhoria${st.upgrades.length > 1 ? 's' : ''}${st.upgrades.length > MAX_UPGRADES ? ` (só ${MAX_UPGRADES} contam)` : ''}`, value: UPGRADE_PRICE[n] });
  }
  if (st.material) {
    const price = materialPrice(st.material, cat);
    rows.push({ key: 'material', label: `Material: ${MATERIALS[st.material]?.label ?? label(st.material)}${price === null ? ' (não serve neste item)' : ''}`, value: price ?? 0 });
  }
  if (m) rows.push({ key: 'enchants', label: `${m} encanto${m > 1 ? 's' : ''} (item mágico ${ENCHANT_TIER[m]})`, value: ENCHANT_PRICE[m] });
  const total = rows.reduce((s, r) => s + r.value, 0);
  return { rows, total, dc: UPGRADE_DC[n] + ENCHANT_DC[m], pm: ENCHANT_PM[m], tier: ENCHANT_TIER[m] };
}

/* ---------- homebrew nas listas do sistema ---------- */

/** Listas de nomes da aba (CONFIG.T20.<lista>) por tipo de item do homebrew. */
export const SYSTEM_LISTS = Object.freeze({
  melhorias: Object.freeze({ arma: 'weaponUpgrades', armadura: 'armorUpgrades', escudo: 'shieldUpgrades', esoterico: 'esotericUpgrades', ferramenta: 'toolUpgrades' }),
  encantos: Object.freeze({ arma: 'weaponEnchantments', armadura: 'armorEnchantments', escudo: 'shieldEnchantments' })
});
/** Onde ficam os efeitos automáticos (CONFIG.T20.upgrades) e o estado (status) de cada tipo. */
const EFFECT_SLOTS = Object.freeze({
  arma: [['weapon'], ['ammo']], armadura: [['armor', 'leve'], ['armor', 'pesada']], escudo: [['armor', 'escudo']],
  esoterico: [['esoteric']], ferramenta: [['tools']]
});
const STATUS_SLOTS = Object.freeze({ arma: ['weapon', 'ammo'], armadura: ['armor'], escudo: ['armor'], esoterico: ['esoteric'], ferramenta: ['tools'] });
/** Categorias da Forja (forja-rules CATEGORIES) por tipo do homebrew. */
export const FORGE_CATS = Object.freeze({
  arma: ['arma', 'municao'], armadura: ['leve', 'pesada'], escudo: ['escudo'], esoterico: ['esoterico'], ferramenta: ['ferramenta', 'traje']
});

/**
 * Efeito automático de uma melhoria ou encanto do mestre para um tipo de item, no formato de CONFIG.T20.upgrades.
 * Arma: só os bônus da arma, "no uso" (como Certeira). Os outros: só os bônus da ficha, transferidos ao personagem.
 * null se não há bônus que sirvam.
 */
export function homebrewEffect(entry, cat) {
  const weapon = cat === 'arma';
  const changes = (entry?.bonuses ?? []).filter(b => ITEM_TARGETS[b.target] && !!ITEM_TARGETS[b.target].weapon === weapon)
    .map(b => ({ key: ITEM_TARGETS[b.target].key(b.skill), value: String((ITEM_TARGETS[b.target].sign ?? 1) * b.value), mode: 2, priority: 0 }));
  if (!changes.length) return null;
  return {
    name: entry.name, description: entry.reminder || entry.short || '', tint: '#FFFFFF', changes,
    flags: { tormenta20: { onuse: weapon, durationScene: false, upgrade: entry.id, self: weapon } },
    disabled: false, transfer: !weapon
  };
}

const dig = (obj, path) => path.reduce((o, k) => (o ? (o[k] ??= {}) : null), obj);
const dropHomebrew = obj => { if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) if (k.startsWith(ID_PREFIX)) delete obj[k]; };

/**
 * Põe as melhorias e encantos do mestre em CONFIG.T20 (objeto passado), tirando antes os que já estavam.
 * Devolve a lista para a Forja: [{ key, label, cats, note }].
 */
export function applyItemHomebrew(T20, { melhorias = [], encantos = [] } = {}) {
  if (!T20 || typeof T20 !== 'object') return [];
  for (const kind of Object.values(SYSTEM_LISTS)) for (const list of Object.values(kind)) {
    if (!list) continue;
    dropHomebrew(T20[list]);
    dropHomebrew(T20[`${list}Tooltips`]);
  }
  const U = T20.upgrades;
  if (U) for (const paths of Object.values(EFFECT_SLOTS)) for (const p of paths) { dropHomebrew(dig(U, p)); }
  if (U) for (const names of Object.values(STATUS_SLOTS)) for (const n of names) dropHomebrew(U[n]?.status);

  const forge = [];
  const add = (kind, e) => {
    for (const cat of e.cats) {
      const list = SYSTEM_LISTS[kind][cat];
      if (!list) continue;
      (T20[list] ??= {})[e.id] = e.name;
      (T20[`${list}Tooltips`] ??= {})[e.id] = [e.short, e.reminder].filter(Boolean).join(' — ');
      if (!U) continue;
      const effect = homebrewEffect(e, cat);
      if (effect) for (const p of EFFECT_SLOTS[cat]) dig(U, p)[e.id] = effect;
      for (const n of STATUS_SLOTS[cat]) if (U[n]) (U[n].status ??= {})[e.id] = effect ? 'DONE' : 'MANUAL';
    }
  };
  for (const e of melhorias) {
    add('melhorias', e);
    forge.push({ key: e.id, label: e.name, cats: e.cats.flatMap(c => FORGE_CATS[c] ?? []), note: e.reminder || e.short || '' });
  }
  for (const e of encantos) add('encantos', e);
  return forge;
}
