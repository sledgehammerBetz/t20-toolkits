/**
 * Batalhas na mesa (regras em batalha-rules.js): o mestre monta com os heróis marcados e um cartão no chat guarda os
 * pontos de vitória, a posição, o evento da rodada e os testes de Guerra dos dois generais.
 */
import { MODULE_ID } from '../../constants.js';
import { actorFromUuid as actorOf, formData, formulaBonus as signed } from '../core/util.js';
import { actorLevel, escapeHtml } from '../core/t20.js';
import { chatCard, chatRow, postCard } from '../ui/chat.js';
import { cardButtons, cardLog } from '../mestre/cartao-acoes.js';
import { toolkitDialog } from '../ui/dialog.js';
import { tier } from '../dragao/opcionais-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { actorsOf as marked, registerTool } from '../mestre/ferramentas-actions.js';
import { BOOK, EVENTS, FACTORS, POSITIONS, SIZES, averageDamage, armyDie, casualties, closeRound, drawEvent, drawLoneEvents, enemyOf, loneBonus, factorTotal, heroBonus, needsEnemy, normalizeBattle, parseArmy, positionOf, positionText, reachable, stopBattle } from './batalha-rules.js';

export const BATTLE_FLAG = 'batalha';
const PATH = `flags.${MODULE_ID}.==${BATTLE_FLAG}`;
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz batalhas.'); };
const actorsOf = async uuids => (await Promise.all(uuids.map(actorOf))).filter(Boolean);
const warOf = actor => Number(actor?.system?.pericias?.guer?.value) || 0;

export const battleOf = message => { const raw = message?.flags?.[MODULE_ID]?.[BATTLE_FLAG]; return raw ? normalizeBattle(raw) : null; };

