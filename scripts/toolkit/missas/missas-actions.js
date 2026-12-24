/**
 * Missas — ganchos no Foundry (regras em missas-rules.js, janela em missas-app.js).
 *
 * - Usar um poder "Missa: …" na ficha abre a janela Celebrar Missa (opção missasJanela); o cartão do sistema não sai.
 * - Celebrar: o mestre ativo cria em cada participante um efeito por Missa ("Missa: Bênção da Vida"), com os bônus,
 *   a marca de fim (flag expiraDia: o dia de hoje + 1, ou + 7 na Súplica) e os PV/PM temporários. O celebrante paga
 *   T$ 25 por Missa, o Incenso é gasto e a Catedral conta o uso do dia. Sai um cartão no chat com Desfazer.
 * - Fim: a varredura de durações (condicoes-actions, no dayPass e quando o relógio anda) apaga os efeitos vencidos;
 *   com as durações desligadas, este arquivo apaga os de Missa. Os PV/PM temporários passam pelo núcleo
 *   (core/temporarios.js) com a fonte presa ao efeito: ao apagá-lo, saem (sem tirar o que veio de outro lugar).
 * - Superar as Limitações: botão "+1d6" nas rolagens de d20 de quem tem a Missa, mesmo depois de rolar.
 * - Compartilhar Milagre: botão no cartão da Missa para usar o poder concedido durante 1 rodada.
 * Jogador sem mestre conectado: a celebração entra na fila de pedidos do mestre.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorLevel, actorClasses, actorPowers, fold } from '../core/t20.js';
import { isActiveGM, registerGmAction, gmCall, QueuedRequest } from '../core/socket.js';
import { hookName } from '../core/events-rules.js';
import { clock, registerUseGate, usesLeft, spendActorUse } from '../core/events.js';
import { allowQueue } from '../mestre/mestre-rules.js';
import { toTC, canAfford, pay, receive } from '../core/wallet.js';
import { chatCard } from '../ui/chat.js';
import { grantTemp } from '../core/temporarios.js';
import {
  MISSA, MISSA_ITEMS, knownMissas, hasMasterCelebrant, maxParticipants, planMissa, missaBenefit, itemExtras,
  isMissaPower, missaOfPower, isD20Roll, missaAttribute, CELEBRATION_HOURS
} from './missas-rules.js';

export const SETTING_WINDOW = 'missasJanela';
export const SETTING_PAY = 'missasCobrar';
export const SETTING_TIME = 'missasTempo';
export const EFFECT_FLAG = 'missa';
export const CARD_FLAG = 'missa';
export const DAY_FLAG = 'expiraDia';     // o mesmo de condicoes-actions (dayExpired)
const CATHEDRAL_USE = 'missa-catedral';
const QUIET = { t20tkUndo: true };         // sem o cartão de PV/PM da Mesa

const log = error => console.error('[T20 Toolkit] Missas:', error);
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };
const num = v => Number(v) || 0;

/* ---------- configurações ---------- */

