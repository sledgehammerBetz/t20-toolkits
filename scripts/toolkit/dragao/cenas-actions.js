/** Arena, Wyrt, combate naval, acampamento, testes úteis, zonas, alinhamento e montaria na mesa (regras em cenas-rules.js). */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { clock } from '../core/events.js';
import { canAfford, formatTC, pay, toTC } from '../core/wallet.js';
import { applyCondition, applyTimedEffect, removeCondition } from '../condicoes/condicoes-actions.js';
import { distance } from '../poderes/reacoes.js';
import { rollSkill } from '../poderes/efeitos-actions.js';
import { speedOf } from '../perigos/perigos-actions.js';
import { postCard } from '../ui/chat.js';
import { registerActionCard, startActionCard, bodyRows } from '../mestre/cartao-acoes.js';
import { actorsOf, askForm, fieldTable, note, numberField, registerTool, requireGM, selectField, textField } from '../mestre/ferramentas-actions.js';
import {
  ARENA, CAMP, CAMP_COST, CAMP_DC, DEEDS, DURTRAS, MOUNT, NAVAL, WYRT, alignCode, alignStep, arenaFall, arenaRound, campSteps, canFinish, cardName, cardUse, dragonLeather, drawCards,
  hitShip, mountDC, mountDay, mountNeed, mountState, newArena, normalizeAlign, shipState, wyrtDeck, wyrtOrder, zoneOf, zoneRange, zoneSpeed
} from './cenas-rules.js';

const log = error => console.error('[T20 Toolkit] Cenas:', error);
const change = ([key, value]) => ({ key, mode: 2, value: String(value), priority: null });
const total = async formula => (await new Roll(formula).evaluate()).total;
const find = (state, uuid) => state.parts.find(p => p.uuid === uuid);
const doc = async uuid => { const d = await fromUuid(uuid); return d?.documentName === 'Actor' ? d : d?.actor ?? null; };
const alive = state => state.parts.filter(p => !p.out);
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
export const SKILLS = Object.freeze({ acro: 'Acrobacia', ades: 'Adestramento', atle: 'Atletismo', atua: 'Atuação', cava: 'Cavalgar', conh: 'Conhecimento', cura: 'Cura', dipl: 'Diplomacia', enga: 'Enganação', fort: 'Fortitude', furt: 'Furtividade', guer: 'Guerra', inic: 'Iniciativa', inti: 'Intimidação', intu: 'Intuição', inve: 'Investigação', joga: 'Jogatina', ladi: 'Ladinagem', luta: 'Luta', mist: 'Misticismo', nobr: 'Nobreza', ofic: 'Ofício', perc: 'Percepção', pilo: 'Pilotagem', pont: 'Pontaria', refl: 'Reflexos', reli: 'Religião', sobr: 'Sobrevivência', vont: 'Vontade' });

/* ---------- arena ---------- */

async function rise({ uuid, part }) {
  const actor = await doc(uuid);
  if (!actor) return;
  await actor.update({ 'system.attributes.pv.value': Math.max(1, Math.floor((Number(actor.system.attributes.pv.max) || 0) / part)) });
  await removeCondition(actor, 'atordoado', { motivo: 'Arena' });
  for (const id of ['inconsciente', 'sangrando']) if (actor.statuses?.has?.(id)) await removeCondition(actor, id, { motivo: 'Arena' });
}

export async function startArena(uuids) {
  const actors = await actorsOf(uuids, { min: 2 });
  for (const a of actors) { const pm = a.system.attributes.pm; await a.update({ 'system.attributes.pm.value': Math.min(Number(pm.value) || 0, Math.floor((Number(pm.max) || 0) / 2)) }); }
  return startActionCard('arena', 'Luta na arena', newArena(actors.map(a => ({ uuid: a.uuid, name: a.name }))));
}

