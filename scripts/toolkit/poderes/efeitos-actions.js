/**
 * Poderes que agem sozinhos fora da janela de uso — ganchos no Foundry (regras em efeitos-rules.js). Cada um só faz algo
 * na ficha que tem o poder com aquele nome. O interruptor é o mesmo dos outros poderes ("Poderes: automações").
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, actorPowers, escapeHtml, fold, hasPower, messageItem, spellCircle } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { spendActorUse, usesUsed } from '../core/events.js';
import { gmCall, registerGmAction } from '../core/socket.js';
import { grantTemp } from '../core/temporarios.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { canSystemRoll, systemSkillRoll } from '../core/system-roll.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { isMeleeWeapon } from '../mesa/janela-rules.js';
import { currentPlace } from '../mestre/lugares-actions.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { enabled } from './poderes-actions.js';
import { FLAG as AURA_FLAG } from './aura-modelo-rules.js';
import {
  DISHONOR, DISTINCTION_POWERS, acidDamage, aristocratPM, bringLight, countPowers, helpBonus, magibelicaDC, medicineDice, repairPlan, spillsBowl, wantedPenalty, wynllaDiscount
} from './efeitos-rules.js';

const log = error => console.error('[T20 Toolkit] Poderes automáticos:', error);
const change = (key, value, mode = 2) => ({ key, mode, value: String(value), priority: null });
const powerNames = actor => actorPowers(actor).map(p => p.name);
const isDaizenshi = actor => powerNames(actor).some(n => /^aristocrata dai.?zenshi/.test(fold(n)));
const mine = userId => userId === game.user?.id;
const powerCount = (actor, id, self) => countPowers(powerNames(actor), DISTINCTION_POWERS[id], self);

/** Efeito de uso para a janela de teste ou de ataque: some depois de usado (`umaVez`) ou no fim da duração. */
export const oneUse = (name, changes, targets, img = 'icons/svg/upgrade.svg') => ({
  name, img, type: 'base', disabled: false, transfer: false, changes,
  flags: { tormenta20: { onuse: true, self: false, attack: false, skill: false, ability: false, power: false, spell: false, consumable: false, aumenta: false, custo: '', items: '', ...targets }, [MODULE_ID]: { umaVez: true } }
});

/** Teste de perícia pela janela do sistema, já no chat. Devolve o total ou null (janela fechada). */
export async function rollSkill(actor, key, title, describe = '') {
  const value = sheetSkills(actor).find(s => s.key === key)?.value ?? 0;
  const roll = canSystemRoll(actor, key) ? await systemSkillRoll(actor, key) : await new Roll(`1d20 + ${value}`).evaluate();
  if (!roll) return null;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'poderes', title, result: `${roll.total}${describe ? ` ${describe}` : ''}` }), flags: { [MODULE_ID]: { roll: { kind: 'pericia', key } } } });
  return roll.total;
}

async function askNumber(title, text, { value = 1, min = 1, max = null } = {}) {
  const n = await toolkitDialog().wait({
    window: { title }, rejectClose: false,
    content: `<label>${text} <input type="number" name="n" value="${value}" min="${min}" ${max === null ? '' : `max="${max}"`} step="1" autofocus></label>`,
    buttons: [{ action: 'ok', label: 'Confirmar', default: true, callback: (_e, b) => Number(b.form.elements.n.value) }, { action: 'nao', label: 'Cancelar', callback: () => null }]
  });
  return Number.isFinite(n) && n >= min ? Math.min(Math.floor(n), max ?? Infinity) : null;
}

/* ---------- usar o poder ---------- */

