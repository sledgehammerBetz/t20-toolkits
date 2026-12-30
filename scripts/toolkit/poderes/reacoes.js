/**
 * Poderes de reação — ganchos no Foundry (regras em reacoes-rules.js).
 *
 * O mestre ativo acompanha:
 *  - o cartão de ataque (ataques-actions.js): atacado, atingido e errou para cada alvo; aliadoAtingido para quem está
 *    do mesmo lado do alvo na cena (com o alcance do poder, se o mapa deixa medir);
 *  - os PV de cada ficha (t20Toolkit.poolChanged, do Painel do Mestre): danoSofrido, aliadoDano e queda;
 *  - o cartão de ataque de quem ataca: acerto (para ele), aliadoAcertou e aliadoCritico (para os aliados dele);
 *  - as rolagens (t20Toolkit.roll): ataque, magia, magiaInimiga (para o outro lado), usouPoder e pericia;
 *  - o resultado das resistências pedidas pelo Toolkit (t20Toolkit.saveResult): resistencia.
 * 'manual' (reacoes-catalogo.js) é lembrete: aparece na lista e nunca pergunta.
 * Para cada personagem com um poder que reage àquilo, pergunta ao jogador dono conectado (senão ao próprio mestre)
 * numa janela pequena que fecha sozinha em alguns segundos: nada espera a resposta, o turno segue.
 * "Usar" rola o poder pelo sistema (gasta os PM, posta o cartão e conta o uso limitado) e, se o poder reduz o dano,
 * devolve os PV. Poder com usos esgotados não pergunta.
 */
import { MODULE_ID } from '../../constants.js';
import { setting } from '../core/util.js';
import { escapeHtml, messageItem } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { spendActorUse, usesUsed } from '../core/events.js';
import { isActiveGM, sendToUsers, registerClientAction } from '../core/socket.js';
import { pickRoller } from '../core/remote-roll.js';
import { isMeleeWeapon } from '../mesa/janela-rules.js';
import { chatCard } from '../ui/chat.js';
import { fold, isBuiltin } from './registro-rules.js';
import { reactionOf, reactionApplies, reductionAmount, reductionSkill, versionedReaction, promptText, offerKey, promptSeconds, usedLine, weaponTraits } from './reacoes-rules.js';
import { REACTION_VERSIONS } from './reacoes-catalogo.js';
import { classifyMessage } from '../core/events-rules.js';
import { registryEntries, useState } from './registro.js';
import { toolkitDialog } from '../ui/dialog.js';
import { isEquipped } from '../melhorias/acessorios.js';

export const SETTING_REACTIONS = 'poderesReacoes';
export const SETTING_REACTION_TIME = 'poderesReacoesTempo';
export const REACTION_FLAG = 'reacao';
const CLIENT_ACTION = 'poderes.reacao';

const log = error => console.error('[T20 Toolkit] Reações:', error);

const mode = () => setting(SETTING_REACTIONS, 'dono');
const automationOn = () => setting('powerAutomation', true) !== false;
const emit = (name, data) => { try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); } };

export function registerReacoesSettings() {
  game.settings.register(MODULE_ID, SETTING_REACTIONS, {
    name: 'Poderes: perguntar pelas reações',
    hint: 'Quando um personagem com um poder de Reação (Rolamento Defensivo, Bloqueio Divino, Esquiva Técnica...) é atacado, atingido, sofre dano ou cai, o Toolkit pergunta se ele usa o poder. A pergunta fecha sozinha e não segura o turno.',
    scope: 'world', config: true, type: String, default: 'dono',
    choices: { dono: 'Perguntar ao jogador dono (ou ao mestre)', mestre: 'Perguntar só ao mestre', off: 'Desligado' }
  });
  game.settings.register(MODULE_ID, SETTING_REACTION_TIME, {
    name: 'Poderes: segundos para responder a uma reação',
    hint: 'Depois disso a pergunta fecha sozinha, como se a resposta fosse "agora não".',
    scope: 'world', config: true, type: Number, default: 20, range: { min: 5, max: 120, step: 5 }
  });
}

/* ---------- quais reações a ficha tem ---------- */

const description = item => item?.system?.description?.value ?? item?.system?.descricao?.value ?? item?.system?.description ?? '';

