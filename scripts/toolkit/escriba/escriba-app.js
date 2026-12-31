/**
 * Escriba Arcano — copiar magias de pergaminhos (do inventário) ou de grimórios de outros magos (o item de grimório no
 * inventário ou com um colega; sem ele, a lista dos compêndios). A magia copiada entra sozinha no grimório do Mago.
 * Cria a magia na ficha com flags['t20-toolkit'].learnedBy = 'escriba', que o Buscador não conta no limite do nível.
 * Pergaminhos do sistema: item `consumivel` com system.tipo 'scroll' e flags.core.sourceId apontando para a magia.
 */
import { watchActor, COMBAT_PATHS } from '../ui/live-refresh.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { MODULE_ID } from '../../constants.js';
import { SPELL_SCHOOLS, escapeHtml, fold, actorClasses, arcanistPaths, actorSpells, hasPower, trainedSkillMatching } from '../core/t20.js';
import { buildCasterProfiles, applySpellPowers, spellKeyData } from '../core/caster-rules.js';
import { spellPowers } from '../core/caster-context.js';
import { getSpellCatalog } from '../core/spells/spell-catalog.js';
import { filterSpells, filterOptions, EMPTY_FILTERS } from '../core/spells/spell-filter.js';
import { spellFilterPanel, bindSpellFilterPanel, viaTags } from '../ui/spell-filter-panel.js';
import { getSpellIndex } from '../core/spell-index.js';
import { copyCost, checkRequirements, canCopy, freeDivineCircles } from './escriba-rules.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico, bindRoleButtons } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { postCard } from '../ui/chat.js';
import { coinsOf, totalTC, toTC, formatTC, pay } from '../core/wallet.js';

