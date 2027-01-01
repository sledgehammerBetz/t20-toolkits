/**
 * Domínios — regras (funções puras). Tormenta20: Heróis de Arton, "Domínios" (p. 314–327).
 *
 * - Criar (p. 314): terras virgens, uma ação de domínio, T$ 5.000 e Nobreza CD 20 → nível 1, corte inexistente,
 *   popularidade tolerada, sem tesouro nem construções. Falhou: tenta de novo com outra ação e outros T$ 5.000.
 * - Características (p. 315–316): nível 1 a 7 (limitado pelo terreno, Tabela 4-9), corte, popularidade,
 *   fortificação, tesouro em lingotes de ouro (LO = T$ 1.000), construções (até 3 × nível) e unidades militares.
 * - Construções (p. 316–322, Tabela 4-10): perícia do grupo, CD 20 + nível, custo em LO pago mesmo na falha.
 * - Unidades (p. 322–323, Tabela 4-11); turno de domínio (p. 323–324): eventos (nível 3+), impostos (Tabela 4-12)
 *   e manutenção, duas ações (três com corte rica).
 * - Domínios místicos (p. 325), eventos (p. 325–327, Tabela 4-13), batalhas simplificadas e revoltas (p. 327).
 * - Benefícios valem para o regente (ou, pela regra opcional "Domínios e o Grupo", cada construção para um
 *   personagem) e não se acumulam com bases e negócios: core/structures.js fica com o maior.
 * - Estruturas únicas e Baronato de Karst: Guerra Artoniana, p. 123–126 e 210 (ESTRUTURAS_UNICAS, DOMINIOS_PRONTOS).
 */
export const PAGE = 'Heróis de Arton, p. 314–327';
export const CREATE_COST = 5000;
export const CREATE_DC = 20;
export const LO = 1000;
export const MAX_LEVEL = 7;
export const BASE_ACTIONS = 2;

const add = (key, value) => Object.freeze({ key, mode: 2, value: String(value) });
const SKILL = (k, v) => add(`system.pericias.${k}.bonus`, v);
const PM = v => add('system.attributes.pm.bonus.total', v);

/* ---------- terreno (Tabela 4-9) ---------- */

export const TERRENOS = Object.freeze([
  { id: 'colinas', name: 'Colinas', max: 5, potential: 5 },
  { id: 'deserto', name: 'Deserto', max: 4, potential: 6 },
  { id: 'floresta', name: 'Floresta', max: 4, potential: 6, racial: 6, racialNote: 'raças ligadas à natureza' },
  { id: 'montanha', name: 'Montanha', max: 3, potential: 7 },
  { id: 'pantano', name: 'Pântano', max: 3, potential: 7 },
  { id: 'planicie', name: 'Planície', max: 6, potential: 4 },
  { id: 'subterraneo', name: 'Subterrâneo', max: 2, potential: 8, racial: 6, racialNote: 'raças ligadas ao subterrâneo' }
].map(Object.freeze));
export const terrenoOf = id => TERRENOS.find(t => t.id === id) ?? TERRENOS.find(t => t.id === 'planicie');

/* ---------- corte e popularidade ---------- */

export const CORTES = Object.freeze([
  { id: 'inexistente', name: 'Inexistente', upkeep: 0, mod: -2, advisors: 0, actions: 0 },
  { id: 'pobre', name: 'Pobre', upkeep: 1, mod: 0, advisors: 0, actions: 0 },
  { id: 'comum', name: 'Comum', upkeep: 3, mod: 0, advisors: 1, actions: 0 },
  { id: 'rica', name: 'Rica', upkeep: 5, mod: 0, advisors: 3, actions: 1 }
].map(Object.freeze));
export const corteIndex = id => Math.max(0, CORTES.findIndex(c => c.id === id));
export const corteOf = id => CORTES[corteIndex(id)];

/** Popularidade de 0 (odiado) a 4 (adorado). */
export const POPULARIDADES = Object.freeze([
  { id: 'odiado', name: 'Odiado', mod: -5 },
  { id: 'impopular', name: 'Impopular', mod: -2 },
  { id: 'tolerado', name: 'Tolerado', mod: 0 },
  { id: 'popular', name: 'Popular', mod: 1 },
  { id: 'adorado', name: 'Adorado', mod: 2 }
].map(Object.freeze));

export const CONSELHEIROS = Object.freeze([
  { id: 'bispo', name: 'Bispo', skill: 'reli' },
  { id: 'capitao', name: 'Capitão da guarda', skill: 'guer' },
  { id: 'embaixador', name: 'Embaixador', skill: 'dipl' },
  { id: 'espiao', name: 'Espião', skill: 'enga' },
  { id: 'falcoeiro', name: 'Falcoeiro', skill: 'sobr' },
  { id: 'magistrado', name: 'Magistrado', skill: 'inve' },
  { id: 'mago', name: 'Mago da corte', skill: 'mist' },
  { id: 'menestrel', name: 'Menestrel', skill: 'atua' },
  { id: 'senescal', name: 'Senescal', skill: 'nobr' }
].map(Object.freeze));
export const conselheiroOf = id => CONSELHEIROS.find(c => c.id === id) ?? null;

/** Bônus de treinamento pelo nível do personagem (Tormenta20: +2, +4 no 7º, +6 no 15º). */
export const trainingBonus = level => (level >= 15 ? 6 : level >= 7 ? 4 : 2);

/* ---------- construções (Tabela 4-10) ---------- */

export const GRUPOS = Object.freeze({ nobr: 'Nobreza', guer: 'Guerra', enga: 'Enganação', reli: 'Religião', mist: 'Misticismo' });

/**
 * `skill`: perícia do teste; `cost` em LO; `needs`: construções exigidas; `terrain`: terrenos aceitos;
 * `changes`: fixas; `dynamic`: dependem do personagem; `choice`; `income`: dado de rendimento por turno;
 * `recruit`: unidade; `event`: modificador nas rolagens de eventos; `reminder`: o que se lembra à mão.
 */
