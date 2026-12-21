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
import { COMPENDIUM_PREFIX, resolveRequires } from './compendio-rules.js';

export const BOOK = 'JdA p. 164–167 e 334';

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
/** Categorias da Forja para os encantos que só a Forja conhece (esotéricos e acessórios, Heróis de Arton p. 260 e 262). */
export const FORGE_ENCHANT_CATS = Object.freeze({ esoterico: ['esoterico'], acessorio: ['ferramenta', 'traje'] });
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

/* ---------- melhorias e encantos dos compêndios (Biblioteca de Arton) ---------- */

/**
 * Põe as melhorias e encantos lidos dos compêndios (compendio-rules.js, parseCompendiumAugment) nas listas da aba de
 * melhorias do sistema (CONFIG.T20, objeto passado), tirando antes os que já estavam. Sem efeito automático (lembrete).
 * Resolve os pré-requisitos pelos nomes das opções da mesma lista. `loc` traduz os rótulos do sistema.
 * Devolve { forge: [{ key, label, cats, note, req, compendium }], forgeEnchants: [{ key, label, cats, note }],
 * enchantRequires: { [key]: req } }. `forgeEnchants`: encantos de esotéricos e acessórios, que não têm lista no sistema.
 */
export function applyCompendiumAugments(T20, entries = [], loc = v => String(v ?? '')) {
  const out = { forge: [], forgeEnchants: [], enchantRequires: {} };
  if (!T20 || typeof T20 !== 'object') return out;
  const drop = obj => { if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) if (k.startsWith(COMPENDIUM_PREFIX)) delete obj[k]; };
  for (const kind of Object.values(SYSTEM_LISTS)) for (const list of Object.values(kind)) { drop(T20[list]); drop(T20[`${list}Tooltips`]); }
  const U = T20.upgrades;
  if (U) for (const names of Object.values(STATUS_SLOTS)) for (const n of names) drop(U[n]?.status);
  const seen = new Set();
  const list = entries.filter(e => e && !seen.has(e.id) && seen.add(e.id));
  for (const e of list) for (const cat of e.cats) {
    const name = SYSTEM_LISTS[e.kind]?.[cat];
    if (!name) continue;
    (T20[name] ??= {})[e.id] = e.name;
    (T20[`${name}Tooltips`] ??= {})[e.id] = [e.short, e.source].filter(Boolean).join(' — ');
    if (U) for (const n of STATUS_SLOTS[cat]) if (U[n]) (U[n].status ??= {})[e.id] = 'MANUAL';
  }
  for (const e of list) {
    const known = e.cats.flatMap(c => Object.entries(T20[SYSTEM_LISTS[e.kind]?.[c]] ?? {}).map(([key, label]) => ({ key, label: loc(label) })));
    const req = resolveRequires(e.requires, known);
    const pending = e.requires && !req ? ` Pré-requisito: ${e.requires.text} (confira à mão).` : '';
    if (pending) for (const cat of e.cats) { const t = T20[`${SYSTEM_LISTS[e.kind]?.[cat]}Tooltips`]; if (t?.[e.id] !== undefined) t[e.id] += pending; }
    if (e.kind === 'melhorias') out.forge.push({ key: e.id, label: e.name, cats: e.cats.flatMap(c => FORGE_CATS[c] ?? []), note: `${e.short}${pending}`, req, compendium: true });
    else {
      if (req) out.enchantRequires[e.id] = req;
      const cats = e.cats.flatMap(c => FORGE_ENCHANT_CATS[c] ?? []);
      if (cats.length) out.forgeEnchants.push({ key: e.id, label: e.name, cats, note: [e.short, e.source].filter(Boolean).join(' — ') + pending });
    }
  }
  return out;
}

/* ---------- encantos de bônus fixo (fase b) ---------- */

/**
 * Encantos com bônus fixo, pelas chaves do sistema (CONFIG.T20.weaponEnchantments / armorEnchantments; texto das dicas
 * do sistema 1.5.015, JdA p. 335–339). Na arma: ataque, dano e margem valem "no uso" da arma; dados de dano somam com
 * o tipo. Na armadura e no escudo: bônus na ficha de quem veste. Bônus por encantos não se acumulam (JdA p. 334): vale o
 * maior (Magnífica/Energética +4 com Formidável dá +4; Guardião +4 com Defensor dá +4). Bônus de melhorias e materiais somam.
 * O que depende de escolha, alvo ou gasto de PM fica para os botões no chat (fase c) ou como lembrete.
 */
