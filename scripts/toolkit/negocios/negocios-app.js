/**
 * Negócios — ficha do negócio e janela Novo negócio (Fim dos Tempos, p. 309–312).
 * A fachada (Figma) mostra o negócio inteiro: uma vitrine por ativo e uma janela por nível que falta. Embaixo, os ativos
 * que dá para escolher; no painel, o rendimento da aventura (com Cassino e Mercado Multinivelado), o próximo nível, quem
 * tem acesso e o diário. Outra janela abre um negócio novo (ou a partir de uma base do tipo Empreendimento).
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { onlyIgnored, COMBAT_PATHS } from '../ui/live-refresh.js';
import { escapeHtml, fold } from '../core/t20.js';
import { libraryImg, libraryBlock, installLibraryDrop } from '../core/library-items.js';
import { toolFrame, onNavigate, onTheme, single, ico } from '../ui/frame.js';
import { placeHead, importButton, PLACE_ACTIONS, actingFor, ownerField, setActor, openWindow, arrived, draftOf, settleDraft, nameField } from '../lugares/ficha.js';
import { hostedWide } from '../ui/shell-app.js';
import { cardHTML, sectionHead, disclosure, plural } from '../ui/components.js';
import { sceneHead, sideHead, kvList, chipFilter, pickCard, cardGrid, primary, button, note, attrs } from '../ui/cenas.js';
import { formatTC, toTC, coinsOf, formatCoins, totalTC } from '../core/wallet.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import { worldBases } from '../bases/bases-actions.js';
import {
  ATIVOS, CREATE_COST, CREATE_DC, MAX_LEVEL, PAGE, ativoOf, canTakeAsset, freeSlots, levelUpCost, incomeOf, businessBenefits,
  beneficiaries, has, logLines, gambleOf
} from './negocios-rules.js';
import {
  getBusinesses, getBusiness, businessActor, businessOp, createBusiness, levelUpBusiness, collectBusinessIncome, gamble, whoOf, linkedBusiness, walletOf
} from './negocios-actions.js';

import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const tib = v => formatTC(toTC(v));
/** Valor na moeda do rendimento: "T$ 400" ou "TO 400". */
const money = (v, currency = 'T$') => `${currency} ${Number(v).toLocaleString('pt-BR')}`;
const joinNames = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`);

/** Ícone de cada ativo na vitrine (os que faltam aqui usam a estrela). */
const ASSET_ICON = {
  academia: 'swords', alfaiataria: 'palette', alojamentos: 'moon', altar: 'sun', arena: 'swords', bazar: 'store', botica: 'flask', cassino: 'dice', 'centro-de-pesquisa': 'gear',
  'circulo-de-poder': 'target', clinica: 'heart', cocheira: 'backpack', conservatorio: 'star', cozinha: 'flame', creche: 'users', dojo: 'swords', emporio: 'coins', escritorio: 'briefcase',
  'espionagem-industrial': 'eye', estagiarios: 'users', estudio: 'pencil', fachada: 'lock', forjaria: 'hammer', fortificacao: 'shield', 'galeria-de-arte': 'palette', ginasio: 'str',
  'guilda-de-aventureiros': 'users', integracao: 'link', 'laboratorio-secreto': 'flask', livraria: 'book2', jardim: 'moon', logistica: 'backpack', 'laboratorio-alquimico': 'flask', ourivesaria: 'crown', palco: 'star', 'patio-de-treinamento': 'target', 'plano-de-carreira': 'up', 'salao-de-baile': 'crown', santuario: 'sun', 'torre-arcana': 'wand', 'mercado-multinivelado': 'up', oficina: 'hammer',
  propaganda: 'bell', 'salao-comunal': 'users', 'salao-de-marah': 'heart'
};
const assetIcon = a => ASSET_ICON[a?.id] ?? 'star';

const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;

export class NegociosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-negocios',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-negocios-app'],
    tag: 'section',
    window: { title: 'Negócio', icon: 'fa-solid fa-shop', resizable: true },
    position: { width: 980, height: 800 },
    actions: {
      asset: NegociosApp.#onAsset,
      filter: NegociosApp.#onFilter,
      create: single(NegociosApp.#onCreate),
      fromBase: single(NegociosApp.#onFromBase),
      levelUp: single(NegociosApp.#onLevelUp),
      addAsset: single(NegociosApp.#onAddAsset),
      removeAsset: single(NegociosApp.#onRemoveAsset),
      income: single(NegociosApp.#onIncome),
      gamble: single(NegociosApp.#onGamble),
      recruit: single(NegociosApp.#onRecruit),
      removeBusiness: single(NegociosApp.#onRemove),
      ...PLACE_ACTIONS,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: NegociosApp.#onOpenSheet
    }
  };

  constructor({ actor = null, placeId = null, draftId = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = { id: placeId, draftId, payer: actor ? `actor:${actor.id}` : 'stash', skill: 'nobr', bonus: 0, free: false, name: '', asset: '', dedicate: false, npcs: 1, sel: '', filter: 'ok' };
    this._hooks = [];
  }

  /** O negócio desta ficha; null na janela Novo negócio. */
  get business() { return this.ui.id ? getBusiness(this.ui.id) : null; }
  get place() { return this.ui.id ? businessActor(this.ui.id) : this.draft; }
  get draft() { return draftOf(this); }
  get title() { return this.business ? `Negócio: ${this.business.name}` : 'Novo negócio'; }

  get wallet() {
    const [kind, id] = String(this.ui.payer).split(':');
    return kind === 'stash' ? { kind: 'stash' } : { kind: 'actor', id };
  }

  /* ---------- render ---------- */

  /** Negócio fechado (ou que a pessoa não vê mais): a ficha fecha. */
  async render(...args) {
    const here = settleDraft(this, a => Object.assign(this.ui, { id: a.flags['t20-toolkit'].negocio?.id, sel: '', free: false }));
    return !here || (this.ui.id && !this.business) ? this.close() : super.render(...args);
  }

  async _renderHTML() {
    const b = this.business;
    const asset = ativoOf(b ? this.ui.sel : this.ui.asset);
    this.library = asset ? await libraryBlock('ativo', asset.name) : '';
    const view = b ? this.#viewBusiness(b) : this.#viewNew();
    return toolFrame({
      tool: 'negocios', extra: 't20tk-eng t20tk-negocios t20tk-mx t20tk-cn', actor: b ? this.actor : false, place: placeHead(this.place, { editable: !!game.user?.isGM || !!game.actors.get(b?.ownerId)?.isOwner }), buttons: importButton(),
      eyebrow: b ? 'Negócio' : this.draft ? 'Novo negócio' : 'Negócios', title: view.title, subtitle: b ? '' : escapeHtml(view.subtitle), chips: view.chips ?? [], stats: view.stats ?? []
    }, `<div class="t20tk-gr-split t20tk-ng-cols"><div class="t20tk-gr-col t20tk-ng-main" data-region="main"><div class="t20tk-cn-body">${view.main}</div></div><aside class="t20tk-gr-side t20tk-ng-side" data-region="side">${view.side}</aside></div>`);
  }

  #wallets() {
    const a = this.actor;
    const stash = getStash();
    const wallets = [
      ...(a?.isOwner ? [[`actor:${a.id}`, `${a.name} (${formatCoins(coinsOf(a))})`]] : []),
      ...(stash ? [['stash', `Estoque do grupo (${formatCoins(coinsOf(stash))})`]] : [])
    ];
    if (game.user?.isGM) for (const m of groupMembers()) if (m.id !== a?.id) wallets.push([`actor:${m.id}`, `${m.name} (${formatCoins(coinsOf(m))})`]);
    if (!wallets.some(([v]) => v === this.ui.payer) && wallets.length) this.ui.payer = wallets[0][0];
    return wallets;
  }

  #walletField(label) {
    const wallets = this.#wallets();
    return `<label class="t20tk-pl-field">${label} <select name="payer">${wallets.length ? wallets.map(([v, l]) => opt(v, l, v === this.ui.payer)).join('') : '<option value="">ninguém disponível</option>'}</select></label>`;
  }

  /** Perícia e bônus do teste (Ofício ou Nobreza); sem personagem, o aviso de como abrir. */
  #testFields() {
    const a = this.actor;
    if (!a) return note('Selecione o token do dono e abra de novo para rolar o teste.', 'warn');
    const skills = sheetSkills(a).filter(x => x.key === 'nobr' || globalThis.CONFIG?.T20?.pericias?.[x.key]?.crafting || /^ofi/.test(x.key));
    return `<div class="t20tk-cn-test"><label class="t20tk-pl-field">Teste de <select name="skill">${skills.map(x => opt(x.key, `${x.label} ${x.value >= 0 ? '+' : ''}${x.value}`, x.key === this.ui.skill)).join('')}</select></label>
      <label class="t20tk-pl-field">Bônus <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label></div>`;
  }

  #freeField() {
    return game.user?.isGM ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo e sem teste (mestre)</label>` : '';
  }

  /** T$ na carteira escolhida. */
  get #purse() { const w = walletOf(this.wallet); return w ? Math.floor(totalTC(coinsOf(w)) / 10) : 0; }

  /* ---------- ficha ---------- */

  #viewBusiness(b) {
    const gm = !!game.user?.isGM;
    const owner = game.actors.get(b.ownerId);
    const mine = gm || !!owner?.isOwner;
    const inc = incomeOf(b);
    const up = levelUpCost(b);
    const slots = freeSlots(b);
    const people = beneficiaries({ ...b, away: [] }, getGroup().members).map(id => game.actors.get(id)).filter(Boolean);
    const base = b.baseId ? game.actors.get(b.baseId) : null;
    const catalog = !mine ? '' : slots || up ? this.#catalog(b, { level: slots ? b.level : up.level, slots }) : note('Negócio no nível máximo, com todos os ativos escolhidos.');
    return {
      title: b.name, subtitle: 'Cada nível abre um ativo, e cada ativo acende uma vitrine da fachada.',
      chips: [{ ico: 'user', text: `Dono: ${owner?.name ?? '—'}` }, base ? { ico: 'bases', text: `Base ${base.name}` } : null].filter(Boolean),
      stats: [{ ico: 'up', label: 'Nível', value: `${b.level}/${MAX_LEVEL}` }, { ico: 'coins', label: 'Rende', value: money(inc.amount, inc.currency), tone: 'gold' }, { ico: 'star', label: 'Ativos', value: `${b.assets.length}/${b.level}` }],
      main: `${this.#facade(b, { inc, mine, slots, people })}${catalog}${this.#benefits(b, people)}`,
      side: this.#businessSide(b, { mine, gm, inc, up, slots, people })
    };
  }

  /** Fachada: telhado, uma janela por nível que falta (até três), a placa e uma vitrine por ativo ou vaga. */
  #facade(b, { inc, mine, slots, people }) {
    const next = Array.from({ length: Math.min(3, MAX_LEVEL - b.level) }, (_, i) => levelUpCost({ ...b, level: b.level + i })).filter(Boolean);
    const levels = next.map((u, i) => `<div class="t20tk-ng-level${i ? '' : ' is-next'}"><b>${ico(i ? 'lock' : 'up')}Nível ${u.level}${i ? '' : ' é o próximo'}</b><span>${tib(u.cost)} e 1 mês</span><span>${i ? '' : 'Ofício ou Nobreza '}CD ${u.dc}</span></div>`).join('');
    const chosen = ativoOf(this.ui.sel);
    const ghost = slots && chosen && !has(b, chosen.id) ? chosen : null;
    const shops = b.assets.map(id => {
      const a = ativoOf(id);
      const copy = a.copy ? ativoOf(b.choices[a.id]) : null;
      return `<button type="button" class="t20tk-ng-shop"${attrs({ 'data-action': 'asset', 'data-asset': id, 'aria-pressed': String(this.ui.sel === id) })}><b>${ico(assetIcon(a))}${escapeHtml(a.name)}</b><span>${escapeHtml(copy ? `Copia ${copy.name}: ${copy.short}` : a.short)}</span></button>`;
    }).join('') + Array.from({ length: slots }, (_, i) => `<div class="t20tk-ng-shop is-free${ghost && !i ? ' is-here' : ''}">${ico('plus')}<b>${ghost && !i ? `${escapeHtml(ghost.name)} aqui` : 'Vitrine livre'}</b></div>`).join('');
    const names = people.filter(p => !b.away.includes(p.id)).map(p => p.name);
    return `<section class="t20tk-ng-facade" aria-label="Fachada do negócio"><i class="t20tk-ng-roof" aria-hidden="true"></i>
      <div class="t20tk-ng-wall">${levels ? `<div class="t20tk-ng-levels">${levels}</div>` : ''}<div class="t20tk-ng-sign">${escapeHtml(b.name)}</div>
      <div class="t20tk-ng-shops">${shops}</div></div>
      <footer class="t20tk-ng-ground">${ico('coins')}<b>Rende ${money(inc.amount, inc.currency)} por aventura</b><span>${names.length ? `Os ativos valem para ${escapeHtml(joinNames(names))}` : 'Ninguém aproveita os ativos agora'}${mine && !this.actor ? '. Abra pela ficha para receber' : ''}</span></footer></section>`;
  }

  #catalog(b, { level, slots }) {
    const rows = ATIVOS.filter(a => !has(b, a.id)).map(a => ({ a, check: canTakeAsset(b, a.id, { level }) }));
    const open = rows.filter(x => x.check.ok);
    const shown = this.ui.filter === 'all' ? rows : open;
    const cards = shown.map(({ a, check }) => pickCard({
      icon: assetIcon(a), img: libraryImg('ativo', a.name), name: a.name, text: a.short, locked: !check.ok, warn: check.ok ? (a.homebrew ? 'Homebrew do mestre' : '') : check.reason,
      selected: this.ui.sel === a.id, data: { 'data-action': 'asset', 'data-asset': a.id }
    }));
    return `${sceneHead('plus', slots ? 'Escolha um ativo' : `Ativo do nível ${level}`, slots ? plural(slots, 'vitrine livre', 'vitrines livres') : `escolha 1 entre ${open.length}`)}
      ${chipFilter('filter', [['ok', 'Posso escolher'], ['all', 'Todos']], this.ui.filter, 'Mostrar')}${cardGrid(cards)}${note('Também dá para arrastar um ativo do compêndio para esta janela.')}`;
  }

  #businessSide(b, { mine, gm, inc, up, slots, people }) {
    const chosen = ativoOf(this.ui.sel);
    const owned = chosen && has(b, chosen.id) ? this.#ownedAsset(b, chosen, { mine, gm }) : '';
    const access = `${sideHead('users', 'Quem tem acesso')}<ul class="t20tk-ng-access">${people.map(p => `<li><label class="t20tk-bz-check"><input type="checkbox" data-away="${p.id}" ${b.away.includes(p.id) ? '' : 'checked'} ${gm || p.isOwner ? '' : 'disabled'}> ${escapeHtml(p.name)}${p.id === b.ownerId ? ' (dono)' : b.away.includes(p.id) ? ' (longe)' : ''}</label></li>`).join('')}</ul>
      ${note('Desmarque quem ficou 30 dias ou uma aventura inteira longe do negócio: perde os benefícios até voltar.')}`;
    if (!mine) return `${owned}${access}${this.#log(b)}`;
    const win = gambleOf(b, 2), lose = gambleOf(b, 1);
    const adventure = `${sideHead('coins', 'Nesta aventura')}
      ${kvList([{ label: 'Rendimento', value: money(inc.amount, inc.currency), tone: 'gold' }, { label: 'Dedicando o mês', value: `teste × ${10 * b.level}${has(b, 'emporio') ? ' em TO' : ''}` },
    ...(has(b, 'cassino') ? [{ label: 'Cassino, dado par', value: `ganha TO ${win.to}`, tone: 'pos' }, { label: 'Cassino, dado ímpar', value: `perde TO ${-lose.to}` }] : []), b.gambleDebt ? { label: 'Dívida do cassino', value: tib(b.gambleDebt), tone: 'warn' } : null])}
      ${this.#walletField('Carteira')}
      <label class="t20tk-bz-check"><input type="checkbox" name="dedicate" ${this.ui.dedicate ? 'checked' : ''}> Alguém dedicou o mês (rola o teste)</label>${this.ui.dedicate ? this.#testFields() : ''}
      ${has(b, 'cassino') ? button({ icon: 'dice', text: 'Apostar no cassino', disabled: !this.actor, data: { 'data-action': 'gamble' } }) : ''}
      ${has(b, 'mercado-multinivelado') ? `<label class="t20tk-pl-field">NPCs recrutados (T$ ${b.level * 100} cada, até ${b.level}) <input type="number" name="npcs" min="0" max="${b.level}" step="1" value="${this.ui.npcs}"></label>${button({ icon: 'users', text: 'Receber do Mercado Multinivelado', data: { 'data-action': 'recruit' } })}` : ''}`;
    const pick = chosen && !has(b, chosen.id) ? chosen : null;
    return `${owned}${adventure}${slots ? this.#pickSide(b, pick) : up ? this.#levelSide(b, up, pick) : ''}
      ${access}${this.#log(b)}
      ${gm ? disclosure('Ajustes do mestre', `<label class="t20tk-pl-field">Dono <select name="newOwner">${game.actors.has(b.ownerId) ? '' : opt('', '— escolha —', true)}${[...game.actors].filter(a => a.type === 'character').map(a => opt(a.id, a.name, a.id === b.ownerId)).join('')}</select></label>${button({ icon: 'trash', text: 'Fechar o negócio', tone: 'danger', data: { 'data-action': 'removeBusiness' } })}`) : ''}
      <div class="t20tk-cn-foot">${primary({ icon: this.ui.dedicate ? 'dice' : 'coins', text: this.ui.dedicate ? 'Rolar rendimento' : `Receber ${money(inc.amount, inc.currency)}`, disabled: !this.actor, data: { 'data-action': 'income' } })}</div>`;
  }

  #pickSide(b, pick) {
    const check = pick ? canTakeAsset(b, pick.id) : null;
    return `${sideHead('plus', 'Vitrine livre')}${pick ? `<p class="t20tk-cn-lead">${escapeHtml(pick.name)}: ${escapeHtml(pick.short)}</p>${pick.reminder ? note(pick.reminder) : ''}${check.ok ? '' : note(check.reason, 'warn')}${this.library}` : note('Escolha um ativo na lista.')}
      ${button({ icon: 'plus', text: pick ? `Abrir ${pick.name}` : 'Abrir a vitrine', disabled: !check?.ok, data: { 'data-action': 'addAsset', 'data-asset': pick?.id ?? '' } })}`;
  }

  #levelSide(b, up, pick) {
    const free = this.#free;
    const purse = this.#purse;
    const check = pick ? canTakeAsset(b, pick.id, { level: up.level }) : null;
    const why = !pick ? 'Escolha o ativo novo na lista.' : !check.ok ? check.reason : !free && purse < up.cost ? `Faltam ${tib(up.cost - purse)} na carteira.` : '';
    return `${sideHead('up', `Para o nível ${up.level}`)}
      ${kvList([{ ico: 'coins', label: 'Na carteira', value: `T$ ${purse.toLocaleString('pt-BR')} / ${up.cost.toLocaleString('pt-BR')}` }])}
      <span class="t20tk-cn-progress" aria-hidden="true"><i style="width:${Math.min(100, Math.floor(purse / up.cost * 100))}%"></i></span>
      ${kvList([{ label: 'Teste', value: `Ofício ou Nobreza CD ${up.dc}` }, has(b, 'escritorio') ? { label: 'Escritório', value: 'metade do custo', tone: 'pos' } : null, has(b, 'estudio') ? { label: 'Estúdio', value: 'CD −5', tone: 'pos' } : null, { label: 'Ativo novo', value: pick?.name ?? 'escolha na lista' }])}
      ${pick?.reminder ? note(pick.reminder) : ''}${pick ? this.library : ''}${this.ui.dedicate ? '' : this.#testFields()}${this.#freeField()}
      ${note(why || (free ? 'Sem custo e sem teste.' : 'Um mês de trabalho. O dinheiro é gasto mesmo se o teste falhar.'), why ? 'warn' : '')}
      ${button({ icon: 'up', text: 'Subir de nível', disabled: !!why || !this.actor, data: { 'data-action': 'levelUp', 'data-asset': pick?.id ?? '' } })}`;
  }

  /** Vitrine escolhida: o que o ativo faz, a escolha dele e, para o mestre, tirar. */
  #ownedAsset(b, a, { mine, gm }) {
    let choice = '';
    if (a.choice) choice = `<label class="t20tk-pl-field">Benefício <select name="choice" data-asset="${a.id}" ${mine ? '' : 'disabled'}>${Object.entries(a.choice).map(([k, l]) => opt(k, `+1 em ${l}`, (b.choices[a.id] ?? Object.keys(a.choice)[0]) === k)).join('')}</select></label>`;
    if (a.copy) choice = `<label class="t20tk-pl-field">Ativo copiado <select name="choice" data-asset="${a.id}" ${mine ? '' : 'disabled'}>${opt('', '— escolha —', !b.choices[a.id])}${ATIVOS.filter(x => !x.copy && !has(b, x.id) && canTakeAsset(b, x.id).ok).map(x => opt(x.id, x.name, b.choices[a.id] === x.id)).join('')}</select></label>`;
    return `${sideHead(assetIcon(a), a.name)}<p class="t20tk-cn-lead">${escapeHtml(a.short)}</p>${a.reminder ? note(a.reminder) : ''}${this.library}${choice}
      ${gm ? button({ icon: 'trash', text: 'Tirar o ativo', tone: 'danger', data: { 'data-action': 'removeAsset', 'data-asset': a.id } }) : ''}`;
  }

  #benefits(b, people) {
    const me = this.actor && people.some(p => p.id === this.actor.id) && !b.away.includes(this.actor.id) ? this.actor : null;
    if (!me) return '';
    const ben = businessBenefits(b, whoOf(me));
    const list = (items, cls = '') => (items.length ? `<ul class="t20tk-ba-list${cls}">${items.map(x => `<li><b>${escapeHtml(x.name)}</b>: ${escapeHtml(x.text)}</li>`).join('')}</ul>` : '');
    return disclosure(`O que ${me.name} recebe`, `${ben.sources.length ? `${list(ben.sources)}${note('Já estão na ficha, no efeito "Estruturas" (com bases e outros negócios, cada bônus vale o maior, sem somar).')}` : note('Nada que mexa na ficha.')}${ben.reminders.length ? `<h4>Lembretes</h4>${list(ben.reminders, ' is-reminders')}` : ''}`);
  }

  /** Diário: o que entrou e saiu do negócio, níveis e ativos, mais novo primeiro. */
  #log(b) {
    const lines = logLines(b, { lang: game.i18n?.lang || 'pt-BR' });
    const body = lines.length
      ? `<ul class="t20tk-ng-log">${lines.map(l => `<li><small>${escapeHtml([l.when, l.user].filter(Boolean).join(' · '))}</small> ${escapeHtml(l.text)}</li>`).join('')}</ul>`
      : note('Nada anotado ainda. Rendimentos, apostas, níveis e ativos aparecem aqui.');
    return `<section data-negocio-log>${sideHead('scroll', 'Diário do negócio')}${body}</section>`;
  }

  /* ---------- janela Novo negócio ---------- */

  #viewNew() {
    const owner = ownerField(this, 'Dono'); // sem personagem ainda, já escolhe o primeiro
    const a = this.actor;
    const gm = !!game.user?.isGM;
    const free = this.#free;
    const bases = worldBases().filter(x => /empreendimento/.test(fold(x.system?.tipo)) && !linkedBusiness(x.id) && (gm || [...(x.system?.residentes ?? [])].includes(a?.id)));
    const can = !!a && (gm || a.isOwner) && a.type === 'character';
    const first = ATIVOS.filter(x => x.level <= 1 && !x.needs.length);
    const chosen = ativoOf(this.ui.asset);
    const cards = first.map(x => pickCard({ icon: assetIcon(x), img: libraryImg('ativo', x.name), name: x.name, text: x.short, warn: x.homebrew ? 'Homebrew do mestre' : '', selected: x.id === this.ui.asset, data: { 'data-action': 'asset', 'data-asset': x.id } }));
    return {
      title: 'Novo negócio', subtitle: `Tavernas, oficinas, lojas: ativos que ajudam o dono e o grupo, e um rendimento por aventura (${PAGE}).`,
      main: `<section class="t20tk-fab-section">${sectionHead('store', this.draft ? 'Dono' : 'Nome e dono')}<div class="t20tk-loja-grid">${owner}${nameField(this, 'Nome do negócio', 'Ex.: Empório de Armamentos')}</div></section>
        ${bases.length && can ? `<section class="t20tk-fab-section">${sectionHead('castle', 'Base do tipo Empreendimento')}<p class="t20tk-bz-note">Pela regra de Heróis de Arton (p. 245), a base pode contar como um negócio de nível 1 (sem custo nem teste); o rendimento passa a ser o do negócio.</p>
          <ol class="t20tk-bz-list">${bases.map(x => cardHTML({ img: x.img, name: x.name, side: `<button type="button" class="t20tk-ui-button" data-action="fromBase" data-base="${x.id}">Virar negócio</button>` })).join('')}</ol></section>` : ''}
        ${sceneHead('star', 'Primeiro ativo', `escolha 1 entre ${first.length}`)}${cardGrid(cards)}`,
      side: `${sideHead('briefcase', 'Para abrir')}
        ${kvList([{ ico: 'user', label: 'Dono', value: a?.name ?? 'escolha' }, { ico: 'coins', label: 'Custo', value: free ? 'sem custo' : tib(CREATE_COST), tone: 'gold' }, { ico: 'dice', label: 'Teste', value: free ? 'sem teste' : `Ofício ou Nobreza CD ${CREATE_DC}` }, { ico: 'clock', label: 'Tempo', value: '1 mês de trabalho' }, { ico: 'star', label: 'Primeiro ativo', value: chosen?.name ?? 'escolha na lista' }])}${this.library}
        ${this.#walletField('Quem paga')}${this.#testFields()}${this.#freeField()}
        ${free ? '' : note('O dinheiro é gasto mesmo se o teste falhar.', 'warn')}
        <div class="t20tk-cn-foot">${primary({ icon: 'briefcase', text: 'Abrir o negócio', disabled: !can, data: { 'data-action': 'create' } })}</div>`
    };
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  async #onChange(ev) {
    const t = ev.target;
    const b = this.business;
    if (t.name === 'rename' && this.draft) { if (t.value.trim()) await this.#run(() => this.draft.update({ name: t.value.trim() })); return; }
    if (t.name === 'owner') { setActor(this, game.actors.get(t.value)); return this.render(); }
    if (t.name === 'newOwner' && b) { if (t.value) await this.#run(() => businessOp('owner', { id: b.id, ownerId: t.value })); return this.render(); }
    if (t.dataset.away && b) {
      await this.#run(() => businessOp('away', { id: b.id, actorId: t.dataset.away, away: !t.checked }));
      return this.render();
    }
    if (t.name === 'choice' && b) { await this.#run(() => businessOp('choice', { id: b.id, asset: t.dataset.asset, value: t.value })); return this.render(); }
    if (t.name === 'rename' && b) { if (t.value.trim()) await this.#run(() => businessOp('rename', { id: b.id, name: t.value.trim() })); return this.render(); }
    if (!t.name) return;
    if (t.type === 'checkbox') this.ui[t.name] = t.checked;
    else if (t.name === 'bonus' || t.name === 'npcs') this.ui[t.name] = Math.max(t.name === 'bonus' ? -99 : 0, Math.floor(Number(t.value) || 0));
    else this.ui[t.name] = t.value;
    if (['free', 'payer', 'skill', 'dedicate'].includes(t.name)) this.render();
  }

  /**
   * Ativo da Biblioteca solto na janela: escolhe o ativo e, com vitrine livre, pergunta se abre. Sem vaga, ele fica
   * escolhido para o próximo nível. O item não é copiado: os bônus continuam vindo do Toolkit.
   */
  async #onDropItem({ kind, name }) {
    if (kind !== 'ativo') return false;
    const warn = text => { ui.notifications.warn(text); return true; };
    const b = this.business;
    const a = ATIVOS.find(x => fold(x.name) === fold(name));
    if (!a) return warn(`${name} não está entre os ativos do Toolkit. O mestre pode cadastrar na janela Homebrew.`);
    if (!b) {
      if (a.level > 1 || a.needs.length) return warn(`${a.name} não pode ser o primeiro ativo.`);
      this.ui.asset = a.id;
      await this.render();
      return true;
    }
    if (!game.user?.isGM && !game.actors.get(b.ownerId)?.isOwner) return warn('Só o dono escolhe os ativos do negócio.');
    this.ui.sel = a.id;
    await this.render();
    if (has(b, a.id)) return warn(`O negócio já tem ${a.name}.`);
    const slots = freeSlots(b), up = levelUpCost(b);
    if (!slots && !up) return warn('Negócio no nível máximo, com todos os ativos escolhidos.');
    const check = canTakeAsset(b, a.id, { level: slots ? b.level : up.level });
    if (!check.ok) return warn(`${a.name}: ${check.reason}`);
    if (!slots) { ui.notifications.info(`${a.name} fica escolhido para o nível ${up.level}. Confira o custo no painel e clique em Subir de nível.`); return true; }
    const ok = await toolkitDialog().confirm({ window: { title: 'Negócios' }, content: `<p>Abrir ${escapeHtml(a.name)} na vitrine livre de ${escapeHtml(b.name)}?</p>`, rejectClose: false });
    if (ok) { await this.#run(() => businessOp('addAsset', { id: b.id, asset: a.id })); this.render(); }
    return true;
  }

  _onFirstRender() {
    installLibraryDrop(this, found => this.#onDropItem(found));
    this.element.addEventListener('change', ev => this.#onChange(ev));
    let timer = null;
    const refresh = doc => {
      const actor = doc?.documentName === 'Actor' ? doc : doc?.parent;
      if (actor && actor.id !== this.actor?.id && actor.type !== 'bases' && actor.id !== getStash()?.id) return;
      clearTimeout(timer); timer = setTimeout(() => this.rendered && this.render(), 150);
    };
    // PV e PM mudam o tempo todo no combate e esta janela não os mostra.
    for (const hook of ['updateActor', 'createItem', 'deleteItem']) this._hooks.push([hook, Hooks.on(hook, (doc, change) => { if (hook === 'updateActor' && onlyIgnored(change, COMBAT_PATHS)) return; refresh(doc); })]);
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Negócios:', error); ui.notifications.error(`Negócios: ${error.message}`); return null; }
  }

  get #free() { return !!(game.user?.isGM && this.ui.free); }

  /** Vitrine ou cartão de ativo; na janela Novo negócio, escolhe o primeiro ativo. */
  static #onAsset(event, target) {
    const key = !this.business ? 'asset' : 'sel';
    this.ui[key] = this.ui[key] === target.dataset.asset ? '' : target.dataset.asset;
    this.render();
  }

  static #onFilter(event, target) { this.ui.filter = target.dataset.value; this.render(); }

  static async #onCreate(event, target) {
    if (!this.ui.asset) return ui.notifications.info('Escolha o primeiro ativo.');
    target.disabled = true;
    const res = await this.#run(() => createBusiness({ actor: this.actor, draftId: this.draft?.id ?? null, name: this.draft?.name ?? this.ui.name, asset: this.ui.asset, payer: this.wallet, skill: this.ui.skill, bonus: this.ui.bonus, free: this.#free }));
    return this.#opened(res);
  }

  /** Abriu: a ficha do negócio toma o lugar desta janela. */
  async #opened(res) {
    if (!res?.ok) return this.render();
    await arrived(() => getBusiness(res.id));
    if (this.id !== 't20tk-negocios-nova') return this.render(); // o ator novo virou o lugar: a janela é a mesma
    await openNegocios({ actor: this.actor, id: res.id });
    return this.close();
  }

  static async #onFromBase(event, target) {
    target.disabled = true;
    const res = await this.#run(() => createBusiness({ actor: this.actor, draftId: this.draft?.id ?? null, name: this.draft?.name ?? '', asset: null, baseId: target.dataset.base }));
    return this.#opened(res);
  }

  static async #onLevelUp(event, target) {
    target.disabled = true;
    await this.#run(() => levelUpBusiness({ actor: this.actor, id: this.business.id, asset: target.dataset.asset, payer: this.wallet, skill: this.ui.skill, bonus: this.ui.bonus, free: this.#free }));
    this.render();
  }

  static async #onAddAsset(event, target) { await this.#run(() => businessOp('addAsset', { id: this.business.id, asset: target.dataset.asset })); this.render(); }
  static async #onRemoveAsset(event, target) { await this.#run(() => businessOp('removeAsset', { id: this.business.id, asset: target.dataset.asset })); this.render(); }

  static async #onIncome(event, target) {
    target.disabled = true;
    await this.#run(() => collectBusinessIncome({ actor: this.actor, id: this.business.id, dedicate: this.ui.dedicate, skill: this.ui.skill, bonus: this.ui.bonus, receiver: this.wallet }));
    this.render();
  }

  static async #onGamble(event, target) { target.disabled = true; await this.#run(() => gamble({ actor: this.actor, id: this.business.id, wallet: this.wallet })); this.render(); }

  static async #onRecruit(event, target) {
    target.disabled = true;
    await this.#run(() => businessOp('recruit', { id: this.business.id, npcs: this.ui.npcs, receiver: this.wallet }));
    this.render();
  }

  static async #onRemove() {
    const b = this.business;
    if (!b) return;
    const ok = await toolkitDialog().confirm({ window: { title: 'Negócios' }, content: `<p>Fechar ${escapeHtml(b.name)}? Os benefícios saem das fichas.</p>`, rejectClose: false });
    if (ok) await this.#run(() => businessOp('remove', { id: b.id }));
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

/** Ficha de um negócio. Sem `id`: o do personagem, senão o primeiro visível, senão a janela Novo negócio. */
export async function openNegocios({ actor = null, id = null, nova = false, draftId = null } = {}) {
  if (draftId) return openWindow('t20tk-negocios', game.actors.get(draftId), options => new NegociosApp({ actor: actingFor(actor), draftId, ...hostedWide(), ...options }), () => {});
  const me = actingFor(actor), list = getBusinesses();
  const b = nova ? null : id ? getBusiness(id) : list.find(x => x.ownerId === me?.id) ?? list[0] ?? null;
  if (id && !b) throw new Error('Negócio não encontrado.');
  const who = b ? actingFor(actor, [b.ownerId]) : me;
  return openWindow('t20tk-negocios', b && (businessActor(b.id) ?? b), options => new NegociosApp({ actor: who, placeId: b?.id ?? null, ...hostedWide(), ...options }), app => {
    if (who && who !== app.actor) setActor(app, who);
  });
}
