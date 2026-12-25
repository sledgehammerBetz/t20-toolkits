/**
 * Encantos que se ativam, no Foundry: cartão com um botão por encanto (ao usar a armadura, o escudo ou o esotérico, pelo
 * quadro da aba de melhorias ou por `melhorias.ativar`), e o que eles fazem depois: labaredas no início do turno, dano em
 * quem ataca, asas sustentadas. Também cuida de dano que chega na rodada seguinte, da Pena de kraken e dos encantos que
 * reagem a quem falha na resistência (Sanguessuga, Manáfaga, Trovejante). Regras em ativacoes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, isToolkitMessage, fold } from '../core/t20.js';
import { chatCard, postCard } from '../ui/chat.js';
import { hookName } from '../core/events-rules.js';
import { spendActorUse, usesLeft, readMessage } from '../core/events.js';
import { grantTemp } from '../core/temporarios.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { forgeCategory, currentUpgrades } from '../fabricacao/forja-rules.js';
import { enchantLabel, upgradeLabel } from '../fabricacao/forja-actions.js';
import { applyTimedEffect, applyCondition } from '../condicoes/condicoes-actions.js';
import { tokenDistance } from '../poderes/aura-actions.js';
import { isMeleeWeapon } from '../mesa/janela-rules.js';
import { toolkitDialog } from '../ui/dialog.js';
import { isEquipped } from './acessorios.js';
import { spendPM, startSustained, loseHP } from './encantos-chat.js';
import { ACTIVATIONS, activationsFor, enchantDC, krakenLoss } from './ativacoes-rules.js';

const CARD = 'ativacoes';
const TURN_DAMAGE = 'danoTurno';
const BLOCK = 'trovejante';
const log = error => console.error('[T20 Toolkit] Encantos:', error);
const actorOf = uuid => { const d = uuid ? fromUuidSync(uuid) : null; return d?.actor ?? d ?? null; };
const flagOf = (e, k) => e?.flags?.[MODULE_ID]?.[k];
const active = actor => [...(actor?.effects ?? [])].filter(e => !e.disabled);
const markedTokens = () => [...(game.user?.targets ?? [])].map(t => t.document).filter(Boolean);
const tokenOf = actor => actor?.token ?? actor?.getActiveTokens?.(true, true)?.[0] ?? null;

/** Itens em uso com melhoria, encanto ou material: [{ item, cat, upgrades, material, enchants }]. */
export const wornUpgrades = actor => [...(actor?.items ?? [])].filter(i => forgeCategory(i) && isEquipped(i) && i.system?.enableAutoUpgrades)
  .map(item => ({ item, cat: forgeCategory(item), ...currentUpgrades(item) }));

/** Está em uso? Ferramenta não se veste: basta estar na ficha. */
const inUse = item => isEquipped(item) || forgeCategory(item) === 'ferramenta';

/** Encantos do item que se ativam. */
export const itemActivations = item => (item?.system?.enableAutoUpgrades ? activationsFor(forgeCategory(item), currentUpgrades(item)) : []);

const useKey = (item, key) => `encanto-${key}-${item.id}`;
const labelOf = (item, key) => { const cat = forgeCategory(item); return currentUpgrades(item).upgrades.includes(key) ? upgradeLabel(cat, key) : enchantLabel(cat, key); };

/** Tokens inimigos a até `metros` de quem ativa. */
function enemiesNear(actor, metros) {
  const me = tokenOf(actor);
  if (!me) return [];
  return [...(me.parent?.tokens ?? [])].filter(t => t.id !== me.id && t.actor && t.disposition !== me.disposition && t.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL && !t.hidden && tokenDistance(me, t) <= metros + 0.01);
}

/**
 * Cartão de resistência que aplica `status` (por `dura`) em quem falhar. O efeito vai no cartão de origem, de onde o
 * pedido de resistência o lê. `marca`: para reagir ao resultado (Manáfaga, Trovejante).
 */
