/**
 * Magias e PM (Fase 3 do roadmap de automações) — regras puras, sem Foundry (testáveis em Node).
 *
 * - Custo em PM da conjuração como o sistema 1.5.015 cobra (documents/item.mjs e apps/ability-use.mjs): custo do item
 *   mais os aprimoramentos marcados e o ajuste, no mínimo 1 PM quando há custo, mais o modificador de custo da ficha
 *   (alquebrado soma em system.modificadores.custoPM); truque não gasta; Alta Arcana corta pela metade.
 * - Limite de PM por magia: o nível do personagem; nas ameaças, o "limite de PM N" escrito na habilidade Magias e, sem
 *   ele, o ND (Ameaças de Arton p. 19: "seu limite de PM (se nenhum limite for indicado, use o ND da criatura)").
 * - Área: quais quadrados de um token caem dentro de um molde (círculo, cone, linha, quadrado) do jeito que o Foundry
 *   mede (direção em graus, 0 = leste, sentido horário; distância em unidades da cena).
 * - Conjurações ativas: registro por conjuração (id gravado no cartão do item e nos efeitos que ela cria), duração do
 *   sistema (system.duracao.units: inst, perm, scene, sust, turn, round, minute, hour, day) e quando acaba.
 * - Sustentadas: cartão do início do turno com "Pagar 1 PM" e "Encerrar" por magia (1 PM como ação livre no início de
 *   cada turno). Várias habilidades sustentadas ao mesmo tempo, mas só uma magia sustentada: lançar outra encerra a
 *   anterior.
 */

export const BOOK = Object.freeze({
  limite: 'Limite de PM por magia: o nível do personagem; nas ameaças, o limite escrito na habilidade Magias (sem ele, o ND)',
  sustentada: 'Sustentada: 1 PM como ação livre no início de cada turno; só uma magia sustentada por vez'
});

export const MAGIAS_EVENTS = Object.freeze({
  castStart: 'Uma conjuração com duração começou (cliente de quem lançou). Dados: actor, casting, message.',
  castEnd: 'Uma conjuração acabou (mestre ativo): encerrada, sem pagar, fim da cena ou duração. Dados: actor, casting, motivo, removidos.',
  sustainPaid: 'Alguém pagou 1 PM para sustentar uma magia (mestre ativo). Dados: actor, casting, message.',
  areaTargets: 'Os alvos dentro de um molde de área foram marcados e gravados no cartão (cliente de quem pôs o molde). Dados: template, message, tokens.'
});

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* ---------- custo e limite ---------- */

/** O custo de um aprimoramento marca truque? (o sistema: custo que não é número, como "T"; ou -1 fora da janela). */
export function isTruqueCost(cost) {
  if (cost === '' || cost === null || cost === undefined) return false;
  const s = String(cost).trim();
  if (!s) return false;
  return !Number.isFinite(Number(s)) || Number(s) === -1;
}

/**
 * Custo final em PM de uma conjuração.
 * @param {object} o
 *   base: custo do item (system.ativacao.custo); rows: aprimoramentos marcados [{ cost, qty }];
 *   ajuste: campo "ajuste de custo" da janela; custoPM: modificador da ficha; half: Alta Arcana/Artista Completo.
 * @returns {{ total:number, truque:boolean, half:boolean, hasCost:boolean }}
 */
export function castCost({ base = 0, rows = [], ajuste = 0, custoPM = 0, half = false } = {}) {
  let truque = false;
  let extra = 0;
  let hasCost = num(base) > 0;
  for (const r of rows ?? []) {
    const qty = Math.max(1, Math.floor(num(r?.qty) || 1));
    if (isTruqueCost(r?.cost)) { truque = true; continue; }
    const c = num(r?.cost);
    if (c) { extra += c * qty; hasCost = true; }
  }
  if (truque) return { total: 0, truque: true, half: !!half, hasCost };
  if (!hasCost && !num(ajuste)) return { total: 0, truque: false, half: !!half, hasCost: false };
  let total = Math.max(1, num(base) + extra + num(ajuste)) + num(custoPM);
  if (half) total = Math.max(1, Math.floor(total / 2));
  return { total: Math.max(0, total), truque: false, half: !!half, hasCost: true };
}

/** Custo antes da janela (sem aprimoramentos): o que o portão confere. */
export const baseCastCost = ({ custo = 0, custoPM = 0 } = {}) => (num(custo) > 0 ? Math.max(1, num(custo)) + num(custoPM) : 0);

