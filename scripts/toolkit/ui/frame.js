/**
 * Moldura comum das janelas do Toolkit: barra de ferramentas à esquerda, título, personagem, paleta (painel Aparência) e botão de tema.
 * As cores vêm de toolkit-theme.css sobre as variáveis do Foundry; o tema segue o do Foundry até o usuário
 * escolher outro no botão (ui/theme-controller.js).
 * Usada pelas janelas ApplicationV2 (toolFrame) e pelos DialogV2 das Engenhocas (frameParts).
 */
import { escapeHtml } from '../core/t20.js';
import { isHosted, showTool } from './shell-app.js';
import { getToolkitTheme, themeButton, themeClasses, themeAttrs, paletteButton, switchTheme } from './theme-controller.js';

export const TOOLS = Object.freeze([
  { id: 'hub', icon: 'fa-solid fa-house', label: 'Início' },
  { id: 'planner', icon: 'fa-solid fa-route', label: 'Planejador' },
  { id: 'buscador', icon: 'fa-solid fa-magnifying-glass', label: 'Buscador', title: 'Buscador de Magias' },
  { id: 'grimorio', icon: 'fa-solid fa-book', label: 'Grimório' },
  { id: 'escriba', icon: 'fa-solid fa-feather', label: 'Escriba', title: 'Escriba Arcano' },
  { id: 'usurpador', icon: 'fa-solid fa-hand-sparkles', label: 'Usurpador' },
  { id: 'engenhocas', icon: 'fa-solid fa-gears', label: 'Engenhocas' },
  { id: 'fabricacao', icon: 'fa-solid fa-mortar-pestle', label: 'Fabricação' },
  { id: 'golpe', icon: 'fa-solid fa-hand-fist', label: 'Golpe Pessoal' },
  { id: 'automacoes', icon: 'fa-solid fa-sliders', label: 'Automações' },
  { id: 'loja', icon: 'fa-solid fa-store', label: 'Loja' },
  { id: 'grupo', icon: 'fa-solid fa-people-group', label: 'Grupo' },
  { id: 'bases', icon: 'fa-solid fa-chess-rook', label: 'Bases' },
  { id: 'negocios', icon: 'fa-solid fa-shop', label: 'Negócios' },
  { id: 'dominios', icon: 'fa-solid fa-chess-king', label: 'Domínios' },
  { id: 'encontros', icon: 'fa-solid fa-dragon', label: 'Encontros' },
  { id: 'homebrew', icon: 'fa-solid fa-flask', label: 'Homebrew', title: 'Homebrew do mestre', bottom: true },
  { id: 'regras', icon: 'fa-solid fa-scale-balanced', label: 'Regras da mesa', bottom: true }
]);

/** Menu lateral de ferramentas (a atual marcada). */
export function railHTML(tool) {
  return `<nav class="t20tk-rail" aria-label="Ferramentas do T20 Toolkit"><span class="t20tk-rail-brand">T20</span>${TOOLS.map((t, i) => {
    const name = t.title ?? t.label;
    return `${t.bottom && !TOOLS[i - 1]?.bottom ? '<span class="t20tk-rail-spacer"></span>' : ''}<button type="button" class="t20tk-rail-btn${t.bottom ? ' t20tk-rail-btn--gm' : ''}" data-action="t20nav" data-tool="${t.id}" data-tooltip="${escapeHtml(name)}" data-tooltip-direction="RIGHT" aria-label="${escapeHtml(name)}"${t.id === tool ? ' aria-current="page"' : ''}><i class="${t.icon}" inert></i></button>`;
  }).join('')}</nav>`;
}

/** Pedaços da moldura, em HTML. */
export function frameParts({ tool, actor = null, who = '', eyebrow = '', title = '', subtitle = '' }) {
  const theme = getToolkitTheme();
  const rail = railHTML(tool);
  const person = actor === false ? '' : actor
    ? `<span class="t20tk-head-actor"><b>${escapeHtml(actor.name)}</b>${who ? `<span>${who}</span>` : ''}<button type="button" class="t20tk-bz-link" data-action="openSheet">Abrir ficha</button></span>`
    : '<span class="t20tk-head-actor"><b>Sem personagem</b><span>abra pela ficha (botão Toolkit)</span></span>';
  const heading = title ? `<div class="t20tk-titlebar-text">${eyebrow ? `<p class="t20tk-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}<h2>${escapeHtml(title)}</h2>${subtitle ? `<p class="t20tk-subtitle">${subtitle}</p>` : ''}</div>` : '';
  const titlebar = `<header class="t20tk-titlebar">${heading}${person}<span class="t20tk-head-tools">${paletteButton()}${themeButton(theme)}</span></header>`;
  return { theme, rail, titlebar };
}

/**
 * @param {object} o  { tool, extra, actor, who, eyebrow, title, subtitle }
 * @param {string} content  HTML da ferramenta
 */
export function toolFrame({ tool, extra = '', ...rest }, content = '') {
  const { theme, rail, titlebar } = frameParts({ tool, ...rest });
  return `<div class="t20tk-shell t20tk-bz t20tk-frame ${themeClasses(theme)} ${extra}" ${themeAttrs(theme)} data-tool="${tool}">
    ${rail}
    <div class="t20tk-main">${titlebar}${content}</div>
  </div>`;
}

/** Abre outra ferramenta para o mesmo personagem (ação "t20nav"). */
export async function navigateTool(app, target) {
  const tool = target?.dataset?.tool;
  const api = globalThis.game?.t20Toolkit;
  const actor = app?.actor ?? null;
  try {
    if (tool === 'hub') return await api?.open?.({ actor });
    if (api?.[tool]?.open) return await api[tool].open({ actor });
  } catch (error) {
    console.error(`[T20 Toolkit] Falha ao abrir ${tool}:`, error);
    globalThis.ui?.notifications?.error?.(`T20 Toolkit: não foi possível abrir ${tool}.`);
  }
}

/** Handler para DEFAULT_OPTIONS.actions (this = a janela). */
export function onNavigate(event, target) { return navigateTool(this, target); }

/** Handler do botão de tema (ação "theme"). */
export function onTheme(event, target) { return switchTheme(target.dataset.themeValue); }

/** Traz para frente uma janela já aberta; se ela falhou ao desenhar, tenta desenhar de novo. */
export async function reopen(app) {
  if (isHosted(app)) return showTool(app);
  if (app.rendered && app.element) { app.bringToFront?.(); return app; }
  await app.render({ force: true });
  return app;
}
