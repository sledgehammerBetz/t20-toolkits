/**
 * Negócios — dados e ações no Foundry (Fim dos Tempos, p. 309–312).
 * Cada negócio é um ator, como as bases (core/actor-store.js); só o mestre grava, os jogadores pedem
 * pelo socket. Os benefícios dos ativos vão para o dono e o grupo pelo efeito "Estruturas" (core/structures.js),
 * que não soma com bases e domínios (vale o maior).
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, fold } from '../core/t20.js';
import { coinsOf, payCoins, addCoins, formatTC, toTC } from '../core/wallet.js';
import { registerGmAction, gmCall, isActiveGM } from '../core/socket.js';
import { registerStructureProvider, syncStructures, sumChanges } from '../core/structures.js';
import { actorStore } from '../core/actor-store.js';
import { postCard } from '../ui/chat.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import { rollSkill } from '../bases/bases-actions.js';
import {
  CREATE_COST, CREATE_DC, ativoOf, normalizeBusiness, canTakeAsset, freeSlots, levelUpCost, incomeOf, gambleOf,
  recruitIncome, businessBenefits, beneficiaries, has, withLog
} from './negocios-rules.js';

export const SETTING = 'negocios';

export function registerNegociosSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Negócios', hint: 'Negócios dos personagens (janela Negócios do Toolkit).',
    scope: 'world', config: false, type: Object, default: {}, onChange: () => refresh()
  });
  registerGmAction('negocios.op', ({ op, payload }, user) => runOp(op, payload, user));
}

/* ---------- leitura ---------- */

const refresh = () => { for (const app of foundry.applications.instances.values()) if (app.id?.startsWith?.('t20tk-negocios') && app.rendered) app.render(); };
let syncTimer = null;
const syncSoon = () => {
  if (!isActiveGM()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncBusinesses().catch(logError), 300);
};
const store = actorStore({
  flag: 'negocio', setting: SETTING, normalize: normalizeBusiness, img: 'icons/svg/item-bag.svg', label: 'Negócios',
  open: id => game.t20Toolkit.negocios.open({ id }),
  onChange: gone => {
    refresh();
    if (gone && isActiveGM()) syncBusinesses([gone.ownerId].filter(Boolean)).catch(logError);
    else syncSoon();
  }
});
const logError = e => console.error('[T20 Toolkit] Negócios:', e);

export const migrateBusinesses = store.migrate;
/** O ator do negócio (retrato, permissão, exportação). */
export const businessActor = store.actorOf;
/** Os que o usuário pode ver, pela permissão do ator; para o mestre, todos. */
export const getBusinesses = store.visible;
export const getBusiness = id => getBusinesses().find(b => b.id === id) ?? null;
const saveBusinesses = store.save;
async function patchBusiness(id, fn) {
  const list = getBusinesses();
  const i = list.findIndex(b => b.id === id);
  if (i < 0) throw new Error('Negócio não encontrado.');
  list[i] = normalizeBusiness(fn(structuredClone(list[i])) ?? list[i]);
  await saveBusinesses(list);
  return list[i];
}

/** Uma linha no diário do negócio (dinheiro que entrou ou saiu, nível, ativos). */
async function logBusiness(id, text, user) {
  if (!text) return null;
  return patchBusiness(id, x => withLog(x, text, { user: user?.name ?? '' }));
}
const tibText = v => formatTC(toTC(v));
const ativoName = id => ativoOf(id)?.name ?? id;

const memberIds = () => getGroup().members;
/** Negócios que valem para o personagem (dono ou membro do grupo com acesso). */
export const businessesFor = actor => getBusinesses().filter(b => beneficiaries(b, memberIds()).includes(actor?.id));
export const linkedBusiness = baseId => getBusinesses().find(b => b.baseId === baseId) ?? null;

/** Como o personagem aproveita os ativos (conjurador divino/arcano, patamar, Ofícios da ficha). */
export function whoOf(actor) {
  const spells = [...(actor?.items ?? [])].filter(i => i.type === 'magia').map(i => i.system?.tipo);
  const classes = [...(actor?.items ?? [])].filter(i => i.type === 'classe').map(i => fold(i.name));
  const crafting = key => globalThis.CONFIG?.T20?.pericias?.[key]?.crafting || /^ofi/.test(key);
  return {
    divine: spells.some(t => t === 'div' || t === 'uni') || classes.some(c => /clerigo|druida/.test(c)),
    arcane: spells.some(t => t === 'arc' || t === 'uni') || classes.some(c => /arcanista|bardo/.test(c)),
    level: actorLevel(actor) || 1,
    craftSkills: Object.keys(actor?.system?.pericias ?? {}).filter(crafting)
  };
}