registerActionCard('arena', {
  body: s => `<p class="t20tk-chat-sub">${escapeHtml(`Rodada ${s.round} · ${ARENA.book}`)}</p>${bodyRows(s.parts.map(p => [p.name, p.out || [`${p.pt} PT`, p.quedas ? `${p.quedas} queda${p.quedas > 1 ? 's' : ''}` : '', p.volta ? 'atordoado' : '', p.torcida !== null ? `torcida ${p.torcida}` : ''].filter(Boolean).join(' · ')]))}`,
  buttons: s => [
    { id: 'firula', label: `Firula (+${ARENA.firula} PM)` }, { id: 'torcida', label: 'Chamar a torcida', skills: ['atua', 'atle'] },
    { id: 'final', label: `Finalizar (${ARENA.finisher} PT)`, pick: (st, actor) => alive(st).filter(p => canFinish(find(st, actor.uuid), p)).map(p => [p.uuid, p.name]) },
    { id: 'feriu', label: 'Feriu alguém (+2 na torcida)' },
    { id: 'queda', label: 'Alguém caiu', gm: true, pick: st => alive(st).filter(p => !p.volta).flatMap(v => [[v.uuid, `${v.name}, sem ponto para ninguém`], ...alive(st).filter(k => k !== v).map(k => [`${v.uuid}|${k.uuid}`, `${v.name}, por ${k.name}`])]) },
    { id: 'rodada', label: 'Fechar a rodada', gm: true }, { id: 'fim', label: 'Encerrar', gm: true }
  ],
  async act(s, { id, actor, uuid, total: n, pick }) {
    const p = find(s, uuid);
    if (id === 'fim') return { state: { ...s, ended: 'Luta encerrada.' } };
    if (id === 'rodada') { const r = arenaRound(s); for (const u of r.up) await rise(u); return r; }
    if (id === 'queda') {
      const [victim, by] = String(pick).split('|'), r = arenaFall(s, victim, by), v = await doc(victim);
      for (const c of ['inconsciente', 'sangrando']) if (v?.statuses?.has?.(c)) await removeCondition(v, c, { motivo: 'Arena' });
      if (v) await applyCondition(v, r.out ? 'inconsciente' : 'atordoado', { duracao: 'permanente', ignorarImunidade: true });
      return r;
    }
    if (!p || p.out) throw new Error('Só quem ainda está na luta.');
    if (id === 'torcida') { p.torcida = n + (p.feriu ? 2 : 0); return { state: s, lines: [`${p.name} chamou a torcida: ${p.torcida}.`] }; }
    if (p.volta) throw new Error(`${p.name} está atordoado: só pode chamar a torcida.`);
    if (id === 'feriu') { p.feriu = !p.feriu; return { state: s, lines: [`${p.name} ${p.feriu ? 'feriu alguém nesta rodada' : 'não feriu ninguém'}.`] }; }
    if (id === 'firula') { const pm = await total(ARENA.firula); await actor.spendMana(pm, 0, true); return { state: s, lines: [`${p.name} fez uma firula (ação padrão): +${pm} PM.`] }; }
    const foe = await doc(pick), t = find(s, pick), pv = foe?.system?.attributes?.pv;
    if (!canFinish(p, t)) throw new Error(`Finalizar custa ${ARENA.finisher} PT.`);
    if ((Number(pv?.value) || 0) > (Number(pv?.max) || 0) / 4) throw new Error(`${foe.name} ainda tem mais de 1/4 dos PV.`);
    p.pt -= ARENA.finisher;
    const level = a => actorLevel(a) || Number(a?.system?.attributes?.nd) || 0, a = await total(`1d20 + ${level(actor)}`), b = await total(`1d20 + ${level(foe)}`);
    if (a > b) { t.out = 'finalizado'; const left = alive(s); if (left.length === 1) s.ended = `${left[0].name} venceu na arena.`; }
    return { state: s, lines: [`Finalização de ${p.name} (ação completa): ${a} contra ${b}. ${a > b ? `${t.name} foi finalizado` : `${t.name} resistiu`}.`] };
  }
});

/* ---------- Wyrt Dimensional ---------- */

