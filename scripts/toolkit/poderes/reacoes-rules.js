/**
 * Poderes de reação (Esquiva Sobrenatural, Rolamento Defensivo, Bloqueio Divino e afins) — regras puras, sem Foundry.
 *
 * Um poder com execução "Reação" no sistema vira uma entrada de reação do registro de poderes: o gatilho é lido do
 * texto ("quando sofre um ataque", "sempre que sofre dano", "quando um oponente erra um ataque contra você"...).
 * A flag `flags.t20-toolkit.reacao` do item vence o texto ({ gatilho, corpo, alcance, reduzir }; `false` desliga),
 * e uma entrada do registro com o nome do poder vence as duas.
 * Quando o gatilho acontece, o mestre ativo pergunta ao dono (ou a ele mesmo) se usa; a pergunta some sozinha
 * depois de alguns segundos e não segura o turno de ninguém. Usar rola o poder pelo sistema (PM e cartão);
 * "reduzir" devolve parte do dano que acabou de entrar.
 */
import { fold, plain, normalizeEntry, REACTION_TRIGGERS, WEAPON_FILTERS, slugOf } from './registro-rules.js';

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Gatilho escrito no texto de um poder de reação: { gatilho, corpo, distancia, reduzir, alcance } ou null (não reconhecido
 * ou de um tipo que o Toolkit não acompanha, como "quando um inimigo adjacente sofre dano").
 */
export function parseReaction(text) {
  const f = fold(plain(text));
  if (!f) return null;
  const corpo = /ataques? corpo a corpo/.test(f);
  const distancia = !corpo && /ataques? a distancia/.test(f);
  const reduzir = /(?:reduzir|reduz|reduzindo) (?:esse|este|o|todo o) dano (?:a|pela) metade|dano (?:a|pela) metade/.test(f) ? 'metade'
    : /(?:reduzir|reduz) (?:esse|este|o) dano a (?:0|zero)\b/.test(f) ? 'tudo' : null;
  const alcance = /\balcance curto\b/.test(f) ? 9 : /\balcance medio\b/.test(f) ? 30 : null;
  const out = gatilho => ({ gatilho, corpo, distancia, reduzir, alcance });
  // Efeito com teste de resistência (Evasão, Proteção Fraterna): fica com o cartão de resistência, não pergunta aqui.
  if (/sofre(?:r)? um efeito que permite (?:um )?teste de|teste de resistencia/.test(f) && !/\bsofre(?:r)? dano de um ataque\b/.test(f)) return null;
  // Dano em outra criatura (Oportunismo, Vingança...): o Toolkit não acompanha.
  if (/\b(?:inimigo|oponente|criatura)\b[^.]{0,40}\bsofre(?:r)? dano\b/.test(f) && !/\bvoce sofre(?:r)? dano\b/.test(f)) return null;
  if (/acerta(?:r)? um ataque (?:em voce ou )?em (?:um de )?seus aliados|aliad[oa]s?[^.]{0,40}(?:e|for|forem) atingid[oa]s?|aliad[oa]s?[^.]{0,30}(?:sofre|sofrer) um ataque/.test(f)) return out('aliadoAtingido');
  if (/aliad[oa]s?[^.]{0,40}\bsofre(?:r)? dano\b/.test(f)) return out('aliadoDano');
  if (/pontos de vida (?:forem|sao|seriam|chegarem|chegam) (?:reduzidos )?a 0|(?:e|for|forem|seja|sao|seriam) reduzid[oa]s? a 0\b|reduzid[oa]s? a 0 (?:ou menos )?(?:pv|pontos de vida)|(?:cair|cai|chegar) a 0 (?:pv|pontos de vida)|ficar com 0 (?:pv|pontos de vida)/.test(f)) return out('queda');
  if (/erra(?:r)? um ataque[^.]{0,30}contra voce/.test(f)) return out('errou');
  if (/(?:e|for) atingid[oa] por um ataque|acerta(?:r)? um ataque (?:em|contra) voce|sofre(?:r)? dano de um ataque/.test(f)) return out('atingido');
  if (/(?:sofre(?:r)?|for alvo de|e alvo de|se tornar alvo de) um ataque/.test(f)) return out('atacado');
  if (/\bsofre(?:r)? (?:qualquer )?dano\b/.test(f)) return out('danoSofrido');
  return null;
}

const slug = slugOf;

