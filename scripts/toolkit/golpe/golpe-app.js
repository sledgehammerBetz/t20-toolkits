/**
 * Golpe Pessoal — janela do Toolkit: monta o golpe (efeitos, arma, custo) para cada poder Golpe Pessoal da ficha.
 * Depois de salvo, o golpe aparece na janela de ataque da arma, como o Ataque Especial (ver golpe-actions.js).
 */
import { escapeHtml, actorLevel } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { primary, sceneHead } from '../ui/cenas.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { cardHTML } from '../ui/components.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { watchActor } from '../ui/live-refresh.js';
import { EFFECTS, EFFECT, ELEMENTS, normalizeBuild, emptyBuild, golpeCost, golpeSummary, golpeProblems, spellCost, compareGolpe } from './golpe-rules.js';
import { golpePowers, sheetWeapons, readBuild, saveGolpe, removeGolpe, hasTomo, golpeEffects, weaponNumbers, sequencialHits } from './golpe-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

/** Ícone de cada efeito nas cartas (Figma). */
const GOLPE_ICO = { amplo: 'users', atordoante: 'zap', avanco: 'right', brando: 'heart', brutal: 'skull', carregado: 'flame', conjurador: 'wand', destruidor: 'skull', distante: 'target', elemental: 'flame', impactante: 'export', letal: 'swords', penetrante: 'shield', preciso: 'target', qualquer: 'swords', ricocheteante: 'refresh', sequencial: 'swords', sifao: 'mana', teleguiado: 'target', lento: 'clock', perto: 'heart', sacrificio: 'heart', abertura: 'star', truque: 'eye' };

