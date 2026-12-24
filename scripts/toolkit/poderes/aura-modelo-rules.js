/**
 * Modelo de Aura — regras puras (sem Foundry).
 * Qualquer efeito ativo de uma ficha vira aura: o mestre dá um raio (em metros) e quem é afetado (aliados,
 * inimigos ou todos). Enquanto o efeito está ligado, as mesmas mudanças vão para quem está dentro do raio;
 * o dono já tem o próprio efeito. Mesma aura (mesmo nome) de duas fontes não acumula: vale uma cópia.
 */
import { fold } from '../core/t20.js';
import { isEnemy } from './aura-rules.js';

export const FLAG = 'auraModelo';
export const WHO = Object.freeze({ aliados: 'Aliados', inimigos: 'Inimigos', todos: 'Todos' });

/**
 * Configuração lida da flag. Raio 0 (ou inválido) = não é aura. `outros`: mudanças só para quem está em volta (o dono
 * fica sem elas); sem isso, os outros recebem as do próprio efeito.
 */
export function modelConfig(raw) {
  const radius = Math.max(0, Number(raw?.radius) || 0);
  const who = Object.hasOwn(WHO, raw?.who) ? raw.who : 'aliados';
  const outros = Array.isArray(raw?.outros) && raw.outros.length ? raw.outros.map(c => ({ key: String(c.key), mode: Number(c.mode) || 2, value: String(c.value), priority: null })) : null;
  return { radius, who, enabled: radius > 0, outros };
}

/** O token alvo entra nesta aura pela disposição? */
export function affects(who, sourceDisposition, targetDisposition) {
  if (who === 'todos') return true;
  if (who === 'inimigos') return isEnemy(sourceDisposition, targetDisposition);
  return Number(sourceDisposition) === Number(targetDisposition);
}

/**
 * Quem recebe qual aura.
 * @param {Array<{id, token, disposition, radius, who, name}>} sources  uma entrada por efeito-aura ligado
 * @param {Array<{id, disposition}>} tokens
 * @param {(a, b) => number} dist  distância em metros entre dois ids de token
 * @returns {Map<string, Array<source>>} token → fontes (uma por nome de aura, a primeira que alcança)
 */
export function planModels(sources, tokens, dist) {
  const out = new Map();
  for (const t of tokens) {
    const seen = new Set();
    const list = [];
    for (const s of sources) {
      if (s.token === t.id || !affects(s.who, s.disposition, t.disposition) || dist(s.token, t.id) > s.radius) continue;
      const key = fold(s.name);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(s);
    }
    if (list.length) out.set(t.id, list);
  }
  return out;
}

/** Assinatura das mudanças (recria a cópia quando a fonte muda). */
export const changesSig = changes => JSON.stringify((changes ?? []).map(c => [c.key, Number(c.mode), String(c.value)]));
