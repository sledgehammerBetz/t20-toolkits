/**
 * Janela Minha paleta (Figma "Sobreposição / Minha paleta", 506:12738): o usuário escolhe o fundo e o destaque; cores.js
 * calcula as outras 13 para o claro e o escuro, sempre dentro do contraste. Só ele vê.
 */
import { escapeHtml } from '../core/t20.js';
import {
  PALETTES, PALETTE_STARTS, SAMPLE_PALETTE, TOKENS, paletteFrom, paletteTokens, accentShift, normalizeHex, hexToHsv, hsvToHex, pickColors
} from './cores.js';
import { getToolkitTheme, getToolkitPreset, getMyPalette, setMyPalette, themeClasses, themeAttrs, paintTheme } from './theme-controller.js';
import { getHeader, pickImage, readPixels } from './cabecalho.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const icoHTML = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;
const ROLES = [{ id: 'bg', label: 'Fundo' }, { id: 'accent', label: 'Destaque' }];
const MODES = [{ id: 'dark', label: 'No escuro' }, { id: 'light', label: 'No claro' }];

const startHTML = s => {
  const color = k => `light-dark(${PALETTES[s.id].light[k]}, ${PALETTES[s.id].dark[k]})`;
  return `<button type="button" data-action="start" data-start="${s.id}"><span class="t20tk-ap-swatch" aria-hidden="true"><i style="background:${color('bg-window')}"></i><i style="background:${color('accent')}"></i></span>${escapeHtml(s.label)}</button>`;
};

export function paletteHTML({ palette, name = 'Personagem', theme = getToolkitTheme(), preset = getToolkitPreset() }) {
  return `<div class="t20tk-shell t20tk-appearance t20tk-paleta ${themeClasses(theme)}" ${themeAttrs(theme, preset)}>
    <h2 class="t20tk-ap-title">${icoHTML('palette')}Minha paleta</h2>
    <h3>Começar de</h3>
    <div class="t20tk-pa-starts" role="group" aria-label="Começar de">${PALETTE_STARTS.map(startHTML).join('')}<button type="button" data-action="fromImage">${icoHTML('palette')}Minha imagem</button></div>
    <div class="t20tk-pa-build">
      <div class="t20tk-pa-pick">
        <div class="t20tk-pa-roles" role="group" aria-label="Cor que você está mudando">${ROLES.map(r => `<button type="button" data-action="role" data-role="${r.id}"><i aria-hidden="true"></i><span><b>${r.label}</b><small></small></span></button>`).join('')}</div>
        <div class="t20tk-pa-square" role="slider" tabindex="0" aria-label="Saturação e brilho: setas mudam a cor" aria-valuemin="0" aria-valuemax="100"><i aria-hidden="true"></i></div>
        <input type="range" class="t20tk-pa-hue" min="0" max="359" step="1" aria-label="Matiz">
        <label class="t20tk-pa-code">Código da cor <input type="text" maxlength="7" spellcheck="false" autocomplete="off" value="${escapeHtml(palette.accent)}"></label>
      </div>
      <div class="t20tk-pa-previews" aria-hidden="true">${MODES.map(m => `<div class="t20tk-pa-preview" data-preview="${m.id}">
        <p><b>${escapeHtml(name)}</b><small>${m.label}</small></p><p>Ataque Especial: +4 no ataque ou +1 dado de dano.</p>
        <p class="t20tk-pa-btns"><span class="is-primary">Usar</span><span class="is-on">Escolhido</span><span>Cancelar</span></p></div>`).join('')}</div>
    </div>
    <p class="t20tk-pa-ok" role="status">${icoHTML('check')}<span></span></p>
    <p class="t20tk-pa-note">Você escolhe duas cores; o Toolkit calcula as outras para o claro e o escuro. Só você vê esta paleta.</p>
    <div class="t20tk-pa-actions"><button type="button" class="is-primary" data-action="save">Usar esta paleta</button><button type="button" data-action="cancel">Cancelar</button></div>
  </div>`;
}

/** "Textos, botões e bordas passam no contraste. O destaque escureceu um pouco no modo claro." */
export function shiftText(shift) {
  const parts = [['dark', 'escuro'], ['light', 'claro']].filter(([m]) => shift[m]).map(([m, label]) => `${shift[m]} um pouco no modo ${label}`);
  return `Textos, botões e bordas passam no contraste.${parts.length ? ` O destaque ${parts.join(' e ')}.` : ''}`;
}

