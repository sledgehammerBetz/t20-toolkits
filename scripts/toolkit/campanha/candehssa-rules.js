/**
 * Candeh'ssa, a cidade de A Libertação de Valkaria (p. 24–45) — regras puras: ações por intervalo, honrarias, afinidade,
 * missões aleatórias e a aposta na arena.
 */
const o = Object.freeze;
const int = v => Math.floor(Number(v)) || 0;
export const BOOK = 'A Libertação de Valkaria p. 24';
export const ACTIONS_PER_VISIT = 2;
const S = (k, n) => [`system.pericias.${k}.bonus`, n];
const ALL = 'system.modificadores.pericias.resistencia';

/** `solic`: valores de 2d8. `honor`: texto; `changes(level, tier)`: efeito fixo até sair da masmorra. */
export const PLACES = o({
  antiquario: o({ label: 'Antiquário', honor: 'Um acessório mágico emprestado: menor (veterano), médio (campeão) ou maior (lenda).' }),
  arena: o({ label: 'Arena', honor: 'Um poder de combate à escolha.' }),
  biblioteca: o({ label: 'Biblioteca', honor: '1 PM: rola dois dados em Conhecimento ou Misticismo e usa o melhor.' }),
  bosque: o({ label: 'Bosque', honor: 'Marca da Presa.' }),
  banho: o({ label: 'Casa de Banho', honor: 'Uma vez por dia, resultado máximo nos dados de uma cura.' }),
  churrascaria: o({ label: 'Churrascaria', honor: '+2 em Fortitude e, uma vez por dia, remove uma condição de cansaço.', changes: () => [S('fort', 2)] }),
  estalagem: o({ label: 'Estalagem', honor: 'Descanso recupera 1 PM e 1 PV a mais por nível.', rest: true }),
  guilda: o({ label: 'Guilda', honor: 'Uma recompensa a mais em cada missão.' }),
  laboratorio: o({ label: 'Laboratório', honor: '+2 na CD dos itens alquímicos, ou uma engenhoca fora do limite.' }),
  mercado: o({ label: 'Mercado', honor: 'Uma vez por repouso, 30% de desconto num item.' }),
  oficina: o({ label: 'Oficina', honor: 'Um item recebe uma melhoria à escolha, menos material especial.' }),
  pesqueiro: o({ label: 'Pesqueiro', honor: 'Uma arma recebe lanajuste; se já tem, +1 na margem de ameaça.' }),
  taverna: o({ label: 'Taverna', honor: '+2 em perícias de Carisma e, uma vez por aventura, mudar atitude como ação completa sem a penalidade.', changes: () => ['ades', 'atua', 'dipl', 'enga', 'inti', 'joga'].map(k => S(k, 2)) }),
  templo: o({ label: 'Templo', honor: 'Um poder concedido extra, para devotos.' })
});
const N = (id, name, place, likes, texts, extra = {}) => o({ id, name, place, likes, texts: o(texts), ...extra });
const pv = n => tier => [['system.attributes.pv.bonus.total', n * tier]];
/** `texts`: Cordial, Leal, Íntimo. `changes[i](tier)`: parte que entra sozinha na ficha (as anteriores continuam valendo). */
export const NPCS = o([
  N('aaliyah', 'Aaliyah', 'banho', 'carinho, tricô, perfumes, fofoca', ['+2 em Percepção.', 'Ignora penalidade de armadura em Acrobacia e Furtividade.', 'Honraria da Casa de Banho mais uma vez por dia.'], { changes: o([() => [S('perc', 2)]]) }),
  N('andris', 'Andris', 'pesqueiro', 'peixes raros, facas, organização', ['+5 para extrair recursos de criaturas.', '+1 na margem de ameaça com armas leves ou de uma mão de perfuração.', 'Passou em Sobrevivência para identificar: a margem contra ela vai a +2.']),
  N('artemisia', 'Artemisia', 'taverna', 'jogos de azar, bebidas fortes, verde', ['Uma vez por masmorra, tirou 10 ou menos numa perícia: +1d4.', 'O dado vira 1d6.', 'Duas vezes por masmorra.']),
  N('ashkhor', 'Ashtad e Khordad', 'antiquario', 'itens mágicos, flores, joias, doces ou livros', ['+5 para identificar itens.', '10% de desconto no Antiquário.', 'Veste um item mágico a mais.']),
  N('barossa', 'Barossa', 'biblioteca', 'hidras, partes de monstros, histórias', ['+2 para identificar criaturas.', 'Cada ataque da mesma criatura na rodada, depois do primeiro: +2 na Defesa e RD contra ela, cumulativo.', 'Identifica uma criatura por rodada como ação livre; passou, +2 em perícias contra ela.']),
  N('bragi', 'Bragi', 'taverna', 'montantes, qareen, instrumentos musicais', ['Proficiência com uma arma marcial de duas mãos, ou +2 de dano com ela.', '+1 em ataque e na margem de ameaça com armas de duas mãos.', 'Uma vez por cena, 10 PV temporários por patamar; os bônus com duas mãos vão a +2.'], { cena: o([null, null, tier => 10 * tier]) }),
  N('caliandre', 'Caliandre', 'arena', 'armas exóticas, manobras, duelos', ['+5 em manobras.', 'Derrubar, Desarmar, Finta ou Quebrar Aprimorado.', 'Parceira combatente mestre nas masmorras.'], { partner: o(['', '', 'combatente:mestre']) }),
  N('ehmmed', 'Eh’mmed', 'biblioteca', 'Candeh’ssa, saber', ['Uma magia arcana de convocação ou transmutação de 1º círculo.', '+2 PM para aprimoramentos dela.', 'Uma vez na campanha, ao morrer fica com 0 PV e volta à cidade com o grupo.']),
  N('frann', 'Frann', 'laboratorio', 'inovação, tecnologia, armas de fogo', ['Cada visita conta como três semanas de fabricação de itens permanentes.', 'Quatro semanas.', 'Metade do tempo para fabricar um item permanente.']),
  N('harko', 'Harko', 'oficina', 'dias de sol, cerveja, festas, armas exóticas', ['+1 em ataque e dano no primeiro encontro da próxima masmorra.', 'Dura até o próximo descanso na masmorra.', 'Dura até o final da masmorra.'], { changes: o([() => [['system.modificadores.ataque.geral', 1], ['system.modificadores.dano.geral', 1]]]) }),
  N('juno', 'Juno', 'arena', 'luta desarmada, liberdade, comida', ['Dano desarmado um passo maior.', '+5 em manobras com ataques desarmados.', 'Uma vez por rodada, acertou desarmado: uma manobra como ação livre.']),
  N('kandor', 'Kandor', 'oficina', 'plantas, conchas, objetos orgânicos', ['Uma ferramenta aprimorada.', 'Metade do preço em itens mundanos que ele fabrica.', 'Um item dá +10 PV por patamar (ou +1 PM por patamar).'], { changes: o([null, null, pv(10)]) }),
  N('lassance', 'Lassance', 'bosque', 'pessoas belas, geleia, chuva', ['+2 em Adestramento e Cura.', 'Lança Controlar Plantas (−1 PM se já sabe).', 'Companheiro Animal, como druida do mesmo nível.'], { changes: o([() => [S('ades', 2), S('cura', 2)]]) }),
  N('lyssara', 'Lyssara', 'mercado', 'flores, livros, silêncio, baunilha', ['+2 em Ofício (alquimista) e Sobrevivência.', 'Soma o atributo principal nos PV que recupera com habilidades.', 'Preparados alquímicos com um dado a mais.'], { changes: o([() => [S('alqu', 2), S('sobr', 2)]]) }),
  N('mahin', 'Mahin', 'estalagem', 'mapas, cerâmica, Nima', ['+3 PV por patamar.', 'Descansar também remove uma condição.', 'O excedente do descanso vira PV temporários até o fim da próxima masmorra.'], { changes: o([pv(3)]) }),
  N('martin', 'Martin', '', 'dinheiro, combate desonrado, violência', ['Pode usar Valentão.', 'Resistência a magia arcana +5.', 'O dano de Valentão vai a +5.']),
  N('myssia', 'Myssia', 'guilda', 'organização, listas, sorvete de morango', ['Uma vez por masmorra, rola de novo um teste de missão.', 'Missão concluída: duas recompensas, escolhem uma.', 'Uma vez, monta a própria missão.']),
  N('nahiri', 'Nahiri', 'mercado', 'aventuras, coisas brilhantes, flertar, magia', ['+2 em Diplomacia.', 'Lança Criar Ilusão (−1 PM se já sabe).', 'Parceira veterana adepta, ajudante ou magivocadora.'], { changes: o([() => [S('dipl', 2)]]), partner: o(['', '', 'adepto:veterano']) }),
  N('nerus', 'Nerus', 'pesqueiro', 'peixes raros, marcenaria, nadar', ['+2 em Atletismo e Sobrevivência.', 'Proficiência com arpão.', 'Com a corda do arpão preso: ação padrão e manobra para derrubar e arrastar 9 m.'], { changes: o([() => [S('atle', 2), S('sobr', 2)]]) }),
  N('nima', 'Nima', 'taverna', 'conversas, especiarias, lírios, Mahin', ['Bônus de prato especial dura dois dias.', 'Dois bônus de alimentação por vez.', 'Uma vez por visita, festa para a cidade (metade do dinheiro inicial): resistência a magia +5 e 10 PV temporários por patamar.'], { cena: o([null, null, tier => 10 * tier]) }),
  N('nthanda', 'Nthanda', 'laboratorio', 'orvalho, chuva, pássaros, penas', ['Em cada volta, 2d4 × T$ 10 em essências de mana ou bálsamos.', '2d6 × T$ 10, e também ácidos, bombas e fogos.', 'Mais uma poção: Curar Ferimentos, Bola de Fogo, Purificação ou Resistência a Energia.']),
  N('phylla', 'Phylla', 'oficina', 'itens de pedra, culturas distantes, histórias', ['+2 em Investigação e Percepção.', 'Uma vez por masmorra, acha no bolso uma ferramenta com uma melhoria.', '1 PM: acha uma fraqueza no inimigo; com armadura ou construto, +5 de dano nele.'], { changes: o([() => [S('inve', 2), S('perc', 2)]]) }),
  N('punddin', 'Punddin', 'churrascaria', 'coelhos, rosa, chantilly, terror', ['+2 em Ofício (cozinheiro).', 'Uma vez por dia, 1 PM: os pratos dão também 2d8 PV temporários.', 'Os pratos ignoram a primeira condição de medo ou mental do dia.'], { changes: o([() => [S('cozi', 2)]]) }),
  N('rafiq', 'Rafiq', 'templo', 'heroísmo, romances, incenso', ['Magias de cura: +1 PV por círculo que pode lançar.', 'Uma magia divina custa −1 PM.', 'Magias divinas de toque: +1 PM, alcance curto.']),
  N('tanit', 'Tanit', 'templo', 'poder, joias, passeios noturnos', ['Uma magia divina de necromancia ou transmutação de 1º círculo.', 'Derrubou inimigo com magia divina: 2 PM temporários.', 'Na metade dos PV pela primeira vez na masmorra, um espírito abissal ajuda por uma cena.']),
  N('teclis', 'Teclis', 'biblioteca', 'saber arcano, pergaminhos, mistérios', ['Procurar um pergaminho: dois dados.', '25% de chance de não gastar o pergaminho.', 'Uma magia de até 3º círculo de um pergaminho entra nas conhecidas na próxima masmorra.']),
  N('tharuk', 'Tharuk', 'mercado', 'Nahiri, cerveja anã, Doherimm', ['Em cada volta, um item de até T$ 100.', 'Até T$ 200.', 'Parceiro veterano combatente, fortão ou guardião.'], { partner: o(['', '', 'combatente:veterano']) }),
  N('tonhao', 'Tonhão', 'churrascaria', 'carne, cozinhar, ajuda na cozinha', ['Ao extrair recursos de uma criatura, um recurso a mais.', 'Lança Abençoar Alimentos (−1 PM se já sabe).', 'Quarto acompanhamento no misturadinho, com um ingrediente a mais.']),
  N('viridiane', 'Viridiane', 'bosque', 'silêncio, segurança, confeitos', ['+2 em Percepção e Sobrevivência.', 'Uma vez na próxima masmorra, lança Purificação.', 'Parceira unicórnio veterana (mestre do 11º nível em diante).'], { changes: o([() => [S('perc', 2), S('sobr', 2)]]) })
]);
export const LEVELS = o(['Cordial', 'Leal', 'Íntimo']);
/** Nível da afinidade: −1 nada; 0 Cordial; 1 Leal; 2 Íntimo (7 PA e a Última Demanda). */
export const affinity = (pa, demand = false) => (pa >= 7 && demand ? 2 : pa >= 4 ? 1 : pa >= 1 ? 0 : -1);
export function npcChanges(id, level, tier = 1) {
  const n = NPCS.find(x => x.id === id);
  return (n?.changes ?? []).slice(0, level + 1).flatMap(f => f?.(tier) ?? []);
}

