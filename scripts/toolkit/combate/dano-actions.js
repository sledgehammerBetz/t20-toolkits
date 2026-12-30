/**
 * Cálculo de dano por acerto — ganchos no Foundry (regras em dano-rules.js).
 *
 * - Troca o miolo do `Actor#applyDamageV2` do sistema 1.5.015: as rolagens de um cartão viram um acerto só, a RD da
 *   ficha não muda quando o ataque a ignora, e entram fortificação, chance de falha e as duas imunidades. Vale para os
 *   botões do sistema, a faixa de ataques, a resistência e o Painel do Mestre. Desligado (`danoCompleto`), roda o
 *   método do sistema, sem mudança nenhuma.
 * - Quem rola grava na rolagem (`roll.options.t20tk`) o que o cálculo precisa e a mensagem do sistema não traz:
 *   multiplicador do crítico, dados de Ataque Furtivo, ataque mágico, etiquetas da fonte.
 * - As chances saem uma vez por ataque e por alvo e ficam na mensagem: aplicar duas vezes não rola de novo.
 * - Janela Defesas (`openDefenses`): o que o Toolkit achou na ficha e o que o mestre ou o dono soma à mão.
 */
import { saveBonuses } from '../melhorias/ativacoes-rules.js';
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, messageItem, plainText, raceText } from '../core/t20.js';
import { classifyMessage } from '../core/events-rules.js';
import { toolkitDialog } from '../ui/dialog.js';
import { forgeCategory, currentUpgrades } from '../fabricacao/forja-rules.js';
import { isSpecificMagic } from '../fabricacao/forja-actions.js';
import { isEquipped } from '../melhorias/acessorios.js';
import { tokenDistance } from '../poderes/aura-actions.js';
import { getTableRules } from '../core/table-rules.js';
import { gearRD, stackFix } from './acumulo-rules.js';
import { effectItem, gearGeneralRD, gearTotals } from './acumulo-actions.js';
import {
  DAMAGE_TYPES, SOURCE_TAGS, tagLabel, readTerms, markTerms, readDefenses, fortTotal, missChances, rollChances, chanceText,
  sourceTags, ignoresSource, ignoresCondition, resolveDamage
} from './dano-rules.js';

export const SETTING_DAMAGE = 'danoCompleto';
export const DEFENSES_FLAG = 'defesas';
/** Quanto dos PV que faltam foi tirado por dano não letal. */
const NONLETHAL_FLAG = 'pvNaoLetal';
export const nonLethalOf = actor => Math.max(0, Number(actor?.flags?.[MODULE_ID]?.[NONLETHAL_FLAG]) || 0);
const tokenOf = actor => actor?.token ?? actor?.getActiveTokens?.(true, true)?.[0] ?? null;
const originType = e => { try { return e.origin ? fromUuidSync(e.origin)?.type ?? '' : ''; } catch { return ''; } };
/** Chave dos dados do ataque nas opções da rolagem. */
const CTX = 't20tk';

const log = error => console.error('[T20 Toolkit] Dano:', error);
export const damageOn = () => { try { return game.settings.get(MODULE_ID, SETTING_DAMAGE) !== false; } catch { return true; } };

