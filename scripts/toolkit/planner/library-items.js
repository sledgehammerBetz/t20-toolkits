/**
 * Idade e escolha de atributo pelos itens da Biblioteca de Arton (2.5.0 ou mais nova).
 *
 * Com o item no mundo, o bônus vem do efeito dele e não da base da ficha; sem o item (Biblioteca desligada ou antiga,
 * em que os efeitos não contavam nos PV e PM), o Toolkit soma na base, como sempre fez. Nunca os dois ao mesmo tempo.
 *
 * `flags.t20-toolkit.creationRules.ageItem` diz que a idade da ficha está num item. Fichas criadas antes não têm a marca:
 * quando recebem um item de idade, a idade sai da base (`installAgeItems`).
 */
import { MODULE_ID } from '../../constants.js';
import { fold } from '../core/t20.js';
import { supplementPack } from '../core/supplements.js';
import { AGE_COMPLICATIONS, ageComplicationItem, ageEffects } from '../core/table-rules.js';
import { ATTRS, ATTR_LABELS } from './creation-rules.js';

const AGE_PACK = Object.freeze({ jda: 'livro-basico', herois: 'herois-de-arton' });
/** Ids dos itens de idade, por regra e faixa. A faixa jovem não tem item. */
export const AGE_ITEMS = Object.freeze({
  jda: Object.freeze({ maduro: 'Fxsjtvq4Yj9Pt0KI', velho: '4SPpYhdyKxt7wrJn' }),
  herois: Object.freeze({ crianca: '2TR8rSVFPIaA1Bh9', adolescente: 'Wu0RKsFWDlx4vRvP', adulto: 'Sm89gLHJXCONDrYb', maduro: 'wtjvYTrmF0tz7108', velho: 'LmMKYnD0VMfP7oFq', anciao: 'd1hOEFF6C01Ngdys' })
});

/* ---------- leitura dos itens (funções puras) ---------- */

const VALUE_KEY = /^system\.atributos\.(for|des|con|int|sab|car)\.value$/;