/** Missões: 2d8 para quem pede, 1d8 para o objetivo e 1d6 para a recompensa (p. 34). */
const ASK = o({ 2: 'taverna', 3: 'taverna', 4: 'estalagem', 5: 'laboratorio', 6: 'templo', 7: 'biblioteca', 8: 'oficina', 9: 'churrascaria', 10: 'banho', 11: 'antiquario', 12: 'arena', 13: 'pesqueiro', 14: 'bosque', 15: 'mercado', 16: 'guilda' });
const GOAL = o([
  o(['Manufatura', 'Fabricar um item num lugar da masmorra: 1 dia, matéria-prima de 1d3 espaços, Ofício CD 15 + nível da masmorra.']), o(['Escolta', 'Um NPC vai junto do início ao fim: parceiro iniciante sem benefício e vulnerável. Morreu, falhou.']),
  o(['Entrega', 'Deixar um item (2d4 espaços) numa câmara numerada.']), o(['Caça', 'Abater uma criatura da tabela de encontros, com +2 em perícias e Defesa, e trazê-la.']),
  o(['Ritual', 'Teste estendido, 3 sucessos, Misticismo ou Religião CD 15 + nível da masmorra. Falha total: −1 PM máximo por nível até concluir a próxima.']), o(['Recuperação', 'Trazer um item (2d4 espaços); com ele, as criaturas atacam o grupo com +2.']),
  o(['Resgate', 'Trazer um habitante, como na Escolta; as criaturas causam +2 de dano.']), o(['Pesquisa', 'Teste estendido, 3 sucessos, Conhecimento, Investigação ou Sobrevivência CD 15 + nível da masmorra. Falha total: −1 PV máximo por nível até concluir a próxima.'])
]);
const REWARD = o(['Informação', 'Favor de um habitante', 'Tesouro (riqueza)', 'Tesouro (item)', 'Tesouro (riqueza e item)', '1d4 PA com um habitante']);
export const mission = (ask, goal, reward) => ({ place: ASK[Math.min(16, Math.max(2, int(ask)))], goal: GOAL[Math.min(8, Math.max(1, int(goal))) - 1][0], text: GOAL[Math.min(8, Math.max(1, int(goal))) - 1][1], reward: REWARD[Math.min(6, Math.max(1, int(reward))) - 1] });
/** Aposta na arena pelo teste de Luta: quanto volta sobre o apostado (0 perde tudo). */
export const arenaBet = total => (total >= 30 ? 3 : total >= 20 ? 2 : total >= 15 ? 1 : total >= 10 ? 0.5 : 0);

export function normalizeCity(raw = {}) {
  const c = raw && typeof raw === 'object' ? raw : {};
  return { access: [...new Set(c.access ?? [])].filter(k => PLACES[k]), honors: { ...(c.honors ?? {}) }, pa: { ...(c.pa ?? {}) }, demands: { ...(c.demands ?? {}) }, active: { ...(c.active ?? {}) }, acts: { ...(c.acts ?? {}) }, missions: [...(c.missions ?? [])], done: int(c.done), visit: Math.max(1, int(c.visit)) };
}
export const paOf = (city, actorId, npc) => int(city.pa[actorId]?.[npc]);
/** Honraria: uma por personagem, um personagem por lugar, e só com acesso. */
export function honorProblem(city, actorId, place) {
  if (!city.access.includes(place)) return `Concluam antes uma missão para ${PLACES[place]?.label ?? 'esse lugar'}.`;
  const other = Object.entries(city.honors).find(([id, p]) => p === place && id !== actorId);
  return other ? 'Essa honraria já está com outro personagem.' : '';
}
