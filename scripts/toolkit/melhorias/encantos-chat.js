/**
 * Encantos com ação no chat (fase c): Flamejante, Elétrica, Drenante e Sanguinária.
 * Quando o ataque de uma arma com esses encantos sai no chat, o Toolkit posta um cartão com um botão por encanto.
 * Quem atacou paga os PM e rola; quem controla os alvos (o mestre, em geral) aplica o dano ou a condição.
 * Só com a automação de melhorias do item ligada. Regras em melhorias-rules.js (CHAT_ENCHANTS).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { forgeCategory, currentUpgrades } from '../fabricacao/forja-rules.js';
import { enchantLabel } from '../fabricacao/forja-actions.js';
import { isCriticalRoll } from '../poderes/poderes-rules.js';
import { chatEnchantActions, CHAT_ENCHANTS, forDesCD } from './melhorias-rules.js';

const FLAG = 'encantoAcoes';
const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;
const actorOf = uuid => { const d = uuid ? fromUuidSync(uuid) : null; return d?.actor ?? d ?? null; };
const targetsNow = () => [...(game.user?.targets ?? [])].map(t => ({ uuid: t.document?.uuid ?? t.actor?.uuid ?? '', name: t.name }));

/** Dados do cartão para um ataque (null se a arma não tem encanto com ação). */
export function encantoData(actor, item, message, targets = targetsNow()) {
  if (!item || item.type !== 'arma' || !forgeCategory(item) || !item.system?.enableAutoUpgrades) return null;
  const roll = attackRoll(message);
  if (!roll) return null;
  const crit = isCriticalRoll(roll);
  const actions = chatEnchantActions(currentUpgrades(item).enchants, { crit });
  if (!actions.length) return null;
  const s = actor.system ?? {};
  const cd = forDesCD({ cd: s.attributes?.cd, forca: s.atributos?.for?.value, des: s.atributos?.des?.value });
  return {
    actorUuid: actor.uuid, itemName: item.name, crit, cd, attack: roll.total, targets,
    actions: actions.map(a => ({ key: a.key, action: a.action, label: enchantLabel('arma', a.key), state: 'open', total: null, targets: [] }))
  };
}

export async function postEncantoCard(actor, data) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'fabricacao', title: 'Encantos', subtitle: `${data.itemName}${data.crit ? ' · acerto crítico' : ''}`, html: '<div class="t20tk-encantos"></div>', note: 'Use só o que valer neste ataque (JdA p. 335–337).' }),
    flags: { [MODULE_ID]: { [FLAG]: data } }
  });
}

const update = (message, data) => message.setFlag(MODULE_ID, FLAG, data);
const withAction = (data, action, patch) => ({ ...data, actions: data.actions.map(a => (a.action === action ? { ...a, ...patch } : a)) });

/** Gasta os PM de quem atacou. false se não tem. */
async function spendPM(actor, pm) {
  if (!pm) return true;
  const cur = Number(actor.system?.attributes?.pm?.value) || 0;
  if (cur < pm) { ui.notifications.warn(`${actor.name}: PM insuficientes (${cur} de ${pm}).`); return false; }
  await actor.update({ 'system.attributes.pm.value': cur - pm });
  return true;
}

