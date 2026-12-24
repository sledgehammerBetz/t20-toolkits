/**
 * Perigos complexos divinos (Deuses de Arton p. 316–318): vento abrasador, pântano amaldiçoado e cataclismo. Regras
 * puras; complexos-rules.js usa estas definições pelo mesmo cartão dos perigos do livro básico.
 *
 * Aqui o perigo age no início de cada rodada: `begin(state, d)` devolve { state, effects, lines } e `resolve(state,
 * picks, d)` conta as ações. `d(n)` rola um dado de n lados. Efeitos (complexos-actions.js aplica):
 * - { uuids, hazard, cd? }: um perigo de EVENTS, com a CD trocada se vier `cd`;
 * - { uuid, attack, damage, type }: ataque contra a Defesa;
 * - { uuid, test, cd, tire }: teste de perícia; quem falha se cansa;
 * - { uuid, tire }: fatigado (ou exausto, se já estava); { uuid, half }: metade dos PV e PM; { uuid, pm }: perde PM.
 */
const act = (id, label, tests, cd, extra = {}) => Object.freeze({ id, label, tests: Object.freeze(tests), cd, ...extra });
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };
const save = (key, cd, effect = 'metade') => ({ key, cd, effect });

/** Eventos como perigos simples (o cartão de resistência é o mesmo). `stack`: cansaço e medo pioram se já estava. */
export const EVENTS = deep([
  { id: 'cx-vento', label: 'Vento abrasador', damage: '1d12[corte] + 1d12[fogo]', save: save('fort', 20), cond: 'fatigado', stack: 'exausto', duracao: 'permanente' },
  { id: 'cx-vento-corte', label: 'Vento abrasador (refrescado)', damage: '1d12[corte]', save: save('fort', 20), cond: 'fatigado', stack: 'exausto', duracao: 'permanente' },
  { id: 'cx-fumos', label: 'Fumos ácidos', damage: '6d6[acido]', save: save('fort', 20) },
  { id: 'cx-visao', label: 'Visão aterrorizante', damage: '1d8[psiquico]', save: save('vont', 20), cond: 'abalado', stack: 'apavorado', duracao: 'permanente', note: 'Quem fica apavorado não age na próxima rodada e volta a abalado. Dura até sair do pântano.' },
  { id: 'cx-insetos', label: 'Insetos peçonhentos', damage: '2d12[perda]', save: save('fort', 20), cond: 'fraco', duracao: '1 rodada' },
  { id: 'cx-galhos', label: 'Galhos afiados', damage: '2d4[corte]' },
  { id: 'cx-vazio', label: 'O vazio da existência', cond: 'alquebrado', duracao: 'permanente', note: 'Poderes concedidos param. Magia divina exige Vontade CD 25 + custo em PM, ou se perde.' },
  { id: 'cx-vazio-dano', label: 'O vazio da existência', damage: '10d8[psiquico]' },
  { id: 'cx-meteoros', label: 'Chuva de meteoros', damage: '15d6[impacto] + 15d6[fogo]', save: save('refl', 45), cond: 'caido', duracao: 'permanente', note: 'Quem falha também fica agarrado: ação padrão e Atletismo CD 30 para sair.' },
  { id: 'cx-raio', label: 'Raio fulminante', damage: '10d10[eletricidade] + 10[eletricidade] + 10d10[luz] + 10[luz]', note: 'Outro personagem em alcance curto pode gastar a ação da rodada e passar em Reflexos CD 45 para dividir o dano.' },
  { id: 'cx-raio-abrigo', label: 'Raio fulminante', damage: '10d10[eletricidade] + 10[eletricidade] + 10d10[luz] + 10[luz]', save: save('refl', 45) },
  { id: 'cx-terremoto', label: 'Terremoto', damage: '12d6[impacto]', save: save('refl', 45, 'anula'), note: 'Quem falha cai na fenda: ação completa e Atletismo CD 30, ou subir 9 m, antes da próxima rodada, quando ela se fecha e mata.' },
  { id: 'cx-diluvio', label: 'Dilúvio', damage: '10d12[impacto]', note: 'Atletismo CD 30 ou perde a ação desta rodada.' },
  { id: 'cx-diluvio-abrigo', label: 'Dilúvio', damage: '10d12[impacto]', save: save('refl', 45), note: 'Atletismo CD 30 ou perde a ação desta rodada.' },
  { id: 'cx-trevas', label: 'Trevas entrópicas', damage: '10d8[perda]', save: save('fort', 45) },
  { id: 'cx-fanaticos', label: 'Fanáticos penitentes', damage: '10d6[perfuracao]', note: 'Repete no fim de cada rodada. Dispersar: 200 de dano, ou três sucessos em Diplomacia CD 35 ou Intimidação CD 30 (ação completa). Dano letal: dois eventos na próxima rodada.' },
  { id: 'cx-fanaticos-abrigo', label: 'Fanáticos penitentes', damage: '10d6[perfuracao]', save: save('refl', 45) }
]);