export function registerDanoSettings() {
  game.settings.register(MODULE_ID, SETTING_DAMAGE, {
    name: 'Cálculo de dano completo',
    hint: 'Ao aplicar dano: RD contada uma vez por acerto, fortificação e chance de falha roladas por alvo, imunidade a dano de um tipo e imunidade à fonte inteira, crítico e furtivo separados do dano normal. Desligado: a conta do sistema.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

const d100 = () => 1 + Math.floor((CONFIG.Dice?.randomUniform?.() ?? Math.random()) * 100);

/* ---------- leitura da ficha ---------- */

const powers = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder');
const tormentaCount = actor => powers(actor).filter(p => fold(p.system?.subtipo) === 'tormenta').length;

/** Lefeu, lefou e aberrantes: imunes ao dano extra da matéria vermelha (JdA p. 167). */
export function isAberrant(actor) {
  if (!actor) return false;
  const names = [actor.name, raceText(actor), ...[...(actor.items ?? [])].filter(i => /imunidades aberrantes/.test(fold(i.name))).map(i => i.name)];
  return names.some(n => /\b(?:lefeu|lefou|aberrantes?)\b/.test(fold(n)));
}

/** Lefeu de verdade, sem os lefou: só eles ignoram a chance de falha da matéria vermelha e perdem as imunidades para o aço-rubi. */
export const isLefeu = actor => isAberrant(actor) && ![actor.name, raceText(actor)].some(n => /\blefou\b/.test(fold(n)));

const manualOf = actor => actor?.flags?.[MODULE_ID]?.[DEFENSES_FLAG] ?? {};

/** Tipos de dano a que os efeitos do item dão imunidade (Fonte Elemental). */
const elementsOf = item => [...(item.effects ?? [])].filter(e => !e.disabled).flatMap(e => [...(e.changes ?? [])]).map(c => /resistencias\.(\w+)\.imunidade$/.exec(c.key ?? '')?.[1]).filter(Boolean);

/** RD contra o próximo dano (esotérico de casco de monstro): sai no primeiro dano sofrido. */
export const NEXT_HIT = 'rdProximoDano';
const nextHitEffects = actor => [...(actor?.effects ?? [])].filter(e => !e.disabled && e.flags?.[MODULE_ID]?.[NEXT_HIT]);

/** Defesas de um personagem agora (saída de readDefenses). */
export function defensesOf(actor) {
  if (!actor) return readDefenses();
  const rd = gearGeneralRD(actor), next = nextHitEffects(actor);
  const items = [...(actor.items ?? [])].filter(i => ['poder', 'equipamento', 'arma'].includes(i.type)).map(i => {
    const cat = i.type === 'equipamento' ? forgeCategory(i) : null;
    const st = cat ? currentUpgrades(i) : { material: '', enchants: [] };
    return { name: i.name, type: i.type, equipped: isEquipped(i), cat, material: st.material, enchants: st.enchants, rd: rd.get(i.id) ?? 0, proxima: Math.max(0, ...next.filter(e => effectItem(actor, e) === i).map(e => Number(e.flags[MODULE_ID][NEXT_HIT]) || 0)), text: actor.type === 'npc' && i.type === 'poder' ? plainText(i.system?.description?.value) : '', imunes: fold(i.name).startsWith('fonte elemental') ? elementsOf(i) : [] };
  });
  const effects = [...(actor.appliedEffects ?? actor.effects ?? [])].filter(e => !e.disabled && !e.flags?.tormenta20?.onuse)
    .map(e => ({ name: e.name, changes: e.changes ?? [], magia: /magias?\b/.test(e.origin ?? '') || originType(e) === 'magia' }));
  const def = readDefenses({
    items, effects, statuses: [...(actor.statuses ?? [])], ic: [...(actor.system?.tracos?.ic?.value ?? [])],
    tormenta: tormentaCount(actor), npc: actor.type === 'npc', texto: plainText(actor.system?.detalhes?.resistencias ?? ''), manual: manualOf(actor)
  });
  // Mesa sem a regra do melhor item: os itens contam como um só, somados.
  if (def.rdItens.length > 1 && !getTableRules().itemStack) {
    const sum = k => def.rdItens.reduce((n, r) => n + r[k], 0);
    def.rdItens = [{ label: def.rdItens.map(r => r.label).join(' + '), total: sum('total'), kaiju: sum('kaiju'), prata: sum('prata'), proxima: sum('proxima') }];
  }
  return def;
}

/* ---------- dados do ataque na rolagem ---------- */

const IGNORES_ALL = /^(?:rompedor da realidade|a espada-deus)$/;
/** Dá faro: o poder Faro, a raça ou a habilidade racial que o traz no texto (Sentidos Selvagens, Sentidos de Predador, tipo Animal). */
const SMELL = i => (i.type === 'poder' && fold(i.name) === 'faro')
  || ((i.type === 'race' || (i.type === 'poder' && ['racial', 'ability'].includes(i.system?.tipo))) && /\bfaro\b/.test(fold(plainText(i.system?.description?.value))));

/** O que o ataque tem de especial: { mágico, camuflagem ignorada, crítico contra lefeu... }. */
export function attackContext(actor, item, message = null) {
  const st = item && forgeCategory(item) ? currentUpgrades(item) : { material: '', enchants: [] };
  const piedosa = st.enchants.includes('merciful') && !item.flags?.[MODULE_ID]?.piedosaOff;
  const used = (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description)).join('|');
  const name = fold(item?.name);
  const weapon = item?.type === 'arma';
  const tags = sourceTags(item);
  const naoletal = weapon && (piedosa || /\bbrando\b/.test(used)
    || (name.startsWith('ataque desarmado') && !hasPower(actor, 'Estilo Desarmado') && !hasPower(actor, 'Briga')));
  if (naoletal) tags.push('naoletal');
  return {
    arma: weapon, tags, naoletal,
    magico: tags.includes('magico') || (weapon && (!!st.enchants.length || ['dark-wood', 'bib-hajalbar'].includes(st.material) || isSpecificMagic(item))),
    prata: st.material === 'silver',
    materia: st.material === 'red-matter',
    converte: weapon && st.enchants.includes('energy') ? 'essencia' : '',
    maldicoes: weapon ? [...(item?.flags?.[MODULE_ID]?.maldicoes ?? [])] : [], contraTipo: item?.flags?.[MODULE_ID]?.maldicaoTipo ?? '',
    incorporeo: !!(actor && item?.type === 'arma' && defensesOf(actor).incorporeo),
    contra: actor?.system?.detalhes?.tipo ?? '',
    danoLefeu: item?.type === 'magia' && used.includes('aco-rubi'),
    critLefeu: weapon && (st.material === 'ruby-steel' || name.startsWith('katana da determinacao') || /destruir anticriacao/.test(used)),
    ignoraImunidade: IGNORES_ALL.test(name) || [...(actor?.effects ?? [])].some(e => !e.disabled && fold(e.name).startsWith('trazemos a luz')) ? ['critico'] : [],
    atk: {
      ignoraCamuflagem: weapon && st.enchants.includes('seeking'),
      ignoraFortificacao: IGNORES_ALL.test(name),
      faro: [...(actor?.items ?? [])].some(SMELL),
      reduzCamuflagem: (weapon && item.system?.proposito === 'disparo' && hasPower(actor, 'Arquearia de Lariandhas') ? 20 : 0) + (hasPower(actor, 'Visão Noturna') ? 10 : 0),
      cego: !!actor?.statuses?.has?.('cego'),
      lefeu: isLefeu(actor),
      repete: hasPower(actor, 'Sentidos Aguçados') || hasPower(actor, 'Olhos do Vigia')
    }
  };
}

/** Dados de Ataque Furtivo que a ficha tem: ['3d6']. */
export function sneakFormulas(actor) {
  return powers(actor).filter(p => fold(p.name).startsWith('ataque furtivo')).flatMap(p => {
    const change = [...(p.effects ?? [])].flatMap(e => [...(e.changes ?? [])]).find(c => c.key === 'dano');
    const raw = change?.value === 'roll' || !change ? p.system?.rolls?.find(r => r.type === 'dano')?.parts?.[0]?.[0] : change.value;
    if (!raw) return [];
    try { return [new Roll(String(raw), p.getRollData?.() ?? actor.getRollData()).formula]; } catch (error) { log(error); return []; }
  });
}

const damageRolls = message => (message?.rolls ?? []).filter(r => r?.options?.type === 'damage');

/** Dados de Ataque Furtivo usados neste ataque. A arma Assassina os aumenta para d8. */
function sneakDice(actor, message) {
  const used = (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description)).filter(n => n.includes('furtivo'));
  if (!used.length) return [];
  const list = sneakFormulas(actor);
  return used.some(n => n.includes('com assassina')) ? list.map(f => f.replace(/d6/g, 'd8')) : list;
}

/** Grava nas rolagens de dano da mensagem os dados do ataque. */
function stampRolls(message, actor, item) {
  const rolls = damageRolls(message);
  if (!rolls.length || rolls.some(r => r.options[CTX])) return;
  const sys = message.flags?.tormenta20?.itemData ?? {};
  const crit = !!classifyMessage({ t20: message.flags?.tormenta20 ?? {}, rolls: message.rolls ?? [], itemType: item?.type ?? null })?.attack?.critical;
  const base = { ...attackContext(actor, item, message), k: foundry.utils.randomID(), critico: crit ? Math.max(2, Number(sys.criticoX) || 2) : 0, ator: actor?.uuid ?? '', item: item?.uuid ?? '' };
  base.lancinante = crit && Object.values(sys.upgrades ?? {}).includes('lancinating') && game.settings.get('tormenta20', 'lancinatingVersion') !== 'revised';
  const extras = [...sneakDice(actor, message).map(formula => ({ marca: 'furtivo', formula })), ...(base.materia ? [{ marca: 'materia', formula: '1d6' }] : [])];
  for (const r of rolls) r.options[CTX] = { ...base, marcas: markTerms(r.terms, extras) };
  message.updateSource({ rolls: message.rolls.map(r => JSON.stringify(r)) });
}

/* ---------- chances ---------- */

const memo = new Map();
const hasExtra = parts => parts.some(p => p.critico > 0 || p.furtivo > 0);
const partsOf = (rolls, type) => rolls.flatMap(r => {
  const ctx = r.options?.[CTX] ?? {}, parts = readTerms(r.terms ?? [], ctx, type);
  // Energética: todo o dano causado vira essência.
  return ctx.converte ? parts.map(p => (p.type in DAMAGE_TYPES || p.type === 'dano' ? { ...p, type: ctx.converte } : p)) : parts;
});

/** Faro só vale em alcance curto (JdA p. 229). Sem os dois tokens em cena, vale. */
function nearBy(uuid, target) {
  const doc = uuid ? fromUuidSync(uuid) : null, a = tokenOf(doc?.actor ?? doc), b = tokenOf(target);
  return !a || !b || a.parent !== b.parent || tokenDistance(a, b) <= 9.01;
}

/** Rola as chances de um alvo contra as rolagens dadas; null quando nada se aplica. */
export function chanceFor(actor, ctx, { extra = false } = {}) {
  const def = defensesOf(actor), atk = { ...(ctx.atk ?? {}) };
  if (atk.faro) atk.faro = nearBy(ctx.ator, actor);
  const c = rollChances({ def, atk, ataque: !!ctx.arma, extra, forcado: forcedCrit(actor, ctx).length > 0, repete: !!ctx.atk?.repete }, d100);
  return c.falhas.length || c.fort ? c : null;
}

/** Chances de um alvo para uma mensagem de ataque (chamado por quem rola, com os alvos marcados). */
export function chanceForMessage(message, actor) {
  if (!damageOn() || !actor) return null;
  const rolls = damageRolls(message);
  const item = messageItem(message.speakerActor, message);
  const ctx = rolls[0]?.options?.[CTX] ?? attackContext(message.speakerActor, item, message);
  return chanceFor(actor, ctx, { extra: hasExtra(partsOf(rolls)) });
}

/** Chances já roladas para este ataque e este alvo (cartão ou memória), ou rola agora. */
function chanceOnApply(actor, ctx, parts) {
  if (!ctx?.k) return null;
  const key = `${ctx.k}|${actor.uuid}`;
  if (memo.has(key)) return memo.get(key);
  const message = [...(game.messages?.contents ?? [])].slice(-200).reverse().find(m => (m.rolls ?? []).some(r => r.options?.[CTX]?.k === ctx.k));
  const card = message?.flags?.[MODULE_ID]?.ataque;
  const target = card?.targets?.find(t => t.actor === actor.uuid);
  const c = target ? card.chances?.[target.id] ?? null : chanceFor(actor, ctx, { extra: hasExtra(parts) });
  if (memo.size > 300) memo.clear();
  memo.set(key, c);
  return c;
}

/* ---------- calcular e aplicar ---------- */

const forcedCrit = (actor, ctx) => [...(ctx.ignoraImunidade ?? []), ...(ctx.critLefeu && isLefeu(actor) ? ['critico'] : [])];

function compute(actor, rolls, mult, { type = 'dano', chance } = {}) {
  const ctx = rolls.find(r => r.options?.[CTX])?.options[CTX] ?? {};
  const parts = partsOf(rolls, type);
  const magico = !!ctx.magico || (!!ctx.prata && ['esp', 'mor'].includes(actor.system?.detalhes?.tipo));
  const out = resolveDamage({
    parts, mult, resistencias: actor.system?.tracos?.resistencias ?? {}, def: defensesOf(actor),
    rdIgnorada: Math.max(0, ...rolls.map(r => Math.abs(Number(r.options?.rd) || 0))),
    ctx: { ...ctx, magico, ignoraImunidade: forcedCrit(actor, ctx), ignoraDanoImune: !!ctx.danoLefeu && isLefeu(actor), aberrante: isAberrant(actor) },
    chance: chance === undefined && mult > 0 ? chanceOnApply(actor, ctx, parts) : chance ?? null
  });
  // Maldições da arma: Avarenta arredonda o dano para o múltiplo de 10; Pró-Criatura cura o tipo escolhido.
  if (mult > 0 && ctx.maldicoes?.length) {
    if (ctx.maldicoes.includes('procriatura') && ctx.contraTipo && ctx.contraTipo === actor.system?.detalhes?.tipo) {
      Object.assign(out, { heal: out.heal + out.damage, damage: 0, byType: {} });
      out.notes.push('Pró-Criatura: o dano virou cura');
    } else if (ctx.maldicoes.includes('avarenta') && out.damage % 10) {
      out.notes.push(`Avarenta: ${out.damage} vira ${out.damage - (out.damage % 10)}`);
      out.damage -= out.damage % 10;
    }
  }
  return { out, ctx };
}

/** Quanto as rolagens tirariam do personagem, sem aplicar. `chance`: null para não contar as chances. */
export const previewRolls = (actor, rolls, mult = 1, chance = null) => compute(actor, rolls, mult, { chance }).out;

/** Motivos do último cálculo, para quem aplicou mostrar no cartão. */
const lastNotes = new WeakMap();
export const notesOf = actor => lastNotes.get(actor) ?? [];

async function commit(actor, out, ctx, mult) {
  const { pv, pm } = actor.system.attributes;
  const loss = out.damage + out.loss;
  const temp = Math.min(Number(pv.temp) || 0, loss);
  const cur = Number(pv.value) || 0, min = Number(pv.min) || 0, now = Math.clamp(cur + out.heal - (loss - temp), pv.min, pv.max);
  const updates = {
    'system.attributes.pv.temp': (Number(pv.temp) || 0) - temp + out.tempHP,
    'system.attributes.pv.value': now,
    'system.attributes.pm.temp': (Number(pm.temp) || 0) + out.tempMP,
    'system.attributes.pm.value': Math.clamp(pm.value + out.manaGain, pm.min, pm.max)
  };
  // Quanto dos PV perdidos foi por dano não letal (JdA p. 236). Letal além do mínimo de PV come a parte não letal.
  const soft = nonLethalOf(actor), over = Math.max(0, min - (cur + out.heal - (loss - temp)));
  const next = ctx.naoletal ? soft + Math.max(0, cur - now) : Math.max(0, soft - over);
  if (next !== soft) updates[`flags.${MODULE_ID}.${NONLETHAL_FLAG}`] = next;
  await actor.update(updates);
  const spent = mult > 0 && !out.missed && out.raw > 0 ? nextHitEffects(actor).map(e => e.id) : [];
  if (spent.length) await actor.deleteEmbeddedDocuments('ActiveEffect', spent);
  const card = Object.fromEntries(Object.entries(out.byType).map(([k, v]) => [k, { value: v, vuln: 0, rd: 0, final: v }]));
  await actor.displayDamageCard?.(card, { damage: out.damage, loss: out.loss, heal: out.heal, tempHP: out.tempHP, mana: 0, manaGain: out.manaGain, tempMP: out.tempMP }, mult);
}

/**
 * Aplica as rolagens de um cartão como um acerto só. Com o cálculo completo desligado, uma por uma, como o sistema.
 * `chance`: a do cartão; sem ela, usa (ou rola) a do ataque. Devolve as notas do cálculo.
 */
export async function applyRolls(actor, rolls, mult = 1, { chance } = {}) {
  if (!damageOn() || rolls.length < 1) {
    for (const r of rolls) await actor.applyDamageV2(r, mult);
    return [];
  }
  // O tipo de cada termo vai escrito: juntas, as rolagens não herdam mais o tipo do primeiro termo.
  const terms = rolls.flatMap((r, i) => {
    const first = r.terms?.[0]?.options?.flavor;
    return [...(i ? [{ operator: '+' }] : []), ...(r.terms ?? []).map(t => (t.operator ? { operator: t.operator } : { total: t.total, faces: t.faces, number: t.number, results: t.results, options: { ...(t.options ?? {}), flavor: t.options?.flavor ?? first } }))];
  });
  lastNotes.delete(actor);
  await actor.applyDamageV2({ terms, options: { ...rolls[0].options, t20tkRolls: rolls, ...(chance !== undefined ? { t20tkChance: chance } : {}) } }, mult);
  return notesOf(actor);
}

function replaceApplyDamageV2() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.applyDamageV2 || proto.applyDamageV2.t20tkDano) return;
  const original = proto.applyDamageV2;
  const replaced = async function (roll, multiplier = 1, type = 'dano', ...rest) {
    if (!damageOn()) return original.call(this, roll, multiplier, type, ...rest);
    const { t20tkRolls, t20tkChance } = roll?.options ?? {};
    let r;
    try { r = compute(this, t20tkRolls ?? [roll], Number(multiplier), { type, chance: t20tkChance }); }
    catch (error) {
      log(error);
      for (const one of t20tkRolls ?? [roll]) await original.call(this, one, multiplier, type, ...rest);
      return undefined;
    }
    lastNotes.set(this, r.out.notes);
    await commit(this, r.out, r.ctx, Number(multiplier));
    // Pelos botões do sistema não há faixa com o motivo: vai num aviso para quem aplicou.
    if (!t20tkRolls && r.out.notes.length) ui.notifications.info(`${this.name}: ${r.out.notes.join('; ')}.`);
    return undefined;
  };
  replaced.t20tkDano = true;
  proto.applyDamageV2 = replaced;
}

