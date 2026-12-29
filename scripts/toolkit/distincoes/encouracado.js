/**
 * Encouraçado e Encastelado (JdA, poderes de combate): crescem com os outros poderes que pedem Encouraçado.
 * O que falta entra na ficha depois que o Foundry soma os efeitos ativos e antes de o sistema fazer as contas, como no
 * acúmulo de itens (combate/acumulo-actions.js). Nada é gravado: tirar a armadura ou o poder refaz a conta.
 */
import { fold } from '../core/t20.js';
import { effectItem } from '../combate/acumulo-actions.js';
import { missingTo } from './calculados-rules.js';
import { wearsHeavy } from './calculados-actions.js';

const DEF = 'system.attributes.defesa.bonus', RD = 'system.tracos.resistencias.dano.bonus';
const sumOf = (effects, key) => effects.flatMap(e => e.changes ?? []).filter(c => c.key === key).reduce((n, c) => n + (Number(c.value) || 0), 0);

/**
 * De armadura pesada, Encouraçado dá +2 na Defesa e mais +2 por outro poder que o tenha como pré-requisito; Encastelado dá RD 2 e mais +1 por outro. Os itens trazem só parte disso:
 * Fanático e Inexpugnável somam o +2 deles, Encastelado não, e a RD fica sempre em 2. Devolve { chave: quanto falta }.
 * @param {{ name: string, requires: boolean, off?: boolean, effects: object[] }[]} powers  poderes da ficha, com os efeitos
 *   ativos, se pedem Encouraçado e se o efeito foi desligado ou apagado
 * @param {object[]} loose  efeitos ativos sem item (o "Encouraçado +2" que a mesa somou à mão conta)
 */
export function encouracadoMissing(powers = [], loose = []) {
  const seen = new Set();
  const list = powers.filter(p => !seen.has(fold(p.name)) && seen.add(fold(p.name)));
  const base = list.find(p => fold(p.name) === 'encouracado');
  if (!base) return {};
  const others = list.filter(p => p.requires && p !== base);
  const out = {};
  if (sumOf(base.effects, DEF)) {
    const has = [base, ...others].reduce((n, p) => n + sumOf(p.effects, DEF), 0) + sumOf(loose.filter(e => fold(e.name).startsWith('encouracado')), DEF);
    out[DEF] = missingTo(2 + 2 * others.length, has);
  }
  const castle = others.find(p => fold(p.name) === 'encastelado');
  if (castle && !castle.off) out[RD] = missingTo(1 + others.length, sumOf(castle.effects, RD));
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

/** O texto do poder pede Encouraçado? */
export const requiresEncouracado = html => /pre-?\s?requis+itos?\s*:[^.]*\bencouracado\b/.test(fold(String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&ccedil;/g, 'ç').replace(/&eacute;/g, 'é').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' '));

/** Soma na ficha preparada o que falta. Devolve { chave: valor somado }. */
export function applyEncouracado(actor) {
  const powers = [...(actor?.items ?? [])].filter(i => i.type === 'poder');
  if (!powers.some(i => fold(i.name) === 'encouracado') || !wearsHeavy(actor)) return {};
  const all = [...(actor.allApplicableEffects?.() ?? actor.effects ?? [])].map(e => ({ name: e.name, changes: e.changes, active: e.active, item: effectItem(actor, e) }));
  const missing = encouracadoMissing(powers.map(i => {
    const mine = all.filter(e => e.item?.id === i.id);
    // Sem o efeito na ficha (apagado ou desligado), a mesa já faz essa conta à mão: não somar por cima.
    return { name: i.name, requires: requiresEncouracado(i.system?.description?.value), off: !mine.some(e => e.active), effects: mine.filter(e => e.active) };
  }), all.filter(e => e.active && !e.item));
  for (const [key, value] of Object.entries(missing)) {
    const now = foundry.utils.getProperty(actor, key);
    if (Array.isArray(now)) now.push(String(value));
  }
  return missing;
}

export function installEncouracado() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.applyActiveEffects || proto.applyActiveEffects.t20tkEncouracado) return;
  const original = proto.applyActiveEffects;
  const wrapped = function (...args) {
    const out = original.apply(this, args);
    try { applyEncouracado(this); } catch (error) { console.error('[T20 Toolkit] Encouraçado:', error); }
    return out;
  };
  // Mantém a marca de quem já envolveu a função (acumulo-actions.js).
  proto.applyActiveEffects = Object.assign(wrapped, original, { t20tkEncouracado: true });
}
