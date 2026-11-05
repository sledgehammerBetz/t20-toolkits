/**
 * Efeitos do Toolkit que acabam num turno do combate ("até o início/fim do seu próximo turno").
 * O efeito leva a flag `expira` = { combat, round, turn, at: 'start' | 'end' } e o mestre o apaga quando o
 * turno marcado começa ou termina, ou quando o combate acaba. Fora de combate não há turno: fica até o
 * fim da cena (durationScene do sistema).
 */
import { MODULE_ID } from '../../constants.js';
import { isActiveGM } from './socket.js';

export const EXPIRY_FLAG = 'expira';

/** Turno do personagem no combate em andamento. */
export function turnOf(actor, combat = globalThis.game?.combat) {
  const c = combat?.started ? combat : null;
  if (!c) return { combat: null, round: 0, turn: 0 };
  const idx = c.turns.findIndex(t => t.actor?.id === actor?.id);
  return { combat: c.id, round: Number(c.round) || 0, turn: idx >= 0 ? idx : Number(c.turn) || 0 };
}

/** Até o próximo turno (início ou fim) a partir de `now` (turnOf). Fora de combate: null. */
export const untilNext = (now, at = 'end') => (now?.combat ? { combat: now.combat, round: (Number(now.round) || 0) + 1, turn: Number(now.turn) || 0, at } : null);

/** Já passou? */
export function isExpired(until, { combat, round, turn }) {
  if (!until) return false;
  if (!combat || combat !== until.combat) return true;
  const r = Number(round) || 0, t = Number(turn) || 0;
  if (r !== until.round) return r > until.round;
  return until.at === 'start' ? t >= until.turn : t > until.turn;
}

/** Flags para um efeito com essa duração. */
export const expiryFlags = until => ({ tormenta20: { durationScene: !until }, [MODULE_ID]: { [EXPIRY_FLAG]: until ?? null } });

function actorsInPlay(combat) {
  const set = new Set();
  for (const c of combat?.combatants ?? []) if (c.actor) set.add(c.actor);
  for (const t of globalThis.canvas?.scene?.tokens ?? []) if (t.actor) set.add(t.actor);
  return set;
}

async function sweep(combat, test) {
  if (!isActiveGM()) return;
  for (const actor of actorsInPlay(combat)) {
    const ids = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[EXPIRY_FLAG] && test(e.flags[MODULE_ID][EXPIRY_FLAG])).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids).catch(error => console.error('[T20 Toolkit] Duração:', error));
  }
}

let installed = false;
export function installExpiry() {
  if (installed) return;
  installed = true;
  Hooks.on('updateCombat', (combat, change) => {
    if (!('turn' in (change ?? {}) || 'round' in (change ?? {}))) return;
    const now = { combat: combat.id, round: Number(combat.round) || 0, turn: Number(combat.turn) || 0 };
    sweep(combat, until => isExpired(until, now));
  });
  Hooks.on('deleteCombat', combat => { sweep(combat, until => until.combat === combat.id); });
}
