/**
 * Reações ameaçadoras (Dragão Brasil #216 p. 69–71, em teste) — regras puras. Os valores do artigo são para ND 2 e sobem
 * por patamar como o texto sugere. `t(n)`: texto no patamar n (1 a 4); `dano(n)`: dano e tipo para o botão de rolar.
 */
const o = Object.freeze;
export const BOOK = 'Dragão Brasil #216 p. 69';
export const threatTier = nd => (Number(nd) >= 17 ? 4 : Number(nd) >= 11 ? 3 : Number(nd) >= 5 ? 2 : 1);
const R = (id, name, t, extra = {}) => o({ id, name, t: typeof t === 'function' ? t : () => t, ...extra });
const round = 'Uma vez por rodada, ', scene = 'Uma vez por cena, ';
/** CD de Impor Presença: 18 no ND 2, +5 por patamar. */
export const presenceDC = n => 18 + 5 * (n - 1);
const darts = n => 2 * n;

export const REACTIONS = o([
  R('aliado', 'Aliado Indispensável', `${round}quando um aliado adjacente é afetado por um ataque ou efeito, a ameaça toma a frente e sofre tudo no lugar dele.`),
  R('banir', 'Banir', `${round}quando criaturas forem invocadas, lança Banimento e as devolve ao plano de origem. Kobolds, goblinoides e afins somem como se tivessem morrido.`),
  R('castigo', 'Castigo Divino', n => `Quando sofre um ataque corpo a corpo, causa ${n}d8 de luz em quem atacou. Para uma ameaça profana, troque por trevas.`, { dano: n => [`${n}d8`, 'luz'] }),
  R('cauda', 'Cauda-Chicote', n => `${round}quando sofre dano de uma criatura em alcance curto, faz um ataque de cauda contra ela (dano ${n}d8+${10 * n}).`, { dano: n => [`${n}d8+${10 * n}`, 'impacto'], ataque: true }),
  R('coracao', 'Coração Valente', n => `${round}+${2 * n} num teste de Vontade. Também pode ser Desvio Veloz (Reflexos) ou Primazia Corporal (Fortitude).`),
  R('punitiva', 'Defesa Punitiva', `${round}quando sofre um ataque corpo a corpo, faz um teste de ataque contra ele. Venceu: ignora o dano. Por 5 ou mais: o atacante sofre metade do dano que causaria.`),
  R('projeteis', 'Desviar Projéteis', `${round}quando sofre um ataque à distância, faz um teste de ataque corpo a corpo contra ele. Venceu: ignora o dano. Por 5 ou mais: devolve o projétil, com metade do dano.`),
  R('terreno', 'Gerar Terreno', 'Quando sofre um ataque corpo a corpo, transforma 1,5 m ao redor em lodaçal (ou outro terreno à escolha).'),
  R('vendaval', 'Gerar Vendaval', 'Quando sofre um ataque à distância, gera um vendaval (ou outro clima). Painel do Mestre, Mais ferramentas, Clima da cena.'),
  R('iluminacao', 'Iluminação', 'Quando uma criatura se aproxima para lhe causar mal, ou a ataca, lança Luz e a deixa ofuscada pela cena.'),
  R('impeto', 'Ímpeto Vingativo', `${round}quando sofre dano, recebe uma ação de movimento para ir em direção a quem causou.`),
  R('presenca', 'Impor Presença', n => `Quando tentam pô-la em desvantagem, todos em alcance longo ficam abalados até o fim da cena (Vontade CD ${presenceDC(n)} reduz para 1 rodada).`),
  R('incentivo', 'Incentivo Coletivo', n => `Quando um aliado faz uma ação ofensiva, aliados em alcance curto recebem +${n} em ataque e dano até o fim da cena, não cumulativo.`),
  R('revide', 'Magia de Revide', n => `${round}quando sofre dano de um efeito mágico, lança Seta Infalível de Talude: ${darts(n)} setas, ${darts(n)}d4+${darts(n)} de essência.`, { dano: n => [`${darts(n)}d4+${darts(n)}`, 'essencia'] }),
  R('maldicao', 'Maldição Necrótica', n => `${scene}quando alguém lança uma cura, por ${2 * n} rodadas toda cura mágica causa dano e todo dano de trevas cura.`),
  R('negar', 'Negar Magia', `${round}quando uma magia é lançada, lança Dissipar Magia como contramágica.`),
  R('plano', 'Plano de Ação', n => `Sem aliados em alcance curto, um aliado em alcance médio recebe +${3 + 2 * n} na Iniciativa, mas gasta as ações para vir proteger a ameaça.`),
  R('imperativa', 'Presença Imperativa', `${scene}no início do turno dela, usa o efeito básico de Comando para mandar uma criatura fugir.`),
  R('revidar', 'Revidar', `${round}quando um aliado adjacente sofre um ataque corpo a corpo, faz um ataque contra quem atacou.`),
  R('escuridao', 'Sorver Escuridão', `${scene}quando sofre dano de corte ou perfuração, o sangue derramado lança Escuridão.`),
  R('taticas', 'Táticas de Batalha', `${round}quando é alvo de uma ação hostil, gasta uma ação de movimento: um aliado em alcance curto faz uma ação padrão contra o agressor ou vai até ele.`)
]);
