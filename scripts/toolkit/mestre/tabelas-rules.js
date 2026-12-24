/**
 * Tabelas para o mestre (Dragão Brasil #218 p. 46–53): sorteios para improvisar. Regras puras.
 * Os resultados estão resumidos; a descrição completa está na revista.
 */
import { HERO_TABLES, weighted } from './tabelas-herois.js';

export const BOOK = 'Dragão Brasil 218 p. 46–53';
const T = (label, rows) => Object.freeze({ label, rows: Object.freeze(rows) });

export const TABLES = Object.freeze({
  viagem: T('Encontro de viagem', [
    'Um cervo albino encara o grupo e foge: os rastros levam a uma caverna mágica.', 'Um velho caolho troca um tibar por uma profecia, verdadeira ou não.',
    'Um cadáver meio desenterrado usa um colar que era de um dos personagens.', 'Um mago novato tenta capturar um familiar selvagem.',
    'Um comboio do Exército do Reinado, com um general que não explica nada.', 'Um ritual de cultistas seminus com o símbolo de Marah.',
    'Uma caravana de goblins vende poções (sorteie as poções na tabela de tesouro).', 'Um paladino de Valkaria procura um “escolhido”: acha que é um dos personagens.',
    'Uma senhora oferece abrigo e sopa. À meia-noite some, até da memória dos heróis.', 'Bandidos bêbados que nunca concluíram um assalto pedem dicas.'
  ]),
  taverna: T('Taverna fora do comum', [
    'A comida é excelente, mas só atendem quem fala rimando.', 'Quem bebe a cerveja especial fala outro idioma por um dia.', 'A dona é uma clériga aposentada de Tanna-Toh: ama fofocas e odeia segredos.',
    'Bardos só param de cantar se perderem uma batalha de canções.', 'Uma sombra sem dono dança no palco à meia-noite.', 'Os retratos mudam de expressão conforme as conversas.',
    'Ninguém pergunta sobre o segundo andar. Quem pergunta desaparece.', 'Um hynne aposta sobre qualquer coisa.'
  ]),
  rumor: T('Rumor', [
    'Um deus menor ascendeu no Deserto da Perdição.', 'A Academia Arcana aceita mortos-vivos e liches como alunos.', 'Em Tamu-ra há um torneio só para quem nunca matou ninguém.',
    'Um dragão e uma humana fugiram para o que sobrou do labirinto de Tapista.', 'Um bairro de Vectora flutua de cabeça para baixo.', 'Clérigos de Wynna sumiram depois de tocar em certos grimórios.',
    'Dois feudos de Trebuck brigam por uma vaca que dá leite de ouro.', 'Elfos têm o mesmo pesadelo com Lenórienn e acordam com folhas pretas no cabelo.', 'Azgher piscou no céu por um segundo.',
    'Um barco cheio de ouro e de sussurros aparece e some nos portos do Mar do Dragão-Rei.', 'Goblins ganham de magos no xadrez, apostando poções.', 'Alguém viu Khalmyr em pessoa. Ele chorava.'
  ]),
  problema: T('Problema', [
    'Monstros invadiram uma cidade próxima.', 'Um NPC importante morreu, e os amigos dele são suspeitos.', 'Guildas ou gangues rivais estão em guerra.', 'Uma praga sobrenatural se espalha pela cidade.',
    'Monstros atacam quem entra ou sai do vilarejo.', 'Mercadores disputam as rotas da região.', 'Um desastre destruiu parte da cidade e revelou uma masmorra.', 'Clérigos de Thyatis viram sinais de uma profecia maligna.',
    'Plebeus são arrastados para uma guerra injusta.', 'Uma organização política ou religiosa ameaça as pessoas.', 'Uma cidade está cercada por inimigos do grupo.', 'Um escândalo ameaça o poder local.'
  ]),
  masmorra: T('Conceito de masmorra', [
    'Ruínas do templo de um dos vinte deuses.', 'Cidade subterrânea bem preservada.', 'Teste dos minotauros para o labirinto de Tapista.', 'Mistura-se ao esgoto de uma cidade.',
    'Cômodos ligados por portais: 1 em 1d10 de levar a outro lugar.', 'Feita num meteorito.', 'Laboratório de um arcanista sádico, com um monstro por câmara.', 'Guarda um tesouro que ninguém alcançou.',
    'Covil de uma linhagem de aranhas gigantes.', 'Tumba de uma civilização antiga, perturbada por clérigos de Tenebra.', 'Rota comercial de Doherimm tomada pelo Império Trollkyrka.', 'Prisão de um deus menor cujo nome foi apagado.',
    'A entrada só surge em eclipses ou alinhamentos.', 'Obra de goblins inventores, cheia de armadilhas.', 'Está sendo consumida pela Tormenta.', 'Santuário de Lena conspurcado por hereges.',
    'As paredes são de carne e osso.', 'Teste dos clérigos de Khalmyr para criminosos.', 'Obra de um dragão paranoico, com armadilhas e ilusões até o covil.', 'Sem início nem fim: as câmaras mudam conforme as ações do grupo.'
  ]),
  estado: T('Estado da masmorra', [
    'Prestes a desmoronar: impacto ou efeito de área tem 1 em 1d4 de causar um colapso.', 'Deserta: −2 em Furtividade, porque todo som ecoa.', 'Bem conservada: −2 para abrir fechaduras, sabotar e quebrar.',
    'Cheia de vida: barulho alto tem 1 em 1d4 de atrair 1d6 lacaios.'
  ]),
  camara: T('Câmara inesperada', [
    'Salão de teto estrelado que gira, com uma ampulheta de areia que sobe.', 'Refeitório de pratos fantasmas: quem come vê memórias de um guerreiro morto.', 'Altar de Hyninn: quem entra sem roubar algo da sala anterior perde um tesouro.',
    'Forja quente sem ferreiro: o item jogado nela volta encantado ou amaldiçoado.', 'Escadaria sem fim: quem desiste está no início da masmorra.', 'Prisão de cristal com o verdadeiro de um dos personagens. O outro é um duplo.',
    'Quarto infantil em que bonecos cantam um enigma do chefe.', 'Biblioteca de pergaminhos vivos e sarcásticos.'
  ]),
  tesouro: T('Tesouro curioso', [
    'Tibar do Pirata: cai em pé e tem 1 em 1d4 de explodir como bomba.', 'Livro de Kovirch: grimório sem texto que sussurra feitiços em sonhos.', 'Luvas da Verdade: não servem em quem guarda um segredo importante.',
    'Anel dos Idiomas Cansativos: Compreensão, mas cada idioma novo cala o usuário por um dia.', 'Poção do Guerreiro Sortudo: Concentração de Combate no próximo ataque, e atordoado até o próximo turno.', 'Bracelete do Construtor: conversa com paredes.',
    'Escudo do Cântico Refletor: Dissipar Magia uma vez por aventura, rimando até o fim do combate.', 'Colar dos Felinos: atrai gatos, sempre.', 'Cajado da Chuva Secreta: bordão e guarda-chuva; na chuva, Toque Chocante uma vez por aventura.',
    'Capa do Clérigo de Guerra: +1 em Reflexos para devoto de Arsenal que gritar o nome dele.'
  ]),
  habitante: T('Habitante não hostil', [
    'Ogro que pinta com sangue e frutas: ataca só quem critica a arte.', 'Goblin velho e cego que acredita ser um dragão.', 'Pamgra que só deixa passar quem arrumar os escombros numa sequência harmônica.', 'Kobold de toga de mago e 0 PM, que blefa com fogos de artifício.',
    'Espírito de luz que guia o grupo a armadilhas por diversão.', 'Glop inteligente que quer debater filosofia.', 'Esqueleto bardo que só quer um público.', 'Clérigo morto-vivo que quer converter o grupo a Lena.'
  ]),
  ...HERO_TABLES
});

