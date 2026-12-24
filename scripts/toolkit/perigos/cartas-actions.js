/**
 * Masmorra procedural e Oráculo dos Deuses na mesa (regras em cartas-rules.js): um cartão que só o mestre vê. Ele puxa
 * as cartas, conta as câmaras e guarda o caminho. A bênção ou a maldição do deus sorteado vira efeito nas fichas, onde
 * dá para contar, e sai quando a exploração acaba.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml, fold } from '../core/t20.js';
import { chatCard, postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BOOK, ORACLE, ORACLE_BOOK, RD_TYPES, SUITS, cardName, chamber, chamberExit, corridor, drawCard, newCardDungeon, oracleBlesses, oracleEffect } from './cartas-rules.js';

export const CARDS_FLAG = 'masmorraCartas';
const ORACLE_FLAG = 'oraculo';
const PATH = `flags.${MODULE_ID}.==${CARDS_FLAG}`;
const log = error => console.error('[T20 Toolkit] Masmorra de cartas:', error);
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz a masmorra.'); };
export const cardsOf = message => message?.flags?.[MODULE_ID]?.[CARDS_FLAG] ?? null;
const formData = button => Object.fromEntries(new FormData(button.form));
const d = async sides => (await new Roll(`1d${sides}`).evaluate()).total;
async function actorsOf(uuids) {
  const out = new Map();
  for (const uuid of uuids ?? []) { const doc = await fromUuid(uuid); const a = doc?.documentName === 'Actor' ? doc : doc?.actor; if (a) out.set(a.uuid, a); }
  return [...out.values()];
}
const partyLevel = actors => (actors.length ? Math.max(1, Math.round(actors.reduce((s, a) => s + actorLevel(a), 0) / actors.length)) : 1);

/** Posta o cartão (só o mestre vê). `naipes`: copas (cultistas), ouros (bandidos), espadas (kobolds), paus (mortos-vivos). */
export async function startCards(uuids = [], { naipes = ['ouros'], camaras = 6 } = {}) {
  requireGM();
  const actors = await actorsOf(uuids);
  const state = newCardDungeon({ suits: naipes, rooms: camaras, uuids: actors.map(a => a.uuid) });
  if (!state.suits.length) throw new Error(`Naipe desconhecido. Use: ${Object.keys(SUITS).join(', ')}.`);
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, whisper: game.users.filter(u => u.isGM).map(u => u.id),
    content: chatCard({ tool: 'mestre', title: 'Masmorra de cartas', subtitle: state.suits.map(s => SUITS[s].label).join(' e '), html: '<div data-t20tk-cartas></div>', note: BOOK }),
    flags: { [MODULE_ID]: { [CARDS_FLAG]: state } }
  });
}

