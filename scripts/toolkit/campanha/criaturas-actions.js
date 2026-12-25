/** Licantropos, vampiros, Masaru, aço sillariano, kum'shrak e a Maldição do Menestrel na mesa (regras em criaturas-rules.js). */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, actorPowers, fold, hasPower, messageItem } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { clock, spendActorUse, usesLeft } from '../core/events.js';
import { gmCall, isActiveGM, registerGmAction } from '../core/socket.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { registerDefenseModifier } from '../ataques/ataques-actions.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { oneUse, rollSkill } from '../poderes/efeitos-actions.js';
import { triggerHazard } from '../perigos/perigos-actions.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { actorsOf, askForm, checkField, note, numberField, registerTool, requireGM, selectField } from '../mestre/ferramentas-actions.js';
import {
  DIET, FORMS, KUM, LYCAN, MASARU, MINSTREL, QUALITIES, blessingCount, cleanQualities, dietChanges, doseHarm, doseLimit, isDivine, kumStage, lycanDC, lycanNight, minstrelRound, shardCost, thirstDays
} from './criaturas-rules.js';

const log = error => console.error('[T20 Toolkit] Criaturas:', error);
const flag = (doc, k) => doc?.flags?.[MODULE_ID]?.[k];
const path = (k, op = '==') => `flags.${MODULE_ID}.${op}${k}`;
const change = ({ key, value, mode = 2 }) => ({ key, mode, value: String(value), priority: null });
const die = async formula => (await new Roll(formula).evaluate()).total;
const owned = actor => { if (!actor?.isOwner) throw new Error('T20 Toolkit: você não controla essa ficha.'); return actor; };
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
const passive = (name, changes, text, flags, img = 'icons/svg/upgrade.svg') => ({ name, img, description: `<p>${text}</p>`, changes: changes.map(change), flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: flags } });
const weaponItem = ({ name, dice, type, crit = 2, img = 'icons/svg/pawprint.svg', extra = {} }) => ({
  name, type: 'arma', img,
  system: {
    equipado: 1, espacos: 0, qtd: 1, preco: 0, criticoM: 20, criticoX: crit, proficiencia: 'simples', proposito: 'corpo-a-corpo', empunhadura: 'uma',
    rolls: [{ name: 'Ataque', key: 'ataque0', type: 'ataque', parts: [['1d20', '', ''], ['luta', '', ''], ['0', '', '']], versatil: '' }, { name: 'Dano', key: 'dano1', type: 'dano', parts: [[dice, type, ''], ['@for', '', '']], versatil: '' }], ...extra
  }
});

/* ---------- licantropos ---------- */

const FORM = 'formaLicantropo', LYCAN_TESTS = 'licantropiaTestes';
export const formOf = actor => [...(actor?.effects ?? [])].map(e => flag(e, FORM)).find(Boolean) ?? '';