const USE = {
  async 'trazemos a luz'(actor, item) {
    const old = /igual ao n.{1,8}mero de poderes/.test(item.system?.description?.value ?? '');
    const total = await rollSkill(actor, 'guer', 'Trazemos a Luz');
    if (total === null) return;
    const r = bringLight(total + (old ? powerCount(actor, 'cavaleiro-do-corvo', '') : 0), { old });
    await grantTemp(actor, { id: 'trazemos-a-luz', nome: 'Trazemos a Luz', pv: r.pv, expira: 'cena' });
    if (r.bonus) await applyTimedEffect(actor, { name: 'Trazemos a Luz', img: item.img, changes: [change('system.modificadores.ataque.geral', r.bonus), change('system.modificadores.dano.geral', r.bonus)] }, 'cena');
    await postCard(actor, { tool: 'poderes', tone: 'success', title: 'Trazemos a Luz', subtitle: actor.name, rows: [['PV temporários', String(r.pv)], ['Ataque e dano', `+${r.bonus}`]], note: r.ignora ? 'Até o fim da cena, ignora a imunidade a acertos críticos e ataques furtivos dos inimigos.' : 'Até o fim da cena.' });
  },
  async rendicao(actor) {
    const roll = await new Roll('1d4').evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'poderes', title: 'Rendição', result: `${roll.total} PM temporários` }) });
    await grantTemp(actor, { id: 'rendicao', nome: 'Rendição', pm: roll.total, soma: true });
  },
  async 'canalizar reparos'(actor) {
    const a = actor.system.attributes, state = { pv: a.pv.value, pvMax: a.pv.max, pm: (Number(a.pm.value) || 0) + (Number(a.pm.temp) || 0) };
    const max = repairPlan(state, Infinity).pm;
    if (!max) { ui.notifications.info(`${actor.name}: PV cheios ou sem PM.`); return; }
    const want = await askNumber('Canalizar Reparos', `PM para gastar (5 PV cada, até ${max})`, { value: max, max });
    if (!want) return;
    const r = repairPlan(state, want);
    await actor.spendMana(r.pm, 0, false);
    await actor.update({ 'system.attributes.pv.value': (Number(actor.system.attributes.pv.value) || 0) + r.pv });
    await postCard(actor, { tool: 'poderes', tone: 'success', title: 'Canalizar Reparos', subtitle: actor.name, rows: [['Gastou', `${r.pm} PM`], ['Recuperou', `${r.pv} PV`]], note: 'Ação completa (JdA p. 27).' });
  },
  async 'conjuracao magibelica'(actor) {
    const pm = await askNumber('Conjuração Magibélica', 'Custo em PM da magia, com aprimoramentos', { value: 1, min: 0 });
    if (pm === null) return;
    const before = usesUsed(actor, 'magibelica', 'cena'), cd = magibelicaDC(pm, before);
    const total = await rollSkill(actor, 'mist', 'Conjuração Magibélica', `contra CD ${cd}`);
    if (total === null) return;
    await spendActorUse(actor, 'magibelica', { per: 'cena', max: 99 });
    const ok = total >= cd;
    // Cumulativo: quem já está fatigado fica exausto. Imunidade não impede.
    if (!ok) await applyCondition(actor, actor.statuses?.has?.('fatigado') ? 'exausto' : 'fatigado', { duracao: 'cena', ignorarImunidade: true });
    await postCard(actor, { tool: 'poderes', tone: ok ? 'success' : 'error', title: ok ? 'A técnica se aplica à magia' : 'Falhou: fatigado até o fim da cena', subtitle: actor.name, rows: [['Teste', `${total} contra CD ${cd}`], ['Próximo uso', 'CD +5 nesta cena']], note: 'A execução da magia aumenta em um passo na versão atual (Heróis de Arton p. 179).' });
  },
  async 'presente de wynlla'(actor, item) {
    const spells = [...actor.items].filter(i => i.type === 'magia' && spellCircle(i) === 1 && ['arc', 'uni'].includes(i.system?.tipo));
    if (!spells.length) { ui.notifications.info('Presente de Wynlla pede uma magia arcana de 1º círculo na ficha.'); return; }
    const now = item.flags?.[MODULE_ID]?.magia ?? '';
    const pick = await toolkitDialog().wait({
      window: { title: 'Presente de Wynlla' }, rejectClose: false,
      content: `<label>Magia escolhida <select name="m">${spells.map(s => `<option ${s.name === now ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></label><p>O total dos aprimoramentos dela custa 1 PM a menos.</p>`,
      buttons: [{ action: 'ok', label: 'Escolher', default: true, callback: (_e, b) => b.form.elements.m.value }, { action: 'nao', label: 'Cancelar', callback: () => null }]
    });
    if (pick) await item.setFlag(MODULE_ID, 'magia', pick);
  },
  async 'igual ao lar'(actor) {
    const names = await gmCall('poderes.lar', { uuid: actor.uuid });
    await postCard(actor, { tool: 'poderes', tone: 'success', title: 'Lar provisório', subtitle: actor.name, rows: [['+1 em perícias', names.join(', ')]], note: 'Vale por um dia, enquanto estiverem no lar: quem sair desliga o efeito. O descanso ali já conta sozinho (Guia de Deuses Menores p. 23).' });
  },
  async 'etiqueta a toda hora'(actor) {
    const total = await rollSkill(actor, 'nobr', 'Etiqueta a Toda Hora', 'contra CD 10');
    if (total === null) return;
    const n = helpBonus(total);
    if (n) await gmCall('poderes.ajuda', { uuid: actor.uuid, tokenUuid: tokenDoc(actor)?.uuid ?? '', n });
    await postCard(actor, { tool: 'poderes', tone: n ? 'success' : 'error', title: n ? `Ajuda de +${n} para cada aliado` : 'Não ajudou', subtitle: actor.name, note: 'Cada aliado em alcance curto usa em um teste de perícia até o fim da cena: a opção aparece na janela do teste dele (Guia de Deuses Menores p. 29).' });
  },
  async 'manutencao sagrada'(actor) {
    const craft = sheetSkills(actor).find(s => /oficio.*armeiro/.test(fold(s.label)));
    if (!craft) { ui.notifications.warn('Manutenção Sagrada pede Ofício (armeiro).'); return; }
    const total = await rollSkill(actor, craft.key, 'Manutenção Sagrada', 'contra CD 10');
    if (total === null) return;
    const n = helpBonus(total);
    await actor.deleteEmbeddedDocuments('ActiveEffect', [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.manutencao).map(e => e.id));
    if (n) await applyTimedEffect(actor, { name: 'Manutenção Sagrada', img: 'icons/svg/shield.svg', changes: [change('system.attributes.defesa.bonus', n)], flags: { [MODULE_ID]: { manutencao: n } } }, '1 dia');
    await postCard(actor, { tool: 'poderes', tone: n ? 'success' : 'error', title: n ? `Armadura ajustada: +${n} na Defesa` : 'O ajuste não deu bônus', subtitle: actor.name, note: 'Cai 1 a cada ataque que atinge você. Se tirar a armadura, desligue o efeito (Guia de Deuses Menores p. 30).' });
  }
};

/** Nome do poder → o que o Toolkit faz quando ele é usado (o começo do nome vale: "Conjuração Magibélica: Raio"). */
export const useHandler = name => { const n = fold(name).replace(/[’`]/g, "'"); return USE[Object.keys(USE).find(k => n.startsWith(k)) ?? ''] ?? null; };

const tokenDoc = actor => actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;

/** Mestre: a ajuda da Etiqueta a Toda Hora vai para os aliados em alcance curto. */
async function giveHelp({ uuid, tokenUuid, n }, user) {
  const actor = await fromUuid(uuid), doc = tokenUuid ? await fromUuid(tokenUuid) : null;
  if (!actor || !(user?.isGM || actor.testUserPermission(user, 'OWNER')) || !hasPower(actor, 'Etiqueta a Toda Hora')) throw new Error('Sem permissão.');
  const { alliesOf, distance } = await import('./reacoes.js');
  const bonus = Math.min(10, Math.max(1, Math.floor(Number(n) || 0)));
  const names = [];
  for (const ally of doc ? alliesOf(doc) : []) {
    const d = distance(ally, doc);
    if (d !== null && d > 9) continue;
    await applyTimedEffect(ally.actor, oneUse(`Etiqueta a Toda Hora (+${bonus})`, [change('roll', bonus)], { skill: true, ability: true }), 'cena');
    names.push(ally.name);
  }
  return names;
}

/** Mestre: +1 em perícias para o grupo no lar provisório (Igual ao Lar). */
async function makeHome({ uuid }, user) {
  const actor = await fromUuid(uuid);
  if (!actor || !(user?.isGM || actor.testUserPermission(user, 'OWNER')) || !hasPower(actor, 'Igual ao Lar')) throw new Error('Sem permissão.');
  const { groupMembers } = await import('../grupo/grupo-actions.js');
  const members = groupMembers(), list = members.some(m => m.id === actor.id) ? members : [actor, ...members];
  for (const m of list) {
    const old = [...m.effects].filter(e => e.flags?.[MODULE_ID]?.lar).map(e => e.id);
    if (old.length) await m.deleteEmbeddedDocuments('ActiveEffect', old);
    await applyTimedEffect(m, { name: 'Igual ao Lar', img: 'icons/svg/house.svg', changes: [change('system.modificadores.pericias.geral', 1)], flags: { [MODULE_ID]: { lar: true } } }, '1 dia');
  }
  return list.map(m => m.name);
}

/* ---------- acontecimentos ---------- */

async function onRoll({ writer, actor, item, kinds = [], key, message, attack }) {
  if (!writer || !actor?.isOwner || !enabled()) return;
  if (item?.type === 'poder') await useHandler(item.name)?.(actor, item);
  // Efeito de um uso só: gasto na rolagem.
  const used = (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description));
  const spent = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.umaVez && used.includes(fold(e.name)));
  if (spent.length) await actor.deleteEmbeddedDocuments('ActiveEffect', spent.map(e => e.id));
  if (kinds.includes('pericia') && DISHONOR.includes(key) && isDaizenshi(actor)) await actor.setFlag(MODULE_ID, 'desonra', true);
  if (attack && used.some(n => n.startsWith('ataque pesado'))) await heavyAttack(actor, message, attack, item);
  if (item?.type === 'magia') await wynllaRefund(actor, item, message);
}

