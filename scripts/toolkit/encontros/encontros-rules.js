/**
 * Encontros — regras puras.
 *
 * - ND do encontro: Ameaças de Arton p. 9 (amplia Tormenta20 JdA p. 283, "Vários Inimigos").
 * - XP: JdA p. 326 (ND × 1.000 ÷ personagens; desafio 5+ abaixo do nível não rende XP; empate ½, derrota ¼).
 * - Tesouro: JdA p. 327 (uma rolagem por criatura, categoria Nenhum/Metade/Padrão/Dobro da ficha).
 * - Chefe Final e Rei da Arena: AdA p. 368–370 (Mestre da Fonte e Vilão Modular em arquetipos-rules.js).
 * - Bando: AdA p. 17 (habilidade) e p. 388–389 (como criar), com a Tabela 2-3 (p. 382–384).
 *
 * Nada aqui toca no Foundry: o sorteio chega por `rng` (0 ≤ x < 1) para os testes.
 */

/* ---------- ND ---------- */

/** Valor numérico do ND: "1/4" → 0.25, "S"/"S+" → 20 (contam como ND 20, AdA p. 12). null se não der para ler. */
export function ndValue(nd) {
  if (nd === null || nd === undefined || nd === '') return null;
  if (typeof nd === 'number') return Number.isFinite(nd) && nd > 0 ? nd : null;
  const s = String(nd).trim().toUpperCase().replace(',', '.');
  if (s === 'S' || s === 'S+') return 20;
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** ND para mostrar: 0.25 → "1/4", 0.5 → "1/2", 0.75 → "3/4", resto inteiro para baixo. */
export function ndLabel(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v < 1) {
    const q = Math.round(v * 4) / 4;
    return q <= 0 ? '0' : q === 0.25 ? '1/4' : q === 0.5 ? '1/2' : q === 0.75 ? '3/4' : String(q);
  }
  return String(Math.floor(v));
}

/** Linhas da Tabela 2-3 por ND (1/4, 1/2, 1…20, S, S+). */
export const ND_ROWS = Object.freeze(['1/4', '1/2', ...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'S', 'S+']);

/** Patamar (Tabela 2-3): 0 iniciante (até 4), 1 veterano (5–10), 2 campeão (11–16), 3 lenda (17–20), 4 L+ (S e S+). */
export function tier(nd) {
  const s = String(nd ?? '').trim().toUpperCase();
  if (s === 'S' || s === 'S+') return 4;
  const v = ndValue(nd) ?? 0;
  return v <= 4 ? 0 : v <= 10 ? 1 : v <= 16 ? 2 : 3;
}
export const TIER_LABELS = Object.freeze(['iniciante', 'veterano', 'campeão', 'lenda', 'L+']);

/** ND de várias criaturas de mesmo ND (AdA p. 9): abaixo de 1 multiplica; de 1 para cima, +2 a cada vez que dobra. */
export function sameNd(nd, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n || !(nd > 0)) return 0;
  if (nd < 1) return nd * n;
  return nd + 2 * Math.floor(Math.log2(n));
}

/** Quanto uma ameaça soma ao ND base (AdA p. 9): até 1 abaixo +1, 2 abaixo +½, 3 abaixo +¼, 4 ou mais nada. */
export function bonusFor(base, nd) {
  const diff = base - nd;
  if (diff <= 1) return 1;
  if (diff <= 2) return 0.5;
  if (diff <= 3) return 0.25;
  return 0;
}

/**
 * ND do encontro. `threats` = [{ nd: número, qty }]. Agrupa as de mesmo ND, junta de novo os grupos que ficarem
 * com o mesmo ND e depois soma as diferentes ao maior. Abaixo de 1 o valor fica fracionado; de 1 para cima,
 * arredonda para baixo (exemplo do livro: 7 + 1 + ½ = 8).
 * Devolve { nd, base, groups: [{ nd, from }] } (from: de onde veio cada grupo, para a janela explicar a conta).
 */
export function encounterNd(threats) {
  let groups = [];
  for (const t of threats ?? []) {
    const nd = Number(t?.nd);
    const qty = Math.max(0, Math.floor(Number(t?.qty ?? 1) || 0));
    if (!(nd > 0) || !qty) continue;
    for (let i = 0; i < qty; i++) groups.push({ nd, from: [nd] });
  }
  if (!groups.length) return { nd: 0, base: 0, groups: [] };
  // Junta os iguais até não sobrar dois grupos com o mesmo ND.
  for (;;) {
    const byNd = new Map();
    for (const g of groups) byNd.set(g.nd, [...(byNd.get(g.nd) ?? []), g]);
    if ([...byNd.values()].every(list => list.length === 1)) break;
    groups = [...byNd.entries()].map(([nd, list]) => (list.length === 1 ? list[0] : { nd: sameNd(nd, list.length), from: list.flatMap(g => g.from) }));
  }
  groups.sort((a, b) => b.nd - a.nd);
  const base = groups[0].nd;
  const total = groups.slice(1).reduce((s, g) => s + bonusFor(base, g.nd), base);
  return { nd: total >= 1 ? Math.floor(total) : total, base, groups };
}

/**
 * Dificuldade em relação ao nível do grupo (JdA p. 282–283): ND igual ao nível é o combate equilibrado;
 * aventura com muitas batalhas usa ND 1 ou 2 abaixo; um combate só, 1 ou 2 acima.
 */
export function difficulty(nd, level) {
  const lvl = Math.max(1, Number(level) || 1);
  const d = (Number(nd) || 0) - lvl;
  if (nd <= 0) return { id: 'vazio', label: 'sem ameaças', tone: 'none' };
  if (d <= -5) return { id: 'irrelevante', label: 'irrelevante (não rende XP)', tone: 'none' };
  if (d <= -3) return { id: 'facil', label: 'fácil', tone: 'pos' };
  if (d <= -1) return { id: 'moderado', label: 'moderado (para aventuras com vários combates)', tone: 'pos' };
  if (d === 0) return { id: 'equilibrado', label: 'equilibrado', tone: 'mix' };
  if (d <= 2) return { id: 'dificil', label: 'difícil (combate único ou final)', tone: 'warn' };
  return { id: 'mortal', label: 'muito perigoso', tone: 'neg' };
}

/* ---------- entradas do encontro ---------- */

/**
 * Uma entrada do encontro: { uuid, name, img, nd (texto da ficha), role, tipo, size, tesouro (texto), kind, qty,
 * chefe: { arena, recursos: [] } ou { arquetipo: 'fonte'|'modular', fonte, emanacao, partes: [] } | null, bando: { nd, comp } | null }.
 * ND efetivo para o cálculo do encontro: o do bando quando for bando; o chefe final mantém o ND (o +2 é só XP e tesouro).
 */