export function businessStructure(b, actor) {
  const ben = businessBenefits(b, whoOf(actor));
  return { key: `negocio:${b.id}`, name: `Negócio: ${b.name}`, changes: sumChanges(ben.changes), sources: ben.sources };
}

registerStructureProvider('negocios', actor => businessesFor(actor).map(b => businessStructure(b, actor)));

/** Refaz o efeito "Estruturas" de quem pode receber o negócio (dono, grupo e quem já tinha). */
export async function syncBusinesses(extra = []) {
  const ids = new Set([...extra, ...memberIds(), ...getBusinesses().map(b => b.ownerId).filter(Boolean)]);
  await syncStructures([...ids]);
}

/* ---------- dinheiro ---------- */

const coinUpdate = c => ({ 'system.dinheiro.tc': c.tc, 'system.dinheiro.tp': c.tp, 'system.dinheiro.to': c.to });
export const walletOf = who => (who?.kind === 'stash' ? getStash() : who?.id ? game.actors.get(who.id) ?? null : null);

function checkWallet(actor, who, user) {
  if (!actor) throw new Error(who?.kind === 'stash' ? 'O grupo ainda não tem estoque.' : 'Escolha quem paga ou recebe.');
  if (user.isGM) return;
  if (who?.kind === 'stash') { if (!groupMembers().some(m => m.testUserPermission(user, 'OWNER'))) throw new Error('Só membros do grupo usam o estoque.'); }
  else if (!actor.testUserPermission(user, 'OWNER')) throw new Error(`Sem permissão em ${actor.name}.`);
}
export async function pay(who, tibares, user) {
  const tc = toTC(tibares);
  if (!(tc > 0)) return null;
  const a = walletOf(who);
  checkWallet(a, who, user);
  const next = payCoins(coinsOf(a), tc);
  if (!next) throw new Error(`${a.name} não tem ${formatTC(tc)}.`);
  await a.update(coinUpdate(next));
  return a.name;
}
export async function receive(who, tibares, user) {
  const a = walletOf(who);
  checkWallet(a, who, user);
  if (tibares > 0) await a.update(coinUpdate(addCoins(coinsOf(a), toTC(tibares))));
  return a.name;
}
export const canPay = (who, tibares) => !!walletOf(who) && !!payCoins(coinsOf(walletOf(who)), toTC(tibares));

/* ---------- ações ---------- */

const owns = (b, user) => user.isGM || !!game.actors.get(b.ownerId)?.testUserPermission(user, 'OWNER');
const mustOwn = (b, user) => { if (!owns(b, user)) throw new Error('Só o dono do negócio (ou o mestre) faz isso.'); };
const sinceFree = (free, user) => { if (free && !user.isGM) throw new Error('Só o mestre faz sem custo.'); };

