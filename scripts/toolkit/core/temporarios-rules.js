/**
 * PV e PM temporários — regras puras (testáveis sem o Foundry).
 *
 * Regra (JdA): temporários não acumulam (de duas fontes, fica o maior), são os primeiros a sair quando você perde
 * PV ou gasta PM (isso o sistema já faz em applyDamage, applyDamageV2 e spendMana) e acabam junto com a fonte.
 *
 * O Toolkit anota cada fonte no ator (flag `temporarios.fontes`): { id, nome, pv, pm, expira, ate?, efeito?, soma? }.
 * - Conceder: o valor vira o maior entre o atual e o da fonte. Fonte com `soma` (Sifão) se soma a si mesma.
 * - Vencer uma fonte: o valor cai para o menor entre o que sobrou e a maior fonte ainda ativa. Assim o que já foi
 *   gasto não volta, e a fonte que venceu não tira o que veio de outra. Se o valor atual é maior que todas as
 *   fontes anotadas, veio de fora (digitado na ficha, por exemplo) e fica.
 * - Temporário zerado (gasto ou apagado à mão): as fontes daquele recurso saem.
 */

export const TEMP_FLAG = 'temporarios';
export const POOLS = Object.freeze(['pv', 'pm']);

/** Quando a fonte vence. */
export const EXPIRA = Object.freeze({
  cena: 'até o fim da cena',
  dia: 'até o fim do dia',
  aventura: 'até o fim da aventura',
  efeito: 'enquanto o efeito durar',
  manual: 'até alguém limpar'
});

export const TEMP_EVENTS = Object.freeze({
  tempGranted: 'PV/PM temporários concedidos a um ator (actor, fonte, antes, depois)',
  tempExpired: 'Fontes de PV/PM temporários venceram (actor, fontes, motivo, antes, depois)'
});

const int = v => Math.max(0, Math.floor(Number(v) || 0));
const plain = v => (v && typeof v === 'object' ? v : {});

/** Fontes anotadas no ator como lista. */
export function sourceList(fontes) {
  return Object.entries(plain(fontes)).filter(([, f]) => f && typeof f === 'object').map(([id, f]) => ({ ...f, id: f.id ?? id }));
}

/** Maior valor de um recurso entre as fontes. */
export const maxOf = (list, pool) => list.reduce((m, f) => Math.max(m, int(f[pool])), 0);

/** Chave segura para guardar a fonte num objeto de flags (sem pontos). */
export const sourceKey = id => String(id ?? 'fonte').replace(/[.\s]+/g, '-').replace(/[^\w:-]/g, '') || 'fonte';

/**
 * Plano de uma concessão.
 * @param {{pv?:number, pm?:number}} current  temporários atuais
 * @param {object} fontes                       flag atual
 * @param {{ id, nome?, pv?, pm?, expira?, ate?, efeito?, soma?, em? }} src
 * @returns {{ next: {pv?, pm?}, added: {pv, pm}, key, source, changed }}
 */
export function grantPlan(current = {}, fontes = {}, src = {}) {
  const key = sourceKey(src.id ?? src.nome);
  const prev = plain(fontes)[key] ?? null;
  const expira = EXPIRA[src.expira] ? src.expira : 'cena';
  const source = { id: key, nome: String(src.nome ?? src.id ?? 'Temporários'), expira, pv: 0, pm: 0 };
  if (src.ate != null) source.ate = Number(src.ate);
  if (src.efeito) source.efeito = String(src.efeito);
  if (src.soma) source.soma = true;
  if (src.em != null) source.em = Number(src.em);
  const next = {}, added = { pv: 0, pm: 0 };
  for (const pool of POOLS) {
    const g = int(src[pool]);
    const cur = int(current[pool]);
    if (!g) { source[pool] = prev && prev.expira === expira ? int(prev[pool]) : 0; continue; }
    const value = src.soma ? cur + g : Math.max(cur, g);
    source[pool] = src.soma ? int(prev?.[pool]) + g : g;
    if (value !== cur) next[pool] = value;
    added[pool] = value - cur;
  }
  const changed = Object.keys(next).length > 0 || !prev || POOLS.some(p => int(prev[p]) !== source[p]) || prev.expira !== source.expira;
  return { next, added, key, source, changed };
}

