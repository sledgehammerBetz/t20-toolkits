/**
 * Índices dos compêndios de Item do mundo (sistema + módulos): magias, poderes concedidos e Planejador.
 * Um único pedido por compêndio, com todos os campos que os três usam, feito em paralelo e uma vez por sessão
 * (pedidos com campos diferentes fariam o Foundry baixar o compêndio inteiro de novo). Os compêndios trancados
 * do sistema e dos módulos ficam guardados no navegador entre sessões (pack-cache.js).
 */
import { fold, spellCircle } from './t20.js';
import { readPack, writePack } from './pack-cache.js';
import { isDistinctionPack, isOfficialPack, distinctionHints, distinctionPackTipo, LOOSE_SUBTYPES } from './distinctions.js';

const SPELL_FIELDS = [
  'system.circulo', 'system.tipo', 'system.escola', 'system.source',
  'system.ativacao.custo', 'system.ativacao.execucao', 'system.alcance', 'system.duracao', 'system.resistencia.txt'
];
const PLANNER_FIELDS = ['system.subtipo', 'system.description.value', 'system.pvPorNivel', 'system.pmPorNivel', 'system.pericias', 'system.atributos', 'system.atributosDinamicos', 'system.grants', 'system.proficiencia', 'system.proposito'];
/** Fabricação e Loja: preço (a matéria-prima custa um terço) e quantidade do pacote (Flechas: 20). */
const ITEM_FIELDS = ['system.preco', 'system.qtd', 'system.upgrades.encanto1', 'folder'];
export const INDEX_FIELDS = Object.freeze([...new Set([...SPELL_FIELDS, ...PLANNER_FIELDS, ...ITEM_FIELDS])]);
/** Nome do índice no cache do navegador: muda junto com a lista de campos, para não ler um índice antigo sem os campos novos. */
const INDEX_KIND = 'index-5';

let cache = null;

/**
 * Pastas de itens mágicos dentro de um compêndio. Os suplementos (Ameaças, Heróis, Deuses de Arton...) põem itens
 * comuns e mágicos no mesmo compêndio e separam por pasta: "Itens Mágicos", "Artefatos", "Itens Litúrgicos",
 * "Itens dos Avatares", "Acessórios/Armas Específicos". Uma pasta conta se ela ou uma pasta acima dela tiver esse nome.
 */
const MAGIC_FOLDER = /magic|artefato|avatar|liturgic|especific/;
export const magicFolderIds = pack => folderIdsLike(pack, MAGIC_FOLDER);

/** Pastas de serviços (hospedagem, transporte, cirurgia) e de atividades de aventura: têm preço, mas não são equipamento. */
export const serviceFolderIds = pack => folderIdsLike(pack, /^servicos\b|^atividades\b/);

/**
 * Item mágico fora das pastas de itens mágicos (as matérias da Dragão Brasil misturam tudo): tem encanto gravado, o texto
 * diz "Acessório menor/médio/maior" ou a arma, armadura ou escudo custa mais que o primeiro encanto (T$ 18.000, JdA p. 334).
 */
export function looksMagic(entry) {
  const s = entry?.system ?? {};
  const armed = entry?.type === 'arma' || ['leve', 'pesada', 'escudo'].includes(s.tipo);
  if (!armed && entry?.type !== 'equipamento') return false;
  if (s.upgrades?.encanto1) return true;
  if (armed) return Number(s.preco) > 18000;
  return s.tipo === 'acessorio' && /\bacessorio (menor|medio|maior)\b/.test(fold(s.description?.value ?? ''));
}

/** Ids das pastas cujo nome, ou o de uma pasta acima, casa com `re` (nome sem acento, minúsculo). */
function folderIdsLike(pack, re) {
  const out = new Set();
  const folders = pack?.folders;
  if (!folders) return out;
  const parentOf = f => (typeof f?.folder === 'string' ? folders.get?.(f.folder) : f?.folder) ?? null;
  for (const f of folders) {
    for (let cur = f, depth = 0; cur && depth < 10; cur = parentOf(cur), depth++) {
      if (re.test(fold(cur.name))) { out.add(f.id ?? f._id); break; }
    }
  }
  return out;
}

/** Converte uma entrada de índice em um registro simples. Exportada para testes. */
export function toSpellRecord(entry, pack) {
  const s = entry.system ?? {};
  return Object.freeze({
    uuid: entry.uuid ?? `Compendium.${pack.collection}.Item.${entry._id}`,
    id: entry._id,
    name: entry.name,
    key: fold(entry.name),
    img: entry.img,
    circle: spellCircle(entry),
    type: s.tipo ?? null,
    school: s.escola ?? null,
    cost: Number(s.ativacao?.custo) || null,
    execution: s.ativacao?.execucao ?? null,
    range: s.alcance ?? null,
    duration: s.duracao?.special || [s.duracao?.value, s.duracao?.units].filter(Boolean).join(' ') || null,
    durationUnits: s.duracao?.units ?? null,
    resistance: s.resistencia?.txt || null,
    book: s.source ?? '',
    packId: pack.collection,
    packLabel: pack.metadata?.label ?? pack.title ?? pack.collection
  });
}

