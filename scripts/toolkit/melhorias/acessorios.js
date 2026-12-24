/**
 * Acessórios mágicos com gatilho próprio.
 *
 * - Medalhão de Lena (JdA p. 345): quem o usa e cai a 0 PV ou menos recebe 100 PV na hora, uma vez por dia. O uso é
 *   contado pelo relógio do Toolkit e volta com um novo dia.
 * - Itens que só funcionam depois de um dia ou uma semana de uso (Anel da Energia, Pingente da Saúde...): aviso a quem
 *   equipa, porque o sistema liga o bônus na hora.
 */
import { MODULE_ID } from '../../constants.js';
import { fold, escapeHtml } from '../core/t20.js';
import { spendActorUse, usesLeft } from '../core/events.js';
import { chatCard } from '../ui/chat.js';

export const LENA_HEAL = 100;
const LENA_USE = 'medalhao-de-lena';
const log = error => console.error('[T20 Toolkit] Acessórios:', error);

export const isEquipped = item => !!(item?.system?.equipado || item?.system?.equipado2?.slot > 0);

/** "dia" ou "semana" quando o texto do item diz que o efeito só vale depois desse tempo de uso; senão ''. */
export function wearDelay(text = '') {
  const m = fold(String(text).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')).match(/so(?:mente)?(?: se ativam?)? apos uma? (dia|semana) de uso/);
  return m?.[1] ?? '';
}

function warnWearDelay(item, changes, userId) {
  if (userId !== game.user?.id || item.type !== 'equipamento' || item.actor?.type !== 'character' || !isEquipped(item)) return;
  if (!('equipado' in (changes?.system ?? {})) && !('equipado2' in (changes?.system ?? {}))) return;
  const delay = wearDelay(item.system?.description?.value);
  if (delay) ui.notifications.info(`${item.name}: o efeito só vale depois de ${delay === 'dia' ? 'um dia' : 'uma semana'} de uso.`);
}

const medallionOf = actor => [...(actor?.items ?? [])].find(i => fold(i.name).startsWith('medalhao de lena') && isEquipped(i));

/** PV caiu de positivo para 0 ou menos: usa o Medalhão de Lena. Devolve os PV novos, ou null se não houve uso. */
export async function lenaRescue(actor, before) {
  const hp = Number(actor?.system?.attributes?.pv?.value);
  if (!(Number(before) > 0) || !(hp <= 0)) return null;
  const item = medallionOf(actor);
  if (!item || !usesLeft(actor, LENA_USE, { per: 'dia' })) return null;
  if (!(await spendActorUse(actor, LENA_USE, { per: 'dia' })).ok) return null;
  const max = Number(actor.system.attributes.pv.max);
  const value = Math.min(hp + LENA_HEAL, Number.isFinite(max) ? max : Infinity);
  await actor.update({ 'system.attributes.pv.value': value });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: item.name, html: `<p>${escapeHtml(actor.name)} chegaria a ${hp} PV: o medalhão curou ${LENA_HEAL} PV e ficou com ${value}. Só volta a funcionar amanhã.</p>` }),
    flags: { [MODULE_ID]: { acessorio: LENA_USE } }
  });
  return value;
}

const before = new Map();
function remember(actor) {
  if (!actor || !medallionOf(actor)) return;
  before.set(actor.uuid, Number(actor.system?.attributes?.pv?.value));
}

let installed = false;
export function installAcessorios() {
  if (installed) return;
  installed = true;
  Hooks.on('preUpdateActor', actor => { try { remember(actor); } catch (error) { log(error); } });
  Hooks.on('preUpdateActorDelta', delta => { try { remember(delta?.parent?.actor); } catch (error) { log(error); } });
  Hooks.on('updateActor', (actor, _change, _options, userId) => {
    if (userId !== game.user?.id || !before.has(actor.uuid)) return;
    const hp = before.get(actor.uuid);
    before.delete(actor.uuid);
    lenaRescue(actor, hp).catch(log);
  });
  Hooks.on('updateItem', (item, changes, _options, userId) => warnWearDelay(item, changes, userId));
}
