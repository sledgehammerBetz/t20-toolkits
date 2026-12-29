/**
 * Avisos de quando algo importante acontece (Figma, Chat, "Momentos grandes"):
 *  - a XP chegou: cartão para quem joga, com o plano do nível, e cartão do mestre com quem já subiu;
 *  - subiu de nível, novo patamar, queda a 0 PV e vitória total: aviso grande na tela, que fecha ao clicar.
 * O aviso grande sai da flag `momento` do cartão de chat: quem vê o cartão vê o aviso. Desliga em Regras da mesa.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorClasses, actorLevel, fold } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { chatCard } from '../ui/chat.js';
import { layer, removeLayer } from '../ui/camada.js';
import { ico } from '../ui/frame.js';
import { levelReached, newTier, planOf, tierAt } from './momentos-rules.js';

export const MOMENT = 'momento';
const LAYER = 't20tk-momento', LEVEL_CARD = 'nivelPronto', GROUP_CARD = 'nivelGrupo';
const log = error => console.error('[T20 Toolkit] Momentos:', error);
const on = () => !!getTableRules().moments;
const firstName = a => String(a?.name ?? '').replace(/^\[[^\]]*\]\s*/, '').split(' ')[0];
const isPC = a => a?.type === 'character' && !!a.hasPlayerOwner;

/** Flags do cartão que abre o aviso grande: { tipo, titulo, linha, nota, img, nivel, ator }. */
export const momentFlags = data => ({ [MODULE_ID]: { [MOMENT]: data } });

/** Aviso do nível aplicado pelo Planejador. */
export function levelMoment(actor, level, cls = '') {
  const tier = newTier(level);
  return momentFlags({
    tipo: tier ? 'patamar' : 'nivel', nivel: level, ator: actor.uuid, img: actor.img ?? '',
    titulo: tier ? tier.label : `Nível ${level}`, linha: tier ? `${firstName(actor)} chegou ao nível ${level}. Este patamar vai até o ${tier.to}.` : actor.name, nota: cls
  });
}

/* ---------- aviso grande ---------- */

const queue = [];
let timer = null;

function closeMoment() {
  clearTimeout(timer);
  timer = null;
  removeLayer(LAYER);
  document.removeEventListener('keydown', onKey, true);
  if (queue.length) showMoment(queue.shift());
}
const onKey = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); closeMoment(); } };

const face = m => (m.img && !/mystery-man/.test(m.img) ? `<img src="${escapeHtml(m.img)}" alt="">` : ico({ caiu: 'skull', vitoria: 'castle' }[m.tipo] ?? 'user'));

function tierHTML(m) {
  const own = m.ator ? fromUuidSync(m.ator)?.isOwner : false;
  return `<section class="t20tk-mo-tier"><div class="t20tk-mo-spine" aria-hidden="true"><span class="t20tk-mo-stars">${'<i></i>'.repeat(11)}</span><em>Novo patamar</em><b>${m.nivel}</b></div>
    <div class="t20tk-mo-tiertext"><h2>${escapeHtml(m.titulo)}</h2><p><b>${escapeHtml(m.linha)}</b></p>
      <p>O Aumento de Atributo volta a valer para todos os atributos, mesmo os que você já aumentou no patamar anterior.</p>
      ${m.nota ? `<p class="t20tk-mo-tags"><span>${escapeHtml(m.nota)}</span><span>PV e PM do nível</span></p>` : ''}
      <div class="t20tk-mo-btns">${own ? '<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-mo="plan">Planejar o próximo nível</button>' : ''}<button type="button" class="t20tk-ui-button" data-mo="close">${own ? 'Depois' : 'Fechar'}</button></div></div></section>`;
}

export function showMoment(m) {
  if (!m || !globalThis.document?.body) return;
  if (document.getElementById(LAYER)) { if (queue.length < 5) queue.push(m); return; }
  const el = layer(LAYER, 't20tk-mo');
  el.dataset.tipo = m.tipo;
  el.setAttribute('role', 'status');
  el.innerHTML = m.tipo === 'patamar' ? tierHTML(m) : `<button type="button" class="t20tk-mo-card" data-mo="close" title="Clique para fechar">
      <span class="t20tk-mo-face"><span>${face(m)}</span></span><strong>${escapeHtml(m.titulo)}</strong><b>${escapeHtml(m.linha ?? '')}</b>${m.nota ? `<small>${escapeHtml(m.nota)}</small>` : ''}</button>`;
  el.addEventListener('click', async ev => {
    const act = ev.target.closest('[data-mo]')?.dataset.mo;
    if (act === 'plan') { const actor = fromUuidSync(m.ator); closeMoment(); return openPlan(actor).catch(log); }
    if (act === 'close' || !ev.target.closest('.t20tk-mo-tier')) closeMoment();
  });
  document.addEventListener('keydown', onKey, true);
  timer = setTimeout(closeMoment, m.tipo === 'patamar' ? 20000 : 6000);
}

