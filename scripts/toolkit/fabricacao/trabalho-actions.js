/**
 * Trabalho — ações na ficha: sustento, apresentação, apostas e os poderes que rendem dinheiro (regras em trabalho-rules.js).
 * O teste abre a janela de perícia do sistema, para entrarem poderes e aprimoramentos; fechar a janela cancela tudo.
 */
import { MODULE_ID } from '../../constants.js';
import { fold, actorClasses, hasPower } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { canSystemRoll, systemSkillRoll } from '../core/system-roll.js';
import { RATES, coinsOf, totalTC, formatTC, toTC, pay, receive } from '../core/wallet.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import { NO_TOOLS_PENALTY } from './fabricacao-rules.js';
import { LIVING_DC, SHOW_DC, LIVING_EXTRA, VENUES, BETS, betMax, livingGain, showDice, showGain, betResult, thiefGain, GAMBLES, WYRT, wyrtTrick, wyrtNet, TITLE_GOLD } from './trabalho-rules.js';

const isCraft = s => /^oficio\b/.test(fold(s.label));

/** Perícias treinadas que servem para sustento: os Ofícios e as que o livro deixa a critério do mestre. */
export const livingSkills = actor => sheetSkills(actor).filter(s => s.trained && (isCraft(s) || LIVING_EXTRA.includes(s.key)))
  .map(s => ({ ...s, craft: isCraft(s) })).sort((a, b) => (b.craft - a.craft) || (b.value - a.value));

/** Instrumentos do Ofício na ficha. Sem especificação no nome, valem para qualquer Ofício. */
export function hasSkillTools(actor, skill) {
  const label = fold(skill.label);
  return [...(actor?.items ?? [])].some(i => {
    const name = fold(i.name);
    if (!/instrumentos? de oficio/.test(name)) return false;
    const spec = name.match(/\(([^)]+)\)/)?.[1]?.trim();
    return !spec || label.includes(spec);
  });
}

export const showSkill = actor => sheetSkills(actor).find(s => s.key === 'atua') ?? null;
export const betSkill = actor => sheetSkills(actor).find(s => s.key === 'joga') ?? null;

export const thiefSkill = actor => (hasPower(actor, 'Punguista') ? sheetSkills(actor).find(s => s.key === 'ladi') ?? null : null);

/* ---------- uma vez por aventura ---------- */

const ADVENTURE_FLAG = 'aventura';
export const usedThisAdventure = (actor, id) => !!actor?.flags?.[MODULE_ID]?.[ADVENTURE_FLAG]?.[id];
const spendAdventure = (actor, id) => actor.update({ [`flags.${MODULE_ID}.${ADVENTURE_FLAG}.${id}`]: true });
/** Aventura nova: Riqueza e Título voltam a render. */
export const resetAdventure = actor => actor.update({ [`flags.${MODULE_ID}.-=${ADVENTURE_FLAG}`]: null });

const classLevel = (actor, key) => actorClasses(actor).filter(c => c.key === key).reduce((s, c) => s + c.level, 0);
/** Nível de nobre para Riqueza (a partir do 3º), ou 0. */
export const wealthLevel = actor => { const n = classLevel(actor, 'nobre'); return n >= 3 ? n : 0; };
const TITLE_POWERS = ['Título', 'Título (Nobre)', 'Título (Cavaleiro)'];
/** Nível da classe que dá o Título: a maior entre nobre e cavaleiro; 0 sem o poder. */
export const titleLevel = actor => (TITLE_POWERS.some(n => hasPower(actor, n)) ? Math.max(classLevel(actor, 'nobre'), classLevel(actor, 'cavaleiro')) : 0);

