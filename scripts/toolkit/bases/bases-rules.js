/**
 * Bases — regras (funções puras). Heróis de Arton, Capítulo 3, "Bases" (p. 244–251).
 *
 * - Construir (p. 244): ação entre aventuras, T$ 1.000 e Nobreza (ou outra perícia aprovada) CD 20 → base mínima.
 *   Falhou: o dinheiro foi gasto; tenta de novo com outra ação e outros T$ 1.000. Comprar pronta: 3 × o custo da tabela.
 * - Tabela 3-6 (p. 244): porte, custo, manutenção e cômodos. O sistema guarda o porte em `system.porte`
 *   (min, mod, bas, for, gra, sup) com os mesmos valores em CONFIG.T20.maintenanceCost / roomsNumber.
 * - Tipos (p. 245): Centro de Poder, Empreendimento, Esconderijo, Fortificação, Móvel e Residência.
 *   Reforma (quadro, p. 245): metade do custo de construção, CD 20 + número de cômodos.
 * - Porte (p. 245): sobe uma categoria pagando a diferença, CD 20 + cômodos do novo porte.
 * - Segurança (p. 246): 0 a 20. Invasor com ND menor sofre a diferença em perícias e dano; 5 abaixo não entra.
 * - Manutenção (p. 246): paga no início de cada aventura; sem pagar, um cômodo fica danificado até ser reparado
 *   (ação entre aventuras e metade do custo do cômodo).
 * - Cômodos (p. 246–249, Tabela 3-7): ação, T$ 1.000, Nobreza CD 20 + cômodos que a base pode ter.
 * - Mobílias (p. 250–251, Tabela 3-8): compradas como itens; uma por cômodo (a sala de estar aceita três);
 *   o efeito depende do cômodo onde está. Gárgula fica do lado de fora: uma por porte acima de básico.
 * - Bases especiais de aventura: Torre dos Libertadores (Dragão Brasil #211, p. 69–75) e Residência Paterfax (Fim dos
 *   Tempos, Arco 2, p. 44; reserva de PM no Arco 1, p. 61). Ver TIPOS_ESPECIAIS e COMODOS_ESPECIAIS.
 * - Benefícios da base somam entre si, mas não com os de outras estruturas (dádivas, domínios, negócios).
 *
 * Os benefícios que mexem na ficha viram mudanças de efeito ativo (chaves conferidas nos compêndios do sistema
 * 1.5.015). Os que dependem de escolha ou de momento (no início da aventura, uma vez por aventura) viram lembretes.
 */
import { fold } from '../core/t20.js';

export const BUILD_COST = 1000;      // T$ para construir a base mínima ou um cômodo
export const BUILD_DC = 20;
export const BUY_FACTOR = 3;
export const SECURITY_MAX = 20;
export const PAGE = 'Heróis de Arton, p. 244–251';

/** Tabela 3-6. `id` = valores de `system.porte` no Tormenta20. Custo e manutenção em T$. */
export const PORTES = Object.freeze([
  { id: 'min', label: 'Mínima', cost: 1000, upkeep: 100, rooms: 0, examples: 'Quarto em uma estalagem, tenda reforçada, carroça coberta' },
  { id: 'mod', label: 'Modesta', cost: 3000, upkeep: 300, rooms: 3, examples: 'Casebre, gruta, barcaça' },
  { id: 'bas', label: 'Básica', cost: 6000, upkeep: 600, rooms: 6, examples: 'Casa, torre pequena, caverna, veleiro' },
  { id: 'for', label: 'Formidável', cost: 10000, upkeep: 1000, rooms: 9, examples: 'Casarão, torre média, complexo de cavernas, nau' },
  { id: 'gra', label: 'Grandiosa', cost: 15000, upkeep: 1500, rooms: 12, examples: 'Forte, torre grande, galeão' },
  { id: 'sup', label: 'Suprema', cost: 21000, upkeep: 2100, rooms: 15, examples: 'Castelo, cidadela' }
].map(Object.freeze));

export const porteOf = id => PORTES.find(p => p.id === id) ?? PORTES[0];
export const porteRank = id => Math.max(0, PORTES.findIndex(p => p.id === id));
export const nextPorte = id => PORTES[porteRank(id) + 1] ?? null;

/* ---------- mudanças de efeito ---------- */

const add = (key, value) => Object.freeze({ key, mode: 2, value: String(value) });
export const SKILL = (skill, v = 1) => add(`system.pericias.${skill}.bonus`, v);
const PM = v => add('system.attributes.pm.bonus.total', v);
const PV = v => add('system.attributes.pv.bonus.total', v);
const DEF = v => add('system.attributes.defesa.bonus', v);
const RES = v => add('system.modificadores.pericias.resistencia', v);
const CARGA = v => add('system.attributes.carga.bonus', v);
const VESTIDO = v => add('system.equipamentos.limiteVestido', v);
const MOVE = v => add('system.attributes.movement.walk.bonus', v);
const FOGO = v => add('system.tracos.resistencias.fogo.value', v);
const CARISMA = v => add('system.modificadores.pericias.atr.car', v);