const OPS = {
  /** Novo negócio de nível 1 com um ativo. `free` (mestre) e `baseId` (base Empreendimento) não pagam nem testam. */
  async create({ name, ownerId, asset, success = true, payer = null, free = false, baseId = null, draftId = null }, user) {
    if (draftId) store.draft(draftId);
    const owner = game.actors.get(ownerId);
    if (owner?.type !== 'character') throw new Error('Escolha o personagem dono do negócio.');
    if (!user.isGM && !owner.testUserPermission(user, 'OWNER')) throw new Error('Você só cria negócios para os seus personagens.');
    let viaBase = false;
    if (baseId) {
      const base = game.actors.get(baseId);
      if (base?.type !== 'bases' || !/empreendimento/i.test(fold(base.system?.tipo))) throw new Error('Só uma base do tipo Empreendimento conta como negócio.');
      if (linkedBusiness(baseId)) throw new Error('Essa base já é um negócio.');
      viaBase = true;
    }
    sinceFree(free, user);
    const draft = normalizeBusiness({ id: 'x', name, ownerId, level: 1, assets: [] });
    if (asset && !canTakeAsset(draft, asset).ok) throw new Error(canTakeAsset(draft, asset).reason);
    const cost = free || viaBase ? 0 : CREATE_COST;
    const paidBy = cost ? await pay(payer, cost, user) : null;
    if (!success && !viaBase) return { ok: false, cost, paidBy };
    const opened = viaBase ? 'Aberto a partir da base Empreendimento' : cost ? `Aberto por ${tibText(cost)}${paidBy ? ` (${paidBy})` : ''}` : 'Aberto pelo mestre';
    const b = normalizeBusiness(withLog({ id: foundry.utils.randomID(), name: name || (viaBase ? game.actors.get(baseId).name : ''), ownerId, level: 1, assets: asset ? [asset] : [], baseId },
      `${opened}${asset ? `, com ${ativoName(asset)}` : ''}.`, { user: user?.name ?? '' }));
    if (draftId) await store.found(draftId, b);
    else await saveBusinesses([...getBusinesses(), b]);
    await syncBusinesses([ownerId]);
    return { ok: true, cost, paidBy, id: b.id };
  },

  /** Sobe um nível e escolhe o novo ativo. */
  async levelUp({ id, asset = null, success = true, payer = null, free = false }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    mustOwn(b, user); sinceFree(free, user);
    const up = levelUpCost(b);
    if (!up) throw new Error('O negócio já está no nível 7.');
    if (asset && !canTakeAsset(b, asset, { level: up.level }).ok) throw new Error(canTakeAsset(b, asset, { level: up.level }).reason);
    const paidBy = free ? null : await pay(payer, up.cost, user);
    const spent = free ? '' : ` (${tibText(up.cost)}${paidBy ? `, ${paidBy}` : ''})`;
    if (!success) {
      await logBusiness(id, `Tentou subir para o nível ${up.level} e falhou no teste${spent}.`, user);
      return { ok: false, cost: free ? 0 : up.cost, paidBy };
    }
    const next = await patchBusiness(id, x => withLog({ ...x, level: up.level, assets: asset ? [...x.assets, asset] : x.assets },
      `Subiu para o nível ${up.level}${spent}${asset ? `; ativo novo: ${ativoName(asset)}` : ''}.`, { user: user?.name ?? '' }));
    await syncBusinesses();
    return { ok: true, cost: free ? 0 : up.cost, paidBy, level: next.level };
  },

  /** Escolhe um ativo para uma vaga livre (um por nível). */
  async addAsset({ id, asset }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    mustOwn(b, user);
    if (!freeSlots(b)) throw new Error('Sem vaga: suba o nível do negócio para ganhar outro ativo.');
    const check = canTakeAsset(b, asset);
    if (!check.ok) throw new Error(check.reason);
    await patchBusiness(id, x => withLog({ ...x, assets: [...x.assets, asset] }, `Ativo novo: ${ativoName(asset)}.`, { user: user?.name ?? '' }));
    await syncBusinesses();
    return { ok: true };
  },

  async removeAsset({ id, asset }, user) {
    if (!user.isGM) throw new Error('Só o mestre tira ativos.');
    await patchBusiness(id, x => withLog({ ...x, assets: x.assets.filter(a => a !== asset) }, `O mestre tirou o ativo ${ativoName(asset)}.`, { user: user?.name ?? '' }));
    await syncBusinesses();
    return { ok: true };
  },

  /** Escolhas: Propaganda (dipl/enga), Espionagem Industrial (ativo copiado). */
  async choice({ id, asset, value }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    mustOwn(b, user);
    await patchBusiness(id, x => ({ ...x, choices: { ...x.choices, [asset]: value || null } }));
    await syncBusinesses();
    return { ok: true };
  },

  /** Longe do negócio (sem acesso por um mês ou uma aventura inteira): perde os benefícios até voltar. */
  async away({ id, actorId, away = true }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    if (!user.isGM && !game.actors.get(actorId)?.testUserPermission(user, 'OWNER')) throw new Error('Você só muda os seus personagens.');
    await patchBusiness(id, x => ({ ...x, away: away ? [...x.away, actorId] : x.away.filter(a => a !== actorId) }));
    await syncBusinesses([actorId]);
    return { ok: true };
  },

  async rename({ id, name }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    mustOwn(b, user);
    await patchBusiness(id, x => ({ ...x, name }));
    await syncBusinesses();
    return { ok: true };
  },

  /** Outro dono (herança, venda, ou o dono que ficou no mundo de onde a ficha veio). */
  async owner({ id, ownerId }, user) {
    if (!user.isGM) throw new Error('Só o mestre troca o dono.');
    const b = getBusiness(id), to = game.actors.get(ownerId);
    if (!b) throw new Error('Negócio não encontrado.');
    if (to?.type !== 'character') throw new Error('Escolha o personagem dono do negócio.');
    await patchBusiness(id, x => withLog({ ...x, ownerId }, `Novo dono: ${to.name}.`, { user: user?.name ?? '' }));
    await syncBusinesses([b.ownerId, ownerId].filter(Boolean));
    return { ok: true };
  },

  async remove({ id }, user) {
    if (!user.isGM) throw new Error('Só o mestre fecha negócios.');
    await saveBusinesses(getBusinesses().filter(b => b.id !== id));
    await syncBusinesses();
    return { ok: true };
  },

  /** Rendimento da aventura (ou mês): T$ 100 × nível, ou o teste × 10 × nível (em TO com Empório). */
  async income({ id, test = null, receiver = null }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    mustOwn(b, user);
    const inc = incomeOf(b, test);
    const to = await receive(receiver ?? { kind: 'actor', id: b.ownerId }, inc.tibares, user);
    await logBusiness(id, `Rendeu ${inc.amount.toLocaleString('pt-BR')} ${inc.currency}${inc.tested ? ` (teste ${test})` : ''} para ${to}.`, user);
    return { ok: true, ...inc, receivedBy: to };
  },

  /** Cassino: o dado veio de quem pediu. Perder sem dinheiro vira dívida para a próxima aposta. */
  async gamble({ id, die, wallet = null }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    if (!has(b, 'cassino')) throw new Error('O negócio não tem Cassino.');
    mustOwn(b, user);
    const g = gambleOf(b, die);
    const who = wallet ?? { kind: 'actor', id: b.ownerId };
    let debt = b.gambleDebt, paid = 0, received = 0;
    if (g.win) {
      const cut = Math.min(debt, g.tibares);
      debt -= cut;
      received = g.tibares - cut;
      if (received > 0) await receive(who, received, user);
    } else {
      const loss = -g.tibares;
      const a = walletOf(who);
      checkWallet(a, who, user);
      const have = Math.floor((coinsOf(a).tc + coinsOf(a).tp * 10 + coinsOf(a).to * 100) / 10);
      paid = Math.min(have, loss);
      if (paid > 0) await pay(who, paid, user);
      debt += loss - paid;
    }
    const text = g.win
      ? `Cassino (${die}): ganhou ${tibText(g.tibares)}${received < g.tibares ? `, ${tibText(g.tibares - received)} foram para a dívida` : ''}.`
      : `Cassino (${die}): perdeu ${tibText(-g.tibares)}${paid ? `, pagou ${tibText(paid)}` : ''}${debt ? `; dívida ${tibText(debt)}` : ''}.`;
    await patchBusiness(id, x => withLog({ ...x, gambleDebt: debt }, text, { user: user?.name ?? '' }));
    return { ok: true, ...g, paid, received, debt };
  },

  /** Mercado Multinivelado: NPCs recrutados nesta aventura (ou mês). */
  async recruit({ id, npcs, receiver = null }, user) {
    const b = getBusiness(id);
    if (!b) throw new Error('Negócio não encontrado.');
    if (!has(b, 'mercado-multinivelado')) throw new Error('O negócio não tem Mercado Multinivelado.');
    mustOwn(b, user);
    const value = recruitIncome(b, npcs);
    const to = value ? await receive(receiver ?? { kind: 'actor', id: b.ownerId }, value, user) : null;
    await logBusiness(id, `Mercado Multinivelado: ${npcs} recrutado(s), ${tibText(value)}${to ? ` para ${to}` : ''}.`, user);
    return { ok: true, tibares: value, receivedBy: to };
  },

  async sync() { await syncBusinesses(); return { ok: true }; }
};

