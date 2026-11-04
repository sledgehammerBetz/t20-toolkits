/**
 * Combinações do Lutador (Heróis de Arton p. 72) — ganchos no Foundry.
 *  - Janela de ataque: bloqueia as Combinações fora do ataque desarmado e as já usadas na rodada, deixa marcar
 *    só uma por ataque, põe a contagem contra o alvo no Chute Circular e mostra o bônus de cada uma.
 *  - Depois do ataque: acertou (total contra a Defesa do alvo) → soma a contagem, Um-Dois dá a Defesa ao
 *    lutador e Boca do Estômago, Quebra-guarda e Chute no Joelho põem a condição no oponente até o fim do
 *    próximo turno do lutador (o mestre aplica pelo socket quando a ficha do alvo é de outro).
 *  - O mestre tira esses efeitos quando o turno acaba.
 * Contagem na flag `comboState` do lutador (zera quando a cena muda). Regras em combinacoes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, hasPower } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { missed, freshState } from './poderes-rules.js';
import { enabled, sceneKey, roundInfo, userTargets } from './poderes-actions.js';
import {
  COMBO_BY_ID, COMBO_BOOK, comboKind, combosUsed, isUnarmed, comboCount, comboHit, usedThisRound, markUsed,
  comboDecide, untilNextTurnEnd, expired
} from './combinacoes-rules.js';

const STATE = 'comboState';
const FLAG = 'comboAte';
const STATUS_LABEL = { enjoado: 'enjoado', vulneravel: 'vulnerável', lento: 'lento' };
const log = error => console.error('[T20 Toolkit] Combinações:', error);

export const readCombo = actor => freshState(actor?.getFlag?.(MODULE_ID, STATE), sceneKey());
export const writeCombo = (actor, s) => actor.setFlag(MODULE_ID, STATE, s);

/** Contagem que vale agora contra o token `targetId`. */
export const countAgainst = (actor, targetId, s = readCombo(actor)) => comboCount(s.targets?.[targetId], roundInfo().round);

/** Turno atual do combate, para marcar a duração. */
function turnNow(actor) {
  const c = game.combat?.started ? game.combat : null;
  if (!c) return { combat: null, round: 0, turn: 0 };
  const idx = c.turns.findIndex(t => t.actor?.id === actor?.id);
  return { combat: c.id, round: Number(c.round) || 0, turn: idx >= 0 ? idx : Number(c.turn) || 0 };
}

/* ---------- janela de ataque ---------- */

