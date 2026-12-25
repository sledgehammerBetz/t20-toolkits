/**
 * NPCs de outras raças (Guia de NPCs, p. 67–68): cópia de uma ameaça com a raça trocada, pelo menu do diretório de
 * atores, pela janela Encontros ou pela API. A conta é feita numa ficha só em memória; a original não muda.
 */
import { MODULE_ID } from '../../constants.js';
import { fold, escapeHtml, spellCircle } from '../core/t20.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { RACE_TEMPLATES, raceTemplate, raceOfSheet, racePlan, raceMovement, raceSenses, addFlat, axeDamage } from './raca-rules.js';

const PAGE = 'Guia de NPCs, p. 67–68';
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const meters = v => num(v && typeof v === 'object' ? v.base : v);
const getP = (o, k) => foundry.utils.getProperty(o, k);
const setP = (o, k, v) => foundry.utils.setProperty(o, k, v);
const signed = n => (n > 0 ? `+${n}` : String(n));
const isMelee = i => i.type === 'arma' && (i.system?.rolls ?? []).some(r => r.type === 'ataque' && r.parts?.[1]?.[0] === 'luta');
const isNatural = i => i.system?.proficiencia === 'natural';

/** Só humanoides (e os suraggel, espíritos) trocam de raça. */
export const canChangeRace = tipo => ['', 'hum', 'esp'].includes(String(tipo ?? ''));

/** Entradas de um compêndio do sistema, com os campos pedidos. */
async function packIndex(id, fields = []) {
  const pack = game.packs.get(`tormenta20.${id}`);
  return pack ? [...await pack.getIndex({ fields })] : [];
}
async function packItem(id, name) {
  const entry = (await packIndex(id)).find(e => fold(e.name) === fold(name));
  if (!entry) return null;
  const data = game.items.fromCompendium(await game.packs.get(`tormenta20.${id}`).getDocument(entry._id));
  delete data._id;
  return data;
}

/** Magia da raça na ficha: sem PM para quem não tem PM, com o limite escrito na descrição. */
async function raceSpell(name, { perScene, hasPm }) {
  const data = await packItem('magias', name);
  if (!data) return null;
  const note = perScene ? 'Uma vez por cena (ajuste de raça).' : 'Magia da raça.';
  setP(data, 'system.description.value', `<p><b>${note}</b> ${PAGE}.</p>${getP(data, 'system.description.value') ?? ''}`);
  if (!hasPm) setP(data, 'system.ativacao.custo', 0);
  return data;
}

/** Listas de escolha da raça: [{ value, label, group }]. */
export async function raceChoices(id) {
  const r = raceTemplate(id);
  if (r?.choice === 'magia') return r.options.map(n => ({ value: `magia:${n}`, label: n }));
  if (r?.choice === 'magia1') {
    return (await packIndex('magias', ['system.circulo'])).filter(e => spellCircle(e) === 1)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(e => ({ value: `magia:${e.name}`, label: e.name }));
  }
  if (r?.choice === 'lefou') {
    const skills = Object.entries(CONFIG.T20?.pericias ?? {}).filter(([k]) => k !== 'ofic').map(([k, v]) => ({ value: `pericia:${k}`, label: `+2 em ${v?.label ?? v}`, group: 'Perícia' }));
    const powers = (await packIndex('poderes', ['system.subtipo', 'system.tipo'])).filter(e => fold(e.system?.subtipo) === 'tormenta' && e.system?.tipo === 'geral')
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(e => ({ value: `poder:${e.name}`, label: e.name, group: 'Poder da Tormenta' }));
    return [...skills, ...powers];
  }
  return [];
}

/** Escolhas aceitas na API: "Sono", "perc" ou o valor completo ("magia:Sono"). */
async function resolveChoice(id, choice) {
  const list = await raceChoices(id);
  if (!list.length) return null;
  const key = fold(choice);
  const hit = key && list.find(c => fold(c.value) === key || fold(c.value.split(':')[1]) === key || fold(c.label) === key);
  if (!hit) throw new Error(`${raceTemplate(id).name} precisa de uma escolha válida${choice ? ` ("${choice}" não serve)` : ''}.`);
  const [kind, value] = [hit.value.slice(0, hit.value.indexOf(':')), hit.value.slice(hit.value.indexOf(':') + 1)];
  return { kind, value, label: hit.label };
}

