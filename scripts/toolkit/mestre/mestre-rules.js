/**
 * Ferramentas do Mestre (Fase 4 do roadmap de automações) — regras puras, sem Foundry.
 *
 * - Fila de pedidos: o que o jogador pede ao mestre (gmCall) quando nenhum mestre está conectado fica guardado na
 *   ficha de usuário dele e roda quando o mestre entrar.
 * - Registro do combate: dano sofrido e causado, curas, PM gastos e quedas por personagem.
 * - Histórico de aplicações: as últimas mudanças de PV, PM e efeitos, agrupadas por clique, para o Desfazer geral.
 * - Painel: linhas das criaturas da cena, filtros e o lote (dano, metade, cura, PM).
 */

/** Ganchos t20Toolkit.* desta fase. */
export const MESTRE_EVENTS = Object.freeze({
  queueAdded: 'um pedido ao mestre ficou na fila porque nenhum mestre estava conectado (cliente do jogador)',
  queueRun: 'o mestre executou ou recusou um pedido da fila (mestre ativo)',
  batchApplied: 'o mestre aplicou dano, cura, PM ou condição em lote pelo Painel do Mestre',
  combatSummary: 'fim do combate: resumo de dano, curas, PM e quedas por personagem (mestre ativo)',
  undone: 'o Desfazer geral desfez uma aplicação (PV, PM ou efeitos)',
  poolChanged: 'os PV ou PM de uma ficha mudaram (mestre ativo): diff, before, after, userId, undo (veio do Desfazer), reaction (veio de uma reação)'
});

/**
 * Ações do mestre que podem esperar na fila: gravam resultado em cartão, mexem no estoque ou aplicam dano pedido
 * pelo jogador. Ações que precisam de resposta na hora (gastar uso, conferir PM) ficam de fora.
 */
export const QUEUE_ACTIONS = Object.freeze({
  'grupo.stash': 'Estoque do grupo',
  'grupo.transfer': 'Entregar item ou dinheiro',
  'grupo.split': 'Dividir o dinheiro do estoque',
  'grupo.offer': 'Responder a uma entrega',
  'grupo.testResult': 'Resultado de teste pedido',
  'testes.resultado': 'Resultado de resistência',
  'testes.oposto': 'Resultado de teste oposto',
  'condicoes.turno': 'Teste de condição no turno',
  'ataques.aplicar': 'Aplicar dano de ataque',
  'magias.efeitos': 'Efeitos de magia nos alvos',
  'bases.op': 'Bases',
  'negocios.op': 'Negócios',
  'dominios.op': 'Domínios'
});

export const QUEUE_MODES = Object.freeze({ perguntar: 'O mestre confere e executa', auto: 'Executar sozinho quando o mestre entrar', off: 'Desligada (pedido sem mestre dá erro)' });
export const QUEUE_LIMIT = 30;
const extraQueue = new Map();
/** Outro módulo (ou um teste) libera uma ação dele para a fila. */
export function allowQueue(action, label = action) { extraQueue.set(String(action), String(label)); }
export const queueable = action => Object.hasOwn(QUEUE_ACTIONS, action) || extraQueue.has(action);
export const queueLabel = action => QUEUE_ACTIONS[action] ?? extraQueue.get(action) ?? action;

const text = v => String(v ?? '').trim();
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Fila guardada no usuário: só entradas válidas, mais antigas primeiro. */
export function normalizeQueue(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.filter(e => e && typeof e === 'object' && text(e.id) && queueable(e.action))
    .map(e => ({ id: text(e.id), action: e.action, payload: e.payload && typeof e.payload === 'object' ? e.payload : {}, at: num(e.at), label: text(e.label) || queueLabel(e.action) }))
    .sort((a, b) => a.at - b.at);
}

/** Põe um pedido na fila (no máximo QUEUE_LIMIT; o mais antigo sai). Devolve a fila nova. */
export function enqueue(queue, { id, action, payload = {}, at = Date.now(), label = '' }) {
  if (!queueable(action)) throw new Error(`Este pedido não pode esperar o mestre: ${action}.`);
  const list = normalizeQueue(queue).filter(e => e.id !== id);
  list.push({ id: text(id), action, payload, at: num(at), label: text(label) || queueLabel(action) });
  return list.slice(-QUEUE_LIMIT);
}

