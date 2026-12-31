/**
 * Página de um nível (2–20) no estilo do PF2e Leveler: sem menus suspensos.
 * Classe por cartões; cada vaga de poder mostra "Não escolhido · Escolher…" e abre uma lista com filtros
 * (grupo, categoria, só elegíveis, ocultar os que já tenho) e botão Selecionar.
 * Estado da tela: app.browse (o que está sendo escolhido) e app.bf (filtros da lista).
 */
import { draftUpdate } from './plan-draft.js';
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, plainText } from '../core/t20.js';
import { withoutPrerequisites } from '../core/prerequisites.js';
import { searchWords, matchesWords, sortByRelevance, recordText } from '../core/search.js';
import { bookOf, bookList, bookOptions } from '../core/books.js';
import { BASE_CLASSES, aumentoAttr, classInfo, gainsAt, evaluatePower, isRepeatable, missingParts, tierOf } from './planner-rules.js';
import { CASTER_CLASSES } from '../core/caster-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { skillLabels, actorHasSkill } from './creation-view.js';
import { intBonusSkills } from './creation-rules.js';
import { RACE_POOLS, racePools } from './race-choices.js';
import { CROSS_CLASS_SOURCES } from '../core/class-levels.js';
import { viaSlots, viaPool, viaCtx, slotCtx, almaLivreOptions, almaLivreClass, sheetGrantSources } from './cross-class.js';
import { powerChoice, powerChoiceOptions, isChoiceVariant } from './power-choices.js';
import { scalingFor } from './scaling.js';

const strip = html => plainText(html);
const STATUS = { ok: ['✔', 'Cumpre'], missing: ['✘', 'Não cumpre'], review: ['?', 'Conferir'], none: ['', 'Sem pré-requisitos'] };
export const GENERAL_CATS = [['combate', 'Combate'], ['destino', 'Destino'], ['magia', 'Magia'], ['tormenta', 'Tormenta'], ['grupo', 'Grupo e parceiros'], ['draconico', 'Dracônicos'], ['raca', 'Raciais']];
export const catOf = p => {
  const s = fold(p.subtipo);
  if (['combate', 'destino', 'magia', 'tormenta', 'draconico'].includes(s)) return s;
  if (['grupo', 'geupo', 'parceiro', 'parceiros', 'montaria'].includes(s)) return 'grupo';
  return 'raca';
};

const flag = (app, path, value) => draftUpdate(app, { [`flags.${MODULE_ID}.plan.levels.${app.selected}${path ? `.${path}` : ''}`]: value });
/* ---------- Aumento de Atributo: uma vez por patamar para o mesmo atributo (JdA, poderes gerais) ----------
 * O patamar é um portão: até o fim do patamar N, o mesmo atributo pode ter no máximo N aumentos.
 * Quem não pegou o aumento no patamar iniciante pode pegar dois no veterano, e assim por diante. */
export { aumentoAttr, tierOf };
const TIER_LABEL = { 1: 'iniciante', 2: 'veterano', 3: 'campeão', 4: 'lenda' };

/** Aumentos de Atributo já tomados (ficha + plano), por atributo: [{ level, where }]. Ignora a vaga `skipGain` do nível `skipLevel`. */
export function aumentosPorAtributo(app, skipLevel = null, skipGain = null) {
  const out = new Map();
  const add = (a, level, where) => { if (!out.has(a)) out.set(a, []); out.get(a).push({ level, where }); };
  const current = app.ctxData?.current ?? 0;
  for (const i of app.actor?.items ?? []) {
    const a = i.type === 'poder' ? aumentoAttr(i.name) : null;
    if (!a) continue;
    const lv = Number(i.flags?.[MODULE_ID]?.plannerLevel) || 0;
    add(a, lv || current || 1, lv ? `${lv}º nível (na ficha)` : 'na ficha');
  }
  for (const [lv, entry] of Object.entries(app.ctxData?.plan ?? {})) {
    for (const [gid, uuid] of Object.entries(entry?.picks ?? {})) {
      if (Number(lv) === skipLevel && gid === skipGain) continue;
      const a = aumentoAttr(app.index.powerByUuid.get(uuid)?.name ?? '');
      if (a) add(a, Number(lv), `${lv}º nível (plano)`);
    }
  }
  return out;
}

/**
 * Por que não dá para pôr Aumento de Atributo em `a` no nível `level` ('' = pode).
 * Ordena todos os aumentos do atributo (com o novo) e confere que o k-ésimo cai num patamar ≥ k.
 */
export function aumentoBloqueio(app, a, level, skipGain = null) {
  const taken = aumentosPorAtributo(app, level, skipGain).get(a) ?? [];
  const all = [...taken, { level, where: 'novo' }].sort((x, y) => x.level - y.level || (x.where === 'novo') - (y.where === 'novo'));
  for (let k = 0; k < all.length; k++) {
    const tier = tierOf(all[k].level);
    if (k + 1 <= tier) continue;
    const before = taken.filter(t => t.level <= level).length;
    if (all[k].where === 'novo' || all[k].level <= level) return `${before} aumento(s) até aqui; o patamar ${TIER_LABEL[tierOf(level)]} permite ${tierOf(level)}`;
    return `o plano do ${all[k].level}º nível passaria do limite do patamar ${TIER_LABEL[tier]}`;
  }
  return '';
}

/* ---------- perícias extras quando a Inteligência aumenta (JdA: perícias treinadas = Int) ---------- */

/** Perícias de Inteligência que o nível `level` dá pelo Aumento de Atributo (Inteligência) escolhido nele. */
export function intSkillGain(app, level) {
  const entry = app.ctxData?.plan?.[level] ?? {};
  const n = Object.values(entry.picks ?? {}).filter(u => aumentoAttr(app.index.powerByUuid.get(u)?.name ?? '') === 'int').length;
  if (!n) return { want: 0, picks: [] };
  const before = app.prereqContext(level).attributes.int ?? 0;
  const want = intBonusSkills(before + n) - intBonusSkills(before);
  return { want, picks: (entry.intSkills ?? []).slice(0, want) };
}

/** Perícias já planejadas por Inteligência em outros níveis (para não repetir). */
function plannedIntSkills(app, except) {
  return new Set(Object.entries(app.ctxData?.plan ?? {}).filter(([lv]) => Number(lv) !== except).flatMap(([, e]) => e?.intSkills ?? []));
}

