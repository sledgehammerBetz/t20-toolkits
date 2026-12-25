/**
 * "Mais ferramentas" do Painel do Mestre: uma lista de regras que se usa de vez em quando, sem ocupar o painel.
 * Cada arquivo registra as suas com `registerTool`; a janela mostra por grupo e chama `run(uuids)` com os marcados.
 */
import { escapeHtml } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';

const TOOLS = new Map();
let last = '';

/** `tool`: { id, group, label, book, hint, needs: 1 se precisa de marcados, when: () => boolean, run: uuids => Promise }. */
export function registerTool(tool) {
  if (!tool?.id || typeof tool.run !== 'function') throw new Error('Ferramenta sem id ou sem ação.');
  TOOLS.set(tool.id, Object.freeze({ group: 'Outras', label: tool.id, book: '', hint: '', needs: 0, when: null, ...tool }));
}

export const toolList = () => [...TOOLS.values()].filter(t => !t.when || t.when());

export const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre usa esta ferramenta.'); };

/** Atores dos marcados, sem repetir. */
export async function actorsOf(uuids = [], { min = 1 } = {}) {
  const docs = await Promise.all([...new Set(uuids)].map(u => fromUuid(u)));
  const out = [...new Set(docs.map(d => (d?.documentName === 'Actor' ? d : d?.actor)).filter(Boolean))];
  if (out.length < min) throw new Error(min > 1 ? `Marque pelo menos ${min} criaturas no painel.` : 'Marque pelo menos uma criatura no painel.');
  return out;
}

/* ---------- campos de janela ---------- */

