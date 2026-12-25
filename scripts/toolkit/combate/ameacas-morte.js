/**
 * Ameaças e Morte (Ameaças de Arton p. 375), regra opcional desligada por padrão: ameaça com 0 PV ou menos não sangra; no
 * fim do combate, lacaio está morto e solo ou especial tem 50% de chance de estar vivo. Quem foi estabilizado (recebeu
 * cura e voltou a ter PV) fica de fora. O livro só conta dano letal: quem caiu por dano não letal o mestre acorda.
 */
import { getTableRules } from '../core/table-rules.js';
import { hookName } from '../core/events-rules.js';
import { applyCondition, removeCondition } from '../condicoes/condicoes-actions.js';
import { postCard } from '../ui/chat.js';

const isThreat = actor => !!actor && actor.type !== 'character' && !actor.hasPlayerOwner;
const isDown = actor => Number(actor.system?.attributes?.pv?.value) <= 0 && !actor.statuses?.has?.('morto');
/** A regra está ligada e `actor` é uma ameaça caída? Então ela não sangra. */
export const skipsBleeding = actor => !!getTableRules().threatDeath && isThreat(actor) && isDown(actor);

/** Destino de uma ameaça caída. `d2`: 1 ou 2 no dado de 50%. */
export const threatFate = (role, d2) => (role === 'lackey' || d2 === 1 ? 'morto' : 'vivo');

/** Decide o destino das ameaças caídas do combate e avisa o mestre. Devolve [{ name, fate }]. */
export async function settleThreats(combat) {
  const actors = new Map([...(combat?.combatants ?? [])].map(c => c.actor).filter(a => isThreat(a) && isDown(a)).map(a => [a.uuid, a]));
  const out = [];
  for (const actor of actors.values()) {
    const role = actor.system?.detalhes?.role ?? '';
    const fate = threatFate(role, role === 'lackey' ? 1 : (await new Roll('1d2').evaluate()).total);
    if (actor.statuses?.has?.('sangrando')) await removeCondition(actor, 'sangrando', { motivo: 'Ameaças e Morte' });
    if (fate === 'morto') await applyCondition(actor, 'morto', { duracao: 'permanente', ignorarImunidade: true });
    out.push({ name: actor.name, fate });
  }
  if (out.length) {
    await postCard(null, {
      whisper: 'gm', tool: 'mestre', tone: 'info', title: 'Ameaças caídas', items: out.map(r => ({ name: r.name, note: r.fate === 'morto' ? 'morreu' : 'ainda está vivo, inconsciente' })),
      note: 'Lacaios morrem; solos e especiais têm 50% de chance (Ameaças de Arton p. 375). Quem caiu por dano não letal está vivo: tire a condição Morto.'
    });
  }
  return out;
}

let installed = false;
export function installAmeacasMorte() {
  if (installed) return;
  installed = true;
  Hooks.on(hookName('combatEnd'), p => {
    if (p?.writer && p.started && getTableRules().threatDeath) settleThreats(p.combat).catch(error => console.error('[T20 Toolkit] Ameaças e Morte:', error));
  });
}
