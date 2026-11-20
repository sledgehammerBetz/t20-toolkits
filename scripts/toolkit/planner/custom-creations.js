/**
 * Criações próprias na criação de personagem (como a "Sua Própria Origem", JdA p. 95): raça, divindade,
 * poderes e itens inventados pelo jogador e combinados com o mestre.
 *
 * Ficam na flag da criação:
 * - `customRace`  { name, size, text, attrs: {for: n…}, abilities: { 0: {name, text} … } }
 * - `customGod`   { name, text, symbol, energy }
 * - `customComplication` { name, text, scope: 'geral' | 'classe' }
 * - `customPowers` { <id>: { name, tipo, subtipo, text, prereq } }
 * - `customItems`  { <id>: { name, type, price, text } }
 *
 * Viram registros do índice (uuid "@custom:…") somados por `withCustomCreations`: assim as listas, os
 * pré-requisitos, os efeitos e o resumo tratam tudo como se viesse do compêndio. Ao criar a ficha, os dados
 * do item saem de `customItemData`.
 */
import { fold } from '../core/t20.js';

export const CUSTOM_PREFIX = '@custom:';
export const CUSTOM_RACE = '@custom:race';
export const CUSTOM_GOD = '@custom:god';
export const CUSTOM_COMPLICATION = '@custom:complication';
export const CUSTOM_SOURCE = 'Criação própria';
export const isCustom = u => String(u ?? '').startsWith(CUSTOM_PREFIX);
export const customPowerUuid = id => `${CUSTOM_PREFIX}power:${id}`;
export const customItemUuid = id => `${CUSTOM_PREFIX}item:${id}`;
const raceAbilityUuid = i => `${CUSTOM_PREFIX}raceability:${i}`;

