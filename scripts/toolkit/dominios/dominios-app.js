/**
 * Domínios — ficha do domínio e janela Novo domínio (Heróis de Arton, p. 314–327).
 * Uma aba por assunto (Figma): Turno (mapa, passos do turno e ações), Construções (lote e o que cabe nele), Tropas,
 * Batalhas e Místico (abre a ficha do domínio místico da mesma terra). O painel à direita traz o passo seguinte.
 * O mapa e o quadro da batalha estão em dominios-cena.js.
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { onlyIgnored, COMBAT_PATHS } from '../ui/live-refresh.js';
import { escapeHtml, fold } from '../core/t20.js';
import { libraryImg, libraryBlock, installLibraryDrop } from '../core/library-items.js';
import { toolFrame, onNavigate, onTheme, single, ico } from '../ui/frame.js';
import { placeHead, importButton, PLACE_ACTIONS, actingFor, ownerField, setActor, openWindow, arrived, draftOf, settleDraft, nameField } from '../lugares/ficha.js';
import { momentFlags } from '../momentos/momentos.js';
import { selectBox, settingRow, switchBox, unitField } from '../ui/ajustes.js';
import { hostedWide } from '../ui/shell-app.js';
import { sectionHead, disclosure, plural } from '../ui/components.js';
import { sceneHead, sideHead, kvList, stepper, chipFilter, pickCard, cardGrid, primary, button, segments, note } from '../ui/cenas.js';
import { formatTC, toTC, coinsOf, formatCoins } from '../core/wallet.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import {
  PAGE, CREATE_COST, CREATE_DC, LO, MAX_LEVEL, TERRENOS, CORTES, POPULARIDADES, CONSELHEIROS, CONSTRUCOES, ESTRUTURAS_UNICAS, DOMINIOS_PRONTOS, PIER, GRUPOS, UNIDADES, TAX_LABELS,
  terrenoOf, corteOf, construcaoOf, conselheiroOf, unidadeOf, eventoOf, has, canBuild, buildCost, buildDC, governCost, maxLevel, maxBuildings,
  fortification, actionsLeft, actionsPerTurn, actionMod, upkeepOf, armyPower, taxFormula, buildingIncome, domainBenefits,
  beneficiaryOf, commonBuildings, administrators, dominioProntoOf, canGrant, financeDC, boonsLeft, unitStats, eventDC, battleMods, canRecruit
} from './dominios-rules.js';
import {
  getDomains, getDomain, domainActor, domainOp, createDomain, domainAction, rollDomainSkill, actionBonus, coexistLevel, domainPeople, domainWho, canRule, domainCard, sculptorRegent
} from './dominios-actions.js';

import { mapHTML, powerBar, battleScale, versusHTML, unitNeeds, buildingIcon, UNIT_ICON, lo, dice } from './dominios-cena.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
const DROP_HINT = '<p class="t20tk-bz-note t20tk-cn-note">Também dá para arrastar uma construção do compêndio para esta janela.</p>';
const signed = v => `${v >= 0 ? '+' : '−'}${lo(Math.abs(v))}`;
const SKILL_NAMES = { nobr: 'Nobreza', guer: 'Guerra', enga: 'Enganação', reli: 'Religião', mist: 'Misticismo', inti: 'Intimidação', atua: 'Atuação', dipl: 'Diplomacia', sobr: 'Sobrevivência', intu: 'Intuição', inve: 'Investigação' };

export class DominiosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-dominios',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-negocios-app', 't20tk-dominios-app'],
    tag: 'section',
    window: { title: 'Domínio', icon: 'fa-solid fa-chess-king', resizable: true },
    position: { width: 1020, height: 840 },
    actions: {
      openTab: DominiosApp.#onTab, // "tab" é uma ação reservada do Foundry e não chega aqui
      lot: DominiosApp.#onLot,
      filter: DominiosApp.#onFilter,
      pickAct: DominiosApp.#onPickAct,
      pickUnit: DominiosApp.#onPickUnit,
      count: DominiosApp.#onCount,
      pickBattle: DominiosApp.#onPickBattle,
      create: single(DominiosApp.#onCreate),
      rollEvent: single(DominiosApp.#onEvent),
      taxes: single(DominiosApp.#onTaxes),
      endTurn: single(DominiosApp.#onEndTurn),
      act: single(DominiosApp.#onAct),
      build: single(DominiosApp.#onBuild),
      grant: single(DominiosApp.#onGrant),
      recruit: single(DominiosApp.#onRecruit),
      resolve: single(DominiosApp.#onResolve),
      battle: single(DominiosApp.#onBattle),
      dismiss: single(DominiosApp.#onDismiss),
      demolish: single(DominiosApp.#onDemolish),
      addAdvisor: single(DominiosApp.#onAdvisor),
      gmSave: single(DominiosApp.#onGmSave),
      removeDomain: single(DominiosApp.#onRemove),
      ...PLACE_ACTIONS,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: DominiosApp.#onOpenSheet
    }
  };

  constructor({ actor = null, placeId = null, draftId = null, tab = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = {
      id: placeId, draftId, payer: actor ? `actor:${actor.id}` : 'stash', bonus: 0, free: false,
      name: '', terrain: 'planicie', river: false, mystic: false, mysticElement: false, racial: false, coexistsWith: '',
      tax: 'medios', finance: 1, financeDir: 'toLO', levyCount: 1, unit: '', unitCount: 1, swapOut: '', swapIn: '', caravanDice: 1, helpers: 0,
      filter: 'ok', advisor: '', pronto: '', pier: '',
      tab: tab ?? 'turno', act: '', sel: '', battle: '', lastBattle: null
    };
    this._hooks = [];
  }

  /** O domínio desta ficha; null na janela Novo domínio. */
  get domain() { return this.ui.id ? getDomain(this.ui.id) : null; }
  get place() { return this.ui.id ? domainActor(this.ui.id) : this.draft; }
  get draft() { return draftOf(this); }
  get title() { return this.domain ? `Domínio: ${this.domain.name}` : 'Novo domínio'; }

  get wallet() {
    const [kind, id] = String(this.ui.payer).split(':');
    return kind === 'stash' ? { kind: 'stash' } : { kind: 'actor', id };
  }

  /** Quem rola os testes: o personagem aberto, se administrar o domínio; senão o próprio regente (para o mestre). */
  get roller() {
    const d = this.domain;
    if (!d) return this.actor;
    if (administrators(d).includes(this.actor?.id)) return this.actor;
    return game.user?.isGM ? game.actors.get(d.regentId) ?? this.actor : this.actor;
  }

  /** Os dois domínios da mesma terra: o comum e o místico (um deles pode faltar). */
  #lands(d) {
    const list = getDomains();
    return d.mystic
      ? { mystic: d, normal: list.find(x => x.id === d.coexistsWith) ?? null }
      : { normal: d, mystic: list.find(x => x.mystic && x.coexistsWith === d.id) ?? null };
  }

  #mine(d) { return canRule(d); }

  /** Abas do domínio aberto: [{ id, ico, label, to }] (`to`: domínio em que a aba abre). */
  #tabs(d) {
    if (!d) return [];
    if (!this.#mine(d)) return [{ id: 'turno', ico: 'castle', label: 'Domínio', to: d.id }];
    const { normal, mystic } = this.#lands(d);
    return [
      { id: 'turno', ico: 'clock', label: 'Turno', to: d.id },
      ...(normal ? [{ id: 'construcoes', ico: 'home', label: 'Construções', to: normal.id }, { id: 'tropas', ico: 'shield', label: 'Tropas', to: normal.id }] : []),
      { id: 'batalhas', ico: 'swords', label: 'Batalhas', to: d.id },
      ...(mystic ? [{ id: 'mistico', ico: 'wand', label: 'Místico', to: mystic.id }] : [])
    ];
  }

  /* ---------- render ---------- */

  /** Domínio apagado (ou que a pessoa não vê mais): a ficha fecha. */
  async render(...args) {
    const here = settleDraft(this, a => Object.assign(this.ui, { id: a.flags['t20-toolkit'].dominio?.id, sel: '', bonus: 0, free: false }));
    return !here || (this.ui.id && !this.domain) ? this.close() : super.render(...args);
  }

  async _renderHTML() {
    const d = this.domain;
    const tabs = this.#tabs(d);
    if (d && !tabs.some(t => t.id === this.ui.tab && t.to === d.id)) this.ui.tab = 'turno';
    const sel = construcaoOf(this.ui.sel);
    this.library = d && sel ? await libraryBlock('construcao', sel.name) : !d && this.ui.pronto ? await libraryBlock('dominio', dominioProntoOf(this.ui.pronto)?.name) : '';
    const view = !d ? this.#viewNew()
      : !this.#mine(d) ? this.#viewGuest(d)
        : ({ turno: () => this.#viewTurn(d), construcoes: () => this.#viewBuild(d), mistico: () => this.#viewBuild(d), tropas: () => this.#viewTroops(d), batalhas: () => this.#viewBattles(d) })[this.ui.tab]();
    const tabButton = t => `<button type="button" role="tab" data-action="openTab" data-tab="${t.id}" data-uuid="${escapeHtml(t.to)}" aria-pressed="${!!d && this.ui.tab === t.id}">${ico(t.ico)}${t.label}</button>`;
    return toolFrame({
      tool: 'dominios', extra: `t20tk-eng t20tk-negocios t20tk-dominios t20tk-mx t20tk-cn${d ? ` t20tk-dm-${this.ui.tab}` : ''}`, actor: d ? this.actor : false, place: placeHead(this.place, { editable: !!d && this.#mine(d) }), buttons: importButton(),
      eyebrow: !d ? (this.draft ? 'Novo domínio' : 'Domínios') : d.mystic ? 'Domínio místico' : 'Domínio', title: view.title, subtitle: d ? '' : escapeHtml(view.subtitle), chips: view.chips ?? [], stats: view.stats ?? []
    }, `<div class="t20tk-gr-split t20tk-ng-cols"><div class="t20tk-gr-col t20tk-ng-main" data-region="main-${d ? this.ui.tab : 'novo'}">${d ? `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${tabs.map(tabButton).join('')}</div><span class="t20tk-gr-tabsfill"></span></div>` : ''}<div class="t20tk-cn-body">${view.main}</div></div><aside class="t20tk-gr-side" data-region="side">${view.side}</aside></div>`);
  }

  /** "Regente: Fulano" ou, com conselho, os nomes de quem administra junto. */
  #rulers(d) {
    const others = d.council.map(id => game.actors.get(id)?.name).filter(Boolean);
    return others.length ? `Conselho: ${[this.#regentName(d), ...others].join(', ')}` : `Regente: ${this.#regentName(d)}`;
  }

  #regentName(d) { return game.actors.get(d.regentId)?.name ?? 'sem regente'; }
  #person(d) { return id => game.actors.get(beneficiaryOf(d, id))?.name ?? ''; }

  #map(d, options = {}) {
    const sculptor = sculptorRegent(d);
    return mapHTML(d, { person: this.#person(d), next: governCost(d, coexistLevel(d))?.level ?? null, extraLots: sculptor ? 1 : 0, upkeep: upkeepOf(d).total, ...options });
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

  #walletField(label = 'Dinheiro de / para') {
    const wallets = this.#wallets();
    return `<label class="t20tk-pl-field">${label} <select name="payer">${wallets.length ? wallets.map(([v, l]) => opt(v, l, v === this.ui.payer)).join('') : '<option value="">ninguém disponível</option>'}</select></label>`;
  }

  /** Ajudas de uma vez por turno marcadas para o próximo teste (Templo-Biblioteca de Tibar, Orquestra Vazia). */
  get #boons() { return this.domain ? boonsLeft(this.domain).map(c => c.id).filter(id => this.ui[`boon-${id}`]) : []; }
  #clearBoons() { for (const c of ESTRUTURAS_UNICAS) delete this.ui[`boon-${c.id}`]; }
  #boonChecks(d) {
    return boonsLeft(d).map(c => `<label class="t20tk-bz-check"><input type="checkbox" name="boon-${c.id}" ${this.ui[`boon-${c.id}`] ? 'checked' : ''}> ${escapeHtml(`${c.name}: ${c.boon.charAt(0).toLowerCase()}${c.boon.slice(1)} (uma vez por turno)`)}</label>`).join('');
  }

  /** Bônus extra e "sem custo" (mestre): valem para todos os testes da janela. */
  #adjust({ bonus = true, boons = bonus } = {}) {
    return `<div class="t20tk-cn-adjust">${bonus ? `<label class="t20tk-pl-field">Bônus extra nos testes <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label>` : ''}
      ${boons && this.domain ? this.#boonChecks(this.domain) : ''}
      ${game.user?.isGM ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo, sem teste e sem gastar ação (mestre)</label>` : ''}</div>`;
  }

  /** "Nobreza +9 contra CD 23", com o que entra na conta. */
  #testText(d, skill, dc, extra = 0) {
    const r = this.roller;
    if (!r) return `${SKILL_NAMES[skill] ?? skill} CD ${dc}`;
    const b = actionBonus(d, r, skill, extra);
    const value = Number(r.system?.pericias?.[skill]?.value) || 0;
    return `${SKILL_NAMES[skill] ?? skill} ${signed(value + b.total + Number(this.ui.bonus || 0))} contra CD ${dc}`;
  }

  /** Bônus que já entram no teste: corte, povo, turno e conselheiro. */
  #testRows(d, skill) {
    const adv = this.roller ? actionBonus(d, this.roller, skill).advisor : 0;
    return [...actionMod(d).parts.map(p => ({ ico: 'heart', label: p.name, value: signed(p.value), tone: p.value > 0 ? 'pos' : 'warn' })), adv ? { ico: 'crown', label: 'Conselheiro', value: signed(adv), tone: 'pos' } : null];
  }

  /* ---------- aba Turno ---------- */

  #viewTurn(d) {
    const tn = d.turn;
    const left = actionsLeft(d), total = actionsPerTurn(d);
    const eventDone = d.level < 3 || tn.eventDone;
    const steps = [
      { label: 'Evento', ico: 'dice', done: eventDone },
      { label: 'Impostos', ico: 'coins', done: tn.taxesDone },
      { label: `Ações ${total - left}/${total}`, ico: 'zap', done: !left },
      { label: 'Fim do turno', ico: 'check', done: false }
    ];
    const now = steps.findIndex(x => !x.done);
    const pop = POPULARIDADES[d.popularity];
    const main = `${stepper(steps.map((x, i) => ({ ...x, state: x.done ? 'done' : i === now ? 'now' : '' })), 'Passos do turno')}
      ${this.#map(d, { compact: true })}
      ${this.#actions(d, left, total)}
      ${tn.log.length ? disclosure('Registro do turno', `<ul class="t20tk-ba-list">${tn.log.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`) : ''}
      ${this.#benefits(d)}`;
    return {
      title: d.name, subtitle: 'O que o domínio tem, o que o ameaça e o que você pode fazer neste turno.',
      chips: [{ ico: 'crown', text: this.#rulers(d) }, { ico: d.mystic ? 'wand' : 'map', text: d.mystic ? 'Domínio místico' : terrenoOf(d.terrain).name }, { ico: 'clock', text: `Turno ${tn.n}` }],
      stats: [{ ico: 'up', label: 'Nível', value: String(d.level) },
        ...(d.mystic ? [] : [{ ico: 'heart', label: 'Povo', value: d.revolt ? 'Revolta' : pop.name, tone: d.revolt || pop.mod < 0 ? 'neg' : pop.mod > 0 ? 'pos' : undefined }]),
        { ico: 'coins', label: 'Tesouro', value: `${lo(d.treasury)} LO`, tone: 'gold' }, { ico: 'shield', label: 'Poder', value: lo(armyPower(d)) }],
      main, side: this.#turnSide(d)
    };
  }

  #actions(d, left, total) {
    const free = this.#free;
    const g = governCost(d, coexistLevel(d));
    const t = terrenoOf(d.terrain);
    const short = cost => Math.max(0, cost - d.treasury);
    const lots = Math.max(0, maxBuildings(d) - commonBuildings(d).length);
    const next = CORTES[CORTES.findIndex(c => c.id === d.corte) + 1];
    const canPay = cost => free || !short(cost);
    const lack = cost => (short(cost) ? `Faltam ${lo(short(cost))} LO no tesouro.` : '');
    const acts = [
      { go: d.mystic ? 'mistico' : 'construcoes', icon: 'hammer', label: 'Construir', value: 'em LO', text: plural(lots, 'lote livre', 'lotes livres', 'Sem lote livre'), side: `CD ${buildDC(d)}` },
      d.mystic ? null : { go: 'tropas', icon: 'swords', label: 'Recrutar', value: '1 a 6 LO', text: `Até ${plural(d.level, 'unidade', 'unidades')}` },
      d.mystic ? null : { id: 'festival', icon: 'star', label: 'Festival', value: '1 LO', text: 'Popularidade +1', skill: 'atua', dc: 20 + d.level, cost: 1, note: 'O LO é gasto mesmo se o teste falhar.' },
      { id: 'courtUp', icon: 'crown', label: 'Aumentar corte', value: '1 LO', text: next ? `De ${corteOf(d.corte).name.toLowerCase()} para ${next.name.toLowerCase()}` : 'A corte já é rica', skill: 'nobr', dc: 20, cost: 1, off: !next, note: next ? `Corte ${next.name.toLowerCase()}: manutenção de ${lo(next.upkeep)} LO por turno${next.advisors ? `, ${plural(next.advisors, 'conselheiro', 'conselheiros')}` : ''}${next.actions ? ' e mais uma ação' : ''}.` : '' },
      d.mystic ? null : { id: 'extort', icon: 'coins', label: 'Extorquir', value: 'grátis', text: `1d6+${d.level} LO, popularidade −1`, skill: 'inti', dc: 20 + d.level },
      d.mystic ? null : { id: 'levy', icon: 'users', label: 'Convocar', value: '1 LO', text: `1d6${has(d, 'a-guarda-de-karst') ? '+1' : ''} camponeses, popularidade −1`, cost: 1, note: 'Sem teste. Os camponeses ficam até o fim do turno.' },
      { id: 'finance', icon: 'refresh', label: 'Finanças', value: `T$ ${LO.toLocaleString('pt-BR')}`, text: 'Vira 1 LO, ou o inverso', skill: 'nobr', dc: financeDC(d),
        fields: `<div class="t20tk-loja-grid">${this.#walletField('Carteira')}<label class="t20tk-pl-field">Sentido <select name="financeDir">${opt('toLO', 'Tibares para LO', this.ui.financeDir === 'toLO')}${opt('toTibares', 'LO para tibares', this.ui.financeDir === 'toTibares')}</select></label><label class="t20tk-pl-field">Quantos LO <input type="number" name="finance" min="1" step="1" value="${this.ui.finance}"></label></div>` },
      { id: 'govern', icon: 'up', label: 'Governar', value: g ? `${g.cost} LO` : '', tone: g && short(g.cost) ? 'warn' : 'gold', skill: 'nobr', dc: g?.dc ?? 0, cost: g?.cost ?? 0, extra: g?.bathBonus ?? 0, off: !g || (d.turn.governed && !free),
        text: !g ? `Nível máximo para ${t.name.toLowerCase()}` : d.turn.governed ? 'Já tentou neste turno' : short(g.cost) ? `Nível ${g.level}: faltam ${lo(short(g.cost))} LO` : `Sobe para o nível ${g.level}`,
        note: `Uma vez por turno; o LO é gasto mesmo se falhar.${g?.bathBonus ? ' Banhos públicos: +5, já na conta.' : ''}` },
      corteOf(d.corte).advisors && d.advisors.length ? { id: 'courtSwap', icon: 'user', label: 'Trocar conselheiro', value: 'grátis', text: 'Sai um, entra outro', skill: 'nobr', dc: 20,
        fields: `<div class="t20tk-loja-grid"><label class="t20tk-pl-field">Sai <select name="swapOut">${d.advisors.map(a => opt(a, conselheiroOf(a).name, a === this.ui.swapOut)).join('')}</select></label><label class="t20tk-pl-field">Entra <select name="swapIn">${CONSELHEIROS.filter(c => !d.advisors.includes(c.id)).map(c => opt(c.id, `${c.name} (${SKILL_NAMES[c.skill]})`, c.id === this.ui.swapIn)).join('')}</select></label></div>` } : null,
      d.corte !== 'inexistente' ? { id: 'courtDown', icon: 'minus', label: 'Diminuir corte', value: 'grátis', text: `De ${corteOf(d.corte).name.toLowerCase()} para ${CORTES[CORTES.findIndex(c => c.id === d.corte) - 1].name.toLowerCase()}`, skill: 'nobr', dc: 20 } : null,
      has(d, 'caravancara') ? { id: 'caravan', icon: 'backpack', label: 'Caravana', value: 'até 1d4 LO por nível', text: d.caravan ? 'Já há uma na estrada' : 'Volta nos próximos impostos', off: !!d.caravan, note: 'Sem teste agora. O regente testa Nobreza quando ela volta.',
        fields: `<label class="t20tk-pl-field">Dados (até ${d.level}) <input type="number" name="caravanDice" min="1" max="${d.level}" step="1" value="${this.ui.caravanDice}"></label>` } : null
    ].filter(Boolean);
    const chosen = acts.find(x => x.id && x.id === this.ui.act) ?? null;
    const cards = acts.map(x => pickCard({
      icon: x.icon, name: x.label, value: x.value, valueTone: x.tone ?? 'gold', text: x.text, side: x.side ?? (x.skill && x.dc ? `CD ${x.dc}` : ''),
      selected: !!x.id && x.id === chosen?.id, data: x.go ? { 'data-action': 'openTab', 'data-tab': x.go } : { 'data-action': 'pickAct', 'data-value': x.id }
    }));
    const blocked = chosen && (chosen.off || (!left && !free) || !canPay(chosen.cost ?? 0));
    const why = chosen && !chosen.off ? (!left && !free ? 'Sem ações neste turno.' : !canPay(chosen.cost ?? 0) ? lack(chosen.cost) : '') : '';
    const detail = chosen ? `<div class="t20tk-dm-act"><p><b>${escapeHtml(chosen.label)}</b><span>${escapeHtml([chosen.skill ? (chosen.dc ? this.#testText(d, chosen.skill, chosen.dc, chosen.extra ?? 0) : '') : 'Sem teste', chosen.cost ? `${lo(chosen.cost)} LO` : ''].filter(Boolean).join(' · '))}</span></p>
      ${chosen.note ? note(chosen.note) : ''}${chosen.fields ?? ''}${why ? note(why, 'warn') : ''}
      ${button({ icon: chosen.icon, text: 'Fazer', disabled: blocked, data: { 'data-action': 'act', 'data-act': chosen.id } })}</div>` : '';
    return `${sceneHead('zap', 'Ações do turno', left ? `${left === 1 ? 'resta' : 'restam'} ${left} de ${total}` : 'nenhuma ação sobrando')}
      ${this.roller ? '' : note('Abra pela ficha do regente para rolar os testes.', 'warn')}
      ${cardGrid(cards, 4)}${detail}${this.#adjust()}`;
  }

  #turnSide(d) {
    const tn = d.turn;
    const gm = !!game.user?.isGM;
    const fort = fortification(d);
    const power = armyPower(d) + Number(this.ui.helpers || 0);
    const eventDone = d.level < 3 || tn.eventDone;
    const events = d.events.map(e => {
      const ev = eventoOf(e.id);
      const dismiss = gm ? button({ icon: 'x', text: 'Tirar', data: { 'data-action': 'dismiss', 'data-key': e.key } }) : '';
      const text = `<p class="t20tk-cn-callout" data-tone="warn">${ico(ev.battle ? 'skull' : 'alert')}<span><b>${escapeHtml(ev.name)}.</b> ${escapeHtml(ev.text)}</span></p>`;
      if (ev.battle) {
        const m = battleMods({ power, enemyPower: e.power, fort });
        const extra = Math.max(0, power - e.power);
        const sum = m.enemyBonus ? `${signed(m.enemyBonus)} em Guerra para eles; você tem ${signed(m.regentBonus)}` : `${signed(m.regentBonus)} em Guerra: ${lo(extra)} de Poder e ${fort} de Fortificação`;
        return `${text}<div class="t20tk-dm-duel"><span data-tone="pos"><small>Você</small><b>Poder ${lo(power)}</b></span><span data-tone="neg"><small>${escapeHtml(ev.name)}</small><b>Poder ${lo(e.power)}</b></span></div>
          <p class="t20tk-cn-sum" data-tone="${m.enemyBonus > m.regentBonus ? 'warn' : 'pos'}">${escapeHtml(sum)}</p>
          ${button({ icon: 'swords', text: `Enfrentar${e.id === 'bandidos' ? ' (gasta 1 ação)' : ''}`, data: { 'data-action': 'openTab', 'data-tab': 'batalhas' } })}${dismiss}`;
      }
      return `${text}<div class="t20tk-gr-pair">${(ev.skills ?? []).map(k => button({ icon: 'dice', text: `${SKILL_NAMES[k]} CD ${eventDC(d.level)}`, disabled: !actionsLeft(d) && !this.#free, data: { 'data-action': 'resolve', 'data-key': e.key, 'data-skill': k } })).join('')}${dismiss}</div>`;
    }).join('');
    const quiet = d.level < 3 ? 'Domínios de nível 1 ou 2 não têm eventos.' : tn.eventDone ? 'Nada em aberto neste turno.' : 'Role o d% para saber o que acontece neste turno.';
    const up = upkeepOf(d);
    const incomes = buildingIncome(d);
    const taxes = tn.taxesDone
      ? kvList([{ label: 'Em caixa', value: `${lo(d.treasury)} LO`, tone: 'gold' }, { label: 'Entrou neste turno', value: `${signed(tn.income)} LO`, tone: tn.income >= 0 ? 'pos' : 'neg' }, { label: 'Manutenção paga', value: `−${lo(tn.upkeep)} LO` }])
      : `${kvList([{ label: 'Em caixa', value: `${lo(d.treasury)} LO`, tone: 'gold' }, d.mystic ? { label: 'Rende', value: `${taxFormula(d)} LO` } : null, ...incomes.map(b => ({ label: b.name, value: `${dice(b.formula)} LO` })), { label: 'Manutenção', value: `−${lo(up.total)} LO`, tone: up.total > d.treasury ? 'warn' : '' }])}
        ${d.mystic ? '' : `<label class="t20tk-pl-field">Impostos <select name="tax">${Object.entries(TAX_LABELS).map(([k, l]) => opt(k, `${l}: ${dice(taxFormula(d, k))} LO${k === 'baixos' ? ', popularidade +1' : k === 'altos' ? ', popularidade −1' : ''}`, k === this.ui.tax)).join('')}</select></label>`}
        ${has(d, 'filial-do-presunto') ? note('Filial do Presunto: cada 1 ou 2 nos dados dos impostos rola de novo, uma vez por dado.') : has(d, 'a-torre-de-loras') ? note('A Torre de Loras: cada 1 nos dados dos impostos rola de novo, uma vez por dado.') : ''}
        ${has(d, PIER.id) ? `<label class="t20tk-pl-field">Píer dos Piratas <select name="pier">${opt('', 'não apostar', !this.ui.pier)}${administrators(d).map(id => game.actors.get(id)).filter(a => a?.isOwner).map(a => opt(a.id, `${a.name} testa Jogatina`, a.id === this.ui.pier)).join('')}</select></label>${note(`Gasta ${PIER.cost} LO. Jogatina CD ${PIER.dc}: se passar, entram ${PIER.gain} LO.`)}` : ''}
        ${note(`Corte sem manutenção cai uma categoria (−5 nas ações neste turno); tropa sem manutenção é perdida.${d.caravan ? ` Caravana na estrada (${d.caravan.dice}d4): o regente testa Nobreza CD ${20 + d.caravan.dice}.` : ''}`)}`;
    const end = { icon: 'check', text: 'Encerrar turno', data: { 'data-action': 'endTurn' } };
    const step = !eventDone ? { icon: 'dice', text: 'Rolar evento (d%)', data: { 'data-action': 'rollEvent' } }
      : !tn.taxesDone ? { icon: 'coins', text: 'Cobrar impostos e pagar manutenção', data: { 'data-action': 'taxes' } } : null;
    return `${sideHead('bell', 'Evento do turno')}${events || note(quiet)}
      ${sideHead('coins', 'Tesouro')}${taxes}
      ${d.mystic ? '' : this.#people(d)}
      ${this.#court(d)}
      ${this.#manage(d)}
      <div class="t20tk-cn-foot">${step ? `${button({ ...end, text: 'Encerrar turno agora' })}${primary(step)}` : primary(end)}</div>`;
  }

  #people(d) {
    const pop = POPULARIDADES[d.popularity];
    return `${sideHead('heart', 'Popularidade')}
      <div class="t20tk-dm-pop">${segments(POPULARIDADES.length, d.popularity + 1, { tone: d.revolt || pop.mod < 0 ? 'neg' : pop.mod > 0 ? 'pos' : 'accent', label: `${pop.name}, ${d.popularity + 1} de ${POPULARIDADES.length}` })}<p><span>Odiado</span><span>Adorado</span></p>
      <b>${d.revolt ? 'Revolta! Sem impostos até acalmar o povo' : `${pop.name}: ${pop.mod ? `${signed(pop.mod)} nos testes` : 'sem bônus nem penalidade'}`}</b></div>`;
  }

  #court(d) {
    const c = corteOf(d.corte);
    const slots = c.advisors - d.advisors.length;
    const mod = actionMod(d);
    return `${sideHead('crown', 'Corte')}
      ${kvList([{ label: 'Categoria', value: c.name }, { label: 'Manutenção', value: `${lo(c.upkeep)} LO por turno` }, ...d.advisors.map(a => ({ label: conselheiroOf(a).name, value: SKILL_NAMES[conselheiroOf(a).skill] })),
        { label: 'Nos testes de domínio', value: signed(mod.total), tone: mod.total > 0 ? 'pos' : mod.total < 0 ? 'warn' : '' }])}
      ${mod.parts.length > 1 ? note(mod.parts.map(p => `${p.name} ${signed(p.value)}`).join(', ')) : ''}
      ${slots > 0 && this.#mine(d) ? `<label class="t20tk-pl-field">Novo conselheiro (${plural(slots, 'vaga', 'vagas')}) <select name="advisor">${opt('', '— escolha —', !this.ui.advisor)}${CONSELHEIROS.filter(x => !d.advisors.includes(x.id)).map(x => opt(x.id, `${x.name} (${SKILL_NAMES[x.skill]})`, x.id === this.ui.advisor)).join('')}</select></label>${button({ icon: 'plus', text: 'Conselheiro', data: { 'data-action': 'addAdvisor' } })}` : ''}`;
  }

  /** Para o mestre: regente, ajustes livres e o fim do domínio. */
  #manage(d) {
    return game.user?.isGM ? disclosure('Ajustes do mestre', this.#renderGm(d)) : '';
  }

  #benefits(d) {
    const ids = domainPeople(d);
    const list = (items, cls = '') => (items.length ? `<ul class="t20tk-ba-list${cls}">${items.map(x => `<li><b>${escapeHtml(x.name)}</b>: ${escapeHtml(x.text)}</li>`).join('')}</ul>` : '');
    const blocks = ids.map(id => game.actors.get(id)).filter(Boolean).map(a => {
      const ben = domainBenefits(d, domainWho(a));
      return ben.sources.length || ben.reminders.length ? `<h4>${escapeHtml(a.name)}</h4>${list(ben.sources)}${list(ben.reminders, ' is-reminders')}` : '';
    }).join('');
    return blocks ? disclosure('Benefícios na ficha', `${blocks}${note('Os números já estão na ficha, no efeito "Estruturas" (com bases e negócios, cada bônus vale o maior, sem somar). Os lembretes são à mão.')}`) : '';
  }

  /** Quem não é o regente vê o mapa, o povo e a corte, sem botões. */
  #viewGuest(d) {
    return {
      title: d.name, subtitle: `${this.#rulers(d)}.`,
      stats: [{ ico: 'up', label: 'Nível', value: String(d.level) }, { ico: 'coins', label: 'Tesouro', value: `${lo(d.treasury)} LO`, tone: 'gold' }, { ico: 'shield', label: 'Poder', value: lo(armyPower(d)) }],
      main: `${this.#map(d, { mine: false })}${this.#benefits(d)}`, side: `${d.mystic ? '' : this.#people(d)}${this.#court(d)}`
    };
  }

  /* ---------- abas Construções e Místico ---------- */

  #viewBuild(d) {
    const sculptor = sculptorRegent(d);
    const max = maxBuildings(d) + (sculptor ? 1 : 0);
    const groups = Object.entries(GRUPOS).filter(([k]) => !d.mystic || ['mist', 'reli'].includes(k));
    let filter = this.ui.filter;
    const gm = !!game.user?.isGM;
    if (!['ok', 'all', ...(gm ? ['unicas'] : [])].includes(filter) && !groups.some(([k]) => k === filter)) filter = this.ui.filter = 'ok';
    const rows = CONSTRUCOES.filter(c => groups.some(([k]) => k === c.skill) && !has(d, c.id)).map(c => {
      const check = canBuild(d, c.id, sculptor);
      const cost = buildCost(c, sculptor, d);
      return { c, check, cost, short: Math.max(0, cost - d.treasury) };
    });
    const shown = rows.filter(x => (filter === 'ok' ? x.check.ok && (!x.short || this.#free) : filter === 'all' || x.c.skill === filter));
    const cards = filter === 'unicas' ? ESTRUTURAS_UNICAS.filter(c => !has(d, c.id)).map(c => pickCard({
      icon: buildingIcon(c), img: libraryImg('construcao', c.name), name: c.name, value: 'única', text: c.short, selected: this.ui.sel === c.id, data: { 'data-action': 'lot', 'data-building': c.id }
    })) : shown.map(({ c, check, cost, short }) => pickCard({
      icon: buildingIcon(c), img: libraryImg('construcao', c.name), name: c.name, value: `${cost} LO`, valueTone: short ? 'warn' : 'gold', text: c.short, locked: !check.ok, selected: this.ui.sel === c.id,
      warn: !check.ok ? check.reason : short ? `Faltam ${lo(short)} LO no tesouro` : c.homebrew ? 'Homebrew do mestre' : '', data: { 'data-action': 'lot', 'data-building': c.id }
    }));
    const { normal } = this.#lands(d);
    const potential = d.mystic ? this.#potential(d, normal) : '';
    const main = `${potential}${this.#map(d, { select: true, sel: this.ui.sel, garrison: false })}
      ${filter === 'unicas' ? sceneHead('star', 'Estruturas únicas', 'recompensas de aventura, sem custo nem lote') : sceneHead('hammer', 'O que cabe neste lote', d.mystic ? 'só Misticismo e Religião' : 'pelo tesouro e pelos requisitos')}
      ${chipFilter('filter', [['ok', 'Posso construir'], ['all', 'Todas'], ...groups, ...(gm ? [['unicas', 'Únicas (mestre)']] : [])], filter, 'Mostrar')}
      ${cards.length ? cardGrid(cards) : `<p class="t20tk-bz-empty">${filter === 'ok' ? (commonBuildings(d).length >= max ? 'Todos os lotes estão ocupados. Governar abre mais três.' : 'Nada cabe no tesouro agora. Veja em Todas o que falta.') : filter === 'unicas' ? 'O domínio já tem todas.' : 'Nada a mostrar.'}</p>`}${DROP_HINT}`;
    const level = maxLevel(d, coexistLevel(d));
    return d.mystic ? {
      title: 'Domínio místico', subtitle: `${d.name}. ${normal ? `Divide a terra com ${normal.name}. ` : ''}Regente: ${this.#regentName(d)}.`,
      stats: [{ ico: 'up', label: 'Nível', value: `${d.level}/${level}` }, { ico: 'mana', label: 'PM do regente', value: `+${d.level ** 2}` }], main,
      side: `${this.#mysticSide(d, normal, level)}${this.#buildSide(d, sculptor)}`
    } : {
      title: 'Construções', subtitle: `${d.name}. Escolha um lote no mapa e veja o que dá para erguer com o tesouro que você tem.`,
      stats: [{ ico: 'home', label: 'Erguidas', value: `${commonBuildings(d).length}/${max}` }, { ico: 'coins', label: 'Tesouro', value: `${lo(d.treasury)} LO`, tone: 'gold' }], main, side: this.#buildSide(d, sculptor)
    };
  }

  #potential(d, normal) {
    const t = terrenoOf(d.terrain);
    const total = t.potential + (d.mysticElement ? 1 : 0);
    const used = normal?.level ?? 0;
    return `<section class="t20tk-dm-potential"><header><b>Potencial mágico da terra</b><span>${total}</span></header>
      <span class="t20tk-cn-segs" role="img" aria-label="Potencial ${total}: ${used} do domínio comum e ${d.level} do místico">${Array.from({ length: total }, (_, i) => `<i${i < used ? ' class="is-other"' : i < used + d.level ? ' class="is-on"' : ''}></i>`).join('')}</span>
      <p>${normal ? `<span>${escapeHtml(normal.name)} usa ${used}</span>` : ''}<span>${escapeHtml(d.name)} usa ${d.level}</span></p></section>`;
  }

  #mysticSide(d, normal, level) {
    const t = terrenoOf(d.terrain);
    return `${sideHead('sun', 'Neste domínio')}
      ${kvList([{ label: 'PM extra do regente', value: `+${d.level ** 2} (nível²)`, tone: 'pos' }, { label: 'Rende por turno', value: `${d.level} LO`, tone: 'gold' }, { label: 'Tesouro', value: `${lo(d.treasury)} LO`, tone: 'gold' }, { label: `Corte ${corteOf(d.corte).name.toLowerCase()}`, value: `−${lo(corteOf(d.corte).upkeep)} LO por turno` }])}
      ${note('Sem impostos e sem popularidade.')}
      ${sideHead('up', 'Nível máximo')}
      ${kvList([{ label: t.name, value: t.potential }, d.mysticElement ? { label: 'Elemento místico', value: '+1' } : null, normal ? { label: `${normal.name} na mesma terra`, value: `−${normal.level}` } : null, { label: 'Máximo', value: `nível ${level}` }])}`;
  }

  /** Por que não dá para erguer agora ('' se dá). */
  #buildWhy(d, c, sculptor = sculptorRegent(d)) {
    const check = canBuild(d, c.id, sculptor);
    const short = Math.max(0, buildCost(c, sculptor, d) - d.treasury);
    return !check.ok ? check.reason : this.#free ? '' : short ? `Faltam ${lo(short)} LO no tesouro.` : !actionsLeft(d) ? 'Sem ações neste turno.' : '';
  }

  /** Estrutura única ainda fora do domínio: só o mestre entrega. */
  #uniqueSide(d, c) {
    const gm = !!game.user?.isGM;
    return `${sideHead(buildingIcon(c), c.name)}<p class="t20tk-cn-lead">${escapeHtml(c.short)}</p>
      ${kvList([{ ico: 'star', label: 'Estrutura única', value: 'sem custo nem teste', tone: 'gold' }, { ico: 'user', label: 'Vem com', value: c.partner }, { ico: 'book2', label: 'Guerra Artoniana', value: `p. ${c.page}` }])}
      ${this.library}
      ${note('Não ocupa lote nem entra no sorteio de construções destruídas.')}
      <div class="t20tk-cn-foot">${primary({ icon: 'plus', text: 'Conceder ao domínio', disabled: !gm || !canGrant(d, c.id).ok, data: { 'data-action': 'grant', 'data-building': c.id } })}</div>`;
  }

  /** Painel da construção escolhida: a que já existe (escolhas, quem recebe) ou a que se quer erguer (custo, teste, o que muda). */
  #buildSide(d, sculptor) {
    const c = construcaoOf(this.ui.sel);
    if (!c) return `${sideHead('hammer', 'Escolha uma construção')}${note('Clique num cartão para ver custo, teste e o que muda, ou num lote do mapa para ver o que já existe.')}${this.#adjust()}`;
    if (has(d, c.id)) return this.#ownedSide(d, c);
    if (c.unique) return this.#uniqueSide(d, c);
    const cost = buildCost(c, sculptor, d);
    const free = this.#free;
    const after = { ...d, buildings: [...d.buildings, c.id] };
    const incomeOf = (x, id) => buildingIncome(x).find(b => b.id === id)?.formula ?? null;
    const changes = [
      ...['fazenda', 'feira', 'madeireira', 'mina', 'porto', c.id].filter((id, i, l) => l.indexOf(id) === i && incomeOf(d, id) !== incomeOf(after, id))
        .map(id => ({ label: construcaoOf(id).name, value: incomeOf(d, id) ? `${dice(incomeOf(d, id))} → ${dice(incomeOf(after, id))} LO` : `${dice(incomeOf(after, id))} LO por turno` })),
      fortification(after) !== fortification(d) ? { label: 'Fortificação', value: `+${fortification(d)} → +${fortification(after)}`, tone: 'pos' } : null,
      c.recruit ? { label: 'Passa a recrutar', value: unidadeOf(c.recruit).name } : null,
      { label: 'Tesouro', value: free ? 'sem custo' : `${lo(d.treasury)} → ${lo(d.treasury - cost)} LO`, tone: !free && cost > d.treasury ? 'warn' : '' }
    ];
    const pre = [...c.needs.map(n => construcaoOf(n)?.name), ...(c.terrain ? [c.terrain.map(x => terrenoOf(x).name).join(' ou ')] : [])].filter(Boolean).join(', ');
    const why = this.#buildWhy(d, c, sculptor);
    return `${sideHead(buildingIcon(c), c.name)}
      ${kvList([{ ico: 'coins', label: 'Custo', value: `${cost} LO`, tone: 'gold' }, { ico: 'dice', label: 'Teste', value: `${SKILL_NAMES[c.skill]} CD ${buildDC(d)}` }, ...this.#testRows(d, c.skill), pre ? { ico: 'link', label: 'Precisa de', value: pre } : null])}
      <div class="t20tk-cn-box"><b>O que muda</b><p>${escapeHtml(c.reminder ?? `${c.short}.`)}</p>${kvList(changes)}</div>
      ${this.library}
      ${why ? note(why, 'warn') : free ? '' : note(`Gasta 1 ação. Se o teste falhar, os ${cost} LO são gastos mesmo assim.`, 'warn')}
      ${this.#adjust()}
      <div class="t20tk-cn-foot">${primary({ icon: 'hammer', text: `Construir ${c.name.toLowerCase()} (${cost} LO)`, disabled: !!why, data: { 'data-action': 'build', 'data-building': c.id } })}</div>`;
  }

  #ownedSide(d, c) {
    const gm = !!game.user?.isGM;
    const people = [...new Set([d.regentId, ...getGroup().members])].map(id => game.actors.get(id)).filter(Boolean);
    const who = game.actors.get(beneficiaryOf(d, c.id));
    const formula = buildingIncome(d).find(b => b.id === c.id)?.formula;
    const u = c.recruit ? unidadeOf(c.recruit) : null;
    return `${sideHead(buildingIcon(c), c.name)}<p class="t20tk-cn-lead">${escapeHtml(c.short)}</p>
      ${kvList([c.unique ? { label: 'Estrutura única', value: `Guerra Artoniana, p. ${c.page}` } : { label: 'Grupo', value: SKILL_NAMES[c.skill] }, formula ? { label: 'Rende por turno', value: `${dice(formula)} LO`, tone: 'gold' } : null, u ? { label: u.name, value: `${d.units[u.id] ?? 0} em serviço` } : null, c.council ? { label: 'Vale para', value: 'todos os que administram' } : gm || c.unique ? null : { label: 'Vale para', value: who?.name ?? '—' }])}
      ${c.reminder ? note(c.reminder) : ''}
      ${this.library}
      ${c.choice ? `<label class="t20tk-pl-field">Benefício <select name="choice" data-building="${c.id}">${Object.entries(c.choice).map(([k, l]) => opt(k, l, (d.choices[c.id] ?? Object.keys(c.choice)[0]) === k)).join('')}</select></label>` : ''}
      ${gm && !c.unique ? `<label class="t20tk-pl-field">Vale para <select name="assign" data-building="${c.id}">${people.map(p => opt(p.id, p.id === d.regentId ? `${p.name} (regente)` : p.name, who?.id === p.id)).join('')}</select></label>${note('Regra opcional "Domínios e o Grupo": cada construção vale para um personagem só.')}` : ''}
      ${u ? button({ icon: 'plus', text: `Recrutar ${u.name.toLowerCase()}`, data: { 'data-action': 'pickUnit', 'data-value': u.id } }) : ''}
      ${gm ? button({ icon: 'trash', text: 'Tirar do domínio', tone: 'danger', data: { 'data-action': 'demolish', 'data-building': c.id } }) : ''}`;
  }

  /* ---------- aba Tropas ---------- */

  /** O inimigo mais forte à espera de batalha: { key, name, power, leader, id } ou null. */
  #foes(d) { return d.events.filter(e => eventoOf(e.id).battle).map(e => ({ ...e, name: eventoOf(e.id).name })).sort((a, b) => b.power - a.power); }

  #viewTroops(d) {
    const left = actionsLeft(d), free = this.#free;
    const can = UNIDADES.filter(u => u.building && has(d, u.building));
    if (!can.some(u => u.id === this.ui.unit)) this.ui.unit = can[0]?.id ?? '';
    this.ui.unitCount = Math.max(1, Math.min(d.level, this.ui.unitCount));
    const count = Object.values(d.units).reduce((a, n) => a + n, 0);
    const upkeep = upkeepOf(d).units.reduce((a, u) => a + u.count * u.each, 0);
    const line = ({ id }) => { const u = unitStats(d, id); return `Poder ${lo(u.power)} · Defesa ${u.defense} · dano ${u.damage} · ${u.move}`; };
    const cards = UNIDADES.filter(u => u.building).map(u => {
      const open = has(d, u.building);
      const n = d.units[u.id] ?? 0;
      const missing = open ? [] : unitNeeds(d, u.id);
      const chosen = this.ui.unit === u.id;
      const heads = Array.from({ length: Math.min(n, 8) }, () => ico('user')).join('');
      return `<article class="t20tk-dm-unit${open ? '' : ' is-locked'}${chosen ? ' is-selected' : ''}"><span class="t20tk-dm-banner" aria-hidden="true">${ico(UNIT_ICON[u.id])}</span>
        <div><header><b>${escapeHtml(u.name)}</b><em>${u.cost} LO</em></header><p>${escapeHtml(line(u))}</p>
        ${open ? `<p class="t20tk-dm-heads"><span aria-hidden="true">${heads}</span><b>${n} em serviço</b></p><footer><span>Manutenção ${lo(unitStats(d, u.id).upkeep)} LO</span>${chosen ? '' : button({ icon: 'plus', text: 'Recrutar', data: { 'data-action': 'pickUnit', 'data-value': u.id } })}</footer>`
    : `<p class="t20tk-dm-needs">${ico('lock')}Precisa de ${escapeHtml(missing.map(c => c.name).join(' e '))} (${missing.reduce((a, c) => a + buildCost(c, false, d), 0)} LO)</p><footer>${button({ icon: 'hammer', text: 'Ver em Construções', data: { 'data-action': 'lot', 'data-building': missing[0]?.id ?? u.building } })}</footer>`}</div></article>`;
    }).join('');
    const peasants = d.units.camponeses ?? 0;
    const levyOff = (!left || d.treasury < 1) && !free;
    const main = `${powerBar(d, this.#foes(d)[0] ?? null)}
      ${sceneHead('swords', 'Tropas', `até ${d.level} por ação`)}
      <div class="t20tk-dm-units">${cards}</div>
      <div class="t20tk-dm-act t20tk-dm-peasants">${ico('users')}<p><b>Camponeses</b><span>1 LO por 1d6${has(d, 'a-guarda-de-karst') ? '+1' : ''} unidades de Poder 0,5 (Defesa ${unitStats(d, 'camponeses').defense}, dano ${unitStats(d, 'camponeses').damage}), até o fim do turno. Popularidade −1.${peasants ? ` ${plural(peasants, 'convocada', 'convocadas')} agora.` : ''}</span></p>${button({ icon: 'users', text: 'Convocar', disabled: levyOff, data: { 'data-action': 'act', 'data-act': 'levy' } })}</div>`;
    return {
      title: 'Tropas', subtitle: `${d.name}. Quem defende o domínio, quanto poder soma e o que falta para recrutar mais.`,
      stats: [{ ico: 'users', label: 'Tropas', value: String(count) }, { ico: 'coins', label: 'Manutenção', value: `${lo(upkeep)} LO`, tone: 'gold' }], main, side: this.#recruitSide(d, left, free, upkeep)
    };
  }

  #recruitSide(d, left, free, upkeep) {
    const about = `${sideHead('map', 'Em aventuras')}${note(`Cada unidade é um capanga de 10 membros, usada numa cena. Leve até ${d.level}. Não contam no limite de parceiros.`)}`;
    const u = unidadeOf(this.ui.unit);
    if (!u) return `${sideHead('swords', 'Recrutar')}${note('Construa campo de treinamento, canil, esconderijo, pista de arquearia, pista de justa ou torre de guarnição para recrutar.')}${about}`;
    const n = this.ui.unitCount;
    const check = canRecruit(d, u.id, n);
    const cost = check.cost ?? u.cost * n;
    const power = armyPower(d);
    const why = !check.ok ? check.reason : free ? '' : cost > d.treasury ? `Faltam ${lo(cost - d.treasury)} LO no tesouro.` : !left ? 'Sem ações neste turno.' : '';
    return `${sideHead('swords', `Recrutar ${u.name.toLowerCase()}`)}
      <div class="t20tk-dm-count" role="group" aria-label="Quantas"><span>Quantas</span>${Array.from({ length: Math.max(1, d.level) }, (_, i) => `<button type="button" data-action="count" data-value="${i + 1}" aria-pressed="${n === i + 1}">${i + 1}</button>`).join('')}</div>
      ${kvList([{ label: 'Poder', value: `${lo(power)} → ${lo(power + u.power * n)}`, tone: 'pos' }, { label: 'Tesouro', value: free ? 'sem custo' : `${lo(d.treasury)} → ${lo(d.treasury - cost)} LO`, tone: 'gold' }, { label: 'Manutenção das tropas', value: `${lo(upkeep)} → ${lo(upkeep + unitStats(d, u.id).upkeep * n)} LO` }])}
      ${u.note ? note(u.note) : ''}
      ${why ? note(why, 'warn') : free ? '' : note(left === 1 ? 'Gasta a sua última ação deste turno.' : 'Gasta 1 ação. Sem teste.', left === 1 ? 'warn' : '')}
      ${about}
      ${game.user?.isGM ? this.#adjust({ bonus: false }) : ''}
      <div class="t20tk-cn-foot">${primary({ icon: 'plus', text: `Recrutar ${n} ${u.name.toLowerCase()} (${cost} LO)`, disabled: !!why, data: { 'data-action': 'recruit' } })}</div>`;
  }

  /* ---------- aba Batalhas ---------- */

  #viewBattles(d) {
    const foes = this.#foes(d);
    const foe = foes.find(e => e.key === this.ui.battle) ?? foes[0] ?? null;
    const fort = fortification(d);
    const helpers = Number(this.ui.helpers || 0);
    const power = armyPower(d) + helpers;
    const stats = [{ ico: 'swords', label: 'Seu poder', value: lo(power) }, { ico: 'shield', label: 'Fortificação', value: `+${fort}` }];
    const last = this.ui.lastBattle?.id === d.id ? this.ui.lastBattle : null;
    if (!foe) return {
      title: 'Batalhas', subtitle: `${d.name}. Batalha simplificada: teste oposto de Guerra contra o líder inimigo.`, stats,
      main: `${last ? battleScale(last) : `<p class="t20tk-bz-empty">Nenhum inimigo à vista. Invasores, saqueadores e bandidos vêm dos eventos do turno, a partir do nível 3.</p>${battleScale()}`}`,
      side: `${sideHead('swords', 'Como funciona')}${note('Quem tem mais Poder soma a diferença ao teste de Guerra. O regente soma também a Fortificação.')}`
    };
    const m = battleMods({ power, enemyPower: foe.power, fort });
    const r = this.roller;
    const war = (Number(r?.system?.pericias?.guer?.value) || 0);
    const bonus = Number(this.ui.bonus || 0);
    const regent = game.actors.get(d.regentId);
    const extra = Math.max(0, power - foe.power);
    const d20 = v => `1d20 ${v < 0 ? '−' : '+'} ${lo(Math.abs(v))}`;
    const mine = d20(war + bonus + m.regentBonus), theirs = d20(Number(foe.leader || 0) + m.enemyBonus);
    const spends = foe.id === 'bandidos';
    const off = spends && !actionsLeft(d) && !this.#free;
    const main = `${foes.length > 1 ? chipFilter('pickBattle', foes.map(e => [e.key, `${e.name}, Poder ${lo(e.power)}`]), foe.key, 'Inimigo') : ''}
      ${versusHTML(
    { name: d.name, sub: `Regente: ${regent?.name ?? '—'}`, power: lo(power), img: regent?.img ?? '', units: UNIDADES.filter(u => d.units[u.id]).map(u => `${u.name} × ${d.units[u.id]}`), roll: mine, parts: [`Guerra ${signed(war)}`, `Poder a mais ${signed(extra)}`, `Fortificação +${fort}`, bonus ? `Extra ${signed(bonus)}` : ''].filter(Boolean).join(' · ') },
    { name: foe.name, sub: 'O líder deles testa Guerra', power: lo(foe.power), units: [], roll: theirs, parts: `Líder ${signed(Number(foe.leader || 0))} · Poder a mais ${signed(m.enemyBonus)}` })}
      ${battleScale(last)}`;
    return {
      title: 'Batalhas', subtitle: `${d.name} contra ${foe.name.toLowerCase()}. Teste oposto de Guerra contra o líder deles${spends ? '; gasta 1 ação' : ''}.`, stats, main,
      side: `${sideHead('swords', 'Rolagem')}
        ${kvList([{ ico: 'dice', label: 'Seu teste', value: mine }, { ico: 'skull', label: 'Teste do inimigo', value: theirs }])}
        <label class="t20tk-pl-field">Poder de quem ajuda <input type="number" name="helpers" min="0" step="1" value="${this.ui.helpers}"></label>
        ${note('Cada aliado soma Poder: iniciante 1, veterano 2, campeão 5, lenda 10.')}
        ${this.#adjust({ boons: false })}
        ${r ? '' : note('Abra pela ficha do regente para rolar o teste.', 'warn')}${off ? note('Sem ações neste turno.', 'warn') : ''}
        ${game.user?.isGM ? button({ icon: 'x', text: 'Tirar este evento', data: { 'data-action': 'dismiss', 'data-key': foe.key } }) : ''}
        <div class="t20tk-cn-foot">${primary({ icon: 'dice', text: 'Rolar Guerra', disabled: off || !r, data: { 'data-action': 'battle', 'data-key': foe.key } })}</div>`
    };
  }

  #renderGm(d) {
    const domains = getDomains().filter(x => !x.mystic && x.id !== d.id);
    return `<section class="t20tk-dm-gm">
      <p class="t20tk-bz-note">Para domínios conquistados, eventos jogados como aventura ou correções. Nada muda até clicar em Salvar.</p>
      <div class="t20tk-aj-list">
        ${settingRow({ icon: 'crown', label: 'Quem governa', control: `<select name="gm-regent" aria-label="Regente">${game.actors.has(d.regentId) ? '' : opt('', '— escolha —', true)}${[...game.actors].filter(a => a.type === 'character').map(a => opt(a.id, a.name, a.id === d.regentId)).join('')}</select>` })}
        ${settingRow({ icon: 'users', label: 'Conselho', help: 'Quem governa junto com o regente: abre a ficha, rola os testes e recebe o que vale para todos os administradores.', wide: true, control: `<span class="t20tk-wz-chips">${[...new Set([...d.council, ...groupMembers().map(m => m.id)])].filter(id => id !== d.regentId).map(id => game.actors.get(id)).filter(Boolean).map(a => `<label class="t20tk-bz-check"><input type="checkbox" name="gm-council" value="${escapeHtml(a.id)}" ${d.council.includes(a.id) ? 'checked' : ''}> ${escapeHtml(a.name)}</label>`).join('') || 'Ninguém mais no grupo.'}</span>` })}
        ${settingRow({ icon: 'up', label: 'Nível do domínio', control: unitField({ name: 'gm-level', value: d.level, min: 0, max: MAX_LEVEL, label: 'Nível' }) })}
        ${settingRow({ icon: 'coins', label: 'Tesouro', help: '1 LO (lingote de ouro) vale T$ 1.000.', control: unitField({ name: 'gm-treasury', value: d.treasury, step: 0.25, unit: 'LO', label: 'Tesouro em LO' }) })}
        ${settingRow({ icon: 'home', label: 'Corte', control: selectBox({ name: 'gm-corte', label: 'Corte', value: d.corte, options: CORTES.map(c => [c.id, c.name]) }) })}
        ${d.mystic ? '' : settingRow({ icon: 'heart', label: 'Popularidade', help: 'O que o povo acha de quem governa.', control: selectBox({ name: 'gm-popularity', label: 'Popularidade', value: d.popularity, options: POPULARIDADES.map((p, i) => [i, p.name]) }) })}
        ${settingRow({ icon: 'map', label: 'Terreno', control: selectBox({ name: 'gm-terrain', label: 'Terreno', value: d.terrain, options: TERRENOS.map(x => [x.id, x.name]) }) })}
        ${d.mystic ? settingRow({ icon: 'link', label: 'Divide a terra com', control: selectBox({ name: 'gm-coexists', label: 'Divide a terra com', value: d.coexistsWith ?? '', options: [['', 'ninguém'], ...domains.map(x => [x.id, x.name])] }) }) : ''}
        ${settingRow({ icon: 'map', label: 'Tem rio ou mar', help: 'O nível máximo sobe em 1.', control: switchBox({ name: 'gm-river', on: d.river, label: 'Rio ou mar' }) })}
        ${settingRow({ icon: 'users', label: 'O povo é da raça daquele terreno', help: 'Floresta e subterrâneo podem chegar ao nível 6.', control: switchBox({ name: 'gm-racial', on: d.racial, label: 'Raça ligada ao terreno' }) })}
        ${settingRow({ icon: 'mana', label: 'Tem um elemento místico', help: 'O potencial mágico sobe em 1.', control: switchBox({ name: 'gm-element', on: d.mysticElement, label: 'Elemento místico' }) })}
        ${d.mystic ? '' : settingRow({ icon: 'flame', label: 'O povo está em revolta', control: switchBox({ name: 'gm-revolt', on: d.revolt, label: 'Revolta' }) })}
      </div>
      <div class="t20tk-gr-pair">${button({ icon: 'save', text: 'Salvar', data: { 'data-action': 'gmSave' } })}${button({ icon: 'trash', text: 'Remover', tone: 'danger', data: { 'data-action': 'removeDomain' } })}</div>
    </section>`;
  }

  #viewNew() {
    const regent = ownerField(this, 'Regente'); // sem personagem ainda, já escolhe o primeiro
    const a = this.actor;
    const gm = !!game.user?.isGM;
    const can = !!a && (gm || a.isOwner) && a.type === 'character';
    const domains = getDomains().filter(x => !x.mystic);
    const t = terrenoOf(this.ui.terrain);
    const ready = this.#free ? dominioProntoOf(this.ui.pronto) : null;
    const main = `<section class="t20tk-fab-section">${sectionHead('castle', 'Terra e regente')}
      <p class="t20tk-bz-note">Primeiro, terras virgens (conquistadas numa aventura). Depois, uma ação de domínio, ${formatTC(toTC(CREATE_COST))} e Nobreza CD ${CREATE_DC}: domínio de nível 1, corte inexistente, popularidade tolerada, sem tesouro nem construções. O dinheiro é gasto mesmo se falhar.</p>
      <div class="t20tk-loja-grid">
        ${gm ? `<label class="t20tk-pl-field">Domínio pronto de aventura (mestre) <select name="pronto">${opt('', 'nenhum', !ready)}${DOMINIOS_PRONTOS.map(x => opt(x.id, `${x.name} (${x.source})`, x.id === ready?.id)).join('')}</select></label>` : ''}
        ${regent}
        ${nameField(this, 'Nome', 'Ex.: Baronato de Pedravale')}
        <label class="t20tk-pl-field">Terreno <select name="terrain">${TERRENOS.map(x => opt(x.id, `${x.name} (nível até ${x.max}, potencial ${x.potential})`, x.id === this.ui.terrain)).join('')}</select></label>
        ${this.#walletField('Quem paga')}
        <label class="t20tk-pl-field">Bônus no teste <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label>
      </div>
      <div class="t20tk-wz-chips">
        <label class="t20tk-bz-check"><input type="checkbox" name="river" ${this.ui.river ? 'checked' : ''}> Rio ou mar</label>
        ${t.racial ? `<label class="t20tk-bz-check"><input type="checkbox" name="racial" ${this.ui.racial ? 'checked' : ''}> Regente de ${escapeHtml(t.racialNote)} (até nível ${t.racial})</label>` : ''}
        <label class="t20tk-bz-check"><input type="checkbox" name="mystic" ${this.ui.mystic ? 'checked' : ''}> Domínio místico (para quem tem a habilidade Magias)</label>
        ${this.ui.mystic ? `<label class="t20tk-bz-check"><input type="checkbox" name="mysticElement" ${this.ui.mysticElement ? 'checked' : ''}> Elemento místico (+1 potencial)</label>
          <label class="t20tk-pl-field">Divide a terra com <select name="coexistsWith">${opt('', 'ninguém', !this.ui.coexistsWith)}${domains.map(x => opt(x.id, x.name, x.id === this.ui.coexistsWith)).join('')}</select></label>` : ''}
        ${gm ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo e sem teste (mestre: domínio conquistado)</label>` : ''}
      </div>
      ${this.ui.mystic ? `<p class="t20tk-bz-note">Místico: sem impostos (rende 1 LO por nível), sem popularidade, só construções de Misticismo e Religião; o regente ganha PM igual ao nível² do domínio. Nível máximo = potencial mágico${this.ui.coexistsWith ? ' menos o nível do domínio normal da mesma terra' : ''}.</p>` : ''}
    </section>