/** Ataque Pesado (JdA p. 124): pagou o PM e acertou, o total do ataque vale como o teste de derrubar ou empurrar. */
async function heavyAttack(actor, message, attack, weapon) {
  const targets = (message.flags?.[MODULE_ID]?.ataque?.targets ?? []).filter(t => Number.isFinite(Number(t.defesa)) && t.defesa !== null && attack.total >= Number(t.defesa));
  if (targets.length !== 1) return;
  const maneuver = await toolkitDialog().wait({
    window: { title: 'Ataque Pesado' }, rejectClose: false, content: `<p>Acertou ${escapeHtml(targets[0].name)}. O resultado do ataque (${attack.total}) vale como o teste de manobra.</p>`,
    buttons: [{ action: 'derrubar', label: 'Derrubar' }, { action: 'empurrar', label: 'Empurrar' }, { action: 'nao', label: 'Agora não', callback: () => null }]
  });
  if (!['derrubar', 'empurrar'].includes(maneuver)) return;
  const { requestOpposed, opposedOf } = await import('../testes/testes-actions.js');
  const card = await requestOpposed({ actor: tokenDoc(actor) ?? actor, target: await fromUuid(targets[0].uuid), maneuver, weapon, title: `Ataque Pesado: ${maneuver}` });
  const side = opposedOf(card);
  if (!side || side.winner) return;
  await gmCall('testes.oposto', { messageId: card.id, which: 'a', total: attack.total, bonus: Number(actor.system?.pericias?.luta?.value) || 0 });
}

