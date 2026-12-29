/**
 * Melhor amigo do Treinador na mesa (regras em amigo-rules.js; Heróis de Arton p. 17 a 21).
 *
 * A ficha do amigo é um personagem comum com `flags.t20-toolkit.amigo` = { treinador: uuid, tipo, tamanho, parceiro,
 * pericias (do Ajudante), perto }. O mestre ativo mantém nela o que depende do treinador (`syncFriend`): nível, Carisma na Defesa, Treino
 * Intensivo e CDs; e na ficha do treinador, o bônus de parceiro. O amigo não tem PM: a ficha mostra e gasta os do
 * treinador. As reações que envolvem as duas fichas (Amigo Protetor, Comando Defensivo) e o atordoamento quando o amigo
 * morre também ficam aqui.
 */
import { MODULE_ID } from '../../constants.js';
import { actorClasses, actorLevel, actorPowers, escapeHtml, fold, hasPower } from '../core/t20.js';
import { hookName } from '../core/events-rules.js';
import { spendActorUse, usesLeft } from '../core/events.js';
import { gmCall, isActiveGM, registerClientAction, registerGmAction, sendToUsers } from '../core/socket.js';
import { supplementPack } from '../core/supplements.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { applyCondition, applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { PARTNERS, helperSkills, partnerEffect } from '../fabricacao/ajudas-rules.js';
import { askForm, note, selectField } from '../mestre/ferramentas-actions.js';
import { oneUse, rollSkill } from '../poderes/efeitos-actions.js';
import { SETTING_REACTIONS, SETTING_REACTION_TIME, distance, reactionUser } from '../poderes/reacoes.js';
import { promptSeconds } from '../poderes/reacoes-rules.js';
import { postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import {
  ATTRS, BOOK, BREATHS, DAMAGE, FRIEND_CLASS, INTENSIVE, MANEUVERS, SIZES, SKILLS, TOKEN_SIZE, TRAINER, TYPES,
  creationProblems, dcBonus, friendLevel, maxFriends, naturalWeapons, partnerLevel, protectorSplit, tier, trickById, trickLimit, trickMissing, trickOfName, trickSlots
} from './amigo-rules.js';

const log = error => console.error('[T20 Toolkit] Melhor amigo:', error);
export const FLAG = 'amigo';
const DEFENSE = 'amigoDefesa', PARTNER = 'amigoParceiro', TRICK_ITEM = 'amigoTruque', ASK = 'amigo.pergunta';
const SHORT_RANGE = 9;
const num = v => Number(v) || 0;
const flag = (doc, key) => doc?.flags?.[MODULE_ID]?.[key];
const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };
const change = (key, value, mode = 2) => ({ key, mode, value: String(value), priority: null });
const attr = (actor, key) => num(actor?.system?.atributos?.[key]?.value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- quem é quem ---------- */

export const friendData = actor => flag(actor, FLAG) ?? null;
export const isFriend = actor => !!friendData(actor)?.treinador;
export function trainerOf(friend) {
  const uuid = friendData(friend)?.treinador;
  if (!uuid) return null;
  try { return globalThis.fromUuidSync?.(uuid, { strict: false }) ?? null; } catch { return null; }
}
export const friendsOf = trainer => (trainer ? [...(game.actors ?? [])].filter(a => friendData(a)?.treinador === trainer.uuid) : []);
export const trainerLevel = actor => actorClasses(actor).find(c => c.key === TRAINER)?.level ?? 0;
const hasIntensive = actor => actorPowers(actor).some(p => fold(p.name).startsWith('treino intensivo'));
const taughtCount = actor => actorPowers(actor).filter(p => fold(p.name).startsWith('ensinar truque')).length;
export const friendLimit = trainer => maxFriends({ trainerLevel: trainerLevel(trainer), numbers: hasPower(trainer, 'Conquistar pelos Números') });

/** Truques na ficha do amigo: [{ trick, item }]. */
export const knownTricks = friend => actorPowers(friend).map(item => ({ item, trick: trickOfName(item.name) })).filter(x => x.trick);
const naturalOf = friend => [...(friend?.items ?? [])].filter(i => i.type === 'arma' && i.system?.proposito === 'corpo-a-corpo' && flag(i, 'armaNatural'));
export const weaponsOf = friend => [...(friend?.items ?? [])].filter(i => i.type === 'arma');

/** Tudo que a janela mostra de um amigo. */
export function friendState(friend, trainer = trainerOf(friend)) {
  const d = friendData(friend) ?? {}, level = trainerLevel(trainer), known = knownTricks(friend), ids = known.map(k => k.trick.id);
  const intensive = hasIntensive(trainer);
  const others = friendsOf(trainer).filter(f => f.id !== friend.id).map(f => ({ known: knownTricks(f).length, base: trickLimit(level, { intensive }) }));
  return {
    friend, trainer, data: d, level, known, ids, partner: partnerLevel(ids),
    slots: trickSlots({ level, known: ids.length, intensive, taught: taughtCount(trainer), others }),
    weapons: naturalOf(friend).length
  };
}
export const missingFor = (state, trick, creating = false) => trickMissing(trick, { level: state.level, type: state.data.tipo, size: state.data.tamanho, known: state.ids, weapons: state.weapons, creating });

/* ---------- compêndio ---------- */

/** O conteúdo do amigo vem da Biblioteca de Arton (ou do Suplementos de Arton): sem ela não há ficha para montar. */
export const heroPack = () => supplementPack('herois-de-arton');
async function packData({ id = '', itemId = '', name = '', type = 'poder' }) {
  const pack = heroPack();
  if (!pack) throw new Error('Ative a Biblioteca de Arton: a classe, os tipos e os truques do melhor amigo vêm dela.');
  const wanted = itemId || id;
  let doc = wanted && pack.index.has(wanted) ? await pack.getDocument(wanted) : null;
  if (!doc) {
    const hit = pack.index.find(e => e.type === type && fold(e.name) === fold(name));
    doc = hit ? await pack.getDocument(hit._id) : null;
  }
  if (!doc) throw new Error(`"${name || wanted}" não está no compêndio Heróis de Arton.`);
  const data = doc.toObject();
  delete data._id;
  data._stats = { ...(data._stats ?? {}), compendiumSource: doc.uuid };
  return data;
}

export function naturalWeapon({ name = 'Arma natural', type = 'impacto', trick = '' } = {}) {
  return {
    name, type: 'arma', img: 'icons/svg/pawprint.svg',
    system: {
      equipado: 1, espacos: 0, qtd: 1, preco: 0, criticoM: 20, criticoX: 2, proficiencia: 'simples', proposito: 'corpo-a-corpo', empunhadura: 'uma',
      rolls: [{ name: 'Ataque', key: 'ataque0', type: 'ataque', parts: [['1d20', '', ''], ['luta', '', ''], ['0', '', '']], versatil: '' }, { name: 'Dano', key: 'dano1', type: 'dano', parts: [['1d8', type, ''], ['@for', '', '']], versatil: '' }]
    },
    flags: { [MODULE_ID]: { armaNatural: true, ...(trick ? { [TRICK_ITEM]: trick } : {}) } }
  };
}

/* ---------- truques ---------- */

/** Pergunta o que o truque pede. Devolve {} quando não pede nada e null quando a janela fecha. */
async function askChoice(trick) {
  const title = `Truque: ${trick.name}`;
  if (trick.choice === 'atributos') {
    const r = await askForm(title, `${selectField('dois', '+2 em', ATTRS, 'for')}${selectField('um', '+1 em', ATTRS, 'des')}`, 'Aprender');
    if (r && r.dois === r.um) throw new Error('Escolha dois atributos diferentes.');
    return r;
  }
  if (trick.choice === 'deslocamento') return askForm(title, selectField('modo', 'Deslocamento', { climb: 'Escalada', swim: 'Natação' }), 'Aprender');
  if (trick.choice === 'sopro') return askForm(title, selectField('energia', 'Energia', BREATHS), 'Aprender');
  if (trick.choice === 'manobra') return askForm(title, selectField('manobra', 'Manobra', MANEUVERS.map(m => [m, m[0].toUpperCase() + m.slice(1)])), 'Aprender');
  if (trick.choice === 'arma') return askForm(title, selectField('dano', 'Dano da arma nova (1d8, x2)', DAMAGE), 'Aprender');
  if (trick.choice === 'magia') {
    const { getSpellCatalog } = await import('../core/spells/spell-catalog.js');
    const list = (await getSpellCatalog()).spells.filter(s => s.circle === 1 && ['arc', 'div', 'uni'].includes(s.type)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (!list.length) throw new Error('Nenhuma magia de 1º círculo nos compêndios.');
    return askForm(title, selectField('magia', 'Magia de 1º círculo', list.map(s => [s.uuid, s.name])) + note('Arcana ou divina. A CD usa o seu Carisma e os PM são seus.'), 'Aprender');
  }
  return {};
}

/** Dados do item do truque já com a escolha feita; `extra` = outros itens que entram junto (arma, magia). */
export async function trickItems(trick, choice = {}, walk = 12) {
  const data = await packData(trick), key = foundry.utils.randomID(), extra = [], effects = data.effects ?? [];
  data.flags = foundry.utils.mergeObject(data.flags ?? {}, { [MODULE_ID]: { [TRICK_ITEM]: key } });
  const label = text => { data.name = `${trick.name} (${text})`; };
  // Bônus que valem sempre com arma natural já chegam marcados na janela de ataque.
  if (trick.id === 'feroz') effects.forEach(e => { e.disabled = false; });
  if (trick.id === 'amigao') effects.filter(e => e.flags?.tormenta20?.onuse).forEach(e => { e.disabled = false; });
  if (trick.choice === 'atributos') {
    label(`+2 ${ATTRS[choice.dois]}, +1 ${ATTRS[choice.um]}`);
    data.effects = [{ ...(effects[0] ?? {}), name: data.name, transfer: true, disabled: false, changes: [change(`system.atributos.${choice.dois}.racial`, 2), change(`system.atributos.${choice.um}.racial`, 1)] }];
  }
  if (trick.choice === 'deslocamento') {
    label(choice.modo === 'swim' ? 'natação' : 'escalada');
    data.effects = [{ ...(effects[0] ?? {}), name: data.name, transfer: true, disabled: false, changes: [change(`system.attributes.movement.${choice.modo}.base`, walk, 4)] }];
  }
  if (trick.choice === 'sopro') {
    label(BREATHS[choice.energia].toLowerCase());
    data.effects = effects.filter(e => { const t = e.changes?.find(c => c.key === 'tipoDano'); if (t?.value === choice.energia) e.disabled = false; return !t || t.value === choice.energia; });
  }
  if (trick.choice === 'manobra') label(choice.manobra);
  if (trick.choice === 'arma') extra.push(naturalWeapon({ name: 'Arma natural adicional', type: choice.dano, trick: key }));
  if (trick.choice === 'magia') {
    const doc = await fromUuid(choice.magia);
    if (doc?.type !== 'magia') throw new Error('Magia não encontrada.');
    const spell = doc.toObject();
    delete spell._id;
    spell._stats = { ...(spell._stats ?? {}), compendiumSource: doc.uuid };
    spell.flags = foundry.utils.mergeObject(spell.flags ?? {}, { [MODULE_ID]: { [TRICK_ITEM]: key, amigoMagia: true } });
    label(doc.name);
    extra.push(spell);
  }
  return [data, ...extra];
}

export async function learnTrick(friend, id, { choice = null, force = false } = {}) {
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  const trick = trickById(id), state = friendState(friend);
  if (!trick) throw new Error(`Truque desconhecido: ${id}.`);
  const missing = missingFor(state, trick);
  if (!force && missing.length) throw new Error(`${trick.name}: ${missing.join(', ')}.`);
  if (!force && state.slots.left < 1) throw new Error('Não há vaga de truque.');
  choice ??= await askChoice(trick);
  if (!choice) return null;
  const walk = num(friend.system?.attributes?.movement?.walk?.value) || 12;
  const made = await friend.createEmbeddedDocuments('Item', await trickItems(trick, choice, walk));
  if (id === 'amigao') await friend.update({ prototypeToken: { width: TOKEN_SIZE.eno, height: TOKEN_SIZE.eno } });
  return made[0];
}

export async function forgetTrick(friend, itemId) {
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  const item = friend.items.get(itemId), trick = item && trickOfName(item.name);
  if (!trick) return false;
  const key = flag(item, TRICK_ITEM);
  await friend.deleteEmbeddedDocuments('Item', [item.id, ...[...friend.items].filter(i => i.id !== item.id && key && flag(i, TRICK_ITEM) === key).map(i => i.id)]);
  if (trick.id === 'amigao') { const n = TOKEN_SIZE[friendData(friend)?.tamanho] ?? 1; await friend.update({ prototypeToken: { width: n, height: n } }); }
  return true;
}

/* ---------- criar ---------- */

/** Junta as escolhas dos truques e pede ao mestre para criar a ficha (jogador não precisa poder criar fichas). */
export async function createFriend(trainer, draft) {
  if (!trainer?.isOwner) throw new Error('Você não controla o treinador.');
  const level = trainerLevel(trainer), problems = creationProblems(draft, { level, max: trickLimit(level, { intensive: hasIntensive(trainer) }) });
  if (problems.length) throw new Error(problems[0]);
  const choices = {};
  for (const id of draft.tricks) {
    const c = await askChoice(trickById(id));
    if (!c) return null;
    choices[id] = c;
  }
  const uuid = await gmCall('amigo.criar', { trainer: trainer.uuid, draft: { ...draft, choices } });
  return fromUuid(uuid);
}

/** Põe os itens e espera os efeitos deles chegarem à ficha: o Tormenta20 usa a transferência antiga, que os copia logo depois. */
async function addAndSettle(actor, items) {
  const before = actor.effects.size, made = await actor.createEmbeddedDocuments('Item', items);
  if (CONFIG.ActiveEffect?.legacyTransferral === false) return made;
  const want = before + made.reduce((n, i) => n + [...i.effects].filter(e => e.transfer).length, 0), end = Date.now() + 4000;
  while (actor.effects.size < want && Date.now() < end) await new Promise(r => { setTimeout(r, 50); });
  return made;
}

async function gmCreate({ trainer: ref, draft }, user) {
  const trainer = await fromUuid(ref);
  if (!trainer || !(user?.isGM || trainer.testUserPermission(user, 'OWNER'))) throw new Error('Sem permissão.');
  if (friendsOf(trainer).length >= friendLimit(trainer)) throw new Error(`${trainer.name} já tem todos os melhores amigos que pode ter.`);
  const level = trainerLevel(trainer), type = TYPES[draft.type];
  const problems = creationProblems(draft, { level, max: trickLimit(level, { intensive: hasIntensive(trainer) }) });
  if (problems.length) throw new Error(problems[0]);
  // Lê o compêndio antes de criar a ficha: se faltar um item, não sobra ficha pela metade.
  const cls = await packData(FRIEND_CLASS);
  cls.system = { ...cls.system, niveis: friendLevel({ trainerLevel: level, totalLevel: actorLevel(trainer), eclectic: hasPower(trainer, 'Treinador Eclético') }), inicial: true };
  const kind = await packData({ itemId: type.itemId, name: `Tipo: ${type.label}` });
  if (draft.type === 'animal') kind.effects?.filter(e => e.flags?.tormenta20?.onuse).forEach(e => { e.disabled = false; });
  const items = [cls, kind], base = naturalWeapons(draft.type, draft.tricks.filter(t => t !== 'arma'));
  for (let i = 0; i < base; i++) items.push(naturalWeapon({ name: i ? 'Segunda arma natural' : 'Arma natural', type: DAMAGE[draft.damage] ? draft.damage : 'impacto' }));
  for (const id of draft.tricks) items.push(...await trickItems(trickById(id), draft.choices?.[id] ?? {}));

  const big = draft.tricks.includes('amigao') ? 'eno' : draft.size, side = TOKEN_SIZE[big], human = draft.tricks.includes('anatomia');
  const owners = Object.fromEntries(Object.entries(trainer.ownership ?? {}).filter(([id, v]) => id !== 'default' && v === 3));
  const friend = await Actor.create({
    name: String(draft.name).trim().slice(0, 80), type: 'character', img: draft.img || type.img || 'icons/svg/pawprint.svg', folder: trainer.folder?.id ?? null,
    ownership: { default: trainer.ownership?.default ?? 0, ...owners },
    prototypeToken: { actorLink: true, disposition: trainer.prototypeToken?.disposition ?? 1, width: side, height: side },
    flags: { [MODULE_ID]: { [FLAG]: { treinador: trainer.uuid, tipo: draft.type, tamanho: draft.size, parceiro: draft.partner || '', pericias: [], perto: true } } }
  });
  try {
    // Perícias por update: na criação elas apagariam as outras da ficha.
    await friend.update({ system: { detalhes: { tipo: type.creature }, tracos: { tamanho: draft.size }, equipamentos: { limiteVestido: human ? 3 : 2 }, pericias: Object.fromEntries(draft.skills.map(k => [k, { treinado: true }])) } });
    await addAndSettle(friend, items);
    await syncFriend(friend);
    await friend.update({ 'system.attributes.pv.value': num(friend.system.attributes.pv.max) });
  } catch (error) {
    await friend.delete().catch(log);
    throw error;
  }
  await postCard(trainer, { tool: 'amigo', tone: 'success', title: `${friend.name}, melhor amigo de ${trainer.name}`, rows: [['Tipo', `${type.label} ${SIZES[draft.size].toLowerCase()}`], ['Truques', draft.tricks.map(t => trickById(t).name).join(', ')]], note: BOOK });
  return friend.uuid;
}

/* ---------- acompanhar o treinador ---------- */

const flagged = (actor, key, test = () => true) => [...(actor?.effects ?? [])].filter(e => flag(e, key) && test(flag(e, key)));

/** Efeitos de parceiro que o treinador deve ter por causa deste amigo. */
export function partnerEffects(state) {
  const { friend, data, partner } = state, ok = data.perto !== false && !friend.statuses?.has?.('morto');
  const fx = ok && data.parceiro ? partnerEffect(data.parceiro, partner, data.pericias ?? []) : null;
  if (!fx) return [];
  const mark = { [PARTNER]: { friend: friend.uuid, sig: [data.parceiro, partner, ...(data.pericias ?? [])].join('|') } }, name = `${friend.name}: ${fx.label}`;
  const out = [{ name, img: friend.img, description: `<p>${escapeHtml(fx.text)} Só em alcance curto. (${BOOK})</p>`, changes: fx.changes.map(c => change(c.key, c.value, c.mode ?? 2)), flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: mark } }];
  if (fx.use) {
    const use = oneUse(`${name} (${fx.use.label})`, [change(fx.use.key, fx.use.value)], { attack: true, durationScene: false }, friend.img);
    use.disabled = true;   // uma vez por rodada: o jogador marca na janela de ataque
    use.flags[MODULE_ID] = mark;
    out.push(use);
  }
  return out;
}

async function syncPartner(state) {
  const { trainer, friend } = state, wanted = partnerEffects(state), have = flagged(trainer, PARTNER, f => f.friend === friend.uuid);
  const sig = list => list.map(e => `${e.name}#${flag(e, PARTNER).sig}`).sort();
  if (same(sig(have), sig(wanted))) return;
  if (have.length) await trainer.deleteEmbeddedDocuments('ActiveEffect', have.map(e => e.id));
  if (wanted.length) await trainer.createEmbeddedDocuments('ActiveEffect', wanted);
}

/** Refaz na ficha do amigo o que vem do treinador. Só grava o que mudou, então pode rodar à vontade. */
export async function syncFriend(friend) {
  const trainer = trainerOf(friend);
  if (!trainer || !friend.isOwner) return false;
  const level = trainerLevel(trainer), total = actorLevel(trainer), car = attr(trainer, 'car');
  if (!level) return false;
  const cls = [...friend.items].find(i => i.type === 'classe' && fold(i.name) === fold(FRIEND_CLASS.name));
  const want = friendLevel({ trainerLevel: level, totalLevel: total, eclectic: hasPower(trainer, 'Treinador Eclético') });
  if (cls && num(cls.system.niveis) !== want) {
    const before = num(friend.system.attributes.pv.max);
    await cls.update({ 'system.niveis': want });
    // Subiu de nível: os PV novos entram também nos atuais.
    const gain = num(friend.system.attributes.pv.max) - before;
    if (gain > 0) await friend.update({ 'system.attributes.pv.value': num(friend.system.attributes.pv.value) + gain });
  }
  const def = flagged(friend, DEFENSE), data = { name: `Defesa: Carisma de ${trainer.name}`, changes: [change('system.attributes.defesa.bonus', car)] };
  if (!def.length) await friend.createEmbeddedDocuments('ActiveEffect', [{ ...data, img: 'icons/svg/shield.svg', flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { [DEFENSE]: true } } }]);
  else if (def[0].name !== data.name || def[0].changes?.[0]?.value !== String(car)) await def[0].update(data);

  const intensive = [...friend.items].filter(i => i.type === 'poder' && fold(i.name).startsWith('treino intensivo')), wantsIntensive = hasIntensive(trainer);
  if (wantsIntensive && !intensive.length) await friend.createEmbeddedDocuments('Item', [await packData(INTENSIVE)]);
  if (!wantsIntensive && intensive.length) await friend.deleteEmbeddedDocuments('Item', intensive.map(i => i.id));

  const bonus = dcBonus({ trainerLevel: total, trainerCar: car, friendLevel: actorLevel(friend), friendCar: attr(friend, 'car') });
  const dcs = [...friend.items].filter(i => (flag(i, 'amigoMagia') || trickOfName(i.type === 'poder' ? i.name : '')?.id === 'sopro') && i.system?.resistencia?.txt && (i.system.resistencia.atributo !== 'car' || num(i.system.resistencia.bonus) !== bonus));
  if (dcs.length) await friend.updateEmbeddedDocuments('Item', dcs.map(i => ({ _id: i.id, 'system.resistencia.atributo': 'car', 'system.resistencia.bonus': bonus })));

  if (trainer.isOwner) await syncPartner(friendState(friend, trainer));
  return true;
}

