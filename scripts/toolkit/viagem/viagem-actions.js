/**
 * Viagem, perigos e acampamento em andamento. O estado é o dos cartões do chat (teste estendido, perigo complexo e
 * cartão de ações): a janela e o cartão mostram e gravam a mesma coisa.
 */
import { escapeHtml } from '../core/t20.js';
import { registerClientAction, sendToUsers } from '../core/socket.js';
import { passDays } from '../core/events.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { askForm, checkField, columns, note, numberField, requireGM, selectField, textField } from '../mestre/ferramentas-actions.js';
import { cardState } from '../mestre/cartao-acoes.js';
import { setWeather } from '../mestre/cenario-actions.js';
import { WEATHER, travel } from '../mestre/cenario-rules.js';
import { extendedOf, startExtended, updateTrip } from '../perigos/estendido-actions.js';
import { JOURNEYS, TERRAINS, journeyTest } from '../perigos/estendido-rules.js';
import { COMPLEX } from '../perigos/complexos-rules.js';
import { complexOf, startComplexHazard } from '../perigos/complexos-actions.js';
import { hazard } from '../perigos/perigos-rules.js';
import { normalizeTrip } from './viagem-rules.js';
import { speedOf, triggerHazard } from '../perigos/perigos-actions.js';

const messages = () => [...(game.messages?.contents ?? [])].reverse();
const seen = m => m.visible !== false;
/** Última jornada: { message, t }, em andamento ou já acabada. */
export function currentTrip() {
  for (const message of messages()) { const t = extendedOf(message); if (t?.trip && seen(message)) return { message, t }; }
  return null;
}
/** Perigos complexos sem fim, do mais novo para o mais antigo: [{ message, state }]. */
export const runningHazards = () => messages().map(message => ({ message, state: complexOf(message) })).filter(x => x.state && !x.state.ended && COMPLEX[x.state.id] && seen(x.message));
export function currentCamp() {
  const message = messages().find(m => { const s = cardState(m); return s?.kind === 'acampamento' && !s.ended && seen(m); });
  return message ? { message, state: cardState(message) } : null;
}

const people = (actors, marked = null) => `<fieldset class="t20tk-vg-who"><legend>Quem participa</legend>${actors.map(a => `<label><input type="checkbox" name="w${escapeHtml(a.id)}"${!marked || marked.includes(a.uuid) ? ' checked' : ''}> ${escapeHtml(a.name)}</label>`).join('')}</fieldset>`;
const chosen = (actors, data) => {
  const list = actors.filter(a => data[`w${a.id}`]).map(a => a.uuid);
  if (!list.length) throw new Error('Marque pelo menos um personagem.');
  return list;
};
function pool(uuids = []) {
  const extra = uuids.map(u => fromUuidSync(u)).map(d => d?.actor ?? d).filter(a => a?.system), group = groupMembers();
  const list = [...new Set([...group, ...extra])];
  if (!list.length) throw new Error('Ponha os personagens no grupo primeiro.');
  return list;
}

/** Mestre: monta a viagem. `uuids`: marcados no painel (sem eles, o grupo todo). */
export async function askTrip(uuids = []) {
  requireGM();
  const actors = pool(uuids), slow = Math.min(...actors.map(speedOf));
  const data = await askForm('Começar viagem', `${columns(`${textField('from', 'De', '')}${textField('to', 'Para', '')}
    ${selectField('need', 'Distância', JOURNEYS.map(j => [j.need, j.label]), 5)}${selectField('cd', 'Terreno', TERRAINS.map(t => [t.cd, t.label]), 20)}
    ${selectField('weather', 'Clima', [['', 'Bom tempo'], ...Object.entries(WEATHER).map(([k, w]) => [k, w.label])])}${checkField('scene', 'Pôr o clima na cena', false)}
    ${numberField('km', 'Quilômetros (opcional)', 0, { hint: 'Com a distância, o Toolkit calcula os dias.' })}${numberField('speed', 'Deslocamento (m)', slow, { min: 1.5, step: 1.5 })}
    ${checkField('difficult', 'Terreno difícil', false, 'Corta o ritmo pela metade.')}`)}${people(actors, uuids.length ? uuids : null)}
    ${note('O grupo chega de qualquer jeito. A cada falha, todos perdem 2d6 PV; com três, −1 PM máximo por nível até o fim da aventura. (JdA p. 320)')}`, 'Começar viagem', { width: 640 });
  if (!data) return null;
  const pace = travel({ speed: data.speed, km: data.km, difficult: data.difficult, weather: !!data.weather });
  const who = chosen(actors, data);
  const message = await startExtended(who, { ...journeyTest(data), trip: { from: data.from, to: data.to, weather: data.weather, days: pace.days, day: 1, perDay: data.km ? pace.perDay : 0 } });
  if (data.scene) await setWeather(data.weather);
  callPlayers(who, 'viagem');
  return message;
}