export async function startWyrt(uuids) {
  const actors = await actorsOf(uuids, { min: 1 });
  return startActionCard('wyrt', 'Wyrt Dimensional', { round: 1, deck: wyrtDeck(), hands: {}, bought: {}, parts: actors.map(a => ({ uuid: a.uuid, name: a.name })), boss: [] });
}
registerActionCard('wyrt', {
  body: s => {
    const order = wyrtOrder({ ...s.hands, boss: s.boss }).map(([id, v]) => [id === 'boss' ? 'Rà' : find(s, id)?.name ?? '?', v]);
    const mine = s.parts.filter(p => (globalThis.fromUuidSync?.(p.uuid)?.isOwner ?? false) && (s.hands[p.uuid] ?? []).length);
    return `<p class="t20tk-chat-sub">Rodada ${s.round} · ${WYRT.book}</p>${bodyRows([['Ordem', order.map(([n, v]) => `${n} (${v})`).join(', ') || 'ninguém comprou ainda'], ['Cartas na mão', s.parts.map(p => `${p.name} ${(s.hands[p.uuid] ?? []).length}`).join(', ')], ...mine.map(p => [`Mão de ${p.name}`, s.hands[p.uuid].map(c => `${cardName(c)} (${cardUse(c)})`).join('; ')]), ...(game.user?.isGM && s.boss.length ? [['Mão de Rà', s.boss.map(c => `${cardName(c)} (${cardUse(c)})`).join('; ')]] : [])])}`;
  },
  buttons: s => [
    { id: 'comprar', label: 'Comprar', pick: (st, a) => Array.from({ length: Math.max(0, WYRT.player - (st.bought[a.uuid] ?? 0)) }, (_, i) => [WYRT.player - (st.bought[a.uuid] ?? 0) - i, `${WYRT.player - (st.bought[a.uuid] ?? 0) - i} carta(s)`]) },
    { id: 'usar', label: 'Usar carta', pick: (st, a) => (st.hands[a.uuid] ?? []).map((c, i) => [i, `${cardName(c)}: ${cardUse(c)}`]) },
    ...(s.boss.length ? [{ id: 'ra', label: 'Rà usa carta', gm: true, pick: st => st.boss.map((c, i) => [i, `${cardName(c)}: ${cardUse(c)}`]) }] : [{ id: 'raCompra', label: `Rà compra ${WYRT.boss}`, gm: true }]),
    { id: 'rodada', label: 'Próxima rodada', gm: true }, { id: 'fim', label: 'Encerrar', gm: true }
  ],
  async act(s, { id, uuid, pick }) {
    const p = find(s, uuid);
    if (id === 'fim') return { state: { ...s, ended: 'O jogo acabou.' } };
    if (id === 'rodada') return { state: { ...s, round: s.round + 1, hands: {}, bought: {}, boss: [] }, lines: [`Rodada ${s.round + 1}: todas as cartas foram descartadas.`] };
    if (id === 'raCompra') { const r = drawCards(s.deck, WYRT.boss, () => CONFIG.Dice.randomUniform()); return { state: { ...s, deck: r.deck, boss: r.cards }, lines: [`Rà comprou ${WYRT.boss} cartas.`] }; }
    if (id === 'ra') { const [c] = s.boss.splice(Number(pick), 1); return { state: s, lines: [`Rà jogou ${cardName(c)}: ${cardUse(c)}.`] }; }
    if (!p) throw new Error('Esse personagem não está no jogo.');
    if (id === 'comprar') {
      const n = Math.min(WYRT.player - (s.bought[uuid] ?? 0), Math.max(1, Number(pick) || 1));
      if (n < 1) throw new Error('Já comprou as cartas desta rodada.');
      const r = drawCards(s.deck, n, () => CONFIG.Dice.randomUniform());
      s.deck = r.deck; s.hands[uuid] = [...(s.hands[uuid] ?? []), ...r.cards]; s.bought[uuid] = (s.bought[uuid] ?? 0) + n;
      return { state: s, lines: [`${p.name} comprou ${n} carta${n > 1 ? 's' : ''}.`] };
    }
    const [c] = s.hands[uuid].splice(Number(pick), 1);
    return c ? { state: s, lines: [`${p.name} jogou ${cardName(c)}: ${cardUse(c)}.`] } : null;
  }
});

/* ---------- combate naval ---------- */