export async function requestCondition({ actor, item, title, key, cd, status = '', dura = 'cena', tokens = [], marca = '', text = '' }) {
  if (!tokens.length) { ui.notifications.info(`${title}: nenhum alvo no alcance.`); return null; }
  const { conditionData } = await import('../condicoes/condicoes-actions.js');
  const { postSaveRequest, targetRow } = await import('../testes/testes-actions.js');
  const effects = status ? [[await conditionData(status, dura, { origem: item?.uuid ?? actor.uuid })]] : [];
  const origin = await postCard(actor, { tool: 'fabricacao', title, subtitle: item?.name ?? '', note: text, flags: { tormenta20: { effects }, [MODULE_ID]: { encantoOrigem: true } } });
  return postSaveRequest({
    key, effect: 'anula', text, cd, item: item?.uuid ?? '', itemName: title, source: actor.uuid, sourceName: actor.name, origin: origin?.id ?? '',
    effects: effects.length, hazard: marca, targets: tokens.map(t => targetRow(t.uuid)).filter(Boolean)
  }, { speaker: ChatMessage.getSpeaker({ actor }) });
}

async function askNumber(title, label = 'PM') {
  const n = await toolkitDialog().prompt({
    window: { title }, rejectClose: false, content: '<div class="form-group"><label>${label}</label><input type="number" name="pm" min="1" step="1" value="1" autofocus></div>',
    ok: { label: 'Gastar', callback: (_e, b) => Number(b.form.elements.pm.value) || 0 }
  });
  return Math.max(0, Number(n) || 0);
}

/** Dano nos tokens marcados: quem controla aplica; senão, pede ao mestre. */
async function hurt(tokens, formula, type, title, actor) {
  const roll = await new Roll(formula, actor?.getRollData?.() ?? {}, { type: 'damage' }).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: title });
  for (const t of tokens) await damageToken(t.uuid, roll.total, type);
  return roll.total;
}
async function damageNow(uuid, total, type) {
  const target = actorOf(uuid);
  if (!target) return;
  await target.applyDamageV2(await new Roll(`${Math.max(0, Math.floor(total))}[${type}]`, {}, { type: 'damage' }).evaluate(), 1);
}
export async function damageToken(uuid, total, type = 'dano') {
  if (actorOf(uuid)?.isOwner) return damageNow(uuid, total, type);
  return gmCall('encantos.dano', { uuid, total, type });
}

/** Põe na ficha a magia que o encanto deixa lançar. */
async function giveSpell(actor, name, item) {
  if ([...actor.items].some(i => i.type === 'magia' && fold(i.name) === fold(name))) { ui.notifications.info(`${actor.name} já tem ${name}.`); return false; }
  for (const pack of game.packs) {
    if (pack.documentName !== 'Item') continue;
    const entry = [...await pack.getIndex()].find(e => e.type === 'magia' && fold(e.name) === fold(name));
    if (!entry) continue;
    const data = (await pack.getDocument(entry._id)).toObject();
    delete data._id;
    foundry.utils.setProperty(data, `flags.${MODULE_ID}.encantoDe`, item.id);
    await actor.createEmbeddedDocuments('Item', [data]);
    return true;
  }
  throw new Error(`Não achei a magia ${name} nos compêndios.`);
}

