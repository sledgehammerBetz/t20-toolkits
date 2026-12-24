/**
 * Combate avançado, morte na mesa (regras em morte-rules.js). Quem muda os PV da ficha chama `onDown` (ataques-actions.js),
 * que troca a queda normal pela da regra ligada. O teste de Constituição e os primeiros socorros ficam num cartão.
 * Só vale para personagens. Regras opcionais, desligadas por padrão.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorLevel } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { clock } from '../core/events.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { grantTemp } from '../core/temporarios.js';
import { patamar } from '../bases/bases-rules.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { chatCard, postCard } from '../ui/chat.js';
import { installAmeacasMorte } from './ameacas-morte.js';
import { holdEpitaph } from '../dragao/indole-actions.js';
import { dyingState, fallDown, deathDC, deathOutcome, OUTCOME_TEXT, injuryChanges, healInjuries, woundAttr, DEFY, BOOK } from './morte-rules.js';

export const DEATH_FLAG = 'morte';
export const INJURY_FLAG = 'lesoes';
const CARD_FLAG = 'morteCartao';
const DEFY_FLAG = 'morteDesafio';
/** Opção do update que a própria regra faz (não conta como queda nova). */
export const OPT = 't20tkMorte';
const log = error => console.error('[T20 Toolkit] Morte:', error);
const actorOf = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const canUse = (actor, user) => !!(user?.isGM || actor?.testUserPermission?.(user, 'OWNER'));

export const stateOf = actor => dyingState(actor?.flags?.[MODULE_ID]?.[DEATH_FLAG], clock().cena);
const saveState = (actor, state) => actor.update({ [`flags.${MODULE_ID}.==${DEATH_FLAG}`]: state });
/** Está desafiando a morte nesta cena? */
export const isDefying = actor => !!getTableRules().defyDeath && stateOf(actor).desafio === clock().cena;
/** PM a mais no limite por habilidade de quem desafia a morte. */
export const defyLimit = actor => (isDefying(actor) ? DEFY.limit : 0);

/* ---------- lesões ---------- */

const injuryEffect = actor => [...(actor?.effects ?? [])].find(e => e.flags?.[MODULE_ID]?.[INJURY_FLAG]) ?? null;
export const injuriesOf = actor => Number(injuryEffect(actor)?.flags?.[MODULE_ID]?.[INJURY_FLAG]) || 0;

/** Deixa a ficha com `n` lesões (0 tira o efeito). Devolve `n`. */
export async function setInjuries(actor, n) {
  const count = Math.max(0, Math.floor(Number(n)) || 0), old = injuryEffect(actor);
  if (!count) { if (old) await old.delete(); return 0; }
  const data = {
    name: `Lesões: ${count}`, img: 'icons/svg/blood.svg', changes: injuryChanges(count),
    description: `<p>−2 em testes de perícia por lesão. Cada noite de sono recupera uma, ou duas com cuidados prolongados (${BOOK.lesoes}).</p>`,
    flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [INJURY_FLAG]: count } }
  };
  if (old) await old.update(data); else await actor.createEmbeddedDocuments('ActiveEffect', [data]);
  return count;
}