/**
 * Reações da ficha: [{ item, entry }]. Uma entrada do registro com o nome do poder vence a flag do item, que vence
 * o texto (poderes com execução "Reação").
 */
export function actorReactions(actor) {
  const all = registryEntries({ desligadas: true });
  const off = new Set(all.filter(e => e.ativo === false).map(e => e.id));
  const registered = all.filter(e => e.reacao && e.ativo !== false && !off.has(e.id));
  const named = (list, item) => list.find(e => e.poderes.some(p => fold(p) === fold(item.name)));
  const mine = registered.filter(e => !isBuiltin(e));
  const builtin = registered.filter(e => isBuiltin(e));
  const offNames = all.filter(e => e.ativo === false);
  const out = [];
  for (const item of actor?.items ?? []) {
    // Item vestido (Pingente da Dor Partilhada) e consumível (runa, encanto): só os que estão na lista de reações.
    if (item.type !== 'poder' && !(item.type === 'consumivel' || (item.type === 'equipamento' && isEquipped(item)))) continue;
    if (item.type !== 'poder' && !named(registered, item)) continue;
    const flag = item.flags?.[MODULE_ID]?.[REACTION_FLAG];
    if (flag === false) continue;
    // Amigo Protetor fica na ficha do melhor amigo, mas reage ao dano do treinador: quem pergunta é amigo/amigo-actions.js.
    if (actor.flags?.[MODULE_ID]?.amigo?.treinador && fold(item.name) === 'amigo protetor') continue;
    // Entrada do mestre > flag do item > entrada do Toolkit (reacoes-catalogo.js) > texto do poder.
    let entry = named(mine, item);
    if (!entry && flag && typeof flag === 'object') entry = reactionOf({ name: item.name, flag });
    if (!entry) {
      entry = named(builtin, item);
      if (entry) entry = versionedReaction(entry, description(item), REACTION_VERSIONS);
    }
    if (!entry) {
      entry = reactionOf({ name: item.name, execucao: item.system?.ativacao?.execucao, description: description(item) });
      // Uma entrada do Toolkit desligada pelo mestre (ativo: false) não volta pelo texto.
      if (entry && (off.has(entry.id) || named(offNames, item))) entry = null;
    }
    if (entry) out.push({ item, entry });
  }
  return out;
}

/** Personagens da cena com o mesmo poder de grupo (sem `actor`). Só personagens contam, não NPCs (Heróis de Arton p. 92). */
export function groupMates(actor, name, scene = canvas?.scene) {
  const has = a => [...(a?.items ?? [])].some(i => i.type === 'poder' && fold(i.name) === fold(name));
  const out = new Map();
  for (const t of scene?.tokens ?? []) if (t.actor?.type === 'character' && t.actor.uuid !== actor?.uuid && has(t.actor)) out.set(t.actor.uuid, t);
  return [...out.values()];
}

/** Limite da entrada; em Uma Mão Lava a Outra, é o número de personagens com o poder. */
const limitOf = (actor, item, entry) => (entry.limite && entry.reacao.usosDoGrupo ? { ...entry.limite, max: groupMates(actor, item.name).length + 1 } : entry.limite);

/** O poder ainda tem uso (limite do item e limite da entrada)? */
function hasUse(actor, item, entry) {
  const limite = limitOf(actor, item, entry);
  const s = useState(actor, item);
  if (s && s.left <= 0) return false;
  if (limite && usesUsed(actor, `reg-${entry.id}`, limite.per) >= limite.max) return false;
  return true;
}

/* ---------- perguntar (mestre ativo) ---------- */

const recent = new Map();   // chave da pergunta → quando
const REPEAT_MS = 2000;

function fresh(key) {
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > REPEAT_MS * 5) recent.delete(k);
  if (now - (recent.get(key) ?? 0) < REPEAT_MS) return false;
  recent.set(key, now);
  return true;
}

/** Quem responde: o jogador dono conectado (modo "dono"); senão o próprio mestre. */
export function reactionUser(actor) {
  return mode() === 'dono' ? pickRoller(actor) : null;
}

/**
 * Pergunta (mestre ativo) a quem controla `actor` se usa cada reação que vale para o acontecimento `ev`.
 * ev: { trigger, melee, dist, ref, attacker, victim, ally, loss, pv, total }. Devolve as perguntas feitas.
 * Exportada para os testes e para macros (`game.t20Toolkit.poderes.reagir`).
 */
