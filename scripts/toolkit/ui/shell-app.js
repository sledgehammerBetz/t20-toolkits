/**
 * Janela única do Toolkit: uma janela do Foundry com o menu lateral fixo; cada ferramenta desenha só o miolo
 * (barra de título + conteúdo) dentro dela. Trocar de ferramenta fecha a anterior e mostra a nova com uma
 * transição curta (View Transitions API, ~0,25 s). Cada ferramenta continua carregando só quando é aberta.
 *
 * Ferramenta migrada: no open, `new App({ ...hosted(), ... })` e `return present(app)`; reopen() (frame.js)
 * já sabe trazer de volta uma ferramenta hospedada. Opção "janelaUnica" desligada: janelas separadas, como antes.
 */
import { MODULE_ID } from '../../constants.js';
import { navigateTool, railHTML } from './frame.js';
import { getToolkitTheme, themeClasses, themeAttrs } from './theme-controller.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
export const SINGLE_WINDOW_SETTING = 'janelaUnica';

export function registerSingleWindowSetting({ gameRef = globalThis.game } = {}) {
  if (!gameRef?.settings?.register) return false;
  gameRef.settings.register(MODULE_ID, SINGLE_WINDOW_SETTING, {
    name: 'Janela única do T20 Toolkit',
    hint: 'As ferramentas abrem todas na mesma janela, trocando pelo menu lateral. Desligado: cada ferramenta na sua janela.',
    scope: 'client', config: true, type: Boolean, default: true, requiresReload: false
  });
  return true;
}

export function singleWindow(gameRef = globalThis.game) {
  try { return gameRef?.settings?.get?.(MODULE_ID, SINGLE_WINDOW_SETTING) !== false; } catch { return true; }
}

/** Opções extras do construtor: sem moldura do Foundry quando a ferramenta vai morar na janela única. */
export function hosted() {
  return singleWindow() ? { window: { frame: false, positioned: false } } : {};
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
export const currentShell = () => shell;

export async function showTool(app) {
  // Janela fechando (animação): espera terminar e abre outra.
  if (shell && !shell.rendered && shell.closing) await shell.closing;
  if (!shell) shell = new ToolkitShell();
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
    position: { width: 1040, height: 760 }
  };

  current = null;
  actor = null;
  closing = null;
  #queue = Promise.resolve();

  get title() { return this.current?.title || 'T20 Toolkit'; }
  get slot() { return this.element?.querySelector('.t20tk-host-slot') ?? null; }

  async _renderHTML() {
    const theme = getToolkitTheme();
    return `<div class="t20tk-shell t20tk-bz t20tk-frame t20tk-host ${themeClasses(theme)}" ${themeAttrs(theme)}>
      ${railHTML(toolOf(this.current))}<div class="t20tk-host-slot"></div></div>`;
  }

  /** Só o primeiro desenho monta a moldura; depois disso o miolo é das ferramentas. */
  _replaceHTML(result, content, options) {
    if (options.isFirstRender || !content.querySelector('.t20tk-host-slot')) content.innerHTML = result;
  }

  _onFirstRender() {
    this.element.querySelector('.t20tk-rail')?.addEventListener('click', event => {
      const btn = event.target.closest('[data-tool]');
      if (!btn) return;
      event.preventDefault();
      navigateTool({ actor: this.current?.actor ?? this.actor }, btn);
    });
  }

  #mark() {
    const tool = toolOf(this.current);
    for (const b of this.element?.querySelectorAll('.t20tk-rail [data-tool]') ?? []) {
      if (b.dataset.tool === tool) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    if (this.window?.title) this.window.title.textContent = this.title;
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
