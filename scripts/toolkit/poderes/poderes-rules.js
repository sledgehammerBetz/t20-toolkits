/**
 * Automações de poderes — regras puras (sem Foundry).
 * Cada automação decide, na janela de ataque do sistema, se o efeito de uso do poder fica marcado,
 * desmarcado ou bloqueado, e quanto vale quando acumula. O estado da cena (presa marcada, acúmulos,
 * usos na rodada) fica numa flag do personagem e é zerado quando a cena muda.
 *
 * Fontes:
 *  - Marca da Presa e Inimigo de (Criatura): JdA p. 50–51.
 *  - Ataque Furtivo: JdA p. 73 (desprevenido, ou flanqueado num ataque corpo a corpo: flanco em mesa/janela.js).
 *  - Sangue dos Inimigos: JdA p. 42.
 *  - Estudar o Adversário: Heróis de Arton p. 78.
 *  - Primeiro Sangue: Heróis de Arton p. 62.
 *  - Sanguinário e Sequência de Golpes: Heróis de Arton p. 79.
 *  - Sede Sanguinária: Heróis de Arton p. 57.
 *  - Tiro de Abate: Heróis de Arton p. 62.
 *  - Espreitar: JdA p. 51.
 */
import { fold } from '../core/t20.js';

/** Qual automação cuida deste efeito de uso (pelo nome do efeito). */
export function effectKind(name) {
  const n = fold(name);
  if (n.startsWith('marca da presa inimigo')) return 'inimigo';
  if (n.startsWith('marca da presa (dano)')) return 'marca';
  if (n.startsWith('ataque furtivo')) return 'furtivo';
  if (n.startsWith('sangue dos inimigos')) return 'sangue';
  if (n.startsWith('estudar o adversario')) return 'estudar';
  if (n.startsWith('primeiro sangue')) return 'primeiro';
  if (n.startsWith('sanguinario')) return 'sanguinario';
  if (n.startsWith('sequencia de golpes')) return 'sequencia';
  if (n.startsWith('tiro de abate')) return 'abate';
  // O efeito do Espreitar que vem no compêndio soma ataque no dano da marca: o Toolkit põe o dele, nos testes de perícia.
  if (n === 'espreitar') return 'espreitar-sistema';
  if (n.startsWith('espreitar')) return 'espreitar';
  return '';
}

/** Tipo de um efeito: a flag do Toolkit manda; senão, o nome. */
export function kindOf(effect, moduleId = 't20-toolkit') {
  return effect?.flags?.[moduleId]?.poder || effectKind(effect?.name);
}

/* ---------- estado da cena ---------- */

/** Estado limpo quando a cena mudou. */
export function freshState(raw, key) {
  const s = raw && typeof raw === 'object' ? structuredClone(raw) : {};
  if (s.key !== key) return { key };
  return s;
}

/* ---------- Inimigo de (Criatura) ---------- */

const TYPE_WORDS = [['ani', /^anima/], ['con', /^constru/], ['esp', /^espirit/], ['mon', /^monstr/], ['mor', /^mort/]];

/**
 * Lê o nome do poder ("Inimigo de Monstros", "Inimigo de Orcs e Gnolls") e devolve
 * { types: ['mon'], races: ['orc', 'gnoll'] }. Raças comparadas pelo começo da palavra, sem plural.
 */
export function parseInimigo(name) {
  const m = fold(name).match(/^inimigo d[eo]s?\s+(.+)$/);
  const out = { types: [], races: [] };
  if (!m) return out;
  const rest = m[1].replace(/[()]/g, ' ');
  for (const part of rest.split(/\s*(?:,|\be\b)\s*/).map(p => p.trim()).filter(Boolean)) {
    const t = TYPE_WORDS.find(([, re]) => re.test(part));
    if (t) out.types.push(t[0]);
    else out.races.push(part.replace(/s$/, ''));
  }
  return out;
}

/** O alvo ({ tipo, raca }) é do tipo/raça escolhido no Inimigo de? */
export function inimigoMatches(name, { tipo = '', raca = '' } = {}) {
  const want = parseInimigo(name);
  if (tipo && want.types.includes(tipo)) return true;
  const r = fold(raca);
  return !!r && want.races.some(w => r.split(/[\s,/-]+/).some(word => word.startsWith(w)));
}