export const CONSTRUCOES = [
  // Nobreza
  { id: 'adega', name: 'Adega', skill: 'nobr', cost: 4, short: '+3 PM', changes: [PM(3)] },
  { id: 'aqueduto', name: 'Aqueduto', skill: 'nobr', cost: 15, short: 'Encontros aleatórios: rola dois e escolhe', reminder: 'Quando rola encontros aleatórios, rola duas vezes e escolhe um resultado.' },
  { id: 'banhos-publicos', name: 'Banhos públicos', skill: 'nobr', cost: 7, short: '+5 em governar (já aplicado)' },
  { id: 'biblioteca', name: 'Biblioteca', skill: 'nobr', cost: 10, short: 'Treinado em uma perícia', reminder: 'Você se torna treinado em uma perícia (marque na ficha).' },
  { id: 'universidade', name: 'Universidade', skill: 'nobr', cost: 25, needs: ['biblioteca'], short: 'Um poder geral', reminder: 'Quando constrói a universidade, recebe um poder geral.' },
  { id: 'botica', name: 'Botica', skill: 'nobr', cost: 3, short: '+1 em Fortitude', changes: [SKILL('fort', 1)] },
  { id: 'cabana-de-caca', name: 'Cabana de caça', skill: 'nobr', cost: 2, short: 'Marca da Presa +1 passo', reminder: 'O dano da sua Marca da Presa aumenta em um passo.' },
  { id: 'cadafalso', name: 'Cadafalso', skill: 'nobr', cost: 1, short: '+2 em Intimidação', changes: [SKILL('inti', 2)] },
  { id: 'campo-de-treinamento', name: 'Campo de treinamento', skill: 'nobr', cost: 2, short: 'Recruta milícia', recruit: 'milicia' },
  { id: 'corte-de-lei', name: 'Corte de lei', skill: 'nobr', cost: 5, short: 'Resistência contra mental: rola dois', reminder: 'Em testes de resistência contra efeitos mentais, rola dois dados e usa o melhor.' },
  { id: 'curtume', name: 'Curtume', skill: 'nobr', cost: 4, short: '+2 na Defesa de capangas', reminder: 'Seus capangas (inclusive invocados por poderes) recebem +2 na Defesa.' },
  { id: 'estatua', name: 'Estátua', skill: 'nobr', cost: 2, short: 'Gasto máximo de PM +1', reminder: 'O máximo de PM que você gasta numa habilidade passa a ser seu nível +1.' },
  { id: 'estrada', name: 'Estrada', skill: 'nobr', cost: 10, short: '+2 em Iniciativa', changes: [SKILL('inic', 2)] },
  { id: 'estalagem', name: 'Estalagem', skill: 'nobr', cost: 8, needs: ['estrada'], short: 'Ação padrão extra uma vez por aventura', reminder: 'Uma vez por aventura, você pode realizar uma ação padrão adicional.' },
  { id: 'fazenda', name: 'Fazenda', skill: 'nobr', cost: 2, short: '1d6−2 LO por turno', income: 'fazenda' },
  { id: 'celeiro', name: 'Celeiro', skill: 'nobr', cost: 3, needs: ['fazenda'], short: 'Fazenda sem a penalidade' },
  { id: 'moinho', name: 'Moinho', skill: 'nobr', cost: 5, needs: ['fazenda'], short: 'Fazenda com d8' },
  { id: 'feira', name: 'Feira', skill: 'nobr', cost: 5, short: '1d4 LO por turno', income: 'feira' },
  { id: 'mercado', name: 'Mercado', skill: 'nobr', cost: 10, needs: ['feira'], short: 'Feira rende 1d8 LO' },
  { id: 'forja', name: 'Forja', skill: 'nobr', cost: 6, short: '+1 no dano de capangas', reminder: 'Seus capangas recebem +1 nas rolagens de dano.' },
  { id: 'forte', name: 'Forte', skill: 'nobr', cost: 10, short: 'Fortificação +2' },
  { id: 'armorial', name: 'Armorial', skill: 'nobr', cost: 3, needs: ['forte'], short: 'Orgulho −1 PM', reminder: 'O custo de Orgulho diminui em −1 PM.' },
  { id: 'castelo', name: 'Castelo', skill: 'nobr', cost: 25, needs: ['forte'], short: 'Fortificação do forte vira +5' },
  { id: 'ordem-de-cavalaria', name: 'Ordem de cavalaria', skill: 'nobr', cost: 20, needs: ['forte'], short: 'Baluarte −1 PM', reminder: 'O custo de Baluarte diminui em −1 PM.' },
  { id: 'sala-do-trono', name: 'Sala do trono', skill: 'nobr', cost: 5, needs: ['forte'], short: '+2 em Diplomacia', changes: [SKILL('dipl', 2)] },
  { id: 'madeireira', name: 'Madeireira', skill: 'nobr', cost: 15, terrain: ['floresta'], short: '1d8 LO por turno, −10% em eventos', income: 'madeireira', event: -10 },
  { id: 'masmorra', name: 'Masmorra', skill: 'nobr', cost: 20, short: '+2 na CD de habilidades (exceto magias)', reminder: '+2 na CD das suas habilidades (exceto magias).' },
  { id: 'mina', name: 'Mina', skill: 'nobr', cost: 20, terrain: ['montanha', 'subterraneo'], short: '1d12 LO por turno, −20% em eventos', income: 'mina', event: -20 },
  { id: 'obra-de-arte', name: 'Obra de arte', skill: 'nobr', cost: 3, short: '+1 em Vontade', changes: [SKILL('vont', 1)] },
  { id: 'oficina', name: 'Oficina', skill: 'nobr', cost: 2, short: '+2 em Ofício', dynamic: 'oficio' },
  { id: 'sede-de-guilda', name: 'Sede de guilda', skill: 'nobr', cost: 15, needs: ['oficina'], short: 'Uma melhoria por aventura', reminder: 'No início de cada aventura, um item à sua escolha recebe uma melhoria (exceto material especial), até um máximo de quatro.' },
  { id: 'palacio', name: 'Palácio', skill: 'nobr', cost: 100, short: '+1 no limite de parceiros', reminder: 'Seu limite de parceiros aumenta em +1.' },
  { id: 'palicada', name: 'Paliçada', skill: 'nobr', cost: 4, short: 'Fortificação +2' },
  { id: 'muralha', name: 'Muralha', skill: 'nobr', cost: 10, needs: ['palicada'], short: 'Fortificação da paliçada vira +5' },
  { id: 'poco-de-piche', name: 'Poço de piche', skill: 'nobr', cost: 6, terrain: ['pantano'], short: '+2 na CD de preparados e venenos', reminder: '+2 na CD dos seus preparados alquímicos e venenos.' },
  { id: 'porto', name: 'Porto', skill: 'nobr', cost: 10, short: '1d6 LO por turno', income: 'porto' },
  { id: 'docas', name: 'Docas', skill: 'nobr', cost: 4, needs: ['porto'], short: 'Audácia +1 e em ataques', reminder: 'Seu bônus de Audácia aumenta em +1 e pode ser usado em testes de ataque.' },
  { id: 'povoado-afastado', name: 'Povoado afastado', skill: 'nobr', cost: 4, short: 'Uma construção de outro terreno' },
  { id: 'quarto-luxuoso', name: 'Quarto luxuoso', skill: 'nobr', cost: 2, short: '+5 PV', changes: [add('system.attributes.pv.bonus.total', 5)] },
  { id: 'torre-de-vigia', name: 'Torre de vigia', skill: 'nobr', cost: 2, short: '+2 em Percepção', changes: [SKILL('perc', 2)] },
  // Guerra
  { id: 'canil', name: 'Canil', skill: 'guer', cost: 4, short: 'Recruta cães de guerra', recruit: 'caes' },
  { id: 'estrebaria', name: 'Estrebaria', skill: 'guer', cost: 10, short: 'Recebe montaria', reminder: 'Você recebe um cavalo de guerra veterano (se já tiver, vira mestre; se já for mestre, ganha os benefícios de outro parceiro iniciante aprovado pelo mestre).' },
  { id: 'pista-de-justa', name: 'Pista de justa', skill: 'guer', cost: 10, needs: ['estrebaria'], short: 'Recruta cavaleiros', recruit: 'cavaleiros' },
  { id: 'patio-de-treinamento', name: 'Pátio de treinamento', skill: 'guer', cost: 6, short: '+1 em ataques (ou uma proficiência)', choice: { ataque: '+1 em testes de ataque', proficiencia: 'Uma proficiência' } },
  { id: 'licas', name: 'Liças', skill: 'guer', cost: 2, needs: ['patio-de-treinamento'], short: 'Fúria +1', reminder: 'O bônus em ataque e dano de Fúria ou Fúria Divina aumenta em +1.' },
  { id: 'salao-de-guerreiros', name: 'Salão de guerreiros', skill: 'guer', cost: 4, needs: ['patio-de-treinamento'], short: 'Ataque Especial −1 PM', reminder: 'O custo de Ataque Especial diminui em −1 PM.' },
  { id: 'pista-de-arquearia', name: 'Pista de arquearia', skill: 'guer', cost: 2, short: 'Recruta arqueiros', recruit: 'arqueiros' },
  { id: 'posto-de-pedagio', name: 'Posto de pedágio', skill: 'guer', cost: 2, needs: ['estrada'], short: '+1 LO por nível com impostos altos' },
  { id: 'sala-de-mapas', name: 'Sala de mapas', skill: 'guer', cost: 8, short: 'Ação de movimento extra no 1º turno', reminder: 'Você recebe uma ação de movimento adicional no primeiro turno de cada combate.' },
  { id: 'torre-de-guarnicao', name: 'Torre de guarnição', skill: 'guer', cost: 5, short: 'Recruta guardas', recruit: 'guardas' },
  // Enganação
  { id: 'bazar', name: 'Bazar', skill: 'enga', cost: 5, short: '10% a seu favor em itens comuns', reminder: 'Comprando ou vendendo itens mundanos (não superiores, não mágicos), o preço muda 10% a seu favor.' },
  { id: 'caravancara', name: 'Caravançará', skill: 'enga', cost: 10, needs: ['bazar', 'estrada'], short: 'Cria caravanas', caravan: true },
  { id: 'emporio', name: 'Empório', skill: 'enga', cost: 10, needs: ['bazar'], short: '10% num item superior por aventura', reminder: 'Uma vez por aventura, compra ou vende um item superior com o preço 10% a seu favor.' },
  { id: 'esconderijo', name: 'Esconderijo', skill: 'enga', cost: 8, short: 'Recruta bandidos', recruit: 'bandidos' },
  { id: 'taverna', name: 'Taverna', skill: 'enga', cost: 10, short: 'Interrogar como ação livre', reminder: 'Uma vez por aventura, pode interrogar como ação livre e sem gastar dinheiro.' },
  { id: 'antro-de-jogatina', name: 'Antro de jogatina', skill: 'enga', cost: 10, needs: ['taverna'], short: '+2 em Enganação', changes: [SKILL('enga', 2)] },
  { id: 'arena-clandestina', name: 'Arena clandestina', skill: 'enga', cost: 15, needs: ['taverna'], short: 'Ataque Furtivo +1d6', reminder: 'Você recebe Ataque Furtivo +1d6 (cumulativo).' },
  { id: 'casa-de-prazeres', name: 'Casa de prazeres', skill: 'enga', cost: 10, needs: ['taverna'], short: 'Um favor por aventura', reminder: 'Uma vez por aventura, pode usar a habilidade Favor; se já tiver, +5 no teste de Diplomacia para usá-la.' },
  { id: 'palco', name: 'Palco', skill: 'enga', cost: 4, needs: ['taverna'], short: '+2 em Atuação', changes: [SKILL('atua', 2)] },
  { id: 'trupe-de-malabaristas', name: 'Trupe de malabaristas', skill: 'enga', cost: 4, short: '+1 em Reflexos', changes: [SKILL('refl', 1)] },
  // Religião
  { id: 'abadia', name: 'Abadia', skill: 'reli', cost: 12, short: 'Aprende uma magia divina', reminder: 'Você aprende uma magia divina da sua lista.' },
  { id: 'capela', name: 'Capela', skill: 'reli', cost: 5, short: '+2 em Religião', changes: [SKILL('reli', 2)] },
  { id: 'relicario', name: 'Relicário', skill: 'reli', cost: 8, needs: ['capela'], short: '+5 numa resistência por aventura', reminder: 'Uma vez por aventura, +5 num teste de resistência.' },
  { id: 'mosteiro', name: 'Mosteiro', skill: 'reli', cost: 15, short: '+3 PM para conjuradores divinos', dynamic: 'divino' },
  { id: 'santuario', name: 'Santuário', skill: 'reli', cost: 4, short: 'Um poder de druida', reminder: 'Você recebe um poder de druida.' },
  { id: 'bosque-sagrado', name: 'Bosque sagrado', skill: 'reli', cost: 5, needs: ['santuario'], short: 'Um companheiro animal fora do limite', reminder: 'Um dos seus companheiros animais não conta no limite de parceiros.' },
  { id: 'circulo-de-pedras', name: 'Círculo de pedras', skill: 'reli', cost: 10, needs: ['santuario'], short: 'Forma Selvagem +2 num atributo', reminder: 'Quando usa Forma Selvagem, aumenta um dos bônus de atributo em +2.' },
  { id: 'templo', name: 'Templo', skill: 'reli', cost: 15, short: 'Um poder de clérigo', reminder: 'Quando constrói o templo, recebe um poder de clérigo.' },
  { id: 'altar', name: 'Altar', skill: 'reli', cost: 3, needs: ['templo'], short: 'Canalizar Energia com d8', reminder: 'Quando usa Canalizar Energia, o dado muda para d8.' },
  { id: 'catedral', name: 'Catedral', skill: 'reli', cost: 20, needs: ['templo'], short: 'Dobra uma Missa por dia', reminder: 'Uma vez por dia, os efeitos de uma de suas Missas são dobrados.' },
  // Misticismo
  { id: 'estante-de-pergaminhos', name: 'Estante de pergaminhos', skill: 'mist', cost: 12, short: 'Aprende uma magia arcana', reminder: 'Você aprende uma magia arcana.' },
  { id: 'poco-de-adivinhacao', name: 'Poço de adivinhação', skill: 'mist', cost: 10, short: 'Rola 2d20 num teste por aventura', reminder: 'Uma vez por aventura, quando faz um teste, rola dois dados e usa o melhor.' },
  { id: 'salao-dos-misterios', name: 'Salão dos mistérios', skill: 'mist', cost: 15, short: '+2 em Misticismo', changes: [SKILL('mist', 2)] },
  { id: 'pedra-de-maldicoes', name: 'Pedra de maldições', skill: 'mist', cost: 6, needs: ['salao-dos-misterios'], short: '−5 na próxima resistência do alvo', reminder: 'Uma vez por aventura, uma criatura em alcance curto sofre −5 no próximo teste de resistência (até o fim do próximo turno dela).' },
  { id: 'sala-de-meditacao', name: 'Sala de meditação', skill: 'mist', cost: 5, short: '+3 PM para conjuradores arcanos', dynamic: 'arcano' },
  { id: 'torre-de-estudos', name: 'Torre de estudos', skill: 'mist', cost: 10, short: 'Um poder de arcanista', reminder: 'Quando constrói a torre, recebe um poder de arcanista cujos pré-requisitos cumpra.' },
  { id: 'arena-arcana', name: 'Arena arcana', skill: 'mist', cost: 6, needs: ['torre-de-estudos'], short: 'Raio Arcano +1 por dado', reminder: '+1 no dano de cada dado do seu Raio Arcano.' },
  { id: 'camara-mistica', name: 'Câmara mística', skill: 'mist', cost: 15, needs: ['torre-de-estudos'], short: 'Um aprimoramento por aventura', reminder: 'Uma vez por aventura, pode usar um poder de magia de aprimoramento, mesmo sem tê-lo, sem pagar PM.' },
  { id: 'circulo-de-poder', name: 'Círculo de poder', skill: 'mist', cost: 10, needs: ['torre-de-estudos'], short: '+1 na CD de magias arcanas', reminder: 'A CD para resistir às suas magias arcanas aumenta em +1.' },
  { id: 'linhas-misticas', name: 'Linhas místicas', skill: 'mist', cost: 25, needs: ['circulo-de-poder'], short: 'Recuperação de PM +1 por nível', reminder: 'Quando descansa, sua recuperação de PM aumenta em +1 por nível.' }
].map(c => Object.freeze({ needs: [], terrain: null, changes: [], ...c }));