export async function offerReactions(actor, ev = {}, { send = sendToUsers } = {}) {
  if (!actor || mode() === 'off' || !automationOn()) return [];
  const offered = [];
  for (const { item, entry } of actorReactions(actor)) {
    if (!reactionApplies(entry.reacao, { ...ev, emCombate: !!game.combat?.started }) || !hasUse(actor, item, entry)) continue;
    if (entry.reacao.grupo) {
      const mates = groupMates(actor, item.name);
      if (!mates.length || (ev.allyUuid && !mates.some(t => t.actor.uuid === ev.allyUuid))) continue;
    }
    if (!fresh(offerKey({ actor: actor.uuid, entry: entry.id, trigger: ev.trigger, ref: ev.ref ?? '' }))) continue;
    const { what, ask } = promptText(entry, ev);
    const payload = {
      id: foundry.utils.randomID(), actorUuid: actor.uuid, itemId: item.id, trigger: ev.trigger, loss: Number(ev.loss) || 0,
      ref: ev.ref ?? '', allyUuid: ev.allyUuid ?? '', targetUuid: ev.targetUuid ?? '', pericia: ev.pericia ?? '',
      what, ask, title: `${actor.name}: ${item.name}`, seconds: promptSeconds(setting(SETTING_REACTION_TIME, 20))
    };
    const user = reactionUser(actor);
    if (user && user.id !== game.user?.id) send(CLIENT_ACTION, payload, [user.id]);
    else showPrompt(payload);
    offered.push({ ...payload, userId: user?.id ?? game.user?.id ?? '' });
    emit('reactionOffered', { actor, item, entry, trigger: ev.trigger, users: [user?.id ?? game.user?.id], writer: true });
  }
  return offered;
}

const tokenActor = doc => doc?.actor ?? null;
const sceneOf = doc => doc?.parent ?? canvas?.scene ?? null;

/** Distância em metros entre dois tokens (null quando o mapa não deixa medir). */
export function distance(a, b) {
  try {
    const pa = a?.object?.center ?? a?.center, pb = b?.object?.center ?? b?.center;
    if (!pa || !pb || !canvas?.grid?.measurePath) return null;
    return Number(canvas.grid.measurePath([pa, pb]).distance);
  } catch { return null; }
}

/** Tokens do mesmo lado de `doc` na cena (sem ele e sem `except`). */
export function alliesOf(doc, except = null) {
  const scene = sceneOf(doc);
  if (!scene || doc?.disposition === undefined) return [];
  return [...scene.tokens].filter(t => t !== doc && t.id !== except?.id && t.actor && t.disposition === doc.disposition && t.actor !== doc.actor);
}

/** O ataque foi corpo a corpo? (null quando o cartão não diz.) */
function meleeOf(message, attacker) {
  const item = messageItem(attacker, message);
  if (item?.type === 'arma') return isMeleeWeapon(item.system);
  if (item?.type === 'magia') return false;
  return null;
}

/** Cartão de ataque novo (mestre ativo): pergunta aos alvos e aos aliados dos alvos acertados. */
async function onAttackMessage(message) {
  if (!isActiveGM() || mode() === 'off' || !automationOn()) return;
  const { attackResult, attackCardOf } = await import('../ataques/ataques-actions.js');
  if (!attackCardOf(message)) return;
  const rows = attackResult(message) ?? [];
  if (!rows.length) return;
  const attacker = ChatMessage.getSpeakerActor(message.speaker);
  const speakerScene = game.scenes?.get(message.speaker?.scene) ?? canvas?.scene ?? null;
  const attackerDoc = message.speaker?.token ? speakerScene?.tokens?.get?.(message.speaker.token) ?? null : null;
  const melee = meleeOf(message, attacker);
  const total = (message.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20)?.total ?? null;
  for (const row of rows) {
    const doc = globalThis.fromUuidSync?.(row.uuid, { strict: false }) ?? null;
    const victim = tokenActor(doc);
    if (!victim || victim === attacker) continue;
    const hit = row.verdict?.hit ?? null;
    const base = { melee, ref: message.id, attacker: attacker?.name ?? '', victim: victim.name, total, dist: distance(doc, attackerDoc) };
    await offerReactions(victim, { ...base, trigger: 'atacado' });
    if (hit === true) await offerReactions(victim, { ...base, trigger: 'atingido' });
    if (hit === false) await offerReactions(victim, { ...base, trigger: 'errou' });
    if (hit === true) {
      for (const ally of alliesOf(doc, attackerDoc)) {
        if (ally.actor === attacker) continue;
        await offerReactions(ally.actor, { ...base, trigger: 'aliadoAtingido', ally: victim.name, allyUuid: victim.uuid, dist: distance(ally, attackerDoc) });
      }
    }
  }
  const item = messageItem(attacker, message);
  await onOwnAttack(message, rows, { attacker, attackerDoc, melee, weapon: item?.name ?? '', arma: weaponTraits(item) });
}

