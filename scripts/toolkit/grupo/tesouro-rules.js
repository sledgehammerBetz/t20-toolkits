/**
 * Tesouro por Nível de Desafio — Tormenta20 Jogo do Ano, cap. 8 (p. 327–332).
 *
 * - Tabela 8-1 (p. 328–329): para cada criatura derrotada, uma rolagem de d% na coluna Dinheiro e outra na coluna
 *   Itens, na linha do ND. "Metade": divide pela metade o que sair na coluna Dinheiro. "Dobro": rola duas vezes em
 *   cada coluna ("Triplo", de algumas fichas: três). "Nenhum": sem tesouro. O mestre pode rolar uma vez por criatura ou uma vez no ND do combate.
 *   +% : +20 no d% que define o tipo de riqueza ou de poção (acima de 100 conta como 100).
 *   2D : no d6 do tipo de equipamento ou de item mágico, rola dois e escolhe um.
 * - Tabela 8-2 (p. 330): riquezas menor/média/maior, com o valor de cada uma.
 * - Tabela 8-3 (p. 331): itens diversos. Tabela 8-4 (p. 331): armas, armaduras e escudos, esotéricos.
 *   Equipamento: 1d6 → 1–3 arma, 4–5 armadura ou escudo, 6 esotérico.
 * - Tabela 8-5 (p. 332): melhorias de itens superiores, uma rolagem por melhoria. Pungente, Atroz e Sob Medida contam
 *   como duas (se o item não tiver vaga para duas, rola de novo); Material especial: 1d6 para o material.
 *   Preço (Tabela 3-7, p. 164): +T$ 300 / 3.000 / 9.000 / 18.000 para 1 a 4 melhorias, mais o material (Tabela 3-9).
 * - Mágico (p. 330): 1d6 → 1–2 arma, 3 armadura/escudo, 4–6 acessório. Armas e armaduras: um encanto (menor), dois
 *   (médio) ou três (maior) nas tabelas do sistema; "específico" troca tudo por um item específico.
 *   Preço dos encantos (Tabela 8-7, p. 334): +T$ 18.000 / 36.000 / 72.000.
 * - Poções (Tabela 8-12), acessórios (8-13 a 8-15), encantos (8-8, 8-10) e itens específicos (8-9, 8-11) vêm do
 *   compêndio "Tabelas de Tesouro" do sistema (tormenta20.tabelas-de-tesouro).
 *
 * Funções puras: as rolagens, a busca de itens e o sorteio nas tabelas do sistema chegam por `deps`.
 */
import { forgeCategory, materialPrice } from '../fabricacao/forja-rules.js';

export const NDS = Object.freeze(['1/4', '1/2', ...Array.from({ length: 20 }, (_, i) => String(i + 1))]);
export const KINDS = Object.freeze([
  Object.freeze({ id: 'padrao', label: 'Padrão' }),
  Object.freeze({ id: 'metade', label: 'Metade' }),
  Object.freeze({ id: 'dobro', label: 'Dobro' }),
  Object.freeze({ id: 'triplo', label: 'Triplo' }),
  Object.freeze({ id: 'nenhum', label: 'Nenhum' })
]);

