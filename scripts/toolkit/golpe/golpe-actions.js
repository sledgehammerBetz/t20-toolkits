/**
 * Golpe Pessoal — ficha e uso no ataque.
 * O golpe vira um efeito de uso do Tormenta20 no personagem (flags.tormenta20.onuse + attack, custo em PM,
 * restrito às armas escolhidas por `flags.tormenta20.items`): aparece na janela de ataque da arma como o
 * Ataque Especial, e o sistema soma dano, margem, multiplicador e RD e cobra os PM.
 * O Toolkit cuida do resto: bloqueios (Perto da Morte, Golpe de Abertura, Truque Secreto, limite de PM por
 * rodada), Sacrifício, lembretes no chat e o botão "Acertou" (Campeão, Sifão, Sequencial).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorLevel } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import {
  EFFECT, normalizeBuild, golpeCost, golpeChanges, golpeNotes, golpeSummary, golpeProblems, effectName, chargedName,
  roundLimitBlock, impactPush, sifaoGain, sequencialDie, spellCost
} from './golpe-rules.js';

const STATE = 'golpeState';
const flagOf = e => e?.flags?.[MODULE_ID]?.golpe ?? null;

/* ---------- leitura da ficha ---------- */

/** Poderes Golpe Pessoal da ficha ("Golpe Pessoal" do JdA e "Golpe Pessoal (Novos Efeitos)" de Heróis de Arton). */
export const golpePowers = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder' && fold(i.name).startsWith('golpe pessoal'));

/** Armas da ficha. Arremesso = `system.proposito` "arremesso". */
export const sheetWeapons = actor => [...(actor?.items ?? [])].filter(i => i.type === 'arma')
  .map(i => ({ id: i.id, name: i.name, img: i.img, thrown: i.system?.proposito === 'arremesso' }));

export const readBuild = item => normalizeBuild(item?.getFlag?.(MODULE_ID, 'golpe') ?? item?.flags?.[MODULE_ID]?.golpe ?? {});

/** Efeitos do golpe no personagem (principal e "carregado"). */
export const golpeEffects = (actor, itemId = null) => [...(actor?.effects ?? [])].filter(e => flagOf(e) && (!itemId || flagOf(e).item === itemId));

export const hasTomo = actor => [...(actor?.items ?? [])].some(i => fold(i.name).startsWith('tomo da tecnica definitiva'));

function state(actor) { return foundry.utils.deepClone(actor?.getFlag?.(MODULE_ID, STATE) ?? {}); }

/** Cena atual: o combate em andamento, senão a cena do mapa. */
function sceneKey() { return game.combat?.started ? `combat:${game.combat.id}` : `scene:${canvas?.scene?.id ?? 'livre'}`; }

/** Acertos do Sequencial nesta cena. */
export function sequencialHits(actor, itemId) {
  const s = state(actor).seq?.[itemId];
  return s?.key === sceneKey() ? (Number(s.hits) || 0) : 0;
}

/* ---------- salvar ---------- */

function onUseFlags(b, cost) {
  return {
    onuse: true, self: false, attack: true, skill: false, ability: false, power: false, spell: false, consumable: false,
    aumenta: false, custo: String(cost), durationScene: false,
    items: b.picks.qualquer ? '' : b.weapons.join(';')
  };
}

/** Dados dos efeitos de uso: o golpe e, com Carregado, a opção "+2d8" (custo 0) marcada só quando energizou. */
export function golpeEffectData(actor, item, raw, { hits = 0 } = {}) {
  const b = normalizeBuild(raw);
  const cost = golpeCost(b).total;
  const base = {
    img: item.img || 'icons/svg/sword.svg', type: 'base', disabled: true, transfer: false,
    // A origem é o próprio personagem: assim a janela de ataque e o chat mostram o nome do golpe.
    origin: actor.uuid,
    description: golpeSummary(b)
  };
  const out = [{
    ...base, name: effectName(b.name), changes: golpeChanges(b, { hits }),
    flags: { tormenta20: onUseFlags(b, cost), [MODULE_ID]: { golpe: { item: item.id, kind: 'main', name: b.name } } }
  }];
  if (b.picks.carregado) out.push({
    ...base, name: chargedName(b.name), description: 'Carregado: marque só se gastou uma ação padrão energizando o golpe na rodada anterior.',
    changes: [{ key: 'dano', mode: 2, value: '2d8', priority: 0 }],
    flags: { tormenta20: { ...onUseFlags(b, ''), custo: '' }, [MODULE_ID]: { golpe: { item: item.id, kind: 'charged', name: b.name } } }
  });
  return out;
}

