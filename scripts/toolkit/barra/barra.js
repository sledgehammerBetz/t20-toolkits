/**
 * Barra do personagem na tela (Figma, Ficha · "Barra do personagem na tela"): retrato, PV e PM, a primeira condição,
 * Defesa e resistências, e oito espaços com arma, poder, item ou perícia. Opcional e desligada por padrão: liga em
 * Personalizar, na ficha. Mostra o personagem do usuário (ou o token dele que estiver selecionado).
 */
import { MODULE_ID } from '../../constants.js';
import { defenseOf, escapeHtml } from '../core/t20.js';
import { centerIn, freeSpan, layer, removeLayer } from '../ui/camada.js';
import { ico } from '../ui/frame.js';
import { clockRing } from '../ui/relogio.js';
import { toolkitDialog } from '../ui/dialog.js';
import { timedEffects } from '../ficha/efeitos-ficha.js';
import { barPct, hpTone, powerCost } from '../ficha/ficha-rules.js';
import { weaponNumbers } from '../golpe/golpe-actions.js';
import { ATTR_ICON, SLOTS, normalizeSlots, saves, signed, suggestSlots } from './barra-rules.js';

export const BAR_SETTING = 'barraPersonagem';
const ID = 't20tk-barra';
const log = error => console.error('[T20 Toolkit] Barra do personagem:', error);

export function registerBarra() {
  game.settings.register(MODULE_ID, BAR_SETTING, { name: 'Barra do personagem na tela', scope: 'user', config: false, type: Object, default: { on: false, slots: {} } });
}
const read = () => { try { return { on: false, slots: {}, ...(game.settings.get(MODULE_ID, BAR_SETTING) ?? {}) }; } catch { return { on: false, slots: {} }; } };
export const barraOn = () => !!read().on;
export async function toggleBarra(on = !barraOn()) {
  await game.settings.set(MODULE_ID, BAR_SETTING, { ...read(), on: !!on });
  refresh();
}

/** Personagem da barra: o token selecionado que o usuário controla, senão o personagem dele. */
function barActor() {
  const picked = (canvas?.tokens?.controlled ?? []).map(t => t.actor).filter(a => a?.type === 'character' && a.isOwner);
  return picked.length === 1 ? picked[0] : game.user?.character ?? null;
}

const slotsOf = actor => {
  const saved = read().slots?.[actor.id];
  return saved ? normalizeSlots(saved) : suggestSlots({
    items: [...actor.items].map(i => ({ id: i.id, type: i.type, equipped: !!(i.system?.equipado ?? i.system?.equipado2?.slot), favorite: !!i.flags?.tormenta20?.favorito })),
    skills: actor.system?.pericias ?? {}
  });
};
async function saveSlot(actor, index, value) {
  const cfg = read(), slots = slotsOf(actor);
  slots[index] = value;
  await game.settings.set(MODULE_ID, BAR_SETTING, { ...cfg, slots: { ...cfg.slots, [actor.id]: slots } });
  refresh();
}

function slotHTML(actor, slot, i) {
  const n = `<small aria-hidden="true">${i + 1}</small>`;
  const empty = `<button type="button" class="t20tk-bar-slot is-empty" data-slot="${i}" title="Escolher o que fica aqui">${n}${ico('plus')}<b>Vazio</b><span>escolher</span></button>`;
  if (!slot) return empty;
  const tile = (icon, name, sub, tone = '') => `<button type="button" class="t20tk-bar-slot"${tone ? ` data-tone="${tone}"` : ''} data-slot="${i}" title="${escapeHtml(`${name}: ${sub || 'usar'}. Botão direito para trocar.`)}">${n}${icon}<b>${escapeHtml(name)}</b><span>${escapeHtml(sub)}</span></button>`;
  if (slot.type === 'skill') {
    const s = actor.system?.pericias?.[slot.id];
    return s ? tile(ico(ATTR_ICON[s.atributo] ?? 'dice'), s.label ?? slot.id, signed(s.value)) : empty;
  }
  const item = actor.items.get(slot.id);
  if (!item) return empty;
  const img = item.img && !/mystery-man|icons\/svg/.test(item.img) ? `<img src="${escapeHtml(item.img)}" alt="">` : ico({ arma: 'swords', poder: 'zap', magia: 'wand', consumivel: 'flask' }[item.type] ?? 'package');
  if (item.type === 'arma') return tile(img, item.name, signed(weaponNumbers(actor, item.id)?.ataque ?? 0));
  if (item.type === 'consumivel') { const q = Number(item.system?.qtd) || 0; return tile(img, item.name, `${q} un.`, q ? '' : 'warn'); }
  const on = [...actor.effects].some(e => !e.disabled && !e.flags?.tormenta20?.onuse && e.origin && e.origin === item.uuid && e.isTemporary);
  const cost = item.type === 'poder' ? powerCost(item) : Number(item.system?.ativacao?.custo) || 0;
  return tile(img, item.name, on ? 'ativo' : cost ? `${cost} PM` : 'usar', on ? 'on' : '');
}

