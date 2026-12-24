/**
 * Painel de automações — janela do Toolkit.
 * Mostra os contadores das automações na ficha (Poderes, Combinações, Golpe Pessoal, venenos) e os efeitos
 * temporários que o Toolkit pôs; corrige um número, esquece um contador ou encerra um efeito.
 * Regras em painel-rules.js. Só o dono da ficha (ou o mestre) muda.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, replaceFlag } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { watchActor } from '../ui/live-refresh.js';
import { panelSections, editState, editPoisons } from './painel-rules.js';
import { readState, writeState, syncSangue, sceneKey } from './poderes-actions.js';
import { readCombo, writeCombo } from './combinacoes.js';
import { activePoisons } from './veneno.js';
import { activeCastings, endCasting, castingDurationText } from '../magias/magias-actions.js';
import { devotionRows, applyDevotionEdit } from '../devocao/devocao-actions.js';
import { limitedPowers, setUsed } from './registro.js';
import { PER_TEXT } from './registro-rules.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

const tokenName = id => globalThis.canvas?.scene?.tokens?.get?.(id)?.name ?? game.scenes?.find?.(s => s.tokens.get(id))?.tokens.get(id)?.name ?? 'criatura fora da cena';

function golpeKeys() {
  const c = game.combat?.started ? game.combat : null;
  return { round: c ? `${c.id}:${c.round}` : '', scene: sceneKey() };
}

/** Seções do painel para uma ficha. */
export function sectionsFor(actor) {
  return panelSections({
    poderes: readState(actor), combo: readCombo(actor), golpe: actor?.getFlag?.(MODULE_ID, 'golpeState') ?? {}, golpeKeys: golpeKeys(),
    venenos: activePoisons(actor), effects: [...(actor?.effects ?? [])], name: tokenName, item: id => actor?.items?.get?.(id)?.name ?? id, moduleId: MODULE_ID,
    magias: activeCastings(actor).map(c => ({ id: c.id, name: c.name, duracao: castingDurationText(c) })),
    devocao: devotionRows(actor),
    usos: limitedPowers(actor).map(({ item, state }) => ({ id: item.id, name: item.name, used: state.used, max: state.max, per: PER_TEXT[state.per] }))
  });
}

/**
 * Aplica uma correção. `key` como nas linhas do painel; `value` null = esquecer/encerrar.
 */
export async function applyPanelEdit(actor, key, value) {
  if (!actor?.isOwner) throw new Error('Só o dono da ficha (ou o mestre) corrige as automações.');
  const [group, ...rest] = String(key).split('.');
  const path = rest.join('.');
  if (group === 'devocao') {
    await applyDevotionEdit(actor, path);
  } else if (group === 'poderes') {
    const s = editState(readState(actor), path, value);
    await writeState(actor, s);
    if (path === 'sangue') await syncSangue(actor, s.sangue);
  } else if (group === 'combo') {
    await writeCombo(actor, editState(readCombo(actor), path, value));
  } else if (group === 'golpe') {
    const s = foundry.utils.deepClone(actor.getFlag(MODULE_ID, 'golpeState') ?? {});
    if (rest[0] === 'seq') {
      if (s.seq) delete s.seq[rest[1]];
      const { setSequencial } = await import('../golpe/golpe-actions.js');
      await setSequencial(actor, rest[1], 0);
    } else delete s[rest[0]];
    await replaceFlag(actor, MODULE_ID, 'golpeState', s);
  } else if (group === 'venenos') {
    const list = editPoisons(activePoisons(actor), path, value);
    await actor.setFlag(MODULE_ID, 'venenos', list);
    if (!list.length && actor.statuses?.has?.('envenenado')) await actor.toggleStatusEffect('envenenado', { active: false });
  } else if (group === 'magia') {
    await endCasting(actor, path);
  } else if (group === 'uso') {
    const item = actor.items.get(path);
    if (item) await setUsed(actor, item, value ?? 0);
  } else if (group === 'efeito') {
    if (actor.effects.get(path)) await actor.deleteEmbeddedDocuments('ActiveEffect', [path]);
  }
}

