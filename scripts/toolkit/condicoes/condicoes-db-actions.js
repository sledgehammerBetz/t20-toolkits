/**
 * Condições da Dragão Brasil na mesa (dados e reações em condicoes-db.js). Com a regra ligada, entram em
 * CONFIG.statusEffects ao abrir o mundo: aparecem no menu do token e valem para aplicar, tirar e durar como as do sistema.
 * As contas que os efeitos não fazem ficam aqui: reações, bônus que não se acumulam, cura, −1 PM e a primeira rodada.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, isToolkitMessage, messageItem } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { postCard } from '../ui/chat.js';
import { applyCondition, removeCondition, setRepeatHandler } from './condicoes-actions.js';
import { BOOK, BUFF_IDS, DB_CONDITIONS, DB_IDS, REACTIVE_IDS, absorbed, buffChanges, reactionOf, regenPerTurn, secondOf } from './condicoes-db.js';

const log = error => console.error('[T20 Toolkit] Condições da Dragão Brasil:', error);
let loaded = false;
const statusOf = effect => (effect?.flags?.tormenta20?.condition ? [...(effect.statuses ?? [])][0] ?? null : null);
const nameOf = id => (CONFIG.statusEffects ?? []).find(s => s.id === id)?.name ?? id;

/** Põe as condições no menu do Foundry (uma vez, com a regra ligada). */
export function loadDbConditions() {
  if (loaded || !getTableRules().dbConditions) return false;
  const have = new Set(CONFIG.statusEffects.map(s => s.id));
  for (const c of DB_CONDITIONS) if (!have.has(c.id)) CONFIG.statusEffects.push(foundry.utils.deepClone(c));
  loaded = true;
  return true;
}

async function apply(actor, reaction, cause) {
  for (const id of reaction.remove) if (actor.statuses.has(id)) await removeCondition(actor, id, { motivo: cause });
  if (reaction.add) await applyCondition(actor, reaction.add);
  await postCard(actor, {
    tool: 'hub', tone: reaction.add ? 'warning' : 'info', title: `${actor.name}: ${cause}`,
    rows: [['Perde', reaction.remove.map(nameOf).join(' e ')], ...(reaction.add ? [['Fica', nameOf(reaction.add)]] : [])], note: BOOK
  });
}

/** Uma reação por ficha de cada vez: a primeira muda as condições que a segunda leria. */
const queues = new WeakMap();
function queued(actor, fn) {
  const run = (queues.get(actor) ?? Promise.resolve()).catch(() => null).then(fn);
  queues.set(actor, run);
  return run;
}

/** Condição já ativa aplicada de novo pelo Toolkit. Devolve true se virou outra. */
async function onRepeat(actor, id) {
  const next = loaded && secondOf(id);
  if (!next) return false;
  await apply(actor, next, `${nameOf(id)} pela segunda vez`);
  return true;
}

async function onCreated(effect) {
  const actor = effect.parent, id = statusOf(effect);
  if (!id || !REACTIVE_IDS.includes(id) || !actor.effects.has(effect.id)) return;
  // Quem é imune à condição nova não reage.
  if (effect.isSuppressed) return;
  const active = [...actor.effects].filter(e => e.id !== effect.id && !e.isSuppressed).map(statusOf).filter(Boolean);
  const reaction = reactionOf(id, active);
  if (reaction) await apply(actor, reaction, `${nameOf(reaction.remove[0])} e ${nameOf(reaction.remove[1]).toLowerCase()}`);
}

/** Bônus que não se acumulam: cada efeito guarda só o que passa dos outros. */
async function balanceBuffs(actor) {
  const effects = [...actor.effects].filter(e => BUFF_IDS.includes(statusOf(e)));
  if (!effects.length) return;
  const plan = buffChanges([...new Set(effects.map(statusOf))]);
  const key = list => JSON.stringify((list ?? []).map(c => [c.key, String(c.value)]));
  const updates = effects.map(e => ({ _id: e.id, changes: plan[statusOf(e)] })).filter((u, i) => key(u.changes) !== key(effects[i].changes));
  if (updates.length) await actor.updateEmbeddedDocuments('ActiveEffect', updates);
}

const heal = async (actor, amount, title) => {
  const pv = actor.system?.attributes?.pv, now = Number(pv?.value) || 0, next = Math.min(Number(pv?.max) || 0, now + amount);
  if (next <= now) return 0;
  await actor.update({ 'system.attributes.pv.value': next });
  await postCard(actor, { tool: 'hub', tone: 'success', title: `${actor.name}: ${title}`, rows: [['Recuperou', `${next - now} PV`]] });
  return next - now;
};

/** Poderoso: devolve 1 PM da habilidade usada (o sistema não deixa o modificador de custo ficar abaixo de 0). */
async function onPowerful(message, userId) {
  if (userId !== game.user.id || !loaded || isToolkitMessage(message) || !game.settings.get('tormenta20', 'automaticManaSpend')) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor?.isOwner || !actor.statuses?.has('poderoso') || !messageItem(actor, message)) return;
  if (!(Number(message.flags?.tormenta20?.itemData?.ativacao?.custo) > 0)) return;
  const pm = actor.system.attributes.pm, next = Math.min(Number(pm.max) || 0, (Number(pm.value) || 0) + 1);
  if (next !== pm.value) await actor.update({ 'system.attributes.pm.value': next }, { [`${MODULE_ID}Poderoso`]: true });
}

let installed = false;
export function installCondicoesDB() {
  if (installed) return;
  installed = true;
  loadDbConditions();
  setRepeatHandler(onRepeat);
  const mine = (effect, userId) => loaded && userId === game.user.id && effect.parent?.documentName === 'Actor' && statusOf(effect);
  Hooks.on('createActiveEffect', (effect, _options, userId) => {
    if (!mine(effect, userId)) return;
    queued(effect.parent, async () => { await onCreated(effect); if (BUFF_IDS.includes(statusOf(effect))) await balanceBuffs(effect.parent); }).catch(log);
  });
  Hooks.on('deleteActiveEffect', (effect, _options, userId) => {
    if (mine(effect, userId) && BUFF_IDS.includes(statusOf(effect))) queued(effect.parent, () => balanceBuffs(effect.parent)).catch(log);
  });
  Hooks.on('createChatMessage', (message, _options, userId) => { onPowerful(message, userId).catch(log); });
  Hooks.on(hookName('damageApplied'), p => {
    if (!loaded || !p?.writer || !(p.mult > 0) || !(p.lost > 0)) return;
    const source = p.message?.speakerActor;
    if (source?.statuses?.has('absorvendo')) heal(source, absorbed(p.lost, actorLevel(source)), 'absorvendo').catch(log);
  });
  Hooks.on(hookName('turnStart'), p => {
    if (!loaded || !p?.writer || !p.actor?.statuses?.has('restaurando')) return;
    const classes = [...(p.actor.items ?? [])].filter(i => i.type === 'classe').map(i => ({ level: Number(i.system?.niveis) || 0, pv: Number(i.system?.pvPorNivel) || 0 }));
    heal(p.actor, regenPerTurn(classes), 'restaurando').catch(log);
  });
  Hooks.on(hookName('roundStart'), p => {
    if (!loaded || !p?.writer || !(p.round > 1)) return;
    for (const c of p.combat?.combatants ?? []) if (c.actor?.statuses?.has('prevenido')) removeCondition(c.actor, 'prevenido', { motivo: 'passou a primeira rodada' }).catch(log);
  });
}

export { DB_IDS };
