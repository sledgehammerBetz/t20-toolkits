/**
 * Melhorias e encantos no item — ligação com a ficha do item do sistema.
 *
 * - Preço: ao trocar melhorias, material ou encantos (aba de melhorias, Forja ou macro), o preço passa a ser o preço
 *   base mais o das melhorias (regra da mesa `upgradePrice`). O preço base fica em `flags.t20-toolkit.basePrice`.
 *   Uma mudança que já traz o preço (a Forja) não é refeita.
 * - Quadro na aba de melhorias: a conta do preço, a CD extra de fabricação, os PM sacrificados, o que não fecha com as
 *   regras e o preço base editável.
 * - Com a automação de melhorias do item desligada, o sistema não grava as escolhas da aba (os campos não têm nome):
 *   o Toolkit grava.
 * - Encantos e materiais de bônus fixo (Formidável, Flamejante, Defensor, Adamante, Mitral...): um efeito no uso da arma
 *   e/ou um na ficha de quem tem o item, refeitos quando os encantos mudam (só com a automação de melhorias do item).
 *   Materiais com opção (esotéricos, Madeira Tollon na arma): um efeito de uso à parte por opção, que o jogador marca
 *   ao atacar ou lançar. Mitral muda o próprio item (espaço, penalidade, Destreza): os valores sem o material ficam em
 *   `flags.t20-toolkit.materialBase` e voltam quando o material sai.
 * - Flamejante, Elétrica, Drenante, Sanguinária, Dançarina e Conjuradora: cartão com botões depois do ataque
 *   (encantos-chat.js); a magia da Conjuradora é guardada pela aba de melhorias.
 */
import { MODULE_ID } from '../../constants.js';
import { installAcessorios, isEquipped as equipped } from './acessorios.js';
import { installEncantosChat, storedSpell, storeSpell, clearStored } from './encantos-chat.js';
import { escapeHtml, hasPower } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { serialQueue } from '../core/util.js';
import { hookName } from '../core/events-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { forgeCategory, currentUpgrades, forgeProblems, CATEGORIES, MATERIALS } from '../fabricacao/forja-rules.js';
import { baseItemPrice, enchantLabel, upgradeLabel, isSpecificMagic } from '../fabricacao/forja-actions.js';
import {
  touchesUpgrades, mergedUpgrades, stateOf, repriceUpgrades, priceBreakdown, extrasPrice, BOOK, enchantChanges, automatedEnchants, changesKey,
  materialChanges, automatedMaterial, materialItemPatch, materialNotes, BREATH_TYPES, withoutBuiltIn
} from './melhorias-rules.js';

import { installAtivacoes, itemActivations, postActivations } from './ativacoes.js';
import { MAX_DOSES, dosesOf, loadable, loadDose, unloadDoses } from './injecao.js';
import { HARMONIZED, harmonizedOf } from '../combate/acumulo-actions.js';
import { sneakFormulas } from '../combate/dano-actions.js';
import { augmentEffects, innovations } from './compendio-actions.js';
import {
  isFxKind, extraItemFx, fxSig, itemUpgradePatch, fixedUpgradeChanges, skillInText, plainFx, innovationProblems, MAX_INNOVATIONS
} from './efeitos-rules.js';

const tib = v => `T$ ${(Number(v) || 0).toLocaleString('pt-BR')}`;
const flat = obj => globalThis.foundry?.utils?.flattenObject?.(obj ?? {}) ?? obj ?? {};

/** Preço base guardado (null se não há). */
export function storedBase(item) {
  const f = item?.flags?.[MODULE_ID] ?? {};
  for (const v of [f.basePrice, f.forged?.basePrice]) if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
  return null;
}

/** preUpdateItem: refaz o preço quando as melhorias mudam. */
export function onPreUpdateItem(item, changes, options) {
  if (options?.t20tkPrice === false) return;
  if (!getTableRules().upgradePrice) return;
  const cat = forgeCategory(item);
  if (!cat) return;
  const f = flat(changes);
  if (!touchesUpgrades(f) || 'system.preco' in f) return;
  const before = currentUpgrades(item);
  const after = stateOf(mergedUpgrades(item.system?.upgrades ?? {}, f));
  const r = repriceUpgrades({ cat, price: item.system?.preco, base: storedBase(item), before, after });
  if (!r) return;
  foundry.utils.setProperty(changes, 'system.preco', r.price);
  foundry.utils.setProperty(changes, `flags.${MODULE_ID}.basePrice`, r.base);
}

/* ---------- encantos como efeitos ---------- */

const FX_FLAG = 'encantos';
const KIND_LABEL = { uso: 'Encantos e material', ficha: 'Encantos e material' };

/** Tipo do sopro do dragão do couro de dragão (escolhido na aba). */
const BREATH_FLAG = 'sopro';
export const breathOf = item => item?.flags?.[MODULE_ID]?.[BREATH_FLAG] ?? '';
const DMG_LABEL = { acido: 'ácido', eletricidade: 'eletricidade', fogo: 'fogo', frio: 'frio', luz: 'luz', trevas: 'trevas', essencia: 'essência', psiquico: 'psíquico' };

