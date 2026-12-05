/**
 * Tema visual do Toolkit: preferência individual; não escreve em Actor/Item/world flags.
 * Duas escolhas: o modo (claro/escuro; por padrão segue o tema das janelas do Foundry) e o preset de cores
 * (coleção "T20 Paleta" do Figma; Rubro por padrão). Ambas pelo painel Aparência (ícone de paleta no título).
 */
import { MODULE_ID } from '../../constants.js';

export const TOOLKIT_THEME_SETTING = 'theme';
export const TOOLKIT_THEMES = Object.freeze(['light', 'dark']);
export const TOOLKIT_PRESET_SETTING = 'preset';
export const DEFAULT_PRESET = 'rubro';
export const TOOLKIT_SCALE_SETTING = 'uiScale';
export const DEFAULT_SCALE = '1';

/** Tamanho da interface: multiplica a escala de tipografia de styles/toolkit-scale.css (--t20tk-ui-scale). */
export const TOOLKIT_SCALES = Object.freeze([
  { id: '0.9', label: 'Compacto' },
  { id: '1', label: 'Normal' },
  { id: '1.12', label: 'Grande' },
  { id: '1.25', label: 'Muito grande' }
]);
const SCALE_IDS = TOOLKIT_SCALES.map(s => s.id);
export const resolveScale = id => SCALE_IDS.includes(String(id)) ? String(id) : DEFAULT_SCALE;

/** Presets do Figma; amostra = destaque e fundo no claro, destaque e fundo no escuro. As cores ficam em toolkit-theme.css. */
export const TOOLKIT_PRESETS = Object.freeze([
  { id: 'rubro', label: 'Rubro', group: 'base', swatch: ['#a41d2c', '#efe6d8', '#ea7480', '#0b0a13'] },
  { id: 'arcano', label: 'Arcano', group: 'base', swatch: ['#2f4fa8', '#efe6d8', '#8fa8f0', '#0b0a13'] },
  { id: 'floresta', label: 'Floresta', group: 'base', swatch: ['#2e6b3a', '#efe6d8', '#8fcf9c', '#0b0a13'] },
  { id: 'foundry', label: 'Foundry', group: 'base', swatch: ['#8d520d', '#efeef6', '#ee9b3a', '#0b0a13'] },
  { id: 'valkaria', label: 'Libertação de Valkaria', group: 'aventura', swatch: ['#8e442e', '#f4eee6', '#e38a6b', '#17151f'] },
  { id: 'guerra', label: 'Guerra Artoniana', group: 'aventura', swatch: ['#7b5d1f', '#f5f3f0', '#d9b568', '#22201a'] },
  { id: 'rubi', label: 'Coração de Rubi', group: 'aventura', swatch: ['#795a10', '#f7eeef', '#ebc367', '#240b0e'] },
  { id: 'dragoes', label: 'Duelo de Dragões', group: 'aventura', swatch: ['#9c480d', '#eef3f7', '#f59e60', '#0d2130'] },
  { id: 'fulgor', label: 'Fulgor dos Deuses', group: 'aventura', swatch: ['#76590a', '#efeef7', '#f5c542', '#17142f'] },
  { id: 'fim', label: 'Fim dos Tempos', group: 'aventura', swatch: ['#aa210e', '#f5f0f2', '#ff5d47', '#181416'] }
]);
const PRESET_IDS = TOOLKIT_PRESETS.map(p => p.id);
export const resolvePreset = id => PRESET_IDS.includes(id) ? id : DEFAULT_PRESET;