/** Soma dos efeitos ligados em `.value`, a única chave que conta nos PV e PM: { atributo: n }, sem zeros. */
export function valueBonus(data) {
  const out = {};
  for (const e of data?.effects ?? []) {
    if (e.disabled || e.transfer === false) continue;
    for (const c of e.changes ?? []) {
      const a = String(c.key ?? '').match(VALUE_KEY)?.[1];
      if (a && Number(c.mode) === 2) out[a] = (out[a] ?? 0) + (Number(c.value) || 0);
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

const sameAttrs = (a, b) => ATTRS.every(k => (Number(a?.[k]) || 0) === (Number(b?.[k]) || 0));

/** O item é mesmo o da faixa: o nome começa com ela ("Velho (60–79 anos)") e o efeito dá os atributos da regra. */
export const ageItemMatches = (data, rule, band) => fold(data?.name).split(' ')[0] === band && sameAttrs(valueBonus(data), ageEffects(rule, band).attrs);

/** Regra e faixa de um item de idade da ficha: { rule, band } ou null. */
export function ageOfItem(item) {
  if (item?.type !== 'poder' || item.system?.tipo !== 'geral' || fold(item.system?.subtipo) !== 'idade') return null;
  const id = String(item._stats?.compendiumSource ?? '').split('.').pop();
  for (const [rule, bands] of Object.entries(AGE_ITEMS)) for (const [band, x] of Object.entries(bands)) {
    if (id === x && ageItemMatches(item, rule, band)) return { rule, band };
  }
  return null;
}

/** Aspirante a herói com o atributo escolhido: só o efeito dele, ligado, e o atributo no nome (como a Biblioteca faz). Null se o item não tem esse efeito. */
export function withAttribute(data, attr) {
  const effect = (data?.effects ?? []).find(e => e.transfer !== false && sameAttrs(valueBonus({ effects: [{ ...e, disabled: false }] }), { [attr]: 1 }));
  if (!effect) return null;
  const name = `${data.name} (${ATTR_LABELS[attr]})`;
  return { ...data, name, effects: [{ ...effect, name, disabled: false }] };
}

const SMALLER = Object.freeze({ gra: 'med', med: 'peq', peq: 'min' });
/** Tamanho Menor (Criança): o efeito do item que deixa a ficha uma categoria menor, ou null. */
export function smallerSizeEffect(effects, size) {
  const next = SMALLER[size];
  return next ? [...(effects ?? [])].find(e => (e.changes ?? []).some(c => c.key === 'system.tracos.tamanho' && c.value === next)) ?? null : null;
}

/* ---------- compêndios ---------- */

async function libraryData(packName, id) {
  try {
    const doc = await supplementPack(packName)?.getDocument(id);
    return doc ? game.items.fromCompendium(doc) : null;
  } catch { return null; }
}

/** Dados do item da faixa etária, ou null quando não há um que sirva. */
export async function ageItemData(rule, band) {
  const id = AGE_ITEMS[rule]?.[band];
  const data = id ? await libraryData(AGE_PACK[rule], id) : null;
  return data && ageItemMatches(data, rule, band) ? data : null;
}

/** Complicação de idade: a da Biblioteca, com os efeitos prontos, ou a do Toolkit, só com o texto. */
export async function ageComplicationData(name) {
  const id = AGE_COMPLICATIONS.find(c => c.name === name)?.id;
  const data = id ? await libraryData(AGE_PACK.herois, id) : null;
  if (!data || fold(data.name) !== fold(name)) return ageComplicationItem(name);
  data.system.subtipo = 'Idade'; // o item vem sem subtipo; é por ele que a ficha reconhece a complicação de idade
  return data;
}

/** Aspirante a herói (ou outra origem de atributo) já com o atributo, ou null. */
export async function originAttrData(uuid, attr) {
  const doc = await fromUuid(uuid).catch(() => null);
  return doc ? withAttribute(game.items.fromCompendium(doc), attr) : null;
}

/**
 * Liga o Tamanho Menor da Criança conforme o tamanho que a raça deu à ficha. O Tormenta20 usa a transferência antiga: os
 * efeitos do item são copiados para o ator logo depois, sem o create esperar, e é a cópia que vale.
 */
export async function applySmallerSize(actor, item, { tries = 30, pause = 100 } = {}) {
  if (!item || ![...item.effects].some(e => (e.changes ?? []).some(c => c.key === 'system.tracos.tamanho'))) return;
  const copies = () => [...actor.effects].filter(e => e.origin === item.uuid);
  if (globalThis.CONFIG?.ActiveEffect?.legacyTransferral) for (let i = 0; i < tries && !copies().length; i++) await new Promise(r => { setTimeout(r, pause); });
  const size = actor.system?.tracos?.tamanho;
  for (const e of [smallerSizeEffect(item.effects, size), smallerSizeEffect(copies(), size)]) {
    // Prioridade acima da padrão: o tamanho da raça também é um efeito que substitui.
    if (e) await e.update({ disabled: false, changes: e.changes.map(c => ({ ...c, priority: 60 })) });
  }
}

/* ---------- fichas já criadas ---------- */

/**
 * O que muda na ficha que recebeu o item de idade `age` ({ rule, band }): a idade que o Toolkit somou na base sai, porque
 * agora vem do item. Null se a criação da ficha não usou regra de idade.
 */
export function ageMovePatch(actor, age) {
  const rules = actor?.flags?.[MODULE_ID]?.creationRules;
  if (!rules?.age || !AGE_PACK[rules.ageRule]) return null;
  const path = `flags.${MODULE_ID}.creationRules`;
  const update = {
    [`${path}.ageRule`]: age.rule, [`${path}.age`]: age.band, [`${path}.ageItem`]: true,
    [`${path}.noPhysicalIncrease`]: !!ageEffects(age.rule, age.band).noPhysicalIncrease
  };
  const old = rules.ageItem ? {} : ageEffects(rules.ageRule, rules.age).attrs;
  const moved = ATTRS.filter(a => old[a]);
  for (const a of moved) update[`system.atributos.${a}.base`] = (Number((actor._source ?? actor).system?.atributos?.[a]?.base) || 0) - old[a];
  return { update, moved: moved.length > 0 };
}

const ORIGIN_NAME = 'aspirante a heroi';

async function onCreateItem(item, options, userId) {
  const actor = item?.parent;
  if (userId !== game.user?.id || actor?.documentName !== 'Actor' || item.type !== 'poder' || item.flags?.[MODULE_ID]?.plannerLevel) return;
  const age = ageOfItem(item);
  if (age) {
    const patch = ageMovePatch(actor, age);
    if (!patch) return;
    await actor.update(patch.update);
    if (patch.moved) ui.notifications.info(`${actor.name}: os modificadores da idade saíram da base da ficha, porque agora vêm do item ${item.name}.`);
    return;
  }
  // Fichas antigas: o +1 do Aspirante está na base e o item da criação ficou sem atributo no nome. Não dá para saber em qual foi.
  if (fold(item.name).startsWith(`${ORIGIN_NAME} (`)
    && actor.items.some(i => i.type === 'poder' && fold(i.name) === ORIGIN_NAME && Number(i.flags?.[MODULE_ID]?.plannerLevel) === 1)) {
    ui.notifications.warn(`${actor.name} já tem o +1 de Aspirante a herói na base, desde a criação. Tire o +1 da base ou apague o item novo.`, { permanent: true });
  }
}

export function installAgeItems() {
  Hooks.on('createItem', (item, options, userId) => { onCreateItem(item, options, userId).catch(error => console.error('[T20 Toolkit] Item de idade:', error)); });
}
