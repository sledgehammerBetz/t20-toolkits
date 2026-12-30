/**
 * Mesa: ganchos do chat, da ficha, da janela de uso e da régua.
 * - Rerolar e Inserir resultado no menu de contexto das mensagens com rolagem. Ao mudar o crítico de um ataque
 *   de arma, o dano da mesma mensagem é rolado de novo pelo próprio sistema (multiplicador, Lancinante etc.).
 * - Rolagem alterada ganha uma marca com o resultado original riscado.
 * - Cartão de dano, cura e mana com Desfazer e Refazer sempre que PV ou PM mudam por este cliente.
 * - Área ajustável: Alt + roda do mouse muda o tamanho do molde de área enquanto ele é posicionado.
 * - Prévia do ataque e do dano na janela de uso (aprimoramentos e bônus já somados).
 * - Régua de alcance: diagonal vale 1,5 m (só a régua de medir; o movimento segue a regra da cena).
 * - Metade do custo (Alta Arcana, Artista Completo): devolve o PM que o sistema gasta a mais.
 * Sem trocar métodos do sistema: só ganchos e uma subclasse da régua.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, messageItem, isToolkitMessage, usedData, summedCost, usedAsTruque } from '../core/t20.js';
import { getTableRules } from '../core/table-rules.js';
import { chatCard } from '../ui/chat.js';
import {
  d20Status, D20_OPTION_KEYS, parseDieValues,
  poolSnapshot, touchesPools, poolDiff, hasDiff, undoUpdate, diffRows, diffTitle, diffTone,
  formatRange, cleanFormula, critLabel, stepSquares, pathSquares,
  halfCostRefund, isHalfCostChange, redoUpdate, changedRolls, resizedArea
} from './mesa-rules.js';
import { toolkitDialog } from '../ui/dialog.js';

const rules = () => getTableRules();
const log = (...a) => console.error('[T20 Toolkit] Mesa:', ...a);

/* ---------- rerolar e inserir resultado ---------- */

/** Quem pode rerolar esta mensagem. Inserir resultado: só o mestre. */
export function canReroll(message, user = game.user) {
  if (!message?.rolls?.length || !message.isContentVisible) return false;
  const mode = rules().rerollMode;
  if (mode === 'off') return false;
  if (user.isGM) return true;
  return mode === 'own' && message.isAuthor;
}
export const canInsert = (message, user = game.user) => !!(user.isGM && message?.rolls?.length && rules().rerollMode !== 'off');

const rollLabel = (roll, i) => `${roll.options?.title || roll.options?.flavor || `Rolagem ${i + 1}`} (${roll.total})`;

/** Escolhe a rolagem quando a mensagem tem mais de uma (ataque e dano, por exemplo). */
async function pickRoll(message, title) {
  if (message.rolls.length === 1) return 0;
  const options = message.rolls.map((r, i) => `<option value="${i}">${escapeHtml(rollLabel(r, i))}</option>`).join('');
  const out = await toolkitDialog().prompt({
    window: { title },
    content: `<div class="form-group"><label>Rolagem</label><select name="roll">${options}</select></div>`,
    ok: { label: 'Escolher', callback: (_e, button) => Number(button.form.elements.roll.value) },
    rejectClose: false
  });
  return Number.isInteger(out) ? out : null;
}

/** Copia para a rolagem nova as opções dos d20 (margem de crítico, falha, CD) e o título. */
function carryOptions(from, to) {
  to.options = { ...from.options, ...to.options, title: from.options?.title, type: from.options?.type, rd: from.options?.rd, flavor: from.options?.flavor };
  to.dice.forEach((d, i) => {
    const o = from.dice?.[i];
    if (!o || Number(o.faces) !== Number(d.faces)) return;
    for (const k of D20_OPTION_KEYS) if (o.options?.[k] !== undefined) d.options[k] = o.options[k];
  });
  return to;
}

/** Mesma rolagem com os valores dos dados trocados pelos informados (modificadores kh/kl reaplicados). */
export async function rollWithValues(roll, valuesPerDie) {
  const copy = foundry.dice.Roll.fromData(roll.toJSON());
  for (const [i, d] of copy.dice.entries()) {
    const values = valuesPerDie[i];
    if (!values) continue;
    d.results = values.map(result => ({ result, active: true }));
    await d._evaluateModifiers?.();
  }
  copy._total = copy._evaluateTotal();
  return copy;
}

