/**
 * Encontros — janela do mestre.
 * Esquerda: ameaças dos compêndios (Dramatis Arton, sistema e outros módulos) e fichas de NPC do mundo, com filtros.
 * Direita: o encontro (ND pela regra de AdA p. 9, dificuldade para o grupo, XP), Chefe Final e Bando por criatura,
 * montador por estrutura, colocar na cena, tesouro pela Tabela 8-1 (entregue pelo Grupo) e XP.
 * Aba Salvos: encontros preparados guardados no mundo.
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { cardHTML, metric } from '../ui/components.js';
import { KINDS } from '../grupo/tesouro-rules.js';
import { getGroup, groupMembers, groupLevel } from '../grupo/grupo-actions.js';
import {
  ndValue, ndLabel, tier, TIER_LABELS, difficulty, rewardNdOf, ND_ROWS, STRUCTURES, STRUCTURE_GROUPS, ENVIRONMENTS, subtypeOptions, suggest, entryOf,
  ARENAS, RECURSOS, recursosFor, describe, BANDO_COMPS, bandoNdOptions, bandoDefaultNd, OUTCOMES, treasureKind, partySizeNote, isBandoSheet, suggestPool
} from './encontros-rules.js';
import {
  getStore, saveEncounter, deleteEncounter, threatIndex, threatDoc, invalidateThreats, filterThreats, summarize, toThreat,
  placeEncounter, rollEncounterTreasure, rollResources, rollRandomEncounter, openTreasureInGrupo, awardXp, postEncounter
} from './encontros-actions.js';
import { ARCHETYPES, EMANACOES, FONTES, PARTES, PARTS_MAX, archetypeDC, cleanParts, fill } from './arquetipos-rules.js';
import { askRace, canChangeRace } from './raca-actions.js';
import { toolkitDialog } from '../ui/dialog.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['montar', 'Montar'], ['salvos', 'Salvos']];
const ROLE_LABELS = { solo: 'Solo', lackey: 'Lacaio', special: 'Especial' };
const TIPO_LABELS = { hum: 'Humanoide', mon: 'Monstro', ani: 'Animal', esp: 'Espírito', mor: 'Morto-vivo', con: 'Construto' };
const LIST_LIMIT = 150;
/** Filtros da lista de ameaças, vazios. */
const NO_FILTERS = Object.freeze({ text: '', ndMin: '', ndMax: '', role: '', tipo: '', source: '', env: '', subtipo: '' });
const opt = (value, label, current) => `<option value="${escapeHtml(value)}" ${String(current) === String(value) ? 'selected' : ''}>${escapeHtml(label)}</option>`;

/* ---------- escolhas do Chefe Final por arquétipo ---------- */

const arenaHTML = (e, arena, max) => `<label class="t20tk-pl-field">Arena (Rei da Arena) <select name="arena">${opt('', 'Sem arena', e.chefe.arena)}${ARENAS.map(a => opt(a.id, a.name, e.chefe.arena)).join('')}</select></label>
${arena ? `<p class="t20tk-bz-note">${escapeHtml(describe(arena, e.nd))}</p>` : ''}
<p class="t20tk-bz-note">Recursos: ${(e.chefe.recursos ?? []).length}/${max} (dois por patamar).</p>
<div class="t20tk-wz-chips">${RECURSOS.map(r => {
  const on = e.chefe.recursos.includes(r.id);
  return `<label class="t20tk-en-check" title="${escapeHtml(describe(r, e.nd))}"><input type="checkbox" name="recurso" value="${r.id}" ${on ? 'checked' : ''} ${!on && e.chefe.recursos.length >= max ? 'disabled' : ''}> ${escapeHtml(r.name)}</label>`;
}).join('')}</div>`;
const fonteHTML = e => {
  const f = FONTES.find(x => x.id === e.chefe.fonte), m = EMANACOES.find(x => x.id === e.chefe.emanacao);
  return `<label class="t20tk-pl-field">Fonte de poder <select name="fonte">${opt('', 'Escolha', e.chefe.fonte ?? '')}${FONTES.map(x => opt(x.id, x.name, e.chefe.fonte)).join('')}</select></label>
<label class="t20tk-pl-field">Emanação <select name="emanacao">${opt('', 'Escolha', e.chefe.emanacao ?? '')}${EMANACOES.map(x => opt(x.id, x.name, e.chefe.emanacao)).join('')}</select></label>
<p class="t20tk-bz-note">${f ? `${escapeHtml(fill(f.text, e.nd))} ` : ''}${m ? `Benefício: ${escapeHtml(fill(m.benefit, e.nd))} ` : ''}CD ${archetypeDC(e.nd)}. Os estágios saem pelo menu do chefe no diretório de atores, em Fonte e emanação.</p>`;
};
const modularHTML = e => {
  const parts = e.chefe.partes ?? [];
  return `<p class="t20tk-bz-note">Três a cinco partes, cada uma com ficha própria, 40% dos PV do chefe e um turno na iniciativa dele −5, −10...${parts.length < 3 ? ` <b>${parts.length === 2 ? 'Falta 1' : `Faltam ${3 - parts.length}`}.</b>` : ''}</p>
${Array.from({ length: Math.min(PARTS_MAX, Math.max(3, parts.length + 1)) }, (_, i) => `<label class="t20tk-pl-field">Parte ${i + 1} <select name="parte">${opt('', 'Nenhuma', parts[i] ?? '')}${PARTES.map(p => opt(p.id, p.name, parts[i])).join('')}</select></label>`).join('')}`;
};

