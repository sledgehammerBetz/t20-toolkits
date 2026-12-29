/**
 * Bloco do grupo no topo da aba Atores: membros, estoque, bases, domínios e negócios num lugar só.
 * Só lê o que cada ferramenta já guarda (o grupo fica nas configurações do mundo; estoque, bases, domínios e negócios são
 * atores). Cada linha abre a ficha do membro ou a tela da ferramenta em janela própria.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { coinsOf, formatTC, totalTC } from '../core/wallet.js';
import { getGroup, getStash, groupMembers } from '../grupo/grupo-actions.js';
import { vitalsView } from '../grupo/entrega-rules.js';
import { visibleBases } from '../bases/bases-actions.js';
import { tipoOf } from '../bases/bases-rules.js';
import { getDomains } from '../dominios/dominios-actions.js';
import { getBusinesses } from '../negocios/negocios-actions.js';

export const SETTING_BLOCK = 'atoresGrupo';
const OPEN_KEY = 'atoresGrupoAberto';
/** Configurações do mundo que mudam o bloco. */
const WATCHED = ['grupo', 'dominios', 'negocios'].map(k => `${MODULE_ID}.${k}`);

const log = error => console.error('[T20 Toolkit] Bloco do grupo:', error);
const setting = key => { try { return game.settings.get(MODULE_ID, key) !== false; } catch { return true; } };

export function registerAtoresSettings() {
  game.settings.register(MODULE_ID, SETTING_BLOCK, {
    name: 'Grupo no topo da aba Atores', hint: 'Mostra os membros, o estoque, as bases, os domínios e os negócios do grupo acima da lista de atores.',
    scope: 'client', config: true, type: Boolean, default: true, onChange: () => refreshBlock()
  });
  game.settings.register(MODULE_ID, OPEN_KEY, { name: 'Bloco do grupo aberto', scope: 'client', config: false, type: Boolean, default: true });
}

/** Linhas do bloco para um usuário: { name, members, places }. O PV dos colegas segue o que o mestre escolheu no Grupo. */
export function blockData(user = game.user) {
  const group = getGroup(), stash = getStash(group);
  const members = groupMembers(group).map(a => {
    const pv = a.system?.attributes?.pv ?? {};
    return {
      kind: 'membro', id: a.id, name: a.name, img: a.img, open: !!(user.isGM || a.testUserPermission(user, 'LIMITED')),
      pv: vitalsView('PV', { value: pv.value, max: pv.max }, group.vitals, !!(user.isGM || a.testUserPermission(user, 'OWNER')))
    };
  });
  const places = [
    ...(stash ? [{ kind: 'estoque', id: stash.id, name: 'Estoque do grupo', icon: 'fa-box-open', note: formatTC(totalTC(coinsOf(stash))) }] : []),
    ...visibleBases(user).map(b => ({ kind: 'base', id: b.id, name: b.name, icon: 'fa-house-chimney', note: ['Base', tipoOf(b.system?.tipo)?.label].filter(Boolean).join(' · ') })),
    ...getDomains(user).map(d => ({ kind: 'dominio', id: d.id, name: d.name, icon: 'fa-chess-rook', note: `Domínio · nível ${d.level}` })),
    ...getBusinesses(user).map(b => ({ kind: 'negocio', id: b.id, name: b.name, icon: 'fa-briefcase', note: `Negócio · nível ${b.level}` }))
  ];
  return { name: group.name, members, places };
}

/** Abre a linha clicada. Sem `id`, base, domínio e negócio abrem já na criação. */
export async function openRow(kind, id = '') {
  const api = game.t20Toolkit;
  if (kind === 'membro') return game.actors.get(id)?.sheet?.render(true);
  if (kind === 'grupo') return api.grupo.open({ view: 'membros', alone: true });
  if (kind === 'estoque') return api.grupo.open({ view: 'estoque', alone: true });
  if (kind === 'base') return api.bases.open(id ? { baseId: id, view: 'geral', alone: true } : { view: 'nova', alone: true });
  const app = await api[kind === 'dominio' ? 'dominios' : 'negocios'].open({ id: id || null, alone: true });
  if (!id && app?.ui) { app.ui.creating = true; app.render(); }
  return app;
}

