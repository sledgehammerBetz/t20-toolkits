/**
 * Tesouro — livros ligados pelo mestre (setting de mundo `tesouroLivros` = { herois: true, … }).
 * Os itens mundanos dos compêndios do Suplementos de Arton de cada livro ligado entram nas Tabelas 8-3 e 8-4
 * (regra em tesouro-rules.js: `extraSlot`, `extraPick`). Sem livro ligado, as tabelas são as do livro básico.
 */
import { MODULE_ID } from '../../constants.js';
import { BOOKS, EXTRA_SLOTS, extraSlot } from './tesouro-rules.js';
import { supplementPack } from '../core/supplements.js';

export const SETTING = 'tesouroLivros';

export function registerTreasureBooksSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Tesouro: livros', hint: 'Livros cujos itens entram nas Tabelas 8-3 e 8-4 do tesouro (aba Tesouro do Grupo).',
    scope: 'world', config: false, type: Object, default: {},
    onChange: () => { extrasCache = null; for (const app of foundry.applications.instances.values()) if (app.id === 't20tk-grupo' && app.rendered) app.render(); }
  });
}

export const normalizeBooks = raw => Object.fromEntries(BOOKS.map(b => [b.id, !!(raw && typeof raw === 'object' && raw[b.id])]));
export const getBooks = () => { try { return normalizeBooks(game.settings.get(MODULE_ID, SETTING)); } catch { return normalizeBooks({}); } };
export async function setBooks(patch) {
  if (!game.user?.isGM) throw new Error('Só o mestre escolhe os livros do tesouro.');
  return game.settings.set(MODULE_ID, SETTING, normalizeBooks({ ...getBooks(), ...patch }));
}

/** Livros que existem neste mundo (o compêndio do Suplementos de Arton está instalado). */
export const availableBooks = () => BOOKS.filter(b => supplementPack(b.pack));

const folderPath = (pack, id) => {
  const out = [];
  for (let f = pack.folders?.get(id), guard = 0; f && guard < 10; f = f.folder ? (typeof f.folder === 'string' ? pack.folders.get(f.folder) : f.folder) : null, guard++) out.unshift(f.name);
  return out.join('/');
};

let extrasCache = null;

/**
 * Itens extras por tabela dos livros ligados: { diverso: [{ name, uuid, book }], arma, armadura, esoterico }.
 * Os itens com o mesmo nome de um item do livro básico ficam de fora (já estão na tabela).
 */
export async function treasureExtras(books = getBooks(), { coreNames = [] } = {}) {
  const on = BOOKS.filter(b => books[b.id]);
  const key = on.map(b => b.id).join(',');
  if (extrasCache?.key === key) return extrasCache.extras;
  const extras = Object.fromEntries(EXTRA_SLOTS.map(s => [s, []]));
  const skip = new Set(coreNames.map(n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()));
  for (const b of on) {
    const pack = supplementPack(b.pack);
    if (!pack) continue;
    const index = await pack.getIndex({ fields: ['system.preco', 'system.tipo', 'folder'] });
    for (const e of index) {
      const slot = extraSlot(e, folderPath(pack, e.folder));
      const k = e.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      if (!slot || skip.has(k) || extras[slot].some(x => x.key === k)) continue;
      extras[slot].push({ name: e.name, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, book: b.label, key: k });
    }
  }
  for (const s of EXTRA_SLOTS) extras[s].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  extrasCache = { key, extras };
  return extras;
}
