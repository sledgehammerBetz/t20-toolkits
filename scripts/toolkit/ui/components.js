/**
 * Componentes de HTML comuns às ferramentas (padrões do Criador de Engenhocas):
 * cartão com imagem, pílulas, métricas e seções que abrem e fecham.
 * Recebem textos já escapados (`html`) ou crus (`text`), conforme o nome do campo.
 */
import { escapeHtml } from '../core/t20.js';

/** Texto de um HTML pronto, para a dica da linha que pode sair cortada. As entidades já vêm escapadas. */
const plainText = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replaceAll('"', '&quot;').trim();

/** Cartão de lista. `meta`/`sub`/`source` são texto cru; `metaHtml` aceita HTML pronto; `side` é HTML. */
export function cardHTML({ img = '', name = '', nameHtml = '', meta = '', metaHtml = '', sub = '', source = '', side = '', status = 'allowed', selected = false, action = '', uuid = '', metaExtra = '' }) {
  const tag = action ? 'button' : 'span';
  const attrs = action ? ` type="button" data-action="${action}" data-uuid="${escapeHtml(uuid)}" aria-pressed="${selected}"` : '';
  return `<li class="t20tk-bz-row t20tk-card ${selected ? 'is-selected' : ''}" data-status="${status}">
    <${tag} class="t20tk-bz-main"${attrs}>
      ${img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : '<span class="t20tk-card-noimg" aria-hidden="true"><i class="fa-solid fa-star" inert></i></span>'}
      <span class="t20tk-card-copy">
        <span class="t20tk-bz-name">${nameHtml || escapeHtml(name)}</span>
        ${metaHtml || meta ? `<span class="t20tk-card-meta" title="${metaHtml ? plainText(metaHtml) : escapeHtml(meta)}">${metaHtml || escapeHtml(meta)}</span>` : ''}
        ${sub ? `<span class="t20tk-card-sub" title="${escapeHtml(sub)}">${escapeHtml(sub)}</span>` : ''}
        ${source ? `<span class="t20tk-card-source">${escapeHtml(source)}</span>` : ''}${metaExtra}
      </span>
    </${tag}>
    <span class="t20tk-card-side">${side}</span>
  </li>`;
}

/** Título de seção em cartão (Figma, fase 2): ícone, texto e contador opcional. `text` é cru. */
export const sectionHead = (icon, text, count = null) =>
  `<h3 class="t20tk-mx-head"><i class="t20tk-ico" data-ico="${icon}" aria-hidden="true"></i>${escapeHtml(text)}${count !== null && count !== '' ? ` <span class="t20tk-count">${escapeHtml(String(count))}</span>` : ''}</h3>`;

/**
 * Número com a palavra no singular ou no plural, sem "(s)" (Etapa 6, B6). `one` e `many` são o resto da frase
 * ("magia nova" / "magias novas"), que concorda junto; `none` é a frase inteira para zero ("Nenhuma magia nova").
 * Sem `none`, zero usa o plural ("0 magias novas"). Devolve texto cru: escape na hora de pôr em HTML.
 */
export const plural = (n, one, many, none = null) => {
  const k = Number(n) || 0;
  if (k === 0 && none !== null) return none;
  return `${k} ${k === 1 ? one : many}`;
};

export const pill = text => `<span class="t20tk-pill">${escapeHtml(text)}</span>`;
export const metric = (label, value) => `<div class="t20tk-metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>`;
export const disclosure = (title, body, { open = false, count = null } = {}) =>
  `<details class="t20tk-disclosure" ${open ? 'open' : ''}><summary>${escapeHtml(title)}${count !== null ? ` <span class="t20tk-count">${count}</span>` : ''}</summary><div class="t20tk-disclosure-body">${body}</div></details>`;