`;
    return {
      title: 'Novo domínio', subtitle: `Terras, corte, construções e tropas de um regente, turno a turno (${PAGE}).`, main,
      side: `${sideHead('castle', 'Para fundar')}
        ${kvList([{ ico: 'crown', label: 'Regente', value: a?.name ?? 'escolha' }, { ico: 'coins', label: 'Custo', value: this.#free ? 'sem custo' : formatTC(toTC(CREATE_COST)), tone: 'gold' }, { ico: 'dice', label: 'Teste', value: this.#free ? 'sem teste' : `Nobreza CD ${CREATE_DC}` }, { ico: 'up', label: 'Nível máximo', value: this.ui.mystic ? `potencial ${t.potential + (this.ui.mysticElement ? 1 : 0)}` : `${Math.min(MAX_LEVEL, (this.ui.racial && t.racial ? t.racial : t.max) + (this.ui.river ? 1 : 0))}` }])}
        ${this.#free ? '' : note('O dinheiro é gasto mesmo se o teste falhar.', 'warn')}
        ${ready ? `<div class="t20tk-cn-box"><b>${escapeHtml(ready.name)}</b><p>${escapeHtml(ready.note)}</p>${kvList([{ label: 'Nível', value: ready.level }, { label: 'Corte', value: corteOf(ready.corte).name }, { label: 'Popularidade', value: POPULARIDADES[ready.popularity].name }, { label: 'Tesouro', value: `${ready.treasury} LO` }, ready.council ? { label: 'Conselho', value: groupMembers().map(m => m.name).join(', ') || 'só o regente' } : null])}</div>${this.library}` : ''}
        <div class="t20tk-cn-foot">${primary({ icon: 'castle', text: 'Criar o domínio', disabled: !can, data: { 'data-action': 'create' } })}</div>`
    };
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  async #onChange(ev) {
    const t = ev.target;
    const d = this.domain;
    if (t.name === 'rename' && d) { if (t.value.trim()) await this.#run(() => domainOp('rename', { id: d.id, name: t.value.trim() })); return this.render(); }
    if (t.name === 'rename' && this.draft) { if (t.value.trim()) await this.#run(() => this.draft.update({ name: t.value.trim() })); return; }
    if (t.name === 'owner') { setActor(this, game.actors.get(t.value)); return this.render(); }
    if (t.name === 'choice' && d) { await this.#run(() => domainOp('choice', { id: d.id, building: t.dataset.building, value: t.value })); return; }
    if (t.name === 'assign' && d) { await this.#run(() => domainOp('assign', { id: d.id, building: t.dataset.building, actorId: t.value })); return; }
    if (!t.name || t.name.startsWith('gm-')) return;
    if (t.name === 'pronto') return this.#pickReady(t.value);
    if (t.type === 'checkbox') this.ui[t.name] = t.checked;
    else if (['bonus', 'finance', 'unitCount', 'caravanDice', 'helpers'].includes(t.name)) this.ui[t.name] = Math.floor(Number(t.value) || 0);
    else this.ui[t.name] = t.value;
    if (['free', 'payer', 'mystic', 'mysticElement', 'racial', 'river', 'terrain', 'helpers', 'bonus'].includes(t.name)) this.render();
  }

  /** Preenche a janela com um domínio de aventura (ou volta ao domínio comum). */
  async #pickReady(id) {
    const ready = dominioProntoOf(id);
    this.ui.pronto = ready?.id ?? '';
    if (ready) {
      Object.assign(this.ui, { free: true, name: ready.name, terrain: ready.terrain, river: ready.river, mystic: false, racial: false });
      if (this.draft) await this.#run(() => this.draft.update({ name: ready.name }));
    }
    this.render();
  }

  /** Item da Biblioteca solto na janela: escolhe a opção e pergunta antes de gastar. O item não é copiado. */
  async #onDropItem({ kind, name }) {
    const warn = text => { ui.notifications.warn(text); return true; };
    const d = this.domain, gm = !!game.user?.isGM;
    if (kind === 'dominio' && !d) {
      const ready = DOMINIOS_PRONTOS.find(x => fold(x.name) === fold(name));
      if (!ready) return false;
      if (!gm) return warn('Só o mestre entrega um domínio pronto.');
      await this.#pickReady(ready.id);
      return true;
    }
    if (kind !== 'construcao') return false;
    if (!d) return warn('Crie o domínio primeiro; depois solte a construção na ficha dele.');
    if (!this.#mine(d)) return warn('Só quem administra o domínio constrói nele.');
    const c = [...CONSTRUCOES, ...ESTRUTURAS_UNICAS].find(x => fold(x.name) === fold(name));
    if (!c) return warn(`${name} não está entre as construções do Toolkit. O mestre pode cadastrar na janela Homebrew.`);
    Object.assign(this.ui, { sel: c.id, tab: d.mystic ? 'mistico' : 'construcoes' });
    await this.render();
    if (has(d, c.id)) return warn(`O domínio já tem ${c.name}.`);
    if (c.unique) {
      if (!gm) return warn(`${c.name} é uma estrutura única: só o mestre concede.`);
      if (await this.#confirm(`Conceder ${c.name} a ${d.name}? Sem custo, sem teste e sem ocupar lote.`)) await this.#grant(c);
      return true;
    }
    const why = this.#buildWhy(d, c);
    if (why) return warn(`${c.name}: ${why}`);
    const price = this.#free ? 'Sem custo nem teste.' : `Custa ${lo(buildCost(c, sculptorRegent(d), d))} LO e 1 ação, com ${this.#testText(d, c.skill, buildDC(d))}. Se o teste falhar, o LO é gasto mesmo assim.`;
    if (await this.#confirm(`Construir ${c.name} em ${d.name}? ${price}`)) await this.#build(c);
    return true;
  }

  #confirm(text) { return toolkitDialog().confirm({ window: { title: 'Domínios' }, content: `<p>${escapeHtml(text)}</p>`, rejectClose: false }); }

  _onFirstRender() {
    installLibraryDrop(this, found => this.#onDropItem(found));
    this.element.addEventListener('change', ev => this.#onChange(ev));
    let timer = null;
    const refresh = doc => {
      const actor = doc?.documentName === 'Actor' ? doc : doc?.parent;
      if (actor && actor.id !== this.actor?.id && !(this.domain && administrators(this.domain).includes(actor.id)) && actor.id !== getStash()?.id) return;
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
    catch (error) { console.error('[T20 Toolkit] Domínios:', error); ui.notifications.error(`Domínios: ${error.message}`); return null; }
  }

  get #free() { return !!(game.user?.isGM && this.ui.free); }

  #need() {
    const r = this.roller;
    if (!r && !this.#free) throw new Error('Abra pela ficha do regente para rolar o teste.');
    return r;
  }

  static #onTab(event, target) {
    const tab = target.dataset.tab;
    const to = target.dataset.uuid || this.#tabs(this.domain).find(t => t.id === tab)?.to || this.domain?.id;
    // Aba do outro domínio da mesma terra: abre a ficha dele.
    if (to !== this.domain?.id) return openDominios({ actor: this.actor, id: to, tab });
    this.ui.tab = tab;
    this.render();
  }

  /** Lote do mapa ou cartão de construção; nas outras abas, leva para o mapa das construções. */
  static #onLot(event, target) {
    const d = this.domain;
    this.ui.sel = target.dataset.building ?? '';
    const c = construcaoOf(this.ui.sel);
    if (c && this.ui.tab !== 'construcoes' && this.ui.tab !== 'mistico') this.ui.filter = canBuild(d, c.id).ok ? 'ok' : c.skill;
    this.ui.tab = d.mystic ? 'mistico' : 'construcoes';
    this.render();
  }

  static #onFilter(event, target) { this.ui.filter = target.dataset.value; this.render(); }
  static #onPickAct(event, target) { this.ui.act = this.ui.act === target.dataset.value ? '' : target.dataset.value; this.render(); }
  static #onPickUnit(event, target) { this.ui.unit = target.dataset.value; this.ui.tab = 'tropas'; this.render(); }
  static #onCount(event, target) { this.ui.unitCount = Number(target.dataset.value) || 1; this.render(); }
  static #onPickBattle(event, target) { this.ui.battle = target.dataset.value; this.render(); }

  static async #onCreate(event, target) {
    target.disabled = true;
    const u = this.ui;
    const res = await this.#run(() => createDomain({ actor: this.actor, draftId: this.draft?.id ?? null, name: this.draft?.name ?? u.name, terrain: u.terrain, river: u.river, mystic: u.mystic, mysticElement: u.mysticElement, racial: u.racial, coexistsWith: u.coexistsWith || null, payer: this.wallet, bonus: u.bonus, free: this.#free, pronto: u.pronto || null }));
    if (!res?.ok) return this.render();
    await arrived(() => getDomain(res.id));
    if (this.id !== 't20tk-dominios-nova') return this.render(); // o ator novo virou o lugar: a janela é a mesma
    await openDominios({ actor: this.actor, id: res.id });
    await this.close();
  }

  static async #onEvent(event, target) {
    target.disabled = true;
    const d = this.domain;
    const res = await this.#run(async () => {
      const r = await new Roll('1d100').evaluate();
      await r.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this.roller }), flavor: `Evento — ${d.name}` });
      return domainOp('event', { id: d.id, roll: r.total });
    });
    if (res?.event) await domainCard(this.roller, { tone: ['nenhum', 'regalia'].includes(res.event) ? 'success' : 'warning', title: `${d.name}: ${res.name}`, rows: [['Rolagem', `${res.raw}${res.mod ? ` ${signed(res.mod)} (construções)` : ''}`]], note: [eventoOf(res.event).text, ...res.effects].join(' ') });
    this.render();
  }

  static async #onTaxes(event, target) {
    target.disabled = true;
    const d = this.domain;
    const res = await this.#run(async () => {
      let caravanTest = null;
      if (d.caravan) caravanTest = (await rollDomainSkill(this.#need(), { skill: 'nobr', dc: 20 + d.caravan.dice, bonus: 0, title: `${d.name}: caravana` })).total;
      const gambler = has(d, PIER.id) ? game.actors.get(this.ui.pier) : null;
      const pierTest = gambler ? (await rollDomainSkill(gambler, { skill: 'joga', dc: PIER.dc, title: `${d.name}: Píer dos Piratas` })).total : null;
      return domainOp('taxes', { id: d.id, level: this.ui.tax, caravanTest, pierTest });
    });
    if (res) this.ui.pier = '';
    if (res) await domainCard(this.roller, { tone: 'success', title: `${d.name}: impostos`, rows: [...res.lines.map(l => [l.name, `${signed(l.value)} LO`]), ...res.upkeep.map(u => [`Manutenção: ${u.name}`, `−${u.value} LO`]), ['Tesouro', `${res.treasury} LO`]] });
    this.render();
  }

  static async #onEndTurn() {
    const d = this.domain;
    const ok = await toolkitDialog().confirm({ window: { title: 'Domínios' }, content: `<p>Encerrar o turno ${d.turn.n} de ${escapeHtml(d.name)}?</p>`, rejectClose: false });
    if (!ok) return;
    const res = await this.#run(() => domainOp('endTurn', { id: d.id }));
    if (res) await domainCard(this.roller, { tone: 'info', title: `${d.name}: fim do turno`, note: res.effects.join('. ') || 'Nada pendente.' });
    this.render();
  }

  static async #onAct(event, target) {
    const d = this.domain;
    const act = target.dataset.act;
    const free = this.#free;
    const bonus = this.ui.bonus;
    target.disabled = true;
    const res = await this.#run(async () => {
      const actor = this.#need();
      const base = { actor, id: d.id, free, bonus, boons: this.#boons };
      switch (act) {
        case 'govern': { const g = governCost(d, coexistLevel(d)); return domainAction({ ...base, op: 'govern', skill: 'nobr', dc: g.dc, extra: g.bathBonus, title: `governar (nível ${g.level})` }); }
        case 'courtUp': return domainAction({ ...base, op: 'court', payload: { mode: 'up' }, skill: 'nobr', dc: 20, title: 'aumentar corte' });
        case 'courtDown': return domainAction({ ...base, op: 'court', payload: { mode: 'down' }, skill: 'nobr', dc: 20, title: 'diminuir corte' });
        case 'courtSwap': return domainAction({ ...base, op: 'court', payload: { mode: 'swap', replace: this.ui.swapOut || d.advisors[0], advisor: this.ui.swapIn || null }, skill: 'nobr', dc: 20, title: 'trocar conselheiro' });
        case 'festival': return domainAction({ ...base, op: 'festival', skill: 'atua', dc: 20 + d.level, title: 'festival' });
        case 'extort': return domainAction({ ...base, op: 'extort', skill: 'inti', dc: 20 + d.level, title: 'extorquir' });
        case 'finance': return domainAction({ ...base, op: 'finance', payload: { direction: this.ui.financeDir, amount: this.ui.finance, wallet: this.wallet }, skill: 'nobr', dc: financeDC(d), title: 'finanças' });
        case 'levy': return domainOp('levy', { id: d.id, free });
        case 'caravan': return domainOp('caravan', { id: d.id, dice: this.ui.caravanDice, free });
      }
      return null;
    });
    if (res) this.#clearBoons();
    if (res) {
      const label = target.closest('.t20tk-dm-act')?.querySelector('b')?.textContent ?? 'Ação';
      const rows = [['Custo', res.cost ? `${res.cost} LO` : ''], ['Ganho', res.gain ? `${res.gain} LO` : ''], ['Unidades', res.units ? String(res.units) : ''], ['Nível', res.level ? String(res.level) : '']];
      await domainCard(this.roller, { tone: res.ok ? 'success' : 'warning', title: `${d.name}: ${label}`, subtitle: res.ok ? 'feito' : 'o teste falhou', rows });
    }
    this.render();
  }

  static async #onBuild(event, target) {
    target.disabled = true;
    await this.#build(construcaoOf(target.dataset.building));
  }

  static async #onGrant(event, target) {
    target.disabled = true;
    await this.#grant(construcaoOf(target.dataset.building));
  }

  async #grant(c) {
    const d = this.domain;
    const res = await this.#run(() => domainOp('grant', { id: d.id, building: c.id }));
    if (res) await domainCard(this.roller, { tone: 'success', title: `${d.name}: ${c.name}`, subtitle: 'estrutura única', rows: [['Benefício', c.short]] });
    this.render();
  }

  async #build(c) {
    const d = this.domain;
    const res = await this.#run(() => domainAction({ actor: this.#need(), id: d.id, op: 'build', payload: { building: c.id }, skill: c.skill, dc: buildDC(d), bonus: this.ui.bonus, title: `construir ${c.name.toLowerCase()}`, free: this.#free, boons: this.#boons }));
    if (res) this.#clearBoons();
    if (res) await domainCard(this.roller, { tone: res.ok ? 'success' : 'warning', title: res.ok ? `${d.name}: ${c.name}` : `${d.name}: a obra não saiu`, rows: [['Custo', `${res.cost} LO`], ['Benefício', c.short]] });
    if (res?.ok) this.ui.sel = c.id;
    this.render();
  }

  static async #onRecruit(event, target) {
    target.disabled = true;
    const d = this.domain;
    const res = await this.#run(() => domainOp('recruit', { id: d.id, unit: this.ui.unit, count: this.ui.unitCount, free: this.#free }));
    if (res) await domainCard(this.roller, { tone: 'success', title: `${d.name}: ${unidadeOf(this.ui.unit).name} recrutados`, rows: [['Custo', `${res.cost} LO`], ['Agora', String(res.units)]] });
    this.render();
  }

  static async #onResolve(event, target) {
    const d = this.domain;
    const e = d.events.find(x => x.key === target.dataset.key);
    target.disabled = true;
    const res = await this.#run(() => domainAction({ actor: this.#need(), id: d.id, op: 'resolve', payload: { key: e.key }, skill: target.dataset.skill, dc: eventDC(d.level), bonus: this.ui.bonus, title: eventoOf(e.id).name.toLowerCase(), free: this.#free, boons: this.#boons }));
    if (res) this.#clearBoons();
    if (res) await domainCard(this.roller, { tone: res.ok ? 'success' : 'warning', title: `${d.name}: ${eventoOf(e.id).name}`, subtitle: res.ok ? 'resolvido' : 'continua (o teste falhou)' });
    this.render();
  }

  static async #onBattle(event, target) {
    const d = this.domain;
    const e = d.events.find(x => x.key === target.dataset.key);
    target.disabled = true;
    const res = await this.#run(async () => {
      const r = await rollDomainSkill(this.#need(), { skill: 'guer', dc: 0, bonus: this.ui.bonus, title: `${d.name}: batalha (${eventoOf(e.id).name})` });
      return domainOp('battle', { id: d.id, key: e.key, regentTest: r.total, helpers: this.ui.helpers, free: this.#free });
    });
    if (res) this.ui.lastBattle = { id: d.id, name: res.name, regent: res.regent, enemy: res.enemy, text: [res.text, res.effects.length ? `${res.effects.join(', ')}.` : ''].join(' ') };
    if (res) await domainCard(this.roller, { ...(res.tier === 3 ? { flags: momentFlags({ tipo: 'vitoria', titulo: res.name, linha: d.name, nota: res.text, img: domainActor(d.id)?.img ?? '' }) } : {}), tone: res.win ? 'success' : 'error', title: `${d.name}: ${res.name}`, rows: [['Regente', String(res.regent)], ['Inimigo', String(res.enemy)], ['Poder', `${res.power} × ${res.enemyPower}`]], note: [res.text, ...res.effects].join(' ') });
    this.render();
  }

  static async #onDismiss(event, target) { await this.#run(() => domainOp('dismiss', { id: this.domain.id, key: target.dataset.key })); this.render(); }
  static async #onDemolish(event, target) { await this.#run(() => domainOp('demolish', { id: this.domain.id, building: target.dataset.building })); this.render(); }

  static async #onAdvisor() {
    if (!this.ui.advisor) return ui.notifications.info('Escolha o conselheiro.');
    await this.#run(() => domainOp('advisor', { id: this.domain.id, advisor: this.ui.advisor }));
    this.ui.advisor = '';
    this.render();
  }

  static async #onGmSave() {
    const d = this.domain;
    const el = this.element;
    const v = n => el.querySelector(`[name="gm-${n}"]`);
    const data = {
      level: Number(v('level')?.value), treasury: Number(v('treasury')?.value), corte: v('corte')?.value, terrain: v('terrain')?.value,
      river: !!v('river')?.checked, racial: !!v('racial')?.checked, mysticElement: !!v('element')?.checked
    };
    data.council = [...el.querySelectorAll('[name="gm-council"]:checked')].map(x => x.value);
    if (v('regent')?.value) data.regentId = v('regent').value;
    if (v('popularity')) data.popularity = Number(v('popularity').value);
    if (v('revolt')) data.revolt = !!v('revolt').checked;
    if (v('coexists')) data.coexistsWith = v('coexists').value || null;
    if (data.corte !== d.corte) data.advisors = d.advisors.slice(0, corteOf(data.corte).advisors);
    await this.#run(() => domainOp('patch', { id: d.id, data }));
    this.render();
  }

  static async #onRemove() {
    const d = this.domain;
    if (!d) return;
    const ok = await toolkitDialog().confirm({ window: { title: 'Domínios' }, content: `<p>Apagar ${escapeHtml(d.name)}? Os benefícios saem das fichas.</p>`, rejectClose: false });
    if (ok) await this.#run(() => domainOp('remove', { id: d.id }));
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

/** Ficha de um domínio. Sem `id`: o do personagem, senão o primeiro visível, senão a janela Novo domínio. */
export async function openDominios({ actor = null, id = null, nova = false, tab = null, draftId = null } = {}) {
  if (draftId) return openWindow('t20tk-dominios', game.actors.get(draftId), options => new DominiosApp({ actor: actingFor(actor), draftId, ...hostedWide(), ...options }), () => {});
  const me = actingFor(actor), list = getDomains();
  const d = nova ? null : id ? getDomain(id) : list.find(x => x.regentId === me?.id) ?? list.find(x => administrators(x).includes(me?.id)) ?? list[0] ?? null;
  if (id && !d) throw new Error('Domínio não encontrado.');
  const who = d ? actingFor(actor, administrators(d)) : me;
  return openWindow('t20tk-dominios', d && (domainActor(d.id) ?? d), options => new DominiosApp({ actor: who, placeId: d?.id ?? null, tab, ...hostedWide(), ...options }), app => {
    if (who && who !== app.actor) setActor(app, who);
    if (tab) app.ui.tab = tab;
  });
}
