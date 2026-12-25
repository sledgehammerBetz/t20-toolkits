/**
 * Sorteio de aventura — regras puras (Baralho de Aventuras, "Método Nimb"): sai um enredo e as cartas que ele pede.
 * As cartas são só os títulos; a descrição de cada uma está no baralho.
 */
const list = text => Object.freeze(text.split(', '));

export const DECK = Object.freeze({
  personagem: Object.freeze({ label: 'Personagem', cards: list('Autoridade, Aliado, Rival, Protegido, Mentor, Profeta, Bufão, Capanga, Ídolo, Entidade') }),
  ameaca: Object.freeze({ label: 'Ameaça', cards: list('Clérigos e celestiais, Arcanistas e mágicos, Criminosos, Dragões, Duyshidakk, Espíritos da natureza, Feras, Humanoides, Lefeu, Mortos-vivos') }),
  local: Object.freeze({ label: 'Local', cards: list('Urbano, Fortificação, Rural, Ermos, Fronteiras, Subterrâneo, Lar de vilão, Covil de monstros, Arcano, Divino, Ruínas, Infestações') }),
  objeto: Object.freeze({ label: 'Objeto', cards: list('Armas e armaduras, Riquezas, Mercadorias, Quinquilharias, Mercado clandestino, Itens mágicos') }),
  evento: Object.freeze({ label: 'Evento', cards: list('Acidente, Anomalia sobrenatural, Celebração, Dádiva, Fenômeno natural, Guerra, Negociação, Praga, Presença divina, Traição') })
});

const s = (types, roles, count = null) => Object.freeze({ types: list(types), roles: Object.freeze([].concat(roles)), count: count ?? [].concat(roles).length });

/** Enredos: `slots` = { types (qualquer um deles), roles (papel de cada carta; o último se repete), count: número ou '1d4' }. */
export const PLOTS = Object.freeze({
  trabalho: { label: 'Trabalho de aventureiro', text: 'Alguém precisa de ajuda com um problema da região.', slots: [
    s('personagem', ['Quem contrata o grupo', 'O vilão']), s('ameaca', 'Os capangas do vilão', 2), s('local', ['Onde investigar ou ter o primeiro embate', 'O combate decisivo']), s('objeto', 'A recompensa, ou algo útil achado no primeiro local')] },
  jornada: { label: 'Jornada', text: 'Chegar a um lugar distante; o que importa é o caminho.', slots: [
    s('personagem, objeto, evento', 'O motivo da jornada'), s('local', 'Parada no caminho', 3), s('personagem, ameaca, evento', 'Encontro na parada', 3)] },
  resgate: { label: 'Resgate', text: 'Tirar alguém ou algo de território inimigo e voltar.', slots: [
    s('personagem, objeto', 'O que deve ser resgatado'), s('local', ['Onde está o objetivo', 'Lugar no caminho até lá']), s('ameaca', ['Perigo na ida', 'Perigo na ida', 'Perigo na volta', 'Perigo na volta'])] },
  perseguicao: { label: 'Perseguição', text: 'Um lado foge, o outro está no encalço.', chase: true, slots: [
    s('personagem, ameaca', 'O outro lado'), s('objeto, evento', 'O motivo da perseguição'), s('local', ['Trecho da perseguição', 'Trecho da perseguição', 'O último trecho: a presa que passar daqui está a salvo']), s('personagem', 'Pessoa no caminho, em quem talvez não dê para confiar', 3)] },
  conflito: { label: 'Conflito', text: 'Facções prestes a se enfrentar no mesmo lugar.', factions: true, slots: [
    s('personagem', 'Líder da facção', '1d4'), s('ameaca', 'Capangas da facção', '1d4'), s('local, objeto', 'O motivo do conflito')] },
  diplomacia: { label: 'Diplomacia', text: 'Um problema que a força não resolve.', slots: [
    s('personagem, objeto, evento', 'O objetivo da diplomacia'), s('personagem', 'NPC contrário ao grupo', '1d4'), s('local', 'Onde a conversa acontece')] },
  misterio: { label: 'Mistério', text: 'Algo ruim aconteceu: descobrir quem, como e por quê.', slots: [
    s('personagem, objeto, evento', 'O mistério'), s('personagem', 'O culpado'), s('ameaca', 'Capangas do culpado'), s('personagem, objeto, local', 'Pista', 4)] }
});

/**
 * Sorteia. `plot`: chave de PLOTS ('' = qualquer). `random`: () => [0, 1).
 * Devolve { plot, label, text, note, cards: [{ type, typeLabel, card, role }] }. Carta não repete enquanto houver.
 */
export function drawAdventure(plot = '', { random = Math.random } = {}) {
  const pick = arr => arr[Math.floor(random() * arr.length)];
  const id = PLOTS[plot] ? plot : pick(Object.keys(PLOTS));
  const p = PLOTS[id];
  const left = {};
  const draw = types => {
    // Entre os tipos aceitos, sai como do baralho embaralhado: quem tem mais cartas aparece mais.
    const pool = types.flatMap(t => (left[t] ??= [...DECK[t].cards]).map(card => [t, card]));
    if (!pool.length) { for (const t of types) left[t] = [...DECK[t].cards]; return draw(types); }
    const [type, card] = pick(pool);
    left[type].splice(left[type].indexOf(card), 1);
    return { type, typeLabel: DECK[type].label, card };
  };
  // Conflito: um grupo de capangas para cada líder, o mesmo 1d4.
  const d4 = 1 + Math.floor(random() * 4);
  const cards = p.slots.flatMap(slot => {
    const n = slot.count === '1d4' ? d4 : slot.count;
    return Array.from({ length: n }, (_, i) => ({ ...draw(slot.types), role: `${slot.roles[Math.min(i, slot.roles.length - 1)]}${n > slot.roles.length ? ` ${i + 1}` : ''}` }));
  });
  const note = p.chase ? (random() < 0.5 ? 'Os personagens são os perseguidores.' : 'Os personagens são a presa.')
    : p.factions && d4 === 1 ? 'Só uma facção: o conflito é contra o grupo.' : '';
  return { plot: id, label: p.label, text: p.text, note, cards };
}
