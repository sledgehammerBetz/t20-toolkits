/**
 * Automações de poderes — ganchos no Foundry.
 * Os poderes continuam sendo efeitos de uso do próprio sistema (janela de ataque); o Toolkit só:
 *  - marca, desmarca ou bloqueia o efeito conforme o alvo, a rodada e o estado da cena;
 *  - lembra a presa marcada, os acúmulos e os usos na rodada (flag `poderesState` do personagem);
 *  - avisa no chat quando um acúmulo sobe.
 * Regras e decisões em poderes-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorLevel, messageItem } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { isActiveGM } from '../core/socket.js';
import { getTableRules } from '../core/table-rules.js';
import { flankReport } from '../mesa/janela.js';
import { canFlankWith } from '../mesa/janela-rules.js';
import { installAuras } from './aura-actions.js';
import { installCombinacoes } from './combinacoes.js';
import { installBaluarte } from './baluarte.js';
import { effectKind, freshState, decide, sangueBonus, isCriticalRoll, missed, primeiroSangueEffect } from './poderes-rules.js';

const STATE = 'poderesState';
const SETTING = 'powerAutomation';

export function registerPoderesSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Automações de poderes',
    hint: 'Marca da Presa, Inimigo de, Ataque Furtivo, Sangue dos Inimigos, Estudar o Adversário e Primeiro Sangue: a janela de ataque já vem marcada conforme o alvo, a rodada e os acúmulos da cena. Aura Sagrada do Paladino nos aliados dentro do raio, Aura de Cura, Aura Ardente e Aura de Invencibilidade. Aura de Medo, Aura de Paz e Aura Restauradora dos devotos. Combinações do Lutador: contagem por oponente e condições do acerto. Baluarte do Cavaleiro: limite pelo nível e bônus para os aliados.',
    scope: 'world', config: true, type: Boolean, default: true
  });
}

export const enabled = () => { try { return game.settings.get(MODULE_ID, SETTING) !== false; } catch { return true; } };

/* ---------- contexto ---------- */

/** Cena atual: o combate em andamento, senão a cena do mapa (igual ao Golpe Pessoal). */
export function sceneKey() { return game.combat?.started ? `combat:${game.combat.id}` : `scene:${canvas?.scene?.id ?? 'livre'}`; }

export function roundInfo() {
  const c = game.combat?.started ? game.combat : null;
  return c ? { round: Number(c.round) || 0, roundKey: `${c.id}:${c.round}` } : { round: 0, roundKey: '' };
}

export function readState(actor) { return freshState(actor?.getFlag?.(MODULE_ID, STATE), sceneKey()); }
export async function writeState(actor, s) { await actor.setFlag(MODULE_ID, STATE, s); }

