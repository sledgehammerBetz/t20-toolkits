/**
 * Grupo — dados e ações: membros (os personagens da pasta do grupo, pasta.js; sem pasta, a setting de mundo `grupo`), estoque comum (um ator "simple" do sistema que todos
 * os jogadores controlam), moedas e itens entre ficha e estoque, divisão do dinheiro e o tesouro por ND.
 *
 * Mestre: descanso do grupo inteiro (a janela de descanso do sistema, com os membros) e pedido de teste de perícia
 * (cartão no chat com um botão por personagem e a janela na tela de cada jogador, em teste-pedido.js). Transferência de itens e moedas
 * entre dois membros: direta, ou com aceite de quem recebe (cartão no chat com Aceitar e Recusar) se o mestre ligar.
 * O mestre também escolhe quanto cada jogador vê de PV e PM dos colegas (`vitals`).
 *
 * Quem mexe no estoque é o próprio jogador (o estoque é dele também). Se o mestre tirou a permissão, ou quando a ação
 * mexe na ficha de outro jogador (dividir o dinheiro), o pedido vai para o mestre pelo socket (core/socket.js).
 */
import { MODULE_ID } from '../../constants.js';
import { num, serialQueue } from '../core/util.js';
import { fold, actorClasses, actorLevel, escapeHtml, hasPower } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { coinsOf, totalTC, formatTC, payCoins, addCoins } from '../core/wallet.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { postCard, chatCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { installTestRequests, requestTest as requestTestCore, rollRequestedTest, requestOf, sendPrompts, recordResult } from './teste-pedido.js';
import { PHYSICAL_TYPES } from '../loja/loja-rules.js';
import { normalizeBonds, setBond } from './lacos-rules.js';
import { normalizeVitals, needsAcceptance, normalizeOffer, offerRights } from './entrega-rules.js';
import { registerTreasureBooksSetting } from './tesouro-livros.js';
import { groupFolder, folderMemberIds, inGroupFolder } from './pasta.js';
import { grantTemp } from '../core/temporarios.js';
import { installTreasureSteps } from './tesouro-passo.js';
import { rollTreasure as rollTreasureRules, finalEntries, treasureTotals, KINDS } from './tesouro-rules.js';

export const SETTING = 'grupo';
export const TABLES_PACK = 'tormenta20.tabelas-de-tesouro';
const DEFAULT = Object.freeze({ name: 'Grupo', members: [], stashId: null, vitals: 'all', confirmGive: false });

const refresh = () => { for (const app of foundry.applications.instances.values()) if (app.id === 't20tk-grupo' && app.rendered) app.render(); };

export function registerGrupoSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Grupo', hint: 'Membros e estoque do grupo (janela Grupo do Toolkit).',
    scope: 'world', config: false, type: Object, default: {},
    onChange: () => refresh()
  });
  Hooks.on('t20Toolkit.groupChanged', () => refresh());
  registerGmAction('grupo.split', (payload, user) => splitCoins({ user }));
  registerGmAction('grupo.stash', (payload, user) => queued(BAG, () => stashOp(payload, user)));
  registerGmAction('grupo.transfer', (payload, user) => queued(BAG, () => transferOp(payload, user)));
  registerGmAction('grupo.offer', (payload, user) => queued(BAG, () => resolveOffer(payload, user)));
  Hooks.on('t20Toolkit.nightRest', p => { familiarComfort(p).catch(error => console.error('[T20 Toolkit] Conforto Familiar:', error)); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorateOffer(message, html); } catch (error) { console.error('[T20 Toolkit] Grupo:', error); } });
  installTestRequests();
  registerTreasureBooksSetting();
  installTreasureSteps();
}

export function normalizeGroup(raw = {}) {
  const g = raw && typeof raw === 'object' ? raw : {};
  return {
    name: String(g.name ?? DEFAULT.name).trim() || DEFAULT.name,
    members: [...new Set((Array.isArray(g.members) ? g.members : []).filter(id => typeof id === 'string' && id))],
    stashId: typeof g.stashId === 'string' && g.stashId ? g.stashId : null,
    vitals: normalizeVitals(g.vitals),
    confirmGive: !!g.confirmGive
  };
}

const savedGroup = () => { try { return normalizeGroup(game.settings.get(MODULE_ID, SETTING)); } catch { return normalizeGroup(); } };
/** O grupo. Com uma pasta ligada, os membros são os personagens dela. */
export const getGroup = () => {
  const group = savedGroup(), folder = groupFolder();
  return folder ? { ...group, members: folderMemberIds(folder) } : group;
};
/** Guarda os membros na configuração, sem mexer na pasta (ao desligar a pasta). */
export const saveMembers = members => game.settings.set(MODULE_ID, SETTING, normalizeGroup({ ...savedGroup(), members }));
export async function setGroup(patch) {
  if (!game.user?.isGM) throw new Error('Só o mestre muda o grupo.');
  const folder = groupFolder();
  if (folder && patch.members) {
    // Membro é quem está na pasta: entrar e sair do grupo move a ficha. Quem sai vai para onde a pasta está.
    const now = folderMemberIds(folder), next = normalizeGroup(patch).members;
    const moves = [
      ...next.filter(id => !now.includes(id) && game.actors.get(id)).map(id => ({ _id: id, folder: folder.id })),
      ...now.filter(id => !next.includes(id)).map(id => ({ _id: id, folder: folder.folder?.id ?? null }))
    ];
    if (moves.length) await Actor.implementation.updateDocuments(moves);
  }
  return game.settings.set(MODULE_ID, SETTING, normalizeGroup({ ...savedGroup(), ...patch }));
}