async function askNaval(uuids) {
  const actors = uuids.length ? await actorsOf(uuids) : [];
  const ship = (k, name) => `<fieldset><legend>${name}</legend>${textField(`${k}n`, 'Nome', name)}${numberField(`${k}pv`, 'PV', 200, { min: 1 })}${selectField(`${k}t`, 'Tamanho', Object.entries(NAVAL.sizes).map(([id, [l, d]]) => [id, `${l} (${d} sob o casco)`]), 'eno')}</fieldset>`;
  const data = await askForm('Combate naval', `${selectField('water', 'Mar', Object.entries(NAVAL.water).map(([k, w]) => [k, w.label]), 'calma')}${numberField('cd', 'CD de Pilotagem', 20, { hint: 'Em águas agitadas ou pior, conforme a navegação.' })}${numberField('board', 'CD para abordar', 20, { hint: 'Conforme a distância entre os barcos.' })}${ship('a', 'Navio do grupo')}${ship('b', 'Navio inimigo')}`, 'Começar');
  if (!data) return null;
  const mk = k => ({ id: k, name: data[`${k}n`] || k, pv: data[`${k}pv`], max: data[`${k}pv`], size: data[`${k}t`], sinks: 0 });
  return startActionCard('naval', 'Combate naval', { round: 1, water: data.water, cd: data.cd, board: data.board, ships: [mk('a'), mk('b')], ...(actors.length ? { parts: actors.map(a => ({ uuid: a.uuid, name: a.name })) } : {}) });
}
registerActionCard('naval', {
  body: s => `<p class="t20tk-chat-sub">${escapeHtml(`Rodada ${s.round} · ${NAVAL.water[s.water].label} · ${NAVAL.book}`)}</p>${bodyRows([...s.ships.map(x => [x.name, `${x.pv} de ${x.max} PV · ${shipState(x)}${x.sinks ? ` em ${x.sinks} rodada${x.sinks > 1 ? 's' : ''}` : ''}`]), ['Neste mar', s.water === 'calma' ? '' : 'Pilotagem a cada rodada, Acrobacia CD 15 para ficar de pé, e é condição ruim para lançar magias']])}`,
  buttons: s => [
    ...(s.water === 'calma' ? [] : [{ id: 'pilotar', label: 'Estabilizar', skills: ['pilo'], cd: s.cd }, { id: 'pe', label: 'Ficar de pé', skills: ['acro'], cd: 15 }]),
    { id: 'abordar', label: 'Abordar', skills: ['atle', 'acro'], cd: s.board }, { id: 'reparar', label: 'Reparar', skills: ['ofic'], cd: 15 },
    { id: 'dano', label: 'Dano no navio', gm: true, pick: st => st.ships.map(x => [x.id, x.name]) }, { id: 'casco', label: 'Caiu sob o casco', gm: true, actor: true, pick: st => st.ships.map(x => [x.id, `${x.name} (${NAVAL.sizes[x.size][1]})`]) },
    { id: 'rodada', label: 'Próxima rodada', gm: true }, { id: 'fim', label: 'Encerrar', gm: true }
  ],
  async act(s, { id, actor, uuid, total: n, pick }) {
    const at = i => s.ships.findIndex(x => x.id === i);
    if (id === 'fim') return { state: { ...s, ended: 'Fim do combate naval.' } };
    if (id === 'rodada') {
      const lines = [];
      s.round += 1;
      for (const x of s.ships) if (x.sinks) { x.sinks -= 1; if (!x.sinks) { x.sunk = true; lines.push(`${x.name} afundou.`); } }
      return { state: s, lines: lines.length ? lines : [`Rodada ${s.round}.`] };
    }
    if (id === 'dano') {
      const data = await askForm(`Dano em ${s.ships[at(pick)].name}`, numberField('d', 'Dano (negativo conserta)', 0, { min: null }), 'Aplicar');
      if (!data) return null;
      const before = shipState(s.ships[at(pick)]);
      s.ships[at(pick)] = hitShip(s.ships[at(pick)], data.d, await total('1d10'));
      const x = s.ships[at(pick)], now = shipState(x);
      return { state: s, lines: [`${x.name}: ${x.pv} PV${now === before ? '' : now === 'avariado' ? '. Avariado: −5 para pilotar' : now === 'afundando' ? `. Afunda em ${x.sinks} rodadas` : ''}.`] };
    }
    if (id === 'casco') { const x = s.ships[at(pick)], { applyBatch } = await import('../mestre/mestre-actions.js'), hit = await applyBatch([uuid], { modo: 'dano', valor: NAVAL.sizes[x.size][1], tipo: 'impacto' }); return { state: s, lines: [`${actor.name} foi parar sob ${x.name}: ${hit.total} de impacto.`] }; }
    if (id === 'pilotar') {
      const x = s.ships[0], value = n + (shipState(x) === 'inteiro' ? 0 : -5), ok = value >= s.cd;
      if (!ok) for (const p of s.parts ?? []) { const a = await doc(p.uuid); if (a) await applyTimedEffect(a, { name: 'Navio instável', img: 'icons/svg/downgrade.svg', changes: [change(['system.modificadores.ataque.geral', -5])] }, '1 rodada'); }
      return { state: s, lines: [`${actor.name} na pilotagem: ${value}. ${ok ? 'Navio estável' : 'Todos a bordo sofrem −5 nos ataques nesta rodada'}.`] };
    }
    if (id === 'pe') { if (n < 15) await applyCondition(actor, 'caido', { duracao: 'permanente' }); return { state: s, lines: [`${actor.name}: ${n >= 15 ? 'ficou de pé' : 'caiu no convés'}.`] }; }
    if (id === 'abordar') return { state: s, lines: [`${actor.name}: ${n >= s.board ? 'passou para o outro navio' : 'não alcançou o outro navio (nadar e escalar: Atletismo)'}.`] };
    // Consertar em combate é decisão do mestre: aqui só fica o resultado do teste.
    return { state: s, lines: [`${actor.name} trabalha no conserto: ${n}. O mestre decide quanto (JdA, Ofício: consertar).`] };
  }
});

