/**
 * Mais sorteios para o quadro Improviso: aparência, trejeitos e objetivos (Heróis de Arton p. 98–100) e o que há numa
 * Bolsa ou num Barril de gigante (Deuses de Arton p. 309 e 312). Resumidos; o texto completo está nos livros.
 */
const T = (label, book, text) => Object.freeze({ label, book, rows: Object.freeze(text.trim().split(/\s*\|\s*/)) });
const HERO = 'Heróis de Arton p. 98–100', GIANT = 'Deuses de Arton p. 309 e 312';

export const HERO_TABLES = Object.freeze({
  aparencia: T('Aparência', HERO, `Cabelo muito longo | Cicatriz em X no rosto | Dentes de metal | Parece muito fraco | Muito alto | Manchas na pele | Careca lustrosa | Corpo avantajado | Tatuagem do próprio deus | Parece muito forte
    | Corpo troncudo | Orelhas grandes | Cabelos grisalhos | Olhos todos brancos | Parece mais velho | Parece mais novo | Sombra nos olhos | Corcunda musculoso | Um olho branco que enxerga | Sempre de chapéu
    | Bochechas rosadas | Orelhas diferentes das do seu povo | Postura impecável | Voz muito grossa | Sardas | Nariz quebrado | Unhas compridas | Muitas joias | Aliança, mas nunca casou | Tatuagens no rosto
    | Cabelo trançado | Cicatriz no pescoço | Penteado exuberante | Olhos de cores diferentes | Pata de animal no lugar do pé | Perna protética | Cicatriz no peito | Roupas da moda | Penduricalhos no cabelo ou na barba | Nariz longo e pontudo
    | Cabelo de duas cores | Sinal de nascença misterioso | Magro, mas saudável | Manca por uma flechada antiga | Óculos | Pernas longas | Perdeu um dedo do pé | Rosto de fada | Voz muito fina | Olheiras
    | Olhos estreitos | Sempre de preto | Mãos grandes | Cabelo ou pelos cheios de tranças | Sorriso brilhante | Mãos enrugadas | Piercings | Tatuagens nas mãos | Verruga | Perdeu um olho
    | Unhas pintadas | Um mamilo a mais | Cabelo bem curto | Olhos lacrimejando | Roupas coloridas demais | Sem sobrancelhas | Cabelo cada dia de uma cor | Um dedo a mais | Cabelo crespo e enorme | Língua bipartida
    | Pele lilás | Perdeu um dedo da mão | Orelhas de gato | Covinha no queixo | Caninos pontudos | Queixo pontudo | Mandíbula grande | Não pisca | Lados da cabeça raspados | Albino
    | Banguela | Sempre de capa | Barrigão | Nasceu com rabo | Tatuagem que não lembra de ter feito | Pés grandes | Bigode grosso | Peludo | Muito corado | Dedos longos e elegantes
    | Caveira pintada no rosto | Calvo de cabelo comprido | Nariz pequeno e redondo | Olhos todos pretos | Voz rouca | Queixo quadrado | Dois chifres pequenos | Muito baixo | Brincos grandes | Moicano`),
  trejeito: T('Trejeito', HERO, `Sovina | Fuma cachimbo | Adora carne | Mente mal | Supersticioso | Odeia chuva | Fraco para bebida | Exagera as histórias | Desconfia de nobres | Fala pouco
    | Usa bengala por estilo | Toma chá todo dia | Inventa citações de famosos | Adora fofoca | Tem um tibar da sorte | Pisca ao dizer algo esperto | Diz ser parente de um herói | Sorri mesmo triste | Diz conhecer o Reinado inteiro | Brinca com adagas
    | Mexe os dedos sem parar | Amarra uma fita no pulso a cada missão | Dorme depois do almoço | Equilibra coisas | Coleciona pedras | Odeia insetos | Gasta demais | Cheio de gírias | Odeia o sol | Gosta de dançar
    | Está sempre lendo | Tem sotaque | Fala rimando | Dorminhoco | Conta piadas | Chama todos de tio ou tia | Gosta de mortos-vivos | Sonha em tocar um instrumento | Chama todos de “meu querido” | Faz mesuras
    | Usa os símbolos de dois deuses | Guarda terra de onde passa | Fascina-se fácil por gente | Mantém tudo limpo | Tem birra de três cores | Finge ser de outra raça | Inventa provérbios | Ama doces e odeia frutas | Canta canções de pirata | Odeia se molhar
    | Anda descalço | Muito calmo | Madrugador | Desenha bem | Usa monóculo | Distraído | Canta o tempo todo | Rosna | Espirra alto | Desconfiado
    | Furioso quando tem fome | Confere cada tibar | O joelho dói quando vai chover | Estala a língua em vez de dizer sim | Não para quieto | Lembra sempre de uma história triste | Declama ao vencer | Só aceita joias em pagamento | Espalha poemas | Mexe num dado ou numa moeda
    | Fala alto na hora errada | Fã de todos os deuses | Enrola o cabelo | Chama todos de senhor ou senhora | Coça o nariz | Vegetariano | Confia em nobres | Ama café | Ama queijo | Adora joias
    | Odeia galinhas | Sempre com fome | Fala depressa | Foge do banho | Medo de animais | Bate palmas quando dá certo | Carrega uma marionete quebrada | Reclama do frio | Empolga-se com qualquer missão | Chama todo guerreiro de campeão
    | Acha que a própria verruga fala | Ombro amigo do grupo | Sempre mascando algo | Estala os dedos | Nunca tira a roupa pesada | Ri de piada ruim | Começa com “Pois bem...” | Troca os nomes | Tem uma magia do coração | Fala sozinho`),
  objetivo: Object.freeze({ label: 'Objetivo', book: HERO, weights: Object.freeze([...Array(26).fill(2), ...Array(48).fill(1)]), rows: Object.freeze(`Achar o irmão gêmeo raptado | Reerguer um orfanato | Ser famoso em três reinos | Visitar todos os reinos | Retomar a vila natal dos malfeitores | Descobrir de quem é uma coroa antiga | Ser guarda pessoal da Rainha-Imperatriz | Ter um navio e achar o Coração do Oceano | Tomar a identidade de alguém | Ser nobre em dois reinos
    | Levar o General Supremo à justiça | Vencer Arsenal | Escrever o melhor livro de receitas | Ter um filho, plantar uma árvore e matar um dragão | Descobrir quem são os pais | Vingar um bicho de estimação | Conhecer três cidades de Doherimm | Aventurar-se com um filho | Realizar o desejo de alguém de coração puro | Entrar na Tormenta e sair vivo
    | Escrever os feitos do grupo | Dar o próprio nome a uma magia, invenção ou comida | Roubar o tesouro de um Dragão-Real | Montar uma loja em Vectora | Mapear Arton | Dançar com a Rainha das Fadas | Achar dois artefatos | Devolver a divindade de Tilliann | Ganhar um beijo de Tenebra | Vencer uma grande batalha como general
    | Debater magia com Talude | Desmascarar quem roubou o nome da família | Tomar chá com o Imperador Tekametsu | Casar com o amor de infância, hoje vilão | Reunir três Rubis da Virtude | Tornar-se duyshidakk | Construir uma grande biblioteca | Visitar em vida o reino do seu deus | Tornar-se um deus menor | Escapar de um tio vingativo
    | Descobrir onde os tibares são cunhados | Ser aceito por outro povo | Ficar tão rico que Vectorius peça emprestado | Voltar como osteon se morrer | Ter uma companhia mercenária | Converter o grupo ao seu deus | Viver entre as fadas e voltar | Fazer amizade com um item inteligente | Criar uma raça inteligente | Entrar para a realeza
    | Criar cabras em paz | Vencer um torneio na Arena de Valkaria | Conhecer todos os Campeões de Svalas | Descobrir quem matou o Rei de Salistick | Correr entre os animais em Arbória | Ser príncipe mercante em Sambúrdia | Ser o melhor caçador das Sanguinárias | Ter um feudo em Trebuck | Livrar-se de um item amaldiçoado sem ferir ninguém | Lecionar na Academia Arcana
    | Achar o vilão Camaleão | Ir a uma festa com Marah | Nadar até o fundo do oceano | Cavalgar o deus Hippion | Construir uma academia de aventureiros | Vencer o Torneio Deus do Duelo | Ser triúnviro de Tauron | Comandar a Ordem da Luz | Ter uma mansão em Valkaria | Casar mesmo devoto de Valkaria
    | Voltar no tempo até Nhardmaran | Tornar-se divinauta | Vencer uma aposta contra Nimb | Tornar-se um deus maior`.split(/\s*\|\s*/)) }),
  bolsa: T('Bolsa de gigante (1d4 vezes)', GIANT, `Carne estragada, talvez com doença | 1d3 ratos famintos | Elmo mastigado | Algemas forradas de couro preto | Uma bota reforçada sem o par | Espelho que guarda a última imagem | Pé de cabra | Peruca desgrenhada | Saco de dormir com algo dentro | Uma arma qualquer
    | Emplastro que cura 4d6 PV (ação completa) | Roupas de um camponês | Pato vivo, que se deixa domesticar | Sela em bom estado | Estandarte enrolado, talvez com recompensa | Poção que não dá para identificar | Riqueza menor | Riqueza média | Item superior com 2 melhorias, sorteado | Item mágico menor, sorteado (uma vez por bolsa)`),
  barril: T('Barril gigante (5 espaços, 1d4+1 cargas)', GIANT, 'Aguardente | Dilínio | Hidromel | Rum | Sidra | Vinho')
});
/** Linha sorteada numa tabela com pesos. `roll`: de 1 até a soma. */
export function weighted(rows, weights, roll) {
  let left = roll;
  for (const [i, w] of weights.entries()) { left -= w; if (left <= 0) return rows[i]; }
  return rows.at(-1);
}
