/**
 * Auras dos devotos (poderes concedidos, JdA p. 132) — ganchos no Foundry.
 *  - Aura de Medo e Aura de Paz: ao usar o poder, o Toolkit põe na ficha um efeito com o nome do poder
 *    (dura a cena; o mestre também pode ligar e desligar à mão). Os testes de Vontade saem como botões no chat;
 *    quem passa fica imune àquela aura daquele personagem por um dia (flag `auraImune` do alvo, em tempo do mundo).
 *  - Aura de Medo: o mestre recalcula quem está no raio a cada movimento (junto com a Aura Sagrada); cada inimigo
 *    testa uma vez por aura ligada. Falhou: abalado (a condição do sistema dura a cena).
 *  - Aura de Paz: quem ataca ou usa uma habilidade contra o devoto, de dentro da aura, vê o aviso na janela
 *    e recebe o botão no chat. Falhou: perde a ação (o mestre desfaz o resultado).
 *  - Aura Restauradora: lembrete de +1 PV por dado quando o devoto ou um aliado a até 9 m rola uma cura.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, hasPower, actorLevel } from '../core/t20.js';
import { chatCard } from '../ui/chat.js';
import { enabled } from './poderes-actions.js';
import { tokenDistance, tokensInAura, queueSync } from './aura-actions.js';
import { SHORT, DEVOTO_AURAS, devotoKind, isEnemy, auraCD, isImmune, withImmunity, medoNewcomers, savePassed, diceCount } from './aura-rules.js';

const IMMUNE = 'auraImune';
const info = kind => DEVOTO_AURAS.find(a => a.id === kind);
const now = () => Number(game.time?.worldTime) || 0;
const log = error => console.error('[T20 Toolkit] Aura:', error);

const devotoEffect = (actor, kind) => [...(actor?.effects ?? [])].find(e => !e.disabled && devotoKind(e.name) === kind);
export const devotoActive = (actor, kind) => !!devotoEffect(actor, kind);
const powerItem = (actor, kind) => [...(actor?.items ?? [])].find(i => i.type === 'poder' && fold(i.name) === fold(info(kind)?.power));
export const immuneOf = actor => actor?.getFlag?.(MODULE_ID, IMMUNE) ?? {};

/** CD da aura deste personagem. */
export function cdFor(actor, kind) {
  return auraCD({ itemCD: powerItem(actor, kind)?.system?.resistencia?.cd, level: actorLevel(actor), car: actor?.system?.atributos?.car?.value });
}

/** Token do personagem na cena aberta (o do chat, se houver). */
function tokenOf(actor, speaker = null) {
  if (speaker?.token) {
    const t = game.scenes?.get(speaker.scene)?.tokens?.get(speaker.token);
    if (t) return t;
  }
  return actor?.token ?? actor?.getActiveTokens?.()[0]?.document ?? null;
}

/** Liga a aura no personagem (efeito da cena com o nome do poder). Não duplica. */
export async function activateDevoto(actor, kind) {
  if (!actor || devotoActive(actor, kind)) return null;
  const a = info(kind);
  const item = powerItem(actor, kind);
  const [effect] = await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: a.power, img: item?.img || 'icons/svg/aura.svg', type: 'base', disabled: false, transfer: false,
    origin: item?.uuid ?? actor.uuid,
    description: `${a.text} (${a.book})`,
    changes: [],
    flags: { tormenta20: { durationScene: true }, [MODULE_ID]: { auraDevoto: kind, testados: [] } }
  }]);
  return effect ?? null;
}

/* ---------- cartão com os testes ---------- */

const outcome = kind => (kind === 'medo' ? 'abalado até o fim da cena' : 'perde a ação');

