/**
 * Exploração de masmorras (regras opcionais, Heróis de Arton p. 310–313). Regras puras, sem Foundry.
 * Rolagem de encontro com o dado que muda pelo barulho, tempo contado em segmentos (seis fazem uma cena) e a noite de sono.
 */
export const BOOK = 'Heróis de Arton p. 310–313';
export const SCENE_SEGMENTS = 6;

/** Escada do dado de encontro. Aumentar o dado diminui a chance. */
export const LADDER = Object.freeze([2, 3, 4, 6, 8, 10, 12, 20]);
export const NOISES = Object.freeze({
  silencioso: Object.freeze({ label: 'Silencioso', step: 1, hint: 'Metade do deslocamento e Furtividade CD 20 de todos.' }),
  padrao: Object.freeze({ label: 'Padrão', step: 0, hint: 'Conversa em tom baixo e passos normais.' }),
  barulhento: Object.freeze({ label: 'Barulhento', step: -1, hint: 'Discussão, Música de bardo, porta arrombada.' }),
  estrondoso: Object.freeze({ label: 'Estrondoso', step: -2, hint: 'Várias habilidades sonoras ou uma Bola de Fogo.' })
});
export const ACTIONS = Object.freeze({
  curta: Object.freeze({ label: 'Ação curta', segments: 1, hint: 'Passar por um corredor ou explorar um corredor.' }),
  longa: Object.freeze({ label: 'Ação longa', segments: 2, hint: 'Passar por uma sala ou explorar uma sala, cuidados prolongados, identificar item, acampar.' }),
  muitoLonga: Object.freeze({ label: 'Ação muito longa', segments: 6, hint: 'Uma parte do dia.' })
});

/** Dado de encontro (lados) com `steps` passos a partir de 1d6. */
export const encounterDie = (steps = 0) => LADDER[Math.max(0, Math.min(LADDER.length - 1, LADDER.indexOf(6) + (Math.trunc(Number(steps)) || 0)))];
export const noiseDie = noise => encounterDie(NOISES[noise]?.step ?? 0);
export const isEncounter = roll => Number(roll) === 1;

/** Dado da noite: −1 passo por abertura além da primeira, +1 com barricada e +1 por quem faz turno de guarda. */
export const nightDie = ({ openings = 1, barricade = false, guards = 0 } = {}) =>
  encounterDie(-Math.max(0, Math.trunc(openings) - 1) + (barricade ? 1 : 0) + Math.max(0, Math.trunc(guards)));
/** Fortitude de quem fez turno de guarda: CD 20, +1 por dia anterior com turnos. */
export const guardDC = (days = 0) => 20 + Math.max(0, Math.trunc(Number(days)) || 0);

export const newDungeon = (extra = {}) => ({ noise: 'padrao', segments: 0, scenes: 0, due: 0, rooms: 0, guardDays: 0, last: '', ended: false, ...extra });

/** Passa o tempo. `due`: cenas que acabaram e o mestre ainda não encerrou. */
export function passTime(state, action) {
  const n = ACTIONS[action]?.segments;
  if (!n) throw new Error(`Ação desconhecida: ${action}. Use: ${Object.keys(ACTIONS).join(', ')}.`);
  const total = state.segments + n, scenes = Math.floor(total / SCENE_SEGMENTS);
  return { ...state, segments: total % SCENE_SEGMENTS, scenes: state.scenes + scenes, due: state.due + scenes };
}
export function setNoise(state, noise) {
  if (!NOISES[noise]) throw new Error(`Barulho desconhecido: ${noise}. Use: ${Object.keys(NOISES).join(', ')}.`);
  return { ...state, noise };
}
/** Entrou numa sala ou corredor: guarda a rolagem, e o barulho volta ao padrão. */
export const enterRoom = (state, roll) => ({ ...state, rooms: state.rooms + 1, noise: 'padrao', last: `1d${noiseDie(state.noise)}: ${roll}${isEncounter(roll) ? ', encontro!' : ', sem encontro'}` });
