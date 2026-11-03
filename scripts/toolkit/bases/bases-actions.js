/**
 * Bases — dados e ações no Foundry. A base é o ator `bases` do próprio Tormenta20 (porte, tipo, segurança,
 * residentes), com cômodos (`comodo`) e mobílias (`mobilia`) como itens; o Toolkit grava nos itens qual entrada
 * do catálogo eles são (`flags.t20-toolkit.comodo` / `.mobilia`), onde a mobília está (`.room`), quem dorme na suíte
 * (`.ocupantes`) e se o cômodo está danificado (`.danificado`).
 *
 * Os benefícios vão para os residentes como um efeito ativo por base (`flags.t20-toolkit.base` = id da base),
 * refeito sempre que a base muda. O botão "Adicionar efeitos aos residentes" do sistema não é usado: os itens
 * não carregam efeitos, porque o efeito de uma mobília depende do cômodo onde ela está.
 *
 * Quem grava é o mestre (a base fica com permissão de observador para os jogadores): o jogador rola o teste
 * e pede a ação pelo socket (core/socket.js). Quem paga é a ficha escolhida ou o estoque do grupo.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel } from '../core/t20.js';
import { coinsOf, payCoins, addCoins, formatTC, toTC } from '../core/wallet.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { getStash, groupMembers } from '../grupo/grupo-actions.js';
import {
  PORTES, TIPOS, BUILD_COST, BUILD_DC, BUY_FACTOR, porteOf, tipoOf, comodoOf, comodoByName, mobiliaOf, mobiliaByName,
  baseState, maxRooms, roomDC, upgradeCost, reformCost, repairCost, canBuildRoom, canInstall, security,
  residentBenefits, mergeChanges, treasureBonus, incomeOf, patamar, adventureStartNotes
} from './bases-rules.js';

const F = MODULE_ID;
export const ROOM_IMG = 'systems/tormenta20/icons/svg/door.svg';
export const FURNITURE_IMG = 'systems/tormenta20/icons/svg/armchair.svg';
export const BASE_IMG = 'icons/svg/castle.svg';
const PAGE_ROOMS = 'Heróis de Arton, p. 246–249';
const PAGE_FURNITURE = 'Heróis de Arton, p. 250–251';

/* ---------- leitura ---------- */

export const worldBases = () => [...(game.actors ?? [])].filter(a => a.type === 'bases');
export const residentIds = base => [...(base?.system?.residentes ?? [])];
export const isResident = (base, actor) => !!actor && residentIds(base).includes(actor.id);
/** Bases que a pessoa vê na janela: o mestre vê todas; os jogadores, as que podem observar. */
export const visibleBases = (user = game.user) => worldBases().filter(b => user.isGM || b.testUserPermission(user, 'OBSERVER'));

/** Estado da base para as regras (bases-rules.js). */
export function stateOf(base) {
  const items = [...(base?.items ?? [])].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const rooms = items.filter(i => i.type === 'comodo').map(i => ({
    uid: i.id, id: i.flags?.[F]?.comodo ?? comodoByName(i.name)?.id ?? null, name: i.name,
    damaged: !!i.flags?.[F]?.danificado, occupants: Array.isArray(i.flags?.[F]?.ocupantes) ? i.flags[F].ocupantes : []
  }));
  const furniture = items.filter(i => i.type === 'mobilia').map(i => ({
    uid: i.id, id: i.flags?.[F]?.mobilia ?? mobiliaByName(i.name)?.id ?? null, name: i.name,
    room: i.flags?.[F]?.room ?? null, choice: i.flags?.[F]?.choice ?? null
  }));
  return baseState({ porte: base?.system?.porte, tipo: base?.system?.tipo, securityBase: base?.system?.seguranca?.base, rooms, furniture });
}

/* ---------- itens ---------- */

const html = (short, text, page) => `<p><strong>${short}.</strong>${text ? ` ${text}` : ''}</p><p><em>${page}</em></p>`;