/** Janela para digitar os dados. */
async function askValues(roll) {
  const dice = roll.dice;
  if (!dice.length) { ui.notifications.warn('Esta rolagem não tem dados para trocar.'); return null; }
  const fields = dice.map((d, i) => `<div class="form-group"><label>${d.number}d${d.faces}</label><input type="text" name="d${i}" value="${escapeHtml(d.results.map(r => r.result).join(', '))}" autocomplete="off"></div>`).join('');
  for (;;) {
    const raw = await toolkitDialog().prompt({
      window: { title: 'Inserir resultado' },
      content: `<p class="hint">Valores de cada dado, separados por vírgula. Vale para dados físicos ou correções do mestre.</p>${fields}`,
      ok: { label: 'Aplicar', callback: (_e, button) => dice.map((_, i) => button.form.elements[`d${i}`].value) },
      rejectClose: false
    });
    if (!raw) return null;
    const parsed = dice.map((d, i) => parseDieValues(raw[i], { faces: Number(d.faces), count: Number(d.number) }));
    const bad = parsed.find(p => !p.ok);
    if (!bad) return parsed.map(p => p.values);
    ui.notifications.warn(bad.error);
  }
}

/** Troca a i-ésima rolagem no conteúdo do cartão (cartões do sistema guardam o HTML da rolagem). */
async function replaceRollHtml(content, index, roll, total) {
  if (!content || !/dice-roll/.test(content)) return content;
  const tpl = document.createElement('template');
  tpl.innerHTML = content;
  const holders = tpl.content.querySelectorAll('.dice-roll');
  if (holders.length !== total) return content;
  const fresh = document.createElement('template');
  fresh.innerHTML = await roll.render();
  holders[index].replaceWith(...fresh.content.childNodes);
  return tpl.innerHTML;
}

/** Dano da mesma mensagem rolado de novo com o crítico novo, pelo `rollDamage` do sistema (só armas). */
async function rerollDamageForCrit(message, critical) {
  const itemData = message.flags?.tormenta20?.itemData;
  const card = String(message.content ?? '').match(/data-item-id="([^"]+)"/);
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  const item = actor?.items?.get(card?.[1] ?? '');
  if (!item || item.type !== 'arma' || !itemData?.rolls?.some(r => r.type === 'dano')) return null;
  const { rolled: _drop, ...system } = foundry.utils.deepClone(itemData);
  const clone = item.clone({ system }, { keepId: true });
  // Os bônus da janela de uso: postos depois de montar o item, para as melhorias da arma não entrarem duas vezes.
  if (message.flags?.[MODULE_ID]?.uso) {
    const used = foundry.utils.deepClone(usedData(message));
    if (used.criticoX) clone.system.criticoX = used.criticoX;
    if (used.rolls) clone.system.rolls = used.rolls;
  }
  clone.system.rolled = { Ataque: { _critical: critical } };
  await clone.rollDamage({ options: {} });
  const out = {};
  for (const r of clone.system.rolls.filter(x => x.type === 'dano')) {
    const roll = clone.system.rolled[r.name];
    if (roll) { roll.options.title = r.name; out[r.name] = roll; }
  }
  return out;
}

/**
 * Reroll ou valores informados numa rolagem da mensagem. Atualiza rolagens, HTML do cartão e o histórico
 * (`flags.t20-toolkit.mesa.history`), mostrado em baixo da mensagem.
 */
