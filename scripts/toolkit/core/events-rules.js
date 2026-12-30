/**
 * Regras puras da camada de eventos (Fase 0): classificar uma mensagem de rolagem, decidir o que uma troca de turno
 * dispara, contar dias que passaram e controlar usos "1 vez por cena/dia/rodada". Sem Foundry: testável em Node.
 * Os ganchos que usam estas regras estão em core/events.js.
 */

/** Nomes dos eventos (todos com o prefixo `t20Toolkit.`). Quem escreve documentos é o cliente marcado com `writer`. */
export const EVENTS = Object.freeze({
  roll: 'Uma mensagem de rolagem ou de item chegou ao chat (todos os clientes). writer = autor da mensagem.',
  turnStart: 'Começou o turno de um combatente (todos os clientes). writer = mestre ativo.',
  turnEnd: 'Terminou o turno de um combatente (todos os clientes). writer = mestre ativo.',
  roundStart: 'Começou uma rodada nova (todos os clientes). writer = mestre ativo.',
  combatEnd: 'O combate foi apagado (todos os clientes). writer = mestre ativo.',
  sceneEnd: 'A cena terminou: botão "Terminar Cena" do sistema ou eventos.encerrarCena() (todos os clientes). writer = mestre ativo.',
  dayPass: 'O relógio do mundo virou um ou mais dias (todos os clientes). writer = mestre ativo.',
  rest: 'Um personagem descansou pelo descanso do sistema (cliente que descansou). writer = esse cliente.',
  preUseItem: 'Antes de usar um item (Hooks.call: devolver false cancela). Só no cliente que usa.'
});

export const HOOK_PREFIX = 't20Toolkit.';
export const hookName = name => `${HOOK_PREFIX}${name}`;

/** Emissor de eventos do Toolkit: um ouvinte com erro vai para `log` e não para quem emitiu. */
export const emitter = log => (name, data) => {
  try { Hooks.callAll(hookName(name), Object.freeze({ event: name, at: Date.now(), ...data })); } catch (error) { log(error); }
};

/** Perícias de resistência do sistema (system.pericias). */
export const SAVE_KEYS = Object.freeze(['fort', 'refl', 'vont']);

/** Condição de descanso do sistema (rest-config.mjs: Ruim 0,5, Normal 1, Confortável 2, Luxuoso 3). */
export function restCondition(modificador) {
  const m = Number(modificador);
  if (m === 0.5) return 'ruim';
  if (m === 2) return 'confortavel';
  if (m === 3) return 'luxuosa';
  return m === 1 || !Number.isFinite(m) ? 'normal' : 'outra';
}

/**
 * Lê os dados de um d20 já rolado, no formato de `Roll#toJSON()` ou de um Roll vivo.
 * Devolve { natural, critical, fumble } ou null se não houver d20.
 */
export function d20Info(roll) {
  const dice = roll?.dice ?? roll?.terms?.filter?.(t => t?.faces) ?? [];
  const die = dice.find?.(d => Number(d?.faces) === 20);
  if (!die) return null;
  const kept = (die.results ?? []).filter(r => r.active !== false && r.discarded !== true).map(r => Number(r.result));
  if (!kept.length) return null;
  const natural = Math.max(...kept);
  const margin = Number(die.options?.critical) || 20;
  const fumbleAt = Number(die.options?.fumble) || 1;
  return { natural, critical: natural >= margin, fumble: natural <= fumbleAt };
}

const PRIORITY = ['ataque', 'resistencia', 'pericia', 'atributo', 'dano', 'magia', 'poder', 'item'];

/**
 * Classifica uma mensagem do chat.
 * @param {object} m
 * @param {object} [m.t20]      flags.tormenta20 da mensagem
 * @param {object} [m.tk]       flags do Toolkit na mensagem ({ roll: { kind, key }, targets })
 * @param {Array}  [m.rolls]    rolagens da mensagem (Roll ou JSON): options.type = attack | damage
 * @param {string} [m.itemType] tipo do item do cartão (magia, poder, arma...)
 * @returns {null | { kind, kinds, key, total, attack, damage, targets }} null quando não é rolagem nem item
 */