/* ---------- acampamento ---------- */

export const startCamp = async () => startActionCard('acampamento', 'Melhorias do acampamento', { done: [] });
registerActionCard('acampamento', {
  body: s => `<p class="t20tk-chat-sub">T$ ${CAMP_COST.toLocaleString('pt-BR')}, 8 horas e um teste CD ${CAMP_DC} por melhoria. Falhou, perde os dois. (Revista T20 #17 p. 9)</p>${bodyRows(s.done.map(d => [d.label, d.text]))}`,
  buttons: () => [...CAMP.map(c => ({ id: c.id, label: c.label, skills: [...c.skills], cd: CAMP_DC })), { id: 'fim', label: 'Encerrar', gm: true }],
  async act(s, { id, actor, total: n }) {
    if (id === 'fim') return { state: { ...s, ended: 'Acampamento desfeito.' } };
    const c = CAMP.find(x => x.id === id), cost = toTC(CAMP_COST), steps = campSteps(n);
    if (!(canAfford(actor, cost) && await pay(actor, cost))) throw new Error(`${actor.name} não tem ${formatTC(cost)}.`);
    s.who = [...(s.who ?? []), { uuid: actor.uuid, name: actor.name, id, total: n, text: steps ? c.text(steps) : '' }];
    if (steps) {
      const text = c.text(steps);
      s.done = [...s.done.filter(d => d.id !== id), { id, label: c.label, text }];
      if (c.changes) { const { groupMembers } = await import('../grupo/grupo-actions.js'); for (const a of groupMembers()) await applyTimedEffect(a, { name: `Acampamento: ${c.label}`, img: 'icons/svg/fire.svg', description: `<p>${text}.</p>`, changes: c.changes(steps).map(change) }, 'cena'); }
    }
    return { state: s, lines: [`${actor.name}, ${c.label.toLowerCase()}: ${n}. ${steps ? c.text(steps) : 'Falhou: dinheiro e trabalho perdidos'}.`] };
  }
});

/* ---------- testes úteis num encontro ---------- */

