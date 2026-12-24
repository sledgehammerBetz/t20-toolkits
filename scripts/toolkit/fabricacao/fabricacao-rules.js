/**
 * Fabricação: comidas, preparados alquímicos, catalisadores e venenos (parte a); poções e pergaminhos (parte b). Funções puras.
 *
 * Ofício, Fabricar (JdA, perícias; texto do diário "Perícias" do sistema 1.5.015):
 * - matéria-prima custa um terço do preço do item;
 * - consumíveis levam um dia de trabalho; dá para fazer duas unidades no mesmo tempo com −5 no teste (pagando as duas);
 *   pratos especiais levam 1 hora e podem ser até cinco com −5 (JdA p. 162; Gororoba e Água no Feijão, p. 95 e 90);
 * - CD 15 para itens simples (preparados, catalisadores...) e 20 para complexos (venenos...);
 * - sem os instrumentos do Ofício, −5 no teste.
 * Ofício (alquimista) fabrica alquímicos; Ofício (cozinheiro) fabrica alimentação.
 * Alguns itens mudam a regra no próprio texto ("A CD para fabricar ... aumenta em +5", "Ofício (cozinheiro) com CD 20",
 * "pode usar Sobrevivência no lugar de Ofício (cozinheiro)"): isso é lido da descrição.
 */
import { PSICO_DC, oneCreature } from './frade-rules.js';
import { toTC } from '../core/wallet.js';
import { mealBatch, MEAL_TIME } from './forja-rules.js';
import { FAST_LABEL, FAST_PENALTY, fasterTime, timeSeconds } from './tempo-rules.js';

export const CRAFT_SKILLS = Object.freeze({
  cozi: Object.freeze({ key: 'cozi', label: 'Ofício (cozinheiro)', short: 'cozinheiro' }),
  alqu: Object.freeze({ key: 'alqu', label: 'Ofício (alquimista)', short: 'alquimista' }),
  // Ofício (escriba) não é perícia do sistema: é uma perícia personalizada (ofiN) com esse rótulo.
  escr: Object.freeze({ key: 'escr', label: 'Ofício (escriba)', short: 'escriba' })
});

export const KINDS = Object.freeze({
  prato: Object.freeze({ id: 'prato', label: 'Comida', plural: 'Comidas', skill: 'cozi', dc: 15, icon: 'fa-utensils' }),
  preparado: Object.freeze({ id: 'preparado', label: 'Preparado alquímico', plural: 'Preparados', skill: 'alqu', dc: 15, icon: 'fa-flask' }),
  catalisador: Object.freeze({ id: 'catalisador', label: 'Catalisador', plural: 'Catalisadores', skill: 'alqu', dc: 15, icon: 'fa-gem' }),
  veneno: Object.freeze({ id: 'veneno', label: 'Veneno', plural: 'Venenos', skill: 'alqu', dc: 20, icon: 'fa-skull-crossbones' }),
  pocao: Object.freeze({ id: 'pocao', label: 'Poção', plural: 'Poções', skill: 'alqu', dc: 20, icon: 'fa-flask-vial', magic: true }),
  pergaminho: Object.freeze({ id: 'pergaminho', label: 'Pergaminho', plural: 'Pergaminhos', skill: 'escr', dc: 20, icon: 'fa-scroll', magic: true })
});

/** Tipos de consumível do sistema que entram na Fabricação. */
export const RECIPE_TYPES = Object.freeze(['food', 'alchemy']);

export const TWO_UNITS_PENALTY = -5;
export const NO_TOOLS_PENALTY = -5;
export const CRAFT_TIME = '1 dia';
/** Tempo de trabalho da receita: pratos especiais levam 1 hora (JdA p. 162); outros consumíveis, 1 dia. */
const baseTime = recipe => (recipe?.kind === 'prato' ? MEAL_TIME : CRAFT_TIME);
/** A receita pode ser feita em uma categoria de tempo menor (Fabricação acelerada)? Pratos já levam uma hora. */
export const canFast = recipe => !!fasterTime(baseTime(recipe));
export const craftTime = (recipe, { fast = false } = {}) => (fast && fasterTime(baseTime(recipe))) || baseTime(recipe);
export const craftSeconds = (recipe, { fast = false } = {}) => timeSeconds(craftTime(recipe, { fast }));

