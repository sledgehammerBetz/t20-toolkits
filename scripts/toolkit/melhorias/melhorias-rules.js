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
 * melhorias do sistema (CONFIG.T20, objeto passado), tirando antes os que já estavam. `automated(id)`: o item do
 * compêndio traz efeitos, que o Toolkit copia (efeitos-rules.js); os outros ficam como lembrete.
 * Resolve os pré-requisitos pelos nomes das opções da mesma lista. `loc` traduz os rótulos do sistema.
 * Devolve { forge: [{ key, label, cats, note, req, compendium }], forgeEnchants: [{ key, label, cats, note }],
 * enchantRequires: { [key]: req } }. `forgeEnchants`: encantos de esotéricos e acessórios, que não têm lista no sistema.
 */
export function applyCompendiumAugments(T20, entries = [], loc = v => String(v ?? ''), automated = () => false) {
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
    if (U) for (const n of STATUS_SLOTS[cat]) if (U[n]) (U[n].status ??= {})[e.id] = automated(e.id) ? 'DONE' : 'MANUAL';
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
 * Encantos com bônus fixo, pelas chaves do sistema (CONFIG.T20.weaponEnchantments / armorEnchantments; JdA
 * p. 335–339: as dicas do sistema 1.5.015 são de uma versão anterior e divergem na Energética, Elétrica, Trovejante e Tumular). Na arma: ataque, dano e margem valem "no uso" da arma; dados de dano somam com
 * o tipo. Na armadura e no escudo: bônus na ficha de quem veste. Bônus por encantos não se acumulam (JdA p. 334): vale o
 * maior (Magnífica/Energética +4 com Formidável dá +4; Guardião +4 com Defensor dá +4). Bônus de melhorias e materiais somam.
 * O que depende de escolha, alvo ou gasto de PM fica para os botões no chat (fase c) ou como lembrete.
 */
export const WEAPON_ENCHANT_FX = Object.freeze({
  formidable: { ataque: 2, dano: 2 },
  magnificent: { ataque: 4, dano: 4 },
  energy: { ataque: 4, ignoraRD: 20, tipo: 'essencia' },
  lacerating: { critico: 10 },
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
    for (const f of fx) if (f.critico && !enchants.includes('lancinating')) use.push(change('danoCritico', f.critico));
    for (const f of fx) if (f.ignoraRD) use.push(change('ignoraRD', f.ignoraRD), change('tipoDano', f.tipo, 5));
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

/* ---------- itens mágicos prontos, que já trazem o bônus ---------- */

const flat = v => (/^\s*[+-]?\d+\s*$/.test(String(v ?? '')) ? Number(v) : 0);
/** Bônus fixo já escrito na rolagem de ataque ou de dano: partes ("2", "+2") ou a sobra da fórmula ("3d8+2"). */
function rollBonus(rolls, type) {
  const roll = (rolls ?? []).find(r => r?.type === type);
  return (roll?.parts ?? []).reduce((sum, p) => sum + (flat(p?.[0]) || Number(/d\d+\s*\+\s*(\d+)\s*$/i.exec(p?.[0] ?? '')?.[1] ?? 0)), 0);
}
const sameKey = k => String(k ?? '').replace(/(resistencias\.\w+)\.(?:value|bonus)$/, '$1');

/**
 * Tira das mudanças dos encantos o que o item mágico pronto já traz. O compêndio do sistema (1.5.015) marca o encanto
 * em `upgrades` e também escreve o bônus na rolagem (Machado Silvestre: Formidável e "+2") ou num efeito (Escudo do Leão:
 * Defensor e um efeito de +2 na Defesa). Sem isto, o bônus entraria duas vezes.
 * - Rolagem: desconta o que está escrito (Cajado do Poder: Magnífica +4 com "+2" na rolagem dá mais +2).
 * - Efeito ligado do próprio item: a mudança sai quando ele já dá pelo menos o mesmo. Um bônus menor é de outra coisa
 *   (o +1 da Reforçada não é o +2 do Defensor).
 * @param {object[]} changes  mudanças que o Toolkit criaria
 * @param {{ rolls?: object[], effects?: object[] }} item  `effects`: só os do item, sem os do Toolkit e os das melhorias
 */
export function withoutBuiltIn(changes = [], { rolls = [], effects = [] } = {}) {
  const own = effects.filter(e => !e.disabled).flatMap(e => e.changes ?? []).filter(c => Number(c.mode ?? 2) === 2);
  const typed = new Set(own.map(c => /^dano:(\w+)$/.exec(c.key ?? '')?.[1]).filter(Boolean));
  return changes.flatMap(c => {
    const kind = /\[(\w+)\]\s*$/.exec(String(c.value))?.[1];
    if (c.key === 'dano' && kind && typed.has(kind)) return [];   // Avalanche: "dano:frio" 1d6+2 num efeito só
    const value = flat(c.value);
    if (Number(c.mode) !== 2 || value <= 0) return [c];
    if (own.some(o => sameKey(o.key) === sameKey(c.key) && flat(o.value) >= value)) return [];
    const left = ['ataque', 'dano'].includes(c.key) ? value - Math.max(0, rollBonus(rolls, c.key)) : value;
    return left > 0 ? [left === value ? c : { ...c, value: String(left) }] : [];
  });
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
 * Ameaças de Arton p. 399–401 e JdA p. 312 (o que depende de alvo ou de momento fica como lembrete):
 * - Casco de monstro: penalidade −1 e Destreza 1 na pesada, no próprio item (materialItemPatch).
 * - Couraça de kaiju: arma +1 passo de dano; armadura leve e escudo RD 10, pesada RD 20 (o "/mágico" fica como
 *   lembrete: o sistema não tem RD com exceção de mágico).
 * - Couro de bulette: armadura leve redução de ácido 5, pesada 10; esotérico rola de novo os 1 (ácido, opção).
 * - Couro de dragão: armadura leve e escudo Defesa +1 e redução 10 do tipo do sopro; pesada +2 e 20. O tipo do sopro
 *   é escolhido na aba (flags.t20-toolkit.sopro). Esotérico: +1 PM para +1 por dado (opção).
 * - Cristal de sol: arma +2 de dano de fogo; esotérico +1 PM para deixar em chamas quem falhar (opção; ativacoes.js aplica).
 * - Lanajuste: armadura leve e escudo redução de corte 5, pesada 10; esotérico rola de novo os 1 (corte, opção).
 * - Prata: arma e esotérico +2 de dano contra espíritos e mortos-vivos (opção no uso).
 * - Quitina razza: arma explode os dados do dano básico (`x`); armadura leve e escudo +2 em Percepção e Defesa +1;
 *   pesada +5 e +2; esotérico explode os dados (opção).
 * - Cera de abelha-grifo (Bestiário p. 19): Furtividade sem penalidade de armadura.
 * - Carapaça de ankthyr: armadura leve e escudo RD 1, pesada RD 2. Chifre de monstro: multiplicador de crítico +1.
 *   Hajalbar: +2 de dano de essência. Tixonessica: vestuário com Defesa +2.
 * Devolve { use, actor, options }: `options` são efeitos de uso à parte, que o jogador marca ao atacar ou lançar
 * ({ id, label, changes, custo, spell, on, skill, items, attack }). `on`: já vem marcada, porque vale sempre e não custa nada.
 */
const BURROW = 'system.attributes.movement.burrow';
export function materialChanges(cat, material, { breath = '' } = {}) {
  const use = [];
  const actor = [];
  const options = [];
  const weapon = cat === 'arma' || cat === 'municao';
  const heavy = cat === 'pesada';
  const armor = ['leve', 'pesada', 'escudo'].includes(cat);
  const eso = cat === 'esoterico';
  const opt = (id, label, changes = [], custo = '', on = false) => options.push({ id, label, changes, custo, spell: eso, on });
  const skill = (id, label, value, items) => options.push({ id, label, changes: [change('roll', value)], custo: '', spell: false, skill: true, items });
  switch (material) {
    case 'ruby-steel':
      if (weapon) use.push(change('ignoraRD', 10));
      if (eso) opt('aco-rubi', 'Aço-rubi: ignora 10 de RD', [change('ignoraRD', 10)], '', true);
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
      if (weapon) options.push({ id: 'tollon', label: 'Madeira Tollon: −1 PM na habilidade do ataque (reduções de PM não se somam)', changes: [], custo: '-1', spell: false, on: true });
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
      if (eso) opt('lanajuste', 'Lanajuste: rolar de novo os 1 (magia de corte)', [change('dano', 'r1', CUSTOM)]);
      break;
    case 'bulette-leather':
      if (cat === 'leve' || heavy) {
        actor.push(change('system.tracos.resistencias.acido.value', heavy ? 10 : 5));
        // Escavação = metade do deslocamento: base 1 (o sistema só calcula acima de 0) e o resto pela fórmula. Na
        // pesada, os 3m que o sistema tira da escavação valem metade, como no deslocamento normal.
        actor.push(change(`${BURROW}.base`, 1, 5), change(`${BURROW}.bonus`, `@attributes.movement.walk.base / 2 ${heavy ? '+ 0.5' : '- 1'}`));
      }
      if (eso) opt('bulette', 'Couro de bulette: rolar de novo os 1 (magia de ácido)', [change('dano', 'r1', CUSTOM)]);
      break;
    case 'razza-chitin':
      if (weapon) use.push(change('dano', 'x', CUSTOM));
      if (armor) actor.push(change('system.pericias.perc.bonus', heavy ? 5 : 2), change('system.attributes.defesa.bonus', heavy ? 2 : 1));
      if (eso) opt('razza', 'Quitina razza: dados no máximo rolam de novo (dano básico)', [change('dano', 'x', CUSTOM)], '', true);
      break;
    case 'dragon-leather':
      if (armor) actor.push(change('system.attributes.defesa.bonus', heavy ? 2 : 1));
      if (armor && BREATH_TYPES.includes(breath)) actor.push(change(`system.tracos.resistencias.${breath}.value`, heavy ? 20 : 10));
      if (eso) opt('couro-de-dragao', `Couro de dragão: +1 por dado${BREATH_TYPES.includes(breath) ? ` (magia de ${breath})` : ' (tipo do sopro)'}`, [change('dano', 'd*1', CUSTOM)], '1');
      break;
    case 'kaiju-plating':
      if (weapon) use.push(change('passos', 1, CUSTOM));
      if (armor) actor.push(change('system.tracos.resistencias.dano.value', heavy ? 20 : 10));
      if (weapon) options.push({ id: 'kaiju', label: 'Couraça de kaiju: ignora efeitos que reduzem o dano, como Durão (não RD)', changes: [], custo: '2', spell: false });
      if (eso) opt('kaiju', 'Couraça de kaiju: ignora efeitos que reduzem o dano, como Durão e Evasão (não RD)', [], '2');
      break;
    case 'sun-crystal':
      if (weapon) use.push(change('dano', '2[fogo]'));
      if (eso) opt('cristal-de-sol', 'Cristal de sol: quem falhar fica em chamas (magia de fogo)', [], '1');
      break;
    case 'silver':
      if (weapon) options.push({ id: 'prata', label: 'Prata: +2 contra espíritos e mortos-vivos', changes: [change('dano', 2)], custo: '', spell: false });
      if (eso) opt('prata', 'Prata: +2 contra espíritos e mortos-vivos', [change('dano', 2)]);
      break;
    case 'bib-vidro-selentino':
      if (cat === 'arma') skill('vidro', 'Vidro selentino: +5 para fintar', 5, 'Enganação');
      if (cat === 'escudo') options.push({ id: 'vidro', label: 'Vidro selentino: +1 na margem de ameaça contra quem atacou você corpo a corpo', changes: [change('criticoM', -1)], custo: '', spell: false, attack: true });
      if (eso) skill('vidro', 'Vidro selentino: +5 para detectar magia', 5, 'Misticismo');
      break;
    case 'bib-fio-de-aco':
      if (cat === 'arma') skill('fio-escalar', 'Fio-de-aço: +2 para escalar', 2, 'Atletismo');
      break;
    case 'bib-vitarium':
      if (eso) opt('vitarium', 'Vitarium: +1 PV por dado (magia de cura de luz)', [change('dano', 'd*1', CUSTOM)]);
      break;
    case 'bib-cera-de-abelha-grifo':
      if (armor) actor.push(change('system.pericias.furt.pda', 'false', 5));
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
    case 'rainbow-metal':
      if (weapon) options.push({ id: 'arco-iris', label: 'Metal arco-íris: +1 do elemento a que o alvo é vulnerável', changes: [change('dano', '1[perda]')], custo: '', spell: false });
      break;
    default:
  }
  return { use, actor, options };
}

/** Tipos de dano que o sopro de um dragão pode ter (couro de dragão). */
export const BREATH_TYPES = Object.freeze(['acido', 'eletricidade', 'fogo', 'frio', 'luz', 'trevas', 'essencia', 'psiquico']);

/**
 * Materiais que mudam o próprio item. Mitral (JdA p. 167): ocupa −1 espaço (mínimo 1); armadura e escudo com
 * penalidade de armadura diminuída em 2; armadura pesada aplica até 2 de Destreza na Defesa. Casco de monstro (Ameaças
 * p. 399): penalidade diminuída em 1; armadura pesada aplica 1 de Destreza. O sistema guarda a penalidade negativa
 * (−4 vira −2, sem passar de 0). `orig` = valores sem o material { espacos, penalidade, maxAtr }. Devolve os valores
 * que o item deve ter ({} se o material não muda nada).
 */
const ITEM_FX = Object.freeze({ mithril: { espaco: true, pen: 2, dex: 2 }, 'monster-hull': { pen: 1, dex: 1 } });
export function materialItemPatch(cat, material, orig = {}) {
  const fx = ITEM_FX[material];
  if (!fx || !cat) return {};
  const out = {};
  const esp = Number(orig.espacos) || 0;
  if (fx.espaco && esp > 1) out.espacos = Math.max(1, esp - 1);
  if (['leve', 'pesada', 'escudo'].includes(cat)) {
    const pen = -Math.abs(Number(orig.penalidade) || 0);
    if (pen < 0) out.penalidade = Math.min(0, pen + fx.pen);
  }
  if (cat === 'pesada') out.maxAtr = Math.max(Number(orig.maxAtr) || 0, fx.dex);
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
      if (armor) out.push(`Aço-rubi: ${cat === 'pesada' ? '50% (qualquer valor par em qualquer dado)' : '25% (1 em 1d4)'} de chance de ignorar o dano extra de acertos críticos e ataques furtivos (cumulativo com escudo/armadura; o Toolkit rola).`);
      if (eso) out.push('Aço-rubi: com a opção marcada, a magia também ignora as imunidades a dano de lefeu (automático).');
      break;
    case 'dark-wood':
      if (weapon) out.push('Madeira Tollon: conta como mágica para vencer redução de dano.');
      if (cat === 'escudo' || eso) out.push('Madeira Tollon: resistência a magia +2 (automático nos pedidos de resistência).');
      break;
    case 'monster-hull':
      out.push('Casco de monstro: item mundano sofre 1 ponto a mais por dado de dano de impacto.');
      if (weapon) out.push('Casco de monstro: conta como arma primitiva para Armamento da Natureza e efeitos semelhantes.');
      if (eso) out.push('Casco de monstro: ao lançar uma magia, RD 5 contra o próximo dano até sua próxima rodada (automático).');
      break;
    case 'kaiju-plating':
      if (weapon || eso) out.push('Couraça de kaiju: a opção de 2 PM cobra e avisa no cartão; Durão, Evasão e afins são usados por quem controla o alvo, que não deve aplicá-los.');
      if (armor) out.push('Couraça de kaiju: a RD é "/mágico": ataques mágicos a ignoram (automático).');
      break;
    case 'dragon-leather':
      if (armor) out.push(`Couro de dragão: resistência a magia +${cat === 'pesada' ? 5 : 2} (automático nos pedidos de resistência). Escolha abaixo o tipo do sopro para a redução de dano.`);
      if (eso) out.push('Couro de dragão: a opção vale só para magia do mesmo tipo do sopro.');
      break;
    case 'sun-crystal':
      if (weapon) out.push('Cristal de sol: só armas de corte ou perfuração.');
      if (armor) out.push('Cristal de sol: em testes de resistência contra frio, o Toolkit rola dois dados e usa o melhor.');
      if (eso) out.push('Cristal de sol: se a magia já deixa em chamas, o dano das chamas aumenta em +1d6 cumulativo (automático quando o pedido de resistência é do Toolkit).');
      break;
    case 'iron-coral':
      if (weapon) out.push('Lanajuste: ignora penalidades por combate submerso; devotos do Oceano podem usar.');
      break;
    case 'kraken-feather':
      if (weapon) out.push('Pena de kraken: no acerto crítico, o cartão do ataque traz o botão do dano dois passos maior.');
      if (armor) out.push(`Pena de kraken: quem erra um ataque corpo a corpo contra você perde ${cat === 'pesada' ? 10 : 5} PV (automático).`);
      if (eso) out.push('Pena de kraken: bônus numéricos do item aumentam em +1.');
      break;
    case 'silver':
      if (weapon) out.push('Prata: conta como mágica para atacar espíritos e mortos-vivos.');
      if (armor) out.push(`Prata: RD ${cat === 'pesada' ? 10 : 5} contra dano de espíritos e mortos-vivos (automático).`);
      out.push('Prata pode ser combinada com um segundo material (cada um conta como uma melhoria).');
      break;
    case 'razza-chitin':
      if (eso) out.push('Quitina razza: só os dados do dano básico da magia, sem aprimoramentos.');
      break;
    case 'rainbow-metal':
      if (weapon) out.push('Metal arco-íris: +1 de dano de um elemento ao qual o alvo seja vulnerável (ácido, eletricidade, fogo, frio, luz ou trevas); se nenhum, role 1d6 ignorando resistências e imunidades. Lefeu sofrem esse dano.');
      break;
    case 'bib-hajalbar':
      out.push('Hajalbar: conta como mágica para RD e imunidades.');
      break;
    case 'bib-vidro-selentino':
      if (cat === 'escudo') out.push('Vidro selentino: a opção vale contra quem o atacou corpo a corpo nesta rodada ou na anterior.');
      break;
    case 'bib-fio-de-aco':
      out.push('Fio-de-aço: o +2 em manobras entra no teste de manobra do Toolkit.');
      break;
    case 'bib-goradio':
      out.push('Gorádio: comer a arma (ação de movimento) dá os benefícios de um gorad quente; metade dos PV e vulnerável a fogo.');
      break;
    case 'bib-aco-sillariano':
      out.push('Aço sillariano: cada 10 estilhas fullgori compram uma qualidade antidivina; só funciona com o portador para quem foi feito.');
      break;
    case 'red-matter':
      if (weapon) out.push('Matéria vermelha: lefou e lefeu são imunes ao dano extra e à perda de vida.');
      if (armor) out.push(`Matéria vermelha: ${cat === 'pesada' ? '25%' : '10%'} de chance de falha para cada ataque contra você (cumulativas; lefeu ignoram; o Toolkit rola).`);
      if (eso) out.push('Matéria vermelha: você e todos os inimigos em alcance curto sofrem −2 em testes de resistência contra efeitos mágicos (automático nos pedidos de resistência).');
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
  'red-matter': Object.freeze({ action: 'perderpv', label: 'Perder 1 PV', pm: 0, self: true, loss: 1, when: 'acerto', note: 'Matéria vermelha: se acertou, você perde 1 PV (lefou e lefeu não perdem).' }),
  'kraken-feather': Object.freeze({ action: 'kraken', label: 'Rolar o dano maior', pm: 0, self: true, kraken: true, when: 'critico', note: 'Pena de kraken: no crítico, o dano da arma sobe dois passos. O Toolkit rola os dados novos e aplica a diferença.' })
});

/* ---------- encantos com ação no chat (fase c) ---------- */

/**
 * Encantos de arma com botão no cartão do ataque (JdA p. 335–337):
 * - Flamejante: 2 PM, em vez do ataque, bola de fogo num alvo em alcance médio: 6d6 de fogo, Reflexos (CD For ou Des) reduz à metade.
 * - Elétrica: 2 PM, se acertar, um raio atinge outra criatura em alcance curto: 3d8 de eletricidade.
 * - Drenante: no acerto crítico em criatura viva, ela fica fraca e você ganha 2d10 PV temporários.
 * - Sanguinária: criatura viva atingida fica sangrando.
 * - Dançarina: 1 PM e ação de movimento, a arma ataca sozinha; sustentada (1 PM por turno).
 * - Conjuradora: um conjurador guarda na arma uma magia com alvo de criatura ou área (paga ao guardar); ao acertar,
 *   solta como ação livre, sem custo. Uma por vez (leitura do texto no singular).
 */
export const CHAT_ENCHANTS = Object.freeze({
  flaming: Object.freeze({ action: 'bola', label: 'Bola de fogo', pm: 2, rodada: true, formula: '6d6[fogo]', save: 'refl', when: 'sempre', note: 'Em vez do ataque normal; Reflexos reduz à metade.' }),
  shock: Object.freeze({ action: 'raio', label: 'Raio', pm: 2, rodada: true, formula: '3d8[eletricidade]', when: 'acerto', note: 'Se acertou: outra criatura em alcance curto (marque o alvo do raio).' }),
  draining: Object.freeze({ action: 'drenar', label: 'Drenar', pm: 0, formula: '2d10', status: 'fraco', when: 'critico', note: 'Acerto crítico em criatura viva: ela fica fraca e você ganha PV temporários.' }),
  bloodthirsty: Object.freeze({ action: 'sangrar', label: 'Sangrar', pm: 0, status: 'sangrando', when: 'acerto', note: 'Criatura viva atingida fica sangrando.' }),
  // Fase d (JdA p. 335 e duração sustentada, p. 227).
  frost: Object.freeze({ action: 'congelar', label: 'Congelar', pm: 2, rodada: true, status: 'enredado', dura: '1 rodada', when: 'acerto', note: 'Se acertou: a vítima fica enredada por 1 rodada.' }),
  corrosive: Object.freeze({ action: 'corroer', label: 'Corroer', pm: 2, rodada: true, atraso: '4d4[acido]', when: 'acerto', aplicar: 'Aplicar o ácido', note: 'Se acertou: 4d4 de ácido no início do próximo turno da vítima.' }),
  poisonous: Object.freeze({ action: 'envenenar', label: 'Envenenar', pm: 2, rodada: true, veneno: Object.freeze({ name: 'Arma venenosa', formula: '1d12', rounds: 3 }), when: 'acerto', aplicar: 'Aplicar o veneno', note: 'Se acertou: envenenada, perde 1d12 PV por rodada durante 3 rodadas.' }),
  excruciating: Object.freeze({ action: 'excruciar', label: 'Dor', pm: 0, status: 'fraco', pior: 'debilitado', when: 'acerto', note: 'Criatura viva atingida fica fraca; se já estava, debilitada.' }),
  thundering: Object.freeze({ action: 'trovejar', label: 'Trovão', pm: 0, self: true, resiste: Object.freeze({ key: 'fort', status: 'atordoado', dura: '1 rodada', marca: 'trovejante' }), when: 'critico', note: 'Acerto crítico: Fortitude ou atordoada por 1 rodada. Só uma vez por cena contra a mesma criatura.' }),
  merciful: Object.freeze({ action: 'piedosa', label: 'Desativar ou ativar', pm: 1, self: true, when: 'sempre', note: 'Piedosa: 1 PM liga ou desliga o encanto (desligada: sem o +1d8 e com dano letal). Vale do próximo ataque em diante.' }),
  'bib-manafaga': Object.freeze({ action: 'sugar', label: 'Sugar mana', pm: 0, self: true, resiste: Object.freeze({ key: 'vont', marca: 'manafaga' }), when: 'acerto', note: 'Se acertou: Vontade ou o alvo perde 1d4 PM e você recebe 1 PM temporário.' }),
  'bib-brumosa': Object.freeze({ action: 'nevoa', label: 'Névoa', pm: 0, self: true, proprio: Object.freeze({ nome: 'Brumosa: camuflagem leve', dura: '1 rodada', changes: Object.freeze([['flags.t20-toolkit.def.camuflagem', 'leve', 5]]) }), when: 'acerto', note: 'Se acertou: camuflagem leve por 1 rodada.' }),
  'bib-cuidadora': Object.freeze({ action: 'cuidar', label: 'Proteger', pm: 0, self: true, proprio: Object.freeze({ nome: 'Cuidadora', dura: '1 rodada', changes: Object.freeze([['system.attributes.defesa.bonus', '2', 2]]) }), when: 'sempre', note: 'Se errou: +2 na Defesa por 1 rodada.' }),
  'bib-vampirica': Object.freeze({ action: 'vampirar', label: 'Recuperar os PV', pm: 0, self: true, cura: 'trevas', when: 'usada', usada: 'vampirica', note: 'Se acertou: você recupera PV igual ao dano de trevas do encanto.' }),
  'bib-sepulcral': Object.freeze({ action: 'sepultar', label: 'Impedir a cura', pm: 0, marca: Object.freeze({ nome: 'Sepulcral: não recupera PV', dura: '1d4 rodadas' }), when: 'usada', usada: 'tumular', aplicar: 'Aplicar', note: 'Usou o Tumular e acertou: a criatura não recupera PV por 1d4 rodadas.' }),
  injection: Object.freeze({ action: 'injetar', label: 'Injetar', pm: 0, self: true, when: 'dose', aplicar: 'Aplicar o preparado', note: 'Se acertou: o preparado atinge o alvo automaticamente, sem teste de resistência. Água benta só fere mortos-vivos e abissais.' }),
  dancing: Object.freeze({ action: 'dancar', label: 'Fazer dançar', pm: 1, self: true, when: 'sempre', note: 'Ação de movimento: a arma flutua e ataca uma criatura em alcance curto, com as suas estatísticas. Sustentada: 1 PM no início de cada turno seu.' }),
  caster: Object.freeze({ action: 'soltar', label: 'Soltar a magia', pm: 0, self: true, when: 'guardada', note: 'Se acertou: ação livre, sem pagar o custo; o alvo é a criatura atingida (ou o ponto de origem da área).' })
});

/**
 * Ações que o ataque oferece: [{ key, ...CHAT_ENCHANTS[key] }]. Drenante só no crítico; Conjuradora só com magia
 * guardada. O material da arma entra no fim (MATERIAL_CHAT, chave = a do material).
 */
export function chatEnchantActions(enchants = [], { crit = false, stored = false, material = '', usados = '', dose = false } = {}) {
  const ok = k => CHAT_ENCHANTS[k] && (CHAT_ENCHANTS[k].when !== 'critico' || crit) && (CHAT_ENCHANTS[k].when !== 'guardada' || stored) && (CHAT_ENCHANTS[k].when !== 'dose' || dose) && (CHAT_ENCHANTS[k].when !== 'usada' || usados.includes(CHAT_ENCHANTS[k].usada));
  const out = enchants.filter(ok).map(k => ({ key: k, ...CHAT_ENCHANTS[k] }));
  if (MATERIAL_CHAT[material] && (MATERIAL_CHAT[material].when !== 'critico' || crit)) out.push({ key: material, ...MATERIAL_CHAT[material] });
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
