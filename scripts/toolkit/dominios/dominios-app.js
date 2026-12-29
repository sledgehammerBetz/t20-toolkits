/**
 * Domínios — janela do Toolkit (Heróis de Arton, p. 314–327).
 * Lista dos domínios; detalhes (nível, terreno, corte, popularidade, fortificação, tesouro em LO); turno de
 * domínio em três etapas (evento, impostos e manutenção, ações); construções, unidades, conselheiros, eventos em
 * aberto com batalhas simplificadas; e criar um domínio novo.
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { onlyIgnored, COMBAT_PATHS } from '../ui/live-refresh.js';
import { escapeHtml } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { cardHTML, metric, sectionHead } from '../ui/components.js';
import { formatTC, toTC, coinsOf, formatCoins } from '../core/wallet.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import { whoOf } from '../negocios/negocios-actions.js';
import {
  PAGE, CREATE_COST, CREATE_DC, LO, MAX_LEVEL, TERRENOS, CORTES, POPULARIDADES, CONSELHEIROS, CONSTRUCOES, GRUPOS, UNIDADES, TAX_LABELS,
  terrenoOf, corteOf, construcaoOf, conselheiroOf, unidadeOf, eventoOf, has, canBuild, buildCost, buildDC, governCost, maxLevel, maxBuildings,
  fortification, actionsLeft, actionsPerTurn, actionMod, upkeepOf, armyPower, taxFormula, buildingIncome, domainBenefits,
  beneficiaryOf, eventDC, battleMods, canRecruit
} from './dominios-rules.js';
import {
  getDomains, domainOp, createDomain, domainAction, rollDomainSkill, actionBonus, coexistLevel, domainCard, sculptorRegent
} from './dominios-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
const signed = v => `${v >= 0 ? '+' : ''}${v}`;
const SKILL_NAMES = { nobr: 'Nobreza', guer: 'Guerra', enga: 'Enganação', reli: 'Religião', mist: 'Misticismo', inti: 'Intimidação', atua: 'Atuação', dipl: 'Diplomacia', sobr: 'Sobrevivência', intu: 'Intuição', inve: 'Investigação' };

export class DominiosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-dominios',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-negocios-app', 't20tk-dominios-app'],
    tag: 'section',
    window: { title: 'Domínios', icon: 'fa-solid fa-chess-king', resizable: true },
    position: { width: 1020, height: 840 },
    actions: {
      pick: DominiosApp.#onPick,
      newDomain: DominiosApp.#onNew,
      create: DominiosApp.#onCreate,
      rollEvent: DominiosApp.#onEvent,
      taxes: DominiosApp.#onTaxes,
      endTurn: DominiosApp.#onEndTurn,
      act: DominiosApp.#onAct,
      build: DominiosApp.#onBuild,
      recruit: DominiosApp.#onRecruit,
      resolve: DominiosApp.#onResolve,
      battle: DominiosApp.#onBattle,
      dismiss: DominiosApp.#onDismiss,
      demolish: DominiosApp.#onDemolish,
      addAdvisor: DominiosApp.#onAdvisor,
      gmSave: DominiosApp.#onGmSave,
      removeDomain: DominiosApp.#onRemove,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: DominiosApp.#onOpenSheet
    }
  };

  constructor({ actor = null, id = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = {
      id, creating: false, payer: actor ? `actor:${actor.id}` : 'stash', bonus: 0, free: false,
      name: '', terrain: 'planicie', river: false, mystic: false, mysticElement: false, racial: false, coexistsWith: '',
      tax: 'medios', finance: 1, financeDir: 'toLO', levyCount: 1, unit: '', unitCount: 1, swapOut: '', swapIn: '', caravanDice: 1, helpers: 0,
      filter: 'all', advisor: ''
    };
    this._hooks = [];
  }

  get domain() {
    const list = getDomains();
    return list.find(d => d.id === this.ui.id) ?? list.find(d => d.regentId === this.actor?.id) ?? list[0] ?? null;
  }

  get wallet() {
    const [kind, id] = String(this.ui.payer).split(':');
    return kind === 'stash' ? { kind: 'stash' } : { kind: 'actor', id };
  }

  /** Quem rola os testes: o personagem aberto, se for o regente; senão o próprio regente (para o mestre). */
  get roller() {
    const d = this.domain;
    if (!d) return this.actor;
    if (this.actor?.id === d.regentId) return this.actor;
    return game.user?.isGM ? game.actors.get(d.regentId) ?? this.actor : this.actor;
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const list = getDomains();
    const d = this.ui.creating ? null : this.domain;
    if (d) this.ui.id = d.id;
    const name = id => game.actors.get(id)?.name ?? '—';
    const side = `<section class="t20tk-ng-side"><h4 class="t20tk-gr-sidehead">${ico('castle')}Domínios<span class="t20tk-grim-n">${list.length}</span></h4>
      ${list.length ? `<ol class="t20tk-bz-list">${list.map(x => cardHTML({ name: x.name, meta: `${x.mystic ? 'místico, ' : ''}nível ${x.level} • ${name(x.regentId)}`, sub: `${terrenoOf(x.terrain).name} • ${x.treasury} LO`, action: 'pick', uuid: x.id, selected: d?.id === x.id })).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhum domínio ainda.</p>'}
      <div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="newDomain"><i class="fa-solid fa-plus" inert></i> Novo domínio</button></div></section>`;
    const main = d ? this.#renderDomain(d) : this.#renderNew();
    return toolFrame({
      tool: 'dominios', extra: 't20tk-eng t20tk-negocios t20tk-dominios t20tk-mx', actor: this.actor,
      eyebrow: 'Domínios', title: d?.name ?? 'Novo domínio',
      stats: d ? [{ ico: 'up', label: 'Nível', value: String(d.level) }, { ico: 'coins', label: 'Tesouro', value: `${d.treasury} LO`, tone: 'gold' }, { ico: 'swords', label: 'Poder', value: String(armyPower(d)) }, { ico: 'home', label: 'Construções', value: `${d.buildings.length}/${maxBuildings(d)}` }] : [],
      subtitle: `Terras, corte, construções e tropas de um regente, turno a turno (${PAGE}).`
    }, `<div class="t20tk-gr-split t20tk-ng-cols"><div class="t20tk-gr-col t20tk-ng-main"><div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist"><button type="button" role="tab" data-action="pick" data-uuid="${escapeHtml(this.ui.id ?? '')}" aria-pressed="${!this.ui.creating && !!list.length}" ${list.length ? '' : 'disabled'}>${ico('castle')}Domínio</button><button type="button" role="tab" data-action="newDomain" aria-pressed="${!!this.ui.creating || !list.length}">${ico('plus')}Novo ${'Domínio'.toLowerCase()}</button></div><span class="t20tk-gr-tabsfill"></span></div>${main}</div><aside class="t20tk-gr-side">${side}</aside></div>`);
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

  #actionButton(d, { act, label, skill, dc, cost = '', extra = 0, note = '', disabled = false, fields = '' }) {
    const r = this.roller;
    const b = r ? actionBonus(d, r, skill, extra) : null;
    const value = Number(r?.system?.pericias?.[skill]?.value) || 0;
    const test = skill ? `${SKILL_NAMES[skill] ?? skill} ${signed(value + (b?.total ?? 0) + Number(this.ui.bonus || 0))} contra CD ${dc}` : 'sem teste';
    return `<div class="t20tk-ba-action t20tk-dm-act"><p><b>${escapeHtml(label)}</b> — ${escapeHtml(test)}${cost ? ` • ${escapeHtml(cost)}` : ''}${b?.advisor ? ` • conselheiro +${b.advisor}` : ''}${note ? `<br><small>${escapeHtml(note)}</small>` : ''}</p>
      ${fields}<button type="button" class="t20tk-ui-button" data-action="act" data-act="${act}" ${disabled ? 'disabled' : ''}>Fazer</button></div>`;
  }

  #renderDomain(d) {
    const gm = !!game.user?.isGM;
    const regent = game.actors.get(d.regentId);
    const mine = gm || !!regent?.isOwner;
    const t = terrenoOf(d.terrain);
    const mod = actionMod(d);
    const max = maxLevel(d, coexistLevel(d));
    const metrics = `<div class="t20tk-metrics">
      ${metric('Regente', regent?.name ?? '—')}${metric('Nível', `${d.level} / ${max}`)}${metric('Terreno', `${t.name}${d.river ? ' com rio ou mar' : ''}`)}
      ${metric('Corte', corteOf(d.corte).name)}${d.mystic ? metric('Tipo', 'Místico') : metric('Popularidade', `${POPULARIDADES[d.popularity].name}${d.revolt ? ' (revolta!)' : ''}`)}
      ${metric('Fortificação', signed(fortification(d)))}${metric('Tesouro', `${d.treasury} LO`)}${metric('Poder', armyPower(d))}
      ${metric('Construções', `${d.buildings.length} / ${maxBuildings(d)}`)}${metric('Ações de domínio', `${signed(mod.total)} nos testes`)}
    </div>
    ${mod.parts.length ? `<p class="t20tk-bz-note">Modificador das ações: ${mod.parts.map(p => `${escapeHtml(p.name)} ${signed(p.value)}`).join(', ')}.</p>` : ''}`;
    const header = `<section class="t20tk-fab-section">${sectionHead('castle', 'Resumo')}${metrics}
      ${mine ? `<label class="t20tk-pl-field">Nome <input type="text" name="rename" value="${escapeHtml(d.name)}"></label>` : ''}</section>`;
    if (!mine) return `${header}${this.#renderBuildings(d, false)}`;
    return `${header}${this.#renderTurn(d)}${this.#renderEvents(d)}${this.#renderBuildings(d, true)}${this.#renderCourt(d)}${this.#renderUnits(d)}${this.#renderBenefits(d)}${gm ? this.#renderGm(d) : ''}`;
  }

  #renderTurn(d) {
    const tn = d.turn;
    const left = actionsLeft(d);
    const g = governCost(d, coexistLevel(d));
    const up = upkeepOf(d);
    const incomes = buildingIncome(d).map(b => `${b.name} ${b.formula}`).join(', ');
    const r = this.roller;
    // Etapa 6 (M5): os três <h4> numerados viraram a barra de passos do Figma (Linha · Evento) e cada passo, uma linha de ação.
    const eventDone = d.level < 3 || !!tn.eventDone;
    const step1 = `<div class="t20tk-ba-action t20tk-dm-act"><p><b>Evento</b>${d.level < 3 ? '<br><small>Domínios de nível 1 ou 2 não têm eventos.</small>' : ''}</p>
      ${d.level < 3 ? '' : `<button type="button" class="t20tk-ui-button" data-action="rollEvent" ${tn.eventDone ? 'disabled' : ''}><i class="fa-solid fa-dice-d20" inert></i> Rolar evento (d%)</button>`}</div>`;
    const step2 = `<div class="t20tk-ba-action t20tk-dm-act"><p><b>Impostos e manutenção</b></p><div class="t20tk-loja-grid">
        ${d.mystic ? `<p class="t20tk-bz-note">Místico: rende ${d.level} LO (1 por nível).</p>` : `<label class="t20tk-pl-field">Impostos <select name="tax">${Object.entries(TAX_LABELS).map(([k, l]) => opt(k, `${l} (${taxFormula(d, k)} LO${k === 'baixos' ? ', popularidade +1' : k === 'altos' ? ', popularidade −1' : ''})`, k === this.ui.tax)).join('')}</select></label>`}
      </div>
      <p class="t20tk-bz-note">${incomes ? `Rendimentos: ${escapeHtml(incomes)}. ` : ''}Manutenção: corte ${up.court} LO${up.units.length ? `, unidades ${up.units.reduce((s, u) => s + u.count * u.each, 0)} LO` : ''}. Corte sem manutenção cai uma categoria (−5 nas ações neste turno); unidade sem manutenção é perdida.${d.caravan ? ` Caravana na estrada (${d.caravan.dice}d4): o regente testa Nobreza contra CD ${20 + d.caravan.dice}.` : ''}</p>
      <button type="button" class="t20tk-ui-button" data-action="taxes" ${tn.taxesDone ? 'disabled' : ''}><i class="fa-solid fa-coins" inert></i> Cobrar e pagar manutenção</button></div>`;
    const done = [eventDone, !!tn.taxesDone, !left];
    const now = done.indexOf(false);
    const stage = (i, label, icon) => `<span class="t20tk-gr-stage${done[i] ? ' is-done' : now === i ? ' is-now' : ''}" role="listitem"${now === i ? ' aria-current="step"' : ''}><i>${done[i] ? ico('check') : ico(icon)}</i>${label}</span>`;
    const line = '<span class="t20tk-gr-stage-line" aria-hidden="true"></span>';
    const stepper = `<div class="t20tk-gr-stages t20tk-dm-stages" role="list" aria-label="Passos do turno">${stage(0, 'Evento', 'dice')}${line}${stage(1, 'Impostos e manutenção', 'coins')}${line}${stage(2, 'Ações de domínio', 'zap')}</div>`;
    const acts = [
      this.#actionButton(d, { act: 'govern', label: g ? `Governar (nível ${g.level})` : 'Governar', skill: 'nobr', dc: g?.dc ?? 0, cost: g ? `${g.cost} LO` : '', extra: g?.bathBonus ?? 0, note: g ? `Uma vez por turno; o LO é gasto mesmo se falhar.${g.bathBonus ? ' Banhos públicos: +5.' : ''}` : `Nível máximo para ${terrenoOf(d.terrain).name.toLowerCase()}.`, disabled: !g || tn.governed || !left }),
      this.#actionButton(d, { act: 'courtUp', label: 'Aumentar corte', skill: 'nobr', dc: 20, cost: '1 LO', disabled: d.corte === 'rica' || !left }),
      d.mystic ? '' : this.#actionButton(d, { act: 'festival', label: 'Festival', skill: 'atua', dc: 20 + d.level, cost: '1 LO', note: 'Popularidade +1.', disabled: !left }),
      d.mystic ? '' : this.#actionButton(d, { act: 'extort', label: 'Extorquir', skill: 'inti', dc: 20 + d.level, note: `1d6 + ${d.level} LO; popularidade −1.`, disabled: !left }),
      d.mystic ? '' : this.#actionButton(d, { act: 'levy', label: 'Convocar camponeses', skill: null, dc: 0, cost: '1 LO', note: '1d6 unidades até o fim do turno; popularidade −1.', disabled: !left }),
      this.#actionButton(d, { act: 'finance', label: 'Finanças', skill: 'nobr', dc: 20, note: `T$ ${LO.toLocaleString('pt-BR')} = 1 LO.`, disabled: !left, fields: `<div class="t20tk-loja-grid">${this.#walletField('Carteira')}<label class="t20tk-pl-field">Sentido <select name="financeDir">${opt('toLO', 'Tibares → LO', this.ui.financeDir === 'toLO')}${opt('toTibares', 'LO → tibares', this.ui.financeDir === 'toTibares')}</select></label><label class="t20tk-pl-field">LO <input type="number" name="finance" min="1" step="1" value="${this.ui.finance}"></label></div>` }),
      corteOf(d.corte).advisors && d.advisors.length ? this.#actionButton(d, { act: 'courtSwap', label: 'Trocar conselheiro', skill: 'nobr', dc: 20, disabled: !left, fields: `<div class="t20tk-loja-grid"><label class="t20tk-pl-field">Sai <select name="swapOut">${d.advisors.map(a => opt(a, conselheiroOf(a).name, a === this.ui.swapOut)).join('')}</select></label><label class="t20tk-pl-field">Entra <select name="swapIn">${CONSELHEIROS.filter(c => !d.advisors.includes(c.id)).map(c => opt(c.id, `${c.name} (${SKILL_NAMES[c.skill]})`, c.id === this.ui.swapIn)).join('')}</select></label></div>` }) : '',
      d.corte !== 'inexistente' ? this.#actionButton(d, { act: 'courtDown', label: 'Diminuir corte', skill: 'nobr', dc: 20, disabled: !left }) : '',
      has(d, 'caravancara') ? this.#actionButton(d, { act: 'caravan', label: 'Caravana', skill: null, dc: 0, cost: 'até 1d4 LO por nível', note: 'O retorno vem na próxima etapa de impostos.', disabled: !left || !!d.caravan, fields: `<label class="t20tk-pl-field">Dados (até ${d.level}) <input type="number" name="caravanDice" min="1" max="${d.level}" step="1" value="${this.ui.caravanDice}"></label>` }) : ''
    ].join('');
    return `<section class="t20tk-fab-section t20tk-dm-turn">${sectionHead('clock', `Turno de domínio ${tn.n}`)}
      ${r ? '' : '<p class="t20tk-bz-note">Abra pela ficha do regente para rolar os testes.</p>'}
      <div class="t20tk-loja-grid"><label class="t20tk-pl-field">Bônus extra nos testes <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label>
      ${game.user?.isGM ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo, sem teste e sem gastar ação (mestre)</label>` : ''}</div>
      ${stepper}${step1}${step2}
    </section>
    <section class="t20tk-fab-section t20tk-dm-turn t20tk-dm-acts">${sectionHead('zap', 'Ações do turno', `${left} / ${actionsPerTurn(d)}`)}
      <p class="t20tk-bz-note">Construir e recrutar ficam nas seções abaixo. Ações com teste e gasto pagam mesmo se falharem.</p>${acts}
      ${tn.log.length ? `<details class="t20tk-dm-log"><summary>Registro do turno</summary><ul class="t20tk-ba-list">${tn.log.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul></details>` : ''}
      <div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="endTurn"><i class="fa-solid fa-hourglass-end" inert></i> Encerrar o turno</button></div>
      <p class="t20tk-bz-note">Encerrar aplica o que ficou sem resolver (monstro, intriga, justiça, questão comercial), os bandidos, a revolta, e manda os camponeses para casa. Um turno acontece no fim de cada aventura (ou a cada estação).</p>
    </section>`;
  }

  #renderEvents(d) {
    if (!d.events.length) return '';
    const gm = !!game.user?.isGM;
    const power = armyPower(d) + Number(this.ui.helpers || 0);
    const items = d.events.map(e => {
      const ev = eventoOf(e.id);
      let side = '';
      if (ev.battle) {
        const m = battleMods({ power, enemyPower: e.power, fort: fortification(d) });
        side = `<button type="button" class="t20tk-ui-button" data-action="battle" data-key="${e.key}">Batalhar</button>`;
        return cardHTML({ name: ev.name, meta: `Poder ${e.power} • líder Guerra +${e.leader}`, sub: `Seu Poder ${power}, Fortificação +${fortification(d)}: você ${signed(m.regentBonus)}, eles ${signed(m.enemyBonus)}.${e.id === 'bandidos' ? ' Gasta uma ação.' : ''}`, side: `${side}${gm ? `<button type="button" class="t20tk-bz-link" data-action="dismiss" data-key="${e.key}">Tirar</button>` : ''}` });
      }
      const skills = ev.skills ?? [];
      side = skills.map(s => `<button type="button" class="t20tk-ui-button" data-action="resolve" data-key="${e.key}" data-skill="${s}">${SKILL_NAMES[s]} CD ${eventDC(d.level)}</button>`).join('');
      return cardHTML({ name: ev.name, meta: ev.ongoing ? 'Até ser resolvido' : 'Neste turno', sub: ev.text, side: `${side}${gm ? `<button type="button" class="t20tk-bz-link" data-action="dismiss" data-key="${e.key}">Tirar</button>` : ''}` });
    }).join('');
    return `<section class="t20tk-fab-section">${sectionHead('alert', 'Eventos em aberto', d.events.length)}
      <label class="t20tk-pl-field">Poder de quem ajuda (iniciante 1, veterano 2, campeão 5, lenda 10) <input type="number" name="helpers" min="0" step="1" value="${this.ui.helpers}"></label>
      <ol class="t20tk-bz-list">${items}</ol>
      <p class="t20tk-bz-note">Batalha simplificada: teste oposto de Guerra; quem tem mais Poder soma a diferença e o regente soma a Fortificação.</p></section>`;
  }

  #renderBuildings(d, mine) {
    const gm = !!game.user?.isGM;
    const people = [...new Set([d.regentId, ...getGroup().members])].map(id => game.actors.get(id)).filter(Boolean);
    const owned = d.buildings.length ? `<ol class="t20tk-bz-list">${d.buildings.map(id => {
      const c = construcaoOf(id);
      let side = '';
      if (c.choice) side += `<select name="choice" data-building="${c.id}" ${mine ? '' : 'disabled'}>${Object.entries(c.choice).map(([k, l]) => opt(k, l, (d.choices[c.id] ?? Object.keys(c.choice)[0]) === k)).join('')}</select>`;
      if (gm) side += `<select name="assign" data-building="${c.id}" title="Quem recebe (Domínios e o Grupo)">${people.map(p => opt(p.id, p.id === d.regentId ? `${p.name} (regente)` : p.name, beneficiaryOf(d, c.id) === p.id)).join('')}</select><button type="button" class="t20tk-bz-link" data-action="demolish" data-building="${c.id}">Tirar</button>`;
      else if (beneficiaryOf(d, c.id) !== d.regentId) side += `<small>para ${escapeHtml(game.actors.get(beneficiaryOf(d, c.id))?.name ?? '—')}</small>`;
      return cardHTML({ name: c.name, meta: c.short, sub: c.reminder ?? '', side });
    }).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhuma construção ainda.</p>';
    if (!mine) return `<section class="t20tk-fab-section">${sectionHead('home', 'Construções', d.buildings.length)}${owned}</section>`;
    const left = actionsLeft(d);
    const groups = Object.entries(GRUPOS).filter(([k]) => !d.mystic || ['mist', 'reli'].includes(k));
    const filter = this.ui.filter;
    const sculptor = sculptorRegent(d);
    const catalog = groups.filter(([k]) => filter === 'all' || filter === k || filter === 'ok').map(([k, label]) => {
      const rows = CONSTRUCOES.filter(c => c.skill === k && !has(d, c.id)).map(c => ({ c, check: canBuild(d, c.id, sculptor) })).filter(x => filter !== 'ok' || x.check.ok);
      if (!rows.length) return '';
      return `<h4>${label} <small>(teste de ${label}, CD ${buildDC(d)})</small></h4><ol class="t20tk-bz-list">${rows.map(({ c, check }) => {
        const pre = [...c.needs.map(n => construcaoOf(n)?.name), ...(c.terrain ? [c.terrain.map(x => terrenoOf(x).name).join(' ou ')] : [])].filter(Boolean).join(', ');
        const cost = buildCost(c, sculptor), afford = d.treasury >= cost;
        return cardHTML({ name: `${c.name} — ${cost} LO`, source: c.homebrew ? 'Homebrew do mestre' : '', meta: c.short, status: check.ok ? 'allowed' : 'blocked', sub: [pre ? `Pré-requisito: ${pre}` : '', check.ok ? (afford ? '' : 'Falta LO no tesouro.') : check.reason].filter(Boolean).join(' • '),
          side: `<button type="button" class="t20tk-ui-button" data-action="build" data-building="${c.id}" ${check.ok && (afford || this.ui.free) && (left || this.ui.free) ? '' : 'disabled'}>Construir</button>` });
      }).join('')}</ol>`;
    }).join('');
    return `<section class="t20tk-fab-section">${sectionHead('home', 'Construções', `${d.buildings.length} / ${maxBuildings(d) + (sculptor ? 1 : 0)}`)}${owned}
      ${gm ? '<p class="t20tk-bz-note">Regra opcional "Domínios e o Grupo": escolha quem recebe cada construção (cada uma vale para um personagem só).</p>' : ''}</section>
      <section class="t20tk-fab-section">${sectionHead('hammer', 'Construir')}
      <label class="t20tk-pl-field">Mostrar <select name="filter">${opt('all', 'Todas', filter === 'all')}${opt('ok', 'Só as disponíveis', filter === 'ok')}${groups.map(([k, l]) => opt(k, l, filter === k)).join('')}</select></label>
      ${catalog || '<p class="t20tk-bz-empty">Nada a mostrar.</p>'}</section>`;
  }

  #renderCourt(d) {
    const c = corteOf(d.corte);
    const slots = c.advisors - d.advisors.length;
    const list = d.advisors.length ? `<ul class="t20tk-ba-list">${d.advisors.map(a => `<li><b>${escapeHtml(conselheiroOf(a).name)}</b>: treinado em ${SKILL_NAMES[conselheiroOf(a).skill]} nas ações de domínio</li>`).join('')}</ul>` : '';
    return `<section class="t20tk-fab-section">${sectionHead('crown', `Corte ${c.name.toLowerCase()}`)}
      <p class="t20tk-bz-note">${CORTES.map(x => `${x.name}: ${x.upkeep} LO${x.mod ? `, ${x.mod} nas ações` : ''}${x.advisors ? `, ${x.advisors} conselheiro${x.advisors > 1 ? 's' : ''}` : ''}${x.actions ? ', +1 ação' : ''}`).join(' • ')}.</p>
      ${list}
      ${slots > 0 ? `<div class="t20tk-loja-grid"><label class="t20tk-pl-field">Novo conselheiro <select name="advisor">${opt('', '— escolha —', !this.ui.advisor)}${CONSELHEIROS.filter(x => !d.advisors.includes(x.id)).map(x => opt(x.id, `${x.name} (${SKILL_NAMES[x.skill]})`, x.id === this.ui.advisor)).join('')}</select></label><button type="button" class="t20tk-ui-button" data-action="addAdvisor">Chamar (${slots} vaga${slots > 1 ? 's' : ''})</button></div>` : ''}
    </section>`;
  }

  #renderUnits(d) {
    const left = actionsLeft(d);
    const rows = UNIDADES.map(u => `<tr><td>${escapeHtml(u.name)}</td><td>${d.units[u.id] ?? 0}</td><td>${u.building ? escapeHtml(construcaoOf(u.building).name) : 'convocar'}</td><td>${u.cost || '—'}</td><td>${u.upkeep || '—'}</td><td>${u.power}</td><td>${u.move}</td><td>${u.defense}</td><td>${u.damage}</td></tr>`).join('');
    const can = UNIDADES.filter(u => u.building && has(d, u.building));
    if (!can.some(u => u.id === this.ui.unit)) this.ui.unit = can[0]?.id ?? '';
    const check = this.ui.unit ? canRecruit(d, this.ui.unit, this.ui.unitCount) : null;
    return `<section class="t20tk-fab-section">${sectionHead('swords', 'Unidades militares', `Poder ${armyPower(d)}`)}
      <div class="t20tk-mx-table"><table class="t20tk-dm-units"><thead><tr><th>Tropa</th><th>Tem</th><th>Construção</th><th>Custo</th><th>Manut.</th><th>Poder</th><th>Desl.</th><th>Def.</th><th>Dano</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="t20tk-bz-note">Em aventuras, cada unidade é um capanga de 10 membros, usada numa cena; leve até ${d.level} (nível do domínio). Não contam no limite de parceiros.</p>
      ${can.length ? `<div class="t20tk-loja-grid"><label class="t20tk-pl-field">Recrutar <select name="unit">${can.map(u => opt(u.id, `${u.name} (${u.cost} LO)`, u.id === this.ui.unit)).join('')}</select></label>
        <label class="t20tk-pl-field">Quantas (até ${d.level}) <input type="number" name="unitCount" min="1" max="${d.level}" step="1" value="${this.ui.unitCount}"></label>
        <button type="button" class="t20tk-ui-button" data-action="recruit" ${check?.ok && (left || this.ui.free) ? '' : 'disabled'}>Recrutar${check?.ok ? ` (${check.cost} LO)` : ''}</button></div>
        ${check && !check.ok ? `<p class="t20tk-bz-note">${escapeHtml(check.reason)}</p>` : ''}` : '<p class="t20tk-bz-note">Construa campo de treinamento, canil, esconderijo, pista de arquearia, pista de justa ou torre de guarnição para recrutar.</p>'}
    </section>`;
  }

  #renderBenefits(d) {
    const ids = [...new Set([d.regentId, ...Object.values(d.assign)])];
    const blocks = ids.map(id => game.actors.get(id)).filter(Boolean).map(a => {
      const ben = domainBenefits(d, { id: a.id, ...whoOf(a) });
      if (!ben.sources.length && !ben.reminders.length) return '';
      return `<h4>${escapeHtml(a.name)}</h4>
        ${ben.sources.length ? `<ul class="t20tk-ba-list">${ben.sources.map(s => `<li><b>${escapeHtml(s.name)}</b>: ${escapeHtml(s.text)}</li>`).join('')}</ul>` : ''}
        ${ben.reminders.length ? `<ul class="t20tk-ba-list is-reminders">${ben.reminders.map(s => `<li><b>${escapeHtml(s.name)}</b>: ${escapeHtml(s.text)}</li>`).join('')}</ul>` : ''}`;
    }).join('');
    if (!blocks) return '';
    return `<section class="t20tk-fab-section">${sectionHead('star', 'Benefícios')}${blocks}
      <p class="t20tk-bz-note">Os números já estão na ficha, no efeito "Estruturas" (com bases e negócios, cada bônus vale o maior, sem somar). Os lembretes são à mão.</p></section>`;
  }

  #renderGm(d) {
    const domains = getDomains().filter(x => !x.mystic && x.id !== d.id);
    return `<section class="t20tk-fab-section t20tk-dm-gm">${sectionHead('gear', 'Mestre')}
      <p class="t20tk-bz-note">Para domínios conquistados, eventos jogados como aventura ou correções.</p>
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Nível <input type="number" name="gm-level" min="0" max="${MAX_LEVEL}" step="1" value="${d.level}"></label>
        <label class="t20tk-pl-field">Tesouro (LO) <input type="number" name="gm-treasury" step="0.25" value="${d.treasury}"></label>
        <label class="t20tk-pl-field">Corte <select name="gm-corte">${CORTES.map(c => opt(c.id, c.name, c.id === d.corte)).join('')}</select></label>
        ${d.mystic ? '' : `<label class="t20tk-pl-field">Popularidade <select name="gm-popularity">${POPULARIDADES.map((p, i) => opt(String(i), p.name, i === d.popularity)).join('')}</select></label>`}
        <label class="t20tk-pl-field">Terreno <select name="gm-terrain">${TERRENOS.map(x => opt(x.id, x.name, x.id === d.terrain)).join('')}</select></label>
        ${d.mystic ? `<label class="t20tk-pl-field">Divide a terra com <select name="gm-coexists">${opt('', 'ninguém', !d.coexistsWith)}${domains.map(x => opt(x.id, x.name, x.id === d.coexistsWith)).join('')}</select></label>` : ''}
      </div>
      <div class="t20tk-wz-chips">
        <label class="t20tk-bz-check"><input type="checkbox" name="gm-river" ${d.river ? 'checked' : ''}> Rio ou mar (+1 nível máximo)</label>
        <label class="t20tk-bz-check"><input type="checkbox" name="gm-racial" ${d.racial ? 'checked' : ''}> Raça ligada ao terreno (floresta/subterrâneo até 6)</label>
        <label class="t20tk-bz-check"><input type="checkbox" name="gm-element" ${d.mysticElement ? 'checked' : ''}> Elemento místico (+1 potencial)</label>
        ${d.mystic ? '' : `<label class="t20tk-bz-check"><input type="checkbox" name="gm-revolt" ${d.revolt ? 'checked' : ''}> Revolta</label>`}
      </div>
      <div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="gmSave">Salvar</button><button type="button" class="t20tk-bz-link" data-action="removeDomain">Apagar o domínio</button></div>
    </section>`;
  }

  #renderNew() {
    const a = this.actor;
    const gm = !!game.user?.isGM;
    const can = !!a && (gm || a.isOwner) && a.type === 'character';
    const domains = getDomains().filter(x => !x.mystic);
    const t = terrenoOf(this.ui.terrain);
    return `<section class="t20tk-fab-section">${sectionHead('castle', 'Novo domínio')}
      <p class="t20tk-bz-note">Primeiro, terras virgens (conquistadas numa aventura). Depois, uma ação de domínio, ${formatTC(toTC(CREATE_COST))} e Nobreza CD ${CREATE_DC}: domínio de nível 1, corte inexistente, popularidade tolerada, sem tesouro nem construções. O dinheiro é gasto mesmo se falhar. ${a ? `Regente: ${escapeHtml(a.name)}.` : 'Abra pela ficha do regente.'}</p>
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Nome <input type="text" name="name" value="${escapeHtml(this.ui.name)}" placeholder="Ex.: Baronato de Pedravale"></label>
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
    <div class="t20tk-wz-chips t20tk-loja-actions"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="create" ${can ? '' : 'disabled'}><i class="fa-solid fa-chess-king" inert></i> Criar o domínio</button></div>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  async #onChange(ev) {
    const t = ev.target;
    const d = this.domain;
    if (t.name === 'rename' && d) { await this.#run(() => domainOp('rename', { id: d.id, name: t.value })); return; }
    if (t.name === 'choice' && d) { await this.#run(() => domainOp('choice', { id: d.id, building: t.dataset.building, value: t.value })); return; }
    if (t.name === 'assign' && d) { await this.#run(() => domainOp('assign', { id: d.id, building: t.dataset.building, actorId: t.value })); return; }
    if (!t.name || t.name.startsWith('gm-')) return;
    if (t.type === 'checkbox') this.ui[t.name] = t.checked;
    else if (['bonus', 'finance', 'unitCount', 'caravanDice', 'helpers'].includes(t.name)) this.ui[t.name] = Math.floor(Number(t.value) || 0);
    else this.ui[t.name] = t.value;
    if (['free', 'payer', 'filter', 'mystic', 'terrain', 'unit', 'unitCount', 'helpers', 'bonus'].includes(t.name)) this.render();
  }

  _onFirstRender() {
    this.element.addEventListener('change', ev => this.#onChange(ev));
    let timer = null;
    const refresh = doc => {
      const actor = doc?.documentName === 'Actor' ? doc : doc?.parent;
      if (actor && actor.id !== this.actor?.id && actor.id !== this.domain?.regentId && actor.id !== getStash()?.id) return;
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

  static #onPick(event, target) { this.ui.id = target.dataset.uuid; this.ui.creating = false; this.render(); }
  static #onNew() { this.ui.creating = true; this.render(); }

  static async #onCreate(event, target) {
    target.disabled = true;
    const u = this.ui;
    const res = await this.#run(() => createDomain({ actor: this.actor, name: u.name, terrain: u.terrain, river: u.river, mystic: u.mystic, mysticElement: u.mysticElement, racial: u.racial, coexistsWith: u.coexistsWith || null, payer: this.wallet, bonus: u.bonus, free: this.#free }));
    if (res?.ok) { this.ui.id = res.id; this.ui.creating = false; this.ui.name = ''; }
    this.render();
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
      return domainOp('taxes', { id: d.id, level: this.ui.tax, caravanTest });
    });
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
      const base = { actor, id: d.id, free, bonus };
      switch (act) {
        case 'govern': { const g = governCost(d, coexistLevel(d)); return domainAction({ ...base, op: 'govern', skill: 'nobr', dc: g.dc, extra: g.bathBonus, title: `governar (nível ${g.level})` }); }
        case 'courtUp': return domainAction({ ...base, op: 'court', payload: { mode: 'up' }, skill: 'nobr', dc: 20, title: 'aumentar corte' });
        case 'courtDown': return domainAction({ ...base, op: 'court', payload: { mode: 'down' }, skill: 'nobr', dc: 20, title: 'diminuir corte' });
        case 'courtSwap': return domainAction({ ...base, op: 'court', payload: { mode: 'swap', replace: this.ui.swapOut || d.advisors[0], advisor: this.ui.swapIn || null }, skill: 'nobr', dc: 20, title: 'trocar conselheiro' });
        case 'festival': return domainAction({ ...base, op: 'festival', skill: 'atua', dc: 20 + d.level, title: 'festival' });
        case 'extort': return domainAction({ ...base, op: 'extort', skill: 'inti', dc: 20 + d.level, title: 'extorquir' });
        case 'finance': return domainAction({ ...base, op: 'finance', payload: { direction: this.ui.financeDir, amount: this.ui.finance, wallet: this.wallet }, skill: 'nobr', dc: 20, title: 'finanças' });
        case 'levy': return domainOp('levy', { id: d.id, free });
        case 'caravan': return domainOp('caravan', { id: d.id, dice: this.ui.caravanDice, free });
      }
      return null;
    });
    if (res) {
      const label = target.closest('.t20tk-dm-act')?.querySelector('b')?.textContent ?? 'Ação';
      const rows = [['Custo', res.cost ? `${res.cost} LO` : ''], ['Ganho', res.gain ? `${res.gain} LO` : ''], ['Unidades', res.units ? String(res.units) : ''], ['Nível', res.level ? String(res.level) : '']];
      await domainCard(this.roller, { tone: res.ok ? 'success' : 'warning', title: `${d.name}: ${label}`, subtitle: res.ok ? 'feito' : 'o teste falhou', rows });
    }
    this.render();
  }

  static async #onBuild(event, target) {
    const d = this.domain;
    const c = construcaoOf(target.dataset.building);
    target.disabled = true;
    const res = await this.#run(() => domainAction({ actor: this.#need(), id: d.id, op: 'build', payload: { building: c.id }, skill: c.skill, dc: buildDC(d), bonus: this.ui.bonus, title: `construir ${c.name.toLowerCase()}`, free: this.#free }));
    if (res) await domainCard(this.roller, { tone: res.ok ? 'success' : 'warning', title: res.ok ? `${d.name}: ${c.name}` : `${d.name}: a obra não saiu`, rows: [['Custo', `${res.cost} LO`], ['Benefício', c.short]] });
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
    const res = await this.#run(() => domainAction({ actor: this.#need(), id: d.id, op: 'resolve', payload: { key: e.key }, skill: target.dataset.skill, dc: eventDC(d.level), bonus: this.ui.bonus, title: eventoOf(e.id).name.toLowerCase(), free: this.#free }));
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
    if (res) await domainCard(this.roller, { tone: res.win ? 'success' : 'error', title: `${d.name}: ${res.name}`, rows: [['Regente', String(res.regent)], ['Inimigo', String(res.enemy)], ['Poder', `${res.power} × ${res.enemyPower}`]], note: [res.text, ...res.effects].join(' ') });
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
    if (ok) { await this.#run(() => domainOp('remove', { id: d.id })); this.ui.id = null; }
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openDominios({ actor = null, id = null, alone = false } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const existing = foundry.applications.instances.get('t20tk-dominios');
  if (existing) {
    if (actor) existing.actor = actor;
    if (id) { existing.ui.id = id; existing.ui.creating = false; }
    if (existing.rendered) existing.render();
    return reopen(existing);
  }
  const app = new DominiosApp({ actor, id, ...hosted({ alone }) });
  await present(app);
  return app;
}
