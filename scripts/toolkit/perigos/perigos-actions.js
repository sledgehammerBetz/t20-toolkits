/**
 * Perigos na mesa — ações do mestre (regras em perigos-rules.js e perseguicao-rules.js).
 *
 * - Disparar uma armadilha, um perigo do ambiente ou uma doença nas criaturas marcadas no Painel do Mestre. O teste sai
 *   pelo cartão de resistência do Toolkit (testes/testes-actions.js), que rola, aplica o dano e devolve o resultado; aqui
 *   ficam as condições e o andamento dos perigos que se repetem (flag `perigos` da ficha).
 * - Doença: quem foi contaminado recebe o teste sozinho a cada dia que passa.
 * - Perseguição: um cartão no chat com a distância de cada um e o botão da próxima rodada.
 */
import { MODULE_ID } from '../../constants.js';
import { actorFromUuid as actorOf, formulaBonus as bonusText } from '../core/util.js';
import { escapeHtml, fold, actorLevel } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { isActiveGM } from '../core/socket.js';
import { getTableRules } from '../core/table-rules.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { postSaveRequest, targetRow } from '../testes/testes-actions.js';
import { chatCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { hazard as findHazard, fallDice, trackState, trackDC, nextTrack, trackText } from './perigos-rules.js';
import { CHAOS, curseChanges, redPhenomena } from './ameacas-rules.js';
import { installEstendido } from './estendido-actions.js';
import { installComplexos } from './complexos-actions.js';
import { installMasmorra } from './masmorra-actions.js';
import { installCartas } from './cartas-actions.js';
import { chaseEvent, runModifier, chaseMove, needsBreath, toSquares, metersText, settleChase } from './perseguicao-rules.js';

const FLAG = 'perigos';
export const CHASE_FLAG = 'perseguicao';
const PV = 'system.attributes.pv.value';
const SIZES = ['min', 'peq', 'med', 'gra', 'eno', 'col'];
const log = error => console.error('[T20 Toolkit] Perigos:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre usa os perigos.'); };
const hazard = id => findHazard(id, { oldHunger: getTableRules().hungerWeak });
const stateOf = (actor, id) => actor?.flags?.[MODULE_ID]?.[FLAG]?.[id] ?? null;
const condList = text => String(text ?? '').split(' ').filter(Boolean);
const conditionName = ids => condList(ids).map(id => { const s = CONFIG.statusEffects?.find?.(e => e.id === id); return s ? game.i18n.localize(s.name ?? id) : id; }).join(' e ');
const die = n => Math.floor(CONFIG.Dice.randomUniform() * n) + 1;
const inflict = async (actor, ids, options) => { for (const id of condList(ids)) if (!actor.statuses?.has?.(id)) await applyCondition(actor, id, options); };
const card = (title, rows, { tone = 'warning', note = '' } = {}) => ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', tone, title, rows, note }) });

/* ---------- disparar ---------- */

/** Fica de fora? Devolve o motivo, ou ''. */
function skipReason(h, actor) {
  if (h.maxLevel && (actorLevel(actor) || Number(actor.system?.attributes?.nd) || 0) > h.maxLevel) return `mais de ${h.maxLevel} níveis`;
  if (h.maxSize && SIZES.indexOf(actor.system?.tracos?.tamanho) > SIZES.indexOf(h.maxSize)) return 'grande demais';
  const race = fold(`${actor.system?.detalhes?.raca ?? ''} ${[...(actor.items ?? [])].find(i => i.type === 'race')?.name ?? ''}`);
  if (h.immune?.some(r => race.includes(r))) return 'imune';
  return '';
}

/** Rola o dano no chat. O cartão de resistência lê o dano desta mensagem (options.type). */
async function rollDamage(formula, h) {
  const roll = await new Roll(formula, {}, { type: 'damage' }).evaluate();
  const message = await roll.toMessage({ speaker: { alias: 'Mestre' }, flavor: chatFlavor({ tool: 'mestre', title: h.label, result: 'Dano' }) });
  return { roll, message };
}

/**
 * Dispara o perigo `id` nas criaturas (uuids de tokens ou fichas). `metros`: altura das quedas.
 * `cd`: outra CD para a resistência. Devolve { count, skipped: [nome (motivo)] }.
 */
