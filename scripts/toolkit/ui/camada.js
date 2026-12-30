/**
 * Camadas do Toolkit por cima da tela do Foundry (aviso grande, faixa do combate, barra do personagem): um elemento por
 * id, com as cores das janelas. Não é uma janela: não entra na pilha nem tem posição salva.
 */
import { getToolkitTheme, paintTheme } from './theme-controller.js';

/** Cria ou devolve a camada. `host`: onde entra (o padrão é o corpo da página). */
export function layer(id, cls, host = globalThis.document?.body) {
  let el = globalThis.document?.getElementById(id);
  if (el || !host) return el ?? null;
  el = globalThis.document.createElement('div');
  el.id = id;
  el.className = `t20tk-shell ${cls}`;
  host.append(el);
  paintTheme(getToolkitTheme());
  return el;
}

/**
 * Trecho livre da tela, entre a coluna esquerda do Foundry (`from`) e a barra lateral. A barra lateral é lida pelo
 * estado e pela largura das abas e do conteúdo: quando o gancho chega, a posição e a largura dela ainda são as de antes da animação. `#ui-right` não serve, porque
 * inclui a coluna dos avisos do chat, que fica vazia.
 */
export function freeSpan(from = 'ui-left-column-1', { doc = globalThis.document, width = globalThis.innerWidth, open = !!globalThis.ui?.sidebar?.expanded } = {}) {
  const wide = id => doc?.getElementById(id)?.offsetWidth ?? 0;
  const left = doc?.getElementById(from)?.getBoundingClientRect?.().right ?? 0;
  const right = width - wide('sidebar-tabs') - (open ? wide('sidebar-content') : 0);
  return { left: left < width / 2 ? left : 0, right: right > width / 2 ? right : width };
}
/** Centraliza a camada no trecho livre, sem passar da largura dele. */
export function centerIn(el, { left, right }, margin = 12) {
  el.style.left = `${(left + right) / 2}px`;
  el.style.maxWidth = `${Math.max(280, right - left - margin * 2)}px`;
}

export const removeLayer = id => globalThis.document?.getElementById(id)?.remove();
