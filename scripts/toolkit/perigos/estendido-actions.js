/**
 * Teste estendido na mesa (regras em estendido-rules.js): o mestre monta com as criaturas marcadas e sai um cartão no
 * chat com sucessos, falhas, a CD do momento e um botão por participante. Cada jogador escolhe a perícia e rola pela
 * janela do sistema; o mestre anota (ação `mestre.estendido`), aplica o dano da falha e o cartão se fecha sozinho.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, hasPower } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { chatCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import {
  COMPLEXITIES, JOURNEYS, TERRAINS, journeyTest, normalizeExtended, successes, failures, currentDC, roundOf, playedThisRound, skillBlock, recordTest, undoLast, extendedNotes
} from './estendido-rules.js';

export const EXTENDED_FLAG = 'estendido';
const PATH = `flags.${MODULE_ID}.==${EXTENDED_FLAG}`;
const log = error => console.error('[T20 Toolkit] Teste estendido:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre monta testes estendidos.'); };
const actorOf = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };
const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };

export const extendedOf = message => { const raw = message?.flags?.[MODULE_ID]?.[EXTENDED_FLAG]; return raw ? normalizeExtended(raw) : null; };

/* ---------- montar ---------- */

async function participants(uuids) {
  const out = [];
  for (const uuid of new Set(uuids)) { const actor = await actorOf(uuid); if (actor) out.push({ uuid, name: actor.name, actor }); }
  if (!out.length) throw new Error('Marque pelo menos um personagem.');
  return out;
}