export async function triggerHazard(uuids = [], id, { metros = 0, cd = 0 } = {}) {
  requireGM();
  const base = hazard(id);
  if (base?.table) return triggerRed(uuids, base);
  const h = base?.save && cd ? { ...base, save: { ...base.save, cd } } : base;
  if (!h) throw new Error(`T20 Toolkit: perigo desconhecido: ${id}.`);
  let targets = [];
  const skipped = [];
  for (const uuid of new Set(uuids)) {
    const actor = await actorOf(uuid);
    if (!actor) continue;
    const reason = skipReason(h, actor);
    if (reason) skipped.push(`${actor.name} (${reason})`); else targets.push({ uuid, actor });
  }
  if (!targets.length) throw new Error(skipped.length ? `${h.label} não afeta: ${skipped.join(', ')}.` : 'T20 Toolkit: marque pelo menos uma criatura no painel.');
  if (h.chance) {
    const d = await new Roll('1d100').evaluate();
    if (d.total > h.chance) { await card(h.label, [['Chance', `${d.total} em d100: nada acontece`]], { tone: 'info' }); return { count: 0, skipped }; }
  }
  if (h.one) targets = [targets[die(targets.length) - 1]];
  if (h.each) {
    const hit = targets.filter(() => die(100) <= h.each);
    if (!hit.length) { await card(h.label, [['Chance', `${h.each}% cada: ninguém foi atingido`]], { tone: 'info' }); return { count: 0, skipped }; }
    targets = hit;
  }
  if (h.check) { await runCheck(h, targets); return { count: targets.length, skipped }; }
  if (h.track) await postTrackTests(h, targets);
  else await postInstant(h, targets, metros);
  return { count: targets.length, skipped };
}

/** Sorteia o fenômeno rubro da hora e dispara o que sair. */
async function triggerRed(uuids, h) {
  const list = redPhenomena(die).map(hazard);
  const time = async text => { const m = /^\d+d\d+/.exec(text ?? ''); return m ? text.replace(m[0], String((await new Roll(m[0]).evaluate()).total)) : ''; };
  const rows = [];
  for (const x of list) rows.push([x.label.replace(' (rodada)', ''), await time(x.lasts)]);
  await card('Fenômeno rubro', rows.length ? rows.map(([k, v]) => [k, v ? `dura ${v}` : 'até dois testes seguidos']) : [['Resultado', 'nenhum fenômeno']], { note: list.length ? h.note : '' });
  let count = 0;
  const skipped = [];
  for (const x of list) { const r = await triggerHazard(uuids, x.id); count = Math.max(count, r.count); skipped.push(...r.skipped); }
  return { count, skipped };
}

/** Teste de perícia no gelo: quem falha rola 1d4; com 1 o gelo cede, senão cai e desliza. */
async function runCheck(h, targets) {
  const rows = [];
  for (const { actor } of targets) {
    const r = await rollAsOwner(actor, { formula: `1d20 ${bonusText(skillBonus(actor, h.check.key))}`, tool: 'mestre', title: h.label, label: 'Acrobacia', dc: h.check.cd });
    if (r.success) { rows.push([actor.name, 'passou']); continue; }
    const n = die(4);
    if (n > 1) await inflict(actor, 'caido', { duracao: 'permanente' });
    rows.push([actor.name, n === 1 ? 'o gelo cedeu: afundou na água' : `caiu e deslizou ${metersText(n)}`]);
  }
  await card(h.label, rows, { note: h.note });
}

