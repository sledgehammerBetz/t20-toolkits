/** Posição em combate — ganchos no Foundry (regras em posicao-rules.js). Tudo atrás das regras da mesa. */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, hasPower } from '../core/t20.js';
import { getTableRules, TABLE_RULES_SETTING } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { isActiveGM } from '../core/socket.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { registerDefenseModifier } from '../ataques/ataques-actions.js';
import { rectOf, tokenOf } from '../mesa/janela.js';
import { chatCard, postCard } from '../ui/chat.js';
import { actorsOf, askForm, registerTool, selectField } from '../mestre/ferramentas-actions.js';
import { BOOK, FACINGS, FACING_LABELS, SIDE_LABELS, facingFrom, sideTo, attackSides, positionMods, climbNeed, climbStep, isMoreAgile } from './posicao-rules.js';

const log = error => console.error('[T20 Toolkit] Posição em combate:', error);
const FACING = 'fronte', RAISED = 'escudoErguido', HAND = 'maoDoEscudo', CLIMB = 'escalando', COVER = 'coberturaLeve', AGILE = 'agilOpcional', CARD = 'posicao';
const on = key => !!getTableRules()[key];
const flag = (doc, k) => doc?.flags?.[MODULE_ID]?.[k];
const actorOf = doc => doc?.actor ?? doc;
const change = (key, value) => ({ key, mode: 2, value: String(value), priority: null });
const facingOf = token => FACINGS[flag(token, FACING)] ? flag(token, FACING) : 's';
const equipped = i => !!(i.system?.equipado || i.system?.equipado2?.slot);
const shieldOf = actor => [...(actor?.items ?? [])].find(i => i.type === 'equipamento' && i.system?.tipo === 'escudo' && equipped(i));

/* ---------- posicionamento ---------- */

export async function setFacing(token, facing) {
  const doc = token?.document ?? token;
  if (!FACINGS[facing]) throw new Error(`Direção desconhecida: ${facing}. Use n, l, s ou o.`);
  if (!doc?.isOwner) throw new Error('Você não controla esse token.');
  await doc.update({ [`flags.${MODULE_ID}.${FACING}`]: facing });
  return facing;
}

/** Ergue o escudo para mais um lado (ação de movimento), até o início do próximo turno. */
export async function raiseShield(token, side = 'retaguarda') {
  const doc = token?.document ?? token;
  if (!shieldOf(doc?.actor)) throw new Error('Sem escudo equipado.');
  await doc.update({ [`flags.${MODULE_ID}.${RAISED}`]: side });
  await postCard(doc.actor, { tool: 'mesa', title: `${doc.name} ergueu o escudo`, note: `Também cobre ${side === 'retaguarda' ? 'a retaguarda' : `o ${SIDE_LABELS[side]}`} até o início do próximo turno (${BOOK}).` });
  return side;
}

/** Lados do corpo encostados numa parede que bloqueia movimento. */
function wallSides(token, facing) {
  const obj = token.object;
  if (!obj?.checkCollision) return [];
  const c = obj.center, size = canvas.grid.size, w = (obj.w ?? size) / 2, h = (obj.h ?? size) / 2;
  return Object.entries(FACINGS).filter(([, [x, y]]) => {
    try { return obj.checkCollision({ x: c.x + x * (w + size / 2), y: c.y + y * (h + size / 2) }, { origin: c, type: 'move', mode: 'any' }); } catch { return false; }
  }).map(([dir]) => sideTo(facing, dir));
}

function positionDefense({ attacker, target }) {
  if (!on('positioning') || !attacker || !target || !canvas?.grid?.isSquare) return [];
  const facing = facingOf(target), shield = shieldOf(target.actor);
  return positionMods({
    sides: attackSides(rectOf(target), rectOf(attacker), facing), shield: Number(shield?.system?.armadura?.value) || 0,
    hand: flag(target.actor, HAND) ?? 'esquerda', raised: flag(target, RAISED) ?? '', walls: wallSides(target, facing)
  });
}