export const WEAPON_ENCHANT_FX = Object.freeze({
  formidable: { ataque: 2, dano: 2 },
  magnificent: { ataque: 4, dano: 4 },
  energy: { ataque: 4 },
  keen: { keen: true },
  flaming: { dice: '1d6[fogo]' },
  frost: { dice: '1d6[frio]' },
  corrosive: { dice: '1d6[acido]' },
  shock: { dice: '1d6[eletricidade]' },
  sepulchral: { dice: '1d8[trevas]' },
  merciful: { dice: '1d8' },
  defending: { defesa: 2 }
});
const RD = (...types) => Object.fromEntries(types.map(t => [t, 10]));
export const ARMOR_ENCHANT_FX = Object.freeze({
  defending: { defesa: 2 },
  guardian: { defesa: 4 },
  acrobatic: { pericia: { acro: 5 } },
  shadow: { pericia: { furt: 5 } },
  protector: { resistencia: 2 },
  invulnerable: { rd: { dano: 5 }, rdEscudo: { dano: 2 } },
  blessed: { rd: RD('trevas') },
  caustic: { rd: RD('acido') },
  frost: { rd: RD('frio') },
  incandescent: { rd: RD('fogo') },
  lightning: { rd: RD('eletricidade') },
  opaque: { rd: RD('acido', 'eletricidade', 'fogo', 'frio') }
});

/** Encantos da lista que têm efeito automático nesta categoria. */
export function automatedEnchants(cat, enchants = []) {
  const table = cat === 'arma' || cat === 'municao' ? WEAPON_ENCHANT_FX : ['leve', 'pesada', 'escudo'].includes(cat) ? ARMOR_ENCHANT_FX : {};
  return enchants.filter(k => table[k]);
}

const maxOf = (list, k) => Math.max(0, ...list.map(fx => Number(fx[k]) || 0));
const change = (key, value, mode = 2) => ({ key, value: String(value), mode, priority: 0 });

/**
 * Mudanças dos encantos de um item: { use: [...] (no uso da arma), actor: [...] (em quem tem o item) }.
 * @param {string} cat  categoria da Forja
 * @param {string[]} enchants  chaves do sistema
 * @param {{ crit?: number }} o  crit: margem de ameaça da arma (system.criticoM), para Ameaçadora
 */
export function enchantChanges(cat, enchants = [], { crit = 20 } = {}) {
  const weapon = cat === 'arma' || cat === 'municao';
  const table = weapon ? WEAPON_ENCHANT_FX : ARMOR_ENCHANT_FX;
  const fx = automatedEnchants(cat, enchants).map(k => table[k]);
  const use = [];
  const actor = [];
  if (weapon) {
    const atk = maxOf(fx, 'ataque');
    const dmg = maxOf(fx, 'dano');
    if (atk) use.push(change('ataque', atk));
    if (dmg) use.push(change('dano', dmg));
    for (const f of fx) if (f.dice) use.push(change('dano', f.dice));
    const range = 21 - (Number(crit) || 20);
    if (fx.some(f => f.keen) && range > 0) use.push(change('criticoM', -range));
  }
  const def = maxOf(fx, 'defesa');
  if (def) actor.push(change('system.attributes.defesa.bonus', def));
  const res = maxOf(fx, 'resistencia');
  if (res) actor.push(change('system.modificadores.pericias.resistencia', res));
  const skills = {};
  for (const f of fx) for (const [s, v] of Object.entries(f.pericia ?? {})) skills[s] = Math.max(skills[s] ?? 0, v);
  for (const [s, v] of Object.entries(skills)) actor.push(change(`system.pericias.${s}.bonus`, v));
  const rd = {};
  for (const f of fx) for (const [t, v] of Object.entries((cat === 'escudo' && f.rdEscudo) || f.rd || {})) rd[t] = Math.max(rd[t] ?? 0, v);
  for (const [t, v] of Object.entries(rd)) actor.push(change(`system.tracos.resistencias.${t}.value`, v));
  return { use, actor };
}

/** Assinatura das mudanças (para não recriar o efeito à toa). */
export const changesKey = list => JSON.stringify((list ?? []).map(c => [c.key, String(c.value)]));

/* ---------- materiais especiais (JdA p. 166–167) ---------- */

