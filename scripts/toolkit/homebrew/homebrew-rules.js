/**
 * Homebrew do mestre — regras (funções puras).
 *
 * O mestre cria cômodos, mobílias, construções de domínio, ativos de negócio e tesouros próprios. Eles entram nos
 * mesmos catálogos das ferramentas (Bases, Domínios, Negócios e Grupo) e seguem as regras de lá: pré-requisitos,
 * custo, teste, benefícios no efeito único "Estruturas" e lembretes.
 *
 * Os bônus que mexem na ficha são escolhidos numa lista fechada de chaves que o Toolkit já usa nas estruturas dos
 * livros (conferidas no sistema 1.5.015). O resto vira lembrete em texto.
 *
 * Guardado no setting de mundo `homebrew`: { comodos, mobilias, construcoes, ativos, tesouros }, cada um uma lista.
 */
import { fold } from '../core/t20.js';

export const KINDS = Object.freeze(['comodos', 'mobilias', 'construcoes', 'ativos', 'tesouros', 'melhorias', 'encantos']);
export const KIND_LABELS = Object.freeze({
  comodos: 'Cômodos', mobilias: 'Mobílias', construcoes: 'Construções', ativos: 'Ativos', tesouros: 'Tesouros',
  melhorias: 'Melhorias', encantos: 'Encantos'
});
/** Catálogos de itens (melhorias e encantos): entram nas listas da aba de melhorias do item e na Forja. */
export const ITEM_KINDS = Object.freeze(['melhorias', 'encantos']);
/** Tipos de item que cada um aceita (vazio = todos). */
export const ITEM_CATS = Object.freeze({
  melhorias: Object.freeze({ arma: 'Armas e munições', armadura: 'Armaduras', escudo: 'Escudos', esoterico: 'Esotéricos', ferramenta: 'Ferramentas e vestuário' }),
  encantos: Object.freeze({ arma: 'Armas e munições', armadura: 'Armaduras', escudo: 'Escudos' })
});
export const ID_PREFIX = 'hb-';

/** Bônus que viram mudança de efeito ativo (mesmas chaves das estruturas dos livros). */
export const BONUS_TARGETS = Object.freeze({
  pericia: { label: 'Perícia', key: skill => `system.pericias.${skill}.bonus` },
  pm: { label: 'PM', key: () => 'system.attributes.pm.bonus.total' },
  pv: { label: 'PV', key: () => 'system.attributes.pv.bonus.total' },
  defesa: { label: 'Defesa', key: () => 'system.attributes.defesa.bonus' },
  resistencia: { label: 'Testes de resistência', key: () => 'system.modificadores.pericias.resistencia' },
  ataque: { label: 'Testes de ataque', key: () => 'system.modificadores.ataque.geral' },
  carga: { label: 'Espaços de carga', key: () => 'system.attributes.carga.bonus' },
  vestido: { label: 'Itens vestidos', key: () => 'system.equipamentos.limiteVestido' },
  deslocamento: { label: 'Deslocamento (m)', key: () => 'system.attributes.movement.walk.bonus' }
});

/**
 * Bônus que só valem nas armas: mudanças "no uso" da arma, como as melhorias do sistema (Certeira: ataque; Cruel: dano;
 * Precisa: criticoM −1 = margem +1; Maciça: criticoX).
 */
export const WEAPON_TARGETS = Object.freeze({
  ataqueArma: { label: 'Ataque com a arma', key: () => 'ataque', weapon: true },
  danoArma: { label: 'Dano da arma', key: () => 'dano', weapon: true },
  margem: { label: 'Margem de ameaça', key: () => 'criticoM', weapon: true, sign: -1 },
  multiplicador: { label: 'Multiplicador de crítico', key: () => 'criticoX', weapon: true }
});
/** Bônus de melhorias e encantos: os da arma e os da ficha (estes valem para quem tem o item). */
export const ITEM_TARGETS = Object.freeze({ ...WEAPON_TARGETS, ...BONUS_TARGETS });

