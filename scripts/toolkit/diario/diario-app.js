/** Janela do Diário da campanha: sessões por capítulo, pessoas e lugares, e o que falta fazer. */
import { escapeHtml } from '../core/t20.js';
import { plural } from '../core/util.js';
import { formatTC } from '../core/wallet.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { toolkitDialog } from '../ui/dialog.js';
import { postCard } from '../ui/chat.js';
import { button, kvList, note, primary, sceneHead, sideHead } from '../ui/cenas.js';
import { askForm, checkField, selectField, textField } from '../mestre/ferramentas-actions.js';
import { getGroup, groupMembers } from '../grupo/grupo-actions.js';
import { RELATIONS, RELATION_ICON, appearsIn, chapters, current, sessionTags, visiblePeople, visibleTodo, xpOf } from './diario-rules.js';
import { DIARY_HOOK, diaryOp, presentNow, readDiary } from './diario-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const ID = 't20tk-diario';
const TABS = [['sessoes', 'Sessões', 'book2'], ['pessoas', 'Pessoas e lugares', 'users']];
const day = at => (at ? new Date(at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');
const isToday = at => !!at && new Date(at).toDateString() === new Date().toDateString();
const area = (name, label, value) => `<div class="form-group stacked"><label>${label}</label><textarea class="t20tk-di-area" name="${name}">${escapeHtml(value)}</textarea></div>`;

export class DiarioApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-diario-app'], tag: 'section',
    window: { title: 'Diário da campanha', icon: 'fa-solid fa-pencil', resizable: true }, position: { width: 1200, height: 840 },
    actions: {
      openTab: DiarioApp.#onTab, session: DiarioApp.#onSession, person: DiarioApp.#onPerson, start: single(DiarioApp.#onStart), write: single(DiarioApp.#onWrite), details: DiarioApp.#onDetails,
      chat: single(DiarioApp.#onChat), newTodo: single(DiarioApp.#onNewTodo), dropTodo: single(DiarioApp.#onDropTodo), newPerson: single(DiarioApp.#onNewPerson), editPerson: single(DiarioApp.#onEditPerson), dropPerson: single(DiarioApp.#onDropPerson),
      t20nav: onNavigate, theme: onTheme
    }
  };
  constructor({ tab = 'sessoes', ...options } = {}) {
    super(options);
    this.ui = { tab, session: null, person: null };
  }

  async _renderHTML() {
    const gm = !!game.user?.isGM, d = readDiary(), todo = visibleTodo(d, gm), people = visiblePeople(d, gm);
    const view = this.ui.tab === 'pessoas' ? this.#people(d, gm, people, todo) : this.#sessions(d, gm, todo);
    const tabs = `<div class="t20tk-es-tabs t20tk-vg-tabs" role="tablist">${TABS.map(([id, label, icon]) => `<button type="button" role="tab" data-action="openTab" data-tab="${id}" aria-pressed="${this.ui.tab === id}" aria-selected="${this.ui.tab === id}">${ico(icon)}${label}</button>`).join('')}</div>`;
    const body = `<div class="t20tk-cn-body">${tabs}${view.main}</div>`;
    return toolFrame({
      tool: 'diario', extra: 't20tk-eng t20tk-cn t20tk-diario', actor: false, title: getGroup().name, subtitle: 'O que aconteceu em cada sessão, quem o grupo conheceu e o que ainda falta fazer.',
      stats: [{ ico: 'book2', label: 'Sessões', value: d.sessions.length }, { ico: 'users', label: 'Pessoas', value: people.filter(p => p.kind === 'pessoa').length }, { ico: 'clock', label: 'Pendentes', value: todo.filter(t => !t.done).length }]
    }, view.side ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${body}</div><aside class="t20tk-gr-side t20tk-di-side" data-region="side">${view.side}</aside></div>` : `<div class="t20tk-gr-col">${body}</div>`);
  }

  #todoList(rows) {
    return rows.length ? `<ul class="t20tk-di-todo">${rows.map(t => `<li${t.done ? ' class="is-done"' : ''}><label><input type="checkbox" data-todo="${escapeHtml(t.id)}"${t.done ? ' checked' : ''}><span>${escapeHtml(t.text)}</span></label><button type="button" data-action="dropTodo" data-id="${escapeHtml(t.id)}" title="Apagar pendência" aria-label="Apagar ${escapeHtml(t.text)}">${ico('x')}</button></li>`).join('')}</ul>` : note('Nada pendente.');
  }

  #sessions(d, gm, todo) {
    const next = (current(d)?.n ?? 0) + 1;
    if (!d.sessions.length) return { main: `<section class="t20tk-vg-empty"><span>${ico('pencil')}</span><b>O diário ainda está em branco</b><p>${gm ? 'Comece a primeira sessão e o Toolkit anota combates, compras e viagens.' : 'O mestre começa a primeira sessão.'}</p>${gm ? `<button type="button" class="t20tk-ui-button" data-action="start">${ico('plus')} Começar sessão 1</button>` : ''}</section>` };
    const now = current(d), s = d.sessions.find(x => x.id === this.ui.session) ?? now;
    const row = x => `<li><button type="button" class="t20tk-di-session" data-action="session" data-id="${escapeHtml(x.id)}" aria-pressed="${x === s}"><span class="t20tk-di-n"><b>${x.n}</b>sessão</span><span class="t20tk-di-body"><span><b>${escapeHtml(x.title || `Sessão ${x.n}`)}</b><small>${isToday(x.at) ? 'hoje' : day(x.at)}</small></span>
      <span class="t20tk-di-text">${escapeHtml(x.text || 'Sem resumo ainda.')}</span><span class="t20tk-di-tags">${sessionTags(d, x, { gm, money: formatTC }).map(t => `<span>${ico(t.icon)}${escapeHtml(t.text)}</span>`).join('')}</span></span></button></li>`;
    const main = `${sceneHead('', 'Sessões', 'Mais novas primeiro')}${chapters(d).map(c => `<section class="t20tk-di-chapter"${c.chapter ? ` aria-label="${escapeHtml(c.chapter)}"` : ''}>${c.chapter ? `<span class="t20tk-ribbon" aria-hidden="true">${escapeHtml(c.chapter)}</span>` : ''}<ol>${c.sessions.map(row).join('')}</ol></section>`).join('')}`;
    const xp = xpOf(s), team = groupMembers().length;
    // Na sessão em andamento, tudo o que falta; nas antigas, só o que nasceu nelas.
    const due = s === now ? [...todo].sort((a, b) => a.done - b.done) : todo.filter(t => t.session === s.id);
    const side = `${sideHead('book2', `Sessão ${s.n}`)}${kvList([{ ico: 'clock', label: 'Data', value: day(s.at) }, { ico: 'scroll', label: 'Capítulo', value: s.chapter }, { ico: 'users', label: 'Presentes', value: `${s.present.length} de ${Math.max(team, s.present.length)}` }, { ico: 'star', label: 'XP', value: xp ? `+${xp.toLocaleString('pt-BR')}` : s === now ? 'Ainda não' : 'Nenhum' }, { ico: 'coins', label: 'Tesouro', value: formatTC(s.auto.coins) }])}
      ${s.text ? `<p class="t20tk-di-long" tabindex="0">${escapeHtml(s.text)}</p>` : ''}${sideHead('check', 'Falta fazer')}${this.#todoList(due)}
      <p class="t20tk-di-hint">${ico('zap')}<span>Combates, compras, viagens e níveis entram sozinhos. Você só escreve o que quiser contar.</span></p><div class="t20tk-gr-side-fill"></div>
      ${gm ? `<div class="t20tk-gr-pair">${button({ icon: 'sliders', text: 'Detalhes', data: { 'data-action': 'details', 'data-id': s.id } })}${button({ icon: 'plus', text: `Sessão ${next}`, data: { 'data-action': 'start' }, title: `Começar a sessão ${next}` })}</div>` : ''}
      <div class="t20tk-gr-pair">${button({ icon: 'export', text: 'Mandar ao chat', data: { 'data-action': 'chat', 'data-id': s.id } })}${button({ icon: 'plus', text: 'Pendência', data: { 'data-action': 'newTodo', 'data-session': s.id }, title: 'Nova pendência' })}</div>
      ${primary({ icon: 'pencil', text: s.text ? 'Editar o resumo' : 'Escrever o resumo', data: { 'data-action': 'write', 'data-id': s.id } })}`;
    return { main, side };
  }

  #people(d, gm, people, todo) {
    const groups = [['pessoa', 'Pessoas', 'conhecida', 'conhecidas'], ['lugar', 'Lugares', 'visitado', 'visitados']];
    const p = people.find(x => x.id === this.ui.person) ?? people[0] ?? null, when = x => d.sessions.find(s => s.id === x.session);
    const icon = x => (x.kind === 'lugar' ? 'map' : RELATION_ICON[x.relation]);
    const card = x => { const s = when(x), tag = x.kind === 'lugar' ? x.role : x.role || RELATIONS[x.relation]; return `<button type="button" class="t20tk-di-card${x.hidden ? ' is-hidden' : ''}" data-action="person" data-id="${escapeHtml(x.id)}" aria-pressed="${x === p}"><span><i>${ico(icon(x))}</i><span><b>${escapeHtml(x.name)}</b><small>${escapeHtml([x.hidden ? 'Escondido' : '', tag, s ? `sessão ${s.n}` : ''].filter(Boolean).join(' · '))}</small></span></span><span class="t20tk-di-text">${escapeHtml(x.text)}</span></button>`; };
    const main = groups.map(([kind, title, one, many]) => { const list = people.filter(x => x.kind === kind); return `${sceneHead('', title, plural(list.length, one, many))}${list.length ? `<div class="t20tk-di-cards">${list.map(card).join('')}</div>` : note(kind === 'pessoa' ? 'O grupo ainda não conheceu ninguém.' : 'Nenhum lugar anotado.')}`; }).join('');
    const add = primary({ icon: 'plus', text: 'Nova pessoa ou lugar', data: { 'data-action': 'newPerson' } });
    if (!p) return { main, side: `${sideHead('users', 'Pessoas e lugares')}${note('Anote quem o grupo conhece e por onde passa.')}<div class="t20tk-gr-side-fill"></div>${add}` };
    const s = when(p), linked = todo.filter(t => t.person === p.id);
    const side = `${sideHead(icon(p), p.name)}${kvList([{ ico: 'handshake', label: 'Relação', value: p.kind === 'pessoa' ? RELATIONS[p.relation] : '' }, { ico: 'star', label: p.kind === 'pessoa' ? 'Papel' : 'O que é', value: p.role }, { ico: 'map', label: p.kind === 'pessoa' ? 'Lugar' : 'Fica em', value: p.place },
      { ico: 'book2', label: 'Desde', value: s ? `Sessão ${s.n}` : '' }, { ico: 'scroll', label: 'Aparece em', value: plural(appearsIn(d, p), 'sessão', 'sessões') }, { ico: 'eye', label: 'Quem vê', value: p.hidden ? 'Só o mestre' : 'Todo o grupo' }])}
      ${p.text ? `<p class="t20tk-di-long" tabindex="0">${escapeHtml(p.text)}</p>` : ''}${sideHead('check', 'Falta fazer')}${this.#todoList(linked)}
      ${gm ? `<p class="t20tk-di-hint">${ico('zap')}<span>O mestre pode esconder uma pessoa ou lugar até o grupo descobrir.</span></p>` : ''}<div class="t20tk-gr-side-fill"></div>
      <div class="t20tk-gr-pair">${button({ icon: 'pencil', text: 'Editar', data: { 'data-action': 'editPerson', 'data-id': p.id } })}${button({ icon: 'plus', text: 'Pendência', data: { 'data-action': 'newTodo', 'data-person': p.id }, title: 'Nova pendência' })}</div>
      ${gm ? button({ icon: 'trash', text: 'Apagar', tone: 'danger', data: { 'data-action': 'dropPerson', 'data-id': p.id } }) : ''}${add}`;
    return { main, side };
  }

  _replaceHTML(result, content) {
    replaceKeepingPlace(content, result);
    if (this._wired) return;
    this._wired = true;
    content.addEventListener('change', ev => { const id = ev.target.dataset?.todo; if (id) this.#run(() => diaryOp('check', { id, done: ev.target.checked })); });
  }
  _onRender(...args) {
    super._onRender?.(...args);
    this._hook ??= Hooks.on(DIARY_HOOK, () => { if (this.rendered) this.render(); });
  }
  _onClose(options) {
    if (this._hook !== undefined) Hooks.off(DIARY_HOOK, this._hook);
    this._hook = undefined;
    super._onClose?.(options);
  }
  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Diário:', error); ui.notifications.error(`Diário: ${error.message}`); if (this.rendered) this.render(); return null; }
  }
  #confirm(title, text) { return toolkitDialog().confirm({ window: { title }, content: `<p>${escapeHtml(text)}</p>`, rejectClose: false }); }

  static #onTab(_ev, b) { this.ui.tab = b.dataset.tab; this.render(); }
  static #onSession(_ev, b) { this.ui.session = b.dataset.id; this.render(); }
  static #onPerson(_ev, b) { this.ui.person = b.dataset.id; this.render(); }
  static #onStart() {
    return this.#run(async () => {
      const d = readDiary(), n = (current(d)?.n ?? 0) + 1, here = presentNow(), team = groupMembers();
      const v = await askForm(`Começar sessão ${n}`, `${textField('title', 'Título (opcional)', '')}${textField('chapter', 'Capítulo', current(d)?.chapter ?? '', 'Sessões seguidas com o mesmo capítulo ficam juntas.')}${this.#present(team, here.length ? here : team.map(a => a.id))}`, 'Começar');
      if (!v) return;
      await diaryOp('start', { title: v.title, chapter: v.chapter, present: team.filter(a => v[`p${a.id}`]).map(a => a.id) });
      Object.assign(this.ui, { tab: 'sessoes', session: null });
    });
  }
  #present(team, on) { return team.length ? `<fieldset class="t20tk-vg-who"><legend>Quem está presente</legend>${team.map(a => `<label><input type="checkbox" name="p${escapeHtml(a.id)}"${on.includes(a.id) ? ' checked' : ''}> ${escapeHtml(a.name)}</label>`).join('')}</fieldset>` : ''; }
  static #onWrite(_ev, b) {
    return this.#run(async () => {
      const s = readDiary().sessions.find(x => x.id === b.dataset.id);
      const v = await askForm(`Sessão ${s.n}`, `${textField('title', 'Título', s.title)}${area('text', 'O que aconteceu', s.text)}`, 'Guardar', { width: 560 });
      if (v) await diaryOp('session', { id: s.id, title: v.title, text: v.text });
    });
  }
  static #onDetails(_ev, b) {
    return this.#run(async () => {
      const s = readDiary().sessions.find(x => x.id === b.dataset.id), team = groupMembers(), date = s.at ? new Date(s.at - new Date(s.at).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';
      const v = await askForm(`Detalhes da sessão ${s.n}`, `<div class="form-group"><label>Data</label><input type="date" name="date" value="${date}"></div>${textField('chapter', 'Capítulo', s.chapter)}${this.#present(team, s.present)}${checkField('drop', 'Apagar esta sessão', false, 'Não dá para desfazer.')}`, 'Guardar');
      if (!v) return;
      if (v.drop) { if (await this.#confirm('Apagar sessão', `Apagar a sessão ${s.n} e o resumo dela?`)) { this.ui.session = null; await diaryOp('dropSession', { id: s.id }); } return; }
      const gone = s.present.filter(id => !team.some(a => a.id === id));
      await diaryOp('session', { id: s.id, chapter: v.chapter, present: [...gone, ...team.filter(a => v[`p${a.id}`]).map(a => a.id)], ...(v.date ? { at: new Date(`${v.date}T12:00:00`).getTime() } : {}) });
    });
  }
  static #onChat(_ev, b) {
    return this.#run(async () => {
      const d = readDiary(), s = d.sessions.find(x => x.id === b.dataset.id);
      await postCard(null, { tool: 'diario', title: s.title || `Sessão ${s.n}`, subtitle: [`Sessão ${s.n}`, s.chapter, day(s.at)].filter(Boolean).join(' · '), html: s.text ? `<p class="t20tk-chat-note">${escapeHtml(s.text).replace(/\n/g, '<br>')}</p>` : '', items: sessionTags(d, s, { money: formatTC }).map(t => ({ name: t.text })) });
    });
  }
  static #onNewTodo(_ev, b) {
    return this.#run(async () => {
      const v = await askForm('Nova pendência', textField('text', 'O que falta fazer', ''), 'Anotar');
      if (v) await diaryOp('todo', { text: v.text, ...(b.dataset.session ? { session: b.dataset.session } : {}), person: b.dataset.person ?? '' });
    });
  }
  static #onDropTodo(_ev, b) { return this.#run(() => diaryOp('dropTodo', { id: b.dataset.id })); }
  async #askPerson(p = null) {
    const v = await askForm(p ? p.name : 'Nova pessoa ou lugar', `${selectField('kind', 'Tipo', [['pessoa', 'Pessoa'], ['lugar', 'Lugar']], p?.kind ?? 'pessoa')}${textField('name', 'Nome', p?.name ?? '')}${selectField('relation', 'Relação com o grupo', Object.entries(RELATIONS), p?.relation ?? 'neutro', 'Só para pessoas.')}
      ${textField('role', 'Papel ou o que é (opcional)', p?.role ?? '')}${textField('place', 'Onde fica (opcional)', p?.place ?? '')}${area('text', 'Anotações', p?.text ?? '')}${game.user?.isGM ? checkField('hidden', 'Esconder dos jogadores', !!p?.hidden) : ''}`, 'Guardar', { width: 520 });
    if (v) await diaryOp('person', { ...(p ? { id: p.id } : {}), ...v });
  }
  static #onNewPerson() { return this.#run(() => this.#askPerson()); }
  static #onEditPerson(_ev, b) { return this.#run(() => this.#askPerson(readDiary().people.find(p => p.id === b.dataset.id))); }
  static #onDropPerson(_ev, b) { return this.#run(async () => { const p = readDiary().people.find(x => x.id === b.dataset.id); if (p && await this.#confirm('Apagar', `Apagar ${p.name} do diário?`)) await diaryOp('dropPerson', { id: p.id }); }); }
}

export async function openDiario({ tab = null } = {}) {
  const old = foundry.applications.instances.get(ID);
  if (old) { if (tab) old.ui.tab = tab; if (old.rendered) old.render(); return reopen(old); }
  return present(new DiarioApp({ tab: tab ?? 'sessoes', ...hostedWide() }));
}