export async function changeRoll(message, index, { values = null, show3d = true } = {}) {
  const old = message.rolls[index];
  if (!old) return null;
  let roll = values ? await rollWithValues(old, values) : carryOptions(old, await old.reroll());
  if (!values && show3d) await game.dice3d?.showForRoll?.(roll, game.user, true, message.whisper?.length ? message.whisper : null, message.blind);
  const rolls = [...message.rolls];
  rolls[index] = roll;
  let content = await replaceRollHtml(message.content, index, roll, rolls.length);
  const entry = { kind: values ? 'insert' : 'reroll', index, user: game.user.name, title: old.options?.title || '', from: old.total, to: roll.total };

  // Crítico mudou num ataque: refaz o dano da mesma mensagem.
  const before = d20Status(old), after = d20Status(roll);
  if (before && after && before.critical !== after.critical && old.options?.type === 'attack') {
    try {
      const damage = await rerollDamageForCrit(message, after.critical);
      for (const [name, dmg] of Object.entries(damage ?? {})) {
        const j = rolls.findIndex(r => r.options?.title === name && r.options?.type === 'damage');
        if (j < 0) continue;
        if (show3d) await game.dice3d?.showForRoll?.(dmg, game.user, true, message.whisper?.length ? message.whisper : null, message.blind);
        entry.damage = { title: name, index: j, from: rolls[j].total, to: dmg.total };
        rolls[j] = dmg;
        content = await replaceRollHtml(content, j, dmg, rolls.length);
      }
      entry.critical = after.critical;
    } catch (error) { log(error); }
  }

  await saveRolls(message, rolls, content, entry, index === 0 ? roll.total : null);
  return { roll, entry };
}

/** Grava as rolagens novas, o HTML do cartão e uma linha no histórico da mensagem. */
async function saveRolls(message, rolls, content, entry, firstTotal = null) {
  const history = [...(message.flags?.[MODULE_ID]?.mesa?.history ?? []), entry];
  const update = { rolls: rolls.map(r => r.toJSON()), content, [`flags.${MODULE_ID}.mesa.history`]: history };
  if (firstTotal !== null && message.flags?.tormenta20?.rollTotal !== undefined) update['flags.tormenta20.rollTotal'] = firstTotal;
  await message.update(update);
}

/** Troca a i-ésima rolagem da mensagem por outra já avaliada (Escolher 10, por exemplo) e anota no histórico. */
export async function replaceRoll(message, index, roll, entry) {
  const rolls = [...message.rolls];
  if (!rolls[index]) return null;
  rolls[index] = roll;
  const content = await replaceRollHtml(message.content, index, roll, rolls.length);
  await saveRolls(message, rolls, content, { ...entry, index }, index === 0 ? roll.total : null);
  return roll;
}

/** Rolagem com `formula` somada no fim (as opções e os dados da original continuam). Devolve { roll, value }. */
export async function addToRoll(old, formula) {
  const extra = await new Roll(String(formula)).evaluate();
  if (extra.dice.length) await game.dice3d?.showForRoll?.(extra, game.user, true);
  const data = old.toJSON();
  const op = new foundry.dice.terms.OperatorTerm({ operator: '+' }).toJSON();
  op.evaluated = true;
  data.terms = [...data.terms, op, ...extra.terms.map(t => t.toJSON())];
  data.formula = `${old.formula} + ${formula}`;
  data.total = (Number(old.total) || 0) + (Number(extra.total) || 0);
  const roll = foundry.dice.Roll.fromData(data);
  roll._total = data.total;
  return { roll, value: extra.total };
}

async function onReroll(li) {
  const message = game.messages.get(li.dataset.messageId);
  const i = await pickRoll(message, 'Rerolar');
  if (i !== null) await changeRoll(message, i).catch(log);
}

async function onInsert(li) {
  const message = game.messages.get(li.dataset.messageId);
  const i = await pickRoll(message, 'Inserir resultado');
  if (i === null) return;
  const values = await askValues(message.rolls[i]);
  if (values) await changeRoll(message, i, { values }).catch(log);
}

function contextOptions(_app, options) {
  const msg = li => game.messages.get(li?.dataset?.messageId);
  options.push(
    { name: 'Rerolar', icon: '<i class="fa-solid fa-rotate"></i>', condition: li => canReroll(msg(li)), callback: onReroll },
    { name: 'Inserir resultado', icon: '<i class="fa-solid fa-dice-d20"></i>', condition: li => canInsert(msg(li)), callback: onInsert }
  );
}

