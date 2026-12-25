/**
 * Regras opcionais da Dragão Brasil na mesa (regras em opcionais-rules.js): iniciativa simplificada, sucesso custoso,
 * pontos heroicos, vínculos e reputação. Tudo desligado por padrão nas Regras da mesa.
 * Pontos heroicos e vínculos ficam na ficha; a reputação é do grupo e fica no mundo (só o mestre muda).
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml, replaceFlag } from '../core/t20.js';
import { d20Info, hookName } from '../core/events-rules.js';
import { spendActorUse, usesLeft } from '../core/events.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { getTableRules } from '../core/table-rules.js';
import { applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { requestTest } from '../grupo/teste-pedido.js';
import { addToRoll, changeRoll, replaceRoll } from '../mesa/mesa-actions.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { REPUTATION_SETTING } from './opcionais-settings.js';
import {
  BOND_PM, BOOK, MAX_BONDS, MOTIVATIONS, REPUTATION_ACTIONS, changeReputation, costlyCost, costlyFits, emotionAt, gainHero, initiativeOrder,
  initiativeValue, intensity, maxHeroPoints, maxIntensity, newSession, normalizeBonds, normalizeHero, normalizeReputation, recoveryFormula, reputationTier, spendHero
} from './opcionais-rules.js';

export const HERO_FLAG = 'heroico';
export const BONDS_FLAG = 'vinculos';
export const COSTLY_FLAG = 'custoso';
const TEST_FLAG = 'testeDB';
const log = error => console.error('[T20 Toolkit] Dragão Brasil:', error);
const warn = error => { log(error); ui.notifications.error(error.message); };
const rules = () => getTableRules();
const need = (on, name) => { if (!on) throw new Error(`T20 Toolkit: a regra ${name} está desligada nas Regras da mesa.`); };
const needGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre faz isso.'); };
const owned = actor => { if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.'); return actor; };
const formData = button => Object.fromEntries(new FormData(button.form));

/* ---------- iniciativa simplificada ---------- */

const plainInitiative = actor => initiativeValue({ bonus: actor?.system?.pericias?.inic?.value, des: actor?.system?.atributos?.des?.value });
const orderFor = actor => {
  const character = actor?.type === 'character';
  return initiativeOrder({ value: plainInitiative(actor), character, d20: character ? 1 + Math.floor(Math.random() * 20) : 1 });
};

function onNewCombatant(combatant, data, _options, userId) {
  if (userId !== game.user.id || !rules().simpleInitiative || !combatant.actor) return;
  if (data?.initiative !== undefined && data.initiative !== null) return;
  combatant.updateSource({ initiative: orderFor(combatant.actor) });
}
/** Põe o valor fixo em quem ainda está sem iniciativa (combate montado antes de ligar a regra). `todos` refaz todos. */
export async function fillInitiative(combat = game.combat, { todos = false } = {}) {
  needGM();
  const updates = [...(combat?.combatants ?? [])].filter(c => c.actor && (todos || c.initiative === null)).map(c => ({ _id: c.id, initiative: orderFor(c.actor) }));
  if (updates.length) await combat.updateEmbeddedDocuments('Combatant', updates);
  return updates.length;
}

/* ---------- testes no chat ---------- */

const testIndex = message => (message?.rolls ?? []).findIndex(r => d20Info(r));
export const testActor = message => message?.speakerActor ?? null;
const marks = message => message?.flags?.[MODULE_ID]?.[TEST_FLAG] ?? {};
const mark = (message, key) => message.update({ [`flags.${MODULE_ID}.${TEST_FLAG}.${key}`]: true });
/** Teste de d20 de um personagem que este usuário pode mudar (autor da mensagem ou mestre). */
export const editableTest = message => testIndex(message) >= 0 && testActor(message)?.type === 'character' && (game.user.isGM || message.isAuthor) && testActor(message).isOwner;

