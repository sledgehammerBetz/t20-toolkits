/**
 * Parceiros de um personagem (Figma): quem acompanha, quem ficou na base, o limite e o que cada um soma na ficha.
 * Funções puras. Os benefícios por tipo e nível saem de PARTNERS (fabricacao/ajudas-rules.js, JdA p. 260 e 261).
 */
import { PARTNERS, PARTNER_LEVELS, helperSkills, partnerEffect } from '../fabricacao/ajudas-rules.js';

const str = (v, max = 80) => String(v ?? '').trim().slice(0, max);
/** Tipos sem conta automática: valem pelo texto que a pessoa escreve. */
export const FREE_TYPES = Object.freeze({ montaria: 'Montaria', capangas: 'Capangas', outro: 'Outro' });
export const TYPE_LABELS = Object.freeze({ ...Object.fromEntries(Object.entries(PARTNERS).map(([k, p]) => [k, p.label])), ...FREE_TYPES });
export const TYPE_ICON = Object.freeze({ adepto: 'wand', ajudante: 'user', assassino: 'target', atirador: 'target', combatente: 'swords', destruidor: 'flame', fortao: 'str', guardiao: 'shield', magivocador: 'wand', medico: 'heart', perseguidor: 'eye', vigilante: 'eye', montaria: 'paw', capangas: 'users', outro: 'user' });
export const levelLabel = id => PARTNER_LEVELS.find(l => l.id === id)?.label ?? '';

/** { id, name, types: até dois, level, skills (Ajudante), text, source, from, counts, along }. */
export function normalizePartner(p) {
  const types = [...new Set(Array.isArray(p?.types) ? p.types : [])].filter(t => TYPE_LABELS[t]).slice(0, 2);
  const level = PARTNER_LEVELS.some(l => l.id === p?.level) ? p.level : 'iniciante';
  return {
    id: str(p?.id), name: str(p?.name) || 'Parceiro', types, level, skills: types.includes('ajudante') ? [...new Set((p?.skills ?? []).map(String))].filter(Boolean).slice(0, helperSkills(level)) : [],
    text: str(p?.text, 300), source: str(p?.source), from: str(p?.from), counts: p?.counts !== false, along: !!p?.along
  };
}
export const normalizeList = raw => (Array.isArray(raw) ? raw : []).filter(p => p?.id).map(normalizePartner);

/** Limite pelo nível do personagem: 1 até o 4º, 2 do 5º ao 16º, 3 do 17º em diante (JdA p. 260). */
export const baseLimit = level => (level >= 17 ? 3 : level >= 5 ? 2 : 1);
/** Conta do limite. `stable`: Cocheira do negócio, uma montaria não conta. `palace`: +1 do Palácio. */
export function limitOf(list, level, { palace = false, stable = false } = {}) {
  const max = baseLimit(level) + (palace ? 1 : 0), along = list.filter(p => p.along);
  const free = stable ? along.find(p => p.counts && p.types.includes('montaria'))?.id ?? '' : '';
  const inside = along.filter(p => p.counts && p.id !== free);
  return { max, used: inside.length, free, inside: inside.map(p => p.id), outside: along.length - inside.length, left: Math.max(0, max - inside.length) };
}
/** `p` caberia agora? Um que não conta, ou a montaria da Cocheira, cabe sempre. */
export function fits(list, p, level, extra = {}) {
  const next = limitOf([...list.filter(x => x.id !== p.id), { ...p, along: true }], level, extra);
  return next.used <= next.max;
}

/** Efeitos de cada tipo do parceiro: [{ label, changes, use, text }]. */
export const effectsOf = p => p.types.map(t => partnerEffect(t, p.level, p.skills)).filter(Boolean);
/** Linhas do cartão. */
export const linesOf = p => [...effectsOf(p).map((e, i) => (p.types[i] === 'ajudante' && !p.skills.length ? `${e.text} Escolha as perícias.` : e.text)), p.text].filter(Boolean);
export const signature = p => [p.name, p.types.join('+'), p.level, p.skills.join('+')].join('|');

const KEYS = Object.freeze({
  'system.modificadores.ataque.geral': ['swords', 'Testes de ataque'], 'system.attributes.defesa.bonus': ['shield', 'Defesa'], 'system.attributes.cd': ['wand', 'CD das magias']
});
/** O que os que acompanham somam na ficha: [{ icon, label, value }]. `skill(key)` dá o nome da perícia. */
export function bonusRows(list, skill = k => k) {
  const sums = new Map(), dice = [];
  for (const e of list.filter(p => p.along).flatMap(effectsOf)) {
    for (const c of e.changes) sums.set(c.key, (sums.get(c.key) ?? 0) + Number(c.value));
    if (e.use) dice.push({ icon: 'flame', label: `Dano (${e.use.label.replace(/^\+\S+\s|\s\+\S+$/, '')})`, value: `+${e.use.value}` });
  }
  return [...[...sums].map(([key, n]) => { const k = /^system\.pericias\.(\w+)\.bonus$/.exec(key)?.[1], [icon, label] = KEYS[key] ?? ['star', k ? skill(k) : key]; return { icon, label, value: `+${n}` }; }), ...dice];
}

/** Lugares e origens que dão parceiro. `types` vazio: a pessoa escolhe o tipo. */
export const SOURCES = Object.freeze({
  capitao: { name: 'Capitão da guarda', from: 'Quarto do Capitão, em Bases', level: 'veterano', types: [], choose: ['atirador', 'combatente', 'fortao', 'guardiao'] },
  gargula: { name: 'Gárgula Animada', from: 'Mobília do exterior, em Bases', level: 'veterano', types: ['fortao', 'guardiao'] },
  guardas: { name: 'Guardas da casa', from: 'Casa da Guarda, em Bases', level: 'veterano', types: ['capangas'], text: 'Pelotão de infantaria, usado numa cena.' },
  estrebaria: { name: 'Cavalo de guerra', from: 'Estrebaria, em Domínios', level: 'veterano', types: ['montaria'] },
  academia: { name: 'Aluno da Academia', from: 'Academia, em Negócios', level: 'veterano', types: [], choose: Object.keys(PARTNERS) },
  grifo: { name: 'Grifo', from: 'Origem Recruta da Fênix', level: 'iniciante', types: ['montaria'] },
  gato: { name: 'Gato', from: 'Origem Caçador de Ratos', level: 'iniciante', types: ['perseguidor'] }
});
