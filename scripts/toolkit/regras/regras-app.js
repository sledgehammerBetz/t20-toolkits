/**
 * Regras da mesa — janela do mestre (Figma: "Configurações do mestre" e "Política da campanha").
 * Liga regras opcionais dos livros e homebrews. Salva na configuração do mundo (tableRules).
 * Jogadores veem tudo, mas só o mestre altera.
 */
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml, fold } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, ico } from '../ui/frame.js';
import { hosted, hostedWide, present } from '../ui/shell-app.js';
import { getTableRules, setTableRules, MAX_ORIGINS, ATTRIBUTE_METHODS, PLAY_STYLES, stylePatch } from '../core/table-rules.js';
import { MODULE_ID, MODULE_VERSION } from '../../constants.js';
import { SETUP_SETTING, SETUP_OPTIONS, SETUP_STEPS, IMPACT, CREATION_PRESETS, PERFORMANCE_PROFILES, initialDraft, parseOptionValue,
  buildSetupPatch, overallImpact, profileValues, shouldAutoOpen } from '../core/setup-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

/** Separa a primeira frase do resto. Só corta fora de marcação e antes de maiúscula, para não partir "p. 281" nem um <b>. */
export function firstSentence(html) {
  const text = String(html ?? '').trim(), at = /[.!?]\)?\s+(?=[A-ZÀ-Ý"<])/g;
  for (let m; (m = at.exec(text));) {
    const head = text.slice(0, m.index + m[0].trimEnd().length);
    if ((head.match(/<[bi]>/g) ?? []).length === (head.match(/<\/[bi]>/g) ?? []).length) return [head, text.slice(head.length).trim()];
  }
  return [text, ''];
}

/** Linha de uma regra: nome, uma frase e o controle; o resto do texto, a página e o impacto ficam em "Como funciona". */
function ruleRow({ key, title, text = '', source = '', impact = null, control, on = false, wide = false }) {
  const [lead, rest] = firstSentence(text), why = (typeof impact === 'string' ? SETUP_OPTIONS.find(o => o.key === impact) : impact)?.why ?? '';
  const more = rest || why || source ? `<details data-key="regra-${escapeHtml(key)}"><summary>Como funciona</summary>${rest ? `<p>${rest}</p>` : ''}${why ? `<p>${escapeHtml(why)}</p>` : ''}${source ? `<p class="t20tk-rx-src">${ico('book2')}${escapeHtml(source)}</p>` : ''}</details>` : '';
  return `<section class="t20tk-rx-rule${on ? ' is-on' : ''}${wide ? ' is-wide' : ''}" data-rule="${escapeHtml(key)}" data-find="${escapeHtml(fold(`${title} ${source} ${text.replace(/<[^>]*>/g, '')}`))}">
    <div class="t20tk-rx-text"><h4>${escapeHtml(title)}${impactTag(impact)}</h4>${lead ? `<p>${lead}</p>` : ''}${more}</div><div class="t20tk-rx-ctl">${control}</div>
  </section>`;
}

/** Regra da mesa. Ligar e desligar vira uma chave; poucas opções, botões lado a lado; muitas, uma lista. `number` ({ min, max }) aceita também um valor digitado. */
function policy({ key, title, text, source = '', options, value, gm, impact = null, action = 'setRule', number = null }) {
  const off = gm ? '' : 'disabled', now = String(value), data = `data-action="${action}" data-key="${key}"`;
  const isSwitch = options.length === 2 && options.every(o => ['true', 'false'].includes(String(o.value)));
  const control = isSwitch
    ? `<button type="button" class="t20tk-rx-switch" role="switch" aria-checked="${now === 'true'}" aria-label="${escapeHtml(title)}" ${data} data-value="${now !== 'true'}" ${off}><i aria-hidden="true"></i></button>`
    : options.length > 6 ? `<select data-rulepick="${key}" aria-label="${escapeHtml(title)}" ${off}>${options.map(o => `<option value="${escapeHtml(String(o.value))}" ${now === String(o.value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>`
      : `<div class="t20tk-rx-seg" role="group" aria-label="${escapeHtml(title)}">${options.map(o => `<button type="button" ${data} data-value="${escapeHtml(String(o.value))}" aria-pressed="${now === String(o.value)}" ${off}>${escapeHtml(o.label)}</button>`).join('')}</div>${number ? `<label class="t20tk-policy-num"><span>Outro</span><input type="number" data-rulenum="${key}" min="${number.min}" ${number.max ? `max="${number.max}"` : ''} step="1" value="${escapeHtml(now)}" aria-label="${escapeHtml(title)}: outro valor" ${off}></label>` : ''}`;
  return ruleRow({ key, title, text, source, impact, control, on: isOn({ options, value }), wide: options.length > 3 && options.length <= 6 });
}
/** Ligada: a opção atual não é a de desligar. Regras sem opção de desligar (pontos, nível inicial) não contam. */
const isOn = ({ options, value }) => options.some(o => o.tone === 'off') && options.find(o => String(o.value) === String(value))?.tone !== 'off';

/** Assuntos da janela: cada um junta um ou mais grupos de regras, pelo título do grupo. */
const TOPICS = [
  ['criacao', 'Personagens', 'user', 'Como os personagens nascem e sobem de nível.', ['Atributos', 'Raças e devoções', 'Criação do personagem', 'Progressão']],
  ['mesa', 'Na hora do jogo', 'dice', 'Rolagens, janela de ataque, cartões do chat e o que o Toolkit faz sozinho.', ['Mesa', 'Automações']],
  ['combate', 'Combate', 'swords', 'Regras a mais para lutas mais detalhadas ou mais perigosas.', ['Combate avançado']],
  ['itens', 'Itens e devoção', 'package', 'Como itens, encantos e deuses se comportam.', ['Itens', 'Devoção']],
  ['dinheiro', 'Dinheiro', 'coins', 'Troco, moedas e avisos de quanto cada um gastou.', ['Dinheiro']],
  ['tempo', 'Viagem e descanso', 'map', 'Perigos do caminho e o tempo entre aventuras.', ['Perigos e tempo entre aventuras']],
  ['campanha', 'Campanha', 'crown', 'Regras do grupo, das Jornadas Heroicas e das batalhas.', ['Campanha avançada', 'Jornadas Heroicas']],
  ['dragao', 'Dragão Brasil', 'book2', 'Regras opcionais publicadas na revista.', ['Dragão Brasil']]
];
const STYLE_ICON = { tatica: 'target', epica: 'crown', velhaGuarda: 'skull' };

/** Etiqueta de impacto no desempenho, com o porquê na dica. */
function impactTag(impact) {
  const opt = typeof impact === 'string' ? SETUP_OPTIONS.find(o => o.key === impact) : impact;
  const level = opt?.impact ?? (typeof impact === 'object' ? impact?.level : null);
  if (!level || !IMPACT[level]) return '';
  return `<span class="t20tk-impact" data-impact="${level}" title="${escapeHtml(opt?.why ?? '')}"><i class="fa-solid fa-gauge-high" aria-hidden="true"></i> ${escapeHtml(IMPACT[level].label)}</span>`;
}

/** Valores atuais das opções da configuração guiada (Regras da mesa + configurações do mundo). */
export function currentSetupValues(gameRef = globalThis.game) {
  const rules = getTableRules(gameRef);
  const out = {};
  for (const o of SETUP_OPTIONS) {
    if (o.store === 'rules') out[o.key] = rules[o.key];
    else { try { out[o.key] = gameRef.settings.get(MODULE_ID, o.setting); } catch { out[o.key] = o.default; } }
  }
  return out;
}

/** Grava o resultado da configuração guiada e marca como feita. */
export async function applySetup(draft, gameRef = globalThis.game) {
  if (!gameRef.user?.isGM) throw new Error('Só o mestre faz a configuração guiada.');
  const { rules, settings } = buildSetupPatch(draft);
  if (Object.keys(rules).length) await setTableRules(rules, gameRef);
  for (const [k, v] of Object.entries(settings)) await gameRef.settings.set(MODULE_ID, k, v);
  await markSetupDone(gameRef);
  return { rules, settings };
}

export async function markSetupDone(gameRef = globalThis.game) {
  try { await gameRef.settings.set(MODULE_ID, SETUP_SETTING, MODULE_VERSION); } catch { /* sem permissão */ }
}

export function registerSetupSetting(gameRef = globalThis.game) {
  gameRef?.settings?.register?.(MODULE_ID, SETUP_SETTING, {
    name: 'Configuração guiada feita', scope: 'world', config: false, type: String, default: ''
  });
}

/** No ready: abre a configuração guiada para o mestre ativo, só na primeira vez no mundo. */
export async function maybeOpenSetup(gameRef = globalThis.game) {
  let done = '';
  try { done = gameRef.settings.get(MODULE_ID, SETUP_SETTING) ?? ''; } catch { return null; }
  const isActiveGM = !gameRef.users?.activeGM || gameRef.users.activeGM.id === gameRef.user?.id;
  if (!shouldAutoOpen({ done, isGM: !!gameRef.user?.isGM, isActiveGM })) return null;
  return openRegras({ setup: true });
}

const ONOFF = [{ value: 'true', label: 'Ligada', tone: 'on' }, { value: 'false', label: 'Desligada', tone: 'off' }];

/** Regras opcionais que o sistema Tormenta20 já faz, mas guarda numa configuração escondida. */
const SYSTEM_OPTIONS = ['progressiveDefense', 'lightFinesseWeapons', 'lancinatingVersion'];

const hasSystemOption = key => SYSTEM_OPTIONS.includes(key) && game.settings.settings.has(`tormenta20.${key}`);

function systemPolicy(o) {
  if (!hasSystemOption(o.key)) return '';
  return policy({ ...o, value: game.settings.get('tormenta20', o.key), action: 'setSystem' });
}

export class RegrasApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-regras',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-regras-app'],
    tag: 'section',
    window: { title: 'Regras da mesa', icon: 'fa-solid fa-scale-balanced', resizable: true },
    position: { width: 1000, height: 780 },
    actions: {
      setRule: RegrasApp.#onSetRule, topic: RegrasApp.#onTopic,
      toggleMethod: RegrasApp.#onToggleMethod,
      toggleAge: RegrasApp.#onToggleAge,
      setSetting: RegrasApp.#onSetSetting,
      setSystem: RegrasApp.#onSetSystem,
      playStyle: RegrasApp.#onPlayStyle,
      setupOpen: RegrasApp.#onSetupOpen,
      setupNext: RegrasApp.#onSetupNext,
      setupBack: RegrasApp.#onSetupBack,
      setupPreset: RegrasApp.#onSetupPreset,
      setupProfile: RegrasApp.#onSetupProfile,
      setupValue: RegrasApp.#onSetupValue,
      setupFinish: RegrasApp.#onSetupFinish,
      setupSkip: RegrasApp.#onSetupSkip,
      t20nav: onNavigate,
      theme: onTheme
    }
  };

  constructor({ actor = null, setup = false, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = { topic: 'resumo', q: '' };
    /** Rascunho da configuração guiada; null mostra o painel normal. */
    this.setup = setup && game.user?.isGM ? initialDraft(currentSetupValues()) : null;
  }

  async _prepareContext() { return { rules: getTableRules(), gm: !!game.user?.isGM }; }

  async _renderHTML({ rules, gm }) {
    if (this.setup && gm) return toolFrame({ tool: 'regras', extra: 't20tk-rg', actor: false, eyebrow: 'Mestre', title: 'Configuração guiada', subtitle: 'Primeiros passos do T20 Toolkit neste mundo.' }, setupBody(this.setup));
    const auto = currentSetupValues();
    const autoPolicy = key => {
      const o = SETUP_OPTIONS.find(x => x.key === key);
      return policy({ key: o.setting, title: o.title, text: escapeHtml(o.text), source: 'configuração do mundo', value: auto[key], gm, impact: key, action: 'setSetting', options: o.options });
    };
    const methods = Object.entries(ATTRIBUTE_METHODS).map(([id, m]) => `<button type="button" class="t20tk-chip ${rules.methods[id] ? 'is-on' : ''}" data-action="toggleMethod" data-method="${id}" aria-pressed="${!!rules.methods[id]}" title="${escapeHtml(m.source)}" ${gm ? '' : 'disabled'}>${escapeHtml(m.label)}</button>`).join('');
    const AGES = { jda: ['Livro Básico', 'JdA p. 108: Maduro e Velho mudam atributos.'], herois: ['Heróis de Arton', 'p. 288: sete faixas etárias, níveis extras e complicações de idade.'] };
    // A idade do Livro Básico é regra do livro: sempre disponível. Só a de Heróis de Arton depende do mestre.
    const ages = Object.entries(AGES).map(([id, [label, tip]]) => id === 'jda'
      ? `<button type="button" class="t20tk-chip is-on" aria-pressed="true" title="${escapeHtml(tip)} Regra do livro: sempre disponível." disabled>${escapeHtml(label)} (sempre)</button>`
      : `<button type="button" class="t20tk-chip ${rules.ages[id] ? 'is-on' : ''}" data-action="toggleAge" data-age="${id}" aria-pressed="${!!rules.ages[id]}" title="${escapeHtml(tip)}" ${gm ? '' : 'disabled'}>${escapeHtml(label)}</button>`).join('');
    const body = `
      <p class="t20tk-eyebrow">Atributos</p>
      ${ruleRow({ key: 'methods', title: 'Métodos permitidos', source: 'JdA · Heróis de Arton p. 280', text: 'Os jogadores escolhem entre os métodos marcados. Valkaria (7d6 distribuídos) ainda não está no Planejador.', wide: true, control: `<div class="t20tk-chips">${methods}</div>` })}
      ${policy({ key: 'pointBudget', title: 'Pontos da compra', source: 'Pontos Variados, Heróis p. 281', text: '"Pé no chão": 5 · padrão: 10 · épica: 15. Ou digite quantos pontos a mesa quiser. Cada atributo vai até +4 na compra; tudo em +4 custa 42.', value: rules.pointBudget, gm, number: { min: 0 },
        options: [{ value: 5, label: '5 pontos' }, { value: 10, label: '10 pontos', tone: 'on' }, { value: 15, label: '15 pontos' }] })}
      <p class="t20tk-eyebrow">Raças e devoções</p>
      ${policy({ key: 'openRaces', title: 'Raças Abertas', source: 'Heróis p. 281', text: 'Cada modificador de atributo da raça pode ir para qualquer atributo (sem repetir).', value: rules.openRaces, gm, options: ONOFF })}
      ${policy({ key: 'openDevotions', title: 'Devoções Abertas', source: 'Heróis p. 281', value: rules.openDevotions, gm,
        text: '<b>Livro:</b> a raça <i>ou</i> a classe precisa estar na lista do deus. <b>Qualquer raça:</b> a raça deixa de contar; vale a classe (clérigo: qualquer deus). <b>Qualquer classe:</b> a classe deixa de contar; vale a raça (humano: qualquer deus). <b>As duas:</b> qualquer personagem, qualquer deus (é o modo do livro). Em todos os modos, druida e paladino continuam escolhendo da lista da classe, e o usurpador continua sem devoção.',
        options: [{ value: 'off', label: 'Livro', tone: 'off' }, { value: 'race', label: 'Qualquer raça' }, { value: 'class', label: 'Qualquer classe' }, { value: 'both', label: 'As duas', tone: 'on' }] })}
      <p class="t20tk-eyebrow">Criação do personagem</p>
      ${policy({ key: 'complications', title: 'Complicações', source: 'Heróis p. 282', text: 'Na criação, o jogador pode escolher uma complicação (geral ou da classe) e recebe um poder geral extra.', value: rules.complications, gm, options: ONOFF })}
      ${ruleRow({ key: 'ages', title: 'Idade', source: 'JdA p. 108 · Heróis p. 288', text: 'A idade do Livro Básico vale sempre; marque também a de Heróis de Arton se quiser liberá-la. Cada personagem escolhe a sua na criação, antes dos atributos (ou nenhuma).', wide: true, control: `<div class="t20tk-chips">${ages}</div>` })}
      ${policy({ key: 'originsCount', title: 'Origens por personagem', source: 'homebrew', text: 'Quantas origens o personagem escolhe na criação. Cada uma dá seus benefícios e itens. Para mais de três, digite o número.', value: rules.originsCount, gm, number: { min: 1, max: MAX_ORIGINS },
        options: [{ value: 1, label: '1 (livro)', tone: 'on' }, { value: 2, label: '2 origens' }, { value: 3, label: '3 origens' }] })}
      ${policy({ key: 'customOrigins', title: 'Origem própria', source: 'JdA p. 95', text: 'O jogador pode criar a própria origem no Planejador: nome, dois benefícios (perícias, poderes ou um poder único inventado) e itens. Tudo combinado com o mestre.', value: rules.customOrigins, gm, options: ONOFF })}
      ${policy({ key: 'customCreations', title: 'Criações próprias', source: 'homebrew', text: 'Como a origem própria, para o resto: o jogador pode criar a própria raça (nome, modificadores e habilidades), divindade, poderes e itens no Planejador. Tudo combinado com o mestre.', value: rules.customCreations, gm, options: ONOFF })}
      ${policy({ key: 'startLevel', title: 'Nível inicial da campanha', source: 'JdA p. 140, Tabela 3-1', text: 'Em que nível os personagens começam. O dinheiro inicial segue a Tabela 3-1 (1º nível: 4d6; 2º: T$ 300; 5º: T$ 2.000...). A idade pode somar níveis a isso. A criação monta o 1º nível; os outros, o Planejador aplica nível a nível.', value: rules.startLevel, gm,
        options: Array.from({ length: 20 }, (_, i) => i + 1).map(n => ({ value: n, label: n === 1 ? '1º (livro)' : `${n}º`, tone: n === 1 ? 'on' : undefined })) })}
      <p class="t20tk-eyebrow">Progressão</p>
      ${policy({ key: 'distinctions', title: 'Distinções', source: 'Heróis cap. 2', text: 'Os poderes de distinção aparecem como opção ao escolher poderes no Planejador. A admissão é combinada com o mestre.', value: rules.distinctions, gm, options: ONOFF })}
      ${policy({ key: 'oldDistinctions', title: 'Distinções da edição original', source: 'Tormenta20: Distinções', text: 'O compêndio do sistema traz os poderes de distinção da edição anterior ao Jogo do Ano. Quando a versão atual da mesma distinção está nos compêndios do mundo (Heróis, Deuses e outros), o Planejador mostra só ela. Ligado, mostra as <b>duas</b>, para a mesa que prefere as regras antigas. Distinções sem versão atual aparecem sempre.', value: rules.oldDistinctions, gm, options: ONOFF })}
      ${policy({ key: 'extraGains', title: 'Ganhos fora da progressão', source: 'homebrew', text: 'Poderes, perícias ou +1 em atributo dados pela campanha (treino, recompensa, item, bênção). Ficam registrados no Planejador.', value: rules.extraGains, gm,
        options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'gm', label: 'Só o mestre' }, { value: 'all', label: 'Todos', tone: 'on' }] })}
      ${policy({ key: 'retrain', title: 'Retreino', source: 'homebrew', text: 'Voltar num nível já aplicado e trocar um poder escolhido nele por outro (o Planejador troca o item na ficha e avisa se algum poder dependia do antigo). <b>Um por nível:</b> uma troca a cada nível de personagem. <b>Livre:</b> sem limite. O mestre sempre pode trocar quando a regra está ligada.', value: rules.retrain, gm,
        options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'levelUp', label: 'Um por nível' }, { value: 'free', label: 'Livre', tone: 'on' }] })}
      <p class="t20tk-eyebrow">Mesa</p>
      ${policy({ key: 'rerollMode', impact: 'rerollMode', title: 'Rerolar pelo chat', source: 'menu do chat', text: 'Clique direito numa mensagem com rolagem: <b>Rerolar</b> refaz os dados (para poderes como Sortudo) e <b>Inserir resultado</b> (só o mestre) troca pelos valores de dados físicos. Se um ataque de arma vira ou deixa de ser crítico, o dano da mesma mensagem é rolado de novo. A rolagem alterada ganha uma marca com o resultado original riscado, e tudo fica anotado embaixo da mensagem.', value: rules.rerollMode, gm,
        options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'gm', label: 'Só o mestre' }, { value: 'own', label: 'Cada um nas suas', tone: 'on' }] })}
      ${policy({ key: 'damageUndo', impact: 'damageUndo', title: 'Dano, cura e mana com Desfazer', source: 'chat', text: 'Quando PV ou PM de uma ficha mudam (botões do chat, barra do token, ficha), sai um cartão curto com antes, depois e o botão <b>Desfazer</b>; depois de desfeito, <b>Refazer</b> aplica de novo. Ameaças sem jogador: só o mestre vê. Se os cartões de dano do próprio sistema estiverem ligados, desligue um dos dois para não repetir.', value: rules.damageUndo, gm, options: ONOFF })}
      ${policy({ key: 'usePreview', impact: 'usePreview', title: 'Prévia na janela de uso', source: 'janela de uso', text: 'A janela de usar arma, magia ou poder mostra o ataque e o dano (mínimo–máximo, e no crítico) com os aprimoramentos e bônus marcados.', value: rules.usePreview, gm, options: ONOFF })}
      ${policy({ key: 'autoFlank', impact: 'autoFlank', title: 'Flanquear pelo mapa', source: 'JdA p. 239', text: 'Armas corpo a corpo ganham na janela de ataque a linha <b>Flanqueando</b> (+2 no ataque). Ela já vem marcada quando um aliado de pé está do lado oposto do alvo, alcançando-o; criaturas grandes contam de cada quadrado. Desarmado só flanqueia com Briga ou Estilo Desarmado. O Ataque Furtivo também passa a contar o flanco. Sem grade quadrada, marque à mão.', value: rules.autoFlank, gm, options: ONOFF })}
      ${policy({ key: 'maneuver', impact: 'maneuver', title: 'Manobra na janela de ataque', source: 'JdA p. 234 e Tabela 1-21', text: 'Armas corpo a corpo ganham a linha <b>Manobra</b>, que soma o modificador de tamanho no ataque (Minúsculo −5, Pequeno −2, Grande +2, Enorme +5, Colossal +10). O teste é oposto e o dano rolado não se aplica. O botão <b>Pedir manobra</b> (agarrar, derrubar, empurrar...) troca o ataque por um cartão de Luta contra Luta, com tamanho, poderes (Derrubar Aprimorado...) e arma (Equilibrada, chicote...), e o mestre aplica caído ou agarrado por ali.', value: rules.maneuver, gm, options: ONOFF })}
      ${policy({ key: 'damageExtremes', impact: 'damageExtremes', title: 'Dano máximo e mínimo', source: 'janela de uso', text: 'Armas, magias e poderes com dano ganham as linhas <b>Dano máximo</b> e <b>Dano mínimo</b> (uma de cada vez). O próprio sistema rola o dano no valor escolhido.', value: rules.damageExtremes, gm, options: ONOFF })}
      ${policy({ key: 'takeChoice', impact: 'takeChoice', title: 'Escolher 0, 10 ou 20', source: 'JdA p. 221', text: 'A janela de teste de perícia (aberta com a configuração de uso do sistema) ganha o seletor <b>Escolher</b>. Depois da rolagem, o d20 vira o valor escolhido, sem crítico nem falha; Escolher 0 deixa só o bônus. O cartão anota a escolha.', value: rules.takeChoice, gm, options: ONOFF })}
      ${policy({ key: 'rangeRuler', impact: 'rangeRuler', title: 'Régua de alcance', source: 'régua de medir', text: 'A régua de medir conta cada quadrado na diagonal como 1,5 m, para conferir alcance. O movimento dos tokens continua com a regra de diagonal da cena.', value: rules.rangeRuler, gm, options: ONOFF })}
      ${policy({ key: 'areaResize', impact: 'areaResize', title: 'Área ajustável', source: 'molde de área', text: 'Ao posicionar a área de uma magia ou poder pelo cartão do chat, <b>Alt + roda do mouse</b> aumenta ou diminui o molde, um quadrado (1,5 m) por vez, para aprimoramentos que aumentam a área. A roda sem Alt continua girando o molde, como no sistema.', value: rules.areaResize, gm, options: ONOFF })}
      ${policy({ key: 'testPopup', impact: 'testPopup', title: 'Teste na tela do jogador', source: 'Grupo, pedido de teste', text: 'Quando o mestre pede um teste pela janela Grupo, cada jogador dono de um dos personagens recebe uma janela pequena com o botão <b>Rolar</b>. Vale também para os testes que o mestre faz por um personagem de jogador em Bases, Negócios e Domínios (se o jogador não rolar em 3 minutos, o mestre rola). O cartão no chat mostra quem já rolou e quem passou, e o mestre pode <b>Lembrar quem falta</b>. Desligado, fica só o cartão no chat.', value: rules.testPopup, gm, options: ONOFF })}
      ${policy({ key: 'actionCounter', title: 'Contador de ações por turno', source: 'JdA p. 233', text: 'Na ordem de iniciativa, quem está agindo ganha os marcadores <b>Padrão</b> e <b>Movimento</b>. O primeiro ataque com arma e as magias marcam sozinhos; o resto é um clique, que também desfaz. As setas trocam a padrão por outra de movimento e o <b>+</b> dá uma ação extra. Passar do limite só avisa, nunca bloqueia. Os marcadores voltam sozinhos no turno seguinte.', value: rules.actionCounter, gm, options: ONOFF })}
      ${policy({ key: 'halfCostFix', impact: 'halfCostFix', title: 'Metade do custo em PM', source: 'Alta Arcana, Artista Completo', text: 'O sistema mostra a metade do custo no cartão, mas gasta o custo cheio. Com isto ligado, o Toolkit devolve a diferença logo depois do uso (o custo nunca fica abaixo de 1 PM) e avisa no chat.', value: rules.halfCostFix, gm, options: ONOFF })}
      ${policy({ key: 'pmDiscount', title: 'Reduções de PM', source: 'JdA p. 226', text: 'Harmonizada, madeira Tollon, Veloz e outros descontos não se somam: a janela de uso aplica só o <b>maior</b>, e a habilidade nunca custa menos de <b>1 PM</b>. Sem a janela, a diferença é cobrada depois, com aviso no chat.', value: rules.pmDiscount, gm, options: ONOFF })}
      ${policy({ key: 'castChecks', title: 'Conjurar em dificuldade', source: 'JdA p. 170 e 171', text: 'Quem lança uma magia <b>caído</b> (Vontade, CD 15 + PM) ou <b>agarrado</b> (CD 20 + PM), ou uma magia arcana de <b>armadura</b> (Misticismo com a penalidade, CD 20 + PM), recebe um cartão com o teste. Se falhar, a magia se perde e os PM são gastos. Bardo de armadura leve, Magia Discreta e magias de raça ou poder não pedem o teste de armadura.', value: rules.castChecks, gm, options: ONOFF })}
      ${policy({ key: 'ritualHalf', title: 'Celebrar Ritual pela metade dos PM', source: 'Tormenta20 1ª edição, p. 130', text: 'Regra da edição anterior ao Jogo do Ano. A magia lançada com <b>Celebrar Ritual</b> custa T$ 10 por PM do custo total e só <b>metade dos PM</b>. Desligado, vale o Jogo do Ano (p. 131): T$ 10 por PM e o custo cheio. Nos dois casos a execução vira 1 hora e o limite de PM dobra.', value: rules.ritualHalf, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Devoção</p>
      ${policy({ key: 'devoteeOmens', title: 'Aharadak e Nimb no início do combate', source: 'JdA cap. 1, Obrigações & Restrições', text: 'Na primeira rodada, o Toolkit rola 1d6 para cada personagem devoto. <b>Aharadak</b>: ímpar deixa fascinado na primeira rodada. <b>Nimb</b>: 1 deixa confuso. Vale mesmo para quem é imune.', value: rules.devoteeOmens, gm, options: ONOFF })}
      ${policy({ key: 'playMinorGod', title: 'Jogar como deus menor', source: 'Deuses de Arton p. 233', text: 'Personagens podem ascender a <b>deus menor</b>, ou guardar um. A aba <b>Trabalho</b> da Fabricação ganha as buscas de status divino e de dádivas e o desafio divino de cada tempo entre aventuras. As dádivas numéricas entram na ficha.', value: rules.playMinorGod, gm, options: ONOFF })}
      ${policy({ key: 'rivalSpells', title: 'Magia de deus rival', source: 'Deuses de Arton p. 64', text: 'Quando um devoto lança uma magia com o nome de <b>outro deus</b>, o mestre recebe um aviso com o botão que pede Religião CD 20. Quem falha sofre −2 no próximo teste de perícia.', value: rules.rivalSpells, gm, options: ONOFF })}
      ${policy({ key: 'kallyHalf', title: 'Oferenda a Kallyadranoch pela metade', source: 'Tormenta20 1ª edição', text: 'Regra da edição anterior ao Jogo do Ano. Ao subir de nível, o devoto de Kallyadranoch oferece <b>metade</b> da diferença do dinheiro inicial entre os níveis. Desligado, vale o Jogo do Ano: <b>20%</b>. Nos dois casos sai um cartão com o valor e o botão que cobra da ficha.', value: rules.kallyHalf, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Perigos e tempo entre aventuras</p>
      ${policy({ key: 'hungerWeak', title: 'Fome e sede enfraquecem', source: 'Tormenta20 1ª edição, p. 303', text: 'Regra da edição anterior ao Jogo do Ano. Quem falha nos testes de fome e sede fica <b>fraco</b> e depois <b>debilitado</b>. Desligado, vale o Jogo do Ano (p. 319): fatigado e depois exausto. Nos dois casos a terceira falha deixa inconsciente e a quarta é letal.', value: rules.hungerWeak, gm, options: ONOFF })}
      ${policy({ key: 'lifestyleCharisma', title: 'Custo de vida muda o Carisma', source: 'Tormenta20 1ª edição, p. 263', text: 'Regra da edição anterior ao Jogo do Ano. O custo mensal pago na aba <b>Trabalho</b> muda as perícias de Carisma por um mês: pobre <b>−2</b>, rico <b>+1</b>, luxuoso <b>+2</b>. Desligado, vale o Jogo do Ano (p. 277): o custo só define a condição de descanso.', value: rules.lifestyleCharisma, gm, options: ONOFF })}
      ${policy({ key: 'oldSkillUses', title: 'Rastrear e interrogar como antes', source: 'Tormenta20 1ª edição, p. 120 e 123', text: 'Regra da edição anterior ao Jogo do Ano, nos botões Interrogar e Rastrear da aba <b>Trabalho</b>. Rastrear: CD <b>10, 15 ou 20</b> pelo solo, com ajuste por tamanho e −1 a cada três criaturas. Interrogar: quatro níveis de informação com preço próprio, e pagar o <b>dobro</b> dá +2. Desligado, vale o Jogo do Ano (p. 119 e 123).', value: rules.oldSkillUses, gm, options: ONOFF })}
      ${policy({ key: 'keepTraining', title: 'Treinamento vale entre os níveis', source: 'JdA p. 277', text: 'O livro deixa o mestre manter os benefícios de treinamento quando o personagem sobe de nível. Com isto, eles <b>não saem</b> da ficha. Desligado, o benefício sai ao subir, porque o nível novo já o dá.', value: rules.keepTraining, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Itens</p>
      ${policy({ key: 'fastCraft', title: 'Fabricação acelerada', source: 'Tormenta20 1ª edição, p. 121', text: 'Regra da edição anterior ao Jogo do Ano. Na Fabricação e na Forja, o personagem pode sofrer <b>−5 no teste</b> para fazer o item em uma categoria de tempo menor: um dia vira uma hora, uma semana vira um dia e um mês vira uma semana. Soma com as outras penalidades (duas unidades, sem instrumentos). Pratos já levam uma hora e não mudam.', value: rules.fastCraft, gm, options: ONOFF })}
      ${policy({ key: 'magicLimit', title: 'Limite de três itens mágicos', source: 'Tormenta20 1ª edição, p. 319', text: 'Regra da edição anterior ao Jogo do Ano. Fora as armas, um personagem usa até <b>três itens mágicos</b> entre armaduras, escudos e acessórios; o quarto não tem efeito. O Toolkit avisa quem equipa além do limite, sem impedir. Desligado, vale o Jogo do Ano (p. 333): os itens mágicos só contam no limite normal de itens vestidos.', value: rules.magicLimit, gm, options: ONOFF })}
      ${policy({ key: 'itemDC', title: 'CD fixa de itens mágicos', source: 'Tormenta20 1ª edição, p. 319', text: 'Regra da edição anterior ao Jogo do Ano. A CD de resistência contra um item mágico vem da categoria dele, e não de quem usa: 20 para menor, 25 para médio e 30 para maior. Vale nos cartões de resistência do Toolkit. A categoria sai do número de encantos (um, dois, três ou mais) ou, sem encantos, do preço.', value: rules.itemDC, gm, options: ONOFF })}
      ${policy({ key: 'itemStack', title: 'Itens não somam entre si', source: 'JdA p. 226', text: 'O sistema soma a RD, os bônus de resistência e de perícia de todos os itens em uso. O livro manda usar só o <b>melhor item</b> em cada bônus. Na Defesa, armadura e escudo somam com <b>um</b> outro item. Poderes e magias continuam somando com os itens. A conta aparece já na ficha; nada é gravado.', value: rules.itemStack, gm, options: ONOFF })}
      ${policy({ key: 'polishedRound', title: 'Polida só na primeira rodada', source: 'JdA p. 166', text: 'A melhoria Polida dá +5 na Defesa apenas na primeira rodada de combate, mas o sistema deixa o bônus sempre ligado. Com isto, o Toolkit liga o efeito na rodada 1 e desliga nas outras e fora de combate. Em ambiente escuro, desligue o efeito à mão.', value: rules.polishedRound, gm, options: ONOFF })}
      ${policy({ key: 'upgradePrice', title: 'Preço das melhorias e encantos', source: 'JdA p. 164–167 e 334', text: 'Na aba de melhorias do item, trocar uma melhoria, o material especial ou um encanto refaz o preço: preço base + T$ 300 / 3.000 / 9.000 / 18.000 pelas melhorias, o material e T$ 18.000 / 36.000 / 72.000 pelos encantos. O preço base fica guardado no item e pode ser corrigido lá. A aba ganha um quadro com a conta, a CD extra de fabricação e os PM sacrificados.', value: rules.upgradePrice, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Combate avançado</p>
      ${policy({ key: 'critEffects', title: 'Efeitos críticos', source: 'Heróis p. 298', text: 'Acerto crítico de arma ganha um efeito extra, sorteado pelo tipo de dano e pela parte do corpo atingida. O cartão mostra o efeito e o mestre aplica.', value: rules.critEffects, gm, options: ONOFF })}
      ${policy({ key: 'aimedAttacks', title: 'Ataques mirados', source: 'Heróis p. 297', text: 'A janela do ataque ganha a linha <b>Mirar</b>: −5 para uma parte do corpo ou −10 para a cabeça, com o efeito da tabela se acertar.', value: rules.aimedAttacks, gm, options: ONOFF })}
      ${policy({ key: 'fumbles', title: 'Falhas críticas', source: 'Heróis p. 300', text: 'Um 1 natural no ataque rola na tabela de falhas críticas (d%), e o cartão traz o botão que aplica o efeito. <b>Primeiro ataque:</b> só o primeiro da rodada conta, para não punir quem ataca várias vezes.', value: rules.fumbles, gm,
        options: [{ value: 'off', label: 'Desligada', tone: 'off' }, { value: 'first', label: 'Primeiro ataque', tone: 'on' }, { value: 'all', label: 'Todos', tone: 'on' }] })}
      ${policy({ key: 'opportunity', title: 'Ataques de oportunidade', source: 'Heróis p. 296', text: 'Em combate, com cena de grade quadrada, quem ataca à distância, se levanta, lança uma magia, usa um item complexo ou sai de um quadrado ameaçado provoca um ataque corpo a corpo de cada inimigo ao alcance. O chat avisa e conta os usos da rodada: um para personagens e de um a quatro para ameaças, pelo ND.', value: rules.opportunity, gm, options: ONOFF })}
      ${policy({ key: 'positioning', title: 'Posicionamento', source: 'Heróis p. 304', text: 'Cada combatente tem uma <b>fronte</b>, que acompanha o movimento; no fim do turno, um cartão deixa escolher outra. Em cena de grade quadrada, a Defesa do cartão de ataque muda sozinha: o <b>escudo</b> só cobre a fronte e o flanco da mão dele, e quem é atacado pela <b>retaguarda</b>, ou pelo flanco aberto com uma parede do outro lado, fica vulnerável (−2). Erguer o escudo cobre mais um lado até o próximo turno.', value: rules.positioning, gm, options: ONOFF })}
      ${policy({ key: 'coverReflex', title: 'Cobertura leve e efeitos', source: 'Heróis p. 297', text: 'A cobertura leve do botão do <b>Painel do Mestre</b> (+5 na Defesa) também dá <b>+5 em Reflexos</b> contra efeitos vindos do outro lado dela.', value: rules.coverReflex, gm, options: ONOFF })}
      ${policy({ key: 'climbCreatures', title: 'Escalando criaturas', source: 'Heróis p. 300', text: 'Contra criaturas Grandes ou maiores e duas categorias acima, a janela de ataque ganha o botão <b>Escalar</b>: Acrobacia ou Atletismo contra Reflexos, com 1, 2 ou 4 avanços. Na cabeça, ela conta como desprevenida e você recebe +2 na margem e +1 no multiplicador; a cada turno, um teste para se manter. Perder por 5 derruba.', value: rules.climbCreatures, gm, options: ONOFF })}
      ${policy({ key: 'zones', title: 'Zonas de distância', source: 'Dragão Brasil 213 p. 66', text: 'Para jogar sem contar metros: a distância vira zona e o deslocamento vira velocidade em zonas. Abre a ferramenta Zonas de distância no Painel do Mestre, que lê os tokens marcados. Não muda o alcance do sistema.', value: rules.zones, gm, options: ONOFF })}
      ${policy({ key: 'battleLone', title: 'Batalha: Lobos Solitários', source: 'Guerra Artoniana p. 375', text: 'Nas batalhas do Painel do Mestre, cada herói pode ficar numa posição diferente. Cada posição ocupada sorteia o seu evento, e os bônus para o general somam.', value: rules.battleLone, gm, options: ONOFF })}
      ${policy({ key: 'battleAverage', title: 'Batalha: Dano Médio', source: 'Guerra Artoniana p. 375', text: 'Abre a ferramenta Dano médio no Painel do Mestre: mostra o dano fixo de cada arma dos marcados, normal e crítico, para não rolar dano na batalha.', value: rules.battleAverage, gm, options: ONOFF })}
      ${policy({ key: 'moreAgile', title: 'Mais armas ágeis', source: 'Heróis p. 304', text: 'Azagaia, bordão e lança nas fichas viram <b>ágeis</b>. Quem tem Acuidade com Arma e mais Destreza que Força passa a atacar e causar dano com Destreza com o bordão e a lança. Desligar devolve as armas como eram.', value: rules.moreAgile, gm, options: ONOFF })}
      ${policy({ key: 'altDeath', title: 'Morte alternativa', source: 'Heróis p. 300', text: 'Personagens não têm PV negativos. A 0 PV ficam inconscientes e moribundos, e fazem Constituição (CD 10, +2 por queda e por teste na cena) no início do turno e ao sofrer dano. Falhar por 5 dá uma lesão, e por 10 mata. Cura, na mesma CD, estabiliza.', value: rules.altDeath, gm, options: ONOFF })}
      ${policy({ key: 'injuries', title: 'Lesões ao cair', source: 'Heróis p. 301 e 304', text: '<b>Lesão:</b> cair a 0 PV dá −2 em testes de perícia (cumulativo), e cada noite de sono recupera uma, ou duas com cuidados prolongados. <b>Permanente:</b> −1 num atributo sorteado. Com a Morte alternativa, vale na falha por 5 ou mais.', value: rules.injuries, gm,
        options: [{ value: 'off', label: 'Desligada', tone: 'off' }, { value: 'lesao', label: 'Lesão', tone: 'on' }, { value: 'permanente', label: 'Permanente', tone: 'on' }] })}
      ${policy({ key: 'defyDeath', title: 'Desafiando a Morte', source: 'Heróis p. 297', text: 'Personagens não morrem: ficam fora da cena. No início do combate, cada jogador pode desafiar a morte: +2 no limite de PM e 2d6 PM temporários por patamar até o fim da cena, e aí a morte vale.', value: rules.defyDeath, gm, options: ONOFF })}
      ${policy({ key: 'threatDeath', title: 'Ameaças e morte', source: 'Ameaças de Arton p. 375', text: 'Ameaças com 0 PV ou menos não sangram. No fim do combate, lacaios caídos morrem e solos e especiais têm 50% de chance de estar vivos. O mestre recebe a lista.', value: rules.threatDeath, gm, options: ONOFF })}
      ${systemPolicy({ key: 'progressiveDefense', title: 'Defesa Épica', source: 'Heróis p. 297 · opção do sistema', text: 'O sistema Tormenta20 já faz esta regra, mas não mostra a opção. O Foundry pede para recarregar.', gm, options: ONOFF })}
      ${systemPolicy({ key: 'lightFinesseWeapons', title: 'Armas leves e ágeis', source: 'Heróis p. 296 · opção do sistema', text: 'O sistema Tormenta20 já faz esta regra, mas não mostra a opção.', gm, options: ONOFF })}
      ${systemPolicy({ key: 'lancinatingVersion', title: 'Lancinante', source: 'Heróis p. 304 · opção do sistema', text: 'Versão do encanto Lancinante que o sistema usa.', gm, options: [{ value: 'default', label: 'Livro Básico', tone: 'off' }, { value: 'revised', label: 'Revisado', tone: 'on' }] })}
      <p class="t20tk-bz-note">O capítulo também traz regras que a mesa resolve sem automação: ações rápidas, movimento intercalado e saque rápido limitado.</p>
      <p class="t20tk-eyebrow">Campanha avançada</p>
      ${policy({ key: 'groupRoles', title: 'Papéis no grupo', source: 'Heróis p. 294', text: 'Cada jogador assume uma tarefa da mesa (advogado, cartógrafo, tesoureiro...) e o personagem recebe um bônus pequeno. A escolha fica na janela <b>Grupo</b>.', value: rules.groupRoles, gm, options: ONOFF })}
      ${policy({ key: 'heroicGoals', title: 'Objetivos heroicos', source: 'Heróis p. 292', text: 'O personagem tem um grande objetivo: benefício numa cena por aventura que o aproxima dele e uma condição quando se afasta. Fica na janela <b>Grupo</b>.', value: rules.heroicGoals, gm, options: ONOFF })}
      ${policy({ key: 'overcome', title: 'Superação de complicação', source: 'Heróis p. 287', text: 'A partir do 11º nível, um treinamento de T$ 100 por nível supera uma complicação: ela sai da conta e o poder que ela deu fica. Fica na Fabricação, em Trabalho.', value: rules.overcome, gm, options: ONOFF })}
      ${policy({ key: 'advancedCooking', title: 'Culinária avançada', source: 'Heróis p. 305', text: 'Na Fabricação, cada prato especial tem custo de ingredientes e CD próprios (15 a 30), e uma receita serve até cinco pessoas. O <b>Tempero especial</b> soma +5 na CD e T$ 100 e melhora o prato. Desligada, vale o Livro Básico: CD 15 e um terço do preço.', value: rules.advancedCooking, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Dragão Brasil</p>
      ${policy({ key: 'simpleInitiative', title: 'Iniciativa simplificada', source: 'Dragão Brasil 213 p. 68', text: 'Ninguém rola: quem entra no combate já recebe o bônus de Iniciativa +3 por ponto de Destreza. No empate, personagem age antes de criatura, e entre personagens decide um d20.', value: rules.simpleInitiative, gm, options: ONOFF })}
      ${policy({ key: 'costlySuccess', title: 'Sucesso custoso', source: 'Dragão Brasil 213 p. 68', text: 'Quem falha por 5 ou menos pode pagar PM para ter sucesso, com um preço na história. O mestre oferece pelo menu da mensagem do teste, uma vez por cena para cada personagem.', value: rules.costlySuccess, gm,
        options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'flat', label: '3 PM', tone: 'on' }, { value: 'tier', label: '3 PM, +1 por patamar', tone: 'on' }] })}
      ${policy({ key: 'heroPoints', title: 'Pontos heroicos', source: 'Dragão Brasil 214 p. 42', text: 'Cada personagem começa a sessão com 1 ponto e ganha outros com 20 natural, motivação e inspiração. Gasta para somar +1d6, rolar de novo, se proteger ou se recuperar. Ficam na janela <b>Grupo</b> e no menu do teste.', value: rules.heroPoints, gm, options: ONOFF })}
      ${policy({ key: 'bonds', title: 'Vínculos', source: 'Dragão Brasil 215 p. 56', text: 'Até cinco vínculos com NPCs ou grupos, de intensidade 1 a 5. Por 2 PM, um vínculo soma a intensidade num teste ligado a ele. Ficam na janela <b>Grupo</b> e no menu do teste.', value: rules.bonds, gm, options: ONOFF })}
      ${policy({ key: 'dbConditions', title: 'Condições da Dragão Brasil', source: 'Dragão Brasil 219 p. 60', text: 'Vinte e uma condições novas (molhado, congelado, eletrificado, intrépido, veloz...) no menu do token, com as reações entre elas. O Foundry pede para recarregar.', value: rules.dbConditions, gm, options: ONOFF })}
      ${policy({ key: 'reputation', title: 'Reputação', source: 'Dragão Brasil 226 p. 52', text: 'Valor do grupo com cada organização ou personalidade importante, com categoria e atitude inicial. O mestre registra ganhos e perdas na janela <b>Grupo</b>.', value: rules.reputation, gm, options: ONOFF })}
      ${policy({ key: 'indole', title: 'Índole', source: 'Dragão Brasil 193 p. 34', text: 'Sete visões de mundo (Akzath, Bravura, Honra, Instinto, Lamento, Liberdade e Teimosia), cada uma com virtudes, violações e um tabu. Os pontos somam +1d6 num teste, recuperam 1d4 PM ou pagam a demonstração especial. A escolha é de cada jogador, na janela <b>Grupo</b>.', value: rules.indole, gm, options: ONOFF })}
      ${policy({ key: 'alignment', title: 'Alinhamento por atitudes', source: 'Dragão Brasil 165 p. 41', text: 'O mestre anota atitudes leais, caóticas, bondosas e malignas de cada personagem, e o alinhamento anda numa escala. Abre a ferramenta no Painel do Mestre.', value: rules.alignment, gm, options: ONOFF })}
      ${policy({ key: 'epitaph', title: 'Epitáfio', source: 'Dragão Brasil 174 p. 40', text: 'Em combate, o personagem que morreria age mais um turno e cai morto no fim dele.', value: rules.epitaph, gm, options: ONOFF })}
      ${policy({ key: 'roleplayPM', title: 'PM por interpretação', source: 'Dragão Brasil 164 p. 24', text: 'O mestre premia uma boa cena com 1 PM temporário, que dura até o fim do próximo turno. O botão fica na janela <b>Grupo</b>.', value: rules.roleplayPM, gm, options: ONOFF })}
      ${policy({ key: 'milestones', title: 'Avanço por marcos', source: 'Tormenta20 JdA, p. 326', text: 'O grupo sobe de nível quando o mestre diz que alcançou um marco, pela ferramenta Marco alcançado do Painel do Mestre. Os encontros deixam de dar XP.', value: rules.milestones, gm, options: ONOFF })}
      ${policy({ key: 'moments', title: 'Avisos grandes e subida de nível', source: 'T20 Toolkit', text: 'Quando alguém sobe de nível, chega a um novo patamar, cai a 0 PV ou o domínio tem uma vitória total, um aviso aparece na tela e fecha ao clicar. Quando a XP chega, quem joga recebe no chat o plano do próximo nível e o mestre vê quem já subiu.', value: rules.moments, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Jornadas Heroicas</p>
      ${policy({ key: 'epoch', title: 'Época da campanha', source: 'Guerra Artoniana p. 11, A Libertação de Valkaria p. 11', text: 'Troca os deuses maiores do Planejador. Na Guerra Artoniana, Keenn, Ragnar e Tauron no lugar de Aharadak, Arsenal e Thwor. Na Libertação, também Glórienn, só para elfos, no lugar de Kallyadranoch. Os poderes concedidos deles precisam de um compêndio que os tenha.', value: rules.epoch, gm,
        options: [{ value: 'atual', label: 'Atual', tone: 'off' }, { value: 'guerra', label: 'Guerra Artoniana', tone: 'on' }, { value: 'libertacao', label: 'Libertação de Valkaria', tone: 'on' }] })}
      ${policy({ key: 'groupUnity', title: 'Grupo unido', source: 'Fim dos Tempos, Arco 1 p. 60', text: 'Com nome, ajudar entre membros vale +1 a mais (lembrete). Com líder, o grupo divide +1 em Iniciativa por membro. Na base, todos podem usar os PM dela: a média do grupo, que volta 1 por dia. Fica na janela <b>Grupo</b>.', value: rules.groupUnity, gm, options: ONOFF })}
      ${policy({ key: 'cityActivities', title: 'Atividades na cidade', source: 'Fim dos Tempos, Arco 2 p. 76', text: 'Mais de sessenta atividades de 8 horas, por T$ 50 a 150, cada uma com um bônus até o fim da aventura. Uma por dia. Fica na Fabricação, em Trabalho.', value: rules.cityActivities, gm, options: ONOFF })}
      <p class="t20tk-eyebrow">Dinheiro</p>
      ${policy({ key: 'realChange', title: 'Troco realista', source: 'economia de Arton', text: 'O dia a dia é em prata. Abaixo do limiar de ouro, a Loja, a Fabricação e a Forja pagam com prata e cobre, e o ouro só entra se faltar prata; o troco volta em prata e cobre. A partir do limiar, paga-se com ouro primeiro e o troco pode vir em ouro. O valor é o mesmo; só mudam as moedas que trocam de mão, e o cartão do chat mostra as moedas entregues e o troco. Desligado, paga do cobre ao ouro e devolve em prata e cobre.', value: rules.realChange, gm, options: ONOFF })}
      ${policy({ key: 'goldThreshold', title: 'Limiar do ouro', source: 'troco realista', text: 'A partir de que valor um negócio usa tibares de ouro.', value: rules.goldThreshold, gm,
        options: [{ value: 100, label: 'T$ 100' }, { value: 500, label: 'T$ 500' }, { value: 1000, label: 'T$ 1.000', tone: 'on' }, { value: 5000, label: 'T$ 5.000' }] })}
      ${policy({ key: 'moneyMonitor', title: 'Monitor de dinheiro', source: 'chat do mestre', text: 'Quando as moedas de uma ficha mudam, o mestre recebe um cartão sussurrado com antes, mudança e agora. Mudanças seguidas viram um cartão só. A Loja, a Fabricação e a Forja já mostram o próprio cartão e não repetem o aviso. <b>Jogadores:</b> só o que os jogadores mudam. <b>Tudo:</b> também o que o mestre e as macros mudam.', value: rules.moneyMonitor, gm,
        options: [{ value: 'off', label: 'Desligado', tone: 'off' }, { value: 'players', label: 'Jogadores' }, { value: 'all', label: 'Tudo', tone: 'on' }] })}
      <p class="t20tk-eyebrow">Automações</p>
      ${autoPolicy('powerAutomation')}
      ${autoPolicy('directUse')}
      ${autoPolicy('grimorioGuard')}
      ${autoPolicy('grimorioPerda')}`;
    return toolFrame({ tool: 'regras', extra: 't20tk-rg t20tk-rx', actor: false, eyebrow: 'Mestre', title: 'Regras da mesa', subtitle: gm ? 'Ligue o que a sua mesa usa. A mudança vale na hora para todos.' : 'O que vale nesta mesa. Só o mestre altera.' }, this.#layout(body, gm));
  }

  /** Assuntos à esquerda e as regras do assunto aberto à direita. O corpo vem em grupos, cada um com o título na frente. */
  #layout(body, gm) {
    const groups = new Map(body.split('<p class="t20tk-eyebrow">').slice(1).map(x => { const at = x.indexOf('</p>'); return [x.slice(0, at), x.slice(at + 4).trim()]; }));
    const count = html => (html.match(/t20tk-rx-rule is-on/g) ?? []).length;
    const topic = ([id, label, icon, about, names]) => ({ id, label, icon, about, names, on: names.reduce((n, x) => n + count(groups.get(x) ?? ''), 0) });
    const topics = TOPICS.map(topic), total = topics.reduce((n, x) => n + x.on, 0), tab = this.ui.topic;
    const nav = [{ id: 'resumo', label: 'Começar por aqui', icon: 'star', on: 0 }, ...topics].map(x => `<button type="button" data-action="topic" data-topic="${x.id}" aria-pressed="${tab === x.id}">${ico(x.icon)}<span>${escapeHtml(x.label)}</span>${x.on ? `<em data-tooltip="Regras ligadas">${x.on}</em>` : ''}</button>`).join('');
    const styles = Object.entries(PLAY_STYLES).map(([id, s]) => `<button type="button" class="t20tk-rx-style" data-action="playStyle" data-style="${id}" ${gm ? '' : 'disabled'}>${ico(STYLE_ICON[id] ?? 'star')}<b>${escapeHtml(s.label)}</b><span>${escapeHtml(s.text)}</span></button>`).join('');
    const start = `<div class="t20tk-rx-topic" data-topic="resumo">
      <p class="t20tk-rx-lead"><b>${total === 1 ? '1 regra ligada' : `${total} regras ligadas`} neste mundo.</b> Quem não sabe por onde começar pode responder a três perguntas ou escolher um estilo de jogo.</p>
      ${gm ? `<button type="button" class="t20tk-rx-guide" data-action="setupOpen">${ico('sliders')}<span><b>Configuração guiada</b><small>Três passos: como os personagens nascem, quais ferramentas ficam ligadas e o resumo.</small></span>${ico('right')}</button>` : ''}
      <h3 class="t20tk-rx-head">Estilos de jogo <small>Heróis de Arton p. 328</small></h3><div class="t20tk-rx-styles">${styles}</div>
      <p class="t20tk-bz-note">Um estilo liga de uma vez as regras que o livro sugere. O que já estava ligado continua. Tática e Velha Guarda deixam o combate mais detalhado; Épica dá mais poder aos heróis.</p>
      <h3 class="t20tk-rx-head">Por assunto</h3><div class="t20tk-rx-topics">${topics.map(x => `<button type="button" data-action="topic" data-topic="${x.id}">${ico(x.icon)}<span><b>${escapeHtml(x.label)}</b><small>${escapeHtml(x.about)}</small></span>${x.on ? `<em>${x.on} ${x.on === 1 ? 'ligada' : 'ligadas'}</em>` : ''}</button>`).join('')}</div>
      <p class="t20tk-bz-note">Personagens já criados não mudam quando uma regra muda.</p></div>`;
    const pages = topics.map(x => `<div class="t20tk-rx-topic" data-topic="${x.id}"><p class="t20tk-rx-lead" data-rx-plain><b>${escapeHtml(x.label)}.</b> ${escapeHtml(x.about)}</p>${x.names.map(n => `<div class="t20tk-rx-group">${x.names.length > 1 ? `<h3 class="t20tk-rx-head">${escapeHtml(n)}</h3>` : ''}<div class="t20tk-rx-list">${groups.get(n) ?? ''}</div></div>`).join('')}</div>`).join('');
    return `<div class="t20tk-rx-split"><nav class="t20tk-rx-nav" aria-label="Assuntos"><label class="t20tk-rx-find">${ico('search')}<input type="search" name="busca" value="${escapeHtml(this.ui.q)}" placeholder="Procurar regra" aria-label="Procurar regra"></label>${nav}</nav>
      <div class="t20tk-rx-body">${start}${pages}<p class="t20tk-bz-empty" data-rx-none hidden>Nenhuma regra com esse nome.</p></div></div>`;
  }

  /** Mostra o assunto aberto ou, com busca, toda regra que combina. */
  #filter() {
    const root = this.element?.querySelector('.t20tk-rx-body');
    if (!root) return;
    const words = fold(this.ui.q).split(/\s+/).filter(Boolean);
    let found = 0;
    for (const rule of root.querySelectorAll('.t20tk-rx-rule')) { const ok = words.every(w => rule.dataset.find.includes(w)); rule.hidden = !ok; if (ok) found += 1; }
    for (const g of root.querySelectorAll('.t20tk-rx-group')) g.hidden = !g.querySelector('.t20tk-rx-rule:not([hidden])');
    for (const p of root.querySelectorAll('[data-rx-plain]')) p.hidden = words.length > 0;
    for (const x of root.querySelectorAll('.t20tk-rx-topic')) x.hidden = words.length ? !x.querySelector('.t20tk-rx-rule:not([hidden])') : x.dataset.topic !== this.ui.topic;
    root.querySelector('[data-rx-none]').hidden = !words.length || found > 0;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    this.#filter();
    this.element.querySelector('[name="busca"]')?.addEventListener('input', ev => { this.ui.q = ev.target.value; this.#filter(); });
    for (const pick of this.element.querySelectorAll('[data-rulepick]')) pick.addEventListener('change', () => this.#save({ [pick.dataset.rulepick]: Number(pick.value) }));
    for (const input of this.element.querySelectorAll('[data-rulenum]')) {
      input.addEventListener('change', () => {
        // Campo vazio não muda a regra: volta o valor atual.
        if (input.value.trim() === '' || !Number.isFinite(input.valueAsNumber)) { this.render(); return; }
        this.#save({ [input.dataset.rulenum]: input.valueAsNumber });
      });
    }
  }

  async #save(patch) {
    if (!game.user?.isGM) return;
    await setTableRules(patch);
    this.render();
    for (const app of foundry.applications.instances.values()) if (app !== this && app.rendered && app.constructor?.name === 'PlannerApp') app.render();
  }

  static #onTopic(event, target) {
    Object.assign(this.ui, { topic: target.dataset.topic, q: '' });
    const body = this.element.querySelector('.t20tk-rx-body');
    if (body) body.scrollTop = 0;
    this.render();
  }

  static async #onSetRule(event, target) {
    const { key, value } = target.dataset;
    const v = value === 'true' ? true : value === 'false' ? false : /^\d+$/.test(value) ? Number(value) : value;
    await this.#save({ [key]: v });
    if (key === 'dbConditions' && game.user?.isGM) foundry.applications.settings.SettingsConfig.reloadConfirm({ world: true });
  }

  static async #onSetSetting(event, target) {
    if (!game.user?.isGM) return;
    const o = SETUP_OPTIONS.find(x => x.setting === target.dataset.key);
    const v = o ? parseOptionValue(o.key, target.dataset.value) : undefined;
    if (v === undefined) return;
    await game.settings.set(MODULE_ID, o.setting, v);
    this.render();
  }

  async #saveSystem(key, value) {
    if (!game.user?.isGM || !hasSystemOption(key) || game.settings.get('tormenta20', key) === value) return;
    await game.settings.set('tormenta20', key, value);
    if (key === 'progressiveDefense') foundry.applications.settings.SettingsConfig.reloadConfirm({ world: true });
  }

  static async #onSetSystem(event, target) {
    const { key, value } = target.dataset;
    await this.#saveSystem(key, value === 'true' ? true : value === 'false' ? false : value);
    this.render();
  }

  static async #onPlayStyle(event, target) {
    if (!game.user?.isGM) return;
    const { rules, system } = stylePatch(target.dataset.style, getTableRules());
    await this.#save(rules);
    for (const [key, value] of Object.entries(system)) await this.#saveSystem(key, value);
    ui.notifications.info(`Estilo ${PLAY_STYLES[target.dataset.style].label}: regras ligadas.`);
    this.render();
  }

  static #onSetupOpen() { if (!game.user?.isGM) return; this.setup = initialDraft(currentSetupValues()); this.render(); }
  static #onSetupNext() { if (this.setup) { this.setup.step = Math.min(SETUP_STEPS.length - 1, this.setup.step + 1); this.render(); } }
  static #onSetupBack() { if (this.setup) { this.setup.step = Math.max(0, this.setup.step - 1); this.render(); } }
  static #onSetupPreset(event, target) { if (this.setup && CREATION_PRESETS[target.dataset.preset]) { this.setup.preset = target.dataset.preset; this.render(); } }
  static #onSetupProfile(event, target) { if (this.setup) { this.setup.values = profileValues(target.dataset.profile); this.render(); } }
  static #onSetupValue(event, target) {
    if (!this.setup) return;
    const v = parseOptionValue(target.dataset.key, target.dataset.value);
    if (v !== undefined) { this.setup.values[target.dataset.key] = v; this.render(); }
  }

  static async #onSetupFinish() {
    if (!this.setup || !game.user?.isGM) return;
    try { await applySetup(this.setup); }
    catch (error) { console.error('[T20 Toolkit] Configuração guiada:', error); ui.notifications?.error?.('T20 Toolkit: não foi possível salvar a configuração. Veja F12.'); return; }
    this.setup = null;
    ui.notifications?.info?.('T20 Toolkit: configuração salva. Dá para mudar tudo aqui em Regras da mesa.');
    this.render();
    for (const app of foundry.applications.instances.values()) if (app !== this && app.rendered && app.constructor?.name === 'PlannerApp') app.render();
  }

  static async #onSetupSkip() {
    if (game.user?.isGM) await markSetupDone();
    this.setup = null;
    this.render();
  }

  static async #onToggleMethod(event, target) {
    const r = getTableRules();
    await this.#save({ methods: { ...r.methods, [target.dataset.method]: !r.methods[target.dataset.method] } });
  }

  static async #onToggleAge(event, target) {
    const r = getTableRules();
    await this.#save({ ages: { ...r.ages, [target.dataset.age]: !r.ages[target.dataset.age] } });
  }

}

export async function openRegras({ actor = null, setup = false } = {}) {
  const existing = foundry.applications.instances.get('t20tk-regras');
  if (existing) {
    if (setup && game.user?.isGM && !existing.setup) existing.setup = initialDraft(currentSetupValues());
    existing.render({ force: true }); existing.bringToFront?.(); return existing;
  }
  return present(new RegrasApp({ actor, setup, ...(setup ? hosted() : hostedWide()) }));
}

/* ---------- configuração guiada ---------- */

const stepButtons = (draft, { next = 'Avançar' } = {}) => {
  const last = draft.step === SETUP_STEPS.length - 1;
  return `<footer class="t20tk-setup-nav">
    <button type="button" data-action="setupSkip" class="t20tk-setup-skip">${draft.step === 0 ? 'Agora não' : 'Sair sem salvar'}</button>
    <span class="t20tk-setup-dots">${SETUP_STEPS.map((_, i) => `<i data-on="${i === draft.step}"></i>`).join('')}</span>
    ${draft.step > 0 ? '<button type="button" data-action="setupBack">Voltar</button>' : ''}
    ${last ? '<button type="button" data-action="setupFinish" data-tone="on"><i class="fa-solid fa-check"></i> Salvar</button>' : `<button type="button" data-action="setupNext" data-tone="on">${escapeHtml(next)}</button>`}
  </footer>`;
};

function optionCard(o, value) {
  return `<section class="t20tk-policy">
    <header><h4>${escapeHtml(o.title)}</h4>${impactTag(o)}</header>
    <p class="t20tk-bz-note">${escapeHtml(o.text)} <i>${escapeHtml(o.why)}</i></p>
    <div class="t20tk-policy-opts" role="radiogroup" aria-label="${escapeHtml(o.title)}">
      ${o.options.map(x => `<button type="button" data-action="setupValue" data-key="${o.key}" data-value="${escapeHtml(String(x.value))}" data-tone="${x.tone ?? 'neutral'}" aria-pressed="${value === x.value}">${escapeHtml(x.label)}</button>`).join('')}
    </div></section>`;
}

const describe = (o, v) => o.options.find(x => x.value === v)?.label ?? String(v);

export function setupBody(draft) {
  const step = SETUP_STEPS[draft.step] ?? 'inicio';
  let inner = '';
  if (step === 'inicio') {
    inner = `<section class="t20tk-policy"><header><h4>Bem-vindo ao T20 Toolkit</h4></header>
      <p class="t20tk-bz-note">Em quatro passos rápidos você escolhe como os personagens são criados neste mundo e quais ferramentas de jogo ficam ligadas.
      Cada ferramenta traz uma etiqueta de impacto no desempenho: <b>baixo</b> quase não pesa, <b>médio</b> trabalha a cada mudança de ficha ou janela de uso,
      <b>alto</b> trabalha toda vez que um token anda ou alguém ataca. Se só avançar, nada muda.</p>
      <p class="t20tk-bz-note">Tudo pode ser mudado depois em <b>Regras da mesa</b>, e a configuração guiada pode ser aberta de novo por lá.</p></section>`;
    return `<div class="t20tk-regras t20tk-setup">${inner}${stepButtons(draft, { next: 'Começar' })}</div>`;
  }
  if (step === 'criacao') {
    inner = `<p class="t20tk-eyebrow">Passo 1 de 3 · Criação de personagem</p>
      <div class="t20tk-setup-cards" role="radiogroup" aria-label="Estilo de criação">
      ${Object.entries(CREATION_PRESETS).map(([id, p]) => `<button type="button" class="t20tk-setup-card" data-action="setupPreset" data-preset="${id}" aria-pressed="${draft.preset === id}">
        <b>${escapeHtml(p.label)}</b><span>${escapeHtml(p.text)}</span></button>`).join('')}
      </div>
      <p class="t20tk-bz-note">Todas estas regras têm impacto baixo: só valem no Planejador, na criação e na subida de nível. Os detalhes (métodos, idade, origens) ficam em Regras da mesa.</p>`;
  } else if (step === 'desempenho') {
    const group = g => SETUP_OPTIONS.filter(o => o.group === g).map(o => optionCard(o, draft.values[o.key])).join('');
    inner = `<p class="t20tk-eyebrow">Passo 2 de 3 · Ferramentas de jogo e desempenho</p>
      <div class="t20tk-setup-cards" aria-label="Perfil de desempenho">
      ${Object.entries(PERFORMANCE_PROFILES).map(([id, p]) => `<button type="button" class="t20tk-setup-card" data-action="setupProfile" data-profile="${id}">
        <b>Perfil ${escapeHtml(p.label)}</b><span>${escapeHtml(p.text)}</span></button>`).join('')}
      </div>
      <p class="t20tk-eyebrow">Automações</p>${group('auto')}
      <p class="t20tk-eyebrow">Mesa</p>${group('mesa')}`;
  } else {
    const preset = CREATION_PRESETS[draft.preset] ?? CREATION_PRESETS.manter;
    const worst = overallImpact(draft.values);
    inner = `<p class="t20tk-eyebrow">Passo 3 de 3 · Resumo</p>
      <section class="t20tk-policy"><header><h4>Criação de personagem</h4></header><p class="t20tk-bz-note"><b>${escapeHtml(preset.label)}.</b> ${escapeHtml(preset.text)}</p></section>
      <section class="t20tk-policy"><header><h4>Ferramentas de jogo</h4>${impactTag({ level: worst })}</header>
        <ul class="t20tk-setup-sum">${SETUP_OPTIONS.map(o => `<li><span>${escapeHtml(o.title)}</span> <b>${escapeHtml(describe(o, draft.values[o.key]))}</b> ${impactTag(o)}</li>`).join('')}</ul></section>
      <p class="t20tk-bz-note">Ao salvar, as mudanças valem na hora para todo o mundo. Personagens já criados não mudam.</p>`;
  }
  return `<div class="t20tk-regras t20tk-setup">${inner}${stepButtons(draft)}</div>`;
}
