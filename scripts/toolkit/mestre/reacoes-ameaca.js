/** Põe reações ameaçadoras nas fichas das ameaças marcadas (regras em reacoes-ameaca-rules.js). */
import { MODULE_ID } from '../../constants.js';
import { actorLevel, escapeHtml } from '../core/t20.js';
import { postCard } from '../ui/chat.js';
import { actorsOf, askForm, checkCards, note, registerTool, requireGM } from './ferramentas-actions.js';
import { BOOK, REACTIONS, threatTier } from './reacoes-ameaca-rules.js';

const FLAG = 'reacaoAmeaca';
const has = (actor, id) => [...actor.items].some(i => i.flags?.[MODULE_ID]?.[FLAG] === id);
const bestAttack = actor => Math.max(0, ...['luta', 'pont'].map(k => Number(actor.system?.pericias?.[k]?.value) || 0));

/** Item de poder da reação `id` no patamar da ameaça. */
export function reactionItem(actor, id) {
  const r = REACTIONS.find(x => x.id === id);
  if (!r) throw new Error(`Reação desconhecida. Use ${REACTIONS.map(x => x.id).join(', ')}.`);
  const n = threatTier(actor.system?.attributes?.nd ?? actorLevel(actor)), dmg = r.dano?.(n);
  const rolls = [
    ...(r.ataque ? [{ name: 'Ataque', key: 'ataque0', type: 'ataque', parts: [['1d20', '', ''], [String(bestAttack(actor)), '', '']], versatil: '' }] : []),
    ...(dmg ? [{ name: 'Dano', key: 'dano1', type: 'dano', parts: [[dmg[0], dmg[1], '']], versatil: '' }] : [])
  ];
  return { name: `${r.name} (Reação)`, type: 'poder', img: 'icons/svg/thrust.svg', system: { tipo: 'ability', source: BOOK, ativacao: { execucao: 'reaction', custo: 0 }, description: { value: `<p>${escapeHtml(r.t(n))}</p><p>${BOOK}</p>` }, rolls }, flags: { [MODULE_ID]: { [FLAG]: r.id } } };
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
export const installReacoesAmeaca = () => registerTool({ id: 'reacoes', group: 'Ameaças', label: 'Reações ameaçadoras', hint: 'Escolha entre 21 reações, já com os números do ND.', book: BOOK, needs: 1, run: ask });