export async function revertForm(actor) {
  owned(actor);
  const fx = [...actor.effects].filter(e => flag(e, FORM)).map(e => e.id), items = [...actor.items].filter(i => flag(i, FORM)).map(i => i.id);
  if (fx.length) await actor.deleteEmbeddedDocuments('ActiveEffect', fx);
  if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
  return fx.length > 0;
}
/** Assume a forma ('hibrida' ou 'lobo'). `forced`: a maldição transformou, sem gastar PM. */
export async function takeForm(actor, id, { forced = false } = {}) {
  owned(actor);
  const f = FORMS[id];
  if (!f) throw new Error('Forma desconhecida. Use hibrida ou lobo.');
  if (!forced) {
    if (!hasPower(actor, 'Controlar Licantropia')) throw new Error(`${actor.name} não tem o poder Controlar Licantropia.`);
    if ((Number(actor.system.attributes.pm.value) || 0) + (Number(actor.system.attributes.pm.temp) || 0) < LYCAN.pm) throw new Error(`Precisa de ${LYCAN.pm} PM.`);
  }
  await revertForm(actor);
  if (!forced) await actor.spendMana(LYCAN.pm, 0, false);
  const walk = Number(actor.system.attributes?.movement?.walk?.value ?? actor.system.attributes?.movement?.walk) || 9;
  await actor.createEmbeddedDocuments('ActiveEffect', [passive(f.label, [...f.changes, ...(f.speed ? [{ key: 'system.attributes.movement.walk.bonus', value: f.speed - walk }] : [])], `${f.text} (${LYCAN.book})`, { [FORM]: id }, 'icons/svg/pawprint.svg')]);
  await actor.createEmbeddedDocuments('Item', f.weapons.map((w, i) => ({ ...weaponItem(w), name: `${w.name}${f.weapons.filter(x => x.name === w.name).length > 1 ? ` ${i}` : ''}`, flags: { [MODULE_ID]: { [FORM]: id } } })));
  await postCard(actor, { tool: 'poderes', tone: forced ? 'error' : 'success', title: `${actor.name}: ${f.label.toLowerCase()}`, note: `${forced ? 'Transformação involuntária: fica sob controle do mestre até o amanhecer. ' : `Ação completa e ${LYCAN.pm} PM. `}${f.text} (${LYCAN.book})` });
  return id;
}
/** Testa a transformação numa noite. `joined`: participou da violência. */
export async function lycanTest(actor, { joined = false } = {}) {
  const tests = Number(flag(actor, LYCAN_TESTS)) || 0, control = hasPower(actor, 'Controlar Licantropia'), will = Number(actor.system?.pericias?.vont?.value) || 0;
  const roll = await new Roll(`${control ? '2d20kh' : '1d20'} ${signed(will - (joined ? 5 : 0))}`).evaluate();
  const r = lycanNight({ rolls: [roll.total], tests });
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'poderes', title: 'Licantropia', result: `${r.total} contra CD ${r.dc}: ${r.ok ? 'resistiu' : 'vai se transformar'}`, tone: r.ok ? 'success' : 'error' }) });
  await actor.update({ [`flags.${MODULE_ID}.${LYCAN_TESTS}`]: r.tests });
  if (!r.ok) await takeForm(actor, 'hibrida', { forced: true });
  return r;
}
async function askLycan(uuids) {
  const [actor] = await actorsOf(uuids), now = formOf(actor);
  const data = await askForm(`Licantropia: ${actor.name}`, `${selectField('op', 'O que houve', [['viu', `Presenciou violência: Vontade CD ${lycanDC(flag(actor, LYCAN_TESTS))}`], ['participou', 'Participou da violência: o mesmo teste, com −5'], ...(hasPower(actor, 'Controlar Licantropia') ? Object.entries(FORMS).map(([k, f]) => [k, `Assumir ${f.label.toLowerCase()} (${LYCAN.pm} PM)`]) : []), ...(now ? [['voltar', 'Voltar à forma humanoide']] : [])])}${note(`Aversão a mitral: +1 de dano por dado de armas de mitral, e 1d6 PV por rodada vestindo ou empunhando mitral. (${LYCAN.book})`)}`, 'Confirmar');
  if (!data) return null;
  if (data.op === 'voltar') return revertForm(actor);
  return FORMS[data.op] ? takeForm(actor, data.op) : lycanTest(actor, { joined: data.op === 'participou' });
}

/* ---------- vampiros ---------- */

const VAMP = 'vampiro', GROUND = 'chamadoDasTrevas', ANIMAL = 'sangueAnimal', DOSES = 'dosesDeSangue';
export const isVampire = actor => !!flag(actor, VAMP) || hasPower(actor, 'Sede de Sangue') || /vampir/.test(fold(actor?.system?.detalhes?.raca ?? ''));
const blessings = actor => blessingCount(actorPowers(actor).map(p => p.name));
const vampState = actor => ({ dose: clock().dia, ...(flag(actor, VAMP) ?? {}) });
const dropFlagged = async (actor, key) => { const ids = [...actor.effects].filter(e => flag(e, key)).map(e => e.id); if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids); };