/** Janela: tamanho, generais e fatores de cada lado. Devolve a mensagem, ou null se cancelou. */
export async function openBattle(uuids = []) {
  requireGM();
  const best = Math.max(0, ...(await actorsOf(uuids)).map(warOf));
  const factors = k => Object.entries(FACTORS).map(([f, g]) => `<div class="form-group"><label>${g.label}</label><select name="${k}-${f}"><option value="0">não</option>${g.options.map(([v, t]) => `<option value="${v}">${t} (+${v})</option>`).join('')}</select></div>`).join('');
  const block = (k, label, war) => `<fieldset><legend>${label}</legend><div class="form-group"><label>Nome</label><input type="text" name="${k}-nome" placeholder="${label}"></div>
    <div class="form-group"><label>Guerra do general</label><input type="number" name="${k}-guerra" value="${war}"></div>${factors(k)}
    <div class="form-group"><label>Moral</label><input type="number" name="${k}-moral" value="0"><p class="hint">Atuação CD 20: +1, e +1 a cada 5 acima. Falha por 5 ou mais: −2.</p></div>
    <div class="form-group"><label>Pontos de vitória no início</label><input type="number" name="${k}-pontos" value="0"></div></fieldset>`;
  const data = await toolkitDialog().prompt({
    window: { title: 'Batalha' },
    content: `<div class="form-group"><label>Nome</label><input type="text" name="title" placeholder="Batalha"></div>
      <div class="form-group"><label>Tamanho</label><select name="size">${Object.entries(SIZES).map(([k, s]) => `<option value="${k}" ${k === 'media' ? 'selected' : ''}>${s.label}</option>`).join('')}</select></div>
      <div class="form-group"><label>Pontos para vencer</label><input type="number" name="limit" min="1" value="10"><p class="hint">O padrão é 10. Limiar variado, do menor tamanho ao maior: ${Object.values(SIZES).map(s => s.limit).join(', ')}.</p></div>
      ${block('aliados', 'Aliados', best)}${block('inimigos', 'Inimigos', 10)}
      <div class="form-group stacked"><label>Tabela de inimigos do exército</label><textarea name="exercito" rows="6" placeholder="Nome | Defesa | Resistências | Ataque"></textarea><p class="hint">Opcional. Uma linha por inimigo, na ordem do dado: seis linhas rolam 1d6. Para um inimigo valer mais de um número, comece com 1-2 |.</p></div><p class="hint">${BOOK}</p>`,
    ok: { label: 'Começar', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  if (!data) return null;
  parseArmy(data.exercito); // tabela com erro avisa antes de postar o cartão
  const side = k => ({ pontos: data[`${k}-pontos`], nome: data[`${k}-nome`], guerra: data[`${k}-guerra`], mod: factorTotal(Object.fromEntries(Object.keys(FACTORS).map(f => [f, data[`${k}-${f}`]]))) + (Number(data[`${k}-moral`]) || 0) });
  return startBattle(uuids, { title: data.title, size: data.size, limit: data.limit, exercito: data.exercito, aliados: side('aliados'), inimigos: side('inimigos') });
}

/** Começa sem a janela. `opts`: { title, size, limit, exercito, aliados: { nome, guerra, mod, pontos }, inimigos }. `exercito`: ver parseArmy. */
export async function startBattle(uuids = [], opts = {}) {
  requireGM();
  const state = normalizeBattle({ ...opts, uuids, round: 1, log: [], ended: '', event: '', enemy: 0, groups: [] });
  return ChatMessage.create({
    speaker: { alias: 'Mestre' }, content: chatCard({ tool: 'mestre', title: state.title, html: '<div data-t20tk-batalha></div>' }), flags: { [MODULE_ID]: { [BATTLE_FLAG]: state } }
  });
}

/** Rola na tabela do exército para cada evento com luta. */
async function withEnemies(state) {
  const die = armyDie(state.exercito), roll = async id => (die && needsEnemy(id) ? (await new Roll(`1d${die}`).evaluate()).total : 0);
  const next = { ...state, enemy: state.groups.length ? 0 : await roll(state.event), groups: [] };
  for (const g of state.groups) next.groups.push({ ...g, enemy: await roll(g.event) });
  if (next.groups.length) next.enemy = next.groups[0].enemy;
  return next;
}

/** Sorteia o evento da rodada na posição escolhida. `extra`: ±2 do Posicionamento Avançado. */
export async function battleEvent(message, { pos = null, extra = 0 } = {}) {
  requireGM();
  const state = battleOf(message);
  if (!state || state.ended) return null;
  if (getTableRules().battleLone && state.uuids.length > 1 && (pos === null || typeof pos === 'object')) return loneEvents(message, state, pos);
  if (pos === null) {
    const data = await toolkitDialog().prompt({
      window: { title: `Rodada ${state.round}: evento` },
      content: `<div class="form-group"><label>Posição</label><select name="pos">${reachable(state.pos).map(p => `<option value="${p}" ${p === state.pos ? 'selected' : ''}>${POSITIONS[p].label} (${POSITIONS[p].mod >= 0 ? '+' : '−'}${Math.abs(POSITIONS[p].mod)})</option>`).join('')}</select></div>
        <div class="form-group"><label>Posicionamento avançado</label><select name="extra"><option value="0">não</option><option value="2">+2</option><option value="-2">−2</option></select><p class="hint">Opcional: Guerra CD ${SIZES[state.size].cd}.</p></div>`,
      ok: { label: 'Rolar evento', callback: (_e, button) => formData(button) }, rejectClose: false
    });
    if (!data) return null;
    ({ pos, extra } = data);
  }
  const roll = await new Roll('1d20').evaluate(), next = await withEnemies(drawEvent(state, { pos: Number(pos), natural: roll.total, extra: Number(extra) || 0 }));
  await message.update({ [PATH]: next });
  if (next.event === 'curandeiro') await healers(next);
  return next;
}
/** Lobos Solitários: posição de cada herói e um evento por posição ocupada. */
async function loneEvents(message, state, where = null) {
  if (!where) {
    const names = await Promise.all(state.uuids.map(actorOf)), at = u => positionOf(state, u);
    const data = await toolkitDialog().prompt({
      window: { title: `Rodada ${state.round}: posições` }, rejectClose: false,
      content: `${state.uuids.map((u, i) => `<div class="form-group"><label>${escapeHtml(names[i]?.name ?? 'Herói')}</label><select name="p${i}">${reachable(at(u)).map(p => `<option value="${p}" ${p === at(u) ? 'selected' : ''}>${POSITIONS[p].label}</option>`).join('')}</select></div>`).join('')}<p class="hint">Lobos Solitários (Guerra Artoniana p. 375): quem está na mesma posição divide o evento.</p>`,
      ok: { label: 'Rolar eventos', callback: (_e, button) => formData(button) }
    });
    if (!data) return null;
    where = Object.fromEntries(state.uuids.map((u, i) => [u, Number(data[`p${i}`])]));
  }
  const naturals = [];
  for (const _ of new Set(state.uuids.map(u => where[u] ?? positionOf(state, u)))) naturals.push((await new Roll('1d20').evaluate()).total);
  const next = await withEnemies(drawLoneEvents(state, { where, naturals }));
  await message.update({ [PATH]: next });
  for (const g of next.groups) if (g.event === 'curandeiro') await healers(g);
  return next;
}

async function healers(state) {
  const { applyBatch } = await import('../mestre/mestre-actions.js');
  for (const uuid of state.uuids) {
    const actor = await actorOf(uuid);
    if (!actor) continue;
    const t = tier(actorLevel(actor));
    await applyBatch([uuid], { modo: 'cura', valor: `${t}d8+${t}` });
    await applyBatch([uuid], { modo: 'pmMais', valor: String(t) });
  }
}

/** Bônus de uma rodada como pedaço de fórmula: "5" → " + 5", "-5" → " -5", "1d12+6" → " + 1d12+6". Vazio ou 0 não entra. */
function roundMod(raw) {
  const text = String(raw ?? '').replace(/[−–]/g, '-').trim();
  if (!text || /^[+-]?0+$/.test(text)) return '';
  if (!Roll.validate(text.replace(/^[+-]\s*/, ''))) throw new Error(`Bônus desta rodada: "${text}" não é um número nem uma fórmula.`);
  return /^[+-]/.test(text) ? ` ${text}` : ` + ${text}`;
}

/**
 * Fecha a rodada: bônus dos heróis e o teste oposto de Guerra. `opts` pula a janela: { damage, leader, lost, passed, banner,
 * killed, allyMod, foeMod }. `allyMod` e `foeMod`: bônus só desta rodada para cada general, número ou fórmula.
 */
export async function battleRound(message, opts = null) {
  requireGM();
  const state = battleOf(message);
  if (!state || state.ended) return null;
  if (!state.event) throw new Error('Sorteie o evento da rodada antes.');
  const lone = state.groups.length > 1, field = (name, label) => `<div class="form-group"><label>${label}</label><input type="number" name="${name}" min="0" value="0"></div>`;
  const check = (name, label, on = false) => `<div class="form-group"><label>${label}</label><input type="checkbox" name="${name}" ${on ? 'checked' : ''}></div>`;
  const mod = (name, who) => `<div class="form-group"><label>${escapeHtml(who)}: só nesta rodada</label><input type="text" name="${name}" placeholder="0"></div>`;
  const ask = async (e, last) => toolkitDialog().prompt({
    window: { title: `Rodada ${state.round}: ${e.label}` },
    content: `<p>${e.text}</p>${e.fight ? field('damage', e.leader ? 'Dano do grupo, fora o do oficial' : 'Dano causado pelo grupo') : ''}${e.leader ? field('leader', 'Dano no oficial (vale o dobro)') : ''}${e.captain ? field('lost', 'Dano que o oficial causou') : ''}
      ${e.test ? check('passed', `Passou no teste (CD ${SIZES[state.size].cd})`) : ''}${e.general ? check('killed', 'Derrotaram o general') : ''}${check('banner', 'Um herói segura um estandarte', state.banner)}${last ? `${mod('allyMod', state.aliados.nome)}${mod('foeMod', state.inimigos.nome)}<p class="hint">Bônus ou penalidade no teste de Guerra do general. Aceita número ou dados: 5, -5, 1d6.</p>` : ''}`,
    ok: { label: 'Testes dos generais', callback: (_e, button) => formData(button) }, rejectClose: false
  });
  const events = (lone ? state.groups : [state]).map(g => EVENTS.find(x => x.id === g.event)), answers = [];
  for (const [i, e] of events.entries()) {
    const got = opts ? (lone ? opts.groups?.[i] ?? {} : opts) : await ask(e, i === events.length - 1);
    if (!got) return null;
    answers.push({ ...got, passed: !!got.passed, banner: opts && got.banner === undefined ? state.banner : !!got.banner });
  }
  const data = { ...answers[0], banner: answers.some(a => a.banner) };
  const once = opts ?? answers.at(-1), allyMod = roundMod(once.allyMod), foeMod = roundMod(once.foeMod);
  const killed = events.some((e, i) => e.general && answers[i].killed) ? (await new Roll('1d4+1').evaluate()).total : 0, weaker = killed ? (await new Roll('1d6+1').evaluate()).total : 0;
  const war = async (s, bonus, extra) => {
    const roll = await new Roll(`1d20 ${signed(s.guerra)} ${signed(s.mod)}${bonus ? ` ${signed(bonus)}` : ''}${extra}`).evaluate();
    await roll.toMessage({ speaker: { alias: s.nome }, flavor: `Guerra: ${s.nome}${bonus ? ` (+${bonus} dos heróis)` : ''}${extra ? ` (${extra.trim()} só nesta rodada)` : ''}` });
    return roll.total;
  };
  // O general abatido nesta rodada já é trocado antes do teste.
  const foe = { ...state.inimigos, guerra: state.inimigos.guerra - weaker };
  const allies = await war(state.aliados, lone ? loneBonus(state, answers, data.banner) : heroBonus(state, data), allyMod), foes = await war(foe, 0, foeMod);
  const next = closeRound(state, { allies, foes, banner: data.banner, killed, weaker });
  await message.update({ [PATH]: next });
  if (next.ended) await postEnd(next);
  return next;
}
/** Cartão do fim: pontos, baixas e o que o livro dá e cobra. */
function postEnd(next) {
  const lost = casualties(next);
  return postCard(null, { tool: 'mestre', title: `${next.title}: fim`, rows: [[next.aliados.nome, `${next.aliados.pontos} pontos, ${lost.aliados}% de baixas`], [next.inimigos.nome, `${next.inimigos.pontos} pontos, ${lost.inimigos}% de baixas`]], note: `${next.ended} Metade das baixas são feridos. Vitória rende tesouro e XP pelo ND médio do inimigo; quem estava no exército derrotado se defende contra dois inimigos para escapar.` });
}
/** Encerra antes do fim. `quits`: 'aliados', 'inimigos' ou '' (ninguém desistiu). Sem ele, abre a janela. */
export async function endBattle(message, quits = null) {
  requireGM();
  const state = battleOf(message);
  if (!state || state.ended) return null;
  if (quits === null) {
    const data = await toolkitDialog().prompt({
      window: { title: 'Encerrar a batalha' }, rejectClose: false,
      content: `<div class="form-group"><label>Alguém desistiu?</label><select name="quits"><option value="">Ninguém, só encerrar</option>${['aliados', 'inimigos'].map(k => `<option value="${k}">${escapeHtml(state[k].nome)}</option>`).join('')}</select></div>`,
      ok: { label: 'Encerrar', callback: (_e, button) => formData(button) }
    });
    if (!data) return null;
    quits = data.quits;
  }
  const next = stopBattle(state, quits);
  await message.update({ [PATH]: next });
  await postEnd(next);
  return next;
}

function decorate(message, html) {
  const s = battleOf(message), box = s && html?.querySelector?.('[data-t20tk-batalha]');
  if (!box) return;
  const e = EVENTS.find(x => x.id === s.event), row = (k, v) => chatRow(k, v, { html: true });
  // O nome do inimigo todos veem; Defesa, resistências e ataque, só o mestre.
  const foe = roll => {
    const x = roll ? enemyOf(s, roll) : null;
    if (!x) return '';
    const stats = game.user?.isGM ? [x.defesa && `Defesa ${x.defesa}`, x.resistencias, x.ataque].filter(Boolean).join('; ') : '';
    return row(`Inimigo (${roll} no d${armyDie(s.exercito)})`, `<b>${escapeHtml(x.nome)}</b>${stats ? `<br>${escapeHtml(stats)}` : ''}`);
  };
  const drawn = s.groups.length > 1 ? s.groups.map(g => EVENTS.find(v => v.id === g.event)) : e ? [e] : [];
  const hints = drawn.length ? `A rodada vale uma cena: efeito de uma cena dura só esta rodada, e efeito mais curto ou de um teste só custa +1 PM.${drawn.some(x => x.fight) ? ' Magia em área conta 1,5 vez o dano.' : ''}` : '';
  box.innerHTML = `<p class="t20tk-chat-sub">${escapeHtml(`${SIZES[s.size].label} · CD ${SIZES[s.size].cd}${s.ended ? '' : ` · rodada ${s.round} · ${positionText(s)}`}`)}</p>
    <dl class="t20tk-chat-rows">${row(s.aliados.nome, `<b>${s.aliados.pontos}</b> de ${s.limit}`)}${row(s.inimigos.nome, `<b>${s.inimigos.pontos}</b> de ${s.limit}`)}
      ${s.banner ? row('Estandarte', '+2 no teste do general') : ''}${s.fuga ? row(s[s.fuga].nome, 'começou a fugir') : ''}${s.groups.length > 1 ? s.groups.map(g => { const x = EVENTS.find(v => v.id === g.event); return row(`${POSITIONS[g.pos].label}: ${x.label} (${x.how})`, escapeHtml(x.text)) + foe(g.enemy); }).join('') : e ? row(`${e.label} (${e.how})`, escapeHtml(e.text)) + foe(s.enemy) : ''}</dl>
    ${hints ? `<p class="t20tk-chat-note">${hints}</p>` : ''}
    ${cardLog(s.log, 5)}
    ${s.ended ? `<p class="t20tk-chat-note"><b>${escapeHtml(s.ended)}</b></p>` : game.user?.isGM ? cardButtons([s.event ? { label: 'Fechar a rodada', gm: true, attrs: 'data-battle="round"' } : { label: 'Sortear evento', gm: true, attrs: 'data-battle="event"' }, { label: 'Encerrar', gm: true, attrs: 'data-battle="end"' }]) : ''}`;
  const ops = { event: () => battleEvent(message), round: () => battleRound(message), end: () => endBattle(message) };
  for (const b of box.querySelectorAll('[data-battle]')) b.addEventListener('click', async ev => {
    ev.preventDefault();
    b.disabled = true;
    try { await ops[b.dataset.battle](); } catch (error) { console.error('[T20 Toolkit] Batalha:', error); ui.notifications.error(error.message); }
    if (b.isConnected) b.disabled = false;
  });
}

/** Dano médio de cada arma dos marcados, normal e crítico (Guerra Artoniana p. 375). */
export async function showAverages(uuids) {
  for (const actor of await marked(uuids)) {
    const rows = [...actor.items].filter(i => i.type === 'arma').map(i => {
      const parts = (i.system.rolls ?? []).filter(r => r.type === 'dano').flatMap(r => r.parts ?? []).map(p => p?.[0]).filter(Boolean), data = i.getRollData?.() ?? {};
      if (!parts.length) return null;
      const flat = Roll.replaceFormulaData(parts.join(' + '), data, { missing: '0' }), crit = Math.max(2, Number(i.system.criticoX) || 2);
      return [i.name, `${averageDamage(flat)}; crítico x${crit}: ${averageDamage(flat, crit)}`];
    }).filter(Boolean);
    await postCard(actor, { whisper: 'gm', tool: 'mestre', title: `Dano médio de ${actor.name}`, rows, note: 'Sem os bônus de poderes e efeitos: some à mão. (Guerra Artoniana p. 375)' });
  }
}

let installed = false;
export function installBatalha() {
  if (installed) return;
  installed = true;
  registerTool({ id: 'dano-medio', group: 'Cenas', label: 'Dano médio na batalha', hint: 'Dano de cada arma sem rolar, normal e crítico.', book: 'Guerra Artoniana p. 375', needs: 1, when: () => !!getTableRules().battleAverage, run: showAverages });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { console.error('[T20 Toolkit] Batalha:', error); } });
}