/* ---------- janela (Figma "Janela / Automações") ---------- */

const SECTION_ICO = { devocao: 'flame', magias: 'wand', usos: 'refresh', poderes: 'target', combo: 'swords', golpe: 'zap', venenos: 'flask', efeitos: 'clock' };
const ENDS = {
  devocao: 'no dia seguinte ou com a penitência', magias: 'quando a duração acaba', usos: 'zera quando o período muda', poderes: 'fim da cena ou do combate',
  combo: 'uma rodada sem acertar', golpe: 'fim da rodada ou da cena', venenos: 'quando as rodadas acabam', efeitos: 'no turno certo'
};
const FILTERS = [['todos', 'Todos', 'users'], ['meus', 'Meus', 'user'], ['inimigos', 'Nos inimigos', 'target']];
const soon = v => /rodada|turno/i.test(String(v ?? ''));
const short = name => String(name ?? '').replace(/^\[[^\]]*\]\s*/, '');

/** Fichas que a janela mostra: a escolhida, o personagem do usuário, quem está no combate e quem está na cena. */
export function actorsInView(first = null) {
  const out = new Map();
  const add = a => { if (a && !out.has(a.uuid)) out.set(a.uuid, a); };
  add(first);
  add(game.user?.character);
  const combat = game.combat?.started ? game.combat : null;
  if (combat) for (const c of combat.combatants ?? []) add(c.actor);
  for (const t of globalThis.canvas?.scene?.tokens ?? []) add(t.actor);
  const list = [...out.values()];
  return game.user?.isGM ? list : list.filter(a => a.isOwner);
}

const isMine = a => (game.user?.isGM ? !!a.hasPlayerOwner : !!a.isOwner);

/** Grupos por ficha, com as linhas já achatadas (cada linha sabe a seção de onde veio). */
export function groupsFor(actors) {
  return actors.map(actor => {
    const rows = sectionsFor(actor).flatMap(s => s.rows.map(r => ({ ...r, section: s.id, sectionTitle: s.title, help: s.help, uuid: actor.uuid, sel: `${actor.uuid}|${r.key}` })));
    return { actor, rows, mine: isMine(actor), enemy: !actor.hasPlayerOwner };
  }).filter(g => g.rows.length);
}

