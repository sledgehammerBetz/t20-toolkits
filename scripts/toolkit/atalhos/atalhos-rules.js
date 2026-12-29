/** Atalhos: o que cada um abre e em quem age (sem Foundry). */

/** `gm`: só o mestre; `map`: também tem botão no mapa. Todos têm atalho de teclado. */
export const DESTINOS = Object.freeze([
  { id: 'hub', label: 'T20 Toolkit (Início)', icon: 'fa-solid fa-dungeon', gm: false, map: false },
  { id: 'mestre', label: 'Painel do Mestre', icon: 'fa-solid fa-crown', gm: true, map: true },
  { id: 'encontros', label: 'Encontros', icon: 'fa-solid fa-skull', gm: true, map: true },
  { id: 'grupo', label: 'Grupo', icon: 'fa-solid fa-users', gm: false, map: true },
  { id: 'loja', label: 'Loja', icon: 'fa-solid fa-store', gm: false, map: true }
].map(Object.freeze));

/** Tokens com ficha, um por ficha: dois tokens ligados à mesma ficha não levam o dano duas vezes. */
export function batchTargets(tokens = []) {
  const seen = new Set();
  return tokens.filter(t => {
    const key = t?.actor?.uuid;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Tipos de dano do sistema: [[chave, rótulo]]. */
export const damageTypeChoices = (types = {}, localize = x => x) =>
  Object.entries(types ?? {}).map(([key, v]) => [key, localize(typeof v === 'string' ? v : v?.label ?? key)]);
