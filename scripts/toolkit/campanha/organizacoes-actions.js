/** Organizações na mesa (regras em organizacoes-rules.js): lista no mundo, janela no Painel do Mestre, efeitos nas fichas e agentes. */
import { MODULE_ID } from '../../constants.js';
import { formulaBonus as signed } from '../core/util.js';
import { actorLevel } from '../core/t20.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { spendActorUse } from '../core/events.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { canAfford, formatTC, pay, receive, toTC } from '../core/wallet.js';
import { grantTemp } from '../core/temporarios.js';
import { startingMoney } from '../planner/starting-gear.js';
import { applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { scenePartner } from '../fabricacao/ajudas-actions.js';
import { oneUse } from '../poderes/efeitos-actions.js';
import { postCard } from '../ui/chat.js';
import { SKILLS } from '../dragao/cenas-actions.js';
import { actorsOf, askForm, note, numberField, registerTool, requireGM, selectField, textField } from '../mestre/ferramentas-actions.js';
import { ORGS_SETTING } from './campanha-settings.js';
import { AGENTS, BOOK, EXAMPLES, FOUND, INFLUENCE, SCOPES, agentCount, agentOf, agentProblem, applyOrg, dueNow, hasAgent, maxAgents, newAdventure, newSession, normalizeOrg, orgAction, orgBonus, upkeep, useKey, usedAgent } from './organizacoes-rules.js';

const FLAG = 'organizacao';
const change = (key, value) => ({ key, mode: 2, value: String(value), priority: null });
const tibares = n => `T$ ${Number(n).toLocaleString('pt-BR')}`;
const skillName = (k, actor = null) => SKILLS[k] ?? sheetSkills(actor).find(s => s.key === k)?.label ?? k;

export const orgList = () => { try { return (game.settings.get(MODULE_ID, ORGS_SETTING) ?? []).map(normalizeOrg); } catch { return []; } };
const find = ref => { const org = orgList().find(o => o.id === ref || o.name === ref); if (!org) throw new Error(`Organização não encontrada: ${ref}.`); return org; };

/** Grava e refaz os bônus fixos nas fichas dos membros. */
export async function saveOrg(raw) {
  requireGM();
  const org = normalizeOrg({ ...raw, id: raw.id || foundry.utils.randomID() }), list = orgList(), i = list.findIndex(o => o.id === org.id);
  if (i < 0) list.push(org); else list[i] = org;
  await game.settings.set(MODULE_ID, ORGS_SETTING, list);
  await syncOrgs();
  return org;
}
export async function removeOrg(id) {
  requireGM();
  await game.settings.set(MODULE_ID, ORGS_SETTING, orgList().filter(o => o.id !== id));
  await syncOrgs();
}
export async function syncOrgs() {
  const list = orgList();
  for (const actor of game.actors) {
    const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[FLAG]), want = list.map(o => [o, orgBonus(o, actor.id)]).filter(([, b]) => Object.keys(b).length);
    const sign = JSON.stringify(want.map(([o, b]) => [o.id, b]));
    if (!old.length && !want.length) continue;
    if (old.length && old[0].flags[MODULE_ID][FLAG] === sign) continue;
    if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old.map(e => e.id));
    if (want.length) await actor.createEmbeddedDocuments('ActiveEffect', [{
      name: want.map(([o]) => o.name).join(', '), img: 'icons/svg/temple.svg', description: `<p>Benefícios de organização, não cumulativos com bases, domínios, negócios e dádivas (${BOOK}).</p>`,
      changes: want.flatMap(([, b]) => Object.entries(b).map(([k, v]) => change(`system.pericias.${k}.bonus`, v))), flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [FLAG]: sign } }
    }]);
  }
}

