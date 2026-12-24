/**
 * Perigos complexos da Dragão Brasil (#170, #193, #197, #199 e #207) — regras puras no formato de
 * complexos-ameacas-rules.js, pelo mesmo cartão. Por personagem: `esc` (bônus guardado para o próximo teste de escapar)
 * e `aid` (motivação acumulada para quem exorciza).
 */
const act = (id, label, tests, cd, extra = {}) => Object.freeze({ id, label, tests: Object.freeze(tests), cd, ...extra });
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };
const on = state => state.parts.filter(p => !p.out);
const end = (state, how, text) => { state.ended = how; state.text = text; };
const hurt = (p, damage, type) => ({ uuid: p.uuid, damage, type });
const quiet = state => ({ state, effects: [], lines: [] });
const double = r => (r.natural === 20 || r.total >= r.cd + 10 ? 2 : 1);
/** Ajudar: +1 com CD 10 e +1 a cada 10 pontos acima (JdA p. 221). */
const aidOf = total => (total >= 10 ? 1 + Math.floor((total - 10) / 10) : 0);

/* ---------- ponte sob flechas ---------- */

function bridgeResolve(state, rows, d, effects) {
  const cover = rows.filter(r => r.a.id === 'disparo').reduce((n, r) => n + aidOf(r.total), 0), careful = new Set();
  for (const row of rows) {
    if (row.a.id === 'defensiva') careful.add(row.p.uuid);
    if (!row.ok) continue;
    if (row.a.id === 'correr') row.p.wins += double(row);
    if (row.a.id === 'defensiva') row.p.wins += 1;
    if (row.a.id === 'carregar') { row.p.wins += 1; if (row.to && row.to !== row.p) row.to.wins += 1; }
  }
  for (const p of on(state)) if (p.wins >= 5) p.out = 'atravessou';
  // Defesa a mais de quem corre com cuidado e do disparo supressivo: sai do ataque dos arqueiros, dá na mesma.
  for (const p of on(state)) effects.push({ uuid: p.uuid, attack: 16 - cover - (careful.has(p.uuid) ? 5 : 0), label: 'Flechas', damage: '2d6+5', damage10: '4d6+10', type: 'perfuracao' });
  if (!on(state).length) end(state, 'sucesso', 'Todos atravessaram a ponte.');
}

/* ---------- despistar perseguidores ---------- */

function chaseResolve(state, rows, d, effects, lines) {
  const safe = new Set();
  for (const { a, p, ok } of rows) {
    if (ok) safe.add(p.uuid);
    if (a.id !== 'escapar') continue;
    p.esc = 0;
    if (ok) p.wins += 1;
  }
  for (const { a, p, ok } of rows) {
    if (!ok) continue;
    if (a.id === 'disparar' || a.id === 'magia') p.esc = 5;
    if (a.id === 'obstaculo' || a.id === 'derrubar') for (const x of on(state)) if (x !== p) x.esc = 5;
  }
  for (const p of on(state)) if (!safe.has(p.uuid)) effects.push(hurt(p, '2d6', 'perfuracao'));
  for (const p of on(state)) if (p.wins >= 3) { p.out = 'escapou'; lines.push(`${p.name} despistou os perseguidores.`); }
  if (!on(state).length) end(state, 'sucesso', 'O grupo despistou os perseguidores.');
  else if (state.round >= state.limit) {
    for (const p of on(state)) p.out = 'alcançado';
    end(state, 'falha', 'Quem ficou foi alcançado: começa o combate, com dois perseguidores por personagem alcançado. Os outros podem voltar para ajudar.');
  }
}

/* ---------- exorcismo ---------- */

const exorcismBegin = state => ({
  state, lines: ['Quem já estava abalado fica apavorado; quem já estava apavorado foge e só volta no amanhecer seguinte.'],
  effects: on(state).map(p => ({ uuid: p.uuid, tests: ['vont'], cd: 20, label: 'Resistir aos fantasmas', fail: { conds: ['abalado'] } }))
});
function exorcismResolve(state, rows, d, effects, lines) {
  const aid = rows.filter(r => r.a.id === 'motivar').reduce((n, r) => n + aidOf(r.total), 0);
  for (const p of state.parts) p.aid = (p.aid ?? 0) + aid;
  state.total += rows.filter(r => r.a.id === 'exorcizar' && r.ok).length;
  const guards = new Map(rows.filter(r => r.a.id === 'interpor' && r.ok && r.to && r.to !== r.p).map(r => [r.to.uuid, r.p]));
  for (const p of on(state)) {
    const guard = guards.get(p.uuid);
    if (guard) lines.push(`${guard.name} sofre o dano no lugar de ${p.name}.`);
    effects.push(hurt(guard ?? p, '2d6', 'trevas'));
  }
  if (state.total >= state.need) end(state, 'sucesso', 'O ritual terminou: as almas foram para os mundos dos deuses.');
}

/* ---------- influência no banquete ---------- */

function banquetResolve(state, rows) {
  for (const { a, p, to, ok } of rows) {
    if (!ok) continue;
    if (a.id === 'conduzir' || a.id === 'protocolos') (to ?? p).mod = 5;
    else state.total += 1;
  }
  if (state.round < state.limit) return;
  const extra = state.total - state.need;
  if (extra >= 0) end(state, 'sucesso', `O anfitrião ganhou a simpatia dos convidados${extra ? `, e ${extra} sucesso${extra > 1 ? 's' : ''} a mais: T$ ${extra * 200} em presentes` : ''}.`);
  else end(state, 'falha', 'A noite passou e os convidados não se convenceram.');
}