const ACCENT = { acute: '́', grave: '̀', circ: '̂', tilde: '̃', uml: '̈', cedil: '̧' };
const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', ordm: 'º', ordf: 'ª', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };
/** Os textos dos compêndios vêm com entidades HTML (&oacute;, &atilde;...): decodifica sem depender do navegador. */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-zA-Z])(acute|grave|circ|tilde|uml|cedil);/g, (_, l, a) => `${l}${ACCENT[a]}`.normalize('NFC'))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED[name.toLowerCase()] ?? m);
}

/** Texto corrido da descrição: sem tags, sem entidades e sem os links @UUID[...] (que trazem "magias" no caminho). */
const plain = html => decodeEntities(String(html ?? '').replace(/<[^>]*>/g, ' '))
  .replace(/@UUID\[[^\]]*\](\{([^}]*)\})?/g, (_, __, label) => label ?? '')
  .replace(/\s+/g, ' ').trim();

/**
 * Itens da Dragão Brasil que ninguém fabrica: saem de uma criatura ou têm fórmula secreta (lista "Preços de itens
 * mágicos", Tormenta20, 2022). Comparação sem acento; "Meteorito (1º círculo)" também conta.
 */
const NOT_CRAFTABLE = /^(tomo do rancor|dentes do wisphago|sangue do dragao[- ]rei|metal da ancora odiosa|meteorito)\b/;
export const isCraftable = name => !NOT_CRAFTABLE.test(String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim());

/** Veneno: o texto diz o tipo ("Tipo: Contato.", "Inalação, vítima..."), com maiúscula. */
export const isPoisonText = text => /(?:^|[\s.:;])(Ingest[ãa]o|Contato|Inala[çc][ãa]o)\s*[.,:]/.test(plain(text));

/** Catalisador: usado junto de magias (dano, CD ou custo de magias). */
export const isCatalystText = text => /\b(magias?|catalisador(?:es)?)\b/i.test(plain(text));

/**
 * Receita a partir de um item do compêndio ({ name, type, system: { tipo, preco, description: { value } } } ou índice).
 * Devolve null se não for comida nem alquímico.
 */
export function classifyRecipe(entry) {
  const s = entry?.system ?? {};
  if (entry?.type && entry.type !== 'consumivel') return null;
  if (!RECIPE_TYPES.includes(s.tipo) || !isCraftable(entry?.name)) return null;
  const text = plain(s.description?.value ?? '');
  const kind = s.tipo === 'food' ? KINDS.prato : isPoisonText(text) ? KINDS.veneno : isCatalystText(text) ? KINDS.catalisador : KINDS.preparado;
  let dc = kind.dc;
  const notes = [];
  // "preparar este cozido é um teste estendido de Ofício (cozinheiro) com CD 20, que requer 3 sucessos antes de 3 falhas"
  const fixed = text.match(/of[íi]cio\s*\((?:cozinheiro|alquimista)\)\s*com\s*CD\s*(\d+)/i);
  if (fixed) dc = Number(fixed[1]);
  if (/teste\s+estendido/i.test(text)) notes.push('Teste estendido: veja a descrição.');
  // "A CD para fabricar e para resistir a este veneno aumenta em +5."
  const up = text.match(/CD\s+para\s+fabricar[^.]*?aumenta\s+em\s*\+\s*(\d+)/i);
  if (up) { dc += Number(up[1]); notes.push(`CD para fabricar +${up[1]} (texto do item).`); }
  const substitutes = [];
  if (/sobreviv[êe]ncia/i.test(text) && /(fabricad|fabricar|no lugar de of[íi]cio)/i.test(text)) substitutes.push('sobr');
  const price = Number(s.preco);
  return {
    kind: kind.id, kindLabel: kind.label, skill: kind.skill, dc, notes, substitutes,
    price: Number.isFinite(price) ? price : 0,
    priced: Number.isFinite(price) && price > 0
  };
}

