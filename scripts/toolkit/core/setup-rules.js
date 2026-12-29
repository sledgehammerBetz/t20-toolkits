/**
 * Configuração guiada: o que o mestre escolhe na primeira vez que abre o Toolkit num mundo.
 * Funções puras. Cada opção de jogo traz uma etiqueta de impacto no desempenho (baixo, médio, alto),
 * para o mestre saber o que desligar numa máquina fraca ou numa mesa grande.
 */
import { TABLE_RULES_DEFAULTS } from './table-rules.js';

/** Configuração do mundo que guarda se a configuração guiada já foi feita (versão do Toolkit em que foi feita). */
export const SETUP_SETTING = 'setupDone';

export const IMPACT = Object.freeze({
  baixo: Object.freeze({ label: 'Impacto baixo', tone: 'on' }),
  medio: Object.freeze({ label: 'Impacto médio', tone: 'neutral' }),
  alto: Object.freeze({ label: 'Impacto alto', tone: 'off' })
});

const ONOFF = Object.freeze([{ value: true, label: 'Ligada', tone: 'on' }, { value: false, label: 'Desligada', tone: 'off' }]);

/**
 * Opções de jogo da configuração guiada. `store`: 'rules' (chave de Regras da mesa) ou 'setting'
 * (configuração do mundo própria, `setting` é o nome registrado). `light` é o valor no perfil Leve.
 */