const CHA_SKILLS = ['ades', 'atua', 'dipl', 'enga', 'joga'];
const CUSTOM = 0;
/**
 * Efeitos dos materiais (somam com os encantos: são melhoria, JdA p. 334). Chaves de uso do sistema 1.5.015
 * (apps/ability-use.mjs): `ignoraRD` (soma, ignora RD no dano), `passos` (personalizado, passo de dano), `dano` com
 * `r1` (personalizado, rola de novo os 1), `cd` (soma na CD da magia) e a flag `custo` (PM a mais ou a menos).
 * - Aço-rubi: arma ignora 10 de RD; esotérico, magias de dano ignoram 10 de RD (opção ao lançar).
 * - Adamante: arma +1 passo de dano; armadura leve e escudo RD 2, pesada RD 5; esotérico +1 PM para rolar de novo os 1.
 * - Gelo eterno: arma +2 de dano de frio; armadura leve e escudo redução de fogo 5, pesada 10; esotérico rola de novo
 *   os 1 de magia de frio (opção ao lançar).
 * - Madeira Tollon: arma, habilidades ativadas ao atacar custam −1 PM (opção no uso, como a Harmonizada).
 * - Matéria vermelha: arma +1d6 de dano (e o botão "Perder 1 PV" no cartão do ataque); −2 nas perícias de Carisma,
 *   exceto Intimidação (qualquer item).
 * - Mitral: arma com margem de ameaça +1; esotérico +2 PM para CD +2 (opção ao lançar). Penalidade, Destreza na
 *   armadura pesada e espaço mudam no próprio item (materialItemPatch).
 * O que o sistema não tem onde pôr fica como lembrete (materialNotes).
 * Ameaças de Arton p. 399–401 e JdA p. 312 (o que depende de escolha, de alvo ou de momento fica como lembrete:
 * prata, casco de monstro, couraça de kaiju, cristal de sol, pena de kraken, o sopro do couro de dragão):
 * - Lanajuste: armadura leve e escudo redução de corte 5, pesada 10.
 * - Couro de bulette: armadura leve redução de ácido 5, pesada 10.
 * - Quitina razza: armadura leve e escudo +2 em Percepção e Defesa +1; pesada +5 e +2.
 * - Couro de dragão: armadura leve e escudo Defesa +1; pesada +2.
 * - Carapaça de ankthyr: armadura leve e escudo RD 1, pesada RD 2. Chifre de monstro: multiplicador de crítico +1.
 *   Hajalbar: +2 de dano de essência. Tixonessica: vestuário com Defesa +2.
 * Devolve { use, actor, options }: `options` são efeitos de uso à parte, que o jogador marca ao atacar ou lançar
 * ({ id, label, changes, custo, spell }).
 */
export function materialChanges(cat, material) {
  const use = [];
  const actor = [];
  const options = [];
  const weapon = cat === 'arma' || cat === 'municao';
  const heavy = cat === 'pesada';
  const armor = ['leve', 'pesada', 'escudo'].includes(cat);
  const eso = cat === 'esoterico';
  const opt = (id, label, changes = [], custo = '') => options.push({ id, label, changes, custo, spell: eso });
  switch (material) {
    case 'ruby-steel':
      if (weapon) use.push(change('ignoraRD', 10));
      if (eso) opt('aco-rubi', 'Aço-rubi: ignora 10 de RD', [change('ignoraRD', 10)]);
      break;
    case 'adamant':
      if (weapon) use.push(change('passos', 1, CUSTOM));
      if (armor) actor.push(change('system.tracos.resistencias.dano.value', heavy ? 5 : 2));
      if (eso) opt('adamante', 'Adamante: rolar de novo os 1 do dano', [change('dano', 'r1', CUSTOM)], '1');
      break;
    case 'everlasting-ice':
      if (weapon) use.push(change('dano', '2[frio]'));
      if (armor) actor.push(change('system.tracos.resistencias.fogo.value', heavy ? 10 : 5));
      if (eso) opt('gelo-eterno', 'Gelo eterno: rolar de novo os 1 (magia de frio)', [change('dano', 'r1', CUSTOM)]);
      break;
    case 'dark-wood':
      if (weapon) options.push({ id: 'tollon', label: 'Madeira Tollon: −1 PM na habilidade do ataque', changes: [], custo: '-1', spell: false });
      break;
    case 'red-matter':
      if (weapon) use.push(change('dano', '1d6'));
      if (cat) for (const s of CHA_SKILLS) actor.push(change(`system.pericias.${s}.bonus`, -2));
      break;
    case 'mithril':
      if (weapon) use.push(change('criticoM', -1));
      if (eso) opt('mitral', 'Mitral: CD +2', [change('cd', 2)], '2');
      break;
    case 'iron-coral':
      if (armor) actor.push(change('system.tracos.resistencias.corte.value', heavy ? 10 : 5));
      break;
    case 'bulette-leather':
      if (cat === 'leve' || heavy) actor.push(change('system.tracos.resistencias.acido.value', heavy ? 10 : 5));
      break;
    case 'razza-chitin':
      if (armor) actor.push(change('system.pericias.perc.bonus', heavy ? 5 : 2), change('system.attributes.defesa.bonus', heavy ? 2 : 1));
      break;
    case 'dragon-leather':
      if (armor) actor.push(change('system.attributes.defesa.bonus', heavy ? 2 : 1));
      break;
    // Bestiário de Arton p. 25; Dragão Brasil #183 p. 46 e 49; Revista Tormenta20 #16 p. 11.
    case 'bib-carapaca-de-ankthyr':
      if (armor) actor.push(change('system.tracos.resistencias.dano.value', heavy ? 2 : 1));
      break;
    case 'bib-chifre-de-monstro':
      if (weapon) use.push(change('criticoX', 1));
      break;
    case 'bib-hajalbar':
      if (weapon) use.push(change('dano', '2[essencia]'));
      break;
    case 'bib-tixonessica':
      if (cat === 'traje') actor.push(change('system.attributes.defesa.bonus', 2));
      break;
    default:
  }
  return { use, actor, options };
}