/** Vampiro bebe uma dose. `kind`: humanoide, animal, espirito ou monstro; `tier`: patamar do espírito. */
export async function feed(actor, kind = 'humanoide', { tier = 1, victim = null } = {}) {
  requireGM();
  if (!DIET[kind]) throw new Error(`Sangue desconhecido. Use ${Object.keys(DIET).join(', ')}.`);
  await actor.update({ [path(VAMP)]: { ...vampState(actor), dose: clock().dia, fome: false } });
  await dropFlagged(actor, ANIMAL);
  if (kind === 'animal') { await applyCondition(actor, 'fraco', { duracao: 'permanente', ignorarImunidade: true }); await actor.setFlag(MODULE_ID, ANIMAL, true); }
  else if (flag(actor, ANIMAL)) { const { removeCondition } = await import('../condicoes/condicoes-actions.js'); await removeCondition(actor, 'fraco', { motivo: 'Dieta de Sangue' }); await actor.unsetFlag(MODULE_ID, ANIMAL); }
  const changes = dietChanges(kind, tier);
  if (changes.length) await applyTimedEffect(actor, { name: `Sangue de ${DIET[kind].label.toLowerCase()}`, img: 'icons/svg/blood.svg', description: `<p>${DIET[kind].text}</p>`, changes: changes.map(change) }, '1 dia');
  let harm = '';
  if (victim) {
    const week = Math.floor(clock().dia / 7), old = flag(victim, DOSES), n = (old?.week === week ? old.n : 0) + 1;
    await victim.update({ [path(DOSES)]: { week, n } });
    const cond = doseHarm(n, victim.system?.tracos?.tamanho);
    if (cond) await applyCondition(victim, cond, { duracao: 'permanente', ignorarImunidade: true });
    harm = `${victim.name}: ${n}ª dose da semana (aguenta ${doseLimit(victim.system?.tracos?.tamanho)})${cond ? `, ficou ${cond}` : ''}.`;
  }
  await postCard(actor, { tool: 'mestre', title: `${actor.name} bebeu sangue`, rows: [['Origem', DIET[kind].label], ['Próxima dose', `em até ${thirstDays(blessings(actor))} dia(s)`], ['Vítima', harm]], note: `${DIET[kind].text} (Bestiário de Arton p. 163)` });
}
/** Dormiu ou não na terra: sem isso, −1 em perícias por bênção. */
export async function groundRest(actor, slept = true) {
  requireGM();
  await dropFlagged(actor, GROUND);
  if (!slept) await actor.createEmbeddedDocuments('ActiveEffect', [passive('Chamado das Trevas', [{ key: 'system.modificadores.pericias.geral', value: -blessings(actor) }], 'Não repousou na terra: −1 em perícias por bênção vampírica, até repousar.', { [GROUND]: true }, 'icons/svg/tombstone.svg')]);
  return slept;
}
/** Uma rodada no sol: ofuscado e 1d6 PV por bênção. */
export async function sunRound(uuids) {
  requireGM();
  const { applyBatch } = await import('../mestre/mestre-actions.js');
  for (const actor of await actorsOf(uuids)) {
    await applyCondition(actor, 'ofuscado', { duracao: '1 rodada', ignorarImunidade: true });
    const hit = await applyBatch([actor.uuid], { modo: 'dano', valor: `${blessings(actor)}d6`, tipo: 'perda' });
    await postCard(actor, { tool: 'mestre', tone: 'error', title: `${actor.name} sob o sol`, rows: [['Perde', `${hit.total} PV`], ['Condição', 'ofuscado']], note: 'A cada rodada de luz solar direta (Bestiário de Arton p. 163).' });
  }
}
async function askVampire(uuids) {
  const actors = await actorsOf(uuids), actor = actors.find(isVampire) ?? actors[0], victim = actors.find(a => a !== actor) ?? null;
  const n = blessings(actor), since = clock().dia - vampState(actor).dose;
  const data = await askForm(`Vampiro: ${actor.name}`, `${note(`${n} bênção(ões). ${flag(actor, VAMP) ? `Última dose há ${since} dia(s); aguenta ${thirstDays(n)}.` : 'Sede ainda não acompanhada: começa quando beber.'}${victim ? ` Vítima marcada: ${victim.name}.` : ' Marque também a vítima para contar as doses dela.'}`)}
    ${selectField('op', 'O que houve', [...Object.entries(DIET).map(([k, d]) => [k, `Bebeu sangue: ${d.label}`]), ['terra', 'Repousou na terra'], ['cama', 'Dormiu fora da terra'], ['sol', 'Uma rodada sob o sol'], ['parar', 'Parar de acompanhar']])}${numberField('tier', 'Patamar do espírito', 1, { min: 1 })}`, 'Confirmar');
  if (!data) return null;
  if (DIET[data.op]) return feed(actor, data.op, { tier: data.tier, victim });
  if (data.op === 'sol') return sunRound([actor.uuid]);
  if (data.op === 'parar') return actor.unsetFlag(MODULE_ID, VAMP);
  return groundRest(actor, data.op === 'terra');
}
async function thirst(p) {
  if (!isActiveGM() || !p) return;
  for (const actor of game.actors.filter(a => flag(a, VAMP))) {
    const s = vampState(actor);
    if (clock().dia - s.dose <= thirstDays(blessings(actor))) continue;
    await postCard(actor, { whisper: 'gm', tool: 'mestre', tone: 'error', title: `${actor.name} está com sede de sangue`, note: 'Passou do prazo: sofre os efeitos de fome, mesmo imune (Bestiário de Arton p. 163).' });
    await triggerHazard([actor.uuid], 'fome').catch(log);
  }
}

