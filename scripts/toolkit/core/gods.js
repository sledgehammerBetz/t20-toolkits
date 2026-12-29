/**
 * Devotos dos 20 deuses maiores (Tormenta20 JdA, cap. 1, "Divindades"). Funções puras.
 * Regra: para ser devoto, a raça OU a classe precisa estar na lista do deus.
 * Humanos e clérigos podem ser devotos de qualquer deus. Clérigo, druida e paladino são devotos obrigatoriamente.
 * Usurpador (Inimigo dos Deuses) não pode ter devoção.
 * Raças de suplemento com linha "Devotos" no livro entram nas listas (raças de Ameaças de Arton, as quatro do Bestiário
 * de Arton e o Danim da DB #196 p. 36). As que o livro deixa seguir qualquer deus estão em ANY_GOD_RACES. Os deuses
 * menores citados por essas raças estão em minor-gods.js. Glórienn, Keenn, Ragnar e Tauron só entram com a época da
 * campanha (regra da mesa), no lugar dos deuses que ainda não tinham ascendido.
 * Devoções Abertas (Heróis de Arton p. 281, regra da mesa), em quatro modos:
 *   'off'   — livro: raça OU classe na lista;
 *   'race'  — qualquer raça: a raça deixa de contar e a CLASSE precisa estar na lista (clérigo: qualquer deus);
 *   'class' — qualquer classe: a classe deixa de contar e a RAÇA precisa estar na lista (humano: qualquer deus);
 *   'both'  — qualquer personagem, qualquer deus (é o modo do livro: todos têm a liberdade do humano).
 * Em TODOS os modos, druida e paladino continuam presos à lista da classe (CLASS_GODS; deuses menores: a lista
 * de classes do deus). O humano do JdA p. 96 pode seguir qualquer deus, mas o paladino humano só escolhe da
 * lista do paladino; Devoções Abertas dá a todos a liberdade do humano, não mais que isso (STR, DB #217 p. 15).
 * Variantes de classe contam como a classe base (ex.: Necromante → Arcanista).
 * Classes devotas (JdA p. 57, 61 e 82): recebem dois poderes concedidos; druida e paladino só seguem os deuses
 * da sua lista; clérigo pode cultuar o Panteão, paladino pode ser paladino do bem e druida pode ser druida de Arton
 * (Deuses de Arton p. 27), sem poder concedido.
 */
import { fold } from './t20.js';
import { minorGod, minorGodPm, raceInList } from './minor-gods.js';