export const encounterNdOf = e => (e?.bando ? ndValue(e.bando.nd) : ndValue(e?.nd)) ?? 0;

/** Partes de Vilão Modular além da terceira (Bestiário p. 179). */
const extraParts = chefe => (chefe?.arquetipo === 'modular' ? Math.min(2, Math.max(0, (chefe.partes?.length ?? 0) - 3)) : 0);

/** ND para XP e tesouro: chefe final +2 (abaixo de 1 vira 2, AdA p. 368), e +1 por parte de Vilão Modular além da terceira; bando usa o ND novo. */
export function rewardNdOf(e) {
  const nd = encounterNdOf(e);
  if (!nd) return 0;
  if (e?.chefe) return Math.min(20, (nd < 1 ? 2 : nd + 2) + extraParts(e.chefe));
  return nd;
}

/** Linha da Tabela 8-1 para um ND numérico (as linhas vão de 1/4 a 20). */
export const treasureRow = v => (v <= 0.25 ? '1/4' : v < 1 ? '1/2' : String(Math.min(20, Math.floor(v))));

export const OUTCOMES = Object.freeze([
  Object.freeze({ id: 'vitoria', label: 'Vitória', factor: 1 }),
  Object.freeze({ id: 'empate', label: 'Empate (nem venceu, nem foi derrotado)', factor: 0.5 }),
  Object.freeze({ id: 'derrota', label: 'Derrota', factor: 0.25 })
]);

/**
 * XP do encontro (JdA p. 326): cada criatura pelo seu ND × 1.000; ND 5 ou mais abaixo do nível do grupo não rende.
 * `mode: 'encontro'` com `encounter`: uma conta só, pelo ND do encontro (Recompensas por Vários Inimigos, AdA p. 376).
 * Devolve { total, each, rows: [{ name, qty, nd, xp, irrelevant }] }.
 */
export function encounterXp(entries, { level = 1, characters = 4, outcome = 'vitoria', mode = 'criatura', encounter = 0 } = {}) {
  const factor = OUTCOMES.find(o => o.id === outcome)?.factor ?? 1;
  const lvl = Math.max(1, Number(level) || 1);
  const whole = Math.max(encounter, ...(entries ?? []).map(rewardNdOf), 0);
  const rows = mode === 'encontro' ? (whole ? [{ name: 'Encontro', qty: 1, nd: whole, irrelevant: false, xp: Math.floor(whole * 1000) }] : []) : (entries ?? []).map(e => {
    const nd = rewardNdOf(e);
    const qty = Math.max(1, Math.floor(Number(e.qty) || 1));
    const irrelevant = nd <= lvl - 5;
    return { name: e.name, qty, nd, irrelevant, xp: irrelevant ? 0 : Math.floor(nd * 1000) * qty };
  });
  const total = Math.floor(rows.reduce((s, r) => s + r.xp, 0) * factor);
  const n = Math.max(1, Math.floor(Number(characters) || 1));
  return { total, each: Math.floor(total / n), rows, factor };
}

/* ---------- tesouro ---------- */

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Categoria do tesouro a partir do texto livre da ficha: { kind: padrao|metade|dobro|nenhum, extra }.
 * "Dobro e 4 peças de couro de dragão" → dobro + extra; "1d4 doses de veneno" (sem categoria) → nenhum + extra.
 * Campo vazio vira Padrão (a ficha não diz; o mestre muda na janela).
 */
export function treasureKind(text) {
  const raw = String(text ?? '').trim().replace(/\.$/, '').trim();
  if (!raw) return { kind: 'padrao', extra: '', unknown: true };
  const m = raw.match(/^(nenhum|padr[aã]o|metade|dobro|triplo)(?![\wÀ-ÿ])[\s.,;:]*(?:(?:mais|e)\s+)?(.*)$/i);
  if (!m) return { kind: 'nenhum', extra: raw };
  return { kind: fold(m[1]), extra: m[2].trim() };
}

/** Pedidos de rolagem do tesouro: por criatura (padrão) ou uma vez pelo ND do encontro, na categoria da criatura de maior ND (AdA p. 376). */
export function treasureRequests(entries, { mode = 'criatura', encounter = 0 } = {}) {
  if (mode === 'encontro') {
    const list = entries ?? [], top = [...list].sort((a, b) => rewardNdOf(b) - rewardNdOf(a))[0], kind = top?.kind ?? 'padrao', whole = Math.max(encounter, rewardNdOf(top));
    const extra = list.map(e => treasureKind(e.tesouro).extra).filter(Boolean).join('; ');
    return whole > 0 ? [{ nd: treasureRow(whole), kind, count: kind === 'nenhum' ? 0 : 1, label: `Encontro (ND ${ndLabel(whole)})`, ...(extra ? { extra } : {}) }] : [];
  }
  return (entries ?? []).filter(e => (e.kind ?? 'padrao') !== 'nenhum').map(e => ({
    nd: treasureRow(rewardNdOf(e)), kind: e.kind ?? 'padrao', count: Math.max(1, Math.floor(Number(e.qty) || 1)),
    label: `${e.name}${e.qty > 1 ? ` ×${e.qty}` : ''} (ND ${treasureRow(rewardNdOf(e))})`, extra: treasureKind(e.tesouro).extra
  }));
}

/* ---------- recursos naturais (AdA p. 401–402, opcional) ---------- */

export const RESOURCES = Object.freeze({
  carapaca: 'Carapaça: couraça, loriga segmentada, meia armadura, armadura completa e escudo pesado. Item natural; 10% de chance de quebrar a cada crítico sofrido (não vale para lenda ou item mágico).',
  couro: 'Couro: armadura acolchoada, de couro, gibão de peles e escudo leve. Dez de lenda: −1 PM ao fabricar versão mágica.',
  fonte: 'Fonte: itens esotéricos. Dez de lenda: −1 PM ao fabricar acessório mágico.',
  ingrediente: 'Ingrediente: itens alquímicos e poções.',
  mantimento: 'Mantimento: cada porção alimenta quatro. Iniciante, refeição comum; veterano e campeão, prato especial; lenda, dois pratos.',
  osso: 'Osso: armas. De veterano ou mais, melhorias espinhosa e macabra. Dez de lenda: −1 PM em maça do terror, tumular ou assustador.',
  sucata: 'Sucata: engenhocas e itens de metal. Uma peça numa engenhoca: Ofício +2 (veterano), +5 (campeão), +10 (lenda).'
});
/** Tabela 3-5, 1d6 por tipo de criatura (`esp` serve também para qualquer incorpórea). */
const RESOURCE_TABLE = Object.freeze({
  ani: ['carapaca', 'couro', 'couro', 'mantimento', 'mantimento', 'osso'], con: ['carapaca', 'carapaca', 'fonte', 'fonte', 'fonte', 'sucata'],
  esp: ['fonte', 'fonte', 'fonte', 'ingrediente', 'ingrediente', 'ingrediente'], hum: ['carapaca', 'couro', 'fonte', 'mantimento', 'osso', 'osso'],
  mon: ['carapaca', 'couro', 'fonte', 'ingrediente', 'mantimento', 'osso'], mor: ['carapaca', 'fonte', 'fonte', 'osso', 'osso', 'osso']
});
const RESOURCE_VALUE = Object.freeze([[20, 'itens normais'], [100, 'itens superiores'], [500, 'itens mágicos'], [2500, 'itens mágicos']]);

