/**
 * HTML da ficha modular. Recebe os dados que a ficha de abas do sistema já prepara (getData) e o layout;
 * as partes que precisam de todos os controles do sistema (inventário, diário, efeitos e o modo de edição)
 * entram como as partes do próprio sistema, por `partial(nome)`.
 */
import { defenseOf, escapeHtml, SPELL_SCHOOLS } from '../core/t20.js';
import { icon as ico } from '../core/util.js';
import { plural } from '../ui/components.js';
import { clockRing } from '../ui/relogio.js';
import { HEADER_CHOICES, headerBgHTML } from '../ui/cabecalho.js';
import {
  layoutTabs, blockLabel, FICHA_BLOCKS, GROUPINGS, DENSITIES, hostChoices, groupPowers, powerAction, isActive,
  powerCost, shortDescription, barPct, hpTone, SKILL_VIEWS, skillsByAttr, ACTION_GROUPS, NO_FOLDER, sideBlocks, spellCasting, usesBadge, usesNote
} from './ficha-rules.js';

/** HTML do texto do item (já enriquecido pelo sistema no getData) limpo pelo Foundry: tira scripts e eventos (onerror…). */
export const safeHtml = html => {
  const clean = globalThis.foundry?.utils?.cleanHTML;
  return typeof clean === "function" ? clean(String(html ?? "")) : escapeHtml(html);
};