/** Perícias do sistema (chaves de `system.pericias`). */
export const SKILLS = Object.freeze({
  acro: 'Acrobacia', ades: 'Adestramento', atle: 'Atletismo', atua: 'Atuação', cava: 'Cavalgar', conh: 'Conhecimento',
  cura: 'Cura', dipl: 'Diplomacia', enga: 'Enganação', fort: 'Fortitude', furt: 'Furtividade', guer: 'Guerra',
  inic: 'Iniciativa', inti: 'Intimidação', intu: 'Intuição', inve: 'Investigação', joga: 'Jogatina', ladi: 'Ladinagem',
  luta: 'Luta', mist: 'Misticismo', nobr: 'Nobreza', perc: 'Percepção', pilo: 'Pilotagem',
  pont: 'Pontaria', refl: 'Reflexos', reli: 'Religião', sobr: 'Sobrevivência', vont: 'Vontade',
  alfa: 'Ofício (alfaiate)', alqu: 'Ofício (alquimista)', arme: 'Ofício (armeiro)', arte: 'Ofício (artesão)',
  cozi: 'Ofício (cozinheiro)', enge: 'Ofício (engenhoqueiro)'
});

/** Portes de base (ids de `system.porte`), para o pré-requisito dos cômodos. */
export const PORTE_IDS = Object.freeze(['min', 'mod', 'bas', 'for', 'gra', 'sup']);
/** Grupos de construção de domínio (perícia do teste). */
export const BUILD_SKILLS = Object.freeze(['nobr', 'guer', 'enga', 'reli', 'mist']);
export const ND_VALUES = Object.freeze(['1/4', '1/2', ...Array.from({ length: 20 }, (_, i) => String(i + 1))]);

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const int = (v, d = 0) => Math.floor(num(v, d));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const text = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const ids = v => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => String(x).trim()).filter(Boolean))];

/** Valor numérico do ND ('1/4' → 0,25). */
export function ndValue(nd) {
  const s = String(nd ?? '');
  if (s.includes('/')) { const [a, b] = s.split('/').map(Number); return b ? a / b : 0; }
  return num(s, 0);
}

