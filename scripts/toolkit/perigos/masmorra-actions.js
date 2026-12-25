/**
 * Exploração de masmorras na mesa (regras em masmorra-rules.js): um cartão que o mestre conduz, com o dado de encontro,
 * o barulho, os segmentos de tempo e a noite de sono. Ferramenta do mestre: só funciona quando ele abre.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { endScene } from '../core/events.js';
import { requestTest } from '../grupo/teste-pedido.js';
import { chatCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { ACTIONS, BOOK, NOISES, SCENE_SEGMENTS, enterRoom, guardDC, isEncounter, newDungeon, nightDie, noiseDie, passTime, setNoise } from './masmorra-rules.js';

export const DUNGEON_FLAG = 'masmorra';
const PATH = `flags.${MODULE_ID}.==${DUNGEON_FLAG}`;
const log = error => console.error('[T20 Toolkit] Masmorra:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz a masmorra.'); };
const actorOf = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
export const dungeonOf = message => message?.flags?.[MODULE_ID]?.[DUNGEON_FLAG] ?? null;

/** Posta o cartão da masmorra com as criaturas de `uuids`. Devolve a mensagem. */
export async function startDungeon(uuids = [], { nome = 'Masmorra' } = {}) {
  requireGM();
  const parts = [];
  for (const uuid of new Set(uuids)) { const actor = await actorOf(uuid); if (actor) parts.push({ uuid: actor.uuid, name: actor.name }); }
  if (!parts.length) throw new Error('Marque pelo menos um personagem.');
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: nome, subtitle: 'exploração', html: '<div data-t20tk-masmorra></div>', note: BOOK }),
    flags: { [MODULE_ID]: { [DUNGEON_FLAG]: newDungeon({ parts }) } }
  });
}

async function rollEncounter(sides, title) {
  const roll = await new Roll(`1d${sides}`).evaluate();
  const hit = isEncounter(roll.total);
  await roll.toMessage({ speaker: { alias: 'Mestre' }, flavor: chatFlavor({ tool: 'mestre', title, result: hit ? 'Encontro! Role na sua tabela.' : 'Sem encontro', tone: hit ? 'error' : 'success' }) });
  return roll.total;
}