/** Sofre uma lesão, ou um ferimento permanente (−1 num atributo sorteado) no modo mais duro. Devolve o texto. */
export async function sufferInjury(actor, mode = getTableRules().injuries) {
  if (mode !== 'permanente') return `Lesão: agora tem ${await setInjuries(actor, injuriesOf(actor) + 1)}.`;
  const [key, label] = woundAttr((await new Roll('1d6').evaluate()).total);
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Ferimento permanente: ${label}`, img: 'icons/svg/bones.svg', changes: [{ key: `system.atributos.${key}.bonus`, mode: 2, value: '-1', priority: 0 }],
    description: '<p>−1 no atributo. Desejo ou Intervenção Divina curam, uma vez cada uma na vida do personagem.</p>',
    flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { ferimentoPermanente: key } }
  }]);
  return `Ferimento permanente: −1 em ${label}.`;
}

/* ---------- queda a 0 PV ---------- */

async function postDeathTest(actor, state) {
  const cd = deathDC(state);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
    content: chatCard({ tool: 'mesa', tone: 'error', title: `${actor.name} está moribundo`, html: '<div data-t20tk-morte></div>', note: BOOK.morte }),
    flags: { [MODULE_ID]: { [CARD_FLAG]: { uuid: actor.uuid, cd, done: '', text: '' } } }
  });
}

/** O personagem morreria: morre de verdade, ou fica fora da cena se a mesa usa Desafiando a Morte e ele não desafiou. */
async function settleDeath(actor, before, after) {
  if (getTableRules().defyDeath && !isDefying(actor)) {
    await removeCondition(actor, 'sangrando').catch(log);
    if (!actor.statuses?.has?.('inconsciente')) await applyCondition(actor, 'inconsciente');
    await postCard(actor, { tool: 'mesa', tone: 'warning', title: `${actor.name} está fora da cena`, rows: [['PV', `${before} → ${after}`]], note: `Não morre: fica fora do jogo até a próxima cena, mesmo se for curado. O mestre pode tirar 1 ponto permanente de um atributo (${BOOK.desafio}).` });
    return;
  }
  if (await holdEpitaph(actor)) return;
  await applyCondition(actor, 'morto');
  await postCard(actor, { tool: 'mesa', tone: 'error', title: `${actor.name} morreu`, rows: [['PV', `${before} → ${after}`]] });
}

/**
 * Os PV de um personagem mudaram. Devolve true quando a regra opcional já resolveu a queda (a normal não roda).
 * `dead`: a queda normal seria a morte.
 */
export async function onDown(actor, { before, after, dead = false } = {}) {
  const rules = getTableRules();
  if (actor?.type !== 'character' || !(rules.altDeath || rules.defyDeath || rules.injuries !== 'off' || rules.epitaph)) return false;
  if (rules.altDeath) {
    const state = stateOf(actor);
    if (after > 0) { if (state.ativo) await saveState(actor, { ...state, ativo: false }); return false; }
    if (after >= before) return true;
    // Não há PV negativos: para em 0.
    if (after < 0) await actor.update({ 'system.attributes.pv.value': 0 }, { [OPT]: true, t20tkUndo: true });
    if (before > 0 || !state.ativo) {
      const next = fallDown(state);
      await saveState(actor, next);
      if (!actor.statuses?.has?.('inconsciente')) await applyCondition(actor, 'inconsciente');
      await postCard(actor, { tool: 'mesa', tone: 'error', title: `${actor.name} caiu: inconsciente e moribundo`, rows: [['PV', `${before} → 0`], ['Teste', `Constituição CD ${deathDC(next)} no início do turno e sempre que sofrer dano`]] });
      return true;
    }
    await postDeathTest(actor, state);
    return true;
  }
  if (rules.injuries !== 'off' && before > 0 && after <= 0) {
    const text = await sufferInjury(actor, rules.injuries);
    await postCard(actor, { tool: 'mesa', tone: 'warning', title: `${actor.name} se feriu ao cair`, note: text });
  }
  if (rules.defyDeath && dead) { await settleDeath(actor, before, after); return true; }
  if (dead && await holdEpitaph(actor)) return true;
  return false;
}

/* ---------- teste de morte ---------- */

const queues = new Map();
function queued(id, fn) {
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(id, run);
  run.finally(() => { if (queues.get(id) === run) queues.delete(id); }).catch(() => null);
  return run;
}

/** Mestre: fecha o cartão com o teste de Constituição (`action` teste) ou os primeiros socorros (`action` cura). */
function resolveCard({ messageId, action, total }, user) {
  return queued(messageId, async () => {
    const message = game.messages.get(messageId), card = message?.flags?.[MODULE_ID]?.[CARD_FLAG];
    if (!card) throw new Error('Cartão não encontrado.');
    if (card.done) return false;
    const actor = await actorOf(card.uuid);
    if (!actor) throw new Error('Personagem não encontrado.');
    if (action === 'teste' && !canUse(actor, user)) throw new Error('Você não controla esse personagem.');
    const n = Number(total);
    if (!Number.isFinite(n)) throw new Error('Resultado inválido.');
    const close = (done, text) => message.update({ [`flags.${MODULE_ID}.==${CARD_FLAG}`]: { ...card, done, text } });
    const state = stateOf(actor);
    if (!state.ativo) { await close('fim', 'Já não está moribundo.'); return true; }
    if (action === 'cura') {
      if (n < card.cd) { ui.notifications?.info?.(`Primeiros socorros em ${actor.name}: falhou (${n}).`); return false; }
      await saveState(actor, { ...state, ativo: false });
      await close('socorro', OUTCOME_TEXT.socorro);
      return true;
    }
    const outcome = deathOutcome(n, card.cd);
    await saveState(actor, { ...state, testes: state.testes + 1, ativo: ['lesao', 'continua'].includes(outcome) });
    const permanent = outcome === 'lesao' && getTableRules().injuries === 'permanente';
    let extra = '';
    if (outcome === 'lesao') extra = ` ${await sufferInjury(actor)}`;
    await close(outcome, `${n} contra CD ${card.cd}. ${OUTCOME_TEXT[permanent ? 'permanente' : outcome]}${extra}`);
    if (outcome === 'acorda') await actor.update({ 'system.attributes.pv.value': 1 });
    if (outcome === 'morre') await settleDeath(actor, 0, 0);
    return true;
  });
}

async function rollOnCard(message, action, event) {
  const card = message.flags[MODULE_ID][CARD_FLAG], target = await actorOf(card.uuid);
  const own = [...(canvas?.tokens?.controlled ?? []).map(t => t.actor), game.user.character].filter(Boolean);
  const roller = action === 'teste' ? target : own.find(a => a.isOwner && a.uuid !== target?.uuid);
  if (!roller) { ui.notifications.warn('Selecione o token de quem presta os primeiros socorros.'); return; }
  const options = { message: false, event: { shiftKey: !!event?.shiftKey } };
  const roll = action === 'teste' ? await roller.rollAtributo('con', options) : await roller.rollPericia('cura', options);
  if (!roll) return;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: roller }), flavor: action === 'teste' ? `Constituição (CD ${card.cd}) para não morrer` : `Cura (CD ${card.cd}) em ${escapeHtml(target?.name ?? '')}`,
    flags: { [MODULE_ID]: { roll: action === 'teste' ? { kind: 'atributo', key: 'con' } : { kind: 'pericia', key: 'cura' } } }
  });
  await gmCall('combate.morte', { messageId: message.id, action, total: roll.total });
}

/* ---------- Desafiando a Morte ---------- */

/** O personagem desafia a morte até o fim da cena: +2 no limite de PM e 2d6 PM temporários por patamar. */
export async function defyDeath(actor) {
  if (!getTableRules().defyDeath) throw new Error('T20 Toolkit: a regra Desafiando a Morte está desligada nas Regras da mesa.');
  if (actor?.type !== 'character' || !actor.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.');
  if (isDefying(actor)) return null;
  const roll = await new Roll(DEFY.dice(patamar(actorLevel(actor)))).evaluate();
  await saveState(actor, { ...stateOf(actor), desafio: clock().cena });
  await grantTemp(actor, { id: 'desafiando-a-morte', nome: 'Desafiando a Morte', pm: roll.total, expira: 'cena' });
  await postCard(actor, { tool: 'mesa', tone: 'warning', title: `${actor.name} desafia a morte`, rows: [['PM temporários', `${roll.total} (${roll.formula})`], ['Limite de PM', `+${DEFY.limit}`]], note: 'Até o fim da cena. Se chegar ao limite de PV negativos, morre de verdade.' });
  return roll.total;
}

async function offerDefy(combat) {
  const uuids = [...new Set([...(combat?.combatants ?? [])].filter(c => c.actor?.type === 'character' && c.actor.hasPlayerOwner).map(c => c.actor.uuid))];
  if (!uuids.length) return;
  await ChatMessage.create({
    speaker: { alias: 'Combate' }, content: chatCard({ tool: 'mesa', title: 'Desafiar a morte?', html: '<div data-t20tk-desafio></div>', note: `Só numa cena com risco real, e o mestre pode vetar (${BOOK.desafio}).` }),
    flags: { [MODULE_ID]: { [DEFY_FLAG]: { uuids, cena: clock().cena } } }
  });
}

/* ---------- cartões e ganchos ---------- */

function bind(button, fn) {
  button.addEventListener('click', async ev => {
    ev.preventDefault();
    button.disabled = true;
    try { await fn(ev); } catch (error) { log(error); ui.notifications.error(error.message); }
    if (button.isConnected) button.disabled = false;
  });
}

function decorate(message, html) {
  const flags = message.flags?.[MODULE_ID] ?? {};
  const card = flags[CARD_FLAG], box = card && html?.querySelector?.('[data-t20tk-morte]');
  if (box) {
    const mine = canUse(actorNow(card.uuid), game.user);
    box.innerHTML = card.done ? `<p class="t20tk-chat-note"><b>${escapeHtml(card.text)}</b></p>`
      : `<div class="t20tk-test-row"><button type="button" data-t20tk-morte-act="teste" ${mine ? '' : 'disabled'}>Constituição (CD ${card.cd})</button><button type="button" data-t20tk-morte-act="cura">Primeiros socorros: Cura (CD ${card.cd})</button></div>`;
    for (const b of box.querySelectorAll('[data-t20tk-morte-act]')) bind(b, ev => rollOnCard(message, b.dataset.t20tkMorteAct, ev));
  }
  const defy = flags[DEFY_FLAG], row = defy && html?.querySelector?.('[data-t20tk-desafio]');
  if (row) {
    row.innerHTML = `<div class="t20tk-test-row">${defy.uuids.map(u => { const a = actorNow(u); return a ? `<button type="button" data-t20tk-desafio-de="${escapeHtml(u)}" ${a.isOwner && defy.cena === clock().cena ? '' : 'disabled'}>${escapeHtml(a.name)}</button>` : ''; }).join('')}</div>`;
    for (const b of row.querySelectorAll('[data-t20tk-desafio-de]')) bind(b, () => defyDeath(actorNow(b.dataset.t20tkDesafioDe)));
  }
}

async function onNightRest({ actor, modificador = 1, cuidados = false } = {}) {
  const n = injuriesOf(actor);
  // Na Morte Alternativa só a noite em condição normal ou melhor recupera.
  if (!n || !actor.isOwner || (getTableRules().altDeath && modificador < 1)) return;
  const left = await setInjuries(actor, healInjuries(n, { care: cuidados }));
  await postCard(actor, { tool: 'mesa', tone: 'success', title: `${actor.name} se recupera das lesões`, note: left ? `Restam ${left}.` : 'Não tem mais lesões.' });
}

let installed = false;
export function installMorte() {
  if (installed) return;
  installed = true;
  installAmeacasMorte();
  registerGmAction('combate.morte', (payload, user) => resolveCard(payload ?? {}, user));
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  Hooks.on(hookName('turnStart'), p => {
    if (!p?.writer || !p.actor || !getTableRules().altDeath) return;
    const state = stateOf(p.actor);
    if (state.ativo) postDeathTest(p.actor, state).catch(log);
  });
  Hooks.on(hookName('roundStart'), p => { if (p?.writer && Number(p.round) === 1 && getTableRules().defyDeath) offerDefy(p.combat).catch(log); });
  Hooks.on('t20Toolkit.nightRest', p => { onNightRest(p).catch(log); });
}
