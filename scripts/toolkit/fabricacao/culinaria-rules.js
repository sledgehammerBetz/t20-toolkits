/**
 * Pratos especiais (Jogo do Ano p. 162 e Heróis de Arton p. 305–309). Regras puras, sem Foundry.
 * - `dishRecipe`: Culinária avançada (regra opcional): custo dos ingredientes e CD por prato, e uma receita serve até cinco.
 * - `dishChanges`: bônus fixos do prato, para o efeito da refeição do dia (vale com ou sem a regra opcional).
 */
import { fold } from '../core/t20.js';

export const BOOK = 'Heróis de Arton p. 307';
/** Tempero especial (p. 308): +5 na CD e uma porção de especiarias (T$ 100). */
export const SPICE = Object.freeze({ dc: 5, price: 100 });

const D = (cost, dc, changes = null, extra = {}) => Object.freeze({ cost, dc, changes, ...extra });
const skill = k => [`system.pericias.${k}.bonus`, 2];
const attrs = list => list.map(a => [`system.modificadores.pericias.atr.${a}`, '1d4']);

/** Tabela 4-8: custo dos ingredientes (T$), CD e bônus fixos `[chave, valor]`. Sem bônus: escolha do jogador ou texto. */
export const DISHES = Object.freeze({
  'assado de carnes': D(56, 25, [['system.modificadores.dano.cac', 2]]),
  balinhas: D(53, 25, [['system.modificadores.dano.mag', 2]]),
  'banquete dos herois': D(82, 30),
  'batata valkariana': D(4, 15),
  'bolo de cenoura': D(7, 20, [skill('perc')]),
  'bolo do panteao': D(121, 30),
  'ensopado reforcado': D(12, 20, [['system.attributes.movement.walk.bonus', -1.5]]),
  estrogonofe: D(22, 20, [skill('vont')]),
  futomaki: D(8, 20, [skill('dipl')]),
  'gorad quente': D(31, 25),
  gorvela: D(70, 30),
  'javali do bosque enevoado': D(38, 20, [['system.attributes.defesa.bonus', 2]]),
  'macarrao de yuvalin': D(10, 20),
  'manjar dos titas': D(91, 30, attrs(['for', 'des', 'con'])),
  'ovo de monstro frito': D(53, 25),
  'pao de queijo': D(7, 20, [skill('fort')]),
  'pavao celestial': D(85, 30, attrs(['int', 'sab', 'car'])),
  pizza: D(10, 20, [['system.modificadores.pericias.resistencia', 1]]),
  'porco deheoni': D(12, 20, [['system.modificadores.ataque.cac', 1]]),
  'prato do aventureiro': D(5, 15),
  'salada de salistick': D(8, 20, [['system.attributes.movement.walk.bonus', 1.5]]),
  'salada elfica': D(5, 20, [['system.modificadores.ataque.ad', 1]]),
  'salada imperial': D(15, 20, [skill('inic')]),
  sashimi: D(37, 25, [['system.modificadores.dano.ad', 2]]),
  'sopa de cogumelos': D(7, 20, [skill('mist')]),
  'sopa de peixe': D(8, 15),
  'torta de maca': D(4, 20)
});

/** Nomes que o compêndio do sistema usa para os mesmos pratos. */
const ALIASES = Object.freeze({ 'batata ambiciosa': 'batata valkariana', 'macarrao de mineiro': 'macarrao de yuvalin' });

export function dishOf(name) {
  const key = fold(name).replace(/\s*\(.*\)$/, '').trim();
  return DISHES[ALIASES[key] ?? key] ?? null;
}

/**
 * Receita com a Culinária avançada: `material` (T$ de ingredientes) no lugar de um terço do preço, CD da tabela e
 * `group` (uma fornada serve até cinco, sem −5). Prato fora da tabela fica igual: o mestre define.
 */
export function dishRecipe(recipe, { spice = false } = {}) {
  const dish = recipe?.kind === 'prato' ? dishOf(recipe.name) : null;
  if (!dish) return recipe;
  return { ...recipe, group: true, priced: true, dc: dish.dc + (spice ? SPICE.dc : 0), material: dish.cost + (spice ? SPICE.price : 0) };
}

/** Bônus fixos do prato como mudanças de efeito. `plus`: +1 de Mestre Cuca e +1 do Tempero especial, nos bônus de testes, dano e Defesa. */
export function dishChanges(name, { plus = 0 } = {}) {
  const list = dishOf(name)?.changes;
  if (!list) return [];
  return list.map(([key, value]) => ({
    key, mode: 2, priority: 0,
    value: key.includes('movement') || !plus ? String(value) : typeof value === 'string' ? `${value}+${plus}` : String(value + plus)
  }));
}

/** Benefício lido do texto, com o Tempero especial: PV e PM temporários +50%, e +1 no dado e na recuperação. */
export function spiceBenefit(benefit) {
  const out = { ...benefit };
  if (out.testDie) out.testDie = `${out.testDie}+1`;
  for (const k of ['tempPV', 'tempPM']) out[k] = Math.floor((out[k] || 0) * 1.5);
  for (const k of ['restPV', 'restPM']) if (out[k]) out[k] += 1;
  return out;
}