export class PainelApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-painel-app'],
    tag: 'section',
    window: { title: 'Automações', icon: 'fa-solid fa-sliders', resizable: true },
    position: { width: 1100, height: 760 },
    actions: {
      clear: PainelApp.#onClear, fix: PainelApp.#onFix, pick: PainelApp.#onPick, filter: PainelApp.#onFilter, endAll: PainelApp.#onEndAll,
      openSheet: PainelApp.#onOpenSheet, t20nav: onNavigate, theme: onTheme
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-painel-${actor?.id ?? 'sem'}`, ...options });
    this.actor = actor;
    this.filter = 'todos';
    this.sel = null;
    this.editing = null;
    this._hooks = [];
  }

  #view() {
    const groups = groupsFor(actorsInView(this.actor));
    const shown = groups.filter(g => this.filter === 'todos' || (this.filter === 'meus' ? g.mine : g.enemy));
    const rows = shown.flatMap(g => g.rows);
    if (!rows.some(r => r.sel === this.sel)) this.sel = rows[0]?.sel ?? null;
    return { groups, shown, rows };
  }

  async _renderHTML() {
    const { groups, shown, rows } = this.#view();
    const all = groups.flatMap(g => g.rows).filter(r => !r.keep);
    const combat = game.combat?.started ? game.combat : null;
    const gm = !!game.user?.isGM;
    const count = id => groups.filter(g => id === 'todos' || (id === 'meus' ? g.mine : g.enemy)).reduce((n, g) => n + g.rows.length, 0);
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${FILTERS.map(([id, label, ic]) => `<button type="button" role="tab" data-action="filter" data-filter="${id}" aria-pressed="${id === this.filter}">${ico(ic)}${escapeHtml(id === 'meus' && gm ? 'Do grupo' : label)} <span class="t20tk-count">${count(id)}</span></button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span></div>`;
    const rowHTML = (g, r) => {
      const can = !!g.actor.isOwner;
      const on = r.sel === this.sel;
      const edit = this.editing === r.sel && r.number && can;
      const value = edit
        ? `<input type="number" min="0" step="1" value="${escapeHtml(r.value)}" data-painel-key="${escapeHtml(r.key)}" data-uuid="${escapeHtml(g.actor.uuid)}" aria-label="${escapeHtml(r.label)}" autofocus>`
        : `<span class="t20tk-au-val"${soon(r.value) ? ' data-tone="soon"' : ''}>${soon(r.value) ? ico('clock') : ''}${escapeHtml(r.value)}</span>`;
      const fix = r.number && can && !edit ? `<button type="button" class="t20tk-ui-button" data-action="fix" data-sel="${escapeHtml(r.sel)}">${ico('refresh')}Corrigir</button>` : '';
      const clear = r.clear && can ? `<button type="button" class="t20tk-ui-button" data-action="clear" data-uuid="${escapeHtml(g.actor.uuid)}" data-key="${escapeHtml(r.key)}">${ico('x')}${escapeHtml(r.clear)}</button>` : '';
      return `<li class="t20tk-au-row${on ? ' is-selected' : ''}" data-action="pick" data-sel="${escapeHtml(r.sel)}">
        <span class="t20tk-au-ico">${ico(SECTION_ICO[r.section] ?? 'zap')}</span>
        <span class="t20tk-au-text"><b>${escapeHtml(r.label)}</b><small>${ico(SECTION_ICO[r.section] ?? 'zap')}${escapeHtml(r.sectionTitle)}</small></span>
        ${value}<span class="t20tk-au-acts">${fix}${clear}</span></li>`;
    };
    const body = !shown.length
      ? `<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">${all.length ? 'Nada neste filtro.' : 'Nenhum contador nem efeito temporário das automações agora.'}</p></div>`
      : shown.map(g => `<section class="t20tk-au-group" data-uuid="${escapeHtml(g.actor.uuid)}"><h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico(g.enemy ? 'target' : 'user')}${escapeHtml(short(g.actor.name))}</h4>
          <ol class="t20tk-au-list">${g.rows.map(r => rowHTML(g, r)).join('')}</ol></section>`).join('');
    const pick = rows.find(r => r.sel === this.sel);
    const owner = pick ? groups.find(g => g.actor.uuid === pick.uuid)?.actor : null;
    const clearable = rows.filter(r => r.clear && !r.keep && groups.find(g => g.actor.uuid === r.uuid)?.actor.isOwner);
    const side = pick ? `<h4 class="t20tk-gr-sidehead">${ico(SECTION_ICO[pick.section] ?? 'zap')}${escapeHtml(pick.label)}</h4>
        <dl class="t20tk-au-facts">
          <div><dt>${ico('user')}Dono</dt><dd>${escapeHtml(short(owner?.name))}</dd></div>
          <div><dt>${ico('sliders')}Tipo</dt><dd>${escapeHtml(pick.sectionTitle)}</dd></div>
          <div><dt>${ico('zap')}Agora</dt><dd>${escapeHtml(pick.value)}</dd></div>
          <div><dt>${ico('clock')}Termina</dt><dd>${escapeHtml(ENDS[pick.section] ?? 'no turno certo')}</dd></div>
        </dl>
        <p class="t20tk-au-help">${escapeHtml(pick.help ?? '')}</p>
        ${pick.keep ? '' : `<p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}Some sozinho quando o período acaba.</p>`}
        ${pick.number ? `<p class="t20tk-gr-callout">${ico('refresh')}Corrigir abre um campo para o número certo.</p>` : ''}`
      : `<h4 class="t20tk-gr-sidehead">${ico('zap')}Como funciona</h4>
        <p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}Os efeitos somem sozinhos no turno certo.</p>
        <p class="t20tk-gr-callout">${ico('refresh')}Corrigir abre um campo para o número certo.</p>`;
    const foot = clearable.length ? `<div class="t20tk-au-foot"><button type="button" class="t20tk-ui-button" data-action="endAll">${ico('x')}Encerrar todos os efeitos (${clearable.length})</button></div>` : '';
    return toolFrame({
      tool: 'automacoes', extra: 't20tk-eng t20tk-painel', actor: this.actor, eyebrow: 'Mesa', title: 'Automações',
      subtitle: 'Contadores e efeitos temporários do Toolkit. Somem sozinhos no turno certo; corrija se precisar.',
      chips: [{ ico: 'swords', text: combat ? `Combate · rodada ${combat.round}` : 'Fora de combate' }, { ico: 'users', text: `${all.length} efeito${all.length === 1 ? '' : 's'} ativo${all.length === 1 ? '' : 's'}` }],
      stats: [
        { ico: 'zap', label: 'Ativos', value: all.length },
        { ico: 'clock', label: 'Expiram', value: all.filter(r => soon(r.value)).length },
        { ico: 'target', label: 'Fichas', value: groups.length }
      ]
    }, `<div class="t20tk-gr-split"><div class="t20tk-gr-col t20tk-grim-col">${tabs}<div class="t20tk-au-body">${body}</div></div><aside class="t20tk-gr-side t20tk-au-side">${side}${foot}</aside></div>`);
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender() {
    for (const input of this.element.querySelectorAll('[data-painel-key]')) {
      const done = async save => {
        if (input.dataset.done) return;
        input.dataset.done = '1';
        if (save) {
          try { await applyPanelEdit(fromUuidSync(input.dataset.uuid), input.dataset.painelKey, input.value); }
          catch (error) { ui.notifications.warn(error.message); }
        }
        this.editing = null;
        this.render();
      };
      input.addEventListener('change', () => done(true));
      input.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); done(false); } });
      input.addEventListener('click', ev => ev.stopPropagation());
      input.focus();
      input.select?.();
    }
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['updateActor', 'createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect'], ignore: ['system.attributes.pv', 'system.attributes.pm'] });
    const rerender = () => { if (this.rendered) this.render(); };
    for (const hook of ['updateCombat', 'deleteCombat', 'createCombatant', 'deleteCombatant', 'canvasReady']) this._hooks.push([hook, Hooks.on(hook, rerender)]);
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks ?? []) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static async #onClear(event, target) {
    event.stopPropagation();
    try { await applyPanelEdit(fromUuidSync(target.dataset.uuid), target.dataset.key, null); }
    catch (error) { ui.notifications.warn(error.message); }
    this.render();
  }

  static #onFix(event, target) {
    event.stopPropagation();
    this.sel = target.dataset.sel;
    this.editing = target.dataset.sel;
    this.render();
  }

  static #onPick(event, target) {
    if (event.target.closest('button, input')) return;
    if (this.sel === target.dataset.sel) return;
    this.sel = target.dataset.sel;
    this.editing = null;
    this.render();
  }

  static #onFilter(event, target) {
    this.filter = target.dataset.filter;
    this.editing = null;
    this.render();
  }

  static async #onEndAll() {
    const { groups, rows } = this.#view();
    const list = rows.filter(r => r.clear && !r.keep && groups.find(g => g.actor.uuid === r.uuid)?.actor.isOwner);
    if (!list.length) return;
    const ok = await toolkitDialog().confirm({
      window: { title: 'Encerrar todos os efeitos' },
      content: `<p>Encerrar ${list.length} contador${list.length === 1 ? '' : 'es'} e efeito${list.length === 1 ? '' : 's'} deste filtro? Dá para pôr de volta usando o poder de novo.</p>`
    });
    if (!ok) return;
    for (const r of list) {
      try { await applyPanelEdit(fromUuidSync(r.uuid), r.key, null); }
      catch (error) { ui.notifications.warn(error.message); }
    }
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openPainel({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const existing = foundry.applications.instances.get(`t20tk-painel-${actor?.id ?? 'sem'}`);
  if (existing) { existing.render(); return reopen(existing); }
  const app = new PainelApp({ actor, ...hosted() });
  await present(app);
  return app;
}
