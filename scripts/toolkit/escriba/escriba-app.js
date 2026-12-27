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
import { buildCasterProfiles, applySpellPowers } from '../core/caster-rules.js';
import { spellPowers } from '../core/caster-context.js';
import { getSpellCatalog } from '../core/spells/spell-catalog.js';
import { filterSpells, filterOptions, EMPTY_FILTERS } from '../core/spells/spell-filter.js';
import { spellFilterPanel, bindSpellFilterPanel, viaTags } from '../ui/spell-filter-panel.js';
import { getSpellIndex } from '../core/spell-index.js';
import { copyCost, checkRequirements, canCopy, freeDivineCircles } from './escriba-rules.js';
import { toolFrame, onNavigate, onTheme, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { postCard } from '../ui/chat.js';
import { coinsOf, totalTC, toTC, formatTC, pay } from '../core/wallet.js';
import { toolkitDialog } from '../ui/dialog.js';
import { otherGrimorios, grimorioState } from '../grimorio/grimorio-state.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const money = n => `T$ ${Number(n).toLocaleString('pt-BR')}`;

export class EscribaApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-escriba-app'],
    tag: 'section',
    window: { title: 'Escriba Arcano', icon: 'fa-solid fa-feather', resizable: true },
    position: { width: 860, height: 720 },
    actions: {
      copy: EscribaApp.#onCopy,
      switchView: EscribaApp.#onTab,
      pickBook: EscribaApp.#onPickBook,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: EscribaApp.#onOpenSheet
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-escriba-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.view = { tab: 'scrolls', book: null };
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
    const frame = { tool: 'escriba', extra: 't20tk-es', actor: this.actor, who: c?.arc ? `${escapeHtml(c.arc.label)} ${c.arc.level} · até ${c.maxCircle}º círculo` : 'sem Arcanista', eyebrow: 'Magias e estudo', title: 'Escriba Arcano', subtitle: 'Copie magias de pergaminhos e grimórios: 1 dia e T$ 250 por PM. Não gasta escolhas de nível.' };
    if (!this.actor) return toolFrame({ ...frame, who: '' }, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha (botão Toolkit).</p></div>');
    const book = this.#book();
    const rows = this.#rows();
    frame.stats = [{ ico: 'scroll', label: 'Pergaminhos', value: c.scrolls.length }, { ico: 'book2', label: 'Copiadas', value: c.copied.length }, { ico: 'coins', label: 'Tibares', value: formatTC(c.wallet), tone: 'gold' }];
    frame.chips = [c.arc ? { ico: 'wand', text: `${this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0]} · ${c.arc.label} ${c.arc.level}` } : null, { ico: 'coins', text: formatTC(c.wallet) }].filter(Boolean);
    // Figma: requisitos em etiquetas, fontes em linhas com os dias, o custo e Copiar.
    const req = c.req.items.map(i => `<span class="t20tk-es-reqchip" data-ok="${i.ok}" title="${escapeHtml(i.note ?? '')}">${ico(i.ok === true ? 'check' : i.ok === false ? 'x' : 'alert')}${escapeHtml(i.label)}</span>`).join('');
    const reqNote = c.req.status === 'blocked'
      ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}Faltam pré-requisitos. ${game.user.isGM ? 'Como mestre, você ainda pode copiar.' : 'Fale com o mestre.'}</p>` : '';
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">
        <button type="button" role="tab" data-action="switchView" data-view="scrolls" aria-pressed="${this.view.tab === 'scrolls'}">${ico('scroll')}Pergaminhos <span class="t20tk-count">${c.scrolls.length}</span></button>
        <button type="button" role="tab" data-action="switchView" data-view="grimoire" aria-pressed="${this.view.tab === 'grimoire'}">${ico('book2')}Grimórios</button>
      </div><span class="t20tk-gr-tabsfill"></span></div>`;
    const lostBook = ['perdido', 'destruido'].includes(c.ownBook)
      ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}O seu grimório está ${c.ownBook === 'perdido' ? 'perdido' : 'destruído'}. A magia copiada entra na ficha e é escrita nele quando você o recuperar.</p>` : '';
    const pick = (id, label, title = '') => `<button type="button" class="t20tk-chip ${(book?.id ?? '') === id ? 'is-on' : ''}" data-action="pickBook" data-book="${escapeHtml(id)}" aria-pressed="${(book?.id ?? '') === id}" title="${escapeHtml(title)}">${escapeHtml(label)}</button>`;
    const books = this.view.tab === 'grimoire' && c.books.length
      ? `<div class="t20tk-es-reqbox"><p class="t20tk-loja-label">De qual grimório</p><div class="t20tk-es-reqchips">${c.books.map(b => pick(b.id, `${b.name} (${b.where})`, `${b.spells.length} magias`)).join('')}${pick('', 'Outro (todas as magias)')}</div></div>` : '';
    const main = `${tabs}
      <div class="t20tk-es-reqbox"><p class="t20tk-loja-label">Requisitos</p><div class="t20tk-es-reqchips">${req}</div></div>${reqNote}${lostBook}${books}
      ${this.view.tab === 'grimoire' && !book ? `<div class="t20tk-es-filters">${spellFilterPanel(this.sf, this.sfOptions, { count: `${rows.length} magias`, packs: this.catalog.packs })}</div>` : ''}
      <h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('package')}Fontes disponíveis</h4>
      <ol class="t20tk-gr-items t20tk-es-list" data-region="results">${this.#renderRows()}</ol>
      <p class="t20tk-gr-callout t20tk-es-note">${ico('scroll')}O pergaminho e o grimório de origem ficam na ficha depois da cópia; se a mesa considerar que o pergaminho se gasta, apague-o à mão.</p>
      `;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('scroll')}Cópia</h4>
      <ul class="t20tk-gr-kv">${kv('clock', 'Tempo', '1 dia por PM')}${kv('coins', 'Custo', 'T$ 250 por PM', 'gold')}${kv('star', 'Até o círculo', `${c.maxCircle ? `${c.maxCircle}º` : '—'}`)}${kv('book2', 'Já copiadas', String(c.copied.length))}${kv('coins', 'Seu dinheiro', formatTC(c.wallet), 'gold')}</ul>
      <p class="t20tk-bz-note">Copiar abre a confirmação com dias e custo; a magia entra na ficha na hora e você escolhe se desconta o dinheiro. O mestre pode avançar os dias no relógio do mundo. Magias copiadas não ocupam as escolhas de nível (JdA p. 38).</p>`;
    return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${main}</div><aside class="t20tk-gr-side">${side}</aside></div>`);
  }

  /** Grimório escolhido como fonte (o primeiro disponível, até a pessoa escolher). null: a lista completa. */
  #book() {
    if (this.view.book === '') return null;
    const books = this.ctxData.books;
    return books.find(b => b.id === this.view.book) ?? books[0] ?? null;
  }

  /** Linhas da aba atual. A contagem e a lista pedem o mesmo resultado: fica guardado até a ficha, a aba ou um filtro mudar. */
  #rows() {
    const c = this.ctxData;
    const book = this.#book();
    const key = `${this.view.tab}|${book?.id ?? ''}|${JSON.stringify(this.sf)}`;
    if (this._rows?.ctx === c && this._rows.key === key) return this._rows.list;
    const list = this.view.tab === 'scrolls'
      ? c.scrolls.map(({ item, spell }) => ({ spell, label: item.name, scroll: item }))
      : book ? book.spells.map(s => ({ spell: this.byUuid.get(s.uuid) ?? this.byKey.get(s.key) ?? null, label: s.name }))
      : filterSpells(this.arcane, this.sf).results.map(({ spell, via }) => ({ spell, via, label: spell.name }));
    this._rows = { ctx: c, key, list };
    return list;
  }

  #renderRows() {
    const c = this.ctxData;
    const rows = this.#rows();
    if (!rows.length) return `<li class="t20tk-bz-empty">${this.view.tab === 'scrolls' ? 'Nenhum pergaminho no inventário. Pergaminhos são consumíveis do tipo "pergaminho".' : 'Nenhuma magia encontrada.'}</li>`;
    return rows.map(({ spell, label, scroll, via }) => {
      if (!spell) return `<li class="t20tk-gr-item" data-status="review"><span class="t20tk-gr-item-ico">${ico('alert')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(label)}</b><small>Não encontrei esta magia nos compêndios.</small></span></li>`;
      const can = canCopy(spell, c);
      const cost = copyCost(spell.circle);
      const owned = c.ownedKeys.has(spell.key);
      const canClick = this.actor.isOwner && (can.ok || (game.user.isGM && !owned));
      const badge = owned ? `<span class="t20tk-bz-badge" data-status="owned">${ico('check')}Já conhece</span>` : cost ? `<span class="t20tk-gr-qty t20tk-loja-circle">${ico('mana')}${cost.pm} PM</span>` : '';
      return `<li class="t20tk-gr-item${owned ? ' is-off' : ''}" data-status="${can.ok ? 'allowed' : 'blocked'}">
        <span class="t20tk-gr-item-ico">${ico(scroll ? 'scroll' : 'book2')}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(scroll ? label : spell.name)}${scroll && label !== spell.name ? ` <small>· ${escapeHtml(spell.name)}</small>` : ''} ${badge}</b><small>${ico('clock')}${cost ? `${cost.days} dia${cost.days > 1 ? 's' : ''}` : '—'} · ${escapeHtml(SPELL_SCHOOLS[spell.school] ?? '')} · ${spell.circle}º${can.ok ? '' : ` · ${escapeHtml(can.reason)}`}</small>${viaTags(via)}</span>
        ${cost ? `<span class="t20tk-gr-price">${ico('coins')}${escapeHtml(money(cost.tibares))}</span>` : ''}
        <span class="t20tk-gr-item-act">${canClick ? `<button type="button" class="t20tk-ui-button" data-action="copy" data-uuid="${spell.uuid}" ${scroll ? `data-scroll="${scroll.id}"` : ''}>${ico('scroll')}Copiar</button>` : ''}</span></li>`;
    }).join('');
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    bindSpellFilterPanel(this.element, this.sf, kind => {
      if (kind !== 'query') return this.render({ filtersOnly: true });
      this.element.querySelector('[data-region="results"]').innerHTML = this.#renderRows();
      const c = this.element.querySelector('[data-sf-count]'); if (c) c.textContent = `${this.#rows().length} magias`;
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

  static #onTab(event, target) { this.view.tab = target.dataset.view; this.render(); }

  static #onPickBook(event, target) { this.view.book = target.dataset.book; this.render(); }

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
  const app = new EscribaApp({ actor, ...hosted() });
  await present(app);
  return app;
}
