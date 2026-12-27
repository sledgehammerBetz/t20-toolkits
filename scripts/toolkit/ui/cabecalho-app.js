/**
 * Janela Cabeçalho próprio (Figma 496:41107): imagem do jogador no cabeçalho, com altura, aproximação e o véu que mantém
 * o nome legível. Vale para um personagem ou para todas as janelas, sempre só para este usuário.
 */
import { actorClasses, escapeHtml } from '../core/t20.js';
import { minVeil, paletteFrom, paletteTokens, pickColors } from './cores.js';
import {
  MY_PRESET, getToolkitTheme, getToolkitPreset, getMyPalette, setMyPalette, presetTokens, themeClasses, themeAttrs, paintTheme
} from './theme-controller.js';
import { ZOOM_MAX, getHeader, headerInner, normalizeImage, pickImage, readPixels, setHeader, withImage, withoutImage } from './cabecalho.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const icoHTML = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;

export const heightText = y => y < 40 ? 'Mais para cima' : y > 60 ? 'Mais para baixo' : 'No meio';

/** Paleta em uso com outro destaque: os fundos continuam os da cor atual. */
export function paletteWithAccent(accent, preset = getToolkitPreset(), palette = getMyPalette()) {
  const base = preset === MY_PRESET ? palette : paletteFrom(preset);
  return base ? { ...base, accent } : null;
}

const slider = (key, label, min, max, value) => `<label class="t20tk-ch-slider"><b>${label}</b><input type="range" data-adjust="${key}" min="${min}" max="${max}" step="1" value="${value}"><output></output></label>`;

export function headerImageHTML({ image, actor = null, subtitle = '', where, min, theme = getToolkitTheme(), preset = getToolkitPreset() }) {
  const name = actor?.name ?? 'T20 Toolkit';
  const option = (id, label, extra = '') => `<button type="button" data-action="where" data-where="${id}" aria-pressed="${where === id}"${extra}>${label}</button>`;
  return `<div class="t20tk-shell t20tk-appearance t20tk-cabecalho ${themeClasses(theme)}" ${themeAttrs(theme, preset)}>
    <h2 class="t20tk-ap-title">${icoHTML('pencil')}Cabeçalho próprio</h2>
    <div class="t20tk-ch-preview"><span class="t20tk-hero-bg is-image" aria-hidden="true">${headerInner({ image })}</span>
      <span class="t20tk-ch-medal" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase())}</span><span class="t20tk-ch-name"><b>${escapeHtml(name)}</b><small>${escapeHtml(subtitle)}</small></span></div>
    <div class="t20tk-ch-row"><button type="button" data-action="change">${icoHTML('scroll')}Trocar imagem</button><button type="button" data-action="remove">${icoHTML('x')}Tirar</button><small>Tamanho ideal: 1440 × 300</small></div>
    ${slider('y', 'Altura da imagem', 0, 100, image.y)}
    ${slider('zoom', 'Aproximar', 100, ZOOM_MAX, image.zoom)}
    ${slider('veil', 'Véu atrás do texto', min, 100, image.veil)}
    <p class="t20tk-pa-ok">${icoHTML('check')}<span>O texto continua fácil de ler com esta imagem.</span></p>
    <h3>Onde aparece</h3>
    <div class="t20tk-ch-where" role="group" aria-label="Onde aparece">${option('actor', actor ? 'Neste personagem' : 'Num personagem (abra pela ficha)', actor ? '' : ' disabled')}${option('all', 'Em todas as minhas janelas')}</div>
    <h3>Cor de destaque</h3>
    <div class="t20tk-ch-row" role="group" aria-label="Cor de destaque"><button type="button" data-action="color" data-color="preset" aria-pressed="true">A da cor atual</button><button type="button" data-action="color" data-color="image" aria-pressed="false">${icoHTML('palette')}Tirar da imagem</button><button type="button" data-action="palette">Montar paleta</button></div>
    <div class="t20tk-ch-colors" hidden>${[['pick', 'Escolhida'], ['dark', 'No escuro'], ['light', 'No claro']].map(([id, label]) => `<span><i data-color-of="${id}" aria-hidden="true"></i>${label}</span>`).join('')}<small>A cor clareia ou escurece sozinha até passar no contraste.</small></div>
    <div class="t20tk-pa-actions"><button type="button" class="is-primary" data-action="save">Salvar</button><button type="button" data-action="cancel">Cancelar</button></div>
  </div>`;
}

