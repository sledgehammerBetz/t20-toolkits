/**
 * Índole, epitáfio e PM por interpretação na mesa (regras em indole-rules.js). Regras opcionais da Dragão Brasil,
 * desligadas por padrão. A índole fica na ficha; o tabu com penalidade em perícia vira um efeito.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml, replaceFlag } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { grantTemp, expireTemp } from '../core/temporarios.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { boostTest, editableTest, testActor } from './opcionais-actions.js';
import { BOOK, INDOLES, INDOLE_PM, akzathTest, gainIndole, maxIndole, normalizeIndole, sessionIndole, spendIndole, tabooChanges, violateIndole } from './indole-rules.js';

export const INDOLE_FLAG = 'indole';
const TABOO_FLAG = 'tabu', EPITAPH_FLAG = 'epitafio', ROLEPLAY_FLAG = 'interpretacao';
const log = error => console.error('[T20 Toolkit] Índole:', error);
const need = (on, name) => { if (!on) throw new Error(`T20 Toolkit: a regra ${name} está desligada nas Regras da mesa.`); };
const needGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre faz isso.'); };
const owned = actor => { if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.'); need(getTableRules().indole, 'Índole'); return actor; };

export const indoleOf = actor => normalizeIndole(actor?.flags?.[MODULE_ID]?.[INDOLE_FLAG], actorLevel(actor));
const save = (actor, state) => replaceFlag(actor, MODULE_ID, INDOLE_FLAG, state);
const card = (actor, title, rows, note, tone = 'info') => postCard(actor, { tool: 'grupo', tone, title, rows, note });
const pointsRow = (actor, state) => ['Pontos', `${state.pontos} de ${maxIndole(actorLevel(actor))}`];

/** Escolhe a índole ('' tira). Perde os pontos e troca o efeito do tabu. */
export async function setIndole(actor, id = '') {
  owned(actor);
  if (id && !INDOLES[id]) throw new Error(`Índole desconhecida. Use: ${Object.keys(INDOLES).join(', ')}.`);
  const old = [...(actor.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[TABOO_FLAG]).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  const changes = tabooChanges(id);
  if (changes.length) await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Tabu: ${INDOLES[id].label}`, img: 'icons/svg/downgrade.svg', changes: changes.map(([key, v]) => ({ key, mode: 2, value: String(v), priority: 0 })),
    description: `<p>${INDOLES[id].tabu} (${BOOK.indole})</p>`, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [TABOO_FLAG]: id } }
  }]);
  await save(actor, { id, pontos: 0, violou: 0 });
  return indoleOf(actor);
}

/** Virtude: +1 ponto. */
export async function indoleVirtue(actor, text = '') {
  owned(actor);
  const { state, gained, reason } = gainIndole(indoleOf(actor), actorLevel(actor));
  if (!gained) throw new Error(`${actor.name}: ${reason}`);
  await save(actor, state);
  await card(actor, `${actor.name} segue sua índole`, [[INDOLES[state.id].label, text || '+1 ponto'], pointsRow(actor, state)], BOOK.indole, 'success');
  return state;
}
/** Violação: perde os pontos (e, se repetir na sessão, os PM). */
export async function indoleViolation(actor, text = '') {
  owned(actor);
  const now = indoleOf(actor);
  if (!now.id) throw new Error(`${actor.name} não tem índole.`);
  const { state, losePM } = violateIndole(now);
  await save(actor, state);
  if (losePM) await actor.update({ 'system.attributes.pm.value': 0, 'system.attributes.pm.temp': 0 });
  await card(actor, `${actor.name} violou sua índole`, [[INDOLES[now.id].label, text], ['Consequência', losePM ? 'perdeu todos os PM; só recupera a partir do dia seguinte' : 'perdeu os pontos; não ganha outros nesta sessão']], BOOK.indole, 'error');
  return state;
}
async function pay(actor, all = false) {
  const paid = spendIndole(indoleOf(owned(actor)), all);
  if (!paid) throw new Error(`${actor.name} não tem pontos de índole.`);
  await save(actor, paid.state);
  return paid;
}
export async function indoleMana(actor) {
  const pm = actor.system.attributes.pm;
  if (Number(pm.value) >= Number(pm.max)) throw new Error(`${actor.name} já está com todos os PM.`);
  await pay(actor);
  const roll = await new Roll(INDOLE_PM).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Índole: recupera ${roll.total} PM` });
  await actor.spendMana(roll.total, 0, true);
  return roll.total;
}
export async function indoleBoost(message) {
  await pay(testActor(message));
  return boostTest(message, '1d6', 'Índole (+1d6)');
}
/** Demonstração especial: gasta todos os pontos. O Akzath rola o d20 puro; as outras são aplicadas pela mesa. */
export async function indoleSpecial(actor) {
  const { state, spent } = await pay(actor, true), def = INDOLES[state.id], rows = [['Pontos gastos', String(spent)]];
  let tone = 'success';
  if (state.id === 'akzath') {
    const level = actorLevel(actor), roll = await new Roll('1d20').evaluate(), r = akzathTest(roll.total, spent, level);
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Akzath: d20 puro contra ${spent}` });
    if (r.ok) await save(actor, { ...state, pontos: r.back });
    rows.push(['Teste', r.ok ? `${roll.total}: passou, e fica com ${r.back} pontos` : `${roll.total}: falhou`]);
    if (!r.ok) tone = 'error';
  }
  await card(actor, `Demonstração especial de ${def.label}`, rows, `${def.especial} (${BOOK.indole})`, tone);
  return spent;
}
/** Mestre: sessão nova. Quem violou pode voltar a ganhar pontos; os pontos guardados ficam. */
export async function indoleSession(actors = groupMembers()) {
  needGM();
  need(getTableRules().indole, 'Índole');
  const list = actors.filter(a => indoleOf(a).violou);
  for (const a of list) await save(a, sessionIndole(indoleOf(a)));
  ui.notifications.info(list.length ? `Sessão nova: ${list.map(a => a.name).join(', ')} pode voltar a ganhar pontos de índole.` : 'Sessão nova: ninguém tinha violado a índole.');
  return list.length;
}

export async function openIndole(actor) {
  owned(actor);
  const now = indoleOf(actor), def = INDOLES[now.id];
  const options = (list, name) => `<div class="form-group"><label>${name === 'virtude' ? 'Virtude' : 'Violação'}</label><select name="${name}">${list.map(t => `<option>${escapeHtml(t)}</option>`).join('')}</select></div>`;
  const act = (action, label) => ({ action, label, callback: (_e, button) => ({ op: action, ...Object.fromEntries(new FormData(button.form)) }) });
  const pick = await toolkitDialog().wait({
    window: { title: `Índole de ${actor.name}` },
    content: `<div class="form-group"><label>Índole</label><select name="id"><option value="">Nenhuma</option>${Object.entries(INDOLES).map(([k, d]) => `<option value="${k}" ${k === now.id ? 'selected' : ''}>${d.label}</option>`).join('')}</select></div>
      ${def ? `<p><b>${now.pontos} de ${maxIndole(actorLevel(actor))} pontos</b>${now.violou ? ' (violou nesta sessão: não ganha mais)' : ''}</p><p class="hint"><b>Tabu:</b> ${escapeHtml(def.tabu)}</p><p class="hint"><b>Demonstração especial, com todos os pontos:</b> ${escapeHtml(def.especial)}</p>${options(def.virtudes, 'virtude')}${options(def.violacoes, 'violacao')}` : ''}
      <p class="hint">Trocar de índole perde os pontos. Somar +1d6 num teste fica no menu da mensagem, no chat (${BOOK.indole}).</p>`,
    rejectClose: false,
    buttons: [
      { ...act('save', 'Salvar'), default: true },
      ...(def ? [act('virtude', 'Virtude: +1 ponto'), act('violacao', 'Violação')] : []),
      ...(now.pontos ? [act('pm', `Recuperar ${INDOLE_PM} PM`), act('especial', 'Demonstração especial')] : [])
    ]
  });
  if (!pick?.op) return null;
  if (pick.op === 'save') return pick.id === now.id ? now : setIndole(actor, pick.id);
  return { virtude: () => indoleVirtue(actor, pick.virtude), violacao: () => indoleViolation(actor, pick.violacao), pm: () => indoleMana(actor), especial: () => indoleSpecial(actor) }[pick.op]();
}

/* ---------- PM por interpretação ---------- */

/** Mestre: 1 PM temporário por boa interpretação, até o fim do próximo turno (fora de combate, até o fim da cena). */
export async function rewardRoleplay(actor) {
  needGM();
  need(getTableRules().roleplayPM, 'PM por interpretação');
  if (!actor) throw new Error('Escolha um personagem.');
  await grantTemp(actor, { id: ROLEPLAY_FLAG, nome: 'Interpretação', pm: 1, expira: 'cena', soma: true });
  // Ganhou no próprio turno: vence no fim do turno seguinte.
  const own = game.combat?.started && game.combat.combatant?.actor?.uuid === actor.uuid;
  if (game.combat?.started) await actor.setFlag(MODULE_ID, ROLEPLAY_FLAG, own ? 2 : 1);
  await card(actor, `${actor.name}: boa interpretação`, [['Recebe', '1 PM temporário']], `${game.combat?.started ? 'Até o fim do próximo turno' : 'Até o fim da cena'} (${BOOK.interpretacao}).`, 'success');
}
async function roleplayTurn(actor) {
  const left = Number(actor.getFlag(MODULE_ID, ROLEPLAY_FLAG)) || 0;
  if (!left) return;
  if (left > 1) { await actor.setFlag(MODULE_ID, ROLEPLAY_FLAG, left - 1); return; }
  await actor.unsetFlag(MODULE_ID, ROLEPLAY_FLAG);
  const pm = Number(actor.flags?.[MODULE_ID]?.temporarios?.[ROLEPLAY_FLAG]?.pm) || 0;
  if (!pm) return;
  // Vence como fonte de um efeito, para não levar junto os outros temporários da cena.
  await actor.update({ [`flags.${MODULE_ID}.temporarios.${ROLEPLAY_FLAG}.expira`]: 'efeito', [`flags.${MODULE_ID}.temporarios.${ROLEPLAY_FLAG}.efeito`]: ROLEPLAY_FLAG });
  await expireTemp(actor, 'efeito', { efeito: ROLEPLAY_FLAG });
}

/* ---------- epitáfio ---------- */

export const inEpitaph = actor => !!actor?.flags?.[MODULE_ID]?.[EPITAPH_FLAG];
const fighting = actor => !!game.combat?.started && [...game.combat.combatants].some(c => c.actor?.uuid === actor.uuid);
/** O personagem morreria: em combate, fica de pé até o fim do próximo turno. Devolve true se segurou a morte. */
export async function holdEpitaph(actor) {
  if (inEpitaph(actor)) return true;
  if (!getTableRules().epitaph || actor?.type !== 'character' || !fighting(actor)) return false;
  await actor.setFlag(MODULE_ID, EPITAPH_FLAG, true);
  for (const id of ['inconsciente', 'sangrando']) if (actor.statuses?.has?.(id)) await removeCondition(actor, id).catch(log);
  await postCard(actor, { tool: 'mesa', tone: 'error', title: `Epitáfio de ${actor.name}`, rows: [['Último turno', 'age normalmente no próximo turno e morre no fim dele']], note: `Nenhum dano ou cura muda isso (${BOOK.epitafio}).` });
  return true;
}
async function finishEpitaph(actor) {
  if (!inEpitaph(actor)) return;
  await actor.unsetFlag(MODULE_ID, EPITAPH_FLAG);
  await applyCondition(actor, 'morto', { ignorarImunidade: true });
  await postCard(actor, { tool: 'mesa', tone: 'error', title: `${actor.name} morreu`, note: 'Fim do epitáfio.' });
}

/* ---------- instalação ---------- */

function contextOptions(_app, options) {
  const msg = li => game.messages.get(li?.dataset?.messageId);
  options.push({
    name: 'Índole: +1d6 (1 ponto)', icon: '<i class="fa-solid fa-star"></i>',
    condition: li => { const m = msg(li); return getTableRules().indole && editableTest(m) && indoleOf(testActor(m)).pontos > 0; },
    callback: li => { indoleBoost(msg(li)).catch(error => { log(error); ui.notifications.error(error.message); }); }
  });
}

let installed = false;
export function installIndole() {
  if (installed) return;
  installed = true;
  Hooks.on('getChatMessageContextOptions', contextOptions);
  Hooks.on(hookName('turnEnd'), p => {
    if (!p?.writer || !p.actor) return;
    finishEpitaph(p.actor).catch(log);
    roleplayTurn(p.actor).catch(log);
  });
  Hooks.on('deleteCombat', combat => {
    if (game.users.activeGM?.id !== game.user.id) return;
    for (const c of combat.combatants) if (inEpitaph(c.actor)) finishEpitaph(c.actor).catch(log);
  });
}