/** ND de uma ameaça como número ("1/2" e "1/4" → 0,5 e 0,25; "S" e "S+" → 20, como o sistema faz com o nível). */
export function ndValue(nd) {
  if (nd === null || nd === undefined || nd === '') return null;
  const s = String(nd).trim().toUpperCase();
  if (s === 'S' || s === 'S+') return 20;
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null;
  return Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : null;
}

/**
 * "limite de PM 20" escrito no texto de uma habilidade (Ameaças de Arton, habilidade Magias: "CD 55, limite de PM 20").
 * Só um número logo depois de "limite de PM" conta: "aumenta seu limite de PM em +2" não é limite escrito.
 * @returns {number|null}
 */
export function writtenPmLimit(text = '') {
  const plain = String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
  const m = plain.match(/limite\s+de\s+PM\s*(?:de\s+|:\s*|=\s*)?(\d+)/i);
  return m ? Number(m[1]) : null;
}

/**
 * Limite de PM por magia: o nível do personagem; nas ameaças (npc), o limite escrito na habilidade Magias (`written`)
 * e, sem ele, o ND (Ameaças de Arton p. 19; ND fracionário → 1). Fichas sem nível nem ND ficam sem limite.
 */
export function pmLimit({ type = 'character', level = 0, nd = null, written = null } = {}) {
  if (type === 'character') return num(level) > 0 ? Math.floor(num(level)) : null;
  if (type === 'npc') {
    if (num(written) > 0) return Math.floor(num(written));
    const v = ndValue(nd);
    return v === null ? null : Math.max(1, Math.floor(v));
  }
  return null;
}

/** De onde vem o limite, para o texto: "o seu nível", "a ficha" (limite escrito) ou "o ND". */
export const limitBasis = (type, written = null) => (type === 'npc' ? (num(written) > 0 ? 'a habilidade Magias' : 'o ND') : 'o seu nível');

/**
 * Confere o custo contra os PM e o limite.
 * @returns {{ ok:boolean, short:boolean, over:boolean, cost, available, limit, text:string }}
 */
export function pmCheck({ cost = 0, pm = 0, temp = 0, limit = null, basis = 'o seu nível' } = {}) {
  const available = num(pm) + num(temp);
  const c = num(cost);
  const short = c > 0 && c > available;
  const over = c > 0 && limit !== null && limit !== undefined && c > num(limit);
  const parts = [];
  if (short) parts.push(`faltam PM: custa ${c}, tem ${available}`);
  if (over) parts.push(`passa do limite de ${num(limit)} PM por magia (${basis})`);
  return { ok: !short && !over, short, over, cost: c, available, limit: limit ?? null, text: parts.join('; ') };
}

/** Celebrar Ritual: T$ por PM do custo (JdA p. 131). */
export const RITUAL_TS = 10;

/**
 * O que um ritual cobra: { pm, tibares }. `cost`: custo da magia já com as outras reduções. `half`: regra opcional da
 * 1ª edição (p. 130), que cobra só metade dos PM e mantém os T$ pelo custo total.
 */
export function ritualPlan({ cost = 0, half = false } = {}) {
  const c = Math.max(0, num(cost));
  return { pm: half && c > 0 ? Math.max(1, Math.floor(c / 2)) : c, tibares: c * RITUAL_TS };
}

/** `pmCheck` de um ritual: limite dobrado, PM do custo cheio e dinheiro (`tibares`: quanto a ficha tem; null não confere). */
export function ritualCheck({ cost = 0, pm = 0, temp = 0, limit = null, basis = 'o seu nível', half = false, tibares = null } = {}) {
  const plan = ritualPlan({ cost, half });
  const doubled = limit === null || limit === undefined ? null : num(limit) * 2;
  const mana = pmCheck({ cost, pm, temp });   // o sistema só lança com o custo cheio na ficha; a metade volta depois
  const over = doubled !== null && num(cost) > doubled;
  const poor = tibares !== null && num(tibares) < plan.tibares;
  const text = [mana.text, over ? `passa do limite de ${doubled} PM do ritual (o dobro d${basis})` : '', poor ? `faltam T$: o ritual custa T$ ${plan.tibares}` : ''].filter(Boolean).join('; ');
  return { ...mana, ok: mana.ok && !over && !poor, over, poor, limit: doubled, tibares: plan.tibares, due: plan.pm, text };
}

/** Linha curta para a janela de uso: "Custo 4 PM · tem 10 · limite 5". */
export function costLine(check) {
  const bits = [`Custo ${check.cost} PM`, `tem ${check.available}`];
  if (check.limit !== null) bits.push(`limite ${check.limit}`);
  return bits.join(' · ');
}

/* ---------- área ---------- */

const rad = d => (num(d) * Math.PI) / 180;
const EPS = 1e-6;

