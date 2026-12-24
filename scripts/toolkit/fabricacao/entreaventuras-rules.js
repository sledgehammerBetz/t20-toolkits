/**
 * Tempo entre aventuras — regras puras (JdA p. 276–279): custo de vida, treinamento e busca.
 */
/** Marca dos efeitos que saem em *Fim da aventura* (castigos, ópera, dados de auxílio). */
export const ADVENTURE_EFFECT = 'castigo';

export const LIFESTYLES = Object.freeze([
  Object.freeze({ id: 'pobre', label: 'Pobre', cost: 10, rest: 'ruim', charisma: -2 }),
  Object.freeze({ id: 'medio', label: 'Médio', cost: 50, rest: 'normal', charisma: 0 }),
  Object.freeze({ id: 'rico', label: 'Rico', cost: 100, rest: 'confortável', charisma: 1 }),
  Object.freeze({ id: 'luxuoso', label: 'Luxuoso', cost: 200, rest: 'luxuosa', charisma: 2 })
]);

const half = level => Math.floor((Number(level) || 0) / 2);
export const trainingDC = level => 10 + half(level);
export const TRAINING_COST = 100; // T$ por nível, se o mestre cobrar
export const TRAINING_BENEFITS = Object.freeze([['pv', 'PV do próximo nível'], ['pm', 'PM do próximo nível'], ['habilidade', 'Habilidade de classe do próximo nível'], ['pericias', '+1 em todas as perícias']]);

/** Benefícios que ainda dá para escolher. `owned`: os já treinados neste nível. As perícias só antes de um nível par. */
export const trainingChoices = (level, owned = []) => TRAINING_BENEFITS.filter(([id]) => !owned.includes(id) && (id !== 'pericias' || (Number(level) + 1) % 2 === 0));

/** PV e PM que a classe dá no próximo nível. */
export const nextLevelGain = (cls, con = 0) => ({ pv: Math.max(1, (Number(cls?.pvPorNivel) || 0) + (Number(con) || 0)), pm: Math.max(0, Number(cls?.pmPorNivel) || 0) });

export const questDC = (level, bold = false) => 20 + half(level) + (bold ? 5 : 0);

/** Tabela 6-6: desafio da terceira perícia (2d12). */
export const QUEST_CHALLENGES = Object.freeze({
  2: ['mist', 'Decifrar uma runa'], 3: ['ades', 'Acalmar uma fera'], 4: ['conh', 'Traduzir um texto antigo'], 5: ['enga', 'Participar de uma intriga'],
  6: ['cura', 'Tratar um veneno'], 7: ['inic', 'Perseguir um bandido'], 8: ['inti', 'Negociar com um criminoso'], 9: ['inve', 'Descobrir uma localização'],
  10: ['refl', 'Evitar um desmoronamento'], 11: ['atle', 'Escalar um penhasco'], 12: ['perc', 'Evitar uma emboscada'], 13: ['sobr', 'Atravessar os ermos'],
  14: ['fort', 'Tolerar clima ruim'], 15: ['dipl', 'Negociar com um mercador'], 16: ['furt', 'Infiltrar-se num lugar'], 17: ['acro', 'Atravessar uma ravina'],
  18: ['intu', 'Elucidar um enigma'], 19: ['vont', 'Resistir a uma maldição'], 20: ['luta', 'Defender-se de um monstro'], 21: ['joga', 'Apostar com as fadas'],
  22: ['nobr', 'Participar de um baile'], 23: ['reli', 'Entender um presságio'], 24: ['guer', 'Atravessar um campo de batalha']
});

/** Resultado da busca pelos sucessos: { got, rewards, punishments }. Busca ousada rende uma recompensa a mais com 2 ou 3. */
export function questOutcome(successes, bold = false) {
  const n = Math.max(0, Math.min(3, Number(successes) || 0));
  return { got: n >= 2, rewards: n >= 2 ? n - 1 + (bold ? 1 : 0) : 0, punishments: n === 0 ? 1 : 0 };
}

/** Tabela 6-7 (1d6). */
export const REWARDS = Object.freeze([
  ['riqueza', 'Tesouro: riqueza', 'Role a coluna de riquezas do seu nível (Grupo, aba Tesouro).'],
  ['favor', 'Favor', 'Um NPC ou organização ajuda você por uma cena. Você decide o favor, com aprovação do mestre.'],
  ['item', 'Tesouro: item', 'Role a coluna de itens do seu nível (Grupo, aba Tesouro).'],
  ['informacao', 'Informação', 'Você decide a informação, com aprovação do mestre.'],
  ['ambos', 'Tesouro: riqueza e item', 'Role as duas colunas do seu nível (Grupo, aba Tesouro).'],
  ['poder', 'Poder', 'Um benefício de treinamento aleatório.']
]);
export const PUNISHMENTS = Object.freeze([
  ['ruina', 'Ruína menor', 'Perde dinheiro ou itens no valor de um quarto do dinheiro inicial do seu nível.'],
  ['abalo', 'Abalo', '−1 PM máximo por nível durante a próxima aventura.'],
  ['complicacao', 'Complicação', 'O mestre define: um inimigo, uma doença mágica...'],
  ['ferimento', 'Ferimento', '−1 PV máximo por nível durante a próxima aventura; cura não funciona contra isso.'],
  ['maldicao', 'Maldição', 'Um efeito da magia Rogar Maldição na próxima aventura.'],
  ['ruina-maior', 'Ruína maior', 'Perde dinheiro ou itens no valor de metade do dinheiro inicial do seu nível.']
]);
/** Valor da Ruína, em T$. */
export const ruinValue = (startMoney, major) => Math.floor((Number(startMoney) || 0) * (major ? 0.5 : 0.25));
