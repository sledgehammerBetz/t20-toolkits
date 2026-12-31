/**
 * Batalhas (Guerra Artoniana, Apêndice B, p. 370 a 375) — regras puras.
 * Rodadas de 30 minutos: o grupo escolhe a posição, enfrenta um evento e ajuda o seu general; os generais fazem um teste
 * oposto de Guerra e o vencedor ganha pontos de vitória.
 */
export const BOOK = 'Guerra Artoniana p. 370';
const int = v => Math.trunc(Number(v) || 0);
const o = Object.freeze;

export const SIZES = o({
  escaramuca: o({ label: 'Escaramuça (até 250)', cd: 20, per: 20, limit: 5 }),
  pequena: o({ label: 'Batalha pequena (251 a 1.000)', cd: 25, per: 50, limit: 8 }),
  media: o({ label: 'Batalha média (1.001 a 5.000)', cd: 30, per: 50, limit: 10 }),
  grande: o({ label: 'Batalha grande (5.001 a 20.000)', cd: 35, per: 50, limit: 15 }),
  epica: o({ label: 'Batalha épica (mais de 20.000)', cd: 40, per: 100, limit: 20 })
});
/** Fatores da Tabela B-2 por grupo: só um de cada grupo vale. */
export const FACTORS = o({
  numero: o({ label: 'Mais soldados', options: o([o([2, '50% a mais']), o([5, 'o dobro']), o([10, 'o triplo ou mais'])]) }),
  qualidade: o({ label: 'Tropas melhores', options: o([o([2, 'ND 1 ou 2 maior']), o([5, 'ND 3 ou 4 maior']), o([10, 'ND 5 ou 6 maior'])]) }),
  terreno: o({ label: 'Terreno favorável', options: o([o([2, 'sim'])]) }),
  terra: o({ label: 'Defende a terra natal', options: o([o([2, 'sim'])]) }),
  lenda: o({ label: 'Personalidade presente', options: o([o([2, 'sim'])]) })
});
export const POSITIONS = o([o({ label: 'Acampamento', mod: -10 }), o({ label: 'Retaguarda', mod: 0 }), o({ label: 'Front', mod: 5 }), o({ label: 'Atrás das linhas inimigas', mod: 10 })]);

const E = (id, max, label, how, text, extra = {}) => o({ id, max, label, how, text, ...extra });
export const EVENTS = o([
  E('curandeiro', 2, 'Curandeiro', 'Sem teste', 'Cada personagem recupera 1d8+1 PV e 1 PM por patamar.'),
  E('ordens', 4, 'Levar ordens', 'Teste', 'Atletismo, ou Cavalgar e Pilotagem se for o caso. Passou: +2 para o general.', { test: true }),
  E('erguer', 6, 'Erguer estandarte', 'Sem teste', 'Um herói pode erguer o estandarte caído: +2 para o general enquanto o segurar, mas ataques e CDs contra ele aumentam em +5.', { banner: true }),
  E('manter', 10, 'Manter posição', 'Defender', 'Os inimigos atacam. Quem não for atingido causa o dano de uma rodada.', { fight: true }),
  E('quebrar', 14, 'Quebrar formação', 'Atacar contra dois', 'Uma rodada de ataques. Cada erro custa um golpe do inimigo, com dano dobrado.', { fight: true }),
  E('ferido', 16, 'Resgatar aliado ferido', 'Atacar e teste', 'Um herói pode, em vez de atacar, fazer Cura: +2 para o general.', { fight: true, test: true }),
  E('interceptar', 18, 'Interceptar ordens', 'Atacar e teste', 'Um herói pode, em vez de atacar, fazer Acrobacia, Atletismo, Cavalgar ou Pilotagem: +2 para o general.', { fight: true, test: true }),
  E('isca', 20, 'Servir de isca', 'Defender contra dois', 'Os inimigos atacam com dano dobrado. Quem não for atingido causa o dano de uma rodada.', { fight: true }),
  E('livre', 22, 'Ataque livre', 'Atacar', 'Um herói ataca o oficial inimigo (Defesa +5, sofre em dobro). O dano nele conta em dobro.', { fight: true, leader: true }),
  E('capturar', 24, 'Capturar estandarte', 'Atacar contra dois', 'Depois dos ataques, um herói pode capturar o estandarte: +2 para o general enquanto o segurar, mas ataques e CDs contra ele aumentam em +5.', { fight: true, banner: true }),
  E('capitao', 28, 'Enfrentar capitão', 'Atacar contra dois', 'O oficial ataca um dos heróis, e o dano dele é descontado. Com bônus de +2 ou mais, o general recebe outros +2.', { fight: true, captain: true }),
  E('general', Infinity, 'Enfrentar general', 'Combate normal', 'O general em alcance curto, com dois inimigos da tabela por herói. Derrotado: 1d4+1 pontos de vitória e outro general, com Guerra −1d6−1.', { general: true })
]);
export const eventFor = total => EVENTS.find(e => total <= e.max);

