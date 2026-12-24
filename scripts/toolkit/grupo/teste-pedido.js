/**
 * Teste pedido pelo mestre: cartão no chat com um botão por personagem e, na tela de cada jogador dono de um dos
 * personagens, uma janela pequena com o botão de rolar (aviso do mestre pelo socket, core/socket.js).
 *
 * Quem rola manda o total ao mestre (ação `grupo.testResult`), que anota no cartão quem já rolou e quem passou.
 * Com CD secreta, só o mestre vê a CD e o veredito; com rolagem "só o mestre vê", o jogador não vê o próprio total.
 * Regras da mesa: `testPopup` liga a janela na tela do jogador (sem ela, fica só o cartão no chat).
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { registerGmAction, registerClientAction, gmCall, sendToUsers } from '../core/socket.js';
import { getTableRules } from '../core/table-rules.js';
import { chatCard } from '../ui/chat.js';
import { getToolkitTheme, getToolkitPreset, themeClasses } from '../ui/theme-controller.js';
import { normalizeRequest, withResult, summarize, recipients, visibleResult, cdText, verdict, ROLL_MODES } from './teste-rules.js';

const FLAG = 'testRequest';
const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const popupOn = () => { try { return getTableRules().testPopup !== false; } catch { return true; } };
const owns = (user, actor) => !!actor?.testUserPermission?.(user, 'OWNER');
const skillLabel = (actors, skill) => {
  for (const a of actors) { const sk = sheetSkills(a).find(s => s.key === skill); if (sk) return sk.label; }
  return skill;
};
const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Pedido guardado na mensagem (ou null se a mensagem não é um pedido de teste). */
export function requestOf(message) {
  const raw = message?.flags?.[MODULE_ID]?.[FLAG];
  return raw ? normalizeRequest(raw) : null;
}

let installed = false;
/** Ações do socket, botões do cartão e a janela do jogador. Uma vez, no registro do Grupo. */
export function installTestRequests() {
  if (installed) return;
  installed = true;
  registerGmAction('grupo.testResult', (payload, user) => recordResult(payload, user));
  registerClientAction('grupo.testPrompt', ({ messageId }) => openTestPrompt(messageId));
  Hooks.on('renderChatMessageHTML', (message, html) => decorateCard(message, html));
  Hooks.on('updateChatMessage', message => { if (requestOf(message)) refreshPrompt(message.id); });
  Hooks.on('deleteChatMessage', message => promptFor(message.id)?.close());
}

/* ---------- mestre: pedir ---------- */

/**
 * Cartão no chat pedindo um teste aos escolhidos e, se a mesa usa, a janela na tela de cada jogador.
 * @param {object} o
 * @param {string} o.skill        chave da perícia (system.pericias)
 * @param {number|string} [o.cd]  CD (opcional)
 * @param {string[]} o.actorIds   quem faz o teste
 * @param {boolean} [o.secret]    CD secreta: os jogadores não veem a CD nem se passaram
 * @param {string} [o.rollMode]   'publicroll' | 'gmroll' | 'blindroll'
 * @param {string} [o.speaker]    nome no cartão (o grupo, por padrão "Mestre")
 */
