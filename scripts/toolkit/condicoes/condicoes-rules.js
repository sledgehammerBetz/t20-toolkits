/**
 * Condições (Fase 2 do roadmap de automações) — regras puras, testáveis em Node.
 *
 * O sistema Tormenta20 1.5.015 já cuida de boa parte das condições (conditions/conditions.mjs): penalidades em
 * `changes`, condições que implicam outras (`flags.tormenta20.childEffect`), versões mais fortes que suprimem as
 * fracas (`stack`), imunidade por condição ou categoria (`system.tracos.ic`) e o rótulo "até o fim da cena"
 * (`durationScene`). No início do turno ele rola o dano de Em Chamas (1d6[fogo]) e de Sangrando (1d6[perda]) e
 * lembra de sustentar magia (combat.mjs), mas não aplica nada, não pede teste e não tira a condição.
 *
 * O Toolkit completa, sem rolar de novo o que o sistema já rolou:
 * 1. Tabela das condições com o que acontece no turno (TURN_RULES).
 * 2. Duração em rodadas, turnos, cena, dia ou tempo do relógio, que acaba sozinha.
 * 3. Efeito no início do turno: aplicar o dano rolado pelo sistema, pedir o teste para sair, rolar a tabela do Confuso.
 * 4. Imunidade temporária ("imune por um dia", "uma vez por cena").
 *
 * Ganchos e documentos em condicoes/condicoes-actions.js.
 */
import { periodKey } from '../core/events-rules.js';

export const BOOK = 'JdA, Apêndice: Condições';

/** As 38 condições do sistema 1.5.015 (ids de CONFIG.statusEffects / conditions.mjs). */
export const SYSTEM_CONDITIONS = Object.freeze([
  'abalado', 'agarrado', 'alquebrado', 'apavorado', 'atordoado', 'caido', 'cego', 'confuso', 'debilitado',
  'desprevenido', 'doente', 'emchamas', 'enfeiticado', 'enjoado', 'enredado', 'envenenado', 'esmorecido', 'exausto',
  'fascinado', 'fatigado', 'fraco', 'frustrado', 'imovel', 'inconsciente', 'indefeso', 'invisivel', 'lento', 'morto',
  'ofuscado', 'paralisado', 'pasmo', 'petrificado', 'sangrando', 'sustentando', 'surdo', 'surpreendido', 'vulneravel',
  'sobrecarregado'
]);

/**
 * O que acontece no início do turno de quem tem a condição.
 * - `systemRoll`: o sistema já rola essa fórmula (change "dano") no início do turno; o Toolkit aplica essa rolagem.
 * - `test`: teste para sair (falhou: sofre o `systemRoll`; passou: a condição acaba).
 * - `stabilize`: teste que outra criatura faz para tirar a condição (Sangrando: Cura CD 15).
 * - `endAction`: ação que encerra a condição (botão no cartão).
 * - `table`: tabela rolada pelo Toolkit (o sistema não rola).
 * Textos resumidos do livro (conferidos com o texto de Em Chamas, Sangrando, Confuso e 0 PV).
 */
export const TURN_RULES = Object.freeze({
  emchamas: Object.freeze({
    name: 'Em Chamas',
    systemRoll: '1d6[fogo]',
    endAction: 'Apagar o fogo (ação padrão)',
    endText: 'Apagou o fogo: a condição acabou.',
    text: 'No início de cada turno sofre 1d6 de dano de fogo. Uma ação padrão apaga o fogo com as mãos; imersão em água também apaga.'
  }),
  // Dragão Brasil #219 (regra opcional; condicoes-db.js)
  eletrificado: Object.freeze({
    name: 'Eletrificado',
    systemRoll: '1d6[eletricidade]',
    endAction: 'Descarregar (ação padrão)',
    endText: 'Descarregou a eletricidade: a condição acabou.',
    text: 'No início de cada turno sofre 1d6 de dano de eletricidade. Uma ação padrão descarrega, tocando metal ou chão de terra.'
  }),
  sangrando: Object.freeze({
    name: 'Sangrando',
    systemRoll: '1d6[perda]',
    test: Object.freeze({ kind: 'atributo', key: 'con', label: 'Constituição', cd: 15 }),
    stabilize: Object.freeze({ kind: 'pericia', key: 'cura', label: 'Cura', cd: 15 }),
    text: 'No início do turno faz um teste de Constituição (CD 15). Falhou: perde 1d6 PV e continua sangrando. Passou: a condição termina (com 0 PV ou menos, estabiliza até perder mais PV). Um teste de Cura (CD 15) de outra criatura, ou qualquer cura de 1 PV ou mais a 0 PV ou menos, também estabiliza.'
  }),
  confuso: Object.freeze({
    name: 'Confuso',
    table: '1d6',
    text: 'No início do turno rola 1d6: 1) move-se numa direção sorteada (1d8); 2–3) não age, balbucia; 4–5) ataca a criatura mais próxima; 6) a condição termina.'
  })
});

