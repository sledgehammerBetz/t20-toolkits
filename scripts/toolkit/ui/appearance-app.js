/**
 * Painel Aparência: preset de cores (10, do Figma) e modo claro/escuro do Toolkit. Escolha de cada usuário;
 * aplica na hora em todas as janelas abertas (paintTheme), sem redesenhar nenhuma.
 */
import { escapeHtml } from '../core/t20.js';
import {
  TOOLKIT_PRESETS, getToolkitPreset, setToolkitPreset, getToolkitTheme, getToolkitThemeChoice, setToolkitTheme,
  themeClasses, themeAttrs, paintTheme, TOOLKIT_SCALES, getToolkitScale, setToolkitScale, paintScale
} from './theme-controller.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

const MODES = [
  { id: 'light', label: 'Claro', ico: 'sun' },
  { id: 'dark', label: 'Escuro', ico: 'moon' },
  { id: 'foundry', label: 'Seguir o Foundry', ico: 'dice' }
];
const icoHTML = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;

/** Figma "Sobreposição / Aparência": modo (claro, escuro, Foundry), os 10 presets em duas colunas e o aviso. */
export function appearanceHTML({ preset = getToolkitPreset(), theme = getToolkitTheme(), mode = getToolkitThemeChoice() || 'foundry', scale = getToolkitScale() } = {}) {
  const dark = theme === 'dark';
  const swatch = p => `<button type="button" class="t20tk-ap-preset" data-action="preset" data-t20-preset="${p.id}" aria-pressed="${p.id === preset}" title="${escapeHtml(p.label)}">
      <span class="t20tk-ap-swatch" aria-hidden="true"><i style="background:${dark ? p.swatch[3] : p.swatch[1]}"></i><i style="background:${dark ? p.swatch[2] : p.swatch[0]}"></i></span>
      <span class="t20tk-ap-name">${escapeHtml(p.label)}</span></button>`;
  return `<div class="t20tk-shell t20tk-appearance ${themeClasses(theme)}" ${themeAttrs(theme, preset)}>
    <h2 class="t20tk-ap-title">${icoHTML('palette')}Aparência</h2>
    <h3>Modo</h3>
    <div class="t20tk-ap-modes" role="group" aria-label="Modo">${MODES.map(m => `<button type="button" data-action="mode" data-t20-mode="${m.id}" aria-pressed="${m.id === mode}">${icoHTML(m.ico)}${m.label}</button>`).join('')}</div>
    <h3>Tamanho da interface</h3>
    <div class="t20tk-ap-modes t20tk-ap-scales" role="group" aria-label="Tamanho da interface">${TOOLKIT_SCALES.map(s => `<button type="button" data-action="scale" data-t20-scale="${s.id}" aria-pressed="${s.id === scale}">${s.label}</button>`).join('')}</div>
    <h3>Preset (regra 60 · 30 · 10)</h3>
    <div class="t20tk-ap-grid">${TOOLKIT_PRESETS.map(swatch).join('')}</div>
    <p class="t20tk-ap-hint">${icoHTML('eye')}Só para você: vale para todas as janelas do Toolkit e não muda o que os outros jogadores veem.</p>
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
      mode: AppearanceApp.#onMode,
      scale: AppearanceApp.#onScale
    }
  };

  async _renderHTML() { return appearanceHTML(); }
  _replaceHTML(result, content) { content.innerHTML = result; }

  static async #onPreset(event, target) {
    await setToolkitPreset(target.dataset.t20Preset);
    paintTheme(getToolkitTheme());
  }

  static async #onScale(event, target) {
    await setToolkitScale(target.dataset.t20Scale);
    paintScale(target.dataset.t20Scale);
  }

  static async #onMode(event, target) {
    await setToolkitTheme(target.dataset.t20Mode);
    this.render(); // as amostras mudam de cor com o modo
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
