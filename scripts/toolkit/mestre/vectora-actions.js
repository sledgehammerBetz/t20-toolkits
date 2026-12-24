/** Uma Visita a Vectora pelo Painel do Mestre (regras em vectora-rules.js): encontro do dia, incursões, torneio e audiência. */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { applyCondition } from '../condicoes/condicoes-actions.js';
import { passDays } from '../core/events.js';
import { ENCOUNTERS, INCURSIONS, STAY, VECTORIUS, arenaTest, councilTest, exploreClock, incursionOptions, incursionResult, stayCost, vaultTest } from './vectora-rules.js';

const requireGM = () => { if (!game.user?.isGM) throw new Error('T20 Toolkit: só o mestre conduz a visita a Vectora.'); };
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
const roll = async formula => (await new Roll(formula).evaluate()).total;

async function teamOf(uuids) {
  const docs = await Promise.all([...new Set(uuids)].map(u => fromUuid(u)));
  const team = docs.map(d => (d?.documentName === 'Actor' ? d : d?.actor)).filter(Boolean);
  if (!team.length) throw new Error('Marque pelo menos um personagem no painel.');
  return team;
}

/** Encontro do dia: 1 em 1d6, e então a tabela. `force` pula o 1d6. Devolve o encontro, ou null. */
export async function dayEncounter({ force = false } = {}) {
  requireGM();
  const d6 = force ? 1 : await roll('1d6');
  const n = d6 === 1 ? await roll('1d20') : 0, e = n ? ENCOUNTERS[n - 1] : null;
  await postCard(null, {
    whisper: 'gm', tool: 'mestre', tone: e ? 'warning' : 'info', title: e ? e.name : 'Vectora: nenhum encontro',
    rows: [['1d6', force ? '' : String(d6)], ['1d20', n ? String(n) : ''], ['ND', e?.nd ? String(e.nd) : '']], note: e ? `${e.text} (Uma Visita a Vectora p. 37)` : 'Acontece com 1 em 1d6, no início do dia ou ao mudar de setor.'
  });
  return e;
}

/** Janela da incursão: quem faz cada um dos cinco testes. Começa pela melhor chance. */
export async function setupIncursion(uuids, id) {
  requireGM();
  const def = INCURSIONS[id], team = await teamOf(uuids);
  const options = def.tests.map(t => incursionOptions(t, rowsOf(team)));
  const picks = await toolkitDialog().prompt({
    window: { title: def.name },
    content: `<p>Cinco testes contra CD ${def.cd}. O grupo escolhe quem faz cada um.</p>${options.map((list, i) => `<div class="form-group"><label>Teste ${i + 1}</label><select name="t${i}">${list.map((o, j) => `<option value="${j}">${escapeHtml(`${o.name}: ${o.label} ${o.bonus >= 0 ? '+' : ''}${o.bonus}`)}</option>`).join('')}</select></div>`).join('')}`,
    ok: { label: 'Rolar os cinco', callback: (_e, button) => options.map((list, i) => list[Number(button.form.elements[`t${i}`].value)]) }, rejectClose: false
  });
  return picks ? runIncursion(uuids, id, picks) : null;
}

const rowsOf = team => team.map(a => ({ uuid: a.uuid, name: a.name, caster: [...a.items].some(i => i.type === 'magia'), skills: sheetSkills(a) }));

/** Rola a incursão. `picks`: { uuid, key } de cada teste; sem eles, a melhor chance. Devolve { wins, label, loot }. */
export async function runIncursion(uuids, id, picks = null) {
  requireGM();
  const def = INCURSIONS[id];
  if (!def) throw new Error(`Incursão desconhecida. Use ${Object.keys(INCURSIONS).join(', ')}.`);
  const team = await teamOf(uuids), rows = [];
  let wins = 0;
  for (const [i, test] of def.tests.entries()) {
    const list = incursionOptions(test, rowsOf(team));
    const o = (picks?.[i] && list.find(x => x.uuid === picks[i].uuid && x.key === picks[i].key)) ?? list[0];
    if (!o) { rows.push([`Teste ${i + 1}`, 'ninguém pode fazer: falha']); continue; }
    const r = await rollAsOwner(team.find(a => a.uuid === o.uuid), { formula: `1d20 ${signed(o.bonus)}`, tool: 'mestre', title: def.name, label: o.label, dc: def.cd });
    if (r.success) wins += 1;
    rows.push([`${o.name}, ${o.label}`, `${r.total}: ${r.success ? 'passou' : 'falhou'}`]);
  }
  const out = incursionResult(id, wins);
  if (out.loss) for (const actor of team) {
    const pv = await roll(out.loss[0]), pm = await roll(out.loss[1]);
    await actor.createEmbeddedDocuments('ActiveEffect', [{
      name: `${def.name}: ferimentos`, img: 'icons/svg/blood.svg', description: '<p>Até o fim da aventura, ou por um mês. Apague quando acabar.</p>',
      changes: [['pv', pv], ['pm', pm]].map(([k, v]) => ({ key: `system.attributes.${k}.bonus.total`, mode: 2, value: `-${v}` })), flags: { [MODULE_ID]: { vectora: id } }
    }]);
    if (out.cond) await applyCondition(actor, out.cond, { duracao: 'permanente' });
    rows.push([actor.name, `−${pv} PV e −${pm} PM máximos`]);
  }
  await postCard(null, {
    tool: 'mestre', tone: wins > 2 ? 'success' : 'error', title: `${def.name}: ${out.label}`, subtitle: `${wins} de 5 testes`, rows,
    note: [out.extra, out.loss ? `As perdas${out.cond ? ' e a condição' : ''} duram até o fim da aventura ou por um mês.` : '', out.loot ? `Tesouro de ND ${out.loot}, dividido entre todos.` : '', `(Uma Visita a Vectora p. ${def.page})`].filter(Boolean).join(' ')
  });
  if (out.loot) {
    const { rollTreasure } = await import('../grupo/grupo-actions.js');
    const { openTreasureInGrupo } = await import('../encontros/encontros-actions.js');
    await openTreasureInGrupo(await rollTreasure({ nd: String(out.loot) }));
  }
  return { wins, label: out.label, loot: out.loot };
}