/** Recurso natural de uma criatura: { id, text, qty, value, use, cd }, ou null (Minúscula não rende). `d6`: resultado do dado. */
export function naturalResource({ tipo = 'mon', nd = 1, size = 'med' } = {}, d6 = 1) {
  const qty = { min: 0, peq: 1, med: 1, gra: 2, eno: 2, col: 5 }[size] ?? 1;
  if (!qty) return null;
  const id = (RESOURCE_TABLE[tipo] ?? RESOURCE_TABLE.mon)[Math.min(6, Math.max(1, d6)) - 1];
  const [value, use] = RESOURCE_VALUE[Math.min(3, tier(nd))];
  return { id, text: RESOURCES[id], qty, value, use, cd: 15 + Math.floor(ndValue(nd) ?? 0) };
}

/* ---------- encontros aleatórios (AdA p. 422) ---------- */

/** Soma no d% da tabela de encontros pelo patamar do grupo. */
export const RANDOM_TIER = Object.freeze([0, 30, 70, 110]);
/**
 * Dado de encontro: 1d20 + 1 por rolagem anterior sem encontro; com 20 ou mais, há encontro e sai o d% da tabela.
 * `d(n)`: dado de n lados. Devolve { roll, total, hit, d100, result, rhandomm }.
 */
export function randomEncounter({ misses = 0, level = 1 } = {}, d) {
  const roll = d(20), total = roll + Math.max(0, misses);
  if (total < 20) return { roll, total, hit: false, d100: 0, result: 0, rhandomm: false };
  const d100 = d(100);
  return { roll, total, hit: true, d100, result: d100 + RANDOM_TIER[level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0], rhandomm: d100 === 100 && d(4) === 1 };
}

/* ---------- Tabela 2-3: parâmetros de criaturas (AdA p. 382–384) ---------- */
// Colunas: ataque, dano médio, Defesa, resistência forte, média, fraca, PV, CD de efeito padrão.
const COLS = ['atk', 'dmg', 'def', 'forte', 'media', 'fraca', 'pv', 'cd'];
const rowsOf = list => Object.freeze(Object.fromEntries(list.map((r, i) => [ND_ROWS[i], Object.freeze(Object.fromEntries(COLS.map((c, j) => [c, r[j]])))])));
export const PARAMS = Object.freeze({
  solo: rowsOf([
    [6, 8, 11, 3, 0, -2, 7, 12], [7, 10, 14, 6, 3, -1, 15, 13], [9, 15, 16, 11, 5, 0, 35, 14], [12, 18, 19, 13, 7, 2, 70, 16],
    [14, 21, 21, 15, 9, 3, 105, 17], [16, 24, 23, 16, 10, 4, 140, 18], [17, 40, 24, 17, 11, 5, 200, 20], [20, 56, 27, 18, 12, 6, 240, 22],
    [24, 62, 31, 20, 14, 7, 280, 24], [26, 68, 33, 21, 15, 8, 320, 26], [27, 74, 34, 21, 15, 9, 360, 28], [29, 80, 36, 22, 16, 10, 400, 30],
    [34, 130, 41, 24, 18, 11, 550, 31], [36, 144, 43, 26, 20, 12, 600, 33], [37, 158, 44, 26, 20, 13, 650, 35], [39, 172, 46, 28, 22, 14, 700, 38],
    [43, 186, 50, 28, 22, 15, 750, 40], [46, 200, 53, 30, 24, 16, 800, 42], [47, 270, 54, 30, 24, 17, 1020, 44], [49, 288, 56, 32, 26, 18, 1080, 47],
    [52, 306, 59, 32, 26, 19, 1140, 47], [54, 324, 61, 34, 28, 20, 1200, 49], [58, 360, 65, 36, 30, 22, 2500, 51], [65, 500, 70, 38, 33, 25, 4000, 55]
  ]),
  lackey: rowsOf([
    [7, 9, 10, 2, 0, -1, 4, 12], [9, 11, 13, 5, 3, 0, 6, 13], [11, 17, 15, 10, 5, 1, 9, 14], [14, 21, 18, 12, 7, 3, 14, 16],
    [16, 24, 20, 14, 9, 4, 21, 17], [17, 32, 22, 15, 10, 5, 28, 18], [20, 56, 23, 16, 11, 6, 40, 20], [24, 62, 26, 17, 12, 7, 48, 22],
    [26, 68, 30, 19, 14, 8, 56, 24], [27, 74, 32, 20, 15, 9, 64, 26], [29, 80, 33, 20, 15, 10, 72, 28], [34, 105, 35, 21, 16, 11, 80, 30],
    [36, 144, 40, 23, 18, 12, 110, 31], [37, 158, 42, 25, 20, 13, 120, 33], [39, 172, 43, 25, 20, 14, 130, 35], [43, 186, 45, 27, 22, 15, 140, 38],
    [46, 200, 49, 27, 22, 16, 150, 40], [47, 235, 52, 29, 24, 17, 160, 42], [49, 288, 53, 29, 24, 18, 204, 44], [52, 306, 55, 31, 26, 19, 216, 47],
    [54, 324, 58, 31, 26, 20, 228, 47], [56, 344, 60, 33, 28, 21, 240, 49], [60, 385, 64, 35, 30, 23, 500, 51], [67, 540, 69, 37, 33, 26, 800, 55]
  ]),
  special: rowsOf([
    [4, 8, 11, 3, 0, -2, 5, 14], [5, 10, 12, 6, 3, -1, 11, 15], [7, 15, 14, 11, 5, 0, 25, 16], [10, 18, 17, 13, 7, 2, 49, 18],
    [12, 21, 19, 15, 9, 3, 74, 19], [14, 24, 21, 16, 10, 4, 98, 20], [15, 40, 22, 17, 11, 5, 140, 22], [18, 56, 25, 18, 12, 6, 168, 24],
    [22, 62, 29, 20, 14, 7, 196, 26], [24, 68, 31, 21, 15, 8, 224, 28], [25, 74, 32, 21, 15, 9, 252, 30], [27, 80, 34, 22, 16, 10, 280, 32],
    [32, 130, 39, 24, 18, 11, 385, 33], [34, 144, 41, 26, 20, 12, 420, 35], [35, 158, 42, 26, 20, 13, 455, 37], [37, 172, 44, 28, 22, 14, 490, 40],
    [41, 186, 48, 28, 22, 15, 525, 42], [44, 200, 51, 30, 24, 16, 560, 44], [45, 270, 52, 30, 24, 17, 714, 46], [47, 288, 54, 32, 26, 18, 756, 49],
    [50, 306, 57, 32, 26, 19, 798, 49], [52, 324, 59, 34, 28, 20, 840, 51], [55, 360, 63, 36, 30, 22, 1750, 55], [60, 500, 67, 38, 33, 25, 2800, 60]
  ])
});