/** Matéria-prima (TC) de uma receita: os ingredientes da Culinária avançada (`material`), ou um terço do preço. */
export const recipeCost = (recipe, o = {}) => (Number.isFinite(recipe?.material) ? toTC(recipe.material) : materialCost(recipe?.price, o));

/** Matéria-prima em TC: um terço do preço (T$) de cada unidade. `half` = Catalisador Instável. */
export function materialCost(price, { units = 1, half = false } = {}) {
  const tc = toTC(((Number(price) || 0) * Math.max(1, units)) / 3);
  return half ? Math.ceil(tc / 2) : tc;
}

/**
 * CD e modificadores do teste de fabricação.
 * @param {{dc:number}} recipe
 * @param {{units?:number, tools?:boolean, fast?:boolean}} o (fast: regra opcional Fabricação acelerada)
 * @returns {{ dc:number, mods: Array<{label:string, value:number}> }}
 */
export function craftCheck(recipe, { units = 1, tools = true, meal = {}, fast = false, freeDouble = false } = {}) {
  const mods = [];
  if (recipe?.kind === 'prato') {
    // Pratos especiais (JdA p. 162): até cinco pratos com −5; Gororoba e Água no Feijão tiram a penalidade.
    // Culinária avançada (`group`): uma fornada já serve o grupo.
    const { penalty } = recipe.group ? { penalty: 0 } : mealBatch(units, meal);
    if (penalty) mods.push({ label: `${units} pratos`, value: penalty });
  } else if (units > 1 && !(freeDouble && recipe?.kind === 'pergaminho')) mods.push({ label: 'Duas unidades', value: TWO_UNITS_PENALTY });
  if (fast && canFast(recipe)) mods.push({ label: FAST_LABEL, value: FAST_PENALTY });
  if (!tools) mods.push({ label: 'Sem instrumentos de ofício', value: NO_TOOLS_PENALTY });
  return { dc: recipe.dc, mods };
}

/**
 * Catalisador Instável (Inventor, JdA p. 69): "ação completa e 3 PM para fabricar um preparado alquímico ou poção
 * cuja fórmula conheça instantaneamente. O custo do item é reduzido à metade e você não precisa fazer o teste
 * de Ofício (alquimista), mas ele só dura até o fim da cena."
 */
export const UNSTABLE = Object.freeze({ pm: 3, kinds: Object.freeze(['preparado', 'pocao']) });
export const canUnstable = recipe => UNSTABLE.kinds.includes(recipe?.kind);

/**
 * Síntese Rápida (Inventor, JdA p. 69): "Quando fabrica um item alquímico ou poção, você pode fabricar o dobro de doses
 * no mesmo tempo (pagando o custo de matéria-prima de cada uma)." Itens alquímicos: preparados, catalisadores e venenos.
 */
export const QUICK_SYNTHESIS_KINDS = Object.freeze(['preparado', 'catalisador', 'veneno', 'pocao']);
export const canQuickSynthesis = recipe => QUICK_SYNTHESIS_KINDS.includes(recipe?.kind);

/** Unidades fabricadas: duas com −5 (consumíveis), e o dobro com Síntese Rápida. */
export const craftUnits = ({ two = false, synthesis = false } = {}) => (two ? 2 : 1) * (synthesis ? 2 : 1);

/* ---------- comidas ---------- */

/**
 * Benefício de uma comida lido do texto. Só os efeitos numéricos viram automação;
 * o resto ("uma vez até o fim do dia...") fica como lembrete do dia.
 * `mestreCuca`: +1 em todo bônus numérico da comida (Mestre Cuca, JdA p. 69).
 */
