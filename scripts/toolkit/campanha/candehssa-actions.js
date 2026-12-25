/** Candeh'ssa na mesa (regras em candehssa-rules.js): honrarias, afinidade, missões e aposta, pelo Painel do Mestre. */
import { MODULE_ID } from '../../constants.js';
import { actorLevel } from '../core/t20.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { grantTemp } from '../core/temporarios.js';
import { canAfford, formatTC, pay, receive, toTC } from '../core/wallet.js';
import { patamar } from '../bases/bases-rules.js';
import { scenePartner } from '../fabricacao/ajudas-actions.js';
import { postCard } from '../ui/chat.js';
import { actorsOf, askForm, note, numberField, registerTool, requireGM, selectField, showWhen } from '../mestre/ferramentas-actions.js';
import { CITY_SETTING } from './campanha-settings.js';
import { ACTIONS_PER_VISIT, BOOK, LEVELS, NPCS, PLACES, affinity, arenaBet, honorProblem, mission, normalizeCity, npcChanges, paOf } from './candehssa-rules.js';

const FLAG = 'candehssa';
export const cityState = () => { try { return normalizeCity(game.settings.get(MODULE_ID, CITY_SETTING)); } catch { return normalizeCity(); } };
const change = ([key, value]) => ({ key, mode: 2, value: String(value), priority: null });
const total = async f => (await new Roll(f).evaluate()).total;
const tierOf = actor => patamar(actorLevel(actor));
const npc = id => { const n = NPCS.find(x => x.id === id); if (!n) throw new Error(`Habitante desconhecido. Use ${NPCS.map(x => x.id).join(', ')}.`); return n; };
const say = (actor, title, rows = [], text = '', tone = 'info') => postCard(actor, { tool: 'mestre', tone, title, rows, note: [text, `(${BOOK})`].filter(Boolean).join(' ') });

async function save(city) { requireGM(); await game.settings.set(MODULE_ID, CITY_SETTING, city); return city; }
const levelOf = (city, actor, id) => affinity(paOf(city, actor.id, id), !!city.demands[`${actor.id}:${id}`]);

/** Refaz os efeitos da honraria e da afinidade ativa na ficha. */
async function dress(city, actor) {
  const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[FLAG]).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  const out = [], tier = tierOf(actor), place = PLACES[city.honors[actor.id]], id = city.active[actor.id], n = NPCS.find(x => x.id === id);
  const make = (name, text, changes) => ({ name, img: 'icons/svg/city.svg', description: `<p>${text}</p><p>${BOOK}</p>`, changes: changes.map(change), flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [FLAG]: true } } });
  if (place) out.push(make(`Honraria: ${place.label}`, place.honor, place.changes?.() ?? []));
  const level = n ? levelOf(city, actor, id) : -1;
  if (level >= 0) out.push(make(`${n.name}: ${LEVELS[level]}`, n.texts.slice(0, level + 1).join(' '), npcChanges(id, level, tier)));
  if (out.length) await actor.createEmbeddedDocuments('ActiveEffect', out);
}
const spendAct = (city, actor) => {
  const n = Number(city.acts[actor.id]) || 0;
  if (n >= ACTIONS_PER_VISIT) throw new Error(`${actor.name} já fez as ${ACTIONS_PER_VISIT} ações desta visita.`);
  city.acts[actor.id] = n + 1;
};

