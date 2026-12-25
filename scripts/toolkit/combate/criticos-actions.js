/**
 * Combate avançado, golpes na mesa (regras em criticos-rules.js): Efeitos Críticos, Ataques Mirados e Falhas Críticas.
 * Quem atacou rola as tabelas e posta o cartão; o botão Aplicar é do mestre ou do dono de quem sofre.
 * As três regras são opcionais e vêm desligadas (Regras da mesa).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorLevel } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { turnOf } from '../core/expiry.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { damageFormula } from '../mestre/mestre-rules.js';
import { chatCard } from '../ui/chat.js';
import { AIMS, PARTS, BOOK, COMPLICATIONS, GRADES, DAMAGE_COLUMNS, resolveCritical, effectText, resolveFumble, penaltyChanges } from './criticos-rules.js';

export const HIT_FLAG = 'golpeEfeitos';
export const WOUND_FLAG = 'ferimento';
const log = error => console.error('[T20 Toolkit] Combate avançado:', error);
const actorOf = async uuid => { const doc = uuid ? await fromUuid(uuid) : null; return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const actorNow = uuid => { const doc = uuid ? globalThis.fromUuidSync?.(uuid) : null; return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const conditionName = id => { const s = CONFIG.statusEffects?.find?.(e => e.id === id); return s ? game.i18n.localize(s.name ?? id) : id; };
const die = async f => (await new Roll(f).evaluate()).total;
export const hitCardOf = message => message?.flags?.[MODULE_ID]?.[HIT_FLAG] ?? null;

/* ---------- Ataques Mirados: linha na janela de uso ---------- */

const pendingAim = new Map();   // uuid do ator → { aim, at }

/**
 * Seletor "Mirar" na janela de ataque. O sistema só lê efeitos de uso, então o seletor marca por baixo os efeitos do
 * Toolkit "Mirando" (−5) ou "Mirando na cabeça" (−10).
 */
