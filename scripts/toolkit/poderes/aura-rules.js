/**
 * Aura Sagrada do Paladino e poderes de aura — regras puras (sem Foundry).
 * JdA p. 82–84: aura de alcance curto (9 m) a partir do paladino, sustentada; ele e os aliados dentro dela
 * somam o Carisma do paladino nos testes de resistência. Aura Poderosa: raio médio (30 m).
 * Aura de Cura: no início do turno do paladino, ele e aliados à escolha dentro dela curam 5 + Car.
 * Aura Ardente: no início do turno, espíritos e mortos-vivos à escolha dentro dela sofrem 5 + Car de luz.
 * Aura de Invencibilidade: ignora o primeiro dano sofrido na cena (paladino e aliados dentro dela).
 * Aura Antimagia: pode rolar de novo um teste de resistência contra magia (só lembrete).
 */
import { fold } from '../core/t20.js';

export const AURA_NAME = 'Aura Sagrada';
export const SHORT = 9;
export const MEDIUM = 30;

export const AURA_POWERS = Object.freeze([
  { id: 'sagrada', power: 'Aura Sagrada', book: 'Jogo do Ano p. 84', text: 'Enquanto a aura está ativa no paladino, o Toolkit põe o bônus de Carisma nas resistências dos aliados dentro do raio e tira quando saem.' },
  { id: 'poderosa', power: 'Aura Poderosa', book: 'Jogo do Ano p. 83', text: 'Raio de 30 m em vez de 9 m.' },
  { id: 'cura', power: 'Aura de Cura', book: 'Jogo do Ano p. 83', text: 'No início do turno do paladino, o chat traz um botão de cura (5 + Car) para ele e cada aliado na aura.' },
  { id: 'ardente', power: 'Aura Ardente', book: 'Jogo do Ano p. 83', text: 'No início do turno do paladino, o chat traz um botão de dano de luz (5 + Car) para cada espírito ou morto-vivo na aura.' },
  { id: 'invencibilidade', power: 'Aura de Invencibilidade', book: 'Jogo do Ano p. 83', text: 'O primeiro dano da cena no paladino ou num aliado dentro da aura é ignorado.' },
  { id: 'antimagia', power: 'Aura Antimagia', book: 'Jogo do Ano p. 82', text: 'Lembrete no início do turno: dá para rolar de novo resistência contra magia.' }
]);

/** É o efeito da aura ativa no paladino (o temporário criado ao usar o poder), não a cópia num aliado. */
export function isAuraSource(effect, moduleId = 't20-toolkit') {
  if (!effect || effect.disabled) return false;
  if (effect.flags?.tormenta20?.onuse || effect.flags?.[moduleId]?.aura) return false;
  return fold(effect.name) === fold(AURA_NAME);
}

export const auraRadius = poderosa => (poderosa ? MEDIUM : SHORT);
export const auraAmount = car => 5 + (Number(car) || 0);

/** Criaturas afetadas pela Aura Ardente. */
export const burnsIn = tipo => ['esp', 'mor'].includes(tipo);

/**
 * Quem deve ter a cópia de cada aura.
 * @param {Array<{id, disposition, radius}>} sources   tokens de paladino com a aura ativa
 * @param {Array<{id, disposition}>} tokens            tokens da cena
 * @param {(a, b) => number} dist                      distância em metros entre dois ids
 * @returns {Map<string, string[]>} id do token → ids das fontes que o alcançam (sem o próprio paladino)
 */
export function planAura(sources, tokens, dist) {
  const out = new Map();
  for (const t of tokens) {
    const from = sources.filter(s => s.id !== t.id && s.disposition === t.disposition && dist(s.id, t.id) <= s.radius).map(s => s.id);
    if (from.length) out.set(t.id, from);
  }
  return out;
}

/** O que mudar num token: cópias a criar (fontes) e a apagar (ids de efeitos). */
export function diffMirrors(wanted = [], existing = []) {
  const have = new Map(existing.map(e => [e.source, e.id]));
  return {
    add: wanted.filter(s => !have.has(s)),
    remove: existing.filter(e => !wanted.includes(e.source)).map(e => e.id)
  };
}

/** Dano bloqueado pela Aura de Invencibilidade: PV ou PV temporários baixando. */
export function isDamage(current = {}, next = {}) {
  const lower = (k) => next[k] !== undefined && Number(next[k]) < (Number(current[k]) || 0);
  return lower('value') || lower('temp');
}

