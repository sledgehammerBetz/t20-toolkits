/**
 * Maldições que agem sozinhas (a lista e os textos ficam em itens-rules.js). As de número fixo já são efeito do item;
 * Avarenta e Pró-Criatura entram na conta do dano (combate/dano-actions.js). Aqui ficam as que dependem do que acontece:
 *  - Mendicante: cada ataque cobra T$ 1. Preguiçosa: não ataca em rodadas seguidas.
 *  - Frustrante: errou, frustrado e depois esmorecido; um crítico tira uma das duas.
 *  - Acalentadora: acertar tira uma condição negativa do alvo. Isenta: a condição causada volta para o portador.
 *  - Hesitante: o crítico pede confirmação. Indecisa: sorteia o alvo da rodada.
 *  - Bailarina e Desastrado: mover-se em combate rola a perícia; falhou no Desastrado, cai.
 *  - Cético: lançar magia rola Misticismo ou Religião contra a CD.
 */
import { MODULE_ID } from '../../constants.js';
import { messageItem, actorLevel } from '../core/t20.js';
import { postCard } from '../ui/chat.js';
import { hookName } from '../core/events-rules.js';
import { registerUseGate } from '../core/events.js';
import { pay } from '../core/wallet.js';
import { applyCondition, removeCondition, activeConditions } from '../condicoes/condicoes-actions.js';
import { isEquipped } from '../melhorias/acessorios.js';
import { cursesOf } from './itens-actions.js';

const log = error => console.error('[T20 Toolkit] Maldições:', error);
const GOOD = new Set(['invisivel', 'voando', 'camuflado', 'camuflagem', 'furtivo']);
const LAST = 'preguicosaRodada';
const actorOf = uuid => { const d = uuid ? fromUuidSync(uuid) : null; return d?.actor ?? d ?? null; };
const worn = (actor, id) => [...(actor?.items ?? [])].find(i => isEquipped(i) && cursesOf(i).includes(id)) ?? null;
const roundKey = () => (game.combat?.started ? { combat: game.combat.id, round: Number(game.combat.round) || 0 } : null);
const tell = (actor, item, label, text) => postCard(actor, { tool: 'mestre', tone: 'warning', title: `${label}: ${item.name}`, note: text });

/** Preguiçosa: atacou na rodada passada, não ataca nesta. */
function lazyGate(item, { actor }) {
  if (item?.type !== 'arma' || !actor) return true;
  const cursed = worn(actor, 'preguicosa'), now = roundKey();
  if (!cursed || !now) return true;
  const last = actor.getFlag(MODULE_ID, LAST);
  if (last?.combat !== now.combat || last.round !== now.round - 1) return true;
  ui.notifications.warn(`${cursed.name} é preguiçosa: ${actor.name} atacou na rodada passada e não ataca nesta.`);
  return false;
}

async function onAttack({ writer, message, attack, rows }) {
  const actor = message?.speakerActor, item = actor && messageItem(actor, message);
  if (!writer || item?.type !== 'arma') return;
  const now = roundKey();
  if (now && worn(actor, 'preguicosa')) await actor.setFlag(MODULE_ID, LAST, now);
  const curses = cursesOf(item);
  if (!curses.length) return;
  if (curses.includes('mendicante')) {
    const paid = await pay(actor, 10);
    await tell(actor, item, 'Mendicante', paid ? 'O ataque custou T$ 1. Se usou uma habilidade com a arma, custa 1 TO: desconte a diferença.' : 'Sem T$ 1 para pagar, este ataque não vale.');
  }
  const crit = (rows ?? []).some(r => r.verdict?.critical) || (!rows?.length && attack?.critical);
  const missed = !!rows?.length && rows.every(r => r.verdict?.hit === false);
  if (curses.includes('frustrante')) {
    const has = id => actor.statuses?.has?.(id);
    if (missed && !has('esmorecido')) await applyCondition(actor, has('frustrado') ? 'esmorecido' : 'frustrado', { origem: item.uuid });
    if (crit) for (const id of ['esmorecido', 'frustrado']) if (has(id)) { await removeCondition(actor, id, { motivo: `crítico com ${item.name}` }); break; }
  }
  if (crit && curses.includes('hesitante')) await tell(actor, item, 'Hesitante', 'O crítico precisa ser confirmado: ataque de novo. Se errar, use o dano normal.');
}

