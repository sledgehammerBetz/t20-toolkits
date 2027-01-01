/**
 * O que uma base, um negócio ou um domínio guarda fora do próprio ator: os personagens (dono, regente, residentes),
 * a base ligada ao negócio e as entradas de homebrew que ele usa. `flags.t20-toolkit.vinculos` leva os nomes e uma
 * cópia do homebrew, para a ficha exportada se refazer em outro mundo:
 *  - personagem ou base com o mesmo nome no mundo novo: a ligação volta sozinha (também se a ficha chegar depois);
 *  - homebrew que falta no mundo novo: entra no Homebrew do mestre (o que já existe com o mesmo id não muda);
 *  - quem não existe no mundo fica anotado pelo nome (`missingLinks`) e não atrapalha o resto.
 * Só o mestre ativo grava. As fichas dos personagens não vão junto: cada uma é exportada à parte.
 */
import { MODULE_ID } from '../../constants.js';
import { fold } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { getHomebrew, importHomebrew } from '../homebrew/homebrew-actions.js';
import { isHomebrewId } from '../homebrew/homebrew-rules.js';

const F = MODULE_ID;
const flagsOf = actor => actor?.flags?.[F] ?? {};
const log = error => console.error('[T20 Toolkit] Ligações de base, negócio e domínio:', error);

/** 'bases', 'negocio' ou 'dominio'; null se o ator não é um lugar. Aceita também os dados crus de um arquivo. */
export function placeKind(actor) {
  if (actor?.type === 'bases') return 'bases';
  if (actor?.type !== 'simple') return null;
  return flagsOf(actor).negocio?.id ? 'negocio' : flagsOf(actor).dominio?.id ? 'dominio' : null;
}

/** Ids para fora do ator: { pessoas, bases, homebrew: { tipo: [ids] } }. */
export function linksOf(actor) {
  const kind = placeKind(actor), f = flagsOf(actor), items = [...(actor?.items ?? [])];
  const uniq = list => [...new Set(list.filter(Boolean))];
  const hb = list => uniq(list).filter(isHomebrewId);
  if (kind === 'bases') return {
    pessoas: uniq([...(actor.system?.residentes ?? []), ...items.flatMap(i => i.flags?.[F]?.ocupantes ?? [])]), bases: [],
    homebrew: { comodos: hb(items.map(i => i.flags?.[F]?.comodo)), mobilias: hb(items.map(i => i.flags?.[F]?.mobilia)) }
  };
  if (kind === 'negocio') return {
    pessoas: uniq([f.negocio.ownerId, ...(f.negocio.away ?? [])]), bases: uniq([f.negocio.baseId]),
    homebrew: { ativos: hb([...(f.negocio.assets ?? []), ...Object.values(f.negocio.choices ?? {})]) }
  };
  if (kind === 'dominio') return {
    pessoas: uniq([f.dominio.regentId, ...(f.dominio.council ?? []), ...Object.values(f.dominio.assign ?? {})]), bases: [], homebrew: { construcoes: hb(f.dominio.buildings ?? []) }
  };
  return { pessoas: [], bases: [], homebrew: {} };
}

/** Nomes de quem está ligado ao lugar e não existe neste mundo. */
export function missingLinks(actor) {
  const l = linksOf(actor), v = flagsOf(actor).vinculos ?? {};
  return ['pessoas', 'bases'].flatMap(k => l[k].filter(id => !game.actors.has(id)).map(id => v[k]?.[id] ?? 'personagem sem nome'));
}

/** Ids que não existem aqui → ficha de mesmo nome neste mundo (só quando há uma só). */
function matches(actor) {
  const l = linksOf(actor), v = flagsOf(actor).vinculos ?? {}, map = new Map();
  for (const [k, type] of [['pessoas', 'character'], ['bases', 'bases']]) for (const id of l[k]) {
    const name = v[k]?.[id];
    if (!name || game.actors.has(id)) continue;
    const found = [...game.actors].filter(a => a.type === type && a.id !== actor.id && fold(a.name) === fold(name));
    if (found.length === 1) map.set(id, found[0].id);
  }
  return map;
}

async function relink(actor, map) {
  const to = id => map.get(id) ?? id, f = flagsOf(actor);
  const set = list => [...new Set(list.map(to))];
  if (actor.type === 'bases') {
    await actor.update({ 'system.residentes': set([...(actor.system?.residentes ?? [])]) });
    const rooms = [...actor.items].filter(i => (i.flags?.[F]?.ocupantes ?? []).some(id => map.has(id)));
    if (rooms.length) await actor.updateEmbeddedDocuments('Item', rooms.map(i => ({ _id: i.id, [`flags.${F}.ocupantes`]: set(i.flags[F].ocupantes) })));
  } else if (f.negocio) {
    const b = f.negocio;
    await actor.update({ [`flags.${F}.==negocio`]: { ...b, ownerId: to(b.ownerId), away: set(b.away ?? []), baseId: to(b.baseId) } });
  } else {
    const d = f.dominio;
    await actor.update({ [`flags.${F}.==dominio`]: { ...d, regentId: to(d.regentId), council: set(d.council ?? []), assign: Object.fromEntries(Object.entries(d.assign ?? {}).map(([k, id]) => [k, to(id)])) } });
  }
}

