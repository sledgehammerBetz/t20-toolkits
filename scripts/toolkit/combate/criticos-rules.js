/**
 * Combate avançado, golpes (Heróis de Arton p. 297–303): Efeitos Críticos, Ataques Mirados e Falhas Críticas.
 * Regras puras, sem Foundry. Os ganchos ficam em criticos-actions.js.
 *
 * Efeitos Críticos: num acerto crítico, 1d10 para o local e 1d10 (mais o multiplicador) para a severidade. Os efeitos somam com
 * os das severidades menores; de uma mesma condição vale a mais grave, e cada sangramento conta sozinho.
 * Ataques Mirados: −5 em pernas, braços e tronco, −10 na cabeça. Acertou e causou dano: efeito da menor severidade; num
 * crítico, a seguinte (ou o efeito crítico normal naquele local, com as duas regras ligadas).
 */
export const BOOK = Object.freeze({ criticos: 'Heróis de Arton p. 298', mirados: 'Heróis de Arton p. 297', falhas: 'Heróis de Arton p. 300' });

export const PARTS = Object.freeze({ perna: 'Perna', tronco: 'Tronco', braco: 'Braço', cabeca: 'Cabeça' });
export const DAMAGE_COLUMNS = Object.freeze({ corte: 'corte', impacto: 'impacto', perfuracao: 'perfuração', energia: 'energia' });
const ENERGY = ['acido', 'eletricidade', 'essencia', 'fogo', 'frio', 'psiquico', 'trevas', 'luz'];
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Coluna da tabela para os tipos de dano do ataque: o primeiro que a tabela conhece (sem tipo: impacto). */
export function damageColumn(types = []) {
  for (const t of types.map(fold)) {
    if (DAMAGE_COLUMNS[t]) return t;
    if (ENERGY.includes(t)) return 'energia';
  }
  return 'impacto';
}

/** Local do 1d10 (Tabela 4-3). Dano psíquico é sempre na cabeça. */
export function locationOf(roll, { psychic = false } = {}) {
  if (psychic) return { part: 'cabeca', label: 'cabeça' };
  const n = Number(roll);
  if (n <= 2) return { part: 'perna', label: n <= 1 ? 'perna direita' : 'perna esquerda' };
  if (n <= 7) return { part: 'tronco', label: 'tronco' };
  if (n <= 9) return { part: 'braco', label: n === 8 ? 'braço direito' : 'braço esquerdo' };
  return { part: 'cabeca', label: 'cabeça' };
}

/** Modificador da severidade pelo multiplicador de crítico. */
export const severityBonus = mult => { const m = Number(mult) || 2; return m >= 5 ? 4 : m === 4 ? 3 : m === 3 ? 2 : 0; };
/** Linha da tabela (0 a 5) de uma severidade. */
export const severityRow = n => (n >= 13 ? 5 : n >= 11 ? 4 : n >= 9 ? 3 : n >= 7 ? 2 : n >= 4 ? 1 : 0);
export const SEVERITY_LABELS = Object.freeze(['1 a 3', '4 a 6', '7 a 8', '9 a 10', '11 a 12', '13 ou mais']);

/**
 * Tabela 4-4. Cada casa é uma lista: 'condicao' ou 'condicao:duração', '*complicação:grau' ou '!texto' (o mestre resolve).
 * '?par|impar' sorteia um dos dois.
 */
