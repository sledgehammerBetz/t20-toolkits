/**
 * Ficha modular (Figma, página "Ficha"): regras puras, sem Foundry.
 * Layout = ordem dos blocos, cada um como aba própria ou seção dentro de outra aba; agrupamento dos poderes;
 * densidade. O Resumo é sempre a primeira aba e recebe as seções sem aba válida.
 */

export const FICHA_BLOCKS = Object.freeze([
  { id: 'atributos', label: 'Atributos', icon: 'str' },
  { id: 'pericias', label: 'Perícias', icon: 'target' },
  { id: 'favoritos', label: 'Favoritos', icon: 'star' },
  { id: 'poderes', label: 'Poderes', icon: 'zap' },
  { id: 'magias', label: 'Magias', icon: 'wand' },
  { id: 'inventario', label: 'Inventário', icon: 'backpack' },
  { id: 'proficiencias', label: 'Proficiências', icon: 'shield' },
  { id: 'diario', label: 'Diário', icon: 'book2' },
  { id: 'efeitos', label: 'Efeitos', icon: 'flame' }
]);
const BLOCK_IDS = FICHA_BLOCKS.map(b => b.id);
export const blockLabel = id => id === 'resumo' ? 'Resumo' : (FICHA_BLOCKS.find(b => b.id === id)?.label ?? id);

export const GROUPINGS = Object.freeze([
  { id: 'nivel', label: 'Nível' },
  { id: 'tipo', label: 'Tipo' },
  { id: 'acao', label: 'Ação' },
  { id: 'pastas', label: 'Pastas' }
]);
export const DENSITIES = Object.freeze([{ id: 'confortavel', label: 'Confortável' }, { id: 'compacta', label: 'Compacta' }]);

/** Layout do Figma: Atributos, Perícias e Favoritos no Resumo; Proficiências no Inventário; o resto em abas. */
export const DEFAULT_LAYOUT = Object.freeze({
  blocks: Object.freeze([
    { id: 'atributos', mode: 'secao', host: 'resumo' },
    { id: 'pericias', mode: 'secao', host: 'resumo' },
    { id: 'favoritos', mode: 'secao', host: 'resumo' },
    { id: 'poderes', mode: 'aba', host: 'resumo' },
    { id: 'magias', mode: 'aba', host: 'resumo' },
    { id: 'inventario', mode: 'aba', host: 'resumo' },
    { id: 'proficiencias', mode: 'secao', host: 'inventario' },
    { id: 'diario', mode: 'aba', host: 'resumo' },
    { id: 'efeitos', mode: 'aba', host: 'resumo' }
  ].map(Object.freeze)),
  grouping: 'acao',
  density: 'confortavel',
  folders: Object.freeze([])
});

const clone = v => JSON.parse(JSON.stringify(v));

/** Completa e corrige um layout salvo: blocos que faltam entram no fim, desconhecidos e repetidos saem. */
export function normalizeLayout(raw) {
  const base = clone(DEFAULT_LAYOUT);
  if (!raw || typeof raw !== 'object') return base;
  const seen = new Set();
  const blocks = [];
  for (const b of Array.isArray(raw.blocks) ? raw.blocks : []) {
    if (!b || !BLOCK_IDS.includes(b.id) || seen.has(b.id)) continue;
    seen.add(b.id);
    const def = base.blocks.find(d => d.id === b.id);
    blocks.push({ id: b.id, mode: b.mode === 'aba' || b.mode === 'secao' ? b.mode : def.mode, host: typeof b.host === 'string' ? b.host : def.host });
  }
  for (const def of base.blocks) if (!seen.has(def.id)) blocks.push(def);
  const tabs = new Set(['resumo', ...blocks.filter(b => b.mode === 'aba').map(b => b.id)]);
  for (const b of blocks) if (b.mode === 'secao' && !tabs.has(b.host)) b.host = 'resumo';
  return {
    blocks,
    grouping: GROUPINGS.some(g => g.id === raw.grouping) ? raw.grouping : base.grouping,
    density: DENSITIES.some(d => d.id === raw.density) ? raw.density : base.density,
    folders: [...new Set((Array.isArray(raw.folders) ? raw.folders : []).map(f => String(f ?? '').trim()).filter(Boolean))]
  };
}

