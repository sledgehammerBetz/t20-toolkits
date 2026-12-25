/**
 * Forja — ações na ficha: itens superiores (melhorias) e encantados (encantos), novos (do compêndio) ou da ficha.
 * Regras em forja-rules.js. Grava em `system.upgrades` (melhoria1–4, material, encanto1–3), como a aba de melhorias
 * do sistema, e cria os efeitos automáticos do sistema (CONFIG.T20.upgrades) quando o item os usa. A quinta melhoria
 * do Gênio Inovador não tem campo no sistema e fica em `flags.t20-toolkit.forged.extra`.
 */
import { isCraftable } from './fabricacao-rules.js';
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, actorPowers, actorClasses } from '../core/t20.js';
import { getCompendiumIndex } from '../core/spell-index.js';
import { sheetSkills, sheetPowers } from '../core/sheet-skills.js';
import { testParts, fixedBonus, testFormula, chanceOf, skillSubstitutes } from '../core/skill-test.js';
import { getToolkitTheme, paintTheme } from '../ui/theme-controller.js';
import { coinsOf, totalTC, formatTC, pay } from '../core/wallet.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import {
  CATEGORIES, FORGE_SKILLS, MATERIALS, ENCHANT_TIER, compendiumEnchantsFor, forgeCategory, baseDC, upgradesFor, materialPrice, materialPriceLabel, materialNotSold, forgeRights,
  upgradeLimit, enchantLimit, canForgeCommon, quarterUpgrades, currentUpgrades, forgeProblems, forgeQuote, ruined, upgradeFields, extraUpgrades, added,
  GIFT_COST, EMERALD_UPGRADES, freeUpgrades, artistChoices
} from './forja-rules.js';

import { getTableRules } from '../core/table-rules.js';
import { FAST_LABEL, FAST_PENALTY } from './tempo-rules.js';
import { REPAIR_TIME, repairCost } from './trabalho-rules.js';
import { restoreItem } from './avaria-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

const DialogV2 = toolkitDialog;
const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const NO_TOOLS = -5;
const PM_FLAG = 'forgePM';

/* ---------- ficha ---------- */

const INVENTOR = 'inventor';

/** O que a forja precisa saber da ficha. */
export function forgeInfo(actor) {
  const skills = sheetSkills(actor);
  const by = k => skills.find(s => s.key === k) ?? null;
  const powers = actorPowers(actor).map(p => ({ name: p.name, subtipo: p.system?.subtipo ?? '' }));
  const inventorLevel = actorClasses(actor).filter(c => c.key === INVENTOR).reduce((n, c) => n + c.level, 0);
  const trained = Object.fromEntries(['arme', 'arte', 'alfa', 'mist', 'reli'].map(k => [k, !!by(k)?.trained]));
  // Poderes que deixam usar outra perícia no lugar de Ofício ("use Inteligência… no lugar de Ofício").
  const substitutes = skillSubstitutes(sheetPowers(actor, 'arme'), skills, { key: 'arme', pattern: 'of[ií]cio(?:\\s*\\(?\\s*(?:armeiro|artes[aã]o|alfaiate)\\s*\\)?)?' });
  return {
    skills: Object.fromEntries(Object.keys(FORGE_SKILLS).map(k => [k, by(k)])),
    allSkills: skills,
    substitutes,
    trained,
    rights: forgeRights({ powers, inventorLevel, trained }),
    inventorLevel,
    fastCraft: !!getTableRules().fastCraft,
    money: totalTC(coinsOf(actor)),
    pm: Number(actor?.system?.attributes?.pm?.value) || 0,
    tools: Object.fromEntries(['arme', 'arte', 'alfa'].map(k => [k, hasForgeTools(actor, k)]))
  };
}

const TOOL_WORD = { arme: 'armeiro', arte: 'artesao', alfa: 'alfaiate' };
/** Instrumentos de ofício do Ofício `skill` na ficha (sem especificação no nome valem para qualquer Ofício). */
export function hasForgeTools(actor, skill) {
  return [...(actor?.items ?? [])].some(i => {
    const name = fold(i.name);
    if (!/instrumentos? de oficio/.test(name)) return false;
    const spec = name.match(/\(([^)]+)\)/)?.[1];
    return !spec || spec.includes(TOOL_WORD[skill]);
  });
}

/** Item mágico específico (compêndio de equipamentos mágicos): não recebe encantos. */
export function isSpecificMagic(item) {
  const src = String(item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? item?.uuid ?? '');
  return /equipamentos-magicos/.test(src);
}

/** Itens da ficha que a forja aceita. */
export const sheetForgeables = actor => [...(actor?.items ?? [])].filter(i => forgeCategory(i))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

/* ---------- catálogo (itens mundanos dos compêndios) ---------- */

let catalog = null;