function onCreate(message) {
  const f = message?.flags?.[MODULE_ID];
  if (!f || !on() || message.visible === false) return;
  if (f[MOMENT]) return showMoment(f[MOMENT]);
  if (f.downed === 'caido' || f.downed === 'morto') {
    const actor = message.speakerActor ?? game.actors?.get?.(message.speaker?.actor);
    if (isPC(actor)) showMoment({ tipo: 'caiu', titulo: f.downed === 'morto' ? 'Morreu' : 'Caiu', linha: f.downed === 'morto' ? actor.name : `${firstName(actor)} está com 0 PV`, nota: f.downed === 'morto' ? '' : 'Sangrando: precisa de ajuda', img: actor.img });
  }
}

/* ---------- a XP chegou ---------- */

/** O que o plano traz no próximo nível, com nomes e PV e PM de antes e depois. */
export async function nextLevelPlan(actor) {
  const level = actorLevel(actor) + 1;
  const entry = actor.getFlag(MODULE_ID, 'plan')?.levels?.[level];
  const cls = actorClasses(actor).find(c => fold(c.name) === fold(entry?.cls ?? ''));
  const plan = planOf(entry, (cls?.level ?? 0) + 1);
  if (!plan) return { level, plan: null, missing: ['Classe do nível'], names: [], given: [] };
  const { getPlannerIndex } = await import('../core/spell-index.js');
  const index = await getPlannerIndex();
  const src = cls?.item?.system ?? null, ref = index.classes.find(c => c.key === fold(plan.cls));
  const con = Number(actor.system?.atributos?.con?.value) || 0;
  const pv = Number(actor.system?.attributes?.pv?.max) || 0, pm = Number(actor.system?.attributes?.pm?.max) || 0;
  return {
    level, plan, missing: plan.missing, given: plan.given,
    names: plan.picked.map(u => index.powerByUuid.get(u)?.name).filter(Boolean),
    pv: [pv, pv + Math.max(1, (Number(src?.pvPorNivel ?? ref?.pv) || 0) + con)], pm: [pm, pm + (Number(src?.pmPorNivel ?? ref?.pm) || 0)]
  };
}

const owners = actor => game.users.filter(u => actor.testUserPermission(u, 'OWNER')).map(u => u.id);

/** Cartão de quem joga: o plano pronto (Aplicar) ou o que falta escolher. */
export async function postLevelReady(actor) {
  const n = await nextLevelPlan(actor);
  const ready = !!n.plan && !n.missing.length;
  const line = (icon, name, note, tone = '') => `<li${tone ? ` data-tone="${tone}"` : ''}>${ico(icon)}<b>${escapeHtml(name)}</b><small>${escapeHtml(note)}</small></li>`;
  const gain = (icon, label, [a, b]) => `<span>${ico(icon)}<small>${label}</small>${a}<b>→ ${b}</b></span>`;
  const html = `<div class="t20tk-mo-chat">${ready ? `<p class="t20tk-mo-gains">${gain('heart', 'PV', n.pv)}${gain('mana', 'PM', n.pm)}</p>` : `<p>${n.plan ? `O plano deste nível ainda tem ${n.missing.length === 1 ? 'uma vaga aberta' : `${n.missing.length} vagas abertas`}.` : 'Este nível ainda não tem plano.'}</p>`}
    <ul>${ready ? [...n.names.map(x => line('star', x, 'do seu plano')), ...n.given.map(x => line('swords', x, 'da classe'))].join('') : n.missing.map(x => line('alert', x, 'falta escolher', 'warn')).join('')}</ul>
    <p class="t20tk-mo-chatbtns"><button type="button" data-t20tk-nivel="open">${ready ? 'Rever' : 'Abrir o plano'}</button><button type="button" class="is-main" data-t20tk-nivel="${ready ? 'apply' : 'choose'}">${ready ? 'Aplicar meu plano' : 'Escolher agora'}</button></p></div>`;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), whisper: owners(actor),
    content: chatCard({ tool: 'planner', title: `Nível ${n.level}`, subtitle: `${actor.name} · ${ready ? 'seu plano está pronto' : n.plan ? (n.missing.length === 1 ? 'falta uma escolha' : `faltam ${n.missing.length} escolhas`) : 'sem plano'}`, html }),
    flags: { [MODULE_ID]: { [LEVEL_CARD]: { ator: actor.uuid, nivel: n.level } } }
  });
}

async function openPlan(actor) {
  if (!actor) return null;
  return (await import('../planner/planner-app.js')).openPlanner({ actor });
}

