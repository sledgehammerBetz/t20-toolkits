/** Clima, viagem, objetos, velhice e barril na mesa (regras em cenario-rules.js). Tudo pelo "Mais ferramentas" do painel. */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { passDays, usesLeft, spendActorUse } from '../core/events.js';
import { AGE_COMPLICATIONS } from '../core/table-rules.js';
import { ageComplicationData, ageOfItem } from '../planner/library-items.js';
import { isActiveGM } from '../core/socket.js';
import { rollAsOwner } from '../core/remote-roll.js';
import { postCard } from '../ui/chat.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { ADVENTURE_EFFECT } from '../fabricacao/entreaventuras-rules.js';
import { triggerHazard, speedOf } from '../perigos/perigos-actions.js';
import { registerTool, requireGM, actorsOf, askForm, selectField, numberField, checkField, note } from './ferramentas-actions.js';
import { WEATHER, OBJECTS, BARREL, weatherChanges, travel, noticeLostDC, objectStats, dyingOfAge, ageFrom } from './cenario-rules.js';

const WEATHER_FLAG = 'clima';
const log = error => console.error('[T20 Toolkit] Cenário:', error);
const sceneNow = () => game.scenes?.active ?? game.scenes?.viewed;
const signed = n => (n < 0 ? `- ${-n}` : `+ ${n}`);
const die = async formula => (await new Roll(formula).evaluate()).total;
const fort = (actor, cd, title) => rollAsOwner(actor, { formula: `1d20 ${signed(Number(actor.system?.pericias?.fort?.value) || 0)}`, tool: 'mestre', title, label: 'Fortitude', dc: cd });

/* ---------- clima ---------- */

/** Clima marcado na cena: { id, rodada } ou null. */
export const weatherOf = scene => { const w = scene?.flags?.[MODULE_ID]?.[WEATHER_FLAG]; return w && WEATHER[w.id] ? w : null; };

async function dressActor(actor, id) {
  if (!actor) return;
  const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[WEATHER_FLAG]);
  if (old.length === 1 && old[0].flags[MODULE_ID][WEATHER_FLAG] === id) return;
  if (old.length) await actor.deleteEmbeddedDocuments('ActiveEffect', old.map(e => e.id));
  const changes = weatherChanges(id);
  if (changes.length) await actor.createEmbeddedDocuments('ActiveEffect', [{ name: WEATHER[id].label, img: 'icons/svg/downgrade.svg', description: `<p>${WEATHER[id].text} (JdA p. 267)</p>`, changes, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [WEATHER_FLAG]: id } } }]);
}

/** Mestre: põe o clima na cena ('' tira). As penalidades vão para todos os tokens; `rodada`: o dano por rodada cai sozinho no combate. */
export async function setWeather(id = '', { rodada = true, scene = sceneNow() } = {}) {
  requireGM();
  if (!scene) throw new Error('Abra uma cena.');
  if (id && !WEATHER[id]) throw new Error(`Clima desconhecido. Use ${Object.keys(WEATHER).join(', ')}.`);
  await scene.update({ [`flags.${MODULE_ID}.${id ? '' : '-='}${WEATHER_FLAG}`]: id ? { id, rodada: !!rodada } : null });
  for (const actor of new Set([...scene.tokens].map(t => t.actor))) await dressActor(actor, id).catch(log);
  const w = WEATHER[id];
  await postCard(null, w ? { tool: 'mestre', title: `Clima: ${w.label}`, rows: [['Percepção', w.perc ? String(w.perc) : ''], ['Ataques à distância', w.noRanged ? 'impossíveis' : w.ranged ? String(w.ranged) : '']], note: `${w.text} (JdA p. 267)` } : { tool: 'mestre', title: 'O tempo abriu' });
  return id;
}

async function weatherRound(p) {
  if (!isActiveGM() || !p?.combat) return;
  const scene = p.combat.scene ?? sceneNow(), w = weatherOf(scene), hazard = w?.rodada && WEATHER[w.id].hazard;
  if (!hazard) return;
  const uuids = [...p.combat.combatants].filter(c => !c.defeated && c.token).map(c => c.token.uuid);
  if (uuids.length) await triggerHazard(uuids, hazard);
}

async function askWeather() {
  const now = weatherOf(sceneNow());
  const data = await askForm('Clima da cena', `${selectField('id', 'Clima', [['', 'Bom tempo'], ...Object.entries(WEATHER).map(([k, w]) => [k, w.label])], now?.id ?? '')}${checkField('rodada', 'Dano por rodada sozinho', now?.rodada ?? true, 'Granizo, raios, furacão e tornado, no começo de cada rodada do combate.')}`);
  return data ? setWeather(data.id, data) : null;
}

