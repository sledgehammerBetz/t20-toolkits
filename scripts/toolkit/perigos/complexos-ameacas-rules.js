/**
 * Perigos complexos de Ameaças de Arton (p. 363–367) — regras puras no formato de divinos-rules.js (`begin` e `resolve`),
 * pelo mesmo cartão. O que há de novo aqui:
 * - `sizes`: tamanhos do perigo ({ label, nd, need, limit... }); o escolhido fica em `state.size`;
 * - `need`: sucessos do grupo, em `state.total`; `state.cdUp`: soma à CD de todos os testes; `state.team`: bônus do grupo;
 * - por personagem: `mod` (bônus ou penalidade nos testes da rodada), `skip` (perde a ação), `block` (caminho fechando:
 *   só pode desistir ou correr antes) e o que cada perigo precisar;
 * - efeito { uuid, tests: [perícias], cd, label, fail, fail10 }: teste do personagem. `fail` e `fail10` (falha por 10 ou
 *   mais): { damage, type, pm, conds, set }, em que `set` muda o estado do personagem;
 * - efeitos { uuid, conds, duracao }, { uuid, uncond }, { uuid, money }, { uuid, pm, drained } (quem chega a 0 PM fica
 *   frustrado), { uuid, damage, standing } (só em quem está de pé) e { uuid, damage, part: 0.5 } (metade).
 */
const act = (id, label, tests, cd, extra = {}) => Object.freeze({ id, label, tests: Object.freeze(tests), cd, ...extra });
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };
const RUN = ['atle', 'cava', 'pilo'];
const BOOK = page => `Ameaças de Arton p. ${page}`;

export const THREAT_EVENTS = deep([
  { id: 'cx-livros', label: 'Desmoronamento de livros', damage: '4d6[impacto]', save: { key: 'refl', cd: 25, effect: 'anula' } }
]);

const on = state => state.parts.filter(p => !p.out);
const uuids = list => list.map(p => p.uuid);
const double = r => (r.natural === 20 || r.total >= r.cd + 10 ? 2 : 1);
const end = (state, how, text) => { state.ended = how; state.text = text; };
const hurt = (p, damage, type, extra = {}) => ({ uuid: p.uuid, damage, type, ...extra });
const LOSE5 = { mod: -5 };

/** Ações de quem está com o caminho fechando: resolvidas na hora, antes da ação da rodada. */
export const BLOCK_ACTIONS = Object.freeze([
  act('romper', 'Correr antes do bloqueio', ['atle'], 25, { instant: true }), act('desistir', 'Procurar outro caminho (perde a ação)', [], 0, { instant: true })
]);
export function resolveBlock(state, part, pick, ok) {
  part.block = false;
  if (ok && pick.action === 'romper') return;
  part.skip = true;
  if (pick.action === 'romper') state.later = [...(state.later ?? []), hurt(part, state.id === 'biblioteca' ? '4d6' : '8d6', 'impacto')];
}

const FISSURE = { tests: ['acro', 'atle'], cd: 25, label: 'Fenda no chão' };
const count = (rows, ids) => rows.filter(r => r.ok && ids.includes(r.a.id)).reduce((n, r) => n + (r.a.double ? double(r) : 1), 0);

/* ---------- biblioteca em ruínas ---------- */

function libraryBegin(state, d) {
  const effects = [], lines = [], round = state.round + 1, all = on(state);
  if (round >= 6) {
    for (const p of all) effects.push(hurt(p, '20d6', 'impacto'));
    end(state, 'falha', 'A biblioteca desabou antes de o grupo achar a informação.');
    return { state, effects, lines };
  }
  if (round === 5) { lines.push('A biblioteca entra em colapso.'); for (const p of all) effects.push(hurt(p, '12d6', 'impacto')); }
  const n = d(6);
  if (n <= 3) effects.push({ uuids: uuids(all), hazard: 'cx-livros' });
  else if (n === 4) { lines.push('Pequeno incêndio: Destreza CD 15 para apagar, no lugar da ação.'); state.fire = true; }
  else if (n === 5) for (const p of all) effects.push({ uuid: p.uuid, ...FISSURE, fail: { set: LOSE5 } });
  else { const p = all[d(all.length) - 1]; p.block = true; lines.push(`${p.name}: o caminho está fechando. Corra (Atletismo CD 25) ou procure outro.`); }
  if (state.fire) { state.cdUp = (state.cdUp ?? 0) + 2; lines.push(`Chamas: +${state.cdUp} na CD dos testes.`); }
  return { state, effects, lines };
}

