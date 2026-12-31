/**
 * Grimório do Mago — janela ApplicationV2 (Foundry V13).
 * Usa o campo nativo `system.preparada` das magias e a flag nativa `flags.tormenta20.mago`,
 * que fazem a ficha do Tormenta20 mostrar o sol de "preparada" em cada magia.
 * Estado próprio: flags['t20-toolkit'].grimorio = { lastStudyDay, lastStudyTime, memorized[], itemId }.
 * O grimório em si é um item do inventário (grimorio-item.js).
 */
import { watchActor, COMBAT_PATHS } from '../ui/live-refresh.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { classifySpell } from '../core/spells/spell-catalog.js';
import { filterSpells, filterOptions, EMPTY_FILTERS } from '../core/spells/spell-filter.js';
import { spellFilterPanel, bindSpellFilterPanel, viaTags } from '../ui/spell-filter-panel.js';
import { MODULE_ID } from '../../constants.js';
import { postCard } from '../ui/chat.js';
import { SPELL_SCHOOLS, escapeHtml, actorSpells, actorClasses } from '../core/t20.js';
import { magoSpells, memorizationLimit, dayKey, validateStudy, canStudyWith, GRIMORIO_LOSS_TEXT } from './grimorio-rules.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { primary, sceneHead } from '../ui/cenas.js';
import { schoolIcon, spellFace } from '../ui/escolas.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { readGrimorio, isMago, ownGrimorio, grimorioState } from './grimorio-state.js';
import { ensureGrimorio, syncGrimorio, promptDamage, promptRecover, lossRuleOn, studyState } from './grimorio-item.js';
import { toolkitDialog } from '../ui/dialog.js';
import { plural } from '../ui/components.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

export function today() {
  return dayKey(game.time?.components, game.time?.worldTime);
}

export { readGrimorio, isMago };