/* ---------- Masaru ---------- */

const MAS = 'masaru';
async function askMasaru(uuids) {
  const [actor] = await actorsOf(uuids), level = Number(flag(actor, MAS)) || 0;
  const data = await askForm(`Masaru com ${actor.name}`, `${selectField('level', 'Nível do parceiro', MASARU.levels.map((l, i) => [i, `${l}: ${MASARU.text[i]}`]), level)}${selectField('jutsu', 'Mahou-jutsu agora (mestre, 1 por cena)', [['', 'Nenhum'], ...Object.entries(MASARU.jutsu)])}${note(`Tarefas. Veterano: ${MASARU.tasks[1]} Mestre: ${MASARU.tasks[2]}`)}`, 'Confirmar');
  if (!data) return null;
  return masaru(actor, Number(data.level), data.jutsu);
}
export async function masaru(actor, level = 0, jutsu = '') {
  requireGM();
  await dropFlagged(actor, MAS);
  await actor.update({ [`flags.${MODULE_ID}.${MAS}`]: level });
  const flags = { [MAS]: true };
  await actor.createEmbeddedDocuments('ActiveEffect', [passive(`Parceiro: Masaru (${MASARU.levels[level]})`, [{ key: 'system.modificadores.ataque.cac', value: 2 }], `${MASARU.text.slice(0, level + 1).join(' ')} (${MASARU.book})`, flags)]);
  if (level >= 1) { const use = oneUse('Masaru: +3d6 elemental (1 por rodada)', [change({ key: 'dano', value: '3d6[eletricidade]' })], { attack: true }); use.flags[MODULE_ID] = flags; await actor.createEmbeddedDocuments('ActiveEffect', [use]); }
  if (!jutsu) return level;
  if (level < 2) throw new Error('Mahou-jutsu só com Masaru mestre.');
  if (!(await spendActorUse(actor, 'masaru-jutsu', { per: 'cena', max: 1 })).ok) throw new Error('Já usou um mahou-jutsu nesta cena.');
  const rows = [];
  if (jutsu === 'espirito') { const n = await die('1d6'); await applyCondition(actor, 'invisivel', { duracao: `${n} rodadas` }).catch(log); rows.push(['Dura', `${n} rodada(s)`]); }
  if (jutsu === 'corpo') { const { applyBatch } = await import('../mestre/mestre-actions.js'), hit = await applyBatch([actor.uuid], { modo: 'cura', valor: '6d8' }); rows.push(['Cura', `${hit.total} PV`]); }
  if (jutsu === 'mente') await applyTimedEffect(actor, { name: 'Mente Ausente', img: 'icons/svg/upgrade.svg', changes: [change({ key: 'system.modificadores.ataque.geral', value: 2 }), change({ key: 'system.pericias.vont.bonus', value: 2 })] }, 'cena');
  if (jutsu === 'toque') { const n = await die('1d4'), sab = Number(actor.system?.atributos?.sab?.value) || 0; rows.push(['Ao acertar', `Fortitude CD ${10 + Math.floor(actorLevel(actor) / 2) + sab} ou paralisado por ${n} rodada(s)`]); }
  await postCard(actor, { tool: 'poderes', title: 'Mahou-jutsu', subtitle: actor.name, rows, note: `${MASARU.jutsu[jutsu]}. (${MASARU.book})` });
  return level;
}

