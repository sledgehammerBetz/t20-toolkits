/**
 * Trabalho — ações na ficha: sustento, apresentação e apostas (regras em trabalho-rules.js).
 * O teste abre a janela de perícia do sistema, para entrarem poderes e aprimoramentos; fechar a janela cancela tudo.
 */
import { MODULE_ID } from '../../constants.js';
import { fold } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { canSystemRoll, systemSkillRoll } from '../core/system-roll.js';
import { coinsOf, totalTC, formatTC, pay, receive } from '../core/wallet.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import { NO_TOOLS_PENALTY } from './fabricacao-rules.js';
import { LIVING_DC, SHOW_DC, LIVING_EXTRA, VENUES, BETS, betMax, livingGain, showDice, showGain, betResult } from './trabalho-rules.js';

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
