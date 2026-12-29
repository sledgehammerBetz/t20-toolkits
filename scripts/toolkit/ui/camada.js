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

export const removeLayer = id => globalThis.document?.getElementById(id)?.remove();
