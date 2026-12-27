/**
 * Tema visual do Toolkit: preferência individual; não escreve em Actor/Item/world flags.
 * Escolhas: o modo (claro/escuro; por padrão segue o tema das janelas do Foundry), a cor (19 presets do Figma, com
 * Tormenta20 por padrão, ou a Minha paleta) e o desenho do cabeçalho (cabecalho.js). Tudo pelo painel Aparência
 * (ícone de paleta no título). As cores vêm de cores.js e entram na página numa folha só, trocada a cada escolha.
 */
import { MODULE_ID } from '../../constants.js';
import {
  PALETTES, PALETTE_STARTS, LEGACY_PRESETS, SAMPLE_PALETTE, normalizePalette, paletteFrom, paletteTokens, paletteCSS
} from './cores.js';
import { paintHeaders, registerHeaderSetting } from './cabecalho.js';

export const TOOLKIT_THEME_SETTING = 'theme';
export const TOOLKIT_THEMES = Object.freeze(['light', 'dark']);
export const TOOLKIT_PRESET_SETTING = 'preset';
export const DEFAULT_PRESET = 'tormenta20';
/** Minha paleta: as cores montadas pelo usuário, guardadas em PALETTE_SETTING. */
export const MY_PRESET = 'minha';
export const PALETTE_SETTING = 'minhaPaleta';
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

/** Presets na ordem do painel. `short` = nome curto (Personalizar da ficha); `drawing` = desenho do cabeçalho que vem com a cor. */
export const TOOLKIT_PRESETS = Object.freeze([
  { id: 'foundry', label: 'Foundry', short: 'Foundry', group: 'livros', drawing: 'foundry' },
  { id: 'tormenta20', label: 'Tormenta20', short: 'Tormenta20', group: 'livros', drawing: 'espada' },
  { id: 'ameacas', label: 'Ameaças de Arton', short: 'Ameaças', group: 'livros', drawing: 'garras' },
  { id: 'atlas', label: 'Atlas de Arton', short: 'Atlas', group: 'livros', drawing: 'mapa' },
  { id: 'bestiario', label: 'Bestiário de Arton', short: 'Bestiário', group: 'livros', drawing: 'tentaculos' },
  { id: 'deuses', label: 'Deuses de Arton', short: 'Deuses', group: 'livros', drawing: 'constelacoes' },
  { id: 'valkaria', label: 'Libertação de Valkaria', short: 'Valkaria', group: 'aventuras', drawing: 'valkaria' },
  { id: 'rubi', label: 'Coração de Rubi', short: 'Rubi', group: 'aventuras', drawing: 'rubi' },
  { id: 'guerra', label: 'Guerra Artoniana', short: 'Guerra', group: 'aventuras', drawing: 'guerra' },
  { id: 'dragoes', label: 'Duelo de Dragões', short: 'Dragões', group: 'aventuras', drawing: 'dragoes' },
  { id: 'fim', label: 'Fim dos Tempos', short: 'Fim', group: 'aventuras', drawing: 'fim' },
  { id: 'fulgor', label: 'Fulgor dos Deuses', short: 'Fulgor', group: 'aventuras', drawing: 'fulgor' },
  { id: 'inimigo', label: 'O Inimigo do Mundo', short: 'Inimigo', group: 'romances', drawing: 'espadas' },
  { id: 'cranio', label: 'O Crânio e o Corvo', short: 'Crânio', group: 'romances', drawing: 'corvos' },
  { id: 'terceiro', label: 'O Terceiro Deus', short: 'Terceiro', group: 'romances', drawing: 'asas' },
  { id: 'joia', label: 'A Joia da Alma', short: 'Joia', group: 'romances', drawing: 'gruta' },
  { id: 'flecha', label: 'A Flecha de Fogo', short: 'Flecha', group: 'romances', drawing: 'chamas' },
  { id: 'labirinto', label: 'A Deusa no Labirinto', short: 'Labirinto', group: 'romances', drawing: 'labirinto' },
  { id: 'raposa', label: 'A Cidade da Raposa', short: 'Raposa', group: 'romances', drawing: 'estandartes' }
]);
export const PRESET_GROUPS = Object.freeze([
  { id: 'livros', label: 'Foundry e livros' }, { id: 'aventuras', label: 'Aventuras' }, { id: 'romances', label: 'Romances' }
]);
const PRESET_IDS = [...TOOLKIT_PRESETS.map(p => p.id), MY_PRESET];
/** Rubro, Arcano e Floresta saíram da lista: quem usava um deles está na Minha paleta, com as mesmas cores. */
export const resolvePreset = id => PRESET_IDS.includes(id) ? id : LEGACY_PRESETS.includes(id) ? MY_PRESET : DEFAULT_PRESET;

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
    hint: 'Cor das janelas do Toolkit (painel Aparência, ícone de paleta no título). "Minha paleta" usa as cores que você montou no painel. Escolha de cada usuário.',
    scope: 'user', config: true, type: String,
    choices: { ...Object.fromEntries(TOOLKIT_PRESETS.map(p => [p.id, p.label])), [MY_PRESET]: 'Minha paleta' },
    default: DEFAULT_PRESET, requiresReload: false,
    onChange: () => paintTheme(getToolkitTheme())
  });
  gameRef.settings.register(MODULE_ID, PALETTE_SETTING, {
    name: 'Minha paleta', scope: 'user', config: false, type: Object, default: {},
    onChange: () => paintTheme(getToolkitTheme())
  });
  registerHeaderSetting({ gameRef, onChange: () => paintTheme(getToolkitTheme()) });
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