/* ---------- viagem ---------- */

async function askTravel(uuids) {
  const actors = uuids.length ? await actorsOf(uuids) : [];
  const slow = actors.length ? Math.min(...actors.map(speedOf)) : 9;
  const data = await askForm('Viagem', `${numberField('speed', 'Deslocamento (m)', slow, { min: 1.5, step: 1.5, hint: actors.length ? 'O do mais lento entre os marcados. Montados ou em veículo: troque.' : 'O do mais lento do grupo.' })}${numberField('km', 'Distância (km)', 100, { min: 1 })}
    ${checkField('difficult', 'Terreno difícil')}${checkField('weather', 'Clima ruim')}${note('Cada um corta pela metade. Quem passa em Sobrevivência (acampamento e exploração) pode anular o terreno: desmarque.')}
    ${numberField('forced', 'Horas de marcha forçada por dia', 0)}${checkField('pass', 'Passar esses dias no relógio')}`, 'Calcular');
  return data ? doTravel(uuids, data) : null;
}

/** Mestre: conta da viagem. `opts`: { speed, km, difficult, weather, forced, pass }. */
export async function doTravel(uuids = [], opts = {}) {
  requireGM();
  const r = travel(opts), br = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  await postCard(null, {
    tool: 'mestre', title: `Viagem de ${br(Number(opts.km) || 0)} km`, subtitle: `${r.days} dia${r.days === 1 ? '' : 's'}`,
    rows: [['Por hora', `${br(r.perHour)} km`], ['Por dia', `${br(r.perDay)} km`], ['Marcha forçada', r.march ? `${r.march} h por dia: Fortitude CD 15 (+1 por hora anterior) ou 1d6 PV` : ''], ['Rações', uuids.length ? `${uuids.length * r.days}` : `${r.days} por pessoa`]],
    note: `Em terreno que não seja estrada, quem guia testa Sobrevivência a cada dia para não se perder. Perdido, nota com CD 20, −1 por dia (${noticeLostDC(1)} no segundo). (JdA p. 270)`
  });
  if (opts.pass && r.days) await passDays(r.days);
  return r;
}

/* ---------- objetos ---------- */

async function askObject() {
  const data = await askForm('Porta, parede ou objeto', `${selectField('id', 'Objeto', Object.entries(OBJECTS).map(([k, o]) => [k, `${o[0]}: Defesa ${o[1]}, RD ${o[2]}, ${o[3]} PV`]))}
    ${numberField('count', 'Quantos trechos', 1, { min: 1, hint: 'Paredes: cada trecho de 3 m soma os PV.' })}${selectField('magic', 'Item mágico', [['', 'Não'], ['menor', 'Menor (+10 RD e PV)'], ['medio', 'Médio (+20)'], ['maior', 'Maior (+40)']])}${checkField('moving', 'Em movimento (+5 na Defesa)')}`, 'Criar ficha');
  return data ? createObject(data.id, data) : null;
}

/** Mestre: cria a ficha do objeto e põe o token no centro da vista. Devolve o ator. */
export async function createObject(id, opts = {}) {
  requireGM();
  const s = objectStats(id, opts);
  if (!s) throw new Error(`Objeto desconhecido. Use ${Object.keys(OBJECTS).join(', ')}.`);
  const actor = await Actor.create({
    name: s.label, type: 'npc', img: 'icons/svg/door-closed.svg', prototypeToken: { name: s.label, actorLink: false, displayBars: 30, bar1: { attribute: 'attributes.pv' }, texture: { src: 'icons/svg/door-closed.svg' } },
    system: { attributes: { pv: { value: s.pv, max: s.pv }, defesa: { base: s.def } }, tracos: { resistencias: { dano: { base: s.rd } } }, detalhes: { biography: { value: '<p>Objeto (JdA p. 239): imune a condições e a efeitos que exigem Fortitude. Sem dano de veneno, psíquico ou mental.</p>' } } },
    flags: { [MODULE_ID]: { objeto: id } }
  });
  // O sistema soma 10 à Defesa base em algumas fichas: acerta pelo valor que saiu.
  const off = s.def - (Number(actor.system?.attributes?.defesa?.value) || 0);
  if (off) await actor.update({ 'system.attributes.defesa.base': (Number(actor.system.attributes.defesa.base) || 0) + off });
  const view = globalThis.canvas?.scene, at = globalThis.canvas?.stage?.pivot;
  if (view && at) await view.createEmbeddedDocuments('Token', [(await actor.getTokenDocument({ x: Math.round(at.x), y: Math.round(at.y) })).toObject()]).catch(log);
  await postCard(null, { whisper: 'gm', tool: 'mestre', title: s.label, rows: [['Defesa', String(s.def)], ['RD', String(s.rd)], ['PV', String(s.pv)]], note: 'Ficha criada nos Atores. O ataque e o dano no token já contam a RD. (JdA p. 239)' });
  return actor;
}

