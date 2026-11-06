/**
 * Carteira do personagem: `system.dinheiro.{tc, tp, to, tl}` (Tormenta20 1.5.015).
 * TC = tibar de cobre (T$ 0,1), tp = T$ (tibar de prata, a moeda padrão), TO = tibar de ouro (T$ 10).
 * TL (platina) é um campo opcional do sistema sem valor definido nas regras: a carteira não conta nem mexe nele.
 *
 * Tudo é calculado em TC (inteiros), para não errar com T$ 0,5 ou T$ 16,67.
 * Pagar usa primeiro o cobre, depois a prata e por fim o ouro; o troco volta em prata e cobre.
 *
 * Troco realista (Regras da mesa `realChange`, como no dia a dia de Arton, em prata): abaixo do limiar de ouro
 * (`goldThreshold`, em T$) paga com prata e cobre e só usa ouro se faltar prata, com troco em prata e cobre; a partir
 * do limiar paga com ouro primeiro e o troco pode vir em ouro. Sempre a combinação de menor troco. O valor pago é o
 * mesmo; só mudam as moedas que trocam de mão.
 */
import { getTableRules } from './table-rules.js';

export const RATES = Object.freeze({ tc: 1, tp: 10, to: 100 });

const n = v => Math.max(0, Math.floor(Number(v) || 0));

/** Moedas da ficha (só as que a carteira usa). */
export const coinsOf = actor => {
  const d = actor?.system?.dinheiro ?? {};
  return { tc: n(d.tc), tp: n(d.tp), to: n(d.to) };
};

/** T$ (pode ter fração) → TC inteiro, arredondando para cima o que passar de um cobre. */
export const toTC = tibares => Math.ceil(Math.round((Number(tibares) || 0) * 1000) / 100);

/** Total da carteira em TC. */
export const totalTC = coins => n(coins?.tc) + n(coins?.tp) * RATES.tp + n(coins?.to) * RATES.to;

/** "T$ 16,7" (TC como T$, com até uma casa). */
export function formatTC(tc) {
  const v = (Number(tc) || 0) / 10;
  return `T$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })}`;
}

/** Moedas como texto: "2 TO, 5 T$, 3 TC". */
export function formatCoins(coins) {
  const parts = [[n(coins?.to), 'TO'], [n(coins?.tp), 'T$'], [n(coins?.tc), 'TC']].filter(([v]) => v).map(([v, k]) => `${v} ${k}`);
  return parts.length ? parts.join(', ') : 'sem dinheiro';
}

/**
 * Paga `cost` TC com as moedas `coins`. Devolve as moedas novas, ou null se não der.
 * Cobre primeiro, depois prata, depois ouro; o troco de uma moeda maior volta em prata e cobre.
 */
export function payCoins(coins, cost) {
  let tc = n(coins?.tc), tp = n(coins?.tp), to = n(coins?.to);
  let due = Math.max(0, Math.ceil(Number(cost) || 0));
  if (due > tc + tp * RATES.tp + to * RATES.to) return null;
  const fromTc = Math.min(tc, due); tc -= fromTc; due -= fromTc;
  if (due > 0) {
    const coinsTp = Math.min(tp, Math.ceil(due / RATES.tp));
    tp -= coinsTp;
    const paid = coinsTp * RATES.tp;
    if (paid >= due) { tc += paid - due; due = 0; } else due -= paid;
  }
  if (due > 0) {
    const coinsTo = Math.ceil(due / RATES.to);
    to -= coinsTo;
    const change = coinsTo * RATES.to - due;
    tp += Math.floor(change / RATES.tp);
    tc += change % RATES.tp;
    due = 0;
  }
  return { tc, tp, to };
}

/** Soma `amount` TC na carteira (o que der em T$ entra como prata, o resto como cobre). */
export function addCoins(coins, amount) {
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  return { tc: n(coins?.tc) + add % RATES.tp, tp: n(coins?.tp) + Math.floor(add / RATES.tp), to: n(coins?.to) };
}

/* ---------- troco realista ---------- */

/** Limiar padrão de ouro, em T$. */
export const GOLD_THRESHOLD = 1000;

/** `tc` TC em moedas para um negócio de `deal` TC: com ouro só a partir do limiar (em TC). */
export function changeCoins(tc, deal = tc, thresholdTC = GOLD_THRESHOLD * 10) {
  const v = n(tc);
  if (n(deal) >= thresholdTC) return { to: Math.floor(v / RATES.to), tp: Math.floor((v % RATES.to) / RATES.tp), tc: v % RATES.tp };
  return { to: 0, tp: Math.floor(v / RATES.tp), tc: v % RATES.tp };
}

/**
 * Paga `cost` TC em espécie. Devolve { coins, paid, change } (moedas novas, moedas entregues, troco recebido),
 * ou null se não der. Abaixo do limiar: o mínimo de ouro que a prata e o cobre não cobrem; a partir dele, o ouro que
 * cabe no preço (para baixo ou para cima). Entre as opções, a de menor troco; no empate, mais ouro acima do limiar e
 * menos ouro abaixo, e depois menos prata.
 */
