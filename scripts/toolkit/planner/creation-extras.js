/**
 * Etapas novas do assistente de criação: Equipamento inicial (JdA p. 140) e Magias (1º círculo da classe).
 * Os dados ficam em flags['t20-toolkit'].plan.creation:
 *   gear:   { slots: { simples, marcial, armadura }, money: number|null, buy: [{ u: uuid, n: qtd }] }
 *   (lista, não objeto por uuid: o uuid tem pontos e viraria caminho na gravação)
 *   spells: { picks: [uuid], schools: [escola] }
 * Funções de tela recebem os componentes do assistente (`ui`) para seguir o mesmo visual.
 */
import { escapeHtml, fold, SPELL_SCHOOLS } from '../core/t20.js';
import { searchWords, matchesWords, sortByRelevance } from '../core/search.js';
import { gainsAt } from './planner-rules.js';
import { buildCasterProfiles, evaluateForProfile, spellKeyData } from '../core/caster-rules.js';
import { weaponOptions, findGear } from './origin-items.js';
import { startingSlots, startingMoney, classProficiencies, cartSummary, leftoverCoins, buyable } from './starting-gear.js';
import { formatTC } from '../core/wallet.js';
import { getTableRules } from '../core/table-rules.js';
import { CUSTOM_ITEM_TYPES, CUSTOM_SOURCE } from './custom-creations.js';

const GEAR_TYPES = { arma: 'Arma', equipamento: 'Equipamento', consumivel: 'Consumível' };
const SPELL_TYPES = { arc: 'Arcana', div: 'Divina', uni: 'Universal' };

/* ---------- regras que dependem do índice ---------- */

export function creationClass(idx, cr) {
  return idx.classes.find(c => c.uuid === cr.cls) ?? null;
}

/** Nível em que o personagem começa: o da campanha (Regras da mesa) mais os níveis da idade. */
export const startLevel = (age, rules = getTableRules()) => Math.min(20, (Number(rules?.startLevel) || 1) + (Number(age?.levels) || 0));

/** Opções de cada vaga de equipamento (registros do índice). */
export function gearSlotOptions(idx, slot) {
  const gear = idx.gear ?? [];
  if (slot.kind === 'weapon') return weaponOptions(gear, { prof: slot.prof });
  if (slot.kind === 'armor') return slot.options.map(n => findGear(gear, n)).filter(Boolean);
  const g = findGear(gear, slot.item);
  return g ? [g] : [];
}

/** Escolha gravada na vaga, se ainda está entre as opções (rascunho antigo pode ter guardado uma arma mágica). */
export function gearSlotPick(idx, cr, slot) {
  const u = cr.gear?.slots?.[slot.id];
  return u && gearSlotOptions(idx, slot).some(g => g.uuid === u) ? u : '';
}

/** Carrinho gravado: [{ u, n }]. */
export const buyList = cr => (Array.isArray(cr.gear?.buy) ? cr.gear.buy : []).filter(x => x?.u && Number(x.n) > 0);

/** Carrinho com `delta` unidades a mais (ou a menos) de `uuid`. */
export function bumpBuy(cr, uuid, delta) {
  const list = buyList(cr).map(x => ({ ...x }));
  const i = list.findIndex(x => x.u === uuid);
  if (i < 0) { if (delta > 0) list.push({ u: uuid, n: delta }); return list; }
  list[i].n = Math.max(0, Number(list[i].n) + delta);
  return list.filter(x => x.n > 0);
}

/** Itens do carrinho com preço do índice. */
export function cartLines(idx, cr) {
  const byUuid = new Map((idx.gear ?? []).map(g => [g.uuid, g]));
  return buyList(cr).map(({ u, n }) => ({ uuid: u, qty: Number(n) || 0, g: byUuid.get(u) }))
    .filter(l => l.g && l.qty > 0).map(l => ({ ...l, price: Number(l.g.price) || 0, name: l.g.name }));
}

/** Dinheiro disponível em T$ (null = 4d6 ainda não rolado). */
export function gearMoney(cr, age) {
  const m = startingMoney(startLevel(age));
  if (typeof m === 'number') return m;
  const v = cr.gear?.money;
  return v === null || v === undefined || v === '' ? null : Number(v);
}

/** Perfil de conjurador do 1º nível (null se a classe não aprende magias no 1º nível). */
export function creationSpellProfile(idx, cr) {
  const cls = creationClass(idx, cr);
  if (!cls || !gainsAt(cls.name, 1).gains.some(g => g.kind === 'spells')) return null;
  const pathName = idx.powerByUuid.get(cr.path)?.name ?? '';
  const path = fold(pathName).split(':').pop()?.trim();
  const id = fold(cls.name);
  const [profile] = buildCasterProfiles({ classes: [{ name: cls.name, level: 1 }], arcanistPaths: path ? [path] : [], schoolsByClass: { [id]: cr.spells?.schools ?? [] } });
  if (!profile || profile.usurper) return null;
  return profile;
}