export function comodoData(c, existing = 0) {
  return {
    name: existing ? `${c.name} ${existing + 1}` : c.name, type: 'comodo', img: ROOM_IMG,
    system: { preco: c.cost, residentes: true, description: { value: html(c.short, c.reminder ?? c.start ?? '', PAGE_ROOMS) } },
    flags: { [F]: { comodo: c.id } }
  };
}

export function mobiliaData(m, room = null) {
  const notes = Object.values(m.where).map(e => e.note).filter(Boolean);
  return {
    name: m.name, type: 'mobilia', img: FURNITURE_IMG,
    system: { preco: m.price, residentes: true, description: { value: html(m.short, [...new Set(notes)].join(' '), PAGE_FURNITURE) } },
    flags: { [F]: { mobilia: m.id, room } }
  };
}

/* ---------- pagamento ---------- */

const coinUpdate = c => ({ 'system.dinheiro.tc': c.tc, 'system.dinheiro.tp': c.tp, 'system.dinheiro.to': c.to });

/** Quem paga: { kind: 'actor', id } ou { kind: 'stash' }. */
export const payerActor = payer => (payer?.kind === 'stash' ? getStash() : payer?.id ? game.actors.get(payer.id) ?? null : null);

function checkPayer(source, payer, user) {
  if (!source) throw new Error(payer?.kind === 'stash' ? 'O grupo ainda não tem estoque.' : 'Escolha quem paga.');
  if (user.isGM) return;
  if (payer?.kind === 'stash') {
    if (!groupMembers().some(m => m.testUserPermission(user, 'OWNER'))) throw new Error('Só membros do grupo pagam com o estoque.');
  } else if (!source.testUserPermission(user, 'OWNER')) throw new Error(`Sem permissão para pagar com ${source.name}.`);
}

/** Desconta `tibares` (T$) de quem paga. Devolve o nome de quem pagou. */
async function payFrom(payer, tibares, user) {
  const tc = toTC(tibares);
  if (!(tc > 0)) return null;
  const source = payerActor(payer);
  checkPayer(source, payer, user);
  const next = payCoins(coinsOf(source), tc);
  if (!next) throw new Error(`${source.name} não tem ${formatTC(tc)}.`);
  await source.update(coinUpdate(next));
  return source.name;
}

/** Quem paga tem `tibares`? (conferido antes de rolar, para não gastar o teste à toa) */
export function canPay(payer, tibares) {
  const source = payerActor(payer);
  if (!source) return false;
  const next = payCoins(coinsOf(source), toTC(tibares));
  return !!next;
}

/* ---------- efeitos nos residentes ---------- */

const queues = new Map();
/** Uma sincronização por base de cada vez (as ações e os ganchos podem pedir juntas). */
function queued(baseId, fn) {
  const prev = queues.get(baseId) ?? Promise.resolve();
  const next = prev.catch(() => null).then(fn);
  queues.set(baseId, next.finally(() => { if (queues.get(baseId) === next) queues.delete(baseId); }));
  return next;
}

const effectName = base => `Base: ${base.name}`;
const ownEffects = (actor, baseId) => [...(actor?.effects ?? [])].filter(e => e.flags?.[F]?.base === baseId);

/** Dados do efeito de um residente (null se a base não dá nada que mexa na ficha). */
export function residentEffectData(base, state, actorId) {
  const b = residentBenefits(state, actorId);
  const changes = mergeChanges(b.changes);
  if (!changes.length) return null;
  return {
    name: effectName(base), img: base.img || BASE_IMG, origin: base.uuid, disabled: false, transfer: false, changes,
    description: `<p>Benefícios da base (${b.sources.map(s => `${s.name}: ${s.text}`).join('; ')}). Não se acumulam com outras estruturas (dádivas, domínios, negócios).</p>`,
    flags: { [F]: { base: base.id } }
  };
}

/**
 * Refaz a base: segurança e número de cômodos na ficha da base e o efeito em cada residente.
 * Tira o efeito de quem deixou de morar nela. Só o mestre (ou quem controla todas as fichas) consegue gravar.
 */
