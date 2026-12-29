/**
 * Fabricação — ações na ficha: catálogo de receitas (compêndios), poções e pergaminhos (magias da ficha),
 * teste de Ofício, pagar a matéria-prima, pôr o item na ficha, comer (refeição do dia como efeito ativo de 1 dia)
 * e os ganchos de descanso e de virada do dia.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorPowers, actorLevel, actorClasses } from '../core/t20.js';
import { getCompendiumIndex, getSpellIndex } from '../core/spell-index.js';
import { sheetSkills, sheetPowers } from '../core/sheet-skills.js';
import { skillSubstitutes, textBonuses, testParts, fixedBonus, allFixed, testFormula, chanceOf, canChooseZero } from '../core/skill-test.js';
import { coinsOf, totalTC, formatTC, pay } from '../core/wallet.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import {
  CRAFT_SKILLS, craftTime, craftSeconds, canFast, UNSTABLE, classifyRecipe, materialCost, recipeCost, craftCheck, canUnstable, craftedName,
  foodBenefit, isSpecialFood, benefitLines, foodEffects, foodFlag, expiredFood, restBonus, tempAfter,
  canQuickSynthesis, craftUnits, magicRights, magicRecipe, magicAllowed, magicMaterialCost, augmentTag, bakeDamage,
  planHours, planTotals, planTimeText, planSeconds, planTake
} from './fabricacao-rules.js';
import { mealBatch, MAX_MEALS } from './forja-rules.js';
import { CASTER_CLASSES, maxCircle } from '../core/caster-rules.js';
import { DRINK_DC, combinedDish, dishBlocked, mergeBenefit } from './frade-rules.js';
import { SPICE, dishOf, dishRecipe, dishChanges, spiceBenefit } from './culinaria-rules.js';
import { restPlan, noFoodReason, tiredByArmor } from './descanso-rules.js';
import { isEquipped } from '../melhorias/acessorios.js';
import { getTableRules } from '../core/table-rules.js';
import { FAST_PENALTY } from './tempo-rules.js';
import { toolkitDialog } from '../ui/dialog.js';
import { currentPlace } from '../mestre/lugares-actions.js';
import { placeRest } from '../mestre/lugares-rules.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { grantTemp } from '../core/temporarios.js';
import { canSystemRoll, systemSkillRoll } from '../core/system-roll.js';

const DialogV2 = toolkitDialog;
const pmNow = actor => (Number(actor?.system?.attributes?.pm?.value) || 0) + (Number(actor?.system?.attributes?.pm?.temp) || 0);
const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/* ---------- catálogo ---------- */

let catalog = null;

/**
 * Receitas de todos os compêndios de Item: comidas e alquímicos (sistema primeiro, depois módulos).
 * Refeito quando o índice comum muda (inclusive pelo "Recarregar compêndios" de outra janela).
 */
export async function getRecipeCatalog({ refresh = false } = {}) {
  const src = getCompendiumIndex({ refresh });
  if (catalog?.src === src) return catalog.list;
  const out = [];
  for (const { pack, entries } of await src) {
    const label = pack.metadata?.label ?? pack.collection;
    for (const e of entries) {
      const recipe = classifyRecipe(e);
      if (!recipe) continue;
      out.push(Object.freeze({
        ...recipe, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, key: fold(e.name), img: e.img,
        book: e.system?.source ?? '', packLabel: label, core: pack.collection.startsWith('tormenta20.'),
        description: e.system?.description?.value ?? ''
      }));
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || (b.core - a.core));
  catalog = { src, list: Object.freeze(out) };
  return catalog.list;
}

/* ---------- ficha ---------- */

/** Instrumentos de ofício na ficha para `skill` (o item do sistema é um só; o nome pode trazer o Ofício entre parênteses). */
export function hasTools(actor, skill) {
  const want = CRAFT_SKILLS[skill]?.short ?? '';
  return [...(actor?.items ?? [])].some(i => {
    const name = fold(i.name);
    if (!/instrumentos? de oficio/.test(name)) return false;
    const spec = name.match(/\(([^)]+)\)/)?.[1];
    return !spec || spec.includes(want);
  });
}

/**
 * Perícia da ficha usada pela receita. Ofício (escriba) não existe no sistema: é a perícia personalizada
 * (ofiN) cujo rótulo fala em escriba; a treinada tem preferência.
 */
export function craftSkillOf(skills, skill) {
  if (skill !== 'escr') return skills.find(s => s.key === skill) ?? null;
  const all = skills.filter(s => /escriba/.test(fold(s.label)) || s.key === 'escr');
  return all.find(s => s.trained) ?? all[0] ?? null;
}

/** O que a janela precisa saber da ficha. */
export function crafterInfo(actor) {
  const skills = sheetSkills(actor);
  return {
    skills: { cozi: craftSkillOf(skills, 'cozi'), alqu: craftSkillOf(skills, 'alqu'), escr: craftSkillOf(skills, 'escr') },
    tools: { cozi: hasTools(actor, 'cozi'), alqu: hasTools(actor, 'alqu'), escr: hasTools(actor, 'escr') },
    mestreCuca: hasPower(actor, 'Mestre Cuca'),
    instavel: hasPower(actor, 'Catalizador Instável') || hasPower(actor, 'Catalisador Instável'),
    sintese: hasPower(actor, 'Síntese Rápida'),
    meal: mealPowers(actor),
    rights: { ...magicRights(actorPowers(actor).map(p => p.name)), divineCircle: divineCircle(actor) },
    god: String(actor.system?.detalhes?.divindade ?? ''),
    level: actorLevel(actor) || 1,
    fastCraft: !!getTableRules().fastCraft,
    cooking: !!getTableRules().advancedCooking,
    money: totalTC(coinsOf(actor)),
    pm: pmNow(actor)
  };
}

/* ---------- poções e pergaminhos ---------- */

/** Maior círculo divino da ficha: a melhor classe conjuradora divina, ou a maior magia divina conhecida. */
export function divineCircle(actor) {
  const known = [...(actor?.items ?? [])].filter(i => i.type === 'magia' && ['div', 'uni'].includes(i.system?.tipo)).reduce((m, i) => Math.max(m, Number(i.system?.circulo) || 1), 0);
  const byLevel = actorClasses(actor).reduce((m, c) => {
    const def = CASTER_CLASSES[c.key];
    return def?.tradition === 'div' ? Math.max(m, maxCircle(def.table, c.level)) : m;
  }, 0);
  return Math.max(known, byLevel);
}


/** Magias da ficha (as que a pessoa conhece; no Inventor, as fórmulas do livro). */
export const sheetSpells = actor => [...(actor?.items ?? [])].filter(i => i.type === 'magia')
  .sort((a, b) => (Number(a.system?.circulo) || 0) - (Number(b.system?.circulo) || 0) || a.name.localeCompare(b.name, 'pt-BR'));

/** Receitas de poção e pergaminho de cada magia da ficha: [{ spell, scroll, potion }], com { recipe, ok, reason }. */
export function spellRecipes(actor, info = crafterInfo(actor)) {
  return sheetSpells(actor).map(spell => {
    const one = kind => {
      const recipe = magicRecipe(spell, kind);
      return { recipe, ...magicAllowed(recipe, info.rights) };
    };
    const drink = magicRecipe(spell, 'pocao', { drink: true });
    return { spell, scroll: one('pergaminho'), potion: one('pocao'), drink: { recipe: drink, ...magicAllowed(drink, info.rights) } };
  });
}

