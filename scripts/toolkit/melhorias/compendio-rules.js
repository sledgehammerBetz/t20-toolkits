/**
 * Melhorias e encantos dos compêndios (Biblioteca de Arton): regras puras.
 *
 * Heróis de Arton (Tabela 3-5, p. 239–240; encantos p. 256–260), Deuses de Arton (Tabela 1-4, p. 54), Ameaças de
 * Arton e Uma Visita a Vectora trazem melhorias e encantos que o sistema 1.5.015 não tem. A Biblioteca guarda cada um
 * como item ("Farpada (melhoria)", "Alvorada (encanto)") cuja descrição começa com "Melhoria para …" ou
 * "Encanto para …" e termina com "Pré-requisito: …". O Toolkit lê esses itens e os põe nas listas da aba de melhorias
 * do sistema e na Forja, como faz com o homebrew do mestre (sem efeito automático: ficam como lembrete).
 *
 * Encantos para esotéricos e acessórios (Heróis de Arton p. 260 e 262) não têm lista no sistema: vão só para a Forja
 * e para o quadro de preço do item (forja-rules.js, setCompendiumEnchants).
 * Fora, por enquanto: melhorias para equipamento de aventura (a Forja não fabrica esse tipo).
 */
import { fold } from '../core/t20.js';

/** Prefixo das chaves gravadas no item (`system.upgrades.melhoria1` = 'bib-farpada'). Não mudar: as fichas guardam a chave. */
export const COMPENDIUM_PREFIX = 'bib-';

/** "Farpada (melhoria)" e "Punhal (melhoria de munição)" → 'melhorias'; "Alvorada (encanto)" → 'encantos'; outro nome → null. */
export function augmentKind(name) {
  const m = /\((melhoria|encanto)(?: de munição)?\)\s*$/i.exec(String(name ?? ''));
  return m ? (m[1].toLowerCase() === 'encanto' ? 'encantos' : 'melhorias') : null;
}

/** Nome sem o sufixo: "Farpada (melhoria)" → "Farpada". */
export const augmentName = name => String(name ?? '').replace(/\s*\((melhoria|encanto)(?: de munição)?\)\s*$/i, '').trim();