/* ---------- auras dos devotos (poderes concedidos, JdA p. 132) ---------- */

/**
 * Aura de Medo (Dragões): 2 PM, 9 m, até o fim da cena; inimigos que entram fazem Vontade (CD Car) ou ficam
 * abalados até o fim da cena; quem passa fica imune por um dia.
 * Aura de Paz (Paz): 2 PM, alcance curto, uma cena; inimigo dentro da aura que tenta uma ação hostil contra você
 * faz Vontade (CD Car) ou perde a ação; quem passa fica imune por um dia.
 * Aura Restauradora (Vida): efeitos de cura usados por você e aliados em alcance curto recuperam +1 PV por dado.
 */
export const DEVOTO_AURAS = Object.freeze([
  { id: 'medo', power: 'Aura de Medo', book: 'Jogo do Ano p. 132', text: 'Ao usar o poder, o Toolkit liga a aura (9 m, até o fim da cena). Cada inimigo que entra nela ganha um botão de Vontade no chat: falhou, fica abalado; passou, fica imune por um dia.' },
  { id: 'paz', power: 'Aura de Paz', book: 'Jogo do Ano p. 132', text: 'Ao usar o poder, o Toolkit liga a aura (9 m, uma cena). Um inimigo dentro dela que ataca ou usa uma habilidade contra você vê o aviso na janela e ganha um botão de Vontade no chat: falhou, perde a ação; passou, fica imune por um dia.' },
  { id: 'restauradora', power: 'Aura Restauradora', book: 'Jogo do Ano p. 132', text: 'Quando você ou um aliado a até 9 m rola uma cura, o chat lembra o bônus de +1 PV por dado.' }
]);

export const DAY = 86400;

/** Qual aura de devoto é este efeito (pelo nome): 'medo', 'paz' ou ''. */
export function devotoKind(name) {
  const n = fold(name);
  if (n === 'aura de medo') return 'medo';
  if (n === 'aura de paz') return 'paz';
  return '';
}

/** Inimigos: disposições de lados opostos (neutro não é inimigo de ninguém). */
export const isEnemy = (a, b) => (Number(a) || 0) * (Number(b) || 0) < 0;

/** CD do poder: a do sistema (`resistencia.cd`) ou 10 + metade do nível + Carisma. */
export function auraCD({ itemCD, level = 0, car = 0 } = {}) {
  const cd = Number(itemCD);
  if (Number.isFinite(cd) && cd > 0) return cd;
  return 10 + Math.floor((Number(level) || 0) / 2) + (Number(car) || 0);
}

/** Chave da imunidade: a mesma habilidade de um mesmo personagem. */
export const immunityKey = (kind, sourceActorId) => `${kind}:${sourceActorId}`;

/** O alvo está imune agora? `immune` = { chave: worldTime até quando }. */
export function isImmune(immune, kind, sourceActorId, now) {
  const until = Number(immune?.[immunityKey(kind, sourceActorId)]);
  return Number.isFinite(until) && until > (Number(now) || 0);
}

/** Imunidades depois de passar no teste (descarta as vencidas). */
export function withImmunity(immune, kind, sourceActorId, now) {
  const t = Number(now) || 0;
  const out = Object.fromEntries(Object.entries(immune ?? {}).filter(([, until]) => Number(until) > t));
  out[immunityKey(kind, sourceActorId)] = t + DAY;
  return out;
}

/**
 * Aura de Medo: quem precisa testar agora.
 * @param {Array<{id, disposition, immune}>} inside  tokens dentro do raio (sem o dono), `immune` já calculado
 * @param {string[]} tested                           tokens que já testaram nesta aura
 * @param {number} disposition                        disposição do dono da aura
 */
export function medoNewcomers(inside = [], tested = [], disposition = 1) {
  return inside.filter(t => isEnemy(disposition, t.disposition) && !tested.includes(t.id) && !t.immune).map(t => t.id);
}

/** Resultado do teste de Vontade. */
export const savePassed = (total, cd) => Number(total) >= Number(cd);

/** Dados rolados numa rolagem (soma do número de dados de cada termo de dado). */
export function diceCount(roll) {
  return (roll?.dice ?? []).reduce((n, d) => n + (Number(d.number) || (d.results?.length ?? 0)), 0);
}