export function registerToolkitThemeSetting({ gameRef = globalThis.game } = {}) {
  if (!gameRef?.settings?.register) return false;
  gameRef.settings.register(MODULE_ID, TOOLKIT_THEME_SETTING, {
    name: 'Tema visual do T20 Toolkit',
    hint: 'Escolha individual. "Seguir o Foundry" usa o mesmo tema das janelas do Foundry (Configurar interface). Não altera o tema dos outros jogadores.',
    scope: 'client', config: true, type: String,
    choices: { '': 'Seguir o Foundry', light: 'Claro', dark: 'Escuro' },
    default: '', requiresReload: false,
    onChange: value => paintTheme(resolveToolkitTheme(value))
  });
  gameRef.settings.register(MODULE_ID, TOOLKIT_PRESET_SETTING, {
    name: 'Cores do T20 Toolkit',
    hint: 'Preset de cores das janelas do Toolkit (painel Aparência, ícone de paleta no título). Escolha de cada usuário.',
    scope: 'user', config: true, type: String,
    choices: Object.fromEntries(TOOLKIT_PRESETS.map(p => [p.id, p.label])),
    default: DEFAULT_PRESET, requiresReload: false,
    onChange: () => paintTheme(getToolkitTheme())
  });
  gameRef.settings.register(MODULE_ID, TOOLKIT_SCALE_SETTING, {
    name: 'Tamanho da interface do T20 Toolkit',
    hint: 'Tamanho dos textos e ícones das janelas e cartões do Toolkit (painel Aparência). Escolha de cada usuário.',
    scope: 'client', config: true, type: String,
    choices: Object.fromEntries(TOOLKIT_SCALES.map(s => [s.id, s.label])),
    default: DEFAULT_SCALE, requiresReload: false,
    onChange: value => paintScale(value)
  });
  paintScale(getToolkitScale({ gameRef }));
  return true;
}

/** Tema das janelas do Foundry: a classe que ele põe no body (ver game.configureUI). */
export function foundryTheme(doc = globalThis.document) {
  return doc?.body?.classList?.contains?.('theme-light') ? 'light' : 'dark';
}

/** Tema efetivo: a escolha do Toolkit, se houver; senão o do Foundry. */
export function resolveToolkitTheme(choice, doc = globalThis.document) {
  return TOOLKIT_THEMES.includes(choice) ? choice : foundryTheme(doc);
}

/** Escolha de modo do Toolkit: '' (seguir o Foundry), 'light' ou 'dark'. */
export function getToolkitThemeChoice({ gameRef = globalThis.game } = {}) {
  let choice = '';
  try { choice = gameRef?.settings?.get?.(MODULE_ID, TOOLKIT_THEME_SETTING) ?? ''; } catch { /* configuração ainda não registrada */ }
  return TOOLKIT_THEMES.includes(choice) ? choice : '';
}

export function getToolkitTheme({ gameRef = globalThis.game } = {}) {
  return resolveToolkitTheme(getToolkitThemeChoice({ gameRef }));
}

/** Grava o modo: 'light', 'dark' ou '' / 'foundry' (seguir o Foundry). */
export async function setToolkitTheme(theme, { gameRef = globalThis.game } = {}) {
  if (theme === 'foundry') theme = '';
  if (theme !== '' && !TOOLKIT_THEMES.includes(theme)) throw new RangeError("Tema desconhecido. Use light, dark ou 'foundry'.");
  if (!gameRef?.settings?.set) throw new Error('Configurações de usuário indisponíveis.');
  await gameRef.settings.set(MODULE_ID, TOOLKIT_THEME_SETTING, theme);
  return theme;
}

export function getToolkitPreset({ gameRef = globalThis.game } = {}) {
  let id = DEFAULT_PRESET;
  try { id = gameRef?.settings?.get?.(MODULE_ID, TOOLKIT_PRESET_SETTING) ?? DEFAULT_PRESET; } catch { /* ainda não registrada */ }
  return resolvePreset(id);
}

export async function setToolkitPreset(id, { gameRef = globalThis.game } = {}) {
  if (!PRESET_IDS.includes(id)) throw new RangeError(`Preset desconhecido. Use: ${PRESET_IDS.join(', ')}.`);
  if (!gameRef?.settings?.set) throw new Error('Configurações de usuário indisponíveis.');
  await gameRef.settings.set(MODULE_ID, TOOLKIT_PRESET_SETTING, id);
  return id;
}

export function getToolkitScale({ gameRef = globalThis.game } = {}) {
  let id = DEFAULT_SCALE;
  try { id = gameRef?.settings?.get?.(MODULE_ID, TOOLKIT_SCALE_SETTING) ?? DEFAULT_SCALE; } catch { /* ainda não registrada */ }
  return resolveScale(id);
}

export async function setToolkitScale(id, { gameRef = globalThis.game } = {}) {
  if (!SCALE_IDS.includes(String(id))) throw new RangeError(`Tamanho desconhecido. Use: ${SCALE_IDS.join(', ')}.`);
  if (!gameRef?.settings?.set) throw new Error('Configurações de usuário indisponíveis.');
  await gameRef.settings.set(MODULE_ID, TOOLKIT_SCALE_SETTING, String(id));
  return String(id);
}