/* ---------- ignorar a fonte nos efeitos ---------- */

/** O alvo ignora os efeitos desta mensagem? Devolve o motivo ou ''. */
export function ignoresMessage(actor, message) {
  if (!damageOn() || !actor || !message) return '';
  const rolls = damageRolls(message);
  const ctx = rolls[0]?.options?.[CTX] ?? {};
  const types = [...new Set(partsOf(rolls).map(p => p.type))].filter(t => t in DAMAGE_TYPES);
  return ignoresSource(defensesOf(actor), { tags: ctx.tags ?? sourceTags(messageItem(message.speakerActor, message)), types });
}
/** O alvo ignora a condição porque ignora a fonte dela? */
export const ignoresStatus = (actor, id) => (damageOn() ? ignoresCondition(defensesOf(actor), id) : '');

/* ---------- janela Defesas ---------- */

const list = v => (Array.isArray(v) ? v : []).filter(k => k in DAMAGE_TYPES || k in SOURCE_TAGS);

/** Troca as defesas escritas à mão. Aceita só parte dos campos. */
export async function setDefenses(actor, data = {}) {
  if (!actor?.isOwner) throw new Error('T20 Toolkit: só o dono da ficha ou o mestre muda as defesas.');
  const cur = manualOf(actor);
  const n = k => Math.max(0, Math.min(k === 'rdMagica' ? 999 : 100, Math.round(Number(data[k] ?? cur[k]) || 0)));
  const next = {
    fortificacao: n('fortificacao'), falha: n('falha'), falhaTudo: n('falhaTudo'), rdMagica: n('rdMagica'),
    camuflagem: ['leve', 'total'].includes(data.camuflagem ?? cur.camuflagem) ? data.camuflagem ?? cur.camuflagem : '',
    ignora: list(data.ignora ?? cur.ignora), semDano: list(data.semDano ?? cur.semDano).filter(k => k in DAMAGE_TYPES)
  };
  await actor.update({ [`flags.${MODULE_ID}.==${DEFENSES_FLAG}`]: next });
  return next;
}