const timers = new Map(), running = new Map();
/** Junta as mudanças seguidas e atualiza um amigo de cada vez. */
function schedule(friend) {
  if (!isActiveGM() || !friend) return;
  clearTimeout(timers.get(friend.id));
  timers.set(friend.id, setTimeout(() => {
    timers.delete(friend.id);
    const run = (running.get(friend.id) ?? Promise.resolve()).then(() => (game.actors.has(friend.id) ? syncFriend(friend) : null)).catch(log);
    running.set(friend.id, run);
  }, 250));
}
const scheduleAround = actor => { if (isFriend(actor)) schedule(actor); else if (trainerLevel(actor)) { refreshMana(actor); friendsOf(actor).forEach(schedule); } };

/* ---------- escolhas ---------- */

export const partnerOptions = Object.entries(PARTNERS).map(([k, p]) => [k, p.label]);
export async function setPartner(friend, type) {
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  const trainer = trainerOf(friend), state = friendState(friend);
  let pericias = [];
  if (type === 'ajudante') {
    const list = sheetSkills(trainer).filter(s => !['luta', 'pont'].includes(s.key)).map(s => [s.key, s.label]), old = state.data.pericias ?? [];
    const r = await askForm(`Ajudante: perícias de ${trainer.name}`, Array.from({ length: helperSkills(state.partner) }, (_, i) => selectField(`s${i}`, `Perícia ${i + 1}`, list, old[i] ?? list[i]?.[0])).join(''), 'Salvar');
    if (!r) return false;
    pericias = [...new Set(Object.values(r))];
  }
  await friend.update({ [`flags.${MODULE_ID}.${FLAG}.parceiro`]: type, [`flags.${MODULE_ID}.${FLAG}.pericias`]: pericias });
  return true;
}
export const setNear = (friend, near) => friend.update({ [`flags.${MODULE_ID}.${FLAG}.perto`]: !!near });

