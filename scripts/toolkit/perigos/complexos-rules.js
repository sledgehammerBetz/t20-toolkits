/**
 * Perigos complexos — regras puras (JdA p. 319–321). Cada personagem escolhe uma ação por rodada; o perigo conta os
 * sucessos e diz o que acontece. A Jornada pelos ermos é um teste estendido (estendido-actions.js), não está aqui.
 *
 * Estado: { id, round, limit, successes: { [ação]: n }, bonus5: [uuid], ended, text,
 *   wave: CD das ondas da rodada, extra: [uuid] com uma ação a mais na primeira rodada, pending: [testes da rodada],
 *   parts: [{ uuid, name, wins, sea, swim, hidden, out }] }.
 * Efeitos que as regras devolvem para o mestre aplicar: { uuid, damage, type } ou { uuid, cond }.
 *
 * Os perigos de Deuses de Arton têm eventos no início da rodada e ficam em divinos-rules.js (`begin` e `resolve`);
 * os de Ameaças de Arton, em complexos-ameacas-rules.js; os da Dragão Brasil, em complexos-dragao-rules.js.
 */
import { DIVINE } from './divinos-rules.js';
import { MAGAZINE } from './complexos-dragao-rules.js';
import { THREATS, BLOCK_ACTIONS, resolveBlock } from './complexos-ameacas-rules.js';

// `tests`: perícias que servem ('for' = teste de Força; '*' = qualquer uma que o jogador justifique).
const act = (id, label, tests, cd, extra = {}) => Object.freeze({ id, label, tests, cd, ...extra });
const RUN = ['atle', 'cava', 'pilo'];
export const NOTICE = 'Sobrevivência CD 20 para perceber antes: quem passa faz uma ação a mais na primeira rodada.';

export const COMPLEX = Object.freeze({
  avalanche: Object.freeze({
    label: 'Avalanche', nd: 4, goal: 'Escapar da avalanche em cinco rodadas. Com 5 sucessos, sai ileso; com 3 ou 4, 8d6; com menos, 16d6 e soterrado.',
    limit: () => 5, notice: true,
    actions: [act('correr', 'Correr', RUN, 20, { run: true }), act('carregar', 'Carregar outro', RUN, 25, { run: true, target: true }), act('caminho', 'Procurar caminho', ['perc'], 20)]
  }),
  sala: Object.freeze({
    label: 'Sala esmagadora', nd: 9, goal: 'Três sucessos para derrubar a porta ou emperrar o mecanismo. As paredes esmagam na 4ª rodada (10d6) e fecham na 5ª.',
    limit: () => 3,
    actions: [act('porta', 'Derrubar a porta', ['for'], 30, { max: 2 }), act('mecanismo', 'Desabilitar o mecanismo', ['ladi'], 30), act('segurar', 'Segurar as paredes', ['for'], 25)]
  }),
  tempestade: Object.freeze({
    label: 'Tempestade em alto mar', nd: 6, goal: 'Resistir até a tempestade passar (1d6+6 rodadas). Cada sucesso ao navegar tira uma rodada.',
    limit: d6 => d6 + 6, waves: true, notice: true,
    actions: [act('navegar', 'Navegar', ['pilo'], 25, { max: 1 }), act('ajudar', 'Ajudar o piloto', ['*'], 10), act('esconder', 'Esconder-se', [], 0), act('voltar', 'Voltar para o navio', ['atle'], 25, { sea: true })]
  }),
  ...DIVINE,
  ...THREATS,
  ...MAGAZINE
});

