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
    venenos: activePoisons(actor), effects: [...(actor?.effects ?? [])], name: tokenName, item: id => actor?.items?.get?.(id)?.name ?? id, moduleId: MODULE_ID
  });
}

/**
 * Aplica uma correção. `key` como nas linhas do painel; `value` null = esquecer/encerrar.
 */
export async function applyPanelEdit(actor, key, value) {
  if (!actor?.isOwner) throw new Error('Só o dono da ficha (ou o mestre) corrige as automações.');
  const [group, ...rest] = String(key).split('.');
  const path = rest.join('.');
  if (group === 'poderes') {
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
  } else if (group === 'efeito') {
    if (actor.effects.get(path)) await actor.deleteEmbeddedDocuments('ActiveEffect', [path]);
  }
}

export class PainelApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-painel-app'],
    tag: 'section',
    window: { title: 'Automações', icon: 'fa-solid fa-sliders', resizable: true },
    position: { width: 760, height: 640 },
    actions: { clear: PainelApp.#onClear, openSheet: PainelApp.#onOpenSheet, t20nav: onNavigate, theme: onTheme }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-painel-${actor?.id ?? 'sem'}`, ...options });
    this.actor = actor;
    this._hooks = [];
  }

  async _renderHTML() {
    const actor = this.actor;
    const can = !!actor?.isOwner;
    const sections = actor ? sectionsFor(actor) : [];
    // Figma "Automações": seções com título em Cinzel, efeitos em linhas com o valor e Encerrar ou Corrigir.
    const row = r => `<li class="t20tk-gr-item t20tk-painel-row"><span class="t20tk-gr-item-ico">${ico(r.number ? 'refresh' : 'zap')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(r.label)}</b></span>
      ${r.number ? `<input type="number" min="0" step="1" value="${escapeHtml(r.value)}" data-painel-key="${escapeHtml(r.key)}" ${can ? '' : 'disabled'} aria-label="${escapeHtml(r.label)}">` : `<span class="t20tk-gr-price t20tk-painel-val">${escapeHtml(r.value)}</span>`}
      <span class="t20tk-gr-item-act">${r.clear && can ? `<button type="button" class="t20tk-ui-button" data-action="clear" data-key="${escapeHtml(r.key)}">${ico('x')}${escapeHtml(r.clear)}</button>` : ''}</span></li>`;
    const total = sections.reduce((s, x) => s + x.rows.length, 0);
    const body = !actor ? '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha do personagem (botão Toolkit).</p></div>'
      : sections.length ? sections.map(s => `<section data-painel="${s.id}"><h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('zap')}${escapeHtml(s.title)}</h4>
          <ol class="t20tk-gr-items t20tk-painel-list">${s.rows.map(row).join('')}</ol></section>`).join('')
        : '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhum contador nem efeito temporário das automações nesta ficha agora.</p></div>';
    const helps = sections.map(s => `<li>${ico('check')}<span><b>${escapeHtml(s.title)}</b>${escapeHtml(s.help)}</span></li>`).join('');
    const side = `<h4 class="t20tk-gr-sidehead">${ico('zap')}Como funciona</h4>
      ${helps ? `<ul class="t20tk-painel-help">${helps}</ul>` : ''}
      <p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}Os efeitos somem sozinhos no turno certo.</p>
      <p class="t20tk-gr-callout">${ico('refresh')}Corrigir: troque o número no campo da linha.</p>`;
    return toolFrame({
      tool: 'automacoes', extra: 't20tk-eng t20tk-painel', actor, eyebrow: 'Mesa', title: 'Automações',
      subtitle: 'Contadores e efeitos temporários do Toolkit. Somem sozinhos no turno certo; corrija se precisar.',
      chips: actor ? [{ ico: 'user', text: actor.name.replace(/^\[[^\]]*\]\s*/, '') }, { ico: 'zap', text: `${total} efeito${total === 1 ? '' : 's'} ativo${total === 1 ? '' : 's'}` }] : [],
      stats: actor ? [{ ico: 'zap', label: 'Ativos', value: total }, { ico: 'checkc', label: 'Grupos', value: sections.length }] : []
    }, `<div class="t20tk-gr-split"><div class="t20tk-gr-col t20tk-grim-col">${body}</div><aside class="t20tk-gr-side">${side}</aside></div>`);
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender() {
    for (const input of this.element.querySelectorAll('[data-painel-key]')) {
      input.addEventListener('change', async () => {
        try { await applyPanelEdit(this.actor, input.dataset.painelKey, input.value); }
        catch (error) { ui.notifications.warn(error.message); }
        this.render();
      });
    }
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['updateActor', 'createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect'], ignore: ['system.attributes.pv', 'system.attributes.pm'] });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks ?? []) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static async #onClear(event, target) {
    try { await applyPanelEdit(this.actor, target.dataset.key, null); }
    catch (error) { ui.notifications.warn(error.message); }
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