export function syncBase(base) {
  if (!base) return Promise.resolve(null);
  return queued(base.id, async () => {
    const fresh = game.actors.get(base.id) ?? base;
    const state = stateOf(fresh);
    const sec = security(state);
    const patch = {};
    if ((fresh.system?.seguranca?.bonus ?? 0) !== sec.bonus) patch['system.seguranca.bonus'] = sec.bonus;
    if ((fresh.system?.rooms ?? 0) !== maxRooms(state)) patch['system.rooms'] = maxRooms(state);
    if (Object.keys(patch).length) await fresh.update(patch);
    const ids = new Set(residentIds(fresh));
    for (const id of ids) {
      const actor = game.actors.get(id);
      if (!actor) continue;
      const data = residentEffectData(fresh, state, id);
      const [first, ...extra] = ownEffects(actor, fresh.id);
      if (extra.length) await actor.deleteEmbeddedDocuments('ActiveEffect', extra.map(e => e.id));
      if (!data) { if (first) await first.delete(); continue; }
      if (first) await first.update({ name: data.name, img: data.img, changes: data.changes, description: data.description, disabled: false });
      else await actor.createEmbeddedDocuments('ActiveEffect', [data]);
    }
    for (const actor of game.actors) {
      if (ids.has(actor.id)) continue;
      const stale = ownEffects(actor, fresh.id);
      if (stale.length) await actor.deleteEmbeddedDocuments('ActiveEffect', stale.map(e => e.id));
    }
    return { security: sec.total, residents: ids.size };
  });
}

/** Tira de todas as fichas o efeito de uma base apagada. */
async function dropBaseEffects(baseId) {
  for (const actor of game.actors) {
    const stale = ownEffects(actor, baseId);
    if (stale.length) await actor.deleteEmbeddedDocuments('ActiveEffect', stale.map(e => e.id));
  }
}

/* ---------- ações do mestre ---------- */

const getBase = id => {
  const b = game.actors.get(id);
  if (!b || b.type !== 'bases') throw new Error('Base não encontrada.');
  return b;
};

/** Pode mexer na base: mestre, quem controla a base ou quem controla algum residente. */
export const canManage = (base, user = game.user) => !!user && (user.isGM || base.testUserPermission(user, 'OWNER')
  || residentIds(base).some(id => game.actors.get(id)?.testUserPermission(user, 'OWNER')));

const gmOnly = (user, what) => { if (!user.isGM) throw new Error(`Só o mestre ${what}.`); };
const sinceFree = (free, user) => { if (free) gmOnly(user, 'faz sem custo'); };

