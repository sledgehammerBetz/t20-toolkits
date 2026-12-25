/**
 * Progressão das classes variantes da Dragão Brasil: Comandante e Sentinela (#222 p. 57–61), Capanga e Cruzado
 * (#223 p. 63–67), Miragem do caçador (#231 p. 13–14) e Dobrador (Almanaque Dragão Brasil).
 * Escrita à mão, no mesmo formato de PROGRESSION. Os itens são os da Biblioteca de Arton (e os do sistema, onde a
 * variante recebe a habilidade "como a classe básica").
 */
const ability = (label, item = label) => ({ kind: 'ability', label, item });
const spells = circle => ({ kind: 'spells', label: `Magias (${circle}º círculo)`, circle });
const path = (label, options) => ({ kind: 'path', label, options });

/** `rows`: nível → ganhos. Do 2º nível em diante entra também um poder da classe. */
function build({ variantOf = null, source, skills = null, power, powerClass, rows }) {
  const levels = {};
  for (let lv = 1; lv <= 20; lv++) {
    const gains = [...(rows[lv] ?? [])];
    if (lv > 1) gains.push({ kind: 'power', label: power, powerClass });
    levels[lv] = { text: gains.filter(g => !(g.kind === 'ability' && /^Magias \(/.test(g.item))).map((g, i) => (i ? g.label.charAt(0).toLowerCase() + g.label.slice(1) : g.label)).join(', '), gains };
  }
  return Object.freeze({ variantOf, source, skills, levels });
}
const each = (rows, map) => { for (const [lv, gain] of Object.entries(map)) (rows[lv] ??= []).push(gain); return rows; };
const odd = fn => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i * 2 + 1, fn(i + 1)]));

const PALAVRAS = { 2: '2d6', 6: '4d6', 10: '6d6', 14: '8d6', 18: '10d6' };
const gift = text => ability(`Presente dos deuses (${text})`, 'Presente dos Deuses');
const dance = die => ability(`Dança da areia +${die}`, 'Dança da Areia');
const bend = die => ability(`Dano elemental ${die}`, 'Dano Elemental');

