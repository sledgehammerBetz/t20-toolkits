/** Leitura do estado do Grimório na ficha, sem carregar a janela (usada pela guarda de conjuração e pela API). */
import { MODULE_ID } from '../../constants.js';
import { arcanistPaths, fold } from '../core/t20.js';
import { grimorioStatus } from './grimorio-rules.js';

export function readGrimorio(actor) {
  return actor?.getFlag?.(MODULE_ID, 'grimorio') ?? {};
}

export function isMago(actor) {
  return arcanistPaths(actor).includes('mago');
}

/** Dados do grimório no item: { dono: uuid da ficha, nome: de quem é, magias: [...] }. */
export const grimorioData = item => item?.flags?.[MODULE_ID]?.grimorio ?? null;

/** É um grimório? Os ligados a um mago levam a marca; o do compêndio do sistema é reconhecido pelo nome. */
export const isGrimorioItem = item => !!grimorioData(item) || (item?.type === 'tesouro' && fold(item.name) === 'grimorio');

const present = item => (Number(item.system?.qtd ?? 1) || 0) > 0;

/** Este item é o grimório da ficha? Pelo id guardado nela (vale em ficha duplicada) ou pelo dono (item que saiu e voltou). */
export function isOwnGrimorio(item, actor) {
  const data = grimorioData(item);
  return !!data && (item.id === readGrimorio(actor).itemId || data.dono === actor.uuid);
}

/** O grimório da própria ficha, se estiver no inventário. */
export function ownGrimorio(actor) {
  const own = [...(actor?.items ?? [])].filter(i => present(i) && isOwnGrimorio(i, actor));
  const id = readGrimorio(actor).itemId;
  return own.find(i => i.id === id) ?? own[0] ?? null;
}

/** 'nunca' | 'ok' | 'danificado' | 'destruido' | 'perdido' */
export function grimorioState(actor) {
  const item = ownGrimorio(actor);
  return grimorioStatus({ item: item ? { pv: item.system?.pv } : null, linked: !!readGrimorio(actor).itemId });
}

/**
 * Grimórios de outros magos que a ficha pode copiar: os do inventário e os de personagens que o usuário pode ver.
 * Destruídos e sem lista de magias ficam fora.
 */
export function otherGrimorios(actor) {
  const out = [];
  const add = (item, where) => {
    const data = grimorioData(item);
    if (data?.magias?.length && grimorioStatus({ item: { pv: item.system?.pv } }) !== 'destruido') out.push({ item, id: item.uuid, name: item.name, where, spells: data.magias });
  };
  for (const item of actor?.items ?? []) if (present(item) && isGrimorioItem(item) && !isOwnGrimorio(item, actor)) add(item, 'no inventário');
  for (const other of globalThis.game?.actors ?? []) {
    if (other === actor || other.uuid === actor?.uuid || other.type !== 'character' || !other.testUserPermission?.(game.user, 'OBSERVER')) continue;
    const item = ownGrimorio(other);
    if (item) add(item, `com ${other.name}`);
  }
  return out;
}