export function foodBenefit(html, { mestreCuca = false } = {}) {
  const text = plain(html);
  const out = { testDie: null, tempPV: 0, tempPM: 0, restPV: 0, restPM: 0, reminder: false };
  const die = text.match(/\+\s?(\d+d\d+)\s+(?:num|em\s+um)\s+(?:único\s+)?teste/i);
  if (die) out.testDie = die[1];
  const pv = text.match(/\+\s?(\d+)\s+(?:PV|pontos\s+de\s+vida)\s+tempor[áa]rios/i);
  if (pv) out.tempPV = Number(pv[1]);
  const pm = text.match(/\+\s?(\d+)\s+(?:PM|pontos\s+de\s+mana)\s+tempor[áa]rios/i);
  if (pm) out.tempPM = Number(pm[1]);
  const rest = text.match(/recupera[çc][ãa]o\s+de\s+(pontos\s+de\s+vida|pontos\s+de\s+mana|PV\s+e\s+PM|PV|PM)[^.]*?\+\s?(\d+)\s+por\s+n[íi]vel/i);
  if (rest) {
    const what = rest[1].toLowerCase();
    const v = Number(rest[2]);
    if (/vida|pv/.test(what)) out.restPV = v;
    if (/mana|pm/.test(what)) out.restPM = v;
  }
  out.reminder = /(voc[êe]\s+(?:recebe|pode|fica|aumenta)|fornece|fim\s+do\s+dia|nesse\s+dia|neste\s+dia|uma\s+vez|ao\s+consumir|ao\s+ingerir|cena\s+de\s+a[çc][ãa]o|quando\s+(?:recebe|fizer|faz|realizar))/i.test(text);
  if (mestreCuca) {
    if (out.testDie) out.testDie = `${out.testDie}+1`;
    for (const k of ['tempPV', 'tempPM', 'restPV', 'restPM']) if (out[k]) out[k] += 1;
  }
  return out;
}

/** A comida tem algum benefício (é um "prato especial")? Ração, refeição e bebida comuns não têm. */
export const isSpecialFood = b => !!(b && (b.testDie || b.tempPV || b.tempPM || b.restPV || b.restPM || b.reminder));

/** Linhas curtas do benefício, para cartões e para a janela. */
export function benefitLines(b) {
  const out = [];
  if (!b) return out;
  if (b.testDie) out.push(`+${b.testDie} em um teste à sua escolha hoje`);
  if (b.tempPV) out.push(`+${b.tempPV} PV temporários`);
  if (b.tempPM) out.push(`+${b.tempPM} PM temporários`);
  if (b.restPV) out.push(`+${b.restPV} PV por nível na próxima noite de sono`);
  if (b.restPM) out.push(`+${b.restPM} PM por nível na próxima noite de sono`);
  if (!out.length && b.reminder) out.push('Efeito descrito no texto, até o fim do dia');
  return out;
}

export const DAY_SECONDS = 86400;
export const FOOD_FLAG = 'food';

/**
 * Efeitos ativos da refeição do dia (dados para createEmbeddedDocuments('ActiveEffect')).
 * - um efeito "do dia", que guarda o benefício (o descanso lê `restPV`/`restPM` dele);
 * - se houver dado de bônus, um efeito opcional "no uso" para testes, que aparece desmarcado na janela de rolagem do sistema.
 */
