/** Janela de Parceiros do personagem: quem acompanha, quem ficou na base, o limite e o que somam na ficha. */
import { actorClasses, actorLevel, escapeHtml } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { watchActor } from '../ui/live-refresh.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { toolkitDialog } from '../ui/dialog.js';
import { button, kvList, note, primary, sceneHead, sideHead } from '../ui/cenas.js';
import { checkField, selectField, textField } from '../mestre/ferramentas-actions.js';
import { PARTNER_LEVELS, helperSkills } from '../fabricacao/ajudas-rules.js';
import { FREE_TYPES, SOURCES, TYPE_ICON, TYPE_LABELS, baseLimit, bonusRows, levelLabel, linesOf } from './parceiros-rules.js';
import { dropPartner, extrasOf, movePartner, offers, partnerFits, partnerLimit, partnersOf, savePartner } from './parceiros-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const plural = n => `${n} parceiro${n === 1 ? '' : 's'}`;
const fromIcon = p => (/Bases$/.test(p.from) ? 'bases' : /Domínios$/.test(p.from) ? 'castle' : /Negócios$/.test(p.from) ? 'briefcase' : 'user');
const typeText = p => p.types.map(t => TYPE_LABELS[t]).join(' e ').replace(/ e (.)/, (_m, c) => ` e ${c.toLowerCase()}`);
const face = types => `<span class="t20tk-pa-face">${ico(TYPE_ICON[types[0]] ?? 'user')}</span>`;