const leaderOf = org => org.leaders.map(id => game.actors.get(id)).find(Boolean) ?? null;
/** Teste do líder pela melhor das perícias, na tela de quem controla. */
async function leaderTest(actor, skills, dc, title) {
  const crafts = SCOPES.profissional.skills, keys = skills.flatMap(k => (k === 'ofic' ? crafts : [k]));
  const best = sheetSkills(actor).filter(s => keys.includes(s.key)).sort((a, b) => b.value - a.value)[0];
  return rollAsOwner(actor, { formula: `1d20 ${signed(best?.value ?? 0)}`, tool: 'mestre', title, label: best?.label ?? skills.map(k => SKILLS[k]).join(' ou '), dc });
}
async function charge(actor, cost) {
  if (!cost) return;
  if (!(canAfford(actor, toTC(cost)) && await pay(actor, toTC(cost)))) throw new Error(`${actor.name} não tem ${formatTC(toTC(cost))}.`);
}

/** Funda com os personagens dados (um líder ou vários). `opts`: { name, scope, skill }. */
export async function foundOrg(actors, { name = '', scope = 'aventuresca', skill = '' } = {}) {
  requireGM();
  const s = SCOPES[scope];
  if (!s || !actors.length) throw new Error('Escolha o escopo e marque quem vai liderar.');
  const rule = actors.length > 1 ? FOUND.group : FOUND.one;
  await charge(actors[0], rule.cost);
  const r = await leaderTest(actors[0], [s.test], rule.dc, `Fundar ${name || 'organização'}`);
  await postCard(actors[0], { tool: 'mestre', tone: r.success ? 'success' : 'error', title: r.success ? `${name || 'A organização'} foi fundada` : 'A fundação falhou', rows: [['Teste', `${r.total} contra CD ${rule.dc}`], ['Custo', tibares(rule.cost)]], note: r.success ? `Tamanho 1, influência local. Definam matriz, admissão e deveres. (${BOOK})` : 'Dá para tentar de novo com outra ação entre aventuras e o mesmo custo.' });
  return r.success ? saveOrg({ name, leaders: actors.map(a => a.id), scopes: [{ id: scope, skill }], size: 1, influence: 0 }) : null;
}

/** Ação entre aventuras: 'arregimentar' (x: agente), 'convocar', 'expandir', 'mudar' ou 'reformar' (x: escopo). */
export async function orgDo(ref, action, x = '', extra = {}) {
  requireGM();
  const org = find(ref), a = orgAction(org, action, x), leader = leaderOf(org);
  if (a.problem) throw new Error(a.problem);
  if (!leader) throw new Error('A organização está sem líder entre os personagens.');
  await charge(leader, a.cost);
  const labels = { arregimentar: `Arregimentar ${agentOf(x)?.label ?? ''}`, convocar: 'Convocar', expandir: 'Expandir', mudar: 'Mudar matriz ou sede', reformar: `Reformar: ${SCOPES[x]?.label ?? ''}` };
  const r = await leaderTest(leader, a.skills, a.dc, `${org.name}: ${labels[action]}`);
  // Falhou: a ação entre aventuras se gasta do mesmo jeito (arregimentar pode repetir).
  const next = await saveOrg(r.success ? applyOrg(org, action, x, extra) : action === 'arregimentar' ? org : { ...org, done: [...org.done, action === 'mudar' ? 'expandir' : action] });
  await postCard(leader, { tool: 'mestre', tone: r.success ? 'success' : 'error', title: `${org.name}: ${labels[action]}`, rows: [['Teste', `${r.total} contra CD ${a.dc}: ${r.success ? 'passou' : 'falhou'}`], ['Custo', a.cost ? tibares(a.cost) : ''], ['Agora', r.success ? `tamanho ${next.size}, influência ${INFLUENCE[next.influence][0].toLowerCase()}, ${agentCount(next)} de ${maxAgents(next.size)} agentes` : '']], note: `Gasta uma ação entre aventuras. (${BOOK})` });
  return next;
}

