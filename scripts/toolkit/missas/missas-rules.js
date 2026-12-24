/**
 * Missas (Tormenta20 JdA p. 57-58, Heróis de Arton p. 64, Deuses de Arton) — regras puras, testáveis em Node.
 *
 * Regras gerais (JdA p. 58):
 * - Rezar uma Missa leva uma hora e gasta T$ 25 em materiais. O mesmo celebrante pode aplicar mais de um poder de
 *   Missa na mesma celebração: cada poder a mais custa +T$ 25.
 * - Afeta até 1 + Sabedoria pessoas, presentes do início ao fim.
 * - Os efeitos duram um dia; a mesma criatura só recebe a mesma Missa uma vez por dia.
 * Mestre Celebrante (JdA p. 58; esclarecido em Heróis de Arton p. 64): dez vezes mais pessoas e benefícios dobrados —
 * bônus numéricos dobram, PV/PM concedidos dobram, benefício de uso único ganha um uso a mais.
 * Catedral (domínio, Heróis de Arton): uma vez por dia, os efeitos de uma Missa são dobrados.
 * Dois "dobros" juntos viram triplo (multiplicadores somam: ×2 e ×2 = ×3).
 * Usurpador (Heróis de Arton p. 41, Poder de Clérigo): substitui Sabedoria por Carisma nos poderes de clérigo com
 * efeito baseado nesse atributo; nas Missas, o limite de pessoas, a Bênção da Vida e a Elevação do Espírito usam
 * Carisma. Clérigo e Usurpador na mesma ficha: o jogador escolhe (o padrão é a classe com mais níveis).
 * Itens (Deuses de Arton): Cajado de Pastor (+5 PV e +1 PM temporários por participante) e Incenso, gasto na
 * Missa (+2 PM temporários por participante). Cumulativos com a Missa e fora do dobro.
 *
 * Campos do sistema 1.5.015 usados nos efeitos (modo 2 = somar; os campos de modificadores são listas de texto):
 * modificadores.ataque.geral, modificadores.dano.geral, attributes.defesa.bonus, pericias.<fort|refl|vont>.bonus,
 * modificadores.pericias.atr.sab, attributes.cd, tracos.resistencias.<tipo>.bonus.
 */

export const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };

export const BASE_COST = 25;       // T$ por poder de Missa
export const DURATION_DAYS = 1;
export const CELEBRATION_HOURS = 1;

const add = (key, value) => ({ key, mode: 2, value });

/**
 * Catálogo. Cada Missa:
 * - id, name, book, text (resumo do livro), match (nome do poder na ficha, sem acento), minLevel (nível de clérigo)
 * - pv / pm: PV ou PM temporários ({ level, sab } → número); changes: bônus (valor base, dobra com o fator)
 * - uses: benefício de uso único (Superar as Limitações, Compartilhar Milagre)
 * - days: duração em dias (Súplica: uma semana); note: o que fica a cargo da mesa.
 */
