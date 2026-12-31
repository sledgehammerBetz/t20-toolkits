/**
 * Folha do plano (Figma 484:11719 e 529:14864): os 20 níveis numa página, em Lista ou em Trilha, com o que já está na
 * ficha, o planejado, o que falta escolher e o que falta de pré-requisito. Daqui também se compara e troca de plano,
 * se traça o caminho até um poder e se vê de onde vem cada atributo.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { ico } from '../ui/frame.js';
import { toolkitDialog } from '../ui/dialog.js';
import { TIERS } from '../momentos/momentos-rules.js';
import { gainsAt, buildTimeline, evaluatePower, missingParts, powerForPart } from './planner-rules.js';
import { parseAttribute } from '../core/prerequisites.js';
import { viaSlots } from './cross-class.js';
import { aumentoAttr, aumentoBloqueio, levelUnmet, plannedAt, repeatedPicks, tierOf } from './level-view.js';
import { planFlag, draftUpdate, flushDraft } from './plan-draft.js';
import { readCreation, raceInfo, baseAttributes, racialAttributes, otherAttributes, powerFloors, finalAttributes } from './creation-view.js';
import { best, planDiff, projectPlan, trailLanes } from './plan-sheet-rules.js';

const ATTRS = ['for', 'des', 'con', 'int', 'sab', 'car'];
const ATTR_ICO = { for: 'str', des: 'dex', con: 'heart', int: 'int', sab: 'eye', car: 'crown' };
const ATTR_NAME = { for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma' };
const BASE = `flags.${MODULE_ID}.plan`;
const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const shortPower = name => { const a = aumentoAttr(name); return a ? `Aumento: ${ATTR_NAME[a]}` : name; };

/* ---------- leitura dos níveis ---------- */

/** Os 20 níveis: { level, cls, classLevel, done, chips: [{ name, state, gain, icon, needs }], given: [texto] }. */
export function sheetRows(app) {
  const c = app.ctxData;
  return c.timeline.map(r => {
    if (r.done) {
      const h = c.history[r.level], items = [...app.actor.items].filter(i => i.type === 'poder' && ((h?.created ?? []).includes(i.id) || Number(i.flags?.[MODULE_ID]?.plannerLevel) === r.level));
      const given = new Set(h?.cls ? gainsAt(h.cls, h.classLevel ?? r.level).gains.filter(g => g.kind === 'ability').map(g => fold(g.item)) : []);
      const own = items.filter(i => !given.has(fold(i.name)) && i.system?.tipo !== 'ability');
      const chips = h?.creation ? [{ name: 'Criação', state: 'done', icon: 'user' }] : own.map(i => ({ name: shortPower(i.name), state: 'done', icon: ATTR_ICO[aumentoAttr(i.name)] ?? 'star' }));
      if (!h) chips.push({ name: 'Sem registro', state: 'loose', icon: 'clock' });
      return { ...r, cls: h?.cls ?? null, classLevel: h?.classLevel ?? null, chips, given: h?.cls ? gainsAt(h.cls, h.classLevel ?? r.level).gains.filter(g => g.kind === 'ability').map(g => g.item) : [] };
    }
    if (!r.cls) return { ...r, chips: [{ name: r.level === 1 ? 'Criar personagem' : 'Escolher classe', state: 'open', icon: 'plus' }], given: [] };
    const entry = c.plan[r.level] ?? {}, unmet = new Map(levelUnmet(app, r.level).map(u => [u.gain.id, u.parts])), again = new Map(repeatedPicks(app, r.level).map(x => [x.gain, x.where]));
    const gains = gainsAt(r.cls, r.classLevel).gains, slots = [...gains.filter(g => ['power', 'path'].includes(g.kind)), ...viaSlots(app, r.level, r, entry)];
    const chips = slots.map(g => {
      const p = app.index.powerByUuid.get(entry.picks?.[g.id]);
      if (!p) return { name: g.kind === 'path' ? g.label ?? 'Escolher caminho' : 'Escolher poder', state: 'open', icon: 'plus', gain: g.id, kind: g.kind };
      return { name: shortPower(p.name), power: p, state: unmet.has(g.id) || again.has(g.id) ? 'unmet' : 'plan', icon: unmet.has(g.id) || again.has(g.id) ? 'alert' : ATTR_ICO[aumentoAttr(p.name)] ?? 'star', gain: g.id, kind: g.kind, missing: unmet.get(g.id) ?? [], repeated: again.get(g.id) ?? '' };
    });
    return { ...r, chips, given: gains.filter(g => g.kind === 'ability').map(g => g.item) };
  });
}