/** Ativa um encanto do item. Devolve true se funcionou (os PM só saem quando dá para usar). */
export async function activateEnchant(item, key) {
  const actor = item?.actor, def = itemActivations(item).find(a => a.key === key);
  if (!def) throw new Error('Esse item não tem esse encanto (ou a automação de melhorias dele está desligada).');
  if (!actor?.isOwner) throw new Error('Só quem controla a ficha ativa o encanto.');
  if (!inUse(item)) throw new Error(`${item.name} não está em uso.`);
  const title = `${labelOf(item, key)}: ${def.label}`;
  const marked = markedTokens();
  if (def.dano || def.puxa || def.faz === 'encadear') if (!marked.length) { ui.notifications.info(`${title}: marque o alvo (tecla T) e clique de novo.`); return false; }
  const foes = def.area ? enemiesNear(actor, def.area.metros) : [];
  if (def.area && !foes.length) { ui.notifications.info(`${title}: nenhum inimigo em alcance curto.`); return false; }
  if (def.por && !usesLeft(actor, useKey(item, key), { per: def.por })) { ui.notifications.warn(`${title}: já usado ${def.por === 'dia' ? 'hoje' : `nesta ${def.por}`}.`); return false; }
  if (def.levanta && (Number(actor.system?.attributes?.pv?.value) || 0) > 0) { ui.notifications.info(`${title}: só com 0 PV ou menos.`); return false; }
  if (def.faz === 'injetar') return (await import('./injetora.js')).useInjector(item);
  const chain = def.faz === 'encadear' ? lastSpellDamage(actor) : null;
  if (def.faz === 'encadear' && !chain) { ui.notifications.info(`${title}: não achei no chat uma magia sua com dano.`); return false; }
  const asks = def.custo || def.porCirculo;
  const cost = def.porCirculo ? def.porCirculo * Math.min(5, await askNumber(title, 'Círculo da magia')) : def.custo ? await askNumber(title) : def.pm;
  if (asks && !cost) return false;
  if (def.magia && !await giveSpell(actor, def.magia, item)) return false;
  if (!await spendPM(actor, cost)) return false;
  if (def.por) await spendActorUse(actor, useKey(item, key), { per: def.por });
  const s = actor.system ?? {}, dc = attr => enchantDC(s.attributes?.cd, s.atributos?.[attr]?.value);
  if (def.sustenta) { await startSustained(actor, item, { titulo: labelOf(item, key), pm: def.sustenta, changes: def.changes, description: def.note }); return true; }
  if (def.area) { await requestCondition({ actor, item, title, key: def.area.key, cd: dc('car'), status: def.area.status, dura: def.area.dura, tokens: foes, text: def.note }); return true; }
  if (def.puxa) { await requestCondition({ actor, item, title, key: def.puxa.key, cd: dc('for'), tokens: marked.slice(0, 1), text: def.note }); return true; }
  if (chain) { await chainSpell(actor, item, title, chain, marked[0], def.note); return true; }
  if (def.levanta) await actor.update({ 'system.attributes.pv.value': def.levanta });
  if (def.temp) await grantTemp(actor, { id: `encanto-${key}`, nome: labelOf(item, key), pv: def.temp, expira: 'cena' });
  if (def.status) await applyCondition(actor, def.status, { duracao: def.dura, origem: item.uuid });
  if (def.parceiro) await (await import('../fabricacao/ajudas-actions.js')).scenePartner(actor, { type: def.parceiro, level: 'iniciante' });
  if (def.dano) {
    const type = /\[(\w+)\]/.exec(def.dano)?.[1] ?? 'dano';
    const total = await hurt(marked.slice(0, 1), def.dano, type, title, actor);
    if (def.devolve) await heal(actor, total);
  }
  if (def.dura && !def.status) {
    for (const old of active(actor).filter(e => flagOf(e, 'ativacao') === `${item.id}.${key}`)) await old.delete();
    await applyTimedEffect(actor, {
      name: title, img: item.img, origin: item.uuid, changes: def.changes, description: def.note ?? '', disabled: false,
      flags: { tormenta20: { onuse: !!def.uso, ...(def.uso ?? {}) }, [MODULE_ID]: { ativacao: `${item.id}.${key}`, ...(def.flags ?? {}) } }
    }, def.dura);
  }
  await postCard(actor, { tool: 'fabricacao', title, subtitle: item.name, rows: cost ? [['Custo', `${cost} PM${def.acao ? `, ação ${def.acao}` : ''}`]] : [], note: def.note ?? '' });
  return true;
}

/** Última magia do personagem com rolagem de dano no chat (a leitura da mensagem), ou null. */
export function lastSpellDamage(actor) {
  for (const m of [...(game.messages ?? [])].reverse()) {
    const info = readMessage(m);
    if (info?.actor === actor && info.item?.type === 'magia' && info.damage?.total > 0) return info;
  }
  return null;
}

