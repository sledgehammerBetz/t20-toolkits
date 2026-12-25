/** Clima, viagem, objetos e morte por velhice — regras puras (JdA p. 239, 267 e 270; Heróis de Arton p. 291). */
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };

/** `perc` em Percepção, `ranged` em ataques à distância, `hazard`: perigo do Toolkit que vale por rodada. */
export const WEATHER = deep({
  chuva: { label: 'Chuva', perc: -5, ranged: -2, text: 'Inclui vento forte: 50% de chance por rodada de apagar chamas e dispersar névoas.' },
  ventoforte: { label: 'Vento forte', perc: 0, ranged: -2, text: '50% de chance por rodada de apagar chamas e dispersar névoas.' },
  vendaval: { label: 'Vendaval', perc: 0, ranged: -5, text: 'Apaga chamas e dispersa névoas.' },
  neve: { label: 'Neve', perc: -5, ranged: -2, text: 'Como chuva, e o chão coberto é terreno difícil.' },
  granizo: { label: 'Granizo', perc: -5, ranged: -2, hazard: 'granizo', text: 'Como chuva, e 1 ponto de dano de impacto por rodada em todos.' },
  tempestade: { label: 'Tempestade', perc: -10, ranged: -5, hazard: 'raio', text: 'Inclui vendaval. A cada rodada, 10% de chance de um raio (8d10 de eletricidade) numa criatura aleatória.' },
  neblina: { label: 'Neblina', perc: 0, ranged: 0, text: 'Todos têm camuflagem leve. Espessa: camuflagem leve a 1,5 m e total além disso.' },
  furacao: { label: 'Furacão', perc: 0, ranged: 0, noRanged: true, hazard: 'furacao', text: 'Ataques à distância são impossíveis.' },
  tornado: { label: 'Tornado', perc: 0, ranged: 0, noRanged: true, hazard: 'tornado', text: 'Ataques à distância são impossíveis.' }
});

export function weatherChanges(id) {
  const w = WEATHER[id];
  return !w ? [] : [w.perc ? { key: 'system.pericias.perc.bonus', mode: 2, value: String(w.perc) } : null, w.ranged ? { key: 'system.modificadores.ataque.ad', mode: 2, value: String(w.ranged) } : null].filter(Boolean);
}

/** Viagem (JdA p. 270). `speed` em metros. Devolve { perHour, perDay, days, march } para `km`, com 8 horas por dia (`hours` a mais é marcha forçada). */
export function travel({ speed = 9, km = 0, difficult = false, weather = false, forced = 0 } = {}) {
  const cut = (difficult ? 0.5 : 1) * (weather ? 0.5 : 1);
  const perHour = Math.max(0, Number(speed) || 0) * 0.5 * cut, hours = Math.max(0, Math.min(8, Math.floor(Number(forced) || 0)));
  const perDay = perHour * (8 + hours);
  return { perHour, perDay, march: hours, days: perDay && km > 0 ? Math.ceil(km / perDay - 1e-9) : 0 };
}
/** CD de Sobrevivência pelo terreno, para não se perder, e a de notar que se perdeu. */
export const noticeLostDC = days => Math.max(1, 20 - Math.max(0, Math.floor(Number(days) || 0)));

/** Objetos (JdA Tabela 5-4; parede de pedra, p. 188). [Defesa, RD, PV]. */
export const OBJECTS = deep({
  porta: ['Porta de madeira', 8, 5, 20], pedra: ['Porta de pedra', 8, 8, 100], ferro: ['Porta de ferro', 8, 10, 100],
  parede: ['Parede de pedra (3 m)', 8, 8, 50], cadeira: ['Cadeira', 12, 5, 5], barril: ['Barril', 10, 5, 10], carroca: ['Carroça', 8, 5, 50],
  casebre: ['Casebre', 5, 5, 100], celeiro: ['Celeiro', 0, 5, 200], corda: ['Corda', 15, 0, 2], corrente: ['Corrente', 15, 10, 2], pergaminho: ['Pergaminho', 15, 0, 1]
});
/** Item mágico tem RD e PV a mais: menor 10, médio 20, maior 40. */
export const MAGIC_TOUGH = Object.freeze({ '': 0, menor: 10, medio: 20, maior: 40 });
export function objectStats(id, { magic = '', moving = false, count = 1 } = {}) {
  const o = OBJECTS[id];
  if (!o) return null;
  const extra = MAGIC_TOUGH[magic] ?? 0;
  return { label: o[0], def: o[1] + (moving ? 5 : 0), rd: o[2] + extra, pv: o[3] * Math.max(1, Math.floor(Number(count) || 1)) + extra };
}

/** CD fixa das magias lançadas de itens (regra do livro original, p. 319). */
export const ITEM_DC = Object.freeze({ menor: 20, medio: 25, maior: 30 });
/** Categoria de um item mágico: pelos encantos (1, 2, 3 ou mais) ou, sem eles, pelo preço dos acessórios. */
export function magicTier({ enchants = 0, price = 0 } = {}) {
  if (enchants) return enchants >= 3 ? 'maior' : enchants === 2 ? 'medio' : 'menor';
  return price > 30000 ? 'maior' : price > 9000 ? 'medio' : 'menor';
}

/** Morte por velhice: velho morre com 1; ancião, com 1 a 3. */
export const dyingOfAge = (band, d20) => d20 <= (band === 'anciao' ? 3 : band === 'velho' ? 1 : 0);
/** Faixa pela quantidade de complicações de idade: três, velho; quatro ou mais, ancião. */
export const ageFrom = count => (count >= 4 ? 'anciao' : count === 3 ? 'velho' : '');

/** Barril Gigante (Deuses de Arton p. 312). `save`: Fortitude contra a CD do gigante. */
export const BARREL = deep({
  aguardente: { label: 'Aguardente', area: true, text: 'Cone de 6 m: enjoado (Fortitude reduz para 1 rodada).' },
  dilinio: { label: 'Dilínio', text: 'O gigante recebe redução de dano 5/mágico até o fim da cena.', changes: [['system.tracos.resistencias.dano.bonus', 5]] },
  hidromel: { label: 'Hidromel', area: true, text: 'Raio de 3 m: +2 em ataque e dano na cena, mas confuso por 1d2 rodadas (Fortitude evita).', changes: [['system.modificadores.ataque.geral', 2], ['system.modificadores.dano.geral', 2]] },
  rum: { label: 'Rum', text: 'Imune a fadiga e metabolismo por 1d4+1 rodadas; depois, fraco.' },
  sidra: { label: 'Sidra', area: true, text: 'Jato em uma criatura: 1d8+15 de impacto e atordoado por 1 rodada, uma vez por cena (Fortitude reduz à metade e evita).' },
  vinho: { label: 'Vinho', text: 'Cura acelerada 5 e −5 em Vontade até o fim da cena.', changes: [['system.pericias.vont.bonus', -5]] }
});