export const SKILL_LABELS = Object.freeze({
  conh: 'Conhecimento', inti: 'Intimidação', vont: 'Vontade', cura: 'Cura', mist: 'Misticismo', atle: 'Atletismo',
  enga: 'Enganação', reli: 'Religião', dipl: 'Diplomacia', guer: 'Guerra', inic: 'Iniciativa', joga: 'Jogatina',
  nobr: 'Nobreza', atua: 'Atuação', sobr: 'Sobrevivência'
});

/* ---------- tipos ---------- */

/** Tipos de base (p. 245). `security` soma na segurança; `changes` vão para os residentes. */
export const TIPOS = Object.freeze([
  { id: 'centro', label: 'Centro de Poder', short: '+1 PM', changes: [PM(1)] },
  { id: 'empreendimento', label: 'Empreendimento', short: 'Rende dinheiro', changes: [], income: true,
    reminder: 'Uma vez por intervalo entre aventuras: teste de Inteligência + cômodos que a base pode ter, rende o resultado em TO (o dobro se um residente gastar a ação administrando).' },
  { id: 'esconderijo', label: 'Esconderijo', short: '+1 em testes de resistência', changes: [RES(1)] },
  { id: 'fortificacao', label: 'Fortificação', short: 'Segurança +5 e +1 na Defesa', security: 5, changes: [DEF(1)] },
  { id: 'movel', label: 'Móvel', short: 'Veículo; +1,5m de deslocamento', changes: [MOVE(1.5)],
    note: 'Veículo terrestre (deslocamento 12m) ou aquático (natação 12m); aquático só submerge com domo protetor.' },
  { id: 'residencia', label: 'Residência', short: '+3 PV e um prato especial por aventura', changes: [PV(3)],
    reminder: 'Uma vez por aventura, cada residente pode receber os benefícios de um prato especial (Tormenta20, p. 162).' }
].map(Object.freeze));

/**
 * Bases que uma aventura entrega prontas: só o mestre dá, e não há reforma para esses tipos nem a partir deles.
 * `rooms`, `upkeep`: no lugar dos números do porte; `security`: segurança base da ficha; `start`: cômodos que já vêm;
 * `fixed`: não muda de porte; `suites`: as suítes valem para todos os residentes; `pool`: reserva coletiva de PM
 * (média dos PM máximos dos residentes, com este bônus).
 */
export const TIPOS_ESPECIAIS = Object.freeze([
  { id: 'torre-dos-libertadores', label: 'Torre dos Libertadores', short: 'Castelo mágico dado por Valkaria', source: 'Dragão Brasil #211, p. 69–75', porte: 'gra', rooms: 16, upkeep: 800, securityBase: 17, fixed: true, suites: true,
    start: ['suite', 'quarto-adicional', 'cristal-dimensional', 'runa-de-levitacao'],
    reminder: 'Dentro da torre, os personagens recebem +5 na Defesa e em testes de resistência.' },
  { id: 'residencia-paterfax', label: 'Residência Paterfax', short: 'Mansão senciente com PM próprios', source: 'Fim dos Tempos, Arco 2, p. 44', porte: 'bas', upkeep: 0, securityBase: 6, pool: 5,
    start: ['biblioteca', 'memorial', 'suite', 'suite'],
    reminder: 'Na base, todos podem gastar os PM da reserva coletiva. Ela recupera 1 PM por dia.' }
].map(t => Object.freeze({ special: true, changes: [], ...t })));

/** Tipo pelo id ou pelo texto de `system.tipo` (o sistema guarda texto livre). */
export const tipoOf = value => [...TIPOS, ...TIPOS_ESPECIAIS].find(t => t.id === value || fold(t.label) === fold(value)) ?? null;

/* ---------- cômodos (Tabela 3-7) ---------- */

/**
 * `prereq`: { porte: id mínimo, rooms: [ids] }. `security`: soma na segurança. `changes`: para todos os residentes.
 * `occupants`: o benefício vale só para quem dorme no cômodo (suíte, até dois). `repeat`: pode haver mais de um.
 * `furniture`: quantas mobílias o cômodo aceita (padrão 1). `reminder`: o que o mestre e os jogadores lembram à mão.
 * `start`: lembrete do início da aventura.
 */
