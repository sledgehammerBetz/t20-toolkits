/**
 * Moldura comum das janelas do Toolkit: barra de ferramentas à esquerda, título, personagem, paleta (painel Aparência) e botão de tema.
 * As cores vêm de toolkit-theme.css sobre as variáveis do Foundry; o tema segue o do Foundry até o usuário
 * escolher outro no botão (ui/theme-controller.js).
 * Usada pelas janelas ApplicationV2 (toolFrame) e pelos DialogV2 das Engenhocas (frameParts).
 */
import { escapeHtml } from '../core/t20.js';
import { isHosted, showTool } from './shell-app.js';
import { getToolkitTheme, themeButton, themeClasses, themeAttrs, paletteButton, switchTheme } from './theme-controller.js';

/** Ferramentas na ordem e nos grupos do menu do Figma; `ico` = ícone do Figma (icons/<ico>.svg). */
export const TOOLS = Object.freeze([
  { id: 'hub', icon: 'fa-solid fa-house', ico: 'home', label: 'Início' },
  { id: 'planner', icon: 'fa-solid fa-route', ico: 'up', label: 'Planejador', group: 'PERSONAGEM' },
  { id: 'buscador', icon: 'fa-solid fa-magnifying-glass', ico: 'search', label: 'Buscador', title: 'Buscador de Magias', group: 'PERSONAGEM' },
  { id: 'grimorio', icon: 'fa-solid fa-book', ico: 'book2', label: 'Grimório', group: 'PERSONAGEM' },
  { id: 'escriba', icon: 'fa-solid fa-feather', ico: 'scroll', label: 'Escriba', title: 'Escriba Arcano', group: 'PERSONAGEM' },
  { id: 'usurpador', icon: 'fa-solid fa-hand-sparkles', ico: 'sun', label: 'Usurpador', group: 'PERSONAGEM' },
  { id: 'golpe', icon: 'fa-solid fa-hand-fist', ico: 'swords', label: 'Golpe Pessoal', group: 'PERSONAGEM' },
  { id: 'missas', icon: 'fa-solid fa-hands-praying', ico: 'star', label: 'Missas', group: 'PERSONAGEM' },
  { id: 'engenhocas', icon: 'fa-solid fa-gears', ico: 'gear', label: 'Engenhocas', group: 'PERSONAGEM' },
  { id: 'fabricacao', icon: 'fa-solid fa-mortar-pestle', ico: 'flask', label: 'Fabricação', group: 'PERSONAGEM' },
  { id: 'automacoes', icon: 'fa-solid fa-sliders', ico: 'zap', label: 'Automações', group: 'PERSONAGEM' },
  { id: 'loja', icon: 'fa-solid fa-store', ico: 'store', label: 'Loja', group: 'GRUPO E MUNDO' },
  { id: 'grupo', icon: 'fa-solid fa-people-group', ico: 'users', label: 'Grupo', group: 'GRUPO E MUNDO' },
  { id: 'encontros', icon: 'fa-solid fa-dragon', ico: 'skull', label: 'Encontros', group: 'GRUPO E MUNDO', gm: true },
  { id: 'bases', icon: 'fa-solid fa-chess-rook', ico: 'home', label: 'Bases', group: 'GRUPO E MUNDO' },
  { id: 'negocios', icon: 'fa-solid fa-shop', ico: 'briefcase', label: 'Negócios', group: 'GRUPO E MUNDO' },
  { id: 'dominios', icon: 'fa-solid fa-chess-king', ico: 'castle', label: 'Domínios', group: 'GRUPO E MUNDO' },
  { id: 'mestre', icon: 'fa-solid fa-crown', ico: 'crown', label: 'Painel do Mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'homebrew', icon: 'fa-solid fa-flask', ico: 'hammer', label: 'Homebrew', title: 'Homebrew do mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'regras', icon: 'fa-solid fa-scale-balanced', ico: 'sliders', label: 'Regras da mesa', group: 'MESTRE', gm: true, bottom: true }
]);

export const toolInfo = id => TOOLS.find(t => t.id === id) ?? null;
export const toolName = t => t ? (t.title ?? t.label) : 'T20 Toolkit';
/** Ícone do Figma pintado com a cor do texto (máscara em toolkit-buscador.css). */
export const ico = (name, cls = '') => `<i class="t20tk-ico ${cls}" data-ico="${name}" aria-hidden="true"></i>`;