const SKILL_PATTERN = {
  cozi: 'of[ií]cio\\s*[(:]?\\s*cozinheiro\\)?|(?:qualquer\\s+)?outro\\s+of[ií]cio',
  alqu: 'of[ií]cio\\s*[(:]?\\s*alquimista\\)?|(?:qualquer\\s+)?outro\\s+of[ií]cio',
  escr: 'of[ií]cio\\s*[(:]?\\s*escriba\\)?|(?:qualquer\\s+)?outro\\s+of[ií]cio'
};

/**
 * Teste de fabricação com as escolhas `c` = { skill, text: {id: bool}, extra, units, tools, fast }.
 * Devolve { skill, options, texts, parts, bonus, fixed, formula, dc }.
 */
export function craftTest(actor, recipe, c = {}) {
  const skills = sheetSkills(actor);
  const main = craftSkillOf(skills, recipe.skill) ?? { key: recipe.skill, label: CRAFT_SKILLS[recipe.skill].label, value: 0, trained: false };
  const fromPowers = skillSubstitutes(sheetPowers(actor, main.key), skills, { key: main.key, pattern: SKILL_PATTERN[recipe.skill] });
  const fromText = recipe.substitutes.map(k => skills.find(s => s.key === k)).filter(Boolean).map(s => ({ key: s.key, label: s.label, source: recipe.name }));
  const options = [{ ...main, label: CRAFT_SKILLS[recipe.skill].label, source: '' }, ...[...fromPowers, ...fromText].filter((s, i, a) => s.key !== main.key && a.findIndex(x => x.key === s.key) === i).map(s => ({ ...skills.find(x => x.key === s.key), source: s.source }))];
  const skill = options.find(o => o.key === c.skill) ?? options[0];
  const texts = textBonuses(sheetPowers(actor, skill.key), skill.key === main.key ? CRAFT_SKILLS[recipe.skill].short : skill.label);
  const { dc, mods } = craftCheck(recipe, { units: c.units ?? 1, tools: c.tools ?? true, meal: mealPowers(actor), fast: !!c.fast, freeDouble: magicRights(actorPowers(actor).map(p => p.name)).scrollDouble });
  const extras = [...mods];
  for (const t of texts) if (c.text?.[t.id] && !t.onSheet) extras.push({ label: t.source, value: t.value });
  if (c.extra) extras.push({ label: 'Outros', value: Number(c.extra) || 0 });
  const parts = testParts({ skillLabel: skill.label, skillValue: skill.value, extras });
  return { skill, options, texts, parts, bonus: fixedBonus(parts), fixed: allFixed(parts), formula: testFormula(parts), dc };
}

/** Origens que mexem nos pratos para várias pessoas (JdA p. 90 e 95). */
export const mealPowers = actor => ({ gororoba: hasPower(actor, 'Gororoba'), feijao: hasPower(actor, 'Água no Feijão') });

const chanceFor = (take, dc, bonus) => (take === 'zero' ? 100 : take === 'ten' ? (10 + bonus >= dc ? 100 : 0) : chanceOf(dc, bonus));

/* ---------- fabricar ---------- */

/** Receita como está agora no diálogo: poções recalculam preço e CD com os aprimoramentos escolhidos. */
function currentRecipe(base, spell, c, info) {
  const second = c.second ? (info.specials ?? []).find(r => r.uuid === c.second) : null;
  if (base.spellId && spell) {
    const r = magicRecipe(spell, base.kind, { chosen: c.aug, psico: base.psico, drink: base.drink });
    return r.drink && second ? { ...r, dc: r.dc + DRINK_DC, second, extraCost: materialCost(second.price, { units: 1 }) } : r;
  }
  const r = tableRecipe(base, info, { spice: c.spice });
  if (r.kind !== 'prato' || !second || second.uuid === base.uuid) return r;
  return { ...r, ...combinedDish(r, tableRecipe(second, info)), second };
}

/** Receita pelas regras da mesa: com a Culinária avançada, custo e CD de cada prato (Heróis de Arton p. 307). */
export const tableRecipe = (recipe, info, o = {}) => (info?.cooking ? dishRecipe(recipe, o) : recipe);

/** Unidades e matéria-prima (TC) com as escolhas `c`. */
function craftAmount(recipe, info, c) {
  const unstable = !!c.unstable && canUnstable(recipe);
  if (recipe.kind === 'prato') {
    // Até cinco pratos; com Água no Feijão, cinco pelo custo de um (JdA p. 90 e 162).
    const units = Math.max(1, Math.min(MAX_MEALS, Number(c.units) || 1));
    if (recipe.group) return { unstable: false, units, cost: recipeCost(recipe) };
    const { paidUnits } = mealBatch(units, info.meal ?? {});
    return { unstable: false, units, cost: materialCost(recipe.price, { units: paidUnits }) };
  }
  const units = unstable ? 1 : craftUnits({ two: c.units > 1, synthesis: !!c.synthesis && canQuickSynthesis(recipe) });
  const cost = recipe.spellId
    ? magicMaterialCost(recipe, { units, rights: info.rights, unstable }) + (recipe.extraCost ?? 0) * units
    : materialCost(recipe.price, { units, half: unstable });
  return { unstable, units, cost };
}

/**
 * Diálogo do teste: perícia, bônus, duas unidades, Síntese Rápida, instrumentos, aprimoramentos (poções), pagar,
 * Catalisador Instável. Devolve as escolhas ou null.
 */
