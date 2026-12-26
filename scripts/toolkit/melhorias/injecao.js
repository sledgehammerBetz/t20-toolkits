/**
 * Injeção alquímica (JdA p. 165): a arma guarda até 2 doses de preparado ou água benta. Um ataque que acerta libera uma
 * carga, que atinge o alvo automaticamente (sem teste de resistência). As doses ficam em `flags.t20-toolkit.injecao`.
 */
import { MODULE_ID } from '../../constants.js';
import { fold } from '../core/t20.js';

const FLAG = 'injecao';
export const MAX_DOSES = 2;
export const dosesOf = item => (Array.isArray(item?.flags?.[MODULE_ID]?.[FLAG]) ? item.flags[MODULE_ID][FLAG] : []);

/** O que um consumível faz ao ser injetado: { name, formula, tipo, status, contra }, ou null se não causa dano. */
export function doseFrom(item) {
  if (item?.type !== 'consumivel') return null;
  const part = item.system?.rolls?.find(r => r.type === 'dano')?.parts?.[0];
  if (!/\dd\d/.test(part?.[0] ?? '')) return null;
  const name = fold(item.name), tipo = part[1] || (/\[(\w+)\]/.exec(part[0])?.[1] ?? 'dano');
  if (/^cura/.test(tipo)) return null;
  // Água benta: só mortos-vivos e abissais (p. 155); os abissais são espíritos no sistema.
  return { name: item.name, formula: part[0], tipo, status: name.startsWith('fogo alquimico') ? 'emchamas' : '', contra: name.startsWith('agua benta') ? ['mor', 'esp'] : [] };
}

/** Preparados da ficha que cabem na arma. */
export const loadable = actor => [...(actor?.items ?? [])].filter(i => (Number(i.system?.qtd) || 0) > 0 && doseFrom(i));

/** Carrega uma dose, gastando uma unidade do item. */
export async function loadDose(weapon, item) {
  if (!weapon?.actor?.isOwner) throw new Error('Só quem controla a ficha carrega a arma.');
  const dose = doseFrom(item), doses = dosesOf(weapon), qty = Number(item?.system?.qtd) || 0;
  if (!dose || !qty) throw new Error('Escolha um preparado que cause dano ou água benta.');
  if (doses.length >= MAX_DOSES) throw new Error(`${weapon.name} já está com ${MAX_DOSES} doses.`);
  const data = item.toObject();
  delete data._id;
  data.system.qtd = 1;
  await weapon.setFlag(MODULE_ID, FLAG, [...doses, { ...dose, item: data }]);
  await (qty > 1 ? item.update({ 'system.qtd': qty - 1 }) : item.delete());
  return dose;
}

/** Devolve as doses à ficha. */
export async function unloadDoses(weapon) {
  const doses = dosesOf(weapon);
  await weapon.unsetFlag(MODULE_ID, FLAG);
  for (const { item } of doses) {
    const same = [...weapon.actor.items].find(i => i.type === 'consumivel' && i.name === item.name);
    if (same) await same.update({ 'system.qtd': (Number(same.system.qtd) || 0) + 1 });
    else await weapon.actor.createEmbeddedDocuments('Item', [item]);
  }
}

/** Gasta a primeira dose. Devolve a dose ou null. */
export async function takeDose(weapon) {
  const [first, ...rest] = dosesOf(weapon);
  if (!first) return null;
  await weapon.setFlag(MODULE_ID, FLAG, rest);
  return first;
}