/**
 * Um ponto (pixels da cena) está dentro do molde?
 * `t`: { t: circle|cone|ray|rect, x, y, distance, direction, angle, width } (dados do MeasuredTemplate);
 * `pxPerUnit`: pixels por unidade da cena (grid.size / grid.distance).
 */
export function pointInTemplate(t, px, py, pxPerUnit = 1) {
  const k = num(pxPerUnit) || 1;
  const dx = (num(px) - num(t?.x)) / k;
  const dy = (num(py) - num(t?.y)) / k;
  const dist = Math.hypot(dx, dy);
  const d = num(t?.distance);
  switch (t?.t) {
    case 'circle': return dist <= d + EPS;
    case 'cone': {
      if (dist > d + EPS) return false;
      if (dist < EPS) return true;
      const half = (num(t.angle) || 53.13) / 2;
      const a = Math.atan2(dy, dx) * 180 / Math.PI;
      let diff = Math.abs(((a - num(t.direction)) % 360 + 540) % 360 - 180);
      return diff <= half + EPS;
    }
    case 'ray': {
      const ux = Math.cos(rad(t.direction)), uy = Math.sin(rad(t.direction));
      const along = dx * ux + dy * uy;
      const perp = Math.abs(-dx * uy + dy * ux);
      return along >= -EPS && along <= d + EPS && perp <= (num(t.width) || 1) / 2 + EPS;
    }
    case 'rect': {
      // O Foundry desenha o retângulo de (x, y) até o ponto a `distance` na `direction` (a diagonal).
      const ex = d * Math.cos(rad(t.direction)), ey = d * Math.sin(rad(t.direction));
      const [x0, x1] = [Math.min(0, ex), Math.max(0, ex)];
      const [y0, y1] = [Math.min(0, ey), Math.max(0, ey)];
      return dx >= x0 - EPS && dx <= x1 + EPS && dy >= y0 - EPS && dy <= y1 + EPS;
    }
    default: return false;
  }
}

/** Centros dos quadrados que um token ocupa (pixels). `size`: pixels por quadrado. */
export function tokenSquares({ x = 0, y = 0, width = 1, height = 1 } = {}, size = 100) {
  const w = Math.max(1, Math.round(num(width) || 1)), h = Math.max(1, Math.round(num(height) || 1));
  const s = num(size) || 100;
  const out = [];
  for (let i = 0; i < w; i += 1) for (let j = 0; j < h; j += 1) out.push([num(x) + (i + 0.5) * s, num(y) + (j + 0.5) * s]);
  // Token menor que um quadrado (largura 0,5): só o centro.
  if (num(width) < 1 || num(height) < 1) return [[num(x) + (num(width) || 1) * s / 2, num(y) + (num(height) || 1) * s / 2]];
  return out;
}

/** O token está na área se algum quadrado dele está (T20: a criatura é afetada se estiver na área). */
export function tokenInTemplate(t, token, { size = 100, distance = 1.5 } = {}) {
  const pxPerUnit = (num(size) || 100) / (num(distance) || 1.5);
  return tokenSquares(token, size).some(([px, py]) => pointInTemplate(t, px, py, pxPerUnit));
}

export const AREA_MODES = Object.freeze({
  todos: 'Todos na área (o conjurador também)',
  outros: 'Todos na área, menos o conjurador',
  inimigos: 'Só quem não é aliado do conjurador',
  off: 'Não marcar'
});

/**
 * Filtra os tokens da área pela opção da mesa.
 * `tokens`: [{ id, disposition }]; `caster`: { id, disposition } (o token do conjurador, se houver).
 */
export function areaFilter(tokens = [], caster = null, mode = 'todos') {
  if (mode === 'off') return [];
  return tokens.filter(t => {
    if (caster && t.id === caster.id) return mode === 'todos';
    if (mode === 'inimigos' && caster && Number.isFinite(Number(caster.disposition))) return Number(t.disposition) !== Number(caster.disposition);
    return true;
  });
}

/* ---------- conjurações ativas ---------- */

/** Unidades de duração do sistema (system.duracao.units) → o que o Toolkit acompanha. */
export const DURATION_UNITS = Object.freeze({
  inst: null, perm: null, scene: 'cena', sust: 'sustentada', turn: 'turno', round: 'rodada',
  minute: 'minuto', hour: 'hora', day: 'dia', month: 'mês'
});
const SECONDS = { minute: 60, hour: 3600, day: 86400, month: 2592000 };

/** A duração do item precisa de acompanhamento? */
export const tracksDuration = units => !!DURATION_UNITS[units];

