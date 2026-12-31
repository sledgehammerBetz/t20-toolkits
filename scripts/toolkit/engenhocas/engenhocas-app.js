/**
 * Engenhocas — janela do Toolkit (feita do zero na 0.6.0).
 * Bancada: engenhocas da ficha (ativar, consertar, novo dia, desmontar).
 * Oficina: fabricar engenhocas a partir das magias dos compêndios.
 * Aparatos: instalar e remover aparatos (Heróis de Arton).
 * Gambiarras (Aprimorar Bugiganga) e acoplar: no painel da engenhoca que está na mesa.
 */
import { watchActor } from '../ui/live-refresh.js';
import { signed } from '../core/util.js';
import { enrichDescription } from '../ui/enrich.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { SPELL_SCHOOLS, escapeHtml, fold } from '../core/t20.js';
import { getSpellCatalog } from '../core/spells/spell-catalog.js';
import { filterSpells, filterOptions, EMPTY_FILTERS } from '../core/spells/spell-filter.js';
import { spellFilterPanel, bindSpellFilterPanel, viaTags } from '../ui/spell-filter-panel.js';
import { toolFrame, onNavigate, onTheme, single, ico, bindRoleButtons } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { sceneHead, sideHead, kvList, pickCard, cardGrid, primary, button, note } from '../ui/cenas.js';
import { t20Label, spellFace, schoolLine, spellGroup, spellWhy, spellRow, spellCard, statusBox } from '../ui/escolas.js';
import { coinsOf, totalTC, toTC, formatTC } from '../core/wallet.js';
import { APARATOS, APARATO_BY_ID, CRAFTABLE_TYPES, craftCheck, activationDC, aparatoDC, aparatoBlocker, engenhocaState, needsReset } from './engenhocas-rules.js';
import { actorInventor, actorEngenhocas, craftEngenhoca, activateEngenhoca, repairEngenhoca, resetEngenhoca, newDay, newScene, dismantleEngenhoca, installAparato, removeAparato, couplingArmors, automatoUsed, coupleEngenhoca, uncoupleEngenhoca, syncEngenhocas, activationSubstitutes, activationOdds, installGambiarra, removeGambiarra } from './engenhocas-actions.js';
import { GAMBIARRAS, GAMBIARRA_BY_ID, GAMBIARRA_PRICE, gambiarraBlocker, autoFailMax } from './engenhocas-rules.js';
import { COUPLE_PRICE, coupleBlocker, engenhocaExecution, effectReminders, engenhocaFlags, limitCount, craftTime } from './engenhocas-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

/** Nome curto das partes da CD (activationDC) nos ladrilhos da bancada. */
const partLabel = label => (/hoje$/.test(label) ? 'usada hoje' : label.toLowerCase());
/** Nível de inventor que libera o círculo (o inverso de maxCircle). */
const levelOf = circle => (circle <= 1 ? 1 : 6 + (circle - 2) * 4);
const HERO = {
  bancada: ['Engenhocas', 'Bancada (ativar e consertar), Oficina (fabricar) e Aparatos, numa janela só.'],
  oficina: ['Oficina', 'Fabrique engenhocas: escolha a magia base, veja o custo e faça o teste de Ofício.'],
  aparatos: ['Aparatos', 'Encaixe aparatos nas engenhocas e veja na hora o que muda na CD.']
};
const VIEWS = [['bancada', 'Bancada'], ['oficina', 'Oficina'], ['aparatos', 'Aparatos']];

