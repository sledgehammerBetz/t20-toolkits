/**
 * Melhorias e encantos dos compêndios (Biblioteca de Arton): lê os itens "(melhoria)" e "(encanto)" dos módulos de
 * suplemento e os põe na aba de melhorias do sistema e na Forja. Regras em compendio-rules.js.
 */
import { isSupplementPack } from '../core/supplements.js';
import { augmentKind, parseCompendiumAugment } from './compendio-rules.js';
import { applyCompendiumAugments } from './melhorias-rules.js';
import { setCompendiumUpgrades, setCompendiumEnchants, setCompendiumEnchantRequires, EXTRA_MATERIALS } from '../fabricacao/forja-rules.js';

const loc = v => (typeof v === 'string' && globalThis.game?.i18n ? game.i18n.localize(v) : String(v ?? ''));

/** Entradas lidas na última carga (para a API e os testes). */
let loaded = [];
export const compendiumAugments = () => loaded;

/**
 * Lê os itens dos compêndios de suplemento ativos e atualiza as listas. Devolve quantas entradas entraram.
 * Só o nome vem do índice; os documentos (com a descrição) só dos que têm "(melhoria)" ou "(encanto)" no nome.
 */
export async function loadCompendiumAugments(gameRef = globalThis.game) {
  const entries = [];
  for (const pack of gameRef?.packs ?? []) {
    if (pack.documentName !== 'Item' || !isSupplementPack(pack, gameRef)) continue;
    try {
      const index = await pack.getIndex();
      const ids = [...index].filter(e => augmentKind(e.name)).map(e => e._id);
      if (!ids.length) continue;
      const docs = await pack.getDocuments({ _id__in: ids });
      for (const d of docs) { const r = parseCompendiumAugment(d); if (r) entries.push(r); }
    } catch (error) {
      console.warn(`[T20 Toolkit] Melhorias dos compêndios: não foi possível ler ${pack.collection}.`, error);
    }
  }
  const out = applyCompendiumAugments(globalThis.CONFIG?.T20, entries, loc);
  setCompendiumUpgrades(out.forge);
  setCompendiumEnchants(out.forgeEnchants);
  setCompendiumEnchantRequires(out.enchantRequires);
  loaded = Object.freeze(entries);
  return entries.length;
}

/** Materiais especiais que o sistema não tem (aço sillariano, vidro selentino...) na lista de materiais da aba do item. */
export function addExtraMaterials(T20 = globalThis.CONFIG?.T20) {
  if (!T20) return 0;
  Object.assign(T20.specialMaterials ??= {}, EXTRA_MATERIALS);
  return Object.keys(EXTRA_MATERIALS).length;
}