const OPS = {
  /** Nova base: construir (CD 20, T$ 1.000, mínima), comprar (3 × custo, qualquer porte) ou receber (mestre, de graça). */
  async create({ name, tipo, porte = 'min', mode = 'construir', success = true, payer = null, residents = [] }, user) {
    const t = tipoOf(tipo);
    if (!t) throw new Error('Escolha o tipo da base.');
    const p = porteOf(mode === 'construir' ? 'min' : porte);
    if (mode === 'receber') gmOnly(user, 'dá uma base de recompensa');
    const cost = mode === 'construir' ? BUILD_COST : mode === 'comprar' ? p.cost * BUY_FACTOR : 0;
    if (!user.isGM && !residents.some(id => game.actors.get(id)?.testUserPermission(user, 'OWNER'))) throw new Error('Inclua o seu personagem como residente.');
    const paidBy = cost ? await payFrom(payer, cost, user) : null;
    if (!success) return { ok: false, cost, paidBy };
    const base = await Actor.create({
      name: String(name ?? '').trim() || `Base ${t.label}`, type: 'bases', img: BASE_IMG,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      system: { tipo: t.label, porte: p.id, rooms: p.rooms, seguranca: { base: 0, bonus: 0 }, residentes: residents.filter(id => game.actors.get(id)?.type === 'character') },
      flags: { [F]: { base: true } }
    });
    await syncBase(base);
    return { ok: true, cost, paidBy, baseId: base.id };
  },

  async buildRoom({ baseId, comodo, success = true, payer = null, free = false }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    sinceFree(free, user);
    const c = comodoOf(comodo);
    const state = stateOf(base);
    const check = canBuildRoom(state, comodo);
    if (!check.ok) throw new Error(check.reason);
    const paidBy = free ? null : await payFrom(payer, c.cost, user);
    if (!success) return { ok: false, cost: free ? 0 : c.cost, paidBy };
    const same = state.rooms.filter(r => r.id === c.id).length;
    const [item] = await base.createEmbeddedDocuments('Item', [comodoData(c, same)]);
    await syncBase(base);
    return { ok: true, cost: free ? 0 : c.cost, paidBy, itemId: item.id, name: item.name };
  },

  async upgrade({ baseId, success = true, payer = null, free = false }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    sinceFree(free, user);
    const up = upgradeCost(stateOf(base));
    if (!up) throw new Error('A base já é suprema.');
    const paidBy = free ? null : await payFrom(payer, up.cost, user);
    if (!success) return { ok: false, cost: free ? 0 : up.cost, paidBy };
    await base.update({ 'system.porte': up.porte, 'system.rooms': porteOf(up.porte).rooms });
    await syncBase(base);
    return { ok: true, cost: free ? 0 : up.cost, paidBy, porte: up.label };
  },

  /** Reforma (troca o tipo). Cômodos que tinham o tipo anterior como pré-requisito seriam destruídos: nenhum do livro tem. */
  async reform({ baseId, tipo, success = true, payer = null, free = false }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    sinceFree(free, user);
    const t = tipoOf(tipo);
    if (!t) throw new Error('Escolha o novo tipo.');
    if (tipoOf(base.system.tipo)?.id === t.id) throw new Error(`A base já é ${t.label}.`);
    const r = reformCost(stateOf(base));
    const paidBy = free ? null : await payFrom(payer, r.cost, user);
    if (!success) return { ok: false, cost: free ? 0 : r.cost, paidBy };
    await base.update({ 'system.tipo': t.label });
    await syncBase(base);
    return { ok: true, cost: free ? 0 : r.cost, paidBy, tipo: t.label };
  },

  async buyFurniture({ baseId, mobilia, payer = null, free = false, room = null }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    sinceFree(free, user);
    const m = mobiliaOf(mobilia);
    if (!m) throw new Error('Mobília desconhecida.');
    const paidBy = free ? null : await payFrom(payer, m.price, user);
    const [item] = await base.createEmbeddedDocuments('Item', [mobiliaData(m, null)]);
    let placed = null;
    if (room) {
      const check = canInstall(stateOf(base), item.id, room);
      if (check.ok) { await item.setFlag(F, 'room', room); placed = room; }
    }
    await syncBase(base);
    return { ok: true, cost: free ? 0 : m.price, paidBy, itemId: item.id, placed };
  },

  /** Muda a mobília de lugar (entre aventuras). `room` = id do cômodo, 'exterior' ou null (guardada). */
  async install({ baseId, itemId, room = null }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    const item = base.items.get(itemId);
    if (item?.type !== 'mobilia') throw new Error('Mobília não encontrada.');
    const check = canInstall(stateOf(base), itemId, room || null);
    if (!check.ok) throw new Error(check.reason);
    await item.setFlag(F, 'room', room || null);
    await syncBase(base);
    return { ok: true };
  },

  /** Ídolo dourado: qual bônus de perícia do cômodo ele aumenta. */
  async choice({ baseId, itemId, choice }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    const item = base.items.get(itemId);
    if (!item) throw new Error('Mobília não encontrada.');
    await item.setFlag(F, 'choice', String(choice ?? '') || null);
    await syncBase(base);
    return { ok: true };
  },

  /** Quem dorme na suíte (até dois residentes). */
  async occupants({ baseId, itemId, occupants = [] }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    const item = base.items.get(itemId);
    const c = comodoOf(item?.flags?.[F]?.comodo ?? comodoByName(item?.name)?.id);
    if (!c?.occupants) throw new Error('Esse cômodo não tem ocupantes.');
    const ids = [...new Set(occupants.filter(id => residentIds(base).includes(id)))].slice(0, c.occupants);
    await item.setFlag(F, 'ocupantes', ids);
    await syncBase(base);
    return { ok: true, occupants: ids };
  },

  async repair({ baseId, itemId, payer = null, free = false }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    sinceFree(free, user);
    const item = base.items.get(itemId);
    if (!item?.flags?.[F]?.danificado) throw new Error('Esse cômodo não está danificado.');
    const cost = repairCost({ id: item.flags[F].comodo ?? comodoByName(item.name)?.id });
    const paidBy = free ? null : await payFrom(payer, cost, user);
    await item.setFlag(F, 'danificado', false);
    await syncBase(base);
    return { ok: true, cost: free ? 0 : cost, paidBy, name: item.name };
  },

  async damage({ baseId, itemId }, user) {
    gmOnly(user, 'danifica cômodos');
    const base = getBase(baseId);
    const item = base.items.get(itemId);
    if (item?.type !== 'comodo') throw new Error('Cômodo não encontrado.');
    await item.setFlag(F, 'danificado', true);
    await syncBase(base);
    return { ok: true, name: item.name };
  },

  async removeItem({ baseId, itemId }, user) {
    gmOnly(user, 'demole cômodos e tira mobílias');
    const base = getBase(baseId);
    const item = base.items.get(itemId);
    if (!item) throw new Error('Item não encontrado.');
    if (item.type === 'comodo') {
      const loose = base.items.filter(i => i.type === 'mobilia' && i.flags?.[F]?.room === itemId);
      for (const f of loose) await f.setFlag(F, 'room', null);
    }
    await item.delete();
    await syncBase(base);
    return { ok: true, name: item.name };
  },

  /** Entra e sai gente da base. Jogadores só mexem nos próprios personagens. */
  async residents({ baseId, add = [], remove = [] }, user) {
    const base = getBase(baseId);
    const own = id => user.isGM || game.actors.get(id)?.testUserPermission(user, 'OWNER');
    if (!user.isGM && ![...add, ...remove].every(own)) throw new Error('Você só muda os seus personagens.');
    if (!canManage(base, user) && !add.every(own)) throw new Error('Sem permissão nessa base.');
    const set = new Set(residentIds(base));
    for (const id of add) if (game.actors.get(id)?.type === 'character') set.add(id);
    for (const id of remove) set.delete(id);
    await base.update({ 'system.residentes': [...set] });
    // Quem saiu também sai das suítes.
    for (const room of base.items.filter(i => i.type === 'comodo' && Array.isArray(i.flags?.[F]?.ocupantes))) {
      const keep = room.flags[F].ocupantes.filter(id => set.has(id));
      if (keep.length !== room.flags[F].ocupantes.length) await room.setFlag(F, 'ocupantes', keep);
    }
    await syncBase(base);
    return { ok: true, residents: set.size };
  },

  /**
   * Início da aventura: paga a manutenção (ou um cômodo fica danificado, sorteado se o mestre não escolher)
   * e dá os PM temporários da Ala dos Criados (1d4 por patamar; fica o maior entre o atual e o rolado).
   */
  async adventureStart({ baseId, pay = true, payer = null, damageId = null, free = false }, user) {
    gmOnly(user, 'abre a aventura da base');
    const base = getBase(baseId);
    const state = stateOf(base);
    const upkeep = porteOf(state.porte).upkeep;
    let paidBy = null, damaged = null;
    if (pay && !free) paidBy = await payFrom(payer, upkeep, user);
    if (!pay) {
      const working = state.rooms.filter(r => !r.damaged);
      let target = working.find(r => r.uid === damageId) ?? null;
      if (!target && working.length) target = working[Math.floor(Math.random() * working.length)];
      if (target) { await base.items.get(target.uid).setFlag(F, 'danificado', true); damaged = target.name; }
    }
    const temp = [];
    if (stateOf(base).rooms.some(r => r.id === 'ala-dos-criados' && !r.damaged)) {
      for (const id of residentIds(base)) {
        const a = game.actors.get(id);
        if (!a) continue;
        const n = patamar(actorLevel(a));
        const roll = await new Roll(`${n}d4`).evaluate();
        const cur = Number(a.system?.attributes?.pm?.temp) || 0;
        if (roll.total > cur) await a.update({ 'system.attributes.pm.temp': roll.total });
        temp.push({ name: a.name, value: roll.total, formula: `${n}d4` });
      }
    }
    await syncBase(base);
    return { ok: true, upkeep: pay && !free ? upkeep : 0, paidBy, damaged, temp, notes: adventureStartNotes(stateOf(base)) };
  },

  /** Empreendimento: credita o rendimento (TO) em quem recebe. */
  async income({ baseId, total, managed = false, receiver = null }, user) {
    const base = getBase(baseId);
    if (!canManage(base, user)) throw new Error('Sem permissão nessa base.');
    if (tipoOf(base.system.tipo)?.id !== 'empreendimento') throw new Error('Só bases do tipo Empreendimento rendem dinheiro.');
    const target = payerActor(receiver);
    checkPayer(target, receiver, user);
    const { to, tc } = incomeOf(stateOf(base), total, { managed });
    if (tc > 0) await target.update(coinUpdate(addCoins(coinsOf(target), tc)));
    await base.setFlag(F, 'lastIncome', Date.now());
    return { ok: true, to, tc, receivedBy: target.name };
  },

  async sync({ baseId }) { return syncBase(getBase(baseId)); }
};

