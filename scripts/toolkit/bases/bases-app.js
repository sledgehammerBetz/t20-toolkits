/**
 * Bases — ficha da base e janela Nova base (Heróis de Arton, p. 244–251).
 * Cômodos (corte da base, entre aventuras, segurança e catálogo; no painel, o cômodo escolhido, os residentes e os
 * efeitos ativos), Mobílias (compradas, onde estão e catálogo) e Nova base (construir, comprar, receber).
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { onlyIgnored, COMBAT_PATHS } from '../ui/live-refresh.js';
import { escapeHtml, fold } from '../core/t20.js';
import { libraryEntry, libraryImg, libraryBlock, installLibraryDrop } from '../core/library-items.js';
import { toolFrame, onNavigate, onTheme, single, ico } from '../ui/frame.js';
import { placeHead, importButton, PLACE_ACTIONS, actingFor, ownerField, setActor, openWindow, arrived, draftOf, settleDraft, nameField } from '../lugares/ficha.js';
import { cardHTML, sectionHead } from '../ui/components.js';
import { formatTC, toTC, coinsOf, formatCoins } from '../core/wallet.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getStash, groupMembers } from '../grupo/grupo-actions.js';
import {
  PORTES, TIPOS, TIPOS_ESPECIAIS, MOBILIAS, BUILD_COST, BUILD_DC, BUY_FACTOR, PAGE, SKILL_LABELS, porteOf, tipoOf, comodoOf, comodoByName, mobiliaOf,
  maxRooms, roomLimit, roomCatalog, buildDCOf, upkeepFor, upgradeCost, reformCost, repairCost, canBuildRoom, roomsFor, security, invaderPenalty, residentBenefits,
  gargoyleLimit, roomCapacity
} from './bases-rules.js';
import {
  visibleBases, stateOf, residentIds, isResident, canManage, baseOp, constructBase, buildRoom, upgradeBase, reformBase,
  buyFurniture, repairRoom, startAdventure, collectIncome, poolOf, priceFor
} from './bases-actions.js';
import { cutawayHTML, roomIcon } from './corte.js';
import { hostedWide } from '../ui/shell-app.js';
import { draftKind } from '../lugares/criar.js';
import { linkedBusiness } from '../negocios/negocios-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['comodos', 'Cômodos'], ['mobilias', 'Mobílias']];
const tib = v => formatTC(toTC(v));
const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;

export class BasesApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-bases',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-bases-app'],
    tag: 'section',
    window: { title: 'Base', icon: 'fa-solid fa-chess-rook', resizable: true },
    position: { width: 980, height: 800 },
    actions: {
      view: BasesApp.#onView,
      describe: BasesApp.#onDescribe,
      pool: single(BasesApp.#onPool),
      create: single(BasesApp.#onCreate),
      build: single(BasesApp.#onBuild),
      buy: single(BasesApp.#onBuy),
      upgrade: single(BasesApp.#onUpgrade),
      reform: single(BasesApp.#onReform),
      repair: single(BasesApp.#onRepair),
      damage: BasesApp.#onDamage,
      pickRoom: BasesApp.#onPickRoom,
      goBuild: BasesApp.#onGoBuild,
      removeItem: single(BasesApp.#onRemoveItem),
      moveIn: BasesApp.#onMoveIn,
      moveOut: BasesApp.#onMoveOut,
      addGroup: BasesApp.#onAddGroup,
      adventure: single(BasesApp.#onAdventure),
      income: single(BasesApp.#onIncome),
      openActor: BasesApp.#onOpenActor,
      ...PLACE_ACTIONS,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: BasesApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, baseId = null, draftId = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = {
      view: view ?? 'comodos', baseId, draftId, payer: actor ? `actor:${actor.id}` : 'stash', skill: 'nobr', bonus: 0, free: false,
      name: '', tipo: 'residencia', mode: 'construir', porte: 'min', reformTo: '', nd: '', managed: false, pay: true, about: '', poolSpend: 1
    };
    this._hooks = [];
  }

  get title() { return this.base ? `Base: ${this.base.name}` : 'Nova base'; }

  /** A base desta ficha; null na janela Nova base. */
  get base() { return this.ui.baseId ? visibleBases().find(b => b.id === this.ui.baseId) ?? null : null; }
  get place() { return this.base ?? this.draft; }
  get draft() { return draftOf(this); }

  get payer() {
    const [kind, id] = String(this.ui.payer).split(':');
    return kind === 'stash' ? { kind: 'stash' } : { kind: 'actor', id };
  }

  /* ---------- render ---------- */

  /** Base apagada (ou que a pessoa não vê mais): a ficha fecha. */
  async render(...args) {
    const here = settleDraft(this, a => Object.assign(this.ui, { baseId: a.id, view: 'comodos', bonus: 0 }));
    return !here || (this.ui.baseId && !this.base) ? this.close() : super.render(...args);
  }

  async _renderHTML() {
    const base = this.base;
    const view = base ? this.ui.view : 'nova';
    const ICO = { comodos: 'home', mobilias: 'package' };
    const tabs = !base ? '' : `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${VIEWS.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${view === id}">${ico(ICO[id])}${label}${id === 'comodos' && base ? ` <span class="t20tk-count">${stateOf(base).rooms.length}/${maxRooms(stateOf(base))}</span>` : ''}</button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span></div>`;
    await this.#readLibrary(base);
    const body = view === 'nova' ? this.#renderNew()
      : view === 'mobilias' ? this.#renderFurniture(base)
        : this.#renderRooms(base);
    // Figma "Bases": porte, segurança, manutenção e cômodos no herói; quem paga e o teste no painel.
    const frame = {
      tool: 'bases', extra: 't20tk-eng t20tk-bases t20tk-mx', actor: base ? this.actor : false, who: base && this.actor ? (isResident(base, this.actor) ? 'residente' : 'não mora aqui') : '', place: placeHead(this.place), buttons: importButton(),
      eyebrow: base ? 'Base' : this.draft ? 'Nova base' : 'Bases', title: 'Nova base',
      subtitle: base ? '' : `Base de grupo (${PAGE}): cômodos, mobílias, segurança e manutenção. Os benefícios entram na ficha de quem mora aqui.`
    };
    let side = '';
    if (base) {
      const state = stateOf(base);
      const p = porteOf(state.porte);
      const residents = residentIds(base).map(id => game.actors.get(id)).filter(Boolean);
      frame.stats = [{ ico: 'home', label: 'Porte', value: p.label }, { ico: 'shield', label: 'Segurança', value: `+${security(state).total}` }, { ico: 'coins', label: 'Manutenção', value: upkeepFor(state) ? tib(upkeepFor(state)) : 'nenhuma', tone: 'gold' }, { ico: 'package', label: 'Cômodos', value: `${state.rooms.length}/${maxRooms(state)}` }];
      frame.chips = [{ ico: 'users', text: `${residents.length} residente${residents.length === 1 ? '' : 's'}` }, tipoOf(state.tipo) ? { ico: 'star', text: tipoOf(state.tipo).label } : null].filter(Boolean);
      side = `${this.aboutHtml}${this.#renderPool(base)}${view === 'comodos' ? this.#renderRoomSide(base) : ''}${this.#renderResidents(base, residents)}${this.#renderBenefits(base, residents)}`;
    }
    else side = this.#renderNewSide();
    return toolFrame(frame, side
      ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${tabs}${body}</div><aside class="t20tk-gr-side">${side}</aside></div>`
      : `${tabs}${body}`);
  }

  /**
   * Texto e imagem da Biblioteca para o painel: a opção aberta no catálogo (`ui.about` = "comodo:forjaria"), o cômodo
   * escolhido no corte e, na janela Nova base, o tipo.
   */
  async #readLibrary(base) {
    const [kind, id] = this.ui.about.split(':');
    const about = kind === 'comodo' ? comodoOf(id) : kind === 'mobilia' ? mobiliaOf(id) : null;
    const block = about ? await libraryBlock(kind, about.name) : '';
    this.aboutHtml = block ? `<h4 class="t20tk-gr-sidehead">${ico(kind === 'comodo' ? roomIcon(id) : 'package')}${escapeHtml(about.name)}</h4>${block}` : '';
    const room = base && this.ui.view === 'comodos' ? comodoOf(this.#room(stateOf(base))?.id) : null;
    this.roomHtml = room && !(block && about === room) ? await libraryBlock('comodo', room.name) : '';
    this.tipoHtml = base ? '' : await libraryBlock('tipo', tipoOf(this.ui.tipo)?.label);
  }

  /** O cartão do catálogo abre a descrição quando a opção está na Biblioteca. */
  #aboutCard(kind, entry) {
    const key = `${kind}:${entry.id}`;
    return libraryEntry(kind, entry.name) ? { img: libraryImg(kind, entry.name), action: 'describe', uuid: key, selected: this.ui.about === key } : {};
  }

  /** Reserva coletiva de PM da Residência Paterfax. */
  #renderPool(base) {
    const p = poolOf(base);
    if (!p) return '';
    const off = canManage(base) ? '' : 'disabled';
    return `<h4 class="t20tk-gr-sidehead">${ico('mana')}Reserva de PM</h4>
      <ul class="t20tk-gr-kv"><li>${ico('mana')}<span>PM da base</span><b>${p.value}/${p.max}</b></li></ul>
      <label class="t20tk-pl-field">Quantos PM gastar <input type="number" name="poolSpend" min="1" max="${p.value}" step="1" value="${this.ui.poolSpend}"></label>
      <div class="t20tk-bc-acts"><button type="button" class="t20tk-ui-button" data-action="pool" data-mode="spend" ${p.value ? off : 'disabled'}>${ico('minus')}Gastar</button><button type="button" class="t20tk-ui-button" data-action="pool" data-mode="day" ${p.value < p.max ? off : 'disabled'}>${ico('plus')}Passou 1 dia</button></div>
      <p class="t20tk-bz-note">Média dos PM máximos dos residentes, +5. Só para quem está na base; aqui só o contador muda, não a ficha.</p>`;
  }

  /** Quem paga, qual perícia testa, bônus e "sem custo" do mestre. */
  #renderWork({ test = true } = {}) {
    const a = this.actor;
    const stash = getStash();
    const payers = [
      ...(a?.isOwner ? [[`actor:${a.id}`, `${a.name} (${formatCoins(coinsOf(a))})`]] : []),
      ...(stash ? [['stash', `Estoque do grupo (${formatCoins(coinsOf(stash))})`]] : [])
    ];
    if (game.user?.isGM) for (const m of groupMembers()) if (m.id !== a?.id) payers.push([`actor:${m.id}`, `${m.name} (${formatCoins(coinsOf(m))})`]);
    if (!payers.some(([v]) => v === this.ui.payer) && payers.length) this.ui.payer = payers[0][0];
    const skills = a ? sheetSkills(a) : [];
    const skillSel = test && a ? `<label class="t20tk-pl-field">Teste de <select name="skill">${skills.map(s => opt(s.key, `${s.label} ${s.value >= 0 ? '+' : ''}${s.value}`, s.key === this.ui.skill)).join('')}</select></label>
      <label class="t20tk-pl-field">Bônus (ajuda) <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label>` : '';
    const gm = game.user?.isGM ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo e sem teste (mestre)</label>` : '';
    const note = test && !a ? `<p class="t20tk-bz-note">${this.base ? 'Selecione o token de quem faz o teste e abra de novo.' : 'Escolha o residente que faz o teste.'}</p>`
      : test && this.ui.skill !== 'nobr' ? '<p class="t20tk-bz-note">Outra perícia no lugar de Nobreza só com a aprovação do mestre.</p>' : '';
    return `<section class="t20tk-fab-section t20tk-ba-work" data-bases-work>${sectionHead('coins', test ? 'Pagamento e teste' : 'Pagamento')}
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Quem paga <select name="payer">${payers.length ? payers.map(([v, l]) => opt(v, l, v === this.ui.payer)).join('') : '<option value="">ninguém disponível</option>'}</select></label>
        ${skillSel}
      </div>${gm}${note}
    </section>`;
  }

  /** Quem mora na base, no painel: abrir a ficha, sair e pôr mais gente. */
  #renderResidents(base, residents) {
    const me = this.actor, gm = !!game.user?.isGM;
    const list = residents.length ? `<ul class="t20tk-loja-slines">${residents.map(r => `<li class="t20tk-loja-sline"><span class="t20tk-gr-item-ico">${r.img ? `<img src="${escapeHtml(r.img)}" alt="">` : ico('user')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(r.name)}</b><small>nível ${r.system?.attributes?.nivel?.value ?? '—'}</small></span>
        <button type="button" class="t20tk-bz-link" data-action="openActor" data-id="${r.id}" aria-label="Ficha de ${escapeHtml(r.name)}">Ficha</button>${gm || r.isOwner ? `<button type="button" class="t20tk-bz-link" data-action="moveOut" data-id="${r.id}" aria-label="Tirar ${escapeHtml(r.name)} da base">Sair</button>` : ''}</li>`).join('')}</ul>` : '<p class="t20tk-bz-note">Ninguém mora aqui ainda.</p>';
    const join = `${me?.isOwner && me.type === 'character' && !isResident(base, me) ? `<button type="button" class="t20tk-ui-button" data-action="moveIn">${ico('home')}${escapeHtml(me.name)} mora aqui</button>` : ''}${gm && groupMembers().some(m => !isResident(base, m)) ? `<button type="button" class="t20tk-ui-button" data-action="addGroup">${ico('users')}Todo o grupo mora aqui</button>` : ''}`;
    return `<h4 class="t20tk-gr-sidehead">${ico('users')}Residentes</h4>${list}${join ? `<div class="t20tk-bc-acts">${join}</div>` : ''}${gm ? `<div class="t20tk-loja-drop" data-bases-drop>${ico('user')}Arraste personagens para cá</div>` : ''}`;
  }

  /** O que a base soma na ficha de quem abriu (ou do primeiro residente), com os lembretes. */
  #renderBenefits(base, residents) {
    const who = this.actor && isResident(base, this.actor) ? this.actor : residents[0];
    if (!who) return '';
    const b = residentBenefits(stateOf(base), who.id);
    const lines = list => `<ul class="t20tk-ba-list">${list.map(s => `<li><b>${escapeHtml(s.name)}</b>: ${escapeHtml(s.text)}</li>`).join('')}</ul>`;
    return `<h4 class="t20tk-gr-sidehead">${ico('star')}Efeitos ativos</h4>
      ${b.sources.length ? lines(b.sources) : '<p class="t20tk-bz-note">Nada que mexa na ficha.</p>'}
      ${b.reminders.length ? `<p class="t20tk-gr-sublabel">Lembretes</p>${lines(b.reminders)}` : ''}
      <p class="t20tk-gr-callout t20tk-golpe-ok" data-tooltip="Efeito Estruturas na ficha. Com negócios, domínios e outras bases, cada bônus vale o maior, sem somar.">${ico('check')}Valem na ficha de ${escapeHtml(who.name)} enquanto morar na base.</p>`;
  }

  /** Ampliar, reformar, empreendimento e início da aventura. Quem paga e o teste vêm de #renderWork, na mesma aba. */
  #renderBetween(base) {
    if (!canManage(base)) return '';
    const state = stateOf(base), p = porteOf(state.porte), t = tipoOf(state.tipo), me = this.actor;
    const up = upgradeCost(state);
    const rf = reformCost(state);
    return `<section class="t20tk-fab-section t20tk-ba-actions">${sectionHead('clock', 'Entre aventuras')}
        <div class="t20tk-ba-action">${up ? `<p><b>Ampliar para ${escapeHtml(up.label)}</b>: ${tib(up.cost)}, CD ${up.dc}, até ${tipoOf(state.tipo)?.rooms ?? porteOf(up.porte).rooms} cômodos.</p><button type="button" class="t20tk-ui-button" data-action="upgrade"><i class="fa-solid fa-up-right-and-down-left-from-center" inert></i> Ampliar</button>` : `<p>${t?.fixed ? `${escapeHtml(t.label)} não muda de porte.` : 'A base já é suprema.'}</p>`}</div>
        ${t?.special ? '' : `<div class="t20tk-ba-action"><p><b>Reformar</b> (troca o tipo, a critério do mestre): ${tib(rf.cost)}, CD ${rf.dc}.</p>
          <label class="t20tk-pl-field">Novo tipo <select name="reformTo">${TIPOS.filter(x => x.id !== t?.id).map(x => opt(x.id, `${x.label} — ${x.short}`, x.id === this.ui.reformTo)).join('')}</select></label>
          <button type="button" class="t20tk-ui-button" data-action="reform"><i class="fa-solid fa-hammer" inert></i> Reformar</button></div>`}
        ${t?.id === 'empreendimento' && linkedBusiness(base.id) ? `<div class="t20tk-ba-action"><p><b>Empreendimento</b>: conta como o negócio ${escapeHtml(linkedBusiness(base.id).name)} (nível ${linkedBusiness(base.id).level}); o rendimento sai pela ficha dele.</p></div>` : ''}
        ${t?.id === 'empreendimento' && !linkedBusiness(base.id) ? `<div class="t20tk-ba-action"><p><b>Empreendimento</b>: uma vez por intervalo, um residente testa Inteligência + ${p.rooms} e a base rende o resultado em TO (o dinheiro vai para quem está em "Quem paga").</p>
          <label class="t20tk-bz-check"><input type="checkbox" name="managed" ${this.ui.managed ? 'checked' : ''}> O residente gastou a ação administrando (dobro)</label>
          <button type="button" class="t20tk-ui-button" data-action="income" ${me && isResident(base, me) ? '' : 'disabled'}><i class="fa-solid fa-coins" inert></i> Render</button></div>` : ''}
        ${game.user?.isGM ? `<div class="t20tk-ba-action"><p><b>Início da aventura</b>: ${upkeepFor(state) ? `manutenção de ${tib(upkeepFor(state))}; sem pagar, um cômodo fica danificado` : 'sem manutenção'}. Também rola os PM da Ala dos Criados e lista o que cada um escolhe para a aventura.</p>
          <label class="t20tk-bz-check"><input type="checkbox" name="pay" ${this.ui.pay ? 'checked' : ''}> Pagar a manutenção</label>
          <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="adventure"><i class="fa-solid fa-flag-checkered" inert></i> Começar aventura</button></div>` : ''}
      </section>`;
  }

  /** Segurança por fonte e a penalidade de um invasor. */
  #renderSecurity(base) {
    const sec = security(stateOf(base));
    const secList = sec.parts.length ? `<p class="t20tk-bz-note">Segurança: ${sec.parts.map(x => `${escapeHtml(x.label)} +${x.value}`).join(', ')}${sec.raw > 20 ? ' (máximo 20)' : ''}.</p>` : '<p class="t20tk-bz-note">Segurança 0: construa guarita, sistema de segurança ou domo protetor (ou escolha Fortificação).</p>';
    const inv = this.ui.nd !== '' ? invaderPenalty(sec.total, this.ui.nd) : null;
    const invader = `<div class="t20tk-loja-grid"><label class="t20tk-pl-field">ND de um invasor <input type="text" name="nd" value="${escapeHtml(this.ui.nd)}" placeholder="ex.: 3 ou 1/2" size="6"></label>
      <p class="t20tk-bz-note">${inv ? (inv.blocked ? 'Não consegue invadir a base (ND 5 ou mais abaixo da segurança).' : inv.penalty ? `Dentro da base: −${inv.penalty} em testes de perícia e rolagens de dano.` : 'Sem penalidade (ND igual ou maior que a segurança).') : 'Invasores com ND menor que a segurança sofrem a diferença em perícias e dano; 5 abaixo não entram (p. 246).'}</p></div>`;
    return `<section class="t20tk-fab-section">${sectionHead('shield', `Segurança ${sec.total} / 20`)}${secList}${invader}</section>`;
  }

  #renderRooms(base) {
    const state = stateOf(base);
    const manage = canManage(base);
    const residents = residentIds(base).map(id => game.actors.get(id)).filter(Boolean);
    const built = cutawayHTML({
      state, slots: roomLimit(state), residents, picked: this.#room(state)?.uid ?? '',
      build: manage ? { cost: tib(BUILD_COST), dc: buildDCOf(state) } : null, repair: r => (manage ? toTC(repairCost(r)) : null)
    });
    const full = state.rooms.length >= roomLimit(state);
    const catalog = `<ol class="t20tk-bz-list">${roomCatalog(state).map(c => {
      const check = canBuildRoom(state, c.id);
      const pre = [c.prereq?.porte ? `base ${porteOf(c.prereq.porte).label.toLowerCase()}+` : '', ...(c.prereq?.rooms ?? []).map(id => comodoOf(id)?.name)].filter(Boolean).join(', ');
      return cardHTML({
        ...this.#aboutCard('comodo', c), name: c.name, source: c.homebrew ? 'Homebrew do mestre' : '', status: check.ok ? 'allowed' : 'blocked', meta: `${c.short}${c.homebrew || c.only ? ` • ${tib(c.cost)}` : ''}`, sub: [pre ? `Pré-requisito: ${pre}` : '', !check.ok ? check.reason : ''].filter(Boolean).join(' • '),
        side: manage ? `<button type="button" class="t20tk-ui-button" data-action="build" data-id="${c.id}" ${check.ok ? '' : 'disabled'}><i class="fa-solid fa-trowel-bricks" inert></i> Construir</button>` : ''
      });
    }).join('')}</ol>`;
    return `${built}
      ${manage ? this.#renderWork() : ''}${this.#renderBetween(base)}${this.#renderSecurity(base)}
      <section class="t20tk-fab-section" data-bases-build>${sectionHead('hammer', 'Construir um cômodo')}<p class="t20tk-bz-note">Cada cômodo: ação entre aventuras, ${tib(BUILD_COST)} e teste com CD ${buildDCOf(state)} (20 + cômodos que a base pode ter). O dinheiro é gasto mesmo se falhar.${state.extraRooms ? ' Âmago de Escultor: um cômodo acima do limite, e 20% a menos quando quem tem o poder paga.' : ''}${full ? ' A base está cheia.' : ''} Também dá para arrastar um cômodo do compêndio para esta janela.</p>${catalog}</section>`;
  }

  /** Cômodo aberto no painel: o escolhido no corte, senão o primeiro. */
  #room(state) { return state.rooms.find(r => r.uid === this.ui.room) ?? state.rooms[0] ?? null; }

  /** Painel do cômodo escolhido (Figma): benefício, mobília, quem dorme e o que dá para fazer com ele. */
  #renderRoomSide(base) {
    const state = stateOf(base), r = this.#room(state);
    if (!r) return '';
    const c = comodoOf(r.id), manage = canManage(base), gm = !!game.user?.isGM;
    const residents = residentIds(base).map(id => game.actors.get(id)).filter(Boolean);
    const fur = state.furniture.filter(f => f.room === r.uid);
    const occ = c?.occupants && !tipoOf(state.tipo)?.suites ? `<span class="t20tk-ba-occ" data-occupants="${r.uid}">${Array.from({ length: c.occupants }, (_, i) => `<select name="occ${i}" aria-label="Quem dorme aqui" ${manage ? '' : 'disabled'}><option value="">ninguém dorme aqui</option>${residents.map(a => opt(a.id, a.name, r.occupants[i] === a.id)).join('')}</select>`).join('')}</span>` : '';
    const btn = (action, icon, text, extra = '') => `<button type="button" class="t20tk-ui-button${action === 'removeItem' ? ' t20tk-cn-danger' : ''}" data-action="${action}" data-id="${r.uid}" ${extra}>${ico(icon)}${text}</button>`;
    return `<h4 class="t20tk-gr-sidehead">${ico(roomIcon(r.id))}${escapeHtml(r.name)}</h4>
      <ul class="t20tk-gr-kv"><li>${ico('star')}<span>Benefício</span><b>${escapeHtml(r.damaged ? 'danificado' : c?.short ?? 'do mestre')}</b></li>
        <li>${ico('package')}<span>Mobília ${fur.length}/${roomCapacity(r)}</span><b>${escapeHtml(fur.map(f => f.name).join(', ') || 'nenhuma')}</b></li></ul>
      ${this.roomHtml}
      ${occ}<div class="t20tk-bc-acts">${manage ? `<button type="button" class="t20tk-ui-button" data-action="view" data-view="mobilias">${ico('package')}Mobílias</button>` : ''}${r.damaged && manage ? btn('repair', 'hammer', `Reparar (${tib(repairCost(r))})`) : ''}${gm && !r.damaged ? btn('damage', 'alert', 'Danificar') : ''}${gm ? btn('removeItem', 'trash', 'Demolir') : ''}</div>`;
  }

  #renderFurniture(base) {
    const state = stateOf(base);
    const manage = canManage(base);
    const gm = !!game.user?.isGM;
    const roomName = uid => (uid === 'exterior' ? 'Lado de fora' : state.rooms.find(r => r.uid === uid)?.name ?? 'guardada');
    const owned = state.furniture.length ? `<ol class="t20tk-bz-list">${state.furniture.map(f => {
      const m = mobiliaOf(f.id);
      const places = roomsFor(state, f.uid);
      if (f.room && !places.some(p => p.uid === f.room)) places.unshift({ uid: f.room, name: roomName(f.room) });
      const where = `<select name="room" data-furniture="${f.uid}" aria-label="Onde fica" ${manage ? '' : 'disabled'}>${opt('', 'Guardada (sem efeito)', !f.room)}${places.map(p => opt(p.uid, p.name, p.uid === f.room)).join('')}</select>`;
      const room = state.rooms.find(r => r.uid === f.room);
      const skills = m?.where['*']?.skillUp && room ? (comodoOf(room.id)?.changes ?? []).map(ch => ch.key.match(/^system\.pericias\.(\w+)\.bonus$/)?.[1]).filter(Boolean) : [];
      const choice = skills.length > 1 ? `<select name="choice" data-furniture="${f.uid}" aria-label="Qual bônus aumenta" ${manage ? '' : 'disabled'}>${skills.map(k => opt(k, `+1 em ${SKILL_LABELS[k] ?? k}`, k === (f.choice ?? skills[0]))).join('')}</select>` : '';
      return cardHTML({
        img: base.items.get(f.uid)?.img, name: f.name, status: f.room ? 'allowed' : 'review', meta: m?.short ?? 'Mobília do mestre (sem efeito automático)',
        side: `${where}${choice}${gm ? `<button type="button" class="t20tk-bz-link" data-action="removeItem" data-id="${f.uid}">Tirar</button>` : ''}`
      });
    }).join('')}</ol><p class="t20tk-bz-note">Mobílias mudam de cômodo entre aventuras; cada uma afeta um cômodo só por aventura.</p>` : '<p class="t20tk-bz-empty">Nenhuma mobília ainda.</p>';
    const catalog = `<ol class="t20tk-bz-list">${MOBILIAS.map(m => {
      const rooms = m.outside ? `lado de fora (até ${gargoyleLimit(state)})` : m.where['*'] ? 'qualquer cômodo' : Object.keys(m.where).map(id => comodoOf(id)?.name ?? id).join(', ');
      return cardHTML({
        ...this.#aboutCard('mobilia', m), name: m.name, source: m.homebrew ? 'Homebrew do mestre' : '', meta: `${m.short} • ${tib(m.price)}`, sub: `Onde: ${rooms}`, status: m.outside && !gargoyleLimit(state) ? 'blocked' : 'allowed',
        side: manage ? `<button type="button" class="t20tk-ui-button" data-action="buy" data-id="${m.id}"><i class="fa-solid fa-cart-shopping" inert></i> Comprar</button>` : ''
      });
    }).join('')}</ol>`;
    return `<section class="t20tk-fab-section">${sectionHead('package', 'Na base', state.furniture.length)}${owned}</section>
      ${manage ? this.#renderWork({ test: false }) : ''}
      <section class="t20tk-fab-section">${sectionHead('store', 'Comprar mobília')}<p class="t20tk-bz-note">Mobílias são itens comuns: compradas, fabricadas (equipamento de aventura) ou achadas como tesouro. Uma por cômodo (a sala de estar aceita três); o efeito depende do cômodo. Achou ou fabricou? O mestre marca "sem custo". Também dá para arrastar uma mobília do compêndio para esta janela.</p>${catalog}</section>`;
  }

  #renderNew() {
    const gm = !!game.user?.isGM;
    const a = this.actor;
    const modes = [['construir', `Construir (${tib(BUILD_COST)}, Nobreza CD ${BUILD_DC}, base mínima)`], ['comprar', `Comprar pronta (${BUY_FACTOR} × o custo)`], ...(gm ? [['receber', 'Recompensa do mestre (sem custo)']] : [])];
    if (!modes.some(([v]) => v === this.ui.mode)) this.ui.mode = 'construir';
    const special = tipoOf(this.ui.tipo)?.special ? tipoOf(this.ui.tipo) : null;
    if (special) this.ui.mode = gm ? 'receber' : 'construir';
    const porte = porteOf(this.ui.porte);
    const cost = this.ui.mode === 'construir' ? BUILD_COST : this.ui.mode === 'comprar' ? porte.cost * BUY_FACTOR : 0;
    const table = `<table class="t20tk-gr-table t20tk-ba-table"><thead><tr><th>Porte</th><th>Custo</th><th>Manutenção</th><th>Cômodos</th><th>Exemplos</th></tr></thead><tbody>${PORTES.map(p => `<tr><th scope="row">${p.label}</th><td>${tib(p.cost)}</td><td>${tib(p.upkeep)}</td><td>${p.rooms}</td><td>${escapeHtml(p.examples)}</td></tr>`).join('')}</tbody></table>`;
    const canAct = gm || (a?.isOwner && a.type === 'character');
    return `<section class="t20tk-fab-section" data-bases-new>${sectionHead('castle', 'Nova base')}
      <div class="t20tk-loja-grid">
        ${nameField(this, 'Nome', 'Ex.: Torre do Vigia')}
        ${ownerField(this, 'Residente', { none: gm ? 'ninguém por enquanto' : '' })}
        <label class="t20tk-pl-field">Tipo <select name="tipo">${TIPOS.map(t => opt(t.id, `${t.label} — ${t.short}`, t.id === this.ui.tipo)).join('')}${gm ? `<optgroup label="Bases de aventura (mestre)">${TIPOS_ESPECIAIS.map(t => opt(t.id, `${t.label} — ${t.short}`, t.id === this.ui.tipo)).join('')}</optgroup>` : ''}</select></label>
        <label class="t20tk-pl-field">Como <select name="mode">${modes.filter(([v]) => !special || v === 'receber').map(([v, l]) => opt(v, l, v === this.ui.mode)).join('')}</select></label>
        ${this.ui.mode === 'construir' || special ? '' : `<label class="t20tk-pl-field">Porte <select name="porte">${PORTES.map(p => opt(p.id, p.label, p.id === this.ui.porte)).join('')}</select></label>`}
      </div>
      <p class="t20tk-bz-note">${escapeHtml(tipoOf(this.ui.tipo)?.note ?? tipoOf(this.ui.tipo)?.reminder ?? '')} Custo: ${cost ? tib(cost) : 'nenhum'}${this.ui.mode === 'construir' ? ' (gasto mesmo se falhar; outros personagens podem ajudar no teste)' : ''}. ${a ? `${escapeHtml(a.name)} entra como residente.` : ''}</p>
    </section>
    ${this.ui.mode === 'receber' ? '' : this.#renderWork({ test: this.ui.mode === 'construir' })}
    <div class="t20tk-wz-chips t20tk-loja-actions"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="create" ${canAct ? '' : 'disabled'}><i class="fa-solid fa-chess-rook" inert></i> ${this.ui.mode === 'construir' ? 'Construir' : this.ui.mode === 'comprar' ? 'Comprar' : 'Criar'} a base</button></div>
    <section class="t20tk-fab-section">${sectionHead('scroll', 'Tabela 3-6: características de bases')}<div class="t20tk-mx-table">${table}</div></section>`;
  }

  /** Coluna lateral de quem ainda não tem base: o que a escolha atual custa e pede. */
  #renderNewSide() {
    const t = tipoOf(this.ui.tipo);
    const porte = porteOf(t?.porte ?? (this.ui.mode === 'construir' ? 'min' : this.ui.porte));
    const upkeep = t?.upkeep ?? porte.upkeep;
    const cost = this.ui.mode === 'construir' ? BUILD_COST : this.ui.mode === 'comprar' ? porte.cost * BUY_FACTOR : 0;
    const kv = [
      ['coins', 'Custo', cost ? tib(cost) : 'nenhum', 'gold'],
      ['dice', 'Teste', this.ui.mode === 'construir' ? `Nobreza CD ${BUILD_DC}` : 'nenhum'],
      ['home', 'Porte', porte.label],
      ['clock', 'Manutenção', upkeep ? `${tib(upkeep)} por aventura` : 'nenhuma'],
      ['package', 'Cômodos', String(t?.rooms ?? porte.rooms)],
      ...(t?.special ? [['shield', 'Segurança', `+${t.securityBase}`]] : [])
    ];
    return `<h4 class="t20tk-gr-sidehead">${ico('castle')}Resumo</h4>
      <ul class="t20tk-gr-kv">${kv.map(([i, l, v, tone]) => `<li>${ico(i)}<span>${l}</span><b${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(v)}</b></li>`).join('')}</ul>
      ${t ? `<p class="t20tk-gr-callout">${ico('star')}${escapeHtml(t.label)}: ${escapeHtml(t.short)}</p>` : ''}${t?.start ? `<p class="t20tk-bz-note">Já vem com: ${escapeHtml([...new Set(t.start)].map(id => `${comodoOf(id).name}${t.start.filter(x => x === id).length > 1 ? ' (2)' : ''}`).join(', '))}.</p>` : ''}${this.tipoHtml}
      ${t?.special ? '' : `<p class="t20tk-bz-note">Construir faz uma base mínima; para começar maior, compre pronta (${BUY_FACTOR} × o custo da tabela) ou amplie depois.</p>`}`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const el = this.element;
    const drop = el.querySelector('[data-bases-drop]');
    drop?.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('is-over'); });
    drop?.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop?.addEventListener('drop', async ev => {
      ev.preventDefault();
      drop.classList.remove('is-over');
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.type !== 'Actor' || !data.uuid) return;
      const actor = await fromUuid(data.uuid);
      if (actor?.type !== 'character') return ui.notifications.warn('Só personagens moram na base.');
      await this.#run(() => baseOp('residents', { baseId: this.base.id, add: [actor.id] }));
    });
  }

  async #onChange(ev) {
    const t = ev.target;
    const name = t?.name;
    if (!name) return;
    if (t.dataset.furniture) {
      if (name === 'room') await this.#run(() => baseOp('install', { baseId: this.base.id, itemId: t.dataset.furniture, room: t.value || null }));
      if (name === 'choice') await this.#run(() => baseOp('choice', { baseId: this.base.id, itemId: t.dataset.furniture, choice: t.value }));
      return this.render();
    }
    const occ = t.closest('[data-occupants]');
    if (occ) {
      const ids = [...occ.querySelectorAll('select')].map(s => s.value).filter(Boolean);
      await this.#run(() => baseOp('occupants', { baseId: this.base.id, itemId: occ.dataset.occupants, occupants: ids }));
      return this.render();
    }
    if (name === 'owner') { setActor(this, game.actors.get(t.value)); return this.render(); }
    if (name === 'rename') { if (t.value.trim()) await this.#run(() => this.place.update({ name: t.value.trim() })); return this.render(); }
    if (t.type === 'checkbox') this.ui[name] = t.checked;
    else if (name === 'bonus') this.ui.bonus = Math.floor(Number(t.value) || 0);
    else if (name === 'poolSpend') this.ui.poolSpend = Math.max(1, Math.floor(Number(t.value) || 1));
    else this.ui[name] = t.value;
    if (['mode', 'porte', 'tipo', 'nd', 'free', 'payer', 'skill'].includes(name)) this.render();
  }

  /** Item da Biblioteca solto na janela: abre a opção e pergunta antes de gastar. O item não é copiado com os efeitos. */
  async #onDropItem({ kind, name }) {
    const warn = text => { ui.notifications.warn(text); return true; };
    const gm = !!game.user?.isGM, base = this.base;
    const tipo = kind === 'tipo' ? tipoOf(name) : null;
    if (!base) {
      if (!tipo) return ['comodo', 'mobilia'].includes(kind) ? warn('Crie a base primeiro; depois solte o item na ficha dela.') : false;
      if (tipo.special && !gm) return warn(`Só o mestre entrega a base ${tipo.label}.`);
      Object.assign(this.ui, { tipo: tipo.id, ...(tipo.special ? { mode: 'receber' } : {}) });
      await this.render();
      return true;
    }
    if (!['tipo', 'comodo', 'mobilia'].includes(kind)) return false;
    if (!canManage(base)) return warn('Só residentes e o mestre mexem nesta base.');
    const { free, payer } = this.#work, state = stateOf(base);
    const ask = text => toolkitDialog().confirm({ window: { title: 'Bases' }, content: `<p>${escapeHtml(text)}</p>`, rejectClose: false });
    const who = `${sheetSkills(this.actor ?? {}).find(s => s.key === this.ui.skill)?.label ?? 'Nobreza'}`;
    const price = (cost, dc) => (free ? 'Sem custo nem teste.' : `Custa ${tib(cost)} (${payer.kind === 'stash' ? 'estoque do grupo' : game.actors.get(payer.id)?.name ?? 'quem paga'})${dc ? `, com ${who} CD ${dc}. Se o teste falhar, o dinheiro é gasto mesmo assim` : ''}.`);
    if (kind === 'tipo') {
      if (!tipo) return false;
      if (tipo.special || tipoOf(state.tipo)?.special) return warn('Bases de aventura não entram em reforma. Solte na janela Nova base.');
      if (tipo.id === state.tipo) return warn(`A base já é ${tipo.label}.`);
      const rf = reformCost(state);
      this.ui.reformTo = tipo.id;
      if (await ask(`Reformar ${base.name} para ${tipo.label}? ${price(rf.cost, rf.dc)}`)) await this.#run(() => reformBase({ ...this.#work, base, tipo: tipo.id }));
      this.render();
      return true;
    }
    if (kind === 'comodo') {
      const c = comodoByName(name);
      if (!c) return warn(`${name} não está entre os cômodos do Toolkit. O mestre pode cadastrar na janela Homebrew.`);
      Object.assign(this.ui, { view: 'comodos', about: `comodo:${c.id}` });
      await this.render();
      const check = canBuildRoom(state, c.id);
      if (!check.ok) return warn(`${c.name}: ${check.reason}`);
      if (await ask(`Construir ${c.name} em ${base.name}? ${price(priceFor(payer, c.cost), buildDCOf(state))}`)) await this.#run(() => buildRoom({ ...this.#work, base, comodo: c.id }));
      this.render();
      return true;
    }
    const m = MOBILIAS.find(x => fold(x.name) === fold(name));
    if (!m) return warn(`${name} não está entre as mobílias do Toolkit. O mestre pode cadastrar na janela Homebrew.`);
    Object.assign(this.ui, { view: 'mobilias', about: `mobilia:${m.id}` });
    await this.render();
    if (await ask(`Comprar ${m.name} para ${base.name}? ${price(priceFor(payer, m.price))}`)) await this.#buy(m);
    this.render();
    return true;
  }

  _onFirstRender() {
    installLibraryDrop(this, found => this.#onDropItem(found));
    this.element.addEventListener('change', ev => this.#onChange(ev));
    const relevant = doc => {
      const actor = doc?.documentName === 'Actor' ? doc : doc?.parent?.documentName === 'Actor' ? doc.parent : null;
      if (!actor) return false;
      return actor.type === 'bases' || actor.id === this.actor?.id || actor.id === getStash()?.id;
    };
    let timer = null;
    const refresh = doc => { if (!relevant(doc)) return; clearTimeout(timer); timer = setTimeout(() => this.rendered && this.render(), 150); };
    // PV e PM mudam o tempo todo no combate e esta janela não os mostra.
    for (const hook of ['createActor', 'deleteActor', 'updateActor', 'createItem', 'deleteItem', 'updateItem']) this._hooks.push([hook, Hooks.on(hook, (doc, change) => { if (hook === 'updateActor' && onlyIgnored(change, COMBAT_PATHS)) return; refresh(doc); })]);
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Bases:', error); ui.notifications.error(`Bases: ${error.message}`); return null; }
  }

  get #work() { return { actor: this.actor, payer: this.payer, skill: this.ui.skill, bonus: this.ui.bonus, free: !!(game.user?.isGM && this.ui.free) }; }

  static #onView(event, target) { this.ui.view = target.dataset.view; this.render(); }

  static async #onCreate(event, target) {
    target.disabled = true;
    const residents = this.actor?.type === 'character' ? [this.actor.id] : [];
    const res = await this.#run(() => constructBase({ ...this.#work, draftId: this.draft?.id ?? null, name: this.draft?.name ?? this.ui.name, tipo: this.ui.tipo, mode: this.ui.mode, porte: this.ui.porte, residents }));
    if (!res?.ok) return this.render();
    await arrived(() => { const a = game.actors.get(res.baseId); return a && !draftKind(a); });
    if (this.id !== 't20tk-bases-nova') return this.render(); // o ator novo virou o lugar: a janela é a mesma
    await openBases({ actor: this.actor, baseId: res.baseId });
    await this.close();
  }

  static async #onBuild(event, target) {
    target.disabled = true;
    await this.#run(() => buildRoom({ ...this.#work, base: this.base, comodo: target.dataset.id }));
    this.render();
  }

  #buy(m) {
    const room = m.outside && gargoyleLimit(stateOf(this.base)) ? 'exterior' : null;
    return this.#run(() => buyFurniture({ ...this.#work, base: this.base, mobilia: m.id, room }));
  }

  static async #onBuy(event, target) {
    target.disabled = true;
    await this.#buy(mobiliaOf(target.dataset.id));
    this.render();
  }

  static async #onPool(event, target) {
    target.disabled = true;
    await this.#run(() => baseOp('pool', { baseId: this.base.id, spend: target.dataset.mode === 'day' ? -1 : this.ui.poolSpend }));
    this.render();
  }

  /** Cartão do catálogo: abre (ou fecha) a descrição da Biblioteca no painel. */
  static #onDescribe(event, target) { this.ui.about = this.ui.about === target.dataset.uuid ? '' : target.dataset.uuid; this.render(); }

  static async #onUpgrade(event, target) {
    target.disabled = true;
    await this.#run(() => upgradeBase({ ...this.#work, base: this.base }));
    this.render();
  }

  static async #onReform(event, target) {
    const tipo = this.ui.reformTo || this.element.querySelector('select[name="reformTo"]')?.value;
    if (!tipo) return;
    target.disabled = true;
    await this.#run(() => reformBase({ ...this.#work, base: this.base, tipo }));
    this.render();
  }

  static async #onRepair(event, target) {
    target.disabled = true;
    await this.#run(() => repairRoom({ ...this.#work, base: this.base, itemId: target.dataset.id }));
    this.render();
  }

  static #onPickRoom(event, target) { this.ui.room = target.dataset.id; this.render(); }
  static #onGoBuild() { this.element.querySelector('[data-bases-build]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }

  static async #onDamage(event, target) { await this.#run(() => baseOp('damage', { baseId: this.base.id, itemId: target.dataset.id })); this.render(); }

  static async #onRemoveItem(event, target) {
    const item = this.base?.items.get(target.dataset.id);
    if (!item) return;
    const ok = await toolkitDialog().confirm({ window: { title: 'Bases' }, content: `<p>Tirar ${escapeHtml(item.name)} da base? Não devolve o dinheiro.</p>`, rejectClose: false });
    if (ok) await this.#run(() => baseOp('removeItem', { baseId: this.base.id, itemId: item.id }));
    this.render();
  }

  static async #onMoveIn() { if (this.actor) await this.#run(() => baseOp('residents', { baseId: this.base.id, add: [this.actor.id] })); this.render(); }
  static async #onMoveOut(event, target) { await this.#run(() => baseOp('residents', { baseId: this.base.id, remove: [target.dataset.id] })); this.render(); }
  static async #onAddGroup() { await this.#run(() => baseOp('residents', { baseId: this.base.id, add: groupMembers().map(m => m.id) })); this.render(); }

  static async #onAdventure(event, target) {
    target.disabled = true;
    await this.#run(() => startAdventure({ base: this.base, pay: this.ui.pay, payer: this.payer, free: !!this.ui.free }));
    this.render();
  }

  static async #onIncome(event, target) {
    target.disabled = true;
    await this.#run(() => collectIncome({ actor: this.actor, base: this.base, managed: this.ui.managed, receiver: this.payer }));
    this.render();
  }

  static #onOpenActor(event, target) {
    const a = game.actors.get(target.dataset.id);
    if (a?.testUserPermission(game.user, 'LIMITED')) a.sheet?.render(true);
  }
  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

/** Ficha de uma base. Sem `baseId`: a base onde o personagem mora, senão a primeira visível, senão a janela Nova base. */
export async function openBases({ actor = null, view = null, baseId = null, nova = false } = {}) {
  if (actor?.type === 'bases') { baseId ??= actor.id; actor = null; }
  nova ||= view === 'nova';
  const me = actingFor(actor), list = visibleBases();
  const base = nova ? null : baseId ? game.actors.get(baseId) ?? null : list.find(b => isResident(b, me)) ?? list[0] ?? null;
  if (draftKind(base)) return openWindow('t20tk-bases', base, options => new BasesApp({ actor: me, draftId: base.id, ...hostedWide(), ...options }), () => {});
  if (baseId && !base) throw new Error('Base não encontrada.');
  const who = base ? actingFor(actor, residentIds(base)) : me;
  return openWindow('t20tk-bases', base, options => new BasesApp({ actor: who, view, baseId: base?.id ?? null, ...hostedWide(), ...options }), app => {
    if (who && who !== app.actor) setActor(app, who);
    if (view && base) app.ui.view = view;
  });
}
