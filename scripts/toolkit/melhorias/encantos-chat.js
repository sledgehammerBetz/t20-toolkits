/**
 * Encantos com ação no chat: Flamejante, Elétrica, Drenante e Sanguinária (fase c); Dançarina e Conjuradora (fase d).
 * Arma de matéria vermelha: botão "Perder 1 PV" para quem acertou (JdA p. 167).
 * Dançarina vira um efeito sustentado no personagem: no início de cada turno dele, um cartão pede 1 PM para manter
 * (JdA p. 227); sem pagar até o turno seguinte, a arma cai. Conjuradora: a magia guardada (flag do item, aba de
 * melhorias) sai sem custo ao acertar.
 * Quando o ataque de uma arma com esses encantos sai no chat, o Toolkit posta um cartão com um botão por encanto.
 * Quem atacou paga os PM e rola; quem controla os alvos (o mestre, em geral) aplica o dano ou a condição.
 * Só com a automação de melhorias do item ligada. Regras em melhorias-rules.js (CHAT_ENCHANTS).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, isToolkitMessage, fold } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { forgeCategory, currentUpgrades, MATERIALS } from '../fabricacao/forja-rules.js';
import { enchantLabel } from '../fabricacao/forja-actions.js';
import { isCriticalRoll } from '../poderes/poderes-rules.js';
import { isActiveGM } from '../core/socket.js';
import { grantTemp } from '../core/temporarios.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { spendActorUse, usesLeft } from '../core/events.js';
import { krakenDice } from './ativacoes-rules.js';
import { dosesOf, takeDose } from './injecao.js';
import { isAberrant } from '../combate/dano-actions.js';
import { chatEnchantActions, chatActionDef, forDesCD, danceUpkeep } from './melhorias-rules.js';

const FLAG = 'encantoAcoes';
const CHAT_MATERIAL_KEYS = new Set(['red-matter', 'kraken-feather']);
const usedText = message => (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description)).join('|');
/** Ações novas do cartão moram em ativacoes.js, que importa este arquivo: carregadas só na hora. */
const extras = () => import('./ativacoes.js');
export const STORED = 'conjuradora';
export const DANCE = 'danca';
const DANCE_CARD = 'dancaManter';
/** Magia guardada na arma Conjuradora: { uuid, name, img, pm } ou null. */
export const storedSpell = item => item?.flags?.[MODULE_ID]?.[STORED] ?? null;
const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;
const actorOf = uuid => { const d = uuid ? fromUuidSync(uuid) : null; return d?.actor ?? d ?? null; };
const targetsNow = () => [...(game.user?.targets ?? [])].map(t => ({ uuid: t.document?.uuid ?? t.actor?.uuid ?? '', name: t.name }));

/** Dados do cartão para um ataque (null se a arma não tem encanto com ação). */
export function encantoData(actor, item, message, targets = targetsNow()) {
  if (!item || item.type !== 'arma' || !forgeCategory(item) || !item.system?.enableAutoUpgrades) return null;
  const roll = attackRoll(message);
  if (!roll) return null;
  const crit = isCriticalRoll(roll);
  const stored = storedSpell(item);
  const st = currentUpgrades(item);
  const dose = dosesOf(item)[0] ?? null, improv = item.flags?.[MODULE_ID]?.improviso?.melhoria;
  const keys = [...st.enchants, ...(dose && [...st.upgrades, improv].includes('injection') ? ['injection'] : [])];
  // Lefou e lefeu não perdem PV com a matéria vermelha (JdA p. 167).
  const actions = chatEnchantActions(keys, { crit, stored: !!stored, dose: !!dose, material: st.material, usados: usedText(message) }).filter(a => a.action !== 'perderpv' || !isAberrant(actor));
  if (!actions.length) return null;
  const s = actor.system ?? {};
  const cd = forDesCD({ cd: s.attributes?.cd, forca: s.atributos?.for?.value, des: s.atributos?.des?.value });
  return {
    actorUuid: actor.uuid, itemUuid: item.uuid, itemName: item.name, messageId: message.id ?? '', crit, cd, attack: roll.total, targets,
    actions: actions.map(a => ({ key: a.key, action: a.action, label: (CHAT_MATERIAL_KEYS.has(a.key) ? MATERIALS[a.key]?.label ?? a.key : a.key === 'injection' ? `Injeção alquímica: ${dose.name}` : enchantLabel('arma', a.key)) + (a.action === 'soltar' ? `: ${stored.name}` : ''), state: 'open', total: null, targets: [] }))
  };
}