export async function runOp(op, payload = {}, user = game.user) {
  const fn = OPS[op];
  if (!fn) throw new Error(`Ação desconhecida: ${op}`);
  return fn(payload, user ?? game.user);
}

/** Executa a ação: o mestre na hora; o jogador pede ao mestre pelo socket. */
export const baseOp = (op, payload = {}) => (game.user?.isGM ? runOp(op, payload, game.user) : gmCall('bases.op', { op, payload }));

/* ---------- testes (rolados por quem pede) ---------- */

/** Teste de perícia (Nobreza por padrão) contra a CD. Posta a rolagem. Devolve { total, success }. */
export async function rollSkill(actor, { skill = 'nobr', dc = BUILD_DC, bonus = 0, title = 'Base' } = {}) {
  if (!actor) throw new Error('Abra pela ficha de quem faz o teste.');
  const s = actor.system?.pericias?.[skill];
  const label = s?.label ? game.i18n.localize(s.label) : skill;
  const formula = `1d20 + ${Number(s?.value) || 0}${bonus ? ` + ${Number(bonus) || 0}` : ''}`;
  const roll = await new Roll(formula).evaluate();
  const success = roll.total >= dc;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'bases', title, result: `${label} contra CD ${dc}: ${success ? 'sucesso' : 'falha'}`, tone: success ? 'success' : 'error' }) });
  return { total: roll.total, success };
}