/** Só as do livro. CONSTRUCOES recebe também as do mestre (homebrew/). */
export const CONSTRUCOES_LIVRO = Object.freeze([...CONSTRUCOES]);
export function setHomebrewConstrucoes(list = []) {
  CONSTRUCOES.length = 0;
  CONSTRUCOES.push(...CONSTRUCOES_LIVRO, ...list.filter(e => !CONSTRUCOES_LIVRO.some(b => b.id === e.id)));
}

/* ---------- estruturas únicas (Guerra Artoniana, p. 123–126 e 210) ---------- */

/**
 * O mestre concede cada uma quando a aventura pede: sem custo, sem teste e sem ocupar lote (o livro dá até dez a um
 * domínio de nível 1, que só tem três). Também ficam fora do sorteio de construções destruídas: são recompensa da
 * campanha, e quem tira é o mestre. `partner`: quem a traz; `council`: vale para todos os que administram o domínio;
 * `boon`: ajuda que se gasta uma vez por turno de domínio.
 */
export const ESTRUTURAS_UNICAS = Object.freeze([
  { id: 'guilda-dos-arqueiros', name: 'Guilda dos Arqueiros', partner: 'Almuth Benkhart', page: '123', short: 'Pista de arquearia e arqueiros pela metade; arqueiros causam 1d8+3' },
  { id: 'restaurante-barril-de-fogo', name: 'Restaurante Barril de Fogo', partner: 'Lasus de Gallien', page: '124', council: true, short: 'Pratos especiais do domínio em dobro', reminder: 'Pratos especiais adquiridos no domínio têm o efeito numérico dobrado (uma batata valkariana dá +2d6).' },
  { id: 'a-torre-de-loras', name: 'A Torre de Loras', partner: 'Lady Loras Karst', page: '124', short: 'Impostos: rola de novo cada 1; finanças com CD 15' },
  { id: 'estabulo-dos-cavalaricos', name: 'Estábulo dos Cavalariços', partner: 'Lothar Algherulff', page: '124', council: true, short: 'Treinado em Cavalgar, ou +2 se já for', dynamic: 'cavalgar' },
  { id: 'templo-biblioteca-de-tibar', name: 'Templo-Biblioteca de Tibar', partner: 'Isilgro Coração de Ouro', page: '124', short: 'Uma vez por turno, rola dois dados num teste do domínio', boon: 'Rolar dois dados e usar o melhor' },
  { id: 'orquestra-vazia', name: 'Orquestra Vazia', partner: 'Kadeen', page: '124', short: 'Uma vez por turno, +1d4 num teste de ação de domínio', boon: '+1d4 no teste' },
  { id: 'filial-do-presunto', name: 'Filial do Presunto', partner: 'Klunc', page: '124', short: 'Impostos: rola de novo cada 1 ou 2' },
  { id: 'a-guarda-de-karst', name: 'A Guarda de Karst', partner: 'Phryxos Filho de Goblin', page: '126', short: 'Convocar traz mais 1 unidade; camponeses com Defesa 16 e dano 1d8+1' },
  { id: 'capela-da-guerra', name: 'Capela da Guerra', partner: 'Senhor Porrada', page: '126', short: 'Tropas com +5 no dano' },
  { id: 'pier-dos-piratas', name: 'Píer dos Piratas', partner: 'Nargom Mandíbula', page: '126', short: 'Nos impostos, 1 LO e Jogatina CD 25 por 1d4+1 LO' },
  { id: 'exclave-kovith', name: 'Exclave Kovith', partner: 'libertos das minas de Kovith', page: '210', council: true, short: '+5 em Luta, Misticismo ou Pontaria uma vez por aventura', reminder: 'Uma vez por aventura, +5 em uma perícia entre Luta, Misticismo ou Pontaria.' }
].map(c => Object.freeze({ unique: true, skill: null, cost: 0, needs: [], terrain: null, changes: [], ...c })));
export const PIER = Object.freeze({ id: 'pier-dos-piratas', cost: 1, dc: 25, gain: '1d4+1' });