export const groupMembers = (group = getGroup()) => group.members.map(id => game.actors.get(id)).filter(Boolean);
export const getStash = (group = getGroup()) => (group.stashId ? game.actors.get(group.stashId) ?? null : null);
export const isMember = (actor, group = getGroup()) => !!actor && group.members.includes(actor.id);

export async function addMember(actor) {
  if (!actor || actor.type !== 'character') throw new Error('Só personagens entram no grupo.');
  const g = getGroup();
  if (!g.members.includes(actor.id)) await setGroup({ members: [...g.members, actor.id] });
}
export async function removeMember(actorId) { const g = getGroup(); await setGroup({ members: g.members.filter(id => id !== actorId) }); }

/** Personagens dos jogadores (o personagem atribuído de cada usuário que não é mestre). */
export const playerCharacters = () => [...new Set(game.users.filter(u => !u.isGM && u.character).map(u => u.character))].filter(a => a?.type === 'character');

/** Mestre: cria o estoque (ator "simple" que todos controlam) e guarda no grupo. */
export async function createStash({ name = null } = {}) {
  if (!game.user?.isGM) throw new Error('Só o mestre cria o estoque.');
  const g = getGroup();
  const existing = getStash(g);
  if (existing) return existing;
  const stash = await Actor.create({
    name: name ?? `Estoque — ${g.name}`, type: 'simple', img: 'icons/svg/chest.svg',
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    flags: { [MODULE_ID]: { stash: true } }, ...inGroupFolder()
  });
  await setGroup({ stashId: stash.id });
  return stash;
}

/* ---------- resumo dos membros ---------- */

/** Cartão de um membro: { id, name, img, level, classes, pv, pm, defesa, coins, money, top }. */
export function memberCard(actor) {
  const a = actor?.system?.attributes ?? {};
  const skills = sheetSkills(actor);
  const coins = coinsOf(actor);
  return {
    id: actor.id, name: actor.name, img: actor.img, level: actorLevel(actor),
    classes: actorClasses(actor).map(c => `${c.name} ${c.level}`).join(' / '),
    race: [...actor.items].find(i => i.type === 'race')?.name ?? '',
    pv: { value: num(a.pv?.value), max: num(a.pv?.max) }, pm: { value: num(a.pm?.value), max: num(a.pm?.max) },
    defesa: num(a.defesa?.value), coins, money: totalTC(coins),
    top: [...skills].sort((x, y) => y.value - x.value || x.label.localeCompare(y.label, 'pt-BR')).slice(0, 4),
    owner: actor.isOwner
  };
}

/**
 * Perícias do grupo (estilo pf2e): para cada perícia, o valor de cada membro e quem é o melhor.
 * Devolve [{ key, label, values: [{ id, value, trained }], best: { id, value } }].
 */