/** Grava a escala no body (só a variável --t20tk-ui-scale) e marca o botão escolhido no painel Aparência. */
export function paintScale(id = getToolkitScale(), doc = globalThis.document) {
  const scale = resolveScale(id);
  doc?.body?.style?.setProperty?.('--t20tk-ui-scale', scale);
  for (const el of doc?.querySelectorAll?.('[data-t20-scale]') ?? []) el.setAttribute('aria-pressed', String(el.dataset.t20Scale === scale));
}

/** Classes que fazem o CSS do Foundry (variáveis, botões, campos) desenhar a janela no tema escolhido. */
export const themeClasses = theme => `themed theme-${theme === 'light' ? 'light' : 'dark'}`;

/** Atributos de tema e preset do elemento .t20tk-shell. */
export const themeAttrs = (theme, preset = getToolkitPreset()) => `data-theme="${theme === 'light' ? 'light' : 'dark'}" data-preset="${resolvePreset(preset)}"`;

const themeTitle = next => next === 'dark' ? 'Modo noturno' : 'Modo diurno';
const themeIcon = next => next === 'dark' ? 'fa-solid fa-moon' : 'fa-solid fa-sun';

/** Botão que troca para o outro tema. */
export function themeButton(theme, { action = 'data-action="theme"' } = {}) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return `<button type="button" class="t20tk-theme-btn" ${action} data-theme-value="${next}" data-tooltip="${themeTitle(next)}" aria-label="${themeTitle(next)}"><i class="${themeIcon(next)}" inert></i></button>`;
}

/** Botão de paleta: abre o painel Aparência (mesma ação "theme" das janelas). */
export const paletteButton = ({ action = 'data-action="theme"' } = {}) =>
  `<button type="button" class="t20tk-palette-btn" ${action} data-theme-value="panel" data-tooltip="Aparência" aria-label="Aparência"><i class="fa-solid fa-palette" inert></i></button>`;

/** Aplica tema e preset em todas as janelas do Toolkit abertas, sem redesenhar nada. */
export function paintTheme(theme, doc = globalThis.document, preset = getToolkitPreset()) {
  if (!doc?.querySelectorAll) return;
  // Preset do chat: toolkit-theme.css lê body[data-t20tk-preset] e põe os tokens nas mensagens (sempre no modo claro).
  if (doc.body?.dataset) doc.body.dataset.t20tkPreset = (TOOLKIT_PRESETS.find(p => p.id === preset) ?? TOOLKIT_PRESETS[0]).id;
  const next = theme === 'dark' ? 'light' : 'dark';
  for (const shell of doc.querySelectorAll('.t20tk-shell, .t20tk-ficha')) {
    shell.classList.remove('theme-light', 'theme-dark');
    shell.classList.add('themed', `theme-${theme}`);
    shell.dataset.theme = theme;
    shell.dataset.preset = preset;
  }
  for (const btn of doc.querySelectorAll('.t20tk-theme-btn')) {
    btn.dataset.themeValue = next;
    btn.dataset.tooltip = themeTitle(next);
    btn.setAttribute('aria-label', themeTitle(next));
    btn.innerHTML = `<i class="${themeIcon(next)}" inert></i>`;
  }
  for (const el of doc.querySelectorAll('[data-t20-preset]')) el.setAttribute('aria-pressed', String(el.dataset.t20Preset === preset));
  const mode = getToolkitThemeChoice() || 'foundry';
  for (const el of doc.querySelectorAll('[data-t20-mode]')) el.setAttribute('aria-pressed', String(el.dataset.t20Mode === mode));
}

/** Troca o tema (preferência do usuário) e repinta as janelas abertas. "panel" abre o painel Aparência. */
export async function switchTheme(theme) {
  if (theme === 'panel') return openAppearance();
  await setToolkitTheme(theme);
  paintTheme(getToolkitTheme());
}

/** Painel Aparência: preset de cores e modo, por usuário. */
export async function openAppearance() {
  const { openAppearancePanel } = await import('./appearance-app.js');
  return openAppearancePanel();
}