export async function runOp(op, payload = {}, user = game.user) {
  const fn = OPS[op];
  if (!fn) throw new Error(`Ação desconhecida: ${op}`);
  return fn(payload, user ?? game.user);
}
export const businessOp = (op, payload = {}) => (game.user?.isGM ? runOp(op, payload, game.user) : gmCall('negocios.op', { op, payload }));

/* ---------- com teste (rolado por quem pede) ---------- */

const paidNote = r => (r.cost ? `${formatTC(toTC(r.cost))}${r.paidBy ? ` pagos por ${r.paidBy}` : ''}` : 'sem custo');

export async function createBusiness({ actor, name, asset, payer, skill = 'nobr', bonus = 0, free = false, baseId = null, draftId = null }) {
  if (!actor) throw new Error('Abra pela ficha do dono do negócio.');
  const skip = free || !!baseId;
  if (!skip && !canPay(payer, CREATE_COST)) throw new Error(`${walletOf(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(CREATE_COST))}.`);
  const test = skip ? { success: true } : await rollSkill(actor, { tool: 'negocios', skill, dc: CREATE_DC, bonus, title: `Abrir ${name || 'negócio'}` });
  const res = await businessOp('create', { name, ownerId: actor.id, asset, success: test.success, payer, free, baseId, draftId });
  await postCard(actor, { tool: 'negocios', tone: res.ok ? 'success' : 'warning', title: res.ok ? `Negócio aberto: ${name || 'negócio'}` : 'O negócio não saiu do papel', subtitle: actor.name, rows: [['Nível', '1'], ['Ativo', ativoOf(asset)?.name ?? ''], ['Custo', paidNote(res)]], note: res.ok ? '' : 'Dá para tentar de novo com outro mês de trabalho e outros T$ 1.000.' });
  return res;
}

