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
import { searchWords, matchesWords } from '../core/search.js';
import {
  normalizeLayout, DEFAULT_LAYOUT, setBlockMode, setBlockHost, moveBlock, NO_FOLDER, powerFolder, POWER_TYPES,
  folderName, renameFolder, removeFolder, parseQuick, applyQuick, quickText, spellPlan, effectDuration
} from './ficha-rules.js';
import { fichaHTML } from './ficha-view.js';
import { duplicateCount, removeDuplicates } from '../planner/duplicates.js';
import {
  TOOLKIT_PRESETS, getToolkitTheme, getToolkitPreset, getToolkitThemeChoice, setToolkitPreset, setToolkitTheme,
  MY_PRESET, getMyPalette, presetDrawing, paintTheme
} from '../ui/theme-controller.js';
import { getHeader, setHeaderDrawing } from '../ui/cabecalho.js';
import { swatchColors } from '../ui/appearance-app.js';

import { toolkitDialog } from '../ui/dialog.js';
import { captureState, restoreState } from '../ui/render.js';
import { tempLines, clearTemp } from '../core/temporarios.js';
import { offerUndo, mountUndo } from '../ui/undo-toast.js';
import { useState, SETTING_USES } from '../poderes/registro.js';
import { applyCondition, removeCondition, SYSTEM_CONDITIONS, DAY_FLAG, remainingOf } from '../condicoes/condicoes-actions.js';
import { EXPIRY_FLAG } from '../core/expiry.js';
import { pmLimit, baseCastCost } from '../magias/magias-rules.js';
import { defyLimit } from '../combate/morte-actions.js';

export const FICHA_PREFS_SETTING = 'fichaPrefs';
/** Tipos de item contados na aba Inventário. */
const INVENTORY_TYPES = ['arma', 'armadura', 'equipamento', 'consumivel', 'tesouro'];
export const FICHA_SHEET_LABEL = 'Ficha modular (T20 Toolkit)';
const BASE_SHEET = 'tormenta20.ActorSheetT20CharacterTabbed';
const STYLE_HREF = `modules/${MODULE_ID}/styles/toolkit-ficha.css`;
/** Custo por círculo, só para magias sem custo gravado no item. */
const SPELL_COST = { 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 };
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };

/**
 * Lançar com aprimoramentos escolhidos na ficha (melhoria 3): a janela de uso do sistema abre já com eles marcados.
 * Um só gancho para todas as fichas; vale para a próxima janela daquela magia, por alguns segundos.
 */
