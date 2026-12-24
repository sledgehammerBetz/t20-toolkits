/**
 * Serviços — regras puras (JdA Tabela 3-6 e p. 163). Preços em T$.
 * Magia encomendada: PM² × T$ 10. A tabela do JdA (T$ 10, 90 e 360 para 1º, 2º e 3º círculos) segue a mesma conta, que
 * o FAQ dá para magias com aprimoramentos.
 */
export const STAYS = Object.freeze([
  Object.freeze({ id: 'comum', label: 'Comum', price: 0.5, rest: 1 }),
  Object.freeze({ id: 'confortavel', label: 'Confortável', price: 4, rest: 2 }),
  Object.freeze({ id: 'luxuosa', label: 'Luxuosa', price: 20, rest: 3 })
]);
export const FARES = Object.freeze([
  Object.freeze({ id: 'terrestre', label: 'Carroça', price: 0.5 }),
  Object.freeze({ id: 'maritima', label: 'Navio', price: 0.1 }),
  Object.freeze({ id: 'aerea', label: 'Balão goblin', price: 10, note: 'A cada 100 km, 1 chance em 20 de queda (não fatal).' }),
  Object.freeze({ id: 'mensageiro', label: 'Mensageiro', price: 0.5 })
]);
export const HEALER_PRICE = 5;

/**
 * Pequenos luxos (Heróis de Arton p. 229 e 239). `days`: por quantos dias vale (1 = hoje); sem ele, até o fim da aventura.
 * `changes`: bônus fixos; `devout`: só para devotos. `use`: bônus que aparece desmarcado na janela de uso; `dice`: quantos dados de auxílio; `pm`: PM máximos.
 */
export const TREATS = Object.freeze([
  Object.freeze({ id: 'banho', label: 'Banho quente', price: 10, days: 2, use: 'skill', key: 'roll', value: '1d6', text: '+1d6 no próximo teste de resistência, até o fim de amanhã.' }),
  Object.freeze({ id: 'bigode', label: 'Bigode encerado', price: 20, days: 1, text: 'A primeira criatura inteligente que usar contra você um efeito com teste de Vontade faz antes um teste de Vontade (CD Car) ou perde a ação. Uma vez por cena.' }),
  Object.freeze({ id: 'instrucao', label: 'Instrução marcial', price: 300, dice: '1d4', use: 'attack', key: 'ataque', value: '1d4', text: 'Gaste 1d4 para somar num teste de ataque, até o fim da aventura.' }),
  Object.freeze({ id: 'maquiagem', label: 'Maquiagem profissional', price: 30, days: 1, text: 'No primeiro teste de Diplomacia para mudar atitude de cada cena, role dois dados e use o melhor.' }),
  Object.freeze({ id: 'opera', label: 'Ópera', price: 200, pm: '1d4', skills: ['atua', 'conh'], text: '+1d4 PM até o fim da aventura, para quem é treinado em Atuação ou Conhecimento.' }),
  Object.freeze({ id: 'sarau', label: 'Sarau informativo', price: 150, dice: '1d4', use: 'skill', key: 'roll', value: '1d4', text: 'Gaste 1d4 para somar num teste de Conhecimento ou Nobreza, até o fim da aventura.' }),
  // Deuses de Arton p. 54, só para devotos, num templo do próprio deus.
  Object.freeze({ id: 'cerimonia', label: 'Cerimônia religiosa', price: 20, devout: true, changes: Object.freeze([['system.pericias.reli.bonus', 1], ['system.pericias.vont.bonus', 1], ['system.attributes.pm.bonus.total', 2]]), text: '+1 em Religião e Vontade e +2 PM até o fim da aventura, num templo do seu deus.' }),
  Object.freeze({ id: 'sacramento', label: 'Sacramento', price: 50, devout: true, text: 'Escolha uma magia divina de 1º círculo: até o fim da aventura, lance-a uma vez, sem aprimoramentos, por 2 PM (Sab).' })
]);

const whole = (v, min = 1) => Math.max(min, Math.floor(Number(v) || 0));
const money = v => Math.round(v * 100) / 100;

/** Orçamento: { title, price, detail, note?, rest?, care? } ou null. */
export function serviceQuote(kind, { stay = 'comum', care = false, fare = 'terrestre', km = 1, pm = 1, treat = 'banho' } = {}) {
  if (kind === 'treat') {
    const t = TREATS.find(x => x.id === treat);
    return t ? { title: t.label, price: t.price, detail: t.label.toLowerCase(), note: t.text, treat: t } : null;
  }
  if (kind === 'stay') {
    const s = STAYS.find(x => x.id === stay);
    return s ? { title: `Estadia ${s.label.toLowerCase()}`, price: money(s.price + (care ? HEALER_PRICE : 0)), detail: care ? 'uma noite, com curandeiro' : 'uma noite', rest: s.rest, care: !!care } : null;
  }
  if (kind === 'fare') {
    const f = FARES.find(x => x.id === fare);
    const n = whole(km);
    return f ? { title: f.label, price: money(f.price * n), detail: `${n} km`, note: f.note ?? '' } : null;
  }
  if (kind === 'healer') return { title: 'Curandeiro', price: HEALER_PRICE, detail: 'tratamento de doença ou veneno' };
  if (kind === 'spell') { const n = whole(pm); return { title: 'Magia encomendada', price: n * n * 10, detail: `${n} PM` }; }
  return null;
}

/** Quedas do balão: um teste de 1 em 20 a cada 100 km completos. */
export const balloonChecks = km => Math.floor(whole(km, 0) / 100);