export function registerMissasSettings() {
  game.settings.register(MODULE_ID, SETTING_WINDOW, {
    name: 'Missas: usar o poder abre a janela',
    hint: 'Ao usar um poder "Missa: …" na ficha, abre a janela Celebrar Missa (participantes, custo e efeitos de um dia) em vez do cartão do sistema.',
    scope: 'world', config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, SETTING_PAY, {
    name: 'Missas: cobrar os materiais',
    hint: 'Desconta da bolsa do celebrante T$ 25 por poder de Missa aplicado na celebração (JdA p. 58).',
    scope: 'world', config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, SETTING_TIME, {
    name: 'Missas: passar uma hora',
    hint: 'O mestre que celebra (ou recebe o pedido) avança o relógio do mundo em uma hora, o tempo da Missa.',
    scope: 'world', config: true, type: Boolean, default: false
  });
}

/* ---------- leitura da ficha ---------- */

const attrOf = (actor, key) => num(actor?.system?.atributos?.[key]?.value);
// Variantes contam como clérigo (Heróis de Arton p. 21): o Usurpador também chega a Compartilhar Milagre no 17º.
const clericLevel = actor => actorClasses(actor).filter(c => ['clerigo', 'cruzado', 'frade', 'usurpador'].includes(c.key)).reduce((s, c) => s + c.level, 0);
const powerNames = actor => actorPowers(actor).map(p => p.name);
const findItem = (actor, match) => [...(actor?.items ?? [])].find(i => fold(i.name) === match || fold(i.name).startsWith(`${match} `));
const qtyOf = item => Math.max(0, num(item?.system?.qtd ?? 1));

/** Missas da ficha dos participantes (efeitos ativos): [{ effect, data }]. */
export const missaEffects = actor => [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[EFFECT_FLAG]).map(effect => ({ effect, data: effect.flags[MODULE_ID][EFFECT_FLAG] }));

/** Ids das Missas que a ficha já recebeu e ainda valem (a regra: a mesma Missa uma vez por dia). */
export const blockedFor = actor => [...new Set(missaEffects(actor).map(m => m.data.id))];

/** Catedral de um domínio do celebrante (regente ou conselheiro), se houver. */
async function cathedralOf(actor) {
  try {
    const D = await import('../dominios/dominios-actions.js');
    return D.getDomains().find(d => (d.buildings ?? []).includes('catedral') && D.domainPeople(d).includes(actor.id)) ?? null;
  } catch { return null; }
}

/** Poderes concedidos do celebrante (Compartilhar Milagre). */
export const grantedPowers = actor => actorPowers(actor).filter(p => fold(p.system?.tipo) === 'concedido');

/**
 * Tudo o que a janela precisa saber do celebrante.
 * `attr` = escolha do atributo das Missas quando a ficha tem Clérigo e Usurpador; `sab` = valor do atributo usado.
 */
export async function celebrantInfo(actor, { all = false, attr = '' } = {}) {
  const powers = powerNames(actor);
  const at = missaAttribute({ classes: actorClasses(actor), choice: attr });
  const value = attrOf(actor, at.key);
  const master = hasMasterCelebrant(powers);
  const cathedral = await cathedralOf(actor);
  const cajado = findItem(actor, MISSA_ITEMS.cajado.match);
  const incenso = findItem(actor, MISSA_ITEMS.incenso.match);
  return {
    actor, level: actorLevel(actor), sab: value, attr: at.key, attrOptions: at.options, attrReason: at.reason,
    clericLevel: clericLevel(actor), god: actor?.system?.detalhes?.divindade ?? '',
    master, max: maxParticipants({ sab: value, master }),
    known: knownMissas({ powers, god: actor?.system?.detalhes?.divindade ?? '', clericLevel: clericLevel(actor), all }),
    cathedral: cathedral ? { name: cathedral.name, left: usesLeft(actor, CATHEDRAL_USE, { per: 'dia', max: 1 }) } : null,
    cajado: cajado ? { id: cajado.id, name: cajado.name } : null,
    incenso: incenso && qtyOf(incenso) > 0 ? { id: incenso.id, name: incenso.name, qty: qtyOf(incenso) } : null,
    granted: grantedPowers(actor).map(p => ({ id: p.id, uuid: p.uuid, name: p.name, img: p.img })),
    dia: clock().dia
  };
}

/** Quem pode participar: o grupo, os tokens da cena e o próprio celebrante (sem repetir). */
export async function candidates(celebrant) {
  const list = new Map();
  const put = a => { if (a && !list.has(a.uuid) && ['character', 'npc'].includes(a.type)) list.set(a.uuid, a); };
  put(celebrant);
  try { const G = await import('../grupo/grupo-actions.js'); G.groupMembers().forEach(put); } catch {}
  for (const t of (globalThis.canvas?.scene ?? game.scenes?.viewed)?.tokens ?? []) put(t.actor);
  return [...list.values()].map(a => ({ uuid: a.uuid, id: a.id, name: a.name, img: a.img, type: a.type, blocked: blockedFor(a), group: false }));
}

/* ---------- celebrar ---------- */

const actorFrom = async uuid => {
  const doc = uuid ? await fromUuid(uuid) : null;
  return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null;
};

/** Monta o plano com o que a ficha diz (o cliente e o mestre chegam ao mesmo resultado). */
export function buildPlan(info, { missas = [], participants = [], cathedral = false, cajado = false, incenso = false, power = null } = {}) {
  const ok = new Set(info.known.filter(k => k.known).map(k => k.missa.id));
  const ids = missas.filter(id => ok.has(id));
  const pw = power ? info.granted.find(g => g.id === power || g.uuid === power) ?? null : null;
  return planMissa({
    missas: ids,
    participants: participants.map(p => ({ id: p.uuid, name: p.name, blocked: p.blocked ?? [] })),
    celebrant: {
      level: info.level, sab: info.sab, attr: info.attr, master: info.master, dia: info.dia, power: pw,
      cathedral: !!(cathedral && info.cathedral?.left), cajado: !!(cajado && info.cajado), incenso: !!(incenso && info.incenso)
    }
  });
}

/** Efeitos de um participante (um por Missa recebida). O primeiro carrega os PV/PM temporários dados. */
function effectsFor(person, plan, info, ctx) {
  const out = [];
  for (const b of plan.missas) {
    if (!person.gets.includes(b.id)) continue;
    const m = MISSA[b.id];
    const power = m.power ? ctx.power : null;
    const lines = [...b.lines, ...(power ? [`Poder: ${power.name}`] : []), ...(b.note ? [b.note] : [])];
    out.push({
      name: `Missa: ${m.name}`,
      img: ctx.img,
      origin: info.actor.uuid,
      transfer: false, disabled: false,
      changes: b.changes,
      description: `<p>${escapeHtml(m.text)}</p><p><b>Celebrante:</b> ${escapeHtml(info.actor.name)}. ${escapeHtml(lines.join(' · '))}</p>`,
      flags: {
        tormenta20: { onuse: false, durationScene: false },
        [MODULE_ID]: {
          [DAY_FLAG]: info.dia + b.days,
          [EFFECT_FLAG]: {
            id: b.id, name: m.name, celebrant: info.actor.name, celebrantUuid: info.actor.uuid, dia: info.dia, factor: plan.factor,
            uses: b.uses, usesMax: b.uses, power: power ? { name: power.name, uuid: power.uuid, img: power.img } : null,
            temp: { pv: 0, pm: 0 }, message: ctx.messageId ?? null
          }
        }
      }
    });
  }
  return out;
}

/** Mestre: aplica o plano nos participantes. Devolve [{ uuid, name, effects: [ids], pv, pm, skipped }]. */
async function applyPlan({ celebrant, missas, participants, cathedral, cajado, incenso, power, img, attr }, user) {
  const actor = await actorFrom(celebrant);
  if (!actor) throw new Error('Celebrante não encontrado.');
  if (!user?.isGM && !actor.testUserPermission?.(user, 'OWNER')) throw new Error(`Você não controla ${actor.name}.`);
  const info = await celebrantInfo(actor, { all: !!user?.isGM && !!power?.all, attr });
  const people = [];
  for (const uuid of participants ?? []) {
    const a = await actorFrom(uuid);
    if (a) people.push({ actor: a, uuid: a.uuid, name: a.name, blocked: blockedFor(a) });
  }
  const plan = buildPlan(info, { missas, participants: people, cathedral, cajado, incenso, power: power?.id ?? null });
  if (!plan.ok) throw new Error(plan.problems.join(' '));
  const ctx = { img: img || 'systems/tormenta20/icons/classes/clerigo.webp', power: info.granted.find(g => g.id === power?.id) ?? null };
  const out = [];
  for (const person of plan.people) {
    const target = people.find(p => p.uuid === person.id)?.actor;
    if (!target || !person.gets.length) { out.push({ uuid: person.id, name: person.name, effects: [], pv: 0, pm: 0, skipped: person.skipped }); continue; }
    const data = effectsFor(person, plan, info, ctx);
    data[0].flags[MODULE_ID][EFFECT_FLAG].temp = { pv: person.pv, pm: person.pm };
    const created = await target.createEmbeddedDocuments('ActiveEffect', data);
    // Os temporários ficam presos ao primeiro efeito: vencem quando ele é apagado (fim do dia ou Desfazer).
    const first = created[0];
    const names = plan.missas.filter(b => person.gets.includes(b.id) && (b.pv || b.pm)).map(b => b.name);
    const got = first && (person.pv || person.pm)
      ? await grantTemp(target, { id: `missa:${first.id}`, nome: `Missa${names.length ? `: ${names.join(', ')}` : ''}`, pv: person.pv, pm: person.pm, expira: 'efeito', efeito: first.id }, QUIET)
      : { pv: 0, pm: 0 };
    out.push({ uuid: target.uuid, name: target.name, effects: created.map(e => e.id), pv: got.pv, pm: got.pm, given: { pv: person.pv, pm: person.pm }, skipped: person.skipped });
  }
  if (setting(SETTING_TIME, false) && game.user.isGM) await game.time.advance(CELEBRATION_HOURS * 3600).catch(log);
  emit('missaCelebrated', { celebrant: actor, missas: plan.missas.map(b => b.id), participants: out, writer: true });
  return { applied: out, factor: plan.factor, cost: plan.cost, expira: plan.expira, days: plan.days };
}

/**
 * Celebra a Missa: confere, aplica (pelo mestre), paga, gasta o Incenso e a Catedral e posta o cartão.
 * @param {Actor} actor  celebrante
 * @param {{ missas: string[], participants: string[] (UUIDs), cathedral?, cajado?, incenso?, power?: string (id do poder concedido), all?, attr?: 'sab'|'car' }} o
 */
export async function celebrate(actor, o = {}) {
  if (!actor?.isOwner) throw new Error(`Você não controla ${actor?.name ?? 'essa ficha'}.`);
  const info = await celebrantInfo(actor, { all: !!o.all && game.user.isGM, attr: o.attr });
  const people = [];
  for (const uuid of o.participants ?? []) { const a = await actorFrom(uuid); if (a) people.push({ uuid: a.uuid, name: a.name, blocked: blockedFor(a) }); }
  const plan = buildPlan(info, { ...o, participants: people });
  if (!plan.ok) throw new Error(plan.problems.join(' '));
  const charge = setting(SETTING_PAY, true) !== false;
  const costTC = charge ? toTC(plan.cost) : 0;
  if (costTC && !canAfford(actor, costTC)) throw new Error(`${actor.name} não tem T$ ${plan.cost} para os materiais da Missa.`);
  const payload = {
    celebrant: actor.uuid, missas: plan.missas.map(b => b.id), participants: people.map(p => p.uuid),
    cathedral: !!o.cathedral, cajado: !!o.cajado, incenso: !!o.incenso, attr: info.attr,
    power: o.power ? { id: o.power, all: !!o.all } : (o.all ? { all: true } : null),
    img: actorPowers(actor).find(p => isMissaPower(p.name))?.img ?? ''
  };
  let result = null, queued = null;
  try { result = await gmCall('missas.aplicar', payload); }
  catch (error) { if (error instanceof QueuedRequest || error?.queued) queued = error; else throw error; }
  if (costTC) await pay(actor, costTC, { announced: true });
  if (o.incenso && info.incenso) {
    const item = actor.items.get(info.incenso.id);
    if (item) { const q = qtyOf(item); if (q > 1) await item.update({ 'system.qtd': q - 1 }); else await item.delete(); }
  }
  if (o.cathedral && info.cathedral?.left) await spendActorUse(actor, CATHEDRAL_USE, { per: 'dia', max: 1 }).catch(log);
  const message = await postMissaCard(actor, plan, result, { costTC, queued, payload, info });
  if (queued) ui.notifications?.info?.(queued.message);
  return { plan, result, message, queued: !!queued };
}

/* ---------- cartão ---------- */

async function postMissaCard(actor, plan, result, { costTC, queued, payload, info }) {
  const applied = result?.applied ?? plan.people.map(p => ({ uuid: p.id, name: p.name, effects: [], pv: 0, pm: 0, given: { pv: p.pv, pm: p.pm }, skipped: p.skipped }));
  const doubled = [info.master && 'Mestre Celebrante', payload.cathedral && info.cathedral?.left && 'Catedral'].filter(Boolean);
  const rows = [
    ['Missas', plan.missas.map(b => b.name).join(', ')],
    ['Efeitos', plan.missas.map(b => `${b.name}: ${b.lines.join(', ') || 'veja o texto'}`).join(' · ')],
    ['Duração', plan.days > 1 ? `${plan.days} dias` : 'até o fim do dia'],
    ['Materiais', costTC ? `T$ ${plan.cost}` : 'sem cobrança'],
    ['Dobro', doubled.length ? `${doubled.join(' e ')} (×${plan.factor})` : ''],
    ['Itens', [payload.cajado && info.cajado && 'Cajado de Pastor (+5 PV e +1 PM)', payload.incenso && info.incenso && 'Incenso gasto (+2 PM)'].filter(Boolean).join(' · ')]
  ];
  const items = applied.map(p => ({
    name: p.name,
    note: [p.given?.pv ? `${p.given.pv} PV temp.` : '', p.given?.pm ? `${p.given.pm} PM temp.` : '', p.skipped?.length ? `já recebeu hoje: ${p.skipped.join(', ')}` : ''].filter(Boolean).join(' · ') || 'bônus da Missa'
  }));
  const notes = plan.missas.map(b => b.note).filter(Boolean);
  const html = '<div class="t20tk-missa-actions" data-t20tk-missa="actions"></div>';
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({
      tool: 'missas', title: `Missa de ${actor.name}`, subtitle: queued ? 'Na fila: o mestre aplica quando entrar.' : `${applied.length} participante${applied.length === 1 ? '' : 's'}`,
      tone: queued ? 'warning' : 'success', rows, items, itemsTitle: 'Participantes', note: notes.join(' '), html
    }),
    flags: { [MODULE_ID]: { [CARD_FLAG]: { celebrant: actor.uuid, costTC, applied: applied.map(p => ({ uuid: p.uuid, name: p.name, effects: p.effects })), queued: !!queued, done: null, power: payload.power?.id ? payload.power.id : null } } }
  });
}