function historyHtml(history) {
  // Os valores vêm das flags da mensagem, que o autor pode gravar: entram escapados como o resto.
  const t = v => escapeHtml(v);
  const line = h => {
    if (h.kind === 'take') {
      return `<li><i class="fa-solid fa-hand" inert></i> Escolheu ${t(h.value)}${h.title ? ` (${escapeHtml(h.title)})` : ''}: ${t(h.to)}${h.value === 0 ? ', só o bônus' : ''}${Number.isFinite(h.die) ? ` (o d20 rolado tinha dado ${h.die})` : ''}.</li>`;
    }
    if (h.kind === 'missa') {
      return `<li><i class="fa-solid fa-hands-praying" inert></i> Superar as Limitações (+1d6: ${t(h.die)}) por ${escapeHtml(h.user)}${h.title ? ` (${escapeHtml(h.title)})` : ''}: ${t(h.from)} → ${t(h.to)}</li>`;
    }
    if (h.kind === 'bonus') return `<li><i class="fa-solid fa-star" inert></i> ${t(h.label)}: ${t(h.from)} → ${t(h.to)} (+${t(h.die)}) por ${escapeHtml(h.user)}</li>`;
    const what = h.kind === 'insert' ? 'Resultado inserido' : 'Rerolado';
    const crit = h.critical === true ? ' · agora é crítico' : h.critical === false ? ' · deixou de ser crítico' : '';
    const dmg = h.damage ? ` · ${escapeHtml(h.damage.title)}: ${t(h.damage.from)} → ${t(h.damage.to)}` : '';
    return `<li><i class="fa-solid ${h.kind === 'insert' ? 'fa-dice-d20' : 'fa-rotate'}" inert></i> ${what} por ${escapeHtml(h.user)}${h.title ? ` (${escapeHtml(h.title)})` : ''}: ${t(h.from)} → ${t(h.to)}${crit}${dmg}</li>`;
  };
  return `<ul class="t20tk-mesa-history">${history.map(line).join('')}</ul>`;
}

/** Marca as rolagens alteradas: borda e o resultado original riscado ao lado do total. */
export function markChangedRolls(message, html) {
  const changed = changedRolls(message.flags?.[MODULE_ID]?.mesa?.history);
  if (!changed.size) return 0;
  const holders = html.querySelectorAll('.dice-roll');
  if (holders.length !== message.rolls.length) return 0;
  let n = 0;
  for (const [i, from] of changed) {
    const total = holders[i]?.querySelector('.dice-total');
    if (!total || total.querySelector('.t20tk-mesa-old')) continue;
    holders[i].classList.add('t20tk-mesa-changed');
    total.insertAdjacentHTML('afterbegin', `<s class="t20tk-mesa-old" title="Resultado original">${from}</s> `);
    n++;
  }
  return n;
}

/* ---------- dano, cura e mana com Desfazer ---------- */

const pending = new Map();   // uuid do ator → retrato de antes da atualização
const UNDO_OPTION = 't20tkUndo';

// Roda em toda atualização de ficha: as conferências baratas vêm antes de ler as Regras da mesa.
function rememberBefore(actor, change, options) {
  if (!actor || options?.[UNDO_OPTION] || !touchesPools(change) || !rules().damageUndo) return;
  pending.set(actor.uuid, { before: poolSnapshot(actor.system?.attributes), at: Date.now() });
}

async function onUpdateActor(actor, change, options, userId) {
  if (userId !== game.user.id) return;
  const snap = pending.get(actor.uuid);
  pending.delete(actor.uuid);
  if (!snap || options?.[UNDO_OPTION] || Date.now() - snap.at > 10000) return;
  const after = poolSnapshot(actor.system?.attributes);
  const diff = poolDiff(snap.before, after);
  if (!hasDiff(diff)) return;
  await postPoolCard(actor, snap.before, after, diff);
}

/** Cartão compacto: quem, quanto, antes e depois, e o botão Desfazer. Ameaças só para o mestre. */
export async function postPoolCard(actor, before, after, diff = poolDiff(before, after)) {
  const html = '<div class="t20tk-mesa-undo"><button type="button" data-t20tk-mesa="undo"><i class="fa-solid fa-rotate-left" inert></i> Desfazer</button></div>';
  const data = {
    speaker: ChatMessage.getSpeaker({ actor, token: actor.token }),
    content: chatCard({ tool: 'mesa', title: `${actor.name} ${diffTitle(diff)}`, tone: diffTone(diff), rows: diffRows(before, after, diff), html }),
    flags: { [MODULE_ID]: { mesa: { undo: { actor: actor.uuid, diff } } } }
  };
  if (!actor.hasPlayerOwner) data.whisper = ChatMessage.getWhisperRecipients('GM').map(u => u.id);
  return ChatMessage.create(data);
}

