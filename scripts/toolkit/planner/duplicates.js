/**
 * Poderes, magias e classes repetidos na ficha (mesmo tipo, nome, escolha e texto): acha e remove as cópias, ficando com a mais antiga.
 * Serve para limpar fichas criadas antes da correção da criação em dobro do Planejador. Habilidades que o jogo
 * permite repetir (Armadilha Terrível, Proficiência para outra arma…) só contam como cópia se o texto e a escolha
 * forem idênticos; mesmo assim a janela mostra a lista e pergunta antes de apagar.
 */
import { MODULE_ID } from '../../constants.js';
import { fold } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';
import { plural } from '../ui/components.js';

export const DEDUP_TYPES = Object.freeze(['poder', 'magia', 'classe']);

const plain = html => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const created = i => Number(i?._stats?.createdTime) || 0;

/** Chave de comparação de um item (ou null se o tipo não entra na limpeza). Exportada para testes. */
export function duplicateKey(item, moduleId = MODULE_ID) {
  if (!DEDUP_TYPES.includes(item?.type)) return null;
  if (item.type === 'classe') return `classe|${fold(item.name ?? '')}`; // a mesma classe duas vezes nunca é de propósito (soma níveis errado)
  const f = item.flags?.[moduleId] ?? {};
  return [item.type, fold(item.name ?? ''), String(f.choice ?? ''), fold(plain(item.system?.description?.value)).slice(0, 400)].join('|');
}

/**
 * Agrupa as cópias. Recebe os itens da ficha (documentos ou objetos simples).
 * @returns {{ keep: object, extra: object[] }[]}  um grupo por item repetido; `extra` são as cópias a remover.
 */
export function findDuplicates(items = [], moduleId = MODULE_ID) {
  const map = new Map();
  for (const it of items) {
    const k = duplicateKey(it, moduleId);
    if (!k) continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  return [...map.values()].filter(g => g.length > 1).map(g => {
    const sorted = [...g].sort((a, b) => created(a) - created(b));
    return { keep: sorted[0], extra: sorted.slice(1) };
  });
}

/** Quantas cópias sobram para remover. */
export const duplicateCount = (items, moduleId = MODULE_ID) => findDuplicates(items, moduleId).reduce((s, g) => s + g.extra.length, 0);

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Mostra as cópias e, se o jogador confirmar, apaga. Devolve quantas foram removidas. */
export async function removeDuplicates(actor) {
  if (!actor) { ui.notifications?.warn('T20 Toolkit: escolha uma ficha (token selecionado ou nome).'); return 0; }
  if (!actor.isOwner) { ui.notifications?.warn('T20 Toolkit: você não controla essa ficha.'); return 0; }
  const groups = findDuplicates([...actor.items], MODULE_ID);
  if (!groups.length) { ui.notifications?.info(`${actor.name}: nenhum poder, magia ou classe repetidos.`); return 0; }
  const ids = groups.flatMap(g => g.extra.map(i => i.id));
  const list = groups.map(g => `<li><b>${esc(g.keep.name)}</b> × ${g.extra.length + 1} → fica 1</li>`).join('');
  const ok = await toolkitDialog().confirm({
    window: { title: 'Remover repetidos' },
    content: `<p>Em <b>${esc(actor.name)}</b> há ${ids.length} cópia(s) repetida(s):</p><ul>${list}</ul><p>Fica o mais antigo de cada um; as cópias são apagadas.</p>`,
    rejectClose: false
  });
  if (!ok) return 0;
  // Os ids removidos saem também do histórico do Planejador, para o "Desfazer" não procurar itens que não existem mais.
  const history = foundry.utils.deepClone(actor.getFlag(MODULE_ID, 'history') ?? {});
  const gone = new Set(ids);
  let touched = false;
  for (const h of Object.values(history)) {
    if (!Array.isArray(h?.created)) continue;
    const next = h.created.filter(id => !gone.has(id));
    if (next.length !== h.created.length) { h.created = next; touched = true; }
  }
  await actor.deleteEmbeddedDocuments('Item', ids);
  if (touched) await actor.update({ [`flags.${MODULE_ID}.history`]: history });
  ui.notifications?.info(`${actor.name}: ${plural(ids.length, 'cópia removida', 'cópias removidas')}.`);
  return ids.length;
}