export function skillTable(actors) {
  const rows = new Map();
  actors.forEach(actor => {
    for (const s of sheetSkills(actor)) {
      const row = rows.get(s.key) ?? { key: s.key, label: s.label, values: [] };
      row.values.push({ id: actor.id, value: s.value, trained: s.trained });
      rows.set(s.key, row);
    }
  });
  return [...rows.values()].map(r => {
    const best = r.values.reduce((b, v) => (!b || v.value > b.value ? v : b), null);
    return { ...r, best: best ? { id: best.id, value: best.value } : null };
  }).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

/** Nível médio do grupo (arredondado), para a Tabela 8-6. */
export const groupLevel = actors => (actors.length ? Math.max(1, Math.round(actors.reduce((s, a) => s + actorLevel(a), 0) / actors.length)) : 0);

/* ---------- estoque: moedas e itens ---------- */

// Uma entrega por vez: duas juntas leriam o mesmo saldo (ou o mesmo item) e dinheiro sumiria ou dobraria.
const queued = serialQueue();
const BAG = 'bens';

const coinUpdate = c => ({ 'system.dinheiro.tc': c.tc, 'system.dinheiro.tp': c.tp, 'system.dinheiro.to': c.to });

/** Item igual já na ficha para empilhar: consumíveis e tesouros com o mesmo nome, sem marcas do Toolkit. */
const stackTarget = (actor, data) => (['consumivel', 'tesouro'].includes(data.type)
  ? [...actor.items].find(i => i.type === data.type && i.name === data.name && !i.flags?.[MODULE_ID]?.crafted && !i.flags?.[MODULE_ID]?.tesouro) ?? null
  : null);

async function giveItems(actor, list) {
  const create = [];
  for (const data of list) {
    const existing = stackTarget(actor, data);
    if (existing) await existing.update({ 'system.qtd': num(existing.system?.qtd) + Math.max(1, num(data.system?.qtd)) });
    else create.push(data);
  }
  return create.length ? actor.createEmbeddedDocuments('Item', create) : [];
}

/** Tira `qty` unidades de um item (ou o item inteiro) da ficha e devolve os dados da parte tirada. */
async function takeItem(actor, itemId, qty = null) {
  const item = actor.items.get(itemId);
  if (!item) throw new Error('Item não encontrado.');
  const have = Math.max(1, num(item.system?.qtd) || 1);
  const n = qty === null ? have : Math.min(have, Math.max(1, Math.floor(num(qty))));
  const data = item.toObject();
  delete data._id;
  data.system.qtd = n;
  if (data.system.equipado !== undefined) data.system.equipado = false;
  if (n < have) await item.update({ 'system.qtd': have - n });
  else await item.delete();
  return data;
}

/** Operações no estoque. Feitas aqui mesmo por quem controla o estoque; o mestre executa as dos outros. */
async function stashOp({ op, actorId = null, itemId = null, qty = null, tc = 0, items = [] }, user = game.user) {
  const stash = getStash();
  if (!stash) throw new Error('O grupo ainda não tem estoque.');
  const actor = actorId ? game.actors.get(actorId) : null;
  if (actorId && !actor) throw new Error('Personagem não encontrado.');
  if (actor && !user.isGM && !actor.testUserPermission(user, 'OWNER')) throw new Error('Sem permissão nessa ficha.');
  if (!user.isGM && !groupMembers().some(m => m.testUserPermission(user, 'OWNER'))) throw new Error('Só membros do grupo mexem no estoque.');
  switch (op) {
    case 'deposit': {          // moedas da ficha → estoque
      const next = payCoins(coinsOf(actor), tc);
      if (!next) throw new Error(`${actor.name} não tem ${formatTC(tc)}.`);
      await actor.update(coinUpdate(next));
      await stash.update(coinUpdate(addCoins(coinsOf(stash), tc)));
      return { ok: true };
    }
    case 'withdraw': {         // moedas do estoque → ficha
      const next = payCoins(coinsOf(stash), tc);
      if (!next) throw new Error(`O estoque não tem ${formatTC(tc)}.`);
      await stash.update(coinUpdate(next));
      await actor.update(coinUpdate(addCoins(coinsOf(actor), tc)));
      return { ok: true };
    }
    case 'store': {            // item da ficha → estoque
      const data = await takeItem(actor, itemId, qty);
      await giveItems(stash, [data]);
      return { ok: true, name: data.name };
    }
    case 'take': {             // item do estoque → ficha
      const data = await takeItem(stash, itemId, qty);
      await giveItems(actor, [data]);
      return { ok: true, name: data.name };
    }
    case 'add': {              // tesouro → estoque
      if (tc > 0) await stash.update(coinUpdate(addCoins(coinsOf(stash), tc)));
      const created = await giveItems(stash, items);
      await applyUpgradeEffects(created);
      return { ok: true, count: items.length };
    }
    default: throw new Error(`Operação desconhecida: ${op}`);
  }
}

/** Executa no estoque: direto se este usuário controla o estoque e a ficha envolvida, senão pelo mestre. */
export async function stash(payload) {
  const s = getStash();
  if (!s) throw new Error('O grupo ainda não tem estoque.');
  const actor = payload.actorId ? game.actors.get(payload.actorId) : null;
  const local = s.isOwner && (!actor || actor.isOwner);
  return local ? queued(BAG, () => stashOp(payload, game.user)) : gmCall('grupo.stash', payload);
}

/**
 * Divide o dinheiro do estoque em partes iguais entre os membros (em TC). O que não dividir fica no estoque.
 * Mexe em fichas de outros jogadores: só o mestre executa (os jogadores pedem com `requestSplit`).
 */
export const splitCoins = ({ user = game.user } = {}) => queued(BAG, () => splitNow(user));
async function splitNow(user) {
  const g = getGroup();
  const s = getStash(g);
  const members = groupMembers(g);
  if (!s || !members.length) throw new Error('O grupo precisa de estoque e membros.');
  if (!user.isGM && !members.some(m => m.testUserPermission(user, 'OWNER'))) throw new Error('Só membros do grupo dividem o dinheiro.');
  const total = totalTC(coinsOf(s));
  const share = Math.floor(total / members.length);
  if (share <= 0) return { share: 0, members: members.length, left: total };
  await s.update(coinUpdate(payCoins(coinsOf(s), share * members.length)));
  for (const m of members) await m.update(coinUpdate(addCoins(coinsOf(m), share)));
  await postCard(null, {
    tool: 'grupo', tone: 'success', title: 'Dinheiro dividido', subtitle: g.name,
    rows: [['Total', formatTC(total)], ['Para cada um', formatTC(share)], ['Ficou no estoque', formatTC(total - share * members.length)]],
    items: members.map(m => ({ name: m.name, img: m.img, note: `+${formatTC(share)}` }))
  });
  return { share, members: members.length, left: total - share * members.length };
}
export const requestSplit = () => gmCall('grupo.split', {});

/* ---------- transferência entre personagens ---------- */

/** Itens ou moedas de uma ficha para outra. Quem pede precisa controlar a ficha de origem. */
async function transferOp({ fromId, toId, itemId = null, qty = null, tc = 0 }, user = game.user) {
  const from = game.actors.get(fromId), to = game.actors.get(toId);
  if (!from || !to) throw new Error('Personagem não encontrado.');
  if (from === to) throw new Error('Escolha outro personagem.');
  if (!user.isGM && !from.testUserPermission(user, 'OWNER')) throw new Error(`Sem permissão na ficha de ${from.name}.`);
  if (itemId) {
    const data = await takeItem(from, itemId, qty);
    await giveItems(to, [data]);
    await postCard(from, { tool: 'grupo', tone: 'success', title: 'Item entregue', subtitle: `${from.name} → ${to.name}`, items: [{ name: data.name, img: data.img, note: `× ${data.system?.qtd ?? 1}` }] });
    return { ok: true, name: data.name };
  }
  const n = Math.floor(Number(tc) || 0);
  if (!(n > 0)) throw new Error('Informe quanto em T$.');
  const next = payCoins(coinsOf(from), n);
  if (!next) throw new Error(`${from.name} não tem ${formatTC(n)}.`);
  await from.update(coinUpdate(next));
  await to.update(coinUpdate(addCoins(coinsOf(to), n)));
  await postCard(from, { tool: 'grupo', tone: 'success', title: 'Dinheiro entregue', subtitle: `${from.name} → ${to.name}`, rows: [['Valor', formatTC(n)]] });
  return { ok: true, tc: n };
}

/** Jogadores (não mestres) donos da ficha. */
const playerOwners = actor => game.users.filter(u => !u.isGM && actor?.testUserPermission?.(u, 'OWNER'));

/**
 * Entrega direto se este usuário controla as duas fichas; senão o mestre executa. Com o aceite ligado no grupo e
 * outro jogador dono do destino, vira uma oferta no chat (nada sai da ficha até alguém aceitar).
 */
export async function transfer(payload) {
  const from = game.actors.get(payload.fromId), to = game.actors.get(payload.toId);
  const accept = needsAcceptance({
    confirm: getGroup().confirmGive, receivers: playerOwners(to).map(u => u.id), giver: game.user.id,
    stash: !!to?.getFlag?.(MODULE_ID, 'stash') || to?.id === getGroup().stashId
  });
  if (accept) return offerTransfer(payload);
  return from?.isOwner && to?.isOwner ? queued(BAG, () => transferOp(payload, game.user)) : gmCall('grupo.transfer', payload);
}

/* ---------- entrega com aceite ---------- */

const OFFER = 'offer';
export const offerOf = message => normalizeOffer(message?.flags?.[MODULE_ID]?.grupo?.[OFFER]);

/** Cartão de oferta, só para quem entrega, quem recebe e os mestres. */
export async function offerTransfer({ fromId, toId, itemId = null, qty = null, tc = 0 }) {
  const from = game.actors.get(fromId), to = game.actors.get(toId);
  if (!from || !to) throw new Error('Personagem não encontrado.');
  if (from === to) throw new Error('Escolha outro personagem.');
  if (!from.isOwner) throw new Error(`Sem permissão na ficha de ${from.name}.`);
  let label;
  if (itemId) {
    const item = from.items.get(itemId);
    if (!item) throw new Error('Item não encontrado.');
    const have = Math.max(1, num(item.system?.qtd) || 1);
    const n = qty === null ? have : Math.min(have, Math.max(1, Math.floor(num(qty))));
    label = `${item.name} × ${n}`;
    qty = n;
  } else {
    const n = Math.floor(Number(tc) || 0);
    if (!(n > 0)) throw new Error('Informe quanto em T$.');
    if (!payCoins(coinsOf(from), n)) throw new Error(`${from.name} não tem ${formatTC(n)}.`);
    label = formatTC(n);
    tc = n;
  }
  const offer = normalizeOffer({ fromId, toId, itemId, qty: itemId ? qty : null, tc: itemId ? 0 : tc, label, by: game.user.id, state: 'pending' });
  const whisper = [...new Set([game.user.id, ...playerOwners(to).map(u => u.id), ...game.users.filter(u => u.isGM).map(u => u.id)])];
  const html = '<div class="t20tk-mesa-undo" data-t20tk-offer></div>';
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: from }),
    content: chatCard({ tool: 'grupo', tone: 'info', title: 'Entrega para aceitar', subtitle: `${from.name} → ${to.name}`, rows: [['Oferta', label]], html }),
    whisper,
    flags: { [MODULE_ID]: { grupo: { [OFFER]: offer } } }
  });
  return { ok: true, pending: true, label };
}