/* ---------- Lista e Trilha ---------- */

const chipHTML = (row, c, tag = '') => `<button type="button" class="t20tk-ps-chip" data-state="${c.state}" data-action="psSlot" data-level="${row.level}"${c.gain ? ` data-gain="${escapeHtml(c.gain)}" data-kind="${c.kind}"` : ''} title="${escapeHtml(c.repeated ? `Repetido: já está ${c.repeated}` : c.missing?.length ? `Falta: ${c.missing.join(', ')}` : `Abrir o ${row.level}º nível`)}"${tag}>${ico(c.icon)}<span>${escapeHtml(c.name)}</span></button>`;

function listHTML(app, rows, only) {
  const row = r => `<li data-level="${r.level}"${r.level === app.ctxData.current + 1 ? ' class="is-next"' : ''}><button type="button" class="t20tk-ps-num" data-action="pickLevel" data-level="${r.level}" data-state="${r.done ? 'done' : r.chips.some(c => c.state !== 'plan') ? 'miss' : 'plan'}" aria-label="Abrir o nível ${r.level}">${r.level}</button>
      <span class="t20tk-ps-line">${r.chips.map(c => chipHTML(r, c)).join('')}${r.chips.filter(c => c.missing?.length).map(c => `<button type="button" class="t20tk-ps-path" data-action="psPath" data-level="${r.level}" data-power="${escapeHtml(c.power.uuid)}">${ico('link')}Ver caminho</button>`).join('')}${r.given.map(g => `<span class="t20tk-ps-given">${ico('swords')}${escapeHtml(g)}</span>`).join('')}${!r.chips.length && !r.given.length ? '<span class="t20tk-ps-given">só o nível</span>' : ''}</span></li>`;
  return `<div class="t20tk-ps-list">${TIERS.map(t => {
    const list = rows.filter(r => r.level >= t.from && r.level <= t.to && (!only || r.chips.some(c => ['open', 'unmet', 'loose'].includes(c.state))));
    return list.length ? `<section class="t20tk-ps-tier" aria-label="${t.label}"><span class="t20tk-ribbon" aria-hidden="true">${t.label}</span><ol>${list.map(row).join('')}</ol></section>` : '';
  }).join('') || `<p class="t20tk-bz-empty">Nada falta nos níveis planejados.</p>`}</div>`;
}

function trailHTML(app, rows, only) {
  const x = level => (level - .5) / 20 * 100;
  const chips = rows.flatMap(r => r.chips.filter(c => c.name !== 'Criação' && c.state !== 'loose' && (!only || ['open', 'unmet'].includes(c.state)) && (c.power || c.state !== 'open' || r.level <= app.ctxData.current + 5))
    .map(c => ({ ...c, name: c.name.replace(/^Aumento: /, ''), level: r.level, row: r, needs: c.power ? evaluatePower(c.power, app.prereqContext(r.level)).parts.map(p => p.text) : [] })));
  const t = trailLanes(chips), y = lane => 48 + lane * 42;
  return `<div class="t20tk-ps-scroll"><div class="t20tk-ps-trail" style="--h:${y(t.lanes) + 6}px">
    <div class="t20tk-ps-bands">${TIERS.map(b => `<span style="flex:${b.to - b.from + 1}">${b.label}</span>`).join('')}</div>
    ${t.links.map(l => `<i class="t20tk-ps-link" data-ok="${l.ok}" aria-hidden="true" style="left:${x(l.from.level)}%;width:${x(l.to.level) - x(l.from.level)}%;top:${y(l.to.lane) + 14}px"></i>`).join('')}
    ${t.chips.map(c => chipHTML(c.row, c, ` style="left:clamp(var(--half), ${x(c.level)}%, 100% - var(--half));top:${y(c.lane)}px"`)).join('')}
    <ol class="t20tk-ps-dots">${rows.map(r => `<li><button type="button" class="t20tk-ps-num" data-action="pickLevel" data-level="${r.level}" data-state="${r.done ? 'done' : r.level === app.ctxData.current + 1 ? 'next' : r.chips.some(c => c.state !== 'plan') ? 'miss' : 'plan'}" aria-label="Abrir o nível ${r.level}">${r.level}</button>${r.given.map(g => `<small>${escapeHtml(g)}</small>`).join('')}</li>`).join('')}</ol></div></div>`;
}

