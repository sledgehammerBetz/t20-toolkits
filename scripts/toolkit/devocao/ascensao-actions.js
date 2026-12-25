/**
 * Ascensão a deus menor na ficha (regras em ascensao-rules.js): janela, buscas, dádivas e desafios divinos; e o aviso da
 * regra opcional de lançar magia com o nome de outro deus. O estado fica na flag `divino`; as dádivas numéricas, num
 * efeito só, refeito quando algo muda.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { DEVOTEES } from '../core/gods.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getTableRules } from '../core/table-rules.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { ADVENTURE_EFFECT } from '../fabricacao/entreaventuras-rules.js';
import { quest, questTests, shake } from '../fabricacao/entreaventuras-actions.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BOOK, GIFTS, NATURES, addRewards, divineChallenge, foreignGod, giftBlock, giftChanges, giftOf, giftSlots, normalizeDivine, supplicationDC } from './ascensao-rules.js';

const FLAG = 'divino', GIFT_EFFECT = 'dadivas', HUNTED = 'inquisidores', RIVAL = 'magiaDeRival';
const PATH = `flags.${MODULE_ID}.==${FLAG}`;
const log = error => console.error('[T20 Toolkit] Ascensão:', error);
const tagged = (actor, key) => [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[key]);

export const divineOf = actor => { const raw = actor?.flags?.[MODULE_ID]?.[FLAG]; return raw ? normalizeDivine(raw) : null; };
/** Status que vale agora: os Inquisidores tiram 1 até o fim da aventura. */
export const statusNow = actor => Math.max(0, (divineOf(actor)?.status ?? 0) - (tagged(actor, HUNTED).length ? 1 : 0));

async function syncGifts(actor) {
  const state = divineOf(actor);
  const old = tagged(actor, GIFT_EFFECT).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  const changes = state ? giftChanges(state, statusNow(actor)) : [];
  if (changes.length) await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: 'Dádivas divinas', img: 'icons/svg/angel.svg', changes: changes.map(([key, value]) => ({ key, mode: 2, value: String(value), priority: 0 })),
    description: '<p>Contam como bônus de estruturas: não somam com os de bases, domínios e negócios.</p>',
    flags: { tormenta20: { durationScene: false }, [MODULE_ID]: { [GIFT_EFFECT]: true } }
  }]);
}

export async function saveDivine(actor, patch) {
  const next = normalizeDivine({ ...divineOf(actor), ...patch });
  await actor.update({ [PATH]: next });
  await syncGifts(actor);
  return next;
}

/** Busca da ascensão: as recompensas viram status divino. `o`: opções da busca (perícias, ousada, bônus). */
export async function ascendQuest(actor, o) {
  const state = divineOf(actor);
  if (!state) return null;
  const out = await quest(actor, { ...o, purpose: state.status ? 'espalhar a fé' : 'ascender' });
  if (!out) return null;
  const next = await saveDivine(actor, addRewards(state, out.rewards));
  await postCard(actor, { tool: 'fabricacao', tone: next.status > state.status ? 'success' : 'info', title: next.status > state.status ? `Status divino ${next.status}` : 'Ascensão divina', subtitle: actor.name, rows: [['Recompensas para o próximo status', `${next.recompensas} de 2`]], note: !state.status && next.status ? `${next.guardiao ? 'Torne-se devoto do novo deus menor.' : 'Você perde a devoção que tinha e se torna devoto de si mesmo.'} ${BOOK}.` : '' });
  return next;
}

