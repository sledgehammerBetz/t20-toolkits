/**
 * Golpe Pessoal (Guerreiro, JdA p. 65–66; novos efeitos em Heróis de Arton p. 68).
 * Regras puras: catálogo de efeitos, custo do golpe e os "changes" do efeito de uso do sistema
 * (flags.tormenta20.onuse + attack), que a janela de ataque do Tormenta20 já sabe aplicar.
 */

export const JDA = 'JdA p. 65';
export const HA = 'HA p. 68';

/** Tipos do Elemental (chaves de CONFIG.T20.damageTypes). */
export const ELEMENTS = Object.freeze({ acido: 'ácido', eletricidade: 'eletricidade', fogo: 'fogo', frio: 'frio' });

/** Passos do Sequencial: começa em 1d6 e sobe um passo por acerto na cena (tabela de passos de dano do sistema). */
export const SEQUENCIAL_STEPS = Object.freeze(['1d6', '1d8', '1d10', '1d12', '3d6', '4d6', '4d8', '4d10', '4d12']);

/**
 * Efeitos. `max` é quantas vezes pode ser escolhido; `cost` é por escolha.
 * `auto` diz o que o Toolkit faz sozinho; o resto vira lembrete no chat.
 */
export const EFFECTS = Object.freeze([
  { id: 'amplo', label: 'Amplo', cost: 3, book: JDA, text: 'Atinge todas as criaturas em alcance curto (aliados também, você não). Um único teste de ataque contra a Defesa de cada uma.' },
  { id: 'atordoante', label: 'Atordoante', cost: 2, book: JDA, text: 'Quem sofrer dano fica atordoado por uma rodada (uma vez por cena; Fortitude CD For anula).', auto: 'CD no chat' },
  { id: 'avanco', label: 'Avanço', cost: 1, book: HA, text: 'Antes do golpe, percorre até o seu deslocamento em linha reta.' },
  { id: 'brando', label: 'Brando', cost: 0, book: HA, text: 'O golpe causa dano não letal.' },
  { id: 'brutal', label: 'Brutal', cost: 1, book: JDA, text: 'Um dado extra de dano do mesmo tipo.', auto: 'dado extra' },
  { id: 'carregado', label: 'Carregado', cost: 1, book: HA, text: 'Gaste uma ação padrão para energizar; se atacar até a próxima rodada, +2d8 de dano.', auto: 'opção “carregado” na janela de ataque' },
  { id: 'conjurador', label: 'Conjurador', cost: 1, spell: true, book: JDA, text: 'Magia de 1º ou 2º círculo com alvo em criatura ou área: se acertar, lança como ação livre no alvo ou no ponto atingido (atributo-chave mental à escolha). Custo da magia + 1 PM.' },
  { id: 'destruidor', label: 'Destruidor', cost: 2, book: JDA, text: 'Multiplicador de crítico +1.', auto: 'crítico ×+1' },
  { id: 'distante', label: 'Distante', cost: 1, book: JDA, text: 'Alcance um passo maior (corpo a corpo → curto → médio → longo). O resto não muda.' },
  { id: 'elemental', label: 'Elemental', cost: 2, max: 10, element: true, book: JDA, text: '+2d6 de ácido, eletricidade, fogo ou frio. Pode escolher mais vezes (+2d6 e +2 PM cada).', auto: 'dano somado' },
  { id: 'impactante', label: 'Impactante', cost: 1, book: JDA, text: 'Empurra o alvo 1,5 m a cada 10 pontos de dano.', auto: 'distância no chat' },
  { id: 'letal', label: 'Letal', cost: 2, max: 2, book: JDA, text: 'Margem de ameaça +2; escolhido duas vezes, +5.', auto: 'margem' },
  { id: 'penetrante', label: 'Penetrante', cost: 1, book: JDA, text: 'Ignora 10 pontos de RD.', auto: 'RD' },
  { id: 'preciso', label: 'Preciso', cost: 1, book: JDA, text: 'Rola dois dados no teste de ataque e usa o melhor.', auto: '2d20, o melhor' },
  { id: 'qualquer', label: 'Qualquer Arma', cost: 1, book: JDA, text: 'Usa o golpe com qualquer arma.', auto: 'vale para todas as armas' },
  { id: 'ricocheteante', label: 'Ricocheteante', cost: 1, book: JDA, text: 'A arma volta para você depois do ataque. Só armas de arremesso.' },
  { id: 'sequencial', label: 'Sequencial', cost: 2, book: HA, text: '+1d6 de dano; a cada acerto na mesma cena, o bônus sobe um passo.', auto: 'sobe ao marcar “Acertou”' },
  { id: 'sifao', label: 'Sifão', cost: 2, book: HA, text: '1 PM temporário a cada 10 pontos da rolagem de dano (no máximo o seu nível por cena; somem no fim da cena).', auto: 'PM ao marcar “Acertou”' },
  { id: 'teleguiado', label: 'Teleguiado', cost: 1, book: JDA, text: 'Ignora penalidades de camuflagem ou cobertura leves.' },
  { id: 'lento', label: 'Lento', cost: -2, book: JDA, text: 'O ataque exige uma ação completa.' },
  { id: 'perto', label: 'Perto da Morte', cost: -2, book: JDA, text: 'Só com um quarto dos PV ou menos.', auto: 'bloqueia acima de ¼ dos PV' },
  { id: 'sacrificio', label: 'Sacrifício', cost: -2, book: JDA, text: 'Perde 10 PV a cada uso.', auto: 'tira 10 PV' },
  { id: 'abertura', label: 'Golpe de Abertura', cost: -2, book: HA, text: 'Só no seu primeiro turno do combate.', auto: 'bloqueia depois da 1ª rodada' },
  { id: 'truque', label: 'Truque Secreto', cost: -2, book: HA, text: 'Uma vez contra cada alvo por cena.', auto: 'bloqueia alvo repetido' }
]);

