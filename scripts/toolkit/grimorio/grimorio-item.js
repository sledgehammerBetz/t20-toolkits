/**
 * O grimório do Mago como item do inventário (JdA p. 37).
 * - O item guarda as magias do Mago em flags['t20-toolkit'].grimorio = { dono, nome, magias[] } e na descrição; a lista
 *   acompanha a ficha (aprendeu, copiou com Escriba Arcano ou apagou uma magia).
 * - A ficha guarda qual é o item em flags['t20-toolkit'].grimorio.itemId. Sem ele no inventário, o grimório está perdido:
 *   as magias memorizadas ficam, mas não podem ser trocadas até recuperar (uma semana e T$ 100).
 * - PV do item = metade dos do Mago; RD 10; volta ao máximo no descanso.
 * Só grava o cliente que fez a mudança (userId do gancho), que é dono da ficha.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, actorSpells, fold } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { coinsOf, totalTC, toTC, formatTC, pay } from '../core/wallet.js';
import { toolkitDialog } from '../ui/dialog.js';
import { postCard } from '../ui/chat.js';
import { magoSpells, grimorioContents, describeContents, grimorioPvMax, fitPv, damageGrimorio, GRIMORIO_RD, GRIMORIO_RECOVERY } from './grimorio-rules.js';
import { readGrimorio, isMago, ownGrimorio, isOwnGrimorio, isGrimorioItem, grimorioData, grimorioState } from './grimorio-state.js';

export const LOSS_SETTING = 'grimorioPerda';

export function registerGrimorioItemSetting() {
  game.settings.register(MODULE_ID, LOSS_SETTING, {
    name: 'Grimório: perda do item',
    hint: 'Ligada, o Mago que perdeu o grimório (ou teve o grimório destruído) não troca as magias memorizadas até recuperá-lo.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

/** A regra de perda está ligada? */
export function lossRuleOn() {
  try { return game.settings.get(MODULE_ID, LOSS_SETTING) !== false; } catch { return true; }
}

/** Estado que vale para o estudo: com a regra desligada, o grimório nunca impede. */
export const studyState = actor => (lossRuleOn() ? grimorioState(actor) : 'ok');

const log = error => console.error('[T20 Toolkit] Grimório:', error);
const actorPv = actor => grimorioPvMax(actor?.system?.attributes?.pv?.max);

/** Campos do item que precisam mudar para ele refletir a ficha. */
function itemPatch(actor, item) {
  const old = grimorioData(item) ?? {};
  const magias = grimorioContents(magoSpells(actorSpells(actor)));
  const pv = fitPv(item.system?.pv, actorPv(actor));
  const patch = {};
  if (old.dono !== actor.uuid || old.nome !== actor.name || JSON.stringify(old.magias) !== JSON.stringify(magias)) {
    patch[`flags.${MODULE_ID}.grimorio`] = { dono: actor.uuid, nome: actor.name, magias };
    patch['system.description.value'] = describeContents(item.system?.description?.value, magias);
  }
  if (pv.max !== item.system?.pv?.max || pv.value !== item.system?.pv?.value) patch['system.pv'] = pv;
  if (item.system?.rd !== GRIMORIO_RD) patch['system.rd'] = GRIMORIO_RD;
  if (fold(item.name) === 'grimorio') patch.name = `Grimório de ${actor.name}`;
  return patch;
}

/** Atualiza a lista de magias e os PV do grimório da ficha. Sem grimório no inventário, não faz nada. */
export async function syncGrimorio(actor) {
  const item = ownGrimorio(actor);
  if (!item || !actor.isOwner) return null;
  const patch = itemPatch(actor, item);
  if (Object.keys(patch).length) await item.update(patch);
  if (readGrimorio(actor).itemId !== item.id) await actor.update({ [`flags.${MODULE_ID}.grimorio.itemId`]: item.id });
  return item;
}

/** Liga à ficha um grimório que já está no inventário. */
export async function linkGrimorio(actor, item) {
  await item.update(itemPatch(actor, item));
  await actor.update({ [`flags.${MODULE_ID}.grimorio.itemId`]: item.id });
  return item;
}