async function postInstant(h, targets, metros) {
  const dice = h.meters ? fallDice(metros, h.meters) : 0;
  if (h.meters && !dice) throw new Error(h.meters === 'water' ? 'Queda de menos de 7,5 m na água não causa dano.' : 'Informe a altura em metros (1,5 ou mais).');
  const formula = h.meters ? `${dice}d6[impacto]` : h.damage ?? '';
  for (let i = 0; i < (h.times ?? 1); i++) {
    const dmg = formula ? await rollDamage(formula, h) : null;
    const eights = h.manaOn && dmg ? dmg.roll.dice.flatMap(d => d.results).filter(r => r.result === h.manaOn).length * 2 : 0;
    const note = [h.note ?? '', eights ? `Perde também ${eights} PM (metade se passar).` : ''].filter(Boolean).join(' ');
    if (h.save) {
      await postSaveRequest({
        ...h.save, itemName: h.label, sourceName: 'Mestre', hazard: h.id, text: [h.cond ? conditionName(h.cond) : '', note].filter(Boolean).join('. '),
        origin: dmg?.message?.id ?? '', damage: dmg ? { total: dmg.roll.total } : null, targets: targets.map(t => targetRow(t.uuid)).filter(Boolean)
      });
      continue;
    }
    for (const { actor } of targets) {
      if (dmg) await actor.applyDamageV2(dmg.roll, 1);
      if (h.cond) await hurt(actor, h);
      if (h.curse) await layCurse(actor, h);
    }
    if (h.curse) continue;
    await card(h.label, [['Atingidos', targets.map(t => t.actor.name).join(', ')], ['Dano', dmg ? String(dmg.roll.total) : ''], ['Altura', h.meters ? `${metros} m` : ''], ['Condição', h.cond ? conditionName(h.cond) : '']], { note });
  }
}

/** Testes de um perigo que se repete: um cartão para cada CD, porque ela sobe por ficha. */
async function postTrackTests(h, targets) {
  const groups = new Map();
  for (const t of targets) {
    const state = stateOf(t.actor, h.id);
    if (h.track.entry && !state && !t.actor.statuses?.has?.(h.track.entry)) {
      await applyCondition(t.actor, h.track.entry, { duracao: 'permanente' });
      await t.actor.update({ [`flags.${MODULE_ID}.${FLAG}.${h.id}`]: trackState({ entrada: h.track.entry }) });
    }
    // Sufocando e inconsciente: não há mais teste, só a perda de PV a cada rodada.
    if (h.track.locked && trackState(state).etapa) { await settleTrack(t.actor, h, false); continue; }
    const cd = trackDC(h, state);
    groups.set(cd, [...(groups.get(cd) ?? []), t]);
  }
  for (const [cd, list] of groups) {
    await postSaveRequest({ key: h.track.key, cd, effect: 'anula', itemName: h.label, sourceName: 'Mestre', hazard: h.id, text: h.note ?? (h.via ? `Doença: ${h.via.toLowerCase()}` : ''), targets: list.map(t => targetRow(t.uuid)).filter(Boolean) });
  }
}

/* ---------- resultado ---------- */

async function painEffect(actor, h) {
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: h.label, img: 'icons/svg/terror.svg',
    changes: ['system.modificadores.pericias.geral', 'system.modificadores.atributos.geral'].map(key => ({ key, mode: 2, value: String(h.tests) })),
    flags: { tormenta20: { durationScene: true } }
  }]);
}

/** Um teste do perigo que se repete: grava o andamento, troca as condições e tira os PV. */
async function settleTrack(actor, h, passed) {
  const path = `flags.${MODULE_ID}.${FLAG}`;
  const before = stateOf(actor, h.id);
  if (h.disease && !before) {
    if (passed) return;
    await actor.update({ [`${path}.${h.id}`]: trackState() });
    await card(`${actor.name} contraiu ${h.label.toLowerCase()}`, [['Efeito', 'nenhum ainda'], ['Teste', `Fortitude CD ${h.track.cd} no início de cada dia`], ['Cura', h.track.magicOnly ? h.track.cureNote ?? 'só por magia; passar apenas segura a doença' : `${h.track.cure} testes seguidos`]]);
    return;
  }
  const r = nextTrack(h, before, passed, { has: id => !!actor.statuses?.has?.(id) });
  await actor.update(r.state ? { [`${path}.${h.id}`]: r.state } : { [`${path}.-=${h.id}`]: null });
  for (const id of [...condList(r.clear), ...(r.cured && before?.entrada ? [before.entrada] : [])]) await removeCondition(actor, id, { motivo: h.label });
  await inflict(actor, r.effect.cond, { duracao: h.track.hold ? 'permanente' : '1 dia' });
  let lost = 0;
  if (r.effect.damage) {
    const { roll } = await rollDamage(r.effect.damage, h);
    await actor.applyDamageV2(roll, 1);
    lost = roll.total;
  }
  let mana = 0;
  if (r.effect.pm) {
    mana = (await new Roll(r.effect.pm).evaluate()).total;
    await actor.spendMana(mana, 0, false);
  }
  if (r.cured) await card(`${actor.name} ${h.disease ? 'se curou' : 'se livrou'}`, [[h.disease ? 'Doença' : 'Perigo', h.label]], { tone: 'success' });
  else if (r.effect.cond || lost || mana || r.effect.notes.length) {
    await card(`${h.label}: ${actor.name}`, [['Condição', r.effect.cond ? conditionName(r.effect.cond) : ''], [/perda/.test(r.effect.damage) ? 'Perde' : 'Dano', [lost ? `${lost} PV` : '', mana ? `${mana} PM` : ''].filter(Boolean).join(' e ')]], { tone: 'error', note: r.effect.notes.join(' ') });
  }
}

