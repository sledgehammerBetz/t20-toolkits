/**
 * Acúmulo de efeitos de itens (JdA p. 226) — ligação com o Foundry. Regras em acumulo-rules.js.
 *
 * - Ficha: depois que o Foundry soma os efeitos ativos e antes de o sistema fazer as contas, o que passa do melhor item
 *   sai da soma (redução de dano, resistências, perícias e Defesa de acessórios). Nada é gravado: tirar um item do corpo
 *   refaz a conta. Regra da mesa `itemStack`.
 * - Janela de uso: só um desconto de PM vale, e o custo não cai abaixo de 1 PM. Uso sem a janela: a diferença sai depois,
 *   com um aviso no chat. Regra da mesa `pmDiscount`.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, messageItem, isToolkitMessage, summedCost } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { chatCard } from '../ui/chat.js';
import { forgeCategory } from '../fabricacao/forja-rules.js';
import { isEquipped } from '../melhorias/acessorios.js';
import { STACK_TYPES, alwaysStacks, itemTotals, stackFix, bestDiscount, discountDebt } from './acumulo-rules.js';

const log = error => console.error('[T20 Toolkit] Acúmulo:', error);
const RD_GENERAL = 'system.tracos.resistencias.dano.bonus';
const DEFENSE = 'system.attributes.defesa.bonus';

/** O item de onde vem um efeito da ficha (o próprio pai, ou o da origem). */
export function effectItem(actor, effect) {
  if (effect?.parent && effect.parent !== actor) return effect.parent;
  const id = /\.Item\.([^.]+)$/.exec(effect?.origin ?? '')?.[1];
  return id ? actor?.items?.get?.(id) ?? null : null;
}

/** Bônus de itens em uso, por chave (itemTotals). */
export function gearTotals(actor) {
  const rows = [];
  for (const e of actor?.allApplicableEffects?.() ?? actor?.effects ?? []) {
    if (!e.active) continue;
    const item = effectItem(actor, e);
    if (item && STACK_TYPES.includes(item.type) && !alwaysStacks(item, e)) rows.push({ item: { id: item.id, name: item.name, cat: forgeCategory(item) ?? '' }, changes: e.changes });
  }
  // O sistema soma a Defesa escrita em cada acessório.
  for (const i of actor?.items ?? []) {
    const value = Number(i.system?.armadura?.value) || 0;
    if (i.type !== 'equipamento' || !value || !isEquipped(i) || ['leve', 'pesada', 'escudo'].includes(i.system?.tipo)) continue;
    rows.push({ item: { id: i.id, name: i.name, cat: 'acessorio' }, changes: [{ key: DEFENSE, value, mode: 2 }] });
  }
  return itemTotals(rows);
}

/** RD geral que cada item dá na ficha: Map id → valor. */
export const gearGeneralRD = actor => new Map((gearTotals(actor)[RD_GENERAL] ?? []).map(x => [x.id, x.mais]));

/** Tira da ficha preparada o que passa do melhor item. Devolve as correções. */
export function applyStackFix(actor) {
  if (!getTableRules().itemStack) return {};
  const fix = stackFix(gearTotals(actor));
  for (const [key, value] of Object.entries(fix)) {
    const now = foundry.utils.getProperty(actor, key);
    if (Array.isArray(now)) now.push(String(value));
    else if (typeof now === 'number') foundry.utils.setProperty(actor, key, now + value);
  }
  return fix;
}

function wrapActiveEffects() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.applyActiveEffects || proto.applyActiveEffects.t20tkStack) return;
  const original = proto.applyActiveEffects;
  const wrapped = function (...args) {
    const out = original.apply(this, args);
    try { applyStackFix(this); } catch (error) { log(error); }
    return out;
  };
  wrapped.t20tkStack = true;
  proto.applyActiveEffects = wrapped;
}

/* ---------- descontos de PM ---------- */

const isSingle = item => item?.type !== 'arma';
export const HARMONIZED = 'harmonizada';
/** Habilidade ou magia escolhida para a Harmonizada do item (JdA p. 165): nome, ou ''. */
export const harmonizedOf = item => String(item?.flags?.[MODULE_ID]?.[HARMONIZED] ?? '');
/** O desconto é de uma Harmonizada que foi escolhida para outra habilidade? `used`: nomes das opções marcadas. */
const wrongAbility = (actor, effect, used) => {
  if (effect?.flags?.tormenta20?.upgrade !== 'harmonized') return false;
  const pick = fold(harmonizedOf(effectItem(actor, effect)));
  return !!pick && !used.some(n => fold(n) === pick);
};