/** Lista os compêndios de Item que podem conter magias. */
export function spellPacks(gameRef = globalThis.game) {
  return [...(gameRef?.packs ?? [])].filter(p => p.documentName === 'Item' && (!p.metadata?.system || p.metadata.system === 'tormenta20'));
}

let shared = null;

/** Índice comum: [{ pack, entries, error? }], um por compêndio. Chamadas simultâneas esperam o mesmo pedido. */
export function getCompendiumIndex({ refresh = false, gameRef = globalThis.game } = {}) {
  if (shared && !refresh) return shared;
  shared = Promise.all(spellPacks(gameRef).map(async pack => {
    if (!refresh) {
      const hit = await readPack(INDEX_KIND, pack, gameRef);
      if (hit) return { pack, entries: hit };
    }
    try {
      const entries = [...await pack.getIndex({ fields: INDEX_FIELDS })];
      writePack(INDEX_KIND, pack, entries, gameRef);
      return { pack, entries };
    } catch (error) {
      console.warn(`[T20 Toolkit] Não foi possível ler o compêndio ${pack.collection}:`, error);
      return { pack, entries: [], error };
    }
  }));
  return shared;
}

export async function getSpellIndex({ refresh = false, gameRef = globalThis.game } = {}) {
  if (cache && !refresh) return cache;
  const spells = [];
  const packs = [];
  const errors = [];
  for (const { pack, entries, error } of await getCompendiumIndex({ refresh, gameRef })) {
    if (error) { errors.push({ id: pack.collection, message: String(error?.message ?? error) }); continue; }
    let count = 0;
    for (const entry of entries) {
      if (entry.type !== 'magia') continue;
      spells.push(toSpellRecord(entry, pack));
      count++;
    }
    if (count) packs.push({ id: pack.collection, label: pack.metadata?.label ?? pack.collection, count });
  }
  spells.sort((a, b) => (a.circle ?? 9) - (b.circle ?? 9) || a.name.localeCompare(b.name, 'pt-BR'));
  cache = Object.freeze({ spells: Object.freeze(spells), packs: Object.freeze(packs), errors: Object.freeze(errors), builtAt: Date.now() });
  return cache;
}

export function invalidateSpellIndex() { cache = null; powerCache = null; plannerCache = null; shared = null; }

/** "Recarregar": esquece tudo e baixa de novo do servidor, sobrescrevendo o cache do navegador. */
export function refreshCompendiumIndex(gameRef = globalThis.game) {
  invalidateSpellIndex();
  return getCompendiumIndex({ refresh: true, gameRef });
}

let powerCache = null;

/** Índice dos poderes concedidos (tipo "concedido") de todos os compêndios de Item. */
export async function getGrantedPowerIndex({ refresh = false, gameRef = globalThis.game } = {}) {
  if (powerCache && !refresh) return powerCache;
  const out = [];
  for (const { pack, entries: index } of await getCompendiumIndex({ refresh, gameRef })) {
    for (const e of index) {
      if (e.type !== 'poder' || e.system?.tipo !== 'concedido') continue;
      out.push(Object.freeze({ uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, key: fold(e.name), img: e.img, tipo: 'concedido', subtipo: fold(e.system?.subtipo ?? ''), description: e.system?.description?.value ?? '', packLabel: pack.metadata?.label ?? pack.collection }));
    }
  }
  out.push(...worldGrantedPowers(gameRef, new Set(out.map(p => p.key))));
  powerCache = Object.freeze(out);
  return powerCache;
}

/**
 * Poderes concedidos criados no mundo (aba Itens), fora dos compêndios: entram nas listas dos deuses pelo subtipo.
 * Os que têm o mesmo nome de um poder de compêndio (cópias importadas) ficam de fora.
 */
export function worldGrantedPowers(gameRef = globalThis.game, skipKeys = new Set()) {
  return worldPowers('concedido', gameRef, skipKeys);
}

/** Poderes de um tipo ("concedido", "distincao") criados no mundo; os com nome de poder de compêndio ficam de fora. */
export function worldPowers(tipo, gameRef = globalThis.game, skipKeys = new Set()) {
  const out = [];
  for (const item of gameRef?.items ?? []) {
    if (item.type !== 'poder' || item.system?.tipo !== tipo) continue;
    const key = fold(item.name);
    if (skipKeys.has(key)) continue;
    skipKeys.add(key);
    out.push(Object.freeze({ uuid: item.uuid, name: item.name, key, img: item.img, packLabel: 'Itens do mundo', book: '', world: true, tipo, subtipo: fold(item.system?.subtipo ?? ''), description: item.system?.description?.value ?? '' }));
  }
  return out;
}

/** Poder criado, mudado ou apagado na aba Itens: as listas dos deuses são montadas de novo na próxima vez. */
function dropWorldPowers(item) {
  if (item?.type !== 'poder' || item.parent) return;
  powerCache = null;
  plannerCache = null;
}
if (globalThis.Hooks?.on) for (const h of ['createItem', 'updateItem', 'deleteItem']) globalThis.Hooks.on(h, dropWorldPowers);

let plannerCache = null;