export function foodEffects({ name, img = '', description = '', benefit, changes = [], worldTime = 0, origin = null, moduleId = 't20-toolkit' }) {
  const until = worldTime + DAY_SECONDS;
  const duration = { seconds: DAY_SECONDS, startTime: worldTime };
  const flag = extra => ({ [moduleId]: { [FOOD_FLAG]: { name, until, ...extra } } });
  const lines = benefitLines(benefit);
  const out = [{
    name: `Refeição do dia: ${name}`, img: img || 'icons/consumables/food/bowl-stew-brown.webp', origin, disabled: false, transfer: false,
    duration, changes, description: `${lines.length ? `<p><b>${lines.join('; ')}.</b></p>` : ''}${description}`,
    flags: flag({ day: true, restPV: benefit?.restPV || 0, restPM: benefit?.restPM || 0, tempPV: benefit?.tempPV || 0, tempPM: benefit?.tempPM || 0 })
  }];
  if (benefit?.testDie) {
    out.push({
      name: `${name}: +${benefit.testDie} em um teste (hoje)`, img: img || 'icons/svg/upgrade.svg', origin, disabled: true, transfer: false,
      duration, changes: [{ key: 'roll', mode: 2, value: benefit.testDie, priority: 0 }],
      description: '<p>Marque na janela da rolagem quando quiser usar. Vale um teste: depois de usar, apague este efeito.</p>',
      flags: { ...flag({ option: true }), tormenta20: { onuse: true, skill: true, attack: true, ability: true, durationScene: false } }
    });
  }
  return out;
}

/** Valor da flag de comida de um efeito (ou null). */
export const foodFlag = (effect, moduleId = 't20-toolkit') => effect?.flags?.[moduleId]?.[FOOD_FLAG] ?? null;

/** Efeitos de comida vencidos em `worldTime`. */
export const expiredFood = (effects, worldTime, moduleId = 't20-toolkit') =>
  [...(effects ?? [])].filter(e => { const f = foodFlag(e, moduleId); return f && Number(f.until) <= worldTime; });

/** Bônus de descanso das comidas do dia: { pv, pm, ids } (ids = efeitos que já deram o bônus e saem depois do descanso). */
export function restBonus(effects, moduleId = 't20-toolkit') {
  let pv = 0, pm = 0;
  const ids = [];
  for (const e of effects ?? []) {
    const f = foodFlag(e, moduleId);
    if (!f?.day || f.restUsed || (!f.restPV && !f.restPM)) continue;
    pv += Number(f.restPV) || 0;
    pm += Number(f.restPM) || 0;
    ids.push(e.id);
  }
  return { pv, pm, ids };
}

/** Pontos temporários depois de comer: não somam com os que já tem, fica o maior. */
export const tempAfter = (current, gain) => Math.max(Number(current) || 0, Number(gain) || 0);

/** Item crafted: nome final e flags. `unstable` = Catalizador Instável (só até o fim da cena). */
export function craftedName(name, { unstable = false } = {}) {
  return unstable ? `${name} (instável)` : name;
}

/* ---------- poções e pergaminhos (parte b) ---------- */

/**
 * Itens de uso único (JdA p. 333, "Fabricando itens mágicos"):
 * - escolha uma magia ou fórmula que você conheça; poções só com magias que tenham como alvo uma criatura ou objeto,
 *   ou que tenham efeito em área;
 * - preço = T$ 30 × (custo em PM)² (mínimo 1 PM); CD para fabricar = 20 + custo em PM;
 * - poções podem receber aprimoramentos, até o limite de gasto de PM, como ao lançar a magia (preço e CD ajustados);
 *   pergaminhos não, mas quem ativa o pergaminho pode aplicá-los (pagando).
 * Matéria-prima (um terço do preço), um dia de trabalho e duas unidades com −5 seguem a regra de Ofício (JdA p. 121).
 * Poderes (JdA p. 131, 37, 38 e 69): Escrever Pergaminho (Ofício escriba, qualquer círculo); Tinta do Mago (Mago: como
 * Escrever Pergaminho; com os dois, custo pela metade); Preparar Poção (Ofício alquimista, 1º e 2º círculos);
 * Caldeirão do Bruxo (como Preparar Poção; com os dois, até o 5º círculo); Alquimista Iniciado (fórmulas de 1º e 2º
 * círculos); Mestre Alquimista (fórmulas de qualquer círculo).
 */