/* ---------- aço sillariano ---------- */

const SHARD = 'acoSillariano';
const shardItems = actor => [...(actor?.items ?? [])].filter(i => flag(i, SHARD) && (i.system?.equipado || i.system?.equipado2?.slot));
const describeActor = a => ({ tipo: a?.system?.detalhes?.tipo ?? '', nome: a?.name ?? '', raca: a?.system?.detalhes?.raca ?? '', deus: a?.system?.detalhes?.divindade ?? '' });
const against = (item, foe) => isDivine(describeActor(foe), !!flag(item, SHARD)?.antidevoto);

async function writeQualities(item, q) {
  const old = [...item.effects].filter(e => flag(e, SHARD)).map(e => e.id);
  if (old.length) await item.deleteEmbeddedDocuments('ActiveEffect', old);
  await item.update({ [path(SHARD)]: q });
  const uses = QUALITIES.filter(x => q[x.id] && x.use).flatMap(x => x.use(q[x.id]));
  if (uses.length) await item.createEmbeddedDocuments('ActiveEffect', [{ ...oneUse('Aço sillariano: contra criatura divina', uses.map(([key, value]) => change({ key, value })), { self: true, attack: true }, 'icons/svg/sun.svg'), flags: { tormenta20: oneUse('', [], { self: true, attack: true }).flags.tormenta20, [MODULE_ID]: { [SHARD]: true } } }]);
}
/** Escolhe um item da ficha e as qualidades. `smith`: já é um item pronto, então pede os dois testes (CD 20). */
export async function forgeShards(actor) {
  owned(actor);
  const items = [...actor.items].filter(i => ['arma', 'equipamento'].includes(i.type));
  if (!items.length) throw new Error('A ficha não tem arma nem acessório.');
  const chosen = await askForm('Aço sillariano', `${selectField('id', 'Item', items.map(i => [i.id, `${i.name}${flag(i, SHARD) ? ' (já é de aço sillariano)' : ''}`]))}${numberField('shards', 'Estilhas que o personagem tem', 10)}`, 'Seguinte');
  const item = chosen && actor.items.get(chosen.id);
  if (!item) return null;
  const now = flag(item, SHARD) ?? {}, weapon = item.type === 'arma';
  const data = await askForm(`Qualidades: ${item.name}`, `${QUALITIES.filter(q => weapon || !q.weapon).map(q => numberField(q.id, q.label, now[q.id] ?? 0, { hint: q.text(1) })).join('')}${note('Cada compra custa 10 estilhas. Só contra criaturas divinas: abissais, celestiais, deuses, gênios, avatares e fullgori.')}`, 'Forjar');
  if (!data) return null;
  const next = cleanQualities(data, weapon), cost = shardCost(next) - shardCost(now);
  if (cost > chosen.shards) throw new Error(`Precisa de ${cost} estilhas.`);
  if (Object.keys(now).length && cost > 0) for (const [key, label] of [['arme', 'Ofício (armeiro)'], ['reli', 'Religião']]) {
    const n = await rollSkill(actor, key, `Aço sillariano: ${label}`, 'contra CD 20');
    if (n === null) return null;
    if (n < 20) return postCard(actor, { tool: 'fabricacao', tone: 'error', title: 'As estilhas não aderiram', subtitle: item.name, rows: [['Teste', `${label}: ${n} contra CD 20`]], note: 'Só um Forjador Litúrgico pode acrescentar qualidades.' });
  }
  await writeQualities(item, next);
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: `${item.name}: aço sillariano`, rows: QUALITIES.filter(q => next[q.id]).map(q => [q.label, q.text(next[q.id])]), note: `Gastou ${Math.max(0, cost)} estilhas; anote as que sobraram. Só funciona com ${actor.name}. (Revista T20 #26 p. 17)` });
  return next;
}
/** Absorção: 1 vez por cena, ao causar dano a uma criatura divina. */
async function shardDamage({ writer, message, actor: target, lost }) {
  if (!writer || !(lost > 0)) return;
  const attacker = ChatMessage.getSpeakerActor(message?.speaker ?? {});
  for (const item of attacker?.isOwner ? shardItems(attacker) : []) {
    const n = flag(item, SHARD).absorcao;
    if (!n || !against(item, target) || !usesLeft(attacker, `aco-${item.id}`, { per: 'cena', max: 1 })) continue;
    await spendActorUse(attacker, `aco-${item.id}`, { per: 'cena', max: 1 });
    await attacker.spendMana(n, 0, true);
    await postCard(attacker, { tool: 'poderes', title: `Absorção: +${n} PM`, subtitle: item.name });
  }
}