const T = Object.freeze({
  corte: {
    perna: ['sangrando', 'caido', 'lento', '*vagaroso:leve', '*vagaroso:grave', '*vagaroso:permanente'],
    tronco: ['sangrando', 'sangrando', 'vulneravel', 'fraco', 'debilitado', 'morto'],
    braco: ['sangrando', '!Derruba o que está segurando', 'vulneravel', '*maneta:leve', '*maneta:grave', '*maneta:permanente'],
    cabeca: ['sangrando', 'cego:1d4 rodadas', 'atordoado:1 rodada', '*caolho:leve', '*caolho:grave', 'morto']
  },
  impacto: {
    perna: ['caido', '!Perde a próxima ação de movimento', 'enredado', '*vagaroso:leve', '*vagaroso:grave', '*vagaroso:permanente'],
    tronco: ['vulneravel', 'indefeso:1 rodada', 'fraco', 'enjoado', 'debilitado', 'morto'],
    braco: ['!Derruba o que está segurando', '!Perde a próxima ação de movimento', 'vulneravel', '*maneta:leve', '*maneta:grave', '*maneta:permanente'],
    cabeca: ['vulneravel', 'alquebrado', 'atordoado:1 rodada', '?*cego:leve|*surdo:leve', '?*cego:permanente|*surdo:permanente', 'morto']
  },
  perfuracao: {
    perna: ['sangrando', 'sangrando', 'caido', '*vagaroso:leve', '*vagaroso:grave', '*vagaroso:permanente'],
    tronco: ['sangrando', 'vulneravel', 'fraco', 'sangrando', 'debilitado+indefeso:1 rodada', 'morto'],
    braco: ['sangrando', '!Derruba o que está segurando', 'vulneravel', 'sangrando', '*maneta:grave', '*maneta:permanente'],
    cabeca: ['sangrando', 'abalado:1 rodada+sangrando', 'frustrado', '*cego:grave', '*cego:permanente', 'morto']
  },
  energia: {
    perna: ['caido', 'vulneravel', 'desprevenido:1 rodada', '*vagaroso:leve', '*vagaroso:grave', '*vagaroso:permanente'],
    tronco: ['sobrecarregado:1d6 rodadas', 'vulneravel', '!Engolfado: como em chamas, mas com dano do tipo do ataque', '!Um item vestido, sorteado, é destruído', 'enjoado', 'morto'],
    braco: ['!Derruba o que está segurando', '!Vulnerabilidade ao tipo de dano por 1 rodada', '!Não pode usar o braço por 1 rodada', '*maneta:leve', '*maneta:grave', '*maneta:permanente'],
    cabeca: ['ofuscado', 'alquebrado', 'cego', 'pasmo:1 rodada', 'confuso', 'morto']
  }
});

export const COMPLICATIONS = Object.freeze({
  vagaroso: Object.freeze({ label: 'Vagaroso', status: 'lento', text: 'Deslocamentos pela metade, sem correr nem fazer investidas. Nas duas pernas: imóvel.' }),
  maneta: Object.freeze({ label: 'Maneta', text: 'Sem uma das mãos: só empunha um item. Nos dois braços: não empunha nada.' }),
  caolho: Object.freeze({ label: 'Caolho', skills: { inic: -2, perc: -2, pont: -2, refl: -2 }, text: '−2 em Iniciativa, Percepção, Pontaria e Reflexos, e flanqueado por dois ou mais oponentes em corpo a corpo. Nos dois olhos: cego.' }),
  cego: Object.freeze({ label: 'Cego', status: 'cego', text: 'Condição cego até sarar.' }),
  surdo: Object.freeze({ label: 'Surdo', status: 'surdo', text: 'Condição surdo até sarar.' })
});
export const GRADES = Object.freeze({
  leve: 'Sara quando o personagem recupera PV iguais ao dobro do nível.',
  grave: 'Sara com cura mágica de quatro vezes o nível em PV, ou com uma cirurgia (Cura CD 30, 1 dia).',
  permanente: 'Só sara com Desejo ou Intervenção Divina.'
});
const GRADE_RANK = { leve: 1, grave: 2, permanente: 3 };
const WORSE = Object.freeze({ debilitado: ['fraco'], cego: ['ofuscado'], indefeso: ['desprevenido', 'vulneravel'], desprevenido: ['vulneravel'], imovel: ['lento'] });

const parseCell = (cell, coin) => {
  let c = cell;
  if (c.startsWith('?')) c = c.slice(1).split('|')[Number(coin) % 2 === 0 ? 0 : 1];
  return c.split('+').map(x => {
    if (x.startsWith('!')) return { kind: 'texto', text: x.slice(1) };
    if (x.startsWith('*')) { const [id, grade] = x.slice(1).split(':'); return { kind: 'complicacao', id, grade }; }
    const [id, duration = ''] = x.split(':');
    return { kind: 'condicao', id, duration };
  });
};

