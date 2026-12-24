/**
 * Poderes que agem sozinhos fora da janela de uso — regras puras, sem Foundry (ganchos em efeitos-actions.js):
 * - Sangue Ácido (JdA p. 137): dano corpo a corpo sofrido devolve 1 de ácido por poder da Tormenta.
 * - Feroz (orc, Ameaças de Arton p. 33): +4 no dano, em vez de +2, até o fim do próximo turno depois de sofrer dano.
 * - Tigela D'água (kappa, p. 158): falhar por 5 ou mais contra agarrar, derrubar ou empurrar deixa enjoado.
 * - Conjuração Magibélica (Heróis de Arton p. 179), Trazemos a Luz (p. 141), Procurado Vivo ou Morto (p. 147).
 * - Aristocrata Dai'zenshi (Atlas de Arton p. 470), Igual ao Lar e Sono Reparador (Guia de Deuses Menores p. 23 e 36).
 * - Medicina (JdA p. 117): uma vez por dia em cada criatura. Canalizar Reparos (golem, p. 27): 5 PV por PM.
 */
import { fold } from '../core/t20.js';

const int = v => Math.floor(Number(v) || 0);

/** Dano de ácido do Sangue Ácido: 1, mais 1 por outro poder da Tormenta. */
export const acidDamage = tormenta => Math.max(1, int(tormenta));

/** CD da Conjuração Magibélica: 10 + PM da magia, +5 por uso anterior na cena. */
export const magibelicaDC = (pm, before = 0) => 10 + Math.max(0, int(pm)) + 5 * Math.max(0, int(before));

/**
 * Trazemos a Luz: { pv, bonus, ignora }. A versão atual ignora imunidade a críticos com 30; a original pede 35 e soma
 * o número de poderes da distinção ao teste (`old`).
 */
export function bringLight(total, { old = false } = {}) {
  const t = Math.max(0, int(total));
  return { pv: t, bonus: Math.floor(t / 10), ignora: t >= (old ? 35 : 30) };
}

/** Penalidade da aura Procurado Vivo ou Morto: −2, −1 a cada dois outros poderes de chapéu-preto. */
export const wantedPenalty = others => -(2 + Math.floor(Math.max(0, int(others)) / 2));

/** PM temporários do Aristocrata Dai'zenshi: 1 a cada dois níveis. */
export const aristocratPM = level => Math.floor(Math.max(0, int(level)) / 2);
/** Perícias que quebram a honra do Aristocrata Dai'zenshi entre dois descansos. */
export const DISHONOR = Object.freeze(['enga', 'furt', 'ladi']);

/** Medicina: dados de cura (1d6 com CD 15, +1d6 a cada 5 pontos acima); 0 se falhou. */
export const medicineDice = total => (int(total) >= 15 ? 1 + Math.floor((int(total) - 15) / 5) : 0);

/** Canalizar Reparos: PM que valem a pena gastar e os PV que voltam. */
export function repairPlan({ pv = 0, pvMax = 0, pm = 0 } = {}, want = 1) {
  const spend = Math.max(0, Math.min(int(want), int(pm), Math.ceil(Math.max(0, int(pvMax) - int(pv)) / 5)));
  return { pm: spend, pv: Math.min(spend * 5, Math.max(0, int(pvMax) - int(pv))) };
}

/** A Tigela D'água derramou? `diff`: quanto o kappa perdeu o teste. */
export const spillsBowl = (maneuver, diff) => ['agarrar', 'derrubar', 'empurrar'].includes(maneuver) && int(diff) >= 5;

/** Bônus de ajudar (JdA p. 221): +1 com CD 10, +1 a cada 10 pontos acima. */
export const helpBonus = total => (int(total) >= 10 ? 1 + Math.floor((int(total) - 10) / 10) : 0);

/** Nomes de poderes de uma distinção escritos na ficha: conta os que estão em `names`, menos `self`. */
export const countPowers = (have, names, self = '') => {
  const set = new Set(names.map(fold));
  return [...new Set(have.map(fold))].filter(n => set.has(n) && n !== fold(self)).length;
};

/** Poderes das distinções que contam nas regras acima (Heróis de Arton). */
export const DISTINCTION_POWERS = Object.freeze({
  'chapeu-preto': ['Bala nas Costas', 'Congelar o Inferno', 'Coração Duro', 'Olhos de Chumbo', 'Procurado Vivo ou Morto', 'Rápido ou Morto', 'Tiro à Traição', 'Dance!'],
  'cavaleiro-do-corvo': ['A Qualquer Custo', 'Atrás das Linhas Inimigas', 'Das Trevas', 'Ferramenta de Morte', 'Não Tenho Nome', 'Reconhecimento e Infiltração', 'Trazemos a Luz']
});

/** Desconto do Presente de Wynlla (Atlas de Arton p. 111) no custo dos aprimoramentos. */
export const wynllaDiscount = ({ chosen = false, inWynlla = false, attr = 0, extras = 0 } = {}) =>
  Math.min(Math.max(0, int(extras)), inWynlla ? Math.max(0, int(attr)) : chosen ? 1 : 0);
