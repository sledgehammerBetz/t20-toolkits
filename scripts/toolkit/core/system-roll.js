/**
 * Teste de perícia pela janela do sistema (Tormenta20): abre a janela de rolagem com poderes e aprimoramentos
 * da ficha, para que eles entrem no teste. O Toolkit soma os próprios ajustes depois e posta a mensagem.
 */

/** O sistema sabe rolar esta perícia para este ator? */
export const canSystemRoll = (actor, key) => typeof actor?.rollPericia === 'function' && !!actor?.system?.pericias?.[key];

/** Abre a janela de rolagem do sistema e devolve a rolagem (sem mensagem), ou null se o jogador cancelou. */
export async function systemSkillRoll(actor, key) {
  const roll = await actor.rollPericia(key, { message: false, event: { shiftKey: false } });
  return roll ?? null;
}

/** Resultado do d20 da rolagem (para falha automática e críticos). */
export const naturalOf = roll => roll?.dice?.find?.(d => Number(d.faces) === 20)?.total ?? roll?.dice?.[0]?.total ?? null;
