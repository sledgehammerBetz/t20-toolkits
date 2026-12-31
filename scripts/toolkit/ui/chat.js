/**
 * Cartões de chat do T20 Toolkit: cabeçalho com ícone da ferramenta, título, linhas de dados,
 * lista de itens (com imagem) e observação. Estilo em styles/toolkit-chat.css.
 */
import { escapeHtml } from '../core/t20.js';

const ICONS = { batalha: 'fa-khanda', planner: 'fa-route', buscador: 'fa-magnifying-glass', grimorio: 'fa-book', escriba: 'fa-feather', usurpador: 'fa-hand-sparkles', engenhocas: 'fa-gears', fabricacao: 'fa-mortar-pestle', golpe: 'fa-hand-fist', loja: 'fa-store', grupo: 'fa-people-group', poderes: 'fa-bolt', mesa: 'fa-dice-d20', bases: 'fa-chess-rook', negocios: 'fa-shop', dominios: 'fa-chess-king', encontros: 'fa-dragon', mestre: 'fa-crown', missas: 'fa-hands-praying', amigo: 'fa-paw', viagem: 'fa-map', diario: 'fa-pencil', parceiros: 'fa-handshake', hub: 'fa-house' };
const icon = tool => `<i class="fa-solid ${ICONS[tool] ?? 'fa-wand-sparkles'}" inert></i>`;
const LABELS = { batalha: 'Batalha em massa', planner: 'Planejador', buscador: 'Buscador de Magias', grimorio: 'Grimório', escriba: 'Escriba Arcano', usurpador: 'Usurpador', engenhocas: 'Engenhocas', fabricacao: 'Fabricação', golpe: 'Golpe Pessoal', loja: 'Loja', grupo: 'Grupo', poderes: 'Automações de poderes', mesa: 'Mesa', bases: 'Bases', negocios: 'Negócios', dominios: 'Domínios', encontros: 'Encontros', mestre: 'Painel do Mestre', missas: 'Missas', amigo: 'Melhor Amigo', viagem: 'Viagem e perigos', diario: 'Diário da campanha', parceiros: 'Parceiros', hub: 'T20 Toolkit' };

/** Linha de nome e valor. Com nome ou texto comprido, o texto vai para a linha de baixo. `html`: valor já escapado. */
export function chatRow(label, value, { html = false } = {}) {
  const k = String(label), v = String(value), size = (html ? v.replace(/<[^>]*>/g, '') : v).length;
  const long = k.length + size > 36 && (k.length > 20 || size > 60);
  return `<div${long ? ' class="is-long"' : ''}><dt>${escapeHtml(k)}</dt><dd>${html ? v : escapeHtml(v)}</dd></div>`;
}

/**
 * @param {object} o
 * @param {string} o.tool       id da ferramenta (ícone e rótulo)
 * @param {string} o.title      título (texto)
 * @param {string} [o.subtitle]
 * @param {'info'|'success'|'warning'|'error'} [o.tone]
 * @param {Array<[string,string]>} [o.rows]   rótulo → valor (texto)
 * @param {Array<{name:string,img?:string,note?:string}>} [o.items]
 * @param {string} [o.itemsTitle]
 * @param {string} [o.note]     observação (texto)
 * @param {string} [o.html]     HTML extra já seguro
 */
export function chatCard({ tool = 'hub', title = '', subtitle = '', tone = 'info', rows = [], items = [], itemsTitle = '', note = '', html = '' }) {
  const rowsHtml = rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => chatRow(k, v)).join('');
  const itemsHtml = items.length ? `${itemsTitle ? `<p class="t20tk-chat-sub">${escapeHtml(itemsTitle)}</p>` : ''}<ul class="t20tk-chat-items">${items.map(i => `<li>${i.img ? `<img src="${escapeHtml(i.img)}" alt="">` : '<span class="t20tk-chat-dot"><i class="fa-solid fa-wand-sparkles" inert></i></span>'}<span><b>${escapeHtml(i.name)}</b>${i.note ? `<small>${escapeHtml(i.note)}</small>` : ''}</span></li>`).join('')}</ul>` : '';
  return `<div class="t20tk-chat" data-tone="${tone}">
    <header><span class="t20tk-chat-icon">${icon(tool)}</span><span><small>${escapeHtml(LABELS[tool] ?? 'T20 Toolkit')}</small><strong>${escapeHtml(title)}</strong>${subtitle ? `<em>${escapeHtml(subtitle)}</em>` : ''}</span></header>
    ${rowsHtml ? `<dl class="t20tk-chat-rows">${rowsHtml}</dl>` : ''}
    ${itemsHtml}${html}
    ${note ? `<p class="t20tk-chat-note">${escapeHtml(note)}</p>` : ''}
  </div>`;
}

/** Cabeçalho curto para o `flavor` de rolagens. */
export function chatFlavor({ tool = 'hub', title = '', result = '', tone = 'info' }) {
  return `<div class="t20tk-chat t20tk-chat--flavor" data-tone="${tone}"><header><span class="t20tk-chat-icon">${icon(tool)}</span><span><small>${escapeHtml(LABELS[tool] ?? 'T20 Toolkit')}</small><strong>${escapeHtml(title)}</strong>${result ? `<em>${escapeHtml(result)}</em>` : ''}</span></header></div>`;
}

/** Posta o cartão. `whisper: 'gm'` manda só para os mestres. */
export async function postCard(actor, { whisper = null, flags = null, ...opts } = {}) {
  const to = whisper === 'gm' ? (globalThis.game?.users?.filter?.(u => u.isGM) ?? []).map(u => u.id) : null;
  return globalThis.ChatMessage?.create?.({ speaker: globalThis.ChatMessage.getSpeaker({ actor }), content: chatCard(opts), ...(flags ? { flags } : {}), ...(to ? { whisper: to } : {}) });
}