export const construcaoOf = id => CONSTRUCOES.find(c => c.id === id) ?? ESTRUTURAS_UNICAS.find(c => c.id === id) ?? null;
export const isUnique = id => !!construcaoOf(id)?.unique;

/** Domínios que uma aventura entrega prontos, sem custo nem teste. `council`: o grupo administra junto. */
export const DOMINIOS_PRONTOS = Object.freeze([
  { id: 'karst', name: 'Baronato de Karst', source: 'Guerra Artoniana, p. 123', council: true, terrain: 'floresta', river: true, level: 1, corte: 'inexistente', popularity: 3, treasury: 0,
    note: 'Entregue pela rainha Ayleth a quem presta juramento. O grupo administra junto, como um conselho.' }
].map(Object.freeze));
export const dominioProntoOf = id => DOMINIOS_PRONTOS.find(x => x.id === id) ?? null;

/* ---------- unidades (Tabela 4-11) ---------- */

export const UNIDADES = Object.freeze([
  { id: 'camponeses', name: 'Camponeses', building: null, cost: 0, upkeep: 0, power: 0.5, move: '9m', defense: 10, damage: '1d6', note: 'Só pela ação convocar camponeses; ficam até o fim do turno.' },
  { id: 'milicia', name: 'Milícia', building: 'campo-de-treinamento', cost: 1, upkeep: 0.25, power: 1, move: '9m', defense: 16, damage: '1d8+1' },
  { id: 'bandidos', name: 'Bandidos', building: 'esconderijo', cost: 2, upkeep: 0.5, power: 1, move: '9m', defense: 15, damage: '2d6' },
  { id: 'guardas', name: 'Guardas', building: 'torre-de-guarnicao', cost: 2, upkeep: 0.5, power: 2, move: '6m', defense: 19, damage: '1d8+2' },
  { id: 'arqueiros', name: 'Arqueiros', building: 'pista-de-arquearia', cost: 2, upkeep: 0.5, power: 2, move: '9m', defense: 15, damage: '1d8', note: 'Causam dano em alcance médio.' },
  { id: 'caes', name: 'Cães de guerra', building: 'canil', cost: 2, upkeep: 0.25, power: 2, move: '15m', defense: 14, damage: '1d6+3' },
  { id: 'cavaleiros', name: 'Cavaleiros', building: 'pista-de-justa', cost: 6, upkeep: 1, power: 5, move: '12m', defense: 24, damage: '1d8+3', note: '+1d8 de dano se causarem dano na rodada em que ficam adjacentes ao alvo.' }
].map(Object.freeze));
export const unidadeOf = id => UNIDADES.find(u => u.id === id) ?? null;

