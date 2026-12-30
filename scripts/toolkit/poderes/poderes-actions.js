/**
 * Automações de poderes — ganchos no Foundry.
 * Os poderes continuam sendo efeitos de uso do próprio sistema (janela de ataque); o Toolkit só:
 *  - marca, desmarca ou bloqueia o efeito conforme o alvo, a rodada e o estado da cena;
 *  - lembra a presa marcada, os acúmulos e os usos na rodada (flag `poderesState` do personagem);
 *  - avisa no chat quando um acúmulo sobe.
 * Regras e decisões em poderes-rules.js. Usos limitados e o registro declarativo (gatilho + condição + efeito), com
 * Sede Sanguinária, a janela do Primeiro Sangue e as decisões da janela de uso (um ouvinte só), ficam em registro.js;
 * aqui ficam as funções que essas decisões usam (windowShared, windowDecision, applyDecision, wireAbate).
 */
import { MODULE_ID } from '../../constants.js';
import { attackRoll } from '../core/util.js';
import { defenseOf, escapeHtml, fold, hasPower, actorLevel, messageItem, replaceFlag, isToolkitMessage } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { d20Info } from '../core/events-rules.js';
import { isActiveGM } from '../core/socket.js';
import { getTableRules } from '../core/table-rules.js';
import { flankReport } from '../mesa/janela.js';
import { canFlankWith, isMeleeWeapon } from '../mesa/janela-rules.js';
import { installAuras } from './aura-actions.js';
import { installCombinacoes } from './combinacoes.js';
import { installBaluarte } from './baluarte.js';
import { installSeta } from './seta.js';
import { installVeneno } from './veneno.js';
import { installRegistro, fireTrigger } from './registro.js';
import {
  effectKind, freshState, decide, sangueBonus, isCriticalRoll, missed, POWER_EFFECTS, POWER_EFFECT_KINDS, powerEffectData, powerEffectTargets, powerEffectTargetsMatch,
  cappedStacks, sanguinarioTriggers, nextSequencia, sedeRecovery
} from './poderes-rules.js';

const STATE = 'poderesState';
const SETTING = 'powerAutomation';

export function registerPoderesSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Automações de poderes',
    hint: 'Marca da Presa, Inimigo de, Espreitar, Tiro de Abate, Ataque Furtivo, Sangue dos Inimigos, Sede Sanguinária, Sanguinário, Sequência de Golpes, Estudar o Adversário e Primeiro Sangue: a janela de ataque já vem marcada conforme o alvo, a rodada e os acúmulos da cena. Aura Sagrada do Paladino nos aliados dentro do raio, Aura de Cura, Aura Ardente e Aura de Invencibilidade. Aura de Medo, Aura de Paz e Aura Restauradora dos devotos. Combinações do Lutador: contagem por oponente e condições do acerto. Baluarte do Cavaleiro: limite pelo nível e bônus para os aliados. Seta Infalível de Talude: distribuir as setas entre os alvos. Venenos com perda de PV por rodada (Cicuta, Névoa Tóxica, Peçonhas, Pó de Lich): Falhou/Passou no chat e perda no início de cada turno até curar. Modelo de Aura: qualquer efeito ligado com raio (na janela do efeito) vai para quem está dentro.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

export const enabled = () => { try { return game.settings.get(MODULE_ID, SETTING) !== false; } catch { return true; } };

/* ---------- contexto ---------- */

/** Cena atual: o combate em andamento, senão a cena do mapa (igual ao Golpe Pessoal). */
export function sceneKey() { return game.combat?.started ? `combat:${game.combat.id}` : `scene:${canvas?.scene?.id ?? 'livre'}`; }

export function roundInfo() {
  const c = game.combat?.started ? game.combat : null;
  return c ? { round: Number(c.round) || 0, roundKey: `${c.id}:${c.round}`, turnKey: `${c.id}:${c.round}:${c.turn}` } : { round: 0, roundKey: '', turnKey: '' };
}