/** Uma linha por efeito nas peças e nas cartas; o texto inteiro fica na dica. */
const GOLPE_SHORT = { amplo: 'todos em alcance curto', atordoante: 'atordoa 1 rodada', avanco: 'corre antes do golpe', brando: 'dano não letal', brutal: 'um dado extra', carregado: '+2d8 se energizar antes', conjurador: 'lança magia ao acertar', destruidor: 'crítico ×+1', distante: 'alcance um passo maior', elemental: '+2d6 à escolha', impactante: 'empurra o alvo', letal: 'margem +2', penetrante: 'ignora 10 de RD', preciso: '2 dados, usa o melhor', qualquer: 'vale com toda arma', ricocheteante: 'a arma volta', sequencial: '+1d6, sobe a cada acerto', sifao: 'recupera PM no acerto', teleguiado: 'ignora cobertura leve', lento: 'ação completa', perto: 'só com ¼ dos PV', sacrificio: 'perde 10 PV por uso', abertura: 'só no 1º turno', truque: 'uma vez por alvo' };
/** Os doze que a tela mostra antes de "Mostrar todos" (Figma). */
const GOLPE_FIRST = ['amplo', 'atordoante', 'brutal', 'destruidor', 'elemental', 'letal', 'penetrante', 'preciso', 'avanco', 'distante', 'impactante', 'sequencial'];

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
      save: single(GolpeApp.#onSave),
      remove: single(GolpeApp.#onRemove),
      reset: GolpeApp.#onReset,
      showAll: GolpeApp.#onShowAll,
      test: single(GolpeApp.#onTest),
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
    const frame = {
      tool: 'golpe', extra: 't20tk-eng t20tk-golpe t20tk-cn', actor: this.actor, who: '',
      eyebrow: 'Guerreiro', title: 'Golpe Pessoal',
      subtitle: 'Monte seu golpe. Ele aparece na janela de ataque com o custo já somado.'
    };
    if (!this.actor) return toolFrame(frame, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha.</p></div>');
    if (!powers.length) return toolFrame(frame, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">A ficha não tem o poder Golpe Pessoal (Guerreiro, 5º nível). Adicione o poder e volte aqui para montar o golpe.</p></div>');
    const ed = this.#renderEditor();
    if (ed) {
      frame.stats = ed.stats;
      frame.chips = ed.chips;
      return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${this.#renderList(powers)}${ed.main}</div><aside class="t20tk-gr-side">${ed.side}</aside></div>`);
    }
    return toolFrame(frame, this.#renderList(powers));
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

  /**
   * Figma "Golpe Pessoal": armas como abas, efeitos em cartas (escolhidos com borda), painel Seu golpe com o nome,
   * os efeitos, o custo contra o limite e Salvar golpe. As caixas `data-golpe-*` continuam (escondidas) na carta.
   */
  #renderEditor() {
    const item = this.actor.items.get(this.ui.item);
    if (!item) return null;
    const b = normalizeBuild(this.draft);
    const cost = golpeCost(b);
    const weapons = sheetWeapons(this.actor);
    const problems = golpeProblems(b, { weapons });
    const saved = readBuild(item);
    const lvl = actorLevel(this.actor);
    const chosenN = Object.values(b.picks).reduce((s, n) => s + n, 0);
    const missing = b.weapons.filter(n => !weapons.some(w => w.name === n));
    const weaponTabs = weapons.length
      ? `<div class="t20tk-es-tabs t20tk-golpe-weapons" role="group" aria-label="Armas do golpe">${weapons.map(w => `<label class="t20tk-golpe-wtab${b.weapons.includes(w.name) ? ' is-on' : ''}"><input type="checkbox" data-golpe-weapon value="${escapeHtml(w.name)}" ${b.weapons.includes(w.name) ? 'checked' : ''} ${b.picks.qualquer ? 'disabled' : ''}>${ico(w.thrown ? 'target' : 'swords')}${escapeHtml(w.name)}</label>`).join('')}</div>`
      : '<span class="t20tk-loja-line-note">Nenhuma arma na ficha.</span>';
    const books = [...new Set(EFFECTS.map(e => e.book))].map(bk => `<span class="t20tk-gr-chip t20tk-golpe-book">${ico('book2')}${escapeHtml(bk)}</span>`).join('');
    const short = e => (e.element && b.picks[e.id] ? `+${b.picks[e.id] * 2}d6 de ${b.elements.map(t => ELEMENTS[t]).join(' e ')}` : GOLPE_SHORT[e.id] ?? e.text);
    const costOf = (e, n = 1) => (e.spell ? (b.spell ? spellCost(b.spell.circle) + 1 : '1+') : e.cost * n);
    const signed = v => (typeof v === 'number' ? `${v < 0 ? '−' : '+'}${Math.abs(v)}` : `+${v}`);
    // Conjurador (e.spell) custa conforme a magia: fica entre os efeitos, nunca nas limitações.
    const plus = EFFECTS.filter(e => e.spell || e.cost >= 0), minus = EFFECTS.filter(e => !e.spell && e.cost < 0);
    const gem = text => `<span class="t20tk-cn-gem"><b>${escapeHtml(String(text))}</b></span>`;
    const tip = e => `${e.text}${e.auto ? ` Automático: ${e.auto}.` : ''} (${e.book})`;
    /* Peça encaixada na arma: o que precisa de escolha (elemento, magia, quantas vezes) fica nela. */
    const piece = e => {
      const n = b.picks[e.id];
      const step = (e.max ?? 1) > 1 ? `<span class="t20tk-golpe-step"><button type="button" data-action="step" data-id="${e.id}" data-delta="-1" aria-label="Menos ${escapeHtml(e.label)}">${ico('minus')}</button><b>${n}</b><button type="button" data-action="step" data-id="${e.id}" data-delta="1" ${n >= e.max ? 'disabled' : ''} aria-label="Mais ${escapeHtml(e.label)}">${ico('plus')}</button></span>` : '';
      const pick = e.element ? b.elements.map((t, i) => `<select data-golpe-element="${i}" aria-label="Tipo do Elemental ${i + 1}">${Object.entries(ELEMENTS).map(([k, l]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${l}</option>`).join('')}</select>`).join('') : e.spell ? this.#spellSelect(b) : '';
      return `<li class="t20tk-golpe-piece" title="${escapeHtml(tip(e))}">${ico(GOLPE_ICO[e.id] ?? 'zap')}<span><b>${escapeHtml(e.label)}${n > 1 ? ` ×${n}` : ''}</b><small>${escapeHtml(e.spell && b.spell ? b.spell.name : short(e))}</small></span>${gem(signed(costOf(e, n)))}${step || pick ? `<span class="t20tk-golpe-extra">${step}${pick}</span>` : ''}</li>`;
    };
    const empty = text => `<li class="t20tk-golpe-piece is-empty">${ico('plus')}<small>${text}</small></li>`;
    const spent = plus.filter(e => b.picks[e.id]), back = minus.filter(e => b.picks[e.id]);
    const weaponName = b.picks.qualquer ? 'Qualquer arma' : b.weapons.join(', ') || 'Escolha a arma';
    const given = Math.abs(cost.negative) + cost.tomo;
    const pips = lvl > 0 && lvl <= 20 ? `<span class="t20tk-golpe-pips" aria-hidden="true">${Array.from({ length: lvl }, (_, i) => `<i${i < cost.total ? ' class="is-on"' : ''}></i>`).join('')}</span>` : '';
    const bench = `<section class="t20tk-golpe-bench" aria-label="Montagem do golpe">
        <div class="t20tk-golpe-side"><h5>Gasta PM</h5><ul>${spent.map(piece).join('')}${spent.length < 3 ? empty(spent.length ? 'Escolha outro efeito abaixo' : 'Escolha um efeito abaixo') : ''}</ul></div>
        <div class="t20tk-golpe-core"><span>${ico('swords')}</span><b>${escapeHtml(weaponName)}</b></div>
        <div class="t20tk-golpe-side is-back"><h5>Devolve PM</h5><ul>${back.map(piece).join('')}${back.length < minus.length ? empty('Aceite um limite para baratear') : ''}</ul></div>
        <div class="t20tk-golpe-total${cost.total > lvl ? ' is-over' : ''}"><span>${cost.positive} ${cost.positive === 1 ? 'gasto' : 'gastos'}${given ? ` − ${given} ${given === 1 ? 'devolvido' : 'devolvidos'}` : ''}${cost.raw < 1 ? ' (mínimo 1)' : ''}</span>${pips}<b>${cost.total} de ${lvl} PM</b></div>
      </section>`;
    const tile = e => {
      const n = b.picks[e.id] ?? 0;
      return `<li class="t20tk-golpe-card t20tk-golpe-tile${n ? ' is-in' : ''}" title="${escapeHtml(tip(e))}"><label class="t20tk-grim-label"><input type="checkbox" class="t20tk-grim-box" data-golpe-effect="${e.id}" ${n ? 'checked' : ''} aria-label="${escapeHtml(`${e.label}: ${e.text}`)}"><span><b>${escapeHtml(e.label)}</b><small>${escapeHtml(short(e))}</small></span>${gem(typeof costOf(e) === 'number' && costOf(e) < 0 ? signed(costOf(e)) : costOf(e))}</label></li>`;
    };
    const first = GOLPE_FIRST.map(id => EFFECT[id]);
    const listed = this.ui.all ? plus : [...first, ...plus.filter(e => b.picks[e.id] && !first.includes(e))];
    const tomo = hasTomo(this.actor) ? `<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-golpe-tomo ${b.tomo ? 'checked' : ''}> Tomo da Técnica Definitiva: até 2 PM de efeitos sem custo (só um golpe)</label>` : '';
    const main = `<div class="t20tk-gr-tabsrow">${weaponTabs}<span class="t20tk-gr-tabsfill"></span>${books}</div>
      <div class="t20tk-cn-body">
      ${missing.length ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}Arma que não está mais na ficha (ou foi renomeada): ${escapeHtml(missing.join(', '))}. O golpe só aparece em armas com esse nome.</p>` : ''}
      ${bench}
      <div class="t20tk-golpe-headrow">${sceneHead('star', 'Efeitos', `${listed.length} de ${plus.length}`)}<button type="button" class="t20tk-bz-link" data-action="showAll" aria-expanded="${!!this.ui.all}">${this.ui.all ? 'Mostrar menos' : 'Mostrar todos'}</button></div>
      <ol class="t20tk-golpe-tiles" data-cols="4">${listed.map(tile).join('')}</ol>
      ${sceneHead('minus', 'Limites', 'barateiam o golpe')}
      <ol class="t20tk-golpe-tiles" data-cols="5">${minus.map(tile).join('')}</ol>
      </div>`;
    const active = golpeEffects(this.actor, item.id).length > 0;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const weapon = weapons.find(w => b.weapons.includes(w.name)) ?? (b.picks.qualquer ? weapons[0] : null);
    const numbers = weapon ? weaponNumbers(this.actor, weapon.id) : null;
    const compare = numbers ? `<table class="t20tk-golpe-compare" aria-label="Comparação: ${escapeHtml(weapon.name)} com e sem o golpe"><thead><tr><td></td><th scope="col">Normal</th><th scope="col">Golpe</th></tr></thead><tbody>${compareGolpe(b, numbers, { hits: sequencialHits(this.actor, item.id) }).map(l => `<tr><th scope="row">${l.label}</th><td>${escapeHtml(l.normal)}</td><td${l.tone ? ` data-tone="${l.tone}"` : ''}>${escapeHtml(l.golpe)}${l.tone ? ico(l.tone === 'pos' ? 'up' : 'alert') : ''}</td></tr>`).join('')}</tbody></table>` : '';
    const rebuild = saved.name && saved.level && saved.level === lvl ? `<p class="t20tk-bz-note">Montado no ${saved.level}º nível. Pela regra, o golpe só é reconstruído quando você sobe de nível.</p>` : '';
    const side = `<h4 class="t20tk-gr-sidehead">${ico('swords')}Seu golpe</h4>
      <div class="t20tk-loja-card is-in t20tk-golpe-mine"><span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${ico('swords')}</span>
        <span class="t20tk-gr-item-text"><input type="text" class="t20tk-golpe-nameinput" data-golpe-name value="${escapeHtml(b.name)}" maxlength="60" placeholder="Nome do golpe" aria-label="Nome do golpe"><small>${escapeHtml(b.picks.qualquer ? 'Qualquer arma' : b.weapons.join(', ') || 'escolha a arma')}</small></span></span>
        <span class="t20tk-golpe-chips"><span class="t20tk-gr-qty t20tk-loja-circle">${ico('star')}${chosenN} ${chosenN === 1 ? 'efeito' : 'efeitos'}</span><span class="t20tk-gr-qty t20tk-loja-circle">${ico('mana')}${cost.total} PM</span></span></div>
      ${compare}
      <ul class="t20tk-gr-kv">${kv('zap', 'Na janela de ataque', active ? 'sim' : 'não', active ? 'ok' : '')}${cost.tomo ? kv('book2', 'Tomo', `−${cost.tomo} PM`, 'ok') : ''}</ul>
      ${tomo}
      ${problems.length ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}${escapeHtml(problems.join(' '))}</p>` : `<p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}${cost.total <= lvl ? `Cabe no limite do nível ${lvl}.${lvl > cost.total ? ` ${lvl - cost.total === 1 ? 'Sobra' : 'Sobram'} ${lvl - cost.total} PM.` : ''}` : `Passa do limite de ${lvl} PM por rodada: ainda não dá para usar.`}${cost.raw < 1 ? ' O golpe custa no mínimo 1 PM.' : ''}</p>`}
      ${rebuild}
      <div class="t20tk-gr-pair">${saved.name ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="remove">${ico('trash')}Remover golpe</button>` : ''}<button type="button" class="t20tk-ui-button" data-action="reset">${ico('undo')}Recomeçar</button></div>
      <div class="t20tk-cn-foot t20tk-golpe-foot"><button type="button" class="t20tk-ui-button" data-action="test" ${active && weapon && this.actor.isOwner ? '' : 'disabled'} title="Abre a janela de ataque da arma, com o golpe salvo na lista">${ico('swords')}Testar</button>${primary({ icon: 'save', text: 'Salvar golpe', disabled: problems.length > 0 || !this.actor.isOwner, data: { 'data-action': 'save' } })}</div>`;
    const chips = [{ ico: 'swords', text: `${this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0]} · nível ${lvl}` }, { ico: 'mana', text: `Limite: ${lvl} PM` }];
    const stats = [{ ico: 'mana', label: 'Custo', value: `${cost.total} PM` }, { ico: 'star', label: 'Efeitos', value: chosenN }, { ico: 'target', label: 'Limite', value: `${lvl} PM` }];
    return { main, side, chips, stats };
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
    const ok = await toolkitDialog().confirm({ window: { title: 'Desmontar golpe' }, content: '<p>Tirar este golpe da janela de ataque? Os efeitos escolhidos são apagados.</p>', rejectClose: false });
    if (!ok) return;
    await removeGolpe(this.actor, item);
    this.draft = this.#loadDraft(item.id);
    this.render();
  }

  static #onShowAll() { this.ui.all = !this.ui.all; this.render(); }

  /** Abre a janela de ataque do sistema com a arma do golpe salvo. */
  static async #onTest(event) {
    const b = readBuild(this.actor?.items.get(this.ui.item));
    const list = sheetWeapons(this.actor);
    const w = list.find(x => b.weapons.includes(x.name)) ?? (b.picks.qualquer ? list[0] : null);
    if (!w) return ui.notifications.warn('A arma do golpe salvo não está na ficha.');
    await this.actor.items.get(w.id)?.roll?.({ configureDialog: true, event });
  }

  static #onReset() { this.draft = this.#loadDraft(this.ui.item); this.render(); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openGolpe({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-golpe-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new GolpeApp({ actor, ...hostedWide() });
  await present(app);
  return app;
}

