/**
 * Condições da Dragão Brasil #219 (p. 60–63). Dados e regras puras, no formato das condições do sistema.
 * Regra opcional: só entram no menu do token com "Condições da Dragão Brasil" ligada nas Regras da mesa.
 *
 * Penalidades usam a chave `condi` do sistema, que guarda só a mais severa. Bônus de perícia (audacioso, disposto,
 * fortalecido e as versões fortes) também não se acumulam: `buffChanges` diz o que cada um soma, dado o que está ativo.
 */
export const BOOK = 'Dragão Brasil 219 p. 60–63';

const PHYSICAL = ['for', 'des', 'con'], MENTAL = ['int', 'sab', 'car'], ALL = [...PHYSICAL, ...MENTAL];
const CAR_SKILLS = ['ades', 'atua', 'dipl', 'enga', 'inti', 'joga'];
const add = (key, value) => ({ key, mode: 2, value: String(value), priority: 0 });
const force = key => ({ key, mode: 5, value: 'true', priority: 0 });
const immune = (...ids) => ids.map(id => add('system.tracos.ic.value', id));
const weak = type => force(`system.tracos.resistencias.${type}.vulnerabilidade`);

/** Bônus que não se acumulam: [atributos, valor, também vale em teste de atributo]. */
const BUFFS = Object.freeze({
  intrepido: [ALL, 5, false], audacioso: [ALL, 2, false],
  alentado: [MENTAL, 5, true], disposto: [MENTAL, 2, true],
  vigoroso: [PHYSICAL, 5, true], fortalecido: [PHYSICAL, 2, true]
});
export const BUFF_IDS = Object.freeze(Object.keys(BUFFS));

/** O que cada bônus ativo soma, sem acumular: por atributo, só o maior vale. `ids`: condições ativas. */
export function buffChanges(ids) {
  const on = BUFF_IDS.filter(id => ids.includes(id)), out = Object.fromEntries(on.map(id => [id, []]));
  for (const atr of ALL) for (const [kind, key] of [['skill', 'system.modificadores.pericias.atr'], ['test', 'system.modificadores.atributos']]) {
    const best = on.filter(id => BUFFS[id][0].includes(atr) && (kind === 'skill' || BUFFS[id][2])).sort((a, b) => BUFFS[b][1] - BUFFS[a][1])[0];
    if (best) out[best].push(add(`${key}.${atr}`, BUFFS[best][1]));
  }
  if (out.intrepido) out.intrepido.push(...immune('medo'));
  return out;
}

const def = (id, name, img, text, { changes = null, ...flags } = {}) => Object.freeze({
  id, name, img: `icons/svg/${img}.svg`, statuses: [id], duration: { rounds: 999 }, description: `<p>${text} (${BOOK})</p>`,
  flags: { tormenta20: { condition: true, durationScene: true, ...flags } }, changes: changes ?? buffChanges([id])[id] ?? []
});
const FROZEN_TEXT = 'cansaço, enfeitiçado, medo, sangrando e veneno';