/** Tabela 8-1, como no livro: [até d%, resultado]. */
const T81 = {
  '1/4': { money: [[30, '—'], [70, '1d6x10 TC'], [95, '1d4x100 TC'], [100, '1d6x10 T$']], items: [[50, '—'], [75, 'Diverso'], [100, 'Equipamento']] },
  '1/2': { money: [[25, '—'], [70, '2d6x10 TC'], [95, '2d8x10 T$'], [100, '1d4x100 T$']], items: [[45, '—'], [70, 'Diverso'], [100, 'Equipamento']] },
  1: { money: [[20, '—'], [70, '3d8x10 T$'], [95, '4d12x10 T$'], [100, '1 riqueza menor']], items: [[40, '—'], [65, 'Diverso'], [90, 'Equipamento'], [100, '1 poção']] },
  2: { money: [[15, '—'], [55, '3d10x10 T$'], [85, '2d4x100 T$'], [95, '2d6+1x100 T$'], [100, '1 riqueza menor']], items: [[30, '—'], [40, 'Diverso'], [70, 'Equipamento'], [90, '1 poção'], [100, 'Superior (1 melhoria)']] },
  3: { money: [[10, '—'], [20, '4d12x10 T$'], [60, '1d4x100 T$'], [90, '1d8x10 TO'], [100, '1d3 riquezas menores']], items: [[25, '—'], [35, 'Diverso'], [60, 'Equipamento'], [85, '1 poção'], [100, 'Superior (1 melhoria)']] },
  4: { money: [[10, '—'], [50, '1d6x100 T$'], [80, '1d12x100 T$'], [90, '1 riqueza menor+%'], [100, '1d3 riquezas menores+%']], items: [[20, '—'], [30, 'Diverso'], [55, 'Equipamento2D'], [80, '1 poção+%'], [100, 'Superior (1 melhoria)2D']] },
  5: { money: [[15, '—'], [65, '1d8x100 T$'], [95, '3d4x10 TO'], [100, '1 riqueza média']], items: [[20, '—'], [70, '1 poção'], [90, 'Superior (1 melhoria)'], [100, 'Superior (2 melhorias)']] },
  6: { money: [[15, '—'], [60, '2d6x100 T$'], [90, '2d10x100 T$'], [100, '1d3+1 riquezas menores']], items: [[20, '—'], [65, '1 poção+%'], [95, 'Superior (1 melhoria)'], [100, 'Superior (2 melhorias)2D']] },
  7: { money: [[10, '—'], [60, '2d8x100 T$'], [90, '2d12x10 TO'], [100, '1d4+1 riquezas menores']], items: [[20, '—'], [60, '1d3 poções'], [90, 'Superior (2 melhorias)'], [100, 'Superior (3 melhorias)']] },
  8: { money: [[10, '—'], [55, '2d10x100 T$'], [95, '1d4+1 riquezas menores'], [100, '1 riqueza média+%']], items: [[20, '—'], [75, '1d3 poções'], [95, 'Superior (2 melhorias)'], [100, 'Superior (3 melhorias)2D']] },
  9: { money: [[10, '—'], [35, '1 riqueza média'], [85, '4d6x100 T$'], [100, '1d3 riquezas médias']], items: [[20, '—'], [70, '1 poção+%'], [95, 'Superior (3 melhorias)'], [100, 'Mágico (menor)']] },
  10: { money: [[10, '—'], [30, '4d6x100 T$'], [85, '4d10x10 TO'], [100, '1d3+1 riquezas médias']], items: [[50, '—'], [75, '1d3+1 poções'], [90, 'Superior (3 melhorias)'], [100, 'Mágico (menor)']] },
  11: { money: [[10, '—'], [45, '2d4x1.000 T$'], [85, '1d3 riquezas médias'], [100, '2d6x100 TO']], items: [[45, '—'], [70, '1d4+1 poções'], [90, 'Superior (3 melhorias)'], [100, 'Mágico (menor)2D']] },
  12: { money: [[10, '—'], [45, '1 riqueza média+%'], [80, '2d6x1.000 T$'], [100, '1d4+1 riquezas médias']], items: [[45, '—'], [70, '1d3+1 poções+%'], [85, 'Superior (4 melhorias)'], [100, 'Mágico (menor)']] },
  13: { money: [[10, '—'], [45, '4d4x1.000 T$'], [80, '1d3+1 riquezas médias'], [100, '4d6x100 TO']], items: [[40, '—'], [65, '1d4+1 poções+%'], [95, 'Superior (4 melhorias)'], [100, 'Mágico (médio)']] },
  14: { money: [[10, '—'], [45, '1d3+1 riquezas médias'], [80, '3d6x1.000 T$'], [100, '1 riqueza maior']], items: [[40, '—'], [65, '1d4+1 poções+%'], [90, 'Superior (4 melhorias)'], [100, 'Mágico (médio)']] },
  15: { money: [[10, '—'], [45, '1 riqueza média+%'], [80, '2d10x1.000 T$'], [100, '1d4x1.000 TO']], items: [[35, '—'], [45, '1d6+1 poções'], [85, 'Superior (4 melhorias)2D'], [100, 'Mágico (médio)']] },
  16: { money: [[10, '—'], [40, '3d6x1.000 T$'], [75, '3d10x100 TO'], [100, '1d3 riquezas maiores']], items: [[35, '—'], [45, '1d6+1 poções+%'], [80, 'Superior (4 melhorias)2D'], [100, 'Mágico (médio)']] },
  17: { money: [[5, '—'], [40, '4d6x1.000 T$'], [75, '1d3 riquezas médias+%'], [100, '2d4x1.000 TO']], items: [[20, '—'], [40, 'Mágico (menor)'], [80, 'Mágico (médio)'], [100, 'Mágico (maior)']] },
  18: { money: [[5, '—'], [40, '4d10x1.000 T$'], [75, '1 riqueza maior'], [100, '1d3+1 riquezas maiores']], items: [[15, '—'], [40, 'Mágico (menor)2D'], [70, 'Mágico (médio)'], [100, 'Mágico (maior)']] },
  19: { money: [[5, '—'], [40, '4d12x1.000 T$'], [75, '1 riqueza maior+%'], [100, '1d12x1.000 TO']], items: [[10, '—'], [40, 'Mágico (menor)2D'], [60, 'Mágico (médio)2D'], [100, 'Mágico (maior)']] },
  20: { money: [[5, '—'], [40, '2d4x1.000 TO'], [75, '1d3 riquezas maiores'], [100, '1d3+1 riquezas maiores+%']], items: [[5, '—'], [40, 'Mágico (menor)2D'], [50, 'Mágico (médio)2D'], [100, 'Mágico (maior)2D']] }
};