/* ---------- impostos (Tabela 4-12) ---------- */

export const IMPOSTOS = Object.freeze({
  1: { name: 'Aldeia', baixos: '1', medios: '1d3', altos: '1d3+1' },
  2: { name: 'Vilarejo', baixos: '1d3', medios: '1d3+1', altos: '2d4' },
  3: { name: 'Vila pequena ou feudo', baixos: '1d4', medios: '2d4', altos: '2d6' },
  4: { name: 'Vila grande ou baronato', baixos: '1d6', medios: '2d4+1', altos: '2d6+2' },
  5: { name: 'Cidade pequena ou condado', baixos: '1d8', medios: '2d6', altos: '2d8+2' },
  6: { name: 'Cidade grande ou ducado', baixos: '1d10', medios: '2d6+1', altos: '2d10+2' },
  7: { name: 'Metrópole ou reino pequeno', baixos: '1d12', medios: '2d8+1', altos: '2d12+2' }
});
export const TAX_LABELS = Object.freeze({ baixos: 'Baixos', medios: 'Médios', altos: 'Altos' });

/* ---------- eventos (Tabela 4-13) ---------- */

/**
 * `skills`: perícias que resolvem pela regra simplificada (CD 25 + 2 × nível); `battle`: invasores com Poder e
 * Guerra do líder; `ongoing`: dura até ser resolvido.
 */
export const EVENTOS = Object.freeze([
  { id: 'dragao', name: 'Ataque de dragão', from: 1, to: 2, text: 'O domínio perde um nível, uma construção aleatória e 1d6 unidades.' },
  { id: 'invasores', name: 'Invasores', from: 3, to: 7, battle: { power: 'd12xlvl', leader: '2d6+10' }, text: 'Uma força considerável ataca: batalha simplificada. Poder 1d12 por nível, líder com Guerra 2d6+10.' },
  { id: 'monstro', name: 'Monstro', from: 8, to: 11, skills: ['sobr'], text: 'Caçá-lo exige uma ação e Sobrevivência. Falhou ou não fez nada: popularidade −1 e uma construção aleatória destruída.' },
  { id: 'peste', name: 'Peste', from: 12, to: 15, text: 'Popularidade −1 e o domínio perde 1d3+1 unidades.' },
  { id: 'fenomeno-natural', name: 'Fenômeno natural', from: 16, to: 20, text: '1d6: 1) perde 1 nível; 2–3) perde uma construção aleatória; 4–6) ganhos −1d6 LO neste turno.' },
  { id: 'fenomeno-magico', name: 'Fenômeno mágico', from: 21, to: 22, text: '1d6: 1) sem ações de domínio neste turno; 2–3) −5 nas ações; 4–6) −2 nas ações.' },
  { id: 'diplomatica', name: 'Questão diplomática', from: 23, to: 26, skills: ['dipl'], text: 'Um emissário exige algo (o mestre decide: tributo de 2d6 LO, 1d4 tropas por dois turnos, uma construção…). Aceite, ignore ou use uma ação e Diplomacia para recusar sem consequências.' },
  { id: 'levante', name: 'Levante', from: 27, to: 30, text: 'A popularidade diminui em duas categorias.' },
  { id: 'intriga', name: 'Intriga', from: 31, to: 35, skills: ['enga'], text: 'Acabar com ela exige uma ação e Enganação. Falhou ou não fez nada: corte e popularidade −1.' },
  { id: 'justica', name: 'Questão de justiça', from: 36, to: 42, skills: ['intu', 'inve'], text: 'Julgar exige uma ação e Intuição ou Investigação. Falhou ou não fez nada: popularidade −2.' },
  { id: 'bandidos', name: 'Bandidos', from: 43, to: 52, ongoing: true, battle: { power: '2d4+lvl', leader: '2d4+5' }, text: 'No fim de cada turno, popularidade −1 até serem derrotados (uma ação e vencer a batalha). Poder 2d4 + nível, líder com Guerra 2d4+5.' },
  { id: 'corrupcao', name: 'Corrupção', from: 53, to: 56, ongoing: true, skills: ['intu', 'inve'], text: 'Ganhos −1d6 LO por turno até ser desbaratada (uma ação e Intuição ou Investigação); quando acaba, a corte diminui uma categoria.' },
  { id: 'comercial', name: 'Questão comercial', from: 57, to: 61, skills: ['dipl'], text: 'Resolver exige uma ação e Diplomacia. Falhou ou não fez nada: ganhos −2d6 LO neste turno.' },
  { id: 'saqueadores', name: 'Saqueadores', from: 62, to: 70, battle: { power: 'd8xlvl', leader: '2d4+10' }, text: 'Como invasores, mas menor: Poder 1d8 por nível, líder com Guerra 2d4+10.' },
  { id: 'nenhum', name: 'Nenhum evento', from: 71, to: 90, text: 'Um turno tranquilo.' },
  { id: 'regalia', name: 'Regalia', from: 91, to: 100, text: '1d6: 1–2) +1d6 LO neste turno; 3–4) +2 nos testes de ação neste turno; 5–6) popularidade +1.' }
].map(Object.freeze));
export const eventoOf = id => EVENTOS.find(e => e.id === id) ?? null;