/** Desfaz o vínculo; a ficha do amigo continua existindo. */
export async function releaseFriend(friend) {
  const trainer = trainerOf(friend);
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  const fx = trainer?.isOwner ? flagged(trainer, PARTNER, f => f.friend === friend.uuid) : [];
  await friend.unsetFlag(MODULE_ID, FLAG);
  if (fx.length) await trainer.deleteEmbeddedDocuments('ActiveEffect', fx.map(e => e.id));
}

/* ---------- habilidades do treinador no amigo ---------- */

const manaOf = actor => num(actor?.system?.attributes?.pm?.value) + num(actor?.system?.attributes?.pm?.temp);
async function pay(trainer, pm) {
  if (!trainer?.isOwner) throw new Error('Você não controla o treinador.');
  if (manaOf(trainer) < pm) throw new Error(`${trainer.name} precisa de ${pm} PM.`);
  await trainer.spendMana(pm, 0, false);
}

/** Direcionar (p. 17): 2 PM e o próximo teste do amigo soma o Carisma do treinador. `attack`: o teste é de ataque. */
export async function direct(friend, { attack = false } = {}) {
  const trainer = trainerOf(friend), car = attr(trainer, 'car');
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  if (car <= 0) throw new Error(`O Carisma de ${trainer.name} não dá bônus.`);
  await pay(trainer, 2);
  const damage = attack && hasPower(trainer, 'Direcionamento Marcial');
  const changes = attack ? [change('ataque', car), ...(damage ? [change('dano', car)] : [])] : [change('roll', car)];
  await applyTimedEffect(friend, oneUse(`Direcionar ${attack ? 'ataque' : 'perícia'} (+${car})`, changes, attack ? { attack: true } : { skill: true }, 'icons/svg/target.svg'), 'cena');
  await postCard(trainer, { tool: 'amigo', tone: 'success', title: 'Direcionar', subtitle: friend.name, rows: [['Próximo teste', `+${car}${attack ? ' no ataque' : ' na perícia'}`], ['Dano', damage ? `+${car} (Direcionamento Marcial)` : ''], ['Gastou', '2 PM']], note: 'Já vem marcado na janela do teste e some depois de usado. (Heróis de Arton p. 17)' });
}