export const DEVOTEES = Object.freeze({
  'Aharadak': { any: true, note: 'A Tormenta aceita todos.' },
  'Allihanna': { races: ['Dahllan', 'Elfo', 'Sílfide', 'Orc', 'Tabrachi', 'Ogro', 'Centauro', 'Gnoll', 'Elfo-do-Mar', 'Nagah', 'Elfo-do-Gelo', 'Manotauro'], classes: ['Bárbaro', 'Caçador', 'Druida'] },
  'Arsenal': { races: ['Anão', 'Minotauro', 'Kallyanach', 'Orc', 'Ogro', 'Bugbear', 'Hobgoblin', 'Kaijin', 'Nezumi', 'Tengu', 'Yidishan', 'Elfo-do-Mar'], classes: ['Bárbaro', 'Cavaleiro', 'Guerreiro', 'Lutador'] },
  'Azgher': { races: ['Aggelus', 'Qareen', 'Salamandra'], classes: ['Arcanista', 'Bárbaro', 'Caçador', 'Cavaleiro', 'Guerreiro', 'Nobre', 'Paladino'] },
  'Hyninn': { races: ['Hynne', 'Goblin', 'Sílfide', 'Gnoll', 'Kappa', 'Harpia', 'Elfo-do-Mar', 'Nagah', 'Lâmia'], classes: ['Bardo', 'Bucaneiro', 'Ladino', 'Inventor', 'Nobre'] },
  'Kallyadranoch': { races: ['Elfo', 'Medusa', 'Sulfure', 'Kallyanach', 'Kobolds', 'Nagah', 'Finntroll', 'Elfo-do-Gelo', 'Lâmia', 'Salamandra'], classes: ['Arcanista', 'Cavaleiro', 'Guerreiro', 'Lutador', 'Nobre'] },
  'Khalmyr': { races: ['Aggelus', 'Anão', 'Kobolds', 'Tengu'], classes: ['Cavaleiro', 'Guerreiro', 'Nobre', 'Paladino'] },
  'Lena': { races: ['Dahllan', 'Qareen', 'Kobolds', 'Kappa'], classes: ['Nobre', 'Paladino'] },
  'Lin-Wu': { races: ['Anão', 'Kaijin', 'Kappa', 'Tengu'], classes: ['Cavaleiro', 'Guerreiro', 'Nobre', 'Paladino'] },
  'Marah': { races: ['Aggelus', 'Elfo', 'Hynne', 'Qareen', 'Gnoll', 'Elfo-do-Gelo'], classes: ['Bardo', 'Nobre', 'Paladino'] },
  'Megalokk': { races: ['Goblin', 'Medusa', 'Minotauro', 'Sulfure', 'Trog', 'Kallyanach', 'Kobolds', 'Orc', 'Tabrachi', 'Ogro', 'Bugbear', 'Hobgoblin', 'Centauro', 'Gnoll', 'Nezumi', 'Harpia', 'Yidishan', 'Elfo-do-Mar', 'Nagah', 'Finntroll', 'Elfo-do-Gelo', 'Manotauro'], classes: ['Bárbaro', 'Caçador', 'Druida', 'Lutador'] },
  'Nimb': { races: ['Goblin', 'Qareen', 'Sílfide', 'Orc', 'Tabrachi', 'Gnoll', 'Yidishan'], classes: ['Arcanista', 'Bárbaro', 'Bardo', 'Bucaneiro', 'Inventor', 'Ladino'] },
  'Oceano': { races: ['Dahllan', 'Hynne', 'Minotauro', 'Sereia/Tritão', 'Kappa', 'Elfo-do-Mar'], classes: ['Bárbaro', 'Bucaneiro', 'Caçador', 'Druida'] },
  'Sszzaas': { races: ['Medusa', 'Tabrachi', 'Nagah', 'Finntroll', 'Lâmia', 'Manotauro'], classes: ['Arcanista', 'Bardo', 'Bucaneiro', 'Inventor', 'Ladino', 'Nobre'] },
  'Tanna-Toh': { races: ['Golem', 'Kliren', 'Tengu', 'Danim'], classes: ['Arcanista', 'Bardo', 'Inventor', 'Nobre', 'Paladino'] },
  'Tenebra': { races: ['Anão', 'Medusa', 'Qareen', 'Osteon', 'Sulfure', 'Trog', 'Kobolds', 'Orc', 'Tabrachi', 'Ogro', 'Bugbear', 'Hobgoblin', 'Gnoll', 'Nezumi', 'Harpia', 'Nagah', 'Finntroll'], classes: ['Arcanista', 'Bardo', 'Druida', 'Ladino'] }, // Druida: Dragão Brasil 204 / Deuses de Arton
  'Thwor': { any: true, note: 'Qualquer duyshidakk: o devoto precisa fazer parte do povo duyshidakk, seja qual for a raça (confirme com o mestre).' },
  'Thyatis': { races: ['Aggelus', 'Salamandra', 'Danim'], classes: ['Cavaleiro', 'Guerreiro', 'Inventor', 'Lutador', 'Paladino'] },
  'Valkaria': { any: true, note: 'Membros de todas as classes podem ser devotos de Valkaria.' },
  'Wynna': { races: ['Elfo', 'Golem', 'Qareen', 'Sílfide', 'Kallyanach', 'Tengu', 'Nagah', 'Danim'], classes: ['Arcanista', 'Bardo'] }
});

