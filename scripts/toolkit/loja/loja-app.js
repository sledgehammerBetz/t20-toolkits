/**
 * Loja — janela do Toolkit.
 * Vitrine (o que a loja vende, também como item superior ou encantado), Aprimorar (melhorias e encantos nos itens da ficha), Magias (pergaminhos e poções feitos de qualquer magia, com aprimoramentos na poção), Vender (itens da ficha), Balcão (compra e venda juntas, barganha, troco) e,
 * para o mestre, a configuração da loja (preços, venda, barganha, vitrine escolhida a dedo).
 */
import { watchActor } from '../ui/live-refresh.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml, fold } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { cardHTML, metric } from '../ui/components.js';
import { formatTC, formatCoins } from '../core/wallet.js';
import { CATEGORIES, CATEGORY, buyUnitTC, settle, sellsSpells, catalogSpell, spellOffer, shopForgeCat, forgeOffer, shopForgeProblems, normalizePick, pickLabel } from './loja-rules.js';
import { upgradesFor, MATERIALS, materialPrice, CATEGORIES as FORGE_CATS, forgeQuote } from '../fabricacao/forja-rules.js';
import { enchantsFor, enchantLabel } from '../fabricacao/forja-actions.js';
import { getShop, setShop, shopGoods, getShopCatalog, traderInfo, sellable, cartLines, rollBarganha, checkout, forgive, toStock,
  shopSpells, addSpellToCart, extraGoods, addForgeToCart, upgradeable, addUpgradeToCart } from './loja-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['vitrine', 'Vitrine'], ['magias', 'Magias'], ['aprimorar', 'Aprimorar'], ['vender', 'Vender'], ['balcao', 'Balcão'], ['mestre', 'Mestre']];
const emptyCart = () => ({ buy: {}, sell: {}, spell: {}, forge: {}, upgrade: {} });
const MAX_ROWS = 300;
const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