/* ---------- Sangue dos Inimigos ---------- */

/** Bônus atual: acúmulos limitados pelo nível. */
export const sangueBonus = (stacks, level) => Math.max(0, Math.min(Number(stacks) || 0, Math.max(1, Number(level) || 1)));

/** O d20 do ataque foi crítico? (o sistema grava a margem em `options.critical` do dado). */
export function isCriticalRoll(roll) {
  const die = roll?.dice?.find?.(d => d.faces === 20);
  if (!die) return false;
  const margin = Number(die.options?.critical) || 20;
  const kept = (die.results ?? []).filter(r => r.active !== false).map(r => Number(r.result));
  return kept.some(v => v >= margin);
}

/* ---------- Estudar o Adversário ---------- */

/** O ataque errou? Só decide com o total e a Defesa conhecidos, ou com 20 e 1 natural (acerto e erro automáticos). */
export function missed(total, defesa, natural = null) {
  if (Number(natural) === 20) return false;
  if (natural !== null && Number(natural) === 1) return true;
  const t = Number(total), d = Number(defesa);
  if (!Number.isFinite(t) || !Number.isFinite(d) || d <= 0) return null;
  return t < d;
}

/* ---------- Sanguinário, Sequência de Golpes, Sede Sanguinária ---------- */

/** Limite "pela sua Força" (no mínimo 1). */
export const strengthCap = str => Math.max(1, Number(str) || 0);

/** Acúmulos limitados pela Força. */
export const cappedStacks = (stacks, str) => Math.max(0, Math.min(Number(stacks) || 0, strengthCap(str)));

/** Sanguinário: dano de 10 ou mais num inimigo conta um acúmulo. */
export const SANGUINARIO_MIN = 10;
export const sanguinarioTriggers = loss => (Number(loss) || 0) >= SANGUINARIO_MIN;

/** Sequência de Golpes: estado depois de um acerto corpo a corpo (`seq` = { turn, target, n }). */
export function nextSequencia(seq, { turnKey, target, str }) {
  if (!turnKey || !target) return seq ?? null;
  const same = seq?.turn === turnKey && seq?.target === target;
  return { turn: turnKey, target, n: cappedStacks((same ? Number(seq.n) || 0 : 0) + 1, str) };
}

/** Sede Sanguinária: 10 PV e 2 PM, sem passar do máximo. */
export const SEDE = Object.freeze({ pv: 10, pm: 2 });
export function sedeRecovery({ pv = 0, pvMax = 0, pm = 0, pmMax = 0 } = {}) {
  const up = (v, max, n) => Math.max(Number(v) || 0, Math.min((Number(v) || 0) + n, Number(max) || 0));
  return { pv: up(pv, pvMax, SEDE.pv), pm: up(pm, pmMax, SEDE.pm) };
}

/* ---------- decisões da janela de ataque ---------- */

/**
 * O que fazer com um efeito na janela de ataque.
 * @param {string} kind  effectKind()
 * @param {object} ctx
 *   targets: [{ id, name, tipo, raca, desprevenido }]   alvos (id = token)
 *   state:   estado da cena (marca.targets, furtivo, sangue, estudar)
 *   round:   rodada do combate (0 fora de combate); roundKey: chave da rodada
 *   inFury, level, inimigoName, str (Força), turnKey (rodada e turno), ranged (ataque à distância)
 * @returns {{check?:boolean, disable?:boolean, value?:number, note?:string}|null}  null = não mexe
 */