/** Encadeado: metade do dano da magia em outro alvo, com a resistência dela e sem os outros efeitos. */
async function chainSpell(actor, item, title, info, target, text) {
  const { buildSaveRequest, postSaveRequest } = await import('../testes/testes-actions.js');
  const types = (info.message.rolls ?? []).filter(r => r?.options?.type === 'damage').flatMap(r => r.terms ?? []).map(t => t.options?.flavor).filter(Boolean);
  const half = Math.floor(info.damage.total / 2), type = types[0] ?? 'dano';
  const roll = await new Roll(`${half}[${type}]`, {}, { type: 'damage' }).evaluate();
  const speaker = ChatMessage.getSpeaker({ actor });
  const origin = await roll.toMessage({ speaker, flavor: `${title} (${info.item.name}): metade do dano` });
  const request = buildSaveRequest(info, { targets: [target.uuid] });
  if (request) return postSaveRequest({ ...request, itemName: `${info.item.name} (${labelOf(item, 'bib-encadeado')})`, origin: origin?.id ?? '', damage: { total: half }, effects: 0 }, { speaker });
  await damageToken(target.uuid, half, type);
  return postCard(actor, { tool: 'fabricacao', title, subtitle: item.name, note: text });
}

export async function heal(actor, n) {
  const pv = actor.system?.attributes?.pv ?? {};
  return actor.update({ 'system.attributes.pv.value': Math.min(Number(pv.max) || 0, (Number(pv.value) || 0) + Math.max(0, Math.floor(n))) });
}

/** Cartão com os encantos do item que se ativam (null se não há). */
export async function postActivations(item) {
  const list = itemActivations(item);
  if (!list.length || !item.actor) return null;
  const html = `<div class="t20tk-ativ">${list.map(a => `<p><button type="button" data-t20tk-ativ="${a.key}">${escapeHtml(a.label)}${a.pm ? ` (${a.pm} PM)` : ''}</button> <small>${escapeHtml(`${labelOf(item, a.key)}. ${a.note ?? ''}`)}</small></p>`).join('')}</div>`;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: item.actor }), content: chatCard({ tool: 'fabricacao', title: 'Encantos', subtitle: item.name, html }),
    flags: { [MODULE_ID]: { [CARD]: { itemUuid: item.uuid } } }
  });
}

/* ---------- dano que chega depois ---------- */

/** O alvo sofre `formula` no início do próximo turno dele (`vezes` turnos). */
export async function delayDamage(target, { formula, nome, vezes = 1, origem = '' }) {
  return target.createEmbeddedDocuments('ActiveEffect', [{
    name: `${nome}: ${formula.replace(/\[.*\]/, '')} no próximo turno`, img: 'icons/svg/acid.svg', origin: origem || null, changes: [],
    flags: { tormenta20: { onuse: false, durationScene: true }, [MODULE_ID]: { [TURN_DAMAGE]: { formula, nome, vezes } } }
  }]);
}

async function onTurn({ writer, actor, combatant, round }) {
  if (!writer || !actor) return;
  for (const e of active(actor)) {
    const d = flagOf(e, TURN_DAMAGE), fire = flagOf(e, 'labaredas');
    if (d) {
      const roll = await new Roll(d.formula, {}, { type: 'damage' }).evaluate();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: d.nome });
      await actor.applyDamageV2(roll, 1);
      if (d.vezes > 1) await e.update({ [`flags.${MODULE_ID}.${TURN_DAMAGE}.vezes`]: d.vezes - 1 });
      else await e.delete();
    }
    if (fire) {
      const me = combatant?.token ?? tokenOf(actor);
      const near = [...(me?.parent?.tokens ?? [])].filter(t => t.id !== me.id && t.actor && !t.hidden && tokenDistance(me, t) <= 1.51);
      if (near.length) await hurt(near, fire, /\[(\w+)\]/.exec(fire)?.[1] ?? 'dano', `${e.name} (rodada ${round})`, actor);
    }
  }
}

/** Ataque corpo a corpo resolvido: arcos voltaicos devolvem dano; Pena de kraken tira PV de quem errou. */
async function onAttack({ writer, message, rows }) {
  if (!writer) return;
  const attacker = message.speakerActor, weapon = messageItem(attacker, message);
  if (!attacker || weapon?.type !== 'arma' || !isMeleeWeapon(weapon.system)) return;
  for (const r of rows ?? []) {
    const target = actorOf(r.uuid);
    if (!target || target === attacker) continue;
    for (const e of active(target)) {
      const back = flagOf(e, 'retaliar');
      if (back) await hurt([{ uuid: attacker.uuid }], back, /\[(\w+)\]/.exec(back)?.[1] ?? 'dano', `${e.name} de ${target.name}`, target);
    }
    const loss = r.verdict?.hit === false ? krakenLoss(wornUpgrades(target)) : 0;
    if (loss && attacker.isOwner) {
      await loseHP(attacker, loss);
      await postCard(target, { tool: 'fabricacao', title: `Pena de kraken: ${attacker.name} perde ${loss} PV`, note: 'Errou um ataque corpo a corpo contra você.' });
    }
  }
}

