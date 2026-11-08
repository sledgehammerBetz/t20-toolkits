/**
 * API pública para macros: `game.t20Toolkit`.
 *
 * Tudo nasce de uma tabela (`entries`): caminho, função e uma linha de ajuda. Assim `game.t20Toolkit.help()` lista
 * sempre o que existe de verdade. As funções carregam os arquivos da ferramenta só na primeira chamada.
 *
 * Personagem: onde a função pede `actor`, vale a ficha, o token, o id, o UUID ou o nome. Sem nada, usa o token
 * selecionado e, sem token, o personagem do usuário (`resolveActor`).
 * Dinheiro: sempre em T$ (pode ter fração: 0,5 = 5 TC). A carteira usa TC, T$ e TO da ficha; TL fica de fora.
 */
import { MODULE_ID, MODULE_VERSION } from '../constants.js';

const load = path => import(path);
const call = (path, name) => async (...args) => (await load(path))[name](...args);

/* ---------- personagem ---------- */

const isActor = d => d?.documentName === 'Actor';

/** Ficha a partir de ficha, token, id, UUID ou nome. Sem `ref`: token selecionado, depois o personagem do usuário. */
export function resolveActor(ref = null, { gameRef = globalThis.game, canvasRef = globalThis.canvas, required = true } = {}) {
  let actor = null;
  if (ref == null || ref === '') actor = canvasRef?.tokens?.controlled?.[0]?.actor ?? gameRef?.user?.character ?? null;
  else if (isActor(ref)) actor = ref;
  else if (isActor(ref?.actor)) actor = ref.actor;
  else if (typeof ref === 'string') {
    actor = gameRef?.actors?.get?.(ref) ?? null;
    if (!actor && ref.includes('.')) {
      const doc = globalThis.fromUuidSync?.(ref, { strict: false }) ?? null;
      actor = isActor(doc) ? doc : isActor(doc?.actor) ? doc.actor : null;
    }
    if (!actor) actor = gameRef?.actors?.getName?.(ref) ?? null;
  }
  if (!actor && required) {
    throw new Error(ref == null || ref === ''
      ? 'T20 Toolkit: selecione um token ou defina o personagem do usuário.'
      : `T20 Toolkit: personagem "${typeof ref === 'string' ? ref : ref?.name ?? '?'}" não encontrado.`);
  }
  return actor;
}

const owned = actor => {
  if (actor && actor.isOwner === false) throw new Error(`T20 Toolkit: você não controla ${actor.name}.`);
  return actor;
};

/** Item da ficha por item, id, UUID ou nome (sem acento e sem diferença de maiúsculas). */
export function resolveItem(actor, ref, { type = null } = {}) {
  if (ref?.documentName === 'Item') return ref;
  const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const items = [...(actor?.items ?? [])].filter(i => !type || i.type === type);
  const item = items.find(i => i.id === ref || i.uuid === ref) ?? items.find(i => fold(i.name) === fold(ref)) ?? null;
  if (!item) throw new Error(`T20 Toolkit: ${actor?.name ?? 'a ficha'} não tem "${ref}".`);
  return item;
}

/** As janelas aceitam `{ actor }` com nome, id ou token também. */
const opener = (path, name) => async (opts = {}) => {
  const o = { ...(opts ?? {}) };
  if (o.actor != null && !isActor(o.actor)) o.actor = resolveActor(o.actor);
  return (await load(path))[name](o);
};

/* ---------- carteira ---------- */

const W = './core/wallet.js';
const tibaresToTC = async tibares => (await load(W)).toTC(tibares);

async function walletGet(ref) {
  const w = await load(W);
  const actor = resolveActor(ref);
  const coins = w.coinsOf(actor);
  const tc = w.totalTC(coins);
  return { ...coins, totalTC: tc, tibares: tc / 10, texto: w.formatTC(tc), moedas: w.formatCoins(coins) };
}
async function walletPay(ref, tibares) {
  const w = await load(W);
  const actor = owned(resolveActor(ref));
  const cost = w.toTC(tibares);
  if (cost < 0) throw new Error('T20 Toolkit: valor negativo; use receive.');
  const next = await w.pay(actor, cost, { announced: false });
  if (!next) throw new Error(`T20 Toolkit: ${actor.name} não tem ${w.formatTC(cost)}.`);
  return walletGet(actor);
}
async function walletReceive(ref, tibares) {
  const w = await load(W);
  const actor = owned(resolveActor(ref));
  const amount = w.toTC(tibares);
  if (amount < 0) throw new Error('T20 Toolkit: valor negativo; use pay.');
  await w.receive(actor, amount, { announced: false });
  return walletGet(actor);
}
const walletCanAfford = async (ref, tibares) => (await load(W)).canAfford(resolveActor(ref), await tibaresToTC(tibares));
const walletFormat = async tibares => (await load(W)).formatTC(await tibaresToTC(tibares));