/** Tira o que a raça antiga pôs: armas naturais, poderes e magias com o mesmo nome. */
function withoutOldRace(items, plan) {
  const gone = new Set([...(plan.from.weapons ?? []), ...(plan.from.items ?? [])].map(x => fold(x.name)));
  return items.filter(i => !gone.has(fold(i.name)) && !i.flags?.[MODULE_ID]?.raca);
}

/** Dano fixo das armas corpo a corpo (quem usa @for já muda com a Força) e troca pelo machado anão. */
function changeWeapons(items, plan, axe) {
  let swapped = '';
  const forDelta = num(plan.atr.for);
  const next = items.map(i => {
    if (!isMelee(i)) return i;
    const useAxe = plan.to.axe && !isNatural(i) && !swapped;
    const rolls = i.system.rolls.map(r => {
      const parts = r.parts.map(p => [...p]);
      if (r.type === 'ataque' && useAxe) parts[2] = [String(num(parts[2]?.[0]) + 1), ...(parts[2]?.slice(1) ?? ['', ''])];
      if (r.type === 'dano' && parts[0]?.[0]) {
        const add = plan.melee - (parts.some(p => /@for\b/.test(String(p[0]))) ? forDelta : 0);
        parts[0][0] = addFlat(parts[0][0], add);
        if (useAxe) { parts[0][0] = axeDamage(parts[0][0]); parts[0][1] = 'corte'; }
      }
      return { ...r, parts };
    });
    if (!useAxe) return { ...i, system: { ...i.system, rolls } };
    swapped = i.name;
    const s = axe?.system ?? {};
    return {
      ...i, name: 'Machado anão', img: axe?.img ?? i.img,
      system: { ...i.system, rolls, criticoM: 20, criticoX: 3, alcance: '', proposito: 'corpo-a-corpo',
        ...(axe ? { description: s.description, propriedades: s.propriedades, proficiencia: s.proficiencia, empunhadura: s.empunhadura, peso: s.peso, espacos: s.espacos, preco: s.preco } : {}) }
    };
  });
  return { items: next, swapped };
}

/** Valores preparados que o livro ajusta. */
const totals = actor => ({
  def: num(actor.system.attributes?.defesa?.value),
  skills: Object.fromEntries(Object.entries(actor.system.pericias ?? {}).map(([k, v]) => [k, num(v?.value)]))
});

/**
 * Dados da ficha com a raça trocada. `doc` é a ficha preparada (mundo ou compêndio).
 * @returns {{ data: object, plan: object, notes: string[] }}
 */