export const COMODOS = [
  { id: 'adega', name: 'Adega', short: 'Aumenta o efeito de preparados e poções', reminder: 'Preparados e poções ingeridos pelos residentes: +1 por dado.' },
  { id: 'ala-dos-criados', name: 'Ala dos Criados', short: 'PM temporários', prereq: { porte: 'for' }, tempPM: true,
    start: 'Cada residente recebe 1d4 PM temporários por patamar (duram até serem gastos).' },
  { id: 'armorial', name: 'Armorial', short: 'Uma proficiência', start: 'Cada residente escolhe proficiência com um item (pode trocar no início de cada aventura).' },
  { id: 'biblioteca', name: 'Biblioteca', short: '+1 em Conhecimento', changes: [SKILL('conh')] },
  { id: 'calabouco', name: 'Calabouço', short: '+1 em Intimidação e CD de medo', changes: [SKILL('inti')], reminder: '+1 na CD dos efeitos de medo dos residentes.' },
  { id: 'camara-de-meditacao', name: 'Câmara de Meditação', short: '+1 em Vontade', changes: [SKILL('vont')] },
  { id: 'casa-da-guarda', name: 'Casa da Guarda', short: 'Segurança +4 e capangas', security: 4, prereq: { porte: 'for', rooms: ['guarita'] },
    reminder: 'Os guardas podem acompanhar um personagem como um pelotão de infantaria veterano (parceiro capanga, p. 241).' },
  { id: 'chapelaria', name: 'Chapelaria', short: 'Vestir um item adicional', prereq: { porte: 'for' }, changes: [VESTIDO(1)] },
  { id: 'cozinha', name: 'Cozinha', short: 'Levar pratos para viagem',
    start: 'Escolha dois pratos especiais (Tormenta20, p. 162): cada residente recebe os pratos "para viagem" (0,5 espaço, duram até o fim da aventura).' },
  { id: 'despensa', name: 'Despensa', short: 'Capacidade de carga +2', changes: [CARGA(2)] },
  { id: 'domo-protetor', name: 'Domo Protetor', short: 'Segurança +2 e proteção ambiental', security: 2, prereq: { rooms: ['gabinete-mistico'] },
    reminder: 'Base móvel pode entrar em ambientes inóspitos, como debaixo d\'água.' },
  { id: 'enfermaria', name: 'Enfermaria', short: '+1 em Cura e testes para estancar', changes: [SKILL('cura')], reminder: '+1 em testes para estancar sangramento e testes de morte.' },
  { id: 'estabulo', name: 'Estábulo', short: 'Bônus para animais e monstros', reminder: 'Cada parceiro animal ou monstro aumenta um bônus seu em +1 (montaria: pode ser +3m de deslocamento).' },
  { id: 'estufa', name: 'Estufa', short: '+1 na CD de preparados e poções', reminder: '+1 na CD dos preparados e poções dos residentes.' },
  { id: 'gabinete-mistico', name: 'Gabinete Místico', short: '+1 em Misticismo', changes: [SKILL('mist')] },
  { id: 'forjaria', name: 'Forjaria', short: '+1 no dano de uma arma', prereq: { rooms: ['oficina-de-trabalho'] },
    start: 'Cada residente escolhe uma arma: +1 nas rolagens de dano com ela até o fim da aventura.' },
  { id: 'ginasio', name: 'Ginásio', short: '+1 em Atletismo e dano desarmado', changes: [SKILL('atle')], reminder: '+1 nas rolagens de dano com ataques desarmados e armas naturais.' },
  { id: 'guarita', name: 'Guarita', short: 'Segurança +4', security: 4 },
  { id: 'jardim-ornamental', name: 'Jardim Ornamental', short: '+1 em Enganação', changes: [SKILL('enga')] },
  { id: 'laboratorio-arcano', name: 'Laboratório Arcano', short: 'Reduz o custo de uma magia arcana', prereq: { rooms: ['gabinete-mistico'] },
    start: 'Cada residente escolhe uma magia arcana: custa −1 PM até o fim da aventura.' },
  { id: 'lavanderia', name: 'Lavanderia', short: 'Aumenta bônus de vestuário',
    start: 'Cada residente escolhe um item de vestuário que modifique uma perícia: +1 nessa perícia até o fim da aventura.' },
  { id: 'memorial', name: 'Memorial', short: 'Bônus para o próximo personagem', reminder: 'Se um residente morrer, o próximo personagem do mesmo jogador recebe +1 em um atributo.' },
  { id: 'observatorio', name: 'Observatório', short: 'Rola dois dados em uma perícia', reminder: 'Treinados em Misticismo: uma vez por aventura, role dois dados num teste de perícia e use o melhor.' },
  { id: 'oficina-de-trabalho', name: 'Oficina de Trabalho', short: '+1 em Ofício', start: 'Cada residente escolhe um Ofício: +1 nele até o fim da aventura.' },
  { id: 'oratorio', name: 'Oratório', short: '+1 em Religião', changes: [SKILL('reli')] },
  { id: 'tabernaculo', name: 'Tabernáculo', short: 'Reduz o custo de uma magia divina', prereq: { rooms: ['oratorio'] },
    start: 'Cada residente escolhe uma magia divina: custa −1 PM até o fim da aventura.' },
  { id: 'patio-de-treinamento', name: 'Pátio de Treinamento', short: '+1 em ataques com uma arma',
    start: 'Cada residente escolhe uma arma: +1 nos testes de ataque com ela até o fim da aventura.' },
  { id: 'quarto-do-capitao', name: 'Quarto do Capitão', short: 'Segurança +2 e parceiro', security: 2, prereq: { rooms: ['casa-da-guarda'] },
    reminder: 'O capitão é um parceiro veterano (atirador, combatente, fortão ou guardião, definido ao construir) que pode acompanhar um residente.' },
  { id: 'sacada', name: 'Sacada', short: '+1 em Diplomacia', changes: [SKILL('dipl')] },
  { id: 'sala-de-estar', name: 'Sala de Estar', short: 'Espaço para três mobílias', furniture: 3 },
  { id: 'sala-de-guerra', name: 'Sala de Guerra', short: '+1 em Guerra e Iniciativa', changes: [SKILL('guer'), SKILL('inic')] },
  { id: 'sala-de-jogos', name: 'Sala de Jogos', short: '+1 em Jogatina e recuperação de PM', changes: [SKILL('joga')],
    reminder: 'Recupera 1 PM ao rolar 1 natural num teste relevante (a critério do mestre).' },
  { id: 'sala-de-mapas', name: 'Sala de Mapas', short: '+2 em buscas e jornadas', reminder: '+2 em testes de buscas (Tormenta20, p. 278) e de perigos complexos de viagem.' },
  { id: 'sala-do-tesouro', name: 'Sala do Tesouro', short: '+5% em rolagens de tesouros', treasureBonus: 5,
    reminder: 'Rolagens de d% de tesouro aleatório recebem +5% (a aba Tesouro do Grupo já soma).' },
  { id: 'salao-de-baile', name: 'Salão de Baile', short: '+1 em Nobreza', changes: [SKILL('nobr')] },
  { id: 'sauna', name: 'Sauna', short: 'Previne condições de cansaço', prereq: { porte: 'for' },
    reminder: 'Uma vez por aventura, num teste de resistência, cada residente rola dois dados e usa o melhor.' },
  { id: 'sistema-de-seguranca', name: 'Sistema de Segurança', short: 'Segurança +4 e bônus contra armadilhas', security: 4,
    reminder: 'Residentes: +2 em testes de resistência contra armadilhas.' },
  { id: 'sala-de-perigo', name: 'Sala de Perigo', short: '+2 em testes de treinamento', prereq: { rooms: ['sistema-de-seguranca'] },
    reminder: '+2 em testes da ação treinamento (Tormenta20, p. 277).' },
  { id: 'suite', name: 'Suíte', short: '+3 PV e descanso confortável', prereq: { porte: 'bas' }, occupants: 2, repeat: true, changes: [PV(3)],
    reminder: 'Vale para até dois residentes que durmam nela; descanso na base fica confortável para eles.' },
  { id: 'tablado', name: 'Tablado', short: '+1 em Atuação', changes: [SKILL('atua')] },
  { id: 'vergel', name: 'Vergel', short: '+1 em Sobrevivência', changes: [SKILL('sobr')] }
].map(r => Object.freeze({ cost: BUILD_COST, furniture: 1, changes: [], security: 0, ...r }));

