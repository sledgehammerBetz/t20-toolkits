/**
 * Tempo entre aventuras — ações na ficha (regras em entreaventuras-rules.js). Uma ação por mês de jogo.
 * Treinamento e castigos viram efeitos na ficha: o treino sai ao subir de nível; Abalo e Ferimento, no fim da aventura.
 */
import { MODULE_ID } from '../../constants.js';
import { formulaBonus as signed } from '../core/util.js';
import { overcomeProblem } from '../dragao/indole-rules.js';
import { actorClasses, actorLevel, escapeHtml, hasPower } from '../core/t20.js';
import { clock } from '../core/events.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getTableRules } from '../core/table-rules.js';
import { toTC, formatTC, pay, canAfford } from '../core/wallet.js';
import { DAY_FLAG } from '../condicoes/condicoes-actions.js';
import { startingMoney } from '../planner/starting-gear.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { ADVENTURE_EFFECT, LIFESTYLES, TRAINING_COST, TRAINING_BENEFITS, trainingDC, trainingChoices, nextLevelGain, questDC, QUEST_CHALLENGES, questOutcome, REWARDS, PUNISHMENTS, ruinValue } from './entreaventuras-rules.js';

const TRAINING = 'treino', PUNISH = ADVENTURE_EFFECT, LIFE = 'custoDeVida';
const MONTH = 30;
const tag = (e, key) => e.flags?.[MODULE_ID]?.[key];
const effectsWith = (actor, key) => [...(actor?.effects ?? [])].filter(e => tag(e, key));
const change = (key, value) => ({ key, mode: 2, value: String(value) });

const canAct = actor => {
  if (actor?.isOwner) return true;
  ui.notifications.warn('Você não pode alterar esta ficha.');
  return false;
};
const addEffect = (actor, name, changes, flags, img = 'icons/svg/upgrade.svg') => actor.createEmbeddedDocuments('ActiveEffect', [{ name, img, changes, flags: { tormenta20: { durationScene: false }, [MODULE_ID]: flags } }]);
const advanceMonth = async on => { if (on && game.user?.isGM) await game.time.advance(MONTH * 86400); };

async function charge(actor, tc) {
  if (canAfford(actor, tc) && await pay(actor, tc)) return true;
  ui.notifications.warn(`${actor.name} não tem ${formatTC(tc)}.`);
  return false;
}

async function plainRoll(actor, bonus, title, label, dc) {
  const roll = await new Roll(`1d20 ${signed(Number(bonus) || 0)}`).evaluate();
  const ok = roll.total >= dc;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title, result: `${label} contra CD ${dc}: ${ok ? 'sucesso' : 'falha'}`, tone: ok ? 'success' : 'error' }) });
  return { total: roll.total, ok };
}

/* ---------- custo de vida ---------- */

/** Paga um mês de custo de vida. Devolve o padrão escolhido, ou null. */
export async function payLifestyle(actor, id = 'medio') {
  if (!canAct(actor)) return null;
  const life = LIFESTYLES.find(l => l.id === id);
  if (!life || !(await charge(actor, toTC(life.cost)))) return null;
  const old = effectsWith(actor, LIFE).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old);
  const mod = getTableRules().lifestyleCharisma ? life.charisma : 0;
  if (mod) await addEffect(actor, `Custo de vida: ${life.label}`, [change('system.modificadores.pericias.atr.car', mod)], { [LIFE]: id, [DAY_FLAG]: clock().dia + MONTH }, 'icons/svg/coins.svg');
  await postCard(actor, {
    tool: 'fabricacao', title: `Custo de vida: ${life.label}`, subtitle: actor.name,
    rows: [['Pago', `T$ ${life.cost} (um mês)`], ['Descanso padrão', `condição ${life.rest}`], ['Perícias de Carisma', mod ? `${mod > 0 ? '+' : '−'}${Math.abs(mod)} por um mês` : '']]
  });
  return life;
}

/* ---------- treinamento ---------- */

/** Benefícios de treinamento ativos: ['pv', 'pm', ...]. */
export const trainedBenefits = actor => effectsWith(actor, TRAINING).map(e => tag(e, TRAINING).id);