const queue = new Map(); // ficha → última gravação, para dois testes do mesmo personagem não se atropelarem
function onSaveResult(p) {
  const h = p?.writer && p.request?.hazard ? hazard(p.request.hazard) : null;
  if (!h || !p.actor || p.passed === null) return;
  const run = (queue.get(p.actor.uuid) ?? Promise.resolve()).then(() => settle(p.actor, h, p.passed)).catch(log);
  queue.set(p.actor.uuid, run);
}

/** Condição do perigo; com `stack`, quem já a tinha recebe a pior. */
const hurt = (actor, h) => (h.cond.includes(' ') ? inflict : applyCondition)(actor, h.stack && (actor.statuses?.has?.(h.cond) || actor.statuses?.has?.(h.stack)) ? h.stack : h.cond, h.duracao ? { duracao: h.duracao } : {});

/** Maldição: um efeito na ficha com o que dá para automatizar, e o resto escrito nele. Refazer troca o anterior. */
async function layCurse(actor, h) {
  const old = [...(actor.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.maldicao === h.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old.map(e => e.id));
  const worn = [...(actor.items ?? [])].filter(i => i.type === 'equipamento' && i.system?.equipado);
  const shield = worn.some(i => i.system?.tipo === 'escudo'), armor = worn.some(i => i.system?.tipo !== 'escudo' && ['leve', 'pesada'].includes(i.system?.tipo));
  const atributos = Object.fromEntries(Object.entries(actor.system?.atributos ?? {}).map(([k, a]) => [k, Number(a?.value) || 0]));
  const turn = h.curse.turns ? die(h.curse.turns.length) : 0;
  const text = [turn ? CHAOS[turn - 1] : '', h.curse.text, `Remover: ${h.curse.remove}`].filter(Boolean).join(' ');
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Maldição: ${h.label.replace('Maldição do ', '')}`, img: 'icons/svg/skull.svg', description: `<p>${escapeHtml(text)}</p>`,
    changes: curseChanges(h, { atributos, armor, shield }), flags: { [MODULE_ID]: { maldicao: h.id } }
  }]);
  if (turn) await inflict(actor, h.curse.turns[turn - 1], { duracao: 'permanente' });
  await card(`${h.label}: ${actor.name}`, [], { tone: 'error', note: text });
}

/** Maldições que cobram um preço por dia: o mestre aplica o que saiu no sorteio. */
async function curseDay(actor) {
  for (const e of actor.effects ?? []) {
    const h = hazard(e.flags?.[MODULE_ID]?.maldicao ?? '');
    if (h?.curse?.daily) await card(`${h.label}: ${actor.name}`, [['Perde para sempre', `1 de ${h.curse.daily[die(h.curse.daily.length) - 1]}`]], { tone: 'error', note: 'Ajuste o atributo na ficha.' });
  }
}

async function settle(actor, h, passed) {
  if (h.track) return settleTrack(actor, h, passed);
  if (h.death) {
    if (!passed) return Number(actor.system?.attributes?.pv?.value) > -1 ? actor.update({ [PV]: -1 }) : null;
    return actor.applyDamageV2((await rollDamage(h.death, h)).roll, 1);
  }
  const part = passed ? h.pass : h.fail;
  if (part?.damage) await actor.applyDamageV2((await rollDamage(part.damage, h)).roll, 1);
  if (part?.floor && Number(actor.system?.attributes?.pv?.value) > part.floor) await actor.update({ [PV]: part.floor });
  if (part?.cond) await applyCondition(actor, part.cond, { duracao: part.duracao });
  if (passed) return null;
  if (h.random) return applyCondition(actor, h.random[die(h.random.length) - 1], { duracao: h.duracao });
  if (h.tests) return painEffect(actor, h);
  if (h.cond) await hurt(actor, h);
  return h.curse ? layCurse(actor, h) : null;
}

/** O perigo acabou (comeu, dormiu, saiu do frio, foi curado): apaga o andamento e as condições dele. */
export async function endHazard(uuids = [], id) {
  requireGM();
  let n = 0;
  for (const uuid of new Set(uuids)) {
    const actor = await actorOf(uuid);
    const raw = stateOf(actor, id);
    if (!raw) continue;
    const s = trackState(raw);
    await actor.update({ [`flags.${MODULE_ID}.${FLAG}.-=${id}`]: null });
    for (const c of [...condList(s.cond), s.entrada]) if (c) await removeCondition(actor, c, { motivo: hazard(id)?.label ?? '' });
    n += 1;
  }
  return n;
}

/** Perigos em andamento na ficha: [{ id, label, text }]. */
export const activeHazards = actor => Object.entries(actor?.flags?.[MODULE_ID]?.[FLAG] ?? {})
  .map(([id, s]) => { const h = hazard(id); return h && s ? { id, label: h.label, text: trackText(h, s) } : null; }).filter(Boolean);

/** Dia novo: um teste para cada doença de cada ficha. */
async function onDayPass(p) {
  if (!p?.writer || !isActiveGM()) return;
  const actors = new Map([...game.actors].map(a => [a.uuid, a]));
  for (const t of (globalThis.canvas?.scene ?? game.scenes?.viewed)?.tokens ?? []) if (t.actor?.isToken) actors.set(t.uuid, t.actor);
  const sick = new Map();
  for (const [uuid, actor] of actors) {
    await curseDay(actor);
    for (const { id } of activeHazards(actor)) if (hazard(id).disease) sick.set(id, [...(sick.get(id) ?? []), { uuid, actor }]);
  }
  for (const [id, targets] of sick) await postTrackTests(hazard(id), targets);
  if (sick.size && p.days > 1) ui.notifications.info(`Passaram ${p.days} dias. Saiu um teste de doença; dispare os outros pelo Painel do Mestre.`);
}

/* ---------- perseguição ---------- */

export const chaseOf = message => message?.flags?.[MODULE_ID]?.[CHASE_FLAG] ?? null;
export const speedOf = actor => { const w = actor.system?.attributes?.movement?.walk; return Number(w?.value ?? w?.base ?? w) || 9; };

/** Janela para montar a perseguição com as criaturas marcadas. Devolve a mensagem, ou null se cancelou. */
export async function setupChase(uuids = []) {
  requireGM();
  const rows = [];
  for (const uuid of new Set(uuids)) { const actor = await actorOf(uuid); if (actor) rows.push({ uuid, name: targetRow(uuid)?.name ?? actor.name, player: actor.hasPlayerOwner }); }
  if (rows.length < 2) throw new Error('Escolha pelo menos um fugitivo e um perseguidor.');
  const start = (await new Roll('1d10 * 3').evaluate()).total;
  // Quem é do grupo corre atrás e os outros fogem; se todos caírem no mesmo lado, o último troca.
  const chases = rows.map(r => r.player), hero = rows.map(r => fromUuidSync(r.uuid)?.actor?.type === 'character' || fromUuidSync(r.uuid)?.type === 'character');
  if (!chases.some(Boolean)) hero.forEach((h, i) => { chases[i] = h; });
  if (chases.every(x => x === chases[0])) chases[chases.length - 1] = !chases[0];
  const field = (label, name, value, hint = '') => `<div class="form-group"><label>${label}</label><input type="number" name="${name}" min="0" step="1.5" value="${value}">${hint ? `<p class="hint">${hint}</p>` : ''}</div>`;
  const data = await toolkitDialog().prompt({
    window: { title: 'Perseguição' },
    content: `<p>Quem foge e quem corre atrás?</p>${rows.map((r, i) => `<div class="form-group"><label>${escapeHtml(r.name)}</label><select name="p${i}"><option value="persegue" ${chases[i] ? 'selected' : ''}>Corre atrás</option><option value="foge" ${chases[i] ? '' : 'selected'}>Foge</option></select></div>`).join('')}
      ${field('Distância no começo (m)', 'inicio', start, 'O Toolkit já rolou uma sugestão: 1d10 × 3 m.')}
      ${field('Lugar seguro a (m)', 'refugio', '', 'Quem foge escapa ao correr essa distância. Vazio: não há lugar seguro.')}
      ${field('Desistem se ficarem a (m)', 'vantagem', '', 'Quem foge escapa ao abrir essa distância. Vazio: ninguém desiste.')}`,
    ok: { label: 'Começar', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  if (!data) return null;
  return startChase(rows.map((r, i) => ({ uuid: r.uuid, name: r.name, side: data[`p${i}`] })), { inicio: Number(data.inicio), refugio: Number(data.refugio), vantagem: Number(data.vantagem) });
}

/** Começa a perseguição. `parts`: [{ uuid, name, side: 'foge'|'persegue' }]; distâncias em metros. */
export async function startChase(parts, { inicio = 9, refugio = 0, vantagem = 0 } = {}) {
  requireGM();
  if (!['foge', 'persegue'].every(s => parts.some(p => p.side === s))) throw new Error('A perseguição precisa de pelo menos um fugitivo e um perseguidor.');
  const chase = { round: 0, goal: toSquares(refugio), gap: toSquares(vantagem), ended: false, event: '', parts: parts.map(p => ({ uuid: p.uuid, name: p.name, side: p.side, dist: p.side === 'foge' ? toSquares(inicio) : 0, last: '', breath: 0, out: '' })) };
  return ChatMessage.create({ speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: 'Perseguição', html: '<div data-t20tk-perseguicao></div>' }), flags: { [MODULE_ID]: { [CHASE_FLAG]: chase } } });
}

const skillBonus = (actor, key) => Number(actor.system?.pericias?.[key]?.value) || 0;

async function runParticipant(p, round, event, tries) {
  const actor = await actorOf(p.uuid);
  if (!actor) return { ...p, out: 'saiu da cena' };
  const next = { ...p };
  if (needsBreath(round, actor.system?.atributos?.con?.value)) {
    const r = await rollAsOwner(actor, { formula: `1d20 ${bonusText(skillBonus(actor, 'fort'))}`, tool: 'mestre', title: 'Perseguição: fôlego', label: 'Fortitude', dc: 15 + p.breath });
    next.breath += 1;
    if (!r.success) {
      await applyCondition(actor, actor.statuses?.has?.('fatigado') ? 'exausto' : 'fatigado', { duracao: 'permanente' });
      return { ...next, last: '', out: 'sem fôlego' };
    }
  }
  const run = await rollAsOwner(actor, { formula: `1d20 ${bonusText(skillBonus(actor, 'atle') + runModifier(speedOf(actor)))}`, tool: 'mestre', title: 'Perseguição: correr', label: 'Atletismo' });
  let hit = null;
  if (event && (event.type === 'obstaculo' || tries.has(p.uuid))) {
    const bonus = event.attr ? Number(actor.system?.atributos?.[event.attr]?.value) || 0 : skillBonus(actor, event.skill);
    const r = await rollAsOwner(actor, { formula: `1d20 ${bonusText(bonus)}`, tool: 'mestre', title: `Perseguição: ${event.type === 'atalho' ? 'atalho' : 'obstáculo'}`, label: event.label, dc: event.cd });
    hit = { type: event.type, passed: r.success };
  }
  const moved = chaseMove(run.total, hit);
  next.dist += moved;
  next.last = `+${metersText(moved)}${hit ? (hit.passed ? (hit.type === 'atalho' ? ', atalho' : ', passou') : ', atrasou') : ''}`;
  return next;
}

const chasing = new Set();
/** Próxima rodada. `evento`: rola a tabela de eventos. */
export async function chaseRound(message, { evento = false } = {}) {
  requireGM();
  const chase = chaseOf(message);
  if (!chase || chase.ended || chasing.has(message.id)) return null;
  chasing.add(message.id);
  try {
    let event = null, text = '';
    const active = chase.parts.filter(p => !p.out);
    const tries = new Set();
    if (evento) {
      const d = (await new Roll('1d20').evaluate()).total;
      event = chaseEvent(d);
      text = event ? `${event.type === 'atalho' ? 'Atalho' : 'Obstáculo'}, ${event.label} CD ${event.cd}: ${event.text}` : 'Nenhum evento nesta rodada.';
      if (event?.type === 'atalho') {
        const picked = await toolkitDialog().prompt({
          window: { title: 'Atalho' }, content: `<p>${escapeHtml(text)} Quem passar avança o dobro; quem falhar, metade. Quem tenta?</p>${active.map(p => `<label class="checkbox"><input type="checkbox" name="t" value="${escapeHtml(p.uuid)}"> ${escapeHtml(p.name)}</label>`).join('<br>')}`,
          ok: { label: 'Correr', callback: (_e, button) => new FormData(button.form).getAll('t') }, rejectClose: false
        });
        if (!picked) return null;
        for (const uuid of picked) tries.add(uuid);
      }
    }
    const round = chase.round + 1;
    const ran = new Map((await Promise.all(active.map(p => runParticipant(p, round, event, tries)))).map(p => [p.uuid, p]));
    const next = settleChase({ ...chase, round, event: text, parts: chase.parts.map(p => ran.get(p.uuid) ?? p) });
    await message.update({ [`flags.${MODULE_ID}.==${CHASE_FLAG}`]: next });
    return next;
  } finally { chasing.delete(message.id); }
}

function decorateChase(message, html) {
  const chase = chaseOf(message);
  const box = chase && html?.querySelector?.('[data-t20tk-perseguicao]');
  if (!box) return;
  const parts = [...chase.parts].sort((a, b) => b.dist - a.dist);
  const goals = [chase.goal ? `refúgio a ${metersText(chase.goal)}` : '', chase.gap ? `desistem com ${metersText(chase.gap)} de vantagem` : ''].filter(Boolean).join(' · ');
  box.innerHTML = `<p class="t20tk-chat-sub">${chase.round ? `Rodada ${chase.round}` : 'Antes da largada'}${goals ? ` · ${goals}` : ''}</p>
    ${chase.event ? `<p class="t20tk-chat-note">${escapeHtml(chase.event)}</p>` : ''}
    <dl class="t20tk-chat-rows">${parts.map(p => `<div><dt>${escapeHtml(p.name)} (${p.side})</dt><dd>${metersText(p.dist)}${p.last ? ` (${escapeHtml(p.last)})` : ''}${p.out ? ` · ${escapeHtml(p.out)}` : ''}</dd></div>`).join('')}</dl>
    ${chase.ended ? '<p class="t20tk-chat-note">A perseguição acabou.</p>' : game.user?.isGM ? '<div class="t20tk-test-list"><button type="button" data-round="0">Próxima rodada</button><button type="button" data-round="1">Próxima rodada com evento</button></div>' : ''}`;
  const buttons = [...box.querySelectorAll('[data-round]')];
  for (const b of buttons) {
    b.addEventListener('click', async ev => {
      ev.preventDefault();
      for (const x of buttons) x.disabled = true;
      try { await chaseRound(message, { evento: b.dataset.round === '1' }); }
      catch (error) { log(error); ui.notifications.error(`Perseguição: ${error.message}`); }
      for (const x of buttons) if (x.isConnected) x.disabled = false;
    });
  }
}

let installed = false;
export function installPerigos() {
  if (installed) return;
  installed = true;
  installEstendido();
  installComplexos();
  installMasmorra();
  installCartas();
  Hooks.on(hookName('saveResult'), p => { try { onSaveResult(p); } catch (error) { log(error); } });
  Hooks.on(hookName('dayPass'), p => { onDayPass(p).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorateChase(message, html); } catch (error) { log(error); } });
}
