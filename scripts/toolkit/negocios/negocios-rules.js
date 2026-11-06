/**
 * Negócios — regras (funções puras). Tormenta20: Fim dos Tempos, Apêndices, "Negócios" (p. 309–312).
 *
 * - Criar (p. 309): um mês de trabalho, T$ 1.000 e Ofício ou Nobreza CD 20 → negócio de nível 1. Falhou: tenta de
 *   novo com outro mês e outros T$ 1.000.
 * - Níveis 1 a 7. Subir: Ofício ou Nobreza CD 20 + 2 × o próximo nível, um mês e T$ 1.000 × o próximo nível
 *   (Escritório: metade do dinheiro; Estúdio: CD −5).
 * - Ativos (p. 309–312): um por nível, escolhidos da lista; valem para o dono e o resto do grupo enquanto tiverem
 *   acesso ao negócio (e até um mês depois). Benefícios de estruturas não se acumulam com outras estruturas
 *   (bases, domínios): core/structures.js fica com o maior.
 * - Rendimento (p. 312): T$ 100 × nível por aventura (ou mês); quem dedica o mês testa Ofício ou Nobreza e rende
 *   o resultado × 10 × nível. Empório: TO 100 × nível (ou o teste × 10 × nível em TO).
 * - Base do tipo Empreendimento (Heróis de Arton p. 245) pode contar como negócio de nível 1.
 */

export const CREATE_COST = 1000;
export const CREATE_DC = 20;
export const MAX_LEVEL = 7;
export const PAGE = 'Fim dos Tempos, p. 309–312';

const add = (key, value) => Object.freeze({ key, mode: 2, value: String(value) });
const SKILL = (k, v = 1) => add(`system.pericias.${k}.bonus`, v);

/**
 * Ativos. `level`: nível mínimo; `needs`: ativos exigidos; `changes`: mudanças fixas;
 * `dynamic`: mudanças que dependem do personagem (calculadas em assetChanges); `reminder`: o que se lembra à mão;
 * `choice`: opções de escolha ({ id: rótulo }).
 */
