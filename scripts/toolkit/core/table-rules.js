/**
 * Regras da mesa: regras opcionais dos livros e homebrews, ligadas pelo mestre.
 * Fontes: Tormenta20 JdA (Idade, p. 108), Heróis de Arton cap. 4 (Regras Mais Soltas: Atributos Variados,
 * Raças Abertas, Devoções Abertas, Pontos Variados; Complicações; Idades Variadas).
 * Funções puras + leitura/escrita da configuração do mundo.
 */
import { MODULE_ID } from '../../constants.js';

export const TABLE_RULES_SETTING = 'tableRules';

export const TABLE_RULES_DEFAULTS = Object.freeze({
  methods: Object.freeze({ points: true, roll: true, classic: false, epic: false, khalmyr: false, nimb: false, valkaria: false }),
  pointBudget: 10,
  openRaces: false,
  openDevotions: 'both',        // 'off' | 'race' | 'class' | 'both' — ligado por padrão (pedido da mesa)
  complications: false,
  ages: Object.freeze({ jda: false, herois: false }), // regras de idade liberadas; cada personagem escolhe a sua
  originsCount: 1,              // homebrew: quantas origens na criação
  startLevel: 1,                // nível em que a campanha começa (dinheiro inicial da Tabela 3-1)
  customOrigins: true,          // Sua Própria Origem (JdA p. 95): o jogador monta a origem, combinando com o mestre
  customCreations: true,        // homebrew: criar raça, divindade, poderes e itens próprios na criação, combinando com o mestre
  distinctions: false,
  oldDistinctions: false,       // Distinções da edição original ao lado das atuais (Tormenta20: Distinções)
  extraGains: 'gm',             // 'off' | 'gm' | 'all' — ganhos fora da progressão no Planejador
  retrain: 'off',               // 'off' | 'levelUp' (uma troca por nível de personagem) | 'free' — retreino no Planejador
  // Mesa (ferramentas de jogo no chat e no mapa)
  rerollMode: 'own',            // 'off' | 'gm' | 'own' — quem pode rerolar pelo menu do chat (inserir resultado: só o mestre)
  damageUndo: true,             // cartão de dano, cura e mana com Desfazer
  usePreview: true,             // prévia do ataque e do dano na janela de uso
  rangeRuler: false,            // régua de medir conta a diagonal como 1,5 m
  areaResize: true,             // Alt + roda muda o tamanho do molde de área ao posicionar
  halfCostFix: true,            // Alta Arcana e Artista Completo: devolve o PM que o sistema cobra a mais
  pmDiscount: true,             // Reduções de PM não se somam e o mínimo é 1 PM (JdA p. 226)
  castChecks: true,             // Testes para conjurar caído, agarrado ou (arcana) de armadura (JdA p. 170–171)
  ritualHalf: false,            // Celebrar Ritual pela metade dos PM (Tormenta20 1ª edição, p. 130)
  testPopup: true,              // teste pedido pelo mestre abre uma janela na tela do jogador
  // Janela de uso
  maneuver: true,               // linha Manobra (modificador de tamanho) nas armas corpo a corpo
  autoFlank: true,              // linha Flanqueando (+2), marcada sozinha pelo mapa
  damageExtremes: true,         // linhas Dano máximo e Dano mínimo
  takeChoice: true,             // Escolher 0/10/20 na janela de teste de perícia
  // Devoção
  playMinorGod: false,          // Jogar como deus menor: status divino, dádivas e desafios (Deuses de Arton p. 233)
  rivalSpells: false,           // Magia com o nome de um deus rival cobra um preço (Deuses de Arton p. 64)
  devoteeOmens: true,           // d6 de Aharadak e de Nimb no início do combate (JdA p. 96 e 102)
  kallyHalf: false,             // Oferenda a Kallyadranoch pela metade da diferença (Tormenta20 1ª edição, p. 99)
  // Perigos e tempo entre aventuras
  hungerWeak: false,            // Fome e sede: fraco e debilitado (Tormenta20 1ª edição, p. 303), em vez de fatigado e exausto
  lifestyleCharisma: false,     // Custo de vida muda as perícias de Carisma: −2, 0, +1, +2 (Tormenta20 1ª edição, p. 263)
  oldSkillUses: false,          // Rastrear e interrogar com as CDs da edição original (p. 120 e 123)
  keepTraining: false,          // Benefícios de treinamento não saem ao subir de nível (JdA p. 277, a critério do mestre)
  // Itens
  fastCraft: false,             // Fabricação acelerada (Tormenta20 1ª edição, p. 121): −5 para uma categoria de tempo menor
  magicLimit: false,            // Até 3 itens mágicos entre armaduras, escudos e acessórios (Tormenta20 1ª edição, p. 319)
  itemDC: false,                // CD fixa de itens mágicos (1ª ed. p. 319)
  itemStack: true,              // Bônus iguais de dois itens não se somam: vale o melhor (JdA p. 226)
  polishedRound: true,          // Polida: +5 na Defesa só na primeira rodada (o efeito do sistema fica sempre ligado)
  upgradePrice: true,           // preço do item acompanha melhorias, material e encantos (aba de melhorias)
  // Combate avançado (Heróis de Arton p. 296–304)
  critEffects: false,           // Efeitos críticos por tipo de dano e parte do corpo
  aimedAttacks: false,          // Ataques mirados
  fumbles: 'off',               // 'off' | 'first' (só o primeiro ataque da rodada) | 'all' — falhas críticas (d%)
  opportunity: false,           // Ataques de oportunidade
  positioning: false,           // Posicionamento: fronte, flancos e retaguarda (Heróis p. 304)
  coverReflex: false,           // Cobertura leve dá +5 em Reflexos (Heróis p. 297)
  climbCreatures: false,        // Escalando criaturas (Heróis p. 300)
  actionCounter: false,         // Contador de ações por turno na ordem de iniciativa (JdA p. 233)
  zones: false,                 // zonas de distância (DB #213)
  battleLone: false,            // batalha: Lobos Solitários
  battleAverage: false,         // batalha: dano médio
  moreAgile: false,             // Azagaia, bordão e lança são ágeis (Heróis p. 304)
  altDeath: false,              // Morte alternativa: sem PV negativos, teste de Constituição
  injuries: 'off',              // 'off' | 'lesao' (−2 em perícias) | 'permanente' (−1 num atributo) ao cair
  defyDeath: false,             // Desafiando a Morte
  threatDeath: false,           // Ameaças e Morte (Ameaças de Arton p. 375): sem sangramento, destino no fim do combate
  // Campanha avançada (Heróis de Arton p. 292–309)
  groupRoles: false,            // Papéis no grupo
  heroicGoals: false,           // Objetivos heroicos
  advancedCooking: false,       // Culinária avançada
  // Dragão Brasil (coluna Caverna do Saber)
  simpleInitiative: false,      // Iniciativa simplificada: valor fixo (DB #213)
  costlySuccess: 'off',         // 'off' | 'flat' (3 PM) | 'tier' (+1 PM por patamar) — sucesso custoso (DB #213)
  heroPoints: false,            // Pontos heroicos (DB #214)
  bonds: false,                 // Vínculos (DB #215)
  dbConditions: false,          // Condições novas (DB #219)
  reputation: false,            // Reputação (DB #226)
  indole: false,                // Índole (DB #193)
  alignment: false,             // alinhamento (DB #165)
  overcome: false,              // Superação de complicação (Heróis p. 287)
  epitaph: false,               // Epitáfio: um último turno (DB #174)
  roleplayPM: false,            // 1 PM temporário por interpretação (DB #164)
  milestones: false,            // avanço por marcos (JdA p. 326)
  moments: true,                // avisos grandes (nível, patamar, queda, vitória) e cartões de subida de nível
  // Jornadas Heroicas
  epoch: 'atual',               // 'atual' | 'guerra' | 'libertacao': deuses maiores que existem na campanha
  groupUnity: false,            // Grupo com nome, líder e base (Fim dos Tempos, Arco 1 p. 60)
  cityActivities: false,        // Atividades na cidade, com bônus até o fim da aventura (Fim dos Tempos, Arco 2 p. 76)
  // Dinheiro
  realChange: true,             // troco realista: prata no dia a dia, ouro a partir do limiar
  goldThreshold: 1000,          // limiar do ouro, em T$
  moneyMonitor: 'off'           // 'off' | 'players' | 'all' — aviso ao mestre quando o dinheiro de uma ficha muda
});