/** Rola a perícia e posta. `extra`: ajuste somado depois. Devolve o total, ou null se a janela foi fechada. */
async function rollWork(actor, skill, { title, extra = 0, extraLabel = '', take = 'roll', describe }) {
  const ten = take === 'ten';
  const roll = !ten && canSystemRoll(actor, skill.key)
    ? await systemSkillRoll(actor, skill.key)
    : await new Roll(`${ten ? '10' : '1d20'} + ${skill.value}`).evaluate();
  if (!roll) return null;
  const total = roll.total + extra;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: chatFlavor({ tool: 'fabricacao', title, result: `${skill.label}${ten ? ' (escolheu 10)' : ''}${extra ? ` (${extraLabel} −${Math.abs(extra)})` : ''}: ${total}${describe ? ` ${describe}` : ''}` }),
    flags: { [MODULE_ID]: { roll: { kind: 'pericia', key: skill.key } } }
  });
  return total;
}

const canWork = actor => {
  if (actor?.isOwner) return true;
  ui.notifications.warn('Você não pode alterar esta ficha.');
  return false;
};
const advanceTime = async (seconds, advance) => { if (advance && game.user?.isGM) await game.time.advance(seconds); };

/** Sustento: uma semana de trabalho. Devolve os TC ganhos, ou null se cancelou. */
export async function workLiving(actor, { key = null, take = 'roll', advance = false } = {}) {
  if (!canWork(actor)) return null;
  const skills = livingSkills(actor);
  const skill = skills.find(s => s.key === key) ?? skills[0];
  if (!skill) { ui.notifications.warn('Sustento pede um Ofício treinado (ou Adestramento, Cura ou Sobrevivência, se o mestre permitir).'); return null; }
  const extra = skill.craft && !hasSkillTools(actor, skill) ? NO_TOOLS_PENALTY : 0;
  const total = await rollWork(actor, skill, { title: 'Sustento', extra, extraLabel: 'sem instrumentos de ofício', take, describe: `contra CD ${LIVING_DC}` });
  if (total === null) return null;
  const tc = livingGain(total) * 10;
  if (tc) await receive(actor, tc);
  await postCard(actor, {
    tool: 'fabricacao', tone: tc ? 'success' : 'error', title: tc ? `Sustento: ${formatTC(tc)}` : 'Sustento: nada nesta semana', subtitle: actor.name,
    rows: [['Teste', `${total} contra CD ${LIVING_DC}`], ['Tempo', '1 semana']]
  });
  await advanceTime(604800, advance);
  return tc;
}

/** Apresentação: um dia, Atuação CD 20. Devolve os TC ganhos, ou null se cancelou. */
export async function workShow(actor, { venue = 'comum', take = 'roll', advance = false } = {}) {
  if (!canWork(actor)) return null;
  const skill = showSkill(actor);
  if (!skill?.trained && !game.user?.isGM) { ui.notifications.warn('Atuação só pode ser usada por quem é treinado.'); return null; }
  const total = await rollWork(actor, skill, { title: 'Apresentação', take, describe: `contra CD ${SHOW_DC}` });
  if (total === null) return null;
  const n = showDice(total);
  let tc = 0;
  if (n) {
    const dice = await new Roll(`${n}d6`).evaluate();
    await dice.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title: 'Apresentação', result: 'Moedas da plateia' }) });
    tc = showGain(dice.total, venue);
    if (tc) await receive(actor, tc);
  }
  await postCard(actor, {
    tool: 'fabricacao', tone: tc ? 'success' : 'error', title: tc ? `Apresentação: ${formatTC(tc)}` : 'A plateia não pagou nada', subtitle: actor.name,
    rows: [['Teste', `${total} contra CD ${SHOW_DC}`], ...(n ? [['Ganho', `${n}d6`]] : []), ['Lugar', VENUES.find(v => v.id === venue)?.label ?? venue], ['Tempo', '1 dia']]
  });
  await advanceTime(86400, advance);
  return tc;
}

