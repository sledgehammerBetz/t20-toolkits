/**
 * Faixa do combate no topo da tela: grupo, vez e ameaças. O mestre vê os PV das ameaças; os jogadores, só a palavra.
 * Clicar numa ameaça abre "Ameaça estudada" (combate/estudo.js); num personagem, a ficha de quem pode vê-la.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { layer, removeLayer } from '../ui/camada.js';
import { ico } from '../ui/frame.js';
import { barPct, hpTone } from '../ficha/ficha-rules.js';
import { bandOf, lifeWord } from './faixa-rules.js';

export const BAND_SETTING = 'faixaCombate';
const ID = 't20tk-faixa';
const log = error => console.error('[T20 Toolkit] Faixa do combate:', error);
const on = () => { try { return game.settings.get(MODULE_ID, BAND_SETTING) !== false; } catch { return true; } };

export function registerFaixa() {
  game.settings.register(MODULE_ID, BAND_SETTING, {
    name: 'Faixa do combate', hint: 'Mostra no topo da tela quem age agora, a vida do grupo e a das ameaças em palavras.',
    scope: 'client', config: true, type: Boolean, default: true, onChange: () => refresh()
  });
}

const combatNow = () => game.combats?.viewed ?? game.combat ?? null;
const isGroup = c => !!(c.hasPlayerOwner ?? c.actor?.hasPlayerOwner) || Number(c.token?.disposition) === 1;
const entries = combat => [...(combat.turns ?? [])].map(c => {
  const pv = c.actor?.system?.attributes?.pv ?? {}, group = isGroup(c);
  return {
    id: c.id, name: c.name, img: c.token?.texture?.src ?? c.img ?? '', group, hidden: !!c.hidden, actor: c.actor,
    pv, pm: c.actor?.system?.attributes?.pm ?? {}, out: !!(c.isDefeated ?? c.defeated) || (!group && Number(pv.max) > 0 && Number(pv.value) <= 0)
  };
});

const face = (c, icon) => `<span class="t20tk-fx-face">${c.img && !/mystery-man/.test(c.img) && !/\.(webm|mp4|m4v)$/i.test(c.img) ? `<img src="${escapeHtml(c.img)}" alt="">` : ico(icon)}</span>`;
const bar = (key, v, label) => Number(v?.max) > 0 ? `<span class="t20tk-fx-bar" data-res="${key}"${key === 'pv' ? ` data-tone="${hpTone(v.value, v.max)}"` : ''}><i><i style="width:${barPct(v.value, v.max)}%"></i></i><b>${Number(v.value) || 0} ${label}</b></span>` : '';
const card = (c, body, icon, title) => `<button type="button" class="t20tk-fx-card${c.active ? ' is-now' : ''}${c.out ? ' is-out' : ''}" data-id="${escapeHtml(c.id)}"${c.active ? ' aria-current="true"' : ''} title="${escapeHtml(title)}">${face(c, icon)}
  <span class="t20tk-fx-info"><strong>${escapeHtml(c.name)}</strong>${body}<small>${c.hidden ? 'Oculto · ' : ''}${c.status}</small></span></button>`;
const allyCard = c => card(c, bar('pv', c.pv, 'PV') + bar('pm', c.pm, 'PM'), 'user', `Abrir a ficha de ${c.name}`);
const threatCard = gm => c => {
  const w = c.out ? lifeWord(0, 1) : lifeWord(c.pv.value, c.pv.max);
  return card(c, `<span class="t20tk-fx-life" data-tone="${w.tone}">${ico(c.out ? 'skull' : 'heart')}${w.label}${gm && Number(c.pv.max) ? ` · ${Number(c.pv.value) || 0}/${Number(c.pv.max)}` : ''}</span>`, 'skull', `O que o grupo sabe sobre ${c.name}`);
};

function html(combat) {
  const gm = !!game.user?.isGM, b = bandOf(entries(combat), combat.turn ?? 0, { gm });
  const side = (icon, title, list, draw) => list.length ? `<section class="t20tk-fx-side"><h3>${ico(icon)}${title}</h3><div>${list.map(draw).join('')}</div></section>` : '';
  const mine = gm || !!combat.combatant?.isOwner;
  return `${side('users', 'Grupo', b.group, allyCard)}
    <section class="t20tk-fx-turn" aria-live="polite"><small>Rodada ${Number(combat.round) || 1}</small><strong>${b.current ? `Vez de ${escapeHtml(b.current.name)}` : 'Vez de alguém oculto'}</strong>
      ${b.next ? `<span>Depois: ${escapeHtml(b.next.name)}</span>` : ''}${mine ? `<button type="button" class="t20tk-fx-end" data-end>${ico('right')} Encerrar a vez</button>` : ''}</section>
    ${side('skull', 'Ameaças', b.threats, threatCard(gm))}`;
}

async function onClick(ev) {
  const b = ev.target.closest('button'), combat = combatNow();
  if (!b || !combat) return;
  try {
    if ('end' in b.dataset) { b.disabled = true; return await combat.nextTurn(); }
    const c = combat.combatants.get(b.dataset.id);
    if (!c?.actor) return;
    if (!isGroup(c)) return await (await import('./estudo.js')).openStudy(c.actor);
    if (c.actor.testUserPermission(game.user, 'LIMITED')) c.actor.sheet?.render(true);
    else ui.notifications.info(`Você não tem acesso à ficha de ${c.actor.name}.`);
  } catch (error) { b.disabled = false; log(error); ui.notifications.error(error.message); }
}

/** No meio do espaço livre entre a coluna esquerda do Foundry e a barra lateral. */
function place(el) {
  const right = document.getElementById('ui-right')?.getBoundingClientRect?.(), left = document.getElementById('ui-left')?.getBoundingClientRect?.();
  const a = left && left.right < innerWidth / 2 ? left.right : 0, z = right && right.width && right.left > innerWidth / 2 ? right.left : innerWidth;
  el.style.left = `${(a + z) / 2}px`;
  el.style.maxWidth = `${Math.max(280, z - a - 24)}px`;
}
function draw() {
  const combat = on() ? combatNow() : null;
  if (!combat?.started || !combat.turns?.length) return removeLayer(ID);
  const fresh = !document.getElementById(ID), el = layer(ID, 't20tk-fx');
  if (!el) return;
  if (fresh) {
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Faixa do combate');
    el.addEventListener('click', onClick);
  }
  const f = document.activeElement?.closest?.(`#${ID} button`), key = f ? ('end' in f.dataset ? '[data-end]' : `[data-id="${f.dataset.id}"]`) : '';
  const old = [...el.querySelectorAll('.t20tk-fx-side > div')].map(x => x.scrollLeft);
  el.innerHTML = html(combat);
  [...el.querySelectorAll('.t20tk-fx-side > div')].forEach((x, i) => { x.scrollLeft = old[i] ?? 0; });
  for (const now of el.querySelectorAll('.is-now')) {
    const row = now.parentElement;
    if (now.offsetLeft < row.scrollLeft || now.offsetLeft + now.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = now.offsetLeft;
  }
  if (key) el.querySelector(key)?.focus();
  place(el);
}
let timer = null;
export function refresh() {
  clearTimeout(timer);
  timer = setTimeout(() => { try { draw(); } catch (error) { log(error); } }, 50);
}

let installed = false;
export function installFaixa() {
  if (installed) return;
  installed = true;
  for (const h of ['combatStart', 'updateCombat', 'deleteCombat', 'createCombatant', 'updateCombatant', 'deleteCombatant', 'canvasReady', 'collapseSidebar', 'renderCombatTracker']) Hooks.on(h, refresh);
  const fighting = actor => { if (document.getElementById(ID) && combatNow()?.combatants?.some(c => c.actor === actor || c.actor?.id === actor?.id)) refresh(); };
  Hooks.on('updateActor', fighting);
  Hooks.on('updateToken', token => fighting(token.actor));
  globalThis.addEventListener?.('resize', () => { if (document.getElementById(ID)) refresh(); });
  if (game.ready) refresh(); else Hooks.once('ready', refresh);
}