export async function postEncantoCard(actor, data) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'fabricacao', title: 'Encantos', subtitle: `${data.itemName}${data.crit ? ' · acerto crítico' : ''}`, html: '<div class="t20tk-encantos"></div>', note: 'Use só o que valer neste ataque (JdA p. 167 e 335–337).' }),
    flags: { [MODULE_ID]: { [FLAG]: data } }
  });
}

const update = (message, data) => message.setFlag(MODULE_ID, FLAG, data);
const withAction = (data, action, patch) => ({ ...data, actions: data.actions.map(a => (a.action === action ? { ...a, ...patch } : a)) });

/** Gasta os PM de quem atacou (os temporários primeiro, pelo sistema). false se não tem. */
export async function spendPM(actor, pm) {
  if (!pm) return true;
  const p = actor.system?.attributes?.pm ?? {};
  const cur = (Number(p.value) || 0) + (Number(p.temp) || 0);
  if (cur < pm) { ui.notifications.warn(`${actor.name}: PM insuficientes (${cur} de ${pm}).`); return false; }
  await actor.spendMana(pm, 0, false);
  return true;
}

/** Quem atacou paga e rola (Flamejante, Elétrica, Drenante). */
export async function rollEncanto(message, action) {
  const data = message.getFlag(MODULE_ID, FLAG);
  const a = data?.actions?.find(x => x.action === action);
  const actor = actorOf(data?.actorUuid);
  if (!a || a.state !== 'open' || !actor) return null;
  if (!actor.isOwner) { ui.notifications.warn('Só quem atacou usa o encanto.'); return null; }
  const def = chatActionDef(a.key);
  let targets = data.targets;
  if (action === 'raio') {
    targets = targetsNow().filter(t => !data.targets.some(x => x.uuid === t.uuid));
    if (!targets.length) { ui.notifications.info('Elétrica: marque (tecla T) a outra criatura que o raio atinge e clique de novo.'); return null; }
    targets = targets.slice(0, 1);
  }
  if (action === 'soltar') {
    const item = fromUuidSync(data.itemUuid);
    if (!await dischargeSpell(actor, item)) return null;
    await update(message, withAction(data, action, { state: 'done' }));
    return { ...a, state: 'done' };
  }
  if (action === 'perderpv') {
    await loseHP(actor, def.loss);
    await update(message, withAction(data, action, { state: 'done' }));
    return { ...a, state: 'done' };
  }
  if (action === 'injetar') {
    const dose = await takeDose(fromUuidSync(data.itemUuid));
    if (!dose) { ui.notifications.info(`${a.label}: a arma está sem doses.`); return null; }
    const roll = await new Roll(dose.formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Injeção alquímica: ${dose.name}` });
    const next = withAction(data, action, { state: 'rolled', total: roll.total, tipo: dose.tipo, status: dose.status, contra: dose.contra });
    await update(message, next);
    return next.actions.find(x => x.action === action);
  }
  const useId = `encanto-${a.key}`;
  if (def.rodada && !usesLeft(actor, useId, { per: 'rodada' })) { ui.notifications.warn(`${a.label}: já usado nesta rodada.`); return null; }
  if (def.resiste || def.proprio || def.cura || def.kraken) {
    if (!await selfAction(actor, fromUuidSync(data.itemUuid), data, a, def)) return null;
    await update(message, withAction(data, action, { state: 'done' }));
    return { ...a, state: 'done' };
  }
  if (!await spendPM(actor, def.pm)) return null;
  if (def.rodada) await spendActorUse(actor, useId, { per: 'rodada' });
  if (action === 'piedosa') {
    const item = fromUuidSync(data.itemUuid);
    if (item) {
      await item.setFlag(MODULE_ID, 'piedosaOff', !item.flags?.[MODULE_ID]?.piedosaOff);
      await (await import('./melhorias-actions.js')).syncEnchantEffects(item);
    }
    await update(message, withAction(data, action, { state: 'done' }));
    return { ...a, state: 'done' };
  }
  if (action === 'dancar') {
    await startDance(actor, fromUuidSync(data.itemUuid) ?? { id: '', name: data.itemName, uuid: data.itemUuid });
    await update(message, withAction(data, action, { state: 'done' }));
    return { ...a, state: 'done' };
  }
  let total = null;
  if (def.formula) {
    const roll = await new Roll(def.formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${a.label}${def.pm ? ` (${def.pm} PM)` : ''}` });
    total = roll.total;
  }
  if (action === 'drenar') {
    await grantTemp(actor, { id: 'encanto-drenante', nome: a.label || 'Drenante', pv: total, expira: 'cena' });
  }
  const next = withAction(data, action, { state: action === 'drenar' && !targets.length ? 'done' : 'rolled', total, targets });
  await update(message, next);
  return next.actions.find(x => x.action === action);
}

