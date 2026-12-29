/**
 * Pasta do grupo: uma pasta comum da aba Atores, marcada com `flags.t20-toolkit.grupo`. Enquanto houver uma, os
 * personagens dentro dela (e das subpastas) são os membros do grupo; a lista salva na configuração fica de reserva.
 * Só leitura; as telas e os ganchos estão em atalhos/grupo-pasta.js.
 */
import { MODULE_ID } from '../../constants.js';

export const FOLDER_FLAG = 'grupo';

/** A pasta ligada ao grupo, ou null. */
export const groupFolder = () => [...(globalThis.game?.folders ?? [])].find(f => f.type === 'Actor' && f.flags?.[MODULE_ID]?.[FOLDER_FLAG] === true) ?? null;

/** O ator está na pasta ou numa subpasta dela. */
export function inFolder(actor, folder) {
  for (let f = actor?.folder; f; f = f.folder) if (f.id === folder?.id) return true;
  return false;
}

/** Ids dos membros pela pasta. O melhor amigo do Treinador é ficha de personagem, mas não conta como membro. */
export const folderMemberIds = folder => [...(game.actors ?? [])]
  .filter(a => a.type === 'character' && !a.flags?.[MODULE_ID]?.amigo && inFolder(a, folder))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(a => a.id);

/** Dados de criação para o que é do grupo (estoque, base, domínio, negócio) nascer na pasta dele. */
export const inGroupFolder = () => { const folder = groupFolder(); return folder ? { folder: folder.id } : {}; };
