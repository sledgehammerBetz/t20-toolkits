/**
 * Busca por texto comum a todas as telas (funções puras).
 * A busca é por palavras: todas precisam aparecer, em qualquer ordem, sem diferença de acento ou maiúscula
 * ("pocao cura" acha "Poção de Curar Ferimentos"). Na lista, quem tem a busca no nome vem antes de quem só a cita no texto.
 */
import { fold, plainText } from './t20.js';

/** Palavras da busca, sem acento e em minúsculas. Busca vazia: lista vazia (tudo passa). */
export const searchWords = query => fold(query).split(/\s+/).filter(Boolean);

/** Todas as palavras aparecem em algum dos textos? Os textos já chegam sem acento (fold). */
export function matchesWords(words, ...texts) {
  if (!words.length) return true;
  const all = texts.filter(Boolean).join(' ');
  return words.every(w => all.includes(w));
}

/** Quanto o nome responde à busca: 0 igual, 1 começa com ela, 2 contém, 3 tem todas as palavras, 4 só o texto cita. */
export function nameRank(words, key) {
  const phrase = words.join(' ');
  if (key === phrase) return 0;
  if (key.startsWith(phrase)) return 1;
  if (key.includes(phrase)) return 2;
  return words.every(w => key.includes(w)) ? 3 : 4;
}

/** Lista nova com os nomes mais parecidos com a busca primeiro; os empates mantêm a ordem que tinham. */
export function sortByRelevance(list, query, keyOf = x => x.key) {
  const words = searchWords(query);
  if (!words.length) return [...list];
  return list.map(item => ({ item, rank: nameRank(words, keyOf(item)) })).sort((a, b) => a.rank - b.rank).map(x => x.item);
}

/** Descrição em HTML → texto de busca: sem marcação, com os acentos lidos e só o nome dos links do Foundry. */
export const searchableText = html => fold(plainText(html).replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, '$1'));

const texts = new WeakMap();
/** Nome e descrição de um registro do índice ({ key, description }), prontos para a busca. Calculado uma vez por registro. */
export function recordText(record) {
  let text = texts.get(record);
  if (text === undefined) texts.set(record, text = `${record.key} ${searchableText(record.description)}`);
  return text;
}