const on = state => state.parts.filter(p => !p.out);
const uuids = list => list.map(p => p.uuid);

/** Junta os alvos do mesmo evento; abrigado soma +5, que aqui baixa a CD dele. */
function group(effects, hazard, parts, cd, sheltered = hazard) {
  const plain = parts.filter(p => !p.guard), safe = parts.filter(p => p.guard);
  if (plain.length) effects.push({ uuids: uuids(plain), hazard, cd });
  if (safe.length) effects.push({ uuids: uuids(safe), hazard: sheltered, cd: (cd ?? 45) - 5 });
}

/* ---------- vento abrasador ---------- */

function windBegin(state) {
  const effects = [], cd = 20 + 2 * state.round;
  group(effects, 'cx-vento', on(state).filter(p => !p.cool), cd);
  group(effects, 'cx-vento-corte', on(state).filter(p => p.cool), cd);
  for (const p of state.parts) { p.guard = false; p.cool = false; }
  return { state, effects, lines: [] };
}

function windResolve(state, rows) {
  for (const r of rows) {
    if (r.a.id === 'refrescar') (r.to ?? r.p).cool = true;
    if (r.a.id === 'abrigar' && r.ok) r.p.guard = true;
    if (r.a.id === 'orar') { r.p.prayed = true; if (r.ok) state.limit -= 1; }
  }
  if (state.round >= state.limit) { state.ended = 'sucesso'; state.text = 'A rajada passou.'; }
}

/* ---------- pântano amaldiçoado ---------- */

export const SWAMP = Object.freeze(['', 'Mordida de monstro', 'Brumas traiçoeiras', 'Águas profundas', 'Fumos ácidos', 'Visão aterrorizante', 'Insetos peçonhentos', 'Galhos afiados', 'Nenhum evento']);
/** Do melhor para o pior, para quem escolhe entre dois. */
const SWAMP_RANK = [8, 7, 3, 6, 4, 2, 5, 1];

function swampEvent(state, p, n, effects, lines) {
  lines.push(`${p.name}: ${SWAMP[n].toLowerCase()}.`);
  if (n === 1) effects.push({ uuid: p.uuid, attack: 20, damage: '6d6+10', type: 'corte', label: SWAMP[1] });
  else if (n === 2) { if (p.wins) p.wins -= 1; else effects.push({ uuid: p.uuid, tire: true }); }
  else if (n === 3) effects.push({ uuid: p.uuid, test: 'atle', cd: 20, tire: true, label: SWAMP[3] });
  else if (n === 4) effects.push({ uuids: [p.uuid], hazard: 'cx-fumos' });
  else if (n === 5) { effects.push({ uuids: [p.uuid], hazard: 'cx-visao', cd: 20 + 2 * state.seen }); state.seen += 1; }
  else if (n === 6) effects.push({ uuids: [p.uuid], hazard: 'cx-insetos' });
  else if (n === 7) effects.push({ uuids: [p.uuid], hazard: 'cx-galhos' });
}