/** Cômodos que só a base especial `only` tem. */
export const COMODOS_ESPECIAIS = Object.freeze([
  { id: 'quarto-adicional', name: 'Quarto Adicional', short: 'Acomoda mais 4 personagens', cost: 500, repeat: true, reminder: 'Aumenta a capacidade da base em +4 personagens.' },
  { id: 'cristal-dimensional', name: 'Cristal Dimensional', short: 'A torre se teletransporta', cost: 0, reminder: 'A torre pode se teletransportar para outro lugar desocupado e simular Viagem Planar sem componentes materiais. Via segura para Cande’ssah.' },
  { id: 'runa-de-levitacao', name: 'Runa de Levitação', short: 'A torre voa (36m)', cost: 0, reminder: 'Deslocamento de voo 36m, com um personagem de piloto (Pilotagem).' }
].map(r => Object.freeze({ only: 'torre-dos-libertadores', furniture: 1, changes: [], security: 0, ...r })));

export const comodoOf = id => COMODOS.find(c => c.id === id) ?? COMODOS_ESPECIAIS.find(c => c.id === id) ?? null;
/** Cômodo do catálogo pelo nome do item (sem o número das suítes repetidas: "Suíte 2"). */
export const comodoByName = name => [...COMODOS, ...COMODOS_ESPECIAIS].find(c => fold(c.name) === fold(String(name ?? '').replace(/\s+\d+$/, ''))) ?? null;

/* ---------- mobílias (Tabela 3-8) ---------- */

/**
 * `where`: cômodo → efeito naquele cômodo ({ changes, security, note, skillUp, occupants }); '*' = qualquer cômodo;
 * `outside`: fica do lado de fora (gárgula). `skillUp`: +1 num dos bônus de perícia do cômodo (ídolo dourado).
 */