async function confirmCraft(actor, base, info, spell = null) {
  // Segundo prato (Cozinheiro da Abadia) ou bebida especial (Zelador dos Vinhedos).
  const combine = (base.kind === 'prato' && info.rights.abadia) || base.drink;
  info.specials = combine ? (await getRecipeCatalog()).filter(r => r.kind === 'prato' && r.priced && isSpecialFood(foodBenefit(r.description)) && !dishBlocked(r.name, info.god)
    && (base.drink ? isDrink(r) : r.uuid !== base.uuid)) : [];
  const secondField = recipe => (info.specials.length && (recipe.kind === 'prato' || recipe.drink) ? `<label class="t20tk-pl-field">${recipe.drink ? `Bebida especial (CD +${DRINK_DC} e o custo dela)` : 'Combinar com outro prato (Cozinheiro da Abadia: um teste, custo dos dois)'}
    <select name="second"><option value="">${recipe.drink ? 'bebida comum' : 'nenhum'}</option>${info.specials.map(r => `<option value="${escapeHtml(r.uuid)}" ${recipe.second?.uuid === r.uuid ? 'selected' : ''}>${escapeHtml(r.name)} (T$ ${r.price})</option>`).join('')}</select></label>` : '');
  const c = { skill: null, text: {}, extra: 0, units: tableRecipe(base, info).group ? MAX_MEALS : 1, spice: false, synthesis: info.sintese, second: '', tools: info.tools[base.skill], take: 'ten', pay: true, unstable: false, fast: false, aug: {} };
  const gm = !!game.user?.isGM;
  const body = () => {
    const recipe = currentRecipe(base, spell, c, info);
    const { unstable, units, cost } = craftAmount(recipe, info, c);
    const test = craftTest(actor, recipe, c);
    const enough = info.money >= cost;
    const zeroOk = canChooseZero(test.dc, test.parts);
    if (c.take === 'zero' && !zeroOk) c.take = 'ten';
    const chance = chanceFor(c.take, test.dc, test.bonus);
    const chip = (name, value, on, label, title = '') => `<label class="t20tk-chip ${on ? 'is-on' : ''}" ${title ? `title="${escapeHtml(title)}"` : ''}><input type="radio" name="${name}" value="${escapeHtml(value)}" ${on ? 'checked' : ''} hidden> ${label}</label>`;
    const skills = test.options.map(o => chip('skill', o.key, o.key === test.skill.key, `${escapeHtml(o.label)} ${escapeHtml(sign(o.value))}`, o.source ? `Pelo texto de ${o.source}` : '')).join('');
    const texts = test.texts.length ? `<div class="t20tk-wz-chips">${test.texts.map(t => `<label class="t20tk-bz-check" title="${escapeHtml(t.text)}"><input type="checkbox" name="text.${escapeHtml(t.id)}" ${c.text[t.id] ? 'checked' : ''} ${t.onSheet ? 'disabled' : ''}> ${escapeHtml(t.source)} ${t.onSheet ? '(já na ficha)' : `+${t.value}`}</label>`).join('')}</div>` : '';
    const takes = [chip('take', 'ten', c.take === 'ten', 'Escolher 10', 'Fabricar não é situação de pressão'), chip('take', 'roll', c.take === 'roll', 'Rolar'),
      zeroOk ? chip('take', 'zero', c.take === 'zero', 'Escolher 0', `O resultado é só o bônus (${test.bonus})`) : ''].join('');
    const formula = c.take === 'zero' ? `0 + ${test.bonus}` : c.take === 'ten' ? test.formula.replace(/^1d20/, '10') : test.formula;
    const trained = test.skill.key !== test.options[0].key || test.skill.trained;
    const magic = recipe.spellId ? ` · ${recipe.circle}º círculo, ${recipe.pm} PM` : '';
    const augs = recipe.kind === 'pocao' && recipe.augments.length ? `<div class="t20tk-wz-field"><span>Aprimoramentos</span><div class="t20tk-fab-augs">${recipe.augments.map(a => a.repeat
      ? `<label class="t20tk-pl-field">${escapeHtml(a.name)} <small>(+${a.cost} PM cada)</small> <input type="number" name="aug.${escapeHtml(a.id)}" value="${Number(c.aug[a.id]) || 0}" min="0" step="1"></label>`
      : `<label class="t20tk-bz-check"><input type="checkbox" name="aug.${escapeHtml(a.id)}" ${c.aug[a.id] ? 'checked' : ''}> ${escapeHtml(a.name)} <small>(+${a.cost} PM)</small></label>`).join('')}</div>
      <p class="t20tk-bz-meta">PM da poção: <b>${recipe.pm}</b> (limite: ${info.level}, seu nível) · preço T$ ${recipe.price.toLocaleString('pt-BR')}</p>
      ${recipe.pm > info.level ? `<p class="t20tk-bz-warn">Acima do seu limite de gasto de PM (${info.level}).</p>` : ''}</div>` : '';
    const allowed = recipe.spellId ? magicAllowed(recipe, info.rights) : { ok: true };
    return `${allowed.ok ? '' : `<p class="t20tk-bz-warn">${escapeHtml(allowed.reason)}</p>`}${unstable ? `<p class="t20tk-bz-note"><b>Catalisador Instável</b>: ação completa e ${UNSTABLE.pm} PM, sem teste, metade do custo. O item só dura até o fim da cena.</p>` : `
      <p><b>CD ${test.dc}</b> <small>(${escapeHtml(recipe.kindLabel.toLowerCase())}${escapeHtml(magic)})</small>${recipe.notes.length ? ` · <small>${escapeHtml(recipe.notes.join(' '))}</small>` : ''}</p>
      <div class="t20tk-wz-field"><span>Teste</span><div class="t20tk-wz-chips">${skills}</div>${texts}
        <label class="t20tk-pl-field">Outros bônus ou penalidades <input type="number" name="extra" value="${Number(c.extra) || 0}" step="1"></label>
        <p class="t20tk-bz-meta">${test.parts.map(p => `${escapeHtml(p.label)} ${escapeHtml(typeof p.value === 'number' ? sign(p.value) : String(p.value))}`).join(' · ')}</p>
      </div>
      ${trained ? '' : `<p class="t20tk-bz-warn">${escapeHtml(CRAFT_SKILLS[recipe.skill].label)} não está treinado: Ofício só pode ser usado por quem é treinado.</p>`}
      <div class="t20tk-wz-chips">${takes}</div>
      <p>Teste: <b>${escapeHtml(formula)}</b> · chance <b>${chance}%</b></p>`}
      ${augs}
      <div class="t20tk-wz-chips">
        ${recipe.kind === 'prato'
          ? `<label class="t20tk-pl-field">Pratos <select name="meals">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${Number(c.units) === n ? 'selected' : ''}>${n}</option>`).join('')}</select> <small>(${recipe.group ? `uma fornada serve até cinco pessoas: Culinária avançada, Heróis de Arton p. 307)</small></label>
            <label class="t20tk-bz-check"><input type="checkbox" name="spice" ${c.spice ? 'checked' : ''}> Tempero especial (CD +${SPICE.dc}, T$ ${SPICE.price} de especiarias)</label>` : `mais de um: −5 no teste, paga todos${info.meal?.gororoba ? '; Gororoba: dois sem −5' : ''}${info.meal?.feijao ? '; Água no Feijão: cinco sem −5, pelo custo de um' : ''})</small></label>`}`
          : `<label class="t20tk-bz-check"><input type="checkbox" name="two" ${c.units > 1 ? 'checked' : ''} ${unstable ? 'disabled' : ''}> Duas unidades (${recipe.kind === 'pergaminho' && info.rights.scrollDouble ? 'Copista: sem penalidade' : '−5 no teste'}, paga as duas)</label>`}
        ${secondField(recipe)}
        ${info.sintese && canQuickSynthesis(recipe) ? `<label class="t20tk-bz-check"><input type="checkbox" name="synthesis" ${c.synthesis ? 'checked' : ''} ${unstable ? 'disabled' : ''}> Síntese Rápida (o dobro de doses, paga cada uma)</label>` : ''}
        ${info.fastCraft && canFast(recipe) ? `<label class="t20tk-bz-check" title="Regra opcional: Fabricação acelerada (Tormenta20 1ª edição, p. 121)"><input type="checkbox" name="fast" ${c.fast ? 'checked' : ''} ${unstable ? 'disabled' : ''}> Tempo menor: ${craftTime(recipe, { fast: true })} em vez de ${craftTime(recipe)} (${sign(FAST_PENALTY)} no teste)</label>` : ''}
        <label class="t20tk-bz-check"><input type="checkbox" name="tools" ${c.tools ? 'checked' : ''} ${unstable ? 'disabled' : ''}> Tenho os instrumentos de ofício${info.tools[recipe.skill] ? '' : ' <small>(não achei na ficha: −5)</small>'}</label>
        ${info.instavel && canUnstable(recipe) ? `<label class="t20tk-bz-check"><input type="checkbox" name="unstable" ${c.unstable ? 'checked' : ''}> Catalisador Instável (${UNSTABLE.pm} PM, você tem ${info.pm})</label>` : ''}
      </div>
      <p>Matéria-prima: <b>${escapeHtml(formatTC(cost))}</b>${units > 1 ? ` (${units} unidades)` : ''}${recipe.kind === 'pergaminho' && info.rights.scrollHalf ? ' <small>(metade: Tinta do Mago e Escrever Pergaminho)</small>' : ''} · tempo: <b>${unstable ? 'ação completa' : craftTime(recipe, c)}</b> · você tem ${escapeHtml(formatTC(info.money))}</p>
      <label class="t20tk-bz-check"><input type="checkbox" name="pay" ${c.pay && enough ? 'checked' : ''} ${enough ? '' : 'disabled'}> Descontar a matéria-prima do dinheiro (é gasta mesmo se o teste falhar)${enough ? '' : ' <small>(dinheiro insuficiente: acerte com o mestre)</small>'}</label>
      ${gm && !unstable ? `<label class="t20tk-bz-check"><input type="checkbox" name="advance" ${c.advance ? 'checked' : ''}> Avançar ${craftTime(recipe, c)} no relógio do mundo</label>` : ''}`;
  };
  const read = el => {
    const name = el.name;
    if (!name) return;
    if (['skill', 'take', 'second'].includes(name)) c[name] = el.value;
    else if (name === 'extra') c.extra = Number(el.value) || 0;
    else if (name === 'two') c.units = el.checked ? 2 : 1;
    else if (name === 'meals') c.units = Number(el.value) || 1;
    else if (name.startsWith('text.')) c.text[name.slice(5)] = el.checked;
    else if (name.startsWith('aug.')) c.aug[name.slice(4)] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : Math.max(0, Number(el.value) || 0);
    else c[name] = el.checked;
  };
  const description = base.description ? `<details class="t20tk-disclosure t20tk-eng-desc"><summary>Descrição${base.spellId ? ' da magia' : ''}</summary><div class="t20tk-disclosure-body t20tk-bz-description">${base.description}</div></details>` : '';
  return DialogV2().wait({
    window: { title: `Fabricar ${base.name}`, icon: 'fa-solid fa-mortar-pestle' },
    position: { width: 660 },
    content: `${description}<div class="t20tk-eng-confirm t20tk-fab-confirm">${body()}</div>`,
    rejectClose: false,
    buttons: [
      { action: 'go', label: 'Fabricar', default: true, callback: () => {
        const recipe = currentRecipe(base, spell, c, info);
        if (recipe.kind === 'pocao' && recipe.pm > info.level && !gm) { ui.notifications.warn(`A poção passa do seu limite de gasto de PM (${info.level}).`); return null; }
        return { ...c, recipe, ...craftAmount(recipe, info, c), test: craftTest(actor, recipe, c) };
      } },
      { action: 'cancel', label: 'Cancelar', callback: () => null }
    ],
    render: (event, dialog) => {
      const box = dialog.element.querySelector('.t20tk-fab-confirm');
      box?.addEventListener('change', ev => { read(ev.target); box.innerHTML = body(); });
    }
  });
}

/**
 * Rola (ou escolhe 10 / 0) e posta no chat. Devolve { total, success }, ou null se fechou a janela do sistema.
 * Com `system`, "Rolar" usa o teste de perícia do sistema (janela com poderes e aprimoramentos) e soma depois
 * os ajustes da receita (duas unidades, sem instrumentos, textos de poderes, outros).
 */
async function rollCraft(actor, recipe, test, take, { quietTen = false, system = false } = {}) {
  const title = `Fabricar ${recipe.name}`;
  if (take === 'zero') return { total: test.bonus, success: true };
  if (system && take === 'roll' && canSystemRoll(actor, test.skill.key)) {
    const extras = test.parts.slice(1);
    const roll = await systemSkillRoll(actor, test.skill.key);
    if (!roll) return null;
    let total = roll.total + fixedBonus(extras);
    for (const p of extras) if (typeof p.value === 'string' && /\d*d\d/i.test(p.value)) total += (await new Roll(p.value, actor.getRollData()).evaluate()).total;
    const extraTxt = extras.map(p => `${p.label} ${typeof p.value === 'number' ? sign(p.value) : p.value}`).join(', ');
    const success = total >= test.dc;
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title, result: `${test.skill.label}${extraTxt ? ` (${extraTxt})` : ''}: ${total} contra CD ${test.dc} · ${success ? 'sucesso' : 'falha'}`, tone: success ? 'success' : 'error' }), flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: test.skill.key } } } });
    return { total, success };
  }
  const roll = await new Roll(take === 'ten' ? test.formula.replace(/^1d20/, '10') : test.formula, actor.getRollData()).evaluate();
  const success = roll.total >= test.dc;
  if (quietTen && take === 'ten') return { total: roll.total, success };
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title, result: `${test.skill.label}${take === 'ten' ? ' (escolheu 10)' : ''} contra CD ${test.dc}: ${success ? 'sucesso' : 'falha'}`, tone: success ? 'success' : 'error' }) });
  return { total: roll.total, success };
}

/**
 * Dados do item fabricado. Comidas perdem o efeito "no uso" transferido do compêndio (o bônus só vale depois de comer,
 * e aí vem da refeição do dia); quem tem Mestre Cuca deixa a marca no prato.
 */
export function craftedItemData(source, recipe, { units = 1, mestreCuca = false, tempero = false, unstable = false, actorName = '' } = {}) {
  const data = foundry.utils.deepClone(source);
  delete data._id;
  data.name = craftedName(data.name, { unstable });
  foundry.utils.setProperty(data, 'system.qtd', units);
  if (recipe.kind === 'prato') data.effects = (data.effects ?? []).filter(e => !(e.transfer && e.flags?.tormenta20?.onuse));
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.crafted`, { by: actorName, kind: recipe.kind, mestreCuca: recipe.kind === 'prato' && mestreCuca, tempero: recipe.kind === 'prato' && tempero, unstable });
  return data;
}

