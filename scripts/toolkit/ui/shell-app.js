/**
 * Janelas do Toolkit: cada ferramenta tem a dela. No open, `new App({ ...hosted(), ... })` e `return present(app)`;
 * para uma que já está aberta, reopen() (frame.js).
 */

/** Opções comuns do construtor das janelas. */
export const hosted = () => ({});

/** Desenha a janela e a devolve. */
export async function present(app) {
  await app.render({ force: true });
  return app;
}
