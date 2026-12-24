/**
 * Regras de campanha na mesa (regras em campanha-rules.js): contadores da aventura, atividades na cidade e o grupo com
 * nome, líder e base. Os contadores são do mundo e só o mestre muda; as outras duas ligam nas Regras da mesa.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { clock } from '../core/events.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getTableRules } from '../core/table-rules.js';
import { grantTemp } from '../core/temporarios.js';
import { toTC, formatTC, pay, canAfford } from '../core/wallet.js';
import { ADVENTURE_EFFECT } from '../fabricacao/entreaventuras-rules.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BASE_POOL_SETTING, COUNTERS_SETTING, LEADER_SETTING } from './campanha-settings.js';
import {
  ACTIVITIES, BOOK, LAW_AND_ORDER, activityChanges, activityCounters, activityPicks, basePM, basePool, counterDiff, normalizeCounters, sessionCounters, splitInitiative, stepCounter
} from './campanha-rules.js';

const ACTIVITY_DAY = 'atividadeDia', LEADER_EFFECT = 'lider';
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre faz isso.'); };
const need = (on, name) => { if (!on) throw new Error(`T20 Toolkit: a regra ${name} está desligada nas Regras da mesa.`); };
const get = key => game.settings.get(MODULE_ID, key);
const formData = button => Object.fromEntries(new FormData(button.form));

/* ---------- contadores ---------- */

/** Contadores que o usuário pode ver. */
export const counterList = (user = game.user) => normalizeCounters(get(COUNTERS_SETTING)).filter(c => c.publico || user?.isGM);

/** Grava e avisa no chat o que mudou; os secretos só para o mestre. */
async function saveCounters(next, reason = '') {
  const before = normalizeCounters(get(COUNTERS_SETTING)), after = normalizeCounters(next);
  await game.settings.set(MODULE_ID, COUNTERS_SETTING, after);
  const changes = counterDiff(before, after);
  for (const open of [true, false]) {
    const rows = changes.filter(c => c.publico === open).map(c => [c.nome, `${c.de} → ${c.para}`]);
    if (rows.length) await postCard(null, { whisper: open ? null : 'gm', tool: 'mestre', title: 'Contador da aventura', rows, note: reason });
  }
  for (const c of changes) if (!c.para) ui.notifications.warn(`${c.nome} chegou a zero.`);
  return after;
}

/** Mestre: cria um contador. `opts`: { nome, valor, sessao, atividade, publico, nota }. */
export async function addCounter(opts = {}) {
  requireGM();
  if (!String(opts.nome ?? '').trim()) throw new Error('Dê um nome ao contador.');
  return saveCounters([...normalizeCounters(get(COUNTERS_SETTING)), { ...opts, id: foundry.utils.randomID() }]);
}
export async function changeCounter(id, change, reason = '') {
  requireGM();
  return saveCounters(stepCounter(get(COUNTERS_SETTING), id, change), reason);
}
export async function removeCounter(id) {
  requireGM();
  return saveCounters(normalizeCounters(get(COUNTERS_SETTING)).filter(c => c.id !== id));
}
export async function counterSession() {
  requireGM();
  return saveCounters(sessionCounters(get(COUNTERS_SETTING)), 'Sessão nova.');
}

/** Janela: contador novo, ou editar e apagar o que existe. */
export async function openCounter(id = '') {
  requireGM();
  const c = normalizeCounters(get(COUNTERS_SETTING)).find(x => x.id === id), v = c ?? LAW_AND_ORDER;
  const pick = await toolkitDialog().wait({
    window: { title: c ? c.nome : 'Contador novo' },
    content: `${c ? '' : `<p class="hint">Vem preenchido com Lei &amp; Ordem (${BOOK.contador}). Troque para o que a aventura contar.</p>`}
      <div class="form-group"><label>Nome</label><input type="text" name="nome" value="${escapeHtml(v.nome)}"></div>
      <div class="form-group"><label>Valor</label><input type="number" name="valor" min="0" value="${v.valor}"></div>
      <div class="form-group"><label>A cada sessão</label><input type="number" name="sessao" value="${v.sessao}"></div>
      <div class="form-group"><label>Cada atividade na cidade gasta 1</label><input type="checkbox" name="atividade" ${v.atividade ? 'checked' : ''}></div>
      <div class="form-group"><label>Os jogadores veem</label><input type="checkbox" name="publico" ${v.publico === false ? '' : 'checked'}></div>
      <div class="form-group"><label>Nota</label><input type="text" name="nota" value="${escapeHtml(v.nota)}"></div>`,
    rejectClose: false,
    buttons: [{ action: 'save', label: 'Salvar', default: true, callback: (_e, button) => ({ op: 'save', ...formData(button) }) }, ...(c ? [{ action: 'remove', label: 'Apagar', callback: () => ({ op: 'remove' }) }] : [])]
  });
  if (!pick?.op) return null;
  if (pick.op === 'remove') return removeCounter(id);
  const data = { ...pick, atividade: !!pick.atividade, publico: !!pick.publico };
  return c ? saveCounters(normalizeCounters(get(COUNTERS_SETTING)).map(x => (x.id === id ? { ...data, id } : x))) : addCounter(data);
}

