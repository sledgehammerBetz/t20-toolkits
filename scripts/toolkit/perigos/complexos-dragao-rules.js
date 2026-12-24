/**
 * Perigos complexos da Dragão Brasil (#170, #174, #178, #184, #186, #193, #197, #199 e #207) — regras puras no formato de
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

/* ---------- interrogatório ---------- */

function questionResolve(state, rows, d, effects) {
  for (const { p, ok } of rows) {
    if (ok) { state.total += 1; continue; }
    state.fails = (state.fails ?? 0) + 1;
    effects.push({ uuid: p.uuid, pm: '1' });
  }
  if (state.total >= state.need) end(state, 'sucesso', 'O suspeito conta a verdade.');
  else if (state.fails >= 3) end(state, 'falha', 'O suspeito conta a verdade mesmo assim, mas fica hostil ao grupo.');
}

/* ---------- resgate nas chamas ---------- */

const SMOKE = [10, 1];
function fireBegin(state) {
  const effects = on(state).filter(p => p.inside).map(p => { p.smoke = (p.smoke ?? 0) + 1; return { uuid: p.uuid, tests: ['fort'], cd: SMOKE[0] + (p.smoke - 1) * SMOKE[1], label: 'Resistir à fumaça', fail: { set: { skip: true }, damage: '1d6', type: 'perda' } }; });
  return { state, effects, lines: [`Restam ${Math.max(0, state.limit - state.round)} rodadas até o salão cair; ${8 - (state.total ?? 0)} pessoas lá dentro.`] };
}
function fireResolve(state, rows, d, effects, lines) {
  for (const { a, p, ok } of rows) {
    if (a.id === 'apagar' && ok) { state.limit += 1; lines.push('O fogo recuou: mais uma rodada.'); }
    if (a.id === 'procurar') {
      p.inside = true;
      if (ok && (p.carry ?? 0) < 2 && (state.found ?? 0) < 8) { p.carry = (p.carry ?? 0) + 1; state.found = (state.found ?? 0) + 1; lines.push(`${p.name} achou alguém (carrega ${p.carry}).`); }
    }
    if (a.id === 'sair') {
      if (p.carry) { state.total += p.carry; lines.push(`${p.name} tirou ${p.carry} do salão: ${state.total} a salvo.`); }
      Object.assign(p, { inside: false, carry: 0, smoke: 0, heat: 0 });
    }
  }
  for (const p of on(state)) if (p.inside && (p.heat = (p.heat ?? 0) + 1) >= 2) effects.push(hurt(p, '1d6', 'fogo'));
  if (state.total >= 8) { end(state, 'sucesso', 'Todos saíram a tempo.'); return; }
  if (state.round < state.limit) return;
  for (const p of on(state)) if (p.inside) { effects.push({ ...hurt(p, '8d6', 'fogo') }, { uuid: p.uuid, conds: ['emchamas', 'imovel'] }); p.out = 'soterrado'; }
  end(state, state.total ? 'fim' : 'falha', `O salão desabou: ${state.total} de 8 a salvo. Soltar um soterrado pede três sucessos em Força CD 15.`);
}

/* ---------- entreter a bruxa ---------- */

function witchResolve(state, rows, d, effects, lines) {
  for (const { a, p, to, ok } of rows) {
    if (a.id === 'presente') {
      const who = to ?? p;
      if (who.fails) { who.fails -= 1; if (who.pudding) { who.pudding = false; lines.push(`${who.name} volta à forma normal.`); } else effects.push({ uuid: who.uuid, uncond: ['frustrado'] }); }
      continue;
    }
    if (ok) { state.total += 1; continue; }
    p.fails = (p.fails ?? 0) + 1;
    if (p.fails >= 2) { p.pudding = true; lines.push(`${p.name} virou um pudim de ameixa. Um presente desfaz.`); }
    else effects.push({ uuid: p.uuid, conds: ['frustrado'], duracao: '1 dia' });
  }
  if (state.total >= state.need) end(state, 'sucesso', 'A bruxa se divertiu e vai ajudar.');
  else if (state.parts.every(p => p.pudding)) { for (const p of state.parts) effects.push({ uuid: p.uuid, conds: ['esmorecido', 'fatigado'] }); end(state, 'falha', 'Todos viraram pudim e acordam no meio da mata, até dormirem oito horas.'); }
}

/* ---------- cavilan de marujo ---------- */

