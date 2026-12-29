/**
 * Melhor Amigo — janela do Toolkit (mesma moldura e cartas do Golpe Pessoal e das Missas).
 * Sem amigo ligado: criação (tipo, tamanho, perícias, arma natural, parceiro e truques). Com amigo: truques que ele sabe
 * e os que pode aprender; na lateral, a ficha dele, o parceiro e o que o treinador faz com ele.
 */
import { actorLevel, escapeHtml, hasPower } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BOOK, DAMAGE, SIZES, SKILLS, SKILL_COUNT, TRICKS, TYPES, creationProblems, naturalWeapons, trickById, trickLimit, trickMissing } from './amigo-rules.js';
import {
  createFriend, direct, forgetTrick, friendLimit, friendState, friendsOf, heroPack, isFriend, learnTrick, missingFor, partnerOptions, releaseFriend, setNear, setPartner, trainerLevel, trainerOf, treat, weaponsOf
} from './amigo-actions.js';

const TYPE_ICO = { animal: 'paw', construto: 'gear', espirito: 'sun', monstro: 'flame', mortovivo: 'skull' };
const LEVEL_LABEL = { iniciante: 'iniciante', veterano: 'veterano', mestre: 'mestre' };
const num = v => Number(v) || 0;
const signed = n => (n < 0 ? `−${-n}` : `+${n}`);

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
/** Ação da janela: mostra o erro como aviso em vez de quebrar. */
const guard = fn => async function (event, target) {
  if (this.busy) return;
  this.busy = true;
  try { await fn.call(this, event, target); }
  catch (error) { console.error('[T20 Toolkit] Melhor amigo:', error); ui.notifications.warn(error.message); }
  finally { this.busy = false; }
  if (this.rendered) this.render();
};