/** Tabela 8-2: [até d% menor, média, maior] (null = não existe nessa coluna), valor, exemplos. */
export const RIQUEZAS = Object.freeze([
  { menor: 25, media: null, maior: null, value: '4d4', examples: 'ágata ou hematita; barril de farinha ou gaiola com galinhas' },
  { menor: 40, media: null, maior: null, value: '1d4x10', examples: 'quartzo rosa ou topázio; caixa de tabaco ou rolo de linho; jarro de especiarias' },
  { menor: 55, media: 10, maior: null, value: '2d4x10', examples: 'bracelete de ouro; estatueta de osso ou marfim entalhado; rolo de seda; vaso de prata' },
  { menor: 70, media: 30, maior: null, value: '4d6x10', examples: 'ametista ou pérola branca; lingote de prata; cálice de prata com lápis-lazúli; tapeçaria de lã' },
  { menor: 85, media: 50, maior: 5, value: '1d6x100', examples: 'alexandrita ou pérola negra; espada cerimonial ornada com prata; pente de prata com pedras preciosas' },
  { menor: 95, media: 65, maior: 15, value: '2d6x100', examples: 'pente em forma de dragão com olhos de gema; harpa de madeira exótica com zircão e marfim' },
  { menor: 99, media: 80, maior: 25, value: '2d8x100', examples: 'opala negra; tapa-olho com olho falso de safira; luva bordada com gemas; lingote de ouro; pintura antiga' },
  { menor: 100, media: 90, maior: 40, value: '4d10x100', examples: 'esmeralda verde ou pingente de safira; caixinha de música de ouro; manto de veludo e seda com pedras preciosas' },
  { menor: null, media: 95, maior: 60, value: '6d12x100', examples: 'anel de prata e safira; diamante branco; ídolo de ouro puro maciço' },
  { menor: null, media: 99, maior: 75, value: '2d10x1.000', examples: 'anel de ouro e rubi ou diamante vermelho; taças de ouro com esmeraldas' },
  { menor: null, media: 100, maior: 85, value: '6d8x1.000', examples: 'coroa de ouro de um antigo monarca; baú de mitral com diamantes' },
  { menor: null, media: null, maior: 95, value: '1d10x10.000', examples: 'arca repleta de lingotes de prata e ouro e pedras preciosas' },
  { menor: null, media: null, maior: 100, value: '4d12x10.000', examples: 'uma sala forrada de moedas!' }
]);

/** Tabela 8-3: itens diversos. */
const T83 = [[2, 'Ácido'], [4, 'Água benta'], [5, 'Alaúde élfico'], [6, 'Algemas'], [8, 'Baga-de-fogo'], [23, 'Bálsamo restaurador'],
  [24, 'Bandana'], [25, 'Bandoleira de poções'], [30, 'Bomba'], [31, 'Botas reforçadas'], [32, 'Camisa bufante'], [33, 'Capa esvoaçante'],
  [34, 'Capa pesada'], [35, 'Casaco longo'], [36, 'Chapéu arcano'], [38, 'Coleção de livros'], [40, 'Cosmético'], [42, 'Dente-de-dragão'],
  [43, 'Enfeite de elmo'], [44, 'Elixir do amor'], [46, 'Equipamento de viagem'], [56, 'Essência de mana'], [57, 'Estojo de disfarces'],
  [58, 'Farrapos de ermitão'], [59, 'Flauta mística'], [66, 'Fogo alquímico'], [67, 'Gorro de ervas'], [69, 'Líquen lilás'], [70, 'Luneta'],
  [71, 'Luva de pelica'], [73, 'Maleta de medicamentos'], [74, 'Manopla'], [75, 'Manto eclesiástico'], [78, 'Mochila de aventureiro'],
  [80, 'Musgo púrpura'], [81, 'Organizador de pergaminhos'], [83, 'Ossos de monstro'], [85, 'Pó de cristal'], [87, 'Pó de giz'],
  [88, 'Pó do desaparecimento'], [89, 'Robe místico'], [91, 'Saco de sal'], [92, 'Sapatos de camurça'], [94, 'Seixo de âmbar'], [95, 'Sela'],
  [96, 'Tabardo'], [97, 'Traje da corte'], [99, 'Terra de cemitério'], [100, 'Veste de seda']];

/** Tabela 8-4: equipamento por tipo. Os nomes entre colchetes são os do compêndio quando o livro abrevia. */
const T84 = {
  arma: [[3, 'Adaga'], [5, 'Alabarda'], [7, 'Alfange'], [10, 'Arco curto'], [13, 'Arco longo'], [15, 'Azagaia'], [16, 'Balas'], [18, 'Besta leve'],
    [20, 'Besta pesada'], [23, 'Bordão'], [24, 'Chicote'], [27, 'Cimitarra'], [30, 'Clava'], [31, 'Corrente de espinhos'], [33, 'Espada bastarda'],
    [38, 'Espada curta'], [43, 'Espada longa'], [46, 'Flechas'], [49, 'Florete'], [51, 'Foice'], [53, 'Funda'], [55, 'Gadanho'], [56, 'Katana'],
    [59, 'Lança'], [60, 'Lança montada'], [63, 'Maça'], [66, 'Machadinha'], [67, 'Machado anão'], [70, 'Machado de batalha'], [73, 'Machado de guerra'],
    [74, 'Machado táurico'], [76, 'Mangual'], [77, 'Marreta'], [80, 'Martelo de guerra'], [83, 'Montante'], [84, 'Mosquete'], [85, 'Pedras'],
    [88, 'Picareta'], [90, 'Pique'], [92, 'Pistola'], [93, 'Rede'], [96, 'Tacape'], [98, 'Tridente'], [100, 'Virotes']],
  armadura: [[5, 'Armadura de couro'], [10, 'Brunea'], [25, 'Armadura completa'], [30, 'Cota de malha'], [45, 'Couraça'], [55, 'Couro batido'],
    [65, 'Escudo leve'], [80, 'Escudo pesado'], [85, 'Gibão de peles'], [90, 'Loriga segmentada'], [100, 'Meia armadura']],
  esoterico: [[10, 'Bolsa de pó'], [25, 'Cajado arcano'], [35, 'Cetro elemental'], [42, 'Costela de lich'], [50, 'Dedo de ente'], [55, 'Luva de ferro'],
    [65, 'Medalhão de prata'], [75, 'Orbe cristalina'], [85, 'Tomo hermético'], [100, 'Varinha arcana']]
};

