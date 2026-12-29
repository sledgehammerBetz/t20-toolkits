/**
 * Negócios — janela do Toolkit (Fim dos Tempos, p. 309–312).
 * Lista dos negócios, detalhes (nível, ativos, escolhas, quem tem acesso, benefícios), subir de nível, rendimento,
 * Cassino e Mercado Multinivelado, e abrir um negócio novo (ou a partir de uma base do tipo Empreendimento).
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { onlyIgnored, COMBAT_PATHS } from '../ui/live-refresh.js';
import { escapeHtml, fold } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { cardHTML, metric, sectionHead } from '../ui/components.js';
import { formatTC, toTC, coinsOf, formatCoins } from '../core/wallet.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import { worldBases } from '../bases/bases-actions.js';
import {
  ATIVOS, CREATE_COST, CREATE_DC, MAX_LEVEL, PAGE, ativoOf, canTakeAsset, freeSlots, levelUpCost, incomeOf, businessBenefits,
  beneficiaries, has, logLines
} from './negocios-rules.js';
import {
  getBusinesses, businessOp, createBusiness, levelUpBusiness, collectBusinessIncome, gamble, whoOf, linkedBusiness
} from './negocios-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const tib = v => formatTC(toTC(v));
const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;

export class NegociosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-negocios',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-negocios-app'],
    tag: 'section',
    window: { title: 'Negócios', icon: 'fa-solid fa-shop', resizable: true },
    position: { width: 980, height: 800 },
    actions: {
      pick: NegociosApp.#onPick,
      newBusiness: NegociosApp.#onNew,
      create: NegociosApp.#onCreate,
      fromBase: NegociosApp.#onFromBase,
      levelUp: NegociosApp.#onLevelUp,
      addAsset: NegociosApp.#onAddAsset,
      removeAsset: NegociosApp.#onRemoveAsset,
      income: NegociosApp.#onIncome,
      gamble: NegociosApp.#onGamble,
      recruit: NegociosApp.#onRecruit,
      removeBusiness: NegociosApp.#onRemove,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: NegociosApp.#onOpenSheet
    }
  };

  constructor({ actor = null, id = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = { id, creating: false, payer: actor ? `actor:${actor.id}` : 'stash', skill: 'nobr', bonus: 0, free: false, name: '', asset: '', dedicate: false, npcs: 1 };
    this._hooks = [];
  }

  get business() {
    const list = getBusinesses();
    return list.find(b => b.id === this.ui.id) ?? list.find(b => b.ownerId === this.actor?.id) ?? list[0] ?? null;
  }

  get wallet() {
    const [kind, id] = String(this.ui.payer).split(':');
    return kind === 'stash' ? { kind: 'stash' } : { kind: 'actor', id };
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const list = getBusinesses();
    const b = this.ui.creating ? null : this.business;
    if (b) this.ui.id = b.id;
    const name = id => game.actors.get(id)?.name ?? '—';
    const side = `<section class="t20tk-ng-side"><h4 class="t20tk-gr-sidehead">${ico('briefcase')}Negócios<span class="t20tk-grim-n">${list.length}</span></h4>
      ${list.length ? `<ol class="t20tk-bz-list">${list.map(x => cardHTML({ name: x.name, meta: `nível ${x.level} • ${name(x.ownerId)}`, sub: x.assets.map(a => ativoOf(a)?.name).join(', '), action: 'pick', uuid: x.id, selected: b?.id === x.id })).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhum negócio ainda.</p>'}
      <div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="newBusiness"><i class="fa-solid fa-plus" inert></i> Novo negócio</button></div></section>`;
    const main = b ? this.#renderBusiness(b) : this.#renderNew();
    return toolFrame({
      tool: 'negocios', extra: 't20tk-eng t20tk-negocios t20tk-mx', actor: this.actor,
      eyebrow: 'Negócios', title: b?.name ?? 'Novo negócio',
      stats: b ? [{ ico: 'up', label: 'Nível', value: `${b.level}/${MAX_LEVEL}` }, { ico: 'package', label: 'Ativos', value: `${b.assets.length}/${b.level}` }, { ico: 'coins', label: 'Rendimento', value: `${incomeOf(b).currency} ${incomeOf(b).amount.toLocaleString('pt-BR')}`, tone: 'gold' }] : [],
      subtitle: `Tavernas, oficinas, lojas: ativos que ajudam o dono e o grupo, e um rendimento por aventura (${PAGE}).`
    }, `<div class="t20tk-gr-split t20tk-ng-cols"><div class="t20tk-gr-col t20tk-ng-main"><div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist"><button type="button" role="tab" data-action="pick" data-uuid="${escapeHtml(this.ui.id ?? '')}" aria-pressed="${!this.ui.creating && !!list.length}" ${list.length ? '' : 'disabled'}>${ico('briefcase')}Negócio</button><button type="button" role="tab" data-action="newBusiness" aria-pressed="${!!this.ui.creating || !list.length}">${ico('plus')}Novo ${'Negócio'.toLowerCase()}</button></div><span class="t20tk-gr-tabsfill"></span></div>${main}</div><aside class="t20tk-gr-side">${side}</aside></div>`);
  }

  #renderWork({ test = true, money = true } = {}) {
    const a = this.actor;
    const stash = getStash();
    const wallets = [
      ...(a?.isOwner ? [[`actor:${a.id}`, `${a.name} (${formatCoins(coinsOf(a))})`]] : []),
      ...(stash ? [['stash', `Estoque do grupo (${formatCoins(coinsOf(stash))})`]] : [])
    ];
    if (game.user?.isGM) for (const m of groupMembers()) if (m.id !== a?.id) wallets.push([`actor:${m.id}`, `${m.name} (${formatCoins(coinsOf(m))})`]);
    if (!wallets.some(([v]) => v === this.ui.payer) && wallets.length) this.ui.payer = wallets[0][0];
    const skills = a ? sheetSkills(a).filter(s => s.key === 'nobr' || globalThis.CONFIG?.T20?.pericias?.[s.key]?.crafting || /^ofi/.test(s.key)) : [];
    return `<section class="t20tk-fab-section t20tk-ba-work">${sectionHead('coins', test ? 'Dinheiro e teste' : 'Dinheiro')}
      <div class="t20tk-loja-grid">
        ${money ? `<label class="t20tk-pl-field">Dinheiro de / para <select name="payer">${wallets.length ? wallets.map(([v, l]) => opt(v, l, v === this.ui.payer)).join('') : '<option value="">ninguém disponível</option>'}</select></label>` : ''}
        ${test && a ? `<label class="t20tk-pl-field">Teste de <select name="skill">${skills.map(s => opt(s.key, `${s.label} ${s.value >= 0 ? '+' : ''}${s.value}`, s.key === this.ui.skill)).join('')}</select></label>
        <label class="t20tk-pl-field">Bônus <input type="number" name="bonus" step="1" value="${this.ui.bonus || 0}"></label>` : ''}
      </div>
      ${game.user?.isGM ? `<label class="t20tk-bz-check"><input type="checkbox" name="free" ${this.ui.free ? 'checked' : ''}> Sem custo e sem teste (mestre)</label>` : ''}
      ${test && !a ? '<p class="t20tk-bz-note">Abra pela ficha do dono (botão Toolkit na ficha) para rolar o teste.</p>' : ''}
    </section>`;
  }

  #assetCatalog(b, { level, action }) {
    return `<ol class="t20tk-bz-list">${ATIVOS.map(a => {
      const check = b ? canTakeAsset(b, a.id, { level }) : canTakeAsset({ assets: [], level: 1, choices: {} }, a.id, { level: 1 });
      const pre = [a.level > 1 ? `nível ${a.level}` : '', ...a.needs.map(n => ativoOf(n)?.name)].filter(Boolean).join(', ');
      return cardHTML({
        name: a.name, source: a.homebrew ? 'Homebrew do mestre' : '', meta: a.short, status: check.ok ? 'allowed' : 'blocked', sub: [pre ? `Pré-requisito: ${pre}` : '', check.ok ? '' : check.reason].filter(Boolean).join(' • '),
        side: action ? `<button type="button" class="t20tk-ui-button" data-action="${action}" data-asset="${a.id}" ${check.ok ? '' : 'disabled'}>${action === 'levelUp' ? 'Subir com este' : 'Escolher'}</button>` : ''
      });
    }).join('')}</ol>`;
  }

  #renderBusiness(b) {
    const gm = !!game.user?.isGM;
    const owner = game.actors.get(b.ownerId);
    const mine = gm || !!owner?.isOwner;
    const inc = incomeOf(b);
    const up = levelUpCost(b);
    const metrics = `<div class="t20tk-metrics">${metric('Dono', owner?.name ?? '—')}${metric('Nível', `${b.level} / ${MAX_LEVEL}`)}${metric('Ativos', `${b.assets.length} / ${b.level}`)}${metric('Rendimento', `${inc.amount.toLocaleString('pt-BR')} ${inc.currency} por aventura`)}</div>`;
    const base = b.baseId ? game.actors.get(b.baseId) : null;
    const assets = b.assets.length ? `<ol class="t20tk-bz-list">${b.assets.map(id => {
      const a = ativoOf(id);
      let extra = '';
      if (a.choice) extra = `<select name="choice" data-asset="${a.id}" ${mine ? '' : 'disabled'}>${Object.entries(a.choice).map(([k, l]) => opt(k, `+1 em ${l}`, (b.choices[a.id] ?? Object.keys(a.choice)[0]) === k)).join('')}</select>`;
      if (a.copy) extra = `<select name="choice" data-asset="${a.id}" ${mine ? '' : 'disabled'}>${opt('', '— escolha o ativo copiado —', !b.choices[a.id])}${ATIVOS.filter(x => !x.copy && !has(b, x.id) && canTakeAsset(b, x.id).ok).map(x => opt(x.id, x.name, b.choices[a.id] === x.id)).join('')}</select>`;
      return cardHTML({ name: a.name, meta: a.short, sub: a.reminder ?? '', side: `${extra}${gm ? `<button type="button" class="t20tk-bz-link" data-action="removeAsset" data-asset="${a.id}">Tirar</button>` : ''}` });
    }).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhum ativo ainda.</p>';
    const members = getGroup().members;
    const people = beneficiaries({ ...b, away: [] }, members).map(id => game.actors.get(id)).filter(Boolean);
    const access = `<ul class="t20tk-ba-list t20tk-ng-access">${people.map(p => `<li><label class="t20tk-bz-check"><input type="checkbox" data-away="${p.id}" ${b.away.includes(p.id) ? '' : 'checked'} ${gm || p.isOwner ? '' : 'disabled'}> ${escapeHtml(p.name)}${p.id === b.ownerId ? ' (dono)' : ''}</label></li>`).join('')}</ul>
      <p class="t20tk-bz-note">Desmarque quem está longe do negócio (sem frequentá-lo ao menos uma vez por semana): perde os benefícios depois de 30 dias ou de uma aventura inteira fora.</p>`;
    const me = this.actor && people.some(p => p.id === this.actor.id) && !b.away.includes(this.actor.id) ? this.actor : null;
    let benefits = '';
    if (me) {
      const ben = businessBenefits(b, whoOf(me));
      benefits = `<section class="t20tk-fab-section">${sectionHead('star', `Para ${me.name}`)}
        ${ben.sources.length ? `<ul class="t20tk-ba-list">${ben.sources.map(s => `<li><b>${escapeHtml(s.name)}</b>: ${escapeHtml(s.text)}</li>`).join('')}</ul><p class="t20tk-bz-note">Já estão na ficha, no efeito "Estruturas" (com bases e outros negócios, cada bônus vale o maior, sem somar).</p>` : '<p class="t20tk-bz-empty">Nada que mexa na ficha.</p>'}
        ${ben.reminders.length ? `<h4>Lembretes</h4><ul class="t20tk-ba-list is-reminders">${ben.reminders.map(s => `<li><b>${escapeHtml(s.name)}</b>: ${escapeHtml(s.text)}</li>`).join('')}</ul>` : ''}</section>`;
    }
    const money = mine ? `${this.#renderWork()}
      <section class="t20tk-fab-section t20tk-ba-actions">${sectionHead('coins', 'Por aventura (ou mês)')}
        <div class="t20tk-ba-action"><p><b>Rendimento</b>: ${inc.amount.toLocaleString('pt-BR')} ${inc.currency}. Quem dedica o mês inteiro testa a perícia e rende o resultado × 10 × ${b.level}${has(b, 'emporio') ? ' em TO' : ''}.</p>
          <label class="t20tk-bz-check"><input type="checkbox" name="dedicate" ${this.ui.dedicate ? 'checked' : ''}> Dedicou o mês (rola o teste)</label>
          <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="income" ${this.actor ? '' : 'disabled'}><i class="fa-solid fa-coins" inert></i> Receber</button></div>
        ${has(b, 'cassino') ? `<div class="t20tk-ba-action"><p><b>Cassino</b>: par ganha TO ${10 * b.level * b.level}; ímpar perde TO ${5 * b.level * b.level}.${b.gambleDebt ? ` Dívida: ${tib(b.gambleDebt)}.` : ''}</p><button type="button" class="t20tk-ui-button" data-action="gamble"><i class="fa-solid fa-dice" inert></i> Apostar</button></div>` : ''}
        ${has(b, 'mercado-multinivelado') ? `<div class="t20tk-ba-action"><p><b>Mercado Multinivelado</b>: T$ ${b.level * 100} por NPC com nome recrutado nesta aventura (até ${b.level}).</p><label class="t20tk-pl-field">NPCs <input type="number" name="npcs" min="0" max="${b.level}" step="1" value="${this.ui.npcs}"></label><button type="button" class="t20tk-ui-button" data-action="recruit"><i class="fa-solid fa-user-plus" inert></i> Receber</button></div>` : ''}
      </section>` : '';
    const grow = mine ? (freeSlots(b)
      ? `<section class="t20tk-fab-section">${sectionHead('plus', 'Escolher ativo', `${freeSlots(b)} vaga(s)`)}${this.#assetCatalog(b, { level: b.level, action: 'addAsset' })}</section>`
      : up ? `<section class="t20tk-fab-section">${sectionHead('up', `Subir para o nível ${up.level}`)}<p class="t20tk-bz-note">Um mês de trabalho, ${tib(up.cost)}${has(b, 'escritorio') ? ' (Escritório: metade)' : ''} e Ofício ou Nobreza CD ${up.dc}${has(b, 'estudio') ? ' (Estúdio: −5)' : ''}. O dinheiro é gasto mesmo se falhar. Escolha o ativo novo:</p>${this.#assetCatalog(b, { level: up.level, action: 'levelUp' })}</section>`
        : '<p class="t20tk-bz-note">Nível máximo.</p>') : '';
    return `<section class="t20tk-fab-section">${sectionHead('briefcase', 'Resumo')}${metrics}${base ? `<p class="t20tk-bz-note">Também é a base ${escapeHtml(base.name)} (Empreendimento, Heróis de Arton p. 245).</p>` : ''}
        ${mine ? `<label class="t20tk-pl-field">Nome <input type="text" name="rename" value="${escapeHtml(b.name)}"></label>` : ''}</section>
      <section class="t20tk-fab-section">${sectionHead('package', 'Ativos', b.assets.length)}${assets}</section>
      <section class="t20tk-fab-section">${sectionHead('users', 'Quem tem acesso')}${access}</section>
      ${benefits}${money}${grow}
      ${this.#renderLog(b)}
      ${gm ? '<div class="t20tk-wz-chips"><button type="button" class="t20tk-bz-link" data-action="removeBusiness">Fechar o negócio</button></div>' : ''}`;
  }

  /** Diário: o que entrou e saiu do negócio, níveis e ativos, mais novo primeiro. */
  #renderLog(b) {
    const lines = logLines(b, { lang: game.i18n?.lang || 'pt-BR' });
    const body = lines.length
      ? `<ul class="t20tk-ng-log">${lines.map(l => `<li><small>${escapeHtml([l.when, l.user].filter(Boolean).join(' · '))}</small> ${escapeHtml(l.text)}</li>`).join('')}</ul>`
      : '<p class="t20tk-bz-empty">Nada anotado ainda. Rendimentos, apostas, níveis e ativos aparecem aqui.</p>';
    return `<section class="t20tk-fab-section" data-negocio-log>${sectionHead('scroll', 'Diário', lines.length)}${body}</section>`;
  }

  #renderNew() {
    const a = this.actor;
    const gm = !!game.user?.isGM;
    const bases = worldBases().filter(x => /empreendimento/.test(fold(x.system?.tipo)) && !linkedBusiness(x.id) && (gm || [...(x.system?.residentes ?? [])].includes(a?.id)));
    const can = !!a && (gm || a.isOwner) && a.type === 'character';
    return `<section class="t20tk-fab-section">${sectionHead('store', 'Novo negócio')}
      <p class="t20tk-bz-note">Um mês de trabalho, ${tib(CREATE_COST)} e Ofício ou Nobreza CD ${CREATE_DC}: negócio de nível 1 com um ativo. O dinheiro é gasto mesmo se falhar. ${a ? `Dono: ${escapeHtml(a.name)}.` : 'Abra pela ficha do dono.'}</p>
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Nome <input type="text" name="name" value="${escapeHtml(this.ui.name)}" placeholder="Ex.: Empório de Armamentos"></label>
        <label class="t20tk-pl-field">Primeiro ativo <select name="asset">${opt('', '— escolha —', !this.ui.asset)}${ATIVOS.filter(x => x.level <= 1 && !x.needs.length).map(x => opt(x.id, `${x.name} — ${x.short}`, x.id === this.ui.asset)).join('')}</select></label>
      </div></section>
      ${this.#renderWork()}
      <div class="t20tk-wz-chips t20tk-loja-actions"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="create" ${can ? '' : 'disabled'}><i class="fa-solid fa-shop" inert></i> Abrir o negócio</button></div>
      ${bases.length && can ? `<section class="t20tk-fab-section">${sectionHead('castle', 'Base do tipo Empreendimento')}<p class="t20tk-bz-note">Pela regra de Heróis de Arton (p. 245), a base pode contar como um negócio de nível 1 (sem custo nem teste); o rendimento passa a ser o do negócio.</p>
        <ol class="t20tk-bz-list">${bases.map(x => cardHTML({ img: x.img, name: x.name, side: `<button type="button" class="t20tk-ui-button" data-action="fromBase" data-base="${x.id}">Virar negócio</button>` })).join('')}</ol></section>` : ''}`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  async #onChange(ev) {
    const t = ev.target;
    const b = this.business;
    if (t.dataset.away && b) {
      await this.#run(() => businessOp('away', { id: b.id, actorId: t.dataset.away, away: !t.checked }));
      return this.render();
    }
    if (t.name === 'choice' && b) { await this.#run(() => businessOp('choice', { id: b.id, asset: t.dataset.asset, value: t.value })); return this.render(); }
    if (t.name === 'rename' && b) { await this.#run(() => businessOp('rename', { id: b.id, name: t.value })); return this.render(); }
    if (!t.name) return;
    if (t.type === 'checkbox') this.ui[t.name] = t.checked;
    else if (t.name === 'bonus' || t.name === 'npcs') this.ui[t.name] = Math.max(t.name === 'bonus' ? -99 : 0, Math.floor(Number(t.value) || 0));
    else this.ui[t.name] = t.value;
    if (['free', 'payer', 'skill'].includes(t.name)) this.render();
  }

  _onFirstRender() {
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

  static #onPick(event, target) { this.ui.id = target.dataset.uuid; this.ui.creating = false; this.render(); }
  static #onNew() { this.ui.creating = true; this.render(); }

  static async #onCreate(event, target) {
    if (!this.ui.asset) return ui.notifications.info('Escolha o primeiro ativo.');
    target.disabled = true;
    const res = await this.#run(() => createBusiness({ actor: this.actor, name: this.ui.name, asset: this.ui.asset, payer: this.wallet, skill: this.ui.skill, bonus: this.ui.bonus, free: this.#free }));
    if (res?.ok) { this.ui.id = res.id; this.ui.creating = false; this.ui.name = ''; this.ui.asset = ''; }
    this.render();
  }

  static async #onFromBase(event, target) {
    target.disabled = true;
    const res = await this.#run(() => createBusiness({ actor: this.actor, name: '', asset: null, baseId: target.dataset.base }));
    if (res?.ok) { this.ui.id = res.id; this.ui.creating = false; }
    this.render();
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
    if (ok) { await this.#run(() => businessOp('remove', { id: b.id })); this.ui.id = null; }
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openNegocios({ actor = null, id = null, alone = false } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const existing = foundry.applications.instances.get('t20tk-negocios');
  if (existing) {
    if (actor) existing.actor = actor;
    if (id) { existing.ui.id = id; existing.ui.creating = false; }
    if (existing.rendered) { existing.render(); return reopen(existing); }
    return reopen(existing);
  }
  const app = new NegociosApp({ actor, id, ...hosted({ alone }) });
  await present(app);
  return app;
}