/** Dano aplicado: Acalentadora (no mestre, que pode mexer no alvo). */
async function onDamage({ writer, message, actor: target, mult }) {
  if (!writer || !(mult > 0) || !target?.isOwner) return;
  const item = messageItem(message?.speakerActor, message);
  if (item?.type !== 'arma' || !cursesOf(item).includes('acalentadora')) return;
  const bad = (await activeConditions(target)).find(c => !GOOD.has(c.id));
  if (bad) await removeCondition(target, bad.id, { motivo: `${item.name} é acalentadora` });
}

/** Isenta: a condição que veio da arma também pega quem a empunha. */
async function onCondition({ writer, actor, id, effect }) {
  if (!writer) return;
  const src = actorOf(effect?.origin), owner = src?.documentName === 'Item' ? src.actor : src;
  if (!owner || owner === actor || GOOD.has(id) || owner.documentName !== 'Actor') return;
  if (worn(owner, 'isenta')) await applyCondition(owner, id, {});
}

async function onTurn({ writer, combat, actor }) {
  const item = writer && worn(actor, 'indecisa');
  if (!item) return;
  const me = combat.combatant?.token;
  const foes = [...combat.combatants].filter(c => !c.isDefeated && c.token && c.token.disposition !== me?.disposition);
  if (foes.length > 1) await tell(actor, item, 'Indecisa', `Alvo desta rodada: ${foes[Math.floor(Math.random() * foes.length)].name}.`);
}

const moved = new Map();
async function onMove(token, _movement, _operation, user) {
  const actor = token?.actor, c = game.combat;
  if (user?.id !== game.user?.id || !c?.started || !actor || !c.combatants.some(x => x.tokenId === token.id)) return;
  const key = `${c.id}:${c.round}:${c.turn}`;
  if (moved.get(token.id) === key) return;
  const list = [['bailarina', 'atua', 'Bailarina'], ['desastrado', 'acro', 'Desastrado']].map(([id, skill, label]) => ({ item: worn(actor, id), id, skill, label })).filter(x => x.item);
  if (!list.length) return;
  moved.set(token.id, key);
  for (const x of list) {
    const cd = 10 + actorLevel(actor), roll = await actor.rollPericia(x.skill, { message: true, event: { shiftKey: true } });
    if (!roll) continue;
    const ok = roll.total >= cd;
    if (!ok && x.id === 'desastrado') await applyCondition(actor, 'caido', {});
    await tell(actor, x.item, x.label, `CD ${cd}: ${ok ? 'passou.' : x.id === 'desastrado' ? 'falhou e caiu.' : 'falhou: não pode se mover.'}${x.id === 'bailarina' ? ' O deslocamento em combate cai à metade.' : ''}`);
  }
}

/** Cético: a magia só sai se passar em Misticismo ou Religião contra a CD dela. */
async function onSpell({ writer, actor, item }) {
  const cursed = writer && item?.type === 'magia' && worn(actor, 'cetico');
  if (!cursed) return;
  const skill = item.system?.tipo === 'div' ? 'reli' : 'mist';
  const cd = Number(item.system?.resistencia?.cd) || (Number(actor.system?.attributes?.cd) || 10) + (Number(actor.system?.atributos?.[actor.system?.attributes?.conjuracao]?.value) || 0);
  const roll = await actor.rollPericia(skill, { message: true, event: { shiftKey: true } });
  if (roll) await tell(actor, cursed, 'Cético', `CD ${cd}: ${roll.total >= cd ? 'a magia funciona.' : 'a magia falha e os PM se perdem.'}`);
}

let installed = false;
export function installMaldicoes() {
  if (installed) return;
  installed = true;
  registerUseGate('maldicoes', lazyGate);
  const on = (name, fn) => Hooks.on(hookName(name), p => { fn(p ?? {}).catch(log); });
  on('attackResolved', onAttack);
  on('damageApplied', onDamage);
  on('conditionApplied', onCondition);
  on('turnStart', onTurn);
  on('roll', onSpell);
  Hooks.on('moveToken', (...a) => { onMove(...a).catch(log); });
}
