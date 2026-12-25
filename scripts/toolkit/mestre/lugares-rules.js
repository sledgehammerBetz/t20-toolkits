/**
 * Lugares de Arton que mexem com magia e descanso (Atlas de Arton) — regras puras. O mestre marca o lugar na cena pelo
 * Painel do Mestre; sem marcar, nada muda.
 * - Áreas de caos arcano (p. 114): magia arcana pede Misticismo CD 25 + PM da magia; se falhar, 1d8 de efeito colateral.
 * - Campo de Restrição de Vectora (p. 168): o mesmo teste para encantamento, evocação, ilusão e transmutação.
 * - Salistick (p. 229): magia divina custa +1 PM, com variáveis no mínimo, e resistir a ela é sucesso automático.
 * - Galrasia (p. 352): descanso com +1 PV e +1 PM por nível, cura mágica em dobro e +5 em Fortitude contra doenças e
 *   venenos; magia de energia negativa pede Misticismo CD 20 + PM.
 * - Wynlla (p. 111): só importa para o poder Presente de Wynlla.
 * - Área desencantada (Ameaças de Arton p. 358): habilidades custam +1 PM e o descanso recupera PM em condição ruim.
 * - Comunidade: só importa para o poder Manha da Cidade (Guia de Deuses Menores p. 38).
 */
export const PLACES = Object.freeze({
  caos: { label: 'Área de caos arcano', page: 114, text: 'Magia arcana: Misticismo CD 25 + PM da magia. Se falhar, 1d8 de efeito colateral.' },
  vectora: { label: 'Vectora, Campo de Restrição', page: 168, text: 'Encantamento, evocação, ilusão e transmutação: Misticismo CD 25 + PM da magia para conjurar. Mesmo assim é ilegal.' },
  salistick: { label: 'Salistick', page: 229, text: 'Magia divina custa +1 PM, com cura, dano e duração no mínimo. Testes de resistência contra ela são sucesso automático.' },
  galrasia: { label: 'Galrasia', page: 352, text: 'Descanso com +1 PV e +1 PM por nível. Cura mágica em dobro. +5 em Fortitude contra doenças e venenos. Energia negativa: Misticismo CD 20 + PM da magia, com efeito mínimo.' },
  wynlla: { label: 'Wynlla', page: 111, text: 'Presente de Wynlla: os aprimoramentos das magias arcanas custam menos, no valor do atributo-chave.' },
  desencantada: { label: 'Área desencantada', page: 358, book: 'Ameaças de Arton', text: 'Habilidades e efeitos que custam PM custam +1 PM. O descanso recupera PM sempre como em condição ruim.' },
  comunidade: { label: 'Comunidade (vila ou cidade)', page: 38, book: 'Guia de Deuses Menores', text: 'Manha da Cidade: Sabedoria (mínimo 1) em Conhecimento, Investigação, Ladinagem e Nobreza, mesmo sem treino.' }
});
/** Fonte de um lugar, para as notas do chat. */
export const placeSource = id => `${PLACES[id].book ?? 'Atlas de Arton'} p. ${PLACES[id].page}`;
export const placeOf = id => (Object.hasOwn(PLACES, id ?? '') ? PLACES[id] : null);

const RESTRICTED = Object.freeze(['enc', 'evo', 'ilu', 'tra']);

/**
 * O que o lugar faz com uma magia: null, ou { cd, pm, text }. `cd`: Misticismo para conjurar (0: sem teste);
 * `pm`: custo a mais. `spell`: { type: 'arc'|'div'|'uni', school, cost, negative, heals }.
 */
export function placeSpell(id, { type = 'arc', school = '', cost = 0, negative = false, heals = false } = {}) {
  const pm = Math.max(0, Number(cost) || 0), either = type === 'uni' ? 'Magia universal: ' : '';
  if (id === 'caos' && type !== 'div') return { cd: 25 + pm, pm: 0, text: `${either && 'Magia universal: só se lançada como arcana. '}Se falhar, sai um efeito colateral em 1d8.` };
  if (id === 'vectora' && RESTRICTED.includes(school)) return { cd: 25 + pm, pm: 0, text: 'Magia restrita. Se falhar, não é conjurada; se passar, ainda é ilegal.' };
  if (id === 'salistick' && type === 'div') return { cd: 0, pm: 1, text: 'Cura, dano e duração no mínimo. Quem resiste passa automaticamente.' };
  if (id === 'salistick' && type === 'uni') return { cd: 0, pm: 0, text: 'Se lançada como divina: +1 PM, variáveis no mínimo, e quem resiste passa automaticamente.' };
  if (id === 'galrasia' && (negative || school === 'nec')) return { cd: 20 + pm, pm: 0, text: `${negative ? '' : 'Só se canaliza energia negativa. '}Se falhar, a magia não tem efeito e os PM são gastos; se passar, os efeitos variáveis ficam no mínimo.` };
  if (id === 'galrasia' && heals) return { cd: 0, pm: 0, text: 'Recupera o dobro de pontos de vida.' };
  return null;
}

/** Efeito colateral do caos arcano. `pm`: 'dobro' cobra outra vez, 'volta' devolve; `blast`: 4d6 de essência por círculo. */
export const CHAOS_EFFECTS = Object.freeze([
  { text: 'A magia falha. Os PM são gastos.' },
  { text: 'Funciona normalmente, mas gasta o dobro de PM.', pm: 'dobro' },
  { text: 'Afeta alvos diferentes, aleatoriamente; se for de área, a forma da área muda.' },
  { text: 'Tem o efeito oposto, se aplicável (cura em vez de dano).' },
  { text: 'Outra magia aleatória do mesmo círculo é lançada, mesmo não conhecida.' },
  { text: 'A magia falha e explode: 4d6 de essência por círculo no conjurador e em todos os adjacentes.', blast: true },
  { text: 'Recebe um aprimoramento aleatório sem custo, se aplicável.' },
  { text: 'Funciona normalmente, sem gastar PM, nem de aprimoramentos.', pm: 'volta' }
].map(Object.freeze));
export const chaosEffect = d8 => CHAOS_EFFECTS[Math.min(8, Math.max(1, Math.floor(d8))) - 1];

/** Descanso no lugar: extra por nível. */
export const placeRest = id => (id === 'galrasia' ? { pv: 1, pm: 1, label: 'Galrasia' } : id === 'desencantada' ? { pv: 0, pm: 0, pmRuim: true, label: 'Área desencantada' } : null);