export class ParceirosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-parceiros-app'], tag: 'section',
    window: { title: 'Parceiros', icon: 'fa-solid fa-handshake', resizable: true }, position: { width: 1200, height: 840 },
    actions: { add: single(ParceirosApp.#onAdd), offer: single(ParceirosApp.#onOffer), edit: single(ParceirosApp.#onEdit), take: single(ParceirosApp.#onTake), leave: single(ParceirosApp.#onLeave), takeOne: single(ParceirosApp.#onTakeOne), t20nav: onNavigate, theme: onTheme, openSheet: ParceirosApp.#onOpenSheet }
  };
  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-parceiros-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this._hooks = [];
  }
  get title() { return this.actor ? `Parceiros: ${this.actor.name}` : 'Parceiros'; }

  async _renderHTML() {
    const a = this.actor, frame = { tool: 'parceiros', extra: 't20tk-eng t20tk-cn t20tk-parceiros', actor: a, title: 'Parceiros' };
    if (!a) return toolFrame({ ...frame, subtitle: 'Quem acompanha o personagem.' }, `<div class="t20tk-cn-body">${note('Abra pela ficha de um personagem.')}</div>`);
    const list = partnersOf(a), lim = partnerLimit(a, list), ext = extrasOf(a), level = actorLevel(a) || 1, own = a.isOwner;
    const along = list.filter(p => p.along), home = list.filter(p => !p.along), more = offers(a), cls = actorClasses(a).map(c => `${c.name} ${c.level}`).join(', ');
    const edit = p => (own ? button({ icon: 'pencil', text: 'Editar', data: { 'data-action': 'edit', 'data-id': p.id }, title: `Editar ${p.name}` }) : '');
    const outside = p => (lim.free === p.id ? 'fora do limite pela Cocheira' : p.counts ? '' : 'fora do limite');
    const card = p => `<li class="t20tk-pa-card"><header>${face(p.types)}<span class="t20tk-pa-who"><b>${escapeHtml(p.name)}</b><small>${escapeHtml([typeText(p), outside(p)].filter(Boolean).join(', '))}</small></span><span class="t20tk-pa-tag">${levelLabel(p.level)}</span></header>
      <ul>${linesOf(p).map(l => `<li>${ico('up')}<span>${escapeHtml(l)}</span></li>`).join('')}</ul><footer><small>${p.from ? `${ico(fromIcon(p))}${escapeHtml(p.from)}` : ''}</small>${edit(p)}${own ? button({ text: 'Deixar na base', data: { 'data-action': 'leave', 'data-id': p.id } }) : ''}</footer></li>`;
    const free = lim.left > 0 ? `<li class="t20tk-pa-card is-free">${ico('plus')}<b>${lim.left === 1 ? 'Vaga livre' : `${lim.left} vagas livres`}</b><p>Cabe${lim.left === 1 ? '' : 'm'} mais ${plural(lim.left)} no limite</p>${own ? (home.some(p => p.types.length) ? button({ text: 'Levar um da base', data: { 'data-action': 'takeOne' } }) : button({ text: 'Adicionar parceiro', data: { 'data-action': 'add' } })) : ''}</li>` : '';
    const row = (types, name, tags, icon, text, act) => `<li>${face(types)}<span class="t20tk-pa-who"><span><b>${escapeHtml(name)}</b>${tags}</span><small>${escapeHtml(text)}</small></span>${act}</li>`;
    const kept = home.map(p => row(p.types, p.name, `<span class="t20tk-pa-tag">${levelLabel(p.level)}</span>${p.types.length ? '' : `<span class="t20tk-pa-tag" data-tone="warn">${ico('alert')}Falta o tipo</span>`}`, '', [typeText(p), p.from].filter(Boolean).join(' · '), own ? `${edit(p)}${p.types.length ? button({ text: 'Levar', data: { 'data-action': 'take', 'data-id': p.id } }) : ''}` : ''));
    const offered = more.map(o => row(o.types, o.name, `<span class="t20tk-pa-tag">${levelLabel(o.level)}</span>${o.types.length ? '<span class="t20tk-pa-tag">Disponível</span>' : `<span class="t20tk-pa-tag" data-tone="warn">${ico('alert')}Falta o tipo</span>`}`, '', o.from, own ? button({ icon: 'plus', text: o.types.length ? 'Adicionar' : 'Escolher tipo', data: { 'data-action': 'offer', 'data-source': o.source } }) : ''));
    const main = `${sceneHead('handshake', 'Acompanhando', plural(along.length))}<ul class="t20tk-pa-cards">${along.map(card).join('')}${free}</ul>
      ${sceneHead('bases', 'Na base', plural(home.length + more.length))}${kept.length + offered.length ? `<ul class="t20tk-pa-home">${kept.join('')}${offered.join('')}</ul>` : note('Ninguém na base.')}`;
    const names = new Map(sheetSkills(a).map(s => [s.key, s.label])), bonus = bonusRows(list, k => names.get(k) ?? k), over = lim.used > lim.max;
    const side = `${sideHead('up', 'Bônus na ficha')}${bonus.length ? kvList(bonus.map(b => ({ ico: b.icon, label: b.label, value: b.value }))) : note('Nenhum bônus fixo agora.')}
      ${note('Só soma quem está acompanhando. Quem fica na base não conta. Dano extra aparece na janela de ataque, para marcar uma vez por rodada.')}
      ${sideHead('handshake', 'Limite')}${kvList([{ ico: 'up', label: `Nível ${level}`, value: baseLimit(level) }, ext.palace ? { ico: 'castle', label: 'Palácio, em Domínios', value: '+1' } : null, ext.stable ? { ico: 'paw', label: 'Cocheira, em Negócios', value: 'montaria livre' } : null, { ico: 'handshake', label: 'Parceiros no limite', value: `${lim.used} / ${lim.max}`, tone: over ? 'warn' : '' }])}
      <div class="t20tk-pa-bar${lim.used >= lim.max ? ' is-full' : ''}" aria-hidden="true"><i style="width:${Math.min(100, lim.used / lim.max * 100)}%"></i></div>
      ${over ? note('Há parceiros além do limite. Deixe alguém na base.', 'warn') : ''}${note('O Melhor Amigo e os parceiros por uma cena não entram nesta conta.')}<div class="t20tk-gr-side-fill"></div>
      ${own ? primary({ icon: 'plus', text: 'Adicionar parceiro', data: { 'data-action': 'add' } }) : ''}`;
    return toolFrame({
      ...frame, who: escapeHtml(cls), subtitle: `Quem acompanha ${escapeHtml(a.name)} e o que cada um soma na ficha.`,
      stats: [{ ico: 'handshake', label: 'No limite', value: `${lim.used} de ${lim.max}` }, { ico: 'paw', label: 'Fora dele', value: lim.outside }, { ico: 'bases', label: 'Na base', value: home.length }]
    }, `<div class="t20tk-gr-split"><div class="t20tk-gr-col"><div class="t20tk-cn-body">${main}</div></div><aside class="t20tk-gr-side t20tk-pa-side" data-region="side">${side}</aside></div>`);
  }
  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }
  _onRender(...args) { super._onRender?.(...args); if (this.actor && !this._watching) { this._watching = true; watchActor(this); } }
  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    this._watching = false;
    super._onClose?.(options);
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Parceiros:', error); ui.notifications.error(`Parceiros: ${error.message}`); return null; }
    finally { if (this.rendered) this.render(); }
  }

  /** Janela de adicionar ou editar. `base`: valores iniciais; `choose`: tipos aceitos pela origem. */
  async #form(base, { edit = false, choose = null } = {}) {
    const a = this.actor, allowed = Object.entries(TYPE_LABELS).filter(([k]) => !choose || choose.includes(k)), skills = sheetSkills(a).filter(s => !['luta', 'pont'].includes(s.key)).map(s => [s.key, s.label]);
    const content = `<div class="t20tk-pa-form">${textField('name', 'Nome', base.name ?? '')}${selectField('t0', 'Tipo', [['', 'Escolher depois'], ...allowed], base.types?.[0] ?? '')}${choose ? '' : selectField('t1', 'Segundo tipo (se tiver)', [['', 'Nenhum'], ...allowed], base.types?.[1] ?? '')}
      ${selectField('level', 'Nível do parceiro', PARTNER_LEVELS.map(l => [l.id, l.label]), base.level ?? 'iniciante')}
      <div data-helper hidden>${[0, 1, 2].map(i => `<div data-skill="${i}">${selectField(`s${i}`, `Perícia ${i + 1}`, [['', 'Escolher'], ...skills], base.skills?.[i] ?? '')}</div>`).join('')}</div>
      ${textField('from', 'De onde veio (opcional)', base.from ?? '')}${textField('text', 'Benefício ou anotação (opcional)', base.text ?? '', `${Object.values(FREE_TYPES).join(', ')}: escreva aqui o que o livro dá. O Toolkit não soma sozinho.`)}
      ${checkField('counts', 'Conta no limite de parceiros', base.counts !== false)}${checkField('along', `Já está acompanhando ${a.name}`, !!base.along)}</div>`;
    const read = form => Object.fromEntries([...form.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]));
    const buttons = [{ action: 'cancel', label: 'Cancelar', callback: () => null }, { action: 'ok', label: edit ? 'Guardar' : 'Adicionar', default: true, callback: (_e, b) => ({ v: read(b.form) }) }];
    if (edit) buttons.unshift({ action: 'drop', label: 'Dispensar', icon: 'fa-solid fa-trash', callback: () => ({ drop: true }) });
    const out = await toolkitDialog().wait({
      window: { title: edit ? base.name : 'Adicionar parceiro', icon: 'fa-solid fa-handshake' }, position: { width: 460 }, content, rejectClose: false, buttons,
      render: (_e, dialog) => {
        const root = dialog.element, q = n => root.querySelector(`[name="${n}"]`);
        const show = () => {
          const helper = [q('t0')?.value, q('t1')?.value].includes('ajudante'), n = helperSkills(q('level').value);
          root.querySelector('[data-helper]').hidden = !helper;
          for (const d of root.querySelectorAll('[data-skill]')) d.hidden = Number(d.dataset.skill) >= n;
        };
        root.addEventListener('change', show);
        show();
      }
    });
    if (!out || typeof out !== 'object' || out.drop) return out;
    const v = out.v;
    return { data: { name: v.name || base.name, types: [v.t0, v.t1].filter(Boolean), level: v.level, skills: [v.s0, v.s1, v.s2].filter(Boolean), from: v.from, text: v.text, counts: v.counts, along: v.along && !!v.t0 } };
  }
  /** Limite cheio: pergunta quem fica na base. Devolve o id, '' se coube, null se desistiu. */
  async #swap(p) {
    const a = this.actor, list = partnersOf(a);
    if (partnerFits(a, p, list)) return '';
    const inside = partnerLimit(a, list).inside.map(id => list.find(x => x.id === id));
    const content = `<div class="t20tk-pa-swap"><b>Quem fica na base para levar ${escapeHtml(p.name)}?</b>${inside.map((x, i) => `<label><input type="radio" name="swap" value="${escapeHtml(x.id)}"${i ? '' : ' checked'}><span>${escapeHtml(x.name)}</span><small>${escapeHtml(typeText(x))} ${levelLabel(x.level).toLowerCase()}</small></label>`).join('')}</div>`;
    const id = await toolkitDialog().wait({
      window: { title: 'Limite cheio', icon: 'fa-solid fa-handshake' }, position: { width: 420 }, content, rejectClose: false,
      buttons: [{ action: 'cancel', label: 'Cancelar', callback: () => null }, { action: 'ok', label: 'Trocar', icon: 'fa-solid fa-rotate', default: true, callback: (_e, b) => ({ id: b.form.elements.swap.value }) }]
    });
    return id?.id ?? null;
  }
  async #store(base, opts) {
    const r = await this.#form(base, opts);
    if (!r) return;
    if (r.drop) {
      if (await toolkitDialog().confirm({ window: { title: 'Dispensar parceiro' }, content: `<p>Tirar ${escapeHtml(base.name)} da lista?</p>`, rejectClose: false })) await dropPartner(this.actor, base.id);
      return;
    }
    const going = r.data.along && !base.along;
    const p = await savePartner(this.actor, { ...(base.id ? { id: base.id } : {}), ...(base.source ? { source: base.source } : {}), ...r.data, along: going ? false : r.data.along });
    if (going) await this.#go(p);
  }
  async #go(p) {
    const swap = await this.#swap(p);
    if (swap !== null) await movePartner(this.actor, p.id, true, { swap });
  }
  #find(id) { return partnersOf(this.actor).find(p => p.id === id); }

  static #onAdd() { return this.#run(() => this.#store({ along: partnerLimit(this.actor).left > 0 })); }
  static #onOffer(_ev, b) { return this.#run(() => { const s = SOURCES[b.dataset.source]; return this.#store({ ...s, source: b.dataset.source }, { choose: s.choose }); }); }
  static #onEdit(_ev, b) { return this.#run(() => { const p = this.#find(b.dataset.id); return p && this.#store(p, { edit: true, choose: SOURCES[p.source]?.choose }); }); }
  static #onLeave(_ev, b) { return this.#run(() => movePartner(this.actor, b.dataset.id, false)); }
  static #onTake(_ev, b) { return this.#run(() => this.#go(this.#find(b.dataset.id))); }
  static #onTakeOne() {
    return this.#run(async () => {
      const home = partnersOf(this.actor).filter(p => !p.along && p.types.length);
      const r = home.length === 1 ? { id: home[0].id } : await toolkitDialog().prompt({ window: { title: 'Levar um da base' }, content: selectField('id', 'Parceiro', home.map(p => [p.id, `${p.name} (${typeText(p)})`])), rejectClose: false, ok: { label: 'Levar', callback: (_e, b) => ({ id: b.form.elements.id.value }) } });
      if (r?.id) await this.#go(this.#find(r.id));
    });
  }
  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openParceiros({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const old = foundry.applications.instances.get(`t20tk-parceiros-${actor?.id ?? 'livre'}`);
  if (old) return reopen(old);
  return present(new ParceirosApp({ actor, ...hostedWide() }));
}