function cardsResolve(state, rows, d, effects, lines) {
  const aid = rows.filter(r => r.a.id === 'ajudar' && r.ok).length * 2;
  for (const { a, p, total, natural, cd } of rows) {
    if (a.id === 'ajudar') continue;
    if (a.id === 'ofender') { if (p.lost && total >= cd) { p.edge = 2; lines.push(`${p.name} acusou um marujo: +2 no próximo teste.`); } continue; }
    const bet = Math.min(a.id === 'alta' ? 30 : 10, p.coins ?? 50), pot = Math.min(bet * 3, 150 - state.total);
    if (!bet) { lines.push(`${p.name} está sem tibares.`); continue; }
    const win = natural === 20 || (natural !== 1 && total + aid + (p.edge ?? 0) >= cd);
    p.edge = 0;
    p.lost = !win;
    p.coins = (p.coins ?? 50) + (win ? pot : -bet);
    if (win) state.total += pot; else { state.total -= bet; if (a.id === 'trapacear') effects.push(hurt(p, '1d3+2', 'impacto')); }
    lines.push(`${p.name} ${win ? `ganhou T$ ${pot}` : `perdeu T$ ${bet}`} (tem T$ ${p.coins} da aposta).`);
  }
  if (state.total >= 150) end(state, 'sucesso', 'O dinheiro dos piratas acabou: eles voltam ao barco. Acerte os tibares de quem jogou.');
  else if (on(state).every(p => (p.coins ?? 50) <= 0)) end(state, 'falha', 'O grupo ficou sem o dinheiro da aposta.');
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
  interrogatorio: Object.freeze({
    label: 'Interrogar suspeito', nd: 3, book: BOOK(178, 28), need: 3, limit: () => 0, begin: quiet, resolve: questionResolve,
    goal: 'Três sucessos para o suspeito falar. Cada falha custa 1 PM; com três falhas ele fala, mas fica hostil ao grupo.',
    actions: [act('interrogar', 'Interrogar', ['dipl', 'enga', 'inti'], 15)]
  }),
  chamas: Object.freeze({
    label: 'Resgate nas chamas', nd: 2, book: BOOK(174, 32), need: 8, limit: () => 5, begin: fireBegin, resolve: fireResolve,
    goal: 'O prédio cai em cinco rodadas, com oito pessoas dentro. Lá dentro há fumaça (Fortitude CD 10, +1 por teste) e, depois de dois turnos, 1d6 de fogo. Quem estiver dentro na queda sofre 8d6, em chamas e soterrado. Pano molhado no rosto: +2 contra a fumaça.',
    status: p => (p.inside ? `dentro${p.carry ? `, carrega ${p.carry}` : ''}` : 'fora'), can: (a, p) => (a.id === 'apagar' ? !p.inside : a.id === 'sair' ? !!p.inside : true),
    actions: [act('procurar', 'Entrar e procurar alguém', ['perc', 'inve'], 15), act('sair', 'Sair com quem achou', [], 0), act('apagar', 'Apagar o incêndio, de fora', ['des', 'int'], 10)]
  }),
  bruxa: Object.freeze({
    label: 'Entreter a bruxa', nd: 4, book: BOOK(184, 28), need: 5, limit: () => 0, begin: quiet, resolve: witchResolve,
    goal: 'Cinco sucessos do grupo para a bruxa ajudar. Uma falha deixa frustrado; duas transformam em pudim. Um presente de T$ 300 ou mais desfaz uma falha.',
    status: p => (p.pudding ? 'pudim de ameixa' : p.fails ? 'julgado' : ''), can: (a, p) => !p.pudding,
    actions: [act('apresentacao', 'Apresentação', ['atua'], 22), act('brincadeira', 'Brincadeiras', ['joga'], 22), act('quitute', 'Quitutes', ['cozi'], 24), act('outra', 'Outra perícia (uma vez cada)', ['*'], 25, { main: '' }), act('presente', 'Dar um presente (T$ 300)', [], 0, { target: 'any' })]
  }),
  cavilan: Object.freeze({
    label: 'Cavilan de marujo', nd: 2, book: BOOK(186, 39), need: 150, limit: () => 0, begin: quiet, resolve: cardsResolve,
    goal: 'Cada jogador entra com T$ 50 e aposta T$ 10 por rodada, e os piratas cobrem com o triplo. Eles têm T$ 150: acabou o dinheiro, voltam ao barco. O cartão conta os tibares; acerte as fichas no fim.',
    status: p => `T$ ${p.coins ?? 50}`,
    actions: [act('jogada', 'Jogada simples', ['joga'], 16), act('blefe', 'Blefe', ['enga'], 18), act('trapacear', 'Trapacear', ['ladi'], 16), act('ofender', 'Ofender (+2 no próximo, se perdeu antes)', ['inti'], 18), act('alta', 'Jogada simples, apostando T$ 30', ['joga'], 16), act('ajudar', 'Ajudar ou atrapalhar (+2 a quem joga)', ['*'], 20, { main: '' })]
  }),
  banquete: Object.freeze({
    label: 'Influência no banquete', nd: 2, book: BOOK(197, 37), need: 5, limit: () => 3, begin: quiet, resolve: banquetResolve,
    goal: 'Cinco sucessos do grupo em três rodadas para o anfitrião ganhar a simpatia dos convidados. Cada sucesso a mais rende T$ 200.',
    actions: [act('presenca', 'Estabelecer presença', ['inti'], 25), act('performance', 'Performance', ['atua'], 25), act('politicagem', 'Politicagem', ['dipl'], 22), act('prato', 'Preparar prato', ['cozi'], 25),
      act('conduzir', 'Conduzir a conversa (+5 a um colega)', ['enga'], 15, { target: 'any' }), act('protocolos', 'Seguir protocolos (+5 a alguém)', ['nobr'], 15, { target: 'any' })]
  })
});
