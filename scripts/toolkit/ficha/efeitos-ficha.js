/** Condições e efeitos com prazo de um personagem, com a duração em texto e em relógio (ficha e barra na tela). */
import { MODULE_ID } from '../../constants.js';
import { SYSTEM_CONDITIONS, DAY_FLAG, remainingOf } from '../condicoes/condicoes-actions.js';
import { EXPIRY_FLAG } from '../core/expiry.js';
import { effectDuration, effectClock } from './ficha-rules.js';

const now = () => ({ round: game.combat?.started ? Number(game.combat.round) || 0 : 0 });

function durationText(e) {
  const left = remainingOf(e);
  if (left) return left;
  const d = e._source?.duration ?? e.duration ?? {};
  return effectDuration({
    rounds: d.rounds, turns: d.turns, seconds: d.seconds, scene: !!e.flags?.tormenta20?.durationScene,
    untilTurn: !!e.flags?.[MODULE_ID]?.[EXPIRY_FLAG], dia: e.flags?.[MODULE_ID]?.[DAY_FLAG] ?? null
  });
}

/** [{ id, kind: 'status'|'effect', name, dur, clock: { left, total }|null, good }] */
export function timedEffects(actor) {
  const statuses = new Set(SYSTEM_CONDITIONS), out = [], seen = new Set();
  const named = id => { const s = (CONFIG.statusEffects ?? []).find(x => x.id === id); return s?.name ? game.i18n.localize(s.name) : id; };
  for (const e of actor?.effects ?? []) {
    if (e.disabled || e.flags?.tormenta20?.onuse) continue;
    const clock = effectClock(e._source?.duration ?? e.duration ?? {}, now());
    const ids = [...(e.statuses ?? [])].filter(id => statuses.has(id));
    if (ids.length) {
      for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, kind: 'status', name: named(id), dur: durationText(e), clock, good: false }); }
    } else if (e.isTemporary) out.push({ id: e.id, kind: 'effect', name: e.name, dur: durationText(e), clock, good: true });
  }
  return out;
}