/* ---------- kum'shrak ---------- */

const KUMF = 'kumshrak';
export const kumOf = actor => [...(actor?.items ?? [])].find(i => flag(i, KUMF)) ?? null;
const kumData = s => (s.form === 'machado' ? { dice: '1d8', type: 'corte', crit: 3 } : { dice: '1d6', type: 'impacto', crit: 2 });
async function writeKum(item, kills, quiet = false) {
  const before = flag(item, KUMF), s = kumStage(kills), d = kumData(s), old = kumStage(before.kills ?? 0);
  const update = { [path(KUMF)]: { ...before, kills: s.kills } };
  if (s.form !== old.form || quiet) {
    const { rolls, criticoX } = weaponItem({ name: '', ...d }).system;
    if (s.form === 'osso') rolls[0].parts[2][0] = '-2';
    Object.assign(update, { 'system.rolls': rolls, 'system.criticoX': criticoX });
  }
  await item.update(update);
  if (!quiet && (s.form !== old.form || s.upgrades !== old.upgrades)) await postCard(item.actor, { tool: 'poderes', tone: 'warning', title: s.form !== old.form ? `O kum'shrak virou ${s.label}` : 'O kum’shrak ganhou uma melhoria', rows: [['Mortes', String(s.kills)], ['Melhorias', `${s.upgrades} de 4`], ['Próxima mudança', s.next ? `${s.next} mortes` : '']], note: s.upgrades > old.upgrades ? `Escolha uma melhoria comum ou exclusiva: ${Object.values(KUM.own).join('; ')}. (${KUM.book})` : KUM.book });
  return s;
}
async function askKum(uuids) {
  const [actor] = await actorsOf(uuids), item = kumOf(actor);
  if (!item) {
    const [made] = await actor.createEmbeddedDocuments('Item', [{ ...weaponItem({ name: "Kum'shrak", dice: '1d6', type: 'impacto', img: 'icons/svg/bones.svg', extra: { proficiencia: 'exotica', espacos: 1 } }), flags: { [MODULE_ID]: { [KUMF]: { kills: 0, own: [] } } } }]);
    await writeKum(made, 0, true);
    return postCard(actor, { tool: 'poderes', title: `${actor.name} recebeu um kum'shrak`, note: `Um osso grande, arma improvisada. Cresce com as mortes: 1, 5, 10, 20, 40 e 80. (${KUM.book})` });
  }
  const now = flag(item, KUMF), s = kumStage(now.kills);
  const data = await askForm("Kum'shrak", `${note(`${s.label}, ${s.kills} morte(s), ${s.upgrades} melhoria(s) para usar.`)}${numberField('kills', 'Mortes', s.kills)}${Object.entries(KUM.own).map(([k, t]) => checkField(k, t, (now.own ?? []).includes(k))).join('')}`, 'Salvar');
  if (!data) return null;
  const own = Object.keys(KUM.own).filter(k => data[k]), after = kumStage(data.kills);
  if (own.length > after.upgrades) throw new Error(`Só ${after.upgrades} melhoria(s) com ${after.kills} mortes.`);
  await item.update({ [path(KUMF)]: { ...now, own } });
  return writeKum(item, data.kills);
}
/** O kum'shrak acertou: melhorias próprias. Matou: conta a vítima. */
async function kumDamage({ writer, message, actor: target, lost }) {
  if (!writer || !(lost > 0) || !target) return;
  const attacker = ChatMessage.getSpeakerActor(message?.speaker ?? {}), item = attacker && messageItem(attacker, message), k = flag(item, KUMF);
  if (!k || !item.actor || target === attacker) return;
  await gmCall('campanha.kumshrak', { item: item.uuid, target: target.uuid });
}
async function kumHit({ item: ref, target: tref }, user) {
  const item = await fromUuid(ref), found = await fromUuid(tref), target = found?.actor ?? found, k = flag(item, KUMF), actor = item?.actor;
  if (!k || !target || !(user?.isGM || actor.testUserPermission(user, 'OWNER'))) return null;
  const dc = 10 + Math.floor((actorLevel(actor) || Number(actor.system?.attributes?.nd) || 0) / 2) + (Number(actor.system?.atributos?.for?.value) || 0);
  for (const [id, cond] of [['eviscerador', 'sangrando'], ['necrotico', 'fraco']]) if ((k.own ?? []).includes(id)) {
    const r = await rollAsOwner(target, { formula: `1d20 ${signed(Number(target.system?.pericias?.fort?.value) || 0)}`, tool: 'poderes', title: KUM.own[id].split(':')[0], label: 'Fortitude', dc });
    if (!r.success) await applyCondition(target, cond, { duracao: 'permanente' });
  }
  if ((k.own ?? []).includes('peconhento')) { const { applyBatch } = await import('../mestre/mestre-actions.js'); await applyBatch([target.uuid], { modo: 'dano', valor: '1d6', tipo: 'perda' }); }
  const pv = Number(target.system?.attributes?.pv?.value) || 0, dead = target.type === 'character' ? !!target.statuses?.has?.('morto') : pv <= 0;
  if (dead && !(k.victims ?? []).includes(target.uuid)) {
    await item.update({ [path(KUMF)]: { ...k, victims: [...(k.victims ?? []), target.uuid].slice(-60) } });
    await writeKum(item, (Number(k.kills) || 0) + 1);
  }
  return true;
}

