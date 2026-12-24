/**
 * Poderes de frade e deuses na Fabricação (Deuses de Arton p. 40 a 54). Funções puras.
 *
 * - Copista: com Escrever Pergaminho, dois pergaminhos ao mesmo tempo sem a penalidade, pagando os dois.
 * - Psicografia: pergaminho de qualquer magia divina dos círculos a que tem acesso, mesmo desconhecida, com CD +5.
 * - Cozinheiro da Abadia: dois pratos especiais em um, um teste só, com o custo dos dois. O livro não diz qual CD vale;
 *   aqui é a maior das duas.
 * - Zelador dos Vinhedos: poções com Ofício (cozinheiro), de magias conhecidas com alvo 1 criatura. Pode ser uma bebida
 *   especial: CD +5, soma o custo dela e dá os dois efeitos.
 * - Pratos divinos: só devotos do deus preparam (quem come não precisa ser devoto).
 */
export const PSICO_DC = 5;
export const DRINK_DC = 5;

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Prato divino → deus (Deuses de Arton p. 52 a 54). */
export const DIVINE_DISHES = Object.freeze({
  'Abraço da Noite': 'Tenebra', 'Assado de Entranhas': 'Megalokk', 'Bênção dos Mares': 'Oceano', 'Bolinho de Jade': 'Lin-Wu',
  'Bombas de Saber': 'Tanna-Toh', 'Caldo de Lena': 'Lena', 'Coragem de Sangue': 'Arsenal', 'Deleite Mágico': 'Wynna',
  'Frescor de Nimb': 'Nimb', 'Joia do Deserto': 'Azgher', 'Justos de Khalmyr': 'Khalmyr', 'Justos Virtuosos': 'Sszzaas',
  'Manjar da Paz': 'Marah', 'Ouro de Dragão': 'Kallyadranoch', 'Ovos de Raposa': 'Hyninn', 'Pão de Thwor': 'Thwor',
  'Presente da Terra': 'Allihanna', 'Renascer Gentil': 'Thyatis', 'Suflê Rubro': 'Aharadak', 'Tesouro de Valkaria': 'Valkaria'
});
const DISH_GOD = new Map(Object.entries(DIVINE_DISHES).map(([k, v]) => [fold(k), v]));

/** O deus do prato, ou '' se não é um prato divino. */
export const dishGod = name => DISH_GOD.get(fold(name)) ?? '';

/** `gods`: divindades do personagem (texto da ficha). Devolve o motivo de não poder preparar, ou ''. */
export function dishBlocked(name, gods = '') {
  const god = dishGod(name);
  if (!god) return '';
  const words = ` ${fold(gods).replace(/[^a-z-]+/g, ' ')} `;
  return words.includes(` ${fold(god)} `) ? '' : `${name} só pode ser preparado por devotos de ${god} (Deuses de Arton p. 53).`;
}

/** A magia tem alvo "1 criatura"? (Zelador dos Vinhedos). */
export const oneCreature = system => /^\s*(?:1|uma)\s+criatura\b/i.test(String(system?.alvo ?? ''));

/** Dois pratos em um: a maior CD e a soma dos preços. */
export const combinedDish = (a, b) => ({ dc: Math.max(Number(a?.dc) || 0, Number(b?.dc) || 0), price: (Number(a?.price) || 0) + (Number(b?.price) || 0) });

/** Soma dois benefícios de comida (ver foodBenefit). Dados no teste viram uma soma só. */
export function mergeBenefit(a, b) {
  if (!b) return a;
  const sum = k => (Number(a?.[k]) || 0) + (Number(b?.[k]) || 0);
  return {
    ...a, testDie: [a.testDie, b.testDie].filter(Boolean).join('+') || null,
    tempPV: sum('tempPV'), tempPM: sum('tempPM'), restPV: sum('restPV'), restPM: sum('restPM'),
    reminder: !!(a.reminder || b.reminder), changes: [...(a.changes ?? []), ...(b.changes ?? [])]
  };
}
