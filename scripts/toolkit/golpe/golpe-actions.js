/**
 * Golpe Pessoal — ficha e uso no ataque.
 * O golpe vira um efeito de uso do Tormenta20 no personagem (flags.tormenta20.onuse + attack, custo em PM,
 * restrito às armas escolhidas por `flags.tormenta20.items`): aparece na janela de ataque da arma como o
 * Ataque Especial, e o sistema soma dano, margem, multiplicador e RD e cobra os PM.
 * O Toolkit cuida do resto: bloqueios (Perto da Morte, Golpe de Abertura, Truque Secreto, limite de PM por
 * rodada), Sacrifício, lembretes no chat e o botão "Acertou" (Campeão, Sifão, Sequencial).
 * Também ajuda a resolver: Amplo (quem o ataque atinge a até 9 m, com botão para marcar os alvos),
 * Atordoante (teste de Fortitude por alvo; falhou fica atordoado até o início do seu próximo turno, uma vez
 * por cena), Distante (o alcance novo) e Conjurador (botão que lança a magia sem gastar os PM de novo).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorLevel, messageItem, replaceFlag } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import {
  EFFECT, normalizeBuild, golpeCost, golpeChanges, golpeNotes, golpeSummary, golpeProblems, effectName, chargedName,
  roundLimitBlock, impactPush, sifaoGain, sequencialDie, spellCost,
  AMPLO_RANGE, distanteRange, amploHits, atordoanteCD
} from './golpe-rules.js';
import { tokenDistance } from '../poderes/aura-actions.js';
import { isActiveGM } from '../core/socket.js';
import { grantTemp } from '../core/temporarios.js';
import { turnOf, untilNext, expiryFlags, installExpiry } from '../core/expiry.js';

const STATE = 'golpeState';
const flagOf = e => e?.flags?.[MODULE_ID]?.golpe ?? null;

/* ---------- leitura da ficha ---------- */

/** Poderes Golpe Pessoal da ficha ("Golpe Pessoal" do JdA e "Golpe Pessoal (Novos Efeitos)" de Heróis de Arton). */
export const golpePowers = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder' && fold(i.name).startsWith('golpe pessoal'));

/** Armas da ficha. Arremesso = `system.proposito` "arremesso". */
export const sheetWeapons = actor => [...(actor?.items ?? [])].filter(i => i.type === 'arma')
  .map(i => ({ id: i.id, name: i.name, img: i.img, thrown: i.system?.proposito === 'arremesso' }));

/** Números da arma para a comparação do golpe: bônus de ataque, dado, soma e crítico (sem poderes escolhidos na hora). */
export function weaponNumbers(actor, id) {
  const item = actor?.items?.get(id);
  if (!item) return null;
  const sys = item.system ?? {}, data = item.getRollData?.() ?? actor.getRollData?.() ?? {};
  const parts = type => (sys.rolls ?? []).find(r => r.type === type)?.parts?.map(p => String(p?.[0] ?? '').trim()).filter(Boolean) ?? [];
  const value = text => {
    const skill = Object.entries(actor.system?.pericias ?? {}).find(([k]) => k === text || k === fold(text).slice(0, 4))?.[1];
    if (/^[a-z]/i.test(text) && skill) return Number(skill.value) || 0;
    const flat = text.replace(/@([\w.]+)/g, (_, path) => { const v = foundry.utils.getProperty(data, path); return String(Number(v?.value ?? v) || 0); });
    return /^[-+\d\s]+$/.test(flat) ? (flat.replace(/\s/g, '').match(/[-+]?\d+/g) ?? []).reduce((a, n) => a + Number(n), 0) : 0;
  };
  const dano = parts('dano');
  const dado = dano.find(p => /^\d*d\d+/i.test(p)) ?? '';
  return {
    ataque: parts('ataque').filter(p => !/d20/i.test(p)).reduce((a, p) => a + value(p), 0),
    dado: /^\d*d\d+/i.exec(dado)?.[0] ?? '', soma: dano.filter(p => p !== dado).reduce((a, p) => a + value(p), 0),
    criticoM: Number(sys.criticoM) || 20, criticoX: Number(sys.criticoX) || 2
  };
}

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
  // Troca o golpe inteiro: com setFlag, um efeito tirado na edição continuaria gravado no poder.
  await replaceFlag(item, MODULE_ID, 'golpe', b);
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