/** Grava o golpe no poder e recria os efeitos de uso no personagem. */
export async function saveGolpe(actor, item, raw) {
  const b = normalizeBuild(raw);
  const problems = golpeProblems(b, { weapons: sheetWeapons(actor) });
  if (problems.length) throw new Error(problems.join(' '));
  const clash = golpePowers(actor).find(p => p.id !== item.id && fold(readBuild(p).name) === fold(b.name));
  if (clash) throw new Error(`Já existe um golpe chamado "${b.name}".`);
  b.level = actorLevel(actor);
  await item.setFlag(MODULE_ID, 'golpe', b);
  const old = golpeEffects(actor, item.id).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  await actor.createEmbeddedDocuments('ActiveEffect', golpeEffectData(actor, item, b, { hits: sequencialHits(actor, item.id) }));
  return b;
}

export async function removeGolpe(actor, item) {
  const old = golpeEffects(actor, item.id).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  await item.unsetFlag(MODULE_ID, 'golpe');
}

/* ---------- janela de ataque ---------- */

/** Por que o golpe não pode ser usado agora (texto) ou ''. */
export function blockReason(actor, effect, { targets = [] } = {}) {
  const f = flagOf(effect);
  if (!f || f.kind !== 'main') return '';
  const item = actor.items.get(f.item);
  const b = readBuild(item);
  const pv = actor.system?.attributes?.pv ?? {};
  if (b.picks.perto && Number(pv.value) > Math.floor((Number(pv.max) || 0) / 4)) return 'Perto da Morte: só com um quarto dos PV ou menos.';
  const combat = game.combat?.started ? game.combat : null;
  if (b.picks.abertura && combat && combat.round > 1) return 'Golpe de Abertura: só no seu primeiro turno do combate.';
  const s = state(actor);
  if (b.picks.truque && targets.length) {
    const used = s.truque?.[f.item]?.key === sceneKey() ? s.truque[f.item].targets ?? [] : [];
    const again = targets.filter(t => used.includes(t.id)).map(t => t.name);
    if (again.length) return `Truque Secreto: já usado contra ${again.join(', ')} nesta cena.`;
  }
  if (combat) {
    const spent = s.round?.key === `${combat.id}:${combat.round}` ? Number(s.round.spent) || 0 : 0;
    return roundLimitBlock({ spent, cost: Number(effect.flags?.tormenta20?.custo) || 0, limit: actorLevel(actor) });
  }
  return '';
}

const userTargets = () => [...(game.user?.targets ?? [])].map(t => ({ id: t.actor?.id ?? t.id, name: t.name }));