/** Presente de Wynlla: devolve o desconto nos aprimoramentos. A magia escolhida fica numa flag do poder. */
async function wynllaRefund(actor, item, message) {
  const power = [...actor.items].find(i => i.type === 'poder' && fold(i.name) === 'presente de wynlla');
  if (!power || !['arc', 'uni'].includes(item.system?.tipo)) return;
  const base = Number(item.system?.ativacao?.custo) || 0, cost = Number(message?.flags?.tormenta20?.itemData?.ativacao?.custo) || 0;
  const attrs = actor.system?.atributos ?? {}, attr = Number(attrs[item.system?.atributo || actor.system?.attributes?.conjuracao]?.value) || 0;
  const n = wynllaDiscount({ chosen: fold(power.flags?.[MODULE_ID]?.magia ?? '') === fold(item.name), inWynlla: currentPlace() === 'wynlla', attr, extras: cost - base });
  if (!n) return;
  await actor.spendMana(n, 0, true);
  await postCard(actor, { tool: 'poderes', title: `Presente de Wynlla: +${n} PM de volta`, subtitle: item.name, note: 'Desconto nos aprimoramentos (Atlas de Arton p. 111).' });
}

async function onDamage({ writer, message, actor: target, mult, lost }) {
  if (!writer || !(mult > 0) || !enabled()) return;
  const attacker = ChatMessage.getSpeakerActor(message?.speaker ?? {});
  if (!attacker || attacker === target) return;
  const weapon = messageItem(attacker, message), melee = weapon?.type === 'arma' && isMeleeWeapon(weapon.system);
  if (lost > 0 && hasPower(target, 'Feroz')) {
    const old = [...target.effects].filter(e => e.flags?.[MODULE_ID]?.feroz).map(e => e.id);
    if (old.length) await target.deleteEmbeddedDocuments('ActiveEffect', old);
    // O efeito do poder já dá +2; aqui entra o que falta para +4. Armas corpo a corpo e de arremesso.
    await applyTimedEffect(target, { ...oneUse('Feroz: sofreu dano (+2)', [change('dano', 2)], { attack: true }, 'icons/svg/blood.svg'), flags: { tormenta20: oneUse('', [], { attack: true }).flags.tormenta20, [MODULE_ID]: { feroz: true } } }, 'até o fim do seu próximo turno');
  }
  if (melee && lost > 0 && hasPower(target, 'Sangue Ácido')) {
    const n = acidDamage(target.getRollData?.()?.Tormenta ?? 1);
    const roll = await new Roll(`${n}[acido]`, {}, { type: 'damage' }).evaluate();
    await attacker.applyDamageV2(roll, 1);
    await postCard(target, { tool: 'poderes', tone: 'warning', title: `Sangue Ácido: ${n} de ácido em ${attacker.name}`, subtitle: target.name, note: 'Já aplicado, com a redução do atacante (JdA p. 137).' });
  }
  if (weapon?.type === 'arma') {
    const kept = [...target.effects].find(e => e.flags?.[MODULE_ID]?.manutencao);
    if (kept) {
      const n = Number(kept.flags[MODULE_ID].manutencao) - 1;
      if (n > 0) await kept.update({ changes: [change('system.attributes.defesa.bonus', n)], [`flags.${MODULE_ID}.manutencao`]: n });
      else await kept.delete();
    }
  }
}

