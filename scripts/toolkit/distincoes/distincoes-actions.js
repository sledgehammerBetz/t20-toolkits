/**
 * Correções dos poderes de distinção do compêndio do sistema — ganchos no Foundry.
 * O poder é corrigido ao entrar na ficha; as fichas que já tinham o poder são conferidas uma vez pelo mestre, com um
 * cartão só para ele dizendo o que mudou. O compêndio do sistema não é alterado. Regras em distincoes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { chatCard } from '../ui/chat.js';
import { escapeHtml, fold } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { FIX_VERSION, fixFor, fixPower } from './distincoes-rules.js';

const FLAG = 'distincaoCorrigida';
const log = error => console.error('[T20 Toolkit] Distinções:', error);
const sourceOf = item => item?._stats?.compendiumSource ?? item?.flags?.core?.sourceId ?? '';
const dataOf = item => ({ name: item.name, type: item.type, system: item.system, source: sourceOf(item), effects: item.effects.map(e => e.toObject()) });
const done = item => Number(item.flags?.[MODULE_ID]?.[FLAG]) >= FIX_VERSION;
const systemUpdate = s => (s ? Object.fromEntries(Object.entries(s).map(([k, v]) => [`system.ativacao.${k}`, v])) : {});

/** Corrige os dados antes de o item ser criado (roda só no cliente que cria). */
function onPreCreate(item) {
  if (item.parent?.documentName !== 'Actor' || done(item)) return;
  const r = fixPower(dataOf(item));
  if (!r) return;
  const created = r.created.map(e => ({ ...e, _id: foundry.utils.randomID(), img: item.img }));
  item.updateSource({ ...systemUpdate(r.system), effects: [...r.effects, ...created], [`flags.${MODULE_ID}.${FLAG}`]: FIX_VERSION });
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
  await item.update({ ...systemUpdate(r.system), [`flags.${MODULE_ID}.${FLAG}`]: FIX_VERSION });
  return r.fix.text;
}

/** Confere os poderes de distinção de uma ficha: [{ item, texto }]. */
export async function repairActor(actor) {
  const out = [];
  for (const item of [...(actor?.items ?? [])]) {
    if (item.type !== 'poder' || item.system?.tipo !== 'distincao') continue;
    const texto = await repairItem(item);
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
  const html = `<p>Efeitos do compêndio do sistema que não batiam com o texto do poder:</p><dl class="t20tk-chat-rows">${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
  await ChatMessage.create({ whisper: [game.user.id], content: chatCard({ tool: 'poderes', title: 'Distinções corrigidas', html }) });
}

let installed = false;
export function installDistincoes() {
  if (installed) return;
  installed = true;
  Hooks.on('preCreateItem', item => { try { onPreCreate(item); } catch (error) { log(error); } });
  const run = () => { startup().catch(log); };
  if (game.ready) run();
  else Hooks.once('ready', run);
}
