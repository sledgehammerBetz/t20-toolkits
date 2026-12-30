/**
 * Poderes de grupo (Heróis de Arton p. 92 a 95) — ganchos no Foundry (regras em grupo-rules.js). As perguntas ("gastar 2 PM
 * para...") são as reações do catálogo com `grupo: true`; aqui fica o que acontece depois do "Usar" e o que é automático.
 * O mestre ativo grava, porque quase tudo mexe na ficha de outro jogador.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml, fold, hasPower, messageItem, usedCost } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { gmCall, isActiveGM, registerGmAction } from '../core/socket.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { rectOf, tokenOf } from '../mesa/janela.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { enabled } from './poderes-actions.js';
import { helpBonus } from './efeitos-rules.js';
import { oneUse, rollSkill } from './efeitos-actions.js';
import { alliesOf, distance, groupMates, offerReactions } from './reacoes.js';
import { CHARISMA, barrage, brightest, sharePool, sharedHealing, splitEqual, staleBarrage, wallOf } from './grupo-rules.js';

const log = error => console.error('[T20 Toolkit] Poderes de grupo:', error);
const change = (key, value, mode = 2) => ({ key, mode, value: String(value), priority: null });
const flagOf = (e, key) => e?.flags?.[MODULE_ID]?.[key];
const effectsWith = (actor, key) => [...(actor?.effects ?? [])].filter(e => flagOf(e, key) !== undefined);
const drop = (actor, list) => (list.length ? actor.deleteEmbeddedDocuments('ActiveEffect', list.map(e => e.id)) : null);
const actorFrom = async uuid => { const d = await fromUuid(uuid); return d?.actor ?? d ?? null; };
const near = (a, b, max = 9) => { const d = distance(a, b); return d === null || d <= max; };
const hasShield = actor => [...(actor?.items ?? [])].some(i => i.type === 'equipamento' && i.system?.tipo === 'escudo' && (i.system.equipado || i.system.equipado2?.slot));
const sceneActors = () => [...new Set([...(canvas?.scene?.tokens ?? [])].map(t => t.actor).filter(Boolean))];

/** Escolhe aliados com o poder numa lista de caixas. Devolve as fichas marcadas ou null. */
async function pickMates(actor, power, text) {
  const mates = groupMates(actor, power);
  if (!mates.length) { ui.notifications.info(`${power}: ninguém mais na cena tem este poder.`); return null; }
  const ids = await toolkitDialog().wait({
    window: { title: power }, rejectClose: false,
    content: `<p>${escapeHtml(text)}</p>${mates.map(t => `<label><input type="checkbox" name="m" value="${t.actor.uuid}" checked> ${escapeHtml(t.name)}</label>`).join('')}`,
    buttons: [{ action: 'ok', label: 'Confirmar', default: true, callback: (_e, b) => [...b.form.querySelectorAll('[name="m"]:checked')].map(i => i.value) }, { action: 'nao', label: 'Cancelar', callback: () => null }]
  });
  return Array.isArray(ids) ? mates.filter(t => ids.includes(t.actor.uuid)) : null;
}

/* ---------- usar o poder ---------- */