/** Tokens do lado oposto a `doc` na cena (hostis entre si). */
function enemiesOf(doc) {
  const scene = sceneOf(doc);
  if (!scene || doc?.disposition === undefined) return [];
  return [...scene.tokens].filter(t => t !== doc && t.actor && t.actor !== doc.actor && t.disposition !== doc.disposition
    && t.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL && doc.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL);
}

/** Token do autor de uma mensagem (o do cartão, senão o primeiro da cena). */
function speakerToken(message, actor) {
  const scene = game.scenes?.get(message?.speaker?.scene) ?? canvas?.scene ?? null;
  return (message?.speaker?.token ? scene?.tokens?.get?.(message.speaker.token) : null) ?? actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;
}

/**
 * Ataque do próprio personagem e o que os aliados veem (mestre ativo): acerto do atacante, aliadoAcertou para quem
 * está perto do alvo acertado, aliadoCritico para quem está perto do atacante.
 */
async function onOwnAttack(message, rows, { attacker, attackerDoc, melee, weapon, arma }) {
  if (!attacker) return;
  const info = classifyMessage({ t20: message.flags?.tormenta20 ?? {}, rolls: message.rolls ?? [], itemType: 'item' });
  const critical = !!info?.attack?.critical;
  for (const row of rows) {
    if (row.verdict?.hit !== true) continue;
    const doc = globalThis.fromUuidSync?.(row.uuid, { strict: false }) ?? null;
    const victim = tokenActor(doc);
    if (!victim || victim === attacker) continue;
    const base = { melee, arma, weapon, ref: message.id, attacker: attacker.name, victim: victim.name, targetUuid: doc.uuid };
    await offerReactions(attacker, { ...base, trigger: 'acerto' });
    if (!attackerDoc) continue;
    for (const ally of alliesOf(attackerDoc, doc)) {
      if (ally.actor === victim) continue;
      await offerReactions(ally.actor, { ...base, trigger: 'aliadoAcertou', ally: attacker.name, allyUuid: attacker.uuid, dist: distance(ally, doc) });
      if (critical) await offerReactions(ally.actor, { ...base, trigger: 'aliadoCritico', ally: attacker.name, allyUuid: attacker.uuid, dist: distance(ally, attackerDoc) });
    }
  }
}

const SKILL_NAME = key => { try { return CONFIG.T20?.pericias?.[key]?.label ? game.i18n.localize(CONFIG.T20.pericias[key].label) : key; } catch { return key; } };

/**
 * Rolagens do próprio personagem (mestre ativo; t20Toolkit.roll): ataque, magia (e magia inimiga para os outros
 * lados), poder usado e teste de perícia.
 */
async function onRoll(info) {
  if (!info?.message || !isActiveGM() || mode() === 'off' || !automationOn()) return;
  const { actor, item, message } = info;
  if (!actor || message.flags?.[MODULE_ID]?.reacao) return;
  const ref = message.id;
  const kinds = info.kinds ?? [];
  if (kinds.includes('ataque') && item?.type === 'arma') {
    const ev = { trigger: 'ataque', melee: meleeOf(message, actor), arma: weaponTraits(item), weapon: item.name, attacker: actor.name, ref, total: info.attack?.total ?? null };
    await offerReactions(actor, ev);
  }
  if (item?.type === 'magia') {
    await offerReactions(actor, { trigger: 'magia', spell: item.name, attacker: actor.name, ref });
    const doc = speakerToken(message, actor);
    for (const enemy of enemiesOf(doc)) {
      await offerReactions(enemy.actor, { trigger: 'magiaInimiga', spell: item.name, attacker: actor.name, ref, dist: distance(enemy, doc) });
    }
  }
  if (item?.type === 'poder') await offerReactions(actor, { trigger: 'usouPoder', poder: item.name, attacker: actor.name, ref });
  if (info.kind === 'pericia' && info.key) {
    await offerReactions(actor, { trigger: 'pericia', pericia: info.key, periciaNome: SKILL_NAME(info.key), total: info.total, attacker: actor.name, ref });
  }
}