/* ---------- grupo ---------- */

const G = './grupo/grupo-actions.js';
const grupoMembers = async () => (await load(G)).groupMembers();
const grupoLevel = async () => { const g = await load(G); return g.groupLevel(g.groupMembers()); };
const grupoStash = async () => (await load(G)).getStash();
const grupoSkills = async () => (await load(G)).groupSkills();
const grupoAdd = async ref => (await load(G)).addMember(resolveActor(ref));
const grupoRemove = async ref => (await load(G)).removeMember(resolveActor(ref).id);
const grupoRest = async () => (await load(G)).restGroup();
/**
 * Teste de perícia com a rolagem do sistema e o veredito da CD no chat.
 * Rola direto (como Shift + clique); `dialog: true` abre a janela de aprimoramentos do sistema antes.
 */
async function rollTest(ref, skill, { cd = null, dialog = false } = {}) {
  const actor = owned(resolveActor(ref));
  return (await load(G)).rollRequestedTest(actor.id, skill, cd, { shiftKey: !dialog });
}
/** Rola o tesouro e, se pedido, posta no chat e entrega (estoque do grupo ou a ficha de `actor`). */
async function treasure({ post = false, deliver = false, actor = null, ...opts } = {}) {
  const g = await load(G);
  const result = await g.rollTreasure(opts);
  const target = actor != null ? resolveActor(actor) : null;
  if (post) await g.postTreasure(result, { actor: target });
  if (deliver) result.delivered = await g.deliverTreasure(result, { actor: target });
  return result;
}
const requestTest = async (opts = {}) => {
  const o = { ...opts };
  if (Array.isArray(o.actors)) o.actorIds = o.actors.map(a => resolveActor(a).id);
  delete o.actors;
  return (await load(G)).requestTest(o);
};

/* ---------- encontros ---------- */

const E = './encontros/encontros-actions.js';
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
async function savedEncounter(ref) {
  const { saved } = (await load(E)).getStore();
  const enc = saved.find(e => e.id === ref) ?? saved.find(e => fold(e.name) === fold(ref));
  if (!enc) throw new Error(`T20 Toolkit: encontro "${ref}" não está salvo.`);
  return enc;
}
const encontrosList = async () => (await load(E)).getStore().saved;
async function encontrosSummary(entriesOrName, opts = {}) {
  const enc = typeof entriesOrName === 'string' ? await savedEncounter(entriesOrName) : { entries: entriesOrName ?? [] };
  const R = await load('./encontros/encontros-rules.js');
  const level = opts.level ?? enc.level ?? 1;
  const characters = opts.characters ?? enc.characters ?? 4;
  const s = (await load(E)).summarize(enc.entries, { level, characters, outcome: opts.outcome ?? 'vitoria' });
  return { ...s, ndLabel: R.ndLabel(s.nd), difficulty: R.difficulty(s.nd, level) };
}
async function encontrosPlace(ref, opts = {}) {
  const enc = typeof ref === 'string' ? await savedEncounter(ref) : { name: opts.name ?? 'Encontro', entries: ref ?? [] };
  return (await load(E)).placeEncounter(enc.entries, { name: enc.name, ...opts });
}
async function encontrosXp(ref, opts = {}) {
  const enc = typeof ref === 'string' ? await savedEncounter(ref) : { entries: ref ?? [] };
  return (await load(E)).awardXp(enc.entries, { level: opts.level ?? enc.level ?? 1, outcome: opts.outcome ?? 'vitoria', members: opts.members?.map(a => resolveActor(a)) ?? null });
}

/* ---------- mesa ---------- */

