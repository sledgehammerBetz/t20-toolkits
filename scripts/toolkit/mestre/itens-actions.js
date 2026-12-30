/**
 * Itens inteligentes e amaldiçoados, ferramentas do mestre (regras em itens-rules.js). Os cartões vão só para o mestre,
 * para o jogador não descobrir a maldição pelo chat.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BOOK, CURSES, MAX_CURSES, TIERS, cursesFor, smartItem } from './itens-rules.js';

export const CURSE_FLAG = 'maldicoes';
const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre usa esta ferramenta.'); };
const die = sides => Math.floor(CONFIG.Dice.randomUniform() * sides) + 1;
const signed = n => (n >= 0 ? `+${n}` : `−${-n}`);
const TYPES = ['arma', 'equipamento'];

/** Sorteia as características de um item inteligente e manda ao mestre. Devolve os dados. */
export async function rollSmartItem(categoria = 'menor') {
  requireGM();
  const s = smartItem(categoria, die);
  await postCard(null, {
    whisper: 'gm', tool: 'mestre', title: `Item inteligente ${s.label.toLowerCase()}`, subtitle: `${s.level}º nível`,
    rows: [['Atributos', `Int ${signed(s.int)}, Sab ${signed(s.sab)}, Car ${signed(s.car)}`], ['Sentidos', s.senses], ['Comunicação', s.speech], ['PM', `${s.pm} (o usuário gasta 2 por PM)`], ['Ego', `${s.ego} (CD de Vontade para contrariar o item)`]],
    items: s.powers.map(name => ({ name })), note: `Falhar por 10 ou mais contra o ego: o item controla o usuário por 1 dia. ${BOOK.inteligente}.`
  });
  return s;
}

export const cursesOf = item => [...(item?.flags?.[MODULE_ID]?.[CURSE_FLAG] ?? [])];

/** O efeito no item e, já que o Foundry só copia os efeitos quando o item entra na ficha, também no portador. */
async function addCurseEffect(item, data) {
  if (item.actor) await item.actor.createEmbeddedDocuments('ActiveEffect', [{ ...data, origin: item.uuid }]);
  await item.createEmbeddedDocuments('ActiveEffect', [{ ...data, origin: item.uuid }]);
}

/** Põe a maldição `id` no item (até três). Sem `id`, sorteia. O efeito numérico entra no portador. */
export async function curseItem(item, id = '', { tipo = '' } = {}) {
  requireGM();
  if (!item || !TYPES.includes(item.type)) throw new Error('Escolha uma arma, armadura, escudo ou acessório.');
  const has = cursesOf(item), options = cursesFor(item.type).filter(c => !has.includes(c.id));
  if (has.length >= MAX_CURSES) throw new Error(`${item.name} já tem três maldições.`);
  const curse = id ? options.find(c => c.id === id) : options[die(options.length) - 1];
  if (!curse) throw new Error(`Essa maldição não serve para ${item.name}, ou ele já a tem.`);
  if (curse.changes) {
    await addCurseEffect(item, {
      name: `Maldição: ${curse.label}`, img: 'icons/svg/skull.svg', transfer: true, disabled: false,
      changes: curse.changes.map(([key, value]) => ({ key, mode: 2, value: String(value), priority: 0 })), description: `<p>${curse.text}</p>`,
      flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { maldicao: curse.id } }
    });
  }
  // Modesto: a perícia de maior bônus (menos Luta e Pontaria) rola dois dados e fica com o pior.
  const best = curse.id === 'modesto' ? Object.entries(item.actor?.system?.pericias ?? {}).filter(([k]) => !['luta', 'pont'].includes(k)).sort((a, b) => (Number(b[1].value) || 0) - (Number(a[1].value) || 0))[0] : null;
  if (best) {
    const name = game.i18n.localize(best[1].label ?? CONFIG.T20.pericias?.[best[0]]?.label ?? best[0]);
    await addCurseEffect(item, {
      name: `Maldição: Modesto (${name}, pior de dois dados)`, img: 'icons/svg/skull.svg', transfer: true, disabled: false, description: `<p>${curse.text}</p>`,
      changes: [{ key: 'roll', mode: 0, value: 'kl', priority: 0 }], flags: { tormenta20: { onuse: true, skill: true, items: name, durationScene: false }, [MODULE_ID]: { maldicao: curse.id } }
    });
  }
  const kinds = Object.keys(CONFIG.T20.creatureTypes ?? {});
  const type = curse.id === 'procriatura' ? (tipo || kinds[die(kinds.length) - 1]) : '';
  await item.update({ ...(type ? { [`flags.${MODULE_ID}.maldicaoTipo`]: type } : {}), [`flags.${MODULE_ID}.${CURSE_FLAG}`]: [...has, curse.id], ...(curse.slots ? { 'system.espacos': (Number(item.system?.espacos) || 0) + curse.slots } : {}) });
  await postCard(item.actor, {
    whisper: 'gm', tool: 'mestre', tone: 'warning', title: `${item.name}: maldição`, rows: [[curse.label, curse.text], ...(type ? [['Tipo de criatura', game.i18n.localize(CONFIG.T20.creatureTypes[type])]] : [])],
    note: `Depois de usar, o portador não larga o item. Purificação com +3 PM liberta o portador; Desejo ou Intervenção Divina tira a maldição. ${BOOK.maldicao}.`
  });
  return curse;
}

