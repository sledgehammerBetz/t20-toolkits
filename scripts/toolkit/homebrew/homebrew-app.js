/**
 * Homebrew do mestre — janela do Toolkit.
 * Abas por catálogo (cômodos, mobílias, construções, ativos, tesouros, melhorias, encantos): lista do que o mestre criou e um formulário
 * para criar ou editar. As entradas aparecem nas janelas Bases, Domínios, Negócios e Grupo com a marca
 * "Homebrew do mestre". Exportar e importar em JSON para levar a outro mundo.
 * Jogadores veem a lista; só o mestre muda.
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml } from '../core/t20.js';
import { searchWords, matchesWords } from '../core/search.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { formatTC, toTC } from '../core/wallet.js';
import { COMODOS, PORTES } from '../bases/bases-rules.js';
import { CONSTRUCOES, GRUPOS } from '../dominios/dominios-rules.js';
import { ATIVOS } from '../negocios/negocios-rules.js';
import {
  KINDS, KIND_LABELS, BONUS_TARGETS, ITEM_TARGETS, ITEM_KINDS, ITEM_CATS, SKILLS, ND_VALUES, BUILD_SKILLS, normalizeEntry, bonusText
} from './homebrew-rules.js';
import { getHomebrew, saveEntry, deleteEntry, importHomebrew, exportHomebrew } from './homebrew-actions.js';
import { toolkitDialog } from '../ui/dialog.js';
import { plural } from '../ui/components.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const opt = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
const tib = v => formatTC(toTC(v));
const nameOf = (list, id) => list.find(x => x.id === id)?.name ?? id;
/** Ícone de cada aba do Homebrew (Figma). */
const HB_ICO = { comodos: "home", mobilias: "package", construcoes: "castle", ativos: "briefcase", tesouros: "coins", melhorias: "hammer", encantos: "wand" };
/** "Criar …" no último cartão. */
const NEW_LABEL = { comodos: 'cômodo', mobilias: 'mobília', construcoes: 'construção', ativos: 'ativo', tesouros: 'tesouro', melhorias: 'melhoria', encantos: 'encanto' };
/** Onde cada catálogo aparece (seção de prévia e dica do cartão "Criar"). */
const WHERE = {
  comodos: { ico: 'home', title: 'Como aparece nas Bases', hint: 'Aparece em “Construir um cômodo” das Bases' },
  mobilias: { ico: 'home', title: 'Como aparece nas Bases', hint: 'Aparece em “Comprar mobília” das Bases' },
  construcoes: { ico: 'castle', title: 'Como aparece nos Domínios', hint: 'Aparece em “Construir” dos Domínios' },
  ativos: { ico: 'briefcase', title: 'Como aparece nos Negócios', hint: 'Aparece nos ativos dos Negócios' },
  tesouros: { ico: 'coins', title: 'Como sai no tesouro', hint: 'Entra nas rolagens de tesouro por ND' },
  melhorias: { ico: 'hammer', title: 'Como aparece na Forja', hint: 'Aparece nas melhorias do item e na Forja' },
  encantos: { ico: 'wand', title: 'Como aparece na Forja', hint: 'Aparece nos encantos do item e na Forja' }
};
const fold = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const tagH = (text, icon = '', cls = '') => text ? `<span class="t20tk-hb-tag ${cls}">${icon ? ico(icon) : ''}${escapeHtml(text)}</span>` : '';