function renderIntSkills(app, level) {
  const g = intSkillGain(app, level);
  if (!g.want) return '';
  const labels = skillLabels();
  const other = plannedIntSkills(app, level);
  const chosen = new Set(g.picks);
  const full = chosen.size >= g.want;
  const opts = Object.entries(labels).filter(([k]) => !actorHasSkill(app.actor, k, labels) && !other.has(k)).sort((x, y) => x[1].localeCompare(y[1], 'pt-BR'));
  return `<section class="t20tk-wz-box ${full ? 'is-done' : ''}"><header><b>Perícias por Inteligência</b><small>O Aumento de Atributo (Inteligência) dá ${g.want} perícia(s) treinada(s) nova(s) (${chosen.size}/${g.want}).</small></header>
    <ul class="t20tk-wz-skills">${opts.map(([k, l]) => `<li><button type="button" class="t20tk-wz-skill" data-state="${chosen.has(k) ? 'on' : full ? 'off' : ''}" data-action="lvIntSkill" data-value="${k}" ${full && !chosen.has(k) ? 'disabled' : ''}><b>${escapeHtml(l)}</b></button></li>`).join('')}</ul></section>`;
}

/* ---------- talentos raciais no lugar de poder de classe (uma vez por patamar) ---------- */

/** Talentos do banco da raça da ficha que podem ocupar um poder de classe (Mashin, Kobolds, Kallyanach). */
export function raceTalentOptions(app) {
  const raceItem = [...(app.actor?.items ?? [])].find(i => i.type === 'race');
  const race = raceItem && app.index.races.find(r => r.key === fold(raceItem.name));
  if (!race) return { label: '', options: [] };
  const cfg = RACE_POOLS[fold(race.name)];
  if (!cfg?.levelUp) return { label: '', options: [] };
  const pool = racePools(race, app.index.powers.filter(p => p.tipo === 'racial')).find(p => p.id === cfg.levelUp);
  return { label: pool?.label ?? '', options: pool?.options ?? [] };
}

/** Talento racial já tomado no patamar do nível (ficha ou plano), fora a vaga `skipGain`. */
function raceTalentInTier(app, level, skipGain, options) {
  const ids = new Set(options.map(p => p.uuid));
  const keys = new Set(options.map(p => p.key));
  const tier = tierOf(level);
  for (const i of app.actor?.items ?? []) {
    const lv = Number(i.flags?.[MODULE_ID]?.plannerLevel) || 0;
    if (lv > 1 && tierOf(lv) === tier && keys.has(fold(i.name))) return `${lv}º nível (na ficha)`;
  }
  for (const [lv, entry] of Object.entries(app.ctxData?.plan ?? {})) {
    if (tierOf(Number(lv)) !== tier) continue;
    for (const [gid, uuid] of Object.entries(entry?.picks ?? {})) {
      if (Number(lv) === level && gid === skipGain) continue;
      if (ids.has(uuid)) return `${lv}º nível (plano)`;
    }
  }
  return '';
}

/* ---------- escolha dentro do poder (Familiar, Foco em Arma...) ---------- */

/** Escolhas já feitas para o mesmo poder (ficha e plano), fora a vaga `gainId` do nível `level`. */
export function choiceTaken(app, power, level, gainId) {
  const out = new Set();
  for (const i of app.actor?.items ?? []) {
    const v = i.type === 'poder' && fold(i.name) === power.key ? i.flags?.[MODULE_ID]?.choice : null;
    if (v) out.add(v);
  }
  for (const [lv, e] of Object.entries(app.ctxData?.plan ?? {})) {
    for (const [gid, u] of Object.entries(e?.picks ?? {})) {
      if (Number(lv) === level && gid === gainId) continue;
      if (app.index.powerByUuid.get(u)?.key === power.key && e?.sub?.[gid]) out.add(e.sub[gid]);
    }
  }
  return out;
}

/* ---------- o mesmo poder em dois níveis ---------- */

/** Poder que pode entrar mais de uma vez: o texto permite, cada cópia pede outra escolha ou é Aumento de Atributo (regra do patamar). */
const canRepeat = p => /^aumento de atributo/.test(p.key) || isRepeatable(p.description) || !!powerChoice(p)?.distinct;

/** Poderes escolhidos nas vagas do plano que existem: Map(nome → [{ level, gain }]), do nível mais baixo ao mais alto. */
export function plannedPowers(app) {
  const out = new Map();
  for (const row of app.ctxData?.timeline ?? []) {
    if (row.done || !row.cls) continue;
    const entry = app.ctxData.plan?.[row.level];
    for (const g of [...gainsAt(row.cls, row.classLevel).gains, ...viaSlots(app, row.level, row, entry)]) {
      const p = g.kind === 'power' ? app.index.powerByUuid.get(entry?.picks?.[g.id]) : null;
      if (!p) continue;
      if (!out.has(p.key)) out.set(p.key, []);
      out.get(p.key).push({ level: row.level, gain: g.id });
    }
  }
  return out;
}

/** Nível do plano que já tem o poder `p`, fora a vaga `gainId` do nível `level` (0 = nenhum, ou o poder pode repetir). */
export function plannedAt(app, p, level = null, gainId = null, planned = plannedPowers(app)) {
  if (canRepeat(p)) return 0;
  return (planned.get(p.key) ?? []).find(x => x.level !== level || x.gain !== gainId)?.level ?? 0;
}

/** Poderes do nível que o personagem já terá: [{ gain, p, where }]. Vale a primeira escolha; a repetida é a do nível mais alto. */
export function repeatedPicks(app, level) {
  const out = [];
  for (const spots of plannedPowers(app).values()) {
    spots.forEach((s, i) => {
      if (s.level !== level) return;
      const p = app.index.powerByUuid.get(app.ctxData.plan[level].picks[s.gain]);
      if (canRepeat(p)) return;
      const where = app.ownsPower(p.name) ? 'na ficha' : i ? `no ${spots[0].level}º nível do plano` : '';
      if (where) out.push({ gain: s.gain, p, where });
    });
  }
  return out;
}

function renderRepeated(app, level) {
  const list = repeatedPicks(app, level);
  if (!list.length) return '';
  return `<section class="t20tk-wz-box t20tk-lv-unmet"><header><b>Poder repetido</b><small>Este poder só pode ser escolhido uma vez. Troque a escolha para aplicar o nível.</small></header>
    <ul>${list.map(x => `<li><b>${escapeHtml(x.p.name)}</b> já está ${escapeHtml(x.where)}</li>`).join('')}</ul></section>`;
}