/** Nomes de taverna: d20 em cada parte. */
const TAVERN = Object.freeze({
  first: 'Lira, Golfinho, Anão, Pégaso, Cabana, Rosa, Cervo, Pato, Porco, Macaco, Bode, Espírito, Horda, Bufão, Balde, Coroa, Corvo, Cão, Aranha, Dragão'.split(', '),
  second: 'Dourado, Prateado, Barbudo, Risonho, Dançarino, Brilhante, Tonto, Feroz, Caído, Desconfiado, Bêbado, Lenhador, Vagante, Caolho, Feliz, Mágico, Sedento, Esfolado, Sonolento, Fugaz'.split(', ')
});
const FEMALE = new Set(['Lira', 'Cabana', 'Rosa', 'Horda', 'Coroa', 'Aranha']);
export function tavernName(a, b) {
  const first = TAVERN.first[a - 1], word = TAVERN.second[b - 1], fem = FEMALE.has(first);
  if (!first || !word) return '';
  const second = !fem ? word : word === 'Lenhador' ? 'Lenhadora' : word.replace(/o$/, 'a');
  return `${fem ? 'A' : 'O'} ${first} ${second}`;
}

/** Sorteia uma tabela. `random`: () => [0, 1). 'nome' = nome de taverna. */
export function drawTable(id, { random = Math.random } = {}) {
  const die = n => 1 + Math.floor(random() * n);
  if (id === 'nome') return { id, label: 'Nome de taverna', text: tavernName(die(20), die(20)) };
  const t = TABLES[id];
  if (!t) throw new Error(`Tabela desconhecida: ${id}. Use: nome, ${Object.keys(TABLES).join(', ')}.`);
  const sides = t.weights ? t.weights.reduce((a, b) => a + b, 0) : t.rows.length, roll = die(sides);
  return { id, label: t.label, book: t.book ?? BOOK, roll, sides, text: t.weights ? weighted(t.rows, t.weights, roll) : t.rows[roll - 1] };
}