/** Alvo do jeito que as regras leem. `token` é um Token do canvas (ou { id, name, actor }). */
export function targetInfo(token) {
  const a = token?.actor;
  const race = a?.system?.detalhes?.raca || [...(a?.items ?? [])].find(i => i.type === 'race')?.name || '';
  return {
    id: token?.id ?? token?.document?.id, uuid: token?.document?.uuid ?? token?.uuid ?? '', name: token?.name ?? a?.name ?? '',
    tipo: a?.system?.detalhes?.tipo ?? '', raca: race,
    desprevenido: !!a?.statuses?.has?.('desprevenido'),
    defesa: a?.system?.attributes?.defesa?.value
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
export function contextFor(actor, effect, { targets = userTargets(), state = readState(actor) } = {}) {
  return { targets, state, ...roundInfo(), inFury: inFury(actor), level: actorLevel(actor), inimigoName: sourceItemName(actor, effect) };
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

/* ---------- Primeiro Sangue: o Toolkit põe o efeito de uso na ficha ---------- */

const primeiroEffects = actor => [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.poder === 'primeiro');

export async function ensurePrimeiroSangue(actor) {
  if (!actor?.isOwner) return;
  const power = [...(actor.items ?? [])].find(i => i.type === 'poder' && fold(i.name) === 'primeiro sangue');
  const have = primeiroEffects(actor);
  if (power && !have.length) await actor.createEmbeddedDocuments('ActiveEffect', [primeiroSangueEffect(actor.uuid, power.img)]);
  if (!power && have.length) await actor.deleteEmbeddedDocuments('ActiveEffect', have.map(e => e.id));
}

/* ---------- janela de ataque / uso de poder ---------- */

/** Aplica a decisão a um campo da janela. Devolve a nota (ou ''). */
function applyDecision(input, d) {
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

async function onAbilityDialog(app, html) {
  if (!enabled()) return;
  const item = app?.item;
  const actor = item?.actor;
  if (!actor || !['arma', 'poder'].includes(item.type)) return;
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  const targets = flankedTargets(actor, item);
  const state = readState(actor);
  const notes = [];
  for (const input of root.querySelectorAll('input[name^="aprs."][name$=".aplica"]')) {
    const id = input.name.split('.')[1];
    const effect = actor.effects?.get?.(id) ?? item.effects?.get?.(id);
    const kind = effectKind(effect?.name);
    if (!kind || (kind === 'inimigo') !== (item.type === 'poder')) continue;
    if (kind === 'sangue') await syncSangue(actor, state.sangue);
    const note = applyDecision(input, decide(kind, contextFor(actor, effect, { targets, state })));
    if (note) notes.push(note);
  }
  if (notes.length) root.querySelector('form')?.insertAdjacentHTML('afterbegin', `<p class="notes t20tk-poderes-notes">${notes.map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- depois do uso ---------- */

const usedNames = message => (message?.flags?.tormenta20?.onUseEffects ?? []).map(u => fold(u?.description));
const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;

/**
 * Lê uma mensagem do sistema e atualiza o estado. Devolve as linhas para o cartão do Toolkit.
 * `targets` vem do autor da mensagem (alvos no momento do ataque).
 */
export async function afterUse(actor, message, { targets = userTargets() } = {}) {
  const item = messageItem(actor, message);
  if (!item) return [];
  const s = readState(actor);
  const { roundKey } = roundInfo();
  const lines = [];
  let dirty = false;

  if (item.type === 'poder' && fold(item.name) === 'marca da presa') {
    if (targets.length) {
      s.marca = { targets: targets.map(t => t.id) };
      dirty = true;
      lines.push(['Marca da Presa', `presa: ${targets.map(t => t.name).join(', ')} (até o fim da cena)`]);
    } else lines.push(['Marca da Presa', 'nenhum alvo selecionado: selecione a presa (tecla T) e use de novo para o Toolkit lembrar dela.']);
  }

  if (item.type === 'arma') {
    const used = usedNames(message);
    if (roundKey && used.some(n => n.startsWith('ataque furtivo'))) { s.furtivo = roundKey; dirty = true; }
    const roll = attackRoll(message);
    if (roll && hasPower(actor, 'Sangue dos Inimigos') && inFury(actor) && isCriticalRoll(roll)) {
      if (dirty) { await writeState(actor, s); dirty = false; }
      const bonus = await gainSangue(actor);
      Object.assign(s, readState(actor));
      lines.push(['Sangue dos Inimigos', bonus ? `acerto crítico: agora +${bonus} em ataque e dano` : 'já está no limite do nível']);
    }
    if (roll && hasPower(actor, 'Estudar o Adversário') && targets.length === 1) {
      const t = targets[0];
      const miss = missed(roll.total, t.defesa);
      const already = roundKey && s.estudarRodada === roundKey;
      if (miss && !already) {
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
  if (v === undefined) return;
  const prev = Number(actor.system?.attributes?.pv?.value);
  if (prev > 0 && Number(v) <= 0) options.t20tkDowned = true;
}

const disposition = actor => actor?.token?.disposition ?? actor?.getActiveTokens?.()[0]?.document?.disposition ?? null;

async function onUpdateActor(actor, _change, options, userId) {
  if (!options?.t20tkDowned || userId !== game.user.id || !enabled()) return;
  // A Aura de Invencibilidade pode ter desfeito o dano no mesmo update.
  if (Number(actor.system?.attributes?.pv?.value) > 0) return;
  const attacker = game.combat?.started ? game.combat.combatant?.actor : null;
  if (!attacker || attacker === actor || !attacker.isOwner) return;
  if (!hasPower(attacker, 'Sangue dos Inimigos') || !inFury(attacker)) return;
  const a = disposition(attacker), b = disposition(actor);
  if (a !== null && b !== null && a === b) return;
  const bonus = await gainSangue(attacker);
  await postLines(attacker, [['Sangue dos Inimigos', bonus ? `${actor.name} caiu: agora +${bonus} em ataque e dano` : 'já está no limite do nível']]);
}

/* ---------- ganchos ---------- */

let installed = false;
export function installPoderes() {
  if (installed) return;
  installed = true;
  installAuras();
  installCombinacoes();
  installBaluarte();
  Hooks.on('renderAbilityUseDialog', (app, html) => { onAbilityDialog(app, html).catch(error => console.error('[T20 Toolkit] Poderes:', error)); });
  Hooks.on('createChatMessage', async (message, _options, userId) => {
    if (userId !== game.user.id || !enabled()) return;
    if (message.flags?.[MODULE_ID]) return;
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor?.isOwner) return;
    try { await postLines(actor, await afterUse(actor, message)); }
    catch (error) { console.error('[T20 Toolkit] Poderes:', error); }
  });
  Hooks.on('preUpdateActor', onPreUpdateActor);
  Hooks.on('updateActor', (...args) => { onUpdateActor(...args).catch(error => console.error('[T20 Toolkit] Poderes:', error)); });
  const syncPrimeiro = (item, _o, userId) => {
    if (userId !== game.user.id || item.type !== 'poder' || !item.parent || fold(item.name) !== 'primeiro sangue') return;
    ensurePrimeiroSangue(item.parent).catch(error => console.error('[T20 Toolkit] Poderes:', error));
  };
  Hooks.on('createItem', syncPrimeiro);
  Hooks.on('deleteItem', syncPrimeiro);
  // Confere o Primeiro Sangue das fichas uma vez. O módulo é carregado no `setup`; se o `ready` já passou, roda agora.
  const startup = async () => {
    if (!isActiveGM()) return;
    for (const actor of game.actors ?? []) {
      if (actor.items?.some?.(i => i.type === 'poder' && fold(i.name) === 'primeiro sangue') || primeiroEffects(actor).length) {
        await ensurePrimeiroSangue(actor).catch(error => console.error('[T20 Toolkit] Poderes:', error));
      }
    }
  };
  if (game.ready) startup();
  else Hooks.once('ready', startup);
}