export const EFFECT = Object.freeze(Object.fromEntries(EFFECTS.map(e => [e.id, e])));

/** Custo em PM de uma magia pelo círculo (JdA p. 170): 1º = 1, 2º = 3. */
export const spellCost = circle => ({ 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 }[Number(circle)] ?? 0);

/** Golpe vazio. */
export function emptyBuild(name = '') {
  return { name, weapons: [], picks: {}, elements: [], spell: null, tomo: false, level: 0 };
}

/** Normaliza o que veio da flag (fichas antigas ou dados tortos). */
export function normalizeBuild(raw = {}) {
  const b = { ...emptyBuild(), ...(raw ?? {}) };
  const picks = {};
  for (const e of EFFECTS) {
    const n = Math.max(0, Math.min(e.max ?? 1, parseInt(b.picks?.[e.id]) || 0));
    if (n) picks[e.id] = n;
  }
  b.picks = picks;
  b.weapons = [...new Set((b.weapons ?? []).map(String).filter(Boolean))];
  const n = picks.elemental ?? 0;
  b.elements = Array.from({ length: n }, (_, i) => (ELEMENTS[b.elements?.[i]] ? b.elements[i] : 'fogo'));
  b.spell = picks.conjurador && b.spell?.name ? { name: String(b.spell.name), uuid: b.spell.uuid ?? null, circle: Math.min(2, Math.max(1, Number(b.spell.circle) || 1)) } : null;
  b.tomo = !!b.tomo;
  b.name = String(b.name ?? '').trim();
  return b;
}

/**
 * Custo do golpe. Soma dos efeitos, Conjurador com o custo da magia; o Tomo da Técnica Definitiva
 * dá até 2 PM de efeitos de graça (HA); mínimo 1 PM.
 */
export function golpeCost(raw) {
  const b = normalizeBuild(raw);
  let positive = 0;
  let negative = 0;
  for (const [id, n] of Object.entries(b.picks)) {
    const e = EFFECT[id];
    let c = e.cost * n;
    if (e.spell) c += b.spell ? spellCost(b.spell.circle) : 0;
    if (c >= 0) positive += c; else negative += c;
  }
  const tomo = b.tomo ? Math.min(2, positive) : 0;
  const raw_ = positive - tomo + negative;
  return { positive, negative, tomo, raw: raw_, total: Math.max(1, raw_) };
}