export function payCoinsReal(coins, cost, thresholdTC = GOLD_THRESHOLD * 10) {
  const tc = n(coins?.tc), tp = n(coins?.tp), to = n(coins?.to);
  const due = Math.max(0, Math.ceil(Number(cost) || 0));
  if (due > tc + tp * RATES.tp + to * RATES.to) return null;
  const big = due >= thresholdTC;
  const minTo = Math.min(to, Math.max(0, Math.ceil((due - tp * RATES.tp - tc) / RATES.to)));
  const goldOptions = new Set(big ? [minTo, Math.min(to, Math.floor(due / RATES.to)), Math.min(to, Math.ceil(due / RATES.to))] : [minTo]);
  let best = null;
  const consider = (uTo, uTp, uTc, left) => {
    const ch = -left;
    if (best) {
      if (ch > best.ch) return;
      if (ch === best.ch) {
        if (big ? uTo < best.uTo : uTo > best.uTo) return;
        if (uTo === best.uTo && uTp >= best.uTp) return;
      }
    }
    best = { uTo, uTp, uTc, ch };
  };
  for (const uTo of goldOptions) {
    if (uTo < minTo) continue;
    const r1 = due - uTo * RATES.to;
    if (r1 <= 0) { consider(uTo, 0, 0, r1); continue; }
    for (const uTp of new Set([Math.min(tp, Math.floor(r1 / RATES.tp)), Math.min(tp, Math.ceil(r1 / RATES.tp))])) {
      const r2 = r1 - uTp * RATES.tp;
      if (r2 <= 0) { consider(uTo, uTp, 0, r2); continue; }
      const uTc = Math.min(tc, r2);
      if (r2 - uTc <= 0) consider(uTo, uTp, uTc, r2 - uTc);
    }
  }
  if (!best) return null;
  const change = changeCoins(best.ch, due, thresholdTC);
  return {
    coins: { tc: tc - best.uTc + change.tc, tp: tp - best.uTp + change.tp, to: to - best.uTo + change.to },
    paid: { tc: best.uTc, tp: best.uTp, to: best.uTo },
    change
  };
}

/** Recebe `amount` TC em espécie (ouro só se o valor passar do limiar). */
export function addCoinsReal(coins, amount, thresholdTC = GOLD_THRESHOLD * 10) {
  const got = changeCoins(Math.max(0, Math.floor(Number(amount) || 0)), amount, thresholdTC);
  return { tc: n(coins?.tc) + got.tc, tp: n(coins?.tp) + got.tp, to: n(coins?.to) + got.to };
}

/** Modo da carteira pelas Regras da mesa: { real, thresholdTC }. */
export function walletMode() {
  try {
    const r = getTableRules();
    return { real: !!r.realChange, thresholdTC: Math.max(0, Number(r.goldThreshold) || 0) * 10 };
  } catch { return { real: false, thresholdTC: GOLD_THRESHOLD * 10 }; }
}

/** Paga `cost` TC pelo modo da mesa: { coins, paid, change } ou null. */
export function settlePay(coins, cost, mode = walletMode()) {
  if (mode.real) return payCoinsReal(coins, cost, mode.thresholdTC);
  const next = payCoins(coins, cost);
  if (!next) return null;
  const d = k => n(coins?.[k]) - next[k];
  return { coins: next, paid: { tc: Math.max(0, d('tc')), tp: Math.max(0, d('tp')), to: Math.max(0, d('to')) }, change: { tc: Math.max(0, -d('tc')), tp: Math.max(0, -d('tp')), to: Math.max(0, -d('to')) } };
}

/** Recebe `amount` TC pelo modo da mesa. */
export const settleReceive = (coins, amount, mode = walletMode()) => (mode.real ? addCoinsReal(coins, amount, mode.thresholdTC) : addCoins(coins, amount));

/** Opção de update das ferramentas que já mostram o próprio cartão: o monitor de dinheiro não repete o aviso. */
export const MONEY_OPTION = 't20tkMoney';

/** A ficha tem `cost` TC? */
export const canAfford = (actor, cost) => totalTC(coinsOf(actor)) >= Math.ceil(Number(cost) || 0);

const coinUpdate = coins => ({ 'system.dinheiro.tc': coins.tc, 'system.dinheiro.tp': coins.tp, 'system.dinheiro.to': coins.to });

/** Desconta `cost` TC da ficha (pelo modo da mesa; `announced`: quem chama já posta o cartão). Devolve as moedas novas, ou null (sem gravar) se faltar dinheiro. */
export async function pay(actor, cost, { announced = true } = {}) {
  const r = settlePay(coinsOf(actor), cost);
  if (!r) return null;
  if (Math.ceil(Number(cost) || 0) > 0) await actor.update(coinUpdate(r.coins), announced ? { [MONEY_OPTION]: true } : {});
  return r.coins;
}

/** Credita `amount` TC na ficha. */
export async function receive(actor, amount, { announced = true } = {}) {
  const next = settleReceive(coinsOf(actor), amount);
  await actor.update(coinUpdate(next), announced ? { [MONEY_OPTION]: true } : {});
  return next;
}