/** Vagas do nível com poder escolhido que ainda pedem a escolha interna: rótulos para "falta". */
export function missingChoices(app, level, gains) {
  const entry = app.ctxData?.plan?.[level] ?? {};
  return gains.filter(g => g.kind === 'power').map(g => [g, app.index.powerByUuid.get(entry.picks?.[g.id])])
    .filter(([g, p]) => p && powerChoice(p) && !entry.sub?.[g.id]).map(([, p]) => `${powerChoice(p).label} (${p.name})`);
}

function renderChoice(app, chosen, gainId, entry, { cur = entry?.sub?.[gainId] ?? '', action = 'lvSub' } = {}) {
  const spec = powerChoice(chosen);
  if (!spec) return '';
  const taken = spec.distinct ? choiceTaken(app, chosen, gainId ? app.selected : null, gainId) : new Set();
  const opts = powerChoiceOptions(spec, app.index, skillLabels());
  if (!opts.length) return `<p class="t20tk-bz-warn">${escapeHtml(spec.label)}: nenhuma opção nos compêndios ativos; anote na ficha.</p>`;
  return `<div class="t20tk-wz-field t20tk-lv-choice"><span>${escapeHtml(spec.label)}${cur ? '' : ' <em class="t20tk-wz-missing">falta escolher</em>'}</span><div class="t20tk-wz-chips">${opts.map(o => {
    const off = taken.has(o.value) && o.value !== cur;
    return `<button type="button" class="t20tk-chip ${o.value === cur ? 'is-on' : ''}" data-action="${action}" data-gain="${gainId ?? ''}" data-value="${escapeHtml(o.value)}" ${off ? 'disabled title="já escolhido em outra cópia deste poder"' : ''}>${escapeHtml(o.label)}</button>`;
  }).join('')}</div></div>`;
}

export const bf = app => (app.bf ??= { q: '', group: '', cat: '', book: '', eligible: false, hideOwned: true });

/** Menu "Livro" da escolha de poder (nível, ganho extra e retreino). Com um livro só, não aparece. */
export const bookField = (pool, current) => (current || bookList(pool).length > 1 ? `<label class="t20tk-wz-field"><span>Livro</span><select name="lvbook" data-lvbook>${bookOptions(pool, current)}</select></label>` : '');

/* ---------- pré-requisitos cumpridos em níveis anteriores ----------
 * Um poder que ainda não cumpre pode ser escolhido se o que falta for poder, perícia ou atributo
 * e houver níveis planejados antes dele para resolver. Nível, raça e círculo de magia não se resolvem assim.
 * Enquanto faltar, o nível não pode ser aplicado. */

/** Níveis ainda não aplicados antes de `level` (onde dá para cumprir o que falta). */
export const freeLevelsBefore = (app, level) => (app.ctxData?.timeline ?? []).filter(r => !r.done && r.level < level).length;

/** Por que um poder que não cumpre não pode ser escolhido no nível ('' = pode, com aviso). */
export function prereqBlock(app, p, ctx, level) {
  const ev = evaluatePower(p, ctx);
  if (ev.status !== 'missing') return '';
  const m = missingParts(ev, ctx.attributes);
  if (m.fixed.length) return `pede ${m.fixed.map(x => x.text).join(', ')}`;
  const free = freeLevelsBefore(app, level);
  if (m.steps > free) return free ? `precisa de ${m.steps} escolha(s) antes; há ${free} nível(is) livre(s) no plano` : 'não há nível anterior no plano para cumprir';
  return '';
}

/** Poderes escolhidos no nível que ainda não cumprem: [{ gain, p, parts }]. */
export function levelUnmet(app, level) {
  const c = app.ctxData;
  const row = c?.timeline.find(r => r.level === level);
  const entry = c?.plan[level] ?? {};
  if (!row?.cls) return [];
  const ctx = app.prereqContext(level);
  const out = [];
  for (const gain of [...gainsAt(row.cls, row.classLevel).gains, ...viaSlots(app, level, row, entry)]) {
    const p = gain.kind === 'power' ? app.index.powerByUuid.get(entry.picks?.[gain.id]) : null;
    if (!p) continue;
    const ev = evaluatePower(p, slotCtx(app, ctx, p, { via: gain.via, slotClass: gain.powerClass || row.cls }));
    if (ev.status === 'missing') out.push({ gain, p, parts: ev.parts.filter(x => x.ok === false).map(x => x.text) });
  }
  return out;
}

function renderUnmet(app, level) {
  const list = levelUnmet(app, level);
  if (!list.length) return '';
  return `<section class="t20tk-wz-box t20tk-lv-unmet"><header><b>Pré-requisitos a cumprir antes deste nível</b><small>O nível só pode ser aplicado depois de cumprir: escolha o poder ou o Aumento de Atributo num nível anterior (ou ganhe por fora da progressão). Perícia treinada e divindade também podem ser marcadas na ficha.</small></header>
    <ul>${list.map(x => `<li><b>${escapeHtml(x.p.name)}</b> pede ${escapeHtml(x.parts.join(', '))}</li>`).join('')}</ul></section>`;
}

/* ---------- página do nível ---------- */