/** Eventos com luta sorteiam um inimigo da tabela do exército; no do general, ele diz quem são os guarda-costas. */
export const needsEnemy = id => { const e = EVENTS.find(x => x.id === id); return !!(e?.fight || e?.general); };

/**
 * Tabela de inimigos do exército (p. 375). Texto com uma linha por inimigo: "Nome | Defesa | Resistências | Ataque". O número
 * do dado na frente é opcional ("1 |" ou "1-2 |"); sem ele, vale a ordem. Devolve [{ min, max, nome, defesa, resistencias, ataque }].
 */
export function parseArmy(text) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    const cells = line.split('|').map(x => x.trim()), last = rows.at(-1)?.max ?? 0;
    if (cells.length > 1 && /^\d*d\d+$/i.test(cells[0])) continue; // cabeçalho copiado do livro: "1d6 | Inimigo | Def"
    const range = cells.length > 1 ? /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(cells[0]) : null;
    if (range) cells.shift();
    const min = range ? int(range[1]) : last + 1, max = range ? int(range[2] ?? range[1]) : min;
    if (!cells[0]) throw new Error(`Tabela do exército: falta o nome do inimigo em "${line}".`);
    if (min !== last + 1 || max < min) throw new Error(`Tabela do exército: os números do dado pulam ou se repetem em "${line}".`);
    rows.push({ min, max, nome: cells[0], defesa: cells[1] ?? '', resistencias: cells[2] ?? '', ataque: cells.slice(3).join(' | ') });
  }
  return rows;
}
const armyRow = r => ({ min: int(r?.min), max: int(r?.max), nome: String(r?.nome ?? ''), defesa: String(r?.defesa ?? ''), resistencias: String(r?.resistencias ?? ''), ataque: String(r?.ataque ?? '') });
/** Faces do dado da tabela (0: batalha sem tabela). */
export const armyDie = army => army?.at(-1)?.max ?? 0;
export const enemyOf = (state, roll) => state.exercito.find(r => roll >= r.min && roll <= r.max) ?? null;

export const factorTotal = (f = {}) => Object.entries(FACTORS).reduce((s, [k, g]) => s + (g.options.some(([v]) => v === int(f[k])) ? int(f[k]) : 0), 0);

const side = (raw, name) => ({ nome: String(raw?.nome ?? '').trim() || name, guerra: int(raw?.guerra), mod: int(raw?.mod), pontos: int(raw?.pontos) });
/** Posição de cada herói. O Foundry grava "Actor.abc" como { Actor: { abc } }: lê dos dois jeitos. */
function readWhere({ where, uuids }) {
  const out = {};
  for (const uuid of uuids ?? []) {
    const pos = where?.[uuid] ?? String(uuid).split('.').reduce((o, k) => o?.[k], where);
    if (Number.isInteger(pos) && POSITIONS[pos]) out[uuid] = pos;
  }
  return out;
}