/** Interagir com um habitante: +1 PA, ou +2 se tem a ver com os gostos dele. */
export async function interact(actor, id, liked = false) {
  const city = cityState(), n = npc(id), before = levelOf(city, actor, id);
  spendAct(city, actor);
  const pa = Math.min(7, paOf(city, actor.id, id) + (liked ? 2 : 1));
  city.pa[actor.id] = { ...(city.pa[actor.id] ?? {}), [id]: pa };
  await save(city);
  const level = levelOf(city, actor, id);
  if (level !== before && city.active[actor.id] === id) await dress(city, actor);
  await say(actor, `${actor.name} e ${n.name}: ${pa} de 7 PA`, [['Nível', level >= 0 ? LEVELS[level] : ''], ['Novo benefício', level > before ? n.texts[level] : ''], ['Última Demanda', pa >= 7 && level < 2 ? 'disponível: cumprir abre o último benefício' : '']], '', 'success');
  return pa;
}
export async function setBenefactor(actor, id) {
  const city = cityState();
  if (id && levelOf(city, actor, id) < 0) throw new Error(`${actor.name} ainda não tem afinidade com ${npc(id).name}.`);
  if (id) city.active[actor.id] = id; else delete city.active[actor.id];
  await save(city);
  await dress(city, actor);
}
/** Última Demanda cumprida. */
export async function fulfillDemand(actor, id) {
  const city = cityState(), n = npc(id);
  if (paOf(city, actor.id, id) < 7) throw new Error('A Última Demanda só vem com 7 PA.');
  city.demands[`${actor.id}:${id}`] = true;
  await save(city);
  await dress(city, actor);
  await say(actor, `${n.name} se tornou íntimo de ${actor.name}`, [['Benefício', n.texts[2]]], '', 'success');
}
export async function takeHonor(actor, place) {
  const city = cityState();
  if (place) { const p = honorProblem(city, actor.id, place); if (p) throw new Error(p); city.honors[actor.id] = place; } else delete city.honors[actor.id];
  await save(city);
  await dress(city, actor);
  if (place) await say(actor, `Honraria: ${PLACES[place].label}`, [['Recebe', PLACES[place].honor]], 'Até sair de uma masmorra.', 'success');
}
export async function rollMission() {
  const city = cityState(), { groupMembers } = await import('../grupo/grupo-actions.js'), limit = Math.max(1, groupMembers().length);
  if (city.missions.length >= limit) throw new Error(`O grupo já tem ${limit} missões aceitas.`);
  const m = mission(await total('2d8'), await total('1d8'), await total('1d6'));
  city.missions.push(m);
  await save(city);
  await say(null, `Missão: ${m.goal}`, [['Quem pede', PLACES[m.place].label], ['Recompensa', m.reward]], m.text);
  return m;
}
export async function closeMission(i, done = true) {
  const city = cityState(), [m] = city.missions.splice(i, 1);
  if (!m) throw new Error('Essa missão não está na lista.');
  if (done) { city.done += 1; city.access = [...new Set([...city.access, m.place])]; }
  await save(city);
  await say(null, done ? `Missão concluída: ${m.goal}` : `Missão abandonada: ${m.goal}`, done ? [['Recompensa', m.reward], ['Honraria liberada', `${PLACES[m.place].label}: ${PLACES[m.place].honor}`]] : [], '', done ? 'success' : 'warning');
}
export async function bet(actor, amount) {
  requireGM();
  const cost = toTC(amount);
  if (!(canAfford(actor, cost) && await pay(actor, cost))) throw new Error(`${actor.name} não tem ${formatTC(cost)}.`);
  const luta = Number(actor.system?.pericias?.luta?.value) || 0, r = await rollAsOwner(actor, { formula: `1d20 ${luta < 0 ? `- ${-luta}` : `+ ${luta}`}`, tool: 'mestre', title: 'Combate na arena', label: 'Luta' });
  const back = toTC(amount * arenaBet(r.total));
  if (back) await receive(actor, back);
  await say(actor, `${actor.name} na arena: ${r.total}`, [['Apostou', formatTC(cost)], ['Recebeu', back ? formatTC(back) : 'nada']], 'Uma vez por repouso.', back >= cost ? 'success' : 'error');
}
/** Volta à cidade: ações novas e honrarias devolvidas. */
export async function newVisit() {
  const city = cityState(), ids = Object.keys(city.honors);
  Object.assign(city, { visit: city.visit + 1, acts: {}, honors: {} });
  await save(city);
  for (const id of ids) { const a = game.actors.get(id); if (a) await dress(city, a); }
  await say(null, 'De volta a Candeh’ssa', [['Ações', `${ACTIONS_PER_VISIT} por personagem: interagir, visitar, treinar, fabricar ou investigar (CD 20 + nível)`]], 'As honrarias foram devolvidas. Cada um pode trocar de habitante.');
}
async function callHelp(actor) {
  const city = cityState(), id = city.active[actor.id], n = id && npc(id), level = n ? levelOf(city, actor, id) : -1;
  if (level < 0) throw new Error('Sem afinidade ativa.');
  const pv = n.cena?.[level]?.(tierOf(actor)), partner = n.partner?.[level];
  if (pv) return grantTemp(actor, { id: `candehssa-${id}`, nome: n.name, pv, expira: 'cena' });
  if (partner) { const [type, lv] = partner.split(':'); return scenePartner(actor, { type, level: lv, source: n.name, note: `(${BOOK})` }); }
  return say(actor, `${n.name}: ${LEVELS[level]}`, n.texts.slice(0, level + 1).map((t, i) => [LEVELS[i], t]));
}