/** Id estável a partir do nome: "hb-" + nome sem acento; repete com sufixo se já existir. */
export function makeId(name, taken = []) {
  const base = ID_PREFIX + (fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item');
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

export const isHomebrewId = id => String(id ?? '').startsWith(ID_PREFIX);

/** Bônus normalizados: [{ target, skill?, value }], só os de alvo conhecido e valor diferente de zero. */
export function normalizeBonuses(list, targets = BONUS_TARGETS) {
  return (Array.isArray(list) ? list : []).map(b => ({
    target: String(b?.target ?? ''), skill: b?.target === 'pericia' ? String(b?.skill ?? '') : undefined,
    value: Math.round(num(b?.value) * 10) / 10
  })).filter(b => targets[b.target] && b.value && (b.target !== 'pericia' || SKILLS[b.skill]))
    .map(b => (b.target === 'pericia' ? b : { target: b.target, value: b.value })).slice(0, 8);
}

/** Mudanças de efeito ativo dos bônus. */
export const bonusChanges = bonuses => normalizeBonuses(bonuses)
  .map(b => Object.freeze({ key: BONUS_TARGETS[b.target].key(b.skill), mode: 2, value: String(b.value) }));

/** Texto curto dos bônus ("+1 em Conhecimento, +2 PM"). */
export function bonusText(bonuses, targets = BONUS_TARGETS) {
  return normalizeBonuses(bonuses, targets).map(b => {
    const v = `${b.value > 0 ? '+' : ''}${String(b.value).replace('.', ',')}`;
    if (b.target === 'pericia') return `${v} em ${SKILLS[b.skill]}`;
    if (b.target === 'pm' || b.target === 'pv') return `${v} ${targets[b.target].label}`;
    return `${v} em ${targets[b.target].label.toLowerCase()}`;
  }).join(', ');
}

/* ---------- entradas ---------- */

/** Campos comuns: id, nome, resumo, bônus e lembrete. */
function common(raw, targets = BONUS_TARGETS) {
  const name = text(raw?.name, 80);
  const bonuses = normalizeBonuses(raw?.bonuses, targets);
  return { id: String(raw?.id ?? ''), name, bonuses, reminder: text(raw?.reminder, 600), short: text(raw?.short, 120) || bonusText(bonuses, targets) || 'Homebrew' };
}

/** Melhoria ou encanto: tipos de item aceitos (vazio = todos os do catálogo). */
const itemEntry = kind => raw => {
  const cats = ids(raw?.cats).filter(c => ITEM_CATS[kind][c]);
  return { ...common(raw, ITEM_TARGETS), cats: cats.length ? cats : Object.keys(ITEM_CATS[kind]) };
};

const NORMALIZERS = {
  /** Cômodo: custo (T$), porte mínimo, cômodos exigidos, segurança, mobílias que cabem, se repete. */
  comodos: raw => ({
    ...common(raw), cost: clamp(int(raw?.cost, 1000), 0, 1e7), porte: PORTE_IDS.includes(raw?.porte) ? raw.porte : '',
    rooms: ids(raw?.rooms), security: clamp(int(raw?.security), 0, 20), furniture: clamp(int(raw?.furniture, 1), 1, 5), repeat: !!raw?.repeat
  }),
  /** Mobília: preço (T$) e cômodos onde funciona (vazio = qualquer). */
  mobilias: raw => ({ ...common(raw), price: clamp(int(raw?.price, 1000), 0, 1e7), rooms: ids(raw?.rooms) }),
  /** Construção: grupo (perícia do teste), custo em LO, construções exigidas, rendimento por turno (fórmula em LO). */
  construcoes: raw => ({
    ...common(raw), skill: BUILD_SKILLS.includes(raw?.skill) ? raw.skill : 'nobr', cost: clamp(int(raw?.cost, 5), 0, 1000),
    needs: ids(raw?.needs), income: /^[\dd+\-*() ]{1,30}$/i.test(String(raw?.income ?? '').trim()) ? String(raw.income).trim() : ''
  }),
  /** Ativo: nível mínimo do negócio e ativos exigidos. */
  ativos: raw => ({ ...common(raw), level: clamp(int(raw?.level, 1), 1, 7), needs: ids(raw?.needs) }),
  /** Tesouro: item (uuid) ou valor em T$, faixa de ND e chance por criatura. */
  tesouros: raw => {
    const lo = ND_VALUES.includes(String(raw?.ndMin)) ? String(raw.ndMin) : '1';
    let hi = ND_VALUES.includes(String(raw?.ndMax)) ? String(raw.ndMax) : '20';
    if (ndValue(hi) < ndValue(lo)) hi = lo;
    return {
      id: String(raw?.id ?? ''), name: text(raw?.name, 80), uuid: text(raw?.uuid, 200) || '', value: clamp(int(raw?.value), 0, 1e7),
      ndMin: lo, ndMax: hi, chance: clamp(int(raw?.chance, 10), 1, 100), reminder: text(raw?.reminder, 600)
    };
  },
  /** Melhoria: conta como uma melhoria no preço e na CD (JdA p. 164); bônus na arma ou em quem tem o item. */
  melhorias: itemEntry('melhorias'),
  /** Encanto: conta como um encanto no preço, na CD e nos PM (JdA p. 334). */
  encantos: itemEntry('encantos')
};

/** Entrada normalizada de um catálogo (null se não tem nome ou o catálogo não existe). */
export function normalizeEntry(kind, raw) {
  const fn = NORMALIZERS[kind];
  if (!fn) return null;
  const e = fn(raw ?? {});
  return e.name ? e : null;
}

/** Setting inteiro normalizado: ids repetidos ou sem prefixo ganham id novo. */
export function normalizeHomebrew(raw = {}) {
  const out = {};
  for (const kind of KINDS) {
    const taken = [];
    out[kind] = (Array.isArray(raw?.[kind]) ? raw[kind] : []).map(r => normalizeEntry(kind, r)).filter(Boolean).map(e => {
      const id = isHomebrewId(e.id) && !taken.includes(e.id) ? e.id : makeId(e.name, taken);
      taken.push(id);
      return { ...e, id };
    });
  }
  return out;
}

/** Insere ou troca (pelo id) uma entrada. Devolve { data, entry }. */
export function upsertEntry(data, kind, raw) {
  const hb = normalizeHomebrew(data);
  const entry = normalizeEntry(kind, raw);
  if (!entry) throw new Error('Dê um nome à entrada.');
  const list = hb[kind];
  const i = list.findIndex(e => e.id === entry.id);
  if (i >= 0) list[i] = entry;
  else list.push({ ...entry, id: makeId(entry.name, list.map(e => e.id)) });
  return { data: hb, entry: i >= 0 ? entry : list.at(-1) };
}

export function removeEntry(data, kind, id) {
  const hb = normalizeHomebrew(data);
  if (hb[kind]) hb[kind] = hb[kind].filter(e => e.id !== id);
  return hb;
}

/** Junta um arquivo importado: entradas com o mesmo id são trocadas, as outras somadas. */
export function mergeHomebrew(current, incoming) {
  let hb = normalizeHomebrew(current);
  const add = normalizeHomebrew(incoming);
  for (const kind of KINDS) for (const e of add[kind]) {
    const i = hb[kind].findIndex(x => x.id === e.id);
    if (i >= 0) hb[kind][i] = e; else hb[kind].push(e);
  }
  hb = normalizeHomebrew(hb);
  return hb;
}

/** Arquivo de exportação. */
export const exportData = (data, version = '') => ({ format: 't20-toolkit-homebrew', version, ...normalizeHomebrew(data) });

/* ---------- formato dos catálogos das ferramentas ---------- */

const freeze = o => Object.freeze(o);

/** Cômodo no formato de COMODOS (bases-rules.js). */
export const toComodo = e => freeze({
  id: e.id, name: e.name, short: e.short, cost: e.cost, furniture: e.furniture, repeat: e.repeat, security: e.security,
  changes: bonusChanges(e.bonuses), ...(e.reminder ? { reminder: e.reminder } : {}),
  ...(e.porte || e.rooms.length ? { prereq: { ...(e.porte ? { porte: e.porte } : {}), ...(e.rooms.length ? { rooms: e.rooms } : {}) } } : {}),
  homebrew: true
});

/** Mobília no formato de MOBILIAS: o mesmo efeito em cada cômodo aceito ('*' = qualquer). */
export function toMobilia(e) {
  const effect = freeze({ changes: bonusChanges(e.bonuses), ...(e.reminder ? { note: e.reminder } : {}) });
  const where = Object.fromEntries((e.rooms.length ? e.rooms : ['*']).map(r => [r, effect]));
  return freeze({ id: e.id, name: e.name, short: e.short, price: e.price, where, homebrew: true });
}

/** Construção no formato de CONSTRUCOES (dominios-rules.js). `incomeFormula`: LO por turno. */
export const toConstrucao = e => freeze({
  id: e.id, name: e.name, short: e.short, skill: e.skill, cost: e.cost, needs: e.needs, terrain: null,
  changes: bonusChanges(e.bonuses), ...(e.reminder ? { reminder: e.reminder } : {}), ...(e.income ? { incomeFormula: e.income } : {}),
  homebrew: true
});

/** Ativo no formato de ATIVOS (negocios-rules.js). */
export const toAtivo = e => freeze({
  id: e.id, name: e.name, short: e.short, level: e.level, needs: e.needs, changes: bonusChanges(e.bonuses),
  ...(e.reminder ? { reminder: e.reminder } : {}), homebrew: true
});

/* ---------- tesouros ---------- */

/** Tesouros próprios que podem sair no ND. */
export const treasuresFor = (list, nd) => (Array.isArray(list) ? list : [])
  .filter(t => ndValue(nd) >= ndValue(t.ndMin) && ndValue(nd) <= ndValue(t.ndMax));
