/**
 * Regras do Planejador (funções puras).
 * - Ganhos por nível de classe vêm de PROGRESSION (livro), com itens do compêndio ligados por nome.
 * - "Poder de <classe>" pode ser trocado por um poder geral (JdA, cap. 2: poderes gerais).
 * - Pré-requisitos dos poderes: planner/prereq-rules.js (reexportado aqui).
 */
import { PROGRESSION as BOOK_PROGRESSION } from './progression.js';
import { DB_PROGRESSION } from './progression-db.js';
import { fold, plainText } from '../core/t20.js';

export { prerequisiteText, evaluatePrerequisites, evaluatePower, partKind, missingParts, powerForPart, racePowerOk, FIXED_PART_KINDS } from './prereq-rules.js';

const PROGRESSION = Object.freeze({ ...BOOK_PROGRESSION, ...DB_PROGRESSION });

/** Classes com tabela de progressão (14 do JdA + variantes de Heróis/Deuses de Arton e da Dragão Brasil). */
export const BASE_CLASSES = Object.freeze(Object.keys(PROGRESSION));

function entryFor(className) {
  const key = BASE_CLASSES.find(c => fold(c) === fold(className));
  return key ? PROGRESSION[key] : null;
}

/** Poderes da classe básica que a variante não pode escolher (Usurpador: HA p. 41; Miragem do caçador: DB #231). */
export const EXCLUDED_CLASS_POWERS = Object.freeze({
  usurpador: ['conhecimento magico'],
  // DB #231 p. 14. Escaramuça Distante não entra: a revista a escreveu para esta variante.
  'miragem (cacador)': ['escaramuca', 'escaramuca superior']
});

/** No compêndio o nome traz a classe ("Conhecimento Mágico (Clérigo)"): compara pelo começo do nome. */
export const excludedPower = (className, powerKey) => (EXCLUDED_CLASS_POWERS[fold(className)] ?? []).some(k => powerKey === k || String(powerKey).startsWith(`${k} (`));

/** Poder que pode ser escolhido mais de uma vez ("pode escolher este poder outras vezes", "quantas vezes quiser"). */
export function isRepeatable(html) {
  const text = plainText(html).replace(/\s+/g, ' '); // o compêndio escreve "v&aacute;rias"
  return /escolher (?:este|esse|esta|essa) (?:poder|b[êe]n[çc][ãa]o|habilidade) (?:outras vezes|v[aá]rias vezes|quantas vezes quiser|mais de uma vez)/i.test(text);
}

const AUMENTO = { forca: 'for', destreza: 'des', constituicao: 'con', inteligencia: 'int', sabedoria: 'sab', carisma: 'car' };
/** "Aumento de Atributo (Força)" → 'for'; o genérico → null. */
export const aumentoAttr = name => { const m = fold(name).match(/^aumento de atributo \((\w+)\)/); return m ? AUMENTO[m[1]] ?? null : null; };
/** Patamar do nível: 1 iniciante, 2 veterano, 3 campeão, 4 lenda. */
export const tierOf = level => (level <= 4 ? 1 : level <= 10 ? 2 : level <= 16 ? 3 : 4);

/** Tabela de níveis da classe (ou null). */
export function progressionFor(className) {
  return entryFor(className)?.levels ?? null;
}

/** Classe básica da variante (ex.: Necromante → Arcanista) e livro de origem. */
export function classInfo(className) {
  const e = entryFor(className);
  return e ? { variantOf: e.variantOf ?? null, source: e.source ?? '' } : null;
}

/**
 * Perícias da classe: as do item de classe; se estiverem vazias (as variantes do suplemento vêm sem texto),
 * usa as do livro guardadas na progressão.
 */
export function classSkills(className, itemSkills) {
  if (itemSkills?.inatas && String(itemSkills.inatas).trim()) return itemSkills;
  const s = entryFor(className)?.skills;
  return s ? { inatas: s.inatas ?? '', numero: s.numero ?? 0 } : (itemSkills ?? { inatas: '', numero: 0 });
}

/** Ganhos de um nível de classe, cada um com um id estável para guardar a escolha. */
export function gainsAt(className, classLevel) {
  const row = progressionFor(className)?.[classLevel];
  if (!row) return { text: '', gains: [], modeled: false };
  return { text: row.text, modeled: true, gains: row.gains.map((g, i) => ({ ...g, id: `${g.kind}-${i}` })) };
}

/**
 * Escolhas de um nível do plano postas nas vagas que o nível tem hoje. Trocar a classe de um nível do meio muda o nível
 * de classe dos seguintes, e a vaga de poder deles troca de id (`power-0` vira `power-1`): sem isto a escolha sumia da
 * tela e continuava contando. A escolha sem vaga vai para a primeira vaga livre do mesmo tipo; sem nenhuma, sai.
 * `null` gravado é vaga esvaziada pelo jogador e não recebe nada.
 * @param {{picks?:object, sub?:object}} entry
 * @param {{id:string, kind:string}[]} gains  de gainsAt
 */
export function fitPicks(entry, gains) {
  const ids = new Set(gains.map(g => g.id));
  const lost = Object.keys(entry?.picks ?? {}).filter(id => /^(power|path)-\d+$/.test(id) && !ids.has(id));
  if (!lost.length) return entry;
  const picks = { ...entry.picks }, sub = { ...entry.sub };
  for (const id of lost.sort()) {
    const free = picks[id] && id.startsWith('power-') ? gains.find(g => g.kind === 'power' && !(g.id in picks)) : null;
    if (free) { picks[free.id] = picks[id]; if (sub[id]) sub[free.id] = sub[id]; }
    delete picks[id];
    delete sub[id];
  }
  return { ...entry, picks, sub };
}

/**
 * Linha do tempo: níveis já na ficha + níveis planejados.
 * @param {{name:string, level:number}[]} sheetClasses
 * @param {Record<string,{cls:string}>} planned  por nível de personagem
 * @returns {{level:number, cls:string|null, classLevel:number|null, done:boolean}[]}
 */
export function buildTimeline(sheetClasses, planned, max = 20) {
  const current = sheetClasses.reduce((s, c) => s + c.level, 0);
  const counts = Object.fromEntries(sheetClasses.map(c => [fold(c.name), c.level]));
  const rows = [];
  for (let lvl = 1; lvl <= max; lvl++) {
    if (lvl <= current) { rows.push({ level: lvl, cls: null, classLevel: null, done: true }); continue; }
    const cls = planned?.[lvl]?.cls ?? null;
    let classLevel = null;
    if (cls) { counts[fold(cls)] = (counts[fold(cls)] ?? 0) + 1; classLevel = counts[fold(cls)]; }
    rows.push({ level: lvl, cls, classLevel, done: false });
  }
  return rows;
}