export const SETUP_OPTIONS = Object.freeze([
  { key: 'powerAutomation', store: 'setting', setting: 'powerAutomation', group: 'auto', default: true, light: false, impact: 'alto',
    title: 'Automações de poderes', why: 'Recalcula as auras toda vez que um token anda e confere cada ataque, mensagem e rodada do combate.',
    text: 'Marca da Presa, Ataque Furtivo, Sangue dos Inimigos, auras do Paladino e dos devotos, Combinações do Lutador, Baluarte e outros: a janela de ataque já vem marcada e as auras chegam sozinhas aos aliados.', options: ONOFF },
  { key: 'damageUndo', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.damageUndo, light: false, impact: 'medio',
    title: 'Dano, cura e mana com Desfazer', why: 'Confere cada mudança de ficha e cria uma mensagem no chat quando PV ou PM mudam.',
    text: 'Cartão curto com antes, depois e o botão Desfazer sempre que PV ou PM mudam.', options: ONOFF },
  { key: 'usePreview', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.usePreview, light: false, impact: 'medio',
    title: 'Prévia na janela de uso', why: 'Calcula o ataque e o dano mínimo e máximo cada vez que a janela de uso abre ou muda.',
    text: 'A janela de usar arma, magia ou poder mostra o ataque e o dano com os aprimoramentos marcados.', options: ONOFF },
  { key: 'rerollMode', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.rerollMode, light: 'own', impact: 'baixo',
    title: 'Rerolar pelo chat', why: 'Só acrescenta itens ao menu do clique direito nas mensagens.',
    text: 'Rerolar (para poderes como Sortudo) e Inserir resultado de dados físicos (só o mestre).',
    options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'gm', label: 'Só o mestre' }, { value: 'own', label: 'Cada um nas suas', tone: 'on' }] },
  { key: 'halfCostFix', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.halfCostFix, light: true, impact: 'baixo',
    title: 'Metade do custo em PM', why: 'Só olha as mensagens de uso de poderes e magias de quem usou.',
    text: 'Alta Arcana e Artista Completo: devolve o PM que o sistema cobra a mais.', options: ONOFF },
  { key: 'testPopup', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.testPopup, light: true, impact: 'baixo',
    title: 'Teste na tela do jogador', why: 'Só manda um aviso aos jogadores quando o mestre pede um teste.',
    text: 'Quando o mestre pede um teste pelo Grupo, abre uma janela na tela de cada jogador com o botão de rolar.', options: ONOFF },
  { key: 'autoFlank', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.autoFlank, light: true, impact: 'baixo',
    title: 'Flanquear pelo mapa', why: 'Só olha os tokens quando alguém abre a janela de uso de uma arma corpo a corpo.',
    text: 'A janela de ataque ganha a linha Flanqueando (+2), já marcada quando um aliado está do lado oposto do alvo; o Ataque Furtivo também passa a contar o flanco.', options: ONOFF },
  { key: 'maneuver', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.maneuver, light: true, impact: 'baixo',
    title: 'Manobra na janela de ataque', why: 'Só acrescenta uma linha na janela de uso.',
    text: 'Armas corpo a corpo ganham a linha Manobra, com o modificador de tamanho no ataque.', options: ONOFF },
  { key: 'damageExtremes', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.damageExtremes, light: true, impact: 'baixo',
    title: 'Dano máximo e mínimo', why: 'Só acrescenta duas linhas na janela de uso.',
    text: 'Quem rola dano ganha as linhas Dano máximo e Dano mínimo, para efeitos que maximizam ou minimizam o dano.', options: ONOFF },
  { key: 'takeChoice', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.takeChoice, light: true, impact: 'baixo',
    title: 'Escolher 0, 10 ou 20', why: 'Só acrescenta um seletor na janela de teste de perícia.',
    text: 'A janela de teste de perícia deixa escolher 0, 10 ou 20 em vez de rolar; o cartão do chat diz o que foi escolhido.', options: ONOFF },
  { key: 'rangeRuler', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.rangeRuler, light: false, impact: 'baixo',
    title: 'Régua de alcance', why: 'Só muda o texto da régua de medir.',
    text: 'A régua conta cada quadrado na diagonal como 1,5 m, para conferir alcance.', options: ONOFF },
  { key: 'areaResize', store: 'rules', group: 'mesa', default: TABLE_RULES_DEFAULTS.areaResize, light: true, impact: 'baixo',
    title: 'Área ajustável', why: 'Só age com a roda do mouse enquanto um molde de área é posicionado.',
    text: 'Ao posicionar a área de uma magia ou poder, Alt + roda do mouse aumenta ou diminui o molde, um quadrado por vez.', options: ONOFF },
  { key: 'directUse', store: 'setting', setting: 'directUse', group: 'auto', default: true, light: true, impact: 'baixo',
    title: 'Engenhocas pela ficha', why: 'Só age quando alguém usa uma engenhoca.',
    text: 'Usar uma engenhoca pela ficha faz o teste de ativação do Toolkit, com aprimoramentos e aparatos.', options: ONOFF },
  { key: 'grimorioGuard', store: 'setting', setting: 'grimorioGuard', group: 'auto', default: 'warn', light: 'warn', impact: 'baixo',
    title: 'Grimório: magia não memorizada', why: 'Só confere quando um Mago lança uma magia.',
    text: 'O que acontece quando um Mago tenta lançar uma magia arcana que não memorizou hoje.',
    options: [{ value: 'off', label: 'Nada', tone: 'off' }, { value: 'warn', label: 'Perguntar', tone: 'on' }, { value: 'block', label: 'Impedir' }] },
  { key: 'grimorioPerda', store: 'setting', setting: 'grimorioPerda', group: 'auto', default: true, light: true, impact: 'baixo',
    title: 'Grimório: perda do item', why: 'Só confere quando um Mago estuda.',
    text: 'O Mago que perdeu o grimório, ou teve o grimório destruído, não troca as magias memorizadas até recuperá-lo (uma semana e T$ 100, JdA p. 37).', options: ONOFF }
].map(o => Object.freeze(o)));

/** Perfis de desempenho: preenchem as opções de jogo de uma vez. */
export const PERFORMANCE_PROFILES = Object.freeze({
  completo: Object.freeze({ label: 'Completo', text: 'Tudo ligado. Para a maioria das mesas.' }),
  leve: Object.freeze({ label: 'Leve', text: 'Desliga o que tem impacto médio ou alto. Para máquinas mais fracas ou mesas com muitos tokens.' })
});

export function profileValues(profile = 'completo') {
  return Object.fromEntries(SETUP_OPTIONS.map(o => [o.key, profile === 'leve' ? o.light : o.default]));
}