async function pickGift(actor) {
  const state = divineOf(actor);
  const open = GIFTS.filter(g => !giftBlock(state, g.id));
  if (!open.length) { ui.notifications.warn(`${actor.name} não pode receber outra dádiva agora.`); return false; }
  const skills = sheetSkills(actor).filter(s => !['luta', 'pont'].includes(s.key));
  const data = await toolkitDialog().prompt({
    window: { title: 'Dádiva divina' }, position: { width: 540 },
    content: `<div class="form-group"><label>Dádiva</label><select name="id">${open.map(g => `<option value="${g.id}">${g.label}: ${g.text}</option>`).join('')}</select></div>
      <div class="form-group"><label>Perícia</label><select name="pericia">${skills.map(s => `<option value="${s.key}">${escapeHtml(s.label)}</option>`).join('')}</select><p class="hint">Só para Aptidão Divina.</p></div>
      <div class="form-group"><label>Atributo</label><select name="atributo">${Object.entries(CONFIG.T20.atributos).map(([k, l]) => `<option value="${k}">${game.i18n.localize(l)}</option>`).join('')}</select><p class="hint">Só para Aprimoramento Divino.</p></div>`,
    ok: { label: 'Receber', callback: (_e, b) => Object.fromEntries(new FormData(b.form)) }, rejectClose: false
  });
  if (!data) return false;
  const g = giftOf(data.id), key = g.pick ? data[g.pick] : '';
  if (key && state.dadivas.some(d => d.id === g.id && d.key === key)) { ui.notifications.warn('Escolha outra perícia.'); return false; }
  await saveDivine(actor, { dadivas: [...state.dadivas, { id: g.id, ...(key ? { key } : {}) }] });
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: g.label, subtitle: actor.name, note: g.text });
  return true;
}

/** Busca por dádivas: uma dádiva por recompensa. */
export async function giftQuest(actor, o) {
  const state = divineOf(actor);
  if (!state?.status) return null;
  if (!giftSlots(state)) { ui.notifications.warn(`${actor.name} já tem o máximo de dádivas para o status divino.`); return null; }
  const out = await quest(actor, { ...o, purpose: 'receber dádivas' });
  for (let i = 0; i < (out?.rewards ?? 0) && giftSlots(divineOf(actor)); i++) if (!(await pickGift(actor))) break;
  return out;
}

/** Desafio divino do início do tempo entre aventuras. `o`: perícias da janela, para a Maldição. */
export async function rollChallenge(actor, o = {}) {
  const state = divineOf(actor);
  if (!state?.status) return null;
  const roll = await new Roll(`1d10 + ${state.status}`).evaluate();
  const c = divineChallenge(roll.total), rows = [];
  if (c.id === 'suplicas') {
    const s = sheetSkills(actor).find(x => x.key === 'reli');
    const ok = await questTests(actor, [['reli', s?.value ?? 0]], supplicationDC(state.status), 'Súplicas dos fiéis') === 1;
    if (!ok) await shake(actor, c.label);
    rows.push(['Teste', ok ? 'passou: nada acontece' : 'falhou']);
  } else if (c.id === 'ladainha') await applyCondition(actor, 'fatigado', { duracao: 'permanente', ignorarImunidade: true });
  else if (c.id === 'reza') await applyCondition(actor, 'frustrado', { duracao: 'permanente', ignorarImunidade: true });
  else if (c.id === 'inquisidores') await actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Inquisidores: status divino −1', img: 'icons/svg/downgrade.svg', changes: [], flags: { tormenta20: { durationScene: false }, [MODULE_ID]: { [ADVENTURE_EFFECT]: true, [HUNTED]: true } } }]);
  else if (c.id === 'interferencia') {
    const { isMagicItem } = await import('../melhorias/melhorias-actions.js');
    const items = [...actor.items].filter(isMagicItem);
    rows.push(['Item sorteado', items.length ? `${items[Math.floor(CONFIG.Dice.randomUniform() * items.length)].name}: tire da ficha` : 'nenhum item mágico']);
  } else if (c.id === 'maldicao') {
    const find = k => sheetSkills(actor).find(s => s.key === k)?.value ?? 0;
    const keys = [...new Set([o.first, o.second, 'reli', 'vont', 'fort'].filter(Boolean))].slice(0, 3);
    const wins = await questTests(actor, keys.map(k => [k, find(k)]), 20 + Math.floor(actorLevel(actor) / 2), c.label);
    rows.push(['Sucessos', `${wins} de 3`]);
    if (wins < 3) { await saveDivine(actor, { status: state.status - 1 }); await applyCondition(actor, 'alquebrado', { duracao: 'permanente' }); }
  }
  await postCard(actor, { tool: 'fabricacao', tone: c.id === 'nenhum' ? 'success' : 'warning', title: c.label, subtitle: `Desafio divino de ${actor.name}`, rows: [['1d10 + status', String(roll.total)], ...rows], note: c.text });
  return c.id;
}