/**
 * Tabela 8-5: melhorias. `key` = chave do sistema em `system.upgrades.melhoriaN` (CONFIG.T20.upgrades);
 * `slots` 2 = conta como duas melhorias.
 */
const T85 = {
  arma: [[10, 'Atroz', 'atrocious', 2], [13, 'Banhada a ouro', 'golden'], [23, 'Certeira', 'accurate'], [26, 'Cravejada de gemas', 'gems'],
    [36, 'Cruel', 'cruel'], [39, 'Discreta', 'discreet'], [44, 'Equilibrada', 'balanced'], [48, 'Harmonizada', 'harmonized'],
    [53, 'Injeção alquímica', 'injection'], [55, 'Macabra', 'macabre'], [65, 'Maciça', 'massive'], [75, 'Material especial', 'specialmaterial'],
    [80, 'Mira telescópica', 'scope'], [90, 'Precisa', 'precise'], [100, 'Pungente', 'pungent', 2]],
  armadura: [[15, 'Ajustada', 'adjusted'], [19, 'Banhada a ouro', 'golden'], [23, 'Cravejada de gemas', 'gems'], [28, 'Delicada', 'delicate'],
    [32, 'Discreta', 'discreet'], [37, 'Espinhos', 'thorny'], [40, 'Macabra', 'macabre'], [50, 'Material especial', 'specialmaterial'],
    [55, 'Polida', 'polished'], [80, 'Reforçada', 'reinforced'], [90, 'Selada', 'sealed'], [100, 'Sob medida', 'undermeasure', 2]],
  esoterico: [[4, 'Banhado a ouro', 'golden'], [19, 'Canalizador', 'channeler'], [23, 'Cravejado de gemas', 'gems'], [27, 'Discreto', 'discreet'],
    [42, 'Energético', 'energetic'], [57, 'Harmonizado', 'harmonized'], [60, 'Macabro', 'macabre'], [69, 'Material especial', 'specialmaterial'],
    [85, 'Poderoso', 'powerful'], [100, 'Vigilante', 'vigilant']]
};
/** Materiais especiais (1d6). `key` = `system.upgrades.material` (chaves de CONFIG.T20.specialMaterials). */
export const MATERIALS = Object.freeze([['Aço-rubi', 'ruby-steel'], ['Adamante', 'adamant'], ['Gelo eterno', 'everlasting-ice'], ['Madeira Tollon', 'dark-wood'], ['Matéria vermelha', 'red-matter'], ['Mitral', 'mithril']]);

/** Tabela 3-7 (melhorias) e 8-7 (encantos): aumento no preço. */
export const UPGRADE_PRICE = Object.freeze([0, 300, 3000, 9000, 18000]);
export const ENCHANT_PRICE = Object.freeze([0, 18000, 36000, 72000]);
const TIER_ENCHANTS = { menor: 1, medio: 2, maior: 3 };

/** Tabela 8-6: tesouro médio por cena, por nível do grupo (T$). */
export const TESOURO_POR_CENA = Object.freeze([0, 300, 300, 400, 1000, 1000, 2000, 2000, 3000, 3000, 6000, 8000, 9000, 13000, 17000, 22000, 22000, 40000, 50000, 60000, 72000]);

/** Tabelas do sistema (compêndio tormenta20.tabelas-de-tesouro), pelo nome. */
export const SYSTEM_TABLES = Object.freeze({
  pocoes: 'Poções', armaMagica: '03 Armas Mágicas', armaduraMagica: '04 Armaduras e Escudos Mágicos',
  armaEspecifica: 'Armas Específicas', armaduraEspecifica: 'Armaduras e Escudos Específicos',
  acessorio: { menor: 'Acessórios Menores', medio: 'Acessórios Médios', maior: 'Acessórios Maiores' }
});

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const pick = (rows, d) => rows.find(r => d <= r[0]) ?? rows[rows.length - 1];

/** Linha da Tabela 8-1 para o ND (aceita 0.25, '1/4', 3, '3'). */
export function ndRow(nd) {
  const key = nd === 0.25 ? '1/4' : nd === 0.5 ? '1/2' : String(nd);
  const row = T81[key];
  if (!row) throw new Error(`ND fora da tabela: ${nd}`);
  return row;
}
export const moneyResult = (nd, d) => pick(ndRow(nd).money, d)[1];
export const itemResult = (nd, d) => pick(ndRow(nd).items, d)[1];

/** "2d6+1x100" → "(2d6+1)*100"; "2d4x1.000" → "(2d4)*1000". */
export function formula(text) {
  const m = String(text).trim().match(/^(.+?)x([\d.]+)$/);
  return m ? `(${m[1]})*${m[2].replace(/\./g, '')}` : String(text).trim();
}

