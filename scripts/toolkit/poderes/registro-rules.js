/**
 * Poderes: usos limitados e registro declarativo (Fase 3 do roadmap de automações) — regras puras, sem Foundry.
 *
 * Usos: "uma vez por rodada", "duas vezes por cena", "3 vezes por dia" lidos do texto do poder (ou da flag
 * `flags.t20-toolkit.limite = { max, per }` do item, que vence o texto; `false` desliga). O contador é o de
 * core/events.js (usos por cena, dia ou rodada), que zera sozinho quando o período muda.
 *
 * Registro: cada entrada diz gatilho + condição + efeito, para os poderes que cabem nisso sem janela própria.
 *   { id, poder: 'Sede Sanguinária' | [nomes], gatilho: 'critico' | [...], quando: ['furia'], efeito: { tipo, ... },
 *     limite?: { per, max }, livro?: 'página' }
 * ou, para marcar sozinho um efeito de uso na janela do sistema:
 *   { id, poder, janela: { efeito: 'Nome do efeito', quando: [...], nota: 'por que desmarcou' } }
 * ou uma decisão pronta do Toolkit (presa marcada, acúmulos, flanco; poderes-rules.js `decide`):
 *   { id, poder, janela: { decisao: 'furtivo', itens: ['arma'] } }
 * ou uma reação (o Toolkit pergunta ao dono quando o gatilho acontece; reacoes.js):
 *   { id, poder, reacao: { gatilho: 'danoSofrido', corpo?: true, distancia?: true, alcance?: 9, reduzir?: 'metade' } }
 *     reduzir: 'metade', 'tudo', um número, ou { pericia: 'inti' } (o resultado de um teste dessa perícia)
 * `ativo: false` com a id de uma entrada desliga essa entrada (inclusive as do Toolkit).
 * Gatilhos são eventos do barramento (core/events.js e das fases 1 e 2). Efeitos: recuperar PV/PM, condição em você
 * ou no alvo, ou só uma nota no chat.
 */

import { REACTION_CATALOG } from './reacoes-catalogo.js';
import { num } from '../core/util.js';

export const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Id a partir do nome ("Força dos Penhascos" → "forca-dos-penhascos"). */
export const slugOf = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'poder';

/* ---------- usos limitados ---------- */

const COUNT = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
const PER = { rodada: 'rodada', turno: 'rodada', cena: 'cena', combate: 'cena', dia: 'dia' };
export const PER_TEXT = Object.freeze({ rodada: 'rodada', cena: 'cena', dia: 'dia' });