/**
 * Mitral no próprio item (JdA p. 167): ocupa −1 espaço (mínimo 1); armadura e escudo com penalidade de armadura
 * diminuída em 2 (o sistema guarda a penalidade negativa: −4 vira −2, sem passar de 0); armadura pesada aplica até
 * 2 de Destreza na Defesa. `orig` = valores sem o material { espacos, penalidade, maxAtr }. Devolve os valores que o
 * item deve ter ({} se o material não muda nada).
 */
export function materialItemPatch(cat, material, orig = {}) {
  if (material !== 'mithril' || !cat) return {};
  const out = {};
  const esp = Number(orig.espacos) || 0;
  if (esp > 1) out.espacos = Math.max(1, esp - 1);
  if (['leve', 'pesada', 'escudo'].includes(cat)) {
    const pen = -Math.abs(Number(orig.penalidade) || 0);
    if (pen < 0) out.penalidade = Math.min(0, pen + 2);
  }
  if (cat === 'pesada') out.maxAtr = Math.max(Number(orig.maxAtr) || 0, 2);
  return out;
}

/** Lembretes do material: o que o sistema não tem onde aplicar (JdA p. 166–167). */
export function materialNotes(cat, material) {
  const weapon = cat === 'arma' || cat === 'municao';
  const armor = ['leve', 'pesada', 'escudo'].includes(cat);
  const eso = cat === 'esoterico';
  const out = [];
  switch (material) {
    case 'ruby-steel':
      if (weapon) out.push('Aço-rubi: ignora a imunidade a crítico de lefeu.');
      if (armor) out.push(`Aço-rubi: ${cat === 'pesada' ? '50% (qualquer valor par em qualquer dado)' : '25% (1 em 1d4)'} de chance de ignorar o dano extra de acertos críticos e ataques furtivos (cumulativo com escudo/armadura).`);
      if (eso) out.push('Aço-rubi: a magia também ignora as imunidades a dano de lefeu.');
      break;
    case 'dark-wood':
      if (weapon) out.push('Madeira Tollon: conta como mágica para vencer redução de dano.');
      if (cat === 'escudo' || eso) out.push('Madeira Tollon: resistência a magia +2.');
      break;
    case 'red-matter':
      if (weapon) out.push('Matéria vermelha: lefou e lefeu são imunes ao dano extra e à perda de vida.');
      if (armor) out.push(`Matéria vermelha: ${cat === 'pesada' ? '25%' : '10%'} de chance de falha para cada ataque contra você (cumulativas; lefeu ignoram).`);
      if (eso) out.push('Matéria vermelha: você e todos os inimigos em alcance curto sofrem −2 em testes de resistência contra efeitos mágicos.');
      break;
    default:
  }
  return out;
}

/** Materiais com algum efeito automático na categoria. */
export const automatedMaterial = (cat, material) => {
  const r = materialChanges(cat, material);
  return r.use.length + r.actor.length + r.options.length > 0 || Object.keys(materialItemPatch(cat, material, { espacos: 2, penalidade: -1 })).length > 0;
};

/** Matéria vermelha: quem acerta com a arma perde 1 PV (JdA p. 167). */
export const MATERIAL_CHAT = Object.freeze({
  'red-matter': Object.freeze({ action: 'perderpv', label: 'Perder 1 PV', pm: 0, self: true, loss: 1, when: 'acerto', note: 'Matéria vermelha: se acertou, você perde 1 PV (lefou e lefeu não perdem).' })
});