/** Abas na ordem do layout, cada uma com as seções que recebe (a própria vem primeiro). */
export function layoutTabs(layout) {
  const l = normalizeLayout(layout);
  const tabs = [{ id: 'resumo', label: 'Resumo', sections: [] }];
  for (const b of l.blocks) if (b.mode === 'aba') tabs.push({ id: b.id, label: blockLabel(b.id), sections: [b.id] });
  for (const b of l.blocks) if (b.mode === 'secao') tabs.find(t => t.id === b.host).sections.push(b.id);
  return tabs;
}

/** Abas que podem receber uma seção (para o seletor "em …"), sem o próprio bloco. */
export const hostChoices = (layout, id) => layoutTabs(layout).filter(t => t.id !== id).map(t => ({ id: t.id, label: t.label }));

/** Troca o modo de um bloco; seções que estavam dentro dele voltam para o Resumo. */
export function setBlockMode(layout, id, mode) {
  const l = normalizeLayout(layout);
  const b = l.blocks.find(x => x.id === id);
  if (!b || (mode !== 'aba' && mode !== 'secao')) return l;
  b.mode = mode;
  if (mode === 'secao') {
    for (const o of l.blocks) if (o.host === id) o.host = 'resumo';
    if (b.host === id) b.host = 'resumo';
  }
  return normalizeLayout(l);
}

export function setBlockHost(layout, id, host) {
  const l = normalizeLayout(layout);
  const b = l.blocks.find(x => x.id === id);
  if (b && host !== id) b.host = host;
  return normalizeLayout(l);
}

/** Move o bloco `id` para a posição de `beforeId` (ou para o fim). */
export function moveBlock(layout, id, beforeId = null) {
  const l = normalizeLayout(layout);
  const from = l.blocks.findIndex(b => b.id === id);
  if (from < 0 || id === beforeId) return l;
  const [b] = l.blocks.splice(from, 1);
  const to = beforeId ? l.blocks.findIndex(x => x.id === beforeId) : -1;
  l.blocks.splice(to < 0 ? l.blocks.length : to, 0, b);
  return l;
}

/* ---------------------------------------------------------------------- */
/*  Poderes                                                               */
/* ---------------------------------------------------------------------- */

/** Ações do sistema (CONFIG.T20.abilityActivationTypes) na ordem e com os nomes do Figma. */
export const ACTION_GROUPS = Object.freeze([
  { id: 'action', label: 'Ação padrão' },
  { id: 'move', label: 'Ação de movimento' },
  { id: 'full', label: 'Ação completa' },
  { id: 'free', label: 'Livre' },
  { id: 'reaction', label: 'Reação' },
  { id: 'minute', label: 'Minutos' },
  { id: 'hour', label: 'Horas' },
  { id: 'day', label: 'Dias' },
  { id: 'special', label: 'Especial' },
  { id: 'passive', label: 'Passivo' }
]);
export const POWER_TYPES = Object.freeze({
  ability: 'Habilidade de classe', classe: 'Classe', concedido: 'Concedido', geral: 'Geral', origem: 'Origem',
  racial: 'Raça', distincao: 'Distinção', complicacao: 'Complicação'
});
export const NO_FOLDER = 'Sem pasta';

export const powerAction = p => {
  const e = p?.system?.ativacao?.execucao;
  return ACTION_GROUPS.some(a => a.id === e) ? e : 'passive';
};
export const isActive = p => powerAction(p) !== 'passive';
export const powerCost = p => {
  const c = Number(p?.system?.ativacao?.custo);
  return Number.isFinite(c) && c > 0 ? c : 0;
};
export const powerFolder = (p, moduleId) => String(p?.flags?.[moduleId]?.pasta ?? '').trim() || NO_FOLDER;

/**
 * Nome novo de pasta: aparado; null se vazio, igual a "Sem pasta" ou já usado por outra pasta (`taken`, exceto `current`).
 */
export function folderName(name, taken = [], current = null) {
  const n = String(name ?? '').trim();
  if (!n || n === NO_FOLDER) return null;
  return [...taken].some(f => f === n && f !== current) ? null : n;
}

/** Troca o nome da pasta na lista do layout, no mesmo lugar (ou acrescenta, se ela só existia pelos poderes). */
export function renameFolder(layout, from, to) {
  const folders = Array.isArray(layout?.folders) ? layout.folders : [];
  const next = folders.includes(from) ? folders.map(f => f === from ? to : f) : [...folders, to];
  return normalizeLayout({ ...layout, folders: next });
}