/** Efeitos da linha `row` e, com `stack`, também das linhas menores, já sem repetição (fica o mais grave). */
export function critEffects(column, part, row, { coin = 2, stack = true } = {}) {
  const cells = T[column]?.[part];
  if (!cells) return [];
  const raw = cells.slice(stack ? 0 : row, row + 1).flatMap(c => parseCell(c, coin));
  const out = [];
  for (const e of raw) {
    if (e.kind === 'texto') { if (!out.some(x => x.text === e.text)) out.push(e); continue; }
    const same = out.find(x => x.kind === e.kind && x.id === e.id);
    if (!same) { out.push({ ...e, count: 1 }); continue; }
    if (e.kind === 'complicacao') { if (GRADE_RANK[e.grade] > GRADE_RANK[same.grade]) same.grade = e.grade; } else if (e.id === 'sangrando') same.count += 1;
    else if (!e.duration) same.duration = '';
  }
  if (out.some(e => e.id === 'morto')) return out.filter(e => e.id === 'morto');
  // A complicação com condição própria (vagaroso, cego) já traz a condição igual sem duração.
  const complicated = out.filter(e => e.kind === 'complicacao').map(e => COMPLICATIONS[e.id]?.status).filter(Boolean);
  const lasting = out.filter(e => e.kind === 'condicao' && !e.duration).map(e => e.id);
  const milder = new Set(lasting.flatMap(id => WORSE[id] ?? []));
  return out.filter(e => e.kind !== 'condicao' || (!complicated.includes(e.id) && !milder.has(e.id)));
}

/**
 * Resolve um golpe. `aim`: parte mirada ou ''. `loc`, `sev`: os dois 1d10. `crit`: acerto crítico.
 * Sem Efeitos Críticos ligado (`full: false`), o ataque mirado causa só a menor severidade, ou a seguinte no crítico.
 */
export function resolveCritical({ aim = '', crit = false, full = false, loc = 0, sev = 0, mult = 2, types = [], coin = 2 } = {}) {
  const psychic = types.map(fold)[0] === 'psiquico';
  const place = aim && PARTS[aim] ? { part: aim, label: PARTS[aim].toLowerCase() } : locationOf(loc, { psychic });
  const column = damageColumn(types);
  const rolled = crit && full;
  if (!rolled && !aim) return null;
  const severity = rolled ? Number(sev) + severityBonus(mult) : null;
  const row = rolled ? severityRow(severity) : crit ? 1 : 0;
  return { ...place, column, severity, row, effects: critEffects(column, place.part, row, { coin }) };
}

const GRADE_TEXT = { leve: 'leve', grave: 'grave', permanente: 'permanente' };
/** Texto de um efeito. `nameOf`: nome da condição. */
export function effectText(e, nameOf = id => id) {
  if (e.kind === 'texto') return e.text;
  if (e.kind === 'complicacao') return `${COMPLICATIONS[e.id].label} (${GRADE_TEXT[e.grade]})`;
  return `${nameOf(e.id)}${e.count > 1 ? ` ×${e.count}` : ''}${e.duration ? ` (${e.duration})` : ''}`;
}

/* ---------- Ataques Mirados ---------- */

export const AIMS = Object.freeze({
  perna: Object.freeze({ label: 'Perna, asa ou outro membro de locomoção', penalty: -5 }),
  braco: Object.freeze({ label: 'Braço ou outro membro que segura', penalty: -5 }),
  tronco: Object.freeze({ label: 'Tronco', penalty: -5 }),
  cabeca: Object.freeze({ label: 'Cabeça', penalty: -10 })
});

/* ---------- Falhas Críticas ---------- */

export const FUMBLE_MODES = Object.freeze(['off', 'first', 'all']);

const c = (id, dur = 'cena') => ({ cond: id, dur });
const pv = (formula, type = '') => ({ pv: formula, type });
const pm = formula => ({ pm: formula });
const skill = (map, dur) => ({ skills: map, dur });
const every = (value, dur) => ({ all: value, dur });
const F = (text, ...effects) => ({ text, effects });
const R4 = '1d4 rodadas', NEXT = 'até o fim do seu próximo turno';

/**
 * Tabela 4-6, resumida. `effects`: o que o botão do cartão aplica em quem errou; o resto é com o mestre.
 * { cond, dur } condição; { pv, type } dano ou perda; { pm } perda de PM; { skills, dur } e { all, dur } penalidade em testes;
 * { defense, dur } na Defesa; { attack, dur } no ataque.
 */