async function open(uuids) {
  const [actor] = uuids.length ? await actorsOf(uuids) : [null], city = cityState(), forNpc = NPCS.map(n => [n.id, `${n.name}${n.place ? `, ${PLACES[n.place].label}` : ''}${actor ? ` (${paOf(city, actor.id, n.id)} PA)` : ''}: gosta de ${n.likes}`]);
  const data = await askForm(`Candeh’ssa, visita ${city.visit}`, `${note(actor ? `${actor.name}: ${Number(city.acts[actor.id]) || 0} de ${ACTIONS_PER_VISIT} ações.` : 'Marque um personagem para afinidade, honraria e aposta.')}
    ${selectField('op', 'O que fazer', [...(actor ? [['gosta', 'Interagir com algo de que gosta (+2 PA)'], ['interagir', 'Interagir (+1 PA)'], ['ativo', 'Escolher o habitante que ajuda'], ['ajuda', 'Usar a ajuda ativa'], ['demanda', 'Última Demanda cumprida'], ['honra', 'Receber honraria'], ['aposta', 'Lutar e apostar na arena'], ['acao', 'Outra ação da visita']] : []), ['missao', 'Sortear missão'], ...city.missions.flatMap((m, i) => [[`feita:${i}`, `Concluir: ${m.goal} (${PLACES[m.place].label})`], [`larga:${i}`, `Abandonar: ${m.goal}`]]), ['visita', 'Voltar à cidade: nova visita']])}
    ${actor ? `${showWhen('op', ['gosta', 'interagir', 'ativo', 'demanda'], selectField('npc', 'Habitante', forNpc, city.active[actor.id] ?? 'aaliyah'))}${showWhen('op', ['honra'], selectField('place', 'Lugar da honraria', [['', 'Nenhum'], ...Object.entries(PLACES).map(([k, p]) => [k, `${p.label}${city.access.includes(k) ? '' : ' (sem acesso)'}`])]))}${showWhen('op', ['aposta'], numberField('n', 'Aposta (T$)', 100))}` : ''}`, 'Fazer', { width: 520 });
  if (!data) return null;
  const [op, i] = data.op.split(':');
  const run = {
    gosta: () => interact(actor, data.npc, true), interagir: () => interact(actor, data.npc), ativo: () => setBenefactor(actor, data.npc), ajuda: () => callHelp(actor), demanda: () => fulfillDemand(actor, data.npc),
    honra: () => takeHonor(actor, data.place), aposta: () => bet(actor, data.n), acao: async () => { const c = cityState(); spendAct(c, actor); await save(c); }, missao: rollMission, feita: () => closeMission(Number(i)), larga: () => closeMission(Number(i), false), visita: newVisit
  }[op];
  return run?.();
}

/** Estalagem: 1 PV e 1 PM a mais por nível no descanso. */
async function innRest({ actor }) {
  if (!actor?.isOwner || cityState().honors[actor.id] !== 'estalagem') return;
  const { pv, pm } = actor.system.attributes, n = actorLevel(actor), up = v => Math.min(Number(v.max) || 0, (Number(v.value) || 0) + n);
  await actor.update({ 'system.attributes.pv.value': up(pv), 'system.attributes.pm.value': up(pm) });
}

let installed = false;
export function installCandehssa() {
  if (installed) return;
  installed = true;
  registerTool({ id: 'candehssa', group: 'Campanha', label: 'Candeh’ssa', hint: 'Ações da visita, habitantes, honrarias, missões e arena.', book: BOOK, run: open });
  Hooks.on('t20Toolkit.nightRest', p => { innRest(p ?? {}).catch(error => console.error('[T20 Toolkit] Candeh’ssa:', error)); });
}