function swampBegin(state, d) {
  const effects = [], lines = [];
  for (const p of on(state)) {
    for (let i = 0; i < (p.twice ? 2 : 1); i++) {
      let n = d(8);
      if (p.safe) { const other = d(8); n = SWAMP_RANK.indexOf(other) < SWAMP_RANK.indexOf(n) ? other : n; }
      swampEvent(state, p, n, effects, lines);
    }
    p.twice = false;
    p.safe = false;
  }
  return { state, effects, lines };
}

function swampResolve(state, rows, d, effects, lines) {
  for (const { a, p, to, ok, total, cd } of rows) {
    if (a.id === 'avancar' || a.id === 'guiar') {
      const pair = a.id === 'guiar' && to ? [p, to] : [p];
      if (ok) for (const x of pair) x.wins += 1;
      else if (total <= cd - 5) for (const x of pair) x.twice = true;
      p.guide = false;
    } else if (a.id === 'procurar' && ok) (to ?? p).guide = true;
    else if (a.id === 'oracao' && ok) (to ?? p).safe = true;
    else if (a.id === 'recuar') p.wins = Math.max(0, p.wins - 1);
    else if (a.id === 'corrida') { if (ok) p.wins += 2; swampEvent(state, p, d(8), effects, lines); }
  }
  for (const p of on(state)) if (p.wins >= 5) p.out = 'atravessou';
  if (!on(state).length) { state.ended = 'sucesso'; state.text = 'Todos atravessaram o pântano. Quem estava abalado pelas visões se recupera.'; }
}

/* ---------- cataclismo ---------- */

export const CATACLYSM = Object.freeze(['', 'O vazio da existência', 'Chuva de meteoros', 'Raio fulminante', 'Terremoto', 'Dilúvio', 'Erupção vulcânica', 'Trevas entrópicas', 'Fanáticos penitentes', 'Hoste celestial ou horda demoníaca', 'Reprovação divina']);

function doomBegin(state, d) {
  const n = d(10), effects = [], targets = on(state).filter(p => !p.safe), lines = [`Evento: ${CATACLYSM[n].toLowerCase()}.`];
  const saved = on(state).filter(p => p.safe);
  if (saved.length) lines.push(`Imunes pela oração: ${saved.map(p => p.name).join(', ')}.`);
  if (targets.length) {
    if (n === 1) {
      effects.push({ uuids: uuids(targets), hazard: state.seen ? 'cx-vazio-dano' : 'cx-vazio' });
      if (state.seen) for (const p of targets) effects.push({ uuid: p.uuid, pm: '2d8' });
      state.seen += 1;
    } else if (n === 2) group(effects, 'cx-meteoros', targets, 45);
    else if (n === 3) { const p = targets[d(targets.length) - 1]; lines.push(`O raio cai em ${p.name}.`); group(effects, 'cx-raio', [p], undefined, 'cx-raio-abrigo'); }
    else if (n === 4) group(effects, 'cx-terremoto', targets, 45);
    else if (n === 5) group(effects, 'cx-diluvio', targets, undefined, 'cx-diluvio-abrigo');
    else if (n === 6) lines.push('Quem não se mover 45 m em uma rodada sofre 20d6 de fogo no fim desta e no fim da próxima.');
    else if (n === 7) group(effects, 'cx-trevas', targets, 45);
    else if (n === 8) group(effects, 'cx-fanaticos', targets, undefined, 'cx-fanaticos-abrigo');
    else if (n === 9) {
      for (const p of targets) effects.push({ uuid: p.uuid, attack: 47, damage: '4d12+20', type: 'corte', label: CATACLYSM[9] });
      lines.push('Um inimigo por personagem (Defesa 50, resistências +25, 1 PV), que ataca de novo a cada rodada até cair.');
    } else { for (const p of targets) effects.push({ uuid: p.uuid, half: true }); lines.push('As habilidades benéficas ativas se encerram.'); }
  }
  for (const p of state.parts) { p.guard = false; p.safe = false; }
  return { state, effects, lines };
}

