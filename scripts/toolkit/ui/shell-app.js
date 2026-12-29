/**
 * Painel do Toolkit: uma janela do Foundry com o menu lateral fixo, aberta pelo Início. O que é aberto de dentro dela
 * fica nela; o que é aberto de fora (ficha, mapa, token, chat, macro) ganha janela própria, sem o menu. Dentro do painel cada ferramenta desenha só o miolo
 * (barra de título + conteúdo) dentro dela. Trocar de ferramenta fecha a anterior e mostra a nova com uma
 * transição curta (View Transitions API, ~0,25 s). Cada ferramenta continua carregando só quando é aberta.
 *
 * Ferramenta migrada: no open, `new App({ ...hosted(), ... })` e `return present(app)`; reopen() (frame.js)
 * já sabe trazer de volta uma ferramenta hospedada. Só existe com a opção "painelCompleto"
 * ligada; sem ela, cada ferramenta tem a janela dela e o botão Toolkit abre atalhos/menu-personagem.js.
 */
import { MODULE_ID } from '../../constants.js';
import { navigateTool, sideMenuHTML, toolInfo, toolName, ico } from './frame.js';
import { getToolkitTheme, getToolkitPreset, themeClasses, themeAttrs, openAppearance } from './theme-controller.js';
import { actorClasses } from '../core/t20.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
export const SINGLE_WINDOW_SETTING = 'painelCompleto';

export function registerSingleWindowSetting({ gameRef = globalThis.game } = {}) {
  if (!gameRef?.settings?.register) return false;
  gameRef.settings.register(MODULE_ID, SINGLE_WINDOW_SETTING, {
    name: 'Painel completo do T20 Toolkit',
    hint: 'Ligado: o botão Toolkit abre uma janela grande com o Início e todas as ferramentas num menu lateral. Desligado: ele abre um menu pequeno, só com o que o personagem usa, e cada ferramenta tem a janela dela.',
    scope: 'client', config: true, type: Boolean, default: false, requiresReload: false
  });
  return true;
}

/** O painel completo (janela grande com menu) está ligado? */
export function singleWindow(gameRef = globalThis.game) {
  try { return gameRef?.settings?.get?.(MODULE_ID, SINGLE_WINDOW_SETTING) === true; } catch { return false; }
}

/** Roda `open` com as janelas criadas nele em janela própria, sem o menu das ferramentas. `open` chama hosted() antes de qualquer await. */
let forceAlone = false;
export function asAlone(open) {
  forceAlone = true;
  try { return open(); } finally { forceAlone = false; }
}

/** O último clique ou tecla foi dentro do painel? Decide onde a próxima ferramenta abre. */
let usedPanel = false;
for (const type of ['pointerdown', 'keydown']) globalThis.document?.addEventListener?.(type, ev => { usedPanel = !!shell?.element?.contains?.(ev.target); }, true);
const fromPanel = () => usedPanel && !!shell?.rendered;

/** Vai abrir `tool` fora do painel: se ela está no painel com o mesmo personagem, sai de lá (é uma janela por ferramenta). */
export async function leavePanel(tool, actor = null) {
  const app = shell?.current;
  if (!app || fromPanel() || toolOf(app) !== tool) return;
  // Ferramenta por personagem (o id traz o dele): a de outro personagem fica onde está. Grupo, Bases e afins são uma só.
  if (actor && app.actor && app.actor !== actor && app.id.endsWith(app.actor.id)) return;
  await app.close();
  if (shell?.closing) await shell.closing;
}

/** Opções extras do construtor: sem moldura do Foundry quando a ferramenta vai morar no painel. `panel`: sempre nele (Início). */
export function hosted({ alone = false, panel = false } = {}) {
  if (alone || forceAlone || !singleWindow() || (!panel && !fromPanel())) return { classes: ['t20tk-alone'] }; // janela própria, sem o menu das ferramentas (aberta de fora do Toolkit)
  return { window: { frame: false, positioned: false } };
}

