/**
 * Ficha modular (Figma, página "Ficha"): regras puras, sem Foundry.
 * Layout = ordem dos blocos, cada um como aba própria ou seção dentro de outra aba; agrupamento dos poderes;
 * densidade. O Resumo é sempre a primeira aba e recebe as seções sem aba válida.
 */

import { castCost } from '../magias/magias-rules.js';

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

/** Aba Perícias: lista única ou agrupadas pelo atributo (Figma "Duas opções do painel Personalizar"). */
export const SKILL_VIEWS = Object.freeze([{ id: 'lista', label: 'Lista' }, { id: 'atributo', label: 'Por atributo' }]);

/** Layout de início: Atributos, Favoritos (o que se usa no turno) e Perícias no Resumo; Proficiências no Inventário; o resto em abas. */
export const DEFAULT_LAYOUT = Object.freeze({
  blocks: Object.freeze([
    { id: 'atributos', mode: 'secao', host: 'resumo' },
    { id: 'favoritos', mode: 'secao', host: 'resumo' },
    { id: 'pericias', mode: 'secao', host: 'resumo' },
    { id: 'poderes', mode: 'aba', host: 'resumo' },
    { id: 'magias', mode: 'aba', host: 'resumo' },
    { id: 'inventario', mode: 'aba', host: 'resumo' },
    { id: 'proficiencias', mode: 'secao', host: 'inventario' },
    { id: 'diario', mode: 'aba', host: 'resumo' },
    { id: 'efeitos', mode: 'aba', host: 'resumo' }
  ].map(Object.freeze)),
  grouping: 'acao',
  density: 'confortavel',
  skills: 'lista',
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
    skills: SKILL_VIEWS.some(v => v.id === raw.skills) ? raw.skills : base.skills,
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
      // Sem ação própria mas com custo (Ataque Especial, Durão…): separados dos passivos, para o jogador lembrar deles.
      if (a === 'passive' && powerCost(p)) add('custo', 'Gasta PM junto de outra ação', p, ACTION_GROUPS.length - 1.5);
      else add(a, ACTION_GROUPS.find(g => g.id === a).label, p, ACTION_GROUPS.findIndex(g => g.id === a));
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

/** Tom da barra de PV: normal acima da metade, aviso até a metade, erro até um quarto (e caído em 0). */
export function hpTone(value, max) {
  const m = Number(max) || 0;
  if (m <= 0) return 'ok';
  const p = (Number(value) || 0) / m;
  return p <= 0 ? 'down' : p <= 0.25 ? 'error' : p <= 0.5 ? 'warning' : 'ok';
}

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
  const only = ids.length === resumo.length;
  // Perícias por atributo ocupam a aba; o painel guarda a lista curta das treinadas.
  if (layout?.skills === 'atributo' && !ids.includes('pericias')) ids.push('pericias');
  return { ids, only };
}

const SKILL_ATTR = Object.freeze({ acro: 'des', ades: 'car', atle: 'for', atua: 'car', cava: 'des', conh: 'int', cura: 'sab', dipl: 'car', enga: 'car', fort: 'con', furt: 'des', guer: 'int', inic: 'des', inti: 'car', intu: 'sab', inve: 'int', joga: 'car', ladi: 'des', luta: 'for', mist: 'int', nobr: 'int', ofic: 'int', perc: 'sab', pilo: 'des', pont: 'des', refl: 'des', reli: 'sab', sobr: 'sab', vont: 'sab' });
/** Perícias que só funcionam com treino (JdA, cap. 2). */
const TRAINED_ONLY = new Set(['ades', 'conh', 'guer', 'joga', 'ladi', 'mist', 'nobr', 'ofic', 'pilo', 'reli']);

/** Perícias agrupadas pelo atributo em uso: [{ id, skills: [{ ...s, locked }] }]. Sem atributo conhecido, entram em Inteligência (Ofícios). */
export function skillsByAttr(skills = []) {
  const ids = ['for', 'des', 'con', 'int', 'sab', 'car'], out = new Map(ids.map(id => [id, []]));
  for (const s of skills) {
    const key = String(s.key ?? ''), attr = ids.includes(s.atributo) ? s.atributo : SKILL_ATTR[key.slice(0, 4)] ?? 'int';
    out.get(attr).push({ ...s, locked: !s.treinado && (TRAINED_ONLY.has(key.slice(0, 4)) || SKILL_ATTR[key.slice(0, 4)] === undefined) });
  }
  return [...out].map(([id, list]) => ({ id, skills: list })).filter(g => g.skills.length);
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

/* ---------------------------------------------------------------------- */
/*  Melhorias de 11/12 (Figma "Proposta · Ficha (11/12)" 351:4082)        */
/* ---------------------------------------------------------------------- */

/** Campo rápido de PV/PM: "−7", "-7", "+5" ou "5" → número (sem sinal = positivo); vazio ou texto → null. */
export function parseQuick(text) {
  const s = String(text ?? '').replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!/^[+-]?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/**
 * Aplica uma mudança rápida em PV ou PM. `delta` < 0 = dano/gasto (os temporários saem primeiro, como no sistema);
 * > 0 = cura/recuperação (até o máximo; quem já está acima do máximo não perde). Devolve { value, temp }.
 */
export function applyQuick({ value = 0, max = 0, temp = 0 } = {}, delta = 0) {
  let v = Number(value) || 0, t = Math.max(0, Number(temp) || 0);
  const d = Math.trunc(Number(delta) || 0);
  if (d < 0) {
    const fromTemp = Math.min(t, -d);
    t -= fromTemp;
    v -= (-d - fromTemp);
  } else if (d > 0) {
    const m = Number(max) || 0;
    v = v >= m ? v : Math.min(m, v + d);
  }
  return { value: v, temp: t };
}

/** "−7 PV (45 → 38)": linha da última mudança (o sinal é o da mudança pedida). */
export const quickText = ({ label = 'PV', delta = 0, from = 0, to = 0 } = {}) =>
  `${delta < 0 ? '−' : '+'}${Math.abs(delta)} ${label} (${from} → ${to})`;

const PER_LABEL = { rodada: 'rodada', cena: 'cena', dia: 'dia' };
/** Selo de usos: "1/1 por cena" (restam/máximo). */
export const usesBadge = s => s ? `${Math.max(0, s.left)}/${s.max} por ${PER_LABEL[s.per] ?? s.per}` : '';
/** Aviso de usos esgotados na linha do poder. */
export function usesNote(s) {
  if (!s || s.left > 0) return '';
  return { rodada: 'Já usado nesta rodada. Volta na próxima rodada.', cena: 'Já usado nesta cena. Volta na próxima cena.', dia: 'Já usado hoje. Volta amanhã.' }[s.per] ?? 'Sem usos agora.';
}

/**
 * Aviso do limite de PM por magia (Figma Aba=Magias, "Total 5 PM de 5 PM: no limite por magia").
 * Vazio abaixo do limite ou sem limite.
 */
export function spellLimitNote(total, limit) {
  const t = Number(total) || 0, l = Number(limit);
  if (!Number.isFinite(l) || l <= 0 || t < l) return '';
  if (t === l) return `Total ${t} PM de ${l} PM: no limite por magia. Mais um aprimoramento passaria do limite.`;
  return `Total ${t} PM passa do limite de ${l} PM por magia.`;
}

/**
 * Duração de um efeito em texto curto para o selo de condição ("2 rodadas", "cena", "fim do turno").
 * `rounds`/`turns`/`seconds` vêm de effect.duration; `scene` = flags.tormenta20.durationScene; `untilTurn` = o
 * Toolkit marcou "até o fim do turno"; `dia` = acaba no dia n.
 */
export function effectDuration({ rounds = 0, turns = 0, seconds = 0, scene = false, untilTurn = false, dia = null } = {}) {
  const n = v => Math.max(0, Math.floor(Number(v) || 0));
  if (untilTurn) return 'fim do turno';
  if (n(rounds) && n(rounds) < 999) return `${n(rounds)} ${n(rounds) === 1 ? 'rodada' : 'rodadas'}`;
  if (n(turns)) return `${n(turns)} ${n(turns) === 1 ? 'turno' : 'turnos'}`;
  if (scene) return 'cena';
  if (dia !== null && dia !== undefined && dia !== '') return 'até amanhã';
  const s = n(seconds);
  if (s >= 86400) return `${Math.floor(s / 86400)} ${s >= 172800 ? 'dias' : 'dia'}`;
  if (s >= 3600) return `${Math.floor(s / 3600)} h`;
  if (s >= 60) return `${Math.floor(s / 60)} min`;
  if (s) return `${Math.max(1, Math.round(s / 6))} ${s > 6 ? 'rodadas' : 'rodada'}`;
  return '';
}

/** Relógio de um efeito medido em rodadas: { left, total }, ou null. `duration` como está gravada; `now.round` da luta. */
export function effectClock(duration = {}, now = {}) {
  const total = Math.floor(Number(duration.rounds) || 0);
  if (total < 1 || total >= 999) return null;
  const start = Number(duration.startRound) || 0, round = Number(now.round) || 0;
  const gone = start && round ? Math.max(0, round - start) : 0;
  return { left: Math.max(0, total - gone), total };
}

/**
 * Custo real ao lançar (Figma Aba=Magias, melhoria 3). `upgrades`: [{ id, name, cost, repeat }] (cost = o texto do
 * sistema em flags.tormenta20.custo; repeat = flags.tormenta20.aumenta); `picks`: { [id]: qty }.
 * Devolve { upgrades: [{ ...u, qty, add, max }], total, truque, picked, note } — `add` = dá para somar mais um sem
 * passar do limite; `max` = o aprimoramento não se repete e já está marcado.
 */
export function spellPlan({ base = 0, custoPM = 0, upgrades = [], picks = {}, limit = null } = {}) {
  const rows = upgrades.map(u => {
    const qty = Math.max(0, Math.floor(Number(picks?.[u.id]) || 0));
    return { ...u, qty: u.repeat ? qty : Math.min(1, qty) };
  });
  const cost = list => castCost({ base, custoPM, rows: list.filter(r => r.qty).map(r => ({ cost: r.cost, qty: r.qty })) });
  const now = cost(rows);
  const lim = Number(limit);
  const capped = Number.isFinite(lim) && lim > 0;
  const out = rows.map(r => {
    const max = !r.repeat && r.qty >= 1;
    const next = cost(rows.map(x => (x.id === r.id ? { ...x, qty: x.qty + 1 } : x)));
    return { ...r, max, add: !max && !(capped && !next.truque && next.total > lim) };
  });
  const picked = rows.some(r => r.qty);
  return { upgrades: out, total: now.total, truque: now.truque, picked, note: picked && !now.truque && capped ? spellLimitNote(now.total, lim) : '' };
}