const USE = {
  async 'Ajuda do Amador'(actor) {
    const target = [...(game.user?.targets ?? [])][0];
    const skills = sheetSkills(actor);
    const key = await toolkitDialog().wait({
      window: { title: 'Ajuda do Amador' }, rejectClose: false,
      content: `<label>Perícia (o mestre aprova) <select name="k">${skills.map(s => `<option value="${s.key}">${escapeHtml(s.label)} ${s.value >= 0 ? '+' : ''}${s.value}</option>`).join('')}</select></label>`,
      buttons: [{ action: 'ok', label: 'Rolar', default: true, callback: (_e, b) => b.form.elements.k.value }, { action: 'nao', label: 'Cancelar', callback: () => null }]
    });
    if (!key) return;
    const total = await rollSkill(actor, key, 'Ajuda do Amador', 'contra CD 10');
    if (total === null) return;
    const n = helpBonus(total);
    if (n) await gmCall('grupo.poder', { kind: 'amador', uuid: actor.uuid, n, alvo: target?.name ?? '' });
    await postCard(actor, { tool: 'poderes', tone: n ? 'success' : 'error', title: n ? `+${n} no ataque dos aliados contra ${target?.name ?? 'o inimigo'}` : 'Não atrapalhou o inimigo', subtitle: actor.name, note: 'Por 1 rodada, para os aliados com o poder (Heróis de Arton p. 92).' });
  },
  async 'Conselhos Salvadores'(actor) {
    const me = tokenOf(actor)?.document, mates = groupMates(actor, 'Conselhos Salvadores').filter(t => !me || near(t, me));
    const best = Object.entries({ fort: 'Fortitude', refl: 'Reflexos', vont: 'Vontade' }).map(([k, label]) => {
      const top = mates.map(t => ({ name: t.name, v: Number(t.actor.system?.pericias?.[k]?.value) || 0 })).sort((a, b) => b.v - a.v)[0];
      return [label, top ? `${top.v >= 0 ? '+' : ''}${top.v} (${top.name}); você tem ${Number(actor.system?.pericias?.[k]?.value) || 0}` : ''];
    });
    await postCard(actor, { tool: 'poderes', title: 'Conselhos Salvadores', subtitle: actor.name, rows: best, note: 'Role a resistência com o valor do aliado: some a diferença no teste (Heróis de Arton p. 93).' });
  },
  async 'Exército de Um Grupo Só'(actor) {
    const mates = await pickMates(actor, 'Exército de Um Grupo Só', 'Quem gastou a ação padrão e 2 PM para formar o bando com você nesta rodada?');
    if (!mates?.length) return;
    await drop(actor, effectsWith(actor, 'bando'));
    await applyTimedEffect(actor, { name: 'Exército de Um Grupo Só', img: 'icons/svg/combat.svg', changes: [change('system.modificadores.ataque.geral', 2 * mates.length)], flags: { [MODULE_ID]: { bando: mates.length } } }, 'cena');
    await postCard(actor, { tool: 'poderes', tone: 'success', title: `Bando formado: +${2 * mates.length} no ataque`, subtitle: actor.name, rows: [['No bando', mates.map(t => t.name).join(', ')]], note: 'Ataque seu que erra causa metade do dano. Se acertar por 10 ou mais, cada aliado soma o dano de um ataque dele. Eles só usam reações. Desfazer é ação livre: apague o efeito (Heróis de Arton p. 95).' });
  },
  'Espírito de União': actor => gmCall('grupo.poder', { kind: 'uniao', uuid: actor.uuid }),
  'Presença Luminosa': actor => gmCall('grupo.poder', { kind: 'presenca', uuid: actor.uuid }),
  async 'Parede de Escudos'(actor) {
    const names = await gmCall('grupo.poder', { kind: 'parede', uuid: actor.uuid });
    if (!names?.length) ui.notifications.info('Parede de Escudos: precisa de escudo e de um aliado adjacente com escudo e o mesmo poder.');
  }
};

const useOf = name => USE[Object.keys(USE).find(k => fold(k) === fold(name)) ?? ''];

/* ---------- depois do "Usar" de uma reação ---------- */

async function onReaction({ writer, actor, item, loss, allyUuid, ref, pericia }) {
  if (!writer) return;
  if (['Defesa do Mártir', 'Escudo Vivo'].includes(item?.name) && allyUuid && loss > 0) await gmCall('grupo.poder', { kind: 'martir', uuid: actor.uuid, poder: item.name, ally: allyUuid, n: loss });
  if (item?.name === 'Apontar Fraqueza') await applyTimedEffect(actor, oneUse('Apontar Fraqueza (se acertar, é crítico)', [change('criticoM', -20)], { attack: true }), '1 rodada');
  if (item?.name === 'Uma Mão Lava a Outra' && pericia) await rollSkill(actor, pericia, 'Uma Mão Lava a Outra', '(rolado de novo)');
  if (item?.name === 'Magia Comunitária') {
    const cast = game.messages.get(ref), cost = usedCost(cast, messageItem(actor, cast));
    const mates = await pickMates(actor, 'Magia Comunitária', `Quem também recebe o efeito? Cada um custa ${cost} PM.`);
    if (!mates?.length) return;
    if (cost) await actor.spendMana(cost * mates.length, 0, false);
    await postCard(actor, { tool: 'poderes', tone: 'success', title: 'Magia Comunitária', subtitle: actor.name, rows: [['Também recebem', mates.map(t => t.name).join(', ')], ['Pago a mais', `${cost * mates.length} PM`]], note: 'Se for sustentada, cada um paga a própria manutenção (Heróis de Arton p. 95).' });
  }
}