/** Etiquetas, pré-requisito e bônus de um cartão. */
function cardParts(kind, e) {
  const req = (list, names) => list?.length ? `Exige ${list.map(id => nameOf(names, id)).join(', ')}` : 'Sem pré-requisito';
  switch (kind) {
    case 'comodos': return { tags: [[tib(e.cost), 'coins', 'is-gold'], e.porte ? [`Base ${PORTES.find(p => p.id === e.porte)?.label.toLowerCase() ?? e.porte}+`, 'package'] : null, Number(e.security) ? [`Segurança +${e.security}`, 'shield'] : null, [`${e.furniture} mobília${Number(e.furniture) === 1 ? '' : 's'}`, 'home']], req: req(e.rooms, COMODOS) };
    case 'mobilias': return { tags: [[tib(e.price), 'coins', 'is-gold'], ...(e.rooms.length ? e.rooms.map(id => [nameOf(COMODOS, id), 'home']) : [['Qualquer cômodo', 'home']])], req: e.rooms.length ? `Só em ${e.rooms.map(id => nameOf(COMODOS, id)).join(' ou ')}` : 'Qualquer cômodo' };
    case 'construcoes': return { tags: [[`${e.cost} LO`, 'coins', 'is-gold'], [GRUPOS[e.skill] ?? e.skill, 'castle'], e.income ? [`Rende ${e.income} LO`, 'dice'] : null], req: req(e.needs, CONSTRUCOES) };
    case 'ativos': return { tags: [[`Nível ${e.level}+`, 'up', 'is-gold']], req: req(e.needs, ATIVOS) };
    case 'melhorias': case 'encantos': return { tags: [[e.cats.length === Object.keys(ITEM_CATS[kind]).length || !e.cats.length ? 'Todos os tipos' : e.cats.map(c => ITEM_CATS[kind][c]).join(', '), 'package', 'is-gold']], req: '' };
    default: return { tags: [e.uuid ? ['Item ligado', 'link', 'is-gold'] : [tib(e.value), 'coins', 'is-gold'], [`ND ${e.ndMin}–${e.ndMax}`, 'target'], [`Chance ${e.chance}%`, 'dice']], req: e.uuid ? 'Do compêndio' : 'Sem item' };
  }
}

/** Cartão de uma entrada (Figma "Cartão · …"). */
function entryCard(kind, e, selected, q = '') {
  const { tags, req } = cardParts(kind, e);
  const targets = ITEM_KINDS.includes(kind) ? ITEM_TARGETS : BONUS_TARGETS;
  const bonus = kind === 'tesouros' ? 'Sai numa linha à parte do tesouro' : (bonusText(e.bonuses, targets) || 'Só o lembrete');
  const name = fold(e.name);
  return `<button type="button" class="t20tk-hb-card${selected ? ' is-selected' : ''}" data-action="edit" data-uuid="${escapeHtml(e.id)}" data-hb-name="${escapeHtml(name)}" aria-pressed="${selected}"${!matchesWords(searchWords(q), name) ? ' hidden' : ''}>
    <span class="t20tk-hb-card-top"><span class="t20tk-hb-tile">${ico(HB_ICO[kind] ?? 'hammer')}</span><span class="t20tk-hb-card-name"><b>${escapeHtml(e.name)}</b>${e.short || e.reminder ? `<small>${escapeHtml(e.short || e.reminder)}</small>` : ''}</span></span>
    <span class="t20tk-hb-tags">${tags.filter(Boolean).map(([t, i, c]) => tagH(t, i, c)).join('')}</span>
    <span class="t20tk-hb-card-foot">${ico('star')}<span>${escapeHtml(bonus)}</span>${req ? `<small>${escapeHtml(req)}</small>` : ''}</span>
  </button>`;
}

const HELP = {
  comodos: 'Entram na lista "Construir um cômodo" das Bases, com o custo, o teste (Nobreza CD 20 + cômodos) e os pré-requisitos que você definir. Os bônus valem para os residentes.',
  mobilias: 'Entram em "Comprar mobília" das Bases. O efeito vale quando a mobília está num dos cômodos aceitos (ou em qualquer um).',
  construcoes: 'Entram na lista "Construir" dos Domínios, no grupo da perícia escolhida, com o custo em LO. O rendimento (fórmula em LO) entra no turno do domínio. Os bônus valem para o regente (ou para quem receber a construção).',
  ativos: 'Entram nos ativos dos Negócios. Os bônus valem para o dono e os membros do grupo, como os ativos do livro.',
  melhorias: 'Entram na aba de melhorias dos itens do tipo escolhido (ficha do item) e na aba Forja da Fabricação. Contam como uma melhoria no preço e na CD (JdA p. 164). Os bônus da arma valem "no uso" da arma; os outros valem para quem tem o item, se a automação de melhorias do item estiver ligada.',
  encantos: 'Entram na aba de melhorias de armas, armaduras e escudos (ficha do item) e na Forja. Contam como um encanto no preço, na CD e nos PM sacrificados (JdA p. 334). Os bônus da arma valem "no uso" da arma; os outros valem para quem tem o item, se a automação de melhorias do item estiver ligada.',
  tesouros: 'A cada criatura rolada no ND da faixa, cada tesouro tem a chance (d%) de sair, numa linha à parte do tesouro da Tabela 8-1 (aba Tesouro do Grupo e Encontros). Arraste um item do mundo ou de um compêndio para ligar; sem item, sai um tesouro com o valor em T$.'
};