export function startComplex(id, parts, { d6 = 1, wave = 0, extra = [], size = 0 } = {}) {
  const def = COMPLEX[id];
  if (!def) throw new Error(`Perigo complexo desconhecido: ${id}.`);
  const s = def.sizes ? def.sizes[size] ?? def.sizes[0] : null;
  return { id, round: 0, limit: s?.limit ?? def.limit(d6), size: s, need: s?.need ?? def.need ?? 0, total: 0, cdUp: s?.cdUp ?? 0, successes: {}, bonus5: [], used: [], seen: 0, pardons: 0, wave, extra: [...extra], pending: [], ended: '', text: '', parts: parts.map(p => ({ uuid: p.uuid, name: p.name, wins: 0, sea: false, swim: 0, hidden: false, out: '' })) };
}

/** Início da rodada dos perigos com eventos (os outros não têm): { state, effects, lines }. */
export function beginRound(prev, d) {
  const def = COMPLEX[prev.id];
  return def.begin && !prev.ended ? def.begin(structuredClone(prev), d) : { state: prev, effects: [], lines: [] };
}

/** CD da ação com a perícia `key`. */
export const actionDC = (a, key) => (a.otherCd && key !== a.main ? a.otherCd : a.cd);
/** Perícias que ainda servem: fora a principal, cada uma só vale uma vez para o grupo todo. */
export const skillFree = (state, a, key) => a.main === undefined || key === a.main || !state.used.includes(`${a.main ? a.main : a.id}:${key}`);

/** Ação pelo id, contando as do caminho bloqueado. */
export const actionOf = (state, id) => COMPLEX[state.id].actions.find(a => a.id === id) ?? BLOCK_ACTIONS.find(a => a.id === id) ?? null;
/** CD nesta rodada. `value`: PM da magia, nas ações em que o custo soma. */
export const roundDC = (state, a, key, value = 0) => actionDC(a, key) + (a.helps ? 0 : (state.cdUp ?? 0) + (a.perRound ?? 0) * state.round + (a.valueCd ? Number(value) || 0 : 0));

/** Ações que `part` pode escolher agora. */
export function choices(state, part) {
  if (part.out || part.skip) return [];
  if (part.block) return [...BLOCK_ACTIONS];
  const def = COMPLEX[state.id];
  return def.actions.filter(a => (!a.when || a.when(state)) && (!def.can || def.can(a, part)) && (part.sea ? a.sea : !a.sea) && !(a.once && part[a.once]));
}

/** Confere os limites por rodada ("no máximo dois personagens"). `picks`: ações já escolhidas. Devolve '' ou o problema. */
export function pickProblem(state, picks) {
  for (const a of COMPLEX[state.id].actions) {
    const n = picks.filter(x => x === a.id).length;
    if (a.max && n > a.max) return `${a.label}: no máximo ${a.max} personagem${a.max === 1 ? '' : 'ns'} por rodada.`;
  }
  const g = COMPLEX[state.id].group;
  if (g && picks.filter(x => g.ids.includes(x)).length > 1) return `${g.label}: no máximo 1 personagem por rodada.`;
  return '';
}

/** Quantas ações `uuid` faz nesta rodada. */
export const actionsOf = (state, uuid) => (state.round === 0 && state.extra.includes(uuid) ? 2 : 1);

/** Anota um teste da rodada: { uuid, action, target?, total, natural, save? }. */
export function addPick(state, pick) {
  if (state.ended) throw new Error('Este perigo já acabou.');
  const part = state.parts.find(p => p.uuid === pick.uuid);
  if (!part) throw new Error('Esse personagem não está neste perigo.');
  if (!part.block && state.pending.filter(r => r.uuid === pick.uuid).length >= actionsOf(state, pick.uuid)) throw new Error(`${part.name} já agiu nesta rodada.`);
  if (!choices(state, part).some(a => a.id === pick.action)) throw new Error(`${part.name} não pode fazer essa ação agora.`);
  if (part.block) {
    const next = structuredClone(state), ok = passes(pick.total, roundDC(state, actionOf(state, pick.action)), pick.natural);
    resolveBlock(next, next.parts.find(p => p.uuid === pick.uuid), pick, ok);
    return next;
  }
  const pending = [...state.pending, pick];
  const problem = pickProblem(state, pending.map(r => r.action));
  if (problem) throw new Error(problem);
  const a = COMPLEX[state.id].actions.find(x => x.id === pick.action);
  if (a.main === undefined || !pick.key || pick.key === a.main) return { ...state, pending };
  if (!skillFree(state, a, pick.key)) throw new Error('Essa perícia já foi usada neste perigo.');
  return { ...state, pending, used: [...state.used, `${a.main ? a.main : a.id}:${pick.key}`] };
}