async function postSaveCard(kind, sourceActor, sourceToken, tokens, subtitle) {
  if (!tokens.length) return null;
  const cd = cdFor(sourceActor, kind);
  const btn = t => `<button type="button" data-t20tk-devoto="${kind}" data-token="${escapeHtml(t.uuid)}" data-source="${escapeHtml(sourceActor.uuid)}" data-cd="${cd}"><i class="fa-solid fa-dice-d20" inert></i> ${escapeHtml(t.name)}: Vontade</button>`;
  const html = `<p class="t20tk-chat-sub">Vontade CD ${cd}</p>${tokens.map(btn).join('')}<p class="t20tk-chat-note">Falhou: ${outcome(kind)}. Passou: imune a esta aura por um dia.</p>`;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: sourceActor, token: sourceToken }),
    content: chatCard({ tool: 'poderes', title: info(kind).power, subtitle, html }),
    flags: { [MODULE_ID]: { devoto: kind } }
  });
}

/** Rola Vontade do alvo e aplica o resultado. */
export async function resolveSave(kind, tokenUuid, sourceUuid, cd) {
  const token = await fromUuid(tokenUuid);
  const actor = token?.actor;
  if (!actor) return null;
  if (!actor.isOwner) { ui.notifications.warn('Só o mestre ou o dono da ficha rola este teste.'); return null; }
  const source = await fromUuid(sourceUuid);
  const roll = await new Roll('1d20 + @v', { v: Number(actor.system?.pericias?.vont?.value) || 0 }).evaluate();
  const passed = savePassed(roll.total, cd);
  if (passed) await actor.setFlag(MODULE_ID, IMMUNE, withImmunity(immuneOf(actor), kind, source?.id ?? '', now()));
  else if (kind === 'medo' && !actor.statuses?.has?.('abalado')) await actor.toggleStatusEffect('abalado', { active: true });
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor, token }),
    flavor: `Vontade (CD ${cd}) contra ${info(kind).power}${source ? ` de ${source.name}` : ''}: ${passed ? 'passou, imune por um dia' : `falhou, ${outcome(kind)}`}`,
    flags: { [MODULE_ID]: { devoto: kind } }
  });
  return { passed, total: roll.total };
}

/* ---------- Aura de Medo ---------- */

/** Recalcula quem entrou nas Auras de Medo da cena e pede os testes. Só o mestre. */
export async function syncMedo(scene = canvas?.scene) {
  if (!game.user?.isGM || !scene || !enabled()) return;
  for (const token of [...scene.tokens].filter(t => t.actor && devotoActive(t.actor, 'medo'))) {
    const effect = devotoEffect(token.actor, 'medo');
    const tested = effect.getFlag(MODULE_ID, 'testados') ?? [];
    const source = { id: token.id, token, radius: SHORT };
    const inside = tokensInAura(source, () => true, scene).map(t => ({
      id: t.id, disposition: t.disposition, immune: isImmune(immuneOf(t.actor), 'medo', token.actor.id, now())
    }));
    const ids = medoNewcomers(inside, tested, token.disposition);
    if (!ids.length) continue;
    await effect.setFlag(MODULE_ID, 'testados', [...tested, ...ids]);
    await postSaveCard('medo', token.actor, token, ids.map(id => scene.tokens.get(id)), 'Inimigos que entraram na aura');
  }
}

/* ---------- Aura de Paz ---------- */

/** Devotos com Aura de Paz protegidos contra este atacante (alvos dele dentro da aura, inimigos, sem imunidade). */
export function pazGuards(attacker, attackerToken, targets) {
  if (!attacker || !attackerToken) return [];
  return targets.filter(t => t?.actor && t.actor !== attacker && devotoActive(t.actor, 'paz')
    && isEnemy(t.disposition, attackerToken.disposition)
    && tokenDistance(t, attackerToken) <= SHORT
    && !isImmune(immuneOf(attacker), 'paz', t.actor.id, now()));
}

const userTargetDocs = () => [...(game.user?.targets ?? [])].map(t => t.document ?? t);

function onAbilityDialog(app, html) {
  if (!enabled()) return;
  const actor = app?.item?.actor;
  const guards = pazGuards(actor, tokenOf(actor), userTargetDocs());
  if (!guards.length) return;
  const root = html?.[0] ?? html;
  const notes = guards.map(g => `Aura de Paz de ${g.name}: antes de agir contra ele, Vontade CD ${cdFor(g.actor, 'paz')}. Se falhar, perde a ação.`);
  root?.querySelector?.('form')?.insertAdjacentHTML('afterbegin', `<p class="notes t20tk-poderes-notes">${notes.map(escapeHtml).join('<br>')}</p>`);
}