export const MISSAS = Object.freeze([
  { id: 'bencao', name: 'Bênção da Vida', book: 'Jogo do Ano p. 58', match: ['missa: bencao da vida'],
    text: 'Os participantes recebem PV temporários iguais ao nível do celebrante + Sabedoria.',
    pv: ({ level, sab }) => int(level) + int(sab) },
  { id: 'chamado', name: 'Chamado às Armas', book: 'Jogo do Ano p. 58', match: ['missa: chamado as armas'],
    text: 'Os participantes recebem +1 em testes de ataque e rolagens de dano.',
    changes: [['system.modificadores.ataque.geral', 1], ['system.modificadores.dano.geral', 1]], summary: n => `+${n} ataque e dano` },
  { id: 'elevacao', name: 'Elevação do Espírito', book: 'Jogo do Ano p. 58', match: ['missa: elevacao do espirito'],
    text: 'Os participantes recebem PM temporários iguais à Sabedoria do celebrante.',
    pm: ({ sab }) => int(sab) },
  { id: 'escudo', name: 'Escudo Divino', book: 'Jogo do Ano p. 58', match: ['missa: escudo divino'],
    text: 'Os participantes recebem +1 na Defesa e em testes de resistência.',
    changes: [['system.attributes.defesa.bonus', 1], ['system.pericias.fort.bonus', 1], ['system.pericias.refl.bonus', 1], ['system.pericias.vont.bonus', 1]], summary: n => `+${n} Defesa e resistências` },
  { id: 'superar', name: 'Superar as Limitações', book: 'Jogo do Ano p. 58', match: ['missa: superar as limitacoes'],
    text: 'Cada participante recebe +1d6 num único teste à escolha, mesmo depois de rolar o dado.',
    uses: 1, summary: n => `+1d6 num teste (${n} uso${n > 1 ? 's' : ''})` },
  { id: 'imposicao', name: 'Imposição da Vontade', book: 'Heróis de Arton p. 64', match: ['missa: imposicao da vontade'],
    text: 'A CD para resistir às habilidades dos participantes aumenta em +1.',
    changes: [['system.attributes.cd', 1]], summary: n => `+${n} na CD` },
  { id: 'mente', name: 'Mente Abençoada', book: 'Heróis de Arton p. 64', match: ['missa: mente abencoada'],
    text: 'Os participantes recebem +2 em testes de perícias baseadas em Sabedoria.',
    changes: [['system.modificadores.pericias.atr.sab', 2]], summary: n => `+${n} em perícias de Sabedoria` },
  { id: 'compartilhar', name: 'Compartilhar Milagre', book: 'Heróis de Arton p. 64', match: ['missa: compartilhar milagre'], minLevel: 17,
    text: 'Escolha um poder concedido seu. Até o fim do dia, cada participante pode usá-lo durante 1 rodada, como se fosse devoto da sua divindade (os demais pré-requisitos ainda valem).',
    uses: 1, power: true, summary: n => `poder concedido por 1 rodada (${n} uso${n > 1 ? 's' : ''})` },
  { id: 'suplica', name: 'Súplica à Deusa das Trevas', book: 'Deuses de Arton p. 22', match: [], god: 'Tenebra', needs: 'autoridade eclesiastica', days: 7,
    text: 'Em um templo de Tenebra, à noite. Dura uma semana: redução de luz e fogo 5 e um dado extra de dano nos efeitos de trevas. À noite, os benefícios dobram.',
    changes: [['system.tracos.resistencias.luz.bonus', 5], ['system.tracos.resistencias.fogo.bonus', 5]], summary: n => `redução de luz e fogo ${n}`,
    note: '+1 dado de dano nos efeitos de trevas; à noite os benefícios dobram (a mesa aplica).' },
  { id: 'mudanca', name: 'Mudança (Exegeta do Akzath)', book: 'Deuses de Arton, Exegeta do Akzath', match: ['mudanca'], distinction: true,
    text: 'Cada participante pode trocar o atributo-chave de uma característica (Defesa, uma habilidade, uma perícia ou o dano de um item) por outro, pela duração da Missa.',
    note: 'Cada participante escolhe a característica e o atributo novo (a mesa aplica).' }
]);

export const MISSA = Object.freeze(Object.fromEntries(MISSAS.map(m => [m.id, m])));

/** Itens que mudam a Missa (Deuses de Arton). */
export const MISSA_ITEMS = Object.freeze({
  cajado: { name: 'Cajado de Pastor', match: 'cajado de pastor', pv: 5, pm: 1, consumed: false, text: 'Cada participante recebe 5 PV e 1 PM temporários a mais.' },
  incenso: { name: 'Incenso', match: 'incenso', pv: 0, pm: 2, consumed: true, text: 'Gasto na Missa: cada participante recebe 2 PM temporários a mais.' }
});

/** Ganchos (prefixo t20Toolkit.). */
export const MISSA_EVENTS = Object.freeze({
  missaCelebrated: 'Uma Missa foi celebrada e os efeitos foram aplicados (só no cliente que grava).',
  missaUndone: 'Uma Missa foi desfeita pelo cartão do chat (só no cliente que grava).',
  missaBenefitUsed: 'Um participante usou um benefício de uso único (Superar as Limitações, Compartilhar Milagre).'
});

/** Missa reconhecida pelo nome do poder ("Missa: Bênção da Vida") ou null. */
export function missaOfPower(name) {
  const n = fold(name).replace(/\s+/g, ' ');
  for (const m of MISSAS) if (m.match.some(x => n === x || (x.length > 8 && n.startsWith(x)))) return m;
  return null;
}

export const isMissaPower = name => /^missa\s*:/.test(fold(name));