import { toolkitDialog } from '../ui/dialog.js';
import { sideHead, primary, note, chipFilter } from '../ui/cenas.js';
import { otherGrimorios, grimorioState } from '../grimorio/grimorio-state.js';
import { spellFace, spellGroup, spellWhy, spellRow, statusBox } from '../ui/escolas.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const money = n => `T$ ${Number(n).toLocaleString('pt-BR')}`;
const plural = n => `${n} dia${n === 1 ? '' : 's'}`;
/** Estados do grimório da ficha em que a cópia não tem onde ser escrita ainda. */
const LOST_BOOK = Object.freeze({ perdido: 'perdido', destruido: 'destruído' });
const SCROLL_KEPT = 'O pergaminho fica na ficha';
/** Rabisco de uma linha escrita: ondas até `width`, com um espaço entre a primeira palavra e o resto. */
const scribble = width => {
  const wave = (from, to) => `M${from} 5${' q2 -5 4 0 t4 0'.repeat(Math.floor((to - from) / 8))}`;
  return `<svg viewBox="0 0 220 10" preserveAspectRatio="xMinYMid slice" aria-hidden="true"><path d="${wave(0, 48)} ${wave(56, width)}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
};

export class EscribaApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-escriba-app'],
    tag: 'section',
    window: { title: 'Escriba Arcano', icon: 'fa-solid fa-feather', resizable: true },
    position: { width: 860, height: 720 },
    actions: {
      copy: single(EscribaApp.#onCopy),
      pick: EscribaApp.#onPick,
      pickBook: EscribaApp.#onPickBook,
      switchView: EscribaApp.#onTab,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: EscribaApp.#onOpenSheet
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-escriba-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    /**
     * `pick`: chave da fonte na mesa (ver #rows); sem ela, vale a primeira que dá para copiar.
     * `book`: grimório de onde copiar; null, o primeiro disponível; '', a lista completa dos compêndios.
     */
    this.view = { tab: null, pick: null, book: null };
    this.sf = { ...EMPTY_FILTERS, panel: false };
    this.index = null;
    this._hooks = [];
  }

  get title() { return this.actor ? `Escriba Arcano — ${this.actor.name}` : 'Escriba Arcano'; }

  async _prepareContext(options = {}) {
    if (!this.index || !this.catalog) {
      [this.index, this.catalog] = await Promise.all([getSpellIndex(), getSpellCatalog()]);
      // Listas que só dependem dos compêndios: montadas uma vez, não a cada redesenho.
      this.arcane = this.catalog.spells.filter(s => ['arc', 'uni', ...(hasPower(this.actor, 'Teurgista Místico') ? ['div'] : [])].includes(s.type));
      this.sfOptions = filterOptions(this.arcane, this.catalog.packs);
      this.byUuid = new Map(this.index.spells.map(s => [s.uuid, s]));
      this.byKey = new Map(this.index.spells.map(s => [s.key, s]));
    }
    // Mudou só um filtro: a ficha é a mesma.
    if (options.filtersOnly && this.ctxData) return this.ctxData;
    const actor = this.actor;
    const classes = actorClasses(actor);
    const paths = arcanistPaths(actor);
    const owned = actorSpells(actor);
    const arc = applySpellPowers(buildCasterProfiles({ classes, arcanistPaths: paths }), spellPowers(actor), owned).find(p => p.id === 'arcanista');
    const req = checkRequirements({
      isMago: paths.includes('mago'),
      hasPower: hasPower(actor, 'Escriba Arcano'),
      scribeSkill: trainedSkillMatching(actor, 'escriba')
    });
    const scrolls = [...(actor?.items ?? [])]
      .filter(i => i.type === 'consumivel' && i.system?.tipo === 'scroll')
      .map(i => ({ item: i, spell: this.#scrollSpell(i, this.byUuid, this.byKey) }));
    this.ctxData = {
      arc, req, scrolls,
      books: otherGrimorios(actor),
      ownBook: grimorioState(actor),
      divine: freeDivineCircles(arc),
      maxCircle: arc?.maxCircle ?? 0,
      ownedKeys: new Set(owned.map(s => s.key)),
      // Carteira inteira em TC (ouro, prata e cobre), como na Loja e na Fabricação.
      wallet: totalTC(coinsOf(actor)),
      copied: owned.filter(s => s.learnedBy === 'escriba')
    };
    this.view.tab ??= scrolls.length ? 'scrolls' : 'grimoire';
    return this.ctxData;
  }

  /**
   * Descobre a magia de um pergaminho. O sistema cria o pergaminho a partir da magia da FICHA:
   * flags.core.sourceId = "Actor.x.Item.y" (a magia da ficha), e o nome vira "Pergaminho de <magia>".
   * Ordem: sourceId direto no compêndio → origem da magia da ficha → nome.
   */
  #scrollSpell(item, byUuid, byKey) {
    const src = item.flags?.core?.sourceId ?? item._stats?.compendiumSource ?? null;
    if (src && byUuid.has(src)) return byUuid.get(src);
    if (src) {
      let origin = null;
      try { origin = fromUuidSync(src); } catch { origin = null; }
      const originSrc = origin?._stats?.compendiumSource ?? origin?.flags?.core?.sourceId;
      if (originSrc && byUuid.has(originSrc)) return byUuid.get(originSrc);
      if (origin?.name && byKey.has(fold(origin.name))) return byKey.get(fold(origin.name));
    }
    const name = fold(item.name).replace(/^pergaminho\s*(de|da|do|:)?\s*/, '');
    if (byKey.has(name)) return byKey.get(name);
    // Último recurso: a magia de nome mais longo contido no nome do pergaminho.
    let best = null;
    for (const [key, sp] of byKey) if (name.endsWith(key) && (!best || key.length > best.key.length)) best = sp;
    return best;
  }

  async _renderHTML() {
    const c = this.ctxData;
    const frame = { tool: 'escriba', extra: 't20tk-es t20tk-cn', actor: this.actor, who: c?.arc ? `${escapeHtml(c.arc.label)} ${c.arc.level} · até ${c.maxCircle}º círculo` : 'sem Arcanista', eyebrow: 'Magias e estudo', title: 'Escriba Arcano', subtitle: 'Copie magias de pergaminhos e grimórios: 1 dia e T$ 250 por PM. Não gasta escolhas de nível.' };
    if (!this.actor) return toolFrame({ ...frame, who: '' }, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha.</p></div>');
    frame.stats = [{ ico: 'scroll', label: 'Pergaminhos', value: c.scrolls.length }, { ico: 'book2', label: 'Copiadas', value: c.copied.length }, { ico: 'coins', label: 'Bolsa', value: formatTC(c.wallet), tone: 'gold' }];
    frame.chips = [c.arc ? { ico: 'wand', text: `${this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0]} · ${c.arc.label} ${c.arc.level}` } : null, c.maxCircle ? { ico: 'star', text: `até ${c.maxCircle}º círculo` } : null].filter(Boolean);
    const tab = (id, icon, label, count = null) => `<button type="button" role="tab" data-action="switchView" data-view="${id}" aria-pressed="${this.view.tab === id}">${ico(icon)}${label}${count === null ? '' : ` <span class="t20tk-count">${count}</span>`}</button>`;
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${tab('scrolls', 'scroll', 'Pergaminhos', c.scrolls.length)}${tab('grimoire', 'book2', 'Grimórios')}${tab('all', 'package', 'Todas')}</div></div>`;
    const main = `${tabs}<div class="t20tk-cn-body">
      ${this.#bookPicker()}
      <div data-region="desk">${this.#desk()}</div>
      ${spellFilterPanel(this.sf, this.sfOptions, { count: this.#countText(), packs: this.catalog.packs })}
      <ol class="t20tk-cn-spells" data-region="results">${this.#renderRows()}</ol></div>`;
    return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${main}</div><aside class="t20tk-gr-side" data-region="side">${this.#side()}</aside></div>`);
  }

  #countText() { const n = this.#rows().length; return `${n} fonte${n === 1 ? '' : 's'}`; }

  /** Grimório escolhido como fonte. null: a lista completa dos compêndios. */
  #book() {
    const { books } = this.ctxData;
    if (this.view.book === '') return null;
    return books.find(b => b.id === this.view.book) ?? books[0] ?? null;
  }

  /** De qual grimório copiar: só aparece quando há o de outro mago ao alcance. */
  #bookPicker() {
    const { books } = this.ctxData;
    if (this.view.tab === 'scrolls' || !books.length) return '';
    return `<div><span class="t20tk-eg-label">De qual grimório</span>${chipFilter('pickBook', [...books.map(b => [b.id, `${b.name} (${b.where})`]), ['', 'Outro (todas as magias)']], this.#book()?.id ?? '', 'De qual grimório')}</div>`;
  }

  /**
   * Fontes da aba atual: { key, spell, label, scroll, book, via, can, owned }. A contagem, a mesa e a lista pedem o mesmo
   * resultado: fica guardado até a ficha, a aba ou um filtro mudar.
   */
  #rows() {
    const c = this.ctxData;
    const book = this.#book();
    const key = `${this.view.tab}|${book?.id ?? ''}|${JSON.stringify(this.sf)}`;
    if (this._rows?.ctx === c && this._rows.key === key) return this._rows.list;
    const source = ({ spell, label, scroll = null, book = null, via }) => ({
      key: `${scroll?.id ?? book?.id ?? 'grimorio'}|${spell?.uuid ?? ''}`, spell, label, scroll, book, via,
      can: spell ? canCopy(spell, c) : { ok: false, reason: `Não encontrei a magia deste ${scroll ? 'pergaminho' : 'grimório'} nos compêndios.` }, owned: !!spell && c.ownedKeys.has(spell.key)
    });
    const list = [];
    // Pergaminhos e magias de um grimório passam pelos mesmos filtros. Sem filtro, entram também os não reconhecidos.
    const filtered = this.sf.query || Object.entries(EMPTY_FILTERS).some(([k, v]) => k !== 'sort' && (this.sf[k] ?? v) !== v);
    const addKnown = entries => {
      const known = entries.map(e => (e.spell ? this.catalog.byUuid.get(e.spell.uuid) : null)).filter(Boolean);
      const via = new Map(filterSpells([...new Set(known)], this.sf).results.map(r => [r.spell.uuid, r.via]));
      for (const e of entries) if (e.spell ? via.has(e.spell.uuid) : !filtered) list.push(source({ ...e, via: via.get(e.spell?.uuid) }));
    };
    if (this.view.tab !== 'grimoire') addKnown(c.scrolls.map(({ item, spell }) => ({ spell, label: item.name, scroll: item })));
    if (this.view.tab !== 'scrolls') {
      if (book) addKnown(book.spells.map(s => ({ spell: this.byUuid.get(s.uuid) ?? this.byKey.get(s.key) ?? null, label: s.name, book })));
      else for (const { spell, via } of filterSpells(this.arcane, this.sf).results) list.push(source({ spell, via, label: spell.name }));
    }
    this._rows = { ctx: c, key, list };
    return list;
  }

  /** Quem pode copiar esta fonte: a regra, ou o mestre abrindo exceção. */
  #canClick(row) { return !!(this.actor?.isOwner && row?.spell && !row.owned && copyCost(row.spell.circle) && ((row.can.ok && this.ctxData.req.status !== 'blocked') || game.user.isGM)); }

  /** Fonte na mesa: a escolhida, se ainda está na lista, ou a primeira que dá para copiar. */
  #picked() {
    const rows = this.#rows().filter(r => r.spell && !r.owned && copyCost(r.spell.circle));
    return rows.find(r => r.key === this.view.pick) ?? rows.find(r => r.can.ok) ?? null;
  }

  /** A mesa: a fonte de um lado e, do outro, a página do grimório com uma linha por PM. */
  #desk() {
    const row = this.#picked();
    if (!row) return '<p class="t20tk-bz-empty">Escolha uma fonte na lista para ver os dias e o custo da cópia.</p>';
    const { spell, scroll, book } = row;
    const lost = LOST_BOOK[this.ctxData.ownBook];
    const cost = copyCost(spell.circle);
    const lines = Array.from({ length: cost.pm }, (_, i) => `<li><b>Dia ${i + 1}</b>${scribble([220, 190, 152][i % 3])}<em>${money(cost.tibares / cost.pm)}</em></li>`).join('');
    return `<section class="t20tk-ec-desk" aria-label="Na mesa">
      <div class="t20tk-ec-copy">
        <div class="t20tk-ec-source" data-school="${escapeHtml(spell.school ?? '')}"><span class="t20tk-eg-label">Copiar de</span><b>${escapeHtml(scroll?.name ?? book?.name ?? 'Grimório de outro mago')}</b>
          <div><span>${spellFace(spell)}</span><p><b>${escapeHtml(spell.name)}</b>${escapeHtml(SPELL_SCHOOLS[spell.school] ?? '')}</p></div>
          <b data-tone="gold">${spell.circle}º círculo, ${cost.pm} PM</b>
          <p class="t20tk-ec-keep" data-tone="pos">${ico('checkc')}${scroll ? SCROLL_KEPT : 'O grimório não se gasta'}</p></div>
        <span class="t20tk-ec-pen">${ico('pencil')}</span>
        <div class="t20tk-ec-page"><span class="t20tk-eg-label">Seu grimório${lost ? ` (${lost})` : ''}</span><p><b>${escapeHtml(spell.name)}</b><span>Cada PM é uma linha: 1 dia e ${money(cost.tibares / cost.pm)}</span></p>
          <ol class="t20tk-ec-lines"${cost.pm > 6 ? ' data-cols="2"' : ''}>${lines}</ol></div>
      </div>
      <p class="t20tk-ec-total"><span>${ico('clock')}${plural(cost.days)}</span><span data-tone="gold">${ico('coins')}${money(cost.tibares)}</span><span>${ico('star')}Não gasta escolha de nível</span></p>
    </section>`;
  }

  #side() {
    const c = this.ctxData;
    const row = this.#picked();
    const cost = row ? copyCost(row.spell.circle) : null;
    const left = cost ? c.wallet - toTC(cost.tibares) : 0;
    const line = (label, value, tone = '') => `<li><span>${escapeHtml(label)}</span><b${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(value)}</b></li>`;
    const bill = cost ? `<div class="t20tk-cn-box t20tk-ec-bill"><span class="t20tk-eg-label">Conta</span>
        <ul class="t20tk-gr-kv t20tk-cn-kv">${line(`${cost.pm} PM × ${money(cost.tibares / cost.pm)}`, money(cost.tibares), 'gold')}${line('Sua bolsa', formatTC(c.wallet))}${left >= 0 ? line('Fica com', formatTC(left)) : line('Falta', formatTC(-left), 'neg')}</ul>
        <b data-tone="${left >= 0 ? 'pos' : 'warn'}">${left >= 0 ? 'O dinheiro dá para copiar' : 'Acerte o pagamento com o mestre'}</b></div>` : '';
    const req = c.req.items.map(i => `<li title="${escapeHtml(i.note ?? '')}"><span data-tone="${i.ok ? 'pos' : i.ok === false ? 'neg' : 'warn'}">${ico(i.ok ? 'check' : i.ok === false ? 'x' : 'alert')}</span>${escapeHtml(i.label)}${i.ok === null ? ' (conferir)' : ''}</li>`).join('');
    return `${bill}
      <div class="t20tk-cn-box"><span class="t20tk-eg-label">Requisitos</span><ul class="t20tk-ec-req">${req}</ul>
        ${c.req.status === 'blocked' ? note(`Faltam pré-requisitos. ${game.user.isGM ? 'Como mestre, você ainda pode copiar.' : 'Fale com o mestre.'}`, 'warn') : ''}</div>
      ${row && !row.can.ok ? statusBox({ icon: 'lock', title: 'Não dá agora', lines: [row.can.reason], tone: 'warn' }) : ''}
      ${LOST_BOOK[c.ownBook] ? statusBox({ icon: 'alert', title: `Seu grimório está ${LOST_BOOK[c.ownBook]}`, lines: ['A magia copiada entra na ficha e é escrita nele quando você o recuperar.'], tone: 'warn' }) : ''}
      ${sideHead('scroll', 'Como funciona')}
      ${note('Você confirma os dias e o custo, e a magia entra na ficha na hora, já escrita no seu grimório se ele estiver com você. O mestre pode avançar os dias no relógio do mundo. O pergaminho continua na ficha; se a mesa considerar que ele se gasta, apague à mão (JdA p. 38).')}
      ${row ? `<div class="t20tk-cn-foot">${primary({ icon: 'scroll', text: `Copiar ${row.spell.name}`, disabled: !this.#canClick(row), data: { 'data-action': 'copy', 'data-uuid': row.spell.uuid, 'data-scroll': row.scroll?.id } })}</div>` : ''}`;
  }

  #renderRows() {
    const c = this.ctxData;
    const rows = this.#rows();
    if (!rows.length) return `<li class="t20tk-bz-empty">${this.view.tab === 'scrolls' && !c.scrolls.length ? 'Nenhum pergaminho no inventário. Pergaminhos são consumíveis do tipo "pergaminho".' : 'Nenhuma fonte com esses filtros.'}</li>`;
    const picked = this.#picked()?.key;
    const line = r => {
      const { spell, scroll, book, can, owned, via } = r;
      if (!spell) return `<li class="t20tk-cn-spell is-static" data-status="review"><span class="t20tk-cn-tile">${ico('alert')}</span><span class="t20tk-cn-spell-text"><b>${escapeHtml(r.label)}</b><small>${escapeHtml(can.reason)}</small></span></li>`;
      const cost = copyCost(spell.circle);
      const early = spell.circle > c.maxCircle;
      return spellRow({
        school: spell.school, icon: scroll ? 'scroll' : 'book2', img: spell.img, name: spell.name, sub: scroll ? scroll.name : `${book?.name ?? 'Grimório'}, ${(SPELL_SCHOOLS[spell.school] ?? '').toLowerCase()}`,
        status: owned ? 'owned' : can.ok ? 'allowed' : 'blocked', selected: r.key === picked, extraHtml: viaTags(via),
        cells: cost && !owned ? [{ text: plural(cost.days), html: `<span class="t20tk-ec-days" aria-hidden="true">${'<i></i>'.repeat(cost.days)}</span>` }, { text: money(cost.tibares), tone: 'gold' }] : [],
        actHtml: owned ? spellWhy({ icon: 'check', text: 'Já conhece', tone: 'done' }) : can.ok ? '<span class="t20tk-ui-button">Escolher</span>' : spellWhy({ icon: 'lock', text: early ? `Só com ${spell.circle}º círculo` : can.reason, tone: 'warn', title: can.reason }),
        picked: can.ok ? 'Na mesa' : '', data: { 'data-action': 'pick', 'data-key': r.key }
      });
    };
    return [
      { icon: 'check', text: 'Dá para copiar', tone: 'pos', note: c.maxCircle ? `até o ${c.maxCircle}º círculo, o que você já lança` : '', list: rows.filter(r => r.can.ok) },
      { icon: 'lock', text: 'Não dá agora', tone: 'warn', note: 'o motivo está em cada linha', list: rows.filter(r => !r.can.ok) }
    ].map(({ list, ...g }) => (list.length ? spellGroup(g) + list.map(line).join('') : '')).join('');
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    bindRoleButtons(this);
    bindSpellFilterPanel(this.element, this.sf, kind => {
      if (kind !== 'query') return this.render({ filtersOnly: true });
      // Digitando: troca só as partes, para não tirar o foco da busca.
      for (const [region, html] of [['results', this.#renderRows()], ['desk', this.#desk()], ['side', this.#side()]]) this.element.querySelector(`[data-region="${region}"]`).innerHTML = html;
      const c = this.element.querySelector('[data-sf-count]'); if (c) c.textContent = this.#countText();
    });
  }

  _onFirstRender() {
    watchActor(this, { ignore: COMBAT_PATHS });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static #onTab(event, target) { this.view.tab = target.dataset.view; this.render({ filtersOnly: true }); }

  static #onPick(event, target) { this.view.pick = target.dataset.key; this.render({ filtersOnly: true }); }

  static #onPickBook(event, target) { this.view.book = target.dataset.value; this.render({ filtersOnly: true }); }

  static async #onCopy(event, target) {
    const actor = this.actor;
    const c = this.ctxData;
    const book = target.dataset.scroll ? null : this.#book();
    if (!actor?.isOwner) return ui.notifications.warn('Você não tem permissão para alterar esta ficha.');
    const spell = this.byUuid.get(target.dataset.uuid);
    if (!spell) return;
    const cost = copyCost(spell.circle);
    if (!cost) return ui.notifications.warn('Círculo da magia não identificado.');
    const can = canCopy(spell, c);
    const gm = game.user.isGM;
    if (!can.ok && !gm) return ui.notifications.warn(can.reason);
    if (c.req.status === 'blocked' && !gm) return ui.notifications.warn('Faltam pré-requisitos do Escriba Arcano.');
    const due = toTC(cost.tibares);
    const enough = c.wallet >= due;
    const warn = [...(can.ok ? [] : [can.reason]), ...c.req.items.filter(i => i.ok !== true).map(i => `${i.label}: ${i.ok === false ? 'não atende' : 'conferir'}`)];
    const content = `<p>Copiar <b>${escapeHtml(spell.name)}</b> (${spell.circle}º círculo, ${cost.pm} PM).</p>
      <p>Custo: <b>${cost.days} dia${cost.days > 1 ? 's' : ''} de trabalho</b> e <b>${money(cost.tibares)}</b> em matérias-primas.</p>
      ${warn.length ? `<ul>${warn.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>` : ''}
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="pay" ${enough ? 'checked' : 'disabled'}> Descontar ${money(cost.tibares)} do dinheiro (${formatTC(c.wallet)} disponíveis)</label>
      ${gm ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="advance"> Avançar ${cost.days} dia${cost.days > 1 ? 's' : ''} no relógio do mundo</label>` : ''}
      ${enough ? '' : '<p><small>Dinheiro insuficiente. Acerte o pagamento com o mestre.</small></p>'}`;
    const choice = await toolkitDialog().wait({
      window: { title: 'Escriba Arcano' },
      content,
      buttons: [
        { action: 'ok', label: 'Copiar magia', default: true, callback: (ev, button) => ({ pay: !!button.form.elements.pay?.checked, advance: !!button.form.elements.advance?.checked }) },
        { action: 'cancel', label: 'Cancelar' }
      ],
      rejectClose: false
    });
    if (!choice || choice === 'cancel') return;
    try {
      const doc = await fromUuid(spell.uuid);
      if (!doc) throw new Error('Magia não encontrada no compêndio.');
      const data = game.items.fromCompendium(doc);
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.learnedBy`, 'escriba');
      foundry.utils.mergeObject(data, spellKeyData(c.arc?.key ?? 'int'));
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.learnedFrom`, target.dataset.scroll ? 'pergaminho' : 'grimorio');
      await Promise.all([actor.createEmbeddedDocuments('Item', [data]), choice.pay && enough ? pay(actor, due) : null]);
      if (choice.advance && gm) await game.time.advance(cost.days * 86400);
      await postCard(actor, {
        tool: 'escriba', tone: 'success', title: `${spell.name} copiada`, subtitle: `${actor.name} · ${target.dataset.scroll ? 'de um pergaminho' : book ? `de ${book.name}` : 'de um grimório'}`,
        items: [{ name: spell.name, img: spell.img, note: `${spell.circle}º círculo · ${SPELL_SCHOOLS[spell.school] ?? ''}` }],
        rows: [['Trabalho', `${cost.days} dia${cost.days > 1 ? 's' : ''}`], ['Custo', `${money(cost.tibares)}${choice.pay && enough ? ' (pago)' : ' (a acertar)'}`]],
        note: 'Magia copiada com Escriba Arcano: não ocupa as escolhas de nível.'
      });
      ui.notifications.info(`${spell.name} copiada para o grimório.`);
    } catch (error) {
      console.error('[T20 Toolkit] Escriba Arcano:', error);
      ui.notifications.error(`Não foi possível copiar: ${error.message}`);
    }
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openEscriba({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-escriba-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new EscribaApp({ actor, ...hostedWide() });
  await present(app);
  return app;
}
