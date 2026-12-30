/**
 * Texto de pré-requisito dos poderes: achar na descrição e separar em partes. Funções puras.
 * A checagem contra a ficha fica em planner/prereq-rules.js.
 */
import { fold, plainText } from './t20.js';

/** "Pré-requisito(s):" em qualquer grafia dos compêndios; "Requisito(s):" só com maiúscula (Dragão Brasil), para não pegar frase comum. */
const LABEL = /(?:[Pp]r[ée]-?\s?[Rr]equis+itos?|(?<![\p{L}-])Requisitos?)\s*:\s*/gu;
/** Até o ponto final, sem parar em número ("T$ 100.000") nem em abreviação ("p. 230"). */
const BODY = /^(?:[^.\n]|\.(?=\d)|(?<=(?:^|[^\p{L}])(?:p|pp|pág|pag|ex|cap))\.)*/u;

/** Descrição sem HTML nem marcação de link do Foundry; cada parágrafo numa linha. */
const lines = html => String(html ?? '')
  .replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, (m, label) => label ?? '')
  .split(/<\/(?:p|li|div|h\d|td|tr)>|<br\s*\/?>/i).map(plainText).filter(Boolean).join('\n');

/** Extrai o texto de pré-requisitos de uma descrição HTML ('' = não tem). */
export function prerequisiteText(html) {
  const text = lines(html);
  // Poder com lista de opções, cada uma com o seu (Dádiva das Guildas): o do poder é o último.
  const at = [...text.matchAll(LABEL)].at(-1);
  if (!at) return '';
  return text.slice(at.index + at[0].length).match(BODY)[0].replace(/\s+/g, ' ').trim();
}

/** Texto simples de uma descrição sem o trecho de pré-requisitos (que as listas mostram à parte). */
export const withoutPrerequisites = text => String(text ?? '').replace(/(?:[Pp]r[ée]-?\s?[Rr]equis+itos?|(?<![\p{L}-])Requisitos?)\s*:.*$/su, '').trim();

const SKILLS = new Set(['acrobacia', 'adestramento', 'atletismo', 'atuacao', 'cavalgar', 'conhecimento', 'cura', 'diplomacia', 'enganacao', 'fortitude', 'furtividade', 'guerra',
  'iniciativa', 'intimidacao', 'intuicao', 'investigacao', 'jogatina', 'ladinagem', 'luta', 'misticismo', 'nobreza', 'oficio', 'percepcao', 'pilotagem', 'pontaria', 'reflexos',
  'religiao', 'sobrevivencia', 'vontade']);
