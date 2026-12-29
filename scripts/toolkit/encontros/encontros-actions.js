/**
 * Encontros — dados e ações do mestre: índice de ameaças (compêndios de Actor de todos os módulos e as fichas
 * de NPC do mundo), encontros salvos (setting de mundo `encontros`), colocar na cena com Chefe Final e Bando
 * aplicados na ficha, tesouro pela Tabela 8-1 (reaproveita o Grupo) e XP para os membros do grupo.
 */
import { MODULE_ID } from '../../constants.js';
import { fold, escapeHtml } from '../core/t20.js';
import { searchWords, matchesWords, sortByRelevance } from '../core/search.js';
import { readPack, writePack } from '../core/pack-cache.js';
import { postCard } from '../ui/chat.js';
import { isActiveGM } from '../core/socket.js';
import {
  ndValue, ndLabel, tier, TIER_LABELS, encounterNd, encounterNdOf, rewardNdOf, encounterXp, treasureRequests, treasureKind, naturalResource, randomEncounter,
  chefePlan, bandoPlan, multiplyFormula, describe, ARENAS, RECURSOS, SIZE_LABELS, SIZE_SQUARES, BANDO_COMPS, OUTCOMES,
  subtypesOf, moveMeters, fitsEnvironment, recursosFor, isBandoSheet, subtypeId
} from './encontros-rules.js';
import { toolkitDialog } from '../ui/dialog.js';
import { getTableRules } from '../core/table-rules.js';
import { raceData, promptRace, canChangeRace } from './raca-actions.js';
import { ARCHETYPES, EMANACOES, FONTES, PARTES, PARTS_MAX, PARTS_MIN, normalizeArchetype } from './arquetipos-rules.js';
import { archetypeItem, createParts, installArquetipos, isFonte, promptSource } from './arquetipos-actions.js';

export const SETTING = 'encontros';
const INDEX_KIND = 'npc-index-3';
const FIELDS = ['system.attributes.nd', 'system.detalhes.role', 'system.detalhes.tipo', 'system.detalhes.tesouro', 'system.tracos.tamanho', 'system.detalhes.raca', 'system.attributes.movement', 'flags.dramatis-arton.fonte'];
/**
 * Compêndios com as habilidades "Bando" e "Maior que a morte", na ordem de busca: Dramatis Arton (pelo id, com o
 * nome de reserva) e o módulo antigo Bestiário de Arton (pelo nome). Só contam os módulos ativos.
 */
const ABILITY_PACKS = Object.freeze([
  Object.freeze({ pack: 'dramatis-arton.habilidades-do-bestiario', ids: Object.freeze({ bando: 'ncgWwovDjtNag7OG', 'maior que a morte': 'lHnXVBHFQvgsYJnZ' }) }),
  Object.freeze({ pack: 'bestiario-de-arton.habilidades-do-bestiario', ids: Object.freeze({}) })
]);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function registerEncontrosSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Encontros', hint: 'Encontros salvos pelo mestre (janela Encontros do Toolkit).',
    scope: 'world', config: false, type: Object, default: {},
    onChange: () => { for (const app of foundry.applications.instances.values()) if (app.id === 't20tk-encontros' && app.rendered) app.render(); }
  });
}

/* ---------- encontros salvos ---------- */

export function normalizeStore(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { saved: (Array.isArray(r.saved) ? r.saved : []).filter(e => e && typeof e.id === 'string' && Array.isArray(e.entries)) };
}
export const getStore = () => { try { return normalizeStore(game.settings.get(MODULE_ID, SETTING)); } catch { return normalizeStore(); } };

export async function saveEncounter(enc) {
  if (!game.user?.isGM) throw new Error('Só o mestre salva encontros.');
  const store = getStore();
  const id = enc.id || foundry.utils.randomID();
  const row = { id, name: String(enc.name || 'Encontro').trim() || 'Encontro', entries: foundry.utils.deepClone(enc.entries ?? []), level: num(enc.level) || 1, characters: num(enc.characters) || 4, updated: Date.now() };
  const saved = store.saved.filter(e => e.id !== id);
  saved.unshift(row);
  await game.settings.set(MODULE_ID, SETTING, { ...store, saved });
  return row;
}
export async function deleteEncounter(id) {
  if (!game.user?.isGM) throw new Error('Só o mestre apaga encontros.');
  const store = getStore();
  await game.settings.set(MODULE_ID, SETTING, { ...store, saved: store.saved.filter(e => e.id !== id) });
}

/* ---------- índice de ameaças ---------- */

/** Compêndios de Actor do sistema Tormenta20 (sistema e módulos). */
export const actorPacks = (gameRef = globalThis.game) => [...(gameRef?.packs ?? [])].filter(p => p.documentName === 'Actor' && (!p.metadata?.system || p.metadata.system === 'tormenta20'));

/** Compêndio de fichas da regra anterior ao Jogo do Ano (Dragão Brasil até a #183 e Blog Jambô). */
const OLD_RULES_PACK = /^Compendium\.dramatis-arton\.regra-antiga\./;

