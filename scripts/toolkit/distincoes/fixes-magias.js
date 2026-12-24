/**
 * Correções do compêndio `magias` do sistema (1.5.015) — dados puros.
 * Conferidas contra o Livro Básico Jogo do Ano (cap. 4). Os nomes dos aprimoramentos são o texto inteiro, então as
 * operações acham o efeito pelo id, que se mantém quando a magia entra na ficha. Cada uma só age onde acha o erro.
 */
import { FLAGS_ONUSE, bonus, change, cost, fix, more, option, roll, swap } from './fix-ops.js';

const spell = (name, text, ...ops) => fix({ name, type: 'magia', pack: 'tormenta20.magias', text }, ...ops);
const IC = 'system.tracos.ic.value', FOR = 'system.atributos.for.bonus';
/** "Em vez do normal": o dano do aprimoramento troca o da magia, não soma. */
const replaces = (id, value) => swap(id, ['dano', 0, value], ['dano', 5, value]);
/** Troca o dano por outro, com o tipo certo: '-' limpa a rolagem e as linhas seguintes a refazem. */
const retyped = (id, value, ...parts) => swap(id, ['dano', 0, value], ['dano', 5, '-'], ...parts.map(p => ['dano', 2, p]));

const RD = 'system.tracos.resistencias.dano.bonus';
const shield = (name, custo, value) => option(name, [[RD, value]], { ...FLAGS_ONUSE, self: true, custo });