export function renderLevelEditor(app) {
  const c = app.ctxData;
  const level = app.selected;
  const row = c.timeline.find(r => r.level === level);
  if (!row) return '';
  if (app.browse && app.browse.level === level) return renderBrowser(app, row);
  app.browse = null;
  const entry = c.plan[level] ?? {};
  const isNext = level === c.current + 1;

  // classe: cartões das classes da ficha + "outra classe"
  const sheet = c.classes;
  const chosenOther = entry.cls && !sheet.some(x => fold(x.name) === fold(entry.cls)) ? entry.cls : null;
  const clsCard = (name, sub, img) => `<button type="button" class="t20tk-lv-class ${fold(entry.cls ?? '') === fold(name) ? 'is-on' : ''}" data-action="lvClass" data-value="${escapeHtml(name)}">
      ${img ? `<img src="${escapeHtml(img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}<span><b>${escapeHtml(name)}</b><small>${escapeHtml(sub)}</small></span></button>`;
  const imgOf = name => app.index.classes.find(x => x.key === fold(name))?.img;
  const classes = `<section class="t20tk-wz-box"><header><b>Classe deste nível</b><small>Continue numa classe da ficha ou entre numa nova (multiclasse).</small></header>
    <div class="t20tk-lv-classes">
      ${sheet.map(x => clsCard(x.name, fold(entry.cls ?? '') === x.key ? `vai para o ${row.classLevel}º nível` : `na ficha (${x.level}º)`, imgOf(x.name))).join('')}
      ${chosenOther ? clsCard(chosenOther, `nova classe · ${row.classLevel}º nível`, imgOf(chosenOther)) : ''}
      <button type="button" class="t20tk-lv-class t20tk-lv-class--add" data-action="lvBrowse" data-kind="class"><span class="t20tk-wz-noimg">+</span><span><b>Outra classe…</b><small>escolher na lista</small></span></button>
    </div></section>`;

  let gains = '';
  if (row.cls) {
    const g = gainsAt(row.cls, row.classLevel);
    const ctx = app.prereqContext(level);
    gains = `<section class="t20tk-wz-box"><header><b>${escapeHtml(row.cls)} — ${row.classLevel}º nível</b>${g.text ? `<small>${escapeHtml(g.text)}</small>` : ''}</header>
      ${g.modeled ? '' : '<p class="t20tk-bz-warn">Progressão desta classe não está no Planejador: aplicar sobe o nível; adicione as habilidades pela ficha.</p>'}
      <div class="t20tk-lv-gains">${[...g.gains, ...viaSlots(app, level, row, entry)].map(gain => renderGain(app, gain, row, entry, ctx)).join('') || '<p class="t20tk-bz-note">Só o nível (PV, PM e perícias da classe).</p>'}</div>
      ${row.classLevel === 1 ? devotionNote(app, row.cls) : ''}</section>${renderRepeated(app, level)}${renderUnmet(app, level)}${renderIntSkills(app, level)}`;
  }
  const stop = repeatedPicks(app, level).length ? 'Troque o poder repetido antes' : levelUnmet(app, level).length ? 'Cumpra os pré-requisitos antes' : '';
  const footer = `<footer class="t20tk-wz-foot t20tk-lv-foot">
    ${entry.cls ? `<button type="button" class="t20tk-ui-button" data-action="clearLevel" data-level="${level}">Limpar plano</button>` : '<span></span>'}
    ${isNext ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="apply" data-level="${level}" ${row.cls && app.actor.isOwner && !stop ? '' : `disabled title="${stop || 'Escolha a classe antes'}"`}>Aplicar ${level}º nível à ficha</button>`
      : `<span class="t20tk-bz-note">Só o ${c.current + 1}º nível pode ser aplicado agora; este fica salvo como plano.</span>`}
  </footer>`;
  return `<div class="t20tk-lv-page"><h3 class="t20tk-lv-title">${level}º nível de personagem</h3>${classes}${gains}</div>${footer}`;
}

export function powerCard(app, p, ctx, { action = '', gain = '', selected = false, taken = false, takenLabel = '', level = null } = {}) {
  const ev = ctx ? evaluatePower(p, ctx) : { status: 'none', parts: [] };
  const owned = app.ownsPower(p.name) && !aumentoAttr(p.name) && !isRepeatable(p.description);
  // Não cumpre ainda, mas dá para cumprir em nível anterior do plano.
  const later = level && ev.status === 'missing' && !prereqBlock(app, p, ctx, level);
  const [mark, label] = later ? ['⏳', `Cumprir antes do ${level}º nível`] : STATUS[ev.status];
  const prereq = ev.parts.length ? `<span class="t20tk-lv-prereq">${ev.parts.map(x => `<i data-ok="${x.ok}">${x.ok === true ? '✔' : x.ok === false ? '✘' : '?'} ${escapeHtml(x.text)}</i>`).join('')}</span>` : '';
  const sub = withoutPrerequisites(strip(p.description)).slice(0, 150);
  return `<li class="t20tk-wz-card ${selected ? 'is-selected' : ''} ${owned || taken ? 'is-off' : ''}" data-status="${ev.status}">
    ${p.img ? `<img src="${escapeHtml(p.img)}" alt="" loading="lazy">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}
    <span class="t20tk-wz-copy"><b>${escapeHtml(p.name)}</b><small title="${escapeHtml(strip(p.description))}">${escapeHtml(sub)}${sub.length >= 150 ? '…' : ''}</small>
      <span class="t20tk-wz-tags"><i data-tone="${later ? 'accent' : ev.status === 'missing' ? 'warn' : ev.status === 'ok' ? 'ok' : ''}">${mark} ${label}</i>${p.subtipo ? `<i>${escapeHtml(p.subtipo)}</i>` : ''}${owned ? '<i data-tone="warn">já tem</i>' : ''}${takenLabel ? `<i data-tone="warn">${escapeHtml(takenLabel)}</i>` : ''}${p.tipo === 'distincao' ? '<i data-tone="accent">distinção</i>' : ''}</span>${prereq}</span>
    ${action ? `<button type="button" class="t20tk-ui-button ${selected ? 't20tk-ui-button--primary' : ''}" data-action="${action}" data-gain="${gain}" data-value="${p.uuid}" ${(owned || taken) && !selected ? 'disabled' : ''}>${selected ? 'Selecionado' : 'Selecionar'}</button>` : ''}
  </li>`;
}

function renderGain(app, gain, row, entry, ctx) {
  const picks = entry.picks ?? {};
  if (gain.kind === 'ability') {
    const found = app.findAbility(row.cls, gain.item);
    const owned = app.ownsPower(gain.item);
    const sc = owned ? scalingFor(app.actor, row.cls, row.classLevel).find(x => fold(x.item.name) === fold(gain.item)) : null;
    const grow = sc ? (sc.patch.changed ? `na ficha: ${sc.step.from.at(-1)} → ${sc.step.to} ao aplicar` : `${sc.step.to}: o valor da ficha não bate, ajuste à mão`) : '';
    return `<div class="t20tk-lv-gain" data-kind="ability">${found?.img ? `<img src="${escapeHtml(found.img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-diamond" inert></i></span>'}<span><small>Habilidade de classe</small><b>${escapeHtml(gain.item)}</b><em>${owned ? (grow || 'já está na ficha (melhora sozinha)') : found ? 'entra ao aplicar' : 'não está no compêndio'}</em></span></div>`;
  }
  if (gain.kind === 'spells') return `<div class="t20tk-lv-gain" data-kind="spells"><span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span><span><small>Magias</small><b>${escapeHtml(gain.label)}</b><em>escolha no Buscador depois de aplicar</em></span></div>`;
  if (gain.kind === 'note') return `<div class="t20tk-lv-gain" data-kind="note"><span class="t20tk-wz-noimg">!</span><span><small>Habilidade</small><b>${escapeHtml(gain.label)}</b><em>${app.ownsPower(gain.label) ? 'já está na ficha' : 'adicione pela ficha (não está no compêndio)'}</em></span></div>`;
  if (gain.kind === 'path') {
    const options = gain.options.map(n => app.index.powers.find(p => p.name === n)).filter(Boolean);
    return `<div class="t20tk-lv-slot"><header><small>${escapeHtml(gain.label)}</small></header><ul class="t20tk-wz-tiles">${options.map(p => `<li><button type="button" class="t20tk-wz-tile ${picks[gain.id] === p.uuid ? 'is-on' : ''}" data-action="lvPick" data-gain="${gain.id}" data-value="${p.uuid}"><b>${escapeHtml(p.name)}</b><small>${escapeHtml(strip(p.description).slice(0, 110))}…</small></button></li>`).join('')}</ul></div>`;
  }
  if (gain.kind === 'power') {
    const chosen = picks[gain.id] ? app.index.powerByUuid.get(picks[gain.id]) : null;
    const body = chosen
      ? `<ul class="t20tk-wz-list t20tk-lv-chosen">${powerCard(app, chosen, slotCtx(app, ctx, chosen, { via: gain.via, slotClass: gain.powerClass || row.cls }), { level: row.level })}</ul>${renderChoice(app, chosen, gain.id, entry)}${physicalNote(app, chosen)}${chosen.tipo === 'distincao' ? '<p class="t20tk-bz-note">Distinção: só vale se o personagem foi admitido (combine com o mestre).</p>' : ''}`
      : '<p class="t20tk-lv-empty">Não escolhido</p>';
    return `<div class="t20tk-lv-slot ${chosen ? 'is-done' : ''}"><header><small>${escapeHtml(gain.label)}</small>
      <span>${chosen ? `<button type="button" class="t20tk-bz-link" data-action="lvUnpick" data-gain="${gain.id}">remover</button>` : ''}<button type="button" class="t20tk-ui-button ${chosen ? '' : 't20tk-ui-button--primary'}" data-action="lvBrowse" data-kind="power" data-gain="${gain.id}">${chosen ? 'Trocar…' : 'Escolher…'}</button></span></header>${body}</div>`;
  }
  return '';
}