/** Armas, munições, armaduras, escudos, esotéricos, ferramentas e vestuário com preço (sem os itens mágicos específicos). */
export async function getForgeCatalog({ refresh = false } = {}) {
  if (catalog && !refresh) return catalog;
  const out = [];
  for (const { pack, entries } of await getCompendiumIndex({ refresh })) {
    if (/equipamentos-magicos|itens-magicos/.test(pack.collection)) continue;
    const label = pack.metadata?.label ?? pack.collection;
    for (const e of entries) {
      const cat = forgeCategory(e);
      const price = Number(e.system?.preco);
      if (!cat || !(price > 0) || !isCraftable(e.name)) continue;
      out.push(Object.freeze({
        uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, key: fold(e.name), img: e.img, cat, price,
        dc: baseDC(e), packLabel: label, core: pack.collection.startsWith('tormenta20.'), book: e.system?.source ?? ''
      }));
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (b.core - a.core));
  catalog = Object.freeze(out);
  return catalog;
}

/* ---------- rótulos ---------- */

const ENCHANT_LISTS = { weapon: 'weaponEnchantments', armor: 'armorEnchantments', shield: 'shieldEnchantments' };
const UPGRADE_LISTS = { arma: 'weaponUpgrades', municao: 'weaponUpgrades', leve: 'armorUpgrades', pesada: 'armorUpgrades', escudo: 'shieldUpgrades', esoterico: 'esotericUpgrades', ferramenta: 'toolUpgrades', traje: 'toolUpgrades' };
const loc = v => (typeof v === 'string' && globalThis.game?.i18n ? game.i18n.localize(v) : String(v ?? ''));

/**
 * Encantos que a categoria aceita: [{ key, label, note? }]. Arma, armadura e escudo: lista do sistema. Esotérico,
 * ferramenta e vestuário: encantos dos compêndios (Heróis de Arton p. 260 e 262), que o sistema não tem.
 */
export function enchantsFor(cat) {
  const listName = ENCHANT_LISTS[CATEGORIES[cat]?.enchant];
  const out = listName
    ? Object.entries(CONFIG.T20?.[listName] ?? {}).map(([key, label]) => ({ key, label: loc(label) }))
    : compendiumEnchantsFor(cat).map(e => ({ key: e.key, label: e.label, note: e.note }));
  return out.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}
export const enchantLabel = (cat, key) => enchantsFor(cat).find(e => e.key === key)?.label ?? key;
export function upgradeLabel(cat, key) {
  return upgradesFor(cat).find(u => u.key === key)?.label || loc(CONFIG.T20?.[UPGRADE_LISTS[cat]]?.[key]) || key;
}

/* ---------- efeitos do sistema ---------- */

/** Efeitos automáticos do sistema para a categoria (como ItemSheetT20#_availableEffects). */
function systemEffects(item) {
  const U = CONFIG.T20?.upgrades;
  if (!U) return {};
  const cat = forgeCategory(item);
  const out = { ...(U.general ?? {}) };
  if (cat === 'arma') return Object.assign(out, U.weapon);
  if (cat === 'municao') return Object.assign(out, U.ammo);
  if (cat === 'esoterico') return Object.assign(out, U.esoteric);
  if (cat === 'ferramenta' || cat === 'traje') return Object.assign(out, U.tools);
  return Object.assign(out, U.armor?.general, U.armor?.[cat]);
}

/** Cria no item (e no ator, se transfere) os efeitos do sistema das melhorias novas, como a ficha do item faz. */
export async function addUpgradeEffects(item, keys) {
  if (!item?.system?.enableAutoUpgrades) return 0;
  const available = systemEffects(item);
  const list = [];
  for (const key of keys) {
    const def = available[key];
    if (!def || key === 'status') continue;
    list.push({
      ...foundry.utils.deepClone(def),
      name: loc(def.name), description: loc(def.description ?? ''), img: item.img, origin: item.uuid,
      flags: { ...def.flags, tormenta20: { ...def.flags?.tormenta20, items: String(def.flags?.tormenta20?.items ?? '').split(';').map(s => s.trim()).filter(Boolean).map(loc).join(';') } }
    });
  }
  if (!list.length) return 0;
  const toActor = list.filter(e => e.transfer);
  if (toActor.length && item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', toActor, { render: false });
  await item.createEmbeddedDocuments('ActiveEffect', list, { render: false });
  return list.length;
}

/* ---------- teste ---------- */

/**
 * Perícias que servem: o Ofício da categoria; para encantar (Heróis de Arton), Misticismo ou Religião; as que um poder
 * da ficha deixa usar no lugar de Ofício; e `other`, uma perícia qualquer que o mestre liberou.
 */
export function forgeSkillOptions(info, cat, { enchantSkills = null, other = '' } = {}) {
  const all = info.allSkills ?? [];
  const subs = info.substitutes ?? [];
  const keys = [...new Set([CATEGORIES[cat]?.skill, ...(enchantSkills ?? []), ...subs.map(s => s.key), other].filter(Boolean))];
  return keys.map(k => {
    const s = info.skills?.[k] ?? all.find(x => x.key === k) ?? null;
    const sub = subs.find(x => x.key === k);
    return { key: k, label: FORGE_SKILLS[k] ?? s?.label ?? k, value: s?.value ?? 0, trained: !!s?.trained, source: sub?.source ?? '', other: k === other && !FORGE_SKILLS[k] && !sub };
  });
}

export function forgeTest(info, { cat, dc, skill, tools = true, extra = 0, fast = false, enchantSkills = null, other = '' }) {
  const options = forgeSkillOptions(info, cat, { enchantSkills, other });
  const chosen = options.find(o => o.key === skill) ?? options.find(o => o.trained) ?? options[0];
  const extras = [];
  if (fast) extras.push({ label: FAST_LABEL, value: FAST_PENALTY });
  if (!tools && ['arme', 'arte', 'alfa'].includes(chosen.key)) extras.push({ label: 'Sem instrumentos de ofício', value: NO_TOOLS });
  if (extra) extras.push({ label: 'Outros', value: Number(extra) || 0 });
  const parts = testParts({ skillLabel: chosen.label, skillValue: chosen.value, extras });
  return { skill: chosen, options, parts, bonus: fixedBonus(parts), formula: testFormula(parts), dc };
}

/* ---------- forjar ---------- */

/**
 * Estado das escolhas → orçamento, problemas e teste.
 * `src` = { item?: Item da ficha, entry?: entrada do catálogo }.
 */
export function forgePlan(info, src, pick, c = {}) {
  const base = src.item ?? null;
  const cat = base ? forgeCategory(base) : src.entry.cat;
  const before = base ? currentUpgrades(base) : null;
  const after = { upgrades: pick.upgrades ?? [], material: pick.material ?? '', enchants: pick.enchants ?? [] };
  const existing = !!base;
  const ench = enchantLimit(info.rights, { existing });
  const upMax = upgradeLimit(info.rights, cat);
  // Preço base: o do catálogo; na ficha, o preço gravado menos o que já foi somado pelas melhorias e encantos.
  const basePrice = existing ? baseItemPrice(base) : src.entry.price;
  const dc0 = existing ? baseDC(base) : src.entry.dc;
  const canGold = !existing && !!info.rights.esmeralda && upgradesFor(cat).some(u => EMERALD_UPGRADES.includes(u.key));
  const gift = canGold && EMERALD_UPGRADES.includes(c.gift) && !(before?.upgrades ?? []).includes(c.gift) ? c.gift : '';
  if (gift && !after.upgrades.includes(gift)) after.upgrades = [...after.upgrades, gift];
  const free = [...(base ? freeUpgrades(base) : []), ...(gift ? [gift] : [])];
  const quote = forgeQuote({ basePrice, cat, baseDC: dc0, before, after, free, quarter: !!quarterUpgrades(info.rights, cat), forjador: info.rights.forjador, fast: !!(c.fast && info.fastCraft) });
  if (gift) quote.cost += GIFT_COST * 10;
  const fast = !!(c.fast && info.fastCraft && quote.faster);
  const newUps = (after.upgrades.length - (before?.upgrades.length ?? 0)) > 0 || after.material !== (before?.material ?? '');
  const newEnch = after.enchants.length > (before?.enchants.length ?? 0);
  const problems = forgeProblems(cat, after, {
    upgradeMax: newUps ? upMax : Math.max(upMax, after.upgrades.length),
    enchantMax: newEnch ? ench.max : Math.max(ench.max, after.enchants.length),
    specific: existing && isSpecificMagic(base),
    label: k => enchantLabel(cat, k),
    itemName: base?.name ?? src.entry?.name ?? '',
    free
  });
  if (!newUps && !newEnch && existing) problems.push('Escolha ao menos uma melhoria ou encanto novo.');
  if (newEnch && info.pm < quote.pm) problems.push(`Encantar sacrifica ${quote.pm} PM e você tem ${info.pm}.`);
  // Encantar Itens (HA) só encanta: sem o Fabricar Item Mágico, a perícia passa a ser Misticismo ou Religião.
  const enchantSkills = newEnch && ench.skills ? ench.skills : null;
  const test = forgeTest(info, { cat, dc: quote.dc, skill: c.skill, tools: c.tools ?? info.tools[CATEGORIES[cat].skill], extra: c.extra, fast, enchantSkills, other: c.other });
  return { cat, fast, before, after, canGold, gift, free, existing, quote, problems, test, upMax, enchMax: ench.max, enchSource: ench.label, quarter: quarterUpgrades(info.rights, cat) };
}

/** Preço do item sem melhorias nem encantos (o sistema não guarda o preço base): usa a marca da forja, se houver. */
export function baseItemPrice(item) {
  const flags = item?.flags?.[MODULE_ID] ?? {};
  for (const v of [flags.basePrice, flags.forged?.basePrice]) {
    if (v === undefined || v === null || v === '') continue;
    const mark = Number(v);
    if (Number.isFinite(mark) && mark >= 0) return mark;
  }
  const price = Number(item?.system?.preco) || 0;
  const st = currentUpgrades(item);
  const q = forgeQuote({ basePrice: 0, cat: forgeCategory(item), after: st, free: freeUpgrades(item) });
  return Math.max(0, price - q.price);
}

async function confirmForge(actor, src, info) {
  const base = src.item ?? null;
  const cat = base ? forgeCategory(base) : src.entry.cat;
  const start = base ? currentUpgrades(base) : { upgrades: [], material: '', enchants: [] };
  const pick = { upgrades: [...start.upgrades], material: start.material, enchants: [...start.enchants] };
  const c = { skill: null, other: '', tools: info.tools[CATEGORIES[cat].skill], extra: 0, take: 'ten', pay: true, fast: false, gift: '' };
  const gm = !!game.user?.isGM;
  const name = base?.name ?? src.entry.name;
  const body = () => {
    const plan = forgePlan(info, src, pick, c);
    const { quote, test } = plan;
    c.skill = test.skill.key;
    const enough = info.money >= quote.cost;
    const chance = c.take === 'ten' ? (10 + test.bonus >= test.dc ? 100 : 0) : chanceOf(test.dc, test.bonus);
    const had = new Set([...start.upgrades, ...start.enchants]);
    const ups = upgradesFor(cat).map(u => `<label class="t20tk-bz-check" title="${escapeHtml(u.note ?? '')}"><input type="checkbox" name="up.${u.key}" ${pick.upgrades.includes(u.key) ? 'checked' : ''} ${had.has(u.key) ? 'disabled' : ''}> ${escapeHtml(u.label)}</label>`).join('');
    const mats = Object.entries(MATERIALS).map(([k, m]) => {
      const p = materialPrice(k, cat);
      return p === null ? '' : `<option value="${k}" ${pick.material === k ? 'selected' : ''}>${escapeHtml(m.label)} · ${materialPriceLabel(k, cat)}</option>`;
    }).join('');
    const mat = MATERIALS[pick.material];
    const matNote = mat ? [mat.source, materialNotSold(pick.material, cat) ? `Não é vendido (vem de criatura ou de aventura)${mat.pieces?.[cat] ? `: exige ${mat.pieces[cat]} peça(s)` : ''}; o preço soma só a melhoria.` : '', mat.note].filter(Boolean).map(t => `<small class="t20tk-bz-meta">${escapeHtml(t)}</small>`).join(' ') : '';
    const enchList = CATEGORIES[cat].enchant ? enchantsFor(cat) : [];
    const enchs = enchList.map(e => `<label class="t20tk-bz-check"${e.note ? ` title="${escapeHtml(e.note)}"` : ''}><input type="checkbox" name="en.${e.key}" ${pick.enchants.includes(e.key) ? 'checked' : ''} ${had.has(e.key) ? 'disabled' : ''}> ${escapeHtml(e.label)}</label>`).join('');
    const chip = (nm, value, on, label) => `<label class="t20tk-chip ${on ? 'is-on' : ''}"><input type="radio" name="${nm}" value="${escapeHtml(value)}" ${on ? 'checked' : ''} hidden> ${label}</label>`;
    const skills = test.options.filter(o => !o.other).map(o => chip('skill', o.key, o.key === test.skill.key, `${escapeHtml(o.label)} ${escapeHtml(sign(o.value))}${o.trained ? '' : ' (não treinado)'}${o.source ? ` <small>· ${escapeHtml(o.source)}</small>` : ''}`)).join('');
    const listed = new Set(test.options.filter(o => !o.other).map(o => o.key));
    const others = (info.allSkills ?? []).filter(s => !listed.has(s.key)).map(s => `<option value="${escapeHtml(s.key)}" ${c.other === s.key ? 'selected' : ''}>${escapeHtml(s.label)} ${escapeHtml(sign(s.value))}${s.trained ? '' : ' (não treinado)'}</option>`).join('');
    const formula = c.take === 'ten' ? test.formula.replace(/^1d20/, '10') : test.formula;
    const common = !base && !plan.upMax && canForgeCommon(info.trained, cat);
    const lim = common ? `Item comum, sem melhorias: basta ser treinado em ${escapeHtml(FORGE_SKILLS[CATEGORIES[cat].skill])}.` : `Você fabrica até <b>${plan.upMax}</b> melhoria(s) neste tipo de item${plan.enchMax ? ` e itens mágicos até <b>${ENCHANT_TIER[plan.enchMax]}</b> (${plan.enchMax} encanto(s), ${escapeHtml(plan.enchSource)})` : ''}.`;
    return `<p class="t20tk-bz-note">${CATEGORIES[cat].label}${base ? ' da ficha' : ''} · preço base T$ ${(base ? baseItemPrice(base) : src.entry.price).toLocaleString('pt-BR')}. ${lim}</p>
      <div class="t20tk-wz-field"><span>Melhorias</span><div class="t20tk-fab-augs">${ups}</div>
        ${pick.upgrades.includes('specialmaterial') ? `<label class="t20tk-pl-field">Material especial <select name="material" ${start.material ? 'disabled' : ''}><option value="">—</option>${mats}</select></label>${matNote}` : ''}</div>
      ${plan.canGold ? `<label class="t20tk-pl-field">Toque de Esmeralda (T$ ${GIFT_COST}, sem CD e fora do limite) <select name="gift"><option value="">não usar</option>${EMERALD_UPGRADES.filter(k => !start.upgrades.includes(k)).map(k => `<option value="${k}" ${c.gift === k ? 'selected' : ''}>${escapeHtml(upgradeLabel(cat, k))}</option>`).join('')}</select></label>` : ''}
      ${enchs ? `<div class="t20tk-wz-field"><span>Encantos</span><div class="t20tk-fab-augs">${enchs}</div></div>` : ''}
      ${plan.problems.length ? `<ul class="t20tk-bz-warn">${plan.problems.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` : ''}
      <p>Preço final <b>T$ ${quote.price.toLocaleString('pt-BR')}</b>${quote.oldPrice !== null ? ` <small>(era T$ ${quote.oldPrice.toLocaleString('pt-BR')})</small>` : ''} · <b>CD ${test.dc}</b> · tempo <b>${escapeHtml(quote.time)}</b>${quote.pm ? ` · sacrifica <b>${quote.pm} PM</b> para sempre` : ''}</p>
      <div class="t20tk-wz-field"><span>Teste</span><div class="t20tk-wz-chips">${skills}</div>
        <label class="t20tk-pl-field">Outra perícia (se o mestre permitir) <select name="other"><option value="">—</option>${others}</select></label>
        <label class="t20tk-pl-field">Outros bônus ou penalidades <input type="number" name="extra" value="${Number(c.extra) || 0}" step="1"></label>
        <p class="t20tk-bz-meta">${test.parts.map(p => `${escapeHtml(p.label)} ${escapeHtml(typeof p.value === 'number' ? sign(p.value) : String(p.value))}`).join(' · ')}</p></div>
      ${test.skill.trained ? '' : `<p class="t20tk-bz-warn">${escapeHtml(test.skill.label)} não está treinado.</p>`}
      <div class="t20tk-wz-chips">${chip('take', 'ten', c.take === 'ten', 'Escolher 10')}${chip('take', 'roll', c.take === 'roll', 'Rolar')}</div>
      <p>Teste: <b>${escapeHtml(formula)}</b> · chance <b>${chance}%</b>${base ? ` · <small>falhar por ${5} ou mais estraga o item</small>` : ''}</p>
      ${c.take === 'roll' ? '<p class="t20tk-bz-note">Ao forjar, abre a janela de teste de perícia do sistema: lá entram os poderes e aprimoramentos. Os ajustes acima (instrumentos, outros) são somados depois.</p>' : ''}
      ${['arme', 'arte', 'alfa'].includes(test.skill.key) ? `<label class="t20tk-bz-check"><input type="checkbox" name="tools" ${c.tools ? 'checked' : ''}> Tenho os instrumentos de ofício${info.tools[test.skill.key] ? '' : ' <small>(não achei na ficha: −5)</small>'}</label>` : ''}
      ${info.fastCraft && quote.faster ? `<label class="t20tk-bz-check" title="Regra opcional: Fabricação acelerada (Tormenta20 1ª edição, p. 121)"><input type="checkbox" name="fast" ${plan.fast ? 'checked' : ''}> Tempo menor: ${escapeHtml(quote.faster)} (${sign(FAST_PENALTY)} no teste)</label>` : ''}
      <p>Matéria-prima: <b>${escapeHtml(formatTC(quote.cost))}</b>${base ? ' <small>(um terço da diferença de preço)</small>' : ''}${plan.quarter ? ` <small>(melhorias a ¼: ${escapeHtml(plan.quarter)})</small>` : ''} · você tem ${escapeHtml(formatTC(info.money))}</p>
      <label class="t20tk-bz-check"><input type="checkbox" name="pay" ${c.pay && enough ? 'checked' : ''} ${enough ? '' : 'disabled'}> Descontar a matéria-prima do dinheiro (é gasta mesmo se o teste falhar)${enough ? '' : ' <small>(dinheiro insuficiente: acerte com o mestre)</small>'}</label>
      ${info.rights.golpe ? '<p class="t20tk-bz-note">Golpe de Gênio: uma vez por aventura, um item superior ou mágico fica pronto em uma semana.</p>' : ''}
      ${gm && plan.problems.length ? '<p class="t20tk-bz-note">Como mestre, você pode forjar mesmo assim.</p>' : ''}`;
  };
  const read = el => {
    const nm = el.name;
    if (!nm) return;
    const toggle = (list, key, on) => { const i = list.indexOf(key); if (on && i < 0) list.push(key); if (!on && i >= 0) list.splice(i, 1); };
    if (nm.startsWith('up.')) { toggle(pick.upgrades, nm.slice(3), el.checked); if (!pick.upgrades.includes('specialmaterial')) pick.material = ''; }
    else if (nm.startsWith('en.')) toggle(pick.enchants, nm.slice(3), el.checked);
    else if (nm === 'material') pick.material = el.value;
    else if (nm === 'skill') { c.skill = el.value; c.other = ''; }
    else if (nm === 'other') { c.other = el.value; c.skill = el.value || null; }
    else if (nm === 'take' || nm === 'gift') c[nm] = el.value;
    else if (nm === 'extra') c.extra = Number(el.value) || 0;
    else c[nm] = el.checked;
  };
  return DialogV2().wait({
    window: { title: `Forjar ${name}`, icon: 'fa-solid fa-hammer' },
    classes: ['t20tk-shell', 't20tk-dialog', 't20tk-forge-dialog'],
    position: { width: 720 },
    content: `<div class="t20tk-eng-confirm t20tk-fab-confirm t20tk-forge-confirm">${body()}</div>`,
    rejectClose: false,
    buttons: [
      { action: 'go', label: 'Forjar', default: true, callback: () => {
        const plan = forgePlan(info, src, pick, c);
        if (plan.problems.length && !gm) { ui.notifications.warn(plan.problems[0]); return null; }
        return { ...c, pick: { upgrades: [...pick.upgrades], material: pick.material, enchants: [...pick.enchants] }, plan };
      } },
      { action: 'cancel', label: 'Cancelar', callback: () => null }
    ],
    render: (event, dialog) => {
      paintTheme(getToolkitTheme()); // cores do preset do Toolkit, como nas outras janelas
      const box = dialog.element.querySelector('.t20tk-forge-confirm');
      box?.addEventListener('change', ev => { read(ev.target); box.innerHTML = body(); });
    }
  });
}

/** Efeito no ator que tira os PM sacrificados (JdA p. 334); some quando o fabricante destrói o item. */
export function sacrificeEffect({ item, pm, actor }) {
  return {
    name: `Mana sacrificada: ${item.name}`, img: item.img || 'icons/svg/aura.svg', origin: actor.uuid, disabled: false, transfer: false,
    changes: [{ key: 'system.attributes.pm.bonus.total', mode: 2, value: String(-pm), priority: 20 }],
    description: `<p>${pm} PM sacrificados para encantar ${escapeHtml(item.name)}. São perdidos para sempre, mas voltam se você destruir o item.</p>`,
    flags: { [MODULE_ID]: { [PM_FLAG]: { itemId: item.id, pm } } }
  };
}

/**
 * Teste da forja. "Rolar" usa o teste de perícia do sistema (abre a janela de aprimoramentos e poderes; Shift pula),
 * e soma depois os ajustes da forja (sem instrumentos, outros). Devolve { total, success } ou null se cancelou.
 */
async function rollForge(actor, name, test, take, verb = 'Forjar') {
  const extras = test.parts.slice(1);
  const extra = fixedBonus(extras);
  const extraTxt = extras.map(p => `${p.label} ${typeof p.value === 'number' ? sign(p.value) : p.value}`).join(', ');
  const speaker = ChatMessage.getSpeaker({ actor });
  const flavor = (total, success, how) => chatFlavor({ tool: 'fabricacao', title: `${verb} ${name}`, result: `${test.skill.label}${how}${extraTxt ? ` (${extraTxt})` : ''}: ${total} contra CD ${test.dc} · ${success ? 'sucesso' : 'falha'}`, tone: success ? 'success' : 'error' });
  if (take === 'roll' && typeof actor.rollPericia === 'function' && actor.system?.pericias?.[test.skill.key]) {
    const roll = await actor.rollPericia(test.skill.key, { message: false, event: { shiftKey: false } });
    if (!roll) return null;
    const total = roll.total + extra;
    const success = total >= test.dc;
    await roll.toMessage({ speaker, flavor: flavor(total, success, ''), flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: test.skill.key } } } });
    return { total, success };
  }
  const roll = await new Roll(take === 'ten' ? test.formula.replace(/^1d20/, '10') : test.formula, actor.getRollData()).evaluate();
  const success = roll.total >= test.dc;
  await roll.toMessage({ speaker, flavor: flavor(roll.total, success, take === 'ten' ? ' (escolheu 10)' : '') });
  return { total: roll.total, success };
}