const MAGIC_IMG = Object.freeze({
  Pergaminho: 'systems/tormenta20/icons/itens/itens-magicos/pergaminho.webp',
  'Poção': 'systems/tormenta20/icons/itens/itens-magicos/pocao.webp',
  Granada: 'systems/tormenta20/icons/itens/itens-magicos/pocao-granada.webp',
  'Óleo': 'systems/tormenta20/icons/itens/itens-magicos/pocao-oleo.webp'
});

/**
 * Poção ou pergaminho a partir da magia da ficha, como o sistema faz ("Escrever pergaminho" na ficha da magia e
 * "Preparar poção" na janela de uso): item `consumivel` com `system.tipo` scroll/potion, preço 30 × PM², custo 0 PM e
 * `flags.core.sourceId` apontando para a magia (o Escriba Arcano lê essa origem para copiar o pergaminho).
 * Pergaminho guarda todos os aprimoramentos (quem ativa pode pagar por eles). Poção guarda só os escolhidos, já pagos:
 * os que somam dano/cura entram na rolagem; os outros ficam como efeito "no uso" sem custo, para marcar ao usar.
 */
export function magicItemData(spell, recipe, { units = 1, unstable = false, actorName = '' } = {}) {
  const src = typeof spell?.toObject === 'function' ? spell.toObject() : foundry.utils.deepClone(spell);
  const data = { ...src };
  delete data._id;
  delete data._stats;
  delete data.folder;
  data.type = 'consumivel';
  const label = recipe.kind === 'pergaminho' ? 'Pergaminho' : recipe.kindLabel;
  const augmented = recipe.kind === 'pocao' && recipe.chosen.length;
  data.name = craftedName(`${recipe.name}${augmented ? ` (${recipe.pm} PM)` : ''}`, { unstable });
  data.img = MAGIC_IMG[label] ?? MAGIC_IMG['Poção'];
  const system = foundry.utils.deepClone(src.system ?? {});
  system.tipo = recipe.kind === 'pergaminho' ? 'scroll' : 'potion';
  system.qtd = units;
  system.espacos = 0.5;
  system.preco = recipe.price;
  system.ativacao = { ...(system.ativacao ?? {}), custo: 0 };
  let effects = foundry.utils.deepClone(src.effects ?? []);
  if (recipe.kind === 'pocao') {
    const { rolls, baked } = bakeDamage(system.rolls ?? [], effects, recipe.chosen);
    system.rolls = rolls;
    const chosen = new Map(recipe.chosen.map(a => [a.id, a]));
    const kept = [];
    for (const e of effects) {
      const id = e._id ?? e.id;
      if (!e.flags?.tormenta20?.onuse) { kept.push(e); continue; }
      const pick = chosen.get(id);
      if (!pick || baked.has(id)) continue;
      for (let i = 0; i < pick.times; i++) {
        const copy = foundry.utils.deepClone(e);
        delete copy._id;
        copy.name = `Já incluído: ${e.name}`;
        foundry.utils.setProperty(copy, 'flags.tormenta20.custo', '0');
        kept.push(copy);
      }
    }
    effects = kept;
    if (augmented) {
      const list = recipe.chosen.map(a => `${a.name}${a.times > 1 ? ` (×${a.times})` : ''}`).join('; ');
      system.description = { ...(system.description ?? {}), value: `<p><b>Aprimoramentos (já pagos na fabricação):</b> ${escapeHtml(list)}.</p>${system.description?.value ?? ''}` };
    }
  }
  data.system = system;
  data.effects = effects;
  data.flags = {
    core: { sourceId: spell?.uuid ?? null },
    [MODULE_ID]: { crafted: { by: actorName, kind: recipe.kind, spell: recipe.spellName, pm: recipe.pm, augments: augmentTag(recipe.chosen), unstable } }
  };
  return data;
}

