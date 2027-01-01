/**
 * Domínios — dados e ações no Foundry (Heróis de Arton, p. 314–327).
 * Cada domínio é um ator, como as bases (core/actor-store.js); só o mestre grava, os jogadores pedem
 * pelo socket. Testes são rolados por quem pede (com o modificador de domínio e os conselheiros) e o resultado
 * vai junto. Rolagens de efeitos (impostos, eventos, perdas) são feitas aqui; os testes automáticos passam
 * `rolls` para fixar os valores.
 * Os benefícios das construções vão para o regente (ou para quem o mestre indicar em cada construção) pelo
 * efeito "Estruturas" (core/structures.js), que não soma com bases e negócios.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, hasPower } from '../core/t20.js';
import { formatTC, toTC } from '../core/wallet.js';
import { registerGmAction, gmCall, isActiveGM } from '../core/socket.js';
import { registerStructureProvider, syncStructures, syncActorStructures, sumChanges } from '../core/structures.js';
import { actorStore } from '../core/actor-store.js';
import { postCard } from '../ui/chat.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { pay, receive, canPay, walletOf, whoOf } from '../negocios/negocios-actions.js';
import {
  CREATE_COST, CREATE_DC, LO, PAGE, normalizeDomain, normalizeTurn, has, canBuild, buildCost, usesOutpost, buildDC, governCost, construcaoOf,
  unidadeOf, dominioProntoOf, canRecruit, buildingIncome, tollBonus, eventRollMod, eventByRoll, eventoOf, upkeepOf, actionsLeft,
  actionMod, advisorBonus, shiftPopularity, shiftCourt, loseUnits, battleOutcome, battleMods, armyPower, fortification,
  commonBuildings, administrators, canGrant, taxRoll, boonsLeft, boonDice, PIER,
  caravanReturn, domainBenefits, beneficiaryOf, corteOf, conselheiroOf, eventDC, CORTES, TAX_LABELS, POPULARIDADES
} from './dominios-rules.js';

export const SETTING = 'dominios';

export function registerDominiosSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Domínios', hint: 'Domínios dos regentes (janela Domínios do Toolkit).',
    scope: 'world', config: false, type: Object, default: {}, onChange: () => refresh()
  });
  registerGmAction('dominios.op', ({ op, payload }, user) => runOp(op, payload, user));
}

/* ---------- leitura ---------- */

const refresh = () => { for (const app of foundry.applications.instances.values()) if (app.id?.startsWith?.('t20tk-dominios') && app.rendered) app.render(); };
let syncTimer = null;
const store = actorStore({
  flag: 'dominio', setting: SETTING, normalize: normalizeDomain, img: 'icons/svg/castle.svg', label: 'Domínios',
  open: id => game.t20Toolkit.dominios.open({ id }),
  onChange: gone => {
    refresh();
    if (!isActiveGM()) return;
    if (gone) { syncDomains(domainPeople(gone)).catch(logError); return; }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncDomains().catch(logError), 300);
  }
});
const logError = e => console.error('[T20 Toolkit] Domínios:', e);

export const migrateDomains = store.migrate;
/** O ator do domínio (retrato, permissão, exportação). */
export const domainActor = store.actorOf;
/** Os que o usuário pode ver, pela permissão do ator; para o mestre, todos. */
export const getDomains = store.visible;
export const getDomain = id => getDomains().find(d => d.id === id) ?? null;
const saveDomains = store.save;
async function patchDomain(id, fn) {
  const list = getDomains();
  const i = list.findIndex(d => d.id === id);
  if (i < 0) throw new Error('Domínio não encontrado.');
  list[i] = normalizeDomain(fn(structuredClone(list[i])) ?? list[i]);
  await saveDomains(list);
  return list[i];
}

/** Nível do domínio normal que divide a terra com um místico (para o potencial mágico). */
export const coexistLevel = d => (d?.mystic && d.coexistsWith ? getDomain(d.coexistsWith)?.level ?? 0 : 0);

/** Personagens que recebem algo do domínio: o regente, o conselho e quem tem construção indicada. */
export const domainPeople = d => [...new Set([...administrators(d), ...Object.values(d.assign ?? {})].filter(Boolean))];

/** Já é treinado em Cavalgar sem contar o que as estruturas dão (senão o bônus mudaria a cada conta). */
export function ridesAlready(actor) {
  if (actor?._source?.system?.pericias?.cava?.treinado) return true;
  return [...(actor?.allApplicableEffects?.() ?? actor?.effects ?? [])].some(e => !e.disabled && !e.isSuppressed && !e.flags?.[MODULE_ID]?.estruturas
    && (e.changes ?? []).some(ch => ch.key === 'system.pericias.cava.treinado' && !['false', '0', ''].includes(String(ch.value))));
}
export const domainWho = actor => ({ id: actor.id, ...whoOf(actor), rides: ridesAlready(actor) });

export function domainStructure(d, actor) {
  const ben = domainBenefits(d, domainWho(actor));
  return { key: `dominio:${d.id}`, name: `Domínio: ${d.name}`, changes: sumChanges(ben.changes), sources: ben.sources };
}

registerStructureProvider('dominios', actor => getDomains().filter(d => domainPeople(d).includes(actor?.id)).map(d => domainStructure(d, actor)));