export function aimRow(app, list, { actor, limb, head }) {
  if (list.querySelector('[data-t20tk-aim]')) return;
  const boxes = { limb, head };
  for (const box of [limb, head]) box?.closest('li')?.setAttribute('hidden', '');
  list.insertAdjacentHTML('beforeend', `<li class="item flexrow t20tk-janela-row" data-t20tk-aim-row><h4 class="item-name">Mirar</h4>
    <select data-t20tk-aim aria-label="Parte do corpo mirada" title="${escapeHtml(BOOK.mirados)}"><option value="">Nada em especial</option>${Object.entries(AIMS).map(([id, a]) => `<option value="${id}">${escapeHtml(a.label)} (${String(a.penalty).replace('-', '−')})</option>`).join('')}</select></li>`);
  const select = list.querySelector('[data-t20tk-aim]');
  const check = (box, on) => { if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change', { bubbles: true })); } };
  select.addEventListener('change', () => {
    const penalty = AIMS[select.value]?.penalty ?? 0;
    check(boxes.limb, penalty === -5);
    check(boxes.head, penalty === -10);
  });
  const record = () => { if (select.value) pendingAim.set(actor.uuid, { aim: select.value, at: Date.now() }); else pendingAim.delete(actor.uuid); };
  const root = select.closest('.app, .application');
  root?.addEventListener('click', ev => { if (ev.target.closest?.('[data-button="use"]')) record(); }, true);
  select.closest('form')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') record(); }, true);
}

function takeAim(actor) {
  const p = actor && pendingAim.get(actor.uuid);
  if (!p) return '';
  pendingAim.delete(actor.uuid);
  return Date.now() - p.at < 15000 ? p.aim : '';
}

/* ---------- o ataque aconteceu ---------- */

function damageTypes(message) {
  const types = [];
  for (const r of message.rolls ?? []) {
    if (r?.options?.type !== 'damage') continue;
    for (const t of r.terms ?? []) { const f = t.options?.flavor ?? t.flavor; if (f && !/^dano/i.test(f)) types.push(f); }
  }
  const parts = message.flags?.tormenta20?.itemData?.rolls?.find?.(r => r.type === 'dano')?.parts ?? [];
  return [...parts.map(p => p?.[1]).filter(Boolean), ...types];
}

/** Falhas Críticas em todo ataque ou só no primeiro de cada personagem na rodada. */
const fumbledRounds = new Map();
function countsAsFirst(actor) {
  const t = turnOf(actor);
  if (!t.combat) return true;
  const key = `${t.combat}.${t.round}`, seen = fumbledRounds.get(actor.uuid) === key;
  fumbledRounds.set(actor.uuid, key);
  return !seen;
}

async function onAttack({ message, attack, rows, writer }) {
  if (!writer || !attack) return;
  const rules = getTableRules();
  const actor = message.speakerActor ?? null;
  const aim = takeAim(actor);
  const first = actor && rules.fumbles === 'first' ? countsAsFirst(actor) : true;
  if (rules.fumbles !== 'off' && attack.natural === 1 && actor?.type === 'character' && first) await postFumble(actor);
  if (!rules.critEffects && !(rules.aimedAttacks && aim)) return;
  const mult = Number(message.flags?.tormenta20?.itemData?.criticoX) || 2, types = damageTypes(message);
  const list = [];
  for (const row of rows.filter(r => r.verdict?.hit)) {
    const r = resolveCritical({
      aim: rules.aimedAttacks ? aim : '', crit: !!row.verdict.critical, full: rules.critEffects, mult, types,
      loc: await die('1d10'), sev: await die('1d10'), coin: await die('1d2')
    });
    if (r) list.push({ uuid: row.uuid, name: row.name, ...r, crit: !!row.verdict.critical, done: false });
  }
  if (list.length) await postHits(list);
}

const post = (title, tone, flag, note = '') => ChatMessage.create({
  speaker: { alias: 'Combate' }, content: chatCard({ tool: 'mesa', tone, title, note, html: '<div data-t20tk-golpe></div>' }), flags: { [MODULE_ID]: { [HIT_FLAG]: flag } }
});

const postHits = list => post(list.some(r => r.crit) ? 'Efeito crítico' : 'Ataque mirado', 'warning', { kind: 'golpe', rows: list });

/** Rola a Tabela 4-6 para `actor`. `valor`: resultado já rolado do d100. Devolve a mensagem. */
export async function postFumble(actor, valor = null) {
  const rolls = [valor ? Number(valor) : await die('1d100'), await die('1d100'), await die('1d100')];
  const lines = resolveFumble(rolls);
  if (!lines.length) throw new Error('T20 Toolkit: use um valor de 1 a 100.');
  return post(`${actor.name}: falha crítica`, 'error', { kind: 'falha', rows: [{ uuid: actor.uuid, name: actor.name, lines, done: false }] },
    'Se o efeito não couber na cena, ignore: o ataque só erra.');
}

/** Rola um efeito crítico avulso. `mirar`: parte do corpo; `tipos`: tipos de dano; `mult`: multiplicador da arma. */
export async function postCritical(target, { mirar = '', tipos = ['impacto'], mult = 2 } = {}) {
  if (!target) throw new Error('T20 Toolkit: informe quem sofreu o crítico.');
  if (mirar && !PARTS[mirar]) throw new Error(`T20 Toolkit: parte desconhecida: ${mirar}. Use: ${Object.keys(PARTS).join(', ')}.`);
  const r = resolveCritical({ aim: mirar, crit: true, full: true, mult, types: tipos, loc: await die('1d10'), sev: await die('1d10'), coin: await die('1d2') });
  return postHits([{ uuid: target.uuid, name: target.name, ...r, crit: true, done: false }]);
}

/* ---------- aplicar ---------- */

/** Ferimento: a condição da complicação, sem prazo, com o nome e como sarar; ou só as penalidades. */
async function applyWound(actor, e, place) {
  const def = COMPLICATIONS[e.id];
  const base = def.status ? (await ActiveEffect.implementation.fromStatusEffect(def.status)).toObject() : { img: 'icons/svg/blood.svg', changes: [] };
  delete base._id;
  const changes = def.skills ? penaltyChanges({ skills: def.skills }) : base.changes ?? [];
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    ...base, name: `${def.label} (${e.grade}): ${place}`, changes, description: `<p>${def.text}</p><p>${GRADES[e.grade]}</p>`,
    duration: {}, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [WOUND_FLAG]: { id: e.id, grau: e.grade, local: place } } }
  }]);
}