/** Homebrew que veio no arquivo e falta neste mundo. Só na chegada: o que o mestre apagar depois não volta. */
async function bringHomebrew(actor) {
  const v = flagsOf(actor).vinculos;
  if (!v?.homebrew || !v.mundo || v.mundo === game.world.id) return;
  const here = getHomebrew(), used = linksOf(actor).homebrew, add = {};
  for (const [kind, ids] of Object.entries(used)) {
    const list = (v.homebrew[kind] ?? []).filter(e => ids.includes(e.id) && !here[kind].some(x => x.id === e.id));
    if (list.length) add[kind] = list;
  }
  const names = Object.values(add).flat().map(e => e.name);
  if (!names.length) return;
  await importHomebrew(add);
  ui.notifications.info(`T20 Toolkit: ${actor.name} trouxe homebrew para este mundo: ${names.join(', ')}.`);
}

/** Importar por cima de um ator copia o id interno: com dois iguais, o mais novo ganha outro. */
async function separate(actor) {
  const kind = placeKind(actor);
  if (kind === 'bases') return;
  const data = flagsOf(actor)[kind], born = a => a._stats?.createdTime ?? 0;
  const twin = [...game.actors].find(a => a.id !== actor.id && placeKind(a) === kind && flagsOf(a)[kind].id === data.id);
  if (twin && (born(actor) > born(twin) || (born(actor) === born(twin) && actor.id > twin.id))) await actor.update({ [`flags.${F}.==${kind}`]: { ...data, id: foundry.utils.randomID() } });
}

/** Nomes e homebrew de agora, com o que já estava anotado para o que falta neste mundo. */
function snapshot(actor) {
  const l = linksOf(actor), old = flagsOf(actor).vinculos ?? {}, here = getHomebrew();
  const names = k => Object.fromEntries(l[k].map(id => [id, game.actors.get(id)?.name ?? old[k]?.[id]]).filter(([, n]) => n));
  const homebrew = {};
  for (const [kind, ids] of Object.entries(l.homebrew)) {
    const list = ids.map(id => here[kind].find(e => e.id === id) ?? old.homebrew?.[kind]?.find(e => e.id === id)).filter(Boolean);
    if (list.length) homebrew[kind] = list;
  }
  return { mundo: game.world.id, pessoas: names('pessoas'), bases: names('bases'), homebrew };
}

async function sync(actor) {
  if (!actor || !game.actors.has(actor.id) || !placeKind(actor)) return;
  await bringHomebrew(actor);
  await separate(actor);
  const map = matches(actor);
  if (map.size) await relink(actor, map);
  const next = snapshot(actor), plain = v => JSON.stringify(v ?? null);
  if (plain(next) !== plain(flagsOf(actor).vinculos)) await actor.update({ [`flags.${F}.==vinculos`]: next });
}

// Um de cada vez: duas fichas chegando juntas não gravam o homebrew uma por cima da outra.
let queue = Promise.resolve();
/** Refaz as ligações do lugar (mestre ativo). Chamado também ao abrir e ao exportar a ficha. */
export function syncLinks(actor) {
  if (!isActiveGM()) return Promise.resolve();
  queue = queue.then(() => sync(actor)).catch(log);
  return queue;
}
const allPlaces = () => [...(game.actors ?? [])].filter(placeKind);

/** Ganchos (no `ready`, depois da conversão dos domínios e negócios antigos). */
export function installLinks() {
  const waiting = new Set();
  let timer = null, all = false;
  const later = actor => {
    if (!isActiveGM()) return;
    if (actor) waiting.add(actor); else all = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const list = all ? allPlaces() : [...waiting];
      waiting.clear();
      all = false;
      list.forEach(syncLinks);
    }, 400);
  };
  const changed = (actor, change = {}) => {
    if (placeKind(actor)) later(actor);
    // Personagem ou base que chega, ou que muda de nome, pode ser quem faltava.
    if (['character', 'bases'].includes(actor.type) && 'name' in change) later();
  };
  Hooks.on('createActor', actor => changed(actor, { name: actor.name }));
  Hooks.on('updateActor', changed);
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, item => { if (item.parent?.type === 'bases') later(item.parent); });
  later();
}

/* ---------- arquivo ---------- */

/** Baixa a ficha com tudo o que é dela (o mesmo arquivo de Exportar dados do Foundry). */
export async function exportPlace(actor) {
  await syncLinks(actor);
  return actor.exportToJSON();
}

/** Cria o lugar a partir do arquivo de outro mundo. Devolve o ator. */
export async function importPlace(json) {
  if (!game.user?.isGM) throw new Error('Só o mestre importa.');
  let raw;
  try { raw = typeof json === 'string' ? JSON.parse(json) : json; } catch { throw new Error('O arquivo não é uma ficha exportada.'); }
  if (!placeKind(raw)) throw new Error('O arquivo não é de uma base, um negócio ou um domínio do Toolkit.');
  const { inGroupFolder } = await import('../grupo/pasta.js');
  const Doc = Actor.implementation;
  // As mesmas etapas do Importar dados do Foundry, mas criando o ator em vez de escrever por cima de um.
  const doc = Doc.fromImport ? await Doc.fromImport(raw) : raw;
  const data = { ...game.actors.fromCompendium(doc), folder: null, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, ...inGroupFolder() };
  const actor = await Doc.create(data);
  await syncLinks(actor);
  return actor;
}