export function decide(kind, ctx = {}) {
  const { targets = [], state = {}, round = 0, roundKey = '' } = ctx;
  switch (kind) {
    case 'marca': {
      const marked = state.marca?.targets ?? [];
      if (!marked.length || !targets.length) return null;
      const ok = targets.every(t => marked.includes(t.id));
      return ok ? { check: true } : { check: false, note: 'Marca da Presa: o alvo não é a presa marcada.' };
    }
    case 'inimigo': {
      if (!targets.length) return null;
      const ok = targets.every(t => inimigoMatches(ctx.inimigoName ?? '', t));
      return ok ? { check: true } : { check: false, note: `${ctx.inimigoName || 'Inimigo de'}: o alvo não é do tipo escolhido.` };
    }
    case 'furtivo': {
      if (roundKey && state.furtivo === roundKey) return { check: false, disable: true, note: 'Ataque Furtivo: já usado nesta rodada.' };
      if (!targets.length) return null;
      if (targets.every(t => t.desprevenido || t.flanqueado)) return { check: true };
      return { check: false, note: 'Ataque Furtivo: o alvo não está desprevenido nem flanqueado (se o mapa não mostra a cena, marque à mão).' };
    }
    case 'sangue': {
      if (!ctx.inFury) return { check: false, disable: true, note: 'Sangue dos Inimigos: só em fúria.' };
      const bonus = sangueBonus(state.sangue, ctx.level);
      if (!bonus) return { check: false, disable: true, note: 'Sangue dos Inimigos: nenhum acúmulo ainda nesta cena.' };
      return { check: true, value: bonus };
    }
    case 'estudar': {
      if (targets.length !== 1) return null;
      const n = Number(state.estudar?.[targets[0].id]) || 0;
      return { value: n, note: n ? `Estudar o Adversário: +${2 * n} contra ${targets[0].name}.` : '' };
    }
    case 'sanguinario': {
      const n = cappedStacks(state.sanguinario, ctx.str);
      if (!n) return { check: false, disable: true, note: 'Sanguinário: nenhum acúmulo ainda nesta cena (cada 10 ou mais de dano num inimigo soma +1).' };
      return { check: true, value: n };
    }
    case 'sequencia': {
      const seq = state.sequencia;
      const live = seq && ctx.turnKey && seq.turn === ctx.turnKey && Number(seq.n) > 0;
      if (!live) return { check: false, disable: true, note: 'Sequência de Golpes: nenhum acerto corpo a corpo neste turno.' };
      if (targets.length !== 1) return { value: Number(seq.n), check: false, note: 'Sequência de Golpes: vale contra uma criatura só.' };
      if (targets[0].id !== seq.target) return { check: false, note: 'Sequência de Golpes: o bônus é contra a criatura que você já acertou neste turno.' };
      return { check: true, value: cappedStacks(seq.n, ctx.str) };
    }
    case 'abate': {
      if (ctx.ranged === false) return { check: false, disable: true, note: 'Tiro de Abate: só com ataques à distância.' };
      if (ctx.roundKey && state.abate === ctx.turnKey) return { check: true };
      return { check: false, note: 'Tiro de Abate: marque se usou a ação mirar neste turno; os outros ataques à distância do turno já vêm marcados.' };
    }
    case 'espreitar': {
      const marca = state.marca;
      if (!marca?.targets?.length || !targets.length) return null;
      if (!targets.every(t => marca.targets.includes(t.id))) return { check: false, note: 'Espreitar: o alvo não é a presa marcada.' };
      return { check: true, value: espreitarBonus(marca) };
    }
    case 'espreitar-sistema':
      return { check: false, disable: true, note: 'Espreitar: o Toolkit dá o bônus nos testes de perícia contra a presa (o efeito do compêndio somaria no ataque).' };
    case 'primeiro': {
      if (round === 1) return { check: true };
      return { check: false, disable: true, note: round ? 'Primeiro Sangue: só na primeira rodada do combate.' : 'Primeiro Sangue: só em combate, na primeira rodada.' };
    }
    default: return null;
  }
}

/* ---------- efeitos de uso que o Toolkit põe na ficha ---------- */

const ONUSE = Object.freeze({ onuse: true, self: false, attack: false, skill: false, ability: false, power: false, spell: false, consumable: false, equipment: false, aumenta: false, custo: '', durationScene: false, items: '' });

/**
 * Poderes cujo efeito de uso o Toolkit cria (o do compêndio não passa para a ficha, não existe, ou faz outra coisa).
 * `power`: nome do poder na ficha; `changes(value)`: mudanças com o valor atual.
 */
