/**
 * Fichas do mundo e dos tokens sem vínculo, em todas as cenas, sem montar as que não interessam.
 *
 * `token.actor` de um token sem vínculo monta a ficha inteira dele (dados, itens, efeitos) na primeira leitura. Percorrer
 * todas as cenas por `token.actor` montava a ficha de cada token do mundo. Aqui cada token passa antes por `test`, que lê
 * só os dados gravados: os do token (o que ele tem de diferente) e os da ficha de origem (o que ele herda).
 *
 * Na dúvida o token entra: cena aberta (a ficha já está montada), token mexido nesta sessão ou sem dados para ler. Quem
 * chama continua conferindo a ficha de verdade; o teste só evita montar à toa.
 */
const touched = new Set(); // uuid dos tokens mexidos nesta sessão: os dados gravados que lemos podem estar atrasados
const touch = token => { if (token?.uuid) touched.add(token.uuid); };

if (globalThis.Hooks?.on) {
  for (const h of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) Hooks.on(h, effect => {
    const parent = effect?.parent;
    touch((parent?.documentName === 'Actor' ? parent : parent?.parent)?.token);
  });
  Hooks.on('updateActor', actor => touch(actor?.token));
  Hooks.on('updateActorDelta', delta => touch(delta?.parent));
  Hooks.on('createToken', touch);
  Hooks.on('updateToken', (token, change) => { if (change && ('delta' in change || 'actorId' in change || 'actorLink' in change)) touch(token); });
}

const sourceOf = token => (token?._source && 'delta' in token._source ? token._source.delta ?? {} : null);

/** O token pode ter o que `test` procura? */
function mayMatch(token, scene, test) {
  if (scene === globalThis.canvas?.scene || touched.has(token.uuid)) return true;
  const source = sourceOf(token), base = token.actorId ? game.actors?.get?.(token.actorId) : null;
  return !source || test(source) || (!!base && test(base));
}

/**
 * Fichas dos tokens sem vínculo que podem passar em `test`.
 * @param {(data: { flags?: object, effects?: Iterable }) => boolean} test  recebe dados gravados ou uma ficha
 */
export function unlinkedActors(test) {
  const out = new Set();
  for (const scene of game.scenes ?? []) for (const token of scene.tokens ?? []) {
    if (token.actorLink || !mayMatch(token, scene, test)) continue;
    if (token.actor) out.add(token.actor);
  }
  return out;
}

/** Algum efeito (dos dados gravados ou da ficha) passa em `test`? Ignora os que o token apagou da ficha de origem. */
export const someEffect = (data, test) => [...(data?.effects ?? [])].some(e => !e._tombstone && test(e));
