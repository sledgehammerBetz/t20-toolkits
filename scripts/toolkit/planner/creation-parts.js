/**
 * Assistente de criação: peças comuns às etapas (gravar no rascunho, estado da tela, cartas, filtros e chips).
 * As etapas ficam em creation-steps.js; a moldura e as ações, em creation-wizard.js.
 */
import { draftUpdate } from './plan-draft.js';
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, plainText } from '../core/t20.js';
import { searchWords, matchesWords, sortByRelevance } from '../core/search.js';
import { bookOf, bookList, bookOptions } from '../core/books.js';

export const FLAG = `flags.${MODULE_ID}.plan.creation`;
export const set = (app, patch) => draftUpdate(app, Object.fromEntries(Object.entries(patch).map(([k, v]) => [`${FLAG}.${k}`, v])));
/** Chave que apaga um objeto inteiro do rascunho ("a.b" → "a.-=b", com valor null): gravar {} só fundiria com o que já está lá. */
export const drop = path => path.replace(/([^.]+)$/, '-=$1');
export const strip = html => plainText(html);

export function wizardState(app) {
  return (app.wizard ??= { step: 'class', q: {}, src: {}, view: {}, slot: 0, spells: null, f: {} });
}

/* ---------- componentes ---------- */

export const card = ({ img, name, sub = '', tags = [], selected = false, value, kind, disabled = false, reason = '' }) => `
  <li class="t20tk-wz-card ${selected ? 'is-selected' : ''} ${disabled ? 'is-off' : ''}">
    ${img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : '<span class="t20tk-wz-noimg" aria-hidden="true"><i class="fa-solid fa-star" inert></i></span>'}
    <span class="t20tk-wz-copy"><b>${escapeHtml(name)}</b>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}
      ${tags.length ? `<span class="t20tk-wz-tags">${tags.map(t => `<i data-tone="${t.tone ?? ''}">${escapeHtml(t.text)}</i>`).join('')}</span>` : ''}</span>
    <button type="button" class="t20tk-ui-button ${selected ? 't20tk-ui-button--primary' : ''}" data-action="wzSelect" data-kind="${kind}" data-value="${escapeHtml(value)}" ${disabled ? `disabled title="${escapeHtml(reason)}"` : ''}>${selected ? 'Selecionado' : 'Selecionar'}</button>
  </li>`;

export const selectedBar = (kind, item, extra = '', label = 'Selecionado') => item
  ? `<div class="t20tk-wz-selected">${item.img ? `<img src="${escapeHtml(item.img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}<span><small>${escapeHtml(label)}</small><b>${escapeHtml(item.name)}</b>${extra}</span><button type="button" class="t20tk-wz-x" data-action="wzClear" data-kind="${kind}" aria-label="Limpar">✕</button></div>`
  : `<div class="t20tk-wz-selected is-empty"><span><small>${escapeHtml(label)}</small><b>Nada ainda</b></span></div>`;

export function filterBox(app, kind, sources, placeholder = 'Nome…') {
  const w = wizardState(app);
  return `<label class="t20tk-wz-field"><span>Buscar</span><input type="search" name="wzq-${kind}" data-wzq="${kind}" value="${escapeHtml(w.q[kind] ?? '')}" placeholder="${placeholder}"></label>
    ${sources.length > 1 ? `<div class="t20tk-wz-field"><span>Fonte</span><div class="t20tk-wz-chips">${['', ...sources].map(s => `<button type="button" class="t20tk-chip ${(w.src[kind] ?? '') === s ? 'is-on' : ''}" data-action="wzSource" data-kind="${kind}" data-value="${escapeHtml(s)}">${escapeHtml(s || 'Todas')}</button>`).join('')}</div></div>` : ''}`;
}

