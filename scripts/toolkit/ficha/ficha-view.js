/**
 * HTML da ficha modular. Recebe os dados que a ficha de abas do sistema já prepara (getData) e o layout;
 * as partes que precisam de todos os controles do sistema (inventário, diário, efeitos e o modo de edição)
 * entram como as partes do próprio sistema, por `partial(nome)`.
 */
import { escapeHtml } from '../core/t20.js';
import { plural } from '../ui/components.js';
import {
  layoutTabs, blockLabel, FICHA_BLOCKS, GROUPINGS, DENSITIES, hostChoices, groupPowers, powerAction, isActive,
  powerCost, shortDescription, barPct, ACTION_GROUPS, NO_FOLDER
} from './ficha-rules.js';

/** HTML do texto do item (já enriquecido pelo sistema no getData) limpo pelo Foundry: tira scripts e eventos (onerror…). */
export const safeHtml = html => {
  const clean = globalThis.foundry?.utils?.cleanHTML;
  return typeof clean === "function" ? clean(String(html ?? "")) : escapeHtml(html);
};

const ico = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;
const sign = n => { const v = Number(n) || 0; return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0'; };
const ATTR_ABBR = { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR' };
const ATTR_NAME = { for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma' };
/** Texto só para leitor de tela (some da tela, fica no nome do controle). */
const sr = text => text ? `<span class="t20tk-fc-sr">${text}</span>` : '';
const SPELL_COST = { 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 };

/* ---------------------------------------------------------------------- */
/*  Cabeçalho                                                             */
/* ---------------------------------------------------------------------- */

function subtitle(data) {
  const a = data.actor ?? {};
  const s = data.system?.detalhes ?? {};
  const classes = (a.classes ?? []).map(c => `${c.name} ${c.system?.niveis ?? ''}`.trim()).join(' / ');
  return [a.race?.name, classes, s.origem, s.divindade].filter(Boolean).map(escapeHtml).join(' · ');
}

/** "+N" dos temporários: a dica lista as fontes (de onde veio e quando vence); o × limpa (dono). */
function tempHTML(label, key, temp, lines = [], clearable = false) {
  if (!temp) return '';
  // A dica do Foundry desenha HTML: cada linha escapada, depois o conjunto escapado para o atributo.
  const tip = escapeHtml([`${label} temporários: ${temp}`, ...(lines.length ? lines : ['Sem fonte anotada (digitado na ficha ou de fora do Toolkit)'])].map(escapeHtml).join('<br>'));
  const clear = clearable ? `<button type="button" class="t20tk-fc-temp-clear" data-fc="temp-clear" data-key="${key}" data-tooltip="Limpar ${label} temporários" aria-label="Limpar ${label} temporários">×</button>` : '';
  return `<small class="t20tk-fc-temp" data-tooltip="${tip}">+${temp}</small>${clear}`;
}

function bar(label, key, res = {}, editable, temps = null) {
  const value = Number(res.value) || 0, max = Number(res.max) || 0;
  const temp = Number(res.temp) || 0;
  const input = editable
    ? `<input class="t20tk-fc-res-input" type="number" data-dtype="Number" name="system.attributes.${key}.value" value="${value}" aria-label="${label} atuais">`
    : `<b>${value}</b>`;
  return `<div class="t20tk-fc-bar" data-res="${key}">
    <div class="t20tk-fc-bar-top"><span>${label}</span><span class="t20tk-fc-bar-val">${input}<span>/ ${max}</span>${tempHTML(label, key, temp, temps?.[key] ?? [], !!temps?.clearable)}</span></div>
    <div class="t20tk-fc-bar-track"><span style="width:${barPct(value, max)}%"></span></div>
  </div>`;
}

const stat = (value, label) => `<div class="t20tk-fc-stat"><b>${escapeHtml(value)}</b><span>${label}</span></div>`;

export function headerHTML(data, { editable = false, temps = null } = {}) {
  const a = data.actor ?? {};
  const sys = data.system ?? {};
  const at = sys.attributes ?? {};
  const isDefault = !a.img || /mystery-man|icons\/svg/.test(a.img);
  const initial = escapeHtml(String(a.name ?? '?').trim().charAt(0).toUpperCase() || '?');
  // Sem data-edit="img" aqui: o Foundry lê todo [data-edit] ao salvar e o primeiro vence, então a inicial
  // viraria o caminho da imagem e o envio inteiro seria recusado. O retrato se troca no cabeçalho do sistema (modo Editar).
  const avatar = isDefault
    ? `<span class="t20tk-fc-avatar is-initial">${initial}</span>`
    : `<img class="t20tk-fc-avatar" src="${escapeHtml(a.img)}" alt="">`;
  const walk = data.movement?.walk ?? (at.movement?.walk?.value ? `${at.movement.walk.value}${at.movement.unit ?? 'm'}` : '—');
  return `<header class="t20tk-fc-header">
    ${avatar}
    <div class="t20tk-fc-id">
      <h1 class="t20tk-fc-name">${escapeHtml(a.name)}</h1>
      <p class="t20tk-fc-sub">${subtitle(data) || '&nbsp;'}</p>
    </div>
    <div class="t20tk-fc-bars">${bar('PV', 'pv', at.pv, editable, temps)}${bar('PM', 'pm', at.pm, editable, temps)}</div>
    <div class="t20tk-fc-stats">${stat(at.defesa?.value ?? '—', 'Defesa')}${stat(walk, 'Desloc.')}${stat(at.nivel?.value ?? '—', 'Nível')}</div>
  </header>`;
}

/* ---------------------------------------------------------------------- */
/*  Linhas de poder, magia e item                                         */
/* ---------------------------------------------------------------------- */

const chip = (text, cls = '') => `<span class="t20tk-fc-chip ${cls}">${escapeHtml(text)}</span>`;

/** Ícone do item (Figma "Linha de poder" → "Ícone do item"): a imagem do próprio item; sem imagem, a inicial. */
function thumbHTML(item) {
  const img = item.img && !/mystery-man/.test(item.img) ? item.img : '';
  return img
    ? `<img class="t20tk-fc-thumb" src="${escapeHtml(img)}" alt="" loading="lazy" draggable="false">`
    : `<span class="t20tk-fc-thumb is-empty" aria-hidden="true">${escapeHtml(String(item.name ?? '?').trim().charAt(0).toUpperCase())}</span>`;
}

/** Linha da lista (poder, magia ou item favorito). `ctx` decide etiquetas e botões. */
export function rowHTML(item, ctx = {}) {
  const { owner = true, levelTag = () => null, typeLabel = t => t, actionChip = false } = ctx;
  const fav = !!item.flags?.tormenta20?.favorito;
  const desc = item.system?.description?.value ?? '';
  const chips = [];
  if (item.type === 'poder') {
    const cost = powerCost(item);
    chips.push(chip(cost ? `${cost} PM` : '—', 'is-cost'));
    chips.push(chip(typeLabel(item.system?.tipo || 'geral')));
    if (actionChip) chips.push(chip(ACTION_GROUPS.find(a => a.id === powerAction(item))?.label ?? ''));
  } else if (item.type === 'magia') {
    const c = Number(item.system?.circulo) || 1;
    chips.push(chip(`${SPELL_COST[c] ?? c} PM`, 'is-cost'));
    chips.push(chip(`${c}º círculo`));
    if (actionChip) chips.push(chip(ACTION_GROUPS.find(a => a.id === powerAction(item))?.label ?? ''));
    if (item.system?.preparada && ctx.preparation) chips.push(chip('Preparada', 'is-on'));
  } else {
    if (Number(item.system?.qtd) > 1) chips.push(chip(`×${item.system.qtd}`));
    chips.push(chip(item.type === 'arma' ? 'Arma' : 'Item'));
  }
  const tag = levelTag(item);
  if (tag) chips.push(chip(tag));
  const usable = item.type !== 'poder' || isActive(item);
  const name = escapeHtml(item.name);
  // Nomes acessíveis (revisão da ficha, FA4/FB5): cada botão diz de qual poder, magia ou item ele é.
  const prep = item.type === 'magia' && ctx.preparation && owner
    ? `<button type="button" class="t20tk-fc-icon-btn" data-fc="prepare" aria-pressed="${!!item.system?.preparada}" aria-label="Preparar ${name}" data-tooltip="${item.system?.preparada ? 'Despreparar' : 'Preparar'}">${ico('sun')}</button>` : '';
  // FA3: trocar de pasta sem arrastar.
  const move = ctx.folderMove && owner && item.type === 'poder'
    ? `<button type="button" class="t20tk-fc-icon-btn" data-fc="move-folder" aria-label="Mover ${name} para outra pasta" data-tooltip="Mover para outra pasta">${ico('right')}</button>` : '';
  return `<li class="item t20tk-fc-row" data-item-id="${escapeHtml(item._id)}" data-fc-name="${escapeHtml(String(item.name).toLowerCase())}">
    <span class="t20tk-fc-grip" aria-hidden="true">⋮⋮</span>
    ${thumbHTML(item)}
    <div class="t20tk-fc-row-main">
      <button type="button" class="t20tk-fc-row-name" data-fc="summary" aria-expanded="false">${name}</button>
      ${desc ? `<p class="t20tk-fc-row-desc">${escapeHtml(shortDescription(desc))}</p>` : ''}
      <div class="t20tk-fc-chips">${chips.join('')}</div>
      <div class="t20tk-fc-row-full" hidden>${safeHtml(desc)}</div>
    </div>
    ${prep}${move}
    ${owner && usable ? `<button type="button" class="t20tk-fc-use" data-fc="use" aria-label="Usar ${name}">Usar</button>` : '<span class="t20tk-fc-use-gap"></span>'}
    ${owner ? `<button type="button" class="t20tk-fc-fav" data-fc="fav" aria-pressed="${fav}" data-tooltip="${fav ? 'Tirar dos favoritos' : 'Favoritar'}" aria-label="Favoritar ${name}">${fav ? '★' : '☆'}</button>` : ''}
  </li>`;
}

function groupHTML(group, rows, { collapsed = false, folder = false, folderTools = false } = {}) {
  const name = escapeHtml(group.label);
  const tools = folderTools && group.id !== NO_FOLDER
    ? `<span class="t20tk-fc-group-tools">
        <button type="button" class="t20tk-fc-icon-btn" data-fc="rename-folder" data-tooltip="Renomear pasta" aria-label="Renomear a pasta ${name}">${ico('pencil')}</button>
        <button type="button" class="t20tk-fc-icon-btn" data-fc="delete-folder" data-tooltip="Apagar pasta" aria-label="Apagar a pasta ${name}">${ico('trash')}</button>
      </span>` : '';
  return `<section class="t20tk-fc-group${collapsed ? ' is-collapsed' : ''}" data-fc-group="${escapeHtml(group.id)}"${folder ? ` data-fc-folder="${escapeHtml(group.id)}"` : ''}>
    <div class="t20tk-fc-group-bar">
      <button type="button" class="t20tk-fc-group-head" data-fc="collapse" aria-expanded="${!collapsed}">
        <span class="t20tk-fc-caret" aria-hidden="true">▾</span><span>${name}</span><span class="t20tk-fc-count">${group.items.length}</span>
      </button>${tools}
    </div>
    <ul class="item-list t20tk-fc-rows">${rows || `<li class="t20tk-fc-empty-row">${folder ? 'Arraste poderes para cá ou use a seta → na linha deles.' : 'Nada aqui.'}</li>`}</ul>
  </section>`;
}

/* ---------------------------------------------------------------------- */
/*  Blocos                                                                */
/* ---------------------------------------------------------------------- */

const sectionWrap = (id, body, { title = true, extra = '' } = {}) =>
  `<section class="t20tk-fc-block" data-fc-block="${id}">${title ? `<h3 class="t20tk-fc-eyebrow">${escapeHtml(blockLabel(id))}${extra}</h3>` : ''}${body}</section>`;

function atributosHTML(data, ctx) {
  if (ctx.editMode) return `<div class="t20tk-fc-legacy">${ctx.partial('tormenta20.abilities')}</div>`;
  const cards = Object.entries(data.system?.atributos ?? {}).map(([k, a]) =>
    `<button type="button" class="t20tk-fc-attr" data-fc="attr" data-key="${k}" data-tooltip="Rolar ${ATTR_NAME[k] ?? k.toUpperCase()}">${sr('Rolar ')}<b>${sign(a?.value)}</b><span>${ATTR_ABBR[k] ?? k.toUpperCase()}</span></button>`).join('');
  return `<div class="t20tk-fc-attrs">${cards}</div>`;
}

function skillRows(skills, onlyTrained) {
  return skills.filter(s => s.exibir !== false && (!onlyTrained || s.treinado)).map(s =>
    `<li class="t20tk-fc-skill${s.treinado ? ' is-trained' : ''}" data-fc="skill" data-key="${escapeHtml(s.key)}" role="button" tabindex="0" data-tooltip="Rolar ${escapeHtml(s.label)}">
      <span class="t20tk-fc-dot" aria-hidden="true"></span><span class="t20tk-fc-skill-name">${sr('Rolar ')}${escapeHtml(s.label)}${sr(s.treinado ? ', treinada' : '')}</span><b>${sign(s.value)}</b>
    </li>`).join('');
}

function periciasHTML(data, ctx, asTab) {
  if (ctx.editMode) return `<div class="t20tk-fc-legacy">${ctx.partial('tormenta20.list-skills')}</div>`;
  const all = Array.isArray(data.skills) ? data.skills : [];
  const only = !asTab && !ctx.showAllSkills;
  const rows = skillRows(all, only);
  const toggle = asTab ? '' : `<button type="button" class="t20tk-fc-link" data-fc="all-skills">${only ? 'Ver todas' : 'Só treinadas'}</button>`;
  return `<ul class="t20tk-fc-skills">${rows || '<li class="t20tk-fc-empty-row">Nenhuma perícia treinada.</li>'}</ul>${toggle}`;
}

function favoritosHTML(data, ctx) {
  const items = (data.items ?? []).filter(i => i.flags?.tormenta20?.favorito && !['classe', 'race'].includes(i.type));
  if (!items.length) return '<p class="t20tk-fc-empty">Marque ☆ em poderes, magias ou itens para vê-los aqui.</p>';
  return `<ul class="item-list t20tk-fc-rows t20tk-fc-card">${items.map(i => rowHTML(i, { ...ctx, actionChip: true })).join('')}</ul>`;
}

function poderesHTML(data, ctx) {
  const powers = data.actor?.poderes ?? [];
  const g = ctx.layout.grouping;
  const seg = GROUPINGS.map(x => `<button type="button" class="t20tk-fc-seg" data-fc="group" data-value="${x.id}" aria-pressed="${x.id === g}">${x.label}</button>`).join('');
  const groups = groupPowers(powers, g, { level: ctx.level, typeLabel: ctx.typeLabel, folder: ctx.folder, folders: ctx.layout.folders });
  const body = groups.length
    ? groups.map(gr => groupHTML(gr, gr.items.map(p => rowHTML(p, { ...ctx, folderMove: g === 'pastas' })).join(''), { collapsed: ctx.collapsed.has(`p:${gr.id}`), folder: g === 'pastas', folderTools: g === 'pastas' && ctx.owner })).join('')
    : '<p class="t20tk-fc-empty">Nenhum poder na ficha.</p>';
  const folderTools = g === 'pastas' && ctx.owner
    ? `<button type="button" class="t20tk-fc-btn" data-fc="new-folder">${ico('plus')}Pasta</button>` : '';
  const dupes = ctx.owner && ctx.duplicates
    ? `<div class="t20tk-fc-dupes" role="status">${ico('alert')}<span>${plural(ctx.duplicates, 'item aparece repetido', 'itens aparecem repetidos')} nesta ficha (poderes, magias ou classe).</span><button type="button" class="t20tk-fc-btn" data-fc="dedupe">Remover cópias</button></div>` : '';
  return `${dupes}<div class="t20tk-fc-toolbar">
      <span class="t20tk-fc-label">Agrupar por</span><div class="t20tk-fc-segs" role="group" aria-label="Agrupar poderes">${seg}</div>
      <span class="t20tk-fc-spacer"></span>${folderTools}
      <label class="t20tk-fc-filter">${ico('search')}<input type="search" data-fc="filter" placeholder="Filtrar poderes…" aria-label="Filtrar poderes" value="${escapeHtml(ctx.filter)}"></label>
    </div>
    <div class="t20tk-fc-groups t20tk-fc-card">${body}</div>
    ${g === 'pastas' ? '<p class="t20tk-fc-hint">Para trocar um poder de pasta, arraste pelo ⋮⋮ ou use a seta → na linha dele.</p>' : ''}`;
}

function magiasHTML(data, ctx) {
  if (ctx.editMode) return `<div class="t20tk-fc-legacy">${ctx.partial('tormenta20.list-spells')}</div>`;
  const circles = data.actor?.magias ?? {};
  const groups = Object.entries(circles).filter(([, c]) => c?.spells?.length)
    .map(([n, c]) => ({ id: `c${n}`, label: `${n}º círculo · ${c.custo} PM`, items: c.spells }));
  if (!groups.length) return '<div class="t20tk-fc-card t20tk-fc-emptycard"><p>Nenhuma magia conhecida.</p><small>Use ✎ Editar para adicionar magias à mão.</small></div>';
  return `<div class="t20tk-fc-groups t20tk-fc-card">${groups.map(gr => groupHTML(gr, gr.items.map(m => rowHTML(m, { ...ctx, actionChip: true })).join(''), { collapsed: ctx.collapsed.has(`m:${gr.id}`) })).join('')}</div>`;
}

const legacy = (html, cls = '') => `<div class="t20tk-fc-legacy ${cls}">${html}</div>`;

/** Corpo de um bloco. `asTab` = o bloco é a própria aba. */
export function blockHTML(id, data, ctx, asTab) {
  switch (id) {
    case 'atributos': return sectionWrap(id, atributosHTML(data, ctx));
    case 'pericias': return sectionWrap(id, periciasHTML(data, ctx, asTab));
    case 'favoritos': return sectionWrap(id, favoritosHTML(data, ctx));
    case 'poderes': return sectionWrap(id, poderesHTML(data, ctx), { title: !asTab });
    case 'magias': return sectionWrap(id, magiasHTML(data, ctx), { title: !asTab });
    case 'inventario': return sectionWrap(id, legacy(ctx.partial('tormenta20.list-inventory'), 'inventory'), { title: !asTab });
    case 'proficiencias': return sectionWrap(id, legacy(ctx.partial('tormenta20.traits'), 'traits'));
    case 'diario': return sectionWrap(id, legacy(ctx.partial('tormenta20.journal'), 'journal flexrow'), { title: !asTab });
    case 'efeitos': return sectionWrap(id, legacy(`${ctx.partial('tormenta20.active-effects')}${ctx.partial('tormenta20.modifiers')}`, 'effects'), { title: !asTab });
    default: return '';
  }
}

/* ---------------------------------------------------------------------- */
/*  Painel Personalizar                                                   */
/* ---------------------------------------------------------------------- */

export function panelHTML(layout, { presets = [], preset = 'rubro', mode = 'foundry', open = false } = {}) {
  const swatches = presets.map(p => `<button type="button" class="t20tk-fc-swatch" data-fc="preset" data-t20-preset="${p.id}" aria-pressed="${p.id === preset}" title="${escapeHtml(p.label)}">
      <span style="background:${p.swatch[0]}"></span><small>${escapeHtml(p.label)}</small></button>`).join('');
  const more = `<button type="button" class="t20tk-fc-swatch is-more" data-fc="appearance" title="Mais paletas (aventuras)"><span>…</span><small>Mais</small></button>`;
  const modes = [['foundry', 'Seguir o Foundry'], ['light', 'Claro'], ['dark', 'Escuro']]
    .map(([v, l]) => `<button type="button" class="t20tk-fc-seg" data-fc="mode" data-t20-mode="${v}" aria-pressed="${v === mode}">${l}</button>`).join('');
  const last = layout.blocks.length - 1;
  const rows = layout.blocks.map((b, i) => {
    const hosts = hostChoices(layout, b.id).map(h => `<option value="${h.id}"${h.id === b.host ? ' selected' : ''}>em ${escapeHtml(h.label)}</option>`).join('');
    return `<li class="t20tk-fc-lrow" draggable="true" data-fc-lblock="${b.id}">
      <span class="t20tk-fc-grip" aria-hidden="true">⋮⋮</span><span class="t20tk-fc-lname">${escapeHtml(blockLabel(b.id))}</span>
      <span class="t20tk-fc-move">
        <button type="button" class="t20tk-fc-icon-btn" data-fc="block-up" aria-label="Subir ${escapeHtml(blockLabel(b.id))}" data-tooltip="Subir"${i === 0 ? ' aria-disabled="true"' : ''}>${ico('up')}</button>
        <button type="button" class="t20tk-fc-icon-btn is-down" data-fc="block-down" aria-label="Descer ${escapeHtml(blockLabel(b.id))}" data-tooltip="Descer"${i === last ? ' aria-disabled="true"' : ''}>${ico('up')}</button>
      </span>
      <span class="t20tk-fc-segs" role="group" aria-label="${escapeHtml(blockLabel(b.id))} como">
        <button type="button" class="t20tk-fc-seg" data-fc="block-mode" data-value="aba" aria-pressed="${b.mode === 'aba'}">Aba</button>
        <button type="button" class="t20tk-fc-seg" data-fc="block-mode" data-value="secao" aria-pressed="${b.mode === 'secao'}">Seção</button>
      </span>
      ${b.mode === 'secao' ? `<select class="t20tk-fc-host" data-fc="block-host" aria-label="Aba de ${escapeHtml(blockLabel(b.id))}">${hosts}</select>` : ''}
    </li>`;
  }).join('');
  const dens = DENSITIES.map(d => `<button type="button" class="t20tk-fc-seg" data-fc="density" data-value="${d.id}" aria-pressed="${d.id === layout.density}">${d.label}</button>`).join('');
  return `<aside class="t20tk-fc-panel" role="dialog" aria-label="Personalizar ficha"${open ? '' : ' hidden'}>
    <div class="t20tk-fc-panel-head"><h2 tabindex="-1">Personalizar ficha</h2><button type="button" class="t20tk-fc-x" data-fc="panel-close" aria-label="Fechar Personalizar" data-tooltip="Fechar (Esc)">✕</button></div>
    <h4>Paleta</h4><p class="t20tk-fc-panel-hint">Vale para a ficha e para todas as janelas do Toolkit.</p>
    <div class="t20tk-fc-swatches">${swatches}${more}</div>
    <h4>Modo</h4><div class="t20tk-fc-segs" role="group" aria-label="Modo">${modes}</div>
    <h4>Layout</h4><p class="t20tk-fc-panel-hint">Arraste pelo ⋮⋮ ou use as setas para reordenar. Cada bloco pode ser uma aba própria ou uma seção dentro de outra aba.</p>
    <ul class="t20tk-fc-layout">${rows}</ul>
    <h4>Densidade</h4><div class="t20tk-fc-segs" role="group" aria-label="Densidade">${dens}</div>
    <div class="t20tk-fc-panel-foot">
      <button type="button" class="t20tk-fc-btn" data-fc="layout-reset">Restaurar padrão</button>
      <button type="button" class="t20tk-fc-btn is-primary" data-fc="layout-model">Salvar como modelo</button>
    </div>
  </aside>`;
}

/* ---------------------------------------------------------------------- */
/*  Ficha inteira                                                         */
/* ---------------------------------------------------------------------- */

/**
 * `ctx`: { layout, theme, preset, owner, editable, editMode, partial(name), level(item), typeLabel(t), folder(item),
 *          collapsed:Set, filter, showAllSkills, panel:{presets, preset, mode, open} }
 */
export function fichaHTML(data, ctx) {
  const tabs = layoutTabs(ctx.layout);
  // FA1: abas no padrão de abas do WAI-ARIA (só a ativa entra no Tab; setas trocam). ficha-sheet.js acerta
  // aria-selected e tabindex quando o Foundry troca a aba.
  const nav = tabs.map((t, i) => `<a class="item t20tk-fc-tab" data-tab="${t.id}" data-group="primary" role="tab" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${escapeHtml(t.label)}</a>`).join('');
  const panes = tabs.map(t => {
    const own = t.id === 'resumo' ? [] : [t.id];
    const own0 = own.map(id => blockHTML(id, data, ctx, true)).join('');
    const rest = t.sections.filter(id => !own.includes(id)).map(id => blockHTML(id, data, ctx, false)).join('');
    const cls = t.id === 'resumo' ? 't20tk-fc-columns' : 't20tk-fc-stack';
    return `<div class="tab t20tk-fc-pane" data-group="primary" data-tab="${t.id}" role="tabpanel" aria-label="${escapeHtml(t.label)}">${own0}${rest ? `<div class="${cls}">${rest}</div>` : ''}${!own0 && !rest ? '<p class="t20tk-fc-empty">Aba vazia. Mova blocos para cá no Personalizar.</p>' : ''}</div>`;
  }).join('');
  const editBtn = ctx.editable
    ? `<button type="button" class="t20tk-fc-btn t20tk-fc-edit" data-fc="edit" aria-pressed="${!!ctx.editMode}" data-tooltip="Editar valores da ficha (nome, atributos, recursos, perícias e magias)"><span aria-hidden="true">✎</span> ${ctx.editMode ? 'Concluir' : 'Editar'}</button>` : '';
  const editHeader = ctx.editMode ? `<div class="t20tk-fc-legacy t20tk-fc-editheader">${ctx.partial('tormenta20.sheet-header-tabbed')}</div>` : '';
  const themeCls = ctx.theme === 'light' ? 'theme-light' : 'theme-dark';
  return `<form class="t20tk-ficha themed ${themeCls} is-${ctx.layout.density}${ctx.editMode ? ' is-editing' : ''}" data-theme="${ctx.theme}" data-preset="${ctx.preset}" autocomplete="off">
    ${ctx.editMode ? editHeader : headerHTML(data, { editable: ctx.editable, temps: ctx.temps })}
    <nav class="t20tk-fc-tabs" data-group="primary"><div class="t20tk-fc-tablist" role="tablist" aria-label="Abas da ficha">${nav}</div><span class="t20tk-fc-spacer"></span>${editBtn}</nav>
    <section class="t20tk-fc-body">${panes}</section>
    ${panelHTML(ctx.layout, ctx.panel)}
  </form>`;
}

export { FICHA_BLOCKS, NO_FOLDER };