async function onOpposed({ writer, test, loser }) {
  if (!writer || !enabled() || !test?.maneuver || loser !== test.b) return;
  const diff = (Number(test.results.a?.total) || 0) - (Number(test.results.b?.total) || 0);
  if (!spillsBowl(test.maneuver, diff)) return;
  const doc = await fromUuid(loser.uuid), actor = doc?.actor ?? doc;
  if (!powerNames(actor).some(n => /^tigela d.?agua/.test(fold(n)))) return;
  await applyCondition(actor, 'enjoado', { ignorarImunidade: true });
  await postCard(actor, { tool: 'poderes', tone: 'warning', title: 'A Tigela D’água derramou', subtitle: actor.name, note: 'Enjoado até encher de novo: ação padrão e uma fonte de água. Tire a condição quando encher (Ameaças de Arton p. 158).' });
}

/** Depois do descanso: PM do Aristocrata, sonho inspirador e o lar do Igual ao Lar. */
async function onNightRest({ actor, modificador }) {
  if (!actor?.isOwner || !enabled()) return;
  if (isDaizenshi(actor)) {
    const pm = aristocratPM(actorLevel(actor));
    if (actor.flags?.[MODULE_ID]?.desonra) await actor.unsetFlag(MODULE_ID, 'desonra');
    else if (pm) await grantTemp(actor, { id: 'aristocrata-daizenshi', nome: "Aristocrata Dai'zenshi", pm, expira: 'dia' });
  }
  if (Number(modificador) >= 1 && hasPower(actor, 'Sono Reparador')) {
    const dream = await toolkitDialog().confirm({
      window: { title: `${actor.name}: Sono Reparador` }, rejectClose: false,
      content: '<p>O descanso já veio um passo melhor. Trocar por um sonho inspirador (+1d6 em um teste de perícia até o fim do dia)?</p><p>Se trocar, tire à mão os PV ou PM que vieram a mais.</p>'
    });
    if (dream) await applyTimedEffect(actor, oneUse('Sonho inspirador (+1d6)', [change('roll', '1d6')], { skill: true }, 'icons/svg/sleep.svg'), '1 dia');
  }
}

/* ---------- aura do Procurado Vivo ou Morto ---------- */

