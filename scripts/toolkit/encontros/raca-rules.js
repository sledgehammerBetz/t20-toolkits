/**
 * NPCs de outras raças (Guia de NPCs, p. 67–68): ajustes simples para trocar a raça de uma ficha de ameaça.
 * Regras puras. Os números já incluem o efeito dos atributos (Con +1 e Fort +1 são o mesmo bônus): quem aplica
 * leva cada perícia da lista ao valor "ficha original + ajuste" em vez de somar duas vezes.
 */
import { ndValue } from './encontros-rules.js';
import { fold } from '../core/t20.js';

const power = (name, text) => ({ pack: 'poderes', name, text });
const natural = name => ({ pack: 'habilidades-de-criaturas', name });
const ESCURO = ['escuro'];

/** Um registro por raça. `pv` é por ND; `walk` fixa o deslocamento e `walkAdd` soma. */
export const RACE_TEMPLATES = Object.freeze([
  { id: 'humano', name: 'Humano', match: ['humano', 'humana'] },
  { id: 'anao', name: 'Anão', match: ['anao', 'ana'], atr: { con: 1, des: -1 }, skills: { fort: 1, refl: -1 }, pv: 2, senses: ESCURO, walk: 6, axe: true },
  { id: 'dahllan', name: 'Dahllan', match: ['dahllan'], atr: { sab: 1, int: -1 }, skills: { perc: 1, vont: 1 },
    items: [power('Empatia Selvagem (Dahllan)', 'Comunica-se com animais por linguagem corporal e vocalizações e pode usar Adestramento com eles.')], spells: ['Controlar Plantas'], perScene: true },
  { id: 'elfo', name: 'Elfo', match: ['elfo', 'elfa'], atr: { int: 1, con: -1 }, skills: { perc: 2, fort: -1 }, pv: -1, walkAdd: 3 },
  { id: 'goblin', name: 'Goblin', match: ['goblin'], atr: { des: 1, car: -1 }, skills: { inic: 1, fort: 2, refl: 1 }, def: 1, size: 'peq', senses: ESCURO, climb: true },
  { id: 'hynne', name: 'Hynne', match: ['hynne', 'halfling'], atr: { des: 1, for: -1 }, skills: { inic: 1, refl: 1 }, def: 1, size: 'peq', walkAdd: -3, melee: -1, weapons: [{ pack: 'equipamentos', name: 'Funda' }] },
  { id: 'lefou', name: 'Lefou', match: ['lefou'], atr: { car: -1 }, choice: 'lefou' },
  { id: 'minotauro', name: 'Minotauro', match: ['minotauro'], atr: { for: 1, sab: -1 }, skills: { vont: -1 }, def: 1, melee: 1, senses: ['faro'], weapons: [natural('Chifres')],
    items: [{ pack: 'habilidades-de-criaturas', name: 'Medo de Altura', text: 'Se estiver adjacente a uma queda de 3m ou mais de altura, fica abalado.' }] },
  { id: 'qareen', name: 'Qareen', match: ['qareen'], atr: { car: 1, sab: -1 }, skills: { perc: -1, vont: -1 }, choice: 'magia1', perScene: true },
  { id: 'sereia', name: 'Sereia/Tritão', match: ['sereia', 'tritao', 'sereia/tritao'], swim: 12, choice: 'magia', options: ['Amedrontar', 'Comando', 'Despedaçar', 'Enfeitiçar', 'Hipnotismo', 'Sono'] },
  { id: 'aggelus', name: 'Suraggel (aggelus)', match: ['aggelus', 'suraggel'], atr: { sab: 1 }, tipo: 'esp', senses: ESCURO, spells: ['Luz'] },
  { id: 'sulfure', name: 'Suraggel (sulfure)', match: ['sulfure'], atr: { des: 1 }, tipo: 'esp', senses: ESCURO, spells: ['Escuridão'] },
  { id: 'trog', name: 'Trog', match: ['trog', 'troglodita'], atr: { con: 1, int: -1 }, skills: { fort: 1 }, def: 1, pv: 2, weapons: [natural('Mordida')],
    items: [power('Sangue Frio', 'Sofre 1 ponto de dano adicional por dado de dano de frio.'), power('Mau Cheiro', 'Pode exalar um gás fétido que deixa enjoadas as criaturas em alcance curto (Fortitude evita).')] }
].map(r => Object.freeze(r)));