/**
 * Bônus de resistência que dependem de onde vem o efeito (Abascanto e Tollon contra magia, Abençoado contra
 * necromancia, cristal de sol contra frio): { bonus: [{ label, value }], dois }.
 */
export function saveBonusAgainst(actor, message, key) {
  if (!damageOn() || !message) return { bonus: [], dois: false };
  const rolls = damageRolls(message), item = messageItem(message.speakerActor, message);
  const sources = { abalado: 'medo', apavorado: 'medo', fascinado: 'mental', confuso: 'mental', esmorecido: 'mental', frustrado: 'mental', envenenado: 'veneno' };
  const ids = (message.flags?.tormenta20?.effects ?? []).flat().flatMap(e => [...(e?.statuses ?? [])]);
  const tags = [...sourceTags(item), ...(rolls[0]?.options?.[CTX]?.tags ?? []), ...ids.map(i => sources[i]).filter(Boolean)];
  const items = [...(actor?.items ?? [])].filter(i => forgeCategory(i) && isEquipped(i) && i.system?.enableAutoUpgrades).map(i => ({ cat: forgeCategory(i), ...currentUpgrades(i) }));
  const out = saveBonuses(items, { tags, types: partsOf(rolls).map(p => p.type), key });
  if (tags.some(t => ['magico', 'arcano', 'divino'].includes(t)) && redMatterNear(actor)) out.bonus = [...out.bonus, { label: 'Matéria vermelha (esotérico)', value: -2 }];
  return out;
}