export const MOBILIAS = [
  { id: 'armadura-decorativa', name: 'Armadura Decorativa', price: 2000, short: '+1 na Defesa', where: { '*': { changes: [DEF(1)] } } },
  { id: 'armario-de-remedios', name: 'Armário de Remédios', price: 2000, short: '+1 PV por dado de preparados e poções de cura',
    where: { enfermaria: { note: 'Preparados e poções de cura recuperam +1 PV por dado.' }, estufa: { note: 'Preparados e poções de cura recuperam +1 PV por dado.' } } },
  { id: 'banheira', name: 'Banheira', price: 300, short: 'Rola dois dados em Fortitude',
    where: { suite: { occupants: true, note: 'Quem dorme na suíte: uma vez por aventura, rola dois dados num teste de Fortitude e usa o melhor.' } } },
  { id: 'bar', name: 'Bar', price: 1000, short: '+1 PM', where: { '*': { changes: [PM(1)] } } },
  { id: 'bau-reforcado', name: 'Baú Reforçado', price: 300, short: 'Mais espaço de carga', where: { despensa: { changes: [CARGA(1)] } } },
  { id: 'bigorna', name: 'Bigorna', price: 500, short: 'Bônus em Ofício ou dano',
    where: { 'oficina-de-trabalho': { note: 'O bônus da oficina no Ofício escolhido sobe para +3.' }, forjaria: { note: 'O bônus de dano da forjaria sobe para +2.' } } },
  { id: 'colchao-de-penas-exoticas', name: 'Colchão de Penas Exóticas', price: 500, short: '+3 PV', where: { suite: { occupants: true, changes: [PV(3)] } } },
  { id: 'colmeia-de-pergaminhos', name: 'Colmeia de Pergaminhos', price: 2500, short: 'Aprende uma magia arcana',
    where: { biblioteca: { note: 'Conjuradores arcanos aprendem uma magia de qualquer círculo que possam lançar.' }, 'gabinete-mistico': { note: 'Conjuradores arcanos aprendem uma magia de qualquer círculo que possam lançar.' } } },
  { id: 'criatura-empalhada', name: 'Criatura Empalhada', price: 1000, short: 'Bônus em dano contra criaturas do mesmo tipo',
    where: { '*': { note: 'Bônus nas rolagens de dano contra criaturas do mesmo tipo igual ao patamar da criatura empalhada (o grupo fornece a carcaça).' } } },
  { id: 'engenho-automatizado', name: 'Engenho Automatizado', price: 3000, short: 'Diminui tempo de fabricação',
    where: { 'oficina-de-trabalho': { note: 'Fabricar itens não consumíveis e não mágicos na base leva metade do tempo.' } } },
  { id: 'espelho-de-corpo', name: 'Espelho de Corpo', price: 2000, short: 'Mais limite de vestuário ou bônus em perícias de Carisma',
    where: { chapelaria: { changes: [VESTIDO(1)] }, suite: { occupants: true, changes: [CARISMA(1)] } } },
  { id: 'gargula-animada', name: 'Gárgula Animada', price: 10000, short: 'Segurança +2 e parceiro', outside: true,
    where: { exterior: { security: 2, note: 'Pode acompanhar o grupo como parceiro fortão e guardião veterano.' } } },
  { id: 'idolo-dourado', name: 'Ídolo Dourado', price: 1200, short: 'Mais bônus em perícia', where: { '*': { skillUp: true } } },
  { id: 'lareira', name: 'Lareira', price: 2500, short: '+1 na CD de fogo e redução de fogo 2',
    where: Object.fromEntries(['sala-de-estar', 'cozinha', 'suite'].map(r => [r, { occupants: r === 'suite', changes: [FOGO(2)], note: '+1 na CD dos efeitos de fogo.' }])) },
  { id: 'lustre-de-cristal', name: 'Lustre de Cristal', price: 2500, short: '+1 por dado em um efeito de luz',
    where: { 'sala-de-estar': { note: 'Uma vez por aventura, um efeito de luz recebe +1 por dado.' }, 'salao-de-baile': { note: 'Uma vez por aventura, um efeito de luz recebe +1 por dado.' } } },
  { id: 'mapa-mundi', name: 'Mapa-Múndi', price: 1500, short: 'Melhora sala de guerra ou de mapas',
    where: { 'sala-de-guerra': { changes: [SKILL('guer'), SKILL('inic')] }, 'sala-de-mapas': { note: 'O bônus da sala de mapas sobe para +3.' } } },
  { id: 'mesa-de-reunioes', name: 'Mesa de Reuniões', price: 2000, short: 'Permite trocar iniciativa',
    where: { 'sala-de-guerra': { note: 'No início de cada combate, os personagens podem trocar entre si os valores de iniciativa rolados.' }, 'sala-de-estar': { note: 'No início de cada combate, os personagens podem trocar entre si os valores de iniciativa rolados.' } } },
  { id: 'obra-de-arte', name: 'Obra de Arte', price: 2000, short: 'Cura PM',
    where: { '*': { note: 'Uma vez por aventura, cada residente cura PM igual ao patamar × obras de arte na base.' } } },
  { id: 'planetario', name: 'Planetário', price: 1500, short: 'Mais um uso do observatório', where: { observatorio: { note: 'O bônus do observatório pode ser usado uma vez adicional por aventura.' } } },
  { id: 'prataria', name: 'Prataria', price: 2000, short: 'Mais refeições para viagem', where: { cozinha: { note: 'A cozinha prepara uma refeição para viagem adicional.' } } },
  { id: 'prateleiras-reforcadas', name: 'Prateleiras Reforçadas', price: 2000, short: 'Perícia treinada', where: { biblioteca: { note: 'Os residentes recebem uma perícia treinada.' } } },
  { id: 'quadro-de-diagramas', name: 'Quadro de Diagramas', price: 3000, short: 'Diminui custo de fabricação',
    where: { 'oficina-de-trabalho': { note: 'Fabricar itens mundanos na base custa um quarto do preço (consertar, um oitavo).' } } },
  { id: 'reliquia-abencoada', name: 'Relíquia Abençoada', price: 2500, short: 'Aprende uma magia divina ou bônus em resistências',
    where: { oratorio: { note: 'Conjuradores divinos recebem uma magia divina de qualquer círculo que possam lançar.' }, 'sala-de-estar': { changes: [RES(1)] } } },
  { id: 'retratos', name: 'Retratos', price: 1750, short: '+5 em testes para ajudar', where: { '*': { note: '+5 em testes de perícia para ajudar outros residentes.' } } },
  { id: 'roleta-ahleniense', name: 'Roleta Ahleniense', price: 2000, short: 'Rola novamente um teste', where: { 'sala-de-jogos': { note: 'Uma vez por aventura, role novamente um teste de perícia.' } } }
].map(Object.freeze);