async function applyRow(actor, card, row) {
  if (card.kind === 'golpe') {
    for (const e of row.effects) {
      if (e.kind === 'complicacao') await applyWound(actor, e, row.label);
      else if (e.kind === 'condicao') await applyCondition(actor, e.id, e.duration ? { duracao: e.duration } : {});
    }
    return;
  }
  for (const line of row.lines) {
    for (const e of line.effects) {
      if (e.cond) await applyCondition(actor, e.cond, { duracao: e.dur });
      else if (e.pv) await actor.applyDamageV2(await new Roll(damageFormula(e.pv, e.type), {}, { type: 'damage' }).evaluate(), 1);
      else if (e.pm) await actor.spendMana(await die(e.pm), 0, false);
      else {
        const changes = penaltyChanges(e, { level: actorLevel(actor) || 1 });
        if (changes.length) await applyTimedEffect(actor, { name: 'Falha crítica', img: 'icons/svg/downgrade.svg', changes, description: `<p>${escapeHtml(line.text)}</p>` }, e.dur);
      }
    }
  }
}

const busy = new Set();
async function applyNow({ messageId, index }, user) {
  const message = game.messages.get(messageId), card = hitCardOf(message), row = card?.rows?.[index];
  if (!row) throw new Error('Cartão não encontrado.');
  const key = `${messageId}.${index}`;
  if (row.done || busy.has(key)) return false;
  const actor = await actorOf(row.uuid);
  if (!actor) throw new Error(`${row.name} não está mais na cena.`);
  if (!(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Só o mestre ou o dono da ficha aplica.');
  busy.add(key);
  try {
    await applyRow(actor, card, row);
    const rows = card.rows.map((r, i) => (i === index ? { ...r, done: true } : r));
    await message.update({ [`flags.${MODULE_ID}.==${HIT_FLAG}`]: { ...card, rows } });
  } finally { busy.delete(key); }
  return true;
}

/* ---------- cartão ---------- */

function rowHTML(card, row, index) {
  const automatic = card.kind === 'golpe' ? row.effects.some(e => e.kind !== 'texto') : row.lines.some(l => l.effects.length);
  const can = game.user?.isGM || actorNow(row.uuid)?.isOwner;
  const lines = card.kind === 'golpe'
    ? `<p class="t20tk-chat-sub">${escapeHtml(row.name)}: ${escapeHtml(row.label)}${row.severity ? `, severidade ${row.severity}` : ''} (${DAMAGE_COLUMNS[row.column]})</p><p class="t20tk-chat-note">${escapeHtml(row.effects.map(e => effectText(e, conditionName)).join('; '))}.</p>`
    : row.lines.map(l => `<p class="t20tk-chat-note"><b>${l.n}.</b> ${escapeHtml(l.text)}</p>`).join('');
  const act = row.done ? '<span class="t20tk-test-status" data-state="pass">Aplicado</span>'
    : automatic && can ? `<button type="button" data-t20tk-golpe-apply="${index}">Aplicar em ${escapeHtml(row.name)}</button>` : '';
  return `${lines}${act ? `<div class="t20tk-test-row">${act}</div>` : ''}`;
}

function decorate(message, html) {
  const card = hitCardOf(message), box = card && html?.querySelector?.('[data-t20tk-golpe]');
  if (!box) return;
  box.innerHTML = card.rows.map((r, i) => rowHTML(card, r, i)).join('');
  for (const b of box.querySelectorAll('[data-t20tk-golpe-apply]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    b.disabled = true;
    try { await gmCall('combate.golpe', { messageId: message.id, index: Number(b.dataset.t20tkGolpeApply) }); }
    catch (error) { log(error); ui.notifications.error(`Combate avançado: ${error.message}`); if (b.isConnected) b.disabled = false; }
  });
}

let installed = false;
export function installCriticos() {
  if (installed) return;
  installed = true;
  registerGmAction('combate.golpe', (payload, user) => applyNow(payload ?? {}, user));
  Hooks.on(hookName('attackResolved'), p => { onAttack(p).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