export function readState(actor) { return freshState(actor?.getFlag?.(MODULE_ID, STATE), sceneKey()); }
/** Troca o estado inteiro: o que não está em `s` (cena anterior, contador esquecido no painel) sai da ficha. */
export async function writeState(actor, s) { await replaceFlag(actor, MODULE_ID, STATE, s); }

/** Alvo do jeito que as regras leem. `token` é um Token do canvas (ou { id, name, actor }). */
export function targetInfo(token) {
  const a = token?.actor;
  const race = a?.system?.detalhes?.raca || [...(a?.items ?? [])].find(i => i.type === 'race')?.name || '';
  return {
    id: token?.id ?? token?.document?.id, uuid: token?.document?.uuid ?? token?.uuid ?? '', name: token?.name ?? a?.name ?? '',
    tipo: a?.system?.detalhes?.tipo ?? '', raca: race,
    desprevenido: !!a?.statuses?.has?.('desprevenido'),
    defesa: defenseOf(a)
  };
}

export const userTargets = () => [...(game.user?.targets ?? [])].map(targetInfo);

/** Em fúria: um efeito ativo "Fúria…" que não é aprimoramento (o efeito temporário criado ao usar o poder). */
export const inFury = actor => [...(actor?.effects ?? [])].some(e => !e.disabled && !e.flags?.tormenta20?.onuse && fold(e.name).startsWith('furia'));

/** Nome do poder de onde veio um efeito transferido (origin "Actor.x.Item.y"). */
function sourceItemName(actor, effect) {
  const id = String(effect?.origin ?? '').split('Item.').pop()?.split('.')[0];
  return actor?.items?.get?.(id)?.name ?? '';
}

/** Contexto de decisão de um efeito para este personagem. */
export const strengthOf = actor => Number(actor?.system?.atributos?.for?.value) || 0;

export function contextFor(actor, effect, { targets = userTargets(), state = readState(actor), item = null } = {}) {
  const ranged = item?.type === 'arma' ? !isMeleeWeapon(item.system) : undefined;
  return { targets, state, ...roundInfo(), inFury: inFury(actor), level: actorLevel(actor), str: strengthOf(actor), ranged, inimigoName: sourceItemName(actor, effect) };
}

/* ---------- Sangue dos Inimigos: o valor do efeito acompanha os acúmulos ---------- */

const sangueEffect = actor => [...(actor?.effects ?? [])].find(e => e.flags?.tormenta20?.onuse && effectKind(e.name) === 'sangue');

export async function syncSangue(actor, stacks) {
  const e = sangueEffect(actor);
  if (!e) return;
  const v = String(Math.max(1, sangueBonus(stacks, actorLevel(actor))));
  const changes = e.changes.map(c => (['ataque', 'dano'].includes(c.key) ? { ...c, value: v } : c));
  if (changes.some((c, i) => c.value !== e.changes[i].value)) await e.update({ changes });
}

/** +1 acúmulo (até o nível). Devolve o bônus novo ou null se já estava no limite. */
export async function gainSangue(actor) {
  const s = readState(actor);
  const before = sangueBonus(s.sangue, actorLevel(actor));
  const after = sangueBonus((Number(s.sangue) || 0) + 1, actorLevel(actor));
  if (after === before) return null;
  s.sangue = after;
  await writeState(actor, s);
  await syncSangue(actor, after);
  return after;
}

/* ---------- efeitos de uso que o Toolkit põe na ficha (Primeiro Sangue, Sanguinário, Sequência, Tiro de Abate, Espreitar) ---------- */

const POWER_NAMES = Object.fromEntries(POWER_EFFECT_KINDS.map(k => [fold(POWER_EFFECTS[k].power), k]));
/** Qual efeito do Toolkit este poder pede ('' se nenhum). */
export const powerEffectKind = item => (item?.type === 'poder' ? POWER_NAMES[fold(item.name)] ?? '' : '');

