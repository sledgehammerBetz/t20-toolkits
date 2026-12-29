/** Relógio de duração (Figma, Ficha): anel dividido em partes, com o que ainda falta aceso. */
import { escapeHtml } from '../core/t20.js';
import { ico } from './frame.js';

/** `left`/`total` em partes (rodadas, usos, dias). Acima de 12 partes o anel fica contínuo. `icon`: no meio, só no grande. */
export function clockRing({ left = 0, total = 1, icon = '', label = '' } = {}) {
  const t = Math.max(1, Math.floor(Number(total) || 1)), n = Math.max(0, Math.min(t, Math.ceil(Number(left) || 0)));
  const cuts = t > 12 ? 1 : t;
  return `<span class="t20tk-clock${icon ? ' is-big' : ''}${n <= 1 && t > 1 ? ' is-low' : ''}" role="img" aria-label="${escapeHtml(label || `${n} de ${t}`)}" style="--on:${(n / t * 360).toFixed(2)}deg;--cut:${(360 / cuts).toFixed(3)}deg;--gap:${cuts > 1 ? Math.min(14, 90 / cuts).toFixed(2) : 0}deg">${icon ? ico(icon) : ''}</span>`;
}