export async function openCards(uuids = []) {
  requireGM();
  const data = await toolkitDialog().prompt({
    window: { title: 'Masmorra de cartas' },
    content: `<fieldset><legend>Quem mora aqui</legend>${Object.entries(SUITS).map(([k, s], i) => `<div class="form-group"><label>${s.label} (${s.name})</label><input type="checkbox" name="s-${k}" ${i === 1 ? 'checked' : ''}></div>`).join('')}</fieldset>
      <div class="form-group"><label>Câmaras</label><input type="number" name="camaras" value="6" min="1" max="60"></div>
      <p class="hint">Curta: 4 a 6 câmaras. O Oráculo dos Deuses fica no cartão. Marque os personagens antes, para o nível do grupo e os efeitos.</p>`,
    ok: { label: 'Começar', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  return data ? startCards(uuids, { naipes: Object.keys(SUITS).filter(k => data[`s-${k}`]), camaras: Number(data.camaras) || 6 }) : null;
}

async function clearOracle(state) {
  for (const actor of await actorsOf(state.uuids)) {
    const ids = [...(actor.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[ORACLE_FLAG]).map(e => e.id);
    if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  }
}

/** Põe a bênção ou a maldição nas fichas e guarda no cartão. */
async function setOracle(state, god, mode, rd) {
  await clearOracle(state);
  const { text, changes } = oracleEffect(god, mode, { rd });
  if (changes.length) for (const actor of await actorsOf(state.uuids)) {
    await actor.createEmbeddedDocuments('ActiveEffect', [{
      name: `${mode === 'maldicao' ? 'Maldição' : 'Bênção'} de ${god}`, img: mode === 'maldicao' ? 'icons/svg/downgrade.svg' : 'icons/svg/angel.svg',
      changes: changes.map(([key, value]) => ({ key, mode: 2, value, priority: 0 })), description: `<p>${escapeHtml(text)} (${ORACLE_BOOK})</p>`,
      flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [ORACLE_FLAG]: god } }
    }]);
  }
  return { god, mode, rd, text };
}

async function oracle(state) {
  const now = state.oracle, actors = await actorsOf(state.uuids);
  const gods = Object.keys(ORACLE), drawn = now?.god ?? gods[Math.floor(Math.random() * gods.length)];
  const pick = await toolkitDialog().wait({
    window: { title: 'Oráculo dos Deuses' },
    content: `<div class="form-group"><label>Divindade</label><select name="god">${gods.map(g => `<option ${g === drawn ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="form-group"><label>Aposta do jogador</label><select name="guess"><option value="par">Par</option><option value="impar">Ímpar</option></select></div>
      <div class="form-group"><label>Redução (Kallyadranoch)</label><select name="rd">${Object.entries(RD_TYPES).map(([k, l]) => `<option value="${k}" ${k === now?.rd ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-group"><label>Deus secreto</label><input type="checkbox" name="secret"></div>
      <p class="hint">Acertar o 1d4 dá a bênção. Com um devoto do deus no grupo, só o 1 amaldiçoa. Quem descobre um deus secreto ganha a bênção aprimorada numa câmara, ou desfaz a maldição com Religião CD 20 (+5 para devoto de deus rival). Sem as cartas de Azgher, Khalmyr, Lena e Tenebra.</p>`,
    rejectClose: false,
    buttons: [
      { action: 'roll', label: 'Rolar 1d4', default: true, callback: (_e, button) => ({ op: 'roll', ...formData(button) }) },
      ...(now ? [now.mode === 'maldicao' ? { action: 'undo', label: 'Desfazer a maldição', callback: () => ({ op: 'bencao' }) } : { action: 'better', label: now.mode === 'aprimorada' ? 'Voltar à bênção normal' : 'Bênção aprimorada', callback: () => ({ op: now.mode === 'aprimorada' ? 'bencao' : 'aprimorada' }) }] : [])
    ]
  });
  if (!pick?.op) return null;
  if (pick.op !== 'roll') return { ...state, oracle: await setOracle(state, now.god, pick.op, now.rd) };
  const devotee = actors.some(a => fold(a.system?.detalhes?.divindade) === fold(pick.god)), roll = await d(4);
  const result = await setOracle(state, pick.god, oracleBlesses(roll, { devotee, guess: pick.guess }) ? 'bencao' : 'maldicao', pick.rd);
  if (!pick.secret) await postCard(null, { tool: 'mestre', tone: result.mode === 'maldicao' ? 'error' : 'success', title: `${pick.god} toca a masmorra`, subtitle: `1d4: ${roll}${devotee ? ', com devoto no grupo' : ''}`, rows: [[result.mode === 'maldicao' ? 'Maldição' : 'Bênção', result.text]], note: ORACLE_BOOK });
  return { ...state, oracle: result };
}

/** Passos do cartão: 'corredor', 'camara', 'saida', 'oraculo', 'encerrar'. Devolve o novo estado, ou null. */
export async function cardStep(message, op) {
  requireGM();
  const state = cardsOf(message);
  if (!state || state.ended) return null;
  let next = null;
  if (op === 'corredor') {
    const r = drawCard(state), level = partyLevel(await actorsOf(state.uuids));
    const c = corridor(r.card, { level, kingRoll: await d(2), exits: await d(2) });
    next = { ...r.state, log: [...state.log, `Corredor, ${cardName(r.card)}: ${c.text} Leva a ${c.exits} câmara${c.exits > 1 ? 's' : ''}.`] };
  } else if (op === 'camara') {
    const r = drawCard(state);
    let extra = {};
    if (r.card.suit === 'curinga') {
      let player, gm;
      do { player = await d(20); gm = await d(20); } while (player === gm);
      extra = { suit: state.suits[Math.floor(Math.random() * state.suits.length)], player, gm };
    }
    next = { ...r.state, found: state.found + 1, log: [...state.log, `Câmara ${state.found + 1}, ${cardName(r.card)}: ${chamber(r.card, extra)}`] };
  } else if (op === 'saida') { const n = await d(4); next = { ...state, log: [...state.log, `Saída, 1d4: ${n}. ${chamberExit(n)}`] }; }
  else if (op === 'oraculo') next = await oracle(state);
  else if (op === 'encerrar') { await clearOracle(state); next = { ...state, ended: true }; }
  else throw new Error(`Passo desconhecido: ${op}.`);
  if (next) await message.update({ [PATH]: next });
  return next;
}

function decorate(message, html) {
  const state = cardsOf(message), box = state && html?.querySelector?.('[data-t20tk-cartas]');
  if (!box) return;
  const btn = (op, label, title) => `<button type="button" data-mc-op="${op}" title="${escapeHtml(title)}">${label}</button>`;
  const over = state.found >= state.rooms;
  box.innerHTML = `<dl class="t20tk-chat-rows"><div><dt>Câmaras</dt><dd>${state.found} de ${state.rooms}</dd></div><div><dt>Cartas</dt><dd>${state.deck.length}</dd></div>
      ${state.oracle ? `<div><dt>${state.oracle.mode === 'maldicao' ? 'Maldição' : state.oracle.mode === 'aprimorada' ? 'Bênção aprimorada' : 'Bênção'} de ${escapeHtml(state.oracle.god)}</dt><dd>${escapeHtml(state.oracle.text)}</dd></div>` : ''}</dl>
    <ol class="t20tk-chat-items">${state.log.slice(-4).map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ol>
    ${over && !state.ended ? '<p class="t20tk-chat-note">Última câmara: pode ser a dama ou o rei do naipe. Corredor novo não tem saída.</p>' : ''}
    ${state.ended ? '<p class="t20tk-chat-note">Exploração encerrada.</p>' : game.user?.isGM ? `<div class="t20tk-test-list">${btn('corredor', 'Corredor', 'Puxa a carta do corredor')}${over ? '' : btn('camara', 'Câmara', 'Puxa a carta da câmara')}${btn('saida', 'Fim da câmara (1d4)', 'Há corredor saindo daqui?')}${btn('oraculo', 'Oráculo dos Deuses', 'Bênção ou maldição na masmorra inteira')}${btn('encerrar', 'Encerrar', 'Tira a bênção ou a maldição e fecha o cartão')}</div>` : ''}`;
  for (const b of box.querySelectorAll('[data-mc-op]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    for (const x of box.querySelectorAll('button')) x.disabled = true;
    try { await cardStep(message, b.dataset.mcOp); } catch (error) { log(error); ui.notifications.error(error.message); }
    for (const x of box.querySelectorAll('button')) x.disabled = false;
  });
}

let installed = false;
export function installCartas() {
  if (installed) return;
  installed = true;
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
