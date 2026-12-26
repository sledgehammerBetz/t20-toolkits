/**
 * Poderes de distinção (Heróis de Arton, cap. 2; Guia de NPCs e DBs; Deuses de Arton...).
 * A lista do Planejador sai dos compêndios ativos (sistema, Suplementos de Arton, homebrew) e dos itens do mundo:
 * vale o `system.tipo` "distincao", e o subtipo diz de qual distinção o poder é.
 *
 * Nos compêndios de distinção do Suplementos de Arton alguns poderes vêm gravados como poder geral
 * (Arremesso de Rochas, Infantaria Arcana, Jogo Perigoso). Os outros poderes gerais desses compêndios são opções de
 * um poder da distinção (inovações, cabriolas, ingredientes, implantes, mutagênicos...) e não podem ser escolhidos sozinhos.
 */
import { fold } from './t20.js';
import { isSupplementPack } from './supplements.js';

/**
 * Subtipos de poder geral que não são poder de escolha: vêm de uma aventura (afinidades e bênçãos das Jornadas Heroicas)
 * ou da idade do personagem (Heróis de Arton p. 288). Ficam fora das listas do Planejador.
 */
export const LOOSE_SUBTYPES = Object.freeze(['afinidade', 'bencao', 'idade', 'pontos divinos']);

/** Compêndio de distinções: "tormenta20.poderes-distincao", "suplementos-de-arton.distincoes" ou um homebrew com esse nome. */
export function isDistinctionPack(pack) {
  return /distin/.test(fold(pack?.collection ?? '')) || /distin/.test(fold(pack?.metadata?.label ?? pack?.title ?? ''));
}

/** Nomes citados no pré-requisito ("Pré-requisitos: Jogo Perigoso, 17º nível de personagem" → ["jogo perigoso", ...]). */
function prerequisiteKeys(html) {
  const text = String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const m = text.match(/Pr[ée]-?\s?requis+itos?\s*:\s*([^.]*)/i);
  return m ? m[1].split(/,|\s+e\s+|\s+ou\s+/).map(s => fold(s).trim()).filter(Boolean) : [];
}

/**
 * Pistas tiradas dos poderes de distinção já identificados (`tipo` "distincao", `subtipo` e `key` normalizados):
 * - `marked`: distinções que têm poder de marca ("Desprezar os Pequenos (Marca)" → gigante furioso);
 * - `required`: poder citado como pré-requisito de um poder de distinção → subtipo de quem pede.
 */
export function distinctionHints(powers) {
  const marked = new Set();
  const required = new Map();
  for (const p of powers) {
    if (p.tipo !== 'distincao') continue;
    if (p.subtipo && /\(marca\)$/.test(p.key)) marked.add(p.subtipo);
    for (const k of prerequisiteKeys(p.description)) if (!required.has(k)) required.set(k, p.subtipo);
  }
  return { marked, required };
}

/**
 * Tipo de um poder geral de compêndio de distinção: { tipo: 'distincao', subtipo } quando é poder da distinção
 * (o subtipo é de uma distinção com marca, ou outro poder de distinção o pede como pré-requisito);
 * senão, nos compêndios do sistema e do Suplementos de Arton ({ official: true }), { tipo: 'opcao' }: opção de outro poder,
 * que sai das listas de poderes gerais. Em compêndio homebrew o poder não reconhecido continua geral.
 */
export function distinctionPackTipo(p, hints, { official = true } = {}) {
  if (p.subtipo && hints.marked.has(p.subtipo)) return { tipo: 'distincao', subtipo: p.subtipo };
  if (hints.required.has(p.key)) return { tipo: 'distincao', subtipo: p.subtipo || hints.required.get(p.key) || '' };
  return { tipo: official ? 'opcao' : 'geral', subtipo: p.subtipo };
}

/** Compêndio do sistema ou do Suplementos de Arton, onde os poderes gerais não reconhecidos são opções de outro poder. */
export const isOfficialPack = (pack, gameRef = globalThis.game) =>
  /^tormenta20\./.test(pack?.collection ?? '') || isSupplementPack(pack, gameRef);