const CHECKS = 'testesUteis';
const sceneNow = () => game.scenes?.active ?? game.scenes?.viewed;
async function askChecks() {
  const old = sceneNow()?.flags?.[MODULE_ID]?.[CHECKS] ?? [];
  const row = i => `${selectField(`s${i}`, 'Perícia', [['', 'Nenhuma'], ...Object.entries(SKILLS)], old[i]?.skill ?? '')}${numberField(`cd${i}`, 'CD', old[i]?.cd ?? 20)}${selectField(`a${i}`, 'Ação', ['padrão', 'movimento', 'completa', 'livre', 'reação'].map(x => [x, x]), old[i]?.action ?? 'padrão')}${textField(`t${i}`, 'O que ganha se passar', old[i]?.text ?? '')}`;
  const data = await askForm('Testes úteis neste encontro', `${note('Guarda na cena e mostra aos jogadores, com um botão por teste. Como nas aventuras da Revista T20 #22 e #26.')}${fieldTable(['Perícia', 'CD', 'Ação', 'O que ganha se passar'], [0, 1, 2, 3].map(row), { grid: 'minmax(0, 1fr) 70px 120px minmax(0, 2fr)' })}`, 'Mostrar', { width: 760 });
  if (!data) return null;
  return postChecks([0, 1, 2, 3].filter(i => data[`s${i}`]).map(i => ({ skill: data[`s${i}`], cd: data[`cd${i}`], action: data[`a${i}`], text: data[`t${i}`] })));
}
/** Mestre: `list` = [{ skill, cd, action, text }]. Guarda na cena e mostra aos jogadores. */
export async function postChecks(list = []) {
  requireGM();
  const checks = list.filter(c => SKILLS[c.skill]).map(c => ({ skill: c.skill, cd: Math.max(1, Number(c.cd) || 20), action: c.action || 'padrão', text: String(c.text ?? '') }));
  if (!checks.length) throw new Error('Escolha pelo menos uma perícia.');
  await sceneNow()?.setFlag(MODULE_ID, CHECKS, checks);
  return startActionCard('testes', 'O que dá para tentar aqui', { checks });
}
registerActionCard('testes', {
  body: s => bodyRows(s.checks.map(c => [`${SKILLS[c.skill]} CD ${c.cd} (${c.action})`, c.text || 'o mestre diz o que acontece'])),
  buttons: s => [...s.checks.map((c, i) => ({ id: String(i), label: SKILLS[c.skill], skills: [c.skill], cd: c.cd })), { id: 'fim', label: 'Encerrar', gm: true }],
  act(s, { id, actor, total: n }) {
    if (id === 'fim') return { state: { ...s, ended: 'Encerrado.' } };
    const c = s.checks[Number(id)], ok = n >= c.cd;
    return { state: s, lines: [`${actor.name}, ${SKILLS[c.skill]}: ${n}, ${ok ? `passou. ${c.text}` : 'falhou.'}`] };
  }
});

/* ---------- zonas ---------- */

/** Distância em zonas entre o primeiro e cada um dos outros. `docs`: tokens. */
export function zonesBetween(from, others) {
  return others.map(t => { const d = distance(from, t); return { name: t.name, meters: d, zone: d === null ? '' : zoneOf(d), text: d === null ? 'sem medida' : zoneRange(d) }; });
}
async function showZones(uuids) {
  const docs = (await Promise.all(uuids.map(u => fromUuid(u)))).map(d => (d?.documentName === 'Token' ? d : d?.getActiveTokens?.(false, true)?.[0])).filter(Boolean);
  if (docs.length < 2) throw new Error('Marque pelo menos dois com token na cena.');
  for (const [i, t] of docs.entries()) {
    const others = docs.filter((_, j) => j !== i);
    if (docs.length > 3 && i) break;
    const sp = zoneSpeed(speedOf(t.actor));
    await postCard(t.actor, { whisper: 'gm', tool: 'mestre', title: `Zonas de ${t.name}`, rows: zonesBetween(t, others).map(z => [z.name, z.text]), note: `Velocidade ${sp.label}: ${sp.zones} zona${sp.zones > 1 ? 's' : ''} por ação de movimento. Correr com Atletismo CD 25 sobe um passo. (Dragão Brasil #213 p. 66)` });
  }
}

/* ---------- alinhamento ---------- */