const CURRENCY_TC = { TC: 1, 'T$': 10, TO: 100 };

/**
 * Lê um resultado da coluna Dinheiro: { type: 'none' } | { type: 'coins', formula, currency, perUnit } |
 * { type: 'riqueza', count, tier, bonus }.
 */
export function parseMoney(text) {
  const t = String(text).trim();
  if (t === '—' || !t) return { type: 'none' };
  let m = t.match(/^(.+?) (TC|T\$|TO)$/);
  if (m) return { type: 'coins', formula: formula(m[1]), currency: m[2], perUnit: CURRENCY_TC[m[2]] };
  m = t.match(/^(\S+) riquezas? (menor|menores|média|médias|maior|maiores)(\+%)?$/);
  if (m) return { type: 'riqueza', count: m[1], tier: fold(m[2]).startsWith('medi') ? 'media' : fold(m[2]).startsWith('maior') ? 'maior' : 'menor', bonus: m[3] ? 20 : 0 };
  throw new Error(`Resultado de dinheiro desconhecido: ${t}`);
}

/**
 * Lê um resultado da coluna Itens: { type: 'none' | 'diverso' | 'equipamento' | 'pocao' | 'superior' | 'magico',
 * count?, bonus?, upgrades?, tier?, twoDice? }.
 */
export function parseItem(text) {
  const t = String(text).trim();
  if (t === '—' || !t) return { type: 'none' };
  const twoDice = /2D$/.test(t);
  const s = t.replace(/2D$/, '');
  if (s === 'Diverso') return { type: 'diverso' };
  if (s === 'Equipamento') return { type: 'equipamento', twoDice };
  let m = s.match(/^(\S+) poç(?:ão|ões)(\+%)?$/);
  if (m) return { type: 'pocao', count: m[1], bonus: m[2] ? 20 : 0 };
  m = s.match(/^Superior \((\d) melhorias?\)$/);
  if (m) return { type: 'superior', upgrades: Number(m[1]), twoDice };
  m = s.match(/^Mágico \((menor|médio|maior)\)$/);
  if (m) return { type: 'magico', tier: fold(m[1]), twoDice };
  throw new Error(`Resultado de item desconhecido: ${t}`);
}

/** Valor de riqueza: linha da Tabela 8-2 para o d% (com bônus, no máximo 100) e a categoria. */
export function riquezaRow(tier, d) {
  const col = tier === 'media' ? 'media' : tier === 'maior' ? 'maior' : 'menor';
  const v = Math.min(100, d);
  return RIQUEZAS.find(r => r[col] !== null && v <= r[col]);
}

export const diversoName = d => pick(T83, d)[1];
export const equipName = (type, d) => pick(T84[type], d)[1];

/* ---------- itens de outros livros ---------- */

/**
 * Livros cujos itens mundanos podem entrar nas Tabelas 8-3 e 8-4 (escolha do mestre). Os livros não trazem tabela
 * de tesouro própria: cada item do livro ligado ocupa um número a mais no dado (d100 vira d100 + itens), com o
 * peso do item mais raro da tabela do livro básico. Desligados, a tabela é a do livro, sem mudança.
 */
export const BOOKS = Object.freeze([
  Object.freeze({ id: 'herois', label: 'Heróis de Arton', pack: 'herois-de-arton' }),
  Object.freeze({ id: 'ameacas', label: 'Ameaças de Arton', pack: 'ameacas-de-arton' }),
  Object.freeze({ id: 'deuses', label: 'Deuses de Arton', pack: 'deuses-de-arton' }),
  Object.freeze({ id: 'atlas', label: 'Atlas de Arton', pack: 'atlas-de-arton' }),
  Object.freeze({ id: 'bestiario', label: 'Bestiário de Arton', pack: 'bestiario-de-arton' }),
  Object.freeze({ id: 'vectora', label: 'Uma Visita a Vectora', pack: 'uma-visita-a-vectora' }),
  Object.freeze({ id: 'aventuras', label: 'Só Aventuras', pack: 'so-aventuras' }),
  Object.freeze({ id: 'revista', label: 'Revista Tormenta20', pack: 'revista-tormenta20' }),
  Object.freeze({ id: 'dragao', label: 'Dragão Brasil', pack: 'dragao-brasil' })
]);
export const EXTRA_SLOTS = Object.freeze(['diverso', 'arma', 'armadura', 'esoterico']);

/**
 * Pastas dos compêndios que não são equipamento comum: mágicos, artefatos, litúrgicos, comida, montaria, serviços, veículos,
 * aparatos (melhoram engenhocas), materiais, partes de criaturas e as matérias da Dragão Brasil com itens mágicos no meio
 * (Divinas Organizações) ou de antes do Jogo do Ano.
 */
const NOT_MUNDANE = /m[aá]gic|artefato|lit[uú]rgic|avatar|aliment|animais|montaria|servi[cç]o|ve[ií]culo|aparato|atividade|materia(l|is) |tesouros? de criatura|divinas organiza|pr[eé]-jogo/i;

/**
 * Em qual tabela um item de outro livro entra: 'diverso' (8-3), 'arma', 'armadura', 'esoterico' (8-4) ou null.
 * `entry` = { type, system: { tipo, preco } }; `folder` = caminho da pasta no compêndio ("HdA - Itens/Vestuário").
 */
