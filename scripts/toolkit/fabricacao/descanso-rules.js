/**
 * Descanso — regras puras (testáveis sem o Foundry): o que muda na condição de descanso de cada personagem.
 *
 * Condições (JdA p. 106): ruim (metade do nível), normal (nível), confortável (dobro) e luxuosa (triplo).
 * - Golem (Criatura Artificial) e osteon (Preço da Não Vida): sempre condição normal, boas ou ruins não contam
 *   (JdA p. 27 e 29); por isso Pajem, Estoico e Descanso Natural também não (FAQ).
 * - Yidishan (Híbrido Mecânico, Ameaças de Arton p. 300): também sempre normal, e comida não conta.
 * - Rainha da Selva (voracis, Ameaças de Arton p. 270): +1 PV por nível. Ar saturado (p. 358): uma categoria abaixo.
 * - Descanso Natural (JdA p. 133): ao relento conta como confortável.
 * - Camisolão (Heróis de Arton p. 232): sem outro item vestido, confortável vira luxuosa.
 * - Pajem (JdA p. 54) e Estoico (p. 94): uma categoria acima, até luxuosa.
 * - Paróquia (dádiva de deus menor, Deuses de Arton p. 236): uma categoria acima.
 * - Herança de Vitalia (suraggel, p. 37): uma categoria acima só nos PV, que aqui entra como PV extra por nível.
 * - Sono Reparador (Guia de Deuses Menores p. 36): uma categoria acima nos PV ou nos PM, só em condição normal ou melhor.
 * - Igual ao Lar (Guia de Deuses Menores p. 23): +1 PV ou +1 PM por nível para quem descansa no lar provisório.
 * - Paranoico e Sono Ruim (Heróis de Arton): uma categoria abaixo; pior que ruim, 1 PV e 1 PM. Com Sono Ruim e já
 *   em 1 PV e 1 PM, nada.
 * - Rato das Ruas (goblin, JdA p. 23), Vida Rústica (p. 94) e Atrás das Linhas Inimigas (Heróis de Arton): nunca menos que o nível.
 * - Cria da Favela (Atlas de Arton p. 472): nunca menos que o nível. Galrasia (p. 352): +1 PV e +1 PM por nível para todos.
 * - Cuidados prolongados (JdA p. 117): +1 PV por nível. O sistema dobra a recuperação, o que só dá certo em condição
 *   normal; aqui vira o +1 por nível.
 * - Dormir de armadura pesada deixa fatigado pelo dia (JdA p. 153); quem não dorme (golem, osteon) não conta.
 * - Quem não se beneficia de alimentação (golem, osteon, Paladar infantil) não recebe o bônus dos pratos.
 */

export const REST_LABELS = Object.freeze(['nada', '1 PV e 1 PM', 'ruim', 'normal', 'confortável', 'luxuosa']);
const NOTHING = 0, ONE = 1, BAD = 2, NORMAL = 3, COMFORT = 4, LUXURY = 5;
const VALUES = Object.freeze({ 0.5: BAD, 1: NORMAL, 2: COMFORT, 3: LUXURY });
const MODIFIERS = Object.freeze({ [BAD]: 0.5, [NORMAL]: 1, [COMFORT]: 2, [LUXURY]: 3 });

/** Habilidades que fixam a condição em normal. */
const FIXED = Object.freeze(['Criatura Artificial', 'Preço da Não Vida', 'Híbrido Mecânico']);
const UP = Object.freeze(['Pajem', 'Estoico', 'Paróquia']);
const DOWN = Object.freeze(['Paranoico', 'Sono Ruim', 'Ar saturado']);
const FLOOR = Object.freeze(['Rato das Ruas', 'Vida Rústica', 'Atrás das Linhas Inimigas', 'Cria da Favela']);
const NO_FOOD = Object.freeze(['Criatura Artificial', 'Preço da Não Vida', 'Híbrido Mecânico', 'Natureza Esquelética', 'Paladar infantil']);

/** Habilidade que impede de aproveitar comida, ou ''. `has(nome)` diz se a ficha tem a habilidade. */
export const noFoodReason = has => NO_FOOD.find(has) ?? '';

