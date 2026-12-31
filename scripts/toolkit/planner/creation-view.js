/**
 * Criação do personagem do zero (1º nível), dentro do Planejador.
 * Estado: flags['t20-toolkit'].plan.creation
 *  { method: 'points'|'roll'|'classic'|'epic'|'khalmyr'|'nimb', base: {for..car}, rolls: [{total,value}], rollMethod, assign: {for: idx},
 *    race, raceMap: {i: atributo},                                     ← Raças Abertas
 *    ageRule ('off'|'jda'|'herois'), age, ageComps: [nome], adultPower, agePower,                      ← Idade (regra da mesa)
 *    origin, originPicks: [ 'skill:Nome' | 'power:uuid' | 'generic:…' ], originCraft, originChoice, originItems: {iN: uuid},
 *    extraOrigins: { 1: { origin, picks, craft, choice, items } },     ← várias origens (homebrew)
 *    raceChoices: { habilidade: { vaga: {mode, value} } }, racePool: { banco: [uuid] },   ← escolhas dentro da raça
 *    cls, classOneOf: {i: nome}, classCraft, path,
 *    skillPicks: { class: [chave], race: [chave], int: [chave] }       ← grade única de perícias (antigos: classSkills/intSkills)
 *    complication, complicationPower,                                  ← Complicações (Heróis de Arton)
 *    god, godPower, godPower2 (clérigo, druida e paladino recebem dois) }
 * As regras opcionais vêm de getTableRules() (janela Regras da mesa).
 */
import { MODULE_ID } from '../../constants.js';
import { planFlag, draftUpdate } from './plan-draft.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import { escapeHtml, fold } from '../core/t20.js';
import { ATTRS, ATTR_LABELS, POINT_COST, stepPoint, validatePoints, spendTarget, parseClassSkills, skillKeyFor, intBonusSkills, attributeRequirements, attributeChoices, attributeFloors, applyFloors } from './creation-rules.js';
import { originPowerData, originSpells, ORIGIN_POWER_CHOICE, ORIGIN_EXTRA_POWER, REGIONAL_POWERS, regionalPowerData, originOf, customBenefits, customBenefitDone, customPowerData } from './origins.js';
import { ORIGIN_ITEMS, originItemChoices, weaponOptions, findGear } from './origin-items.js';
import { gainsAt, classSkills, classInfo, evaluatePower, prerequisiteText } from './planner-rules.js';
import { powerChoice, powerChoiceLabel, choiceSelect, writeChoice } from './power-choices.js';
import { buildCasterProfiles, keysFromText, bestKey, spellKeyData } from '../core/caster-rules.js';
import { CROSS_CLASS_SOURCES, sourceAccepts } from '../core/class-levels.js';
import { viaFlag, ownClassPower } from './cross-class.js';
import { extraIssues, queueStartingGear, queueCreationSpells, leftoverCoins } from './creation-extras.js';
import { startingMoney } from './starting-gear.js';
import { formatTC } from '../core/wallet.js';
import { minorGod } from '../core/minor-gods.js';
import { devotionCheck, mustBeDevout, grantedPowerCount, minorDevoteePm } from '../core/gods.js';
import { raceAbilityChoices, racePools, raceSkillSlots, raceAttrBonus, raceChoiceProblems } from './race-choices.js';
import { skillPlan, keysForName, withExtraCrafts, isExtraCraft, trainSkillsUpdate } from './skill-plan.js';
import { getTableRules, ATTRIBUTE_METHODS, enabledMethods, convertRoll, rollToValue, valkariaScores, remapRacial, ageEffects, ageRuleFor, allowedAgeRules, AGE_JDA, AGE_HEROIS, AGE_COMPLICATIONS, addAttrs } from '../core/table-rules.js';
import { isCustom, customItemData, customRaceData, godName, customIssues } from './custom-creations.js';
import { ageItemData, ageComplicationData, originAttrData, applySmallerSize } from './library-items.js';
import { toolkitDialog } from '../ui/dialog.js';

const FLAG = `flags.${MODULE_ID}.plan.creation`;
const CORE_CRAFTS = ['alfa', 'alqu', 'arme', 'arte', 'cozi', 'enge'];
const craftKeys = labels => [...CORE_CRAFTS, ...Object.keys(labels).filter(isExtraCraft)];
const KEY_BY_CLASS = { bardo: 'car', clerigo: 'sab', cruzado: 'sab', sentinela: 'int', druida: 'sab', mistico: 'sab' };
const PATH_KEY = { mago: 'int', bruxo: 'int', feiticeiro: 'car' };

/** Rótulos das perícias do sistema (chave → "Misticismo", "Ofício: Alquimista"). */
export function skillLabels() {
  const out = {};
  for (const [key, cfg] of Object.entries(globalThis.CONFIG?.T20?.pericias ?? {})) {
    const label = typeof cfg.label === 'string' ? game.i18n.localize(cfg.label) : key;
    out[key] = label;
  }
  return withExtraCrafts(out);
}

/** Atributo-base de uma perícia (Ofícios extras são de Inteligência). */
export const skillAbl = key => (isExtraCraft(key) ? 'int' : globalThis.CONFIG?.T20?.pericias?.[key]?.abl ?? '');

/** A ficha tem a perícia treinada? Ofícios extras: perícia personalizada com o mesmo rótulo. */
export function actorHasSkill(actor, key, labels = skillLabels()) {
  const per = actor?.system?.pericias ?? {};
  if (!isExtraCraft(key)) return !!per[key]?.treinado;
  const n = v => fold(v).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return Object.values(per).some(sk => sk?.custom && sk.treinado && n(sk.label) === n(labels[key]));
}

export function readCreation(actor) {
  const cr = planFlag(actor).creation ?? {};
  if (!cr.skillPicks && (cr.classSkills?.length || cr.intSkills?.length)) {
    // formato antigo: nomes das perícias da classe + chaves de Inteligência
    const labels = skillLabels();
    const cls = cr.classSkills ?? [];
    return { ...cr, skillPicks: { class: cls.flatMap(n => { const k = keysForName(n, labels); return k.length > 1 ? (cr.classCraft ? [cr.classCraft] : []) : k; }), race: [], int: (cr.intSkills ?? []).filter(Boolean) } };
  }
  return cr;
}

/* ---------- atributos à escolha da raça (atributosDinamicos do sistema) ---------- */

const COUNT_WORDS = { um: 1, uma: 1, outro: 1, dois: 2, duas: 2, tres: 3 };

/**
 * Atributos à escolha da raça, lidos de system.atributosDinamicos (lista permitida + texto "+1 em dois atributos").
 * Kallyanach: "+2 em um atributo ou +1 em dois". "Outro" (Meio-Orc): não pode ser um atributo que a raça já aumenta.
 * @returns {null | { count:number, allowed:string[], kally:boolean, text:string }}
 */
export function raceDynamic(race) {
  if (!race?.dynamic?.length) return null;
  const text = race.dynamicText || '';
  const t = fold(text);
  const kally = /\+2 em um .*ou \+1 em dois/.test(t);
  const m = t.match(/\+1 em (um|uma|outro|dois|duas|tres)\b/);
  const count = kally ? 2 : (m ? COUNT_WORDS[m[1]] : 1);
  let allowed = race.dynamic.filter(a => ATTRS.includes(a));
  if (/\boutro\b/.test(t)) allowed = allowed.filter(a => !(Number(race.atributos?.[a]) > 0));
  return { count, allowed, kally, text };
}

/** Escolhas feitas: cr.raceDyn = { picks: [atributo], mode: 'two'|'one' (Kallyanach) }. */
export function dynamicState(race, cr) {
  const d = raceDynamic(race);
  if (!d) return { d: null, picks: [], want: 0, bonus: {}, mode: 'two' };
  const mode = d.kally ? (cr.raceDyn?.mode ?? 'two') : 'each';
  const want = d.kally ? (mode === 'one' ? 1 : 2) : d.count;
  const picks = [...new Set(cr.raceDyn?.picks ?? [])].filter(a => d.allowed.includes(a)).slice(0, want);
  const step = d.kally && mode === 'one' ? 2 : 1;
  return { d, picks, want, mode, bonus: Object.fromEntries(picks.map(a => [a, step])) };
}

/** Raça escolhida, habilidades, escolhas internas e bancos. */
export function raceInfo(idx, cr) {
  const race = idx.races.find(r => r.uuid === cr.race) ?? null;
  if (!race) return { race: null, abilities: [], choices: [], pools: [], attrBonus: {}, skillSlots: 0, noOrigin: false, problems: [], poolChosen: [], dyn: dynamicState(null, cr), attrSlots: [] };
  const racial = idx.powers.filter(p => p.tipo === 'racial');
  const abilities = (race.grants ?? []).map(u => racial.find(p => p.uuid === u)).filter(Boolean);
  const pools = racePools(race, racial);
  const poolChosen = pools.flatMap(pl => (cr.racePool?.[pl.id] ?? []).map(u => pl.options.find(o => o.uuid === u)).filter(Boolean));
  const dyn = dynamicState(race, cr);
  // Com atributos à escolha no sistema, os "+1 em atributo" das habilidades raciais já estão neles (não somar duas vezes).
  const choices = raceAbilityChoices([...abilities, ...poolChosen].map(p => p.name))
    .map(c => (dyn.d ? { ...c, slots: c.slots.map(s => (s.kind === 'attr' ? { ...s, kind: 'attrDyn' } : s)) } : c));
  const picks = cr.raceChoices ?? {};
  const attrSlots = choices.flatMap(c => c.slots.map((s, i) => ({ c, s, i })).filter(x => x.s.kind === 'attr'));
  return {
    race, abilities, pools, poolChosen, choices, dyn, attrSlots,
    attrBonus: addAttrs(raceAttrBonus(choices, picks), dyn.bonus),
    skillSlots: raceSkillSlots(choices, picks),
    noOrigin: choices.some(c => c.noOrigin),
    problems: raceChoiceProblems(choices, picks, pools, cr.racePool ?? {})
  };
}

/* ---------- outras fontes de atributo (origens, efeitos de poderes) ---------- */

/** Origens com atributo à escolha: o item já entra na ficha com o atributo; se ele não tiver o efeito, o Toolkit soma na base. */
export const ORIGIN_ATTR = Object.freeze({
  'Aspirante a herói': { choose: 1, label: '+1 em um atributo à sua escolha' }
});

/** Efeitos de atributo dos itens (transfer, ligados): uuid → {atributo: n}. Carregado sob demanda. */
const FX = new Map();
const FX_KEY = /^system\.atributos\.(for|des|con|int|sab|car)\.(bonus|value|base|racial)$/;
export function attrEffectsOf(doc) {
  const out = {};
  for (const e of doc?.effects ?? []) {
    if (e.disabled || e.transfer === false) continue;
    for (const c of e.changes ?? []) {
      const m = String(c.key ?? '').match(FX_KEY);
      if (m && Number(c.mode) === 2) out[m[1]] = (out[m[1]] ?? 0) + (Number(c.value) || 0);
    }
  }
  return out;
}

