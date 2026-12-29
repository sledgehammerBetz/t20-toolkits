/**
 * Pasta do grupo na aba Atores. O mestre liga o grupo a uma pasta comum do Foundry de três jeitos: marcando "Pasta do
 * grupo" na janela de Criar pasta ou Editar pasta, no menu de contexto da pasta, ou em Configurar grupo.
 * Quem está na pasta é membro: arrastar um personagem para dentro ou para fora muda o grupo (grupo/pasta.js).
 * Ao ligar, quem já era membro e o estoque vão para a pasta. Ao desligar ou apagar a pasta, os membros ficam salvos.
 */
import { MODULE_ID } from '../../constants.js';
import { getGroup, getStash, saveMembers } from '../grupo/grupo-actions.js';
import { FOLDER_FLAG, groupFolder, inFolder } from '../grupo/pasta.js';

const FLAG_PATH = `flags.${MODULE_ID}.${FOLDER_FLAG}`;
const HINT = 'Os personagens dentro dela são os membros do grupo. Quem já está no grupo e o estoque vêm para cá.';
const log = error => console.error('[T20 Toolkit] Pasta do grupo:', error);
const isGroup = folder => folder?.flags?.[MODULE_ID]?.[FOLDER_FLAG] === true;

/** Liga o grupo à pasta (id), a uma pasta nova ('nova') ou a nenhuma (''). Só o mestre. */
export async function linkFolder(id) {
  if (!game.user?.isGM) throw new Error('Só o mestre escolhe a pasta do grupo.');
  if (id === 'nova') return foundry.documents.Folder.implementation.create({ name: getGroup().name, type: 'Actor', flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
  if (id) return game.folders.get(id)?.update({ [FLAG_PATH]: true });
  return groupFolder()?.update({ [FLAG_PATH]: false });
}

/** A pasta acabou de virar a do grupo: desmarca a anterior e traz os membros e o estoque. `ids` = membros de antes. */
async function gather(folder, ids) {
  const others = game.folders.filter(f => f.id !== folder.id && isGroup(f));
  if (others.length) await foundry.documents.Folder.implementation.updateDocuments(others.map(f => ({ _id: f.id, [FLAG_PATH]: false })), { t20GrupoTroca: true });
  const move = [...ids.map(id => game.actors.get(id)), getStash()].filter(a => a && !inFolder(a, folder));
  if (move.length) await Actor.implementation.updateDocuments(move.map(a => ({ _id: a.id, folder: folder.id })));
}

const openGroup = ev => {
  // O cabeçalho da pasta abre e fecha com o clique: ele não pode chegar lá.
  ev.preventDefault();
  ev.stopPropagation();
  game.t20Toolkit.grupo.open({ view: 'membros' }).catch(error => { log(error); ui.notifications?.error?.(error.message); });
};
function groupButton() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 't20tk-gp';
  b.dataset.tooltip = 'Abrir a ficha do grupo';
  b.innerHTML = '<i class="fa-solid fa-users" inert></i> Grupo';
  b.addEventListener('click', openGroup);
  return b;
}

/** Botão "Grupo" da aba Atores: no cabeçalho da pasta ligada ou, sem pasta, no topo da aba. */
export function decorateDirectory(root) {
  if (!root?.querySelectorAll) return;
  for (const old of root.querySelectorAll('.t20tk-gp')) old.remove();
  const folder = groupFolder();
  const header = folder && root.querySelector(`[data-folder-id="${folder.id}"] > .folder-header`);
  if (!header) {
    // Pasta ligada que não aparece na lista (busca, pasta fechada dentro de outra) também cai aqui: o botão não some.
    const top = root.querySelector('.directory-header'), actions = top?.querySelector('.header-actions, .action-buttons');
    if (!top) return;
    const b = groupButton();
    b.classList.add('is-top');
    if (actions) actions.after(b); else top.prepend(b);
    return;
  }
  const b = groupButton();
  const add = header.querySelector(':scope > button, :scope > [data-action="createFolder"], :scope > [data-action="createEntry"]');
  if (add) add.before(b); else header.append(b);
}

/** Caixa "Pasta do grupo" na janela de criar ou editar uma pasta de atores. */
export function decorateFolderConfig(app, element) {
  const folder = app?.document ?? app?.object, root = element?.querySelector ? element : element?.[0];
  if (!game.user?.isGM || folder?.type !== 'Actor' || !root || root.querySelector('.t20tk-gp-field')) return;
  const box = document.createElement('div');
  box.className = 'form-group t20tk-gp-field';
  box.innerHTML = `<label for="t20tk-gp-${folder.id ?? 'nova'}">Pasta do grupo</label><div class="form-fields"><input type="checkbox" id="t20tk-gp-${folder.id ?? 'nova'}" name="${FLAG_PATH}"${isGroup(folder) ? ' checked' : ''}></div><p class="hint">${HINT}</p>`;
  const form = root.matches('form') ? root : root.querySelector('form') ?? root;
  const foot = form.querySelector('footer, .form-footer, button[type="submit"]');
  if (foot) foot.before(box); else form.append(box);
}

const folderOf = li => game.folders.get((li?.closest ? li : li?.[0])?.closest('[data-folder-id]')?.dataset.folderId);
function folderMenu(app, options) {
  const usable = li => { const f = folderOf(li); return game.user.isGM && f?.type === 'Actor' ? f : null; };
  options.push(
    { name: 'Usar como pasta do grupo', icon: '<i class="fa-solid fa-users"></i>', condition: li => { const f = usable(li); return !!f && !isGroup(f); }, callback: li => linkFolder(folderOf(li).id).catch(log) },
    { name: 'Deixar de ser a pasta do grupo', icon: '<i class="fa-solid fa-users-slash"></i>', condition: li => isGroup(usable(li)), callback: () => linkFolder('').catch(log) }
  );
}

let installed = false;
export function installGrupoPasta() {
  if (installed) return;
  installed = true;
  let timer = null;
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const app of [ui.actors, ui.actors?.popout]) if (app?.element) decorateDirectory(app.element?.[0] ?? app.element);
      Hooks.callAll('t20Toolkit.groupChanged');
    }, 100);
  };
  const flagIn = data => foundry.utils.getProperty(data ?? {}, FLAG_PATH) ?? data?.[FLAG_PATH];
  // Membros de antes da ligação: lidos enquanto a pasta ainda não manda no grupo.
  let before = null;
  Hooks.on('preCreateFolder', folder => { if (isGroup(folder)) before = getGroup().members; });
  Hooks.on('preUpdateFolder', (folder, changes, options) => {
    const flag = flagIn(changes);
    if (flag === true && !isGroup(folder)) before = getGroup().members;
    else if (flag === false && isGroup(folder) && !options?.t20GrupoTroca) saveMembers(getGroup().members).catch(log);
  });
  Hooks.on('preDeleteFolder', folder => { if (isGroup(folder)) saveMembers(getGroup().members).catch(log); });
  const linked = (folder, userId) => { if (userId === game.user.id && before) { const ids = before; before = null; gather(folder, ids).catch(log); } };
  Hooks.on('createFolder', (folder, options, userId) => { if (isGroup(folder)) { linked(folder, userId); changed(); } });
  Hooks.on('updateFolder', (folder, changes, options, userId) => {
    if (flagIn(changes) === true) linked(folder, userId);
    if (flagIn(changes) !== undefined || 'folder' in changes) changed();
  });
  Hooks.on('deleteFolder', folder => { if (folder.type === 'Actor') changed(); });
  Hooks.on('updateActor', (actor, changes) => { if ('folder' in changes && groupFolder()) changed(); });
  for (const hook of ['createActor', 'deleteActor']) Hooks.on(hook, actor => { const f = groupFolder(); if (f && inFolder(actor, f)) changed(); });
  Hooks.on('renderActorDirectory', (app, html) => { try { decorateDirectory(html?.querySelector ? html : html?.[0] ?? app.element); } catch (error) { log(error); } });
  Hooks.on('renderFolderConfig', (app, html) => { try { decorateFolderConfig(app, html); } catch (error) { log(error); } });
  Hooks.on('getFolderContextOptions', folderMenu);
}