const tokenOfCombatant = c => c?.token ?? null;
async function askFacing(combat, actor) {
  const token = tokenOfCombatant(combat?.combatants?.find(c => c.actor?.uuid === actor?.uuid));
  if (!token) return;
  await ChatMessage.create({
    speaker: { alias: 'Combate' }, whisper: game.users.filter(u => u.isGM || token.testUserPermission?.(u, 'OWNER')).map(u => u.id),
    content: chatCard({ tool: 'mesa', title: `Fronte de ${token.name}`, html: '<div data-t20tk-fronte></div>', note: `Sem escolher, fica a última direção do movimento (${BOOK}).` }),
    flags: { [MODULE_ID]: { [CARD]: { uuid: token.uuid, shield: !!shieldOf(actor) } } }
  });
}

function decorate(message, html) {
  const card = message.flags?.[MODULE_ID]?.[CARD], box = card && html?.querySelector?.('[data-t20tk-fronte]');
  if (!box) return;
  const token = globalThis.fromUuidSync?.(card.uuid), can = !!token?.isOwner, now = token ? facingOf(token) : '', hand = flag(token?.actor, HAND) ?? 'esquerda';
  const b = (k, v, label, active = false) => `<button type="button" data-${k}="${v}" ${can ? '' : 'disabled'} ${active ? 'aria-pressed="true"' : ''}>${active ? '✓ ' : ''}${label}</button>`;
  box.innerHTML = `<div class="t20tk-test-row">${Object.entries(FACING_LABELS).map(([k, l]) => b('fronte', k, l, k === now)).join('')}</div>${card.shield ? `<div class="t20tk-test-row">${b('erguer', 'retaguarda', 'Erguer escudo: retaguarda')}${b('erguer', hand === 'esquerda' ? 'direita' : 'esquerda', 'Outro flanco')}${b('mao', hand === 'esquerda' ? 'direita' : 'esquerda', `Escudo na mão ${hand}: trocar`)}</div>` : ''}`;
  box.addEventListener('click', async ev => {
    const d = ev.target.closest('button')?.dataset;
    if (!d || !token) return;
    ev.preventDefault();
    try {
      if (d.fronte) await setFacing(token, d.fronte);
      else if (d.erguer) await raiseShield(token, d.erguer);
      else if (d.mao) await token.actor.update({ [`flags.${MODULE_ID}.${HAND}`]: d.mao });
      box.replaceWith(Object.assign(document.createElement('div'), { innerHTML: '<p>Pronto.</p>' }));
    } catch (error) { log(error); ui.notifications.error(error.message); }
  });
}

async function onMove(doc, movement, _operation, user) {
  if (user?.id !== game.user?.id || !on('positioning') || !game.combat?.started) return;
  const to = movement.destination ?? movement.passed?.waypoints?.at(-1), from = movement.passed?.waypoints?.at(-2) ?? movement.origin;
  const f = to && from ? facingFrom(to.x - from.x, to.y - from.y) : null;
  if (f && f !== facingOf(doc)) await doc.update({ [`flags.${MODULE_ID}.${FACING}`]: f });
}

/* ---------- cobertura leve ---------- */

/** Liga ou desliga a cobertura leve em quem está atrás de algo: +5 na Defesa e, com a regra, +5 em Reflexos. */
export async function toggleCover(ref, state = null) {
  const actor = actorOf(ref);
  if (!actor?.isOwner) throw new Error('Você não controla essa ficha.');
  const old = [...actor.effects].filter(e => flag(e, COVER)), want = state ?? !old.length;
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old.map(e => e.id));
  if (!want) return false;
  const reflex = on('coverReflex');
  await applyTimedEffect(actor, {
    name: 'Cobertura leve', img: 'icons/svg/wall.svg',
    description: `<p>+5 na Defesa contra quem está do outro lado (JdA p. 239)${reflex ? ' e +5 em Reflexos contra efeitos vindos de lá (Heróis de Arton p. 297)' : ''}. Desligue ao sair de trás da cobertura ou se o ataque vier de outro lado.</p>`,
    changes: [change('system.attributes.defesa.bonus', 5), ...(reflex ? [change('system.pericias.refl.bonus', 5)] : [])], flags: { [MODULE_ID]: { [COVER]: true } }
  }, 'cena');
  return true;
}

