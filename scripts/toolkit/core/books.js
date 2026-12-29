/**
 * Livro de um registro dos compêndios (poder, item, magia), para os filtros "Livro".
 * O campo `system.source` traz o livro com a página, cada um escrito de um jeito: "T20 - Heróis de Arton (pág. 227)",
 * "Tormenta20 — Edição Jogo do Ano, p. 160", "Dragão Brasil #219 (pág. 102)". Aqui fica só o nome, para juntar tudo o que
 * é do mesmo livro. Sem o campo, vale o nome do compêndio.
 */
import { escapeHtml, fold } from './t20.js';

const names = new Map();

/** Nome do livro num texto de fonte, sem página, edição da revista nem o prefixo "T20 -". '' se o texto não diz. */
export function bookName(source) {
  const raw = String(source ?? '');
  let name = names.get(raw);
  if (name === undefined) {
    name = raw.replace(/[\s(,–—-]*\b(?:p[aá]gs?|p)\b\.?\s*(?:T20,?\s*)?\d.*$/i, '').replace(/\s*#\s*\d.*$/, '').replace(/^T(?:ormenta)?\s?20\s*[-–—]\s*/i, '').trim();
    if (/jogo do ano|edicao do ano/.test(fold(name))) name = 'Jogo do Ano';
    // "Marca pag T20, 001" (marca-páginas) sobra como "Marca": não é livro.
    if (/^marca$/i.test(name)) name = '';
    names.set(raw, name);
  }
  return name;
}

/** Livro do registro ({ book, packLabel }). */
export const bookOf = record => bookName(record?.book) || record?.packLabel || '';

/** Livros da lista em ordem alfabética: [{ name, count }]. */
export function bookList(list) {
  const counts = new Map();
  for (const r of list ?? []) { const b = bookOf(r); if (b) counts.set(b, (counts.get(b) ?? 0) + 1); }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Opções do menu "Livro". O escolhido continua no menu mesmo quando a lista deixa de ter itens dele. */
export function bookOptions(list, current = '') {
  const books = bookList(list);
  if (current && !books.some(b => b.name === current)) books.push({ name: current, count: 0 });
  return `<option value="">Todos</option>${books.map(b => `<option value="${escapeHtml(b.name)}" ${b.name === current ? 'selected' : ''}>${escapeHtml(b.name)} (${b.count})</option>`).join('')}`;
}