export class AmigoApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-amigo-app'],
    tag: 'section',
    window: { title: 'Melhor Amigo', icon: 'fa-solid fa-paw', resizable: true },
    position: { width: 1040, height: 780 },
    actions: {
      t20nav: onNavigate,
      theme: onTheme,
      openSheet() { this.actor?.sheet?.render(true); },
      palPick(_e, t) { this.view = t.dataset.id; this.render(); },
      palType(_e, t) { this.draft.type = t.dataset.id; this.#prune(); this.render(); },
      palSkill(_e, t) { this.#toggle(this.draft.skills, t.dataset.id, SKILL_COUNT); this.render(); },
      palDraftTrick(_e, t) { this.#toggle(this.draft.tricks, t.dataset.id, this.max); this.#prune(); this.render(); },
      palCreate: guard(async function () { const made = await createFriend(this.actor, this.draft); if (made) { this.view = made.id; this.draft = this.#blank(); } }),
      palLearn: guard(async function (_e, t) { await learnTrick(this.friend, t.dataset.id); }),
      palForget: guard(async function (_e, t) {
        const item = this.friend.items.get(t.dataset.id);
        const ok = item && await toolkitDialog().confirm({ window: { title: 'Esquecer truque' }, content: `<p>Tirar <b>${escapeHtml(item.name)}</b> da ficha de ${escapeHtml(this.friend.name)}? O que entrou junto (arma ou magia) sai também.</p>`, rejectClose: false });
        if (ok) await forgetTrick(this.friend, item.id);
      }),
      palSheet() { this.friend?.sheet?.render(true); },
      palWeapon: guard(async function (_e, t) { await this.friend.items.get(t.dataset.id)?.roll(); }),
      palDirect: guard(async function (_e, t) { await direct(this.friend, { attack: t.dataset.attack === '1' }); }),
      palTreat: guard(async function () { await treat(this.friend); }),
      palNear: guard(async function () { await setNear(this.friend, this.friend.flags['t20-toolkit'].amigo.perto === false); }),
      palRelease: guard(async function () {
        const ok = await toolkitDialog().confirm({ window: { title: 'Desfazer o vínculo' }, content: `<p>${escapeHtml(this.friend.name)} deixa de ser o melhor amigo de ${escapeHtml(this.actor.name)}. A ficha dele continua existindo. Treinar um novo leva um mês de trabalho.</p>`, rejectClose: false });
        if (ok) { await releaseFriend(this.friend); this.view = ''; }
      })
    }
  };

  constructor({ actor = null, view = '', ...options } = {}) {
    super({ id: `t20tk-amigo-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.view = view;
    this.draft = this.#blank();
    this.busy = false;
    this._hooks = [];
  }

  get title() { return this.actor ? `Melhor Amigo — ${this.actor.name}` : 'Melhor Amigo'; }
  get level() { return trainerLevel(this.actor); }
  get max() { return trickLimit(this.level, { intensive: [...(this.actor?.items ?? [])].some(i => i.type === 'poder' && /^treino intensivo/i.test(i.name)) }); }

  #blank() { return { name: '', type: 'animal', size: 'med', damage: 'perfuracao', partner: 'guardiao', skills: ['fort', 'luta', 'refl'], tricks: [] }; }
  #toggle(list, id, max) {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    else if (list.length < max) list.push(id);
    else ui.notifications.info(`Já tem ${max}: tire um antes.`);
  }
  #ctx(known) { const d = this.draft; return { level: this.level, type: d.type, size: d.size, known, weapons: naturalWeapons(d.type, d.tricks), creating: true }; }
  /** Tira do rascunho os truques que deixaram de caber (troca de tipo, tamanho ou de um pré-requisito). */
  #prune() {
    const kept = [];
    for (const id of this.draft.tricks) if (!trickMissing(trickById(id), this.#ctx(kept)).length) kept.push(id);
    this.draft.tricks = kept;
  }

  async _prepareContext() {
    this.friends = friendsOf(this.actor);
    this.friend = this.friends.find(f => f.id === this.view) ?? (this.view === 'novo' ? null : this.friends[0] ?? null);
    return {};
  }

  async _renderHTML() {
    const a = this.actor, frame = { tool: 'amigo', extra: 't20tk-eng t20tk-golpe t20tk-missas t20tk-amigo', actor: a, eyebrow: 'Treinador', title: 'Melhor Amigo', subtitle: 'Um parceiro especial, com ficha própria, que cresce com o treinador.' };
    const empty = text => toolFrame(frame, `<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">${text}</p></div>`);
    if (!a) return empty('Abra pela ficha do Treinador (botão Toolkit).');
    if (!this.level) return empty(`${escapeHtml(a.name)} não tem a classe Treinador (Heróis de Arton p. 17). O melhor amigo vem dela.`);
    if (!heroPack()) return empty('Ative a Biblioteca de Arton neste mundo: a classe, os tipos e os truques do melhor amigo vêm dela.');
    const can = friendLimit(a), st = this.friend ? friendState(this.friend, a) : null;
    frame.chips = [{ ico: 'user', text: `Treinador ${this.level}` }, { ico: 'star', text: `Carisma ${signed(num(a.system.atributos?.car?.value))}` }];
    frame.stats = [{ ico: 'mana', label: 'PM', value: `${num(a.system.attributes.pm.value)}/${num(a.system.attributes.pm.max)}` }, { ico: 'paw', label: 'Truques', value: st ? `${st.ids.length}/${st.slots.max}` : `${this.draft.tricks.length}/${this.max}` }];
    const room = this.friends.length < can;
    const tab = (id, label, on) => `<button type="button" class="t20tk-ui-button${on ? ' t20tk-ui-button--primary' : ''}" data-action="palPick" data-id="${escapeHtml(id)}" aria-pressed="${on}">${escapeHtml(label)}</button>`;
    const tabs = this.friends.length && (this.friends.length > 1 || room) ? `<div class="t20tk-gr-tabsrow">${this.friends.map(f => tab(f.id, f.name, f === this.friend)).join('')}${room ? tab('novo', 'Novo amigo', !this.friend) : ''}</div>` : '';
    return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${tabs}${st ? this.#tricks(st) : this.#create()}</div><aside class="t20tk-gr-side">${st ? this.#side(st) : this.#createSide()}</aside></div>`);
  }

  #card({ id, name, text, icon, on = false, locked = '', action, foot = '', book = '' }) {
    const state = locked ? `<span class="t20tk-golpe-pick">${ico('lock')}${escapeHtml(locked)}</span>` : on ? `<span class="t20tk-grim-state">${ico('checkc')}Escolhido</span>` : `<span class="t20tk-golpe-pick">${ico('plus')}Escolher</span>`;
    const body = `<span class="t20tk-loja-card-top"><span class="t20tk-loja-tile">${ico(icon)}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(name)}</b>${book ? `<small>${escapeHtml(book)}</small>` : ''}</span></span><span class="t20tk-golpe-text">${escapeHtml(text)}</span><span class="t20tk-loja-card-foot">${foot || state}</span>`;
    return `<li class="t20tk-loja-card t20tk-golpe-card${on ? ' is-in' : ''}${locked ? ' is-locked' : ''}">${action && !locked ? `<button type="button" class="t20tk-missa-pick" data-action="${action}" data-id="${escapeHtml(id)}" aria-pressed="${on}">${body}</button>` : `<div class="t20tk-missa-pick"${locked ? ' aria-disabled="true"' : ''}>${body}</div>`}</li>`;
  }
  #cards(list) { return `<ol class="t20tk-loja-grid-cards t20tk-golpe-cards">${list.join('')}</ol>`; }
  #head(icon, text, n = '') { return `<h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico(icon)}${text}${n ? `<span class="t20tk-grim-n">${escapeHtml(n)}</span>` : ''}</h4>`; }

  /* ---------- criar ---------- */

  #create() {
    const d = this.draft, trained = d.type === 'animal' ? ['perc', 'sobr'] : [];
    const types = Object.entries(TYPES).map(([id, t]) => this.#card({ id, name: t.label, text: t.text, icon: TYPE_ICO[id], on: d.type === id, action: 'palType' }));
    const skills = Object.entries(SKILLS).map(([k, l]) => { const on = d.skills.includes(k); return `<button type="button" class="t20tk-amigo-chip${on ? ' is-on' : ''}" data-action="palSkill" data-id="${k}" aria-pressed="${on}">${escapeHtml(l)}${trained.includes(k) ? ' (já vem do tipo)' : ''}</button>`; }).join('');
    const tricks = TRICKS.map(t => { const on = d.tricks.includes(t.id), miss = on ? [] : trickMissing(t, this.#ctx(d.tricks)); return { on, locked: miss.length > 0, html: this.#card({ id: t.id, name: t.name, text: t.text, icon: 'paw', on, locked: miss.length ? `Pede ${miss.join(', ')}` : '', action: 'palDraftTrick' }) }; });
    const off = tricks.filter(t => t.locked);
    return `${this.#head('paw', 'Tipo')}${this.#cards(types)}
      ${this.#head('dice', 'Perícias treinadas', `${d.skills.length} de ${SKILL_COUNT}`)}<div class="t20tk-amigo-chips">${skills}</div>
      ${this.#head('star', 'Truques', `${d.tricks.length} de ${this.max}`)}${this.#cards(tricks.filter(t => !t.locked).map(t => t.html))}
      ${off.length ? `<details class="t20tk-missa-more"><summary>${ico('lock')}Ainda não pode aprender (${off.length})</summary>${this.#cards(off.map(t => t.html))}</details>` : ''}`;
  }
  #select(name, label, options, value) { return `<label class="t20tk-missa-field">${escapeHtml(label)}<select data-pal="${name}">${options.map(([k, l]) => `<option value="${escapeHtml(k)}"${k === value ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></label>`; }
  #createSide() {
    const d = this.draft, problems = creationProblems(d, { level: this.level, max: this.max }), left = this.max - d.tricks.length;
    return `<h4 class="t20tk-gr-sidehead">${ico('paw')}Novo amigo</h4>
      <label class="t20tk-missa-field">Nome<input type="text" data-pal="name" value="${escapeHtml(d.name)}" maxlength="80" placeholder="Como ele se chama?"></label>
      ${this.#select('size', 'Tamanho', Object.entries(SIZES), d.size)}
      ${d.tricks.includes('anatomia') ? '' : this.#select('damage', 'Arma natural (1d8, x2)', Object.entries(DAMAGE), d.damage)}
      ${this.#select('partner', 'Tipo de parceiro (com o mestre)', [['', 'Nenhum pelo Toolkit'], ...partnerOptions], d.partner)}
      <p class="t20tk-bz-note" data-pal-problem>${escapeHtml(problems[0] ?? (left ? `Ainda ${left === 1 ? 'cabe 1 truque' : `cabem ${left} truques`}. Dá para escolher depois.` : 'Pronto para criar.'))}</p>
      <button type="button" class="t20tk-ui-button t20tk-gr-split-all" data-action="palCreate" ${problems.length ? 'disabled' : ''}>${ico('plus')}Criar ficha</button>
      <p class="t20tk-bz-note">Cria um personagem na pasta do treinador, com os mesmos donos. For, Des, Con e Sab 1, Int –4, Car 0, mais o tipo. (${BOOK})</p>`;
  }

  /* ---------- amigo na ficha ---------- */

  #tricks(st) {
    const known = st.known.map(k => this.#card({ id: k.item.id, name: k.item.name, text: k.trick.text, icon: 'paw', on: true, foot: `<span class="t20tk-grim-state">${ico('checkc')}Sabe</span><button type="button" class="t20tk-bz-link" data-action="palForget" data-id="${k.item.id}">Esquecer</button>` }));
    const rest = TRICKS.map(t => ({ t, miss: missingFor(st, t) })).filter(x => !x.miss.includes('já aprendeu'));
    const full = st.slots.left < 1;
    const card = x => this.#card({ id: x.t.id, name: x.t.name, text: x.t.text, icon: 'paw', action: 'palLearn', locked: x.miss.length ? `Pede ${x.miss.join(', ')}` : full ? 'Sem vaga' : '', foot: x.miss.length || full ? '' : `<span class="t20tk-golpe-pick">${ico('plus')}Aprender</span>` });
    const open = rest.filter(x => !x.miss.length), off = rest.filter(x => x.miss.length);
    const extra = st.slots.extra ? ` (${st.slots.extra} de Ensinar Truque)` : '';
    return `${this.#head('star', `Truques de ${escapeHtml(st.friend.name)}`, `${st.ids.length} de ${st.slots.max}${extra}`)}
      ${st.slots.left < 0 ? `<p class="t20tk-bz-warn">${-st.slots.left} truque(s) acima do limite do treinador.</p>` : ''}
      ${known.length ? this.#cards(known) : '<p class="t20tk-bz-note">Nenhum ainda.</p>'}
      ${this.#head('plus', 'Pode aprender', st.slots.left > 0 ? `${st.slots.left} vaga${st.slots.left > 1 ? 's' : ''}` : 'sem vaga agora')}${this.#cards(open.map(card))}
      ${off.length ? `<details class="t20tk-missa-more"><summary>${ico('lock')}Falta pré-requisito (${off.length})</summary>${this.#cards(off.map(card))}</details>` : ''}`;
  }
  #side(st) {
    const f = st.friend, s = f.system, a = this.actor, near = st.data.perto !== false;
    const kv = (icon, k, v) => `<li>${ico(icon)}<span>${k}</span><b>${escapeHtml(String(v))}</b></li>`;
    const act = (action, label, icon, extra = '') => `<button type="button" class="t20tk-ui-button" data-action="${action}" ${extra}>${ico(icon)}${escapeHtml(label)}</button>`;
    return `<div class="t20tk-amigo-who"><img src="${escapeHtml(f.img)}" alt=""><span class="t20tk-gr-item-text"><b>${escapeHtml(f.name)}</b><small>${escapeHtml(`${TYPES[st.data.tipo]?.label ?? ''} · nível ${actorLevel(f)}`)}</small></span></div>
      <ul class="t20tk-gr-kv">${kv('heart', 'PV', `${num(s.attributes.pv.value)}/${num(s.attributes.pv.max)}`)}${kv('shield', 'Defesa', num(s.attributes.defesa.value))}${kv('mana', 'PM', 'os do treinador')}</ul>
      ${act('palSheet', 'Abrir a ficha dele', 'user')}
      <h4 class="t20tk-gr-sidehead">${ico('swords')}Ataques</h4>${weaponsOf(f).map(w => act('palWeapon', w.name, 'swords', `data-id="${w.id}"`)).join('') || '<p class="t20tk-bz-note">Nenhuma arma na ficha.</p>'}
      <h4 class="t20tk-gr-sidehead">${ico('target')}Direcionar (2 PM)</h4><div class="t20tk-gr-pair">${act('palDirect', 'Perícia', 'dice', 'data-attack="0"')}${act('palDirect', 'Ataque', 'swords', 'data-attack="1"')}</div>
      ${hasPower(a, 'Petisco Merecido') ? act('palTreat', 'Petisco Merecido (2 PM)', 'heart') : ''}
      <h4 class="t20tk-gr-sidehead">${ico('users')}Parceiro ${LEVEL_LABEL[st.partner]}</h4>
      ${this.#select('setPartner', 'Tipo', [['', 'Nenhum pelo Toolkit'], ...partnerOptions], st.data.parceiro ?? '')}
      <label class="t20tk-bz-check t20tk-grim-check"><input type="checkbox" data-action="palNear" ${near ? 'checked' : ''}> Em alcance curto</label>
      <p class="t20tk-bz-note">O bônus fica na ficha de ${escapeHtml(a.name)} enquanto ele estiver em alcance curto. Montaria: combine com o mestre e use o parceiro da montaria.</p>
      <button type="button" class="t20tk-bz-link" data-action="palRelease">Desfazer o vínculo</button>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }
  _onRender() {
    for (const el of this.element.querySelectorAll('[data-pal]')) el.addEventListener('change', () => {
      if (el.dataset.pal === 'setPartner') { setPartner(this.friend, el.value).then(ok => { if (!ok) this.render(); }).catch(error => { ui.notifications.warn(error.message); this.render(); }); return; }
      this.draft[el.dataset.pal] = el.value;
      this.#prune();
      this.render();
    });
  }
  /** Redesenha quando mexem na ficha do treinador ou na de um amigo dele. */
  _onFirstRender() {
    let timer = null;
    const mine = doc => { const a = doc?.documentName === 'Actor' ? doc : doc?.parent; return !!a && (a === this.actor || (isFriend(a) && trainerOf(a) === this.actor)); };
    for (const hook of ['createItem', 'updateItem', 'deleteItem', 'updateActor', 'createActor', 'deleteActor', 'createActiveEffect', 'deleteActiveEffect']) {
      this._hooks.push([hook, Hooks.on(hook, doc => { if (!mine(doc)) return; clearTimeout(timer); timer = setTimeout(() => { if (this.rendered && !this.busy) this.render(); }, 120); })]);
    }
  }
  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }
}

/** Abre pelo treinador; aberta pela ficha do amigo, mostra a do treinador com ele escolhido. */
export async function openAmigo({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  let view = '';
  if (isFriend(actor) && trainerOf(actor)) { view = actor.id; actor = trainerOf(actor); }
  const existing = foundry.applications.instances.get(`t20tk-amigo-${actor?.id ?? 'livre'}`);
  if (existing) { if (view) existing.view = view; await existing.render(); return reopen(existing); }
  const app = new AmigoApp({ actor, view, ...hosted() });
  await present(app);
  return app;
}