/* ---------- Maldição do Menestrel ---------- */

const CURSED = 'menestrelMaldito';
const isMinstrel = actor => actorPowers(actor).some(p => /menestrel maldito|^sorriso tragico|^tecnica endiabrada|^musica: nota azul/.test(fold(p.name)));
async function minstrelTurn(p) {
  const actor = p?.actor;
  if (!p?.writer || actor?.type !== 'character' || !isMinstrel(actor)) return;
  const scene = clock().cena, old = flag(actor, CURSED), s = old?.cena === scene ? old : { cena: scene, count: 0, safe: false };
  if ((Number(actor.system.attributes.pv.value) || 0) > 0 || s.safe || actor.statuses?.has?.('morto')) return;
  const r = await rollAsOwner(actor, { formula: `1d20 ${signed(Number(actor.system?.atributos?.sab?.value) || 0)}`, tool: 'poderes', title: 'O Estranho de Azul', label: 'Sabedoria', dc: MINSTREL.dc });
  if (r.success) { await actor.update({ [path(CURSED)]: { ...s, safe: true } }); return postCard(actor, { tool: 'poderes', tone: 'success', title: `${actor.name} evitou o Estranho de Azul`, note: `Não testa de novo até cair a 0 PV outra vez. (${MINSTREL.book})` }); }
  const n = minstrelRound(s.count);
  await actor.update({ [path(CURSED)]: { ...s, count: n.count } });
  if (n.dies) await applyCondition(actor, 'morto', { ignorarImunidade: true });
  return postCard(actor, { tool: 'poderes', tone: 'error', title: n.dies ? `O Estranho de Azul levou ${actor.name}` : 'O Estranho de Azul se aproxima', rows: [['Rodadas nesta cena', `${n.count} de ${MINSTREL.rounds}`]], note: `${n.dies ? 'Morreu e nunca pode ser revivido. ' : ''}(${MINSTREL.book})` });
}
/** Dano com 0 PV ou menos: o teste volta a valer. */
async function minstrelHurt({ writer, actor, lost }) {
  const s = flag(actor, CURSED);
  if (writer && lost > 0 && s?.safe && (Number(actor.system?.attributes?.pv?.value) || 0) <= 0 && actor.isOwner) await actor.update({ [path(CURSED)]: { ...s, safe: false } });
}