export const dequeue = (queue, ids) => {
  const drop = new Set([].concat(ids ?? []));
  return normalizeQueue(queue).filter(e => !drop.has(e.id));
};

/* ---------- registro do combate ---------- */

export const emptyCombatLog = () => ({ rodadas: 0, inicio: 0, atores: {} });

function rowOf(log, key, name) {
  log.atores[key] ??= { nome: name || '?', danoSofrido: 0, danoCausado: 0, cura: 0, pmGasto: 0, pmRecuperado: 0, quedas: 0 };
  if (name) log.atores[key].nome = name;
  return log.atores[key];
}

/** Soma uma mudança de PV/PM (diff de poolDiff: depois − antes; temporários contam como PV/PM). */
export function logPool(log, key, name, diff) {
  const out = structuredClone(log ?? emptyCombatLog());
  const r = rowOf(out, key, name);
  const pv = num(diff?.pv?.value) + num(diff?.pv?.temp);
  const pm = num(diff?.pm?.value) + num(diff?.pm?.temp);
  if (pv < 0) r.danoSofrido += -pv; else r.cura += pv;
  if (pm < 0) r.pmGasto += -pm; else r.pmRecuperado += pm;
  return out;
}

/** Dano causado por quem atacou (cartão de ataque aplicado). */
export function logDealt(log, key, name, amount) {
  const out = structuredClone(log ?? emptyCombatLog());
  const n = num(amount);
  if (n > 0) rowOf(out, key, name).danoCausado += n;
  return out;
}

export function logDown(log, key, name) {
  const out = structuredClone(log ?? emptyCombatLog());
  rowOf(out, key, name).quedas += 1;
  return out;
}