/** Soma `formula` ao teste da mensagem e anota no histórico. Devolve { value, total }. */
export async function boostTest(message, formula, label) {
  const i = testIndex(message), old = message.rolls[i];
  const { roll, value } = await addToRoll(old, formula);
  await replaceRoll(message, i, roll, { kind: 'bonus', user: game.user.name, title: old.options?.title || '', from: old.total, to: roll.total, label, die: value });
  return { value, total: roll.total };
}

/* ---------- sucesso custoso ---------- */

/** O mestre oferece o sucesso custoso ao dono do teste: cartão com o botão que paga os PM. Uma vez por teste e por cena. */
export async function offerCostly(message) {
  needGM();
  const mode = rules().costlySuccess;
  need(mode !== 'off', 'Sucesso custoso');
  const actor = testActor(message), i = testIndex(message);
  if (!actor || i < 0) throw new Error('Escolha a mensagem de um teste de personagem.');
  if (marks(message).custoso) throw new Error('Este teste já teve a sua chance de sucesso custoso.');
  if (!usesLeft(actor, 'sucesso-custoso')) throw new Error(`${actor.name} já teve um sucesso custoso nesta cena.`);
  const cd = message.flags?.[MODULE_ID]?.grupoCd ?? 0;
  if (!costlyFits(message.rolls[i].total, cd)) throw new Error('O sucesso custoso só vale para quem falhou por 5 ou menos.');
  const pm = costlyCost(actorLevel(actor), mode);
  await mark(message, 'custoso');
  return postCard(actor, {
    tool: 'mestre', tone: 'warning', title: `Sucesso custoso para ${actor.name}`, subtitle: `${message.rolls[i].options?.title || 'Teste'}: ${message.rolls[i].total}`,
    rows: [['Custo', `${pm} PM e uma consequência na história`]], html: '<div data-t20tk-custoso></div>',
    note: `Falhou por 5 ou menos: o teste vira um sucesso. Uma vez por cena; não vale em teste de ajuda (${BOOK.custoso}).`,
    flags: { [MODULE_ID]: { [COSTLY_FLAG]: { uuid: actor.uuid, pm, pago: false } } }
  });
}

async function payCostly({ messageId }, user) {
  const message = game.messages.get(messageId), state = message?.flags?.[MODULE_ID]?.[COSTLY_FLAG];
  const actor = state && await fromUuid(state.uuid);
  if (!actor || !actor.testUserPermission(user, 'OWNER')) throw new Error('Você não controla esse personagem.');
  if (state.pago) return { ok: true };
  const pm = actor.system.attributes.pm;
  if ((Number(pm.value) || 0) + (Number(pm.temp) || 0) < state.pm) throw new Error(`${actor.name} não tem ${state.pm} PM.`);
  const use = await spendActorUse(actor, 'sucesso-custoso');
  if (!use.ok) throw new Error(`${actor.name} já teve um sucesso custoso nesta cena.`);
  // Marca antes de gastar: dois cliques seguidos não cobram duas vezes.
  await message.update({ [`flags.${MODULE_ID}.${COSTLY_FLAG}.pago`]: true });
  await actor.spendMana(state.pm, 0, false);
  return { ok: true };
}

function decorateCostly(message, html) {
  const state = message.flags?.[MODULE_ID]?.[COSTLY_FLAG], box = state && html.querySelector('[data-t20tk-custoso]');
  if (!box) return;
  if (state.pago) { box.innerHTML = '<p class="t20tk-chat-note"><b>Aceito:</b> o teste é um sucesso. O mestre conta o preço.</p>'; return; }
  const actor = globalThis.fromUuidSync?.(state.uuid, { strict: false });
  if (!actor?.isOwner) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = `Aceitar por ${state.pm} PM`;
  b.addEventListener('click', async ev => { ev.preventDefault(); b.disabled = true; try { await gmCall('dragao.custoso', { messageId: message.id }); } catch (error) { warn(error); b.disabled = false; } });
  box.append(b);
}

/* ---------- pontos heroicos ---------- */

export const heroOf = actor => normalizeHero(actor?.flags?.[MODULE_ID]?.[HERO_FLAG], actorLevel(actor));
const saveHero = (actor, state) => replaceFlag(actor, MODULE_ID, HERO_FLAG, state);