/** Janela: conceito, natureza e correções do mestre (status, recompensas, dádivas a tirar). */
export async function editDivine(actor) {
  if (!actor?.isOwner) return null;
  const s = divineOf(actor) ?? normalizeDivine(), gm = !!game.user?.isGM;
  const label = d => { const g = giftOf(d.id); return `${g.label}${d.key ? ` (${g.pick === 'pericia' ? sheetSkills(actor).find(x => x.key === d.key)?.label ?? d.key : game.i18n.localize(CONFIG.T20.atributos[d.key] ?? d.key)})` : ''}`; };
  const data = await toolkitDialog().prompt({
    window: { title: 'Deus menor' },
    content: `<div class="form-group"><label>Deus de quê</label><input type="text" name="conceito" value="${escapeHtml(s.conceito)}"></div>
      <div class="form-group"><label>Natureza</label><select name="natureza">${NATURES.map(([k, l]) => `<option value="${k}" ${k === s.natureza ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-group"><label>É guardião divino de outro ser</label><input type="checkbox" name="guardiao" ${s.guardiao ? 'checked' : ''}></div>
      ${gm ? `<div class="form-group"><label>Status divino</label><input type="number" name="status" min="0" max="5" value="${s.status}"></div><div class="form-group"><label>Recompensas</label><input type="number" name="recompensas" min="0" max="1" value="${s.recompensas}"></div>${s.dadivas.length ? `<p>Dádivas (desmarque para tirar):</p>${s.dadivas.map((d, i) => `<div class="form-group"><label>${escapeHtml(label(d))}</label><input type="checkbox" name="d${i}" checked></div>`).join('')}` : ''}` : ''}`,
    ok: { label: 'Gravar', callback: (_e, b) => Object.fromEntries(new FormData(b.form)) }, rejectClose: false
  });
  if (!data) return null;
  return saveDivine(actor, { conceito: data.conceito, natureza: data.natureza, guardiao: !!data.guardiao, ...(gm ? { status: data.status, recompensas: data.recompensas, dadivas: s.dadivas.filter((_, i) => data[`d${i}`]) } : {}) });
}

/* ---------- magia com o nome de outro deus ---------- */

async function onSpell(p) {
  if (!p?.writer || !p.kinds?.includes('magia') || !getTableRules().rivalSpells || p.actor?.type !== 'character') return;
  const god = p.actor.system?.detalhes?.divindade ?? '', other = foreignGod(p.item?.name ?? '', god, Object.keys(DEVOTEES));
  if (!other) return;
  await postCard(p.actor, {
    whisper: 'gm', tool: 'mesa', title: `${p.item.name}: magia de ${other}`, subtitle: `${p.actor.name}, devoto de ${god}`,
    html: '<div data-t20tk-rival></div>', note: 'Se os deuses são rivais: Religião CD 20 ou −2 no próximo teste de perícia (Deuses de Arton p. 64).', flags: { [MODULE_ID]: { [RIVAL]: p.actor.id } }
  });
}

function decorate(message, html) {
  const id = message?.flags?.[MODULE_ID]?.[RIVAL], box = id && game.user?.isGM && html?.querySelector?.('[data-t20tk-rival]');
  if (!box || box.childElementCount) return;
  box.innerHTML = '<button type="button">São rivais: pedir o teste</button>';
  box.firstElementChild.addEventListener('click', async ev => {
    ev.preventDefault();
    ev.currentTarget.disabled = true;
    const { requestTest } = await import('../grupo/teste-pedido.js');
    await requestTest({ skill: 'reli', cd: 20, actorIds: [id] }).catch(log);
  });
}

let installed = false;
export function installAscensao() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('roll'), p => { onSpell(p).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
  // Os Inquisidores vêm e vão: as dádivas que dependem do status são refeitas.
  const run = (e, userId) => { if (userId === game.user?.id && e?.flags?.[MODULE_ID]?.[HUNTED]) syncGifts(e.parent).catch(log); };
  Hooks.on('createActiveEffect', (e, _o, userId) => run(e, userId));
  Hooks.on('deleteActiveEffect', (e, _o, userId) => run(e, userId));
}