/** Desfaz: devolve a diferença sobre os valores de agora e marca a mensagem. */
export async function undoMessage(message) {
  const undo = message.flags?.[MODULE_ID]?.mesa?.undo;
  if (!undo || undo.done) return false;
  const actor = await fromUuid(undo.actor);
  if (!actor) { ui.notifications.warn('A ficha deste cartão não existe mais.'); return false; }
  const update = undoUpdate(undo.diff, poolSnapshot(actor.system?.attributes));
  if (Object.keys(update).length) await actor.update(update, { [UNDO_OPTION]: true });
  await message.update({ [`flags.${MODULE_ID}.mesa.undo.done`]: game.user.name });
  return true;
}

/** Refaz o que foi desfeito: aplica a diferença de novo sobre os valores de agora. */
export async function redoMessage(message) {
  const undo = message.flags?.[MODULE_ID]?.mesa?.undo;
  if (!undo?.done) return false;
  const actor = await fromUuid(undo.actor);
  if (!actor) { ui.notifications.warn('A ficha deste cartão não existe mais.'); return false; }
  const update = redoUpdate(undo.diff, poolSnapshot(actor.system?.attributes));
  if (Object.keys(update).length) await actor.update(update, { [UNDO_OPTION]: true });
  await message.update({ [`flags.${MODULE_ID}.mesa.undo.done`]: null, [`flags.${MODULE_ID}.mesa.undo.redone`]: game.user.name });
  return true;
}

const canUndo = message => game.user.isGM || message.isAuthor;

const undoButton = kind => Object.assign(document.createElement('button'), {
  type: 'button',
  innerHTML: kind === 'redo' ? '<i class="fa-solid fa-rotate-right" inert></i> Refazer' : '<i class="fa-solid fa-rotate-left" inert></i> Desfazer'
});

/** Botão do cartão: Desfazer, ou "Desfeito por" com Refazer; quem não pode só vê a anotação. */
function wireUndo(message, html, undo) {
  const slot = html.querySelector('[data-t20tk-mesa="undo"]');
  if (!slot) return;
  const box = slot.parentElement;
  const note = text => Object.assign(document.createElement('span'), { className: 't20tk-mesa-done', textContent: text });
  const parts = [];
  if (undo?.done) parts.push(note(`Desfeito por ${undo.done}`));
  else if (undo?.redone) parts.push(note(`Refeito por ${undo.redone}`));
  if (canUndo(message)) {
    const kind = undo?.done ? 'redo' : 'undo';
    const button = undoButton(kind);
    button.dataset.t20tkMesa = kind;
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      button.disabled = true;
      try { await (kind === 'redo' ? redoMessage(message) : undoMessage(message)); } catch (error) { log(error); button.disabled = false; }
    });
    parts.push(button);
  }
  slot.remove();
  box.append(...parts);
}

/* ---------- prévia na janela de uso ---------- */

/**
 * O sistema vem num arquivo só e não exporta applyOnUseEffects; quem a chama é o botão "Usar" da janela de uso.
 * Monta a janela da cópia sem desenhá-la e aperta o botão com um formulário feito dos dados.
 */
async function applyOnUseEffects(item, form) {
  const Dialog = game.tormenta20?.applications?.AbilityUseDialog;
  if (!Dialog) throw new Error('A janela de uso do Tormenta20 não está disponível.');
  let opened;
  const ready = new Promise(resolve => { opened = resolve; });
  const Probe = class extends Dialog { render() { opened(this); return this; } };
  const done = Dialog.create.call(Probe, item);
  // Sem rolagens nem aprimoramentos o sistema já aplica (com o formulário vazio) e não abre janela.
  const dialog = await Promise.race([ready, done.then(() => null)]);
  if (!dialog) return;
  const el = document.createElement('form');
  for (const [name, value] of Object.entries(foundry.utils.flattenObject(form))) {
    const input = document.createElement('input');
    input.name = name;
    if (typeof value === 'boolean') { input.type = 'checkbox'; input.checked = value; }
    else { input.type = typeof value === 'number' ? 'number' : 'text'; input.value = value ?? ''; }
    el.append(input);
  }
  dialog.data.buttons.use.callback([{ querySelector: () => el }]);
  await done;
}