const sign = n => { const v = Number(n) || 0; return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0'; };
const ATTR_ABBR = { for: 'FOR', des: 'DES', con: 'CON', int: 'INT', sab: 'SAB', car: 'CAR' };
const ATTR_NAME = { for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma' };
/** Texto só para leitor de tela (some da tela, fica no nome do controle). */
const sr = text => text ? `<span class="t20tk-fc-sr">${text}</span>` : '';
const SPELL_COST = { 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 };

/* ---------------------------------------------------------------------- */
/*  Cabeçalho e painel lateral (Figma "Painel lateral da ficha" 306:1970)  */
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

/** Dano e cura rápidos (Figma Proposta 11/12, melhoria 5): campo "−7 ou +5" e os dois botões sob a barra. */
const QUICK = { pv: ['Dano', 'Cura', 'Mudança em PV'], pm: ['Gastar', 'Recuperar', 'Mudança em PM'] };
function quickHTML(key) {
  const [down, up, what] = QUICK[key];
  return `<div class="t20tk-fc-quick" role="group" aria-label="${what}">
      <input type="text" inputmode="numeric" class="t20tk-fc-quick-input" data-fc-quick="${key}" placeholder="−7 ou +5" aria-label="${what} (ex.: 7 ou +5)" autocomplete="off">
      <button type="button" class="t20tk-fc-btn" data-fc="quick" data-key="${key}" data-dir="-1">${down}</button>
      <button type="button" class="t20tk-fc-btn" data-fc="quick" data-key="${key}" data-dir="1">${up}</button>
    </div>`;
}

/**
 * Barra PV/PM: o número atual é o maior da ficha, porque é o mais lido na mesa. O máximo fica menor, os temporários
 * num selo e também na barra, depois dos PV ou PM atuais.
 */
function bar(label, key, res = {}, editable, temps = null, quick = false) {
  const value = Number(res.value) || 0, max = Number(res.max) || 0;
  const temp = Number(res.temp) || 0;
  const input = editable
    ? `<input class="t20tk-fc-res-input" type="number" data-dtype="Number" name="system.attributes.${key}.value" value="${value}" aria-label="${label} atuais">`
    : `<b>${value}</b>`;
  return `<div class="t20tk-fc-bar" data-res="${key}"${key === 'pv' ? ` data-tone="${hpTone(value, max)}"` : ''}>
    <div class="t20tk-fc-bar-top"><span>${label}</span><span class="t20tk-fc-bar-val">${input}<span class="t20tk-fc-bar-max">/ ${max}</span>${tempHTML(label, key, temp, temps?.[key] ?? [], !!temps?.clearable)}</span></div>
    <div class="t20tk-fc-bar-track"><span style="width:${barPct(value, max)}%"></span>${temp > 0 ? `<span class="is-temp" style="width:${Math.min(100 - barPct(value, max), Math.max(2, barPct(temp, max)))}%"></span>` : ''}</div>
    ${quick ? quickHTML(key) : ''}
  </div>`;
}

/** Número (Figma "Número DEFESA"): valor grande e rótulo em caixa alta; no celular vira "DEF 22" numa linha. */
const stat = (value, label, short = label, cls = '') =>
  `<div class="t20tk-fc-stat${cls ? ` ${cls}` : ''}"><b>${escapeHtml(value)}</b><span><span class="t20tk-fc-stat-long">${label}</span><span class="t20tk-fc-stat-short" aria-hidden="true">${short}</span></span></div>`;

/** Resistências logo abaixo da Defesa: são roladas no turno dos outros, então ficam à mão com treino ou sem. */
const SAVES = Object.freeze([['fort', 'Fortitude', 'Fort'], ['refl', 'Reflexos', 'Refl'], ['vont', 'Vontade', 'Vont']]);
const isSave = s => SAVES.some(([key]) => key === s.key);
function savesHTML(skills) {
  const tiles = SAVES.map(([key, name, short]) => {
    const s = (Array.isArray(skills) ? skills : []).find(x => x.key === key);
    return s ? `<button type="button" class="t20tk-fc-save${s.treinado ? ' is-trained' : ''}" data-fc="skill" data-key="${key}" data-tooltip="Rolar ${name}${s.treinado ? ' (treinada)' : ''}">${sr('Rolar ')}<span class="t20tk-fc-dot" aria-hidden="true"></span><span aria-hidden="true">${short}</span>${sr(name)}<b>${sign(s.value)}</b></button>` : '';
  }).join('');
  return tiles ? `<div class="t20tk-fc-saves" role="group" aria-label="Resistências">${tiles}</div>` : '';
}

/**
 * Condições no painel (Figma Proposta 11/12, melhoria 1): selo com nome, duração e × para tirar; contorno de aviso
 * para as ruins (condições do sistema) e de sucesso para as boas (efeitos temporários, como Bênção).
 * `conds`: { list: [{ id, kind: 'status'|'effect', name, dur, good }], canEdit }.
 */
function condsHTML(conds) {
  if (!conds) return '';
  const list = conds.list ?? [];
  const chips = list.map(c => {
    const name = escapeHtml(c.name);
    const x = conds.canEdit
      ? `<button type="button" class="t20tk-fc-cond-x" data-fc="cond-remove" data-key="${escapeHtml(c.id)}" data-kind="${c.kind}" aria-label="Tirar ${name}" data-tooltip="Tirar">${ico('x')}</button>` : '';
    return `<li class="t20tk-fc-cond ${c.good ? 'is-good' : 'is-bad'}">${c.clock ? clockRing(c.clock) : ico('clock')}<b>${name}</b>${c.dur ? `<span class="t20tk-fc-cond-dur"> · ${escapeHtml(c.dur)}</span>` : ''}${x}</li>`;
  }).join('');
  const add = conds.canEdit ? '<button type="button" class="t20tk-fc-btn t20tk-fc-cond-add" data-fc="cond-add">+ Condição</button>' : '';
  const empty = !list.length ? '<p class="t20tk-fc-empty">Nenhuma condição.</p>' : '';
  return `<section class="t20tk-fc-conds" aria-label="Condições">${sectionHead('Condições', { count: list.length || null })}${chips ? `<ul class="t20tk-fc-cond-list">${chips}</ul>` : empty}${add}</section>`;
}

/** "Último: −7 PV (45 → 38) Desfazer" sob as barras. */
const lastHTML = last => last
  ? `<p class="t20tk-fc-last" role="status">Último: ${escapeHtml(last)} <button type="button" class="t20tk-fc-link" data-fc="quick-undo">Desfazer</button></p>` : '';

export function headerHTML(data, { editable = false, temps = null, quick = false, last = null, conds = null } = {}) {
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
    <div class="t20tk-fc-ident">
      ${avatar}
      <div class="t20tk-fc-id">
        <h1 class="t20tk-fc-name">${escapeHtml(a.name)}</h1>
        <p class="t20tk-fc-sub">${subtitle(data) || '&nbsp;'}</p>
      </div>
    </div>
    <div class="t20tk-fc-bars">${bar('PV', 'pv', at.pv, editable, temps, quick)}${bar('PM', 'pm', at.pm, editable, temps, quick)}${quick ? lastHTML(last) : ''}</div>
    ${condsHTML(conds)}
    <div class="t20tk-fc-stats">${stat(defenseOf({ system: { attributes: at } }) ?? '—', 'Defesa', 'Def', 'is-key')}${stat(walk, 'Desloc.')}${stat(at.nivel?.value ?? '—', 'Nível')}</div>
    ${savesHTML(data.skills)}
  </header>`;
}

/**
 * Título de seção (Figma "Cabeçalho de grupo" 11:17, padrão sectionHead): marcador, nome em Cinzel, linha e
 * contador. `toggle` = o título é o botão de recolher (listas de poderes e magias).
 */
function sectionHead(title, { count = null, toggle = false, collapsed = false, tools = '', tag = 'h3' } = {}) {
  const inner = `<span class="t20tk-fc-caret" aria-hidden="true">▾</span><span class="t20tk-fc-head-title">${title}</span>`;
  const label = toggle
    ? `<button type="button" class="t20tk-fc-group-head" data-fc="collapse" aria-expanded="${!collapsed}">${inner}</button>`
    : inner;
  const n = count === null || count === undefined ? '' : `<span class="t20tk-fc-count">${count}</span>`;
  return `<${tag} class="t20tk-fc-head">${label}<span class="t20tk-fc-head-line" aria-hidden="true"></span>${n}${tools}</${tag}>`;
}

/* ---------------------------------------------------------------------- */
/*  Linhas de poder, magia e item (Figma "Linha de poder" 261:1170)       */
/* ---------------------------------------------------------------------- */

const chip = (text, cls = '') => `<span class="t20tk-fc-chip ${cls}">${escapeHtml(text)}</span>`;
const actionLabel = item => ACTION_GROUPS.find(a => a.id === powerAction(item))?.label ?? '';

/** Ícone do item (Figma "Linha de poder" → "Ícone do item"): a imagem do próprio item; sem imagem, a inicial. */
function thumbHTML(item) {
  const img = item.img && !/mystery-man/.test(item.img) ? item.img : '';
  return img
    ? `<img class="t20tk-fc-thumb" src="${escapeHtml(img)}" alt="" loading="lazy" draggable="false">`
    : `<span class="t20tk-fc-thumb is-empty" aria-hidden="true">${escapeHtml(String(item.name ?? '?').trim().charAt(0).toUpperCase())}</span>`;
}

/** Custo da magia sem aprimoramentos: o do sistema (ativacao.custo + modificador), senão a tabela por círculo. */
function spellBase(item, ctx = {}) {
  const plan = ctx.spell?.(item);
  if (plan && Number.isFinite(plan.base)) return plan.truque && !plan.base ? 0 : plan.base;
  const c = Number(item.system?.circulo) || 1;
  return SPELL_COST[c] ?? c;
}

/** Texto do botão de lançar: o total com os aprimoramentos escolhidos. */
function castText(item, ctx = {}) {
  const plan = ctx.spell?.(item);
  if (!plan) return `${spellBase(item, ctx)} PM`;
  return plan.truque ? 'Truque' : `${plan.total} PM`;
}

/**
 * Aprimoramentos da magia (Figma Aba=Magias, melhoria 3): "Aprimoramento: texto [− ×1 +] +2 PM". Os que estão em
 * ×0 só aparecem com a linha aberta (clique no nome); no limite por magia o + apaga e o aviso explica.
 */
function upgradesHTML(item, ctx) {
  const plan = ctx.spell?.(item);
  if (!plan?.upgrades?.length) return '';
  const rows = plan.upgrades.map(u => {
    const name = escapeHtml(u.name);
    const n = Number(u.cost);
    const cost = u.truque ? 'Truque' : Number.isFinite(n) && n ? `${n > 0 ? '+' : '−'}${Math.abs(n * Math.max(1, u.qty))} PM` : '';
    const plus = u.add ? '' : ` aria-disabled="true" data-tooltip="${u.max ? 'Não se repete' : 'Passaria do limite de PM por magia'}"`;
    return `<li class="t20tk-fc-upg${u.qty ? ' is-on' : ''}" data-upg="${escapeHtml(u.id)}">
        <span class="t20tk-fc-upg-name">Aprimoramento: ${name}</span>
        <span class="t20tk-fc-stepper" role="group" aria-label="Vezes: ${name}">
          <button type="button" class="t20tk-fc-step" data-fc="upg" data-dir="-1" aria-label="Menos ${name}"${u.qty ? '' : ' aria-disabled="true"'}>${ico('minus')}</button>
          <output aria-live="polite">×${u.qty}</output>
          <button type="button" class="t20tk-fc-step" data-fc="upg" data-dir="1" aria-label="Mais ${name}"${plus}>${ico('plus')}</button>
        </span>
        ${cost ? `<span class="t20tk-fc-upg-cost">${cost}</span>` : ''}
      </li>`;
  }).join('');
  const note = plan.note ? `<p class="t20tk-fc-upg-note" role="status">${ico('alert')}${escapeHtml(plan.note)}</p>` : '';
  return `<ul class="t20tk-fc-upgs">${rows}</ul>${note}`;
}

/** Custo e meta da linha 1: selo de custo e "Tipo · Ação · Nv N" em texto pequeno. */
function rowMeta(item, ctx) {
  const { levelTag = () => null, typeLabel = t => t, actionChip = false } = ctx;
  const meta = [];
  let cost = '';
  if (item.type === 'poder') {
    const c = powerCost(item);
    cost = c ? chip(`${c} PM`, 'is-cost') : '';
    const u = ctx.uses?.(item);
    if (u) cost += `<span class="t20tk-fc-chip is-uses${u.left > 0 ? '' : ' is-spent'}" data-tooltip="Usos: ${escapeHtml(u.text ?? '')}">${ico('clock')}${escapeHtml(usesBadge(u))}</span>`;
    meta.push(typeLabel(item.system?.tipo || 'geral'));
    if (actionChip) meta.push(actionLabel(item));
  } else if (item.type === 'magia') {
    cost = chip(`${spellBase(item, ctx)} PM`, 'is-cost');
    const school = SPELL_SCHOOLS[item.system?.escola];
    if (school) meta.push(school);
    meta.push(actionLabel(item));
    const n = ctx.spell?.(item)?.upgrades?.length ?? 0;
    if (n) meta.push(plural(n, 'aprimoramento', 'aprimoramentos'));
  } else {
    if (Number(item.system?.qtd) > 1) meta.push(`×${item.system.qtd}`);
    meta.push(item.type === 'arma' ? 'Arma' : 'Item');
  }
  const tag = levelTag(item);
  if (tag) meta.push(tag);
  const prepared = item.type === 'magia' && item.system?.preparada && ctx.preparation ? chip('Preparada', 'is-on') : '';
  const text = meta.filter(Boolean).map(escapeHtml).join(' · ');
  return `${cost}${prepared}${text ? `<span class="t20tk-fc-meta">${text}</span>` : ''}`;
}

/** Linha da lista (poder, magia ou item favorito). `ctx` decide etiquetas e botões. */
export function rowHTML(item, ctx = {}) {
  const { owner = true } = ctx;
  const fav = !!item.flags?.tormenta20?.favorito;
  const desc = item.system?.description?.value ?? '';
  const usable = item.type !== 'poder' || isActive(item);
  const name = escapeHtml(item.name);
  // Nomes acessíveis (revisão da ficha, FA4/FB5): cada botão diz de qual poder, magia ou item ele é.
  const prep = item.type === 'magia' && ctx.preparation && owner
    ? `<button type="button" class="t20tk-fc-icon-btn" data-fc="prepare" aria-pressed="${!!item.system?.preparada}" aria-label="Preparar ${name}" data-tooltip="${item.system?.preparada ? 'Despreparar' : 'Preparar'}">${ico('sun')}</button>` : '';
  // FA3: trocar de pasta sem arrastar.
  const move = ctx.folderMove && owner && item.type === 'poder'
    ? `<button type="button" class="t20tk-fc-icon-btn" data-fc="move-folder" aria-label="Mover ${name} para outra pasta" data-tooltip="Mover para outra pasta">${ico('right')}</button>` : '';
  // Magias: o botão diz o custo com os aprimoramentos escolhidos (Figma Aba=Magias, "Lançar · 5 PM").
  const spell = item.type === 'magia';
  const plan = spell ? ctx.spell?.(item) : null;
  const useText = spell ? `Lançar · ${castText(item, ctx)}` : 'Usar';
  // Usos esgotados (melhoria 2): contorno de aviso no selo, linha explicando e Usar apagado.
  const uses = item.type === 'poder' ? ctx.uses?.(item) : null;
  const spent = !!uses && uses.left <= 0;
  const blocked = spent && ctx.usesBlock;
  const use = owner && usable
    ? `<button type="button" class="t20tk-fc-use${plan?.picked ? ' is-primary' : ''}${spent ? ' is-spent' : ''}" data-fc="use" aria-label="${spell ? `Lançar ${name}, ${castText(item, ctx)}` : `Usar ${name}`}"${blocked ? ` aria-disabled="true" data-tooltip="${escapeHtml(usesNote(uses))}"` : ''}>${useText}</button>`
    : '<span class="t20tk-fc-use-gap"></span>';
  const note = spent ? `<p class="t20tk-fc-row-note">${escapeHtml(usesNote(uses))}</p>` : '';
  const open = !!ctx.open?.has?.(item._id);
  // Quem prepara magias só lança as preparadas: as outras ficam apagadas na lista.
  const idle = spell && ctx.preparation && !item.system?.preparada;
  const quiet = item.type === 'poder' && !usable && !powerCost(item);
  return `<li class="item t20tk-fc-row${open ? ' is-open' : ''}${spent ? ' is-spent' : ''}${idle ? ' is-idle' : ''}${quiet ? ' is-passive' : ''}" data-item-id="${escapeHtml(item._id)}" data-fc-name="${escapeHtml(`${item.name} ${(spell && SPELL_SCHOOLS[item.system?.escola]) || ''}`.trim().toLowerCase())}">
    <span class="t20tk-fc-grip" aria-hidden="true">⋮⋮</span>
    ${thumbHTML(item)}
    <div class="t20tk-fc-row-main">
      <div class="t20tk-fc-row-line"><button type="button" class="t20tk-fc-row-name" data-fc="summary" aria-expanded="${open}">${name}</button><span class="t20tk-fc-chips">${rowMeta(item, ctx)}</span></div>
      ${desc ? `<p class="t20tk-fc-row-desc">${escapeHtml(shortDescription(desc))}</p>` : ''}
      ${note}${spell && owner ? upgradesHTML(item, ctx) : ''}
      <div class="t20tk-fc-row-full"${open ? '' : ' hidden'}>${safeHtml(desc)}</div>
    </div>
    ${prep}${move}
    ${use}
    ${owner ? `<button type="button" class="t20tk-fc-fav" data-fc="fav" aria-pressed="${fav}" data-tooltip="${fav ? 'Tirar dos favoritos' : 'Favoritar'}" aria-label="Favoritar ${name}">${fav ? '★' : '☆'}</button>` : ''}
  </li>`;
}

/** Grupo da lista (Figma Lista de poderes 17:991): título solto + "Cartão do grupo" com as linhas. */
function groupHTML(group, rows, { collapsed = false, folder = false, folderTools = false } = {}) {
  const name = escapeHtml(group.label);
  const tools = folderTools && group.id !== NO_FOLDER
    ? `<span class="t20tk-fc-group-tools">
        <button type="button" class="t20tk-fc-icon-btn" data-fc="rename-folder" data-tooltip="Renomear pasta" aria-label="Renomear a pasta ${name}">${ico('pencil')}</button>
        <button type="button" class="t20tk-fc-icon-btn" data-fc="delete-folder" data-tooltip="Apagar pasta" aria-label="Apagar a pasta ${name}">${ico('trash')}</button>
      </span>` : '';
  return `<section class="t20tk-fc-group${collapsed ? ' is-collapsed' : ''}" data-fc-group="${escapeHtml(group.id)}"${folder ? ` data-fc-folder="${escapeHtml(group.id)}"` : ''}>
    <div class="t20tk-fc-group-bar">${sectionHead(name, { count: group.items.length, toggle: true, collapsed, tools, tag: 'div' })}</div>
    <ul class="item-list t20tk-fc-rows">${rows || `<li class="t20tk-fc-empty-row">${folder ? 'Arraste poderes para cá ou use a seta → na linha deles.' : 'Nada aqui.'}</li>`}</ul>
  </section>`;
}

/* ---------------------------------------------------------------------- */
/*  Blocos                                                                */
/* ---------------------------------------------------------------------- */

const sectionWrap = (id, body, { title = true, label = blockLabel(id), count = null, dup = false } = {}) =>
  `<section class="t20tk-fc-block" data-fc-block="${id}"${dup ? ' data-fc-dup' : ''}>${title ? sectionHead(escapeHtml(label), { count }) : ''}${body}</section>`;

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

const skillsOnlyTrained = (ctx, asTab) => !asTab && !ctx.showAllSkills;

const ATTR_ICO = { for: 'str', des: 'dex', con: 'heart', int: 'int', sab: 'eye', car: 'sun' };

/** Perícias agrupadas pelo atributo (Figma 528:10245): a caixa do atributo rola o atributo, cada perícia rola o teste. */
function skillGroupsHTML(data, skills) {
  const chipOf = s => {
    const name = escapeHtml(s.label), inner = `${s.locked ? ico('lock') : '<span class="t20tk-fc-dot" aria-hidden="true"></span>'}<span class="t20tk-fc-skill-name">${name}</span><b>${s.locked ? '—' : sign(s.value)}</b>`;
    return s.locked
      ? `<li class="t20tk-fc-skill is-locked" data-tooltip="Só com treino">${inner}${sr(', só com treino')}</li>`
      : `<li class="t20tk-fc-skill${s.treinado ? ' is-trained' : ''}" data-fc="skill" data-key="${escapeHtml(s.key)}" role="button" tabindex="0" data-tooltip="Rolar ${name}">${inner}${sr(s.treinado ? ', treinada' : '')}</li>`;
  };
  const rows = skillsByAttr(skills).map(g => `<section class="t20tk-fc-skillgroup" aria-label="${ATTR_NAME[g.id]}">
      <button type="button" class="t20tk-fc-attr" data-fc="attr" data-key="${g.id}" data-tooltip="Rolar ${ATTR_NAME[g.id]}">${ico(ATTR_ICO[g.id])}${sr('Rolar ')}<b>${sign(data.system?.atributos?.[g.id]?.value)}</b><span>${ATTR_ABBR[g.id]}</span></button>
      <ul>${g.skills.map(chipOf).join('')}</ul></section>`).join('');
  return `<p class="t20tk-fc-legend"><span><i class="t20tk-fc-dot is-on"></i>treinada</span><span><i class="t20tk-fc-dot"></i>não treinada</span><span>${ico('lock')}só com treino</span></p>
    <div class="t20tk-fc-skillgroups">${rows}</div><p class="t20tk-fc-panel-hint">O traço marca perícia que só funciona com treino. Tocar no atributo rola o teste dele.</p>`;
}

function periciasHTML(data, ctx, asTab) {
  if (ctx.editMode) return `<div class="t20tk-fc-legacy">${ctx.partial('tormenta20.list-skills')}</div>`;
  const all = Array.isArray(data.skills) ? data.skills : [];
  if (asTab && ctx.layout?.skills === 'atributo') return skillGroupsHTML(data, all.filter(s => s.exibir !== false));
  const only = skillsOnlyTrained(ctx, asTab);
  // As resistências já estão no cabeçalho, junto da Defesa: a lista curta não as repete.
  const rows = skillRows(only ? all.filter(s => !isSave(s)) : all, only);
  const toggle = asTab ? '' : `<button type="button" class="t20tk-fc-link" data-fc="all-skills">${only ? 'Ver todas' : 'Só treinadas'}</button>`;
  return `<ul class="t20tk-fc-skills">${rows || `<li class="t20tk-fc-empty-row">${all.some(s => s.treinado) ? 'Só as resistências, junto da Defesa.' : 'Nenhuma perícia treinada.'}</li>`}</ul>${toggle}`;
}

const favItems = data => (data.items ?? []).filter(i => i.flags?.tormenta20?.favorito && !['classe', 'race'].includes(i.type));

/** Favoritos (Figma "Favorito Golpe Pessoal"): linha curta com nome, custo e Usar; passivo sem custo diz "Passivo". */
function favoritosHTML(data, ctx) {
  const items = favItems(data);
  if (!items.length) return '<p class="t20tk-fc-empty">Marque ☆ em poderes, magias ou itens para vê-los aqui.</p>';
  const rows = items.map(i => {
    const name = escapeHtml(i.name);
    const active = i.type !== 'poder' || isActive(i);
    const c = i.type === 'magia' ? spellBase(i, ctx) : i.type === 'poder' ? powerCost(i) : 0;
    const right = !active ? (c ? `<span class="t20tk-fc-fav-cost">${c} PM</span>` : '<span class="t20tk-fc-fav-note">Passivo</span>')
      : `${c ? `<span class="t20tk-fc-fav-cost">${c} PM</span>` : ''}${ctx.owner !== false ? `<button type="button" class="t20tk-fc-use" data-fc="use" aria-label="${i.type === 'magia' ? 'Lançar' : 'Usar'} ${name}">${i.type === 'magia' ? 'Lançar' : 'Usar'}</button>` : ''}`;
    return `<li class="item t20tk-fc-favrow" data-item-id="${escapeHtml(i._id)}"><span class="t20tk-fc-favrow-name">${name}</span>${right}</li>`;
  }).join('');
  return `<ul class="item-list t20tk-fc-favs">${rows}</ul>`;
}

/** Campo de busca de um bloco com lista (Poderes, Magias, Inventário) e o aviso de quando nada bate. */
const filterBox = (id, ctx, label) => `<label class="t20tk-fc-filter">${ico('search')}<input type="search" data-fc="filter" data-key="${id}" placeholder="${label}…" aria-label="${label}" value="${escapeHtml(ctx.filter?.[id] ?? '')}"></label>`;
const filterNone = text => `<p class="t20tk-fc-empty" data-fc-none hidden>${text}</p>`;
const filterBar = (id, ctx, label) => `<div class="t20tk-fc-toolbar"><span class="t20tk-fc-spacer"></span>${filterBox(id, ctx, label)}</div>`;

function poderesHTML(data, ctx) {
  const powers = data.actor?.poderes ?? [];
  const g = ctx.layout.grouping;
  const seg = GROUPINGS.map(x => `<button type="button" class="t20tk-fc-seg" data-fc="group" data-value="${x.id}" aria-pressed="${x.id === g}">${x.label}</button>`).join('');
  const groups = groupPowers(powers, g, { level: ctx.level, typeLabel: ctx.typeLabel, folder: ctx.folder, folders: ctx.layout.folders });
  const body = groups.length
    ? groups.map(gr => groupHTML(gr, gr.items.map(p => rowHTML(p, { ...ctx, actionChip: g !== 'acao', folderMove: g === 'pastas' })).join(''), { collapsed: ctx.collapsed.has(`p:${gr.id}`), folder: g === 'pastas', folderTools: g === 'pastas' && ctx.owner })).join('')
    : '<p class="t20tk-fc-empty">Nenhum poder na ficha.</p>';
  const folderTools = g === 'pastas' && ctx.owner
    ? `<button type="button" class="t20tk-fc-btn" data-fc="new-folder">${ico('plus')}Pasta</button>` : '';
  const dupes = ctx.owner && ctx.duplicates
    ? `<div class="t20tk-fc-dupes" role="status">${ico('alert')}<span>${plural(ctx.duplicates, 'item aparece repetido', 'itens aparecem repetidos')} nesta ficha (poderes, magias ou classe).</span><button type="button" class="t20tk-fc-btn" data-fc="dedupe">Remover cópias</button></div>` : '';
  return `${dupes}<div class="t20tk-fc-toolbar">
      <span class="t20tk-fc-label">Agrupar por</span><div class="t20tk-fc-segs" role="group" aria-label="Agrupar poderes">${seg}</div>
      <span class="t20tk-fc-spacer"></span>${folderTools}
      ${filterBox('poderes', ctx, 'Filtrar poderes')}
    </div>
    <div class="t20tk-fc-groups">${body}</div>
    ${filterNone('Nenhum poder com esse nome.')}
    ${g === 'pastas' ? '<p class="t20tk-fc-hint">Para trocar um poder de pasta, arraste pelo ⋮⋮ ou use a seta → na linha dele.</p>' : ''}`;
}

/** Topo da aba Magias (Figma "Conjuração"): CD de magia, atributo-chave e limite de PM por magia. */
function castingHTML(data) {
  const sys = data.system ?? {};
  const c = spellCasting({ nivel: sys.attributes?.nivel?.value, key: sys.attributes?.conjuracao, atributos: sys.atributos });
  if (!c) return '';
  return `<div class="t20tk-fc-casting">${stat(c.cd, 'CD de magia', 'CD', 'is-key')}${stat(ATTR_ABBR[c.key] ?? c.key.toUpperCase(), 'Atributo-chave', 'Atributo')}${stat(`${c.limit} PM`, 'Limite por magia', 'Limite')}</div>`;
}

function magiasHTML(data, ctx) {
  if (ctx.editMode) return `<div class="t20tk-fc-legacy">${ctx.partial('tormenta20.list-spells')}</div>`;
  const circles = data.actor?.magias ?? {};
  const groups = Object.entries(circles).filter(([, c]) => c?.spells?.length)
    .map(([n, c]) => ({ id: `c${n}`, label: `${n}º círculo`, items: c.spells }));
  if (!groups.length) return '<div class="t20tk-fc-card t20tk-fc-emptycard"><p>Nenhuma magia conhecida.</p><small>Use ✎ Editar para adicionar magias à mão.</small></div>';
  return `${castingHTML(data)}${filterBar('magias', ctx, 'Nome ou escola')}<div class="t20tk-fc-groups">${groups.map(gr => groupHTML(gr, gr.items.map(m => rowHTML(m, ctx)).join(''), { collapsed: ctx.collapsed.has(`m:${gr.id}`) })).join('')}</div>${filterNone('Nenhuma magia com esse nome ou escola.')}`;
}

const legacy = (html, cls = '') => `<div class="t20tk-fc-legacy ${cls}">${html}</div>`;

/**
 * Corpo de um bloco. `asTab` = o bloco é a própria aba. `dup` = cópia do Resumo de um bloco que também está no
 * painel lateral (o CSS mostra uma ou outra conforme a largura).
 */
export function blockHTML(id, data, ctx, asTab, { dup = false } = {}) {
  switch (id) {
    case 'atributos': return sectionWrap(id, atributosHTML(data, ctx), { dup });
    case 'pericias': {
      const only = !ctx.editMode && skillsOnlyTrained(ctx, asTab);
      const count = only ? (data.skills ?? []).filter(s => s.exibir !== false && s.treinado && !isSave(s)).length : null;
      return sectionWrap(id, periciasHTML(data, ctx, asTab), { label: only ? 'Perícias treinadas' : blockLabel(id), count, dup });
    }
    case 'favoritos': return sectionWrap(id, favoritosHTML(data, ctx), { count: favItems(data).length || null, dup });
    case 'poderes': return sectionWrap(id, poderesHTML(data, ctx), { title: !asTab });
    case 'magias': return sectionWrap(id, magiasHTML(data, ctx), { title: !asTab });
    case 'inventario': return sectionWrap(id, `${filterBar(id, ctx, 'Filtrar itens')}${legacy(ctx.partial('tormenta20.list-inventory'), 'inventory')}${filterNone('Nenhum item com esse nome.')}`, { title: !asTab });
    case 'proficiencias': return sectionWrap(id, legacy(ctx.partial('tormenta20.traits'), 'traits'));
    case 'diario': return sectionWrap(id, legacy(ctx.partial('tormenta20.journal'), 'journal flexrow'), { title: !asTab });
    case 'efeitos': return sectionWrap(id, legacy(`${ctx.partial('tormenta20.active-effects')}${ctx.partial('tormenta20.modifiers')}`, 'effects'), { title: !asTab });
    default: return '';
  }
}

/** Painel lateral (acima de 1080px) que vira cabeçalho no tablet e no celular. */
export function sideHTML(data, ctx) {
  const side = sideBlocks(ctx.layout);
  return `<aside class="t20tk-fc-side" aria-label="Personagem">
    ${headerBgHTML({ actor: ctx.headerActor, drawing: ctx.drawing, header: ctx.header })}
    ${headerHTML(data, { editable: ctx.editable, temps: ctx.temps, quick: !!ctx.quick, last: ctx.last ?? null, conds: ctx.conds ?? null })}
    ${side.ids.map(id => blockHTML(id, data, ctx, false)).join('')}
  </aside>`;
}

/* ---------------------------------------------------------------------- */
/*  Painel Personalizar                                                   */
/* ---------------------------------------------------------------------- */

export function panelHTML(layout, { presets = [], preset = 'tormenta20', mode = 'foundry', open = false, header, drawing = null, barra = false } = {}) {
  // Meio fundo, meio destaque (Figma 373:16650); `colors` já vem com o claro e o escuro.
  const half = colors => `<span style="background:linear-gradient(90deg, ${colors[0]} 50%, ${colors[1]} 50%)"></span>`;
  const swatches = presets.map(p => `<button type="button" class="t20tk-fc-swatch" data-fc="preset" data-t20-preset="${p.id}" aria-pressed="${p.id === preset}" title="${escapeHtml(p.label)}">
      ${half(p.colors)}<small>${escapeHtml(p.short)}</small></button>`).join('');
  const mine = `<div class="t20tk-fc-mine"><button type="button" class="t20tk-fc-swatch" data-fc="preset" data-t20-preset="minha" aria-pressed="${preset === 'minha'}">${half(['var(--t20-minha-bg-surface)', 'var(--t20-minha-accent)'])}<small>Minha paleta</small></button>
      <button type="button" class="t20tk-fc-btn" data-fc="palette">Montar com as minhas cores</button></div>`;
  const drawings = `<select class="t20tk-fc-host" data-fc="header-drawing" data-t20-drawing-select aria-label="Desenho do cabeçalho">${header?.imagem ? '<option value="" selected disabled hidden>A sua imagem</option>' : ''}${HEADER_CHOICES.map(c => `<option value="${c.id}"${!header?.imagem && c.id === header?.desenho ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select>`;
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
    <h4>Cor</h4><p class="t20tk-fc-panel-hint">Vale para a ficha e para todas as janelas do Toolkit.</p>
    <div class="t20tk-fc-swatches">${swatches}</div>${mine}
    <h4>Modo</h4><div class="t20tk-fc-segs" role="group" aria-label="Modo">${modes}</div>
    <h4>Cabeçalho</h4><p class="t20tk-fc-panel-hint">Siga a cor, troque o desenho ou use uma imagem sua.</p>
    <div class="t20tk-fc-hpreview">${headerBgHTML({ drawing, header })}</div>
    <div class="t20tk-fc-hpick">${drawings}<button type="button" class="t20tk-fc-btn" data-fc="header-image">Usar imagem minha</button></div>
    <h4>Layout</h4><p class="t20tk-fc-panel-hint">Arraste pelo ⋮⋮ ou use as setas para reordenar. Cada bloco pode ser uma aba própria ou uma seção dentro de outra aba.</p>
    <ul class="t20tk-fc-layout">${rows}</ul>
    <h4>Perícias</h4><p class="t20tk-fc-panel-hint">Por atributo usa uma aba só para as perícias.</p>
    <div class="t20tk-fc-segs" role="group" aria-label="Perícias">${SKILL_VIEWS.map(v => `<button type="button" class="t20tk-fc-seg" data-fc="skill-view" data-value="${v.id}" aria-pressed="${v.id === layout.skills}">${v.label}</button>`).join('')}</div>
    <h4>Barra do personagem na tela</h4><p class="t20tk-fc-panel-hint">PV, PM, resistências e oito ações, sempre à mão acima das macros.</p>
    <div class="t20tk-fc-segs" role="group" aria-label="Barra do personagem na tela">${[['0', 'Desligada'], ['1', 'Ligada']].map(([v, l]) => `<button type="button" class="t20tk-fc-seg" data-fc="hud" data-value="${v}" aria-pressed="${(v === '1') === barra}">${l}</button>`).join('')}</div>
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

const TAB_ICON = { resumo: 'user', ...Object.fromEntries(FICHA_BLOCKS.map(b => [b.id, b.icon])) };

/** Contadores das abas (Figma "Aba": ícone + nome + contador). Sem número, sem contador. */
function tabCount(id, data, ctx) {
  if (ctx.counts && id in ctx.counts) return ctx.counts[id];
  if (id === 'poderes') return (data.actor?.poderes ?? []).length;
  if (id === 'magias') return Object.values(data.actor?.magias ?? {}).reduce((n, c) => n + (c?.spells?.length ?? 0), 0);
  return 0;
}

/**
 * `ctx`: { layout, theme, preset, owner, editable, editMode, partial(name), level(item), typeLabel(t), folder(item),
 *          collapsed:Set, filter, showAllSkills, counts:{[aba]: n}, panel:{presets, preset, mode, open, header, drawing},
 *          headerActor, header, drawing (fundo do cabeçalho: ui/cabecalho.js) }
 * Direção B (Figma Ficha — Desktop 1280 11:27): painel lateral + principal. No modo Editar não há painel: o
 * cabeçalho do sistema entra em cima e os blocos do Resumo ficam na aba (os campos não podem aparecer duas vezes).
 */
export function fichaHTML(data, ctx) {
  const tabs = layoutTabs(ctx.layout);
  const withSide = !ctx.editMode;
  const side = withSide ? sideBlocks(ctx.layout) : { ids: [], only: false };
  // FA1: abas no padrão de abas do WAI-ARIA (só a ativa entra no Tab; setas trocam). ficha-sheet.js acerta
  // aria-selected e tabindex quando o Foundry troca a aba.
  const nav = tabs.map((t, i) => {
    const n = tabCount(t.id, data, ctx);
    const sideOnly = t.id === 'resumo' && side.only;
    return `<a class="item t20tk-fc-tab${sideOnly ? ' is-side-only' : ''}" data-tab="${t.id}" data-group="primary" role="tab" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${ico(TAB_ICON[t.id] ?? 'star')}<span>${escapeHtml(t.label)}</span>${n ? `<span class="t20tk-fc-tab-count">${n}</span>` : ''}</a>`;
  }).join('');
  const panes = tabs.map(t => {
    const own = t.id === 'resumo' ? [] : [t.id];
    const own0 = own.map(id => blockHTML(id, data, ctx, true)).join('');
    const rest = t.sections.filter(id => !own.includes(id))
      .map(id => blockHTML(id, data, ctx, false, { dup: t.id === 'resumo' && side.ids.includes(id) })).join('');
    const cls = t.id === 'resumo' ? 't20tk-fc-columns' : 't20tk-fc-stack';
    return `<div class="tab t20tk-fc-pane" data-group="primary" data-tab="${t.id}" role="tabpanel" aria-label="${escapeHtml(t.label)}">${own0}${rest ? `<div class="${cls}">${rest}</div>` : ''}${!own0 && !rest ? '<p class="t20tk-fc-empty">Aba vazia. Mova blocos para cá no Personalizar.</p>' : ''}</div>`;
  }).join('');
  const editBtn = ctx.editable
    ? `<button type="button" class="t20tk-fc-btn t20tk-fc-edit" data-fc="edit" aria-pressed="${!!ctx.editMode}" aria-label="${ctx.editMode ? 'Concluir edição' : 'Editar'}" data-tooltip="Editar valores da ficha (nome, atributos, recursos, perícias e magias)"><span aria-hidden="true">✎</span><span class="t20tk-fc-edit-label">${ctx.editMode ? 'Concluir' : 'Editar'}</span></button>` : '';
  const editHeader = ctx.editMode ? `<div class="t20tk-fc-legacy t20tk-fc-editheader">${ctx.partial('tormenta20.sheet-header-tabbed')}</div>` : '';
  const themeCls = ctx.theme === 'light' ? 'theme-light' : 'theme-dark';
  return `<form class="t20tk-ficha themed ${themeCls} is-${ctx.layout.density}${ctx.editMode ? ' is-editing' : ' has-side'}" data-theme="${ctx.theme}" data-preset="${ctx.preset}" autocomplete="off">
    ${editHeader}
    <div class="t20tk-fc-frame">
      ${withSide ? sideHTML(data, ctx) : ''}
      <div class="t20tk-fc-main">
        <nav class="t20tk-fc-tabs" data-group="primary"><div class="t20tk-fc-tablist" role="tablist" aria-label="Abas da ficha">${nav}</div><span class="t20tk-fc-spacer"></span>${editBtn}</nav>
        <section class="t20tk-fc-body">${panes}</section>
      </div>
    </div>
    ${panelHTML(ctx.layout, ctx.panel)}
  </form>`;
}

export { FICHA_BLOCKS, NO_FOLDER };