/** Linhas do resumo: só quem teve algo, quem mais causou dano primeiro. */
export function combatRows(log) {
  return Object.entries(log?.atores ?? {})
    .map(([key, r]) => ({ key, ...r }))
    .filter(r => r.danoSofrido || r.danoCausado || r.cura || r.pmGasto || r.pmRecuperado || r.quedas)
    .sort((a, b) => b.danoCausado - a.danoCausado || b.danoSofrido - a.danoSofrido || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function combatTotals(log) {
  const rows = combatRows(log);
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  return { dano: sum('danoSofrido'), cura: sum('cura'), pm: sum('pmGasto'), quedas: sum('quedas'), atores: rows.length };
}

/** Uma linha de texto por personagem, para o cartão do fim do combate. */
export function combatLine(r) {
  const parts = [];
  if (r.danoCausado) parts.push(`causou ${r.danoCausado}`);
  if (r.danoSofrido) parts.push(`sofreu ${r.danoSofrido}`);
  if (r.cura) parts.push(`curou ${r.cura} PV`);
  if (r.pmGasto) parts.push(`gastou ${r.pmGasto} PM`);
  if (r.pmRecuperado) parts.push(`recuperou ${r.pmRecuperado} PM`);
  if (r.quedas) parts.push(`caiu ${r.quedas === 1 ? '1 vez' : `${r.quedas} vezes`}`);
  return parts.join(' · ');
}

/* ---------- histórico de aplicações (Desfazer geral) ---------- */

export const HISTORY_LIMIT = 30;
export const HISTORY_WINDOW = 1500;

/**
 * Junta a operação ao histórico. Operações do mesmo usuário em até `windowMs` da última entram no mesmo grupo
 * (um clique em "Aplicar nos que acertaram" vira um Desfazer só).
 * op: { type: 'pool', actor, name, diff } | { type: 'effectCreated', actor, name, effectId, effectName }
 *   | { type: 'effectDeleted', actor, name, data, effectName }
 */
export function pushHistory(history, op, { user = '', userName = '', at = Date.now(), windowMs = HISTORY_WINDOW, limit = HISTORY_LIMIT, id = null } = {}) {
  const list = (history ?? []).map(g => ({ ...g, ops: [...g.ops] }));
  const last = list.at(-1);
  if (last && !last.done && last.user === user && at - last.last <= windowMs) {
    last.ops.push(op);
    last.last = at;
  } else list.push({ id: id ?? `h${at}${list.length}`, user, userName, at, last: at, ops: [op], done: false });
  return list.slice(-limit);
}

/** Último grupo ainda não desfeito. */
export const lastUndoable = history => [...(history ?? [])].reverse().find(g => !g.done) ?? null;

/** Ordem de desfazer: do último para o primeiro, para tirar um efeito antes de devolver o PV que ele mudou. */
export const undoOrder = group => [...(group?.ops ?? [])].reverse();

/** Texto curto de um grupo: "Goblin −7 PV; Kalmar: Abalado". */
export function historyText(group) {
  const parts = [];
  for (const op of group?.ops ?? []) {
    if (op.type === 'pool') {
      const pv = num(op.diff?.pv?.value) + num(op.diff?.pv?.temp);
      const pm = num(op.diff?.pm?.value) + num(op.diff?.pm?.temp);
      const bits = [pv ? `${pv > 0 ? '+' : '−'}${Math.abs(pv)} PV` : '', pm ? `${pm > 0 ? '+' : '−'}${Math.abs(pm)} PM` : ''].filter(Boolean).join(' ');
      if (bits) parts.push(`${op.name} ${bits}`);
    } else if (op.type === 'effectCreated') parts.push(`${op.name}: +${op.effectName}`);
    else if (op.type === 'effectDeleted') parts.push(`${op.name}: −${op.effectName}`);
  }
  const shown = parts.slice(0, 4).join('; ');
  return parts.length > 4 ? `${shown}; e mais ${parts.length - 4}` : shown;
}

/* ---------- painel ---------- */

export const PANEL_FILTERS = Object.freeze({ todos: 'Todos', personagens: 'Personagens', npcs: 'NPCs', combate: 'No combate' });

/** Filtra as linhas do painel. row: { kind: 'character'|'npc', inCombat }. */
export function filterRows(rows, filter = 'todos') {
  if (filter === 'personagens') return rows.filter(r => r.kind === 'character');
  if (filter === 'npcs') return rows.filter(r => r.kind !== 'character');
  if (filter === 'combate') return rows.filter(r => r.inCombat);
  return rows;
}

/** Tom da barra de PV. */
export function hpTone(value, max) {
  const m = num(max);
  if (m <= 0) return 'ok';
  const p = num(value) / m;
  return p <= 0 ? 'down' : p <= 0.25 ? 'error' : p <= 0.5 ? 'warning' : 'ok';
}

export const BATCH_MODES = Object.freeze({
  dano: { label: 'Dano', mult: 1 },
  metade: { label: 'Metade', mult: 0.5 },
  dobro: { label: 'Dobro', mult: 2 },
  cura: { label: 'Cura', mult: -1 },
  pmMenos: { label: 'Gastar PM', pm: -1 },
  pmMais: { label: 'Recuperar PM', pm: 1 }
});

/**
 * Fórmula para o applyDamageV2 do sistema: "12[fogo]" aplica RD, imunidade e vulnerabilidade daquele tipo.
 * Aceita número ou fórmula de dados ("2d6+3"). Tipo vazio = "dano" (RD geral).
 */
export function damageFormula(value, tipo = '') {
  const v = text(value).replace(/\s+/g, '');
  if (!v) throw new Error('Informe o valor ou a fórmula (ex.: 12 ou 2d6+3).');
  if (!/^[0-9dD+\-*/()]+$/.test(v)) throw new Error(`Fórmula inválida: ${value}.`);
  const t = text(tipo).toLowerCase();
  if (t && !/^[a-z]+$/.test(t)) throw new Error(`Tipo de dano inválido: ${tipo}.`);
  if (!t || t === 'dano') return v;
  return /^\d+(d\d+)?$/i.test(v) ? `${v}[${t}]` : `(${v})[${t}]`;
}

/** Período legível do relógio: "Cena 3 · Dia 12 · Rodada 2". */
export function clockText(c = {}) {
  return [`Cena ${num(c.cena) || 1}`, `Dia ${num(c.dia) + 1}`, c.combate ? `Rodada ${num(c.rodada)}` : ''].filter(Boolean).join(' · ');
}
