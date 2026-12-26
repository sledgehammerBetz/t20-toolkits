/**
 * Efeitos das melhorias, encantos e inovações que antes eram só lembrete (funções puras).
 *
 * - Do sistema: Anticriatura, Destruidora, Sagrada, Profana, Tumular, Assassina, Veloz, Poderoso, Escorregadio... viram
 *   opções na janela de uso (com o custo em PM) ou bônus na ficha.
 * - Da Biblioteca de Arton: os efeitos que o próprio item "(melhoria)", "(encanto)" ou "Inovação:" traz são copiados para
 *   o item melhorado. O que é da arma vale só no uso daquela arma; o resto vai para a ficha de quem a tem.
 * - Do sistema com erro: Discreto tirava 1 da carga máxima e dava +5 em toda Ladinagem; Delicada dava +1 na Defesa sem
 *   olhar a Destreza; Aprimorado dava +1 em todas as perícias.
 *
 * Cada efeito: { kind, name, changes, custo, on, onuse, transfer, flags, statuses, duration, description }.
 * `on`: já vem marcado (vale sempre). `kind`: chave estável, começa com um dos FX_PREFIXES.
 */
import { fold } from '../core/t20.js';

export const FX_PREFIXES = Object.freeze(['opcao-', 'enc-', 'mel-', 'bib-', 'ino-']);
export const isFxKind = k => typeof k === 'string' && FX_PREFIXES.some(p => k.startsWith(p));

const add = (key, value) => ({ key, value: String(value), mode: 2, priority: 0 });
const custom = (key, value) => ({ key, value: String(value), mode: 0, priority: 0 });
const use = (kind, name, changes, { custo = '', on = false, description = '', ...flags } = {}) => ({ kind, name, changes, custo, on, onuse: true, description, flags });

/* ---------- encantos do sistema ---------- */

/** Opções de arma. `ctx`: { furtivo: '2d6' (dano do Ataque Furtivo da ficha), ataqueExtra: bool }. */
export function weaponEnchantOptions(enchants = [], ctx = {}) {
  const has = k => enchants.includes(k), out = [];
  if (has('bane')) out.push(use('enc-bane', 'Anticriatura: +4d8 contra o tipo da arma (1 vez por rodada)', [add('dano', '4d8')], { custo: '2' }));
  if (has('destructive')) out.push(use('enc-destructive', 'Destruidora: +2 no ataque e +2d8 contra construto ou objeto', [add('ataque', 2), add('dano', '2d8')]));
  if (has('holy')) out.push(use('enc-holy', 'Sagrada: +2d8 contra criatura maligna ou devoto do Mal', [add('dano', '2d8')]));
  if (has('unholy')) out.push(use('enc-unholy', 'Profana: +2d8 contra criatura bondosa ou devoto do Bem', [add('dano', '2d8')]));
  if (has('sepulchral')) out.push(use('enc-sepulchral', 'Tumular: +1d8 de trevas a mais; você perde 1d8 PV (1 vez por rodada)', [add('dano', '1d8[trevas]')], { custo: '2' }));
  if (has('speed')) out.push(use('enc-speed', ctx.ataqueExtra ? 'Veloz: Ataque Extra custa −1 PM' : 'Veloz: Ataque Extra com esta arma', [], { custo: ctx.ataqueExtra ? '-1' : '2' }));
  if (has('assassin') && /d6/i.test(ctx.furtivo ?? '')) {
    const d8 = String(ctx.furtivo).replace(/d6/gi, 'd8');
    out.push(use('enc-assassin', 'Ataque Furtivo com Assassina (d8, no lugar do normal)', [add('dano', d8)]));
    out.push(use('enc-assassin-r1', 'Ataque Furtivo com Assassina (d8, rola de novo os 1)', [add('dano', `${d8}r1`)], { custo: '2' }));
  }
  return out;
}

/** Bônus de perícia de armadura e escudo que só valem em certos testes. */
export function armorEnchantOptions(enchants = []) {
  const out = [];
  if (enchants.includes('slick')) {
    out.push(use('enc-slick-acro', 'Escorregadio: +10 para escapar', [add('roll', 10)], { skill: true, items: 'Acrobacia' }));
    out.push(use('enc-slick-luta', 'Escorregadio: +10 em manobra contra agarrar', [add('roll', 10)], { skill: true, items: 'Luta' }));
  }
  return out;
}

/* ---------- melhorias do sistema ---------- */