export const toolkitPowerEffects = actor => [...(actor?.effects ?? [])].filter(e => POWER_EFFECT_KINDS.includes(e.flags?.[MODULE_ID]?.poder));

/**
 * Cria o efeito de cada poder da ficha que ainda não tem, apaga o dos poderes que saíram e corrige onde aparecem os
 * efeitos criados por versões antigas (ex.: Primeiro Sangue passou a valer também em magias e habilidades).
 */
export async function ensurePowerEffects(actor) {
  if (!actor?.isOwner) return;
  const powers = new Map();
  for (const i of actor.items ?? []) { const k = powerEffectKind(i); if (k && !powers.has(k)) powers.set(k, i); }
  const have = toolkitPowerEffects(actor);
  const kinds = new Set(have.map(e => e.flags[MODULE_ID].poder));
  const add = [...powers].filter(([k]) => !kinds.has(k)).map(([k, i]) => powerEffectData(k, { origin: actor.uuid, img: i.img, moduleId: MODULE_ID }));
  const remove = have.filter(e => !powers.has(e.flags[MODULE_ID].poder)).map(e => e.id);
  if (add.length) await actor.createEmbeddedDocuments('ActiveEffect', add);
  if (remove.length) await actor.deleteEmbeddedDocuments('ActiveEffect', remove);
  const fix = have.filter(e => powers.has(e.flags[MODULE_ID].poder) && !powerEffectTargetsMatch(e.flags[MODULE_ID].poder, e.flags?.tormenta20))
    .map(e => ({ _id: e.id, 'flags.tormenta20': powerEffectTargets(e.flags[MODULE_ID].poder) }));
  if (fix.length) await actor.updateEmbeddedDocuments('ActiveEffect', fix);
}

/** Põe o valor atual nas mudanças do efeito do Toolkit (antes de rolar). */
export async function syncPowerEffect(effect, value) {
  const kind = effect?.flags?.[MODULE_ID]?.poder;
  const def = POWER_EFFECTS[kind];
  if (!def) return;
  const changes = def.changes(value);
  const same = changes.length === effect.changes.length && changes.every((c, i) => c.key === effect.changes[i].key && String(c.value) === String(effect.changes[i].value));
  if (!same) await effect.update({ changes });
}

/* ---------- Sede Sanguinária ---------- */

export async function sedeSanguinaria(actor) {
  const a = actor.system?.attributes ?? {};
  const next = sedeRecovery({ pv: a.pv?.value, pvMax: a.pv?.max, pm: a.pm?.value, pmMax: a.pm?.max });
  const gained = { pv: next.pv - (Number(a.pv?.value) || 0), pm: next.pm - (Number(a.pm?.value) || 0) };
  if (gained.pv || gained.pm) await actor.update({ 'system.attributes.pv.value': next.pv, 'system.attributes.pm.value': next.pm });
  return gained;
}

/** +1 acúmulo do Sanguinário (limitado pela Força). Devolve o bônus novo ou null se já estava no limite. */
export async function gainSanguinario(actor) {
  const s = readState(actor);
  const before = cappedStacks(s.sanguinario, strengthOf(actor));
  const after = cappedStacks(before + 1, strengthOf(actor));
  if (after === before) return null;
  s.sanguinario = after;
  await writeState(actor, s);
  return after;
}

/* ---------- janela de ataque / uso de poder ---------- */

/** Aplica a decisão a um campo da janela. Devolve a nota (ou ''). */
export function applyDecision(input, d) {
  if (!d) return '';
  if (input.type === 'checkbox') {
    if (d.check !== undefined) input.checked = d.check;
    if (d.disable) input.disabled = true;
  } else if (d.value !== undefined) input.value = String(d.value);
  input.dispatchEvent(new Event('change', { bubbles: true }));
  if (d.note) input.closest('li')?.setAttribute('title', d.note);
  return d.note ?? '';
}