/** Mudanças que o item deveria ter agora: { uso, ficha }. */
export function wantedEnchantChanges(item) {
  const cat = forgeCategory(item);
  if (!cat || !item.system?.enableAutoUpgrades) return { uso: [], ficha: [] };
  const st = currentUpgrades(item);
  // Piedosa desativada por 1 PM: sem o +1d8 e com dano letal.
  const enchants = item.flags?.[MODULE_ID]?.piedosaOff ? st.enchants.filter(k => k !== 'merciful') : st.enchants;
  const e = enchantChanges(cat, enchants, { crit: item.system?.criticoM });
  const m = materialChanges(cat, st.material, { breath: breathOf(item) });
  const uso = [...e.use, ...m.use], ficha = [...e.actor, ...m.actor];
  if (!isSpecificMagic(item)) return { uso, ficha };
  const own = { rolls: item.system?.rolls, effects: [...(item.effects ?? [])].filter(fx => !fx.flags?.[MODULE_ID]?.[FX_FLAG] && !fx.flags?.tormenta20?.upgrade) };
  return { uso: withoutBuiltIn(uso, own), ficha: withoutBuiltIn(ficha, own) };
}

/* ---------- inovações e melhoria improvisada (Mestre de Armearia, Deuses de Arton) ---------- */

const INO_FLAG = 'inovacoes';
const IMPROV_FLAG = 'improviso';
const listFlag = (item, k) => (Array.isArray(item?.flags?.[MODULE_ID]?.[k]) ? item.flags[MODULE_ID][k] : []);
/** Inovações da arma ou da munição (as fixas e a improvisada nesta cena). */
export const innovationsOf = item => [...new Set([...listFlag(item, INO_FLAG), item?.flags?.[MODULE_ID]?.[IMPROV_FLAG]?.inovacao].filter(Boolean))];
export const improvisedOf = item => item?.flags?.[MODULE_ID]?.[IMPROV_FLAG] ?? null;
const isFirearm = item => item?.system?.proficiencia === 'fogo' || /h[ií]brida/i.test(item?.system?.description?.value ?? '');

/** Troca as inovações do item (até 4). */
export async function setInnovations(item, keys = []) {
  const list = [...new Set(keys)].filter(k => innovations().some(i => i.key === k));
  const bad = innovationProblems(forgeCategory(item), list, innovations(), { fogo: isFirearm(item) });
  if (bad.length) throw new Error(bad.join(' '));
  return item.update({ [`flags.${MODULE_ID}.${INO_FLAG}`]: list });
}

/**
 * Improvisar o Progresso: 2 PM por uma melhoria (menos material especial) e +2 PM por uma inovação, até o fim da cena,
 * numa arma de fogo empunhada. Não contam no limite nem no preço do item.
 */
export async function improvise(item, { melhoria = '', inovacao = '', pagar = true } = {}) {
  const actor = item?.actor;
  if (!actor?.isOwner) throw new Error('T20 Toolkit: só quem controla a ficha improvisa.');
  if (!melhoria) throw new Error('Escolha a melhoria.');
  if (improvisedOf(item)) throw new Error(`${item.name} já tem uma melhoria improvisada nesta cena.`);
  const cost = pagar ? 2 + (inovacao ? 2 : 0) : 0;
  const pm = actor.system?.attributes?.pm ?? {};
  if ((Number(pm.value) || 0) + (Number(pm.temp) || 0) < cost) throw new Error(`${actor.name} precisa de ${cost} PM.`);
  if (cost) await actor.spendMana(cost, 0, false);
  await item.update({ [`flags.${MODULE_ID}.${IMPROV_FLAG}`]: { melhoria, inovacao } });
  return improvisedOf(item);
}

/** Fim da cena: tira as melhorias improvisadas. */
async function endImprovised(actors) {
  for (const actor of actors) for (const item of actor?.items ?? []) if (improvisedOf(item)) await item.update({ [`flags.${MODULE_ID}.-=${IMPROV_FLAG}`]: null });
}

/** Efeito de uma melhoria do sistema (CONFIG.T20.upgrades), para a improvisada. */
function systemUpgradeFx(key) {
  const fx = CONFIG.T20.upgrades?.weapon?.[key] ?? CONFIG.T20.upgrades?.general?.[key];
  return fx ? [{ ...plainFx(fx), name: game.i18n.localize(fx.name ?? '') }] : [];
}

/** Efeitos extras do item (efeitos-rules.js): { kind: efeito }. */
export function wantedExtras(item) {
  const cat = forgeCategory(item);
  if (!cat || !item.system?.enableAutoUpgrades) return {};
  const st = currentUpgrades(item), improv = improvisedOf(item)?.melhoria ?? '';
  let library = augmentEffects(), upgrades = st.upgrades;
  if (improv && !upgrades.includes(improv)) {
    if (!library.has(improv)) library = new Map([...library, [`mel-${improv}`, systemUpgradeFx(improv)]]);
    upgrades = [...upgrades, library.has(`mel-${improv}`) ? `mel-${improv}` : improv];
  }
  const ctx = { furtivo: st.enchants.includes('assassin') ? sneakFormulas(item.actor)[0] ?? '' : '', ataqueExtra: !!item.actor && hasPower(item.actor, 'Ataque Extra') };
  return Object.fromEntries(extraItemFx(cat, { upgrades, enchants: st.enchants, inovacoes: innovationsOf(item) }, library, ctx).map(f => [f.kind, f]));
}