export const isHosted = app => !!app?._t20Host;
const toolOf = app => app?.element?.querySelector?.('.t20tk-frame[data-tool]')?.dataset.tool ?? null;

/** Mostra a ferramenta: na janela única (se foi criada com hosted()) ou na janela própria. */
export async function present(app) {
  if (app?.options?.window?.frame === false) return showTool(app);
  await app.render({ force: true });
  return app;
}

let shell = null;

export async function showTool(app) {
  // Janela fechando (animação): espera terminar e abre outra.
  if (shell && !shell.rendered && shell.closing) await shell.closing;
  if (!shell) {
    // Tamanho do Figma (1440 × 900), sem passar da tela.
    const w = Math.min(1440, (globalThis.innerWidth || 1440) - 60), h = Math.min(900, (globalThis.innerHeight || 900) - 60);
    shell = new ToolkitShell({ position: { width: Math.max(900, w), height: Math.max(600, h) } });
  }
  const host = shell;
  if (!host.rendered) await host.render({ force: true });
  return host.show(app);
}

/** Troca o conteúdo com transição; sem a API (ou com movimento reduzido), troca direto. */
async function transition(update) {
  const doc = globalThis.document;
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (!doc?.startViewTransition || reduce || doc.hidden) return update();
  doc.documentElement.classList.add('t20tk-vt');
  let vt;
  try { vt = doc.startViewTransition(update); } catch { doc.documentElement.classList.remove('t20tk-vt'); return update(); }
  vt.finished.catch(() => {}).finally(() => doc.documentElement.classList.remove('t20tk-vt'));
  vt.ready.catch(() => {});
  return vt.updateCallbackDone;
}