/** Mestre: desfaz a Missa do cartão (apaga os efeitos, devolve os PV/PM temporários e os T$). */
async function undoCard({ messageId }, user) {
  const message = game.messages.get(messageId);
  const card = message?.flags?.[MODULE_ID]?.[CARD_FLAG];
  if (!card) throw new Error('Cartão de Missa não encontrado.');
  if (card.done) return { done: card.done };
  const celebrant = await actorFrom(card.celebrant);
  if (!user?.isGM && !celebrant?.testUserPermission?.(user, 'OWNER')) throw new Error('Só o celebrante ou o mestre desfaz a Missa.');
  let removed = 0;
  for (const p of card.applied ?? []) {
    const a = await actorFrom(p.uuid);
    if (!a) continue;
    // Os efeitos daquele cartão (ou, na fila, os da mesma celebração pelo dia e celebrante).
    const ids = (p.effects ?? []).filter(id => a.effects.has(id));
    if (ids.length) { await a.deleteEmbeddedDocuments('ActiveEffect', ids); removed += ids.length; }
  }
  if (card.costTC && celebrant) await receive(celebrant, card.costTC, { announced: true });
  await message.update({ [`flags.${MODULE_ID}.${CARD_FLAG}.done`]: user?.name ?? game.user.name });
  emit('missaUndone', { message, removed, writer: true });
  return { removed };
}