/** Habilidades e armas naturais de criaturas (Dramatis Arton e o antigo Bestiário de Arton): não são opções de personagem. */
export const isCreaturePack = pack => /\.habilidades-do-bestiario$/.test(pack?.collection ?? '');

/**
 * Nomes dos poderes dos compêndios e da aba Itens: [{ name, key }]. Usa só o índice básico, que o Foundry já carrega ao
 * entrar no mundo: não baixa nada. Quem precisa da descrição ou do tipo usa getPlannerIndex.
 */
export function powerNames(gameRef = globalThis.game) {
  const names = new Map();
  const add = e => { if (e.type === 'poder') { const key = fold(e.name); if (!names.has(key)) names.set(key, Object.freeze({ name: e.name, key })); } };
  for (const pack of spellPacks(gameRef)) if (!isCreaturePack(pack)) for (const e of pack.index ?? []) add(e);
  for (const item of gameRef?.items ?? []) add(item);
  return Object.freeze([...names.values()]);
}

/** Poderes (classe, geral, habilidade de classe), classes, raças e equipamento de todos os compêndios (equipamento do sistema primeiro). */
export async function getPlannerIndex({ refresh = false, gameRef = globalThis.game } = {}) {
  if (plannerCache && !refresh) return plannerCache;
  const powers = [];
  const classes = [];
  const races = [];
  const gear = [];
  const loose = [];
  for (const { pack, entries: index } of await getCompendiumIndex({ refresh, gameRef })) {
    if (isCreaturePack(pack)) continue;
    const label = pack.metadata?.label ?? pack.collection;
    const magicFolders = magicFolderIds(pack);
    for (const e of index) {
      const uuid = e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`;
      if (e.type === 'classe') classes.push(Object.freeze({ uuid, name: e.name, key: fold(e.name), img: e.img, packLabel: label, pv: e.system?.pvPorNivel, pm: e.system?.pmPorNivel, skills: e.system?.pericias ?? null }));
      else if (e.type === 'race') races.push(Object.freeze({ uuid, name: e.name, key: fold(e.name), img: e.img, packLabel: label, atributos: e.system?.atributos ?? {}, dynamic: [...(e.system?.atributosDinamicos?.value ?? [])], dynamicText: e.system?.atributosDinamicos?.description ?? '', core: pack.collection.startsWith('tormenta20.'), grants: (e.system?.grants ?? []).flatMap(g => (g.choices ?? []).map(c => c.uuid)) }));
      else if (['arma', 'equipamento', 'tesouro', 'consumivel'].includes(e.type)) gear.push(Object.freeze({ uuid, name: e.name, key: fold(e.name), img: e.img, packLabel: label, book: e.system?.source ?? '', pack: pack.collection, core: pack.collection.startsWith('tormenta20.'), type: e.type, prof: e.system?.proficiencia ?? null, proposito: e.system?.proposito ?? null, price: Number(e.system?.preco) || 0, qty: Number(e.system?.qtd) || 1, magic: magicFolders.has(e.folder) || looksMagic(e) }));
      else if (e.type === 'poder' && ['classe', 'geral', 'ability', 'origem', 'concedido', 'complicacao', 'distincao', 'racial'].includes(e.system?.tipo)) {
        let tipo = e.system.tipo;
        let subtipo = fold(e.system?.subtipo ?? '');
        // Suplementos de Arton grava algumas complicações (Maneta, Falastrão...) como poder geral com subtipo "Complicação [do <classe>]".
        const comp = tipo === 'geral' && subtipo.match(/^complicacao(?: d[aeo] (.+))?$/);
        if (comp) { tipo = 'complicacao'; subtipo = comp[1] ?? ''; }
        else if (tipo === 'geral' && LOOSE_SUBTYPES.includes(subtipo)) tipo = 'opcao';
        const rec = { uuid, name: e.name, key: fold(e.name), img: e.img, packLabel: label, book: e.system?.source ?? '', tipo, subtipo, description: e.system?.description?.value ?? '' };
        if (tipo === 'geral' && isDistinctionPack(pack)) loose.push({ rec, official: isOfficialPack(pack) });
        else powers.push(Object.freeze(rec));
      }
    }
  }
  // Poderes gerais dos compêndios de distinção: poder da distinção ou opção de outro poder (distinctions.js).
  const hints = distinctionHints(powers);
  for (const { rec, official } of loose) powers.push(Object.freeze({ ...rec, ...distinctionPackTipo(rec, hints, { official }) }));
  powers.push(...worldGrantedPowers(gameRef, new Set(powers.filter(p => p.tipo === 'concedido').map(p => p.key))));
  powers.push(...worldPowers('distincao', gameRef, new Set(powers.filter(p => p.tipo === 'distincao').map(p => p.key))));
  powers.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  classes.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  races.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  gear.sort((a, b) => (b.core - a.core) || a.name.localeCompare(b.name, 'pt-BR'));
  plannerCache = Object.freeze({ powers: Object.freeze(powers), powerByUuid: new Map(powers.map(p => [p.uuid, p])), classes: Object.freeze(classes), races: Object.freeze(races), gear: Object.freeze(gear) });
  return plannerCache;
}