/** Teste de Inteligência do Empreendimento (bônus = cômodos que a base pode ter). */
export async function rollIncome(actor, base) {
  if (!actor) throw new Error('Abra pela ficha do residente que faz o teste.');
  const bonus = maxRooms(stateOf(base));
  const int = Number(actor.system?.atributos?.int?.value) || 0;
  const roll = await new Roll(`1d20 + ${int} + ${bonus}`).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'bases', title: `Empreendimento — ${base.name}`, result: `Inteligência + ${bonus} (cômodos): ${roll.total} TO`, tone: 'success' }) });
  return roll.total;
}

/**
 * Tentativa com teste e custo (construir, cômodo, porte, reforma): confere o dinheiro, rola e pede a ação.
 * `free` (mestre): sem custo e sem teste.
 */
async function attempt({ actor, payer, cost, dc, skill, bonus, title, free, op, payload }) {
  if (!free && cost > 0 && !canPay(payer, cost)) throw new Error(`${payerActor(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(cost))}.`);
  const test = free ? { success: true } : await rollSkill(actor, { skill, dc, bonus, title });
  const res = await baseOp(op, { ...payload, success: test.success, payer, free });
  return { ...res, test };
}

const paidNote = r => (r.cost ? `${formatTC(toTC(r.cost))}${r.paidBy ? ` pagos por ${r.paidBy}` : ''}` : 'sem custo');