function physicalNote(app, power) {
  if (!power || !/^aumento de atributo/i.test(power.name)) return '';
  return app.actor?.getFlag?.(MODULE_ID, 'creationRules')?.noPhysicalIncrease
    ? '<p class="t20tk-bz-warn">Pela idade do personagem, o Aumento de Atributo não pode ir para Força, Destreza ou Constituição.</p>' : '';
}

function devotionNote(app, clsName) {
  return app.devotionNoteHtml?.(clsName) ?? '';
}

/* ---------- lista para escolher (classe ou poder) ---------- */

export function chipRow(label, key, options, cur) {
  return `<div class="t20tk-wz-field"><span>${escapeHtml(label)}</span><div class="t20tk-wz-chips">${options.map(([v, l]) => `<button type="button" class="t20tk-chip ${String(cur ?? '') === String(v) ? 'is-on' : ''}" data-action="lvFilter" data-key="${key}" data-value="${escapeHtml(v)}">${escapeHtml(l)}</button>`).join('')}</div></div>`;
}
export const toggleRow = (label, key, on) => `<label class="t20tk-bz-check t20tk-lv-toggle"><input type="checkbox" data-lvtoggle="${key}" ${on ? 'checked' : ''}> ${escapeHtml(label)}</label>`;

/** Alma Livre (HA p. 80): escolher a classe cujos poderes entram nas vagas de poder de classe. */
function almaLivreField(app, ctx, b, via) {
  if (b.kind === 'extra' || via || !ctx.powers.has('alma livre')) return '';
  const cur = almaLivreClass(app.actor);
  const own = new Set(ctx.ownClasses ?? []);
  const opts = BASE_CLASSES.filter(c => !own.has(fold(c))).map(c => `<option value="${escapeHtml(fold(c))}" ${fold(c) === cur ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
  return `<label class="t20tk-wz-field"><span>Classe da Alma Livre</span><select data-almalivre><option value="">— escolher —</option>${opts}</select></label>`;
}

function renderBrowser(app, row) {
  const b = app.browse;
  const f = bf(app);
  const c = app.ctxData;
  const entry = c.plan[app.selected] ?? {};
  const words = searchWords(f.q);
  let title, filters, list, count, hidden = 0;
  if (b.kind === 'class') {
    const known = new Set(BASE_CLASSES.map(fold));
    const caster = x => CASTER_CLASSES[x.key]?.tradition ?? CASTER_CLASSES[fold(classInfo(x.name)?.variantOf ?? '')]?.tradition ?? '';
    const rows = app.index.classes.filter(x => matchesWords(words, x.key) && (!f.caster || (f.caster === 'none' ? !caster(x) : caster(x) === f.caster)) && (!f.variant || (f.variant === 'variant') === !!classInfo(x.name)?.variantOf));
    title = 'Escolher classe';
    filters = `${chipRow('Magias', 'caster', [['', 'Todas'], ['arc', 'Arcanas'], ['div', 'Divinas'], ['none', 'Sem magias']], f.caster)}${chipRow('Tipo', 'variant', [['', 'Todas'], ['base', 'Base'], ['variant', 'Variantes']], f.variant)}`;
    count = rows.length;
    list = rows.map(x => {
      const tags = [x.packLabel, classInfo(x.name)?.variantOf ? `variante de ${classInfo(x.name).variantOf}` : '', known.has(x.key) ? '' : 'progressão manual'].filter(Boolean);
      const sel = fold(entry.cls ?? '') === x.key;
      return `<li class="t20tk-wz-card ${sel ? 'is-selected' : ''}">${x.img ? `<img src="${escapeHtml(x.img)}" alt="" loading="lazy">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}
        <span class="t20tk-wz-copy"><b>${escapeHtml(x.name)}</b><small>PV ${x.pv ?? '?'} · PM ${x.pm ?? '?'} por nível</small><span class="t20tk-wz-tags">${tags.map(t => `<i>${escapeHtml(t)}</i>`).join('')}</span></span>
        <button type="button" class="t20tk-ui-button ${sel ? 't20tk-ui-button--primary' : ''}" data-action="lvClass" data-value="${escapeHtml(x.name)}">${sel ? 'Selecionado' : 'Selecionar'}</button></li>`;
    }).join('');
  } else {
    // Vaga de poder de outra classe (Cavaleiro Sagrado, vassalo...) ou ganho extra "pelo poder" de uma fonte da ficha.
    const via = b.kind !== 'extra' && row?.cls ? viaSlots(app, app.selected, row, entry).find(s => s.id === b.gain) ?? null : null;
    const xvia = b.kind === 'extra' && app.extra?.type === 'classe' && app.extra?.via ? CROSS_CLASS_SOURCES[app.extra.via] ?? null : null;
    const viaDef = via?.def ?? xvia;
    const gain = via ?? (b.kind !== 'extra' && row?.cls ? gainsAt(row.cls, row.classLevel).gains.find(g => g.id === b.gain) : null) ?? { label: 'Poder extra', powerClass: '' };
    const ctx = app.prereqContext(b.kind === 'extra' ? app.ctxData.current : app.selected);
    const slotClass = gain.powerClass || row?.cls || '';
    const alma = b.kind === 'extra' || via ? { cls: '', options: [], used: '' } : almaLivreOptions(app, ctx, slotClass, { level: app.selected, gain: b.gain });
    const ctxOf = p => (viaDef ? viaCtx(ctx, viaDef, p) : slotCtx(app, ctx, p, { slotClass }));
    const picks = entry.picks ?? {};
    const taken = new Set(Object.entries(picks).filter(([k, v]) => k !== b.gain && !isRepeatable(app.index.powerByUuid.get(v)?.description)).map(([, v]) => v));
    const talents = b.kind === 'extra' ? { label: '', options: [] } : raceTalentOptions(app);
    let pool;
    if (viaDef) pool = viaPool(app, viaDef, ctx);
    else if (b.kind === 'extra') pool = app.index.powers.filter(p => p.tipo === b.type);
    else {
      const o = app.powerOptions(row.cls, gain.powerClass);
      pool = [...o.cls.map(p => ({ p, g: 'classe' })), ...o.general.map(p => ({ p, g: 'geral' })), ...o.distinction.map(p => ({ p, g: 'distincao' })), ...talents.options.map(p => ({ p, g: 'raca' })), ...alma.options.map(p => ({ p, g: 'alma' }))].filter(x => !f.group || x.g === f.group).map(x => x.p);
    }
    // A categoria é dos poderes gerais: sem nenhum na lista (vaga de outra classe), o filtro nem aparece.
    const hasGeneral = !viaDef && (b.kind !== 'extra' || b.type === 'geral');
    const cat = hasGeneral ? f.cat : '';
    const found = sortByRelevance(pool.filter(p => (!words.length || matchesWords(words, recordText(p)))
      && (!cat || (p.tipo === 'geral' && catOf(p) === cat))
      && (!f.book || bookOf(p) === f.book)
      && (!f.hideOwned || aumentoAttr(p.name) || isRepeatable(p.description) || !app.ownsPower(p.name))
      && !(fold(p.name) === 'aumento de atributo' && pool.some(x => aumentoAttr(x.name)))
      && !isChoiceVariant(p, pool)), f.q);
    // "Só os que cumpro": quantos ficaram de fora, para quem procura um poder pelo nome saber que ele existe.
    const rows = f.eligible ? found.filter(p => evaluatePower(p, ctxOf(p)).status !== 'missing') : found;
    hidden = found.length - rows.length;
    title = b.kind === 'extra' ? (xvia ? `Poder de outra classe (${xvia.name})` : 'Ganho fora da progressão') : `${gain.label} — ${row.cls} ${row.classLevel}º`;
    const groups = b.kind === 'extra' || via ? '' : chipRow('Grupo', 'group', [['', 'Todos'], ['classe', `De ${gain.powerClass || row.cls}`], ['geral', 'Gerais'], ...(getTableRules().distinctions ? [['distincao', 'Distinções']] : []), ...(talents.options.length ? [['raca', talents.label]] : []), ...(alma.options.length ? [['alma', `Alma Livre (${alma.cls})`]] : [])], f.group);
    const talentNote = talents.options.length && !via ? `<p class="t20tk-bz-note">${escapeHtml(talents.label)}: uma vez por patamar, um deles pode entrar no lugar de um poder de classe.</p>` : '';
    const almaNote = alma.used ? `<p class="t20tk-bz-note">Alma Livre: o único poder de ${escapeHtml(alma.cls)} já foi escolhido (${escapeHtml(alma.used)}).</p>` : '';
    const viaNote = viaDef ? `<p class="t20tk-bz-note">${escapeHtml(viaDef.name)} (${escapeHtml(viaDef.book)}): os pré-requisitos de nível usam o nível efetivo que o poder dá, só para este poder.</p>` : '';
    filters = `${groups}${almaLivreField(app, ctx, b, via)}${hasGeneral ? chipRow('Categoria (poderes gerais)', 'cat', [['', 'Todas'], ...GENERAL_CATS], f.cat) : ''}${bookField(pool, f.book)}${toggleRow('Só os que cumpro (pré-requisitos)', 'eligible', f.eligible)}${toggleRow('Ocultar os que já tenho', 'hideOwned', f.hideOwned)}${talentNote}${almaNote}${viaNote}`;
    count = rows.length;
    const action = b.kind === 'extra' ? 'lvExtraValue' : 'lvPick';
    const cur = b.kind === 'extra' ? app.extra?.value : picks[b.gain];
    const noPhysical = !!app.actor?.getFlag?.(MODULE_ID, 'creationRules')?.noPhysicalIncrease;
    const talentIds = new Set(talents.options.map(p => p.uuid));
    const talentTaken = talentIds.size ? raceTalentInTier(app, app.selected, b.gain, talents.options) : '';
    const planned = b.kind === 'extra' ? null : plannedPowers(app);
    const block = p => {
      const at = planned ? plannedAt(app, p, app.selected, b.gain, planned) : 0;
      if (at) return `já no plano: ${at}º nível`;
      if (talentIds.has(p.uuid) && talentTaken) return `talento racial já no patamar ${TIER_LABEL[tierOf(app.selected)]}: ${talentTaken}`;
      const pre = b.kind === 'extra' ? '' : prereqBlock(app, p, ctxOf(p), app.selected);
      if (pre) return pre;
      if (talentIds.has(p.uuid)) return '';
      const a = aumentoAttr(p.name);
      if (!a || b.kind === 'extra') return '';
      if (noPhysical && ['for', 'des', 'con'].includes(a)) return 'idade: sem atributo físico';
      return aumentoBloqueio(app, a, app.selected, b.gain);
    };
    list = rows.map(p => { const why = block(p); return powerCard(app, p, ctxOf(p), { action, gain: b.gain ?? '', selected: cur === p.uuid, taken: taken.has(p.uuid) || !!why, takenLabel: why, level: b.kind === 'extra' ? null : app.selected }); }).join('');
  }
  return `<div class="t20tk-lv-browser">
    <header class="t20tk-lv-bhead"><button type="button" class="t20tk-ui-button" data-action="lvBack">${b.kind === 'extra' ? '← Voltar aos ganhos extras' : `← Voltar ao ${app.selected}º nível`}</button><h3>${escapeHtml(title)}</h3></header>
    <div class="t20tk-wz-split">
      <aside class="t20tk-wz-filters">
        <label class="t20tk-wz-field"><span>Buscar</span><input type="search" name="lvq" data-lvq value="${escapeHtml(f.q)}" placeholder="Nome ou texto…"></label>
        ${filters}
        <button type="button" class="t20tk-bz-link t20tk-wz-clear" data-action="lvFilterClear">Limpar filtros</button>
      </aside>
      <div class="t20tk-wz-results"><header class="t20tk-wz-listhead"><span>${count} resultado(s)${hidden ? ` · ${hidden} oculto(s) por pré-requisitos` : ''}</span></header><ul class="t20tk-wz-list">${list || '<li class="t20tk-bz-empty">Nada com esses filtros. Tente desligar "Só os que cumpro".</li>'}</ul></div>
    </div></div>`;
}