/** Apostar: uma noite de jogatina. Devolve o saldo em TC (negativo se perdeu), ou null se cancelou. */
export async function workBet(actor, { bet = 'comum' } = {}) {
  if (!canWork(actor)) return null;
  const def = BETS.find(b => b.id === bet) ?? BETS[1];
  const skill = betSkill(actor);
  if (!skill?.trained && !game.user?.isGM) { ui.notifications.warn('Jogatina só pode ser usada por quem é treinado.'); return null; }
  const need = betMax(def.id) * 10;
  if (totalTC(coinsOf(actor)) < need) { ui.notifications.warn(`Para esta mesa é preciso ter ${formatTC(need)}, a maior aposta possível.`); return null; }
  const total = await rollWork(actor, skill, { title: 'Apostar' });
  if (total === null) return null;
  const stake = await new Roll(def.formula).evaluate();
  await stake.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title: 'Apostar', result: `Aposta (${def.label})` }) });
  const r = betResult(stake.total, total);
  if (r.net > 0) await receive(actor, r.net);
  else if (r.net < 0) await pay(actor, -r.net);
  await postCard(actor, {
    tool: 'fabricacao', tone: r.net < 0 ? 'error' : 'success',
    title: r.net > 0 ? `Lucro de ${formatTC(r.net)}` : r.net < 0 ? `Prejuízo de ${formatTC(-r.net)}` : 'Empatou', subtitle: actor.name,
    rows: [['Teste', String(total)], ['Aposta', formatTC(r.paid)], ['Recebeu', formatTC(r.back)], ['Tempo', 'uma noite']]
  });
  return r.net;
}

/**
 * Noite de wyrt em Vectora. `trick`: '' | 'blefar' | 'trapacear'. A aposta é rolada e paga antes do teste; a CD só
 * aparece no fim. Devolve o saldo em TC, ou null se cancelou antes de apostar.
 */
export async function workWyrt(actor, { table = 'salao', trick = '' } = {}) {
  if (!canWork(actor)) return null;
  const def = WYRT.find(w => w.id === table) ?? WYRT[0], skill = betSkill(actor);
  if (!skill?.trained && !game.user?.isGM) { ui.notifications.warn('Jogatina só pode ser usada por quem é treinado.'); return null; }
  if (totalTC(coinsOf(actor)) < toTC(18 * def.unit)) { ui.notifications.warn(`Para esta mesa é preciso ter ${formatTC(toTC(18 * def.unit))}, a maior aposta possível.`); return null; }
  const extra = trick ? sheetSkills(actor).find(s => s.key === (trick === 'blefar' ? 'enga' : 'ladi')) : null;
  if (trick === 'trapacear' && !extra?.trained) { ui.notifications.warn('Ladinagem só pode ser usada por quem é treinado.'); return null; }
  const first = extra ? await rollWork(actor, extra, { title: `Wyrt: ${trick}`, describe: `contra CD ${trick === 'blefar' ? 20 : 25}` }) : 0;
  if (first === null) return null;
  const bonus = extra ? wyrtTrick(trick, first) : 0;
  const total = await rollWork(actor, skill, { title: 'Noite de wyrt' });
  if (total === null) return null;
  const stake = toTC((await new Roll('3d6').evaluate()).total * def.unit), dc = (await new Roll(def.dc).evaluate()).total;
  const net = stake * wyrtNet(total + bonus, dc);
  if (net > 0) await receive(actor, net); else await pay(actor, -net);
  await postCard(actor, {
    tool: 'fabricacao', tone: net > 0 ? 'success' : 'error', title: `${net > 0 ? 'Lucro' : 'Prejuízo'} de ${formatTC(Math.abs(net))}`, subtitle: actor.name,
    rows: [['Jogatina', `${total}${bonus ? ` ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)} de ${trick}` : ''} contra CD ${dc}`], ['Aposta', formatTC(stake)]],
    note: `${trick === 'trapacear' ? 'Os outros jogadores rolam Percepção contra a Ladinagem: se um passar, nota a trapaça. ' : ''}(Uma Visita a Vectora p. 34)`
  });
  return net;
}