/**
 * Traços da arma do ataque para os filtros `reacao.arma` (WEAPON_FILTERS): { desarmado, arco, foice, fogo, duasMaos,
 * agilLeve, alongada, versatil }. `item`: { name, type, system } de um item do sistema (arma).
 */
export function weaponTraits(item) {
  if (!item || item.type !== 'arma') return null;
  const n = fold(item.name);
  const s = item.system ?? {};
  const p = s.propriedades ?? {};
  return {
    desarmado: /^(ataque )?desarmado\b/.test(n),
    arco: /\barco\b|\barcos\b/.test(n),
    foice: /\bfoice\b/.test(n),
    fogo: s.proficiencia === 'fogo',
    duasMaos: !!p.duasMaos || s.empunhadura === 'duas',
    agilLeve: !!(p.agil || p.agi || p.leve) || s.empunhadura === 'leve',
    alongada: !!(p.alongada || p.alo),
    versatil: !!(p.versatil || p.ver)
  };
}

/**
 * Entrada de reação de um poder da ficha ou null.
 * @param {{ name, execucao, description, flag }} p  execucao: system.ativacao.execucao do item ('reaction' = Reação)
 */
export function reactionOf({ name = '', execucao = '', description = '', flag = undefined } = {}) {
  if (flag === false || !name) return null;
  let reacao = null;
  if (flag && typeof flag === 'object') reacao = flag;
  else if (execucao === 'reaction') reacao = parseReaction(description);
  if (!reacao || !REACTION_TRIGGERS[reacao.gatilho]) return null;
  try { return normalizeEntry({ id: `reacao-${slug(name)}`, poder: name, reacao }); } catch { return null; }
}

/**
 * A reação vale neste acontecimento?
 * @param {object} reacao  entry.reacao
 * @param {{ trigger, melee?: boolean|null, dist?: number|null }} ev  melee: o ataque foi corpo a corpo (null = não sei);
 *   dist: metros entre quem reage e quem atacou (null = não sei)
 */
export function reactionApplies(reacao, { trigger, melee = null, dist = null, arma = null, pericia = null, poder = '', teste = null, passed = null, weapon = '', emCombate = false } = {}) {
  if (!reacao || reacao.gatilho === 'manual' || reacao.gatilho !== trigger) return false;
  if (reacao.corpo && melee === false) return false;
  if (reacao.distancia && melee === true) return false;
  if (reacao.alcance && dist !== null && Number.isFinite(Number(dist)) && Number(dist) > reacao.alcance) return false;
  // Filtros dos gatilhos de ação (o arquivo não diz = não vale, para não perguntar à toa).
  if (reacao.arma?.length && !(arma && reacao.arma.some(k => arma[k]))) return false;
  if (reacao.exceto && fold(weapon).startsWith(fold(reacao.exceto))) return false;
  if (reacao.foraDeCombate && emCombate) return false;
  if (reacao.pericias?.length && !reacao.pericias.includes(pericia)) return false;
  if (reacao.poderUsado?.length && !reacao.poderUsado.some(p => fold(poder).startsWith(fold(p)))) return false;
  if (reacao.teste && teste !== reacao.teste) return false;
  if (reacao.resultado && (passed === null || passed === undefined || (reacao.resultado === 'passou') !== !!passed)) return false;
  return true;
}

/** Reação cujo quanto depende de um teste: chave da perícia ({ pericia: 'inti' }) ou ''. */
export const reductionSkill = reduzir => String(reduzir?.pericia ?? '');

/**
 * Entrada do Toolkit para a versão do poder que está na ficha: o mesmo nome muda de regra entre a edição original e o
 * Jogo do Ano, e o texto do item diz qual é. `versions`: REACTION_VERSIONS. Devolve a entrada (a mesma ou a da versão).
 */
export function versionedReaction(entry, text, versions = {}) {
  const list = versions[fold(entry?.poderes?.[0] ?? '')];
  if (!list) return entry;
  const f = fold(plain(text));
  const v = list.find(x => x.se.test(f));
  return v ? normalizeEntry({ id: entry.id, poder: [...entry.poderes], livro: entry.livro, limite: entry.limite, reacao: v.reacao, texto: v.texto }) : entry;
}

/** PV que voltam quando a reação reduz o dano (`'metade'`, `'tudo'` ou um número), sem passar do que foi perdido. */
export function reductionAmount(reduzir, loss) {
  const l = Math.max(0, Math.floor(num(loss)));
  if (!reduzir || !l) return 0;
  if (reduzir === 'metade') return Math.floor(l / 2);
  if (reduzir === 'tudo') return l;
  return Math.min(l, Math.max(0, Math.floor(num(reduzir))));
}