async function blankItem() {
  for (const pack of game.packs.filter(p => p.documentName === 'Item' && p.metadata.packageType === 'system')) {
    const entry = pack.index.find(e => e.type === 'tesouro' && fold(e.name) === 'grimorio');
    const doc = entry ? await pack.getDocument(entry._id) : null;
    if (doc) return game.items.fromCompendium(doc);
  }
  return { name: 'Grimório', type: 'tesouro', img: 'systems/tormenta20/icons/itens/gerais/grimorio.webp', system: {} };
}

const creating = new Map();
/** Põe um grimório novo no inventário, já ligado. Chamadas ao mesmo tempo para a mesma ficha criam um só. */
export function createGrimorio(actor) {
  if (!creating.has(actor.uuid)) {
    creating.set(actor.uuid, (async () => {
      const [item] = await actor.createEmbeddedDocuments('Item', [await blankItem()], { t20tkGrimorio: true });
      return linkGrimorio(actor, item);
    })().finally(() => creating.delete(actor.uuid)));
  }
  return creating.get(actor.uuid);
}

/** Primeiro grimório da ficha: usa um "Grimório" sem dono que já esteja no inventário, ou cria. Quem já teve um não ganha outro. */
export async function ensureGrimorio(actor) {
  if (actor?.type !== 'character' || !actor.isOwner || !isMago(actor)) return null;
  if (grimorioState(actor) !== 'nunca') return syncGrimorio(actor);
  const loose = [...actor.items].find(i => isGrimorioItem(i) && !grimorioData(i));
  return loose ? linkGrimorio(actor, loose) : createGrimorio(actor);
}

/* ---------- dano e recuperação ---------- */

export async function promptDamage(actor) {
  const item = ownGrimorio(actor);
  if (!item) return null;
  const { value, max } = item.system.pv;
  const amount = await toolkitDialog().prompt({
    window: { title: 'Dano no grimório' },
    content: `<p><b>${escapeHtml(item.name)}</b>: ${value}/${max} PV, redução de dano ${GRIMORIO_RD}.</p><label>Dano sofrido, antes da redução <input type="number" name="amount" min="0" step="1" value="0" autofocus></label>`,
    ok: { label: 'Aplicar dano', callback: (ev, button) => Number(button.form.elements.amount.value) || 0 },
    rejectClose: false
  });
  return amount ? applyDamage(actor, amount) : null;
}

export async function applyDamage(actor, amount) {
  const item = ownGrimorio(actor);
  if (!item) return null;
  const hit = damageGrimorio(item.system.pv, amount);
  if (hit.dealt) await item.update({ 'system.pv.value': hit.value });
  const destroyed = hit.value <= 0;
  await postCard(actor, {
    tool: 'grimorio', tone: destroyed ? 'error' : 'warning', title: destroyed ? 'Grimório destruído' : 'Grimório danificado', subtitle: actor.name,
    rows: [['Dano', `${hit.dealt} (${amount} menos RD ${GRIMORIO_RD})`], ['PV do grimório', `${hit.value}/${item.system.pv.max}`]],
    note: destroyed ? 'As magias memorizadas continuam, mas não podem ser trocadas até recuperar o grimório (JdA p. 37).' : 'Volta ao máximo quando o Mago recuperar PM.'
  });
  return hit;
}

/** Refaz o grimório perdido ou destruído, com todas as magias que o Mago conhece. */
export async function recoverGrimorio(actor) {
  const item = ownGrimorio(actor);
  if (item) await item.update({ 'system.pv.value': item.system.pv.max });
  else await createGrimorio(actor);
  return syncGrimorio(actor);
}