export class HomebrewApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-homebrew',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-homebrew-app'],
    tag: 'section',
    window: { title: 'Homebrew do mestre', icon: 'fa-solid fa-flask', resizable: true },
    position: { width: 980, height: 800 },
    actions: {
      view: HomebrewApp.#onView,
      edit: HomebrewApp.#onEdit,
      newEntry: HomebrewApp.#onNew,
      save: single(HomebrewApp.#onSave),
      remove: single(HomebrewApp.#onRemove),
      addBonus: HomebrewApp.#onAddBonus,
      dropBonus: HomebrewApp.#onDropBonus,
      unlink: single(HomebrewApp.#onUnlink),
      exportFile: HomebrewApp.#onExport,
      importFile: HomebrewApp.#onImport,
      t20nav: onNavigate,
      theme: onTheme
    }
  };

  constructor({ actor = null, kind = 'comodos', ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = { kind: KINDS.includes(kind) ? kind : 'comodos', id: null, draft: null };
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const gm = !!game.user?.isGM;
    const hb = getHomebrew();
    const kind = this.ui.kind;
    const list = hb[kind];
    if (this.ui.id && !this.ui.draft) this.ui.draft = structuredClone(list.find(e => e.id === this.ui.id) ?? null);
    if (!this.ui.draft) { this.ui.draft = blank(kind); this.ui.id = null; }
    const total = KINDS.reduce((n, k) => n + hb[k].length, 0);
    const label = KIND_LABELS[kind];
    const q = this.ui.q ?? '';
    // Figma "Homebrew do mestre": abas + busca + Exportar/Importar; cartões no meio; prévia do catálogo; formulário no painel.
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${KINDS.map(k => `<button type="button" role="tab" data-action="view" data-view="${k}" aria-pressed="${k === kind}">${ico(HB_ICO[k] ?? "hammer")}${KIND_LABELS[k]} <span class="t20tk-count">${hb[k].length}</span></button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span>
      ${gm ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="newEntry">${ico('plus')}Novo</button>` : ''}</div>`;
    const toolbar = `<div class="t20tk-hb-toolbar"><label class="t20tk-hb-search">${ico('search')}<input type="search" data-hb="filter" placeholder="Buscar entre ${escapeHtml(label.toLowerCase())}" value="${escapeHtml(q)}" aria-label="Buscar"></label>
      ${gm ? `<button type="button" class="t20tk-ui-button" data-action="exportFile">${ico('export')}Exportar</button><button type="button" class="t20tk-ui-button" data-action="importFile">${ico('save')}Importar</button>` : ''}</div>`;
    const cards = list.map(e => entryCard(kind, e, e.id === this.ui.id, q)).join('');
    const newCard = gm ? `<button type="button" class="t20tk-hb-card t20tk-hb-new" data-action="newEntry"><span class="t20tk-hb-tile">${ico('plus')}</span><b>Criar ${escapeHtml(NEW_LABEL[kind])}</b><small>${escapeHtml(WHERE[kind].hint)}</small></button>` : '';
    const grid = `<section class="t20tk-hb-section"><h4 class="t20tk-gr-sidehead">${ico(HB_ICO[kind] ?? 'hammer')}Criados neste mundo<span class="t20tk-hb-count">${escapeHtml(plural(list.length, NEW_LABEL[kind], label.toLowerCase()))}</span></h4>
      ${list.length || gm ? `<div class="t20tk-hb-grid">${cards}${newCard}</div>` : '<p class="t20tk-bz-empty">Nada criado ainda.</p>'}</section>`;
    const sel = this.ui.id ? list.find(e => e.id === this.ui.id) : null;
    const preview = sel ? `<section class="t20tk-hb-section"><h4 class="t20tk-gr-sidehead">${ico(WHERE[kind].ico)}${escapeHtml(WHERE[kind].title)}<span class="t20tk-hb-count">prévia de ${escapeHtml(sel.name)}</span></h4>
      <div class="t20tk-hb-preview"><span class="t20tk-hb-tile">${ico(HB_ICO[kind] ?? 'hammer')}</span><span class="t20tk-hb-preview-main"><b>${escapeHtml(sel.name)} <span class="t20tk-hb-tag is-accent">${ico('hammer')}Homebrew do mestre</span></b><small>${escapeHtml(summary(kind, sel))}</small></span></div></section>` : '';
    const main = `${tabs}<div class="t20tk-hb-body">${toolbar}${grid}${preview}<p class="t20tk-hb-help">${ico('star')}${HELP[kind]}</p>${gm ? '' : '<p class="t20tk-bz-warn">Só o mestre cria e edita homebrew.</p>'}</div>`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('hammer')}${this.ui.id ? `Editar ${escapeHtml(this.ui.draft.name)}` : `Novo em ${escapeHtml(label.toLowerCase())}`}</h4>
      <form class="t20tk-hb-form" data-kind="${kind}" onsubmit="return false">${this.#fields(kind, this.ui.draft, gm)}</form>
      ${gm ? `<div class="t20tk-hb-foot">${this.ui.id ? `<button type="button" class="t20tk-ui-button" data-action="remove">${ico('trash')}Excluir</button>` : '<span></span>'}<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="save">${ico('save')}Salvar</button></div>` : ''}`;
    return toolFrame({
      tool: 'homebrew', extra: 't20tk-eng t20tk-homebrew', actor: false, eyebrow: 'Mestre', title: 'Homebrew do mestre',
      subtitle: 'Crie cômodos, mobílias, construções, ativos, tesouros, melhorias e encantos. Eles entram nos catálogos com os bônus na ficha.',
      chips: [{ ico: 'crown', text: 'Só o mestre edita' }, { ico: 'package', text: plural(total, 'criação', 'criações') }],
      stats: [{ ico: 'hammer', label: 'Criados', value: total }, { ico: HB_ICO[kind] ?? 'hammer', label: label, value: list.length }, { ico: 'star', label: 'Com bônus', value: KINDS.reduce((n, k) => n + hb[k].filter(e => (e.bonuses ?? []).length).length, 0) }]
    }, `<div class="t20tk-gr-split t20tk-ng-cols"><div class="t20tk-gr-col t20tk-ng-main">${main}</div><aside class="t20tk-gr-side t20tk-hb-side">${side}</aside></div>`);
  }

  #fields(kind, d, gm) {
    const dis = gm ? '' : 'disabled';
    const field = (label, html) => `<label class="t20tk-pl-field">${label} ${html}</label>`;
    const input = (name, value, attrs = '') => `<input ${attrs.includes('type=') ? '' : 'type="text" '}name="${name}" value="${escapeHtml(value ?? '')}" ${attrs} ${dis}>`;
    const number = (name, value, attrs = '') => input(name, value, `type="number" step="1" ${attrs}`);
    const multi = (name, options, chosen) => `<select name="${name}" multiple size="6" ${dis}>${options.map(([v, l]) => opt(v, l, chosen.includes(v))).join('')}</select>`;
    const item = ITEM_KINDS.includes(kind);
    const targets = item ? ITEM_TARGETS : BONUS_TARGETS;
    const top = `<div class="t20tk-loja-grid">${field('Nome', input('name', d.name, 'required maxlength="80"'))}
      ${kind !== 'tesouros' ? field('Resumo', input('short', d.short, `maxlength="120" placeholder="${escapeHtml(bonusText(d.bonuses, targets) || 'aparece na lista')}"`)) : ''}</div>`;
    let specific = '';
    if (kind === 'comodos') {
      const rooms = COMODOS.filter(c => c.id !== d.id).map(c => [c.id, c.name]);
      specific = `<div class="t20tk-loja-grid">${field('Custo (T$)', number('cost', d.cost, 'min="0"'))}
        ${field('Porte mínimo', `<select name="porte" ${dis}>${opt('', 'qualquer', !d.porte)}${PORTES.map(p => opt(p.id, p.label, p.id === d.porte)).join('')}</select>`)}
        ${field('Segurança', number('security', d.security, 'min="0" max="20"'))}
        ${field('Mobílias que cabem', number('furniture', d.furniture, 'min="1" max="5"'))}</div>
        ${field('Cômodos exigidos (Ctrl para vários)', multi('rooms', rooms, d.rooms))}
        <label class="t20tk-bz-check"><input type="checkbox" name="repeat" ${d.repeat ? 'checked' : ''} ${dis}> Pode haver mais de um na base</label>`;
    } else if (kind === 'mobilias') {
      specific = `<div class="t20tk-loja-grid">${field('Preço (T$)', number('price', d.price, 'min="0"'))}</div>
        ${field('Funciona em (nenhum marcado = qualquer cômodo)', multi('rooms', COMODOS.map(c => [c.id, c.name]), d.rooms))}`;
    } else if (kind === 'construcoes') {
      const needs = CONSTRUCOES.filter(c => c.id !== d.id).map(c => [c.id, `${c.name} (${GRUPOS[c.skill] ?? c.skill})`]);
      specific = `<div class="t20tk-loja-grid">${field('Grupo (perícia do teste)', `<select name="skill" ${dis}>${BUILD_SKILLS.map(k => opt(k, GRUPOS[k] ?? k, k === d.skill)).join('')}</select>`)}
        ${field('Custo (LO)', number('cost', d.cost, 'min="0"'))}
        ${field('Rendimento por turno (LO)', input('income', d.income, 'placeholder="ex.: 1d6 ou 1d4+1" maxlength="30"'))}</div>
        ${field('Construções exigidas (Ctrl para vários)', multi('needs', needs, d.needs))}`;
    } else if (kind === 'ativos') {
      const needs = ATIVOS.filter(a => a.id !== d.id).map(a => [a.id, a.name]);
      specific = `<div class="t20tk-loja-grid">${field('Nível mínimo do negócio', number('level', d.level, 'min="1" max="7"'))}</div>
        ${field('Ativos exigidos (Ctrl para vários)', multi('needs', needs, d.needs))}`;
    } else if (item) {
      specific = field('Tipos de item (nenhum marcado = todos)', multi('cats', Object.entries(ITEM_CATS[kind]), d.cats ?? []));
    } else {
      const linked = d.uuid ? globalThis.fromUuidSync?.(d.uuid) : null;
      specific = `<div class="t20tk-hb-drop" data-drop="item">${d.uuid
        ? `<span><i class="fa-solid fa-link" inert></i> Item ligado: <b>${escapeHtml(linked?.name ?? d.uuid)}</b></span> ${gm ? '<button type="button" class="t20tk-bz-link" data-action="unlink">Tirar</button>' : ''}`
        : '<span><i class="fa-solid fa-hand-pointer" inert></i> Arraste um item aqui para ligar (opcional)</span>'}</div>
        <input type="hidden" name="uuid" value="${escapeHtml(d.uuid ?? '')}">
        <div class="t20tk-loja-grid">${d.uuid ? '' : field('Valor (T$)', number('value', d.value, 'min="0"'))}
        ${field('ND de', `<select name="ndMin" ${dis}>${ND_VALUES.map(n => opt(n, n, n === d.ndMin)).join('')}</select>`)}
        ${field('até', `<select name="ndMax" ${dis}>${ND_VALUES.map(n => opt(n, n, n === d.ndMax)).join('')}</select>`)}
        ${field('Chance por criatura (%)', number('chance', d.chance, 'min="1" max="100"'))}</div>`;
    }
    const bonuses = kind === 'tesouros' ? '' : `<fieldset class="t20tk-hb-bonuses"><legend>Bônus na ficha</legend>
      ${(d.bonuses ?? []).map((b, i) => `<div class="t20tk-hb-bonus" data-index="${i}">
        <select name="b-target" ${dis}>${Object.entries(targets).map(([k, t]) => opt(k, t.label, k === b.target)).join('')}</select>
        ${b.target === 'pericia' ? `<select name="b-skill" ${dis}>${Object.entries(SKILLS).map(([k, l]) => opt(k, l, k === b.skill)).join('')}</select>` : '<input type="hidden" name="b-skill" value="">'}
        <input type="number" name="b-value" step="1" value="${escapeHtml(b.value ?? 1)}" aria-label="Valor" ${dis}>
        ${gm ? `<button type="button" class="t20tk-bz-link" data-action="dropBonus" data-index="${i}">Tirar</button>` : ''}</div>`).join('') || '<p class="t20tk-bz-empty">Nenhum: só o lembrete.</p>'}
      ${gm && (d.bonuses ?? []).length < 8 ? '<button type="button" class="t20tk-ui-button" data-action="addBonus"><i class="fa-solid fa-plus" inert></i> Bônus</button>' : ''}
      <p class="t20tk-bz-note">${item ? 'Ataque, dano, margem e multiplicador só valem em armas; os outros bônus valem em armaduras, escudos, esotéricos e ferramentas.' : 'Somam dentro da mesma estrutura; entre estruturas diferentes vale o maior (efeito "Estruturas").'}</p></fieldset>`;
    const reminder = field(kind === 'tesouros' ? 'Descrição' : 'Lembrete (o que não é automático)', `<textarea name="reminder" rows="3" maxlength="600" ${dis}>${escapeHtml(d.reminder ?? '')}</textarea>`);
    return `${top}${specific}${bonuses}${reminder}`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onFirstRender() {
    // Busca nos cartões sem redesenhar a janela.
    this.element.addEventListener('input', ev => {
      if (ev.target.dataset?.hb !== 'filter') return;
      this.ui.q = ev.target.value;
      const words = searchWords(this.ui.q);
      for (const c of this.element.querySelectorAll('.t20tk-hb-card[data-hb-name]')) c.hidden = !matchesWords(words, c.dataset.hbName);
    });
    this.element.addEventListener('change', ev => {
      if (ev.target.name === 'b-target') { this.#readForm(); this.render(); }
    });
    this.element.addEventListener('dragover', ev => { if (ev.target.closest?.('[data-drop]')) ev.preventDefault(); });
    this.element.addEventListener('drop', ev => this.#onDrop(ev));
  }

  /** Lê o formulário para o rascunho (antes de redesenhar). */
  #readForm() {
    const form = this.element?.querySelector('.t20tk-hb-form');
    if (!form) return this.ui.draft;
    const d = { ...this.ui.draft };
    for (const el of form.elements) {
      if (!el.name || el.name.startsWith('b-')) continue;
      if (el.type === 'checkbox') d[el.name] = el.checked;
      else if (el.multiple) d[el.name] = [...el.selectedOptions].map(o => o.value);
      else d[el.name] = el.value;
    }
    d.bonuses = [...form.querySelectorAll('.t20tk-hb-bonus')].map(row => ({
      target: row.querySelector('[name="b-target"]')?.value, skill: row.querySelector('[name="b-skill"]')?.value || 'atle',
      value: Number(row.querySelector('[name="b-value"]')?.value) || 0
    }));
    this.ui.draft = d;
    return d;
  }

  async #onDrop(ev) {
    if (!ev.target.closest?.('[data-drop]') || !game.user?.isGM) return;
    ev.preventDefault();
    const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE?.getDragEventData?.(ev) ?? {};
    if (data.type !== 'Item' || !data.uuid) return ui.notifications.info('Arraste um item.');
    const item = await fromUuid(data.uuid);
    if (!item) return;
    const d = this.#readForm();
    d.uuid = data.uuid;
    if (!d.name) d.name = item.name;
    this.render();
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Homebrew:', error); ui.notifications.error(`Homebrew: ${error.message}`); return null; }
  }

  static #onView(event, target) { this.ui = { kind: target.dataset.view, id: null, draft: null, q: '' }; this.render(); }
  static #onEdit(event, target) { this.ui.id = target.dataset.uuid; this.ui.draft = null; this.render(); }
  static #onNew() { this.ui.id = null; this.ui.draft = null; this.render(); }
  static #onAddBonus() { const d = this.#readForm(); d.bonuses = [...(d.bonuses ?? []), { target: 'pericia', skill: 'atle', value: 1 }]; this.render(); }
  static #onDropBonus(event, target) { const d = this.#readForm(); d.bonuses = d.bonuses.filter((_, i) => i !== Number(target.dataset.index)); this.render(); }
  static #onUnlink() { const d = this.#readForm(); d.uuid = ''; this.render(); }

  static async #onSave(event, target) {
    const d = this.#readForm();
    if (!normalizeEntry(this.ui.kind, d)) return ui.notifications.info('Dê um nome à entrada.');
    target.disabled = true;
    const saved = await this.#run(() => saveEntry(this.ui.kind, { ...d, id: this.ui.id ?? '' }));
    if (saved) { this.ui.id = saved.id; this.ui.draft = null; ui.notifications.info(`${saved.name} salvo.`); }
    this.render();
  }

  static async #onRemove() {
    const d = this.ui.draft;
    if (!this.ui.id) return;
    const ok = await toolkitDialog().confirm({ window: { title: 'Homebrew do mestre' }, content: `<p>Apagar ${escapeHtml(d?.name ?? '')}? Onde já estiver em uso (base, negócio, domínio), deixa de ter efeito.</p>`, rejectClose: false });
    if (!ok) return;
    await this.#run(() => deleteEntry(this.ui.kind, this.ui.id));
    this.ui.id = null; this.ui.draft = null;
    this.render();
  }

  static #onExport() {
    const data = JSON.stringify(exportHomebrew(), null, 2);
    foundry.utils.saveDataToFile(data, 'application/json', 'homebrew-t20-toolkit.json');
  }

  static #onImport() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      const res = await this.#run(async () => importHomebrew(await file.text()));
      if (res) ui.notifications.info('Homebrew importado.');
      this.render();
    });
    input.click();
  }
}

