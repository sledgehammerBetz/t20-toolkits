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

const whole = (v, min = 1) => Math.max(min, Math.floor(Number(v) || 0));
const money = v => Math.round(v * 100) / 100;

/** Orçamento: { title, price, detail, note?, rest?, care? } ou null. */
export function serviceQuote(kind, { stay = 'comum', care = false, fare = 'terrestre', km = 1, pm = 1 } = {}) {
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