/** Nome de perícia do livro, com ou sem o complemento ("Ofício (armeiro)"). */
export const isSkillName = v => SKILLS.has(fold(v).replace(/\s*[(:].*$/, '').trim());

/** Quebra nos separadores que estão fora de parênteses: [{ text, sep }] (`sep` = o que vem antes). */
function splitOutside(text, re) {
  const out = [];
  let depth = 0, start = 0, sep = '';
  for (let i = 0; i < text.length; i++) {
    if ('([{'.includes(text[i])) depth++;
    else if (')]}'.includes(text[i])) depth = Math.max(0, depth - 1);
    else if (!depth) {
      re.lastIndex = i;
      const m = re.exec(text);
      if (m) { out.push({ text: text.slice(start, i).trim(), sep }); sep = m[0]; i += m[0].length - 1; start = i + 1; }
    }
  }
  out.push({ text: text.slice(start).trim(), sep });
  return out.filter(x => x.text);
}

/** O que pode vir depois de um " e " minúsculo e ser uma parte nova ("... e dois outros poderes da distinção"). */
const PART_START = 'treinad[oa] em |devot[oa] |profici|lançar |habilidade |capacidade de |capaz de |possuir |não (?:ser|possuir) |(?:um|uma|dois|duas|três|quatro|cinco|seis) (?:outr[oa]s? )?poder(?:es)? ';
const AND = new RegExp(`\\s*[,;]\\s*(?:e\\s+(?=${PART_START}))?|\\s+e\\s+(?=[A-ZÁÉÍÓÚÂÊÔ0-9]|${PART_START})`, 'uy');
const OR = /\s+ou\s+(?!(?:menor|maior|mais|superior|semelhante|similar)(?![\p{L}]))/uy;

/**
 * Começo que vale para os nomes seguintes: "treinado em Luta e Vontade", "devoto de Marah ou Lena", "5º nível de clérigo ou frade".
 * `orOnly`: só depois de "ou", nunca depois de vírgula.
 */
const LEADS = [
  { re: /^(?:treinad[oa]|treinamento) em /i, member: isSkillName },
  { re: /^(?:n[ãa]o ser )?devot[oa] d[eoa]s? /i, names: true, member: v => /^[A-ZÁÉÍÓÚÂÊÔ][\p{L}'’ -]*$/u.test(v) },
  { re: /^\d+\s*[ºo°ª]?\s+n[íi]vel de /i, orOnly: true, member: v => /^[\p{Ll} -]+$/u.test(v) && !/^modelo /.test(v) },
  { re: /^dobra d[eoa] /i, member: v => /^(?:d[eoa] )?[\p{Ll}]+$/u.test(v) },
  { re: /^arma ancestral (?:de )?/i, member: v => /^[\p{Ll}]+$/u.test(v) }
];
const leadOf = text => { for (const l of LEADS) { const m = text.match(l.re); if (m) return { text: m[0], member: l.member, names: l.names, orOnly: l.orOnly }; } return null; };
const withLead = (lead, v) => lead.text + v.replace(/^d[eoa] /, '');
const BARE = /^[\p{Ll}'’-]+$/u;

/**
 * Separa o texto em partes que têm de ser cumpridas, cada uma com as alternativas ("A ou B").
 * `isPower(nome)`: diz se o nome é de um poder, para não quebrar "Bater e Correr" ou "Estou Bem, Pessoal!".
 * @returns {{ text:string, alts:string[], not:boolean }[]}  `not`: "não ser devoto de A ou B" (nenhuma pode valer)
 */
export function splitPrerequisites(text, isPower = () => false) {
  const raw = splitOutside(String(text ?? '').trim(), AND);
  // 1) nomes de poder com vírgula ou "e" voltam a ser um só
  const tokens = [];
  for (let i = 0; i < raw.length; i++) {
    let end = i, joined = raw[i].text, acc = joined;
    for (let j = i + 1; j < Math.min(raw.length, i + 4); j++) { acc += raw[j].sep + raw[j].text; if (isPower(acc)) { end = j; joined = acc; } }
    tokens.push(joined);
    i = end;
  }
  // 2) cada parte com as suas alternativas; nomes soltos herdam o começo da parte anterior
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i];
    if (isPower(first)) { out.push({ text: first, alts: [first], not: false }); continue; }
    const alts = splitOutside(first, OR).map(x => x.text);
    const lead = leadOf(alts[0]);
    // Nome de deus se confunde com nome de poder; perícia, classe e elemento não.
    const member = v => (lead ? lead.member(v) && !(lead.names && isPower(v)) : BARE.test(v));
    // "A, B ou C": a lista vai até a parte que tem "ou"; sem "ou" no fim, as perícias são todas exigidas.
    const run = [];
    if (alts.length === 1 && (lead ? !lead.orOnly : BARE.test(first))) {
      for (let j = i + 1; j < tokens.length; j++) {
        const more = splitOutside(tokens[j], OR).map(x => x.text);
        if (!more.every(member)) break;
        run.push(more);
        if (more.length > 1) break;
      }
    }
    const inherit = v => (lead && member(v) ? withLead(lead, v) : v);
    const not = /^n[ãa]o ser devot/i.test(first);
    if (run.length && run.at(-1).length > 1) {
      const names = run.flat();
      out.push({ text: `${[first, ...names.slice(0, -1)].join(', ')} ou ${names.at(-1)}`, alts: [first, ...names.map(inherit)], not });
      i += run.length;
    } else if (run.length && lead) {
      for (const v of [first, ...run.flat().map(inherit)]) out.push({ text: v, alts: [v], not });
      i += run.length;
    } else out.push({ text: first, alts: alts.map((a, k) => (k ? inherit(a) : a)), not });
  }
  return out;
}

const ATTR_KEYS = { for: 'for', forca: 'for', des: 'des', destreza: 'des', con: 'con', constituicao: 'con', int: 'int', inteligencia: 'int', sab: 'sab', sabedoria: 'sab', car: 'car', carisma: 'car' };
/** "For 2", "Força 4", "Car 1 (13 na escala antiga)", "Car –1 ou menor" → { attr, min } ou { attr, max }; null = não é atributo. */
export function parseAttribute(text) {
  const m = fold(text).replace(/\s*\([^)]*\)\s*$/, '').replace(/[–—−]/g, '-').match(/^([a-z]+)\s*(-?\d+)(\s+ou menor)?$/);
  const attr = m && Object.hasOwn(ATTR_KEYS, m[1]) ? ATTR_KEYS[m[1]] : null;
  return attr ? { attr, [m[3] ? 'max' : 'min']: Number(m[2]) } : null;
}