/* ---------- homebrew do mestre ---------- */

/** Só os do livro (Tabelas 3-7 e 3-8). COMODOS e MOBILIAS recebem também os do mestre (homebrew/). */
export const COMODOS_LIVRO = Object.freeze([...COMODOS]);
export const MOBILIAS_LIVRO = Object.freeze([...MOBILIAS]);
const replaceTail = (list, book, extra) => { list.length = 0; list.push(...book, ...extra.filter(e => !book.some(b => b.id === e.id))); };
/** Troca os cômodos e mobílias do mestre (já no formato do catálogo). */
export function setHomebrewBases({ comodos = [], mobilias = [] } = {}) {
  replaceTail(COMODOS, COMODOS_LIVRO, comodos);
  replaceTail(MOBILIAS, MOBILIAS_LIVRO, mobilias);
}

export const mobiliaOf = id => MOBILIAS.find(m => m.id === id) ?? null;
export const mobiliaByName = name => MOBILIAS.find(m => fold(m.name) === fold(name)) ?? null;
/** Efeito da mobília naquele cômodo (ou null se ela não funciona lá). */
export const mobiliaEffect = (m, roomId) => (m ? m.where[roomId] ?? (m.outside ? null : m.where['*']) ?? null : null);
export const fitsRoom = (m, roomId) => !!mobiliaEffect(m, roomId);

/* ---------- estado de uma base ---------- */

/**
 * Estado simples de uma base, a partir dos dados da ficha (ou de um objeto de teste):
 * { porte, tipo, securityBase, rooms: [{ id, uid, name, damaged, occupants }], furniture: [{ id, uid, name, room, choice }] }
 * `room` da mobília: uid do cômodo, 'exterior' ou null (guardada).
 */
export function baseState({ porte = 'min', tipo = '', securityBase = 0, rooms = [], furniture = [], extraRooms = 0 } = {}) {
  return {
    extraRooms: Math.max(0, Number(extraRooms) || 0),
    porte: porteOf(porte).id, tipo: tipoOf(tipo)?.id ?? null, securityBase: Math.max(0, Number(securityBase) || 0),
    rooms: rooms.map(r => ({ occupants: [], damaged: false, ...r })), furniture: furniture.map(f => ({ room: null, choice: null, ...f }))
  };
}

export const maxRooms = state => tipoOf(state.tipo)?.rooms ?? porteOf(state.porte).rooms;
/** Manutenção por aventura, em T$. */
export const upkeepFor = state => tipoOf(state.tipo)?.upkeep ?? porteOf(state.porte).upkeep;
/** Cômodos que esta base pode erguer: os do livro, os do mestre e os exclusivos do tipo dela. */
export const roomCatalog = state => [...COMODOS, ...COMODOS_ESPECIAIS.filter(c => c.only === state.tipo)];
/** Reserva coletiva de PM (Residência Paterfax): média dos PM máximos mais o bônus; null se a base não tem. */
export function manaPool(state, maxPMs = []) {
  const bonus = tipoOf(state.tipo)?.pool;
  if (bonus === undefined) return null;
  return maxPMs.length ? Math.floor(maxPMs.reduce((s, v) => s + (Number(v) || 0), 0) / maxPMs.length) + bonus : 0;
}
/** Limite para construir: o do porte, mais o aposento extra de Âmago de Escultor (Guia de Deuses Menores p. 22). */
export const roomLimit = state => maxRooms(state) + (state.extraRooms ?? 0);
/** Âmago de Escultor: quem paga com o poder gasta 20% a menos em aposentos e mobílias. */
export const sculptorPrice = (price, sculptor) => (sculptor ? Math.floor(price * 0.8) : price);
export const roomCount = state => state.rooms.length;
export const hasRoom = (state, id, { working = false } = {}) => state.rooms.some(r => r.id === id && (!working || !r.damaged));
/** Quantas mobílias cabem num cômodo. */
export const roomCapacity = room => comodoOf(room?.id)?.furniture ?? 1;
/** Gárgulas: uma por categoria de porte acima de básico. */
export const gargoyleLimit = state => Math.max(0, porteRank(state.porte) - porteRank('bas'));

