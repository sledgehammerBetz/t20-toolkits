/**
 * Masmorra procedural com cartas (Dragão Brasil #224 p. 87–96) e Oráculo dos Deuses (#225 p. 54–59). Regras puras.
 * O valor da carta decide o corredor; o naipe e o valor, a câmara. Os textos estão resumidos: a cena completa está na revista.
 */
export const BOOK = 'Dragão Brasil 224 p. 87–96';
export const ORACLE_BOOK = 'Dragão Brasil 225 p. 54–59';
export const RANKS = Object.freeze(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R']);
const RANK_NAME = { A: 'Ás', V: 'Valete', D: 'Dama', R: 'Rei' };

const S = (label, name, good, bad, rooms) => Object.freeze({ label, name, good, bad, rooms: Object.freeze(Object.fromEntries(RANKS.map((r, i) => [r, rooms[i]]))) });
/** Naipes temáticos. `good` / `bad`: o curinga benevolente e o perverso. */
export const SUITS = Object.freeze({
  copas: S('Cultistas', 'copas', 'No próximo combate, os inimigos começam com −1d6 PV; ou a próxima armadilha não funciona.', 'O corredor é uma sala esmagadora (Tormenta20 p. 321).', [
    'Vestíbulo: símbolos de Lin-Wu e um diário de acólitos que não existem (Intuição CD 15 percebe).', 'Sala de Sacrifício: sangue recente e 1 poção.', 'Sagrado Veneno: armadilha de gás venenoso (Tormenta20 p. 318).',
    'Altar das Mentiras: a estátua com cabeça de cobra responde sempre o inverso da verdade.', 'Aposento dos Acólitos: um acólito de Sszzaas por personagem. Tesouro padrão e 1d4 doses de peçonha concentrada.',
    'Refeitório Podre: comer exige Fortitude CD 20 e dá os efeitos de gorad quente e batata valkariana.', 'Sala das Máscaras: 1d4 máscaras com um Disfarce Ilusório cada. Depois, ficam presas ao rosto (maldição).',
    'Arquivo Roubado: a resposta de um segredo da campanha.', 'Laboratório Improvisado: elemental do veneno (Ameaças p. 328). Vencido sem matar, pode virar parceiro.', 'Câmaras de Meditação: ação hostil exige Vontade CD 30.',
    'Prisioneiro: um criminoso (Enganação +15) acorrentado, com uma naja chegando (Tormenta20 p. 304).', 'Chefe: rival espelho com a cara de um personagem (Ameaças p. 334).', 'Tesouro Traiçoeiro: item mágico com um encanto e uma maldição.']),
  ouros: S('Bandidos', 'ouros', 'Os bandidos perdem o grupo de vista, e o próximo combate tem uma criatura a menos.', 'Os bandidos esperam o grupo, e o próximo combate tem uma criatura a mais.', [
    'Entrada Secreta: Percepção CD 15 acha a passagem, com um vigia dorminhoco.', 'Salão de Jogos: 4 bandidos jogam Cavillan. Teste estendido de Jogatina (CD 15, +2 por teste, 3 sucessos) passa por membro do bando.', 'Arsenal: armas e armaduras do livro básico de até T$ 50.',
    'Aposentos: pertences, um estojo de disfarces, uma luneta e uma gazua.', 'Depósito: mercadoria roubada que vale uma rolagem de Dinheiro na linha do ND igual ao nível do grupo.', 'Piso-bomba: 4 bombas, Percepção CD 20 acha cada uma.',
    'Gaiolas: 1 em 1d4 de haver um refém, que promete recompensa.', 'Contrabando: achbuld, pólvora e armas de fogo atrás de grades (Ladinagem CD 25 ou a chave-mestra).', 'Arena: 2 capangas e 4 bandidos se voltam contra o grupo.',
    'Canil: mastins treinados (ou gorloggs).', 'Quarto do Chefe: planos que ligam o bando a um antagonista da campanha.', 'Escritório do Chefe: combate com o chefe. Ele tem a chave-mestra.', 'Cofre: o dinheiro do bando e um item mágico com um encanto, procurado pelo dono.']),
  espadas: S('Kobolds', 'espadas', 'A próxima armadilha tem as CDs diminuídas em 5.', 'A próxima armadilha tem as CDs aumentadas em 5.', [
    'Toca de Entrada: túnel estreito, criatura Média passa abaixada.', 'Incubadora: ovos de larvas (Sobrevivência CD 15 revela). Destruir alerta os outros.', 'Corredor das Larvas: um ou mais enxames larvais (Ameaças p. 180).',
    'Sala das Armadilhas: todas as armadilhas kobolds (Ameaças p. 178–179).', 'Poço de Dejetos: Fortitude CD 20 para investigar. Rende 2d10 × T$ 50.', 'Túneis Instáveis: teste estendido de Furtividade (CD 15, +2 por teste, 3 sucessos) ou desabamento (como avalanche, Tormenta20 p. 320).',
    'Salão dos Brutos: dois kobolds brutos disputam quem é mais forte (Percepção CD 15 ouve). Provar força: CD 20.', 'Estufa Flamejante: 2 elementais do fogo e calor acima de 50° (Tormenta20 p. 267).', 'Sala do “Dragão”: a charada da estátua de Kallyadranoch abre o baú.',
    'Pária Traidor: vira parceiro kobold (Ameaças p. 181).', 'Patrulha do Ninho: várias patrulhas kobolds (Ameaças p. 181).', 'Chefe: matriarca, uma kobold-mãe (Ameaças p. 186).', 'Tesouro do Ninho: Livro de Armadilhas Kobold (como Manual do Bom Exercício, mas dá uma Armadilha do caçador).']),
  paus: S('Mortos-vivos', 'paus', 'Um espírito bondoso: Canalizar Energia Positiva básico em todos.', 'Um espírito maligno: Canalizar Energia Negativa básico em todos.', [
    'Entrada da Cripta: urnas e velas de chama verde.', 'Parede de Mostruário: 4 esqueletos em caixões de vidro atacam se perturbados.', 'Salão dos Lamentos: todos perdem 1d4 PM (Vontade CD 15 evita).',
    'Púlpito do Sacerdote: Investigação CD 15 e uma Caveira Maldita que custa 1d6 PV a cada uso.', 'Túmulos Inundados: um afogado ataca na saída (Ameaças p. 252).', 'Galeria de Crânios: a porta abre com as raças do livro básico em ordem alfabética.',
    'Cemitério de Gigantes: gigante esqueleto (Ameaças p. 230).', 'Comedor de Magia: wisphago (Ameaças p. 290).', 'Campo de Batalha: 2 guerreiros perpétuos (Ameaças p. 139).', 'Sala de Purificação: fantasma (Ameaças p. 231). Vencido, as águas recuperam todos os PV e PM.',
    'Bobo da Corte: teste estendido de Vontade (CD 20, +2 por teste, 3 sucessos). Cada falha: perde 2d6 PV.', 'Chefe: senhora das múmias (Ameaças p. 237).', 'Tesouro do Rei: um personagem rola tesouro na linha do ND igual ao nível +1.'])
});

export const cardName = card => (card.suit === 'curinga' ? 'Curinga' : `${RANK_NAME[card.rank] ?? card.rank} de ${card.suit}`);

/** Baralho dos naipes escolhidos com dois curingas. Uma cópia até 6 câmaras; com mais de um naipe, até 11. O ás é a entrada. */
export function buildDeck(suits, rooms = 6) {
  const list = Object.keys(SUITS).filter(s => suits.includes(s));
  if (!list.length) throw new Error('Escolha pelo menos um naipe.');
  const copies = rooms > (list.length > 1 ? 11 : 6) ? 2 : 1, deck = [];
  for (let c = 0; c < copies; c++) {
    for (const suit of list) for (const rank of RANKS) if (c || rank !== 'A') deck.push({ suit, rank });
    deck.push({ suit: 'curinga', rank: '*' }, { suit: 'curinga', rank: '*' });
  }
  return deck;
}
export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
export function newCardDungeon({ suits = ['ouros'], rooms = 6, uuids = [], random = Math.random } = {}) {
  const size = Math.max(1, Math.min(60, Math.trunc(Number(rooms)) || 6)), deck = shuffle(buildDeck(suits, size), random);
  return { suits: Object.keys(SUITS).filter(s => suits.includes(s)), rooms: size, uuids, deck, used: [], found: 1, log: [`Entrada. ${SUITS[Object.keys(SUITS).find(s => suits.includes(s))].rooms.A}`], oracle: null, ended: false };
}

/** Puxa a carta de cima; sem cartas, as usadas voltam embaralhadas. */
export function drawCard(state, random = Math.random) {
  const deck = state.deck.length ? state.deck : shuffle(state.used, random), used = state.deck.length ? state.used : [];
  const [card, ...rest] = deck;
  return { card, state: { ...state, deck: rest, used: [...used, card] } };
}

/** O que há no corredor. `d2`: 1d2 do rei e das câmaras seguintes; `level`: nível do grupo. */
export function corridor(card, { level = 1, kingRoll = 1, exits = 1 } = {}) {
  const out = n => ({ exits: n });
  if (card.suit === 'curinga') return { text: `Armadilha de ND ${level} (Tormenta20 p. 317).`, ...out(1) };
  const i = RANKS.indexOf(card.rank);
  if (i <= 6) return { text: 'Corredor vazio.', ...out(1) };
  if (i <= 9) return { text: `Tesouro pequeno: um personagem rola na linha do ND igual ao seu nível −2 (nível ${level}: ND ${Math.max(0.25, level - 2)}).`, ...out(1) };
  if (i <= 11) return { text: 'Lugar seguro: descanso em condição ruim, ou normal com sacos de dormir e equipamento de viagem.', ...out(exits) };
  return { text: kingRoll % 2 === 0 ? `Tesouro: um personagem rola na linha do ND igual ao seu nível −1 (nível ${level}: ND ${Math.max(0.25, level - 1)}).` : 'Lugar seguro com tudo para um descanso normal.', ...out(exits) };
}

/** A câmara da carta. Curinga: `suit` escolhido pelo mestre e a disputa de d20 (empate rola de novo). */
export function chamber(card, { suit = '', player = 1, gm = 0 } = {}) {
  if (card.suit !== 'curinga') return SUITS[card.suit].rooms[card.rank];
  const s = SUITS[suit], good = player > gm;
  return `${good ? 'Benevolente' : 'Perverso'} (jogador ${player}, mestre ${gm}): ${good ? s.good : s.bad}`;
}

/** Fim da câmara, 1d4: 1–2 sem saída, 3 volta a uma câmara conhecida, 4 câmara nova. */
export const chamberExit = d4 => (d4 >= 4 ? 'Um corredor leva a uma câmara nova.' : d4 === 3 ? 'Um corredor leva a uma câmara já conhecida, à escolha do mestre.' : 'Nenhum corredor sai daqui.');

/* ---------- Oráculo dos Deuses ---------- */

const add = (key, value) => [key, String(value)];
const skill = (value, ...keys) => keys.map(k => add(`system.pericias.${k}.bonus`, value));
const attack = v => add('system.modificadores.ataque.geral', v), damage = v => add('system.modificadores.dano.geral', v);
const CAR = ['ades', 'atua', 'dipl', 'enga', 'inti', 'joga'];
const INT = v => add('system.modificadores.pericias.atr.int', v);
const G = (good, better, bad, fx = {}) => Object.freeze({ good, better, bad, ...fx });
/**
 * Bênção, bênção aprimorada e maldição. `goodFx`, `betterFx` e `badFx`: o que vira efeito na ficha; o resto o mestre conduz.
 * O texto da revista que temos não traz as cartas de Azgher, Khalmyr, Lena e Tenebra.
 */
export const ORACLE = Object.freeze({
  'Aharadak': G('Cada personagem pode gastar 3 PM para reduzir à metade o primeiro dano sofrido em cada câmara.', 'Vale nos dois primeiros danos.', 'Ao entrar numa câmara, Vontade CD 20 ou perde 1d6 PM.'),
  'Allihanna': G('Descanso confortável em qualquer lugar da masmorra.', '+2 em Fortitude e Sobrevivência.', '−2 em Fortitude, e itens de alimentação não funcionam.', { betterFx: skill(2, 'fort', 'sobr'), badFx: skill(-2, 'fort') }),
  'Arsenal': G('+2 em testes de ataque e rolagens de dano.', 'Um dos dois bônus vira +5 (aqui, o dano).', 'Afastar-se de um inimigo exige Vontade CD 20, ou fica abalado até sair da câmara.', { goodFx: [attack(2), damage(2)], betterFx: [attack(2), damage(5)] }),
  'Hyninn': G('+2 em Acrobacia, Furtividade e Ladinagem.', 'Também pode fintar como ação de movimento.', 'Uma vez por câmara, o mestre faz cada personagem rolar um teste de novo e ficar com o pior.', { goodFx: skill(2, 'acro', 'furt', 'ladi'), betterFx: skill(2, 'acro', 'furt', 'ladi') }),
  'Kallyadranoch': G('Redução 5 contra ácido, eletricidade, fogo, frio, luz ou trevas, à escolha do mestre.', 'A redução vira 10.', 'Vontade CD 20 ou o tesouro recebido cai 1 ND.', { pickRD: [5, 10] }),
  'Lin-Wu': G('Margem de ameaça das armas +1 para quem se mantiver honrado.', 'A margem aumenta em 2.', 'Vontade CD 20 para atacar pelas costas, caído, desprevenido ou indefeso.'),
  'Marah': G('+2 em perícias de Carisma, menos Intimidação.', 'O bônus vira +5.', '−2 em testes de ataque.', { goodFx: skill(2, ...CAR.filter(k => k !== 'inti')), betterFx: skill(5, ...CAR.filter(k => k !== 'inti')), badFx: [attack(-2)] }),
  'Megalokk': G('Os personagens recebem Faro.', 'Também +2 em Fortitude.', '−2 em perícias de Carisma, Ladinagem e Ofício.', { betterFx: skill(2, 'fort'), badFx: skill(-2, ...CAR, 'ladi', 'alfa', 'alqu', 'arme', 'arte', 'cozi', 'enge') }),
  'Nimb': G('Ao entrar numa câmara, 1d6: 1) todos confusos por uma rodada; 2 a 4) +2 numa perícia à escolha do mestre; 5 e 6) cada um pode deixar confuso o alvo de um ataque.', '', 'Ao entrar numa câmara, cada um rola 1d4: com 1, os dados dos seus testes ficam invertidos na masmorra.'),
  'Oceano': G('Redução de frio 10 e respiração sob a água.', 'A redução vira 15.', 'Ao entrar numa câmara, Fortitude CD 20 ou sufoca com água por 1d4 rodadas.', { goodFx: [add('system.tracos.resistencias.frio.value', 10)], betterFx: [add('system.tracos.resistencias.frio.value', 15)] }),
  'Sszzaas': G('Quem causa dano também causa perda de 1d6 PV por veneno.', 'A perda vira 2d6.', 'Ninguém ajuda nem aproveita efeitos que dependem de aliados, como flanquear.'),
  'Tanna-Toh': G('+2 em perícias de Inteligência.', 'O bônus vira +5.', 'Os personagens não conseguem mentir nem omitir.', { goodFx: [INT(2)], betterFx: [INT(5)] }),
  'Thwor': G('Adjacente a um aliado: +2 em testes de ataque e rolagens de dano.', 'Também +2 na Defesa.', '−5 em Iniciativa.', { badFx: skill(-5, 'inic') }),
  'Thyatis': G('Na primeira vez que cair a 0 PV, cada personagem fica com 1 PV.', 'Fica com 1d10 + Constituição.', 'Uma vez por câmara, cada inimigo rola um ataque de novo e fica com o melhor.'),
  'Valkaria': G('+2 em Vontade contra medo.', 'O bônus vira +5.', 'Ao sofrer dano, Vontade CD 20 ou abalado até sair da câmara.'),
  'Wynna': G('Ao entrar numa câmara, 1d4 PM temporários até sair dela.', 'Viram 1d6 PM.', 'Uma vez por câmara, a magia de cada personagem pode falhar com 1 em 1d6, e os PM se gastam.')
});
export const RD_TYPES = Object.freeze({ acido: 'ácido', eletricidade: 'eletricidade', fogo: 'fogo', frio: 'frio', luz: 'luz', trevas: 'trevas' });

/** Bênção ou maldição? Devoto do deus sorteado: só o 1 amaldiçoa. Senão, acertar par ou ímpar no d4. */
export const oracleBlesses = (d4, { devotee = false, guess = 'par' } = {}) => (devotee ? d4 > 1 : (d4 % 2 === 0 ? 'par' : 'impar') === guess);

/** Texto e mudanças na ficha. `mode`: 'bencao' | 'aprimorada' | 'maldicao'; `rd`: tipo da redução de Kallyadranoch. */
export function oracleEffect(god, mode, { rd = 'fogo' } = {}) {
  const g = ORACLE[god];
  if (!g) throw new Error(`Sem carta do oráculo para ${god}.`);
  if (mode === 'maldicao') return { text: g.bad, changes: g.badFx ?? [] };
  const better = mode === 'aprimorada' && !!g.better;
  if (g.pickRD) return { text: `${better ? g.better : g.good} Tipo: ${RD_TYPES[rd] ?? RD_TYPES.fogo}.`, changes: [add(`system.tracos.resistencias.${RD_TYPES[rd] ? rd : 'fogo'}.value`, g.pickRD[better ? 1 : 0])] };
  return { text: better ? `${g.good} ${g.better}` : g.good, changes: (better ? g.betterFx ?? g.goodFx : g.goodFx) ?? [] };
}