/** Linha da Tabela 2-3 pelo papel (solo, lackey, special; vazio = solo) e ND. */
export function paramsRow(role, nd) {
  const table = PARAMS[role] ?? PARAMS.solo;
  const s = String(nd ?? '').trim().toUpperCase();
  if (table[s]) return table[s];
  const v = ndValue(nd);
  if (!v) return null;
  return table[v <= 0.25 ? '1/4' : v < 1 ? '1/2' : String(Math.min(20, Math.floor(v)))];
}

/** Categoria de resistência (forte/media/fraca) mais próxima do valor da criatura no seu ND. */
export function saveCategory(row, value) {
  if (!row) return 'media';
  return ['forte', 'media', 'fraca'].reduce((best, c) => (Math.abs(row[c] - value) < Math.abs(row[best] - value) ? c : best), 'forte');
}

/* ---------- Chefe Final (AdA p. 368) ---------- */

/** RD por patamar: veterano 5, campeão 10, lenda 20 (S e S+ contam como lenda). */
export const CHEFE_RD = Object.freeze([0, 5, 10, 20, 20]);

/** Ajustes do chefe final: { pvMax, pmAdd, rd, rewardNd }. O Vilão Modular não dobra os PV (Bestiário p. 179). */
export function chefePlan({ nd, pv = 0, pm = 0, chefe = null }) {
  const v = ndValue(nd) ?? 0;
  const t = tier(nd);
  return {
    pvMax: Math.max(1, Math.floor(Number(pv) || 0)) * (chefe?.arquetipo === 'modular' ? 1 : 2),
    pmAdd: Number(pm) > 0 ? Math.floor(2 * Math.max(1, v)) : 0,
    rd: CHEFE_RD[t],
    rewardNd: Math.min(20, (v < 1 ? 2 : v + 2) + extraParts(chefe)),
    tier: t
  };
}

/** Recursos do Rei da Arena: dois por patamar (iniciante 2, veterano 4, campeão 6, lenda 8). */
export const recursosFor = nd => 2 * (Math.min(3, tier(nd)) + 1);

/** Valor da arena/recurso conforme o patamar ("1d6/2d6/4d6/8d6" → o do patamar; L+ usa o de lenda). */
export const byTier = (values, nd) => String(values).split('/')[Math.min(3, tier(nd))] ?? String(values);

/** Arenas (AdA p. 369–370), em resumo. `{v}` é trocado pelo valor do patamar. */
export const ARENAS = Object.freeze([
  { id: 'anfiteatro', name: 'Anfiteatro', v: '+1/+2/+5/+10', text: 'O chefe recebe {v} em testes de perícia. Uma vez por rodada, um personagem pode gastar uma ação padrão e fazer Atuação ou Diplomacia; se passar, fica com o bônus no lugar do chefe por 1 rodada.' },
  { id: 'cemiterio', name: 'Cemitério', v: '+0/+1/+2/+5', text: 'Sob Profanar. Mortos-vivos e devotos de deuses que canalizam energia negativa recebem {v} na Defesa e em perícias. Consagrar anula por 1d6 rodadas.' },
  { id: 'embarcacao', name: 'Embarcação Instável', v: '', text: 'Terreno difícil. No fim de cada rodada, cada personagem faz Acrobacia ou Reflexos ou fica caído; falhando por 5 ou mais, também fica enjoado por 1 rodada.' },
  { id: 'lodacal', name: 'Lodaçal Contaminado', v: '1d6/2d6/4d6/8d6', text: 'Terreno difícil e camuflagem leve além de 6m. No início do turno, cada personagem perde {v} PV e fica enjoado (Fortitude reduz à metade e evita a condição).' },
  { id: 'ringue', name: 'Ringue Brutal', v: '2d8/4d8/6d8/8d8', text: 'Ataques com arma do chefe causam +2 dados de dano. Quem erra ataque por 5 ou mais, ou falha num teste de movimento, sofre {v} de corte (Reflexos evita; falha por 10 ou mais, dobro).' },
  { id: 'salao', name: 'Salão Assombrado', v: '1d8/2d8/3d8/5d8', text: '–5 em resistência contra medo e habilidades de luz custam +1 PM. No fim do turno, Reflexos ou fica agarrado e imóvel, sofrendo {v} de frio no início de cada turno (solta com ação padrão e Atletismo).' },
  { id: 'santuario', name: 'Santuário Verdejante', v: '1d6/2d6/3d6/5d6', text: 'Camuflagem leve além de 6m, sem penalidade em Furtividade por mover-se. Terreno difícil; quem se move sofre {v} de perfuração (Reflexos evita).' },
  { id: 'templo', name: 'Templo', v: '+1/+2/+5/+10', text: 'Sob Consagrar. Devotos da divindade do templo recebem {v} na Defesa e em perícias. Profanar anula por 1d6 rodadas.' },
  { id: 'vortice', name: 'Vórtice Místico', v: '1d4/2d4/3d4/5d4', text: 'No início do turno, o chefe escolhe 1 + patamar criaturas; cada uma perde {v} PM (Vontade reduz à metade). O chefe recupera 5 PV por resultado 4 nos dados.' },
  { id: 'vulcao', name: 'Vulcão', v: '', text: 'No fim da 2ª rodada e a cada 2 rodadas, dano de fogo em todos: 1d6 por rodada transcorrida, até 2d6 por patamar do chefe. No fim da 10ª rodada, lava (imersão total, JdA p. 319).' }
]);

