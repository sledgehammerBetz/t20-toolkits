/**
 * Origem dos poderes na ficha: uma etiqueta "3º · Ladino" ao lado de cada poder que o Planejador pôs na ficha,
 * com o nível, a classe e a fonte (Diferentão, Alma Livre…) na dica. Lê só flags que o Planejador já grava:
 * `flags.t20-toolkit.plannerLevel` no item, `flags.t20-toolkit.via` (poder de outra classe) e o histórico
 * `flags.t20-toolkit.history.<nível>` no personagem. Não muda nada na ficha.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';

/** Texto e dica da etiqueta. Null se o item não veio do Planejador. */
export function originTag(itemFlags = {}, history = {}) {
  const level = Number(itemFlags?.plannerLevel);
  if (!level) return null;
  const h = history?.[level] ?? {};
  const cls = h.cls ? `${h.cls}${h.classLevel ? ` ${h.classLevel}` : ''}` : '';
  const via = itemFlags?.via;
  const viaText = via ? (typeof via === 'string' ? via : via.label ?? via.source ?? '') : '';
  const text = `${level}º${h.cls ? ` · ${h.cls}` : ''}`;
  const tip = [
    h.creation ? 'Criação do personagem (1º nível)' : `Ganho no ${level}º nível${cls ? ` (${cls})` : ''}`,
    viaText ? `por ${viaText}` : ''
  ].filter(Boolean).join(', ');
  return { text, tip, level };
}

const TYPES = new Set(['poder', 'magia']);

export function decorateSheet(app, html) {
  const actor = app?.actor ?? app?.document;
  if (actor?.documentName !== 'Actor' || actor.type !== 'character') return;
  const root = html instanceof HTMLElement ? html : html?.[0] ?? app?.element?.[0] ?? app?.element;
  if (!root?.querySelectorAll) return;
  if (root.matches?.('.t20tk-ficha') || root.querySelector('.t20tk-ficha')) return; // a ficha modular já mostra o nível
  const history = actor.getFlag?.(MODULE_ID, 'history') ?? {};
  for (const li of root.querySelectorAll('li.item[data-item-id]')) {
    if (li.querySelector('.t20tk-origin-tag')) continue;
    const item = actor.items.get(li.dataset.itemId);
    if (!item || !TYPES.has(item.type)) continue;
    const tag = originTag(item.flags?.[MODULE_ID] ?? {}, history);
    if (!tag) continue;
    const name = li.querySelector('.item-name') ?? li;
    const span = document.createElement('span');
    span.className = 't20tk-origin-tag';
    span.dataset.tooltip = tag.tip;
    span.setAttribute('aria-label', tag.tip);
    span.innerHTML = escapeHtml(tag.text);
    (name.querySelector('label, h4') ?? name).after(span);
  }
}

export function registerOriginTagSetting() {
  game.settings.register(MODULE_ID, 'powerOriginTags', {
    name: 'Origem dos poderes na ficha',
    hint: 'Mostra ao lado de cada poder e magia que o Planejador pôs na ficha o nível e a classe em que foi ganho (passe o mouse para ver a fonte).',
    scope: 'client', config: true, type: Boolean, default: true
  });
}

export function installOriginTags() {
  const enabled = () => { try { return game.settings.get(MODULE_ID, 'powerOriginTags') !== false; } catch { return true; } };
  Hooks.on('renderActorSheet', (app, html) => { if (enabled()) decorateSheet(app, html); });
}
