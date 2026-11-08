/**
 * Painel Aparência: preset de cores (10, do Figma) e modo claro/escuro do Toolkit. Escolha de cada usuário;
 * aplica na hora em todas as janelas abertas (paintTheme), sem redesenhar nenhuma.
 */
import { escapeHtml } from '../core/t20.js';
import {
  TOOLKIT_PRESETS, getToolkitPreset, setToolkitPreset, getToolkitTheme, getToolkitThemeChoice, setToolkitTheme,
  themeClasses, themeAttrs, paintTheme
} from './theme-controller.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

const MODES = [
  { id: 'foundry', label: 'Seguir o Foundry', icon: 'fa-solid fa-circle-half-stroke' },
  { id: 'light', label: 'Claro', icon: 'fa-solid fa-sun' },
  { id: 'dark', label: 'Escuro', icon: 'fa-solid fa-moon' }
];

export function appearanceHTML({ preset = getToolkitPreset(), theme = getToolkitTheme(), mode = getToolkitThemeChoice() || 'foundry' } = {}) {
  const swatch = p => `<button type="button" class="t20tk-ap-preset" data-action="preset" data-t20-preset="${p.id}" aria-pressed="${p.id === preset}" title="${escapeHtml(p.label)}">
      <span class="t20tk-ap-swatch" aria-hidden="true">${p.swatch.map(c => `<i style="background:${c}"></i>`).join('')}</span>
      <span class="t20tk-ap-name">${escapeHtml(p.label)}</span></button>`;
  const group = (g, title) => `<h3>${title}</h3><div class="t20tk-ap-grid">${TOOLKIT_PRESETS.filter(p => p.group === g).map(swatch).join('')}</div>`;
  return `<div class="t20tk-shell t20tk-appearance ${themeClasses(theme)}" ${themeAttrs(theme, preset)}>
    <p class="t20tk-ap-hint">Só para você: não muda o que os outros jogadores veem.</p>
    <h3>Modo</h3>
    <div class="t20tk-ap-modes" role="group" aria-label="Modo">${MODES.map(m => `<button type="button" data-action="mode" data-t20-mode="${m.id}" aria-pressed="${m.id === mode}"><i class="${m.icon}" inert></i> ${m.label}</button>`).join('')}</div>
    ${group('base', 'Cores')}
    ${group('aventura', 'Aventuras')}
  </div>`;
}

export class AppearanceApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-appearance',
    classes: ['t20tk-app', 't20tk-appearance-app'],
    tag: 'section',
    window: { title: 'Aparência do T20 Toolkit', icon: 'fa-solid fa-palette', resizable: false },
    position: { width: 460, height: 'auto' },
    actions: {
      preset: AppearanceApp.#onPreset,
      mode: AppearanceApp.#onMode
    }
  };

  async _renderHTML() { return appearanceHTML(); }
  _replaceHTML(result, content) { content.innerHTML = result; }

  static async #onPreset(event, target) {
    await setToolkitPreset(target.dataset.t20Preset);
    paintTheme(getToolkitTheme());
  }

  static async #onMode(event, target) {
    await setToolkitTheme(target.dataset.t20Mode);
    paintTheme(getToolkitTheme());
  }
}

let panel = null;
export async function openAppearancePanel() {
  if (panel?.rendered) { panel.bringToFront?.(); return panel; }
  panel = new AppearanceApp();
  await panel.render({ force: true });
  return panel;
}
