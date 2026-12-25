/**
 * Mestre da Fonte e Vilão Modular na mesa (regras em arquetipos-rules.js; Bestiário de Arton p. 175–182).
 *
 * - Fonte: o menu do chefe posta os estágios da emanação e o teste contra a fonte; no turno dele, o mestre recebe o
 *   lembrete do benefício até a fonte ser desabilitada.
 * - Modular: cada parte é uma ficha própria, ligada ao chefe pela flag `parte`. A iniciativa das partes segue a dele
 *   (−5, −10...), e o mestre é avisado quando uma parte cai e quando o chefe pode ser afetado.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { isActiveGM } from '../core/socket.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { EMANACOES, FONTES, PARTES, RESISTS, archetypeDC, fill, partInitiatives, partsPlan, stagePlan } from './arquetipos-rules.js';

const log = error => console.error('[T20 Toolkit] Chefe Final:', error);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const requireGM = () => { if (!game.user?.isGM) throw new Error('Só o mestre conduz o Chefe Final.'); };
const chefeOf = actor => actor?.flags?.[MODULE_ID]?.chefe ?? null;
const partOf = actor => actor?.flags?.[MODULE_ID]?.parte ?? null;
const ndOf = actor => actor?.system?.attributes?.nd;
export const isFonte = actor => chefeOf(actor)?.arquetipo === 'fonte';

/* ---------- fichas ---------- */

const poder = (name, img, html) => ({ name, type: 'poder', img, system: { tipo: 'ability', description: { value: html } } });

/** Poder da ficha com o arquétipo escolhido e os valores do patamar já resolvidos; null se nada foi escolhido. */
export function archetypeItem(chefe, nd) {
  const li = (name, text) => `<li><b>${escapeHtml(name)}.</b> ${escapeHtml(fill(text, nd))}</li>`;
  if (chefe.arquetipo === 'fonte') {
    const f = FONTES.find(x => x.id === chefe.fonte), e = EMANACOES.find(x => x.id === chefe.emanacao);
    if (!f && !e) return null;
    return poder(`Mestre da Fonte${e ? `: ${e.name}` : ''}`, 'icons/svg/lightning.svg', `<p>A emanação é vencida em três estágios, cada um uma cena; no confronto final o grupo começa em alcance médio e pode desabilitar a fonte, o que encerra a emanação e os benefícios. CD ${archetypeDC(nd)} (Bestiário de Arton, p. 175).</p><ul>${f ? li(`Fonte: ${f.name}`, f.text) : ''}${e ? li('Benefício', e.benefit) + e.stages.map((s, i) => li(`Estágio ${i + 1}`, `${s.damage ? `${s.damage} de ${e.loss ? 'perda' : 'dano'}. ` : ''}${s.extended ? `Teste estendido, ${s.extended.need} sucessos${s.extended.damage ? `, ${s.extended.damage} em todos por falha` : ''}. ` : ''}${s.text}`)).join('') : ''}</ul>`);
  }
  if (chefe.arquetipo === 'modular') {
    const names = partsPlan(chefe.partes, 1).map(p => escapeHtml(p.name));
    return names.length ? poder('Vilão Modular', 'icons/svg/upgrade.svg', `<p>Partes: ${names.join(', ')}. O chefe não pode ser afetado, nem por áreas, até todas serem desabilitadas. Cada parte dá um turno extra, na iniciativa dele −5, −10 e assim por diante; nele, só as ações da parte (Bestiário de Arton, p. 179).</p>`) : null;
  }
  return null;
}

/** Cria a ficha de cada parte do Vilão Modular, na pasta do chefe. Devolve os atores. */
export async function createParts(boss) {
  const chefe = chefeOf(boss);
  if (chefe?.arquetipo !== 'modular') return [];
  const nd = ndOf(boss), name = boss.name.replace(/ \(Chefe Final\)$/, '');
  const list = partsPlan(chefe.partes, num(boss.system?.attributes?.pv?.max)).map((p, i) => {
    const data = boss.toObject();
    delete data._id;
    // Habilidades ficam (Evasão e afins valem para a parte); armas e magias são só do chefe.
    data.items = (data.items ?? []).filter(x => x.type === 'poder' && !/^(Vilão Modular|Maior que a Morte)$/i.test(x.name));
    data.items.push(poder(p.name, 'icons/svg/upgrade.svg', `<ul>${PARTES.find(x => x.id === p.id).text.map(t => `<li>${escapeHtml(fill(t, nd))}</li>`).join('')}</ul><p>CD ${archetypeDC(nd)}. Com 0 PV a parte é desabilitada e os benefícios acabam.</p>`));
    data.name = `${name}: ${p.name}`;
    const set = (path, value) => foundry.utils.setProperty(data, path, value);
    set('prototypeToken.name', data.name);
    set('system.attributes.pv.max', p.pv);
    set('system.attributes.pv.value', p.pv);
    set('system.attributes.pm.max', 0);
    set('system.attributes.pm.value', 0);
    if (p.def) set('system.attributes.defesa.base', num(data.system.attributes?.defesa?.base) + p.def);
    if (p.save) for (const k of ['fort', 'refl', 'vont']) set(`system.pericias.${k}.outros`, num(data.system.pericias?.[k]?.outros) + p.save);
    if (p.rd) set('system.tracos.resistencias.dano.base', num(data.system.tracos?.resistencias?.dano?.base) + p.rd);
    data.flags = { ...data.flags, [MODULE_ID]: { encontro: true, parte: { chefe: boss.id, id: p.id, ordem: i, turno: p.turn } } };
    return data;
  });
  return list.length ? Actor.create(list) : [];
}

