/**
 * Peças comuns das telas com cena (Domínios, Negócios, Engenhocas, Escriba): título com linha, passos, cartões de
 * escolha, filtros em etiqueta e linhas de "rótulo: valor" do painel. O visual está em styles/toolkit-cenas.css.
 * Os textos entram crus e saem escapados; o que termina em `Html` já vem pronto.
 */
import { escapeHtml } from '../core/t20.js';
import { ico } from './frame.js';

/** Atributos a partir de um objeto: { 'data-action': 'x' }. Valores vazios (null, undefined, false) ficam de fora. */
export const attrs = (o = {}) => Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== false)
  .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`)).join('');

/** Título de seção da área principal: ícone, texto, linha e uma nota curta à direita. */
export const sceneHead = (icon, text, note = '') =>
  `<h3 class="t20tk-cn-head">${icon ? ico(icon) : ''}<span>${escapeHtml(text)}</span><i class="t20tk-cn-line" aria-hidden="true"></i>${note ? `<small>${escapeHtml(note)}</small>` : ''}</h3>`;

/** Título do painel lateral. */
export const sideHead = (icon, text) => `<h4 class="t20tk-gr-sidehead">${ico(icon)}${escapeHtml(text)}</h4>`;

/** Linhas do painel: [{ ico, label, value, tone }]. Tons: gold, pos, warn, neg. Linhas sem valor somem. */
export const kvList = rows => `<ul class="t20tk-gr-kv t20tk-cn-kv">${rows.filter(r => r && r.value !== undefined && r.value !== null && r.value !== '')
  .map(r => `<li>${r.ico ? ico(r.ico) : ''}<span>${escapeHtml(r.label)}</span><b${r.tone ? ` data-tone="${r.tone}"` : ''}>${escapeHtml(String(r.value))}</b></li>`).join('')}</ul>`;

/** Passos: [{ label, ico, state: 'done' | 'now' | '' }]. */
export const stepper = (steps, label) => `<div class="t20tk-gr-stages t20tk-cn-stages" role="list" aria-label="${escapeHtml(label)}">${steps.map((s, i) =>
  `${i ? `<span class="t20tk-gr-stage-line${steps[i - 1].state === 'done' ? '' : ' is-off'}" aria-hidden="true"></span>` : ''}<span class="t20tk-gr-stage${s.state ? ` is-${s.state}` : ''}" role="listitem"${s.state === 'now' ? ' aria-current="step"' : ''}><i>${ico(s.state === 'done' ? 'check' : s.ico)}</i>${escapeHtml(s.label)}</span>`).join('')}</div>`;

/** Filtros em etiqueta: [[valor, rótulo]]. */
export const chipFilter = (action, options, current, label) => `<div class="t20tk-cn-chips" role="group" aria-label="${escapeHtml(label)}">${options.map(([v, l]) =>
  `<button type="button" class="t20tk-cn-chip" data-action="${action}" data-value="${escapeHtml(v)}" aria-pressed="${v === current}">${escapeHtml(l)}</button>`).join('')}</div>`;

/**
 * Cartão de escolha: ícone, nome, valor à direita, uma linha de texto e um aviso.
 * `img`: imagem da Biblioteca no lugar do ícone; `data`: atributos do botão; `locked` troca o ícone por um cadeado e apaga o nome, mas o cartão continua clicável.
 */
export const pickCard = ({ icon = 'star', img = '', name, value = '', valueTone = 'gold', text = '', side = '', warn = '', selected = false, locked = false, disabled = false, data = {}, title = '' }) =>
  `<button type="button" class="t20tk-cn-card${locked ? ' is-locked' : ''}"${attrs({ ...data, title: title || null, 'aria-pressed': String(!!selected), disabled })}>
    <span class="t20tk-cn-card-top">${locked ? ico('lock') : img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : ico(icon)}<b>${escapeHtml(name)}</b>${value !== '' ? `<em data-tone="${locked ? '' : valueTone}">${escapeHtml(value)}</em>` : ''}</span>
    ${text || side ? `<span class="t20tk-cn-card-text"><span>${escapeHtml(text)}</span>${side ? `<strong>${escapeHtml(side)}</strong>` : ''}</span>` : ''}
    ${warn ? `<span class="t20tk-cn-card-warn">${escapeHtml(warn)}</span>` : ''}
  </button>`;

export const cardGrid = (cards, cols = 3) => `<div class="t20tk-cn-grid" data-cols="${cols}">${cards.join('')}</div>`;

/** Botão grande do pé do painel. */
export const primary = ({ icon = 'check', text, disabled = false, data = {} }) =>
  `<button type="button" class="t20tk-ui-button t20tk-gr-split-all t20tk-cn-primary"${attrs({ ...data, disabled })}>${ico(icon)}${escapeHtml(text)}</button>`;

/** Botão comum do painel. `tone: 'danger'` para apagar e tirar. */
export const button = ({ icon = '', text, tone = '', disabled = false, data = {}, title = '' }) =>
  `<button type="button" class="t20tk-ui-button${tone ? ` t20tk-cn-${tone}` : ''}"${attrs({ ...data, title: title || null, disabled })}>${icon ? ico(icon) : ''}${escapeHtml(text)}</button>`;

/** Barra de `total` partes com `on` acesas. */
export const segments = (total, on, { tone = 'accent', label = '' } = {}) =>
  `<span class="t20tk-cn-segs" data-tone="${tone}" role="img" aria-label="${escapeHtml(label)}">${Array.from({ length: Math.max(0, total) }, (_, i) => `<i${i < on ? ' class="is-on"' : ''}></i>`).join('')}</span>`;

export const note = (text, tone = '') => `<p class="t20tk-bz-note t20tk-cn-note"${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(text)}</p>`;