/* ---------- velhice ---------- */

/** Complicações de idade da ficha: as do Toolkit (subtipo Idade) e as da Biblioteca soltas à mão, que vêm sem subtipo. */
const ageItems = actor => [...actor.items].filter(i => i.type === 'poder' && i.system?.tipo === 'complicacao' && (i.system?.subtipo === 'Idade' || AGE_COMPLICATIONS.some(c => c.name === i.name)));
/** Faixa para a rolagem: a do item de idade de Heróis de Arton ou, sem ele, pela quantidade de complicações. */
const ageBand = actor => {
  const bands = [...actor.items].map(ageOfItem).filter(a => a?.rule === 'herois').map(a => a.band);
  return bands.length ? bands.find(b => ['velho', 'anciao'].includes(b)) ?? '' : ageFrom(ageItems(actor).length);
};

async function askAge(uuids) {
  const actors = await actorsOf(uuids);
  const data = await askForm('Morte por velhice', `${actors.map((a, i) => selectField(`a${i}`, a.name, [['', 'Mais novo: não rola'], ['velho', 'Velho (morre com 1)'], ['anciao', 'Ancião (morre com 1 a 3)']], ageBand(a))).join('')}${note('No início de cada aventura, um d20. Quem tira o número recebe mais uma complicação de idade nesta aventura e morre no fim dela (Heróis de Arton p. 291).')}`, 'Rolar');
  return data ? rollAge(actors.map((a, i) => ({ actor: a, band: data[`a${i}`] })).filter(x => x.band)) : null;
}

/** Mestre: rola a velhice. `list`: [{ actor, band: 'velho' | 'anciao' }]. Devolve os que morrem no fim da aventura. */
export async function rollAge(list) {
  requireGM();
  const dying = [], rows = [];
  for (const { actor, band } of list) {
    const d20 = await die('1d20'), dies = dyingOfAge(band, d20);
    rows.push([actor.name, `${d20}: ${dies ? 'última aventura' : 'segue firme'}`]);
    if (!dies) continue;
    const known = new Set(ageItems(actor).map(i => i.name)), pool = AGE_COMPLICATIONS.filter(c => !known.has(c.name));
    const pick = pool[Math.max(0, (await die(`1d${Math.max(1, pool.length)}`)) - 1)];
    if (pick) await actor.createEmbeddedDocuments('Item', [await ageComplicationData(pick.name)]);
    await actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Última aventura', img: 'icons/svg/tombstone.svg', description: `<p>A velhice chegou: complicação a mais (${escapeHtml(pick?.name ?? 'à escolha do mestre')}) e a morte no fim desta aventura (Heróis de Arton p. 291).</p>`, changes: [], flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [ADVENTURE_EFFECT]: true } } }]);
    dying.push({ actor, pick: pick?.name ?? '' });
  }
  if (rows.length) await postCard(null, { whisper: 'gm', tool: 'mestre', tone: dying.length ? 'error' : 'info', title: 'Morte por velhice', rows, note: dying.map(d => `${d.actor.name} recebeu ${d.pick || 'uma complicação'} e morre no fim da aventura.`).join(' ') });
  return dying;
}

/* ---------- barril gigante ---------- */

async function askBarrel(uuids) {
  const data = await askForm('Barril Gigante', `${selectField('id', 'Bebida', Object.entries(BARREL).map(([k, b]) => [k, `${b.label}: ${b.text}`]))}${numberField('cd', 'CD de Fortitude', 24, { min: 1, hint: 'A da ficha do gigante.' })}${note('Dilínio, rum e vinho valem para os marcados que bebem; as outras, para os marcados que são atingidos. Um barril achado no tesouro ocupa 5 espaços e tem 1d4+1 cargas.')}`, 'Usar');
  return data ? useBarrel(uuids, data.id, data.cd) : null;
}