export function extraSlot(entry, folder = '') {
  if (!(Number(entry?.system?.preco) > 0)) return null;
  if (NOT_MUNDANE.test(String(folder))) return null;
  const type = entry?.type;
  const tipo = String(entry?.system?.tipo ?? '');
  if (type === 'arma') return 'arma';
  if (type === 'consumivel') return tipo === 'ammo' && /muni/i.test(folder) ? 'arma' : ['potion', 'scroll', 'food'].includes(tipo) ? null : 'diverso';
  if (type === 'equipamento') {
    if (['leve', 'pesada', 'escudo'].includes(tipo)) return /armadura|escudo/i.test(folder) ? 'armadura' : null;
    if (tipo === 'esoterico') return 'esoterico';
    return 'diverso';
  }
  if (type === 'tesouro') return 'diverso';
  return null;
}

/** Dado da tabela com os itens extras: 100 + quantos itens de outros livros estão ligados nela. */
export const extraDie = (extras, slot) => 100 + (extras?.[slot]?.length ?? 0);

/** Resultado de uma tabela com extras: o nome do livro básico (d ≤ 100) ou o item extra { name, uuid, book }. */
export function extraPick(slot, d, extras) {
  if (d <= 100) return { name: slot === 'diverso' ? diversoName(d) : equipName(slot, d) };
  const list = extras?.[slot] ?? [];
  return list[Math.min(list.length, d - 100) - 1] ?? { name: slot === 'diverso' ? diversoName(100) : equipName(slot, 100) };
}
export const equipType = d6 => (d6 <= 3 ? 'arma' : d6 <= 5 ? 'armadura' : 'esoterico');
export const magicType = d6 => (d6 <= 2 ? 'arma' : d6 === 3 ? 'armadura' : 'acessorio');
export function upgradeRow(type, d) {
  const [, label, key, slots = 1] = pick(T85[type], d);
  return { label, key, slots };
}

/** Texto de encanto da tabela do sistema → { label, slots, specific, shieldOnly }. */
export function parseEnchant(text) {
  const t = String(text ?? '').trim();
  const f = fold(t);
  return {
    label: t.replace(/\s*\(.*\)\s*$/, '').trim(),
    slots: /conta como dois/.test(f) ? 2 : 1,
    specific: /especific/.test(f),
    shieldOnly: /somente para escudos/.test(f)
  };
}

const isShield = name => /^escudo/.test(fold(name));
const half = (v, kind) => (kind === 'metade' ? Math.floor(v / 2) : v);

/* ---------- resolução ---------- */

/**
 * @typedef {object} TreasureDeps
 * @property {(formula:string)=>Promise<number>} roll   rola uma fórmula ("1d100", "(2d6+1)*100")
 * @property {(name:string)=>Promise<object|null>} lookup  item do compêndio pelo nome: { uuid, name, img, price, type, tipo }
 * @property {(table:string, bonus?:number)=>Promise<{d:number, uuid?:string, name?:string, text?:string}>} draw  sorteio numa tabela do sistema
 */

/** Item do compêndio pelo nome (ou pelo uuid, para os itens de outros livros), ou entrada de texto quando não existe. */
async function itemByName(name, deps, extra = {}, uuid = null) {
  const found = await deps.lookup(name, uuid ? { uuid } : undefined);
  if (!found) return { kind: 'text', name, note: 'não encontrado nos compêndios', ...extra };
  return { kind: 'item', uuid: found.uuid, name: found.name, img: found.img ?? '', price: Number(found.price) || 0, type: found.type, tipo: found.tipo ?? '', upgrades: {}, labels: [], priceAdd: 0, ...extra };
}

async function fromSystemTable(table, deps, bonus = 0) {
  const r = await deps.draw(table, bonus);
  if (r?.uuid) {
    const found = await deps.lookup(r.name, { uuid: r.uuid });
    return { kind: 'item', uuid: r.uuid, name: found?.name ?? r.name, img: found?.img ?? '', price: Number(found?.price) || 0, type: found?.type, tipo: found?.tipo ?? '', upgrades: {}, labels: [], priceAdd: 0, d: r.d };
  }
  return { kind: 'text', name: r?.text ?? r?.name ?? table, d: r?.d };
}

/** Item da Tabela 8-4 do tipo (com os itens de outros livros ligados, em `deps.extras`). */
async function baseGear(type, deps) {
  const extras = deps.extras;
  const label = type === 'arma' ? 'Arma (Tabela 8-4)' : type === 'armadura' ? 'Armadura ou escudo (Tabela 8-4)' : 'Esotérico (Tabela 8-4)';
  const d = await deps.roll(`1d${extraDie(extras, type)}`, label);
  const hit = extraPick(type, d, extras);
  return itemByName(hit.name, deps, { d, ...(hit.book ? { book: hit.book } : {}) }, hit.uuid);
}

