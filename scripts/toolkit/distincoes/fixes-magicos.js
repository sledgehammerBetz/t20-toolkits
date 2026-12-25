/**
 * Correções dos compêndios `equipamentos-magicos`, `pocoes` e `parceiros` do sistema (1.5.015) — dados puros.
 * Conferidas contra o Livro Básico Jogo do Ano (cap. 8 e parceiros). Cada uma só age onde acha a marca do erro.
 */
import { FLAGS_ONUSE, SAVES as SAVE_KEYS, bonus, change, create, fix, more, part, rolls, set, swap, use } from './fix-ops.js';

const MAGIC = 'tormenta20.equipamentos-magicos';
const item = (name, text, ...ops) => fix({ name, type: 'equipamento', pack: MAGIC, text }, ...ops);
const weapon = (name, text, ...ops) => fix({ name, type: 'arma', pack: MAGIC, text }, ...ops);
const potion = (name, text, ...ops) => fix({ name, type: 'consumivel', pack: 'tormenta20.pocoes', text }, ...ops);
const partner = (name, text, ...ops) => fix({ name, type: 'poder', pack: 'tormenta20.parceiros', text }, ...ops);

const DEF = 'system.attributes.defesa.bonus', SAVES = 'system.modificadores.pericias.resistencia', WALK = 'system.attributes.movement.walk', CLIMB = 'system.attributes.movement.climb';
/** Efeito para marcar na janela: `where` = 'attack' | 'spell' | 'skill'. */
const onUse = (name, where, list, extra = {}) => create(name, list, { ...FLAGS_ONUSE, [where]: true, ...extra });
/** Só aparece nas magias (ou perícias) que o texto cita. */
const only = (name, items) => set(name, { onuse: true, items: '' }, { flags: { items } });
/** Vinha desligado: o bônus vale enquanto o item está vestido. */
const turnOn = name => set(name, { disabled: true, onuse: false }, { disabled: false });