function extraData(item, f) {
  return {
    name: f.name, img: f.img || item.img, origin: item.uuid, changes: f.changes, statuses: f.statuses, duration: f.duration,
    disabled: f.onuse ? !f.on : f.off, transfer: f.transfer, description: f.description,
    flags: { tormenta20: { durationScene: false, ...f.flags, onuse: f.onuse, ...(f.custo ? { custo: String(f.custo) } : {}) }, [MODULE_ID]: { [FX_FLAG]: f.kind, sig: fxSig(f) } }
  };
}

/** Mudanças que o efeito da melhoria do sistema deveria ter, para as que vêm erradas (Discreto, Delicada, Aprimorado). */
function systemFixes(item) {
  if (!item.system?.enableAutoUpgrades) return [];
  const out = [];
  for (const doc of [item, item.actor]) for (const e of doc?.effects ?? []) {
    const up = e.flags?.tormenta20?.upgrade;
    if (!up || (doc !== item && e.origin !== item.uuid)) continue;
    const skill = up === 'enhanced' ? skillInText(`${item.name} ${item.system?.description?.value ?? ''}`, skillLabels()) : '';
    const want = fixedUpgradeChanges(up, { skill, upgrades: currentUpgrades(item).upgrades });
    if (want && changesKey(want) !== changesKey(e.changes)) out.push({ doc, id: e.id, changes: want });
  }
  return out;
}
const skillLabels = () => Object.fromEntries(Object.entries(CONFIG.T20.pericias ?? {}).map(([k, v]) => [k, game.i18n.localize(typeof v === 'string' ? v : v?.label ?? '')]));

/** Opções do material (efeitos de uso à parte): { 'opcao-<id>': option }. */
export function wantedMaterialOptions(item) {
  const cat = forgeCategory(item);
  if (!cat || !item.system?.enableAutoUpgrades) return {};
  return Object.fromEntries(materialChanges(cat, currentUpgrades(item).material, { breath: breathOf(item) }).options.map(o => [`opcao-${o.id}`, o]));
}

const optionSig = o => `${changesKey(o.changes)}|${o.custo}|${o.spell}|${!!o.on}|${o.items ?? ''}`;

/** Efeitos do Toolkit no próprio item (qualquer origem: o item pode ter vindo de outra ficha) ou no personagem (origem = o item). */
const ownFx = (doc, item, kind) => (doc?.effects?.filter(e => e.flags?.[MODULE_ID]?.[FX_FLAG] === kind && (doc === item || e.origin === item.uuid)) ?? []);
const optionKinds = doc => (doc?.effects ?? []).map(e => e.flags?.[MODULE_ID]?.[FX_FLAG]).filter(k => isFxKind(k));

/** Os efeitos do Toolkit batem com os encantos e o material? */
export function enchantEffectsInSync(item) {
  const want = wantedEnchantChanges(item);
  const fixed = Object.entries(want).every(([kind, changes]) => {
    const have = ownFx(item, item, kind);
    if (!changes.length) return !have.length && !ownFx(item.actor, item, kind).length;
    return have.length === 1 && have[0].flags[MODULE_ID].sig === changesKey(changes);
  });
  if (!fixed) return false;
  const extras = wantedExtras(item);
  const opts = { ...wantedMaterialOptions(item), ...extras };
  const kinds = new Set([...Object.keys(opts), ...optionKinds(item)]);
  for (const kind of kinds) {
    const have = ownFx(item, item, kind);
    if (!opts[kind]) { if (have.length) return false; continue; }
    if (have.length !== 1 || have[0].flags[MODULE_ID].sig !== (extras[kind] ? fxSig(extras[kind]) : optionSig(opts[kind]))) return false;
  }
  return !systemFixes(item).length && materialItemInSync(item);
}

function effectData(item, kind, changes, names) {
  const use = kind === 'uso', ammo = use && forgeCategory(item) === 'municao';
  // Munição não é usada direto: o bônus aparece (desmarcado) no ataque de quem a carrega, como nas melhorias do sistema.
  return {
    name: `${KIND_LABEL[kind]}: ${names}`, img: item.img, origin: item.uuid, changes, disabled: ammo, transfer: !use || ammo,
    description: use ? 'Bônus fixos dos encantos e do material da arma (T20 Toolkit).' : 'Bônus fixos dos encantos e do material do item (T20 Toolkit).',
    flags: { tormenta20: { onuse: use, self: use && !ammo, attack: ammo, durationScene: false }, [MODULE_ID]: { [FX_FLAG]: kind, sig: changesKey(changes) } }
  };
}

/** Opção do material: na arma, como a Harmonizada (no uso dela); no esotérico, como o Energético (ao lançar magia). */
function optionData(item, kind, o) {
  const tf = { onuse: true, durationScene: false, self: !o.spell };
  if (o.custo) tf.custo = o.custo;
  if (o.spell) tf.spell = true;
  for (const k of ['skill', 'attack']) if (o[k]) Object.assign(tf, { [k]: true, self: false, items: o.items ?? '' });
  return {
    name: o.label, img: item.img, origin: item.uuid, changes: o.changes, disabled: !o.on, transfer: !tf.self,
    description: `Opção do material especial (JdA p. 166–167, T20 Toolkit).${o.custo ? ` Custo: ${Number(o.custo) > 0 ? '+' : ''}${o.custo} PM.` : ''}`,
    flags: { tormenta20: tf, [MODULE_ID]: { [FX_FLAG]: kind, sig: optionSig(o) } }
  };
}

