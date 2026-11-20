/**
 * Ações do mestre pelo socket do módulo (module.json: "socket": true).
 * Um jogador pede (`gmCall`), o mestre ativo executa e devolve o resultado. Quem já é mestre executa direto.
 * Cada ação registrada confere sozinha se quem pediu pode fazer aquilo: o pedido chega com o usuário.
 *
 * O caminho de volta também existe: o mestre manda um aviso para alguns usuários (`sendToUsers`) e cada um executa
 * a ação de cliente registrada (`registerClientAction`), como abrir a janela de um teste pedido. Só vale se quem
 * mandou é mestre.
 */
import { MODULE_ID } from '../../constants.js';
import { queueable, queueLabel, enqueue } from '../mestre/mestre-rules.js';

const CHANNEL = `module.${MODULE_ID}`;
const handlers = new Map();
const clientHandlers = new Map();
const pending = new Map();
let installed = false;
const TIMEOUT = 15000;

/** Registra uma ação que só o mestre executa. `fn(payload, user)` devolve dados simples (JSON). */
export function registerGmAction(name, fn) { handlers.set(name, fn); }

/** Fila de pedidos (Fase 4): flag no usuário e a opção do mundo que liga a fila. */
export const QUEUE_FLAG = 'fila';
export const QUEUE_SETTING = 'mestreFila';
const queueMode = () => { try { return game.settings.get(MODULE_ID, QUEUE_SETTING) ?? 'perguntar'; } catch { return 'perguntar'; } };

/** Erro de "o pedido ficou na fila": quem chama mostra a mensagem e não trata como sucesso. */
export class QueuedRequest extends Error {
  constructor(entry) {
    super(`Nenhum mestre conectado: "${entry.label}" ficou na fila e roda quando o mestre entrar.`);
    this.name = 'QueuedRequest';
    this.queued = true;
    this.entry = entry;
  }
}

/** Guarda o pedido na ficha de usuário de quem pediu e avisa com um QueuedRequest. */
async function enqueueRequest(action, payload) {
  const entry = { id: foundry.utils.randomID(), action, payload, at: Date.now(), label: queueLabel(action) };
  const next = enqueue(game.user.getFlag?.(MODULE_ID, QUEUE_FLAG) ?? [], entry);
  await game.user.update({ [`flags.${MODULE_ID}.${QUEUE_FLAG}`]: next });
  try { Hooks.callAll('t20Toolkit.queueAdded', Object.freeze({ event: 'queueAdded', at: entry.at, user: game.user, entry, writer: true })); } catch (e) { console.error('[T20 Toolkit] Fila:', e); }
  throw new QueuedRequest(entry);
}

/** Roda uma ação registrada como se `user` tivesse pedido (o mestre esvaziando a fila). */
export async function runAs(action, payload, user) {
  if (!game.user?.isGM) throw new Error('Só o mestre executa pedidos.');
  if (!user) throw new Error('Usuário desconhecido.');
  return runLocal(action, payload, user);
}

/** Registra uma ação que roda no cliente de quem recebe um aviso do mestre. `fn(payload, gmUser)`. */
export function registerClientAction(name, fn) { clientHandlers.set(name, fn); }

const activeGM = () => globalThis.game?.users?.activeGM ?? null;

/**
 * Este cliente é o mestre ativo? Gravações automáticas (ganchos de combate, de fichas, de configurações) rodam só
 * nele: com dois mestres conectados, cada um faria a mesma gravação. Sem mestre ativo conhecido, vale ser mestre.
 */
export function isActiveGM(gameRef = globalThis.game) {
  if (!gameRef?.user?.isGM) return false;
  const active = gameRef.users?.activeGM;
  return !active || active.id === gameRef.user.id;
}

/** Liga a escuta do socket (uma vez, no `ready`). */
export function installSocket() {
  if (installed || !globalThis.game?.socket) return;
  installed = true;
  game.socket.on(CHANNEL, async msg => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.reply) {
      if (msg.to !== game.user.id) return;
      const p = pending.get(msg.reply);
      if (!p) return;
      pending.delete(msg.reply);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
      return;
    }
    if (msg.client) {
      if (!Array.isArray(msg.to) || !msg.to.includes(game.user.id)) return;
      const from = game.users.get(msg.userId);
      if (!from?.isGM) return;
      const fn = clientHandlers.get(msg.client);
      if (!fn) return;
      try { await fn(msg.payload ?? {}, from); }
      catch (e) { console.error(`[T20 Toolkit] Aviso do mestre ${msg.client}:`, e); }
      return;
    }
    if (!msg.action || !game.user.isGM || activeGM()?.id !== game.user.id) return;
    const user = game.users.get(msg.userId);
    let result = null, error = null;
    // Pedido sem usuário conhecido não roda: sem isso a ação conferiria as permissões do próprio mestre.
    try { if (!user) throw new Error('Usuário desconhecido.'); result = await runLocal(msg.action, msg.payload, user); }
    catch (e) { error = e?.message ?? String(e); console.error(`[T20 Toolkit] Ação do mestre ${msg.action}:`, e); }
    game.socket.emit(CHANNEL, { reply: msg.id, to: msg.userId, result, error });
  });
}

async function runLocal(action, payload, user) {
  const fn = handlers.get(action);
  if (!fn) throw new Error(`Ação desconhecida: ${action}`);
  return fn(payload ?? {}, user);
}

/**
 * Executa `action` como mestre. Mestre: na hora. Jogador: pede ao mestre conectado e espera a resposta
 * (erro se ele não responder em 15 s). Sem mestre conectado, as ações de QUEUE_ACTIONS (mestre/mestre-rules.js)
 * ficam na fila e o erro é um QueuedRequest; as outras dão erro.
 */
export async function gmCall(action, payload = {}) {
  if (game.user?.isGM) return runLocal(action, payload, game.user);
  if (!activeGM()) {
    if (queueable(action) && queueMode() !== 'off') return enqueueRequest(action, payload);
    throw new Error('Precisa de um mestre conectado.');
  }
  installSocket();
  const id = foundry.utils.randomID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('O mestre não respondeu.')); }, TIMEOUT);
    pending.set(id, { resolve, reject, timer });
    game.socket.emit(CHANNEL, { id, action, payload, userId: game.user.id });
  });
}

/**
 * Mestre: manda a ação de cliente `action` para os usuários `userIds` (o próprio remetente fica de fora; o socket
 * não volta para quem emitiu). Devolve quantos usuários receberam.
 */
export function sendToUsers(action, payload = {}, userIds = []) {
  if (!game.user?.isGM) throw new Error('Só o mestre manda avisos aos jogadores.');
  const to = [...new Set(userIds)].filter(id => id && id !== game.user.id);
  if (!to.length) return 0;
  installSocket();
  game.socket.emit(CHANNEL, { client: action, payload, to, userId: game.user.id });
  return to.length;
}
