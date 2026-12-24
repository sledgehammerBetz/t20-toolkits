/**
 * Equipamento inicial (Tormenta20 JdA, cap. 3, p. 140). Funções puras.
 * - Todo personagem de 1º nível começa com os itens da origem, mais: mochila, saco de dormir e traje de viajante;
 *   uma arma simples (e uma marcial, se tiver proficiência); armadura de couro, couro batido ou gibão de peles
 *   (brunea, se tiver proficiência com armaduras pesadas); escudo leve se tiver proficiência com escudos.
 *   Arcanistas começam sem armadura. Mais T$ 4d6 para comprar itens ou guardar.
 * - Personagens acima do 1º nível começam com o dinheiro da Tabela 3-1 em vez dos T$ 4d6.
 * Proficiências das classes: JdA (cap. 1), Heróis de Arton (classes variantes e Treinador), Deuses de Arton (Frade)
 * e Dragão Brasil (Miragem e Samurai da #199, Místico da #233). "Como o X básico" vira a do X.
 */
import { fold } from '../core/t20.js';

const P = (marcial = false, pesada = false, escudo = false, extra = {}) => Object.freeze({ marcial, pesada, escudo, ...extra });

/** Proficiências por classe (nome normalizado). Desconhecida → sem proficiências extras e aviso. */
export const CLASS_PROFICIENCIES = Object.freeze({
  arcanista: P(false, false, false, { noArmor: true }),
  barbaro: P(true, false, true),
  bardo: P(true),
  bucaneiro: P(true),
  cacador: P(true, false, true),
  cavaleiro: P(true, true, true),
  clerigo: P(false, true, true),
  druida: P(false, false, true),
  guerreiro: P(true, true, true),
  inventor: P(),
  ladino: P(),
  lutador: P(),
  nobre: P(true, true, true),
  paladino: P(true, true, true),
  // Heróis de Arton
  alquimista: P(),
  atleta: P(),
  burgues: P(),
  duelista: P(true),                       // como o bucaneiro
  ermitao: P(),
  inovador: P(true, true, true),           // como o guerreiro
  'machado de pedra': P(false, false, true),
  magimarcialista: P(true),                // como o bardo
  necromante: P(false, false, false, { noArmor: true }), // como o arcanista
  santo: P(true, true, true),              // como o paladino
  seteiro: P(true),
  usurpador: P(),
  vassalo: P(true, false, true),
  ventanista: P(),                         // como o ladino
  treinador: P(),
  // Deuses de Arton e Dragão Brasil 199
  frade: P(),
  miragem: P(true, false, true),
  mistico: P(true),
  samurai: P(true, true, false),
  // Dragão Brasil #222, #223 e #231, e Almanaque Dragão Brasil (Dobrador)
  comandante: P(true, true, true),         // como o nobre
  sentinela: P(true),                      // Caminho do Sentinela: começa com armadura leve
  capanga: P(),                            // como o ladino
  cruzado: P(true, true, true),
  'miragem (cacador)': P(true, false, true), // como o caçador
  dobrador: P()
});

export const KIT_ITEMS = Object.freeze(['Mochila', 'Saco de Dormir', 'Traje de viajante']);
export const LIGHT_ARMORS = Object.freeze(['Armadura de couro', 'Couro batido', 'Gibão de peles']);
export const HEAVY_START = 'Brunea';
export const START_SHIELD = 'Escudo leve';

/** Tabela 3-1: dinheiro inicial por nível (1º nível rola 4d6). */
export const STARTING_MONEY = Object.freeze({
  1: '4d6', 2: 300, 3: 600, 4: 1000, 5: 2000, 6: 3000, 7: 5000, 8: 7000, 9: 10000, 10: 13000,
  11: 19000, 12: 27000, 13: 36000, 14: 49000, 15: 66000, 16: 88000, 17: 110000, 18: 150000, 19: 200000, 20: 260000
});

export function startingMoney(level = 1) {
  const l = Math.max(1, Math.min(20, Math.floor(Number(level) || 1)));
  return STARTING_MONEY[l];
}

export function classProficiencies(className) {
  const p = CLASS_PROFICIENCIES[fold(className ?? '')];
  return p ? { ...p, known: true } : { ...P(), known: false };
}

/**
 * Vagas de equipamento inicial da classe.
 * @returns {{id:string, label:string, kind:'fixed'|'weapon'|'armor'|'shield', item?:string, prof?:string[], options?:string[]}[]}
 */
export function startingSlots(className) {
  const p = classProficiencies(className);
  const slots = KIT_ITEMS.map((item, i) => ({ id: `kit${i}`, label: item, kind: 'fixed', item }));
  slots.push({ id: 'simples', label: 'Arma simples', kind: 'weapon', prof: ['simples'] });
  if (p.marcial) slots.push({ id: 'marcial', label: 'Arma marcial', kind: 'weapon', prof: ['marcial'] });
  if (!p.noArmor) slots.push({ id: 'armadura', label: p.pesada ? 'Armadura (leve ou brunea)' : 'Armadura leve', kind: 'armor', options: p.pesada ? [...LIGHT_ARMORS, HEAVY_START] : [...LIGHT_ARMORS] });
  if (p.escudo) slots.push({ id: 'escudo', label: START_SHIELD, kind: 'shield', item: START_SHIELD });
  return slots;
}

/** Preço em TC (preço do item em T$, com centavos de TC). */
const tc = price => Math.round((Number(price) || 0) * 10);

/**
 * Carrinho de compras do dinheiro inicial.
 * @param {{price:number, qty?:number}[]} lines
 * @param {number} budgetTP  dinheiro disponível em T$
 */
export function cartSummary(lines = [], budgetTP = 0) {
  const spentTC = lines.reduce((s, l) => s + tc(l.price) * Math.max(1, Math.floor(Number(l.qty) || 1)), 0);
  const budgetTC = tc(budgetTP);
  return { spentTC, budgetTC, leftTC: budgetTC - spentTC, ok: spentTC <= budgetTC };
}

/** Sobra em TC → moedas (T$ e TC). */
export function leftoverCoins(leftTC) {
  const v = Math.max(0, Math.floor(Number(leftTC) || 0));
  return { tp: Math.floor(v / 10), tc: v % 10 };
}

/**
 * Itens que podem ser comprados no início: equipamento comum, sem itens mágicos nem de criaturas.
 * Compêndios de suplemento (Ameaças de Arton etc.) misturam itens comuns e mágicos: os mágicos vêm marcados pela pasta (`magic`).
 */
export function buyable(gear = []) {
  const seen = new Set();
  return gear.filter(g => ['arma', 'equipamento', 'consumivel'].includes(g.type) && Number(g.price) > 0 && !g.magic
    && !/magic|habilidad|criatura|pocoes|parceiro/i.test(g.pack ?? '')
    && !seen.has(g.key) && seen.add(g.key));
}