/* ---------- atividades na cidade ---------- */

export { ACTIVITIES };
/** Opções da escolha de perícia da atividade: [[chave, nome]]. */
export const activityChoices = (actor, id) => { const keys = activityPicks(id); return sheetSkills(actor).filter(s => keys.includes(s.key)).map(s => [s.key, s.label]); };

/**
 * Faz uma atividade: cobra, põe o bônus até o fim da aventura e gasta o contador que as atividades gastam. Uma por dia.
 * `free`: outro personagem já gastou o contador nesta mesma saída.
 */
export async function doActivity(actor, id, { pick = '', free = false } = {}) {
  need(getTableRules().cityActivities, 'Atividades na cidade');
  if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.');
  const x = ACTIVITIES[id];
  if (!x) throw new Error('Atividade desconhecida.');
  const today = clock().dia, last = actor.getFlag(MODULE_ID, ACTIVITY_DAY);
  if (last === today) throw new Error(`${actor.name} já fez uma atividade hoje.`);
  const choices = activityChoices(actor, id), chosen = choices.find(([k]) => k === pick) ?? choices[0];
  if (x.cost && !(canAfford(actor, toTC(x.cost)) && await pay(actor, toTC(x.cost)))) throw new Error(`${actor.name} não tem ${formatTC(toTC(x.cost))}.`);
  await actor.setFlag(MODULE_ID, ACTIVITY_DAY, today);
  const changes = activityChanges(id, chosen?.[0]).map(([key, v]) => ({ key, mode: 2, value: String(v), priority: 0 }));
  if (changes.length || x.text) await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: x.label, img: 'icons/svg/upgrade.svg', changes, description: `<p>${x.text ?? 'Bônus até o fim da aventura.'} (${BOOK.atividades})</p>`,
    flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [ADVENTURE_EFFECT]: true } }
  }]);
  const rows = [['Custo', `8 horas${x.cost ? ` e ${formatTC(toTC(x.cost))}` : ''}`]];
  if (chosen) rows.push(['Perícia', `${chosen[1]} +2`]);
  for (const pool of ['pv', 'pm']) if (x[pool]) {
    const roll = await new Roll(x[pool]).evaluate();
    await grantTemp(actor, { id: `atividade-${id}`, nome: x.label, [pool]: roll.total, expira: 'aventura' });
    rows.push([`${pool.toUpperCase()} temporários`, String(roll.total)]);
  }
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: x.label, subtitle: actor.name, rows, note: `${x.text ? `${x.text} ` : ''}Vale até o fim da aventura.` });
  // O bônus já foi pago: sem mestre conectado, só avisa que o contador não mudou.
  if (!free) await gmCall('campanha.atividade', {}).catch(error => ui.notifications.warn(`Contador da aventura: ${error.message}`));
  return x;
}

/* ---------- grupo: nome, líder e base ---------- */

export const leaderId = () => String(get(LEADER_SETTING) ?? '');
const leaderEffects = actor => [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[LEADER_EFFECT]);