export class HeaderImageApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-cabecalho-proprio',
    classes: ['t20tk-app', 't20tk-appearance-app'],
    tag: 'section',
    window: { title: 'Cabeçalho próprio', icon: 'fa-solid fa-image', resizable: false },
    position: { width: 620, height: 'auto' },
    actions: {
      change: HeaderImageApp.#onChange, remove: HeaderImageApp.#onRemove, where: HeaderImageApp.#onWhere, color: HeaderImageApp.#onColor,
      palette: HeaderImageApp.#onPalette, save: HeaderImageApp.#onSave, cancel: HeaderImageApp.#onCancel
    }
  };

  constructor({ image, actor = null, where = 'all', ...options }) {
    super(options);
    this.min = minVeil(presetTokens());
    this.image = normalizeImage(image);
    this.image.veil = Math.max(this.min, this.image.veil);
    this.actor = actor;
    this.where = where;
  }

  /** Destaque tirado da imagem, quando escolhido. */
  accent = null;

  async _renderHTML() {
    const s = this.actor?.system?.detalhes ?? {};
    const classes = actorClasses(this.actor).map(c => `${c.name} ${c.level}`).join(' / ');
    return headerImageHTML({ image: this.image, actor: this.actor, subtitle: [classes, s.divindade].filter(Boolean).join(' · '), where: this.where, min: this.min });
  }
  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender(context, options) {
    super._onRender?.(context, options);
    for (const input of this.element.querySelectorAll('[data-adjust]')) {
      input.addEventListener('input', () => { this.image[input.dataset.adjust] = Number(input.value); this.#paint(); });
    }
    this.#paint();
  }

  #paint() {
    const root = this.element;
    root.querySelector('.t20tk-ch-preview .t20tk-hero-bg').innerHTML = headerInner({ image: this.image });
    const text = { y: heightText(this.image.y), zoom: `${this.image.zoom}%`, veil: `${this.image.veil}%${this.image.veil === this.min ? ' (mínimo)' : ''}` };
    for (const input of root.querySelectorAll('[data-adjust]')) {
      input.setAttribute('aria-valuetext', text[input.dataset.adjust]);
      input.nextElementSibling.textContent = text[input.dataset.adjust];
    }
    for (const b of root.querySelectorAll('[data-where]')) b.setAttribute('aria-pressed', String(b.dataset.where === this.where));
    for (const b of root.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', String((b.dataset.color === 'image') === !!this.accent));
    root.querySelector('.t20tk-ch-colors').hidden = !this.accent;
    if (!this.accent) return;
    const tokens = paletteTokens(paletteWithAccent(this.accent) ?? { bg: this.accent, accent: this.accent, base: null });
    const colors = { pick: this.accent, dark: tokens.dark.accent, light: tokens.light.accent };
    for (const i of root.querySelectorAll('[data-color-of]')) i.style.background = colors[i.dataset.colorOf];
  }

  static async #onChange() {
    const src = await pickImage({ current: this.image.src });
    if (!src || !this.rendered) return;
    this.image = { ...this.image, src };
    this.accent = null;
    this.#paint();
  }

  static async #onRemove() {
    await setHeader(withoutImage(getHeader(), this.actor?.id));
    return this.#done();
  }

  static #onWhere(event, target) { this.where = target.dataset.where; this.#paint(); }

  static async #onColor(event, target) {
    if (target.dataset.color === 'preset') { this.accent = null; return this.#paint(); }
    const data = await readPixels(this.image.src);
    const accent = data ? pickColors(data)?.accent : null;
    if (!this.rendered) return;
    if (!accent) return ui.notifications.warn(data ? 'Esta imagem não tem uma cor viva para usar de destaque.' : 'Não deu para ler as cores desta imagem. Se ela é de outro site, envie o arquivo para o Foundry.');
    this.accent = accent;
    this.#paint();
  }

  static async #onPalette() {
    const { openPalette } = await import('./paleta-app.js');
    return openPalette({ actor: this.actor, image: this.image.src });
  }

  static async #onSave() {
    const actorId = this.where === 'actor' ? this.actor?.id : null;
    await setHeader(withImage(getHeader(), this.image, { actorId, dropActor: this.actor?.id }));
    const palette = this.accent ? paletteWithAccent(this.accent) : null;
    if (palette) await setMyPalette(palette);
    return this.#done();
  }

  static #onCancel() { return this.close(); }

  async #done() {
    paintTheme(getToolkitTheme());
    const { refreshAppearancePanel } = await import('./appearance-app.js');
    refreshAppearancePanel();
    return this.close();
  }
}

let current = null;
/** Abre a janela com a imagem que aparece hoje; sem nenhuma, pede uma primeiro. */
export async function openHeaderImage({ actor = null } = {}) {
  if (current?.rendered) await current.close();
  const header = getHeader();
  const own = header.personagens[actor?.id];
  let image = own ?? header.imagem;
  if (!image) {
    const src = await pickImage();
    if (!src) return null;
    image = normalizeImage({ src });
  }
  // Com imagem geral já posta, mexer nela continua valendo para todas as janelas.
  current = new HeaderImageApp({ image, actor, where: actor && (own || !header.imagem) ? 'actor' : 'all' });
  await current.render({ force: true });
  return current;
}