/** Petisco Merecido: 2 PM, +2 em Força e Destreza até o fim da cena. */
export async function treat(friend) {
  const trainer = trainerOf(friend);
  if (!friend?.isOwner) throw new Error('Você não controla este amigo.');
  if (!hasPower(trainer, 'Petisco Merecido')) throw new Error(`${trainer?.name ?? 'O treinador'} não tem Petisco Merecido.`);
  if (flagged(friend, 'amigoPetisco').length) throw new Error(`${friend.name} já ganhou um petisco nesta cena.`);
  await pay(trainer, 2);
  await applyTimedEffect(friend, { name: 'Petisco Merecido', img: 'icons/svg/upgrade.svg', changes: [change('system.atributos.for.racial', 2), change('system.atributos.des.racial', 2)], flags: { [MODULE_ID]: { amigoPetisco: true } } }, 'cena');
  await postCard(trainer, { tool: 'amigo', tone: 'success', title: 'Petisco Merecido', subtitle: friend.name, rows: [['Até o fim da cena', '+2 em Força e Destreza'], ['Gastou', '2 PM']] });
}

/* ---------- PM do treinador ---------- */

/**
 * O amigo não tem PM: a ficha dele mostra os do treinador, e gastar tira do treinador. Só muda os dados calculados e o
 * destino do gasto; nada é gravado no amigo.
 */