const SAVE_NAMES = { fort: 'Fortitude', refl: 'Reflexos', vont: 'Vontade' };

/** Resultado de um teste de resistência pedido pelo Toolkit (mestre ativo; t20Toolkit.saveResult). */
async function onSaveResult(p) {
  if (!p?.writer || !isActiveGM() || mode() === 'off' || !automationOn()) return;
  const actor = p.actor?.documentName === 'Token' ? p.actor.actor : p.actor;
  if (!actor) return;
  const teste = p.request?.key ?? null;
  await offerReactions(actor, {
    trigger: 'resistencia', teste, testeNome: SAVE_NAMES[teste] ?? p.request?.label ?? teste, passed: !!p.passed, total: p.total,
    victim: actor.name, ref: `${p.message?.id ?? ''}:${p.target?.id ?? actor.id}`
  });
}

/** PV mudaram (mestre ativo, pelo Painel do Mestre): dano sofrido, dano num aliado, queda. */
async function onPoolChanged(p) {
  if (!p?.writer || p.undo || p.reaction || !isActiveGM() || mode() === 'off' || !automationOn()) return;
  const actor = p.actor;
  const loss = -((Number(p.diff?.pv?.value) || 0) + (Number(p.diff?.pv?.temp) || 0));
  if (!actor || !(loss > 0)) return;
  const pvAfter = Number(p.after?.pv?.value);
  const ref = `pv:${Math.floor(Date.now() / 1000)}`;
  await offerReactions(actor, { trigger: 'danoSofrido', loss, victim: actor.name, ref });
  if (Number(p.before?.pv?.value) > 0 && pvAfter <= 0) await offerReactions(actor, { trigger: 'queda', pv: pvAfter, victim: actor.name, ref });
  const doc = actor.token ?? actor.getActiveTokens?.()[0]?.document ?? null;
  for (const ally of alliesOf(doc)) await offerReactions(ally.actor, { trigger: 'aliadoDano', loss, ally: actor.name, allyUuid: actor.uuid, ref, dist: distance(ally, doc) });
}

/* ---------- responder (quem foi perguntado) ---------- */

const prompts = new Map();   // id → { dialog, payload, timer, done }

/** Perguntas abertas neste cliente (para testes e macros). */
export const openPrompts = () => [...prompts.values()].filter(p => !p.done).map(p => ({ ...p.payload }));

function closePrompt(id) {
  const p = prompts.get(id);
  if (!p) return;
  p.done = true;
  clearInterval(p.timer);
  prompts.delete(id);
  try { if (p.dialog?.rendered) p.dialog.close(); } catch { /* já fechou */ }
}

/** Janela pequena, não modal, que fecha sozinha. */
export function showPrompt(payload) {
  const DialogV2 = toolkitDialog();
  const entry = { payload, done: false, timer: null, dialog: null };
  prompts.set(payload.id, entry);
  const dialog = new DialogV2({
    window: { title: payload.title || 'Reação', icon: 'fa-solid fa-shield-halved' },
    classes: ['t20tk-reacao'],
    content: `<p>${escapeHtml(payload.what)}</p><p><b>${escapeHtml(payload.ask)}</b></p><p class="hint">Fecha em <span data-t20tk-count>${payload.seconds}</span> s.</p>`,
    buttons: [
      { action: 'usar', label: 'Usar', icon: 'fa-solid fa-check', default: true },
      { action: 'nao', label: 'Agora não', icon: 'fa-solid fa-xmark' }
    ],
    submit: result => { if (result === 'usar') answerPrompt(payload.id, 'usar').catch(log); else closePrompt(payload.id); },
    position: { width: 380 }
  });
  entry.dialog = dialog;
  dialog.addEventListener?.('close', () => { const p = prompts.get(payload.id); if (p && !p.using) closePrompt(payload.id); });
  dialog.render({ force: true }).catch(log);
  let left = Number(payload.seconds) || 20;
  entry.timer = setInterval(() => {
    left -= 1;
    const span = dialog.element?.querySelector?.('[data-t20tk-count]');
    if (span) span.textContent = String(Math.max(0, left));
    if (left <= 0) closePrompt(payload.id);
  }, 1000);
  return payload.id;
}

