/**
 * O que as fichas de base, negócio e domínio têm em comum: uma janela por lugar, com o retrato e o nome dele no
 * cabeçalho e os botões Exportar, Permissões e Ficha do sistema. O ator novo (lugares/criar.js) abre a mesma janela com o
 * que falta escolher, até virar a base, o negócio ou o domínio.
 */
import { escapeHtml } from '../core/t20.js';
import { ico, reopen } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { openSystemSheet } from '../core/actor-store.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { draftKind } from './criar.js';
import { missingLinks, exportPlace, importPlace, placeKind, syncLinks } from './vinculos.js';

const fail = error => { console.error('[T20 Toolkit] Ficha:', error); ui.notifications.error(`T20 Toolkit: ${error.message}`); };
const button = (action, icon, text, tip) => `<button type="button" class="t20tk-place-btn" data-action="${action}" data-tooltip="${tip}">${ico(icon)}${text}</button>`;

/** Cabeçalho da ficha, para `toolFrame({ place })`. `place` = ator; `editable` = pode trocar o nome. */
export function placeHead(place, { editable = false } = {}) {
  if (!place) return null;
  const gm = !!game.user?.isGM, draft = !!draftKind(place), missing = missingLinks(place);
  return {
    img: place.img, name: place.name, editable: editable || place.isOwner, canImg: place.isOwner,
    buttons: [
      draft ? '' : button('placeExport', 'package', 'Exportar', 'Baixa esta ficha num arquivo, para importar em outro mundo'),
      gm ? button('placePerms', 'users', 'Permissões', 'Quem pode ver e editar') : '',
      place.isOwner && !draft ? button('placeSystem', 'scroll', 'Ficha do sistema', 'Descrição, efeitos e itens na ficha do Tormenta20') : ''
    ].join(''),
    note: missing.length ? `Não ${missing.length === 1 ? 'está' : 'estão'} neste mundo: ${missing.join(', ')}. A ligação volta quando houver uma ficha com o mesmo nome.` : ''
  };
}

/** Botão Importar das janelas de criação (só o mestre). */
export const importButton = () => (game.user?.isGM ? button('placeImport', 'package', 'Importar de um arquivo', 'Traz uma base, um negócio ou um domínio exportado de outro mundo') : '');

/** Ações do cabeçalho; a janela tem `place` (o ator do lugar). */
export const PLACE_ACTIONS = {
  async placeImg() {
    const place = this.place;
    if (!place?.isOwner) return;
    const Picker = foundry.applications.apps.FilePicker.implementation;
    await new Picker({ type: 'image', current: place.img, callback: img => place.update({ img }).catch(fail) }).browse();
  },
  placeExport() { return exportPlace(this.place).catch(fail); },
  placePerms() { return new foundry.applications.apps.DocumentOwnershipConfig({ document: this.place }).render({ force: true }); },
  placeSystem() { try { openSystemSheet(this.place); } catch (error) { fail(error); } },
  placeImport() { pickFile(() => this.close()); }
};

/** Pede o arquivo, cria o lugar e abre a ficha dele. `done`: fecha a janela de onde veio o pedido. */
export function pickFile(done = () => {}) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const actor = await importPlace(await file.text());
      await done();
      await openPlace(actor);
    } catch (error) { fail(error); }
  });
  input.click();
}

/** O ator novo desta janela, enquanto não virou o lugar. */
export const draftOf = app => { const a = game.actors.get(app.ui.draftId); return draftKind(a) ? a : null; };
/** Antes de desenhar: se o ator novo já virou o lugar, a janela passa a ser a ficha dele. False se ele foi apagado. */
export function settleDraft(app, found) {
  if (!app.ui.draftId) return true;
  const a = game.actors.get(app.ui.draftId);
  if (!a) return false;
  if (!draftKind(a)) { app.ui.draftId = null; found(a); }
  return true;
}
/** Nome do lugar na janela de criação: o do ator novo, no cabeçalho, ou um campo. */
export const nameField = (app, label, placeholder) => (app.draft ? '' : `<label class="t20tk-pl-field">${label} <input type="text" name="name" value="${escapeHtml(app.ui.name)}" placeholder="${placeholder}"></label>`);

/** Abre a ficha do Toolkit de um ator de base, negócio ou domínio. */
export function openPlace(actor) {
  const api = game.t20Toolkit, kind = placeKind(actor);
  if (kind === 'bases') return api.bases.open({ baseId: actor.id });
  const id = actor.flags['t20-toolkit'][kind].id;
  return kind === 'negocio' ? api.negocios.open({ id }) : api.dominios.open({ id });
}

/** Quem age: o pedido, o do token selecionado, o do usuário ou, por fim, alguém ligado ao lugar que a pessoa controle. */
export function actingFor(actor, ids = []) {
  const ok = a => (a?.type === 'character' ? a : null);
  return ok(actor) ?? ok(globalThis.canvas?.tokens?.controlled?.[0]?.actor) ?? ok(game.user?.character)
    ?? ids.map(id => game.actors.get(id)).find(a => ok(a)?.isOwner) ?? null;
}

/** Campo "Dono" (ou regente, residente) da janela de criação: o grupo para o mestre, os próprios personagens para o jogador. */
export function ownerField(app, label, { none = '' } = {}) {
  const gm = !!game.user?.isGM, members = groupMembers();
  const list = (gm && members.length ? members : [...game.actors].filter(a => a.type === 'character' && a.isOwner)).slice();
  if (app.actor && !list.includes(app.actor)) list.unshift(app.actor);
  if (!app.actor && !none && list.length) setActor(app, list[0]);
  if (!list.length) return `<p class="t20tk-bz-note">Crie primeiro uma ficha de personagem para ser ${label.toLowerCase()}.</p>`;
  return `<label class="t20tk-pl-field">${label} <select name="owner">${none ? `<option value="">${none}</option>` : ''}${list.map(a => `<option value="${a.id}" ${a === app.actor ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}</select></label>`;
}

/** Troca quem age na janela; a carteira vai junto. */
export function setActor(app, actor) {
  app.actor = actor ?? null;
  app.ui.payer = actor ? `actor:${actor.id}` : 'stash';
}

/**
 * Abre a janela de `key` ('nova' ou o ator do lugar): uma por lugar. `make(options)` cria a janela; `patch(app)` ajusta
 * uma que já estava aberta.
 */
export async function openWindow(prefix, place, make, patch) {
  const id = `${prefix}-${place?.id ?? 'nova'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) {
    patch(existing);
    if (existing.rendered) existing.render();
    return reopen(existing);
  }
  if (place) syncLinks(place);
  return present(make({ id, ...hosted() }));
}

/** Espera o ator recém-criado chegar a este navegador (o mestre cria; o jogador recebe logo depois). */
export async function arrived(find, tries = 20) {
  for (let i = 0; i < tries; i++) { const x = find(); if (x) return x; await new Promise(r => setTimeout(r, 100)); }
  return null;
}
