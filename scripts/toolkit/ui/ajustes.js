/**
 * Ajustes do mestre com a mesma cara em todas as janelas (Loja, Grupo, Domínios, Batalha): grupos com título, uma linha por
 * ajuste com o nome, o que ele faz em português comum e o controle à direita. Visual no fim de styles/toolkit-cenas.css.
 * `control` já vem em HTML; o resto entra cru e sai escapado.
 */
import { escapeHtml } from '../core/t20.js';
import { ico } from './frame.js';

/** Uma linha. `off`: apagada porque depende de outro ajuste; `wide`: o controle ocupa a linha de baixo inteira. */
export const settingRow = ({ icon = 'gear', label, help = '', control = '', off = false, wide = false }) => `<div class="t20tk-aj-row${off ? ' is-off' : ''}${wide ? ' is-wide' : ''}">
    <span class="t20tk-aj-ico">${ico(icon)}</span>
    <span class="t20tk-aj-text"><b>${escapeHtml(label)}</b>${help ? `<small>${escapeHtml(help)}</small>` : ''}</span>
    <span class="t20tk-aj-ctl">${control}</span>
  </div>`;

/** Grupo de ajustes em cartão. */
export const settingGroup = ({ icon = '', title, hint = '', rows = [], extra = '' }) => `<section class="t20tk-aj-group">
    <header>${icon ? ico(icon) : ''}<b>${escapeHtml(title)}</b>${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</header>
    ${rows.filter(Boolean).join('')}${extra}
  </section>`;

/** Chave de ligar e desligar. O nome para leitores de tela vem de `label`. */
export const switchBox = ({ name, on = false, label, disabled = false }) =>
  `<label class="t20tk-aj-switch"><input type="checkbox" role="switch" name="${escapeHtml(name)}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-label="${escapeHtml(label)}"><i aria-hidden="true"></i></label>`;

/** Campo de número com a unidade ao lado. */
export const unitField = ({ name, value, unit = '', min = null, max = null, step = 1, label }) =>
  `<label class="t20tk-aj-unit"><input type="number" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}" ${min === null ? '' : `min="${min}"`} ${max === null ? '' : `max="${max}"`} step="${step}" aria-label="${escapeHtml(label)}">${unit ? `<span>${escapeHtml(unit)}</span>` : ''}</label>`;

export const textBox = ({ name, value = '', placeholder = '', label }) =>
  `<input type="text" name="${escapeHtml(name)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(label)}">`;

/** `options`: [[valor, rótulo]]. */
export const selectBox = ({ name, value = '', options, label, disabled = false }) =>
  `<select name="${escapeHtml(name)}" aria-label="${escapeHtml(label)}" ${disabled ? 'disabled' : ''}>${options.map(([v, l]) => `<option value="${escapeHtml(String(v))}" ${String(v) === String(value) ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>`;