/**
 * Plano de vencimento.
 * @param {{pv?, pm?}} current
 * @param {object} fontes
 * @param {(f) => boolean} vence  quais fontes vencem
 * @returns {{ next: {pv?, pm?}, removed: object[], keep: object[] }}
 */
export function expirePlan(current = {}, fontes = {}, vence = () => false) {
  const list = sourceList(fontes);
  const removed = list.filter(f => vence(f));
  const keep = list.filter(f => !removed.includes(f));
  const next = {};
  if (!removed.length) return { next, removed, keep };
  for (const pool of POOLS) {
    if (!removed.some(f => int(f[pool]))) continue;
    const cur = int(current[pool]);
    const all = maxOf(list, pool);
    if (cur > all) continue;                        // veio de fora das fontes anotadas
    const value = Math.min(cur, maxOf(keep, pool));
    if (value !== cur) next[pool] = value;
  }
  return { next, removed, keep };
}

/** Fontes que vencem por motivo. `agora` = { dia } do relógio. */
export function expiresBy(motivo, { dia = 0, efeito = null } = {}) {
  if (motivo === 'cena') return f => f.expira === 'cena';
  if (motivo === 'dia') return f => f.expira === 'dia' && (f.ate == null || Number(f.ate) <= Number(dia));
  if (motivo === 'aventura') return f => f.expira === 'aventura';
  if (motivo === 'efeito') return f => f.expira === 'efeito' && !!efeito && f.efeito === efeito;
  if (motivo === 'tudo') return () => true;
  return () => false;
}

/** Recursos zerados: as fontes deles saem (as que só davam aquele recurso somem). */
export function prunePlan(current = {}, fontes = {}) {
  const list = sourceList(fontes);
  const zero = POOLS.filter(p => int(current[p]) === 0);
  const remove = [], update = [];
  for (const f of list) {
    const live = POOLS.filter(p => int(f[p]) && !zero.includes(p));
    if (!POOLS.some(p => int(f[p]) && zero.includes(p))) continue;
    if (!live.length) remove.push(f.id);
    else update.push({ ...f, ...Object.fromEntries(zero.map(p => [p, 0])) });
  }
  return { remove, update };
}

/** Ganho de temporários numa rolagem de cura (tipos curatpv/curatpm), como o applyDamageV2 do sistema conta. */
export function rollTempGain(parts = {}, multiplier = 1) {
  const m = Number(multiplier) || 0;
  return { pv: Math.max(0, Math.floor((Number(parts.curatpv?.value) || 0) * -m)), pm: Math.max(0, Math.floor((Number(parts.curatpm?.value) || 0) * -m)) };
}

/**
 * applyDamageV2 do sistema soma o ganho ao temporário atual (acumula). Corrige para "fica o maior".
 * @param {number} before  temporário antes
 * @param {number} written o que o sistema vai gravar (antes - gasto + ganho)
 * @param {number} gain    ganho da rolagem
 */
export function nonStacking(before, written, gain) {
  const w = int(written), g = int(gain);
  if (!g) return w;
  const base = Math.max(0, w - g);                    // o que sobrou depois do dano da mesma rolagem
  return Math.max(base, g);
}

/** Texto curto de uma fonte. */
export function sourceText(f) {
  const parts = POOLS.filter(p => int(f[p])).map(p => `${int(f[p])} ${p.toUpperCase()}`);
  return `${f.nome}: ${parts.join(' e ') || '0'}, ${EXPIRA[f.expira] ?? EXPIRA.cena}`;
}

/** Linhas do recurso para a ficha (do maior para o menor). */
export function sourceLines(fontes, pool) {
  return sourceList(fontes).filter(f => int(f[pool])).sort((a, b) => int(b[pool]) - int(a[pool]))
    .map(f => `${f.nome}: ${int(f[pool])}, ${EXPIRA[f.expira] ?? EXPIRA.cena}`);
}
