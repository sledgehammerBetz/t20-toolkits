/**
 * Loja — janela do Toolkit.
 * Vitrine (o que a loja vende, também como item superior ou encantado), Aprimorar (melhorias e encantos nos itens da ficha), Magias (pergaminhos e poções feitos de qualquer magia, com aprimoramentos na poção), Vender (itens da ficha), Balcão (compra e venda juntas, barganha, troco) e,
 * para o mestre, a configuração da loja (preços, venda, barganha, vitrine escolhida a dedo).
 */
import { watchActor } from '../ui/live-refresh.js';
import { signed as sign } from '../core/util.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml, SPELL_SCHOOLS } from '../core/t20.js';
import { bookList, bookOptions } from '../core/books.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico, bindRoleButtons } from '../ui/frame.js';
import { selectBox, settingGroup, settingRow, switchBox, textBox, unitField } from '../ui/ajustes.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { formatTC, formatCoins } from '../core/wallet.js';
import { CATEGORIES, CATEGORY, SECTORS, buyUnitTC, settle, shopRates, lineAdjText, sellsSpells, filterShopSpells, filterShopGoods, SHOP_SORTS, catalogSpell, spellOffer, shopForgeCat, forgeOffer, shopForgeProblems, normalizePick, pickLabel } from './loja-rules.js';
import { upgradesFor, MATERIALS, materialPrice, CATEGORIES as FORGE_CATS, forgeQuote } from '../fabricacao/forja-rules.js';
import { enchantsFor, enchantLabel } from '../fabricacao/forja-actions.js';
import { getShop, setShop, shopGoods, getShopCatalog, traderInfo, sellable, cartLines, rollBarganha, rollPerkTest, checkout, forgive, toStock,
  shopSpells, addSpellToCart, extraGoods, addForgeToCart, searchItem, upgradeable, addUpgradeToCart } from './loja-actions.js';

import { schoolIcon, schoolLine } from '../ui/escolas.js';
import { plural } from '../ui/components.js';
import { toolkitDialog } from '../ui/dialog.js';
import { pickImage } from '../ui/cabecalho.js';
import { detailHTML, hasMerchant, merchantHTML } from './mercador.js';
import { offerUndo, mountUndo } from '../ui/undo-toast.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['vitrine', 'Vitrine'], ['magias', 'Magias'], ['aprimorar', 'Aprimorar'], ['vender', 'Vender'], ['balcao', 'Balcão'], ['mestre', 'Mestre']];
const emptyCart = () => ({ buy: {}, sell: {}, spell: {}, forge: {}, upgrade: {} });
const MAX_ROWS = 300;
/** Ícones do Figma por aba e por categoria. */
/* Os ícones (ico) são máscaras SVG: as regras .t20tk-ico[data-ico=…] de todos os nomes abaixo estão em styles/toolkit-buscador.css. */
const VIEW_ICO = { vitrine: 'store', magias: 'wand', aprimorar: 'star', vender: 'coins', balcao: 'users', mestre: 'crown' };
const CAT_ICO = { '': 'checkc', armas: 'swords', protecao: 'shield', aventura: 'backpack', vestuario: 'user', esoterico: 'wand', alimentacao: 'flame', alquimia: 'flask', municao: 'target', pocoes: 'flask', magicos: 'star', diversos: 'package' };