function onAbilityDialog(app, html) {
  const actor = app?.item?.actor;
  if (!actor || app.item.type !== 'arma') return;
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  const notes = [];
  for (const input of root.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const effect = actor.effects?.get?.(input.name.split('.')[1]);
    const why = effect ? blockReason(actor, effect, { targets: userTargets() }) : '';
    if (!why) continue;
    input.checked = false;
    input.disabled = true;
    input.closest('li')?.setAttribute('title', why);
    notes.push(why);
  }
  if (notes.length) root.querySelector('form')?.insertAdjacentHTML('afterbegin', `<p class="notes">${notes.map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- uso ---------- */

const isDamageRoll = r => r?.options?.type === 'damage' || (r?.dice?.[0] && r.dice[0].faces !== 20);
const damageOf = message => (message?.rolls ?? []).filter(isDamageRoll).reduce((s, r) => s + (Number(r.total) || 0), 0);

/** Golpes usados nesta mensagem do sistema (pelas linhas de aprimoramento do cartão). */
export function usedGolpes(actor, message) {
  const used = message?.flags?.tormenta20?.onUseEffects ?? message?.flags?.['tormenta20.onUseEffects'] ?? [];
  const names = new Set(used.map(u => u?.description));
  return golpeEffects(actor).filter(e => flagOf(e).kind === 'main' && names.has(e.name));
}

async function onGolpeUsed(actor, effect, message) {
  const f = flagOf(effect);
  const item = actor.items.get(f.item);
  if (!item) return;
  const b = readBuild(item);
  const cost = Number(effect.flags?.tormenta20?.custo) || golpeCost(b).total;
  const damage = damageOf(message);
  const s = state(actor);
  const combat = game.combat?.started ? game.combat : null;
  if (combat) {
    const key = `${combat.id}:${combat.round}`;
    s.round = { key, spent: (s.round?.key === key ? Number(s.round.spent) || 0 : 0) + cost };
  }
  if (b.picks.truque) {
    const prev = s.truque?.[f.item]?.key === sceneKey() ? s.truque[f.item].targets ?? [] : [];
    s.truque = { ...(s.truque ?? {}), [f.item]: { key: sceneKey(), targets: [...new Set([...prev, ...userTargets().map(t => t.id)])] } };
  }
  if (combat || b.picks.truque) await actor.setFlag(MODULE_ID, STATE, s);

  const lines = [];
  if (b.picks.sacrificio) {
    const pv = Number(actor.system?.attributes?.pv?.value) || 0;
    await actor.update({ 'system.attributes.pv.value': pv - 10 });
    lines.push(['Sacrifício', `perdeu 10 PV (${pv} → ${pv - 10})`]);
  }
  for (const id of golpeNotes(b)) {
    const e = EFFECT[id];
    if (id === 'sacrificio' || id === 'perto' || id === 'abertura' || id === 'truque') continue;
    let text = e.text;
    if (id === 'atordoante') text = `Quem sofrer dano: Fortitude CD ${(Number(actor.system?.attributes?.cd) || 10) + (Number(actor.system?.atributos?.for?.value) || 0)} ou fica atordoado por uma rodada (uma vez por cena).`;
    if (id === 'impactante' && damage) text = `Empurra o alvo ${impactPush(damage).toLocaleString('pt-BR')} m (${damage} de dano, antes da RD).`;
    if (id === 'conjurador' && b.spell) text = `Se acertar, lance ${b.spell.uuid ? `@UUID[${b.spell.uuid}]{${b.spell.name}}` : b.spell.name} como ação livre no alvo ou no ponto atingido. Os ${spellCost(b.spell.circle)} PM da magia já estão no custo do golpe.`;
    lines.push([e.label, text]);
  }
  const campeao = hasPower(actor, 'Campeão');
  const onHit = [campeao ? `Campeão: recupera ${Math.floor(cost / 2)} PM` : '', b.picks.sifao ? `Sifão: +${sifaoGain(damage, { level: actorLevel(actor), already: sifaoSoFar(s) })} PM temporários` : '', b.picks.sequencial ? `Sequencial: próximo golpe +${sequencialDie(sequencialHits(actor, f.item) + 1)}` : ''].filter(Boolean);
  if (!lines.length && !onHit.length) return;
  const html = `${lines.length ? `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${v.includes('@UUID') ? v : escapeHtml(v)}</dd></div>`).join('')}</dl>` : ''}${onHit.length ? `<p class="t20tk-chat-note">${escapeHtml(onHit.join(' · '))}</p><button type="button" data-t20tk-golpe="hit"><i class="fa-solid fa-bullseye" inert></i> Acertou</button>` : ''}`;
  const content = chatCard({ tool: 'golpe', title: b.name, subtitle: `${cost} PM · ${golpeSummary(b)}`, html });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), content,
    flags: { [MODULE_ID]: { golpeHit: onHit.length ? { actor: actor.uuid, item: f.item, cost, damage, campeao, done: false } : null } }
  });
}

function sifaoSoFar(s) { return s.sifao?.key === sceneKey() ? Number(s.sifao.gained) || 0 : 0; }

