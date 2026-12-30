/**
 * Pré-requisitos dos poderes contra a ficha (funções puras). O texto é lido em core/prerequisites.js.
 *
 * Cada parte sai com `ok`: true = cumpre; false = não cumpre; null = conferir (o Toolkit não tem como saber:
 * feitos da história, escolha gravada só no texto, dado que a ficha não guarda).
 * Na dúvida é sempre null: false trava a escolha no Planejador.
 */
import { fold } from '../core/t20.js';
import { LOOSE_SUBTYPES } from '../core/distinctions.js';
import { powerClassKeys } from '../core/class-levels.js';
import { MAJOR_GODS, powerGods } from '../core/granted-powers.js';
import { CLASS_GODS } from '../core/gods.js';
import { prerequisiteText, splitPrerequisites, parseAttribute, isSkillName } from '../core/prerequisites.js';

export { prerequisiteText };

const norm = v => fold(v).replace(/[^a-z0-9º ]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- raças ---------- */

/** Raça escrita no subtipo, sem o "Raça (...)" em volta. */
const raceSubtype = subtipo => fold(subtipo).replace(/^raca \((.+)\)$/, '$1');

/**
 * Poder de raça (Heróis de Arton p. 84): o pré-requisito é pertencer à raça, que o compêndio guarda no subtipo.
 * `subtipo` e `race` normalizados. true = é da raça; false = de outra raça; null = conferir (herança, "Várias", sem raça).
 */
export function racePowerOk(subtipo, race) {
  // "Raça (Vampiro)" → vampiro; "Moreau - Herança do Lobo" → "moreau do lobo"; suraggel = aggelus ou sulfure.
  const sub = raceSubtype(subtipo);
  if (!sub || sub === 'varias') return null;
  const r = fold(race).replace(/^(\S+) - heranca (d[aeo] )/, '$1 $2');
  if (!r) return null;
  if (sub === 'suraggel') return /^(suraggel|aggelus|sulfure)\b/.test(r);
  if (sub === r || sub.split('/').map(s => s.trim()).includes(r) || r.split('/').map(s => s.trim()).includes(sub)) return true;
  if (sub.startsWith(`${r} `) || r.startsWith(`${sub} `)) return null; // Moreau do Lobo, Qareen de Luz...
  return false;
}

/** Raças que os poderes de classe pedem pelo nome ("hynne, 3º nível de nobre"). */
const RACES = new Set(['aggelus', 'anao', 'bugbear', 'centauro', 'dahllan', 'duende', 'eiradaan', 'elfo', 'finntroll', 'galokk', 'gnoll', 'goblin', 'golem', 'harpia', 'hobgoblin',
  'humano', 'hynne', 'kaijin', 'kallyanach', 'kliren', 'kobolds', 'lefou', 'mashin', 'medusa', 'meio-elfo', 'meio-orc', 'minotauro', 'moreau', 'nagah', 'naidora', 'nezumi', 'ogro', 'orc',
  'osteon', 'pteros', 'qareen', 'satiro', 'silfide', 'sulfure', 'suraggel', 'tabrachi', 'trog', 'vampiro']);

/* ---------- nomes de poder ---------- */

/** Nome no livro diferente do nome no compêndio. */
const ALIASES = Object.freeze({
  'canalizar energia': 'canalizar energia positiva/negativa', 'canalizar energia positiva': 'canalizar energia positiva/negativa',
  'canalizar energia negativa': 'canalizar energia positiva/negativa', 'canalizar energia positiva ou negativa': 'canalizar energia positiva/negativa',
  'inimigo': 'inimigo de (criatura)', 'estilo de uma mao': 'estilo de uma arma', 'bater correr': 'bater e correr'
});
const alias = f => ALIASES[f] ?? f;

/**
 * Formas de citar cada poder: "Ambidestria" vale por "Ambidestria (Caçador)", "Mago" por "Caminho do Arcanista: Mago",
 * "Afinidade Elemental (fogo)" por "Afinidade Elemental: Fogo".
 */
const indexes = new WeakMap();
function nameIndex(names) {
  if (!names) return new Set();
  const hit = indexes.get(names);
  if (hit?.size === names.size) return hit.index; // quem monta o contexto ainda pode acrescentar nomes
  const index = new Set();
  for (const key of names) {
    index.add(key).add(norm(key));
    const paren = key.indexOf(' ('), colon = key.indexOf(': ');
    if (paren > 0) index.add(key.slice(0, paren));
    if (colon > 0) index.add(key.slice(0, colon)).add(key.slice(colon + 2));
    if (key.startsWith('inimigo de ')) index.add('inimigo de (criatura)');
  }
  indexes.set(names, { size: names.size, index });
  return index;
}
const cites = (names, f) => { const i = nameIndex(names); return i.has(f) || (/[(:]/.test(f) && i.has(norm(f))); };

/** Um poder citado: está na ficha? null = o nome não é de poder conhecido. */
function powerOk(f, ctx) {
  const name = alias(f);
  if (cites(ctx.powers, name)) return true;
  return cites(ctx.knownPowerNames, name) ? false : null;
}

/** "Foco em Arma (espada longa)", "Foco em Magia com a magia escolhida", "Ataque Furtivo 3d6": o poder e um detalhe dele. */
function detailedPowerOk(f, ctx) {
  const m = f.match(/^(.+?)\s*\((.+)\)$/);
  if (m) {
    const extra = m[2].match(/^ou (.+)$/); // "Estilo Desarmado (ou Briga)"
    if (extra) return any([powerOk(m[1], ctx), powerOk(extra[1], ctx)]);
    const options = m[2].split(/\s*,\s*|\s+ou\s+/);
    if (options.some(o => cites(ctx.powers, `${m[1]} (${o})`))) return true;
    if (options.every(o => cites(ctx.knownPowerNames, `${m[1]} (${o})`))) return false;
  }
  const base = m?.[1] ?? f.match(/^(.+?) (?:com (?:a|o|uma?) .+|duas vezes|\d+d\d+|ou semelhante)$/)?.[1];
  // Tem o poder: o detalhe (qual arma, quantos dados) o jogador confere. Não tem: não cumpre.
  return base && powerOk(base, ctx) === false && !/ ou semelhante$/.test(f) ? false : null;
}

const any = list => (list.includes(true) ? true : list.includes(null) ? null : false);

/* ---------- uma alternativa ---------- */

const CRAFTS = { alquimia: 'alquimista', artesanato: 'artesao', culinaria: 'cozinheiro', alfaiataria: 'alfaiate' };
const NUMBERS = { um: 1, uma: 1, qualquer: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8 };
const PROFICIENCIES = [['fogo', /armas? de fogo/], ['marcial', /armas? marciais/], ['exotica', /armas? exoticas/], ['pes', /armaduras? pesadas?/], ['lev', /armaduras? leves?/], ['esc', /escudos?/]];
/** Caminhos do Arcanista, que os livros citam com minúscula. */
const PATHS = /^(?:mago|bruxo|feiticeiro)$/;
const LEVEL = /^(\d+)\s*[ºo°ª]?\s*nivel(?: d[eoa] (.+))?$/;
const MAGIC = /^(?:capacidade de |capaz de )?lancar (?:pelo menos uma )?magias?(?: (arcanas?|divinas?))?(?: de (\d)\s*[ºo°]? circulo)?$/;
const MAGIC_ABILITY = /^(?:habilidade )?(?:de classe )?magias(?: \((arcanas?|divinas?)\))?$/;
const SKILL = /^(?:treinad[oa]|treinamento) em (.+)$/;
const DEVOTEE = /^(nao ser )?devot[oa](?: d[eoa]s? (.+?))?(?: \(exceto (?:de )?(.+)\))?$/;
const DEVOUT_CLASS = /^(clerigo|druida|frade|paladino) d[eoa] ([a-z -]+)$/;
const COUNT = /^(?:outr[oa]s? )?(?:(um|uma|qualquer|dois|duas|tres|quatro|cinco|seis|sete|oito) )?(?:outr[oa]s? )?poder(?:es)?( concedidos?)?(?: d[eoa]s? (.+))?$/;

function levelOk(m, ctx) {
  let cls = m[2]?.trim();
  if (PATHS.test(cls ?? '')) cls = 'arcanista';
  const need = Number(m[1]);
  if (!cls && ctx.self?.tipo === 'classe') return Math.max(0, ...powerClassKeys(ctx.self.subtipo).map(k => ctx.classLevels?.[k] ?? 0)) >= need;
  if (!cls || cls === 'personagem') return (ctx.totalLevel ?? 0) >= need;
  const levels = ctx.classLevels ?? {};
  return Math.max(levels[cls] ?? 0, ...Object.keys(levels).filter(k => k.startsWith(`${cls} (`)).map(k => levels[k])) >= need;
}

function attributeOk(a, ctx) {
  const have = ctx.attributes?.[a.attr] ?? 0;
  if (a.max !== undefined) return have <= a.max || (ctx.attributesPending ? null : false);
  if (have >= a.min) return true;
  // Criação por compra de pontos: o Toolkit sobe o atributo e cobra os pontos (`attributeMax` = até onde ainda chega).
  if (ctx.attributeMax && (ctx.attributeMax[a.attr] ?? -Infinity) >= a.min) return true;
  return ctx.attributesPending ? null : false; // criação: atributos ainda não distribuídos = conferir
}

/** Conjuração: `tradition` 'arc' ou 'div', ou nenhuma. */
function magicOk(kind, circle, ctx) {
  const tradition = kind ? kind.slice(0, 3) : '';
  const best = tradition ? (ctx.casters ? Math.max(0, ...ctx.casters.filter(c => c.tradition === tradition).map(c => c.maxCircle)) : null) : ctx.maxCircle ?? 0;
  if (circle) return best === null ? ((ctx.maxCircle ?? 0) >= circle ? null : false) : best >= circle;
  return best >= 1 || null; // magias de raça ou poder não entram no círculo
}

function magicAbilityOk(kind, ctx) {
  const tradition = kind ? kind.slice(0, 3) : '';
  if (ctx.casters?.some(c => !tradition || c.tradition === tradition)) return true;
  if (![...ctx.powers].some(p => /^magias( \(|$)/.test(p))) return false;
  return tradition ? (ctx.casters ? false : null) : true;
}

function skillOk(name, ctx) {
  if (!isSkillName(name)) return null; // "na perícia escolhida"
  // O complemento só muda a perícia nos Ofícios: "Adestramento (parceiro animal)" é Adestramento.
  let skill = norm(/^oficio/.test(name) ? name : name.replace(/\s*\(.*$/, ''));
  skill = skill.replace(/^oficio (\S+)$/, (m, c) => `oficio ${CRAFTS[c] ?? c}`);
  const skills = [...(ctx.skills ?? [])];
  if (skills.some(s => s === skill || s.startsWith(skill))) return true;
  // Artesão Criativo (Heróis de Arton): Ofício (artesão) vale por qualquer Ofício, inclusive em pré-requisitos.
  if (skill.startsWith('oficio') && ctx.powers.has('artesao criativo') && skills.some(s => s.startsWith('oficio artesao'))) return true;
  return ctx.skillsPending ? null : false; // perícias ainda por escolher = conferir
}

/** Devoção. `god` indefinido = ainda não escolhido na criação. */
function devoteeOk(target, except, ctx) {
  if (ctx.god === undefined) return null;
  const god = fold(ctx.god);
  // Crise de Fé (complicação): segue o deus, mas não conta como devoto para pré-requisitos.
  if (!god || ctx.powers.has('crise de fe')) return false;
  if (except) return except.split(/\s*,\s*|\s+(?:e|ou)\s+/).includes(god) ? false : devoteeOk(target, '', ctx);
  if (!target || /^uma? (?:deus|divindade)$/.test(target)) return true;
  if (/^um deus maior$/.test(target)) return MAJOR_GODS.some(g => fold(g) === god);
  if (/paladinos$/.test(target)) return CLASS_GODS['Paladino'].some(g => fold(g) === god) || (MAJOR_GODS.some(g => fold(g) === god) ? false : null);
  if (/^uma? /.test(target)) return null; // "uma divindade que canalize energia positiva"
  return target.split('/').includes(god);
}

function proficiencyOk(text, ctx) {
  const keys = PROFICIENCIES.filter(([, re]) => re.test(text)).map(([k]) => k);
  // A ficha nem sempre traz as proficiências da classe marcadas: não ter a marca não prova que falta.
  return keys.length && keys.every(k => ctx.proficiencies?.has(k)) ? true : null;
}

/** "dois outros poderes da distinção", "um poder da Tormenta", "outro poder de brado": { ok, need } (need = quantos faltam). */
function countOk(m, ctx) {
  const want = NUMBERS[m[1]] ?? 1;
  if (!ctx.owned) return { ok: null };
  const target = (m[3] ?? '').trim(), self = ctx.self;
  const owned = ctx.owned.filter(p => p.key !== self?.key);
  const sub = p => fold(p.subtipo).replace(/-/g, ' ');
  const total = (list, sure = true) => ({ ok: list.length >= want ? true : sure ? false : null, need: want - list.length });
  if (m[2]) return total(owned.filter(p => p.tipo === 'concedido' && powerGods(p.subtipo).some(g => fold(g) === target)));
  if (['tormenta', 'grupo', 'magia', 'combate', 'destino'].includes(target)) return total(owned.filter(p => p.tipo === 'geral' && sub(p) === target));
  // Famílias de poderes pelo começo do nome: "Brado: Assombroso", "Postura de Combate: Aríete Implacável", "Ditame da Cura".
  const family = { postura: 'postura de combate: ', ditame: 'ditame ' }[target] ?? `${target}: `;
  if ([...(ctx.knownPowerNames ?? [])].some(k => k.startsWith(family))) return total(owned.filter(p => p.key.startsWith(family)));
  // "da distinção" ou o nome dela, que às vezes muda entre as versões (menestrel maldito / amaldiçoado).
  if (self?.tipo !== 'distincao' || !(target === 'distincao' || target.split(' ')[0] === sub(self).split(' ')[0])) return { ok: null };
  const mine = owned.filter(p => sub(p) === sub(self));
  // A marca pode ou não entrar na conta: se só com ela chega lá, o jogador confere.
  const powers = mine.filter(p => !/\(marca\)$/.test(p.key));
  return powers.length < want && mine.length >= want ? { ok: null } : total(powers);
}

const kindOf = text => {
  const f = fold(text);
  if (LEVEL.test(f)) return 'level';
  if (f.startsWith('raca:') || f === 'nao humano' || RACES.has(f)) return 'race';
  if (MAGIC.test(f) || MAGIC_ABILITY.test(f)) return 'spell';
  const a = parseAttribute(text);
  if (a) return a.max === undefined ? 'attr' : 'race'; // atributo máximo não se resolve subindo de nível
  if (/^nao possuir /.test(f)) return 'race';
  if (SKILL.test(f)) return 'skill';
  if (DEVOTEE.test(f) || DEVOUT_CLASS.test(f)) return 'devotion';
  return 'power';
};

/** Uma alternativa: { ok, need? }. */
function evaluateOne(text, ctx) {
  const f = fold(text).replace(/\s+/g, ' ').replace(/^(?:ser|habilidade) (?!de |magias)/, '');
  let m;
  let direct = powerOk(f, ctx);
  if (direct) return { ok: true };
  // Nome de poder vem com maiúscula. "garras" ou "animal" é outra coisa, mesmo havendo um poder com esse nome.
  if (/^\p{Ll}/u.test(String(text).replace(/^(?:ser|habilidade) /, '')) && !PATHS.test(f)) direct = null;
  if ((m = f.match(LEVEL))) return { ok: levelOk(m, ctx) };
  const attr = parseAttribute(text);
  if (attr) return { ok: attributeOk(attr, ctx) };
  if ((m = f.match(MAGIC))) return { ok: magicOk(m[1], Number(m[2]) || 0, ctx) };
  if ((m = f.match(MAGIC_ABILITY))) return { ok: magicAbilityOk(m[1], ctx) };
  if ((m = f.match(SKILL))) return { ok: skillOk(m[1], ctx) };
  if ((m = f.match(DEVOTEE))) return { ok: devoteeOk(m[2] ?? '', m[1] ? '' : m[3] ?? '', ctx) };
  if ((m = f.match(DEVOUT_CLASS))) return { ok: (ctx.classLevels?.[m[1]] ?? 0) > 0 ? devoteeOk(m[2].trim(), '', ctx) : false };
  if ((m = f.match(/^proficien(?:cias?|tes?) (?:com|em) (.+)$/))) return { ok: proficiencyOk(m[1], ctx) };
  if (direct === false) return { ok: false };
  if (RACES.has(f)) return { ok: racePowerOk(f, ctx.race ?? '') };
  if (f === 'nao humano') return { ok: ctx.race ? fold(ctx.race) !== 'humano' : null };
  if ((m = f.match(/^nao possuir (.+)$/))) { const has = powerOk(m[1], ctx); return { ok: has === null ? null : !has }; }
  if (f === 'possuir um familiar') return { ok: [...ctx.powers].some(k => /^familiar\b|\(familiar\)$/.test(k)) };
  if ((m = f.match(/^dobra de (\S+)$/))) return { ok: powerOk(`dobra elemental: ${m[1]}`, ctx) };
  if ((m = f.match(COUNT)) && (m[1] || /outr[oa]/.test(f))) return countOk(m, ctx);
  if (ctx.spells?.has(f)) return { ok: true }; // pré-requisito que é uma magia (Runa de Proteção, Consagrar...)
  return { ok: detailedPowerOk(f, ctx) };
}

/** "não ser devoto de A, B ou C (exceto de D)": vale quem não segue nenhum deles. */
function notDevoteeOk(alts, ctx) {
  if (ctx.god === undefined) return null;
  const god = fold(ctx.god);
  return alts.every(a => {
    const m = fold(a).match(DEVOTEE);
    if (!god || (m?.[3] && fold(m[3]) === god)) return true;
    return !!m?.[2] && m[2] !== god;
  });
}

/* ---------- o texto todo ---------- */

/**
 * Avalia o texto de pré-requisitos.
 * @param {string} text
 * @param {object} ctx
 * @param {Record<string,number>} ctx.attributes   `attributeMax` e `attributesPending`: só na criação
 * @param {Record<string,number>} ctx.classLevels
 * @param {number} ctx.totalLevel
 * @param {Set<string>} ctx.powers                 nomes normalizados dos poderes da ficha
 * @param {Set<string>} ctx.knownPowerNames        nomes de todos os poderes dos compêndios
 * @param {Set<string>} ctx.skills                 perícias treinadas, sem acento nem pontuação ("oficio alquimista")
 * @param {boolean} [ctx.skillsPending]            ainda há perícia por escolher
 * @param {number} [ctx.maxCircle]
 * @param {{tradition:string, maxCircle:number}[]} [ctx.casters]
 * @param {string} [ctx.race]
 * @param {string} [ctx.god]                       '' = sem devoção; indefinido = ainda não escolhida
 * @param {{key:string, tipo:string, subtipo:string}[]} [ctx.owned]  poderes da ficha com tipo e subtipo
 * @param {Set<string>} [ctx.proficiencies]        chaves do sistema (marcial, fogo, pes, esc...)
 * @param {Set<string>} [ctx.spells]               nomes das magias da ficha
 * @returns {{status:'ok'|'missing'|'review'|'none', parts:{text:string, ok:boolean|null, need?:number}[]}}
 */
export function evaluatePrerequisites(text, ctx) {
  if (!text) return { status: 'none', parts: [] };
  const isPower = name => powerOk(fold(name), ctx) !== null;
  const parts = splitPrerequisites(text, isPower).map(piece => {
    if (piece.not) return { text: piece.text, ok: notDevoteeOk(piece.alts, ctx) };
    const results = piece.alts.map(a => evaluateOne(a, ctx));
    const ok = any(results.map(r => r.ok));
    const need = ok === false ? results.find(r => r.need > 1)?.need : undefined;
    return { text: piece.text, ok, ...(need ? { need } : {}) };
  });
  return { status: statusOf(parts), parts };
}
const statusOf = parts => (parts.some(p => p.ok === false) ? 'missing' : parts.some(p => p.ok === null) ? 'review' : 'ok');

/**
 * Tipo de uma parte do pré-requisito: o que dá para cumprir escolhendo algo em níveis anteriores
 * (poder, perícia, atributo, devoção) e o que não dá (nível, raça, círculo de magia).
 * @returns {'level'|'race'|'spell'|'attr'|'skill'|'devotion'|'power'}
 */
export function partKind(text) {
  const kinds = splitPrerequisites(text).flatMap(p => p.alts).map(kindOf);
  // "A ou B": basta uma alternativa cumprível para a parte ser cumprível.
  return kinds.find(k => !FIXED_PART_KINDS.has(k)) ?? kinds[0] ?? 'power';
}
export const FIXED_PART_KINDS = new Set(['level', 'race', 'spell']);

/**
 * O que falta de um poder, separado entre o que se resolve antes (poder, perícia, atributo, devoção) e o que não.
 * `steps`: estimativa de escolhas necessárias (um Aumento por ponto de atributo, uma escolha por poder ou perícia;
 * a devoção não gasta escolha).
 */
export function missingParts(ev, attributes = {}) {
  const miss = ev.parts.filter(x => x.ok === false).map(x => ({ ...x, kind: partKind(x.text) }));
  const fixed = miss.filter(x => FIXED_PART_KINDS.has(x.kind));
  const fixable = miss.filter(x => !FIXED_PART_KINDS.has(x.kind));
  let steps = 0;
  for (const x of fixable) {
    const a = parseAttribute(x.text);
    steps += a ? Math.max(1, a.min - (Number(attributes[a.attr]) || 0)) : x.kind === 'devotion' ? 0 : x.need ?? 1;
  }
  return { fixed, fixable, steps };
}

/** Subtipos de poder geral que não são raça (categorias do JdA e de Heróis de Arton). */
const NON_RACE_SUBTYPES = new Set(['', 'combate', 'destino', 'magia', 'tormenta', 'grupo', 'geupo', 'parceiro', 'parceiros', 'montaria', 'varias', 'draconico',
  ...LOOSE_SUBTYPES,
  // Opções de poderes de distinção (Bufão de Hyninn, Mestre de Armearia, Mutagenista...).
  'cabriolas de bobo', 'transformacao monstruosa', 'informantes', 'inovacao', 'implante', 'gambiarra', 'conjuracao magibelica', 'ingredientes monstruosos', 'mutagenico']);

/** Poder que pode ser escolhido sem cumprir os pré-requisitos: Ginete Natural (centauro). */
const WAIVERS = Object.freeze({ 'carga de cavalaria': { key: 'ginete natural', name: 'Ginete Natural' } });

/** Deus no nome do poder: "Autoridade Eclesiástica (Marah)", "Fundamentalista (Druida de Allihanna)" (Deuses de Arton). */
const GOD_IN_NAME = /^(?:Autoridade Eclesi[áa]stica|Fundamentalista) \((?:(?:Sacerdote|Druida|Paladino) d[eo] )?(.+)\)$/i;

/**
 * Pré-requisitos de um poder do índice (`{ key, name, tipo, subtipo, description }`), com a raça dos poderes de raça
 * e o deus dos poderes que são de um deus só.
 */
export function evaluatePower(p, ctx) {
  const waiver = ctx?.powers.has(WAIVERS[fold(p?.name ?? '')]?.key) ? WAIVERS[fold(p.name)] : null;
  if (waiver) return { status: 'ok', parts: [{ text: `${waiver.name}: dispensa os pré-requisitos`, ok: true }] };
  const self = p ? { key: p.key ?? fold(p.name ?? ''), tipo: p.tipo, subtipo: p.subtipo ?? '' } : null;
  const ev = evaluatePrerequisites(prerequisiteText(p?.description), { ...ctx, self });
  const extra = [];
  const god = String(p?.name ?? '').match(GOD_IN_NAME)?.[1];
  if (god) extra.push({ text: `devoto de ${god}`, ok: devoteeOk(fold(god), '', ctx) });
  if (p?.tipo === 'geral' && !NON_RACE_SUBTYPES.has(fold(p.subtipo))) {
    const ok = racePowerOk(p.subtipo, ctx?.race);
    if (ok !== null || ctx?.race) extra.push({ text: `Raça: ${raceSubtype(p.subtipo).replace(/(^|[\s/])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())}`, ok });
  }
  if (!extra.length) return ev;
  const parts = [...extra, ...ev.parts];
  return { status: statusOf(parts), parts };
}

/** Poder do índice que cumpre a parte `text` do pré-requisito; com nome repetido por classe, prefere as classes `own`. */
export function powerForPart(powers, text, own = []) {
  const f = alias(fold(text));
  const hits = powers.filter(q => q.key === f || q.key.startsWith(`${f} (`) || q.key.endsWith(`: ${f}`));
  return hits.find(q => q.key === f) ?? hits.find(q => powerClassKeys(q.subtipo).some(k => own.includes(k))) ?? null;
}
