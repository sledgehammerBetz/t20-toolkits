/** Defesas e duração dos efeitos em Painel do Mestre > Mais ferramentas, com a janela que lista e troca as durações. */
import { escapeHtml } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';
import { registerTool, actorsOf } from '../mestre/ferramentas-actions.js';
import { remainingOf, setEffectDuration } from '../condicoes/condicoes-actions.js';
import { openDefenses } from './dano-actions.js';

/** Efeitos da ficha com o que falta de cada um; escrever uma duração nova a troca. Devolve quantas mudou. */
export async function openDurations(actor) {
  if (!actor?.isOwner) throw new Error('T20 Toolkit: escolha uma ficha sua.');
  const list = [...actor.effects].filter(e => !e.disabled && !e.flags?.tormenta20?.onuse && (e.statuses?.size || e.isTemporary || remainingOf(e)))
    .map(e => ({ id: e.id, name: e.name, falta: remainingOf(e) }));
  if (!list.length) { ui.notifications.info(`${actor.name} não tem condição nem efeito temporário.`); return 0; }
  const data = await toolkitDialog().prompt({
    window: { title: `Durações: ${actor.name}`, icon: 'fa-solid fa-hourglass-half' }, rejectClose: false,
    content: `<p class="hint">Escreva a duração nova só no que quer mudar: 3 rodadas, 1d4 rodadas, até o fim do próximo turno, cena, 2 cenas, 1 dia, permanente.</p>${list.map(e => `<div class="form-group"><label>${escapeHtml(e.name)}<small> ${escapeHtml(e.falta || 'sem prazo')}</small></label><input type="text" name="${escapeHtml(e.id)}"></div>`).join('')}`,
    ok: { label: 'Salvar', callback: (_e, b) => [...b.form.elements].filter(x => x.name && x.value.trim()).map(x => [x.name, x.value.trim()]) }
  });
  let n = 0;
  for (const [id, text] of data ?? []) {
    try { await setEffectDuration(actor, id, text); n += 1; } catch (error) { ui.notifications.warn(error.message); }
  }
  return n;
}

export function installDanoFerramentas() {
  const each = fn => async uuids => { for (const actor of await actorsOf(uuids)) await fn(actor); };
  registerTool({ id: 'defesas', group: 'Personagens', label: 'Defesas', hint: 'Fortificação, chance de falha, camuflagem e o que a criatura ignora (só o dano ou a fonte inteira).', book: 'JdA', needs: 1, run: each(openDefenses) });
  registerTool({ id: 'duracoes', group: 'Personagens', label: 'Duração dos efeitos', hint: 'Quanto falta de cada condição e efeito, e trocar a duração.', book: 'JdA', needs: 1, run: each(openDurations) });
}