/** Bônus de quem ajuda: +1 com CD 10 e +1 a cada 10 pontos acima (JdA p. 221). */
export const helpBonus = total => (total >= 10 ? 1 + Math.floor((total - 10) / 10) : 0);

/** 20 natural passa e 1 natural falha (JdA p. 221). */
export const passes = (total, cd, natural) => (natural === 20 ? true : natural === 1 ? false : total >= cd);

const add = (state, id, n = 1) => { state.successes[id] = (state.successes[id] ?? 0) + n; };

/**
 * Resolve a rodada com os testes anotados. Quem não rolou não age (e, na tempestade, não enfrenta a onda: o mestre
 * decide). `wave`: CD das ondas da próxima rodada; `d(n)`: dado de n lados, para os eventos. Devolve { state, effects, lines }.
 */
export function resolveRound(prev, wave = 0, d = () => 1) {
  if (prev.ended) throw new Error('Este perigo já acabou.');
  const state = structuredClone(prev);
  const results = prev.pending;
  state.pending = [];
  state.wave = wave;
  state.round += 1;
  const def = COMPLEX[state.id], effects = [], lines = [];
  const who = uuid => state.parts.find(p => p.uuid === uuid);
  const done = (text, how = 'sucesso') => { state.ended = how; state.text = text; };

  if (def.resolve) {
    const rows = [], aid = results.reduce((n, r) => n + (def.actions.find(a => a.id === r.action)?.helps ? helpBonus(r.total) : 0), 0);
    for (const r of results) {
      const p = who(r.uuid), a = def.actions.find(x => x.id === r.action);
      if (!p || p.out || !a) continue;
      const to = r.target ? who(r.target) ?? null : null, cd = roundDC(prev, a, r.key, r.value);
      const total = r.total + (a.guided && p.guide ? 5 : 0) + (a.helped ? aid : 0) + (a.helps ? 0 : (p.mod ?? 0) + (state.team ?? 0) + (def.bonus?.(a, p) ?? 0));
      const ok = !a.tests.length || passes(total, cd, r.natural);
      if (a.tests.length && !a.helps && !a.first) lines.push(`${p.name}, ${a.label.toLowerCase()}: ${total} contra CD ${cd}, ${ok ? 'sucesso' : 'falha'}.`);
      rows.push({ a, p, to, r, natural: r.natural, cd, total, ok, save: r.save ?? null, pass: (n, natural = r.natural) => passes(n, cd, natural) });
    }
    effects.push(...(state.later ?? []));
    state.later = [];
    for (const p of state.parts) { p.mod = 0; p.skip = false; p.block = false; }
    def.resolve(state, rows, d, effects, lines);
    return { state, effects, lines };
  }

  // Ondas: no início do turno, antes da ação da rodada. Escondido enfrenta CD 20 e não cai no mar.
  if (def.waves) for (const p of state.parts.filter(x => !x.out)) {
    const mine = results.filter(r => r.uuid === p.uuid);
    p.hidden = mine.some(r => r.action === 'esconder');
    const save = mine.find(r => r.save)?.save;
    const cd = p.hidden ? 20 : prev.wave;
    if (!p.sea && (!save || passes(save.total, cd, save.natural))) continue;
    lines.push(`${p.name}: ${p.sea ? 'no mar' : `Reflexos ${save.total} contra CD ${cd}`}, atingido pela onda.`);
    effects.push({ uuid: p.uuid, damage: '4d6', type: 'impacto' });
    if (!p.sea && !p.hidden && save.total <= cd - 10) { p.sea = true; p.swim = 0; lines.push(`${p.name} caiu no mar.`); }
  }

  const help = results.filter(r => r.action === 'ajudar' && who(r.uuid) && !who(r.uuid).sea).reduce((n, r) => n + helpBonus(r.total), 0);
  for (const r of results) {
    const p = who(r.uuid), a = def.actions.find(x => x.id === r.action);
    if (!p || p.out || !a?.tests.length || a.id === 'ajudar') continue;
    if (a.sea !== undefined ? !p.sea : p.sea) continue;
    // Caminho já achado: +5 para correr e carregar.
    const total = r.total + (a.id === 'navegar' ? help : 0) + (a.run && state.bonus5.includes(p.uuid) ? 5 : 0);
    const ok = passes(total, a.cd, r.natural);
    lines.push(`${p.name}, ${a.label.toLowerCase()}: ${total} contra CD ${a.cd}, ${ok ? 'sucesso' : 'falha'}.`);
    if (a.id === 'voltar') {
      if (ok) { p.swim += 1; if (p.swim >= 2) { p.sea = false; p.swim = 0; lines.push(`${p.name} voltou ao navio.`); } }
      else if (total <= a.cd - 5) lines.push(`${p.name} afundou (veja Atletismo).`);
      continue;
    }
    if (!ok) continue;
    if (a.id === 'caminho') { if (!state.bonus5.includes(p.uuid)) state.bonus5.push(p.uuid); }
    else if (a.id === 'correr') p.wins += r.natural === 20 || total >= a.cd + 10 ? 2 : 1;
    else if (a.id === 'carregar') {
      const other = who(r.target);
      if (other && other !== p && Math.abs(other.wins - p.wins) <= 1) other.wins += 1;
      p.wins += 1;
    } else {
      add(state, a.id);
      if (a.id === 'navegar') state.limit -= 1;
      if (a.id === 'segurar' && state.successes.segurar % 2 === 0) { state.limit += 1; lines.push('As paredes seguraram: mais uma rodada.'); }
    }
  }

  if (state.id === 'avalanche' && state.round >= state.limit) {
    for (const p of state.parts) {
      if (p.wins >= 5) p.out = 'escapou ileso';
      else {
        const buried = p.wins <= 2;
        p.out = buried ? 'soterrado' : 'na zona de deslizamento';
        effects.push({ uuid: p.uuid, damage: buried ? '16d6' : '8d6', type: 'impacto' });
        if (buried) effects.push({ uuid: p.uuid, cond: 'imovel' });
      }
    }
    done(state.parts.some(p => p.out === 'soterrado') ? 'A avalanche passou. Soterrados sofrem 1d6 no início de cada turno; soltar-se ou soltar alguém exige Força CD 25.' : 'A avalanche passou.', 'fim');
  } else if (state.id === 'sala') {
    if ((state.successes.porta ?? 0) >= 3) done('A porta caiu: o grupo pode sair.');
    else if ((state.successes.mecanismo ?? 0) >= 3) done('As paredes emperraram: dá para derrubar a porta com calma.');
    // `limit` rodadas para agir; na seguinte esmaga, na outra fecha.
    else if (state.round === state.limit) for (const p of state.parts) effects.push({ uuid: p.uuid, damage: '10d6', type: 'impacto' });
    else if (state.round > state.limit) { for (const p of state.parts) p.out = 'esmagado'; done('A sala se fechou: quem ainda estava dentro morreu.', 'falha'); }
  } else if (def.waves && state.round >= state.limit) {
    done(state.parts.some(p => p.sea) ? 'A tempestade passou. Ainda há gente no mar.' : 'A tempestade passou.');
  }
  return { state, effects, lines };
}