/** Registro simples de uma ameaça a partir de uma entrada de índice ou de uma ficha. */
export function toThreat(e, { uuid, source }) {
  const s = e.system ?? {};
  return {
    uuid, source, name: e.name, img: e.img,
    nd: String(s.attributes?.nd ?? '').trim(), role: s.detalhes?.role ?? '', tipo: s.detalhes?.tipo ?? '',
    tesouro: s.detalhes?.tesouro ?? '', size: s.tracos?.tamanho ?? 'med', key: fold(e.name),
    subtypes: subtypesOf(s.detalhes?.raca), subtypeLabels: subtypeLabels(s.detalhes?.raca),
    swim: moveMeters(s.attributes?.movement?.swim) > 0, fly: moveMeters(s.attributes?.movement?.fly) > 0,
    pronto: isBandoSheet(s.detalhes?.raca, e.items), antiga: OLD_RULES_PACK.test(uuid ?? ''),
    // Livro e página, quando a ficha traz (Dramatis Arton).
    fonte: String(e.flags?.['dramatis-arton']?.fonte ?? '')
  };
}

let indexPromise = null;
/**
 * Todas as ameaças, em ordem de ND: [{ uuid, source, name, img, nd, role, tipo, tesouro, size, fonte }]. As que o livro
 * traz sem ND ("—", "???") vão no fim; ficha com o campo vazio fica de fora.
 */
export function threatIndex({ refresh = false } = {}) {
  if (indexPromise && !refresh) return indexPromise;
  indexPromise = (async () => {
    const out = [];
    // Os compêndios são lidos em paralelo; a lista sai na mesma ordem.
    const loaded = await Promise.all(actorPacks().map(async pack => {
      let entries = refresh ? null : await readPack(INDEX_KIND, pack, game);
      if (!entries) {
        try {
          entries = [...await pack.getIndex({ fields: FIELDS })].filter(e => e.type === 'npc');
          writePack(INDEX_KIND, pack, entries, game);
        } catch (error) { console.warn(`[T20 Toolkit] Encontros: não foi possível ler ${pack.collection}:`, error); entries = []; }
      }
      return { pack, entries };
    }));
    for (const { pack, entries } of loaded) {
      const label = pack.metadata?.label ?? pack.title ?? pack.collection;
      for (const e of entries) if (e.type === 'npc' || !e.type) out.push(toThreat(e, { uuid: e.uuid ?? `Compendium.${pack.collection}.Actor.${e._id}`, source: label }));
    }
    for (const a of game.actors ?? []) if (a.type === 'npc' && !a.getFlag?.(MODULE_ID, 'encontro')) out.push(toThreat(a, { uuid: a.uuid, source: 'Mundo' }));
    const order = t => ndValue(t.nd) ?? 99;
    return out.filter(t => t.nd !== '').sort((x, y) => (order(x) - order(y)) || x.name.localeCompare(y.name, 'pt-BR'));
  })();
  return indexPromise;
}
export const invalidateThreats = () => { indexPromise = null; };