async function night(message, state) {
  const data = await toolkitDialog().prompt({
    window: { title: 'Dormir na masmorra' },
    content: `<p class="hint">Acampar: Sobrevivência CD 25 (cavernas) a 35 (templos amaldiçoados). Cada um gasta uma ração de viagem.</p>
      <div class="form-group"><label>Aberturas do lugar</label><input type="number" name="openings" value="1" min="1" step="1"><p class="hint">Portas e passagens. Um corredor tem pelo menos duas.</p></div>
      <div class="form-group"><label>Barricada pronta</label><input type="checkbox" name="barricade"><p class="hint">Guerra ou Sobrevivência, mesma CD do acampamento.</p></div>
      <fieldset><legend>Turnos de guarda</legend>${state.parts.map((p, i) => `<div class="form-group"><label>${escapeHtml(p.name)}</label><input type="checkbox" name="g${i}"></div>`).join('')}</fieldset>`,
    ok: { label: 'Dormir', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  if (!data) return null;
  const guards = state.parts.filter((_, i) => data[`g${i}`]);
  const die = nightDie({ openings: Number(data.openings) || 1, barricade: !!data.barricade, guards: guards.length });
  const rolls = [await rollEncounter(die, 'Noite na masmorra, 1ª rolagem'), await rollEncounter(die, 'Noite na masmorra, 2ª rolagem')];
  if (guards.length) {
    const actors = (await Promise.all(guards.map(g => actorOf(g.uuid)))).filter(Boolean);
    await requestTest({ skill: 'fort', cd: guardDC(state.guardDays), actorIds: actors.map(a => a.id) });
    ui.notifications.info('Quem falhar no turno de guarda descansa uma categoria pior e fica fatigado no dia seguinte (alquebrado, se imune a metabolismo).');
  }
  const met = rolls.filter(isEncounter).length;
  return { ...state, guardDays: guards.length ? state.guardDays + 1 : 0, last: `noite, 2 × 1d${die}: ${rolls.join(' e ')}${met ? ', encontro!' : ', sem encontro'}` };
}

/** Uma ação do cartão: { op: 'tempo'|'barulho'|'entrar'|'noite'|'cena'|'encerrar', id }. Devolve o novo estado, ou null. */
export async function dungeonStep(message, { op, id = '' }) {
  requireGM();
  const state = dungeonOf(message);
  if (!state || state.ended) return null;
  let next = null;
  if (op === 'tempo') next = passTime(state, id);
  else if (op === 'barulho') next = setNoise(state, id);
  else if (op === 'entrar') next = enterRoom(state, await rollEncounter(noiseDie(state.noise), `Encontro (${NOISES[state.noise].label.toLowerCase()})`));
  else if (op === 'noite') next = await night(message, state);
  else if (op === 'cena') { await endScene(); next = { ...state, due: 0 }; }
  else if (op === 'encerrar') next = { ...state, ended: true };
  if (next) await message.update({ [PATH]: next });
  return next;
}

function decorate(message, html) {
  const state = dungeonOf(message), box = state && html?.querySelector?.('[data-t20tk-masmorra]');
  if (!box) return;
  const gm = !!game.user?.isGM && !state.ended;
  const btn = (op, id, label, title, on = false) => `<button type="button" data-mm-op="${op}" data-mm-id="${id}" aria-pressed="${on}" title="${escapeHtml(title)}">${label}</button>`;
  box.innerHTML = `<dl class="t20tk-chat-rows">
      <div><dt>Tempo</dt><dd>${state.segments} de ${SCENE_SEGMENTS} segmentos · ${state.scenes} cena${state.scenes === 1 ? '' : 's'}</dd></div>
      <div><dt>Barulho</dt><dd>${escapeHtml(NOISES[state.noise].label)} (1d${noiseDie(state.noise)})</dd></div>
      <div><dt>Salas e corredores</dt><dd>${state.rooms}</dd></div>
      ${state.last ? `<div><dt>Última rolagem</dt><dd>${escapeHtml(state.last)}</dd></div>` : ''}</dl>
    ${state.due ? '<p class="t20tk-chat-note"><b>Uma cena se passou:</b> acabam os efeitos com duração de cena, e tochas, lampiões e magias de luz se apagam.</p>' : ''}
    ${state.ended ? '<p class="t20tk-chat-note">Exploração encerrada.</p>' : ''}
    ${gm ? `<div class="t20tk-test-list">
      ${btn('entrar', '', `Entrar em sala ou corredor (1d${noiseDie(state.noise)})`, 'Rolagem de encontro: 1 indica encontro. Depois o barulho volta ao padrão.')}
      ${Object.entries(ACTIONS).map(([k, a]) => btn('tempo', k, `${a.label} (+${a.segments})`, a.hint)).join('')}
      ${Object.entries(NOISES).map(([k, n]) => btn('barulho', k, n.label, n.hint, state.noise === k)).join('')}
      ${state.due ? btn('cena', '', 'Encerrar a cena', 'Tira os efeitos de cena de todos e zera os usos por cena.') : ''}
      ${btn('noite', '', 'Dormir', 'Duas rolagens de encontro e os turnos de guarda.')}${btn('encerrar', '', 'Encerrar exploração', 'Fecha este cartão.')}</div>` : ''}`;
  for (const b of box.querySelectorAll('[data-mm-op]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    for (const x of box.querySelectorAll('button')) x.disabled = true;
    try { await dungeonStep(message, { op: b.dataset.mmOp, id: b.dataset.mmId }); } catch (error) { log(error); ui.notifications.error(error.message); }
    for (const x of box.querySelectorAll('button')) x.disabled = false;
  });
}

let installed = false;
export function installMasmorra() {
  if (installed) return;
  installed = true;
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