export const SPELL_FIXES = Object.freeze([
  // Tamanho e proteção
  spell('Alterar Tamanho', 'Minúsculo deixa a Força em −5, não com bônus de +1', swap('nEUrBHlV305ewLqE', [FOR, 5, '1'], ['system.atributos.for.value', 5, '-5'], [FOR, 5, '0'])),
  spell('Campo de Força', 'os aprimoramentos de +3 e +7 PM davam RD 20 junto com os PV temporários; a RD da reação tem opção própria',
    swap('Ieo9ypzHiCAtS6rD', [RD, 4, '20']), swap('AlAqFpfO6DJ3EOio', [RD, 4, '20']),
    shield('com a reação: muda a RD para 50. Requer 3º círculo.', '3', '20'), shield('com a reação: muda a RD para 70. Requer 4º círculo.', '7', '40')),

  // Custos de aprimoramento
  spell('Criar Elementos', 'o +1d6 de fogo custa +1 PM', cost('Mz8829iyEZ0ENP6T', 2, 1)),
  spell('Tentáculos de Trevas', 'o +2d6 de dano custa +2 PM', cost('EoTSEUAxLwWL3ZCd', 3, 2)),
  spell('Relâmpago Flamejante', 'um só aprimoramento de +2 PM aumenta as rajadas e o dano misto',
    cost('lXssXpcmsW7fnX1J', 3, 2), cost('DRT8PCMyGBicG9Gb', 3, 0, 'aumenta o dano da rajada mista em +2d12 (sem custo: vem com o aprimoramento das rajadas).')),
  spell('Mão Poderosa', 'esmagar causa 2d6+10 e o aprimoramento de dano custa +2 PM', roll('2d6+12', '2d6+10'), cost('mIvHwDdM898hHwC8', 3, 2)),
  spell('Mente Divina', '+4 nos três atributos custa +12 PM', cost('sD23RNSChDZqBJ7D', 15, 12)),
  spell('Físico Divino', '+4 nos três atributos custa +12 PM; o alcance curto estava no aprimoramento errado',
    cost('GarfwwQ94a8zMSak', 15, 12),
    swap('scy3EyDVbAGydVTq', [FOR, 2, '2']),
    swap('aSIzUL1KZZbcLibV', ['alcance', 5, 'curto']), swap('aSIzUL1KZZbcLibV', ['alvo', 5, 'criaturas escolhidas']),
    more('Iw1Su6f48hP42yjc', 'alcance', 'curto', 5), more('Iw1Su6f48hP42yjc', 'alvo', 'criaturas escolhidas', 5)),

  // Dano "em vez do normal" que somava com o da magia
  spell('Relâmpago', 'os vários relâmpagos causam 6d6, não 12d6', replaces('UbfkJ2MbLTgN5Aci', '6d6')),
  spell('Talho Invisível', 'a versão sustentada causa 6d8, não 16d8', replaces('svhe7d9DVed7ueRN', '6d8')),
  spell('Toque Vampírico', 'a versão de cena causa 3d6, não 9d6', replaces('F7eldvQNlVrQTK7z', '3d6')),
  spell('Controlar Fogo', 'labaredas causam 4d6 e o dano em criatura de fogo é 5d6, sem somar os 2d6',
    replaces('y1tVY8RMUDzu3PMH', '4d6'), replaces('X5dLBQOoFJK0wRUO', '5d6')),
  spell('Erupção Glacial', 'a tempestade causa 3d6 de impacto e 3d6 de frio', retyped('cv48VdIt4zSGiUiy', '3d6', '3d6[impacto]', '3d6[frio]')),
  spell('Vitalidade Fantasma', 'na área, causa 1d10 de trevas em vez dos 2d10 PV', retyped('FQSR5xVzMWSV6cjs', '1d8', '1d10[trevas]')),
  spell('Raio Solar', 'a cura é 4d8, sem dobrar o dano', swap('OfviaR1sdHH8ZLYT', ['dano', 0, '4d8'])),

  // Efeitos que não funcionavam
  spell('Tempestade Divina', 'o raio não rolava os 3d8 de eletricidade', retyped('WfuyoM5JdO5bcFjN', '3d8', '3d8[eletricidade]')),
  spell('Curar Ferimentos', 'o truque causa 1d8 de luz, não a cura normal', more('E5Ynb8D45IFPkqGc', 'dano', '-', 5), more('E5Ynb8D45IFPkqGc', 'dano', '1d8[luz]')),
  spell('Arma Espiritual', 'faltavam o +1d6 e o tipo essência', more('y8eGxrNhKBgF4BW5', 'dano', '1d6', 0), more('5GTi8H6gTNQECJ2r', 'tipoDano', 'essencia', 5)),
  spell('Miasma Mefítico', 'faltava a troca do tipo para trevas', more('0jY8pxm5JZUViwRp', 'tipoDano', 'trevas', 5)),
  spell('Enxame Rubro', 'faltava a troca do tipo para trevas', more('XFjoMck9YYIaBTna', 'tipoDano', 'trevas', 5)),
  spell('Proteção Divina', 'a reação dá +5, e a imunidade a medo e efeitos mentais se perdia',
    more('s2Co8Gxq7NXHauUM', bonus('fort'), '3'), more('s2Co8Gxq7NXHauUM', bonus('refl'), '3'), more('s2Co8Gxq7NXHauUM', bonus('vont'), '3'),
    // Duas linhas com a mesma chave viram uma só na hora de lançar; o sufixo as mantém separadas.
    swap('ixLPCV65hpLSuxc1', [IC, 2, 'medo'], [`${IC}&medo`, 2, 'medo']), swap('ixLPCV65hpLSuxc1', [IC, 2, 'mental'], [`${IC}&mental`, 2, 'mental'])),
  spell('Raio do Enfraquecimento', 'em vários alvos, deixa exausto ou fatigado, não inconsciente',
    change('condicao', 'inconsciente', 'fatigado'), more('k2YDfSRA8tF21vZB', 'alvo', 'criaturas escolhidas', 5)),
  spell('Heroísmo', 'faltava a imunidade a medo', more('ShTxB5z4GbrqS05H', IC, 'medo')),
  spell('Acalmar Animal', 'o +10 vale também em Diplomacia', more('rruGYEasKqs9DiE9', bonus('dipl'), '10')),
  spell('Controlar Madeira', 'itens retorcidos impõem −5, não −2', swap('dC4PhTM0FoTZIXqq', ['system.modificadores.pericias.geral', 2, '-2'], ['system.modificadores.pericias.geral', 2, '-5'])),
  spell('Controlar Ar', 'aumentar o tamanho afetado não muda alvo nem duração',
    swap('fwMTgwpZsj9p70EF', ['alvo', 5, 'área de quadrado com 9m de lado']), swap('fwMTgwpZsj9p70EF', ['duracao', 5, 'Cena']), swap('fwMTgwpZsj9p70EF', ['dano', 0, '1d6'])),
  spell('Animar Objetos', 'a montaria veterana não dava os 15m', change('system.attibutes.movement.walk', '15', { key: 'system.attributes.movement.walk.base' })),
  spell('Transmutar Objetos', 'o conserto é instantâneo', swap('lDmZk5u7LoxzWW0S', ['duracao', 5, 'in'], ['duracao', 5, 'Instantânea']))
]);