export const MONEY_MONITOR_MODES = Object.freeze(['off', 'players', 'all']);

export const FUMBLE_RULES = Object.freeze(['off', 'first', 'all']);

export const INJURY_RULES = Object.freeze(['off', 'lesao', 'permanente']);

/** Estilos de jogo (Heróis de Arton p. 328): o que cada um liga. `system`: opções do sistema Tormenta20. */
export const PLAY_STYLES = Object.freeze({
  tatica: Object.freeze({ label: 'Tática', text: 'As minúcias do combate.', rules: { opportunity: true, aimedAttacks: true, critEffects: true, fumbles: 'first', altDeath: true }, system: { lancinatingVersion: 'revised' } }),
  epica: Object.freeze({ label: 'Épica', text: 'O mais exagerado: dragões, deuses e a Tormenta.', rules: { defyDeath: true, pointBudget: 15 }, methods: ['points', 'epic'], system: { progressiveDefense: true } }),
  velhaGuarda: Object.freeze({ label: 'Velha Guarda', text: 'Baixo poder e bem punitiva.', rules: { groupRoles: true, critEffects: true, fumbles: 'all', injuries: 'permanente' }, methods: ['classic'] })
});
/** Mudanças de um estilo sobre as regras atuais. Só liga: o que já estava ligado continua. */
export function stylePatch(id, rules = TABLE_RULES_DEFAULTS) {
  const s = PLAY_STYLES[id];
  if (!s) throw new Error(`Estilo desconhecido: ${id}.`);
  const methods = s.methods ? Object.fromEntries(Object.keys(rules.methods).map(m => [m, s.methods.includes(m)])) : rules.methods;
  return { rules: { ...s.rules, methods }, system: s.system ?? {} };
}