/** Usa, ou tem inimigo em alcance curto que usa, um esotérico de matéria vermelha (JdA p. 167). */
function redMatterNear(actor) {
  const holds = a => [...(a?.items ?? [])].some(i => i.system?.enableAutoUpgrades && isEquipped(i) && forgeCategory(i) === 'esoterico' && currentUpgrades(i).material === 'red-matter');
  if (holds(actor)) return true;
  const me = tokenOf(actor), neutral = CONST.TOKEN_DISPOSITIONS.NEUTRAL;
  if (!me || me.disposition === neutral) return false;
  return [...(me.parent?.tokens ?? [])].some(t => t.id !== me.id && t.actor && t.disposition !== neutral && t.disposition !== me.disposition && holds(t.actor) && tokenDistance(me, t) <= 9.01);
}

/** Nome de uma chave de acumulo-rules.js. */
function stackLabel(key) {
  const rd = /resistencias\.(\w+)\./.exec(key)?.[1], skill = /pericias\.(\w+)\.bonus$/.exec(key)?.[1];
  if (rd) return rd === 'dano' ? 'RD' : `Redução de ${tagLabel(rd)}`;
  if (skill) { const p = CONFIG.T20?.pericias?.[skill]; return game.i18n.localize(typeof p === 'string' ? p : p?.label ?? skill); }
  return key.includes('defesa') ? 'Defesa de acessórios' : 'Testes de resistência';
}