/** Ações que valem para quem atacou, ou que pedem resistência ao alvo. false se não deu para usar. */
async function selfAction(actor, item, data, a, def) {
  if (def.proprio) {
    await applyTimedEffect(actor, { name: def.proprio.nome, img: item?.img ?? 'icons/svg/aura.svg', origin: data.itemUuid, changes: def.proprio.changes.map(([key, value, mode]) => ({ key, value, mode, priority: 0 })) }, def.proprio.dura);
    return true;
  }
  const X = await extras();
  if (def.resiste) {
    const tokens = data.targets.map(t => fromUuidSync(t.uuid)).filter(t => t?.actor && !(def.resiste.marca === 'trovejante' && X.thunderProof(t.actor)));
    const m = await X.requestCondition({ actor, item, title: `${a.label} (${data.itemName})`, key: def.resiste.key, cd: data.cd, status: def.resiste.status, dura: def.resiste.dura, tokens, marca: def.resiste.marca, text: def.note });
    return !!m;
  }
  const rolls = (game.messages.get(data.messageId)?.rolls ?? []).filter(r => r?.options?.type === 'damage');
  const terms = rolls.flatMap(r => r.terms ?? []);
  if (def.cura) {
    const total = terms.filter(t => t.faces === 6 && t.options?.flavor === def.cura).reduce((n, t) => n + (Number(t.total) || 0), 0);
    if (!total) { ui.notifications.info(`${a.label}: a rolagem não tem o dano do encanto.`); return false; }
    await X.heal(actor, total);
    ui.notifications.info(`${actor.name} recuperou ${total} PV.`);
    return true;
  }
  // Pena de kraken: rola os dados dois passos acima e aplica só o que passar dos dados que já saíram.
  const old = terms.find(t => t.faces);
  const base = item?.system?.rolls?.find(r => r.type === 'dano')?.parts?.[0]?.[0] ?? '';
  const formula = old ? krakenDice(String(base), Number(old.number) || 0, CONFIG.T20.passosDano) : '';
  if (!formula) { ui.notifications.info(`${a.label}: não achei o passo de dano acima.`); return false; }
  const roll = await new Roll(formula).evaluate(), more = Math.max(0, roll.total - old.total);
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Pena de kraken: ${roll.total} no lugar de ${old.total} (+${more})` });
  if (more) for (const t of data.targets) await X.damageToken(t.uuid, more, old.options?.flavor || 'dano');
  return true;
}

/** Perda de vida (não é dano: sem RD), dos PV temporários primeiro, como o sistema faz. */
export async function loseHP(actor, n = 1) {
  const pv = actor.system?.attributes?.pv ?? {};
  const temp = Number(pv.temp) || 0;
  const fromTemp = Math.min(temp, n);
  return actor.update({ 'system.attributes.pv.temp': temp - fromTemp, 'system.attributes.pv.value': (Number(pv.value) || 0) - (n - fromTemp) });
}

/* ---------- Conjuradora ---------- */

/** Guarda uma magia da ficha na arma, pagando o custo agora (aprimoramentos não entram). */
export async function storeSpell(item, spell, { pay = true } = {}) {
  const actor = item?.actor;
  if (!actor?.isOwner || spell?.type !== 'magia') return null;
  if (storedSpell(item)) { ui.notifications.info(`${item.name} já guarda ${storedSpell(item).name}: solte ou tire antes.`); return null; }
  const { spellPM } = await import('../fabricacao/fabricacao-rules.js');
  const pm = spellPM(spell.system);
  if (pay && !await spendPM(actor, pm)) return null;
  const stored = { uuid: spell.uuid, name: spell.name, img: spell.img, pm };
  await item.setFlag(MODULE_ID, STORED, stored);
  return stored;
}
export const clearStored = item => item.unsetFlag(MODULE_ID, STORED);

/** Solta a magia guardada: usa a magia pelo sistema e devolve os PM que ele cobrar. */
export async function dischargeSpell(actor, item) {
  const st = storedSpell(item);
  const spell = st ? await fromUuid(st.uuid) : null;
  if (!spell) { ui.notifications.warn('Conjuradora: não achei a magia guardada.'); if (st) await clearStored(item); return false; }
  const pmOf = () => ({ value: Number(actor.system?.attributes?.pm?.value) || 0, temp: Number(actor.system?.attributes?.pm?.temp) || 0 });
  const before = pmOf();
  const count = game.messages.size;
  await spell.roll();
  if (game.messages.size <= count) return false; // fechou a janela de uso sem lançar
  const after = pmOf();
  if (after.value < before.value || after.temp < before.temp) await actor.update({ 'system.attributes.pm.value': before.value, 'system.attributes.pm.temp': before.temp }, { t20tkTemp: true });
  await clearStored(item);
  return true;
}

/* ---------- Dançarina (sustentada) ---------- */

const danceEffects = actor => actor?.effects?.filter(e => e.flags?.[MODULE_ID]?.[DANCE]) ?? [];

/** Efeito sustentado de um encanto (asas do Alado): pede os PM no início de cada turno, como a Dançarina. */
export async function startSustained(actor, item, { titulo, pm = 1, changes = [], description = '' }) {
  if (danceEffects(actor).some(e => e.flags[MODULE_ID][DANCE].itemId === item.id)) return null;
  const [fx] = await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `${titulo}: ${item.name}`, img: item.img ?? 'icons/svg/wing.svg', origin: item.uuid, changes, disabled: false, description,
    flags: { [MODULE_ID]: { [DANCE]: { itemId: item.id, prompt: null, paid: null, titulo, pm } } }
  }]);
  return fx;
}

async function startDance(actor, item) {
  if (danceEffects(actor).some(e => e.flags[MODULE_ID][DANCE].itemId === item.id)) return null;
  const [fx] = await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Arma dançarina: ${item.name}`, img: item.img ?? 'icons/svg/sword.svg', origin: item.uuid, changes: [], disabled: false,
    description: 'A arma flutua e ataca sozinha (Dançarina, JdA p. 335). Sustentada: 1 PM no início de cada turno.',
    flags: { [MODULE_ID]: { [DANCE]: { itemId: item.id, prompt: null, paid: null } } }
  }]);
  return fx;
}