export const REROLL_MODES = Object.freeze(['off', 'gm', 'own']);

export const RETRAIN_MODES = Object.freeze(['off', 'levelUp', 'free']);

/**
 * Retreino: pode trocar agora? O mestre sempre pode (se a regra não estiver desligada).
 * 'levelUp': uma troca por nível de personagem — liberada de novo ao subir de nível.
 */
export function retrainStatus(rules, { level = 0, usedAt = 0, isGM = false } = {}) {
  const mode = rules?.retrain ?? 'off';
  if (mode === 'off') return { allowed: false, mode, reason: 'Retreino desligado nas Regras da mesa.' };
  if (mode === 'free' || isGM) return { allowed: true, mode, reason: mode === 'free' ? 'Retreino livre.' : 'Mestre: troca liberada.' };
  if (usedAt >= level) return { allowed: false, mode, reason: `Você já retreinou no ${usedAt}º nível. Libera de novo ao subir de nível.` };
  return { allowed: true, mode, reason: 'Uma troca disponível neste nível.' };
}

/* ---------- configuração ---------- */

/** Mais vagas do que origens existentes: só evita que um número digitado errado trave a criação. */
export const MAX_ORIGINS = 200;

/** Número inteiro digitado pelo mestre: vazio ou inválido vira o padrão. */
const whole = (value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  const n = value === '' || value === null || value === undefined ? NaN : Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export function normalizeRules(raw = {}) {
  const d = TABLE_RULES_DEFAULTS;
  const methods = { ...d.methods, ...(raw.methods ?? {}) };
  if (!Object.values(methods).some(Boolean)) methods.points = true;
  return {
    methods,
    pointBudget: whole(raw.pointBudget, d.pointBudget),
    openRaces: !!(raw.openRaces ?? d.openRaces),
    openDevotions: normalizeDevotion(raw.openDevotions),
    complications: !!(raw.complications ?? d.complications),
    ages: normalizeAges(raw),
    originsCount: whole(raw.originsCount, d.originsCount, 1, MAX_ORIGINS),
    startLevel: Math.max(1, Math.min(20, Math.floor(Number(raw.startLevel) || 1))),
    customOrigins: !!(raw.customOrigins ?? d.customOrigins),
    customCreations: !!(raw.customCreations ?? d.customCreations),
    distinctions: !!(raw.distinctions ?? d.distinctions),
    oldDistinctions: !!(raw.oldDistinctions ?? d.oldDistinctions),
    extraGains: ['off', 'gm', 'all'].includes(raw.extraGains) ? raw.extraGains : d.extraGains,
    retrain: RETRAIN_MODES.includes(raw.retrain) ? raw.retrain : d.retrain,
    rerollMode: REROLL_MODES.includes(raw.rerollMode) ? raw.rerollMode : d.rerollMode,
    damageUndo: !!(raw.damageUndo ?? d.damageUndo),
    usePreview: !!(raw.usePreview ?? d.usePreview),
    rangeRuler: !!(raw.rangeRuler ?? d.rangeRuler),
    areaResize: !!(raw.areaResize ?? d.areaResize),
    halfCostFix: !!(raw.halfCostFix ?? d.halfCostFix),
    pmDiscount: !!(raw.pmDiscount ?? d.pmDiscount),
    castChecks: !!(raw.castChecks ?? d.castChecks),
    ritualHalf: !!(raw.ritualHalf ?? d.ritualHalf),
    testPopup: !!(raw.testPopup ?? d.testPopup),
    maneuver: !!(raw.maneuver ?? d.maneuver),
    autoFlank: !!(raw.autoFlank ?? d.autoFlank),
    damageExtremes: !!(raw.damageExtremes ?? d.damageExtremes),
    takeChoice: !!(raw.takeChoice ?? d.takeChoice),
    playMinorGod: !!(raw.playMinorGod ?? d.playMinorGod),
    rivalSpells: !!(raw.rivalSpells ?? d.rivalSpells),
    devoteeOmens: !!(raw.devoteeOmens ?? d.devoteeOmens),
    kallyHalf: !!(raw.kallyHalf ?? d.kallyHalf),
    hungerWeak: !!(raw.hungerWeak ?? d.hungerWeak),
    lifestyleCharisma: !!(raw.lifestyleCharisma ?? d.lifestyleCharisma),
    oldSkillUses: !!(raw.oldSkillUses ?? d.oldSkillUses),
    keepTraining: !!(raw.keepTraining ?? d.keepTraining),
    fastCraft: !!(raw.fastCraft ?? d.fastCraft),
    magicLimit: !!(raw.magicLimit ?? d.magicLimit),
    itemDC: !!(raw.itemDC ?? d.itemDC),
    itemStack: !!(raw.itemStack ?? d.itemStack),
    polishedRound: !!(raw.polishedRound ?? d.polishedRound),
    upgradePrice: !!(raw.upgradePrice ?? d.upgradePrice),
    critEffects: !!(raw.critEffects ?? d.critEffects),
    aimedAttacks: !!(raw.aimedAttacks ?? d.aimedAttacks),
    fumbles: FUMBLE_RULES.includes(raw.fumbles) ? raw.fumbles : d.fumbles,
    opportunity: !!(raw.opportunity ?? d.opportunity),
    positioning: !!(raw.positioning ?? d.positioning),
    coverReflex: !!(raw.coverReflex ?? d.coverReflex),
    climbCreatures: !!(raw.climbCreatures ?? d.climbCreatures),
    actionCounter: !!(raw.actionCounter ?? d.actionCounter),
    zones: !!(raw.zones ?? d.zones),
    battleLone: !!(raw.battleLone ?? d.battleLone),
    battleAverage: !!(raw.battleAverage ?? d.battleAverage),
    moreAgile: !!(raw.moreAgile ?? d.moreAgile),
    altDeath: !!(raw.altDeath ?? d.altDeath),
    injuries: INJURY_RULES.includes(raw.injuries) ? raw.injuries : d.injuries,
    defyDeath: !!(raw.defyDeath ?? d.defyDeath),
    threatDeath: !!(raw.threatDeath ?? d.threatDeath),
    groupRoles: !!(raw.groupRoles ?? d.groupRoles),
    heroicGoals: !!(raw.heroicGoals ?? d.heroicGoals),
    advancedCooking: !!(raw.advancedCooking ?? d.advancedCooking),
    simpleInitiative: !!(raw.simpleInitiative ?? d.simpleInitiative),
    costlySuccess: ['off', 'flat', 'tier'].includes(raw.costlySuccess) ? raw.costlySuccess : d.costlySuccess,
    heroPoints: !!(raw.heroPoints ?? d.heroPoints),
    bonds: !!(raw.bonds ?? d.bonds),
    dbConditions: !!(raw.dbConditions ?? d.dbConditions),
    reputation: !!(raw.reputation ?? d.reputation),
    indole: !!(raw.indole ?? d.indole),
    alignment: !!(raw.alignment ?? d.alignment),
    overcome: !!(raw.overcome ?? d.overcome),
    epitaph: !!(raw.epitaph ?? d.epitaph),
    roleplayPM: !!(raw.roleplayPM ?? d.roleplayPM),
    milestones: !!(raw.milestones ?? d.milestones),
    moments: !!(raw.moments ?? d.moments),
    epoch: ['atual', 'guerra', 'libertacao'].includes(raw.epoch) ? raw.epoch : d.epoch,
    groupUnity: !!(raw.groupUnity ?? d.groupUnity),
    cityActivities: !!(raw.cityActivities ?? d.cityActivities),
    realChange: !!(raw.realChange ?? d.realChange),
    goldThreshold: Number.isFinite(Number(raw.goldThreshold)) && raw.goldThreshold !== null && raw.goldThreshold !== '' ? Math.max(0, Math.min(1000000, Math.round(Number(raw.goldThreshold)))) : d.goldThreshold,
    moneyMonitor: MONEY_MONITOR_MODES.includes(raw.moneyMonitor) ? raw.moneyMonitor : d.moneyMonitor
  };
}

/** Devoções Abertas: true/false (versões antigas) viram 'both'/'off'. */
function normalizeDevotion(v) {
  if (v === undefined || v === null) return TABLE_RULES_DEFAULTS.openDevotions;
  if (v === true) return 'both';
  if (v === false) return 'off';
  return DEVOTION_MODES.includes(v) ? v : TABLE_RULES_DEFAULTS.openDevotions;
}

/** Regras de idade liberadas. Aceita o formato antigo (age: 'jda' | 'herois'). */
function normalizeAges(raw) {
  if (raw.ages && typeof raw.ages === 'object') return { jda: !!raw.ages.jda, herois: !!raw.ages.herois };
  return { jda: raw.age === 'jda', herois: raw.age === 'herois' };
}

export const DEVOTION_MODES = Object.freeze(['off', 'race', 'class', 'both']);

/** Regras de idade disponíveis: a do Livro Básico sempre; a de Heróis de Arton se o mestre liberou. */
export const allowedAgeRules = rules => ['jda', 'herois'].filter(k => k === 'jda' || rules?.ages?.[k]);

/** Regra de idade de um personagem: a que ele escolheu, se o mestre liberou. */
export function ageRuleFor(choice, rules) {
  return allowedAgeRules(rules).includes(choice) ? choice : 'off';
}

export function registerTableRulesSetting(gameRef = globalThis.game) {
  gameRef?.settings?.register?.(MODULE_ID, TABLE_RULES_SETTING, {
    name: 'Regras da mesa', scope: 'world', config: false, type: Object, default: {}
  });
}

export function getTableRules(gameRef = globalThis.game) {
  try { return normalizeRules(gameRef?.settings?.get?.(MODULE_ID, TABLE_RULES_SETTING) ?? {}); }
  catch { return normalizeRules({}); }
}

export async function setTableRules(patch, gameRef = globalThis.game) {
  const next = normalizeRules({ ...getTableRules(gameRef), ...patch });
  await gameRef.settings.set(MODULE_ID, TABLE_RULES_SETTING, next);
  return next;
}

/* ---------- atributos (Heróis de Arton, Atributos Variados) ---------- */

export const ATTRIBUTE_METHODS = Object.freeze({
  points: { label: 'Pontos', short: 'Pontos', source: 'JdA' },
  roll: { label: 'Rolagem 4d6', short: '4d6', formula: '4d6kh3', source: 'JdA' },
  classic: { label: 'Clássica 3d6', short: '3d6', formula: '3d6', source: 'Heróis de Arton' },
  epic: { label: 'Épica (3d6 menos o menor, +6)', short: 'Épica', formula: '3d6kh2 + 6', source: 'Heróis de Arton' },
  khalmyr: { label: 'Khalmyr (3, 3, 2, 1, 0, −1)', short: 'Khalmyr', fixed: [3, 3, 2, 1, 0, -1], source: 'Heróis de Arton' },
  nimb: { label: 'Nimb (7d20, descarta o menor)', short: 'Nimb', formula: '1d20', count: 7, dropLowest: true, source: 'Heróis de Arton' },
  valkaria: { label: 'Valkaria (7d6 sobre 8)', short: 'Valkaria', dice: 7, source: 'Atributos Variados' }
});

/**
 * Método Valkaria: cada atributo começa em 8; os 7d6 são aplicados inteiros, cada dado num atributo.
 * O total é convertido pela Tabela 1-1 (JdA p. 17), com no máximo 4.
 * @param {number[]} dice  @param {Record<number,string>} assign  índice do dado → atributo
 */
export function valkariaScores(dice = [], assign = {}, attrs = ['for', 'des', 'con', 'int', 'sab', 'car']) {
  const score = Object.fromEntries(attrs.map(a => [a, 8]));
  dice.forEach((d, i) => { const a = assign?.[i]; if (a && a in score) score[a] += Number(d) || 0; });
  const value = Object.fromEntries(attrs.map(a => [a, Math.min(4, rollToValue(score[a]))]));
  return { score, value, unassigned: dice.filter((_, i) => !assign?.[i]).length };
}

/** Tabela 1-1 (JdA p. 17). */
export function rollToValue(total) {
  if (total <= 7) return -2;
  if (total <= 9) return -1;
  if (total <= 11) return 0;
  if (total <= 13) return 1;
  if (total <= 15) return 2;
  if (total <= 17) return 3;
  return 4;
}

/** Conversão de um resultado conforme o método (Nimb: 1–3 → −3, 18–19 → 4, 20 → 5). */
export function convertRoll(total, method = 'roll') {
  if (method === 'nimb') {
    if (total <= 3) return -3;
    if (total >= 20) return 5;
    if (total >= 18) return 4;
  }
  return rollToValue(total);
}

/** Métodos ligados na mesa, na ordem de exibição. */
export function enabledMethods(rules) {
  return Object.keys(ATTRIBUTE_METHODS).filter(m => rules?.methods?.[m]);
}

/* ---------- Raças Abertas ---------- */

/** Modificadores não nulos da raça, em ordem (maior primeiro). */
export function racialModifiers(atributos = {}) {
  return Object.entries(atributos).map(([attr, v]) => ({ attr, value: Number(v) || 0 })).filter(m => m.value).sort((a, b) => b.value - a.value);
}

/**
 * Aplica a distribuição livre: `map` = { índice do modificador: atributo de destino }.
 * Sem destino, o modificador fica no atributo original. Não pode repetir atributo.
 * @returns {{ ok:boolean, atributos:Record<string,number>, error?:string }}
 */
export function remapRacial(atributos = {}, map = {}, attrs = ['for', 'des', 'con', 'int', 'sab', 'car']) {
  const mods = racialModifiers(atributos);
  const out = Object.fromEntries(attrs.map(a => [a, 0]));
  const used = new Set();
  for (const [i, m] of mods.entries()) {
    const target = map[i] || m.attr;
    if (used.has(target)) return { ok: false, atributos: { ...atributos }, error: 'Dois modificadores no mesmo atributo.' };
    used.add(target);
    out[target] = m.value;
  }
  return { ok: true, atributos: out };
}

/* ---------- Idade ---------- */

/** JdA p. 108: Maduro (45) e Velho (70), cumulativos. */
export const AGE_JDA = Object.freeze({
  jovem: { label: 'Jovem (padrão)', attrs: {} },
  maduro: { label: 'Maduro (45 anos ou mais)', attrs: { for: -1, des: -1, con: -1, int: 1, sab: 1, car: 1 } },
  velho: { label: 'Velho (70 anos ou mais)', attrs: { for: -3, des: -3, con: -3, int: 2, sab: 2, car: 2 } }
});

/** Heróis de Arton, Tabela 4-2: Faixas Etárias. */
export const AGE_HEROIS = Object.freeze({
  crianca: { label: 'Criança (9–12)', attrs: { for: -2, con: -1, sab: -1 }, levels: 0, complications: 0, originBenefits: 0,
    features: ['Tamanho Menor: uma categoria menor que o padrão da raça.', 'Protegido dos Deuses: +2 na Defesa e +5 em testes de resistência.', 'Sem Origem: não recebe benefícios de origem.'] },
  adolescente: { label: 'Adolescente (13–17)', attrs: { sab: -1 }, levels: 0, complications: 0, originBenefits: 1,
    features: ['Ímpeto Juvenil: +3 PM.', 'Origem em Construção: um benefício de origem em vez de dois.'] },
  jovem: { label: 'Jovem (18–24, padrão)', attrs: {}, levels: 0, complications: 0, originBenefits: 2, features: [] },
  adulto: { label: 'Adulto (25–39)', attrs: {}, levels: 0, complications: 0, optionalPower: true, originBenefits: 2,
    features: ['Já Vi Coisas: pode receber um poder geral; se receber, também recebe uma complicação de idade.'] },
  maduro: { label: 'Maduro (40–59)', attrs: {}, levels: 1, complications: 2, originBenefits: 2,
    features: ['Veterano Calejado: começa com 1 nível a mais que o grupo.'] },
  velho: { label: 'Velho (60–79)', attrs: { for: -1, des: -1, con: -1 }, levels: 2, complications: 3, originBenefits: 2, noPhysicalIncrease: true,
    features: ['Ai Minhas Costas: começa com 2 níveis a mais.', 'Não pode escolher Aumento de Atributo para atributos físicos.'] },
  anciao: { label: 'Ancião (80+)', attrs: { for: -2, des: -2, con: -2 }, levels: 3, complications: 4, originBenefits: 2, noPhysicalIncrease: true,
    features: ['O Inverno da Vida: começa com 3 níveis a mais.', 'Não pode escolher Aumento de Atributo para atributos físicos.'] }
});

/**
 * Efeitos da idade escolhida.
 * @param {'off'|'jda'|'herois'} system
 * @param {string} band
 * @param {{adultPower?:boolean}} [opts]
 */
export function ageEffects(system, band, opts = {}) {
  const none = { attrs: {}, levels: 0, complications: 0, extraPower: false, originBenefits: 2, features: [], label: '' };
  if (system === 'jda') {
    const a = AGE_JDA[band];
    return a ? { ...none, attrs: { ...a.attrs }, label: a.label } : none;
  }
  if (system === 'herois') {
    const a = AGE_HEROIS[band];
    if (!a) return none;
    const extraPower = !!(a.optionalPower && opts.adultPower);
    return { attrs: { ...a.attrs }, levels: a.levels, complications: a.complications + (extraPower ? 1 : 0), extraPower,
      originBenefits: a.originBenefits, features: [...a.features], label: a.label, noPhysicalIncrease: !!a.noPhysicalIncrease };
  }
  return none;
}

/** Complicações de idade (Heróis de Arton, "O Peso da Idade"). `id`: o item na Biblioteca de Arton; sem ela, viram poderes só com o texto. */
export const AGE_COMPLICATIONS = Object.freeze([
  ['Abatido', '91QH7jgZfHtq9uQv', 'Seu vigor se foi. Você recebe –2 PV por nível.'],
  ['Catarata', 'Yk6fperXjskmnubY', 'Seus olhos já não são os mesmos. Você sofre –5 em Percepção e Pontaria.'],
  ['Dedos Trêmulos', 'JHo2MTjZkWWdH3Y5', 'Você sofre –2 em Luta e Pontaria. Além disso, quando usa um item que esteja empunhando, role 1d4. Em um resultado 1, você derruba esse item.'],
  ['Definhamento', 'F6wqOSbNSTHfW1Qb', 'A idade roubou seu peso, deixando-o um fiapo do que era antes. Você sofre –5 em Fortitude e em testes de manobras de combate.'],
  ['Desatento', 'XlHNzOJNYhXgG0zx', 'Na primeira rodada de qualquer cena de ação, role um dado. Em um resultado ímpar, você fica surpreendido (mesmo que um efeito possa evitar isso).'],
  ['"Devagar, Jovem!"', 'o2rp00Uvi6UaLz1D', 'Seu deslocamento diminui em –3m e você não pode correr ou fazer investidas.'],
  ['Gota', 'GhjdneeWlmzRl6VA', 'Sempre que faz um teste de Destreza ou de perícias baseadas nesse atributo você perde 1d6 pontos de vida. Você só pode recuperar esses PV com descanso.'],
  ['Juntas Duras', 'q17MVi8On6i3kRyY', 'Suas articulações doem. Você sofre –5 em testes de Acrobacia e Reflexos.'],
  ['Melancólico', '2gAVSGQNCAvThjmS', 'Você já não tem mais tanta motivação para realizar grandes façanhas. Você perde 1 PM por nível.'],
  ['Memórias Tristes', 'fTHSTZ7iueC8vPBf', 'Sempre que rola um resultado 1 natural em qualquer teste, você fica pasmo por 1 rodada e frustrado até o fim do dia (cumulativo).'],
  ['"No Meu Tempo..."', 'MbD8LnoNd2sdhVA6', 'Você se prende a visões idealizadas de um passado que nunca existiu e se torna presa fácil para manipulação. Você sofre –5 em Intuição e Vontade.'],
  ['Pulmão Ruim', 'qKHx2r8Omg9GsgUk', 'Quando corre ou prende a respiração, você precisa fazer testes de Fortitude para não ficar fatigado a partir da primeira rodada. Além disso, sempre que faz uma investida, você fica fatigado até o fim da cena.'],
  ['Rabugento', 'K0cf5ABrvgq6jnBt', 'Você reclama de tudo. Você sofre –5 em testes de Carisma e de perícias baseadas nesse atributo, exceto Intimidação.'],
  ['Recurvado', '6GWDyUmYnkTlOPtx', 'Você conta como uma categoria de tamanho menor para alcance natural, modificador de manobras e armas que pode empunhar (mas não para espaço ocupado, modificador de Furtividade ou dano de armas naturais).'],
  ['Sono Ruim', 'DrIJyX7grQrNOTzt', 'Sua recuperação de PM e PV é sempre uma categoria pior. Se a condição de descanso já é ruim, você recupera apenas 1 PM e 1 PV; se já recupera apenas 1, não recupera nada.'],
  ['Teimoso', 'uEzIaNUaRTs41kyE', 'Sempre que falha em um teste de atributo ou de perícia que possa tentar novamente, você é obrigado a tentar pelo menos mais uma vez.'],
  ['Tosse', 'lmZVPFp4ae5uguwp', 'Em cenas de ação, role 1d6 no início de cada rodada; num 1, fica atordoado por 1 rodada. Em cenas de interpretação, role 1d6 em testes de perícia de Carisma; num 1, sofre –5 nesse teste.'],
  ['Turrão', 'jeAJ71SpQZy4YNiH', 'Você não recebe o bônus de metade do nível em perícias nas quais não é treinado.'],
  ['Velha Ferida', 'zSzKDFNyFdxsezR6', 'Sempre que você sofre um acerto crítico, o multiplicador de dano aumenta em +1 e você fica fraco (mesmo que seja imune, cumulativo).']
].map(([name, id, text]) => Object.freeze({ name, id, text })));

/** Dados de um poder de complicação de idade para criar na ficha. */
export function ageComplicationItem(name) {
  const c = AGE_COMPLICATIONS.find(x => x.name === name);
  if (!c) return null;
  return {
    name: c.name, type: 'poder', img: 'icons/svg/hazard.svg',
    system: { tipo: 'complicacao', subtipo: 'Idade', description: { value: `<p>${c.text}</p><p><em>Complicação de idade — Heróis de Arton, p. 290.</em></p>` } }
  };
}

/** Somatório de modificadores de atributo. */
export function addAttrs(...parts) {
  const out = {};
  for (const p of parts) for (const [k, v] of Object.entries(p ?? {})) out[k] = (out[k] ?? 0) + (Number(v) || 0);
  return out;
}