/** Item superior: tipo, item da Tabela 8-4 e as melhorias da Tabela 8-5. */
export async function superiorItem(type, count, deps) {
  const base = await baseGear(type, deps);
  const chosen = [];
  let left = count;
  for (let guard = 0; left > 0 && guard < 60; guard++) {
    const u = upgradeRow(type, await deps.roll('1d100', `Melhoria ${chosen.length + 1} (Tabela 8-5)`));
    if (chosen.some(c => c.key === u.key) || u.slots > left) continue;
    if (u.key === 'specialmaterial') {
      const [mat, key] = MATERIALS[(await deps.roll('1d6', 'Material especial')) - 1] ?? MATERIALS[0];
      u.label = `${u.label}: ${mat}`;
      u.material = key;
      u.materialName = mat;
    }
    chosen.push(u);
    left -= u.slots;
  }
  if (base.kind !== 'item') return { ...base, note: `superior (${chosen.map(c => c.label).join(', ')})` };
  const upgrades = {};
  chosen.forEach((c, i) => { upgrades[`melhoria${i + 1}`] = c.key; });
  const material = chosen.find(c => c.material !== undefined);
  if (material?.material) upgrades.material = material.material;
  // Preço extra do material (Tabela 3-9), quando serve para o item.
  const cat = material?.material ? forgeCategory({ type: base.type, system: { tipo: base.tipo } }) : null;
  const matPrice = cat ? materialPrice(material.material, cat) ?? 0 : 0;
  return { ...base, superior: count, upgrades, labels: chosen.map(c => c.label), priceAdd: (UPGRADE_PRICE[count] ?? 0) + matPrice, keys: chosen.map(c => c.key) };
}

/** Arma ou armadura mágica: item base e encantos; "específico" troca tudo por um item específico. */
export async function magicGear(type, tier, deps) {
  const base = await baseGear(type, deps);
  const baseName = base.name;
  const want = TIER_ENCHANTS[tier] ?? 1;
  const table = type === 'arma' ? SYSTEM_TABLES.armaMagica : SYSTEM_TABLES.armaduraMagica;
  const chosen = [];
  let left = want;
  for (let guard = 0; left > 0 && guard < 60; guard++) {
    const r = await deps.draw(table);
    const e = parseEnchant(r?.text ?? r?.name);
    if (e.specific) {
      const specific = await fromSystemTable(type === 'arma' ? SYSTEM_TABLES.armaEspecifica : SYSTEM_TABLES.armaduraEspecifica, deps);
      return { ...specific, magic: tier, specific: true };
    }
    if (e.shieldOnly && !isShield(baseName)) continue;
    if (chosen.some(c => fold(c.label) === fold(e.label)) || e.slots > left) continue;
    chosen.push(e);
    left -= e.slots;
  }
  const enchant = { magic: tier, enchantments: chosen.map(c => c.label), priceAdd: ENCHANT_PRICE[want] ?? 0 };
  if (base.kind !== 'item') return { ...base, note: `mágico (${enchant.enchantments.join(', ')})` };
  return { ...base, ...enchant, labels: enchant.enchantments };
}

/** Escolha do 2D: gera os dois tipos e deixa escolher (se os dois dados derem o mesmo tipo, não há escolha). */
async function withTypeDice(twoDice, toType, make, deps) {
  const types = [toType(await deps.roll('1d6', 'Tipo de item'))];
  if (twoDice) types.push(toType(await deps.roll('1d6', 'Tipo de item (2D, segundo dado)')));
  const unique = [...new Set(types)];
  if (unique.length === 1) return [await make(unique[0])];
  return [{ kind: 'choice', pick: 0, options: [await make(unique[0]), await make(unique[1])] }];
}

/** Resolve um resultado da coluna Itens em entradas. */
export async function resolveItem(text, deps) {
  const p = parseItem(text);
  switch (p.type) {
    case 'none': return [];
    case 'diverso': {
      const extras = deps.extras;
      const d = await deps.roll(`1d${extraDie(extras, 'diverso')}`, 'Item diverso (Tabela 8-3)');
      const hit = extraPick('diverso', d, extras);
      return [await itemByName(hit.name, deps, { d, ...(hit.book ? { book: hit.book } : {}) }, hit.uuid)];
    }
    case 'equipamento':
      return withTypeDice(p.twoDice, equipType, async type => ({ ...(await baseGear(type, deps)), equipType: type }), deps);
    case 'pocao': {
      const n = Math.max(1, await deps.roll(p.count, 'Quantas poções'));
      const out = [];
      for (let i = 0; i < n; i++) out.push(await fromSystemTable(SYSTEM_TABLES.pocoes, deps, p.bonus));
      return out;
    }
    case 'superior':
      return withTypeDice(p.twoDice, equipType, type => superiorItem(type, p.upgrades, deps), deps);
    case 'magico':
      return withTypeDice(p.twoDice, magicType, async type => (type === 'acessorio'
        ? { ...(await fromSystemTable(SYSTEM_TABLES.acessorio[p.tier], deps)), magic: p.tier }
        : magicGear(type, p.tier, deps)), deps);
    default: return [];
  }
}

