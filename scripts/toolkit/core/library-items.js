/**
 * Itens da Biblioteca de Arton para as fichas de base, negócio e domínio: a descrição e a imagem de cada opção e o
 * item arrastado para a ficha. O Toolkit só lê nome, texto e imagem; custo, pré-requisitos e bônus continuam sendo os
 * dele, e os efeitos do item nunca são copiados (senão o bônus somaria duas vezes). Sem a Biblioteca, nada muda.
 *
 * Cada opção é achada pelo tipo do item (`comodo`, `mobilia`) ou pelo fim do nome: "Forja (construção)".
 */
import { fold, escapeHtml } from './t20.js';
import { isSupplementPack } from './supplements.js';
import { enrichDescription } from '../ui/enrich.js';

const SUFFIX = Object.freeze({ construcao: 'construcao', ativo: 'ativo', 'tipo de base': 'tipo', dominio: 'dominio' });
/** Onde cada tipo de item se usa, para avisar quem soltou na ficha errada. */
export const KIND_PLACE = Object.freeze({
  construcao: 'na ficha do domínio', dominio: 'na janela Novo domínio', ativo: 'na ficha do negócio',
  comodo: 'na ficha da base', mobilia: 'na ficha da base', tipo: 'na ficha da base'
});
/** Mais opções do mesmo tipo com a mesma imagem do que isto: é um ícone genérico, que não ajuda a reconhecer nada. */
const GENERIC = 5;

/** { kind, name } de um item (ou de uma entrada de índice), sem o complemento do nome; null se não é uma opção. */
export function libraryKind(item) {
  const name = String(item?.name ?? '').trim();
  if (item?.type === 'comodo' || item?.type === 'mobilia') return { kind: item.type, name };
  const m = name.match(/^(.+?)\s*\(([^()]+)\)$/);
  const kind = m && Object.hasOwn(SUFFIX, fold(m[2])) ? SUFFIX[fold(m[2])] : null;
  return kind ? { kind, name: m[1] } : null;
}

/** Entradas de índice → Map('tipo:nome' → { uuid, name, img }). A primeira com o nome vale. */
export function indexLibrary(entries = []) {
  const map = new Map(), images = new Map();
  for (const e of entries) {
    const k = libraryKind(e);
    if (!k) continue;
    const key = `${k.kind}:${fold(k.name)}`;
    if (map.has(key)) continue;
    map.set(key, { uuid: e.uuid, name: k.name, img: e.img ?? '', kind: k.kind });
    const shared = `${k.kind}:${e.img}`;
    images.set(shared, (images.get(shared) ?? 0) + 1);
  }
  for (const e of map.values()) if (images.get(`${e.kind}:${e.img}`) > GENERIC) e.img = '';
  return map;
}

let index = null;
const texts = new Map();

/** Índice dos compêndios já carregado pelo Foundry ao abrir o mundo: dá para montar sem esperar. */
function library() {
  index ??= indexLibrary([...(globalThis.game?.packs ?? [])].filter(p => p.documentName === 'Item' && isSupplementPack(p))
    .flatMap(p => [...(p.index ?? [])].map(e => ({ type: e.type, name: e.name, img: e.img, uuid: e.uuid ?? `Compendium.${p.collection}.Item.${e._id}` }))));
  return index;
}

/** Item da Biblioteca com esse nome, ou null. `kind`: construcao, dominio, ativo, comodo, mobilia ou tipo. */
export const libraryEntry = (kind, name) => library().get(`${kind}:${fold(name)}`) ?? null;
/** Imagem da opção ('' sem a Biblioteca ou com ícone genérico). */
export const libraryImg = (kind, name) => libraryEntry(kind, name)?.img ?? '';
/** Alguma opção desse tipo está nos compêndios ativos? */
export const hasLibrary = kind => [...library().keys()].some(k => k.startsWith(`${kind}:`));

/** Descrição do item, como está no compêndio ('' se não houver). */
export async function libraryText(kind, name) {
  const e = libraryEntry(kind, name);
  if (!e) return '';
  if (!texts.has(e.uuid)) {
    try { texts.set(e.uuid, (await fromUuid(e.uuid))?.system?.description?.value ?? ''); } catch (error) {
      console.warn(`[T20 Toolkit] Não foi possível ler ${e.name} na Biblioteca:`, error);
      return '';
    }
  }
  return texts.get(e.uuid);
}

/** Texto do livro com a imagem, para o painel da opção escolhida. Vazio sem a Biblioteca. */
export async function libraryBlock(kind, name) {
  const text = await libraryText(kind, name);
  if (!text) return '';
  const img = libraryImg(kind, name);
  return `<section class="t20tk-lib" aria-label="Descrição de ${escapeHtml(name)}">${img ? `<img src="${escapeHtml(img)}" alt="">` : ''}<div>${await enrichDescription(text)}</div></section>`;
}

/** Imagem e descrição da Biblioteca por cima dos dados de um item novo. Os efeitos não vêm. */
export async function withLibrary(kind, name, data) {
  const img = libraryImg(kind, name), text = await libraryText(kind, name);
  if (img) data.img = img;
  if (text) data.system.description = { ...data.system.description, value: text };
  return data;
}

/**
 * Liga a janela para receber itens arrastados. `accept(found)` recebe { kind, name, item } e devolve true se tratou;
 * senão a pessoa é avisada de onde aquele item se usa. Atores e outros arrastos passam direto.
 */
export function installLibraryDrop(app, accept) {
  const el = app.element, over = on => el.classList.toggle('t20tk-lib-over', on);
  const isItem = ev => [...(ev.dataTransfer?.types ?? [])].includes('text/plain');
  el.addEventListener('dragover', ev => { if (!isItem(ev)) return; ev.preventDefault(); over(true); });
  el.addEventListener('dragleave', ev => { if (!el.contains(ev.relatedTarget)) over(false); });
  el.addEventListener('drop', async ev => {
    over(false);
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    if (data?.type !== 'Item' || !data.uuid) return;
    ev.preventDefault();
    ev.stopPropagation();
    const item = await fromUuid(data.uuid);
    if (!item) return;
    const found = libraryKind(item);
    if (found && await accept({ ...found, item })) return;
    ui.notifications.warn(found ? `${item.name}: solte ${KIND_PLACE[found.kind]}.` : `${item.name} não é uma opção de base, negócio ou domínio.`);
  });
}

/** Compêndio mexido ou módulo trocado: monta o índice de novo na próxima leitura. */
export function installLibrary() {
  Hooks.on('updateCompendium', () => { index = null; texts.clear(); });
}
