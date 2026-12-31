/**
 * Celebrar Missa — janela do Toolkit (mesma moldura e cartas do Golpe Pessoal).
 * Meio: as Missas (conhecidas primeiro; as outras aparecem travadas com o que falta) e os participantes (grupo, tokens
 * da cena e o celebrante). Lateral: custo, limite de pessoas, dobro (Mestre Celebrante, Catedral), itens e Celebrar.
 */
import { escapeHtml } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { watchActor } from '../ui/live-refresh.js';
import { MISSA_ITEMS, ATTR_LABEL, ATTR_SHORT } from './missas-rules.js';
import { celebrantInfo, candidates, buildPlan, celebrate, SETTING_PAY } from './missas-actions.js';
import { toTC, canAfford } from '../core/wallet.js';

const MISSA_ICO = { bencao: 'heart', chamado: 'swords', elevacao: 'mana', escudo: 'shield', superar: 'dice', imposicao: 'target', mente: 'eye', compartilhar: 'sun', suplica: 'moon', mudanca: 'refresh' };

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

export class MissasApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-missas-app'],
    tag: 'section',
    window: { title: 'Celebrar Missa', icon: 'fa-solid fa-hands-praying', resizable: true },
    position: { width: 1000, height: 780 },
    actions: {
      toggleMissa: MissasApp.#onToggleMissa,
      togglePerson: MissasApp.#onTogglePerson,
      allPeople: MissasApp.#onAllPeople,
      celebrate: single(MissasApp.#onCelebrate),
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: MissasApp.#onOpenSheet
    }
  };

  constructor({ actor = null, pick = null, ...options } = {}) {
    super({ id: `t20tk-missas-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this._hooks = [];
    this.sel = { missas: new Set(pick ? [pick] : []), people: new Set(actor ? [actor.uuid] : []), cathedral: false, cajado: true, incenso: false, power: '', all: false, attr: '' };
    this.info = null;
    this.people = [];
    this.busy = false;
  }

  get title() { return this.actor ? `Celebrar Missa — ${this.actor.name}` : 'Celebrar Missa'; }

  /** Abre de novo com outra Missa marcada (usar o poder na ficha com a janela aberta). */
  pick(id) { if (id) this.sel.missas.add(id); }

  async _prepareContext() {
    if (this.actor) {
      this.info = await celebrantInfo(this.actor, { all: this.sel.all && game.user.isGM, attr: this.sel.attr });
      this.people = await candidates(this.actor);
      const known = new Set(this.info.known.filter(k => k.known).map(k => k.missa.id));
      for (const id of [...this.sel.missas]) if (!known.has(id)) this.sel.missas.delete(id);
      for (const uuid of [...this.sel.people]) if (!this.people.some(p => p.uuid === uuid)) this.sel.people.delete(uuid);
      if (!this.info.cajado) this.sel.cajado = false;
      if (!this.info.incenso) this.sel.incenso = false;
      if (!this.info.cathedral?.left) this.sel.cathedral = false;
    }
    return {};
  }

  #plan() {
    const participants = this.people.filter(p => this.sel.people.has(p.uuid));
    return buildPlan(this.info, { missas: [...this.sel.missas], participants, cathedral: this.sel.cathedral, cajado: this.sel.cajado, incenso: this.sel.incenso, power: this.sel.power || null });
  }

  async _renderHTML() {
    const frame = { tool: 'missas', extra: 't20tk-eng t20tk-golpe t20tk-missas', actor: this.actor, who: '', eyebrow: 'Clérigo', title: 'Celebrar Missa', subtitle: 'Uma hora de cerimônia. Os efeitos valem até o fim do dia para quem esteve presente.' };
    if (!this.actor) return toolFrame(frame, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha do celebrante.</p></div>');
    const info = this.info;
    const known = info.known.filter(k => k.known);
    if (!known.length && !game.user.isGM) return toolFrame(frame, '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">A ficha não tem nenhum poder de Missa (Clérigo: Missa: Bênção da Vida, Chamado às Armas…). Adicione o poder e volte aqui.</p></div>');
    const plan = this.#plan();
    frame.chips = [{ ico: 'user', text: `Nível ${info.level} · ${ATTR_SHORT[info.attr]} ${info.sab >= 0 ? '+' : ''}${info.sab}` }, info.god ? { ico: 'sun', text: info.god } : null, info.master ? { ico: 'star', text: 'Mestre Celebrante' } : null].filter(Boolean);
    frame.stats = [{ ico: 'coins', label: 'Custo', value: `T$ ${plan.cost}` }, { ico: 'users', label: 'Pessoas', value: `${this.sel.people.size}/${plan.max}` }, { ico: 'clock', label: 'Duração', value: plan.days > 1 ? `${plan.days} dias` : '1 dia' }];
    return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${this.#renderMissas(info, plan)}${this.#renderPeople(plan)}</div><aside class="t20tk-gr-side">${this.#renderSide(info, plan)}</aside></div>`);
  }

  #renderMissas(info, plan) {
    const card = k => {
      const m = k.missa, on = this.sel.missas.has(m.id);
      const b = plan.missas.find(x => x.id === m.id);
      const effect = b ? b.lines.join(' · ') : '';
      const state = !k.known ? `<span class="t20tk-golpe-pick">${ico('lock')}${escapeHtml(k.reason)}</span>` : on ? `<span class="t20tk-grim-state">${ico('checkc')}Na Missa</span>` : `<span class="t20tk-golpe-pick">${ico('plus')}Incluir</span>`;
      const body = `<span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${ico(MISSA_ICO[m.id] ?? 'star')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(m.name)}</b><small>${escapeHtml(m.book)}</small></span></span>
        <span class="t20tk-golpe-text">${escapeHtml(m.text)}${effect ? ` <em>Agora: ${escapeHtml(effect)}.</em>` : ''}</span>
        <span class="t20tk-loja-card-foot"><span class="t20tk-gr-qty t20tk-loja-circle">${ico('coins')}T$ 25</span>${state}</span>`;
      return `<li class="t20tk-loja-card t20tk-golpe-card${on ? ' is-in' : ''}${k.known ? '' : ' is-locked'}" data-missa="${m.id}">${k.known
        ? `<button type="button" class="t20tk-missa-pick" data-action="toggleMissa" data-id="${m.id}" aria-pressed="${on}">${body}</button>`
        : `<div class="t20tk-missa-pick" aria-disabled="true">${body}</div>`}</li>`;
    };
    const known = info.known.filter(k => k.known), other = info.known.filter(k => !k.known);
    const allBox = game.user.isGM ? `<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-missa-all ${this.sel.all ? 'checked' : ''}> Mestre: liberar todas as Missas</label>` : '';
    return `<div class="t20tk-gr-tabsrow"><span class="t20tk-gr-chip">${ico('book2')}Jogo do Ano p. 58</span><span class="t20tk-gr-chip">${ico('book2')}Heróis de Arton p. 64</span><span class="t20tk-gr-chip">${ico('book2')}Deuses de Arton</span><span class="t20tk-gr-tabsfill"></span>${allBox}</div>
      <h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('star')}Missas que você conhece<span class="t20tk-grim-n">${this.sel.missas.size} na celebração</span></h4>
      ${known.length ? `<ol class="t20tk-loja-grid-cards t20tk-golpe-cards">${known.map(card).join('')}</ol>` : '<p class="t20tk-bz-note">Nenhuma ainda. Os poderes de Missa entram aqui quando estão na ficha.</p>'}
      ${other.length ? `<details class="t20tk-missa-more"><summary>${ico('lock')}Outras Missas (${other.length})</summary><ol class="t20tk-loja-grid-cards t20tk-golpe-cards">${other.map(card).join('')}</ol></details>` : ''}`;
  }

  #renderPeople(plan) {
    const row = p => {
      const on = this.sel.people.has(p.uuid);
      const planned = plan.people.find(x => x.id === p.uuid);
      const already = p.blocked.length ? `Já recebeu hoje: ${p.blocked.map(id => this.info.known.find(k => k.missa.id === id)?.missa.name ?? id).join(', ')}` : '';
      const gain = planned && (planned.pv || planned.pm) ? [planned.pv ? `${planned.pv} PV` : '', planned.pm ? `${planned.pm} PM` : ''].filter(Boolean).join(' · ') + ' temp.' : '';
      return `<li class="t20tk-missa-person${on ? ' is-in' : ''}"><button type="button" data-action="togglePerson" data-uuid="${escapeHtml(p.uuid)}" aria-pressed="${on}">
        <img src="${escapeHtml(p.img || 'icons/svg/mystery-man.svg')}" alt="" loading="lazy"><span class="t20tk-gr-item-text"><b>${escapeHtml(p.name)}${p.uuid === this.actor.uuid ? ' (celebrante)' : ''}</b><small>${escapeHtml([gain, already].filter(Boolean).join(' · ') || (p.type === 'npc' ? 'Ameaça ou NPC na cena' : 'Personagem'))}</small></span>
        ${on ? `<span class="t20tk-grim-state">${ico('checkc')}Presente</span>` : `<span class="t20tk-golpe-pick">${ico('plus')}Chamar</span>`}</button></li>`;
    };
    return `<h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('users')}Participantes<span class="t20tk-grim-n">${this.sel.people.size} de ${plan.max}</span><span class="t20tk-gr-tabsfill"></span><button type="button" class="t20tk-bz-link" data-action="allPeople">${this.sel.people.size ? 'Limpar' : 'Todos do grupo e da cena'}</button></h4>
      <ol class="t20tk-missa-people">${this.people.map(row).join('')}</ol>`;
  }

  #renderSide(info, plan) {
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(String(v))}</b></li>`;
    const toggles = [];
    if (info.cathedral) toggles.push(`<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-missa-opt="cathedral" ${this.sel.cathedral ? 'checked' : ''} ${info.cathedral.left ? '' : 'disabled'}> Catedral (${escapeHtml(info.cathedral.name)}): dobrar ${info.cathedral.left ? '— 1×/dia' : '— já usada hoje'}</label>`);
    if (info.cajado) toggles.push(`<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-missa-opt="cajado" ${this.sel.cajado ? 'checked' : ''}> ${escapeHtml(info.cajado.name)}: ${escapeHtml(MISSA_ITEMS.cajado.text)}</label>`);
    if (info.incenso) toggles.push(`<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-missa-opt="incenso" ${this.sel.incenso ? 'checked' : ''}> Gastar ${escapeHtml(info.incenso.name)} (${info.incenso.qty}): ${escapeHtml(MISSA_ITEMS.incenso.text)}</label>`);
    const attrPick = info.attrOptions.length > 1
      ? `<label class="t20tk-missa-field"><span>Atributo das Missas (Clérigo e Usurpador)</span><select data-missa-attr>${info.attrOptions.map(k => `<option value="${k}" ${k === info.attr ? 'selected' : ''}>${ATTR_LABEL[k]}${k === 'car' ? ' (Usurpador)' : ' (Clérigo)'}</option>`).join('')}</select></label>`
      : info.attr === 'car' ? `<p class="t20tk-bz-note">${escapeHtml(info.attrReason)} Pessoas, Bênção da Vida e Elevação do Espírito usam Carisma.</p>` : '';
    const needsPower = this.sel.missas.has('compartilhar');
    const power = needsPower ? `<label class="t20tk-missa-field"><span>Poder concedido (Compartilhar Milagre)</span><select data-missa-power><option value="">Escolha…</option>${info.granted.map(g => `<option value="${escapeHtml(g.id)}" ${g.id === this.sel.power ? 'selected' : ''}>${escapeHtml(g.name)}</option>`).join('')}</select></label>` : '';
    const chosen = plan.missas.map(b => `<span class="t20tk-gr-qty t20tk-loja-circle">${ico(MISSA_ICO[b.id] ?? 'star')}${escapeHtml(b.name)}</span>`).join('');
    const doubles = [info.master && 'Mestre Celebrante', this.sel.cathedral && 'Catedral'].filter(Boolean);
    const charge = game.settings.get('t20-toolkit', SETTING_PAY) !== false;
    const broke = charge && plan.cost > 0 && !canAfford(this.actor, toTC(plan.cost));
    const problems = broke ? [...plan.problems, `${this.actor.name} não tem T$ ${plan.cost} para os materiais.`] : plan.problems;
    const can = plan.ok && !broke && !this.busy && this.actor.isOwner;
    return `<h4 class="t20tk-gr-sidehead">${ico('sun')}Sua Missa</h4>
      <div class="t20tk-loja-card is-in t20tk-golpe-mine"><span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${ico('sun')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(this.actor.name)}</b><small>${plan.missas.length ? `${plan.missas.length} poder${plan.missas.length > 1 ? 'es' : ''} de Missa` : 'escolha as Missas'}</small></span></span>${chosen ? `<span class="t20tk-golpe-chips">${chosen}</span>` : ''}</div>
      <ul class="t20tk-gr-kv">${kv('coins', 'Materiais', `T$ ${plan.cost}`)}${kv('users', 'Pessoas', `${this.sel.people.size} / ${plan.max}`, this.sel.people.size > plan.max ? 'warn' : '')}${kv('star', 'Benefícios', doubles.length ? `×${plan.factor} (${doubles.join(', ')})` : 'normais', doubles.length ? 'ok' : '')}${kv('clock', 'Até', plan.days > 1 ? `daqui a ${plan.days} dias` : 'o fim do dia')}</ul>
      ${attrPick}${toggles.join('')}${power}
      ${problems.length ? `<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}${escapeHtml(problems.join(' '))}</p>` : `<p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}Pronto: uma hora de cerimônia e os efeitos entram na ficha de cada participante.</p>`}
      <p class="t20tk-bz-note">A mesma criatura só recebe a mesma Missa uma vez por dia. Desfazer fica no cartão do chat.</p>
      <span class="t20tk-gr-tabsfill"></span>
      <button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="celebrate" ${can ? '' : 'disabled'}>${ico('sun')}Celebrar Missa (T$ ${plan.cost})</button>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const root = this.element;
    for (const el of root.querySelectorAll('[data-missa-opt]')) el.addEventListener('change', ev => { this.sel[ev.target.dataset.missaOpt] = ev.target.checked; this.render(); });
    root.querySelector('[data-missa-attr]')?.addEventListener('change', ev => { this.sel.attr = ev.target.value; this.render(); });
    root.querySelector('[data-missa-power]')?.addEventListener('change', ev => { this.sel.power = ev.target.value; this.render(); });
    root.querySelector('[data-missa-all]')?.addEventListener('change', ev => { this.sel.all = ev.target.checked; this.render(); });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['createItem', 'deleteItem', 'updateItem', 'updateActor', 'createActiveEffect', 'deleteActiveEffect'], ignore: ['system.attributes.pv', 'system.attributes.pm'] });
  }

  static #onToggleMissa(event, target) {
    const id = target.dataset.id;
    if (this.sel.missas.has(id)) this.sel.missas.delete(id); else this.sel.missas.add(id);
    this.render();
  }

  static #onTogglePerson(event, target) {
    const uuid = target.dataset.uuid;
    if (this.sel.people.has(uuid)) this.sel.people.delete(uuid); else this.sel.people.add(uuid);
    this.render();
  }

  static #onAllPeople() {
    if (this.sel.people.size) this.sel.people.clear();
    else for (const p of this.people.slice(0, this.info?.max ?? 1)) this.sel.people.add(p.uuid);
    this.render();
  }

  static async #onCelebrate() {
    if (this.busy) return;
    this.busy = true; this.render();
    try {
      const r = await celebrate(this.actor, { missas: [...this.sel.missas], participants: [...this.sel.people], cathedral: this.sel.cathedral, cajado: this.sel.cajado, incenso: this.sel.incenso, power: this.sel.power || null, all: this.sel.all, attr: this.info?.attr });
      if (!r.queued) ui.notifications.info(`Missa celebrada: ${r.plan.missas.map(b => b.name).join(', ')}.`);
      this.sel.missas.clear();
    } catch (error) {
      ui.notifications.warn(error.message);
    }
    this.busy = false;
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openMissas({ actor = null, pick = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-missas-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) { existing.pick?.(pick); await existing.render(); return reopen(existing); }
  const app = new MissasApp({ actor, pick, ...hostedWide() });
  await present(app);
  return app;
}
