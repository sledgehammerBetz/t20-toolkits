/**
 * Condições de itens (Ameaças de Arton p. 375): avariado (−5 nos testes com arma ou ferramenta, −5 na Defesa da armadura ou
 * do escudo) e destruído (não funciona). Avariar de novo destrói; consertar tira os dois. O estado fica no item, com um
 * efeito que faz a conta; no destruído, o item também é desequipado. Em ferramenta e nos demais, o −5 é lembrete.
 */
import { MODULE_ID } from '../../constants.js';
import { postCard } from '../ui/chat.js';

const FLAG = 'avaria';
export const DAMAGE_LABELS = Object.freeze({ avariado: 'Avariado', destruido: 'Destruído' });
/** Estado do item: '' | 'avariado' | 'destruido'. */
export const damageOf = item => (DAMAGE_LABELS[item?.flags?.[MODULE_ID]?.[FLAG]] ? item.flags[MODULE_ID][FLAG] : '');
export const nextDamage = state => (state ? 'destruido' : 'avariado');

/** Efeito do item avariado, ou null. */
export function damageEffect(item) {
  const weapon = item?.type === 'arma', armor = item?.type === 'equipamento' && ['leve', 'pesada', 'escudo'].includes(item.system?.tipo);
  if (!weapon && !armor) return null;
  return {
    name: `Avariado: ${item.name}`, img: 'icons/svg/downgrade.svg', description: 'Ameaças de Arton p. 375.', origin: item.uuid, disabled: false, transfer: !weapon,
    changes: [{ key: weapon ? 'ataque' : 'system.attributes.defesa.bonus', value: '-5', mode: 2, priority: 0 }],
    flags: { tormenta20: { onuse: weapon, durationScene: false, self: weapon }, [MODULE_ID]: { avariaDe: item.id } }
  };
}

const mine = (doc, item) => [...(doc?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.avariaDe === item.id).map(e => e.id);
async function clear(item) {
  for (const doc of [item.actor, item]) { const ids = mine(doc, item); if (ids.length) await doc.deleteEmbeddedDocuments('ActiveEffect', ids); }
}

/** Avaria o item; se já estava avariado, destrói. Devolve o novo estado. */
export async function damageItem(item) {
  if (!item?.isOwner) throw new Error('Você não pode alterar este item.');
  const state = nextDamage(damageOf(item));
  await clear(item);
  await item.update({ [`flags.${MODULE_ID}.${FLAG}`]: state, ...(state === 'destruido' && item.system?.equipado ? { 'system.equipado': false } : {}) });
  const data = state === 'avariado' ? damageEffect(item) : null;
  if (data) {
    if (data.transfer && item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', [data]);
    await item.createEmbeddedDocuments('ActiveEffect', [data]);
  }
  await postCard(item.actor, { tool: 'fabricacao', tone: 'error', title: `${item.name}: ${DAMAGE_LABELS[state].toLowerCase()}`, note: state === 'destruido' ? 'Não funciona até ser consertado.' : data ? '−5 já aplicado. Se for avariado de novo, é destruído.' : '−5 nos testes com ele. Se for avariado de novo, é destruído.' });
  return state;
}

/** Tira a condição do item (conserto ou magia). Devolve se havia algo a tirar. */
export async function restoreItem(item) {
  if (!damageOf(item)) return false;
  await clear(item);
  await item.update({ [`flags.${MODULE_ID}.-=${FLAG}`]: null });
  return true;
}
