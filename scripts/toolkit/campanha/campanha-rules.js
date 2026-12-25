/**
 * Regras de campanha das Jornadas Heroicas — regras puras.
 * - Contadores da aventura: um valor com nome que sobe e desce. O modelo é Lei & Ordem (Fim dos Tempos, Arco 2 p. 74 e 75).
 * - Atividades na cidade (idem, p. 76 e 77): 8 horas, T$ 50 a 150 e um bônus até o fim da aventura.
 * - Regras para grupos (Fim dos Tempos, Arco 1 p. 60): nome, líder e base.
 */
export const BOOK = Object.freeze({
  contador: 'Fim dos Tempos, Arco 2 p. 74', atividades: 'Fim dos Tempos, Arco 2 p. 76', grupo: 'Fim dos Tempos, Arco 1 p. 60'
});
const int = v => Math.trunc(Number(v) || 0);

/* ---------- contadores ---------- */

export const LAW_AND_ORDER = Object.freeze({ nome: 'Lei & Ordem', valor: 20, sessao: -1, atividade: true, nota: 'Cada prova no fim da aventura vale +1, até cinco.' });

/** { id, nome, valor, sessao: muda isto a cada sessão, atividade: cada atividade na cidade gasta 1, publico, nota } */
export function normalizeCounters(list = []) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(c => c?.id && String(c.nome ?? '').trim() && !seen.has(c.id) && seen.add(c.id)).map(c => ({
    id: String(c.id), nome: String(c.nome).trim(), valor: Math.max(0, int(c.valor)), sessao: int(c.sessao), atividade: !!c.atividade, publico: c.publico !== false, nota: String(c.nota ?? '').trim()
  }));
}
export const stepCounter = (list, id, change) => normalizeCounters(list).map(c => (c.id === id ? { ...c, valor: Math.max(0, c.valor + int(change)) } : c));
export const sessionCounters = list => normalizeCounters(list).map(c => ({ ...c, valor: Math.max(0, c.valor + c.sessao) }));
export const activityCounters = list => normalizeCounters(list).map(c => (c.atividade ? { ...c, valor: Math.max(0, c.valor - 1) } : c));
/** O que mudou entre duas listas: [{ nome, de, para, publico }]. */
export const counterDiff = (before, after) => after.flatMap(c => {
  const old = before.find(x => x.id === c.id);
  return old && old.valor !== c.valor ? [{ nome: c.nome, de: old.valor, para: c.valor, publico: c.publico }] : [];
});

/* ---------- atividades na cidade ---------- */