/** Evento pela rolagem de d% (já com os modificadores; abaixo de 1 vale 1). */
export const eventByRoll = roll => EVENTOS.find(e => Math.max(1, Math.min(100, Math.floor(Number(roll) || 1))) >= e.from && Math.max(1, Math.min(100, Math.floor(Number(roll) || 1))) <= e.to);

/** CD para resolver eventos pela regra simplificada. */
export const eventDC = level => 25 + 2 * level;

/* ---------- domínio ---------- */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Turno em andamento: ações usadas, governar usado, modificador temporário e etapas feitas. */
export function normalizeTurn(raw = {}) {
  const gains = raw.gains && typeof raw.gains === 'object' ? raw.gains : {};
  return {
    n: Math.max(0, Math.floor(num(raw.n))), actions: Math.max(0, Math.floor(num(raw.actions))), governed: !!raw.governed,
    mod: Math.floor(num(raw.mod)), noActions: !!raw.noActions, extraActions: Math.max(0, Math.floor(num(raw.extraActions))),
    eventDone: !!raw.eventDone, taxesDone: !!raw.taxesDone, incomeMod: Math.floor(num(raw.incomeMod)),
    // Ajudas das estruturas únicas já gastas neste turno.
    boons: [...new Set((Array.isArray(raw.boons) ? raw.boons : []).filter(id => construcaoOf(id)?.boon))],
    // O que os impostos deste turno trouxeram (total, manutenção paga e por construção), para mostrar no mapa.
    income: num(raw.income), upkeep: num(raw.upkeep), gains: Object.fromEntries(Object.entries(gains).filter(([id, v]) => construcaoOf(id) && Number.isFinite(Number(v))).map(([id, v]) => [id, Number(v)])),
    log: Array.isArray(raw.log) ? raw.log.map(String).slice(-30) : []
  };
}

export function normalizeDomain(raw = {}) {
  const mystic = !!raw.mystic;
  const units = {};
  for (const u of UNIDADES) { const n = Math.max(0, Math.floor(num(raw.units?.[u.id]))); if (n) units[u.id] = n; }
  const buildings = [...new Set((Array.isArray(raw.buildings) ? raw.buildings : []).filter(id => construcaoOf(id)))];
  const corte = CORTES.some(c => c.id === raw.corte) ? raw.corte : 'inexistente';
  const maxAdv = corteOf(corte).advisors;
  return {
    id: String(raw.id ?? ''), name: String(raw.name ?? '').trim() || 'Domínio', regentId: raw.regentId ?? null,
    council: [...new Set((Array.isArray(raw.council) ? raw.council : []).filter(x => x && x !== raw.regentId).map(String))],
    mystic, terrain: terrenoOf(raw.terrain).id, river: !!raw.river, mysticElement: !!raw.mysticElement, racial: !!raw.racial,
    coexistsWith: raw.coexistsWith ?? null,
    level: clamp(Math.floor(num(raw.level, 1)), 0, MAX_LEVEL), corte,
    popularity: clamp(Math.floor(num(raw.popularity, 2)), 0, 4), revolt: !mystic && !!raw.revolt,
    treasury: Math.round(num(raw.treasury) * 100) / 100, buildings,
    advisors: (Array.isArray(raw.advisors) ? raw.advisors : []).filter(id => conselheiroOf(id)).slice(0, maxAdv),
    units, choices: raw.choices && typeof raw.choices === 'object' ? { ...raw.choices } : {},
    assign: raw.assign && typeof raw.assign === 'object' ? { ...raw.assign } : {},
    events: (Array.isArray(raw.events) ? raw.events : []).filter(e => eventoOf(e?.id)).map(e => ({ ...e })),
    offTerrain: raw.offTerrain ?? null,
    caravan: raw.caravan && Number(raw.caravan.dice) > 0 ? { dice: Math.floor(Number(raw.caravan.dice)), cost: Number(raw.caravan.cost) || 0 } : null,
    turn: normalizeTurn(raw.turn), notes: String(raw.notes ?? '')
  };
}

export const has = (d, id) => d.buildings.includes(id);
export const maxBuildings = d => 3 * d.level;
/** As que ocupam lote: todas, menos as estruturas únicas. */
export const commonBuildings = d => d.buildings.filter(id => !isUnique(id));
/** Quem administra: o regente e o conselho. */
export const administrators = d => [...new Set([d.regentId, ...(d.council ?? [])].filter(Boolean))];

/** Nível máximo do domínio pelo terreno (Tabela 4-9); místico pelo potencial mágico (menos o domínio normal da mesma terra). */
export function maxLevel(d, coexistLevel = 0) {
  const t = terrenoOf(d.terrain);
  if (d.mystic) return clamp(t.potential + (d.mysticElement ? 1 : 0) - Math.max(0, num(coexistLevel)), 0, MAX_LEVEL);
  return clamp((d.racial && t.racial ? t.racial : t.max) + (d.river ? 1 : 0), 0, MAX_LEVEL);
}

/** Fortificação: forte +2 (castelo +5) e paliçada +2 (muralha +5). */
export const fortification = d => (has(d, 'castelo') ? 5 : has(d, 'forte') ? 2 : 0) + (has(d, 'muralha') ? 5 : has(d, 'palicada') ? 2 : 0);

/** Ações de domínio por turno: 2, +1 com corte rica. */
export const actionsPerTurn = d => (d.turn.noActions ? 0 : BASE_ACTIONS + corteOf(d.corte).actions);
export const actionsLeft = d => Math.max(0, actionsPerTurn(d) - d.turn.actions);

/** Modificador nos testes de ações de domínio: corte, popularidade e o do turno (eventos, corte sem manutenção). */
export function actionMod(d) {
  const parts = [];
  const c = corteOf(d.corte);
  if (c.mod) parts.push({ name: `Corte ${c.name.toLowerCase()}`, value: c.mod });
  if (!d.mystic) { const p = POPULARIDADES[d.popularity]; if (p.mod) parts.push({ name: p.name, value: p.mod }); }
  if (d.turn.mod) parts.push({ name: 'Neste turno', value: d.turn.mod });
  return { total: parts.reduce((s, p) => s + p.value, 0), parts };
}

/** Bônus de conselheiro numa perícia (para quem não é treinado), pelo nível do regente. */
export function advisorBonus(d, skill, { trained = false, level = 1 } = {}) {
  if (trained) return 0;
  return d.advisors.some(id => conselheiroOf(id)?.skill === skill) ? trainingBonus(level) : 0;
}

/**
 * Custo em LO. Âmago de Escultor (Guia de Deuses Menores p. 22): 20% a menos, arredondado para baixo, no mínimo 1 LO.
 * Com `d`, a Guilda dos Arqueiros deixa a pista de arquearia pela metade.
 */