/* ---------- estadia, rodadas de exploração e Lorde Vectorius ---------- */

const FLAG = 'vectora';
const sceneNow = () => game.scenes?.viewed ?? game.scenes?.active;
export const exploration = (scene = sceneNow()) => { const e = scene?.flags?.[MODULE_ID]?.[FLAG]; return { dia: Number(e?.dia) || 1, rodada: Number(e?.rodada) || 1, taxa: e?.taxa !== false }; };
const pay = async (actor, cost) => {
  const have = Number(actor.system?.dinheiro?.tp) || 0;
  if (have < cost) return false;
  await actor.update({ 'system.dinheiro.tp': have - cost });
  return true;
};

/** Mestre: cobra a taxa de quem não mora em Vectora. `evade`: tentam escapar da fiscalização. */
export async function chargeStay(uuids, { days = 1, evade = false } = {}) {
  requireGM();
  const rows = [];
  for (const actor of await teamOf(uuids)) {
    let caught = false;
    if (evade) {
      const best = sheetSkills(actor).filter(s => STAY.skills.includes(s.key)).sort((a, b) => b.value - a.value)[0];
      const r = await rollAsOwner(actor, { formula: `1d20 ${signed(best?.value ?? 0)}`, tool: 'mestre', title: 'Evitar a fiscalização', label: best?.label ?? 'Furtividade', dc: STAY.cd });
      if (r.success) { rows.push([actor.name, 'escapou da fiscalização']); continue; }
      caught = true;
    }
    const cost = stayCost(days, { caught }), ok = await pay(actor, cost);
    rows.push([actor.name, ok ? `T$ ${cost}${caught ? ' com a multa' : ''}` : `não tem T$ ${cost}: bens apreendidos`]);
  }
  await postCard(null, { tool: 'mestre', title: `Estadia em Vectora: ${days} dia${days === 1 ? '' : 's'}`, rows, note: 'T$ 10 por dia para quem não mora na cidade; sem os papéis, multa de T$ 300 (Uma Visita a Vectora p. 8).' });
  return rows;
}

/** Mestre: gasta rodadas de exploração. Ao virar o dia: relógio, taxa e encontro do dia. */
export async function exploreRound(uuids, { spend = 1, taxa = true } = {}) {
  requireGM();
  const scene = sceneNow();
  if (!scene) throw new Error('Abra uma cena.');
  const next = exploreClock(exploration(scene), spend);
  await scene.update({ [`flags.${MODULE_ID}.${FLAG}`]: { dia: next.dia, rodada: next.rodada, taxa } });
  await postCard(null, { tool: 'mestre', title: `Vectora: dia ${next.dia}, rodada ${next.rodada} de 3`, note: 'Uma ação de exploração por personagem em cada rodada (Uma Visita a Vectora p. 7).' });
  for (let i = 0; i < next.novos; i += 1) {
    await passDays(1);
    if (taxa && uuids.length) await chargeStay(uuids);
    await dayEncounter();
  }
  return next;
}

async function pickSkill(actor, title, used) {
  const list = sheetSkills(actor).filter(s => !used.has(s.key)).sort((a, b) => b.value - a.value);
  return toolkitDialog().prompt({
    window: { title: `${title}: ${actor.name}` },
    content: `<div class="form-group"><label>Perícia</label><select name="key">${list.map(s => `<option value="${escapeHtml(s.key)}">${escapeHtml(`${s.label} ${s.value >= 0 ? '+' : ''}${s.value}`)}</option>`).join('')}</select></div><p class="hint">Precisa ter relação com o que o personagem disse, e ser diferente da anterior.</p>`,
    ok: { label: 'Rolar', callback: (_e, button) => list.find(s => s.key === button.form.elements.key.value) }, rejectClose: false
  });
}