export const FUMBLES = Object.freeze([
  F('Conhecimento de outros planos invade sua mente: atordoado. Depois, +1 em Inteligência, Sabedoria ou Carisma (sorteado; uma vez por personagem).', c('atordoado', '1d6 rodadas')),
  F('A alça do escudo se solta. Gaste uma ação de movimento para largá-lo ou lute com −2 no ataque. Consertar leva 1 minuto.'),
  F('Você está fora de forma: exausto até o fim do combate.', c('exausto')),
  F('Onda de azar: role duas vezes nesta tabela.'),
  F('Sem querer, você embainha a arma.'),
  F('Você tropeça em nada e cai de cara: caído, e −2 em testes de Carisma por um dia.', c('caido'), skill({ dipl: -2, enga: -2, inti: -2, atua: -2, ades: -2, joga: -2 }, '1 dia')),
  F('Um cheiro terrível: perde 1d4 PM e fica fraco.', pm('1d4'), c('fraco', R4)),
  F('Ataque de riso: lento e −2 no ataque.', c('lento', R4), { attack: -2, dur: R4 }),
  F('Cãibra na perna: lento e −5 em Atletismo.', c('lento'), skill({ atle: -5 }, 'cena')),
  F('Uma velha ferida se abre: perde 5 PV e fica abalado.', pv('5', 'perda'), c('abalado', R4)),
  F('Casca de banana: caído e perde 1d6 PV.', c('caido'), pv('1d6', 'perda')),
  F('Pisou num inseto nojento: perca uma rodada limpando a bota ou sofra −1 no ataque e nas resistências até limpar.'),
  F('Presságio de morte: o próximo ataque contra você é crítico, ou a próxima habilidade causa o dobro de dano.'),
  F('Energia negativa: um inimigo já derrotado se ergue como zumbi (Tormenta20, p. 297).'),
  F('Uma área de Tormenta surge sob você: perde 2d12 PV (Reflexos CD 25 reduz à metade) e recebe um poder da Tormenta até o fim da cena.', pv('2d12', 'perda')),
  F('Uma fisgada: vulnerável.', c('vulneravel', R4)),
  F('Fenômeno mágico: todos no combate ficam pasmos por 1 rodada e rolam iniciativa de novo.', c('pasmo', '1 rodada')),
  F('Cãibra no pescoço: −5 em Percepção e Reflexos.', skill({ perc: -5, refl: -5 }, R4)),
  F('Um relâmpago atinge o seu braço erguido: 6d8 de eletricidade.', pv('6d8', 'eletricidade')),
  F('Você derruba um item empunhado, sorteado.'),
  F('Você abre a guarda: um oponente adjacente, à escolha do mestre, faz um ataque imediato.'),
  F('Fome repentina: coma uma ração de viagem em 2 rodadas ou fique fatigado.'),
  F('Um deus inimigo aparece: desprevenido nesta rodada e −5 em todos os testes na próxima.', c('desprevenido', '1 rodada'), every(-5, '2 rodadas')),
  F('A arma é destruída, a menos que seja mágica.'),
  F('Na próxima rodada, use o seu melhor ataque contra o oponente mais fraco.'),
  F('No grito: na próxima rodada, use Intimidação para assustar um oponente ou perca a vez.'),
  F('Você trava: pasmo na próxima rodada.', c('pasmo', NEXT)),
  F('Um ato indigno de herói: perde 1d4+1 PM.', pm('1d4+1')),
  F('A pistola explode: 3d6 de fogo, e a arma é destruída.', pv('3d6', 'fogo')),
  F('Até o fim da cena, o seu próximo acerto crítico vira uma falha crítica.'),
  F('Escorregão: na beira de um precipício, Reflexos CD 20 ou você cai.'),
  F('Você quer vencer com os punhos: nas próximas 2 rodadas, não pode lançar magias.'),
  F('O ataque rebate: sofra metade do dano que causaria.'),
  F('Um rato enorme morde a sua perna: em 1 dia, você contrai varíola (Tormenta20, p. 318).'),
  F('Um calafrio: apavorado por 1 rodada.', c('apavorado', '1 rodada')),
  F('Dor de cabeça: alquebrado até o fim da cena.', c('alquebrado')),
  F('Má decisão: o mestre escolhe o alvo do seu próximo ataque (não pode ser um aliado).'),
  F('Enjoo súbito: enjoado.', c('enjoado', R4)),
  F('Algo do outro lado do campo chama a atenção: na próxima rodada, use uma ação completa para ir até lá.'),
  F('Os oponentes se animam: +2 nos ataques contra você até o fim da cena.', { defense: -2, dur: 'cena' }),
  F('Um item carregado se quebra. Se for poção ou alquímico, você sofre o efeito.'),
  F('Maldição itinerante: −5 em todos os testes por 2 rodadas; depois ela passa ao aliado mais próximo.', every(-5, '2 rodadas')),
  F('O elmo gira: cego até gastar uma ação padrão para ajeitá-lo.', c('cego')),
  F('Um cisco no olho: cego.', c('cego', R4)),
  F('Um vento frio nas costas: abalado.', c('abalado', R4)),
  F('Uma técnica nova de defesa que não funciona: vulnerável.', c('vulneravel', R4)),
  F('As noites na taverna cobram o preço: fatigado até o fim da cena.', c('fatigado')),
  F('Você se desequilibra: caído e vulnerável até se levantar.', c('caido'), c('vulneravel')),
  F('A munição se espalha: recarregar exige uma ação de movimento para catá-la (ação completa para recolher tudo).'),
  F('Uma aranha pica a sua perna: em 1 dia, você contrai tremores (Tormenta20, p. 318).'),
  F('O cinto se abre: lento e vulnerável até gastar uma ação padrão para se vestir.', c('lento'), c('vulneravel')),
  F('Você se distrai com o lugar: desprevenido. Percepção CD 20 como ação livre: o mestre pode dar uma informação.', c('desprevenido', R4)),
  F('Sorvedouro de magia: perde 1d10 PM.', pm('1d10')),
  F('Derrame: teste de Sabedoria CD 10. Passou: alquebrado. Falhou: morre.'),
  F('Um trovão perto demais: abalado por 1 rodada e surdo.', c('abalado', '1 rodada'), c('surdo', R4)),
  F('Sonhando acordado: −10 na ordem de iniciativa pelo resto do combate.'),
  F('Você entra em fúria, como um bárbaro de 1º nível. Se já estava em fúria, ela acaba.'),
  F('Se sofrer um acerto crítico neste combate, fica cego até receber 20 PV de cura mágica.'),
  F('Energia positiva do lado inimigo: todos os adversários recuperam 2d8+2 PV por patamar do grupo.'),
  F('Pontada no peito: −5 em Fortitude até o fim da cena.', skill({ fort: -5 }, 'cena')),
  F('Uma mão esquelética agarra o seu pé: agarrado até passar em Luta CD 20 (ação padrão).', c('agarrado')),
  F('O sangue esquenta: −2 em testes até acertar um ataque corpo a corpo num inimigo.', every(-2, 'cena')),
  F('Ferimentos antigos: PV máximos reduzidos pelo seu nível até o fim do dia.', { maxPv: true, dur: '1 dia' }),
  F('Borboletas: teste de Sabedoria CD 10 ou fica fascinado até o fim do próximo turno.'),
  F('A luz atrapalha a sua visão: −5 em Reflexos até o fim da cena.', skill({ refl: -5 }, 'cena')),
  F('Você bate o mindinho: sem ataques desarmados na próxima rodada e −2 em testes de Destreza até o fim da cena.', skill({ acro: -2, cava: -2, furt: -2, inic: -2, ladi: -2, pilo: -2, pont: -2, refl: -2 }, 'cena')),
  F('Você engasga com poeira: fatigado até o fim do próximo turno.', c('fatigado', NEXT)),
  F('A raiva da batalha: frustrado e sem poder usar habilidades até o fim do próximo turno.', c('frustrado', NEXT)),
  F('Ataque cardíaco: braço esquerdo inútil por 1d6 rodadas e teste de Constituição CD 10. Passou: fatigado. Falhou: morre.'),
  F('Você fica indefeso até usar um item ou habilidade que recupere os seus PV ou PM.', c('indefeso')),
  F('Sofra de novo, como dano não letal, o último dano que recebeu.'),
  F('Um inseto na orelha: gaste uma ação de movimento ou sofra −2 em testes.', every(-2, '2d4 rodadas')),
  F('Pose teatral: desprevenido até o fim da sua próxima rodada.', c('desprevenido', NEXT)),
  F('A granada cai sem explodir: o alvo faz Reflexos CD 15; se passar, você vira o alvo.'),
  F('A bolsa de moedas se abre e espalha os seus tibares pelo chão.'),
  F('Faça um ataque imediato contra um aliado ao alcance; ele está desprevenido.'),
  F('Energia dissipada: se usou uma habilidade com o ataque, gaste o dobro de PM.'),
  F('Um item vestido, sorteado, se perde. Consertar leva 1 hora.'),
  F('Um preparado que você carrega explode: sofra o efeito, sem teste.'),
  F('Palavra amiga: a sua próxima ação padrão é um teste de Diplomacia CD 30. Passou: um inimigo não vê motivo para atacar você.'),
  F('Uma poção ou item alquímico se quebra (o mestre escolhe): sofra o efeito.'),
  F('Fogo amigo: você acerta um aliado que luta corpo a corpo com o alvo.'),
  F('Uma cobra morde o seu pé: perde 1d12 PV por veneno.', pv('1d12', 'perda')),
  F('Mau jeito no tornozelo: teste de Destreza CD 10. Passou: lento. Falhou: quebra o pescoço e morre.'),
  F('Tiro no pé: sofra o dano de um ataque à distância seu e fique lento.', c('lento', R4)),
  F('Você chuta uma pedra: lento até o fim da cena.', c('lento')),
  F('A arma voa e cai a 9 m, numa direção sorteada.'),
  F('Pessimismo: alquebrado até o fim da cena.', c('alquebrado')),
  F('Tontura: enjoado e vulnerável.', c('enjoado', R4), c('vulneravel', R4)),
  F('A mochila se abre e espalha todos os seus itens.'),
  F('A corda do arco ou da besta se rompe: 1d6 de corte, e a arma é destruída.', pv('1d6', 'corte')),
  F('A tocha ou lampião que você carrega se apaga.'),
  F('Cãibra no braço esquerdo: derruba o que segura e não usa o braço por 1d4 rodadas.'),
  F('Você baixa a guarda: −5 na Defesa por 1 rodada.', { defense: -5, dur: '1 rodada' }),
  F('Você distende o braço: −5 no próximo ataque.', { attack: -5, dur: NEXT }),
  F('Cãibra no braço direito: derruba o que segura e não usa o braço por 1d4 rodadas.'),
  F('Um meteoro: 6d6 de impacto e 6d6 de fogo (Reflexos CD 25 reduz à metade).', pv('6d6', 'impacto'), pv('6d6', 'fogo')),
  F('Você tropeça na própria roupa: caído e 1d6 de impacto.', c('caido'), pv('1d6', 'impacto')),
  F('A lâmina ou cabeça da arma se solta: a arma é destruída.'),
  F('O seu deus aparece: indefeso nesta rodada, mas +5 em testes até o fim da cena.', c('indefeso', '1 rodada'), every(5, 'cena'))
]);