/* ---------- Mestre da Fonte ---------- */

const pcTokens = () => [...(globalThis.canvas?.scene?.tokens ?? [])].filter(t => t.actor?.type === 'character' && t.actor.hasPlayerOwner).map(t => t.uuid);
async function targetsOf(uuids) {
  const list = uuids?.length ? uuids : pcTokens();
  if (list.length) return list;
  return (await import('../grupo/grupo-actions.js')).groupMembers().map(a => a.uuid);
}

/** Posta o estágio 1, 2 ou 3 da emanação. `alvos`: uuids; sem eles, os personagens da cena ou o grupo. */
export async function postStage(boss, n, { alvos = [], resist = 'refl', energia = '' } = {}) {
  requireGM();
  const chefe = chefeOf(boss);
  const s = isFonte(boss) ? stagePlan(chefe.emanacao, n, { nd: ndOf(boss), resist, energia }) : null;
  if (!s) throw new Error('Este chefe não tem emanação, ou o estágio não existe (use 1, 2 ou 3).');
  await postCard(null, { tool: 'encontros', tone: 'warning', title: s.title, rows: [['CD', String(s.cd)]], note: s.text });
  if (!s.save && !s.extended) return s;
  const who = await targetsOf(alvos);
  if (!who.length) throw new Error('Nenhum personagem na cena nem no grupo.');
  if (s.extended) {
    await (await import('../perigos/estendido-actions.js')).startExtended(who, { ...s.extended, title: s.title, cd: s.cd, damageType: s.type, damageAll: true });
    return s;
  }
  const { postSaveRequest, targetRow } = await import('../testes/testes-actions.js');
  let dmg = null;
  if (s.save.damage) {
    const roll = await new Roll(s.type ? `${s.save.damage}[${s.type}]` : s.save.damage, {}, { type: 'damage' }).evaluate();
    dmg = { roll, message: await roll.toMessage({ speaker: { alias: 'Mestre' }, flavor: chatFlavor({ tool: 'encontros', title: s.title, result: 'Dano' }) }) };
  }
  await postSaveRequest({
    key: s.save.key, cd: s.cd, effect: s.save.effect, itemName: s.title, sourceName: 'Mestre', hazard: s.save.hazard, text: s.text,
    origin: dmg?.message?.id ?? '', damage: dmg ? { total: dmg.roll.total } : null, targets: who.map(targetRow).filter(Boolean)
  });
  return s;
}

/** Posta o teste estendido contra a fonte (falhas não o encerram). A engenhoca tem PV: sai só o cartão. */
export async function postSource(boss, { alvos = [] } = {}) {
  requireGM();
  const f = isFonte(boss) ? FONTES.find(x => x.id === chefeOf(boss).fonte) : null;
  if (!f) throw new Error('Este chefe não tem fonte de poder.');
  const cd = archetypeDC(ndOf(boss));
  await postCard(null, { whisper: 'gm', tool: 'encontros', title: f.name, rows: [['CD', String(cd)]], note: fill(f.text, ndOf(boss)) });
  if (!f.skills) return f;
  const who = await targetsOf(alvos);
  if (!who.length) throw new Error('Nenhum personagem na cena nem no grupo.');
  await (await import('../perigos/estendido-actions.js')).startExtended(who, { title: `Fonte de poder: ${f.name}`, need: 3, maxFails: 20, cd, skills: f.skills });
  return f;
}

/** Liga ou desliga a fonte: desabilitada, a emanação e os lembretes acabam. */
export async function toggleSource(boss, off = !chefeOf(boss)?.desabilitada) {
  requireGM();
  await boss.update({ [`flags.${MODULE_ID}.chefe.desabilitada`]: !!off });
  await postCard(null, { tool: 'encontros', tone: off ? 'success' : 'warning', title: off ? 'Fonte de poder desabilitada' : 'Fonte de poder ativa', note: off ? 'A emanação e os benefícios do chefe acabam, com as condições e penalidades que ela causou. Tire as condições das fichas.' : '' });
  return !!off;
}

