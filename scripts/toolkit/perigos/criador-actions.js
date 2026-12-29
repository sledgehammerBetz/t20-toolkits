/** Criador de perigos complexos na mesa (regras em criador-rules.js): janela, lista guardada no mundo e cartão. */
import { MODULE_ID } from '../../constants.js';
import { formulaBonus as signed } from '../core/util.js';
import { escapeHtml } from '../core/t20.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { SYSTEM_CONDITIONS, applyCondition } from '../condicoes/condicoes-actions.js';
import { registerActionCard, startActionCard, bodyRows } from '../mestre/cartao-acoes.js';
import { actorsOf, askForm, columns, fieldTable, note, numberField, registerTool, requireGM, selectField, textField } from '../mestre/ferramentas-actions.js';
import { SKILLS } from '../dragao/cenas-actions.js';
import { CUSTOM_HAZARDS } from '../campanha/campanha-settings.js';
import { BOOK, COMPLEXITY, EFFECTS, MODES, baseDC, hazardAct, hazardProblem, hazardRound, manaLoss, normalizeHazard, startHazard } from './criador-rules.js';

export const customHazards = () => { try { return (game.settings.get(MODULE_ID, CUSTOM_HAZARDS) ?? []).map(normalizeHazard); } catch { return []; } };
const SAVES = Object.freeze({ '': 'Sem teste', fort: 'Fortitude', refl: 'Reflexos', vont: 'Vontade' });
const TYPES = ['', 'acido', 'corte', 'eletricidade', 'essencia', 'fogo', 'frio', 'impacto', 'luz', 'perfuracao', 'psiquico', 'trevas', 'perda'];

export async function saveHazard(raw) {
  requireGM();
  const h = normalizeHazard(raw), problem = hazardProblem(h);
  if (problem) throw new Error(problem);
  if (h.harm.damage && !Roll.validate(h.harm.damage)) throw new Error(`Não entendi o dano "${h.harm.damage}".`);
  await game.settings.set(MODULE_ID, CUSTOM_HAZARDS, [...customHazards().filter(x => x.name !== h.name), h]);
  return h;
}
/** Mestre: começa um perigo próprio (pelo nome guardado ou pelos dados). */
export async function runHazard(uuids, ref) {
  requireGM();
  const raw = typeof ref === 'string' ? customHazards().find(h => h.name === ref) : ref;
  if (!raw) throw new Error(`Perigo não encontrado: ${ref}.`);
  const problem = hazardProblem(normalizeHazard(raw));
  if (problem) throw new Error(problem);
  const actors = await actorsOf(uuids);
  return startActionCard('perigo', `${normalizeHazard(raw).name} (ND ${normalizeHazard(raw).nd})`, startHazard(raw, actors.map(a => ({ uuid: a.uuid, name: a.name }))));
}

async function editor(old) {
  const base = await askForm('Criar perigo: ideia', `${textField('name', 'Nome', old?.name ?? '')}${numberField('nd', 'ND', old?.nd ?? 3)}${textField('goal', 'Objetivo', old?.goal ?? '')}`, 'Seguinte');
  if (!base) return null;
  const cd = baseDC(base.nd), h = old ?? {};
  const row = i => { const a = h.actions?.[i] ?? {}; return `${textField(`l${i}`, 'Nome', a.label ?? '')}${selectField(`s${i}`, 'Perícia', [['', 'Nenhuma'], ...Object.entries(SKILLS)], a.skill ?? '')}${numberField(`c${i}`, 'CD', a.cd ?? cd)}${selectField(`e${i}`, 'Se passar', EFFECTS, a.effect ?? 'sucesso')}`; };
  const data = await askForm(`Criar perigo: ${base.name || 'regras'}`, `${note(`ND ${base.nd}: CD ${cd} para as ações, ±5 nas fáceis ou difíceis. Perda de PM: ${manaLoss(base.nd)}. Com dano e condição juntos, corte o dano pela metade.`)}
    ${columns(`${selectField('mode', 'Quem precisa dos sucessos', MODES, h.mode ?? 'cada')}${numberField('need', 'Sucessos', h.need ?? 5, { min: 1 })}${numberField('limit', 'Rodadas até acabar o tempo', h.limit ?? 0, { hint: '0: sem limite.' })}${textField('failText', 'Se o tempo acabar', h.failText ?? '')}`)}${note(`Quantos sucessos pedir, pela complexidade. ${Object.values(COMPLEXITY).join('. ')}.`)}
    <h4>Ações</h4>${fieldTable(['Nome', 'Perícia', 'CD', 'Se passar'], [0, 1, 2, 3, 4].map(row), { shown: Math.max(2, h.actions?.length ?? 0), grid: 'minmax(0, 1.3fr) minmax(0, 1fr) 70px minmax(0, 1.6fr)', more: 'Mais uma ação' })}
    <h4>Fim de cada rodada</h4>${columns(`${textField('damage', 'Dano', h.harm?.damage ?? '')}${selectField('type', 'Tipo', TYPES.map(t => [t, t || 'sem tipo']), h.harm?.type ?? '')}${textField('pm', 'Perda de PM', h.harm?.pm ?? '')}${selectField('cond', 'Condição', [['', 'Nenhuma'], ...[...SYSTEM_CONDITIONS].map(c => [c, c])], h.harm?.cond ?? '')}${selectField('save', 'Resistência', SAVES, h.harm?.save ?? '', 'Passar reduz o dano à metade e evita o resto.')}${numberField('cd', 'CD', h.harm?.cd ?? cd)}`)}`, 'Guardar', { width: 900 });
  if (!data) return null;
  return saveHazard({ ...base, mode: data.mode, need: data.need, limit: data.limit, failText: data.failText, actions: [0, 1, 2, 3, 4].map(i => ({ label: data[`l${i}`], skill: data[`s${i}`], cd: data[`c${i}`], effect: data[`e${i}`] })), harm: data });
}
async function ask(uuids) {
  const list = customHazards();
  const data = await askForm('Perigos próprios', `${selectField('id', 'Perigo', [['', 'Criar um novo'], ...list.map(h => [h.name, `${h.name} (ND ${h.nd})`])])}${selectField('op', 'O que fazer', [['usar', 'Usar com os marcados'], ['editar', 'Editar'], ['apagar', 'Apagar']])}${note(BOOK)}`, 'Seguinte');
  if (!data) return null;
  const old = list.find(h => h.name === data.id);
  if (old && data.op === 'usar') return runHazard(uuids, old);
  if (old && data.op === 'apagar') return game.settings.set(MODULE_ID, CUSTOM_HAZARDS, list.filter(h => h !== old));
  const h = await editor(old);
  if (!h) return null;
  if (old && old.name !== h.name) await game.settings.set(MODULE_ID, CUSTOM_HAZARDS, customHazards().filter(x => x.name !== old.name));
  if (uuids.length) return runHazard(uuids, h);
  ui.notifications.info(`${h.name} guardado. Marque os personagens e abra de novo para usar.`);
  return h;
}