/** Condições do ator que têm efeito no início do turno (na ordem da tabela). */
export const turnConditions = statuses => {
  const set = statuses instanceof Set ? statuses : new Set(Array.isArray(statuses) ? statuses : []);
  return Object.keys(TURN_RULES).filter(id => set.has(id));
};

/** Resultado do 1d6 do Confuso. */
export function confusedResult(n) {
  const r = Math.floor(Number(n));
  if (r === 1) return { roll: r, text: 'Move-se numa direção sorteada (1d8).', direction: true, ends: false };
  if (r === 2 || r === 3) return { roll: r, text: 'Não age: fica balbuciando.', ends: false };
  if (r === 4 || r === 5) return { roll: r, text: 'Ataca a criatura mais próxima com a arma que empunha (sozinho, ataca a si mesmo: role só o dano).', ends: false };
  if (r === 6) return { roll: r, text: 'A condição termina: age normalmente.', ends: true };
  return { roll: null, text: 'Resultado fora da tabela.', ends: false };
}

/** Direção do 1d8 (1 = norte, no sentido horário). */
export const DIRECTIONS = Object.freeze(['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste']);
export const direction = n => DIRECTIONS[(Math.floor(Number(n)) - 1 + 80) % 8] ?? null;

/** Teste para sair: passou? 20 natural passa e 1 natural falha (JdA, Testes). */
export function turnTestPassed(total, cd, natural = null) {
  if (Number(natural) === 20) return true;
  if (Number(natural) === 1) return false;
  return Number(total) >= Number(cd);
}

/* ---------- duração ---------- */

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Segundos por unidade de tempo do relógio (rodada de 6 segundos, JdA). */
export const SECONDS = Object.freeze({ rodada: 6, minuto: 60, hora: 3600, dia: 86400 });

/**
 * Lê uma duração escrita ("1 rodada", "1d4 rodadas", "cena", "sustentada", "1 dia", "até o fim do seu próximo
 * turno", "10 minutos"). Devolve um objeto de duração ou null quando não reconhece:
 * { type: 'rodadas', n } | { type: 'rodadas', formula } | { type: 'turno', at: 'start'|'end' } | { type: 'cena' }
 * | { type: 'dia', n } | { type: 'segundos', n } | { type: 'sustentada' } | { type: 'instantanea' } | { type: 'permanente' }
 */
export function parseDuration(text) {
  const f = fold(text);
  if (!f) return null;
  if (/^instant/.test(f)) return { type: 'instantanea' };
  if (/^permanente|^indefinid/.test(f)) return { type: 'permanente' };
  if (/sustentad/.test(f)) return { type: 'sustentada' };
  const turn = f.match(/(inicio|fim|final)\s+d[oe]\s+(?:seu\s+|sua\s+)?proximo\s+turno/);
  if (turn) return { type: 'turno', at: turn[1] === 'inicio' ? 'start' : 'end' };
  if (/\bcena\b/.test(f)) return { type: 'cena' };
  const m = f.match(/^(\d+d\d+(?:\s*[+-]\s*\d+)?|\d+)\s*(rodadas?|turnos?|minutos?|horas?|dias?|semanas?)\b/);
  if (!m) return null;
  const amount = m[1].replace(/\s+/g, '');
  const unit = m[2];
  const isFormula = /d/.test(amount);
  const n = isFormula ? null : Math.max(1, Number(amount));
  if (/^(rodada|turno)/.test(unit)) return isFormula ? { type: 'rodadas', formula: amount } : { type: 'rodadas', n };
  if (/^dia/.test(unit)) return isFormula ? { type: 'dia', formula: amount } : { type: 'dia', n };
  if (/^semana/.test(unit)) return isFormula ? { type: 'dia', formula: `(${amount})*7` } : { type: 'dia', n: n * 7 };
  const per = /^minuto/.test(unit) ? SECONDS.minuto : SECONDS.hora;
  return isFormula ? { type: 'segundos', formula: amount, per } : { type: 'segundos', n: n * per };
}

/**
 * A duração do Foundry de um efeito já acabou?
 * `d` = effect.duration ({ combat, rounds, turns, startRound, startTurn, seconds, startTime });
 * `now` = { combat (id), round, turn, worldTime }.
 * Ignora o "999 rodadas" que o sistema põe nas condições (quer dizer: sem duração) e os efeitos sem início marcado.
 */
export function durationExpired(d = {}, now = {}) {
  const rounds = Number(d?.rounds) || 0, turns = Number(d?.turns) || 0;
  if ((rounds || turns) && rounds < 999) {
    if (!d.combat || d.startRound == null) return false;
    if (!now.combat || now.combat !== d.combat) return false;
    const sr = Number(d.startRound) || 0, st = Number(d.startTurn) || 0;
    const r = Number(now.round) || 0, t = Number(now.turn) || 0;
    // Acaba no começo do turno em que completou: N rodadas depois, na mesma posição da ordem (mais `turns` turnos).
    if (r !== sr + rounds) return r > sr + rounds;
    return t >= st + turns;
  }
  const seconds = Number(d?.seconds) || 0;
  if (seconds > 0 && d.startTime != null && Number.isFinite(Number(now.worldTime))) return Number(now.worldTime) >= Number(d.startTime) + seconds;
  return false;
}