/** Aceite ou recusa (o mestre executa: a entrega mexe nas duas fichas). */
async function resolveOffer({ messageId, accept = false }, user = game.user) {
  const message = game.messages.get(messageId);
  const offer = offerOf(message);
  if (!offer) throw new Error('Oferta não encontrada.');
  if (offer.state !== 'pending') throw new Error('Esta oferta já foi resolvida.');
  const to = game.actors.get(offer.toId);
  const rights = offerRights(offer, { userId: user.id, isGM: user.isGM, ownsTarget: !!to?.testUserPermission?.(user, 'OWNER') });
  if (accept ? !rights.accept : !rights.decline) throw new Error('Você não pode resolver esta oferta.');
  if (accept) {
    const giver = game.users.get(offer.by) ?? user;
    await transferOp({ fromId: offer.fromId, toId: offer.toId, itemId: offer.itemId, qty: offer.qty, tc: offer.tc }, giver);
  }
  await message.update({ [`flags.${MODULE_ID}.grupo.${OFFER}.state`]: accept ? 'accepted' : 'declined', [`flags.${MODULE_ID}.grupo.${OFFER}.doneBy`]: user.name });
  return { ok: true, state: accept ? 'accepted' : 'declined' };
}

/** Aceitar ou recusar uma oferta pelo cartão (ou por macro). */
export const answerOffer = (messageId, accept) => gmCall('grupo.offer', { messageId, accept: !!accept });