export const ATIVOS = [
  { id: 'academia', name: 'Academia', short: 'Parceiro veterano humanoide', level: 7, reminder: 'Você recebe um parceiro veterano humanoide de um tipo à sua escolha (exceto montaria); se morrer, é substituído na próxima visita.' },
  { id: 'alfaiataria', name: 'Alfaiataria', short: 'Um item vestido adicional', needs: ['oficina'], changes: [add('system.equipamentos.limiteVestido', 1)] },
  { id: 'alojamentos', name: 'Alojamentos', short: 'Descanso confortável', reminder: 'As condições de descanso no negócio são confortáveis.' },
  { id: 'altar', name: 'Altar', short: '+2 PM para conjuradores divinos', dynamic: 'divino' },
  { id: 'arena', name: 'Arena', short: 'Proficiência em uma arma', reminder: 'Proficiência em uma arma marcial à sua escolha (já proficiente com marciais: uma exótica).' },
  { id: 'bazar', name: 'Bazar', short: '10% a seu favor em itens mundanos', reminder: 'Comprando ou vendendo itens mundanos (não superiores, não mágicos), o preço muda 10% a seu favor.' },
  { id: 'botica', name: 'Botica', short: '+1 em Fortitude', changes: [SKILL('fort')] },
  { id: 'cassino', name: 'Cassino', short: '+1 em Jogatina e aposta', changes: [SKILL('joga')], gamble: true, reminder: 'Uma vez por aventura (ou mês), role um dado: par ganha TO 10 × nível²; ímpar perde metade disso.' },
  { id: 'centro-de-pesquisa', name: 'Centro de Pesquisa', short: '+1 engenhoca mantida', needs: ['oficina'], reminder: 'A quantidade de engenhocas que você pode manter aumenta em +1.' },
  { id: 'circulo-de-poder', name: 'Círculo de Poder', short: '+2 PM para conjuradores arcanos', dynamic: 'arcano' },
  { id: 'clinica', name: 'Clínica', short: '+3 PV', changes: [add('system.attributes.pv.bonus.total', 3)] },
  { id: 'cocheira', name: 'Cocheira', short: 'Montaria fora do limite de parceiros', reminder: 'Um parceiro montaria não conta no seu limite de parceiros.' },
  { id: 'conservatorio', name: 'Conservatório', short: 'Atuação no lugar de Diplomacia', reminder: 'Você pode usar Atuação no lugar de Diplomacia.' },
  { id: 'cozinha', name: 'Cozinha', short: '+1 nos bônus das comidas que cozinha', reminder: 'Os bônus em perícias dos alimentos que você cozinha aumentam em +1.' },
  { id: 'creche', name: 'Creche', short: 'Sofre um efeito no lugar de um aliado', reminder: 'Uma vez por aventura (ou mês), você pode sofrer um efeito nocivo no lugar de um aliado adjacente.' },
  { id: 'dojo', name: 'Dojo', short: '+1 no ataque desarmado e natural', reminder: '+1 em testes de ataque com ataques desarmados ou armas naturais.' },
  { id: 'emporio', name: 'Empório', short: 'Rende TO 100 × nível', needs: ['bazar'], income: 'to' },
  { id: 'escritorio', name: 'Escritório', short: 'Subir de nível custa metade', reminder: 'O custo em tibares para aumentar o nível do negócio é metade do normal (já aplicado).' },
  { id: 'espionagem-industrial', name: 'Espionagem Industrial', short: 'Copia um ativo que não tem', level: 3, copy: true,
    reminder: 'Escolha um ativo que o negócio não tenha, mas cujos pré-requisitos cumpra; troque uma vez por aventura (ou mês).' },
  { id: 'estagiarios', name: 'Estagiários', short: 'Fabrica dois itens com −5', needs: ['oficina'], reminder: 'Ao fabricar um item não consumível, pode sofrer −5 no teste para fabricar dois da mesma categoria, pagando os dois.' },
  { id: 'estudio', name: 'Estúdio', short: 'CD −5 para subir de nível', reminder: 'A CD para aumentar o nível do negócio diminui em −5 (já aplicado).' },
  { id: 'fachada', name: 'Fachada', short: '+1 em Furtividade e atividades ilegais', changes: [SKILL('furt')], reminder: 'Atividades ilegais no negócio não atraem as autoridades (a critério do mestre, anula a má fama de frequentá-lo).' },
  { id: 'forjaria', name: 'Forjaria', short: '20% de desconto em superiores', needs: ['oficina'], reminder: '20% de desconto para comprar ou fabricar itens superiores.' },
  { id: 'fortificacao', name: 'Fortificação', short: 'Defensores +2 na Defesa e resistências', reminder: 'Se o negócio for atacado, os defensores recebem +2 na Defesa e em testes de resistência.' },
  { id: 'galeria-de-arte', name: 'Galeria de Arte', short: 'Enganação no lugar de Atuação', reminder: 'Você pode substituir testes de Atuação por testes de Enganação.' },
  { id: 'ginasio', name: 'Ginásio', short: '+1 no dano desarmado e natural', reminder: '+1 em rolagens de dano com ataques desarmados e armas naturais.' },
  { id: 'guilda-de-aventureiros', name: 'Guilda de Aventureiros', short: '+10% de XP', needs: ['salao-comunal'], reminder: 'Toda XP que você recebe aumenta em +10% (com marcos: +2 PV e +2 PM a cada novo patamar).' },
  { id: 'integracao', name: 'Integração', short: '+2 em testes de treinamento', level: 3, reminder: '+2 em testes de treinamento (Tormenta20, p. 277).' },
  { id: 'jardim', name: 'Jardim', short: 'Forma Selvagem −1 PM', reminder: 'O custo da habilidade Forma Selvagem diminui em −1 PM.' },
  { id: 'laboratorio-alquimico', name: 'Laboratório Alquímico', short: 'Preparados com um dado a mais', needs: ['oficina'], reminder: 'Os efeitos dos seus preparados alquímicos aumentam em um dado.' },
  { id: 'laboratorio-secreto', name: 'Laboratório Secreto', short: 'Um poder da Tormenta', level: 5, needs: ['fachada'], reminder: 'Você recebe um poder da Tormenta (com a perda de Carisma normal).' },
  { id: 'livraria', name: 'Livraria', short: '+1 em Conhecimento', changes: [SKILL('conh')] },
  { id: 'logistica', name: 'Logística', short: 'Carga +5 espaços', changes: [add('system.attributes.carga.bonus', 5)] },
  { id: 'mercado-multinivelado', name: 'Mercado Multinivelado', short: 'Renda por NPC recrutado', level: 3, recruit: true,
    reminder: 'Em cada aventura (ou mês) em que recrutar NPCs com nome, recebe T$ nível × 100 × NPCs recrutados (no máximo o nível).' },
  { id: 'oficina', name: 'Oficina', short: '+1 em Ofício', dynamic: 'oficio' },
  { id: 'ourivesaria', name: 'Ourivesaria', short: 'Banhado a ouro ou cravejado de gemas', reminder: 'No início de cada aventura (ou mês), um item seu recebe as melhorias banhado a ouro ou cravejado de gemas (fora do limite).' },
  { id: 'palco', name: 'Palco', short: 'Poderes de Música com ação de movimento', reminder: 'Você pode usar poderes de Música gastando uma ação de movimento.' },
  { id: 'patio-de-treinamento', name: 'Pátio de Treinamento', short: '+1 no ataque com uma arma', reminder: 'Escolha uma arma: +1 em testes de ataque com ela.' },
  { id: 'plano-de-carreira', name: 'Plano de Carreira', short: '+2 em buscas', level: 3, reminder: '+2 em testes de buscas (Tormenta20, p. 278).' },
  { id: 'propaganda', name: 'Propaganda', short: '+1 em Diplomacia ou Enganação', level: 2, choice: { dipl: 'Diplomacia', enga: 'Enganação' } },
  { id: 'salao-comunal', name: 'Salão Comunal', short: 'Mestre dos Sussurros', reminder: 'Você pode usar o poder Mestre dos Sussurros (Tormenta20, p. 45); se já tiver, soma o nível do negócio nos testes do poder.' },
  { id: 'salao-de-baile', name: 'Salão de Baile', short: '+1 em Nobreza', changes: [SKILL('nobr')] },
  { id: 'salao-de-marah', name: 'Salão de Marah', short: '+1 PM por patamar', dynamic: 'patamar' },
  { id: 'santuario', name: 'Santuário', short: 'Uma magia divina para devotos', needs: ['altar'], reminder: 'Devotos da divindade do santuário aprendem uma magia divina adicional de qualquer círculo que possam lançar.' },
  { id: 'torre-arcana', name: 'Torre Arcana', short: 'Uma magia arcana', needs: ['circulo-de-poder'], reminder: 'Você aprende uma magia arcana adicional de qualquer círculo que possa lançar.' }
].map(a => Object.freeze({ level: 1, needs: [], changes: [], ...a }));