/* ---------- encantos com ação no chat (fase c) ---------- */

/**
 * Encantos de arma com botão no cartão do ataque (texto das dicas do sistema 1.5.015, JdA p. 335–337):
 * - Flamejante: 2 PM, em vez do ataque, bola de fogo num alvo em alcance médio: 6d6 de fogo, Reflexos (CD For ou Des) reduz à metade.
 * - Elétrica: 2 PM, se acertar, um raio atinge outra criatura em alcance curto: 1d8 de eletricidade.
 * - Drenante: no acerto crítico em criatura viva, ela fica fraca e você ganha 2d10 PV temporários.
 * - Sanguinária: criatura viva atingida fica sangrando.
 * - Dançarina: 1 PM e ação de movimento, a arma ataca sozinha; sustentada (1 PM por turno).
 * - Conjuradora: um conjurador guarda na arma uma magia com alvo de criatura ou área (paga ao guardar); ao acertar,
 *   solta como ação livre, sem custo. Uma por vez (leitura do texto no singular).
 */
export const CHAT_ENCHANTS = Object.freeze({
  flaming: Object.freeze({ action: 'bola', label: 'Bola de fogo', pm: 2, formula: '6d6[fogo]', save: 'refl', when: 'sempre', note: 'Em vez do ataque normal; Reflexos reduz à metade.' }),
  shock: Object.freeze({ action: 'raio', label: 'Raio', pm: 2, formula: '1d8[eletricidade]', when: 'acerto', note: 'Se acertou: outra criatura em alcance curto (marque o alvo do raio).' }),
  draining: Object.freeze({ action: 'drenar', label: 'Drenar', pm: 0, formula: '2d10', status: 'fraco', when: 'critico', note: 'Acerto crítico em criatura viva: ela fica fraca e você ganha PV temporários.' }),
  bloodthirsty: Object.freeze({ action: 'sangrar', label: 'Sangrar', pm: 0, status: 'sangrando', when: 'acerto', note: 'Criatura viva atingida fica sangrando.' }),
  // Fase d (JdA p. 335 e duração sustentada, p. 227).
  dancing: Object.freeze({ action: 'dancar', label: 'Fazer dançar', pm: 1, self: true, when: 'sempre', note: 'Ação de movimento: a arma flutua e ataca uma criatura em alcance curto, com as suas estatísticas. Sustentada: 1 PM no início de cada turno seu.' }),
  caster: Object.freeze({ action: 'soltar', label: 'Soltar a magia', pm: 0, self: true, when: 'guardada', note: 'Se acertou: ação livre, sem pagar o custo; o alvo é a criatura atingida (ou o ponto de origem da área).' })
});

/**
 * Ações que o ataque oferece: [{ key, ...CHAT_ENCHANTS[key] }]. Drenante só no crítico; Conjuradora só com magia
 * guardada. O material da arma entra no fim (MATERIAL_CHAT, chave = a do material).
 */
export function chatEnchantActions(enchants = [], { crit = false, stored = false, material = '' } = {}) {
  const ok = k => CHAT_ENCHANTS[k] && (CHAT_ENCHANTS[k].when !== 'critico' || crit) && (CHAT_ENCHANTS[k].when !== 'guardada' || stored);
  const out = enchants.filter(ok).map(k => ({ key: k, ...CHAT_ENCHANTS[k] }));
  if (MATERIAL_CHAT[material]) out.push({ key: material, ...MATERIAL_CHAT[material] });
  return out;
}

/** Definição de uma ação do cartão (encanto ou material). */
export const chatActionDef = key => CHAT_ENCHANTS[key] ?? MATERIAL_CHAT[key] ?? null;

/**
 * Arma dançarina, duração sustentada (JdA p. 227): no início de cada turno seu, 1 PM (ação livre) para manter; quem
 * não paga até o próximo início de turno perde o efeito. Estado do efeito: { prompt, paid } (chaves de turno).
 * Devolve 'ask' (perguntar de novo), 'drop' (não pagou o último pedido) ou 'skip' (já perguntado neste turno).
 */
export function danceUpkeep(state = {}, key) {
  if (state.prompt === key) return 'skip';
  if (state.prompt && state.paid !== state.prompt) return 'drop';
  return 'ask';
}

/** CD "For ou Des, à sua escolha": a CD base do personagem (10 + metade do nível) + o maior dos dois. */
export const forDesCD = ({ cd = 10, forca = 0, des = 0 } = {}) => (Number(cd) || 10) + Math.max(Number(forca) || 0, Number(des) || 0);