export async function promptRecover(actor) {
  const state = grimorioState(actor);
  if (!actor?.isOwner || !['perdido', 'destruido'].includes(state)) return null;
  const { days, tibares } = GRIMORIO_RECOVERY;
  const due = toTC(tibares), wallet = totalTC(coinsOf(actor)), enough = wallet >= due, gm = game.user.isGM;
  const row = (name, text, on = '') => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="${name}" ${on}> ${text}</label>`;
  const choice = await toolkitDialog().wait({
    window: { title: 'Recuperar o grimório' },
    content: `<p>Recuperar um grimório ${state} exige <b>uma semana de trabalho</b> e <b>T$ ${tibares}</b> (JdA p. 37). Ele volta com todas as magias que ${escapeHtml(actor.name)} conhece.</p>
      ${row('pay', `Descontar T$ ${tibares} do dinheiro (${formatTC(wallet)} disponíveis)`, enough ? 'checked' : 'disabled')}
      ${gm ? row('advance', `Avançar ${days} dias no relógio do mundo`) : ''}
      ${enough ? '' : '<p><small>Dinheiro insuficiente. Acerte o pagamento com o mestre.</small></p>'}`,
    buttons: [
      { action: 'ok', label: 'Recuperar', default: true, callback: (ev, button) => ({ pay: !!button.form.elements.pay?.checked, advance: !!button.form.elements.advance?.checked }) },
      { action: 'cancel', label: 'Cancelar' }
    ],
    rejectClose: false
  });
  if (!choice || choice === 'cancel') return null;
  const item = await recoverGrimorio(actor);
  const paid = choice.pay && enough;
  if (paid) await pay(actor, due);
  if (choice.advance && gm) await game.time.advance(days * 86400);
  await postCard(actor, {
    tool: 'grimorio', tone: 'success', title: 'Grimório recuperado', subtitle: actor.name,
    rows: [['Trabalho', 'uma semana'], ['Custo', `T$ ${tibares}${paid ? ' (pago)' : ' (a acertar)'}`]]
  });
  return item;
}

/* ---------- ganchos ---------- */

const timers = new Map();
/** Junta as mudanças seguidas (criação, subir nível) numa gravação só. */
function later(actor, first = false) {
  const prev = timers.get(actor.uuid);
  clearTimeout(prev?.id);
  const ensure = first || !!prev?.ensure;
  const id = setTimeout(() => {
    timers.delete(actor.uuid);
    if (!actor.isToken && !game.actors.has(actor.id)) return; // ficha apagada nesse meio-tempo
    (ensure ? ensureGrimorio(actor) : syncGrimorio(actor)).catch(log);
  }, 300);
  timers.set(actor.uuid, { id, ensure });
}

const MAGO_POWER = /^caminho do arcanista\s*:\s*mago\b/;

export function installGrimorioItem() {
  const mine = (item, userId) => userId === game.user.id && item?.parent?.documentName === 'Actor' && item.parent.type === 'character';
  Hooks.on('createItem', (item, options, userId) => {
    if (!mine(item, userId) || options?.t20tkGrimorio) return;
    const first = (item.type === 'poder' && MAGO_POWER.test(fold(item.name))) || (isGrimorioItem(item) && !grimorioData(item));
    if (first || item.type === 'magia' || item.type === 'classe' || isGrimorioItem(item)) later(item.parent, first);
  });
  Hooks.on('updateItem', (item, _changes, _options, userId) => {
    if (mine(item, userId) && ['magia', 'classe'].includes(item.type)) later(item.parent);
  });
  Hooks.on('updateActor', (actor, changes, _options, userId) => {
    if (userId === game.user.id && actor.type === 'character' && (changes.name || foundry.utils.hasProperty(changes, 'system.atributos'))) later(actor);
  });
  Hooks.on('deleteItem', (item, _options, userId) => {
    if (!mine(item, userId)) return;
    const actor = item.parent;
    if (item.type === 'magia' || item.type === 'classe') later(actor);
    else if (isOwnGrimorio(item, actor) && !ownGrimorio(actor) && isMago(actor) && lossRuleOn()) {
      ui.notifications.warn(`${actor.name} ficou sem o grimório: as magias memorizadas continuam, mas não podem ser trocadas até recuperá-lo.`);
    }
  });
  // "Se for danificado, é totalmente restaurado na próxima vez que você recuperar seus PM."
  Hooks.on(hookName('rest'), ({ actor, writer }) => {
    if (!writer || grimorioState(actor) !== 'danificado') return;
    const item = ownGrimorio(actor);
    item.update({ 'system.pv.value': item.system.pv.max }).catch(log);
  });
}