/* ---------- Aura Restauradora ---------- */

const healingItem = item => (item?.system?.rolls ?? []).some(r => r?.type === 'dano' && (r.parts ?? []).some(p => p?.[1] === 'curapv'));

/** Quem tem Aura Restauradora e alcança este curandeiro (ele mesmo ou um aliado a até 9 m). */
export function restauradoras(healer, healerToken) {
  if (!healer) return [];
  if (hasPower(healer, 'Aura Restauradora')) return [healer];
  if (!healerToken?.parent) return [];
  return [...healerToken.parent.tokens].filter(t => t.actor && t.actor !== healer && hasPower(t.actor, 'Aura Restauradora')
    && t.disposition === healerToken.disposition && tokenDistance(t, healerToken) <= SHORT).map(t => t.actor);
}

/* ---------- depois de uma mensagem do sistema ---------- */

const messageItem = (actor, message) => {
  const id = String(message?.content ?? '').match(/data-item-id="([^"]+)"/)?.[1];
  return id ? actor?.items?.get?.(id) ?? null : null;
};

async function onChatMessage(message, userId) {
  if (userId !== game.user.id || !enabled() || message.flags?.[MODULE_ID]) return;
  const actor = ChatMessage.getSpeakerActor(message.speaker);
  if (!actor?.isOwner) return;
  const item = messageItem(actor, message);
  if (!item) return;
  const token = tokenOf(actor, message.speaker);

  // Usou o poder: liga a aura.
  const kind = item.type === 'poder' ? devotoKind(item.name) : '';
  if (kind) await activateDevoto(actor, kind);

  // Ação contra um devoto com Aura de Paz.
  for (const g of pazGuards(actor, token, userTargetDocs())) {
    await postSaveCard('paz', g.actor, g, [token], `${actor.name} agiu contra ${g.name}`);
  }

  // Cura perto de quem tem Aura Restauradora.
  if (healingItem(item)) {
    const dice = (message.rolls ?? []).filter(r => !(r.dice ?? []).some(d => d.faces === 20)).reduce((n, r) => n + diceCount(r), 0);
    const from = restauradoras(actor, token);
    if (dice && from.length) {
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: chatCard({ tool: 'poderes', title: 'Aura Restauradora', html: `<p class="t20tk-chat-note">${escapeHtml(`Aura de ${from[0].name}: esta cura recupera +${dice} PV (um por dado).`)}</p>` }),
        flags: { [MODULE_ID]: { devoto: 'restauradora' } }
      });
    }
  }
}

/* ---------- ganchos ---------- */

let installed = false;
export function installDevoto() {
  if (installed) return;
  installed = true;
  Hooks.on('createChatMessage', (message, _o, userId) => { onChatMessage(message, userId).catch(log); });
  Hooks.on('renderAbilityUseDialog', (app, html) => { try { onAbilityDialog(app, html); } catch (error) { log(error); } });
  for (const h of ['createActiveEffect', 'updateActiveEffect']) Hooks.on(h, (e, change) => {
    // Gravar a lista de quem já testou não precisa recalcular.
    if (devotoKind(e?.name) === 'medo' && !foundry.utils.hasProperty(change ?? {}, `flags.${MODULE_ID}.testados`)) queueSync();
  });
  Hooks.on('renderChatMessageHTML', (message, html) => {
    for (const button of html?.querySelectorAll?.('[data-t20tk-devoto]') ?? []) {
      button.addEventListener('click', async ev => {
        ev.preventDefault();
        button.disabled = true;
        try {
          const r = await resolveSave(button.dataset.t20tkDevoto, button.dataset.token, button.dataset.source, Number(button.dataset.cd));
          if (!r) button.disabled = false;
        } catch (error) { log(error); button.disabled = false; }
      });
    }
  });
}