/** Início do turno: pede o PM de cada arma dançando; quem não pagou o último pedido perde o efeito. */
export async function danceTurn(actor, key) {
  const out = [];
  for (const fx of danceEffects(actor)) {
    const st = fx.flags[MODULE_ID][DANCE];
    const step = danceUpkeep(st, key);
    if (step === 'skip') continue;
    const title = st.titulo ?? 'Arma dançarina', of = fx.name.replace(/^[^:]+: /, '');
    if (step === 'drop') {
      await fx.delete();
      out.push({ dropped: fx.name });
      await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'fabricacao', title, subtitle: of, note: st.titulo ? 'Sem o PM do turno, o efeito acabou.' : 'Sem o PM do turno, a arma caiu no chão.' }) });
      continue;
    }
    await fx.update({ [`flags.${MODULE_ID}.${DANCE}.prompt`]: key });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: chatCard({ tool: 'fabricacao', title, subtitle: of, html: '<div class="t20tk-danca"></div>', note: 'Duração sustentada: 1 PM no início do turno (JdA p. 227).' }),
      flags: { [MODULE_ID]: { [DANCE_CARD]: { actorUuid: actor.uuid, effectId: fx.id, key, state: 'open' } } }
    });
    out.push({ asked: fx.name });
  }
  return out;
}