/** Tira do item todas as maldições que o Toolkit pôs. Devolve quantas. */
export async function liftCurses(item) {
  requireGM();
  const has = cursesOf(item);
  if (!has.length) return 0;
  for (const doc of [item.actor, item]) {
    const ids = [...(doc?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.maldicao && (doc === item || String(e.origin ?? '').endsWith(`Item.${item.id}`))).map(e => e.id);
    if (ids.length) await doc.deleteEmbeddedDocuments('ActiveEffect', ids);
  }
  const slots = CURSES.filter(c => has.includes(c.id)).reduce((n, c) => n + (c.slots ?? 0), 0);
  await item.update({ [`flags.${MODULE_ID}.-=${CURSE_FLAG}`]: null, ...(slots ? { 'system.espacos': Math.max(0, (Number(item.system?.espacos) || 0) - slots) } : {}) });
  return has.length;
}

/** Janela do mestre: item inteligente sorteado, ou maldição num item dos personagens de `uuids`. */
export async function openStrangeItems(uuids = []) {
  requireGM();
  const actors = (await Promise.all([...new Set(uuids)].map(u => fromUuid(u)))).map(d => (d?.documentName === 'Actor' ? d : d?.actor)).filter(Boolean);
  const items = actors.flatMap(a => [...a.items].filter(i => TYPES.includes(i.type)).map(i => ({ uuid: i.uuid, text: `${a.name}: ${i.name}${cursesOf(i).length ? ` (${cursesOf(i).length} maldição)` : ''}` })));
  const group = (kind, label) => `<optgroup label="${label}">${CURSES.filter(c => c.kind === kind).map(c => `<option value="${c.id}">${c.label}: ${c.text}</option>`).join('')}</optgroup>`;
  const read = button => Object.fromEntries(new FormData(button.form));
  const pick = await toolkitDialog().wait({
    window: { title: 'Itens inteligentes e amaldiçoados' }, position: { width: 560 },
    content: `<div class="form-group"><label>Item inteligente</label><select name="tier">${Object.entries(TIERS).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('')}</select></div>
      <hr>${items.length ? `<div class="form-group"><label>Item a amaldiçoar</label><select name="item">${items.map(i => `<option value="${i.uuid}">${escapeHtml(i.text)}</option>`).join('')}</select></div>
      <div class="form-group"><label>Maldição</label><select name="curse"><option value="">Sortear</option>${group('todos', 'Qualquer item')}${group('arma', 'Armas')}${group('outro', 'Armaduras, escudos e acessórios')}</select></div>` : '<p class="hint">Para amaldiçoar, marque antes quem carrega o item.</p>'}
      <p class="hint">Os cartões aparecem só para o mestre.</p>`,
    rejectClose: false,
    buttons: [
      { action: 'smart', label: 'Sortear item inteligente', callback: (_e, b) => ({ op: 'smart', ...read(b) }) },
      ...(items.length ? [{ action: 'curse', label: 'Amaldiçoar', callback: (_e, b) => ({ op: 'curse', ...read(b) }) }, { action: 'lift', label: 'Tirar maldições', callback: (_e, b) => ({ op: 'lift', ...read(b) }) }] : [])
    ]
  });
  if (!pick?.op) return null;
  if (pick.op === 'smart') return rollSmartItem(pick.tier);
  const item = await fromUuid(pick.item);
  if (pick.op === 'curse') return curseItem(item, pick.curse);
  const n = await liftCurses(item);
  ui.notifications.info(n ? `${item.name}: sem maldições.` : `${item.name} não tinha maldição do Toolkit.`);
  return n;
}