/** Nomes dos subtipos como estão na ficha, na mesma ordem de `subtypesOf`. */
function subtypeLabels(raca) {
  const seen = new Set();
  return String(raca ?? '').split(/[,/;]/).map(x => x.trim()).filter(x => {
    const k = subtypeId(x);
    if (!k || k === 'bando' || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Filtro da lista (a busca lê nome, subtipo e livro): { text, ndMin, ndMax, role, tipo, source, env, subtipo }. */
export function filterThreats(list, f = {}) {
  const words = searchWords(f.text);
  const lo = ndValue(f.ndMin) ?? 0, hi = ndValue(f.ndMax) ?? 99;
  const hits = list.filter(t => {
    const v = ndValue(t.nd);
    if (v === null ? f.ndMin || f.ndMax : v < lo || v > hi) return false;
    if (f.role && (t.role || 'sem') !== f.role) return false;
    if (f.tipo && t.tipo !== f.tipo) return false;
    if (f.source && t.source !== f.source) return false;
    if (f.env && !fitsEnvironment(t, f.env)) return false;
    if (f.subtipo && !(t.subtypes ?? []).includes(f.subtipo)) return false;
    return !words.length || matchesWords(words, t.key, fold([...(t.subtypeLabels ?? []), t.source, t.fonte].filter(Boolean).join(' ')));
  });
  return sortByRelevance(hits, f.text);
}

/* ---------- resumo do encontro ---------- */

/** { nd, base, groups, difficulty-ready numbers, xp } do encontro atual. */
export function summarize(entries, { level = 1, characters = 4, outcome = 'vitoria', mode = 'criatura' } = {}) {
  const calc = encounterNd(entries.map(e => ({ nd: encounterNdOf(e), qty: e.qty })));
  return { ...calc, xp: encounterXp(entries, { level, characters, outcome, mode, encounter: calc.nd }) };
}

/* ---------- fichas: Chefe Final e Bando ---------- */

const abilityCache = new Map();
/** Documento da habilidade no primeiro compêndio de ABILITY_PACKS que a tiver, ou null. */
export async function findAbility(name, packs = game.packs) {
  const key = fold(name);
  for (const { pack: id, ids } of ABILITY_PACKS) {
    const pack = packs.get(id);
    if (!pack) continue;
    const index = [...await pack.getIndex()];
    const entry = index.find(e => e._id === ids[key]) ?? index.find(e => fold(e.name) === key);
    if (entry) return pack.getDocument(entry._id);
  }
  return null;
}
/** Habilidade pelo compêndio (Dramatis Arton ou Bestiário); sem eles, um poder simples com o resumo da regra. */
async function abilityData(name, fallback) {
  const key = fold(name);
  if (!abilityCache.has(key)) {
    const doc = await findAbility(name);
    const data = doc ? game.items.fromCompendium(doc) : null;
    abilityCache.set(key, data ?? { name, type: 'poder', img: 'icons/svg/aura.svg', system: { tipo: 'ability', description: { value: `<p>${fallback}</p>` } } });
  }
  const data = foundry.utils.deepClone(abilityCache.get(key));
  delete data._id;
  return data;
}

const MAIOR_QUE_A_MORTE = 'Enquanto tiver pelo menos metade dos PV, a criatura é imune a efeitos de morte instantânea (Ameaças de Arton, p. 17).';
const BANDO_TEXT = 'Grupo de indivíduos. Se um ataque do bando exceder a Defesa do alvo por 10 ou mais, causa o dobro do dano; se errar, causa metade. Imune a manobras e a efeitos que afetam só uma criatura e não causam dano; vulnerável a dano de área. Trespassar permite um ataque extra contra o bando, uma vez por turno (Ameaças de Arton, p. 17).';

/** Poder "Rei da Arena" com a arena e os recursos escolhidos, valores do patamar já resolvidos. */
export function arenaItem(chefe, nd) {
  const arena = ARENAS.find(a => a.id === chefe?.arena);
  const recursos = (chefe?.recursos ?? []).map(id => RECURSOS.find(r => r.id === id)).filter(Boolean);
  if (!arena && !recursos.length) return null;
  const li = d => `<li><b>${escapeHtml(d.name)}.</b> ${escapeHtml(describe(d, nd))}</li>`;
  return {
    name: `Rei da Arena${arena ? `: ${arena.name}` : ''}`, type: 'poder', img: 'icons/svg/castle.svg',
    system: {
      tipo: 'ability',
      description: { value: `<p>No fim do turno de cada personagem jogador, o chefe recebe uma ação de movimento só para ativar um recurso (um recurso por vez por rodada, mesmo impossibilitado de agir). Identificar um recurso: CD ${15 + Math.floor(ndValue(nd) ?? 0)} (Ameaças de Arton, p. 368).</p>${arena ? `<p><b>Arena</b></p><ul>${li(arena)}</ul>` : ''}${recursos.length ? `<p><b>Recursos</b></p><ul>${recursos.map(li).join('')}</ul>` : ''}` }
    }
  };
}

/**
 * Escolhas do chefe limpas. O Rei da Arena guarda só arena e recursos (até dois por patamar), como sempre guardou.
 * O Vilão Modular precisa de três partes.
 */
export function cleanChefe(chefe, nd) {
  const a = normalizeArchetype(chefe);
  if (a.arquetipo === 'modular' && a.partes.length < PARTS_MIN) throw new Error(`Vilão Modular precisa de ${PARTS_MIN} a ${PARTS_MAX} partes.`);
  if (a.arquetipo !== 'arena') return a;
  return { arena: ARENAS.some(x => x.id === chefe?.arena) ? chefe.arena : '', recursos: [...new Set(chefe?.recursos ?? [])].filter(id => RECURSOS.some(r => r.id === id)).slice(0, recursosFor(nd)) };
}

/** Dados de ficha do chefe final (AdA p. 368): PV ×2 (menos no Vilão Modular), PM +2/ND, Maior que a Morte, RD por patamar, ND +2 para recompensa. */
export async function applyChefe(data, raw) {
  const s = data.system;
  const nd = s.attributes?.nd;
  const chefe = cleanChefe(raw, nd);
  const p = chefePlan({ nd, pv: s.attributes?.pv?.max, pm: s.attributes?.pm?.max, chefe });
  foundry.utils.setProperty(data, 'system.attributes.pv.max', p.pvMax);
  foundry.utils.setProperty(data, 'system.attributes.pv.value', p.pvMax);
  if (p.pmAdd) {
    const pm = num(s.attributes.pm.max) + p.pmAdd;
    foundry.utils.setProperty(data, 'system.attributes.pm.max', pm);
    foundry.utils.setProperty(data, 'system.attributes.pm.value', pm);
  }
  if (p.rd) foundry.utils.setProperty(data, 'system.tracos.resistencias.dano.base', num(s.tracos?.resistencias?.dano?.base) + p.rd);
  data.name = `${data.name} (Chefe Final)`;
  data.items = [...(data.items ?? [])];
  if (!data.items.some(i => fold(i.name) === fold('Maior que a morte'))) data.items.push(await abilityData('Maior que a morte', MAIOR_QUE_A_MORTE));
  const item = chefe.arquetipo ? archetypeItem(chefe, nd) : arenaItem(chefe, nd);
  if (item) data.items.push(item);
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.chefe`, { ...chefe, rewardNd: p.rewardNd });
  return { data, plan: p };
}

/** Valores da criatura-base que o bando usa (ficha preparada do compêndio). */
export function bandoBase(doc) {
  const s = doc.system;
  return {
    nd: s.attributes?.nd, role: s.detalhes?.role || 'solo', size: s.tracos?.tamanho ?? 'med', pv: num(s.attributes?.pv?.max),
    def: num(s.attributes?.defesa?.value ?? s.attributes?.defesa?.base), cd: num(s.attributes?.cd),
    saves: { fort: num(s.pericias?.fort?.value), ref: num(s.pericias?.refl?.value), von: num(s.pericias?.vont?.value) }
  };
}
const SAVE_KEYS = { fort: 'fort', ref: 'refl', von: 'vont' };

/** Primeira parte (antes de criar): nome, ND, tamanho, PV, Defesa, CD, habilidade Bando, dano multiplicado. */
export async function applyBando(data, doc, bando) {
  const base = bandoBase(doc);
  const plan = bandoPlan(base, bando);
  const s = data.system;
  data.name = `Bando de ${data.name}`;
  foundry.utils.setProperty(data, 'system.attributes.nd', plan.nd);
  foundry.utils.setProperty(data, 'system.tracos.tamanho', plan.size);
  foundry.utils.setProperty(data, 'system.attributes.pv.max', plan.pv);
  foundry.utils.setProperty(data, 'system.attributes.pv.value', plan.pv);
  foundry.utils.setProperty(data, 'system.attributes.defesa.base', num(s.attributes?.defesa?.base) + plan.defDelta);
  if (num(s.attributes?.cd) > 0) foundry.utils.setProperty(data, 'system.attributes.cd', num(s.attributes.cd) + plan.cdDelta);
  const sq = SIZE_SQUARES[plan.size] ?? 1;
  foundry.utils.setProperty(data, 'prototypeToken.width', sq);
  foundry.utils.setProperty(data, 'prototypeToken.height', sq);
  data.items = (data.items ?? []).map(i => {
    if (i.type === 'magia' || !Array.isArray(i.system?.rolls)) return i;
    const rolls = i.system.rolls.map(r => (r.type === 'dano' && plan.damage > 1
      ? { ...r, parts: r.parts.map(p => [multiplyFormula(p[0], plan.damage), ...p.slice(1)]) } : r));
    return { ...i, system: { ...i.system, rolls } };
  });
  if (!data.items.some(i => fold(i.name) === 'bando')) data.items.push(await abilityData('Bando', BANDO_TEXT));
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.bando`, { baseNd: String(base.nd), nd: plan.nd, comp: plan.comp });
  return { data, plan, base };
}

/**
 * Segunda parte (depois de criar a ficha, já preparada): resistências e ataques chegam ao valor da Tabela 2-3
 * mantendo a diferença da base. O sistema já sobe as perícias com o meio-nível e o treino do ND novo; aqui
 * só entra o que falta em "outros" (resistências) e no bônus fixo do ataque.
 */
export async function finishBando(actor, doc, plan, base) {
  const update = {};
  for (const [k, { delta }] of Object.entries(plan.saves)) {
    const key = SAVE_KEYS[k];
    const sk = actor.system.pericias?.[key];
    if (!sk) continue;
    const target = base.saves[k] + delta;
    update[`system.pericias.${key}.outros`] = num(sk.outros) + (target - num(sk.value));
  }
  if (Object.keys(update).length) await actor.update(update);
  const items = [];
  for (const item of actor.items) {
    const rolls = item.system?.rolls;
    if (item.type === 'magia' || !Array.isArray(rolls)) continue;
    let changed = false;
    const next = rolls.map(r => {
      if (r.type !== 'ataque') return r;
      const skill = r.parts?.[1]?.[0];
      const shift = skill ? num(actor.system.pericias?.[skill]?.value) - num(doc.system.pericias?.[skill]?.value) : 0;
      const parts = r.parts.map(p => [...p]);
      const idx = parts.findIndex((p, i) => i > 1 && /^-?\d+$/.test(String(p[0]).trim()));
      const add = plan.atkDelta - shift;
      if (!add) return r;
      if (idx >= 0) parts[idx][0] = String(num(parts[idx][0]) + add);
      else parts.push([String(add), '', '']);
      changed = true;
      return { ...r, parts };
    });
    if (changed) items.push({ _id: item.id, 'system.rolls': next });
  }
  if (items.length) await actor.updateEmbeddedDocuments('Item', items);
}

/** Pasta "Encontros/<nome>" das fichas criadas. */
async function encounterFolder(name) {
  const root = game.folders.find(f => f.type === 'Actor' && f.name === 'Encontros' && !f.folder)
    ?? await Folder.create({ name: 'Encontros', type: 'Actor', color: '#7a1f1f' });
  return game.folders.find(f => f.type === 'Actor' && f.name === name && f.folder?.id === root.id)
    ?? Folder.create({ name, type: 'Actor', folder: root.id });
}

/**
 * Ficha de uma entrada. Quando o compêndio dela não está mais no mundo (encontro salvo com o Bestiário de Arton antigo),
 * procura nos compêndios ativos a ficha com o mesmo id ou, sem ela, a de mesmo nome (de preferência com o mesmo ND).
 * Devolve { doc, moved }; `moved` diz que a ficha veio de outro compêndio.
 */
export async function threatDoc(entry, { find = u => fromUuid(u), list = threatIndex } = {}) {
  const uuid = String(entry?.uuid ?? '');
  const doc = await Promise.resolve(find(uuid)).catch(() => null);
  if (doc || !uuid.startsWith('Compendium.')) return { doc: doc ?? null, moved: false };
  const id = uuid.split('.').at(-1), key = fold(entry.name);
  const all = (await list()).filter(t => t.uuid.startsWith('Compendium.'));
  const named = all.filter(t => t.key === key);
  const hit = all.find(t => t.uuid.endsWith(`.${id}`)) ?? named.find(t => ndValue(t.nd) === ndValue(entry.nd)) ?? named[0];
  const other = hit ? await find(hit.uuid) : null;
  return { doc: other ?? null, moved: !!other };
}

/** Ficha no mundo para uma entrada: reaproveita a ficha do mundo sem ajustes; senão cria (com Chefe/Bando). */
export async function actorFor(entry, { folder } = {}) {
  const found = await threatDoc(entry);
  let doc = found.doc;
  if (!doc) throw new Error(`Ficha não encontrada: ${entry.name}.`);
  if (doc.documentName !== 'Actor') throw new Error(`${entry.name} não é uma ficha.`);
  if (!doc.pack && !entry.chefe && !entry.bando && !entry.raca) return { actor: doc, notes: [] };
  // Ficha sem ND no livro: vale o ND que o mestre deu no encontro.
  if (ndValue(doc.system?.attributes?.nd) === null && ndValue(entry.nd) !== null) {
    const base = doc.pack ? game.actors.fromCompendium(doc) : doc.toObject();
    foundry.utils.setProperty(base, 'system.attributes.nd', String(entry.nd));
    doc = new CONFIG.Actor.documentClass(foundry.utils.deepClone(base));
  }
  const race = entry.raca ? await raceData(doc, entry.raca) : null;
  // Com raça trocada, Bando e Chefe Final partem da ficha já ajustada.
  if (race) doc = new CONFIG.Actor.documentClass(foundry.utils.deepClone(race.data));
  const data = race ? race.data : doc.pack ? game.actors.fromCompendium(doc) : doc.toObject();
  delete data._id;
  data.folder = folder?.id ?? null;
  const notes = [...(race?.notes ?? [])];
  if (found.moved) {
    const nd = found.doc.system.attributes?.nd;
    notes.push(`${entry.name}: o compêndio antigo não está ativo; usada a ficha de ${found.doc.compendium?.metadata?.label ?? 'outro compêndio'}${ndValue(nd) === ndValue(entry.nd) ? '' : `, que tem ND ${nd} (o encontro conta ND ${entry.nd})`}.`);
  }
  let bandoRun = null;
  if (entry.bando && isBandoSheet(doc.system?.detalhes?.raca, doc.items)) notes.push(`${entry.name} já é um bando: a ficha ficou como está, com ND ${doc.system.attributes?.nd}.`);
  else if (entry.bando) {
    bandoRun = await applyBando(data, doc, entry.bando);
    const p = bandoRun.plan;
    notes.push(`Bando ND ${p.nd} (${TIER_LABELS[tier(p.nd)]}), ${SIZE_LABELS[p.size] ?? p.size}, ${p.pv} PV${p.damage > 1 ? `, dano ×${p.damage}` : ''}.`);
    if (p.tierUp > 0) notes.push('Subiu de patamar: dê novas habilidades ao bando conforme o papel (AdA p. 388).');
  }
  if (entry.chefe) {
    const { plan } = await applyChefe(data, entry.chefe);
    notes.push(`Chefe Final: ${plan.pvMax} PV${plan.pmAdd ? `, +${plan.pmAdd} PM` : ''}${plan.rd ? `, RD ${plan.rd}` : ''}, Maior que a Morte; ND ${ndLabel(plan.rewardNd)} para XP e tesouro.`);
  }
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.encontro`, true);
  const actor = await Actor.create(data);
  if (bandoRun) await finishBando(actor, doc, bandoRun.plan, bandoRun.base);
  const partes = await createParts(actor);
  if (partes.length) notes.push(`Vilão Modular: ${partes.length} partes, cada uma com ficha e PV próprios; o chefe só pode ser afetado depois de todas caírem.`);
  return { actor, notes, partes };
}

/** Posições em grade a partir de um ponto, sem sobrepor (cada token ocupa `w` quadrados). */
export function spread(count, { x, y, grid = 100, cols = 4 } = {}) {
  return Array.from({ length: count }, (_, i) => ({ x: x + (i % cols) * grid, y: y + Math.floor(i / cols) * grid }));
}

/**
 * Coloca o encontro na cena atual: cria as fichas (com Chefe Final e Bando já aplicados) na pasta Encontros e
 * os tokens no centro da vista. `hidden` esconde os tokens; `combat` adiciona todos ao combate da cena.
 */
export async function placeEncounter(entries, { name = 'Encontro', hidden = true, combat = false } = {}) {
  if (!game.user?.isGM) throw new Error('Só o mestre coloca o encontro na cena.');
  const scene = globalThis.canvas?.scene;
  if (!scene) throw new Error('Abra uma cena primeiro.');
  if (!entries.length) throw new Error('O encontro está vazio.');
  const folder = await encounterFolder(name);
  const g = scene.grid?.size ?? 100;
  const center = canvas.stage?.pivot ?? { x: scene.dimensions?.width / 2 || 0, y: scene.dimensions?.height / 2 || 0 };
  const snap = v => Math.round(v / g) * g;
  const made = [];
  const notes = [];
  for (const e of entries) {
    const { actor, notes: n, partes = [] } = await actorFor(e, { folder });
    notes.push(...n.map(t => `${actor.name}: ${t}`));
    made.push({ actor, qty: Math.max(1, Math.floor(num(e.qty) || 1)) }, ...partes.map(p => ({ actor: p, qty: 1 })));
  }
  // Todos numa grade a partir do centro da vista, com espaço para o maior token.
  const side = Math.max(1, ...made.map(m => num(m.actor.prototypeToken?.width) || 1)) * g;
  const count = made.reduce((s, m) => s + m.qty, 0);
  const at = spread(count, { x: snap(center.x - 2 * side), y: snap(center.y - side), grid: side, cols: 5 });
  const tokens = [];
  let i = 0;
  for (const { actor, qty } of made) for (let k = 0; k < qty; k++) {
    const td = await actor.getTokenDocument({ ...at[i++], hidden });
    tokens.push(td.toObject());
  }
  const created = await scene.createEmbeddedDocuments('Token', tokens);
  if (combat) {
    const c = game.combats.find(x => x.scene?.id === scene.id) ?? await Combat.create({ scene: scene.id, active: true });
    await c.createEmbeddedDocuments('Combatant', created.filter(t => t.actor?.getFlag(MODULE_ID, 'parte')?.turno !== false).map(t => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId, hidden: t.hidden })));
  }
  await postEncounter(entries, { name, notes, title: `${name} na cena` });
  return { tokens: created.length, notes };
}

/* ---------- tesouro e XP ---------- */

/**
 * Rola o tesouro do encontro: uma rolagem por criatura no ND de recompensa (padrão) ou uma pelo ND do encontro.
 * Devolve um resultado no formato do Grupo ({ nd, kind, count, rolls }), com o nome da criatura em cada rolagem.
 */
export async function rollEncounterTreasure(entries, { mode = 'criatura' } = {}) {
  const { rollTreasure } = await import('../grupo/grupo-actions.js');
  const calc = encounterNd(entries.map(e => ({ nd: encounterNdOf(e), qty: e.qty })));
  const reqs = treasureRequests(entries, { mode, encounter: calc.nd });
  const rolls = [];
  const extras = [];
  for (const r of reqs) {
    if (r.extra) extras.push(`${r.label}: ${r.extra}`);
    if (!r.count) continue;
    const res = await rollTreasure({ nd: r.nd, kind: r.kind, count: r.count });
    rolls.push(...res.rolls.map(x => ({ ...x, text: `${r.label} — ${x.text}` })));
  }
  if (extras.length) rolls.push({ column: 'itens', d: '—', text: 'Tesouro especial da ficha (extrair à mão)', entries: extras.map(t => ({ kind: 'text', name: t })) });
  return { nd: `do encontro (ND ${ndLabel(calc.nd)})`, kind: mode === 'encontro' ? reqs[0]?.kind ?? 'padrao' : 'varios', count: reqs.reduce((s, r) => s + r.count, 0), rolls };
}

/** Abre o Grupo na aba Tesouro com o resultado, para escolher o 2D e entregar no estoque ou numa ficha. */
export async function openTreasureInGrupo(result) {
  const { openGrupo } = await import('../grupo/grupo-app.js');
  const app = await openGrupo({ view: 'tesouro' });
  app.treasure = result;
  app.delivered = null;
  app.ui.view = 'tesouro';
  await app.render();
  return app;
}

/** Cartão do mestre com o recurso natural de cada ameaça do encontro (AdA p. 401). Devolve as linhas. */
export async function rollResources(entries) {
  const items = [];
  for (const e of entries) {
    const r = naturalResource({ tipo: e.tipo, nd: rewardNdOf(e), size: e.size }, (await new Roll('1d6').evaluate()).total);
    const qty = Math.max(1, Math.floor(num(e.qty)) || 1);
    items.push(r ? { name: `${e.name}: ${r.id === 'carapaca' ? 'carapaça' : r.id} ×${r.qty * qty}`, note: `Extrair: 1 hora e Sobrevivência ou Ofício CD ${r.cd}, por criatura. Vale T$ ${r.value.toLocaleString('pt-BR')} para ${r.use}. ${r.text}` } : { name: e.name, note: 'Minúscula: não rende recursos.' });
  }
  await postCard(null, { whisper: 'gm', tool: 'encontros', title: 'Recursos naturais', items, note: 'Ameaças de Arton p. 401, regra opcional. Incorpórea usa a linha de espírito. Falhou no teste, o recurso estraga.' });
  return items;
}

/** Dado de encontro aleatório, só para o mestre. Devolve o resultado de randomEncounter. */
export async function rollRandomEncounter({ misses = 0, level = 1 } = {}) {
  const r = randomEncounter({ misses, level }, n => Math.floor(CONFIG.Dice.randomUniform() * n) + 1);
  await postCard(null, {
    whisper: 'gm', tool: 'encontros', tone: r.hit ? 'warning' : 'info', title: r.hit ? 'Encontro aleatório!' : 'Nenhum encontro',
    rows: [['1d20', `${r.roll}${misses ? ` + ${misses}` : ''} = ${r.total}`], ...(r.hit ? [['Linha da tabela', `${r.result} (d% ${r.d100}${r.result > r.d100 ? ` + ${r.result - r.d100} do patamar` : ''})`]] : [])],
    note: r.rhandomm ? 'O Rhandomm aparece no lugar do encontro!' : r.hit ? 'Veja a linha na tabela do terreno, Ameaças de Arton p. 423 a 431.' : 'A próxima rolagem soma mais 1.'
  });
  return r;
}

/** Dá a XP do encontro aos membros do grupo (JdA p. 326). */
export async function awardXp(entries, { level = 1, outcome = 'vitoria', members = null, mode = 'criatura' } = {}) {
  if (!game.user?.isGM) throw new Error('Só o mestre dá XP.');
  if (getTableRules().milestones) throw new Error('A mesa usa avanço por marcos: encontros não dão XP. Use Marco alcançado, em Mais ferramentas do Painel do Mestre.');
  const list = members ?? (await import('../grupo/grupo-actions.js')).groupMembers();
  if (!list.length) throw new Error('O grupo não tem membros (janela Grupo).');
  const { xp } = summarize(entries, { level, characters: list.length, outcome, mode });
  for (const a of list) await a.update({ 'system.attributes.nivel.xp.value': num(a.system?.attributes?.nivel?.xp?.value) + xp.each });
  const o = OUTCOMES.find(x => x.id === outcome);
  await postCard(null, {
    tool: 'encontros', tone: 'success', title: 'Experiência do encontro', subtitle: o?.label ?? '',
    rows: [['Total', `${xp.total.toLocaleString('pt-BR')} XP`], ['Para cada um', `${xp.each.toLocaleString('pt-BR')} XP`]],
    items: xp.rows.map(r => ({ name: `${r.name}${r.qty > 1 ? ` ×${r.qty}` : ''}`, note: r.irrelevant ? `ND ${ndLabel(r.nd)}: irrelevante para o grupo` : `ND ${ndLabel(r.nd)}: ${r.xp.toLocaleString('pt-BR')} XP` })),
    note: mode === 'encontro' ? 'ND do encontro × 1.000 ÷ personagens (Ameaças de Arton, p. 376).' : 'ND × 1.000 ÷ personagens (Tormenta20 JdA, p. 326).'
  });
  return xp;
}

/** Cartão do encontro no chat, só para o mestre. */
export async function postEncounter(entries, { name = 'Encontro', notes = [], title = null, level = null } = {}) {
  const calc = encounterNd(entries.map(e => ({ nd: encounterNdOf(e), qty: e.qty })));
  const msg = await postCard(null, {
    whisper: 'gm', tool: 'encontros', tone: 'info', title: title ?? name, subtitle: `ND do encontro ${ndLabel(calc.nd)}${level ? ` · grupo de nível ${level}` : ''}`,
    items: entries.map(e => ({
      name: `${e.qty > 1 ? `${e.qty}× ` : ''}${e.bando ? 'Bando de ' : ''}${e.name}${e.raca ? ` (${e.raca.name})` : ''}${e.chefe ? ' (Chefe Final)' : ''}`, img: e.img,
      note: `ND ${e.bando ? e.bando.nd : e.nd}${e.chefe ? ` · ${ndLabel(rewardNdOf(e))} para XP e tesouro` : ''} · tesouro ${e.kind ?? treasureKind(e.tesouro).kind}`
    })),
    note: notes.join(' ')
  });
  return msg;
}

/* ---------- Rei da Arena: lembrete da ação de recurso ---------- */

/** No fim do turno de um personagem jogador, avisa o mestre que o chefe pode ativar um recurso. */
/**
 * Chefe Final a partir de uma ficha de NPC do mundo (menu do diretório de atores): cria uma cópia "(Chefe Final)"
 * na mesma pasta, com os ajustes de AdA p. 368 e o arquétipo escolhido (as partes do Vilão Modular viram fichas
 * ao lado). A ficha original não muda.
 */
export async function makeChefe(actor, chefe = { arena: '', recursos: [] }) {
  if (!game.user?.isGM) throw new Error('Só o mestre cria chefes finais.');
  if (actor?.type !== 'npc') throw new Error('Só ameaças (NPC) viram Chefe Final.');
  if (actor.getFlag(MODULE_ID, 'chefe')) throw new Error(`${actor.name} já é um Chefe Final.`);
  const data = actor.toObject();
  delete data._id;
  const { plan } = await applyChefe(data, chefe);
  const made = await Actor.create(data);
  const partes = await createParts(made);
  const lacaio = (actor.system?.detalhes?.role ?? '') === 'lackey';
  await postCard(null, {
    tool: 'encontros', tone: 'success', title: `${made.name}`, whisper: 'gm',
    rows: [['PV', String(plan.pvMax)], ['PM', plan.pmAdd ? `+${plan.pmAdd}` : ''], ['RD', plan.rd ? String(plan.rd) : ''], ['ND para XP e tesouro', ndLabel(plan.rewardNd)], ['Partes', partes.map(p => `${p.name.split(': ').pop()} (${p.system.attributes.pv.max} PV)`).join(', ')]],
    note: `Chefe Final (Ameaças de Arton, p. 368): ${partes.length ? 'PV sem dobrar' : 'PV ×2'}, PM +2 por ND, Maior que a Morte, RD pelo patamar.${lacaio ? ' Atenção: lacaios não costumam ser bons chefes (AdA p. 368).' : ''}`
  });
  return made;
}

/** Janela do menu: escolhe o arquétipo (arena e recursos, fonte e emanação ou partes) e cria o chefe. */
export async function promptChefe(actor) {
  const nd = actor.system?.attributes?.nd;
  const max = recursosFor(nd);
  const arenas = ['<option value="">Sem arena</option>', ...ARENAS.map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`)].join('');
  const recursos = RECURSOS.map(r => `<label class="t20tk-en-check" title="${escapeHtml(describe(r, nd))}"><input type="checkbox" name="recurso" value="${r.id}"> ${escapeHtml(r.name)}</label>`).join(' ');
  const options = (list, none) => [`<option value="">${none}</option>`, ...list.map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`)].join('');
  const partSelects = Array.from({ length: PARTS_MAX }, (_, i) => `<div class="form-group"><label>Parte ${i + 1}</label><select name="parte">${options(PARTES, i < PARTS_MIN ? 'escolha' : 'nenhuma')}</select></div>`).join('');
  const result = await toolkitDialog().wait({
    window: { title: `Chefe Final: ${actor.name}`, icon: 'fa-solid fa-crown' },
    content: `<p>Cria uma cópia de ${escapeHtml(actor.name)} como Chefe Final (Ameaças de Arton, p. 368). A ficha original não muda.</p>
      <div class="form-group"><label>Arquétipo</label><select name="arquetipo">${ARCHETYPES.map(a => `<option value="${a.id}">${a.name} (${a.book})</option>`).join('')}</select></div>
      <details open><summary>Rei da Arena</summary>
      <div class="form-group"><label>Arena</label><select name="arena">${arenas}</select></div>
      <p>Recursos do Rei da Arena (até ${max} no patamar ${TIER_LABELS[Math.min(3, tier(nd))]}):</p><div class="t20tk-en-recursos">${recursos}</div></details>
      <details><summary>Mestre da Fonte</summary><div class="form-group"><label>Fonte de poder</label><select name="fonte">${options(FONTES, 'escolha')}</select></div><div class="form-group"><label>Emanação</label><select name="emanacao">${options(EMANACOES, 'escolha')}</select></div></details>
      <details><summary>Vilão Modular</summary><p>Três a cinco partes; o chefe não dobra os PV. Cada parte além da terceira soma 1 ao ND de recompensa.</p>${partSelects}</details>`,
    buttons: [
      { action: 'ok', label: 'Criar Chefe Final', icon: 'fa-solid fa-crown', default: true, callback: (event, button) => {
        const form = button.form;
        return { arquetipo: form.elements.arquetipo?.value ?? 'arena', fonte: form.elements.fonte?.value ?? '', emanacao: form.elements.emanacao?.value ?? '', partes: [...form.querySelectorAll('[name="parte"]')].map(i => i.value).filter(Boolean), arena: form.elements.arena?.value ?? '', recursos: [...form.querySelectorAll('[name="recurso"]:checked')].map(i => i.value) };
      } },
      { action: 'cancel', label: 'Cancelar' }
    ],
    rejectClose: false
  });
  if (!result || result === 'cancel') return null;
  if (result.arquetipo === 'arena' && result.recursos.length > max) ui.notifications.warn(`Só ${max} recursos neste patamar; ficaram os ${max} primeiros.`);
  const made = await makeChefe(actor, result);
  made?.sheet?.render(true);
  return made;
}

/** Itens "Chefe Final…" e "Outra raça…" no menu das ameaças do diretório de atores. */
function actorMenu(_app, options) {
  if (options.some(o => o.t20tkChefe)) return;
  const actorOf = li => game.actors.get(li?.dataset?.entryId ?? li?.dataset?.documentId);
  options.push({
    name: 'Chefe Final…', icon: '<i class="fa-solid fa-crown"></i>', t20tkChefe: true,
    condition: li => game.user?.isGM && actorOf(li)?.type === 'npc' && !actorOf(li)?.getFlag(MODULE_ID, 'chefe'),
    callback: li => promptChefe(actorOf(li)).catch(e => ui.notifications.error(`Encontros: ${e.message}`))
  }, {
    name: 'Fonte e emanação…', icon: '<i class="fa-solid fa-bolt"></i>',
    condition: li => game.user?.isGM && isFonte(actorOf(li)),
    callback: li => promptSource(actorOf(li)).catch(e => ui.notifications.error(`Encontros: ${e.message}`))
  }, {
    name: 'Outra raça…', icon: '<i class="fa-solid fa-people-arrows"></i>',
    condition: li => game.user?.isGM && actorOf(li)?.type === 'npc' && canChangeRace(actorOf(li)?.system?.detalhes?.tipo),
    callback: li => promptRace(actorOf(li)).catch(e => ui.notifications.error(`Encontros: ${e.message}`))
  });
}

export function installEncontros() {
  Hooks.on('getActorContextOptions', actorMenu);
  installArquetipos();
  Hooks.on('updateCombat', async (combat, changed) => {
    if (!isActiveGM()) return;
    if (!('turn' in changed) && !('round' in changed)) return;
    const prevId = combat.previous?.combatantId;
    const prev = prevId ? combat.combatants.get(prevId) : null;
    if (!prev?.actor?.hasPlayerOwner || prev.actor.type !== 'character') return;
    const bosses = combat.combatants.filter(c => (c.actor?.getFlag(MODULE_ID, 'chefe')?.recursos ?? []).length && !c.defeated);
    if (!bosses.length) return;
    await ChatMessage.create({
      whisper: game.users.filter(u => u.isGM).map(u => u.id), speaker: { alias: 'Rei da Arena' },
      content: `<p><b>${bosses.map(b => escapeHtml(b.name)).join(', ')}</b>: fim do turno de ${escapeHtml(prev.name)}. O chefe pode gastar uma ação de movimento para ativar um recurso (${bosses.flatMap(b => b.actor.getFlag(MODULE_ID, 'chefe').recursos).map(id => RECURSOS.find(r => r.id === id)?.name).filter(Boolean).join(', ')}), sem repetir recurso na rodada.</p>`
    });
  });
}

export { BANDO_COMPS };