/** Botões do cartão de manutenção: 'manter' (1 PM) ou 'parar'. */
export async function danceAnswer(message, answer) {
  const d = message.getFlag(MODULE_ID, DANCE_CARD);
  const actor = actorOf(d?.actorUuid);
  const fx = actor?.effects?.get(d?.effectId);
  if (!d || d.state !== 'open' || !actor?.isOwner) return false;
  if (!fx) { await message.setFlag(MODULE_ID, DANCE_CARD, { ...d, state: 'parou' }); return false; }
  if (answer === 'manter') {
    if (!await spendPM(actor, 1)) return false;
    await fx.update({ [`flags.${MODULE_ID}.${DANCE}.paid`]: d.key });
  } else await fx.delete();
  await message.setFlag(MODULE_ID, DANCE_CARD, { ...d, state: answer === 'manter' ? 'manteve' : 'parou' });
  return true;
}

/** Aplica no alvo: dano (inteiro ou metade) ou condição. Precisa controlar o alvo. */
export async function applyEncanto(message, action, { half = false } = {}) {
  const data = message.getFlag(MODULE_ID, FLAG);
  const a = data?.actions?.find(x => x.action === action);
  if (!a || a.state === 'done') return [];
  const def = chatActionDef(a.key);
  const list = a.targets?.length ? a.targets : data.targets;
  const actors = list.map(t => actorOf(t.uuid));
  if (!actors.length) { ui.notifications.info(`${a.label}: o ataque não tinha alvo marcado.`); return []; }
  if (actors.some(x => x && !x.isOwner)) { ui.notifications.warn(`${a.label}: só quem controla o alvo (o mestre) aplica.`); return []; }
  const done = [];
  for (const [i, target] of actors.entries()) {
    if (!target) continue;
    if (a.contra?.length && !a.contra.includes(target.system?.detalhes?.tipo)) { ui.notifications.info(`${list[i].name}: ${a.label} é inofensiva contra essa criatura.`); continue; }
    if ((def.formula || a.tipo) && def.action !== 'drenar') {
      const type = a.tipo || (def.formula.match(/\[(\w+)\]/)?.[1] ?? 'dano');
      const n = half ? Math.floor((Number(a.total) || 0) / 2) : Number(a.total) || 0;
      const roll = await new Roll(`${n}[${type}]`).evaluate();
      await target.applyDamageV2(roll, 1, 'dano');
      done.push({ name: list[i].name, damage: n });
    }
    const status = a.status || def.status;
    if (status) {
      const id = def.pior && target.statuses?.has?.(status) ? def.pior : status;
      const r = await applyCondition(target, id, { duracao: def.dura ?? null, origem: data.actorUuid });
      if (r?.applied) done.push({ name: list[i].name, status: id });
      else if (r?.immune) ui.notifications.info(`${list[i].name} é imune (${id}).`);
    }
    if (def.veneno) { const { applyPoison } = await import('../poderes/veneno.js'); await applyPoison(target, def.veneno, true); done.push({ name: list[i].name, status: 'envenenado' }); }
    if (def.atraso) { await (await extras()).delayDamage(target, { formula: def.atraso, nome: a.label, origem: data.itemUuid }); done.push({ name: list[i].name, status: 'atraso' }); }
    if (def.marca) { await applyTimedEffect(target, { name: def.marca.nome, img: 'icons/svg/skull.svg', origin: data.itemUuid }, def.marca.dura); done.push({ name: list[i].name, status: def.marca.nome }); }
  }
  await update(message, withAction(data, action, { state: 'done', half }));
  return done;
}