export const undoMissa = messageId => gmCall('missas.desfazer', { messageId });

/* ---------- fim da Missa: os PV/PM temporários saem pelo núcleo (core/temporarios.js) ---------- */

/** Durações desligadas em Condições: as Missas acabam por conta própria. */
async function sweepMissas() {
  if (!isActiveGM() || setting('condicoesDuracao', true) !== false) return 0;
  const dia = clock().dia;
  const actors = new Set(game.actors ?? []);
  for (const s of game.scenes ?? []) for (const t of s.tokens ?? []) if (!t.actorLink && t.actor) actors.add(t.actor);
  let n = 0;
  for (const a of actors) {
    const ids = missaEffects(a).filter(m => Number(m.effect.flags[MODULE_ID][DAY_FLAG]) <= dia).map(m => m.effect.id);
    if (ids.length) { await a.deleteEmbeddedDocuments('ActiveEffect', ids).catch(log); n += ids.length; }
  }
  return n;
}

/* ---------- usos únicos ---------- */

const usable = (actor, id) => missaEffects(actor).find(m => m.data.id === id && num(m.data.uses) > 0) ?? null;

async function spendBenefit(actor, entry) {
  const left = Math.max(0, num(entry.data.uses) - 1);
  await entry.effect.update({ [`flags.${MODULE_ID}.${EFFECT_FLAG}.uses`]: left, name: left ? entry.effect.name : `${entry.effect.name} (usada)` });
  emit('missaBenefitUsed', { actor, missa: entry.data.id, left, writer: true });
  return left;
}