const CRAFTS = ['alfa', 'alqu', 'arme', 'arte', 'cozi', 'enge'];
/** `s`: perícias; `a`: atributos; `walk`: deslocamento; `cd`: CD das magias; `pv`/`pm`: temporários; `pick`: escolha uma perícia (+2); `text`: o que fica por conta da mesa. */
const A = (label, cost, fx) => Object.freeze({ label, cost, ...fx });
export const ACTIVITIES = Object.freeze({
  medusas: A('Atelier de Esculturas das Medusas', 100, { text: '+5 em Furtividade durante uma cena, se ficar parado.' }),
  aula: A('Aula Aberta', 100, { pick: 'int' }),
  magia: A('Aula de Magia', 100, { text: 'Conhece mais uma magia arcana de 1º círculo.' }),
  autopsia: A('Autópsia Extraplanar', 50, { s: { cura: 2, mist: 2 } }),
  corte: A('Baile da Corte', 50, { s: { dipl: 2, nobr: 2 } }),
  populacho: A('Baile do Populacho', 50, { s: { enga: 2, fort: 2 } }),
  trogs: A('Banho de Sol com os Trogs', 150, { text: 'Um uso de Mau Cheiro. Quem já tem usa uma vez sem gastar PM.' }),
  hynne: A('Banquete Hynne', 150, { a: { con: 2 } }),
  rua: A('Briga de Rua', 150, { a: { for: 1, des: 1 } }),
  taverna: A('Briga de Taverna', 100, { s: { guer: 2 }, pv: '1d4' }),
  cassino: A('Cassino', 150, { text: 'Rola novamente um único teste qualquer.' }),
  osteon: A('Causos dos Osteon', 100, { text: 'Um uso de Lendas e Histórias. Quem já tem usa uma vez sem gastar PM.' }),
  animais: A('Circo (animais)', 50, { s: { ades: 2, fort: 2 } }),
  palhacos: A('Circo (palhaços)', 50, { s: { enga: 2, ladi: 2 } }),
  trapezio: A('Circo (trapézio)', 50, { s: { atle: 2, refl: 2 } }),
  braco: A('Competição de Queda de Braço', 100, { a: { for: 1 }, s: { inti: 2 } }),
  alvo: A('Competição de Tiro ao Alvo', 100, { s: { pont: 1, perc: 2 } }),
  corrida: A('Corrida', 100, { walk: 3 }),
  bigas: A('Corrida de Bigas', 100, { s: { pilo: 2 }, text: 'O veículo ganha +3 m de deslocamento.' }),
  cavalos: A('Corrida de Cavalos', 100, { s: { cava: 2 }, text: '+3 m de deslocamento quando montado.' }),
  cervejas: A('Degustação de Cervejas Anãs', 100, { s: { guer: 2 }, text: 'Resistência a magia +1.' }),
  vinhos: A('Degustação de Vinhos Élficos', 100, { s: { perc: 2 }, cd: 1 }),
  discurso: A('Discurso da Rainha-Imperatriz (uma vez por semana)', 150, { a: { car: 2 } }),
  filosofia: A('Discussão Filosófica', 150, { a: { int: 1, sab: 1 } }),
  dueloBardos: A('Duelo de Bardos', 50, { s: { atua: 2, inic: 2 } }),
  espadachins: A('Duelo de Espadachins', 100, { s: { luta: 1, inic: 2 } }),
  arruaceiros: A('Espetáculo de Bardos Arruaceiros', 100, { pv: '1d6' }),
  dancantes: A('Espetáculo de Bardos Dançantes', 100, { a: { des: 1 }, s: { enga: 2 } }),
  refinados: A('Espetáculo de Bardos Refinados', 100, { a: { car: 1 }, s: { conh: 2 } }),
  rurais: A('Espetáculo de Bardos Rurais', 100, { s: { fort: 2, vont: 2 } }),
  magoRua: A('Espetáculo de Mago de Rua', 50, { s: { mist: 2 }, text: 'Resistência a magia arcana +1.' }),
  festa: A('Festa Ilegal', 50, { s: { furt: 2, inve: 2 } }),
  contemporanea: A('Galeria de Arte Contemporânea', 50, { s: { enga: 2, perc: 2 } }),
  tradicional: A('Galeria de Arte Tradicional', 50, { s: { conh: 2 }, pick: 'ofic' }),
  goblin: A('Hospitalidade Goblin', 100, { text: '+5 em Fortitude para resistir a venenos e doenças.' }),
  dahllan: A('Jardinagem com as Dahllan', 100, { text: 'Dorme ao relento como se fosse condição confortável.' }),
  jejum: A('Jejum com os Suraggel', 100, { cd: 2, text: 'O bônus na CD é só das magias divinas.' }),
  leilao: A('Leilão', 50, { s: { intu: 2 }, pick: 'ofic' }),
  leilaoIlegal: A('Leilão Ilegal', 100, { s: { furt: 2, intu: 2, ladi: 2 } }),
  arena: A('Luta de Arena Menor', 50, { s: { cura: 2, atua: 2 } }),
  arenaIlegal: A('Luta em Arena Ilegal', 50, { s: { furt: 2, inti: 2 } }),
  guru: A('Meditação com Guru', 100, { a: { sab: 1 }, s: { mist: 2 } }),
  missa: A('Missa na Catedral de Valkaria (uma vez por semana)', 150, { text: 'Conhece mais uma magia divina do maior círculo que pode lançar.' }),
  narguiles: A('Narguilés Qareen', 100, { cd: 2, text: 'O bônus na CD é só das magias arcanas.' }),
  romance: A('Noite Romântica', 150, { a: { con: 1, car: 1 } }),
  opera: A('Ópera Anã', 150, { a: { int: 1 }, s: { fort: 2 } }),
  academia: A('Palestra na Academia Arcana (uma vez por semana)', 150, { text: 'Conhece mais uma magia arcana do maior círculo que pode lançar.' }),
  fim: A('Pregação do Fim do Mundo', 50, { s: { reli: 2 }, text: 'Resistência a magia divina +1.' }),
  silfides: A('Pregar Peças com as Sílfides', 150, { text: 'Imunidade a um único efeito de ilusão, à sua escolha.' }),
  refeicao: A('Refeição em Taverna', 100, { s: { dipl: 2 }, pm: '1d4' }),
  restaurante: A('Restaurante de Luxo', 100, { s: { nobr: 2 }, pm: '1d4' }),
  igreja: A('Rezar na Igreja', 100, { text: 'Conhece mais uma magia divina de 1º círculo.' }),
  sarau: A('Sarau no Cemitério', 50, { s: { furt: 2, inti: 2 } }),
  desastre: A('Serviço Voluntário (desastre)', 100, { a: { des: 1 }, s: { sobr: 2 } }),
  escola: A('Serviço Voluntário (escola)', 100, { a: { int: 1 }, s: { dipl: 2 } }),
  guarda: A('Serviço Voluntário (guarda)', 100, { a: { for: 1 }, s: { inve: 2 } }),
  hospital: A('Serviço Voluntário (hospital)', 100, { a: { car: 1 }, s: { cura: 2 } }),
  masmorra: A('Serviço Voluntário (masmorra)', 100, { a: { sab: 1 }, s: { ladi: 2 } }),
  refeitorio: A('Serviço Voluntário (refeitório)', 100, { a: { con: 1 }, s: { vont: 2 } }),
  comedia: A('Teatro (comédia)', 50, { s: { ladi: 2, atua: 2 } }),
  tragedia: A('Teatro (tragédia)', 50, { s: { nobr: 2, atua: 2 } }),
  sereias: A('Termas com as Sereias', 150, { text: 'Imunidade a um único efeito que afete ou controle a mente, à sua escolha.' }),
  invento: A('Teste de Invento', 150, { s: { conh: 2 }, pm: '1d4' }),
  minotauro: A('Treinamento Militar Minotauro', 50, { text: 'Ignora uma única condição de cansaço.' }),
  esportivo: A('Treino Esportivo', 100, { a: { des: 1 }, s: { atle: 2 } }),
  arenaValkaria: A('Luta na Arena de Valkaria (uma vez por semana)', 0, { a: { for: 2 }, s: { luta: 2 }, text: 'Só para quem lutou nas qualificatórias.' })
});

