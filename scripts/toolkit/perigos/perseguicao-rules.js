/**
 * Perseguições — regras puras (JdA p. 273–275 e Atletismo, p. 116). Distâncias em quadrados de 1,5 m.
 * Cada participante corre com Atletismo (±2 para cada 1,5 m de deslocamento acima ou abaixo de 9 m).
 */
export const SQUARE = 1.5;

/** Tabela 6-5: eventos de perseguições. `attr`: teste de atributo; `skill`: perícia. */
export const CHASE_EVENTS = Object.freeze([
  [6, null],
  [8, { type: 'obstaculo', attr: 'for', label: 'Força', cd: 15, text: 'Pilha de caixotes bloqueia o caminho.' }],
  [10, { type: 'obstaculo', skill: 'acro', label: 'Acrobacia', cd: 20, text: 'Frutas caídas deixam o piso escorregadio.' }],
  [12, { type: 'obstaculo', skill: 'refl', label: 'Reflexos', cd: 20, text: 'Barris rolam pela rua.' }],
  [14, { type: 'obstaculo', skill: 'inti', label: 'Intimidação', cd: 20, text: 'Multidão impede a passagem.' }],
  [16, { type: 'atalho', skill: 'ades', label: 'Adestramento', cd: 20, text: 'Carroça na qual se pode tentar subir.' }],
  [18, { type: 'atalho', attr: 'for', label: 'Força', cd: 15, text: 'Caminho mais curto, mas bloqueado.' }],
  [20, { type: 'atalho', skill: 'perc', label: 'Percepção', cd: 20, text: 'Ruelas labirínticas, nas quais se pode cortar caminho ou se perder.' }]
].map(e => Object.freeze(e)));

export const chaseEvent = d20 => CHASE_EVENTS.find(([max]) => d20 <= max)?.[1] ?? null;

/** Modificador de Atletismo para correr com `meters` de deslocamento. */
export const runModifier = meters => Math.trunc(((Number(meters) || 9) - 9) / SQUARE) * 2;

/** Quadrados andados na rodada. `event`: { type, passed } ou null (sem evento, ou não tentou o atalho). */
export function chaseMove(total, event = null) {
  const base = Math.max(0, Math.floor(Number(total) || 0));
  if (!event) return base;
  if (event.passed) return event.type === 'atalho' ? base * 2 : base;
  return Math.floor(base / 2);
}

/** Rodada em que começa o teste de fôlego: depois de 1 + Constituição (mínimo 1). */
export const needsBreath = (round, con) => round > Math.max(1, 1 + (Number(con) || 0));

export const toSquares = meters => Math.max(0, Math.round((Number(meters) || 0) / SQUARE));
export const metersText = squares => `${(squares * SQUARE).toLocaleString('pt-BR')} m`;

/**
 * Estado depois da rodada: quem foi alcançado, quem escapou e se acabou. `goal` e `gap` em quadrados (0 = sem).
 * Fugitivo alcançado, a salvo ou fora não corre mais; sem perseguidores de pé, os fugitivos escapam.
 */
export function settleChase(chase) {
  const parts = chase.parts.map(p => ({ ...p }));
  const hunters = parts.filter(p => p.side === 'persegue' && !p.out);
  for (const p of parts.filter(x => x.side === 'foge' && !x.out)) {
    const lead = Math.max(-Infinity, ...hunters.map(h => h.dist));
    if (hunters.some(h => h.dist > p.dist)) p.out = 'alcançado';
    else if (!hunters.length || (chase.goal && p.dist >= chase.goal) || (chase.gap && p.dist - lead >= chase.gap)) p.out = 'escapou';
  }
  return { ...chase, parts, ended: !parts.some(p => p.side === 'foge' && !p.out) };
}
