/** Serviços — ações na ficha (regras em servicos-rules.js): paga, posta o cartão e, na estadia, faz o descanso do sistema. */
import { toTC, formatTC, pay, canAfford } from '../core/wallet.js';
import { postCard } from '../ui/chat.js';
import { MODULE_ID } from '../../constants.js';
import { clock } from '../core/events.js';
import { DAY_FLAG } from '../condicoes/condicoes-actions.js';
import { ADVENTURE_EFFECT } from './entreaventuras-rules.js';
import { serviceQuote, balloonChecks } from './servicos-rules.js';

/** Efeito de um pequeno luxo na ficha: até o fim do dia certo ou da aventura. Devolve a linha do cartão. */
async function giveTreat(actor, t) {
  const amount = t.dice || t.pm ? (await new Roll(t.dice ?? t.pm).evaluate()).total : 0;
  const changes = t.changes ? t.changes.map(([key, value]) => ({ key, mode: 2, value: String(value), priority: 0 })) : t.pm ? [{ key: 'system.attributes.pm.bonus.total', mode: 2, value: String(amount), priority: 0 }]
    : t.use ? [{ key: t.key, mode: 2, value: t.value, priority: 0 }] : [];
  await actor.createEmbeddedDocuments('ActiveEffect', [{
    name: t.dice ? `${t.label} (${amount} dado${amount === 1 ? '' : 's'})` : t.label, img: 'icons/svg/upgrade.svg', changes, disabled: !!t.use,
    description: `<p>${t.text}</p>${t.dice ? `<p>Dados de auxílio: ${amount}. Marque na janela da rolagem quando usar, desconte um no nome e apague o efeito quando acabarem.</p>` : t.use ? '<p>Marque na janela da rolagem e apague o efeito depois.</p>' : ''}`,
    flags: {
      tormenta20: { onuse: !!t.use, durationScene: false, ...(t.use ? { [t.use]: true } : {}) },
      [MODULE_ID]: t.days ? { [DAY_FLAG]: clock().dia + t.days } : { [ADVENTURE_EFFECT]: true }
    }
  }]);
  return t.pm ? ['PM', `+${amount} até o fim da aventura`] : t.dice ? ['Dados de auxílio', String(amount)] : null;
}

/** Contrata: `kind` stay | fare | healer | spell | treat; opções em `serviceQuote`. Devolve o orçamento pago, ou null. */
export async function hireService(actor, kind, opts = {}) {
  if (!actor?.isOwner) { ui.notifications.warn('Você não pode alterar esta ficha.'); return null; }
  const q = serviceQuote(kind, opts);
  if (!q) throw new Error('Serviço desconhecido.');
  if (q.treat?.devout && !String(actor.system?.detalhes?.divindade ?? '').trim()) { ui.notifications.warn(`${q.title}: só para devotos.`); return null; }
  if (q.treat?.skills && !q.treat.skills.some(k => actor.system?.pericias?.[k]?.treinado)) { ui.notifications.warn(`${q.title}: ${actor.name} não é treinado em Atuação nem em Conhecimento, e não aproveitaria.`); return null; }
  const cost = toTC(q.price);
  if (!canAfford(actor, cost) || !(await pay(actor, cost))) { ui.notifications.warn(`${actor.name} não tem ${formatTC(cost)}.`); return null; }
  const rows = [['Serviço', q.detail], ['Pago', formatTC(cost)]];
  if (q.rest) rows.push(['Descanso', String(await actor.descanso(q.rest, 0, 0, q.care, false, false)).replace(/<[^>]+>/g, '')]);
  const line = q.treat ? await giveTreat(actor, q.treat) : null;
  if (line) rows.push(line);
  const falls = kind === 'fare' && opts.fare === 'aerea' ? balloonChecks(opts.km) : 0;
  if (falls) {
    const roll = await new Roll(`${falls}d20`).evaluate();
    rows.push(['Viagem', roll.dice[0].results.some(r => r.result === 1) ? 'O balão caiu no caminho (queda não fatal).' : 'Sem queda.']);
  }
  await postCard(actor, { tool: 'fabricacao', title: q.title, subtitle: actor.name, rows, note: falls ? '' : q.note ?? '' });
  return q;
}