/** Resumo das defesas em linhas [rótulo, texto]. */
export function defenseLines(actor) {
  const d = defensesOf(actor), out = [];
  const fort = fortTotal(d);
  if (fort) out.push(['Fortificação', `${fort}%: ${d.fortificacao.map(f => `${f.label} ${f.value}%`).join(', ')}`]);
  for (const m of missChances(d)) out.push(['Chance de falha', `${m.value}%: ${m.label}`]);
  const ig = Object.entries(d.ignora);
  if (ig.length) out.push(['Ignora a fonte inteira', ig.map(([k, why]) => `${tagLabel(k)} (${why})`).join(', ')]);
  const zero = Object.entries(DAMAGE_TYPES).filter(([k]) => d.semDano[k] || actor?.system?.tracos?.resistencias?.[k]?.imunidade).map(([, l]) => l);
  if (zero.length) out.push(['Ignora só o dano de', zero.join(', ')]);
  if (d.incorporeo) out.push(['Incorpóreo', 'só armas mágicas o atingem']);
  for (const [k, why] of Object.entries(d.cura)) out.push(['Dano mágico vira cura', `${tagLabel(k)}, metade (${why})`]);
  if (nonLethalOf(actor)) out.push(['PV perdidos por dano não letal', String(nonLethalOf(actor))]);
  const magic = d.rdMagica + Math.max(0, -gearRD(d.rdItens, { magico: true }));
  if (magic) out.push(['RD que ataque mágico ignora', String(magic)]);
  for (const r of d.rdItens) {
    if (r.prata) out.push([`RD ${r.prata}`, `${r.label} (prata): contra espíritos e mortos-vivos`]);
    if (r.proxima) out.push([`RD ${r.proxima}`, `${r.label}: contra o próximo dano`]);
  }
  const lost = Object.entries(getTableRules().itemStack ? stackFix(gearTotals(actor)) : {}).filter(([, v]) => v < 0);
  if (lost.length) out.push(['Itens que não somam', lost.map(([k, v]) => `${stackLabel(k)} ${v}`).join(', ') + ' (vale o melhor item, JdA p. 226)']);
  return out;
}