/** Põe na ficha o efeito-aura (o dono não sofre nada; quem está em alcance curto sofre). */
export async function syncWanted(actor) {
  if (!actor?.isOwner) return null;
  const power = [...actor.items].find(i => i.type === 'poder' && ['procurado vivo ou morto', 'procurado, vivo ou morto'].includes(fold(i.name)));
  const old = [...actor.effects].find(e => e.flags?.[MODULE_ID]?.procurado);
  if (!power) return old ? old.delete() : null;
  const n = wantedPenalty(powerCount(actor, 'chapeu-preto', 'Procurado Vivo ou Morto'));
  if (old?.flags[MODULE_ID].procurado === n) return old;
  const aura = { radius: 9, who: 'todos', outros: [change('system.attributes.defesa.bonus', n), change('system.modificadores.dano.geral', n)] };
  if (old) return old.update({ [`flags.${MODULE_ID}.procurado`]: n, [`flags.${MODULE_ID}.${AURA_FLAG}`]: aura });
  const [created] = await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: 'Procurado Vivo ou Morto', img: power.img, type: 'base', origin: power.uuid, changes: [], disabled: false,
    description: `<p>Quem está em alcance curto sofre ${n} na Defesa e nas rolagens de dano. Medo: desligue o efeito em cena sem combate, e apague a cópia de quem for imune (Heróis de Arton p. 147).</p>`,
    flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { procurado: n, [AURA_FLAG]: aura } }
  }]);
  return created;
}

/* ---------- Medicina ---------- */

/**
 * Medicina (JdA p. 117): ação completa, Cura CD 15, uma vez por dia em cada criatura. `alvo`: token ou ficha (sem nada,
 * o alvo marcado, senão o próprio personagem). Devolve os PV curados ou null.
 */
export async function medicine(actor, alvo = null) {
  if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.');
  const doc = alvo ?? [...(game.user?.targets ?? [])][0]?.document ?? actor, target = doc?.actor ?? doc;
  if (usesUsed(target, 'medicina', 'dia')) { ui.notifications.warn(`${target.name} já recebeu Medicina hoje.`); return null; }
  const local = target.isOwner;
  if (!local && !game.users?.activeGM) throw new Error(`Curar ${target.name} precisa de um mestre conectado.`);
  const total = await rollSkill(actor, 'cura', `Medicina em ${target.name}`, 'contra CD 15');
  if (total === null) return null;
  const payload = { uuid: target.uuid, healer: actor.uuid, total };
  return local ? healByMedicine(payload, game.user) : gmCall('poderes.medicina', payload);
}

/** Cura da Medicina: confere quem cuida e o uso do dia, rola os dados pelo total do teste e sobe os PV. */
async function healByMedicine({ uuid, healer, total }, user) {
  const [doc, who] = await Promise.all([fromUuid(uuid), healer ? fromUuid(healer) : null]), target = doc?.actor ?? doc, actor = who?.actor ?? who;
  if (!target || !actor) throw new Error('Alvo não encontrado.');
  if (!(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error(`Você não controla ${actor.name}.`);
  const use = await spendActorUse(target, 'medicina', { per: 'dia', max: 1 });
  if (!use.ok) throw new Error(`${target.name} já recebeu Medicina hoje.`);
  const dice = Math.min(medicineDice(total), 20);
  if (!dice) return 0;
  const bonus = hasPower(actor, 'Médico de Campo') ? Math.max(0, Number(actor.system?.atributos?.sab?.value) || 0) : 0;
  const roll = await new Roll(`${dice}d6${bonus ? ` + ${bonus}` : ''}`).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'poderes', title: `Medicina em ${target.name}`, result: `${roll.total} PV`, tone: 'success' }) });
  const pv = target.system.attributes.pv, cur = Number(pv.value) || 0;
  await target.update({ 'system.attributes.pv.value': Math.max(cur, Math.min(Number(pv.max) || 0, cur + roll.total)) });
  return roll.total;
}

let installed = false;
export function installEfeitosAutomaticos() {
  if (installed) return;
  installed = true;
  registerGmAction('poderes.ajuda', giveHelp);
  registerGmAction('poderes.medicina', healByMedicine);
  registerGmAction('poderes.lar', makeHome);
  Hooks.on(hookName('roll'), p => { onRoll(p).catch(log); });
  Hooks.on(hookName('damageApplied'), p => { onDamage(p).catch(log); });
  Hooks.on(hookName('opposedResult'), p => { onOpposed(p).catch(log); });
  Hooks.on('t20Toolkit.nightRest', p => { onNightRest(p).catch(log); });
  const power = (item, _change, userId) => { if (mine(userId) && item.type === 'poder' && item.parent?.documentName === 'Actor') setTimeout(() => syncWanted(item.parent).catch(log), 150); };
  Hooks.on('createItem', power);
  Hooks.on('deleteItem', power);
}
