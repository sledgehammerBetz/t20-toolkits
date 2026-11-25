/**
 * Módulos com o conteúdo dos livros (Suplementos de Arton e as versões dele com outro id).
 * O Toolkit não depende de nenhum: só reconhece os compêndios deles quando estão no mundo.
 *
 * Um módulo entra na lista de dois jeitos:
 *  - o id está em `SUPPLEMENT_IDS`;
 *  - ou o module.json dele declara `"flags": { "t20-toolkit": { "suplementos": true } }`.
 * Os módulos marcados pela flag vêm antes dos da lista: com os dois ativos, vale o compêndio do marcado.
 */
import { MODULE_ID } from '../../constants.js';

/** O corrigido vem antes do original: com os dois ativos, valem os compêndios do corrigido. */
export const SUPPLEMENT_IDS = Object.freeze(['suplementos-de-arton-corrigido', 'suplementos-de-arton']);

const modulesOf = gameRef => {
  const mods = gameRef?.modules;
  if (!mods) return [];
  return typeof mods.values === 'function' ? [...mods.values()] : [...mods];
};

/** Ids dos módulos de suplemento, na ordem de preferência. */
export function supplementIds(gameRef = globalThis.game) {
  const flagged = modulesOf(gameRef)
    .filter(m => m?.active && m.flags?.[MODULE_ID]?.suplementos)
    .map(m => m.id);
  return [...new Set([...flagged, ...SUPPLEMENT_IDS])];
}

/** Pacote dono do compêndio ("suplementos-de-arton.distincoes" → "suplementos-de-arton"). */
export const packPackage = pack => pack?.metadata?.packageName ?? String(pack?.collection ?? '').split('.')[0];

/** O compêndio é de um módulo de suplemento. */
export const isSupplementPack = (pack, gameRef = globalThis.game) => supplementIds(gameRef).includes(packPackage(pack));

/** Primeiro compêndio com esse nome entre os módulos de suplemento ("herois-de-arton"), ou null. */
export function supplementPack(name, gameRef = globalThis.game) {
  for (const id of supplementIds(gameRef)) {
    const pack = gameRef?.packs?.get?.(`${id}.${name}`);
    if (pack) return pack;
  }
  return null;
}