function doomResolve(state, rows, d, effects, lines) {
  for (const { a, p, to, ok, save: first, pass, total } of rows) {
    if (a.id === 'aplacar') { p.guide = false; if (ok) state.pardons += 1; }
    else if (a.id === 'abrigo' && ok) p.guard = true;
    else if (a.id === 'heroismo' && ok) (to ?? p).guard = true;
    else if (a.id === 'perdao' && ok) (to ?? p).safe = true;
    else if (a.id === 'estudar' && ok) (to ?? p).guide = true;
    else if (a.id === 'martirio') {
      const brave = !!first && pass(first.total, first.natural), whole = brave && pass(total);
      effects.push({ uuid: p.uuid, damage: whole ? '12d12' : brave ? '8d12' : '4d12', type: 'perda' });
      lines.push(`${p.name} ${whole ? 'suportou o martírio: um perdão' : 'se encolheu'}.`);
      if (whole) { p.martyr = true; state.pardons += 1; }
    }
  }
  if (state.pardons >= 7) { state.ended = 'sucesso'; state.text = 'Os deuses foram aplacados.'; }
  else if (state.round >= state.limit) { state.ended = 'fim'; state.text = 'O cataclismo passou, sem perdão: devotos perdem os poderes concedidos por uma aventura e 1d4 PM totais para sempre.'; }
}

/* ---------- definições ---------- */

export const DIVINE = Object.freeze({
  vento: Object.freeze({
    label: 'Vento abrasador', nd: 3, book: 'Deuses de Arton p. 316', die: 4, goal: 'Resistir à rajada (1d4+2 rodadas). Oração bem-sucedida tira uma rodada.',
    limit: n => n + 2, begin: windBegin, resolve: windResolve,
    actions: [act('abrigar', 'Abrigar-se', ['sobr'], 20), act('orar', 'Orar por piedade', ['reli'], 25, { once: 'prayed', helped: true, gods: ['allihanna', 'azgher'] }),
      act('ajudar', 'Ajudar em oração', ['*'], 10, { main: 'reli', helps: true }), act('refrescar', 'Refrescar-se ou refrescar alguém', [], 0, { target: 'any' })]
  }),
  pantano: Object.freeze({
    label: 'Pântano amaldiçoado', nd: 5, book: 'Deuses de Arton p. 316', die: 1, goal: 'Cada personagem precisa de 5 avanços. No início da rodada, cada um rola um evento.',
    limit: () => 0, wins: 'avanço', begin: swampBegin, resolve: swampResolve,
    actions: [act('avancar', 'Avançar', ['*'], 20, { main: 'sobr', otherCd: 25, guided: true }), act('guiar', 'Guiar aliado', ['*'], 25, { main: 'sobr', otherCd: 30, guided: true, target: 'near' }),
      act('procurar', 'Procurar caminho', ['inve', 'perc'], 20, { target: 'nearAny' }), act('corrida', 'Corrida desesperada', ['atle'], 20),
      act('oracao', 'Oração de salvaguarda (1 PM)', ['reli'], 20, { pm: 1, target: 'any' }), act('recuar', 'Recuar', [], 0)]
  }),
  cataclismo: Object.freeze({
    label: 'Cataclismo', nd: 17, book: 'Deuses de Arton p. 317', die: 6, goal: 'Juntar 7 perdões antes de o tempo acabar (1d6+3 rodadas).',
    limit: n => n + 3, pardons: true, begin: doomBegin, resolve: doomResolve,
    actions: [act('aplacar', 'Aplacar os deuses (5 PM)', ['*'], 50, { main: '', pm: 5, guided: true, gods: ['*'] }), act('martirio', 'Martírio', ['fort'], 40, { first: 'vont', once: 'martyr' }),
      act('abrigo', 'Procurar abrigo', ['atle', 'furt'], 40), act('heroismo', 'Heroísmo', ['inic', 'perc'], 40, { target: 'any' }),
      act('perdao', 'Orar por perdão (5 PM)', ['reli'], 40, { pm: 5, target: 'any' }), act('estudar', 'Estudar escrituras', ['reli'], 40, { target: 'any' })]
  })
});