export function normalizeBattle(raw = {}) {
  const size = SIZES[raw.size] ? raw.size : 'media';
  return {
    title: String(raw.title ?? '').trim() || 'Batalha', size, uuids: [...new Set(raw.uuids ?? [])], limit: Math.max(1, int(raw.limit) || 10), round: Math.max(1, int(raw.round) || 1),
    aliados: side(raw.aliados, 'Aliados'), inimigos: side(raw.inimigos, 'Inimigos'), pos: Math.min(3, Math.max(0, raw.pos === undefined ? 1 : int(raw.pos))),
    where: readWhere(raw), groups: (Array.isArray(raw.groups) ? raw.groups : []).filter(g => EVENTS.some(e => e.id === g?.event)).map(g => ({ pos: int(g.pos), event: g.event, uuids: [...(g.uuids ?? [])], enemy: int(g.enemy) })),
    exercito: typeof raw.exercito === 'string' ? parseArmy(raw.exercito) : (Array.isArray(raw.exercito) ? raw.exercito : []).map(armyRow), enemy: int(raw.enemy),
    event: EVENTS.some(e => e.id === raw.event) ? raw.event : '', banner: !!raw.banner, fuga: ['aliados', 'inimigos'].includes(raw.fuga) ? raw.fuga : '', ended: String(raw.ended ?? ''),
    log: (Array.isArray(raw.log) ? raw.log : []).map(String)
  };
}

/** Posições possíveis nesta rodada: avança ou recua uma, ou fica. */
export const reachable = pos => [pos - 1, pos, pos + 1].filter(p => p >= 0 && p < POSITIONS.length);

/** Posição de um herói. Sem posição própria, vale a do grupo. */
export const positionOf = (state, uuid) => state.where[uuid] ?? state.pos;
/** Posições ocupadas, da menor para a maior: "Retaguarda" ou, nos Lobos Solitários, "Acampamento e Front". */
export function positionText(state) {
  const list = state.uuids.length ? [...new Set(state.uuids.map(u => positionOf(state, u)))].sort((a, b) => a - b) : [state.pos];
  return list.map(p => POSITIONS[p].label).join(' e ');
}

export function drawEvent(state, { pos, natural, extra = 0 }) {
  if (state.event) throw new Error('Esta rodada já tem um evento.');
  if (!reachable(state.pos).includes(int(pos))) throw new Error('O grupo só avança ou recua uma posição por rodada.');
  return { ...state, pos: int(pos), where: Object.fromEntries(state.uuids.map(u => [u, int(pos)])), event: eventFor(natural + POSITIONS[int(pos)].mod + int(extra)).id };
}

/**
 * Lobos Solitários (p. 375): cada herói na sua posição. `where`: { uuid: posição }; `naturals`: um d20 por posição ocupada,
 * da menor para a maior. Heróis na mesma posição dividem o evento.
 */
export function drawLoneEvents(state, { where, naturals }) {
  if (state.event) throw new Error('Esta rodada já tem um evento.');
  const to = u => int(where[u] ?? positionOf(state, u));
  for (const uuid of state.uuids) if (!reachable(positionOf(state, uuid)).includes(to(uuid))) throw new Error('Cada herói só avança ou recua uma posição por rodada.');
  const groups = [...new Set(state.uuids.map(to))].sort((a, b) => a - b)
    .map((pos, i) => ({ pos, event: eventFor(naturals[i] + POSITIONS[pos].mod).id, uuids: state.uuids.filter(u => to(u) === pos), enemy: 0 }));
  return { ...state, pos: groups[0]?.pos ?? state.pos, where: Object.fromEntries(state.uuids.map(u => [u, to(u)])), groups, event: groups[0]?.event ?? '' };
}
/** Bônus somado de todos os grupos. O estandarte conta uma vez só. `answers`: uma resposta por grupo. */
export function loneBonus(state, answers, banner = state.banner) {
  return state.groups.reduce((n, g, i) => n + heroBonus({ ...state, event: g.event }, { ...(answers[i] ?? {}), banner: false }), banner ? 2 : 0);
}

/**
 * Dano médio (p. 375): a média baixa de cada dado (2 no d4, 3 no d6, 4 no d8). No crítico x2 o dado multiplicado vale o máximo;
 * no x3, uma vez e meia o máximo. Como no sistema, o crítico multiplica o primeiro dado e os marcados [danoMultiplicavel]; os
 * outros ficam na média, e [danoCritico] só conta no crítico. `crit` 1 é o dano normal.
 */