/* ---------- quem falhou na resistência ---------- */

/** Está protegido do Trovejante (já passou no teste nesta cena)? */
export const thunderProof = actor => active(actor).some(e => flagOf(e, BLOCK));

async function onSave({ writer, request, actor, passed }) {
  if (!writer || !actor) return;
  const source = actorOf(request.source);
  if (request.hazard === 'trovejante' && passed) {
    await applyTimedEffect(actor, { name: 'Não pode ser atordoado por Trovejante', img: 'icons/svg/sound.svg', flags: { [MODULE_ID]: { [BLOCK]: true } } }, 'cena');
  }
  if (passed || !source) return;
  if (request.hazard === 'manafaga') {
    const roll = await new Roll('1d4').evaluate(), pm = actor.system?.attributes?.pm ?? {};
    const n = Math.min(roll.total, Number(pm.value) || 0);
    if (n) await actor.update({ 'system.attributes.pm.value': pm.value - n });
    await grantTemp(source, { id: 'encanto-manafaga', nome: 'Manáfaga', pm: 1, soma: true, expira: 'cena' });
    await postCard(source, { tool: 'fabricacao', title: `Manáfaga: ${actor.name} perde ${n} PM`, note: 'Você recebe 1 PM temporário.' });
  }
  const item = request.item ? fromUuidSync(request.item) : null;
  if (item?.type === 'magia' && wornUpgrades(source).some(w => w.cat === 'esoterico' && w.enchants.includes('bib-sanguessuga'))) {
    if (!(await spendActorUse(source, `sanguessuga-${request.origin}`, { per: 'cena' })).ok) return;
    await grantTemp(source, { id: 'encanto-sanguessuga', nome: 'Sanguessuga', pv: 10, expira: 'cena' });
    await postCard(source, { tool: 'fabricacao', title: 'Sanguessuga: 10 PV temporários', subtitle: item.name });
  }
}

let installed = false;
export function installAtivacoes() {
  if (installed) return;
  installed = true;
  registerGmAction('encantos.dano', async ({ uuid, total, type }, user) => {
    const target = actorOf(uuid);
    if (!target || !(user?.isGM || target.testUserPermission?.(user, 'LIMITED') || target.token)) throw new Error('Alvo não encontrado.');
    return damageNow(uuid, Math.min(999, Number(total) || 0), /^\w+$/.test(type) ? type : 'dano');
  });
  Hooks.on('createChatMessage', (message, _o, userId) => {
    if (userId !== game.user.id || isToolkitMessage(message)) return;
    const actor = message.speakerActor ?? ChatMessage.getSpeakerActor(message.speaker), item = actor && messageItem(actor, message);
    if (item?.type === 'equipamento' && isEquipped(item)) postActivations(item).catch(log);
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const data = message.getFlag?.(MODULE_ID, CARD);
    if (!data) return;
    const item = fromUuidSync(data.itemUuid);
    for (const b of html.querySelectorAll('[data-t20tk-ativ]')) {
      if (!item?.actor?.isOwner) { b.disabled = true; continue; }
      b.addEventListener('click', async () => {
        b.disabled = true;
        try { await activateEnchant(item, b.dataset.t20tkAtiv); } catch (error) { ui.notifications.warn(error.message); }
        finally { b.disabled = false; }
      });
    }
  });
  Hooks.on(hookName('turnStart'), p => { onTurn(p).catch(log); });
  Hooks.on(hookName('attackResolved'), p => { onAttack(p).catch(log); });
  Hooks.on(hookName('saveResult'), p => { onSave(p).catch(log); });
}
export { ACTIVATIONS };