export const DB_PROGRESSION = Object.freeze({
  'Comandante': build({
    variantOf: 'Nobre', source: 'Dragão Brasil 222 p. 57', power: 'Poder de nobre', powerClass: 'nobre',
    skills: { numero: 3, inatas: 'Intimidação (Car), Guerra (Int) e Vontade (Sab), mais 3 a sua escolha entre Adestramento (Car), Atuação (Car), Cavalgar (Des), Conhecimento (Int), Diplomacia (Car), Enganação (Car), Fortitude (Con), Iniciativa (Des), Intimidação (Car), Intuição (Sab), Investigação (Int), Jogatina (Car), Luta (For), Nobreza (Int), Ofício (Int), Percepção (Sab) e Pontaria (Des).' },
    rows: each({
      1: [ability('Autoconfiança'), ability('Coordenar'), ability('Direcionar')], 3: [ability('Replanejar')],
      4: [ability('Gritar ordens', 'Gritar Ordens')], 5: [ability('Presença de liderança', 'Presença de Liderança')], 20: [ability('Líder nato', 'Líder Nato')]
    }, Object.fromEntries(Object.entries(PALAVRAS).map(([lv, die]) => [lv, ability(`Palavras afiadas (${die})`, 'Palavras Afiadas')])))
  }),
  'Sentinela': build({
    variantOf: 'Arcanista', source: 'Dragão Brasil 222 p. 60', power: 'Poder de arcanista', powerClass: 'arcanista',
    skills: { numero: 2, inatas: 'Luta (For) e Misticismo (Int), mais 2 a sua escolha entre Conhecimento (Int), Diplomacia (Car), Enganação (Car), Guerra (Int), Iniciativa (Des), Intimidação (Car), Intuição (Sab), Investigação (Int), Nobreza (Int), Ofício (Int), Percepção (Sab) e Vontade (Sab).' },
    rows: {
      1: [ability('Caminho do sentinela', 'Caminho do Sentinela'), ability('Gladiomancia'), spells(1), ability('Magias (Arcanista)')],
      3: [ability('Mago de combate', 'Mago de Combate')], 5: [spells(2)], 8: [ability('Ataque extra', 'Ataque Extra')],
      9: [spells(3)], 13: [spells(4)], 17: [spells(5)], 20: [ability('Mestre arcano-combatente', 'Mestre Arcano-combatente')]
    }
  }),
  'Capanga': build({
    variantOf: 'Ladino', source: 'Dragão Brasil 223 p. 63', power: 'Poder de ladino', powerClass: 'ladino',
    skills: { numero: 6, inatas: 'Ladinagem (Des) e Enganação (Car), mais 6 a sua escolha entre Acrobacia (Des), Atletismo (For), Atuação (Car), Cavalgar (Des), Conhecimento (Int), Diplomacia (Car), Furtividade (Des), Iniciativa (Des), Intimidação (Car), Intuição (Sab), Investigação (Int), Jogatina (Car), Luta (For), Ofício (Int), Percepção (Sab), Pilotagem (Des), Pontaria (Des) e Reflexos (Des).' },
    rows: each(each({
      2: [ability('Evasão', 'Evasão (Ladino)')], 4: [ability('Cara feia', 'Cara Feia')], 6: [ability('Flanquear aprimorado', 'Flanquear Aprimorado')],
      8: [ability('Olhos nas costas', 'Olhos nas Costas')], 10: [ability('Evasão aprimorada', 'Evasão Aprimorada (Ladino)')], 20: [ability('Debulhar inimigos', 'Debulhar Inimigos')]
    }, odd(n => ability(`Ataque furtivo brutal +${n}d8`, 'Ataque Furtivo Brutal'))),
    Object.fromEntries([[3, 2], [7, 4], [15, 6]].map(([lv, n]) => [lv, ability(`Rápido e rasteiro +${n}`, 'Rápido e Rasteiro')])))
  }),
  'Cruzado': build({
    variantOf: 'Clérigo', source: 'Dragão Brasil 223 p. 65', power: 'Poder de clérigo', powerClass: 'clerigo',
    skills: { numero: 2, inatas: 'Luta (For) ou Pontaria (Des) e Religião (Sab), mais 2 a sua escolha entre Conhecimento (Int), Cura (Sab), Diplomacia (Car), Fortitude (Con), Iniciativa (Des), Intuição (Sab), Luta (For), Misticismo (Int), Nobreza (Int), Ofício (Int), Percepção (Sab), Pontaria (Des) e Vontade (Sab).' },
    rows: {
      1: [ability('Devoto fiel', 'Devoto Fiel (Clérigo)'), spells(1), ability('Magias (Clérigo)'), gift('1 melhoria')],
      2: [ability('Alma guerreira', 'Alma Guerreira')], 3: [ability('Fé inabalável', 'Fé Inabalável')],
      5: [spells(2), gift('2 melhorias')], 8: [gift('3 melhorias')], 9: [spells(3), gift('3 melhorias, 1 encanto')],
      10: [ability('Oração marcial', 'Oração Marcial')], 11: [gift('4 melhorias, 1 encanto')], 13: [spells(4)],
      14: [gift('4 melhorias, 2 encantos')], 17: [spells(5)], 18: [gift('4 melhorias, 3 encantos')], 20: [ability('Guerreiro santificado', 'Guerreiro Santificado')]
    }
  }),
  'Miragem (Caçador)': build({
    variantOf: 'Caçador', source: 'Dragão Brasil 231 p. 13', power: 'Poder de caçador', powerClass: 'cacador',
    skills: { numero: 4, inatas: 'Luta (For) ou Pontaria (Des) e Sobrevivência (Sab), mais 4 a sua escolha entre Acrobacia (Des), Atletismo (For), Fortitude (Con), Furtividade (Des), Guerra (Int), Iniciativa (Des), Intimidação (Car), Luta (For), Ofício (Int), Percepção (Sab), Pontaria (Des) e Reflexos (Des).' },
    rows: {
      1: [dance('1d4'), ability('Rastreador')], 3: [ability('Explorador')], 5: [ability('Caminho do explorador', 'Caminho do Explorador'), dance('1d6')],
      7: [ability('Cortina de poeira', 'Cortina de Poeira')], 9: [dance('1d8'), ability('Passo do deserto', 'Passo do Deserto')],
      13: [dance('1d10')], 17: [dance('1d12')], 20: [ability('Mestre do deserto', 'Mestre do Deserto')]
    }
  }),
  'Dobrador': build({
    source: 'Almanaque Dragão Brasil', power: 'Poder de dobra', powerClass: 'dobrador',
    rows: {
      1: [bend('1d6'), ability('Dobra elemental', 'Dobra Elemental'), path('Elemento da dobra', ['Água', 'Ar', 'Fogo', 'Terra'].map(e => `Dobra Elemental: ${e}`))],
      3: [ability('Defesa elemental', 'Defesa Elemental')], 5: [bend('1d8')], 9: [bend('1d10')], 13: [bend('2d6')], 17: [bend('2d8')],
      20: [ability('Mestre elemental (2d10)', 'Mestre Elemental')]
    }
  })
});
