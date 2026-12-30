/** Ajudas entre aventuras: parceiros por uma cena, contatos e preparos — ações na ficha (regras em ajudas-rules.js). */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorPowers } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { getSpellIndex } from '../core/spell-index.js';
import { getTableRules } from '../core/table-rules.js';
import { formatTC, toTC, pay, receive, canAfford } from '../core/wallet.js';
import { registerGmAction, gmCall } from '../core/socket.js';
import { applyTimedEffect } from '../condicoes/condicoes-actions.js';
import { postCard, chatFlavor } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { oneUse, rollSkill, medicine } from '../poderes/efeitos-actions.js';
import { usedThisAdventure } from './trabalho-actions.js';
import {
  PARTNERS, PARTNER_LEVELS, partnerEffect, helperSkills, HIRELINGS, rebels, extraction, deathArrow, DEATH_ARROW_COST, REMAKES, ORNITHOPTER, ornithopter,
  DEVICE_MAX, WEDDING_PM, weddingPool, RUMORS, OLD_RUMORS, rumor, GROUNDS, TRACK_SIZES, trackDC
} from './ajudas-rules.js';

const PARTNER_FLAG = 'parceiroCena', DEVICE_FLAG = 'aparatoVectora', WEDDING_FLAG = 'casamento', REBEL_FLAG = 'rebeldes', MASTER_FLAG = 'antigoMestre';
const DAY = 86400;
const change = ({ key, value }) => ({ key, mode: 2, value: String(value), priority: null });
const options = (list, now = '') => list.map(([v, label]) => `<option value="${escapeHtml(v)}" ${v === now ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
const own = actor => { if (!actor?.isOwner) throw new Error('Você não controla esta ficha.'); return actor; };
const advance = seconds => (game.user?.isGM ? game.time.advance(seconds) : null);
const spendAdventure = (actor, id) => actor.update({ [`flags.${MODULE_ID}.aventura.${id}`]: true });

/** Janela com campos; devolve { nome: valor } ou null. */
async function ask(title, html, label = 'Continuar') {
  const r = await toolkitDialog().wait({
    window: { title }, rejectClose: false, content: `<div class="t20tk-fab-confirm">${html}</div>`,
    buttons: [{ action: 'ok', label, default: true, callback: (_e, b) => ({ ...Object.fromEntries(new FormData(b.form)) }) }, { action: 'nao', label: 'Cancelar', callback: () => null }]
  });
  return r && typeof r === 'object' ? r : null;
}
async function charge(actor, price, what) {
  const tc = toTC(price);
  if (!canAfford(actor, tc) || !(await pay(actor, tc))) { ui.notifications.warn(`${actor.name} não tem ${formatTC(tc)} para ${what}.`); return false; }
  return true;
}

/* ---------- parceiro por uma cena ---------- */

/**
 * Parceiro que ajuda até o fim da cena. `opts`: { type, level, skills, source }. Sem `type`, abre a janela.
 * Não confere o limite de parceiros: quem não conta (Antigo Mestre, Rebelde Agitador) diz no cartão.
 */
export async function scenePartner(actor, { type = '', level = 'iniciante', skills = [], source = 'Parceiro', note = '' } = {}) {
  own(actor);
  if (!type) {
    const r = await ask(source, `<label class="t20tk-pl-field">Tipo <select name="type">${options(Object.entries(PARTNERS).map(([k, p]) => [k, p.label]))}</select></label><p class="t20tk-bz-meta">${PARTNER_LEVELS.find(l => l.id === level).label}, até o fim da cena.</p>`);
    if (!r) return null;
    type = r.type;
  }
  if (type === 'ajudante' && !skills.length) {
    const list = sheetSkills(actor).filter(s => !['luta', 'pont'].includes(s.key)).map(s => [s.key, s.label]);
    const r = await ask('Ajudante', Array.from({ length: helperSkills(level) }, (_, i) => `<label class="t20tk-pl-field">Perícia ${i + 1} <select name="s${i}">${options(list, list[i]?.[0])}</select></label>`).join(''));
    if (!r) return null;
    skills = Object.values(r);
  }
  const fx = partnerEffect(type, level, skills);
  if (!fx) throw new Error(`Parceiro desconhecido: ${type}.`);
  const flags = { [MODULE_ID]: { [PARTNER_FLAG]: { type, level } } }, name = `Parceiro: ${fx.label}`;
  const made = await applyTimedEffect(actor, { name, img: 'icons/svg/mystery-man.svg', description: `<p>${escapeHtml(fx.text)}</p>`, changes: fx.changes.map(change), flags }, 'cena');
  // O bônus de dano fica na janela de ataque até o fim da cena, para marcar uma vez por rodada.
  if (fx.use) {
    const use = oneUse(`${name} (${fx.use.label})`, [change(fx.use)], { attack: true, durationScene: true }, 'icons/svg/sword.svg');
    use.flags[MODULE_ID] = { [PARTNER_FLAG]: { type, level } };
    await applyTimedEffect(actor, use, 'cena');
  }
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: `${source}: ${fx.label}`, subtitle: actor.name, rows: [['Ajuda', fx.text]], note: ['Até o fim da cena (JdA p. 260).', note].filter(Boolean).join(' ') });
  return made;
}

/* ---------- cada ajuda ---------- */

async function oldMaster(actor) {
  const power = actorPowers(actor).find(p => fold(p.name) === 'antigo mestre' || fold(p.name) === 'seguidor');
  const saved = power?.flags?.[MODULE_ID]?.[MASTER_FLAG] ?? '';
  // O tipo é definido ao receber o poder: a primeira escolha fica guardada.
  const r = saved ? { type: saved } : await ask('Antigo Mestre', `<p>O tipo é escolhido uma vez só, ao receber o poder.</p><label class="t20tk-pl-field">Tipo <select name="type">${options(Object.entries(PARTNERS).map(([k, p]) => [k, p.label]))}</select></label>`);
  if (!r) return null;
  const done = await scenePartner(actor, { type: r.type, level: 'mestre', source: 'Antigo Mestre', note: 'Não conta no limite de parceiros (JdA p. 94).' });
  if (!done) return null;
  if (!saved && power) await power.setFlag(MODULE_ID, MASTER_FLAG, r.type);
  await spendAdventure(actor, 'antigoMestre');
  return done;
}

const rebelsLeft = actor => Number(actor?.flags?.[MODULE_ID]?.aventura?.[REBEL_FLAG]) || 0;
async function agitate(actor) {
  const total = await rollSkill(actor, 'dipl', 'Rebelde Agitador', 'contra CD 10');
  if (total === null) return null;
  const n = rebels(total);
  await actor.update({ [`flags.${MODULE_ID}.aventura.agitador`]: true, [`flags.${MODULE_ID}.aventura.${REBEL_FLAG}`]: n });
  await advance(DAY);
  await postCard(actor, { tool: 'fabricacao', tone: n ? 'success' : 'error', title: n ? `${n} pessoa${n === 1 ? '' : 's'} para ajudar` : 'Ninguém se convenceu', subtitle: 'Rebelde Agitador', rows: [['Teste', `${total} contra CD 10`], ['Tempo', '1 dia']], note: n ? 'Cada uma é um parceiro iniciante por uma cena, fora do limite, até o fim da aventura (Atlas de Arton p. 477).' : '' });
  return n;
}
async function callRebel(actor) {
  if (!rebelsLeft(actor)) return null;
  const done = await scenePartner(actor, { level: 'iniciante', source: 'Rebelde Agitador', note: 'Não conta no limite de parceiros.' });
  if (done) await actor.update({ [`flags.${MODULE_ID}.aventura.${REBEL_FLAG}`]: rebelsLeft(actor) - 1 });
  return done;
}

async function hire(actor) {
  const r = await ask('Mercenários por uma cena', `<label class="t20tk-pl-field">Contratar <select name="id">${options(HIRELINGS.map(h => [h.id, `${h.label} (T$ ${h.price})`]))}</select></label>`, 'Contratar');
  const h = HIRELINGS.find(x => x.id === r?.id);
  if (!h) return null;
  if (h.gang) {
    if (!(await charge(actor, h.price, 'contratar'))) return null;
    return postCard(actor, { tool: 'fabricacao', tone: 'success', title: h.label, subtitle: actor.name, rows: [['Pago', `T$ ${h.price}`]], note: 'Lutam por uma cena. Use as fichas ou as regras de capangas (Heróis de Arton p. 238).' });
  }
  if (!canAfford(actor, toTC(h.price))) { ui.notifications.warn(`${actor.name} não tem T$ ${h.price}.`); return null; }
  const done = await scenePartner(actor, { level: h.level, source: 'Mercenário', note: `Pago: T$ ${h.price}. Conta no limite de parceiros (Heróis de Arton p. 229).` });
  if (done) await charge(actor, h.price, 'contratar');
  return done;
}

const devices = actor => [...(actor?.items ?? [])].filter(i => i.flags?.[MODULE_ID]?.[DEVICE_FLAG]);
async function device(actor) {
  if (devices(actor).length >= DEVICE_MAX) { ui.notifications.warn(`Você já tem ${DEVICE_MAX} aparatos: apague um para obter outro.`); return null; }
  const seen = new Set();
  const list = (await getSpellIndex()).spells.filter(s => s.circle === 1 && !seen.has(s.key) && seen.add(s.key)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const r = await ask('Receptador das Nuvens', `<p>Um dia nos seus contatos em Vectora.</p><label class="t20tk-pl-field">Magia de 1º círculo <select name="uuid">${options(list.map(s => [s.uuid, s.name]))}</select></label>`, 'Obter');
  const spell = r ? await fromUuid(r.uuid) : null;
  if (!spell) return null;
  // A magia fica na ficha com Inteligência como atributo-chave; o aparato é o item que a lembra e ocupa espaço.
  const data = game.items.fromCompendium(spell);
  data.name = `${spell.name} (aparato)`;
  foundry.utils.setProperty(data, 'system.resistencia.atributo', 'int');
  const [magic] = await actor.createEmbeddedDocuments('Item', [data]);
  await actor.createEmbeddedDocuments('Item', [{
    name: `Aparato mágico: ${spell.name}`, type: 'equipamento', img: spell.img,
    system: { qtd: 1, espacos: 1, preco: 0, description: { value: `<p>Empunhado só por ${escapeHtml(actor.name)}, lança ${escapeHtml(spell.name)} (atributo-chave Inteligência). Sem valor comercial (Atlas de Arton p. 478).</p>` } },
    flags: { [MODULE_ID]: { [DEVICE_FLAG]: magic.id } }
  }]);
  await advance(DAY);
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: `Aparato mágico: ${spell.name}`, subtitle: actor.name, rows: [['Tempo', '1 dia'], ['Atributo-chave', 'Inteligência']], note: 'Precisa estar empunhado para lançar a magia. Apagar o aparato tira a magia dele da ficha.' });
  return magic;
}

const ARROW_FLAG = 'flechaDaMorte';
const ARCHER = ['Arco Arcano', 'Encantar Flechas', 'Flecha Certeira', 'Flecha da Morte', 'Flecha de Toque', 'Flecha Explosiva', 'Flecha Fantasma', 'Forma Etérea', 'Tradição Élfica'].map(fold);
const archerPowers = actor => actorPowers(actor).filter(p => /arqueiro/i.test(String(p.system?.subtipo ?? '')) || ARCHER.includes(fold(p.name))).length;
async function arrow(actor) {
  const bow = [...actor.items].find(i => i.type === 'arma' && /\barco\b/.test(fold(i.name)));
  if (!bow) { ui.notifications.warn('Flecha da Morte pede um arco na ficha.'); return null; }
  const die = String(bow.system?.rolls?.find(r => r.type === 'dano')?.parts?.[0]?.[0] ?? '1d8').match(/d(\d+)/)?.[1] ?? '8';
  const p = deathArrow(archerPowers(actor));
  if (!(await charge(actor, DEATH_ARROW_COST, 'a flecha'))) return null;
  const old = [...actor.effects].filter(e => e.flags?.[MODULE_ID]?.[ARROW_FLAG]).sort((a, b) => a.flags[MODULE_ID][ARROW_FLAG] - b.flags[MODULE_ID][ARROW_FLAG]);
  const over = old.slice(0, Math.max(0, old.length + 1 - p.max));
  if (over.length) await actor.deleteEmbeddedDocuments('ActiveEffect', over.map(e => e.id));
  const fx = oneUse('Flecha da Morte', [change({ key: 'dano', value: `${p.dice}d${die}` }), change({ key: 'criticoM', value: -p.crit })], { attack: true }, 'icons/svg/daze.svg');
  fx.flags[MODULE_ID][ARROW_FLAG] = Date.now();
  fx.description = `<p>+${p.dice}d${die} de dano e +${p.crit} na margem de ameaça. Com Flecha de Toque ou Flecha Explosiva, a CD da magia aumenta em +${p.cd}.</p>`;
  await actor.createEmbeddedDocuments('ActiveEffect', [fx]);
  await advance(DAY);
  await postCard(actor, { tool: 'fabricacao', tone: 'success', title: 'Flecha da Morte pronta', subtitle: actor.name, rows: [['Dano', `+${p.dice}d${die}`], ['Margem', `+${p.crit}`], ['CD da magia', `+${p.cd}`], ['Flechas', `${Math.min(p.max, old.length + 1)} de ${p.max}`]], note: `Marque na janela de ataque com o arco: some depois de usada.${over.length ? ' A mais antiga perdeu o poder.' : ''} (Heróis de Arton p. 120)` });
  return true;
}

async function remake(actor, def) {
  if (!(await charge(actor, 100, def.item.toLowerCase()))) return null;
  await actor.createEmbeddedDocuments('Item', [{ name: def.item, type: 'equipamento', system: { qtd: 1, espacos: 1, preco: 100 } }]);
  await advance(DAY);
  return postCard(actor, { tool: 'fabricacao', tone: 'success', title: `${def.item} refeita`.replace('Traje das sombras refeita', 'Traje das sombras refeito'), subtitle: actor.name, rows: [['Pago', 'T$ 100'], ['Tempo', '1 dia']], note: `${def.power} (${def.book}).` });
}

async function buildOrnithopter(actor) {
  const craft = sheetSkills(actor).find(s => /oficio.*artesao/.test(fold(s.label)));
  if (!craft) { ui.notifications.warn('Pede Ofício (artesão).'); return null; }
  if (!canAfford(actor, toTC(ORNITHOPTER.cost))) { ui.notifications.warn(`${actor.name} não tem T$ ${ORNITHOPTER.cost}.`); return null; }
  const total = await rollSkill(actor, craft.key, 'Ornitóptero goblin', `contra CD ${ORNITHOPTER.dc}`);
  if (total === null || !(await charge(actor, ORNITHOPTER.cost, 'o ornitóptero'))) return null;
  const ok = total >= ORNITHOPTER.dc, v = ornithopter({ pv: actor.system?.attributes?.pv?.max, des: actor.system?.atributos?.des?.value });
  const text = `Veículo Grande: leva uma criatura Pequena e 10 espaços. Voo ${v.voo}m, Defesa ${v.defesa} (com a Destreza do piloto), RD ${v.rd}, ${v.pv} PV. O piloto tem cobertura leve.`;
  if (ok) await actor.createEmbeddedDocuments('Item', [{ name: 'Ornitóptero goblin', type: 'tesouro', system: { qtd: 1, espacos: 0, description: { value: `<p>${text} (Heróis de Arton p. 108)</p>` } } }]);
  await advance(ORNITHOPTER.seconds);
  return postCard(actor, { tool: 'fabricacao', tone: ok ? 'success' : 'error', title: ok ? 'Ornitóptero pronto' : 'O ornitóptero não voou', subtitle: actor.name, rows: [['Teste', `${total} contra CD ${ORNITHOPTER.dc}`], ['Pago', `T$ ${ORNITHOPTER.cost}`], ['Tempo', '1 semana']], note: ok ? text : '' });
}

/** Extrair recursos de uma criatura (JdA p. 284). `target`: token ou ficha; sem ele, o alvo marcado. */
export async function extract(actor, target = null) {
  own(actor);
  const doc = target ?? [...(game.user?.targets ?? [])][0]?.document, prey = doc?.actor ?? doc;
  const nd = Number(prey?.system?.attributes?.nd ?? prey?.system?.detalhes?.nd) || 0;
  const skills = sheetSkills(actor).filter(s => s.key === 'sobr' || (s.trained && /^oficio/.test(fold(s.label))));
  const r = await ask('Extrair recursos', `<p>${prey ? escapeHtml(prey.name) : 'Nenhum alvo marcado: informe o ND.'}</p><label class="t20tk-pl-field">ND <input type="number" name="nd" min="0" value="${nd}"></label><label class="t20tk-pl-field">Perícia <select name="key">${options(skills.map(s => [s.key, s.label]))}</select></label><p class="t20tk-bz-meta">O Ofício tem de combinar com o recurso.</p>`, 'Extrair');
  if (!r) return null;
  const x = extraction(r.nd, hasPower(actor, 'Vendedor de Carcaças'));
  const total = await rollSkill(actor, r.key, 'Extrair recursos', `${x.bonus ? '+5 (Vendedor de Carcaças) ' : ''}contra CD ${x.dc}`);
  if (total === null) return null;
  const ok = total + x.bonus >= x.dc;
  await advance(x.seconds);
  await postCard(actor, { tool: 'fabricacao', tone: ok ? 'success' : 'error', title: ok ? 'Recursos extraídos' : 'Recursos estragados', subtitle: prey?.name ?? actor.name, rows: [['Teste', `${total + x.bonus} contra CD ${x.dc}`], ['Tempo', x.time]], note: ok ? 'O que sai está no tesouro da criatura.' : '' });
  return ok;
}

/** Interrogar: uma hora, dinheiro e Investigação. */
async function gossip(actor) {
  const old = !!getTableRules().oldSkillUses, list = old ? OLD_RUMORS : RUMORS;
  const r = await ask('Interrogar', `<label class="t20tk-pl-field">Informação <select name="id">${options(list.map(x => [x.id, `${x.label} (CD ${x.dc}, T$ ${x.cost})`]))}</select></label>${old ? '<label class="t20tk-bz-check"><input type="checkbox" name="bribe"> Pagar o dobro (+2 no teste)</label>' : ''}`, 'Perguntar');
  if (!r) return null;
  const x = rumor(r.id, { old, bribe: !!r.bribe });
  const dice = await new Roll(x.cost).evaluate(), price = dice.total * x.factor;
  await dice.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'fabricacao', title: 'Interrogar', result: `Custo: T$ ${price}` }) });
  if (!(await charge(actor, price, 'interrogar'))) return null;
  const total = await rollSkill(actor, 'inve', 'Interrogar', `${x.bonus ? '+2 (pagou o dobro) ' : ''}contra CD ${x.dc}`);
  if (total === null) return null;
  await advance(3600);
  return postCard(actor, { tool: 'fabricacao', tone: total + x.bonus >= x.dc ? 'success' : 'error', title: total + x.bonus >= x.dc ? 'Descobriu' : 'Ninguém contou', subtitle: actor.name, rows: [['Teste', `${total + x.bonus} contra CD ${x.dc}`], ['Pago', `T$ ${price}`], ['Tempo', '1 hora']] });
}

/** Rastrear: a janela monta a CD. */
export async function track(actor) {
  own(actor);
  const old = !!getTableRules().oldSkillUses;
  const r = await ask('Rastrear', `<label class="t20tk-pl-field">Solo <select name="ground">${options(GROUNDS, 'comum')}</select></label><label class="t20tk-pl-field">Criaturas <select name="size">${options(TRACK_SIZES, 'med')}</select></label>
    <label class="t20tk-pl-field">Quantas <input type="number" name="count" min="1" value="1"></label><label class="t20tk-pl-field">Dias desde o rastro <input type="number" name="days" min="0" value="0"></label><label class="t20tk-bz-check"><input type="checkbox" name="dark"> Noite, chuva ou neblina</label>`, 'Rastrear');
  if (!r) return null;
  const dc = trackDC({ ...r, dark: !!r.dark, old });
  const total = await rollSkill(actor, 'sobr', 'Rastrear', `contra CD ${dc}`);
  if (total === null) return null;
  await postCard(actor, { tool: 'fabricacao', tone: total >= dc ? 'success' : 'error', title: total >= dc ? 'Achou os rastros' : 'Perdeu os rastros', subtitle: actor.name, rows: [['Teste', `${total} contra CD ${dc}`]], note: `Enquanto rastreia, anda a metade do deslocamento. ${total >= dc ? 'Um teste por dia de perseguição.' : 'Tentar de novo gasta mais um dia.'}${old ? ' CD da edição original.' : ''}` });
  return total >= dc;
}

/* ---------- casamento ---------- */

export const weddingOf = actor => actor?.flags?.[MODULE_ID]?.[WEDDING_FLAG] ?? null;
const partnerOf = actor => { const w = weddingOf(actor); return w ? fromUuidSync(w.uuid) : null; };

/** Casa dois personagens: T$ 150 por pessoa, reserva conjunta de 3 PM. */
async function marry(actor) {
  const list = (game.actors ?? []).filter(a => a.type === 'character' && a.id !== actor.id && !partnerOf(a)).map(a => [a.uuid, a.name]);
  if (!list.length) { ui.notifications.warn('Não há outro personagem solteiro para casar.'); return null; }
  const r = await ask('Casamento', `<p>T$ 150 por pessoa. O casal ganha uma reserva conjunta de ${WEDDING_PM} PM.</p><label class="t20tk-pl-field">Com <select name="uuid">${options(list)}</select></label><label class="t20tk-bz-check"><input type="checkbox" name="both"> ${escapeHtml(actor.name)} paga pelos dois</label>`, 'Casar');
  if (!r) return null;
  const price = r.both ? 300 : 150;
  if (!(await charge(actor, price, 'o casamento'))) return null;
  let done;
  try { done = await gmCall('fabricacao.casar', { a: actor.uuid, b: r.uuid, pay: !r.both }); }
  catch (error) { await receive(actor, toTC(price)); throw error; }   // sem mestre conectado: o dinheiro volta
  return postCard(actor, { tool: 'fabricacao', tone: 'success', title: 'Casamento', subtitle: `${actor.name} e ${list.find(([u]) => u === r.uuid)[1]}`, rows: [['Reserva conjunta', `${WEDDING_PM} PM`], ['Falta pagar', done?.paid === false ? `T$ 150 de ${list.find(([u]) => u === r.uuid)[1]}, na ficha dele(a)` : '']], note: 'Só em alcance curto um do outro. Volta com o descanso de qualquer um dos dois (Deuses de Arton p. 54).' });
}
async function marryNow({ a, b, pay: payB }, user) {
  const one = await fromUuid(a), two = await fromUuid(b);
  if (!one || !two || !(user?.isGM || one.testUserPermission?.(user, 'OWNER'))) throw new Error('Personagem não encontrado.');
  const taken = [one, two].find(partnerOf);
  if (taken) throw new Error(`${taken.name} já tem um casamento.`);
  // Só cobra da outra ficha quando quem pediu também a controla; senão o cartão lembra de combinar.
  const paid = !payB || ((user?.isGM || two.testUserPermission?.(user, 'OWNER')) && await pay(two, toTC(150)));
  await one.update({ [`flags.${MODULE_ID}.${WEDDING_FLAG}`]: { uuid: two.uuid, pm: WEDDING_PM } });
  await two.update({ [`flags.${MODULE_ID}.${WEDDING_FLAG}`]: { uuid: one.uuid, pm: WEDDING_PM } });
  return { paid: !!paid };
}
/** Muda a reserva nas duas fichas. `n` negativo gasta e devolve esses PM ao mana de quem usa. */
async function weddingNow({ uuid, n }, user) {
  const actor = await fromUuid(uuid), w = weddingOf(actor);
  if (!w || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw new Error('Sem casamento nesta ficha.');
  const next = weddingPool(w.pm, n), delta = next - (Number(w.pm) || 0), other = await fromUuid(w.uuid);
  await actor.update({ [`flags.${MODULE_ID}.${WEDDING_FLAG}.pm`]: next });
  if (weddingOf(other)) await other.update({ [`flags.${MODULE_ID}.${WEDDING_FLAG}.pm`]: next });
  return delta;
}
async function useWedding(actor) {
  const w = weddingOf(actor), other = partnerOf(actor);
  if (!w?.pm) { ui.notifications.info('A reserva do casal está vazia.'); return null; }
  const { distance } = await import('../poderes/reacoes.js');
  const a = actor.getActiveTokens?.()[0], b = other?.getActiveTokens?.()[0], d = a && b ? distance(a, b) : null;
  if (d !== null && d > 9 && !game.user?.isGM) { ui.notifications.warn('Só em alcance curto (9m) um do outro.'); return null; }
  const r = await ask('Reserva do casal', `<label class="t20tk-pl-field">PM para usar <input type="number" name="n" min="1" max="${w.pm}" value="1"></label>${d === null ? '<p class="t20tk-bz-warn">Confira se estão em alcance curto.</p>' : ''}`, 'Usar');
  const n = Math.min(w.pm, Math.floor(Number(r?.n) || 0));
  if (n < 1) return null;
  await gmCall('fabricacao.casal', { uuid: actor.uuid, n: -n });
  const { grantTemp } = await import('../core/temporarios.js');
  await grantTemp(actor, { id: 'casamento', nome: 'Reserva do casal', pm: n, expira: 'cena', soma: true });
  return postCard(actor, { tool: 'fabricacao', title: `${n} PM da reserva do casal`, subtitle: `${actor.name} e ${other?.name ?? ''}`, rows: [['Restam', `${w.pm - n} de ${WEDDING_PM}`]] });
}

/* ---------- lista da aba Trabalho ---------- */

const used = (actor, id) => usedThisAdventure(actor, id);
/** Ajudas que esta ficha pode usar: [{ id, title, text, buttons: [[ação, rótulo, liberado]] }]. */
export function helpList(actor) {
  const has = n => hasPower(actor, n), out = [];
  const add = (title, text, ...buttons) => out.push({ title, text, buttons });
  if (has('Antigo Mestre') || has('Seguidor')) add('Antigo Mestre', 'Uma vez por aventura, um parceiro mestre por uma cena, fora do limite (JdA p. 94).', ['master', used(actor, 'antigoMestre') ? 'Já usado nesta aventura' : 'Chamar', !used(actor, 'antigoMestre')]);
  if (has('Rebelde Agitador')) add('Rebelde Agitador', `Uma vez por aventura, um dia e Diplomacia CD 10: pessoas que viram parceiros iniciantes por uma cena (Atlas de Arton p. 477). À espera: ${rebelsLeft(actor)}.`, ['agitate', 'Convencer pessoas', !used(actor, 'agitador')], ['rebel', 'Chamar uma', rebelsLeft(actor) > 0]);
  if (has('Receptador das Nuvens')) add('Receptador das Nuvens', `Um dia nos contatos de Vectora: aparato com uma magia de 1º círculo (Atlas de Arton p. 478). Tem ${devices(actor).length} de ${DEVICE_MAX}.`, ['device', 'Obter aparato', devices(actor).length < DEVICE_MAX]);
  if (has('Flecha da Morte')) { const p = deathArrow(archerPowers(actor)); add('Flecha da Morte', `Um dia e T$ ${DEATH_ARROW_COST}. Até ${p.max} flecha(s) (Heróis de Arton p. 120).`, ['arrow', 'Criar flecha', true]); }
  for (const d of REMAKES) if (has(d.power)) add(d.item, `Se perdeu, refaz com um dia e T$ 100 (${d.book}).`, [d.id, 'Refazer', true]);
  if (['Cabeça nas Nuvens', 'Engenharia Aeronáutica'].some(has)) add('Ornitóptero goblin', `Uma semana, T$ ${ORNITHOPTER.cost} e Ofício (artesão) CD ${ORNITHOPTER.dc} (Heróis de Arton p. 108).`, ['ornithopter', 'Construir', true]);
  add('Mercenários por uma cena', 'De T$ 30 a T$ 300 (Heróis de Arton p. 229).', ['hire', 'Contratar', true]);
  add('Extrair recursos de criatura', `Sobrevivência ou Ofício, CD 15 + ND, ${has('Vendedor de Carcaças') ? '1 minuto e +5 (Vendedor de Carcaças)' : '1 hora'} (JdA p. 284).`, ['extract', 'Extrair', true]);
  add('Interrogar e rastrear', getTableRules().oldSkillUses ? 'Com as CDs da edição original (p. 120 e 123).' : 'Interrogar: uma hora e T$ 3d6. Rastrear: CD pelo solo (JdA p. 119 e 123).', ['gossip', 'Interrogar', true], ['track', 'Rastrear', true]);
  if (sheetSkills(actor).find(s => s.key === 'cura')?.trained) add('Medicina', 'Ação completa, Cura CD 15, uma vez por dia em cada criatura. Marque o alvo no mapa, ou cura a si (JdA p. 117).', ['medicine', 'Tratar', true]);
  const w = weddingOf(actor);
  add('Casamento', w ? `Casado com ${partnerOf(actor)?.name ?? '?'}. Reserva: ${w.pm} de ${WEDDING_PM} PM.` : 'T$ 150 por pessoa: reserva conjunta de 3 PM em alcance curto (Deuses de Arton p. 54).', w ? ['wedding', 'Usar PM', w.pm > 0] : ['marry', 'Casar', true]);
  return out;
}

const RUN = {
  master: oldMaster, agitate, rebel: callRebel, hire, device, arrow, ornithopter: buildOrnithopter, extract, gossip, track, medicine, marry, wedding: useWedding,
  maleta: a => remake(a, REMAKES[0]), traje: a => remake(a, REMAKES[1])
};
/** Executa uma ajuda da lista pelo id do botão. */
export async function runHelp(actor, id) {
  own(actor);
  if (!RUN[id]) throw new Error(`Ajuda desconhecida: ${id}.`);
  return RUN[id](actor);
}

/* ---------- ganchos ---------- */

let installed = false;
export function installAjudas() {
  if (installed) return;
  installed = true;
  registerGmAction('fabricacao.casar', marryNow);
  registerGmAction('fabricacao.casal', weddingNow);
  // A reserva volta com o descanso de qualquer um dos dois.
  Hooks.on('t20Toolkit.nightRest', ({ actor }) => {
    if (weddingOf(actor) && weddingOf(actor).pm < WEDDING_PM && actor.isOwner) gmCall('fabricacao.casal', { uuid: actor.uuid, n: WEDDING_PM }).catch(error => console.error('[T20 Toolkit] Casamento:', error));
  });
  // Aparato apagado leva a magia dele.
  Hooks.on('deleteItem', (item, _options, userId) => {
    const id = item.flags?.[MODULE_ID]?.[DEVICE_FLAG];
    if (id && userId === game.user?.id && item.parent?.items?.get?.(id)) item.parent.items.get(id).delete().catch(() => null);
  });
}
