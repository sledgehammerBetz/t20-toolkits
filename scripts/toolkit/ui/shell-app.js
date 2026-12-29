/**
 * Janelas do Toolkit: cada ferramenta tem a dela. No open, `new App({ ...hosted(), ... })` e `return present(app)`;
 * para uma que já está aberta, reopen() (frame.js).
 */

/** Opções comuns do construtor das janelas. */
export const hosted = () => ({});

/**
 * O mesmo, para as telas com cena e painel ao lado (Domínios, Negócios, Buscador, Engenhocas, Escriba): largura em que o
 * painel cabe à direita (abaixo de 1080 px ele desce), sem passar da tela.
 */
export const hostedWide = () => ({
  position: { width: Math.min(1200, (globalThis.innerWidth || 1280) - 40), height: Math.min(840, (globalThis.innerHeight || 900) - 40) }
});

/** Desenha a janela e a devolve. */
export async function present(app) {
  await app.render({ force: true });
  return app;
}