export async function requestTest({ skill, cd = null, actorIds = [], secret = false, rollMode = 'publicroll', speaker = 'Mestre' } = {}) {
  if (!game.user?.isGM) throw new Error('Só o mestre pede testes.');
  const actors = actorIds.map(id => game.actors.get(id)).filter(Boolean);
  if (!actors.length) throw new Error('Escolha quem faz o teste.');
  if (!skill) throw new Error('Escolha a perícia.');
  const request = normalizeRequest({ skill, label: skillLabel(actors, skill), cd, secret, rollMode, actors: actors.map(a => a.id) });
  const mode = ROLL_MODES.find(m => m.value === request.rollMode);
  const sub = [request.label, cdText(request), request.rollMode !== 'publicroll' ? mode.label : ''].filter(Boolean).join(' · ');
  const html = `<p class="t20tk-chat-sub">${escapeHtml(sub)}</p><div class="t20tk-test-list">${actors.map(a => `<div class="t20tk-test-row" data-actor-row="${a.id}"><button type="button" data-t20tk-grupo-test="${escapeHtml(request.skill)}" data-actor="${a.id}" data-cd="${request.secret ? '' : request.cd ?? ''}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(a.name)}</button><span class="t20tk-test-status" data-test-status="${a.id}"></span></div>`).join('')}</div><p class="t20tk-chat-note">Cada jogador clica no botão do próprio personagem.</p>`;
  const message = await ChatMessage.create({
    speaker: { alias: speaker }, content: chatCard({ tool: 'grupo', title: 'Teste pedido pelo mestre', html }),
    flags: { [MODULE_ID]: { grupoTest: request.skill, [FLAG]: request } }
  });
  if (message && popupOn()) sendPrompts(message);
  return message;
}

/** Manda a janela para os jogadores que ainda não rolaram. Devolve quantos receberam. */
export function sendPrompts(message) {
  const request = requestOf(message);
  if (!request || !game.user?.isGM) return 0;
  const actors = request.actors.map(id => game.actors.get(id)).filter(Boolean);
  const to = recipients(request, [...game.users], actors, owns);
  return sendToUsers('grupo.testPrompt', { messageId: message.id }, Object.keys(to));
}

// Uma gravação por cartão de cada vez: dois jogadores rolando juntos leriam o mesmo pedido e um apagaria o outro.
const queues = new Map();

/** Mestre: anota o resultado no cartão. Confere se quem mandou controla a ficha. */
export function recordResult(payload, user = game.user) {
  const key = payload?.messageId ?? '';
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => null).then(() => writeResult(payload, user));
  queues.set(key, run);
  run.finally(() => { if (queues.get(key) === run) queues.delete(key); }).catch(() => null);
  return run;
}

async function writeResult({ messageId, actorId, total }, user) {
  const message = game.messages.get(messageId);
  const request = requestOf(message);
  if (!request) throw new Error('Pedido de teste não encontrado.');
  const actor = game.actors.get(actorId);
  if (!actor || !(user?.isGM || owns(user, actor))) throw new Error('Você não controla esse personagem.');
  const next = withResult(request, actorId, total, user?.id ?? null);
  await message.update({ [`flags.${MODULE_ID}.${FLAG}`]: next });
  const res = next.results[actorId];
  return { total: res.total, passed: next.secret && !user?.isGM ? null : res.passed };
}

/* ---------- jogador: rolar ---------- */

/**
 * Rola o teste pedido pela própria rolagem do sistema (com a janela de aprimoramentos, se a mesa usa) e manda o
 * total ao mestre. Sem `messageId` (cartões antigos) só rola, com o veredito da CD do botão.
 */
export async function rollRequestedTest(actorId, skill, cd, event = null, { messageId = null } = {}) {
  const actor = game.actors.get(actorId);
  if (!actor) throw new Error('Personagem não encontrado.');
  if (!actor.isOwner) return ui.notifications.warn(`Só o dono de ${actor.name} rola este teste.`);
  const message = messageId ? game.messages.get(messageId) : null;
  const request = requestOf(message);
  const key = request?.skill ?? skill;
  if (!actor.system?.pericias?.[key]) throw new Error(`${actor.name} não tem essa perícia.`);
  if (request && !request.actors.includes(actor.id)) throw new Error(`${actor.name} não está neste pedido.`);
  const dc = request ? (request.secret ? 0 : request.cd ?? 0) : Number(cd) || 0;
  const roll = await actor.rollPericia(key, { message: false, event: { shiftKey: !!event?.shiftKey } });
  if (!roll) return null;
  const label = request?.label ?? skillLabel([actor], key);
  const passed = verdict(roll.total, dc);
  const flavor = `${label}${dc ? ` (CD ${dc})` : ''}${passed === null ? '' : passed ? ': passou' : ': falhou'}`;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor, flags: { [MODULE_ID]: { grupoTest: key, ...(dc ? { grupoCd: dc } : {}) } } }, { rollMode: request?.rollMode ?? undefined });
  if (request) {
    try { await gmCall('grupo.testResult', { messageId, actorId: actor.id, total: roll.total }); }
    catch (error) { ui.notifications.warn(`O resultado não foi anotado no pedido: ${error.message}`); }
  }
  return { total: roll.total, passed: request?.secret ? null : passed };
}