function shareMana() {
  const proto = CONFIG.Actor?.documentClass?.prototype;
  if (!proto?.spendMana || proto.spendMana.t20tkAmigo) return;
  const prepare = proto.prepareData, spend = proto.spendMana;
  proto.prepareData = function (...args) {
    const out = prepare.apply(this, args);
    try { mirrorMana(this); } catch (error) { log(error); }
    return out;
  };
  proto.spendMana = async function (...args) {
    const trainer = isFriend(this) ? trainerOf(this) : null;
    if (!trainer || trainer === this) return spend.apply(this, args);
    return trainer.isOwner ? spend.apply(trainer, args) : gmCall('amigo.pm', { friend: this.uuid, args });
  };
  proto.spendMana.t20tkAmigo = true;
}
export function mirrorMana(friend) {
  const pm = isFriend(friend) ? trainerOf(friend)?.system?.attributes?.pm : null, mine = friend.system?.attributes?.pm;
  if (pm && mine) Object.assign(mine, { value: num(pm.value), max: num(pm.max), temp: num(pm.temp) });
}
async function gmSpend({ friend: ref, args }, user) {
  const friend = await fromUuid(ref), trainer = trainerOf(friend);
  if (!trainer || !(user?.isGM || friend.testUserPermission(user, 'OWNER'))) throw new Error('Sem permissão.');
  const [amount = 0, adjust = 0, recover = false] = Array.isArray(args) ? args : [];
  return trainer.spendMana(Math.max(0, num(amount)), num(adjust), !!recover).then(() => true);
}
/** Redesenha os amigos quando os PM do treinador mudam. */
function refreshMana(trainer) {
  for (const f of friendsOf(trainer)) { f.reset(); if (f.sheet?.rendered) f.sheet.render(false); }
}