export const MAGIC_FIXES = Object.freeze([
  // Acessórios (JdA p. 341–346)
  item('Anel da Energia', 'faltavam os +5 PM', create('Anel da Energia', [['system.attributes.pm.bonus.total', '5']])),
  item('Anel da Vitalidade', 'faltavam os +10 PV', create('Anel da Vitalidade', [['system.attributes.pv.bonus.total', '10']])),
  item('Anel de Telecinesia', 'o desconto vale só para Telecinesia', only('Anel de Telecinesia', 'Telecinésia;Telecinesia')),
  item('Botas Velozes', 'faltavam os +3m de deslocamento', create('Botas Velozes', [[`${WALK}.bonus`, '3']])),
  item('Faixas do Pugilista', 'o +2 vale só com ataque desarmado: agora se marca na janela do ataque',
    set('Faixas do Pugilista', { transfer: true, onuse: false }, {
      name: 'Faixas do Pugilista (ataque desarmado)', disabled: true, flags: { ...FLAGS_ONUSE, attack: true },
      changes: [['ataque', '2'], ['dano', '2']].map(([key, value]) => ({ key, mode: 2, value, priority: null }))
    })),
  item('Manto da Aranha', 'faltavam a escalada, o +5 contra venenos e o desconto em Teia',
    // Escalada igual ao deslocamento terrestre: base 1 (o sistema só calcula acima de 0) e o resto pela fórmula.
    create('Manto da Aranha: escalada', [[`${CLIMB}.base`, '1', 5], [`${CLIMB}.bonus`, '@attributes.movement.walk.base - 1']]),
    onUse('Manto da Aranha: resistência a veneno', 'skill', [['roll', '5']], { items: 'Fortitude;Reflexos;Vontade' }),
    onUse('Manto da Aranha: Teia −1 PM (se já conhece)', 'spell', [], { items: 'Teia', custo: '-1' })),
  item('Manto da Resistência', 'o +2 em resistência vinha desligado', turnOn('Manto da Resistência')),
  item('Manto Élfico', 'o +5 vale só para Furtividade', only('Manto Élfico', 'Furtividade')),
  item('Orbe das Tempestades', 'o desconto vale só para as duas magias do orbe', only('Orbe das Tempestades', 'Controlar o Clima;Fúria do Panteão')),
  item('Pingente da Saúde', 'faltava a imunidade a doenças e venenos',
    create('Pingente da Saúde', ['veneno', 'envenenado', 'doente'].map(c => ['system.tracos.ic.value', c]))),
  // Armaduras e escudos (JdA p. 339–340)
  item('Armadura da Luz', 'a RD é igual ao Carisma', change('system.tracos.resistencias.dano.value', '', 'max(0, @car)')),
  item('Carapaça Demoníaca', 'faltava o +1d8 de trevas nos ataques corpo a corpo', onUse('Carapaça Demoníaca (devoto de energia negativa)', 'attack', [['dano', '1d8[trevas]']])),
  item('Couraça do Comando', 'os bônus vinham desligados', turnOn('Couraça do Comando'), turnOn('Defensora'), turnOn('Banhada a ouro')),
  item('Escudo do Leão', 'a mordida (2 PM, 2d6+2 de perfuração) não rolava: use o escudo na ficha para morder',
    use(2), rolls([{ name: 'Mordida', key: 'dano0', type: 'dano', parts: [['2d6+2', 'perfuracao', '']], versatil: '' }]),
    set('Mordida', { onuse: true }, { transfer: false, changes: [], flags: { onuse: false } })),
  item('Escudo do Eclipse', 'o dano extra é de trevas', change('dano', '1d8', '1d8[trevas]')),
  // Armas (JdA p. 336–338)
  weapon('Cajado da Destruição', 'faltava o +1 por dado nas magias de dano', onUse('Cajado da Destruição: +1 por dado de dano', 'spell', [['dano', 'd*1', 0]])),
  weapon('Cajado da Vida', 'faltava o +2 por dado nas magias de cura', onUse('Cajado da Vida: +2 por dado de cura', 'spell', [['dano', 'd*2', 0]])),
  weapon('Cajado do Poder', 'faltavam o desconto de 1 PM e o aumento da CD (+3, com o do cajado arcano)',
    onUse('Cajado do Poder: magias arcanas −1 PM e CD +3', 'spell', [['cd', '3']], { custo: '-1' })),
  weapon('Maça do Terror', 'faltava o desconto em Amedrontar', onUse('Maça do Terror: Amedrontar −1 PM (se já conhece)', 'spell', [], { items: 'Amedrontar', custo: '-1' })),
  weapon('Espada Sortuda', 'faltava o +2 em testes de resistência', create('Espada Sortuda', [[SAVES, '2']])),
  weapon('Espada Baronial', 'causa corte, não impacto; faltava o +1 por código de conduta, devoção a Khalmyr e Nobreza',
    part('dano', 0, ['1d8', 'impacto'], ['1d8', 'corte']), part('dano', 2, ['1', 'impacto'], ['1', 'corte']),
    onUse('Espada Baronial: +1 por código de conduta, devoto de Khalmyr e treinado em Nobreza', 'attack', [['ataque', '1'], ['dano', '1']], { aumenta: true, items: 'Espada Baronial' })),
  weapon('Vingadora Sagrada', 'faltavam Luta no ataque e Força no dano, que é de corte',
    part('ataque', 1, ['', ''], ['luta', '']), part('dano', 0, ['1d8', 'impacto'], ['1d8', 'corte']), part('dano', 1, ['', ''], ['@for', '']), part('dano', 2, ['+7', 'impacto'], ['+7', 'corte'])),
  // Poções (JdA p. 341)
  potion('Poção de Disfarce Ilusório', 'faltava o +10 em Enganação, só depois de beber', more('XyEPRdwfBhn1TavM', bonus('enga'), '10'),
    set('Poção de Disfarce Ilusório', { transfer: true }, { transfer: false })),
  potion('Poção de Escudo da Fé (cena)', 'o +2 na Defesa entra ao beber',
    swap('P5zOLoymH3TkghzN', [DEF, 2, '0'], [DEF, 2, '2']), swap('mPPiFWoGZuYQ5O6N', [DEF, 2, '2'], [DEF, 2, '0'])),
  potion('Óleo de Armamento da Natureza', 'o passo de dano não aparecia no ataque',
    swap('vC7DEeDcbkAuLq6G', ['passos', 2, '1'], ['passos', 0, '1']), set('Óleo de Armamento da Natureza', { onuse: false }, { flags: { onuse: true, attack: true } })),
  // Parceiros (JdA p. 260–262)
  partner('Montaria: Trobo', 'mestre dá +5 nas três resistências, não +15 em Fortitude',
    set('Montaria: Trobo Mestre', { repetida: bonus('fort') }, { changes: [...SAVE_KEYS.map(k => [bonus(k), 2, '5']), [`${WALK}.base`, 5, '12']].map(([key, mode, value]) => ({ key, mode, value, priority: null })) })),
  partner('Montaria: Cavalo', 'o iniciante não dava os 12m; o +2 do mestre vale em qualquer ataque',
    change('system. attributes.movement.walk', '12', { key: `${WALK}.base` }), change('system.modificadores.ataque.cac', '2', { key: 'system.modificadores.ataque.geral' })),
  partner('Montaria: Cão de Caça', 'mestre: o deslocamento muda para 12m, não soma 12m', swap('iMmN2KMpSyBGdL1k', [`${WALK}.base`, 2, '12'], [`${WALK}.base`, 5, '12'])),
  partner('Montaria: Lobo-das-Cavernas', 'mestre: o deslocamento muda para 15m, não soma 15m', swap('xYvP5PZPCUy3UdWP', [`${WALK}.base`, 2, '15'], [`${WALK}.base`, 5, '15']))
]);
