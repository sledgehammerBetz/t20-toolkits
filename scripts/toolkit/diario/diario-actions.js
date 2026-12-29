/**
 * Diário da campanha: fica no mundo e só o mestre grava; os jogadores escrevem por ele. Combates, viagens, compras,
 * missas, níveis, XP e tesouro entram sozinhos na sessão em andamento.
 */
import { MODULE_ID } from '../../constants.js';
import { actorLevel } from '../core/t20.js';
import { gmCall, isActiveGM, registerGmAction } from '../core/socket.js';
import { getGroup, groupMembers } from '../grupo/grupo-actions.js';
import { successes, normalizeExtended } from '../perigos/estendido-rules.js';
import { applyOp, normalizeDiary } from './diario-rules.js';

export const DIARY_SETTING = 'diario';
export const DIARY_HOOK = 't20Toolkit.diaryChanged';
/** O que o cliente de um jogador pode somar sozinho, uma por vez. */
const PLAYER_AUTO = new Set(['buys', 'masses']);
const log = error => console.error('[T20 Toolkit] Diário:', error);

export function registerDiario() {
  game.settings.register(MODULE_ID, DIARY_SETTING, { scope: 'world', config: false, type: Object, default: {}, onChange: () => Hooks.callAll(DIARY_HOOK) });
}
export const readDiary = () => { try { return normalizeDiary(game.settings.get(MODULE_ID, DIARY_SETTING)); } catch { return normalizeDiary({}); } };

let queue = Promise.resolve();
/** Uma mudança por vez: duas pessoas escrevendo juntas não se apagam. */
function write(op, user) {
  const gm = !!user?.isGM;
  const run = queue.catch(() => null).then(async () => {
    const before = readDiary();
    if (op?.type === 'auto') {
      if (!before.sessions.length) return null;
      if (!gm) { const keys = Object.keys(op.data ?? {}); if (keys.length !== 1 || !PLAYER_AUTO.has(keys[0])) throw new Error('Só o mestre faz isso.'); op = { type: 'auto', data: { [keys[0]]: 1 } }; }
    }
    const next = applyOp(before, op, { gm, id: foundry.utils.randomID(), now: Date.now() });
    await game.settings.set(MODULE_ID, DIARY_SETTING, next);
    return true;
  });
  queue = run;
  return run;
}
/** Muda o diário: { type, data } de applyOp. */
export const diaryOp = (type, data = {}) => gmCall('diario.op', { type, data });
/** Anota sozinho; sem mestre conectado ou sem sessão aberta, não faz nada. */
export async function diaryAuto(data) {
  try { if (readDiary().sessions.length && (game.user?.isGM || game.users?.activeGM)) await diaryOp('auto', data); } catch (error) { log(error); }
}

const member = actor => getGroup().members.includes(actor?.id);
const GAIN = 't20tkDiario';
let installed = false;
export function installDiario() {
  if (installed) return;
  installed = true;
  registerGmAction('diario.op', write);
  Hooks.on('deleteCombat', combat => { if (isActiveGM() && combat.started && Number(combat.round) > 0) diaryAuto({ fights: 1 }); });
  Hooks.on('t20Toolkit.missaCelebrated', p => { if (p?.writer) diaryAuto({ masses: 1 }); });
  Hooks.on('t20Toolkit.purchase', () => diaryAuto({ buys: 1 }));
  Hooks.on('t20Toolkit.treasure', p => { if (p?.tc > 0 && game.user?.isGM) diaryAuto({ coins: p.tc }); });
  Hooks.on('t20Toolkit.dayPass', p => { if (p?.writer) diaryAuto({ days: p.days }); });
  Hooks.on('updateChatMessage', (message, change) => {
    const raw = message.flags?.[MODULE_ID]?.estendido;
    if (!isActiveGM() || !raw?.trip || !JSON.stringify(change?.flags ?? {}).includes('estendido')) return;
    const t = normalizeExtended(raw);
    diaryAuto({ trip: `${successes(t)} de ${t.need}` });
  });
  // O valor de antes só existe neste gancho, no cliente que muda; vai junto nas opções da gravação.
  Hooks.on('preUpdateActor', (actor, change, options) => {
    if (actor.type !== 'character' || !member(actor)) return;
    const xp = foundry.utils.getProperty(change, 'system.attributes.nivel.xp.value'), had = Number(actor.system?.attributes?.nivel?.xp?.value) || 0;
    if (xp !== undefined && Number(xp) > had) options[GAIN] = Number(xp) - had;
  });
  Hooks.on('updateActor', (actor, _change, options) => {
    const gain = options?.[GAIN];
    if (gain && isActiveGM()) diaryAuto({ xp: { [actor.id]: gain } });
  });
  // O nível vem da soma das classes: muda quando uma classe entra ou sobe.
  const leveled = (item, change) => { if (isActiveGM() && item.type === 'classe' && member(item.parent) && (!change || foundry.utils.getProperty(change, 'system.niveis') !== undefined)) diaryAuto({ level: actorLevel(item.parent) }); };
  Hooks.on('createItem', item => leveled(item, null));
  Hooks.on('updateItem', leveled);
}
/** Quem está presente ao começar: personagens do grupo cujos donos estão conectados. */
export const presentNow = () => groupMembers().filter(a => game.users.some(u => u.active && !u.isGM && u.character?.id === a.id)).map(a => a.id);