/** Margem de ameaça do Letal: +2 com uma escolha, +5 com duas. */
export const letalMargin = n => (n >= 2 ? 5 : n === 1 ? 2 : 0);

/** Dado do Sequencial depois de `hits` acertos na cena. */
export const sequencialDie = hits => SEQUENCIAL_STEPS[Math.max(0, Math.min(SEQUENCIAL_STEPS.length - 1, Number(hits) || 0))];

/**
 * "changes" do efeito de uso. A ordem importa: o dado extra do Brutal procura a parte de dano da arma,
 * então vem antes das somas de dano (Elemental, Sequencial).
 */
export function golpeChanges(raw, { hits = 0 } = {}) {
  const b = normalizeBuild(raw);
  const p = b.picks;
  const out = [];
  if (p.brutal) out.push({ key: 'dano', mode: 2, value: '1d', priority: 0 });
  if (p.preciso) out.push({ key: 'ataque', mode: 0, value: 'kh', priority: 0 });
  if (p.penetrante) out.push({ key: 'ignoraRD', mode: 2, value: '10', priority: 0 });
  if (p.destruidor) out.push({ key: 'criticoX', mode: 2, value: '1', priority: 0 });
  if (p.letal) out.push({ key: 'criticoM', mode: 2, value: String(-letalMargin(p.letal)), priority: 0 });
  const byType = {};
  for (const t of b.elements) byType[t] = (byType[t] ?? 0) + 2;
  for (const [t, dice] of Object.entries(byType)) out.push({ key: 'dano', mode: 2, value: `${dice}d6[${t}]`, priority: 0 });
  if (p.sequencial) out.push({ key: 'dano', mode: 2, value: sequencialDie(hits), priority: 0 });
  return out;
}

/** Efeitos que só viram lembrete (o Toolkit não aplica nada sozinho). */
export function golpeNotes(raw) {
  const b = normalizeBuild(raw);
  return Object.keys(b.picks).filter(id => !['brutal', 'preciso', 'penetrante', 'destruidor', 'letal', 'elemental', 'qualquer', 'sequencial'].includes(id));
}

/** Resumo curto: "Brutal, Elemental ×2 (fogo, frio), Letal ×2". */
export function golpeSummary(raw) {
  const b = normalizeBuild(raw);
  return EFFECTS.filter(e => b.picks[e.id]).map(e => {
    const n = b.picks[e.id];
    let s = n > 1 ? `${e.label} ×${n}` : e.label;
    if (e.element) s += ` (${b.elements.map(t => ELEMENTS[t]).join(', ')})`;
    if (e.spell && b.spell) s += ` (${b.spell.name})`;
    return s;
  }).join(', ');
}

/**
 * Problemas do golpe. `weapons` são as armas da ficha: [{ name, thrown }].
 * Devolve textos; vazio = pode salvar.
 */
export function golpeProblems(raw, { weapons = [] } = {}) {
  const b = normalizeBuild(raw);
  const out = [];
  if (!b.name) out.push('Dê um nome ao golpe.');
  if (!Object.keys(b.picks).length) out.push('Escolha ao menos um efeito.');
  if (!b.picks.qualquer && !b.weapons.length) out.push('Escolha a arma do golpe (ou o efeito Qualquer Arma).');
  if (b.picks.conjurador && !b.spell) out.push('Conjurador: escolha a magia de 1º ou 2º círculo.');
  if (b.picks.ricocheteante) {
    const chosen = b.picks.qualquer ? weapons : weapons.filter(w => b.weapons.includes(w.name));
    if (chosen.length && chosen.some(w => !w.thrown)) out.push('Ricocheteante só vale com armas de arremesso.');
  }
  return out.filter(Boolean);
}

/** Nome do efeito de uso na ficha. */
export const effectName = name => `Golpe Pessoal: ${name}`;
export const chargedName = name => `${effectName(name)} (carregado, +2d8)`;

/** Limite de PM gasto em golpes pessoais na mesma rodada: o limite de PM do personagem (= nível). */
export function roundLimitBlock({ spent = 0, cost = 0, limit = 0 }) {
  if (!limit) return '';
  return spent + cost > limit ? `Limite de PM em golpes pessoais nesta rodada: ${limit} (já gastou ${spent}).` : '';
}