/** Só os do livro. ATIVOS recebe também os do mestre (homebrew/). */
export const ATIVOS_LIVRO = Object.freeze([...ATIVOS]);
export function setHomebrewAtivos(list = []) {
  ATIVOS.length = 0;
  ATIVOS.push(...ATIVOS_LIVRO, ...list.filter(e => !ATIVOS_LIVRO.some(b => b.id === e.id)));
}

export const ativoOf = id => ATIVOS.find(a => a.id === id) ?? null;

/* ---------- negócio ---------- */

/** Negócio normalizado: { id, name, ownerId, level, assets: [ids], choices: {ativo: valor}, away: [actorIds], baseId }. */
export function normalizeBusiness(raw = {}) {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(raw.level) || 1)));
  const assets = [...new Set((Array.isArray(raw.assets) ? raw.assets : []).filter(id => ativoOf(id)))].slice(0, level);
  return {
    id: String(raw.id ?? ''), name: String(raw.name ?? '').trim() || 'Negócio', ownerId: raw.ownerId ?? null, level, assets,
    choices: raw.choices && typeof raw.choices === 'object' ? { ...raw.choices } : {},
    away: [...new Set((Array.isArray(raw.away) ? raw.away : []).filter(Boolean))],
    baseId: raw.baseId ?? null, gambleDebt: Math.max(0, Number(raw.gambleDebt) || 0), notes: String(raw.notes ?? ''),
    log: normalizeLog(raw.log)
  };
}

/* ---------- diário do negócio ---------- */

/** Quantas linhas o diário guarda (as mais antigas saem). */
export const LOG_MAX = 60;

export function normalizeLog(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(e => e && typeof e === 'object' && String(e.text ?? '').trim())
    .map(e => ({ at: Number(e.at) || 0, user: String(e.user ?? ''), text: String(e.text).trim() }))
    .slice(-LOG_MAX);
}

/** O negócio com uma linha a mais no diário (mais nova no fim). */
export function withLog(b, text, { at = Date.now(), user = '' } = {}) {
  return { ...b, log: normalizeLog([...(b?.log ?? []), { at, user, text }]) };
}

/** Linhas do diário para a tela: mais nova primeiro, com a data por extenso curto. */
export function logLines(b, { lang = 'pt-BR' } = {}) {
  return [...(b?.log ?? [])].reverse().map(e => ({
    when: e.at ? new Date(e.at).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '',
    user: e.user, text: e.text
  }));
}

export const has = (b, id) => b.assets.includes(id);
export const freeSlots = b => Math.max(0, b.level - b.assets.length);