/** Segundo prato no mesmo item: o texto fica guardado, para os dois efeitos valerem ao comer. */
function addSecond(data, second) {
  data.name = `${data.name} e ${second.name}`;
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.crafted.second`, { name: second.name, description: second.description });
  foundry.utils.setProperty(data, 'system.description.value', `${data.system?.description?.value ?? ''}<hr><p><b>${escapeHtml(second.name)}</b></p>${second.description}`);
}

const isDrink = r => /bebida|\b(?:beber|bebe|cerveja|vinho|hidromel|licor|aguardente|rum|ch[aá])\b/i.test(`${r.name} ${r.description}`);

/** Mesmo item já na ficha (mesmo nome, mesma marca de Mestre Cuca e mesmos aprimoramentos), para empilhar. */
function stackTarget(actor, data) {
  const mark = d => { const f = d?.flags?.[MODULE_ID]?.crafted ?? {}; return `${!!f.mestreCuca}|${!!f.tempero}|${f.augments ?? ''}`; };
  const want = mark(data);
  return [...actor.items].find(i => i.type === 'consumivel' && i.name === data.name && mark(i) === want) ?? null;
}

/**
 * Fabrica a receita na ficha. Devolve o item criado/atualizado, ou null.
 * `spell`: a magia da ficha, para poções e pergaminhos (receita de `magicRecipe`).
 */
export async function craftRecipe(actor, base, { spell = null } = {}) {
  if (!actor?.isOwner) return ui.notifications.warn('Você não pode alterar esta ficha.');
  if (!base.priced && !game.user.isGM && !(getTableRules().advancedCooking && dishOf(base.name))) return ui.notifications.warn(`${base.name} não tem preço no compêndio: combine o custo com o mestre.`);
  const info = crafterInfo(actor);
  const blockedDish = dishBlocked(base.name, info.god);
  if (blockedDish && !game.user.isGM) return ui.notifications.warn(blockedDish);
  if (base.spellId) {
    spell ??= actor.items.get(base.spellId);
    if (!spell) return ui.notifications.warn('A magia não está mais na ficha.');
    const allowed = magicAllowed(base, info.rights);
    if (!allowed.ok && !game.user.isGM) return ui.notifications.warn(allowed.reason);
  }
  const choice = await confirmCraft(actor, base, info, spell);
  if (!choice) return null;
  const { recipe, unstable, units, cost } = choice;
  if (unstable && pmNow(actor) < UNSTABLE.pm) return ui.notifications.warn(`PM insuficientes: o Catalisador Instável custa ${UNSTABLE.pm} PM.`);

  // Regra da mesa (decidida em 01/11/2026): o que o texto chama de custo é gasto qualquer que seja o resultado,
  // a menos que o texto diga o contrário. A matéria-prima sai antes do teste e se perde na falha.
  // Rolando pela janela do sistema, paga depois de rolar (fechar a janela não gasta nada); o resultado não muda isso.
  let paid = null;
  const payNow = async () => { paid = choice.pay && cost > 0 ? await pay(actor, cost) : null; };
  const costRow = () => ['Matéria-prima', cost ? `${formatTC(cost)}${paid ? ' (pago)' : ' (a acertar)'}` : 'sem custo'];

  let total = null;
  if (!unstable) {
    const r = await rollCraft(actor, recipe, choice.test, choice.take, { system: true });
    if (!r) return null;
    await payNow();
    total = r.total;
    if (!r.success) {
      await postCard(actor, { tool: 'fabricacao', tone: 'error', title: 'Fabricação falhou', subtitle: recipe.name, rows: [['Teste', `${r.total} contra CD ${choice.test.dc}`], costRow(), ['Tempo', craftTime(recipe, choice)]], note: 'A matéria-prima e o tempo foram gastos.' });
      if (choice.advance && game.user.isGM) await game.time.advance(craftSeconds(recipe, choice));
      return null;
    }
  } else {
    await payNow();
    await actor.spendMana(UNSTABLE.pm, 0, false);
  }

  let data;
  if (recipe.spellId) data = magicItemData(spell, recipe, { units, unstable, actorName: actor.name });
  else {
    const source = await fromUuid(recipe.uuid);
    if (!source) return ui.notifications.error(`Não encontrei ${recipe.name} no compêndio.`);
    data = craftedItemData(game.items.fromCompendium(source), recipe, { units, mestreCuca: info.mestreCuca, tempero: !!choice.spice && !!recipe.group, unstable, actorName: actor.name });
  }
  if (recipe.second) addSecond(data, recipe.second);
  const existing = stackTarget(actor, data);
  const item = existing
    ? (await existing.update({ 'system.qtd': (Number(existing.system?.qtd) || 0) + units }), existing)
    : (await actor.createEmbeddedDocuments('Item', [data]))[0];
  if (choice.advance && game.user.isGM && !unstable) await game.time.advance(craftSeconds(recipe, choice));
  const benefit = recipe.kind === 'prato' ? benefitLines(foodOf(data).benefit) : [];
  const augs = recipe.kind === 'pocao' && recipe.chosen?.length ? recipe.chosen.map(a => `${a.name}${a.times > 1 ? ` ×${a.times}` : ''}`).join('; ') : '';
  await postCard(actor, {
    tool: 'fabricacao', tone: 'success', title: 'Fabricação concluída', subtitle: `${actor.name} · ${recipe.kindLabel}`,
    rows: [
      ['Teste', unstable ? 'sem teste (Catalisador Instável)' : `${choice.take === 'zero' ? 'escolheu 0' : total} contra CD ${choice.test.dc}`],
      ['Unidades', String(units)],
      costRow(),
      ['Tempo', unstable ? 'ação completa' : craftTime(recipe, choice)],
      ...(augs ? [['Aprimoramentos', augs]] : [])
    ],
    items: [{ name: item?.name ?? data.name, img: data.img, note: benefit.join('; ') }],
    note: unstable ? 'Instável: só dura até o fim da cena.' : [
      data.flags?.[MODULE_ID]?.crafted?.tempero ? 'Tempero especial: +1 nos bônus numéricos e +50% nos PV e PM temporários.' : '',
      data.flags?.[MODULE_ID]?.crafted?.mestreCuca ? 'Mestre Cuca: os bônus numéricos deste prato aumentam em +1.' : '',
      recipe.kind === 'prato' && benefit.length ? 'Prato especial: deve ser consumido logo depois de pronto, e cada pessoa recebe um bônus de alimentação por dia.' : ''
    ].filter(Boolean).join(' ')
  });
  return item;
}

/** Psicografia: pergaminho de uma magia divina que o personagem não conhece, CD +5. */
export async function psicografia(actor) {
  const info = crafterInfo(actor);
  if (!info.rights.psicografia && !game.user?.isGM) { ui.notifications.warn('Precisa de Psicografia.'); return null; }
  const known = new Set(sheetSpells(actor).map(s => fold(s.name)));
  const seen = new Set();
  const list = (await getSpellIndex()).spells.filter(s => ['div', 'uni'].includes(s.type) && s.circle <= info.rights.divineCircle && !known.has(fold(s.name)) && !seen.has(fold(s.name)) && seen.add(fold(s.name)))
    .sort((a, b) => a.circle - b.circle || a.name.localeCompare(b.name, 'pt-BR'));
  if (!list.length) { ui.notifications.warn('Nenhuma magia divina nos seus círculos fora das que você já conhece.'); return null; }
  const uuid = await DialogV2().wait({
    window: { title: 'Psicografia', icon: 'fa-solid fa-scroll' }, rejectClose: false,
    content: `<label class="t20tk-pl-field">Magia divina <select name="magia">${list.map(s => `<option value="${escapeHtml(s.uuid)}">${s.circle}º · ${escapeHtml(s.name)}</option>`).join('')}</select></label>`,
    buttons: [{ action: 'go', label: 'Continuar', default: true, callback: (event, button) => button.form.elements.magia.value }, { action: 'cancel', label: 'Cancelar', callback: () => null }]
  });
  const spell = uuid && uuid !== 'cancel' ? await fromUuid(uuid) : null;
  return spell ? craftRecipe(actor, magicRecipe(spell, 'pergaminho', { psico: true }), { spell }) : null;
}

/* ---------- planejar: lista de itens a fabricar ---------- */

/**
 * Uma linha da lista pronta para mostrar e fabricar. `entry` = { uuid } (receita do catálogo) ou { spellId, kind }
 * (poção ou pergaminho de uma magia da ficha), mais { two } (duas unidades com −5) e { fast } (tempo menor com −5, só
 * com a regra opcional Fabricação acelerada ligada).
 * Devolve { entry, recipe, spell, units, cost, test, take, chance, hours, ok, reason } ou null.
 */
export function planLine(actor, entry, { recipes = [], info = crafterInfo(actor) } = {}) {
  let recipe = null, spell = null;
  if (entry.spellId) {
    spell = actor.items.get(entry.spellId);
    if (!spell) return null;
    recipe = magicRecipe(spell, entry.kind);
  } else recipe = tableRecipe(recipes.find(r => r.uuid === entry.uuid) ?? null, info);
  if (!recipe) return null;
  const fast = !!(entry.fast && info.fastCraft && canFast(recipe));
  const c = { units: recipe.group ? MAX_MEALS : entry.two && recipe.kind !== 'prato' ? 2 : 1, tools: info.tools[recipe.skill], fast, aug: {} };
  const { units, cost } = craftAmount(recipe, info, c);
  const test = craftTest(actor, recipe, c);
  const take = planTake(test.dc, test.bonus);
  const chance = chanceFor(take, test.dc, test.bonus);
  const dish = dishBlocked(recipe.name, info.god);
  const allowed = recipe.spellId ? magicAllowed(recipe, info.rights) : { ok: !dish, reason: dish };
  const trained = test.skill.key !== test.options[0].key || test.skill.trained;
  const ok = allowed.ok && trained && (recipe.priced !== false);
  const reason = !allowed.ok ? allowed.reason : !trained ? `${CRAFT_SKILLS[recipe.skill].label} não está treinado.` : recipe.priced === false ? 'Sem preço no compêndio.' : '';
  return { entry, recipe, spell, units, cost, test, take, chance, fast, hours: planHours(recipe, { fast }), ok, reason };
}

/** Totais da lista: { cost, hours, days, rest, expected, text }. */
export function planSummary(lines) {
  const t = planTotals(lines);
  return { ...t, text: planTimeText(t) };
}

/** Item pronto de uma receita (comida, alquímico, poção ou pergaminho), empilhando com os iguais. */
async function makeCrafted(actor, recipe, { spell = null, units = 1, info, unstable = false }) {
  let data;
  if (recipe.spellId) data = magicItemData(spell, recipe, { units, unstable, actorName: actor.name });
  else {
    const source = await fromUuid(recipe.uuid);
    if (!source) throw new Error(`Não encontrei ${recipe.name} no compêndio.`);
    data = craftedItemData(game.items.fromCompendium(source), recipe, { units, mestreCuca: info.mestreCuca, unstable, actorName: actor.name });
  }
  const existing = stackTarget(actor, data);
  const item = existing
    ? (await existing.update({ 'system.qtd': (Number(existing.system?.qtd) || 0) + units }), existing)
    : (await actor.createEmbeddedDocuments('Item', [data]))[0];
  return { item, data };
}

/**
 * Fabrica a lista: paga a matéria-prima de cada linha (gasta mesmo na falha), faz cada teste (Escolher 10 quando
 * basta, senão rola), entrega o que deu certo e posta um cartão só. Linhas que a ficha não pode fazer ficam de fora.
 * `pay`: descontar a matéria-prima; `advance` (mestre): avançar o relógio pelo tempo total.
 * Devolve { done: [...], failed: [...], skipped: [...], cost } ou null.
 */
export async function craftPlan(actor, entries, { recipes = null, pay: payIt = true, advance = false } = {}) {
  if (!actor?.isOwner) { ui.notifications.warn('Você não pode alterar esta ficha.'); return null; }
  recipes ??= await getRecipeCatalog();
  const info = crafterInfo(actor);
  const lines = entries.map(e => planLine(actor, e, { recipes, info })).filter(Boolean);
  const gm = !!game.user?.isGM;
  const todo = lines.filter(l => l.ok || gm);
  const skipped = lines.filter(l => !todo.includes(l));
  if (!todo.length) { ui.notifications.warn('Nada na lista que esta ficha possa fabricar.'); return null; }
  const total = todo.reduce((s, l) => s + l.cost, 0);
  if (payIt && total > totalTC(coinsOf(actor))) { ui.notifications.warn(`Dinheiro insuficiente para a matéria-prima: ${formatTC(total)}.`); return null; }
  if (payIt && total > 0) await pay(actor, total);
  const done = [], failed = [];
  for (const l of todo) {
    const r = await rollCraft(actor, l.recipe, l.test, l.take, { quietTen: true });
    if (!r.success) { failed.push({ ...l, total: r.total }); continue; }
    const { item, data } = await makeCrafted(actor, l.recipe, { spell: l.spell, units: l.units, info });
    done.push({ ...l, total: r.total, item, data });
  }
  const sum = planSummary(todo);
  if (advance && gm) await game.time.advance(planSeconds(sum));
  await postCard(actor, {
    tool: 'fabricacao', tone: failed.length ? (done.length ? 'warning' : 'error') : 'success', title: 'Lista de fabricação', subtitle: `${actor.name} · ${todo.length} item(ns)`,
    rows: [
      ['Feitos', String(done.length)], ['Falharam', String(failed.length)],
      ['Matéria-prima', `${formatTC(total)}${payIt ? ' (pago)' : ' (a acertar)'}`],
      ['Tempo', sum.text],
      ...(skipped.length ? [['Fora da lista', skipped.map(l => l.recipe.name).join(', ')]] : [])
    ],
    items: [
      ...done.map(l => ({ name: `${l.units > 1 ? `${l.units}× ` : ''}${l.item?.name ?? l.data.name}`, img: l.data.img, note: `${l.take === 'ten' ? 'escolheu 10' : l.total} contra CD ${l.test.dc}` })),
      ...failed.map(l => ({ name: `Falhou: ${l.recipe.name}`, img: l.recipe.img, note: `${l.total} contra CD ${l.test.dc}` }))
    ],
    note: failed.length ? 'A matéria-prima e o tempo das falhas foram gastos.' : ''
  });
  return { done, failed, skipped, cost: total };
}

/* ---------- comer ---------- */

/** Efeitos de comida ativos na ficha. */
export const activeFood = actor => [...(actor?.effects ?? [])].filter(e => foodFlag(e, MODULE_ID));

/** Comida no inventário: benefício, já com Mestre Cuca se foi o cozinheiro que fez. */
export function foodOf(item) {
  const cuca = !!item?.flags?.[MODULE_ID]?.crafted?.mestreCuca;
  const tempero = !!item?.flags?.[MODULE_ID]?.crafted?.tempero;
  const second = item?.flags?.[MODULE_ID]?.crafted?.second ?? null;
  const text = item?.system?.description?.value ?? '';
  // Prato combinado: o texto do item já traz os dois; cada metade é lida à parte.
  const read = foodBenefit(second ? text.split('<hr>')[0] : text, { mestreCuca: cuca });
  const benefit = tempero ? spiceBenefit(read) : { ...read };
  // Bônus fixos do prato (tabela em culinaria-rules.js). Item que já traz efeito próprio fica com o dele.
  const own = [...(item?.effects ?? [])].some(e => e.changes?.length);
  const plus = Number(cuca) + Number(tempero);
  if (!second) {
    benefit.changes = own ? [] : dishChanges(item?.name, { plus });
    return { item, benefit, special: isSpecialFood(benefit), mestreCuca: cuca };
  }
  const potion = item?.system?.tipo === 'potion';
  const first = potion ? foodBenefit('') : { ...benefit, changes: own ? [] : dishChanges(String(item.name).split(' e ')[0], { plus }) };
  const other = foodBenefit(second.description, { mestreCuca: cuca });
  const both = mergeBenefit(first, { ...(tempero ? spiceBenefit(other) : other), changes: dishChanges(second.name, { plus }) });
  return { item, benefit: both, special: true, mestreCuca: cuca, potion };
}

export const sheetFoods = actor => [...(actor?.items ?? [])].filter(i => i.type === 'consumivel' && (i.system?.tipo === 'food' || i.flags?.[MODULE_ID]?.crafted?.second)).map(foodOf);

/** Come uma unidade. Prato especial vira a refeição do dia (efeito de 1 dia); comida comum só é consumida. */
export async function eatFood(actor, item) {
  if (!actor?.isOwner) return ui.notifications.warn('Você não pode alterar esta ficha.');
  const food = foodOf(item);
  const qtd = Number(item.system?.qtd) || 0;
  if (qtd < 1) return ui.notifications.warn(`Não há ${item.name} no inventário.`);
  // Golem, osteon e Paladar infantil: "não se beneficia de itens da categoria alimentação".
  const blocked = food.special ? noFoodReason(name => hasPower(actor, name)) : '';
  if (blocked) return ui.notifications.warn(`${actor.name} não se beneficia de alimentação (${blocked}).`);
  let replace = [];
  if (food.special) {
    const current = activeFood(actor).filter(e => foodFlag(e, MODULE_ID)?.day);
    if (current.length) {
      const names = [...new Set(current.map(e => foodFlag(e, MODULE_ID).name))].join(', ');
      // Bom de Garfo (Heróis de Arton p. 309): dois pratos por dia.
      const second = current.length === 1 && hasPower(actor, 'Bom de Garfo') && names !== item.name;
      const pick = second ? 'keep' : await DialogV2().wait({
        window: { title: `Comer ${item.name}` },
        content: `<p>Hoje você já comeu <b>${escapeHtml(names)}</b>. Só se recebe um bônus de alimentação por dia (JdA p. 162).</p><p>Trocar pela refeição nova?</p>`,
        rejectClose: false,
        buttons: [
          { action: 'replace', label: 'Trocar', default: true },
          ...(game.user?.isGM ? [{ action: 'keep', label: 'Manter as duas (mestre)' }] : []),
          { action: 'cancel', label: 'Cancelar' }
        ]
      });
      if (!pick || pick === 'cancel') return null;
      if (pick === 'replace') replace = activeFood(actor).map(e => e.id);
    }
  }
  if (replace.length) await actor.deleteEmbeddedDocuments('ActiveEffect', replace);
  const b = food.benefit;
  if (food.special) {
    // Origem no ator, não no item: com a transferência antiga do sistema, apagar o item (última unidade comida)
    // apagaria junto os efeitos que apontam para ele, e a refeição do dia sumiria.
    const fx = foodEffects({ name: item.name, img: item.img, description: item.system?.description?.value ?? '', benefit: b, changes: b.changes, worldTime: game.time.worldTime, origin: actor.uuid, moduleId: MODULE_ID });
    const created = await actor.createEmbeddedDocuments('ActiveEffect', fx);
    // Temporários da refeição (fica o maior) presos ao efeito do dia: saem quando a refeição acaba.
    if (b.tempPV || b.tempPM) {
      const host = created[0];
      await grantTemp(actor, { id: `refeicao:${host?.id ?? item.id}`, nome: item.name, pv: b.tempPV || 0, pm: b.tempPM || 0, ...(host ? { expira: 'efeito', efeito: host.id } : { expira: 'dia' }) });
    }
  }
  // Bebida com poção (Zelador dos Vinhedos): o sistema usa a poção e desconta a unidade.
  if (food.potion) await item.roll();
  else if (qtd > 1) await item.update({ 'system.qtd': qtd - 1 });
  else await item.delete();
  const lines = benefitLines(b);
  await postCard(actor, {
    tool: 'fabricacao', tone: 'success', title: `${actor.name} comeu ${item.name}`, subtitle: food.special ? 'refeição do dia' : 'refeição comum',
    rows: lines.map(l => ['Efeito', l]),
    note: food.special ? `Vale até esta hora amanhã.${b.testDie ? ' O bônus no teste aparece desmarcado na janela de rolagem: marque quando usar e apague o efeito depois.' : ''}${food.mestreCuca ? ' Feito com Mestre Cuca (+1 nos bônus numéricos).' : ''}` : ''
  });
  return true;
}

/** Apaga as refeições do dia da ficha (novo dia). */
export async function clearFood(actor, { silent = false } = {}) {
  const ids = activeFood(actor).map(e => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  if (!silent && ids.length) ui.notifications.info(`${actor.name}: refeições do dia encerradas.`);
  return ids.length;
}

/* ---------- ganchos: dia que vira e noite de sono ---------- */

/** O mestre apaga as refeições vencidas quando o relógio do mundo avança. */
async function sweepExpired(worldTime) {
  if (!game.users?.activeGM || game.users.activeGM.id !== game.user?.id) return;
  for (const actor of game.actors ?? []) {
    const ids = expiredFood(actor.effects, worldTime, MODULE_ID).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids).catch(error => console.warn('[T20 Toolkit] Refeições vencidas:', error));
  }
}

/** Dormindo só de camisolão (Heróis de Arton p. 232): equipado, sem outro item vestido. */
function onlyNightgown(actor) {
  const worn = [...(actor.items ?? [])].filter(i => i.type === 'equipamento' && isEquipped(i));
  return worn.length === 1 && fold(worn[0].name).startsWith('camisolao');
}

/** Tipos (leve, pesada) das armaduras vestidas. */
const wornArmor = actor => [...(actor.items ?? [])].filter(i => i.type === 'equipamento' && isEquipped(i)).map(i => i.system?.tipo);

/** Alguém do grupo (ou o próprio personagem) faz o lar provisório de Igual ao Lar? */
async function homeAwayFromHome(actor) {
  if (hasPower(actor, 'Igual ao Lar')) return true;
  const { groupMembers } = await import('../grupo/grupo-actions.js');
  const members = groupMembers();
  return members.some(m => m.id === actor.id) && members.some(m => hasPower(m, 'Igual ao Lar'));
}

/** Depois da recuperação normal ainda faltariam PM? É o que decide entre PV e PM nos poderes que deixam escolher. */
function lacksPm(actor, modificador) {
  const pm = actor.system?.attributes?.pm ?? {}, level = Number(actor.system?.attributes?.nivel?.value) || 1;
  return (Number(pm.max) || 0) - (Number(pm.value) || 0) > level * (Number(modificador) || 1);
}

/**
 * Descanso do sistema (`Actor#descanso(modificador, modPV, modPM, curaCP, curaAC, toChat)`):
 * - ajusta a condição pelas habilidades da ficha (`restPlan`: golem, osteon, Pajem, Estoico, Descanso Natural...);
 * - soma a recuperação extra das comidas do dia (Prato do Aventureiro, Sopa de Peixe...) e marca que já foi usada
 *   ("na próxima noite de sono");
 * - quem dormiu de armadura pesada fica fatigado por um dia.
 */
function wrapRest() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.descanso || proto.descanso.t20tkFood) return;
  const original = proto.descanso;
  const wrapped = async function (modificador = 1, modPV = 0, modPM = 0, curaCP = false, ...rest) {
    const bonus = restBonus(this.effects, MODULE_ID);
    const hasParish = !!this.flags?.[MODULE_ID]?.divino?.dadivas?.some?.(d => d.id === 'paroquia');
    const plan = restPlan({
      modificador, modPV, modPM, curaCP: !!curaCP, nivel: Number(this.system?.attributes?.nivel?.value) || 1,
      has: name => hasPower(this, name) || (name === 'Paróquia' && hasParish) || (name === 'Ar saturado' && !!this.flags?.[MODULE_ID]?.perigos?.['ar-saturado']), camisolao: onlyNightgown(this), food: bonus,
      lar: await homeAwayFromHome(this), lugar: placeRest(currentPlace()), prefere: lacksPm(this, modificador) ? 'pm' : 'pv'
    });
    let result = await original.call(this, plan.modificador, plan.modPV, plan.modPM, plan.curaCP, ...rest);
    // Quem recupera algo por noite de sono (lesões) precisa saber dos cuidados prolongados.
    Hooks.callAll('t20Toolkit.nightRest', { actor: this, modificador: Number(plan.modificador), cuidados: !!curaCP });
    // A janela do sistema junta uma linha por personagem num cartão só: a explicação vai na linha dele.
    if (plan.sources.length) {
      const why = `Descanso: ${plan.condicao} (${plan.sources.join(', ')}).`;
      if (typeof result === 'string') result = `${result} <em>${why}</em>`;
      else await postCard(this, { tool: 'fabricacao', title: 'Condição de descanso', subtitle: this.name, note: why }).catch(() => null);
    }
    if (this.isOwner && tiredByArmor(wornArmor(this), name => hasPower(this, name))) {
      await applyCondition(this, 'fatigado', { duracao: '1 dia' }).catch(error => console.error('[T20 Toolkit] Descanso:', error));
      if (typeof result === 'string') result = `${result} <em>Dormiu de armadura pesada: fatigado pelo dia.</em>`;
      else await postCard(this, { tool: 'fabricacao', tone: 'warning', title: 'Dormiu de armadura pesada', subtitle: this.name, note: 'Fatigado pelo dia. Se tirou a armadura para dormir, tire a condição.' }).catch(() => null);
    }
    if (plan.foodUsed && bonus.ids.length && this.isOwner) {
      await this.updateEmbeddedDocuments('ActiveEffect', bonus.ids.map(id => ({ _id: id, [`flags.${MODULE_ID}.food.restUsed`]: true }))).catch(() => null);
      const names = [...new Set(bonus.ids.map(id => foodFlag(this.effects.get(id), MODULE_ID)?.name).filter(Boolean))];
      await postCard(this, { tool: 'fabricacao', title: 'Noite de sono', subtitle: this.name, rows: [['PV extra', bonus.pv ? `+${bonus.pv} por nível` : ''], ['PM extra', bonus.pm ? `+${bonus.pm} por nível` : '']], note: `Pela refeição do dia: ${names.join(', ')}.` });
    }
    return result;
  };
  wrapped.t20tkFood = true;
  proto.descanso = wrapped;
}

export function installFabricacao() {
  wrapRest();
  Hooks.on('updateWorldTime', worldTime => { sweepExpired(worldTime); });
}

