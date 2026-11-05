/**
 * Combinações do Lutador (Heróis de Arton p. 72) — regras puras (sem Foundry).
 *  - Só com ataques desarmados; cada Combinação uma vez por rodada; uma Combinação por ataque.
 *  - Acertar um ataque de Combinação começa (ou soma) a contagem, uma por oponente. O próximo ataque de
 *    Combinação recebe o bônus da contagem que já existia.
 *  - A contagem zera se você passar uma rodada sem acertar um ataque de Combinação.
 *  - Mestre das Combinações: +2 (em vez de +1) para cada Combinação diferente que acertou aquele oponente.
 * Os efeitos de uso vêm do suplemento (Suplementos de Arton); o Toolkit só marca, bloqueia, conta e aplica
 * as condições do acerto.
 */
import { fold } from '../core/t20.js';

export const COMBO_BOOK = 'Heróis de Arton p. 72';

/**
 * Cada Combinação: `base` reconhece o efeito de uso principal; `count` o efeito que acumula pela contagem
 * (Chute Circular: +1d6 por ponto). `status`: condição no oponente acertado até o fim do seu próximo turno.
 */
export const COMBOS = Object.freeze([
  { id: 'umdois', power: 'Combinação: Um-Dois', base: n => n.startsWith('um-dois:'), self: 'defesa',
    hint: n => `Um-Dois: flanqueia sozinho; se acertar, +${n} na Defesa até o fim do seu próximo turno.` },
  { id: 'sacrificio', power: 'Combinação: Técnica de Sacrifício', base: n => n.startsWith('tecnica de sacrificio'),
    hint: n => `Técnica de Sacrifício: manobra agarrar com +${n}; se vencer, os dois ficam caídos.` },
  { id: 'estomago', power: 'Combinação: Boca do Estômago', base: n => n === 'combinacao: boca do estomago', status: 'enjoado',
    hint: n => `Boca do Estômago: +${n} no dano (some no campo de bônus de dano); o oponente fica enjoado.` },
  { id: 'circular', power: 'Combinação: Chute Circular', base: n => n === 'combinacao: chute circular', count: n => n.startsWith('chute circular:'),
    hint: n => `Chute Circular: +${n}d6 de dano (já marcado); empurrar como ação livre com o resultado do ataque.` },
  { id: 'quebra', power: 'Combinação: Quebra-guarda', base: n => n.startsWith('quebra-guarda'), status: 'vulneravel',
    hint: n => `Quebra-guarda: +${n} no ataque (some no campo de bônus); o oponente fica vulnerável e não reduz o dano.` },
  { id: 'esquiva', power: 'Combinação: Esquiva Técnica', base: n => n.startsWith('esquiva tecnica'), reaction: true,
    hint: n => `Esquiva Técnica: +${n} no teste de Reflexos contra a Percepção do atacante.` },
  { id: 'joelho', power: 'Combinação: Chute no Joelho', base: n => n === 'combinacao: chute no joelho', status: 'lento', penalty: true,
    hint: n => `Chute no Joelho: o oponente fica lento${n ? ` e sofre −${n} em ataque e dano` : ''}.` }
]);

export const COMBO_BY_ID = Object.freeze(Object.fromEntries(COMBOS.map(c => [c.id, c])));

/** { id, role: 'base' | 'count' } para o nome de um efeito de uso, ou null. */
export function comboKind(effectName) {
  const n = fold(effectName);
  for (const c of COMBOS) {
    if (c.base(n)) return { id: c.id, role: 'base' };
    if (c.count?.(n)) return { id: c.id, role: 'count' };
  }
  return null;
}

/** Combinações usadas numa mensagem (descrições dos efeitos de uso: nome do poder ou do efeito). */
export function combosUsed(descriptions = []) {
  const ids = new Set();
  for (const d of descriptions) {
    const n = fold(d);
    const byPower = COMBOS.find(c => fold(c.power) === n);
    const k = byPower ? { id: byPower.id, role: 'base' } : comboKind(d);
    if (k?.role === 'base') ids.add(k.id);
  }
  return [...ids];
}

/** O item é um ataque desarmado? */
export const isUnarmed = item => item?.type === 'arma' && fold(item?.name).includes('desarmad');

/* ---------- contagem ---------- */

/**
 * Contagem que vale agora contra um oponente. `entry`: { count, lastRound }. Em combate, zera se passou
 * uma rodada inteira sem acerto (última na rodada r, agora r + 2 ou depois). Fora de combate, fica até a cena mudar.
 */
export function comboCount(entry, round = 0) {
  const count = Math.max(0, Number(entry?.count) || 0);
  const last = Number(entry?.lastRound) || 0;
  if (!count) return 0;
  if (round > 0 && last > 0 && round - last > 1) return 0;
  return count;
}

/** Contagem depois de acertar com a Combinação `id`. Devolve a entrada nova. */
export function comboHit(entry, id, { round = 0, mestre = false } = {}) {
  const current = comboCount(entry, round);
  const kinds = current ? [...(entry?.kinds ?? [])] : [];
  const gain = mestre && !kinds.includes(id) ? 2 : 1;
  if (!kinds.includes(id)) kinds.push(id);
  return { count: current + gain, lastRound: round, kinds };
}

/** Já usou esta Combinação nesta rodada? `used`: { roundKey, ids }. */
export const usedThisRound = (used, id, roundKey) => !!roundKey && used?.roundKey === roundKey && (used.ids ?? []).includes(id);

/** Marca o uso. */
export function markUsed(used, ids, roundKey) {
  if (!roundKey) return used ?? null;
  const prev = used?.roundKey === roundKey ? used.ids ?? [] : [];
  return { roundKey, ids: [...new Set([...prev, ...ids])] };
}

/* ---------- janela de ataque ---------- */

/**
 * O que fazer com o efeito de uso de uma Combinação na janela.
 * ctx: { role, unarmed, used (já usada na rodada), count (contagem contra o alvo), reaction }
 * @returns {{check?:boolean, disable?:boolean, value?:number, note?:string}|null}
 */
export function comboDecide(id, ctx = {}) {
  const c = COMBO_BY_ID[id];
  if (!c) return null;
  const { role = 'base', unarmed = true, used = false, count = 0 } = ctx;
  if (role === 'count') return { value: 0 };
  if (!c.reaction && !unarmed) return { check: false, disable: true, note: `${c.power}: só com ataques desarmados.` };
  if (used) return { check: false, disable: true, note: `${c.power}: já usada nesta rodada.` };
  return { note: c.hint(count) };
}

/* ---------- duração: até o fim do seu próximo turno ---------- */

/** Até quando vale, a partir do turno atual. `turn` é o índice do turno do personagem na rodada. */
export const untilNextTurnEnd = ({ combat, round, turn }) => (combat ? { combat, round: (Number(round) || 0) + 1, turn: Number(turn) || 0 } : null);

/** Já acabou? (outro combate, rodada depois da marcada ou o turno marcado já passou) */
export function expired(until, { combat, round, turn }) {
  if (!until) return false;
  if (!combat || combat !== until.combat) return true;
  const r = Number(round) || 0;
  return r > until.round || (r === until.round && (Number(turn) || 0) > until.turn);
}