/** Grava as melhorias e encantos no item (já na ficha) e cria os efeitos do sistema das novas. */
export async function applyForge(item, { before, after, price, basePrice, actorName = '', makerId = null, free = null }) {
  const prev = item.flags?.[MODULE_ID]?.forged ?? {};
  await item.update({
    'system.upgrades': upgradeFields(after),
    'system.preco': price,
    [`flags.${MODULE_ID}.basePrice`]: basePrice,
    [`flags.${MODULE_ID}.forged`]: { ...prev, basePrice, by: prev.by || actorName, makerId: prev.makerId || makerId, upgrades: after.upgrades.length, enchants: after.enchants.length, extra: extraUpgrades(after), ...(free?.length ? { free } : {}) }
  });
  await addUpgradeEffects(item, added(before, after));
  return item;
}

/**
 * Forja: `src` = { item } (da ficha: adicionar melhorias/encantos) ou { entry } (do catálogo: fabricar um item novo).
 * Devolve o item, ou null.
 */
/** Artista das Armas (Guia de Deuses Menores p. 38): uma semana, T$ 100 e Ofício (armeiro) na CD da arma. */
export async function artistOfArms(actor, item) {
  if (!actor?.isOwner) { ui.notifications.warn('Você não pode alterar esta ficha.'); return null; }
  const info = forgeInfo(actor), cat = forgeCategory(item);
  if (!info.rights.artista && !game.user?.isGM) { ui.notifications.warn('Precisa de Artista das Armas.'); return null; }
  if (cat !== 'arma') { ui.notifications.warn('Artista das Armas só serve para armas.'); return null; }
  const forged = item.flags?.[MODULE_ID]?.forged ?? {};
  if (forged.artista) { ui.notifications.warn(`${item.name} já recebeu Artista das Armas.`); return null; }
  const before = currentUpgrades(item), dc = baseDC(item), cost = GIFT_COST * 10;
  const list = artistChoices(cat, before.upgrades, item.name);
  if (!list.length) { ui.notifications.warn('Nenhuma melhoria disponível para esta arma.'); return null; }
  if (info.money < cost) { ui.notifications.warn(`${actor.name} não tem ${formatTC(cost)}.`); return null; }
  const pick = await DialogV2().wait({
    window: { title: `Artista das Armas: ${item.name}`, icon: 'fa-solid fa-hammer' }, rejectClose: false,
    content: `<p>Uma semana, ${formatTC(cost)} e Ofício (armeiro) CD ${dc}. A arma fica mágica e ganha uma melhoria fora do limite.</p><label class="t20tk-pl-field">Melhoria <select name="up">${list.map(u => `<option value="${u.key}">${escapeHtml(u.label)}</option>`).join('')}</select></label>`,
    buttons: [{ action: 'go', label: 'Infundir', default: true, callback: (event, button) => button.form.elements.up.value }, { action: 'cancel', label: 'Cancelar', callback: () => null }]
  });
  if (!pick || pick === 'cancel') return null;
  const r = await rollForge(actor, item.name, forgeTest(info, { cat, dc, skill: 'arme', tools: info.tools.arme }), 'roll', 'Infundir');
  if (!r) return null;
  await pay(actor, cost);
  if (r.success) {
    const after = { ...before, upgrades: [...before.upgrades, pick] };
    await applyForge(item, { before, after, price: Number(item.system?.preco) || 0, basePrice: baseItemPrice(item), actorName: actor.name, makerId: actor.id, free: [...freeUpgrades(item), pick] });
    await item.update({ [`flags.${MODULE_ID}.forged.artista`]: true });
  }
  await postCard(actor, {
    tool: 'fabricacao', tone: r.success ? 'success' : 'error', title: r.success ? 'Arma infundida' : 'Artista das Armas: falhou', subtitle: item.name,
    rows: [['Teste', `${r.total} contra CD ${dc}`], ...(r.success ? [['Melhoria', upgradeLabel(cat, pick)]] : []), ['Pago', formatTC(cost)], ['Tempo', '1 semana']],
    note: r.success ? 'A arma agora conta como mágica.' : ''
  });
  return r.success;
}