function barHTML(actor) {
  const at = actor.system?.attributes ?? {}, conds = timedEffects(actor), c = conds[0];
  const line = (key, label) => `<div class="t20tk-bar-res" data-res="${key}"${key === 'pv' ? ` data-tone="${hpTone(at.pv?.value, at.pv?.max)}"` : ''}><i><i style="width:${barPct(at[key]?.value, at[key]?.max)}%"></i></i><b>${Number(at[key]?.value) || 0}/${Number(at[key]?.max) || 0} ${label}</b></div>`;
  const stat = (icon, value, label, key = '') => `<${key ? `button type="button" data-save="${key}" title="Rolar ${label}"` : 'span'} class="t20tk-bar-stat">${ico(icon)}<b>${escapeHtml(value)}</b><small>${label}</small></${key ? 'button' : 'span'}>`;
  return `<button type="button" class="t20tk-bar-face" data-open title="Abrir a ficha de ${escapeHtml(actor.name)}">${actor.img && !/mystery-man/.test(actor.img) ? `<img src="${escapeHtml(actor.img)}" alt="">` : ico('user')}</button>
    <div class="t20tk-bar-who"><strong>${escapeHtml(actor.name)}</strong>${line('pv', 'PV')}${line('pm', 'PM')}
      ${c ? `<span class="t20tk-bar-cond" data-tone="${c.good ? 'good' : 'bad'}" title="${escapeHtml(conds.map(x => `${x.name}${x.dur ? ` (${x.dur})` : ''}`).join(', '))}">${c.clock ? clockRing(c.clock) : ico('clock')}${escapeHtml(c.name)}${c.dur ? ` · ${escapeHtml(c.dur)}` : ''}${conds.length > 1 ? ` +${conds.length - 1}` : ''}</span>` : ''}</div>
    <div class="t20tk-bar-stats">${stat('shield', defenseOf(actor) ?? '—', 'Defesa')}${saves(actor.system?.pericias).map(s => stat(s.icon, signed(s.value), s.label, s.key)).join('')}</div>
    <div class="t20tk-bar-slots" role="group" aria-label="Ações rápidas">${slotsOf(actor).map((s, i) => slotHTML(actor, s, i)).join('')}</div>`;
}