/* ---------- escalar criaturas ---------- */

const sizeOf = actor => actor?.system?.tracos?.tamanho ?? 'med';
/** Pede o teste de escalada contra o alvo marcado. A criatura precisa ser Grande ou maior e duas categorias acima. */
export async function climbCreature(actor, target = null) {
  if (!on('climbCreatures')) throw new Error('A regra Escalar criaturas está desligada nas Regras da mesa.');
  if (!actor?.isOwner) throw new Error('Você não controla essa ficha.');
  const doc = target?.document ?? target ?? [...(game.user?.targets ?? [])][0]?.document, prey = doc?.actor;
  if (!prey) throw new Error('Marque a criatura no mapa.');
  const need = climbNeed(sizeOf(actor), sizeOf(prey));
  if (!need) throw new Error(`${prey.name} não é grande o bastante para escalar: precisa ser Grande ou maior e duas categorias acima.`);
  const now = flag(actor, CLIMB);
  if (now?.uuid !== doc.uuid) await actor.update({ [`flags.${MODULE_ID}.${CLIMB}`]: { uuid: doc.uuid, name: doc.name, need, steps: 0, fast: (Number(actor.system?.attributes?.movement?.climb?.value ?? actor.system?.attributes?.movement?.climb) || 0) > 0 } });
  const { requestOpposed } = await import('../testes/testes-actions.js');
  return requestOpposed({ actor: tokenOf(actor)?.document ?? actor, target: doc, pair: 'escalar', title: `Escalar ${doc.name}` });
}