function bodyHtml(message, data) {
  const actor = actorOf(data.actorUuid);
  const mine = !!actor?.isOwner;
  const who = data.targets.length ? data.targets.map(t => escapeHtml(t.name)).join(', ') : '<em>sem alvo</em>';
  const rows = data.actions.map(a => {
    const def = chatActionDef(a.key);
    const name = `<b>${escapeHtml(a.label)}</b>${def.pm ? ` <small>${def.pm} PM</small>` : ''}`;
    let ctrl = '';
    if (a.state === 'done') ctrl = `<span class="t20tk-chat-note">${a.total !== null && def.action !== 'drenar' ? `${a.half ? Math.floor(a.total / 2) : a.total} aplicado` : 'aplicado'}</span>`;
    else if (a.state === 'open' && (def.formula || def.pm || def.self)) ctrl = mine ? `<button type="button" data-t20tk-enc-roll="${a.action}">${escapeHtml(def.label)}</button>` : '';
    else if (a.state === 'open' || a.state === 'rolled') {
      const total = a.total !== null ? `<b>${a.total}</b>${def.action === 'drenar' ? ' PV temporários' : ''} ` : '';
      const half = def.save ? ` <button type="button" data-t20tk-enc-apply="${a.action}" data-half="1">Metade (passou, CD ${data.cd})</button>` : '';
      ctrl = `${total}<button type="button" data-t20tk-enc-apply="${a.action}">${def.aplicar ?? (def.status ? `Aplicar ${escapeHtml(def.status)}` : 'Aplicar o dano')}</button>${half}`;
    }
    const to = a.targets?.length && a.action === 'raio' ? ` → ${a.targets.map(t => escapeHtml(t.name)).join(', ')}` : '';
    return `<li>${name}${to}<br><small>${escapeHtml(def.note)}</small><div>${ctrl}</div></li>`;
  }).join('');
  return `<p class="t20tk-chat-note">Ataque ${data.attack} contra ${who}.</p><ol class="t20tk-seta-list">${rows}</ol>`;
}

let installed = false;
export function installEncantosChat() {
  if (installed) return;
  installed = true;
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id || isToolkitMessage(message)) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const item = actor && messageItem(actor, message);
    // Tumular: quem usa a opção de 2 PM perde 1d8 PV (perda de vida, sem RD: JdA p. 336).
    if (item?.type === 'arma' && usedText(message).includes('tumular: +1d8')) {
      const roll = await new Roll('1d8').evaluate();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: 'Tumular: você perde PV' });
      await loseHP(actor, roll.total);
    }
    const data = item ? encantoData(actor, item, message) : null;
    if (data) await postEncantoCard(actor, data).catch(error => console.error('[T20 Toolkit] Encantos:', error));
  });
  Hooks.on('updateCombat', async (combat, change) => {
    if (!isActiveGM() || !('turn' in change || 'round' in change)) return;
    const actor = combat.combatant?.actor;
    if (!danceEffects(actor).length) return;
    try { await danceTurn(actor, `${combat.id}:${combat.round}:${combat.turn}`); }
    catch (error) { console.error('[T20 Toolkit] Arma dançarina:', error); }
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const dbox = html?.querySelector?.('.t20tk-danca');
    const dd = message.getFlag?.(MODULE_ID, DANCE_CARD);
    if (dbox && dd) {
      const mine = !!actorOf(dd.actorUuid)?.isOwner;
      dbox.innerHTML = dd.state !== 'open' ? `<p class="t20tk-chat-note">${dd.state === 'manteve' ? 'Mantido (1 PM).' : 'O efeito acabou.'}</p>`
        : mine ? '<button type="button" data-t20tk-danca="manter">Manter (1 PM)</button> <button type="button" data-t20tk-danca="parar">Parar</button>' : '<p class="t20tk-chat-note">Esperando quem controla a ficha.</p>';
      for (const b of dbox.querySelectorAll('[data-t20tk-danca]')) b.addEventListener('click', async ev => {
        ev.currentTarget.disabled = true;
        try { await danceAnswer(message, b.dataset.t20tkDanca); } catch (error) { console.error('[T20 Toolkit] Arma dançarina:', error); }
      });
    }
    const box = html?.querySelector?.('.t20tk-encantos');
    const data = message.getFlag?.(MODULE_ID, FLAG);
    if (!box || !data) return;
    box.innerHTML = bodyHtml(message, data);
    const run = (btn, fn) => btn.addEventListener('click', async ev => {
      ev.currentTarget.disabled = true;
      try { await fn(); } catch (error) { console.error('[T20 Toolkit] Encantos:', error); ev.currentTarget.disabled = false; }
    });
    for (const b of box.querySelectorAll('[data-t20tk-enc-roll]')) run(b, () => rollEncanto(message, b.dataset.t20tkEncRoll));
    for (const b of box.querySelectorAll('[data-t20tk-enc-apply]')) run(b, () => applyEncanto(message, b.dataset.t20tkEncApply, { half: b.dataset.half === '1' }));
  });
}
