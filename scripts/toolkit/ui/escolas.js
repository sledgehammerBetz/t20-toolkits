/**
 * Magias nas telas com cena (Buscador, Engenhocas, Escriba): a cor e o ícone de cada escola, a linha da lista e a carta
 * grande. A cor sai de data-school (styles/toolkit-cenas.css) e é a mesma em todos os temas, com texto branco por cima.
 * Textos entram crus e saem escapados; o que termina em `Html` já vem pronto.
 */
import { SPELL_SCHOOLS, SPELL_TYPES, escapeHtml } from '../core/t20.js';
import { ico } from './frame.js';
import { attrs } from './cenas.js';

const SCHOOL_ICON = Object.freeze({ abj: 'shield', adv: 'eye', con: 'refresh', enc: 'heart', evo: 'flame', ilu: 'moon', nec: 'skull', tra: 'zap' });

export const schoolIcon = school => SCHOOL_ICON[school] ?? 'wand';

/** Arte da magia, ou '' quando ela só tem uma imagem genérica do Foundry (aí a tela mostra o ícone da escola). */
const spellArt = img => (img && !/mystery|item-bag|icons\/svg\//.test(img) ? `<img src="${escapeHtml(img)}" alt="" loading="lazy" draggable="false">` : '');

/** O que vai no ladrilho da magia: a arte dela ou, sem arte própria, `icon` (de fábrica, o ícone da escola). */
export const spellFace = ({ img = '', school = '', icon = '' }) => spellArt(img) || ico(icon || schoolIcon(school));

/** Rótulo traduzido de uma lista do CONFIG.T20 (ex.: timePeriods.inst → "Instantânea"). */
export function t20Label(map, key) {
  if (!key) return '';
  const raw = globalThis.CONFIG?.T20?.[map]?.[key];
  const text = typeof raw === 'string' ? raw : raw?.label;
  return text ? game.i18n.localize(text) : key;
}

/** "Evocação, divina" */
export const schoolLine = (school, type) => [SPELL_SCHOOLS[school] ?? school, (SPELL_TYPES[type] ?? type ?? '').toLowerCase()].filter(Boolean).join(', ');

const TYPE_ICON = Object.freeze({ arc: 'wand', div: 'sun', uni: 'star' });
/** Ícone de arcana, divina ou universal, com o nome na dica. Vazio para outro tipo. */
export const typeIcon = type => (TYPE_ICON[type] ? `<span class="t20tk-cn-type" role="img"${attrs({ title: SPELL_TYPES[type], 'aria-label': SPELL_TYPES[type] })}>${ico(TYPE_ICON[type])}</span>` : '');

/** Título de um grupo da lista. Tons: pos, warn, '' (neutro). */
export const spellGroup = ({ icon, text, note = '', tone = '' }) =>
  `<li class="t20tk-cn-group"${tone ? ` data-tone="${tone}"` : ''}>${ico(icon)}<b>${escapeHtml(text)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ''}</li>`;

/** Aviso no lugar do botão: { icon, text, tone, title }. */
export const spellWhy = ({ icon, text, tone = '', title = '' }) =>
  `<span class="t20tk-cn-why"${tone ? ` data-tone="${tone}"` : ''}${attrs({ title: title || null })}>${escapeHtml(text)}${ico(icon)}</span>`;

/**
 * Linha da lista: faixa na cor da escola, a arte da magia (`img`) ou, sem ela, o ícone da escola, nome, uma linha de
 * texto, células curtas e a ação.
 * `cells`: [{ text, tone, html }]; `picked`: rótulo que entra no lugar da ação quando a linha está escolhida.
 */
export const spellRow = ({ school, icon = '', img = '', name, sub = '', cells = [], actHtml = '', picked = '', status = '', selected = false, data = {}, extraHtml = '', title = '' }) =>
  `<li class="t20tk-cn-spell${selected ? ' is-selected' : ''}" role="button" tabindex="0"${attrs({ ...data, 'data-school': school, 'data-status': status, 'aria-pressed': String(!!selected) })}>
    <span class="t20tk-cn-tile">${spellFace({ img, school, icon })}</span>
    <span class="t20tk-cn-spell-text"><b>${escapeHtml(name)}</b><small${attrs({ title: title || null })}>${escapeHtml(sub)}</small>${extraHtml}</span>
    <span class="t20tk-cn-cells">${cells.map(c => `<span${attrs({ 'data-tone': c.tone })}>${c.html ?? ''}${escapeHtml(c.text)}</span>`).join('')}</span>
    <span class="t20tk-cn-spell-act">${actHtml}${picked ? `<span class="t20tk-cn-picked">${ico('check')}${escapeHtml(picked)}</span>` : ''}</span>
  </li>`;

/**
 * Carta da magia no painel. `facts`: [{ ico, label, value, tone }]; `enhancements`: [{ cost, text }].
 * Sem `circle`, o topo mostra o ícone da escola no lugar do selo do círculo. Com `img`, a arte da magia abre o topo
 * e o selo do círculo vai para a direita, no lugar da marca d'água da escola.
 */
export const spellCard = ({ school, circle = 0, img = '', eyebrow = '', name, line = '', facts = [], descriptionHtml = '', enhancements = [] }) => {
  const art = spellArt(img);
  const seal = circle ? `<span class="t20tk-cn-ring"><b>${circle}º</b><small>círculo</small></span>` : `<span class="t20tk-cn-mark">${ico(schoolIcon(school))}</span>`;
  return `<article class="t20tk-cn-spellcard" data-school="${escapeHtml(school ?? '')}">
    <header>${art ? `<span class="t20tk-cn-art">${art}</span>` : seal}
      <span class="t20tk-cn-cardname">${eyebrow ? `<small>${escapeHtml(eyebrow)}</small>` : ''}<strong>${escapeHtml(name)}</strong>${line ? `<span>${escapeHtml(line)}</span>` : ''}</span>
      ${art ? seal : circle ? `<span class="t20tk-cn-water" aria-hidden="true">${ico(schoolIcon(school))}</span>` : ''}</header>
    <div class="t20tk-cn-cardbody">
      <dl class="t20tk-cn-facts">${facts.filter(f => f?.value).map(f => `<div>${ico(f.ico)}<dt>${escapeHtml(f.label)}</dt><dd${attrs({ 'data-tone': f.tone })}>${escapeHtml(String(f.value))}</dd></div>`).join('')}</dl>
      ${descriptionHtml ? `<div class="t20tk-bz-description">${descriptionHtml}</div>` : ''}
      ${enhancements.length ? `<h5>Com mais PM</h5><ul class="t20tk-cn-enh">${enhancements.map(e => `<li><b>${e.cost ? `+${escapeHtml(String(e.cost))} PM` : 'Especial'}</b><span>${escapeHtml(e.text)}</span></li>`).join('')}</ul>` : ''}
    </div>
  </article>`;
};

/** Caixa de situação do painel (pode aprender, falta algo). Tons: pos, warn, neg, ''. */
export const statusBox = ({ icon, title, lines = [], tone = '' }) =>
  `<div class="t20tk-cn-status"${tone ? ` data-tone="${tone}"` : ''}>${ico(icon)}<div><b>${escapeHtml(title)}</b>${lines.map(l => `<p>${escapeHtml(l)}</p>`).join('')}</div></div>`;