/** Melhorias que o sistema 1.5.015 marca como manuais ou aplica errado. */
export function upgradeOptions(cat, upgrades = []) {
  const has = k => upgrades.includes(k), out = [];
  if (has('discreet')) out.push(use('mel-discreet', 'Discreto: +5 para ocultar o item', [add('roll', 5)], { skill: true, items: 'Ladinagem' }));
  if (cat === 'esoterico' && has('powerful')) out.push(use('mel-powerful', 'Poderoso: CD +1', [add('cd', 1)], { on: true, spell: true }));
  if (cat === 'escudo' && has('thorny')) out.push(use('mel-thorny', 'Espinhoso: dano do escudo +1 passo', [custom('passos', 1)], { on: true, attack: true, items: 'Escudo Leve;Escudo Pesado;Ataque com Escudo' }));
  return out;
}

/** Mudanças que o efeito automático do sistema deveria ter: null para deixar como está. Magistral e Obra-prima (Dragão Brasil) levam o bônus do Aprimorado a +2 e +3. */
export function fixedUpgradeChanges(upgrade, { skill = '', upgrades = [] } = {}) {
  if (upgrade === 'discreet' || upgrade === 'delicate') return []; // o próprio item muda (itemUpgradePatch)
  if (upgrade === 'enhanced' && skill) return [add(`system.pericias.${skill}.bonus`, upgrades.includes('bib-obra-prima') ? 3 : upgrades.includes('bib-magistral') ? 2 : 1)];
  return null;
}

/** Alcance uma categoria acima, com as chaves do sistema (short, medium, long). */
export function rangeUp(range, steps = 1) {
  const keys = ['short', 'medium', 'long'];
  const i = keys.indexOf(range);
  return i < 0 ? range : keys[Math.min(keys.length - 1, i + steps)];
}

/**
 * Valores do próprio item que as melhorias mudam, somados ao material: Discreto ocupa −1 espaço (mínimo 1); Delicada deixa
 * aplicar 1 ponto de Destreza na Defesa; Mira telescópica e Caçadora aumentam o alcance; Compacto não ocupa espaços.
 * `base`: o que o material já mudou; `orig`: valores sem nada.
 */
export function itemUpgradePatch(cat, { upgrades = [], enchants = [] } = {}, orig = {}, base = {}) {
  const out = { ...base };
  const now = k => Number(out[k] ?? orig[k]) || 0;
  if (upgrades.includes('discreet') && now('espacos') > 1) out.espacos = Math.max(1, now('espacos') - 1);
  if (enchants.includes('bib-compacto') && now('espacos') > 0) out.espacos = 0;
  if (cat === 'pesada' && upgrades.includes('delicate')) out.maxAtr = now('maxAtr') + 1;
  if (cat === 'arma') {
    const steps = (upgrades.includes('scope') && orig.proposito === 'disparo' ? 1 : 0) + (enchants.includes('seeking') && ['disparo', 'arremesso'].includes(orig.proposito) ? 1 : 0);
    const r = rangeUp(orig.alcance, steps);
    if (steps && r !== orig.alcance) out.alcance = r;
  }
  return out;
}

/** Perícia única citada no texto da ferramenta (Aprimorado): a chave, ou '' se há nenhuma ou várias. */
export function skillInText(text, skills = {}) {
  const t = ` ${fold(String(text ?? '').replace(/<[^>]+>/g, ' ')).replace(/[^a-z0-9 ]+/g, ' ')} `;
  const found = Object.entries(skills).filter(([k, label]) => !['luta', 'pont'].includes(k) && label && t.includes(` ${fold(label)} `)).map(([k]) => k);
  return found.length === 1 ? found[0] : '';
}

/** Quanto o esotérico soma no limite de PM da magia: Potencializador +1 (o de Heróis de Arton, +2). */
export const pmLimitBonus = upgrades => (upgrades.includes('bib-potencializador') ? 2 : upgrades.some(k => k === 'enhancer' || k === 'channeler') ? 1 : 0);

/* ---------- Biblioteca de Arton ---------- */

/** Bônus que valem em todo uso: já vêm marcados na janela. */
const ALWAYS = new Set(['bib-cristalina:0', 'bib-eletrificada:1', 'bib-bencao-da-guerra:1', 'bib-incendiaria:0', 'bib-fosforo:0', 'bib-belico:0', 'bib-deslumbrante:0', 'bib-deslumbrante:1', 'ino-tanque-flamejante:0', 'ino-polvora-de-smokestone:0', 'ino-fragmentavel:0']);

/** Só o que interessa de um ActiveEffect do compêndio. */
export function plainFx(effect) {
  const e = effect?.toObject?.() ?? effect ?? {};
  const { rounds = null, turns = null, seconds = null } = e.duration ?? {};
  return {
    name: String(e.name ?? ''), img: e.img ?? '', disabled: !!e.disabled, transfer: !!e.transfer, description: e.description ?? '',
    changes: (e.changes ?? []).map(c => ({ key: c.key, value: String(c.value), mode: c.mode, priority: c.priority ?? 0 })),
    statuses: [...(e.statuses ?? [])], duration: { rounds, turns, seconds }, flags: { ...(e.flags?.tormenta20 ?? {}) }
  };
}