export function decideFor(actor, effect, opts) {
  const kind = effectKind(effect?.name);
  if (!kind) return null;
  // Marca da Presa (Dano) só no efeito temporário criado pelo poder; Inimigo de só ao usar Marca da Presa.
  return decide(kind, contextFor(actor, effect, opts));
}

/** Alvos do usuário; num ataque corpo a corpo, cada um diz se está flanqueado (Flanquear pelo mapa ligado). */
export function flankedTargets(actor, item, tokens = [...(game.user?.targets ?? [])]) {
  const targets = tokens.map(targetInfo);
  const names = [...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => i.name);
  if (!getTableRules().autoFlank || !canFlankWith(item, names)) return targets;
  try {
    const report = flankReport(actor, item, tokens);
    report.forEach((r, i) => { if (targets[i]) targets[i].flanqueado = !!r.ally; });
  } catch (error) { console.debug('[T20 Toolkit] Poderes: flanco.', error); }
  return targets;
}

/** Valor que o efeito do Toolkit recebe antes de rolar. */
const VALUE_KINDS = ['sanguinario', 'sequencia', 'espreitar'];

/**
 * Tiro de Abate com a Marca da Presa na mesma janela: os dados da marca passam para o Tiro de Abate como dano
 * que multiplica no crítico, e a linha da marca fica desmarcada para não somar duas vezes.
 */
export function wireAbate(abateInput, abateEffect, marcaInput, marcaEffect) {
  const formula = marcaEffect?.changes?.find(c => c.key === 'dano')?.value ?? '';
  let moved = false;
  const sync = () => {
    if (abateInput.checked && marcaInput?.checked && formula) { moved = true; marcaInput.checked = false; }
    else if (!abateInput.checked && moved) { moved = false; if (marcaInput) marcaInput.checked = true; }
    syncPowerEffect(abateEffect, moved ? formula : '').catch(error => console.error('[T20 Toolkit] Poderes:', error));
  };
  abateInput.addEventListener('change', sync);
  marcaInput?.addEventListener('change', () => { if (marcaInput.checked && abateInput.checked) sync(); });
  sync();
}

/** O que todas as decisões de uma janela leem: alvos (com o flanco, numa arma) e o estado da cena. */
export function windowShared(actor, item) {
  return { targets: item?.type === 'arma' ? flankedTargets(actor, item) : userTargets(), state: readState(actor) };
}

/**
 * Decisão pronta para um efeito de uso da janela (chamada pelo registro de poderes, registro.js). Põe antes o valor
 * dos acúmulos no efeito (Sangue dos Inimigos, Sanguinário, Sequência de Golpes, Espreitar). Devolve a decisão.
 */
export async function windowDecision(kind, { actor, item, effect, targets, state }) {
  if (!enabled()) return null;
  if (kind === 'sangue') await syncSangue(actor, state.sangue);
  const d = decide(kind, contextFor(actor, effect, { targets, state, item }));
  if (d?.value !== undefined && VALUE_KINDS.includes(kind)) await syncPowerEffect(effect, d.value);
  return d;
}

/* ---------- depois do uso ---------- */

const usedNames = message => (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description));
/** Quantas vezes um aprimoramento foi usado (os que aumentam somam a quantidade). */
const usedQty = (message, name) => (message?.flags?.tormenta20?.onUseEffects ?? []).filter(u => fold(u?.description).endsWith(fold(name))).reduce((n, u) => n + (Number(u.qty) || 1), 0);

/**
 * Lê uma mensagem do sistema e atualiza o estado. Devolve as linhas para o cartão do Toolkit.
 * `targets` vem do autor da mensagem (alvos no momento do ataque).
 */