function libraryResolve(state, rows) {
  state.total += count(rows, ['usar', 'esoterica', 'capa', 'palpite']);
  if (rows.some(r => r.a.id === 'apagar' && r.ok)) { state.fire = false; state.cdUp = 0; }
  if (state.total >= state.need) end(state, 'sucesso', 'O grupo achou a informação. Hora de sair.');
}

/* ---------- briga de taverna ---------- */

function brawlBegin(state, d) {
  const effects = [], lines = ['Dano não letal.'];
  for (const p of on(state)) {
    const spared = p.won || (p.hide && d(6) % 2 === 0);
    if (spared) lines.push(`${p.name} não apanhou.`);
    else effects.push(hurt(p, `2d6+4${p.beaten ? `+${p.beaten}d6` : ''}${p.lethal ? `+${p.lethal}d6+${p.lethal * 2}` : ''}`, 'impacto', { standing: true }));
    p.won = false; p.hide = false; p.beaten = 0;
  }
  return { state, effects, lines };
}

function brawlResolve(state, rows, d, effects, lines) {
  for (const { a, p, ok, total, cd, r } of rows) {
    if (a.id === 'brigar' && ok) {
      if (r.value >= 15) { p.won = true; lines.push(`${p.name} nocauteou alguém.`); }
      if (r.value > 0 && r.flag) p.lethal = (p.lethal ?? 0) + 1;
    } else if (a.id === 'apartar' && ok) state.limit -= 1;
    else if (a.id === 'carteiras') { if (ok) effects.push({ uuid: p.uuid, money: '2d8' }); else if (total <= cd - 5) p.beaten = 1; }
    else if (a.id === 'fininho' && ok) p.hide = true;
  }
  if (state.round >= state.limit) end(state, 'sucesso', 'A briga acabou.');
}

/* ---------- ciclone arcano ---------- */

function cycloneResolve(state, rows, d, effects) {
  runners(rows);
  for (const { a, p, ok } of rows) {
    if (a.id === 'bloquear') { p.blocked = true; if (ok) p.wins += 1; }
    if (a.id === 'resistir') { if (ok) p.wins += 1; else p.resisted = true; }
  }
  if (state.round < state.limit) return;
  for (const p of state.parts) {
    if (p.wins >= 5) { p.out = 'escapou ileso'; continue; }
    const centre = p.wins <= 2;
    p.out = centre ? 'no centro do ciclone' : 'na orla do ciclone';
    effects.push(hurt(p, centre ? '16d6' : '8d6', 'essencia'), { uuid: p.uuid, pm: centre ? '4d4' : '2d4' });
  }
  end(state, 'fim', 'O ciclone passou.');
}

/** Correr e carregar outro: os dois avançam. */
function runners(rows) {
  for (const row of rows) {
    if (!row.ok) continue;
    if (row.a.id === 'correr' || row.a.id === 'avancar') row.p.wins += double(row);
    if (row.a.id === 'carregar') { row.p.wins += 1; if (row.to && row.to !== row.p) row.to.wins += 1; }
  }
}

/* ---------- construção em colapso ---------- */

function collapseBegin(state, d) {
  const effects = [], lines = [], all = on(state), n = d(6);
  if (n <= 2) for (const p of all) effects.push({ uuid: p.uuid, tests: ['refl'], cd: 25, label: 'Destroços', fail: { damage: '4d6', type: 'impacto' }, fail10: { damage: '8d6', type: 'impacto' } });
  else if (n <= 4) for (const p of all) effects.push({ uuid: p.uuid, ...FISSURE, fail: { set: LOSE5 }, fail10: { set: { skip: true } } });
  else if (n === 5) { for (const p of all) p.block = true; lines.push('O caminho está fechando. Corra (Atletismo CD 25) ou procure outra rota.'); }
  else for (const p of all) effects.push({ uuid: p.uuid, tests: ['refl'], cd: 30, label: 'Explosão', fail: { damage: '6d6', type: 'fogo', set: LOSE5 }, fail10: { damage: '10d6', type: 'fogo', set: { skip: true } } });
  return { state, effects, lines };
}

