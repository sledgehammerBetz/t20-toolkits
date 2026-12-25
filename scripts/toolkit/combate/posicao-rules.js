/**
 * Posição em combate (Heróis de Arton p. 297, 300 e 304, regras opcionais). Funções puras.
 *
 * - Posicionamento: fronte, retaguarda e flancos. O escudo só vale contra ataques pela fronte ou pelo flanco da mão do
 *   escudo, com as diagonais; erguer o escudo (movimento) cobre mais um lado até o próximo turno. Na retaguarda, e no
 *   flanco aberto de quem está encostado numa parede, o alvo fica vulnerável (−2 na Defesa).
 * - Cobertura leve: +5 na Defesa (JdA p. 239) e, com a regra ligada, +5 em Reflexos contra efeitos do outro lado.
 * - Escalar criaturas: 1, 2 ou 4 sucessos (Grande, Enorme, Colossal) até a cabeça.
 * - Mais armas ágeis: azagaia corpo a corpo, bordão e lança.
 */
export const BOOK = 'Heróis de Arton p. 304';
export const FACINGS = Object.freeze({ n: [0, -1], l: [1, 0], s: [0, 1], o: [-1, 0] });
export const FACING_LABELS = Object.freeze({ n: 'Norte', l: 'Leste', s: 'Sul', o: 'Oeste' });
export const SIDE_LABELS = Object.freeze({ fronte: 'fronte', direita: 'flanco direito', esquerda: 'flanco esquerdo', retaguarda: 'retaguarda' });
const ORDER = ['n', 'l', 's', 'o'];
const SIDES = ['fronte', 'direita', 'retaguarda', 'esquerda'];

/** Direção de quem anda de um quadrado a outro (o eixo maior manda); null se não saiu do lugar. */
export function facingFrom(dx, dy) {
  if (!dx && !dy) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'l' : 'o') : (dy > 0 ? 's' : 'n');
}
/** Lado do corpo virado para `dir` quando a fronte é `facing`. */
export const sideTo = (facing, dir) => SIDES[(ORDER.indexOf(dir) - ORDER.indexOf(facing) + 4) % 4];

/** Distância (com sinal) entre retângulos em cada eixo: 0 quando se sobrepõem no eixo. */
function gap(from, to) {
  const axis = (a, aw, b, bw) => (b >= a + aw ? b - (a + aw) + 1 : b + bw <= a ? -(a - (b + bw) + 1) : 0);
  return [axis(from.x, from.w, to.x, to.w), axis(from.y, from.h, to.y, to.h)];
}

/**
 * Lados do alvo por onde vem o ataque. Na diagonal exata são dois; fora dela, o do eixo maior. `target` e `attacker`:
 * retângulos em quadrados { x, y, w, h }.
 */
export function attackSides(target, attacker, facing) {
  const [dx, dy] = gap(target, attacker);
  if (!dx && !dy) return ['retaguarda']; // diretamente acima ou abaixo (Ataques em Alturas Variadas)
  const h = dx > 0 ? 'l' : 'o', v = dy > 0 ? 's' : 'n';
  const dirs = Math.abs(dx) === Math.abs(dy) ? [h, v] : Math.abs(dx) > Math.abs(dy) ? [h] : [v];
  return dirs.map(d => sideTo(facing, d));
}

/**
 * O que a posição muda na Defesa: [{ value, label }]. `shield`: Defesa que o escudo dá; `hand`: lado do escudo;
 * `raised`: lado extra coberto; `walls`: lados do corpo encostados em parede. Na diagonal vale o lado melhor para o alvo.
 */
export function positionMods({ sides, shield = 0, hand = 'esquerda', raised = '', walls = [] }) {
  const one = side => {
    const covered = side === 'fronte' || side === hand || side === raised, out = [];
    if (shield && !covered) out.push({ value: -shield, label: `escudo não cobre ${SIDE_LABELS[side]}` });
    if (side === 'retaguarda' && !(shield && raised === 'retaguarda')) out.push({ value: -2, label: 'vulnerável na retaguarda' });
    else if (['direita', 'esquerda'].includes(side) && walls.length && !walls.includes(side)) out.push({ value: -2, label: 'encurralado' });
    return out;
  };
  const total = list => list.reduce((n, m) => n + m.value, 0);
  return sides.map(one).sort((a, b) => total(b) - total(a))[0] ?? [];
}

/* ---------- escalar criaturas ---------- */

const SIZES = ['min', 'peq', 'med', 'gra', 'eno', 'col'];
const CLIMB_NEED = { gra: 1, eno: 2, col: 4 };
/** Sucessos para chegar à cabeça; 0 quando não dá para escalar. */
export function climbNeed(climber, target) {
  const a = SIZES.indexOf(climber), b = SIZES.indexOf(target);
  return a >= 0 && b - a >= 2 ? CLIMB_NEED[target] ?? 0 : 0;
}
/** Novo estado depois do teste. `diff`: total de quem escala menos o da criatura. */
export function climbStep(state, diff, won) {
  const top = state.steps >= state.need;
  if (won) return { ...state, steps: Math.min(state.need, state.steps + (top ? 0 : 1)), fall: 0 };
  return diff <= -5 ? { ...state, steps: 0, fall: state.steps * 2, ended: true } : { ...state, fall: 0 };
}

/* ---------- mais armas ágeis ---------- */

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const isMoreAgile = name => /^(azagaia|bordao|lanca)\b/.test(fold(name)) && !/montada|de justa/.test(fold(name));
