/**
 * Moldura comum das janelas do Toolkit: título, personagem, paleta (painel Aparência) e botão de tema.
 * As cores vêm de toolkit-theme.css sobre as variáveis do Foundry; o tema segue o do Foundry até o usuário
 * escolher outro no botão (ui/theme-controller.js).
 * Usada pelas janelas ApplicationV2 (toolFrame) e pelos DialogV2 das Engenhocas (frameParts).
 */
import { escapeHtml } from '../core/t20.js';
import { headerBgHTML } from './cabecalho.js';
import { getToolkitTheme, themeButton, themeClasses, themeAttrs, paletteButton, switchTheme, presetDrawing } from './theme-controller.js';

/**
 * Nome e ícone de cada ferramenta: cabeçalho das janelas e botões da ficha.
 * `ico` = ícone do Figma (icons/<ico>.svg); `gm` = só o mestre usa;
 * `feature` = id em features.js quando difere do id da ferramenta.
 */
export const TOOLS = Object.freeze([
  { id: 'planner', ico: 'up', label: 'Planejador', feature: 'leveler', group: 'PERSONAGEM' },
  { id: 'buscador', ico: 'search', label: 'Buscador', title: 'Buscador de Magias', group: 'PERSONAGEM' },
  { id: 'grimorio', ico: 'book2', label: 'Grimório', group: 'PERSONAGEM' },
  { id: 'escriba', ico: 'scroll', label: 'Escriba', title: 'Escriba Arcano', group: 'PERSONAGEM' },
  { id: 'usurpador', ico: 'sun', label: 'Usurpador', group: 'PERSONAGEM' },
  { id: 'golpe', ico: 'swords', label: 'Golpe Pessoal', group: 'PERSONAGEM' },
  { id: 'missas', ico: 'star', label: 'Missas', group: 'PERSONAGEM' },
  { id: 'amigo', ico: 'paw', label: 'Melhor Amigo', group: 'PERSONAGEM' },
  { id: 'parceiros', ico: 'handshake', label: 'Parceiros', group: 'PERSONAGEM' },
  { id: 'engenhocas', ico: 'gear', label: 'Engenhocas', group: 'PERSONAGEM' },
  { id: 'fabricacao', ico: 'flask', label: 'Fabricação', group: 'PERSONAGEM' },
  { id: 'automacoes', ico: 'zap', label: 'Automações', group: 'PERSONAGEM' },
  { id: 'loja', ico: 'store', label: 'Loja', group: 'GRUPO E MUNDO' },
  { id: 'grupo', ico: 'users', label: 'Grupo', group: 'GRUPO E MUNDO' },
  { id: 'viagem', ico: 'map', label: 'Viagem e perigos', group: 'GRUPO E MUNDO' },
  { id: 'diario', ico: 'pencil', label: 'Diário', title: 'Diário da campanha', group: 'GRUPO E MUNDO' },
  { id: 'encontros', ico: 'skull', label: 'Encontros', group: 'GRUPO E MUNDO', gm: true },
  { id: 'bases', ico: 'bases', label: 'Bases', group: 'GRUPO E MUNDO' },
  { id: 'negocios', ico: 'briefcase', label: 'Negócios', group: 'GRUPO E MUNDO' },
  { id: 'dominios', ico: 'castle', label: 'Domínios', group: 'GRUPO E MUNDO' },
  { id: 'cenas', ico: 'star', label: 'Cenas de aventura', group: 'GRUPO E MUNDO', gm: true },
  { id: 'batalha', ico: 'swords', label: 'Batalha em massa', group: 'GRUPO E MUNDO', feature: 'cenas' },
  { id: 'mestre', ico: 'crown', label: 'Painel do Mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'homebrew', ico: 'hammer', label: 'Homebrew', title: 'Homebrew do mestre', group: 'MESTRE', gm: true, bottom: true },
  { id: 'regras', ico: 'sliders', label: 'Regras da mesa', group: 'MESTRE', gm: true, bottom: true }
]);

export const toolInfo = id => TOOLS.find(t => t.id === id) ?? null;
export const toolName = t => t ? (t.title ?? t.label) : 'T20 Toolkit';
/** Ícone do Figma pintado com a cor do texto (máscara em toolkit-buscador.css). */
export const ico = (name, cls = '') => `<i class="t20tk-ico ${cls}" data-ico="${name}" aria-hidden="true"></i>`;

/** Etiquetas do herói (Figma): [{ ico, text }]. */
const chipsHTML = chips => chips?.length ? `<span class="t20tk-hero-chips">${chips.filter(c => c?.text).map(c => `<span class="t20tk-hero-chip">${c.ico ? ico(c.ico) : ''}${escapeHtml(c.text)}</span>`).join('')}</span>` : '';
/** Cartões de número à direita do herói (Figma): [{ ico, label, value, tone: 'gold' }]. */
const statsHTML = stats => stats?.length ? `<span class="t20tk-hero-stats">${stats.map(st => `<span class="t20tk-hero-stat"${st.tone ? ` data-tone="${st.tone}"` : ''}><span>${st.ico ? ico(st.ico) : ''}<small>${escapeHtml(st.label)}</small></span><b>${escapeHtml(String(st.value))}</b></span>`).join('')}</span>` : '';

/** Pedaços da moldura, em HTML. */
export function frameParts({ tool, actor = null, who = '', eyebrow = '', title = '', subtitle = '', chips = [], stats = [], portrait = '', place = null, buttons = '' }) {
  const theme = getToolkitTheme();
  const person = actor === false ? '' : actor
    ? `<span class="t20tk-head-actor"><b>${escapeHtml(actor.name)}</b>${who ? `<span>${who}</span>` : ''}<button type="button" class="t20tk-bz-link" data-action="openSheet">Abrir ficha</button></span>`
    : '<span class="t20tk-head-actor"><b>Sem personagem</b><span>selecione o token ou abra pela ficha</span></span>';
  // Ficha de base, negócio ou domínio (lugares/ficha.js): o retrato e o nome são os do lugar e dá para trocar os dois.
  const name = place?.editable ? `<h2><input type="text" class="t20tk-place-name" name="rename" value="${escapeHtml(place.name)}" aria-label="Nome"></h2>` : `<h2>${escapeHtml(place?.name ?? title)}</h2>`;
  const missing = place?.note ? `<p class="t20tk-place-note">${ico('alert')}${escapeHtml(place.note)}</p>` : '';
  // Com etiquetas, a descrição sai da vista e vira a dica do título: o cabeçalho fica baixo (Figma, revisão de 30/12).
  const hint = subtitle && chips.some(c => c?.text);
  const tip = hint ? ` data-tooltip="${subtitle.replace(/<[^>]*>/g, '').replaceAll('"', '&quot;')}"` : '';
  const heading = title || place ? `<div class="t20tk-titlebar-text"${tip}>${eyebrow ? `<p class="t20tk-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}${name}${subtitle ? `<p class="t20tk-subtitle${hint ? ' is-hint' : ''}">${subtitle}</p>` : ''}${chipsHTML(chips)}${missing}</div>` : '';
  // Planejador (Figma): retrato do personagem num anel no lugar do ícone da ferramenta.
  const hero = place ? `<button type="button" class="t20tk-hero-portrait t20tk-place-img" data-action="placeImg" aria-label="${place.canImg ? 'Trocar a imagem' : 'Imagem do lugar'}" ${place.canImg ? 'data-tooltip="Trocar a imagem"' : 'disabled'}><img src="${escapeHtml(place.img)}" alt=""></button>`
    : portrait ? `<span class="t20tk-hero-portrait"><img src="${escapeHtml(portrait)}" alt=""></span>` : `<span class="t20tk-hero-ico">${ico(toolInfo(tool)?.ico ?? 'home')}</span>`;
  // Os botões da ficha e quem age ficam numa segunda linha: o nome precisa da primeira.
  const extra = place?.buttons || buttons;
  const bar = extra ? `<div class="t20tk-place-tools">${extra}${person}</div>` : '';
  const titlebar = `<header class="t20tk-titlebar${extra ? ' has-bar' : ''}">${headerBgHTML({ actor, drawing: presetDrawing() })}${hero}${heading}${statsHTML(stats)}${extra ? '' : person}<span class="t20tk-head-tools">${paletteButton()}${themeButton(theme)}</span>${bar}</header>`;
  return { theme, titlebar };
}

/**
 * @param {object} o  { tool, extra, actor, who, eyebrow, title, subtitle }
 * @param {string} content  HTML da ferramenta
 */
export function toolFrame({ tool, extra = '', ...rest }, content = '') {
  const { theme, titlebar } = frameParts({ tool, ...rest });
  return `<div class="t20tk-shell t20tk-bz t20tk-frame ${themeClasses(theme)} ${extra}" ${themeAttrs(theme)} data-tool="${tool}">
    <div class="t20tk-main">${titlebar}${content}</div>
  </div>`;
}

/** Abre outra ferramenta para o mesmo personagem (ação "t20nav"). */
export async function navigateTool(app, target) {
  const tool = target?.dataset?.tool;
  const api = globalThis.game?.t20Toolkit;
  const actor = app?.actor ?? null;
  try {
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

/** Tempo em que o segundo clique ainda conta como clique duplo. */
const DOUBLE_CLICK = 400;
const running = new WeakMap(); // janela → ações em andamento

/**
 * Ação que grava, rola ou abre uma pergunta: um clique duplo faz uma vez só. O segundo clique no mesmo botão é
 * ignorado enquanto a primeira ação não termina; se ela espera uma resposta, a pergunta aberta vem para a frente.
 * Usar em DEFAULT_OPTIONS.actions. Botões de mais e menos ficam de fora: neles o clique repetido é de propósito.
 */
export const single = handler => async function (event, target) {
  const busy = running.get(this) ?? new Set();
  running.set(this, busy);
  const key = JSON.stringify({ ...target?.dataset });
  if (busy.has(key)) {
    const open = [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter(a => a.rendered && a.element?.classList?.contains('t20tk-dialog')).at(-1);
    open?.bringToFront?.();
    return undefined;
  }
  busy.add(key);
  const pause = new Promise(done => { setTimeout(done, DOUBLE_CLICK); });
  try { return await handler.call(this, event, target); } finally { pause.then(() => busy.delete(key)); }
};