export async function raceData(doc, { id, fromId = null, choice = '' } = {}) {
  if (doc?.type !== 'npc') throw new Error('Só ameaças (NPC) trocam de raça por aqui.');
  const s = doc.system;
  if (!canChangeRace(s.detalhes?.tipo)) throw new Error(`${doc.name} não é humanoide.`);
  const old = fromId === null ? raceOfSheet(s.detalhes?.raca)?.id ?? '' : fromId;
  const plan = racePlan(id, { nd: s.attributes?.nd, fromId: old });
  if (!plan) throw new Error(`Raça "${id}" não está na lista (${PAGE}).`);
  if (plan.to.id === plan.from.id) throw new Error(`${doc.name} já é ${plan.to.name}.`);
  const pick = await resolveChoice(id, choice);
  const before = totals(doc);
  const data = doc.pack ? game.actors.fromCompendium(doc) : doc.toObject();
  delete data._id;
  const notes = [];

  for (const [k, v] of Object.entries(plan.atr)) setP(data, `system.atributos.${k}.base`, num(getP(data, `system.atributos.${k}.base`)) + v);
  const pv = Math.max(1, num(s.attributes?.pv?.max) + plan.pv);
  setP(data, 'system.attributes.pv.max', pv);
  setP(data, 'system.attributes.pv.value', pv);
  const move = raceMovement(plan, Object.fromEntries(['walk', 'climb', 'swim'].map(k => [k, meters(s.attributes?.movement?.[k])])));
  for (const [k, v] of Object.entries(move)) setP(data, `system.attributes.movement.${k}.base`, v);
  setP(data, 'system.attributes.sentidos.value', raceSenses(plan, [...(s.attributes?.sentidos?.value ?? [])]));
  setP(data, 'system.detalhes.raca', plan.to.id === 'aggelus' || plan.to.id === 'sulfure' ? plan.to.id : plan.to.name.toLowerCase());
  if (plan.tipo) setP(data, 'system.detalhes.tipo', plan.tipo);
  if (plan.size) {
    setP(data, 'system.tracos.tamanho', plan.size);
    setP(data, 'prototypeToken.width', 1);
    setP(data, 'prototypeToken.height', 1);
  }

  const kept = withoutOldRace(data.items ?? [], plan);
  const { items, swapped } = changeWeapons(kept, plan, plan.to.axe ? await packItem('equipamentos', 'Machado anão') : null);
  if (swapped) notes.push(`${swapped} virou machado anão.`);
  else if (plan.to.axe) notes.push('Sem arma corpo a corpo para trocar pelo machado anão.');
  const extra = kept.find(i => isMelee(i) && !isNatural(i)) ?? kept.find(isMelee);
  const bonus = extra?.system.rolls.find(r => r.type === 'ataque')?.parts?.[2]?.[0];
  const added = [];
  for (const w of plan.to.weapons ?? []) {
    const item = await packItem(w.pack, w.name);
    if (!item) { notes.push(`${w.name} não está no compêndio: ponha à mão.`); continue; }
    const atk = item.system.rolls?.find(r => r.type === 'ataque');
    if (atk && atk.parts[1]?.[0] === 'luta' && num(bonus)) atk.parts[2] = [String(num(bonus)), '', ''];
    added.push(item);
  }
  for (const p of plan.to.items ?? []) added.push(await packItem(p.pack, p.name) ?? { name: p.name, type: 'poder', img: 'icons/svg/aura.svg', system: { tipo: 'racial', description: { value: `<p>${p.text}</p>` } } });
  const spells = [...(plan.to.spells ?? []), ...(pick?.kind === 'magia' ? [pick.value] : [])];
  for (const n of spells) {
    const spell = await raceSpell(n, { perScene: !!plan.to.perScene, hasPm: num(s.attributes?.pm?.max) > 0 });
    if (spell) added.push(spell);
    notes.push(spell ? `${n}${plan.to.perScene ? ' uma vez por cena' : ''}.` : `${n} não está no compêndio: ponha à mão.`);
  }
  if (pick?.kind === 'poder') { const p = await packItem('poderes', pick.value); if (p) added.push(p); }
  if (pick && pick.kind !== 'magia') notes.push(`${pick.label}.`);
  for (const i of added) setP(i, `flags.${MODULE_ID}.raca`, plan.to.id);
  data.items = [...items, ...added];
  data.name = `${doc.name} (${plan.to.name})`;
  setP(data, 'prototypeToken.name', data.name);
  setP(data, `flags.${MODULE_ID}.raca`, { id: plan.to.id, from: plan.from.id });

  // Leva Defesa e perícias ao valor do livro: o atributo novo já mexeu numa parte.
  const temp = new CONFIG.Actor.documentClass(foundry.utils.deepClone(data));
  const after = totals(temp);
  setP(data, 'system.attributes.defesa.base', num(getP(data, 'system.attributes.defesa.base')) + before.def + plan.def - after.def);
  const targets = { ...plan.skills };
  if (plan.melee) targets.luta = plan.melee;
  for (const [k, v] of Object.entries(targets)) {
    const miss = before.skills[k] + v - after.skills[k];
    if (miss) setP(data, `system.pericias.${k}.outros`, num(getP(data, `system.pericias.${k}.outros`)) + miss);
  }
  if (pick?.kind === 'pericia') setP(data, `system.pericias.${pick.value}.outros`, num(getP(data, `system.pericias.${pick.value}.outros`)) + 2);
  return { data, plan, notes };
}