export async function forgeItem(actor, src) {
  if (!actor?.isOwner) return ui.notifications.warn('Você não pode alterar esta ficha.');
  const info = forgeInfo(actor);
  const choice = await confirmForge(actor, src, info);
  if (!choice) return null;
  const { plan } = choice;
  const { quote } = plan;
  const name = src.item?.name ?? src.entry.name;

  // Regra da mesa (01/11/2026): a matéria-prima se perde na falha. É paga logo depois do teste, para que fechar a
  // janela de rolagem do sistema (cancelar) não cobre nada.
  const r = await rollForge(actor, name, plan.test, choice.take);
  if (!r) return null;
  const paid = choice.pay && quote.cost > 0 ? await pay(actor, quote.cost) : null;
  const costRow = ['Matéria-prima', quote.cost ? `${formatTC(quote.cost)}${paid ? ' (pago)' : ' (a acertar)'}` : 'sem custo'];
  if (!r.success) {
    const lost = plan.existing && ruined(r.total, plan.test.dc);
    await postCard(actor, {
      tool: 'fabricacao', tone: 'error', title: 'Forja falhou', subtitle: name,
      rows: [['Teste', `${r.total} contra CD ${plan.test.dc}`], costRow, ['Tempo', quote.time]],
      note: lost ? 'Falhou por 5 ou mais: o item se estragou.' : 'A matéria-prima e o tempo foram gastos.'
    });
    if (lost) {
      const ok = await DialogV2().confirm({ window: { title: 'Item estragado' }, content: `<p>O teste falhou por 5 ou mais e <b>${escapeHtml(name)}</b> se estragou (JdA p. 167). Apagar o item da ficha?</p>`, rejectClose: false });
      if (ok) await src.item.delete();
    }
    return null;
  }

  let item = src.item ?? null;
  const basePrice = item ? baseItemPrice(item) : src.entry.price;
  if (!item) {
    const source = await fromUuid(src.entry.uuid);
    if (!source) return ui.notifications.error(`Não encontrei ${src.entry.name} no compêndio.`);
    const data = game.items.fromCompendium(source);
    foundry.utils.setProperty(data, 'system.qtd', Number(data.system?.qtd) || 1);
    [item] = await actor.createEmbeddedDocuments('Item', [data]);
  }
  await applyForge(item, { before: plan.before, after: plan.after, price: quote.price, basePrice, actorName: actor.name, makerId: actor.id, free: plan.free });
  if (quote.pm) {
    await actor.createEmbeddedDocuments('ActiveEffect', [sacrificeEffect({ item, pm: quote.pm, actor })]);
    const pm = actor.system?.attributes?.pm;
    if (pm && Number(pm.value) > Number(pm.max)) await actor.update({ 'system.attributes.pm.value': pm.max });
  }
  const list = k => plan.after[k].filter(x => !(plan.before?.[k] ?? []).includes(x));
  const ups = list('upgrades').map(k => upgradeLabel(plan.cat, k)).join(', ');
  const ens = list('enchants').map(k => enchantLabel(plan.cat, k)).join(', ');
  await postCard(actor, {
    tool: 'fabricacao', tone: 'success', title: plan.existing ? 'Item aprimorado' : 'Item forjado', subtitle: `${actor.name} · ${CATEGORIES[plan.cat].label}`,
    rows: [
      ['Teste', `${choice.take === 'ten' ? `escolheu 10 (${r.total})` : r.total} contra CD ${plan.test.dc}`],
      ...(ups ? [['Melhorias', ups]] : []),
      ...(plan.after.material && plan.after.material !== plan.before?.material ? [['Material', MATERIALS[plan.after.material]?.label ?? plan.after.material]] : []),
      ...(ens ? [['Encantos', ens]] : []),
      ['Preço', `T$ ${quote.price.toLocaleString('pt-BR')}`],
      costRow,
      ...(quote.pm ? [['PM sacrificados', String(quote.pm)]] : []),
      ['Tempo', quote.time]
    ],
    items: [{ name: item.name, img: item.img, note: quote.tier ? `item mágico ${quote.tier}` : '' }],
    note: ens ? 'Só os bônus fixos dos encantos são automáticos (com a automação de melhorias do item ligada); o resto está na descrição de cada um, na aba de melhorias do item.' : ''
  });
  return item;
}

