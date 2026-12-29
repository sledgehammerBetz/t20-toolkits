/** Viagem e perigos (Figma): o que a janela mostra de uma jornada, dos perigos em andamento e do acampamento. Funções puras. */
import { chanceOf } from '../core/skill-test.js';
import { failures, skillBlock, successes } from '../perigos/estendido-rules.js';

export const DISTANCES = Object.freeze({ 3: 'Curta', 5: 'Média', 7: 'Longa' });
export const TERRAIN_NAMES = Object.freeze({ 15: 'Planícies e colinas', 20: 'Florestas e pântanos', 25: 'Desertos ou montanhas', 30: 'Plano perigoso ou Tormenta' });

const text = v => String(v ?? '').trim().slice(0, 80);
const int = (v, min = 0) => Math.max(min, Math.floor(Number(v) || 0));
/** Dados da viagem que não são do teste: nomes, dias e clima. */
export const normalizeTrip = raw => (!raw || typeof raw !== 'object' ? null
  : { from: text(raw.from), to: text(raw.to), weather: text(raw.weather), days: int(raw.days), day: int(raw.day, 1), perDay: Math.max(0, Number(raw.perDay) || 0) });

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const tripTitle = trip => (trip?.to ? `Rumo a ${trip.to}` : 'Jornada pelos ermos');
export const arrival = trip => (!trip?.days ? '' : trip.day >= trip.days ? 'Hoje' : `Em ${plural(trip.days - trip.day, 'dia', 'dias')}`);

/** Pontos do caminho: partida, um por sucesso, onde o grupo está e a chegada. */
export function pathOf(t, now = '') {
  const done = t.log.filter(e => e.passed).map(e => ({ state: 'done', icon: 'check', label: e.label, sub: `${e.name} · ${e.total}` }));
  const start = { state: 'done', icon: 'home', label: 'Partida', sub: t.trip?.from ?? '' };
  const end = { state: t.ended === 'sucesso' ? 'done' : '', icon: 'map', label: 'Chegada', sub: t.trip?.to ?? '' };
  return [start, ...done, ...(t.ended ? [] : [{ state: 'now', icon: 'user', label: 'Agora', sub: now }]), end];
}
export const missing = t => Math.max(0, t.need - successes(t));

/**
 * Perícias do personagem para este teste: as livres da maior chance para a menor (com Sobrevivência sempre à vista) e as
 * já usadas. `skills`: [{ key, label, value }]. `all`: mostra todas, senão `shown` livres e as usadas.
 */
export function skillCards(t, skills, dc, { all = false, shown = 6 } = {}) {
  const rows = skills.map(s => ({ ...s, chance: chanceOf(dc, s.value), repeat: t.reuse.includes(s.key), block: skillBlock(t, s.key), by: t.log.find(e => e.key === s.key) ?? null }));
  const free = rows.filter(r => !r.block).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'pt-BR'));
  const used = rows.filter(r => r.block && r.by);
  let list = all ? free : free.slice(0, shown);
  const again = free.find(r => r.repeat);
  if (!all && again && !list.includes(again)) list = [...list.slice(0, shown - 1), again];
  return { free: list, used, more: free.length - list.length };
}
/** "3 de 4 já escolheram", para o acampamento. */
export const campCount = (done, total) => `${done} de ${total} já ${done === 1 ? 'escolheu' : 'escolheram'}`;
export const failuresLeft = t => Math.max(0, t.maxFails - failures(t));