const ATTRS = ['for', 'des', 'con', 'int', 'sab', 'car'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const html = (text, prereq = '') => `${String(text ?? '').split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')}${prereq ? `<p><b>Pré-requisito:</b> ${esc(prereq)}.</p>` : ''}`;

export const CUSTOM_POWER_TYPES = Object.freeze([
  { value: 'geral:combate', label: 'Geral · Combate' }, { value: 'geral:destino', label: 'Geral · Destino' },
  { value: 'geral:magia', label: 'Geral · Magia' }, { value: 'geral:tormenta', label: 'Geral · Tormenta' },
  { value: 'origem:', label: 'Poder de origem' }, { value: 'concedido:', label: 'Poder concedido' }
]);
export const CUSTOM_ITEM_TYPES = Object.freeze({ arma: 'Arma', equipamento: 'Equipamento ou armadura', consumivel: 'Consumível' });

/** Próximo id livre num mapa { id: … }. */
export const nextId = map => String(Object.keys(map ?? {}).map(Number).filter(Number.isFinite).reduce((m, n) => Math.max(m, n + 1), 0));

/** Habilidades da raça própria que têm nome. */
export const raceAbilities = c => Object.entries(c?.abilities ?? {}).filter(([, a]) => a?.name?.trim()).map(([i, a]) => ({ i, ...a }));

function powerRecord(uuid, { name, tipo, subtipo = '', text = '', prereq = '' }) {
  const n = String(name ?? '').trim() || 'Poder próprio';
  return Object.freeze({ uuid, name: n, key: fold(n), img: 'icons/svg/book.svg', packLabel: CUSTOM_SOURCE, tipo, subtipo: fold(subtipo), description: html(text, prereq), custom: true });
}

/** Registros do índice para tudo o que o jogador criou. */
export function customRecords(cr) {
  const powers = [];
  for (const [id, p] of Object.entries(cr?.customPowers ?? {})) {
    if (!p) continue;
    const [tipo, subtipo] = String(p.kind || 'geral:combate').split(':');
    powers.push(powerRecord(customPowerUuid(id), { name: p.name, tipo, subtipo, text: p.text, prereq: p.prereq }));
  }
  if (cr?.complication === CUSTOM_COMPLICATION) {
    const c = cr.customComplication ?? {};
    powers.push(powerRecord(CUSTOM_COMPLICATION, { name: String(c.name ?? '').trim() || 'Complicação própria', tipo: 'complicacao', text: c.text }));
  }
  let race = null;
  if (cr?.race === CUSTOM_RACE) {
    const c = cr.customRace ?? {};
    const n = String(c.name ?? '').trim() || 'Raça própria';
    const abil = raceAbilities(c).map(a => powerRecord(raceAbilityUuid(a.i), { name: a.name, tipo: 'racial', subtipo: n, text: a.text }));
    powers.push(...abil);
    race = Object.freeze({
      uuid: CUSTOM_RACE, name: n, key: fold(n), img: 'icons/svg/mystery-man.svg', packLabel: CUSTOM_SOURCE,
      atributos: Object.fromEntries(ATTRS.map(a => [a, Number(c.attrs?.[a]) || 0])), dynamic: [], dynamicText: '', core: false,
      grants: abil.map(p => p.uuid), custom: true, size: c.size || 'medio', text: c.text ?? ''
    });
  }
  const gear = Object.entries(cr?.customItems ?? {}).filter(([, g]) => g).map(([id, g]) => {
    const n = String(g.name ?? '').trim() || 'Item próprio';
    return Object.freeze({ uuid: customItemUuid(id), name: n, key: fold(n), img: 'icons/svg/item-bag.svg', packLabel: CUSTOM_SOURCE, pack: 'custom', core: false,
      type: CUSTOM_ITEM_TYPES[g.type] ? g.type : 'equipamento', prof: null, proposito: null, price: Math.max(0, Number(g.price) || 0), qty: 1, text: g.text ?? '', custom: true });
  });
  return { powers, race, gear };
}

const cache = new WeakMap(); // índice base → { key, index }

/** Índice da criação com as criações próprias somadas (o índice base fica intacto). */
export function withCustomCreations(base, cr) {
  if (!base) return base;
  const key = JSON.stringify([cr?.race === CUSTOM_RACE ? cr.customRace ?? {} : null, cr?.complication === CUSTOM_COMPLICATION ? cr.customComplication ?? {} : null, cr?.customPowers ?? {}, cr?.customItems ?? {}]);
  const hit = cache.get(base);
  if (hit?.key === key) return hit.index;
  const { powers, race, gear } = customRecords(cr);
  const index = (!powers.length && !race && !gear.length) ? base : Object.freeze({
    ...base,
    powers: Object.freeze([...base.powers, ...powers]),
    powerByUuid: new Map([...base.powerByUuid, ...powers.map(p => [p.uuid, p])]),
    races: Object.freeze(race ? [...base.races, race] : base.races),
    gear: Object.freeze([...(base.gear ?? []), ...gear])
  });
  cache.set(base, { key, index });
  return index;
}

/** Nome da divindade para mostrar e gravar (a própria vira o nome escolhido). */
export const godName = cr => (cr?.god === CUSTOM_GOD ? (String(cr.customGod?.name ?? '').trim() || 'Divindade própria') : cr?.god ?? '');

/** Dados de item para criar na ficha a partir de um registro próprio (poder ou item). */
export function customItemData(rec) {
  if (!rec?.custom) return null;
  const flags = { 't20-toolkit': { custom: true } };
  if (rec.tipo) return { name: rec.name, type: 'poder', img: rec.img, flags, system: { tipo: rec.tipo, subtipo: rec.subtipo, description: { value: rec.description } } };
  return { name: rec.name, type: rec.type, img: rec.img, flags, system: { preco: rec.price, qtd: 1, description: { value: html(rec.text) } } };
}

/** Item de raça para a ficha. */
export function customRaceData(race, attrs) {
  return { name: race.name, type: 'race', img: race.img, flags: { 't20-toolkit': { custom: true } },
    system: { atributos: attrs, atributosDinamicos: { value: [] }, description: { value: html(race.text) } } };
}

/** O que falta nas criações próprias em uso: [{ step, text }]. */
export function customIssues(cr, used = new Set()) {
  const out = [];
  if (cr?.race === CUSTOM_RACE) {
    const c = cr.customRace ?? {};
    if (!String(c.name ?? '').trim()) out.push({ step: 'race', text: 'nome da raça própria' });
    if (!raceAbilities(c).length) out.push({ step: 'race', text: 'ao menos uma habilidade da raça própria' });
  }
  if (cr?.god === CUSTOM_GOD && !String(cr.customGod?.name ?? '').trim()) out.push({ step: 'god', text: 'nome da divindade própria' });
  if (cr?.complication === CUSTOM_COMPLICATION) {
    const c = cr.customComplication ?? {};
    if (!String(c.name ?? '').trim() || !String(c.text ?? '').trim()) out.push({ step: 'complication', text: 'nome e efeito da complicação própria' });
  }
  for (const [id, p] of Object.entries(cr?.customPowers ?? {})) {
    if (!p || !used.has(customPowerUuid(id))) continue;
    if (!String(p.name ?? '').trim() || !String(p.text ?? '').trim()) out.push({ step: p.step || 'summary', text: `nome e texto do poder próprio${p.name ? ` ${p.name}` : ''}` });
  }
  return out;
}