function collapseResolve(state, rows, d, effects) {
  runners(rows);
  for (const { a, p, to, ok } of rows) {
    if (a.id === 'procurar' && ok) p.guide = true;
    if (a.id === 'correr') effects.push(hurt(p, '4d6', 'impacto'));
    if (a.id === 'carregar' && !ok) for (const x of new Set([p, to ?? p])) effects.push(hurt(x, '4d6', 'impacto'));
  }
  for (const p of on(state)) if (p.wins >= 5) p.out = 'saiu a tempo';
  if (on(state).length && state.round < state.limit) return;
  for (const p of on(state)) { effects.push(hurt(p, '20d6', 'impacto')); p.out = 'soterrado'; }
  end(state, 'fim', 'A construção desabou.');
}

/* ---------- grama carnívora ---------- */

function grassBegin(state) {
  const effects = [];
  for (const p of on(state)) {
    p.held = p.stuck === 2 ? (p.held ?? 0) + 1 : 0;
    effects.push(hurt(p, `${state.size.dice + p.held}d6`, 'impacto'));
    if (p.stuck !== 2 && !p.spared) effects.push({ uuid: p.uuid, tests: ['refl'], cd: 20 + state.cdUp - (state.team ?? 0), label: 'Grama carnívora', fail: { conds: ['agarrado', 'imovel'], set: { stuck: 2 } } });
    p.spared = false;
  }
  return { state, effects, lines: [] };
}

function grassResolve(state, rows, d, effects) {
  const loose = (p, left) => {
    p.stuck = left;
    effects.push({ uuid: p.uuid, uncond: left ? ['agarrado', 'imovel'] : ['agarrado', 'imovel', 'enredado'] });
    if (left) effects.push({ uuid: p.uuid, conds: ['enredado'] });
  };
  for (const row of rows) {
    const { a, p, to, ok } = row;
    if (!ok) continue;
    if (a.id === 'correr') p.wins += double(row);
    else if (a.id === 'libertar') { const free = double(row) === 2; loose(p, free ? 0 : Math.max(0, p.stuck - 1)); p.spared = free; }
    else if (a.id === 'atacar') { if (to && to !== p && to.stuck) loose(to, 0); else p.wins += 1; }
    else if (a.id === 'analisar') state.team = 2;
  }
  for (const p of on(state)) if (p.wins >= state.need) { p.out = 'saiu da grama'; if (p.stuck) loose(p, 0); }
  if (!on(state).length) end(state, 'sucesso', 'Todos saíram da grama.');
}

/* ---------- inundação de esgoto ---------- */

function floodBegin(state, d) {
  state.cdUp = d(6);
  return { state, effects: [], lines: [`Detritos no caminho: +${state.cdUp} na CD dos testes.`] };
}

function floodResolve(state, rows, d, effects, lines) {
  runners(rows);
  for (const p of on(state).filter(x => x.sunk)) {
    const mine = rows.filter(r => r.p === p), dodge = mine.find(r => r.a.id === 'colisao'), hold = mine.find(r => r.a.id === 'agarrar');
    p.ready = !!dodge?.ok || !!hold?.ok;
    p.breath = (p.breath ?? 0) + 2;
    if (!hold?.ok && !(dodge?.ok && double(dodge) === 2)) effects.push(hurt(p, '4d6', 'impacto', dodge?.ok ? { part: 0.5 } : {}));
    lines.push(`${p.name} prende a respiração: ${p.breath} rodadas de sufocamento.`);
  }
  // A água começa 6 m atrás e anda 6 m no fim de cada rodada.
  state.flood = (state.flood ?? -1) + 1;
  for (const p of on(state)) {
    p.wet = !p.sunk && p.wins === state.flood;
    if (!p.sunk && p.wins < state.flood) { p.sunk = true; lines.push(`${p.name} foi engolfado pelas águas.`); }
  }
  if (state.round >= state.limit) end(state, 'sucesso', 'A inundação perdeu força.');
}

/* ---------- labirinto ---------- */