/** Magias que o perfil pode aprender no 1º nível, uma por nome (a do sistema primeiro). */
export function creationSpellPool(spells, profile) {
  if (!profile) return [];
  const seen = new Set();
  return (spells ?? []).filter(s => s.circle === 1 && evaluateForProfile(s, profile).status !== 'blocked')
    .sort((a, b) => (b.packId?.startsWith('tormenta20.') ? 1 : 0) - (a.packId?.startsWith('tormenta20.') ? 1 : 0))
    .filter(s => !seen.has(s.key) && seen.add(s.key))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** Pendências das etapas novas (para creationIssues). */
export function extraIssues(idx, cr, age, push) {
  const cls = creationClass(idx, cr);
  if (cls && cr.seen?.gear) {
    for (const slot of startingSlots(cls.name)) {
      if ((slot.kind === 'weapon' || slot.kind === 'armor') && !gearSlotPick(idx, cr, slot)) push('gear', slot.label.toLowerCase());
    }
    const money = gearMoney(cr, age);
    if (money !== null && !cartSummary(cartLines(idx, cr), money).ok) push('gear', 'compras acima do dinheiro inicial');
  }
  const profile = creationSpellProfile(idx, cr);
  if (profile) {
    if (profile.schoolsRequired && (cr.spells?.schools ?? []).length !== profile.schoolsRequired) push('spells', `${profile.schoolsRequired} escolas de magia`);
    const have = (cr.spells?.picks ?? []).length;
    if (have < profile.known) push('spells', `${profile.known - have} magia(s) de 1º círculo`);
    if (have > profile.known) push('spells', `${have - profile.known} magia(s) a mais`);
  }
}

/* ---------- telas ---------- */

/** Etapa Equipamento. `ui` = { card, split, oneFilter, fstate, q } do assistente. */
export function stepGear(app, cr, age, ui) {
  const idx = app.index;
  const cls = creationClass(idx, cr);
  if (!cls) return '<div class="t20tk-wz-page"><p class="t20tk-bz-note">Escolha a classe primeiro: ela diz quais armas e armaduras você pode pegar.</p></div>';
  const prof = classProficiencies(cls.name);
  const level = startLevel(age);
  const money = gearMoney(cr, age);
  const lines = cartLines(idx, cr);
  const sum = cartSummary(lines, money ?? 0);
  const slots = startingSlots(cls.name);
  const picked = cr.gear?.slots ?? {};
  // Vagas em cartões curtos: o nome do escolhido e "Trocar…"; as opções abrem no painel da direita.
  const open = slots.find(s => s.id === app.gearSlot && (s.kind === 'weapon' || s.kind === 'armor')) ?? null;
  const slotRow = slot => {
    const opts = gearSlotOptions(idx, slot);
    if (slot.kind === 'fixed' || slot.kind === 'shield') {
      return `<li class="t20tk-gear-card is-fixed"><span><small>${escapeHtml(slot.kind === 'shield' ? 'Escudo' : 'Kit')}</small><b>${escapeHtml(opts[0]?.name ?? slot.item)}</b>${opts.length ? '' : '<em class="t20tk-bz-warn">não achei no compêndio: anote à mão</em>'}</span></li>`;
    }
    const cur = opts.find(o => o.uuid === picked[slot.id]);
    return `<li class="t20tk-gear-card ${cur ? 'is-done' : ''} ${open?.id === slot.id ? 'is-open' : ''}"><span><small>${escapeHtml(slot.label)}</small><b>${cur ? escapeHtml(cur.name) : 'Não escolhido'}</b></span>
      <button type="button" class="t20tk-ui-button ${cur ? '' : 't20tk-ui-button--primary'}" data-action="wzGearOpen" data-slot="${slot.id}" ${opts.length ? '' : 'disabled title="Nenhuma opção nos compêndios"'}>${cur ? 'Trocar…' : 'Escolher…'}</button></li>`;
  };
  const moneyHtml = money === null
    ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="wzGearRoll"><i class="fa-solid fa-dice" inert></i> Rolar T$ 4d6</button>`
    : `<b>T$ ${money}</b>${level > 1 ? ` <small>(Tabela 3-1, ${level}º nível)</small>` : ' <button type="button" class="t20tk-bz-link" data-action="wzGearRoll">rolar de novo</button>'}`;
  const cart = lines.length ? `<ul class="t20tk-gear-cart">${lines.map(l => `<li><span>${escapeHtml(l.name)}${l.qty > 1 ? ` × ${l.qty}` : ''}${l.g?.custom ? ` <button type="button" class="t20tk-bz-link" data-action="wzGearOpen" data-slot="custom:${escapeHtml(l.uuid.split(':').pop())}">editar</button>` : ''}</span><small>${formatTC(Math.round(l.price * 10) * l.qty)}</small>
      <button type="button" class="t20tk-wz-x" data-action="wzGearBuy" data-value="${escapeHtml(l.uuid)}" data-delta="-1" aria-label="Tirar um">−</button>
      <button type="button" class="t20tk-wz-x" data-action="wzGearBuy" data-value="${escapeHtml(l.uuid)}" data-delta="1" aria-label="Mais um">+</button></li>`).join('')}</ul>` : '<p class="t20tk-bz-meta">Nada comprado ainda.</p>';
  const left = `<p class="t20tk-bz-note">Equipamento inicial (Livro Básico, p. 140): além dos itens da origem, você começa com estes itens${prof.noArmor ? ' (arcanistas começam sem armadura)' : ''}.${prof.known ? '' : ' Não conheço as proficiências desta classe: confira com o mestre.'}</p>
    <ul class="t20tk-gear-slots t20tk-gear-cards">${slots.map(slotRow).join('')}</ul>
    <div class="t20tk-gear-money"><span>Dinheiro inicial</span>${moneyHtml}</div>
    ${money !== null ? `<div class="t20tk-gear-total ${sum.ok ? '' : 'is-over'}"><span>Gasto ${formatTC(sum.spentTC)}</span><span>${sum.ok ? `Sobra ${formatTC(sum.leftTC)}` : `Faltam ${formatTC(-sum.leftTC)}`}</span></div>` : ''}
    <p class="t20tk-eyebrow">Compras</p>${cart}
    <p class="t20tk-bz-meta">O que sobrar vira dinheiro na ficha.</p>`;
  // Item próprio (Regras da mesa): nome, tipo, preço e descrição, combinados com o mestre.
  const ownId = String(app.gearSlot ?? '').startsWith('custom:') ? app.gearSlot.slice(7) : null;
  const own = ownId !== null ? cr.customItems?.[ownId] : null;
  if (own) {
    const field = (k, v, ph, area = false) => area
      ? `<textarea class="t20tk-wz-text" data-wzinput="customItems.${ownId}.${k}" rows="3" placeholder="${escapeHtml(ph)}">${escapeHtml(v ?? '')}</textarea>`
      : `<input type="text" class="t20tk-wz-text" data-wzinput="customItems.${ownId}.${k}" value="${escapeHtml(v ?? '')}" placeholder="${escapeHtml(ph)}">`;
    const types = Object.entries(CUSTOM_ITEM_TYPES).map(([v, l]) => `<button type="button" class="t20tk-chip ${own.type === v ? 'is-on' : ''}" data-action="wzSet" data-field="customItems.${ownId}.type" data-value="${v}">${escapeHtml(l)}</button>`).join('');
    return ui.split(left, `<header class="t20tk-wz-listhead"><span><b>Item próprio</b> · combine com o mestre</span><button type="button" class="t20tk-ui-button" data-action="wzGearOpen" data-slot="">Voltar às compras</button></header>
      <div class="t20tk-wz-detail"><div class="t20tk-wz-row"><span>Nome</span>${field('name', own.name, 'ex.: Arpão de osso')}</div>
      <div class="t20tk-wz-row"><span>Tipo</span><div class="t20tk-wz-chips">${types}</div></div>
      <div class="t20tk-wz-row"><span>Preço (T$)</span>${field('price', own.price, 'ex.: 15')}</div>
      <div class="t20tk-wz-row"><span>Descrição</span>${field('text', own.text, 'Dano, crítico, alcance, bônus ou o que o item faz.', true)}</div>
      <button type="button" class="t20tk-bz-link" data-action="wzCustomItemDel" data-id="${escapeHtml(ownId)}">Tirar este item</button></div>`);
  }
  const ownCard = getTableRules().customCreations && money !== null ? `<li class="t20tk-wz-card"><span class="t20tk-wz-noimg"><i class="fa-solid fa-plus" inert></i></span><span class="t20tk-wz-copy"><b>Criar item próprio</b><small>Um item que não está nos livros: nome, tipo, preço e descrição.</small><span class="t20tk-wz-tags"><i data-tone="accent">${CUSTOM_SOURCE}</i></span></span><button type="button" class="t20tk-ui-button" data-action="wzCustomItem">Criar</button></li>` : '';
  if (open) {
    // Painel da vaga aberta: as opções da classe, com a escolhida marcada.
    const cur = picked[open.id];
    const opts = gearSlotOptions(idx, open).map(g => ui.card({
      img: g.img, name: g.name, sub: `${GEAR_TYPES[g.type] ?? ''} · T$ ${g.price}`, tags: [{ text: g.packLabel }],
      selected: cur === g.uuid, value: g.uuid, kind: 'gearSlot'
    })).join('');
    return ui.split(left,
      `<header class="t20tk-wz-listhead"><span><b>${escapeHtml(open.label)}</b> · escolha uma</span><button type="button" class="t20tk-ui-button" data-action="wzGearOpen" data-slot="">Voltar às compras</button></header><ul class="t20tk-wz-list">${opts}</ul>`);
  }
  const f = ui.fstate(app, 'gear');
  const words = searchWords(ui.q('gear'));
  const goods = buyable(idx.gear ?? []);
  const rows = sortByRelevance(goods.filter(g => matchesWords(words, g.key) && (!f.type || g.type === f.type) && ui.inBook(app, 'gear', g)), ui.q('gear'));
  const list = rows.slice(0, 200).map(g => ui.card({
    img: g.img, name: g.name, sub: `${GEAR_TYPES[g.type] ?? ''} · T$ ${g.price}`, tags: [{ text: g.packLabel }],
    selected: buyList(cr).some(x => x.u === g.uuid), value: g.uuid, kind: 'gearBuy',
    disabled: money === null, reason: 'Role o dinheiro inicial primeiro'
  })).join('');
  const search = `<label class="t20tk-wz-field"><span>Buscar</span><input type="search" name="wzq-gear" data-wzq="gear" value="${escapeHtml(ui.q('gear'))}" placeholder="Nome…"></label>`;
  return ui.split(`${left}${search}${ui.oneFilter(app, 'gear', 'type', 'Tipo', Object.entries(GEAR_TYPES).map(([value, label]) => ({ value, label })))}${ui.bookFilter(app, 'gear', goods)}${ui.clearBtn(app, 'gear')}`,
    `<header class="t20tk-wz-listhead"><span>${rows.length} itens${rows.length > 200 ? ' (mostrando 200: use a busca)' : ''}</span></header><ul class="t20tk-wz-list">${ownCard}${list || '<li class="t20tk-bz-empty">Nada com esse filtro.</li>'}</ul>`);
}

/** Etapa Magias. */
export function stepSpells(app, cr, spells, ui) {
  const idx = app.index;
  const profile = creationSpellProfile(idx, cr);
  if (!profile) return '<div class="t20tk-wz-page"><p class="t20tk-bz-note">A classe escolhida não aprende magias no 1º nível.</p></div>';
  if (fold(creationClass(idx, cr)?.name ?? '') === 'arcanista' && !cr.path) return '<div class="t20tk-wz-page"><p class="t20tk-bz-note">Escolha o caminho do arcanista na etapa Classe primeiro: o Mago aprende uma magia a mais.</p></div>';
  const picks = cr.spells?.picks ?? [];
  const schools = cr.spells?.schools ?? [];
  const schoolPick = profile.schoolsRequired ? `<div class="t20tk-wz-field"><span>Escolas (${schools.length}/${profile.schoolsRequired})</span><div class="t20tk-wz-chips">${Object.entries(SPELL_SCHOOLS).map(([k, l]) => `<button type="button" class="t20tk-chip ${schools.includes(k) ? 'is-on' : ''}" data-action="wzSpellSchool" data-value="${k}" ${!schools.includes(k) && schools.length >= profile.schoolsRequired ? 'disabled' : ''}>${escapeHtml(l)}</button>`).join('')}</div></div>` : '';
  const pool = creationSpellPool(spells, profile);
  const f = ui.fstate(app, 'spells');
  const words = searchWords(ui.q('spells'));
  const rows = sortByRelevance(pool.filter(s => matchesWords(words, s.key) && (!f.school || s.school === f.school) && (!f.only || picks.includes(s.uuid)) && ui.inBook(app, 'spells', s)), ui.q('spells'));
  const full = picks.length >= profile.known;
  const byUuid = new Map(pool.map(s => [s.uuid, s]));
  const chosen = picks.map(u => byUuid.get(u) ?? (spells ?? []).find(s => s.uuid === u)).filter(Boolean);
  const left = `<p class="t20tk-bz-note"><b>${escapeHtml(profile.label)}</b> começa com ${profile.known} magias de 1º círculo (${escapeHtml(profile.source)}).${profile.notes.length ? ` ${profile.notes.map(escapeHtml).join(' ')}` : ''}</p>
    ${schoolPick}
    <div class="t20tk-sk-slot ${full ? 'is-done' : ''}"><header><b>Magias</b><span>${picks.length}/${profile.known}</span></header>
      <div class="t20tk-sk-picked">${chosen.map(s => `<button type="button" class="t20tk-chip is-on" data-action="wzSpellPick" data-value="${escapeHtml(s.uuid)}" title="Tirar">${escapeHtml(s.name)} ✕</button>`).join('')}${Array.from({ length: Math.max(0, profile.known - picks.length) }, () => '<span class="t20tk-sk-empty">vaga livre</span>').join('')}</div></div>
    <label class="t20tk-wz-field"><span>Buscar</span><input type="search" name="wzq-spells" data-wzq="spells" value="${escapeHtml(ui.q('spells'))}" placeholder="Nome…"></label>
    ${ui.oneFilter(app, 'spells', 'school', 'Escola', [...new Set(pool.map(s => s.school))].filter(Boolean).sort().map(v => ({ value: v, label: SPELL_SCHOOLS[v] ?? v })))}
    ${ui.oneFilter(app, 'spells', 'only', 'Mostrar', [{ value: 'picked', label: 'Só as escolhidas' }])}
    ${ui.bookFilter(app, 'spells', pool)}${ui.clearBtn(app, 'spells')}
    <p class="t20tk-bz-meta">Poderes que dão magias a mais (Conhecimento Mágico e outros) entram depois, no Buscador.</p>`;
  const list = rows.map(s => ui.card({
    img: s.img, name: s.name, sub: [SPELL_TYPES[s.type], SPELL_SCHOOLS[s.school], s.range, s.cost ? `${s.cost} PM` : ''].filter(Boolean).join(' · '),
    tags: [{ text: s.packLabel }], selected: picks.includes(s.uuid), value: s.uuid, kind: 'spellPick',
    disabled: full && !picks.includes(s.uuid), reason: `Já escolheu ${profile.known} magias`
  })).join('');
  return ui.split(left, `<header class="t20tk-wz-listhead"><span>${rows.length} magias</span></header><ul class="t20tk-wz-list">${list || '<li class="t20tk-bz-empty">Nenhuma magia com esse filtro.</li>'}</ul>`);
}

/* ---------- aplicar na criação ---------- */

/**
 * Põe na fila o equipamento inicial e devolve o dinheiro que sobra (em TC) e o texto do cartão.
 * @param {(uuid:string, extra?:object)=>number} queueFrom
 */
export async function queueStartingGear(actor, idx, cr, age, queueFrom, rollMoney) {
  const cls = creationClass(idx, cr);
  if (!cls || !cr.seen?.gear) return { leftTC: 0, rows: [], notes: [] };
  const notes = [];
  for (const slot of startingSlots(cls.name)) {
    if (slot.kind === 'fixed' || slot.kind === 'shield') {
      const g = gearSlotOptions(idx, slot)[0];
      if (g) queueFrom(g.uuid); else notes.push(slot.item);
      continue;
    }
    const u = gearSlotPick(idx, cr, slot);
    if (u) queueFrom(u);
  }
  let money = gearMoney(cr, age);
  if (money === null) money = await rollMoney();
  const lines = cartLines(idx, cr);
  const sum = cartSummary(lines, money);
  if (sum.ok) for (const l of lines) queueFrom(l.uuid, { system: { qtd: (Number(l.g.qty) || 1) * l.qty } });
  else notes.push('compras acima do dinheiro inicial: nada foi comprado');
  return { leftTC: sum.ok ? sum.leftTC : sum.budgetTC, money, spentTC: sum.ok ? sum.spentTC : 0, notes };
}

export { leftoverCoins };

/** Põe na fila as magias escolhidas, com a classe em learnedBy. Devolve quantas faltaram escolher. */
export function queueCreationSpells(idx, cr, queueFrom, moduleId) {
  const profile = creationSpellProfile(idx, cr);
  if (!profile) return { missing: 0, profile: null };
  const picks = (cr.spells?.picks ?? []).slice(0, profile.known);
  for (const u of picks) queueFrom(u, { ...spellKeyData(profile.key), flags: { [moduleId]: { learnedBy: profile.id } } });
  return { missing: Math.max(0, profile.known - picks.length), profile, schools: profile.schoolsRequired ? (cr.spells?.schools ?? []) : null };
}