let pendingCast = null;
let castHook = false;
function prefillAbilityDialog(app, html) {
  const p = pendingCast;
  if (!p || Date.now() - p.at > 15000 || app?.item?.id !== p.itemId) return;
  pendingCast = null;
  const el = app.element?.[0] ?? html?.[0] ?? html;
  const form = el?.querySelector?.('form') ?? el;
  for (const [id, qty] of Object.entries(p.picks)) {
    const input = form?.querySelector?.(`input[name="aprs.${CSS.escape(id)}.aplica"]`);
    if (!input) continue;
    if (input.type === 'checkbox') input.checked = qty > 0;
    else input.value = String(qty);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
function castWithPicks(item, picks) {
  if (!castHook) { Hooks.on('renderAbilityUseDialog', (app, html) => { try { prefillAbilityDialog(app, html); } catch (error) { console.error('[T20 Toolkit] Ficha:', error); } }); castHook = true; }
  pendingCast = { itemId: item.id, picks, at: Date.now() };
}

/**
 * Seletores que acham de novo o controle com foco depois do redesenho (o Foundry troca o HTML inteiro da ficha).
 * Do mais exato ao mais solto: o segundo ignora a pasta, para o foco seguir o poder que mudou de pasta.
 */
const FOCUS_ATTRS = ['data-fc', 'data-value', 'data-key', 'data-dir', 'data-tab', 'data-t20-preset', 'data-t20-mode'];
const FOCUS_SCOPES = ['data-fc-block', 'data-fc-group', 'data-fc-lblock', 'data-item-id', 'data-upg'];
function focusSelectors(el, root) {
  if (!el || !root?.contains?.(el)) return null;
  const own = el.closest('[data-fc], [data-tab].t20tk-fc-tab');
  if (!own || !root.contains(own)) return null;
  const sel = FOCUS_ATTRS.filter(a => own.hasAttribute(a)).map(a => `[${a}="${CSS.escape(own.getAttribute(a))}"]`).join('');
  if (!sel) return null;
  const scopes = [];
  for (let n = own.parentElement; n && n !== root; n = n.parentElement) {
    for (const a of FOCUS_SCOPES) if (n.hasAttribute?.(a)) scopes.unshift([a, `[${a}="${CSS.escape(n.getAttribute(a))}"]`]);
  }
  const full = [...scopes.map(s => s[1]), sel].join(' ');
  const loose = [...scopes.filter(s => s[0] !== 'data-fc-group').map(s => s[1]), sel].join(' ');
  return full === loose ? [full] : [full, loose];
}
function refocus(root, selectors) {
  for (const s of selectors ?? []) {
    const el = [...root.querySelectorAll(s)].find(e => e.getClientRects().length);
    if (el) { el.focus({ preventScroll: true }); return true; }
  }
  return false;
}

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
        // Acima de 1080px a ficha mostra o painel lateral (Direção B); abaixo, o cabeçalho do tablet.
        width: 1200, height: 860,
        tabs: [{ navSelector: '.t20tk-fc-tabs', contentSelector: '.t20tk-fc-body', initial: 'resumo' }],
        // Quem rola é a aba (.tab ganha overflow do CSS do sistema), não só o corpo.
        scrollY: ['.t20tk-fc-side', '.t20tk-fc-body', '.t20tk-fc-pane', '.t20tk-fc-panel']
      });
    }

    _fcCollapsed = new Set();
    /** Busca de cada bloco com lista: { poderes, magias, inventario }. */
    _fcFilter = {};
    _fcPanel = false;
    _fcAllSkills = false;
    /** Linhas abertas (nome clicado): continuam abertas depois do redesenho. */
    _fcOpen = new Set();
    /** Aprimoramentos escolhidos por magia: itemId → { efeitoId: vezes }. Só na memória desta janela. */
    _fcPicks = new Map();
    /** Última mudança rápida de PV/PM, para o "Desfazer". */
    _fcLast = null;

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
      // Foco de teclado: o controle com foco agora, ou o que acabou de ser usado (o clique pode abrir um diálogo
      // e o foco sair da ficha antes do redesenho). Só vale por alguns segundos, para não roubar o foco depois.
      const active = globalThis.document?.activeElement;
      const hint = this._fcFocusHint && Date.now() - this._fcFocusHint.at < 4000 ? this._fcFocusHint.sels : null;
      const sels = focusSelectors(active, before) ?? ((!active || active === document.body) ? hint : null);
      this._fcFocusHint = null;
      await super._render(force, options);
      const after = this.element?.[0]?.querySelector?.('.window-content');
      if (state && after?.querySelector('.t20tk-ficha')) restoreState(after, state);
      if (sels && after && !after.contains(document.activeElement)) refocus(after, sels);
      this._fcHeaderButton();
    }

    /** O botão Personalizar da barra de título (um <a> do Foundry) passa a receber foco e Enter/Espaço (FM1). */
    _fcHeaderButton() {
      const btn = this.element?.[0]?.querySelector?.('.window-header .t20tk-fc-customize');
      if (!btn) return null;
      btn.setAttribute('aria-expanded', String(!!this._fcPanel));
      if (btn.dataset.fcKeys) return btn;
      btn.dataset.fcKeys = '1';
      btn.setAttribute('role', 'button');
      btn.tabIndex = 0;
      btn.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); this._fcTogglePanel(); }
      });
      return btn;
    }

    /** Onde o aviso com Desfazer mora: o <form> da ficha, achado de novo a cada render. */
    _fcUndoHost() {
      const sheet = this;
      this._fcUndo ??= { get element() { return sheet.element?.[0]?.querySelector?.('.t20tk-ficha') ?? null; } };
      return this._fcUndo;
    }

    /** Abas (FA1): aria-selected e tabindex seguem a aba ativa. */
    _fcSyncTabs(root = this.element?.[0]) {
      for (const t of root?.querySelectorAll?.('.t20tk-fc-tab') ?? []) {
        const on = t.classList.contains('active');
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
      }
    }

    _onChangeTab(event, tabs, active) {
      super._onChangeTab?.(event, tabs, active);
      this._fcSyncTabs();
    }

    /** Teclado nas abas: Enter/Espaço ativam; setas, Home e End andam e já ativam (padrão do WAI-ARIA). */
    _fcTabKey(ev) {
      const tab = ev.target.closest?.('.t20tk-fc-tab');
      const all = [...(tab?.parentElement?.querySelectorAll('.t20tk-fc-tab') ?? [])];
      if (!tab || !all.length) return;
      const i = all.indexOf(tab);
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[ev.key];
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tab.click(); return; }
      if (to === undefined) return;
      ev.preventDefault();
      const next = all[(to + all.length) % all.length];
      next.focus();
      next.click();
    }

    async _renderInner(data) {
      if (data.limited) return super._renderInner(data);
      ensureStyle();
      const layout = this._fcLayout();
      const history = this.actor.getFlag(MODULE_ID, 'history') ?? {};
      const spells = new Map();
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
        counts: this._fcCounts(),
        quick: this.actor.isOwner && !data.editMode,
        last: this._fcLast ? quickText(this._fcLast) : null,
        conds: data.editMode ? null : { list: this._fcConds(), canEdit: this.actor.isOwner },
        uses: item => this._fcUses(item),
        usesBlock: setting(SETTING_USES, 'avisar') === 'bloquear' && !game.user.isGM,
        spell: item => this._fcSpell(item, spells),
        open: this._fcOpen,
        headerActor: this.actor, header: getHeader(), drawing: presetDrawing(),
        panel: {
          presets: TOOLKIT_PRESETS.map(p => ({ ...p, colors: swatchColors(p.id, ['bg-surface', 'accent']) })), preset: getToolkitPreset(),
          mode: getToolkitThemeChoice() || 'foundry', open: this._fcPanel, header: getHeader(), drawing: presetDrawing()
        }
      };
      const html = $(fichaHTML(data, ctx));
      this.form = html.filter((_i, el) => el instanceof HTMLFormElement)[0] ?? html.find('form')[0];
      return html;
    }

    /** Contadores das abas (Figma "Aba"): itens do inventário e efeitos ativos; poderes e magias vêm do getData. */
    _fcCounts() {
      const items = [...(this.actor.items ?? [])];
      return {
        inventario: items.filter(i => INVENTORY_TYPES.includes(i.type)).length,
        efeitos: [...(this.actor.effects ?? [])].filter(e => !e.disabled).length
      };
    }

    /** Contador de usos do poder (melhoria 2), ou null sem limite ou com o contador desligado. */
    _fcUses(data) {
      if (setting(SETTING_USES, 'avisar') === 'off') return null;
      const doc = this.actor.items.get(data?._id);
      try { return doc ? useState(this.actor, doc) : null; } catch { return null; }
    }

    /** Custo da magia com os aprimoramentos escolhidos (melhoria 3). `cache` vale para um render. */
    _fcSpell(data, cache = new Map()) {
      if (cache.has(data?._id)) return cache.get(data._id);
      const doc = this.actor.items.get(data?._id);
      if (!doc || doc.type !== 'magia') return null;
      const sys = this.actor.system ?? {};
      const custoPM = Number(sys.modificadores?.custoPM) || 0;
      const raw = doc.system?.ativacao?.custo;
      const custo = raw === undefined || raw === null || raw === '' ? (SPELL_COST[Number(doc.system?.circulo) || 1] ?? 1) : Number(raw) || 0;
      let effects = [];
      try { effects = doc.validOnUseEffects ?? []; } catch { effects = []; }
      const upgrades = effects.map(e => {
        const f = e.flags?.tormenta20 ?? {};
        const truque = (f.custo === '' || f.custo === undefined) && !!f.self;
        return { id: e.id, name: e.name, cost: truque ? 'Truque' : (f.custo ?? ''), repeat: !!f.aumenta, truque };
      });
      const base = pmLimit({ type: this.actor.type, level: sys.attributes?.nivel?.value, nd: sys.attributes?.nd });
      const limit = base === null ? null : base + defyLimit(this.actor);
      const plan = { ...spellPlan({ base: custo, custoPM, upgrades, picks: this._fcPicks.get(doc.id) ?? {}, limit }), base: baseCastCost({ custo, custoPM }) };
      cache.set(doc.id, plan);
      return plan;
    }

    /**
     * Condições e efeitos temporários (melhoria 1): condições do sistema contam como ruins; outros efeitos
     * temporários ativos (Bênção, Escudo da Fé…), como bons. Aprimoramentos de uso (onuse) ficam de fora.
     */
    _fcConds() {
      const statuses = new Set(SYSTEM_CONDITIONS);
      const named = id => { const s = (CONFIG.statusEffects ?? []).find(x => x.id === id); return s?.name ? game.i18n.localize(s.name) : id; };
      const dur = e => {
        const left = remainingOf(e);
        if (left) return left;
        const d = e._source?.duration ?? e.duration ?? {};
        return effectDuration({
          rounds: d.rounds, turns: d.turns, seconds: d.seconds, scene: !!e.flags?.tormenta20?.durationScene,
          untilTurn: !!e.flags?.[MODULE_ID]?.[EXPIRY_FLAG], dia: e.flags?.[MODULE_ID]?.[DAY_FLAG] ?? null
        });
      };
      const out = [];
      const seen = new Set();
      for (const e of this.actor.effects ?? []) {
        if (e.disabled || e.flags?.tormenta20?.onuse) continue;
        const ids = [...(e.statuses ?? [])].filter(id => statuses.has(id));
        if (ids.length) {
          for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, kind: 'status', name: named(id), dur: dur(e), good: false }); }
        } else if (e.isTemporary) {
          out.push({ id: e.id, kind: 'effect', name: e.name, dur: dur(e), good: true });
        }
      }
      return out;
    }

    /**
     * Dano/Cura e Gastar/Recuperar (melhoria 5). `delta` < 0 tira (temporários primeiro), > 0 devolve até o
     * máximo. Guarda o antes para o "Desfazer". O Sangrando automático do sistema segue como está.
     */
    async _fcQuick(key, delta) {
      if (!this.actor.isOwner || !delta || !['pv', 'pm'].includes(key)) return;
      const res = this.actor.system?.attributes?.[key] ?? {};
      const before = { value: Number(res.value) || 0, temp: Number(res.temp) || 0 };
      const next = applyQuick({ value: before.value, max: res.max, temp: before.temp }, delta);
      this._fcLast = { key, label: key.toUpperCase(), delta, before, from: before.value + before.temp, to: next.value + next.temp };
      if (!before.temp) { this._fcLast.from = before.value; this._fcLast.to = next.value; }
      this._fcFocusHint = { sels: [`[data-fc-quick="${key}"]`], at: Date.now() };
      await this.actor.update({ [`system.attributes.${key}.value`]: next.value, [`system.attributes.${key}.temp`]: next.temp });
    }

    async _fcQuickUndo() {
      const l = this._fcLast;
      if (!l || !this.actor.isOwner) return;
      this._fcLast = null;
      await this.actor.update({ [`system.attributes.${l.key}.value`]: l.before.value, [`system.attributes.${l.key}.temp`]: l.before.temp });
    }

    /** Lê o campo rápido do recurso. `dir`: -1 (Dano/Gastar), 1 (Cura/Recuperar) ou 0 (Enter: o sinal decide). */
    _fcQuickFrom(key, dir, root = this.element?.[0]) {
      const input = root?.querySelector?.(`[data-fc-quick="${key}"]`);
      const text = String(input?.value ?? '').trim();
      const n = parseQuick(text);
      if (n === null) {
        if (text) ui.notifications?.warn?.('Digite um número, como 7 ou +5.');
        input?.focus();
        return;
      }
      // Enter sem sinal = dano ou gasto (o caso comum); "+5" cura ou recupera.
      const delta = dir ? dir * Math.abs(n) : (/^\s*\+/.test(text) ? Math.abs(n) : -Math.abs(n));
      return this._fcQuick(key, delta);
    }

    /** "+ Condição": lista das condições do sistema e duração opcional (texto livre: "2 rodadas", "cena"). */
    async _fcAddCondition() {
      if (!this.actor.isOwner) return;
      const named = id => { const s = (CONFIG.statusEffects ?? []).find(x => x.id === id); return s?.name ? game.i18n.localize(s.name) : null; };
      const opts = SYSTEM_CONDITIONS.map(id => [id, named(id)]).filter(([, n]) => n)
        .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
        .map(([id, n]) => `<option value="${id}">${escapeHtml(n)}</option>`).join('');
      const got = await toolkitDialog().prompt({
        window: { title: 'Adicionar condição' },
        content: `<label>Condição <select name="cond" autofocus>${opts}</select></label>
          <label>Duração (opcional) <input name="dur" type="text" placeholder="2 rodadas, cena, 1 dia…"></label>`,
        ok: { label: 'Adicionar', callback: (_e, button) => ({ id: button.form.elements.cond.value, dur: button.form.elements.dur.value.trim() }) }
      }).catch(() => null);
      if (!got?.id) return;
      this._fcFocusHint = { sels: ['[data-fc="cond-add"]'], at: Date.now() };
      try {
        const r = await applyCondition(this.actor, got.id, got.dur ? { duracao: got.dur } : {});
        if (r?.immune) ui.notifications?.info?.(`${this.actor.name} é imune a ${named(got.id)}.`);
      } catch (error) { ui.notifications?.warn?.(error.message.replace(/^T20 Toolkit: /, '')); }
    }

    /**
     * A aba Resumo some acima de 1080px quando tudo dela está no painel lateral (CSS). Se ela era a ativa, passa
     * para a primeira aba visível; abaixo de 1080px ela volta e a ativa não muda.
     */
    _fcVisibleTab(root = this.element?.[0]?.querySelector?.('.t20tk-ficha')) {
      const tabs = this._tabs?.[0];
      if (!tabs || !root?.isConnected) return;
      const active = root.querySelector(`.t20tk-fc-tab[data-tab="${tabs.active}"]`);
      if (active && active.getClientRects().length) return;
      const first = [...root.querySelectorAll('.t20tk-fc-tab')].find(t => t.getClientRects().length);
      if (first) { tabs.activate(first.dataset.tab); this._fcSyncTabs(root); }
    }

    async close(options) {
      this._fcResize?.disconnect();
      return super.close(options);
    }

    activateListeners(html) {
      super.activateListeners(html);
      const root = html?.[0] ?? html;
      if (!root?.querySelector || !root.classList?.contains('t20tk-ficha')) return;
      const tabs = this._tabs?.[0];
      if (tabs && !root.querySelector(`.t20tk-fc-pane[data-tab="${tabs.active}"]`)) tabs.activate('resumo');
      this._fcSyncTabs(root);
      this._fcResize?.disconnect();
      if (globalThis.ResizeObserver) {
        this._fcResize = new ResizeObserver(() => this._fcVisibleTab(root));
        this._fcResize.observe(root);
      }
      requestAnimationFrame(() => this._fcVisibleTab(root));
      root.addEventListener('click', ev => this._fcOnClick(ev));
      root.addEventListener('change', ev => this._fcOnChange(ev));
      root.addEventListener('keydown', ev => {
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('[data-fc="skill"]')) { ev.preventDefault(); ev.target.click(); return; }
        if (ev.target.matches?.('.t20tk-fc-tab')) return this._fcTabKey(ev);
        // Enter no campo rápido aplica (sem enviar o formulário da ficha).
        if (ev.key === 'Enter' && ev.target.matches?.('[data-fc-quick]')) { ev.preventDefault(); ev.stopPropagation(); this._fcQuickFrom(ev.target.dataset.fcQuick, 0, root); return; }
        // Esc fecha só o painel (sem parar aqui, o Foundry fecharia a ficha inteira).
        if (ev.key === 'Escape' && this._fcPanel && ev.target.closest?.('.t20tk-fc-panel')) {
          ev.preventDefault(); ev.stopPropagation(); this._fcTogglePanel(false);
        }
      });
      if (this._fcUndo) mountUndo(this._fcUndo);
      for (const input of root.querySelectorAll('[data-fc="filter"]')) {
        const id = input.dataset.key;
        input.addEventListener('input', () => { this._fcFilter[id] = input.value; this._fcApplyFilter(root, id); });
        if (this._fcFilter[id]) this._fcApplyFilter(root, id);
      }
      this._fcBindLayoutDrag(root);
      // Realce da pasta sob o poder arrastado.
      for (const g of root.querySelectorAll('[data-fc-folder]')) {
        g.addEventListener('dragover', () => g.classList.add('is-drop'));
        g.addEventListener('dragleave', ev => { if (!g.contains(ev.relatedTarget)) g.classList.remove('is-drop'); });
        g.addEventListener('drop', () => g.classList.remove('is-drop'));
      }
    }

    /** Mostra só as linhas do bloco que batem com a busca. O inventário é o do sistema: cada tipo de item é uma lista. */
    _fcApplyFilter(root, id) {
      const block = root.querySelector(`[data-fc-block="${id}"]`);
      if (!block) return;
      const words = searchWords(this._fcFilter[id]);
      const own = id !== 'inventario';
      let total = 0;
      for (const g of block.querySelectorAll(own ? '.t20tk-fc-group' : '.inventory-list > .item-list')) {
        let shown = 0;
        for (const row of g.querySelectorAll(own ? '.t20tk-fc-row' : '.item[data-item-id]')) {
          const ok = matchesWords(words, fold(own ? row.dataset.fcName : this.actor.items.get(row.dataset.itemId)?.name));
          row.hidden = !ok; if (ok) shown++;
        }
        g.hidden = !!words.length && !shown;
        total += shown;
      }
      // Durante a busca, os grupos recolhidos abrem (só na tela: a escolha de recolher fica guardada).
      block.querySelector('.t20tk-fc-groups')?.classList.toggle('is-filtering', !!words.length);
      const none = block.querySelector('[data-fc-none]');
      if (none) none.hidden = !words.length || total > 0;
    }

    async _fcOnClick(ev) {
      const el = ev.target.closest?.('[data-fc]');
      if (!el || el.matches('input[type="search"]')) return;
      if (el.getAttribute('aria-disabled') === 'true') { ev.preventDefault(); return; }
      const act = el.dataset.fc;
      const sels = focusSelectors(el, this.element?.[0]?.querySelector?.('.window-content'));
      if (sels) this._fcFocusHint = { sels, at: Date.now() };
      const li = el.closest('[data-item-id]');
      const item = li ? this.actor.items.get(li.dataset.itemId) : null;
      const set = async next => { await saveFichaLayout(this.actor.id, next); this.render(); };
      switch (act) {
        case 'use': {
          // Mesmo critério do _onItemRoll do sistema (Shift inverte a janela de configuração).
          ev.preventDefault();
          if (!item) return;
          const picks = Object.fromEntries(Object.entries(this._fcPicks.get(item.id) ?? {}).filter(([, n]) => n > 0));
          if (item.type === 'magia' && Object.keys(picks).length) {
            castWithPicks(item, picks);
            const done = await item.roll({ configureDialog: true, event: ev });
            if (done) { this._fcPicks.delete(item.id); this.render(); }
            return done;
          }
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
          if (full) {
            full.hidden = !full.hidden;
            li.classList.toggle('is-open', !full.hidden); el.setAttribute('aria-expanded', String(!full.hidden));
            if (full.hidden) this._fcOpen.delete(li.dataset.itemId); else this._fcOpen.add(li.dataset.itemId);
          }
          return;
        }
        case 'upg': {
          ev.preventDefault();
          if (!item) return;
          const id = el.closest('[data-upg]')?.dataset.upg;
          const picks = { ...(this._fcPicks.get(item.id) ?? {}) };
          picks[id] = Math.max(0, (Number(picks[id]) || 0) + Number(el.dataset.dir));
          if (!picks[id]) delete picks[id];
          if (Object.keys(picks).length) this._fcPicks.set(item.id, picks); else this._fcPicks.delete(item.id);
          return this.render();
        }
        case 'quick': ev.preventDefault(); return this._fcQuickFrom(el.dataset.key, Number(el.dataset.dir));
        case 'quick-undo': ev.preventDefault(); return this._fcQuickUndo();
        case 'cond-add': ev.preventDefault(); return this._fcAddCondition();
        case 'cond-remove': {
          ev.preventDefault();
          this._fcFocusHint = { sels: ['[data-fc="cond-add"]'], at: Date.now() };
          if (el.dataset.kind === 'effect') return this.actor.effects.get(el.dataset.key)?.delete();
          return removeCondition(this.actor, el.dataset.key);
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
        case 'move-folder': ev.preventDefault(); return this._fcMoveToFolder(item);
        case 'rename-folder': ev.preventDefault(); ev.stopPropagation(); return this._fcRenameFolder(el.closest('[data-fc-folder]')?.dataset.fcFolder);
        case 'delete-folder': ev.preventDefault(); ev.stopPropagation(); return this._fcDeleteFolder(el.closest('[data-fc-folder]')?.dataset.fcFolder);
        case 'edit': {
          const { MODES } = this.constructor;
          this._mode = this._mode === MODES.EDIT ? MODES.PLAY : MODES.EDIT;
          await this.submit();
          return this.render();
        }
        case 'panel-close': return this._fcTogglePanel(false);
        case 'preset':
          if (el.dataset.t20Preset === MY_PRESET && !getMyPalette()) return this._fcPalette();
          await setToolkitPreset(el.dataset.t20Preset); paintTheme(getToolkitTheme()); return;
        case 'palette': return this._fcPalette();
        case 'header-image': return (await import('../ui/cabecalho-app.js')).openHeaderImage({ actor: this.actor });
        case 'mode': await setToolkitTheme(el.dataset.t20Mode); paintTheme(getToolkitTheme()); return;
        case 'block-up':
        case 'block-down': {
          const l = this._fcLayout();
          const ids = l.blocks.map(b => b.id);
          const id = el.closest('[data-fc-lblock]').dataset.fcLblock;
          const i = ids.indexOf(id);
          const before = act === 'block-up' ? ids[i - 1] : (ids[i + 2] ?? null);
          if (act === 'block-up' && i <= 0) return;
          if (act === 'block-down' && i >= ids.length - 1) return;
          return set(moveBlock(l, id, before));
        }
        case 'block-mode': return set(setBlockMode(this._fcLayout(), el.closest('[data-fc-lblock]').dataset.fcLblock, el.dataset.value));
        case 'density': return set({ ...this._fcLayout(), density: el.dataset.value });
        case 'layout-reset': {
          // FM2: restaura na hora e oferece Desfazer por 8 s (Figma "Aviso com Desfazer", 274:94).
          const prev = this._fcLayout();
          await saveFichaLayout(this.actor.id, DEFAULT_LAYOUT);
          await this._render(false);
          offerUndo(this._fcUndoHost(), {
            message: 'Layout da ficha restaurado ao padrão.',
            undo: async () => { await saveFichaLayout(this.actor.id, prev); this.render(); }
          });
          return;
        }
        case 'layout-model':
          await saveFichaModel(this._fcLayout());
          return ui.notifications?.info?.('Layout salvo como modelo: vale para as fichas que você ainda não personalizou.');
        default: return;
      }
    }

    async _fcPalette() { return (await import('../ui/paleta-app.js')).openPalette({ actor: this.actor }); }

    async _fcOnChange(ev) {
      const el = ev.target;
      if (el.dataset?.fc === 'header-drawing') {
        ev.stopPropagation();
        if (el.value) { await setHeaderDrawing(el.value); paintTheme(getToolkitTheme()); }
        return;
      }
      if (el.dataset?.fc !== 'block-host') return;
      ev.stopPropagation();
      await saveFichaLayout(this.actor.id, setBlockHost(this._fcLayout(), el.closest('[data-fc-lblock]').dataset.fcLblock, el.value));
      this.render();
    }

    /** O seletor "em …" do painel não é campo do ator: não deixa o formulário salvar por ele. */
    async _onChangeInput(event) {
      if (event.target?.closest?.('.t20tk-fc-panel') || event.target?.dataset?.fc === 'filter' || event.target?.dataset?.fcQuick) return;
      return super._onChangeInput(event);
    }

    /** FM1: abrir leva o foco ao título do painel; fechar devolve ao botão Personalizar. */
    _fcTogglePanel(open = !this._fcPanel) {
      this._fcPanel = open;
      const panel = this.element?.[0]?.querySelector?.('.t20tk-fc-panel');
      if (panel) panel.hidden = !open;
      const btn = this._fcHeaderButton();
      if (open) panel?.querySelector('h2')?.focus();
      else if (panel?.contains(document.activeElement) || document.activeElement === document.body) btn?.focus();
    }

    /** FA3: troca o poder de pasta por uma lista, sem arrastar. */
    async _fcMoveToFolder(item) {
      if (!item || !this.actor.isOwner) return;
      const cur = powerFolder(item, MODULE_ID);
      const names = [NO_FOLDER, ...[...this._fcFolderNames()].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
      const opts = names.map(n => `<option value="${escapeHtml(n)}"${n === cur ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');
      const to = await toolkitDialog().prompt({
        window: { title: 'Mover para outra pasta' },
        content: `<p>${escapeHtml(item.name)}</p><label>Pasta <select name="pasta" autofocus>${opts}</select></label>`,
        ok: { label: 'Mover', callback: (_e, button) => button.form.elements.pasta.value }
      }).catch(() => null);
      if (!to || to === cur) return;
      this._fcFocusHint = { sels: [`[data-fc-block="poderes"] [data-item-id="${CSS.escape(item.id)}"] [data-fc="move-folder"]`], at: Date.now() };
      if (to === NO_FOLDER) await item.unsetFlag(MODULE_ID, 'pasta');
      else await item.setFlag(MODULE_ID, 'pasta', to);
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