function pvHTML(pv) {
  if (pv.show === 'full') return `<small>PV ${escapeHtml(pv.text)}</small>`;
  if (pv.show === 'word') return `<small>${escapeHtml(pv.text)}</small>`;
  if (pv.show === 'bar') return `<span class="t20tk-dir-bar" role="meter" aria-label="PV" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pv.pct}"><i style="width:${pv.pct}%"></i></span>`;
  return '';
}

export function blockHTML(data) {
  const row = (r, icon, end) => `<li><button type="button" class="t20tk-dir-row" data-kind="${r.kind}" data-id="${escapeHtml(r.id)}"${r.open === false ? ' disabled' : ''}>${icon}<span>${escapeHtml(r.name)}</span>${end}</button></li>`;
  const add = (kind, label) => `<button type="button" data-kind="${kind}" data-id=""><i class="fa-solid fa-plus" inert></i> ${label}</button>`;
  return `<details${setting(OPEN_KEY) ? ' open' : ''}><summary><i class="fa-solid fa-users" inert></i><b>${escapeHtml(data.name)}</b><button type="button" data-kind="grupo" data-id="">Abrir grupo</button></summary>
    <ul>${data.members.map(m => row(m, `<img src="${escapeHtml(m.img)}" alt="">`, pvHTML(m.pv))).join('') || '<li class="t20tk-dir-none">Sem membros ainda. O mestre escolhe em Abrir grupo.</li>'}
      ${data.places.map(p => row(p, `<i class="fa-solid ${p.icon}" inert></i>`, `<small>${escapeHtml(p.note)}</small>`)).join('')}</ul>
    <div class="t20tk-dir-add" role="group" aria-label="Criar">${add('base', 'Base')}${add('dominio', 'Domínio')}${add('negocio', 'Negócio')}</div></details>`;
}

export function decorateDirectory(root) {
  if (!root?.querySelector) return;
  root.querySelector('.t20tk-dir')?.remove();
  if (!setting(SETTING_BLOCK)) return;
  const box = document.createElement('section');
  box.className = 't20tk-dir';
  box.setAttribute('aria-label', 'Grupo');
  box.innerHTML = blockHTML(blockData());
  const details = box.querySelector('details');
  details.addEventListener('toggle', () => { if (details.open !== setting(OPEN_KEY)) game.settings.set(MODULE_ID, OPEN_KEY, details.open).catch(log); });
  for (const b of box.querySelectorAll('button[data-kind]')) b.addEventListener('click', ev => {
    // O botão fica no título do bloco e dentro da aba: o clique não pode recolher o bloco nem chegar à lista de atores.
    ev.preventDefault();
    ev.stopPropagation();
    openRow(b.dataset.kind, b.dataset.id).catch(error => { log(error); ui.notifications?.error?.(error.message); });
  });
  const list = root.querySelector('.directory-list');
  if (list) list.before(box); else root.append(box);
}

function refreshBlock() {
  for (const app of [ui.actors, ui.actors?.popout]) if (app?.element) decorateDirectory(app.element?.[0] ?? app.element);
}

/** Atores que aparecem no bloco: os outros não precisam redesenhar. */
function inBlock(actor) {
  const g = getGroup();
  const own = actor?.flags?.[MODULE_ID];
  return actor?.type === 'bases' || !!own?.dominio || !!own?.negocio || g.stashId === actor?.id || g.members.includes(actor?.id);
}

let installed = false;
export function installAtoresBloco() {
  if (installed) return;
  installed = true;
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => { try { refreshBlock(); } catch (error) { log(error); } }, 200); };
  Hooks.on('renderActorDirectory', (app, html) => { try { decorateDirectory(html?.querySelector ? html : html?.[0] ?? app.element); } catch (error) { log(error); } });
  for (const hook of ['createSetting', 'updateSetting']) Hooks.on(hook, s => { if (WATCHED.includes(s?.key)) soon(); });
  for (const hook of ['createActor', 'updateActor', 'deleteActor']) Hooks.on(hook, actor => { if (inBlock(actor)) soon(); });
}
