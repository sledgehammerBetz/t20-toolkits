/**
 * Menu do personagem: a janelinha que o botão Toolkit da ficha abre. Lista só o que este personagem usa (o mesmo
 * critério dos botões da ficha), com o que está pendente em cada um; cada linha abre a ferramenta em janela própria.
 * O que é do grupo ou do mestre fica no lugar dele: pasta do grupo, janela do Grupo, mapa e Painel do Mestre.
 * Quem liga "Painel completo" nas configurações continua com a janela grande (home/home-app.js).
 */
import { MODULE_ID, MODULE_VERSION } from '../../constants.js';
import { escapeHtml, actorClasses } from '../core/t20.js';
import { ico, toolInfo, toolName } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { getToolkitTheme, themeClasses, themeAttrs, openAppearance } from '../ui/theme-controller.js';
import { watchActor } from '../ui/live-refresh.js';
import { openReport } from '../beta.js';
import { TOOLKIT_FEATURES } from '../features.js';
import { homeSummary } from '../home/home-app.js';
import { sheetTools } from './ficha-botoes.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const featureOf = id => TOOLKIT_FEATURES.find(f => f.id === id);

/** Linhas do menu: [{ key, icon, name, note, warn }]. Pendência primeiro, depois a situação, depois a descrição. */
export function menuRows(actor) {
  const row = (id, summary = null) => {
    const key = id === 'leveler' ? 'planner' : id, tool = toolInfo(key);
    if (!tool || !game.t20Toolkit?.[key]?.open) return null;
    const todo = summary?.todo.find(t => t.tool === id), info = summary?.info.find(t => t.tool === id);
    return { key, icon: tool.ico, name: toolName(tool), note: todo?.text ?? info?.text ?? featureOf(id)?.short ?? '', warn: todo?.tone === 'warn' };
  };
  if (actor.type !== 'character') return [row('automacoes')].filter(Boolean);
  const summary = homeSummary(actor), t = sheetTools(actor, summary);
  return [...t.topo, ...t.magias, ...t.inventario, 'automacoes'].map(id => row(id, summary)).filter(Boolean);
}

export class MenuPersonagem extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-menu-app'],
    tag: 'section',
    window: { title: 'Toolkit', icon: 'fa-solid fa-book-open', resizable: false },
    position: { width: 340, height: 'auto' },
    actions: {
      openTool: function (event, target) { return this.openTool(target.dataset.tool); },
      pickActor: function (event, target) { return this.pick(target.dataset.id); },
      appearance: () => openAppearance(),
      report: function () { return openReport({ actor: this.actor }); }
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-menu-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this._hooks = [];
  }

  get title() { return this.actor ? `Toolkit: ${this.actor.name}` : 'Toolkit: escolha o personagem'; }

  async _renderHTML() {
    const line = (attrs, icon, name, note, warn = false) => `<li><button type="button" ${attrs}${warn ? ' data-warn' : ''}>${icon}<span><b>${escapeHtml(name)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ''}</span></button></li>`;
    const list = this.actor
      ? menuRows(this.actor).map(r => line(`data-action="openTool" data-tool="${r.key}"`, ico(r.icon), r.name, r.note, r.warn))
      : [...game.actors].filter(a => a.type === 'character' && a.isOwner).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        .map(a => line(`data-action="pickActor" data-id="${a.id}"`, ico('user'), a.name, actorClasses(a).map(c => `${c.name} ${c.level}`).join(' / ')));
    const theme = getToolkitTheme();
    return `<div class="t20tk-shell t20tk-bz t20tk-menu ${themeClasses(theme)}" ${themeAttrs(theme)}>
      <ul>${list.join('') || '<li class="t20tk-menu-none">Você não controla nenhum personagem.</li>'}</ul>
      <footer><button type="button" data-action="appearance">${ico('palette')}Aparência</button><button type="button" data-action="report">${ico('alert')}Relatar problema</button><small>${escapeHtml(MODULE_VERSION)}</small></footer>
    </div>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onFirstRender() { if (this.actor) watchActor(this); }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  /** Abre a ferramenta e sai da frente. */
  async openTool(key) {
    try { await game.t20Toolkit[key].open({ actor: this.actor, alone: true }); await this.close(); }
    catch (error) { console.error(`[T20 Toolkit] Falha ao abrir ${key}:`, error); ui.notifications?.error?.(error.message); }
  }

  async pick(id) {
    const actor = game.actors.get(id);
    await this.close();
    return actor ? openMenu({ actor }) : null;
  }
}

export async function openMenu({ actor = null } = {}) {
  const own = actor?.flags?.[MODULE_ID];
  if (own?.stash) return game.t20Toolkit.grupo.open({ view: 'estoque', alone: true });
  const existing = foundry.applications.instances.get(`t20tk-menu-${actor?.id ?? 'livre'}`);
  if (existing) { await existing.render({ force: true }); existing.bringToFront?.(); return existing; }
  return present(new MenuPersonagem({ actor, ...hosted({ alone: true }) }));
}