async function grantBenefit(actor, id) {
  const level = actorLevel(actor);
  const main = actorClasses(actor).sort((a, b) => b.level - a.level)[0]?.item?.system;
  const gain = nextLevelGain(main, actor.system?.atributos?.con?.value);
  const changes = id === 'pv' ? [change('system.attributes.pv.bonus.total', gain.pv)]
    : id === 'pm' ? [change('system.attributes.pm.bonus.total', gain.pm)]
      : id === 'pericias' ? [change('system.modificadores.pericias.geral', 1)] : [];
  const label = TRAINING_BENEFITS.find(([k]) => k === id)[1];
  await addEffect(actor, `Treinamento: ${label}`, changes, { [TRAINING]: { id, level } });
  return id === 'pv' ? `+${gain.pv} PV` : id === 'pm' ? `+${gain.pm} PM` : id === 'habilidade' ? 'coloque a habilidade na ficha' : label;
}

const askBenefit = choices => toolkitDialog().prompt({
  window: { title: 'Treinamento' },
  content: `<p>Escolha o benefício. ${getTableRules().keepTraining ? 'O mestre deixou o treinamento valer entre os níveis: conte este benefício ao subir.' : 'Ele vale até o próximo nível.'}</p><div class="form-group"><label>Benefício</label><select name="b">${choices.map(([id, label]) => `<option value="${id}">${escapeHtml(label)}</option>`).join('')}</select></div>`,
  ok: { label: 'Receber', callback: (_e, button) => button.form.elements.b.value }, rejectClose: false
});

/** Os três testes do treinamento. Devolve os sucessos. */
async function trainingTests(actor, attr, level) {
  const label = game.i18n?.localize?.(CONFIG.T20?.atributos?.[attr]) ?? attr;
  let wins = 0;
  for (let i = 1; i <= 3; i++) if ((await plainRoll(actor, actor.system?.atributos?.[attr]?.value, `Treinamento, teste ${i} de 3`, label, trainingDC(level))).ok) wins += 1;
  return wins;
}

/** Complicações na ficha que ainda não foram superadas. */
export const openComplications = actor => [...(actor?.items ?? [])].filter(i => i.type === 'poder' && i.system?.tipo === 'complicacao' && !i.flags?.[MODULE_ID]?.superada);

/**
 * Superação (Heróis de Arton p. 287, regra opcional): no 11º nível ou mais, T$ 100 por nível e um treinamento com dois
 * sucessos. A complicação fica na ficha, marcada e sem efeitos; o poder que ela deu continua.
 */
export async function overcomeComplication(actor, itemId, { attr = 'for', advance = false } = {}) {
  if (!getTableRules().overcome) throw new Error('T20 Toolkit: a regra Superação de complicação está desligada nas Regras da mesa.');
  if (!canAct(actor)) return null;
  const level = actorLevel(actor), list = openComplications(actor), item = list.find(i => i.id === itemId) ?? list[0];
  const problem = overcomeProblem({ level, complications: list.length });
  if (problem) { ui.notifications.warn(`${actor.name}: ${problem}`); return null; }
  if (!(await charge(actor, toTC(TRAINING_COST * level)))) return null;
  const wins = await trainingTests(actor, attr, level), ok = wins >= 2, name = item.name;
  if (ok) {
    await item.update({ name: `${name} (superada)`, [`flags.${MODULE_ID}.superada`]: true });
    const live = [...item.effects].filter(e => !e.disabled).map(e => ({ _id: e.id, disabled: true }));
    if (live.length) await item.updateEmbeddedDocuments('ActiveEffect', live);
    const copies = [...actor.effects].filter(e => !e.disabled && e.origin === item.uuid).map(e => ({ _id: e.id, disabled: true }));
    if (copies.length) await actor.updateEmbeddedDocuments('ActiveEffect', copies);
  }
  await postCard(actor, { tool: 'fabricacao', tone: ok ? 'success' : 'error', title: ok ? `${name}: complicação superada` : `${name}: ainda não foi desta vez`, subtitle: actor.name, rows: [['Sucessos', `${wins} de 3`], ['Custo', `T$ ${TRAINING_COST * level}`]], note: ok ? 'O poder que ela deu continua na ficha.' : 'A superação também pede uma ação marcante em jogo, combinada com o mestre.' });
  await advanceMonth(advance);
  return ok;
}

