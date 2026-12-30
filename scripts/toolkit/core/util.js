/**
 * Funções pequenas usadas em muitas ferramentas. Nada aqui depende de outra parte do Toolkit (só da identificação do
 * módulo), então qualquer arquivo pode importar, inclusive os *-rules.js, que rodam sem o Foundry.
 * Normalizar texto para comparação é `fold`, em core/t20.js.
 */
import { MODULE_ID } from '../../constants.js';

/** Número, ou 0 quando não é um. */
export const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Inteiro de 0 para cima (contagens). */
export const count = v => Math.max(0, Math.floor(Number(v) || 0));

/** "+5" ou "−5", para mostrar. */
export const signed = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** "+ 5" ou "- 5", para somar numa fórmula de rolagem. */
export const formulaBonus = n => (n < 0 ? `- ${-n}` : `+ ${n}`);

/** "1 dia", "2 dias". */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Congela um objeto e tudo dentro dele. */
export const deepFreeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v); return Object.freeze(o); };

/** Configuração do Toolkit; `fallback` se ela ainda não existir. */
export const setting = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };

/** Ficha a partir do uuid dela ou do token. */
export const actorFromUuid = async uuid => { const doc = await fromUuid(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };

/** O mesmo, sem esperar (só o que já está carregado). */
export const actorNow = uuid => { const doc = globalThis.fromUuidSync?.(uuid); return doc?.documentName === 'Actor' ? doc : doc?.actor ?? null; };

/** Total de uma fórmula rolada sem ir para o chat. */
export const rollTotal = async formula => (await new Roll(formula).evaluate()).total;

/** Rolagem de ataque de uma mensagem, ou null. */
export const attackRoll = message => (message?.rolls ?? []).find(r => r?.options?.type === 'attack' || r?.dice?.[0]?.faces === 20) ?? null;

/** Campos do formulário de uma janela, a partir do botão que a confirmou. */
export const formData = button => Object.fromEntries(new FormData(button.form));

/** Ícone da interface (icons/ via toolkit-icons.css). */
export const icon = name => `<i class="t20tk-ico" data-ico="${name}" aria-hidden="true"></i>`;

/**
 * Fila por chave: quem chega com a mesma chave (cartão, ficha) espera o anterior terminar, dando certo ou não.
 * Evita que dois cliques juntos leiam o mesmo estado e um apague o outro. Uma fila por arquivo: `const queued = serialQueue()`.
 */
export function serialQueue() {
  const queues = new Map();
  return (key, fn) => {
    const run = (queues.get(key) ?? Promise.resolve()).catch(() => null).then(fn);
    queues.set(key, run);
    run.finally(() => { if (queues.get(key) === run) queues.delete(key); }).catch(() => null);
    return run;
  };
}