/** Menu lateral da janela única (Figma "Menu lateral"): grupos, ferramenta atual marcada e cartão do personagem. */
export function sideMenuHTML(tool, { actor = null, isGM = !!globalThis.game?.user?.isGM, who = '' } = {}) {
  let group;
  const items = TOOLS.filter(t => isGM || !t.gm).map(t => {
    const head = t.group && t.group !== group ? `<p class="t20tk-nav-head">${escapeHtml(t.group)}</p>` : '';
    group = t.group;
    const name = toolName(t);
    return `${head}<button type="button" class="t20tk-nav-item" data-tool="${t.id}"${t.id === tool ? ' aria-current="page"' : ''}>${ico(t.ico)}<span>${escapeHtml(name)}</span></button>`;
  }).join('');
  const card = `<div class="t20tk-nav-user">
      <button type="button" class="t20tk-nav-avatar" data-shell="sheet" ${actor ? `title="Abrir ficha de ${escapeHtml(actor.name)}"` : 'disabled'}>${actor?.img && !actor.img.includes('mystery-man') ? `<img src="${escapeHtml(actor.img)}" alt="">` : ico('user')}</button>
      <span class="t20tk-nav-who"><b>${escapeHtml(actor?.name ?? 'Sem personagem')}</b><small>${escapeHtml(actor ? who : 'abra pela ficha (botão Toolkit)')}</small></span>
      <button type="button" class="t20tk-nav-gear" data-shell="appearance" data-tooltip="Aparência" aria-label="Aparência">${ico('gear')}</button>
    </div>`;
  return `<nav class="t20tk-nav" aria-label="Ferramentas do T20 Toolkit">${items}<span class="t20tk-nav-fill"></span>${card}</nav>`;
}

/** Menu lateral de ferramentas (a atual marcada). */
export function railHTML(tool) {
  return `<nav class="t20tk-rail" aria-label="Ferramentas do T20 Toolkit"><span class="t20tk-rail-brand">T20</span>${TOOLS.map((t, i) => {
    const name = t.title ?? t.label;
    return `${t.bottom && !TOOLS[i - 1]?.bottom ? '<span class="t20tk-rail-spacer"></span>' : ''}<button type="button" class="t20tk-rail-btn${t.bottom ? ' t20tk-rail-btn--gm' : ''}" data-action="t20nav" data-tool="${t.id}" data-tooltip="${escapeHtml(name)}" data-tooltip-direction="RIGHT" aria-label="${escapeHtml(name)}"${t.id === tool ? ' aria-current="page"' : ''}><i class="${t.icon}" inert></i></button>`;
  }).join('')}</nav>`;
}

/** Etiquetas do herói (Figma): [{ ico, text }]. */
const chipsHTML = chips => chips?.length ? `<span class="t20tk-hero-chips">${chips.filter(c => c?.text).map(c => `<span class="t20tk-hero-chip">${c.ico ? ico(c.ico) : ''}${escapeHtml(c.text)}</span>`).join('')}</span>` : '';
/** Cartões de número à direita do herói (Figma): [{ ico, label, value, tone: 'gold' }]. */
const statsHTML = stats => stats?.length ? `<span class="t20tk-hero-stats">${stats.map(st => `<span class="t20tk-hero-stat"${st.tone ? ` data-tone="${st.tone}"` : ''}>${st.ico ? ico(st.ico) : ''}<small>${escapeHtml(st.label)}</small><b>${escapeHtml(String(st.value))}</b></span>`).join('')}</span>` : '';

/** Pedaços da moldura, em HTML. */
export function frameParts({ tool, actor = null, who = '', eyebrow = '', title = '', subtitle = '', chips = [], stats = [], portrait = '' }) {
  const theme = getToolkitTheme();
  const rail = railHTML(tool);
  const person = actor === false ? '' : actor
    ? `<span class="t20tk-head-actor"><b>${escapeHtml(actor.name)}</b>${who ? `<span>${who}</span>` : ''}<button type="button" class="t20tk-bz-link" data-action="openSheet">Abrir ficha</button></span>`
    : '<span class="t20tk-head-actor"><b>Sem personagem</b><span>abra pela ficha (botão Toolkit)</span></span>';
  const heading = title ? `<div class="t20tk-titlebar-text">${eyebrow ? `<p class="t20tk-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}<h2>${escapeHtml(title)}</h2>${subtitle ? `<p class="t20tk-subtitle">${subtitle}</p>` : ''}${chipsHTML(chips)}</div>` : '';
  // Planejador (Figma): retrato do personagem num anel no lugar do ícone da ferramenta.
  const hero = portrait ? `<span class="t20tk-hero-portrait"><img src="${escapeHtml(portrait)}" alt=""></span>` : `<span class="t20tk-hero-ico">${ico(toolInfo(tool)?.ico ?? 'home')}</span>`;
  const titlebar = `<header class="t20tk-titlebar">${hero}${heading}${statsHTML(stats)}${person}<span class="t20tk-head-tools">${paletteButton()}${themeButton(theme)}</span></header>`;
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

/**
 * Linhas e cartas que agem como botão (role="button" com data-action): Enter e Espaço disparam o clique,
 * como num <button>. Liga uma vez por elemento da janela (reabrir cria outro elemento).
 */
export function bindRoleButtons(app) {
  const el = app?.element;
  if (!el || app._t20RoleButtons === el) return;
  app._t20RoleButtons = el; // por elemento: reabrir a janela cria outro e liga de novo
  el.addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const t = ev.target.closest?.('[role="button"][data-action]');
    if (!t || t !== ev.target) return;
    ev.preventDefault();
    t.click();
  });
}