/** Roll de d20 + 1d6 já rolado (as opções e os dados do d20 continuam). */
async function addD6(old) {
  const d6 = await new Roll('1d6').evaluate();
  await game.dice3d?.showForRoll?.(d6, game.user, true);
  const data = old.toJSON();
  const OperatorTerm = foundry.dice.terms.OperatorTerm;
  const op = new OperatorTerm({ operator: '+' }).toJSON();
  op.evaluated = true;
  data.terms = [...data.terms, op, ...d6.terms.map(t => t.toJSON())];
  data.formula = `${old.formula} + 1d6`;
  data.total = num(old.total) + num(d6.total);
  const roll = foundry.dice.Roll.fromData(data);
  roll._total = num(old.total) + num(d6.total);
  return { roll, d6: d6.total };
}

/** Superar as Limitações: +1d6 no teste desta mensagem (a primeira rolagem com d20). */
export async function superar(messageId) {
  const message = game.messages.get(messageId);
  const roll = message?.rolls?.[0];
  if (!isD20Roll(roll)) throw new Error('Esta mensagem não tem um teste de d20.');
  const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors.get(message.speaker.actor) : null);
  const entry = usable(actor, 'superar');
  if (!entry) throw new Error(`${actor?.name ?? 'O personagem'} não tem Superar as Limitações para usar.`);
  if (!actor.isOwner) throw new Error(`Você não controla ${actor.name}.`);
  if (message.flags?.[MODULE_ID]?.missaSuperar) throw new Error('Este teste já recebeu o +1d6.');
  const { roll: next, d6 } = await addD6(roll);
  const { replaceRoll } = await import('../mesa/mesa-actions.js');
  if (message.isOwner) {
    await replaceRoll(message, 0, next, { kind: 'missa', user: game.user.name, title: roll.options?.title || '', from: roll.total, to: next.total, die: d6 });
    await message.update({ [`flags.${MODULE_ID}.missaSuperar`]: d6 });
  } else {
    await gmCall('missas.superar', { messageId, roll: next.toJSON(), from: roll.total, d6 });
  }
  const left = await spendBenefit(actor, entry);
  return { d6, total: next.total, left };
}