/** Chave estável a partir do nome: "Bênção da Guerra" → 'bib-bencao-da-guerra'. */
export const augmentKey = name => COMPENDIUM_PREFIX + fold(augmentName(name)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const strip = html => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Tipo do homebrew (arma, armadura, escudo, esoterico, ferramenta) de cada alvo do texto "Melhoria para …".
 * Encantos: esotéricos → 'esoterico' e acessórios → 'acessorio' (itens gerais), que só a Forja usa.
 */
function targetType(word, kind) {
  const w = fold(word);
  if (/^armas?\b/.test(w) || /^municoes?\b/.test(w)) return 'arma';
  if (/^armaduras?\b/.test(w)) return 'armadura';
  if (/^escudos?\b/.test(w)) return 'escudo';
  if (/^esotericos?\b/.test(w)) return 'esoterico';
  if (/^acessorios?\b/.test(w)) return kind === 'encantos' ? 'acessorio' : null;
  if (/^ferramentas?\b/.test(w) || /^vestuarios?\b/.test(w)) return kind === 'encantos' ? null : 'ferramenta';
  return null;
}

/** Restrição dentro do tipo, para o lembrete ("armas corpo a corpo", "munições"). */
function restriction(targets) {
  const plain = new Set(['armas', 'armaduras', 'escudos', 'esotericos', 'acessorios', 'ferramentas', 'vestuario', 'vestuarios']);
  const odd = targets.filter(t => !plain.has(fold(t)));
  return odd.length ? `Só ${targets.join(', ')}.` : '';
}

/**
 * Pré-requisito do texto em nomes: { all: [...], oneOf: [...], any: bool, text }.
 * "cruel" → all ['cruel']; "certeira e precisa" → all; "banhado a ouro ou cravejado de gemas" → oneOf;
 * "uma melhoria qualquer" / "outro encanto" → any.
 */
export function parseRequires(text) {
  const t = String(text ?? '').trim().replace(/\.$/, '');
  if (!t) return null;
  if (/qualquer|^outr[oa] /i.test(t)) return { all: [], oneOf: [], any: true, text: t };
  if (/\sou\s/i.test(t)) return { all: [], oneOf: t.split(/\s+ou\s+/i).map(s => s.trim()).filter(Boolean), any: false, text: t };
  return { all: t.split(/\s*,\s*|\s+e\s+/i).map(s => s.trim()).filter(Boolean), oneOf: [], any: false, text: t };
}

/**
 * Item do compêndio → entrada { id, name, kind, cats, short, reminder, requires, source, uuid }, ou null se não é
 * uma melhoria ou encanto no formato do livro (ou não serve para nenhum tipo que a aba do sistema tem).
 * @param {{ name:string, uuid?:string, system?:{ description?:{ value?:string }, source?:string } }} item
 */
export function parseCompendiumAugment(item) {
  const kind = augmentKind(item?.name);
  if (!kind) return null;
  const html = item?.system?.description?.value ?? '';
  const lead = /<strong>\s*(Melhoria|Encanto) para ([^<]+?)\.?\s*<\/strong>/i.exec(html);
  if (!lead) return null;
  const targets = lead[2].split(/\s*,\s*|\s+e\s+(?=arma|muni|escud|esot|acess|ferram|vestu)/i).map(s => s.trim()).filter(Boolean);
  const cats = [...new Set(targets.map(t => targetType(t, kind)).filter(Boolean))];
  if (!cats.length) return null;
  const body = strip(html.slice(lead.index + lead[0].length)).replace(/\s*(Nova melhoria|Novo encanto)\..*$/i, '');
  const req = /Pré-requisitos?:\s*([^.<]+)/i.exec(body);
  const text = body.replace(/\s*Pré-requisitos?:[^.]*\.?/i, '').trim();
  return {
    id: augmentKey(item.name), name: augmentName(item.name), kind, cats,
    short: [restriction(targets), text].filter(Boolean).join(' '),
    reminder: '', requires: parseRequires(req?.[1]), source: item?.system?.source ?? '', uuid: item?.uuid ?? ''
  };
}

/** Raiz para comparar nomes no masculino e no feminino ("abençoado" = "Abençoada", "reforçado" = "Reforçada"). */
const stem = s => fold(s).replace(/\s+/g, ' ').replace(/(?<=\w)[ao]s?\b/g, '');

/**
 * Nomes do pré-requisito → chaves, pelas opções conhecidas da categoria ([{ key, label }]).
 * Devolve { all, oneOf, any } com chaves, ou null quando algum nome não foi achado (fica só como lembrete).
 */
export function resolveRequires(req, known = []) {
  if (!req) return null;
  if (req.any) return { all: [], oneOf: [], any: true };
  const find = n => known.find(k => stem(k.label) === stem(n))?.key ?? null;
  const all = req.all.map(find);
  const oneOf = req.oneOf.map(find);
  if (all.includes(null) || oneOf.includes(null)) return null;
  return { all, oneOf, any: false };
}

/**
 * O que falta para a escolha cumprir o pré-requisito resolvido (texto) ou '' se cumpre.
 * @param {string} key  a melhoria/encanto
 * @param {{all:string[],oneOf:string[],any:boolean}|null} req
 * @param {string[]} chosen  todas as chaves escolhidas do mesmo tipo
 * @param {(k:string)=>string} label
 */
export function missingRequirement(key, req, chosen = [], label = k => k) {
  if (!req) return '';
  const others = chosen.filter(k => k !== key);
  if (req.any && !others.length) return `${label(key)} exige outra do mesmo tipo no item.`;
  const lacking = req.all.filter(k => !chosen.includes(k));
  if (lacking.length) return `${label(key)} exige ${lacking.map(label).join(' e ')}.`;
  if (req.oneOf.length && !req.oneOf.some(k => chosen.includes(k))) return `${label(key)} exige ${req.oneOf.map(label).join(' ou ')}.`;
  return '';
}
