/**
 * Regras opcionais da coluna Caverna do Saber (Dragão Brasil). Funções puras, sem Foundry.
 * - Iniciativa simplificada e Sucesso custoso: DB #213 p. 68.
 * - Pontos heroicos: DB #214 p. 42–46. Vínculos: DB #215 p. 56–59. Reputação: DB #226 p. 52–57.
 */
export const BOOK = Object.freeze({
  iniciativa: 'Dragão Brasil 213 p. 68', custoso: 'Dragão Brasil 213 p. 68', heroicos: 'Dragão Brasil 214 p. 42–46',
  vinculos: 'Dragão Brasil 215 p. 56–59', reputacao: 'Dragão Brasil 226 p. 52–57'
});
const int = v => Math.trunc(Number(v) || 0);
const clean = (v, max = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Patamar pelo nível: 1 iniciante, 2 veterano, 3 campeão, 4 lenda. */
export const tier = level => (int(level) >= 17 ? 4 : int(level) >= 11 ? 3 : int(level) >= 5 ? 2 : 1);

/* ---------- iniciativa ---------- */

/** Valor fixo: bônus de Iniciativa + 3 por ponto de Destreza (negativa não conta). */
export const initiativeValue = ({ bonus = 0, des = 0 } = {}) => int(bonus) + 3 * Math.max(0, int(des));
/**
 * Valor com o desempate nos centésimos: personagem age antes de criatura, e entre personagens decide o d20.
 * Fica abaixo de meio ponto para nunca passar do próximo valor.
 */
export const initiativeOrder = ({ value = 0, character = false, d20 = 1 } = {}) => Math.round((int(value) + (character ? 0.2 + Math.max(1, Math.min(20, int(d20))) / 100 : 0)) * 100) / 100;

/* ---------- sucesso custoso ---------- */

export const COSTLY_MODES = Object.freeze(['off', 'flat', 'tier']);
/** 3 PM; no modo por patamar, +1 PM por patamar a partir de veterano. */
export const costlyCost = (level, mode = 'flat') => 3 + (mode === 'tier' ? tier(level) - 1 : 0);
/** Falhou por 5 ou menos? Sem CD informada, quem decide é o mestre. */
export const costlyFits = (total, cd) => (int(cd) > 0 ? int(total) < int(cd) && int(cd) - int(total) <= 5 : true);

/* ---------- pontos heroicos ---------- */

export const MOTIVATIONS = Object.freeze({
  ambicao: ['Ambição', 'Avançar de nível ou encontrar um item poderoso.'],
  arcanismo: ['Arcanismo', 'Aprender ou presenciar uma magia arcana que não conhece.'],
  bravura: ['Bravura', 'Passar num teste de resistência contra medo.'],
  descoberta: ['Descoberta', 'Chegar a um lugar novo ou fazer uma descoberta importante.'],
  honra: ['Honra', 'Honrar uma dívida, devolver um favor ou arriscar a vida por um inocente.'],
  justica: ['Justiça', 'Punir criminosos, impedir uma transgressão ou cumprir a palavra.'],
  mudanca: ['Mudança', 'Mudar de forma significativa a campanha ou o mundo.'],
  natureza: ['Natureza', 'Impedir a morte de uma criatura não inteligente ou a destruição da natureza.'],
  rebeldia: ['Rebeldia', 'Enfrentar a lei pelo bem maior ou forças opressoras.'],
  redencao: ['Redenção', 'Ajudar um inocente sem recompensa ou se redimir com quem falhou.'],
  religiosidade: ['Religiosidade', 'Agir conforme as obrigações do deus ou usar poderes concedidos pelas crenças dele.'],
  riqueza: ['Riqueza', 'Receber uma recompensa ou encontrar um item valioso.'],
  teimosia: ['Teimosia', 'Insistir quando outros desistiriam, ou passar num teste com mais penalidades que bônus.'],
  trapaca: ['Trapaça', 'Enganar alguém ou alcançar um objetivo de forma desonesta.'],
  vinganca: ['Vingança', 'Punir quem lhe fez mal ou ajudar um aliado a se vingar.']
});
export const maxHeroPoints = level => 2 + tier(level);
export const normalizeHero = (raw = {}, level = 1) => ({
  ph: Math.max(0, Math.min(maxHeroPoints(level), raw?.ph === undefined ? 1 : int(raw.ph))),
  motivacao: MOTIVATIONS[raw?.motivacao] ? raw.motivacao : '',
  motivada: !!raw?.motivada
});
/** Ganha pontos. `gained` = quantos entraram de fato (o máximo do patamar corta). `why`: 'motivacao' vale uma vez por sessão. */
export function gainHero(state, level, { amount = 1, why = '' } = {}) {
  if (why === 'motivacao' && state.motivada) return { state, gained: 0, reason: 'A motivação só dá pontos uma vez por sessão.' };
  const ph = Math.min(maxHeroPoints(level), state.ph + Math.max(0, int(amount)));
  const gained = ph - state.ph;
  return { state: { ...state, ph, motivada: state.motivada || (why === 'motivacao' && gained > 0) }, gained, reason: gained ? '' : `Já tem o máximo do patamar (${maxHeroPoints(level)}).` };
}
export const spendHero = state => (state.ph > 0 ? { ...state, ph: state.ph - 1 } : null);
/** Começo da sessão: 1 PH, e a motivação volta a valer. O que sobrou se perde. */
export const newSession = state => ({ ...state, ph: 1, motivada: false });
/** Recuperação: 2d8+2 PV ou 1d4+1 PM por patamar. */
export const recoveryFormula = (kind, level) => { const t = tier(level); return kind === 'pm' ? `${t}d4+${t}` : `${2 * t}d8+${2 * t}`; };

/* ---------- vínculos ---------- */

export const MAX_BONDS = 5;
export const BOND_PM = 2;
/** Intensidade máxima: 2 no 1º nível, +1 por patamar. */
export const maxIntensity = level => 1 + tier(level);
/** Tabela 1, na ordem do d100. As repetições são da revista. */
export const EMOTIONS = Object.freeze(('Fascínio, Nostalgia, Admiração, Inveja, Melancolia, Curiosidade, Afeto, Lealdade, Saudade, Tensão, Lealdade, Ciúmes, Veneração, Dependência, Gratidão, '
  + 'Ressentimento, Obsessão, Desejo, Respeito, Mágoa, Tentação, Desilusão, Compaixão, Ódio, Arrependimento, Quietude, Esperança, Medo, Compromisso, Desconfiança, Proteção, Desprezo, Determinação, Paixão, '
  + 'Fé, Encanto, Luto, Rebelião, Confiança, Culpa, Renúncia, Ousadia, Orgulho, Coragem, Tristeza, Devoção, Harmonia, Humilhação, Esperança, Pesar, Dever, Herança, Ternura, Vergonha, Obrigação, Legado, '
  + 'Solidariedade, Repulsa, Predestinação, Vocação, Reverência, Frustração, Juramento, Redenção, Empatia, Decepção, Memória, Euforia, '
  + 'Inspiração, Desespero, Isolamento, Confidência, Alívio, Isolamento, Rivalidade, Amargor, Entusiasmo, Honra, Amor, Raiva, Coragem, Insegurança, Perda, Sacrifício, Agressividade, Redenção, Intolerância, '
  + 'Perseverança, Traição, Glória, Rancor, Fervor, Vingança, Misericórdia, Culpa, União, Piedade, Nobreza, Soberba, Alegria').split(', '));
export const emotionAt = d100 => EMOTIONS[Math.max(1, Math.min(100, int(d100))) - 1];

/** Lista guardada na ficha: [{ nome, emocoes: [...] }]. A intensidade é o número de emoções. */
export function normalizeBonds(raw = [], level = 20) {
  return (Array.isArray(raw) ? raw : []).map(b => ({
    nome: clean(b?.nome), emocoes: [...new Set((Array.isArray(b?.emocoes) ? b.emocoes : String(b?.emocoes ?? '').split(',')).map(e => clean(e, 30)).filter(Boolean))].slice(0, maxIntensity(level))
  })).filter(b => b.nome && b.emocoes.length).slice(0, MAX_BONDS);
}
export const intensity = bond => bond?.emocoes?.length ?? 0;

/* ---------- reputação ---------- */

export const REPUTATION_TIERS = Object.freeze([
  { min: 20, label: 'Renomado', attitude: ['prestativo', 'hostil'] },
  { min: 16, label: 'Celebrado', attitude: ['amistoso', 'inamistoso'] },
  { min: 10, label: 'Respeitado', attitude: ['amistoso', 'inamistoso'] },
  { min: 6, label: 'Notável', attitude: ['indiferente', 'indiferente'] },
  { min: -Infinity, label: 'Desconhecido', attitude: ['indiferente', 'indiferente'] }
]);
/** Categoria e atitude inicial. `hostile`: a relação é de rivalidade. */
export function reputationTier(value, hostile = false) {
  const t = REPUTATION_TIERS.find(x => int(value) >= x.min);
  return { label: t.label, attitude: t.attitude[hostile ? 1 : 0] };
}
/** Ganhos e perdas padrão. `range`: o mestre escolhe dentro da faixa. */
export const REPUTATION_ACTIONS = Object.freeze({
  codigo: { label: 'Agir pelo código de conduta', value: 1 },
  contatos: { label: 'Contatos entre aventuras', value: 1, test: rep => ({ skill: 'dipl', cd: 20 + int(rep), text: 'Diplomacia ou Nobreza' }) },
  distincao: { label: 'Entrar em distinção ligada ao alvo', value: 10 },
  doacao: { label: 'Doação de T$ 3.000 ou item mágico', value: 2 },
  missao: { label: 'Missão simples', value: 1 },
  missaoImportante: { label: 'Missão importante (2 ou 3)', value: 2, alt: 3 },
  feito: { label: 'Feito histórico (4 ou 5)', value: 4, alt: 5 },
  conflito: { label: 'Conflito de interesses', value: -1 },
  crime: { label: 'Crime descoberto', value: -5 },
  escandalo: { label: 'Escândalo', value: -2, test: rep => ({ skill: 'dipl', cd: 40 - int(rep), text: 'Conhecimento, Diplomacia, Guerra ou Nobreza evita' }) },
  falha: { label: 'Falhar em missão simples', value: -1 },
  falhaImportante: { label: 'Falhar em missão importante (2 ou 3)', value: -2, alt: -3 },
  falhaHistorica: { label: 'Falhar em feito histórico (4 ou 5)', value: -4, alt: -5 },
  traicao: { label: 'Traição (o alvo fica hostil)', value: -10, hostile: true }
});
export function normalizeReputation(raw = []) {
  return (Array.isArray(raw) ? raw : []).map(r => ({ id: clean(r?.id, 20), alvo: clean(r?.alvo), valor: Math.max(0, Math.min(99, int(r?.valor))), hostil: !!r?.hostil })).filter(r => r.id && r.alvo);
}
/** Aplica uma ação (ou um ajuste numérico) a um alvo. O valor nunca fica abaixo de 0. */
export function changeReputation(list, id, { action = '', alt = false, delta = null } = {}) {
  const a = REPUTATION_ACTIONS[action];
  const change = delta !== null ? int(delta) : a ? (alt && a.alt ? a.alt : a.value) : 0;
  return list.map(r => (r.id === id ? { ...r, valor: Math.max(0, Math.min(99, r.valor + change)), hostil: a?.hostile ? true : r.hostil } : r));
}