/** Dados de duração para criar um efeito com `parsed` (de parseDuration ou { type, n }). `roll(formula)` = total. */
export function durationData(parsed, now = {}, roll = null) {
  if (!parsed) return { duration: {}, scene: false, dia: null, turn: null };
  const n = parsed.formula && typeof roll === 'function' ? Math.max(1, Number(roll(parsed.formula)) * (parsed.per ?? 1)) : parsed.n;
  if (parsed.type === 'cena' || parsed.type === 'sustentada') return { duration: {}, scene: true, dia: null, turn: null };
  if (parsed.type === 'turno') return { duration: {}, scene: !now.combat, dia: null, turn: parsed.at ?? 'end' };
  if (parsed.type === 'rodadas') {
    if (now.combat) return { duration: { rounds: n, turns: 0, combat: now.combat, startRound: Number(now.round) || 0, startTurn: Number(now.turn) || 0 }, scene: false, dia: null, turn: null };
    // Fora de combate a rodada é de 6 segundos no relógio do mundo.
    return { duration: { seconds: n * SECONDS.rodada, startTime: Number(now.worldTime) || 0 }, scene: false, dia: null, turn: null };
  }
  if (parsed.type === 'dia') return { duration: {}, scene: false, dia: (Number(now.dia) || 0) + (Number(n) || 1), turn: null };
  if (parsed.type === 'segundos') return { duration: { seconds: n, startTime: Number(now.worldTime) || 0 }, scene: false, dia: null, turn: null };
  return { duration: {}, scene: false, dia: null, turn: null };
}

/** Efeito com fim marcado por dia (flag `expiraDia` do Toolkit) já acabou? */
export const dayExpired = (until, dia) => Number.isFinite(Number(until)) && until !== null && Number(dia) >= Number(until);

/* ---------- imunidade ---------- */

/** Imune pelo sistema: a condição ou a categoria dela em `system.tracos.ic.value`. */
export function systemImmune(ic, id, category = null) {
  const list = ic instanceof Set ? ic : new Set(Array.isArray(ic) ? ic : []);
  return list.has(id) || (!!category && list.has(category));
}

/**
 * Imunidade temporária guardada no ator: { [chave]: { per: 'cena'|'dia'|'rodada', p: chave do período } }.
 * Vale enquanto o período for o mesmo (a cena seguinte ou o dia seguinte zeram).
 */
export function immuneNow(stored, clock = {}) {
  if (!stored?.per || !stored?.p) return false;
  try { return periodKey(stored.per, clock) === stored.p; } catch { return false; }
}

export const immunityEntry = (per, clock = {}) => ({ per, p: periodKey(per, clock) });

/* ---------- cartão do turno ---------- */

/** Estado limpo do cartão do início do turno (flags.t20-toolkit.condTurn). */
export function normalizeTurnCard(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const items = [];
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!TURN_RULES[it?.id] || items.some(x => x.id === it.id)) continue;
    items.push({
      id: it.id,
      done: typeof it.done === 'string' ? it.done : null,
      result: it.result && typeof it.result === 'object' ? { ...it.result } : null
    });
  }
  return {
    actor: typeof r.actor === 'string' ? r.actor : '',
    name: typeof r.name === 'string' ? r.name : '?',
    combat: typeof r.combat === 'string' ? r.combat : null,
    round: Number(r.round) || 0,
    turn: Number(r.turn) || 0,
    at: Number(r.at) || 0,
    items
  };
}

/** Marca um item do cartão como resolvido (`done`: dano, apagou, passou, falhou, acabou, nada). */
export function withTurnDone(card, id, done, result = null) {
  const c = normalizeTurnCard(card);
  const it = c.items.find(x => x.id === id);
  if (!it) throw new Error(`Condição fora do cartão: ${id}.`);
  if (it.done) throw new Error('Essa condição já foi resolvida neste turno.');
  it.done = done;
  if (result) it.result = { ...result };
  return c;
}

/** Ganchos desta fase (prefixo t20Toolkit.). */
export const CONDITION_EVENTS = Object.freeze({
  conditionApplied: 'Uma condição foi aplicada pelo Toolkit (cliente que gravou).',
  conditionRemoved: 'Uma condição saiu pelo Toolkit: teste, ação, tabela ou duração (cliente que gravou).',
  conditionTurn: 'O cartão de início de turno de condições foi posto (mestre ativo).',
  effectsExpired: 'Efeitos acabaram pela duração (mestre ativo).'
});
