/**
 * Buscador de Magias — janela ApplicationV2 (Foundry V13).
 * Lê o índice dos compêndios, avalia cada magia contra as classes da ficha
 * e adiciona a magia escolhida à ficha com seus aprimoramentos.
 */
import { watchActor } from '../ui/live-refresh.js';
import { enrichDescription } from '../ui/enrich.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { MODULE_ID } from '../../constants.js';
import { SPELL_SCHOOLS, fold, escapeHtml, actorPowers } from '../core/t20.js';
import { evaluateSpell, necromancerRatioOk, learnedByFor, spellKeyData, wrongKeySpells, CASTER_CLASSES } from '../core/caster-rules.js';
import { getSpellCatalog } from '../core/spells/spell-catalog.js';
import { readSchools, casterContext } from '../core/caster-context.js';
import { refreshCompendiumIndex } from '../core/spell-index.js';
import { filterSpells, filterOptions, EMPTY_FILTERS } from '../core/spells/spell-filter.js';
import { spellFilterPanel, bindSpellFilterPanel, viaTags } from '../ui/spell-filter-panel.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico, bindRoleButtons } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { toolkitDialog } from '../ui/dialog.js';
import { t20Label, schoolLine, spellGroup, spellWhy, spellRow, spellCard, statusBox, typeIcon } from '../ui/escolas.js';
import { sideHead, primary } from '../ui/cenas.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const STATUS_LABEL = { blocked: 'Fora da regra', owned: 'Já conhece' };
/** Grupos da lista, na ordem em que aparecem (só com personagem). */
const GROUPS = [
  { status: 'allowed', icon: 'check', text: 'Pode aprender agora', tone: 'pos' },
  { status: 'review', icon: 'alert', text: 'Conferir antes', tone: 'warn' },
  { status: 'blocked', icon: 'lock', text: 'Ainda não', tone: 'warn' },
  { status: 'owned', icon: 'book2', text: 'Já na ficha', tone: '' }
];
/** Motivo curto de "Fora da regra" para a linha (o texto inteiro fica no title): "Exige 4º círculo" quando é o círculo. */
const shortReason = (reasons = []) => {
  const circle = reasons.map(r => /^(\d+)º círculo:/.exec(r)).find(Boolean);
  return circle ? `Exige ${circle[1]}º círculo` : STATUS_LABEL.blocked;
};

export { readSchools, casterContext };

/** Resumo de uma vaga de outra tradição (Teurgista Místico etc.) para o cartão da classe. */
function grantText(g, p) {
  const other = g.tradition ? (g.tradition === 'div' ? 'divinas' : 'arcanas') : (p.tradition === 'arc' ? 'divinas' : 'arcanas');
  const circles = g.maxCircle ? ` até o ${g.maxCircle}º círculo` : '';
  const schools = g.schools ? ` (${g.schools.map(s => SPELL_SCHOOLS[s] ?? s).join(' ou ')})` : '';
  if (g.perCircle) {
    const used = [...g.usedCircles].sort().map(c => `${c}º`).join(', ');
    return `${g.label}: uma ${other.slice(0, -1)} por círculo${used ? ` (já usada no ${used})` : ''}`;
  }
  if (g.slots === Infinity) return `${g.label}: pode aprender ${other}${circles}`;
  return `${g.label}: ${g.used} de ${g.slots} ${other}${circles}${schools}`;
}

