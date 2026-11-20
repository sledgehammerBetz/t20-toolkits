/**
 * Aviso/bloqueio ao lançar magia não memorizada (Mago, JdA p. 37).
 * O sistema 1.5.015 não tem hook antes de usar um item: a checagem entra no portão de uso do Toolkit
 * (core/events.js, envolve Item#roll uma vez). Configurável pelo mestre: desligado, avisar, bloquear.
 */
import { MODULE_ID } from '../../constants.js';
import { isMago } from './grimorio-state.js';
import { isMagoSpell } from './grimorio-rules.js';
import { escapeHtml } from '../core/t20.js';
import { registerUseGate } from '../core/events.js';
import { toolkitDialog } from '../ui/dialog.js';

export const GUARD_SETTING = 'grimorioGuard';

export function registerCastingGuardSetting() {
  game.settings.register(MODULE_ID, GUARD_SETTING, {
    name: 'Grimório: magia não memorizada',
    hint: 'O que acontece quando um Mago tenta lançar uma magia arcana que não memorizou hoje.',
    scope: 'world', config: true, type: String,
    choices: { off: 'Nada (desligado)', warn: 'Perguntar antes de lançar', block: 'Impedir (o mestre ainda pode lançar)' },
    default: 'warn'
  });
}

/** Precisa de verificação? Exportada para testes. */
export function needsGuard(item, actor) {
  if (item?.type !== 'magia' || !actor || actor.type !== 'character') return false;
  // Só magias do Mago: as de raça, poderes ou outra classe não precisam ser memorizadas.
  if (!isMagoSpell(item.system?.tipo, item.flags?.[MODULE_ID]?.learnedBy ?? null)) return false;
  if (item.system?.preparada) return false;
  return isMago(actor);
}

/** Checagem do portão de uso (core/events.js). false cancela o uso. Exportada para testes. */
export async function castingGate(item) {
  let mode = 'off';
  try { mode = game.settings.get(MODULE_ID, GUARD_SETTING); } catch {}
  if (mode === 'off' || !needsGuard(item, item?.actor)) return true;
  if (mode === 'block' && !game.user.isGM) {
    ui.notifications.warn(`${item.name} não está memorizada. O Mago só lança magias memorizadas (estude o grimório).`);
    return false;
  }
  const ok = await toolkitDialog().confirm({
    window: { title: 'Magia não memorizada' },
    content: `<p><b>${escapeHtml(item.name)}</b> não está memorizada hoje. O Mago só pode lançar magias memorizadas.</p><p>Lançar mesmo assim?</p>`,
    rejectClose: false
  });
  return !!ok;
}

/** Liga a checagem no portão de uso de item (o envoltório de Item#roll é um só, em core/events.js). */
export function installCastingGuard() {
  registerUseGate('grimorio', castingGate);
  return true;
}