export async function constructBase({ actor, name, tipo, mode = 'construir', porte = 'min', payer, skill = 'nobr', bonus = 0, residents = [] }) {
  const t = tipoOf(tipo);
  const p = porteOf(mode === 'construir' ? 'min' : porte);
  const cost = mode === 'construir' ? BUILD_COST : mode === 'comprar' ? p.cost * BUY_FACTOR : 0;
  if (mode !== 'construir') {
    if (cost && !canPay(payer, cost)) throw new Error(`${payerActor(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(cost))}.`);
    const res = await baseOp('create', { name, tipo, porte, mode, payer, residents });
    await postCard(actor, { tool: 'bases', tone: 'success', title: mode === 'comprar' ? 'Base comprada' : 'Base recebida', subtitle: name, rows: [['Tipo', t?.label], ['Porte', p.label], ['Custo', paidNote(res)]] });
    return res;
  }
  const res = await attempt({ actor, payer, cost, dc: BUILD_DC, skill, bonus, title: `Construir ${name || 'base'}`, free: false, op: 'create', payload: { name, tipo, porte: 'min', mode, residents } });
  await postCard(actor, { tool: 'bases', tone: res.ok ? 'success' : 'warning', title: res.ok ? 'Base construída' : 'A construção não deu certo', subtitle: name, rows: [['Tipo', t?.label], ['Porte', 'Mínima'], ['Custo', paidNote(res)]], note: res.ok ? '' : 'Dá para tentar de novo com outra ação entre aventuras e outros T$ 1.000.' });
  return res;
}

export async function buildRoom({ actor, base, comodo, payer, skill = 'nobr', bonus = 0, free = false }) {
  const c = comodoOf(comodo);
  const check = canBuildRoom(stateOf(base), comodo);
  if (!check.ok) throw new Error(check.reason);
  const res = await attempt({ actor, payer, cost: c.cost, dc: roomDC(base.system.porte), skill, bonus, title: `Construir ${c.name}`, free, op: 'buildRoom', payload: { baseId: base.id, comodo } });
  await postCard(actor, { tool: 'bases', tone: res.ok ? 'success' : 'warning', title: res.ok ? `${res.name} construído` : `${c.name}: a obra não deu certo`, subtitle: base.name, rows: [['Benefício', c.short], ['Custo', paidNote(res)]] });
  return res;
}

export async function upgradeBase({ actor, base, payer, skill = 'nobr', bonus = 0, free = false }) {
  const up = upgradeCost(stateOf(base));
  if (!up) throw new Error('A base já é suprema.');
  const res = await attempt({ actor, payer, cost: up.cost, dc: up.dc, skill, bonus, title: `Ampliar ${base.name}`, free, op: 'upgrade', payload: { baseId: base.id } });
  await postCard(actor, { tool: 'bases', tone: res.ok ? 'success' : 'warning', title: res.ok ? `Base ampliada: ${up.label}` : 'A ampliação não deu certo', subtitle: base.name, rows: [['Cômodos', String(porteOf(up.porte).rooms)], ['Custo', paidNote(res)]] });
  return res;
}

export async function reformBase({ actor, base, tipo, payer, skill = 'nobr', bonus = 0, free = false }) {
  const r = reformCost(stateOf(base));
  const t = tipoOf(tipo);
  const res = await attempt({ actor, payer, cost: r.cost, dc: r.dc, skill, bonus, title: `Reformar ${base.name}`, free, op: 'reform', payload: { baseId: base.id, tipo } });
  await postCard(actor, { tool: 'bases', tone: res.ok ? 'success' : 'warning', title: res.ok ? `Base reformada: ${t?.label}` : 'A reforma não deu certo', subtitle: base.name, rows: [['Custo', paidNote(res)]] });
  return res;
}

export async function buyFurniture({ actor, base, mobilia, payer, free = false, room = null }) {
  const m = mobiliaOf(mobilia);
  if (!free && !canPay(payer, m.price)) throw new Error(`${payerActor(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(m.price))}.`);
  const res = await baseOp('buyFurniture', { baseId: base.id, mobilia, payer, free, room });
  await postCard(actor, { tool: 'bases', tone: 'success', title: `${m.name} comprada`, subtitle: base.name, rows: [['Benefício', m.short], ['Custo', paidNote(res)]] });
  return res;
}

