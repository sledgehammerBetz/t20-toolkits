/**
 * Lugares de Arton na mesa (regras em lugares-rules.js): o lugar fica na cena e vale para quem conjura nela. O cartão da
 * magia ganha a companhia de outro, com o botão do teste de Misticismo; quem controla o conjurador rola.
 */
import { MODULE_ID } from '../../constants.js';
import { hookName } from '../core/events-rules.js';
import { hasPower, spellCircle } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { PLACES, chaosEffect, placeOf, placeSource, placeSpell } from './lugares-rules.js';

const FLAG = 'lugar', CARD = 'lugarTeste';
const log = error => console.error('[T20 Toolkit] Lugar:', error);

/** Lugar marcado numa cena (sem `scene`: a cena vista, ou a ativa). '' se nenhum. */
export function currentPlace(scene = game.scenes?.viewed ?? game.scenes?.active) {
  const id = scene?.flags?.[MODULE_ID]?.[FLAG] ?? '';
  return placeOf(id) ? id : '';
}

/** Mestre: marca o lugar na cena ('' tira) e avisa no chat. */
export async function setPlace(id = '', scene = game.scenes?.viewed ?? game.scenes?.active) {
  if (!game.user?.isGM) throw new Error('Só o mestre muda o lugar.');
  if (!scene) throw new Error('Abra uma cena.');
  if (id && !placeOf(id)) throw new Error(`Lugar desconhecido. Use ${Object.keys(PLACES).join(', ')}.`);
  await scene.update({ [`flags.${MODULE_ID}.${FLAG}`]: id });
  if (id) await postCard(null, { tool: 'mestre', title: PLACES[id].label, note: `${PLACES[id].text} (${placeSource(id)})` });
  return id;
}

async function onSpell(p) {
  if (!p?.writer || !p.kinds?.includes('magia') || !p.actor) return;
  const id = currentPlace(game.scenes?.get?.(p.message?.speaker?.scene) ?? undefined);
  if (!id) return;
  const data = p.message?.flags?.tormenta20?.itemData ?? p.item?.system ?? {};
  const cost = Math.max(0, Number(data.ativacao?.custo ?? p.item?.system?.ativacao?.custo) || 0);
  const rolls = JSON.stringify(data.rolls ?? []);
  const r = placeSpell(id, { type: p.item?.system?.tipo, school: p.item?.system?.escola, cost, negative: /trevas/.test(rolls), heals: /cura/.test(rolls) });
  if (!r) return;
  if (r.pm) await p.actor.spendMana(r.pm, 0, false);
  await postCard(p.actor, {
    tool: 'mestre', tone: 'warning', title: `${p.item.name} em ${PLACES[id].label}`, subtitle: p.actor.name,
    rows: [['Misticismo', r.cd ? `CD ${r.cd}` : ''], ['PM', r.pm ? `+${r.pm}, já cobrado` : '']], html: r.cd ? '<div data-t20tk-lugar></div>' : '',
    note: `${r.text} (${placeSource(id)})`,
    flags: r.cd ? { [MODULE_ID]: { [CARD]: { place: id, actor: p.actor.uuid, spell: p.item.name, cd: r.cd, cost, circle: spellCircle(p.item) || 1, done: false } } } : {}
  });
}

/** Área desencantada: cobra 1 PM a mais de toda habilidade que gasta PM. */
async function onAbility(p) {
  if (!p?.writer || !p.item || !p.actor?.isOwner || currentPlace(game.scenes?.get?.(p.message?.speaker?.scene) ?? undefined) !== 'desencantada') return;
  const cost = Number(p.message?.flags?.tormenta20?.itemData?.ativacao?.custo ?? p.item.system?.ativacao?.custo) || 0;
  if (cost <= 0) return;
  await p.actor.spendMana(1, 0, false);
  await postCard(p.actor, { tool: 'mestre', tone: 'warning', title: `${p.item.name}: +1 PM`, subtitle: p.actor.name, note: `Área desencantada, já cobrado (${placeSource('desencantada')}).` });
}