async function endClimb(actor) {
  await actor.update({ [`flags.${MODULE_ID}.-=${CLIMB}`]: null });
  const ids = [...actor.effects].filter(e => flag(e, CLIMB)).map(e => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
}

async function onOpposed({ writer, test }) {
  if (!writer || !on('climbCreatures') || !test?.title?.startsWith('Escalar ')) return;
  const actor = actorOf(await fromUuid(test.a.uuid)), state = flag(actor, CLIMB);
  if (!state || state.uuid !== test.b.uuid) return;
  // Deslocamento de escalada: +5, somado aqui porque não aparece na rolagem.
  const diff = (Number(test.results?.a?.total) || 0) + (state.fast ? 5 : 0) - (Number(test.results?.b?.total) || 0), won = diff === 0 ? test.winner === 'a' : diff > 0;
  const next = climbStep(state, diff, won), was = state.steps >= state.need, top = next.steps >= next.need;
  if (next.ended) {
    await endClimb(actor);
    if (next.fall) {
      const roll = await new Roll(`${next.fall}d6[impacto]`, {}, { type: 'damage' }).evaluate();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: 'Queda da criatura' });
      await actor.applyDamageV2(roll, 1);
    }
    await applyCondition(actor, 'caido');
  } else if (next.steps !== state.steps) await actor.update({ [`flags.${MODULE_ID}.${CLIMB}`]: next });
  if (top && !was) await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Na cabeça de ${state.name}`, img: 'icons/svg/up.svg', type: 'base', disabled: false, transfer: false,
    description: '<p>+2 na margem de ameaça e +1 no multiplicador contra ela, que conta como desprevenida (−5 na Defesa, já no cartão). Você tem camuflagem contra ela: 20% de chance de falha nos ataques dela.</p>',
    changes: [change('criticoM', -2), change('criticoX', 1)],
    flags: { tormenta20: { onuse: true, attack: true, self: false, skill: false, ability: false, power: false, spell: false, consumable: false, aumenta: false, custo: '', items: '', durationScene: true }, [MODULE_ID]: { [CLIMB]: true } }
  }]);
  await postCard(actor, {
    tool: 'mesa', tone: won ? 'success' : 'warning', title: next.ended ? `${actor.name} caiu` : top ? `${actor.name} está na cabeça de ${state.name}` : won ? `${actor.name} subiu` : `${actor.name} não conseguiu subir`,
    rows: [['Avanços', `${next.steps} de ${next.need}`], ...(state.fast ? [['Escalada', '+5']] : [])], note: next.ended ? 'Perdeu por 5 ou mais: 2d6 por avanço e caído.' : top ? 'No início de cada turno, um teste como ação livre para se manter (Heróis de Arton p. 300).' : ''
  });
}

async function onTurnStart({ writer, actor, combat }) {
  if (!writer || !actor) return;
  const token = tokenOfCombatant(combat?.combatants?.find(c => c.actor?.uuid === actor.uuid));
  if (flag(token, RAISED)) await token.update({ [`flags.${MODULE_ID}.-=${RAISED}`]: null });
  const state = flag(actor, CLIMB);
  if (on('climbCreatures') && state && state.steps >= state.need) {
    const doc = await fromUuid(state.uuid);
    if (doc) await climbCreature(actor, doc); else await endClimb(actor);
  }
}

/** Linha "Escalar" na janela de ataque, quando o alvo marcado é grande o bastante. */
function climbRow(app, html) {
  const actor = app?.item?.actor, root = html?.[0] ?? html, form = root?.querySelector?.('form');
  if (!on('climbCreatures') || app?.item?.type !== 'arma' || !form || form.querySelector('[data-t20tk-climb]')) return;
  const doc = [...(game.user?.targets ?? [])][0]?.document;
  if (!doc?.actor || !climbNeed(sizeOf(actor), sizeOf(doc.actor))) return;
  form.insertAdjacentHTML('beforeend', `<div class="form-group"><button type="button" data-t20tk-climb title="Ação de movimento: Acrobacia ou Atletismo contra Reflexos (Heróis de Arton p. 300)">Escalar ${escapeHtml(doc.name)} em vez de atacar</button></div>`);
  form.querySelector('[data-t20tk-climb]').addEventListener('click', async ev => {
    ev.preventDefault();
    try { await climbCreature(actor, doc); await app.close(); } catch (error) { log(error); ui.notifications.error(error.message); }
  });
}

/* ---------- mais armas ágeis ---------- */

/** Marca (ou desmarca) Ágil e, com Acuidade com Arma, passa ataque e dano para Destreza quando ela é maior. */
async function syncAgile(item) {
  if (item?.type !== 'arma' || !item.actor?.isOwner || !isMoreAgile(item.name)) return;
  const want = on('moreAgile'), saved = flag(item, AGILE);
  if (!want) {
    if (!saved) return;
    await item.update({ 'system.propriedades.agi': false, 'system.propriedades.agil': false, 'system.rolls': saved.rolls, [`flags.${MODULE_ID}.-=${AGILE}`]: null });
    return;
  }
  const a = item.actor.system?.atributos ?? {}, dex = hasPower(item.actor, 'Acuidade com Arma') && Number(a.des?.value) > Number(a.for?.value);
  if (saved && saved.dex === dex) return;
  if (!saved && item.system?.propriedades?.agi) return;
  const original = saved?.rolls ?? foundry.utils.deepClone(item.system.rolls ?? []);
  const rolls = foundry.utils.deepClone(original);
  // Azagaia arremessada continua com Pontaria: só o ataque de Luta muda.
  const melee = rolls.some(r => r.type === 'ataque' && r.parts?.[1]?.[0] === 'luta');
  if (dex && melee) for (const r of rolls) {
    if (r.type === 'ataque' && r.parts?.[1]?.[0] === 'luta' && !r.parts[1][1]) r.parts[1][1] = 'des';
    if (r.type === 'dano') for (const p of r.parts ?? []) if (p[0] === '@for') p[0] = '@des';
  }
  await item.update({ 'system.propriedades.agi': true, 'system.propriedades.agil': true, 'system.rolls': rolls, [`flags.${MODULE_ID}.${AGILE}`]: { rolls: original, dex } });
}
export async function syncAllAgile() {
  if (!isActiveGM()) return;
  for (const a of game.actors ?? []) for (const i of a.items) if (i.type === 'arma' && isMoreAgile(i.name)) await syncAgile(i).catch(log);
}

/* ---------- ganchos ---------- */

/** Ferramentas do Painel do Mestre para as três regras de posição. */
function addTools() {
  registerTool({ id: 'cobertura', group: 'Combate', label: 'Cobertura leve: ligar ou desligar', hint: '+5 na Defesa enquanto estiver ligada.', book: 'JdA p. 239', needs: 1, run: async uuids => { for (const a of await actorsOf(uuids)) await toggleCover(a); } });
  registerTool({ id: 'fronte', group: 'Combate', label: 'Fronte e escudo', hint: 'Para onde o token olha e o lado que o escudo cobre.', book: BOOK, needs: 1, when: () => on('positioning'), run: async uuids => {
    const tokens = (await actorsOf(uuids)).map(a => tokenOf(a)).filter(Boolean).map(t => t.document ?? t);
    if (!tokens.length) throw new Error('Os marcados não têm token na cena.');
    const data = await askForm('Fronte e escudo', selectField('dir', 'Virar para', [['', 'não mudar'], ...Object.entries(FACING_LABELS)]) + selectField('side', 'Erguer escudo', [['', 'não'], ...Object.entries(SIDE_LABELS).filter(([k]) => k !== 'fronte')]));
    if (data) for (const t of tokens) { if (data.dir) await setFacing(t, data.dir); if (data.side) await raiseShield(t, data.side); }
  } });
  registerTool({ id: 'escalar', group: 'Combate', label: 'Escalar criatura marcada como alvo', hint: 'Subir numa criatura maior e agarrar-se nela.', book: 'Heróis de Arton', needs: 1, when: () => on('climbCreatures'), run: async uuids => { for (const a of await actorsOf(uuids)) await climbCreature(a); } });
}

let installed = false;
export function installPosicao() {
  if (installed) return;
  installed = true;
  addTools();
  registerDefenseModifier(positionDefense);
  registerDefenseModifier(({ attacker, target }) => {
    const s = flag(attacker?.actor, CLIMB);
    return on('climbCreatures') && s?.uuid === target?.uuid && s.steps >= s.need ? [{ value: -5, label: 'desprevenida contra quem está na cabeça' }] : [];
  });
  Hooks.on('moveToken', (...a) => { onMove(...a).catch(log); });
  Hooks.on('renderChatMessageHTML', (m, html) => { try { decorate(m, html); } catch (error) { log(error); } });
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { climbRow(app, html); } catch (error) { log(error); } });
  Hooks.on(hookName('turnEnd'), p => { if (p?.writer && p.actor && on('positioning')) askFacing(p.combat ?? game.combat, p.actor).catch(log); });
  Hooks.on(hookName('turnStart'), p => { onTurnStart(p).catch(log); });
  Hooks.on(hookName('opposedResult'), p => { onOpposed(p).catch(log); });
  Hooks.on('deleteCombat', combat => { if (isActiveGM()) for (const c of combat.combatants) if (flag(c.actor, CLIMB)) endClimb(c.actor).catch(log); });
  const mine = userId => userId === game.user?.id;
  Hooks.on('createItem', (item, _o, userId) => {
    if (!mine(userId) || !item.actor) return;
    if (item.type === 'arma') syncAgile(item).catch(log);
    else if (item.type === 'poder') for (const i of item.actor.items) syncAgile(i).catch(log);
  });
  Hooks.on('updateSetting', s => { if (s.key === `${MODULE_ID}.${TABLE_RULES_SETTING}`) syncAllAgile().catch(log); });
}