/** Linhas da janela de uso: [{ id, input, cost, qty, effect }]. O custo original fica guardado no campo. */
function dialogRows(form, item) {
  return [...form.querySelectorAll('input[name^="aprs."][name$=".aplica"]')].flatMap(input => {
    const id = input.name.split('.')[1], hidden = form.querySelector(`input[name="aprs.${CSS.escape(id)}.custo"]`);
    if (!hidden) return [];
    hidden.dataset.t20tkCusto ??= hidden.value;
    const qty = input.type === 'checkbox' ? Number(input.checked) : Number(input.value) || 0;
    return [{ id, hidden, cost: Number(hidden.dataset.t20tkCusto) || 0, qty, effect: item.actor?.effects?.get?.(id) ?? item.effects?.get?.(id) }];
  });
}

/** Refaz os descontos marcados: o melhor fica com o valor que cabe, os outros com 0. */
export function settleDiscounts(form, item) {
  const rows = dialogRows(form, item), on = rows.filter(r => r.qty), names = [item.name, ...on.map(r => r.effect?.name ?? '')];
  const usable = on.filter(r => r.cost < 0 && !wrongAbility(item.actor, r.effect, names));
  const value = bestDiscount({ base: item.system?.ativacao?.custo, costs: [...on.filter(r => r.cost > 0).map(r => r.cost * r.qty), ...usable.map(r => r.cost)], single: isSingle(item) });
  const best = [...usable].sort((a, b) => a.cost - b.cost)[0];
  for (const r of rows) if (r.cost < 0) r.hidden.value = r.qty && r !== best ? '0' : r === best ? String(value / r.qty) : r.hidden.dataset.t20tkCusto;
  const left = on.filter(r => r.cost < 0 && r !== best).map(r => r.effect?.name ?? '').filter(Boolean);
  return { value, left };
}

function onDialog(app, html) {
  const item = app?.item, el = app.element?.[0] ?? html?.[0] ?? html, form = el?.querySelector?.('form');
  if (!item?.actor || !form || form.dataset.t20tkDesconto || !getTableRules().pmDiscount) return;
  form.dataset.t20tkDesconto = '1';
  const note = document.createElement('p');
  note.className = 'notes t20tk-desconto';
  note.hidden = true;
  (form.querySelector('.total-cost') ?? form.lastElementChild)?.after(note);
  const refresh = () => {
    const { left } = settleDiscounts(form, item);
    note.hidden = !left.length;
    note.textContent = left.length ? `Reduções de PM não se somam (JdA p. 226). Sem efeito aqui: ${left.join(', ')}.` : '';
    // O campo do sistema mostra 0 quando nenhuma opção marcada custa PM: com desconto, o total é escrito aqui.
    const span = form.querySelector('.total-cost .cost'), rows = dialogRows(form, item);
    if (!span || !rows.some(r => r.qty && r.cost < 0)) return;
    const base = Number(item.system?.ativacao?.custo) || 0, extra = Number(form.querySelector('input[name="ajustecusto"]')?.value) || 0;
    const paid = rows.some(r => r.qty && r.cost > 0) || base > 0, total = base + extra + rows.reduce((n, r) => n + (r.qty ? (Number(r.hidden.value) || 0) * r.qty : 0), 0);
    span.value = paid ? Math.max(1, total) : 0;
  };
  // Antes dos ouvintes do sistema e do Toolkit, que somam os custos.
  form.addEventListener('click', ev => { if (ev.target.closest?.('.item-cost')) setTimeout(refresh, 0); }, true);
  form.addEventListener('change', refresh, true);
  refresh();
}

/** Uso sem a janela: cobra o que os descontos somados tiraram a mais. */
async function onMessage(message, userId) {
  if (userId !== game.user.id || isToolkitMessage(message) || !getTableRules().pmDiscount) return;
  const t20 = message.flags?.tormenta20, used = t20?.onUseEffects ?? [];
  if (!used.some(u => Number(u?.cost) < 0) || !game.settings.get('tormenta20', 'automaticManaSpend')) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker), item = actor?.isOwner ? messageItem(actor, message) : null;
  if (!item?.system?.ativacao) return;
  const { halfCostEffects } = await import('../mesa/mesa-actions.js');
  if (halfCostEffects(item, message).length) return; // a metade do custo já é acertada à parte
  const debt = discountDebt({ base: item.system.ativacao.custo, custo: summedCost(message, item), costs: used.map(u => u.cost), single: isSingle(item) });
  if (!debt) return;
  await actor.spendMana(debt, 0, false);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: 'Reduções de PM não se somam', html: `<p class="t20tk-chat-note">${escapeHtml(`${item.name}: só a maior redução vale e o mínimo é 1 PM (JdA p. 226). ${actor.name} gastou mais ${debt} PM.`)}</p>` }),
    flags: { [MODULE_ID]: { mesa: { desconto: debt } } },
    ...(actor.hasPlayerOwner ? {} : { whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id) })
  });
}

let installed = false;
/** No `setup`: antes de o Foundry preparar as fichas do mundo. */
export function installAcumulo() {
  if (installed) return;
  installed = true;
  wrapActiveEffects();
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onDialog(app, html); } catch (error) { log(error); } });
  Hooks.on('createChatMessage', (message, _o, userId) => { onMessage(message, userId).catch(log); });
}