/** Nomes dos encantos e do material com efeito automático. */
function automatedNames(item, cat) {
  const st = currentUpgrades(item);
  return [...automatedEnchants(cat, st.enchants).map(k => enchantLabel(cat, k)), ...(automatedMaterial(cat, st.material) ? [MATERIALS[st.material]?.label ?? st.material] : [])];
}

/* ---------- material no próprio item (Mitral) ---------- */

const BASE_FLAG = 'materialBase';
const ITEM_PATHS = { alcance: 'system.alcance', espacos: 'system.espacos', penalidade: 'system.armadura.penalidade', maxAtr: 'system.armadura.maxAtr' };
const itemValues = item => ({ alcance: item.system?.alcance, espacos: item.system?.espacos, penalidade: item.system?.armadura?.penalidade, maxAtr: item.system?.armadura?.maxAtr });

/** Valores que o item deve ter agora e a base guardada: { want, base, orig }. */
function materialItemState(item) {
  const base = item.flags?.[MODULE_ID]?.[BASE_FLAG] ?? null;
  const orig = { ...itemValues(item), ...(base ?? {}) };
  const cat = forgeCategory(item), st = currentUpgrades(item);
  const want = cat && item.system?.enableAutoUpgrades
    ? itemUpgradePatch(cat, { ...st, upgrades: [...st.upgrades, improvisedOf(item)?.melhoria].filter(Boolean) }, { ...orig, proposito: item.system?.proposito }, materialItemPatch(cat, st.material, orig)) : {};
  return { want, base, orig };
}

/** O item tem os valores do material (ou os originais, sem material)? */
export function materialItemInSync(item) {
  const { want, base } = materialItemState(item);
  const now = itemValues(item);
  if (!Object.keys(want).length) return !base;
  return !!base && Object.entries(want).every(([k, v]) => String(now[k]) === String(v));
}

/** Põe no item os valores do material, ou devolve os originais quando o material sai. */
export async function syncMaterialItem(item) {
  if (!item?.isOwner || materialItemInSync(item)) return false;
  const { want, base, orig } = materialItemState(item);
  const upd = {};
  if (Object.keys(want).length) {
    const keep = base ?? Object.fromEntries(Object.keys(ITEM_PATHS).filter(k => orig[k] !== undefined).map(k => [k, orig[k]]));
    for (const [k, v] of Object.entries(want)) upd[ITEM_PATHS[k]] = v;
    for (const k of Object.keys(ITEM_PATHS)) if (!(k in want) && base && base[k] !== undefined) upd[ITEM_PATHS[k]] = base[k];
    upd[`flags.${MODULE_ID}.${BASE_FLAG}`] = keep;
  } else {
    for (const [k, v] of Object.entries(base ?? {})) if (ITEM_PATHS[k] && v !== undefined && v !== null) upd[ITEM_PATHS[k]] = v;
    upd[`flags.${MODULE_ID}.-=${BASE_FLAG}`] = null;
  }
  await item.update(upd, { t20tkPrice: false });
  return true;
}

/**
 * Refaz os efeitos dos encantos do item (no item e, se transfere, no personagem). Devolve quantos criou.
 * Uma vez por item de cada vez: duas ao mesmo tempo (criar e já trocar um encanto) deixavam o efeito em dobro.
 */
