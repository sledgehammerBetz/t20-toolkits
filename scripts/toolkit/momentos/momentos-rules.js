/** Momentos grandes e subida de nível (funções puras): patamares, XP e o que o plano traz no nível. */
import { gainsAt } from '../planner/planner-rules.js';

/** Patamares de jogo (JdA p. 35). */
export const TIERS = Object.freeze([
  { id: 'iniciante', label: 'Iniciante', from: 1, to: 4 },
  { id: 'veterano', label: 'Veterano', from: 5, to: 10 },
  { id: 'campeao', label: 'Campeão', from: 11, to: 16 },
  { id: 'lenda', label: 'Lenda', from: 17, to: 20 }
]);
export const tierAt = level => TIERS.find(t => level <= t.to) ?? TIERS[3];
/** O nível abre um patamar novo? (5º, 11º e 17º) */
export const newTier = level => (level > 1 ? TIERS.find(t => t.from === level) ?? null : null);

/** XP total para sair deste nível (JdA p. 326): 1.000, 3.000, 6.000... */
export const xpToLeave = level => (level >= 20 ? Infinity : 500 * level * (level + 1));

/** A XP passou da linha agora? Devolve o próximo nível, ou 0. */
export function levelReached(level, before, after) {
  const need = xpToLeave(level);
  return level >= 1 && before < need && after >= need ? level + 1 : 0;
}

/** Vagas de escolha do nível: as preenchidas (uuid) e as que faltam (rótulo), e o que a classe dá sozinha. */
export function planOf(entry, classLevel) {
  if (!entry?.cls) return null;
  const { gains } = gainsAt(entry.cls, classLevel), picks = entry.picks ?? {};
  const open = gains.filter(g => ['power', 'path'].includes(g.kind));
  return {
    cls: entry.cls, classLevel,
    picked: open.filter(g => picks[g.id]).map(g => picks[g.id]),
    missing: open.filter(g => !picks[g.id]).map(g => g.label ?? 'Poder da classe'),
    given: gains.filter(g => g.kind === 'ability').map(g => g.item)
  };
}

export const ordinal = n => `${n}º`;
