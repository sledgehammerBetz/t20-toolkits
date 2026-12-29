/**
 * Cabeçalho das janelas e da ficha: o desenho de cada cor (icons/cabecalhos/*.svg, pintado com o destaque), outro
 * desenho escolhido pelo usuário ou uma imagem dele. Preferência individual, como o tema: nada vai para a ficha
 * nem para o mundo, e os outros jogadores não veem.
 *
 * Configuração "cabecalho": { desenho, imagem, personagens: { [id do ator]: imagem } }, com imagem = { src, y, zoom, veil }.
 * Vale a primeira que existir: imagem do personagem, imagem de todas as janelas, desenho escolhido, desenho da cor.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { MIN_VEIL } from './cores.js';

export const HEADER_SETTING = 'cabecalho';

/** Desenhos na ordem da grade do Figma; o id é o nome do arquivo em icons/cabecalhos. */
export const HEADER_DRAWINGS = Object.freeze([
  ['foundry', 'Foundry'], ['espada', 'Espada e magia'], ['garras', 'Garras'], ['mapa', 'Mapa'], ['tentaculos', 'Tentáculos'],
  ['constelacoes', 'Constelações'], ['valkaria', 'Libertação de Valkaria'], ['rubi', 'Coração de Rubi'], ['guerra', 'Guerra Artoniana'],
  ['dragoes', 'Duelo de Dragões'], ['fim', 'Fim dos Tempos'], ['fulgor', 'Fulgor dos Deuses'], ['espadas', 'Espadas de fogo e gelo'],
  ['corvos', 'Corvos'], ['asas', 'Asas'], ['gruta', 'Gruta'], ['chamas', 'Chamas e flecha'], ['labirinto', 'Labirinto'],
  ['estandartes', 'Estandartes'], ['rubro', 'Rubro'], ['arcano', 'Arcano'], ['floresta', 'Floresta'], ['torres', 'Torres']
].map(([id, label]) => Object.freeze({ id, label })));

/** Todas as escolhas do seletor: seguir a cor, nenhum ou um dos 23. */
export const HEADER_CHOICES = Object.freeze([{ id: 'cor', label: 'O da cor' }, { id: 'nenhum', label: 'Nenhum' }, ...HEADER_DRAWINGS]);
const CHOICE_IDS = new Set(HEADER_CHOICES.map(c => c.id));

export const ZOOM_MAX = 250;
const clamp = (value, min, max, fallback) => { const n = Number(value); return value !== null && value !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback; };

/** Imagem válida, com os ajustes dentro dos limites, ou null. */
export function normalizeImage(raw) {
  const src = typeof raw?.src === 'string' ? raw.src.trim() : '';
  return src ? { src, y: clamp(raw.y, 0, 100, 50), zoom: clamp(raw.zoom, 100, ZOOM_MAX, 100), veil: clamp(raw.veil, MIN_VEIL, 100, MIN_VEIL) } : null;
}

export function normalizeHeader(raw) {
  const people = Object.entries(raw?.personagens ?? {}).map(([id, img]) => [id, normalizeImage(img)]).filter(([, img]) => img);
  return { desenho: CHOICE_IDS.has(raw?.desenho) ? raw.desenho : 'cor', imagem: normalizeImage(raw?.imagem), personagens: Object.fromEntries(people) };
}

export function registerHeaderSetting({ gameRef = globalThis.game, onChange } = {}) {
  gameRef?.settings?.register?.(MODULE_ID, HEADER_SETTING, {
    name: 'Cabeçalho das janelas', scope: 'user', config: false, type: Object, default: {}, onChange
  });
}

export function getHeader({ gameRef = globalThis.game } = {}) {
  try { return normalizeHeader(gameRef?.settings?.get?.(MODULE_ID, HEADER_SETTING)); } catch { return normalizeHeader(null); /* ainda não registrada */ }
}
export const setHeader = (header, { gameRef = globalThis.game } = {}) => gameRef.settings.set(MODULE_ID, HEADER_SETTING, normalizeHeader(header));

/** Escolhe um desenho. Tira a imagem de todas as janelas, que ficaria por cima; as dos personagens continuam. */
export async function setHeaderDrawing(id, options) {
  if (!CHOICE_IDS.has(id)) throw new RangeError(`Desenho desconhecido. Use: ${[...CHOICE_IDS].join(', ')}.`);
  return setHeader({ ...getHeader(options), desenho: id, imagem: null }, options);
}

