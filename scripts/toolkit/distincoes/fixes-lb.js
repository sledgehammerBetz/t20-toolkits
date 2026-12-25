/**
 * Correções dos compêndios `poderes`, `equipamentos` e `racas` do sistema (1.5.015) — dados puros.
 * Conferidas contra o Livro Básico Jogo do Ano. Cada uma só age onde acha a marca do erro (ver distincoes-rules.js).
 */
import { FLAGS_ONUSE, bonus, change, changes, add, set, create, fix } from './fix-ops.js';

const POWERS = 'tormenta20.poderes', GEAR = 'tormenta20.equipamentos';
const power = (name, text, ...ops) => fix({ name, type: 'poder', pack: POWERS, text }, ...ops);
const gear = (name, type, text, ...ops) => fix({ name, type, pack: GEAR, text }, ...ops);
const DEF = 'system.attributes.defesa.bonus', IC = 'system.tracos.ic.value', SENSES = 'system.attributes.sentidos.value', WALK = 'system.attributes.movement';
/** "Pode usar A em vez de B": soma só a diferença, se for a favor. */
const instead = (a, b) => `max(0, @${a} - @${b})`;

export const POWER_FIXES = Object.freeze([
  // Raças (JdA p. 20–31)
  power('Herança Divina', 'suraggel enxerga no escuro, não só na penumbra', change(SENSES, 'penumbra', 'escuro')),
  power('Conhecimento das Rochas', 'faltava a visão no escuro', create('Visão no escuro', [[SENSES, 'escuro']])),
  power('Mestre do Tridente', 'o +2 é no dano, não no ataque', change('ataque', '2', { key: 'dano' })),
  power('Pequeno e Rechonchudo', 'deslocamento 6m, tamanho Pequeno e Destreza em Atletismo',
    create('Hynne: deslocamento, tamanho e Atletismo', [[`${WALK}.walk.base`, '6', 5], ['system.tracos.tamanho', 'peq', 5], [bonus('atle'), instead('des', 'for')]])),
  // Classes (JdA p. 35–84)
  power('Familiar Rato', 'usa o atributo-chave em Fortitude (o item trazia o efeito da borboleta)',
    change('cd', '1', { key: bonus('fort'), value: instead('atributoChave', 'con') }),
    set('Familiar Borboleta: Aumenta a CD dos testes de vontade das suas magias em +1.', { onuse: true }, { name: 'Familiar Rato', transfer: true, disabled: false, flags: { onuse: false, spell: false } })),
  power('Familiar Corvo', 'os dois dados aparecem nos testes de Misticismo e Vontade, não nas magias',
    set('Familiar Corvo: Você pode pagar +1PM para rolar dois dados e usar o melhor resultado em um teste de misticismo ou vontade.', { spell: true }, { flags: { spell: false, skill: true, items: 'Misticismo;Vontade' } })),
  power('Familiar Gato', 'faltava a visão no escuro', create('Visão no escuro', [[SENSES, 'escuro']])),
  power('Redução de Dano', 'para em RD 10 (no 20º nível chegava a 12)',
    change('system.tracos.resistencias.dano.bonus', 'floor((@nvl.barbaro - 5)/3) * 2 + 2', 'min(10, floor((@nvl.barbaro - 5)/3) * 2 + 2)')),
  power('Fúria da Savana', 'o bônus é no ataque à distância; faltavam os +3m de deslocamento',
    change('system.modificadores.ataque.cac', '1', { key: 'system.modificadores.ataque.ad' }),
    create('Fúria da Savana: deslocamento', [[`${WALK}.walk.bonus`, '3']])),
  power('Folião', 'o +2 não aparecia na janela do teste', change('system.modificadores.pericias.car', '2', { key: 'roll' }),
    set('Folião', { transfer: false, onuse: true }, { transfer: true })),
  power('Escaramuça Superior', '+5 em Reflexos, não +2', change('roll', '2', '5')),
  power('Couraceiro', 'Inteligência no lugar da Destreza na Defesa, não as duas somadas', change(DEF, '@int', { key: 'system.attributes.defesa.atributo', mode: 5, value: 'int' })),
  // Poderes gerais e concedidos (JdA p. 124–137)
  power('Fanático', 'armadura pesada não reduz o deslocamento', add('Encouraçado +2', `${WALK}.tags`, 'ignora-armadura')),
  power('Ao Sabor do Destino', 'os bônus de Defesa e dano seguem o nível',
    change(DEF, '0', 'max(0, floor((@nivel - 2)/5))'), change('system.modificadores.dano.geral', '0', 'max(0, floor((@nivel - 3)/5))')),
  power('Dom da Esperança', 'faltava a imunidade a alquebrado, esmorecido e frustrado',
    ...['alquebrado', 'esmorecido', 'frustrado'].map(c => add('Dom da Esperança', IC, c))),
  power('Coragem Total', 'faltava a imunidade a medo', create('Coragem Total', [[IC, 'medo'], [IC, 'abalado'], [IC, 'apavorado']])),
  power('Carícia Sombria', 'o desconto de Toque Vampírico não aparecia na magia',
    set('Carícia Sombria', { transfer: false, onuse: true }, { transfer: true, flags: { spell: true, items: 'Toque Vampírico' } })),
  power('Compreender os Ermos', 'Sabedoria em Adestramento, se for maior que Carisma', add('Compreender os Ermos', bonus('ades'), instead('sab', 'car'))),
  power('Fé Guerreira', 'Sabedoria em Guerra, se for maior que Inteligência', create('Fé Guerreira: Sabedoria em Guerra', [[bonus('guer'), instead('sab', 'int')]])),
  power('Sangue Ofídico', 'a resistência a veneno +5 aparece na janela do teste',
    change('system.tracos.resistencias.veneno.value', '5', { key: 'roll' }),
    set('Sangue Ofídico', { transfer: false, onuse: false }, { name: 'Sangue Ofídico: resistência a veneno', transfer: true, disabled: true, flags: { ...FLAGS_ONUSE, skill: true, items: 'Fortitude;Reflexos;Vontade' } })),
  power('Anfíbio', 'faltava o deslocamento de natação', create('Natação', [[`${WALK}.swim.base`, '9', 5]])),
  // Origens (JdA p. 85–95)
  power('Dom Artístico', 'faltava o +2 em Atuação', create('Dom Artístico', [[bonus('atua'), '2']]))
]);

const typed = (name, type, damage, element) => gear(name, type, `o dano extra é de ${element}`, change('dano', damage, `${damage}[${element}]`));

export const GEAR_FIXES = Object.freeze([
  typed('Baga-de-Fogo', 'consumivel', '1d6', 'fogo'),
  typed('Líquen Lilás', 'consumivel', '1d6', 'frio'),
  typed('Terra de Cemitério', 'consumivel', '1d6', 'trevas'),
  typed('Costela de Lich', 'equipamento', '1d6', 'trevas'),
  gear('Flauta Mística', 'equipamento', 'o +1 na CD aparece nas magias, não nos poderes',
    set('Flauta Mística: aumenta em +1 a CD para resistir às suas magias de bardo.', { power: true }, { flags: { power: false, spell: true } }))
]);

/** Atributos errados no item de raça: minotauro é For +2, Con +1, Sab −1 (JdA p. 25); o compêndio traz Des +1. */
export const RACE_FIXES = Object.freeze([
  Object.freeze({ name: 'Minotauro', pack: 'tormenta20.racas', when: Object.freeze({ des: 1, con: 0 }), to: Object.freeze({ des: 0, con: 1 }), text: 'Constituição +1, não Destreza +1' })
]);