const ALIGN = 'alinhamento';
export const alignOf = actor => normalizeAlign(actor?.flags?.[MODULE_ID]?.[ALIGN]);
/** Mestre: anota uma atitude ('leal', 'caotico', 'bondoso' ou 'maligno'). Devolve 'CB (-3, 2)'. */
export async function addDeed(actor, deed, why = '') {
  requireGM();
  const before = alignOf(actor), now = alignStep(before, deed, why);
  await actor.update({ [`flags.${MODULE_ID}.==${ALIGN}`]: now });
  await postCard(actor, { tool: 'mestre', title: `Alinhamento de ${actor.name}: ${alignCode(now)}`, rows: [['Atitude', DEEDS[deed][2].split(':')[0]], ['Antes', alignCode(before)]], note: `${why ? `${why}. ` : ''}±1 e 0 são neutros. (Dragão Brasil #165 p. 41)` });
  return alignCode(now);
}
async function askDeed(uuids) {
  const actors = await actorsOf(uuids);
  const data = await askForm('Alinhamento por atitudes', `${note(actors.map(a => `${a.name}: ${alignCode(alignOf(a))}`).join(' · '))}${selectField('deed', 'Atitude', Object.entries(DEEDS).map(([k, d]) => [k, d[2]]))}${textField('why', 'O que fez')}`, 'Anotar');
  if (data) for (const a of actors) await addDeed(a, data.deed, data.why);
}

/* ---------- montaria selvagem ---------- */

const WILD = 'montariaSelvagem';
async function wildMount(uuids) {
  const [actor] = await actorsOf(uuids), now = actor.flags?.[MODULE_ID]?.[WILD];
  if (!now) {
    const data = await askForm('Domar montaria selvagem', `${textField('name', 'Criatura')}${numberField('nd', 'ND', 1)}${note('Depois de derrotar a criatura: Adestramento CD 15 + ND para capturar.')}`, 'Capturar');
    if (!data) return null;
    const s = mountState(data.nd), n = await rollSkill(actor, 'ades', 'Capturar montaria', `contra CD ${mountDC(s)}`);
    if (n === null || n < mountDC(s)) return null;
    await actor.update({ [`flags.${MODULE_ID}.==${WILD}`]: { ...s, name: data.name || 'Montaria', last: clock().dia } });
    await actor.createEmbeddedDocuments('ActiveEffect', [{ name: `Treinando: ${data.name || 'montaria'}`, img: 'icons/svg/pawprint.svg', changes: [change(['system.modificadores.pericias.geral', MOUNT.skill])], description: `<p>−2 em perícias e −1 PM em cada descanso enquanto treina. Ocupa o espaço de um parceiro. (${MOUNT.book})</p>`, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [WILD]: true } } }]);
    return postCard(actor, { tool: 'mestre', tone: 'success', title: `${data.name || 'A criatura'} foi capturada`, subtitle: actor.name, rows: [['Falta', `${mountNeed(s)} dias com sucesso em Adestramento CD ${mountDC(s)}`]], note: `Uma vez por dia, abra de novo esta ferramenta para treinar. (${MOUNT.book})` });
  }
  if (now.last === clock().dia) throw new Error('O treino é uma vez por dia: passe o dia antes.');
  const s = mountState(now.nd, now), n = await rollSkill(actor, 'ades', `Treinar ${now.name}`, `${signed(2 * s.streak)} contra CD ${mountDC(s)}`);
  if (n === null) return null;
  const r = mountDay(s, n);
  await actor.update({ [`flags.${MODULE_ID}.${r.done ? '-=' : '=='}${WILD}`]: r.done ? null : { ...r.state, name: now.name, last: clock().dia } });
  if (r.done) { const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[WILD]).map(e => e.id); if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old); }
  return postCard(actor, { tool: 'mestre', tone: r.ok ? 'success' : 'error', title: r.done ? `${now.name}: parceiro montaria iniciante` : `${now.name}: ${r.state.wins} de ${mountNeed(s)}`, subtitle: actor.name, note: r.done ? 'Treino completo. Anote o parceiro na ficha.' : r.ok ? `Próximo teste com +${2 * r.state.streak}.` : 'Falhou: o bônus por sucessos seguidos voltou a zero.' });
}
async function wildRest({ actor }) {
  if (actor?.isOwner && actor.flags?.[MODULE_ID]?.[WILD]) await actor.spendMana(-MOUNT.pm, 0, false);
}

/* ---------- Durtras ---------- */