export function buildCost(c, sculptor = false, d = null) {
  const cost = d && c.id === 'pista-de-arquearia' && has(d, 'guilda-dos-arqueiros') ? c.cost / 2 : c.cost;
  return sculptor ? Math.min(cost, Math.max(1, Math.floor(cost * 0.8))) : cost;
}

/** O mestre pode conceder a estrutura única? */
export function canGrant(d, id) {
  const c = construcaoOf(id);
  if (!c?.unique) return { ok: false, reason: 'Só estruturas únicas são concedidas.' };
  return has(d, id) ? { ok: false, reason: `O domínio já tem ${c.name}.` } : { ok: true, reason: '' };
}

/** Pode erguer a construção? { ok, reason }. `sculptor`: o regente tem Âmago de Escultor (uma construção acima do limite). */
export function canBuild(d, id, sculptor = false) {
  const c = construcaoOf(id);
  if (!c) return { ok: false, reason: 'Construção desconhecida.' };
  if (has(d, id)) return { ok: false, reason: `O domínio já tem ${c.name}.` };
  if (c.unique) return { ok: false, reason: 'Estrutura única: só o mestre concede.' };
  if (d.mystic && !['mist', 'reli'].includes(c.skill)) return { ok: false, reason: 'Domínio místico: só construções de Misticismo ou Religião.' };
  const max = maxBuildings(d) + (sculptor ? 1 : 0);
  if (commonBuildings(d).length >= max) return { ok: false, reason: `Limite de ${max} construções (3 × nível${sculptor ? ' + 1' : ''}).` };
  const missing = c.needs.filter(n => !has(d, n)).map(n => construcaoOf(n)?.name ?? n);
  if (missing.length) return { ok: false, reason: `Precisa de ${missing.join(' e ')}.` };
  if (c.terrain && !c.terrain.includes(d.terrain)) {
    const free = has(d, 'povoado-afastado') && !d.offTerrain;
    if (!free) return { ok: false, reason: `Só em ${c.terrain.map(t => terrenoOf(t).name.toLowerCase()).join(' ou ')}${has(d, 'povoado-afastado') ? ' (o povoado afastado já foi usado)' : ' (ou com um povoado afastado)'}.` };
  }
  return { ok: true, reason: '' };
}

/** A construção usa o povoado afastado (terreno diferente)? */
export const usesOutpost = (d, id) => { const c = construcaoOf(id); return !!c?.terrain && !c.terrain.includes(d.terrain); };

export const buildDC = d => 20 + d.level;

/** Governar: { level, cost (LO), dc } ou null se no máximo. `bonus` dos banhos públicos já vem em `bathBonus`. */
export function governCost(d, coexistLevel = 0) {
  const next = d.level + 1;
  if (next > maxLevel(d, coexistLevel)) return null;
  return { level: next, cost: 5 * next, dc: 20 + 2 * next, bathBonus: has(d, 'banhos-publicos') ? 5 : 0 };
}

/** Fórmula de rendimento das construções por turno: [{ id, name, formula }]. */
export function buildingIncome(d) {
  const out = [];
  if (has(d, 'fazenda')) {
    const die = has(d, 'moinho') ? 'd8' : 'd6';
    out.push({ id: 'fazenda', name: 'Fazenda', formula: has(d, 'celeiro') ? `1${die}` : `1${die}-2` });
  }
  if (has(d, 'feira')) out.push({ id: 'feira', name: has(d, 'mercado') ? 'Feira (mercado)' : 'Feira', formula: has(d, 'mercado') ? '1d8' : '1d4' });
  if (has(d, 'madeireira')) out.push({ id: 'madeireira', name: 'Madeireira', formula: '1d8' });
  if (has(d, 'mina')) out.push({ id: 'mina', name: 'Mina', formula: '1d12' });
  if (has(d, 'porto')) out.push({ id: 'porto', name: 'Porto', formula: '1d6' });
  for (const id of d.buildings) {
    const c = construcaoOf(id);
    if (c?.incomeFormula) out.push({ id, name: c.name, formula: c.incomeFormula });
  }
  return out;
}

/** Fórmula dos impostos (místico: 1 LO por nível; revolta: 0). */
export function taxFormula(d, level = 'medios') {
  if (d.mystic) return String(d.level);
  if (d.revolt || d.level < 1) return '0';
  return IMPOSTOS[d.level]?.[level] ?? '0';
}

/** Os dados dos impostos com a Torre de Loras (rola de novo cada 1) e a Filial do Presunto (cada 1 ou 2), uma vez por dado. */
export function taxRoll(d, level = 'medios') {
  const again = has(d, 'filial-do-presunto') ? 'r<=2' : has(d, 'a-torre-de-loras') ? 'r=1' : '';
  return taxFormula(d, level).replace(/\d+d\d+/g, die => die + again);
}

/** CD da ação finanças (15 com a Torre de Loras). */
export const financeDC = d => (has(d, 'a-torre-de-loras') ? 15 : 20);

/** Ajudas de uma vez por turno que ainda dá para usar. */
export const boonsLeft = d => ESTRUTURAS_UNICAS.filter(c => c.boon && has(d, c.id) && !d.turn.boons.includes(c.id));

/** Fórmula do teste com as ajudas escolhidas: o dado e o que se soma. */
export const boonDice = ids => ({ die: ids.includes('templo-biblioteca-de-tibar') ? '2d20kh' : '1d20', plus: ids.includes('orquestra-vazia') ? '1d4' : '' });

/** A unidade neste domínio, com o que as estruturas únicas mudam (Defesa, dano e manutenção). */
export function unitStats(d, id) {
  const u = { ...unidadeOf(id) };
  if (id === 'arqueiros' && has(d, 'guilda-dos-arqueiros')) Object.assign(u, { damage: '1d8+3', upkeep: u.upkeep / 2 });
  if (id === 'camponeses' && has(d, 'a-guarda-de-karst')) Object.assign(u, { defense: 16, damage: '1d8+1' });
  if (has(d, 'capela-da-guerra')) {
    const [dice, bonus] = u.damage.split('+');
    u.damage = `${dice}+${(Number(bonus) || 0) + 5}`;
  }
  return u;
}

/** Posto de pedágio: +1 LO por nível com impostos altos. */
export const tollBonus = (d, level) => (!d.mystic && level === 'altos' && has(d, 'posto-de-pedagio') ? d.level : 0);

/** Modificador nas rolagens de eventos (madeireira −10%, mina −20%). */
export const eventRollMod = d => d.buildings.reduce((s, id) => s + (construcaoOf(id)?.event ?? 0), 0);

/** Manutenção por turno (LO): corte e unidades. */
export function upkeepOf(d) {
  const court = corteOf(d.corte).upkeep;
  const units = UNIDADES.map(u => ({ id: u.id, name: u.name, count: d.units[u.id] ?? 0, each: unitStats(d, u.id).upkeep })).filter(u => u.count && u.each);
  return { court, units, total: court + units.reduce((s, u) => s + u.count * u.each, 0) };
}