export async function afterUse(actor, message, { targets = userTargets() } = {}) {
  const item = messageItem(actor, message);
  if (!item) return [];
  const s = readState(actor);
  const { roundKey, turnKey } = roundInfo();
  const lines = [];
  let dirty = false;

  if (item.type === 'poder' && fold(item.name) === 'marca da presa') {
    if (targets.length) {
      const used = usedNames(message);
      s.marca = { targets: targets.map(t => t.id), aumentos: usedQty(message, 'Aumenta o Dano'), dobrado: used.some(n => n.startsWith('marca da presa inimigo')) };
      dirty = true;
      lines.push(['Marca da Presa', `presa: ${targets.map(t => t.name).join(', ')} (até o fim da cena)`]);
    } else lines.push(['Marca da Presa', 'nenhum alvo selecionado: selecione a presa (tecla T) e use de novo para o Toolkit lembrar dela.']);
  }

  if (item.type === 'arma') {
    const used = usedNames(message);
    if (roundKey && used.some(n => n.startsWith('ataque furtivo'))) { s.furtivo = roundKey; dirty = true; }
    if (turnKey && used.some(n => n.includes('tiro de abate'))) { s.abate = turnKey; dirty = true; }
    const roll = attackRoll(message);
    const crit = !!roll && isCriticalRoll(roll);
    const natural = d20Info(roll)?.natural ?? null, miss = t => missed(roll.total, t.defesa, natural);
    // Ameaça que errou todos os alvos não é acerto crítico.
    const hitCrit = crit && !(targets.length && targets.every(t => miss(t) === true));
    if (hitCrit && hasPower(actor, 'Sangue dos Inimigos') && inFury(actor)) {
      if (dirty) { await writeState(actor, s); dirty = false; }
      const bonus = await gainSangue(actor);
      Object.assign(s, readState(actor));
      lines.push(['Sangue dos Inimigos', bonus ? `acerto crítico: agora +${bonus} em ataque e dano` : 'já está no limite do nível']);
    }
    // Sede Sanguinária (crítico em fúria) agora vem do registro de poderes (registro.js), pelo t20Toolkit.roll.
    if (roll && turnKey && hasPower(actor, 'Sequência de Golpes') && isMeleeWeapon(item.system) && targets.length === 1) {
      const t = targets[0];
      if (miss(t) === false) {
        s.sequencia = nextSequencia(s.sequencia, { turnKey, target: t.id, str: strengthOf(actor) });
        dirty = true;
        lines.push(['Sequência de Golpes', `acertou ${t.name}: agora +${s.sequencia.n} no ataque e no dano contra ele neste turno`]);
      }
    }
    if (roll && hasPower(actor, 'Estudar o Adversário') && targets.length === 1) {
      const t = targets[0];
      const already = roundKey && s.estudarRodada === roundKey;
      if (miss(t) && !already) {
        s.estudar = { ...(s.estudar ?? {}), [t.id]: (Number(s.estudar?.[t.id]) || 0) + 1 };
        if (roundKey) s.estudarRodada = roundKey;
        dirty = true;
        lines.push(['Estudar o Adversário', `errou ${t.name}: agora +${2 * s.estudar[t.id]} nos ataques contra ele`]);
      }
    }
  }
  if (dirty) await writeState(actor, s);
  return lines;
}