export class GrimorioApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-grimorio-app'],
    tag: 'section',
    window: { title: 'Grimório', icon: 'fa-solid fa-book', resizable: true },
    position: { width: 720, height: 720 },
    actions: {
      study: single(GrimorioApp.#onStudy),
      release: single(GrimorioApp.#onRelease),
      bookCreate: single(GrimorioApp.#onBook),
      bookOpen: GrimorioApp.#onBook,
      bookDamage: single(GrimorioApp.#onBook),
      bookRecover: single(GrimorioApp.#onBook),
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: GrimorioApp.#onOpenSheet,
      openBuscador: GrimorioApp.#onOpenBuscador
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-grimorio-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this._hooks = [];
    this.sf = { ...EMPTY_FILTERS, panel: false };
  }

  get title() { return this.actor ? `Grimório — ${this.actor.name}` : 'Grimório'; }

  async _prepareContext(options = {}) {
    // Mudou só um filtro: a ficha é a mesma e as magias já classificadas continuam valendo.
    if (options.filtersOnly && this.ctxData) return this.ctxData;
    this.classified = null;
    const actor = this.actor;
    const all = actor ? actorSpells(actor).filter(s => s.type !== 'eng') : [];
    const known = magoSpells(all);
    const other = all.filter(s => !known.includes(s));
    const data = readGrimorio(actor);
    const day = today();
    this.ctxData = {
      known, other, data, day,
      limit: memorizationLimit(known.length),
      prepared: known.filter(s => s.prepared).length,
      studiedToday: data.lastStudyDay === day,
      mago: isMago(actor),
      book: actor ? ownGrimorio(actor) : null,
      bookState: actor ? grimorioState(actor) : 'nunca',
      canStudy: !actor || canStudyWith(studyState(actor)),
      level: actorClasses(actor).find(c => c.key === 'arcanista')?.level ?? null
    };
    return this.ctxData;
  }

  async _renderHTML() {
    const c = this.ctxData;
    const who = this.actor ? (c.mago ? `Arcanista (Mago)${c.level ? ` ${c.level}` : ''}` : 'não é Mago') : '';
    const isOn = s => (this.pending ? this.pending.has(s.id) : s.prepared);
    const chosen = this.actor ? c.known.filter(isOn).length : 0;
    const pm = this.actor?.system?.attributes?.pm ?? {};
    const stats = this.actor ? [
      { ico: 'book2', label: 'Conhecidas', value: c.known.length },
      { ico: 'star', label: 'Memorizadas', value: `${chosen}/${c.limit}` },
      { ico: 'mana', label: 'PM', value: `${Number(pm.value) || 0}/${Number(pm.max) || 0}` }
    ] : [];
    const chips = this.actor ? [
      c.level ? { ico: 'wand', text: `Mago ${c.level}` } : null,
      { ico: 'int', text: `Int ${(n => (n < 0 ? `−${-n}` : `+${n}`))(Number(this.actor.system?.atributos?.int?.value) || 0)}` },
      { ico: 'clock', text: c.studiedToday ? 'Estudo: hoje feito' : c.canStudy ? 'Estudo: pode estudar hoje' : 'Estudo: sem o grimório' }
    ].filter(Boolean) : [];
    const name = this.actor ? this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0] : '';
    return toolFrame({
      tool: 'grimorio', extra: 't20tk-gr t20tk-cn', actor: this.actor, who, eyebrow: 'Magias e estudo',
      title: this.actor ? `Grimório de ${name}` : 'Grimório', // toolFrame escapa o título
      subtitle: 'Memorização do Mago: estude 1 hora e prepare metade das magias que conhece.', stats, chips
    }, this.actor ? this.#renderBody() : '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Abra pela ficha de um Arcanista Mago.</p></div>');
  }

  /**
   * Figma "Grimório": etapas, memorizadas em cartas com as vagas livres, conhecidas em linhas com Memorizar,
   * e o painel Estudo do dia com as vagas, a duração e Estudar e memorizar. As caixas de "memorize" continuam
   * na página (escondidas), uma por magia: é delas que o estudo lê a escolha.
   */
  #renderBody() {
    const c = this.ctxData;
    const notes = [];
    if (!c.mago) notes.push(`<p class="t20tk-bz-warn">O Grimório segue a regra do Arcanista <b>Mago</b>. Adicione o poder "Caminho do Arcanista: Mago" à ficha. ${game.user.isGM ? 'Como mestre, você ainda pode usar esta janela.' : ''}</p>`);
    if (!c.known.length) notes.push(`<p class="t20tk-bz-warn">Nenhuma magia arcana de Arcanista na ficha. <button type="button" class="t20tk-bz-link" data-action="openBuscador">Abrir o Buscador de Magias</button></p>`);
    const locked = (c.studiedToday || !c.canStudy) && !game.user.isGM;
    const lost = GRIMORIO_LOSS_TEXT[c.bookState];
    if (c.mago && lost) notes.push(`<p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}${lost} ${lossRuleOn() ? 'As magias memorizadas continuam valendo, mas não podem ser trocadas até recuperá-lo.' : 'A regra de perda está desligada nas Regras da mesa.'}</p>`);
    // filtros compartilhados: as linhas fora do filtro ficam escondidas (não somem), para não perder a seleção
    if (!this.classified) {
      this.classified = c.known.map(s => classifySpell({ ...(s.item.toObject?.() ?? s.item), uuid: s.id }));
      this.sfOptions = filterOptions(this.classified, []);
    }
    const res = filterSpells(this.classified, this.sf);
    const shown = new Map(res.results.map(r => [r.spell.uuid, r.via]));
    const isOn = s => (this.pending ? this.pending.has(s.id) : s.prepared);
    const sorted = [...c.known].sort((a, b) => (a.circle ?? 0) - (b.circle ?? 0) || a.name.localeCompare(b.name, 'pt-BR'));
    const on = sorted.filter(isOn), off = sorted.filter(s => !isOn(s));
    const full = on.length >= c.limit;
    const box = s => `<input type="checkbox" class="t20tk-grim-box" name="memorize" value="${s.id}" ${isOn(s) ? 'checked' : ''} ${locked || (!isOn(s) && full) ? 'disabled' : ''} aria-label="Memorizar ${escapeHtml(s.name)}">`;
    const meta = s => [s.circle ? `${s.circle}º` : '', s.item.system?.ativacao?.custo ? `${s.item.system.ativacao.custo} PM` : ''].filter(Boolean).join(' · ');
    const school = s => SPELL_SCHOOLS[s.school] ?? s.school ?? '';
    const face = s => spellFace({ img: s.item.img, school: s.school });
    const card = s => `<li class="t20tk-grim-card t20tk-cn-tome" data-school="${escapeHtml(s.school ?? '')}"><label class="t20tk-grim-label">${box(s)}
        <span class="t20tk-cn-tome-top">${face(s)}<span class="t20tk-cn-tome-state">${ico('check')}${s.prepared ? 'Memorizada' : 'Escolhida'}</span><span class="t20tk-cn-tome-water" aria-hidden="true">${ico(schoolIcon(s.school))}</span></span>
        ${s.circle ? `<span class="t20tk-cn-gem"><b>${s.circle}º</b></span>` : ''}
        <span class="t20tk-cn-tome-text"><b>${escapeHtml(s.name)}</b><small>${escapeHtml(school(s))}</small><em>${s.item.system?.ativacao?.custo ? `${escapeHtml(String(s.item.system.ativacao.custo))} PM` : ''}</em></span></label></li>`;
    const free = Math.max(0, c.limit - on.length);
    const slot = i => `<li class="t20tk-loja-card t20tk-grim-free t20tk-cn-tome-free"><span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${ico('plus')}</span><span class="t20tk-gr-item-text"><b>Vaga livre</b><small>Escolha abaixo</small></span></span>${i === 0 ? '<small class="t20tk-grim-hint">Clique numa magia conhecida para memorizar.</small>' : ''}</li>`;
    const row = s => `<li class="t20tk-gr-item t20tk-grim-row" data-school="${escapeHtml(s.school ?? '')}" ${shown.has(s.id) ? '' : 'hidden'}><label class="t20tk-grim-label t20tk-grim-rowlabel">${box(s)}
        <span class="t20tk-cn-tile">${face(s)}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(s.name)}</b><small>${escapeHtml([school(s), meta(s)].filter(Boolean).join(' · '))}</small>${viaTags(shown.get(s.id))}</span>
        <span class="t20tk-gr-item-act"><span class="t20tk-ui-button t20tk-grim-btn">${ico('plus')}Memorizar</span></span></label></li>`;
    const stage = c.studiedToday ? 2 : on.length ? 1 : 0;
    const step = (i, label, icon) => `<span class="t20tk-gr-stage${stage > i ? ' is-done' : stage === i ? ' is-now' : ''}"><i>${stage > i ? ico('check') : ico(icon)}</i>${label}</span>`;
    const stepper = `<div class="t20tk-gr-stages t20tk-cn-stages">${step(0, 'Escolher magias', 'star')}<span class="t20tk-gr-stage-line"></span>${step(1, 'Estudar 1 hora', 'clock')}<span class="t20tk-gr-stage-line"></span>${step(2, 'Pronto', 'check')}</div>`;
    const panel = c.known.length ? `<details class="t20tk-gr-config t20tk-grim-filters" data-grim-filters ${this.filtersOpen ? 'open' : ''}><summary>${ico('filter')}Filtrar as conhecidas não memorizadas</summary>${spellFilterPanel(this.sf, this.sfOptions, { count: `${off.filter(s => shown.has(s.id)).length} de ${off.length} não memorizadas` })}</details>` : '';
    const other = c.other.length ? `<p class="t20tk-loja-line-note">${ico('alert')}Não entram na memorização: ${c.other.map(s => escapeHtml(s.name)).join(', ')} (magias divinas, de raça, de poderes ou de outra classe).</p>` : '';
    const main = `${stepper}${notes.join('')}
      <div class="t20tk-cn-headwrap" data-region="counter">${sceneHead('star', 'Memorizadas', `${on.length} de ${c.limit}`)}</div>
      <ol class="t20tk-cn-tomes">${on.map(card).join('')}${Array.from({ length: free }, (_, i) => slot(i)).join('')}</ol>
      <div class="t20tk-cn-headwrap">${sceneHead('book2', 'Conhecidas, não memorizadas', off.length ? String(off.length) : '')}</div>
      ${off.length ? `<ol class="t20tk-gr-items">${off.map(row).join('')}</ol>` : '<p class="t20tk-loja-line-note">Todas as magias conhecidas estão escolhidas.</p>'}
      ${panel}${other}`;
    const gm = game.user.isGM;
    const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
    const bar = (icon, label, a, b) => `<div class="t20tk-grim-bar"><span>${ico(icon)}<b>${label}</b><b>${a} / ${b}</b></span><i><em style="width:${pct(a, b)}%"></em></i></div>`;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const side = `${c.mago ? this.#renderBook(kv, bar) : ''}<h4 class="t20tk-gr-sidehead">${ico('clock')}Estudo do dia</h4>
      ${bar('star', 'Vagas', on.length, c.limit)}
      ${bar('clock', 'Minutos de estudo', c.studiedToday ? 60 : 0, 60)}
      <ul class="t20tk-gr-kv">${kv('clock', 'Duração', '1 hora')}${kv('book2', 'Conhece', `${c.known.length} arcanas`)}${kv('alert', 'Hoje', c.studiedToday ? 'já estudou' : c.canStudy ? 'pode estudar' : 'sem o grimório', c.studiedToday || !c.canStudy ? 'error' : 'ok')}</ul>
      <p class="t20tk-gr-callout t20tk-loja-alert">${ico('alert')}Trocar magias só no próximo estudo (uma vez por dia, no relógio do mundo). JdA p. 37.</p>
      ${gm ? `<label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" name="advanceTime" ${this.advanceTime ? 'checked' : ''}> Avançar o relógio do mundo em 1 hora</label>` : ''}
      <div class="t20tk-gr-pair">${gm && c.studiedToday ? `<button type="button" class="t20tk-ui-button" data-action="release">${ico('undo')}Liberar memorização</button>` : ''}<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="openBuscador">${ico('search')}Abrir no Buscador</button></div>
      <div class="t20tk-cn-foot">${primary({ icon: 'book2', text: 'Estudar e memorizar', disabled: locked || !this.actor.isOwner, data: { 'data-action': 'study' } })}</div>`;
    return `<div class="t20tk-gr-split"><div class="t20tk-gr-col t20tk-grim-col">${main}</div><aside class="t20tk-gr-side">${side}</aside></div>`;
  }

  /** Painel do item: PV, magias escritas e o que dá para fazer com ele. */
  #renderBook(kv, bar) {
    const c = this.ctxData;
    const button = (action, icon, label) => `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="${action}">${ico(icon)}${label}</button>`;
    const owner = this.actor.isOwner;
    const head = `<h4 class="t20tk-gr-sidehead">${ico('book2')}O grimório</h4>`;
    if (c.bookState === 'nunca') return `${head}<p class="t20tk-bz-note">Esta ficha ainda não tem o grimório no inventário. Ele entra sozinho no próximo estudo.</p>${owner ? `<div class="t20tk-gr-pair">${button('bookCreate', 'plus', 'Pôr no inventário')}</div>` : ''}`;
    if (c.bookState === 'perdido') return `${head}<ul class="t20tk-gr-kv">${kv('alert', 'Situação', 'perdido', 'error')}${kv('clock', 'Recuperar', '1 semana')}${kv('coins', 'Custo', 'T$ 100', 'gold')}</ul>${owner ? `<div class="t20tk-gr-pair">${button('bookRecover', 'undo', 'Recuperar grimório')}</div>` : ''}`;
    const pv = c.book.system?.pv ?? {};
    const destroyed = c.bookState === 'destruido';
    return `${head}${bar('book2', 'PV', Number(pv.value) || 0, Number(pv.max) || 0)}
      <ul class="t20tk-gr-kv">${kv(destroyed ? 'alert' : 'check', 'Situação', destroyed ? 'destruído' : c.bookState === 'danificado' ? 'danificado' : 'inteiro', destroyed ? 'error' : 'ok')}${kv('book2', 'Magias escritas', String(c.known.length))}</ul>
      <div class="t20tk-gr-pair">${button('bookOpen', 'book2', 'Abrir item')}${owner ? (destroyed ? button('bookRecover', 'undo', 'Recuperar') : button('bookDamage', 'alert', 'Sofrer dano')) : ''}</div>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const root = this.element;
    root.querySelector('[data-grim-filters]')?.addEventListener('toggle', ev => { this.filtersOpen = ev.target.open; });
    // A caixa do relógio fica guardada na janela: marcar magias redesenha o painel e não pode desmarcá-la.
    root.querySelector('input[name="advanceTime"]')?.addEventListener('change', ev => { this.advanceTime = ev.target.checked; });
    // A escolha muda as cartas e as linhas: guarda a seleção e desenha de novo (sem recarregar a ficha).
    root.querySelectorAll('input[name="memorize"]').forEach(b => b.addEventListener('change', () => {
      this.pending = new Set([...root.querySelectorAll('input[name="memorize"]')].filter(x => x.checked).map(x => x.value));
      this.render({ filtersOnly: true });
    }));
    bindSpellFilterPanel(root, this.sf, () => this.render({ filtersOnly: true }));
  }

  _onFirstRender() {
    watchActor(this, { ignore: COMBAT_PATHS });
    // PV do Mago também mudam por poderes e efeitos: confere o item ao abrir.
    if (this.actor) syncGrimorio(this.actor).catch(error => console.error('[T20 Toolkit] Grimório:', error));
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static async #onStudy() {
    const actor = this.actor;
    if (!actor?.isOwner) return ui.notifications.warn('Você não tem permissão para alterar esta ficha.');
    const c = this.ctxData;
    const selectedIds = [...this.element.querySelectorAll('input[name="memorize"]:checked')].map(b => b.value);
    const check = validateStudy({ selectedIds, known: c.known, lastStudyDay: c.data.lastStudyDay, today: c.day, isGM: game.user.isGM, grimorio: studyState(actor) });
    if (!check.ok) return ui.notifications.warn(check.errors.join(' '));
    if (selectedIds.length < check.limit) {
      const ok = await toolkitDialog().confirm({
        window: { title: 'Memorizar menos magias?' },
        content: `<p>Você escolheu ${selectedIds.length} de ${check.limit} magias. Só poderá trocar amanhã. Continuar?</p>`,
        rejectClose: false
      });
      if (!ok) return;
    }
    if (c.studiedToday && game.user.isGM) {
      const ok = await toolkitDialog().confirm({
        window: { title: 'Estudar de novo hoje?' },
        content: '<p>Este personagem já estudou hoje. Como mestre, você pode registrar um novo estudo. Continuar?</p>',
        rejectClose: false
      });
      if (!ok) return;
    }
    const chosen = new Set(selectedIds);
    const updates = c.known
      .filter(s => s.prepared !== chosen.has(s.id))
      .map(s => ({ _id: s.id, 'system.preparada': chosen.has(s.id) }));
    // Lê e zera a caixa do relógio antes de mexer na ficha: a atualização redesenha a janela já desmarcada.
    const advance = this.advanceTime ?? this.element.querySelector('input[name="advanceTime"]')?.checked;
    this.advanceTime = false;
    let saved = false;
    try {
      const flagUpdate = {
        [`flags.${MODULE_ID}.grimorio`]: { lastStudyDay: c.day, lastStudyTime: game.time.worldTime, memorized: selectedIds }
      };
      if (!actor.getFlag('tormenta20', 'mago')) flagUpdate['flags.tormenta20.mago'] = true; // liga o sol de "preparada" na ficha
      await Promise.all([updates.length ? actor.updateEmbeddedDocuments('Item', updates) : null, actor.update(flagUpdate)]);
      saved = true;
      this.pending = null;
      // Ficha de antes do grimório virar item: ele entra no inventário no primeiro estudo.
      if (c.bookState === 'nunca') await ensureGrimorio(actor).catch(error => console.error('[T20 Toolkit] Grimório:', error));
      if (advance && game.user.isGM) await game.time.advance(3600);
      const memo = c.known.filter(s => chosen.has(s.id));
      await postCard(actor, {
        tool: 'grimorio', tone: 'success', title: 'Estudo do grimório', subtitle: `${actor.name} · 1 hora`,
        itemsTitle: `Memorizadas (${memo.length})`, items: memo.map(s => ({ name: s.name, img: s.item?.img, note: s.circle ? `${s.circle}º círculo` : '' })),
        note: memo.length ? '' : 'Nenhuma magia memorizada.'
      });
      ui.notifications.info(`${plural(memo.length, 'magia memorizada', 'magias memorizadas', 'Nenhuma magia memorizada')}.`);
    } catch (error) {
      if (!saved) this.advanceTime = advance; // só volta se o estudo não foi gravado (o relógio ainda não andou)
      console.error('[T20 Toolkit] Falha ao registrar o estudo:', error);
      ui.notifications.error(`Não foi possível registrar o estudo: ${error.message}`);
    }
  }

  static async #onRelease() {
    if (!game.user.isGM) return;
    await this.actor.update({ [`flags.${MODULE_ID}.grimorio.lastStudyDay`]: null });
    ui.notifications.info('Novo estudo liberado para hoje.');
  }

  /** Botões do painel do item. */
  static async #onBook(event, target) {
    const actor = this.actor;
    const run = { bookCreate: () => ensureGrimorio(actor), bookOpen: () => ownGrimorio(actor)?.sheet?.render(true), bookDamage: () => promptDamage(actor), bookRecover: () => promptRecover(actor) }[target.dataset.action];
    try { await run?.(); } catch (error) {
      console.error('[T20 Toolkit] Grimório:', error);
      ui.notifications.error(`Não foi possível alterar o grimório: ${error.message}`);
    }
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }

  static #onOpenBuscador() { game.t20Toolkit?.buscador?.open({ actor: this.actor }); }
}

export async function openGrimorio({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-grimorio-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new GrimorioApp({ actor, ...hostedWide() });
  await present(app);
  return app;
}