/** Compartilhar Milagre: usa o poder por 1 rodada (marca na ficha e o texto do poder no chat). */
export async function compartilhar(actor) {
  const entry = usable(actor, 'compartilhar');
  if (!entry) throw new Error(`${actor?.name ?? 'O personagem'} não tem Compartilhar Milagre para usar.`);
  if (!actor.isOwner) throw new Error(`Você não controla ${actor.name}.`);
  const power = entry.data.power;
  const item = power?.uuid ? await fromUuid(power.uuid).catch(() => null) : null;
  const left = await spendBenefit(actor, entry);
  const combat = game.combat?.started ? game.combat : null;
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Milagre compartilhado: ${power?.name ?? 'poder'}`, img: power?.img || item?.img || 'icons/svg/angel.svg', origin: power?.uuid ?? null,
    duration: combat ? { rounds: 1, combat: combat.id, startRound: combat.round, startTurn: combat.turn } : { seconds: 6, startTime: game.time.worldTime },
    flags: { tormenta20: { onuse: false, durationScene: !combat } }
  }]);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'missas', title: `${actor.name} usa ${power?.name ?? 'o poder'}`, subtitle: 'Compartilhar Milagre: 1 rodada, como devoto da divindade do celebrante.', note: `${left} uso${left === 1 ? '' : 's'} restante${left === 1 ? '' : 's'} hoje.`, html: item?.system?.description?.value ? `<div class="t20tk-missa-power">${item.system.description.value}</div>` : '' })
  });
  return { power: power?.name ?? null, left };
}

/* ---------- chat ---------- */

function button(label, iconName, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 't20tk-missa-btn';
  b.innerHTML = `<i class="fa-solid ${iconName}" inert></i> ${escapeHtml(label)}`;
  b.addEventListener('click', async ev => {
    ev.preventDefault(); b.disabled = true;
    try { await onClick(); } catch (error) { ui.notifications?.warn?.(error.message); b.disabled = false; }
  });
  return b;
}

function decorateCard(message, html) {
  const card = message.flags?.[MODULE_ID]?.[CARD_FLAG];
  const slot = html.querySelector('[data-t20tk-missa="actions"]');
  if (!card || !slot) return;
  slot.replaceChildren();
  if (card.done) { slot.insertAdjacentHTML('beforeend', `<span class="t20tk-missa-note">Desfeita por ${escapeHtml(card.done)}</span>`); return; }
  // Compartilhar Milagre: um botão para cada participante que o usuário controla e que ainda tem o uso.
  for (const p of card.applied ?? []) {
    const a = globalThis.fromUuidSync?.(p.uuid, { strict: false });
    const actor = a?.documentName === 'Actor' ? a : a?.actor;
    if (!actor?.isOwner) continue;
    const entry = usable(actor, 'compartilhar');
    if (entry) slot.append(button(`${actor.name}: usar ${entry.data.power?.name ?? 'o poder'} (${entry.data.uses})`, 'fa-hands-praying', () => compartilhar(actor)));
  }
  const celebrant = globalThis.fromUuidSync?.(card.celebrant, { strict: false });
  if (game.user.isGM || celebrant?.isOwner) slot.append(button('Desfazer', 'fa-rotate-left', () => undoMissa(message.id)));
}

function decorateRoll(message, html) {
  if (!message.rolls?.length || !isD20Roll(message.rolls[0]) || message.flags?.[MODULE_ID]?.missaSuperar) return;
  if (message.flags?.[MODULE_ID]?.[CARD_FLAG]) return;
  const actor = message.speakerActor ?? (message.speaker?.actor ? game.actors.get(message.speaker.actor) : null);
  if (!actor?.isOwner || !(message.isAuthor || game.user.isGM)) return;
  const entry = usable(actor, 'superar');
  if (!entry) return;
  const wrap = document.createElement('div');
  wrap.className = 't20tk-missa-actions t20tk-missa-actions--roll';
  wrap.append(button(`Superar as Limitações: +1d6 (${entry.data.uses})`, 'fa-hands-praying', () => superar(message.id)));
  (html.querySelector('.message-content') ?? html).append(wrap);
}

/* ---------- portão do poder ---------- */

async function gate(item, { actor }) {
  if (item?.type !== 'poder' || !isMissaPower(item.name) || setting(SETTING_WINDOW, true) === false) return true;
  if (!actor?.isOwner) return true;
  const { openMissas } = await import('./missas-app.js');
  await openMissas({ actor, pick: missaOfPower(item.name)?.id ?? null });
  return false;
}

/* ---------- instalação ---------- */

let installed = false;
export function installMissas() {
  if (installed) return;
  installed = true;
  allowQueue('missas.aplicar', 'Efeitos de Missa');
  registerUseGate('missas', gate);
  registerGmAction('missas.aplicar', (payload, user) => applyPlan(payload, user));
  registerGmAction('missas.desfazer', (payload, user) => undoCard(payload, user));
  registerGmAction('missas.superar', async ({ messageId, roll, from, d6 }, user) => {
    const message = game.messages.get(messageId);
    if (!message) throw new Error('Mensagem não encontrada.');
    const actor = message.speakerActor;
    if (!actor?.testUserPermission?.(user, 'OWNER')) throw new Error(`Você não controla ${actor?.name ?? 'esse personagem'}.`);
    const { replaceRoll } = await import('../mesa/mesa-actions.js');
    const next = foundry.dice.Roll.fromData(roll);
    await replaceRoll(message, 0, next, { kind: 'missa', user: user.name, title: message.rolls[0]?.options?.title || '', from, to: next.total, die: d6 });
    await message.update({ [`flags.${MODULE_ID}.missaSuperar`]: d6 });
    return { total: next.total };
  });
  Hooks.on(hookName('dayPass'), p => { if (p?.writer) sweepMissas().catch(log); });
  Hooks.on('updateWorldTime', (_t, dt) => { if (Number(dt) > 0) sweepMissas().catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    if (!html?.querySelector) return;
    try { decorateCard(message, html); decorateRoll(message, html); } catch (error) { log(error); }
  });
}

export { MISSA, missaBenefit, itemExtras };