export const MAGIC_PRICE_FACTOR = 30;
export const MAGIC_BASE_DC = 20;
/** Custo em PM por círculo (JdA p. 171), para magias sem custo gravado. */
export const CIRCLE_PM = Object.freeze({ 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 });

/** Custo em PM da magia: `system.ativacao.custo`, ou o padrão do círculo. */
export function spellPM(system = {}) {
  const custo = Number(system?.ativacao?.custo);
  if (Number.isFinite(custo) && custo > 0) return custo;
  return CIRCLE_PM[Number(system?.circulo)] ?? 1;
}

/** Preço em T$ de uma poção ou pergaminho com `pm` PM. */
export const magicPrice = pm => MAGIC_PRICE_FACTOR * Math.max(1, Number(pm) || 0) ** 2;
/** CD de Ofício para fabricar uma poção ou pergaminho com `pm` PM. */
export const magicDC = pm => MAGIC_BASE_DC + Math.max(0, Number(pm) || 0);

/**
 * A magia pode virar poção? Precisa ter alvo (criatura ou objeto) ou área. Magias só de efeito
 * (convocações, criações) ou sem alvo ficam de fora.
 */
export function potionAllowed(system = {}) {
  const alvo = String(system?.alvo ?? '').trim();
  const area = String(system?.area ?? '').trim();
  return !!(alvo || area);
}

/** Nome do item como o sistema faz ao preparar poções: Granada (área), Óleo (alvo objeto), Poção. */
export function potionLabel(system = {}) {
  if (String(system?.area ?? '').trim()) return 'Granada';
  if (/objeto/i.test(String(system?.alvo ?? ''))) return 'Óleo';
  return 'Poção';
}

/**
 * O que a ficha permite fabricar. `powers`: nomes dos poderes (comparados sem acento).
 * Devolve { scroll, scrollHalf, potionCircle, sources: { scroll: [...], potion: [...] } }.
 */