/** Dormiu de armadura pesada? `worn`: tipos das armaduras vestidas. */
export const tiredByArmor = (worn, has) => worn.includes('pesada') && !FIXED.some(has);

/**
 * Descanso de um personagem.
 * @param {{ modificador?:number, modPV?:number, modPM?:number, curaCP?:boolean, nivel?:number, has:(nome:string)=>boolean,
 *   camisolao?:boolean, food?:{pv:number, pm:number}, lar?:boolean, lugar?:{pv:number, pm:number, label:string}|null, prefere?:'pv'|'pm' }} o  `modificador` é o da janela do sistema (0,5, 1, 2 ou 3);
 *   `lar`: alguém do grupo fez um lar provisório; `prefere`: o que receber quando o poder deixa escolher.
 * @returns {{ modificador:number, modPV:number, modPM:number, curaCP:false, condicao:string, sources:string[], foodUsed:boolean }}
 *   `sources` = o que mudou a condição escolhida (vazio: nada mudou).
 */
export function restPlan({ modificador = 1, modPV = 0, modPM = 0, curaCP = false, nivel = 1, has, camisolao = false, food = { pv: 0, pm: 0 }, lar = false, lugar = null, prefere = 'pv' }) {
  const m = Number(modificador);
  const start = VALUES[m];
  const eats = !noFoodReason(has);
  const out = {
    modificador: m, curaCP: false, condicao: '', sources: [], foodUsed: eats,
    modPV: (Number(modPV) || 0) + (eats ? food.pv : 0) + (curaCP ? 1 : 0),
    modPM: (Number(modPM) || 0) + (eats ? food.pm : 0)
  };
  // Modificador fora das quatro condições (macro com valor próprio): fica como veio.
  if (start === undefined) return out;

  let at = start;
  const step = (name, next) => { if (next !== at) { at = next; out.sources.push(name); } };
  const fixed = FIXED.find(has);
  if (fixed) step(fixed, NORMAL);
  else {
    if (at === BAD && has('Descanso Natural')) step('Descanso Natural', COMFORT);
    if (at === COMFORT && camisolao) step('Camisolão', LUXURY);
    for (const name of UP) if (has(name)) step(name, Math.min(LUXURY, at + 1));
    for (const name of DOWN) if (has(name)) step(name, Math.max(name === 'Sono Ruim' ? NOTHING : ONE, at - 1));
    const floor = FLOOR.find(has);
    if (floor) step(floor, Math.max(NORMAL, at));
  }
  out.condicao = REST_LABELS[at];
  if (at === NOTHING) Object.assign(out, { modificador: 0, modPV: 0, modPM: 0 });
  // 1 PV e 1 PM "independentemente do seu nível": nem os extras por nível entram.
  else if (at === ONE) Object.assign(out, { modificador: 1 / Math.max(1, Number(nivel) || 1), modPV: 0, modPM: 0 });
  else {
    out.modificador = MODIFIERS[at];
    if (!fixed && at < LUXURY && has('Herança de Vitalia')) { out.modPV += MODIFIERS[at + 1] - MODIFIERS[at]; out.sources.push('Herança de Vitalia, só nos PV'); }
    const extra = (n, name) => { out[prefere === 'pm' ? 'modPM' : 'modPV'] += n; out.sources.push(`${name}, nos ${prefere === 'pm' ? 'PM' : 'PV'}`); };
    if (!fixed && at >= NORMAL && at < LUXURY && has('Sono Reparador')) extra(MODIFIERS[at + 1] - MODIFIERS[at], 'Sono Reparador');
    if (lar) extra(1, 'Igual ao Lar');
    // Área desencantada (Ameaças de Arton p. 358): a recuperação de PM é sempre ruim, independente do resto.
    if (lugar?.pmRuim) { out.modPM = MODIFIERS[BAD] - out.modificador; out.sources.push(`${lugar.label}, PM em condição ruim`); }
    else if (lugar) { out.modPV += lugar.pv; out.modPM += lugar.pm; out.sources.push(`${lugar.label}, +${lugar.pv} PV e +${lugar.pm} PM por nível`); }
    if (has('Rainha da Selva')) { out.modPV += 1; out.sources.push('Rainha da Selva, nos PV'); }
  }
  return out;
}