/**
 * Missas que o celebrante conhece.
 * @param {{ powers: string[], god?: string, level?: number, all?: boolean }} c  nomes dos poderes, divindade, nível
 * @returns {Array<{ missa, known: boolean, reason: string }>} todas as Missas, com `known` e o motivo de faltar
 */
export function knownMissas({ powers = [], god = '', clericLevel = 0, all = false } = {}) {
  const names = powers.map(p => fold(p));
  const has = key => names.some(n => n === key || n.startsWith(`${key} `) || n.startsWith(`${key}(`));
  return MISSAS.map(m => {
    let known = false, reason = '';
    if (m.god) {
      known = fold(god) === fold(m.god) && has(m.needs);
      reason = known ? '' : `Devoto de ${m.god} com Autoridade Eclesiástica.`;
    } else if (m.distinction) {
      known = names.some(n => n.includes(m.match[0]));
      reason = known ? '' : 'Conceito Mudança do Exegeta do Akzath.';
    } else {
      known = names.some(n => m.match.includes(n.replace(/\s+/g, ' ')));
      reason = known ? '' : `Poder Missa: ${m.name}.`;
    }
    if (known && m.minLevel && clericLevel && clericLevel < m.minLevel) { known = false; reason = `${m.minLevel}º nível de clérigo.`; }
    return { missa: m, known: known || all, reason: known ? '' : reason };
  });
}

/** Mestre Celebrante na ficha? */
export const hasMasterCelebrant = powers => powers.some(p => fold(p) === 'mestre celebrante');

/** Fator dos benefícios: 1 + um por dobro (Mestre Celebrante, Catedral). */
export const boostFactor = ({ master = false, cathedral = false } = {}) => 1 + (master ? 1 : 0) + (cathedral ? 1 : 0);

export const ATTR_LABEL = Object.freeze({ sab: 'Sabedoria', car: 'Carisma' });
export const ATTR_SHORT = Object.freeze({ sab: 'Sab', car: 'Car' });

/**
 * Atributo das Missas do celebrante.
 * @param {{ classes: Array<{key: string, level: number}>, choice?: 'sab'|'car' }} o  classes da ficha (key sem acento)
 * @returns {{ key: 'sab'|'car', options: string[], reason: string }} options com mais de um item = o jogador escolhe
 */
export function missaAttribute({ classes = [], choice = '' } = {}) {
  const lv = keys => classes.filter(c => keys.includes(fold(c.key ?? c.name))).reduce((s, c) => s + int(c.level), 0);
  const usurp = lv(['usurpador']), cleric = lv(['clerigo', 'cruzado', 'frade']);
  if (!usurp) return { key: 'sab', options: ['sab'], reason: '' };
  const reason = 'Usurpador: Carisma no lugar de Sabedoria nos poderes de clérigo (Heróis de Arton p. 41).';
  if (!cleric) return { key: 'car', options: ['car'], reason };
  const key = ['sab', 'car'].includes(choice) ? choice : (usurp > cleric ? 'car' : 'sab');
  return { key, options: ['sab', 'car'], reason };
}

/** Quantas pessoas a Missa afeta: 1 + Sab (ou Car do Usurpador; mínimo 1), dez vezes mais com Mestre Celebrante. */
export const maxParticipants = ({ sab = 0, master = false } = {}) => Math.max(1, 1 + int(sab)) * (master ? 10 : 1);

/** Custo em T$: 25 por poder de Missa aplicado (Súplica e Mudança contam como Missa). */
export const missaCost = count => Math.max(0, int(count)) * BASE_COST;

/**
 * Benefício de uma Missa para um participante.
 * @returns {{ id, name, pv, pm, uses, changes: Array<{key,mode,value}>, lines: string[], days, note }}
 */
export function missaBenefit(missa, { level = 0, sab = 0, factor = 1 } = {}) {
  const m = typeof missa === 'string' ? MISSA[missa] : missa;
  if (!m) throw new Error(`Missa desconhecida: ${missa}`);
  const f = Math.max(1, int(factor));
  const pv = m.pv ? Math.max(0, m.pv({ level, sab })) * f : 0;
  const pm = m.pm ? Math.max(0, m.pm({ level, sab })) * f : 0;
  const uses = m.uses ? m.uses * f : 0;
  const changes = (m.changes ?? []).map(([key, v]) => add(key, String(v * f)));
  const lines = [];
  if (pv) lines.push(`${pv} PV temporários`);
  if (pm) lines.push(`${pm} PM temporários`);
  if (m.summary) lines.push(m.summary(m.changes?.length ? m.changes[0][1] * f : uses));
  return { id: m.id, name: m.name, pv, pm, uses, changes, lines, days: m.days ?? DURATION_DAYS, note: m.note ?? '' };
}