export async function levelUpBusiness({ actor, id, asset, payer, skill = 'nobr', bonus = 0, free = false }) {
  const b = getBusiness(id);
  const up = levelUpCost(b);
  if (!up) throw new Error('O negócio já está no nível 7.');
  if (!free && !canPay(payer, up.cost)) throw new Error(`${walletOf(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(up.cost))}.`);
  const test = free ? { success: true } : await rollSkill(actor, { tool: 'negocios', skill, dc: up.dc, bonus, title: `${b.name}: nível ${up.level}` });
  const res = await businessOp('levelUp', { id, asset, success: test.success, payer, free });
  await postCard(actor, { tool: 'negocios', tone: res.ok ? 'success' : 'warning', title: res.ok ? `${b.name}: nível ${up.level}` : `${b.name} não cresceu`, rows: [['Novo ativo', res.ok ? ativoOf(asset)?.name ?? '' : ''], ['Custo', paidNote(res)]] });
  return res;
}

export async function collectBusinessIncome({ actor, id, dedicate = false, skill = 'nobr', bonus = 0, receiver = null }) {
  const b = getBusiness(id);
  let test = null;
  if (dedicate) {
    const r = await rollSkill(actor, { tool: 'negocios', skill, dc: 0, bonus, title: `${b.name}: um mês dedicado` });
    test = r.total;
  }
  const res = await businessOp('income', { id, test, receiver });
  await postCard(actor, { tool: 'negocios', tone: 'success', title: `${b.name} rendeu ${res.amount.toLocaleString('pt-BR')} ${res.currency}`, rows: [['Como', res.tested ? `teste ${test} × 10 × nível ${b.level}` : `100 × nível ${b.level}`], ['Para', res.receivedBy]] });
  return res;
}

export async function gamble({ actor, id, wallet = null }) {
  const b = getBusiness(id);
  const roll = await new Roll('1d6').evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `Cassino — ${b.name}` });
  const res = await businessOp('gamble', { id, die: roll.total, wallet });
  await postCard(actor, { tool: 'negocios', tone: res.win ? 'success' : 'warning', title: res.win ? `Cassino: ganhou TO ${res.to}` : `Cassino: perdeu TO ${-res.to}`, subtitle: b.name, rows: [['Recebido', res.received ? formatTC(toTC(res.received)) : ''], ['Pago', res.paid ? formatTC(toTC(res.paid)) : ''], ['Dívida', res.debt ? formatTC(toTC(res.debt)) : '']] });
  return res;
}

/* ---------- instalação ---------- */

/** Mestre ativo refaz os efeitos quando o grupo muda; os negócios avisam pelo próprio ator. */
export function installNegocios() {
  store.install();
  Hooks.on('updateSetting', setting => { if (setting?.key === `${MODULE_ID}.grupo`) syncSoon(); });
  Hooks.on('t20Toolkit.groupChanged', syncSoon);
}