export const POWER_EFFECTS = Object.freeze({
  primeiro: Object.freeze({
    // Qualquer rolagem de dano da primeira rodada, inclusive de magias e habilidades (STR, DB #224 p. 15).
    power: 'Primeiro Sangue', name: 'Primeiro Sangue', img: 'icons/svg/blood.svg', targets: { attack: true, spell: true, power: true },
    description: 'Primeira rodada do combate: +2 no ataque e todos os dados de dano dois passos maiores, inclusive de magias e habilidades (Heróis de Arton p. 62; Supremo Tribunal Regreiro, DB #224).',
    changes: () => [{ key: 'ataque', mode: 2, value: '2', priority: 0 }, { key: 'passos', mode: 2, value: '2', priority: 0 }]
  }),
  sanguinario: Object.freeze({
    power: 'Sanguinário', name: 'Sanguinário', img: 'icons/svg/blood.svg', targets: { attack: true, spell: true, power: true },
    description: 'Cada vez que causa 10 ou mais de dano num inimigo: +1 cumulativo nas rolagens de dano até o fim da cena, limitado pela Força (Heróis de Arton p. 79).',
    changes: (v = 1) => [{ key: 'dano', mode: 2, value: String(Math.max(1, v)), priority: 0 }]
  }),
  sequencia: Object.freeze({
    power: 'Sequência de Golpes', name: 'Sequência de Golpes', img: 'icons/svg/sword.svg', targets: { attack: true },
    description: 'Depois de acertar uma criatura corpo a corpo: +1 cumulativo no ataque e no dano contra ela neste turno, limitado pela Força (Heróis de Arton p. 79).',
    changes: (v = 1) => [{ key: 'ataque', mode: 2, value: String(Math.max(1, v)), priority: 0 }, { key: 'dano', mode: 2, value: String(Math.max(1, v)), priority: 0 }]
  }),
  abate: Object.freeze({
    power: 'Tiro de Abate', name: 'Tiro de Abate', img: 'icons/svg/target.svg', targets: { attack: true },
    description: 'Usou a ação mirar: até o fim do turno, +2 no ataque e na margem de ameaça com ataques à distância; os dados da Marca da Presa também multiplicam no crítico (Heróis de Arton p. 62).',
    changes: (marca = '') => [
      { key: 'ataque', mode: 2, value: '2', priority: 0 },
      { key: 'criticoM', mode: 2, value: '-2', priority: 0 },
      ...(marca ? [{ key: 'danoMultiplicavel', mode: 2, value: String(marca), priority: 0 }] : [])
    ]
  }),
  espreitar: Object.freeze({
    power: 'Espreitar', name: 'Espreitar (contra a presa)', img: 'icons/svg/eye.svg', targets: { skill: true },
    description: 'Com a Marca da Presa: +1 em testes de perícia contra a criatura marcada, +1 por PM a mais gasto na marca; dobra com Inimigo de (JdA p. 51).',
    changes: (v = 1) => [{ key: 'roll', mode: 2, value: String(Math.max(1, v)), priority: 0 }]
  })
});

export const POWER_EFFECT_KINDS = Object.freeze(Object.keys(POWER_EFFECTS));

/** Onde o efeito aparece (flags.tormenta20 do efeito de uso): { attack, spell, power, ... } do sistema. */
export const powerEffectTargets = kind => (POWER_EFFECTS[kind] ? { ...ONUSE, ...POWER_EFFECTS[kind].targets } : null);

/** O efeito já na ficha aparece onde deve? (efeitos criados por versões antigas podem ter outros alvos) */
export function powerEffectTargetsMatch(kind, flags = {}) {
  const want = powerEffectTargets(kind);
  if (!want) return true;
  return ['attack', 'spell', 'power', 'skill', 'ability'].every(k => !!flags?.[k] === !!want[k]);
}

/** Dados do ActiveEffect do Toolkit para um poder. */
export function powerEffectData(kind, { origin = null, img = '', value, moduleId = 't20-toolkit' } = {}) {
  const def = POWER_EFFECTS[kind];
  if (!def) return null;
  return {
    name: def.name, img: img || def.img, type: 'base', disabled: true, transfer: false, origin, description: def.description,
    changes: def.changes(value),
    flags: { tormenta20: powerEffectTargets(kind), [moduleId]: { poder: kind } }
  };
}

/* ---------- Espreitar ---------- */

/** Bônus do Espreitar: 1 + PM a mais gastos na marca, dobrado com Inimigo de. */
export const espreitarBonus = ({ aumentos = 0, dobrado = false } = {}) => (1 + Math.max(0, Number(aumentos) || 0)) * (dobrado ? 2 : 1);