/** Janela para montar o teste com as criaturas marcadas. Devolve a mensagem, ou null se cancelou. */
export async function setupExtended(uuids = []) {
  requireGM();
  const who = await participants(uuids);
  const skills = sheetSkills(who[0].actor);
  const row = i => `<div class="form-group"><label>Perícia ${i + 1}</label><div class="form-fields"><select name="s${i}"><option value="">${i ? 'nenhuma' : 'aberto: os jogadores escolhem'}</option>${skills.map(s => `<option value="${escapeHtml(s.key)}">${escapeHtml(s.label)}</option>`).join('')}</select><input type="number" name="n${i}" min="0" max="20" placeholder="sucessos" aria-label="Sucessos exigidos nesta perícia"></div></div>`;
  const data = await toolkitDialog().prompt({
    window: { title: 'Teste estendido' },
    content: `<p>${who.map(w => escapeHtml(w.name)).join(', ')}</p>
      <div class="form-group"><label>Tarefa</label><input type="text" name="title" placeholder="Atravessar o pântano"></div>
      <div class="form-group"><label>Complexidade</label><select name="need">${COMPLEXITIES.map(c => `<option value="${c.need}" ${c.need === 5 ? 'selected' : ''}>${c.label}</option>`).join('')}</select></div>
      <div class="form-group"><label>CD</label><input type="number" name="cd" min="1" value="20"></div>
      ${[0, 1, 2].map(row).join('')}<p class="hint">Sem perícia: teste aberto, cada uma vale só uma vez. Com sucessos em todas, a soma troca a complexidade.</p>
      <div class="form-group"><label>CD por teste feito</label><input type="number" name="step" min="0" value="0"><p class="hint">O livro sugere +2.</p></div>
      <div class="form-group"><label>CD por falha</label><input type="number" name="failStep" min="0" value="0"><p class="hint">O livro sugere −2 nos testes seguintes, o mesmo que +2.</p></div>
      <div class="form-group"><label>Dano em quem falha</label><input type="text" name="damage" placeholder="3d6"></div>
      <div class="form-group"><label>CD secreta</label><input type="checkbox" name="secret"></div>`,
    ok: { label: 'Começar', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  if (!data) return null;
  const picked = [0, 1, 2].filter(i => data[`s${i}`]).map(i => ({ key: data[`s${i}`], label: skills.find(s => s.key === data[`s${i}`])?.label, need: data[`n${i}`] }));
  return startExtended(uuids, { ...data, secret: !!data.secret, skills: picked });
}

/** Janela da Jornada pelos ermos: o tamanho e o terreno. Devolve a mensagem, ou null se cancelou. */
export async function setupJourney(uuids = []) {
  requireGM();
  const who = await participants(uuids);
  const data = await toolkitDialog().prompt({
    window: { title: 'Jornada pelos ermos' },
    content: `<p>${who.map(w => escapeHtml(w.name)).join(', ')}</p>
      <div class="form-group"><label>Viagem</label><select name="need">${JOURNEYS.map(j => `<option value="${j.need}">${j.label}</option>`).join('')}</select></div>
      <div class="form-group"><label>Terreno</label><select name="cd">${TERRAINS.map(t => `<option value="${t.cd}">${t.label}</option>`).join('')}</select></div>
      <p class="hint">O grupo chega ao destino de qualquer jeito. A cada falha, todos perdem 2d6 PV; com três falhas, −1 PM máximo por nível até o fim da aventura.</p>`,
    ok: { label: 'Começar', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  return data ? startExtended(uuids, journeyTest(data)) : null;
}

/**
 * Começa sem a janela. `opts`: { title, need: 5, cd: 20, skills: ['sobr'] ou [{ key, need }], step, failStep, damage: '3d6',
 * damageType, maxFails: 3, secret, reuse: ['sobr'], damageAll, shake }. Sem `skills`, o teste é aberto.
 */
export async function startExtended(uuids = [], opts = {}) {
  requireGM();
  const who = await participants(uuids);
  const known = new Map(sheetSkills(who[0].actor).map(s => [s.key, s.label]));
  const skills = [].concat(opts.skills ?? []).map(s => (typeof s === 'string' ? { key: s } : s)).map(s => ({ ...s, label: s.label ?? known.get(s.key) ?? s.key }));
  const bad = skills.find(s => !known.has(s.key));
  if (bad) throw new Error(`Perícia desconhecida: ${bad.key}.`);
  if (opts.damage && !Roll.validate(String(opts.damage))) throw new Error(`Não entendi o dano "${opts.damage}".`);
  const state = normalizeExtended({ ...opts, skills, open: !skills.length, log: [], ended: '', actors: who.map(({ uuid, name }) => ({ uuid, name })) });
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: state.title, html: '<div data-t20tk-estendido></div>' }),
    flags: { [MODULE_ID]: { [EXTENDED_FLAG]: state } }
  });
}

/* ---------- rolar e anotar ---------- */

async function pickSkill(actor, t) {
  const pool = t.open ? sheetSkills(actor) : t.skills.map(s => sheetSkills(actor).find(x => x.key === s.key)).filter(Boolean);
  const free = pool.filter(s => !skillBlock(t, s.key));
  if (free.length < 2) return free[0] ?? null;
  const best = [...free].sort((a, b) => b.value - a.value);
  const key = await toolkitDialog().prompt({
    window: { title: `${t.title}: ${actor.name}` },
    content: `<div class="form-group"><label>Perícia</label><select name="key">${best.map(s => `<option value="${escapeHtml(s.key)}">${escapeHtml(s.label)} ${s.value >= 0 ? '+' : ''}${s.value}</option>`).join('')}</select></div>${t.open ? '<p class="hint">Conte à mesa como a perícia ajuda na tarefa. Ela não pode ser usada de novo.</p>' : ''}`,
    ok: { label: 'Rolar', callback: (_e, button) => button.form.elements.key.value }, rejectClose: false
  });
  return key ? free.find(s => s.key === key) : null;
}

/** O dono do personagem faz um teste do cartão. */
export async function rollExtended(message, uuid, { key = null, event = null } = {}) {
  const t = extendedOf(message);
  if (!t || t.ended) return null;
  const actor = await actorOf(uuid);
  if (!actor?.isOwner) throw new Error('Você não controla esse personagem.');
  if (playedThisRound(t, uuid) && !game.user.isGM) throw new Error(`${actor.name} já fez o teste desta rodada.`);
  const skill = key ? sheetSkills(actor).find(s => s.key === key) : await pickSkill(actor, t);
  if (!skill) return null;
  const roll = await actor.rollPericia(skill.key, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  // O cartão já diz se passou: a CD pode ter mudado enquanto a janela estava aberta.
  const sora = hasPower(actor, 'Herança de Sora') ? 2 : 0;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'mestre', title: t.title, result: sora ? `${skill.label}, +2 pela Herança de Sora` : skill.label }) });
  return gmCall('mestre.estendido', { messageId: message.id, uuid, key: skill.key, total: roll.total + sora });
}