/** Distância do Impactante: 1,5 m a cada 10 pontos de dano. */
export const impactPush = damage => Math.floor((Number(damage) || 0) / 10) * 1.5;

/** PM temporários do Sifão: 1 a cada 10 pontos, até o nível por cena. */
export function sifaoGain(damage, { level = 0, already = 0 } = {}) {
  const want = Math.floor((Number(damage) || 0) / 10);
  return Math.max(0, Math.min(want, Math.max(0, level - already)));
}

/* ---------- efeitos que o Toolkit agora ajuda a resolver ---------- */

/** Raio do Amplo: alcance curto. */
export const AMPLO_RANGE = 9;

const RANGE_STEPS = [['melee', 'corpo a corpo'], ['short', 'curto (9 m)'], ['medium', 'médio (30 m)'], ['long', 'longo (90 m)']];

/** Distante: um passo de alcance acima do da arma (`system.alcance`: '', '-', 'none' = corpo a corpo). */
export function distanteRange(alcance) {
  const key = ['short', 'medium', 'long'].includes(alcance) ? alcance : 'melee';
  const i = RANGE_STEPS.findIndex(([k]) => k === key);
  const next = RANGE_STEPS[Math.min(RANGE_STEPS.length - 1, i + 1)];
  return { from: RANGE_STEPS[i][1], to: next[1] };
}

/** Amplo: quem o único teste de ataque atinge. `targets`: [{ id, name, defesa }]. */
export function amploHits(total, targets = []) {
  const t = Number(total);
  const hit = [], miss = [], unknown = [];
  for (const c of targets) {
    const d = Number(c.defesa);
    if (!Number.isFinite(t) || !Number.isFinite(d) || d <= 0) unknown.push(c);
    else (t >= d ? hit : miss).push(c);
  }
  return { hit, miss, unknown };
}

/** CD do Atordoante: 10 + metade do nível + Força (a CD do personagem no sistema já tem 10 + metade do nível). */
export const atordoanteCD = ({ cd = 10, forca = 0 } = {}) => (Number(cd) || 10) + (Number(forca) || 0);

/* ---------- comparação da arma com e sem o golpe ---------- */

const DIE = /^(\d*)d(\d+)/i;

/**
 * Tabela do painel: a arma sozinha e com o golpe. `weapon`: { ataque, dado: '1d8', soma: 4, criticoM, criticoX }.
 * Devolve [{ label, normal, golpe, tone }]; tone 'pos' (melhor) ou 'warn' (mais lento), '' quando não muda.
 */
export function compareGolpe(raw, weapon, { hits = 0 } = {}) {
  const b = normalizeBuild(raw);
  const p = b.picks;
  const sign = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '');
  const [, n = '1', faces = ''] = DIE.exec(weapon.dado ?? '') ?? [];
  const dice = [];
  if (faces) dice.push(`${(Number(n) || 1) + (p.brutal ? 1 : 0)}d${faces}`);
  else if (weapon.dado) dice.push(weapon.dado);
  if (b.elements.length) dice.push(`${b.elements.length * 2}d6`);
  if (p.sequencial) dice.push(sequencialDie(hits));
  const flat = sign(Number(weapon.soma) || 0);
  const crit = (m, x) => `${m < 20 ? `${m}/` : ''}×${x}`;
  const m = Number(weapon.criticoM) || 20, x = Number(weapon.criticoX) || 2;
  const attack = `${sign(Number(weapon.ataque) || 0) || '+0'}`;
  const row = (label, normal, golpe, tone = 'pos') => ({ label, normal, golpe, tone: normal === golpe ? '' : tone });
  return [
    row('Ataque', attack, p.preciso ? `${attack}, 2 dados` : attack),
    row('Dano', `${weapon.dado || '0'}${flat}`, `${dice.join('+') || '0'}${flat}`),
    row('Crítico', crit(m, x), crit(m - letalMargin(p.letal ?? 0), x + (p.destruidor ? 1 : 0))),
    row('Ação', 'padrão', p.lento ? 'completa' : 'padrão', 'warn'),
    { label: 'PM', normal: '0', golpe: String(golpeCost(b).total), tone: '' }
  ];
}