/** Botão "Acertou": Campeão (metade dos PM), Sifão (PM temporários) e Sequencial (sobe um passo). */
export async function applyHit(message) {
  const h = message?.flags?.[MODULE_ID]?.golpeHit;
  if (!h || h.done) return null;
  const actor = await fromUuid(h.actor);
  if (!actor?.isOwner) return ui.notifications.warn('Só o dono do personagem marca o acerto.');
  const item = actor.items.get(h.item);
  const b = readBuild(item);
  const s = state(actor);
  const pm = actor.system?.attributes?.pm ?? {};
  const update = {};
  const done = [];
  if (h.campeao) {
    const back = Math.floor(h.cost / 2);
    update['system.attributes.pm.value'] = Math.min(Number(pm.max) || 0, (Number(pm.value) || 0) + back);
    done.push(`Campeão: +${back} PM`);
  }
  if (b.picks.sifao) {
    const already = sifaoSoFar(s);
    const gain = sifaoGain(h.damage, { level: actorLevel(actor), already });
    update['system.attributes.pm.temp'] = (Number(pm.temp) || 0) + gain;
    s.sifao = { key: sceneKey(), gained: already + gain };
    done.push(`Sifão: +${gain} PM temporários`);
  }
  if (!foundry.utils.isEmpty(update)) await actor.update(update);
  if (b.picks.sequencial) {
    const hits = sequencialHits(actor, h.item) + 1;
    s.seq = { ...(s.seq ?? {}), [h.item]: { key: sceneKey(), hits } };
    await setSequencial(actor, h.item, hits);
    done.push(`Sequencial: próximo golpe +${sequencialDie(hits)}`);
  }
  await actor.setFlag(MODULE_ID, STATE, s);
  const content = message.content.replace(/<button type="button" data-t20tk-golpe="hit">[\s\S]*?<\/button>/, `<p class="t20tk-chat-note"><b>Acertou.</b> ${escapeHtml(done.join(' · '))}</p>`);
  await message.update({ content, [`flags.${MODULE_ID}.golpeHit.done`]: true });
  return done;
}

/** Reescreve o dado do Sequencial no efeito do golpe. */
async function setSequencial(actor, itemId, hits) {
  const item = actor.items.get(itemId);
  const effect = golpeEffects(actor, itemId).find(e => flagOf(e).kind === 'main');
  if (!item || !effect) return;
  await effect.update({ changes: golpeChanges(readBuild(item), { hits }) });
}

/* ---------- ganchos ---------- */

let installed = false;
export function installGolpe() {
  if (installed) return;
  installed = true;
  Hooks.on('renderAbilityUseDialog', onAbilityDialog);
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor || !golpeEffects(actor).length) return;
    const used = usedGolpes(actor, message);
    for (const effect of used) {
      try { await onGolpeUsed(actor, effect, message); }
      catch (error) { console.error('[T20 Toolkit] Golpe Pessoal:', error); }
    }
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const button = html?.querySelector?.('[data-t20tk-golpe="hit"]');
    if (!button) return;
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      button.disabled = true;
      try { await applyHit(message); }
      catch (error) { console.error('[T20 Toolkit] Golpe Pessoal:', error); button.disabled = false; }
    });
  });
  // Poder apagado: some com os efeitos de uso.
  Hooks.on('deleteItem', (item, _options, userId) => {
    if (userId !== game.user.id || !item.parent || item.type !== 'poder') return;
    const ids = golpeEffects(item.parent, item.id).map(e => e.id);
    if (ids.length) item.parent.deleteEmbeddedDocuments('ActiveEffect', ids);
  });
  // Fim do combate: o Sequencial volta a 1d6.
  Hooks.on('deleteCombat', async combat => {
    if (!game.user.isGM) return;
    for (const c of combat.combatants ?? []) {
      const actor = c.actor;
      if (!actor) continue;
      for (const e of golpeEffects(actor).filter(x => flagOf(x).kind === 'main')) {
        const item = actor.items.get(flagOf(e).item);
        if (item && readBuild(item).picks.sequencial) await e.update({ changes: golpeChanges(readBuild(item), { hits: 0 }) });
      }
    }
  });
}
