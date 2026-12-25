/**
 * O que aconteceu com quem é alvo: contra quem o personagem já atacou nesta cena (Bala nas Costas) e quem já sofreu dano
 * nesta rodada (Pestes Oportunistas). Só anota quando alguém na cena tem o poder que pergunta.
 */
import { MODULE_ID } from '../../constants.js';
import { hasPower } from '../core/t20.js';
import { hookName, periodKey } from '../core/events-rules.js';
import { clock, spendActorUse, usesUsed } from '../core/events.js';

const ATTACKED = 'atacados', HURT = 'ferido';
const actorOf = ref => { const doc = typeof ref === 'string' ? globalThis.fromUuidSync?.(ref, { strict: false }) : ref; return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const attackedNow = actor => { const f = actor?.flags?.[MODULE_ID]?.[ATTACKED]; return f?.p === periodKey('cena', clock()) ? f.ids ?? [] : []; };

/** `target` (ficha, token ou uuid; sem nada, o alvo marcado) ainda não foi atacado por `actor` nesta cena? */
export function firstAttack(actor, target = null) {
  const t = actorOf(target ?? [...(globalThis.game?.user?.targets ?? [])][0]?.document);
  return !!t && !attackedNow(actor).includes(t.uuid);
}

/** `target` já sofreu dano nesta rodada? */
export const hurtThisRound = target => { const t = actorOf(target); return !!t && !!globalThis.game?.combat?.started && usesUsed(t, HURT, 'rodada') > 0; };

const log = error => console.error('[T20 Toolkit] Alvos:', error);

async function onRoll({ writer, actor, item, attack, targets = [] }) {
  if (!writer || !attack || item?.type !== 'arma' || !actor?.isOwner || !hasPower(actor, 'Bala nas Costas')) return;
  const uuids = targets.map(t => actorOf(t)?.uuid).filter(Boolean);
  const ids = [...new Set([...attackedNow(actor), ...uuids])];
  if (uuids.length) await actor.update({ [`flags.${MODULE_ID}.${ATTACKED}`]: { p: periodKey('cena', clock()), ids } });
}

async function onDamage({ writer, actor, lost }) {
  if (!writer || !(lost > 0) || !game.combat?.started) return;
  if (![...(canvas?.scene?.tokens ?? [])].some(t => hasPower(t.actor, 'Pestes Oportunistas'))) return;
  await spendActorUse(actor, HURT, { per: 'rodada', max: 999 });
}

let installed = false;
export function installAlvos() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('roll'), p => { onRoll(p).catch(log); });
  Hooks.on(hookName('damageApplied'), p => { onDamage(p).catch(log); });
}
