/**
 * Ajudas entre aventuras: parceiros por uma cena, contatos e preparos. Funções puras.
 *
 * - Parceiros por uma cena: Antigo Mestre (JdA p. 94, uma vez por aventura, mestre), Rebelde Agitador (Atlas p. 477) e
 *   mercenários contratados (Heróis p. 229). Os benefícios de cada tipo são os do JdA p. 260 e 261.
 * - Receptador das Nuvens (Atlas p. 478): aparato mágico de uma magia de 1º círculo.
 * - Flecha da Morte (Heróis p. 120), Maleta Médica e Traje das Sombras (Distinções): um dia e T$ 100.
 * - Extrair recursos de criaturas (JdA p. 284; Vendedor de Carcaças, p. 92).
 * - Casamento (Deuses de Arton p. 54): reserva conjunta de 3 PM.
 */
const P = (key, value) => ({ key, value: String(value) });
const D = v => P('system.attributes.defesa.bonus', v);
const S = (k, v) => P(`system.pericias.${k}.bonus`, v);
const RES = v => ['fort', 'refl', 'vont'].map(k => S(k, v));
const LEVELS = ['iniciante', 'veterano', 'mestre'];
export const PARTNER_LEVELS = Object.freeze(LEVELS.map((id, i) => Object.freeze({ id, label: ['Iniciante', 'Veterano', 'Mestre'][i] })));

/** `t`: por nível, [mudanças sempre ligadas, bônus que aparece na janela de ataque, lembrete]. `skills`: quantas perícias escolher. */
export const PARTNERS = Object.freeze({
  adepto: { label: 'Adepto', t: [[[], null, 'Magias de 1º círculo custam −1 PM.'], [[], null, 'Magias de 1º e 2º círculos custam −1 PM.'], [[], null, 'Magias de 1º e 2º círculos custam −1 PM, cumulativo com outras reduções.']] },
  ajudante: { label: 'Ajudante', skills: [[2, 2], [3, 2], [3, 4]], t: [[[], null, '+2 em duas perícias.'], [[], null, '+2 em três perícias.'], [[], null, '+4 em três perícias.']] },
  assassino: { label: 'Assassino', t: [[[], ['dano', '1d6', 'Ataque Furtivo +1d6'], 'Ataque Furtivo +1d6.'], [[], ['dano', '1d6', 'Ataque Furtivo +1d6'], 'Ataque Furtivo +1d6 e bônus por flanquear contra um inimigo por rodada.'], [[], ['dano', '2d6', 'Ataque Furtivo +2d6'], 'Ataque Furtivo +2d6 e bônus por flanquear contra um inimigo por rodada.']] },
  atirador: { label: 'Atirador', t: [[[], ['dano', '1d6', '+1d6 à distância'], 'Uma vez por rodada, +1d6 de dano à distância.'], [[], ['dano', '1d10', '+1d10 à distância'], 'Uma vez por rodada, +1d10 de dano à distância.'], [[], ['dano', '2d8', '+2d8 à distância'], 'Uma vez por rodada, +2d8 de dano à distância.']] },
  combatente: { label: 'Combatente', t: [2, 3, 4].map((n, i) => [[P('system.modificadores.ataque.geral', n)], null, `+${n} em testes de ataque.${i === 2 ? ' Uma vez por rodada, 5 PM para um ataque extra.' : ''}`]) },
  destruidor: { label: 'Destruidor', t: [[[], null, 'Uma vez por rodada, ação livre e 1 PM: 2d6 de dano em alcance curto.'], [[], null, 'Como iniciante, ou 2 PM: 4d6 de dano.'], [[], null, 'Como veterano, ou 4 PM: 6d6 em 6m de raio, alcance médio.']] },
  fortao: { label: 'Fortão', t: ['1d8', '1d12', '3d6'].map(d => [[], ['dano', d, `+${d} corpo a corpo`], `Uma vez por rodada, +${d} de dano corpo a corpo.`]) },
  guardiao: { label: 'Guardião', t: [[[D(2)], null, '+2 na Defesa.'], [[D(3)], null, '+3 na Defesa.'], [[D(4), ...RES(2)], null, '+4 na Defesa e +2 em testes de resistência.']] },
  magivocador: { label: 'Magivocador', t: [[[], null, 'Dano das magias +1 dado.'], [[P('system.attributes.cd', 1)], null, 'Dano das magias +1 dado e CD +1.'], [[P('system.attributes.cd', 2)], null, 'Dano das magias +2 dados e CD +2.']] },
  medico: { label: 'Médico', t: [[[], null, 'Uma vez por rodada, 1 PM: cura 1d8+1 PV de criatura adjacente.'], [[], null, 'Como iniciante, ou 3 PM: 3d8+3 PV ou remove uma condição.'], [[], null, 'Como veterano, ou 5 PM: 6d8+6 PV.']] },
  perseguidor: { label: 'Perseguidor', t: [[[S('perc', 2), S('sobr', 2)], null, '+2 em Percepção e Sobrevivência.'], [[S('perc', 2), S('sobr', 2)], null, 'Também pode usar Sentidos Aguçados.'], [[S('perc', 2), S('sobr', 2)], null, 'Também pode usar Percepção às Cegas.']] },
  vigilante: { label: 'Vigilante', t: [[[S('perc', 2), S('inic', 2)], null, '+2 em Percepção e Iniciativa.'], [[S('perc', 2), S('inic', 2)], null, 'Também pode usar Esquiva Sobrenatural.'], [[S('perc', 2), S('inic', 2)], null, 'Também pode usar Olhos nas Costas.']] }
});