const blank = v => ['', '0', undefined, null].includes(v);

/**
 * Um aprimoramento marcado no formulário maximiza ou minimiza o dano (mudança CUSTOM `dano` = max/min)?
 * O sistema leva isso em `options.minmax` da rolagem, que a prévia não recebe: aqui a prévia lê do formulário.
 */
export function forcedMinmax(item, form = {}) {
  const applied = foundry.utils.expandObject(form).aprs ?? {};
  let out = null;
  for (const [id, v] of Object.entries(applied)) {
    if (!v?.aplica) continue;
    const effect = item?.actor?.effects?.get?.(id) ?? item?.effects?.get?.(id);
    const ch = (effect?.changes ?? []).find(c => c.key === 'dano' && Number(c.mode) === 0 && ['max', 'min'].includes(c.value));
    if (ch) out = ch.value;
  }
  return out;
}

/** Ataque e dano que a arma, magia ou poder rolaria com o formulário como está. */
export async function previewFor(item, form = {}) {
  const { simplifyRollFormula } = game.tormenta20.dice;
  const clone = item.clone({}, { keepId: true });
  await applyOnUseEffects(clone, form);
  for (const r of clone.system.rolls ?? []) {
    if (r.type === 'ataque' && !blank(form.bonus)) r.parts.push([form.bonus, '']);
    if (r.type === 'dano' && !blank(form.bonusdano)) r.parts.push([form.bonusdano, r.parts[0]?.[1] ?? '']);
  }
  const out = { attack: null, damage: [], cost: Number(clone.system.ativacao?.custo) || 0 };
  if (clone.system.rolls?.some(r => r.type === 'ataque' && r.parts?.[0]?.[0])) {
    const hit = clone.getAttackToHit?.();
    if (hit) {
      // getAttackToHit já tira o d20 das partes (o sistema usa o resto no rótulo "+X").
      const d20 = form.rollKeep === 'khd20' || form.rollKeep === 'kld20' ? `2d20${form.rollKeep.slice(0, 2)}` : '1d20';
      const parts = [d20, ...hit.parts];
      out.attack = { formula: cleanFormula(simplifyRollFormula(parts.filterJoin('+'), hit.rollData)), crit: critLabel(clone.system.criticoM, clone.system.criticoX) };
    }
  }
  const dano = (clone.system.rolls ?? []).filter(r => r.type === 'dano' && r.parts?.[0]?.[0]);
  if (dano.length) {
    const run = async (critical, minmax) => {
      clone.system.rolled = { Ataque: { _critical: critical } };
      await clone.rollDamage({ options: { minmax } });
      return clone.system.rolled;
    };
    const forced = forcedMinmax(item, form);
    const [mn, mx] = forced ? [forced, forced] : ['min', 'max'];
    const lo = await run(false, mn), hi = await run(false, mx);
    const isWeapon = clone.type === 'arma';
    const clo = isWeapon ? await run(true, mn) : null, chi = isWeapon ? await run(true, mx) : null;
    for (const r of dano) {
      if (!lo[r.name] || !hi[r.name]) continue;
      out.damage.push({
        title: r.name,
        formula: cleanFormula(lo[r.name].formula),
        range: formatRange(lo[r.name].total, hi[r.name].total),
        crit: clo?.[r.name] ? { formula: cleanFormula(clo[r.name].formula), range: formatRange(clo[r.name].total, chi[r.name].total) } : null
      });
    }
  }
  return out;
}