export function renderPlanSheet(app) {
  const rows = sheetRows(app), trail = app.psMode === 'trilha', only = !!app.psOnly;
  const seg = (v, l) => `<button type="button" data-action="psMode" data-value="${v}" aria-pressed="${(v === 'trilha') === trail}">${l}</button>`;
  const btn = (action, icon, text, extra = '') => `<button type="button" class="t20tk-ui-button" data-action="${action}" ${extra}>${ico(icon)}${text}</button>`;
  const key = [['done', 'star', 'Na ficha'], ['plan', 'star', 'Planejada'], ['open', 'plus', 'Falta escolher'], ['unmet', 'alert', 'Falta pré-requisito']];
  return `<div class="t20tk-ps"><header class="t20tk-ps-top"><div><h3>Folha do plano</h3><p>Toque numa vaga para escolher o poder do nível.</p></div>
      <div class="t20tk-ps-tools"><span class="t20tk-ps-segs" role="group" aria-label="Forma">${seg('lista', 'Lista')}${seg('trilha', 'Trilha')}</span>${btn('psOnly', 'filter', 'Só o que falta', `aria-pressed="${only}"`)}${btn('psPath', 'link', 'Traçar caminho')}${btn('psCompare', 'sliders', 'Comparar planos')}</div></header>
    ${trail ? trailHTML(app, rows, only) : listHTML(app, rows, only)}
    <p class="t20tk-ps-key">${key.map(([s, i, l]) => `<span class="t20tk-ps-chip" data-state="${s}">${ico(i)}<span>${l}</span></span>`).join('')}<span class="t20tk-ps-given">${ico('swords')}A classe dá</span></p></div>`;
}

/** Botões do pé do painel na Folha do plano. */
export function planSheetFoot(app) {
  const c = app.ctxData, next = c.current + 1, can = app.actor?.isOwner && next <= 20 && c.timeline.find(r => r.level === next)?.cls && c.current > 0;
  return `<button type="button" class="t20tk-ui-button t20tk-gr-split-all" data-action="apply" data-level="${next}" ${can ? '' : 'disabled'}>${ico('up')}${next <= 20 ? `Aplicar nível ${next} na ficha` : 'Nível máximo'}</button>
    <div class="t20tk-ps-foot"><button type="button" class="t20tk-ui-button" data-action="psSave" ${app.actor?.isOwner ? '' : 'disabled'}>${ico('save')}Salvar plano</button><button type="button" class="t20tk-ui-button" data-action="psExport">${ico('export')}Exportar</button></div>`;
}

/* ---------- projeção ---------- */

const classRef = app => name => {
  const own = app.ctxData.classes.find(c => fold(c.name) === fold(name))?.item?.system, ref = app.index.classes.find(c => c.key === fold(name));
  return { pv: Number(own?.pvPorNivel ?? ref?.pv) || 0, pm: Number(own?.pmPorNivel ?? ref?.pm) || 0 };
};
const nowOf = app => {
  const sys = app.actor.system ?? {}, byKey = key => Object.entries(sys.pericias ?? {}).find(([k]) => k === key)?.[1];
  const skill = (key, attr) => { const s = byKey(key); return { value: s?.value, trained: !!s?.treinado, attr: ATTRS.includes(s?.atributo) ? s.atributo : attr }; };
  return {
    level: app.ctxData.current, pv: Number(sys.attributes?.pv?.max) || 0, pm: Number(sys.attributes?.pm?.max) || 0,
    attrs: Object.fromEntries(ATTRS.map(a => [a, Number(sys.atributos?.[a]?.value) || 0])),
    skills: { luta: skill('luta', 'for'), pont: skill('pont', 'des'), fort: skill('fort', 'con'), refl: skill('refl', 'des'), vont: skill('vont', 'sab') }
  };
};
const planRows = (app, levels) => buildTimeline(app.ctxData.classes.map(c => ({ name: c.name, level: c.level })), levels).filter(r => !r.done)
  .map(r => ({ ...r, attr: Object.values(levels[r.level]?.picks ?? {}).map(u => aumentoAttr(app.index.powerByUuid.get(u)?.name ?? '')).filter(Boolean) }));
const project = (app, levels, level) => projectPlan(nowOf(app), planRows(app, levels), level, classRef(app));

/** Prévia do próximo nível: { level, pv, pm, attr: { con: 7 } } — o primeiro nível em que cada atributo sobe. */
export function nextPreview(app) {
  const c = app.ctxData;
  if (!c.current || c.current >= 20) return null;
  const rows = planRows(app, c.plan), next = c.current + 1, attr = {};
  for (const r of rows) for (const a of r.attr) attr[a] ??= r.level;
  return { level: next, planned: !!rows[0]?.cls, ...project(app, c.plan, next), attr };
}