export async function repairRoom({ actor, base, itemId, payer, free = false }) {
  const item = base.items.get(itemId);
  const cost = repairCost({ id: item?.flags?.[F]?.comodo ?? comodoByName(item?.name)?.id });
  if (!free && !canPay(payer, cost)) throw new Error(`${payerActor(payer)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(cost))}.`);
  const res = await baseOp('repair', { baseId: base.id, itemId, payer, free });
  await postCard(actor, { tool: 'bases', tone: 'success', title: `${res.name} reparado`, subtitle: base.name, rows: [['Custo', paidNote(res)]] });
  return res;
}

export async function startAdventure({ base, pay = true, payer = null, damageId = null, free = false }) {
  const res = await baseOp('adventureStart', { baseId: base.id, pay, payer, damageId, free });
  await postCard(null, {
    tool: 'bases', tone: res.damaged ? 'warning' : 'info', title: 'Início da aventura', subtitle: base.name,
    rows: [['Manutenção', res.upkeep ? `${formatTC(toTC(res.upkeep))}${res.paidBy ? ` pagos por ${res.paidBy}` : ''}` : (pay ? 'sem custo' : 'não paga')], ['Cômodo danificado', res.damaged ?? '']],
    items: [...res.temp.map(t => ({ name: `${t.name}: ${t.value} PM temporários`, note: `Ala dos Criados (${t.formula})` })), ...res.notes.map(n => ({ name: n.name, note: n.text }))],
    itemsTitle: res.temp.length || res.notes.length ? 'Para esta aventura' : ''
  });
  return res;
}

export async function collectIncome({ actor, base, managed = false, receiver = null }) {
  const total = await rollIncome(actor, base);
  const res = await baseOp('income', { baseId: base.id, total, managed, receiver });
  await postCard(actor, { tool: 'bases', tone: 'success', title: `Empreendimento: ${res.to} TO`, subtitle: base.name, rows: [['Teste', String(total)], ['Administrado', managed ? 'sim (dobro)' : 'não'], ['Para', res.receivedBy]] });
  return res;
}

/* ---------- tesouro (Sala do Tesouro) ---------- */

/** +5% nos d% de tesouro se algum membro do grupo mora numa base com Sala do Tesouro funcionando. */
export function groupTreasureBonus(members = groupMembers()) {
  const ids = new Set(members.map(m => m.id));
  return worldBases().filter(b => residentIds(b).some(id => ids.has(id))).reduce((best, b) => Math.max(best, treasureBonus(stateOf(b))), 0);
}

/* ---------- instalação ---------- */

export function registerBasesActions() {
  registerGmAction('bases.op', ({ op, payload }, user) => runOp(op, payload, user));
}

/** Mestre ativo refaz os efeitos quando a base é mexida pela ficha do sistema (cômodos, residentes, tipo, porte). */
export function installBases() {
  const timers = new Map();
  const isActiveGM = () => game.user?.isGM && game.users?.activeGM?.id === game.user.id;
  const later = base => {
    if (!isActiveGM() || base?.type !== 'bases') return;
    clearTimeout(timers.get(base.id));
    timers.set(base.id, setTimeout(() => { timers.delete(base.id); syncBase(base).catch(e => console.error('[T20 Toolkit] Bases:', e)); }, 300));
  };
  Hooks.on('updateActor', (actor, change) => {
    if (actor.type !== 'bases') return;
    const s = change?.system ?? {};
    if ('residentes' in s || 'porte' in s || 'tipo' in s || 'seguranca' in s || 'name' in change || 'img' in change) later(actor);
  });
  for (const hook of ['createItem', 'deleteItem', 'updateItem']) Hooks.on(hook, item => { if (item.parent?.type === 'bases') later(item.parent); });
  Hooks.on('deleteActor', actor => { if (actor.type === 'bases' && isActiveGM()) dropBaseEffects(actor.id).catch(e => console.error('[T20 Toolkit] Bases:', e)); });
}

export { PORTES, TIPOS };