/** Audiência com Lorde Vectorius, para o primeiro marcado. Devolve quantos testes passou, ou null se cancelou. */
export async function meetVectorius(uuids) {
  requireGM();
  const [actor] = await teamOf(uuids), used = new Set(), rows = [];
  if (!(await pay(actor, VECTORIUS.price))) throw new Error(`${actor.name} não tem T$ ${VECTORIUS.price}.`);
  let wins = 0;
  for (const step of VECTORIUS.steps) {
    const skill = await pickSkill(actor, step.label, step.opposed ? new Set() : used);
    if (!skill) break;
    used.add(skill.key);
    const cd = step.opposed ? await roll(`1d20 + ${step.opposed}`) : step.cd;
    const r = await rollAsOwner(actor, { formula: `1d20 ${signed(skill.value)}`, tool: 'mestre', title: 'Lorde Vectorius', label: skill.label, dc: cd });
    rows.push([`${step.label}, ${skill.label}`, `${r.total} contra ${cd}: ${r.success ? 'passou' : 'falhou'}`]);
    if (!r.success) break;
    wins += 1;
  }
  await postCard(null, {
    tool: 'mestre', tone: wins === 3 ? 'success' : 'error', title: wins === 3 ? 'Vectorius ajuda' : 'A audiência acabou', subtitle: actor.name, rows,
    note: `${wins === 3 ? 'O mestre pode dar um benefício: treino numa perícia, ou um poder sem cumprir os pré-requisitos.' : 'O grupo volta para a frente do castelo.'} T$ 5.000 pagos. (Uma Visita a Vectora p. 17)`
  });
  return wins;
}

/** Janela do botão do painel. */
export async function openVectora(uuids) {
  requireGM();
  const now = exploration();
  const what = await toolkitDialog().prompt({
    window: { title: 'Uma Visita a Vectora' },
    content: `<div class="form-group"><label>O que rolar</label><select name="what"><option value="dia">Encontro do dia (1 em 1d6)</option><option value="tabela">Encontro, direto na tabela</option>${Object.entries(INCURSIONS).map(([k, x]) => `<option value="${k}">${escapeHtml(x.name)} (CD ${x.cd})</option>`).join('')}<option value="arena">Lutar no Circo da Verdade</option><option value="conselho">Audiência com o Conselho</option><option value="vectorius">Audiência com Lorde Vectorius (T$ 5.000)</option><option value="alas">Invadir as alas restritas do castelo</option><option value="rodada">Passar uma rodada de exploração</option><option value="taxa">Cobrar a estadia de um dia</option><option value="fugir">Evitar a fiscalização (CD 25)</option></select></div><p class="hint">Agora: dia ${now.dia}, rodada ${now.rodada} de 3. Tudo vale para os marcados no painel. Ao virar o dia, o relógio anda, a taxa de T$ 10 é cobrada e o encontro do dia é rolado.</p>`,
    ok: { label: 'Rolar', callback: (_e, button) => button.form.elements.what.value }, rejectClose: false
  });
  if (!what) return null;
  if (what === 'dia' || what === 'tabela') return dayEncounter({ force: what === 'tabela' });
  if (INCURSIONS[what]) return setupIncursion(uuids, what);
  if (what === 'rodada') return exploreRound(uuids);
  if (what === 'taxa' || what === 'fugir') return chargeStay(uuids, { evade: what === 'fugir' });
  if (what === 'vectorius') return meetVectorius(uuids);
  const { startExtended } = await import('../perigos/estendido-actions.js');
  if (what === 'alas') {
    await postCard(null, { tool: 'mestre', title: 'Alas restritas', note: 'Quem chega às alas pode roubar uma sala por vez: tesouro de ND 10, +2 por cada avanço (Uma Visita a Vectora p. 17).' });
    return startExtended(uuids, vaultTest());
  }
  if (what === 'conselho') {
    await postCard(null, { tool: 'mestre', title: 'Audiência com o Conselho', note: 'A cada teste, quem rolou perde 1d6 PM. Falhas: uma, frustrado; duas, esmorecido; três, expulso e inconsciente por um dia. Passando, o grupo ganha 6d12 dados de auxílio para dividir (Uma Visita a Vectora p. 29).' });
    return startExtended(uuids, councilTest());
  }
  const [actor] = await teamOf(uuids);
  await postCard(null, { tool: 'mestre', title: 'Circo da Verdade', note: 'Cada um usa a arma ou a armadura do patrocinador. Falha total: cai com 0 PV, sem morrer. O prêmio é um tesouro de ND igual ao do oponente (Uma Visita a Vectora p. 19).' });
  return startExtended(uuids, arenaTest(actor.system?.attributes?.nivel?.value));
}
