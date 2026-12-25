/**
 * Efeitos do sistema que dependem da ficha e um valor fixo não resolve:
 * - Blindagem (JdA p. 69): a Inteligência na Defesa só vale de armadura pesada; o efeito liga e desliga com ela.
 * - Aparência Perfeita (JdA p. 180, magia e poção): o Carisma "se torna 5", então o bônus é o que falta para 5.
 * - Escolhas em branco: Resistência Elemental, Linhagem Dracônica e Fonte Elemental vêm sem o tipo de dano; o Toolkit
 *   pergunta quando o poder entra na ficha e grava no efeito.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';
import { DAMAGE_CHOICES, choiceOf, filledEffects, missingTo, needsHeavyArmor } from './calculados-rules.js';

const log = error => console.error('[T20 Toolkit] Efeitos calculados:', error);
const CAR = 'system.atributos.car.bonus';
const mine = userId => userId === game.user?.id;
const actorOf = doc => (doc?.parent?.documentName === 'Actor' ? doc.parent : null);

/** A armadura vestida é pesada? (respeita os espaços de equipamento do sistema) */
export function wearsHeavy(actor) {
  let slots = false;
  try { slots = game.settings.get('tormenta20', 'equipmentSlots'); } catch { /* sem a opção */ }
  return [...(actor?.items ?? [])].some(i => i.type === 'equipamento' && i.system?.tipo === 'pesada' && (slots ? i.system.equipado2?.slot : i.system.equipado));
}

/** Liga ou desliga a Blindagem conforme a armadura. Devolve quantos efeitos mudaram. */
export async function syncBlindagem(actor) {
  if (!actor?.isOwner) return 0;
  const off = !wearsHeavy(actor);
  const list = [...(actor.effects ?? [])].filter(e => needsHeavyArmor(e) && !!e.disabled !== off);
  if (list.length) await actor.updateEmbeddedDocuments('ActiveEffect', list.map(e => ({ _id: e.id, disabled: off })));
  return list.length;
}

function onPreCreateEffect(effect) {
  const actor = actorOf(effect);
  if (!actor || !fold(effect.name).includes('aparencia perfeita')) return;
  const at = effect.changes.findIndex(c => c.key === CAR && Number(c.mode) === 5 && Number(c.value) === 5);
  if (at < 0) return;
  const changes = effect.changes.map(c => ({ ...c }));
  Object.assign(changes[at], { mode: 2, value: String(missingTo(5, actor.system?.atributos?.car?.value)) });
  effect.updateSource({ changes });
}

/** Pergunta o tipo de dano de um poder que veio em branco. Devolve o tipo gravado ou null. */
export async function askChoice(item, { ask = null } = {}) {
  const actor = actorOf(item);
  const choice = choiceOf(item);
  if (!actor?.isOwner || !choice) return null;
  const tipo = ask ? await ask(choice) : await toolkitDialog().wait({
    window: { title: item.name }, rejectClose: false,
    content: `<p>${escapeHtml(choice.text)}</p><label>Tipo de dano <select name="tipo">${choice.types.map(k => `<option value="${k}">${DAMAGE_CHOICES[k]}</option>`).join('')}</select></label>`,
    buttons: [{ action: 'ok', label: 'Escolher', default: true, callback: (_e, b) => b.form.elements.tipo.value }, { action: 'depois', label: 'Depois', callback: () => null }]
  });
  if (!choice.types.includes(tipo)) return null;
  const { effects, created } = filledEffects(item, choice, tipo);
  // Cópias na ficha: saem e entram já preenchidas.
  const copies = [...actor.effects].filter(e => String(e.origin ?? '').endsWith(`Item.${item.id}`) && e.changes.some(c => c.key.includes('???')));
  if (effects.length) await item.updateEmbeddedDocuments('ActiveEffect', effects);
  if (created) await item.createEmbeddedDocuments('ActiveEffect', [{ ...created, img: item.img }]);
  if (copies.length) await actor.deleteEmbeddedDocuments('ActiveEffect', copies.map(e => e.id));
  const add = [...effects, ...(created ? [created] : [])].map(e => ({ ...e, _id: undefined, img: item.img, origin: item.uuid, disabled: false }));
  if (add.length) await actor.createEmbeddedDocuments('ActiveEffect', add);
  await item.setFlag(MODULE_ID, 'tipoEscolhido', tipo);
  return tipo;
}

let installed = false;
export function installCalculados() {
  if (installed) return;
  installed = true;
  const armor = (item, userId) => {
    const actor = actorOf(item);
    if (actor && mine(userId) && (item.type === 'equipamento' || fold(item.name) === 'blindagem')) setTimeout(() => syncBlindagem(actor).catch(log), 100);
  };
  Hooks.on('createItem', (item, _options, userId) => {
    armor(item, userId);
    if (mine(userId) && actorOf(item) && choiceOf(item)) setTimeout(() => askChoice(item).catch(log), 200);
  });
  Hooks.on('updateItem', (item, _change, _options, userId) => armor(item, userId));
  Hooks.on('deleteItem', (item, _options, userId) => armor(item, userId));
  Hooks.on('preCreateActiveEffect', effect => { try { onPreCreateEffect(effect); } catch (error) { log(error); } });
}