/* ---------- cartão no chat ---------- */

function decorateCard(message, html) {
  if (!html?.querySelectorAll) return;
  const request = requestOf(message);
  const isGM = !!game.user?.isGM;
  if (request) {
    for (const id of request.actors) {
      const status = html.querySelector(`[data-test-status="${id}"]`);
      const res = visibleResult(request, id, { isGM });
      if (!status) continue;
      if (!res) { status.textContent = 'falta rolar'; status.dataset.state = 'pending'; continue; }
      const parts = [res.total === null ? 'rolou' : String(res.total)];
      if (res.passed !== null) parts.push(res.passed ? 'passou' : 'falhou');
      status.textContent = parts.join(' · ');
      status.dataset.state = res.passed === true ? 'pass' : res.passed === false ? 'fail' : 'done';
    }
    const sum = summarize(request);
    if (isGM && !sum.complete && popupOn()) {
      const list = html.querySelector('.t20tk-test-list');
      if (list && !html.querySelector('[data-t20tk-test-remind]')) {
        const remind = document.createElement('button');
        remind.type = 'button';
        remind.dataset.t20tkTestRemind = '1';
        remind.className = 't20tk-test-remind';
        remind.innerHTML = '<i class="fa-solid fa-bell" inert></i> Lembrar quem falta';
        remind.addEventListener('click', ev => {
          ev.preventDefault();
          const n = sendPrompts(message);
          ui.notifications.info(n ? `Janela do teste enviada de novo para ${n} jogador(es).` : 'Nenhum jogador conectado falta rolar.');
        });
        list.after(remind);
      }
    }
  }
  for (const button of html.querySelectorAll('[data-t20tk-grupo-test]')) {
    button.addEventListener('click', async ev => {
      ev.preventDefault();
      try { await rollRequestedTest(button.dataset.actor, button.dataset.t20tkGrupoTest, button.dataset.cd, ev, { messageId: request ? message.id : null }); }
      catch (error) { console.error('[T20 Toolkit] Grupo:', error); ui.notifications.error(`Grupo: ${error.message}`); }
    });
  }
}

/* ---------- janela na tela do jogador ---------- */

const promptId = messageId => `t20tk-teste-${messageId}`;
const promptFor = messageId => foundry.applications.instances.get(promptId(messageId)) ?? null;

function refreshPrompt(messageId) {
  const app = promptFor(messageId);
  if (app?.rendered) app.render();
}

/** Abre (ou traz para a frente) a janela do pedido. A mensagem pode chegar um instante depois do aviso. */
export async function openTestPrompt(messageId, { tries = 10 } = {}) {
  let message = game.messages.get(messageId);
  for (let i = 0; !message && i < tries; i++) { await new Promise(r => { setTimeout(r, 300); }); message = game.messages.get(messageId); }
  const request = requestOf(message);
  if (!request) return null;
  const mine = request.actors.map(id => game.actors.get(id)).filter(a => a?.isOwner && !request.results[a.id]);
  if (!mine.length) return null;
  const open = promptFor(messageId);
  if (open) { open.bringToFront?.(); return open.render({ force: true }); }
  const app = new TestPromptApp({ messageId, id: promptId(messageId) });
  await app.render({ force: true });
  try { foundry.audio?.AudioHelper?.play?.({ src: CONFIG.sounds?.notification, volume: 0.6, autoplay: true, loop: false }, false); } catch { /* sem som */ }
  return app;
}