async function harmAll(state, uuids) {
  const { applyBatch } = await import('../mestre/mestre-actions.js'), h = state.harm, lines = [];
  for (const uuid of uuids) {
    const doc = await fromUuid(uuid), actor = doc?.actor ?? doc;
    if (!actor) continue;
    let ok = false;
    if (h.save) ok = (await rollAsOwner(actor, { formula: `1d20 ${signed(Number(actor.system?.pericias?.[h.save]?.value) || 0)}`, tool: 'mestre', title: state.name, label: SAVES[h.save], dc: h.cd })).success;
    if (h.damage) { const hit = await applyBatch([uuid], { modo: ok ? 'metade' : 'dano', valor: h.damage, tipo: h.type }); lines.push(`${actor.name}: ${ok ? Math.floor(hit.total / 2) : hit.total} de dano.`); }
    if (h.pm && !ok) { const lost = await applyBatch([uuid], { modo: 'pmMenos', valor: h.pm }); lines.push(`${actor.name}: ${lost.total} PM perdidos.`); }
    if (h.cond && !ok) await applyCondition(actor, h.cond, { duracao: 'permanente' });
  }
  return lines;
}

let installed = false;
export function installCriador() {
  if (installed) return;
  installed = true;
  registerActionCard('perigo', {
    body: s => `<p class="t20tk-chat-sub">${escapeHtml([`Rodada ${s.round}${s.limit ? ` de ${s.limit}` : ''}`, s.goal].filter(Boolean).join(' · '))}</p>${bodyRows([...(s.mode === 'grupo' ? [['Sucessos do grupo', `${s.wins} de ${s.need}`]] : []), ...s.parts.map(p => [p.name, p.out || `${s.mode === 'cada' ? `${p.wins} de ${s.need}` : ''}${p.acted ? ' (já agiu)' : ''}`.trim() || 'ainda não agiu']), ...s.actions.map(a => [`${a.label}: ${SKILLS[a.skill] ?? a.skill} CD ${a.cd}`, EFFECTS[a.effect]])])}`,
    buttons: s => [...s.actions.map((a, i) => ({ id: `a${i}`, label: a.label, skills: [a.skill], cd: a.cd, ...(a.effect === 'grupo' && s.mode === 'cada' && s.parts.filter(p => !p.out).length > 1 ? { pick: (st, actor) => st.parts.filter(p => !p.out && p.uuid !== actor.uuid).map(p => [p.uuid, p.name]) } : {}) })), { id: 'rodada', label: 'Fechar a rodada', gm: true }, { id: 'fim', label: 'Encerrar', gm: true }],
    async act(s, { id, uuid, total, pick }) {
      if (id === 'fim') return { state: { ...s, ended: 'Encerrado pelo mestre.' } };
      if (id === 'rodada') { const r = hazardRound(s); return { state: r.state, lines: [...r.lines, ...(await harmAll(s, r.hurt))] }; }
      return hazardAct(s, { uuid, i: Number(id.slice(1)), total, ally: pick ?? '' });
    }
  });
  registerTool({ id: 'criador', group: 'Ameaças', label: 'Criar ou usar um perigo próprio', hint: 'Monte um perigo complexo com suas ações, perícias e CDs, e rode por rodadas no chat.', book: BOOK, run: ask });
}
