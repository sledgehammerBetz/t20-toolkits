/** Põe reações ameaçadoras nas fichas das ameaças marcadas (regras em reacoes-ameaca-rules.js). */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml } from '../core/t20.js';
import { unlinkedActors } from '../core/scene-actors.js';
import { isActiveGM } from '../core/socket.js';
import { postCard } from '../ui/chat.js';
import { actorsOf, askForm, checkCards, note, registerTool, requireGM } from './ferramentas-actions.js';
import { BOOK, REACTIONS, threatTier } from './reacoes-ameaca-rules.js';

const FLAG = 'reacaoAmeaca';
const has = (actor, id) => [...actor.items].some(i => i.flags?.[MODULE_ID]?.[FLAG] === id);
/** Perícia de ataque mais alta da ameaça. A rolagem do sistema guarda a chave da perícia ('luta', 'pont'), não o número. */
const bestAttack = actor => ['luta', 'pont'].reduce((a, b) => ((Number(actor.system?.pericias?.[b]?.value) || 0) > (Number(actor.system?.pericias?.[a]?.value) || 0) ? b : a));
const attackRoll = actor => ({ name: 'Ataque', key: 'ataque0', type: 'ataque', parts: [['1d20', '', ''], [bestAttack(actor), '', ''], ['0', '', '']], versatil: '' });

/** Item de poder da reação `id` no patamar da ameaça. */
export function reactionItem(actor, id) {
  const r = REACTIONS.find(x => x.id === id);
  if (!r) throw new Error(`Reação desconhecida. Use ${REACTIONS.map(x => x.id).join(', ')}.`);
  const n = threatTier(actor.system?.attributes?.nd ?? actorLevel(actor)), dmg = r.dano?.(n);
  const rolls = [
    ...(r.ataque ? [attackRoll(actor)] : []),
    ...(dmg ? [{ name: 'Dano', key: 'dano1', type: 'dano', parts: [[dmg[0], dmg[1], '']], versatil: '' }] : [])
  ];
  return { name: `${r.name} (Reação)`, type: 'poder', img: 'icons/svg/thrust.svg', system: { tipo: 'ability', source: BOOK, ativacao: { execucao: 'reaction', custo: 0 }, description: { value: `<p>${escapeHtml(r.t(n))}</p><p>${BOOK}</p>` }, rolls }, flags: { [MODULE_ID]: { [FLAG]: r.id } } };
}

/** Reação gravada até a 0.16.0-beta.4: o bônus em número no lugar da perícia impedia o sistema de preparar a ficha. */
const brokenAttack = item => !!item?.flags?.[MODULE_ID]?.[FLAG]
  && [...(item.system?.rolls ?? [])].some(r => r?.type === 'ataque' && /^\d+$/.test(String(r.parts?.[1]?.[0] ?? '')));

/** Mestre ativo, ao abrir o mundo: conserta essas reações nas fichas do mundo e nos tokens sem vínculo. Devolve quantas. */
export async function fixOldReactions() {
  if (!isActiveGM()) return 0;
  const actors = new Set([...(game.actors ?? []), ...unlinkedActors(data => [...(data?.items ?? [])].some(brokenAttack))]);
  let n = 0;
  for (const actor of actors) {
    const updates = [...(actor.items ?? [])].map(i => i._source ?? i).filter(brokenAttack)
      .map(i => ({ _id: i._id, 'system.rolls': i.system.rolls.map(r => (r.type === 'ataque' ? attackRoll(actor) : r)) }));
    if (!updates.length) continue;
    try {
      await actor.updateEmbeddedDocuments('Item', updates);
      n += updates.length;
    } catch (error) { console.error('[T20 Toolkit] Reações ameaçadoras:', error); }
  }
  return n;
}

export async function addReactions(uuids, ids) {
  requireGM();
  const rows = [];
  for (const actor of await actorsOf(uuids)) {
    const list = ids.filter(id => !has(actor, id)).map(id => reactionItem(actor, id));
    if (list.length) await actor.createEmbeddedDocuments('Item', list);
    rows.push([actor.name, list.map(i => i.name.replace(' (Reação)', '')).join(', ') || 'já tinha']);
  }
  await postCard(null, { whisper: 'gm', tool: 'mestre', title: 'Reações ameaçadoras', rows, note: `Uma ou duas por ameaça bastam; o dano delas entra na conta do dano médio. (${BOOK})` });
  return rows;
}
async function ask(uuids) {
  const actors = await actorsOf(uuids), n = threatTier(actors[0].system?.attributes?.nd ?? actorLevel(actors[0]));
  const data = await askForm('Reações ameaçadoras', `${note(`Valores do patamar de ${actors[0].name}.`)}${checkCards(REACTIONS.map(r => ({ name: r.id, label: r.name, text: r.t(n) })))}`, 'Pôr na ficha', { width: 940 });
  const ids = data ? REACTIONS.filter(r => data[r.id]).map(r => r.id) : [];
  return ids.length ? addReactions(uuids, ids) : null;
}
export function installReacoesAmeaca() {
  registerTool({ id: 'reacoes', group: 'Ameaças', label: 'Reações ameaçadoras', hint: 'Escolha entre 21 reações, já com os números do ND.', book: BOOK, needs: 1, run: ask });
  const fix = () => { fixOldReactions().catch(error => console.error('[T20 Toolkit] Reações ameaçadoras:', error)); };
  if (game.ready) fix(); else Hooks.once('ready', fix);
}