export class TestPromptApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-test-prompt'],
    tag: 'section',
    window: { title: 'Teste pedido pelo mestre', icon: 'fa-solid fa-dice-d20', resizable: false },
    position: { width: 380, height: 'auto' },
    actions: { rollTest: TestPromptApp.#onRoll }
  };

  constructor({ messageId, ...options } = {}) {
    super(options);
    this.messageId = messageId;
    this.busy = new Set();
    this.closing = null;
  }

  get message() { return game.messages.get(this.messageId) ?? null; }

  async _renderHTML() {
    const request = requestOf(this.message);
    if (!request) return '<p class="t20tk-bz-empty">O pedido foi apagado.</p>';
    const actors = request.actors.map(id => game.actors.get(id)).filter(a => a?.isOwner);
    const cd = cdText(request);
    const mode = request.rollMode === 'blindroll' ? 'Só o mestre vê o resultado.' : request.rollMode === 'gmroll' ? 'Só você e o mestre veem a rolagem.' : '';
    const rows = actors.map(a => {
      const sk = sheetSkills(a).find(s => s.key === request.skill);
      const res = visibleResult(request, a.id, { isGM: !!game.user?.isGM });
      const right = res
        ? `<span class="t20tk-test-status" data-state="${res.passed === true ? 'pass' : res.passed === false ? 'fail' : 'done'}">${escapeHtml([res.total === null ? 'rolou' : res.total, res.passed === null ? '' : res.passed ? 'passou' : 'falhou'].filter(v => v !== '').join(' · '))}</span>`
        : `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="rollTest" data-actor="${a.id}" ${this.busy.has(a.id) ? 'disabled' : ''}><i class="fa-solid fa-dice-d20" inert></i> Rolar</button>`;
      return `<li class="t20tk-test-row"><img src="${escapeHtml(a.img)}" alt=""><span><b>${escapeHtml(a.name)}</b><small>${escapeHtml(request.label)}${sk ? ` ${sign(sk.value)}` : ''}</small></span>${right}</li>`;
    }).join('');
    return `<div class="t20tk-test-body">
      <p class="t20tk-test-head"><strong>${escapeHtml(request.label)}</strong>${cd ? ` <span>${escapeHtml(cd)}</span>` : ''}</p>
      <ul class="t20tk-test-actors">${rows}</ul>
      ${mode ? `<p class="t20tk-bz-note">${escapeHtml(mode)}</p>` : ''}
      <p class="t20tk-bz-note">Segure Shift ao clicar para pular a janela de aprimoramentos.</p>
    </div>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  /** Liga os tokens de cor (claro/escuro e preset) nesta janela, como a janela do Toolkit faz em ui/shell-app.js. */
  _onFirstRender() {
    const theme = getToolkitTheme();
    this.element.classList.add('t20tk-shell', ...themeClasses(theme).split(/\s+/).filter(Boolean));
    this.element.dataset.theme = theme;
    this.element.dataset.preset = getToolkitPreset();
  }

  _onRender() {
    const request = requestOf(this.message);
    const left = request ? request.actors.filter(id => game.actors.get(id)?.isOwner && !request.results[id]) : [];
    if (!left.length && !this.closing) this.closing = setTimeout(() => this.close(), request ? 2500 : 0);
  }

  async close(options) {
    clearTimeout(this.closing);
    return super.close(options);
  }

  static async #onRoll(event, target) {
    const actorId = target.dataset.actor;
    if (this.busy.has(actorId)) return;
    this.busy.add(actorId);
    target.disabled = true;
    try {
      const request = requestOf(this.message);
      await rollRequestedTest(actorId, request?.skill, null, event, { messageId: this.messageId });
    } catch (error) {
      console.error('[T20 Toolkit] Teste pedido:', error);
      ui.notifications.error(`Teste: ${error.message}`);
    } finally {
      this.busy.delete(actorId);
      if (this.rendered) this.render();
    }
  }
}
