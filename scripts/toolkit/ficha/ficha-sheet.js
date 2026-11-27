/**
 * Ficha modular do T20 Toolkit (Figma, página "Ficha"). É uma ficha a mais para personagens: o jogador escolhe em
 * "Ficha" (cabeçalho do ator) e a do sistema continua lá. Herda a ficha de abas do Tormenta20, então rolagens,
 * menu de contexto dos itens, arrastar e soltar, editores do diário e o modo de edição são os do sistema;
 * daqui vêm só o desenho e a organização (layout, agrupamento dos poderes, favoritos, densidade).
 *
 * Preferências por usuário (configuração `fichaPrefs`): { modelo, atores: { [actorId]: layout } }.
 */
import { MODULE_ID } from '../../constants.js';
import { originTag } from '../planner/origin-tags.js';
import { fold, escapeHtml } from '../core/t20.js';
import {
  normalizeLayout, DEFAULT_LAYOUT, setBlockMode, setBlockHost, moveBlock, NO_FOLDER, powerFolder, POWER_TYPES,
  folderName, renameFolder, removeFolder
} from './ficha-rules.js';
import { fichaHTML } from './ficha-view.js';
import { duplicateCount, removeDuplicates } from '../planner/duplicates.js';
import {
  TOOLKIT_PRESETS, getToolkitTheme, getToolkitPreset, getToolkitThemeChoice, setToolkitPreset, setToolkitTheme,
  paintTheme, openAppearance
} from '../ui/theme-controller.js';
import { toolkitDialog } from '../ui/dialog.js';
import { captureState, restoreState } from '../ui/render.js';
import { tempLines, clearTemp } from '../core/temporarios.js';

export const FICHA_PREFS_SETTING = 'fichaPrefs';
export const FICHA_SHEET_LABEL = 'Ficha modular (T20 Toolkit)';
const BASE_SHEET = 'tormenta20.ActorSheetT20CharacterTabbed';
const STYLE_HREF = `modules/${MODULE_ID}/styles/toolkit-ficha.css`;

export function registerFichaSettings({ gameRef = globalThis.game } = {}) {
  gameRef?.settings?.register?.(MODULE_ID, FICHA_PREFS_SETTING, {
    name: 'Ficha modular: layout', scope: 'user', config: false, type: Object, default: {}
  });
}

function readPrefs() {
  try { return foundry.utils.deepClone(game.settings.get(MODULE_ID, FICHA_PREFS_SETTING) ?? {}); } catch { return {}; }
}
const writePrefs = prefs => game.settings.set(MODULE_ID, FICHA_PREFS_SETTING, prefs);

/** Layout da ficha deste ator para o usuário atual: o próprio, senão o modelo, senão o do Figma. */
export function fichaLayout(actorId, prefs = readPrefs()) {
  return normalizeLayout(prefs.atores?.[actorId] ?? prefs.modelo ?? DEFAULT_LAYOUT);
}
export async function saveFichaLayout(actorId, layout) {
  const prefs = readPrefs();
  prefs.atores = { ...(prefs.atores ?? {}), [actorId]: normalizeLayout(layout) };
  await writePrefs(prefs);
}
export async function saveFichaModel(layout) {
  const prefs = readPrefs();
  prefs.modelo = normalizeLayout(layout);
  await writePrefs(prefs);
}

/** Partes do sistema renderizadas com os mesmos dados da ficha. */
function renderPartial(name, data) {
  const p = globalThis.Handlebars?.partials?.[name];
  if (!p) return '';
  const fn = typeof p === 'function' ? p : Handlebars.compile(p);
  try { return fn(data, { allowProtoMethodsByDefault: true, allowProtoPropertiesByDefault: true }); }
  catch (error) { console.error(`[T20 Toolkit] Ficha: parte ${name} do sistema falhou`, error); return ''; }
}

function ensureStyle(doc = globalThis.document) {
  if (!doc?.head || doc.querySelector(`link[href^="${STYLE_HREF}"]`)) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet'; link.href = STYLE_HREF;
  doc.head.append(link);
}