/** O que cabe num espaço, em grupos. */
async function pickSlot(actor, index) {
  const cur = slotsOf(actor)[index], val = (t, id) => `${t}:${id}`;
  const groups = [['Armas', 'arma'], ['Poderes', 'poder'], ['Magias', 'magia'], ['Itens de uso', 'consumivel'], ['Equipamento', 'equipamento']];
  const opt = (v, l) => `<option value="${escapeHtml(v)}"${cur && v === val(cur.type, cur.id) ? ' selected' : ''}>${escapeHtml(l)}</option>`;
  const by = (a, b) => a[1].localeCompare(b[1], 'pt-BR');
  const items = groups.map(([label, type]) => [label, [...actor.items].filter(i => i.type === type && (type !== 'poder' || i.system?.ativacao?.execucao !== 'passive')).map(i => [val('item', i.id), i.name]).sort(by)]);
  const skills = Object.entries(actor.system?.pericias ?? {}).filter(([, s]) => s?.exibir !== false).map(([k, s]) => [val('skill', k), `${s.label ?? k} ${signed(s.value)}`]).sort(by);
  const content = `<div class="form-group"><label for="t20tk-bar-pick">No espaço ${index + 1}</label><select id="t20tk-bar-pick" name="slot"><option value="">Vazio</option>${[...items, ['Perícias', skills]].filter(([, l]) => l.length).map(([label, list]) => `<optgroup label="${label}">${list.map(([v, l]) => opt(v, l)).join('')}</optgroup>`).join('')}</select></div>`;
  const pick = await toolkitDialog().prompt({ window: { title: 'Barra do personagem' }, content, rejectClose: false, ok: { label: 'Guardar', callback: (_e, b) => ({ v: b.form.elements.slot.value }) } });
  if (!pick) return;
  const [type, ...id] = pick.v.split(':');
  await saveSlot(actor, index, pick.v ? { type, id: id.join(':') } : null);
}

async function onClick(ev) {
  const actor = barActor(), b = ev.target.closest('button');
  if (!actor || !b) return;
  try {
    if ('open' in b.dataset) return actor.sheet?.render(true);
    if (b.dataset.save) return await actor.rollPericia(b.dataset.save, { event: ev, message: true });
    const i = Number(b.dataset.slot), slot = slotsOf(actor)[i];
    if (!slot || b.classList.contains('is-empty')) return await pickSlot(actor, i);
    if (slot.type === 'skill') return await actor.rollPericia(slot.id, { event: ev, message: true });
    await actor.items.get(slot.id)?.roll({ configureDialog: !ev.shiftKey, event: ev });
  } catch (error) { log(error); ui.notifications.error(error.message); }
}

let timer = null;
/** Fica logo acima da barra de macros do Foundry, no espaço que a barra lateral deixa livre. */
function place(el) {
  const top = document.getElementById('hotbar')?.getBoundingClientRect?.().top;
  el.style.bottom = `${top && top > innerHeight / 2 ? Math.max(8, innerHeight - top + 8) : 8}px`;
  centerIn(el, freeSpan());
}
function draw() {
  const actor = barraOn() ? barActor() : null;
  if (!actor) return removeLayer(ID);
  const fresh = !document.getElementById(ID), el = layer(ID, 't20tk-bar');
  if (!el) return;
  if (fresh) {
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Barra do personagem');
    el.addEventListener('click', onClick);
    el.addEventListener('contextmenu', ev => { const s = ev.target.closest('[data-slot]'); if (s) { ev.preventDefault(); pickSlot(barActor(), Number(s.dataset.slot)).catch(log); } });
  }
  const focus = document.activeElement?.closest?.(`#${ID} [data-slot]`)?.dataset.slot;
  el.innerHTML = barHTML(actor);
  if (focus !== undefined) el.querySelector(`[data-slot="${focus}"]`)?.focus();
  place(el);
}
export function refresh() {
  clearTimeout(timer);
  timer = setTimeout(() => { try { draw(); } catch (error) { log(error); } }, 40);
}

let installed = false;
export function installBarra() {
  if (installed) return;
  installed = true;
  const mine = doc => { const a = doc?.documentName === 'Actor' ? doc : doc?.actor ?? doc?.parent; if (barraOn() && (!a || a === barActor())) refresh(); };
  for (const h of ['updateActor', 'createItem', 'updateItem', 'deleteItem', 'createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) Hooks.on(h, mine);
  for (const h of ['controlToken', 'updateCombat', 'updateUser', 'canvasReady', 'renderHotbar', 'collapseSidebar']) Hooks.on(h, () => { if (barraOn()) refresh(); });
  globalThis.addEventListener?.('resize', () => { if (barraOn()) refresh(); });
  if (game.ready) refresh(); else Hooks.once('ready', refresh);
}
export { SLOTS };