/** Treinamento: três testes do atributo `attr`, CD 10 + metade do nível; dois sucessos dão o benefício. */
export async function train(actor, { attr = 'for', paid = false, advance = false, benefit = null } = {}) {
  if (!canAct(actor)) return null;
  const level = actorLevel(actor);
  const choices = trainingChoices(level, trainedBenefits(actor));
  if (!choices.length) { ui.notifications.warn(`${actor.name} já tem todos os benefícios de treinamento deste nível.`); return null; }
  if (paid && !(await charge(actor, toTC(TRAINING_COST * level)))) return null;
  const wins = await trainingTests(actor, attr, level);
  const ok = wins >= 2;
  const id = ok ? benefit ?? (await askBenefit(choices)) ?? choices[0][0] : null;
  const text = ok ? await grantBenefit(actor, id) : '';
  await postCard(actor, { tool: 'fabricacao', tone: ok ? 'success' : 'error', title: ok ? 'Treinamento concluído' : 'O treinamento não rendeu', subtitle: actor.name, rows: [['Sucessos', `${wins} de 3`], ['Benefício', text], ['Custo', paid ? `T$ ${TRAINING_COST * level}` : ''], ['Tempo', '1 mês']], note: !ok ? '' : getTableRules().keepTraining ? 'Fica na ficha mesmo ao subir de nível (regra da mesa).' : 'Sai da ficha sozinho ao subir de nível.' });
  await advanceMonth(advance);
  return id;
}

/* ---------- busca ---------- */

/** Abalo: −1 PM máximo por nível até *Fim da aventura*. Também é o castigo da Jornada pelos ermos (JdA p. 320). */
export const shake = (actor, name) => addEffect(actor, name, [change('system.attributes.pm.bonus.total', -actorLevel(actor))], { [PUNISH]: true }, 'icons/svg/downgrade.svg');

/** Castigo com efeito na ficha ou no dinheiro. Devolve o texto do cartão. */
async function punish(actor, [id, label, text]) {
  const level = actorLevel(actor);
  if (id === 'abalo' || id === 'ferimento') {
    if (id === 'abalo') await shake(actor, `Busca: ${label}`);
    else await addEffect(actor, `Busca: ${label}`, [change('system.attributes.pv.bonus.total', -level)], { [PUNISH]: true }, 'icons/svg/downgrade.svg');
    return `${label}. ${text}`;
  }
  if (!id.startsWith('ruina')) return `${label}. ${text}`;
  const value = ruinValue(startingMoney(level), id === 'ruina-maior');
  if (!value) return `${label}. Sem perda neste nível.`;
  if (!canAfford(actor, toTC(value))) return `${label}: T$ ${value}. Entregue itens nesse valor ou sofra um Abalo.`;
  const paid = await toolkitDialog().confirm({ window: { title: label }, content: `<p>${escapeHtml(actor.name)} perde <b>T$ ${value}</b>. Pagar em dinheiro? Se não, entregue itens nesse valor.</p>`, rejectClose: false });
  if (paid && await pay(actor, toTC(value))) return `${label}: pagou T$ ${value}.`;
  return `${label}: entregue itens no valor de T$ ${value}.`;
}

async function reward(actor, [id, label, text]) {
  if (id !== 'poder') return `${label}. ${text}`;
  const choices = trainingChoices(actorLevel(actor), trainedBenefits(actor));
  if (!choices.length) return `${label}. Todos os benefícios deste nível já foram treinados.`;
  const pick = choices[(await new Roll(`1d${choices.length}`).evaluate()).total - 1][0];
  return `${label}: ${await grantBenefit(actor, pick)}.`;
}

/** Aventureiro Inquieto (Deuses de Arton p. 42): repete um teste por busca e escolhe entre dois dados de recompensa ou castigo. */
const restless = actor => hasPower(actor, 'Aventureiro Inquieto');

/** Testes seguidos de `list` ([perícia, bônus]) contra `dc`. Devolve quantos passaram. */
export async function questTests(actor, list, dc, title = 'Busca') {
  const skills = sheetSkills(actor);
  let wins = 0, again = restless(actor);
  for (const [i, [key, bonus]] of list.entries()) {
    const name = list.length > 1 ? `${title}, teste ${i + 1} de ${list.length}` : title, label = skills.find(s => s.key === key)?.label ?? key;
    let { ok } = await plainRoll(actor, bonus, name, label, dc);
    if (!ok && again) {
      again = false;
      ({ ok } = await plainRoll(actor, bonus, `${name} (Aventureiro Inquieto)`, label, dc));
    }
    if (ok) wins += 1;
  }
  return wins;
}