/** Extras dos itens: { pv, pm } por participante. */
export function itemExtras({ cajado = false, incenso = false } = {}) {
  let pv = 0, pm = 0;
  if (cajado) { pv += MISSA_ITEMS.cajado.pv; pm += MISSA_ITEMS.cajado.pm; }
  if (incenso) pm += MISSA_ITEMS.incenso.pm;
  return { pv, pm };
}

/** Pontos temporários não somam: fica o maior (como as refeições). Devolve o valor novo e quanto de fato subiu. */
export function tempGain(current, gain) {
  const cur = Math.max(0, int(current)), g = Math.max(0, int(gain));
  const next = Math.max(cur, g);
  return { next, added: next - cur };
}

/** Ao fim da Missa, tira o que ela deu (sem tirar o que veio de outro lugar depois). */
export const tempLoss = (current, granted) => Math.max(0, int(current) - Math.max(0, int(granted)));

/**
 * Plano da celebração (o que a janela mostra e o que `celebrar` grava).
 * @param {object} o
 * @param {string[]} o.missas      ids escolhidos
 * @param {Array<{id, name, blocked?: string[]}>} o.participants  blocked = ids de Missas que a pessoa já recebeu hoje
 * @param {{ level, sab, attr, master, cathedral, cajado, incenso, dia }} o.celebrant  sab = valor do atributo das Missas
 *   (Sabedoria, ou Carisma do Usurpador); attr = 'sab' | 'car' (só muda os textos)
 * @returns {{ ok, problems: string[], cost, factor, max, missas: object[], people: object[], expira }}
 */
export function planMissa({ missas = [], participants = [], celebrant = {} } = {}) {
  const { level = 0, sab = 0, attr = 'sab', master = false, cathedral = false, cajado = false, incenso = false, dia = 0, power = null } = celebrant;
  const chosen = [...new Set(missas)].map(id => MISSA[id]).filter(Boolean);
  const factor = boostFactor({ master, cathedral });
  const max = maxParticipants({ sab, master });
  const problems = [];
  if (!chosen.length) problems.push('Escolha ao menos uma Missa.');
  if (!participants.length) problems.push('Escolha quem participa.');
  if (participants.length > max) problems.push(`A Missa afeta no máximo ${max} pessoa${max > 1 ? 's' : ''} (1 + ${ATTR_LABEL[attr] ?? ATTR_LABEL.sab}${master ? ', ×10 do Mestre Celebrante' : ''}).`);
  if (chosen.some(m => m.power) && !power) problems.push('Compartilhar Milagre: escolha o poder concedido.');
  const extras = itemExtras({ cajado, incenso });
  const benefits = chosen.map(m => missaBenefit(m, { level, sab, factor }));
  const people = participants.map(p => {
    const blocked = new Set(p.blocked ?? []);
    const gets = benefits.filter(b => !blocked.has(b.id));
    const skipped = benefits.filter(b => blocked.has(b.id)).map(b => b.name);
    const pv = gets.reduce((s, b) => s + b.pv, 0) + (gets.length ? extras.pv : 0);
    const pm = gets.reduce((s, b) => s + b.pm, 0) + (gets.length ? extras.pm : 0);
    return { id: p.id, name: p.name, gets: gets.map(b => b.id), skipped, pv, pm };
  });
  if (participants.length && people.every(p => !p.gets.length)) problems.push('Todos os participantes já receberam essas Missas hoje.');
  const days = Math.max(DURATION_DAYS, ...benefits.map(b => b.days));
  return {
    ok: !problems.length, problems, factor, max, cost: missaCost(chosen.length),
    missas: benefits, people, extras, expira: int(dia) + days, days
  };
}

/** Pontos de vida/mana da Missa somados (um efeito por Missa; PV e PM ficam no efeito que os deu). */
export const sumTemp = (benefits, key) => benefits.reduce((s, b) => s + (Number(b[key]) || 0), 0);

/** Superar as Limitações: o d20 de um teste aceita o +1d6? (primeira rolagem com d20). */
export const isD20Roll = roll => Number(roll?.dice?.[0]?.faces) === 20;
