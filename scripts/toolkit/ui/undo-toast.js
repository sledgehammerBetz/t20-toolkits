/**
 * Aviso com Desfazer (Figma: componente "Aviso com Desfazer", 274:94; Etapa 4, M3).
 * Para remoções que dá para refazer num clique (Tirar do balcão, Tirar da vitrine): a coisa sai na hora e o
 * aviso fica 8 s no canto de baixo da janela, com Desfazer e fechar.
 *
 * O redesenho da ferramenta troca todo o HTML dela, então o aviso mora no estado da janela (`app._t20Undo`) e
 * volta a ser montado a cada render: chame mountUndo(this) no _onRender.
 */
import { escapeHtml } from '../core/t20.js';
import { ico } from './frame.js';

export const UNDO_MS = 8000;

const rootOf = app => app?.element?.querySelector?.('.t20tk-frame') ?? app?.element ?? null;

/** Some com o aviso (tempo esgotado, fechar, Desfazer ou outro aviso no lugar). */
export function clearUndo(app) {
  const s = app?._t20Undo;
  if (s) clearTimeout(s.timer);
  if (app) app._t20Undo = null;
  rootOf(app)?.querySelector?.(':scope > .t20tk-undo')?.remove();
}

/**
 * Mostra o aviso. `message` é texto cru; `undo` desfaz a remoção (pode ser async).
 * Um aviso novo troca o anterior (a remoção anterior fica valendo).
 */
export function offerUndo(app, { message, undo, ms = UNDO_MS }) {
  if (!app) return;
  clearUndo(app);
  const state = { message, undo, announced: false };
  state.timer = setTimeout(() => { if (app._t20Undo === state) clearUndo(app); }, ms);
  app._t20Undo = state;
  mountUndo(app);
}

/** Monta (ou remonta depois de um render) o aviso ativo da janela. */
export function mountUndo(app) {
  const root = rootOf(app);
  if (!root?.querySelector) return;
  root.querySelector(':scope > .t20tk-undo')?.remove();
  const s = app._t20Undo;
  if (!s) return;
  const el = root.ownerDocument.createElement('div');
  el.className = 't20tk-undo';
  // Só anuncia no leitor de tela na primeira vez (o render remonta o aviso sem repetir a fala).
  if (!s.announced) { el.setAttribute('role', 'status'); s.announced = true; }
  el.innerHTML = `<span class="t20tk-undo-ok">${ico('check')}</span><span class="t20tk-undo-msg">${escapeHtml(s.message)}</span>
    <button type="button" class="t20tk-ui-button t20tk-undo-btn">${ico('undo')}Desfazer</button>
    <button type="button" class="t20tk-undo-close" data-tooltip="Fechar aviso" aria-label="Fechar aviso">${ico('x')}</button>`;
  el.querySelector('.t20tk-undo-btn').addEventListener('click', async ev => {
    ev.preventDefault(); ev.stopPropagation();
    clearUndo(app);
    try { await s.undo?.(); } catch (error) {
      console.error('[T20 Toolkit] Falha ao desfazer:', error);
      globalThis.ui?.notifications?.error?.('T20 Toolkit: não foi possível desfazer.');
    }
  });
  el.querySelector('.t20tk-undo-close').addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); clearUndo(app); });
  root.append(el);
}