/** `options`: [[valor, rótulo]] ou { valor: rótulo }. */
export const selectField = (name, label, options, value = '', hint = '') => `<div class="form-group"><label>${escapeHtml(label)}</label><select name="${name}">${(Array.isArray(options) ? options : Object.entries(options)).map(([v, l]) => `<option value="${escapeHtml(v)}" ${String(v) === String(value) ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
export const numberField = (name, label, value = 0, { min = 0, step = 1, hint = '' } = {}) => `<div class="form-group"><label>${escapeHtml(label)}</label><input type="number" name="${name}" value="${escapeHtml(value)}" ${min === null ? '' : `min="${min}"`} step="${step}">${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
export const textField = (name, label, value = '', hint = '') => `<div class="form-group"><label>${escapeHtml(label)}</label><input type="text" name="${name}" value="${escapeHtml(value)}">${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
export const checkField = (name, label, checked = false, hint = '') => `<div class="form-group"><label>${escapeHtml(label)}</label><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}</div>`;
export const note = text => `<p class="hint">${escapeHtml(text)}</p>`;

/** Texto que só aparece quando o campo `name` tem um dos valores de `values`. */
export const showWhen = (name, values, html) => `<div class="t20tk-ask-when" data-when="${name}" data-is="${escapeHtml(values.join(' '))}">${html}</div>`;
/** Campos em colunas, para janelas largas. */
export const columns = html => `<div class="t20tk-ask-cols">${html}</div>`;
/** Opções de marcar em cartões, com o texto de cada uma. `list`: [{ name, label, text }]. */
export const checkCards = list => `<div class="t20tk-ask-cards">${list.map(x => `<label class="t20tk-ask-card"><input type="checkbox" name="${escapeHtml(x.name)}"><span><b>${escapeHtml(x.label)}</b><small>${escapeHtml(x.text)}</small></span></label>`).join('')}</div>`;
/**
 * Tabela de campos: uma linha por item, com as que passam de `shown` escondidas até o botão pedir mais.
 * `heads`: títulos das colunas; `rows`: HTML dos campos de cada linha; `grid`: grid-template-columns.
 */
export const fieldTable = (heads, rows, { shown = rows.length, grid = `repeat(${heads.length}, minmax(0, 1fr))`, more = 'Mais uma linha' } = {}) => `<div class="t20tk-ask-table" style="--t20-ask-grid: ${grid}">
    <div class="t20tk-ask-row t20tk-ask-head" aria-hidden="true">${heads.map(h => `<span>${escapeHtml(h)}</span>`).join('')}</div>
    ${rows.map((r, i) => `<div class="t20tk-ask-row" ${i < shown ? '' : 'hidden'}>${r}</div>`).join('')}
    ${shown < rows.length ? `<button type="button" class="t20tk-ask-more">${escapeHtml(more)}</button>` : ''}
  </div>`;

/** Liga o que muda dentro da janela: campos que dependem de outro e linhas escondidas. */
function wireForm(root) {
  const sync = () => { for (const el of root.querySelectorAll('[data-when]')) el.hidden = !el.dataset.is.split(' ').includes(String(root.querySelector(`[name="${el.dataset.when}"]`)?.value ?? '')); };
  root.addEventListener('change', sync);
  sync();
  for (const b of root.querySelectorAll('.t20tk-ask-more')) b.addEventListener('click', () => {
    const rows = [...b.parentElement.querySelectorAll('.t20tk-ask-row[hidden]')];
    if (rows[0]) { rows[0].hidden = false; rows[0].querySelector('input, select')?.focus(); }
    if (rows.length < 2) b.remove();
  });
}
/** Largura pedida, sem passar da tela. */
const fit = width => (width ? { position: { width: Math.min(width, (globalThis.innerWidth || 1280) - 40) } } : {});

/** Janela com os campos; devolve { nome: valor } (caixa marcada = true) ou null se fechou. */
export function askForm(title, content, label = 'Aplicar', { width = 0 } = {}) {
  return toolkitDialog().prompt({
    window: { title }, content, rejectClose: false, ...fit(width),
    render: (_event, dialog) => wireForm(dialog.element),
    ok: { label, callback: (_e, button) => Object.fromEntries([...button.form.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.type === 'number' ? Number(e.value) || 0 : e.value])) }
  });
}

/* ---------- janela ---------- */

const plain = text => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** HTML da lista: grupos com um cartão por ferramenta. `marked`: quantos estão marcados no painel. */
export function toolsHTML(marked) {
  const groups = new Map();
  for (const t of toolList()) groups.set(t.group, [...(groups.get(t.group) ?? []), t]);
  const card = t => {
    const miss = t.needs > marked;
    return `<button type="button" class="t20tk-tool-card${t.id === last ? ' is-last' : ''}" data-tool="${escapeHtml(t.id)}" data-find="${escapeHtml(plain([t.label, t.hint, t.book, t.group].join(' ')))}" ${miss ? 'disabled' : ''}>
      <b>${escapeHtml(t.label)}</b>${t.hint ? `<span>${escapeHtml(t.hint)}</span>` : ''}<small>${escapeHtml(t.book)}${miss ? `<em>${t.needs > 1 ? `Marque ${t.needs} ou mais` : 'Marque alguém'}</em>` : ''}</small></button>`;
  };
  return `<div class="t20tk-tools">
    <div class="t20tk-tools-top"><input type="search" name="busca" placeholder="Buscar: clima, vampiro, navio..." aria-label="Buscar ferramenta" autocomplete="off" autofocus><span>${marked ? `${marked} marcado${marked === 1 ? '' : 's'} no painel` : 'Ninguém marcado no painel'}</span></div>
    ${[...groups].map(([g, list]) => `<section data-group><h4>${escapeHtml(g)}</h4><div class="t20tk-tools-grid">${list.map(card).join('')}</div></section>`).join('')}
    <p class="t20tk-tools-none" hidden>Nenhuma ferramenta com esse nome.</p>
  </div>`;
}

/** Mostra a lista e devolve o id escolhido, ou null. */
async function pickTool(marked) {
  let picked = null;
  await toolkitDialog().wait({
    window: { title: 'Mais ferramentas', icon: 'fa-solid fa-toolbox' }, content: toolsHTML(marked), rejectClose: false, ...fit(860),
    buttons: [{ action: 'cancel', label: 'Fechar', callback: () => null }],
    render: (_event, dialog) => {
      const root = dialog.element, input = root.querySelector('[name="busca"]'), cards = [...root.querySelectorAll('[data-tool]')];
      const choose = id => { picked = id; dialog.close(); };
      for (const c of cards) c.addEventListener('click', () => choose(c.dataset.tool));
      input.addEventListener('input', () => {
        const words = plain(input.value).split(/\s+/).filter(Boolean);
        for (const c of cards) c.hidden = !words.every(w => c.dataset.find.includes(w));
        for (const s of root.querySelectorAll('[data-group]')) s.hidden = !s.querySelector('[data-tool]:not([hidden])');
        root.querySelector('.t20tk-tools-none').hidden = cards.some(c => !c.hidden);
      });
      // Enter abre a primeira da busca, em vez de fechar a janela pelo botão padrão.
      input.addEventListener('keydown', ev => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const first = input.value.trim() ? cards.find(c => !c.hidden && !c.disabled) : null;
        if (first) choose(first.dataset.tool);
      });
    }
  });
  return picked;
}

/** Abre a lista. Com `id`, vai direto à ferramenta. */
export async function openTools(uuids = [], id = '') {
  requireGM();
  const chosen = id || await pickTool(uuids.length);
  if (!chosen) return null;
  const tool = TOOLS.get(chosen);
  if (!tool) throw new Error(`Ferramenta desconhecida: ${chosen}. Use ${toolList().map(t => t.id).join(', ')}.`);
  last = chosen;
  if (tool.needs > uuids.length) throw new Error(tool.needs > 1 ? `Marque pelo menos ${tool.needs} criaturas no painel.` : 'Marque pelo menos uma criatura no painel.');
  return tool.run([...uuids]);
}
