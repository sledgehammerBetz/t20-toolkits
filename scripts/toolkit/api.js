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
import { fold } from './core/t20.js';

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

/** Abre a ficha, onde ficam os botões das ferramentas: a do ator dado, a do token selecionado ou a do personagem do usuário. */
async function openSheet({ actor = null } = {}) {
  const a = actor != null ? resolveActor(actor) : globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  if (!a) {
    ui.notifications.info('T20 Toolkit: as ferramentas ficam nos botões da ficha do personagem e na aba Atores; as do mestre, nos Controles de token.');
    return null;
  }
  a.sheet.render(true);
  return a.sheet;
}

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
const grupoPapel = async (actor, id, pericia = '') => {
  const PP = await load('./grupo/papeis-actions.js');
  return id === undefined ? PP.chooseRole(actor) : PP.setRole(actor, id, pericia);
};
const grupoObjetivo = async (actor, acao = '') => {
  const PP = await load('./grupo/papeis-actions.js');
  const run = { '': PP.openGoal, beneficio: PP.goalBenefit, penalidade: PP.goalPenalty, fimDaAventura: PP.endGoalAdventure }[acao];
  if (!run) throw new Error("T20 Toolkit: use 'beneficio', 'penalidade', 'fimDaAventura' ou nada.");
  return run(actor);
};
const DB = './dragao/opcionais-actions.js';
const grupoHeroico = async (actor, acao = '') => {
  const D = await load(DB);
  if (acao === 'sessao') return D.startSession();
  const a = resolveActor(actor), run = { '': D.openHero, ponto: x => D.heroGain(x), protecao: D.heroProtection, pv: x => D.heroRecovery(x, 'pv'), pm: x => D.heroRecovery(x, 'pm') }[acao];
  if (!run) throw new Error("T20 Toolkit: use 'ponto', 'protecao', 'pv', 'pm', 'sessao' ou nada.");
  return run(a);
};
const grupoVinculos = async (actor, lista) => { const D = await load(DB); return lista ? D.setBonds(resolveActor(actor), lista) : D.openBonds(resolveActor(actor)); };
const grupoReputacao = async (alvo = '', opts) => { const D = await load(DB); return alvo && opts ? D.addReputation(alvo, opts) : D.openReputation(); };
const CAMP = './campanha/campanha-actions.js';
const grupoAtividade = async (actor, id, opts = {}) => (await load(CAMP)).doActivity(resolveActor(actor), id, { pick: opts.pericia ?? '', free: !!opts.junto });
const grupoLider = async (actor, divisao) => { const C = await load(CAMP); return actor === undefined ? C.openLeader() : C.setLeader(actor ? resolveActor(actor).id : '', divisao ?? null); };
const grupoPmDaBase = async (actor, n = 1) => (await load(CAMP)).drawBasePM(resolveActor(actor), n);
const msContador = async (nome, mudanca) => {
  const C = await load(CAMP);
  if (!nome) return C.counterList();
  if (mudanca && typeof mudanca === 'object') return C.addCounter({ ...mudanca, nome });
  const c = C.counterList().find(x => x.nome === nome || x.id === nome);
  if (!c) throw new Error(`T20 Toolkit: contador não encontrado: ${nome}.`);
  return C.changeCounter(c.id, Number(mudanca) || 0);
};
const msBatalha = async (refs, opts) => { const B = await load('./campanha/batalha-actions.js'); return opts ? B.startBattle(msRefs(refs), opts) : B.openBattle(msRefs(refs)); };
const grupoIndole = async (actor, acao = '', id = '') => {
  const X = await load('./dragao/indole-actions.js');
  if (acao === 'sessao') return X.indoleSession();
  const a = resolveActor(actor), run = { '': X.openIndole, escolher: x => X.setIndole(x, id), virtude: X.indoleVirtue, violacao: X.indoleViolation, pm: X.indoleMana, especial: X.indoleSpecial, premio: X.rewardRoleplay }[acao];
  if (!run) throw new Error("T20 Toolkit: use 'escolher', 'virtude', 'violacao', 'pm', 'especial', 'premio', 'sessao' ou nada.");
  return ['virtude', 'violacao'].includes(acao) ? run(a, id) : run(a);
};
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
  const s = (await load(E)).summarize(enc.entries, { level, characters, outcome: opts.outcome ?? 'vitoria', mode: opts.mode ?? 'criatura' });
  return { ...s, ndLabel: R.ndLabel(s.nd), difficulty: R.difficulty(s.nd, level) };
}
async function encontrosPlace(ref, opts = {}) {
  const enc = typeof ref === 'string' ? await savedEncounter(ref) : { name: opts.name ?? 'Encontro', entries: ref ?? [] };
  return (await load(E)).placeEncounter(enc.entries, { name: enc.name, ...opts });
}
async function encontrosRace(ref, race, opts = {}) {
  const { RACE_TEMPLATES } = await load('./encontros/raca-rules.js');
  const byName = v => RACE_TEMPLATES.find(r => r.id === fold(v) || r.match.includes(fold(v)) || fold(r.name) === fold(v));
  const to = byName(race);
  if (!to) throw new Error(`T20 Toolkit: raça "${race}" não tem ajuste. Há: ${RACE_TEMPLATES.map(r => r.name).join(', ')}.`);
  const from = opts.from === undefined ? null : byName(opts.from)?.id ?? '';
  const actor = typeof ref === 'string' && ref.startsWith('Compendium.') ? await fromUuid(ref) : resolveActor(ref);
  return (await load('./encontros/raca-actions.js')).makeRace(actor, { id: to.id, fromId: from, choice: opts.choice ?? '' });
}
async function encontrosResources(ref) {
  const enc = typeof ref === 'string' ? await savedEncounter(ref) : { entries: ref ?? [] };
  return (await load(E)).rollResources(enc.entries);
}
const AQ = './encontros/arquetipos-actions.js';
/** Tokens passam a ficha deles; os alvos podem ser fichas, tokens ou uuids. */
const encontrosStage = async (ref, n, { alvos = [], ...opts } = {}) => (await load(AQ)).postStage(resolveActor(ref), Number(n), { ...opts, alvos: msRefs(alvos) });
const encontrosSource = async (ref, { alvos = [], desabilitada } = {}) => {
  const X = await load(AQ);
  return desabilitada === undefined ? X.postSource(resolveActor(ref), { alvos: msRefs(alvos) }) : X.toggleSource(resolveActor(ref), desabilitada);
};
async function encontrosXp(ref, opts = {}) {
  const enc = typeof ref === 'string' ? await savedEncounter(ref) : { entries: ref ?? [] };
  return (await load(E)).awardXp(enc.entries, { level: opts.level ?? enc.level ?? 1, outcome: opts.outcome ?? 'vitoria', mode: opts.mode ?? 'criatura', members: opts.members?.map(a => resolveActor(a)) ?? null });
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
const servico = async (ref, kind, opts = {}) => (await load('./fabricacao/servicos-actions.js')).hireService(owned(resolveActor(ref)), kind, opts);
const HELP = './fabricacao/ajudas-actions.js';
const ajuda = async (ref, id) => (await load(HELP)).runHelp(owned(resolveActor(ref)), id);
const ajudas = async ref => (await load(HELP)).helpList(resolveActor(ref)).flatMap(h => h.buttons.map(([id, label, ok]) => ({ id, title: h.title, label, ok })));
const parceiroCena = async (ref, opts = {}) => (await load(HELP)).scenePartner(owned(resolveActor(ref)), opts);
const psicografia = async ref => (await load(F)).psicografia(owned(resolveActor(ref)));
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

/* ---------- eventos, cena, dia e usos ---------- */

const EV = './core/events.js';
const eventList = async () => Object.entries((await load('./core/events-rules.js')).EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));
const lastRollMessage = () => [...(globalThis.game?.messages?.contents ?? [])].reverse().find(m => m.rolls?.length || m.flags?.tormenta20?.itemData) ?? null;
const eventRead = async (message = null) => {
  const m = typeof message === 'string' ? globalThis.game?.messages?.get(message) : message ?? lastRollMessage();
  return m ? (await load(EV)).readMessage(m) : null;
};
const usesSpend = async (ref, key, opts = {}) => (await load(EV)).spendActorUse(resolveActor(ref), key, opts);
const usesLeftOf = async (ref, key, opts = {}) => (await load(EV)).usesLeft(resolveActor(ref), key, opts);
const usesUsedOf = async (ref, key, per = 'cena') => (await load(EV)).usesUsed(resolveActor(ref), key, per);
const usesReset = async (ref, key = null) => (await load(EV)).resetActorUses(owned(resolveActor(ref)), key);