function decorateOffer(message, html) {
  const offer = offerOf(message);
  const box = offer && html?.querySelector?.('[data-t20tk-offer]');
  if (!box) return;
  const to = game.actors.get(offer.toId);
  if (offer.state !== 'pending') {
    const text = offer.state === 'accepted' ? `Aceita por ${offer.doneBy ?? '—'}` : `Recusada por ${offer.doneBy ?? '—'}`;
    box.replaceChildren(Object.assign(document.createElement('span'), { className: 't20tk-mesa-done', textContent: text }));
    return;
  }
  const rights = offerRights(offer, { userId: game.user.id, isGM: game.user.isGM, ownsTarget: !!to?.isOwner });
  const button = (accept, label, icon) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', innerHTML: `<i class="fa-solid ${icon}" inert></i> ${label}` });
    b.dataset.t20tkOffer = accept ? 'accept' : 'decline';
    b.addEventListener('click', async ev => {
      ev.preventDefault();
      box.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try { await answerOffer(message.id, accept); }
      catch (error) { ui.notifications.error(`Grupo: ${error.message}`); box.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
    });
    return b;
  };
  const parts = [];
  if (rights.decline) parts.push(button(false, game.user.id === offer.by && !rights.accept ? 'Cancelar' : 'Recusar', 'fa-xmark'));
  if (rights.accept) parts.push(button(true, 'Aceitar', 'fa-check'));
  if (!parts.length) parts.push(Object.assign(document.createElement('span'), { className: 't20tk-mesa-done', textContent: 'Esperando o aceite' }));
  box.replaceChildren(...parts);
}

/* ---------- mestre: descanso e pedido de teste ---------- */

/** Descanso do grupo: a janela de descanso do sistema com todos os membros (condição, extras, cuidados). */
export async function restGroup(members = groupMembers()) {
  if (!game.user?.isGM) throw new Error('Só o mestre faz o descanso do grupo.');
  if (!members.length) throw new Error('O grupo não tem membros.');
  const Dialog = globalThis.tormenta20?.applications?.RestConfigDialog;
  if (!Dialog) throw new Error('A janela de descanso do Tormenta20 não está disponível.');
  return Dialog.create(members);
}