/** Deuses do Panteão antigo (A Libertação de Valkaria p. 12 a 14, Guerra Artoniana p. 12 e 13). `only`: nem humanos nem clérigos de outra raça. */
export const PAST_GODS = Object.freeze({
  'Glórienn': { only: true, races: ['Elfo'], classes: [], note: 'Só elfos (A Libertação de Valkaria p. 12).' },
  'Keenn': { races: ['Anão', 'Minotauro'], classes: ['Bárbaro', 'Guerreiro', 'Lutador', 'Nobre'] },
  'Ragnar': { races: ['Bugbear', 'Goblin', 'Hobgoblin', 'Ogro', 'Orc'], classes: ['Bárbaro', 'Caçador', 'Guerreiro', 'Ladino'] },
  'Tauron': { races: ['Anão', 'Elfo', 'Medusa', 'Minotauro'], classes: ['Cavaleiro', 'Guerreiro', 'Lutador', 'Paladino'] }
});
/** Época da campanha: que deuses entram e quais ainda não existem. */
export const EPOCHS = Object.freeze({
  atual: Object.freeze({ label: 'Atual', add: Object.freeze([]), remove: Object.freeze([]) }),
  guerra: Object.freeze({ label: 'Guerra Artoniana', add: Object.freeze(['Keenn', 'Ragnar', 'Tauron']), remove: Object.freeze(['Aharadak', 'Arsenal', 'Thwor']) }),
  libertacao: Object.freeze({ label: 'A Libertação de Valkaria', add: Object.freeze(['Glórienn', 'Keenn', 'Ragnar', 'Tauron']), remove: Object.freeze(['Aharadak', 'Arsenal', 'Kallyadranoch', 'Thwor']) })
});
const epochOf = rules => EPOCHS[rules?.epoch] ?? EPOCHS.atual;
/** Lista de deuses maiores na época da mesa. */
export const godsOfEpoch = (gods, rules) => { const e = epochOf(rules); return [...gods.filter(g => !e.remove.includes(g)), ...e.add]; };

/**
 * Raças de suplemento cuja linha "Devotos" diz "Qualquer" (Ameaças de Arton p. 31, 175 e 303). Finntroll: o livro
 * lista Kallyadranoch, Megalokk, Sszzaas e Tenebra, mas o finntroll que rejeita o Império Trollkyrka pode seguir qualquer
 * deus, e o personagem jogador finntroll é sempre um desses (Ameaças de Arton p. 339).
 */
export const ANY_GOD_RACES = Object.freeze(['Meio-Orc', 'Minauro', 'Moreau', 'Finntroll']);

/** Raças do livro básico: as outras (suplementos) não aparecem nas listas e ficam a critério do mestre. */
export const CORE_RACES = Object.freeze(['Humano', 'Anão', 'Dahllan', 'Elfo', 'Goblin', 'Lefou', 'Minotauro', 'Qareen', 'Golem', 'Hynne', 'Kliren', 'Medusa', 'Osteon', 'Sereia/Tritão', 'Sílfide', 'Aggelus', 'Sulfure', 'Trog']);
/** Raças com linha "Devotos" conhecida (livro básico e suplementos): fora da lista do deus, não podem ser devotas pela raça. */
const KNOWN_RACES = [...new Set([...CORE_RACES, ...ANY_GOD_RACES, ...Object.values(DEVOTEES).flatMap(g => g.races ?? [])])];
const anyGodRace = race => raceInList(race, ANY_GOD_RACES);

/** Classes com Devoto Fiel: obrigam a ter um deus e dão dois poderes concedidos (Frade: Deuses de Arton p. 38). */
export const MUST_BE_DEVOUT = Object.freeze(['Clérigo', 'Druida', 'Paladino', 'Frade']);

/** Deuses que a classe pode seguir (Druida: JdA p. 61 + Deuses de Arton p. 24-26; Paladino: JdA p. 82). */
export const CLASS_GODS = Object.freeze({
  'Druida': ['Allihanna', 'Megalokk', 'Oceano', 'Aharadak', 'Tenebra'],
  'Paladino': ['Azgher', 'Khalmyr', 'Lena', 'Lin-Wu', 'Marah', 'Tanna-Toh', 'Thyatis', 'Valkaria']
});