export class ToolkitShell extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-janela',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-host-app'],
    tag: 'section',
    window: { title: 'T20 Toolkit', icon: 'fa-solid fa-dungeon', resizable: true },
    position: { width: 1440, height: 900 },
    actions: {
      t20tkShellPalette: () => openAppearance(),
      t20tkShellAlerts: function () { return navigateTool({ actor: this.current?.actor ?? this.actor }, { dataset: { tool: 'hub' } }); },
      t20tkShellMinimize: function () { return this.minimized ? this.maximize() : this.minimize(); }
    }
  };

  current = null;
  actor = null;
  closing = null;
  #queue = Promise.resolve();

  get tool() { return toolOf(this.current); }
  /** Barra de título do Figma: "T20 TOOLKIT · NOME DA FERRAMENTA". */
  get title() { const t = toolInfo(this.tool) ?? toolInfo('hub'); return `T20 Toolkit · ${toolName(t)}`; }
  get slot() { return this.element?.querySelector('.t20tk-host-slot') ?? null; }

  async _renderHTML() {
    const theme = getToolkitTheme();
    return `<div class="t20tk-shell t20tk-bz t20tk-host ${themeClasses(theme)}" ${themeAttrs(theme)}>
      <div class="t20tk-host-menu"></div><div class="t20tk-host-slot"></div></div>`;
  }

  /** Só o primeiro desenho monta a moldura; depois disso o miolo é das ferramentas. */
  _replaceHTML(result, content, options) {
    if (options.isFirstRender || !content.querySelector('.t20tk-host-slot')) content.innerHTML = result;
  }

  _onFirstRender() {
    const el = this.element;
    // Tokens de cor também na barra de título do Foundry (fora do miolo).
    const theme = getToolkitTheme();
    el.classList.add('t20tk-shell', ...themeClasses(theme).split(/\s+/).filter(Boolean));
    el.dataset.theme = theme;
    el.dataset.preset = getToolkitPreset();
    const close = el.querySelector('.window-header [data-action="close"]');
    close?.insertAdjacentHTML('beforebegin',
      `<button type="button" class="header-control t20tk-head-btn" data-action="t20tkShellAlerts" data-tooltip="Avisos e novidades (Início)" aria-label="Avisos e novidades">${ico('bell')}</button>`
      + `<button type="button" class="header-control t20tk-head-btn" data-action="t20tkShellPalette" data-tooltip="Aparência" aria-label="Aparência">${ico('palette')}</button>`
      + `<button type="button" class="header-control t20tk-head-btn" data-action="t20tkShellMinimize" data-tooltip="Minimizar" aria-label="Minimizar">${ico('minus')}</button>`);
    if (close) { close.classList.remove('fa-solid', 'fa-xmark'); close.innerHTML = ico('x'); }
    el.querySelector('.t20tk-host-menu')?.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn) return;
      event.preventDefault();
      const actor = this.current?.actor ?? this.actor;
      if (btn.dataset.shell === 'appearance') return openAppearance();
      if (btn.dataset.shell === 'sheet') return actor?.sheet?.render(true);
      if (btn.dataset.tool) return navigateTool({ actor }, btn);
    });
    this.#mark();
  }

  #mark() {
    const actor = this.current?.actor ?? this.actor ?? null;
    const classes = actor ? actorClasses(actor).map(c => `${c.name} ${c.level}`).join(' / ') : '';
    const role = globalThis.game?.user?.isGM ? 'Mestre' : 'Jogador';
    const menu = this.element?.querySelector('.t20tk-host-menu');
    if (menu) menu.innerHTML = sideMenuHTML(this.tool, { actor, who: [role, classes].filter(Boolean).join(' · ') });
    if (this.window?.title) this.window.title.textContent = this.title;
    const icon = this.window?.icon;
    if (icon) { icon.className = 'window-icon t20tk-ico'; icon.dataset.ico = toolInfo(this.tool)?.ico ?? 'home'; }
  }

  /** Prepara a ferramenta para morar aqui (uma vez por instância). */
  #adopt(app) {
    app._t20Host = this;
    if (app._t20Adopted) return;
    app._t20Adopted = true;
    const host = this;
    app._insertElement = function (element) {
      const slot = host.slot;
      if (slot) slot.append(element); else document.body.append(element);
    };
    const close = app.close.bind(app);
    app.close = (options = {}) => close({ ...options, animate: false });
    app.bringToFront = () => { host.bringToFront?.(); if (host.current !== app) host.show(app); };
    const onClose = app._onClose;
    app._onClose = function (options) {
      onClose?.call(this, options);
      if (host.current !== this) return;
      // Aberta só para uma escolha (Buscador vindo do Planejador): ao terminar, volta para quem chamou.
      const back = this._t20Return;
      if (back && host.rendered) { navigateTool({ actor: back.actor }, { dataset: { tool: back.tool } }); return; }
      // Fechada por conta própria (não pela troca): fecha a janela junto.
      host.current = null;
      if (host.rendered) host.close();
    };
  }

  show(app) {
    const run = this.#queue.then(() => this.#show(app));
    this.#queue = run.catch(() => {});
    return run;
  }

  async #show(app) {
    if (this.current === app && app.rendered && app.element?.isConnected) { this.bringToFront(); return app; }
    this.#adopt(app);
    const prev = this.current;
    if (app.closeWhenDone && prev && toolOf(prev)) app._t20Return = { tool: toolOf(prev), actor: prev.actor ?? null };
    this.current = app;
    if (app.actor) this.actor = app.actor;
    try {
      await transition(async () => {
        if (prev?.element) prev.element.hidden = true;
        if (app.rendered && app.element) { app.element.hidden = false; if (!app.element.isConnected) this.slot?.append(app.element); }
        else await app.render({ force: true });
        this.#mark();
      });
    } catch (error) {
      this.current = prev;
      if (prev?.element) prev.element.hidden = false;
      this.#mark();
      throw error;
    }
    if (prev && prev !== app && prev.rendered) await prev.close();
    this.bringToFront();
    return app;
  }

  close(options) {
    this.closing = super.close(options).finally(() => { this.closing = null; });
    return this.closing;
  }

  _onClose(options) {
    const c = this.current;
    this.current = null;
    if (c?.rendered) c.close();
    if (shell === this) shell = null;
    super._onClose?.(options);
  }
}