/** Poder total das unidades. */
export const armyPower = d => UNIDADES.reduce((s, u) => s + (d.units[u.id] ?? 0) * u.power, 0);

/**
 * Batalha simplificada: modificadores do teste oposto de Guerra.
 * Devolve { regentBonus, enemyBonus } (diferença de Poder para o maior, Fortificação para o regente).
 */
export function battleMods({ power = 0, enemyPower = 0, fort = 0 } = {}) {
  const diff = num(power) - num(enemyPower);
  return { regentBonus: Math.max(0, diff) + num(fort), enemyBonus: Math.max(0, -diff) };
}

/** Resultado pela margem (regente − inimigo). Empate fica com o regente ("regente vence"). */
export function battleOutcome(margin) {
  const m = num(margin);
  if (m >= 10) return { tier: 3, win: true, name: 'Vitória total', text: 'Invasores repelidos; espólios de 1d6 LO.', loot: '1d6' };
  if (m >= 5) return { tier: 2, win: true, name: 'Vitória', text: 'Invasores repelidos.' };
  if (m >= 0) return { tier: 1, win: true, name: 'Vitória com perdas', text: 'Invasores repelidos, mas o domínio perde 1d3 unidades.', units: '1d3' };
  if (m > -5) return { tier: -1, win: false, name: 'Derrota', text: 'Invasores saqueiam: o domínio perde 1d3+1 unidades e 2d6 LO.', units: '1d3+1', lo: '2d6' };
  if (m > -10) return { tier: -2, win: false, name: 'Derrota grave', text: 'Invasores queimam: perde 1d4+1 unidades, 3d6 LO e uma construção aleatória.', units: '1d4+1', lo: '3d6', building: true };
  return { tier: -3, win: false, name: 'Massacre', text: 'Invasores massacram: perde 2d4+1 unidades, 4d6 LO, uma construção aleatória e um nível.', units: '2d4+1', lo: '4d6', building: true, level: true };
}

/** Muda a popularidade; abaixo de odiado começa uma revolta, que acaba em impopular ou mais. */
export function shiftPopularity(d, delta) {
  if (d.mystic || !delta) return { popularity: d.popularity, revolt: d.revolt };
  const raw = d.popularity + delta;
  const popularity = clamp(raw, 0, 4);
  let revolt = d.revolt;
  if (raw < 0) revolt = true;
  if (popularity >= 1) revolt = false;
  return { popularity, revolt };
}

/** Muda a corte em `delta` categorias (mantém os conselheiros que ainda cabem). */
export function shiftCourt(d, delta) {
  const i = clamp(corteIndex(d.corte) + delta, 0, CORTES.length - 1);
  const corte = CORTES[i].id;
  return { corte, advisors: d.advisors.slice(0, CORTES[i].advisors) };
}

/** Perde `n` unidades, das mais fracas para as mais fortes (o mestre pode ajustar à mão). */
export function loseUnits(units, n) {
  const next = { ...units };
  let left = Math.max(0, Math.floor(num(n)));
  for (const u of [...UNIDADES].sort((a, b) => a.power - b.power)) {
    while (left > 0 && (next[u.id] ?? 0) > 0) { next[u.id] -= 1; left -= 1; }
    if (!next[u.id]) delete next[u.id];
  }
  return next;
}

/** Recrutar: até o nível do domínio por ação, com a construção; custo em LO. */
export function canRecruit(d, unitId, count = 1) {
  const u = unidadeOf(unitId);
  if (!u || !u.building) return { ok: false, reason: 'Unidade desconhecida (camponeses vêm da ação convocar).' };
  if (!has(d, u.building)) return { ok: false, reason: `Precisa de ${construcaoOf(u.building).name}.` };
  const n = Math.floor(num(count));
  if (n < 1) return { ok: false, reason: 'Recrute pelo menos uma unidade.' };
  if (n > d.level) return { ok: false, reason: `No máximo ${d.level} unidades por ação (nível do domínio).` };
  return { ok: true, reason: '', cost: u.cost * n };
}

/** Caravançará: CD 20 + dados gastos; ganho por dado pela margem. */
export function caravanReturn(dice, test) {
  const n = Math.max(0, Math.floor(num(dice)));
  const margin = num(test) - (20 + n);
  if (margin < 0) return { dc: 20 + n, ok: false, formula: null };
  const per = margin >= 10 ? '2d4+1' : margin >= 5 ? '1d6+1' : '1d4+1';
  return { dc: 20 + n, ok: true, per, formula: Array.from({ length: n }, () => `(${per})`).join(' + ') || '0' };
}

/* ---------- benefícios ---------- */

/** Quem recebe cada construção: o regente, ou o personagem indicado (regra opcional "Domínios e o Grupo"). */
export const beneficiaryOf = (d, buildingId) => d.assign?.[buildingId] || d.regentId;

/**
 * Mudanças e lembretes do domínio para um personagem.
 * `who`: { id, divine, arcane, craftSkills, rides }. Estruturas únicas com `council` valem para todos os que administram.
 */
export function domainBenefits(d, who = {}) {
  const changes = [], sources = [], reminders = [];
  for (const id of d.buildings) {
    const c = construcaoOf(id);
    if (c.council ? !administrators(d).includes(who.id) : beneficiaryOf(d, id) !== who.id) continue;
    const fx = [...c.changes];
    if (c.dynamic === 'divino') { if (who.divine) fx.push(PM(3)); else reminders.push({ name: c.name, text: 'Só conjuradores divinos recebem os +3 PM.' }); }
    if (c.dynamic === 'arcano') { if (who.arcane) fx.push(PM(3)); else reminders.push({ name: c.name, text: 'Só conjuradores arcanos recebem os +3 PM.' }); }
    if (c.dynamic === 'oficio') fx.push(...(who.craftSkills ?? []).map(k => SKILL(k, 2)));
    if (c.dynamic === 'cavalgar') fx.push(who.rides ? SKILL('cava', 2) : Object.freeze({ key: 'system.pericias.cava.treinado', mode: 5, value: 'true' }));
    if (c.choice) {
      const pick = d.choices?.[id] in c.choice ? d.choices[id] : Object.keys(c.choice)[0];
      if (pick === 'ataque') fx.push(add('system.modificadores.ataque.geral', 1));
      else reminders.push({ name: c.name, text: 'Você recebe uma proficiência à sua escolha.' });
    }
    if (fx.length) { changes.push(...fx); sources.push({ name: c.name, text: c.short }); }
    if (c.reminder) reminders.push({ name: c.name, text: c.reminder });
  }
  if (d.mystic && d.regentId === who.id && d.level > 0) {
    changes.push(PM(d.level * d.level));
    sources.push({ name: 'Domínio místico', text: `+${d.level * d.level} PM (nível²)` });
  }
  return { changes, sources, reminders };
}