/** Dá 1 PH. `why`: 'motivacao' | '20' | '1' | 'inspiracao' | 'mestre'. As duas últimas são do mestre. */
export async function heroGain(actor, why = 'mestre', { quiet = false } = {}) {
  owned(actor);
  need(rules().heroPoints, 'Pontos heroicos');
  if (['inspiracao', 'mestre'].includes(why)) needGM();
  const now = heroOf(actor);
  if (why === 'motivacao' && !now.motivacao) throw new Error(`Escolha a motivação de ${actor.name} primeiro.`);
  const { state, gained, reason } = gainHero(now, actorLevel(actor), { why });
  if (!gained) { if (!quiet) ui.notifications.info(`${actor.name}: ${reason}`); return 0; }
  await saveHero(actor, state);
  const text = { motivacao: `Motivação: ${MOTIVATIONS[now.motivacao]?.[0]}`, 20: '20 natural', 1: 'Falha crítica aceita', inspiracao: 'Inspiração', mestre: 'Intervenção do mestre' }[why] ?? '';
  await postCard(actor, { tool: 'grupo', tone: 'success', title: `${actor.name} ganhou 1 ponto heroico`, subtitle: text, rows: [['Pontos', `${state.ph} de ${maxHeroPoints(actorLevel(actor))}`]] });
  return gained;
}

/** Gasta 1 PH. Em combate, cada efeito vale uma vez por rodada; a recuperação, uma vez por cena. */
async function payHero(actor, effect, per = game.combat?.started ? 'rodada' : null) {
  owned(actor);
  need(rules().heroPoints, 'Pontos heroicos');
  const next = spendHero(heroOf(actor));
  if (!next) throw new Error(`${actor.name} não tem pontos heroicos.`);
  if (per && !(await spendActorUse(actor, `ph-${effect}`, { per })).ok) throw new Error(per === 'cena' ? 'Só uma vez por cena.' : 'Cada efeito vale uma vez por rodada.');
  await saveHero(actor, next);
  return next.ph;
}

export async function heroIntervention(message) {
  const actor = testActor(message);
  if (marks(message).rolado) throw new Error('Intervenção não vale no mesmo teste de Rolar novamente.');
  await payHero(actor, 'intervencao');
  await mark(message, 'intervencao');
  return boostTest(message, '1d6', 'Ponto heroico (+1d6)');
}
export async function heroReroll(message) {
  const actor = testActor(message), i = testIndex(message);
  if (marks(message).intervencao) throw new Error('Rolar novamente não vale no mesmo teste de Intervenção.');
  if (d20Info(message.rolls[i])?.natural === 1) throw new Error('Falha automática não pode ser rolada de novo.');
  await payHero(actor, 'rolar');
  await mark(message, 'rolado');
  return changeRoll(message, i);
}
/** Regra opcional da regra: aceitar o 1 natural dá 1 PH, e o mestre descreve o pior resultado. */
export async function acceptFumble(message) {
  const gained = await heroGain(testActor(message), '1');
  if (gained) await mark(message, 'aceito');
  return gained;
}
export async function heroProtection(actor) {
  await payHero(actor, 'protecao');
  const roll = await new Roll('1d6').evaluate();
  await applyTimedEffect(actor, { name: 'Proteção heroica', img: 'icons/svg/shield.svg', changes: [{ key: 'system.attributes.defesa.bonus', mode: 2, value: String(roll.total), priority: 0 }], description: `<p>+${roll.total} na Defesa até o início do seu próximo turno (${BOOK.heroicos}).</p>` }, 'início do próximo turno');
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Proteção heroica: +${roll.total} na Defesa até o início do próximo turno` });
  return roll.total;
}
export async function heroRecovery(actor, kind = 'pv') {
  await payHero(actor, 'recuperacao', 'cena');
  const roll = await new Roll(recoveryFormula(kind, actorLevel(actor))).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Recuperação heroica: ${roll.total} ${kind === 'pm' ? 'PM' : 'PV'}` });
  if (kind === 'pm') await actor.spendMana(roll.total, 0, true);
  else await actor.update({ 'system.attributes.pv.value': Math.min(Number(actor.system.attributes.pv.max) || 0, (Number(actor.system.attributes.pv.value) || 0) + roll.total) });
  return roll.total;
}
/** Mestre: sessão nova para o grupo (1 PH cada, motivação liberada). */
export async function startSession(actors = groupMembers()) {
  needGM();
  need(rules().heroPoints, 'Pontos heroicos');
  for (const actor of actors) await saveHero(actor, newSession(heroOf(actor)));
  if (actors.length) await postCard(null, { tool: 'grupo', title: 'Sessão nova: pontos heroicos', items: actors.map(a => ({ name: a.name, img: a.img, note: `1 de ${maxHeroPoints(actorLevel(a))}` })), note: `O que sobrou da sessão passada se perde (${BOOK.heroicos}).` });
  return actors.length;
}