export const DB_CONDITIONS = Object.freeze([
  def('abencoado', 'Abençoado', 'angel', 'Imune a efeitos de metabolismo, metamorfose, trevas e veneno. Se ficar decaído, perde as duas condições.',
    { ignoreImunity: true, changes: [...immune('metabolismo', 'metamorfose', 'veneno'), force('system.tracos.resistencias.trevas.imunidade')] }),
  def('absorvendo', 'Absorvendo', 'degen', 'Recupera PV igual à metade do dano que causa, até o seu nível.', { ignoreImunity: true }),
  def('alentado', 'Alentado', 'sun', '+5 em testes de Inteligência, Sabedoria e Carisma e das perícias desses atributos.', { category: 'mental' }),
  def('arrefecido', 'Arrefecido', 'ice-aura', 'Deslocamento −1,5m, sem habilidades que exigem liberdade de movimentos, vulnerável a frio e +2 em resistência a fogo. Molhado ou arrefecido de novo: congelado. Em chamas: perde as duas condições.',
    { category: 'metabolismo', changes: [add('system.attributes.movement.walk', '-1.5'), weak('frio')] }),
  def('audacioso', 'Audacioso', 'up', '+2 em testes de perícia. De novo: intrépido.', { category: 'mental', stack: 'intrepido' }),
  def('congelado', 'Congelado', 'frozen', `Paralisado, vulnerável a frio, +2 em resistência a fogo e imune a arrefecido, eletrizado, ${FROZEN_TEXT}. Em chamas: perde as duas condições e fica arrefecido.`,
    { childEffect: ['paralisado'], changes: [weak('frio'), ...immune('arrefecido', 'cansaco', 'eletrizado', 'enfeiticado', 'medo', 'sangrando', 'veneno')] }),
  def('decaido', 'Decaído', 'skull', 'Cura mágica de luz causa dano, e dano de trevas recupera PV (o inverso para mortos-vivos). Se ficar abençoado, perde as duas condições.'),
  def('disposto', 'Disposto', 'light', '+2 em testes de Inteligência, Sabedoria e Carisma e das perícias desses atributos. De novo: alentado.', { category: 'mental', stack: 'alentado' }),
  def('eletrificado', 'Eletrificado', 'lightning', 'Sofre 1d6 de eletricidade no início do turno. Uma ação padrão descarrega em metal ou no chão de terra. Molhado ou eletrificado de novo: eletrizado.',
    { changes: [add('dano', '1d6[eletricidade]')] }),
  def('eletrizado', 'Eletrizado', 'explosion', `Paralisado, vulnerável a eletricidade, +2 em resistência a ácido e imune a congelado, eletrificado, ${FROZEN_TEXT}. Acaba no fim da cena ou ao tocar algo sem metal ou óleo.`,
    { childEffect: ['paralisado'], changes: [weak('eletricidade'), ...immune('cansaco', 'congelado', 'eletrificado', 'enfeiticado', 'medo', 'sangrando', 'veneno')] }),
  def('fedido', 'Fedido', 'poison', '−5 em testes de Carisma e das perícias desse atributo.',
    { changes: [...CAR_SKILLS.map(k => ({ key: `system.pericias.${k}.condi`, mode: 3, value: '-5', priority: 0 })), add('system.modificadores.atributos.car', '-5')] }),
  def('fortalecido', 'Fortalecido', 'upgrade', '+2 em testes de Força, Destreza e Constituição e das perícias desses atributos. De novo: vigoroso.', { stack: 'vigoroso' }),
  def('intrepido', 'Intrépido', 'combat', '+5 em testes de perícia e imune a medo.', { category: 'mental' }),
  def('leve', 'Leve', 'wing', 'Sem penalidade de armadura em Acrobacia e Furtividade, e deslocamento +3m.',
    { ignoreImunity: true, changes: [...['acro', 'furt'].map(k => ({ key: `system.pericias.${k}.pda`, mode: 5, value: 'false', priority: 0 })), add('system.attributes.movement.walk', 3)] }),
  def('molhado', 'Molhado', 'waterfall', 'Vulnerável a eletricidade e frio, com resistência a fogo. Arrefecido: congelado. Eletrificado: eletrizado. Em chamas: perde as duas condições.',
    { changes: [weak('eletricidade'), weak('frio')] }),
  def('poderoso', 'Poderoso', 'aura', 'Habilidades custam −1 PM.', { category: 'mental' }),
  def('prevenido', 'Prevenido', 'shield', '+2 na Defesa durante a primeira rodada de combate.', { changes: [add('system.attributes.defesa.bonus', 2)] }),
  Object.freeze({ ...def('relaxado', 'Relaxado', 'sleep', 'Fortalecido, prevenido e veloz durante uma rodada.', { childEffect: ['fortalecido', 'prevenido', 'veloz'], durationScene: false }), duration: { rounds: 1 } }),
  def('restaurando', 'Restaurando', 'regen', 'Cura acelerada igual aos PV por nível da classe em que tem mais níveis.', { ignoreImunity: true }),
  def('veloz', 'Veloz', 'windmill', 'Deslocamentos dobrados e imunidade a efeitos negativos de movimento.',
    { ignoreImunity: true, changes: [...['walk', 'fly', 'swim', 'climb', 'burrow'].map(k => ({ key: `system.attributes.movement.${k}`, mode: 1, value: '2', priority: 30 })), ...immune('movimento')] }),
  def('vigoroso', 'Vigoroso', 'heal', '+5 em testes de Força, Destreza e Constituição e das perícias desses atributos.')
]);
export const DB_IDS = Object.freeze(DB_CONDITIONS.map(c => c.id));

/** Condição recebida uma segunda vez vira outra. */
const TWICE = Object.freeze({ audacioso: 'intrepido', disposto: 'alentado', fortalecido: 'vigoroso', arrefecido: 'congelado', eletrificado: 'eletrizado' });
/** Pares que reagem: [a, b, o que fica]. As duas saem. */
const PAIRS = Object.freeze([
  ['abencoado', 'decaido', null], ['emchamas', 'arrefecido', null], ['emchamas', 'molhado', null], ['emchamas', 'congelado', 'arrefecido'],
  ['molhado', 'arrefecido', 'congelado'], ['molhado', 'eletrificado', 'eletrizado']
]);
/** Condições (do sistema também) que podem reagir ao chegar. */
export const REACTIVE_IDS = Object.freeze([...new Set(PAIRS.flatMap(p => [p[0], p[1]]))]);

/** Chegou `id` em quem já tinha `others`: { remove, add } ou null. */
export function reactionOf(id, others = []) {
  const pair = PAIRS.find(([a, b]) => (a === id && others.includes(b)) || (b === id && others.includes(a)));
  return pair ? { remove: [pair[0], pair[1]], add: pair[2] } : null;
}
/** Recebeu `id` de novo. */
export const secondOf = id => (TWICE[id] ? { remove: [id], add: TWICE[id] } : null);

/** Absorvendo: metade do dano causado, até o nível. */
export const absorbed = (lost, level) => Math.max(0, Math.min(Number(level) || 0, Math.floor((Number(lost) || 0) / 2)));
/** Restaurando: PV por nível da classe com mais níveis. `classes`: [{ level, pv }]. */
export const regenPerTurn = classes => [...(classes ?? [])].sort((a, b) => b.level - a.level || b.pv - a.pv)[0]?.pv ?? 0;
