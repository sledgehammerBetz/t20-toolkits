/**
 * Automações de poderes — regras puras (sem Foundry).
 * Cada automação decide, na janela de ataque do sistema, se o efeito de uso do poder fica marcado,
 * desmarcado ou bloqueado, e quanto vale quando acumula. O estado da cena (presa marcada, acúmulos,
 * usos na rodada) fica numa flag do personagem e é zerado quando a cena muda.
 *
 * Fontes:
 *  - Marca da Presa e Inimigo de (Criatura): JdA p. 50–51.
 *  - Ataque Furtivo: JdA p. 73.
 *  - Sangue dos Inimigos: JdA p. 42.
 *  - Estudar o Adversário: Heróis de Arton p. 78.
 *  - Primeiro Sangue: Heróis de Arton p. 62.
 */
import { fold } from '../core/t20.js';

export const JDA = 'Jogo do Ano';
export const HA = 'Heróis de Arton';

/** Poderes automatizados (o id é a chave do estado e das notas). */
export const POWERS = Object.freeze([
  { id: 'marca', power: 'Marca da Presa', book: `${JDA} p. 50`, text: 'O bônus de dano só vale contra a criatura marcada: ao usar o poder com um alvo selecionado, o Toolkit guarda a presa e desmarca o bônus nos ataques contra outros alvos.' },
  { id: 'inimigo', power: 'Inimigo de', book: `${JDA} p. 51`, text: 'Ao usar Marca da Presa contra uma criatura do tipo escolhido, o dobro de dados vem marcado; contra outros tipos, desmarcado.' },
  { id: 'furtivo', power: 'Ataque Furtivo', book: `${JDA} p. 73`, text: 'Vem marcado contra alvo desprevenido; uma vez por rodada (o segundo uso na rodada fica bloqueado). Flanco não é detectado: marque à mão.' },
  { id: 'sangue', power: 'Sangue dos Inimigos', book: `${JDA} p. 42`, text: 'Em fúria, cada acerto crítico ou inimigo levado a 0 PV no seu turno soma +1 em ataque e dano até o fim da cena (limite = nível). Fora da fúria fica bloqueado.' },
  { id: 'estudar', power: 'Estudar o Adversário', book: `${HA} p. 78`, text: 'O primeiro ataque errado na rodada soma +2 contra aquele alvo até o fim da cena; a janela de ataque já traz o acúmulo do alvo selecionado.' },
  { id: 'primeiro', power: 'Primeiro Sangue', book: `${HA} p. 62`, text: '+2 no ataque e dano dois passos maior, só na primeira rodada do combate.' }
]);

/** Qual automação cuida deste efeito de uso (pelo nome do efeito). */
export function effectKind(name) {
  const n = fold(name);
  if (n.startsWith('marca da presa inimigo')) return 'inimigo';
  if (n.startsWith('marca da presa (dano)')) return 'marca';
  if (n.startsWith('ataque furtivo')) return 'furtivo';
  if (n.startsWith('sangue dos inimigos')) return 'sangue';
  if (n.startsWith('estudar o adversario')) return 'estudar';
  if (n.startsWith('primeiro sangue')) return 'primeiro';
  return '';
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

/** O ataque errou? Só decide com o total e a Defesa conhecidos. */
export function missed(total, defesa) {
  const t = Number(total), d = Number(defesa);
  if (!Number.isFinite(t) || !Number.isFinite(d) || d <= 0) return null;
  return t < d;
}

/* ---------- decisões da janela de ataque ---------- */

/**
 * O que fazer com um efeito na janela de ataque.
 * @param {string} kind  effectKind()
 * @param {object} ctx
 *   targets: [{ id, name, tipo, raca, desprevenido }]   alvos (id = token)
 *   state:   estado da cena (marca.targets, furtivo, sangue, estudar)
 *   round:   rodada do combate (0 fora de combate); roundKey: chave da rodada
 *   inFury, level, inimigoName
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
      if (targets.every(t => t.desprevenido)) return { check: true };
      return { check: false, note: 'Ataque Furtivo: o alvo não está desprevenido (se estiver flanqueado, marque à mão).' };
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
    case 'primeiro': {
      if (round === 1) return { check: true };
      return { check: false, disable: true, note: round ? 'Primeiro Sangue: só na primeira rodada do combate.' : 'Primeiro Sangue: só em combate, na primeira rodada.' };
    }
    default: return null;
  }
}

/** Efeito de uso do Primeiro Sangue que o Toolkit põe no personagem (o do suplemento não passa para a ficha). */
export function primeiroSangueEffect(origin, img) {
  return {
    name: 'Primeiro Sangue', img: img || 'icons/svg/blood.svg', type: 'base', disabled: true, transfer: false, origin,
    description: 'Primeira rodada do combate: +2 no ataque e dados de dano dois passos maiores (Heróis de Arton p. 62).',
    changes: [{ key: 'ataque', mode: 2, value: '2', priority: 0 }, { key: 'passos', mode: 2, value: '2', priority: 0 }],
    flags: {
      tormenta20: { onuse: true, self: false, attack: true, skill: false, ability: false, power: false, spell: false, consumable: false, aumenta: false, custo: '', durationScene: false, items: '' },
      't20-toolkit': { poder: 'primeiro' }
    }
  };
}
