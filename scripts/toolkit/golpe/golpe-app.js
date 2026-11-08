/**
 * Golpe Pessoal — janela do Toolkit: monta o golpe (efeitos, arma, custo) para cada poder Golpe Pessoal da ficha.
 * Depois de salvo, o golpe aparece na janela de ataque da arma, como o Ataque Especial (ver golpe-actions.js).
 */
import { escapeHtml, actorLevel } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { cardHTML, metric } from '../ui/components.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { watchActor } from '../ui/live-refresh.js';
import { EFFECTS, EFFECT, ELEMENTS, normalizeBuild, emptyBuild, golpeCost, golpeSummary, golpeProblems, spellCost } from './golpe-rules.js';
import { golpePowers, sheetWeapons, readBuild, saveGolpe, removeGolpe, hasTomo, golpeEffects } from './golpe-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

export class GolpeApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-golpe-app'],
    tag: 'section',
    window: { title: 'Golpe Pessoal', icon: 'fa-solid fa-hand-fist', resizable: true },
    position: { width: 940, height: 760 },
    actions: {
      pick: GolpeApp.#onPick,
      step: GolpeApp.#onStep,
      save: GolpeApp.#onSave,
      remove: GolpeApp.#onRemove,
      reset: GolpeApp.#onReset,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: GolpeApp.#onOpenSheet
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-golpe-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.ui = { item: null };
    this.draft = null;
    this.spells = null;
    this._hooks = [];
  }

  get title() { return this.actor ? `Golpe Pessoal — ${this.actor.name}` : 'Golpe Pessoal'; }

  async _prepareContext() {
    if (!this.spells) {
      try {
        const { getSpellIndex } = await import('../core/spell-index.js');
        const idx = await getSpellIndex();
        this.spells = idx.spells.filter(s => s.circle === 1 || s.circle === 2);
      } catch (error) { console.warn('[T20 Toolkit] Golpe Pessoal: índice de magias', error); this.spells = []; }
    }
    const powers = golpePowers(this.actor);
    if (!powers.some(p => p.id === this.ui.item)) { this.ui.item = powers[0]?.id ?? null; this.draft = null; }
    if (this.ui.item && !this.draft) this.draft = this.#loadDraft(this.ui.item);
    return {};
  }

  #loadDraft(itemId) {
    const item = this.actor?.items.get(itemId);
    const saved = readBuild(item);
    if (saved.name) return saved;
    const n = golpePowers(this.actor).findIndex(p => p.id === itemId) + 1;
    const weapons = sheetWeapons(this.actor);
    return { ...emptyBuild(n > 1 ? `Golpe ${n}` : 'Golpe Pessoal'), weapons: weapons.length === 1 ? [weapons[0].name] : [] };
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const powers = golpePowers(this.actor);
    let body;
    if (!this.actor) body = '<p class="t20tk-bz-empty">Abra pela ficha (botão Toolkit).</p>';
    else if (!powers.length) body = '<p class="t20tk-bz-empty">A ficha não tem o poder Golpe Pessoal (Guerreiro, 5º nível). Adicione o poder e volte aqui para montar o golpe.</p>';
    else body = `${this.#renderList(powers)}${this.#renderEditor()}`;
    return toolFrame({
      tool: 'golpe', extra: 't20tk-eng t20tk-golpe', actor: this.actor, who: '',
      eyebrow: 'Guerreiro', title: 'Golpe Pessoal',
      subtitle: 'Monte o golpe com os efeitos do livro; ele aparece na janela de ataque da arma, com o custo em PM.'
    }, body);
  }

  #renderList(powers) {
    if (powers.length < 2 && readBuild(powers[0]).name) return '';
    return `<ol class="t20tk-bz-list t20tk-golpe-list">${powers.map(p => {
      const b = readBuild(p);
      return cardHTML({
        img: p.img, name: b.name || p.name, selected: p.id === this.ui.item, action: 'pick', uuid: p.id,
        status: b.name ? 'allowed' : 'review',
        meta: b.name ? `${golpeCost(b).total} PM · ${golpeSummary(b)}` : 'Ainda não montado'
      });
    }).join('')}</ol>`;
  }

  #renderEditor() {
    const item = this.actor.items.get(this.ui.item);
    if (!item) return '';
    const b = normalizeBuild(this.draft);
    const cost = golpeCost(b);
    const weapons = sheetWeapons(this.actor);
    const problems = golpeProblems(b, { weapons });
    const saved = readBuild(item);
    const lvl = actorLevel(this.actor);
    const rebuild = saved.name && saved.level && saved.level === lvl ? `<p class="t20tk-bz-note">Montado no ${saved.level}º nível. Pela regra, o golpe só é reconstruído quando você sobe de nível.</p>` : '';
    const missing = b.weapons.filter(n => !weapons.some(w => w.name === n));
    const weaponList = weapons.length ? weapons.map(w => `<label class="t20tk-golpe-check"><input type="checkbox" data-golpe-weapon value="${escapeHtml(w.name)}" ${b.weapons.includes(w.name) ? 'checked' : ''} ${b.picks.qualquer ? 'disabled' : ''}> ${escapeHtml(w.name)}${w.thrown ? ' <small>(arremesso)</small>' : ''}</label>`).join('') : '<span>Nenhuma arma na ficha.</span>';
    const rows = EFFECTS.map(e => {
      const n = b.picks[e.id] ?? 0;
      const max = e.max ?? 1;
      const control = max > 1
        ? `<span class="t20tk-golpe-step"><button type="button" class="t20tk-ui-button" data-action="step" data-id="${e.id}" data-delta="-1" ${n ? '' : 'disabled'} aria-label="Menos">−</button><b>${n}</b><button type="button" class="t20tk-ui-button" data-action="step" data-id="${e.id}" data-delta="1" ${n >= max ? 'disabled' : ''} aria-label="Mais">+</button></span>`
        : `<input type="checkbox" data-golpe-effect="${e.id}" ${n ? 'checked' : ''} aria-label="${escapeHtml(e.label)}">`;
      const costTxt = e.spell ? `${b.spell ? spellCost(b.spell.circle) + 1 : '1 + magia'} PM` : `${e.cost > 0 ? '+' : e.cost < 0 ? '−' : '+'}${Math.abs(e.cost)} PM`;
      let extra = '';
      if (e.element && n) extra = `<span class="t20tk-golpe-extra">${b.elements.map((t, i) => `<select data-golpe-element="${i}" aria-label="Tipo do Elemental ${i + 1}">${Object.entries(ELEMENTS).map(([k, l]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${l}</option>`).join('')}</select>`).join('')}</span>`;
      if (e.spell && n) extra = `<span class="t20tk-golpe-extra">${this.#spellSelect(b)}</span>`;
      return `<li class="t20tk-golpe-row ${n ? 'is-on' : ''}"><span class="t20tk-golpe-ctl">${control}</span><span class="t20tk-golpe-copy"><b>${escapeHtml(e.label)}</b> <small>${escapeHtml(costTxt)} · ${escapeHtml(e.book)}</small><span>${escapeHtml(e.text)}</span>${e.auto ? `<em>Automático: ${escapeHtml(e.auto)}</em>` : ''}${extra}</span></li>`;
    }).join('');
    const tomo = hasTomo(this.actor) ? `<label class="t20tk-golpe-check"><input type="checkbox" data-golpe-tomo ${b.tomo ? 'checked' : ''}> Tomo da Técnica Definitiva: até 2 PM de efeitos sem custo (só um golpe)</label>` : '';
    const active = golpeEffects(this.actor, item.id).length > 0;
    return `<section class="t20tk-eng-status"><div class="t20tk-metrics">
        ${metric('Custo do golpe', `${cost.total} PM`)}
        ${metric('Limite por rodada', `${lvl} PM`)}
        ${metric('Efeitos', String(Object.values(b.picks).reduce((s, n) => s + n, 0)))}
        ${metric('Na janela de ataque', active ? 'sim' : 'não')}
      </div>${cost.raw < 1 ? '<p class="t20tk-bz-note">O golpe custa no mínimo 1 PM.</p>' : ''}${cost.tomo ? `<p class="t20tk-bz-note">Tomo: −${cost.tomo} PM.</p>` : ''}${rebuild}</section>
      <section class="t20tk-fab-section t20tk-golpe-head">
        <label class="t20tk-golpe-name">Nome do golpe <input type="text" data-golpe-name value="${escapeHtml(b.name)}" maxlength="60"></label>
        <div class="t20tk-golpe-weapons"><span>Arma${b.picks.qualquer ? ' (Qualquer Arma: todas)' : ''}</span>${weaponList}</div>
        ${missing.length ? `<p class="t20tk-bz-note">Arma que não está mais na ficha (ou foi renomeada): ${escapeHtml(missing.join(', '))}. O golpe só aparece em armas com esse nome.</p>` : ''}
        ${tomo}
      </section>
      <ol class="t20tk-golpe-effects">${rows}</ol>
      <footer class="t20tk-golpe-foot">
        ${problems.length ? `<p class="t20tk-bz-note">${escapeHtml(problems.join(' '))}</p>` : ''}
        <span class="t20tk-eng-tools">
          ${saved.name ? '<button type="button" class="t20tk-ui-button" data-action="remove">Desmontar</button>' : ''}
          <button type="button" class="t20tk-ui-button" data-action="reset">Desfazer mudanças</button>
          <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="save" ${problems.length || !this.actor.isOwner ? 'disabled' : ''}>Salvar golpe (${cost.total} PM)</button>
        </span>
      </footer>`;
  }

  #spellSelect(b) {
    const sheet = [...this.actor.items].filter(i => i.type === 'magia' && [1, 2].includes(Number(i.system?.circulo)))
      .map(i => ({ name: i.name, uuid: i.uuid, circle: Number(i.system.circulo) }));
    const seen = new Set(sheet.map(s => s.name));
    const rest = (this.spells ?? []).filter(s => !seen.has(s.name) && (seen.add(s.name), true));
    const opt = s => `<option value="${escapeHtml(s.uuid)}" data-circle="${s.circle}" data-name="${escapeHtml(s.name)}" ${b.spell?.name === s.name ? 'selected' : ''}>${escapeHtml(s.name)} (${s.circle}º)</option>`;
    return `<select data-golpe-spell aria-label="Magia do Conjurador"><option value="">Escolha a magia…</option>${sheet.length ? `<optgroup label="Na ficha">${sheet.map(opt).join('')}</optgroup>` : ''}<optgroup label="Compêndios">${rest.map(opt).join('')}</optgroup></select>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const root = this.element;
    const set = fn => { fn(this.draft); this.render(); };
    root.querySelector('[data-golpe-name]')?.addEventListener('change', ev => set(d => { d.name = ev.target.value; }));
    for (const el of root.querySelectorAll('[data-golpe-weapon]')) el.addEventListener('change', () => set(d => {
      d.weapons = [...root.querySelectorAll('[data-golpe-weapon]:checked')].map(x => x.value);
    }));
    for (const el of root.querySelectorAll('[data-golpe-effect]')) el.addEventListener('change', ev => set(d => {
      d.picks = { ...d.picks, [ev.target.dataset.golpeEffect]: ev.target.checked ? 1 : 0 };
    }));
    for (const el of root.querySelectorAll('[data-golpe-element]')) el.addEventListener('change', ev => set(d => {
      d.elements = [...(d.elements ?? [])]; d.elements[Number(ev.target.dataset.golpeElement)] = ev.target.value;
    }));
    root.querySelector('[data-golpe-spell]')?.addEventListener('change', ev => set(d => {
      const o = ev.target.selectedOptions[0];
      d.spell = o?.value ? { name: o.dataset.name, uuid: o.value, circle: Number(o.dataset.circle) } : null;
    }));
    root.querySelector('[data-golpe-tomo]')?.addEventListener('change', ev => set(d => { d.tomo = ev.target.checked; }));
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['createItem', 'deleteItem', 'updateItem', 'createActiveEffect', 'deleteActiveEffect'], ignore: ['system.attributes.pv', 'system.attributes.pm'] });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static #onPick(event, target) { this.ui.item = target.dataset.uuid; this.draft = this.#loadDraft(this.ui.item); this.render(); }

  static #onStep(event, target) {
    const e = EFFECT[target.dataset.id];
    const n = Math.max(0, Math.min(e.max ?? 1, (this.draft.picks?.[e.id] ?? 0) + Number(target.dataset.delta)));
    this.draft.picks = { ...this.draft.picks, [e.id]: n };
    if (e.element) this.draft.elements = Array.from({ length: n }, (_, i) => this.draft.elements?.[i] ?? 'fogo');
    this.render();
  }

  static async #onSave() {
    const item = this.actor?.items.get(this.ui.item);
    if (!item) return;
    try {
      this.draft = await saveGolpe(this.actor, item, this.draft);
      ui.notifications.info(`Golpe "${this.draft.name}" salvo: aparece na janela de ataque da arma.`);
    } catch (error) {
      ui.notifications.warn(error.message);
    }
    this.render();
  }

  static async #onRemove() {
    const item = this.actor?.items.get(this.ui.item);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: 'Desmontar golpe' }, content: '<p>Tirar este golpe da janela de ataque? Os efeitos escolhidos são apagados.</p>', rejectClose: false });
    if (!ok) return;
    await removeGolpe(this.actor, item);
    this.draft = this.#loadDraft(item.id);
    this.render();
  }

  static #onReset() { this.draft = this.#loadDraft(this.ui.item); this.render(); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openGolpe({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-golpe-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new GolpeApp({ actor, ...hosted() });
  await present(app);
  return app;
}