/** Itens que a criação vai pôr na ficha e que podem ter efeito em atributo. */
export function fxUuids(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr)) {
  const out = [...info.abilities.map(a => a.uuid), ...info.poolChosen.map(p => p.uuid)];
  for (const c of info.choices) c.slots.forEach((s, i) => {
    const p = cr.raceChoices?.[c.key]?.[i] ?? {};
    if (p.value && (s.kind === 'power' || (['skillOrPower', 'bonusOrPower'].includes(s.kind) && p.mode === 'power'))) out.push(p.value);
  });
  for (const k of originSlots(cr, rules, info.noOrigin)) {
    const S = originSlot(cr, k);
    const o = originOf(S);
    if (!o) continue;
    if (o.custom) { customPicks(cr, S, rules).filter(b => b.kind === 'power').forEach(b => out.push(b.value)); continue; }
    if (o.fixed) { const pw = idx.powers.find(x => x.tipo === 'origem' && x.key === fold(o.fixed.power)); if (pw) out.push(pw.uuid); }
    S.picks.filter(x => x.startsWith('power:')).forEach(x => out.push(x.slice(6)));
    if (S.choice && ORIGIN_POWER_CHOICE[S.origin] !== 'spell') out.push(S.choice);
    const extra = ORIGIN_EXTRA_POWER[S.origin] && idx.powers.find(x => x.tipo === 'origem' && x.key === fold(ORIGIN_EXTRA_POWER[S.origin]));
    if (extra) out.push(extra.uuid);
  }
  for (const u of [cr.path, cr.godPower, cr.godPower2, cr.complicationPower, cr.agePower]) if (u) out.push(u);
  return [...new Set(out.filter(Boolean))];
}

/** Carrega os efeitos que faltam. Devolve true se algo novo entrou (para redesenhar). */
export async function loadAttrEffects(uuids) {
  let changed = false;
  for (const u of uuids) {
    if (FX.has(u)) continue;
    FX.set(u, {});
    try { const doc = await fromUuid(u); FX.set(u, attrEffectsOf(doc)); if (Object.keys(FX.get(u)).length) changed = true; } catch { /* sem efeito */ }
  }
  return changed;
}

/**
 * Atributos que não vêm da base nem da raça: idade e origem (`how: 'escolha'`: ao criar, vão para o item da Biblioteca
 * de Arton ou, sem ele, para a base) e efeitos de poderes (aplicados pelo próprio item na ficha).
 * `needs` com `uuid` é uma origem de atributo que veio como poder (Ambição Herdada, origem própria…): escolhe-se em Atributos.
 * @returns {{ total, parts: Array<{label, attrs, how, key?}>, needs: Array<{origin, choose, pick, uuid?}> }}
 */
export function otherAttributes(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr)) {
  const parts = [];
  const age = ageFor(cr, rules);
  if (Object.values(age.attrs).some(Boolean)) parts.push({ label: `Idade (${age.label || 'idade'})`, attrs: age.attrs, how: 'escolha', key: 'age' });
  const needs = [];
  for (const k of originSlots(cr, rules, info.noOrigin)) {
    const name = originSlot(cr, k).origin;
    const rule = ORIGIN_ATTR[name];
    if (!rule) continue;
    const pick = cr.originAttr?.[name];
    needs.push({ origin: name, ...rule, pick });
    if (pick) parts.push({ label: name, attrs: { [pick]: 1 }, how: 'escolha', key: name });
  }
  const fx = fxUuids(idx, cr, rules, info);
  for (const [name, rule] of Object.entries(ORIGIN_ATTR)) {
    if (needs.some(n => n.origin === name)) continue;
    const uuid = fx.find(u => { const p = idx.powerByUuid.get(u); return p?.tipo === 'origem' && p.key === fold(name); });
    if (!uuid) continue;
    const pick = cr.originAttr?.[name];
    needs.push({ origin: name, ...rule, pick, uuid });
    if (pick) parts.push({ label: name, attrs: { [pick]: 1 }, how: 'escolha', key: name });
  }
  for (const u of fx) {
    const attrs = FX.get(u);
    if (attrs && Object.keys(attrs).length) parts.push({ label: idx.powerByUuid.get(u)?.name ?? 'Poder', attrs, how: 'efeito' });
  }
  const total = addAttrs(...parts.map(p => p.attrs));
  return { total, parts, needs };
}

/**
 * Pisos de atributo dos poderes já escolhidos (pré-requisito "For 1", "Int 2"...): na compra de pontos a base sobe
 * sozinha até cumprir e gasta os pontos; nos outros métodos vira aviso. Calcula com o total final (raça e outros bônus).
 */
export function powerFloors(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr), other = otherAttributes(idx, cr, rules, info)) {
  const reqs = [];
  for (const u of fxUuids(idx, cr, rules, info)) {
    const p = idx.powerByUuid.get(u);
    if (p) for (const r of attributeRequirements(prerequisiteText(p.description))) reqs.push({ ...r, power: p.name });
  }
  // "For 1 ou Des 1": vale o atributo que o jogador escolheu na etapa Atributos.
  for (const ch of powerFloorChoices(idx, cr, rules, info)) {
    const alt = ch.alts.find(a => a.attr === ch.pick);
    if (alt) reqs.push({ ...alt, power: ch.power });
  }
  return attributeFloors(reqs, attrBonusTotal(cr, rules, info, other));
}

/** " (os bônus já dão +1: economiza 2 pontos)" para um piso; '' sem bônus. */
export function floorBonusNote(f, points = true) {
  const bonus = f.min - f.base;
  if (bonus <= 0) return '';
  const cost = v => POINT_COST[Math.max(-1, Math.min(4, v))] ?? 0;
  if (f.base <= 0) return ` (os bônus já dão ${sign(bonus)}: cumpre sem gastar ponto)`;
  const saved = cost(f.min) - cost(f.base);
  return ` (os bônus já dão ${sign(bonus)}${points && saved > 0 ? `: economiza ${saved} ponto${saved > 1 ? 's' : ''}` : ''})`;
}

/** Tudo o que soma à base no total final (raça, idade, origem, efeitos de poderes). */
export function attrBonusTotal(cr, rules, info, other) {
  return addAttrs(racialAttributes(info.race, cr, rules, info.attrBonus), other.total);
}

/** Pré-requisitos "A ou B" de atributo dos poderes escolhidos: [{ id, power, text, alts, pick }]. */
export function powerFloorChoices(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr)) {
  const out = [];
  for (const u of fxUuids(idx, cr, rules, info)) {
    const p = idx.powerByUuid.get(u);
    if (!p) continue;
    for (const ch of attributeChoices(prerequisiteText(p.description))) {
      const id = `${p.key.replace(/[^a-z0-9]+/g, '_')}_${ch.i}`; // sem ponto: vira chave de flag
      out.push({ id, power: p.name, text: ch.text, alts: ch.alts, pick: cr.orAttr?.[id] || '' });
    }
  }
  return out;
}

/* ---------- regras aplicadas ---------- */

/** Método de atributos em uso (o escolhido, se a mesa permite; senão o primeiro permitido). */
export function currentMethod(cr, rules = getTableRules()) {
  const list = enabledMethods(rules);
  return list.includes(cr.method) ? cr.method : list[0];
}

/** Resultados para distribuir: rolados (do método atual) ou o conjunto fixo (Khalmyr). */
export function rollsFor(cr, method) {
  const m = ATTRIBUTE_METHODS[method];
  if (m?.fixed) return m.fixed.map(v => ({ total: null, value: v }));
  return (cr.rollMethod ?? 'roll') === method ? (cr.rolls ?? []) : [];
}

export function baseAttributes(cr, rules = getTableRules(), floors = null) {
  const method = currentMethod(cr, rules);
  if (method === 'points') return applyFloors(cr.base ?? {}, floors).base; // pré-requisitos dos poderes sobem a compra
  if (method === 'valkaria') return valkariaScores(cr.vDice ?? [], cr.vAssign ?? {}, ATTRS).value;
  const rolls = rollsFor(cr, method);
  return Object.fromEntries(ATTRS.map(a => [a, rolls[cr.assign?.[a]]?.value ?? 0]));
}

/** Modificadores raciais efetivos (com Raças Abertas, redistribuídos). */
export function racialAttributes(race, cr, rules = getTableRules(), bonus = {}) {
  const atributos = race?.atributos ?? {};
  const base = rules.openRaces ? remapRacial(atributos, cr.raceMap ?? {}).atributos : Object.fromEntries(ATTRS.map(a => [a, Number(atributos[a]) || 0]));
  return Object.fromEntries(ATTRS.map(a => [a, (base[a] ?? 0) + (bonus[a] ?? 0)]));
}

export function ageFor(cr, rules = getTableRules()) {
  const rule = ageRuleFor(cr.ageRule, rules);
  if (rule === 'off') return ageEffects('off');
  return ageEffects(rule, cr.age || 'jovem', { adultPower: !!cr.adultPower });
}

/**
 * Atributos finais previstos: base + raça (fixos, à escolha e de habilidades) + outros
 * (idade, origem, efeitos de poderes — `other` vem de otherAttributes().total; sem ele, só a idade).
 */
export function finalAttributes(cr, race, rules = getTableRules(), bonus = {}, other = null, floors = null) {
  const base = baseAttributes(cr, rules, floors);
  const total = addAttrs(base, racialAttributes(race, cr, rules, bonus), other ?? ageFor(cr, rules).attrs);
  return Object.fromEntries(ATTRS.map(a => [a, total[a] ?? 0]));
}

/* ---------- origens (uma ou várias) ---------- */

/** Caminhos das flags de cada origem: a 1ª usa as chaves antigas; as extras ficam em extraOrigins.N. */
export function slotPaths(k) {
  return k === 0
    ? { origin: 'origin', picks: 'originPicks', craft: 'originCraft', choice: 'originChoice', items: 'originItems', custom: 'originCustom' }
    : { origin: `extraOrigins.${k}.origin`, picks: `extraOrigins.${k}.picks`, craft: `extraOrigins.${k}.craft`, choice: `extraOrigins.${k}.choice`, items: `extraOrigins.${k}.items`, custom: `extraOrigins.${k}.custom` };
}
export function originSlot(cr, k) {
  if (k === 0) return { origin: cr.origin, picks: cr.originPicks ?? [], craft: cr.originCraft, choice: cr.originChoice, items: cr.originItems ?? {}, custom: cr.originCustom ?? {} };
  const x = cr.extraOrigins?.[k] ?? {};
  return { origin: x.origin, picks: x.picks ?? [], craft: x.craft, choice: x.choice, items: x.items ?? {}, custom: x.custom ?? {} };
}
/** Benefícios valendo da origem própria da vaga (quantos a idade permite). */
export function customPicks(cr, S, rules = getTableRules()) {
  return customBenefits(S.custom, Math.min(2, ageFor(cr, rules).originBenefits ?? 2));
}
/** Itens do compêndio escolhidos para a origem própria (uuids). */
export const customItems = S => Object.values(S.custom?.items ?? {}).filter(Boolean);
export function originSlots(cr, rules = getTableRules(), noOrigin = false) {
  const age = ageFor(cr, rules);
  if (age.originBenefits === 0 || noOrigin) return [];
  return Array.from({ length: rules.originsCount }, (_, k) => k);
}

/* ---------- HTML ---------- */