/* ---------- reações entre as duas fichas ---------- */

const tokenOf = actor => actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;
function near(a, b, max = SHORT_RANGE) {
  const d = distance(tokenOf(a), tokenOf(b));
  return d === null || d <= max;
}
const DEFENSIVE = 'comando-defensivo';

/** Quem perdeu PV pode acionar Amigo Protetor (treinador) ou Comando Defensivo (amigo). Mestre ativo. */
async function onPool(p) {
  if (!p?.writer || p.undo || p.reaction || !isActiveGM() || setting(SETTING_REACTIONS, 'dono') === 'off' || setting('powerAutomation', true) === false) return;
  const loss = -(num(p.diff?.pv?.value) + num(p.diff?.pv?.temp)), actor = p.actor;
  if (!(loss > 0) || !actor) return;
  if (isFriend(actor)) {
    const trainer = trainerOf(actor);
    if (!trainer || !hasPower(trainer, 'Comando Defensivo') || manaOf(trainer) < 2 || trainer.statuses?.has?.('morto')) return;
    if (!usesLeft(actor, DEFENSIVE, { per: 'rodada', max: 1 })) return;
    ask(trainer, { kind: 'defensivo', friend: actor.uuid, trainer: trainer.uuid, loss, title: 'Comando Defensivo', text: `${actor.name} perdeu ${loss} PV. Usar Comando Defensivo (2 PM)? O dano cai no resultado do seu teste de Adestramento.` });
    return;
  }
  for (const friend of trainerLevel(actor) ? friendsOf(actor) : []) {
    const split = protectorSplit(loss);
    if (!split.back || !knownTricks(friend).some(k => k.trick.id === 'protetor') || manaOf(actor) < 2) continue;
    if (friendData(friend).perto === false || num(friend.system.attributes.pv.value) <= 0 || !near(actor, friend)) continue;
    ask(actor, { kind: 'protetor', friend: friend.uuid, trainer: actor.uuid, loss, title: 'Amigo Protetor', text: `${actor.name} perdeu ${loss} PV. Usar Amigo Protetor (2 PM)? ${friend.name} salta na frente: você recupera ${split.back} e ele sofre ${split.friend}.` });
    break;   // um amigo por dano
  }
}
function ask(actor, payload) {
  const data = { ...payload, seconds: promptSeconds(setting(SETTING_REACTION_TIME, 20)) }, user = reactionUser(actor);
  if (user && user.id !== game.user.id) sendToUsers(ASK, data, [user.id]);
  else answer(data).catch(log);
}
async function answer({ kind, friend, trainer, loss, title, text, seconds }) {
  let timer = null;
  const yes = await toolkitDialog().wait({
    window: { title }, rejectClose: false, modal: false, content: `<p>${escapeHtml(text)}</p><p class="hint">Fecha sozinha em ${seconds} s.</p>`,
    render: (_event, dialog) => { timer ??= setTimeout(() => dialog.close(), seconds * 1000); },
    buttons: [{ action: 'usar', label: 'Usar', icon: 'fa-solid fa-check', default: true }, { action: 'nao', label: 'Agora não', icon: 'fa-solid fa-xmark' }]
  });
  clearTimeout(timer);
  if (yes !== 'usar') return null;
  try {
    const total = kind === 'defensivo' ? await rollSkill(await fromUuid(trainer), 'ades', 'Comando Defensivo', 'de redução') : 0;
    return total === null ? null : await gmCall('amigo.reagir', { kind, friend, loss, total });
  } catch (error) { ui.notifications?.warn?.(error.message); return null; }
}
/** Mestre: gasta os PM e acerta os PV das duas fichas. */
export async function react({ kind, friend: ref, loss, total = 0 }, user = game.user) {
  const friend = await fromUuid(ref), trainer = trainerOf(friend);
  if (!trainer || !(user?.isGM || trainer.testUserPermission(user, 'OWNER'))) throw new Error('Sem permissão.');
  const heal = async (actor, n) => {
    const pv = actor.system.attributes.pv, next = Math.min(num(pv.max), num(pv.value) + n), done = Math.max(0, next - num(pv.value));
    if (done) await actor.update({ 'system.attributes.pv.value': next }, { t20tkReaction: true });
    return done;
  };
  if (kind === 'protetor') {
    if (!knownTricks(friend).some(k => k.trick.id === 'protetor')) throw new Error(`${friend.name} não tem Amigo Protetor.`);
    const split = protectorSplit(loss);
    await pay(trainer, 2);
    await heal(trainer, split.back);
    const pv = friend.system.attributes.pv, temp = Math.min(num(pv.temp), split.friend);
    await friend.update({ 'system.attributes.pv.temp': num(pv.temp) - temp, 'system.attributes.pv.value': num(pv.value) - (split.friend - temp) }, { t20tkReaction: true });
    await postCard(trainer, { tool: 'amigo', title: 'Amigo Protetor', subtitle: friend.name, rows: [[trainer.name, `recuperou ${split.back} PV`], [friend.name, `sofreu ${split.friend} PV`], ['Gastou', '2 PM']], note: 'Se o amigo reduz esse tipo de dano, ajuste os PV dele. (Heróis de Arton p. 21)' });
    return split;
  }
  if (!hasPower(trainer, 'Comando Defensivo')) throw new Error(`${trainer.name} não tem Comando Defensivo.`);
  if (!(await spendActorUse(friend, DEFENSIVE, { per: 'rodada', max: 1 })).ok) throw new Error('Comando Defensivo já foi usado com este amigo nesta rodada.');
  await pay(trainer, 2);
  const back = await heal(friend, Math.min(Math.max(0, Math.floor(num(total))), Math.max(0, Math.floor(num(loss)))));
  await postCard(trainer, { tool: 'amigo', title: 'Comando Defensivo', subtitle: friend.name, rows: [['Adestramento', String(total)], ['O dano caiu', `${back} PV`], ['Gastou', '2 PM']] });
  return { back };
}