/* ---------- o que o mestre grava ---------- */

const GM = {
  async amador(actor, { n, alvo }) {
    for (const t of groupMates(actor, 'Ajuda do Amador')) await applyTimedEffect(t.actor, oneUse(`Ajuda do Amador${alvo ? ` (contra ${alvo})` : ''}`, [change('ataque', Math.min(10, Math.max(1, Math.floor(Number(n) || 1))))], { attack: true }), '1 rodada');
    return true;
  },
  async martir(actor, { poder, ally, n }) {
    const other = await actorFrom(ally);
    if (!other || !hasPower(other, poder)) throw new Error(`${poder}: o aliado não tem o poder.`);
    const amount = Math.max(0, Math.floor(Number(n) || 0)), a = other.system.attributes.pv, b = actor.system.attributes.pv;
    const back = Math.min(amount, Math.max(0, (Number(a.max) || 0) - (Number(a.value) || 0)));
    await other.update({ 'system.attributes.pv.value': (Number(a.value) || 0) + back }, { t20tkReaction: true });
    await actor.update({ 'system.attributes.pv.value': (Number(b.value) || 0) - amount }, { t20tkReaction: true });
    await postCard(actor, { tool: 'poderes', tone: 'warning', title: `${actor.name} sofreu ${amount} no lugar de ${other.name}`, note: `${poder}: se ${actor.name} tiver redução contra o dano, devolva a diferença (Heróis de Arton p. 94).` });
    return true;
  },
  async uniao(actor) {
    await drop(actor, effectsWith(actor, 'uniao'));
    await applyTimedEffect(actor, { name: 'Espírito de União', img: 'icons/svg/heal.svg', changes: [], flags: { [MODULE_ID]: { uniao: true } }, description: '<p>PV somados com os dos outros no Espírito de União. Apague em todos no fim da cena: o Toolkit divide o que sobrou.</p>' }, 'cena');
    await syncUnion();
    return true;
  },
  async presenca(actor) {
    await drop(actor, effectsWith(actor, 'presenca'));
    await applyTimedEffect(actor, { name: 'Presença Luminosa', img: 'icons/svg/sun.svg', changes: [], flags: { [MODULE_ID]: { presenca: true } } }, 'cena');
    const list = sceneActors().filter(a => effectsWith(a, 'presenca').length);
    // O valor de cada um sem o próprio bônus da Presença.
    const own = a => Object.fromEntries(CHARISMA.map(k => [k, (Number(a.system?.pericias?.[k]?.value) || 0) - (Number(effectsWith(a, 'presenca')[0]?.changes.find(c => c.key === `system.pericias.${k}.bonus`)?.value) || 0)]));
    const plan = brightest(list.map(a => ({ id: a.uuid, skills: own(a) })));
    for (const p of plan) await effectsWith(list.find(a => a.uuid === p.id), 'presenca')[0].update({ changes: Object.entries(p.plus).map(([k, v]) => change(`system.pericias.${k}.bonus`, v)) });
    await postCard(null, { tool: 'poderes', title: 'Presença Luminosa', rows: [['Compartilham Carisma', list.map(a => a.name).join(', ')]], note: list.length > 1 ? 'Até o fim da cena (Heróis de Arton p. 95).' : 'Falta outro personagem usar o poder.' });
    return true;
  },
  async parede(actor) {
    const wall = wallNow(actor);
    if (!wall.length) return [];
    for (const a of wall) if (!effectsWith(a, 'parede').length) await applyTimedEffect(a, { name: 'Parede de Escudos', img: 'icons/svg/shield.svg', changes: [change('system.attributes.defesa.bonus', 5), change('system.tracos.resistencias.dano.bonus', 5)], flags: { [MODULE_ID]: { parede: true } } }, 'cena');
    await postCard(actor, { tool: 'poderes', tone: 'success', title: 'Parede de escudos', rows: [['Na parede', wall.map(a => a.name).join(', ')]], note: '+5 na Defesa e RD 5 enquanto ficarem adjacentes; quem se afasta sai sozinho (Heróis de Arton p. 95).' });
    return wall.map(a => a.name);
  }
};