export const raceTemplate = id => RACE_TEMPLATES.find(r => r.id === id) ?? null;

/** Raça da ficha ("humano", "goblin, bando") que tem ajuste no livro, ou null. */
export function raceOfSheet(raca) {
  const parts = String(raca ?? '').split(/[,;()]/).map(fold).filter(Boolean);
  return RACE_TEMPLATES.find(r => parts.some(p => r.match.includes(p))) ?? null;
}

const sum = (to = {}, from = {}) => Object.fromEntries([...new Set([...Object.keys(to), ...Object.keys(from)])]
  .map(k => [k, (to[k] ?? 0) - (from[k] ?? 0)]).filter(([, v]) => v));
const perNd = (v, nd) => Math.trunc((v ?? 0) * (ndValue(nd) ?? 0));

/** Ajuste final: põe a raça `toId` e, se a ficha já é de outra raça do livro, tira os números dela. */
export function racePlan(toId, { nd = '1', fromId = '' } = {}) {
  const to = raceTemplate(toId);
  if (!to) return null;
  const from = raceTemplate(fromId) ?? raceTemplate('humano');
  return {
    to, from,
    atr: sum(to.atr, from.atr), skills: sum(to.skills, from.skills),
    def: (to.def ?? 0) - (from.def ?? 0), melee: (to.melee ?? 0) - (from.melee ?? 0),
    pv: perNd(to.pv, nd) - perNd(from.pv, nd),
    size: to.size ?? (from.size ? 'med' : null),
    tipo: to.tipo ?? (from.tipo ? 'hum' : null)
  };
}

/** Deslocamentos { walk, climb, swim } depois da troca. */
export function raceMovement(plan, { walk = 9, climb = 0, swim = 0 } = {}) {
  const { to, from } = plan;
  let w = walk;
  if (from.walk && !to.walk) w = Math.max(9, w);
  w -= from.walkAdd ?? 0;
  if (to.walk) w = to.walk;
  w = Math.max(0, w + (to.walkAdd ?? 0));
  return { walk: w, climb: to.climb ? w : from.climb ? 0 : climb, swim: to.swim ? Math.max(swim, to.swim) : from.swim ? 0 : swim };
}

/** Sentidos sem os da raça antiga e com os da nova. */
export const raceSenses = (plan, list = []) => [...new Set([...list.filter(s => !(plan.from.senses ?? []).includes(s)), ...(plan.to.senses ?? [])])];

/** Soma um número à fórmula de dano: "1d8+10" e +1 → "1d8+11". */
export function addFlat(formula, n) {
  const f = String(formula ?? '').trim();
  if (!n || !f) return f;
  const m = f.match(/^(.*?)([+-]\s*\d+)?$/);
  const v = Number((m[2] ?? '0').replace(/\s/g, '')) + n;
  return `${m[1]}${v > 0 ? `+${v}` : v < 0 ? v : ''}`;
}

/** Média dos dados de uma fórmula ("4d6+20" → 14), sem a parte fixa. */
export const diceAverage = formula => [...String(formula ?? '').matchAll(/(\d*)d(\d+)/g)].reduce((s, [, n, d]) => s + (Number(n) || 1) * (Number(d) + 1) / 2, 0);

/** Dado do machado anão (1d10, JdA p. 149); a arma que já causa mais (aumentada, atroz) fica com os dados dela. */
export function axeDamage(formula, axe = '1d10') {
  const f = String(formula ?? '').trim();
  if (!f || diceAverage(f) >= diceAverage(axe)) return f;
  return f.replace(/^\d*d\d+/, axe);
}