/** Resumo de um registro para a janela: "Con +1, Des -1, Fort +1, 2 PV/ND". */
export function raceSummary(id) {
  const r = raceTemplate(id);
  if (!r) return '';
  const names = { for: 'For', des: 'Des', con: 'Con', int: 'Int', sab: 'Sab', car: 'Car', fort: 'Fort', refl: 'Ref', vont: 'Von', inic: 'Iniciativa', perc: 'Percepção' };
  return [
    ...Object.entries({ ...r.atr, ...r.skills }).map(([k, v]) => `${names[k]} ${signed(v)}`),
    r.def ? `Defesa ${signed(r.def)}` : '', r.pv ? `${signed(r.pv)} PV por ND` : '', r.size ? 'Pequeno' : '',
    r.walk ? `deslocamento ${r.walk}m` : '', r.walkAdd ? `deslocamento ${signed(r.walkAdd)}m` : '', r.climb ? 'escalada' : '', r.swim ? `natação ${r.swim}m` : '',
    r.melee ? `ataque e dano corpo a corpo ${signed(r.melee)}` : '', r.axe ? 'machado anão (+1 no ataque)' : '',
    ...(r.senses ?? []).map(x => (x === 'faro' ? 'faro' : 'visão no escuro')),
    ...(r.weapons ?? []).map(x => x.name.toLowerCase()), ...(r.items ?? []).map(x => x.name.replace(/ \(.*/, '')), ...(r.spells ?? [])
  ].filter(Boolean).join(', ');
}

/** Pergunta a raça e, quando ela pede, a escolha. Devolve { id, fromId, choice, name } ou null. */
export async function askRace({ name, raca } = {}) {
  const current = raceOfSheet(raca)?.id ?? '';
  const opts = (sel, skip) => RACE_TEMPLATES.filter(r => r.id !== skip).map(r => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${escapeHtml(r.name)}${skip === undefined || r.id === 'humano' ? '' : `: ${escapeHtml(raceSummary(r.id))}`}</option>`).join('');
  const first = await toolkitDialog().wait({
    window: { title: `Outra raça: ${name}`, icon: 'fa-solid fa-people-arrows' },
    content: `<p>Ajustes simples de raça do ${PAGE}. A ficha original não muda.</p>
      <div class="form-group"><label>Raça nova</label><select name="id">${opts(current === 'goblin' ? 'humano' : 'goblin', current || 'humano')}</select></div>
      <div class="form-group"><label>Raça atual da ficha</label><select name="fromId"><option value="">Outra (não tira nada)</option>${opts(current)}</select></div>
      <p class="hint">Os ajustes da raça atual saem antes de entrarem os da nova.</p>`,
    buttons: [
      { action: 'ok', label: 'Continuar', icon: 'fa-solid fa-check', default: true, callback: (event, button) => ({ id: button.form.elements.id.value, fromId: button.form.elements.fromId.value }) },
      { action: 'cancel', label: 'Cancelar' }
    ],
    rejectClose: false
  });
  if (!first || first === 'cancel') return null;
  const race = raceTemplate(first.id);
  const list = await raceChoices(first.id);
  if (!list.length) return { ...first, choice: '', name: race.name };
  const groups = [...new Set(list.map(c => c.group ?? ''))];
  const html = groups.map(g => {
    const o = list.filter(c => (c.group ?? '') === g).map(c => `<option value="${escapeHtml(c.value)}">${escapeHtml(c.label)}</option>`).join('');
    return g ? `<optgroup label="${escapeHtml(g)}">${o}</optgroup>` : o;
  }).join('');
  const second = await toolkitDialog().wait({
    window: { title: `${race.name}: ${name}`, icon: 'fa-solid fa-people-arrows' },
    content: `<div class="form-group"><label>${race.choice === 'lefou' ? 'Perícia ou poder' : race.perScene ? 'Magia (uma vez por cena)' : 'Magia'}</label><select name="choice">${html}</select></div>`,
    buttons: [
      { action: 'ok', label: 'Aplicar', icon: 'fa-solid fa-check', default: true, callback: (event, button) => ({ choice: button.form.elements.choice.value }) },
      { action: 'cancel', label: 'Cancelar' }
    ],
    rejectClose: false
  });
  if (!second || second === 'cancel') return null;
  return { ...first, ...second, name: race.name };
}

/** Cria a cópia no mundo (mesma pasta da original; ficha de compêndio vai para a raiz) e avisa o mestre. */
export async function makeRace(actor, raca) {
  if (!game.user?.isGM) throw new Error('Só o mestre troca a raça de uma ameaça.');
  const { data, plan, notes } = await raceData(actor, raca);
  if (actor.pack) data.folder = null;
  const made = await Actor.create(data);
  await postCard(null, {
    tool: 'encontros', tone: 'success', title: made.name, whisper: 'gm',
    rows: [['Raça', `${plan.from.name} → ${plan.to.name}`], ['PV', String(made.system.attributes.pv.max)], ['Defesa', String(made.system.attributes.defesa.value)]],
    note: `${raceSummary(plan.to.id) || 'Ajustes da raça antiga retirados'} (${PAGE}). ${notes.join(' ')}`.trim()
  });
  return made;
}

export async function promptRace(actor) {
  const raca = await askRace({ name: actor.name, raca: actor.system?.detalhes?.raca });
  if (!raca) return null;
  const made = await makeRace(actor, raca);
  made?.sheet?.render(true);
  return made;
}