/** Põe a imagem num personagem (`actorId`) ou, sem ele, em todas as janelas. */
export function withImage(header, image, { actorId = null, dropActor = null } = {}) {
  const personagens = { ...header.personagens };
  if (actorId) return { ...header, personagens: { ...personagens, [actorId]: image } };
  delete personagens[dropActor]; // a imagem só dele esconderia a nova
  return { ...header, imagem: image, personagens };
}
/** Tira a imagem que aparece neste personagem: a dele, se houver; senão a de todas as janelas. */
export function withoutImage(header, actorId = null) {
  const { [actorId]: own, ...personagens } = header.personagens;
  return own ? { ...header, personagens } : { ...header, imagem: null };
}

/** O que mostrar: { image } ou { drawing } (id do desenho, ou null para nenhum). */
export function resolveHeader(header, actorId, presetDrawing) {
  const image = (actorId && header.personagens[actorId]) || header.imagem;
  if (image) return { image, drawing: null };
  return { image: null, drawing: header.desenho === 'cor' ? presetDrawing : header.desenho === 'nenhum' ? null : header.desenho };
}

export const headerLabel = header => header.imagem ? 'a sua imagem' : HEADER_CHOICES.find(c => c.id === header.desenho).label.replace(/^O da cor$/, 'o da cor').replace(/^Nenhum$/, 'nenhum');

/** Miolo do fundo: o desenho, ou a imagem com o véu por cima. */
export function headerInner({ image, drawing }) {
  if (image) return `<img src="${escapeHtml(image.src)}" alt="" style="object-position:50% ${image.y}%;transform:scale(${image.zoom / 100});transform-origin:50% ${image.y}%"><span class="t20tk-hero-veil" style="--veil:${image.veil}%"></span>`;
  return drawing ? `<span class="t20tk-desenho" data-desenho="${escapeHtml(drawing)}"></span>` : '';
}

/** Fundo do cabeçalho. Sem `actor`, mostra a escolha geral (também é a amostra dos painéis). */
export function headerBgHTML({ actor = null, drawing, header = getHeader() } = {}) {
  const what = resolveHeader(header, actor?.id, drawing);
  return `<span class="t20tk-hero-bg${what.image ? ' is-image' : ''}" data-t20-hero="${escapeHtml(actor?.id ?? '')}" aria-hidden="true">${headerInner(what)}</span>`;
}

/** Repinta os cabeçalhos abertos e marca a escolha nos painéis, sem redesenhar as janelas. */
export function paintHeaders(doc, presetDrawing, header = getHeader()) {
  for (const el of doc.querySelectorAll('[data-t20-hero]')) {
    const what = resolveHeader(header, el.dataset.t20Hero, presetDrawing);
    el.classList.toggle('is-image', !!what.image);
    el.innerHTML = headerInner(what);
  }
  const current = header.imagem ? 'imagem' : header.desenho;
  for (const el of doc.querySelectorAll('[data-t20-drawing]')) el.setAttribute('aria-pressed', String(el.dataset.t20Drawing === current));
  for (const el of doc.querySelectorAll('[data-t20-drawing-label]')) el.textContent = headerLabel(header);
  for (const el of doc.querySelectorAll('select[data-t20-drawing-select]')) el.value = header.imagem ? '' : header.desenho;
}

/* ---------------------------------------------------------------------- */
/*  Imagens                                                               */
/* ---------------------------------------------------------------------- */

/** Escolhe um arquivo de imagem no Foundry; quem não tem permissão de navegar pelos arquivos informa o endereço. */
export async function pickImage({ current = '' } = {}) {
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  if (game.user.can('FILES_BROWSE')) {
    return new Promise(resolve => { new FilePicker({ type: 'image', current, callback: path => resolve(path || null) }).browse(); });
  }
  const { toolkitDialog } = await import('./dialog.js');
  const src = await toolkitDialog().prompt({
    window: { title: 'Imagem do cabeçalho' }, rejectClose: false,
    content: `<p>Você não tem permissão para ver os arquivos do servidor. Cole o endereço de uma imagem, ou peça ao mestre a permissão "Usar navegador de arquivos".</p>
      <div class="form-group"><label for="t20tk-img-url">Endereço da imagem</label><input id="t20tk-img-url" type="text" name="src" value="${escapeHtml(current)}" placeholder="https://"></div>`,
    ok: { label: 'Usar', callback: (event, button) => button.form.elements.src.value.trim() }
  });
  return src || null;
}

/** Pixels RGBA da imagem reduzida, ou null (não carregou, ou o site de origem não deixa ler). */
export async function readPixels(src, size = 64) {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  } catch { return null; }
}