const ENTITY = { nbsp: ' ', ordm: 'o', ordf: 'a', mdash: '-', ndash: '-', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', laquo: '"', raquo: '"', szlig: 'ss' };
/** Desfaz as entidades HTML dos textos do compêndio ("voc&ecirc;" → "você"). */
export const decodeEntities = s => String(s ?? '')
  .replace(/&([a-zA-Z])(acute|grave|circ|tilde|uml|cedil|ring);/g, (_, l, m) => (l + { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', ring: '\u030A' }[m]).normalize('NFC'))
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, k) => ENTITY[k.toLowerCase()] ?? m);
/** Texto sem HTML (e sem entidades). */
export const plain = html => decodeEntities(String(html ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const OWN_USE = /\bvoce (?:so |tambem )?pode (?:usar|lancar|ativar|proferir|fazer)\b/;
/** O "uma vez por cena" fala de cada alvo, e não do uso do poder? `before`: a frase até ali; `after`: o que vem depois. */
function limitPerTarget(before, after) {
  if (/^ de crime\b/.test(after)) return true;
  if (/^,? (?:contra|numa?|em|por|com|para) (?:(?:uma?|cada|o|a) )?(?:mesm[oa] )?(?:criatura|alvo|aliado|oponente|inimigo|pessoa)\b/.test(after)) return true;
  if (/\b(?:criatura|alvo|aliado|construto|inimigo|oponente|vitima|pessoa)s? so pode[m]?\b/.test(before)) return true;
  return /\bapenas $/.test(before) && !OWN_USE.test(before);
}

/**
 * Limite de usos escrito no texto: { max, per } ou null.
 * "Uma vez por rodada, quando..." → { max: 1, per: 'rodada' }; "duas vezes por dia" → { max: 2, per: 'dia' }.
 * "por aventura" e "por semana" ficam de fora (o relógio do Toolkit não conta esses períodos), e também o limite que é
 * de cada alvo e não do poder: "fica atordoado (apenas uma vez por cena)", "uma vez por dia numa mesma criatura".
 */
export function parseUseLimit(text) {
  const f = fold(plain(text));
  for (const m of f.matchAll(/\b(uma|um|duas|dois|tres|quatro|cinco|seis|\d+) vez(?:es)? (?:a cada|por) (rodada|turno|cena|combate|dia)\b/g)) {
    const max = COUNT[m[1]] ?? Math.floor(num(m[1]));
    if (max > 0 && !limitPerTarget(f.slice(0, m.index).split(/[.;!?]/).pop(), f.slice(m.index + m[0].length))) return { max, per: PER[m[2]] };
  }
  return null;
}

/** Limite do item: flag do Toolkit (vence; false desliga) ou o texto. */
export function itemLimit({ flag = undefined, description = '' } = {}) {
  if (flag === false) return null;
  if (flag && typeof flag === 'object' && num(flag.max) > 0 && PER_TEXT[flag.per]) return { max: Math.floor(num(flag.max)), per: flag.per, source: 'ficha' };
  const p = parseUseLimit(description);
  return p ? { ...p, source: 'texto' } : null;
}

/** "1/1 nesta cena", "esgotado: 2/2 hoje". */
export function useText(used, max, per) {
  const when = { rodada: 'nesta rodada', cena: 'nesta cena', dia: 'hoje' }[per] ?? '';
  const u = Math.max(0, num(used)), m = Math.max(0, num(max));
  return `${u >= m ? 'esgotado: ' : ''}${u}/${m} ${when}`.trim();
}

/** Chave do contador de um item (sem pontos: vira caminho de flag). */
export const useKey = itemId => `item-${String(itemId ?? '').replace(/[^A-Za-z0-9_-]/g, '')}`;

/* ---------- registro ---------- */

export const TRIGGERS = Object.freeze({
  critico: 'Acerto crítico num ataque seu (ameaça que acerta; sem Defesa conhecida, a ameaça basta).',
  acerto: 'Você acertou um ataque (total ≥ Defesa gravada no cartão).',
  erro: 'Você errou um ataque.',
  abate: 'Um inimigo caiu a 0 PV ou menos durante o seu turno.',
  danoSofrido: 'Você perdeu PV.',
  queda: 'Você caiu a 0 PV ou menos.',
  inicioTurno: 'Começou o seu turno.',
  usou: 'Você usou o próprio poder.'
});

export const CONDITIONS = Object.freeze({
  furia: { text: 'em fúria', test: c => !!c.inFury },
  combate: { text: 'em combate', test: c => num(c.round) > 0 },
  primeiraRodada: { text: 'na primeira rodada do combate', test: c => num(c.round) === 1 },
  metadePv: { text: 'com metade dos PV ou menos', test: c => num(c.pvMax) > 0 && num(c.pv) <= num(c.pvMax) / 2 },
  semPm: { text: 'sem PM', test: c => num(c.pm) <= 0 },
  torcida: { text: 'com a torcida a favor', test: c => !!c.torcida },
  primeiroAtaque: { text: 'no primeiro ataque contra esse oponente na cena', test: c => !!c.primeiroAtaque },
  alvoFerido: { text: 'contra quem já sofreu dano nesta rodada', test: c => !!c.alvoFerido }
});

/**
 * Gatilhos de reação: quem reage é quem sofreu (ou um aliado de quem sofreu), ou quem agiu (ataque, acerto, magia,
 * poder, perícia). 'manual' é lembrete: o Toolkit não pergunta, só lista.
 */
export const REACTION_TRIGGERS = Object.freeze({
  atacado: 'Você é alvo de um ataque (o cartão de ataque chegou).',
  atingido: 'Um ataque acertou você (total ≥ sua Defesa).',
  errou: 'Um ataque errou você.',
  aliadoAtingido: 'Um ataque acertou um aliado seu (mesmo lado na cena).',
  danoSofrido: 'Você perdeu PV.',
  aliadoDano: 'Um aliado seu perdeu PV.',
  queda: 'Seus PV chegaram a 0 ou menos.',
  ataque: 'Você fez um ataque (filtros: arma, corpo, distancia).',
  acerto: 'Um ataque seu acertou (filtros: arma, corpo, distancia).',
  aliadoAcertou: 'Um aliado acertou um inimigo (alcance: de você até o inimigo).',
  aliadoManobra: 'Um aliado agarrou ou derrubou um inimigo num teste oposto do Toolkit (alcance: de você até o inimigo).',
  aliadoCritico: 'Um aliado fez um acerto crítico (alcance: de você até o aliado).',
  magia: 'Você lançou uma magia.',
  magiaInimiga: 'Um inimigo na cena lançou uma magia (alcance: de você até ele).',
  usouPoder: 'Você usou um poder (filtro poderUsado: nomes, vale o começo do nome).',
  pericia: 'Você fez um teste de perícia (filtro pericias: chaves do sistema, ex. acro, enge).',
  resistencia: 'Você rolou um teste de resistência pedido pelo Toolkit (filtros: teste fort/refl/vont, resultado passou/falhou).',
  manual: 'Lembrete: o Toolkit não pergunta (movimento, investida, manobra, escolha antes de rolar).'
});

/** Filtros de arma das reações (`reacao.arma`): basta um valer. */
export const WEAPON_FILTERS = Object.freeze({
  desarmado: 'ataque desarmado', arco: 'arco', foice: 'foice', fogo: 'arma de fogo', duasMaos: 'arma de duas mãos',
  agilLeve: 'arma ágil ou leve', alongada: 'arma alongada', versatil: 'arma versátil'
});

/** Decisões prontas da janela de uso (poderes-rules.js `decide`) e em que janelas valem (tipo do item rolado). */
export const DECISIONS = Object.freeze({
  marca: { poder: 'Marca da Presa', itens: ['arma'], texto: 'Marca da Presa (Dano): marcada só contra a presa.' },
  furtivo: { poder: 'Ataque Furtivo', itens: ['arma'], texto: 'Ataque Furtivo: alvo desprevenido ou flanqueado, uma vez por rodada.' },
  sangue: { poder: 'Sangue dos Inimigos', itens: ['arma'], texto: 'Sangue dos Inimigos: só em fúria, com o valor dos acúmulos.' },
  estudar: { poder: 'Estudar o Adversário', itens: ['arma'], texto: 'Estudar o Adversário: +2 por erro contra o mesmo alvo.' },
  sanguinario: { poder: 'Sanguinário', itens: ['arma', 'poder', 'magia'], texto: 'Sanguinário: o bônus dos acúmulos da cena.' },
  sequencia: { poder: 'Sequência de Golpes', itens: ['arma'], texto: 'Sequência de Golpes: contra quem você já acertou neste turno.' },
  abate: { poder: 'Tiro de Abate', itens: ['arma'], texto: 'Tiro de Abate: à distância; leva os dados da Marca da Presa.' },
  inimigo: { poder: 'Marca da Presa', itens: ['poder'], texto: 'Inimigo de (Criatura): só contra o tipo escolhido.' },
  'espreitar-sistema': { poder: 'Espreitar', itens: ['poder'], texto: 'Espreitar do compêndio: desmarcado (o Toolkit dá o bônus nos testes).' },
  espreitar: { poder: 'Espreitar', itens: ['pericia'], texto: 'Espreitar: bônus nos testes de perícia contra a presa.' }
});

export const ITEM_TYPES = Object.freeze(['arma', 'poder', 'magia', 'pericia', 'consumivel', 'equipamento']);

export const EFFECT_TYPES = Object.freeze({
  recuperar: 'recupera PV e/ou PM (sem passar do máximo)',
  condicao: 'aplica uma condição do sistema em você ou no alvo',
  nota: 'só avisa no chat'
});

const list = v => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);

/** Confere e normaliza uma entrada; erro com a explicação quando falta algo. */
export function normalizeEntry(def = {}) {
  const id = String(def.id ?? '').trim();
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Registro de poderes: id em minúsculas, números e hífen (ex.: "sede-sanguinaria").');
  if (def.ativo === false) return Object.freeze({ id, ativo: false, poderes: list(def.poder ?? def.poderes).map(String), quando: [] });
  const poderes = list(def.poder ?? def.poderes).map(String).filter(Boolean);
  if (!poderes.length) throw new Error(`Registro de poderes (${id}): informe o nome do poder.`);
  const quando = list(def.quando ?? def.janela?.quando).map(String);
  for (const q of quando) if (!CONDITIONS[q]) throw new Error(`Registro de poderes (${id}): condição desconhecida "${q}". Use: ${Object.keys(CONDITIONS).join(', ')}.`);
  const base = { id, poderes, quando, livro: String(def.livro ?? ''), texto: String(def.texto ?? '') };
  if (def.janela?.decisao !== undefined) {
    const decisao = String(def.janela.decisao);
    if (!DECISIONS[decisao]) throw new Error(`Registro de poderes (${id}): decisão desconhecida "${decisao}". Use: ${Object.keys(DECISIONS).join(', ')}.`);
    const itens = list(def.janela.itens ?? DECISIONS[decisao].itens).map(String);
    for (const t of itens) if (!ITEM_TYPES.includes(t)) throw new Error(`Registro de poderes (${id}): tipo de item "${t}" (use ${ITEM_TYPES.join(', ')}).`);
    return Object.freeze({ ...base, texto: base.texto || DECISIONS[decisao].texto, janela: Object.freeze({ decisao, itens: Object.freeze(itens), nota: String(def.janela.nota ?? '') }) });
  }
  if (def.reacao) {
    const r = def.reacao;
    const gatilho = String(r.gatilho ?? '');
    if (!REACTION_TRIGGERS[gatilho]) throw new Error(`Registro de poderes (${id}): reacao.gatilho deve ser ${Object.keys(REACTION_TRIGGERS).join(', ')}.`);
    const reduzir = ['metade', 'tudo'].includes(r.reduzir) ? r.reduzir : r.reduzir?.pericia ? Object.freeze({ pericia: String(r.reduzir.pericia) }) : num(r.reduzir) > 0 ? Math.floor(num(r.reduzir)) : null;
    const limite = def.limite && PER_TEXT[def.limite.per] ? { per: def.limite.per, max: Math.max(1, Math.floor(num(def.limite.max) || 1)) } : null;
    const arma = list(r.arma).map(String);
    for (const a of arma) if (!WEAPON_FILTERS[a]) throw new Error(`Registro de poderes (${id}): reacao.arma "${a}" (use ${Object.keys(WEAPON_FILTERS).join(', ')}).`);
    const teste = r.teste ? String(r.teste) : null;
    if (teste && !['fort', 'refl', 'vont'].includes(teste)) throw new Error(`Registro de poderes (${id}): reacao.teste deve ser fort, refl ou vont.`);
    const resultado = r.resultado ? String(r.resultado) : null;
    if (resultado && !['passou', 'falhou'].includes(resultado)) throw new Error(`Registro de poderes (${id}): reacao.resultado deve ser passou ou falhou.`);
    return Object.freeze({
      ...base, limite,
      reacao: Object.freeze({
        gatilho, corpo: !!r.corpo, distancia: !!r.distancia, alcance: num(r.alcance) > 0 ? num(r.alcance) : null, reduzir, pergunta: String(r.pergunta ?? ''),
        arma: Object.freeze(arma), pericias: Object.freeze(list(r.pericias).map(String)), poderUsado: Object.freeze(list(r.poderUsado).map(String)),
        teste, resultado,
        // Poder de grupo: outro personagem com o mesmo poder na cena (e quem causou o gatilho também o tem).
        grupo: !!r.grupo, foraDeCombate: !!r.foraDeCombate, usosDoGrupo: !!r.usosDoGrupo, exceto: r.exceto ? String(r.exceto) : ''
      })
    });
  }
  if (def.janela) {
    const efeito = String(def.janela.efeito ?? '').trim();
    if (!efeito) throw new Error(`Registro de poderes (${id}): janela.efeito é o nome do efeito de uso a marcar.`);
    return Object.freeze({ ...base, janela: Object.freeze({ efeito, nota: String(def.janela.nota ?? '') }) });
  }
  const gatilhos = list(def.gatilho ?? def.gatilhos).map(String);
  if (!gatilhos.length) throw new Error(`Registro de poderes (${id}): informe o gatilho (${Object.keys(TRIGGERS).join(', ')}).`);
  for (const g of gatilhos) if (!TRIGGERS[g]) throw new Error(`Registro de poderes (${id}): gatilho desconhecido "${g}". Use: ${Object.keys(TRIGGERS).join(', ')}.`);
  const e = def.efeito ?? {};
  if (!EFFECT_TYPES[e.tipo]) throw new Error(`Registro de poderes (${id}): efeito.tipo deve ser ${Object.keys(EFFECT_TYPES).join(', ')}.`);
  const efeito = e.tipo === 'recuperar' ? { tipo: 'recuperar', pv: Math.max(0, num(e.pv)), pm: Math.max(0, num(e.pm)) }
    : e.tipo === 'condicao' ? { tipo: 'condicao', id: String(e.id ?? ''), duracao: e.duracao ?? null, em: e.em === 'alvo' ? 'alvo' : 'voce' }
      : { tipo: 'nota', texto: String(e.texto ?? '') };
  if (efeito.tipo === 'condicao' && !efeito.id) throw new Error(`Registro de poderes (${id}): efeito.id é a condição do sistema (ex.: "abalado").`);
  const limite = def.limite && PER_TEXT[def.limite.per] ? { per: def.limite.per, max: Math.max(1, Math.floor(num(def.limite.max) || 1)) } : null;
  return Object.freeze({ ...base, gatilhos, efeito: Object.freeze(efeito), limite });
}

/** Entradas que vêm com o Toolkit (regras já automatizadas antes, agora pelo registro). */
export const BUILTIN = Object.freeze([
  normalizeEntry({
    id: 'sede-sanguinaria', poder: 'Sede Sanguinária', gatilho: ['critico', 'abate'], quando: ['furia'],
    efeito: { tipo: 'recuperar', pv: 10, pm: 2 }, livro: 'Heróis de Arton',
    texto: 'Em fúria, ao fazer um acerto crítico ou derrubar um inimigo: recupera 10 PV e 2 PM.'
  }),
  normalizeEntry({
    id: 'primeiro-sangue', poder: 'Primeiro Sangue', quando: ['primeiraRodada'], livro: 'Heróis de Arton p. 62',
    janela: { efeito: 'Primeiro Sangue', nota: 'Primeiro Sangue: só na primeira rodada do combate.' }
  }),
  normalizeEntry({
    id: 'furacao-de-laminas', poder: 'Furacão de Lâminas', gatilho: 'erro', limite: { per: 'rodada', max: 1 }, livro: 'Guia de Deuses Menores p. 32',
    efeito: { tipo: 'nota', texto: 'Errou corpo a corpo? 2 PM para atacar outra criatura ao alcance com a mesma arma.' }
  }),
  normalizeEntry({
    id: 'bala-nas-costas', poder: 'Bala nas Costas', quando: ['primeiroAtaque'], livro: 'Heróis de Arton p. 147',
    janela: { efeito: 'Bala nas Costas', nota: 'Bala nas Costas: só no primeiro ataque contra o oponente na cena.' }
  }),
  normalizeEntry({
    id: 'pestes-oportunistas', poder: 'Pestes Oportunistas', gatilho: 'acerto', quando: ['alvoFerido'], limite: { per: 'rodada', max: 1 }, livro: 'Ameaças de Arton p. 183',
    efeito: { tipo: 'nota', texto: 'O alvo já sofreu dano nesta rodada: +1d6 do mesmo tipo (1d8 veterano, 1d10 campeão, 1d12 lenda).' }
  }),
  normalizeEntry({
    id: 'competidor-do-circuito', poder: 'Competidor do Circuito', gatilho: 'abate', quando: ['torcida'], livro: 'Atlas de Arton p. 472',
    efeito: { tipo: 'recuperar', pm: 1 }, texto: 'Sob efeito de Torcida, reduzir um inimigo a 0 PV com ataque corpo a corpo: recupera 1 PM.'
  }),
  normalizeEntry({
    id: 'roedor-critico', poder: 'Roedor', gatilho: 'critico', livro: 'Ameaças de Arton p. 162',
    efeito: { tipo: 'nota', texto: 'Se o crítico foi com a mordida: a armadura do alvo fica avariada; sem armadura, +1 no multiplicador.' }
  }),
  // As decisões que eram de poderes-actions.js (um ouvinte só para a janela de uso, em registro.js).
  ...Object.entries(DECISIONS).map(([decisao, d]) => normalizeEntry({ id: `janela-${decisao}`, poder: d.poder, janela: { decisao } })),
  // Poderes de Reação do compêndio que o texto sozinho não resolve (reacoes-catalogo.js).
  ...REACTION_CATALOG.map(def => normalizeEntry({ id: `reacao-${slugOf(list(def.poder)[0])}`, livro: 'compêndio do sistema', ...def }))
]);

/** A entrada é uma das que vêm com o Toolkit (não do mestre)? */
export const isBuiltin = entry => BUILTIN.includes(entry);

/** As condições valem? Devolve { ok, falta: [texto] }. */
export function conditionsHold(entry, ctx = {}) {
  const falta = (entry?.quando ?? []).filter(q => !CONDITIONS[q].test(ctx)).map(q => CONDITIONS[q].text);
  return { ok: !falta.length, falta };
}

/**
 * Entradas que disparam: o personagem tem o poder, o gatilho bate e as condições valem.
 * `powers`: nomes dos poderes da ficha (qualquer grafia). `usedPower`: no gatilho "usou", o nome do poder usado.
 */
export function firing(entries = [], { trigger, powers = [], ctx = {}, usedPower = '' } = {}) {
  const have = new Set(powers.map(fold));
  return entries.filter(e => e.gatilhos?.includes(trigger)
    && e.poderes.some(p => have.has(fold(p)))
    && (trigger !== 'usou' || e.poderes.some(p => fold(p) === fold(usedPower)))
    && conditionsHold(e, ctx).ok);
}

/**
 * Entradas de janela para os poderes da ficha. As decisões prontas valem sempre que o efeito de uso existe (o efeito
 * já vem do poder: Ataque Furtivo é habilidade de classe, Inimigo de tem vários nomes).
 */
export const windowEntries = (entries = [], powers = []) => {
  const have = new Set(powers.map(fold));
  return entries.filter(e => e.janela && e.ativo !== false && (e.janela.decisao || e.poderes.some(p => have.has(fold(p)))));
};

/** O efeito de uso da janela é o da entrada? (o nome do efeito começa com o nome pedido). */
export const effectMatches = (entry, effectName) => !!entry?.janela?.efeito && fold(effectName).startsWith(fold(entry.janela.efeito));

/**
 * Entrada da janela que cuida de um efeito de uso: a decisão do tipo do efeito (`kind`, de poderes-rules.js
 * `kindOf`) se vale nesta janela (`itemType`); senão a entrada cujo efeito tem o nome.
 */
export function windowEntryFor(entries = [], { kind = '', effectName = '', itemType = '' } = {}) {
  const decision = kind ? entries.find(e => e.janela?.decisao === kind) : null;
  if (decision) return decision.janela.itens.includes(itemType) ? decision : null;
  return entries.find(e => effectMatches(e, effectName)) ?? null;
}

/** PV e PM depois de recuperar, sem passar do máximo (nem tirar quem já está acima). */
export function recovery({ pv = 0, pvMax = 0, pm = 0, pmMax = 0 } = {}, { pv: addPv = 0, pm: addPm = 0 } = {}) {
  const up = (v, max, n) => Math.max(num(v), Math.min(num(v) + num(n), num(max)));
  return { pv: up(pv, pvMax, addPv), pm: up(pm, pmMax, addPm) };
}

/** Linha do chat para o que aconteceu. */
export function resultLine(entry, r = {}) {
  const nome = entry.poderes[0];
  if (entry.efeito.tipo === 'recuperar') {
    const g = r.gained ?? {};
    return [nome, g.pv || g.pm ? `recuperou ${num(g.pv)} PV e ${num(g.pm)} PM` : 'PV e PM já estão no máximo'];
  }
  if (entry.efeito.tipo === 'condicao') return [nome, r.applied ? `${r.who ?? 'alvo'}: ${entry.efeito.id}` : `${entry.efeito.id} não pegou${r.reason ? ` (${r.reason})` : ''}`];
  return [nome, entry.efeito.texto || entry.texto || 'disparou'];
}

export const REGISTRY_EVENTS = Object.freeze({
  powerTriggered: 'Uma entrada do registro de poderes disparou (cliente que aplicou). Dados: actor, entry, trigger, result.',
  reactionOffered: 'O Toolkit perguntou a alguém se usa uma reação (mestre ativo). Dados: actor, item, entry, trigger, users.',
  reactionUsed: 'Uma reação foi usada pela pergunta do Toolkit (cliente que usou). Dados: actor, item, entry, trigger, reduced.'
});