/** Perícias que algum membro tem: [{ key, label }], em ordem alfabética. */
export function groupSkills(members = groupMembers()) {
  const out = new Map();
  for (const m of members) for (const sk of sheetSkills(m)) if (!out.has(sk.key)) out.set(sk.key, sk.label);
  return [...out].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

/** Pedido de teste com o nome do grupo no cartão (o resto em teste-pedido.js). */
export const requestTest = (opts = {}) => requestTestCore({ speaker: getGroup().name, ...opts });
export { rollRequestedTest, requestOf, sendPrompts, recordResult };

/* ---------- tesouro ---------- */

let index = null;
/**
 * Itens físicos de todos os compêndios de Item (com ou sem preço): { byUuid, byName } com o do sistema primeiro.
 * Refeito quando o índice comum muda ("Recarregar compêndios").
 */
async function itemIndex() {
  const { getCompendiumIndex } = await import('../core/spell-index.js');
  const src = getCompendiumIndex();
  if (index?.src === src) return index;
  const byUuid = new Map(), byName = new Map();
  for (const { pack, entries } of await src) {
    const core = pack.collection.startsWith('tormenta20.');
    for (const e of entries) {
      if (!PHYSICAL_TYPES.includes(e.type)) continue;
      const row = { uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, img: e.img, price: num(e.system?.preco), type: e.type, tipo: e.system?.tipo ?? '', core };
      byUuid.set(row.uuid, row);
      const k = fold(e.name);
      if (!byName.has(k) || (core && !byName.get(k).core)) byName.set(k, row);
    }
  }
  index = { src, byUuid, byName };
  return index;
}

/** Item dos compêndios pelo nome (o do sistema primeiro) ou pelo uuid. */
export async function lookupItem(name, { uuid = null } = {}) {
  const { byUuid, byName } = await itemIndex();
  if (uuid) {
    const hit = byUuid.get(uuid);
    if (hit) return hit;
    const doc = await fromUuid(uuid);
    return doc ? { uuid, name: doc.name, img: doc.img, price: num(doc.system?.preco), type: doc.type, tipo: doc.system?.tipo ?? '' } : null;
  }
  return byName.get(fold(name)) ?? null;
}

const tableCache = new Map();
/** Sorteio numa tabela do compêndio de tesouro do sistema: { d, uuid?, name?, text? }. */
export async function drawSystemTable(name, bonus = 0, roll = null) {
  let table = tableCache.get(name);
  if (!table) {
    const pack = game.packs.get(TABLES_PACK);
    if (!pack) throw new Error('Compêndio de tabelas de tesouro do sistema não encontrado.');
    const entry = (await pack.getIndex()).find(e => e.name === name);
    if (!entry) throw new Error(`Tabela "${name}" não encontrada.`);
    table = await pack.getDocument(entry._id);
    tableCache.set(name, table);
  }
  const results = [...table.results];
  const max = Math.max(...results.map(r => r.range?.[1] ?? 0));
  const total = roll ? await roll(`1d${max}`, name) : (await new Roll(`1d${max}`).evaluate()).total;
  const d = Math.min(max, total + (Number(bonus) || 0));
  const hits = results.filter(r => d >= r.range[0] && d <= r.range[1]);
  const doc = hits.find(r => r.type === 'document' && r.documentUuid);
  if (doc) return { d, uuid: doc.documentUuid, name: doc.name };
  const text = hits[0];
  return { d, text: foundry.utils.getProperty(text ?? {}, 'description') || text?.name || text?.text || '' };
}

/**
 * Dependências reais do tesouro: rolagens do Foundry, compêndios e tabelas do sistema.
 * `roll(formula, label)` troca quem rola (o passo a passo, tesouro-passo.js); `extras` = itens dos livros ligados.
 */
export const treasureDeps = ({ roll = null, extras = null } = {}) => {
  const r = roll ?? (async f => (await new Roll(String(f)).evaluate()).total);
  return {
    roll: r,
    lookup: (name, o) => lookupItem(name, o),
    draw: (table, bonus) => drawSystemTable(table, bonus, roll),
    ...(extras ? { extras } : {})
  };
};

/** Membros com um poder de grupo (Heróis de Arton p. 92). Só conta com dois ou mais: sozinho, o poder não tem efeito. */
export function withGroupPower(name) {
  const have = groupMembers().filter(a => a.type === 'character' && hasPower(a, name));
  return have.length > 1 ? have : [];
}

/** Conforto Familiar (p. 93): cada aliado com o poder dá 3 PV e 1 PM temporários por patamar a quem dormiu perto dele. */
async function familiarComfort({ actor }) {
  const have = withGroupPower('Conforto Familiar');
  if (!have.some(a => a.id === actor?.id)) return;
  const n = have.length - 1, level = actorLevel(actor), tier = level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  const got = await grantTemp(actor, { id: 'conforto-familiar', nome: 'Conforto Familiar', pv: 3 * n * tier, pm: n * tier, expira: 'dia' });
  if (got.pv || got.pm) await postCard(actor, { tool: 'grupo', title: 'Conforto Familiar', subtitle: actor.name, rows: [['PV temporários', `+${got.pv}`], ['PM temporários', `+${got.pm}`]], note: `${n} aliado${n > 1 ? 's' : ''} com o poder. Se algum dormiu longe, ajuste.` });
}

/** Armas e Espólios: escolhe entre os dois resultados de uma coluna. Fechar a janela fica com o primeiro. */
async function chooseColumn(column, pair) {
  const pick = await toolkitDialog().wait({
    window: { title: 'Armas e Espólios' },
    content: `<p>Coluna <b>${column === 'dinheiro' ? 'Dinheiro' : 'Itens'}</b>: escolha um dos dois resultados.</p>`,
    buttons: pair.map((x, i) => ({ action: String(i), label: `${x.text} (d% ${x.d})`, default: i === 0, callback: () => i })), rejectClose: false
  });
  return Number(pick) || 0;
}

/** Sucateiro de Batalhas (Atlas de Arton p. 478): rolar a coluna de novo? */
async function askAgain(column, r) {
  return !!await toolkitDialog().confirm({
    window: { title: 'Sucateiro de Batalhas' },
    content: `<p>Coluna <b>${column === 'dinheiro' ? 'Dinheiro' : 'Itens'}</b>: ${r.text} (d% ${r.d}).</p><p>Rolar de novo? Vale o segundo resultado.</p>`, rejectClose: false
  });
}

/**
 * Rola o tesouro. Sem `deps` (uso normal), soma o bônus da Sala do Tesouro de uma base onde algum membro mora
 * (Heróis de Arton, p. 249: +5% em todo d% de tesouro aleatório, no máximo 100) e +5% por personagem com o poder de
 * grupo Dinheiro Atrai Dinheiro (p. 94). `bonus` força outro valor.
 */
export async function rollTreasure({ nd, kind = 'padrao', count = 1, bonus = null, homebrew = null, roll = null, books = null }, deps = null) {
  const auto = !deps;
  if (homebrew === null) {
    try { homebrew = (await import('../homebrew/homebrew-actions.js')).treasuresForNd(nd); } catch (e) { console.warn('[T20 Toolkit] Homebrew:', e); homebrew = []; }
  }
  if (!deps) {
    let extras = null;
    try {
      const { treasureExtras, getBooks } = await import('./tesouro-livros.js');
      const { tableItemNames } = await import('./tesouro-rules.js');
      const b = books ?? getBooks();
      if (Object.values(b).some(Boolean)) extras = await treasureExtras(b, { coreNames: tableItemNames() });
    } catch (e) { console.warn('[T20 Toolkit] Livros do tesouro:', e); }
    deps = treasureDeps({ roll, extras });
  }
  let b = Number(bonus) || 0;
  if (bonus === null && auto) {
    try { b = (await import('../bases/bases-actions.js')).groupTreasureBonus(); } catch (e) { console.warn('[T20 Toolkit] Bases:', e); b = 0; }
  }
  const luck = bonus === null && auto ? withGroupPower('Dinheiro Atrai Dinheiro').length * 5 : 0;
  b += luck;
  // Guia de Deuses Menores p. 17 e 19: um personagem do grupo com o poder basta.
  const has = name => bonus === null && auto && groupMembers().some(a => a.type === 'character' && hasPower(a, name));
  if (has('Armas e Espólios')) deps = { ...deps, choose: chooseColumn };
  if (has('Sucateiro de Batalhas')) deps = { ...deps, again: askAgain };
  if (has('Toque de Esmeralda')) deps = { ...deps, wealthTwice: true };
  const d = b ? { ...deps, roll: async (f, label) => { const v = await deps.roll(f, label); return f === '1d100' ? Math.min(100, v + b) : v; } } : deps;
  const result = await rollTreasureRules({ nd, kind, count, homebrew }, d);
  if (b) Object.assign(result, { bonus: b, luck });
  return result;
}

const KIND_LABEL = Object.fromEntries(KINDS.map(k => [k.id, k.label]));

/** Texto de uma entrada do tesouro (cartão de chat e janela). */
export function entryLabel(e) {
  if (!e) return '';
  if (e.kind === 'coins') return `${e.amount.toLocaleString('pt-BR')} ${e.currency}`;
  if (e.kind === 'riqueza') return `Riqueza ${e.tier === 'media' ? 'média' : e.tier} de ${formatTC(e.value * 10)}`;
  if (e.kind === 'choice') return e.options.map(entryLabel).join(' ou ');
  if (e.kind === 'proprio') return `${e.name}${e.value ? ` (${formatTC(e.value * 10)})` : ''}`;
  const extra = e.labels?.length ? ` (${e.labels.join(', ')})` : '';
  return `${e.superior ? `${e.name} superior` : e.name}${extra}${e.note ? ` — ${e.note}` : ''}`;
}

/** Posta o resultado no chat. */
export async function postTreasure(result, { actor = null } = {}) {
  const t = treasureTotals(result);
  return postCard(actor, {
    tool: 'grupo', tone: 'success', title: `Tesouro ND ${result.nd}`,
    subtitle: `${KIND_LABEL[result.kind] ?? ''}${result.count > 1 ? ` · ${result.count} criaturas` : ''}`,
    rows: [['Moedas', formatTC(t.coinsTC)], ['Riquezas', t.riquezas ? formatTC(t.riquezas * 10) : ''], ['Itens', t.items ? String(t.items) : '']],
    items: result.rolls.filter(r => r.entries.length).map(r => ({
      name: `${r.column === 'dinheiro' ? 'Dinheiro' : 'Itens'} (d% ${r.d}): ${r.text}`,
      note: r.entries.map(entryLabel).join('; ')
    })),
    note: `${result.rolls.every(r => !r.entries.length) ? 'Nada de valor.' : 'Tabela 8-1 (Tormenta20 JdA, p. 328).'}${result.bonus ? ` +${result.bonus}% nos d% (${[result.bonus > (result.luck ?? 0) && 'Sala do Tesouro', result.luck && 'Dinheiro Atrai Dinheiro'].filter(Boolean).join(' e ')}).` : ''}`
  });
}

/** Dados de item da ficha a partir de uma entrada do tesouro (melhorias e encantos gravados no item). */
export async function entryItemData(e) {
  if (e.kind === 'riqueza') {
    return {
      name: `Riqueza ${e.tier === 'media' ? 'média' : e.tier} (${formatTC(e.value * 10)})`, type: 'tesouro', img: 'icons/svg/item-bag.svg',
      system: { preco: e.value, qtd: 1, description: { value: `<p>Riqueza (Tabela 8-2, Tormenta20 JdA p. 330). Exemplos: ${e.examples}.</p>` } },
      flags: { [MODULE_ID]: { tesouro: { riqueza: e.tier } } }
    };
  }
  if (e.kind === 'proprio') {
    return {
      name: e.name, type: 'tesouro', img: 'icons/svg/item-bag.svg',
      system: { preco: e.value, qtd: 1, description: { value: `<p>${escapeHtml(e.note || 'Tesouro do mestre.')}</p><p><em>Homebrew do mestre</em></p>` } },
      flags: { [MODULE_ID]: { tesouro: { homebrew: e.homebrew ?? null } } }
    };
  }
  if (e.kind !== 'item') return null;
  const doc = await fromUuid(e.uuid);
  if (!doc) return null;
  const data = game.items.fromCompendium(doc);
  delete data._id;
  if (e.labels?.length) data.name = `${e.superior ? `${doc.name} superior` : doc.name} (${e.labels.join(', ')})`;
  if (e.priceAdd) data.system.preco = num(data.system?.preco) + e.priceAdd;
  if (data.system?.upgrades) {
    for (const [k, v] of Object.entries(e.upgrades ?? {})) data.system.upgrades[k] = v;
    (e.enchantments ?? []).slice(0, 3).forEach((label, i) => { const key = enchantKey(data, label); if (key) data.system.upgrades[`encanto${i + 1}`] = key; });
  }
  if (e.superior || e.magic) foundry.utils.setProperty(data, `flags.${MODULE_ID}.tesouro`, { superior: e.superior ?? 0, magic: e.magic ?? null, labels: e.labels ?? [] });
  return data;
}

/** Chave do encanto no sistema (CONFIG.T20.weaponEnchantments etc.) pelo nome traduzido. */
export function enchantKey(data, label) {
  const T20 = globalThis.CONFIG?.T20 ?? {};
  const list = data.type === 'arma' || data.system?.tipo === 'ammo' ? T20.weaponEnchantments
    : data.system?.tipo === 'escudo' ? { ...T20.armorEnchantments, ...T20.shieldEnchantments } : T20.armorEnchantments;
  const want = fold(label);
  for (const [key, i18n] of Object.entries(list ?? {})) if (fold(game.i18n.localize(i18n)) === want) return key;
  return null;
}

/** Efeitos das melhorias, como a ficha do item do sistema faz quando se escolhe a melhoria. */
function availableUpgrades(item) {
  const U = globalThis.CONFIG?.T20?.upgrades;
  if (!U) return {};
  const tipo = item.system?.tipo;
  const base = { ...U.general };
  if (item.type === 'arma') return { ...base, ...U.weapon };
  if (tipo === 'ammo') return { ...base, ...U.ammo };
  if (tipo === 'esoterico') return { ...base, ...U.esoteric };
  if (['traje', 'ferramenta'].includes(tipo)) return { ...base, ...U.tools };
  return { ...base, ...U.armor?.general, ...U.armor?.[tipo] };
}

export async function applyUpgradeEffects(items) {
  for (const item of items ?? []) {
    if (!item?.flags?.[MODULE_ID]?.tesouro?.superior || !item.system?.upgrades || item.system.enableAutoUpgrades === false) continue;
    const available = availableUpgrades(item);
    const effects = [];
    for (const k of ['melhoria1', 'melhoria2', 'melhoria3', 'melhoria4']) {
      const def = available[item.system.upgrades[k]];
      if (!def?.changes) continue;
      const tf = def.flags?.tormenta20 ?? {};
      effects.push({
        ...foundry.utils.deepClone(def), name: game.i18n.localize(def.name), description: game.i18n.localize(def.description ?? ''),
        img: item.img, origin: item.uuid,
        flags: { ...def.flags, tormenta20: { ...tf, items: String(tf.items ?? '').split(';').map(s => s.trim()).filter(Boolean).map(s => game.i18n.localize(s)).join(';') } }
      });
    }
    if (!effects.length) continue;
    const transfer = effects.filter(e => e.transfer);
    if (transfer.length && item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', transfer, { render: false });
    await item.createEmbeddedDocuments('ActiveEffect', effects, { render: false });
  }
}

/** Entrega o tesouro: no estoque do grupo (padrão) ou na ficha `actor`. */
export async function deliverTreasure(result, { actor = null } = {}) {
  const entries = finalEntries(result);
  const tc = entries.filter(e => e.kind === 'coins').reduce((s, e) => s + e.tc, 0);
  const items = (await Promise.all(entries.filter(e => ['item', 'riqueza', 'proprio'].includes(e.kind)).map(entryItemData))).filter(Boolean);
  if (actor) {
    if (!actor.isOwner) throw new Error('Sem permissão nessa ficha.');
    if (tc > 0) await actor.update(coinUpdate(addCoins(coinsOf(actor), tc)));
    const created = await giveItems(actor, items);
    await applyUpgradeEffects(created);
  } else await stash({ op: 'add', tc, items });
  const texts = entries.filter(e => e.kind === 'text').map(e => e.name);
  Hooks.callAll('t20Toolkit.treasure', { tc, items: items.length });
  return { tc, items: items.length, texts, target: actor?.name ?? getStash()?.name ?? 'estoque' };
}


/* ---------- laços (só narrativos) ---------- */

/** Laços que o personagem tem com os outros (`flags.t20-toolkit.lacos`). */
export const actorBonds = actor => normalizeBonds(actor?.getFlag?.(MODULE_ID, 'lacos'), actor?.id);

/** Muda o laço de `actor` com `toId` (sentimentos e nota). Só quem controla a ficha. */
export async function saveBond(actor, toId, patch) {
  if (!actor?.isOwner) throw new Error('Só quem controla a ficha muda os laços dela.');
  return actor.setFlag(MODULE_ID, 'lacos', setBond(actorBonds(actor), toId, patch, actor.id));
}