function previewHtml(p) {
  const rows = [];
  if (p.attack) rows.push(`<div><dt>Ataque</dt><dd>${escapeHtml(p.attack.formula)} <small>crítico ${escapeHtml(p.attack.crit)}</small></dd></div>`);
  for (const d of p.damage) {
    const crit = d.crit ? ` <small>crítico ${escapeHtml(d.crit.formula)} (${escapeHtml(d.crit.range)})</small>` : '';
    rows.push(`<div><dt>${escapeHtml(d.title || 'Dano')}</dt><dd>${escapeHtml(d.formula)} (${escapeHtml(d.range)})${crit}</dd></div>`);
  }
  return rows.length ? `<p class="t20tk-mesa-preview-title"><i class="fa-solid fa-eye" inert></i> Prévia</p><dl>${rows.join('')}</dl>` : '';
}

function onAbilityDialog(app, html) {
  if (!rules().usePreview) return;
  const item = app?.item;
  if (!item?.actor || ['pericia', 'atributo'].includes(item.type) || !item.system?.rolls?.length) return;
  const root = html?.[0] ?? html;
  const form = root?.querySelector?.('form');
  if (!form || form.querySelector('.t20tk-mesa-preview')) return;
  const box = document.createElement('div');
  box.className = 't20tk-mesa-preview';
  (form.querySelector('.total-cost') ?? form.lastElementChild)?.before(box);
  let timer = null, seq = 0;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const data = new foundry.applications.ux.FormDataExtended(form).object;
        const p = await previewFor(item, data);
        if (mine === seq) box.innerHTML = previewHtml(p);
      } catch (error) {
        console.debug('[T20 Toolkit] Mesa: prévia indisponível.', error);
        if (mine === seq) box.innerHTML = '';
      }
      if (form.isConnected) app.setPosition?.({ height: 'auto' }); // a janela pode ter fechado durante a conta
    }, 120);
  };
  form.addEventListener('change', refresh);
  form.addEventListener('input', refresh);
  form.addEventListener('click', ev => { if (ev.target.closest('.numCtrl')) refresh(); });
  refresh();
}

/* ---------- régua de alcance ---------- */

const fmt = n => Number(n).toNearest(0.01).toLocaleString(game.i18n.lang);

function installRuler() {
  const Base = CONFIG.Canvas.rulerClass;
  if (!Base || Base.t20tkRange) return;
  CONFIG.Canvas.rulerClass = class T20tkRangeRuler extends Base {
    static t20tkRange = true;
    _getWaypointLabelContext(waypoint, state) {
      const ctx = super._getWaypointLabelContext(waypoint, state);
      const grid = canvas?.grid;
      if (!ctx?.distance || !rules().rangeRuler || !grid?.isSquare) return ctx;
      try {
        const points = [];
        for (let w = waypoint; w; w = w.previous) points.unshift(w);
        const offsets = points.map(p => grid.getOffset({ x: p.x, y: p.y }));
        ctx.distance.total = fmt(pathSquares(offsets) * grid.distance);
        if ('delta' in ctx.distance && offsets.length > 1) ctx.distance.delta = `+${fmt(stepSquares(offsets.at(-2), offsets.at(-1)) * grid.distance)}`;
      } catch (error) { console.debug('[T20 Toolkit] Mesa: régua.', error); }
      return ctx;
    }
  };
}

/* ---------- área ajustável no posicionamento ---------- */

/** Molde de área do sistema sendo posicionado agora (o que segue o mouse), se houver. */
export function areaPreview() {
  const Cls = game.tormenta20?.canvas?.AbilityTemplate;
  if (!Cls || !canvas?.ready) return null;
  return canvas.templates?.preview?.children?.find(c => c instanceof Cls) ?? null;
}

/** Um passo de tamanho no molde em posicionamento (sign > 0 aumenta). */
export function resizeAreaPreview(preview, sign) {
  if (!preview?.document) return null;
  const distance = resizedArea(preview.document, sign, canvas.dimensions?.distance);
  preview.document.updateSource({ distance });
  preview.refresh();
  return distance;
}

/**
 * Alt + roda: o sistema gira o molde pela roda (onwheel do canvas). Aqui, na fase de captura da janela,
 * a roda com Alt muda o tamanho e não chega ao giro nem ao zoom.
 */
function onAreaWheel(event) {
  if (!event.altKey || event.target !== canvas?.app?.view || !rules().areaResize) return;
  const preview = areaPreview();
  if (!preview) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  try { resizeAreaPreview(preview, event.deltaY < 0 ? 1 : -1); } catch (error) { log(error); }
}

