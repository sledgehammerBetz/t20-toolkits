/**
 * Correções dos poderes, itens e raças dos compêndios do sistema — ganchos no Foundry.
 * O item é corrigido ao entrar na ficha; as fichas que já tinham o item são conferidas uma vez pelo mestre, com um
 * cartão só para ele dizendo o que mudou. O compêndio do sistema não é alterado. Regras em distincoes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { chatCard } from '../ui/chat.js';
import { escapeHtml, fold } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { FIX_VERSION, fixFor, fixPower, hasFix, raceFix } from './distincoes-rules.js';

const FLAG = 'distincaoCorrigida';
const log = error => console.error('[T20 Toolkit] Distinções:', error);
const sourceOf = item => item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? '';
const dataOf = item => ({ name: item.name, type: item.type, system: { ...item.system, rolls: item._source?.system?.rolls ?? [] }, source: sourceOf(item), effects: item.effects.map(e => e.toObject()) });
const done = item => Number(item.flags?.[MODULE_ID]?.[FLAG]) >= FIX_VERSION;
const systemUpdate = r => ({ ...Object.fromEntries(Object.entries(r.system ?? {}).map(([k, v]) => [`system.ativacao.${k}`, v])), ...(r.rolls ? { 'system.rolls': r.rolls } : {}) });

/** Corrige os dados antes de o item ser criado (roda só no cliente que cria). */
function onPreCreate(item) {
  if (item.parent?.documentName !== 'Actor' || !hasFix(item.name) || done(item)) return;
  const r = fixPower(dataOf(item));
  if (!r) return;
  const created = r.created.map(e => ({ ...e, _id: foundry.utils.randomID(), img: item.img }));
  item.updateSource({ ...systemUpdate(r), effects: [...r.effects, ...created], [`flags.${MODULE_ID}.${FLAG}`]: FIX_VERSION });
}

/** Efeitos da ficha que vieram deste item (o sistema copia para a ficha os efeitos que passam do item). */
const copiesOf = (actor, item) => [...(actor?.effects ?? [])].filter(e => String(e.origin ?? '').endsWith(`Item.${item.id}`));

/**
 * Corrige um poder que já está na ficha, no item e nas cópias dos efeitos na ficha.
 * Devolve o texto da correção ou null. Exportada para a API e os testes.
 */
export async function repairItem(item) {
  const actor = item?.parent;
  if (actor?.documentName !== 'Actor' || !actor.isOwner || done(item)) return null;
  const before = item.effects.map(e => e.toObject());
  const r = fixPower(dataOf(item));
  if (!r) {
    if (fixFor(dataOf(item))) await item.update({ [`flags.${MODULE_ID}.${FLAG}`]: FIX_VERSION });
    return null;
  }
  const copies = copiesOf(actor, item);
  const oldCopy = e => copies.find(c => fold(c.name) === fold(e.name) && !!c.flags?.tormenta20?.onuse === !!e.flags?.tormenta20?.onuse);
  const remove = new Set();
  const add = [];
  for (const i of r.touched) {
    const next = r.effects[i], old = before[i];
    const copy = old.transfer ? oldCopy(old) : null;
    if (!next.transfer) { if (copy) remove.add(copy.id); continue; }
    // Troca a cópia inteira, mas um efeito passivo que o jogador desligou (ou ligou) fica como ele deixou.
    const samePlace = copy && !!next.flags?.tormenta20?.onuse === !!old.flags?.tormenta20?.onuse;
    if (copy) remove.add(copy.id);
    add.push({ ...next, _id: undefined, origin: item.uuid, disabled: samePlace ? copy.disabled : next.disabled });
  }
  const created = r.created.map(e => ({ ...e, img: item.img }));
  add.push(...created.map(e => ({ ...e, origin: item.uuid })));
  if (r.touched.length) await item.updateEmbeddedDocuments('ActiveEffect', r.touched.map(i => r.effects[i]));
  if (created.length) await item.createEmbeddedDocuments('ActiveEffect', created);
  if (remove.size) await actor.deleteEmbeddedDocuments('ActiveEffect', [...remove]);
  if (add.length) await actor.createEmbeddedDocuments('ActiveEffect', add);
  await item.update({ ...systemUpdate(r), [`flags.${MODULE_ID}.${FLAG}`]: FIX_VERSION });
  return r.fix.text;
}

/** Raça com atributo errado: corrige o item e, se a ficha ficou com o valor errado, os atributos raciais. */
async function repairRace(item) {
  const actor = item.parent;
  const f = actor?.isOwner ? raceFix({ name: item.name, type: item.type, system: item.system, source: sourceOf(item) }) : null;
  if (!f) return null;
  await item.update(Object.fromEntries(Object.entries(f.to).map(([k, v]) => [`system.atributos.${k}`, v])));
  const racial = actor.system?.atributos ?? {};
  // Com "raças abertas" ou ajuste à mão, os raciais já não são os do compêndio: ficam como estão.
  if (!Object.entries(f.when).every(([k, v]) => Number(racial[k]?.racial) === v)) return null;
  await actor.update(Object.fromEntries(Object.entries(f.to).map(([k, v]) => [`system.atributos.${k}.racial`, v])));
  return f.text;
}

/** Confere os itens de uma ficha: [{ item, texto }]. */
export async function repairActor(actor) {
  const out = [];
  for (const item of [...(actor?.items ?? [])]) {
    if (item.type !== 'race' && !hasFix(item.name)) continue;
    const texto = item.type === 'race' ? await repairRace(item) : await repairItem(item);
    if (texto) out.push({ item: item.name, texto });
  }
  return out;
}

async function startup() {
  if (!isActiveGM()) return;
  const rows = [];
  for (const actor of game.actors ?? []) {
    try { for (const r of await repairActor(actor)) rows.push([`${actor.name}: ${r.item}`, r.texto]); }
    catch (error) { log(error); }
  }
  if (!rows.length) return;
  const html = `<p>Efeitos do compêndio do sistema que não batiam com o texto do livro:</p><dl class="t20tk-chat-rows">${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
  await ChatMessage.create({ whisper: [game.user.id], content: chatCard({ tool: 'poderes', title: 'Itens corrigidos', html }) });
}

let installed = false;
export function installDistincoes() {
  if (installed) return;
  installed = true;
  Hooks.on('preCreateItem', item => { try { onPreCreate(item); } catch (error) { log(error); } });
  // A raça grava os atributos na ficha ao entrar: a correção vem logo depois.
  Hooks.on('createItem', (item, _options, userId) => {
    if (item.type === 'race' && item.parent?.documentName === 'Actor' && userId === game.user?.id) repairRace(item).catch(log);
  });
  const run = () => { startup().catch(log); };
  if (game.ready) run();
  else Hooks.once('ready', run);
}