/** Devoções sem deus: contam como devoção, mas não dão poder concedido. */
export const ALT_DEVOTIONS = Object.freeze({
  'Panteão': { cls: 'Clérigo', label: 'Cultuar o Panteão', note: 'Sem poder concedido. Única obrigação: não usar armas cortantes ou perfurantes. Arma preferida: maça (JdA p. 57).' },
  'Bem': { cls: 'Paladino', label: 'Paladino do bem', note: 'Sem poder concedido e sem Obrigações & Restrições além do Código do Herói (JdA p. 82).' },
  'Arton': { cls: 'Druida', label: 'Druida de Arton', note: 'Sem poder concedido. Nunca matar ou destruir seres que não ameacem a sobrevivência sua ou dos aliados. Arma preferida: foice (Deuses de Arton p. 27).' }
});

/** Cruzado: devoto como o clérigo, menos destes deuses e do Panteão (Dragão Brasil 223 p. 66). */
const CRUSADER_BANNED = Object.freeze(['Lena', 'Marah', 'Sszzaas', 'Wynna']);

const classNames = classes => classes.flatMap(c => [c.name, c.variantOf].filter(Boolean)).map(fold);

/** Devoções sem deus que as classes permitem. */
export function altDevotionsFor(classes = []) {
  const names = classNames(classes);
  return Object.keys(ALT_DEVOTIONS).filter(k => names.includes(fold(ALT_DEVOTIONS[k].cls)) && !(k === 'Panteão' && names.includes('cruzado')));
}

/** Quantos poderes concedidos a devoção dá: 0 sem deus, 2 para clérigo/druida/paladino/frade, 1 para os outros. */
export function grantedPowerCount(god, classes = []) {
  if (!god || ALT_DEVOTIONS[god]) return 0;
  if (minorGod(god)) return 1;   // deus menor: um único poder (GdDM p. 3)
  const names = classNames(classes);
  return MUST_BE_DEVOUT.some(c => names.includes(fold(c))) ? 2 : 1;
}

/**
 * @param {object} p
 * @param {string} p.god
 * @param {string} [p.race]
 * @param {Array<{name:string, variantOf?:string|null}>} [p.classes]
 * @returns {{ok:boolean, level:'ok'|'warn'|'block', reason:string}}
 */
