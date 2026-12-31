/**
 * Atalhos: abre as funções do Toolkit de onde elas são usadas, sem passar por um menu.
 *
 * 1. Mapa: botões em Controles de token (Painel do Mestre, Encontros e Cenas de aventura, só o mestre).
 * 2. Teclado: um atalho para cada uma em Configurar controles, sem tecla padrão.
 * 3. Token (botão direito): dano, cura e PM (mestre), cobertura leve, defesas, duração dos efeitos e Automações.
 * 4. Rastreador de combate (mestre): registro do combate, Desfazer e Encerrar cena.
 *
 * Só chama o que já existe em outras ferramentas; as regras e as permissões são as de lá.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { toolkitDialog } from '../ui/dialog.js';
import { endScene } from '../core/events.js';
import { applyBatch, combatLog, historyList, undoLast, REFRESH_HOOK } from '../mestre/mestre-actions.js';
import { combatLine } from '../mestre/mestre-rules.js';
import { DESTINOS, batchTargets, damageTypeChoices } from './atalhos-rules.js';

export const SETTING_MAP = 'atalhosMapa';
export const SETTING_TOKEN = 'atalhosToken';
export const SETTING_TRACKER = 'atalhosCombate';

const log = error => console.error('[T20 Toolkit] Atalhos:', error);
const fail = error => { log(error); ui.notifications?.error?.(error.message); };
const on = key => { try { return game.settings.get(MODULE_ID, key) !== false; } catch { return true; } };

/** Personagem da vez: o do token selecionado, se for do usuário, ou o personagem dele. */
function currentActor() {
  const actor = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  return actor?.isOwner ? actor : game.user?.character ?? null;
}

/** Abre uma ferramenta pelo id. */
export async function openShortcut(id) {
  const api = game.t20Toolkit, actor = currentActor();
  try { return await api[id].open({ actor }); }
  catch (error) { fail(error); return null; }
}

/* ---------- configurações, teclado e mapa ---------- */

export function registerAtalhosSettings() {
  const option = (key, name, hint, onChange) => game.settings.register(MODULE_ID, key, { name, hint, scope: 'client', config: true, type: Boolean, default: true, onChange });
  option(SETTING_MAP, 'Atalhos no mapa', 'Botões em Controles de token para abrir Painel do Mestre, Encontros e Cenas de aventura (só o mestre vê).', () => ui.controls?.render?.({ reset: true }));
  option(SETTING_TOKEN, 'Atalhos no token', 'Botão do Toolkit no menu do token (botão direito) com dano, cura, PM, cobertura, defesas, durações e Automações.', () => canvas?.hud?.token?.rendered && canvas.hud.token.render());
  option(SETTING_TRACKER, 'Atalhos no rastreador de combate', 'Registro do combate, Desfazer e Encerrar cena embaixo da ordem de iniciativa (só o mestre vê).', () => refreshTrackers());
  for (const d of DESTINOS) {
    game.keybindings.register(MODULE_ID, `abrir-${d.id}`, {
      name: `Abrir ${d.label}`, editable: [], restricted: d.gm,
      onDown: () => { openShortcut(d.id); return true; }
    });
  }
  // Os controles do mapa são montados antes do `ready`: o gancho entra já no `init`.
  Hooks.on('getSceneControlButtons', controls => { try { addMapButtons(controls); } catch (error) { log(error); } });
}

/** Botões no grupo de token. `controls`: registro de grupos do Foundry V13. */
export function addMapButtons(controls) {
  const tools = controls?.tokens?.tools;
  if (!tools || !on(SETTING_MAP)) return 0;
  let order = Math.max(0, ...Object.values(tools).map(t => Number(t.order) || 0));
  const list = DESTINOS.filter(d => d.mapa && (!d.gm || game.user?.isGM));
  for (const d of list) {
    const name = `t20tk-${d.id}`;
    tools[name] = { name, title: d.label, icon: d.icon, order: ++order, button: true, visible: true, onChange: () => { openShortcut(d.id); } };
  }
  return list.length;
}

/* ---------- menu do token ---------- */

// O menu é redesenhado a cada mudança do token: o painel continua aberto e com os valores neste mesmo token.
const hud = { token: null, open: false, valor: '', tipo: '', npc: false };