/** Início de aventura: cobra a manutenção do líder. `pays` falso: fica sem benefícios e deve em dobro na próxima. */
export async function payUpkeep(ref, pays = true) {
  requireGM();
  const org = find(ref), due = dueNow(org), leader = leaderOf(org);
  if (pays && leader) await charge(leader, due);
  const next = await saveOrg(newAdventure(org, pays));
  await postCard(leader, { tool: 'mestre', tone: pays ? 'success' : 'warning', title: `${org.name}: ${pays ? 'manutenção paga' : 'manutenção não paga'}`, rows: [['Valor', `${tibares(due)}${org.owes ? ' (com a atrasada)' : ''}`]], note: pays ? 'Os usos dos agentes voltaram.' : 'Membros sem benefícios nesta aventura; na próxima, paga duas vezes.' });
  return next;
}

/* ---------- agentes ---------- */

const RUN = {
  async assassinos(org, actor) {
    const data = await askForm('Encomendar uma morte', `${textField('name', 'Alvo')}${numberField('nd', 'ND do alvo', Math.max(1, actorLevel(actor) - 3))}`, 'Enviar corvo');
    if (!data) return false;
    if (data.nd > actorLevel(actor) - 3) throw new Error('O alvo precisa estar três ND abaixo do nível do membro.');
    const roll = await new Roll(`1d20 + ${actorLevel(actor)}`).evaluate(), days = (await new Roll('1d4').evaluate()).total, ok = roll.total >= 10 + data.nd;
    await postCard(actor, { whisper: 'gm', tool: 'mestre', title: `Assassinos: ${data.name || 'o alvo'}`, rows: [['Resultado', `${roll.total} contra CD ${10 + data.nd}: ${ok ? 'morreu' : 'sobreviveu'}`], ['Resposta', `em ${days} dia(s)`], ['Depois', `Enganação CD ${ok ? 20 : 25} para não ligarem o crime a ${actor.name}`]], note: 'Secreto até o corvo voltar.' });
    return true;
  },
  async assistentes(org, actor) { return !!(await scenePartner(actor, { type: 'ajudante', level: ['iniciante', 'veterano', 'mestre'][Math.min(3, org.agents.find(a => a.id === 'assistentes').level) - 1], source: 'Assistentes', note: 'Acompanham a aventura toda: chame de novo a cada cena.' })); },
  async conjuradores(org, actor) {
    const agent = org.agents.find(a => a.id === 'conjuradores'), arcane = org.scopes.some(s => s.id === 'arcana');
    const data = await askForm('Conjuradores', `${note(`Magia escolhida: ${agent.note || 'defina na mesa'}.`)}${numberField('pm', 'Custo em PM', 1)}`, 'Testar');
    if (!data) return false;
    if (!(await spendActorUse(actor, `organizacao-${org.id}`, { per: 'cena', max: 1 })).ok) throw new Error('Uma vez por cena.');
    const r = await leaderTest(actor, [arcane ? 'mist' : 'reli'], 20 + data.pm, `Conjuradores: ${agent.note || 'magia'}`);
    await postCard(actor, { tool: 'mestre', tone: r.success ? 'success' : 'error', title: r.success ? `${agent.note || 'A magia'} foi lançada` : 'A magia falhou', rows: [['Teste', `${r.total} contra CD ${20 + data.pm}`]], note: `Atributo-chave ${arcane ? 'Inteligência' : 'Sabedoria'}.` });
    return true;
  },
  async espioes(org, actor) { await applyTimedEffect(actor, oneUse('Espiões da organização (+5)', [change('roll', 5)], { skill: true }), 'permanente'); return true; },
  async patronos(org, actor) { await applyTimedEffect(actor, oneUse('Patronos da organização (+2)', [change('roll', 2)], { skill: true }), 'permanente'); return true; },
  async gerentes(org, actor) {
    const max = Number(startingMoney(actorLevel(actor))) || 14, data = await askForm('Empréstimo', numberField('n', `Quanto (até ${tibares(max)})`, max, { min: 1 }), 'Emprestar');
    if (!data) return false;
    const n = Math.min(max, data.n);
    await receive(actor, toTC(n));
    await postCard(actor, { tool: 'mestre', title: `Empréstimo de ${tibares(n)}`, subtitle: org.name, note: 'Devolver no fim da aventura, ou entregar o que comprou com ele.' });
    return true;
  },
  async medicos(org, actor) {
    const data = await askForm('Médicos', numberField('n', 'PV curados além do máximo', 5, { min: 1 }), 'Receber');
    if (!data) return false;
    await grantTemp(actor, { id: 'organizacao-medicos', nome: 'Médicos da organização', pv: data.n, expira: 'cena' });
    return true;
  }
};
/** Um membro usa um agente. */
export async function useAgent(ref, id, actor) {
  requireGM();
  const org = find(ref), a = agentOf(id);
  if (!hasAgent(org, id)) throw new Error('A organização não tem esses agentes.');
  if (!org.active) throw new Error('A manutenção não foi paga: sem benefícios nesta aventura.');
  if (!org.members.includes(actor.id)) throw new Error(`${actor.name} não é membro.`);
  if (a.per && a.per !== 'cena' && usedAgent(org, id, actor.id)) throw new Error(`${a.label}: já usados nesta ${a.per === 'sessao' ? 'sessão' : 'aventura'}.`);
  if (RUN[id] && !(await RUN[id](org, actor))) return false;
  if (a.per && a.per !== 'cena') await saveOrg({ ...org, uses: { ...org.uses, [useKey(id, actor.id)]: true } });
  if (!['assassinos', 'gerentes', 'conjuradores', 'assistentes'].includes(id)) await postCard(actor, { tool: 'mestre', title: `${org.name}: ${a.label}`, subtitle: actor.name, note: `${a.text} (${BOOK})` });
  return true;
}