/** Janela do menu do chefe: estágios, teste contra a fonte e desabilitar. */
export async function promptSource(boss) {
  const chefe = chefeOf(boss), e = EMANACOES.find(x => x.id === chefe.emanacao), f = FONTES.find(x => x.id === chefe.fonte);
  const types = Object.entries(CONFIG.T20?.damageTypes ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : v?.label ?? k]);
  const steps = [...(e?.stages ?? []).map((s, i) => [String(i + 1), `Estágio ${i + 1} da emanação`]), ...(f ? [['fonte', `Teste contra a fonte: ${f.name}`]] : []), ['off', chefe.desabilitada ? 'Reativar a fonte' : 'Marcar a fonte como desabilitada']];
  const options = list => list.map(([k, v]) => `<option value="${escapeHtml(k)}">${escapeHtml(game.i18n?.localize?.(v) ?? v)}</option>`).join('');
  const data = await toolkitDialog().prompt({
    window: { title: `Mestre da Fonte: ${boss.name}`, icon: 'fa-solid fa-bolt' },
    content: `<div class="form-group"><label>Etapa</label><select name="step">${options(steps)}</select></div>
      ${e && !e.loss ? `<div class="form-group"><label>Tipo de dano</label><select name="energia"><option value="">comum</option>${options(types)}</select></div>` : ''}
      ${e?.energy ? `<div class="form-group"><label>Resistência da tempestade</label><select name="resist">${options(RESISTS)}</select></div>` : ''}
      <p class="hint">Vale para os personagens da cena; sem nenhum, para o grupo.</p>`,
    ok: { label: 'Postar', callback: (_ev, button) => Object.fromEntries(new FormData(button.form)) }, rejectClose: false
  });
  if (!data) return null;
  if (data.step === 'off') return toggleSource(boss);
  return data.step === 'fonte' ? postSource(boss) : postStage(boss, Number(data.step), { resist: data.resist, energia: data.energia });
}

/* ---------- combate ---------- */

async function remindSource(p) {
  if (!p?.writer) return;
  const actor = p.combatant?.actor, chefe = chefeOf(actor);
  const e = chefe?.arquetipo === 'fonte' && !chefe.desabilitada ? EMANACOES.find(x => x.id === chefe.emanacao) : null;
  if (e) await postCard(null, { whisper: 'gm', tool: 'encontros', title: `${actor.name}: ${e.name}`, note: fill(e.benefit, ndOf(actor)) });
}

const partsIn = (combat, id) => [...combat.combatants].filter(c => partOf(c.actor)?.chefe === id).sort((a, b) => partOf(a.actor).ordem - partOf(b.actor).ordem);

/** A iniciativa do chefe mudou, ou alguém rolou a de uma parte: as partes voltam para −5, −10... */
async function syncInitiative(combatant, changed) {
  if (!('initiative' in changed) || !isActiveGM()) return;
  const combat = combatant.combat ?? combatant.parent;
  const id = partOf(combatant.actor)?.chefe ?? (chefeOf(combatant.actor)?.arquetipo === 'modular' ? combatant.actorId : '');
  const boss = id ? [...(combat?.combatants ?? [])].find(c => c.actorId === id) : null;
  if (!boss || boss.initiative === null) return;
  const parts = partsIn(combat, id);
  const inits = partInitiatives(boss.initiative, parts.map(c => partOf(c.actor).turno));
  const updates = parts.map((c, i) => ({ _id: c.id, initiative: inits[i] })).filter((u, i) => u.initiative !== parts[i].initiative);
  if (updates.length) await combat.updateEmbeddedDocuments('Combatant', updates);
}

const busy = new Set(); // a ficha de token dispara dois ganchos para a mesma mudança
async function watchPart(actor) {
  const part = partOf(actor);
  if (!part || !isActiveGM() || busy.has(actor.uuid)) return;
  const off = num(actor.system?.attributes?.pv?.value) <= 0;
  if (off === !!part.desabilitada) return;
  busy.add(actor.uuid);
  try {
    await actor.update({ [`flags.${MODULE_ID}.parte.desabilitada`]: off });
    const combat = [...(game.combats ?? [])].find(c => [...c.combatants].some(x => x.actor?.uuid === actor.uuid));
    const mine = combat ? [...combat.combatants].filter(x => x.actor?.uuid === actor.uuid && x.defeated !== off) : [];
    if (mine.length) await combat.updateEmbeddedDocuments('Combatant', mine.map(c => ({ _id: c.id, defeated: off })));
    if (!off) return;
    const scene = actor.token?.parent ?? globalThis.canvas?.scene;
    const left = [...(scene?.tokens ?? [])].filter(t => partOf(t.actor)?.chefe === part.chefe && t.actor.uuid !== actor.uuid && num(t.actor.system?.attributes?.pv?.value) > 0);
    await postCard(null, {
      whisper: 'gm', tool: 'encontros', tone: left.length ? 'info' : 'success', title: `${actor.name}: desabilitada`,
      note: left.length ? `Faltam: ${left.map(t => t.name).join(', ')}.` : 'Todas as partes caíram: o chefe já pode ser afetado.'
    });
  } finally { busy.delete(actor.uuid); }
}

export function installArquetipos() {
  Hooks.on(hookName('turnStart'), p => { remindSource(p).catch(log); });
  Hooks.on('updateCombatant', (combatant, changed) => { syncInitiative(combatant, changed).catch(log); });
  Hooks.on('updateActor', actor => { watchPart(actor).catch(log); });
  Hooks.on('updateActorDelta', delta => { watchPart(delta.syntheticActor ?? delta.parent?.actor).catch(log); });
}