/** Linha do d100 (1 a 100). */
export const fumbleAt = n => FUMBLES[Number(n) - 1] ?? null;

/** Resultado do d100; o 4 ("role duas vezes") puxa mais duas linhas. `rolls`: d100 a consumir, na ordem. */
export function resolveFumble(rolls = []) {
  const queue = rolls.map(Number), out = [];
  let left = 1;
  while (left > 0 && queue.length) {
    const n = queue.shift();
    left -= 1;
    const row = fumbleAt(n);
    if (!row) continue;
    if (n === 4 && out.length) continue;   // azar dentro do azar: não repete sem fim
    out.push({ n, text: row.text, effects: row.effects });
    if (n === 4) left += 2;
  }
  return out;
}

/** Mudanças de efeito ativo de uma penalidade (skills, all, attack, defense, maxPv). */
export function penaltyChanges(e, { level = 1 } = {}) {
  const add = (key, value) => ({ key, mode: 2, value: String(value), priority: 0 });
  if (e.skills) return Object.entries(e.skills).map(([k, v]) => add(`system.pericias.${k}.bonus`, v));
  if (e.all) return [add('system.modificadores.pericias.geral', e.all), add('system.modificadores.atributos.geral', e.all)];
  if (e.attack) return [add('system.modificadores.ataque.geral', e.attack)];
  if (e.defense) return [add('system.attributes.defesa.bonus', e.defense)];
  if (e.maxPv) return [add('system.attributes.pv.bonus.total', -level)];
  return [];
}