/* ---------- ganhos fora da progressão: página própria ---------- */

const XG_TYPES = [
  { v: 'geral', icon: 'fa-star', label: 'Poder geral', hint: 'combate, destino, magia, Tormenta…' },
  { v: 'classe', icon: 'fa-diamond', label: 'Poder de classe', hint: 'de qualquer classe' },
  { v: 'concedido', icon: 'fa-sun', label: 'Poder concedido', hint: 'dado por um deus' },
  { v: 'distincao', icon: 'fa-crown', label: 'Distinção', hint: 'admissão combinada com o mestre', needs: 'distinctions' },
  { v: 'origem', icon: 'fa-house', label: 'Poder de origem', hint: 'dado pela campanha' },
  { v: 'complicacao', icon: 'fa-triangle-exclamation', label: 'Complicação', hint: 'além da escolhida na criação', needs: 'complications' },
  { v: 'pericia', icon: 'fa-pen', label: 'Perícia treinada', hint: 'uma perícia nova' },
  { v: 'atributo', icon: 'fa-arrow-up', label: '+1 em atributo', hint: 'soma 1 no valor base' }
];

export function renderExtraPage(app) {
  const c = app.ctxData;
  if (app.browse?.level === 'extra') return renderBrowser(app, c.timeline.find(r => r.level === Math.min(c.current + 1, 20)));
  const mode = getTableRules().extraGains;
  const list = app.actor.getFlag(MODULE_ID, 'extraGains') ?? [];
  const can = app.canExtraGain();
  const x = app.extra ??= { type: 'geral', value: '', reason: '' };
  const type = XG_TYPES.find(t => t.v === x.type) ?? XG_TYPES[0];
  const done = list.length
    ? `<ul class="t20tk-xg-list">${list.map((g, i) => `<li class="t20tk-xg-item">
        ${g.img ? `<img src="${escapeHtml(g.img)}" alt="">` : `<span class="t20tk-wz-noimg"><i class="fa-solid ${XG_TYPES.find(t => t.v === g.type)?.icon ?? 'fa-plus'}" inert></i></span>`}
        <span class="t20tk-xg-copy"><small>${escapeHtml(g.kindLabel ?? '')}</small><b>${escapeHtml(g.label)}</b>
          <em>${[g.level ? `${g.level}º nível` : '', g.by ? `por ${g.by}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}</em>
          ${g.reason ? `<q>${escapeHtml(g.reason)}</q>` : ''}</span>
        ${can ? `<button type="button" class="t20tk-bz-link" data-action="removeExtra" data-index="${i}">desfazer</button>` : ''}</li>`).join('')}</ul>`
    : '<p class="t20tk-xg-empty">Nenhum ganho extra ainda. Treinos, recompensas, bênçãos e itens que dão poderes entram aqui.</p>';

  let form = '';
  if (can) {
    const types = XG_TYPES.filter(t => !t.needs || getTableRules()[t.needs]).map(t => `<button type="button" class="t20tk-xg-type ${x.type === t.v ? 'is-on' : ''}" data-action="lvExtraType" data-value="${t.v}" aria-pressed="${x.type === t.v}">
        <i class="fa-solid ${t.icon}" aria-hidden="true"></i><b>${t.label}</b><small>${t.hint}</small></button>`).join('');
    let pick;
    if (x.type === 'pericia') {
      const labels = skillLabels();
      const opts = Object.entries(labels).filter(([k]) => !actorHasSkill(app.actor, k, labels)).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
      pick = `<ul class="t20tk-wz-skills">${opts.map(([k, l]) => `<li><button type="button" class="t20tk-wz-skill" data-state="${x.value === k ? 'on' : ''}" data-action="lvExtraValue" data-value="${k}"><b>${escapeHtml(l)}</b></button></li>`).join('')}</ul>`;
    } else if (x.type === 'atributo') {
      pick = `<div class="t20tk-xg-attrs">${['for', 'des', 'con', 'int', 'sab', 'car'].map(k => {
        const cur = Number(app.actor.system?.atributos?.[k]?.value) || 0;
        return `<button type="button" class="t20tk-xg-attr ${x.value === k ? 'is-on' : ''}" data-action="lvExtraValue" data-value="${k}"><small>${k.toUpperCase()}</small><b>${cur >= 0 ? '+' : ''}${cur} → ${cur + 1 >= 0 ? '+' : ''}${cur + 1}</b></button>`;
      }).join('')}</div>`;
    } else {
      const chosen = x.value ? app.index.powerByUuid.get(x.value) : null;
      const sources = x.type === 'classe' ? sheetGrantSources(app.actor) : [];
      const viaRow = sources.length ? `<div class="t20tk-wz-field"><span>Pelo poder (outra classe)</span><div class="t20tk-wz-chips">${[['', 'Nenhum'], ...sources.map(s => [s.key, s.def.name])].map(([v, l]) => `<button type="button" class="t20tk-chip ${(x.via ?? '') === v ? 'is-on' : ''}" data-action="lvExtraVia" data-value="${escapeHtml(v)}">${escapeHtml(l)}</button>`).join('')}</div></div>` : '';
      pick = viaRow + (chosen
        ? `<div class="t20tk-lv-gain" data-kind="power">${chosen.img ? `<img src="${escapeHtml(chosen.img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-star" inert></i></span>'}<span><small>${escapeHtml(type.label)}</small><b>${escapeHtml(chosen.name)}</b><em>${escapeHtml(strip(chosen.description).slice(0, 120))}…</em></span><button type="button" class="t20tk-ui-button" data-action="lvBrowse" data-kind="extra">Trocar…</button></div>${renderChoice(app, chosen, null, null, { cur: x.sub ?? '', action: 'lvExtraSub' })}`
        : `<button type="button" class="t20tk-xg-choose" data-action="lvBrowse" data-kind="extra"><b>Escolher ${escapeHtml(type.label.toLowerCase())}…</b><small>abre a lista com busca e filtros</small></button>`);
    }
    const label = x.type === 'pericia' ? skillLabels()[x.value] : x.type === 'atributo' ? (x.value ? `+1 em ${x.value.toUpperCase()}` : '') : app.index.powerByUuid.get(x.value)?.name;
    form = `<section class="t20tk-wz-box t20tk-xg-new"><header><b>Novo ganho</b><small>Registre o que a campanha deu ao personagem. Fica no histórico e pode ser desfeito.</small></header>
      <div class="t20tk-xg-step"><span>1</span><b>Tipo</b></div><div class="t20tk-xg-types">${types}</div>
      <div class="t20tk-xg-step"><span>2</span><b>Escolha</b></div><div class="t20tk-xg-pick">${pick}</div>
      <div class="t20tk-xg-step"><span>3</span><b>Motivo</b> <small>(opcional)</small></div>
      <input type="text" class="t20tk-xg-reason" name="extraReason" value="${escapeHtml(x.reason ?? '')}" placeholder="ex.: treino com o mestre de armas de Valkaria">
      <footer class="t20tk-xg-foot"><span>${label ? `Vai para a ficha: <b>${escapeHtml(label)}</b>` : 'Escolha o que entra na ficha.'}</span>
        <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="addExtra" ${x.value && !(powerChoice(app.index.powerByUuid.get(x.value)) && !x.sub) ? '' : 'disabled'}>Adicionar à ficha</button></footer>
    </section>`;
  } else if (mode === 'gm') form = '<p class="t20tk-bz-note">Só o mestre registra ganhos extras (Regras da mesa).</p>';

  return `<div class="t20tk-lv-page">
    <h3 class="t20tk-lv-title">Ganhos fora da progressão</h3>
    <p class="t20tk-bz-note">Poderes, perícias ou atributos dados pela campanha, fora da tabela de níveis da classe.</p>
    <section class="t20tk-wz-box"><header><b>Registrados</b><small>${list.length} ganho${list.length === 1 ? '' : 's'}</small></header>${done}</section>
    ${form}
  </div>`;
}