/** Quem forma parede com `actor` agora: escudo, poder e adjacência. `only`: só quem já está na parede. */
function wallNow(actor, only = false) {
  const tokens = (canvas?.tokens?.placeables ?? []).filter(t => t.actor && hasShield(t.actor) && hasPower(t.actor, 'Parede de Escudos') && (!only || effectsWith(t.actor, 'parede').length));
  const ids = wallOf(actor.uuid, Object.fromEntries(tokens.map(t => [t.actor.uuid, rectOf(t)])));
  return tokens.map(t => t.actor).filter(a => ids.includes(a.uuid));
}

async function runGm({ kind, uuid, ...data }, user) {
  const actor = await actorFrom(uuid);
  if (!GM[kind] || !actor) throw new Error('Poder de grupo desconhecido.');
  if (!(user?.isGM || actor.testUserPermission(user, 'OWNER'))) throw new Error('Você não controla esse personagem.');
  const power = { amador: 'Ajuda do Amador', uniao: 'Espírito de União', presenca: 'Presença Luminosa', parede: 'Parede de Escudos' }[kind] ?? data.poder;
  if (!['Defesa do Mártir', 'Escudo Vivo'].includes(power) && kind === 'martir') throw new Error('Poder de grupo desconhecido.');
  if (!hasPower(actor, power) || !groupMates(actor, power).length) throw new Error(`${power}: precisa de outro personagem com o mesmo poder na cena.`);
  return GM[kind](actor, data);
}

const poolOf = a => ({ id: a.uuid, pv: Number(a.system?.attributes?.pv?.value) || 0, max: Number(a.system?.attributes?.pv?.max) || 1 });
let sharing = false;

/** Reparte os PV de quem está no Espírito de União. `end`: divide igualmente. */
async function syncUnion(list = sceneActors().filter(a => effectsWith(a, 'uniao').length), end = false) {
  if (sharing || list.length < 2) return;
  sharing = true;
  try {
    const plan = (end ? splitEqual : sharePool)(list.map(poolOf));
    for (const p of plan) {
      const a = list.find(x => x.uuid === p.id);
      if ((Number(a.system.attributes.pv.value) || 0) !== p.pv) await a.update({ 'system.attributes.pv.value': p.pv }, { t20tkReaction: true, t20tkUniao: true });
    }
  } finally { sharing = false; }
}

/* ---------- acontecimentos (mestre ativo) ---------- */

async function onDamage({ writer, message, actor: target, mult, lost }) {
  if (!writer || !enabled()) return;
  const source = ChatMessage.getSpeakerActor(message?.speaker ?? {});
  if (!source || source === target) return;
  if (mult < 0 && hasPower(source, 'Saúde Coletiva') && hasPower(target, 'Saúde Coletiva')) {
    const dice = (message.rolls ?? []).filter(r => r?.options?.type === 'damage').flatMap(r => r.dice ?? []).reduce((n, d) => n + (Number(d.number) || 0), 0);
    const pv = target.system.attributes.pv, extra = Math.min(sharedHealing(dice), Math.max(0, (Number(pv.max) || 0) - (Number(pv.value) || 0)));
    if (extra) {
      await target.update({ 'system.attributes.pv.value': (Number(pv.value) || 0) + extra });
      await postCard(source, { tool: 'poderes', tone: 'success', title: `Saúde Coletiva: +${extra} PV em ${target.name}`, note: '+2 por dado de cura (Heróis de Arton p. 95).' });
    }
  }
  if (mult > 0 && lost > 0 && hasPower(source, 'Barragem de Golpes')) {
    for (const t of groupMates(source, 'Barragem de Golpes')) {
      const old = effectsWith(t.actor, 'barragem').find(e => flagOf(e, 'barragem').alvo === target.uuid);
      const state = barrage(old ? { [target.uuid]: flagOf(old, 'barragem') } : {}, target.uuid, { round: game.combat?.round ?? 0, level: actorLevel(t.actor) })[target.uuid];
      const data = { name: `Barragem de Golpes (+${state.n} contra ${target.name})`, changes: [change('dano', state.n)] };
      if (old) await old.update({ ...data, [`flags.${MODULE_ID}.barragem`]: { alvo: target.uuid, ...state } });
      else {
        const base = oneUse(data.name, data.changes, { attack: true, spell: true, power: true }, 'icons/svg/sword.svg');
        await applyTimedEffect(t.actor, { ...base, flags: { tormenta20: base.flags.tormenta20, [MODULE_ID]: { barragem: { alvo: target.uuid, ...state } } } }, 'cena');
      }
    }
  }
}