/** O que está gravado, sem conversão: pode ser um preset que já saiu da lista. */
function storedPreset(gameRef) {
  try { return gameRef?.settings?.get?.(MODULE_ID, TOOLKIT_PRESET_SETTING) ?? DEFAULT_PRESET; } catch { return DEFAULT_PRESET; /* ainda não registrada */ }
}

export const getToolkitPreset = ({ gameRef = globalThis.game } = {}) => resolvePreset(storedPreset(gameRef));

/** Minha paleta do usuário: { bg, accent, base }, ou null se ele ainda não montou uma. */
export function getMyPalette({ gameRef = globalThis.game } = {}) {
  let saved = null;
  try { saved = normalizePalette(gameRef?.settings?.get?.(MODULE_ID, PALETTE_SETTING)); } catch { /* ainda não registrada */ }
  const old = storedPreset(gameRef);
  return saved ?? (LEGACY_PRESETS.includes(old) ? paletteFrom(old) : null);
}

/** Grava a paleta e passa a usá-la. */
export async function setMyPalette(palette, { gameRef = globalThis.game } = {}) {
  const next = normalizePalette(palette);
  if (!next) throw new RangeError('Paleta inválida. Use { bg: "#rrggbb", accent: "#rrggbb" }.');
  if (!gameRef?.settings?.set) throw new Error('Configurações de usuário indisponíveis.');
  await gameRef.settings.set(MODULE_ID, PALETTE_SETTING, next);
  await gameRef.settings.set(MODULE_ID, TOOLKIT_PRESET_SETTING, MY_PRESET);
  return next;
}

/** Quem tinha Rubro, Arcano ou Floresta gravado: vira Minha paleta com as mesmas cores (uma vez, no ready). */
export async function migrateOldPreset({ gameRef = globalThis.game } = {}) {
  if (!LEGACY_PRESETS.includes(storedPreset(gameRef))) return false;
  await setMyPalette(getMyPalette({ gameRef }), { gameRef });
  return true;
}

/** Cores de um preset, no claro e no escuro (15 tokens cada). */
export const presetTokens = (id = getToolkitPreset(), palette = getMyPalette()) =>
  id === MY_PRESET ? paletteTokens(palette ?? SAMPLE_PALETTE) : PALETTES[id] ?? PALETTES[DEFAULT_PRESET];

/** Desenho do cabeçalho que vem com a cor. Minha paleta: o do ponto de partida; montada do zero, o Arcano. */
export function presetDrawing(id = getToolkitPreset(), palette = getMyPalette()) {
  const key = id === MY_PRESET ? palette?.base : id;
  return [...TOOLKIT_PRESETS, ...PALETTE_STARTS].find(p => p.id === key)?.drawing ?? 'arcano';
}

export async function setToolkitPreset(id, { gameRef = globalThis.game } = {}) {
  if (LEGACY_PRESETS.includes(id)) { await setMyPalette(paletteFrom(id), { gameRef }); return MY_PRESET; } // macros antigas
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

const STYLE_ID = 't20tk-cores';
/** Folha com as cores em uso. Fora das camadas de CSS do Foundry, para vencer o padrão de toolkit-theme.css. */
function paintColors(doc, preset, palette) {
  if (!doc.head?.append || !doc.createElement) return;
  let style = doc.getElementById?.(STYLE_ID);
  if (!style) { style = doc.createElement('style'); style.id = STYLE_ID; doc.head.append(style); }
  const mine = presetTokens(MY_PRESET, palette);
  // As amostras de "Minha paleta" nos painéis acompanham a paleta guardada, mesmo com outra cor em uso.
  const sample = ['bg-window', 'bg-surface', 'accent', 'gold'].map(k => `--t20-minha-${k}: light-dark(${mine.light[k]}, ${mine.dark[k]});`).join(' ');
  const css = `${paletteCSS(presetTokens(preset, palette), { base: preset === MY_PRESET ? palette?.base : null })}\n.t20tk-shell, .t20tk-ficha { ${sample} }`;
  if (style.textContent !== css) style.textContent = css;
}

/** Aplica tema e preset em todas as janelas do Toolkit abertas, sem redesenhar nada. */
export function paintTheme(theme, doc = globalThis.document, preset = getToolkitPreset()) {
  if (!doc?.querySelectorAll) return;
  preset = resolvePreset(preset);
  const palette = getMyPalette();
  paintColors(doc, preset, palette);
  if (doc.body?.dataset) doc.body.dataset.t20tkPreset = preset;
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
  paintHeaders(doc, presetDrawing(preset, palette));
  const mode = getToolkitThemeChoice() || 'foundry';
  for (const el of doc.querySelectorAll('[data-t20-mode]')) el.setAttribute('aria-pressed', String(el.dataset.t20Mode === mode));
}

/** Troca o tema (preferência do usuário) e repinta as janelas abertas. "panel" abre o painel Aparência. */
export async function switchTheme(theme, { actor = null } = {}) {
  if (theme === 'panel') return openAppearance({ actor });
  await setToolkitTheme(theme);
  paintTheme(getToolkitTheme());
}

/** Painel Aparência: cor, cabeçalho e modo, por usuário. `actor`: personagem que pode ganhar imagem só dele. */
export async function openAppearance({ actor = null } = {}) {
  const { openAppearancePanel } = await import('./appearance-app.js');
  return openAppearancePanel({ actor });
}