/** Quem atacou paga e rola (Flamejante, Elétrica, Drenante). */
export async function rollEncanto(message, action) {
  const data = message.getFlag(MODULE_ID, FLAG);
  const a = data?.actions?.find(x => x.action === action);
  const actor = actorOf(data?.actorUuid);
  if (!a || a.state !== 'open' || !actor) return null;
  if (!actor.isOwner) { ui.notifications.warn('Só quem atacou usa o encanto.'); return null; }
  const def = CHAT_ENCHANTS[a.key];
  let targets = data.targets;
  if (action === 'raio') {
    targets = targetsNow().filter(t => !data.targets.some(x => x.uuid === t.uuid));
    if (!targets.length) { ui.notifications.info('Elétrica: marque (tecla T) a outra criatura que o raio atinge e clique de novo.'); return null; }
    targets = targets.slice(0, 1);
  }
  if (!await spendPM(actor, def.pm)) return null;
  let total = null;
  if (def.formula) {
    const roll = await new Roll(def.formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${a.label}${def.pm ? ` (${def.pm} PM)` : ''}` });
    total = roll.total;
  }
  if (action === 'drenar') {
    const temp = Number(actor.system?.attributes?.pv?.temp) || 0;
    if (total > temp) await actor.update({ 'system.attributes.pv.temp': total });
  }
  const next = withAction(data, action, { state: action === 'drenar' && !targets.length ? 'done' : 'rolled', total, targets });
  await update(message, next);
  return next.actions.find(x => x.action === action);
}

/** Aplica no alvo: dano (inteiro ou metade) ou condição. Precisa controlar o alvo. */
export async function applyEncanto(message, action, { half = false } = {}) {
  const data = message.getFlag(MODULE_ID, FLAG);
  const a = data?.actions?.find(x => x.action === action);
  if (!a || a.state === 'done') return [];
  const def = CHAT_ENCHANTS[a.key];
  const list = a.targets?.length ? a.targets : data.targets;
  const actors = list.map(t => actorOf(t.uuid));
  if (!actors.length) { ui.notifications.info(`${a.label}: o ataque não tinha alvo marcado.`); return []; }
  if (actors.some(x => x && !x.isOwner)) { ui.notifications.warn(`${a.label}: só quem controla o alvo (o mestre) aplica.`); return []; }
  const done = [];
  for (const [i, target] of actors.entries()) {
    if (!target) continue;
    if (def.formula && def.action !== 'drenar') {
      const type = def.formula.match(/\[(\w+)\]/)?.[1] ?? 'dano';
      const n = half ? Math.floor((Number(a.total) || 0) / 2) : Number(a.total) || 0;
      const roll = await new Roll(`${n}[${type}]`).evaluate();
      await target.applyDamageV2(roll, 1, 'dano');
      done.push({ name: list[i].name, damage: n });
    }
    if (def.status && !target.statuses?.has?.(def.status)) {
      await target.toggleStatusEffect(def.status, { active: true });
      done.push({ name: list[i].name, status: def.status });
    }
  }
  await update(message, withAction(data, action, { state: 'done', half }));
  return done;
}

function bodyHtml(message, data) {
  const actor = actorOf(data.actorUuid);
  const mine = !!actor?.isOwner;
  const who = data.targets.length ? data.targets.map(t => escapeHtml(t.name)).join(', ') : '<em>sem alvo</em>';
  const rows = data.actions.map(a => {
    const def = CHAT_ENCHANTS[a.key];
    const name = `<b>${escapeHtml(a.label)}</b>${def.pm ? ` <small>${def.pm} PM</small>` : ''}`;
    let ctrl = '';
    if (a.state === 'done') ctrl = `<span class="t20tk-chat-note">${a.total !== null && def.action !== 'drenar' ? `${a.half ? Math.floor(a.total / 2) : a.total} aplicado` : 'aplicado'}</span>`;
    else if (a.state === 'open' && (def.formula || def.pm)) ctrl = mine ? `<button type="button" data-t20tk-enc-roll="${a.action}">${escapeHtml(def.label)}</button>` : '';
    else if (a.state === 'open' || a.state === 'rolled') {
      const total = a.total !== null ? `<b>${a.total}</b>${def.action === 'drenar' ? ' PV temporários' : ''} ` : '';
      const half = def.save ? ` <button type="button" data-t20tk-enc-apply="${a.action}" data-half="1">Metade (passou, CD ${data.cd})</button>` : '';
      ctrl = `${total}<button type="button" data-t20tk-enc-apply="${a.action}">${def.status ? `Aplicar ${escapeHtml(def.status)}` : 'Aplicar o dano'}</button>${half}`;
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
    if (userId !== game.user.id || message.flags?.[MODULE_ID]) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    const item = actor && messageItem(actor, message);
    const data = item ? encantoData(actor, item, message) : null;
    if (data) await postEncantoCard(actor, data).catch(error => console.error('[T20 Toolkit] Encantos:', error));
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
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