/** Recursos (AdA p. 370). */
export const RECURSOS = Object.freeze([
  { id: 'armadilha', name: 'Armadilha Oculta', v: '1d6/2d6/4d6/8d6', text: 'Ação de movimento: uma criatura em alcance médio sofre {v} de perfuração e fica imóvel (Reflexos evita). Livrar-se: ação padrão e Atletismo ou Ladinagem.' },
  { id: 'arsenal', name: 'Arsenal Escondido', v: '', text: 'Um item mágico menor por patamar escondido na arena (2 menores = 1 médio, 3 menores = 1 maior); empunhar com ação de movimento. Achar: ação padrão e Investigação ou Percepção.' },
  { id: 'campeao', name: 'Campeão Secreto', v: '', text: 'Um lacaio de ND igual ao do chefe escondido; liberado com ação de movimento, age na rodada seguinte com +2 em ataque e dano por rodada já transcorrida, e pega os personagens desprevenidos no primeiro turno.' },
  { id: 'coracao', name: 'Coração de Gigante', v: '+1d/+2d/+3d/+5d', text: 'Enquanto visível, o chefe tem +2 em Força e {v} de dano com armas. Devorar: ação completa e Fortitude (falha: perde PV e fica enjoado 1d4 rodadas).' },
  { id: 'fonte', name: 'Fonte Curativa', v: '5/10/20/50', text: 'Cura acelerada {v} para o chefe. Duas ações completas e Religião geram um pulso que cura esse valor nos personagens e desativa a fonte.' },
  { id: 'lacaios', name: 'Lacaios', v: '', text: '2 a 4 lacaios com ND somado até o ND do chefe –2. Quando sofre dano, o chefe pode transferi-lo para um deles.' },
  { id: 'linhas', name: 'Linhas de Mana', v: '+1/+2/+3/+5', text: 'O chefe recebe {v} na CD das habilidades e recupera PM no início do turno. Ação padrão e Misticismo: um personagem recebe o benefício por 1 rodada (uma vez por cena).' },
  { id: 'orbe', name: 'Orbe Elemental', v: '25/50/75/100%', text: 'O chefe ignora {v} do dano de um elemento (ácido, eletricidade, fogo, frio, luz ou trevas). O orbe tem Defesa e PV de um lacaio do ND do chefe, imune ao elemento e vulnerável a outro.' },
  { id: 'passagens', name: 'Passagens Secretas', v: '', text: 'Três passagens; com ação de movimento o chefe vai de uma a outra e o alvo atacado na mesma rodada fica desprevenido. Desativar: ação completa e Ladinagem.' },
  { id: 'selo', name: 'Selo Místico', v: '1º/2º/3º/4º', text: 'Guarda uma magia de {v} círculo; ação de movimento lança o efeito básico sem PM. Desativar: ação completa e Misticismo.' },
  { id: 'sorvedouro', name: 'Sorvedouro de Magia', v: '1/1d4/1d6/2d4', text: 'No fim de cada rodada, as criaturas escolhidas pelo chefe perdem {v} PM (Vontade evita). Desativar: ação completa e Misticismo.' },
  { id: 'torreta', name: 'Torreta', v: '', text: 'Ação de movimento: dispara contra uma criatura em alcance médio com o ataque, dano e crítico de um ataque do chefe. Desativar: ação completa e Ladinagem.' }
]);

/** Texto da arena/recurso com o valor do patamar já escolhido. */
export const describe = (def, nd) => (def ? def.text.replace('{v}', def.v ? byTier(def.v, nd) : '') : '');

/* ---------- Bando (AdA p. 388) ---------- */

export const SIZES = Object.freeze(['min', 'peq', 'med', 'gra', 'eno', 'col']);
export const SIZE_LABELS = Object.freeze({ min: 'Minúsculo', peq: 'Pequeno', med: 'Médio', gra: 'Grande', eno: 'Enorme', col: 'Colossal' });
/** Lado do token em quadrados por tamanho (JdA p. 106). */
export const SIZE_SQUARES = Object.freeze({ min: 1, peq: 1, med: 1, gra: 2, eno: 3, col: 4 });

/** Composição: cerca de dez (+1 tamanho, ND +2 a +4) ou dezenas a cem (+3 tamanhos, ND +6 a +8). */
export const BANDO_COMPS = Object.freeze([
  Object.freeze({ id: 'dez', label: 'Cerca de dez', steps: 1, ndMin: 2, ndMax: 4, ndDefault: 3 }),
  Object.freeze({ id: 'cem', label: 'Dezenas a cem', steps: 3, ndMin: 6, ndMax: 8, ndDefault: 7 })
]);

export const sizeUp = (size, steps) => SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(SIZES.includes(size) ? size : 'med') + steps))];

/** Multiplicador de dano por patamares subidos: ×2, ×4, ×6 (AdA p. 388). */
export const damageFactor = (fromNd, toNd) => [1, 2, 4, 6, 6][Math.max(0, Math.min(4, tier(toNd) - tier(fromNd)))];

/** Multiplica dados e números fixos de uma fórmula de dano: "2d6+8" ×2 → "4d6+16". Referências (@for) ficam. */
export function multiplyFormula(formula, k) {
  if (!formula || k === 1) return formula;
  return String(formula).replace(/(@[\w.]+)|(\d*)d(\d+)|(\d+)/gi, (m, ref, count, faces, n) => {
    if (ref) return ref;
    if (faces) return `${(Number(count || 1)) * k}d${faces}`;
    return String(Number(n) * k);
  });
}

/** ND de bando possíveis: acima do ND da base, até 20. */
export function bandoNdOptions(baseNd) {
  const v = ndValue(baseNd) ?? 0;
  return ND_ROWS.filter(r => r !== 'S' && r !== 'S+' && (ndValue(r) ?? 0) > v);
}

/** ND sugerido para o bando pela composição (base + 3 ou + 7, mínimo 1, máximo 20). */
export function bandoDefaultNd(baseNd, comp = 'dez') {
  const c = BANDO_COMPS.find(b => b.id === comp) ?? BANDO_COMPS[0];
  const v = ndValue(baseNd) ?? 0;
  return String(Math.min(20, Math.max(1, Math.floor(v) + c.ndDefault)));
}

/**
 * Plano do bando. `base` = { nd, role, size, pv, def, cd, saves: { fort, ref, von } } da criatura-base.
 * Devolve os alvos pela Tabela 2-3, mantendo a diferença da base em relação à linha do seu ND:
 * { nd, size, pv, defDelta, cdDelta, atkDelta, saves: { fort: { cat, delta } … }, damage, tierUp }.
 */
