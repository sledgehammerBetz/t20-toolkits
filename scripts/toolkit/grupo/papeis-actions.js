/**
 * Papéis no grupo e Objetivos heroicos na mesa (regras em papeis-rules.js): janelas, efeitos na ficha e cartões.
 * O papel vira um efeito permanente; o benefício do objetivo dura a cena e a penalidade é uma condição até a aventura acabar.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getTableRules } from '../core/table-rules.js';
import { grantTemp } from '../core/temporarios.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { BOOK, GOALS, ROLES, benefitBlock, newAdventure, normalizeGoal, roleChanges } from './papeis-rules.js';

export const ROLE_FLAG = 'papel';
export const GOAL_FLAG = 'objetivo';
const PENALTY_FLAG = 'objetivoPenalidade';
const change = ([key, value]) => ({ key, mode: 2, value: String(value), priority: 0 });
const owned = actor => { if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha um personagem seu.'); return actor; };
const need = (on, name) => { if (!on) throw new Error(`T20 Toolkit: a regra ${name} está desligada nas Regras da mesa.`); };

/* ---------- papéis ---------- */

const roleEffect = actor => [...(actor?.effects ?? [])].find(e => e.flags?.[MODULE_ID]?.[ROLE_FLAG]) ?? null;
export const roleOf = actor => roleEffect(actor)?.flags?.[MODULE_ID]?.[ROLE_FLAG] ?? '';

/** Dá o papel `id` ao personagem ('' tira). `pick`: perícia do tesoureiro. Troca o papel que ele tinha. */
export async function setRole(actor, id, pick = '') {
  owned(actor);
  if (id) need(getTableRules().groupRoles, 'Papéis no grupo');
  if (id && !ROLES[id]) throw new Error(`T20 Toolkit: papel desconhecido: ${id}. Use: ${Object.keys(ROLES).join(', ')}.`);
  const old = roleEffect(actor);
  if (old) await old.delete();
  if (!id) return null;
  const role = ROLES[id];
  const [effect] = await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: `Papel: ${role.label}`, img: 'icons/svg/book.svg', changes: roleChanges(id, pick).map(change),
    description: `<p>${role.task} ${role.bonus} (${BOOK.papeis}).</p>`,
    flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [ROLE_FLAG]: id } }
  }]);
  return effect ?? null;
}

