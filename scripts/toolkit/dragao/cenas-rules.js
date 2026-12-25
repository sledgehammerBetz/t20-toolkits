/**
 * Cenas da Dragão Brasil e das Jornadas Heroicas em cartão de ações — regras puras.
 * - Arena com firulas (DB #166 p. 66–68): metade dos PM, firula, torcida e finalização.
 * - Wyrt Dimensional (Coração de Rubi p. 58–59): cada carta é uma ação.
 * - Combate naval (Guerra Artoniana p. 135–136).
 * - Acampamento temporário (Duelo de Dragões, Revista T20 #17 p. 9–10).
 * - Zonas de distância (DB #213 p. 66–67) e alinhamento por atitudes (DB #165 p. 41–42).
 * - Montaria selvagem (DB #178 p. 48) e o mercado de Durtras (Revista T20 #14 p. 9).
 */
const o = Object.freeze;
const int = v => Math.floor(Number(v)) || 0;

/* ---------- arena ---------- */

export const ARENA = o({ firula: '1d6', falls: 3, finisher: 2, book: 'Dragão Brasil #166 p. 66' });
export const newArena = parts => ({ round: 1, parts: parts.map(p => ({ ...p, pt: 0, quedas: 0, volta: 0, torcida: null, feriu: false, out: '' })) });
/**
 * Fim da rodada: quem tirou mais na torcida ganha 1 ponto; se estava caído, em vez disso volta já com metade dos PV.
 * Empate no maior: ninguém. Quem caiu na rodada anterior levanta com 1/4. `up`: [{ uuid, part }] a levantar.
 */
export function arenaRound(state) {
  const s = structuredClone(state), alive = s.parts.filter(p => !p.out && p.torcida !== null), top = Math.max(...alive.map(p => p.torcida));
  const won = alive.filter(p => p.torcida === top), lines = [], up = [];
  if (won.length === 1 && won[0].volta) { won[0].volta = 0; up.push({ uuid: won[0].uuid, part: 2 }); lines.push(`A torcida levantou ${won[0].name} (${top}): volta com metade dos PV.`); }
  else if (won.length === 1) { won[0].pt += 1; lines.push(`A torcida é de ${won[0].name} (${top}): 1 ponto.`); }
  else lines.push(won.length ? `Empate na torcida (${top}).` : 'Ninguém chamou a torcida.');
  for (const p of s.parts) Object.assign(p, { torcida: null, feriu: false });
  s.round += 1;
  for (const p of s.parts) if (!p.out && p.volta && p.volta <= s.round) { p.volta = 0; up.push({ uuid: p.uuid, part: 4 }); lines.push(`${p.name} se levanta com 1/4 dos PV.`); }
  return { state: s, lines, up };
}
/** `victim` chegou a 0 PV; `by` (opcional) ganha 1 ponto. A terceira queda elimina. */
export function arenaFall(state, victim, by = '') {
  const s = structuredClone(state), v = s.parts.find(p => p.uuid === victim), k = s.parts.find(p => p.uuid === by && p !== v), lines = [];
  if (!v || v.out || v.volta) return { state: s, lines, out: false };
  v.quedas += 1;
  if (k) k.pt += 1;
  if (v.quedas >= ARENA.falls) v.out = 'eliminado'; else v.volta = s.round + 2;
  lines.push(`${v.name} caiu (${v.quedas}ª queda)${v.out ? ': eliminado' : ': atordoado até o fim da próxima rodada e volta com 1/4 dos PV'}${k ? `. ${k.name} ganha 1 ponto` : ''}.`);
  const left = s.parts.filter(p => !p.out);
  if (left.length === 1) s.ended = `${left[0].name} venceu na arena.`;
  return { state: s, lines, out: !!v.out };
}
export const canFinish = (p, target) => !!p && !p.out && p.pt >= ARENA.finisher && !!target && !target.out && target !== p;

/* ---------- Wyrt Dimensional ---------- */