export async function syncDomains(extra = []) {
  const ids = new Set([...extra, ...getDomains().flatMap(domainPeople)]);
  await syncStructures([...ids]);
}

/* ---------- rolagens ---------- */

/** Rola `formula` (ou usa o valor fixo de `preset`). */
async function roll(formula, preset) {
  if (preset !== undefined && preset !== null && Number.isFinite(Number(preset))) return Number(preset);
  if (/^-?\d+$/.test(String(formula))) return Number(formula);
  const r = await new Roll(String(formula)).evaluate();
  return r.total;
}

/** Uma construção aleatória (ou o `preset`). Estruturas únicas não entram no sorteio. */
async function randomBuilding(d, preset) {
  const list = commonBuildings(d);
  if (!list.length) return null;
  if (preset !== undefined && preset !== null) return list.includes(preset) ? preset : list[Math.max(0, Math.min(list.length - 1, Number(preset) || 0))];
  return list[await roll(`1d${list.length}`) - 1];
}

const note = (d, text) => { d.turn.log = [...d.turn.log, text].slice(-30); };
const applyPop = (d, delta) => Object.assign(d, shiftPopularity(d, delta));
const applyCourt = (d, delta) => Object.assign(d, shiftCourt(d, delta));
function loseBuilding(d, id) {
  if (!id) return null;
  d.buildings = d.buildings.filter(b => b !== id);
  delete d.assign?.[id];
  if (d.offTerrain === id) d.offTerrain = null;
  return construcaoOf(id)?.name ?? id;
}

/* ---------- permissões ---------- */

/** Manda no domínio: o mestre e quem controla o regente ou alguém do conselho. */
export const canRule = (d, user = game.user) => !!user?.isGM || administrators(d).some(id => game.actors.get(id)?.testUserPermission(user, 'OWNER'));
const mustRule = (d, user) => { if (!canRule(d, user)) throw new Error('Só quem administra o domínio (ou o mestre) faz isso.'); };
const gmOnly = (user, what = 'isso') => { if (!user.isGM) throw new Error(`Só o mestre faz ${what}.`); };
/** O regente tem Âmago de Escultor? */
export const sculptorRegent = d => { const a = d?.regentId && game.actors.get(d.regentId); return !!a && hasPower(a, 'Âmago de Escultor'); };
const found = id => { const d = getDomain(id); if (!d) throw new Error('Domínio não encontrado.'); return d; };

/** Gasta uma ação de domínio (o mestre pode pular com `free`). */
function useAction(d, free) {
  if (free) return;
  if (d.turn.noActions) throw new Error('Neste turno não dá para fazer ações de domínio (os mortos vagam pela terra!).');
  if (actionsLeft(d) <= 0) throw new Error('Sem ações de domínio neste turno.');
  d.turn.actions += 1;
}
function spend(d, lo, free) {
  if (free || !lo) return 0;
  if (d.treasury < lo) throw new Error(`O tesouro tem ${d.treasury} LO; precisa de ${lo} LO.`);
  d.treasury = Math.round((d.treasury - lo) * 100) / 100;
  return lo;
}
const canSpend = (d, lo) => d.treasury >= lo;

/* ---------- ações ---------- */