/* ---------- capangas ---------- */

function minionResolve(state, rows, d, effects, lines) {
  for (const { p, ok, total, cd } of rows) {
    if (ok) { state.total += 1; continue; }
    effects.push(hurt(p, '2d6+2', 'corte'));
    if (total <= cd - 10) effects.push(hurt(p, '2d6', 'trevas'));
  }
  const need = 3 * state.parts.length;
  if (state.total >= need) { end(state, 'sucesso', 'Os capangas caíram.'); return; }
  lines.push(`Capangas: ${state.total} de ${need} sucessos.`);
  if (state.round % 4 === 0) for (const p of on(state)) effects.push({ uuid: p.uuid, tire: true });
}

const BOOK = (n, page) => `Dragão Brasil ${n} p. ${page}`;
export const MAGAZINE = Object.freeze({
  capangas: Object.freeze({
    label: 'Luta contra capangas', nd: 'qualquer', book: BOOK(170, 23), limit: () => 0, begin: quiet, resolve: minionResolve,
    sizes: deep([15, 20, 25, 30, 35].map((def, i) => ({ label: `Defesa ${def}`, cdUp: i * 5 }))),
    goal: 'Três sucessos por personagem, somados pelo grupo. Quem falha sofre 2d6+2 (mais 2d6 de trevas se falhar por 10 ou mais) e, a cada quatro rodadas, todos se cansam. Magias e poderes: o bônus vale normalmente; os que atacam muitos capangas, o mestre decide.',
    actions: [act('lutar', 'Combater (Luta)', ['luta'], 15), act('atirar', 'Combater (Pontaria)', ['pont'], 15), act('outra', 'Combater com outra perícia (uma vez cada)', ['*'], 15, { main: '' })]
  }),
  ponte: Object.freeze({
    label: 'Ponte sob flechas', nd: 3, book: BOOK(207, '76–77'), wins: 'sucesso', limit: () => 0, begin: quiet, resolve: bridgeResolve,
    goal: 'Cada personagem atravessa com 5 sucessos. No fim da rodada, os arqueiros atacam quem está na ponte (+16, 2d6+5; o dobro se acertar por 10 ou mais).',
    actions: [act('correr', 'Correr', ['atle', 'cava', 'pilo'], 20, { run: true }), act('carregar', 'Carregar outro', ['atle'], 25, { run: true, target: 'close' }),
      act('defensiva', 'Corrida defensiva (+5 na Defesa)', ['atle'], 25, { run: true }), act('disparo', 'Disparo supressivo', ['pont'], 10, { helps: true })]
  }),
  fuga: Object.freeze({
    label: 'Despistar perseguidores', nd: 2, book: BOOK(199, 38), wins: 'sucesso', limit: () => 5, begin: quiet, resolve: chaseResolve,
    goal: 'Cada personagem escapa com 3 sucessos em cinco rodadas. Quem não tiver nenhum sucesso na rodada sofre 2d6. Dá para falhar de propósito e sofrer 4d6 no lugar de um companheiro.',
    status: p => (p.esc ? '+5 no próximo teste de escapar' : ''), bonus: (a, p) => (a.id === 'escapar' ? p.esc ?? 0 : 0),
    actions: [act('escapar', 'Escapar', ['acro', 'atle'], 20), act('obstaculo', 'Criar obstáculos (+5 aos outros)', ['ladi', 'sobr'], 20), act('derrubar', 'Derrubar caixas (+5 aos outros)', ['for'], 10),
      act('disparar', 'Disparar de volta (+5 para si)', ['pont'], 13), act('magia', 'Lançar magia (+5 para si)', ['mist'], 20, { value: 'Custo da magia (PM)', valueCd: true })]
  }),
  exorcismo: Object.freeze({
    label: 'Exorcismo', nd: 2, book: BOOK(193, 42), need: 5, limit: () => 0, begin: exorcismBegin, resolve: exorcismResolve, group: { ids: ['exorcizar'], label: 'Exorcizar' },
    goal: 'Cinco sucessos ao exorcizar, um personagem por rodada. No início de cada rodada, Vontade CD 20 contra o medo; no fim, 2d6 de trevas em todos.',
    bonus: (a, p) => (a.id === 'exorcizar' ? p.aid ?? 0 : 0), status: p => (p.aid ? `motivação +${p.aid}` : ''),
    actions: [act('exorcizar', 'Exorcizar', ['reli'], 16, { helped: true }), act('interpor', 'Interpor-se', ['vont'], 16, { target: 'any' }), act('motivar', 'Motivar', ['*'], 10, { helps: true })]
  }),
  banquete: Object.freeze({
    label: 'Influência no banquete', nd: 2, book: BOOK(197, 37), need: 5, limit: () => 3, begin: quiet, resolve: banquetResolve,
    goal: 'Cinco sucessos do grupo em três rodadas para o anfitrião ganhar a simpatia dos convidados. Cada sucesso a mais rende T$ 200.',
    actions: [act('presenca', 'Estabelecer presença', ['inti'], 25), act('performance', 'Performance', ['atua'], 25), act('politicagem', 'Politicagem', ['dipl'], 22), act('prato', 'Preparar prato', ['cozi'], 25),
      act('conduzir', 'Conduzir a conversa (+5 a um colega)', ['enga'], 15, { target: 'any' }), act('protocolos', 'Seguir protocolos (+5 a alguém)', ['nobr'], 15, { target: 'any' })]
  })
});
