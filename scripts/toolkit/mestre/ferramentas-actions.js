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

/** Janela com os campos; devolve { nome: valor } (caixa marcada = true) ou null se fechou. */
export function askForm(title, content, label = 'Aplicar') {
  return toolkitDialog().prompt({
    window: { title }, content, rejectClose: false,
    ok: { label, callback: (_e, button) => Object.fromEntries([...button.form.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.type === 'number' ? Number(e.value) || 0 : e.value])) }
  });
}

/* ---------- janela ---------- */

/** Abre a lista. Com `id`, vai direto à ferramenta. */
export async function openTools(uuids = [], id = '') {
  requireGM();
  let chosen = id;
  if (!chosen) {
    const groups = Map.groupBy ? Map.groupBy(toolList(), t => t.group) : toolList().reduce((m, t) => m.set(t.group, [...(m.get(t.group) ?? []), t]), new Map());
    const data = await askForm('Mais ferramentas', `<div class="form-group"><label>Ferramenta</label><select name="id">${[...groups].map(([g, list]) => `<optgroup label="${escapeHtml(g)}">${list.map(t => `<option value="${t.id}" ${t.id === last ? 'selected' : ''}>${escapeHtml(`${t.label}${t.needs ? ' (marcados)' : ''}`)}</option>`).join('')}</optgroup>`).join('')}</select></div>${note(uuids.length ? `${uuids.length} marcado${uuids.length === 1 ? '' : 's'} no painel.` : 'Nada marcado no painel: as que dizem "(marcados)" precisam de alguém.')}`, 'Abrir');
    if (!data) return null;
    chosen = data.id;
  }
  const tool = TOOLS.get(chosen);
  if (!tool) throw new Error(`Ferramenta desconhecida: ${chosen}. Use ${toolList().map(t => t.id).join(', ')}.`);
  last = chosen;
  if (tool.needs > uuids.length) throw new Error(tool.needs > 1 ? `Marque pelo menos ${tool.needs} criaturas no painel.` : 'Marque pelo menos uma criatura no painel.');
  return tool.run([...uuids]);
}
