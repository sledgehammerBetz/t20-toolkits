/**
 * Painel Aparência: modo claro/escuro, tamanho, cor (19 presets do Figma ou a Minha paleta) e cabeçalho (o desenho
 * da cor, outro desenho ou uma imagem). Escolha de cada usuário; aplica na hora em todas as janelas abertas
 * (paintTheme), sem redesenhar nenhuma.
 */
import { escapeHtml } from '../core/t20.js';
import {
  TOOLKIT_PRESETS, PRESET_GROUPS, MY_PRESET, getToolkitPreset, setToolkitPreset, getMyPalette, presetDrawing, getToolkitTheme,
  getToolkitThemeChoice, setToolkitTheme, themeClasses, themeAttrs, paintTheme, TOOLKIT_SCALES, getToolkitScale, setToolkitScale, paintScale
} from './theme-controller.js';
import { PALETTES } from './cores.js';
import { HEADER_CHOICES, getHeader, headerBgHTML, headerLabel, setHeaderDrawing } from './cabecalho.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

const MODES = [
  { id: 'light', label: 'Claro', ico: 'sun' },
  { id: 'dark', label: 'Escuro', ico: 'moon' },
  { id: 'foundry', label: 'Seguir o Foundry', ico: 'dice' }
];
const icoHTML = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;

/** Amostra de uma cor (fundo, destaque e dourado); light-dark() acompanha o modo da janela. */
export function swatchColors(id, keys = ['bg-window', 'accent', 'gold']) {
  if (id === MY_PRESET) return keys.map(k => `var(--t20-minha-${k})`);
  return keys.map(k => `light-dark(${PALETTES[id].light[k]}, ${PALETTES[id].dark[k]})`);
}
const swatchHTML = id => `<span class="t20tk-ap-swatch" aria-hidden="true">${swatchColors(id).map(c => `<i style="background:${c}"></i>`).join('')}</span>`;

const presetHTML = (p, current) => `<button type="button" class="t20tk-ap-preset" data-action="preset" data-t20-preset="${p.id}" aria-pressed="${p.id === current}">
    ${swatchHTML(p.id)}<span class="t20tk-ap-name">${escapeHtml(p.label)}</span></button>`;

function drawingHTML(choice, current) {
  const art = choice.id === 'cor' ? icoHTML('palette') : choice.id === 'nenhum' ? icoHTML('x') : `<span class="t20tk-desenho" data-desenho="${choice.id}"></span>`;
  return `<button type="button" class="t20tk-ap-drawing" data-action="drawing" data-t20-drawing="${choice.id}" aria-pressed="${choice.id === current}">
      <span class="t20tk-ap-thumb" aria-hidden="true">${art}</span><span>${escapeHtml(choice.label)}</span></button>`;
}