/** Rascunho vazio de cada catálogo. */
function blank(kind) {
  const base = { id: '', name: '', short: '', bonuses: [], reminder: '' };
  switch (kind) {
    case 'comodos': return { ...base, cost: 1000, porte: '', rooms: [], security: 0, furniture: 1, repeat: false };
    case 'mobilias': return { ...base, price: 1000, rooms: [] };
    case 'construcoes': return { ...base, skill: 'nobr', cost: 5, needs: [], income: '' };
    case 'ativos': return { ...base, level: 1, needs: [] };
    case 'melhorias': case 'encantos': return { ...base, cats: [] };
    default: return { id: '', name: '', uuid: '', value: 0, ndMin: '1', ndMax: '20', chance: 10, reminder: '' };
  }
}

/** Linha de resumo na lista. */
function summary(kind, e) {
  const pre = list => list.length ? ` • exige ${list.join(', ')}` : '';
  switch (kind) {
    case 'comodos': return `${e.short} • ${tib(e.cost)}${e.porte ? ` • base ${PORTES.find(p => p.id === e.porte)?.label.toLowerCase()}+` : ''}${pre(e.rooms.map(id => nameOf(COMODOS, id)))}`;
    case 'mobilias': return `${e.short} • ${tib(e.price)} • ${e.rooms.length ? e.rooms.map(id => nameOf(COMODOS, id)).join(', ') : 'qualquer cômodo'}`;
    case 'construcoes': return `${e.short} • ${GRUPOS[e.skill]} • ${e.cost} LO${e.income ? ` • rende ${e.income} LO` : ''}${pre(e.needs.map(id => nameOf(CONSTRUCOES, id)))}`;
    case 'ativos': return `${e.short}${e.level > 1 ? ` • nível ${e.level}` : ''}${pre(e.needs.map(id => nameOf(ATIVOS, id)))}`;
    case 'melhorias': case 'encantos': return `${e.short} • ${e.cats.length === Object.keys(ITEM_CATS[kind]).length ? 'todos os tipos' : e.cats.map(c => ITEM_CATS[kind][c]).join(', ')}`;
    default: return `ND ${e.ndMin}–${e.ndMax} • ${e.chance}%${e.uuid ? ' • item ligado' : e.value ? ` • ${tib(e.value)}` : ''}`;
  }
}

export async function openHomebrew({ actor = null, kind = null } = {}) {
  const existing = foundry.applications.instances.get('t20tk-homebrew');
  if (existing) {
    if (kind && KINDS.includes(kind)) existing.ui = { kind, id: null, draft: null };
    existing.render();
    return reopen(existing);
  }
  const app = new HomebrewApp({ actor, kind: kind ?? 'comodos', ...hostedWide() });
  await present(app);
  return app;
}