export class EncontrosApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-encontros',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-encontros-app'],
    tag: 'section',
    window: { title: 'Encontros', icon: 'fa-solid fa-dragon', resizable: true },
    position: { width: 1100, height: 820 },
    actions: {
      view: EncontrosApp.#onView,
      addThreat: EncontrosApp.#onAddThreat,
      removeEntry: EncontrosApp.#onRemoveEntry,
      toggleChefe: EncontrosApp.#onToggleChefe,
      toggleBando: EncontrosApp.#onToggleBando,
      toggleRaca: EncontrosApp.#onToggleRaca,
      suggest: EncontrosApp.#onSuggest,
      place: single(EncontrosApp.#onPlace),
      treasure: single(EncontrosApp.#onTreasure),
      resources: single(EncontrosApp.#onResources),
      randomEncounter: single(EncontrosApp.#onRandom),
      xp: single(EncontrosApp.#onXp),
      save: single(EncontrosApp.#onSave),
      clear: EncontrosApp.#onClear,
      chat: single(EncontrosApp.#onChat),
      load: EncontrosApp.#onLoad,
      remove: single(EncontrosApp.#onRemoveSaved),
      reindex: EncontrosApp.#onReindex,
      clearFilters: EncontrosApp.#onClearFilters,
      openThreat: EncontrosApp.#onOpenThreat,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: EncontrosApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    const party = partyDefaults();
    this.enc = { id: null, name: 'Encontro', entries: [], level: party.level, characters: party.characters };
    this.ui = {
      view: view ?? 'montar', ...NO_FILTERS,
      target: String(party.level), structure: 'solo', hidden: true, combat: true, treasureMode: 'criatura', outcome: 'vitoria', misses: 0
    };
    this.threats = null;
    this.loading = null;
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const frame = (body, subtitle) => toolFrame({ tool: 'encontros', extra: 't20tk-eng t20tk-encontros', actor: false, eyebrow: 'Mestre', title: 'Encontros', subtitle }, body);
    if (!game.user?.isGM) return frame('<p class="t20tk-bz-empty">Só o mestre monta encontros.</p>', '');
    if (!this.threats) {
      this.loading ??= threatIndex().then(list => { this.threats = list; this.loading = null; this.render(); });
      return frame('<p class="t20tk-bz-empty"><i class="fa-solid fa-spinner fa-spin" inert></i> Lendo as ameaças dos compêndios…</p>', '');
    }
    const ICO = { montar: 'swords', salvos: 'save' };
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${VIEWS.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}">${ico(ICO[id])}${label}${id === 'salvos' ? ` <span class="t20tk-count">${getStore().saved.length}</span>` : ''}</button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span></div>`;
    const subtitle = 'Ameaças dos compêndios (sistema, Dramatis Arton e outros módulos), ND do encontro, Chefe Final e Bando.';
    if (this.ui.view === 'salvos') return frame(`${tabs}${this.#renderSaved()}`, subtitle);
    // Figma "Encontros": estrutura, o que está no encontro e a busca de ameaças à esquerda; Resumo e ações no painel.
    const e = this.#renderEncounter();
    const main = `${tabs}<section class="t20tk-en-encounter">${e.builder}
        <h4 class="t20tk-gr-sidehead t20tk-loja-sect">${ico('swords')}No encontro<span class="t20tk-grim-n">${this.enc.entries.length} grupo${this.enc.entries.length === 1 ? '' : 's'}</span></h4>${e.entries}</section>
      ${this.#renderThreats()}`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('skull')}Resumo</h4>${e.head}<div class="t20tk-en-side-actions">${e.actions}</div>`;
    return toolFrame({
      tool: 'encontros', extra: 't20tk-eng t20tk-encontros', actor: false, eyebrow: 'Mestre', title: this.enc.name || 'Encontros', subtitle,
      chips: [{ ico: 'users', text: `Grupo: ${this.enc.characters} × nível ${this.enc.level}` }],
      stats: [{ ico: 'skull', label: 'ND', value: e.sum.nd ? ndLabel(e.sum.nd) : '—' }, { ico: 'star', label: 'XP', value: e.sum.xp.total ? e.sum.xp.total.toLocaleString('pt-BR') : '—', tone: 'gold' }, { ico: 'alert', label: 'Dificuldade', value: (s => s.charAt(0).toUpperCase() + s.slice(1))(String(e.diff.label).split(' (')[0]), tone: e.diff.tone }]
    }, `<div class="t20tk-gr-split t20tk-en-cols"><div class="t20tk-gr-col">${main}</div><aside class="t20tk-gr-side t20tk-en-side">${side}</aside></div>`);
  }

  #renderThreats() {
    const list = this.threats;
    const sources = [...new Set(list.map(t => t.source))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const tipos = [...new Set(list.map(t => t.tipo).filter(Boolean))];
    const nds = ND_ROWS.filter(r => r !== 'S+');
    const hits = filterThreats(list, this.ui);
    const shown = hits.slice(0, LIST_LIMIT);
    const filters = `<div class="t20tk-en-filters" data-en-filters>
      <label class="t20tk-pl-field t20tk-en-text">Buscar <input type="search" name="text" value="${escapeHtml(this.ui.text)}" placeholder="Nome, subtipo ou livro"></label>
      <label class="t20tk-pl-field">ND de <select name="ndMin">${opt('', '—', this.ui.ndMin)}${nds.map(n => opt(n, n, this.ui.ndMin)).join('')}</select></label>
      <label class="t20tk-pl-field">até <select name="ndMax">${opt('', '—', this.ui.ndMax)}${nds.map(n => opt(n, n, this.ui.ndMax)).join('')}</select></label>
      <label class="t20tk-pl-field">Papel <select name="role">${opt('', 'Todos', this.ui.role)}${Object.entries(ROLE_LABELS).map(([k, v]) => opt(k, v, this.ui.role)).join('')}${opt('sem', 'Sem papel', this.ui.role)}</select></label>
      <label class="t20tk-pl-field">Tipo <select name="tipo">${opt('', 'Todos', this.ui.tipo)}${tipos.map(k => opt(k, TIPO_LABELS[k] ?? k, this.ui.tipo)).join('')}</select></label>
      <label class="t20tk-pl-field">Fonte <select name="source">${opt('', 'Todas', this.ui.source)}${sources.map(s => opt(s, s, this.ui.source)).join('')}</select></label>
      <label class="t20tk-pl-field">Subtipo <select name="subtipo">${opt('', 'Todos', this.ui.subtipo)}${subtypeOptions(this.ui.tipo ? list.filter(t => t.tipo === this.ui.tipo) : list).map(o => opt(o.id, `${o.label} (${o.count})`, this.ui.subtipo)).join('')}</select></label>
      <label class="t20tk-pl-field">Ambiente <select name="env">${opt('', 'Qualquer', this.ui.env)}${ENVIRONMENTS.map(e => opt(e.id, `${e.label} (${e.move === 'swim' ? 'natação' : 'voo'})`, this.ui.env)).join('')}</select></label>
      ${Object.keys(NO_FILTERS).some(k => this.ui[k]) ? '<button type="button" class="t20tk-bz-link" data-action="clearFilters">Limpar filtros</button>' : ''}
    </div>`;
    const rows = shown.map(t => cardHTML({
      img: t.img, name: t.name, action: 'openThreat', uuid: t.uuid,
      meta: `${ndValue(t.nd) === null ? 'Sem ND' : `ND ${t.nd}`} · ${ROLE_LABELS[t.role] ?? 'sem papel'}${t.tipo ? ` · ${TIPO_LABELS[t.tipo] ?? t.tipo}` : ''}${t.subtypeLabels?.length ? ` (${t.subtypeLabels.join(', ')})` : ''}${t.swim ? ' · natação' : ''}${t.fly ? ' · voo' : ''}${t.antiga ? ' · regra antiga' : ''}`, source: t.fonte ? `${t.source} · ${t.fonte}` : t.source,
      side: `<button type="button" class="t20tk-ui-button" data-action="addThreat" data-uuid="${escapeHtml(t.uuid)}" aria-label="Adicionar ${escapeHtml(t.name)}"><i class="fa-solid fa-plus" inert></i></button>`
    })).join('');
    return `<section class="t20tk-fab-section t20tk-en-threats">
      <h3>Ameaças <span class="t20tk-count">${hits.length}</span> <button type="button" class="t20tk-bz-link" data-action="reindex" title="Ler os compêndios de novo">recarregar</button></h3>
      ${filters}
      ${list.length ? '' : '<p class="t20tk-bz-note">Nenhuma ficha de NPC com ND nos compêndios. Ative o Dramatis Arton ou use o compêndio de ameaças do sistema.</p>'}
      <ol class="t20tk-bz-list t20tk-en-list">${rows || (list.length ? '<li class="t20tk-bz-empty">Nenhuma ameaça com esses filtros.</li>' : '')}</ol>
      ${hits.length > LIST_LIMIT ? `<p class="t20tk-bz-note">Mostrando ${LIST_LIMIT} de ${hits.length}. Refine a busca.</p>` : ''}
      <div class="t20tk-loja-drop" data-en-drop><i class="fa-solid fa-arrow-down" inert></i> Arraste fichas de NPC para cá</div>
    </section>`;
  }

  #entryRow(e, i) {
    const nd = e.bando ? e.bando.nd : e.nd;
    const kind = e.kind ?? treasureKind(e.tesouro).kind;
    const extra = treasureKind(e.tesouro).extra;
    const chefe = e.chefe ? (() => {
      const max = recursosFor(e.nd);
      const arena = ARENAS.find(a => a.id === e.chefe.arena);
      const kind = e.chefe.arquetipo ?? 'arena';
      return `<div class="t20tk-en-sub" data-en-chefe>
        <p class="t20tk-bz-note">Chefe Final (AdA p. 368): ${kind === 'modular' ? 'PV sem dobrar' : 'PV ×2'}, PM +2 por ND, Maior que a Morte${tier(e.nd) ? `, RD ${[0, 5, 10, 20, 20][tier(e.nd)]}` : ''}; ND ${ndLabel(rewardNdOf(e))} para XP e tesouro.${e.role === 'lackey' ? ' <b>Lacaios não são bons chefes finais.</b>' : ''}</p>
        <label class="t20tk-pl-field">Arquétipo <select name="arquetipo">${ARCHETYPES.map(a => opt(a.id, `${a.name} (${a.book})`, kind)).join('')}</select></label>
        ${kind === 'arena' ? arenaHTML(e, arena, max) : kind === 'fonte' ? fonteHTML(e) : modularHTML(e)}
      </div>`;
    })() : '';
    const bando = e.bando ? `<div class="t20tk-en-sub" data-en-bando>
      <label class="t20tk-pl-field">Composição <select name="comp">${BANDO_COMPS.map(c => opt(c.id, `${c.label} (ND +${c.ndMin} a +${c.ndMax})`, e.bando.comp)).join('')}</select></label>
      <label class="t20tk-pl-field">ND do bando <select name="bandoNd">${bandoNdOptions(e.nd).map(n => opt(n, n, e.bando.nd)).join('')}</select></label>
      <p class="t20tk-bz-note">Bando (AdA p. 388): estatísticas pela Tabela 2-3 no ND novo, tamanho maior, habilidade Bando${tier(e.bando.nd) > tier(e.nd) ? `, dano ×${[1, 2, 4, 6, 6][Math.min(4, tier(e.bando.nd) - tier(e.nd))]} (subiu para ${TIER_LABELS[tier(e.bando.nd)]})` : ''}.</p>
    </div>` : '';
    return `<li class="t20tk-en-entry" data-en-idx="${i}">
      <div class="t20tk-en-entry-head">
        <img src="${escapeHtml(e.img || 'icons/svg/mystery-man.svg')}" alt="">
        <span class="t20tk-en-entry-name"><b>${e.bando ? 'Bando de ' : ''}${escapeHtml(e.name)}${e.raca ? ` (${escapeHtml(e.raca.name)})` : ''}${e.chefe ? ' (Chefe Final)' : ''}</b><small>ND ${escapeHtml(nd)} · ${ROLE_LABELS[e.role] ?? 'sem papel'}${e.antiga ? ' · regra antiga' : ''}${e.fonte ? ` · ${escapeHtml(e.fonte)}` : ''}${extra ? ` · especial: ${escapeHtml(extra)}` : ''}</small></span>
        <label class="t20tk-pl-field">Qtd. <input type="number" name="qty" min="1" max="40" step="1" value="${e.qty}"></label>
        <label class="t20tk-pl-field">Tesouro <select name="kind">${KINDS.map(k => opt(k.id, k.label, kind)).join('')}</select></label>
        <button type="button" class="t20tk-chip ${e.chefe ? 'is-on' : ''}" data-action="toggleChefe" data-idx="${i}">Chefe Final</button>
        <button type="button" class="t20tk-chip ${e.bando ? 'is-on' : ''}" data-action="toggleBando" data-idx="${i}" ${e.pronto ? 'disabled title="Esta ficha já é um bando"' : bandoNdOptions(e.nd).length ? '' : 'disabled'}>Bando</button>
        ${canChangeRace(e.tipo) ? `<button type="button" class="t20tk-chip ${e.raca ? 'is-on' : ''}" data-action="toggleRaca" data-idx="${i}" title="NPCs de outras raças (Guia de NPCs, p. 67–68)">Outra raça</button>` : ''}
        <button type="button" class="t20tk-bz-link" data-action="removeEntry" data-idx="${i}" aria-label="Tirar do encontro"><i class="fa-solid fa-xmark" inert></i></button>
      </div>${chefe}${bando}
    </li>`;
  }

  #renderEncounter() {
    const enc = this.enc;
    const sum = summarize(enc.entries, { level: enc.level, characters: enc.characters, outcome: this.ui.outcome, mode: this.ui.treasureMode });
    const diff = difficulty(sum.nd, enc.level);
    const conta = sum.groups.length > 1 ? `Conta (AdA p. 9): base ${ndLabel(sum.base)}${sum.groups.slice(1).map(g => ` + grupo ND ${ndLabel(g.nd)}`).join('')} → ${ndLabel(sum.nd)}.` : '';
    const head = `<div class="t20tk-en-party" data-en-party>
      <label class="t20tk-pl-field t20tk-en-text">Nome <input type="text" name="name" value="${escapeHtml(enc.name)}"></label>
      <label class="t20tk-pl-field">Nível do grupo <input type="number" name="level" min="1" max="20" step="1" value="${enc.level}"></label>
      <label class="t20tk-pl-field">Personagens <input type="number" name="characters" min="1" max="12" step="1" value="${enc.characters}"></label>
    </div>
    <div class="t20tk-metrics t20tk-en-metrics">
      <div class="t20tk-metric t20tk-en-diff is-${diff.tone}"><span>Dificuldade</span><strong>${escapeHtml(diff.label.replace(/\s*\(.*$/, ''))}</strong>${/\((.+)\)/.test(diff.label) ? `<small>${escapeHtml(diff.label.match(/\((.+)\)/)[1])}</small>` : ''}</div>
      ${metric('XP por personagem', sum.xp.each ? sum.xp.each.toLocaleString('pt-BR') : '—')}
    </div>
    <p class="t20tk-bz-note">ND igual ao nível do grupo é o combate equilibrado para quatro personagens; o grupo aguenta um ou dois desses antes de descansar (JdA p. 282).${enc.characters !== 4 ? ` ${escapeHtml(partySizeNote(enc.characters))}` : ''} ${conta}</p>`;
    const builder = `<details class="t20tk-disclosure t20tk-en-builder" ${enc.entries.length ? '' : 'open'}><summary>Montar por estrutura</summary><div class="t20tk-disclosure-body" data-en-builder>
      <div class="t20tk-en-party">
        <label class="t20tk-pl-field">ND alvo <select name="target">${Array.from({ length: 20 }, (_, i) => opt(String(i + 1), `ND ${i + 1}`, this.ui.target)).join('')}</select></label>
        <label class="t20tk-pl-field">Estrutura <select name="structure">${STRUCTURE_GROUPS.map(g => `<optgroup label="${escapeHtml(g)}">${STRUCTURES.filter(s => s.group === g).map(s => opt(s.id, s.label, this.ui.structure)).join('')}</optgroup>`).join('')}</select></label>
        <button type="button" class="t20tk-ui-button" data-action="suggest"><i class="fa-solid fa-dice" inert></i> Sugerir</button>
      </div>
      <p class="t20tk-bz-note">${escapeHtml(STRUCTURES.find(s => s.id === this.ui.structure)?.hint ?? '')} Sorteia entre as ameaças do filtro de tipo, subtipo, ambiente e fonte abaixo e troca o encontro atual.</p>
    </div></details>`;
    const entries = enc.entries.length ? `<ol class="t20tk-en-entries" data-en-entries>${enc.entries.map((e, i) => this.#entryRow(e, i)).join('')}</ol>` : '<p class="t20tk-bz-empty">Encontro vazio. Adicione ameaças da lista ou use "Montar por estrutura".</p>';
    const disabled = enc.entries.length ? '' : 'disabled';
    const actions = `<div class="t20tk-en-actions" data-en-actions>
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="place" ${disabled}><i class="fa-solid fa-chess-board" inert></i> Colocar na cena</button>
        <label class="t20tk-en-check"><input type="checkbox" name="hidden" ${this.ui.hidden ? 'checked' : ''}> tokens escondidos</label>
        <label class="t20tk-en-check"><input type="checkbox" name="combat" ${this.ui.combat ? 'checked' : ''}> adicionar ao combate</label>
      </div>
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button" data-action="treasure" ${disabled}><i class="fa-solid fa-coins" inert></i> Rolar tesouro</button>
        <label class="t20tk-pl-field" title="Pelo ND do encontro: XP e tesouro numa conta só (Ameaças de Arton p. 376)"><select name="treasureMode">${opt('criatura', 'tesouro e XP por criatura', this.ui.treasureMode)}${opt('encontro', 'tesouro e XP pelo ND do encontro', this.ui.treasureMode)}</select></label>
        <button type="button" class="t20tk-ui-button" data-action="resources" ${disabled} title="Regra opcional: o que dá para extrair de cada criatura (Ameaças de Arton p. 401)"><i class="fa-solid fa-bone" inert></i> Recursos naturais</button>
      </div>
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button" data-action="xp" ${disabled}><i class="fa-solid fa-star" inert></i> Dar XP ao grupo</button>
        <label class="t20tk-pl-field"><select name="outcome">${OUTCOMES.map(o => opt(o.id, o.label, this.ui.outcome)).join('')}</select></label>
      </div>
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button" data-action="save" ${disabled}><i class="fa-solid fa-floppy-disk" inert></i> ${enc.id ? 'Salvar' : 'Salvar encontro'}</button>
        <button type="button" class="t20tk-ui-button" data-action="chat" ${disabled} title="Cartão que só o mestre vê"><i class="fa-solid fa-comment" inert></i> Mostrar no chat</button>
        <button type="button" class="t20tk-ui-button" data-action="randomEncounter" title="1d20, +1 por rolagem sem encontro; com 20, sai a linha da tabela (Ameaças de Arton p. 422)"><i class="fa-solid fa-dice-d20" inert></i> Dado de encontro${this.ui.misses ? ` (+${this.ui.misses})` : ''}</button>
        <button type="button" class="t20tk-ui-button" data-action="clear"><i class="fa-solid fa-file" inert></i> Novo</button>
      </div>
    </div>`;
    return { head, builder, entries, actions, sum, diff };
  }

  #renderSaved() {
    const saved = getStore().saved;
    if (!saved.length) return '<p class="t20tk-bz-empty">Nenhum encontro salvo.</p>';
    return `<section class="t20tk-fab-section"><ol class="t20tk-bz-list">${saved.map(s => {
      const sum = summarize(s.entries, { level: s.level, characters: s.characters });
      return cardHTML({
        img: s.entries[0]?.img ?? '', name: s.name,
        meta: `ND ${ndLabel(sum.nd)} · ${s.entries.reduce((n, e) => n + (Number(e.qty) || 1), 0)} criatura(s) · grupo de nível ${s.level}`,
        sub: s.entries.map(e => `${e.qty > 1 ? `${e.qty}× ` : ''}${e.bando ? 'Bando de ' : ''}${e.name}${e.raca ? ` (${e.raca.name})` : ''}${e.chefe ? ' (Chefe)' : ''}`).join(', '),
        side: `<button type="button" class="t20tk-ui-button" data-action="load" data-id="${s.id}"><i class="fa-solid fa-folder-open" inert></i> Abrir</button>
          <button type="button" class="t20tk-bz-link" data-action="remove" data-id="${s.id}">Apagar</button>`
      });
    }).join('')}</ol></section>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const el = this.element;
    let timer = null;
    const filters = el.querySelector('[data-en-filters]');
    filters?.addEventListener('input', ev => {
      if (ev.target.name !== 'text') return;
      this.ui.text = ev.target.value;
      clearTimeout(timer);
      timer = setTimeout(() => this.render(), 250);
    });
    filters?.addEventListener('change', ev => {
      if (!ev.target.name || ev.target.name === 'text') return;
      this.ui[ev.target.name] = ev.target.value;
      if (ev.target.name === 'tipo') this.ui.subtipo = '';
      this.render();
    });
    el.querySelector('[data-en-party]')?.addEventListener('change', ev => {
      const t = ev.target;
      if (t.name === 'name') this.enc.name = t.value;
      else if (t.name === 'level') this.enc.level = Math.max(1, Math.min(20, Math.floor(Number(t.value) || 1)));
      else if (t.name === 'characters') this.enc.characters = Math.max(1, Math.min(12, Math.floor(Number(t.value) || 1)));
      this.render();
    });
    el.querySelector('[data-en-builder]')?.addEventListener('change', ev => { if (ev.target.name) { this.ui[ev.target.name] = ev.target.value; this.render(); } });
    el.querySelector('[data-en-actions]')?.addEventListener('change', ev => {
      const t = ev.target;
      if (t.type === 'checkbox') this.ui[t.name] = t.checked;
      else if (t.name) this.ui[t.name] = t.value;
      if (['outcome', 'treasureMode'].includes(t.name)) this.render();
    });
    el.querySelector('[data-en-entries]')?.addEventListener('change', ev => {
      const row = ev.target.closest('[data-en-idx]');
      const e = this.enc.entries[Number(row?.dataset.enIdx)];
      if (!e) return;
      const t = ev.target;
      if (t.name === 'qty') e.qty = Math.max(1, Math.min(40, Math.floor(Number(t.value) || 1)));
      else if (t.name === 'kind') e.kind = t.value;
      else if (['arquetipo', 'arena', 'fonte', 'emanacao'].includes(t.name) && e.chefe) e.chefe[t.name] = t.value;
      else if (t.name === 'parte' && e.chefe) e.chefe.partes = cleanParts([...row.querySelectorAll('[name="parte"]')].map(s => s.value));
      else if (t.name === 'recurso' && e.chefe) {
        const set = new Set(e.chefe.recursos);
        if (t.checked) set.add(t.value); else set.delete(t.value);
        e.chefe.recursos = [...set].slice(0, recursosFor(e.nd));
      } else if (t.name === 'comp' && e.bando) { e.bando.comp = t.value; e.bando.nd = bandoDefaultNd(e.nd, t.value); }
      else if (t.name === 'bandoNd' && e.bando) e.bando.nd = t.value;
      this.render();
    });
    const drop = el.querySelector('[data-en-drop]');
    drop?.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('is-over'); });
    drop?.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop?.addEventListener('drop', async ev => {
      ev.preventDefault();
      drop.classList.remove('is-over');
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.type !== 'Actor' || !data.uuid) return;
      const doc = await fromUuid(data.uuid);
      if (doc?.type !== 'npc') return ui.notifications.warn('Só fichas de NPC (ameaças) entram no encontro.');
      const t = toThreat(doc, { uuid: doc.uuid, source: doc.pack ? 'Compêndio' : 'Mundo' });
      await this.#add(t);
    });
  }

  async #add(t) {
    const same = this.enc.entries.find(e => e.uuid === t.uuid && !e.chefe && !e.bando && !e.raca);
    if (same) same.qty += 1;
    else {
      const nd = ndValue(t.nd) === null ? await askNd(t.name) : t.nd;
      if (!nd) return;
      this.enc.entries.push(entryOf({ ...t, nd }));
    }
    this.render();
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Encontros:', error); ui.notifications.error(`Encontros: ${error.message}`); return null; }
  }

  static #onView(event, target) { this.ui.view = target.dataset.view; this.render(); }

  static #onAddThreat(event, target) {
    event.stopPropagation();
    const t = this.threats?.find(x => x.uuid === target.dataset.uuid);
    if (t) this.#add(t);
  }

  static async #onOpenThreat(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    doc?.sheet?.render(true);
  }

  static #onRemoveEntry(event, target) { this.enc.entries.splice(Number(target.dataset.idx), 1); this.render(); }

  static #onToggleChefe(event, target) {
    const e = this.enc.entries[Number(target.dataset.idx)];
    if (!e) return;
    e.chefe = e.chefe ? null : { arena: '', recursos: [] };
    if (e.chefe && e.role === 'lackey') ui.notifications.info('Lacaios, por definição, não são bons chefes finais (AdA p. 368).');
    this.render();
  }

  static async #onToggleBando(event, target) {
    const e = this.enc.entries[Number(target.dataset.idx)];
    if (!e) return;
    // O índice só traz o subtipo; a habilidade Bando está nos itens da ficha.
    if (!e.bando) {
      const { doc } = await threatDoc(e);
      if (isBandoSheet(doc?.system?.detalhes?.raca, doc?.items)) {
        e.pronto = true;
        ui.notifications.info(`${e.name} já é um bando.`);
        this.render();
        return;
      }
    }
    e.bando = e.bando ? null : { comp: 'dez', nd: bandoDefaultNd(e.nd, 'dez') };
    if (e.bando && !bandoNdOptions(e.nd).includes(e.bando.nd)) e.bando.nd = bandoNdOptions(e.nd).at(-1);
    this.render();
  }

  static async #onToggleRaca(event, target) {
    const e = this.enc.entries[Number(target.dataset.idx)];
    if (!e) return;
    if (e.raca) e.raca = null;
    else {
      const { doc } = await threatDoc(e);
      const raca = await askRace({ name: e.name, raca: doc?.system?.detalhes?.raca });
      if (!raca) return;
      e.raca = raca;
    }
    this.render();
  }

  static #onSuggest() {
    const pool = filterThreats(suggestPool(this.threats, this.ui.source), { tipo: this.ui.tipo, source: this.ui.source, subtipo: this.ui.subtipo, env: this.ui.env });
    const list = suggest(this.ui.structure, Number(this.ui.target), pool);
    if (!list.length) return ui.notifications.warn('Nenhuma combinação com essas ameaças para esse ND. Mude o tipo, o subtipo, o ambiente, a fonte ou a estrutura.');
    this.enc.entries = list;
    this.render();
  }

  static async #onPlace(event, target) {
    target.disabled = true;
    const done = await this.#run(() => placeEncounter(this.enc.entries, { name: this.enc.name, hidden: this.ui.hidden, combat: this.ui.combat }));
    if (done) ui.notifications.info(`${done.tokens} token(s) na cena.`);
    this.render();
  }

  static async #onTreasure(event, target) {
    target.disabled = true;
    const result = await this.#run(() => rollEncounterTreasure(this.enc.entries, { mode: this.ui.treasureMode }));
    if (result) await this.#run(() => openTreasureInGrupo(result));
    this.render();
  }

  static async #onResources() { await this.#run(() => rollResources(this.enc.entries)); }

  static async #onRandom() {
    const r = await this.#run(() => rollRandomEncounter({ misses: this.ui.misses, level: this.enc.level }));
    if (r) this.ui.misses = r.hit ? 0 : this.ui.misses + 1;
    this.render();
  }

  static async #onXp(event, target) {
    const sum = summarize(this.enc.entries, { level: this.enc.level, characters: this.enc.characters, outcome: this.ui.outcome, mode: this.ui.treasureMode });
    const ok = await toolkitDialog().confirm({
      window: { title: 'Dar XP ao grupo' },
      content: `<p>Dar ${sum.xp.total.toLocaleString('pt-BR')} XP (${OUTCOMES.find(o => o.id === this.ui.outcome)?.label.toLowerCase()}) divididos entre os membros do grupo?</p>`
    });
    if (!ok) return;
    target.disabled = true;
    const xp = await this.#run(() => awardXp(this.enc.entries, { level: this.enc.level, outcome: this.ui.outcome, mode: this.ui.treasureMode }));
    if (xp) ui.notifications.info(`Cada membro recebeu ${xp.each.toLocaleString('pt-BR')} XP.`);
    this.render();
  }

  static async #onSave() {
    const row = await this.#run(() => saveEncounter(this.enc));
    if (row) { this.enc.id = row.id; ui.notifications.info(`Encontro "${row.name}" salvo.`); }
    this.render();
  }

  static #onClearFilters() { Object.assign(this.ui, NO_FILTERS); this.render(); }

  static #onClear() {
    const party = partyDefaults();
    this.enc = { id: null, name: 'Encontro', entries: [], level: party.level, characters: party.characters };
    this.render();
  }

  static async #onChat() { await this.#run(() => postEncounter(this.enc.entries, { name: this.enc.name, level: this.enc.level })); }

  static #onLoad(event, target) {
    const s = getStore().saved.find(x => x.id === target.dataset.id);
    if (!s) return;
    this.enc = foundry.utils.deepClone({ id: s.id, name: s.name, entries: s.entries, level: s.level, characters: s.characters });
    this.ui.view = 'montar';
    this.render();
  }

  static async #onRemoveSaved(event, target) {
    const s = getStore().saved.find(x => x.id === target.dataset.id);
    if (!s) return;
    const ok = await toolkitDialog().confirm({ window: { title: 'Apagar encontro' }, content: `<p>Apagar "${escapeHtml(s.name)}"?</p>` });
    if (ok) await this.#run(() => deleteEncounter(s.id));
    if (this.enc.id === s.id) this.enc.id = null;
    this.render();
  }

  static #onReindex() { invalidateThreats(); this.threats = null; this.loading = threatIndex({ refresh: true }).then(list => { this.threats = list; this.loading = null; this.render(); }); this.render(); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

/** ND que o mestre dá a uma ficha que o livro traz sem ND, ou null se desistir. */
async function askNd(name) {
  const nd = await toolkitDialog().prompt({
    window: { title: `ND de ${name}` },
    content: `<p>O livro não dá ND para esta ficha. Escolha o que vale neste encontro; o compêndio não muda.</p>
      <div class="form-group"><label>ND</label><select name="nd">${ND_ROWS.filter(r => r !== 'S+').map(r => opt(r, r, '1')).join('')}</select></div>`,
    ok: { label: 'Adicionar', callback: (event, button) => button.form.elements.nd.value },
    rejectClose: false
  });
  return ndValue(nd) === null ? null : nd;
}

/** Nível e tamanho do grupo pela janela Grupo (nível médio; quatro personagens se não houver grupo). */
function partyDefaults() {
  try {
    const members = groupMembers(getGroup());
    return members.length ? { level: groupLevel(members), characters: members.length } : { level: 1, characters: 4 };
  } catch { return { level: 1, characters: 4 }; }
}

export async function openEncontros({ actor = null, view = null } = {}) {
  const existing = foundry.applications.instances.get('t20tk-encontros');
  if (existing) {
    if (actor) existing.actor = actor;
    if (view) existing.ui.view = view;
    if (existing.rendered) { existing.render(); return reopen(existing); }
    return reopen(existing);
  }
  const app = new EncontrosApp({ actor, view, ...hosted() });
  await present(app);
  return app;
}