/** Efeito de um parceiro: { label, changes, use, text }. `skills`: perícias do Ajudante. */
export function partnerEffect(type, level = 'iniciante', skills = []) {
  const p = PARTNERS[type], i = LEVELS.indexOf(level);
  if (!p || i < 0) return null;
  const [changes, use, text] = p.t[i];
  const [n, bonus] = p.skills?.[i] ?? [0, 0];
  // "Um ajudante não pode fornecer bônus em Luta ou Pontaria."
  const picked = [...new Set(skills)].filter(k => k && !['luta', 'pont'].includes(k)).slice(0, n);
  return { label: `${p.label} ${LEVELS[i]}`, changes: [...changes, ...picked.map(k => S(k, bonus))], use: use ? { key: use[0], value: use[1], label: use[2] } : null, text };
}
export const helperSkills = level => PARTNERS.ajudante.skills[LEVELS.indexOf(level)]?.[0] ?? 0;

/** Mercenários por uma cena (Heróis de Arton p. 229), preços em T$. */
export const HIRELINGS = Object.freeze([
  Object.freeze({ id: 'iniciante', label: 'Parceiro iniciante', price: 30, level: 'iniciante' }),
  Object.freeze({ id: 'veterano', label: 'Parceiro veterano', price: 150, level: 'veterano' }),
  Object.freeze({ id: 'capangas', label: 'Capangas iniciantes', price: 90, level: 'iniciante', gang: true }),
  Object.freeze({ id: 'capangasVet', label: 'Capangas veteranos', price: 300, level: 'veterano', gang: true })
]);

/** Quantas pessoas o Rebelde Agitador convence: uma com CD 10 e mais uma a cada 10 pontos acima. */
export const rebels = total => (total >= 10 ? 1 + Math.floor((total - 10) / 10) : 0);

/** Extrair recursos: CD 15 + ND; o Vendedor de Carcaças soma +5 e leva um minuto. */
export function extraction(nd, seller = false) {
  return { dc: 15 + Math.max(0, Math.floor(Number(nd) || 0)), bonus: seller ? 5 : 0, seconds: seller ? 60 : 3600, time: seller ? '1 minuto' : '1 hora' };
}

export const DEATH_ARROW_COST = 100;
/** Flecha da Morte: `powers` = poderes da distinção (com ela). `max` = quantas pode ter. */
export function deathArrow(powers) {
  const n = Math.max(1, Math.floor(Number(powers) || 1)), up = Math.floor((n - 1) / 2);
  return { dice: 1 + up, crit: 2 + up, cd: 2 + up, max: n };
}