async function mesaUndo(ref = null) {
  const messages = globalThis.game?.messages;
  const message = ref?.documentName === 'ChatMessage' ? ref
    : ref ? messages?.get(ref)
      : [...(messages?.contents ?? [])].reverse().find(m => { const u = m.flags?.[MODULE_ID]?.mesa?.undo; return u && !u.done; });
  if (!message) throw new Error('T20 Toolkit: nenhum cartão de dano para desfazer.');
  if (!globalThis.game?.user?.isGM && !message.isAuthor) throw new Error('T20 Toolkit: só o mestre ou quem causou desfaz.');
  return (await load('./mesa/mesa-actions.js')).undoMessage(message);
}

/* ---------- fabricação ---------- */

const F = './fabricacao/fabricacao-actions.js';
const foods = async ref => (await load(F)).sheetFoods(resolveActor(ref)).map(f => ({ id: f.item.id, name: f.item.name, qtd: f.item.system?.qtd ?? 0, special: f.special, benefit: f.benefit }));
async function eat(ref, item) {
  const actor = owned(resolveActor(ref));
  return (await load(F)).eatFood(actor, resolveItem(actor, item, { type: 'consumivel' }));
}
const clearFood = async (ref, opts = {}) => (await load(F)).clearFood(owned(resolveActor(ref)), opts);
const recipes = async (opts = {}) => (await load(F)).getRecipeCatalog(opts);
const craftList = async (ref, entries, opts = {}) => (await load(F)).craftPlan(owned(resolveActor(ref)), entries, opts);

/* ---------- golpe e engenhocas ---------- */

async function golpeList(ref) {
  const g = await load('./golpe/golpe-actions.js');
  return g.golpePowers(resolveActor(ref)).map(item => ({ id: item.id, name: item.name, build: g.readBuild(item) }));
}
async function engenhocaActivate(itemOrActor, name = null) {
  let item = itemOrActor;
  if (name != null) item = resolveItem(resolveActor(itemOrActor), name);
  else if (typeof itemOrActor === 'string') item = await globalThis.fromUuid?.(itemOrActor);
  if (item?.documentName !== 'Item') throw new Error('T20 Toolkit: engenhoca não encontrada.');
  return (await load('./engenhocas/engenhocas-actions.js')).activateEngenhoca(item);
}
const engenhocaList = async ref => (await load('./engenhocas/engenhocas-rules.js')).actorEngenhocas(resolveActor(ref));

/* ---------- bases, negócios, domínios, loja ---------- */

const basesList = async () => (await load('./bases/bases-actions.js')).visibleBases();
const negociosList = async (ref = undefined) => {
  const n = await load('./negocios/negocios-actions.js');
  return ref === undefined ? n.getBusinesses() : n.businessesFor(resolveActor(ref));
};
const dominiosList = async () => (await load('./dominios/dominios-actions.js')).getDomains();
const lojaGet = async () => (await load('./loja/loja-actions.js')).getShop();
const lojaGoods = async () => (await load('./loja/loja-actions.js')).shopGoods();

/* ---------- tabela da API ---------- */

/**
 * Monta a API. `base` traz o que o main.js já tem carregado (janelas do núcleo, regras, tema, relato da beta).
 * Cada linha: [caminho, função, ajuda, só do mestre?]. Valores que não são função entram como estão.
 */