export const SUITS = o({ paus: 'ação de movimento', copas: 'ação padrão (menos atacar)', espadas: 'atacar', ouros: 'ação completa' });
const FACES = o({ 1: 'Ás', 11: 'Valete', 12: 'Rainha', 13: 'Rei' });
const SPECIAL = o({ 1: 'a ação não conta no limite do turno', 11: 'ou: outra criatura em alcance curto rola de novo um teste', 12: 'ou: uma habilidade sem pagar o custo básico em PM', 13: 'ou: +5 em um teste' });
/** Baralho com 52 cartas e dois coringas; carta = '7-paus' ou 'coringa'. */
export const wyrtDeck = () => [...Object.keys(SUITS).flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 1}-${s}`)), 'coringa', 'coringa'];
export const cardName = c => { if (c === 'coringa') return 'Coringa'; const [n, s] = c.split('-'); return `${FACES[n] ?? n} de ${s}`; };
export const cardUse = c => { if (c === 'coringa') return 'vale como qualquer outra carta'; const [n, s] = c.split('-'); return `${SUITS[s]}${SPECIAL[n] ? `; ${SPECIAL[n]}` : ''}`; };
const value = c => (c === 'coringa' ? 14 : int(c));
/** Tira `n` cartas. `random`: 0 a 1. Baralho vazio volta embaralhado. */
export function drawCards(deck, n, random = Math.random) {
  let left = [...deck];
  const out = [];
  while (out.length < n) { if (!left.length) left = wyrtDeck(); out.push(left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]); }
  return { deck: left, cards: out };
}
export const WYRT = o({ player: 3, boss: 5, book: 'Coração de Rubi p. 58' });
/** Ordem do turno: a maior carta de cada um. */
export const wyrtOrder = hands => Object.entries(hands).filter(([, h]) => h.length).map(([id, h]) => [id, Math.max(...h.map(value))]).sort((a, b) => b[1] - a[1]);

/* ---------- combate naval ---------- */

export const NAVAL = o({ book: 'Guerra Artoniana p. 135', water: o({ calma: o({ label: 'Águas tranquilas', cd: 0 }), agitada: o({ label: 'Águas agitadas', cd: 20 }), tempestade: o({ label: 'Tempestade', cd: 25 }) }), sizes: o({ gra: o(['Grande', '4d6']), eno: o(['Enorme', '8d6']), col: o(['Colossal', '12d6']) }) });
export const shipState = s => (s.pv <= 0 ? 'afundando' : s.pv <= s.max / 2 ? 'avariado' : 'inteiro');
export function hitShip(ship, damage, roll = 0) {
  const s = { ...ship, pv: Math.max(0, Math.min(ship.max, ship.pv - int(damage))) };
  if (s.pv <= 0 && !s.sinks) s.sinks = Math.max(1, int(roll));
  if (s.pv > 0) s.sinks = 0;
  return s;
}

/* ---------- acampamento ---------- */

/** `per`: ganho com o teste na CD 20, mais `more` a cada 10 acima. */
export const CAMP = o([
  o({ id: 'cacar', label: 'Caçar', skills: o(['sobr']), text: n => `alimento para o grupo, com ${n} opção${n > 1 ? 'ões' : ''} de prato (cada herói usa um)` }),
  o({ id: 'barricadas', label: 'Construir barricadas', skills: o(['guer', 'ofic']), text: n => `Defesa +${n + 1} na primeira rodada de combate`, changes: n => [['system.attributes.defesa.bonus', n + 1]] }),
  o({ id: 'feras', label: 'Domesticar feras', skills: o(['ades']), text: n => `${n} parceiro${n > 1 ? 's' : ''} fortão ou guardião iniciante` }),
  o({ id: 'vigia', label: 'Organizar turnos de vigia', skills: o(['perc']), text: n => `Iniciativa +${n + 1}`, changes: n => [['system.pericias.inic.bonus', n + 1]] }),
  o({ id: 'artilharia', label: 'Treinar artilharia', skills: o(['pont']), text: n => `${n} parceiro${n > 1 ? 's' : ''} atirador iniciante` }),
  o({ id: 'infantaria', label: 'Treinar infantaria', skills: o(['luta']), text: n => `${n} parceiro${n > 1 ? 's' : ''} combatente iniciante` })
]);
export const CAMP_COST = 1000, CAMP_DC = 20;
export const campSteps = total => (int(total) < CAMP_DC ? 0 : 1 + Math.floor((int(total) - CAMP_DC) / 10));

/* ---------- zonas ---------- */

export const ZONES = o([[1.5, 'Toque'], [6, 'Próxima'], [9, 'Modesta'], [18, 'Mediana'], [30, 'Considerável'], [60, 'Ampla'], [90, 'Longínqua']].map(([max, label]) => o({ max, label })));
export const zoneOf = meters => ZONES.find(z => (Number(meters) || 0) <= z.max + 0.01)?.label ?? 'Além de tudo';
export const zoneIndex = meters => { const i = ZONES.findIndex(z => (Number(meters) || 0) <= z.max + 0.01); return i < 0 ? ZONES.length : i; };
export const zoneRange = meters => { const z = zoneOf(meters); return meters <= 9 ? `${z} (alcance curto)` : meters <= 30 ? `${z} (alcance médio)` : meters <= 90 ? `${z} (alcance longo)` : z; };
/** Zonas por ação de movimento; correr com Atletismo CD 25 sobe um passo. */
export const zoneSpeed = meters => (meters <= 6 ? o({ label: 'Lenta', zones: 1 }) : meters <= 12 ? o({ label: 'Média', zones: 2 }) : o({ label: 'Rápida', zones: 3 }));

/* ---------- alinhamento ---------- */

export const DEEDS = o({
  leal: o(['etico', 1, 'Leal: cumpriu a palavra, a lei ou a tradição']), caotico: o(['etico', -1, 'Caótica: quebrou regras ou pôs a liberdade acima delas']),
  bondoso: o(['moral', 1, 'Bondosa: ajudou alguém com risco ou custo']), maligno: o(['moral', -1, 'Maligna: feriu ou explorou por ganho'])
});
const clamp = n => Math.max(-3, Math.min(3, int(n)));
export const normalizeAlign = raw => ({ etico: clamp(raw?.etico), moral: clamp(raw?.moral), log: (raw?.log ?? []).map(String).slice(-10) });
export function alignStep(state, deed, why = '') {
  const s = normalizeAlign(state), d = DEEDS[deed];
  if (!d) throw new Error(`Atitude desconhecida: ${deed}.`);
  s[d[0]] = clamp(s[d[0]] + d[1]);
  s.log = [...s.log, `${d[2].split(':')[0]}${why ? `: ${why}` : ''}`].slice(-10);
  return s;
}
/** 'CB (-3, 2)'; ±1 e 0 são neutros. */
export function alignCode(state) {
  const s = normalizeAlign(state), axis = (n, hi, lo) => (n >= 2 ? hi : n <= -2 ? lo : 'N'), a = axis(s.etico, 'L', 'C'), b = axis(s.moral, 'B', 'M');
  return `${a === 'N' && b === 'N' ? 'N' : a + b} (${s.etico}, ${s.moral})`;
}

/* ---------- montaria e mercado ---------- */

/** Treinar uma montaria selvagem: CD 15 + ND, +2 por sucesso seguido, ND + 5 sucessos. */
export const MOUNT = o({ skill: -2, pm: -1, book: 'Dragão Brasil #178 p. 48' });
export const mountState = (nd, raw = {}) => ({ nd: Math.max(0, int(nd)), wins: int(raw.wins), streak: int(raw.streak), days: int(raw.days) });
export const mountDC = s => 15 + s.nd;
export const mountNeed = s => s.nd + 5;
export function mountDay(state, total) {
  const s = mountState(state.nd, state), ok = int(total) + 2 * s.streak >= mountDC(s);
  s.days += 1; s.streak = ok ? s.streak + 1 : 0; s.wins += ok ? 1 : 0;
  return { state: s, ok, done: s.wins >= mountNeed(s) };
}
export const DURTRAS = o({ dice: '4d4', per: 10000, book: 'Duelo de Dragões, Revista T20 #14 p. 9' });
/** Item de couro de dragão em Durtras: o dobro ou T$ 10.000 a mais, o que for maior. */
export const dragonLeather = price => Math.max(2 * (Number(price) || 0), (Number(price) || 0) + 10000);