export function classifyMessage({ t20 = {}, tk = {}, rolls = [], itemType = null } = {}) {
  const kinds = new Set();
  let key = null;
  const stamped = tk?.roll ?? null;
  if (stamped?.kind === 'pericia') {
    key = stamped.key ?? null;
    kinds.add(SAVE_KEYS.includes(key) ? 'resistencia' : 'pericia');
  } else if (stamped?.kind === 'atributo') {
    key = stamped.key ?? null;
    kinds.add('atributo');
  } else if (t20?.roll?.type === 'ability') {
    key = t20.roll.key ?? null;
    kinds.add('atributo');
  }
  const isItemCard = !!t20?.itemData;
  if (isItemCard) {
    if (itemType === 'magia') kinds.add('magia');
    else if (itemType === 'poder') kinds.add('poder');
    else kinds.add('item');
  }
  // Cartão de perícia/atributo do ator (flags tormenta20.rollTotal, sem item): o sistema também marca esse d20 com
  // options.type = "attack", então ali "attack" não quer dizer ataque.
  const isTestCard = !isItemCard && (Number.isFinite(Number(t20?.rollTotal)) || kinds.has('pericia') || kinds.has('resistencia') || kinds.has('atributo'));
  if (isTestCard && !kinds.size) kinds.add('pericia');
  let attack = null, damage = null;
  for (const roll of rolls ?? []) {
    const type = roll?.options?.type;
    const total = Number(roll?.total);
    if (type === 'attack' && !attack && !isTestCard) {
      kinds.add('ataque');
      attack = { total: Number.isFinite(total) ? total : null, ...(d20Info(roll) ?? { natural: null, critical: false, fumble: false }) };
    } else if (type === 'damage') {
      kinds.add('dano');
      damage ??= { total: 0, rolls: 0 };
      if (Number.isFinite(total)) damage.total += total;
      damage.rolls += 1;
    }
  }
  if (!kinds.size && !(rolls?.length)) return null;
  if (!kinds.size) kinds.add('outro');
  const ordered = [...kinds].sort((a, b) => (PRIORITY.indexOf(a) + 1 || 99) - (PRIORITY.indexOf(b) + 1 || 99));
  const first = Number(rolls?.[0]?.total);
  const test = ['pericia', 'resistencia', 'atributo'].includes(ordered[0]) ? (d20Info(rolls?.[0]) ?? null) : null;
  return {
    kind: ordered[0], kinds: ordered, key,
    total: Number.isFinite(Number(t20?.rollTotal)) ? Number(t20.rollTotal) : Number.isFinite(first) ? first : null,
    attack, damage, test,
    targets: Array.isArray(tk?.targets) ? [...tk.targets] : []
  };
}

/**
 * Cartão "Cena Finalizada" do botão Terminar Cena do sistema (apps/time-segment.mjs) ou do Toolkit.
 * O sistema não marca a mensagem; reconhecemos pelo ícone e pelo título que ele escreve.
 */
export function isSceneEndContent(content) {
  const s = String(content ?? '');
  return s.includes('fa-clapperboard') && /Cena Finalizada/i.test(s);
}

/**
 * O que uma troca de turno dispara. `prior` e `current` vêm de `combatTurnChange` (V13): { round, turn, combatantId }.
 * Só vale para a frente: voltar um turno (o mestre desfazendo) não dispara nada.
 */
export function turnTransition(prior, current) {
  const pr = Number(prior?.round) || 0, pt = Number(prior?.turn) || 0;
  const cr = Number(current?.round) || 0, ct = Number(current?.turn) || 0;
  const forward = cr > pr || (cr === pr && ct > pt) || (cr === pr && ct === pt && !!current?.combatantId && current.combatantId !== prior?.combatantId);
  if (!forward || cr < 1) return { forward: false, endPrior: false, newRound: false, startCurrent: false };
  return {
    forward: true,
    endPrior: pr >= 1 && !!prior?.combatantId,
    newRound: cr > pr,
    startCurrent: !!current?.combatantId
  };
}

/** Índice do dia no relógio do mundo. */
export const dayIndex = (worldTime, secondsPerDay = 86400) => Math.floor((Number(worldTime) || 0) / (Number(secondsPerDay) || 86400));

/** Quantos dias o relógio virou entre dois instantes (negativo quando volta). */
export const daysCrossed = (before, after, secondsPerDay = 86400) => dayIndex(after, secondsPerDay) - dayIndex(before, secondsPerDay);

/**
 * Chave do período em curso. `clock` = { cena, dia, combate, rodada }.
 * Fora de combate, "por rodada" vale como "por cena" (não há rodada para zerar).
 */
export function periodKey(per, clock = {}) {
  if (per === 'dia') return `d${Number(clock.dia) || 0}`;
  if (per === 'rodada' && clock.combate) return `r${clock.combate}:${Number(clock.rodada) || 0}`;
  if (per === 'cena' || per === 'rodada') return `c${Number(clock.cena) || 1}`;
  throw new Error(`Período desconhecido: ${per} (use cena, dia ou rodada).`);
}

/** Usos já gastos no período (o contador zera quando a chave do período muda). */
export const usedIn = (stored, period) => (stored && stored.p === period ? Math.max(0, Number(stored.n) || 0) : 0);

/**
 * Gasta `amount` usos num período com limite `max`. Devolve { ok, used, left, next } — `next` é o valor a gravar
 * (null quando não gastou).
 */
export function spendUse(stored, period, { max = 1, amount = 1 } = {}) {
  const used = usedIn(stored, period);
  const limit = Math.max(0, Number(max) || 0);
  const n = Math.max(1, Number(amount) || 1);
  if (used + n > limit) return { ok: false, used, left: Math.max(0, limit - used), next: null };
  return { ok: true, used: used + n, left: limit - used - n, next: { p: period, n: used + n } };
}