export function bandoPlan(base, { nd, comp = 'dez' } = {}) {
  const c = BANDO_COMPS.find(b => b.id === comp) ?? BANDO_COMPS[0];
  const role = PARAMS[base.role] ? base.role : 'solo';
  const from = paramsRow(role, base.nd);
  const to = paramsRow(role, nd);
  if (!from || !to) throw new Error('ND inválido para o bando.');
  if ((ndValue(nd) ?? 0) <= (ndValue(base.nd) ?? 0)) throw new Error('O bando precisa de ND acima da criatura-base.');
  const saves = Object.fromEntries(['fort', 'ref', 'von'].map(k => {
    const cat = saveCategory(from, Number(base.saves?.[k]) || 0);
    return [k, { cat, delta: to[cat] - from[cat] }];
  }));
  return {
    nd: String(nd), comp: c.id, size: sizeUp(base.size, c.steps),
    pv: Math.max(1, to.pv + ((Number(base.pv) || 0) - from.pv)),
    defDelta: to.def - from.def, cdDelta: to.cd - from.cd, atkDelta: to.atk - from.atk,
    saves, damage: damageFactor(base.nd, nd), tierUp: tier(nd) - tier(base.nd)
  };
}

/* ---------- montador por estrutura ---------- */

/**
 * Estruturas do montador. As seis primeiras têm regra própria em `suggest`; as outras são descritas por partes:
 * { role, d, qty, chefe?, bando? }, com `d` = passos de ND abaixo da ameaça principal (d 0) na escala
 * 1/4, 1/2, 1, 2 … 20. O montador acha o ND da principal que dá o alvo (AdA p. 9), variando um pouco a quantidade
 * de grupos grandes de lacaios e o ND das partes de apoio. Bando: a parte já é o bando (AdA p. 388), com a
 * criatura-base 3 (cerca de dez) ou 7 (dezenas a cem) ND abaixo.
 */
const P = (role, d = 0, qty = 1, extra = {}) => Object.freeze({ role, d, qty, ...extra });
const S = (id, group, label, parts, hint = '') => Object.freeze({ id, group, label, hint, parts: Object.freeze(parts) });
export const STRUCTURES = Object.freeze([
  Object.freeze({ id: 'solo', group: 'Básicas', label: 'Solo', hint: 'Uma criatura solo do ND alvo.' }),
  Object.freeze({ id: 'dupla', group: 'Básicas', label: 'Dupla', hint: 'Duas criaturas de ND alvo –2.' }),
  Object.freeze({ id: 'lider', group: 'Básicas', label: 'Líder e lacaios', hint: 'Um especial ou solo um pouco abaixo do alvo e um grupo de lacaios.' }),
  Object.freeze({ id: 'horda', group: 'Básicas', label: 'Horda de lacaios', hint: 'Quatro ou mais lacaios iguais.' }),
  Object.freeze({ id: 'bando', group: 'Básicas', label: 'Bando', hint: 'Um lacaio transformado em bando (AdA p. 388).' }),
  Object.freeze({ id: 'chefe', group: 'Básicas', label: 'Chefe Final', hint: 'Um solo ou especial como chefe final, com arena e recursos (AdA p. 368).' }),
  S('solo-guardas', 'Solo', 'Solo com dois guardas', [P('solo'), P('lackey', 3, 2)], 'O solo segura a atenção; os guardas cercam.'),
  S('solo-matilha', 'Solo', 'Solo com uma matilha', [P('solo'), P('lackey', 4, 5)], 'Muitos lacaios fracos em volta de um solo.'),
  S('solo-horda', 'Solo', 'Solo e uma horda', [P('solo'), P('lackey', 6, 8)], 'Horda grande de lacaios bem abaixo do solo.'),
  S('solo-conselheiro', 'Solo', 'Solo com conselheiro', [P('solo'), P('special', 1)], 'Um especial um pouco abaixo apoia o solo.'),
  S('solo-trio', 'Solo', 'Trio de solos', [P('solo', 0, 3)], 'Três solos iguais.'),
  S('solo-rivais', 'Solo', 'Dois solos diferentes', [P('solo'), P('solo', 1)], 'Dois solos de ND vizinhos.'),
  S('solo-pet', 'Solo', 'Solo com fera de estimação', [P('solo'), P('solo', 3)], 'Um solo e uma criatura bem mais fraca ao lado.'),
  S('esp-guarda', 'Especial', 'Especial com guarda pessoal', [P('special'), P('lackey', 2, 2)], 'Conjurador ou líder atrás de dois lacaios fortes.'),
  S('esp-lacaios', 'Especial', 'Especial com lacaios', [P('special'), P('lackey', 3, 4)], 'Quatro lacaios seguram a linha.'),
  S('esp-horda', 'Especial', 'Especial comandando uma horda', [P('special'), P('lackey', 5, 8)], 'Uma horda e quem a comanda.'),
  S('esp-guardacostas', 'Especial', 'Especial com guarda-costas', [P('special'), P('solo', 1)], 'Um solo protege o especial.'),
  S('esp-protegido', 'Especial', 'Conjurador protegido', [P('special'), P('solo', 2), P('lackey', 4, 3)], 'Especial, um solo e lacaios na frente.'),
  S('esp-dupla', 'Especial', 'Dois especiais com lacaios', [P('special', 0, 2), P('lackey', 4, 4)], 'Dois especiais iguais e lacaios.'),
  S('esp-capitao', 'Especial', 'Capitão, tenentes e soldados', [P('special'), P('solo', 2, 2), P('lackey', 4, 4)], 'Uma cadeia de comando inteira.'),
  S('esp-cabala', 'Especial', 'Cabala', [P('special', 0, 3)], 'Três especiais iguais, sem ninguém na frente.'),
  S('lac-patrulha', 'Lacaios', 'Patrulha', [P('lackey', 0, 3)], 'Poucos lacaios fortes.'),
  S('lac-grupo', 'Lacaios', 'Grupo de lacaios', [P('lackey', 0, 4)], 'Quatro lacaios iguais.'),
  S('lac-horda', 'Lacaios', 'Horda grande', [P('lackey', 0, 8)], 'Muitos lacaios fracos.'),
  S('lac-misto', 'Lacaios', 'Veteranos e recrutas', [P('lackey', 0, 2), P('lackey', 2, 4)], 'Dois lacaios fortes e quatro fracos.'),
  S('lac-sargento', 'Lacaios', 'Lacaios com sargento', [P('solo'), P('lackey', 1, 4)], 'Um solo no comando de lacaios quase do mesmo ND.'),
  S('misto-equipe', 'Misto', 'Equipe rival', [P('solo'), P('special', 1), P('lackey', 3, 2)], 'Solo, especial e lacaios: um grupo de aventureiros inimigo.'),
  S('misto-exercito', 'Misto', 'Pequeno exército', [P('solo'), P('special', 2, 2), P('lackey', 4, 6)], 'Um pouco de tudo, em número.'),
  S('misto-emboscada', 'Misto', 'Emboscada', [P('special', 0, 2), P('lackey', 2, 3)], 'Especiais escondidos e lacaios para segurar.'),
  S('bando-dez', 'Bando', 'Um bando (cerca de dez)', [P('lackey', 0, 1, { bando: 'dez' })], 'Um bando de cerca de dez (AdA p. 388).'),
  S('bando-cem', 'Bando', 'Um bando enorme (dezenas a cem)', [P('lackey', 0, 1, { bando: 'cem' })], 'Um bando de dezenas a cem (AdA p. 388).'),
  S('bando-dois', 'Bando', 'Dois bandos', [P('lackey', 0, 2, { bando: 'dez' })], 'Dois bandos iguais.'),
  S('bando-solo', 'Bando', 'Solo com um bando', [P('solo'), P('lackey', 1, 1, { bando: 'dez' })], 'Um solo e um bando de apoio.'),
  S('bando-especial', 'Bando', 'Especial liderando um bando', [P('special'), P('lackey', 1, 1, { bando: 'dez' })], 'O bando faz o que o especial manda.'),
  S('bando-lacaios', 'Bando', 'Bando com lacaios avulsos', [P('lackey', 0, 1, { bando: 'dez' }), P('lackey', 2, 3)], 'Um bando e alguns lacaios soltos.'),
  S('chefe-lacaios', 'Chefe Final', 'Chefe final com lacaios', [P('solo', 0, 1, { chefe: true }), P('lackey', 3, 3)], 'Chefe final (AdA p. 368) e três lacaios.'),
  S('chefe-escolta', 'Chefe Final', 'Chefe final com escolta', [P('solo', 0, 1, { chefe: true }), P('special', 2)], 'Chefe final e um especial de apoio.'),
  S('chefe-conjurador', 'Chefe Final', 'Chefe final conjurador com guarda', [P('special', 0, 1, { chefe: true }), P('lackey', 2, 3)], 'Um especial como chefe final, atrás de lacaios.'),
  S('chefe-bando', 'Chefe Final', 'Chefe final com um bando', [P('solo', 0, 1, { chefe: true }), P('lackey', 2, 1, { bando: 'dez' })], 'Chefe final e um bando.'),
  S('chefe-horda', 'Chefe Final', 'Chefe final com uma horda', [P('solo', 0, 1, { chefe: true }), P('lackey', 5, 8)], 'Chefe final e uma horda.')
]);