const STUN_FLAG = 'atordoadoCena';
const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;
const targetTokens = () => [...(game.user?.targets ?? [])].map(t => t.document ?? t);

function speakerToken(actor, message) {
  const sp = message?.speaker;
  if (sp?.token) {
    const t = game.scenes?.get(sp.scene)?.tokens?.get(sp.token);
    if (t) return t;
  }
  return actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;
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
  const buttons = [];
  const roll = attackRoll(message);
  const token = speakerToken(actor, message);
  for (const id of golpeNotes(b)) {
    const e = EFFECT[id];
    if (id === 'sacrificio' || id === 'perto' || id === 'abertura' || id === 'truque') continue;
    let text = e.text;
    if (id === 'atordoante') {
      const cd = atordoanteCD({ cd: actor.system?.attributes?.cd, forca: actor.system?.atributos?.for?.value });
      const targets = targetTokens();
      const fresh = targets.filter(t => t.actor && t.actor.getFlag?.(MODULE_ID, STUN_FLAG) !== sceneKey());
      text = `Quem sofrer dano: Fortitude CD ${cd} ou fica atordoado até o início do seu próximo turno (uma vez por cena).`;
      if (targets.length && !fresh.length) text += ' Os alvos já foram atordoados nesta cena.';
      for (const t of fresh) buttons.push(`<button type="button" data-t20tk-golpe="atord" data-token="${escapeHtml(t.uuid)}" data-source="${escapeHtml(actor.uuid)}" data-cd="${cd}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(t.name)}: Fortitude</button>`);
    }
    if (id === 'impactante' && damage) text = `Empurra o alvo ${impactPush(damage).toLocaleString('pt-BR')} m (${damage} de dano, antes da RD).`;
    if (id === 'distante') {
      const weapon = messageItem(actor, message);
      if (weapon) { const r = distanteRange(weapon.system?.alcance); text = `Alcance de ${weapon.name}: ${r.from} → ${r.to}.`; }
    }
    if (id === 'amplo' && roll && token) {
      const around = [...(token.parent?.tokens ?? [])].filter(t => t.id !== token.id && t.actor && tokenDistance(token, t) <= AMPLO_RANGE)
        .map(t => ({ id: t.id, name: t.name, defesa: t.actor.system?.attributes?.defesa?.value }));
      const { hit, miss, unknown } = amploHits(roll.total, around);
      const names = list => list.map(c => c.name).join(', ');
      text = around.length
        ? [`Ataque ${roll.total} contra todos a até 9 m.`, hit.length ? `Atinge: ${names(hit)}.` : 'Não atinge ninguém.', miss.length ? `Erra: ${names(miss)}.` : '', unknown.length ? `Sem Defesa na ficha: ${names(unknown)}.` : ''].filter(Boolean).join(' ')
        : 'Ninguém a até 9 m.';
      if (hit.length) buttons.push(`<button type="button" data-t20tk-golpe="amplo" data-scene="${escapeHtml(token.parent.id)}" data-tokens="${escapeHtml(hit.map(c => c.id).join(','))}"><i class="fa-solid fa-crosshairs" inert></i> Marcar atingidos como alvos</button>`);
    }
    if (id === 'conjurador' && b.spell) {
      text = `Se acertar, lance ${b.spell.uuid ? `@UUID[${b.spell.uuid}]{${b.spell.name}}` : b.spell.name} como ação livre no alvo ou no ponto atingido. Os ${spellCost(b.spell.circle)} PM da magia já estão no custo do golpe.`;
      buttons.push(`<button type="button" data-t20tk-golpe="spell" data-actor="${escapeHtml(actor.uuid)}" data-item="${escapeHtml(f.item)}"><i class="fa-solid fa-wand-sparkles" inert></i> Lançar ${escapeHtml(b.spell.name)}</button>`);
    }
    lines.push([e.label, text]);
  }
  const campeao = hasPower(actor, 'Campeão');
  const onHit = [campeao ? `Campeão: recupera ${Math.floor(cost / 2)} PM` : '', b.picks.sifao ? `Sifão: +${sifaoGain(damage, { level: actorLevel(actor), already: sifaoSoFar(s) })} PM temporários` : '', b.picks.sequencial ? `Sequencial: próximo golpe +${sequencialDie(sequencialHits(actor, f.item) + 1)}` : ''].filter(Boolean);
  if (!lines.length && !onHit.length) return;
  const html = `${lines.length ? `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${v.includes('@UUID') ? v : escapeHtml(v)}</dd></div>`).join('')}</dl>` : ''}${buttons.join('')}${onHit.length ? `<p class="t20tk-chat-note">${escapeHtml(onHit.join(' · '))}</p><button type="button" data-t20tk-golpe="hit"><i class="fa-solid fa-bullseye" inert></i> Acertou</button>` : ''}`;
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
  let sifao = 0;
  if (h.campeao) {
    const back = Math.floor(h.cost / 2);
    update['system.attributes.pm.value'] = Math.min(Number(pm.max) || 0, (Number(pm.value) || 0) + back);
    done.push(`Campeão: +${back} PM`);
  }
  if (b.picks.sifao) {
    const already = sifaoSoFar(s);
    const gain = sifaoGain(h.damage, { level: actorLevel(actor), already });
    sifao = gain;
    s.sifao = { key: sceneKey(), gained: already + gain };
    done.push(`Sifão: +${gain} PM temporários`);
  }
  if (!foundry.utils.isEmpty(update)) await actor.update(update);
  // Sifão se soma a si mesmo (até o teto da cena) e vence no fim da cena.
  if (sifao) await grantTemp(actor, { id: 'golpe-sifao', nome: 'Sifão (Golpe Pessoal)', pm: sifao, expira: 'cena', soma: true });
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
export async function setSequencial(actor, itemId, hits) {
  const item = actor.items.get(itemId);
  const effect = golpeEffects(actor, itemId).find(e => flagOf(e).kind === 'main');
  if (!item || !effect) return;
  await effect.update({ changes: golpeChanges(readBuild(item), { hits }) });
}

/* ---------- Atordoante, Amplo e Conjurador ---------- */

/** Fortitude do alvo contra o Atordoante. Falhou: atordoado até o início do próximo turno de quem atacou. */
export async function resolveAtordoante(tokenUuid, sourceUuid, cd) {
  const token = await fromUuid(tokenUuid);
  const target = token?.actor;
  if (!target) return null;
  if (!target.isOwner) { ui.notifications.warn('Só o mestre ou o dono da ficha rola este teste.'); return null; }
  const source = await fromUuid(sourceUuid);
  const roll = await new Roll('1d20 + @f', { f: Number(target.system?.pericias?.fort?.value) || 0 }).evaluate();
  const passed = roll.total >= cd;
  if (!passed) {
    const base = (await ActiveEffect.implementation.fromStatusEffect('atordoado')).toObject();
    const until = untilNext(turnOf(source), 'start');
    await target.createEmbeddedDocuments('ActiveEffect', [{ ...base, origin: sourceUuid, flags: foundry.utils.mergeObject(base.flags ?? {}, expiryFlags(until)) }]);
    await target.setFlag(MODULE_ID, STUN_FLAG, sceneKey());
  }
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: target, token }),
    flavor: `Fortitude (CD ${cd}) contra o Atordoante${source ? ` de ${source.name}` : ''}: ${passed ? 'passou' : 'falhou, atordoado'}`,
    flags: { [MODULE_ID]: { golpeAtord: true } }
  });
  return { passed, total: roll.total };
}

/** Marca os atingidos pelo Amplo como alvos de quem clicou. */
export function targetAmplo(sceneId, ids) {
  if (canvas?.scene?.id !== sceneId) return ui.notifications.warn('Abra a cena do ataque para marcar os alvos.');
  if (canvas.tokens?.setTargets) canvas.tokens.setTargets(ids);
  else game.user.updateTokenTargets(ids);
  return ids.length;
}

/**
 * Conjurador: lança a magia do golpe pela rolagem do sistema e devolve os PM que ela cobrar
 * (o custo da magia já entrou no golpe).
 */
export async function castGolpeSpell(actorUuid, itemId) {
  const actor = await fromUuid(actorUuid);
  if (!actor?.isOwner) return ui.notifications.warn('Só o dono do personagem lança a magia.');
  const b = readBuild(actor.items.get(itemId));
  if (!b.spell) return null;
  let spell = [...actor.items].find(i => i.type === 'magia' && (i.uuid === b.spell.uuid || fold(i.name) === fold(b.spell.name)));
  if (!spell && b.spell.uuid) {
    const src = await fromUuid(b.spell.uuid);
    if (src) spell = new CONFIG.Item.documentClass(src.toObject(), { parent: actor });
  }
  if (!spell) return ui.notifications.warn(`${b.spell.name} não está na ficha.`);
  const pm = () => (Number(actor.system?.attributes?.pm?.value) || 0) + (Number(actor.system?.attributes?.pm?.temp) || 0);
  const before = pm();
  const message = await spell.roll();
  if (!message) return null;
  const spent = before - pm();
  if (spent > 0) {
    const cur = actor.system.attributes.pm;
    await actor.update({ 'system.attributes.pm.value': Math.min(Number(cur.max) || 0, (Number(cur.value) || 0) + spent) });
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'golpe', title: b.name, html: `<p class="t20tk-chat-note">${escapeHtml(`Conjurador: ${spent} PM devolvidos (a magia já foi paga no golpe).`)}</p>` }), flags: { [MODULE_ID]: { golpeSpell: true } } });
  }
  return { spent };
}

/* ---------- ganchos ---------- */

let installed = false;
export function installGolpe() {
  if (installed) return;
  installed = true;
  installExpiry();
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
    for (const button of html?.querySelectorAll?.('[data-t20tk-golpe]') ?? []) {
      button.addEventListener('click', async ev => {
        ev.preventDefault();
        button.disabled = true;
        const d = button.dataset;
        try {
          let r = null;
          if (d.t20tkGolpe === 'hit') r = await applyHit(message);
          else if (d.t20tkGolpe === 'atord') r = await resolveAtordoante(d.token, d.source, Number(d.cd));
          else if (d.t20tkGolpe === 'amplo') { targetAmplo(d.scene, d.tokens.split(',').filter(Boolean)); r = null; }
          else if (d.t20tkGolpe === 'spell') r = await castGolpeSpell(d.actor, d.item);
          // Marcar alvos e lançar podem ser repetidos; o teste e o acerto, não.
          if (!r || ['amplo', 'spell'].includes(d.t20tkGolpe)) button.disabled = false;
        } catch (error) { console.error('[T20 Toolkit] Golpe Pessoal:', error); button.disabled = false; }
      });
    }
  });
  // Poder apagado: some com os efeitos de uso.
  Hooks.on('deleteItem', (item, _options, userId) => {
    if (userId !== game.user.id || !item.parent || item.type !== 'poder') return;
    const ids = golpeEffects(item.parent, item.id).map(e => e.id);
    if (ids.length) item.parent.deleteEmbeddedDocuments('ActiveEffect', ids);
  });
  // Fim do combate: o Sequencial volta a 1d6.
  Hooks.on('deleteCombat', async combat => {
    if (!isActiveGM()) return;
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