// Uma gravação por cartão de cada vez: dois jogadores rolando juntos leriam o mesmo estado e um apagaria o outro.
const queues = new Map();
function enqueue(id, fn) {
  const run = (queues.get(id) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(id, run);
  run.finally(() => { if (queues.get(id) === run) queues.delete(id); }).catch(() => null);
  return run;
}

function writeTest({ messageId, uuid, key, total }, user) {
  return enqueue(messageId, async () => {
    const message = game.messages.get(messageId);
    const t = extendedOf(message);
    if (!t) throw new Error('Teste estendido não encontrado.');
    const actor = await actorOf(uuid);
    if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Você não controla esse personagem.');
    if (!user?.isGM && playedThisRound(t, uuid)) throw new Error(`${actor.name} já fez o teste desta rodada.`);
    const label = sheetSkills(actor).find(s => s.key === key)?.label ?? key;
    const next = recordTest(t, { uuid, key, label, total });
    await message.update({ [PATH]: next });
    const passed = next.log.at(-1).passed;
    if (!passed && t.damage) {
      const { applyBatch } = await import('../mestre/mestre-actions.js');
      const hit = await applyBatch(t.damageAll ? t.actors.map(a => a.uuid) : [uuid], { modo: 'dano', valor: t.damage, tipo: t.damageType });
      next.log.at(-1).lost = Number(hit.total) || 0;
      await message.update({ [PATH]: next });
      await ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', tone: 'warning', title: `${t.title}: falha`, rows: [[t.damageAll ? 'Todos' : actor.name, `${hit.total} ${t.damageType === 'perda' ? 'de perda de vida' : 'de dano'} (${t.damage})`]] }) });
    }
    if (t.shake && next.ended === 'falha') await shakeAll(next);
    return { passed, ended: next.ended };
  });
}

/** Falha total numa jornada: todos perdem PM máximo até o fim da aventura. */
async function shakeAll(t) {
  const { shake } = await import('../fabricacao/entreaventuras-actions.js');
  for (const a of t.actors) { const actor = await actorOf(a.uuid); if (actor) await shake(actor, `${t.title}: exaustão`); }
  await ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', tone: 'warning', title: `${t.title}: três falhas`, note: 'Todos com −1 PM máximo por nível. Sai em Fim da aventura.' }) });
}

/** Mestre: tira o último teste ou encerra sem resultado. */
export function editExtended(message, { desfazer = false, encerrar = false } = {}) {
  requireGM();
  return enqueue(message.id, async () => {
    const t = extendedOf(message);
    if (!t) return null;
    const next = desfazer ? undoLast(t) : encerrar ? { ...t, ended: 'encerrado' } : t;
    await message.update({ [PATH]: next });
    return next;
  });
}

/** Mestre: muda os dados da viagem (dia, clima). `fn` recebe e devolve `trip`. */
export function updateTrip(message, fn) {
  requireGM();
  return enqueue(message.id, async () => {
    const t = extendedOf(message);
    if (t?.trip) await message.update({ [PATH]: { ...t, trip: fn(t.trip) } });
  });
}

/* ---------- cartão ---------- */

const ENDINGS = Object.freeze({ sucesso: 'Sucesso: a tarefa foi cumprida.', falha: 'Falha total.', encerrado: 'Encerrado pelo mestre.' });

function decorate(message, html) {
  const t = extendedOf(message);
  const box = t && html?.querySelector?.('[data-t20tk-estendido]');
  if (!box) return;
  const isGM = !!game.user?.isGM;
  const cd = t.secret && !isGM ? 'CD secreta' : `CD ${currentDC(t)}${t.secret ? ' (secreta)' : ''}`;
  const skills = t.skills.map(s => `${s.label}${s.need ? ` ${successes(t, s.key)}/${s.need}` : ''}`).join(', ');
  const sub = [t.ended ? '' : `Rodada ${roundOf(t)}`, t.ended ? '' : cd, skills, ...extendedNotes(t)].filter(Boolean).join(' · ');
  const last = t.log.slice(-8).reverse();
  box.innerHTML = `<p class="t20tk-chat-sub">${escapeHtml(sub)}</p>
    <dl class="t20tk-chat-rows"><div><dt>Sucessos</dt><dd><b>${successes(t)}</b> de ${t.need}</dd></div><div><dt>Falhas</dt><dd><b>${failures(t)}</b> de ${t.maxFails}</dd></div>
      ${last.map(e => `<div><dt>${escapeHtml(e.name)}, ${escapeHtml(e.label)}</dt><dd>${e.total}${t.secret && !isGM ? '' : ` contra CD ${e.cd}`} · ${e.passed ? 'sucesso' : 'falha'}</dd></div>`).join('')}</dl>
    ${t.ended ? `<p class="t20tk-chat-note"><b>${ENDINGS[t.ended]}</b></p>` : `<div class="t20tk-test-list">${t.actors.map(a => {
    const mine = !!actorNow(a.uuid)?.isOwner;
    const played = playedThisRound(t, a.uuid);
    return `<div class="t20tk-test-row"><button type="button" data-ext-roll="${escapeHtml(a.uuid)}" ${mine && (isGM || !played) ? '' : 'disabled'}><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(a.name)}</button><span class="t20tk-test-status">${played ? 'já rolou' : 'falta rolar'}</span></div>`;
  }).join('')}</div>`}
    ${isGM && (t.log.length || !t.ended) ? `<div class="t20tk-test-list">${t.log.length ? '<button type="button" data-ext-edit="desfazer">Tirar o último teste</button>' : ''}${t.ended ? '' : '<button type="button" data-ext-edit="encerrar">Encerrar</button>'}</div>` : ''}`;
  const run = (button, fn) => button.addEventListener('click', async ev => {
    ev.preventDefault();
    button.disabled = true;
    try { await fn(ev); } catch (error) { log(error); ui.notifications.error(`Teste estendido: ${error.message}`); }
    if (button.isConnected) button.disabled = false;
  });
  for (const b of box.querySelectorAll('[data-ext-roll]')) run(b, ev => rollExtended(message, b.dataset.extRoll, { event: ev }));
  for (const b of box.querySelectorAll('[data-ext-edit]')) run(b, () => editExtended(message, { [b.dataset.extEdit]: true }));
}

let installed = false;
export function installEstendido() {
  if (installed) return;
  installed = true;
  registerGmAction('mestre.estendido', (payload, user) => writeTest(payload ?? {}, user));
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