function mazeResolve(state, rows, d, effects, lines) {
  const plan = rows.filter(r => r.a.id === 'calcular'), guide = rows.find(r => r.a.id.startsWith('guiar'));
  if (plan.some(r => r.ok)) state.plan = 5;
  if (guide) {
    const total = guide.total + (state.plan ?? 0), ok = guide.pass(total);
    if (state.plan) lines.push(`Rota calculada: ${total} no teste de guiar.`);
    state.plan = 0;
    if (ok) state.total += 1;
    guide.ok = ok;
  }
  const cd = 20 + (plan.some(r => !r.ok) ? 5 : 0) - (guide?.a.id === 'guiar-seguro' && guide.ok ? 5 : 0), mind = !!state.size.mind;
  for (const p of on(state)) {
    const safe = rows.some(r => r.p === p && r.a.id === 'proteger') ? 5 : 0;
    effects.push({ uuid: p.uuid, tests: [mind ? 'vont' : 'fort'], cd: cd - safe, label: 'Labirinto', fail: mind ? { pm: '1d4' } : { damage: '2d6', type: 'perda' } });
  }
  state.used = [];
  if (state.total >= state.need) end(state, 'sucesso', mind ? 'O grupo achou a saída.' : 'O grupo achou a saída. Os PV perdidos só se curam a partir de um dia depois.');
}

/* ---------- naufrágio ---------- */

function wreckResolve(state, rows, d, effects, lines) {
  const safe = new Set();
  const climb = p => { p.sea = false; p.sunk = false; p.fails = 0; p.up = 0; p.swam = false; };
  for (const { a, p, to, ok } of rows) if (ok) {
    safe.add(p);
    if ((a.id === 'icar' || a.id === 'carregar') && to) { safe.add(to); if (a.id === 'icar') climb(to); }
  }
  for (const { a, p, ok, total, cd } of rows) {
    if (a.id === 'escalar') { if (ok) climb(p); else p.swam = false; }
    else if (a.id === 'nadar' || a.id === 'carregar') {
      p.swam = ok;
      p.up = ok ? (p.up ?? 0) + 1 : 0;
      if (p.sunk && p.up >= 2) { p.sunk = false; p.fails = 0; lines.push(`${p.name} voltou à superfície.`); }
      if (!ok && a.id === 'nadar' && !p.sunk) { p.fails = (p.fails ?? 0) + 1; if (p.fails >= 2) { p.sunk = true; p.up = 0; lines.push(`${p.name} foi tragado e começa a sufocar.`); } }
    } else if (a.id === 'equilibrar' && !ok && total <= cd - 5) { p.sea = true; p.swam = false; p.fails = 0; lines.push(`${p.name} caiu na água.`); }
  }
  for (const { p } of rows) if (!safe.has(p)) { safe.add(p); effects.push(hurt(p, '3d6', 'impacto')); }
  if (state.round >= state.limit) end(state, 'sucesso', state.parts.some(p => p.sea) ? 'A embarcação afundou e as águas se acalmaram. Ainda há gente na água.' : 'A embarcação afundou e as águas se acalmaram.');
}

/* ---------- pesquisa ---------- */

function researchResolve(state, rows, d, effects) {
  const tries = rows.filter(r => !r.a.helps), fails = tries.filter(r => !r.ok).length;
  for (const r of tries) if (r.a.id === 'sobrenatural') r.p.mystic = true;
  state.total += tries.length - fails;
  state.fails = (state.fails ?? 0) + fails;
  if (fails) for (const p of on(state)) effects.push({ uuid: p.uuid, pm: String(fails), drained: true });
  if (state.total >= state.need) end(state, 'sucesso', 'O grupo encontrou a informação.');
  else if (state.fails >= 4) {
    for (const p of on(state)) effects.push({ uuid: p.uuid, conds: ['frustrado'], duracao: '1 dia' });
    end(state, 'falha', `Quatro falhas: todos frustrados. Amanhã a pesquisa continua com ${state.total} sucesso${state.total === 1 ? '' : 's'}.`);
  }
}

/* ---------- tempestade de areia ---------- */