/* ---------- ações (this = PlannerApp) ---------- */

export const LEVEL_ACTIONS = {
  async lvClass(event, target) {
    const value = target.dataset.value;
    const cur = this.ctxData.plan[this.selected]?.cls;
    this.browse = null;
    if (fold(cur ?? '') === fold(value)) return this.render();
    await draftUpdate(this, { [`flags.${MODULE_ID}.plan.levels.-=${this.selected}`]: null });
    await flag(this, '', { cls: value, picks: {} });
  },
  lvBrowse(event, target) {
    const { kind, gain } = target.dataset;
    this.browse = { kind, gain, level: kind === 'extra' ? 'extra' : this.selected, type: this.extra?.type };
    this.bf = { q: '', group: '', cat: '', book: '', eligible: false, hideOwned: true };
    this.render();
  },
  lvBack() { this.browse = null; this.render(); },
  async lvPick(event, target) {
    const { gain, value } = target.dataset;
    this.browse = null;
    const base = `flags.${MODULE_ID}.plan.levels.${this.selected}`;
    const same = this.ctxData.plan[this.selected]?.picks?.[gain] === value;
    await draftUpdate(this, { [`${base}.picks.${gain}`]: value, ...(same ? {} : { [`${base}.sub.${gain}`]: null }) });
    this.render();
  },
  async lvUnpick(event, target) {
    const base = `flags.${MODULE_ID}.plan.levels.${this.selected}`;
    await draftUpdate(this, { [`${base}.picks.${target.dataset.gain}`]: null, [`${base}.sub.${target.dataset.gain}`]: null });
  },
  async lvSub(event, target) {
    const { gain, value } = target.dataset;
    const cur = this.ctxData.plan[this.selected]?.sub?.[gain];
    await flag(this, `sub.${gain}`, cur === value ? null : value);
  },
  async lvIntSkill(event, target) {
    const g = intSkillGain(this, this.selected);
    const cur = new Set(g.picks);
    const v = target.dataset.value;
    if (cur.has(v)) cur.delete(v); else if (cur.size < g.want) cur.add(v);
    await flag(this, 'intSkills', [...cur]);
  },
  lvFilter(event, target) {
    const f = bf(this);
    const { key, value } = target.dataset;
    f[key] = value;
    // Categoria e grupo de outro tipo não têm nada em comum: vale o último escolhido.
    if (key === 'cat' && value && f.group !== 'geral') f.group = '';
    if (key === 'group' && value && value !== 'geral') f.cat = '';
    this.render();
  },
  lvFilterClear() { this.bf = { q: '', group: '', cat: '', book: '', eligible: false, hideOwned: false }; this.render(); },
  lvExtraPage() { this.page = 'extra'; this.browse = null; this.render(); },
  lvExtraType(event, target) { this.extra = { ...(this.extra ?? {}), type: target.dataset.value, value: '', via: '', touched: true }; this.render(); },
  lvExtraVia(event, target) { this.extra = { ...(this.extra ?? {}), via: target.dataset.value, value: '', touched: true }; this.render(); },
  lvExtraValue(event, target) { this.extra = { ...(this.extra ?? {}), value: target.dataset.value, sub: '', touched: true }; this.browse = null; this.render(); },
  lvExtraSub(event, target) { const x = this.extra ?? {}; this.extra = { ...x, sub: x.sub === target.dataset.value ? '' : target.dataset.value }; this.render(); }
};

/** Campos de texto e caixas da página do nível. */
export function bindLevelEditor(app, root) {
  let timer = null;
  root.querySelector('[data-lvq]')?.addEventListener('input', ev => {
    clearTimeout(timer);
    timer = setTimeout(() => { bf(app).q = ev.target.value; app.render(); }, 150);
  });
  root.querySelector('[data-lvbook]')?.addEventListener('change', ev => { bf(app).book = ev.target.value; app.render(); });
  root.querySelectorAll('[data-lvtoggle]').forEach(cb => cb.addEventListener('change', () => { bf(app)[cb.dataset.lvtoggle] = cb.checked; app.render(); }));
  root.querySelector('input[name="extraReason"]')?.addEventListener('change', ev => { (app.extra ??= {}).reason = ev.target.value; });
  root.querySelector('[data-almalivre]')?.addEventListener('change', ev => app.actor?.setFlag?.(MODULE_ID, 'almaLivreClass', ev.target.value));
}