async function onRoundStart({ round, combat }) {
  if (!isActiveGM() || !enabled()) return;
  for (const actor of sceneActors()) {
    const stale = effectsWith(actor, 'barragem').filter(e => !Object.keys(staleBarrage({ x: flagOf(e, 'barragem') }, round)).length);
    await drop(actor, stale);
    if (Number(round) === 1 && hasPower(actor, 'Bote Coletivo') && [...(combat?.combatants ?? game.combat?.combatants ?? [])].some(c => c.actor === actor)) {
      const n = groupMates(actor, 'Bote Coletivo').length;
      if (n) await applyTimedEffect(actor, { name: `Bote Coletivo (+${n} na 1ª rodada)`, img: 'icons/svg/wing.svg', changes: [change('system.modificadores.pericias.geral', n), change('system.attributes.cd', n)] }, '1 rodada');
    }
  }
}

/** Iniciativa do Bote Coletivo: entra quando o personagem entra no combate. */
async function onCombatant(combatant) {
  const actor = combatant.actor;
  if (!isActiveGM() || !enabled() || !hasPower(actor, 'Bote Coletivo') || effectsWith(actor, 'bote').length) return;
  const n = groupMates(actor, 'Bote Coletivo').length;
  if (n) await applyTimedEffect(actor, { name: 'Bote Coletivo (Iniciativa)', img: 'icons/svg/wing.svg', changes: [change('system.pericias.inic.bonus', n)], flags: { [MODULE_ID]: { bote: true } } }, 'cena');
}

/** Agarrou ou derrubou num teste oposto do Toolkit: pergunta aos aliados com Abrir a Guarda. */
async function onOpposed({ writer, test, winner }) {
  if (!writer || !['agarrar', 'derrubar'].includes(test?.maneuver) || winner !== test.a) return;
  const a = await fromUuid(test.a.uuid), foe = await fromUuid(test.b.uuid), doc = a?.documentName === 'Token' ? a : tokenOf(a)?.document;
  if (!doc) return;
  for (const ally of alliesOf(doc)) await offerReactions(ally.actor, { trigger: 'aliadoManobra', ally: doc.name, allyUuid: doc.actor?.uuid, victim: foe?.name, ref: `man:${test.a.uuid}:${Date.now()}`, dist: distance(ally, foe) });
}

let moveTimer = null;
function onMove(_doc, changed) {
  if (!isActiveGM() || !('x' in changed || 'y' in changed)) return;
  clearTimeout(moveTimer);
  moveTimer = setTimeout(async () => {
    try { for (const a of sceneActors()) if (effectsWith(a, 'parede').length && !wallNow(a, true).length) await drop(a, effectsWith(a, 'parede')); } catch (error) { log(error); }
  }, 600);
}

let installed = false;
export function installPoderesGrupo() {
  if (installed) return;
  installed = true;
  registerGmAction('grupo.poder', runGm);
  Hooks.on(hookName('roll'), ({ writer, actor, item }) => { if (writer && enabled() && item?.type === 'poder' && actor?.isOwner) Promise.resolve(useOf(item.name)?.(actor, item)).catch(error => { log(error); ui.notifications.warn(error.message); }); });
  Hooks.on(hookName('reactionUsed'), p => { onReaction(p).catch(log); });
  Hooks.on(hookName('damageApplied'), p => { onDamage(p).catch(log); });
  Hooks.on(hookName('roundStart'), p => { onRoundStart(p).catch(log); });
  Hooks.on(hookName('opposedResult'), p => { onOpposed(p).catch(log); });
  Hooks.on('createCombatant', c => { onCombatant(c).catch(log); });
  Hooks.on('updateToken', onMove);
  Hooks.on('updateActor', (actor, change, options) => {
    if (isActiveGM() && !options?.t20tkUniao && foundry.utils.hasProperty(change, 'system.attributes.pv.value') && effectsWith(actor, 'uniao').length) syncUnion().catch(log);
  });
  Hooks.on('deleteActiveEffect', effect => {
    if (!isActiveGM() || flagOf(effect, 'uniao') === undefined || !effect.parent) return;
    // Acabou para o primeiro: divide igualmente entre todos e encerra.
    const list = [...new Set([effect.parent, ...sceneActors().filter(a => effectsWith(a, 'uniao').length)])];
    if (list.length < 2) return;
    syncUnion(list, true).then(async () => { for (const a of list) await drop(a, effectsWith(a, 'uniao')); }).catch(log);
  });
}