/**
 * Um efeito da Biblioteca posto num item da categoria `cat`. Efeito de ataque numa arma vale só para ela (`self`), em vez
 * de aparecer em todas; munição não é usada direto, então o dela aparece no ataque de qualquer arma.
 */
export function placeFx(cat, key, i, fx) {
  const f = { ...fx.flags };
  const out = { kind: `${key}:${i}`, name: fx.name, img: fx.img, changes: fx.changes, custo: f.custo ?? '', on: false, onuse: !!f.onuse, transfer: fx.transfer, description: fx.description, statuses: fx.statuses, duration: fx.duration, off: fx.disabled };
  delete f.custo; delete f.onuse; delete f.self;
  if (out.onuse) {
    out.on = ALWAYS.has(out.kind);
    if (cat === 'arma' && f.attack) { f.self = true; f.attack = false; }
    out.transfer = ['attack', 'skill', 'spell', 'power', 'ability', 'consumable', 'equipment'].some(k => f[k]);
  }
  out.flags = f;
  return out;
}

/** Todos os efeitos extras de um item. `library`: Map chave → [fx] (compendio-actions.js). */
export function extraItemFx(cat, { upgrades = [], enchants = [], inovacoes = [] } = {}, library = new Map(), ctx = {}) {
  if (!cat) return [];
  const weapon = cat === 'arma', armor = ['leve', 'pesada', 'escudo'].includes(cat);
  const own = [...(weapon ? weaponEnchantOptions(enchants, ctx) : armor ? armorEnchantOptions(enchants) : []), ...upgradeOptions(cat, upgrades)]
    .map(o => ({ ...o, transfer: ['skill', 'spell', 'power', 'attack'].some(k => o.flags[k]), flags: weapon && !o.flags.skill ? { ...o.flags, self: true } : o.flags, statuses: [], duration: {}, img: '', off: false }));
  const lib = [...upgrades, ...enchants, ...inovacoes].flatMap(k => (library.get(k) ?? []).map((fx, i) => placeFx(cat, k, i, fx)));
  return [...own, ...lib];
}

/** Assinatura de um efeito extra, para não refazer à toa. */
export const fxSig = f => JSON.stringify([f.name, f.changes.map(c => [c.key, String(c.value)]), f.custo, f.on, f.transfer]);

/* ---------- inovações (Deuses de Arton, Mestre de Armearia) ---------- */

export const MAX_INNOVATIONS = 4;
export const INNOVATION_PREFIX = 'ino-';
/** "Inovação: Cano Duplo (Arma)" → { key: 'ino-cano-duplo', label, cat } ou null. */
export function parseInnovation(item) {
  const m = /^Inovação:\s*(.+?)\s*\((Arma|Munição)\)\s*$/i.exec(String(item?.name ?? ''));
  if (!m) return null;
  const text = String(item?.system?.description?.value ?? '').replace(/<[^>]+>/g, ' ').replace(/@UUID\[[^\]]+\]\{([^}]+)\}/g, '$1').replace(/\s+/g, ' ').trim();
  const req = /Pré-requisitos?:\s*([^.]+)/i.exec(text)?.[1] ?? '';
  return { key: INNOVATION_PREFIX + fold(m[1]).replace(/[^a-z0-9]+/g, '-'), label: m[1], cat: /^arma$/i.test(m[2]) ? 'arma' : 'municao', note: text, req: req.trim(), uuid: item?.uuid ?? '' };
}

/** O que não fecha nas inovações escolhidas. `known`: lista de parseInnovation. */
export function innovationProblems(cat, chosen = [], known = [], { fogo = true } = {}) {
  const out = [];
  if (chosen.length > MAX_INNOVATIONS) out.push(`Uma arma tem até ${MAX_INNOVATIONS} inovações.`);
  for (const k of chosen) {
    const i = known.find(x => x.key === k);
    if (!i) continue;
    if (i.cat !== cat) out.push(`${i.label} não serve neste item.`);
    if (cat === 'arma' && !fogo && k !== 'ino-camara-de-bala') out.push(`${i.label}: só armas de fogo ou híbridas.`);
    if (!i.req) continue;
    if (/qualquer|outra/i.test(i.req) ? chosen.length < 2 : !known.some(x => fold(x.label) === fold(i.req) && chosen.includes(x.key)) && known.some(x => fold(x.label) === fold(i.req))) out.push(`${i.label} exige ${i.req}.`);
  }
  return out;
}