/** Punguista: um dia de furtos, Ladinagem CD 15, o dobro do sustento. Devolve os TC ganhos, ou null se cancelou. */
export async function workThief(actor, { take = 'roll', advance = false } = {}) {
  if (!canWork(actor)) return null;
  const skill = thiefSkill(actor);
  if (!skill) { ui.notifications.warn('Precisa do poder Punguista.'); return null; }
  const total = await rollWork(actor, skill, { title: 'Punguista', take, describe: `contra CD ${LIVING_DC}` });
  if (total === null) return null;
  const tc = thiefGain(total) * RATES.tp;
  if (tc) await receive(actor, tc);
  await postCard(actor, {
    tool: 'fabricacao', tone: tc ? 'success' : 'error', title: tc ? `Punguista: ${formatTC(tc)}` : 'Punguista: pode haver problemas com a lei', subtitle: actor.name,
    rows: [['Teste', `${total} contra CD ${LIVING_DC}`], ['Tempo', '1 dia']]
  });
  await advanceTime(86400, advance);
  return tc;
}

/** Apostador: um dia numa mesa de valor escolhido. Devolve o saldo em TC, ou null se cancelou. */
export async function workGamble(actor, { table = '0', advance = false } = {}) {
  if (!canWork(actor)) return null;
  const def = GAMBLES.find(g => g.id === table) ?? GAMBLES[0];
  const skill = betSkill(actor);
  if (!skill || !hasPower(actor, 'Apostador')) { ui.notifications.warn('Precisa do poder Apostador.'); return null; }
  const stake = toTC(def.stake);
  if (totalTC(coinsOf(actor)) < stake) { ui.notifications.warn(`Para esta mesa é preciso ter ${formatTC(stake)}, o valor perdido na falha.`); return null; }
  const total = await rollWork(actor, skill, { title: 'Apostador', describe: `contra CD ${def.dc}` });
  if (total === null) return null;
  const won = total >= def.dc;
  if (won) await receive(actor, stake); else await pay(actor, stake);
  await postCard(actor, {
    tool: 'fabricacao', tone: won ? 'success' : 'error', title: `${won ? 'Lucro' : 'Prejuízo'} de ${formatTC(stake)}`, subtitle: actor.name,
    rows: [['Teste', `${total} contra CD ${def.dc}`], ['Tempo', '1 dia']]
  });
  await advanceTime(86400, advance);
  return won ? stake : -stake;
}

/** Riqueza do nobre: uma vez por aventura. Devolve os TC recebidos, ou null. */
export async function workWealth(actor) {
  if (!canWork(actor)) return null;
  const level = wealthLevel(actor);
  if (!level) { ui.notifications.warn('Riqueza é do nobre de 3º nível ou mais.'); return null; }
  if (usedThisAdventure(actor, 'riqueza')) { ui.notifications.warn('Riqueza já foi usada nesta aventura.'); return null; }
  const roll = await new Roll(`1d20 + ${Number(actor.system?.atributos?.car?.value) || 0} + ${level}`).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title: 'Riqueza', result: `Carisma + nível de nobre: ${roll.total}` }) });
  const tc = Math.max(0, roll.total) * RATES.to;
  await spendAdventure(actor, 'riqueza');
  if (tc) await receive(actor, tc);
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: `Riqueza: ${formatTC(tc)}`, subtitle: actor.name, rows: [['Recebeu', `${Math.max(0, roll.total)} TO`], ['Próximo uso', 'na próxima aventura']] });
  return tc;
}

/** Título: rendimentos do início da aventura. Devolve os TC recebidos, ou null. */
export async function workTitle(actor) {
  if (!canWork(actor)) return null;
  const level = titleLevel(actor);
  if (!level) { ui.notifications.warn('Precisa do poder Título.'); return null; }
  if (usedThisAdventure(actor, 'titulo')) { ui.notifications.warn('Os rendimentos do Título já foram recebidos nesta aventura.'); return null; }
  const gold = TITLE_GOLD * level;
  await spendAdventure(actor, 'titulo');
  await receive(actor, gold * RATES.to);
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: `Título: ${gold} TO`, subtitle: actor.name, rows: [['Rendimentos', `${TITLE_GOLD} TO × ${level}º nível`], ['No lugar', 'da ajuda de um parceiro veterano da corte']] });
  return gold * RATES.to;
}