/* filtros extras (estilo Leveler): grupos de chips com "Qualquer / Todos" */
export const fstate = (app, kind) => (wizardState(app).f[kind] ??= {});
export function multiFilter(app, kind, key, label, options, { modes = true } = {}) {
  const st = fstate(app, kind);
  const sel = new Set(st[key] ?? []);
  const mode = st[`${key}Mode`] ?? 'any';
  return `<div class="t20tk-wz-field"><span class="t20tk-wz-fhead">${escapeHtml(label)}${modes ? `<span class="t20tk-wz-seg">${[['any', 'Qualquer'], ['all', 'Todos']].map(([m, l]) => `<button type="button" data-action="wzFilterMode" data-kind="${kind}" data-key="${key}" data-value="${m}" aria-pressed="${mode === m}">${l}</button>`).join('')}</span>` : ''}</span>
    <div class="t20tk-wz-chips">${options.map(o => `<button type="button" class="t20tk-chip ${sel.has(o.value) ? 'is-on' : ''}" data-action="wzFilterToggle" data-kind="${kind}" data-key="${key}" data-value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</button>`).join('')}</div></div>`;
}
export function oneFilter(app, kind, key, label, options) {
  const cur = fstate(app, kind)[key] ?? '';
  return `<div class="t20tk-wz-field"><span>${escapeHtml(label)}</span><div class="t20tk-wz-chips">${[{ value: '', label: 'Todos' }, ...options].map(o => `<button type="button" class="t20tk-chip ${cur === o.value ? 'is-on' : ''}" data-action="wzFilterOne" data-kind="${kind}" data-key="${key}" data-value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</button>`).join('')}</div></div>`;
}
/** Menu "Livro": só aparece quando a lista tem mais de um. */
export function bookFilter(app, kind, list) {
  const cur = fstate(app, kind).book ?? '';
  return cur || bookList(list).length > 1 ? `<label class="t20tk-wz-field"><span>Livro</span><select name="wzbook-${kind}" data-wzbook="${kind}">${bookOptions(list, cur)}</select></label>` : '';
}
export const inBook = (app, kind, record) => !fstate(app, kind).book || bookOf(record) === fstate(app, kind).book;
/** Passa no filtro de chips? `has(v)` diz se o item tem o valor v. */
export function multiOk(app, kind, key, has) {
  const st = fstate(app, kind);
  const sel = st[key] ?? [];
  if (!sel.length) return true;
  return (st[`${key}Mode`] ?? 'any') === 'all' ? sel.every(has) : sel.some(has);
}
const activeCount = (app, kind) => Object.entries(fstate(app, kind)).filter(([k, v]) => !k.endsWith('Mode') && (Array.isArray(v) ? v.length : v)).length;
export const clearBtn = (app, kind) => activeCount(app, kind) || wizardState(app).q[kind] || wizardState(app).src[kind] ? `<button type="button" class="t20tk-bz-link t20tk-wz-clear" data-action="wzFilterClear" data-kind="${kind}">Limpar filtros</button>` : '';

export const matches = (app, kind, name, source) => {
  const w = wizardState(app);
  const words = searchWords(w.q[kind]);
  return (!words.length || matchesWords(words, fold(name))) && (!w.src[kind] || w.src[kind] === source);
};

/** As linhas da etapa com os nomes mais parecidos com a busca primeiro. */
export const ranked = (app, kind, rows, keyOf) => sortByRelevance(rows, wizardState(app).q[kind], keyOf);

export const viewToggle = (app, kind, hasDetail, count) => {
  const v = wizardState(app).view[kind] ?? (hasDetail ? 'detail' : 'list');
  return `<header class="t20tk-wz-listhead"><span>${count}</span>${hasDetail ? `<div class="t20tk-wz-seg"><button type="button" data-action="wzView" data-kind="${kind}" data-value="list" aria-pressed="${v === 'list'}">Lista</button><button type="button" data-action="wzView" data-kind="${kind}" data-value="detail" aria-pressed="${v === 'detail'}">Detalhes</button></div>` : ''}</header>`;
};
export const showDetail = (app, kind, hasDetail) => hasDetail && (wizardState(app).view[kind] ?? 'detail') === 'detail';

export const chips = (action, items, current, extra = '') => `<div class="t20tk-wz-chips">${items.map(i => `<button type="button" class="t20tk-chip ${String(current ?? '') === String(i.value) ? 'is-on' : ''}" data-action="${action}" data-value="${escapeHtml(i.value)}" ${extra}${i.attrs ?? ''} ${i.disabled ? 'disabled' : ''}>${escapeHtml(i.label)}</button>`).join('')}</div>`;

export const split = (left, right) => `<div class="t20tk-wz-split"><aside class="t20tk-wz-filters">${left}</aside><div class="t20tk-wz-results">${right}</div></div>`;