export function averageDamage(formula, crit = 1) {
  const text = String(formula ?? '').replace(/\[(?!danoMultiplicavel\]|danoCritico\])[^\]]*\]/g, '').replace(/\s+/g, '');
  let sum = 0, first = true;
  for (const [, sign, qty, faces, flat, mark] of text.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))(?:\[(\w+)\])?/gi)) {
    if (mark === 'danoCritico' && crit <= 1) continue;
    const multiplied = crit > 1 && (first || mark === 'danoMultiplicavel');
    if (faces) first = false;
    const v = faces ? (int(qty) || 1) * (multiplied ? int(faces) * crit / 2 : Math.floor(int(faces) / 2)) : int(flat);
    sum += sign === '-' ? -v : v;
  }
  return Math.max(0, Math.floor(sum));
}

/** Bônus do general nesta rodada. `leader`: dano no oficial do Ataque livre; `lost`: dano que o capitão causou. */
export function heroBonus(state, { damage = 0, leader = 0, lost = 0, passed = false, banner = state.banner } = {}) {
  const e = EVENTS.find(x => x.id === state.event), per = SIZES[state.size].per;
  if (!e) return 0;
  const total = Math.max(0, int(damage) + (e.leader ? 2 * int(leader) : 0) - (e.captain ? int(lost) : 0));
  let bonus = e.fight ? Math.floor(total / per) : 0;
  if (e.captain && bonus >= 2) bonus += 2;
  return bonus + (e.test && passed ? 2 : 0) + (banner ? 2 : 0);
}

/** Fecha a rodada com os totais dos dois testes de Guerra. `killed`: pontos por derrotar o general; `weaker`: quanto o novo general perde. */
export function closeRound(state, { allies, foes, banner = state.banner, killed = 0, weaker = 0 }) {
  const next = structuredClone(state), diff = int(allies) - int(foes);
  next.banner = !!banner;
  const won = diff ? 1 + Math.floor(Math.abs(diff) / 5) : 0;
  if (won) next[diff > 0 ? 'aliados' : 'inimigos'].pontos += won;
  next.aliados.pontos += Math.max(0, int(killed));
  next.inimigos.guerra -= Math.max(0, int(weaker));
  next.log.push(`Rodada ${state.round}: ${allies} a ${foes}, ${won ? `${won} ponto${won > 1 ? 's' : ''} para ${diff > 0 ? next.aliados.nome : next.inimigos.nome}` : 'empate'}${killed ? `; general derrotado, mais ${killed}` : ''}.`);
  const gap = next.aliados.pontos - next.inimigos.pontos, behind = Math.abs(gap) >= 5 ? (gap > 0 ? 'inimigos' : 'aliados') : '';
  if (Math.max(next.aliados.pontos, next.inimigos.pontos) >= next.limit) next.ended = `${next[gap >= 0 ? 'inimigos' : 'aliados'].nome}: exército destruído.`;
  else if (behind && behind === state.fuga) next.ended = `${next[behind].nome}: o exército fugiu.`;
  next.fuga = next.ended ? '' : behind;
  next.event = '';
  next.enemy = 0;
  next.groups = [];
  if (!next.ended) next.round += 1;
  return next;
}
/** Encerra antes do fim. `quits`: 'aliados' ou 'inimigos' se um lado desistiu ou debandou. */
export const stopBattle = (state, quits = '') => ({ ...state, event: '', enemy: 0, groups: [], fuga: '', ended: ['aliados', 'inimigos'].includes(quits) ? `${state[quits].nome}: o exército desistiu.` : 'Encerrada pelo mestre.' });
/** Baixas em %: 5 por ponto de vitória do outro lado. */
export const casualties = state => { const loss = other => Math.min(100, Math.max(0, 5 * other.pontos)); return { aliados: loss(state.inimigos), inimigos: loss(state.aliados) }; };
/** Chance (%) de o primeiro general vencer, empatar e perder uma rodada, com `diff` a mais no teste oposto (1d20 contra 1d20). */
export function roundOdds(diff) {
  const d = int(diff);
  let win = 0, tie = 0;
  for (let a = 1; a <= 20; a++) for (let b = 1; b <= 20; b++) { if (a + d > b) win += 1; else if (a + d === b) tie += 1; }
  return { win: Math.round(win / 4), tie: Math.round(tie / 4), lose: Math.round((400 - win - tie) / 4) };
}
