/**
 * Moldura comum das janelas do Toolkit: barra de ferramentas à esquerda, título, personagem, paleta (painel Aparência) e botão de tema.
 * As cores vêm de toolkit-theme.css sobre as variáveis do Foundry; o tema segue o do Foundry até o usuário
 * escolher outro no botão (ui/theme-controller.js).
 * Usada pelas janelas ApplicationV2 (toolFrame) e pelos DialogV2 das Engenhocas (frameParts).
 */
import { escapeHtml } from '../core/t20.js';
import { isHosted, showTool } from './shell-app.js';
import { headerBgHTML } from './cabecalho.js';
import { getToolkitTheme, themeButton, themeClasses, themeAttrs, paletteButton, switchTheme, presetDrawing } from './theme-controller.js';

/**
 * Fonte única da navegação (Figma "Menu lateral", A3): ordem, grupos e ícones dos três menus
 * (sideMenuHTML, railHTML e o painel antigo de hub-view.js) saem daqui.
 * `ico` = ícone do Figma (icons/<ico>.svg); `gm` = só o mestre vê; `bottom` = grupo do mestre, no pé do trilho;
 * `feature` = id em features.js quando difere do id da ferramenta.
 */
export const TOOLS = Object.freeze([
  { id: 'hub', ico: 'home', label: 'Início' },
  { id: 'planner', ico: 'up', label: 'Planejador', feature: 'leveler', group: 'PERSONAGEM' },
  { id: 'buscador', ico: 'search', label: 'Buscador', title: 'Buscador de Magias', group: 'PERSONAGEM' },
  { id: 'grimorio', ico: 'book2', label: 'Grimório', group: 'PERSONAGEM' },
  { id: 'escriba', ico: 'scroll', label: 'Escriba', title: 'Escriba Arcano', group: 'PERSONAGEM' },
  { id: 'usurpador', ico: 'sun', label: 'Usurpador', group: 'PERSONAGEM' },
  { id: 'golpe', ico: 'swords', label: 'Golpe Pessoal', group: 'PERSONAGEM' },
  { id: 'missas', ico: 'star', label: 'Missas', group: 'PERSONAGEM' },
  { id: 'engenhocas', ico: 'gear', label: 'Engenhocas', group: 'PERSONAGEM' },
  { id: 'fabricacao', ico: 'flask', label: 'Fabricação', group: 'PERSONAGEM' },
  { id: 'automacoes', ico: 'zap', label: 'Automações', group: 'PERSONAGEM' },
  { id: 'loja', ico: 'store', label: 'Loja', group: 'GRUPO E MUNDO' },
  { id: 'grupo', ico: 'users', label: 'Grupo', group: 'GRUPO E MUNDO' },
  { id: 'encontros', ico: 'skull', label: 'Encontros', group: 'GRUPO E MUNDO', gm: true },
  { id: 'bases', ico: 'bases', label: 'Bases', group: 'GRUPO E MUNDO' },
  { id: 'negocios', ico: 'briefcase', label: 'Negócios', group: 'GRUPO E MUNDO' },
  { id: 'dominios', ico: 'castle', label: 'Domínios', group: 'GRUPO E MUNDO' },
  { id: 'mestre', ico: 'crown', label: 'Painel do Mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'homebrew', ico: 'hammer', label: 'Homebrew', title: 'Homebrew do mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'regras', ico: 'sliders', label: 'Regras da mesa', group: 'MESTRE', gm: true, bottom: true }
]);

export const toolInfo = id => TOOLS.find(t => t.id === id) ?? null;
export const toolName = t => t ? (t.title ?? t.label) : 'T20 Toolkit';
/** Ícone do Figma pintado com a cor do texto (máscara em toolkit-buscador.css). */
export const ico = (name, cls = '') => `<i class="t20tk-ico ${cls}" data-ico="${name}" aria-hidden="true"></i>`;

/**
 * Itens do menu na ordem de TOOLS, sem as ferramentas do mestre para jogadores.
 * `head` traz o nome do grupo no primeiro item de cada grupo (vazio nos demais).
 */
export function menuItems({ isGM = !!globalThis.game?.user?.isGM } = {}) {
  let group;
  return TOOLS.filter(t => isGM || !t.gm).map(t => {
    const head = t.group && t.group !== group ? t.group : '';
    group = t.group;
    return { tool: t, head, name: toolName(t) };
  });
}

/** Menu lateral da janela única (Figma "Menu lateral"): grupos, ferramenta atual marcada e cartão do personagem. */
export function sideMenuHTML(tool, { actor = null, isGM = !!globalThis.game?.user?.isGM, who = '' } = {}) {
  const items = menuItems({ isGM }).map(({ tool: t, head, name }) =>
    `${head ? `<p class="t20tk-nav-head">${escapeHtml(head)}</p>` : ''}<button type="button" class="t20tk-nav-item" data-tool="${t.id}"${t.id === tool ? ' aria-current="page"' : ''}>${ico(t.ico)}<span>${escapeHtml(name)}</span></button>`
  ).join('');
  // Aparência usa a paleta (a mesma da barra de título); a engrenagem é só de Engenhocas.
  const card = `<div class="t20tk-nav-user">
      <button type="button" class="t20tk-nav-avatar" data-shell="sheet" ${actor ? `title="Abrir ficha de ${escapeHtml(actor.name)}"` : 'disabled'}>${actor?.img && !actor.img.includes('mystery-man') ? `<img src="${escapeHtml(actor.img)}" alt="">` : ico('user')}</button>
      <span class="t20tk-nav-who"><b>${escapeHtml(actor?.name ?? 'Sem personagem')}</b><small>${escapeHtml(actor ? who : 'abra pela ficha (botão Toolkit)')}</small></span>
      <button type="button" class="t20tk-nav-gear" data-shell="appearance" data-tooltip="Aparência" aria-label="Aparência">${ico('palette')}</button>
    </div>`;
  return `<nav class="t20tk-nav" aria-label="Ferramentas do T20 Toolkit">${items}<span class="t20tk-nav-fill"></span>${card}</nav>`;
}

/** Trilho de ícones das janelas separadas (opção "Janela única" desligada): mesmos itens do menu lateral. */
export function railHTML(tool, { isGM = !!globalThis.game?.user?.isGM } = {}) {
  let bottom = false;
  return `<nav class="t20tk-rail" aria-label="Ferramentas do T20 Toolkit"><span class="t20tk-rail-brand">T20</span>${menuItems({ isGM }).map(({ tool: t, name }) => {
    const spacer = t.bottom && !bottom ? '<span class="t20tk-rail-spacer"></span>' : '';
    bottom ||= !!t.bottom;
    return `${spacer}<button type="button" class="t20tk-rail-btn${t.bottom ? ' t20tk-rail-btn--gm' : ''}" data-action="t20nav" data-tool="${t.id}" data-tooltip="${escapeHtml(name)}" data-tooltip-direction="RIGHT" aria-label="${escapeHtml(name)}"${t.id === tool ? ' aria-current="page"' : ''}>${ico(t.ico)}</button>`;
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
  const titlebar = `<header class="t20tk-titlebar">${headerBgHTML({ actor, drawing: presetDrawing() })}${hero}${heading}${statsHTML(stats)}${person}<span class="t20tk-head-tools">${paletteButton()}${themeButton(theme)}</span></header>`;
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
export function onTheme(event, target) { return switchTheme(target.dataset.themeValue, { actor: this?.actor ?? null }); }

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