/** Linha sorteada de uma tabela de 1d6. Com Aventureiro Inquieto, dois dados e o jogador escolhe. */
async function drawLine(actor, table, title) {
  const roll = async () => table[(await new Roll('1d6').evaluate()).total - 1];
  const a = await roll();
  if (!restless(actor)) return a;
  const b = await roll();
  if (a === b) return a;
  const pick = await toolkitDialog().prompt({
    window: { title: `Aventureiro Inquieto: ${title}` },
    content: `<div class="form-group"><label>Escolha um dos dois</label><select name="b">${[a, b].map(([, label], i) => `<option value="${i}">${escapeHtml(label)}</option>`).join('')}</select></div>`,
    ok: { label: 'Escolher', callback: (_e, button) => button.form.elements.b.value }, rejectClose: false
  });
  return pick === '1' ? b : a;
}

/**
 * Busca: a perícia do jogador, a do mestre e a do 2d12, CD 20 + metade do nível. `bold`: busca ousada (+5 na CD e uma
 * recompensa a mais); `bonus`: usos criativos, em um dos testes; `purpose`: busca que troca as recompensas por outra coisa
 * (deus menor), e então elas não são sorteadas. Devolve { wins, rewards }, ou null.
 */
export async function quest(actor, { first, second, bold = false, bonus = 0, advance = false, purpose = '' } = {}) {
  if (!canAct(actor)) return null;
  const skills = sheetSkills(actor);
  const find = key => skills.find(s => s.key === key);
  if (!find(first) || !find(second)) { ui.notifications.warn('Escolha a perícia do jogador e a do mestre.'); return null; }
  const dc = questDC(actorLevel(actor), bold);
  const table = await new Roll('2d12').evaluate();
  const [third, challenge] = QUEST_CHALLENGES[table.total];
  await table.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title: 'Busca: desafio', result: `${find(third)?.label ?? third}: ${challenge}` }) });
  const wins = await questTests(actor, [first, second, third].map((key, i) => [key, (find(key)?.value ?? 0) + (i === 0 ? Number(bonus) || 0 : 0)]), dc);
  const out = questOutcome(wins, bold);
  const rows = [['Sucessos', `${wins} de 3`]];
  if (purpose) rows.unshift(['Objetivo', purpose]);
  if (purpose && out.rewards) rows.push(['Recompensas', String(out.rewards)]);
  else for (let i = 0; i < out.rewards; i++) rows.push(['Recompensa', await reward(actor, await drawLine(actor, REWARDS, 'recompensa'))]);
  for (let i = 0; i < out.punishments; i++) rows.push(['Castigo', await punish(actor, await drawLine(actor, PUNISHMENTS, 'castigo'))]);
  await postCard(actor, { tool: 'fabricacao', tone: out.got ? 'success' : 'error', title: out.got ? 'Conseguiu o que buscava' : 'Não conseguiu o que buscava', subtitle: actor.name, rows: [...rows, ['Tempo', '1 mês']] });
  await advanceMonth(advance);
  return { wins, rewards: out.rewards };
}

/* ---------- fim do efeito ---------- */

/** Fim da aventura: saem Abalo, Ferimento e os serviços que valiam a aventura toda (ópera, instrução marcial, sarau). */
export async function clearPunishments(actor) {
  const ids = effectsWith(actor, PUNISH).map(e => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  return ids.length;
}

/** Subiu de nível: os benefícios de treinamento do nível anterior saem. */
async function onClassChange(item, userId) {
  const actor = item?.actor;
  if (userId !== game.user?.id || item?.type !== 'classe' || !actor) return;
  const level = actorLevel(actor);
  if (getTableRules().keepTraining) return;
  const old = effectsWith(actor, TRAINING).filter(e => level > tag(e, TRAINING).level);
  if (!old.length) return;
  await actor.deleteEmbeddedDocuments('ActiveEffect', old.map(e => e.id));
  ui.notifications.info(`${actor.name} subiu de nível: ${old.length === 1 ? 'o benefício de treinamento saiu' : 'os benefícios de treinamento saíram'}.`);
}

let installed = false;
export function installEntreAventuras() {
  if (installed) return;
  installed = true;
  const run = (item, userId) => onClassChange(item, userId).catch(error => console.error('[T20 Toolkit] Treinamento:', error));
  Hooks.on('updateItem', (item, _c, _o, userId) => run(item, userId));
  Hooks.on('createItem', (item, _o, userId) => run(item, userId));
}