export async function openHero(actor) {
  owned(actor);
  need(rules().heroPoints, 'Pontos heroicos');
  const now = heroOf(actor), level = actorLevel(actor), gm = game.user.isGM;
  const act = (action, label) => ({ action, label, callback: (_e, button) => ({ op: action, ...formData(button) }) });
  const pick = await toolkitDialog().wait({
    window: { title: `Pontos heroicos de ${actor.name}` },
    content: `<p><b>${now.ph} de ${maxHeroPoints(level)}</b></p>
      <div class="form-group"><label>Motivação</label><select name="motivacao"><option value="">Escolha</option>${Object.entries(MOTIVATIONS).map(([k, [label, text]]) => `<option value="${k}" ${k === now.motivacao ? 'selected' : ''} title="${escapeHtml(text)}">${label}</option>`).join('')}</select></div>
      ${now.motivacao ? `<p class="hint"><b>${MOTIVATIONS[now.motivacao][0]}:</b> ${escapeHtml(MOTIVATIONS[now.motivacao][1])}${now.motivada ? ' Já rendeu 1 PH nesta sessão.' : ''}</p>` : ''}
      <p class="hint">Somar +1d6 e rolar de novo ficam no menu da mensagem do teste, no chat (${BOOK.heroicos}).</p>`,
    rejectClose: false,
    buttons: [
      { ...act('save', 'Salvar'), default: true },
      ...(now.motivada || !now.motivacao ? [] : [act('motivacao', 'Motivação: +1 PH')]),
      ...(now.ph ? [act('protecao', 'Proteção (+1d6 Defesa)'), act('pv', `Recuperar ${recoveryFormula('pv', level)} PV`), act('pm', `Recuperar ${recoveryFormula('pm', level)} PM`), act('narrativo', 'Efeito narrativo')] : []),
      ...(gm ? [act('inspiracao', 'Inspiração: +1 PH'), act('mestre', 'Intervenção: +1 PH')] : [])
    ]
  });
  if (!pick?.op) return null;
  if ((pick.motivacao ?? '') !== now.motivacao) await saveHero(actor, { ...heroOf(actor), motivacao: MOTIVATIONS[pick.motivacao] ? pick.motivacao : '' });
  if (pick.op === 'save') return heroOf(actor);
  if (['motivacao', 'inspiracao', 'mestre'].includes(pick.op)) return heroGain(actor, pick.op);
  if (pick.op === 'protecao') return heroProtection(actor);
  if (pick.op === 'pv' || pick.op === 'pm') return heroRecovery(actor, pick.op);
  const left = await payHero(actor, 'narrativo', null);
  await postCard(actor, { tool: 'grupo', title: `${actor.name} muda a história`, subtitle: '1 ponto heroico', rows: [['Pontos', String(left)]], note: 'O jogador acrescenta uma informação à cena, com o aval do mestre.' });
  return left;
}

/* ---------- vínculos ---------- */

export const bondsOf = actor => normalizeBonds(actor?.flags?.[MODULE_ID]?.[BONDS_FLAG], actorLevel(actor));