/** Grupos de estruturas, na ordem do menu. */
export const STRUCTURE_GROUPS = Object.freeze([...new Set(STRUCTURES.map(s => s.group))]);

/* ---------- ambientes e subtipos ---------- */

/** Ambientes do montador: só entram ameaças com esse deslocamento na ficha (system.attributes.movement). */
export const ENVIRONMENTS = Object.freeze([
  Object.freeze({ id: 'aquatico', label: 'Aquático', move: 'swim' }),
  Object.freeze({ id: 'aereo', label: 'Aéreo', move: 'fly' })
]);

/** Metros de um deslocamento da ficha: número (fichas antigas) ou { base }. */
export const moveMeters = v => (v && typeof v === 'object' ? Number(v.base ?? v.value) : Number(v)) || 0;

/** Subtipos escritos no feminino nas fichas: no filtro valem como o mesmo subtipo do masculino. */
const SUBTYPE_PAIRS = Object.freeze({ humana: 'humano', elfa: 'elfo', ana: 'anao', vampira: 'vampiro', 'deusa menor': 'deus menor' });
const PAIR_LABELS = Object.freeze({ humano: 'humano/humana', elfo: 'elfo/elfa', anao: 'anão/anã', vampiro: 'vampiro/vampira', 'deus menor': 'deus/deusa menor' });
/** Id de um subtipo escrito na ficha ("Humana" → "humano"). */
export const subtypeId = text => { const k = fold(text); return SUBTYPE_PAIRS[k] ?? k; };

/** Subtipos do texto livre `system.detalhes.raca` ("Morto-vivo, Humana" → ['morto-vivo', 'humano']). "Bando" não conta. */
export function subtypesOf(raca) {
  return [...new Set(String(raca ?? '').split(/[,/;]/).map(subtypeId).filter(s => s && s !== 'bando'))];
}

/** A ficha já é um bando? Pelo subtipo ("humano, bando") ou, quando os itens estão à mão, pela habilidade Bando. */
export const isBandoSheet = (raca, items = []) => String(raca ?? '').split(/[,/;()]/).some(s => fold(s) === 'bando')
  || [...(items ?? [])].some(i => fold(i?.name) === 'bando');

/** Ameaças que o montador sorteia: as da regra antiga (Dramatis Arton) só entram quando a fonte delas é a escolhida. */
export const suggestPool = (list, source = '') => (source ? list : list.filter(t => !t.antiga));

/** A ameaça serve ao ambiente? Sem ambiente, todas servem. */
export function fitsEnvironment(t, env) {
  const e = ENVIRONMENTS.find(x => x.id === env);
  return !e || !!t?.[e.move];
}

/**
 * Subtipos para o filtro: os que aparecem em pelo menos `min` ameaças (abaixo disso costuma ser erro de digitação),
 * com o nome como está na ficha e quantas têm. [{ id, label, count }], em ordem alfabética.
 */
export function subtypeOptions(list, min = 2) {
  const map = new Map();
  for (const t of list ?? []) for (const [i, id] of (t.subtypes ?? []).entries()) {
    const row = map.get(id) ?? { id, label: PAIR_LABELS[id] ?? t.subtypeLabels?.[i] ?? id, count: 0 };
    row.count++;
    map.set(id, row);
  }
  return [...map.values()].filter(r => r.count >= min).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];
/** Criaturas do ND com um dos papéis. As fichas sem papel contam como solo só quando não há outra que sirva. */
const ofNd = (pool, nd, roles) => {
  const list = pool.filter(c => ndValue(c.nd) === nd);
  const known = list.filter(c => roles.includes(c.role));
  return known.length || !roles.includes('solo') ? known : list.filter(c => !c.role);
};
/** Lacaios que podem virar bando (os que já são bandos ficam de fora). */
const bandoBases = (pool, nd) => ofNd(pool, nd, ['lackey']).filter(c => !c.pronto);
const NUMERIC_NDS = [0.25, 0.5, ...Array.from({ length: 20 }, (_, i) => i + 1)];