export function devotionCheck({ god, race = '', classes = [], rules = null }) {
  const epoch = epochOf(rules);
  const past = epoch.add.includes(god) ? PAST_GODS[god] : null;
  const minor = DEVOTEES[god] || past ? null : minorGod(god);
  const g = DEVOTEES[god] ?? past ?? minor;
  if (!god) return { ok: true, level: 'ok', reason: '' };
  if (epoch.remove.includes(god)) return { ok: false, level: 'block', reason: `${god} ainda não era um deus maior na época da campanha (${epoch.label}).` };
  const alt = ALT_DEVOTIONS[god];
  if (alt) {
    if (god === 'Panteão' && classNames(classes).includes('cruzado')) return { ok: false, level: 'block', reason: 'Cruzado não pode cultuar o Panteão (Dragão Brasil 223 p. 66).' };
    return classNames(classes).includes(fold(alt.cls))
      ? { ok: true, level: 'ok', reason: `${alt.label}: ${alt.note}` }
      : { ok: false, level: 'block', reason: `${alt.label} é só para ${alt.cls.toLowerCase()}.` };
  }
  if (!g) return { ok: true, level: 'warn', reason: `${god} não está na tabela do livro básico: confira com o mestre.` };
  const names = classNames(classes);
  if (names.includes(fold('Usurpador'))) return { ok: false, level: 'block', reason: 'Usurpador (Inimigo dos Deuses) não pode ter devoção.' };
  if (names.includes('cruzado') && CRUSADER_BANNED.includes(god)) return { ok: false, level: 'block', reason: `Cruzado não pode ser devoto de ${CRUSADER_BANNED.join(', ')} nem do Panteão (Dragão Brasil 223 p. 66).` };
  const mode = rules?.openDevotions === true ? 'both' : (rules?.openDevotions || 'off');
  // A classe devota restringe o deus em qualquer modo, inclusive com Devoções Abertas (STR, DB #217 p. 15).
  // Deus menor: clérigos e frades sempre; druidas e paladinos só se estiverem na lista (GdDM p. 3).
  if (minor && (names.includes(fold('Clérigo')) || names.includes(fold('Frade')))) return { ok: true, level: 'ok', reason: 'Todos os deuses menores aceitam clérigos e frades.' };
  if (minor) {
    for (const cls of ['Druida', 'Paladino']) {
      if (names.includes(fold(cls)) && !minor.any && !minor.classes.includes(cls)) return { ok: false, level: 'block', reason: `${minor.name} não aceita ${cls.toLowerCase()}s${mode === 'off' ? '' : ' (Devoções Abertas não muda a lista da classe)'}.` };
    }
  }
  if (!minor) {
    for (const [cls, base] of Object.entries(CLASS_GODS)) {
      const gods = [...base.filter(x => !epoch.remove.includes(x)), ...epoch.add.filter(x => PAST_GODS[x].classes.includes(cls))];
      if (names.includes(fold(cls)) && !gods.includes(god)) return { ok: false, level: 'block', reason: `${cls} só pode ser devoto de ${gods.join(', ')}${mode === 'off' ? '' : ' (Devoções Abertas não muda a lista da classe)'}.` };
    }
  }
  if (past?.only) return raceInList(race, past.races) ? { ok: true, level: 'ok', reason: `${race} pode ser devoto de ${god}.` } : { ok: false, level: 'block', reason: past.note };
  if (mode === 'both') return { ok: true, level: 'ok', reason: 'Devoções Abertas (regra da mesa): qualquer personagem pode ser devoto.' };
  if (g.any) return { ok: true, level: g.note && (god === 'Thwor' || minor) ? 'warn' : 'ok', reason: g.note ?? '' };
  const raceCheck = () => {
    if (fold(race) === fold('Humano')) return { ok: true, level: 'ok', reason: 'Humanos podem ser devotos de qualquer deus.' };
    if (race && !minor && anyGodRace(race)) return { ok: true, level: 'ok', reason: `${race} pode ser devoto de qualquer deus (Ameaças de Arton).` };
    if (raceInList(race, g.races)) return { ok: true, level: 'ok', reason: `${race} pode ser devoto de ${god}.` };
    if (race && !minor && !raceInList(race, KNOWN_RACES)) return { ok: true, level: 'warn', reason: `${race} é de suplemento e não aparece na lista de ${god}: confira com o mestre.` };
    return null;
  };
  const classCheck = () => {
    if (names.includes(fold('Clérigo'))) return { ok: true, level: 'ok', reason: 'Clérigos podem ser devotos de qualquer deus.' };
    if (names.includes(fold('Frade'))) return { ok: true, level: 'ok', reason: 'Frades podem ser devotos de qualquer deus.' };
    const cls = g.classes.find(c => names.includes(fold(c)));
    return cls ? { ok: true, level: 'ok', reason: `${cls} pode ser devoto de ${god}.` } : null;
  };
  if (mode === 'race') return classCheck() ?? { ok: false, level: 'block', reason: `Devoções abertas por raça: a classe precisa estar entre os devotos de ${god} (${g.classes.join(', ')}).` };
  if (mode === 'class') return raceCheck() ?? { ok: false, level: 'block', reason: `Devoções abertas por classe: a raça precisa estar entre os devotos de ${god} (${g.races.join(', ')}).` };
  const byRace = raceCheck();
  if (byRace?.level === 'ok') return byRace;
  return classCheck() ?? byRace ?? { ok: false, level: 'block', reason: `Nem a raça nem a classe estão entre os devotos de ${god} (${[...g.races, ...g.classes].join(', ')}).` };
}

/** PM no lugar do segundo poder concedido: devoto de deus menor em classe que daria dois (GdDM p. 4). 0 para os outros. */
export function minorDevoteePm(god, classes = [], level = 1) {
  const g = DEVOTEES[god] ? null : minorGod(god);
  return g && mustBeDevout(classes) ? minorGodPm(g, level) : 0;
}

/** Classe que obriga a ser devoto (clérigo, druida, paladino, frade — e as variantes delas). */
export function mustBeDevout(classes = []) {
  if (classes.some(c => fold(c.name) === fold('Usurpador'))) return null;
  const names = classNames(classes);
  return MUST_BE_DEVOUT.find(c => names.includes(fold(c))) ?? null;
}