export function magicRights(powers = []) {
  const set = new Set([...powers].map(n => String(n ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()));
  const has = n => set.has(n);
  const escrever = has('escrever pergaminho');
  const tinta = has('tinta do mago');
  const copista = has('copista');
  const potionSources = [];
  let potionCircle = 0;
  if (has('preparar pocao')) { potionCircle = Math.max(potionCircle, 2); potionSources.push('Preparar Poção'); }
  // Caldeirão do Bruxo (JdA p. 38): como Preparar Poção; com os dois, poções de até 5º círculo.
  if (has('caldeirao do bruxo')) { potionCircle = Math.max(potionCircle, has('preparar pocao') ? 5 : 2); potionSources.push('Caldeirão do Bruxo'); }
  if (has('alquimista iniciado')) { potionCircle = Math.max(potionCircle, 2); potionSources.push('Alquimista Iniciado'); }
  if (has('mestre alquimista')) { potionCircle = 5; potionSources.push('Mestre Alquimista'); }
  return {
    scroll: escrever || tinta || copista,
    scrollHalf: escrever && tinta,
    scrollDouble: escrever && copista, // Deuses de Arton p. 40: o dobro ao mesmo tempo, sem a penalidade
    psicografia: has('psicografia'),
    zelador: has('zelador dos vinhedos'),
    abadia: has('cozinheiro da abadia'),
    potionCircle,
    sources: { scroll: [escrever ? 'Escrever Pergaminho' : '', tinta ? 'Tinta do Mago' : '', copista ? 'Copista' : ''].filter(Boolean), potion: potionSources }
  };
}

/** Aprimoramentos da magia que uma poção pode receber: efeitos "no uso" com custo em PM positivo. */
export function spellAugments(effects = []) {
  const out = [];
  for (const e of effects ?? []) {
    const f = e?.flags?.tormenta20;
    if (!f?.onuse) continue;
    const cost = Number(f.custo);
    if (!Number.isFinite(cost) || cost <= 0) continue;
    out.push({ id: e._id ?? e.id, name: String(e.name ?? '').trim(), cost, repeat: !!f.aumenta });
  }
  return out;
}

/**
 * Custo em PM de uma poção com aprimoramentos. `chosen`: { id: vezes }.
 * Devolve { pm, extra, list: [{ id, name, cost, times }] }.
 */
export function augmentedPM(basePM, augments = [], chosen = {}) {
  const list = [];
  let extra = 0;
  for (const a of augments) {
    const times = Math.max(0, Math.floor(Number(chosen?.[a.id]) || 0));
    if (!times) continue;
    const n = a.repeat ? times : 1;
    extra += a.cost * n;
    list.push({ ...a, times: n });
  }
  return { pm: (Number(basePM) || 0) + extra, extra, list };
}

/**
 * Receita de poção ou pergaminho a partir de uma magia da ficha ({ id, uuid, name, img, system, effects }).
 * `kind`: 'pocao' | 'pergaminho'. `chosen`: aprimoramentos (só poção).
 */
export function magicRecipe(spell, kind, { chosen = {}, psico = false, drink = false } = {}) {
  const k = KINDS[kind];
  if (!k?.magic) return null;
  const system = spell?.system ?? {};
  const basePM = spellPM(system);
  const augments = kind === 'pocao' ? spellAugments(spell?.effects) : [];
  const aug = augmentedPM(basePM, augments, kind === 'pocao' ? chosen : {});
  const label = drink ? 'Bebida' : kind === 'pocao' ? potionLabel(system) : 'Pergaminho';
  const price = magicPrice(aug.pm);
  return {
    kind, kindLabel: kind === 'pocao' ? label : k.label, skill: drink ? 'cozi' : k.skill, dc: magicDC(aug.pm) + (psico ? PSICO_DC : 0), notes: psico ? ['Psicografia: magia que você não conhece, CD +5.'] : drink ? ['Zelador dos Vinhedos: beber é uma ação padrão.'] : [], substitutes: [], psico, drink,
    price, priced: true, spellId: spell?.id ?? spell?._id ?? null, spellName: spell?.name ?? '', circle: Number(system.circulo) || 1,
    basePM, pm: aug.pm, augments, chosen: aug.list,
    name: `${label} de ${spell?.name ?? ''}`, img: spell?.img ?? '', description: system?.description?.value ?? '',
    potionOk: potionAllowed(system), oneCreature: oneCreature(system), divine: ['div', 'uni'].includes(system.tipo)
  };
}

/** Pode fabricar esta receita mágica com estes direitos? Devolve { ok, reason }. */
export function magicAllowed(recipe, rights) {
  if (recipe.psico) {
    if (!rights.psicografia) return { ok: false, reason: 'Precisa de Psicografia.' };
    if (!recipe.divine) return { ok: false, reason: 'Psicografia só serve para magias divinas.' };
    if (rights.divineCircle !== undefined && recipe.circle > rights.divineCircle) return { ok: false, reason: `Você tem acesso a magias até o ${rights.divineCircle}º círculo.` };
    return { ok: true, reason: '' };
  }
  if (recipe.drink) {
    if (!rights.zelador) return { ok: false, reason: 'Precisa de Zelador dos Vinhedos.' };
    return recipe.oneCreature ? { ok: true, reason: '' } : { ok: false, reason: 'Zelador dos Vinhedos só serve para magias com alvo 1 criatura.' };
  }
  if (recipe.kind === 'pergaminho') {
    return rights.scroll ? { ok: true, reason: '' } : { ok: false, reason: 'Precisa de Escrever Pergaminho (ou Tinta do Mago, ou Copista).' };
  }
  if (!recipe.potionOk) return { ok: false, reason: 'Poções só com magias que tenham alvo (criatura ou objeto) ou área.' };
  if (!rights.potionCircle) return { ok: false, reason: 'Precisa de Preparar Poção (ou Alquimista Iniciado).' };
  if (recipe.circle > rights.potionCircle) return { ok: false, reason: `Seus poderes fabricam poções até o ${rights.potionCircle}º círculo.` };
  return { ok: true, reason: '' };
}

/** Matéria-prima de poção ou pergaminho (TC): um terço do preço; metade com Tinta do Mago + Escrever Pergaminho (pergaminhos). */
export function magicMaterialCost(recipe, { units = 1, rights = null, unstable = false } = {}) {
  const half = unstable || (recipe.kind === 'pergaminho' && !!rights?.scrollHalf);
  return materialCost(recipe.price, { units, half });
}

/** Rótulo curto dos aprimoramentos escolhidos, para o nome e para empilhar. */
export const augmentTag = list => (list ?? []).map(a => `${a.id}x${a.times}`).sort().join(',');

/**
 * Soma ao dano/cura da magia o que os aprimoramentos escolhidos acrescentam (mudança "dano", modo somar).
 * `rolls`: system.rolls da magia (cópia). Devolve { rolls, baked: Set de ids de efeitos absorvidos }.
 */
export function bakeDamage(rolls = [], effects = [], chosen = []) {
  const out = (rolls ?? []).map(r => ({ ...r, parts: (r.parts ?? []).map(p => [...p]) }));
  const baked = new Set();
  const target = out.find(r => r.type === 'dano' && r.parts?.[0]?.[0]);
  if (!target) return { rolls: out, baked };
  for (const c of chosen) {
    const e = (effects ?? []).find(x => (x._id ?? x.id) === c.id);
    const changes = e?.changes ?? [];
    if (!changes.length || !changes.every(ch => ch.key === 'dano' && [0, 2].includes(Number(ch.mode)))) continue;
    for (let i = 0; i < c.times; i++) for (const ch of changes) target.parts[0][0] = `${target.parts[0][0]}+${String(ch.value).replace(/^\+/, '')}`;
    baked.add(c.id);
  }
  return { rolls: out, baked };
}

/* ---------- planejar: lista de itens a fabricar (parte d) ---------- */

/** Horas de trabalho de uma linha da lista: pratos 1 hora, o resto 1 dia (8 horas de trabalho). */
export const WORKDAY_HOURS = 8;
export const planHours = (recipe, { fast = false } = {}) => (craftSeconds(recipe, { fast }) <= 3600 ? 1 : WORKDAY_HOURS);

/**
 * Totais da lista: `rows` = [{ cost (TC), hours, chance (0–100) }].
 * Devolve { cost, hours, days, rest, expected } — `days` e `rest` em dias de 8 horas; `expected` = sucessos esperados.
 */
export function planTotals(rows = []) {
  const cost = rows.reduce((s, r) => s + (Number(r.cost) || 0), 0);
  const hours = rows.reduce((s, r) => s + (Number(r.hours) || 0), 0);
  const expected = rows.reduce((s, r) => s + (Number(r.chance) || 0) / 100, 0);
  return { cost, hours, days: Math.floor(hours / WORKDAY_HOURS), rest: hours % WORKDAY_HOURS, expected: Math.round(expected * 10) / 10 };
}

/** "2 dias e 3 horas de trabalho". */
export function planTimeText({ days = 0, rest = 0 } = {}) {
  const parts = [days ? `${days} dia${days > 1 ? 's' : ''}` : '', rest ? `${rest} hora${rest > 1 ? 's' : ''}` : ''].filter(Boolean);
  return parts.length ? `${parts.join(' e ')} de trabalho` : 'sem tempo';
}

/**
 * Tempo da lista no relógio do mundo, em segundos: cada dia de trabalho ocupa um dia inteiro (como ao fabricar
 * um item só) e as horas que sobram contam como horas.
 */
export const planSeconds = ({ days = 0, rest = 0 } = {}) => days * DAY_SECONDS + rest * 3600;

/** Escolher 10 quando já basta; senão rolar. */
export const planTake = (dc, bonus) => (10 + (Number(bonus) || 0) >= (Number(dc) || 0) ? 'ten' : 'roll');