export class EngenhocasApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-engenhocas-app'],
    tag: 'section',
    window: { title: 'Engenhocas', icon: 'fa-solid fa-gears', resizable: true },
    position: { width: 1040, height: 760 },
    actions: {
      view: EngenhocasApp.#onView,
      select: EngenhocasApp.#onSelect,
      craft: single(EngenhocasApp.#onCraft),
      activate: single(EngenhocasApp.#onActivate),
      repair: single(EngenhocasApp.#onRepair),
      reset: single(EngenhocasApp.#onReset),
      dismantle: single(EngenhocasApp.#onDismantle),
      newDay: single(EngenhocasApp.#onNewDay),
      newScene: single(EngenhocasApp.#onNewScene),
      slot: EngenhocasApp.#onSlot,
      pickAparato: EngenhocasApp.#onPickAparato,
      installGambiarra: single(EngenhocasApp.#onInstallGambiarra),
      removeGambiarra: single(EngenhocasApp.#onRemoveGambiarra),
      install: single(EngenhocasApp.#onInstall),
      removeAparato: single(EngenhocasApp.#onRemoveAparato),
      openItem: EngenhocasApp.#onOpenItem,
      couple: single(EngenhocasApp.#onCouple),
      uncouple: single(EngenhocasApp.#onUncouple),
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: EngenhocasApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super({ id: `t20tk-engenhocas-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.sf = { ...EMPTY_FILTERS, panel: false };
    this.ui = { view: view ?? (actor && actorEngenhocas(actor).length ? 'bancada' : 'oficina'), hideMade: false, spell: null, item: null, aparato: null, targets: [], name: '', mode: 'hand', pay: true, roll: true };
    this.index = null;
    this.details = new Map();
    this._hooks = [];
  }

  get title() { return this.actor ? `Engenhocas — ${this.actor.name}` : 'Engenhocas'; }

  async _prepareContext() {
    if (!this.index) {
      this.index = await getSpellCatalog();
      this.craftable = this.index.spells.filter(s => CRAFTABLE_TYPES.includes(s.type));
      this.sfOptions = filterOptions(this.craftable, this.index.packs);
    }
    return {};
  }

  /* ---------- dados ---------- */

  // Durante um redesenho, o inventor, as engenhocas e a lista de magias são calculados uma vez só.
  // Fora dele (nas ações), cada pedido lê a ficha de novo.
  #memo = null;
  #once(key, fn) {
    if (!this.#memo) return fn();
    if (!(key in this.#memo)) this.#memo[key] = fn();
    return this.#memo[key];
  }
  #withMemo(fn) {
    this.#memo = {};
    try { return fn(); } finally { this.#memo = null; }
  }

  inv() { return this.actor ? this.#once('inv', () => actorInventor(this.actor)) : null; }
  items() { return this.actor ? this.#once('items', () => actorEngenhocas(this.actor)) : []; }

  spells() { return this.#once('spells', () => this.#spells()); }

  #spells() {
    const inv = this.inv();
    const made = new Set(this.items().map(i => fold(engenhocaState(i).spellName)));
    const res = filterSpells(this.craftable ?? [], this.sf);
    this.filterError = res.warning;
    const opts = { inventorLevel: inv?.level ?? 0, goblinoide: inv?.goblinoide, owned: limitCount(this.items()), limit: inv?.limit ?? 0 };
    return res.results.filter(({ spell }) => !(this.ui.hideMade && made.has(spell.key)))
      .map(({ spell, via }) => ({ spell, via, check: craftCheck(spell, opts), made: made.has(spell.key) }));
  }

  /** Dinheiro da ficha em TC, com todas as moedas. */
  wallet() { return this.#once('wallet', () => totalTC(coinsOf(this.actor))); }
  /** Quanto falta para pagar `price` T$ (texto), ou ''. */
  #short(price) { const due = toTC(price) - this.wallet(); return due > 0 ? formatTC(due) : ''; }
  #odds(st) { return activationOdds(this.actor, st, this.inv()); }
  #dc(st) { return activationDC(st, { personalizado: this.inv().personalizado }); }

  /* ---------- render ---------- */

  async _renderHTML() { return this.#withMemo(() => this.#html()); }

  #html() {
    const inv = this.inv();
    const who = inv ? (inv.level ? `Inventor ${inv.level}` : 'sem nível de inventor') : '';
    const ICO = { bancada: 'gear', oficina: 'hammer', aparatos: 'package' };
    const seg = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${VIEWS.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}">${ico(ICO[id])}${label}${id === 'bancada' && this.actor ? ` <span class="t20tk-count">${this.items().length}</span>` : ''}</button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span>${this.ui.view !== 'oficina' && this.actor ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline t20tk-eng-new" data-action="view" data-view="oficina">${ico('plus')}Nova engenhoca</button>` : ''}</div>`;
    const tools = this.ui.view === 'bancada' && this.actor ? `<div class="t20tk-eng-toolrow"><button type="button" class="t20tk-ui-button" data-action="newDay" title="Zera as ativações do dia e a refrigeração">${ico('sun')}Novo dia</button><button type="button" class="t20tk-ui-button" data-action="newScene" title="Libera os Supressores de Segurança">${ico('refresh')}Nova cena</button></div>` : '';
    const out = this.ui.view === 'oficina' ? this.#renderOficina() : this.ui.view === 'aparatos' ? this.#renderAparatosSplit() : this.#renderBancada();
    const view = typeof out === 'object' ? out : { main: out, side: '' };
    // Herói do Figma: engenhocas, enguiçadas e PM; o resto do resumo (poderes, avisos) vai para o topo do conteúdo.
    const frame = { tool: 'engenhocas', extra: 't20tk-eng t20tk-cn', actor: this.actor, who, eyebrow: 'Mecânicas especiais', title: HERO[this.ui.view][0], subtitle: HERO[this.ui.view][1] };
    if (this.actor && inv) {
      const items = this.items();
      const pm = this.actor.system?.attributes?.pm ?? {};
      const states = items.map(engenhocaState);
      const count = { ico: 'gear', label: 'Engenhocas', value: `${limitCount(items)}/${inv.limit}` };
      const purse = { ico: 'coins', label: 'Bolsa', value: formatTC(this.wallet()), tone: 'gold' };
      frame.stats = {
        bancada: [count, { ico: 'alert', label: 'Enguiçadas', value: states.filter(st => st.jammed).length }, { ico: 'mana', label: 'PM', value: `${pm.value ?? 0}/${pm.max ?? 0}` }],
        oficina: [count, purse],
        aparatos: [purse, { ico: 'check', label: 'Encaixes', value: `${states.reduce((n, st) => n + st.aparatos.length, 0)}/${items.length * 2}` }]
      }[this.ui.view];
      const enge = Number(this.actor.system?.pericias?.enge?.value) || 0;
      frame.chips = [{ ico: 'user', text: `${this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0]}${inv.level ? ` · Inventor ${inv.level}` : ''}` }, { ico: 'hammer', text: `Ofício (engenhoqueiro) ${enge >= 0 ? '+' : ''}${enge}` }, inv.maxCircle ? { ico: 'star', text: `até ${inv.maxCircle}º círculo` } : null].filter(Boolean);
    }
    const main = `${seg}${this.#renderStatus(inv)}${tools}<div class="t20tk-cn-body">${view.main}</div>`;
    return toolFrame(frame, view.side
      ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${main}</div><aside class="t20tk-gr-side t20tk-eng-side" data-region="detail">${view.side}</aside></div>`
      : main);
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const root = this.element;
    const spell = this.ui.view === 'oficina' ? this.ui.spell : null;
    if (spell && !this.details.has(spell)) this.#loadDetail(spell).then(() => { if (this.rendered && this.ui.view === 'oficina' && this.ui.spell === spell) this.render(); });
    bindRoleButtons(this);
    bindSpellFilterPanel(root, this.sf, kind => {
      if (kind !== 'query') return this.render();
      this.#withMemo(() => {
        const list = root.querySelector('[data-region="results"]');
        if (list) list.innerHTML = this.#renderSpellRows();
        const c = root.querySelector('[data-sf-count]'); if (c) c.textContent = `${this.spells().length} magias`;
      });
    });
    for (const el of root.querySelectorAll('[data-ui]')) {
      el.addEventListener('change', () => {
        const key = el.dataset.ui;
        if (key === 'target' && el.type === 'radio') this.ui.targets = [el.value];
        else if (key === 'target') {
          const set = new Set(this.ui.targets);
          el.checked ? set.add(el.value) : set.delete(el.value);
          this.ui.targets = [...set];
        } else this.ui[key] = el.type === 'checkbox' ? el.checked : el.value;
        if (['hideMade', 'target', 'mode', 'pay', 'name'].includes(key)) this.render();
      });
    }
  }

  _onFirstRender() {
    watchActor(this);
    syncEngenhocas(this.actor).catch(error => console.warn('[T20 Toolkit] Não deu para acertar as engenhocas da ficha:', error));
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  #renderStatus(inv) {
    if (!this.actor) return '<p class="t20tk-bz-warn t20tk-eng-status">Abra pela ficha de um inventor para fabricar e ativar. Sem personagem, a Oficina mostra só o catálogo.</p>';
    const warns = [];
    if (!inv.level) warns.push('A ficha não tem nível de inventor.');
    if (!inv.engenhoqueiro) warns.push('Falta o poder Engenhoqueiro.');
    if (!inv.skillTrained && !activationSubstitutes(this.actor).length) warns.push('Ofício (engenhoqueiro) não está treinado.');
    const powers = [['chutes', 'Chutes e Palavrões'], ['potente', 'Invenção Potente'], ['maestria', 'Maestria em Perícia'], ['manutencao', 'Manutenção Eficiente'], ['personalizado', 'Aparato Personalizado'], ['mecanizada', 'Armadura Mecanizada'], ['avancada', 'Armadura Avançada'], ['automatoEng', 'Autômato Engenhocado'], ['calibrar', 'Forçar a Calibragem'], ['rapida', 'Ativação Rápida'], ['goblinoide', 'Engenhocaria Goblinoide']].filter(([k]) => inv[k]).map(([, l]) => l)
    for (const sub of activationSubstitutes(this.actor)) if (!powers.includes(sub.source)) powers.push(`${sub.source} (usa ${sub.label} para fabricar e ativar)`);
    // Números no herói; aqui só os poderes considerados e os avisos, numa linha cada.
    return `${powers.length ? `<p class="t20tk-loja-line-note t20tk-eng-powers">${ico('star')}Poderes considerados: ${powers.map(p => escapeHtml(p)).join(', ')}.</p>` : ''}
      ${warns.map(w => `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}${escapeHtml(w)}</p>`).join('')}`;
  }

  /* ----- Bancada ----- */

  #renderBancada() {
    if (!this.actor) return '<p class="t20tk-bz-empty">Sem personagem.</p>';
    const items = this.items();
    const inv = this.inv();
    if (!items.length) return `<p class="t20tk-bz-empty">Nenhuma engenhoca na ficha. Fabrique uma na <button type="button" class="t20tk-bz-link" data-action="view" data-view="oficina">Oficina</button>.</p>`;
    const item = items.find(i => i.id === this.ui.item) ?? items[0];
    this.ui.item = item.id;
    const count = limitCount(items);
    const cards = items.map(i => this.#shelfCard(i, i === item)).join('');
    const free = inv.limit - count;
    const vacancy = free > 0 ? `<li class="is-free">${ico('plus')}<span>${free === 1 ? 'Vaga livre' : `${free} vagas livres`}</span>${button({ icon: 'hammer', text: 'Fabricar', data: { 'data-action': 'view', 'data-view': 'oficina' } })}</li>` : '';
    return {
      main: `${this.#bench(item)}${sceneHead('gear', 'Estante', `${count} de ${inv.limit} engenhocas`)}<ol class="t20tk-eg-shelf" data-region="bench">${cards}${vacancy}</ol>`,
      side: this.#renderItemDetail(item, inv)
    };
  }

  /** A engenhoca na mesa: encaixes dos lados, a conta da CD embaixo e a chance de cada uso à direita. */
  #bench(item) {
    const st = engenhocaState(item);
    const dc = this.#dc(st);
    const odds = this.#odds(st);
    const slot = i => {
      const def = APARATO_BY_ID.get(st.aparatos[i]);
      return def
        ? `<button type="button" class="t20tk-eg-slot" data-action="slot" data-id="${item.id}" data-type="${def.id}" title="${escapeHtml(def.text)}">${ico(def.auto ? 'zap' : 'scroll')}${escapeHtml(def.label)}</button>`
        : `<button type="button" class="t20tk-eg-slot is-free" data-action="slot" data-id="${item.id}" title="Escolher um aparato para este encaixe">${ico('plus')}Encaixe livre</button>`;
    };
    const wire = i => `<span class="t20tk-eg-wire${st.aparatos[i] ? '' : ' is-free'}" aria-hidden="true"></span>`;
    const sum = dc.parts.map(([k, v], i) => `${i ? `<i>${v < 0 ? '−' : '+'}</i>` : ''}<span><b${/hoje$/.test(k) ? ' data-tone="warn"' : ''}>${Math.abs(v)}</b><small>${escapeHtml(partLabel(k))}</small></span>`).join('');
    const fail = autoFailMax(st);
    const tip = !st.jammed && st.aparatos.includes('supressor-seguranca') ? `<p class="t20tk-eg-tip">${escapeHtml(APARATO_BY_ID.get('supressor-seguranca').text)}</p>` : '';
    const chance = odds.chance(dc.dc);
    // A partir do último uso: o que já foi usado hoje, o próximo e os seguintes.
    const first = Math.max(0, st.usesToday - 1);
    const uses = Array.from({ length: 4 }, (_, i) => first + i).map(n => {
      const at = this.#dc({ ...st, usesToday: n }).dc, pct = odds.chance(at);
      const state = n < st.usesToday ? ' class="is-past"' : n === st.usesToday && !st.jammed ? ' class="is-now" aria-current="step"' : '';
      return `<li${state}><b>${n + 1}º uso</b><span>CD ${at}</span><b>${n < st.usesToday ? 'já usado' : `${pct}%`}</b><span class="t20tk-eg-bar" aria-hidden="true"><i style="--eg-odds:${pct}%"></i></span></li>`;
    }).join('');
    const head = st.jammed
      ? '<strong class="is-word" data-tone="neg">Enguiçada</strong><p>Consertar leva 1 hora de trabalho.</p>'
      : `<strong>${chance}%</strong><p>Tire ${odds.need(dc.dc)} ou mais no d20, com ${escapeHtml(odds.label)} ${signed(odds.bonus)}.</p>`;
    return `<section class="t20tk-eg-bench" aria-label="Na mesa">
      <div class="t20tk-eg-table">
        <header><div><h3>${escapeHtml(item.name)}</h3><p>Simula ${escapeHtml(st.spellName)}, ${st.circle}º círculo. ${escapeHtml(this.#formLabel(st, true))}.</p></div>
          <span class="t20tk-eg-state" data-tone="${st.jammed ? 'neg' : 'pos'}">${ico(st.jammed ? 'alert' : 'check')}${st.jammed ? 'Enguiçada' : 'Pronta'}</span></header>
        <div class="t20tk-eg-rig">${slot(0)}${wire(0)}<span class="t20tk-eg-core${st.jammed ? ' is-jammed' : ''}" aria-hidden="true"><span class="t20tk-eg-gear">${ico('gear')}</span><span class="t20tk-eg-heart">${this.#face(item)}</span></span>${wire(1)}${slot(1)}</div>
        ${tip}
        <p class="t20tk-eg-sum" aria-label="Conta da CD">${sum}<i>=</i><span class="is-total"><b>${dc.dc}</b><small>CD agora</small></span></p>
      </div>
      <div class="t20tk-eg-odds"><h4>Chance de funcionar</h4>${head}${fail ? `<p data-tone="warn">Falha sozinha com 1 a ${fail} no d20.</p>` : ''}
        <h4>A cada uso no dia</h4><ol class="t20tk-eg-uses">${uses}</ol></div>
    </section>`;
  }

  /** A imagem da engenhoca (nasce igual à da magia) ou o ícone da escola. */
  #face(item) { return spellFace({ img: item.img, school: this.#school(item) }); }

  #school(item) { return engenhocaFlags(item)?.school || engenhocaState(item).snapshot?.system?.escola || ''; }

  #shelfCard(item, selected) {
    const st = engenhocaState(item);
    const dc = this.#dc(st).dc;
    const act = selected ? `<span class="t20tk-cn-picked">${ico('check')}Na mesa</span>`
      : st.jammed ? button({ icon: 'hammer', text: 'Consertar', data: { 'data-action': 'repair', 'data-id': item.id } })
        : button({ icon: 'zap', text: 'Ativar', data: { 'data-action': 'activate', 'data-id': item.id } });
    return `<li class="${[selected ? 'is-selected' : '', st.jammed ? 'is-jammed' : ''].filter(Boolean).join(' ')}">
      <button type="button" class="t20tk-eg-pick" data-action="select" data-id="${item.id}" aria-pressed="${selected}"><b>${this.#face(item)}${escapeHtml(item.name)}</b>
        <strong>${st.jammed ? 'Enguiçada' : `${this.#odds(st).chance(dc)}%`}</strong>
        <small>${st.jammed ? 'Consertar leva 1 hora' : `CD ${dc}${st.usesToday ? `, usada ${st.usesToday}× hoje` : ', pronta'}`}</small></button>${act}</li>`;
  }

  #renderItemDetail(item, inv) {
    const st = engenhocaState(item);
    const flags = engenhocaFlags(item);
    const sys = st.snapshot?.system ?? {};
    const dc = this.#dc(st).dc;
    const duration = sys.duracao?.special || [sys.duracao?.value, t20Label('timePeriods', sys.duracao?.units)].filter(Boolean).join(' ');
    const id = { 'data-id': item.id };
    const card = spellCard({
      school: this.#school(item), img: st.snapshot?.img || item.img, eyebrow: 'O que ela faz', name: st.spellName, line: schoolLine(this.#school(item), sys.tipo),
      facts: [
        { ico: 'clock', label: 'Execução', value: t20Label('abilityActivationTypes', engenhocaExecution(sys.ativacao?.execucao)) },
        { ico: 'target', label: 'Alcance', value: t20Label('distanceUnits', sys.alcance) },
        { ico: 'shield', label: 'Resistência', value: sys.resistencia?.txt || 'Não tem' },
        { ico: 'clock', label: 'Duração', value: duration },
        { ico: 'heart', label: 'PV', value: `${item.system?.pv?.value ?? '—'}/${item.system?.pv?.max ?? '—'}` },
        { ico: 'lock', label: 'Defesa e RD', value: '15 e 5' }
      ],
      descriptionHtml: sys.description?.value ?? '<p>Sem descrição.</p>'
    });
    const foreign = flags?.makerActorId && flags.makerActorId !== this.actor.id;
    return `${card}
      ${foreign ? statusBox({ icon: 'lock', title: 'Outra pessoa fabricou', lines: ['Só o fabricante pode ativar esta engenhoca.'], tone: 'warn' }) : ''}
      ${statusBox({ icon: 'mana', title: 'Cada PM de aprimoramento soma 1 na CD', lines: [`Limite de ${inv.int} PM por ativação.`, ...effectReminders(sys)] })}
      ${sideHead('gear', 'Nesta engenhoca')}
      <div class="t20tk-eg-buttons">
        ${needsReset(st) ? button({ icon: 'refresh', text: 'Restaurar', title: 'Zera as ativações de hoje e conserta só esta engenhoca', data: { 'data-action': 'reset', ...id } }) : ''}
        ${button({ icon: 'package', text: 'Abrir item', data: { 'data-action': 'openItem', ...id } })}
        ${button({ icon: 'trash', text: 'Desmontar', tone: 'danger', data: { 'data-action': 'dismantle', ...id } })}
      </div>
      ${this.#renderCouple(item, st, inv)}
      ${this.#renderGambiarras(item, st, inv)}
      <div class="t20tk-cn-foot">${st.jammed ? primary({ icon: 'hammer', text: 'Consertar', data: { 'data-action': 'repair', ...id } }) : primary({ icon: 'zap', text: `Ativar com CD ${dc}`, data: { 'data-action': 'activate', ...id } })}</div>`;
  }

  /** Gambiarras (Aprimorar Bugiganga, HdA p. 159): instaladas e as que ainda cabem. */
  #renderGambiarras(item, st, inv) {
    if (!inv.bugiganga && !st.gambiarras.length) return '';
    const slots = Math.max(1, inv.bugigangaSlots || 0);
    const installed = st.gambiarras.map(id => { const g = GAMBIARRA_BY_ID.get(id); return `<li data-kind="power"><b>${escapeHtml(g.label)}</b> <span class="t20tk-bz-meta">${escapeHtml(g.text)}</span> <button type="button" class="t20tk-bz-link" data-action="removeGambiarra" data-id="${item.id}" data-type="${id}">remover</button></li>`; }).join('');
    const free = GAMBIARRAS.filter(g => !st.gambiarras.includes(g.id)).map(g => {
      const why = gambiarraBlocker(st, g.id, inv);
      return `<li><button type="button" class="t20tk-ui-button" data-action="installGambiarra" data-id="${item.id}" data-type="${g.id}" ${why && !game.user.isGM ? 'disabled' : ''}>Instalar</button> <b>${escapeHtml(g.label)}</b> <span class="t20tk-bz-meta">${escapeHtml(why || g.text)}</span></li>`;
    }).join('');
    return `<details class="t20tk-disclosure" ${st.gambiarras.length ? 'open' : ''} data-key="gambiarras"><summary>Gambiarras <span class="t20tk-count">${st.gambiarras.length}/${slots}</span></summary><div class="t20tk-disclosure-body">
      ${st.gambiarras.length ? `<ul class="t20tk-pl-gains">${installed}</ul><p class="t20tk-bz-warn">Falha automática com 1 a ${autoFailMax(st)} no d20. O efeito de cada gambiarra é rolado a cada uso.</p>` : '<p class="t20tk-bz-note">Cada gambiarra custa T$ ' + GAMBIARRA_PRICE + ' e 1 hora de trabalho, e aumenta a falha automática da engenhoca em 1. Uma por poder da distinção Engenhoqueiro Goblin.</p>'}
      ${free ? `<ul class="t20tk-eng-couple">${free}</ul><label class="t20tk-bz-check"><input type="checkbox" data-ui="pay" ${this.ui.pay ? 'checked' : ''}> Descontar T$ ${GAMBIARRA_PRICE} da ficha</label>` : ''}
    </div></details>`;
  }

  /** Forma da engenhoca: empunhada, vestida ou acoplada (na armadura ou no autômato). */
  #formLabel(st, cap = false) {
    let t = st.mode === 'body' ? 'vestida' : 'empunhada';
    if (st.coupled?.kind === 'armor') t = `acoplada em ${this.actor?.items.get(st.coupled.id)?.name ?? 'armadura'}`;
    else if (st.coupled?.kind === 'automato') t = 'acoplada no autômato';
    return cap ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  }

  /** Acoplar na armadura (Armadura Mecanizada) ou no autômato (Autômato Engenhocado). */
  #renderCouple(item, st, inv) {
    if (!inv.mecanizada && !inv.automatoEng && !st.coupled) return '';
    if (st.coupled) {
      const where = st.coupled.kind === 'armor' ? this.actor.items.get(st.coupled.id) : null;
      const lost = st.coupled.kind === 'armor' && !where;
      return `<details class="t20tk-disclosure" open data-key="acoplar"><summary>Acoplada</summary><div class="t20tk-disclosure-body">
        <p>${st.coupled.kind === 'armor' ? `Na armadura <b>${escapeHtml(where?.name ?? 'removida da ficha')}</b>: não conta como vestida e não precisa ser empunhada.${inv.avancada && where ? ` Armadura Avançada soma +${couplingArmors(this.actor).find(a => a.item.id === where.id)?.upgrades ?? 0} no teste.` : ''}` : 'No autômato: 1× por rodada, +2 PM para ativar com ação de movimento, com o autômato como origem (alcance curto).'}</p>
        ${lost ? '<p class="t20tk-bz-warn">A armadura não está mais na ficha.</p>' : ''}
        <button type="button" class="t20tk-ui-button" data-action="uncouple" data-id="${item.id}">Desacoplar</button>
      </div></details>`;
    }
    const rows = [];
    if (inv.mecanizada) {
      const armors = couplingArmors(this.actor);
      if (!armors.length) rows.push('<p class="t20tk-bz-note">Armadura Mecanizada: a ficha não tem armadura leve ou pesada.</p>');
      for (const a of armors) {
        const why = coupleBlocker(st, { kind: 'armor', tipo: a.tipo, used: a.used }, inv);
        rows.push(`<li><button type="button" class="t20tk-ui-button" data-action="couple" data-id="${item.id}" data-target="${a.item.id}" ${why && !game.user.isGM ? 'disabled' : ''}>Acoplar</button> <b>${escapeHtml(a.item.name)}</b> <span class="t20tk-bz-meta">${a.tipo === 'pesada' ? 'pesada' : 'leve'} · ${a.used}/${a.capacity}${inv.avancada ? ` · ${a.upgrades} melhoria(s)` : ''}${why ? ` · ${escapeHtml(why)}` : ''}</span></li>`);
      }
    }
    if (inv.automatoEng) {
      const why = coupleBlocker(st, { kind: 'automato', used: automatoUsed(this.actor) }, inv);
      rows.push(`<li><button type="button" class="t20tk-ui-button" data-action="couple" data-id="${item.id}" data-target="automato" ${why && !game.user.isGM ? 'disabled' : ''}>Acoplar</button> <b>Autômato</b> <span class="t20tk-bz-meta">${why ? escapeHtml(why) : '1º círculo, alvo 1 criatura ou objeto, ou área'}</span></li>`);
    }
    return `<details class="t20tk-disclosure" data-key="acoplar"><summary>Acoplar</summary><div class="t20tk-disclosure-body">
      <ul class="t20tk-eng-couple">${rows.join('')}</ul>
      <label class="t20tk-bz-check"><input type="checkbox" data-ui="pay" ${this.ui.pay ? 'checked' : ''}> Descontar T$ ${COUPLE_PRICE} da ficha (1 dia de trabalho)</label>
    </div></details>`;
  }

  /* ----- Oficina ----- */

  #renderOficina() {
    // Painel e planta nunca vazios: sem escolha, abre na primeira magia que dá para fabricar.
    if (!this.ui.spell) { const rows = this.spells(); this.ui.spell = (rows.find(r => r.check.ok && !r.made) ?? rows[0])?.spell.uuid ?? null; }
    const inv = this.inv();
    const extra = `<label class="t20tk-bz-check"><input type="checkbox" data-ui="hideMade" ${this.ui.hideMade ? 'checked' : ''}> Ocultar já fabricadas</label>`;
    const filters = spellFilterPanel(this.sf, this.sfOptions, { count: `${this.spells().length} magias`, maxCircle: inv?.maxCircle ?? 0, extra, packs: this.index.packs })
      + (this.filterError ? `<p class="t20tk-bz-warn t20tk-sf-error">${escapeHtml(this.filterError)}</p>` : '');
    return { main: `${this.#plan()}${filters}<ol class="t20tk-cn-spells" data-region="results">${this.#renderSpellRows()}</ol>`, side: this.#renderCraftDetail() };
  }

  /** Magia escolhida na Oficina, com a conta da fabricação. Só depende do catálogo, não da descrição. */
  #chosen() {
    const spell = this.ui.spell ? this.craftable?.find(s => s.uuid === this.ui.spell) : null;
    if (!spell) return null;
    const inv = this.inv();
    return { spell, inv, check: craftCheck(spell, { inventorLevel: inv?.level ?? 0, goblinoide: inv?.goblinoide, owned: limitCount(this.items()), limit: inv?.limit ?? 0 }) };
  }

  /** Planta: a magia base vira a engenhoca, com CD, preço e tempo. */
  #plan() {
    const c = this.#chosen();
    if (!c) return '<p class="t20tk-bz-empty">Escolha uma magia na lista para ver a planta da engenhoca.</p>';
    const { spell, inv, check } = c;
    const odds = this.actor ? activationOdds(this.actor, { aparatos: [], gambiarras: [], coupled: null }, inv, { craft: true }) : null;
    const tile = (icon, value, label, tone = '') => `<div>${ico(icon)}<span><b${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(value)}</b><small>${escapeHtml(label)}</small></span></div>`;
    return `<section class="t20tk-eg-plan" aria-label="Planta">
      <h4 class="t20tk-eg-label">Planta</h4>
      <div class="t20tk-eg-flow">
        <div class="t20tk-eg-base" data-school="${escapeHtml(spell.school)}"><span>${spellFace(spell)}</span><div><small>Magia base</small><b>${escapeHtml(spell.name)}</b><small>${spell.circle}º círculo, ${check.pm} PM</small></div></div>
        ${ico('hammer')}
        <div class="t20tk-eg-made">${ico('gear')}<div><b>${escapeHtml(this.ui.name || `${spell.name} (engenhoca)`)}</b><small>Minúscula, ocupa ${inv?.manutencao ? '0,5' : '1'} espaço</small>
          <span class="t20tk-eg-chips"><span>${ico('shield')}Defesa 15</span><span>${ico('lock')}RD 5</span>${inv ? `<span>${ico('heart')}PV ${Math.floor((inv.maxPV ?? 0) / 2)}</span>` : ''}<span data-tone="gold">${ico('zap')}Ativa com CD ${15 + check.pm}</span></span></div></div>
      </div>
      <div class="t20tk-eg-tiles">${tile('dice', `CD ${check.dc}`, odds ? `teste de ${odds.label} (${odds.chance(check.dc)}% com ${signed(odds.bonus)})` : 'teste de Ofício (engenhoqueiro)')}${tile('coins', `T$ ${check.price}`, 'em material', 'gold')}${tile('clock', craftTime({ goblinoide: inv?.goblinoide }), 'de trabalho')}</div>
    </section>`;
  }

  #renderSpellRows() {
    const rows = this.spells();
    if (!this.index?.spells?.length) return '<li class="t20tk-bz-empty">Nenhuma magia nos compêndios.</li>';
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhuma magia com esses filtros.</li>';
    const inv = this.inv();
    const statusOf = r => (r.made ? 'owned' : r.check.ok ? 'allowed' : 'blocked');
    const row = r => {
      const { spell, check, via } = r;
      const status = statusOf(r);
      const early = inv?.level && spell.circle > inv.maxCircle;
      return spellRow({
        school: spell.school, img: spell.img, name: spell.name, status, selected: this.ui.spell === spell.uuid, title: spell.book || spell.packLabel,
        sub: [SPELL_SCHOOLS[spell.school] ?? spell.school, t20Label('abilityActivationTypes', spell.execution).toLowerCase()].filter(Boolean).join(', '),
        cells: [{ text: `T$ ${check.price}`, tone: 'gold' }, { text: `fabricar CD ${check.dc}` }, { text: `ativar CD ${15 + check.pm}` }],
        actHtml: status === 'allowed' ? `<span class="t20tk-ui-button">Escolher</span>`
          : spellWhy(status === 'owned' ? { icon: 'check', text: 'Já fabricada', tone: 'done' } : { icon: 'lock', text: early ? `Libera no nível ${levelOf(spell.circle)}` : 'Fora do limite', tone: 'warn', title: check.reason }),
        picked: status === 'allowed' ? 'Na planta' : '', extraHtml: viaTags(via),
        data: { 'data-action': 'select', 'data-uuid': spell.uuid }
      });
    };
    if (!this.actor) return rows.map(row).join('');
    return [
      { status: 'allowed', icon: 'check', text: 'Dá para fabricar', tone: 'pos', note: `até o ${inv.maxCircle}º círculo no nível ${inv.level} de inventor` },
      { status: 'owned', icon: 'gear', text: 'Já fabricadas', note: 'dá para fazer outra igual' },
      { status: 'blocked', icon: 'lock', text: 'Ainda não', tone: 'warn', note: 'o motivo está em cada linha' }
    ].map(g => {
      const list = rows.filter(r => statusOf(r) === g.status);
      return list.length ? spellGroup(g) + list.map(row).join('') : '';
    }).join('');
  }

  #renderCraftDetail() {
    const c = this.#chosen();
    if (!c) return `${sideHead('hammer', 'Fabricar')}${note('Escolha uma magia para ver o custo e fabricar a engenhoca.')}`;
    const { spell, inv, check } = c;
    const d = this.details.get(spell.uuid);
    const name = this.ui.name || `${spell.name} (engenhoca)`;
    const short = this.actor && this.ui.pay ? this.#short(check.price) : '';
    const canCraft = this.actor?.isOwner && (check.ok || game.user.isGM) && !short;
    const mode = (value, icon, label) => `<label><input type="radio" name="engMode" data-ui="mode" value="${value}" ${(this.ui.mode === 'body') === (value === 'body') ? 'checked' : ''}>${ico(icon)}<span>${label}</span></label>`;
    const form = this.actor ? `${sideHead('hammer', 'Fabricar')}
        <label class="t20tk-pl-field">Nome da engenhoca <input type="text" data-ui="name" value="${escapeHtml(name)}"></label>
        <fieldset class="t20tk-eg-form" aria-label="Forma">${mode('hand', 'hammer', 'Empunhada')}${mode('body', 'user', 'Vestida')}</fieldset>
        ${this.ui.mode === 'body' ? note('Vestida conta no limite de itens vestidos, mas não ocupa o lugar da armadura: dá para vestir várias.') : ''}
        <label class="t20tk-bz-check"><input type="checkbox" data-ui="roll" ${this.ui.roll ? 'checked' : ''}> Fazer o teste contra CD ${check.dc} (Ofício ou a perícia que um poder libera)</label>
        <label class="t20tk-bz-check"><input type="checkbox" data-ui="pay" ${this.ui.pay ? 'checked' : ''}> Descontar T$ ${check.price} da ficha</label>
        ${!this.ui.pay ? '' : statusBox(short
          ? { icon: 'coins', title: `Faltam ${short}`, lines: [`A bolsa tem ${formatTC(this.wallet())}.`], tone: 'warn' }
          : { icon: 'coins', title: 'Bolsa depois de fabricar', lines: [`${formatTC(this.wallet())} menos T$ ${check.price} = ${formatTC(this.wallet() - toTC(check.price))}`] })}
        ${check.ok ? '' : statusBox({ icon: 'lock', title: 'Fora do limite', lines: [`${check.reason}${game.user.isGM ? ' O mestre pode criar mesmo assim.' : ''}`], tone: 'warn' })}` : '';
    const about = !d ? note('Carregando a descrição…') : d.error ? note(d.error, 'warn')
      : `<details class="t20tk-disclosure" data-key="efeito"><summary>Descrição da magia</summary><div class="t20tk-disclosure-body"><div class="t20tk-bz-description">${d.html}</div></div></details>
      ${d.enhancements.length ? `<details class="t20tk-disclosure" data-key="aprimoramentos"><summary>Aprimoramentos <span class="t20tk-count">${d.enhancements.length}</span></summary><div class="t20tk-disclosure-body">${note('Na ativação, cada PM de aprimoramento soma 1 na CD.')}<ul class="t20tk-cn-enh">${d.enhancements.map(e => `<li><b>${e.cost ? `+${escapeHtml(String(e.cost))} PM` : 'Especial'}</b><span>${escapeHtml(e.text)}</span></li>`).join('')}</ul></div></details>` : ''}`;
    return `${form}${about}${this.actor ? `<div class="t20tk-cn-foot">${primary({ icon: 'hammer', text: 'Fabricar engenhoca', disabled: !canCraft, data: { 'data-action': 'craft' } })}</div>` : ''}`;
  }

  async #loadDetail(uuid) {
    if (this.details.has(uuid)) return;
    try {
      const doc = await fromUuid(uuid);
      if (!doc) throw new Error('Magia não encontrada.');
      const html = await enrichDescription(doc.system?.description?.value ?? '', doc);
      const enhancements = [...(doc.effects ?? [])].filter(e => e.flags?.tormenta20?.onuse).map(e => ({ cost: e.flags.tormenta20.custo, text: e.name }));
      this.details.set(uuid, { name: doc.name, img: doc.img, system: doc.system, html, enhancements });
    } catch (error) {
      this.details.set(uuid, { error: `Não foi possível abrir a magia: ${error.message}` });
    }
  }

  /* ----- Aparatos ----- */

  #renderAparatosSplit() {
    const items = this.items();
    const def = APARATO_BY_ID.get(this.ui.aparato);
    const rack = items.length
      ? `<ol class="t20tk-eg-rack">${items.map(i => this.#rackCard(i, def)).join('')}</ol>`
      : `<p class="t20tk-bz-empty">${this.actor ? 'Nenhuma engenhoca na ficha para receber aparatos.' : 'Abra pela ficha para instalar.'}</p>`;
    const cards = APARATOS.map(a => {
      const short = this.actor ? this.#short(a.price) : '';
      return pickCard({
        icon: a.auto ? 'zap' : 'scroll', name: a.label, value: `T$ ${a.price}`, valueTone: short ? '' : 'gold', text: a.text, warn: short ? `falta ${short}` : '',
        selected: def?.id === a.id, data: { 'data-action': 'pickAparato', 'data-type': a.id }, title: a.auto ? 'Automático: o Toolkit aplica na ativação' : 'Manual: fica anotado para a mesa'
      });
    });
    const personal = this.inv()?.personalizado ? ' Com Aparato Personalizado, o primeiro não conta.' : '';
    return {
      main: `${sceneHead('package', 'Encaixes', 'cada engenhoca aceita dois')}${note(`Um aparato soma 2 na CD de ativação e dois somam 5 (Heróis de Arton, p. 235).${personal}`)}${rack}
        ${sceneHead('gear', 'Prateleira', `${APARATOS.length} aparatos`)}<p class="t20tk-eg-chips"><span data-tone="pos">${ico('zap')}Automático: o Toolkit aplica na ativação</span><span>${ico('scroll')}Manual: fica anotado para a mesa</span></p>${cardGrid(cards, 2)}`,
      side: this.#renderInstall(items, def)
    };
  }

  /** Uma engenhoca com os dois encaixes; o aparato escolhido aparece no encaixe em que vai entrar. */
  #rackCard(item, def) {
    const st = engenhocaState(item);
    const on = !!def && this.ui.targets.includes(item.id);
    const extra = n => aparatoDC(n, this.inv().personalizado);
    const now = extra(st.aparatos.length);
    const plugs = [0, 1].map(i => {
      const a = APARATO_BY_ID.get(st.aparatos[i]);
      if (a) return `<div class="t20tk-eg-plug" title="${escapeHtml(a.text)}">${ico('check')}<span>${escapeHtml(a.label)}</span><button type="button" data-action="removeAparato" data-id="${item.id}" data-type="${a.id}" aria-label="Remover ${escapeHtml(a.label)} de ${escapeHtml(item.name)}" title="Remover">${ico('trash')}</button></div>`;
      const next = on && i === st.aparatos.length;
      return `<div class="t20tk-eg-plug is-free${next ? ' is-next' : ''}">${ico('plus')}<span>${next ? `${escapeHtml(def.label)} entra aqui` : 'Livre'}</span></div>`;
    }).join('');
    const line = on ? `+${now} na CD, vai a +${extra(st.aparatos.length + 1)}` : `+${now} na CD${st.aparatos.length >= 2 ? ', cheia' : ''}`;
    return `<li class="${on ? 'is-selected' : ''}"><header><span>${this.#face(item)}</span><div><b>${escapeHtml(item.name)}</b><small>${line}</small></div></header>${plugs}</li>`;
  }

  #renderInstall(items, def) {
    if (!def) return `${sideHead('package', 'Aparato')}${note('Escolha um aparato na prateleira para instalar.')}`;
    const chosen = `<div class="t20tk-eg-chosen">${ico('gear')}<div><b>${escapeHtml(def.label)}</b><small>T$ ${def.price}, ${def.auto ? 'automático' : 'manual'}</small><p>${escapeHtml(def.text)}</p></div></div>`;
    if (!this.actor) return `${chosen}${note('Abra pela ficha para instalar.')}`;
    if (!items.length) return `${chosen}${note('Nenhuma engenhoca na ficha.')}`;
    const many = def.targets > 1;
    const list = items.map(i => {
      const st = engenhocaState(i);
      const why = aparatoBlocker(st, def.id);
      const free = 2 - st.aparatos.length;
      return `<label class="t20tk-eg-target${why ? ' is-off' : ''}"><input type="${many ? 'checkbox' : 'radio'}" name="engTarget" data-ui="target" value="${i.id}" ${this.ui.targets.includes(i.id) ? 'checked' : ''} ${why ? 'disabled' : ''}><b>${escapeHtml(i.name)}</b><small>${escapeHtml(why || `${free} encaixe${free > 1 ? 's livres' : ' livre'}`)}</small></label>`;
    }).join('');
    const change = this.ui.targets.map(id => items.find(i => i.id === id)).filter(Boolean).map(i => {
      const st = engenhocaState(i), after = { ...st, aparatos: [...st.aparatos, def.id] };
      const dc = [this.#dc(st).dc, this.#dc(after).dc], odds = [this.#odds(st).chance(dc[0]), this.#odds(after).chance(dc[1])];
      return `<div class="t20tk-cn-box"><b>O que muda: ${escapeHtml(i.name)}</b>${kvList([{ label: 'CD para ativar', value: `${dc[0]}, passa a ${dc[1]}` }, { label: 'Chance de funcionar', value: `${odds[0]}%, passa a ${odds[1]}%` }])}</div>`;
    }).join('');
    const short = this.ui.pay ? this.#short(def.price) : '';
    const ready = this.actor.isOwner && this.ui.targets.length === def.targets && !short;
    return `${chosen}
      ${sideHead('package', many ? `Instalar em exatamente ${def.targets}` : 'Instalar em')}
      <div class="t20tk-eg-targets">${list}</div>${change}
      <label class="t20tk-bz-check"><input type="checkbox" data-ui="pay" ${this.ui.pay ? 'checked' : ''}> Descontar T$ ${def.price} da ficha</label>
      ${short ? note(`Faltam ${short}: a bolsa tem ${formatTC(this.wallet())}.`, 'warn') : ''}
      <div class="t20tk-cn-foot">${primary({ icon: 'plus', text: `Instalar ${def.label}`, disabled: !ready, data: { 'data-action': 'install' } })}</div>`;
  }

  /* ---------- ações ---------- */

  static #onView(event, target) { this.ui.view = target.dataset.view; this.render(); }

  static async #onSelect(event, target) {
    if (target.dataset.id) { this.ui.item = target.dataset.id; return this.render(); }
    const uuid = target.dataset.uuid;
    this.ui.spell = uuid; this.ui.name = '';
    if (!this.details.has(uuid)) { this.render(); await this.#loadDetail(uuid); }
    if (this.ui.spell === uuid) this.render();
  }

  /** Encaixe da bancada: abre os Aparatos com esta engenhoca já marcada. */
  static #onSlot(event, target) {
    Object.assign(this.ui, { view: 'aparatos', aparato: target.dataset.type ?? null, targets: target.dataset.type ? [] : [target.dataset.id] });
    this.render();
  }

  static async #onCraft() {
    const name = this.element.querySelector('[data-ui="name"]')?.value ?? this.ui.name;
    const created = await craftEngenhoca(this.actor, { uuid: this.ui.spell, name, mode: this.ui.mode, roll: this.ui.roll, pay: this.ui.pay });
    if (created) { this.ui.view = 'bancada'; this.ui.item = created.id; this.render(); }
  }

  #item(target) { return this.actor?.items.get(target.dataset.id); }
  static async #onActivate(event, target) { const i = this.#item(target); if (i) await activateEngenhoca(i); }
  static async #onRepair(event, target) { const i = this.#item(target); if (i) await repairEngenhoca(i); }
  static async #onReset(event, target) { const i = this.#item(target); if (i) await resetEngenhoca(i); }
  static async #onDismantle(event, target) { const i = this.#item(target); if (i && await dismantleEngenhoca(i)) { this.ui.item = null; this.render(); } }
  static async #onNewDay() { if (this.actor) await newDay(this.actor); }
  static async #onNewScene() { if (this.actor) await newScene(this.actor); }
  static #onOpenItem(event, target) { this.#item(target)?.sheet?.render(true); }
  static async #onCouple(event, target) { const i = this.#item(target); if (i) await coupleEngenhoca(this.actor, i, target.dataset.target, { pay: this.ui.pay }); }
  static async #onUncouple(event, target) { const i = this.#item(target); if (i) await uncoupleEngenhoca(i); }
  static async #onInstallGambiarra(event, target) { const i = this.#item(target); if (i) await installGambiarra(this.actor, i, target.dataset.type, { pay: this.ui.pay }); }
  static async #onRemoveGambiarra(event, target) { const i = this.#item(target); if (i) await removeGambiarra(i, target.dataset.type); }
  static #onPickAparato(event, target) { this.#pickAparato(target.dataset.type); }

  /** Troca o aparato e mantém as engenhocas marcadas que também o aceitam. */
  #pickAparato(type) {
    const def = APARATO_BY_ID.get(type);
    const keep = this.ui.targets.filter(id => { const i = this.actor?.items.get(id); return i && !aparatoBlocker(engenhocaState(i), type); });
    Object.assign(this.ui, { aparato: type, targets: keep.slice(0, def?.targets ?? 1) });
    this.render();
  }

  static async #onInstall() {
    const targets = this.ui.targets.map(id => this.actor.items.get(id)).filter(Boolean);
    await installAparato(this.actor, this.ui.aparato, targets, { pay: this.ui.pay });
    this.ui.targets = [];
    this.render();
  }

  static async #onRemoveAparato(event, target) {
    const item = this.#item(target);
    if (item) await removeAparato(this.actor, item, target.dataset.type);
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openEngenhocas({ actor = null, view = null } = {}) {
  const id = `t20tk-engenhocas-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) {
    if (view) existing.ui.view = view;
    await existing.render({ force: true });
    existing.bringToFront?.();
    return existing;
  }
  return present(new EngenhocasApp({ actor, view, ...hostedWide() }));
}