/** Mestre: passa a noite. O dia da viagem anda um e, se quiser, o relógio do Toolkit também. */
export async function nextDay(message) {
  requireGM();
  const t = extendedOf(message);
  if (!t?.trip) return null;
  const day = normalizeTrip(t.trip).day;
  const data = await askForm('Passar a noite', `${note(`A viagem vai para o ${day + 1}º dia.`)}${checkField('clock', 'Passar um dia no relógio do Toolkit', true, 'Efeitos em dias, doenças e prazos andam junto.')}`, 'Passar a noite');
  if (!data) return null;
  await updateTrip(message, trip => ({ ...trip, day: day + 1 }));
  if (data.clock) await passDays(1);
  return true;
}

/** Mestre: escolhe quem sofre o perigo `id` e dispara. */
export async function useHazard(id) {
  requireGM();
  const h = hazard(id), actors = pool();
  if (!h) throw new Error('Perigo desconhecido.');
  const data = await askForm(h.label, `${h.note ? note(h.note) : ''}${h.meters ? numberField('metros', 'Altura (m)', 3, { min: 1.5, step: 1.5 }) : ''}${h.askCd ? numberField('cd', 'CD', h.save?.cd ?? 20, { min: 1 }) : ''}${people(actors)}`, 'Usar');
  return data ? triggerHazard(chosen(actors, data), id, { metros: data.metros ?? 0, cd: data.cd ?? 0 }) : null;
}
export async function useComplex(id, uuids = []) {
  requireGM();
  const def = COMPLEX[id], actors = pool(uuids);
  const early = def.notice ? `<fieldset class="t20tk-vg-who"><legend>Quem percebeu antes (uma ação a mais na 1ª rodada)</legend>${actors.map(a => `<label><input type="checkbox" name="x${escapeHtml(a.id)}"> ${escapeHtml(a.name)}</label>`).join('')}</fieldset>` : '';
  const data = await askForm(`${def.label} (ND ${def.nd})`, `${note(def.goal)}${def.sizes ? selectField('size', 'Tamanho', def.sizes.map((s, i) => [i, s.label])) : ''}${people(actors)}${early}`, 'Começar');
  if (!data) return null;
  const who = chosen(actors, data);
  const message = await startComplexHazard(who, id, { size: Number(data.size) || 0, extra: actors.filter(a => data[`x${a.id}`] && who.includes(a.uuid)).map(a => a.uuid) });
  callPlayers(who, 'perigos');
  return message;
}

/** Abre a janela na tela dos donos dos personagens. */
export function callPlayers(uuids, tab) {
  const actors = uuids.map(u => fromUuidSync(u)).map(d => d?.actor ?? d).filter(Boolean);
  return sendToUsers('viagem.abrir', { tab }, game.users.filter(u => u.active && !u.isGM && actors.some(a => a.testUserPermission(u, 'OWNER'))).map(u => u.id));
}

let installed = false;
export function installViagem() {
  if (installed) return;
  installed = true;
  registerClientAction('viagem.abrir', async ({ tab } = {}) => (await import('./viagem-app.js')).openViagem({ tab: ['viagem', 'perigos', 'acampamento'].includes(tab) ? tab : 'viagem' }));
}