/**
 * Registro de uma conjuração.
 * @param {object} o  id, item { id, name, img }, duracao (system.duracao), now { combate, rodada, turno, cena, tempo }, targets [uuid]
 */
export function castingRecord({ id, item = {}, duracao = {}, now = {}, targets = [], message = '', cost = 0 } = {}) {
  const units = duracao?.units ?? '';
  if (!id || !tracksDuration(units)) return null;
  return {
    id: String(id), item: item.id ?? '', name: item.name ?? '', img: item.img ?? '', units,
    value: Math.max(1, Math.floor(num(duracao?.value) || 1)), sustained: units === 'sust',
    start: { combate: now.combate ?? null, rodada: num(now.rodada), turno: num(now.turno), cena: num(now.cena) || 1, tempo: num(now.tempo) },
    targets: [...new Set(targets ?? [])].filter(Boolean), message: message || '', cost: num(cost), paidRound: num(now.rodada)
  };
}

/**
 * A conjuração já acabou pela duração? (sustentada só acaba por quem lançou, por não pagar ou no fim da cena).
 * `now`: { combate, rodada, turno, cena, tempo }.
 */
export function castingExpired(c, now = {}) {
  if (!c) return true;
  const s = c.start ?? {};
  switch (c.units) {
    case 'sust': return false;
    case 'scene': return num(now.cena) > num(s.cena);
    case 'round':
    case 'turn': {
      if (!s.combate) return num(now.cena) > num(s.cena);              // fora de combate: até o fim da cena
      if (now.combate !== s.combate) return true;                      // o combate acabou
      const end = num(s.rodada) + num(c.value);
      if (num(now.rodada) !== end) return num(now.rodada) > end;
      return num(now.turno) >= num(s.turno);
    }
    default: {
      const secs = SECONDS[c.units];
      if (!secs) return false;
      return num(now.tempo) >= num(s.tempo) + secs * num(c.value);
    }
  }
}

/** Texto curto da duração ("sustentada", "3 rodadas", "cena", "1 dia"). */
export function castingDurationText(c) {
  if (!c) return '';
  if (c.units === 'sust') return 'sustentada';
  if (c.units === 'scene') return 'até o fim da cena';
  const n = num(c.value) || 1;
  const words = { turn: ['turno', 'turnos'], round: ['rodada', 'rodadas'], minute: ['minuto', 'minutos'], hour: ['hora', 'horas'], day: ['dia', 'dias'], month: ['mês', 'meses'] }[c.units];
  return words ? `${n} ${n === 1 ? words[0] : words[1]}` : '';
}

/** Lista guardada na ficha (objeto id → registro) em ordem de início. */
export function castingList(stored = {}) {
  return Object.values(stored ?? {}).filter(c => c && c.id).sort((a, b) => num(a.start?.tempo) - num(b.start?.tempo) || num(a.start?.rodada) - num(b.start?.rodada));
}

/**
 * Só uma magia sustentada por vez: ao começar a sustentar `newId`, as outras magias sustentadas da lista acabam.
 * (Habilidades sustentadas, que não são conjurações, ficam de fora: dá para ter várias.)
 */
export const sustainedToReplace = (stored = {}, newId = '') => (Array.isArray(stored) ? stored : castingList(stored))
  .filter(c => c?.sustained && c.id !== newId);

/* ---------- cartão de sustentar ---------- */

/** Cartão do início do turno: { actor, name, combat, round, turn, items: [{ id, name, kind: casting|effect, state }] }. */
export function normalizeSustain(raw = {}) {
  const items = (raw.items ?? []).filter(i => i && i.id).map(i => ({
    id: String(i.id), name: String(i.name ?? ''), kind: i.kind === 'effect' ? 'effect' : 'casting',
    state: ['paid', 'ended', 'lapsed'].includes(i.state) ? i.state : 'pending', by: i.by ?? ''
  }));
  return { actor: raw.actor ?? '', name: raw.name ?? '', combat: raw.combat ?? null, round: num(raw.round), turn: num(raw.turn), items, closed: !!raw.closed };
}

export function withSustainState(card, id, state, by = '') {
  const c = normalizeSustain(card);
  return { ...c, items: c.items.map(i => (i.id === id && i.state === 'pending' ? { ...i, state, by } : i)) };
}

export const pendingSustain = card => normalizeSustain(card).items.filter(i => i.state === 'pending');

export const SUSTAIN_MODES = Object.freeze({
  cartao: 'Cartão no início do turno; sem pagar até o fim do turno, a magia acaba',
  lembrete: 'Cartão no início do turno, sem encerrar sozinho',
  off: 'Desligado (só o aviso "Sustentar Magia" do sistema)'
});