/** CD para construir cômodos ou subir de porte (20 + cômodos do porte). */
export const roomDC = porteId => BUILD_DC + porteOf(porteId).rooms;
/** A mesma CD para uma base que já existe (a Torre dos Libertadores tem mais cômodos que o porte dela). */
export const buildDCOf = state => BUILD_DC + maxRooms(state);
/** Custo e CD para subir de porte (diferença de preço, CD do novo porte). */
export function upgradeCost(state) {
  const next = tipoOf(state.tipo)?.fixed ? null : nextPorte(state.porte);
  if (!next) return null;
  return { porte: next.id, label: next.label, cost: next.cost - porteOf(state.porte).cost, dc: roomDC(next.id) };
}
/** Reforma: metade do custo de construção, CD 20 + número de cômodos da base. */
export const reformCost = state => ({ cost: BUILD_COST / 2, dc: BUILD_DC + roomCount(state) });
/** Reparar um cômodo danificado: metade do custo do cômodo. */
export const repairCost = room => (comodoOf(room?.id)?.cost ?? BUILD_COST) / 2;

/** Pode construir o cômodo? Devolve { ok, reason }. */
export function canBuildRoom(state, id) {
  const c = comodoOf(id);
  if (!c) return { ok: false, reason: 'Cômodo desconhecido.' };
  if (c.only && c.only !== state.tipo) return { ok: false, reason: `Exclusivo da ${tipoOf(c.only).label}.` };
  if (roomCount(state) >= roomLimit(state)) return { ok: false, reason: `A base já tem ${roomLimit(state)} cômodo(s)${upgradeCost(state) ? '; aumente o porte' : ''}.` };
  if (!c.repeat && hasRoom(state, id)) return { ok: false, reason: `A base já tem ${c.name}.` };
  if (c.prereq?.porte && porteRank(state.porte) < porteRank(c.prereq.porte)) return { ok: false, reason: `Precisa de base ${porteOf(c.prereq.porte).label.toLowerCase()} ou melhor.` };
  const missing = (c.prereq?.rooms ?? []).filter(r => !hasRoom(state, r)).map(r => comodoOf(r)?.name ?? r);
  if (missing.length) return { ok: false, reason: `Precisa de ${missing.join(' e ')}.` };
  return { ok: true, reason: '' };
}

/** Pode instalar a mobília `uid` no cômodo `roomUid` (ou 'exterior')? */
export function canInstall(state, uid, roomUid) {
  const f = state.furniture.find(x => x.uid === uid);
  const m = mobiliaOf(f?.id);
  if (!f || !m) return { ok: false, reason: 'Mobília desconhecida.' };
  if (roomUid === null || roomUid === '') return { ok: true, reason: '' };
  if (roomUid === 'exterior') {
    if (!m.outside) return { ok: false, reason: `${m.name} fica dentro de um cômodo.` };
    const used = state.furniture.filter(x => x.uid !== uid && x.id === m.id && x.room === 'exterior').length;
    if (used >= gargoyleLimit(state)) return { ok: false, reason: 'Só cabe uma gárgula por categoria de porte acima de básico.' };
    return { ok: true, reason: '' };
  }
  if (m.outside) return { ok: false, reason: `${m.name} fica do lado de fora.` };
  const room = state.rooms.find(r => r.uid === roomUid);
  if (!room) return { ok: false, reason: 'Cômodo não encontrado.' };
  if (!fitsRoom(m, room.id)) return { ok: false, reason: `${m.name} não funciona em ${comodoOf(room.id)?.name ?? room.name}.` };
  const used = state.furniture.filter(x => x.uid !== uid && x.room === roomUid).length;
  if (used >= roomCapacity(room)) return { ok: false, reason: `${room.name} já tem ${roomCapacity(room) > 1 ? `${roomCapacity(room)} mobílias` : 'uma mobília'}.` };
  return { ok: true, reason: '' };
}

/** Cômodos onde a mobília pode ficar agora (com vaga). */
export const roomsFor = (state, uid) => [
  ...(gargoyleLimit(state) ? [{ uid: 'exterior', name: 'Lado de fora' }] : []),
  ...state.rooms
].filter(r => canInstall(state, uid, r.uid).ok);

/** Segurança: base da ficha + tipo + cômodos e mobílias em funcionamento, de 0 a 20. */
export function security(state) {
  const parts = [];
  if (state.securityBase) parts.push({ label: 'Base', value: state.securityBase });
  const t = tipoOf(state.tipo);
  if (t?.security) parts.push({ label: t.label, value: t.security });
  for (const r of state.rooms) {
    const c = comodoOf(r.id);
    if (c?.security && !r.damaged) parts.push({ label: r.name ?? c.name, value: c.security });
  }
  for (const f of state.furniture) {
    const e = f.room === 'exterior' ? mobiliaEffect(mobiliaOf(f.id), 'exterior') : null;
    if (e?.security) parts.push({ label: f.name ?? mobiliaOf(f.id).name, value: e.security });
  }
  const raw = parts.reduce((s, p) => s + p.value, 0);
  return { total: Math.max(0, Math.min(SECURITY_MAX, raw)), raw, parts, bonus: Math.max(0, Math.min(SECURITY_MAX, raw)) - state.securityBase };
}