const pending = new Map();
let gather = null;

/** Vários do grupo sobem juntos: um cartão só para o mestre. */
function leveled(actor, level) {
  pending.set(actor.uuid, level);
  clearTimeout(gather);
  gather = setTimeout(async () => {
    const list = [...pending];
    pending.clear();
    for (const [uuid] of list) { const a = await fromUuid(uuid); if (a) await postLevelReady(a).catch(log); }
    if (game.user?.isGM && list.length) await ChatMessage.create({
      whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id),
      content: chatCard({ tool: 'grupo', title: list.length > 1 ? 'O grupo subiu' : 'Hora de subir de nível', subtitle: 'Só o mestre vê', html: '<div class="t20tk-mo-chat" data-t20tk-group></div>' }),
      flags: { [MODULE_ID]: { [GROUP_CARD]: list.map(([ator, nivel]) => ({ ator, nivel })) } }
    });
  }, 700);
}

/** Situação de cada um no cartão do mestre, lida das fichas na hora de desenhar. */
function groupRows(list) {
  return list.map(({ ator, nivel }) => {
    const a = fromUuidSync(ator);
    if (!a) return null;
    if (actorLevel(a) >= nivel) return { a, tone: 'ok', icon: 'check', text: 'Já subiu' };
    const entry = a.getFlag?.(MODULE_ID, 'plan')?.levels?.[nivel];
    const cls = actorClasses(a).find(c => fold(c.name) === fold(entry?.cls ?? ''));
    const plan = planOf(entry, (cls?.level ?? 0) + 1);
    if (!plan) return { a, tone: '', icon: 'clock', text: 'Sem plano', wait: true };
    return plan.missing.length ? { a, tone: 'warn', icon: 'alert', text: `Falta${plan.missing.length > 1 ? 'm' : ''} ${plan.missing.length} escolha${plan.missing.length > 1 ? 's' : ''}`, wait: true } : { a, tone: '', icon: 'star', text: 'Plano pronto', wait: true };
  }).filter(Boolean);
}

function decorate(message, html) {
  const f = message?.flags?.[MODULE_ID];
  if (!f || !html?.querySelector) return;
  const group = f[GROUP_CARD], card = f[LEVEL_CARD];
  if (group) {
    const box = html.querySelector('[data-t20tk-group]');
    if (!box) return;
    const rows = groupRows(group);
    box.innerHTML = `<ul class="is-rows">${rows.map(r => `<li${r.tone ? ` data-tone="${r.tone}"` : ''}><b>${escapeHtml(firstName(r.a))}</b><small>${ico(r.icon)}${escapeHtml(r.text)}</small></li>`).join('')}</ul>
      <p class="t20tk-mo-chatbtns"><button type="button" data-t20tk-nivel="refresh">Atualizar</button><button type="button" class="is-main" data-t20tk-nivel="remind" ${rows.some(r => r.wait) ? '' : 'disabled'}>Lembrar quem falta</button></p>`;
  }
  if (!group && !card) return;
  const actor = card ? fromUuidSync(card.ator) : null;
  if (card && (!actor?.isOwner || actorLevel(actor) >= card.nivel)) for (const b of html.querySelectorAll('[data-t20tk-nivel]')) b.disabled = true;
  for (const b of html.querySelectorAll('[data-t20tk-nivel]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    b.disabled = true;
    try {
      const act = b.dataset.t20tkNivel;
      if (act === 'refresh') decorate(message, html);
      else if (act === 'remind') for (const r of groupRows(group).filter(x => x.wait)) await postLevelReady(r.a);
      else {
        const app = await openPlan(actor);
        if (act === 'apply') await app?.applyLevel?.(card.nivel);
      }
    } catch (error) { log(error); ui.notifications.error(error.message); }
    if (b.isConnected) b.disabled = false;
  });
}

let installed = false;
export function installMomentos() {
  if (installed) return;
  installed = true;
  Hooks.on('createChatMessage', message => { try { onCreate(message); } catch (error) { log(error); } });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  Hooks.on('preUpdateActor', (actor, change, options) => {
    if (foundry.utils.getProperty(change, 'system.attributes.nivel.xp.value') !== undefined) options.t20tkXp = Number(actor.system?.attributes?.nivel?.xp?.value) || 0;
  });
  Hooks.on('updateActor', (actor, change, options, userId) => {
    if (userId !== game.user?.id || options?.t20tkXp === undefined || !isPC(actor) || !getTableRules().moments) return;
    const level = levelReached(actorLevel(actor), options.t20tkXp, Number(actor.system?.attributes?.nivel?.xp?.value) || 0);
    if (level) leveled(actor, level);
  });
}

export { tierAt };