const OPS = {
  /**
   * Novo domínio: T$ 5.000 + Nobreza CD 20 (paga na falha). O mestre pode criar sem custo um domínio conquistado
   * com as estatísticas que quiser (`free` com `level`, `corte`, `popularity`, `treasury`).
   */
  async create({ name, regentId, terrain = 'planicie', river = false, mystic = false, mysticElement = false, racial = false, coexistsWith = null, success = true, payer = null, free = false, level = 1, corte = 'inexistente', popularity = 2, treasury = 0, council = [], draftId = null }, user) {
    if (draftId) store.draft(draftId);
    const regent = game.actors.get(regentId);
    if (regent?.type !== 'character') throw new Error('Escolha o personagem regente.');
    if (!user.isGM && !regent.testUserPermission(user, 'OWNER')) throw new Error('Você só cria domínios para os seus personagens.');
    if (free && !user.isGM) throw new Error('Só o mestre cria domínios sem custo.');
    const cost = free ? 0 : CREATE_COST;
    const paidBy = cost ? await pay(payer, cost, user) : null;
    if (!success) return { ok: false, cost, paidBy };
    const d = normalizeDomain({
      id: foundry.utils.randomID(), name, regentId, terrain, river, mystic, mysticElement, racial, coexistsWith,
      level: free ? level : 1, corte: free ? corte : 'inexistente', popularity: free ? popularity : 2, treasury: free ? treasury : 0, council: free ? council : [], turn: { n: 1 }
    });
    if (draftId) await store.found(draftId, d);
    else await saveDomains([...getDomains(), d]);
    await syncDomains(domainPeople(d));
    return { ok: true, cost, paidBy, id: d.id };
  },

  /** Mestre: muda qualquer característica (conquista, eventos jogados como aventura, correções). */
  async patch({ id, data = {} }, user) {
    gmOnly(user, 'ajustes livres');
    const before = domainPeople(found(id));
    const d = await patchDomain(id, x => ({ ...x, ...data, turn: data.turn ? { ...x.turn, ...data.turn } : x.turn }));
    await syncDomains(before);
    return { ok: true, domain: d };
  },

  async rename({ id, name }, user) { mustRule(found(id), user); await patchDomain(id, x => ({ ...x, name })); return { ok: true }; },

  async notes({ id, notes }, user) { mustRule(found(id), user); await patchDomain(id, x => ({ ...x, notes })); return { ok: true }; },

  async remove({ id }, user) {
    gmOnly(user, 'o fim de um domínio');
    const d = found(id);
    await saveDomains(getDomains().filter(x => x.id !== id));
    await syncDomains(domainPeople(d));
    return { ok: true };
  },

  /** Escolha de uma construção (Pátio de treinamento: ataque ou proficiência). */
  async choice({ id, building, value }, user) {
    mustRule(found(id), user);
    await patchDomain(id, x => ({ ...x, choices: { ...x.choices, [building]: value || null } }));
    await syncDomains();
    return { ok: true };
  },

  /** Regra opcional "Domínios e o Grupo": cada construção beneficia um personagem (mestre decide). */
  async assign({ id, building, actorId }, user) {
    gmOnly(user, 'a divisão das construções');
    const before = found(id);
    await patchDomain(id, x => { const assign = { ...x.assign }; if (actorId && actorId !== x.regentId) assign[building] = actorId; else delete assign[building]; return { ...x, assign }; });
    await syncDomains(domainPeople(before));
    return { ok: true };
  },

  /** Mestre: dá ao domínio uma estrutura única da aventura, sem custo, sem teste e sem ocupar lote. */
  async grant({ id, building }, user) {
    gmOnly(user, 'a entrega de estruturas únicas');
    const d = structuredClone(found(id));
    const check = canGrant(d, building);
    if (!check.ok) throw new Error(check.reason);
    d.buildings.push(building);
    note(d, `Estrutura única: ${construcaoOf(building).name}.`);
    await saveOne(d);
    return { ok: true };
  },

  /** Gasta ajudas de uma vez por turno (Templo-Biblioteca de Tibar, Orquestra Vazia), já usadas num teste. */
  async boon({ id, boons = [] }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    const left = boonsLeft(d).filter(c => boons.includes(c.id));
    if (!left.length) return { ok: false };
    d.turn.boons.push(...left.map(c => c.id));
    note(d, `Usou ${left.map(c => c.name).join(' e ')}.`);
    await saveOne(d);
    return { ok: true };
  },

  /** Conselheiro numa vaga livre (a corte comum ou rica os traz automaticamente). */
  async advisor({ id, advisor }, user) {
    const d = found(id);
    mustRule(d, user);
    if (!conselheiroOf(advisor)) throw new Error('Conselheiro desconhecido.');
    if (d.advisors.includes(advisor)) throw new Error('Esse conselheiro já está na corte.');
    if (d.advisors.length >= corteOf(d.corte).advisors) throw new Error('Sem vaga: troque um conselheiro com a ação aumentar corte.');
    await patchDomain(id, x => ({ ...x, advisors: [...x.advisors, advisor] }));
    return { ok: true };
  },

  /* ----- turno ----- */

  /** Etapa um: evento (nível 3+). `roll` é o d% já rolado; `rolls` fixa os dados dos efeitos. */
  async event({ id, roll: d100 = null, rolls = {} }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (d.turn.eventDone) throw new Error('O evento deste turno já foi rolado.');
    d.turn.eventDone = true;
    if (d.level < 3) { note(d, 'Sem evento: domínio pequeno demais (nível 1 ou 2).'); await saveOne(d); return { ok: true, event: null }; }
    const raw = await roll('1d100', d100);
    const mod = eventRollMod(d);
    const ev = eventByRoll(raw + mod);
    const out = { ok: true, raw, mod, event: ev.id, name: ev.name, effects: [] };
    const fx = t => { out.effects.push(t); note(d, `${ev.name}: ${t}`); };
    switch (ev.id) {
      case 'dragao': {
        if (d.level > 1) { d.level -= 1; fx(`nível ${d.level}`); }
        const lost = loseBuilding(d, await randomBuilding(d, rolls.building));
        if (lost) fx(`construção destruída: ${lost}`);
        const n = await roll('1d6', rolls.units);
        d.units = loseUnits(d.units, n); fx(`${n} unidades perdidas`);
        break;
      }
      case 'peste': {
        applyPop(d, -1); fx('popularidade −1');
        const n = await roll('1d3+1', rolls.units);
        d.units = loseUnits(d.units, n); fx(`${n} unidades perdidas`);
        break;
      }
      case 'fenomeno-natural': {
        const s = await roll('1d6', rolls.sub); out.sub = s;
        if (s === 1) { if (d.level > 1) d.level -= 1; fx(`desastre: nível ${d.level}`); }
        else if (s <= 3) { const lost = loseBuilding(d, await randomBuilding(d, rolls.building)); fx(lost ? `construção destruída: ${lost}` : 'nenhuma construção a perder'); }
        else { const v = await roll('1d6', rolls.loss); d.turn.incomeMod -= v; fx(`ganhos −${v} LO neste turno`); }
        break;
      }
      case 'fenomeno-magico': {
        const s = await roll('1d6', rolls.sub); out.sub = s;
        if (s === 1) { d.turn.noActions = true; fx('sem ações de domínio neste turno'); }
        else if (s <= 3) { d.turn.mod -= 5; fx('−5 nas ações neste turno'); }
        else { d.turn.mod -= 2; fx('−2 nas ações neste turno'); }
        break;
      }
      case 'levante': applyPop(d, -2); fx('popularidade −2'); break;
      case 'regalia': {
        const s = await roll('1d6', rolls.sub); out.sub = s;
        if (s <= 2) { const v = await roll('1d6', rolls.gain); d.turn.incomeMod += v; fx(`+${v} LO neste turno`); }
        else if (s <= 4) { d.turn.mod += 2; fx('+2 nas ações neste turno'); }
        else { applyPop(d, 1); fx('popularidade +1'); }
        break;
      }
      case 'invasores': case 'saqueadores': case 'bandidos': {
        const lvl = d.level;
        const power = ev.id === 'bandidos' ? await roll(`2d4+${lvl}`, rolls.power) : await roll(`${lvl}d${ev.id === 'invasores' ? 12 : 8}`, rolls.power);
        const leader = await roll(ev.battle.leader, rolls.leader);
        d.events.push({ id: ev.id, key: foundry.utils.randomID(), power, leader, turn: d.turn.n });
        fx(`Poder ${power}, líder com Guerra +${leader}`);
        break;
      }
      case 'nenhum': fx('nada acontece'); break;
      default:
        d.events.push({ id: ev.id, key: foundry.utils.randomID(), turn: d.turn.n });
        fx('à espera de uma ação');
    }
    await saveOne(d);
    return out;
  },

  /** Etapa dois: impostos, rendimentos, manutenção e popularidade. `rolls`: { tax, buildings: {id: v}, corruption, caravan, pier }. */
  async taxes({ id, level = 'medios', rolls = {}, caravanTest = null, pierTest = null }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (d.turn.taxesDone) throw new Error('Os impostos deste turno já foram cobrados.');
    if (!d.mystic && !TAX_LABELS[level]) throw new Error('Escolha impostos baixos, médios ou altos.');
    const lines = [];
    const tax = await roll(taxRoll(d, level), rolls.tax);
    lines.push({ name: d.mystic ? 'Domínio místico (1 LO por nível)' : `Impostos ${TAX_LABELS[level].toLowerCase()}${d.revolt ? ' (revolta: 0)' : ''}`, value: tax });
    for (const b of buildingIncome(d)) {
      const value = await roll(b.formula, rolls.buildings?.[b.id]);
      d.turn.gains[b.id] = value;
      lines.push({ name: b.name, value });
    }
    const toll = tollBonus(d, level);
    if (toll) lines.push({ name: 'Posto de pedágio', value: toll });
    const corruption = d.events.filter(e => e.id === 'corrupcao').length;
    for (let i = 0; i < corruption; i++) lines.push({ name: 'Corrupção', value: -(await roll('1d6', rolls.corruption)) });
    if (d.turn.incomeMod) lines.push({ name: 'Eventos do turno', value: d.turn.incomeMod });
    if (d.caravan) {
      const c = caravanReturn(d.caravan.dice, caravanTest);
      const v = c.ok ? await roll(c.formula, rolls.caravan) : 0;
      lines.push({ name: `Caravana (CD ${c.dc}${caravanTest !== null ? `, teste ${caravanTest}` : ''})`, value: v });
      d.caravan = null;
    }
    if (pierTest !== null && has(d, PIER.id)) {
      // O lingote da aposta pode sair do que acabou de entrar.
      if (d.treasury + lines.reduce((s, l) => s + l.value, 0) < PIER.cost) lines.push({ name: 'Píer dos Piratas: sem 1 LO para apostar', value: 0 });
      else {
        const won = Number(pierTest) >= PIER.dc ? await roll(PIER.gain, rolls.pier) : 0;
        lines.push({ name: `Píer dos Piratas (Jogatina ${pierTest} contra CD ${PIER.dc}${won ? `: +${won} LO` : ''}, aposta de ${PIER.cost} LO)`, value: won - PIER.cost });
      }
    }
    const income = lines.reduce((s, l) => s + l.value, 0);
    d.treasury = Math.round((d.treasury + income) * 100) / 100;
    // Manutenção: corte primeiro, depois as unidades (cada uma que não for paga é perdida).
    const up = upkeepOf(d);
    const upkeep = [];
    if (up.court) {
      if (d.treasury >= up.court) { d.treasury -= up.court; upkeep.push({ name: `Corte ${corteOf(d.corte).name.toLowerCase()}`, value: up.court }); }
      else { const from = corteOf(d.corte).name; applyCourt(d, -1); d.turn.mod -= 5; upkeep.push({ name: `Corte ${from.toLowerCase()} sem manutenção: vira ${corteOf(d.corte).name.toLowerCase()} e −5 nas ações neste turno`, value: 0 }); }
    }
    for (const u of up.units) {
      let kept = 0;
      for (let i = 0; i < u.count; i++) if (d.treasury >= u.each) { d.treasury -= u.each; kept += 1; }
      d.units[u.id] = kept;
      upkeep.push({ name: `${u.name} × ${kept}${kept < u.count ? ` (${u.count - kept} perdidas sem manutenção)` : ''}`, value: kept * u.each });
    }
    d.treasury = Math.round(d.treasury * 100) / 100;
    if (!d.mystic && level === 'baixos') applyPop(d, 1);
    if (!d.mystic && level === 'altos') applyPop(d, -1);
    d.turn.taxesDone = true;
    d.turn.income = income;
    d.turn.upkeep = upkeep.reduce((s, u) => s + u.value, 0);
    note(d, `Impostos: +${income} LO; manutenção ${d.turn.upkeep} LO.`);
    await saveOne(d);
    return { ok: true, lines, income, upkeep, treasury: d.treasury, popularity: d.popularity, corte: d.corte };
  },

  /** Fim do turno: consequências do que ficou sem resolver, bandidos, revolta, camponeses vão para casa. */
  async endTurn({ id, rolls = {} }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    const effects = [];
    const fx = t => effects.push(t);
    const keep = [];
    for (const e of d.events) {
      const name = eventoOf(e.id).name;
      if (e.id === 'monstro') { applyPop(d, -1); const lost = loseBuilding(d, await randomBuilding(d, rolls.building)); fx(`${name}: popularidade −1${lost ? `, construção destruída: ${lost}` : ''}`); }
      else if (e.id === 'intriga') { applyCourt(d, -1); applyPop(d, -1); fx(`${name}: corte e popularidade −1`); }
      else if (e.id === 'justica') { applyPop(d, -2); fx(`${name}: popularidade −2`); }
      else if (e.id === 'comercial') { const v = await roll('2d6', rolls.loss); d.treasury = Math.round((d.treasury - v) * 100) / 100; fx(`${name}: −${v} LO`); }
      else if (e.id === 'bandidos') { applyPop(d, -1); fx(`${name}: popularidade −1`); keep.push(e); }
      else if (e.id === 'corrupcao') keep.push(e);
      else if (e.id === 'invasores' || e.id === 'saqueadores') { fx(`${name}: a batalha não foi travada (o mestre resolve)`); keep.push(e); }
    }
    if (d.revolt) { const lost = loseBuilding(d, await randomBuilding(d, rolls.revolt)); fx(`Revolta${lost ? `: construção destruída: ${lost}` : ''}`); }
    if (d.units.camponeses) { delete d.units.camponeses; fx('Os camponeses voltam para casa'); }
    d.events = keep;
    d.turn = normalizeTurn({ n: d.turn.n + 1 });
    await saveOne(d);
    return { ok: true, effects, turn: d.turn.n };
  },

  /* ----- ações de domínio (`success` vem do teste de quem pediu) ----- */

  /** Aumentar corte (1 LO), diminuir ou trocar conselheiro (sem LO). Teste de Nobreza CD 20. */
  async court({ id, mode = 'up', advisor = null, replace = null, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'ações sem custo');
    if (mode === 'up' && d.corte === 'rica') throw new Error('A corte já é rica.');
    if (mode === 'down' && d.corte === 'inexistente') throw new Error('Não há corte para diminuir.');
    if (mode === 'swap' && (!d.advisors.includes(replace) || !conselheiroOf(advisor) || d.advisors.includes(advisor))) throw new Error('Escolha o conselheiro que sai e o que entra.');
    if (mode === 'up' && !free && !canSpend(d, 1)) throw new Error(`O tesouro tem ${d.treasury} LO; precisa de 1 LO.`);
    useAction(d, free);
    const cost = spend(d, mode === 'up' ? 1 : 0, free);
    if (success) {
      if (mode === 'up') applyCourt(d, 1);
      if (mode === 'down') applyCourt(d, -1);
      if (mode === 'swap') d.advisors = d.advisors.map(a => (a === replace ? advisor : a));
    }
    note(d, `Corte (${mode}): ${success ? 'feito' : 'falhou'}.`);
    await saveOne(d);
    return { ok: success, cost, corte: d.corte };
  },

  /** Construir: custo em LO (pago na falha), teste do grupo da construção contra CD 20 + nível. */
  async build({ id, building, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'construções sem custo');
    const sculptor = sculptorRegent(d);
    const check = canBuild(d, building, sculptor);
    if (!check.ok) throw new Error(check.reason);
    const c = construcaoOf(building);
    const price = buildCost(c, sculptor, d);
    if (!free && !canSpend(d, price)) throw new Error(`O tesouro tem ${d.treasury} LO; ${c.name} custa ${price} LO.`);
    useAction(d, free);
    const cost = spend(d, price, free);
    if (success) {
      if (usesOutpost(d, building)) d.offTerrain = building;
      d.buildings.push(building);
    }
    note(d, `Construir ${c.name}: ${success ? 'pronto' : 'falhou'} (${cost} LO).`);
    await saveOne(d);
    return { ok: success, cost };
  },

  /** Mestre: tira uma construção (destruída por aventura, erro de lançamento…). */
  async demolish({ id, building }, user) {
    gmOnly(user, 'a remoção de construções');
    await patchDomain(id, x => { loseBuilding(x, building); return x; });
    await syncDomains();
    return { ok: true };
  },

  /** Convocar camponeses: 1d6 unidades até o fim do turno, popularidade −1, 1 LO. */
  async levy({ id, rolls = {}, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'ações sem custo');
    if (!free && !canSpend(d, 1)) throw new Error(`O tesouro tem ${d.treasury} LO; precisa de 1 LO.`);
    useAction(d, free);
    spend(d, 1, free);
    const n = await roll('1d6', rolls.units) + (has(d, 'a-guarda-de-karst') ? 1 : 0);
    d.units.camponeses = (d.units.camponeses ?? 0) + n;
    applyPop(d, -1);
    note(d, `Convocar camponeses: ${n} unidades.`);
    await saveOne(d);
    return { ok: true, units: n, popularity: d.popularity, revolt: d.revolt };
  },

  /** Extorquir: Intimidação CD 20 + nível; 1d6 + nível LO e popularidade −1. */
  async extort({ id, success = true, rolls = {}, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    useAction(d, free && user.isGM);
    let gain = 0;
    if (success) {
      gain = await roll(`1d6+${d.level}`, rolls.gain);
      d.treasury = Math.round((d.treasury + gain) * 100) / 100;
      applyPop(d, -1);
    }
    note(d, `Extorquir: ${success ? `+${gain} LO` : 'falhou'}.`);
    await saveOne(d);
    return { ok: success, gain, popularity: d.popularity, revolt: d.revolt };
  },

  /** Festival: Atuação CD 20 + nível, 1 LO; popularidade +1. */
  async festival({ id, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'ações sem custo');
    if (d.mystic) throw new Error('Domínios místicos não têm popularidade.');
    if (!free && !canSpend(d, 1)) throw new Error(`O tesouro tem ${d.treasury} LO; precisa de 1 LO.`);
    useAction(d, free);
    const cost = spend(d, 1, free);
    if (success) applyPop(d, 1);
    note(d, `Festival: ${success ? 'popularidade +1' : 'falhou'}.`);
    await saveOne(d);
    return { ok: success, cost, popularity: d.popularity, revolt: d.revolt };
  },

  /** Finanças: Nobreza CD 20; T$ 1.000 = 1 LO, nos dois sentidos. */
  async finance({ id, direction = 'toLO', amount = 1, wallet = null, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    const lo = Math.max(0, Math.floor(Number(amount) || 0));
    if (!lo) throw new Error('Diga quantos lingotes.');
    if (direction === 'toLO' && !canPay(wallet, lo * LO)) throw new Error(`${walletOf(wallet)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(lo * LO))}.`);
    if (direction === 'toTibares' && d.treasury < lo) throw new Error(`O tesouro tem ${d.treasury} LO.`);
    useAction(d, free && user.isGM);
    let by = null;
    if (success) {
      if (direction === 'toLO') { by = await pay(wallet, lo * LO, user); d.treasury += lo; }
      else { d.treasury -= lo; by = await receive(wallet, lo * LO, user); }
    }
    note(d, `Finanças: ${success ? `${lo} LO ${direction === 'toLO' ? 'para o tesouro' : 'para tibares'}` : 'falhou'}.`);
    await saveOne(d);
    return { ok: success, lo, by, treasury: d.treasury };
  },

  /** Governar: Nobreza CD 20 + 2 × próximo nível, 5 × próximo nível LO (pago na falha); uma vez por turno. */
  async govern({ id, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'ações sem custo');
    if (d.turn.governed && !free) throw new Error('Governar só uma vez por turno de domínio.');
    const g = governCost(d, coexistLevel(d));
    if (!g) throw new Error('O domínio já está no nível máximo para este terreno.');
    if (!free && !canSpend(d, g.cost)) throw new Error(`O tesouro tem ${d.treasury} LO; governar custa ${g.cost} LO.`);
    useAction(d, free);
    const cost = spend(d, g.cost, free);
    d.turn.governed = true;
    if (success) d.level = g.level;
    note(d, `Governar: ${success ? `nível ${d.level}` : 'falhou'} (${cost} LO).`);
    await saveOne(d);
    return { ok: success, cost, level: d.level };
  },

  /** Recrutar tropas: sem teste, até o nível do domínio por ação. */
  async recruit({ id, unit, count = 1, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (free) gmOnly(user, 'ações sem custo');
    const check = canRecruit(d, unit, count);
    if (!check.ok) throw new Error(check.reason);
    if (!free && !canSpend(d, check.cost)) throw new Error(`O tesouro tem ${d.treasury} LO; precisa de ${check.cost} LO.`);
    useAction(d, free);
    const cost = spend(d, check.cost, free);
    d.units[unit] = (d.units[unit] ?? 0) + Math.floor(Number(count));
    note(d, `Recrutar ${unidadeOf(unit).name} × ${count} (${cost} LO).`);
    await saveOne(d);
    return { ok: true, cost, units: d.units[unit] };
  },

  /** Caravançará: gasta até 1d4 LO por nível (um dado por nível no máximo); volta na próxima etapa de impostos. */
  async caravan({ id, dice = 1, rolls = {}, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    if (!has(d, 'caravancara')) throw new Error('O domínio não tem caravançará.');
    if (d.caravan) throw new Error('Já há uma caravana na estrada.');
    const n = Math.max(1, Math.min(d.level, Math.floor(Number(dice) || 1)));
    const cost = await roll(`${n}d4`, rolls.cost);
    if (!free && !canSpend(d, cost)) throw new Error(`O tesouro tem ${d.treasury} LO; a caravana custa ${cost} LO.`);
    useAction(d, free && user.isGM);
    spend(d, cost, free && user.isGM);
    d.caravan = { dice: n, cost };
    note(d, `Caravana: ${n}d4 = ${cost} LO.`);
    await saveOne(d);
    return { ok: true, dice: n, cost, dc: 20 + n };
  },

  /** Resolver um evento com uma ação e um teste (CD 25 + 2 × nível). */
  async resolve({ id, key, success = true, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    const e = d.events.find(x => x.key === key);
    if (!e) throw new Error('Evento não encontrado.');
    if (eventoOf(e.id).battle) throw new Error('Este evento se resolve com uma batalha.');
    useAction(d, free && user.isGM);
    if (success) {
      d.events = d.events.filter(x => x.key !== key);
      if (e.id === 'corrupcao') applyCourt(d, -1);
    }
    note(d, `${eventoOf(e.id).name}: ${success ? 'resolvido' : 'o teste falhou'}.`);
    await saveOne(d);
    return { ok: success, corte: d.corte };
  },

  /** Mestre: aceita ou ignora um evento (questão diplomática, por exemplo) e o tira da lista. */
  async dismiss({ id, key }, user) {
    gmOnly(user, 'isso');
    await patchDomain(id, x => ({ ...x, events: x.events.filter(e => e.key !== key) }));
    return { ok: true };
  },

  /**
   * Batalha simplificada contra um evento (ou inimigos à mão: `enemyPower`, `enemyLeader`).
   * `regentTest`: Guerra do regente já rolada (sem os bônus de Poder e Fortificação); `enemyRoll`: d20 do líder.
   * `helpers`: Poder de quem ajuda. Bandidos gastam uma ação; invasores não.
   */
  async battle({ id, key = null, regentTest, enemyRoll = null, helpers = 0, enemyPower = null, enemyLeader = null, rolls = {}, free = false }, user) {
    const d = structuredClone(found(id));
    mustRule(d, user);
    const e = key ? d.events.find(x => x.key === key) : null;
    if (key && !e) throw new Error('Evento não encontrado.');
    if (e?.id === 'bandidos') useAction(d, free && user.isGM);
    const power = armyPower(d) + (Number(helpers) || 0);
    const foe = Number(e?.power ?? enemyPower) || 0;
    const mods = battleMods({ power, enemyPower: foe, fort: fortification(d) });
    const regent = Number(regentTest) + mods.regentBonus;
    const enemyD20 = await roll('1d20', enemyRoll);
    const enemy = enemyD20 + (Number(e?.leader ?? enemyLeader) || 0) + mods.enemyBonus;
    const res = battleOutcome(regent - enemy);
    const fx = [];
    if (res.loot) { const v = await roll(res.loot, rolls.loot); d.treasury += v; fx.push(`+${v} LO de espólios`); }
    if (res.units) { const n = await roll(res.units, rolls.units); d.units = loseUnits(d.units, n); fx.push(`${n} unidades perdidas`); }
    if (res.lo) { const v = await roll(res.lo, rolls.lo); d.treasury = Math.round((d.treasury - v) * 100) / 100; fx.push(`−${v} LO`); }
    if (res.building) { const lost = loseBuilding(d, await randomBuilding(d, rolls.building)); if (lost) fx.push(`construção destruída: ${lost}`); }
    if (res.level && d.level > 1) { d.level -= 1; fx.push(`nível ${d.level}`); }
    if (e && (res.win || e.id !== 'bandidos')) d.events = d.events.filter(x => x.key !== key);
    note(d, `Batalha${e ? ` (${eventoOf(e.id).name})` : ''}: ${res.name}. ${fx.join(', ')}`);
    await saveOne(d);
    return { ok: true, ...res, regent, enemy, power, enemyPower: foe, mods, effects: fx };
  },

  async sync() { await syncDomains(); return { ok: true }; }
};

async function saveOne(d) {
  const list = getDomains();
  const i = list.findIndex(x => x.id === d.id);
  if (i < 0) throw new Error('Domínio não encontrado.');
  const before = domainPeople(list[i]);
  list[i] = normalizeDomain(d);
  await saveDomains(list);
  await syncDomains(before);
  return list[i];
}

export async function runOp(op, payload = {}, user = game.user) {
  const fn = OPS[op];
  if (!fn) throw new Error(`Ação desconhecida: ${op}`);
  return fn(payload, user ?? game.user);
}
export const domainOp = (op, payload = {}) => (game.user?.isGM ? runOp(op, payload, game.user) : gmCall('dominios.op', { op, payload }));

/* ---------- com teste (rolado por quem pede) ---------- */

/** Bônus do teste de uma ação de domínio para o personagem: modificador do domínio, conselheiro e extra. */
export function actionBonus(d, actor, skill, extra = 0) {
  const s = actor?.system?.pericias?.[skill];
  const adv = advisorBonus(d, skill, { trained: !!s?.treinado, level: actorLevel(actor) || 1 });
  return { total: actionMod(d).total + adv + (Number(extra) || 0), advisor: adv, mod: actionMod(d) };
}

/** `boons`: ajudas das estruturas únicas usadas neste teste (`boonDice`). */
export async function rollDomainSkill(actor, { skill = 'nobr', dc = 20, bonus = 0, title = 'Domínio', boons = [] } = {}) {
  if (!actor) throw new Error('Abra pela ficha do regente para rolar o teste.');
  const s = actor.system?.pericias?.[skill];
  const label = s?.label ? game.i18n.localize(s.label) : skill;
  const { die, plus } = boonDice(boons);
  const formula = `${die} + ${Number(s?.value) || 0}${bonus ? ` + ${Number(bonus) || 0}` : ''}${plus ? ` + ${plus}` : ''}`;
  const { total, success } = await rollAsOwner(actor, { formula, tool: 'dominios', title, label, dc });
  return { total, success };
}

const tib = v => formatTC(toTC(v));

export async function createDomain({ actor, name, terrain, river, mystic, mysticElement, racial, coexistsWith, payer, bonus = 0, free = false, draftId = null, pronto = null }) {
  if (!actor) throw new Error('Abra pela ficha do futuro regente.');
  if (!free && !canPay(payer, CREATE_COST)) throw new Error(`${walletOf(payer)?.name ?? 'Quem paga'} não tem ${tib(CREATE_COST)}.`);
  const ready = free ? dominioProntoOf(pronto) : null;
  const given = ready ? { level: ready.level, corte: ready.corte, popularity: ready.popularity, treasury: ready.treasury, council: ready.council ? groupMembers().map(m => m.id) : [] } : {};
  const test = free ? { success: true } : await rollDomainSkill(actor, { skill: 'nobr', dc: CREATE_DC, bonus, title: `Criar ${name || 'domínio'}` });
  const res = await domainOp('create', { name, regentId: actor.id, terrain, river, mystic, mysticElement, racial, coexistsWith, success: test.success, payer, free, draftId, ...given });
  await postCard(actor, { tool: 'dominios', tone: res.ok ? 'success' : 'warning', title: res.ok ? `Domínio criado: ${name || 'domínio'}` : 'O domínio não saiu do papel', subtitle: actor.name, rows: [['Custo', res.cost ? `${tib(res.cost)}${res.paidBy ? ` pagos por ${res.paidBy}` : ''}` : 'sem custo']], note: res.ok ? (ready ? `${ready.source}. Nível ${ready.level}, popularidade inicial ${POPULARIDADES[ready.popularity].name.toLowerCase()}.` : 'Nível 1, corte inexistente, popularidade tolerada.') : 'Dá para tentar de novo com outra ação de domínio e outros T$ 5.000.' });
  return res;
}

/**
 * Ação de domínio com teste: rola a perícia com os bônus do domínio e manda a ação.
 * `op`, `payload`, `skill`, `dc`, `extra` (bônus próprio, como banhos públicos), `title`;
 * `boons`: ajudas de uma vez por turno a gastar neste teste, passe ou não.
 */
export async function domainAction({ actor, id, op, payload = {}, skill = 'nobr', dc = 20, extra = 0, bonus = 0, title = 'Ação de domínio', free = false, boons = [] }) {
  const d = getDomain(id);
  if (!d) throw new Error('Domínio não encontrado.');
  if (!free && actionsLeft(d) <= 0 && op !== 'battle') throw new Error('Sem ações de domínio neste turno.');
  // Sem o dinheiro das finanças, avisa antes de rolar e de gastar as ajudas do turno.
  if (op === 'finance' && payload.direction === 'toLO' && !canPay(payload.wallet, payload.amount * LO)) throw new Error(`${walletOf(payload.wallet)?.name ?? 'Quem paga'} não tem ${formatTC(toTC(payload.amount * LO))}.`);
  const b = actionBonus(d, actor, skill, Number(extra) + Number(bonus));
  const used = free ? [] : boonsLeft(d).map(c => c.id).filter(x => boons.includes(x));
  const test = free ? { success: true, total: null } : await rollDomainSkill(actor, { skill, dc, bonus: b.total, title: `${d.name}: ${title}`, boons: used });
  if (used.length) await domainOp('boon', { id, boons: used });
  const res = await domainOp(op, { id, ...payload, success: test.success, free });
  return { ...res, test };
}

export const domainCard = (actor, opts) => postCard(actor, { tool: 'dominios', ...opts });

export { PAGE, eventDC, POPULARIDADES, CORTES, beneficiaryOf, buildDC, governCost };

/* ---------- instalação ---------- */

export function installDominios() {
  store.install();
  Hooks.on('deleteActor', () => { if (isActiveGM()) syncDomains().catch(() => null); });
  // Estábulo dos Cavalariços: o bônus depende de o personagem já ser treinado em Cavalgar.
  Hooks.on('updateActor', (actor, change) => {
    if (!isActiveGM() || change?.system?.pericias?.cava === undefined || actor.type !== 'character') return;
    if (getDomains().some(d => has(d, 'estabulo-dos-cavalaricos') && administrators(d).includes(actor.id))) syncActorStructures(actor).catch(logError);
  });
}