export class BuscadorApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app'],
    tag: 'section',
    window: { title: 'Buscador de Magias', icon: 'fa-solid fa-book-open', resizable: true },
    position: { width: 1000, height: 720 },
    actions: {
      add: single(BuscadorApp.#onAdd),
      select: BuscadorApp.#onSelect,
      t20nav: onNavigate,
      theme: onTheme,
      showHidden: BuscadorApp.#onShowHidden,
      saveSchools: single(BuscadorApp.#onSaveSchools),
      saveDuplo: BuscadorApp.#onSaveDuplo,
      reload: BuscadorApp.#onReload,
      fixKeys: single(BuscadorApp.#onFixKeys),
      openSheet: BuscadorApp.#onOpenSheet
    }
  };

  constructor({ actor = null, closeWhenDone = false, ...options } = {}) {
    super({ id: `t20tk-buscador-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    /** Aberto pelo Planejador para escolher as magias novas: fecha sozinho quando a lista fica completa. */
    this.closeWhenDone = closeWhenDone;
    this.filters = { ...EMPTY_FILTERS, panel: false, onlyAllowed: !!actor, hideOwned: false, selected: null };
    this.index = null;
    this.details = new Map();
    this._hooks = [];
  }

  get title() { return this.actor ? `Buscador de Magias — ${this.actor.name}` : 'Buscador de Magias'; }

  /* ---------- dados ---------- */

  async _prepareContext(options = {}) {
    this.index ??= await getSpellCatalog();
    this.sfOptions ??= filterOptions(this.index.spells, this.index.packs);
    // Mudou só um filtro: a ficha é a mesma, então a avaliação de cada magia continua valendo.
    if (options.filtersOnly && this.ctx) return this.ctx;
    const ctx = this.actor ? casterContext(this.actor) : { classes: [], profiles: [], known: [], capacity: null };
    this.ctx = ctx;
    this._rows = null;
    return ctx;
  }

  /** Status de cada magia do índice para o personagem atual. */
  rows() {
    if (this._rows?.index === this.index) return this._rows.list;
    const ownedKeys = new Set(this.ctx.known.map(s => s.key));
    const ownedUuids = new Set(this.ctx.known.map(s => s.sourceUuid).filter(Boolean));
    const rows = this.index.spells.map(spell => {
      const owned = ownedUuids.has(spell.uuid) || ownedKeys.has(spell.key);
      const ev = this.actor ? evaluateSpell(spell, this.ctx.profiles) : { status: 'review', reasons: [] };
      if (this.actor && ev.status === 'allowed' && !necromancerRatioOk(this.ctx.capacity, spell)) {
        ev.status = 'review';
        ev.reasons = ['Necromante: com esta magia, menos da metade das suas magias seria de necromancia.'];
      }
      return { spell, owned, ...ev, status: owned ? 'owned' : ev.status };
    });
    this._rows = { index: this.index, list: rows, byUuid: new Map(rows.map(r => [r.spell.uuid, r])) };
    return rows;
  }

  /** Linha de uma magia (sem percorrer a lista). */
  row(uuid) {
    this.rows();
    return this._rows.byUuid.get(uuid);
  }

  /** Resultado dos filtros; o mesmo redesenho pede várias vezes (contagem, lista), então fica guardado até algo mudar. */
  filtered() {
    const st = this.filters;
    const rows = this.rows();
    const key = JSON.stringify({ ...st, selected: null, profileOpen: null, panel: null });
    if (this._filtered?.rows === rows && this._filtered.key === key) return this._filtered.list;
    const byUuid = this._rows.byUuid;
    const res = filterSpells(rows.map(r => r.spell), st);
    this.filterError = res.warning;
    const found = res.results.map(({ spell, via }) => ({ ...byUuid.get(spell.uuid), via }));
    const list = found.filter(({ status, owned }) => {
      if (st.hideOwned && owned) return false;
      if (st.onlyAllowed && this.actor && !['allowed', 'review', 'owned'].includes(status)) return false;
      return true;
    });
    this._filtered = { rows, key, list, hidden: found.length - list.length };
    return list;
  }

  /* ---------- render ---------- */

  /** Painel nunca vazio: sem escolha, abre na primeira magia da lista (a ordem é a dos grupos). */
  #pickFirst() {
    if (this.filters.selected) return;
    const rows = this.filtered();
    const first = (this.actor ? GROUPS.map(g => rows.find(r => r.status === g.status)).find(Boolean) : rows[0]) ?? null;
    this.filters.selected = first?.spell.uuid ?? null;
  }

  async _renderHTML() {
    this.#pickFirst();
    const who = this.actor ? (this.ctx.classes.map(c => `${escapeHtml(c.name)} ${c.level}`).join(' / ') || 'sem classe') : '';
    return toolFrame({
      tool: 'buscador', extra: 't20tk-cn', actor: this.actor, who,
      eyebrow: 'Consulta', title: 'Buscador de Magias',
      subtitle: this.actor ? `Todas as magias dos compêndios. Mostra na hora o que ${escapeHtml(this.actor.name)} pode aprender.` : 'Explore o catálogo. Abra pela ficha para conferir a classe.',
      ...this.#hero()
    }, `<div class="t20tk-gr-split t20tk-bz-split"><div class="t20tk-gr-col">${this.#renderPickBanner()}${this.#renderProfiles()}
        ${this.#renderFilters()}
        <ol class="t20tk-cn-spells" data-region="results">${this.#renderResults()}</ol>
      </div><aside class="t20tk-gr-side t20tk-bz-detail" data-region="detail">${this.#renderDetail()}</aside></div>`);
  }

  /** Etiquetas e números do herói (Figma "Buscador de Magias"). */
  #hero() {
    const rows = this.rows();
    const stats = [{ ico: 'search', label: 'Magias', value: this.index.spells.length }];
    if (!this.actor) return { stats };
    const { profiles, capacity } = this.ctx;
    stats.push({ ico: 'check', label: 'Aprendíveis', value: rows.filter(r => r.status === 'allowed').length });
    if (capacity?.allowed) stats.push({ ico: 'plus', label: 'Escolhas', value: Math.max(0, capacity.remaining), tone: 'gold' });
    const chips = [
      ...profiles.map(p => ({ ico: p.tradition === 'arc' ? 'wand' : 'sun', text: `${p.label} ${p.level}` })),
      profiles.length ? { ico: 'mana', text: `Até ${Math.max(...profiles.map(p => p.maxCircle))}º círculo` } : null,
      { ico: 'book2', text: `${capacity?.current ?? 0} conhecidas` }
    ].filter(Boolean);
    return { chips, stats };
  }

  _replaceHTML(result, content) {
    replaceKeepingPlace(content, result);
  }

  _onRender() {
    const root = this.element;
    if (this.filters.selected && !this.details.has(this.filters.selected)) this.#showDetail(this.filters.selected);
    bindRoleButtons(this);
    root.querySelector('[data-region="profile"]')?.addEventListener('toggle', ev => { this.filters.profileOpen = ev.target.open; });
    bindSpellFilterPanel(root, this.filters, kind => (kind === 'query' ? this.#updateResults() : this.render({ filtersOnly: true })));
    for (const el of root.querySelectorAll('[data-filter]')) {
      el.addEventListener('change', () => {
        const key = el.dataset.filter;
        this.filters[key] = el.type === 'checkbox' ? el.checked : el.value;
        this.#updateResults();
      });
    }
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['createItem', 'deleteItem', 'updateItem'] });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  #updateResults() {
    const list = this.element?.querySelector('[data-region="results"]');
    if (list) list.innerHTML = this.#renderResults();
    const count = this.element?.querySelector('[data-sf-count]');
    if (count) count.textContent = this.#countText();
  }

  /** Aviso do modo de escolha (vindo do Planejador): quantas faltam e que a janela fecha sozinha. */
  #renderPickBanner() {
    const cap = this.ctx?.capacity;
    if (!this.closeWhenDone || !cap?.allowed) return '';
    const n = cap.remaining;
    return `<p class="t20tk-bz-note" data-region="pick">${n > 0
      ? `Escolha <b>${n}</b> magia${n > 1 ? 's' : ''}. O Buscador fecha sozinho quando a lista estiver completa.`
      : 'Lista de magias completa.'}</p>`;
  }

  #renderProfiles() {
    if (!this.actor) return '';
    const { profiles, capacity } = this.ctx;
    if (!profiles.length) {
      return `<section class="t20tk-bz-profiles"><p class="t20tk-bz-warn">Nenhuma classe conjuradora reconhecida na ficha. Classes conhecidas: ${Object.values(CASTER_CLASSES).map(c => c.label).join(', ')}.</p>${this.#renderDuploPicker()}</section>`;
    }
    const cards = profiles.map(p => {
      const schools = p.schoolsRequired ? this.#renderSchoolPicker(p) : '';
      return `<div class="t20tk-bz-profile">
        <div class="t20tk-bz-profile-head"><strong>${escapeHtml(p.label)}</strong> <span>nível ${p.level}</span></div>
        <div class="t20tk-bz-facts">
          <span>Até o <b>${p.maxCircle}º</b> círculo</span>
          <span>Magias ${p.tradition === 'arc' ? 'arcanas' : 'divinas'}</span>
          ${p.usurper ? '' : `<span><b>${p.known}</b> magias pela regra</span>`}
          ${(p.grants ?? []).map(g => `<span>${escapeHtml(grantText(g, p))}</span>`).join('')}
          <span class="t20tk-bz-source">${escapeHtml(p.source)}</span>
        </div>
        ${p.warnings.map(w => `<p class="t20tk-bz-warn">${escapeHtml(w)}</p>`).join('')}
        ${p.notes.map(n => `<p class="t20tk-bz-note">${escapeHtml(n)}</p>`).join('')}
        ${schools}
      </div>`;
    }).join('');
    const cap = capacity;
    const capClass = cap.remaining < 0 ? 'is-over' : cap.remaining === 0 ? 'is-full' : '';
    const capText = cap.allowed
      ? `<b>${cap.current}</b> de <b>${cap.allowed}</b> magias na ficha · ${cap.remaining > 0 ? `${cap.remaining} para escolher` : cap.remaining === 0 ? 'lista completa' : `${-cap.remaining} acima da regra`}`
      : `<b>${cap.current}</b> magias na ficha`;
    const extraText = cap.extra ? ` · inclui ${cap.extra} copiada${cap.extra > 1 ? 's' : ''} com Escriba Arcano` : '';
    const open = this.filters.profileOpen ?? (profiles.some(p => p.warnings.length || (p.schoolsRequired && !p.schools)) || this.#wrongKeys().length > 0);
    const summary = profiles.map(p => `${escapeHtml(p.label)} ${p.level} · até ${p.maxCircle}º`).join(' / ');
    return `<details class="t20tk-disclosure t20tk-profile-box" data-region="profile" ${open ? 'open' : ''}>
      <summary><span class="t20tk-profile-sum"><b>${summary}</b><span class="t20tk-bz-capacity ${capClass}">${capText}</span></span></summary>
      <div class="t20tk-disclosure-body"><section class="t20tk-bz-profiles">${this.#renderKeyFix()}${cards}${this.#renderDuploPicker()}
        <div class="t20tk-bz-capacity ${capClass}">${extraText ? extraText.replace(/^ · /, '') + ' · ' : ''}<small>Poderes da classe (Conhecimento Mágico, Escriba Arcano etc.) somam no total; magias de raça e de ganhos extras de poderes não contam aqui.</small></div>
      </section></div>
    </details>`;
  }

  #wrongKeys() {
    const { known, profiles } = this.ctx;
    return wrongKeySpells(known.map(s => ({ id: s.id, name: s.name, learnedBy: s.learnedBy, key: s.item.system?.resistencia?.atributo ?? '', save: !!s.item.system?.resistencia?.txt })), profiles);
  }

  /** Aviso das magias com a CD calculada pelo atributo errado, com o botão que acerta. */
  #renderKeyFix() {
    const rows = this.actor?.isOwner ? this.#wrongKeys() : [];
    if (!rows.length) return '';
    const one = rows.length === 1, names = rows.slice(0, 4).map(r => escapeHtml(r.name)).join(', ') + (rows.length > 4 ? ` e mais ${rows.length - 4}` : '');
    return `<div class="t20tk-bz-keyfix"><p class="t20tk-bz-warn">${one ? 'Uma magia usa' : `${rows.length} magias usam`} na CD um atributo que não é o da classe: ${names}.</p>
      <button type="button" class="t20tk-ui-button" data-action="fixKeys">Usar o atributo-chave da classe</button></div>`;
  }

  /** Duplo Feérico (Atlas de Arton p. 472): de que classe é a habilidade de 1º nível (só Magias vira perfil). */
  #renderDuploPicker() {
    if (!actorPowers(this.actor).some(p => fold(p.name) === 'duplo feerico')) return '';
    const cur = fold(this.actor.getFlag(MODULE_ID, 'duploFeericoClass') ?? '');
    const own = new Set(this.ctx.classes.map(c => c.key));
    const opts = Object.entries(CASTER_CLASSES).filter(([k, d]) => !own.has(k) && !d.usurper)
      .map(([k, d]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>Magias (${escapeHtml(d.label)})</option>`).join('');
    return `<fieldset class="t20tk-bz-schools"><legend>Duplo Feérico: habilidade de 1º nível de outra classe</legend>
      <div><select name="duplo-feerico"><option value="">Outra habilidade (sem magias)</option>${opts}</select></div>
      <button type="button" class="t20tk-ui-button" data-action="saveDuplo">Salvar</button></fieldset>`;
  }

  #renderSchoolPicker(p) {
    const chosen = new Set(p.schools ?? []);
    const boxes = Object.entries(SPELL_SCHOOLS).map(([k, v]) =>
      `<label><input type="checkbox" name="school-${p.id}" value="${k}" ${chosen.has(k) ? 'checked' : ''}> ${v}</label>`).join('');
    return `<fieldset class="t20tk-bz-schools"><legend>Escolas do ${escapeHtml(p.label)} (escolha ${p.schoolsRequired})</legend>
      <div>${boxes}</div>
      <button type="button" class="t20tk-ui-button" data-action="saveSchools" data-profile="${p.id}">Salvar escolas</button></fieldset>`;
  }

  #renderFilters() {
    const st = this.filters;
    const maxCircle = Math.max(0, ...(this.ctx?.profiles ?? []).map(p => p.maxCircle ?? 0));
    const extra = `${this.actor ? `<label class="t20tk-bz-check"><input type="checkbox" data-filter="onlyAllowed" ${st.onlyAllowed ? 'checked' : ''}> Só o que posso aprender</label>` : ''}
      <label class="t20tk-bz-check"><input type="checkbox" data-filter="hideOwned" ${st.hideOwned ? 'checked' : ''}> Ocultar as que já tenho</label>
      <button type="button" class="t20tk-ui-button" data-action="reload" title="Baixa os compêndios de novo do servidor (use se o mestre mudou algum compêndio)">Recarregar compêndios</button>`;
    return spellFilterPanel(st, this.sfOptions, { count: this.#countText(), maxCircle: this.actor && st.onlyAllowed ? maxCircle : 0, extra, packs: this.index.packs, quick: true })
      + (this.filterError ? `<p class="t20tk-bz-warn t20tk-sf-error">${escapeHtml(this.filterError)}</p>` : '');
  }

  #countText() {
    const n = this.filtered().length;
    return `${n} magia${n === 1 ? '' : 's'}`;
  }

  #renderResults() {
    const rows = this.filtered();
    if (!this.index.spells.length) return `<li class="t20tk-bz-empty">Nenhuma magia encontrada nos compêndios. Confira se o sistema Tormenta20 está ativo.</li>`;
    // Magias que a busca achou, mas as caixas "Só o que posso aprender" e "Ocultar as que já tenho" esconderam.
    const n = this._filtered.hidden;
    const hidden = n && (!rows.length || this.filters.query.trim())
      ? `<li class="t20tk-bz-empty">${n === 1 ? 'Mais 1 magia foi achada, mas está oculta' : `Mais ${n} magias foram achadas, mas estão ocultas`} por ${[this.actor && this.filters.onlyAllowed ? '"Só o que posso aprender"' : '', this.filters.hideOwned ? '"Ocultar as que já tenho"' : ''].filter(Boolean).join(' e ')}. <button type="button" class="t20tk-bz-link" data-action="showHidden">Mostrar</button></li>` : '';
    if (!rows.length) return hidden || `<li class="t20tk-bz-empty">Nenhuma magia com esses filtros.</li>`;
    const line = r => this.#renderRow(r);
    if (!this.actor) return rows.map(line).join('') + hidden;
    // Com personagem, a lista vem em grupos: o que dá para aprender primeiro, com a ordem escolhida dentro de cada um.
    const cap = this.ctx.capacity;
    return GROUPS.map(g => {
      const list = rows.filter(r => r.status === g.status);
      if (!list.length) return '';
      const left = g.status === 'allowed' && cap?.allowed ? (cap.remaining > 0 ? `, ${cap.remaining} para escolher` : ', lista completa') : '';
      return spellGroup({ ...g, note: `${list.length} magia${list.length === 1 ? '' : 's'}${left}` }) + list.map(line).join('');
    }).join('') + hidden;
  }

  #canAdd(row) {
    return !!(this.actor?.isOwner && row && row.status !== 'owned' && (row.status !== 'blocked' || game.user.isGM));
  }

  #renderRow(row) {
    const { spell, status, reasons, via } = row;
    const off = this.actor && (status === 'blocked' || status === 'owned');
    const why = off ? spellWhy({ icon: status === 'owned' ? 'check' : 'lock', text: status === 'owned' ? STATUS_LABEL.owned : shortReason(reasons), tone: status === 'owned' ? 'done' : 'warn', title: reasons.join(' ') }) : '';
    const canAdd = this.#canAdd(row);
    return spellRow({
      school: spell.school, img: spell.img, name: spell.name, status, selected: this.filters.selected === spell.uuid,
      sub: [SPELL_SCHOOLS[spell.school] ?? spell.school, t20Label('distanceUnits', spell.range).toLowerCase()].filter(Boolean).join(', '),
      title: spell.book || spell.packLabel,
      cells: [{ text: '', html: typeIcon(spell.type) }, { text: spell.circle ? `${spell.circle}º círculo` : '' }, { text: spell.cost ? `${spell.cost} PM` : '', tone: 'gold' }],
      actHtml: `${why}${canAdd ? `<button type="button" class="t20tk-ui-button" data-action="add" data-uuid="${spell.uuid}" title="${escapeHtml(reasons.join(' '))}">${ico('plus')}${status === 'allowed' ? 'Aprender' : 'Aprender…'}</button>` : ''}`,
      picked: canAdd ? 'Escolhida' : '', extraHtml: viaTags(via),
      data: { 'data-action': 'select', 'data-uuid': spell.uuid }
    });
  }

  /** Situação da magia para esta ficha, no painel. */
  #statusBox(row) {
    if (!this.actor || !row) return '';
    const who = this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0];
    const cap = this.ctx.capacity;
    const left = !cap?.allowed ? '' : cap.remaining > 0 ? `${cap.remaining === 1 ? 'Resta 1 escolha' : `Restam ${cap.remaining} escolhas`}.` : `A ficha já tem ${cap.current} de ${cap.allowed} magias.`;
    if (row.status === 'owned') return statusBox({ icon: 'check', title: `${who} já conhece`, lines: ['A magia está na ficha.'] });
    if (row.status === 'allowed') return statusBox({ icon: 'checkc', title: `${who} pode aprender`, lines: [left].filter(Boolean), tone: 'pos' });
    return statusBox({ icon: row.status === 'blocked' ? 'lock' : 'alert', title: row.status === 'blocked' ? `${who} ainda não pode aprender` : 'Confira antes de aprender', lines: row.reasons, tone: 'warn' });
  }

  #renderDetail() {
    const uuid = this.filters.selected;
    const blank = text => `${sideHead('wand', 'Magia')}<p class="t20tk-bz-note">${text}</p>`;
    if (!uuid) return blank('Escolha uma magia na lista para ver a descrição e os aprimoramentos.');
    const d = this.details.get(uuid);
    if (!d) return blank('Carregando…');
    if (d.error) return `<p class="t20tk-bz-warn">${escapeHtml(d.error)}</p>`;
    const row = this.row(uuid);
    const s = d.system;
    const duration = s.duracao?.special || [s.duracao?.value, t20Label('timePeriods', s.duracao?.units)].filter(Boolean).join(' ');
    const card = spellCard({
      school: s.escola, circle: Number(s.circulo) || 0, img: d.img, name: d.name, line: schoolLine(s.escola, s.tipo),
      facts: [
        { ico: 'mana', label: 'Custo', value: s.ativacao?.custo ? `${s.ativacao.custo} PM` : '—', tone: 'gold' },
        { ico: 'clock', label: 'Execução', value: t20Label('abilityActivationTypes', s.ativacao?.execucao) },
        { ico: 'target', label: 'Alcance', value: t20Label('distanceUnits', s.alcance) },
        { ico: 'shield', label: 'Resistência', value: s.resistencia?.txt || 'Não tem' },
        { ico: 'user', label: 'Alvo', value: s.alvo }, { ico: 'map', label: 'Área', value: s.area }, { ico: 'zap', label: 'Efeito', value: s.efeito },
        { ico: 'clock', label: 'Duração', value: duration }, { ico: 'book2', label: 'Fonte', value: s.source || d.pack }
      ],
      descriptionHtml: d.html, enhancements: d.enhancements
    });
    return `${card}${this.#statusBox(row)}
      ${this.#canAdd(row) ? `<div class="t20tk-cn-foot">${primary({ icon: 'plus', text: `Aprender ${d.name}`, data: { 'data-action': 'add', 'data-uuid': uuid } })}</div>` : ''}`;
  }

  async #loadDetail(uuid) {
    if (this.details.has(uuid)) return;
    try {
      const doc = await fromUuid(uuid);
      if (!doc) throw new Error('Magia não encontrada no compêndio.');
      const html = await enrichDescription(doc.system?.description?.value ?? '', doc);
      const enhancements = [...(doc.effects ?? [])]
        .filter(e => e.flags?.tormenta20?.onuse)
        .map(e => ({ cost: e.flags.tormenta20.custo, text: e.name }));
      this.details.set(uuid, { name: doc.name, img: doc.img, system: doc.system, html, enhancements, pack: doc.pack ?? '' });
    } catch (error) {
      this.details.set(uuid, { error: `Não foi possível abrir a magia: ${error.message}` });
    }
  }

  /** Abre o Buscador já na magia (usado pelo Usurpador e outras janelas). */
  async focusSpell(uuid, name = '') {
    Object.assign(this.filters, { ...EMPTY_FILTERS, panel: false, onlyAllowed: false, hideOwned: false, query: name, selected: uuid });
    await this.#loadDetail(uuid);
    await this.render({ force: true });
    this.bringToFront?.();
    this.element?.querySelector('.t20tk-cn-spell.is-selected')?.scrollIntoView?.({ block: 'nearest' });
  }

  /* ---------- ações ---------- */

  /** Desliga as duas caixas que escondem magias; a busca e os outros filtros ficam. */
  static #onShowHidden() {
    Object.assign(this.filters, { onlyAllowed: false, hideOwned: false });
    this.render({ filtersOnly: true });
  }

  static async #onSelect(event, target) {
    const uuid = target.dataset.uuid;
    this.filters.selected = uuid;
    this.element.querySelectorAll('.t20tk-cn-spell').forEach(r => {
      const on = r.dataset.uuid === uuid;
      r.classList.toggle('is-selected', on);
      r.setAttribute('aria-pressed', String(on));
    });
    await this.#showDetail(uuid);
  }

  /** Painel da magia: o que já se sabe na hora, e o resto quando o compêndio responder. */
  async #showDetail(uuid) {
    const put = () => { const el = this.element?.querySelector('[data-region="detail"]'); if (el && this.filters.selected === uuid) el.innerHTML = this.#renderDetail(); };
    put();
    await this.#loadDetail(uuid);
    put();
  }

  static async #onAdd(event, target) {
    const uuid = target.dataset.uuid;
    const actor = this.actor;
    if (!actor?.isOwner) return ui.notifications.warn('Você não tem permissão para alterar esta ficha.');
    const row = this.row(uuid);
    if (!row || row.status === 'owned') return;
    const isGM = game.user.isGM;
    const warnings = [];
    if (row.status === 'blocked') {
      if (!isGM) return ui.notifications.warn(`${row.spell.name}: ${row.reasons.join(' ')} Peça ao mestre se houver exceção.`);
      warnings.push(...row.reasons);
    }
    if (row.status === 'review') warnings.push(...row.reasons);
    if (this.ctx.capacity.allowed && this.ctx.capacity.remaining <= 0) warnings.push(`A ficha já tem ${this.ctx.capacity.current} magias e a regra permite ${this.ctx.capacity.allowed}.`);
    if (warnings.length) {
      const ok = await toolkitDialog().confirm({
        window: { title: `Adicionar ${row.spell.name}?` },
        content: `<p>Confira antes de adicionar:</p><ul>${warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul><p>Adicionar mesmo assim?</p>`,
        rejectClose: false
      });
      if (!ok) return;
    }
    target.disabled = true;
    try {
      const doc = await fromUuid(uuid);
      if (!doc) throw new Error('Magia não encontrada no compêndio.');
      const data = game.items.fromCompendium(doc);
      // Guarda a classe com que a magia foi aprendida (JdA p. 171): o Grimório só conta as do Arcanista.
      const by = row.by ?? [];
      const at = Math.max(by.findIndex(r => r.status === 'allowed'), by.length === 1 ? 0 : -1);
      const learnedBy = at >= 0 ? learnedByFor(this.ctx.profiles[at]) : null;
      if (learnedBy) foundry.utils.setProperty(data, `flags.${MODULE_ID}.learnedBy`, learnedBy);
      // A CD da magia usa o atributo-chave da classe (Feiticeiro: Carisma), não o que veio do compêndio.
      foundry.utils.mergeObject(data, spellKeyData(this.ctx.profiles[Math.max(at, 0)]?.key ?? actor.system?.attributes?.conjuracao));
      const [created] = await actor.createEmbeddedDocuments('Item', [data]);
      ui.notifications.info(`${created?.name ?? row.spell.name} adicionada a ${actor.name}.`);
      // Veio do Planejador: com a lista completa, as escolhas terminaram e a criação segue.
      const cap = this.closeWhenDone ? casterContext(actor).capacity : null;
      if (cap?.allowed && cap.remaining <= 0) {
        this.closeWhenDone = false;
        ui.notifications.info(`Magias escolhidas: ${cap.current} de ${cap.allowed}.`);
        await this.close();
      }
    } catch (error) {
      console.error('[T20 Toolkit] Falha ao adicionar magia:', error);
      ui.notifications.error(`Não foi possível adicionar a magia: ${error.message}`);
      target.disabled = false;
    }
  }

  static async #onSaveSchools(event, target) {
    const id = target.dataset.profile;
    const boxes = [...this.element.querySelectorAll(`input[name="school-${id}"]:checked`)].map(b => b.value);
    const def = CASTER_CLASSES[id];
    if (def?.schools && boxes.length !== def.schools) return ui.notifications.warn(`Escolha exatamente ${def.schools} escolas.`);
    const all = { ...readSchools(this.actor), [id]: boxes };
    await this.actor.setFlag(MODULE_ID, 'casting.schools', all);
    ui.notifications.info('Escolas salvas.');
    this.render();
  }

  static async #onSaveDuplo() {
    const value = this.element.querySelector('select[name="duplo-feerico"]')?.value ?? '';
    await this.actor.setFlag(MODULE_ID, 'duploFeericoClass', value);
    this.render();
  }

  static async #onReload(event, target) {
    if (target) target.disabled = true;
    try {
      [this.index] = await Promise.all([getSpellCatalog({ refresh: true }), refreshCompendiumIndex()]);
      this.sfOptions = filterOptions(this.index.spells, this.index.packs);
      ui.notifications.info('Compêndios recarregados. Outras janelas do Toolkit já abertas veem a mudança quando forem reabertas.');
    } catch (error) {
      console.error('[T20 Toolkit] Recarregar compêndios:', error);
      ui.notifications.error(`Não foi possível recarregar os compêndios: ${error.message}`);
    }
    this.render();
  }

  /** Acerta o atributo-chave das magias aprendidas antes de o Toolkit gravá-lo (a CD saía do atributo errado). */
  static async #onFixKeys(event, target) {
    if (!this.actor?.isOwner) return ui.notifications.warn('Você não tem permissão para alterar esta ficha.');
    target.disabled = true;
    const rows = this.#wrongKeys();
    if (rows.length) await this.actor.updateEmbeddedDocuments('Item', rows.map(r => ({ _id: r.id, 'system.resistencia.atributo': r.to })));
    ui.notifications.info(`Atributo-chave acertado em ${rows.length} magia${rows.length === 1 ? '' : 's'}.`);
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

/** Abre (ou traz para frente) o Buscador do personagem. */
export async function openBuscador({ actor = null, focus = null, focusName = '', closeWhenDone = false } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-buscador-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) {
    if (closeWhenDone) existing.closeWhenDone = true;
    if (focus) { await existing.focusSpell(focus, focusName); return existing; }
    return reopen(existing);
  }
  const app = new BuscadorApp({ actor, closeWhenDone, ...hostedWide() });
  if (focus) {
    await present(app);
    await app.focusSpell(focus, focusName);
    return app;
  }
  await present(app);
  return app;
}
