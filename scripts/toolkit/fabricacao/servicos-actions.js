/** Serviços — ações na ficha (regras em servicos-rules.js): paga, posta o cartão e, na estadia, faz o descanso do sistema. */
import { toTC, formatTC, pay, canAfford } from '../core/wallet.js';
import { postCard } from '../ui/chat.js';
import { serviceQuote, balloonChecks } from './servicos-rules.js';

/** Contrata: `kind` stay | fare | healer | spell; opções em `serviceQuote`. Devolve o orçamento pago, ou null. */
export async function hireService(actor, kind, opts = {}) {
  if (!actor?.isOwner) { ui.notifications.warn('Você não pode alterar esta ficha.'); return null; }
  const q = serviceQuote(kind, opts);
  if (!q) throw new Error('Serviço desconhecido.');
  const cost = toTC(q.price);
  if (!canAfford(actor, cost) || !(await pay(actor, cost))) { ui.notifications.warn(`${actor.name} não tem ${formatTC(cost)}.`); return null; }
  const rows = [['Serviço', q.detail], ['Pago', formatTC(cost)]];
  if (q.rest) rows.push(['Descanso', String(await actor.descanso(q.rest, 0, 0, q.care, false, false)).replace(/<[^>]+>/g, '')]);
  const falls = kind === 'fare' && opts.fare === 'aerea' ? balloonChecks(opts.km) : 0;
  if (falls) {
    const roll = await new Roll(`${falls}d20`).evaluate();
    rows.push(['Viagem', roll.dice[0].results.some(r => r.result === 1) ? 'O balão caiu no caminho (queda não fatal).' : 'Sem queda.']);
  }
  await postCard(actor, { tool: 'fabricacao', title: q.title, subtitle: actor.name, rows, note: falls ? '' : q.note ?? '' });
  return q;
}