/** Troca a lista de vínculos: [{ nome, emocoes }]. O limite de vínculos e de intensidade do patamar é aplicado. */
export async function setBonds(actor, list) {
  owned(actor);
  need(rules().bonds, 'Vínculos');
  const next = normalizeBonds(list, actorLevel(actor));
  await replaceFlag(actor, MODULE_ID, BONDS_FLAG, next);
  return next;
}

export async function openBonds(actor) {
  owned(actor);
  need(rules().bonds, 'Vínculos');
  const now = bondsOf(actor), cap = maxIntensity(actorLevel(actor)), idea = emotionAt(1 + Math.floor(Math.random() * 100));
  const data = await toolkitDialog().prompt({
    window: { title: `Vínculos de ${actor.name}` },
    content: `<p class="hint">Cada emoção vale 1 de intensidade, até ${cap} no seu patamar. A cada nível: +1 emoção num vínculo ou um vínculo novo. Apague o nome para tirar o vínculo (${BOOK.vinculos}).</p>
      ${Array.from({ length: MAX_BONDS }, (_, i) => `<fieldset><legend>Vínculo ${i + 1}${now[i] ? ` (intensidade ${intensity(now[i])})` : ''}</legend><div class="form-group"><label>Com quem</label><input type="text" name="nome${i}" value="${escapeHtml(now[i]?.nome ?? '')}"></div><div class="form-group"><label>Emoções</label><input type="text" name="emo${i}" value="${escapeHtml(now[i]?.emocoes.join(', ') ?? '')}" placeholder="separadas por vírgula"></div></fieldset>`).join('')}
      <p class="hint">Sorteio da tabela de emoções: <b>${idea}</b>.</p>`,
    ok: { label: 'Salvar', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  return data ? setBonds(actor, Array.from({ length: MAX_BONDS }, (_, i) => ({ nome: data[`nome${i}`], emocoes: data[`emo${i}`] }))) : null;
}

/** Evoca um vínculo no teste da mensagem: 2 PM (ou 1 PH) pela intensidade. Uma vez por teste. */
export async function evokeBond(message) {
  const actor = owned(testActor(message)), bonds = bondsOf(actor);
  need(rules().bonds, 'Vínculos');
  if (marks(message).vinculo) throw new Error('Só um vínculo por teste.');
  if (!bonds.length) throw new Error(`${actor.name} não tem vínculos. Abra Grupo e escolha Vínculos.`);
  const ph = rules().heroPoints && heroOf(actor).ph > 0;
  const data = await toolkitDialog().prompt({
    window: { title: 'Evocar vínculo' },
    content: `<div class="form-group"><label>Vínculo</label><select name="i">${bonds.map((b, i) => `<option value="${i}">${escapeHtml(b.nome)}: +${intensity(b)} (${escapeHtml(b.emocoes.join(', '))})</option>`).join('')}</select></div>
      <div class="form-group"><label>Pagar com</label><select name="custo"><option value="pm">${BOND_PM} PM</option>${ph ? '<option value="ph">1 ponto heroico</option>' : ''}</select></div>
      <p class="hint">Conte como a emoção inspira a ação. O teste precisa ter a ver com o vínculo.</p>`,
    ok: { label: 'Evocar', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  const bond = data && bonds[Number(data.i)];
  if (!bond) return null;
  if (data.custo === 'ph') await payHero(actor, 'vinculo', null);
  else {
    const pm = actor.system.attributes.pm;
    if ((Number(pm.value) || 0) + (Number(pm.temp) || 0) < BOND_PM) throw new Error(`${actor.name} não tem ${BOND_PM} PM.`);
    await actor.spendMana(BOND_PM, 0, false);
  }
  await mark(message, 'vinculo');
  return boostTest(message, String(intensity(bond)), `Vínculo com ${bond.nome}`);
}

/* ---------- reputação ---------- */

export const reputationList = () => { try { return normalizeReputation(game.settings.get(MODULE_ID, REPUTATION_SETTING)); } catch { return []; } };
const saveReputation = async list => { await game.settings.set(MODULE_ID, REPUTATION_SETTING, normalizeReputation(list)); return reputationList(); };

export async function addReputation(alvo, { valor = 0, hostil = false } = {}) {
  needGM();
  need(rules().reputation, 'Reputação');
  if (!String(alvo ?? '').trim()) throw new Error('Diga com quem é a reputação.');
  return saveReputation([...reputationList(), { id: foundry.utils.randomID(), alvo, valor, hostil }]);
}
export async function reputationStep(id, change) {
  needGM();
  need(rules().reputation, 'Reputação');
  const before = reputationList().find(r => r.id === id);
  if (!before) throw new Error('Reputação não encontrada.');
  const after = (await saveReputation(changeReputation(reputationList(), id, change))).find(r => r.id === id);
  const t = reputationTier(after.valor, after.hostil);
  if (after.valor !== before.valor) await postCard(null, { tool: 'grupo', tone: after.valor > before.valor ? 'success' : 'warning', title: `Reputação com ${after.alvo}`, subtitle: REPUTATION_ACTIONS[change.action]?.label.replace(/ \(.*\)$/, '') ?? '', rows: [['Valor', `${before.valor} → ${after.valor}`], ['Categoria', t.label], ['Atitude inicial', t.attitude]] });
  return after;
}

/** Janela do mestre: `id` abre um alvo; sem ele, cria. */
export async function openReputation(id = '') {
  needGM();
  need(rules().reputation, 'Reputação');
  const r = reputationList().find(x => x.id === id);
  if (!r) {
    const data = await toolkitDialog().prompt({
      window: { title: 'Nova reputação' },
      content: `<div class="form-group"><label>Alvo</label><input type="text" name="alvo" placeholder="Organização ou personalidade"></div><div class="form-group"><label>Valor inicial</label><input type="number" name="valor" value="0" min="0"></div><div class="form-group"><label>Relação hostil</label><input type="checkbox" name="hostil"></div><p class="hint">Vale a pena para quem muda o rumo da campanha (${BOOK.reputacao}).</p>`,
      ok: { label: 'Criar', callback: (_e, button) => formData(button) }, rejectClose: false
    });
    return data ? addReputation(data.alvo, { valor: Number(data.valor) || 0, hostil: !!data.hostil }) : null;
  }
  const options = Object.entries(REPUTATION_ACTIONS).flatMap(([k, a]) => [[k, a.value, false], ...(a.alt ? [[k, a.alt, true]] : [])].map(([key, v, alt]) => {
    const t = a.test?.(r.valor);
    return `<option value="${key}${alt ? ':alt' : ''}">${escapeHtml(a.label.replace(/ \(\d ou \d\)$/, ''))}: ${v > 0 ? '+' : '−'}${Math.abs(v)}${t ? ` (CD ${t.cd})` : ''}</option>`;
  }));
  const pick = await toolkitDialog().wait({
    window: { title: `Reputação com ${r.alvo}` },
    content: `<p><b>${r.valor}</b>: ${reputationTier(r.valor, r.hostil).label}, atitude inicial ${reputationTier(r.valor, r.hostil).attitude}.</p>
      <div class="form-group"><label>O que aconteceu</label><select name="acao">${options.join('')}</select></div>
      <div class="form-group"><label>Ou ajuste</label><input type="number" name="delta" step="1" placeholder="ex.: −2 por um favor"></div>
      <div class="form-group"><label>Relação hostil</label><input type="checkbox" name="hostil" ${r.hostil ? 'checked' : ''}></div>
      <p class="hint">Contatos: Diplomacia ou Nobreza. Escândalo: Conhecimento, Diplomacia, Guerra ou Nobreza evita a perda.</p>`,
    rejectClose: false,
    buttons: [
      { action: 'apply', label: 'Aplicar', default: true, callback: (_e, button) => ({ op: 'apply', ...formData(button) }) },
      { action: 'test', label: 'Pedir o teste', callback: (_e, button) => ({ op: 'test', ...formData(button) }) },
      { action: 'remove', label: 'Apagar', callback: () => ({ op: 'remove' }) }
    ]
  });
  if (!pick?.op) return null;
  if (pick.op === 'remove') return saveReputation(reputationList().filter(x => x.id !== id));
  const [action, alt] = String(pick.acao).split(':');
  if (pick.op === 'test') {
    const t = REPUTATION_ACTIONS[action]?.test?.(r.valor);
    if (!t) throw new Error('Essa ação não pede teste.');
    return requestTest({ skill: t.skill, cd: t.cd, actorIds: groupMembers().map(a => a.id) });
  }
  if (!!pick.hostil !== r.hostil) await saveReputation(reputationList().map(x => (x.id === id ? { ...x, hostil: !!pick.hostil } : x)));
  if (String(pick.delta ?? '').trim()) return reputationStep(id, { delta: Number(pick.delta) || 0 });
  return reputationStep(id, { action, alt: !!alt });
}

/* ---------- instalação ---------- */

function contextOptions(_app, options) {
  const msg = li => game.messages.get(li?.dataset?.messageId);
  const run = fn => li => { Promise.resolve().then(() => fn(msg(li))).catch(warn); };
  const hero = m => rules().heroPoints && editableTest(m) && heroOf(testActor(m)).ph > 0;
  options.push(
    { name: 'Intervenção heroica: +1d6 (1 PH)', icon: '<i class="fa-solid fa-star"></i>', condition: li => hero(msg(li)) && !marks(msg(li)).intervencao && !marks(msg(li)).rolado, callback: run(heroIntervention) },
    { name: 'Rolar novamente (1 PH)', icon: '<i class="fa-solid fa-star"></i>', condition: li => { const m = msg(li); return hero(m) && !marks(m).intervencao && !marks(m).rolado && d20Info(m.rolls[testIndex(m)])?.natural !== 1; }, callback: run(heroReroll) },
    { name: 'Aceitar a falha crítica (+1 PH)', icon: '<i class="fa-solid fa-star"></i>', condition: li => { const m = msg(li); return rules().heroPoints && editableTest(m) && !marks(m).aceito && d20Info(m.rolls[testIndex(m)])?.natural === 1; }, callback: run(acceptFumble) },
    { name: `Evocar vínculo (${BOND_PM} PM)`, icon: '<i class="fa-solid fa-heart"></i>', condition: li => { const m = msg(li); return rules().bonds && editableTest(m) && !marks(m).vinculo && bondsOf(testActor(m)).length > 0; }, callback: run(evokeBond) },
    { name: 'Oferecer sucesso custoso', icon: '<i class="fa-solid fa-hand-holding"></i>', condition: li => { const m = msg(li); return game.user.isGM && rules().costlySuccess !== 'off' && testIndex(m) >= 0 && testActor(m)?.type === 'character' && !marks(m).custoso; }, callback: run(offerCostly) }
  );
}

async function onRoll(p) {
  if (!p?.writer || !rules().heroPoints || p.actor?.type !== 'character' || !p.actor.isOwner) return;
  const i = testIndex(p.message);
  if (i < 0 || d20Info(p.message.rolls[i])?.natural !== 20) return;
  if (heroOf(p.actor).ph >= maxHeroPoints(actorLevel(p.actor))) return;
  if ((await spendActorUse(p.actor, 'ph-20')).ok) await heroGain(p.actor, '20', { quiet: true });
}

let installed = false;
export function installOpcionaisDB() {
  if (installed) return;
  installed = true;
  registerGmAction('dragao.custoso', (payload, user) => payCostly(payload ?? {}, user));
  Hooks.on('preCreateCombatant', onNewCombatant);
  Hooks.on('combatStart', combat => { if (game.user.isGM && rules().simpleInitiative) fillInitiative(combat).catch(log); });
  Hooks.on('getChatMessageContextOptions', contextOptions);
  Hooks.on(hookName('roll'), p => { onRoll(p).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { if (html?.querySelector) decorateCostly(message, html); } catch (error) { log(error); } });
}