/** Janela para escolher o papel. */
export async function chooseRole(actor, { taken = [] } = {}) {
  owned(actor);
  need(getTableRules().groupRoles, 'Papéis no grupo');
  const now = roleOf(actor), crafts = sheetSkills(actor).filter(s => /^of[ií]cio/i.test(s.label));
  const data = await toolkitDialog().prompt({
    window: { title: `Papel de ${actor.name}` },
    content: `<p class="hint">Um papel por jogador (${BOOK.papeis}).</p>
      <div class="form-group"><label>Papel</label><select name="id"><option value="">Nenhum</option>${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${r.label}: ${r.bonus}${taken.includes(k) && k !== now ? ' (já é de outro)' : ''}</option>`).join('')}</select></div>
      <div class="form-group"><label>Bônus do tesoureiro</label><select name="pick"><option value="nobr">Nobreza</option>${crafts.map(s => `<option value="${escapeHtml(s.key)}">${escapeHtml(s.label)}</option>`).join('')}</select></div>`,
    ok: { label: 'Salvar', callback: (_e, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  return data ? setRole(actor, data.id, data.pick) : null;
}

/* ---------- objetivos ---------- */

export const goalOf = actor => normalizeGoal(actor?.flags?.[MODULE_ID]?.[GOAL_FLAG]);
const saveGoal = (actor, goal) => actor.update({ [`flags.${MODULE_ID}.==${GOAL_FLAG}`]: goal });
const penaltyEffects = actor => [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.[PENALTY_FLAG]);

/** Escolhe o objetivo. Depois de concluído ou abandonado, só o mestre muda. */
export async function setGoal(actor, { tipo, texto = '' } = {}) {
  owned(actor);
  need(getTableRules().heroicGoals, 'Objetivos heroicos');
  if (!GOALS[tipo]) throw new Error(`T20 Toolkit: objetivo desconhecido: ${tipo}. Use: ${Object.keys(GOALS).join(', ')}.`);
  const now = goalOf(actor);
  if (now && now.estado !== 'ativo' && !game.user.isGM) throw new Error('Um objetivo heroico define toda uma vida: não dá para escolher outro.');
  const goal = normalizeGoal({ ...(now?.estado === 'ativo' ? now : {}), tipo, texto });
  await saveGoal(actor, goal);
  return goal;
}

/** Cena ligada ao objetivo: dá o benefício até o fim da cena. Uma vez por aventura. */
export async function goalBenefit(actor) {
  owned(actor);
  need(getTableRules().heroicGoals, 'Objetivos heroicos');
  const goal = goalOf(actor), block = benefitBlock(goal);
  if (block) throw new Error(block);
  const { label, benefit } = GOALS[goal.tipo];
  await saveGoal(actor, { ...goal, usado: true });
  let pm = 0;
  if (benefit.pm) {
    pm = (await new Roll(benefit.pm).evaluate()).total;
    await grantTemp(actor, { id: 'objetivo-heroico', nome: `Objetivo: ${label}`, pm, expira: 'cena' });
  }
  if (benefit.changes || benefit.onuse) {
    const flags = benefit.onuse ? { onuse: true, custo: benefit.custo ?? '', aumenta: false, ...Object.fromEntries(benefit.kinds.map(k => [k, true])) } : { onuse: false };
    await applyTimedEffect(actor, {
      name: `Objetivo heroico: ${label}`, img: 'icons/svg/upgrade.svg', changes: (benefit.changes ?? benefit.onuse).map(change),
      disabled: !!benefit.onuse, description: `<p>${benefit.text}. ${benefit.note ?? ''}</p>`, flags: { tormenta20: flags }
    }, 'cena');
  }
  await postCard(actor, { tool: 'grupo', tone: 'success', title: `${actor.name}: objetivo heroico`, subtitle: label, rows: [['Benefício', benefit.text], ...(pm ? [['PM temporários', String(pm)]] : [])], note: `Até o fim da cena, uma vez por aventura. ${benefit.note ?? ''}` });
  return pm || true;
}

/** A cena terminou mais longe do objetivo: condição até o fim da aventura, mesmo imune. */
export async function goalPenalty(actor) {
  owned(actor);
  const goal = goalOf(actor);
  if (goal?.estado !== 'ativo') throw new Error('Este personagem não tem objetivo heroico em andamento.');
  if (goal.penalidade) return null;
  const { label, penalty } = GOALS[goal.tipo];
  const r = await applyCondition(actor, penalty, { duracao: 'permanente', ignorarImunidade: true });
  const effect = r.effect ? await fromUuid(r.effect) : null;
  await effect?.update({ [`flags.${MODULE_ID}.${PENALTY_FLAG}`]: true });
  await saveGoal(actor, { ...goal, penalidade: true });
  await postCard(actor, { tool: 'grupo', tone: 'error', title: `${actor.name} se afastou do objetivo`, subtitle: label, rows: [['Penalidade', penalty]], note: 'Até o fim da aventura, mesmo se for imune.' });
  return penalty;
}

/** Fim da aventura: tira a penalidade e libera o benefício de novo. */
export async function endGoalAdventure(actor) {
  owned(actor);
  const goal = goalOf(actor), ids = penaltyEffects(actor).map(e => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  if (goal) await saveGoal(actor, newAdventure(goal));
  return goal;
}

/** Mestre: objetivo alcançado ('concluido') ou abandonado. O prêmio da conclusão entra na ficha à mão. */
export async function finishGoal(actor, estado = 'concluido') {
  if (!game.user?.isGM) throw new Error('Só o mestre encerra um objetivo heroico.');
  const goal = goalOf(actor);
  if (!goal || goal.estado !== 'ativo') throw new Error('Este personagem não tem objetivo heroico em andamento.');
  const def = GOALS[goal.tipo], done = estado === 'concluido';
  if (done) await endGoalAdventure(actor); else await goalPenalty(actor);
  await saveGoal(actor, { ...goalOf(actor), estado: done ? 'concluido' : 'abandonado' });
  await postCard(actor, {
    tool: 'grupo', tone: done ? 'success' : 'warning', title: done ? `${actor.name} cumpriu o objetivo heroico!` : `${actor.name} abandonou o objetivo`, subtitle: def.label,
    rows: done ? [['Conclusão', def.conclusion]] : [], note: done ? 'Benefício permanente: some na ficha.' : 'A penalidade vale por uma aventura. Não há outro objetivo depois deste.'
  });
}

/** Janela do objetivo: escolher, usar o benefício, sofrer a penalidade, encerrar. */
export async function openGoal(actor) {
  owned(actor);
  need(getTableRules().heroicGoals, 'Objetivos heroicos');
  const goal = goalOf(actor), def = goal && GOALS[goal.tipo], active = goal?.estado === 'ativo', gm = game.user.isGM;
  const editable = !goal || active || gm;
  const read = button => Object.fromEntries(new FormData(button.form));
  const pick = await toolkitDialog().wait({
    window: { title: `Objetivo heroico de ${actor.name}` },
    content: `<div class="form-group"><label>Tipo</label><select name="tipo" ${editable ? '' : 'disabled'}>${Object.entries(GOALS).map(([k, g]) => `<option value="${k}" ${k === goal?.tipo ? 'selected' : ''}>${g.label}: ${g.text}</option>`).join('')}</select></div>
      <div class="form-group"><label>Objetivo</label><input type="text" name="texto" value="${escapeHtml(goal?.texto ?? '')}" placeholder="Grandioso e específico" ${editable ? '' : 'disabled'}></div>
      ${def ? `<p class="hint"><b>Benefício:</b> ${def.benefit.text}${goal.usado ? ' (já usado nesta aventura)' : ''}. <b>Penalidade:</b> ${def.penalty}${goal.penalidade ? ' (sofrendo)' : ''}. <b>Conclusão:</b> ${def.conclusion}</p>` : ''}
      <p class="hint">${BOOK.objetivos}. O mestre decide que cenas aproximam ou afastam do objetivo.</p>`,
    rejectClose: false,
    buttons: [
      ...(editable ? [{ action: 'save', label: 'Salvar', default: true, callback: (_e, button) => ({ op: 'save', ...read(button) }) }] : []),
      ...(active ? [
        ...(goal.usado ? [] : [{ action: 'benefit', label: 'Receber benefício', callback: () => ({ op: 'benefit' }) }]),
        ...(goal.penalidade ? [] : [{ action: 'penalty', label: 'Sofrer penalidade', callback: () => ({ op: 'penalty' }) }]),
        ...(goal.usado || goal.penalidade ? [{ action: 'reset', label: 'Fim da aventura', callback: () => ({ op: 'reset' }) }] : []),
        ...(gm ? [{ action: 'done', label: 'Concluído', callback: () => ({ op: 'done' }) }, { action: 'drop', label: 'Abandonado', callback: () => ({ op: 'drop' }) }] : [])
      ] : goal?.penalidade ? [{ action: 'reset', label: 'Fim da aventura', callback: () => ({ op: 'reset' }) }] : [])
    ]
  });
  if (!pick?.op) return null;
  if (pick.op === 'save') return setGoal(actor, pick);
  if (pick.op === 'benefit') return goalBenefit(actor);
  if (pick.op === 'penalty') return goalPenalty(actor);
  if (pick.op === 'reset') return endGoalAdventure(actor);
  return finishGoal(actor, pick.op === 'done' ? 'concluido' : 'abandonado');
}