/* ---------- consertar ---------- */

/**
 * Consertar (JdA p. 121): mesma CD de fabricar o item (com as melhorias e encantos que ele tem), uma hora e um décimo do
 * preço por tentativa; na falha, tempo e dinheiro se perdem e dá para tentar de novo. O item avariado ou
 * destruído (avaria-actions.js) volta a funcionar.
 */
export function repairPlan(info, item, c = {}) {
  const cat = forgeCategory(item);
  const state = currentUpgrades(item);
  const { dc } = forgeQuote({ basePrice: 0, cat, baseDC: baseDC(item), before: state, after: state });
  const test = forgeTest(info, { cat, dc, skill: c.skill, tools: c.tools ?? info.tools[CATEGORIES[cat].skill], extra: c.extra });
  return { cat, dc, test, cost: repairCost(item.system?.preco), time: REPAIR_TIME };
}

/** Abre o teste de conserto de um item da ficha. Devolve { success, total } ou null. */
export async function repairItem(actor, item) {
  if (!actor?.isOwner) return ui.notifications.warn('Você não pode alterar esta ficha.');
  const info = forgeInfo(actor);
  const skillKey = CATEGORIES[forgeCategory(item)].skill;
  const c = { tools: info.tools[skillKey], extra: 0, take: 'ten', pay: true };
  const body = () => {
    const { test, cost, time } = repairPlan(info, item, c);
    const enough = info.money >= cost;
    const chance = c.take === 'ten' ? (10 + test.bonus >= test.dc ? 100 : 0) : chanceOf(test.dc, test.bonus);
    const chip = (value, label) => `<label class="t20tk-chip ${c.take === value ? 'is-on' : ''}"><input type="radio" name="take" value="${value}" ${c.take === value ? 'checked' : ''} hidden> ${label}</label>`;
    return `<p><b>CD ${test.dc}</b> · ${escapeHtml(test.skill.label)} ${escapeHtml(sign(test.skill.value))} · tempo <b>${time}</b> · custo <b>${escapeHtml(formatTC(cost))}</b> <small>(um décimo do preço; você tem ${escapeHtml(formatTC(info.money))})</small></p>
      ${test.skill.trained ? '' : `<p class="t20tk-bz-warn">${escapeHtml(test.skill.label)} não está treinado.</p>`}
      <label class="t20tk-pl-field">Outros bônus ou penalidades <input type="number" name="extra" value="${Number(c.extra) || 0}" step="1"></label>
      <label class="t20tk-bz-check"><input type="checkbox" name="tools" ${c.tools ? 'checked' : ''}> Tenho os instrumentos de ofício${info.tools[skillKey] ? '' : ' <small>(não achei na ficha: −5)</small>'}</label>
      <div class="t20tk-wz-chips">${chip('ten', 'Escolher 10')}${chip('roll', 'Rolar')}</div>
      <p>Chance <b>${chance}%</b></p>
      <label class="t20tk-bz-check"><input type="checkbox" name="pay" ${c.pay && enough ? 'checked' : ''} ${enough ? '' : 'disabled'}> Descontar o custo do dinheiro (é gasto mesmo se o teste falhar)</label>`;
  };
  const go = await DialogV2().wait({
    window: { title: `Consertar ${item.name}`, icon: 'fa-solid fa-hammer' },
    position: { width: 520 },
    content: `<div class="t20tk-eng-confirm t20tk-repair-confirm">${body()}</div>`,
    rejectClose: false,
    buttons: [{ action: 'go', label: 'Consertar', default: true, callback: () => true }, { action: 'cancel', label: 'Cancelar', callback: () => null }],
    render: (event, dialog) => {
      const box = dialog.element.querySelector('.t20tk-repair-confirm');
      box?.addEventListener('change', ({ target: el }) => {
        if (el.name === 'take') c.take = el.value;
        else if (el.name === 'extra') c.extra = Number(el.value) || 0;
        else if (el.name) c[el.name] = el.checked;
        box.innerHTML = body();
      });
    }
  });
  if (go !== true) return null;
  const plan = repairPlan(info, item, c);
  const r = await rollForge(actor, item.name, plan.test, c.take, 'Consertar');
  if (!r) return null;
  const paid = c.pay && plan.cost > 0 ? await pay(actor, plan.cost) : null;
  if (r.success) await restoreItem(item);
  await postCard(actor, {
    tool: 'fabricacao', tone: r.success ? 'success' : 'error', title: r.success ? 'Item consertado' : 'O conserto falhou', subtitle: item.name,
    rows: [['Teste', `${r.total} contra CD ${plan.dc}`], ['Custo', `${formatTC(plan.cost)}${paid ? ' (pago)' : ' (a acertar)'}`], ['Tempo', plan.time]],
    note: r.success ? '' : 'O tempo e o dinheiro foram gastos. Dá para tentar de novo.'
  });
  return r;
}

/** O fabricante destruiu o item encantado: os PM sacrificados voltam (JdA p. 334). */
async function onDeleteItem(item, options, userId) {
  if (userId !== game.user?.id) return;
  const actor = item.parent;
  if (!actor?.effects) return;
  const ids = actor.effects.filter(e => e.flags?.[MODULE_ID]?.[PM_FLAG]?.itemId === item.id).map(e => e.id);
  if (!ids.length) return;
  await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  ui.notifications.info(`${actor.name}: os PM sacrificados em ${item.name} voltaram.`);
}

export function installForja() {
  Hooks.on('deleteItem', onDeleteItem);
}