/** Itens de distinção que se refazem com um dia e T$ 100. */
export const REMAKES = Object.freeze([
  Object.freeze({ id: 'maleta', power: 'Maleta Médica', item: 'Maleta médica', book: 'Distinções' }),
  Object.freeze({ id: 'traje', power: 'Traje das Sombras', item: 'Traje das sombras', book: 'Distinções' })
]);
/** Ornitóptero goblin (Heróis de Arton p. 108): Ofício (artesão) CD 20, uma semana, T$ 300. */
export const ORNITHOPTER = Object.freeze({ dc: 20, cost: 300, seconds: 604800 });
export const ornithopter = ({ pv = 0, des = 0 } = {}) => ({ pv: Math.floor((Number(pv) || 0) / 2), defesa: 15 + (Number(des) || 0), rd: 5, voo: 15 });

export const DEVICE_MAX = 2;
export const WEDDING_PM = 3;
/** Reserva do casal depois de gastar ou recuperar `n` PM (positivo recupera). */
export const weddingPool = (now, n) => Math.max(0, Math.min(WEDDING_PM, (Number(now) || 0) + (Number(n) || 0)));

/**
 * Interrogar: gasta uma hora. No JdA (p. 119), restrita CD 20 e confidencial CD 30, T$ 3d6. Na edição original (p. 120,
 * regra opcional), quatro níveis com preço próprio, e pagar o dobro dá +2 no teste.
 */
export const RUMORS = Object.freeze([
  Object.freeze({ id: 'restrita', label: 'Restrita', dc: 20, cost: '3d6' }),
  Object.freeze({ id: 'confidencial', label: 'Confidencial', dc: 30, cost: '3d6' })
]);
export const OLD_RUMORS = Object.freeze([
  Object.freeze({ id: 'geral', label: 'Geral', dc: 10, cost: '1d6' }),
  Object.freeze({ id: 'especifica', label: 'Específica', dc: 15, cost: '1d10' }),
  Object.freeze({ id: 'restrita', label: 'Restrita', dc: 20, cost: '3d6' }),
  Object.freeze({ id: 'protegida', label: 'Protegida', dc: 25, cost: '3d10' })
]);
export function rumor(id, { bribe = false, old = false } = {}) {
  const list = old ? OLD_RUMORS : RUMORS, r = list.find(x => x.id === id) ?? list[0], paid = old && bribe;
  return { ...r, factor: paid ? 2 : 1, bonus: paid ? 2 : 0 };
}

/**
 * Rastrear (treinado). JdA p. 123: solo macio 15, comum 20, duro 25; −5 para grupo de dez ou mais ou criaturas Enormes ou
 * Colossais. Original p. 123 (regra opcional): 10, 15 e 20; tamanho de +5 (Minúsculo) a −10 (Colossal); −1 a cada três
 * criaturas. Nas duas: +5 com visibilidade ruim e +1 por dia desde o rastro.
 */
export const GROUNDS = Object.freeze([['macio', 'Macio (neve, lama)'], ['comum', 'Comum (grama, terra)'], ['duro', 'Duro (rocha, piso)']]);
const OLD_SIZE = { min: 5, peq: 2, med: 0, gra: -2, eno: -5, col: -10 };
export const TRACK_SIZES = Object.freeze([['min', 'Minúsculas'], ['peq', 'Pequenas'], ['med', 'Médias'], ['gra', 'Grandes'], ['eno', 'Enormes'], ['col', 'Colossais']]);
export function trackDC({ ground = 'comum', size = 'med', count = 1, dark = false, days = 0, old = false } = {}) {
  const base = { macio: 15, comum: 20, duro: 25 }[ground] ?? 20, n = Math.max(1, Math.floor(Number(count) || 1));
  const late = (dark ? 5 : 0) + Math.max(0, Math.floor(Number(days) || 0));
  if (old) return base - 5 + (OLD_SIZE[size] ?? 0) - Math.floor(n / 3) + late;
  return base - (n >= 10 || ['eno', 'col'].includes(size) ? 5 : 0) + late;
}
