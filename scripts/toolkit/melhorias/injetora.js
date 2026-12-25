/**
 * Injetora (melhoria de armadura, Biblioteca de Arton): a armadura guarda uma dose de preparado ou poção. Carregar gasta a
 * dose (ação completa); acionar o mecanismo a ingere (ação de movimento). A dose fica em `flags.t20-toolkit.injetora`.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';
import { postCard } from '../ui/chat.js';

const FLAG = 'injetora';
/** A dose guardada (dados do item) ou null. */
export const injectorDose = armor => armor?.flags?.[MODULE_ID]?.[FLAG] ?? null;
/** Poções e preparados alquímicos da ficha que cabem no frasco. */
export const injectorOptions = actor => [...(actor?.items ?? [])].filter(i => i.type === 'consumivel' && ['potion', 'alchemy'].includes(i.system?.tipo) && (Number(i.system?.qtd) || 0) > 0);

/** Carrega uma dose, gastando uma unidade do item. */
export async function loadInjector(armor, item) {
  if (injectorDose(armor)) throw new Error(`${armor.name} já está com uma dose.`);
  const qty = Number(item?.system?.qtd) || 0;
  if (!qty) throw new Error('Escolha uma poção ou um preparado da ficha.');
  const data = item.toObject();
  delete data._id;
  data.system.qtd = 1;
  await armor.setFlag(MODULE_ID, FLAG, data);
  await (qty > 1 ? item.update({ 'system.qtd': qty - 1 }) : item.delete());
  return data;
}

/** Tira a dose do frasco e a devolve à ficha. Devolve o item, pronto para usar. */
export async function takeInjectorDose(armor) {
  const dose = injectorDose(armor), actor = armor?.actor;
  if (!dose || !actor) return null;
  const same = [...actor.items].find(i => i.type === 'consumivel' && i.name === dose.name && i.system?.tipo === dose.system?.tipo);
  const item = same ? await same.update({ 'system.qtd': (Number(same.system.qtd) || 0) + 1 }).then(() => same) : (await actor.createEmbeddedDocuments('Item', [dose]))[0];
  await armor.unsetFlag(MODULE_ID, FLAG);
  return item;
}

/** Botão do cartão: com dose, ingere; sem dose, pergunta o que carregar. */
export async function useInjector(armor) {
  const actor = armor.actor;
  if (injectorDose(armor)) {
    const item = await takeInjectorDose(armor);
    await postCard(actor, { tool: 'fabricacao', title: `Injetora: ${item.name}`, subtitle: armor.name, rows: [['Custo', 'ação de movimento']] });
    await item.roll();
    return true;
  }
  const list = injectorOptions(actor);
  if (!list.length) { ui.notifications.info(`${actor.name} não tem poção nem preparado para carregar.`); return false; }
  const id = await toolkitDialog().prompt({
    window: { title: 'Injetora: carregar uma dose' }, rejectClose: false,
    content: `<div class="form-group"><label>Dose</label><select name="dose">${list.map(i => `<option value="${i.id}">${escapeHtml(i.name)} (${Number(i.system.qtd)})</option>`).join('')}</select></div>`,
    ok: { label: 'Carregar', callback: (_e, b) => b.form.elements.dose.value }
  });
  const item = id && actor.items.get(id);
  if (!item) return false;
  const { name } = await loadInjector(armor, item);
  await postCard(actor, { tool: 'fabricacao', title: `Injetora carregada: ${name}`, subtitle: armor.name, rows: [['Custo', 'ação completa e a dose']] });
  return true;
}