const URBAN = Object.freeze(['conh', 'inve', 'ladi', 'nobr']);
/** Comunidade: liga e desliga o efeito da Manha da Cidade em quem tem o poder. Só o mestre grava. */
export async function syncUrban(actors = null) {
  if (!isActiveGM()) return;
  const on = currentPlace(game.scenes?.active) === 'comunidade';
  for (const actor of actors ?? new Set([...game.actors.filter(a => a.type === 'character'), ...(canvas?.scene?.tokens ?? []).map(t => t.actor).filter(Boolean)])) {
    const old = [...actor.effects].find(e => e.flags?.[MODULE_ID]?.manha), want = on && hasPower(actor, 'Manha da Cidade');
    if (!want) { if (old) await old.delete(); continue; }
    const n = Math.max(1, Number(actor.system?.atributos?.sab?.value) || 0);
    const changes = URBAN.map(k => ({ key: `system.pericias.${k}.bonus`, mode: 2, value: String(n), priority: null }));
    if (old) { if (old.changes[0]?.value !== String(n)) await old.update({ changes }); continue; }
    await actor.createEmbeddedDocuments('ActiveEffect', [{
      name: 'Manha da Cidade', img: 'icons/svg/city.svg', type: 'base', changes, flags: { tormenta20: { onuse: false, durationScene: false }, [MODULE_ID]: { manha: true } },
      description: '<p>Numa comunidade: soma a Sabedoria nestas perícias e pode usá-las sem treino (Guia de Deuses Menores p. 38).</p>'
    }]);
  }
}

/** Rola o Misticismo de um cartão de lugar. Devolve { passed, d8? }, ou null se a janela foi fechada. */
export async function rollPlaceTest(message) {
  const t = message?.flags?.[MODULE_ID]?.[CARD];
  const actor = t && await fromUuid(t.actor);
  if (!actor?.isOwner || t.done) return null;
  const roll = await actor.rollPericia('mist', { message: false, event: { shiftKey: false } });
  if (!roll) return null;
  const passed = roll.total >= t.cd, speaker = ChatMessage.getSpeaker({ actor });
  await roll.toMessage({ speaker, flavor: chatFlavor({ tool: 'mestre', title: `${t.spell} em ${PLACES[t.place].label}`, result: `Misticismo CD ${t.cd}: ${passed ? 'passou, a magia funciona' : t.place === 'caos' ? 'falhou, efeito colateral' : 'falhou, a magia não tem efeito'}`, tone: passed ? 'success' : 'error' }) });
  if (message.isOwner) await message.update({ [`flags.${MODULE_ID}.${CARD}.done`]: true });
  if (passed || t.place !== 'caos') return { passed };
  const die = await new Roll('1d8').evaluate(), effect = chaosEffect(die.total);
  await die.toMessage({ speaker, flavor: chatFlavor({ tool: 'mestre', title: 'Caos arcano', result: effect.text, tone: 'warning' }) });
  if (effect.pm && t.cost) await actor.spendMana(t.cost, 0, effect.pm === 'volta');
  if (effect.blast) {
    const blast = await new Roll(`${4 * t.circle}d6[essencia]`, {}, { type: 'damage' }).evaluate();
    await blast.toMessage({ speaker, flavor: chatFlavor({ tool: 'mestre', title: 'Explosão arcana', result: `Já aplicada em ${actor.name}. Aplique também nos adjacentes.`, tone: 'error' }) });
    await actor.applyDamageV2(blast, 1);
  }
  return { passed, d8: die.total };
}

function decorate(message, html) {
  const t = message?.flags?.[MODULE_ID]?.[CARD], box = t && html?.querySelector?.('[data-t20tk-lugar]');
  if (!box || box.childElementCount || t.done || !globalThis.fromUuidSync?.(t.actor)?.isOwner) return;
  box.innerHTML = `<button type="button">Testar Misticismo (CD ${Number(t.cd)})</button>`;
  const button = box.firstElementChild;
  button.addEventListener('click', async ev => {
    ev.preventDefault();
    button.disabled = true;
    try { if (!await rollPlaceTest(message)) button.disabled = false; } catch (error) { log(error); ui.notifications.error(error.message); button.disabled = false; }
  });
}

let installed = false;
export function installLugares() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('roll'), p => { onSpell(p).catch(log); onAbility(p).catch(log); });
  Hooks.on('updateScene', (_scene, change) => { if (foundry.utils.hasProperty(change, `flags.${MODULE_ID}.${FLAG}`) || 'active' in change) syncUrban().catch(log); });
  Hooks.on('createToken', doc => { if (doc.actor) syncUrban([doc.actor]).catch(log); });
  Hooks.on('renderChatMessageHTML', (message, html) => { try { decorate(message, html); } catch (error) { log(error); } });
}