export class LojaApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-loja-app'],
    tag: 'section',
    window: { title: 'Loja', icon: 'fa-solid fa-store', resizable: true },
    position: { width: 940, height: 760 },
    actions: {
      gmPart(_event, target) { this.ui.gmPart = target.dataset.part; this.render(); },
      view: LojaApp.#onView,
      category: LojaApp.#onCategory,
      addBuy: LojaApp.#onAddBuy,
      addSell: LojaApp.#onAddSell,
      addSpell: LojaApp.#onAddSpell,
      spellKind: LojaApp.#onSpellKind,
      pickUpgradeItem: LojaApp.#onPickUpgradeItem,
      toggleUpgrade: LojaApp.#onToggleUpgrade,
      upgradeToCart: LojaApp.#onUpgradeToCart,
      pickSpell: LojaApp.#onPickSpell,
      spellForm: LojaApp.#onSpellForm,
      spellAug: LojaApp.#onSpellAug,
      addSpellPicked: LojaApp.#onAddSpellPicked,
      addForge: LojaApp.#onAddForge,
      circle: LojaApp.#onCircle,
      spellType: LojaApp.#onSpellType,
      spellSchool: LojaApp.#onSpellSchool,
      removeLine: LojaApp.#onRemoveLine,
      clearCart: LojaApp.#onClearCart,
      barganha: single(LojaApp.#onBarganha),
      perkTest: single(LojaApp.#onPerkTest),
      checkout: single(LojaApp.#onCheckout),
      toggleStock: LojaApp.#onToggleStock,
      removeStock: single(LojaApp.#onRemoveStock),
      forgive: single(LojaApp.#onForgive),
      pickGood: LojaApp.#onPickGood,
      merchantImage: LojaApp.#onMerchantImage,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: LojaApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super({ id: `t20tk-loja-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.ui = { view: view ?? 'vitrine', category: '', query: '', book: '', sort: '', circle: 0, spellType: '', spellSchool: '' };
    this.cart = emptyCart();
    this.deal = { barganha: null, contacts: false, smokestone: false, principado: false, quebraGalho: false, nato: 0, natoTotal: null, emporio: false, extra: 0, buyAdj: 0, sellAdj: 0 };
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
    this.pickedDoc = this.ui.view === 'vitrine' && this.ui.pick ? await fromUuid(this.ui.pick).catch(() => null) : null;
    if (this.ui.view === 'mestre' && game.user?.isGM) this.catalog = await getShopCatalog();
    return {};
  }

  /* ---------- dados ---------- */

  /** Itens com a busca e a categoria atuais. A contagem e a lista pedem o mesmo resultado: fica guardado até algo mudar. */
  rows(list = this.goods) {
    const key = [this.ui.category, this.ui.book, this.ui.sort, this.ui.query].join('|');
    if (this._rows?.list === list && this._rows.key === key) return this._rows.out;
    const out = filterShopGoods(list, this.ui);
    this._rows = { list, key, out };
    return out;
  }

  cartCount() { return Object.values(this.cart.buy).reduce((s, n) => s + n, 0) + Object.values(this.cart.sell).reduce((s, n) => s + n, 0); }

  /** O que o jogador marcou no balcão, no formato de `traderInfo`. */
  dealOpts() {
    const d = this.deal;
    return { contactsActive: d.contacts, smokestoneActive: d.smokestone, principadoActive: d.principado, quebraGalho: d.quebraGalho, nato: d.nato, emporioActive: d.emporio, ...this.adj() };
  }

  /** Ajuste manual de compra e venda (fatores de fora do sistema), em % do preço. */
  adj() { return { buyAdj: Number(this.deal.buyAdj) || 0, sellAdj: Number(this.deal.sellAdj) || 0 }; }

  /** Novo negócio: a barganha e o bônus extra zeram; o que vale na comunidade (Contatos, Principado...) fica. */
  resetDeal() { this.deal = { ...this.deal, barganha: null, extra: 0 }; }

  info() { return this.actor ? traderInfo(this.actor, this.dealOpts(), this.shop) : null; }

  /* ---------- render ---------- */

  async _renderHTML() {
    const gm = !!game.user?.isGM;
    const info = this.info();
    const views = VIEWS.filter(([id]) => (id !== 'mestre' || gm) && (id !== 'magias' || sellsSpells(this.shop)) && (id !== 'aprimorar' || this.shop.superior));
    if (!views.some(([id]) => id === this.ui.view)) this.ui.view = 'vitrine';
    const count = this.cartCount();
    const searchable = ['vitrine', 'magias'].includes(this.ui.view) || (this.ui.view === 'mestre' && this.ui.gmPart === 'vitrine');
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${views.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}" aria-selected="${this.ui.view === id}">${ico(VIEW_ICO[id])}${label}${id === 'balcao' && count ? ` <span class="t20tk-count">${count}</span>` : ''}</button>`).join('')}</div>
      ${searchable ? `<label class="t20tk-gr-search t20tk-loja-search">${ico('search')}<input type="search" data-loja-query value="${escapeHtml(this.ui.query)}" placeholder="${this.ui.view === 'magias' ? 'Buscar magia…' : 'Buscar item…'}" aria-label="Buscar"></label>` : ''}<span class="t20tk-gr-tabsfill"></span></div>`;
    const body = this.ui.view === 'mestre' ? this.#renderGM()
      : this.ui.view === 'balcao' ? this.#renderCounter(info)
        : this.ui.view === 'vender' ? this.#renderSell(info)
          : this.ui.view === 'magias' ? this.#renderSpells(info)
            : this.ui.view === 'aprimorar' ? this.#renderUpgrade(info)
          : this.#renderShop(info);
    // Herói: estado da loja e quantos itens; números: o dinheiro para gastar, o balcão e a barganha.
    const lines = info ? cartLines(this.actor, this.cart, this.allGoods, this.shop) : [];
    const pct = this.deal.barganha?.pct ?? 0;
    const sum = lines.length ? settle(lines, { barganha: pct, perks: info.perks, ...this.adj() }) : null;
    const chips = [
      { ico: 'crown', text: this.shop.mode === 'vitrine' ? 'Aberta pelo mestre' : 'Catálogo completo' },
      { ico: 'package', text: plural(this.goods.length, 'item', 'itens') }
    ];
    const stats = [
      ...(info ? [{ ico: 'coins', label: 'Dinheiro', value: formatTC(info.money), tone: 'gold' }] : []),
      { ico: 'store', label: 'Balcão', value: sum ? formatTC(Math.abs(sum.net)) : '—' },
      { ico: 'dice', label: 'Barganha', value: pct ? `−${pct}%` : this.shop.barganha ? '—' : 'não' }
    ];
    // Abas com desenho próprio devolvem { main, side, hero, right }; as outras ficam com o Balcão no painel (Figma).
    const view = typeof body === 'object' ? body : { main: body };
    const side = view.side ?? (this.ui.view === 'mestre' ? '' : this.#renderSideCounter(info, lines, sum));
    const tabsRow = view.right ? tabs.replace('<span class="t20tk-gr-tabsfill"></span></div>', `<span class="t20tk-gr-tabsfill"></span>${view.right}</div>`) : tabs;
    const main = `${view.hero ? '' : this.#renderStatus(info)}${view.main}`;
    const content = side
      ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${tabsRow}${main}</div><aside class="t20tk-gr-side">${side}</aside></div>`
      : `${tabsRow}${main}`;
    return toolFrame({
      tool: 'loja', extra: 't20tk-eng t20tk-loja', actor: this.actor, who: '',
      eyebrow: 'Comércio', title: view.hero?.title ?? this.shop.name,
      subtitle: view.hero?.subtitle ?? (this.shop.mode === 'vitrine' ? 'Vitrine escolhida pelo mestre. Compra e venda no mesmo balcão, barganha com Diplomacia e troco automático.' : 'Compre e venda com o dinheiro da ficha, com troco. Barganha com Diplomacia contra a Vontade do negociante.'),
      chips: view.hero ? [] : chips, stats: view.hero?.stats ?? stats
    }, content);
  }

  /** Etiqueta "Bolsa T$ …" à direita das abas (Figma). */
  #purseChip(info) { return info ? `<span class="t20tk-gr-chip">${ico('coins')}Bolsa ${escapeHtml(formatTC(info.money))}</span>` : ''; }

  /** Painel Balcão (Figma): o que está no balcão, barganha, total, carteira depois e Fechar compra. */
  #renderSideCounter(info, lines, sum) {
    const head = `<h4 class="t20tk-gr-sidehead">${ico('store')}Balcão</h4>`;
    if (!info) return `${head}<p class="t20tk-bz-note">Abra pela ficha para comprar e vender.</p>`;
    if (!lines.length) return `${head}<p class="t20tk-bz-note">O balcão está vazio. Adicione itens da vitrine ou da aba Vender.</p>`;
    const row = l => `<li class="t20tk-loja-sline${l.side === 'sell' ? ' is-sell' : ''}">
      <span class="t20tk-gr-item-ico">${l.img ? `<img src="${escapeHtml(l.img)}" alt="">` : ico(l.side === 'sell' ? 'refresh' : 'package')}</span>
      <span class="t20tk-gr-item-text"><b>${l.side === 'sell' ? 'Vender: ' : ''}${escapeHtml(l.name)}</b><small>×${l.qty}${l.pct ? ` · ${escapeHtml(lineAdjText(l))}` : ''}</small></span>
      <span class="t20tk-gr-price${l.side === 'sell' ? ' is-gain' : ''}">${l.side === 'sell' ? '+ ' : ico('coins')}${escapeHtml(formatTC(l.total))}</span></li>`;
    const net = sum.net;
    const after = info.money - net;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const barg = this.deal.barganha;
    const short = net > info.money;
    return `${head}<ol class="t20tk-loja-slines">${sum.lines.map(row).join('')}</ol>
      <ul class="t20tk-gr-kv">
        ${barg?.pct ? kv('dice', `Barganha (Diplomacia ${barg.total})`, `−${barg.pct}%`, 'ok') : ''}
        ${kv('coins', net >= 0 ? 'Total' : 'A receber', escapeHtml(formatTC(Math.abs(net))), 'gold')}
        ${kv('backpack', 'Carteira depois', escapeHtml(formatTC(Math.max(0, after))), short ? 'error' : '')}
      </ul>
      ${short ? `<p class="t20tk-bz-warn">Faltam ${escapeHtml(formatTC(net - info.money))}.</p>` : ''}
      ${this.shop.barganha && !barg ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="barganha">${ico('dice')}Testar barganha</button>` : ''}
      <span class="t20tk-gr-tabsfill"></span>
      <button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="checkout" ${short || (info.offended && !game.user.isGM) ? 'disabled' : ''}>${ico('check')}${net > 0 ? 'Fechar compra' : 'Receber'}</button>`;
  }

  /** Poderes de compra e venda da ficha que dependem da comunidade: caixas para marcar e testes de Diplomacia. */
  #renderPerks(info) {
    const p = info.perks, d = this.deal;
    const check = (name, on, text) => `<label class="t20tk-bz-check t20tk-loja-line-note"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}> ${text}</label>`;
    const test = (kind, label = 'testar Diplomacia (CD 20)') => `<button type="button" class="t20tk-bz-link" data-action="perkTest" data-kind="${kind}">${ico('dice')}${label}</button>`;
    const out = [];
    if (p.hasContacts) out.push(check('contacts', d.contacts, 'Contatos no Submundo ativo nesta comunidade (−20% em itens mundanos, poções e pergaminhos; não soma com barganha)'));
    if (p.hasSmokestone) out.push(check('smokestone', d.smokestone, 'Fornecedor de Smokestone ativo nesta comunidade (−20% em armas de fogo e munição; não soma com barganha)'));
    if (p.hasPrincipado) out.push(`${check('principado', d.principado, 'Membro do Principado: passou na Diplomacia nesta cidade (−10% em tudo; soma com barganha)')} ${d.principado ? '' : test('principado')}`);
    if (p.hasQuebraGalho) out.push(check('quebraGalho', d.quebraGalho, 'Quebra-galho: comprar usados em cidade ou metrópole (metade do preço em itens mundanos não superiores; não podem ser revendidos)'));
    if (p.hasNato) out.push(`<p class="t20tk-loja-line-note">${ico('star')}Negociante Nato: ${d.natoTotal === null ? `vende por 60% ou mais nesta comunidade se passar. ${test('nato')}` : d.nato ? `Diplomacia ${d.natoTotal}, vende por ${d.nato}% do preço (não soma com barganha).` : `Diplomacia ${d.natoTotal}, sem efeito nesta comunidade.`} ${d.natoTotal === null ? '' : test('nato', 'testar em outra comunidade')}</p>`);
    if (p.hasAutoridade) out.push(`<p class="t20tk-loja-line-note">${ico('star')}Autoridade Eclesiástica: ${p.autoridade ? `templo de ${escapeHtml(this.shop.temple)}, metade do preço em alquímicos e poções${p.autoridadeScrolls ? ' e pergaminhos' : ''}.` : 'vale só em loja de templo da sua divindade (o mestre marca na aba Mestre).'}</p>`);
    const st = info.structures ?? { sources: [] };
    if (st.bazar) out.push(`<p class="t20tk-loja-line-note">${ico('store')}Bazar: itens mundanos (não superiores, não mágicos) com o preço 10% a seu favor, comprando ou vendendo; não soma com barganha.</p>`);
    if (st.forjaria) out.push(`<p class="t20tk-loja-line-note">${ico('hammer')}Forjaria: 20% de desconto em itens superiores; não soma com barganha.</p>`);
    if (p.hasEmporio) out.push(check('emporio', d.emporio, 'Empório: usar nesta compra (uma vez por aventura; 10% a seu favor no item superior mais caro do balcão)'));
    if (st.sources.length) out.push(`<p class="t20tk-loja-line-note">${ico('castle')}De negócios e domínios: ${escapeHtml(st.sources.join(', '))}.</p>`);
    return out.join('');
  }

  /**
   * Barra de porcentagens: quanto do preço do livro o personagem paga e recebe agora, de onde vem cada parte e o ajuste
   * manual (fatores de fora do sistema), que soma por cima de tudo.
   */
  #renderRates(info, { buy = true, sell = true } = {}) {
    const a = this.adj();
    const r = shopRates(this.shop, { barganha: this.deal.barganha?.pct ?? 0, perks: info.perks, ...a });
    const fmt = v => String(v).replace('.', ',');
    const row = (name, label, value, final, parts, hint) => `<div class="t20tk-loja-rate">
      <div class="t20tk-loja-rate-head"><span>${label}</span><b>${fmt(final)}% do livro</b></div>
      <div class="t20tk-loja-rate-bar" role="img" aria-label="${label}: ${fmt(final)}% do preço do livro"><span style="width:${Math.min(100, final)}%"></span></div>
      <small>${escapeHtml(parts.join(' · '))}</small>
      <label class="t20tk-loja-rate-adj" title="${hint}">Ajuste <input type="range" name="${name}" min="-50" max="50" step="5" value="${Math.max(-50, Math.min(50, value))}" data-loja-sync="${name}"><input type="number" name="${name}" min="-100" max="100" step="1" value="${value}" aria-label="Ajuste de ${label.toLowerCase()} (%)">%</label></div>`;
    return `<div class="t20tk-loja-counter t20tk-gr-sidebox t20tk-loja-rates"><h4 class="t20tk-gr-sidehead">${ico('sliders')}Porcentagens</h4>
      ${buy ? row('buyAdj', 'Compra', a.buyAdj, r.buy, r.buyParts, 'Negativo baixa o preço de compra; positivo encarece.') : ''}
      ${sell ? row('sellAdj', 'Venda', a.sellAdj, r.sell, r.sellParts, 'Positivo aumenta o que a loja paga; negativo diminui.') : ''}
      <p class="t20tk-loja-line-note">Descontos de categoria (Contatos, Smokestone, Quebra-galho, Autoridade, Bazar, Forjaria, Empório) aparecem em cada item.</p></div>`;
  }

  #renderStatus(info) {
    const s = this.shop;
    const shopLine = `preços ${s.price}% · compra usados por ${s.sell}%${s.barganha ? '' : ' · não barganha'}`;
    if (!info) return `<p class="t20tk-loja-line-note">${ico('store')}P${escapeHtml(shopLine.slice(1))}. Abra pela ficha para comprar e vender.</p>`;
    const perks = [info.perks.sellBonus ? `${info.perks.sellSource}: vende 10% mais caro (não soma com barganha).` : '', info.perks.hasContacts ? 'Contatos no Submundo: 20% de desconto em itens mundanos, poções e pergaminhos quando ativo na comunidade.' : '', info.perks.hasSmokestone ? 'Fornecedor de Smokestone: 20% em armas de fogo e munição quando ativo.' : '', info.perks.hasPrincipado ? 'Membro do Principado: 10% em tudo, soma com barganha.' : '', info.perks.hasQuebraGalho ? 'Quebra-galho: usados pela metade do preço.' : '', info.perks.hasNato ? 'Negociante Nato: vende por 60% ou mais.' : '', info.perks.hasAutoridade ? 'Autoridade Eclesiástica: metade do preço no templo da sua divindade.' : ''].filter(Boolean).join(' ');
    const offended = info.offended ? `<p class="t20tk-bz-warn t20tk-loja-warn">${escapeHtml(s.name)} está ofendido com ${escapeHtml(this.actor.name)} e não negocia até ${escapeHtml(this.#date(info.offended))}.</p>` : '';
    // Linha curta: Diplomacia e o jeito da loja; o dinheiro e o catálogo já estão no cabeçalho, o resto no título.
    return `${offended}<p class="t20tk-loja-line-note" title="${escapeHtml(perks)}">${ico('dice')}Diplomacia ${escapeHtml(sign(info.dipl.value))} · ${escapeHtml(shopLine)}</p>`;
  }

  #date(seconds) {
    const days = Math.ceil((seconds - (game.time?.worldTime ?? 0)) / 86400);
    return days <= 1 ? 'amanhã' : `daqui a ${days} dias`;
  }

  #filters(list, what) {
    const counts = Object.fromEntries(CATEGORIES.map(c => [c.id, (list ?? []).filter(r => r.category === c.id).length]));
    const chip = (value, label, n = null) => `<button type="button" class="t20tk-gr-filter" data-action="category" data-value="${value}" aria-pressed="${this.ui.category === value}">${ico(CAT_ICO[value] ?? 'package')}${escapeHtml(label)}${n !== null ? ` <span class="t20tk-loja-n">${n}</span>` : ''}</button>`;
    return `<div class="t20tk-loja-filters" role="group" aria-label="Categoria de ${escapeHtml(what)}">${chip('', 'Todos')}${CATEGORIES.filter(c => counts[c.id]).map(c => chip(c.id, c.label, counts[c.id])).join('')}<span class="t20tk-gr-tabsfill"></span></div>
      <div class="t20tk-loja-filters">${bookList(list).length > 1 || this.ui.book ? `<label class="t20tk-loja-pick">Livro <select name="shopBook" data-loja-pick="book">${bookOptions(list, this.ui.book)}</select></label>` : ''}
      <label class="t20tk-loja-pick">Ordenar <select name="shopSort" data-loja-pick="sort">${SHOP_SORTS.map(([v, l]) => `<option value="${v}" ${this.ui.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <span class="t20tk-gr-tabsfill"></span><span class="t20tk-loja-count" data-loja-count>${this.rows(list).length} itens</span></div>`;
  }

  #renderShop(info) {
    if (!this.goods.length) return `<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">${this.shop.mode === 'vitrine' ? 'A vitrine está vazia. O mestre escolhe os itens na aba Mestre.' : 'Nenhum item com preço nos compêndios.'}</p></div>`;
    return `<p class="t20tk-loja-label">${this.shop.mode === 'vitrine' ? 'Vitrine' : 'Catálogo'}</p>${this.#filters(this.goods, 'item')}<div class="t20tk-loja-floor${hasMerchant(this.shop) ? ' has-merchant' : ''}">${merchantHTML(this.shop, { barganha: this.deal.barganha })}<div class="t20tk-loja-shelf">${this.#renderPicked(info)}<ol class="t20tk-loja-grid-cards" data-region="results">${this.#renderGoods(info)}</ol></div></div>`;
  }

  /** Item escolhido na vitrine: comparado com o que está em uso, com o botão do balcão. */
  #renderPicked(info) {
    const r = this.goods.find(g => g.uuid === this.ui.pick);
    if (!r) return '';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM), inCart = !!this.cart.buy[r.uuid], unit = buyUnitTC(r.price, this.shop);
    const act = !canBuy ? '' : inCart ? `<button type="button" class="t20tk-ui-button" data-action="removeLine" data-side="buy" data-key="${escapeHtml(r.uuid)}" data-name="${escapeHtml(r.name)}">${ico('x')}Tirar do balcão</button>`
      : `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="addBuy" data-uuid="${escapeHtml(r.uuid)}" ${info && info.money < unit ? 'disabled' : ''}>${ico('plus')}${info && info.money < unit ? 'Sem dinheiro' : 'Pôr no balcão'}</button>`;
    return detailHTML(r, this.pickedDoc, this.actor, { price: unit, act, icon: CAT_ICO[r.category] ?? 'package' });
  }

  /** Cartas da vitrine (Figma): ícone em quadro, nome, detalhe, preço e Adicionar (ou No balcão / Sem dinheiro). */
  #renderGoods(info = this.info()) {
    const rows = this.rows();
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhum item encontrado.</li>';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM);
    const html = rows.slice(0, MAX_ROWS).map(r => {
      const unit = buyUnitTC(r.price, this.shop);
      const inCart = this.cart.buy[r.uuid] ?? 0;
      const afford = !info || info.money >= unit;
      const art = r.img && !/item-bag|mystery/.test(r.img);
      const meta = [CATEGORY[r.category]?.label, r.qty > 1 ? `pacote com ${r.qty}` : '', r.book || r.packLabel].filter(Boolean).join(' · ');
      const act = !canBuy ? '' : inCart
        ? `<button type="button" class="t20tk-loja-add is-in" data-action="addBuy" data-uuid="${escapeHtml(r.uuid)}" title="Pôr mais um no balcão">${ico('checkc')}No balcão${inCart > 1 ? ` (${inCart})` : ''}</button>`
        : afford ? `<button type="button" class="t20tk-loja-add" data-action="addBuy" data-uuid="${escapeHtml(r.uuid)}">${ico('plus')}Adicionar</button>`
          : `<span class="t20tk-loja-add is-off">${ico('lock')}Sem dinheiro</span>`;
      const forge = canBuy && this.shop.superior && shopForgeCat(r) ? `<button type="button" class="t20tk-loja-forge" data-action="addForge" data-uuid="${escapeHtml(r.uuid)}" data-tooltip="Superior: com melhorias${this.shop.magic ? ', material especial ou encantos' : ' ou material especial'}" aria-label="Superior">${ico('star')}</button>` : '';
      return `<li class="t20tk-loja-card${r.uuid === this.ui.pick ? ' is-picked' : ''}${inCart ? ' is-in' : ''}${afford ? '' : ' is-off'}" data-status="${afford ? 'allowed' : 'blocked'}">
        <span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${art ? `<img src="${escapeHtml(r.img)}" alt="">` : ico(CAT_ICO[r.category] ?? 'package')}</span>
        <span class="t20tk-gr-item-text"><b><button type="button" class="t20tk-loja-name" data-action="pickGood" data-uuid="${escapeHtml(r.uuid)}" title="Ver e comparar ${escapeHtml(r.name)}">${escapeHtml(r.name)}</button></b><small title="${escapeHtml(meta)}">${escapeHtml(meta)}</small></span>${forge}</span>
        <span class="t20tk-loja-card-foot"><span class="t20tk-loja-price">${ico('coins')}${escapeHtml(formatTC(unit))}</span>${act}</span></li>`;
    }).join('');
    return rows.length > MAX_ROWS ? `${html}<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : html;
  }

  /* ---------- magias ---------- */

  spellRows() {
    return filterShopSpells(this.spells, { query: this.ui.query, circle: this.ui.circle, type: this.ui.spellType, school: this.ui.spellSchool });
  }

  /** Magias (Figma): filtros de forma, círculo, tipo e escola, linhas com o preço e um painel com a magia escolhida e os aprimoramentos. */
  #renderSpells(info) {
    const list = this.spells ?? [];
    const hero = { title: 'Pergaminhos e poções de magia', subtitle: 'Magias à venda como pergaminho ou poção, com o preço pelo círculo e pelos aprimoramentos.', stats: [{ ico: 'book2', label: 'À venda', value: list.length }, ...(info ? [{ ico: 'coins', label: 'Bolsa', value: formatTC(info.money), tone: 'gold' }] : [])] };
    if (!list.length) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhuma magia nos compêndios até o círculo desta loja.</p></div>', side: '' };
    const circles = [...new Set(list.map(s => s.circle ?? 1))].sort();
    const schools = Object.keys(SPELL_SCHOOLS).filter(k => list.some(s => s.school === k));
    const kind = this.ui.spellKind ?? '';
    const chip = (action, key, v, label, icon, on) => `<button type="button" class="t20tk-gr-filter" data-action="${action}" data-${key}="${v}" aria-pressed="${on}">${icon ? ico(icon) : ''}${escapeHtml(label)}</button>`;
    const filters = `<div class="t20tk-loja-filters">${chip('spellKind', 'kind', '', 'Todas', 'checkc', !kind)}${chip('spellKind', 'kind', 'pergaminho', 'Pergaminho', 'scroll', kind === 'pergaminho')}${chip('spellKind', 'kind', 'pocao', 'Poção', 'flask', kind === 'pocao')}
      ${circles.map(c => chip('circle', 'value', c, `${c}º círculo`, 'star', this.ui.circle === c)).join('')}<span class="t20tk-gr-tabsfill"></span><span class="t20tk-loja-count" data-loja-count>${this.#spellCount()} magias</span></div>
      <div class="t20tk-loja-filters" role="group" aria-label="Tipo e escola">${chip('spellType', 'value', 'arc', 'Arcanas', 'wand', this.ui.spellType === 'arc')}${chip('spellType', 'value', 'div', 'Divinas', 'sun', this.ui.spellType === 'div')}
      ${schools.map(k => chip('spellSchool', 'value', k, SPELL_SCHOOLS[k], schoolIcon(k), this.ui.spellSchool === k)).join('')}</div>`;
    const main = `${filters}<ol class="t20tk-gr-items" data-region="results">${this.#renderSpellRows(info)}</ol>
      <p class="t20tk-loja-line-note">${ico('alert')}Preço do livro: T$ 30 × PM². Na poção os aprimoramentos somam no PM; poção só de magia com alvo ou área.</p>`;
    return { hero, main, side: this.#renderSpellSide(info), right: this.#purseChip(info) };
  }

  /** Magias que aparecem na lista (busca, círculo e forma). */
  #spellCount() { return this.spellRows().filter(s => this.#spellOffers(s).length).length; }

  /** A forma mostrada na linha: a do filtro, ou a primeira que a magia permite. */
  #spellOffers(s) {
    const spell = catalogSpell(s);
    const offers = ['pergaminho', 'pocao'].map(k => spellOffer(spell, k)).filter(Boolean);
    const kind = this.ui.spellKind ?? '';
    return kind ? offers.filter(o => o.spell.kind === kind) : offers;
  }

  #renderSpellRows(info = this.info()) {
    const rows = this.spellRows().filter(s => this.#spellOffers(s).length);
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhuma magia com essa busca e esses filtros.</li>';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM);
    const html = rows.slice(0, MAX_ROWS).map(s => {
      const o = this.#spellOffers(s)[0];
      const unit = buyUnitTC(o.price, this.shop);
      const afford = !info || info.money >= unit;
      const picked = this.ui.spellPick?.uuid === s.uuid;
      const label = o.spell.kind === 'pocao' ? o.kindLabel : 'Pergaminho';
      const btn = canBuy ? `<button type="button" class="t20tk-ui-button" data-action="addSpell" data-uuid="${escapeHtml(s.uuid)}" data-kind="${o.spell.kind}" ${afford ? '' : 'disabled'} title="${o.spell.kind === 'pocao' && o.augments.length ? 'Escolha os aprimoramentos ao pôr no balcão' : ''}">${ico('plus')}Pôr no balcão</button>` : '';
      return `<li class="t20tk-gr-item t20tk-loja-spell${picked ? ' is-lead' : ''}" tabindex="0" role="button" aria-pressed="${picked}" data-action="pickSpell" data-uuid="${escapeHtml(s.uuid)}" data-kind="${o.spell.kind}">
        <span class="t20tk-gr-item-ico">${s.img && !/mystery/.test(s.img) ? `<img src="${escapeHtml(s.img)}" alt="">` : ico('wand')}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(s.name)} <span class="t20tk-gr-qty t20tk-loja-circle">${ico('star')}${s.circle ?? 1}º</span></b><small>${ico(o.spell.kind === 'pocao' ? 'flask' : 'scroll')}${escapeHtml(label)}${s.school || s.type ? ` · ${escapeHtml(schoolLine(s.school, s.type))}` : ''}${s.book || s.packLabel ? ` · ${escapeHtml(s.book || s.packLabel)}` : ''}</small></span>
        <span class="t20tk-gr-price">${ico('coins')}${escapeHtml(formatTC(unit))}${o.spell.kind === 'pocao' && o.augments.length ? '+' : ''}</span><span class="t20tk-gr-item-act">${btn}</span></li>`;
    }).join('');
    return rows.length > MAX_ROWS ? `${html}<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : html;
  }

  /** Painel da magia escolhida (Figma): forma, círculo, preço base, aprimoramentos da poção e Pôr no balcão. */
  #renderSpellSide(info) {
    const pick = this.ui.spellPick;
    const s = pick && this.spells?.find(x => x.uuid === pick.uuid);
    if (!s) return `<h4 class="t20tk-gr-sidehead">${ico('wand')}Magia</h4><p class="t20tk-bz-note">Clique numa magia para ver a forma, o preço e os aprimoramentos.</p>`;
    const spell = catalogSpell(s);
    const forms = ['pergaminho', 'pocao'].map(k => spellOffer(spell, k)).filter(Boolean);
    const base = forms.find(o => o.spell.kind === pick.kind) ?? forms[0];
    const chosen = base.spell.kind === 'pocao' ? (pick.chosen ?? {}) : {};
    const offer = spellOffer(spell, base.spell.kind, chosen) ?? base;
    const unit = buyUnitTC(offer.price, this.shop);
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const augs = base.spell.kind === 'pocao' && base.augments.length ? `<h4 class="t20tk-gr-sidehead">${ico('up')}Aprimoramentos</h4>
      <ul class="t20tk-loja-augs">${base.augments.map(a => {
        const n = Number(chosen[a.id]) || 0;
        return `<li class="${n ? 'is-on' : ''}"><button type="button" data-action="spellAug" data-id="${escapeHtml(a.id)}" data-delta="1" aria-label="Somar ${escapeHtml(a.name)}">${ico('plus')}</button>
          <span title="${escapeHtml(a.name)}"><b>${escapeHtml(a.name)}${n > 1 ? ` × ${n}` : ''}</b><small>+${a.cost} PM${a.repeat ? ' cada' : ''}</small></span>${n ? `<button type="button" data-action="spellAug" data-id="${escapeHtml(a.id)}" data-delta="-1" aria-label="Tirar ${escapeHtml(a.name)}">${ico('minus')}</button>` : ''}</li>`;
      }).join('')}</ul>` : '';
    const canBuy = !!this.actor?.isOwner && !(info?.offended && !game.user.isGM);
    return `<h4 class="t20tk-gr-sidehead">${ico('heart')}${escapeHtml(s.name)}</h4>
      <div class="t20tk-gr-radios">${forms.map(o => `<button type="button" class="t20tk-gr-filter" data-action="spellForm" data-kind="${o.spell.kind}" aria-pressed="${o.spell.kind === base.spell.kind}">${ico(o.spell.kind === 'pocao' ? 'flask' : 'scroll')}${o.spell.kind === 'pocao' ? escapeHtml(o.kindLabel) : 'Pergaminho'}</button>`).join('')}</div>
      <ul class="t20tk-gr-kv">${kv('star', 'Círculo', `${s.circle ?? 1}º`)}${kv('mana', 'PM', String(offer.pm))}${kv('coins', 'Preço', escapeHtml(formatTC(unit)), 'gold')}</ul>
      ${augs}<span class="t20tk-gr-tabsfill"></span>
      ${canBuy ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="addSpellPicked" ${!info || info.money >= unit ? '' : 'disabled'}>${ico('plus')}Pôr no balcão (${escapeHtml(formatTC(unit))})</button>` : ''}`;
  }

  /* ---------- itens superiores ---------- */

  /** Aviso no lugar dos encantos quando o tipo de item os aceita, mas a loja não vende itens mágicos. */
  #noEnchants(cat, cls = 't20tk-loja-line-note') {
    if (this.shop.magic || !FORGE_CATS[cat]?.enchant) return '';
    return `<p class="${cls}" data-no-enchants>${ico('wand')}Sem encantos: esta loja não vende itens mágicos. ${game.user?.isGM ? 'Para oferecer, ligue "Itens mágicos" na aba Mestre.' : 'O mestre pode ligar isso nos ajustes da loja.'}</p>`;
  }

  /** Aprimorar (Figma): itens da bolsa em cartas, melhorias e encantos do item escolhido em linhas e o painel com o preço. */
  #renderUpgrade(info) {
    const hero = { title: 'Melhorias e encantos', subtitle: 'Leve um item da bolsa e pague para receber melhorias ou encantos.' };
    if (!this.actor || !info) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha para aprimorar seus itens.</p></div>', side: '' };
    const list = this.forgeables ?? [];
    if (!list.length) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhuma arma, munição, armadura, escudo, esotérico, ferramenta ou vestuário na ficha.</p></div>', side: '', right: this.#purseChip(info) };
    const canBuy = this.actor.isOwner && !(info.offended && !game.user.isGM);
    if (!list.some(r => r.item.id === this.ui.upItem)) this.ui.upItem = list[0].item.id;
    const r = list.find(x => x.item.id === this.ui.upItem);
    const cat = r.cat;
    const ups = upgradesFor(cat);
    const enchants = this.shop.magic && FORGE_CATS[cat]?.enchant ? enchantsFor(cat) : [];
    hero.stats = [{ ico: 'hammer', label: 'Melhorias', value: ups.length }, { ico: 'wand', label: 'Encantos', value: enchants.length }];
    const pick = normalizePick(this.ui.upPick?.itemId === r.item.id ? this.ui.upPick : r.state);
    const label = k => enchantLabel(cat, k);
    const quote = p => forgeQuote({ basePrice: r.basePrice, cat, before: r.state, after: p });
    const cur = quote(pick);
    const delta = key => {
      const next = normalizePick({ ...pick, [key.kind]: [...pick[key.kind], key.key] });
      return Math.max(0, quote(next).price - cur.price);
    };
    const inCart = id => Object.values(this.cart.upgrade).some(m => m.itemId === id);
    const cards = list.map(x => {
      const now = pickLabel(x.cat, x.state, { label: k => enchantLabel(x.cat, k) });
      const on = x.item.id === r.item.id;
      return `<li class="t20tk-loja-card${on ? ' is-in' : ''}" data-action="pickUpgradeItem" data-id="${x.item.id}" tabindex="0" role="button" aria-pressed="${on}">
        <span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${x.item.img && !/item-bag|mystery/.test(x.item.img) ? `<img src="${escapeHtml(x.item.img)}" alt="">` : ico('swords')}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(x.item.name)}</b><small>${escapeHtml(FORGE_CATS[x.cat]?.label ?? 'Item da bolsa')}${inCart(x.item.id) ? ' · no balcão' : ''}</small></span></span>
        <span class="t20tk-loja-card-foot"><span class="t20tk-gr-qty t20tk-loja-circle" title="${escapeHtml(now || 'sem melhorias')}">${ico('hammer')}${escapeHtml(now ? now.split(',')[0] : '—')}</span><span class="t20tk-loja-price">${ico('coins')}T$ ${x.basePrice.toLocaleString('pt-BR')}</span></span></li>`;
    }).join('');
    const row = (kind, o, badge = '') => {
      const has = r.state[kind].includes(o.key), on = pick[kind].includes(o.key);
      const price = has || on ? '' : `<span class="t20tk-gr-price">${ico('coins')}${escapeHtml(formatTC(buyUnitTC(delta({ kind, key: o.key }), this.shop)))}</span>`;
      const btn = !canBuy || has ? `<span class="t20tk-loja-line-note">${has ? 'já tem' : ''}</span>`
        : `<button type="button" class="t20tk-ui-button" data-action="toggleUpgrade" data-kind="${kind}" data-key="${escapeHtml(o.key)}">${ico(on ? 'check' : 'plus')}${on ? 'Escolhida' : 'Adicionar'}</button>`;
      return `<li class="t20tk-gr-item${on ? ' is-lead' : ''}"><span class="t20tk-gr-item-ico">${ico(kind === 'enchants' ? 'flame' : 'hammer')}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(o.label)}${badge}</b>${o.note ? `<small title="${escapeHtml(o.note)}">${escapeHtml(o.note)}</small>` : ''}</span>${price}<span class="t20tk-gr-item-act">${btn}</span></li>`;
    };
    const mats = Object.entries(MATERIALS).filter(([k]) => materialPrice(k, cat) !== null);
    const matRow = mats.length && pick.upgrades.includes('specialmaterial') && !r.state.material ? `<li class="t20tk-gr-item"><span class="t20tk-gr-item-ico">${ico('package')}</span><span class="t20tk-gr-item-text"><b>Material especial</b><small>Escolha o material da melhoria</small></span>
      <select class="t20tk-loja-mat" name="upMaterial"><option value="">—</option>${mats.map(([k, m]) => `<option value="${k}" ${pick.material === k ? 'selected' : ''}>${escapeHtml(m.label)} (+T$ ${materialPrice(k, cat).toLocaleString('pt-BR')})</option>`).join('')}</select></li>` : '';
    const main = `<ol class="t20tk-loja-grid-cards">${cards}</ol>
      <h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('hammer')}Melhorias para: ${escapeHtml(r.item.name)}</h4>
      <ol class="t20tk-gr-items">${ups.map(u => row('upgrades', u)).join('')}${matRow}${enchants.map(e => row('enchants', e, ` <span class="t20tk-gr-qty t20tk-loja-circle">${ico('wand')}Encanto</span>`)).join('')}</ol>
      ${this.#noEnchants(cat)}
      <p class="t20tk-loja-line-note">${ico('alert')}Você paga a diferença entre o preço novo e o antigo (JdA p. 164–167 e 334). Melhorias que o item já tem ficam.</p>`;
    const fresh = { upgrades: pick.upgrades.filter(k => !r.state.upgrades.includes(k)), enchants: pick.enchants.filter(k => !r.state.enchants.includes(k)), material: r.state.material ? '' : pick.material };
    const any = fresh.upgrades.length || fresh.enchants.length || fresh.material;
    const pay = buyUnitTC(Math.max(0, cur.price - cur.oldPrice), this.shop);
    const bad = any ? shopForgeProblems(this.shop, cat, pick, { label }) : [];
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('swords')}${escapeHtml(r.item.name)}</h4>
      <ul class="t20tk-gr-kv">${kv('hammer', 'Melhorias', `${r.state.upgrades.length + r.state.enchants.length} → ${pick.upgrades.length + pick.enchants.length}`)}${kv('coins', 'Preço atual', `T$ ${cur.oldPrice.toLocaleString('pt-BR')}`, 'gold')}${kv('coins', 'Depois', `T$ ${cur.price.toLocaleString('pt-BR')}`, 'gold')}</ul>
      ${bad.length ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}${bad.map(escapeHtml).join(' ')}</p>` : ''}
      <span class="t20tk-gr-tabsfill"></span>
      ${canBuy ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="upgradeToCart" ${any && !bad.length ? '' : 'disabled'}>${ico('coins')}${any ? `Pôr no balcão (${escapeHtml(formatTC(pay))})` : 'Escolha uma melhoria'}</button>` : ''}`;
    return { hero, main, side, right: this.#purseChip(info) };
  }

  /**
   * Janela de melhorias, material e encantos. `before`: o que o item já tem (fica marcado e travado).
   * `quote(pick)` → { text } para a prévia (null se nada novo); `problems(pick)` → lista. Devolve as escolhas finais ou null.
   */
  async #pickForge({ title, cat, before = { upgrades: [], material: '', enchants: [] }, quote, problems }) {
    const Dialog = toolkitDialog();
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
        ${enchants.length ? `<div class="t20tk-wz-field"><span>Encantos</span><div class="t20tk-fab-augs">${enchants.map(e => box('en', e.key, e.label, pick.enchants.includes(e.key), before.enchants.includes(e.key))).join('')}</div></div>` : this.#noEnchants(cat, 't20tk-bz-note')}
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
    const Dialog = toolkitDialog();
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

  /** Vender (Figma): itens da bolsa em linhas com o valor e Vender; painel com a taxa da loja e Ir ao balcão. */
  #renderSell(info) {
    const hero = { title: 'Vender itens', subtitle: `Venda da bolsa por ${this.shop.sell}% do preço${this.shop.sell === 50 ? ' (metade)' : ''}, como o mestre definiu para esta loja.` };
    if (!this.actor || !info) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha para vender.</p></div>', side: '' };
    const mine = sellable(this.actor, this.shop);
    const sellLines = cartLines(this.actor, this.cart, this.allGoods, this.shop).filter(l => l.side === 'sell');
    const toGet = sellLines.length ? settle(sellLines, { barganha: this.deal.barganha?.pct ?? 0, perks: info.perks, ...this.adj() }).sell : 0;
    hero.stats = [{ ico: 'package', label: 'Na bolsa', value: mine.reduce((s, r) => s + r.units, 0) }, { ico: 'coins', label: 'A receber', value: formatTC(toGet), tone: 'gold' }];
    const rows = mine.map(r => {
      const inCart = this.cart.sell[r.item.id] ?? 0;
      const art = r.item.img && !/item-bag|mystery/.test(r.item.img);
      const btn = !this.actor.isOwner ? '' : inCart
        ? `<button type="button" class="t20tk-ui-button" data-action="addSell" data-id="${r.item.id}" ${inCart >= r.units ? 'disabled' : ''} title="Vender mais um">${ico('check')}No balcão${inCart > 1 ? ` (${inCart})` : ''}</button>`
        : `<button type="button" class="t20tk-ui-button" data-action="addSell" data-id="${r.item.id}">${ico('coins')}Vender</button>`;
      return `<li class="t20tk-gr-item${inCart ? ' is-lead' : ''}"><span class="t20tk-gr-item-ico">${art ? `<img src="${escapeHtml(r.item.img)}" alt="">` : ico(CAT_ICO[r.category] ?? 'package')}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(r.item.name)}${r.units > 1 ? ` <span class="t20tk-gr-qty">×${r.units}${r.pack > 1 ? ` de ${r.pack}` : ''}</span>` : ''}</b><small>${ico(CAT_ICO[r.category] ?? 'package')}${escapeHtml(CATEGORY[r.category]?.label ?? '')} · T$ ${r.price.toLocaleString('pt-BR')}${r.equipped ? ' · equipado' : ''}</small></span>
        <span class="t20tk-gr-price">${ico('coins')}${escapeHtml(formatTC(r.unitTC))}</span><span class="t20tk-gr-item-act">${btn}</span></li>`;
    }).join('');
    const main = mine.length ? `<ol class="t20tk-gr-items">${rows}</ol><p class="t20tk-loja-line-note">${ico('alert')}Munição é vendida em pacotes de 20.</p>`
      : '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhum item com preço no inventário.</p></div>';
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('coins')}Venda</h4>
      <ul class="t20tk-gr-kv">${kv('coins', 'Taxa da loja', `${this.shop.sell}%`)}${kv('users', 'Quem compra', escapeHtml(this.shop.name))}${info.perks.sellBonus ? kv('star', escapeHtml(info.perks.sellSource), '+10%', 'ok') : ''}${info.perks.nato ? kv('star', 'Negociante Nato', `${info.perks.nato}%`, 'ok') : ''}${kv('backpack', 'No balcão', `${sellLines.reduce((s, l) => s + l.qty, 0)} para vender`)}</ul>
      ${this.#renderRates(info, { buy: false })}
      <span class="t20tk-gr-tabsfill"></span>
      <button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="view" data-view="balcao">${ico('coins')}Ir ao balcão</button>`;
    return { hero, main, side, right: this.#purseChip(info) };
  }

  /** Balcão (Figma): etapas Escolher → Barganhar → Pagar, Comprando e Vendendo em linhas; painel com barganha, troco e Fechar compra. */
  #renderCounter(info) {
    const hero = { title: 'Balcão', subtitle: 'Compra e venda juntas, com barganha por Diplomacia e troco automático.' };
    if (!this.actor || !info) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha para usar o balcão.</p></div>', side: '' };
    const lines = cartLines(this.actor, this.cart, this.allGoods, this.shop);
    if (!lines.length) return { hero, main: '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">O balcão está vazio. Escolha itens na Vitrine, em Magias ou em Vender.</p></div>', side: '', right: this.#purseChip(info) };
    const deal = this.deal;
    const pct = deal.barganha?.pct ?? 0;
    const r = settle(lines, { barganha: pct, perks: info.perks, ...this.adj() });
    hero.stats = [{ ico: 'coins', label: 'Total', value: `${r.net > 0 ? '− ' : '+ '}${formatTC(Math.abs(r.net))}`, tone: 'gold' }, { ico: 'dice', label: 'Barganha', value: pct ? `−${pct}%` : '—' }];
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const stage = deal.barganha || !this.shop.barganha ? 2 : 1;
    const step = (i, label, icon) => `<span class="t20tk-gr-stage${stage > i ? ' is-done' : stage === i ? ' is-now' : ''}"><i>${stage > i ? ico('check') : ico(icon)}</i>${label}</span>`;
    const stepper = `<div class="t20tk-gr-stages">${step(0, 'Escolher', 'store')}<span class="t20tk-gr-stage-line"></span>${step(1, 'Barganhar', 'dice')}<span class="t20tk-gr-stage-line"></span>${step(2, 'Pagar', 'coins')}</div>`;
    const lineRow = l => `<li class="t20tk-gr-item t20tk-loja-line"><span class="t20tk-gr-item-ico">${l.img ? `<img src="${escapeHtml(l.img)}" alt="">` : ico(l.side === 'sell' ? 'star' : 'package')}</span>
      <span class="t20tk-gr-item-text"><b>${escapeHtml(l.name)}${l.qty > 1 ? ` × ${l.qty}` : ''}</b><small>${escapeHtml(formatTC(l.unitTC))} cada${l.pack > 1 ? ` (pacote de ${l.pack})` : ''}${l.pct ? ` · ${escapeHtml(lineAdjText(l))}` : ''}</small></span>
      <input type="number" class="t20tk-loja-qty" min="0" ${l.max ? `max="${l.max}"` : ''} step="1" value="${l.qty}" data-loja-qty="${l.side}" data-key="${escapeHtml(l.side === 'sell' ? l.id : l.uuid)}" aria-label="Quantidade">
      <span class="t20tk-gr-price${l.side === 'sell' ? ' is-gain' : ''}">${ico('coins')}${l.side === 'sell' ? '+ ' : ''}${escapeHtml(formatTC(l.total))}</span>
      <span class="t20tk-gr-item-act"><button type="button" class="t20tk-ui-button" data-action="removeLine" data-side="${l.side}" data-key="${escapeHtml(l.side === 'sell' ? l.id : l.uuid)}" data-name="${escapeHtml(l.name)}">${ico('trash')}Tirar</button></span></li>`;
    const buying = r.lines.filter(l => l.side !== 'sell'), selling = r.lines.filter(l => l.side === 'sell');
    const section = (icon, label, list) => list.length ? `<h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico(icon)}${label}</h4><ol class="t20tk-gr-items">${list.map(lineRow).join('')}</ol>` : '';
    const contacts = this.#renderPerks(info);
    const equipped = lines.some(l => l.side === 'sell' && this.actor.items.get(l.id)?.system?.equipado) ? '<p class="t20tk-bz-warn t20tk-loja-warn">Há item equipado entre as vendas.</p>' : '';
    const main = `<section class="t20tk-loja-counter">${stepper}${section('package', 'Comprando', buying)}${section('coins', 'Vendendo', selling)}${contacts}${equipped}
      <p class="t20tk-loja-line-note"><button type="button" class="t20tk-bz-link" data-action="clearCart">Esvaziar o balcão</button></p></section>`;
    const net = r.net;
    const short = net > info.money;
    const b = deal.barganha;
    const bargain = !this.shop.barganha
      ? `<p class="t20tk-bz-note">${escapeHtml(this.shop.name)} não baixa os preços.</p>`
      : b
        ? `<ul class="t20tk-gr-kv">${kv('dice', 'Diplomacia', String(b.total))}${kv('target', 'Vontade da loja', String(b.willTotal))}${kv('check', 'Desconto', b.pct ? `−${b.pct}%` : b.offended ? 'ofendido' : b.cheated ? 'enganado' : 'nenhum', b.pct ? 'ok' : b.offended || b.cheated ? 'error' : '')}</ul>`
        : `<ul class="t20tk-gr-kv">${kv('dice', 'Diplomacia', sign(info.dipl.value + (Number(deal.extra) || 0)))}${kv('target', 'Vontade da loja', sign(this.shop.will))}<li>${ico('plus')}<span>Bônus extra</span><input type="number" name="extra" value="${Number(deal.extra) || 0}" step="1"></li></ul>
          <button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="barganha">${ico('dice')}Barganhar</button>`;
    const side = `<div class="t20tk-loja-counter t20tk-gr-sidebox"><h4 class="t20tk-gr-sidehead">${ico('dice')}Barganha</h4>${bargain}</div>
      ${this.#renderRates(info, { buy: buying.length > 0, sell: selling.length > 0 })}
      <h4 class="t20tk-gr-sidehead">${ico('coins')}Troco</h4>
      <ul class="t20tk-gr-kv">${kv('coins', 'Bolsa', `${escapeHtml(formatTC(info.money))} → ${escapeHtml(formatTC(Math.max(0, info.money - net)))}`, short ? 'error' : 'gold')}${kv('backpack', 'Moedas', escapeHtml(formatCoins(info.coins)))}</ul>
      ${short ? `<p class="t20tk-bz-warn">Faltam ${escapeHtml(formatTC(net - info.money))}.</p>` : ''}
      <span class="t20tk-gr-tabsfill"></span>
      <button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="checkout" ${short || (info.offended && !game.user.isGM) ? 'disabled' : ''}>${ico('coins')}${net > 0 ? `Fechar compra (${escapeHtml(formatTC(net))})` : `Receber ${escapeHtml(formatTC(-net))}`}</button>`;
    return { hero, main, side, right: this.#purseChip(info) };
  }

  /** Mestre (Figma): vitrine em linhas com Tirar da vitrine, catálogo para pôr itens e o painel Esta loja com as regras. */
  #renderGM() {
    const s = this.shop;
    const hero = { title: 'Vitrine do mestre', subtitle: 'O mestre escolhe o que cada loja vende, o preço e quem pode ver.', stats: [{ ico: 'store', label: 'Lojas', value: 1 }, { ico: 'package', label: 'Itens', value: s.mode === 'vitrine' ? s.stock.length : this.catalog?.length ?? 0 }] };
    const row = (e, btn) => `<li class="t20tk-gr-item"><span class="t20tk-gr-item-ico">${e.img && !/item-bag|mystery/.test(e.img) ? `<img src="${escapeHtml(e.img)}" alt="">` : ico(CAT_ICO[e.category] ?? 'package')}</span>
      <span class="t20tk-gr-item-text"><b>${escapeHtml(e.name)}</b><small>${escapeHtml([CATEGORY[e.category]?.label, e.data ? 'item do mundo' : e.book || e.packLabel].filter(Boolean).join(' · '))}</small></span>
      <span class="t20tk-gr-price">${ico('coins')}${escapeHtml(formatTC(buyUnitTC(e.price, s)))}</span><span class="t20tk-gr-item-act">${btn}</span></li>`;
    const stock = s.stock.length ? `<ol class="t20tk-gr-items">${s.stock.map(e => row(e, `<button type="button" class="t20tk-ui-button" data-action="removeStock" data-uuid="${escapeHtml(e.uuid)}">${ico('x')}Tirar da vitrine</button>`)).join('')}</ol>`
      : '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Vitrine vazia. Ponha itens pelo catálogo abaixo ou arraste do diretório.</p></div>';
    const part = this.ui.gmPart ?? 'regras';
    const parts = `<div class="t20tk-aj-tabs" role="group" aria-label="O que ajustar">${[['regras', 'sliders', 'Como a loja funciona', 'preço, negociação e o que se vende'], ['vitrine', 'package', 'Vitrine e catálogo', s.mode === 'vitrine' ? `${s.stock.length} na vitrine` : 'todos os itens à venda']].map(([id, icon, label, about]) => `<button type="button" data-action="gmPart" data-part="${id}" aria-pressed="${part === id}">${ico(icon)}<span><b>${label}</b><small>${escapeHtml(about)}</small></span></button>`).join('')}</div>`;
    const goods = `<h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('store')}Vitrine <span class="t20tk-count">${s.stock.length}</span></h4>
      ${s.mode === 'vitrine' ? '' : `<p class="t20tk-gr-callout">${ico('eye')}A loja está vendendo o catálogo completo: a vitrine só vale depois de escolher "Só a vitrine montada" em Como a loja funciona.</p>`}
      <div class="t20tk-loja-drop" data-loja-drop>${ico('export')}Arraste itens do mundo ou de compêndios para cá</div>
      ${stock}
      <h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('book2')}Catálogo</h4>
      ${this.#filters(this.catalog, 'no catálogo')}<ol class="t20tk-gr-items" data-region="results">${this.#renderCatalogRows()}</ol>`;
    const box = (name, label, extra = {}) => switchBox({ name, on: s[name], label, ...extra });
    const rules = `<div class="t20tk-aj-grid" data-loja-settings>
      ${settingGroup({ icon: 'store', title: 'A loja', rows: [
        settingRow({ icon: 'store', label: 'Nome da loja', control: textBox({ name: 'name', value: s.name, label: 'Nome da loja' }) }),
        settingRow({ icon: 'package', label: 'O que está à venda', help: 'O catálogo tem todo item com preço dos compêndios. A vitrine só tem o que você puser nela.', control: selectBox({ name: 'mode', label: 'O que está à venda', value: s.mode, options: [['catalogo', 'Catálogo completo'], ['vitrine', 'Só a vitrine montada']] }) }),
        settingRow({ icon: 'sun', label: 'É o templo de um deus?', help: 'Escreva o nome do deus. Vazio: não é templo.', control: textBox({ name: 'temple', value: s.temple, placeholder: 'não é templo', label: 'Templo de qual deus' }) })
      ] })}
      ${settingGroup({ icon: 'coins', title: 'Preços', rows: [
        settingRow({ icon: 'coins', label: 'Preço de venda', help: s.price === 100 ? 'Igual ao do livro.' : `Uma espada longa de T$ 15 sai por ${formatTC(buyUnitTC(15, s))}.`, control: unitField({ name: 'price', value: s.price, min: 0, max: 1000, step: 5, unit: '% do livro', label: 'Preço de venda, em % do livro' }) }),
        settingRow({ icon: 'backpack', label: 'Paga pelos itens dos heróis', help: 'O livro usa metade do preço.', control: unitField({ name: 'sell', value: s.sell, min: 0, max: 100, step: 5, unit: '% do livro', label: 'Paga por usados, em % do livro' }) })
      ] })}
      ${settingGroup({ icon: 'flask', title: 'O que os heróis podem achar', rows: [
        settingRow({ icon: 'flask', label: 'Poções e pergaminhos', control: box('potions', 'Poções e pergaminhos') }),
        settingRow({ icon: 'scroll', label: 'Escolher a magia do pergaminho', help: s.potions ? 'Abre a aba Magias, até o círculo escolhido.' : 'Ligue Poções e pergaminhos primeiro.', off: !s.potions, control: `${selectBox({ name: 'spellCircle', label: 'Círculo máximo', value: s.spellCircle, options: [1, 2, 3, 4, 5].map(c => [c, `até ${c}º círculo`]) })}${box('spells', 'Aba Magias', { disabled: !s.potions })}` }),
        settingRow({ icon: 'hammer', label: s.magic ? 'Itens superiores e encantos' : 'Itens superiores', help: 'Melhorias e materiais especiais por encomenda.', control: box('superior', 'Itens superiores') }),
        settingRow({ icon: 'wand', label: 'Itens mágicos', help: 'Desligado, os heróis só os encontram em aventuras.', control: box('magic', 'Itens mágicos') })
      ] })}
      ${settingGroup({ icon: 'handshake', title: 'Negociação', rows: [
        settingRow({ icon: 'dice', label: 'Aceita barganha', help: 'O herói rola Diplomacia contra a Vontade do negociante para baixar o preço.', control: box('barganha', 'Aceita barganha') }),
        settingRow({ icon: 'target', label: 'Vontade do negociante', help: 'Quanto maior, mais difícil convencer.', off: !s.barganha, control: unitField({ name: 'will', value: s.will, min: -10, max: 40, label: 'Vontade do negociante' }) }),
        settingRow({ icon: 'flame', label: 'Barganha intensa', help: 'Desconto de 15% ou 30%. Quem perde por 5 ou mais é enganado e leva algo sem valor. (Coração de Rubi p. 49)', off: !s.barganha, control: box('intense', 'Barganha intensa', { disabled: !s.barganha }) }),
        settingRow({ icon: 'eye', label: 'Procurar itens raros', help: 'Exige Investigação antes de comprar arma de fogo, item superior ou mágico. (Atlas de Arton p. 169)', control: box('search', 'Procurar itens raros') }),
        settingRow({ icon: 'map', label: 'Setor de Vectora', help: s.search ? 'O setor muda o preço do que foi achado, de −30% a +60%. (Uma Visita a Vectora p. 9)' : 'Ligue Procurar itens raros primeiro.', off: !s.search, control: selectBox({ name: 'sector', label: 'Setor de Vectora', value: s.sector, disabled: !s.search, options: [['', 'Fora de Vectora'], ...SECTORS.map(x => [x.id, x.name])] }) })
      ] })}
      ${settingGroup({ icon: 'user', title: 'Quem atende', hint: 'aparece para os jogadores no alto da loja', rows: [
        settingRow({ icon: 'user', label: 'Nome', control: textBox({ name: 'merchantName', value: s.merchantName, placeholder: 'sem mercador', label: 'Nome de quem atende' }) }),
        settingRow({ icon: 'hammer', label: 'Ofício', control: textBox({ name: 'merchantRole', value: s.merchantRole, placeholder: 'ferreira, alquimista…', label: 'Ofício de quem atende' }) }),
        settingRow({ icon: 'book2', label: 'O que diz ao receber o grupo', wide: true, control: textBox({ name: 'merchantLine', value: s.merchantLine, label: 'Fala de quem atende' }) }),
        settingRow({ icon: 'eye', label: 'Imagem', control: `<button type="button" class="t20tk-ui-button" data-action="merchantImage">${s.merchantImg ? 'Trocar' : 'Escolher'}</button>${s.merchantImg ? '<button type="button" class="t20tk-ui-button" data-action="merchantImage" data-clear="1">Tirar</button>' : ''}` })
      ] })}
    </div>`;
    const main = `${parts}${part === 'vitrine' ? goods : rules}`;
    const yes = (icon, label, on, text = 'sim') => `<li>${ico(icon)}<span>${label}</span><b${on ? ' data-tone="ok"' : ''}>${escapeHtml(on ? text : 'não')}</b></li>`;
    const side = `<div class="t20tk-loja-gm t20tk-gr-sidebox">
      <h4 class="t20tk-gr-sidehead">${ico('eye')}O que os jogadores encontram</h4>
      ${s.merchantName || s.merchantImg ? `<div class="t20tk-aj-who">${s.merchantImg ? `<img src="${escapeHtml(s.merchantImg)}" alt="">` : ico('user')}<span><b>${escapeHtml(s.merchantName || 'Sem nome')}</b><small>${escapeHtml(s.merchantRole)}</small></span></div>` : ''}
      <ul class="t20tk-gr-kv">${yes('package', 'À venda', true, s.mode === 'vitrine' ? `${s.stock.length} na vitrine` : 'catálogo completo')}${yes('coins', 'Preço', true, `${s.price}% do livro`)}${yes('backpack', 'Paga por usados', true, `${s.sell}% do livro`)}${yes('dice', 'Barganha', s.barganha, `Vontade ${sign(s.will)}`)}${yes('flask', 'Poções e pergaminhos', s.potions)}${yes('hammer', 'Itens superiores', s.superior)}${yes('wand', 'Itens mágicos', s.magic)}</ul>
      <p class="t20tk-gr-callout">${ico('eye')}As mudanças valem na hora para todos.</p>
      ${this.actor?.getFlag?.('t20-toolkit', 'loja')?.offended ? `<p class="t20tk-bz-warn">${escapeHtml(this.actor.name)} ofendeu um negociante.</p><button type="button" class="t20tk-ui-button" data-action="forgive">${ico('undo')}Desfazer a ofensa</button>` : ''}
    </div>`;
    return { hero, main, side };
  }

  #renderCatalogRows() {
    const s = this.shop;
    const inStock = new Set(s.stock.map(e => e.uuid));
    const rows = this.rows(this.catalog);
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhum item encontrado.</li>';
    return `${rows.slice(0, MAX_ROWS).map(r => `<li class="t20tk-gr-item${inStock.has(r.uuid) ? ' is-lead' : ''}"><span class="t20tk-gr-item-ico">${r.img && !/item-bag|mystery/.test(r.img) ? `<img src="${escapeHtml(r.img)}" alt="">` : ico(CAT_ICO[r.category] ?? 'package')}</span>
      <span class="t20tk-gr-item-text"><b>${escapeHtml(r.name)}</b><small>${escapeHtml([CATEGORY[r.category]?.label, r.book || r.packLabel].filter(Boolean).join(' · '))}</small></span>
      <span class="t20tk-gr-price">${ico('coins')}${escapeHtml(formatTC(buyUnitTC(r.price, s)))}</span>
      <span class="t20tk-gr-item-act"><button type="button" class="t20tk-ui-button" data-action="toggleStock" data-uuid="${escapeHtml(r.uuid)}">${ico(inStock.has(r.uuid) ? 'check' : 'plus')}${inStock.has(r.uuid) ? 'Na vitrine' : 'Pôr na vitrine'}</button></span></li>`).join('')}${rows.length > MAX_ROWS ? `<li class="t20tk-bz-empty">Mostrando ${MAX_ROWS} de ${rows.length}: refine a busca.</li>` : ''}`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const el = this.element;
    bindRoleButtons(this);
    mountUndo(this);
    el.querySelectorAll('[data-loja-pick]').forEach(s => s.addEventListener('change', () => { this.ui[s.dataset.lojaPick] = s.value; this.render(); }));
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
        if (count) count.textContent = spellView ? `${this.#spellCount()} magias` : `${this.rows(gmView ? this.catalog : this.goods).length} itens`;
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
    el.querySelectorAll('[data-loja-sync]').forEach(r => r.addEventListener('input', () => { const num = r.parentElement.querySelector('input[type="number"]'); if (num) num.value = r.value; }));
    el.querySelector('select[name="upMaterial"]')?.addEventListener('change', ev => { if (this.ui.upPick) { this.ui.upPick = { ...this.ui.upPick, material: ev.target.value }; this.render(); } });
    el.querySelectorAll('.t20tk-loja-counter').forEach(box => box.addEventListener('change', ev => {
      const t = ev.target;
      if (['contacts', 'smokestone', 'principado', 'quebraGalho', 'emporio'].includes(t.name)) { this.deal[t.name] = t.checked; this.render(); }
      else if (t.name === 'extra') { this.deal.extra = Number(t.value) || 0; this.render(); }
      else if (['buyAdj', 'sellAdj'].includes(t.name)) { this.deal[t.name] = Math.max(-100, Math.min(100, Math.round(Number(t.value) || 0))); this.render(); }
    }));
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

  static #onView(event, target) { this.ui.view = target.dataset.view; this.ui.category = ''; this.ui.book = ''; this.ui.query = ''; this.ui.circle = 0; this.ui.spellType = ''; this.ui.spellSchool = ''; this.render(); }
  // Clicar de novo no círculo escolhido volta para todos.
  static #onCircle(event, target) { const v = Number(target.dataset.value) || 0; this.ui.circle = this.ui.circle === v ? 0 : v; this.render(); }
  static #onSpellType(event, target) { const v = target.dataset.value; this.ui.spellType = this.ui.spellType === v ? '' : v; this.render(); }
  static #onSpellSchool(event, target) { const v = target.dataset.value; this.ui.spellSchool = this.ui.spellSchool === v ? '' : v; this.render(); }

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
    if (!pick || !await this.#found(forgeOffer(entry, pick, { label }))) return;
    if (!await addForgeToCart(this.cart, entry, pick, this.shop)) ui.notifications.warn('A loja não faz este item assim.');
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

  /* Aprimorar: item escolhido, melhorias marcadas e Pôr no balcão. */
  static #onPickUpgradeItem(event, target) { this.ui.upItem = target.dataset.id; this.ui.upPick = null; this.render(); }
  static #onToggleUpgrade(event, target) {
    const r = this.forgeables?.find(x => x.item.id === this.ui.upItem);
    if (!r) return;
    // Cópias explícitas: a escolha nova nunca mexe no estado salvo do item (r.state) nem na anterior.
    const base = this.ui.upPick?.itemId === r.item.id ? this.ui.upPick : r.state;
    const pick = { upgrades: [...(base.upgrades ?? [])], enchants: [...(base.enchants ?? [])], material: base.material ?? '' };
    const kind = target.dataset.kind, key = target.dataset.key;
    pick[kind] = pick[kind].includes(key) ? pick[kind].filter(k => k !== key) : [...pick[kind], key];
    if (!pick.upgrades.includes('specialmaterial') && !r.state.material) pick.material = '';
    this.ui.upPick = { ...pick, itemId: r.item.id };
    this.render();
  }
  static async #onUpgradeToCart() {
    const r = this.forgeables?.find(x => x.item.id === this.ui.upItem);
    if (!r || this.ui.upPick?.itemId !== r.item.id) return;
    const p = normalizePick(this.ui.upPick);
    const add = { upgrades: p.upgrades.filter(k => !r.state.upgrades.includes(k)), material: r.state.material ? '' : p.material, enchants: p.enchants.filter(k => !r.state.enchants.includes(k)) };
    for (const [k, m] of Object.entries(this.cart.upgrade)) if (m.itemId === r.item.id) { delete this.cart.upgrade[k]; delete this.cart.buy[k]; }
    const done = await addUpgradeToCart(this.actor, this.cart, r.item.id, add, this.shop);
    if (done.problems) ui.notifications.warn(done.problems[0]);
    this.render();
  }

  /* Magias: forma, escolha da linha e aprimoramentos no painel. */
  static #onSpellKind(event, target) { this.ui.spellKind = target.dataset.kind; this.render(); }
  static #onPickSpell(event, target) { this.ui.spellPick = { uuid: target.dataset.uuid, kind: target.dataset.kind, chosen: {} }; this.render(); }
  static #onSpellForm(event, target) { if (this.ui.spellPick) this.ui.spellPick = { ...this.ui.spellPick, kind: target.dataset.kind, chosen: {} }; this.render(); }
  static #onSpellAug(event, target) {
    const p = this.ui.spellPick;
    if (!p) return;
    const s = this.spells?.find(x => x.uuid === p.uuid);
    const a = s && spellOffer(catalogSpell(s), 'pocao')?.augments.find(x => x.id === target.dataset.id);
    if (!a) return;
    const cur = Number(p.chosen?.[a.id]) || 0;
    const next = Math.max(0, a.repeat ? cur + Number(target.dataset.delta) : (Number(target.dataset.delta) > 0 ? 1 : 0));
    const chosen = { ...(p.chosen ?? {}) };
    if (next) chosen[a.id] = next; else delete chosen[a.id];
    this.ui.spellPick = { ...p, chosen };
    this.render();
  }
  static async #onAddSpellPicked() {
    const p = this.ui.spellPick;
    if (!p) return;
    await addSpellToCart(this.cart, p.uuid, p.kind, p.kind === 'pocao' ? (p.chosen ?? {}) : {});
    this.render();
  }

  /** Com "Procurar itens raros" ligado, o personagem precisa achar o item antes. */
  async #found(entry) {
    if (!entry || !this.shop.search || !this.actor) return true;
    if (await searchItem(this.actor, entry)) return true;
    if (!this.shop.sector) ui.notifications.warn(`${entry.name} não está à venda por aqui nesta aventura.`);
    return false;
  }

  static async #onAddBuy(event, target) {
    const uuid = target.dataset.uuid;
    if (!this.cart.buy[uuid] && !await this.#found(this.goods.find(g => g.uuid === uuid))) return;
    this.cart.buy[uuid] = (this.cart.buy[uuid] ?? 0) + 1;
    this.render();
  }

  static #onAddSell(event, target) {
    const id = target.dataset.id;
    const max = sellable(this.actor, this.shop).find(r => r.item.id === id)?.units ?? 0;
    this.cart.sell[id] = Math.min(max, (this.cart.sell[id] ?? 0) + 1);
    this.render();
  }

  /** Tirar do balcão (M3, Figma): a linha sai na hora e o aviso com Desfazer põe de volta com a mesma quantidade. */
  static #onRemoveLine(event, target) {
    const { side, key, name } = target.dataset;
    const qty = this.cart[side]?.[key];
    delete this.cart[side][key];
    this.render();
    if (qty === undefined) return;
    offerUndo(this, { message: `${name || 'O item'} saiu do balcão.`, undo: () => { this.cart[side][key] = qty; this.render(); } });
  }

  static #onClearCart() {
    const cart = this.cart, deal = this.deal;
    this.cart = emptyCart(); this.resetDeal(); this.render();
    offerUndo(this, { message: 'O balcão foi esvaziado.', undo: () => { this.cart = cart; this.deal = deal; this.render(); } });
  }

  /** Membro do Principado ou Negociante Nato: testa Diplomacia CD 20 e marca o resultado no balcão. */
  static async #onPerkTest(event, target) {
    if (!this.actor) return;
    const kind = target.dataset.kind;
    const r = await rollPerkTest(this.actor, kind, { shop: this.shop });
    if (!r) return;
    if (kind === 'nato') Object.assign(this.deal, { nato: r.pct, natoTotal: r.total });
    else this.deal.principado = r.ok;
    this.render();
  }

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
      const done = await checkout(this.actor, this.cart, { barganha: this.deal.barganha?.pct ?? 0, ...this.dealOpts(), shop: this.shop, goods: this.goods });
      if (done) {
        this.cart = emptyCart();
        this.resetDeal();
        if (done.result.lines.some(l => l.why?.includes('Empório'))) this.deal.emporio = false;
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

  /** Tirar da vitrine (M3, Figma): sai na hora; Desfazer devolve o item ao mesmo lugar da vitrine. */
  static async #onRemoveStock(event, target) {
    const uuid = target.dataset.uuid;
    const at = this.shop.stock.findIndex(e => e.uuid === uuid);
    if (at < 0) return;
    const entry = this.shop.stock[at];
    await setShop({ stock: this.shop.stock.filter(e => e.uuid !== uuid) });
    offerUndo(this, { message: `${entry.name} saiu da vitrine.`, undo: async () => {
      const stock = getShop().stock.filter(e => e.uuid !== uuid);
      stock.splice(Math.min(at, stock.length), 0, entry);
      await setShop({ stock });
    } });
  }

  static #onPickGood(event, target) { const u = target.dataset.uuid; this.ui.pick = this.ui.pick === u ? '' : u; this.render(); }

  static async #onMerchantImage(event, target) {
    if (target.dataset.clear) return setShop({ merchantImg: '' });
    const path = await pickImage({ current: this.shop.merchantImg });
    if (path) await setShop({ merchantImg: path });
  }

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
  const app = new LojaApp({ actor, view, ...hostedWide() });
  await present(app);
  return app;
}