/* ---------- testes de perícia e atributo (resistência pedida aos alvos, teste oposto) ---------- */

const TS = './testes/testes-actions.js';
/** Token ou ficha: UUID de token fica como token (NPC sem vínculo), o resto passa por resolveActor. */
const tokenOrActor = ref => {
  if (ref == null || ref === '') return null;
  if (typeof ref !== 'string') return ref;
  const doc = globalThis.fromUuidSync?.(ref, { strict: false }) ?? null;
  return doc?.documentName === 'Token' || doc?.documentName === 'Actor' ? doc : resolveActor(ref);
};
const testesOposto = async ({ actor = null, target = null, ...opts } = {}) => (await load(TS)).requestOpposed({ ...opts, actor: tokenOrActor(actor), target: tokenOrActor(target) });
const testesPares = async () => (await load('./testes/testes-rules.js')).OPPOSED_PAIRS.map(p => ({ ...p }));
const testesEventos = async () => Object.entries((await load('./testes/testes-rules.js')).TEST_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

/* ---------- condições (aplicar com duração, imunidade temporária, início do turno) ---------- */

const MIS = './missas/missas-actions.js';
const MIR = './missas/missas-rules.js';
const missasLista = async () => (await load(MIR)).MISSAS.map(m => ({ id: m.id, nome: m.name, livro: m.book, texto: m.text }));
const missasConhecidas = async ref => {
  const i = await (await load(MIS)).celebrantInfo(resolveActor(ref));
  return { conhecidas: i.known.filter(k => k.known).map(k => k.missa.id), faltam: Object.fromEntries(i.known.filter(k => !k.known).map(k => [k.missa.id, k.reason])), pessoas: i.max, mestreCelebrante: i.master, catedral: i.cathedral, cajado: !!i.cajado, incenso: i.incenso?.qty ?? 0 };
};
const missasCelebrar = async (ref, { missas = [], participantes = [], catedral = false, cajado = false, incenso = false, poder = null } = {}) => {
  const actor = resolveActor(ref);
  const people = (participantes.length ? participantes : [actor]).map(p => resolveActor(p).uuid);
  const r = await (await load(MIS)).celebrate(actor, { missas, participants: people, cathedral: catedral, cajado, incenso, power: poder });
  return { missas: r.plan.missas.map(b => b.id), custo: r.plan.cost, fator: r.plan.factor, naFila: r.queued, mensagem: r.message?.id ?? null };
};
const missasAtivas = async ref => (await load(MIS)).missaEffects(resolveActor(ref)).map(({ effect, data }) => ({ id: data.id, nome: data.name, celebrante: data.celebrant, usos: data.uses ?? 0, ate: effect.flags?.['t20-toolkit']?.expiraDia ?? null }));
const missasCompartilhar = async ref => (await load(MIS)).compartilhar(resolveActor(ref));
const missasEventos = async () => Object.entries((await load(MIR)).MISSA_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

const PAL = './amigo/amigo-actions.js';
const amigoLista = async ref => {
  const m = await load(PAL), trainer = resolveActor(ref);
  return m.friendsOf(trainer).map(f => { const s = m.friendState(f, trainer); return { id: f.id, nome: f.name, tipo: s.data.tipo, parceiro: s.data.parceiro, nivelParceiro: s.partner, truques: s.known.map(k => k.item.name), vagas: s.slots.left }; });
};
const amigoAprender = async (ref, truque) => (await load(PAL)).learnTrick(resolveActor(ref), truque);
const amigoDirecionar = async (ref, { ataque = false } = {}) => (await load(PAL)).direct(resolveActor(ref), { attack: ataque });
const amigoAtualizar = async ref => (await load(PAL)).syncFriend(resolveActor(ref));

const TMP = './core/temporarios.js';
const tmpConceder = async (ref, fonte = {}) => (await load(TMP)).grantTemp(owned(resolveActor(ref)), fonte);
const tmpFontes = async ref => (await load(TMP)).tempSources(resolveActor(ref));
const tmpVencer = async (ref, motivo = 'tudo') => (await load(TMP)).expireTemp(owned(resolveActor(ref)), motivo);
const tmpLimpar = async (ref, recurso = null) => (await load(TMP)).clearTemp(owned(resolveActor(ref)), recurso);
const tmpEventos = async () => Object.entries((await load('./core/temporarios-rules.js')).TEMP_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

const CD = './condicoes/condicoes-actions.js';
const condAplicar = async (ref, id, opts = {}) => (await load(CD)).applyCondition(tokenOrActor(ref), id, opts);
const condRemover = async (ref, id, opts = {}) => (await load(CD)).removeCondition(tokenOrActor(ref), id, opts);
const condAtivas = async ref => (await load(CD)).activeConditions(tokenOrActor(ref));
const condImunizar = async (ref, key, opts = {}) => (await load(CD)).grantImmunity(tokenOrActor(ref)?.actor ?? tokenOrActor(ref), key, opts);
const condImune = async (ref, key) => (await load(CD)).isTemporarilyImmune(tokenOrActor(ref)?.actor ?? tokenOrActor(ref), key);
const condEstabilizar = async (ref, healer = null, opts = {}) => (await load(CD)).stabilize(tokenOrActor(ref), healer ? tokenOrActor(healer) : null, opts);
const condDuracao = async text => (await load('./condicoes/condicoes-rules.js')).parseDuration(text);
const condDuracoes = async ref => (await load(CD)).listDurations(tokenOrActor(ref));
const condMudar = async (ref, id, text) => (await load(CD)).setEffectDuration(tokenOrActor(ref), id, text);
const danoDefesas = async ref => (await load('./combate/dano-actions.js')).openDefenses(owned(resolveActor(ref)));
const danoLer = async ref => (await load('./combate/dano-actions.js')).defenseLines(resolveActor(ref));
const danoSomar = async (ref, data = {}) => (await load('./combate/dano-actions.js')).setDefenses(owned(resolveActor(ref)), data);
const danoDuracoes = async ref => (await load('./combate/dano-ferramentas.js')).openDurations(owned(resolveActor(ref)));
const melAtivar = async (item, key = '') => { const m = await load('./melhorias/ativacoes.js'), i = typeof item === 'string' ? await fromUuid(item) : item; return key ? m.activateEnchant(i, key) : m.postActivations(i); };
const condTurno = async () => Object.entries((await load('./condicoes/condicoes-rules.js')).TURN_RULES).map(([id, r]) => ({ id, nome: r.name, regra: r.text }));
const condEventos = async () => Object.entries((await load('./condicoes/condicoes-rules.js')).CONDITION_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

/* ---------- ataques e dano por alvo ---------- */

const AT = './ataques/ataques-actions.js';
const msgOf = ref => (typeof ref === 'string' ? globalThis.game?.messages?.get(ref) : ref) ?? [...(globalThis.game?.messages?.contents ?? [])].reverse().find(m => m.flags?.['t20-toolkit']?.ataque) ?? null;
const atResultado = async (message = null) => { const m = msgOf(message); return m ? (await load(AT)).attackResult(m) : null; };
const atEstimar = async (message, ref, mult = 1) => { const m = msgOf(message); const a = tokenOrActor(ref); return m ? (await load(AT)).estimateFor(m, a?.actor ?? a, mult) : null; };
const atEventos = async () => Object.entries((await load('./ataques/ataques-rules.js')).ATTACK_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

/* ---------- magias e PM; poderes: usos e registro (Fase 3) ---------- */

const MG = './magias/magias-actions.js';
const RG = './poderes/registro.js';
const mgAtivas = async ref => (await load(MG)).activeCastings(resolveActor(ref));
const mgEncerrar = async (ref, id) => (await load(MG)).endCasting(owned(resolveActor(ref)), id);
const mgCusto = async (ref, item, opts = {}) => {
  const actor = resolveActor(ref);
  const it = resolveItem(actor, item);
  const R = await load('./magias/magias-rules.js');
  const cost = R.castCost({ base: Number(it.system?.ativacao?.custo) || 0, rows: opts.aprimoramentos ?? [], ajuste: opts.ajuste ?? 0, custoPM: Number(actor.system?.modificadores?.custoPM) || 0, half: !!opts.metade });
  return { ...cost, ...(await load(MG)).checkCost(actor, cost.total, { spell: it.type === 'magia' }) };
};
const mgSustentadas = async ref => (await load(MG)).sustainedOf(resolveActor(ref));
const mgEventos = async () => Object.entries((await load('./magias/magias-rules.js')).MAGIAS_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));
const mgArea = async (templateRef = null) => {
  const M = await load(MG);
  const scene = globalThis.canvas?.scene ?? globalThis.game?.scenes?.viewed;
  const doc = typeof templateRef === 'string' ? (scene?.templates?.get(templateRef) ?? globalThis.fromUuidSync?.(templateRef)) : templateRef ?? [...(scene?.templates ?? [])].at(-1);
  if (!doc) throw new Error('T20 Toolkit: nenhum molde de área na cena.');
  return M.tokensInTemplate(doc).map(t => ({ id: t.id, uuid: t.uuid, name: t.name }));
};
const rgUsos = async ref => (await load(RG)).limitedPowers(resolveActor(ref)).map(({ item, state }) => ({ item: item.name, id: item.id, ...state }));
const rgLimite = async (ref, item, limite) => { const a = resolveActor(ref); return (await load(RG)).setLimit(resolveItem(a, item), limite); };
const rgGastos = async (ref, item, n = 0) => { const a = owned(resolveActor(ref)); return (await load(RG)).setUsed(a, resolveItem(a, item), n); };
const rgLista = async () => (await load(RG)).registryEntries().map(e => ({ ...e }));
const rgDisparar = async (gatilho, ref, opts = {}) => (await load(RG)).fireTrigger(gatilho, owned(resolveActor(ref)), opts);
const rgAjuda = async () => {
  const R = await load('./poderes/registro-rules.js');
  return {
    gatilhos: { ...R.TRIGGERS }, condicoes: Object.fromEntries(Object.entries(R.CONDITIONS).map(([k, v]) => [k, v.text])), efeitos: { ...R.EFFECT_TYPES },
    reacoes: { ...R.REACTION_TRIGGERS }, decisoes: Object.fromEntries(Object.entries(R.DECISIONS).map(([k, v]) => [k, v.texto]))
  };
};
const RC = './poderes/reacoes.js';
const rcLista = async ref => (await load(RC)).actorReactions(resolveActor(ref)).map(({ item, entry }) => ({ item: item.name, id: item.id, ...entry.reacao, entrada: entry.id, texto: entry.texto }));
const rcReagir = async (ref, ev = {}) => {
  if (!globalThis.game?.user?.isGM) throw new Error('T20 Toolkit: só o mestre pergunta as reações.');
  const d = tokenOrActor(ref);
  return (await load(RC)).offerReactions(d?.documentName === 'Token' ? d.actor : d, ev);
};
const dtCorrigir = async ref => {
  const a = resolveActor(ref);
  if (!a?.isOwner) throw new Error('T20 Toolkit: você não controla essa ficha.');
  return (await load('./distincoes/distincoes-actions.js')).repairActor(a);
};
const rcDefinir = async (ref, item, def) => {
  const a = resolveActor(ref);
  const it = resolveItem(a, item);
  if (!it?.isOwner) throw new Error('T20 Toolkit: você não controla esse item.');
  const { REACTION_FLAG } = await load(RC);
  if (def === null || def === undefined) return it.update({ [`flags.${MODULE_ID}.-=${REACTION_FLAG}`]: null });
  return it.setFlag(MODULE_ID, REACTION_FLAG, def === false ? false : { ...def });
};
const rgEventos = async () => Object.entries((await load('./poderes/registro-rules.js')).REGISTRY_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

/* ---------- ferramentas do mestre (Fase 4) ---------- */

const MS = './mestre/mestre-actions.js';
const msRefs = refs => [].concat(refs ?? []).map(r => {
  if (typeof r === 'string' && r.includes('.')) return r;
  const a = tokenOrActor(r);
  return a?.uuid ?? r;
});
const PG = './perigos/perigos-actions.js';
const msPerigo = async (refs, id, opts = {}) => (await load(PG)).triggerHazard(msRefs(refs), id, opts);
const msNomes = async (raca = 'humano', { genero = '', quantos = 1 } = {}) => {
  const N = await load('./mestre/nomes-rules.js');
  if (!N.NAME_TABLES[raca]) throw new Error(`T20 Toolkit: raça "${raca}" sem tabela de nomes. Use: ${Object.keys(N.NAME_TABLES).join(', ')}.`);
  return N.rollNames(raca, { gender: genero, count: Math.max(1, Math.min(50, Math.floor(Number(quantos)) || 1)) });
};
const msRenomear = async (refs, opts = {}) => (await load(MS)).renameTokens(msRefs(refs), opts);
const msFimPerigo = async (refs, id) => (await load(PG)).endHazard(msRefs(refs), id);
const msPerseguir = async refs => (await load(PG)).setupChase(msRefs(refs));
const msEstendido = async (refs, opts = null) => {
  const E = await load('./perigos/estendido-actions.js');
  return opts ? E.startExtended(msRefs(refs), opts) : E.setupExtended(msRefs(refs));
};
const msJornada = async (refs, opts = null) => {
  const E = await load('./perigos/estendido-actions.js');
  if (!opts) return E.setupJourney(msRefs(refs));
  const { journeyTest } = await load('./perigos/estendido-rules.js');
  return E.startExtended(msRefs(refs), journeyTest(opts));
};
const msComplexo = async (refs, id = '', opts = {}) => {
  const C = await load('./perigos/complexos-actions.js');
  return id ? C.startComplexHazard(msRefs(refs), id, { extra: opts.percebeu ? msRefs(opts.percebeu) : [], size: Number(opts.tamanho) || 0 }) : C.setupComplex(msRefs(refs));
};
const msMasmorra = async (refs, opts = {}) => (await load('./perigos/masmorra-actions.js')).startDungeon(msRefs(refs), opts);
const msCartas = async (refs, opts) => { const C = await load('./perigos/cartas-actions.js'); return opts ? C.startCards(msRefs(refs), opts) : C.openCards(msRefs(refs)); };
const msTabela = async (id = 'nome') => (await load('./mestre/tabelas-rules.js')).drawTable(id);
const FR = './mestre/ferramentas-actions.js', CN = './dragao/cenas-actions.js', PC = './combate/posicao-actions.js', CR = './campanha/criaturas-actions.js';
const msFerramentas = async (refs = [], id = '') => (await load(FR)).openTools(msRefs(refs), id);
const msClima = async (id = '') => (await load('./mestre/cenario-actions.js')).setWeather(id);
const msObjeto = async (id, opts = {}) => (await load('./mestre/cenario-actions.js')).createObject(id, opts);
const msUteis = async lista => (await load(CN)).postChecks(lista);
const msAlinhamento = async (ref, atitude = '', motivo = '') => { const X = await load(CN), a = resolveActor(ref); return atitude ? X.addDeed(a, atitude, motivo) : X.alignOf(a); };
const msMarco = async (texto = '') => (await load(CN)).reachMilestone(texto);
const msReacoes = async (refs, ids) => (await load('./mestre/reacoes-ameaca.js')).addReactions(msRefs(refs), [].concat(ids));
const msProprio = async (refs = null, nome = '') => { const X = await load('./perigos/criador-actions.js'); return nome ? X.runHazard(msRefs(refs), nome) : X.customHazards(); };
const msOrg = async (nome = '', acao = '', x = '') => { const X = await load('./campanha/organizacoes-actions.js'); return acao ? X.orgDo(nome, acao, x) : X.orgList(); };
const msDanoMedio = async (formula, critico = 1) => (await load('./campanha/batalha-rules.js')).averageDamage(formula, critico);
const cbCobertura = async (ref, on = null) => (await load(PC)).toggleCover(resolveActor(ref), on);
const cbToken = ref => { const t = tokenOrActor(ref), doc = t?.document ?? t; return doc?.documentName === 'Actor' ? doc.getActiveTokens?.(false, true)?.[0] : doc; };
const cbFronte = async (ref, direcao) => (await load(PC)).setFacing(cbToken(ref), direcao);
const cbErguer = async (ref, lado = 'retaguarda') => (await load(PC)).raiseShield(cbToken(ref), lado);
const cbEscalar = async ref => (await load(PC)).climbCreature(resolveActor(ref));
const cbForma = async (ref, id = 'hibrida') => { const X = await load(CR), a = resolveActor(ref); return id ? X.takeForm(a, id) : X.revertForm(a); };
const cbAlimentar = async (ref, tipo = 'humanoide') => (await load(CR)).feed(resolveActor(ref), tipo);
const msInteligente = async categoria => (await load('./mestre/itens-actions.js')).rollSmartItem(categoria);
const msAmaldicoar = async (item, id = '') => { const X = await load('./mestre/itens-actions.js'); return id === false ? X.liftCurses(item) : X.curseItem(item, id); };
const cbActor = ref => { const a = ref?.actor ?? ref; if (!a) throw new Error('T20 Toolkit: informe o personagem.'); return a; };
const cbCritico = async (ref, opts = {}) => (await load('./combate/criticos-actions.js')).postCritical(cbActor(ref), opts);
const cbFalha = async (ref, valor = null) => (await load('./combate/criticos-actions.js')).postFumble(cbActor(ref), valor);
const cbDesafiar = async ref => (await load('./combate/morte-actions.js')).defyDeath(cbActor(ref));
const cbLesoes = async (ref, n) => { const X = await load('./combate/morte-actions.js'); return n === undefined ? X.injuriesOf(cbActor(ref)) : X.setInjuries(cbActor(ref), n); };
const msAventura = async (enredo = '') => {
  const A = await load('./mestre/aventura-rules.js');
  if (enredo && !A.PLOTS[enredo]) throw new Error(`T20 Toolkit: enredo desconhecido: ${enredo}. Use: ${Object.keys(A.PLOTS).join(', ')}.`);
  return A.drawAdventure(enredo);
};
const msLote = async (refs, opts = {}) => (await load(MS)).applyBatch(msRefs(refs), opts);
const msCondicao = async (refs, id, opts = {}) => (await load(MS)).conditionBatch(msRefs(refs), id, opts);
const msTeste = async (refs, opts = {}) => (await load(MS)).requestBatchTest(msRefs(refs), opts);
const msDescanso = async (refs = []) => (await load(MS)).restBatch(msRefs(refs));
const msEventos = async () => Object.entries((await load('./mestre/mestre-rules.js')).MESTRE_EVENTS).map(([nome, quando]) => ({ gancho: `t20Toolkit.${nome}`, quando }));

/* ---------- tabela da API ---------- */

/**
 * Monta a API. `base` traz o que o main.js já tem carregado (janelas do núcleo, regras, tema, relato da beta).
 * Cada linha: [caminho, função, ajuda, só do mestre?]. Valores que não são função entram como estão.
 */
export function apiEntries(base = {}) {
  const b = base;
  return [
    ['version', MODULE_VERSION, 'Versão do módulo.'],
    ['features', b.features, 'Catálogo das ferramentas (somente leitura).'],
    ['help', null, 'Lista no console tudo o que a API faz; devolve a lista.'],
    ['actor', resolveActor, 'actor(ref?) → ficha por nome, id, UUID ou token; sem nada, o token selecionado.'],

    ['open', openSheet, 'open({ actor? }) abre a ficha, onde ficam os botões das ferramentas.'],
    ['home.open', openSheet, 'O mesmo que open (nome antigo).'],
    ['hub.open', openSheet, 'O mesmo que open (nome antigo).'],
    ['planner.open', opener('./planner/planner-app.js', 'openPlanner'), 'Planejador de criação e níveis.'],
    ['leveler.open', opener('./planner/planner-app.js', 'openPlanner'), 'O mesmo que planner.open.'],
    ['planner.duplicados', async actor => (await load('./planner/duplicates.js')).removeDuplicates(resolveActor(actor)), 'duplicados(actor?) acha poderes e magias repetidos na ficha, mostra a lista e remove as cópias se você confirmar.'],
    ['buscador.open', opener('./buscador/buscador-app.js', 'openBuscador'), 'Buscador de Magias.'],
    ['buscador.profiles', actor => b.casterContext(resolveActor(actor)), 'profiles(actor?) → perfis de conjurador da ficha.'],
    ['buscador.index', call('./core/spell-index.js', 'getSpellIndex'), 'Índice de magias dos compêndios.'],
    ['buscador.invalidate', b.reloadCompendiums, 'Relê os compêndios de magias.'],
    ['grimorio.open', opener('./grimorio/grimorio-app.js', 'openGrimorio'), 'Grimório do Mago.'],
    ['grimorio.read', actor => b.readGrimorio(resolveActor(actor)), 'read(actor?) → estado do Grimório.'],
    ['grimorio.situacao', async actor => (await load('./grimorio/grimorio-state.js')).grimorioState(resolveActor(actor)), 'situacao(actor?) → nunca, ok, danificado, destruido ou perdido: o item de grimório no inventário.'],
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
    ['fabricacao.avariar', async item => (await load('./fabricacao/avaria-actions.js')).damageItem(item), 'avariar(item) deixa avariado (−5); de novo, destruído (Ameaças de Arton p. 375).'],
    ['fabricacao.restaurar', async item => (await load('./fabricacao/avaria-actions.js')).restoreItem(item), 'restaurar(item) tira a condição avariado ou destruído.'],
    ['fabricacao.clearFood', clearFood, 'clearFood(actor?) encerra as refeições do dia.'],
    ['fabricacao.servico', servico, "servico(actor, 'stay'|'fare'|'healer'|'spell', { stay: 'comum'|'confortavel'|'luxuosa', care, fare: 'terrestre'|'maritima'|'aerea'|'mensageiro', km, pm }) paga o serviço; a estadia já faz o descanso."],
    ['fabricacao.ajudas', ajudas, "ajudas(actor) lista os contatos e preparos da aba Trabalho: [{ id, title, label, ok }]."],
    ['fabricacao.ajuda', ajuda, "ajuda(actor, id) executa um deles: 'hire', 'extract', 'gossip', 'track', 'medicine', 'marry', 'wedding' e os dos poderes da ficha."],
    ['fabricacao.parceiro', parceiroCena, "parceiro(actor, { type: 'combatente', level: 'iniciante'|'veterano'|'mestre', skills }) dá um parceiro até o fim da cena; sem type, pergunta."],
    ['fabricacao.psicografia', psicografia, "psicografia(actor) escolhe uma magia divina desconhecida e fabrica o pergaminho (CD +5)."],
    ['fabricacao.craftList', craftList, 'craftList(actor, [{ uuid } | { spellId, kind: pergaminho|pocao }, two?, fast?], { pay, advance }) fabrica a lista e posta um cartão.'],

    ['golpe.open', opener('./golpe/golpe-app.js', 'openGolpe'), 'Golpe Pessoal.'],
    ['missas.open', opener('./missas/missas-app.js', 'openMissas'), "Celebrar Missa ({ actor, pick: 'bencao' })."],
    ['missas.lista', missasLista, 'lista() → as Missas do Toolkit (id, nome, livro, texto).'],
    ['missas.conhecidas', missasConhecidas, 'conhecidas(actor?) → Missas que o celebrante conhece, o limite de pessoas, dobro e itens.'],
    ['missas.celebrar', missasCelebrar, "celebrar(actor, { missas: ['bencao', 'escudo'], participantes: [actor ou token…], catedral?, cajado?, incenso?, poder? }) celebra e posta o cartão."],
    ['missas.ativas', missasAtivas, 'ativas(actor?) → Missas que valem na ficha: [{ id, nome, celebrante, usos, ate }].'],
    ['missas.superar', call(MIS, 'superar'), 'superar(messageId) soma +1d6 (Superar as Limitações) no teste de d20 da mensagem.'],
    ['missas.compartilhar', missasCompartilhar, 'compartilhar(actor?) usa o poder de Compartilhar Milagre por 1 rodada.'],
    ['missas.desfazer', call(MIS, 'undoMissa'), 'desfazer(messageId) desfaz a Missa do cartão (efeitos, PV/PM temporários e T$).'],
    ['missas.eventos', missasEventos, 'eventos() → ganchos t20Toolkit.* das Missas.'],
    ['amigo.open', opener('./amigo/amigo-app.js', 'openAmigo'), 'Melhor Amigo do Treinador.'],
    ['amigo.lista', amigoLista, 'lista(treinador?) → melhores amigos ligados: [{ id, nome, tipo, parceiro, nivelParceiro, truques, vagas }].'],
    ['amigo.aprender', amigoAprender, "aprender(amigo, 'sopro') ensina um truque (pergunta a escolha, se houver)."],
    ['amigo.direcionar', amigoDirecionar, 'direcionar(amigo, { ataque? }) gasta 2 PM do treinador e soma o Carisma dele no próximo teste do amigo.'],
    ['amigo.atualizar', amigoAtualizar, 'atualizar(amigo) refaz nível, Defesa, CDs e o bônus de parceiro pelo treinador.'],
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
    ['grupo.papel', grupoPapel, "papel(actor, 'xerife', pericia?) dá um papel do grupo (regra opcional); '' tira, sem nada abre a janela."],
    ['grupo.objetivo', grupoObjetivo, "objetivo(actor, acao?) abre o objetivo heroico (regra opcional) ou faz a ação: 'beneficio', 'penalidade', 'fimDaAventura'."],
    ['grupo.heroico', grupoHeroico, "heroico(actor, acao?) abre os pontos heroicos (regra opcional) ou faz a ação: 'ponto', 'protecao', 'pv', 'pm'; heroico(null, 'sessao') começa a sessão."],
    ['grupo.vinculos', grupoVinculos, 'vinculos(actor, lista?) abre os vínculos (regra opcional) ou grava [{ nome, emocoes }].'],
    ['grupo.indole', grupoIndole, "indole(actor, acao?, id?) abre a índole (regra opcional) ou faz a ação: 'escolher' (com o id), 'virtude', 'violacao', 'pm', 'especial', 'premio' (1 PM por interpretação, mestre); indole(null, 'sessao') começa a sessão."],
    ['grupo.atividade', grupoAtividade, "atividade(actor, 'hynne', { pericia?, junto? }) faz uma atividade na cidade (regra opcional): cobra, dá o bônus até o fim da aventura e gasta o contador, a menos que seja junto de outro personagem."],
    ['grupo.lider', grupoLider, "lider(actor, { [idDoAtor]: bonus }?) escolhe o líder do grupo (regra opcional) e divide a Iniciativa; '' tira, sem nada abre a janela.", true],
    ['grupo.pmDaBase', grupoPmDaBase, 'pmDaBase(actor, n?) usa PM da base do grupo (regra opcional).'],
    ['grupo.reputacao', grupoReputacao, 'reputacao(alvo?, { valor, hostil }?) abre a reputação do grupo (regra opcional) ou cria uma entrada.', true],
    ['grupo.add', grupoAdd, 'add(actor) põe no grupo.', true],
    ['grupo.remove', grupoRemove, 'remove(actor) tira do grupo.', true],
    ['grupo.rest', grupoRest, 'rest() abre o descanso do sistema com todo o grupo.', true],
    ['grupo.rollTest', rollTest, "rollTest(actor, 'luta', { cd, dialog }) rola a perícia direto (dialog: true abre a janela de aprimoramentos) e posta o veredito."],
    ['grupo.requestTest', requestTest, "requestTest({ skill: 'perc', cd, actors, secret }) pede o teste aos jogadores.", true],
    ['grupo.rollTreasure', treasure, 'rollTreasure({ nd, kind, count, post, deliver, actor }) rola a Tabela 8-1.'],

    ['encontros.open', opener('./encontros/encontros-app.js', 'openEncontros'), 'Encontros.'],
    ['encontros.list', encontrosList, 'list() → encontros salvos.', true],
    ['encontros.summary', encontrosSummary, "summary(nome ou entradas, { level, characters, mode: 'criatura'|'encontro' }) → ND, dificuldade e XP."],
    ['encontros.place', encontrosPlace, 'place(nome ou entradas, { hidden, combat }) põe os tokens na cena.', true],
    ['encontros.outraRaca', encontrosRace, 'outraRaca(ator ou uuid, raça, { choice, from }) → cópia da ameaça com a raça trocada (Guia de NPCs, p. 67–68).', true],
    ['encontros.awardXp', encontrosXp, "awardXp(nome ou entradas, { outcome, mode: 'criatura'|'encontro' }) dá a XP ao grupo.", true],
    ['encontros.chefe', async (ref, opts = {}) => (await load(E)).makeChefe(resolveActor(ref), opts), "chefe(ameaça, { arena, recursos }) cria a cópia Chefe Final; { arquetipo: 'fonte', fonte, emanacao } ou { arquetipo: 'modular', partes: [3 a 5] } usam os arquétipos do Bestiário p. 175.", true],
    ['encontros.estagio', encontrosStage, "estagio(chefe, 1|2|3, { alvos, energia: 'fogo', resist: 'refl' }) posta o estágio da emanação do Mestre da Fonte (Bestiário p. 176).", true],
    ['encontros.fonte', encontrosSource, 'fonte(chefe, { alvos }) posta o teste contra a fonte de poder; fonte(chefe, { desabilitada: true }) encerra a emanação.', true],
    ['encontros.recursos', encontrosResources, 'recursos(nome ou entradas) sorteia o recurso natural de cada ameaça (Ameaças de Arton p. 401).', true],
    ['encontros.aleatorio', async (opts = {}) => (await load(E)).rollRandomEncounter(opts), 'aleatorio({ misses: 0, level: 1 }) rola o dado de encontro e a linha da tabela (Ameaças de Arton p. 422).', true],

    ['mesa.undo', mesaUndo, 'undo(mensagem?) desfaz o cartão de dano (sem nada: o último).'],

    ['eventos.lista', eventList, 'lista() → ganchos t20Toolkit.* que as automações e outros módulos podem ouvir.'],
    ['eventos.relogio', call(EV, 'clock'), 'relogio() → { cena, inicio, dia, combate, rodada }.'],
    ['eventos.ler', eventRead, 'ler(mensagem?) → como o Toolkit leu a rolagem (tipo, perícia, total, crítico, alvos); sem nada, a última.'],
    ['eventos.registro', call(EV, 'eventLog'), 'registro() → últimos eventos disparados neste cliente.'],
    ['eventos.encerrarCena', call(EV, 'endScene'), 'encerrarCena() tira os efeitos de cena (personagens e NPCs), posta o cartão e dispara t20Toolkit.sceneEnd.', true],
    ['eventos.passarDias', call(EV, 'passDays'), 'passarDias(n = 1) avança o relógio do mundo e dispara t20Toolkit.dayPass.', true],
    ['temporarios.conceder', tmpConceder, "conceder(actor, { nome, pv?, pm?, expira: 'cena'|'dia'|'aventura'|'efeito'|'manual', dias?, efeito?, soma? }) dá PV/PM temporários sem acumular (fica o maior) e anota a fonte."],
    ['temporarios.fontes', tmpFontes, 'fontes(actor?) → de onde vieram os temporários e quando vencem: [{ id, nome, pv, pm, expira, texto }].'],
    ['temporarios.vencer', tmpVencer, "vencer(actor, 'cena'|'dia'|'aventura'|'tudo') faz as fontes daquele tipo vencerem (o que já foi gasto não volta)."],
    ['temporarios.limpar', tmpLimpar, "limpar(actor, 'pv'|'pm'?) zera os temporários (de um recurso ou dos dois) e apaga as fontes."],
    ['temporarios.fimDaAventura', call(TMP, 'endAdventure'), 'fimDaAventura() vence as fontes "até o fim da aventura" (Ala dos Criados) em todas as fichas.', true],
    ['temporarios.eventos', tmpEventos, 'eventos() → ganchos t20Toolkit.* dos temporários.'],
    ['usos.usar', usesSpend, "usar(actor, 'chave', { per: 'cena'|'dia'|'rodada', max: 1 }) → { ok, used, left }; ok false quando esgotou."],
    ['usos.restam', usesLeftOf, "restam(actor, 'chave', { per, max }) → usos que sobram no período."],
    ['usos.gastos', usesUsedOf, "gastos(actor, 'chave', per?) → usos gastos no período atual."],
    ['usos.zerar', usesReset, "zerar(actor, 'chave'?) zera um contador (ou todos)."],

    ['testes.pedirResistencia', call(TS, 'requestSaveFromMessage'), 'pedirResistencia(mensagem?, { alvos? }) põe no chat o pedido de resistência do cartão do item (sem nada: o último com resistência).'],
    ['testes.rolarNpcs', call(TS, 'rollNpcSaves'), 'rolarNpcs(idDaMensagem) rola a resistência dos alvos sem dono jogador.', true],
    ['testes.aplicarTodos', call(TS, 'applyAll'), 'aplicarTodos(idDaMensagem) aplica dano e efeitos em quem já rolou.', true],
    ['testes.oposto', testesOposto, "oposto({ actor?, target?, pair: 'enganar' } ou { skill: 'furt', targetSkill: 'perc' } ou { maneuver: 'derrubar' }) posta um teste oposto."],
    ['testes.capanga', async (actor, on = true) => (await load(TS)).setMinion(resolveActor(actor), on), 'capanga(actor, true|false|null) marca a ficha como capanga (falha automática em resistência e teste oposto, STR DB #219); null volta a valer o nome ("capanga" no nome já conta).'],
    ['testes.pares', testesPares, 'pares() → pares comuns de teste oposto (ids para oposto({ pair })).'],
    ['testes.eventos', testesEventos, 'eventos() → ganchos t20Toolkit.* desta fase (saveRequest, saveResult, saveApplied, opposedResult).'],

    ['condicoes.aplicar', condAplicar, "aplicar(actor ou token, 'abalado', { duracao: '1d4 rodadas' | '1 dia' | 'cena' | 'até o fim do seu próximo turno', origem?, ignorarImunidade? }) → { applied, immune? }."],
    ['condicoes.remover', condRemover, "remover(actor ou token, 'emchamas') tira a condição; devolve quantos efeitos saíram. Só o dono da ficha ou o mestre."],
    ['condicoes.ativas', condAtivas, 'ativas(actor ou token) → [{ id, name, turn }] condições do personagem.'],
    ['condicoes.imunizar', condImunizar, "imunizar(actor, 'abalado', { per: 'cena'|'dia'|'rodada' }) imunidade temporária até o fim do período. Só o dono da ficha ou o mestre."],
    ['condicoes.imune', condImune, "imune(actor, 'abalado') → true enquanto a imunidade temporária vale."],
    ['condicoes.duracao', condDuracao, "duracao('1d4 rodadas') → como o Toolkit lê a duração (rodadas, turno, cena, dia, segundos)."],
    ['condicoes.duracoes', condDuracoes, 'duracoes(actor ou token) → [{ id, name, condition, left }] efeitos com fim marcado e quanto falta de cada um.'],
    ['condicoes.mudarDuracao', condMudar, "mudarDuracao(actor ou token, id do efeito ou da condição, '3 rodadas') troca a duração a partir de agora."],
    ['condicoes.janelaDuracoes', danoDuracoes, 'janelaDuracoes(actor) abre a lista dos efeitos com o que falta de cada um, para trocar.'],
    ['dano.defesas', danoDefesas, 'defesas(actor) abre a janela Defesas: fortificação, chance de falha, camuflagem e o que a criatura ignora.'],
    ['dano.ler', danoLer, 'ler(actor) → [[rótulo, texto]] defesas que o Toolkit achou na ficha.'],
    ['dano.somar', danoSomar, "somar(actor, { fortificacao: 25, falha, falhaTudo, camuflagem: 'leve'|'total', ignora: ['critico', 'fogo'], semDano: ['fogo'], rdMagica }) grava defesas à mão."],
    ['melhorias.ativar', melAtivar, "ativar(item ou UUID, 'frightful'?) ativa um encanto do item; sem a chave, posta o cartão com os que ele tem."],
    ['condicoes.estabilizar', condEstabilizar, "estabilizar(alvo, curandeiro?) rola Cura (CD 15) de quem cura (sem ele: o token selecionado ou o seu personagem); passou: tira o sangrando. → { passed, total }."],
    ['condicoes.turno', condTurno, 'turno() → condições com efeito no início do turno (Em Chamas, Sangrando, Confuso).'],
    ['condicoes.varrer', call(CD, 'sweepDurations'), 'varrer() apaga agora os efeitos cuja duração acabou.', true],
    ['condicoes.eventos', condEventos, 'eventos() → ganchos t20Toolkit.* desta fase (conditionApplied, conditionRemoved, conditionTurn, effectsExpired).'],
    ['ataques.resultado', atResultado, 'resultado(mensagem?) → por alvo: Defesa, acertou/errou/crítico e se o dano já foi aplicado (sem nada: o último cartão de ataque).'],
    ['ataques.aplicar', call(AT, 'applyToTarget'), 'aplicar(idDaMensagem, idDoToken, mult = 1, { forcar }) aplica o dano do cartão (0.5 metade, 2 dobro, -1 cura) pelo sistema (RD, imunidade).'],
    ['ataques.aplicarAcertos', call(AT, 'applyHits'), 'aplicarAcertos(idDaMensagem) aplica o dano inteiro em quem foi acertado e ainda não recebeu.'],
    ['ataques.alvos', call(AT, 'setTargetsNow'), 'alvos(idDaMensagem) troca os alvos do cartão pelos marcados agora (antes de aplicar).'],
    ['ataques.estimar', atEstimar, 'estimar(mensagem, actor ou token, mult = 1) → { damage, loss, heal, rd, immune, vulnerable } sem aplicar.'],
    ['ataques.eventos', atEventos, 'eventos() → ganchos t20Toolkit.* desta fase (attackResolved, damageApplied, downed).'],

    ['magias.custo', mgCusto, "custo(actor, magia, { aprimoramentos: [{ cost, qty }], ajuste, metade }) → { total, truque, ok, short, over, limit } sem lançar."],
    ['magias.ativas', mgAtivas, 'ativas(actor?) → conjurações com duração de quem lançou (id, nome, duração, alvos).'],
    ['magias.encerrar', mgEncerrar, 'encerrar(actor, id) encerra a conjuração: apaga os efeitos e o molde dela em todos os alvos.'],
    ['magias.sustentadas', mgSustentadas, 'sustentadas(actor?) → o que o personagem sustenta agora (pede 1 PM no início do turno).'],
    ['magias.area', mgArea, 'area(molde?) → tokens dentro do molde (sem nada: o último molde da cena).'],
    ['magias.eventos', mgEventos, 'eventos() → ganchos t20Toolkit.* desta fase (castStart, castEnd, sustainPaid, areaTargets).'],
    ['poderes.usos', rgUsos, 'usos(actor?) → poderes com limite por rodada, cena ou dia e quantos usos restam.'],
    ['poderes.limite', rgLimite, "limite(actor, poder, { max: 1, per: 'rodada'|'cena'|'dia' }) troca o limite (null volta a ler o texto; false desliga)."],
    ['poderes.gastos', rgGastos, 'gastos(actor, poder, n) corrige os usos gastos no período atual (0 libera).'],
    ['poderes.registro', rgLista, 'registro() → entradas do registro de poderes (gatilho + condição + efeito, ou marcar na janela).'],
    ['poderes.registrar', call(RG, 'registerEntry'), "registrar({ id, poder, gatilho, quando, efeito: { tipo: 'recuperar'|'condicao'|'nota', ... }, limite }, { salvar }) — salvar: true (mestre) vale para a mesa toda."],
    ['poderes.desregistrar', call(RG, 'unregisterEntry'), 'desregistrar(id) tira uma entrada registrada (as do Toolkit voltam ao recarregar).'],
    ['poderes.disparar', rgDisparar, "disparar('critico', actor) dispara um gatilho do registro à mão (para testar uma entrada)."],
    ['poderes.ajuda', rgAjuda, 'ajuda() → gatilhos, condições e tipos de efeito que o registro aceita.'],
    ['poderes.eventos', rgEventos, 'eventos() → ganchos t20Toolkit.* do registro (powerTriggered, reactionOffered, reactionUsed).'],
    ['poderes.reacoes', rcLista, 'reacoes(actor) → poderes de Reação da ficha e o gatilho que o Toolkit acompanha (atacado, atingido, danoSofrido, acerto, magia, resistencia...; manual = lembrete, com o texto de quando usar).'],
    ['poderes.reacao', rcDefinir, "reacao(actor, poder, { gatilho: 'atingido', corpo, alcance, reduzir: 'metade' }) troca o gatilho lido do texto (false: não perguntar; null: volta ao texto)."],
    ['poderes.corrigirDistincoes', dtCorrigir, 'corrigirDistincoes(actor) → confere os poderes, magias, itens e a raça vindos dos compêndios do sistema e corrige o que não bate com o texto: [{ item, texto }].'],
    ['poderes.reagir', rcReagir, "reagir(actor, { trigger: 'danoSofrido', loss: 8 }) (mestre) pergunta as reações que valem, como se aquilo tivesse acontecido."],
    ['viagem.open', opener('./viagem/viagem-app.js', 'openViagem'), "Viagem e perigos: jornada, perigos em andamento e acampamento. open({ tab: 'perigos' }) abre noutra aba."],
    ['cenas.open', opener('./jornada/cenas-app.js', 'openCenas'), 'Cenas de aventura: batalha em massa, viagem, perseguição, navios, arena, masmorra e desastres, com quem participa. open({ uuids }) já marca as criaturas.', true],
    ['batalha.open', opener('./campanha/batalha-app.js', 'openBatalha'), 'Batalha em massa: abre a que está em andamento ou, sem nenhuma, a montagem (mestre). open({ nova: true }) monta outra.'],
    ['parceiros.open', opener('./parceiros/parceiros-app.js', 'openParceiros'), 'Parceiros do personagem: quem acompanha, quem ficou na base e o limite.'],
    ['diario.open', opener('./diario/diario-app.js', 'openDiario'), 'Diário da campanha: sessões, pessoas, lugares e pendências.'],
    ['mestre.open', opener('./mestre/mestre-app.js', 'openMestre'), 'Painel do Mestre: todos da cena, lote, ritmo, pedidos e Desfazer.', true],
    ['mestre.criaturas', call(MS, 'panelRows'), 'criaturas() → linhas do painel (tokens da cena e membros do grupo fora dela) com PV, PM, Defesa e condições.'],
    ['mestre.lote', msLote, "lote(alvos, { modo: 'dano'|'metade'|'dobro'|'cura'|'pmMenos'|'pmMais', valor: '12' ou '2d6+3', tipo: 'fogo' }) aplica em todos (uma rolagem só).", true],
    ['mestre.condicao', msCondicao, "condicao(alvos, 'abalado', { acao: 'aplicar'|'remover', duracao: '1d4 rodadas' }) em lote.", true],
    ['mestre.teste', msTeste, "teste(alvos, { skill: 'vont', cd: 15, secret }) pede o teste (perícia ou resistência) às fichas.", true],
    ['mestre.perigo', msPerigo, "perigo(alvos, 'queda', { metros: 9 }) dispara uma armadilha, um perigo do ambiente ou uma doença (ids em perigos/perigos-rules.js).", true],
    ['mestre.nomes', msNomes, "nomes('elfo', { genero: 'f'|'m', quantos: 5 }) → nomes sorteados. Raças: humano, anao, dahllan, elfo, goblin, hynne, lefou, minotauro, qareen, sereia, silfide, trog."],
    ['mestre.renomear', msRenomear, "renomear(alvos, { raca: 'goblin', genero }) dá um nome sorteado a cada token de NPC.", true],
    ['mestre.encerrarPerigo', msFimPerigo, "encerrarPerigo(alvos, 'fome') apaga o andamento e as condições de um perigo que se repete ou de uma doença.", true],
    ['mestre.perseguicao', msPerseguir, 'perseguicao(alvos) monta uma perseguição com as criaturas.', true],
    ['mestre.testeEstendido', msEstendido, "testeEstendido(alvos, { title, cd: 20, need: 5, skills: ['sobr'], step, failStep, damage: '3d6' }) posta o teste estendido; sem opções abre a janela; sem skills é aberto.", true],
    ['mestre.jornada', msJornada, "jornada(alvos, { need: 3|5|7, cd: 15|20|25|30 }) posta a Jornada pelos ermos (teste estendido aberto); sem opções abre a janela.", true],
    ['mestre.perigoComplexo', msComplexo, "perigoComplexo(alvos, 'avalanche'|'sala'|'tempestade'|'vento'|'pantano'|'cataclismo'|'biblioteca'|'briga'|'ciclone'|'construcao'|'grama'|'esgoto'|'labirinto'|'naufragio'|'pesquisa'|'areia', { percebeu: alvos, tamanho: 0 }) posta o perigo por rodadas; tamanho é a posição na lista de tamanhos; sem o nome abre a janela.", true],
    ['mestre.lugar', async (id = '') => (await load('./mestre/lugares-actions.js')).setPlace(id), "lugar('caos'|'vectora'|'salistick'|'galrasia') marca o lugar na cena vista (Atlas de Arton); lugar() tira.", true],
    ['mestre.masmorra', msMasmorra, 'masmorra(alvos, { nome }) posta o cartão de exploração: encontro, barulho, tempo e noite de sono.', true],
    ['mestre.contador', msContador, "contador() lista os contadores da aventura; contador(nome, -1) muda; contador(nome, { valor, sessao, atividade, publico, nota }) cria.", true],
    ['mestre.batalha', msBatalha, "batalha(alvos, { title, size, limit, exercito, aliados: { nome, guerra, mod, pontos }, inimigos }) posta o cartão da batalha; sem opções abre a janela. exercito: texto com uma linha por inimigo, 'Nome | Defesa | Resistências | Ataque'. Tamanhos: escaramuca, pequena, media, grande, epica.", true],
    ['mestre.cartas', msCartas, "cartas(alvos, { naipes, camaras }) posta a masmorra de cartas; sem opções abre a janela. Naipes: copas, ouros, espadas, paus.", true],
    ['mestre.ferramentas', msFerramentas, "ferramentas(alvos, id?) abre Mais ferramentas ou vai direto a uma: 'viagem', 'arena', 'wyrt', 'naval', 'acampamento', 'testes', 'montaria', 'licantropo', 'vampiro', 'masaru', 'estilhas', 'kumshrak', 'reacoes', 'criador', 'organizacoes', 'candehssa'...", true],
    ['mestre.clima', msClima, "clima('chuva'?) põe o clima na cena vista; clima('') tira.", true],
    ['mestre.objeto', msObjeto, "objeto('porta', { magic: 'menor'|'medio'|'maior', moving, count }) cria a ficha do objeto com Defesa, RD e PV.", true],
    ['mestre.testesUteis', msUteis, "testesUteis([{ skill: 'atle', cd: 20, action: 'movimento', text: 'derruba o lustre' }]) posta o que dá para tentar na cena.", true],
    ['mestre.alinhamento', msAlinhamento, "alinhamento(actor, 'leal'|'caotico'|'bondoso'|'maligno'?, motivo?) anota uma atitude; sem ela, devolve o alinhamento.", true],
    ['mestre.marco', msMarco, "marco('texto') avisa o marco e deixa o grupo pronto para subir de nível.", true],
    ['mestre.reacoes', msReacoes, "reacoes(alvos, ['revidar', 'castigo']) põe reações ameaçadoras na ficha das ameaças.", true],
    ['mestre.perigoProprio', msProprio, "perigoProprio() lista os seus perigos; perigoProprio(alvos, nome) começa um deles.", true],
    ['mestre.organizacao', msOrg, "organizacao() → organizações do mundo; organizacao(nome, 'arregimentar'|'convocar'|'expandir'|'mudar'|'reformar', x?) faz a ação.", true],
    ['mestre.danoMedio', msDanoMedio, "danoMedio('2d10+25', 3) → dano médio (Guerra Artoniana p. 375); o segundo número é o multiplicador do crítico."],
    ['mestre.tabela', msTabela, "tabela('taverna') sorteia uma tabela de improviso → { label, text }. 'nome' é o nome da taverna.", true],
    ['mestre.itemInteligente', msInteligente, "itemInteligente('menor'|'medio'|'maior'|'artefato') sorteia atributos, sentidos, poderes, PM e ego.", true],
    ['mestre.amaldicoar', msAmaldicoar, "amaldicoar(item, 'temeraria'?) põe uma maldição no item (sem nome: sorteia); amaldicoar(item, false) tira todas.", true],
    ['combate.critico', cbCritico, "critico(alvo, { mirar: 'perna'|'braco'|'tronco'|'cabeca', tipos: ['corte'], mult: 2 }) sorteia um efeito crítico."],
    ['combate.cobertura', cbCobertura, "cobertura(actor, true|false?) liga ou desliga a cobertura leve (+5 na Defesa)."],
    ['combate.fronte', cbFronte, "fronte(token, 'n'|'l'|'s'|'o') vira o token (regra opcional Posicionamento)."],
    ['combate.erguerEscudo', cbErguer, "erguerEscudo(token, 'retaguarda'|'direita') cobre mais um lado até o próximo turno."],
    ['combate.escalar', cbEscalar, "escalar(actor) pede o teste para escalar a criatura marcada como alvo (regra opcional)."],
    ['combate.forma', cbForma, "forma(actor, 'hibrida'|'lobo') põe a forma do licantropo; forma(actor, '') volta ao normal."],
    ['combate.alimentar', cbAlimentar, "alimentar(actor, 'humanoide'|'animal'|'espirito'|'monstro') registra a refeição do vampiro."],
    ['combate.falha', cbFalha, 'falha(actor, valor?) rola (ou usa o valor 1 a 100) na tabela de falhas críticas.'],
    ['combate.desafiar', cbDesafiar, 'desafiar(actor) desafia a morte até o fim da cena (regra opcional).'],
    ['combate.lesoes', cbLesoes, 'lesoes(actor, n?) → quantas lesões tem; com n, deixa a ficha com n lesões.'],
    ['mestre.vectora', async (refs, id = '', opts = {}) => { const V = await load('./mestre/vectora-actions.js'); return id === 'encontro' ? V.dayEncounter(opts) : id ? V.runIncursion(msRefs(refs), id) : V.openVectora(msRefs(refs)); }, "vectora(alvos) abre a janela; vectora(alvos, 'milicia'|'catedral'|'garganta') rola a incursão com as melhores chances; vectora([], 'encontro', { force }) rola o encontro do dia (Uma Visita a Vectora).", true],
    ['mestre.aventura', msAventura, "aventura(enredo?) → enredo e cartas sorteadas. Enredos: trabalho, jornada, resgate, perseguicao, conflito, diplomacia, misterio."],
    ['mestre.descanso', msDescanso, 'descanso(alvos?) abre o descanso do sistema com os personagens (sem nada: o grupo).', true],
    ['mestre.fila', call(MS, 'pendingQueue'), 'fila() → pedidos que os jogadores fizeram sem mestre conectado.'],
    ['mestre.executarFila', call(MS, 'runQueue'), 'executarFila(userId, ids?, { recusar }) faz (ou recusa) os pedidos de um jogador.', true],
    ['mestre.executarTudo', call(MS, 'runAllQueues'), 'executarTudo() faz todos os pedidos da fila.', true],
    ['mestre.historico', call(MS, 'historyList'), 'historico() → últimas mudanças de PV, PM e efeitos (mestre ativo), mais nova primeiro.'],
    ['mestre.desfazer', call(MS, 'undoLast'), 'desfazer(id?) desfaz a última aplicação (ou a escolhida do histórico).', true],
    ['mestre.combate', call(MS, 'combatLog'), 'combate() → registro do combate atual: dano sofrido e causado, curas, PM e quedas por personagem.'],
    ['mestre.eventos', msEventos, 'eventos() → ganchos t20Toolkit.* desta fase (queueAdded, queueRun, batchApplied, combatSummary, undone).'],

    ['bases.open', opener('./bases/bases-app.js', 'openBases'), 'open({ baseId?, nova? }) → ficha da base; nova: true cria uma.'],
    ['bases.list', basesList, 'list() → bases que você enxerga.'],
    ['negocios.open', opener('./negocios/negocios-app.js', 'openNegocios'), 'open({ id?, nova? }) → ficha do negócio; nova: true abre um novo.'],
    ['negocios.list', negociosList, 'list(actor?) → negócios (de um personagem, se passar).'],
    ['dominios.open', opener('./dominios/dominios-app.js', 'openDominios'), 'open({ id?, nova? }) → ficha do domínio; nova: true funda um novo.'],
    ['dominios.list', dominiosList, 'list() → domínios do mundo.'],

    ['regras.open', b.openRegras, 'Regras da mesa.', true],
    ['regras.setup', b.setupRegras, 'Configuração guiada.', true],
    ['regras.get', b.getTableRules, 'get() → regras da mesa ativas.'],
    ['homebrew.open', opener('./homebrew/homebrew-app.js', 'openHomebrew'), 'Homebrew do mestre.', true],
    ['automacoes.open', opener('./poderes/painel-app.js', 'openPainel'), 'Automações: contadores e efeitos temporários da ficha.'],
    ['theme.get', b.getToolkitTheme, 'Tema atual.'],
    ['theme.set', b.setToolkitTheme, "set('light'|'dark'|'foundry')."],
    ['theme.preset', b.getToolkitPreset, 'preset() → preset de cores atual.'],
    ['theme.setPreset', b.setToolkitPreset, "setPreset('tormenta20'|'foundry'|'fim'|…|'minha') → troca a cor (só sua); 'minha' é a Minha paleta."],
    ['theme.panel', b.openAppearance, 'Painel Aparência (cores, cabeçalho e modo).'],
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