/** Figma "Sobreposição / Aparência" (129:1806; com os desenhos abertos, 496:40502). O tamanho da interface só existe no código. */
export function appearanceHTML({
  preset = getToolkitPreset(), theme = getToolkitTheme(), mode = getToolkitThemeChoice() || 'foundry', scale = getToolkitScale(),
  palette = getMyPalette(), header = getHeader(), open = false
} = {}) {
  const groups = PRESET_GROUPS.map(g => `<h4 id="t20tk-ap-${g.id}">${g.label}</h4>
    <div class="t20tk-ap-grid" role="group" aria-labelledby="t20tk-ap-${g.id}">${TOOLKIT_PRESETS.filter(p => p.group === g.id).map(p => presetHTML(p, preset)).join('')}</div>`).join('');
  const drawing = header.imagem ? 'imagem' : header.desenho;
  return `<div class="t20tk-shell t20tk-appearance ${themeClasses(theme)}" ${themeAttrs(theme, preset)}>
    <h2 class="t20tk-ap-title">${icoHTML('palette')}Aparência</h2>
    <h3>Modo</h3>
    <div class="t20tk-ap-modes" role="group" aria-label="Modo">${MODES.map(m => `<button type="button" data-action="mode" data-t20-mode="${m.id}" aria-pressed="${m.id === mode}">${icoHTML(m.ico)}${m.label}</button>`).join('')}</div>
    <h3>Tamanho da interface</h3>
    <div class="t20tk-ap-modes t20tk-ap-scales" role="group" aria-label="Tamanho da interface">${TOOLKIT_SCALES.map(s => `<button type="button" data-action="scale" data-t20-scale="${s.id}" aria-pressed="${s.id === scale}">${s.label}</button>`).join('')}</div>
    <h3>Cor</h3>
    ${groups}
    <h4>A sua</h4>
    <div class="t20tk-ap-mine">
      ${presetHTML({ id: MY_PRESET, label: 'Minha paleta' }, preset)}
      <button type="button" class="t20tk-ap-edit" data-action="palette">${icoHTML('pencil')}<span>${palette ? 'Editar' : 'Montar com as minhas cores'}</span></button>
    </div>
    <h3>Desenho do cabeçalho</h3>
    <div class="t20tk-ap-header">
      <span class="t20tk-ap-preview">${headerBgHTML({ drawing: presetDrawing(preset, palette), header })}</span>
      <button type="button" data-action="drawings" aria-expanded="${open}" aria-controls="t20tk-ap-drawings"><span>Desenho: <span data-t20-drawing-label>${escapeHtml(headerLabel(header))}</span></span><span aria-hidden="true">${open ? '▴' : '▾'}</span></button>
      <button type="button" data-action="image">${icoHTML(header.imagem ? 'pencil' : 'plus')}Usar uma imagem minha</button>
    </div>
    <div class="t20tk-ap-drawings" id="t20tk-ap-drawings" role="group" aria-label="Desenhos do cabeçalho"${open ? '' : ' hidden'}>${HEADER_CHOICES.map(c => drawingHTML(c, drawing)).join('')}</div>
    <p class="t20tk-ap-hint">${icoHTML('eye')}Vale para todas as suas janelas. Cada cor já traz um desenho; abra "Desenho" para trocar só o cabeçalho. A escolha fica salva por usuário.</p>
  </div>`;
}

export class AppearanceApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-appearance',
    classes: ['t20tk-app', 't20tk-appearance-app'],
    tag: 'section',
    window: { title: 'Aparência do T20 Toolkit', icon: 'fa-solid fa-palette', resizable: true },
    position: { width: 720, height: 'auto' },
    actions: {
      preset: AppearanceApp.#onPreset,
      mode: AppearanceApp.#onMode,
      scale: AppearanceApp.#onScale,
      palette: AppearanceApp.#onPalette,
      drawings: AppearanceApp.#onDrawings,
      drawing: AppearanceApp.#onDrawing,
      image: AppearanceApp.#onImage
    }
  };

  /** Personagem da janela que abriu o painel: pode ganhar uma imagem só dele. */
  actor = null;
  #open = false;

  async _renderHTML() { return appearanceHTML({ open: this.#open }); }
  _replaceHTML(result, content) { content.innerHTML = result; }

  static async #onPreset(event, target) {
    const id = target.dataset.t20Preset;
    if (id === MY_PRESET && !getMyPalette()) return AppearanceApp.#onPalette.call(this);
    await setToolkitPreset(id);
    paintTheme(getToolkitTheme());
  }

  static async #onScale(event, target) {
    await setToolkitScale(target.dataset.t20Scale);
    paintScale(target.dataset.t20Scale);
  }

  static async #onMode(event, target) {
    await setToolkitTheme(target.dataset.t20Mode);
    paintTheme(getToolkitTheme());
  }

  static async #onPalette() {
    const { openPalette } = await import('./paleta-app.js');
    return openPalette({ actor: this.actor });
  }

  static #onDrawings(event, target) {
    this.#open = !this.#open;
    target.setAttribute('aria-expanded', String(this.#open));
    target.lastElementChild.textContent = this.#open ? '▴' : '▾';
    this.element.querySelector('.t20tk-ap-drawings').hidden = !this.#open;
  }

  static async #onDrawing(event, target) {
    await setHeaderDrawing(target.dataset.t20Drawing);
    paintTheme(getToolkitTheme());
  }

  static async #onImage() {
    const { openHeaderImage } = await import('./cabecalho-app.js');
    return openHeaderImage({ actor: this.actor });
  }
}

let panel = null;
export async function openAppearancePanel({ actor = null } = {}) {
  if (!panel?.rendered) panel = new AppearanceApp();
  panel.actor = actor;
  if (panel.rendered) { panel.bringToFront?.(); return panel; }
  await panel.render({ force: true });
  return panel;
}
/** Redesenha o painel, se estiver aberto (a Minha paleta e a imagem mudam os textos dos botões). */
export const refreshAppearancePanel = () => { if (panel?.rendered) panel.render(); };
