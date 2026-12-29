/**
 * Botão no cabeçalho das fichas do sistema que têm uma tela do Toolkit: a base abre a tela da base e o ator do
 * estoque abre a aba Estoque do Grupo. A ficha do personagem tem os botões dela em atalhos/ficha-botoes.js.
 */
import { MODULE_ID } from '../constants.js';

function actorFromApplication(app) {
  for (const c of [app?.actor, app?.document, app?.object, app?.document?.actor, app?.object?.actor]) {
    if (c?.documentName === 'Actor') return c;
    if (c?.actor?.documentName === 'Actor') return c.actor;
  }
  return null;
}

const BUTTON_CLASS='t20-toolkit-sheet-button';
const ACTION='t20-toolkit-open';

/** { label, icon, open } da tela deste ator; null se ele não tem uma. */
function screenOf(actor) {
  if (actor.type==='bases') return {label:'Abrir base',icon:'fa-solid fa-chess-rook',open:api=>api.bases.open({actor})};
  if (actor.flags?.[MODULE_ID]?.stash) return {label:'Abrir estoque',icon:'fa-solid fa-box-open',open:api=>api.grupo.open({view:'estoque'})};
  return null;
}

export function makeToolkitSheetButton(api,app,buttons) {
  if (!Array.isArray(buttons)) return false;
  const actor=actorFromApplication(app),screen=actor&&screenOf(actor);
  if (!screen) return false;
  if (buttons.some(button=>button.class===BUTTON_CLASS || button.action===ACTION)) return false;
  buttons.unshift({
    class:BUTTON_CLASS,action:ACTION,icon:screen.icon,label:screen.label,
    onclick: event=>{
      event?.preventDefault?.();
      Promise.resolve(screen.open(api)).catch(error=>{
        console.error('[T20 Toolkit] Falha ao abrir a tela:',error);
        globalThis.ui?.notifications?.error?.(`T20 Toolkit: ${error.message}`);
      });
    }
  });
  return true;
}

export function installToolkitSheetButton(api,{hooks=globalThis.Hooks}={}) {
  if (!hooks?.on) return false;
  for (const event of ['getActorSheetHeaderButtons','getApplicationHeaderButtons','getApplicationV1HeaderButtons']) {
    hooks.on(event,(app,buttons)=>{makeToolkitSheetButton(api,app,buttons);});
  }
  return true;
}