/** Mestre: escolhe o líder ('' tira) e como o grupo divide o bônus de Iniciativa. */
export async function setLeader(id = '', split = null) {
  requireGM();
  need(getTableRules().groupUnity, 'Grupo unido');
  const members = groupMembers(), ids = members.map(a => a.id);
  if (id && !ids.includes(id)) throw new Error('O líder precisa ser membro do grupo.');
  const bonus = id ? splitInitiative(ids, split ?? Object.fromEntries(ids.map(k => [k, 1]))) : {};
  for (const a of members) {
    const old = leaderEffects(a).map(e => e.id);
    if (old.length) await a.deleteEmbeddedDocuments('ActiveEffect', old);
    if (bonus[a.id]) await a.createEmbeddedDocuments('ActiveEffect', [{
      name: 'Grupo com líder', img: 'icons/svg/upgrade.svg', changes: [{ key: 'system.pericias.inic.bonus', mode: 2, value: String(bonus[a.id]), priority: 0 }],
      description: `<p>${BOOK.grupo}</p>`, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [LEADER_EFFECT]: true } }
    }]);
  }
  await game.settings.set(MODULE_ID, LEADER_SETTING, id);
  return bonus;
}
export async function openLeader() {
  requireGM();
  const members = groupMembers();
  if (!members.length) throw new Error('O grupo não tem membros.');
  const now = a => leaderEffects(a).reduce((s, e) => s + (Number(e.changes?.[0]?.value) || 0), 0), chosen = leaderId();
  const data = await toolkitDialog().prompt({
    window: { title: 'Líder do grupo' },
    content: `<div class="form-group"><label>Líder</label><select name="lider"><option value="">Nenhum</option>${members.map(a => `<option value="${a.id}" ${a.id === chosen ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}</select></div>
      <p class="hint">Com um líder, o grupo divide +${members.length} em Iniciativa como quiser (${BOOK.grupo}).</p>
      ${members.map(a => `<div class="form-group"><label>${escapeHtml(a.name)}</label><input type="number" name="i-${a.id}" min="0" max="${members.length}" value="${chosen ? now(a) : 1}"></div>`).join('')}`,
    ok: { label: 'Salvar', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  return data ? setLeader(data.lider, Object.fromEntries(members.map(a => [a.id, Number(data[`i-${a.id}`]) || 0]))) : null;
}

/** PM da base agora: { pool, spent, left }. */
export const basePoolNow = () => basePM(basePool(groupMembers().map(a => a.system?.attributes?.pm?.max)), get(BASE_POOL_SETTING), clock().dia);
/** Usa PM da base: recupera `n` PM do personagem, sem passar do máximo dele. O grupo precisa estar na base. */
export async function drawBasePM(actor, n = 1) {
  need(getTableRules().groupUnity, 'Grupo unido');
  if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.');
  return gmCall('campanha.pmDaBase', { id: actor.id, n });
}
async function writeBasePM({ id, n }, user) {
  need(getTableRules().groupUnity, 'Grupo unido');
  const actor = groupMembers().find(a => a.id === id);
  if (!actor || !(user?.isGM || actor.testUserPermission(user, 'OWNER'))) throw new Error('Só membros do grupo usam os PM da base.');
  const { spent, left } = basePoolNow(), pm = actor.system.attributes.pm;
  const take = Math.min(left, Math.max(0, Math.trunc(Number(n) || 0)), Math.max(0, (Number(pm.max) || 0) - (Number(pm.value) || 0)));
  if (!take) throw new Error(left ? `${actor.name} já está com os PM cheios.` : 'A base está sem PM.');
  await game.settings.set(MODULE_ID, BASE_POOL_SETTING, { gasto: spent + take, dia: clock().dia });
  await actor.update({ 'system.attributes.pm.value': (Number(pm.value) || 0) + take });
  await postCard(actor, { tool: 'grupo', title: 'PM da base', subtitle: actor.name, rows: [['Usou', `${take} PM`], ['Restam na base', String(left - take)]], note: `Só enquanto estiver na base, que recupera 1 PM por dia (${BOOK.grupo}).` });
  return take;
}

let installed = false;
export function installCampanha() {
  if (installed) return;
  installed = true;
  registerGmAction('campanha.atividade', async () => { await saveCounters(activityCounters(get(COUNTERS_SETTING)), 'Atividade na cidade.'); return true; });
  registerGmAction('campanha.pmDaBase', (payload, user) => writeBasePM(payload ?? {}, user));
}