export async function syncEnchantEffects(item) {
  if (!item?.isOwner || !forgeCategory(item)) return 0;
  return syncing(item.uuid, () => syncNow(item));
}
const syncing = serialQueue();
async function syncNow(item) {
  if (item.actor ? !item.actor.items.has(item.id) : item.id && !item.pack && !game.items.has(item.id)) return 0; // apagado enquanto esperava
  const want = wantedEnchantChanges(item);
  const cat = forgeCategory(item);
  const names = automatedNames(item, cat).join(', ');
  let made = 0;
  const redo = async (kind, data, same) => {
    const have = ownFx(item, item, kind);
    if (data && have.length === 1 && same(have[0])) return;
    const onActor = ownFx(item.actor, item, kind);
    if (onActor.length) await item.actor.deleteEmbeddedDocuments('ActiveEffect', onActor.map(e => e.id), { render: false });
    if (have.length) await item.deleteEmbeddedDocuments('ActiveEffect', have.map(e => e.id), { render: false });
    if (!data) return;
    if (data.transfer && item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', [data], { render: false });
    await item.createEmbeddedDocuments('ActiveEffect', [data]);
    made++;
  };
  for (const [kind, changes] of Object.entries(want)) {
    await redo(kind, changes.length ? effectData(item, kind, changes, names) : null, fx => fx.flags[MODULE_ID].sig === changesKey(changes));
  }
  const extras = wantedExtras(item);
  const opts = { ...wantedMaterialOptions(item), ...extras };
  for (const kind of new Set([...Object.keys(opts), ...optionKinds(item)])) {
    const o = opts[kind];
    if (extras[kind]) { await redo(kind, extraData(item, o), fx => fx.flags[MODULE_ID].sig === fxSig(o)); continue; }
    await redo(kind, o ? optionData(item, kind, o) : null, fx => fx.flags[MODULE_ID].sig === optionSig(o));
  }
  for (const f of systemFixes(item)) await f.doc.updateEmbeddedDocuments('ActiveEffect', [{ _id: f.id, changes: f.changes }]);
  await syncMaterialItem(item);
  return made;
}

const ENCHANT_PATHS = ['system.upgrades', 'system.enableAutoUpgrades', 'system.criticoM', `flags.${MODULE_ID}.${BREATH_FLAG}`, `flags.${MODULE_ID}.${INO_FLAG}`, `flags.${MODULE_ID}.${IMPROV_FLAG}`, `flags.${MODULE_ID}.-=${IMPROV_FLAG}`];
function onUpdateItem(item, changes, options, userId) {
  if (userId !== game.user?.id || !forgeCategory(item)) return;
  const keys = Object.keys(flat(changes));
  if (!keys.some(k => ENCHANT_PATHS.some(p => k === p || k.startsWith(`${p}.`)))) return;
  syncEnchantEffects(item).catch(e => console.error('[T20 Toolkit] Encantos:', e));
}
function onCreateItem(item, options, userId) {
  const st = currentUpgrades(item);
  if (userId !== game.user?.id || !item.actor || !forgeCategory(item) || (!st.enchants.length && !st.material && !st.upgrades.length && !innovationsOf(item).length)) return;
  if (enchantEffectsInSync(item)) return;
  syncEnchantEffects(item).catch(e => console.error('[T20 Toolkit] Encantos:', e));
}

/** Troca o preço base e refaz o preço com as melhorias de agora. */
export async function setBasePrice(item, base) {
  const b = Math.max(0, Math.round(Number(base) || 0));
  const cat = forgeCategory(item);
  return item.update({ [`flags.${MODULE_ID}.basePrice`]: b, 'system.preco': b + extrasPrice(cat, currentUpgrades(item)) });
}

/** Põe no item o preço da conta (base + melhorias). */
export async function applyUpgradePrice(item) {
  return setBasePrice(item, baseItemPrice(item));
}

/** Dados do quadro da aba. */
export function panelData(item) {
  const cat = forgeCategory(item);
  if (!cat) return null;
  const state = currentUpgrades(item);
  const base = baseItemPrice(item);
  const b = priceBreakdown({ cat, base, state });
  const problems = forgeProblems(cat, state, { specific: isSpecificMagic(item), label: k => enchantLabel(cat, k), itemName: item.name });
  const price = Number(item.system?.preco) || 0;
  const automated = automatedNames(item, cat);
  const reminders = materialNotes(cat, state.material);
  return { cat, state, base, ...b, price, differs: price !== b.total, problems, auto: !!item.system?.enableAutoUpgrades, rule: getTableRules().upgradePrice, automated, reminders };
}

export function panelHTML(item, { editable = false } = {}) {
  const d = panelData(item);
  if (!d) return '';
  const rows = d.rows.map(r => `<tr><th scope="row">${r.key === 'base'
    ? `Preço base${editable ? ` <input type="number" min="0" step="1" value="${d.base}" data-t20tk-base aria-label="Preço base (T$)">` : ''}`
    : escapeHtml(r.label)}</th><td>${tib(r.value)}</td></tr>`).join('');
  const names = [
    ...d.state.upgrades.map(k => upgradeLabel(d.cat, k)),
    ...d.state.enchants.map(k => enchantLabel(d.cat, k))
  ];
  const facts = [
    d.dc ? `CD de fabricação +${d.dc}` : '',
    d.pm ? `${d.pm} PM sacrificado${d.pm > 1 ? 's' : ''} por quem encanta` : '',
    d.tier ? `item mágico ${d.tier}` : ''
  ].filter(Boolean).join(' · ');
  return `<fieldset class="t20tk-mel" data-t20tk-mel>
    <legend><i class="fa-solid fa-coins" inert></i> T20 Toolkit · preço</legend>
    <table class="t20tk-mel-table"><tbody>${rows}</tbody>
      <tfoot><tr><th scope="row">Total</th><td><b>${tib(d.total)}</b></td></tr></tfoot></table>
    ${names.length ? `<p class="t20tk-mel-note">${names.map(escapeHtml).join(', ')}</p>` : ''}
    ${facts ? `<p class="t20tk-mel-note">${facts}</p>` : ''}
    ${d.automated.length && d.auto ? `<p class="t20tk-mel-note"><i class="fa-solid fa-wand-magic-sparkles" inert></i> Efeito automático: ${d.automated.map(escapeHtml).join(', ')}.</p>` : ''}
    ${d.reminders.map(r => `<p class="t20tk-mel-note"><i class="fa-solid fa-circle-info" inert></i> Lembrete: ${escapeHtml(r)}</p>`).join('')}
    ${breathHTML(item, d, editable)}
    ${innovationHTML(item, d, editable)}
    ${editable && item.actor && itemActivations(item).length ? '<p class="t20tk-mel-note"><button type="button" data-t20tk-ativar>Ativar encantos</button></p>' : ''}
    ${d.problems.map(p => `<p class="t20tk-mel-warn"><i class="fa-solid fa-triangle-exclamation" inert></i> ${escapeHtml(p)}</p>`).join('')}
    ${d.differs ? `<p class="t20tk-mel-note">Preço na ficha: ${tib(d.price)}.${editable ? ` <button type="button" data-t20tk-price>Usar ${tib(d.total)}</button>` : ''}</p>` : ''}
    ${casterHTML(item, d, editable)}
    ${harmonizedHTML(item, d, editable)}
    ${injectionHTML(item, d, editable)}
    <p class="t20tk-mel-note">${d.rule ? 'O preço acompanha as trocas desta aba' : 'Preço automático desligado em Regras da mesa'} (${BOOK}).${d.auto ? '' : ' Automação de melhorias desligada: as escolhas ficam gravadas, mas sem efeitos.'} ${CATEGORIES[d.cat]?.label ?? ''}.</p>
  </fieldset>`;
}

/** Couro de dragão: o tipo do sopro (redução de dano da armadura e opção do esotérico). */
function breathHTML(item, d, editable) {
  if (d.state.material !== 'dragon-leather' || !['leve', 'pesada', 'escudo', 'esoterico'].includes(d.cat)) return '';
  const cur = breathOf(item);
  if (!editable) return cur ? `<p class="t20tk-mel-note">Sopro do dragão: ${escapeHtml(DMG_LABEL[cur] ?? cur)}.</p>` : '';
  return `<p class="t20tk-mel-note">Sopro do dragão: <select data-t20tk-breath aria-label="Tipo do sopro do dragão"><option value="">—</option>${BREATH_TYPES.map(t => `<option value="${t}" ${cur === t ? 'selected' : ''}>${escapeHtml(DMG_LABEL[t] ?? t)}</option>`).join('')}</select></p>`;
}

/** Inovações (Mestre de Armearia) e a melhoria improvisada na cena. */
function innovationHTML(item, d, editable) {
  const known = innovations().filter(i => i.cat === d.cat && (d.cat !== 'arma' || isFirearm(item) || i.key === 'ino-camara-de-bala'));
  const cur = listFlag(item, INO_FLAG), improv = improvisedOf(item);
  const label = k => innovations().find(i => i.key === k)?.label ?? k;
  const out = [];
  if (cur.length || (editable && known.length)) {
    out.push(editable
      ? `<details class="t20tk-mel-ino" ${cur.length ? 'open' : ''}><summary>Inovações (${cur.length} de ${MAX_INNOVATIONS})</summary>${known.map(i => `<label title="${escapeHtml(i.note)}"><input type="checkbox" value="${i.key}" data-t20tk-ino ${cur.includes(i.key) ? 'checked' : ''}> ${escapeHtml(i.label)}</label>`).join('')}</details>`
      : `<p class="t20tk-mel-note">Inovações: ${cur.map(k => escapeHtml(label(k))).join(', ')}.</p>`);
  }
  if (improv) out.push(`<p class="t20tk-mel-note">Improvisado até o fim da cena: ${escapeHtml(upgradeLabel(d.cat, improv.melhoria))}${improv.inovacao ? ` e ${escapeHtml(label(improv.inovacao))}` : ''}.</p>`);
  else if (editable && d.cat === 'arma' && isFirearm(item) && item.actor && hasPower(item.actor, 'Improvisar o Progresso')) {
    const ups = Object.entries(CONFIG.T20.weaponUpgrades ?? {}).filter(([k]) => k && k !== 'specialmaterial' && !d.state.upgrades.includes(k));
    out.push(`<p class="t20tk-mel-note">Improvisar o Progresso: <select data-t20tk-improv-up aria-label="Melhoria improvisada">${ups.map(([k, v]) => `<option value="${k}">${escapeHtml(game.i18n.localize(v))}</option>`).join('')}</select>
      <select data-t20tk-improv-ino aria-label="Inovação improvisada"><option value="">Sem inovação</option>${known.filter(i => !cur.includes(i.key)).map(i => `<option value="${i.key}">${escapeHtml(i.label)} (+2 PM)</option>`).join('')}</select> <button type="button" data-t20tk-improv>Aplicar (2 PM)</button></p>`);
  }
  return out.join('');
}

/** Conjuradora: a magia guardada e o seletor para guardar uma da ficha. */
function casterHTML(item, d, editable) {
  if (!d.state.enchants.includes('caster')) return '';
  const st = storedSpell(item);
  if (st) return `<p class="t20tk-mel-note"><i class="fa-solid fa-hat-wizard" inert></i> Magia guardada: <b>${escapeHtml(st.name)}</b> (${st.pm} PM pagos). Sai sem custo ao acertar, pelo cartão do ataque.${editable ? ' <button type="button" data-t20tk-caster-clear>Tirar</button>' : ''}</p>`;
  const spells = item.actor?.items?.filter(i => i.type === 'magia') ?? [];
  if (!editable || !spells.length) return '<p class="t20tk-mel-note"><i class="fa-solid fa-hat-wizard" inert></i> Conjuradora: nenhuma magia guardada.</p>';
  return `<p class="t20tk-mel-note"><i class="fa-solid fa-hat-wizard" inert></i> Guardar uma magia (com alvo de criatura ou área; paga o custo agora): <select data-t20tk-caster-spell>${spells.map(sp => `<option value="${sp.id}">${escapeHtml(sp.name)}</option>`).join('')}</select> <button type="button" data-t20tk-caster-store>Guardar</button></p>`;
}

/** Harmonizada e Harmonizado: a habilidade ou magia que recebe o −1 PM (JdA p. 165). */
function harmonizedHTML(item, d, editable) {
  if (!d.state.upgrades.includes('harmonized')) return '';
  const cur = harmonizedOf(item), magic = d.cat === 'esoterico', what = magic ? 'Magia harmonizada' : 'Habilidade harmonizada';
  if (!editable) return cur ? `<p class="t20tk-mel-note">${what}: ${escapeHtml(cur)}.</p>` : '';
  const own = item.actor ? [...(magic ? item.actor.items.filter(i => i.type === 'magia') : item.actor.effects.filter(e => e.flags?.tormenta20?.onuse && e.flags.tormenta20.attack && Number(e.flags.tormenta20.custo) > 0))].map(x => x.name) : [];
  const names = [...new Set([cur, ...own].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return `<p class="t20tk-mel-note">${what}: <select data-t20tk-harm aria-label="${what}"><option value="">Qualquer uma (sem conferir)</option>${names.map(n => `<option ${n === cur ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></p>`;
}

/** Injeção alquímica: as doses na arma e o seletor para carregar uma. */
function injectionHTML(item, d, editable) {
  if (d.cat !== 'arma' || ![...d.state.upgrades, improvisedOf(item)?.melhoria].includes('injection')) return '';
  const doses = dosesOf(item), full = doses.length >= MAX_DOSES;
  const out = [`<p class="t20tk-mel-note"><i class="fa-solid fa-syringe" inert></i> Injeção alquímica: ${doses.length ? doses.map(x => escapeHtml(x.name)).join(', ') : 'vazia'} (${doses.length} de ${MAX_DOSES} doses).${editable && doses.length ? ' <button type="button" data-t20tk-dose-clear>Tirar</button>' : ''}</p>`];
  const list = editable && !full ? loadable(item.actor) : [];
  if (list.length) out.push(`<p class="t20tk-mel-note"><select data-t20tk-dose aria-label="Preparado">${list.map(i => `<option value="${i.id}">${escapeHtml(i.name)} (${Number(i.system.qtd) || 0})</option>`).join('')}</select> <button type="button" data-t20tk-dose-load>Carregar (ação completa)</button></p>`);
  return out.join('');
}

/** renderItemSheet: quadro na aba de melhorias e gravação das escolhas com a automação desligada. */
export function onRenderItemSheet(app, html) {
  const item = app?.item ?? app?.document;
  if (!item || !forgeCategory(item)) return;
  const root = html?.[0] ?? html;
  const tab = root?.querySelector?.('.tab.enhancements') ?? app?.element?.[0]?.querySelector?.('.tab.enhancements');
  if (!tab) return;
  const editable = !!(app.isEditable ?? item.isOwner);
  if (editable && !item.system?.enableAutoUpgrades) {
    for (const sel of tab.querySelectorAll('select.updateUpgrades')) {
      if (sel.name || sel.dataset.t20tkWired) continue;
      sel.dataset.t20tkWired = '1';
      sel.addEventListener('change', ev => item.update({ [ev.currentTarget.dataset.name]: ev.currentTarget.value }));
    }
  }
  tab.querySelector('[data-t20tk-mel]')?.remove();
  tab.insertAdjacentHTML('beforeend', panelHTML(item, { editable }));
  const box = tab.querySelector('[data-t20tk-mel]');
  box?.querySelector('[data-t20tk-base]')?.addEventListener('change', ev => { ev.stopPropagation(); setBasePrice(item, ev.currentTarget.value); });
  box?.querySelector('[data-t20tk-base]')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } });
  box?.querySelector('[data-t20tk-price]')?.addEventListener('click', ev => { ev.preventDefault(); applyUpgradePrice(item); });
  box?.querySelector('[data-t20tk-breath]')?.addEventListener('change', ev => { ev.stopPropagation(); item.setFlag(MODULE_ID, BREATH_FLAG, ev.currentTarget.value); });
  box?.querySelector('[data-t20tk-ativar]')?.addEventListener('click', ev => { ev.preventDefault(); postActivations(item); });
  const fail = error => ui.notifications.warn(error.message);
  for (const c of box?.querySelectorAll('[data-t20tk-ino]') ?? []) c.addEventListener('change', ev => {
    ev.stopPropagation();
    setInnovations(item, [...box.querySelectorAll('[data-t20tk-ino]:checked')].map(x => x.value)).catch(error => { c.checked = !c.checked; fail(error); });
  });
  for (const s of box?.querySelectorAll('[data-t20tk-improv-up], [data-t20tk-improv-ino]') ?? []) s.addEventListener('change', ev => ev.stopPropagation());
  box?.querySelector('[data-t20tk-improv]')?.addEventListener('click', ev => {
    ev.preventDefault();
    improvise(item, { melhoria: box.querySelector('[data-t20tk-improv-up]').value, inovacao: box.querySelector('[data-t20tk-improv-ino]').value }).catch(fail);
  });
  box?.querySelector('[data-t20tk-harm]')?.addEventListener('change', ev => { ev.stopPropagation(); item.setFlag(MODULE_ID, HARMONIZED, ev.currentTarget.value); });
  box?.querySelector('[data-t20tk-dose]')?.addEventListener('change', ev => ev.stopPropagation());
  box?.querySelector('[data-t20tk-dose-load]')?.addEventListener('click', ev => { ev.preventDefault(); loadDose(item, item.actor.items.get(box.querySelector('[data-t20tk-dose]').value)).catch(fail); });
  box?.querySelector('[data-t20tk-dose-clear]')?.addEventListener('click', ev => { ev.preventDefault(); unloadDoses(item).catch(fail); });
  box?.querySelector('[data-t20tk-caster-clear]')?.addEventListener('click', ev => { ev.preventDefault(); clearStored(item); });
  box?.querySelector('[data-t20tk-caster-store]')?.addEventListener('click', ev => {
    ev.preventDefault();
    const spell = item.actor?.items?.get(box.querySelector('[data-t20tk-caster-spell]')?.value);
    if (spell) storeSpell(item, spell);
  });
  // Itens encantados antes do Toolkit (ou vindos de fora): acerta os efeitos ao abrir a aba.
  if (editable && !item.t20tkSyncing && !enchantEffectsInSync(item)) {
    item.t20tkSyncing = true;
    syncEnchantEffects(item).catch(e => console.error('[T20 Toolkit] Encantos:', e)).finally(() => { item.t20tkSyncing = false; });
  }
}

/* ---------- limite de itens mágicos (regra opcional) ---------- */

/** Limite de itens mágicos entre armaduras, escudos e acessórios (Tormenta20 1ª edição, p. 319). */
export const MAGIC_LIMIT = 3;

/** Item permanente com encanto, ou mágico específico. */
export const isMagicItem = i => ['arma', 'equipamento'].includes(i.type) && (!!i.flags?.[MODULE_ID]?.forged?.artista || !!currentUpgrades(i).enchants.length || isSpecificMagic(i));

/** Itens mágicos equipados que contam no limite (armas, poções e pergaminhos não contam). */
export const magicWorn = actor => [...(actor?.items ?? [])]
  .filter(i => i.type === 'equipamento' && equipped(i) && (currentUpgrades(i).enchants.length || isSpecificMagic(i)));

/** Equipou um item mágico além do limite: avisa quem equipou. */
function warnMagicLimit(item, changes, userId) {
  if (userId !== game.user?.id || !getTableRules().magicLimit || item.actor?.type !== 'character') return;
  if (!('equipado' in (changes?.system ?? {})) && !('equipado2' in (changes?.system ?? {}))) return;
  const worn = magicWorn(item.actor);
  if (worn.length <= MAGIC_LIMIT || !worn.some(i => i.id === item.id)) return;
  ui.notifications.warn(`${item.actor.name}: ${worn.length} itens mágicos em uso (${worn.map(i => i.name).join(', ')}). O limite é ${MAGIC_LIMIT}: ${item.name} não tem efeito até outro ser removido.`);
}

/* ---------- Polida ---------- */

const logPolished = error => console.error('[T20 Toolkit] Polida:', error);
const isPolished = effect => effect?.flags?.tormenta20?.upgrade === 'polished';
const combatActors = combat => [...new Set([...(combat?.combatants ?? [])].map(c => c.actor).filter(Boolean))];
/** O personagem está na primeira rodada de um combate? */
const polishedActive = actor => !!actor && [...(game.combats ?? [])].some(c => c.started && Number(c.round) === 1 && combatActors(c).includes(actor));

/**
 * Polida dá +5 na Defesa só na primeira rodada (JdA p. 166), mas o efeito do sistema 1.5.015 fica sempre ligado.
 * Liga o efeito na rodada 1 e desliga nas outras e fora de combate. Devolve quantos itens mudaram.
 */
export async function syncPolished(actors = [], round = 0) {
  if (!getTableRules().polishedRound) return 0;
  const disabled = Number(round) !== 1;
  let changed = 0;
  for (const actor of actors) for (const item of actor.items ?? []) {
    const updates = [...(item.effects ?? [])].filter(e => isPolished(e) && !!e.disabled !== disabled).map(e => ({ _id: e.id, disabled }));
    if (!updates.length) continue;
    await item.updateEmbeddedDocuments('ActiveEffect', updates);
    changed++;
  }
  return changed;
}

let installed = false;
export function installMelhorias() {
  if (installed) return;
  installed = true;
  Hooks.on('updateItem', (item, changes, _options, userId) => warnMagicLimit(item, changes, userId));
  Hooks.on('preCreateActiveEffect', effect => { if (getTableRules().polishedRound && isPolished(effect) && !polishedActive(effect.parent?.actor)) effect.updateSource({ disabled: true }); });
  Hooks.on(hookName('roundStart'), p => { if (p?.writer) syncPolished(combatActors(p.combat), p.round).catch(logPolished); });
  Hooks.on(hookName('sceneEnd'), p => {
    if (!p?.writer) return;
    const tokens = [...(canvas?.scene?.tokens ?? [])].map(t => t.actor);
    endImprovised(new Set([...(game.actors ?? []), ...tokens].filter(Boolean))).catch(e => console.error('[T20 Toolkit] Improviso:', e));
  });
  Hooks.on(hookName('combatEnd'), p => { if (p?.writer) syncPolished(combatActors(p.combat), 0).catch(logPolished); });
  Hooks.once('ready', () => {
    if (isActiveGM()) syncPolished([...(game.actors ?? [])].filter(a => a.hasPlayerOwner && !polishedActive(a)), 0).catch(logPolished);
  });
  Hooks.on('preUpdateItem', onPreUpdateItem);
  Hooks.on('renderItemSheet', onRenderItemSheet);
  Hooks.on('updateItem', onUpdateItem);
  Hooks.on('createItem', onCreateItem);
  installEncantosChat();
  installAtivacoes();
  installAcessorios();
}
