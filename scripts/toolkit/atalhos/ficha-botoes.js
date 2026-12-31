/**
 * Botões das ferramentas dentro da ficha do personagem, no lugar em que cada uma é usada: em Poderes o
 * Planejador e as Automações; no topo os Parceiros, o Melhor Amigo e as ferramentas de classe; em Magias o Buscador, o Grimório e o Escriba; no Inventário a Loja e a
 * Fabricação. Só entra o que o personagem usa, pelo resumo do personagem (homeSummary). Cada botão abre a
 * ferramenta em janela própria e, ao passar o mouse, diz o que está pendente nela (com um ponto se trava algo). Vale para as duas fichas do sistema e para a ficha modular; só para quem controla.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { ico, toolInfo, toolName } from '../ui/frame.js';

export const SETTING_SHEET = 'fichaBotoes';
/** Ferramentas de cada lugar, em ordem. `leveler` é o Planejador no resumo. */
const PLACES = {
  topo: ['parceiros', 'amigo', 'usurpador', 'golpe', 'missas', 'engenhocas'],
  poderes: ['leveler', 'automacoes'],
  magias: ['buscador', 'grimorio', 'escriba'],
  inventario: ['loja', 'fabricacao']
};
const log = error => console.error('[T20 Toolkit] Botões na ficha:', error);

/** { topo, poderes, magias, inventario } com os ids do que o personagem usa. `summary` = homeSummary(actor). */
export function sheetTools(actor, summary) {
  // A ficha do melhor amigo leva à tela dele, na janela do treinador.
  if (actor.flags?.[MODULE_ID]?.amigo) return { topo: ['amigo'], poderes: ['automacoes'], magias: [], inventario: [] };
  const out = Object.fromEntries(Object.entries(PLACES).map(([place, ids]) => [place, ids.filter(id => id === 'automacoes' || summary.relevant.has(id))]));
  // O resumo traz o Buscador para todos; aqui, só a quem conjura.
  if (![...summary.todo, ...summary.info].some(x => x.tool === 'buscador')) out.magias = out.magias.filter(id => id !== 'buscador');
  return out;
}

/** Onde cada grupo entra: [elemento, 'after' | 'prepend']. Null se a ficha não tem o lugar. */
function spots(root) {
  if (root.matches('.t20tk-ficha') || root.querySelector('.t20tk-ficha')) {
    const block = id => root.querySelector(`.t20tk-fc-main [data-fc-block="${id}"]`);
    return { topo: [root.querySelector('.t20tk-fc-tabs'), 'after'], poderes: [block('poderes'), 'prepend'], magias: [block('magias'), 'prepend'], inventario: [block('inventario'), 'prepend'] };
  }
  // Na ficha em abas a de Magias só aparece para quem conjura; na outra, as magias são uma lista no meio da ficha.
  const hasTab = !!root.querySelector('nav.sheet-tabs [data-tab="spells"]');
  return {
    topo: [root.querySelector('.sheet-header'), 'after'],
    poderes: [root.querySelector('.tab.powers') ?? root.querySelector('.list-powers'), 'prepend'],
    magias: [hasTab ? root.querySelector('.tab.spells') : root.querySelector('.list-spells'), 'prepend'],
    inventario: [root.querySelector('.tab.inventory') ?? root.querySelector('.inventory-list'), 'prepend']
  };
}

function strip(actor, place, ids, summary, api) {
  const box = document.createElement('div');
  box.className = 't20tk-fb';
  box.dataset.place = place;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Ferramentas do Toolkit');
  for (const id of ids) {
    const key = id === 'leveler' ? 'planner' : id, tool = toolInfo(key);
    if (!tool || !api?.[key]?.open) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.fb = key;
    b.innerHTML = `${ico(tool.ico)}<span>${escapeHtml(toolName(tool))}</span>`;
    const todo = summary.todo.find(t => t.tool === id);
    if (todo) { b.dataset.tooltip = todo.text; b.toggleAttribute('data-warn', todo.tone === 'warn'); }
    // O que trava o personagem aparece escrito no botão; o resto fica na dica.
    if (todo?.tone === 'warn' && todo.action) b.insertAdjacentHTML('beforeend', `<b>${escapeHtml(todo.action)}</b>`);
    b.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      Promise.resolve(api[key].open({ actor })).catch(error => { log(error); ui.notifications?.error?.(error.message); });
    });
    box.append(b);
  }
  return box.childElementCount ? box : null;
}

/** Põe os botões na ficha desenhada. Redesenhar troca os antigos. */
export function decorateSheet(actor, root, summary, api = game.t20Toolkit) {
  for (const old of root.querySelectorAll('.t20tk-fb')) old.remove();
  const at = spots(root), tools = sheetTools(actor, summary);
  // Ficha sem lugar de poderes ou de magias (bloco escondido): os botões vão para o topo, para não sumirem.
  for (const place of ['poderes', 'magias']) if (!at[place][0]) { tools.topo.push(...tools[place]); tools[place] = []; }
  for (const [place, ids] of Object.entries(tools)) {
    const [el, how] = at[place], box = el && strip(actor, place, ids, summary, api);
    if (box) el[how](box);
  }
}

const enabled = () => { try { return game.settings.get(MODULE_ID, SETTING_SHEET) !== false; } catch { return true; } };

export function registerFichaBotoesSetting() {
  game.settings.register(MODULE_ID, SETTING_SHEET, {
    name: 'Botões do Toolkit na ficha',
    hint: 'Ferramentas que o personagem usa, dentro da ficha: Planejador e Automações em Poderes, as de classe no topo, Buscador e Grimório em Magias, Loja e Fabricação no Inventário. Desligado, elas só abrem por macro ou pelo mapa.',
    scope: 'client', config: true, type: Boolean, default: true,
    onChange: () => { for (const app of Object.values(globalThis.ui?.windows ?? {})) if (app.actor?.type === 'character') app.render(); }
  });
}

export function installFichaBotoes() {
  Hooks.on('renderActorSheet', async (app, html) => {
    try {
      const actor = app?.actor, root = html?.querySelectorAll ? html : html?.[0];
      if (actor?.type !== 'character' || !actor.isOwner || !root?.querySelectorAll || !enabled()) return;
      const { homeSummary } = await import('../home/home-app.js');
      decorateSheet(actor, root, homeSummary(actor));
    } catch (error) { log(error); }
  });
}