function sandBegin(state, d) {
  const cd = 20 + d(6), effects = [];
  for (const p of on(state)) {
    if (p.blind) effects.push({ uuid: p.uuid, uncond: ['cego'] });
    p.blind = false;
    const bonus = (p.shelter ? 5 : 0) + (p.next ?? 0);
    p.next = p.after ?? 0;
    p.after = 0;
    effects.push({ uuid: p.uuid, tests: ['fort'], cd: cd - bonus, label: 'Tempestade de areia', fail: { damage: '4d4', type: 'corte', conds: ['cego'], set: { blind: true, mod: -5 } }, fail10: { damage: '4d4', type: 'corte', conds: ['cego'], set: { blind: true, mod: -5, choke: true } } });
  }
  return { state, effects, lines: [`Fortitude CD ${cd} (bônus de abrigo já descontados da CD de cada um).`] };
}

function sandResolve(state, rows, d, effects, lines) {
  for (const { a, p, to, ok } of rows) {
    if (!ok) continue;
    if (a.id === 'proteger') p.next = (p.next ?? 0) + 2;
    else if (a.id === 'cobrir') { p.next = (p.next ?? 0) + 5; p.after = 2; }
    else if (a.id === 'abrigo') p.shelter = true;
    else if (a.id === 'aliado' && to && to !== p) { p.next = (p.next ?? 0) - 5; to.next = (to.next ?? 0) + 5; }
    else if (a.id === 'lavar') { const x = to ?? p; x.blind = false; x.choke = false; effects.push({ uuid: x.uuid, uncond: ['cego'] }); }
    else if (a.id === 'acalmar') state.calm = true;
  }
  for (const p of on(state)) if (p.choke) lines.push(`${p.name} está sufocando até alguém lavar o rosto dele.`);
  if (state.round >= state.limit) {
    for (const p of on(state)) if (p.blind) effects.push({ uuid: p.uuid, uncond: ['cego'] });
    end(state, 'sucesso', 'A tempestade virou um vento fraco.');
  }
}

/* ---------- definições ---------- */

const quiet = state => ({ state, effects: [], lines: [] });
const hasFire = state => !!state.fire;
const NOTICE = (label, cd) => `${label} CD ${cd} para perceber antes: quem passa faz uma ação a mais na primeira rodada.`;