const INT_SKILLS = ['conh', 'guer', 'inve', 'mist', 'nobr', ...CRAFTS];
/** Perícias que a atividade deixa escolher ([] se ela não pede escolha). */
export const activityPicks = id => ({ int: INT_SKILLS, ofic: CRAFTS }[ACTIVITIES[id]?.pick] ?? []);
/** Mudanças do efeito: [[chave, valor]]. */
export function activityChanges(id, pick = '') {
  const x = ACTIVITIES[id];
  if (!x) return [];
  const picks = activityPicks(id), chosen = picks.includes(pick) ? [[`system.pericias.${pick}.bonus`, 2]] : [];
  return [
    ...Object.entries(x.a ?? {}).map(([k, v]) => [`system.atributos.${k}.bonus`, v]),
    ...Object.entries(x.s ?? {}).map(([k, v]) => [`system.pericias.${k}.bonus`, v]),
    ...chosen, ...(x.walk ? [['system.attributes.movement.walk.bonus', x.walk]] : []), ...(x.cd ? [['system.attributes.cd', x.cd]] : [])
  ];
}

/* ---------- regras para grupos ---------- */

/** Bônus de Iniciativa do líder: +1 por membro, divididos como o grupo quiser. Aparado ao total. */
export function splitInitiative(ids, wanted = {}) {
  let left = ids.length;
  return Object.fromEntries(ids.map(id => { const n = Math.min(left, Math.max(0, int(wanted[id]))); left -= n; return [id, n]; }));
}
/** PM da base: a média dos PM máximos do grupo; o gasto volta 1 por dia. */
export const basePool = (maxima = []) => (maxima.length ? Math.floor(maxima.reduce((s, n) => s + Math.max(0, int(n)), 0) / maxima.length) : 0);
export function basePM(pool, { gasto = 0, dia = 0 } = {}, today = 0) {
  const spent = Math.min(pool, Math.max(0, int(gasto) - Math.max(0, int(today) - int(dia))));
  return { pool, spent, left: pool - spent };
}