/** Estilos de criação de personagem: pacotes de regras opcionais de Regras da mesa. */
export const CREATION_PRESETS = Object.freeze({
  livro: Object.freeze({
    label: 'Só o livro', text: 'Pontos ou 4d6, raça e devoção do livro, uma origem. Sem regras de Heróis de Arton.',
    rules: Object.freeze({ methods: { points: true, roll: true, classic: false, epic: false, khalmyr: false, nimb: false, valkaria: false },
      pointBudget: 10, openRaces: false, openDevotions: 'off', complications: false, ages: { jda: false, herois: false },
      originsCount: 1, customOrigins: false, distinctions: false, extraGains: 'gm', retrain: 'off' })
  }),
  toolkit: Object.freeze({
    label: 'Padrão do Toolkit', text: 'O livro com Devoções Abertas, origem própria e ganhos de campanha dados pelo mestre.',
    rules: Object.freeze({ methods: { ...TABLE_RULES_DEFAULTS.methods }, pointBudget: TABLE_RULES_DEFAULTS.pointBudget,
      openRaces: TABLE_RULES_DEFAULTS.openRaces, openDevotions: TABLE_RULES_DEFAULTS.openDevotions, complications: TABLE_RULES_DEFAULTS.complications,
      ages: { ...TABLE_RULES_DEFAULTS.ages }, originsCount: TABLE_RULES_DEFAULTS.originsCount, customOrigins: TABLE_RULES_DEFAULTS.customOrigins,
      distinctions: TABLE_RULES_DEFAULTS.distinctions, extraGains: TABLE_RULES_DEFAULTS.extraGains, retrain: TABLE_RULES_DEFAULTS.retrain })
  }),
  herois: Object.freeze({
    label: 'Heróis de Arton', text: 'Atributos Variados, Raças e Devoções Abertas, complicações, idades, distinções e retreino de um por nível.',
    rules: Object.freeze({ methods: { points: true, roll: true, classic: true, epic: true, khalmyr: true, nimb: true, valkaria: false },
      pointBudget: 10, openRaces: true, openDevotions: 'both', complications: true, ages: { jda: false, herois: true },
      originsCount: 1, customOrigins: true, distinctions: true, extraGains: 'all', retrain: 'levelUp' })
  }),
  manter: Object.freeze({ label: 'Manter como está', text: 'Não muda nada da criação de personagem.', rules: Object.freeze({}) })
});

/** Passos da configuração guiada, na ordem. */
export const SETUP_STEPS = Object.freeze(['inicio', 'criacao', 'desempenho', 'resumo']);

/** Rascunho inicial a partir do que o mundo já tem: nada muda se o mestre só avançar. */
export function initialDraft(current = {}) {
  const values = {};
  for (const o of SETUP_OPTIONS) values[o.key] = current[o.key] ?? o.default;
  return { step: 0, preset: 'manter', values };
}

/** Normaliza um valor digitado de botão ("true", "false", número) para o tipo da opção. */
export function parseOptionValue(key, raw) {
  const opt = SETUP_OPTIONS.find(o => o.key === key);
  if (!opt) return undefined;
  const match = opt.options.find(o => String(o.value) === String(raw));
  return match ? match.value : undefined;
}

/**
 * Converte o rascunho no que precisa ser gravado.
 * @returns {{ rules: object, settings: Record<string, any> }} patch de Regras da mesa + configurações do mundo
 */
export function buildSetupPatch(draft = {}) {
  const preset = CREATION_PRESETS[draft.preset] ?? CREATION_PRESETS.manter;
  const rules = structuredClone(preset.rules);
  const settings = {};
  for (const o of SETUP_OPTIONS) {
    const v = draft.values?.[o.key];
    if (v === undefined || !o.options.some(x => x.value === v)) continue;
    if (o.store === 'rules') rules[o.key] = v;
    else settings[o.setting] = v;
  }
  return { rules, settings };
}

/** Impacto mais alto entre as opções ligadas (para o resumo). */
export function overallImpact(values = {}) {
  const order = ['baixo', 'medio', 'alto'];
  let worst = 'baixo';
  for (const o of SETUP_OPTIONS) {
    const v = values[o.key];
    const on = v !== false && v !== 'off';
    if (on && order.indexOf(o.impact) > order.indexOf(worst)) worst = o.impact;
  }
  return worst;
}

/** A configuração guiada deve abrir sozinha? Só para o mestre ativo, uma vez por mundo. */
export const shouldAutoOpen = ({ done = '', isGM = false, isActiveGM = false } = {}) => !!(isGM && isActiveGM && !done);