/** Entrada nova a partir de uma criatura do índice. */
export function entryOf(c, qty = 1) {
  return { uuid: c.uuid, name: c.name, img: c.img, nd: c.nd, role: c.role ?? '', tipo: c.tipo ?? '', size: c.size ?? 'med', tesouro: c.tesouro ?? '', kind: treasureKind(c.tesouro).kind, qty, chefe: null, bando: null, raca: null, ...(c.pronto ? { pronto: true } : {}), ...(c.antiga ? { antiga: true } : {}), ...(c.fonte ? { fonte: c.fonte } : {}) };
}

/**
 * Sugere um encontro com o ND alvo `target` e a estrutura escolhida, sorteando no `pool` (criaturas do índice:
 * { uuid, name, img, nd, role, tipo, size, tesouro }). Devolve as entradas ou [] se não houver combinação.
 * Toda sugestão é conferida por `encounterNd` para bater com o alvo.
 */
export function suggest(structure, target, pool, rng = Math.random) {
  const t = Number(target) || 1;
  const hits = [];
  const add = list => { if (Math.floor(encounterNd(list.map(e => ({ nd: encounterNdOf(e), qty: e.qty }))).nd) === Math.floor(t)) hits.push(list); };
  switch (structure) {
    case 'solo': {
      const c = ofNd(pool, t, ['solo']);
      if (c.length) add([entryOf(pick(c, rng))]);
      break;
    }
    case 'dupla': {
      for (const nd of NUMERIC_NDS) {
        const c = ofNd(pool, nd, ['solo', 'special']);
        if (c.length && Math.floor(sameNd(nd, 2)) === t) add([entryOf(pick(c, rng)), entryOf(pick(c, rng))]);
      }
      break;
    }
    case 'horda': {
      for (const qty of [4, 6, 8]) for (const nd of NUMERIC_NDS) {
        if (Math.floor(sameNd(nd, qty)) !== t) continue;
        const c = ofNd(pool, nd, ['lackey']);
        if (c.length) add([entryOf(pick(c, rng), qty)]);
      }
      break;
    }
    case 'lider': {
      for (const lnd of [t - 1, t - 2, t]) {
        const leaders = ofNd(pool, lnd, ['special', 'solo']);
        if (!leaders.length) continue;
        for (const qty of [2, 3, 4, 6, 8]) for (const nd of NUMERIC_NDS) {
          if (nd >= lnd || bonusFor(lnd, sameNd(nd, qty)) <= 0 || sameNd(nd, qty) >= lnd) continue;
          const lackeys = ofNd(pool, nd, ['lackey']);
          if (!lackeys.length) continue;
          add([entryOf(pick(leaders, rng)), entryOf(pick(lackeys, rng), qty)]);
        }
      }
      break;
    }
    case 'bando': {
      for (const comp of BANDO_COMPS) for (let up = comp.ndMin; up <= comp.ndMax; up++) {
        const bnd = t - up;
        if (bnd < 1) continue;
        const c = bandoBases(pool, bnd);
        if (!c.length) continue;
        const e = entryOf(pick(c, rng));
        e.bando = { nd: String(t), comp: comp.id };
        add([e]);
      }
      break;
    }
    case 'chefe': {
      const c = ofNd(pool, t, ['solo', 'special']);
      if (c.length) { const e = entryOf(pick(c, rng)); e.chefe = { arena: '', recursos: [] }; add([e]); }
      break;
    }
    default: {
      const def = STRUCTURES.find(x => x.id === structure);
      return def?.parts ? suggestParts(def.parts, Math.floor(t), pool, rng) : [];
    }
  }
  return hits.length ? pick(hits, rng) : [];
}

/**
 * Estrutura por partes: acha os ND das partes que dão o alvo, com ameaças no `pool` para cada uma, e sorteia uma
 * das combinações. Grupos de 4 ou mais lacaios podem variar de −2 a +4; partes de apoio, 1 passo para cima ou baixo.
 */
export function suggestParts(parts, target, pool, rng = Math.random) {
  const variants = parts.map((x, i) => {
    const qtys = x.role === 'lackey' && x.qty >= 4 && !x.bando ? [x.qty, x.qty - 1, x.qty + 1, x.qty - 2, x.qty + 2, x.qty + 4] : [x.qty];
    const ds = i === 0 || x.d === 0 ? [x.d] : [x.d, x.d - 1, x.d + 1].filter(d => d > 0);
    return ds.flatMap(d => qtys.map(q => ({ d, q })));
  });
  const combos = variants.reduce((acc, vs) => acc.flatMap(c => vs.map(v => [...c, v])), [[]]);
  const hits = [];
  for (let pi = 0; pi < NUMERIC_NDS.length; pi++) for (const combo of combos) {
    const nds = combo.map(v => NUMERIC_NDS[pi - v.d]);
    if (nds.some(n => n === undefined)) continue;
    if (Math.floor(encounterNd(parts.map((x, i) => ({ nd: nds[i], qty: combo[i].q }))).nd) !== target) continue;
    const lists = parts.map((x, i) => {
      if (!x.bando) return ofNd(pool, nds[i], [x.role]);
      const base = nds[i] - (x.bando === 'cem' ? 7 : 3);
      return base >= 1 ? bandoBases(pool, base) : [];
    });
    if (lists.some(l => !l.length)) continue;
    hits.push({ nds, combo, lists });
  }
  if (!hits.length) return [];
  const h = pick(hits, rng);
  return parts.map((x, i) => {
    const e = entryOf(pick(h.lists[i], rng), h.combo[i].q);
    if (x.bando) e.bando = { nd: String(h.nds[i]), comp: x.bando };
    if (x.chefe) e.chefe = { arena: '', recursos: [] };
    return e;
  });
}

/** Ajuste do encontro ao tamanho do grupo (quadro Equilíbrio de Só Aventuras p. 5). O livro cobre 3 e 5 personagens. */
export const partySizeNote = characters => (characters === 4 ? '' : `Com ${characters} personage${characters === 1 ? 'm' : 'ns'}, ${characters < 4 ? 'baixe' : 'suba'} em 2 o nível do inimigo que luta sozinho, ou ponha 25% ${characters < 4 ? 'a menos' : 'a mais'} de inimigos no grupo; em perigos complexos, CD ${characters < 4 ? '−2' : '+2'} (Só Aventuras p. 5).`);