/* ---------- comparar e trocar de plano ---------- */

const savedOf = app => Object.entries(planFlag(app.actor).saved ?? {}).filter(([, p]) => p?.levels).map(([id, p]) => ({ id, name: p.name || 'Outro plano', levels: p.levels }));
const planName = app => planFlag(app.actor).name || 'Plano atual';
const pickNames = (app, levels) => Object.fromEntries(Object.entries(levels).filter(([l]) => Number(l) > app.ctxData.current).map(([l, e]) => [l, [e.cls && fold(e.cls) !== fold(app.ctxData.classes[0]?.name ?? '') ? e.cls : '', ...Object.values(e.picks ?? {}).map(u => shortPower(app.index.powerByUuid.get(u)?.name ?? ''))].filter(Boolean)]));

async function askName(title, value, label) {
  return toolkitDialog().prompt({ window: { title }, content: `<div class="form-group"><label for="t20tk-ps-name">Nome do plano</label><input id="t20tk-ps-name" type="text" name="nome" value="${escapeHtml(value)}" maxlength="60" autofocus></div>`, rejectClose: false, ok: { label, callback: (_e, b) => b.form.elements.nome.value.trim() } });
}

/** Guarda uma cópia do plano atual com outro nome. */
async function copyPlan(app) {
  const name = await askName('Salvar uma cópia do plano', `${planName(app)} (cópia)`, 'Salvar cópia');
  if (!name) return false;
  await flushDraft(app.actor);
  await app.actor.update({ [`${BASE}.saved.${foundry.utils.randomID()}`]: { name, levels: foundry.utils.deepClone(planFlag(app.actor).levels ?? {}) } });
  return true;
}

/** Troca o plano principal pelo guardado; o principal fica guardado no lugar dele. */
async function usePlan(app, id) {
  await flushDraft(app.actor);
  const flag = planFlag(app.actor), other = flag.saved?.[id];
  if (!other) return;
  const mine = { name: flag.name || 'Plano anterior', levels: foundry.utils.deepClone(flag.levels ?? {}) }, next = foundry.utils.deepClone(other.levels ?? {});
  await app.actor.update({ [`${BASE}.-=levels`]: null, [`${BASE}.saved.-=${id}`]: null });
  await app.actor.update({ [`${BASE}.levels`]: next, [`${BASE}.name`]: other.name, [`${BASE}.saved.${id}`]: mine });
}