export async function openDefenses(actor) {
  if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha uma ficha sua.');
  const m = manualOf(actor);
  const number = (name, label, hint) => `<div class="form-group"><label>${label}</label><input type="number" name="${name}" min="0" step="5" value="${Number(m[name]) || 0}"><p class="hint">${hint}</p></div>`;
  const checks = (group, keys, on) => `<div class="t20tk-def-checks">${keys.map(k => `<label><input type="checkbox" name="${group}.${k}" ${on?.includes(k) ? 'checked' : ''}> ${escapeHtml(tagLabel(k))}</label>`).join('')}</div>`;
  const found = defenseLines(actor);
  const content = `<div class="t20tk-def">
    <section><h4>Valendo agora</h4>${found.length ? `<dl>${found.map(([a, b]) => `<dt>${escapeHtml(a)}</dt><dd>${escapeHtml(b)}</dd>`).join('')}</dl>` : '<p class="hint">Nenhuma defesa especial encontrada na ficha.</p>'}</section>
    <section><h4>Somar à mão</h4><p class="hint">Só o que o Toolkit não achou sozinho acima.</p>
      ${number('fortificacao', 'Fortificação (%)', 'Chance de ignorar o dano adicional de crítico e furtivo.')}
      ${number('falha', 'Chance de falha em ataques (%)', 'O ataque erra.')}
      ${number('falhaTudo', 'Chance de falha em tudo (%)', 'Vale também para magias e efeitos.')}
      <div class="form-group"><label>Camuflagem</label><select name="camuflagem">${[['', 'Nenhuma'], ['leve', 'Leve (20%)'], ['total', 'Total (50%)']].map(([v, l]) => `<option value="${v}" ${m.camuflagem === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${number('rdMagica', 'Parte da RD que é "/mágico"', 'Ataque mágico ignora esta parte da RD geral da ficha.')}</section>
    <section><h4>Ignora só o dano de</h4><p class="hint">O dano vira zero, mas o resto do efeito acontece.</p>${checks('semDano', Object.keys(DAMAGE_TYPES), m.semDano)}</section>
    <section><h4>Ignora a fonte inteira</h4><p class="hint">Nem dano nem efeito.</p>${checks('ignora', [...Object.keys(SOURCE_TAGS), ...Object.keys(DAMAGE_TYPES)], m.ignora)}</section>
  </div>`;
  const form = await toolkitDialog().prompt({
    window: { title: `Defesas: ${actor.name}`, icon: 'fa-solid fa-shield-halved' }, content, rejectClose: false,
    position: { width: Math.min(620, (globalThis.innerWidth || 1280) - 40) },
    ok: { label: 'Salvar', callback: (_e, button) => [...button.form.elements].filter(e => e.name).map(e => [e.name, e.type === 'checkbox' ? e.checked : e.value]) }
  });
  if (!form) return null;
  const get = k => form.find(([n]) => n === k)?.[1];
  const on = g => form.filter(([n, v]) => v === true && n.startsWith(`${g}.`)).map(([n]) => n.slice(g.length + 1));
  return setDefenses(actor, { fortificacao: get('fortificacao'), falha: get('falha'), falhaTudo: get('falhaTudo'), rdMagica: get('rdMagica'), camuflagem: get('camuflagem'), ignora: on('ignora'), semDano: on('semDano') });
}

/* ---------- aprimoramentos de magia que mudam a defesa ---------- */

/** Magia → [aprimoramento usado, mudança que o efeito dela ganha]. */
const AUGMENTED = Object.freeze({
  'camuflagem ilusoria': [/camuflagem leve para 50%/, 'camuflagem', 'densa'],                 // JdA p. 183
  'ossos de adamante': [/fortificacao para 50%/, 'fortificacao', '50']                          // Heróis de Arton p. 254
});
function augmentDefenses(message, item) {
  const def = item?.type === 'magia' ? AUGMENTED[fold(item.name)] : null;
  if (!def || !(message.flags.tormenta20.onUseEffects ?? []).some(u => def[0].test(fold(u?.description)))) return;
  const key = `flags.${MODULE_ID}.def.${def[1]}`;
  const patch = e => (Array.isArray(e) ? e.map(patch) : fold(e?.name).startsWith(fold(item.name)) ? { ...e, changes: [...(e.changes ?? []), { key, value: def[2], mode: 5, priority: 0 }] } : e);
  message.updateSource({ 'flags.tormenta20.effects': foundry.utils.deepClone(message.flags.tormenta20.effects ?? []).map(patch) });
}

/* ---------- dano não letal ---------- */

/** "Efeitos de cura recuperam primeiro pontos de vida perdidos por dano não letal" (JdA p. 236). */
function healSoftFirst(actor, change) {
  const value = foundry.utils.getProperty(change, 'system.attributes.pv.value'), soft = nonLethalOf(actor);
  if (value === undefined || !soft) return;
  const gain = Number(value) - (Number(actor.system?.attributes?.pv?.value) || 0);
  if (gain > 0) foundry.utils.setProperty(change, `flags.${MODULE_ID}.${NONLETHAL_FLAG}`, Number(value) >= Number(actor.system.attributes.pv.max) ? 0 : Math.max(0, soft - gain));
}

/* ---------- instalar ---------- */

let installed = false;
/** No `setup`, antes de Ataques (que lê as rolagens já gravadas) e de Temporários (que embrulha o applyDamageV2). */
export function installDano() {
  if (installed) return;
  installed = true;
  replaceApplyDamageV2();
  Hooks.on('preUpdateActor', (actor, change) => { try { healSoftFirst(actor, change); } catch (error) { log(error); } });
  Hooks.on('preUpdateActorDelta', (delta, change) => { try { if (delta?.parent?.actor) healSoftFirst(delta.parent.actor, change); } catch (error) { log(error); } });
  Hooks.on('preCreateChatMessage', (message, _data, _options, userId) => {
    if (userId !== game.user?.id || !damageOn() || !message.flags?.tormenta20?.itemData) return;
    try { const actor = message.speakerActor; const item = messageItem(actor, message); augmentDefenses(message, item); stampRolls(message, actor, item); } catch (error) { log(error); }
  });
}

export { chanceText };