/** Pode ter o ativo (no nível `level`, padrão o atual)? { ok, reason }. */
export function canTakeAsset(b, id, { level = b.level, ignoreOwned = false } = {}) {
  const a = ativoOf(id);
  if (!a) return { ok: false, reason: 'Ativo desconhecido.' };
  if (!ignoreOwned && has(b, id)) return { ok: false, reason: `O negócio já tem ${a.name}.` };
  if (level < a.level) return { ok: false, reason: `Precisa de negócio de nível ${a.level}.` };
  const missing = a.needs.filter(n => !has(b, n)).map(n => ativoOf(n)?.name ?? n);
  if (missing.length) return { ok: false, reason: `Precisa de ${missing.join(' e ')}.` };
  return { ok: true, reason: '' };
}

/** Subir de nível: { level, cost, dc } ou null no 7. */
export function levelUpCost(b) {
  if (b.level >= MAX_LEVEL) return null;
  const next = b.level + 1;
  return { level: next, cost: CREATE_COST * next / (has(b, 'escritorio') ? 2 : 1), dc: CREATE_DC + 2 * next - (has(b, 'estudio') ? 5 : 0) };
}

/** Rendimento por aventura (ou mês), em T$. `test`: resultado do teste de quem dedicou o mês (opcional). */
export function incomeOf(b, test = null) {
  const emporio = has(b, 'emporio');
  const t = Number(test);
  const tested = test !== null && test !== '' && Number.isFinite(t);
  const value = tested ? t * 10 * b.level : 100 * b.level;
  // Sem Empório o valor é em T$; com Empório, em TO (× 10 em T$).
  return { tibares: emporio ? value * 10 : value, currency: emporio ? 'TO' : 'T$', amount: value, tested };
}

/** Cassino: par ganha TO 10 × nível²; ímpar perde metade. Devolve a variação em T$. */
export function gambleOf(b, die) {
  const win = 10 * b.level * b.level;
  return Number(die) % 2 === 0 ? { win: true, to: win, tibares: win * 10 } : { win: false, to: -win / 2, tibares: -win * 5 };
}

/** Mercado Multinivelado: T$ nível × 100 × NPCs recrutados (multiplicador até o nível). */
export const recruitIncome = (b, npcs) => b.level * 100 * Math.max(0, Math.min(b.level, Math.floor(Number(npcs) || 0)));

/** Ativo copiado pela Espionagem Industrial (se válido). */
export function copiedAsset(b) {
  if (!has(b, 'espionagem-industrial')) return null;
  const id = b.choices?.['espionagem-industrial'];
  const a = ativoOf(id);
  if (!a || has(b, id) || a.copy) return null;
  return canTakeAsset(b, id).ok ? a : null;
}

/** Ativos que valem: os do negócio mais o copiado pela Espionagem Industrial. */
export const activeAssets = b => [...b.assets.map(ativoOf).filter(Boolean), ...(copiedAsset(b) ? [copiedAsset(b)] : [])];

/**
 * Mudanças e lembretes de um negócio para um personagem.
 * `who`: { divine: bool, arcane: bool, level: nível, craftSkills: [chaves de Ofício] }.
 */
export function businessBenefits(b, who = {}) {
  const changes = [], sources = [], reminders = [];
  for (const a of activeAssets(b)) {
    let fx = [...a.changes];
    if (a.dynamic === 'divino' && who.divine) fx.push(add('system.attributes.pm.bonus.total', 2));
    if (a.dynamic === 'arcano' && who.arcane) fx.push(add('system.attributes.pm.bonus.total', 2));
    if (a.dynamic === 'patamar') fx.push(add('system.attributes.pm.bonus.total', patamar(who.level ?? 1)));
    if (a.dynamic === 'oficio') fx.push(...(who.craftSkills ?? []).map(k => SKILL(k)));
    if (a.choice) { const k = b.choices?.[a.id] in a.choice ? b.choices[a.id] : Object.keys(a.choice)[0]; fx.push(SKILL(k)); }
    if (fx.length) { changes.push(...fx); sources.push({ name: a.name, text: a.short }); }
    if (a.reminder) reminders.push({ name: a.name, text: a.reminder });
    if (a.dynamic === 'divino' && !who.divine) reminders.push({ name: a.name, text: 'Só conjuradores divinos recebem os +2 PM.' });
    if (a.dynamic === 'arcano' && !who.arcane) reminders.push({ name: a.name, text: 'Só conjuradores arcanos recebem os +2 PM.' });
  }
  return { changes, sources, reminders };
}

/** Patamar pelo nível (iniciante 1–4, veterano 5–10, campeão 11–16, lenda 17–20). */
export const patamar = level => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

/** Quem recebe os benefícios: o dono e os membros do grupo, menos quem está longe. */
export const beneficiaries = (b, members = []) => [...new Set([b.ownerId, ...members].filter(Boolean))].filter(id => !b.away.includes(id));