function compareHTML(app, level, id) {
  const saved = savedOf(app), other = saved.find(p => p.id === id) ?? saved[0], cur = app.ctxData.current;
  const stops = [...new Set([cur + 1, ...[6, 8, 10, 12, 15, 20].filter(n => n > cur)])].slice(-6), at = stops.includes(level) ? level : stops.find(n => n >= 10) ?? stops.at(-1) ?? 20;
  const now = nowOf(app), a = project(app, app.ctxData.plan, at), b = other ? project(app, other.levels, at) : null;
  const changed = ATTRS.filter(k => a.attrs[k] !== now.attrs[k] || (b && b.attrs[k] !== now.attrs[k]));
  const LABEL = { luta: 'Luta', pont: 'Pontaria', fort: 'Fortitude', refl: 'Reflexos', vont: 'Vontade' };
  const rows = [['PV', now.pv, a.pv, b?.pv], ['PM', now.pm, a.pm, b?.pm], ...changed.map(k => [ATTR_NAME[k], now.attrs[k], a.attrs[k], b?.attrs[k]]),
    ...Object.keys(LABEL).filter(k => now.skills[k].value !== undefined).map(k => [LABEL[k], signed(Number(now.skills[k].value) || 0), a.skills[k], b?.skills[k], true])];
  const cell = (v, win, sign) => `<td${win ? ' class="is-best"' : ''}>${win ? ico('up') : ''}${sign ? signed(v) : v}</td>`;
  const diff = other ? planDiff(pickNames(app, app.ctxData.plan), pickNames(app, other.levels)) : [];
  return `<div class="t20tk-ps-cmp" data-at="${at}" data-other="${escapeHtml(other?.id ?? '')}"><div class="t20tk-ps-cmphead"><span>Como o personagem fica no nível</span><span class="t20tk-ps-segs" role="group" aria-label="Nível">${stops.map(n => `<button type="button" data-cmp="level" data-value="${n}" aria-pressed="${n === at}">${n}</button>`).join('')}</span></div>
    <div class="t20tk-ps-scroll"><table><thead><tr><th></th><th>Hoje<small>nível ${cur}</small></th><th class="is-main">${ico('star')}${escapeHtml(planName(app))}<small>plano principal</small></th>${other ? `<th>${saved.length > 1 ? `<select data-cmp="other" aria-label="Plano para comparar">${saved.map(p => `<option value="${p.id}"${p.id === other.id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>` : escapeHtml(other.name)}<small>segundo plano</small></th>` : ''}</tr></thead>
      <tbody>${rows.map(([l, n, x, y, s]) => { const w = other ? best([x, y]) : []; return `<tr><th>${l}</th><td>${n}</td>${cell(x, w.includes(0), s)}${other ? cell(y, w.includes(1), s) : ''}</tr>`; }).join('')}</tbody></table></div>
    ${other ? `<h4>Onde os planos se separam</h4>${diff.length ? `<div class="t20tk-ps-scroll"><table class="is-diff"><tbody>${diff.map(d => `<tr><th>Nível ${d.level}</th><td>${escapeHtml(d.a.join(', ') || 'sem escolha')}</td><td>${escapeHtml(d.b.join(', ') || 'sem escolha')}</td></tr>`).join('')}</tbody></table></div>` : '<p>Os dois planos são iguais.</p>'}` : '<p>Você ainda tem um plano só. Copie este, mude as escolhas e compare os dois aqui.</p>'}
    <p class="hint">Contas sem equipamento nem efeitos.</p>
    <div class="t20tk-ps-cmpbtns"><button type="button" data-cmp="copy">${ico('plus')}Copiar plano</button>${other ? `<button type="button" data-cmp="drop">${ico('trash')}Apagar ${escapeHtml(other.name)}</button><button type="button" class="is-main" data-cmp="use">${ico('check')}Usar ${escapeHtml(other.name)}</button>` : ''}</div></div>`;
}

/** Diálogo que se redesenha sozinho a cada escolha. `draw()` → html; `act(el, redraw, close)`. */
async function liveDialog(title, width, draw, act) {
  await toolkitDialog().wait({
    window: { title }, position: { width: Math.min(width, globalThis.innerWidth - 24) }, content: `<div data-live>${draw()}</div>`, rejectClose: false, buttons: [{ action: 'fechar', label: 'Fechar', default: true }],
    render: (_e, dialog) => {
      const box = dialog.element.querySelector('[data-live]'), redraw = (...args) => { box.innerHTML = draw(...args); };
      const run = ev => { const el = ev.target.closest('[data-cmp]'); if (!el || (ev.type === 'click') === (el.tagName === 'SELECT')) return; Promise.resolve(act(el, redraw, () => dialog.close())).catch(error => { console.error('[T20 Toolkit] Planejador:', error); ui.notifications.error(error.message); }); };
      box.addEventListener('click', run);
      box.addEventListener('change', run);
    }
  });
}

const openCompare = app => liveDialog('Comparar planos', 760, (level, id) => compareHTML(app, level, id), async (el, redraw) => {
  const box = el.closest('.t20tk-ps-cmp'), at = Number(box.dataset.at), id = box.dataset.other;
  const again = async (l, i) => { await app._prepareContext(); redraw(l, i); };
  if (el.dataset.cmp === 'level') return redraw(Number(el.dataset.value), id);
  if (el.dataset.cmp === 'other') return redraw(at, el.value);
  if (!app.actor.isOwner) return;
  if (el.dataset.cmp === 'copy') { if (await copyPlan(app)) await again(at, id); return; }
  if (el.dataset.cmp === 'use') { await usePlan(app, id); return again(at, id); }
  if (el.dataset.cmp === 'drop') {
    const ok = await toolkitDialog().confirm({ window: { title: 'Apagar plano' }, content: '<p>Apagar este plano guardado? O plano principal não muda.</p>', rejectClose: false });
    if (ok) { await app.actor.update({ [`${BASE}.saved.-=${id}`]: null }); await again(at); }
  }
});

/* ---------- atributos por fonte ---------- */

/** Linhas do quadro: criação, raça, patamares e totais. A criação é o que sobra do valor de hoje. */
export function attrSources(app) {
  const c = app.ctxData, rules = getTableRules(), cr = readCreation(app.actor), info = raceInfo(app.index, cr);
  const zero = () => Object.fromEntries(ATTRS.map(a => [a, 0]));
  const race = info?.race ? racialAttributes(info.race, cr, rules, info.attrBonus) : zero();
  const tiers = TIERS.map(() => ({ sheet: zero(), plan: zero() }));
  const missing = zero();
  for (const i of app.actor.items) {
    const a = i.type === 'poder' ? aumentoAttr(i.name) : null;
    if (a) tiers[tierOf(Number(i.flags?.[MODULE_ID]?.plannerLevel) || c.current || 1) - 1].sheet[a]++;
  }
  for (const r of planRows(app, c.plan)) for (const a of r.attr) tiers[tierOf(r.level) - 1].plan[a]++;
  let today, base;
  if (c.current) {
    today = nowOf(app).attrs;
    base = Object.fromEntries(ATTRS.map(a => [a, today[a] - race[a] - tiers.reduce((n, t) => n + t.sheet[a], 0)]));
  } else {
    const other = otherAttributes(app.index, cr, rules, info);
    base = baseAttributes(cr, rules, powerFloors(app.index, cr, rules, info, other));
    today = finalAttributes(cr, info.race, rules, info.attrBonus, other.total, powerFloors(app.index, cr, rules, info, other));
    for (const a of ATTRS) missing[a] = today[a] - base[a] - race[a];
  }
  const end = Object.fromEntries(ATTRS.map(a => [a, today[a] + tiers.reduce((n, t) => n + t.plan[a], 0)]));
  return { base, race, raceName: info?.race?.name ?? '', other: missing, tiers, today, end };
}

function sourcesHTML(app) {
  const s = attrSources(app), c = app.ctxData, cur = c.current;
  const row = (label, hint, values, cls = '', tier = null) => `<tr class="${cls}"><th>${escapeHtml(label)}<small>${escapeHtml(hint)}</small></th>${ATTRS.map(a => {
    const v = values(a);
    if (v.html) return `<td>${v.html}</td>`;
    return `<td>${tier !== null && !v.n && canPlan(app, tier, a) ? `<button type="button" class="is-empty" data-cmp="plan" data-tier="${tier}" data-attr="${a}" aria-label="Planejar Aumento de ${ATTR_NAME[a]} no patamar ${label}">·</button>` : v.n || v.zero ? `<span${v.state ? ` data-state="${v.state}"` : ''}>${v.total ? signed(v.n).replace('+', '') : signed(v.n)}</span>` : '·'}</td>`;
  }).join('')}</tr>`;
  const plain = (obj, zero = false) => a => ({ n: obj[a], zero });
  const tierRow = (t, i) => row(t.label, `até ${i + 1} por atributo${i ? ', somando' : ''}`, a => ({ n: s.tiers[i].sheet[a] + s.tiers[i].plan[a], state: s.tiers[i].plan[a] ? 'plan' : 'sheet' }), '', i);
  const past = TIERS.filter(t => cur >= t.from), future = TIERS.filter(t => cur < t.from);
  const hasRace = Object.values(s.race).some(Boolean);
  return `<div class="t20tk-ps-src"><div class="t20tk-ps-scroll"><table><thead><tr><th>${escapeHtml(app.actor.name)}</th>${ATTRS.map(a => `<th>${ico(ATTR_ICO[a])}${a.toUpperCase()}</th>`).join('')}</tr></thead><tbody>
    ${row('Valores da criação', hasRace ? 'compra ou dados, origem e outros bônus' : 'criação, raça e outros bônus', plain(s.base, true))}
    ${hasRace ? row(`Raça${s.raceName ? `: ${s.raceName}` : ''}`, 'bônus de atributo da raça', plain(s.race)) : ''}
    ${Object.values(s.other).some(Boolean) ? row('Origem e idade', 'escolhas da criação', plain(s.other)) : ''}
    ${past.map(t => tierRow(t, TIERS.indexOf(t))).join('')}
    ${row('Hoje', cur ? `nível ${cur}` : 'na criação', a => ({ n: s.today[a], zero: true, total: true }), 'is-total')}
    ${future.map(t => tierRow(t, TIERS.indexOf(t))).join('')}
    ${row('No fim do plano', 'nível 20', a => ({ n: s.end[a], zero: true, total: true }), 'is-total')}</tbody></table></div>
    <p class="hint">Borda cheia: já está na ficha. Tracejado: está no plano. Toque num espaço vazio para planejar um aumento ali.</p></div>`;
}

/** Primeira vaga de poder livre do patamar onde o Aumento cabe: { level, gain, uuid } ou null. */
function attrSpot(app, tier, a) {
  const p = app.index.powers.find(x => aumentoAttr(x.name) === a);
  if (!p) return null;
  for (const r of app.ctxData.timeline) {
    if (r.done || !r.cls || tierOf(r.level) !== tier + 1) continue;
    const g = gainsAt(r.cls, r.classLevel).gains.find(x => x.kind === 'power' && !app.ctxData.plan[r.level]?.picks?.[x.id]);
    if (g && !aumentoBloqueio(app, a, r.level, g.id)) return { level: r.level, gain: g.id, uuid: p.uuid };
  }
  return null;
}
const canPlan = (app, tier, a) => !!app.actor.isOwner && !!attrSpot(app, tier, a);

const openSources = app => liveDialog('Atributos por fonte', 720, () => sourcesHTML(app), async (el, redraw) => {
  const spot = attrSpot(app, Number(el.dataset.tier), el.dataset.attr);
  if (!spot) return;
  await draftUpdate(app, { [`${BASE}.levels.${spot.level}.picks.${spot.gain}`]: spot.uuid });
  await app._prepareContext();
  redraw();
});

/* ---------- traçar caminho ---------- */

/**
 * O que fazer antes para ter `power` no nível `level`: { steps: [{ level, gain, power }], notes: [texto], ok }.
 * Percorre os pré-requisitos (poderes e atributos) e usa as vagas livres mais cedo. Perícia e devoção ficam como aviso.
 */
export function tracePath(app, power, level) {
  const free = app.ctxData.timeline.filter(r => !r.done && r.cls && r.level < level)
    .flatMap(r => gainsAt(r.cls, r.classLevel).gains.filter(g => g.kind === 'power' && !app.ctxData.plan[r.level]?.picks?.[g.id]).map(g => ({ level: r.level, gain: g.id })));
  const steps = [], notes = [], seen = new Set();
  const put = p => { const spot = free.shift(); if (!spot) { notes.push(`Sem vaga livre antes do ${level}º nível para ${shortPower(p.name)}.`); return; } steps.push({ ...spot, power: p }); };
  const attrsDone = {};
  const walk = p => {
    if (seen.has(p.uuid)) return;
    seen.add(p.uuid);
    const ctx = app.prereqContext(level), { fixed, fixable } = missingParts(evaluatePower(p, ctx), ctx.attributes);
    for (const x of fixed) notes.push(`${p.name} pede ${x.text}.`);
    for (const x of fixable) {
      const m = parseAttribute(x.text), dep = m ? null : powerForPart(app.index.powers, x.text, ctx.ownClasses);
      if (m) {
        const up = app.index.powers.find(q => aumentoAttr(q.name) === m.attr);
        for (let n = (Number(ctx.attributes[m.attr]) || 0) + (attrsDone[m.attr] ?? 0); up && n < m.min; n++) { put(up); attrsDone[m.attr] = (attrsDone[m.attr] ?? 0) + 1; }
      } else if (dep && plannedAt(app, dep)) notes.push(`${dep.name} já está no plano, no ${plannedAt(app, dep)}º nível: precisa vir antes do ${level}º.`);
      else if (dep) { walk(dep); if (!steps.some(s => s.power.uuid === dep.uuid)) put(dep); } else notes.push(`Falta cumprir por fora do plano: ${x.text}.`);
    }
  };
  walk(power);
  return { steps, notes, ok: !notes.length };
}

async function openPath(app, target) {
  const c = app.ctxData;
  let level = Number(target?.dataset.level) || 0, power = app.index.powerByUuid.get(target?.dataset.power);
  const fixed = !!power;
  if (!power) {
    const rows = c.timeline.filter(r => !r.done && r.cls), cls = [...new Set(rows.map(r => r.cls))];
    if (!rows.length) return ui.notifications.info('Escolha a classe dos próximos níveis antes de traçar um caminho.');
    const opts = [...new Map(cls.flatMap(k => { const o = app.powerOptions(k); return [...o.cls, ...o.general]; }).map(p => [p.uuid, p])).values()].filter(p => !app.ownsPower(p.name)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const got = await toolkitDialog().prompt({
      window: { title: 'Traçar caminho' }, rejectClose: false,
      content: `<div class="form-group"><label for="t20tk-ps-goal">Quero ter</label><input type="text" id="t20tk-ps-goal" name="poder" list="t20tk-ps-goals" autocomplete="off" autofocus placeholder="Nome do poder"><datalist id="t20tk-ps-goals">${opts.map(p => `<option value="${escapeHtml(p.name)}"></option>`).join('')}</datalist></div>
        <div class="form-group"><label for="t20tk-ps-by">Até o nível</label><select id="t20tk-ps-by" name="nivel">${rows.map(r => `<option value="${r.level}"${r === rows.at(-1) ? ' selected' : ''}>${r.level} (${escapeHtml(r.cls)} ${r.classLevel})</option>`).join('')}</select></div>`,
      ok: { label: 'Traçar', callback: (_e, b) => ({ name: b.form.elements.poder.value, level: Number(b.form.elements.nivel.value) }) }
    });
    if (!got) return;
    power = opts.find(p => p.key === fold(got.name));
    level = got.level;
    if (!power) return ui.notifications.warn('Escolha um poder da lista.');
  }
  const t = tracePath(app, power, level);
  const row = c.timeline.find(r => r.level === level), taken = Object.values(c.plan[level]?.picks ?? {}).includes(power.uuid);
  const dup = taken ? 0 : plannedAt(app, power, level);
  if (dup) t.notes.push(`${power.name} já está no plano, no ${dup}º nível.`);
  const slot = taken || dup ? null : gainsAt(row.cls, row.classLevel).gains.find(g => g.kind === 'power' && !c.plan[level]?.picks?.[g.id]);
  const all = [...t.steps, ...(slot ? [{ level, gain: slot.id, power }] : [])];
  if (!taken && !dup && !slot) t.notes.push(`O ${level}º nível não tem vaga de poder livre para ${power.name}.`);
  const ok = await toolkitDialog().confirm({
    window: { title: `Caminho até ${power.name}` }, rejectClose: false,
    content: `<ol class="t20tk-ps-steps">${[...t.steps, { level, power, goal: true }].map(s => `<li${s.goal ? ' class="is-goal"' : ''}><b>${s.level}</b>${escapeHtml(shortPower(s.power.name))}</li>`).join('')}</ol>${t.notes.map(n => `<p class="t20tk-bz-warn">${escapeHtml(n)}</p>`).join('')}${!t.steps.length && !t.notes.length ? `<p>${fixed ? 'Os pré-requisitos já estão cumpridos.' : 'Nenhum pré-requisito a cumprir antes.'}</p>` : ''}${all.length ? '<p>Pôr essas escolhas no plano? Só entram em vagas livres.</p>' : ''}`,
    yes: { label: 'Pôr no plano', disabled: !all.length || !app.actor.isOwner }, no: { label: 'Fechar' }
  });
  if (!ok || !all.length || !app.actor.isOwner) return;
  await draftUpdate(app, Object.fromEntries(all.map(s => [`${BASE}.levels.${s.level}.picks.${s.gain}`, s.power.uuid])));
}

/* ---------- exportar ---------- */

export function planText(app) {
  const c = app.ctxData, lines = sheetRows(app).map(r => `${String(r.level).padStart(2, ' ')}. ${r.cls ? `${r.cls} ${r.classLevel}: ` : ''}${[...r.chips.map(x => (x.state === 'open' ? `(${x.name.toLowerCase()})` : x.repeated ? `${x.name} (repetido: já está ${x.repeated})` : x.state === 'unmet' ? `${x.name} (falta ${x.missing.join(', ')})` : x.name)), ...r.given].join(', ') || 'só o nível'}${r.level === c.current ? '   <- hoje' : ''}`);
  return `${app.actor.name} · ${planName(app)}\n\n${lines.join('\n')}\n`;
}

export const PLAN_SHEET_ACTIONS = {
  psPage() { this.page = 'folha'; this.browse = null; this.render(); },
  psMode(_e, t) { this.psMode = t.dataset.value; this.render(); },
  psOnly() { this.psOnly = !this.psOnly; this.render(); },
  psSlot(_e, t) {
    this.page = null;
    this.selected = Number(t.dataset.level);
    this.browse = null;
    const row = this.ctxData.timeline.find(r => r.level === this.selected);
    if (t.dataset.gain && t.dataset.kind === 'power' && !row?.done && row?.cls) {
      this.browse = { kind: t.dataset.kind, gain: t.dataset.gain, level: this.selected };
      this.bf = { q: '', group: '', cat: '', eligible: false, hideOwned: true };
    }
    this.render();
  },
  psPath(_e, t) { return openPath(this, t.dataset.power ? t : null); },
  psCompare() { return openCompare(this); },
  psSources() { return openSources(this); },
  async psSave() {
    if (!this.actor?.isOwner) return;
    const name = await askName('Salvar plano', planFlag(this.actor).name || 'Plano principal', 'Salvar');
    if (!name) return;
    await flushDraft(this.actor);
    await this.actor.update({ [`${BASE}.name`]: name });
    ui.notifications.info(`${name}: plano salvo na ficha.`);
  },
  psExport() { foundry.utils.saveDataToFile(planText(this), 'text/plain', `plano-${this.actor.name.slugify?.() || 'personagem'}.txt`); }
};
