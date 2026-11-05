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

const CHANNEL = `module.${MODULE_ID}`;
const handlers = new Map();
const clientHandlers = new Map();
const pending = new Map();
let installed = false;
const TIMEOUT = 15000;

/** Registra uma ação que só o mestre executa. `fn(payload, user)` devolve dados simples (JSON). */
export function registerGmAction(name, fn) { handlers.set(name, fn); }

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
 * (erro se não houver mestre ou se ele não responder em 15 s).
 */
export async function gmCall(action, payload = {}) {
  if (game.user?.isGM) return runLocal(action, payload, game.user);
  if (!activeGM()) throw new Error('Precisa de um mestre conectado.');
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