function onAbilityDialog(app, html) {
  if (!enabled()) return;
  const item = app?.item;
  const actor = item?.actor;
  if (!actor || !['arma', 'pericia'].includes(item.type)) return;
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  const targets = userTargets();
  const s = readCombo(actor);
  const { roundKey } = roundInfo();
  const count = targets.length === 1 ? countAgainst(actor, targets[0].id, s) : 0;
  const unarmed = isUnarmed(item);
  const bases = [], counts = [], notes = [];
  for (const input of root.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const id = input.name.split('.')[1];
    const effect = actor.effects?.get?.(id) ?? item.effects?.get?.(id);
    const kind = comboKind(effect?.name);
    if (!kind) continue;
    const d = comboDecide(kind.id, { role: kind.role, unarmed, used: usedThisRound(s.used, kind.id, roundKey), count });
    if (kind.role === 'count') { counts.push({ input, id: kind.id }); continue; }
    bases.push({ input, id: kind.id });
    if (d?.check !== undefined) input.checked = d.check;
    if (d?.disable) input.disabled = true;
    if (d?.note) { input.closest('li')?.setAttribute('title', d.note); notes.push(d.note); }
  }
  if (!bases.length) return;
  // Uma Combinação por ataque; o acúmulo do Chute Circular segue a caixa dele.
  const sync = changed => {
    if (changed?.checked) for (const b of bases) if (b.input !== changed && b.input.checked) { b.input.checked = false; b.input.dispatchEvent(new Event('change', { bubbles: true })); }
    for (const c of counts) {
      const on = bases.some(b => b.id === c.id && b.input.checked);
      const v = String(on ? count : 0);
      if (c.input.value !== v) { c.input.value = v; c.input.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  };
  for (const b of bases) b.input.addEventListener('change', () => sync(b.input));
  sync(null);
  const head = targets.length === 1
    ? `Contagem de combinações contra ${targets[0].name}: ${count}.`
    : 'Combinações: selecione um alvo (tecla T) para o Toolkit usar a contagem dele.';
  root.querySelector('form')?.insertAdjacentHTML('afterbegin', `<p class="notes t20tk-poderes-notes">${[head, ...notes].map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- depois do ataque ---------- */

const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;
const messageItem = (actor, message) => {
  const id = String(message?.content ?? '').match(/data-item-id="([^"]+)"/)?.[1];
  return id ? actor.items.get(id) : null;
};

/** Efeito temporário com a marca de duração do Toolkit. */
async function statusEffectData(statusId, { name, changes = [], until, origin }) {
  const base = statusId ? (await ActiveEffect.implementation.fromStatusEffect(statusId)).toObject() : { name, img: 'icons/svg/upgrade.svg', type: 'base', statuses: [] };
  return {
    ...base, name: name || base.name, origin, changes: [...(base.changes ?? []), ...changes],
    // Fora de combate não há turno para contar: fica até o fim da cena.
    flags: foundry.utils.mergeObject(base.flags ?? {}, { tormenta20: { durationScene: !until }, [MODULE_ID]: { [FLAG]: until ?? null, combo: true } })
  };
}

/** Põe o efeito no alvo (o mestre executa quando a ficha não é de quem atacou). */
async function applyToTarget(payload) {
  const token = await fromUuid(payload.targetUuid);
  const actor = token?.actor;
  if (!actor) return false;
  if (!actor.isOwner) return gmCall('poderes.combo', payload);
  await actor.createEmbeddedDocuments('ActiveEffect', [await statusEffectData(payload.status, payload)]);
  return true;
}

async function gmApply(payload, user) {
  const attacker = await fromUuid(payload.attackerUuid);
  if (!attacker?.testUserPermission?.(user, 'OWNER')) throw new Error('Sem permissão.');
  const token = await fromUuid(payload.targetUuid);
  if (!token?.actor) return false;
  await token.actor.createEmbeddedDocuments('ActiveEffect', [await statusEffectData(payload.status, payload)]);
  return true;
}

/**
 * Lê uma mensagem de ataque. Devolve as linhas do cartão.
 * `targets` são os alvos de quem atacou no momento do ataque.
 */
export async function afterCombo(actor, message, { targets = userTargets() } = {}) {
  const item = messageItem(actor, message);
  if (!item || item.type !== 'arma') return [];
  const ids = combosUsed((message.flags?.tormenta20?.onUseEffects ?? []).map(u => u?.description));
  if (!ids.length) return [];
  const id = ids[0];
  const c = COMBO_BY_ID[id];
  const s = readCombo(actor);
  const { round, roundKey } = roundInfo();
  s.used = markUsed(s.used, ids, roundKey);
  const lines = [];
  const roll = attackRoll(message);
  if (targets.length !== 1 || !roll) {
    await writeCombo(actor, s);
    return [[c.power, 'sem um alvo selecionado: a contagem não mudou.']];
  }
  const t = targets[0];
  const miss = missed(roll.total, t.defesa);
  if (miss === null) {
    await writeCombo(actor, s);
    return [[c.power, `não deu para ler a Defesa de ${t.name}: a contagem não mudou.`]];
  }
  if (miss) {
    await writeCombo(actor, s);
    return [[c.power, `errou ${t.name}.`]];
  }
  const before = comboCount(s.targets?.[t.id], round);
  const entry = comboHit(s.targets?.[t.id], id, { round, mestre: hasPower(actor, 'Mestre das Combinações') });
  s.targets = { ...(s.targets ?? {}), [t.id]: entry };
  await writeCombo(actor, s);
  lines.push([c.power, `acertou ${t.name}: contagem ${entry.count}.`]);

  const until = untilNextTurnEnd(turnNow(actor));
  const lasts = until ? 'até o fim do seu próximo turno' : 'até o fim da cena (fora de combate)';
  const origin = actor.uuid;
  if (c.self === 'defesa' && before > 0) {
    await actor.createEmbeddedDocuments('ActiveEffect', [await statusEffectData(null, {
      name: `Um-Dois (+${before} na Defesa)`, until, origin,
      changes: [{ key: 'system.attributes.defesa.bonus', mode: 2, value: String(before), priority: null }]
    })]);
    lines.push(['Um-Dois', `+${before} na Defesa ${lasts}.`]);
  }
  if (c.status) {
    const changes = c.penalty && before > 0 ? [
      { key: 'system.modificadores.ataque.geral', mode: 2, value: String(-before), priority: null },
      { key: 'system.modificadores.dano.geral', mode: 2, value: String(-before), priority: null }
    ] : [];
    const token = t.uuid ? await fromUuid(t.uuid) : canvas?.tokens?.get?.(t.id)?.document;
    const name = `${c.power.replace('Combinação: ', '')}: ${CONFIG.statusEffects?.find?.(e => e.id === c.status)?.name ?? c.status}`;
    try {
      const ok = token && await applyToTarget({ targetUuid: token.uuid, attackerUuid: actor.uuid, status: c.status, name, changes, until, origin });
      lines.push([c.power.replace('Combinação: ', ''), ok ? `${t.name} fica ${STATUS_LABEL[c.status]}${changes.length ? ` (−${before} em ataque e dano)` : ''} ${lasts}.` : `aplique ${STATUS_LABEL[c.status]} em ${t.name} à mão.`]);
    } catch (error) {
      log(error);
      lines.push([c.power.replace('Combinação: ', ''), `aplique ${STATUS_LABEL[c.status]} em ${t.name} à mão (${error.message}).`]);
    }
  }
  return lines;
}

async function postLines(actor, lines) {
  if (!lines.length) return;
  const html = `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Combinações', subtitle: COMBO_BOOK, html }), flags: { [MODULE_ID]: { combo: true } } });
}

/* ---------- fim da duração ---------- */

/** Tira os efeitos das Combinações cuja duração acabou (só o mestre). */
export async function expireCombos(combat = game.combat) {
  if (!game.user?.isGM || !combat) return;
  const now = { combat: combat.id, round: Number(combat.round) || 0, turn: Number(combat.turn) || 0 };
  for (const actor of new Set(combat.combatants.map(c => c.actor).filter(Boolean))) {
    const ids = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.combo && expired(e.flags[MODULE_ID][FLAG], now)).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  }
}

/* ---------- ganchos ---------- */

let installed = false;
export function installCombinacoes() {
  if (installed) return;
  installed = true;
  registerGmAction('poderes.combo', gmApply);
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onAbilityDialog(app, html); } catch (error) { log(error); } });
  Hooks.on('createChatMessage', async (message, _o, userId) => {
    if (userId !== game.user.id || !enabled() || message.flags?.[MODULE_ID]) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor?.isOwner) return;
    try { await postLines(actor, await afterCombo(actor, message)); } catch (error) { log(error); }
  });
  Hooks.on('updateCombat', (combat, change) => {
    if (!('turn' in (change ?? {}) || 'round' in (change ?? {}))) return;
    expireCombos(combat).catch(log);
  });
  Hooks.on('deleteCombat', async combat => {
    if (!game.user?.isGM) return;
    for (const actor of new Set(combat.combatants.map(c => c.actor).filter(Boolean))) {
      const ids = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.combo).map(e => e.id);
      if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids).catch(log);
    }
  });
}

