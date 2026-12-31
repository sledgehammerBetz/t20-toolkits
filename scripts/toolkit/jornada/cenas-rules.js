/**
 * Cenas de aventura: o que cada uma é, quando usar e quantos heróis pede (sem Foundry). Escrito para quem nunca abriu
 * o Toolkit: sem sigla e sem supor que a pessoa conhece a regra.
 */
const s = Object.freeze;

export const SCENE_GROUPS = s([
  s({ id: 'guerra', label: 'Guerra e confronto' }),
  s({ id: 'estrada', label: 'Estrada e exploração' }),
  s({ id: 'desafio', label: 'Perigo e desafio' })
]);

/** `min`: heróis que a cena pede para começar; `big`: cartão grande no topo; `gives`: o que o Toolkit faz sozinho. */
export const SCENES = s([
  s({ id: 'batalha', group: 'guerra', big: true, ico: 'swords', label: 'Batalha em massa', when: 'Dois exércitos se enfrentam e os heróis estão no meio.', gives: 'Você diz o tamanho e a força de cada lado. O Toolkit sorteia o que acontece com os heróis a cada rodada, rola pelos generais e conta os pontos até um exército cair.', book: 'Guerra Artoniana p. 370', min: 0 }),
  s({ id: 'naval', group: 'guerra', ico: 'map', label: 'Combate naval', when: 'Dois navios trocam tiros ou tentam a abordagem.', gives: 'Conta o casco, o mar agitado e os reparos.', book: 'Guerra Artoniana p. 135', min: 0 }),
  s({ id: 'arena', group: 'guerra', ico: 'star', label: 'Luta na arena', when: 'Um duelo de exibição, em que agradar a torcida vale tanto quanto vencer.', gives: 'Conta firulas, torcida e pontos por rodada.', book: 'Dragão Brasil 166 p. 66', min: 2 }),
  s({ id: 'viagem', group: 'estrada', big: true, ico: 'map', label: 'Viagem', when: 'O grupo atravessa os ermos até um lugar distante.', gives: 'Mostra o caminho, de quem é a vez e a chance de cada perícia. Conta os dias, os sucessos e as falhas até a chegada.', book: 'JdA p. 320', min: 0 }),
  s({ id: 'acampamento', group: 'estrada', ico: 'flame', label: 'Acampamento', when: 'O grupo para e quer preparar o lugar antes de dormir.', gives: 'Cada um escolhe uma atividade e ganha o bônus dela.', book: 'Revista T20 #17 p. 9', min: 0 }),
  s({ id: 'perseguicao', group: 'estrada', ico: 'right', label: 'Perseguição', when: 'Alguém foge e alguém corre atrás. Inclua os dois lados em Quem participa.', gives: 'Conta a distância entre os dois a cada teste.', book: 'JdA p. 273', min: 2 }),
  s({ id: 'masmorra', group: 'estrada', ico: 'castle', label: 'Masmorra', when: 'O grupo explora um lugar perigoso sala por sala.', gives: 'Rola encontros, barulho e a passagem do tempo.', book: 'Heróis de Arton p. 310', min: 1 }),
  s({ id: 'cartas', group: 'estrada', ico: 'package', label: 'Masmorra sorteada', when: 'Você precisa de uma masmorra e não preparou nenhuma.', gives: 'Sorteia corredores e câmaras com cartas.', book: 'Dragão Brasil 224', min: 0 }),
  s({ id: 'complexo', group: 'desafio', big: true, ico: 'skull', label: 'Desastre ou perigo', when: 'Avalanche, naufrágio, incêndio, briga de taverna, labirinto.', gives: 'Escolha o perigo na lista. Cada jogador diz o que faz na rodada, e o Toolkit aplica o dano e diz quem escapou.', book: 'JdA p. 319', min: 0 }),
  s({ id: 'estendido', group: 'desafio', ico: 'target', label: 'Desafio em etapas', when: 'Um trabalho longo: decifrar um códice, negociar a paz, investigar um crime.', gives: 'Conta sucessos até três falhas.', book: 'JdA p. 222', min: 1 }),
  s({ id: 'proprio', group: 'desafio', ico: 'pencil', label: 'Perigo inventado', when: 'Nenhum perigo do livro serve para a sua cena.', gives: 'Monte o seu, com ações, perícias e dificuldades.', book: 'Dragão Brasil 207 p. 75', min: 0 })
]);

export const sceneInfo = id => SCENES.find(x => x.id === id) ?? null;

/** O que falta para começar, em uma frase, ou ''. */
export function sceneMissing(id, heroes) {
  const need = sceneInfo(id)?.min ?? 0;
  if (heroes >= need) return '';
  return need === 1 ? 'Escolha quem participa' : `Escolha ${need} participantes ou mais`;
}

/** Quem já vem marcado: os que chegaram marcados; sem eles, os personagens de jogador; sem eles, todos os personagens. */
export function defaultCast(rows, marked = []) {
  const known = new Set(rows.map(r => r.uuid));
  const asked = marked.filter(u => known.has(u));
  if (asked.length) return asked;
  const heroes = rows.filter(r => r.kind === 'character'), players = heroes.filter(r => r.player);
  return (players.length ? players : heroes).map(r => r.uuid);
}