async function durtras() {
  const data = await askForm('Mercado Zharifor, em Durtras', `${numberField('price', 'Preço de um item de couro de dragão (T$)', 0, { hint: 'Deixe 0 para só rolar o dinheiro da cidade.' })}`, 'Rolar');
  if (!data) return null;
  const n = await total(DURTRAS.dice);
  return postCard(null, { whisper: 'gm', tool: 'mestre', title: 'Mercado de Durtras', rows: [['Dinheiro na cidade', `T$ ${(n * DURTRAS.per).toLocaleString('pt-BR')}`], ['Itens mágicos', 'como numa metrópole'], ['Couro de dragão', data.price ? `T$ ${dragonLeather(data.price).toLocaleString('pt-BR')}` : '']], note: `Couro de dragão custa o dobro ou T$ 10.000 a mais, o maior. (${DURTRAS.book})` });
}

/* ---------- marco ---------- */

/** Mestre: o grupo alcançou um marco. Põe a XP de cada um no próximo nível. */
export async function reachMilestone(text = '') {
  requireGM();
  const { groupMembers } = await import('../grupo/grupo-actions.js'), members = groupMembers();
  if (!members.length) throw new Error('O grupo não tem membros (janela Grupo).');
  const rows = [];
  for (const a of members) {
    const level = actorLevel(a), xp = level >= 20 ? 0 : 1000 * (level * (level + 1)) / 2;
    if (xp) await a.update({ 'system.attributes.nivel.xp.value': Math.max(xp, Number(a.system?.attributes?.nivel?.xp?.value) || 0) });
    rows.push([a.name, xp ? `pode subir para o ${level + 1}º nível` : 'já está no 20º nível']);
  }
  await postCard(null, { tool: 'grupo', tone: 'success', title: 'Marco alcançado', subtitle: text, rows, note: 'Avanço por marcos (JdA p. 326).' });
  return members.length;
}

let installed = false;
export function installCenasDB() {
  if (installed) return;
  installed = true;
  const rule = key => () => !!getTableRules()[key];
  registerTool({ id: 'arena', group: 'Cenas', label: 'Luta na arena com firulas', hint: 'Firulas, torcida e pontos por rodada.', book: ARENA.book, needs: 2, run: startArena });
  registerTool({ id: 'wyrt', group: 'Cenas', label: 'Wyrt Dimensional', hint: 'O jogo de cartas contra Rà, com um botão por ação.', book: WYRT.book, needs: 1, run: startWyrt });
  registerTool({ id: 'naval', group: 'Cenas', label: 'Combate naval', hint: 'Dois navios, com mar agitado, abordagem, reparos e dano no casco.', book: NAVAL.book, run: askNaval });
  registerTool({ id: 'acampamento', group: 'Cenas', label: 'Melhorias do acampamento', hint: 'Obras de T$ 1.000 e 8 horas que ajudam o grupo todo.', book: 'Revista T20 #17 p. 9', run: startCamp });
  registerTool({ id: 'testes', group: 'Cenas', label: 'Testes úteis no encontro', hint: 'Mostra aos jogadores o que dá para tentar na cena.', book: 'Revista T20 #22 e #26', run: askChecks });
  registerTool({ id: 'zonas', group: 'Cenário', label: 'Zonas de distância', hint: 'Distância entre os marcados em zonas, sem contar metros.', book: 'Dragão Brasil #213 p. 66', needs: 2, when: rule('zones'), run: showZones });
  registerTool({ id: 'durtras', group: 'Cenário', label: 'Mercado de Durtras', hint: 'Dinheiro da cidade e preço de couro de dragão no mercado Zharifor.', book: DURTRAS.book, run: durtras });
  registerTool({ id: 'alinhamento', group: 'Personagens', label: 'Alinhamento por atitudes', hint: 'Anota uma atitude e muda o alinhamento da ficha.', book: 'Dragão Brasil #165 p. 41', needs: 1, when: rule('alignment'), run: askDeed });
  registerTool({ id: 'montaria', group: 'Personagens', label: 'Montaria selvagem', hint: 'Capturar a criatura e treinar um dia por vez.', book: MOUNT.book, needs: 1, run: wildMount });
  registerTool({ id: 'marco', group: 'Personagens', label: 'Marco alcançado', hint: 'Avisa o marco e libera a subida de nível.', book: 'JdA p. 326', when: rule('milestones'), run: async () => { const d = await askForm('Marco alcançado', textField('text', 'Qual marco'), 'Avisar'); return d ? reachMilestone(d.text) : null; } });
  Hooks.on('t20Toolkit.nightRest', p => { wildRest(p ?? {}).catch(log); });
}