let installed = false;
export function installCriaturas() {
  if (installed) return;
  installed = true;
  registerGmAction('campanha.kumshrak', (payload, user) => kumHit(payload ?? {}, user));
  registerTool({ id: 'licantropo', group: 'Personagens', label: 'Licantropo', hint: 'Formas, teste da noite e volta ao normal.', book: LYCAN.book, needs: 1, run: askLycan });
  registerTool({ id: 'vampiro', group: 'Personagens', label: 'Vampiro: sangue, terra e sol', hint: 'Sede, tipos de sangue, sol e descanso no solo natal.', book: 'Bestiário de Arton p. 162', needs: 1, run: askVampire });
  registerTool({ id: 'masaru', group: 'Personagens', label: 'Parceiro Masaru', hint: 'Põe o parceiro na cena, com o bônus do nível dele.', book: MASARU.book, needs: 1, run: askMasaru });
  registerTool({ id: 'estilhas', group: 'Itens', label: 'Aço sillariano', hint: 'Compra qualidades contra criaturas divinas com estilhas.', book: 'Revista T20 #26 p. 17', needs: 1, run: async uuids => forgeShards((await actorsOf(uuids))[0]) });
  registerTool({ id: 'kumshrak', group: 'Itens', label: "Kum'shrak", hint: 'Mortes, melhorias e poderes da arma.', book: KUM.book, needs: 1, run: askKum });
  registerDefenseModifier(({ attacker, target }) => shardItems(target?.actor).filter(i => flag(i, SHARD).defesa && against(i, attacker?.actor)).map(i => ({ value: 2 * flag(i, SHARD).defesa, label: `${i.name} (aço sillariano)` })));
  Hooks.on(hookName('damageApplied'), p => { for (const fn of [shardDamage, kumDamage, minstrelHurt]) fn(p).catch(log); });
  Hooks.on(hookName('turnStart'), p => { minstrelTurn(p).catch(log); });
  Hooks.on(hookName('dayPass'), p => { thirst(p).catch(log); });
  // Morto ou inconsciente, o licantropo volta à forma humanoide.
  Hooks.on('createActiveEffect', (effect, _o, userId) => { const a = effect.parent; if (userId === game.user?.id && a?.documentName === 'Actor' && formOf(a) && ['inconsciente', 'morto'].some(id => effect.statuses?.has?.(id))) revertForm(a).catch(log); });
}