export function makeFichaSheet(Base) {
  return class T20ToolkitFicha extends Base {
    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        classes: ['tormenta20', 'sheet', 'actor', 'character', 't20tk-ficha-app'],
        width: 1000, height: 820,
        tabs: [{ navSelector: '.t20tk-fc-tabs', contentSelector: '.t20tk-fc-body', initial: 'resumo' }],
        // Quem rola é a aba (.tab ganha overflow do CSS do sistema), não só o corpo.
        scrollY: ['.t20tk-fc-body', '.t20tk-fc-pane', '.t20tk-fc-panel']
      });
    }

    _fcCollapsed = new Set();
    _fcFilter = '';
    _fcPanel = false;
    _fcAllSkills = false;

    get layout() { return 'character-tabbed'; }
    _fcLayout() { return fichaLayout(this.actor.id); }

    _getHeaderButtons() {
      const buttons = super._getHeaderButtons();
      buttons.unshift({ label: 'Personalizar', class: 't20tk-fc-customize', icon: 'fa-solid fa-paintbrush', onclick: () => this._fcTogglePanel() });
      return buttons;
    }

    /**
     * Redesenhar (soltar poder numa pasta, favoritar, renomear…) não volta a ficha para o topo: guarda a rolagem de
     * todas as áreas da janela antes e devolve depois, também no quadro seguinte. Quem rola é a aba (.tab), que o
     * `scrollY` não cobria; isto segura também áreas que o CSS do sistema venha a tornar roláveis.
     */
    async _render(force, options) {
      const before = this.element?.[0]?.querySelector?.('.window-content');
      const state = before?.querySelector('.t20tk-ficha') ? captureState(before) : null;
      await super._render(force, options);
      const after = this.element?.[0]?.querySelector?.('.window-content');
      if (state && after?.querySelector('.t20tk-ficha')) restoreState(after, state);
    }

    async _renderInner(data) {
      if (data.limited) return super._renderInner(data);
      ensureStyle();
      const layout = this._fcLayout();
      const history = this.actor.getFlag(MODULE_ID, 'history') ?? {};
      const typeLabel = t => { const k = CONFIG.T20?.powerType?.[t]; return POWER_TYPES[t] ?? (k ? game.i18n.localize(k) : t); };
      const ctx = {
        layout, theme: getToolkitTheme(), preset: getToolkitPreset(),
        owner: this.actor.isOwner, editable: this.isEditable, editMode: !!data.editMode,
        temps: { ...tempLines(this.actor), clearable: this.actor.isOwner },
        duplicates: this.actor.isOwner ? duplicateCount([...this.actor.items], MODULE_ID) : 0,
        preparation: !!data.isPreparationCaster,
        partial: name => renderPartial(name, data),
        level: p => Number(p.flags?.[MODULE_ID]?.plannerLevel) || 0,
        levelTag: p => { const t = originTag(p.flags?.[MODULE_ID] ?? {}, history); return t ? `Nv ${t.text.replace('º', '')}` : null; },
        typeLabel, folder: p => powerFolder(p, MODULE_ID),
        collapsed: this._fcCollapsed, filter: this._fcFilter, showAllSkills: this._fcAllSkills,
        panel: { presets: TOOLKIT_PRESETS.filter(p => p.group === 'base'), preset: getToolkitPreset(), mode: getToolkitThemeChoice() || 'foundry', open: this._fcPanel }
      };
      const html = $(fichaHTML(data, ctx));
      this.form = html.filter((_i, el) => el instanceof HTMLFormElement)[0] ?? html.find('form')[0];
      return html;
    }

    activateListeners(html) {
      super.activateListeners(html);
      const root = html?.[0] ?? html;
      if (!root?.querySelector || !root.classList?.contains('t20tk-ficha')) return;
      const tabs = this._tabs?.[0];
      if (tabs && !root.querySelector(`.t20tk-fc-pane[data-tab="${tabs.active}"]`)) tabs.activate('resumo');
      root.addEventListener('click', ev => this._fcOnClick(ev));
      root.addEventListener('change', ev => this._fcOnChange(ev));
      root.addEventListener('keydown', ev => {
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('[data-fc="skill"]')) { ev.preventDefault(); ev.target.click(); }
      });
      const filter = root.querySelector('[data-fc="filter"]');
      filter?.addEventListener('input', () => { this._fcFilter = filter.value; this._fcApplyFilter(root); });
      if (this._fcFilter) this._fcApplyFilter(root);
      this._fcBindLayoutDrag(root);
      // Realce da pasta sob o poder arrastado.
      for (const g of root.querySelectorAll('[data-fc-folder]')) {
        g.addEventListener('dragover', () => g.classList.add('is-drop'));
        g.addEventListener('dragleave', ev => { if (!g.contains(ev.relatedTarget)) g.classList.remove('is-drop'); });
        g.addEventListener('drop', () => g.classList.remove('is-drop'));
      }
    }

    _fcApplyFilter(root) {
      const q = fold(this._fcFilter.trim());
      for (const g of root.querySelectorAll('[data-fc-block="poderes"] .t20tk-fc-group')) {
        let shown = 0;
        for (const row of g.querySelectorAll('.t20tk-fc-row')) {
          const ok = !q || fold(row.dataset.fcName).includes(q);
          row.hidden = !ok; if (ok) shown++;
        }
        g.hidden = !!q && !shown;
      }
    }

    async _fcOnClick(ev) {
      const el = ev.target.closest?.('[data-fc]');
      if (!el || el.matches('input[type="search"]')) return;
      const act = el.dataset.fc;
      const li = el.closest('[data-item-id]');
      const item = li ? this.actor.items.get(li.dataset.itemId) : null;
      const set = async next => { await saveFichaLayout(this.actor.id, next); this.render(); };
      switch (act) {
        case 'use': {
          // Mesmo critério do _onItemRoll do sistema (Shift inverte a janela de configuração).
          ev.preventDefault();
          if (!item) return;
          const usageDefault = game.settings.get('tormenta20', 'UsageConfig') === 'default';
          const hasOptions = !!item.validOnUseEffects?.length || !!item.system?.rolls?.length;
          return item.roll({ configureDialog: hasOptions && (usageDefault ? !ev.shiftKey : ev.shiftKey), event: ev });
        }
        case 'dedupe': ev.preventDefault(); return removeDuplicates(this.actor);
        case 'fav': ev.preventDefault(); return item?.setFlag('tormenta20', 'favorito', !item.getFlag('tormenta20', 'favorito'));
        case 'prepare': ev.preventDefault(); return item?.update({ 'system.preparada': !item.system.preparada });
        case 'summary': {
          ev.preventDefault();
          const full = li?.querySelector('.t20tk-fc-row-full');
          if (full) { full.hidden = !full.hidden; li.classList.toggle('is-open', !full.hidden); }
          return;
        }
        case 'attr': return this.actor.rollAtributo(el.dataset.key, { event: ev, message: true });
        case 'skill': return this.actor.rollPericia(el.dataset.key, { event: ev, message: true });
        case 'all-skills': this._fcAllSkills = !this._fcAllSkills; return this.render();
        case 'temp-clear': ev.preventDefault(); return clearTemp(this.actor, el.dataset.key);
        case 'collapse': {
          const g = el.closest('[data-fc-group]');
          const key = `${g.closest('[data-fc-block="magias"]') ? 'm' : 'p'}:${g.dataset.fcGroup}`;
          if (this._fcCollapsed.has(key)) this._fcCollapsed.delete(key); else this._fcCollapsed.add(key);
          g.classList.toggle('is-collapsed', this._fcCollapsed.has(key));
          el.setAttribute('aria-expanded', String(!this._fcCollapsed.has(key)));
          return;
        }
        case 'group': return set({ ...this._fcLayout(), grouping: el.dataset.value });
        case 'new-folder': return this._fcNewFolder();
        case 'rename-folder': ev.preventDefault(); ev.stopPropagation(); return this._fcRenameFolder(el.closest('[data-fc-folder]')?.dataset.fcFolder);
        case 'delete-folder': ev.preventDefault(); ev.stopPropagation(); return this._fcDeleteFolder(el.closest('[data-fc-folder]')?.dataset.fcFolder);
        case 'edit': {
          const { MODES } = this.constructor;
          this._mode = this._mode === MODES.EDIT ? MODES.PLAY : MODES.EDIT;
          await this.submit();
          return this.render();
        }
        case 'panel-close': return this._fcTogglePanel(false);
        case 'preset': await setToolkitPreset(el.dataset.t20Preset); paintTheme(getToolkitTheme()); return;
        case 'appearance': return openAppearance();
        case 'mode': await setToolkitTheme(el.dataset.t20Mode); paintTheme(getToolkitTheme()); return;
        case 'block-mode': return set(setBlockMode(this._fcLayout(), el.closest('[data-fc-lblock]').dataset.fcLblock, el.dataset.value));
        case 'density': return set({ ...this._fcLayout(), density: el.dataset.value });
        case 'layout-reset': return set(DEFAULT_LAYOUT);
        case 'layout-model':
          await saveFichaModel(this._fcLayout());
          return ui.notifications?.info?.('Layout salvo como modelo: vale para as fichas que você ainda não personalizou.');
        default: return;
      }
    }

    async _fcOnChange(ev) {
      const el = ev.target;
      if (el.dataset?.fc !== 'block-host') return;
      ev.stopPropagation();
      await saveFichaLayout(this.actor.id, setBlockHost(this._fcLayout(), el.closest('[data-fc-lblock]').dataset.fcLblock, el.value));
      this.render();
    }

    /** O seletor "em …" do painel não é campo do ator: não deixa o formulário salvar por ele. */
    async _onChangeInput(event) {
      if (event.target?.closest?.('.t20tk-fc-panel') || event.target?.dataset?.fc === 'filter') return;
      return super._onChangeInput(event);
    }

    _fcTogglePanel(open = !this._fcPanel) {
      this._fcPanel = open;
      const panel = this.element?.[0]?.querySelector?.('.t20tk-fc-panel');
      if (panel) panel.hidden = !open;
    }

    async _fcNewFolder() {
      const name = await toolkitDialog().prompt({
        window: { title: 'Nova pasta de poderes' },
        content: '<label>Nome da pasta <input name="pasta" type="text" autofocus></label>',
        ok: { label: 'Criar', callback: (_e, button) => button.form.elements.pasta.value }
      }).catch(() => null);
      const n = String(name ?? '').trim();
      if (!n || n === NO_FOLDER) return;
      const l = this._fcLayout();
      await saveFichaLayout(this.actor.id, { ...l, folders: [...l.folders, n] });
      this.render();
    }

    /** Poderes do ator que estão na pasta `name`. */
    _fcFolderPowers(name) {
      return this.actor.items.filter(i => i.type === 'poder' && powerFolder(i, MODULE_ID) === name);
    }

    /** Pastas que existem nesta ficha: as do layout e as que só vêm dos poderes. */
    _fcFolderNames() {
      const names = new Set(this._fcLayout().folders);
      for (const i of this.actor.items) if (i.type === 'poder') names.add(powerFolder(i, MODULE_ID));
      names.delete(NO_FOLDER);
      return names;
    }

    /** Renomeia a pasta: muda no layout e leva os poderes dela junto. */
    async _fcRenameFolder(from) {
      if (!from || from === NO_FOLDER || !this.actor.isOwner) return;
      const raw = await toolkitDialog().prompt({
        window: { title: 'Renomear pasta' },
        content: `<label>Novo nome <input name="pasta" type="text" value="${escapeHtml(from)}" autofocus></label>`,
        ok: { label: 'Renomear', callback: (_e, button) => button.form.elements.pasta.value }
      }).catch(() => null);
      if (raw === null || String(raw).trim() === from) return;
      const to = folderName(raw, this._fcFolderNames(), from);
      if (!to) {
        const n = String(raw ?? '').trim();
        if (n) ui.notifications?.warn?.(n === NO_FOLDER ? `"${NO_FOLDER}" não pode ser nome de pasta.` : `Já existe uma pasta chamada "${n}".`);
        return;
      }
      await saveFichaLayout(this.actor.id, renameFolder(this._fcLayout(), from, to));
      if (this._fcCollapsed.delete(`p:${from}`)) this._fcCollapsed.add(`p:${to}`);
      const powers = this._fcFolderPowers(from);
      if (powers.length) await this.actor.updateEmbeddedDocuments('Item', powers.map(i => ({ _id: i.id, [`flags.${MODULE_ID}.pasta`]: to })));
      this.render();
    }

    /** Apaga a pasta: some do layout e os poderes dela voltam para "Sem pasta". */
    async _fcDeleteFolder(name) {
      if (!name || name === NO_FOLDER || !this.actor.isOwner) return;
      const powers = this._fcFolderPowers(name);
      const n = powers.length;
      const ok = await toolkitDialog().confirm({
        window: { title: 'Apagar pasta' },
        content: `<p>Apagar a pasta <b>${escapeHtml(name)}</b>?${n ? ` ${n === 1 ? 'O poder dela volta' : `Os ${n} poderes dela voltam`} para "${NO_FOLDER}".` : ''}</p>`,
        rejectClose: false
      }).catch(() => false);
      if (!ok) return;
      await saveFichaLayout(this.actor.id, removeFolder(this._fcLayout(), name));
      this._fcCollapsed.delete(`p:${name}`);
      if (n) await this.actor.updateEmbeddedDocuments('Item', powers.map(i => ({ _id: i.id, [`flags.${MODULE_ID}.-=pasta`]: null })));
      this.render();
    }

    /** Soltar um poder da própria ficha numa pasta muda a pasta; o resto segue o sistema. */
    async _onDropItem(event, data) {
      const folderEl = event.target?.closest?.('[data-fc-folder]');
      if (folderEl && this._fcLayout().grouping === 'pastas') {
        const item = await Item.implementation.fromDropData(data).catch(() => null);
        if (item?.parent?.id === this.actor.id) {
          const f = folderEl.dataset.fcFolder;
          if (f === NO_FOLDER) await item.unsetFlag(MODULE_ID, 'pasta');
          else await item.setFlag(MODULE_ID, 'pasta', f);
          return;
        }
      }
      return super._onDropItem(event, data);
    }

    /** Reordenar blocos no painel (arrastar a linha). */
    _fcBindLayoutDrag(root) {
      let dragged = null;
      for (const row of root.querySelectorAll('.t20tk-fc-lrow')) {
        row.addEventListener('dragstart', ev => { dragged = row.dataset.fcLblock; ev.stopPropagation(); ev.dataTransfer?.setData('text/plain', `t20tk-fc:${dragged}`); row.classList.add('is-dragging'); });
        row.addEventListener('dragend', () => { row.classList.remove('is-dragging'); dragged = null; });
        row.addEventListener('dragover', ev => { if (dragged) { ev.preventDefault(); ev.stopPropagation(); } });
        row.addEventListener('drop', async ev => {
          if (!dragged) return;
          ev.preventDefault(); ev.stopPropagation();
          const target = row.dataset.fcLblock;
          const rect = row.getBoundingClientRect();
          const after = ev.clientY > rect.top + rect.height / 2;
          const l = this._fcLayout();
          const ids = l.blocks.map(b => b.id);
          const before = after ? ids[ids.indexOf(target) + 1] ?? null : target;
          const id = dragged; dragged = null;
          await saveFichaLayout(this.actor.id, moveBlock(l, id, before === id ? null : before));
          this.render();
        });
      }
    }
  };
}

/** Registra a ficha (sem virar padrão). Precisa da ficha de abas do sistema já registrada. */
export function registerFichaSheet({ config = globalThis.CONFIG, system = globalThis.tormenta20 } = {}) {
  // No setup o CONFIG.Actor.sheetClasses ainda está vazio (o Foundry monta depois); o sistema expõe a classe.
  const Base = system?.applications?.ActorSheetT20CharacterTabbed ?? config?.Actor?.sheetClasses?.character?.[BASE_SHEET]?.cls;
  if (!Base) { console.warn('[T20 Toolkit] Ficha modular: ficha de abas do Tormenta20 não encontrada; ficha não registrada.'); return null; }
  const Sheet = makeFichaSheet(Base);
  foundry.documents.collections.Actors.registerSheet(MODULE_ID, Sheet, { types: ['character'], makeDefault: false, label: FICHA_SHEET_LABEL });
  return Sheet;
}