/**
 * Responde uma pergunta aberta neste cliente: 'usar' rola o poder e reduz o dano; outra coisa fecha.
 * `dialog: false` rola sem a janela de aprimoramentos (testes).
 */
export async function answerPrompt(id, choice = 'usar', { dialog = true } = {}) {
  const p = prompts.get(id);
  if (!p || p.done) return null;
  if (choice !== 'usar') { closePrompt(id); return { used: false }; }
  p.using = true;
  closePrompt(id);
  return useReaction(p.payload, { dialog });
}

/** Usa a reação: rola o poder pelo sistema; se o poder reduz o dano, devolve os PV. */
export async function useReaction({ actorUuid, itemId, trigger, loss = 0, ref = '', allyUuid = '', targetUuid = '', pericia = '' }, { dialog = true } = {}) {
  const actor = await fromUuid(actorUuid);
  const doc = actor?.documentName === 'Actor' ? actor : actor?.actor;
  const item = doc?.items?.get(itemId);
  if (!doc || !item) throw new Error('Reação: o poder não está mais na ficha.');
  if (!doc.isOwner) throw new Error(`Reação: você não controla ${doc.name}.`);
  const entry = actorReactions(doc).find(r => r.item.id === item.id)?.entry;
  if (!entry) throw new Error(`Reação: ${item.name} não reage a isso.`);
  if (entry.limite) {
    // Só confere aqui; o uso conta depois da rolagem, para não perdê-lo ao fechar a janela.
    const limite = limitOf(doc, item, entry);
    if (usesUsed(doc, `reg-${entry.id}`, limite.per) >= limite.max) { ui.notifications?.warn?.(`${item.name}: sem usos.`); return { used: false }; }
  }
  const hasOptions = !!item.validOnUseEffects?.length || !!item.system?.rolls?.length;
  const message = await item.roll({ configureDialog: dialog && hasOptions });
  if (!message) return { used: false };
  if (entry.limite) await spendActorUse(doc, `reg-${entry.id}`, limitOf(doc, item, entry));
  let reduced = 0;
  // Manobras Defensivas, Intimidar a Morte: o dano cai no resultado do teste, rolado agora com o cartão do sistema.
  const skill = reductionSkill(entry.reacao.reduzir);
  const test = skill ? await doc.rollPericia(skill, { event: { shiftKey: false } }) : null;
  const back = reductionAmount(skill ? Number(test?.total) || 0 : entry.reacao.reduzir, loss);
  if (back > 0) {
    const pv = doc.system?.attributes?.pv ?? {};
    const now = Number(pv.value) || 0;
    const next = Math.min(Number(pv.max) || now + back, now + back);
    reduced = Math.max(0, next - now);
    if (reduced) await doc.update({ 'system.attributes.pv.value': next }, { t20tkReaction: true });
  }
  if (reduced) {
    const [k, v] = usedLine(entry, { reduced });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: doc }),
      content: chatCard({ tool: 'poderes', title: 'Poderes', html: `<dl class="t20tk-chat-rows"><div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div></dl>` }),
      flags: { [MODULE_ID]: { reacao: { entry: entry.id, reduced } } }
    }).catch(log);
  }
  emit('reactionUsed', { actor: doc, item, entry, trigger, reduced, loss, ref, allyUuid, targetUuid, pericia, writer: true });
  return { used: true, reduced };
}

/* ---------- instalar ---------- */

let installed = false;
export function installReacoes() {
  if (installed) return;
  installed = true;
  registerClientAction(CLIENT_ACTION, payload => { showPrompt(payload); });
  Hooks.on('createChatMessage', message => { onAttackMessage(message).catch(log); });
  Hooks.on(hookName('poolChanged'), p => { onPoolChanged(p).catch(log); });
  Hooks.on(hookName('roll'), info => { onRoll(info).catch(log); });
  Hooks.on(hookName('saveResult'), p => { onSaveResult(p).catch(log); });
}