export class PaletteApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-minha-paleta',
    classes: ['t20tk-app', 't20tk-appearance-app'],
    tag: 'section',
    window: { title: 'Minha paleta', icon: 'fa-solid fa-palette', resizable: false },
    position: { width: 720, height: 'auto' },
    actions: {
      start: PaletteApp.#onStart, fromImage: PaletteApp.#onFromImage, role: PaletteApp.#onRole,
      save: PaletteApp.#onSave, cancel: PaletteApp.#onCancel
    }
  };

  constructor({ palette, actor = null, image = null, ...options } = {}) {
    super(options);
    this.palette = { ...(palette ?? getMyPalette() ?? SAMPLE_PALETTE) };
    this.actor = actor;
    this.image = image;
  }

  role = 'accent';
  hsv = [0, 0, 0];

  async _renderHTML() { return paletteHTML({ palette: this.palette, name: this.actor?.name }); }
  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const q = s => this.element.querySelector(s);
    const square = q('.t20tk-pa-square');
    const drag = ev => {
      const box = square.getBoundingClientRect();
      const at = (v, size) => Math.min(100, Math.max(0, v / size * 100));
      this.#pick([this.hsv[0], at(ev.clientX - box.left, box.width), 100 - at(ev.clientY - box.top, box.height)]);
    };
    square.addEventListener('pointerdown', ev => { square.setPointerCapture(ev.pointerId); drag(ev); });
    square.addEventListener('pointermove', ev => { if (square.hasPointerCapture(ev.pointerId)) drag(ev); });
    square.addEventListener('keydown', ev => {
      const step = ev.shiftKey ? 10 : 2;
      const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[ev.key] ?? [];
      if (dx === undefined) return;
      ev.preventDefault();
      const [h, s, v] = this.hsv;
      this.#pick([h, Math.min(100, Math.max(0, s + dx)), Math.min(100, Math.max(0, v + dy))]);
    });
    q('.t20tk-pa-hue').addEventListener('input', ev => this.#pick([Number(ev.target.value), this.hsv[1], this.hsv[2]]));
    const code = q('.t20tk-pa-code input');
    code.addEventListener('input', () => { const hex = normalizeHex(code.value); code.setAttribute('aria-invalid', String(!hex)); if (hex) this.#set(hex, { typing: true }); });
    code.addEventListener('change', () => this.#paint());
    this.#load();
  }

  /** Começa a mexer na cor do papel escolhido (Fundo ou Destaque). */
  #load() { this.hsv = hexToHsv(this.palette[this.role]); this.#paint(); }

  #pick(hsv) { this.hsv = hsv; this.#set(hsvToHex(...hsv), { keep: true }); }

  /** `keep`: a cor veio do quadro ou do matiz (cinza e preto não guardam o matiz, então não recalcula a posição). */
  #set(hex, { keep = false, typing = false } = {}) {
    // Mexer no fundo solta a paleta do ponto de partida; mexer só no destaque mantém os fundos dele.
    if (this.role === 'bg' && hex !== this.palette.bg) this.palette.base = null;
    this.palette[this.role] = hex;
    if (!keep) this.hsv = hexToHsv(hex);
    this.#paint({ typing });
  }

  #paint({ typing = false } = {}) {
    const root = this.element;
    const [h, s, v] = this.hsv;
    const tokens = paletteTokens(this.palette);
    for (const btn of root.querySelectorAll('[data-role]')) {
      const hex = this.palette[btn.dataset.role];
      btn.setAttribute('aria-pressed', String(btn.dataset.role === this.role));
      btn.querySelector('i').style.background = hex;
      btn.querySelector('small').textContent = hex.toUpperCase();
    }
    const square = root.querySelector('.t20tk-pa-square');
    square.style.setProperty('--hue', hsvToHex(h, 100, 100));
    square.style.setProperty('--x', `${s}%`);
    square.style.setProperty('--y', `${100 - v}%`);
    square.setAttribute('aria-valuenow', String(Math.round(s)));
    square.setAttribute('aria-valuetext', `Saturação ${Math.round(s)}%, brilho ${Math.round(v)}%`);
    root.querySelector('.t20tk-pa-hue').value = String(Math.round(h) % 360);
    if (!typing) {
      const code = root.querySelector('.t20tk-pa-code input');
      code.value = this.palette[this.role].toUpperCase();
      code.removeAttribute('aria-invalid');
    }
    for (const box of root.querySelectorAll('[data-preview]')) for (const k of TOKENS) box.style.setProperty(`--t20-${k}`, tokens[box.dataset.preview][k]);
    root.querySelector('.t20tk-pa-ok span').textContent = shiftText(accentShift(this.palette, tokens));
  }

  static #onStart(event, target) { this.palette = paletteFrom(target.dataset.start); this.#load(); }
  static #onRole(event, target) { this.role = target.dataset.role; this.#load(); }
  static #onCancel() { return this.close(); }

  static async #onFromImage() {
    const header = getHeader();
    const src = this.image ?? header.personagens[this.actor?.id]?.src ?? header.imagem?.src ?? await pickImage();
    if (!src) return;
    const data = await readPixels(src);
    const colors = data ? pickColors(data) : null;
    if (!this.rendered) return;
    if (!colors) return ui.notifications.warn('Não deu para ler as cores desta imagem. Se ela é de outro site, envie o arquivo para o Foundry.');
    this.palette = { bg: colors.bg, accent: colors.accent ?? this.palette.accent, base: null };
    this.#load();
  }

  static async #onSave() {
    await setMyPalette(this.palette);
    paintTheme(getToolkitTheme());
    const { refreshAppearancePanel } = await import('./appearance-app.js');
    refreshAppearancePanel();
    return this.close();
  }
}

let current = null;
/** Abre a Minha paleta. `image`: endereço da imagem usada em "Minha imagem" (vem do Cabeçalho próprio). */
export async function openPalette({ actor = null, image = null } = {}) {
  if (current?.rendered) { current.actor = actor; current.image = image ?? current.image; current.bringToFront(); return current; }
  current = new PaletteApp({ actor, image });
  await current.render({ force: true });
  return current;
}