/** Tira a pasta da lista do layout (os poderes dela voltam para "Sem pasta" pela ficha). */
export const removeFolder = (layout, name) =>
  normalizeLayout({ ...layout, folders: (Array.isArray(layout?.folders) ? layout.folders : []).filter(f => f !== name) });

/** Primeira frase do texto do poder, sem HTML, para a linha da lista. */
export function shortDescription(html, max = 140) {
  const text = String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const first = text.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() ?? text;
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

/**
 * Agrupa poderes. `level(p)` devolve o nível em que o poder entrou (ou 0). Grupos vazios saem, menos pastas
 * criadas à mão (`folders`). Devolve [{ id, label, items }].
 */
export function groupPowers(powers, grouping, { level = () => 0, typeLabel = t => POWER_TYPES[t] ?? t, folder = () => NO_FOLDER, folders = [] } = {}) {
  const map = new Map();
  const add = (id, label, p, order) => {
    if (!map.has(id)) map.set(id, { id, label, items: [], order });
    if (p) map.get(id).items.push(p);
  };
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR');
  if (grouping === 'pastas') for (const f of folders) add(f, f, null, 0);
  for (const p of powers) {
    if (grouping === 'nivel') {
      const n = Number(level(p)) || 0;
      add(n ? `n${n}` : 'n0', n ? `${n}º nível` : 'Sem nível registrado', p, n || 99);
    } else if (grouping === 'tipo') {
      const t = p?.system?.tipo || 'geral';
      const keys = Object.keys(POWER_TYPES);
      add(t, typeLabel(t), p, keys.includes(t) ? keys.indexOf(t) : 50);
    } else if (grouping === 'pastas') {
      const f = folder(p);
      add(f, f, p, f === NO_FOLDER ? 999 : 0);
    } else {
      const a = powerAction(p);
      add(a, ACTION_GROUPS.find(g => g.id === a).label, p, ACTION_GROUPS.findIndex(g => g.id === a));
    }
  }
  return [...map.values()]
    .filter(g => g.items.length || (grouping === 'pastas' && g.id !== NO_FOLDER))
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'pt-BR'))
    .map(g => ({ id: g.id, label: g.label, items: g.items.sort(byName) }));
}

/** Barra de PV/PM: porcentagem limitada a 0–100. */
export const barPct = (value, max) => {
  const v = Number(value) || 0, m = Number(max) || 0;
  return m > 0 ? Math.max(0, Math.min(100, Math.round(v / m * 100))) : 0;
};

/** Cor própria: só #rrggbb. */
export const validAccent = c => /^#[0-9a-f]{6}$/i.test(String(c ?? '').trim()) ? String(c).trim().toLowerCase() : null;

/* ---------------------------------------------------------------------- */
/*  Painel lateral (Figma "Painel lateral da ficha" 306:1970, Direção B)  */
/* ---------------------------------------------------------------------- */

/** Blocos que sobem para o painel lateral quando são seção do Resumo (acima de 1080px). */
export const SIDE_BLOCKS = Object.freeze(['atributos', 'pericias', 'favoritos']);

/**
 * Blocos do painel lateral, na ordem do layout: os de SIDE_BLOCKS que são seção do Resumo. `only` diz se o Resumo
 * não tem mais nada (aí a aba Resumo some acima de 1080px, porque tudo dela já está no painel).
 */
export function sideBlocks(layout) {
  const resumo = layoutTabs(layout)[0].sections;
  const ids = resumo.filter(id => SIDE_BLOCKS.includes(id));
  return { ids, only: ids.length === resumo.length };
}

/**
 * Números do topo da aba Magias (Figma Aba=Magias 17:1340): CD de magia = 10 + metade do nível + atributo-chave;
 * limite por magia = nível do personagem (JdA, Magias). Sem atributo-chave (system.attributes.conjuracao), null.
 */
export function spellCasting({ nivel = 0, key = '', atributos = {} } = {}) {
  const k = String(key ?? '').trim();
  const mod = Number(atributos?.[k]?.value);
  if (!k || !Number.isFinite(mod)) return null;
  const n = Number(nivel) || 0;
  return { key: k, cd: 10 + Math.floor(n / 2) + mod, limit: n };
}