async function postLines(actor, lines) {
  if (!lines.length) return;
  const html = `<dl class="t20tk-chat-rows">${lines.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: chatCard({ tool: 'poderes', title: 'Poderes', html }) });
}

/* ---------- inimigo a 0 PV no turno do bárbaro ---------- */

function onPreUpdateActor(actor, change, options) {
  const v = foundry.utils.getProperty(change, 'system.attributes.pv.value');
  // Desfazer e Refazer dos cartões não são dano novo.
  if (v === undefined || options?.t20tkUndo) return;
  const prev = Number(actor.system?.attributes?.pv?.value);
  if (prev > 0 && Number(v) <= 0) options.t20tkDowned = true;
  if (Number(v) < prev) options.t20tkLoss = prev - Number(v);
}

const disposition = actor => actor?.token?.disposition ?? actor?.getActiveTokens?.()[0]?.document?.disposition ?? null;

/** Quem está no turno, se não for aliado de quem sofreu o dano. */
function turnAttacker(victim) {
  const attacker = game.combat?.started ? game.combat.combatant?.actor : null;
  if (!attacker || attacker === victim || !attacker.isOwner) return null;
  const a = disposition(attacker), b = disposition(victim);
  if (a !== null && b !== null && a === b) return null;
  return attacker;
}

/**
 * Dano num inimigo durante o turno de alguém (o atacante é quem está no turno, como em Sangue dos Inimigos):
 * caiu a 0 → Sangue dos Inimigos e Sede Sanguinária; 10 ou mais de dano → Sanguinário.
 */
async function onUpdateActor(actor, _change, options, userId) {
  if (userId !== game.user.id || !enabled()) return;
  if (!options?.t20tkDowned && !options?.t20tkLoss) return;
  const attacker = turnAttacker(actor);
  if (!attacker) return;
  const lines = [];
  // A Aura de Invencibilidade pode ter desfeito o dano no mesmo update.
  const downed = options.t20tkDowned && Number(actor.system?.attributes?.pv?.value) <= 0;
  if (downed && inFury(attacker) && hasPower(attacker, 'Sangue dos Inimigos')) {
    const bonus = await gainSangue(attacker);
    lines.push(['Sangue dos Inimigos', bonus ? `${actor.name} caiu: agora +${bonus} em ataque e dano` : 'já está no limite do nível']);
  }
  // Gatilho "abate" do registro de poderes (Sede Sanguinária e as entradas do mestre).
  if (downed) await fireTrigger('abate', attacker, { target: actor }).catch(error => console.error('[T20 Toolkit] Poderes:', error));
  if (sanguinarioTriggers(options.t20tkLoss) && hasPower(attacker, 'Sanguinário')) {
    const bonus = await gainSanguinario(attacker);
    lines.push(['Sanguinário', bonus ? `${options.t20tkLoss} de dano em ${actor.name}: agora +${bonus} no dano até o fim da cena` : 'já está no limite da Força']);
  }
  await postLines(attacker, lines);
}

/* ---------- ganchos ---------- */

let installed = false;
export function installPoderes() {
  if (installed) return;
  installed = true;
  installAuras();
  installCombinacoes();
  installBaluarte();
  installSeta(enabled);
  installVeneno(enabled);
  installRegistro();
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id || !enabled()) return;
    if (isToolkitMessage(message)) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor?.isOwner) return;
    try { await postLines(actor, await afterUse(actor, message)); }
    catch (error) { console.error('[T20 Toolkit] Poderes:', error); }
  });
  Hooks.on('preUpdateActor', onPreUpdateActor);
  Hooks.on('updateActor', (...args) => { onUpdateActor(...args).catch(error => console.error('[T20 Toolkit] Poderes:', error)); });
  const syncPowers = (item, _o, userId) => {
    if (userId !== game.user.id || !item.parent || !powerEffectKind(item)) return;
    ensurePowerEffects(item.parent).catch(error => console.error('[T20 Toolkit] Poderes:', error));
  };
  Hooks.on('createItem', syncPowers);
  Hooks.on('deleteItem', syncPowers);
  // Confere os efeitos de poder das fichas uma vez. O módulo é carregado no `setup`; se o `ready` já passou, roda agora.
  const startup = async () => {
    if (!isActiveGM()) return;
    for (const actor of game.actors ?? []) {
      if (actor.items?.some?.(i => powerEffectKind(i)) || toolkitPowerEffects(actor).length) {
        await ensurePowerEffects(actor).catch(error => console.error('[T20 Toolkit] Poderes:', error));
      }
    }
  };
  if (game.ready) startup();
  else Hooks.once('ready', startup);
}