export function apiEntries(base = {}) {
  const b = base;
  return [
    ['version', MODULE_VERSION, 'Versão do módulo.'],
    ['features', b.features, 'Ferramentas do painel (somente leitura).'],
    ['help', null, 'Lista no console tudo o que a API faz; devolve a lista.'],
    ['actor', resolveActor, 'actor(ref?) → ficha por nome, id, UUID ou token; sem nada, o token selecionado.'],

    ['open', opener('./home/home-app.js', 'openHome'), 'open({ actor? }) abre o Início do Toolkit.'],
    ['home.open', opener('./home/home-app.js', 'openHome'), 'Abre o Início.'],
    ['hub.open', b.openToolkitHub, 'Abre o painel antigo de ferramentas.'],
    ['planner.open', opener('./planner/planner-app.js', 'openPlanner'), 'Planejador de criação e níveis.'],
    ['leveler.open', opener('./planner/planner-app.js', 'openPlanner'), 'O mesmo que planner.open.'],
    ['buscador.open', opener('./buscador/buscador-app.js', 'openBuscador'), 'Buscador de Magias.'],
    ['buscador.profiles', actor => b.casterContext(resolveActor(actor)), 'profiles(actor?) → perfis de conjurador da ficha.'],
    ['buscador.index', call('./core/spell-index.js', 'getSpellIndex'), 'Índice de magias dos compêndios.'],
    ['buscador.invalidate', b.reloadCompendiums, 'Relê os compêndios de magias.'],
    ['grimorio.open', opener('./grimorio/grimorio-app.js', 'openGrimorio'), 'Grimório do Mago.'],
    ['grimorio.read', actor => b.readGrimorio(resolveActor(actor)), 'read(actor?) → estado do Grimório.'],
    ['escriba.open', opener('./escriba/escriba-app.js', 'openEscriba'), 'Escriba Arcano.'],
    ['usurpador.open', opener('./usurpador/usurpador-app.js', 'openUsurpador'), 'Usurpador.'],

    ['carteira.get', walletGet, 'get(actor?) → { tc, tp, to, totalTC, tibares, texto, moedas }.'],
    ['carteira.pay', walletPay, 'pay(actor, T$) desconta (troco realista se ligado nas Regras da mesa; senão cobre, prata, ouro e troco em prata e cobre). Erro se faltar.'],
    ['carteira.receive', walletReceive, 'receive(actor, T$) credita em prata e cobre (ouro acima do limiar, com troco realista).'],
    ['carteira.canAfford', walletCanAfford, 'canAfford(actor, T$) → true/false.'],
    ['carteira.format', walletFormat, 'format(T$) → "T$ 16,5".'],

    ['fabricacao.open', opener('./fabricacao/fabricacao-app.js', 'openFabricacao'), 'Fabricação.'],
    ['fabricacao.recipes', recipes, 'recipes() → catálogo de receitas dos compêndios.'],
    ['fabricacao.foods', foods, 'foods(actor?) → comidas no inventário e o benefício de cada uma.'],
    ['fabricacao.eat', eat, 'eat(actor, item) come uma unidade (nome, id ou item).'],
    ['fabricacao.clearFood', clearFood, 'clearFood(actor?) encerra as refeições do dia.'],
    ['fabricacao.craftList', craftList, 'craftList(actor, [{ uuid } | { spellId, kind: pergaminho|pocao }, two?], { pay, advance }) fabrica a lista e posta um cartão.'],

    ['golpe.open', opener('./golpe/golpe-app.js', 'openGolpe'), 'Golpe Pessoal.'],
    ['golpe.list', golpeList, 'list(actor?) → golpes pessoais da ficha com a construção.'],
    ['engenhocas.open', opener('./engenhocas/engenhocas-app.js', 'openEngenhocas'), 'Engenhocas ({ actor, view: oficina|bancada|aparatos }).'],
    ['engenhocas.list', engenhocaList, 'list(actor?) → engenhocas da ficha.'],
    ['engenhocas.activate', engenhocaActivate, 'activate(item) ou activate(actor, nome) ativa a engenhoca.'],

    ['loja.open', opener('./loja/loja-app.js', 'openLoja'), 'Loja.'],
    ['loja.get', lojaGet, 'get() → configuração da loja da mesa.'],
    ['loja.goods', lojaGoods, 'goods() → itens à venda.'],

    ['grupo.open', opener('./grupo/grupo-app.js', 'openGrupo'), 'Ficha do Grupo.'],
    ['grupo.members', grupoMembers, 'members() → fichas do grupo.'],
    ['grupo.level', grupoLevel, 'level() → nível médio do grupo.'],
    ['grupo.stash', grupoStash, 'stash() → ficha do estoque comum (ou null).'],
    ['grupo.skills', grupoSkills, 'skills() → perícias que algum membro tem.'],
    ['grupo.add', grupoAdd, 'add(actor) põe no grupo.', true],
    ['grupo.remove', grupoRemove, 'remove(actor) tira do grupo.', true],
    ['grupo.rest', grupoRest, 'rest() abre o descanso do sistema com todo o grupo.', true],
    ['grupo.rollTest', rollTest, "rollTest(actor, 'luta', { cd, dialog }) rola a perícia direto (dialog: true abre a janela de aprimoramentos) e posta o veredito."],
    ['grupo.requestTest', requestTest, "requestTest({ skill: 'perc', cd, actors, secret }) pede o teste aos jogadores.", true],
    ['grupo.rollTreasure', treasure, 'rollTreasure({ nd, kind, count, post, deliver, actor }) rola a Tabela 8-1.'],

    ['encontros.open', opener('./encontros/encontros-app.js', 'openEncontros'), 'Encontros.'],
    ['encontros.list', encontrosList, 'list() → encontros salvos.', true],
    ['encontros.summary', encontrosSummary, 'summary(nome ou entradas, { level, characters }) → ND, dificuldade e XP.'],
    ['encontros.place', encontrosPlace, 'place(nome ou entradas, { hidden, combat }) põe os tokens na cena.', true],
    ['encontros.awardXp', encontrosXp, 'awardXp(nome ou entradas, { outcome }) dá a XP ao grupo.', true],

    ['mesa.undo', mesaUndo, 'undo(mensagem?) desfaz o cartão de dano (sem nada: o último).'],

    ['bases.open', opener('./bases/bases-app.js', 'openBases'), 'Bases.'],
    ['bases.list', basesList, 'list() → bases que você enxerga.'],
    ['negocios.open', opener('./negocios/negocios-app.js', 'openNegocios'), 'Negócios.'],
    ['negocios.list', negociosList, 'list(actor?) → negócios (de um personagem, se passar).'],
    ['dominios.open', opener('./dominios/dominios-app.js', 'openDominios'), 'Domínios.'],
    ['dominios.list', dominiosList, 'list() → domínios do mundo.'],

    ['regras.open', b.openRegras, 'Regras da mesa.', true],
    ['regras.setup', b.setupRegras, 'Configuração guiada.', true],
    ['regras.get', b.getTableRules, 'get() → regras da mesa ativas.'],
    ['homebrew.open', opener('./homebrew/homebrew-app.js', 'openHomebrew'), 'Homebrew do mestre.', true],
    ['automacoes.open', opener('./poderes/painel-app.js', 'openPainel'), 'Automações: contadores e efeitos temporários da ficha.'],
    ['theme.get', b.getToolkitTheme, 'Tema atual.'],
    ['theme.set', b.setToolkitTheme, "set('light'|'dark'|'foundry')."],
    ['theme.preset', b.getToolkitPreset, 'preset() → preset de cores atual.'],
    ['theme.setPreset', b.setToolkitPreset, "setPreset('rubro'|'arcano'|…) → troca o preset de cores (só seu)."],
    ['theme.panel', b.openAppearance, 'Painel Aparência (cores e modo).'],
    ['report', b.openReport, 'Relatar problema da beta.'],
    ['diagnostics', b.diagnostics, 'diagnostics() → versões, módulos e erros recentes.'],
    ['errors', b.errorLog, 'errors() → erros recentes do Toolkit.']
  ].filter(([, fn, , ]) => fn !== undefined);
}

/** Linhas de ajuda (sem os valores que não são funções). */
export const helpRows = entries => entries.filter(([path, fn]) => path === 'help' || typeof fn === 'function')
  .map(([path, , ajuda, gm]) => ({ chamada: `game.t20Toolkit.${path}`, ajuda, mestre: gm ? 'sim' : '' }));

/** Objeto congelado e aninhado a partir das linhas. */
export function createApi(base = {}) {
  const entries = apiEntries(base);
  const rows = helpRows(entries);
  const help = (filter = '') => {
    const f = fold(filter);
    const list = f ? rows.filter(r => fold(r.chamada).includes(f) || fold(r.ajuda).includes(f)) : rows;
    (console.table ?? console.log)(list);
    return list;
  };
  const root = {};
  for (const [path, value] of entries) {
    const keys = path.split('.');
    let node = root;
    for (const k of keys.slice(0, -1)) node = node[k] ??= {};
    node[keys.at(-1)] = path === 'help' ? help : value;
  }
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v) && Object.getPrototypeOf(v) === Object.prototype) freeze(v); return Object.freeze(o); };
  return freeze(root);
}