export const THREATS = Object.freeze({
  biblioteca: Object.freeze({
    label: 'Biblioteca em ruínas', nd: 10, book: BOOK(363), need: 6, limit: () => 6, begin: libraryBegin, resolve: libraryResolve,
    goal: 'Seis sucessos do grupo antes de a biblioteca desabar. Na 5ª rodada, 12d6 em todos; na 6ª, 20d6 e acabou.',
    actions: [act('usar', 'Usar biblioteca', ['inve'], 22, { helped: true }), act('esoterica', 'Ajuda esotérica (magia ou deuses)', ['mist', 'reli'], 22, { helped: true }),
      act('capa', 'Julgar pela capa', ['conh'], 22, { helped: true, double: true }), act('palpite', 'Palpite fortuito', ['intu'], 22, { helped: true }),
      act('coordenar', 'Coordenar pesquisa', ['conh'], 10, { helps: true }), act('apagar', 'Apagar as chamas', ['des'], 15, { when: hasFire })]
  }),
  briga: Object.freeze({
    label: 'Briga de taverna', nd: 2, book: BOOK(363), limit: d6 => d6 + 2, begin: brawlBegin, resolve: brawlResolve,
    goal: 'Ficar de pé até o fim (1d6+2 rodadas). Todos apanham no início de cada rodada; quem está com 0 PV, não.',
    actions: [act('brigar', 'Brigar (Defesa 16)', ['luta', 'pont'], 16, { value: 'Dano causado', flag: 'Dano letal' }), act('apartar', 'Apartar', ['dipl', 'inti'], 20),
      act('carteiras', 'Bater carteiras', ['ladi'], 20), act('magia', 'Lançar magia', ['vont'], 15, { value: 'Custo da magia (PM)', valueCd: true }), act('fininho', 'Sair de fininho', ['furt'], 20)]
  }),
  ciclone: Object.freeze({
    label: 'Ciclone arcano', nd: 5, book: BOOK(363), wins: 'sucesso', limit: () => 5, notice: NOTICE('Misticismo', 20), begin: quiet, resolve: cycloneResolve,
    goal: 'Afastar-se em cinco rodadas. Com 5 sucessos, sai ileso; com 3 ou 4, 8d6 e 2d4 PM; com menos, 16d6 e 4d4 PM.',
    actions: [act('correr', 'Correr', RUN, 20, { run: true }), act('carregar', 'Carregar outro', RUN, 25, { run: true, target: 'close' }),
      act('bloquear', 'Bloquear', ['mist'], 15, { once: 'blocked' }), act('resistir', 'Resistir', ['vont'], 20, { once: 'resisted' })]
  }),
  construcao: Object.freeze({
    label: 'Construção em colapso', nd: 8, book: BOOK(364), wins: 'sucesso', limit: () => 7, begin: collapseBegin, resolve: collapseResolve,
    goal: 'Cada personagem precisa de 5 sucessos em sete rodadas. Quem ficar sofre 20d6.',
    actions: [act('avancar', 'Avançar', ['acro', 'refl'], 25, { guided: true }), act('correr', 'Correr (sofre 4d6)', ['atle'], 20, { guided: true }),
      act('carregar', 'Carregar outro', ['atle'], 30, { guided: true, target: 'close' }), act('procurar', 'Procurar caminho', ['perc'], 20)]
  }),
  grama: Object.freeze({
    label: 'Grama carnívora', nd: '3 a 11', book: BOOK(364), wins: 'sucesso', limit: () => 0, notice: NOTICE('Sobrevivência', 20), begin: grassBegin, resolve: grassResolve,
    sizes: deep([{ label: 'Pequena (ND 3)', need: 3, cdUp: 0, dice: 1 }, { label: 'Média (ND 6)', need: 5, cdUp: 5, dice: 2 }, { label: 'Extensa (ND 11)', need: 7, cdUp: 10, dice: 3 }]),
    goal: 'Cada personagem foge com 3, 5 ou 7 sucessos, conforme a área. Todo turno há dano e um teste de Reflexos para não ser agarrado.',
    status: p => (p.stuck === 2 ? 'agarrado' : p.stuck === 1 ? 'enredado' : ''), can: (a, p) => (a.id === 'libertar' ? !!p.stuck : p.stuck !== 2),
    actions: [act('correr', 'Fugir', RUN, 20, { run: true }), act('libertar', 'Libertar-se', ['atle', 'acro'], 20), act('conjurar', 'Conjurar', ['vont'], 20, { value: 'Custo da magia (PM)', valueCd: true }),
      act('atacar', 'Atacar (soltar aliado ou abrir caminho)', ['luta'], 20, { target: 'closeAny' }), act('analisar', 'Analisar', ['sobr'], 20)]
  }),
  esgoto: Object.freeze({
    label: 'Inundação de esgoto', nd: 4, book: BOOK(366), wins: 'avanço', roll: d => d(4) + 4, limit: n => n, notice: NOTICE('Percepção', 20), begin: floodBegin, resolve: floodResolve,
    goal: 'Correr por 1d4+4 rodadas sem ser alcançado. A água começa 6 m atrás e anda 6 m por rodada; cada avanço vale 6 m.',
    status: (p, state) => (p.sunk ? 'engolfado' : p.wet ? 'água pelos joelhos (−2)' : `${(p.wins - (state.flood ?? -1)) * 6} m à frente da água`), can: (a, p) => (a.sunk ? !!p.sunk && (a.id !== 'agarrar' || !!p.ready) : !p.sunk),
    bonus: (a, p) => (p.wet && a.run ? -2 : 0),
    actions: [act('correr', 'Correr', RUN, 20, { run: true }), act('carregar', 'Carregar outro', ['atle'], 25, { run: true, target: 'close' }),
      act('colisao', 'Evitar colisão', ['atle', 'refl'], 20, { sunk: true }), act('agarrar', 'Agarrar-se', ['atle'], 20, { sunk: true })]
  }),
  labirinto: Object.freeze({
    label: 'Labirinto', nd: 6, book: BOOK(366), limit: () => 0, begin: quiet, resolve: mazeResolve, group: { ids: ['guiar', 'guiar-seguro'], label: 'Guiar' },
    sizes: deep([3, 5, 7].flatMap((need, i) => [false, true].map(mind => ({ label: `${['Pequeno', 'Médio', 'Extenso'][i]}${mind ? ', que testa a mente' : ''}`, need, mind })))),
    goal: 'O grupo sai com 3, 5 ou 7 sucessos ao guiar, conforme o tamanho. A cada rodada, Fortitude CD 20 ou perde 2d6 PV (no labirinto da mente, Vontade e 1d4 PM).',
    actions: [act('guiar', 'Guiar', ['sobr'], 25, { helped: true }), act('guiar-seguro', 'Guiar pelo caminho seguro', ['sobr'], 30, { helped: true }), act('ajudar', 'Ajudar o guia', ['*'], 10, { main: '', helps: true }),
      act('calcular', 'Calcular rota', ['conh'], 20), act('proteger', 'Proteger-se (+5 na resistência)', [], 0)]
  }),
  naufragio: Object.freeze({
    label: 'Naufrágio', nd: 7, book: BOOK(367), limit: () => 0, begin: quiet, resolve: wreckResolve,
    sizes: deep([{ label: 'Barco de pesca (3 rodadas)', limit: 3 }, { label: 'Veleiro ou cargueiro (5 rodadas)', limit: 5 }, { label: 'Caravela ou navio de guerra (7 rodadas)', limit: 7 }]),
    goal: 'Resistir até a embarcação afundar. Quem falha sofre 3d6. No equilíbrio, a CD sobe 2 por rodada.',
    status: p => (p.sunk ? 'tragado, sufocando (−5 em Atletismo)' : ''), can: (a, p) => (a.id !== 'escalar' || (!!p.swam && !p.sunk)), bonus: (a, p) => (p.sunk ? -5 : 0),
    actions: [act('equilibrar', 'Equilibrar-se', ['acro'], 20, { perRound: 2 }), act('icar', 'Içar aliado', ['acro'], 25, { perRound: 2, target: 'sea' }), act('nadar', 'Nadar', ['atle'], 20, { sea: true }),
      act('carregar', 'Carregar outro', ['atle'], 25, { sea: true, target: 'sea' }), act('escalar', 'Escalar destroços', ['atle'], 25, { sea: true })]
  }),
  pesquisa: Object.freeze({
    label: 'Pesquisa', nd: 2, book: BOOK(367), need: 6, limit: () => 0, begin: quiet, resolve: researchResolve,
    goal: 'Seis sucessos do grupo antes de quatro falhas. Cada falha tira 1 PM de todos.', sub: state => `falhas: ${state.fails ?? 0} de 4`,
    actions: [act('usar', 'Usar biblioteca', ['inve'], 15, { helped: true }), act('sobrenatural', 'Consultar o sobrenatural', ['mist', 'reli'], 15, { helped: true, once: 'mystic' }),
      act('estudar', 'Estudar textos', ['conh'], 12, { helped: true }), act('ajudar', 'Ajudar', ['*'], 10, { helps: true })]
  }),
  areia: Object.freeze({
    label: 'Tempestade de areia', nd: 5, book: BOOK(367), roll: d => d(4) + d(4) + 1, limit: n => n, notice: NOTICE('Sobrevivência', 20), begin: sandBegin, resolve: sandResolve,
    goal: 'Aguentar 2d4+1 rodadas. No fim de cada uma, role 1d4 por animal do grupo que ninguém acalmou: com 1, ele foge.',
    status: p => [p.blind ? 'cego (−5)' : '', p.choke ? 'sufocando' : '', p.shelter ? 'abrigado' : ''].filter(Boolean).join(', '), sub: state => (state.calm ? 'animal acalmado' : ''),
    actions: [act('proteger', 'Proteger-se', ['acro', 'atle'], 15), act('cobrir', 'Cobrir-se (gasta a capa)', ['sobr'], 15), act('abrigo', 'Procurar abrigo', ['perc', 'sobr'], 25),
      act('aliado', 'Proteger aliado', ['sobr'], 15, { target: 'any' }), act('lavar', 'Lavar o rosto', ['cura'], 15, { target: 'any' }), act('acalmar', 'Acalmar animal', ['ades'], 25)]
  })
});