/* ---------- metade do custo ---------- */

/** Efeitos de uso aplicados nesta mensagem que cortam o custo pela metade (os nomes vêm no cartão do sistema). */
export function halfCostEffects(item, message) {
  const applied = new Set((message?.flags?.tormenta20?.onUseEffects ?? []).map(e => e?.description));
  if (!applied.size) return [];
  const all = (() => { try { return item?.validOnUseEffects ?? []; } catch { return []; } })();
  return all.filter(ef => (ef.changes ?? []).some(isHalfCostChange)
    && (applied.has(ef.name) || applied.has(ef.sourceName) || applied.has(`${ef.parent?.name} - ${ef.name}`)));
}

/** Quanto devolver por esta mensagem do sistema (0 se nada a corrigir). */
export function halfCostRefundFor(actor, item, message) {
  if (!actor || !item || !halfCostEffects(item, message).length) return 0;
  return halfCostRefund({
    custo: summedCost(message, item),
    baseCusto: item.system?.ativacao?.custo,
    custoPM: actor.system?.modificadores?.custoPM,
    truque: usedAsTruque(item.type, message.flags?.tormenta20?.onUseEffects)
  });
}

/**
 * O sistema gasta o PM antes de criar o cartão do item, então aqui a ficha já mostra o gasto.
 * Devolve a diferença e explica no chat.
 */
async function onHalfCost(message, userId) {
  if (userId !== game.user.id || !rules().halfCostFix || isToolkitMessage(message)) return;
  if (message.flags?.[MODULE_ID]?.ritual) return;   // o cartão do ritual já acerta os PM (magias-actions.js)
  if (!game.settings.get('tormenta20', 'automaticManaSpend')) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor?.isOwner) return;
  const item = messageItem(actor, message);
  const refund = halfCostRefundFor(actor, item, message);
  if (!refund) return;
  const pm = actor.system.attributes.pm;
  const value = Math.min(Number(pm.max) || 0, (Number(pm.value) || 0) + refund);
  if (value === pm.value) return;
  await actor.update({ 'system.attributes.pm.value': value });
  const names = halfCostEffects(item, message).map(e => e.name).join(', ');
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: chatCard({ tool: 'mesa', title: 'Metade do custo', html: `<p class="t20tk-chat-note">${escapeHtml(`${names}: ${actor.name} recebe de volta ${refund} PM. O sistema cobrou o custo cheio de ${item.name}.`)}</p>` }),
    flags: { [MODULE_ID]: { mesa: { halfCost: refund } } },
    ...(actor.hasPlayerOwner ? {} : { whisper: ChatMessage.getWhisperRecipients('GM').map(u => u.id) })
  });
}

/* ---------- ganchos ---------- */

let installed = false;
export function installMesa() {
  if (installed) return;
  installed = true;
  installRuler();
  window.addEventListener('wheel', onAreaWheel, { capture: true, passive: false });
  import('./janela.js').then(m => m.installJanela()).catch(log);
  Hooks.on('getChatMessageContextOptions', contextOptions);
  Hooks.on('preUpdateActor', (actor, change, options) => rememberBefore(actor, change, options));
  // Token sem vínculo: a mudança pode chegar só pelo delta; o retrato repetido é o mesmo e não atrapalha.
  Hooks.on('preUpdateActorDelta', (delta, change, options) => rememberBefore(delta?.parent?.actor, change, options));
  Hooks.on('updateActor', (...args) => { onUpdateActor(...args).catch(log); });
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onAbilityDialog(app, html); } catch (error) { log(error); } });
  Hooks.on('createChatMessage', (message, _o, userId) => { onHalfCost(message, userId).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    const mesa = message.flags?.[MODULE_ID]?.mesa;
    if (!mesa || !html?.querySelector) return;
    if (mesa.history?.length) {
      try { markChangedRolls(message, html); } catch (error) { log(error); }
      html.querySelector('.message-content')?.insertAdjacentHTML('beforeend', historyHtml(mesa.history));
    }
    if (mesa.undo) wireUndo(message, html, mesa.undo);
  });
}