/** Mestre: usa uma dose nos marcados. */
export async function useBarrel(uuids, id, cd = 24) {
  requireGM();
  const b = BARREL[id];
  if (!b) throw new Error(`Bebida desconhecida. Use ${Object.keys(BARREL).join(', ')}.`);
  const rows = [];
  for (const actor of await actorsOf(uuids)) {
    const save = b.area ? await fort(actor, cd, `Barril Gigante: ${b.label}`) : null, ok = !!save?.success;
    if (b.changes) await applyTimedEffect(actor, { name: b.label, img: 'icons/svg/tankard.svg', description: `<p>${b.text}</p>`, changes: b.changes.map(([key, v]) => ({ key, mode: 2, value: String(v) })) }, 'cena');
    if (id === 'aguardente') await applyCondition(actor, 'enjoado', { duracao: ok ? '1 rodada' : 'cena' });
    if (id === 'hidromel' && !ok) await applyCondition(actor, 'confuso', { duracao: `${await die('1d2')} rodadas` });
    if (id === 'sidra') {
      const { applyBatch } = await import('./mestre-actions.js');
      await applyBatch([actor.uuid], { modo: ok ? 'metade' : 'dano', valor: '1d8+15', tipo: 'impacto' });
      if (!ok && usesLeft(actor, 'barrilSidra')) { await spendActorUse(actor, 'barrilSidra'); await applyCondition(actor, 'atordoado', { duracao: '1 rodada' }); }
    }
    rows.push([actor.name, save ? (ok ? 'resistiu' : 'falhou') : 'bebeu']);
  }
  await postCard(null, { tool: 'mestre', title: `Barril Gigante de ${b.label}`, rows, note: `${b.text} (Deuses de Arton p. 312)` });
  return rows;
}

/* ---------- vilão modular ---------- */

/** O chefe modular não perde PV enquanto houver parte de pé, no combate em curso. */
const shields = (actor, change) => {
  const pv = foundry.utils.getProperty(change, 'system.attributes.pv.value');
  if (pv === undefined || !(Number(pv) < Number(actor?.system?.attributes?.pv?.value))) return [];
  const mine = actor?.flags?.[MODULE_ID]?.chefe;
  if (mine?.arquetipo !== 'modular') return [];
  const combat = [...(game.combats ?? [])].find(c => c.started && [...c.combatants].some(x => x.actor?.uuid === actor.uuid));
  if (!combat) return [];
  const base = actor.token?.actorId ?? actor.id;
  return [...combat.combatants].map(c => c.actor).filter(a => { const p = a?.flags?.[MODULE_ID]?.parte; return p && [actor.id, base].includes(p.chefe) && Number(a.system?.attributes?.pv?.value) > 0; });
};
function holdBoss(actor, change, options) {
  if (options?.t20tkUndo || options?.t20tkForcar) return;
  const left = shields(actor, change);
  if (!left.length) return;
  delete change.system.attributes.pv.value;
  for (const k of Object.keys(change.system.attributes.pv)) if (k === 'temp') delete change.system.attributes.pv[k];
  ui.notifications?.warn?.(`${actor.name} não pode ser afetado: faltam ${new Set(left.map(a => a.name)).size} parte(s) (${[...new Set(left.map(a => a.name))].join(', ')}).`);
}

export function installCenario() {
  registerTool({ id: 'clima', group: 'Cenário', label: 'Clima da cena', hint: 'Chuva, granizo, raios e furacão, com o dano por rodada.', book: 'JdA p. 267', run: askWeather });
  registerTool({ id: 'viagem', group: 'Cenário', label: 'Tabela de viagem', hint: 'Horas e dias de estrada pelo deslocamento do grupo.', book: 'JdA p. 270', run: askTravel });
  registerTool({ id: 'objeto', group: 'Cenário', label: 'Porta, parede ou objeto', hint: 'Cria a ficha com Defesa, RD e PV para o grupo quebrar.', book: 'JdA p. 239', run: askObject });
  registerTool({ id: 'velhice', group: 'Personagens', label: 'Morte por velhice', hint: 'O d20 dos mais velhos no começo de cada aventura.', book: 'Heróis de Arton p. 291', needs: 1, run: askAge });
  registerTool({ id: 'barril', group: 'Ameaças', label: 'Barril Gigante', hint: 'Uma dose da bebida do gigante para os marcados.', book: 'Deuses de Arton p. 312', needs: 1, run: askBarrel });
  Hooks.on(hookName('roundStart'), p => { weatherRound(p).catch(log); });
  Hooks.on('createToken', token => { const w = weatherOf(token.parent); if (w && isActiveGM()) dressActor(token.actor, w.id).catch(log); });
  Hooks.on('deleteToken', token => {
    const actor = token.actor;
    if (!isActiveGM() || !token.actorLink || !weatherOf(token.parent) || [...token.parent.tokens].some(t => t.id !== token.id && t.actorId === token.actorId)) return;
    dressActor(actor, '').catch(log);
  });
  Hooks.on('preUpdateActor', (actor, change, options) => { try { holdBoss(actor, change, options); } catch (error) { log(error); } });
  Hooks.on('preUpdateActorDelta', (delta, change, options) => { try { holdBoss(delta?.parent?.actor, change, options); } catch (error) { log(error); } });
}