function hudHTML(isGM) {
  const button = (op, label, extra = '') => `<button type="button" data-t20tk-hud="${op}"${extra}>${label}</button>`;
  const types = damageTypeChoices(CONFIG.T20?.damageTypes, key => game.i18n?.localize?.(key) ?? key);
  return `<button type="button" class="control-icon t20tk-hud-toggle" aria-expanded="${hud.open}" aria-label="Toolkit" data-tooltip="Toolkit"><i class="fa-solid fa-dungeon" inert></i></button>
    <div class="t20tk-hud-panel" role="group" aria-label="Toolkit"${hud.open ? '' : ' hidden'}>
      ${isGM ? `<div class="t20tk-hud-row"><input type="text" data-t20tk-valor value="${escapeHtml(hud.valor)}" placeholder="12 ou 2d6+3" aria-label="Valor" autocomplete="off">
        <select data-t20tk-tipo aria-label="Tipo de dano"><option value="">Dano comum</option>${types.map(([k, l]) => `<option value="${escapeHtml(k)}"${k === hud.tipo ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>
      <div class="t20tk-hud-row">${button('dano', 'Dano')}${button('metade', 'Metade')}${button('dobro', 'Dobro')}${button('cura', 'Cura')}</div>
      <div class="t20tk-hud-row">${button('pmMenos', 'Gastar PM')}${button('pmMais', 'Recuperar PM')}</div>` : ''}
      <div class="t20tk-hud-row">${button('cobertura', 'Cobertura', ' data-tooltip="Cobertura leve: liga ou desliga +5 na Defesa (JdA p. 239)"')}${button('defesas', 'Defesas')}${button('duracoes', 'Durações')}</div>
      <div class="t20tk-hud-row">${button('estudar', 'Ameaça estudada', ` data-tooltip="${isGM && hud.npc ? 'O que o grupo sabe desta criatura' : 'O que o grupo sabe da criatura marcada como alvo'}"`)}${button('automacoes', 'Automações', ' data-tooltip="Contadores das automações: conferir e corrigir"')}</div>
    </div>`;
}

async function hudAction(op, token) {
  const selected = globalThis.canvas?.tokens?.controlled ?? [];
  const targets = batchTargets(selected.includes(token) ? selected : [token]);
  if (op === 'cobertura') {
    const { toggleCover } = await import('../combate/posicao-actions.js');
    for (const t of targets) if (t.actor.isOwner) await toggleCover(t.actor);
  } else if (op === 'defesas') await (await import('../combate/dano-actions.js')).openDefenses(token.actor);
  else if (op === 'duracoes') await (await import('../combate/dano-ferramentas.js')).openDurations(token.actor);
  else if (op === 'estudar') { const m = await import('../combate/estudo.js'); await (token.actor.type === 'npc' && game.user?.isGM ? m.openStudy(token.actor) : m.studyTarget()); }
  else if (op === 'automacoes') await game.t20Toolkit.automacoes.open({ actor: token.actor });
  else await applyBatch(targets.map(t => t.document.uuid), { modo: op, valor: hud.valor, tipo: hud.tipo });
}

export function decorateTokenHud(app, html) {
  const root = html?.[0] ?? html, token = app?.object;
  root?.querySelector?.('.t20tk-hud')?.remove();
  const column = root?.querySelector?.('.col.left');
  if (!column || !token?.actor?.isOwner || !on(SETTING_TOKEN)) return;
  if (hud.token !== token.id) Object.assign(hud, { token: token.id, open: false, valor: '' });
  hud.npc = token.actor.type === 'npc';
  const box = document.createElement('div');
  box.className = 't20tk-hud';
  box.innerHTML = hudHTML(!!game.user?.isGM);
  // O menu do token é um formulário do Foundry: nada daqui pode chegar a ele nem ao mapa.
  for (const type of ['click', 'change', 'input', 'keydown', 'pointerdown', 'contextmenu', 'wheel']) box.addEventListener(type, ev => ev.stopPropagation());
  const panel = box.querySelector('.t20tk-hud-panel'), toggle = box.querySelector('.t20tk-hud-toggle');
  toggle.addEventListener('click', ev => {
    ev.preventDefault();
    hud.open = !hud.open;
    panel.hidden = !hud.open;
    toggle.setAttribute('aria-expanded', String(hud.open));
    if (hud.open) panel.querySelector('input')?.focus();
  });
  const value = box.querySelector('[data-t20tk-valor]'), type = box.querySelector('[data-t20tk-tipo]');
  value?.addEventListener('input', () => { hud.valor = value.value; });
  value?.addEventListener('keydown', ev => { if (ev.key === 'Enter') ev.preventDefault(); });
  type?.addEventListener('change', () => { hud.tipo = type.value; });
  const buttons = [...box.querySelectorAll('[data-t20tk-hud]')];
  for (const b of buttons) b.addEventListener('click', async ev => {
    ev.preventDefault();
    for (const x of buttons) x.disabled = true;
    try { await hudAction(b.dataset.t20tkHud, token); } catch (error) { fail(error); }
    finally { for (const x of buttons) x.disabled = false; }
  });
  column.append(box);
}

/* ---------- rastreador de combate ---------- */

let logOpen = false;

export function decorateCombat(root, combat) {
  if (!root?.querySelector) return;
  root.querySelector('.t20tk-trk')?.remove();
  if (!game.user?.isGM || !on(SETTING_TRACKER)) return;
  const fight = combat?.started ? combatLog(combat) : null;
  const last = historyList().find(h => !h.done) ?? null;
  const box = document.createElement('div');
  box.className = 't20tk-trk';
  box.innerHTML = `${fight ? `<details${logOpen ? ' open' : ''}><summary>Registro do combate</summary>${fight.linhas.length
    ? `<ul>${fight.linhas.map(r => `<li><b>${escapeHtml(r.nome)}</b> ${escapeHtml(combatLine(r))}</li>`).join('')}</ul>`
    : '<p>Nada ainda. Dano, curas, PM e quedas aparecem aqui.</p>'}</details>` : ''}
    <div class="t20tk-trk-btns"><button type="button" data-t20tk-trk="undo" ${last ? `data-tooltip="${escapeHtml(last.text || 'mudança')}"` : 'disabled'}><i class="fa-solid fa-rotate-left" inert></i> Desfazer</button>
      <button type="button" data-t20tk-trk="scene" data-tooltip="Tira os efeitos de cena de todos e zera os usos por cena"><i class="fa-solid fa-clapperboard" inert></i> Encerrar cena</button></div>`;
  box.querySelector('details')?.addEventListener('toggle', ev => { logOpen = ev.target.open; });
  const run = (op, fn) => box.querySelector(`[data-t20tk-trk="${op}"]`).addEventListener('click', async ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const button = ev.currentTarget;
    button.disabled = true;
    try { await fn(); } catch (error) { fail(error); }
    finally { button.disabled = false; }
  });
  // Desfaz o que o botão mostrava, mesmo que outra mudança chegue no meio do clique.
  run('undo', async () => { const r = await undoLast(last?.id ?? null); ui.notifications.info(`Desfeito: ${r.text || 'mudança'}.`); });
  run('scene', async () => {
    const ok = await toolkitDialog().confirm({ window: { title: 'Encerrar cena' }, content: '<p>Tirar os efeitos de cena de todos e zerar os usos por cena?</p>', rejectClose: false });
    if (ok) { await endScene(); ui.notifications.info('Cena encerrada.'); }
  });
  const list = root.querySelector('ol.combat-tracker');
  if (list) list.after(box); else root.append(box);
}

function refreshTrackers() {
  for (const app of [ui.combat, ui.combat?.popout]) if (app?.element) decorateCombat(app.element?.[0] ?? app.element, app.viewed ?? game.combat);
}

let installed = false;
/** Liga os atalhos do token e do rastreador (no `setup`). */
export function installAtalhos() {
  if (installed) return;
  installed = true;
  Hooks.on('renderTokenHUD', (app, html) => { try { decorateTokenHud(app, html); } catch (error) { log(error); } });
  Hooks.on('renderCombatTracker', (app, html) => { try { decorateCombat(html?.querySelector ? html : html?.[0] ?? app.element, app.viewed ?? game.combat); } catch (error) { log(error); } });
  let timer = null;
  Hooks.on(REFRESH_HOOK, () => { clearTimeout(timer); timer = setTimeout(() => { try { refreshTrackers(); } catch (error) { log(error); } }, 200); });
}