/** Resolve um resultado da coluna Dinheiro em entradas (moedas em TC; riquezas com valor em T$). */
export async function resolveMoney(text, deps, { kind = 'padrao' } = {}) {
  const p = parseMoney(text);
  if (p.type === 'none') return [];
  if (p.type === 'coins') {
    const amount = await deps.roll(p.formula, `Moedas (${text})`);
    const tc = half(amount * p.perUnit, kind);
    return [{ kind: 'coins', tc, amount: half(amount, kind), currency: p.currency }];
  }
  const n = Math.max(1, await deps.roll(p.count, 'Quantas riquezas'));
  const out = [];
  for (let i = 0; i < n; i++) {
    const draw = async () => {
      const d = await deps.roll('1d100', `Riqueza ${p.tier === 'media' ? 'média' : p.tier} (Tabela 8-2)`);
      const row = riquezaRow(p.tier, d + p.bonus);
      const value = half(await deps.roll(formula(row.value), 'Valor da riqueza'), kind);
      return { kind: 'riqueza', tier: p.tier, d: Math.min(100, d + p.bonus), value, examples: row.examples };
    };
    let best = await draw();
    // Toque de Esmeralda: duas rolagens, fica a de maior valor.
    if (deps.wealthTwice) { const other = await draw(); if (other.value > best.value) best = other; }
    out.push(best);
  }
  return out;
}

/**
 * Rola o tesouro: `count` criaturas no ND `nd`, tesouro `kind` (padrao | metade | dobro | nenhum).
 * `homebrew`: tesouros próprios do mestre que valem nesse ND ({ id, name, uuid, value, chance, reminder }); cada um
 * tem `chance`% (d% ≤ chance) de sair a cada rolagem, numa linha à parte.
 * `deps.choose(coluna, [a, b])`: cada coluna rolada duas vezes, devolve o índice da escolhida (Armas e Espólios);
 * `deps.again(coluna, a)`: true rola a coluna de novo e fica com o segundo resultado (Sucateiro de Batalhas);
 * `deps.wealthTwice`: cada riqueza rolada duas vezes, fica a de maior valor (Toque de Esmeralda).
 * Devolve { nd, kind, count, rolls: [{ column, d, text, entries }] }.
 */
export async function rollTreasure({ nd, kind = 'padrao', count = 1, homebrew = [] }, deps) {
  ndRow(nd);
  const rolls = [];
  if (kind === 'nenhum') return { nd: String(nd), kind, count, rolls };
  const times = Math.max(1, Math.floor(Number(count) || 1)) * ({ dobro: 2, triplo: 3 }[kind] ?? 1);
  for (let i = 0; i < times; i++) {
    const who = times > 1 ? ` ${i + 1}/${times}` : '';
    const pick = async (column, label, result) => {
      const draw = async () => { const d = await deps.roll('1d100', `${label}${who} (Tabela 8-1, ND ${nd})`); return { d, text: result(nd, d) }; };
      const a = await draw();
      if (!deps.choose && !(deps.again && await deps.again(column, a))) return a;
      const b = await draw();
      if (!deps.choose) return b;
      return a.text === b.text ? a : [a, b][await deps.choose(column, [a, b])] ?? a;
    };
    const m = await pick('dinheiro', 'Dinheiro', moneyResult);
    rolls.push({ column: 'dinheiro', ...m, entries: await resolveMoney(m.text, deps, { kind }) });
    const it = await pick('itens', 'Itens', itemResult);
    rolls.push({ column: 'itens', ...it, entries: await resolveItem(it.text, deps) });
    for (const h of homebrew ?? []) {
      const dh = await deps.roll('1d100', `Tesouro do mestre: ${h.name}`);
      if (dh > h.chance) continue;
      rolls.push({ column: 'itens', d: dh, text: `Tesouro do mestre (${h.chance}%)`, entries: [await homebrewEntry(h, deps)] });
    }
  }
  return { nd: String(nd), kind, count, rolls };
}

/** Entrada de um tesouro do mestre: o item ligado (uuid) ou um tesouro com o valor em T$. */
export async function homebrewEntry(h, deps) {
  if (h.uuid) {
    const found = await deps.lookup(h.name, { uuid: h.uuid });
    if (found) return { kind: 'item', uuid: found.uuid ?? h.uuid, name: found.name ?? h.name, img: found.img ?? '', price: Number(found.price) || 0, type: found.type, tipo: found.tipo ?? '', upgrades: {}, labels: [], priceAdd: 0, homebrew: h.id };
  }
  return { kind: 'proprio', name: h.name, value: Number(h.value) || 0, note: h.reminder ?? '', homebrew: h.id };
}

/** Entradas que vão de fato para o estoque (resolve as escolhas do 2D). */
export function finalEntries(result) {
  return (result?.rolls ?? []).flatMap(r => r.entries).map(e => (e.kind === 'choice' ? e.options[e.pick ?? 0] : e));
}

/** Total em TC das moedas e o valor das riquezas (T$) do resultado. */
export function treasureTotals(result) {
  const entries = finalEntries(result);
  const coinsTC = entries.filter(e => e.kind === 'coins').reduce((s, e) => s + e.tc, 0);
  const riquezas = entries.filter(e => e.kind === 'riqueza').reduce((s, e) => s + e.value, 0);
  const items = entries.filter(e => e.kind === 'item' || e.kind === 'proprio').length;
  return { coinsTC, riquezas, items };
}

/** Todos os nomes de item das Tabelas 8-3 e 8-4 (para conferir que existem nos compêndios). */
export const tableItemNames = () => [...new Set([...T83, ...T84.arma, ...T84.armadura, ...T84.esoterico].map(r => r[1]))];