const WHAT = Object.freeze({
  atacado: ev => `${ev.attacker || 'Alguém'} atacou ${ev.victim || 'você'}${ev.total ? ` (total ${ev.total})` : ''}.`,
  atingido: ev => `${ev.attacker || 'Um ataque'} acertou ${ev.victim || 'você'}${ev.total ? ` (total ${ev.total})` : ''}.`,
  errou: ev => `${ev.attacker || 'Um ataque'} errou ${ev.victim || 'você'}.`,
  aliadoAtingido: ev => `${ev.attacker || 'Um ataque'} acertou ${ev.ally || 'um aliado'}.`,
  danoSofrido: ev => `${ev.victim || 'Você'} perdeu ${num(ev.loss)} PV.`,
  aliadoDano: ev => `${ev.ally || 'Um aliado'} perdeu ${num(ev.loss)} PV.`,
  queda: ev => `${ev.victim || 'Você'} chegou a ${num(ev.pv)} PV.`,
  ataque: ev => `${ev.attacker || 'Você'} atacou${ev.weapon ? ` com ${ev.weapon}` : ''}.`,
  acerto: ev => `${ev.attacker || 'Você'} acertou ${ev.victim || 'o alvo'}${ev.weapon ? ` com ${ev.weapon}` : ''}.`,
  aliadoAcertou: ev => `${ev.ally || 'Um aliado'} acertou ${ev.victim || 'um inimigo'}.`,
  aliadoManobra: ev => `${ev.ally || 'Um aliado'} agarrou ou derrubou ${ev.victim || 'um inimigo'}.`,
  aliadoCritico: ev => `${ev.ally || 'Um aliado'} fez um acerto crítico em ${ev.victim || 'um inimigo'}.`,
  magia: ev => `${ev.attacker || 'Você'} lançou ${ev.spell || 'uma magia'}.`,
  magiaInimiga: ev => `${ev.attacker || 'Um inimigo'} lançou ${ev.spell || 'uma magia'}.`,
  usouPoder: ev => `${ev.attacker || 'Você'} usou ${ev.poder || 'um poder'}.`,
  pericia: ev => `${ev.attacker || 'Você'} fez um teste de ${ev.periciaNome || ev.pericia || 'perícia'}${ev.total ? ` (total ${ev.total})` : ''}.`,
  resistencia: ev => `${ev.victim || 'Você'} ${ev.passed ? 'passou' : 'falhou'} no teste de ${ev.testeNome || ev.teste || 'resistência'}${ev.total ? ` (total ${ev.total})` : ''}.`
});

/** Texto da pergunta: o que aconteceu e o que o poder faz. */
export function promptText(entry, ev = {}) {
  const what = (WHAT[ev.trigger] ?? (() => ''))(ev);
  const r = entry?.reacao ?? {};
  const how = r.reduzir === 'metade' ? 'reduz esse dano à metade' : r.reduzir === 'tudo' ? 'reduz esse dano a 0' : `reduz ${r.reduzir} desse dano`;
  const skill = reductionSkill(r.reduzir);
  const back = r.reduzir && !skill && ev.loss ? ` (+${reductionAmount(r.reduzir, ev.loss)} PV)` : '';
  const extra = r.pergunta ? `${r.pergunta}${back}` : (r.reduzir ? `Usar ${entry.poderes[0]} ${how}${ev.loss ? ` (+${reductionAmount(r.reduzir, ev.loss)} PV)` : ''}?` : `Usar ${entry?.poderes?.[0] ?? 'a reação'}?`);
  return { what, ask: extra };
}

/** Pergunta repetida? Chave do acontecimento por quem reage, poder e mensagem/momento. */
export const offerKey = ({ actor = '', entry = '', trigger = '', ref = '' } = {}) => `${actor}|${entry}|${trigger}|${ref}`;

/** Segundos da pergunta, dentro de 5 a 120. */
export const promptSeconds = v => Math.min(120, Math.max(5, Math.round(num(v) || 20)));

/** Linha do chat depois de usar. */
export function usedLine(entry, { reduced = 0 } = {}) {
  const nome = entry?.poderes?.[0] ?? 'Reação';
  return [nome, reduced ? `reação: o dano caiu ${reduced} (devolveu ${reduced} PV)` : 'reação usada'];
}

export { REACTION_TRIGGERS };