export class LojaApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-loja-app'],
    tag: 'section',
    window: { title: 'Loja', icon: 'fa-solid fa-store', resizable: true },
    position: { width: 940, height: 760 },
    actions: {
      view: LojaApp.#onView,
      category: LojaApp.#onCategory,
      addBuy: LojaApp.#onAddBuy,
      addSell: LojaApp.#onAddSell,
      addSpell: LojaApp.#onAddSpell,
      addForge: LojaApp.#onAddForge,
      addUpgrade: LojaApp.#onAddUpgrade,
      circle: LojaApp.#onCircle,
      removeLine: LojaApp.#onRemoveLine,
      clearCart: LojaApp.#onClearCart,
      barganha: LojaApp.#onBarganha,
      checkout: LojaApp.#onCheckout,
      toggleStock: LojaApp.#onToggleStock,
      removeStock: LojaApp.#onRemoveStock,
      forgive: LojaApp.#onForgive,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: LojaApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super({ id: `t20tk-loja-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.ui = { view: view ?? 'vitrine', category: '', query: '', circle: 0 };
    this.cart = emptyCart();
    this.deal = { barganha: null, contacts: false, extra: 0 };
    this.goods = null;
    this._hooks = [];
  }

  get title() { return this.actor ? `Loja — ${this.actor.name}` : 'Loja'; }

  async _prepareContext() {
    this.shop = getShop();
    this.goods = await shopGoods(this.shop);
    this.allGoods = [...this.goods, ...await extraGoods(this.actor, this.cart, this.goods, this.shop)];
    if (this.ui.view === 'aprimorar' && this.actor) this.forgeables = await upgradeable(this.actor);
    if (this.ui.view === 'magias') this.spells = await shopSpells(this.shop);
    if (this.ui.view === 'mestre' && game.user?.isGM) this.catalog = await getShopCatalog();
    return {};
  }

  /* ---------- dados ---------- */

  /** Itens com a busca e a categoria atuais. A contagem e a lista pedem o mesmo resultado: fica guardado até algo mudar. */
  rows(list = this.goods) {
    const key = `${this.ui.category}|${this.ui.query}`;
    if (this._rows?.list === list && this._rows.key === key) return this._rows.out;
    const q = fold(this.ui.query);
    const out = (list ?? []).filter(r => (!this.ui.category || r.category === this.ui.category) && (!q || r.key.includes(q) || fold(r.packLabel).includes(q)));
    this._rows = { list, key, out };
    return out;
  }

  cartCount() { return Object.values(this.cart.buy).reduce((s, n) => s + n, 0) + Object.values(this.cart.sell).reduce((s, n) => s + n, 0); }

  info() { return this.actor ? traderInfo(this.actor, { contactsActive: this.deal.contacts }) : null; }

  /* ---------- render ---------- */

  async _renderHTML() {
    const gm = !!game.user?.isGM;
    const info = this.info();
    const views = VIEWS.filter(([id]) => (id !== 'mestre' || gm) && (id !== 'magias' || sellsSpells(this.shop)) && (id !== 'aprimorar' || this.shop.superior));
    if (!views.some(([id]) => id === this.ui.view)) this.ui.view = 'vitrine';
    const count = this.cartCount();
    const tabs = `<div class="t20tk-es-tabs" role="tablist">${views.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}">${label}${id === 'balcao' && count ? ` <span class="t20tk-count">${count}</span>` : ''}</button>`).join('')}</div>`;
    const body = this.ui.view === 'mestre' ? this.#renderGM()
      : this.ui.view === 'balcao' ? this.#renderCounter(info)
        : this.ui.view === 'vender' ? this.#renderSell(info)
          : this.ui.view === 'magias' ? this.#renderSpells(info)
            : this.ui.view === 'aprimorar' ? this.#renderUpgrade(info)
          : this.#renderShop(info);
    return toolFrame({
      tool: 'loja', extra: 't20tk-eng t20tk-loja', actor: this.actor, who: '',
      eyebrow: 'Comércio', title: this.shop.name,
      subtitle: 'Compre e venda com o dinheiro da ficha, com troco. Barganha com Diplomacia contra a Vontade do negociante.'
    }, `${this.#renderStatus(info)}${tabs}${body}`);
  }

  #renderStatus(info) {
    const s = this.shop;
    const shopLine = `${s.mode === 'vitrine' ? `Vitrine com ${s.stock.length} item(ns)` : 'Catálogo completo'} · preços ${s.price}% · compra usados por ${s.sell}%${s.barganha ? '' : ' · não barganha'}`;
    if (!info) return `<p class="t20tk-eng-status t20tk-bz-note">${escapeHtml(shopLine)}. Abra pela ficha (botão Toolkit) para comprar e vender.</p>`;
    const perks = [info.perks.sellBonus ? `${info.perks.sellSource}: vende 10% mais caro (não soma com barganha).` : '', info.perks.hasContacts ? 'Contatos no Submundo: 20% de desconto em itens mundanos, poções e pergaminhos quando ativo na comunidade.' : ''].filter(Boolean).join(' ');
    const offended = info.offended ? `<p class="t20tk-bz-warn">${escapeHtml(s.name)} está ofendido com ${escapeHtml(this.actor.name)} e não negocia até ${escapeHtml(this.#date(info.offended))}.</p>` : '';
    return `<section class="t20tk-eng-status"><div class="t20tk-metrics">
      ${metric('Bolsa', formatCoins(info.coins))}
      ${metric('Total', formatTC(info.money))}
      ${metric('Diplomacia', sign(info.dipl.value))}
      ${metric('Loja', `${s.price}% / venda ${s.sell}%`)}
    </div><p class="t20tk-bz-note">${escapeHtml(shopLine)}.${perks ? ` ${escapeHtml(perks)}` : ''}</p>${offended}</section>`;
  }

  #date(seconds) {
    const days = Math.ceil((seconds - (game.time?.worldTime ?? 0)) / 86400);
    return days <= 1 ? 'amanhã' : `daqui a ${days} dias`;
  }

  #filters(list, what) {
    const counts = Object.fromEntries(CATEGORIES.map(c => [c.id, (list ?? []).filter(r => r.category === c.id).length]));
    const chip = (value, label, n = null) => `<button type="button" class="t20tk-chip ${this.ui.category === value ? 'is-on' : ''}" data-action="category" data-value="${value}">${escapeHtml(label)}${n !== null ? ` <span class="t20tk-count">${n}</span>` : ''}</button>`;
    return `<section class="t20tk-bz-filters">
      <label class="t20tk-search"><span aria-hidden="true"><i class="fa-solid fa-magnifying-glass" inert></i></span><input type="search" data-loja-query value="${escapeHtml(this.ui.query)}" placeholder="Buscar pelo nome ou livro…" aria-label="Buscar ${what}"></label>
      <div class="t20tk-chips" role="group" aria-label="Categoria">${chip('', 'Todos')}${CATEGORIES.filter(c => counts[c.id]).map(c => chip(c.id, c.label, counts[c.id])).join('')}</div>
      <span class="t20tk-bz-count" data-loja-count>${this.rows(list).length} itens</span>
    </section>`;
  }

  #renderShop(info) {
    if (!this.goods.length) return `<p class="t20tk-bz-empty">${this.shop.mode === 'vitrine' ? 'A vitrine está vazia. O mestre escolhe os itens na aba Mestre.' : 'Nenhum item com preço nos compêndios.'}</p>`;
    return `${this.#filters(this.goods, 'item')}<ol class="t20tk-bz-list" data-region="results">${this.#renderGoods(info)}</ol>`;
  }

  #renderGoods(info = this.info()) {
    const rows = this.rows();
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhum item encontrado.</li>';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM);
    const html = rows.slice(0, MAX_ROWS).map(r => {
      const unit = buyUnitTC(r.price, this.shop);
      const inCart = this.cart.buy[r.uuid] ?? 0;
      const afford = !info || info.money >= unit;
      return cardHTML({
        img: r.img, status: afford ? 'allowed' : 'blocked', name: r.name,
        metaHtml: `${escapeHtml(CATEGORY[r.category]?.label ?? '')}${r.qty > 1 ? ` • pacote com ${r.qty}` : ''}`,
        source: r.book || r.packLabel,
        side: `<span class="t20tk-pill">${escapeHtml(formatTC(unit))}</span>${canBuy ? `<button type="button" class="t20tk-ui-button ${afford ? 't20tk-ui-button--primary' : ''}" data-action="addBuy" data-uuid="${escapeHtml(r.uuid)}"><i class="fa-solid fa-cart-plus" inert></i> ${inCart ? `No balcão (${inCart})` : 'Pôr no balcão'}</button>` : ''}${canBuy && this.shop.superior && shopForgeCat(r) ? `<button type="button" class="t20tk-ui-button" data-action="addForge" data-uuid="${escapeHtml(r.uuid)}" title="Com melhorias${this.shop.magic ? ', material especial ou encantos' : ' ou material especial'}"><i class="fa-solid fa-hammer" inert></i> Superior…</button>` : ''}`
      });
    }).join('');
    return rows.length > MAX_ROWS ? `${html}<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : html;
  }

  /* ---------- magias ---------- */

  spellRows() {
    const q = fold(this.ui.query);
    return (this.spells ?? []).filter(s => (!this.ui.circle || (s.circle ?? 1) === this.ui.circle) && (!q || s.key.includes(q)));
  }

  #renderSpells(info) {
    const list = this.spells ?? [];
    if (!list.length) return '<p class="t20tk-bz-empty">Nenhuma magia nos compêndios até o círculo desta loja.</p>';
    const circles = [...new Set(list.map(s => s.circle ?? 1))].sort();
    const chip = (v, label) => `<button type="button" class="t20tk-chip ${this.ui.circle === v ? 'is-on' : ''}" data-action="circle" data-value="${v}">${escapeHtml(label)}${v ? ` <span class="t20tk-count">${list.filter(s => (s.circle ?? 1) === v).length}</span>` : ''}</button>`;
    return `<p class="t20tk-bz-note">Pergaminhos e poções feitos de qualquer magia, pelo preço do livro: T$ 30 × PM². Na poção você escolhe os aprimoramentos, que somam no PM. Poção só de magia com alvo ou área.</p>
      <section class="t20tk-bz-filters">
      <label class="t20tk-search"><span aria-hidden="true"><i class="fa-solid fa-magnifying-glass" inert></i></span><input type="search" data-loja-query value="${escapeHtml(this.ui.query)}" placeholder="Buscar magia…" aria-label="Buscar magia"></label>
      <div class="t20tk-chips" role="group" aria-label="Círculo">${chip(0, 'Todos')}${circles.map(c => chip(c, `${c}º círculo`)).join('')}</div>
      <span class="t20tk-bz-count" data-loja-count>${this.spellRows().length} magias</span>
    </section><ol class="t20tk-bz-list" data-region="results">${this.#renderSpellRows(info)}</ol>`;
  }

  #renderSpellRows(info = this.info()) {
    const rows = this.spellRows();
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhuma magia encontrada.</li>';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM);
    const inCart = s => Object.entries(this.cart.spell).filter(([k, m]) => m.uuid === s.uuid && this.cart.buy[k]).reduce((n, [k]) => n + this.cart.buy[k], 0);
    const html = rows.slice(0, MAX_ROWS).map(s => {
      const spell = catalogSpell(s);
      const offers = ['pergaminho', 'pocao'].map(kind => spellOffer(spell, kind)).filter(Boolean);
      const n = inCart(s);
      const button = o => {
        const unit = buyUnitTC(o.price, this.shop);
        const afford = !info || info.money >= unit;
        const label = o.spell.kind === 'pocao' ? o.kindLabel : 'Pergaminho';
        return canBuy
          ? `<button type="button" class="t20tk-ui-button ${afford ? 't20tk-ui-button--primary' : ''}" data-action="addSpell" data-uuid="${escapeHtml(s.uuid)}" data-kind="${o.spell.kind}" title="${o.spell.kind === 'pocao' && o.augments.length ? 'Escolha os aprimoramentos ao pôr no balcão' : ''}"><i class="fa-solid fa-cart-plus" inert></i> ${escapeHtml(label)} ${escapeHtml(formatTC(unit))}${o.spell.kind === 'pocao' && o.augments.length ? '+' : ''}</button>`
          : `<span class="t20tk-pill">${escapeHtml(label)} ${escapeHtml(formatTC(unit))}</span>`;
      };
      return cardHTML({
        img: s.img, status: 'allowed', name: s.name,
        metaHtml: `${s.circle ?? 1}º círculo • ${offers[0]?.pm ?? 1} PM${s.type ? ` • ${escapeHtml(s.type)}` : ''}${n ? ` • <b>no balcão: ${n}</b>` : ''}`,
        source: s.book || s.packLabel,
        side: offers.map(button).join('')
      });
    }).join('');
    return rows.length > MAX_ROWS ? `${html}<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : html;
  }

  /* ---------- itens superiores ---------- */

  #renderUpgrade(info) {
    if (!this.actor || !info) return '<p class="t20tk-bz-empty">Abra pela ficha (botão Toolkit) para aprimorar seus itens.</p>';
    const list = this.forgeables ?? [];
    if (!list.length) return '<p class="t20tk-bz-empty">Nenhuma arma, munição, armadura, escudo, esotérico, ferramenta ou vestuário na ficha.</p>';
    const canBuy = this.actor.isOwner && !(info.offended && !game.user.isGM);
    return `<p class="t20tk-bz-note">${escapeHtml(this.shop.name)} acrescenta melhorias${this.shop.magic ? ', material especial e encantos' : ' e material especial'} aos seus itens. Você paga a diferença entre o preço novo e o antigo (JdA p. 164–167 e 334). Melhorias que o item já tem ficam.</p>
      <ol class="t20tk-bz-list">${list.map(r => {
      const label = k => enchantLabel(r.cat, k);
      const now = pickLabel(r.cat, r.state, { label });
      const inCart = Object.values(this.cart.upgrade).some(m => m.itemId === r.item.id);
      return cardHTML({
        img: r.item.img, status: 'allowed', name: r.item.name,
        meta: `${FORGE_CATS[r.cat]?.label ?? ''} • ${now || 'sem melhorias'} • base T$ ${r.basePrice.toLocaleString('pt-BR')}`,
        side: canBuy ? `<button type="button" class="t20tk-ui-button ${inCart ? 't20tk-ui-button--primary' : ''}" data-action="addUpgrade" data-id="${r.item.id}"><i class="fa-solid fa-hammer" inert></i> ${inCart ? 'No balcão' : 'Aprimorar…'}</button>` : ''
      });
    }).join('')}</ol>`;
  }

  /**
   * Janela de melhorias, material e encantos. `before`: o que o item já tem (fica marcado e travado).
   * `quote(pick)` → { text } para a prévia (null se nada novo); `problems(pick)` → lista. Devolve as escolhas finais ou null.
   */
  async #pickForge({ title, cat, before = { upgrades: [], material: '', enchants: [] }, quote, problems }) {
    const Dialog = foundry.applications.api.DialogV2;
    const enchOk = this.shop.magic && FORGE_CATS[cat]?.enchant;
    const ups = upgradesFor(cat);
    const enchants = enchOk ? enchantsFor(cat) : [];
    const mats = Object.entries(MATERIALS).filter(([k]) => materialPrice(k, cat) !== null);
    const pick = normalizePick({ upgrades: [...before.upgrades], material: before.material, enchants: [...before.enchants] });
    const box = (name, key, label, on, locked, note = '') => `<label class="t20tk-bz-check" ${note ? `title="${escapeHtml(note)}"` : ''}><input type="checkbox" name="${name}" value="${escapeHtml(key)}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''}> ${escapeHtml(label)}${locked ? ' <small>(já tem)</small>' : ''}</label>`;
    const body = () => {
      const q = quote(pick);
      const bad = problems(pick);
      return `<div class="t20tk-wz-field"><span>Melhorias</span><div class="t20tk-fab-augs">${ups.map(u => box('up', u.key, u.label, pick.upgrades.includes(u.key), before.upgrades.includes(u.key), u.note)).join('')}</div></div>
        ${mats.length ? `<label class="t20tk-pl-field">Material especial <select name="material" ${before.material || !pick.upgrades.includes('specialmaterial') ? 'disabled' : ''}><option value="">—</option>${mats.map(([k, m]) => `<option value="${k}" ${pick.material === k ? 'selected' : ''}>${escapeHtml(m.label)} (+T$ ${materialPrice(k, cat).toLocaleString('pt-BR')})</option>`).join('')}</select></label>` : ''}
        ${enchants.length ? `<div class="t20tk-wz-field"><span>Encantos</span><div class="t20tk-fab-augs">${enchants.map(e => box('en', e.key, e.label, pick.enchants.includes(e.key), before.enchants.includes(e.key))).join('')}</div></div>` : ''}
        <p>${q ? q.text : 'Escolha ao menos uma melhoria ou encanto.'}</p>
        ${bad.length ? `<p class="t20tk-bz-warn">${bad.map(escapeHtml).join(' ')}</p>` : ''}`;
    };
    return Dialog.wait({
      window: { title },
      position: { width: 560 },
      content: `<div class="t20tk-loja-forge">${body()}</div>`,
      rejectClose: false,
      buttons: [
        { action: 'go', label: 'Pôr no balcão', default: true, callback: () => {
          const bad = problems(pick);
          if (bad.length || !quote(pick)) { ui.notifications.warn(bad[0] ?? 'Escolha ao menos uma melhoria ou encanto.'); return null; }
          return normalizePick(pick);
        } },
        { action: 'cancel', label: 'Cancelar', callback: () => null }
      ],
      render: (event, dialog) => {
        const root = dialog.element.querySelector('.t20tk-loja-forge');
        root?.addEventListener('change', ev => {
          const t = ev.target;
          const list = t.name === 'up' ? pick.upgrades : t.name === 'en' ? pick.enchants : null;
          if (list) {
            const i = list.indexOf(t.value);
            if (t.checked && i < 0) list.push(t.value); else if (!t.checked && i >= 0) list.splice(i, 1);
            if (t.name === 'up' && t.value === 'specialmaterial' && !t.checked && !before.material) pick.material = '';
          } else if (t.name === 'material') pick.material = t.value;
          root.innerHTML = body();
        });
      }
    });
  }

  /** Aprimoramentos da poção: janela com um campo por aprimoramento. Devolve { id: vezes } ou null. */
  async #pickAugments(offer) {
    const Dialog = foundry.applications.api.DialogV2;
    const field = a => (a.repeat
      ? `<label class="t20tk-pl-field">${escapeHtml(a.name)} <small>(+${a.cost} PM cada)</small> <input type="number" name="${escapeHtml(a.id)}" value="0" min="0" step="1"></label>`
      : `<label class="t20tk-bz-check"><input type="checkbox" name="${escapeHtml(a.id)}"> ${escapeHtml(a.name)} <small>(+${a.cost} PM)</small></label>`);
    return Dialog.wait({
      window: { title: `${offer.kindLabel}: aprimoramentos` },
      position: { width: 460 },
      content: `<p class="t20tk-bz-note">Cada aprimoramento soma no PM da poção, e o preço é T$ 30 × PM². Sem nenhum: ${offer.pm} PM.</p><div class="t20tk-fab-augs">${offer.augments.map(field).join('')}</div>`,
      rejectClose: false,
      buttons: [
        { action: 'go', label: 'Pôr no balcão', default: true, callback: (event, button) => Object.fromEntries(offer.augments.map(a => {
          const el = button.form.elements[a.id];
          return [a.id, el?.type === 'checkbox' ? (el.checked ? 1 : 0) : Math.max(0, Math.floor(Number(el?.value) || 0))];
        }).filter(([, v]) => v)) },
        { action: 'cancel', label: 'Cancelar', callback: () => null }
      ]
    });
  }

  #renderSell(info) {
    if (!this.actor || !info) return '<p class="t20tk-bz-empty">Abra pela ficha (botão Toolkit) para vender.</p>';
    const mine = sellable(this.actor, this.shop);
    if (!mine.length) return '<p class="t20tk-bz-empty">Nenhum item com preço no inventário.</p>';
    return `<p class="t20tk-bz-note">${escapeHtml(this.shop.name)} paga ${this.shop.sell}% do preço${info.perks.sellBonus ? `, +10% por ${escapeHtml(info.perks.sellSource)}` : ''}. Munição é vendida em pacotes de 20.</p>
      <ol class="t20tk-bz-list">${mine.map(r => {
      const inCart = this.cart.sell[r.item.id] ?? 0;
      return cardHTML({
        img: r.item.img, status: r.equipped ? 'review' : 'allowed', name: r.item.name,
        meta: `${CATEGORY[r.category]?.label ?? ''} • ${r.units} ${r.pack > 1 ? `pacote(s) de ${r.pack}` : 'unidade(s)'} • preço T$ ${r.price.toLocaleString('pt-BR')}${r.equipped ? ' • equipado' : ''}`,
        side: `<span class="t20tk-pill">${escapeHtml(formatTC(r.unitTC))}</span>${this.actor.isOwner ? `<button type="button" class="t20tk-ui-button" data-action="addSell" data-id="${r.item.id}" ${inCart >= r.units ? 'disabled' : ''}><i class="fa-solid fa-hand-holding-dollar" inert></i> ${inCart ? `No balcão (${inCart})` : 'Vender'}</button>` : ''}`
      });
    }).join('')}</ol>`;
  }

  #renderCounter(info) {
    if (!this.actor || !info) return '<p class="t20tk-bz-empty">Abra pela ficha (botão Toolkit) para usar o balcão.</p>';
    const lines = cartLines(this.actor, this.cart, this.allGoods, this.shop);
    if (!lines.length) return '<p class="t20tk-bz-empty">O balcão está vazio. Escolha itens na Vitrine, em Magias ou em Vender.</p>';
    const deal = this.deal;
    const pct = deal.barganha?.pct ?? 0;
    const r = settle(lines, { barganha: pct, perks: info.perks });
    const row = l => `<li class="t20tk-bz-row t20tk-card t20tk-loja-line" data-status="${l.side === 'sell' ? 'review' : 'allowed'}">
      <span class="t20tk-bz-main">${l.img ? `<img src="${escapeHtml(l.img)}" alt="">` : ''}<span class="t20tk-card-copy">
        <span class="t20tk-bz-name">${l.side === 'sell' ? 'Vender' : 'Comprar'}: ${escapeHtml(l.name)}</span>
        <span class="t20tk-card-meta">${escapeHtml(formatTC(l.unitTC))} cada${l.pack > 1 ? ` (pacote de ${l.pack})` : ''}${l.pct ? ` • ${l.side === 'sell' ? '+' : '−'}${l.pct}% ${escapeHtml(l.why)}` : ''}</span>
      </span></span>
      <span class="t20tk-card-side"><input type="number" class="t20tk-loja-qty" min="0" ${l.max ? `max="${l.max}"` : ''} step="1" value="${l.qty}" data-loja-qty="${l.side}" data-key="${escapeHtml(l.side === 'sell' ? l.id : l.uuid)}" aria-label="Quantidade">
        <span class="t20tk-pill">${escapeHtml(formatTC(l.total))}</span>
        <button type="button" class="t20tk-ui-button" data-action="removeLine" data-side="${l.side}" data-key="${escapeHtml(l.side === 'sell' ? l.id : l.uuid)}" aria-label="Tirar do balcão"><i class="fa-solid fa-xmark" inert></i></button></span>
    </li>`;
    const net = r.net;
    const short = net > info.money;
    const barg = this.shop.barganha
      ? deal.barganha
        ? `<p class="t20tk-bz-note">Barganha: Diplomacia ${deal.barganha.total} contra Vontade ${deal.barganha.willTotal} — ${deal.barganha.pct ? `${deal.barganha.pct}% a seu favor neste negócio` : deal.barganha.offended ? 'o negociante ficou ofendido' : 'sem mudança'}.</p>`
        : `<div class="t20tk-wz-chips"><label class="t20tk-pl-field">Bônus extra na Diplomacia <input type="number" name="extra" value="${Number(deal.extra) || 0}" step="1"></label>
          <button type="button" class="t20tk-ui-button" data-action="barganha"><i class="fa-solid fa-comments-dollar" inert></i> Barganhar (Diplomacia ${sign(info.dipl.value + (Number(deal.extra) || 0))} contra Vontade ${sign(this.shop.will)})</button></div>`
      : `<p class="t20tk-bz-note">${escapeHtml(this.shop.name)} não baixa os preços.</p>`;
    const contacts = info.perks.hasContacts ? `<label class="t20tk-bz-check"><input type="checkbox" name="contacts" ${deal.contacts ? 'checked' : ''}> Contatos no Submundo ativo nesta comunidade (−20% em itens mundanos, poções e pergaminhos; não soma com barganha)</label>` : '';
    return `<section class="t20tk-fab-section t20tk-loja-counter">
      <ol class="t20tk-bz-list">${r.lines.map(row).join('')}</ol>
      ${barg}${contacts}
      <div class="t20tk-metrics">
        ${metric('Compras', formatTC(r.buy))}
        ${metric('Vendas', formatTC(r.sell))}
        ${metric(net > 0 ? 'A pagar' : 'A receber', formatTC(Math.abs(net)))}
        ${metric('Bolsa', formatCoins(info.coins))}
      </div>
      ${short ? `<p class="t20tk-bz-warn">Faltam ${escapeHtml(formatTC(net - info.money))}.</p>` : ''}
      ${lines.some(l => l.side === 'sell' && this.actor.items.get(l.id)?.system?.equipado) ? '<p class="t20tk-bz-warn">Há item equipado entre as vendas.</p>' : ''}
      <div class="t20tk-wz-chips t20tk-loja-actions">
        <button type="button" class="t20tk-ui-button" data-action="clearCart">Esvaziar</button>
        <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="checkout" ${short || (info.offended && !game.user.isGM) ? 'disabled' : ''}><i class="fa-solid fa-coins" inert></i> ${net > 0 ? `Pagar ${escapeHtml(formatTC(net))}` : `Receber ${escapeHtml(formatTC(-net))}`}</button>
      </div>
    </section>`;
  }

  #renderGM() {
    const s = this.shop;
    const opt = (v, label) => `<option value="${v}" ${s.mode === v ? 'selected' : ''}>${label}</option>`;
    const form = `<section class="t20tk-fab-section t20tk-loja-gm" data-loja-settings>
      <h3>Loja</h3>
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Nome <input type="text" name="name" value="${escapeHtml(s.name)}"></label>
        <label class="t20tk-pl-field">Mercadoria <select name="mode">${opt('catalogo', 'Catálogo completo dos compêndios')}${opt('vitrine', 'Só a vitrine escolhida')}</select></label>
        <label class="t20tk-pl-field">Preços (% do livro) <input type="number" name="price" min="0" max="1000" step="5" value="${s.price}"></label>
        <label class="t20tk-pl-field">Paga por usados (% do preço) <input type="number" name="sell" min="0" max="100" step="5" value="${s.sell}"></label>
        <label class="t20tk-pl-field">Vontade do negociante <input type="number" name="will" min="-10" max="40" step="1" value="${s.will}"></label>
      </div>
      <div class="t20tk-wz-chips">
        <label class="t20tk-bz-check"><input type="checkbox" name="barganha" ${s.barganha ? 'checked' : ''}> Aceita barganha</label>
        <label class="t20tk-bz-check"><input type="checkbox" name="potions" ${s.potions ? 'checked' : ''}> Vende poções e pergaminhos</label>
        <label class="t20tk-bz-check"><input type="checkbox" name="magic" ${s.magic ? 'checked' : ''}> Vende itens mágicos permanentes</label>
        <label class="t20tk-bz-check"><input type="checkbox" name="spells" ${s.spells ? 'checked' : ''} ${s.potions ? '' : 'disabled'}> Faz pergaminhos e poções de qualquer magia (aba Magias)</label>
        <label class="t20tk-pl-field">até o <select name="spellCircle">${[1, 2, 3, 4, 5].map(c => `<option value="${c}" ${s.spellCircle === c ? 'selected' : ''}>${c}º círculo</option>`).join('')}</select></label>
        <label class="t20tk-bz-check"><input type="checkbox" name="superior" ${s.superior ? 'checked' : ''}> Faz itens superiores e aprimora os dos personagens${s.magic ? ' (com encantos)' : ''}</label>
      </div>
      ${this.actor?.getFlag?.('t20-toolkit', 'loja')?.offended ? `<p class="t20tk-bz-warn">${escapeHtml(this.actor.name)} ofendeu um negociante. <button type="button" class="t20tk-ui-button" data-action="forgive">Desfazer a ofensa</button></p>` : ''}
    </section>`;
    const stock = s.stock.length ? `<ol class="t20tk-bz-list">${s.stock.map(e => cardHTML({
      img: e.img, name: e.name, meta: `${formatTC(buyUnitTC(e.price, s))}${e.data ? ' • item do mundo' : ''}`,
      side: `<button type="button" class="t20tk-ui-button" data-action="removeStock" data-uuid="${escapeHtml(e.uuid)}" aria-label="Tirar da vitrine"><i class="fa-solid fa-xmark" inert></i></button>`
    })).join('')}</ol>` : '<p class="t20tk-bz-empty">Vitrine vazia.</p>';
    const catalog = `${this.#filters(this.catalog, 'no catálogo')}<ol class="t20tk-bz-list" data-region="results">${this.#renderCatalogRows()}</ol>`;
    return `${form}
      <section class="t20tk-fab-section"><h3>Vitrine <span class="t20tk-count">${s.stock.length}</span></h3>
        <div class="t20tk-loja-drop" data-loja-drop><i class="fa-solid fa-arrow-down" inert></i> Arraste itens do mundo ou de compêndios para cá</div>
        ${stock}</section>
      <section class="t20tk-fab-section"><h3>Catálogo</h3></section>${catalog}`;
  }

  #renderCatalogRows() {
    const s = this.shop;
    const inStock = new Set(s.stock.map(e => e.uuid));
    const rows = this.rows(this.catalog);
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhum item encontrado.</li>';
    return `${rows.slice(0, MAX_ROWS).map(r => cardHTML({
      img: r.img, name: r.name, meta: `${CATEGORY[r.category]?.label ?? ''} • ${formatTC(buyUnitTC(r.price, s))}`, source: r.book || r.packLabel,
      side: `<button type="button" class="t20tk-ui-button ${inStock.has(r.uuid) ? 't20tk-ui-button--primary' : ''}" data-action="toggleStock" data-uuid="${escapeHtml(r.uuid)}">${inStock.has(r.uuid) ? 'Na vitrine' : 'Pôr na vitrine'}</button>`
    })).join('')}${rows.length > MAX_ROWS ? `<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : ''}`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const el = this.element;
    const input = el.querySelector('[data-loja-query]');
    let timer = null;
    input?.addEventListener('input', ev => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.ui.query = ev.target.value;
        const gmView = this.ui.view === 'mestre';
        const spellView = this.ui.view === 'magias';
        const list = el.querySelector('[data-region="results"]');
        if (list) list.innerHTML = gmView ? this.#renderCatalogRows() : spellView ? this.#renderSpellRows() : this.#renderGoods();
        const count = el.querySelector('[data-loja-count]');
        if (count) count.textContent = spellView ? `${this.spellRows().length} magias` : `${this.rows(gmView ? this.catalog : this.goods).length} itens`;
      }, 150);
    });
    for (const q of el.querySelectorAll('[data-loja-qty]')) q.addEventListener('change', ev => {
      const t = ev.target;
      const side = t.dataset.lojaQty;
      const v = Math.max(0, Math.floor(Number(t.value) || 0));
      const max = Number(t.max) || Infinity;
      if (v) this.cart[side][t.dataset.key] = Math.min(v, max); else delete this.cart[side][t.dataset.key];
      this.render();
    });
    el.querySelector('.t20tk-loja-counter')?.addEventListener('change', ev => {
      const t = ev.target;
      if (t.name === 'contacts') { this.deal.contacts = t.checked; this.render(); }
      else if (t.name === 'extra') { this.deal.extra = Number(t.value) || 0; this.render(); }
    });
    el.querySelector('[data-loja-settings]')?.addEventListener('change', async ev => {
      const t = ev.target;
      if (!t.name) return;
      const value = t.type === 'checkbox' ? t.checked : t.type === 'number' || t.name === 'spellCircle' ? Number(t.value) : t.value;
      await setShop({ [t.name]: value });
    });
    const drop = el.querySelector('[data-loja-drop]');
    drop?.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('is-over'); });
    drop?.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop?.addEventListener('drop', async ev => {
      ev.preventDefault();
      drop.classList.remove('is-over');
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.type !== 'Item' || !data.uuid) return;
      const doc = await fromUuid(data.uuid);
      if (!doc || doc.parent) return ui.notifications.warn('Arraste um item do mundo ou de um compêndio (não de uma ficha).');
      if (!(Number(doc.system?.preco) > 0)) return ui.notifications.warn(`${doc.name} não tem preço.`);
      await setShop({ stock: [...this.shop.stock.filter(e => e.uuid !== doc.uuid), toStock(doc)] });
    });
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['createItem', 'deleteItem', 'updateItem', 'updateActor'], ignore: ['system.attributes.pv', 'system.attributes.pm'] });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static #onView(event, target) { this.ui.view = target.dataset.view; this.ui.category = ''; this.ui.query = ''; this.ui.circle = 0; this.render(); }
  static #onCircle(event, target) { this.ui.circle = Number(target.dataset.value) || 0; this.render(); }

  static async #onAddForge(event, target) {
    const entry = this.goods.find(g => g.uuid === target.dataset.uuid);
    const cat = shopForgeCat(entry);
    if (!cat) return;
    const label = k => enchantLabel(cat, k);
    const pick = await this.#pickForge({
      title: `${entry.name}: superior ou encantado`, cat,
      quote: p => {
        const o = forgeOffer(entry, p, { label });
        return o ? { text: `Preço: <b>${escapeHtml(formatTC(buyUnitTC(o.price, this.shop)))}</b> <small>(item T$ ${entry.price.toLocaleString('pt-BR')} + melhorias, material e encantos)</small>` } : null;
      },
      problems: p => shopForgeProblems(this.shop, cat, p, { label })
    });
    if (!pick) return;
    if (!await addForgeToCart(this.cart, entry, pick, this.shop)) ui.notifications.warn('A loja não faz este item assim.');
    this.render();
  }

  static async #onAddUpgrade(event, target) {
    const id = target.dataset.id;
    const r = this.forgeables?.find(x => x.item.id === id);
    if (!r) return;
    const label = k => enchantLabel(r.cat, k);
    const add = p => ({ upgrades: p.upgrades.filter(k => !r.state.upgrades.includes(k)), material: r.state.material ? '' : p.material, enchants: p.enchants.filter(k => !r.state.enchants.includes(k)) });
    const pick = await this.#pickForge({
      title: `Aprimorar ${r.item.name}`, cat: r.cat, before: r.state,
      quote: p => {
        const a = add(p);
        if (!a.upgrades.length && !a.enchants.length && !a.material) return null;
        const q = forgeQuote({ basePrice: r.basePrice, cat: r.cat, before: r.state, after: p });
        return { text: `Preço novo T$ ${q.price.toLocaleString('pt-BR')} (antes T$ ${q.oldPrice.toLocaleString('pt-BR')}): você paga <b>${escapeHtml(formatTC(buyUnitTC(Math.max(0, q.price - q.oldPrice), this.shop)))}</b>` };
      },
      problems: p => shopForgeProblems(this.shop, r.cat, p, { label })
    });
    if (!pick) return;
    for (const [k, m] of Object.entries(this.cart.upgrade)) if (m.itemId === id) { delete this.cart.upgrade[k]; delete this.cart.buy[k]; }
    const done = await addUpgradeToCart(this.actor, this.cart, id, add(pick), this.shop);
    if (done.problems) ui.notifications.warn(done.problems[0]);
    this.render();
  }

  static async #onAddSpell(event, target) {
    const { uuid, kind } = target.dataset;
    const s = this.spells?.find(x => x.uuid === uuid);
    if (!s) return;
    const offer = spellOffer(catalogSpell(s), kind);
    if (!offer) return;
    let chosen = {};
    if (kind === 'pocao' && offer.augments.length) {
      chosen = await this.#pickAugments(offer);
      if (!chosen) return;
    }
    await addSpellToCart(this.cart, uuid, kind, chosen);
    this.render();
  }
  static #onCategory(event, target) { this.ui.category = target.dataset.value; this.render(); }

  static #onAddBuy(event, target) {
    const uuid = target.dataset.uuid;
    this.cart.buy[uuid] = (this.cart.buy[uuid] ?? 0) + 1;
    this.render();
  }

  static #onAddSell(event, target) {
    const id = target.dataset.id;
    const max = sellable(this.actor, this.shop).find(r => r.item.id === id)?.units ?? 0;
    this.cart.sell[id] = Math.min(max, (this.cart.sell[id] ?? 0) + 1);
    this.render();
  }

  static #onRemoveLine(event, target) { delete this.cart[target.dataset.side][target.dataset.key]; this.render(); }

  static #onClearCart() { this.cart = emptyCart(); this.deal = { barganha: null, contacts: this.deal.contacts, extra: 0 }; this.render(); }

  static async #onBarganha() {
    if (!this.actor || this.deal.barganha) return;
    const r = await rollBarganha(this.actor, { extra: this.deal.extra, shop: this.shop });
    if (r) this.deal.barganha = r;
    this.render();
  }

  static async #onCheckout(event, target) {
    if (!this.actor) return;
    target.disabled = true;
    try {
      const done = await checkout(this.actor, this.cart, { barganha: this.deal.barganha?.pct ?? 0, contactsActive: this.deal.contacts, shop: this.shop, goods: this.goods });
      if (done) {
        this.cart = emptyCart();
        this.deal = { barganha: null, contacts: this.deal.contacts, extra: 0 };
      }
    } catch (error) {
      console.error('[T20 Toolkit] Loja:', error);
      ui.notifications.error(`Não foi possível fechar o negócio: ${error.message}`);
    }
    this.render();
  }

  static async #onToggleStock(event, target) {
    const uuid = target.dataset.uuid;
    const stock = this.shop.stock;
    if (stock.some(e => e.uuid === uuid)) return setShop({ stock: stock.filter(e => e.uuid !== uuid) });
    const doc = await fromUuid(uuid);
    if (doc) await setShop({ stock: [...stock, toStock(doc)] });
  }

  static async #onRemoveStock(event, target) { await setShop({ stock: this.shop.stock.filter(e => e.uuid !== target.dataset.uuid) }); }

  static async #onForgive() { if (this.actor) await forgive(this.actor); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openLoja({ actor = null, view = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-loja-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) {
    if (view) existing.ui.view = view;
    return reopen(existing);
  }
  const app = new LojaApp({ actor, view, ...hosted() });
  await present(app);
  return app;
}
