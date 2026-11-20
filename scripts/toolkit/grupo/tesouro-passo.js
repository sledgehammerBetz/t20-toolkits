/**
 * Tesouro passo a passo: cada dado da cadeia (d% do dinheiro, d% dos itens, tipo, melhorias, riquezas…) é rolado
 * por alguém, um por vez, em vez de tudo de uma vez.
 *
 * - Quem rola é o mestre (botão na aba Tesouro do Grupo) ou um jogador: o mestre manda o pedido pelo socket
 *   (`grupo.treasureStep`) e o jogador vê uma janela pequena com o botão Rolar. A rolagem do jogador vai para o
 *   chat como rolagem de verdade (com Dice So Nice) e marcada com o passo; o mestre lê o total da própria mensagem,
 *   só se quem a criou for o jogador escolhido.
 * - O mestre pode rolar no lugar do jogador (se ele saiu ou demorou) ou cancelar o tesouro.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { registerClientAction, sendToUsers } from '../core/socket.js';
import { toolkitDialog } from '../ui/dialog.js';

const FLAG = 'treasureStep';
const sessions = new Map();
const prompts = new Map();
let installed = false;

export function installTreasureSteps() {
  if (installed) return;
  installed = true;
  registerClientAction('grupo.treasureStep', payload => openStepPrompt(payload));
  registerClientAction('grupo.treasureStepDone', ({ stepId }) => closePrompt(stepId));
  Hooks.on('createChatMessage', message => {
    const f = message?.flags?.[MODULE_ID]?.[FLAG];
    if (!f || !game.user?.isGM) return;
    sessions.get(f.sessionId)?.receive(f.stepId, message);
  });
}

/** Sessão do passo a passo, do lado do mestre. `roll(formula, label)` é o que o tesouro usa no lugar do dado. */
export class TreasureSteps {
  /**
   * @param {object} o
   * @param {string|null} [o.userId]  jogador que rola; vazio = o próprio mestre, na janela
   * @param {Function} [o.onChange]   chamado a cada passo (a janela redesenha)
   */
  constructor({ userId = null, onChange = () => {} } = {}) {
    this.id = foundry.utils.randomID();
    this.userId = userId || null;
    this.onChange = onChange;
    this.steps = [];
    this.pending = null;
    this.done = false;
    sessions.set(this.id, this);
  }

  get user() { return this.userId ? game.users.get(this.userId) ?? null : null; }
  get rollerName() { return this.user?.name ?? 'Mestre'; }

  /** O dado do tesouro: espera alguém rolar `formula` e devolve o total. */
  roll = (formula, label = '') => new Promise((resolve, reject) => {
    if (this.done) { reject(new Error('Tesouro cancelado.')); return; }
    const stepId = foundry.utils.randomID();
    this.pending = { stepId, formula: String(formula), label: String(label || formula), resolve, reject };
    if (this.user) sendToUsers('grupo.treasureStep', { sessionId: this.id, stepId, formula: this.pending.formula, label: this.pending.label }, [this.userId]);
    this.onChange();
  });

  /** O mestre rola o passo atual (no lugar do jogador, se for o caso). */
  async rollHere() {
    const p = this.pending;
    if (!p) return;
    const r = await new Roll(p.formula).evaluate();
    await r.toMessage({ speaker: { alias: 'Mestre' }, flavor: `Tesouro — ${p.label}` });
    if (this.user) sendToUsers('grupo.treasureStepDone', { stepId: p.stepId }, [this.userId]);
    this.#resolve(p, r.total, game.user.name);
  }

  /** Rolagem do jogador que chegou pelo chat: vale só a do jogador escolhido e do passo atual. */
  receive(stepId, message) {
    const p = this.pending;
    if (!p || p.stepId !== stepId) return;
    const author = message.author?.id ?? message.author ?? message.user?.id;
    if (!this.userId || author !== this.userId) return;
    const roll = message.rolls?.[0];
    if (!roll || roll.formula.replace(/\s/g, '') !== p.formula.replace(/\s/g, '')) return;
    this.#resolve(p, roll.total, this.rollerName);
  }

  #resolve(p, total, by) {
    if (this.pending !== p) return;
    this.pending = null;
    this.steps.push({ label: p.label, formula: p.formula, total, by });
    p.resolve(total);
    this.onChange();
  }

  /** Encerra a sessão; com `cancel`, o tesouro em andamento para com erro. */
  close({ cancel = false } = {}) {
    const p = this.pending;
    this.done = true;
    this.pending = null;
    sessions.delete(this.id);
    if (p) {
      if (this.user) sendToUsers('grupo.treasureStepDone', { stepId: p.stepId }, [this.userId]);
      if (cancel) p.reject(Object.assign(new Error('Tesouro cancelado.'), { cancelled: true }));
    }
    this.onChange();
  }
}

/* ---------- jogador ---------- */

function closePrompt(stepId) {
  const d = prompts.get(stepId);
  prompts.delete(stepId);
  d?.close?.();
}

/** Janela do jogador: o que rolar e o botão Rolar. A rolagem vai ao chat marcada com o passo. */
async function openStepPrompt({ sessionId, stepId, formula, label }) {
  const DialogV2 = toolkitDialog();
  const dialog = new DialogV2({
    window: { title: 'Tesouro', icon: 'fa-solid fa-sack-dollar' },
    content: `<p>O mestre pede que você role o tesouro:</p><p><b>${escapeHtml(label)}</b> (${escapeHtml(formula)})</p>`,
    buttons: [{ action: 'roll', label: 'Rolar', icon: 'fa-solid fa-dice-d20', default: true }],
    submit: async result => {
      if (result !== 'roll') return;
      const r = await new Roll(formula).evaluate();
      const actor = game.user.character;
      await r.toMessage({
        speaker: actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker(),
        flavor: `Tesouro — ${label}`,
        flags: { [MODULE_ID]: { [FLAG]: { sessionId, stepId } } }
      });
    }
  });
  dialog.addEventListener?.('close', () => prompts.delete(stepId));
  prompts.set(stepId, dialog);
  await dialog.render({ force: true });
  return dialog;
}