/** O amigo morreu: o treinador fica atordoado por 1d4 rodadas (p. 17). */
async function onDeath(effect) {
  const friend = effect?.parent;
  if (!isActiveGM() || !effect.statuses?.has?.('morto') || !isFriend(friend)) return;
  const trainer = trainerOf(friend);
  if (!trainer) return;
  await applyCondition(trainer, 'atordoado', { duracao: '1d4 rodadas' });
  await postCard(trainer, { tool: 'amigo', tone: 'error', title: `${friend.name} morreu`, subtitle: trainer.name, rows: [['Condição', 'atordoado por 1d4 rodadas']], note: 'Treinar um novo melhor amigo leva um mês de trabalho. (Heróis de Arton p. 17)' });
}

/* ---------- instalar ---------- */

let installed = false;
export function installAmigo() {
  if (installed) return;
  installed = true;
  registerGmAction('amigo.criar', gmCreate);
  registerGmAction('amigo.pm', gmSpend);
  registerGmAction('amigo.reagir', react);
  registerClientAction(ASK, payload => { answer(payload).catch(log); });
  shareMana();
  const own = doc => (doc?.parent?.documentName === 'Actor' ? doc.parent : null);
  for (const hook of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(hook, item => { if (own(item) && ['classe', 'poder', 'magia'].includes(item.type)) scheduleAround(own(item)); });
  for (const hook of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) Hooks.on(hook, effect => {
    if (hook === 'createActiveEffect') onDeath(effect).catch(log);
    if (own(effect) && !flag(effect, DEFENSE)) scheduleAround(own(effect));
  });
  Hooks.on('updateActor', (actor, changed) => {
    if (changed.system?.attributes?.pm && !isFriend(actor)) refreshMana(actor);
    if (changed.system?.atributos || changed.name || changed.img || changed.flags?.[MODULE_ID]?.[FLAG]) scheduleAround(actor);
  });
  // Ficha do amigo apagada: o bônus de parceiro sai do treinador.
  Hooks.on('deleteActor', actor => {
    const trainer = isActiveGM() && isFriend(actor) ? trainerOf(actor) : null, fx = trainer ? flagged(trainer, PARTNER, f => f.friend === actor.uuid) : [];
    if (fx.length) trainer.deleteEmbeddedDocuments('ActiveEffect', fx.map(e => e.id)).catch(log);
  });
  Hooks.on(hookName('poolChanged'), p => { onPool(p).catch(log); });
  const ready = () => { for (const a of game.actors) if (isFriend(a)) { a.reset(); schedule(a); } };
  if (game.ready) ready(); else Hooks.once('ready', ready);
}
export { SKILLS, TYPES, tier };