/* ---------- janela ---------- */

const summary = o => note(`${o.scopes.map(s => SCOPES[s.id].label).join(' e ')} · tamanho ${o.size} · influência ${INFLUENCE[o.influence][0].toLowerCase()} · ${agentCount(o)} de ${maxAgents(o.size)} agentes · manutenção ${tibares(upkeep(o))}${o.active ? '' : ' · SEM BENEFÍCIOS nesta aventura'}`);
async function create(uuids) {
  const actors = uuids.length ? await actorsOf(uuids) : [];
  const data = await askForm('Nova organização', `${textField('name', 'Nome')}${selectField('from', 'Como', [['fundar', `Fundar com os marcados: ${actors.length > 1 ? `CD ${FOUND.group.dc}, ${tibares(FOUND.group.cost)}` : `CD ${FOUND.one.dc}, ${tibares(FOUND.one.cost)}`}`], ['pronta', 'Já existe: criar sem teste'], ...EXAMPLES.map((e, i) => [`ex${i}`, `Exemplo: ${e.name}`])])}${selectField('scope', 'Escopo', Object.entries(SCOPES).map(([k, s]) => [k, `${s.label} (${SKILLS[s.test]})`]))}${note('Para fundar: três NPCs que o vejam como líder (dois por líder, se forem vários) e uma ação entre aventuras.')}`, 'Seguinte');
  if (!data) return null;
  if (data.from.startsWith('ex')) return saveOrg({ ...structuredClone(EXAMPLES[Number(data.from.slice(2))]), leaders: [], members: actors.map(a => a.id) });
  const s = SCOPES[data.scope], pick = s.skills.length > 1 ? await askForm('Bônus do líder', selectField('skill', '+1 em', s.skills.map(k => [k, skillName(k, actors[0])])), 'Confirmar') : { skill: s.skills[0] };
  if (!pick) return null;
  return data.from === 'fundar' ? foundOrg(actors, { name: data.name, scope: data.scope, skill: pick.skill }) : saveOrg({ name: data.name, leaders: actors.map(a => a.id), scopes: [{ id: data.scope, skill: pick.skill }] });
}
export async function openOrgs(uuids = []) {
  requireGM();
  const list = orgList();
  if (!list.length) return create(uuids);
  const first = await askForm('Organizações', selectField('id', 'Organização', [...list.map(o => [o.id, o.name]), ['', 'Nova organização']]), 'Abrir');
  if (!first) return null;
  if (!first.id) return create(uuids);
  const org = find(first.id), actors = uuids.length ? await actorsOf(uuids) : [], price = (a, x) => { const r = orgAction(org, a, x); return r.problem ? r.problem : `CD ${r.dc}, ${tibares(r.cost)}`; };
  const ops = [
    ...(actors.length ? org.agents.filter(a => agentOf(a.id).per || RUN[a.id]).map(a => [`usar:${a.id}`, `${actors[0].name} usa: ${agentOf(a.id).label}`]) : []),
    ['pagar', `Nova aventura: pagar ${tibares(dueNow(org))}`], ['calote', 'Nova aventura: não pagar'], ['sessao', 'Nova sessão: agentes por sessão voltam'],
    ...AGENTS.filter(a => !agentProblem(org, a.id)).map(a => [`agente:${a.id}`, `Arregimentar ${a.label} (${price('arregimentar', a.id)})`]),
    ['convocar', `Convocar: +1 tamanho (${price('convocar')})`], ['expandir', `Expandir: +1 influência (${price('expandir')})`], ['mudar', `Mudar matriz ou sede (${price('mudar')})`],
    ...Object.entries(SCOPES).filter(([k]) => !org.scopes.some(s => s.id === k)).map(([k, s]) => [`escopo:${k}`, `Reformar: escopo ${s.label.toLowerCase()} (${price('reformar', k)})`]),
    ['membros', 'Marcados viram membros'], ['lideres', 'Marcados viram líderes'], ['tirar', 'Tirar os marcados'], ['apagar', 'Apagar a organização']
  ];
  const data = await askForm(org.name, `${summary(org)}${note(org.agents.map(a => `${agentOf(a.id).label}: ${agentOf(a.id).text}`).join(' ') || 'Sem agentes.')}${selectField('op', 'O que fazer', ops)}${textField('note', 'Detalhe', '', 'Conjuradores: qual magia. Mensageiros: qual perícia.')}`, 'Fazer');
  if (!data) return null;
  const [op, x] = data.op.split(':'), ids = actors.map(a => a.id);
  if (op === 'usar') return useAgent(org.id, x, actors[0]);
  if (op === 'pagar' || op === 'calote') return payUpkeep(org.id, op === 'pagar');
  if (op === 'sessao') return saveOrg(newSession(org));
  if (op === 'agente') return orgDo(org.id, 'arregimentar', x, { note: data.note });
  if (op === 'escopo') { const p = SCOPES[x].skills.length > 1 ? await askForm('Bônus do líder', selectField('skill', '+1 em', SCOPES[x].skills.map(k => [k, skillName(k, leaderOf(org))])), 'Confirmar') : { skill: SCOPES[x].skills[0] }; return p ? orgDo(org.id, 'reformar', x, p) : null; }
  if (['convocar', 'expandir', 'mudar'].includes(op)) return orgDo(org.id, op);
  if (op === 'membros') return saveOrg({ ...org, members: [...org.members, ...ids] });
  if (op === 'lideres') return saveOrg({ ...org, leaders: [...org.leaders, ...ids] });
  if (op === 'tirar') return saveOrg({ ...org, leaders: org.leaders.filter(i => !ids.includes(i)), members: org.members.filter(i => !ids.includes(i)) });
  return (await askForm('Apagar', note(`Apagar ${org.name}? Os bônus saem das fichas.`), 'Apagar')) ? removeOrg(org.id) : null;
}

let installed = false;
export function installOrganizacoes() {
  if (installed) return;
  installed = true;
  registerTool({ id: 'organizacoes', group: 'Campanha', label: 'Organizações', hint: 'Fundar, crescer, contratar agentes e agir entre as aventuras.', book: BOOK, run: openOrgs });
}