/** Penalidade de um invasor de ND `nd` (p. 246): { penalty, blocked }. */
export function invaderPenalty(securityTotal, nd) {
  const n = typeof nd === 'string' && nd.includes('/') ? Number(nd.split('/')[0]) / Number(nd.split('/')[1]) : Number(nd) || 0;
  const diff = securityTotal - n;
  return { penalty: diff > 0 ? Math.ceil(diff) : 0, blocked: diff >= 5 };
}

/**
 * Benefícios para um residente: { changes: [...], sources: [{ name, text }], reminders: [{ name, text }] }.
 * Cômodos danificados e as mobílias deles não contam. Suíte e mobílias da suíte só valem para quem dorme nela.
 */
export function residentBenefits(state, actorId) {
  const changes = [], sources = [], reminders = [];
  const t = tipoOf(state.tipo);
  if (t) {
    if (t.changes.length) { changes.push(...t.changes); sources.push({ name: t.label, text: t.short }); }
    if (t.reminder) reminders.push({ name: t.label, text: t.reminder });
  }
  const roomByUid = new Map(state.rooms.map(r => [r.uid, r]));
  for (const r of state.rooms) {
    if (r.damaged) continue;
    const c = comodoOf(r.id);
    if (!c) continue;
    const mine = !c.occupants || t?.suites || r.occupants.includes(actorId);
    if (!mine) continue;
    if (c.changes.length) { changes.push(...c.changes); sources.push({ name: r.name ?? c.name, text: c.short }); }
    if (c.reminder) reminders.push({ name: r.name ?? c.name, text: c.reminder });
    if (c.start) reminders.push({ name: r.name ?? c.name, text: c.start });
  }
  for (const f of state.furniture) {
    const m = mobiliaOf(f.id);
    if (!m || !f.room || f.room === 'exterior') continue;
    const room = roomByUid.get(f.room);
    if (!room || room.damaged) continue;
    const e = mobiliaEffect(m, room.id);
    if (!e) continue;
    if (e.occupants && !t?.suites && !room.occupants.includes(actorId)) continue;
    const label = `${f.name ?? m.name} (${room.name ?? comodoOf(room.id)?.name})`;
    let fx = e.changes ?? [];
    if (e.skillUp) {
      const skills = (comodoOf(room.id)?.changes ?? []).filter(ch => /^system\.pericias\.\w+\.bonus$/.test(ch.key));
      const pick = skills.find(ch => ch.key === `system.pericias.${f.choice}.bonus`) ?? skills[0];
      fx = pick ? [pick] : [];
      if (!pick) reminders.push({ name: label, text: 'O cômodo não dá bônus em perícia: o ídolo não tem efeito aqui.' });
    }
    if (fx.length) { changes.push(...fx); sources.push({ name: label, text: m.short }); }
    if (e.note) reminders.push({ name: label, text: e.note });
  }
  for (const f of state.furniture) {
    const e = f.room === 'exterior' ? mobiliaEffect(mobiliaOf(f.id), 'exterior') : null;
    if (e?.note) reminders.push({ name: f.name ?? mobiliaOf(f.id).name, text: e.note });
  }
  return { changes, sources, reminders };
}

/** Soma as mudanças iguais (mesma chave) num efeito só, como o sistema lê (texto numérico). */
export function mergeChanges(changes) {
  const out = new Map();
  for (const ch of changes) {
    const prev = out.get(ch.key);
    const v = Number(ch.value);
    if (prev && Number.isFinite(v) && Number.isFinite(Number(prev.value))) prev.value = String(Number(prev.value) + v);
    else if (!prev) out.set(ch.key, { key: ch.key, mode: ch.mode, value: String(ch.value), priority: null });
  }
  return [...out.values()];
}

/** Bônus de tesouro dos cômodos (Sala do Tesouro funcionando). */
export const treasureBonus = state => state.rooms.reduce((s, r) => s + (!r.damaged ? comodoOf(r.id)?.treasureBonus ?? 0 : 0), 0);

/** Empreendimento: bônus no teste de Inteligência = cômodos que a base pode ter; rende o resultado em TO. */
export function incomeOf(state, intTotal, { managed = false } = {}) {
  const to = Math.max(0, Math.floor(Number(intTotal) || 0)) * (managed ? 2 : 1);
  return { to, tc: to * 100 };
}

/** Patamar pelo nível (iniciante 1–4, veterano 5–10, campeão 11–16, lenda 17–20). */
export const patamar = level => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

/** Lembretes do início da aventura (cômodos e mobílias em funcionamento), sem repetir. */
export function adventureStartNotes(state) {
  const notes = [];
  const t = tipoOf(state.tipo);
  if (t?.id === 'residencia') notes.push({ name: t.label, text: t.reminder });
  for (const r of state.rooms) {
    const c = comodoOf(r.id);
    if (c?.start && !r.damaged && !notes.some(n => n.name === c.name)) notes.push({ name: c.name, text: c.start });
  }
  return notes;
}
