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
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { forgeCategory, currentUpgrades, forgeProblems, CATEGORIES } from '../fabricacao/forja-rules.js';
import { baseItemPrice, enchantLabel, upgradeLabel, isSpecificMagic } from '../fabricacao/forja-actions.js';
import { touchesUpgrades, mergedUpgrades, stateOf, repriceUpgrades, priceBreakdown, extrasPrice, BOOK } from './melhorias-rules.js';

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
  return { cat, state, base, ...b, price, differs: price !== b.total, problems, auto: !!item.system?.enableAutoUpgrades, rule: getTableRules().upgradePrice };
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
    ${d.problems.map(p => `<p class="t20tk-mel-warn"><i class="fa-solid fa-triangle-exclamation" inert></i> ${escapeHtml(p)}</p>`).join('')}
    ${d.differs ? `<p class="t20tk-mel-note">Preço na ficha: ${tib(d.price)}.${editable ? ` <button type="button" data-t20tk-price>Usar ${tib(d.total)}</button>` : ''}</p>` : ''}
    <p class="t20tk-mel-note">${d.rule ? 'O preço acompanha as trocas desta aba' : 'Preço automático desligado em Regras da mesa'} (${BOOK}).${d.auto ? '' : ' Automação de melhorias desligada: as escolhas ficam gravadas, mas sem efeitos.'} ${CATEGORIES[d.cat]?.label ?? ''}.</p>
  </fieldset>`;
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
}

let installed = false;
export function installMelhorias() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateItem', onPreUpdateItem);
  Hooks.on('renderItemSheet', onRenderItemSheet);
}
