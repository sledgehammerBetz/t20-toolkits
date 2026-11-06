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
 * - Flamejante, Elétrica, Drenante, Sanguinária, Dançarina e Conjuradora: cartão com botões depois do ataque
 *   (encantos-chat.js); a magia da Conjuradora é guardada pela aba de melhorias.
 */
import { MODULE_ID } from '../../constants.js';
import { installEncantosChat, storedSpell, storeSpell, clearStored } from './encantos-chat.js';
import { escapeHtml } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { forgeCategory, currentUpgrades, forgeProblems, CATEGORIES, MATERIALS } from '../fabricacao/forja-rules.js';
import { baseItemPrice, enchantLabel, upgradeLabel, isSpecificMagic } from '../fabricacao/forja-actions.js';
import {
  touchesUpgrades, mergedUpgrades, stateOf, repriceUpgrades, priceBreakdown, extrasPrice, BOOK, enchantChanges, automatedEnchants, changesKey,
  materialChanges, automatedMaterial
} from './melhorias-rules.js';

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

/** Mudanças que o item deveria ter agora: { uso, ficha }. */
export function wantedEnchantChanges(item) {
  const cat = forgeCategory(item);
  if (!cat || !item.system?.enableAutoUpgrades) return { uso: [], ficha: [] };
  const st = currentUpgrades(item);
  const e = enchantChanges(cat, st.enchants, { crit: item.system?.criticoM });
  const m = materialChanges(cat, st.material);
  return { uso: [...e.use, ...m.use], ficha: [...e.actor, ...m.actor] };
}

/** Efeitos do Toolkit no próprio item (qualquer origem: o item pode ter vindo de outra ficha) ou no personagem (origem = o item). */
const ownFx = (doc, item, kind) => (doc?.effects?.filter(e => e.flags?.[MODULE_ID]?.[FX_FLAG] === kind && (doc === item || e.origin === item.uuid)) ?? []);

/** Os efeitos do Toolkit batem com os encantos? */
export function enchantEffectsInSync(item) {
  const want = wantedEnchantChanges(item);
  return Object.entries(want).every(([kind, changes]) => {
    const have = ownFx(item, item, kind);
    if (!changes.length) return !have.length && !ownFx(item.actor, item, kind).length;
    return have.length === 1 && have[0].flags[MODULE_ID].sig === changesKey(changes);
  });
}

function effectData(item, kind, changes, names) {
  const use = kind === 'uso';
  return {
    name: `${KIND_LABEL[kind]}: ${names}`, img: item.img, origin: item.uuid, changes, disabled: false, transfer: !use,
    description: use ? 'Bônus fixos dos encantos e do material da arma (T20 Toolkit).' : 'Bônus fixos dos encantos e do material do item (T20 Toolkit).',
    flags: { tormenta20: { onuse: use, self: use, durationScene: false }, [MODULE_ID]: { [FX_FLAG]: kind, sig: changesKey(changes) } }
  };
}

/** Nomes dos encantos e do material com efeito automático. */
function automatedNames(item, cat) {
  const st = currentUpgrades(item);
  return [...automatedEnchants(cat, st.enchants).map(k => enchantLabel(cat, k)), ...(automatedMaterial(cat, st.material) ? [MATERIALS[st.material]?.label ?? st.material] : [])];
}

/** Refaz os efeitos dos encantos do item (no item e, se transfere, no personagem). Devolve quantos criou. */
export async function syncEnchantEffects(item) {
  if (!item?.isOwner || !forgeCategory(item)) return 0;
  const want = wantedEnchantChanges(item);
  const cat = forgeCategory(item);
  const names = automatedNames(item, cat).join(', ');
  let made = 0;
  for (const [kind, changes] of Object.entries(want)) {
    const have = ownFx(item, item, kind);
    if (changes.length && have.length === 1 && have[0].flags[MODULE_ID].sig === changesKey(changes)) continue;
    const onActor = ownFx(item.actor, item, kind);
    if (onActor.length) await item.actor.deleteEmbeddedDocuments('ActiveEffect', onActor.map(e => e.id), { render: false });
    if (have.length) await item.deleteEmbeddedDocuments('ActiveEffect', have.map(e => e.id), { render: false });
    if (!changes.length) continue;
    const data = effectData(item, kind, changes, names);
    if (data.transfer && item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', [data], { render: false });
    await item.createEmbeddedDocuments('ActiveEffect', [data]);
    made++;
  }
  return made;
}

const ENCHANT_PATHS = ['system.upgrades', 'system.enableAutoUpgrades', 'system.criticoM'];
function onUpdateItem(item, changes, options, userId) {
  if (userId !== game.user?.id || !forgeCategory(item)) return;
  const keys = Object.keys(flat(changes));
  if (!keys.some(k => ENCHANT_PATHS.some(p => k === p || k.startsWith(`${p}.`)))) return;
  syncEnchantEffects(item).catch(e => console.error('[T20 Toolkit] Encantos:', e));
}
function onCreateItem(item, options, userId) {
  const st = currentUpgrades(item);
  if (userId !== game.user?.id || !item.actor || !forgeCategory(item) || (!st.enchants.length && !st.material)) return;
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
  const problems = forgeProblems(cat, state, { specific: isSpecificMagic(item), label: k => enchantLabel(cat, k) });
  const price = Number(item.system?.preco) || 0;
  const automated = automatedNames(item, cat);
  return { cat, state, base, ...b, price, differs: price !== b.total, problems, auto: !!item.system?.enableAutoUpgrades, rule: getTableRules().upgradePrice, automated };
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
    ${d.problems.map(p => `<p class="t20tk-mel-warn"><i class="fa-solid fa-triangle-exclamation" inert></i> ${escapeHtml(p)}</p>`).join('')}
    ${d.differs ? `<p class="t20tk-mel-note">Preço na ficha: ${tib(d.price)}.${editable ? ` <button type="button" data-t20tk-price>Usar ${tib(d.total)}</button>` : ''}</p>` : ''}
    ${casterHTML(item, d, editable)}
    <p class="t20tk-mel-note">${d.rule ? 'O preço acompanha as trocas desta aba' : 'Preço automático desligado em Regras da mesa'} (${BOOK}).${d.auto ? '' : ' Automação de melhorias desligada: as escolhas ficam gravadas, mas sem efeitos.'} ${CATEGORIES[d.cat]?.label ?? ''}.</p>
  </fieldset>`;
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

let installed = false;
export function installMelhorias() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateItem', onPreUpdateItem);
  Hooks.on('renderItemSheet', onRenderItemSheet);
  Hooks.on('updateItem', onUpdateItem);
  Hooks.on('createItem', onCreateItem);
  installEncantosChat();
}