/** Grupo de chips que grava um campo da criação (ação wzSet; clicar de novo limpa). */
export function chipField(field, options, current, { num = false } = {}) {
  return `<div class="t20tk-wz-chips">${options.map(o => `<button type="button" class="t20tk-chip ${String(current ?? '') === String(o.value) ? 'is-on' : ''}" data-action="wzSet" data-field="${escapeHtml(field)}" data-value="${escapeHtml(o.value)}" ${num ? 'data-num="1"' : ''} ${o.disabled ? `disabled title="${escapeHtml(o.reason ?? '')}"` : ''}>${escapeHtml(o.label)}</button>`).join('')}</div>`;
}

/**
 * Vaga que abre o buscador do assistente (em vez de menu suspenso): mostra o escolhido e "Escolher…/Trocar…".
 * `pool` = grupo de poderes (veja powerGroupFilter) ou 'spell'; `type`/`school` filtram magias.
 */
export function pickButton({ path, pool, title, item = null, type = '', school = '', names = [], asNote = false }) {
  const attrs = `data-action="wzPickOpen" data-path="${escapeHtml(path)}" data-pool="${escapeHtml(pool)}" data-title="${escapeHtml(title)}" data-type="${escapeHtml(type)}" data-school="${escapeHtml(school)}" data-names="${escapeHtml(names.join('|'))}"`;
  return `<div class="t20tk-wz-pickslot ${item ? 'is-done' : ''}">${item ? `${item.img ? `<img src="${escapeHtml(item.img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}<b>${escapeHtml(item.name)}</b>` : '<span class="t20tk-lv-empty">Não escolhido</span>'}${asNote && item ? '<small class="t20tk-bz-meta">anotada no chat, não vira magia na ficha</small>' : ''}
    <button type="button" class="t20tk-ui-button ${item ? '' : 't20tk-ui-button--primary'}" ${attrs}>${item ? 'Trocar…' : 'Escolher…'}</button></div>`;
}
export const sign = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

/** Métodos com dados: ficam juntos num menu suspenso quando a mesa libera mais de um. */
export const ROLL_METHODS = Object.freeze(['roll', 'classic', 'epic', 'nimb']);

/**
 * Escolha do método: pontos, Khalmyr e Valkaria como botões; as rolagens (4d6, 3d6, Épica, Nimb) num botão
 * "Rolagem" com menu suspenso. O botão lembra a última rolagem usada (`cr.rollMethod`).
 */
export function methodPicker(methods, method, cr = {}) {
  if (methods.length <= 1) return `<span class="t20tk-bz-note">${escapeHtml(ATTRIBUTE_METHODS[method]?.label ?? '')}</span>`;
  const rolls = methods.filter(id => ROLL_METHODS.includes(id));
  const grouped = rolls.length > 1;
  const isRoll = ROLL_METHODS.includes(method);
  const rollPick = isRoll ? method : rolls.includes(cr.rollMethod) ? cr.rollMethod : rolls[0];
  const radio = (id, label, title, checked) => `<label title="${escapeHtml(title)}"><input type="radio" name="method" value="${id}" ${checked ? 'checked' : ''}><span>${escapeHtml(label)}</span></label>`;
  const buttons = methods.filter(id => !grouped || !ROLL_METHODS.includes(id) || id === rolls[0]).map(id => (grouped && ROLL_METHODS.includes(id)
    ? radio(rollPick, 'Rolagem', 'Rolar os atributos com dados', isRoll)
    : radio(id, ATTRIBUTE_METHODS[id].short, ATTRIBUTE_METHODS[id].label, method === id))).join('');
  const select = grouped && isRoll
    ? `<label class="t20tk-ac-rollsel"><span>Dados</span><select name="rollMethod" data-wzmethod aria-label="Tipo de rolagem">${rolls.map(id => `<option value="${id}" ${id === method ? 'selected' : ''}>${escapeHtml(ATTRIBUTE_METHODS[id].label)}</option>`).join('')}</select></label>`
    : '';
  return `<div class="t20tk-ac-method"><div class="t20tk-seg" role="radiogroup" aria-label="Método">${buttons}</div>${select}</div>`;
}

/**
 * Página de Atributos: método (pontos, rolagens, Khalmyr, Nimb, Valkaria), base + raça + outros = total,
 * e todas as escolhas de bônus no mesmo lugar (atributos à escolha da raça, "+1" de habilidades raciais,
 * origens como Aspirante a herói), além do que vem pronto (idade, efeitos de poderes).
 * `ex` = { info: raceInfo(), other: otherAttributes() }.
 */
export function renderAttributes(cr, rules, race, age, bonus = {}, ex = {}) {
  const method = currentMethod(cr, rules);
  const methods = enabledMethods(rules);
  const floors = ex.floors ?? null;
  const base = baseAttributes(cr, rules, floors);
  const floorOf = a => floors?.[a] ? Math.min(4, floors[a].base) : -Infinity;
  const floorWhy = a => floors?.[a] ? `${floors[a].powers.join(', ')} pede ${a.charAt(0).toUpperCase()}${a.slice(1)} ${floors[a].min}` : '';
  const v = validatePoints(base, rules.pointBudget);
  // Bônus que já entram antes da distribuição (raça, idade, origem) baixam o que a compra precisa pagar.
  const floorList = Object.keys(floors ?? {}).filter(a => ATTRS.includes(a)).map(a => `${floorWhy(a)}${floors[a].base > 4 ? ' (nem com +4 chega)' : floorBonusNote(floors[a], method === 'points')}`);
  const racial = racialAttributes(race, cr, rules, bonus);
  const other = ex.other ?? { total: age.attrs, parts: Object.values(age.attrs).some(Boolean) ? [{ label: 'Idade', attrs: age.attrs, how: 'escolha' }] : [], needs: [] };
  const rolls = rollsFor(cr, method);
  const used = new Set(Object.values(cr.assign ?? {}).map(String));
  const vk = method === 'valkaria' ? valkariaScores(cr.vDice ?? [], cr.vAssign ?? {}, ATTRS) : null;
  const rows = ATTRS.map(a => {
    let baseCell;
    if (method === 'points') baseCell = `<div class="t20tk-ac-step"><button type="button" data-action="attrStep" data-attr="${a}" data-delta="1" aria-label="Aumentar ${ATTR_LABELS[a]}" ${base[a] >= 4 ? 'disabled' : ''}>▲</button><output>${sign(base[a]) || '0'}</output><button type="button" data-action="attrStep" data-attr="${a}" data-delta="-1" aria-label="Diminuir ${ATTR_LABELS[a]}" ${base[a] <= Math.max(-1, floorOf(a)) ? `disabled title="${escapeHtml(floorWhy(a) || 'mínimo −1')}"` : ''}>▼</button></div>${floors?.[a] && base[a] === floorOf(a) ? `<small class="t20tk-ac-floor" title="${escapeHtml(floorWhy(a))}">mín. pelo poder</small>` : ''}`;
    else if (vk) baseCell = `<output title="${vk.score[a]} na escala de 3 a 18">${sign(base[a]) || '0'}</output><small>${vk.score[a]}${vk.score[a] > 18 ? ' (máx. +4)' : ''}</small>`;
    else baseCell = rolls.length ? `<div class="t20tk-ac-rolls">${chipField(`assign.${a}`, rolls.map((r, i) => ({ value: i, label: `${sign(r.value) || '0'}${r.total !== null ? ` (${r.total})` : ''}`, disabled: used.has(String(i)) && String(cr.assign?.[a]) !== String(i), reason: 'já usado em outro atributo' })), cr.assign?.[a], { num: true })}</div>` : '<output>—</output>';
    const cost = method === 'points' ? `<small>custo ${POINT_COST[base[a]] ?? '?'}</small>` : '';
    const o = other.total?.[a] ?? 0;
    const r = (racial[a] ?? 0) + o;
    const why = [racial[a] ? `Raça ${sign(racial[a])}` : '', ...other.parts.filter(p => p.attrs[a]).map(p => `${p.label} ${sign(p.attrs[a])}`)].filter(Boolean).join(' · ');
    const total = base[a] + r;
    return `<div class="t20tk-ac-row"><span class="t20tk-ac-name"><b>${a.toUpperCase()}</b><small>${ATTR_LABELS[a]}</small></span>
      <span class="t20tk-ac-base">${baseCell}${cost}</span><span class="t20tk-ac-op">+</span><span class="t20tk-ac-racial"><output class="${r > 0 ? 'is-plus' : r < 0 ? 'is-minus' : ''}" title="${escapeHtml(why || 'sem bônus')}">${sign(r) || '0'}</output>${why ? `<small>${escapeHtml(why)}</small>` : ''}</span><span class="t20tk-ac-op">=</span><output class="t20tk-ac-total">${sign(total) || '0'}</output></div>`;
  }).join('');
  const m = ATTRIBUTE_METHODS[method];
  const pill = method === 'points'
    ? `<div class="t20tk-ac-points ${v.left === 0 ? 'is-done' : v.left < 0 ? 'is-over' : ''}"><span>Pontos restantes</span><b>${v.left}</b></div>`
    : m.fixed ? '' : `<div class="t20tk-ac-points"><button type="button" class="t20tk-ui-button" data-action="rollAttributes">${(vk ? (cr.vDice ?? []).length : rolls.length) ? 'Rolar de novo' : vk ? 'Rolar 7d6' : 'Rolar atributos'}</button></div>`;
  const seg = methodPicker(methods, method, cr);
  const help = {
    points: `Custo: 1 → 1 ponto, 2 → 2, 3 → 4, 4 → 7. Cada atributo em −1 devolve 1 ponto. Gaste exatamente ${spendTarget(rules.pointBudget)}${spendTarget(rules.pointBudget) < rules.pointBudget ? ` (a mesa dá ${rules.pointBudget}, mas é o máximo que a compra consegue gastar)` : ''}.`,
    roll: 'Role 6 vezes 4d6 (descarta o menor); se a soma dos atributos for menor que 6, o menor é rolado de novo.',
    classic: 'Clássica: 6 vezes 3d6. Personagens mais fracos e desequilibrados.',
    epic: 'Épica: 6 vezes 3d6 (descarta o menor) +6. Personagens mais fortes.',
    khalmyr: 'Khalmyr: distribua 3, 3, 2, 1, 0 e −1, sem rolar nada.',
    nimb: 'Nimb: 7d20, descarta o menor. 1–3 vira −3; 18–19 vira 4; 20 vira 5.',
    valkaria: 'Valkaria: todo atributo começa em 8. Role 7d6 e ponha cada dado inteiro no atributo que quiser (pode somar vários no mesmo). O total vira modificador pela tabela do livro (p. 17): 8–9 → −1, 10–11 → 0, 12–13 → +1, 14–15 → +2, 16–17 → +3, 18+ → +4 (máximo).'
  }[method];

  // Valkaria: cada dado escolhe um atributo
  let valk = '';
  if (vk) {
    const dice = cr.vDice ?? [];
    valk = dice.length
      ? `<section class="t20tk-wz-box t20tk-vk"><header><b>Dados (7d6)</b><small>${vk.unassigned ? `${vk.unassigned} dado(s) sem atributo` : 'todos os dados aplicados'}</small></header>
        <ul class="t20tk-vk-dice">${dice.map((d, i) => `<li class="${cr.vAssign?.[i] ? 'is-set' : ''}"><span class="t20tk-vk-die">${d}</span><div class="t20tk-wz-chips">${ATTRS.map(a => `<button type="button" class="t20tk-chip ${cr.vAssign?.[i] === a ? 'is-on' : ''}" data-action="wzVAssign" data-die="${i}" data-value="${a}">${a.toUpperCase()}</button>`).join('')}</div></li>`).join('')}</ul></section>`
      : '<p class="t20tk-bz-note">Clique em <b>Rolar 7d6</b> para começar.</p>';
  }

  // Bônus à escolha: raça (atributos dinâmicos), habilidades raciais, origens
  const choose = [];
  const info = ex.info;
  const dyn = info?.dyn;
  if (dyn?.d) {
    const full = dyn.picks.length >= dyn.want;
    const kally = dyn.d.kally ? `<div class="t20tk-wz-seg">${[['two', '+1 em dois'], ['one', '+2 em um']].map(([k, l]) => `<button type="button" data-action="wzDynMode" data-value="${k}" aria-pressed="${dyn.mode === k}">${l}</button>`).join('')}</div>` : '';
    choose.push(`<div class="t20tk-ab-row ${full ? 'is-done' : ''}"><span><b>${escapeHtml(race.name)}</b><small>${escapeHtml(dyn.d.text || 'atributos à escolha')} · ${dyn.picks.length}/${dyn.want}</small></span>${kally}
      <div class="t20tk-wz-chips">${ATTRS.map(a => { const ok = dyn.d.allowed.includes(a); const on = dyn.picks.includes(a); return `<button type="button" class="t20tk-chip ${on ? 'is-on' : ''}" data-action="wzAttrPick" data-src="dyn" data-value="${a}" ${!ok || (full && !on) ? 'disabled' : ''} title="${ok ? '' : 'a raça não permite este atributo'}">${a.toUpperCase()}${on ? ` ${sign(dyn.bonus[a])}` : ''}</button>`; }).join('')}</div></div>`);
  }
  for (const { c, s, i } of info?.attrSlots ?? []) {
    const cur = cr.raceChoices?.[c.key]?.[i]?.value;
    const prev = s.distinct ? cr.raceChoices?.[c.key]?.[i - 1]?.value : null;
    choose.push(`<div class="t20tk-ab-row ${cur ? 'is-done' : ''}"><span><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.text)}</small></span>
      <div class="t20tk-wz-chips">${ATTRS.map(a => `<button type="button" class="t20tk-chip ${cur === a ? 'is-on' : ''}" data-action="wzAttrPick" data-src="slot" data-ability="${c.key}" data-slot="${i}" data-value="${a}" ${a === prev ? 'disabled' : ''}>${a.toUpperCase()}${cur === a ? ' +1' : ''}</button>`).join('')}</div></div>`);
  }
  // Aspirante a herói que veio como poder (Ambição Herdada, origem própria…): a escolha é aqui.
  for (const n of (other.needs ?? []).filter(x => x.uuid)) {
    choose.push(`<div class="t20tk-ab-row ${n.pick ? 'is-done' : ''}"><span><b>${escapeHtml(n.origin)}</b><small>${escapeHtml(n.label)}</small></span>
      <div class="t20tk-wz-chips">${ATTRS.map(a => `<button type="button" class="t20tk-chip ${n.pick === a ? 'is-on' : ''}" data-action="wzAttrPick" data-src="origin" data-key="${escapeHtml(n.origin)}" data-value="${a}">${a.toUpperCase()}${n.pick === a ? ' +1' : ''}</button>`).join('')}</div></div>`);
  }
  // A escolha de atributo da origem (Aspirante a herói) fica no painel da origem; aqui só o lembrete se faltar.
  for (const n of (other.needs ?? []).filter(x => !x.pick && !x.uuid)) {
    choose.push(`<div class="t20tk-ab-row"><span><b>${escapeHtml(n.origin)}</b><small>Origem · ${escapeHtml(n.label)}</small></span>
      <button type="button" class="t20tk-bz-link" data-action="wzStep" data-step="origin">escolher na etapa Origem</button></div>`);
  }
  // Pré-requisito "For 1 ou Des 1": o jogador escolhe qual atributo cumprir (a compra sobe o escolhido).
  for (const ch of ex.floorChoices ?? []) {
    choose.push(`<div class="t20tk-ab-row ${ch.pick ? 'is-done' : ''}"><span><b>${escapeHtml(ch.power)}</b><small>Pré-requisito · ${escapeHtml(ch.text)} · escolha qual cumprir</small></span>
      <div class="t20tk-wz-chips">${ch.alts.map(x => `<button type="button" class="t20tk-chip ${ch.pick === x.attr ? 'is-on' : ''}" data-action="wzAttrPick" data-src="or" data-key="${ch.id}" data-value="${x.attr}">${x.attr.toUpperCase()} ${sign(x.min) || '0'}</button>`).join('')}</div></div>`);
  }
  const fixed = [];
  if (race) {
    const mods = ATTRS.filter(a => Number(race.atributos?.[a])).map(a => `${a.toUpperCase()} ${sign(Number(race.atributos[a]))}`);
    if (mods.length) fixed.push(`<li><b>${escapeHtml(race.name)}</b> <span>${mods.join(' · ')}</span>${rules.openRaces ? ' <small>(Raças Abertas: redistribuídos na etapa Raça)</small>' : ''}</li>`);
  }
  for (const p of other.parts) fixed.push(`<li><b>${escapeHtml(p.label)}</b> <span>${ATTRS.filter(a => p.attrs[a]).map(a => `${a.toUpperCase()} ${sign(p.attrs[a])}`).join(' · ')}</span> <small>${p.how === 'efeito' ? 'efeito do poder, aplicado pela ficha' : 'aplicado ao criar o personagem'}</small></li>`);
  const bonusBox = choose.length || fixed.length ? `<section class="t20tk-wz-box t20tk-ab"><header><b>Bônus de atributo</b><small>Tudo o que mexe nos atributos, escolhido aqui. O total acima já soma.</small></header>
    ${choose.join('')}${fixed.length ? `<ul class="t20tk-ab-fixed">${fixed.join('')}</ul>` : ''}</section>` : '';

  return `<div class="t20tk-ac-head">${seg}${pill}</div>
    ${valk}
    <div class="t20tk-ac ${!['points', 'valkaria'].includes(method) && rolls.length ? 't20tk-ac--rolls' : ''}"><div class="t20tk-ac-row t20tk-ac-th"><span>Atributo</span><span>Base</span><span></span><span>Raça e outros</span><span></span><span>Total</span></div>${rows}</div>
    <p class="t20tk-bz-note">${help}</p>
    ${method === 'points' && !v.ok && v.left < 0 ? `<p class="t20tk-bz-warn">${v.errors.map(escapeHtml).join(' ')}${floorList.length ? ' Os mínimos dos poderes já estão cobrados: baixe outro atributo ou troque o poder.' : ''}</p>` : ''}
    ${floorList.length ? `<p class="t20tk-bz-note"><b>Pré-requisitos dos poderes:</b> ${floorList.map(escapeHtml).join(' · ')}. ${method === 'points' ? 'A compra já sobe o atributo até o mínimo e gasta os pontos; tirando o poder, volta o que você tinha.' : 'Ponha os resultados de forma que o total chegue lá.'}${!['points', 'valkaria'].includes(method) && rolls.length ? ' <button type="button" class="t20tk-bz-link" data-action="wzFloorRolls">Pôr os melhores resultados onde os poderes pedem</button>' : ''}</p>` : ''}
    ${!['points', 'valkaria'].includes(method) && rolls.length && !m.fixed ? `<p class="t20tk-bz-note">Clique num resultado em cada atributo (cada um só pode ser usado uma vez). Rolagens: ${rolls.map(r => `${r.total} → <b>${sign(r.value) || '0'}</b>`).join(' · ')}</p>` : ''}
    ${bonusBox}`;
}

export function renderAge(cr, rules, idx, age) {
  const rule = ageRuleFor(cr.ageRule, rules);
  const RULES = { off: 'Sem regra de idade', jda: 'Livro Básico (p. 108)', herois: 'Heróis de Arton (p. 288)' };
  let html = `<div class="t20tk-wz-field"><span>Regra de idade deste personagem</span>${chipField('ageRule', ['off', ...allowedAgeRules(rules)].map(k => ({ value: k, label: RULES[k] })), rule)}</div>`;
  if (rule === 'off') return html + '<p class="t20tk-bz-note">A idade vem antes dos atributos porque pode mudá-los. Sem regra, a idade é só descritiva.</p>';
  const table = rule === 'jda' ? AGE_JDA : AGE_HEROIS;
  const band = cr.age || 'jovem';
  html += `<div class="t20tk-wz-field"><span>Faixa etária</span>${chipField('age', Object.entries(table).map(([k, v]) => ({ value: k, label: v.label })), band)}</div>`;
  const attrs = ATTRS.filter(a => age.attrs[a]).map(a => `${ATTR_LABELS[a]} ${sign(age.attrs[a])}`).join(', ');
  if (attrs) html += `<p class="t20tk-bz-note"><b>Atributos:</b> ${attrs} (já somados na etapa Atributos).</p>`;
  if (age.features?.length) html += `<ul class="t20tk-pl-gains">${age.features.map(f => `<li data-kind="note">${escapeHtml(f)}</li>`).join('')}</ul>`;
  if (rule === 'herois' && band === 'adulto') {
    html += `<label class="t20tk-cr-check"><input type="checkbox" name="adultPower" ${cr.adultPower ? 'checked' : ''}> Já Vi Coisas: receber um poder geral (e uma complicação de idade)</label>`;
    if (cr.adultPower) html += `<div class="t20tk-wz-row"><span>Poder geral</span>${pickButton({ path: 'agePower', pool: 'geral', title: 'Poder geral (Já Vi Coisas)', item: idx.powerByUuid.get(cr.agePower) })}</div>`;
  }
  if (age.complications) {
    const chosen = (cr.ageComps ?? []).filter(Boolean).slice(0, age.complications);
    const full = chosen.length >= age.complications;
    html += `<p class="t20tk-bz-note">Escolha <b>${age.complications}</b> complicação(ões) de idade (Heróis de Arton, p. 290) · ${chosen.length}/${age.complications}:</p>
      <ul class="t20tk-wz-tiles">${AGE_COMPLICATIONS.map(c => { const on = chosen.includes(c.name); return `<li><button type="button" class="t20tk-wz-tile ${on ? 'is-on' : ''}" data-action="wzAgeComp" data-value="${escapeHtml(c.name)}" ${full && !on ? 'disabled' : ''}><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.text)}</small></button></li>`; }).join('')}</ul>`;
  }
  return html;
}

/** Item gravado na escolha `id` da origem, se ainda está entre as opções (rascunho antigo pode ter guardado uma arma mágica). */
export function originItemPick(gear, S, entry, id) {
  const u = S.items?.[id];
  return u && originChoiceOptions(gear, entry).some(o => o.value === u) ? u : '';
}

/** Opções de uma escolha de item de origem: itens nomeados e/ou armas do compêndio. */
export function originChoiceOptions(gear, entry) {
  const opts = [];
  for (const o of entry.choose ?? [entry]) {
    if (o.item) { const g = findGear(gear, o.item); if (g) opts.push({ value: g.uuid, label: g.name }); }
    else if (o.weapon) for (const w of weaponOptions(gear, o.weapon)) opts.push({ value: w.uuid, label: entry.choose ? `Arma: ${w.name}` : w.name });
  }
  return opts;
}

export function renderOriginItems(idx, originName, S, P) {
  const list = ORIGIN_ITEMS[originName] ?? [];
  if (!list.length) return '';
  const gear = idx.gear ?? [];
  const rows = list.map((e, i) => {
    const id = `i${i}`;
    if (e.choose || e.weapon) return `<li>${escapeHtml(e.label ?? '')}: ${chipField(`${P.items}.${id}`, originChoiceOptions(gear, e), S.items?.[id])}</li>`;
    if (e.money) return `<li>${escapeHtml(e.label ?? `T$ ${e.money}`)} <span class="t20tk-bz-meta">rolado ao criar</span></li>`;
    if (e.note) return `<li>${escapeHtml(e.note)} <span class="t20tk-bz-meta">sem item no compêndio: combine com o mestre</span></li>`;
    const g = findGear(gear, e.item);
    return `<li>${escapeHtml(e.label ?? e.item)}${e.qty > 1 ? ` ×${e.qty}` : ''} ${g ? '' : '<span class="t20tk-bz-meta">não encontrado no compêndio</span>'}</li>`;
  }).join('');
  return `<p class="t20tk-bz-note"><b>Itens de origem</b> (vão para o inventário):</p><ul class="t20tk-pl-gains">${rows}</ul>`;
}

/** Ofício do livro básico para "Ofício" sem especificar (chips, não menu). */
export function craftChips(name, current, labels) {
  return chipField(name, craftKeys(labels).map(k => ({ value: k, label: (labels[k] ?? k).replace(/^Of[íi]cio:\s*/i, '') })), current);
}

/** Raça e classe escolhidas na criação, no formato de devotionCheck. */
export function devotionContext(app, cr) {
  const race = app.index.races.find(r => r.uuid === cr.race)?.name ?? '';
  const cls = app.index.classes.find(c => c.uuid === cr.cls);
  return { race, classes: cls ? [{ name: cls.name, variantOf: classInfo(cls.name)?.variantOf ?? null }] : [] };
}

/** Perícias da criação: fontes travadas (classe fixa, origem, raça) e a grade de escolhas. */
export function creationSkills(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr), labels = skillLabels()) {
  const cls = idx.classes.find(c => c.uuid === cr.cls) ?? null;
  const cs = cls ? classSkills(cls.name, cls.skills) : null;
  const spec = cls ? parseClassSkills(cs.inatas, cs.numero) : null;
  const locked = [];
  const customs = [];
  const add = (name, craft, source) => {
    const keys = keysForName(name, labels);
    if (keys.length === 1) locked.push({ key: keys[0], source });
    else if (keys.length > 1) { if (craft) locked.push({ key: craft, source }); }
    else { const r = skillKeyFor(name, labels); if (r.custom) customs.push(r.custom); }
  };
  for (const k of originSlots(cr, rules, info.noOrigin)) {
    const S = originSlot(cr, k);
    const origin = originOf(S);
    if (!origin) continue;
    if (origin.custom) customPicks(cr, S, rules).filter(b => b.kind === 'skill' && b.value).forEach(b => locked.push({ key: b.value, source: 'Origem' }));
    else if (origin.fixed) origin.fixed.skills.forEach(n => add(n, S.craft, 'Origem'));
    else S.picks.filter(x => x.startsWith('skill:')).forEach(x => add(x.slice(6), S.craft, 'Origem'));
  }
  for (const c of info.choices) c.slots.forEach((slot, i) => {
    const v = cr.raceChoices?.[c.key]?.[i]?.value;
    if (slot.kind === 'skillFrom' && v) locked.push({ key: v, source: 'Raça' });
  });
  // Int final (com origem, idade e efeitos de poderes) decide quantas perícias de Inteligência.
  const other = otherAttributes(idx, cr, rules, info);
  const floors = powerFloors(idx, cr, rules, info, other);
  const finals = finalAttributes(cr, info.race, rules, info.attrBonus, other.total, floors);
  // Compra de pontos: até onde cada atributo ainda pode chegar (base +4 com os bônus), para pré-requisitos de poderes novos.
  const base = baseAttributes(cr, rules, floors);
  const attrMax = currentMethod(cr, rules) === 'points' ? Object.fromEntries(ATTRS.map(a => [a, finals[a] - base[a] + 4])) : null;
  const plan = skillPlan({ labels, classSpec: spec, oneOfPicks: cr.classOneOf ?? {}, classCraft: cr.classCraft, locked, picks: cr.skillPicks ?? {}, counts: { race: info.skillSlots, int: intBonusSkills(finals.int) } });
  const genericCraft = !!spec?.fixed.some(n => keysForName(n, labels).length > 1);
  // Nada mais a escolher: classe (com os "A ou B" e o Ofício), raça e Inteligência.
  const done = !!cls && plan.done && !spec?.oneOf.some((_, i) => !cr.classOneOf?.[i]) && !(genericCraft && !cr.classCraft);
  return { cls, spec, plan, locked, customs, genericCraft, finals, attrMax, done };
}

/**
 * Contexto de pré-requisitos na criação (1º nível): atributos finais, perícias já garantidas, poderes já escolhidos,
 * raça e classe. Os poderes escolhidos nas origens ainda precisam cumprir os pré-requisitos (JdA p. 85).
 */
export function creationPrereqContext(idx, cr, rules = getTableRules(), info = raceInfo(idx, cr)) {
  const sk = creationSkills(idx, cr, rules, info);
  const nm = v => fold(v).replace(/[^a-z0-9º ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const owned = [...fxUuids(idx, cr, rules, info), ...(info.race?.grants ?? [])].map(u => idx.powerByUuid.get(u)).filter(Boolean);
  const powers = new Set(owned.map(p => p.key));
  // Habilidades de 1º nível da classe (Fúria, Briga, Ataque Furtivo...).
  if (sk.cls) for (const g of gainsAt(sk.cls.name, 1).gains) if (g.kind === 'ability') powers.add(fold(g.item));
  const classes = sk.cls ? [{ name: sk.cls.name, level: 1 }] : [];
  const profiles = buildCasterProfiles({ classes, god: cr.god });
  return {
    owned, casters: profiles, god: cr.god || undefined, skillsPending: !cr.seen?.attributes || !sk.done,
    attributes: sk.finals, attributeMax: sk.attrMax, attributesPending: !cr.seen?.attributes, classLevels: sk.cls ? { [sk.cls.key]: 1 } : {}, ownClasses: classes.map(c => fold(c.name)), totalLevel: 1,
    powers, skills: new Set(sk.plan.tiles.filter(t => t.lockedBy || t.pickedBy).map(t => nm(t.label))),
    knownPowerNames: new Set(idx.powers.map(p => p.key)), race: info.race?.name ?? '',
    maxCircle: Math.max(0, ...profiles.map(p => p.maxCircle))
  };
}

/**
 * Vagas de outra classe nas escolhas da raça (Diferentão): o poder não pode ser da classe escolhida
 * (a classe é escolhida depois) e o personagem tem que ter classe para a vaga valer.
 */
export function viaProblems(idx, cr, info = raceInfo(idx, cr)) {
  const out = [];
  const cls = idx.classes.find(c => c.uuid === cr.cls);
  for (const c of info.choices) c.slots.forEach((s, i) => {
    if (!s.via) return;
    const p = idx.powerByUuid.get(cr.raceChoices?.[c.key]?.[i]?.value);
    if (!p || !cls) return;
    if (!sourceAccepts(CROSS_CLASS_SOURCES[s.via], p.subtipo, { own: [fold(cls.name), fold(cls.variantOf ?? '')].filter(Boolean) })) out.push(`${c.name}: ${p.name} é da sua classe, escolha um poder de outra classe`);
  });
  return out;
}

/** Deus menor com classe divina: o segundo poder vira PM (GdDM p. 3), anotado no chat. */
function minorGodRows(god, classes) {
  const pm = minorDevoteePm(god, classes, 1);
  return pm ? [['Deus menor', `+${pm} PM em vez do segundo poder concedido (1 + status ${minorGod(god).status}, limitado pelo nível), já na ficha`]] : [];
}

/** O que falta, por etapa do assistente: [{step, text}]. */
export function creationIssues(app, cr) {
  const rules = getTableRules();
  const idx = app.index;
  const info = raceInfo(idx, cr);
  const out = [];
  const push = (step, text) => out.push({ step, text });
  if (!cr.race) push('race', 'raça');
  else if (rules.openRaces && info.race && !remapRacial(info.race.atributos, cr.raceMap ?? {}).ok) push('race', 'modificadores raciais repetidos');
  for (const p of info.problems) push('raceChoices', p);
  for (const p of viaProblems(idx, cr, info)) push('raceChoices', p);
  if (info.poolChosen.length) {
    const pctx = creationPrereqContext(idx, cr, rules, info);
    for (const o of new Set(info.poolChosen)) {
      const ev = evaluatePower(o, pctx);
      if (ev.status === 'missing') push('raceChoices', `${o.name} pede ${ev.parts.filter(x => x.ok === false).map(x => x.text).join(', ')}`);
    }
  }
  const age = ageFor(cr, rules);
  if (age.complications && (cr.ageComps ?? []).filter(Boolean).length < age.complications) push('age', `${age.complications} complicação(ões) de idade`);
  if (age.extraPower && !cr.agePower) push('age', 'poder geral de "Já Vi Coisas"');
  const method = currentMethod(cr, rules);
  const other = otherAttributes(idx, cr, rules, info);
  const floors = powerFloors(idx, cr, rules, info, other);
  const floorText = a => `${floors[a].powers.join(', ')} pede ${a.charAt(0).toUpperCase()}${a.slice(1)} ${floors[a].min}`;
  if (method === 'points') {
    const fl = applyFloors(cr.base ?? {}, floors);
    for (const a of fl.impossible) push('attributes', `${floorText(a)}: nem com +4 na compra chega lá (troque o poder ou ganhe bônus de raça ou origem)`);
    const v = validatePoints(fl.base, rules.pointBudget);
    if (!v.ok) push('attributes', v.left < 0 && fl.raised.length ? `os pré-requisitos dos poderes passam ${-v.left} ponto(s) do orçamento: baixe outro atributo ou troque o poder` : 'gastar os pontos de atributo');
  }
  else if (method === 'valkaria') {
    if (!(cr.vDice ?? []).length) push('attributes', 'rolar os 7d6 (Valkaria)');
    else { const left = valkariaScores(cr.vDice, cr.vAssign ?? {}, ATTRS).unassigned; if (left) push('attributes', `aplicar ${left} dado(s) (Valkaria)`); }
  }
  else if (!rollsFor(cr, method).length || ATTRS.some(a => cr.assign?.[a] === undefined || cr.assign?.[a] === '')) push('attributes', 'distribuir os atributos');
  if (method !== 'points' && !out.some(i => i.step === 'attributes')) {
    // Rolagem, Khalmyr, Valkaria: o Toolkit não escolhe por você; avisa o que os poderes pedem.
    const finals = finalAttributes(cr, info.race, rules, info.attrBonus, other.total);
    for (const a of Object.keys(floors)) if (finals[a] < floors[a].min) push('attributes', `${floorText(a)} (está ${sign(finals[a]) || '0'}): troque os resultados de lugar ou o poder`);
  }
  if (info.dyn?.d && info.dyn.picks.length < info.dyn.want) push('attributes', `${info.dyn.want - info.dyn.picks.length} atributo(s) à escolha da raça`);
  for (const { c, s, i } of info.attrSlots ?? []) {
    const v = cr.raceChoices?.[c.key]?.[i]?.value;
    if (!v) push('attributes', `+1 em atributo de ${c.name}`);
    else if (s.distinct && v === cr.raceChoices?.[c.key]?.[i - 1]?.value) push('attributes', `${c.name}: atributos diferentes`);
  }
  for (const n of otherAttributes(idx, cr, rules, info).needs) if (!n.pick) push(n.uuid ? 'attributes' : 'origin', `+1 em atributo de ${n.origin}`);
  {
    // "For 1 ou Des 1" sem escolha: só cobra se nenhuma das opções já estiver cumprida.
    const finals = finalAttributes(cr, info.race, rules, info.attrBonus, other.total, floors);
    for (const ch of powerFloorChoices(idx, cr, rules, info)) {
      if (!ch.pick && !ch.alts.some(x => finals[x.attr] >= x.min)) push('attributes', `${ch.power}: escolher qual cumprir (${ch.text})`);
    }
  }
  for (const k of originSlots(cr, rules, info.noOrigin)) {
    const S = originSlot(cr, k);
    const label = rules.originsCount > 1 ? `origem ${k + 1}` : 'origem';
    if (!S.origin) { push('origin', label); continue; }
    const o = originOf(S);
    const need = Math.min(2, age.originBenefits ?? 2);
    if (o?.custom) {
      if (!rules.customOrigins) push('origin', `${label}: origem própria desligada nas Regras da mesa`);
      if (!S.custom?.name?.trim()) push('origin', `nome da ${label} própria`);
      const bs = customPicks(cr, S, rules);
      const left = bs.filter(b => !customBenefitDone(b)).length;
      if (left) push('origin', `${left} benefício(s) de ${label}`);
      const vals = bs.filter(b => b.kind !== 'unique' && b.value).map(b => `${b.kind}:${b.value}`);
      if (new Set(vals).size < vals.length) push('origin', `${label}: benefícios repetidos`);
      continue;
    }
    if (!o?.special && !o?.fixed && S.picks.length !== need) push('origin', `${need} benefício(s) de ${label}`);
    const originPool = ORIGIN_POWER_CHOICE[S.origin];
    if (originPool && !S.choice) push('origin', `${originPool === 'spell' ? 'magia' : 'poder'} de ${label}`);
    else if (originPool === 'classePropria') {
      // A classe pode ter sido trocada depois da escolha.
      const cls = idx.classes.find(c => c.uuid === cr.cls), p = idx.powerByUuid.get(S.choice);
      if (cls && p && !ownClassPower(cls.name, p)) push('origin', `${label}: ${p.name} não é poder de ${cls.name}, escolha outro`);
    }
    if (originItemChoices(S.origin).some(e => !originItemPick(idx.gear ?? [], S, e, e.id))) push('origin', `itens de ${label}`);
    if (S.picks.some(x => x.startsWith('generic:')) && !S.choice) push('origin', `poder de ${label}`);
  }
  if (!cr.cls) { push('class', 'classe'); push('skills', 'escolher a classe primeiro'); }
  else {
    const cls = idx.classes.find(c => c.uuid === cr.cls);
    if (gainsAt(cls?.name ?? '', 1).gains.some(x => x.kind === 'path') && !cr.path) push('class', 'caminho da classe');
    const sk = creationSkills(idx, cr, rules, info);
    if (sk.genericCraft && !cr.classCraft) push('skills', 'Ofício da classe');
    if (sk.spec?.oneOf.some((_, i) => !cr.classOneOf?.[i])) push('skills', 'perícia "ou" da classe');
    const p = sk.plan;
    if (p.picks.class.length < p.want.class) push('skills', `${p.want.class - p.picks.class.length} perícia(s) da classe`);
    if (p.picks.race.length < p.want.race) push('skills', `${p.want.race - p.picks.race.length} perícia(s) da raça`);
    if (p.picks.int.length < p.want.int) push('skills', `${p.want.int - p.picks.int.length} perícia(s) de Inteligência`);
  }
  extraIssues(idx, cr, age, push);
  for (const i of customIssues(cr, new Set(fxUuids(idx, cr, rules, info)))) push(i.step, i.text);
  if (rules.complications && cr.complication && !cr.complicationPower) push('complication', 'poder geral da complicação');
  const dv = devotionContext(app, cr);
  const required = mustBeDevout(dv.classes);
  if (required && !cr.god) push('god', `divindade (${required} é devoto)`);
  if (cr.god) {
    const r = devotionCheck({ god: cr.god, race: dv.race, classes: dv.classes, rules });
    if (r.level === 'block') push('god', `devoção a ${cr.god} não permitida`);
    else {
      const want = grantedPowerCount(cr.god, dv.classes);
      const have = [cr.godPower, cr.godPower2].filter(Boolean).length;
      if (have < want) push('god', want > 1 ? `${want - have} poder(es) concedido(s)` : 'poder concedido');
    }
  }
  return out;
}

export function creationProblems(app, cr) {
  return creationIssues(app, cr).map(i => i.text);
}

/** Botões ▲▼ da compra de pontos. */
export async function stepCreationAttribute(app, attr, delta) {
  if (!ATTRS.includes(attr)) return;
  const cr = readCreation(app.actor);
  // Parte do valor que aparece na tela: com o piso de um poder, subir parte do piso e descer não passa dele.
  const floor = powerFloors(app.index, cr)[attr];
  const cur = applyFloors(cr.base ?? {}, floor ? { [attr]: floor } : null).base[attr];
  const next = stepPoint(cur, Number(delta));
  if (floor && next < Math.min(4, floor.base)) return ui.notifications?.info(`${floor.powers.join(', ')} pede ${attr.charAt(0).toUpperCase()}${attr.slice(1)} ${floor.min}: tire o poder para baixar.`);
  await draftUpdate(app, { [`${FLAG}.base.${attr}`]: next });
}

/** Rola os atributos pelo método escolhido (4d6, 3d6, épica ou Nimb) e mostra no chat. */
export async function rollCreationAttributes(actor) {
  const cr = readCreation(actor);
  const method = currentMethod(cr);
  const m = ATTRIBUTE_METHODS[method];
  if (method === 'valkaria') {
    const roll = await new Roll('7d6').evaluate();
    let dice = (roll.dice?.[0]?.results ?? []).map(r => r.result).filter(Number.isFinite);
    if (dice.length !== 7) { dice = []; for (let i = 0; i < 7; i++) dice.push((await new Roll('1d6').evaluate()).total); }
    dice.sort((x, y) => y - x);
    await actor.update({ [`${FLAG}.vDice`]: dice, [`${FLAG}.-=vAssign`]: null });
    await postCard(actor, { tool: 'planner', title: 'Atributos rolados', subtitle: m.label, rows: [['7d6', dice.join(', ')], ['Total', String(dice.reduce((x, y) => x + y, 0))]], note: 'Aplique cada dado inteiro num atributo (todos começam em 8).' });
    return;
  }
  if (!m?.formula) return;
  const once = async () => (await new Roll(m.formula).evaluate()).total;
  let totals = [];
  for (let i = 0; i < (m.count ?? 6); i++) totals.push(await once());
  if (m.dropLowest) { const i = totals.indexOf(Math.min(...totals)); totals.splice(i, 1); }
  if (method === 'roll') {
    let guard = 0;
    while (totals.map(rollToValue).reduce((s, x) => s + x, 0) < 6 && guard++ < 50) {
      const i = totals.indexOf(Math.min(...totals));
      totals[i] = await once();
    }
  }
  const rolls = totals.map(t => ({ total: t, value: convertRoll(t, method) }));
  await actor.update({ [`${FLAG}.rolls`]: rolls, [`${FLAG}.rollMethod`]: method, [`${FLAG}.-=assign`]: null });
  await postCard(actor, { tool: 'planner', title: 'Atributos rolados', subtitle: m.label, rows: rolls.map((r, i) => [`${i + 1}ª rolagem`, `${r.total} → ${sign(r.value) || '0'}`]) });
}

/**
 * Aplica a criação na ficha. Ordem: atributos base → raça (o sistema aplica modificadores e habilidades
 * raciais e pergunta os atributos de escolha) → classe + habilidades de 1º nível → perícias → origens → complicações → divindade.
 * Guarda em history[1] o que foi feito, para "Desfazer".
 */
const applying = new Set(); // atores com a criação em andamento (um segundo clique em "Criar personagem" não roda de novo)

/** A ficha já passou pela criação (ou já tem classe)? Aí aplicar de novo duplicaria raça, poderes e itens. */
export const alreadyCreated = actor => !!actor?.getFlag?.(MODULE_ID, 'history')?.[1]?.creation || !!actor?.items?.some?.(i => i.type === 'classe');

export async function applyCreation(app) {
  const actor = app.actor;
  if (!actor || applying.has(actor.uuid)) return;
  applying.add(actor.uuid);
  try { await applyCreationOnce(app); } finally { applying.delete(actor.uuid); }
}

/**
 * Pergunta, numa janela só, a escolha interna dos poderes da criação (Foco em Arma, Proficiência, Familiar...), como a
 * subida de nível faz. Grava nos dados e devolve os itens a mais (Familiar Gato). "Escolher depois" deixa sem escolha.
 */
async function askPowerChoices(app, datas) {
  const labels = skillLabels();
  const rows = datas.filter(d => d?.type === 'poder' && powerChoice(d) && !d.flags?.[MODULE_ID]?.choice)
    .map((data, i) => ({ data, field: choiceSelect(data, `choice${i}`, app.index, labels) })).filter(r => r.field);
  if (!rows.length) return [];
  const got = await toolkitDialog().prompt({
    window: { title: 'Escolhas dos poderes' },
    content: `<p>Estes poderes pedem uma escolha:</p>${rows.map(r => r.field).join('')}`,
    ok: { label: 'Continuar', callback: (_ev, button) => rows.map(r => button.form?.elements?.[/name="(choice\d+)"/.exec(r.field)[1]]?.value ?? '') },
    rejectClose: false
  });
  const extra = [];
  for (const [i, { data }] of rows.entries()) {
    const spec = powerChoice(data), value = Array.isArray(got) ? got[i] : '';
    if (!value) continue;
    writeChoice(data, { value, label: powerChoiceLabel(spec, value, app.index, labels) }, MODULE_ID);
    const doc = spec.kind === 'variant' ? await fromUuid(value) : null;
    if (doc) extra.push(foundry.utils.mergeObject(game.items.fromCompendium(doc), { flags: { [MODULE_ID]: { plannerLevel: 1 } } }));
  }
  return extra;
}

async function applyCreationOnce(app) {
  const rules = getTableRules();
  const actor = app.actor;
  if (alreadyCreated(actor)) {
    ui.notifications.warn(`${actor.name} já foi criado. Para refazer, use "Desfazer" na Criação do Planejador antes.`);
    return;
  }
  const cr = readCreation(actor);
  const idx = app.index;
  const labels = skillLabels();
  const problems = creationProblems(app, cr);
  const ok = await toolkitDialog().confirm({
    window: { title: 'Criar personagem' },
    content: `<p>Aplicar a criação em <b>${escapeHtml(actor.name)}</b>?</p>${problems.length ? `<p>Ainda falta: ${problems.map(escapeHtml).join('; ')}.</p>` : ''}<p>Se a raça tiver atributos à escolha, o sistema vai perguntar.</p>`,
    rejectClose: false
  });
  if (!ok || alreadyCreated(actor)) return;
  const prev = {
    base: Object.fromEntries(ATTRS.map(a => [a, actor.system?.atributos?.[a]?.base ?? 0])),
    trained: Object.entries(actor.system?.pericias ?? {}).filter(([, s]) => s?.treinado).map(([k]) => k),
    origem: actor.system?.detalhes?.origem ?? '', divindade: actor.system?.detalhes?.divindade ?? '',
    conjuracao: actor.system?.attributes?.conjuracao ?? '',
    tp: Number(actor.system?.dinheiro?.tp) || 0,
    tc: Number(actor.system?.dinheiro?.tc) || 0
  };
  const created = [];
  const before = new Set(actor.items.map(i => i.id));
  let oldRaceData = [], saved = false;
  // Os itens são juntados numa fila e criados de uma vez (uma ida ao servidor em vez de uma por item).
  // A raça é a exceção: vai antes, sozinha, porque o sistema pode perguntar atributos ao criá-la.
  const queue = [];
  const abilitySlots = new Set();   // habilidades de classe: não entram se a ficha ou a fila já tiverem uma com o mesmo nome
  const queueData = (data) => {
    foundry.utils.setProperty(data, `flags.${MODULE_ID}.plannerLevel`, 1);
    queue.push(Promise.resolve(data));
    return queue.length - 1;
  };
  const ready = new Map();   // poderes que entram com a escolha já feita (Aspirante a herói com o atributo): uuid → dados
  const queueFrom = (uuid, extra = {}) => {
    if (ready.has(uuid)) return queueData(foundry.utils.mergeObject(foundry.utils.deepClone(ready.get(uuid)), extra));
    // Criação própria (poder ou item inventado): os dados saem do registro, não do compêndio.
    if (isCustom(uuid)) {
      const data = customItemData(idx.powerByUuid.get(uuid) ?? (idx.gear ?? []).find(g => g.uuid === uuid));
      if (!data) return -1;
      foundry.utils.mergeObject(data, extra);
      return queueData(data);
    }
    queue.push(fromUuid(uuid).then(doc => {
      if (!doc) return null;
      const data = game.items.fromCompendium(doc);
      foundry.utils.mergeObject(data, extra);
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.plannerLevel`, 1);
      return data;
    }));
    return queue.length - 1;
  };
  try {
    const age = ageFor(cr, rules);
    // 1) Atributos base (a raça o sistema aplica). Idade e Aspirante a herói vêm dos itens da Biblioteca de Arton;
    //    o que não tiver item entra na base.
    const info = raceInfo(idx, cr);
    const other = otherAttributes(idx, cr, rules, info);
    const ageRule = ageRuleFor(cr.ageRule, rules);
    const ageItem = ageRule === 'off' ? null : await ageItemData(ageRule, cr.age || 'jovem');
    const originsToBase = new Set();
    for (const n of other.needs.filter(x => x.pick)) {
      const uuid = n.uuid ?? idx.powers.find(x => x.tipo === 'origem' && x.key === fold(n.origin))?.uuid;
      const data = uuid ? await originAttrData(uuid, n.pick) : null;
      if (data) ready.set(uuid, data);
      else originsToBase.add(n.origin);
    }
    const toBase = other.parts.filter(p => p.how === 'escolha' && (p.key === 'age' ? !ageItem : originsToBase.has(p.key)));
    const base = addAttrs(baseAttributes(cr, rules, powerFloors(idx, cr, rules, info, other)), ...toBase.map(p => p.attrs));
    const update = Object.fromEntries(ATTRS.map(a => [`system.atributos.${a}.base`, base[a] ?? 0]));
    /** Atributos como ficam depois da raça: desempata o atributo-chave das magias de raça e de origem. */
    const finalAttrs = () => Object.fromEntries(ATTRS.map(a => [a, (Number(update[`system.atributos.${a}.base`]) || 0) + (Number(update[`system.atributos.${a}.racial`]) || 0)]));
    // 2) Raça (substitui uma raça anterior, como a ficha faz). O Toolkit grava os modificadores finais
    //    (fixos + à escolha + "+1" de habilidades) e zera os "atributos dinâmicos" para o sistema não perguntar de novo.
    const race = info.race;
    const raceNotes = [];
    if (cr.race) {
      oldRaceData = actor.items.filter(i => i.type === 'race').map(i => i.toObject());
      const oldRaces = oldRaceData.map(d => d._id);
      const custom = race && (rules.openRaces || Object.keys(info.attrBonus).length || race.dynamic?.length);
      const [raceDoc] = await Promise.all([isCustom(cr.race) ? null : fromUuid(cr.race), oldRaces.length ? actor.deleteEmbeddedDocuments('Item', oldRaces) : null]);
      if (race?.custom) {
        // Raça própria: o item nasce dos dados do jogador, com as habilidades como poderes raciais.
        const [item] = await actor.createEmbeddedDocuments('Item', [foundry.utils.mergeObject(customRaceData(race, racialAttributes(race, cr, rules, info.attrBonus)), { [`flags.${MODULE_ID}.plannerLevel`]: 1 })]);
        if (item) created.push(item.id);
        for (const u of race.grants ?? []) queueFrom(u);
      } else if (raceDoc) {
        const data = game.items.fromCompendium(raceDoc);
        foundry.utils.mergeObject(data, custom ? { system: { atributos: racialAttributes(race, cr, rules, info.attrBonus), atributosDinamicos: { value: [] } } } : {});
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.plannerLevel`, 1);
        const [item] = await actor.createEmbeddedDocuments('Item', [data]);
        if (item) created.push(item.id);
      }
      if (race) {
        // Garante o modificador racial final na ficha (mesmo que o sistema tenha perguntado algo ao criar a raça).
        const fin = racialAttributes(race, cr, rules, info.attrBonus);
        for (const a of ATTRS) update[`system.atributos.${a}.racial`] = fin[a] ?? 0;
      }
      // 2b) Escolhas dentro da raça: bancos (material, presentes…), poderes, magias e anotações
      for (const pool of info.pools) for (const u of cr.racePool?.[pool.id] ?? []) queueFrom(u);
      const labelsR = skillLabels();
      const spellNotes = [];
      for (const c of info.choices) for (const [i, slot] of c.slots.entries()) {
        const pick = cr.raceChoices?.[c.key]?.[i] ?? {};
        if (!pick.value) continue;
        const isPower = slot.kind === 'power' || ((slot.kind === 'skillOrPower' || slot.kind === 'bonusOrPower') && pick.mode === 'power');
        if (isPower && slot.via) queueFrom(pick.value, { flags: { [MODULE_ID]: { via: viaFlag(CROSS_CLASS_SOURCES[slot.via], idx.powerByUuid.get(pick.value)) } } });
        else if (isPower) queueFrom(pick.value);
        else if (slot.kind === 'spell' && slot.asNote) spellNotes.push(fromUuid(pick.value).then(d => `${c.name}: ${d?.name ?? pick.value}`, () => `${c.name}: ${pick.value}`));
        else if (slot.kind === 'spell') queueFrom(pick.value, { ...spellKeyData(bestKey(keysFromText(c.text), finalAttrs())), flags: { [MODULE_ID]: { learnedBy: 'raca' } } });
        else if (slot.kind === 'note' || slot.kind === 'bonusOrPower') raceNotes.push(`${c.name}: ${slot.label ?? '+2 em'} ${labelsR[pick.value] ?? pick.value}`);
      }
      raceNotes.push(...await Promise.all(spellNotes));
    }
    // 3) Classe + habilidades de 1º nível + caminho
    const cls = idx.classes.find(c => c.uuid === cr.cls);
    let classSlot = null;
    if (cls) {
      classSlot = queueFrom(cls.uuid, { system: { niveis: 1, inicial: true } });
      for (const gain of gainsAt(cls.name, 1).gains) {
        if (gain.kind === 'ability') {
          const ref = app.findAbility?.(cls.name, gain.item) ?? idx.powers.find(p => p.tipo === 'ability' && p.key === fold(gain.item));
          if (ref && !actor.items.some(i => fold(i.name) === ref.key)) abilitySlots.add(queueFrom(ref.uuid));
        }
      }
      if (cr.path) queueFrom(cr.path);
    }
    // 4) Perícias: classe (fixas, "ou", escolhidas), origem, raça e Inteligência — da grade única
    const sk = creationSkills(idx, cr, rules, info);
    const trained = new Set([...sk.plan.tiles.filter(t => t.lockedBy).map(t => t.key), ...sk.plan.picks.class, ...sk.plan.picks.race, ...sk.plan.picks.int]);
    const customs = [...sk.customs];
    const origins = [];
    for (const k of originSlots(cr, rules, info.noOrigin)) {
      const S = originSlot(cr, k);
      const origin = originOf(S);
      if (!origin) continue;
      origins.push({ origin, S });
      if (origin.custom) {
        if (!rules.customOrigins) continue;
        for (const b of customPicks(cr, S, rules)) {
          if (b.kind === 'power' && b.value) queueFrom(b.value);
          else if (b.kind === 'unique' && customBenefitDone(b)) queueData(customPowerData(b, origin.name));
        }
        continue;
      }
      if (origin.fixed) {
        const power = idx.powers.find(x => x.tipo === 'origem' && x.key === fold(origin.fixed.power));
        const powerSpell = { ...spellKeyData(bestKey(keysFromText(power?.description), finalAttrs())), flags: { [MODULE_ID]: { learnedBy: 'poder' } } };
        if (power) queueFrom(power.uuid);
        else if (origin.text) queueData(originPowerData(origin));
        const extra = ORIGIN_EXTRA_POWER[origin.name] && idx.powers.find(x => x.tipo === 'origem' && x.key === fold(ORIGIN_EXTRA_POWER[origin.name]));
        if (extra) queueFrom(extra.uuid);
        if (ORIGIN_POWER_CHOICE[origin.name] && S.choice) queueFrom(S.choice, ORIGIN_POWER_CHOICE[origin.name] === 'spell' ? powerSpell : undefined);
        // Magias que o poder ensina: não são de classe, então não contam no limite do Buscador.
        for (const u of originSpells(power?.description)) queueFrom(u, powerSpell);
        continue;
      }
      for (const pick of S.picks) {
        const [kind, value] = [pick.slice(0, pick.indexOf(':')), pick.slice(pick.indexOf(':') + 1)];
        if (kind === 'power') queueFrom(value);
        else if (kind === 'generic' && S.choice) queueFrom(S.choice);
        else if (kind === 'regional') { const rp = REGIONAL_POWERS.find(r => r.name === value); if (rp) queueData(regionalPowerData(rp)); }
      }
    }
    // Ofícios fora da lista do sistema (extras e de origem) viram perícias personalizadas ofiN.
    const tr = trainSkillsUpdate(actor.system?.pericias ?? {}, [...trained], labels, customs);
    Object.assign(update, tr.update);
    // 5) Origem, divindade e atributo-chave de magia
    const dvc = devotionContext(app, cr);
    const god = cr.god && devotionCheck({ god: cr.god, race: dvc.race, classes: dvc.classes, rules }).level !== 'block' ? cr.god : '';
    if (origins.length) update['system.detalhes.origem'] = origins.map(o => o.origin.name).join(' / ');
    if (god) update['system.detalhes.divindade'] = godName(cr);
    const pathName = idx.powerByUuid.get(cr.path)?.name ?? '';
    const pathKey = PATH_KEY[fold(pathName).split(':').pop()?.trim()];
    const key = pathKey ?? KEY_BY_CLASS[cls?.key];
    if (key) update['system.attributes.conjuracao'] = key;
    if (god) for (const u of [cr.godPower, cr.godPower2].slice(0, grantedPowerCount(god, dvc.classes))) if (u) queueFrom(u);
    // 6) Complicação (+ poder geral) e idade (complicações de idade, poder de "Já Vi Coisas")
    if (rules.complications && cr.complication) {
      queueFrom(cr.complication);
      if (cr.complicationPower) queueFrom(cr.complicationPower);
    }
    const ageSlot = ageItem ? queueData(ageItem) : null;
    for (const data of await Promise.all((cr.ageComps ?? []).slice(0, age.complications).filter(Boolean).map(ageComplicationData))) if (data) queueData(data);
    if (age.extraPower && cr.agePower) queueFrom(cr.agePower);
    // 7) Itens de origem (o dinheiro rolado entra no mesmo update do fim)
    const notes = [];
    let money = 0;
    for (const { origin, S } of origins) {
      if (origin.custom) {
        customItems(S).forEach(u => queueFrom(u));
        if (S.custom?.itemsNote?.trim()) notes.push(`${origin.name}: ${S.custom.itemsNote.trim()}`);
        continue;
      }
      const r = await queueOriginItems(actor, idx, origin.name, S, queueFrom);
      notes.push(...r.notes);
      money += r.money;
    }
    // 7b) Equipamento inicial (JdA p. 140): kit, armas, armadura, escudo e compras com o dinheiro inicial; a sobra vai para a ficha.
    const gear = await queueStartingGear(actor, idx, cr, age, queueFrom, async () => {
      const f = String(startingMoney(1));
      const roll = await new Roll(f).evaluate();
      await roll.toMessage?.({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'planner', title: 'Dinheiro inicial', result: `T$ ${f}` }) });
      return roll.total;
    });
    const coins = leftoverCoins(gear.leftTC);
    notes.push(...(gear.notes ?? []));
    if (money || coins.tp) update['system.dinheiro.tp'] = (Number(actor.system?.dinheiro?.tp) || 0) + money + coins.tp;
    if (coins.tc) update['system.dinheiro.tc'] = (Number(actor.system?.dinheiro?.tc) || 0) + coins.tc;
    // 7c) Magias de 1º círculo escolhidas no assistente
    const sp = queueCreationSpells(idx, cr, queueFrom, MODULE_ID);
    if (sp.schools?.length && sp.profile) update[`flags.${MODULE_ID}.casting.schools.${sp.profile.id}`] = sp.schools;
    // Cria tudo de uma vez, na ordem em que entrou na fila.
    const datas = await Promise.all(queue);
    datas.push(...await askPowerChoices(app, datas));
    // Poderes e magias entram uma vez só: se a mesma escolha veio por dois caminhos (banco da raça e escolha da raça,
    // origem e poder geral…) ou a ficha já tem o poder (habilidade racial que o sistema criou com a raça), não duplica.
    // Exceção: o que o banco da raça deixa repetir (Armadilha Terrível, para outra magia).
    const repeatable = new Set(info.pools.flatMap(pl => pl.repeat ?? []).map(fold));
    const onSheet = new Set(actor.items.filter(i => ['poder', 'magia'].includes(i.type)).map(i => `${i.type}|${fold(i.name)}`));
    const names = new Set();
    const typed = new Set(), twice = new Set(); // `twice`: escolhido em mais de um lugar, entrou uma vez só
    const slots = [];
    datas.forEach((d, i) => {
      if (!d) return;
      const name = fold(d.name);
      if (abilitySlots.has(i) && names.has(name)) return;
      if (['poder', 'magia'].includes(d.type) && !repeatable.has(name)) {
        const choice = d.flags?.[MODULE_ID]?.choice;
        const k = `${d.type}|${name}${choice ? `|${choice}` : ''}`;
        if (typed.has(k)) twice.add(d.name);
        if (typed.has(k) || onSheet.has(k)) return;
        typed.add(k);
      }
      names.add(name);
      slots.push(i);
    });
    const docs = slots.length ? await actor.createEmbeddedDocuments('Item', slots.map(i => datas[i])) : [];
    created.push(...docs.map(d => d.id));
    // O Foundry não garante a ordem do que volta: cada item é achado pelo tipo e pelo nome.
    const madeFrom = slot => { const d = slot === null ? null : datas[slot]; return d ? docs.find(i => i.type === d.type && i.name === d.name) ?? null : null; };
    const classItem = madeFrom(classSlot);
    if (ageSlot !== null) await applySmallerSize(actor, madeFrom(ageSlot));
    // 8) Atributos, perícias, origem, divindade e histórico para desfazer: uma gravação só
    Object.assign(update, {
      [`flags.${MODULE_ID}.history.1`]: { cls: cls?.name ?? '', classId: classItem?.id ?? null, classCreated: true, created, creation: true, prev, trained: tr.trained, customSkills: tr.created },
      [`flags.${MODULE_ID}.creationRules`]: { ageRule, age: ageRule !== 'off' ? (cr.age || 'jovem') : null, ageItem: !!ageItem, noPhysicalIncrease: !!age.noPhysicalIncrease, extraLevels: age.levels || 0 },
      [`flags.${MODULE_ID}.plan.-=creation`]: null
    });
    // Origem própria: guarda o que foi combinado (nome, história e benefícios), para consulta na ficha.
    const own = origins.filter(o => o.origin.custom).map(({ origin, S }) => ({ name: origin.name, story: S.custom?.story ?? '', benefits: customPicks(cr, S, rules).map(b => b.kind === 'unique' ? { kind: 'unique', name: b.name } : { kind: b.kind, value: b.value }), itemsNote: S.custom?.itemsNote ?? '' }));
    if (own.length) update[`flags.${MODULE_ID}.customOrigins`] = own;
    await actor.update(update);
    saved = true;
    const raceName = race?.name ?? '';
    await postCard(actor, {
      tool: 'planner', tone: 'success', title: 'Personagem criado', subtitle: `${actor.name} · ${raceName} ${cls?.name ?? ''}`.trim(),
      rows: [['Origem', origins.map(o => o.origin.name).join(' / ') || '—'], ['Divindade', god || '—'], ...minorGodRows(god, dvc.classes), ...(age.label ? [['Idade', age.label]] : []), ...(gear.money !== undefined ? [['Dinheiro inicial', `T$ ${gear.money}${gear.spentTC ? ` (gasto ${formatTC(gear.spentTC)})` : ''}`]] : [])],
      itemsTitle: 'Adicionado à ficha', items: created.map(id => actor.items.get(id)).filter(Boolean).map(d => ({ name: d.name, img: d.img })),
      note: [twice.size ? `Escolhido em mais de um lugar, entrou uma vez só: ${[...twice].join(', ')}.` : '', raceNotes.length ? `Escolhas da raça: ${raceNotes.join('; ')}.` : '', age.levels ? `Começa com ${age.levels} nível(is) a mais: suba-os no Planejador.` : '', notes.length ? `Itens de origem para combinar com o mestre: ${notes.join('; ')}` : ''].filter(Boolean).join(' ')
    });
    // Buscador só se ainda faltam magias (classe sem a etapa Magias, ou escolhas incompletas).
    if (gainsAt(cls?.name ?? '', 1).gains.some(g => g.kind === 'spells') && (!sp.profile || sp.missing > 0)) game.t20Toolkit?.buscador?.open({ actor, closeWhenDone: true });
  } catch (error) {
    console.error('[T20 Toolkit] Criação:', error);
    if (saved) { ui.notifications.error(`O personagem foi criado, mas a última parte falhou: ${error.message}`); return; }
    // Falhou antes de gravar o histórico: sem isto a ficha ficaria com metade dos itens, sem refazer nem desfazer.
    const back = await (async () => {
      const extra = actor.items.filter(i => !before.has(i.id)).map(i => i.id);
      if (extra.length) await actor.deleteEmbeddedDocuments('Item', extra);
      const races = oldRaceData.filter(d => !actor.items.has(d._id));
      if (races.length) await actor.createEmbeddedDocuments('Item', races, { keepId: true });
      return true;
    })().catch(e => { console.error('[T20 Toolkit] Criação (voltar atrás):', e); return false; });
    ui.notifications.error(`Não foi possível criar o personagem: ${error.message}. ${back ? 'A ficha voltou a como estava.' : 'Parte do que foi aplicado continua na ficha.'}`);
  }
}

/** Põe na fila os itens de uma origem e rola o dinheiro. Devolve os textos que não viram item e o dinheiro rolado. */
async function queueOriginItems(actor, idx, originName, S, queueFrom) {
  const gear = idx.gear ?? [];
  const notes = [];
  let money = 0;
  const list = ORIGIN_ITEMS[originName] ?? [];
  for (const [i, e] of list.entries()) {
    if (e.note) { notes.push(e.note); continue; }
    if (e.money) {
      const roll = await new Roll(e.money).evaluate();
      await roll.toMessage?.({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'planner', title: `Origem ${originName}`, result: e.label ?? `T$ ${e.money}` }) });
      money += roll.total;
      continue;
    }
    const uuid = (e.choose || e.weapon) ? originItemPick(gear, S, e, `i${i}`) : findGear(gear, e.item)?.uuid;
    if (!uuid) { notes.push(e.label ?? e.item ?? ''); continue; }
    queueFrom(uuid, e.qty ? { system: { qtd: e.qty } } : {});
  }
  return { notes: notes.filter(Boolean), money };
}

/** Desfaz a criação: remove itens criados (raça, classe, poderes) e volta atributos e perícias. */
export async function undoCreation(actor, h, extra = {}) {
  const ids = (h.created ?? []).filter(id => actor.items.get(id));
  const upd = Object.fromEntries(ATTRS.map(a => [`system.atributos.${a}.base`, h.prev?.base?.[a] ?? 0]));
  const createdSkills = new Set(h.customSkills ?? []);
  for (const k of h.trained ?? []) if (!(h.prev?.trained ?? []).includes(k) && !createdSkills.has(k)) upd[`system.pericias.${k}.treinado`] = false;
  for (const k of createdSkills) upd[`system.pericias.-=${k}`] = null;
  upd['system.detalhes.origem'] = h.prev?.origem ?? '';
  upd['system.detalhes.divindade'] = h.prev?.divindade ?? '';
  upd['system.attributes.conjuracao'] = h.prev?.conjuracao ?? '';
  if (h.prev?.tp !== undefined) upd['system.dinheiro.tp'] = h.prev.tp;
  if (h.prev?.tc !== undefined) upd['system.dinheiro.tc'] = h.prev.tc;
  upd[`flags.${MODULE_ID}.-=creationRules`] = null;
  upd[`flags.${MODULE_ID}.-=customOrigins`] = null;
  await Promise.all([ids.length ? actor.deleteEmbeddedDocuments('Item', ids) : null, actor.update({ ...upd, ...extra })]);
}
