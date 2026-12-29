/**
 * Domínios e negócios guardados em atores, como as bases: cada um é um ator "simple" com os dados em
 * `flags.t20-toolkit.<flag>`, então aparece na lista de Atores e aceita pasta, permissão, cópia e exportação.
 *
 * Antes eles moravam numa configuração do mundo ({ list: [...] }). Na primeira vez que o mestre entra, `migrate` cria os
 * atores e marca a configuração com `migrado`; a lista antiga fica lá como cópia e não é mais lida. Até isso
 * acontecer, `list` junta o que ainda está na configuração, para ninguém ver a tela vazia.
 *
 * Quem grava é o mestre. O id do domínio ou negócio continua o mesmo da lista antiga (não é o id do ator).
 */
import { MODULE_ID } from '../../constants.js';
import { isActiveGM } from './socket.js';
import { inGroupFolder } from '../grupo/pasta.js';

/** Tela que abre no lugar da ficha do ator, por flag: preenchida por `actorStore`. */
const SCREENS = new Map();
export const SHEET_ID = `${MODULE_ID}.LugarSheet`;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `flag`: nome da flag e do tipo; `setting`: configuração antiga; `normalize`: completa os dados; `img`: retrato;
 * `open(id)`: abre a tela do Toolkit; `onChange(antes, removido)`: os dados mudaram (todos os clientes).
 */
export function actorStore({ flag, setting, normalize, img, label, open, onChange }) {
  const dataOf = actor => actor?.flags?.[MODULE_ID]?.[flag] ?? null;
  const actors = () => [...(globalThis.game?.actors ?? [])].filter(a => a.type === 'simple' && dataOf(a)?.id);
  const actorOf = id => actors().find(a => dataOf(a).id === id) ?? null;
  // O nome é o do ator: renomear na lista de Atores renomeia o domínio.
  const read = actor => normalize({ ...dataOf(actor), name: actor.name });
  const old = () => { try { return game.settings.get(MODULE_ID, setting) ?? {}; } catch { return {}; } };
  const pending = () => { const raw = old(); return raw.migrado || !Array.isArray(raw.list) ? [] : raw.list.map(normalize).filter(x => x.id); };

  const list = () => {
    const out = actors().map(read), seen = new Set(out.map(x => x.id));
    return [...out, ...pending().filter(x => !seen.has(x.id))];
  };
  /** Os que o usuário pode ver (permissão do ator, como nas bases). */
  const visible = (user = game.user) => list().filter(x => { const a = actorOf(x.id); return !a || user?.isGM || a.testUserPermission(user, 'OBSERVER'); });

  const create = data => Actor.create({
    name: data.name, type: 'simple', img, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags: { [MODULE_ID]: { [flag]: data }, core: { sheetClass: SHEET_ID } }, ...inGroupFolder()
  });

  async function write(changed, removed) {
    for (const data of changed) {
      const actor = actorOf(data.id);
      if (!actor) await create(data);
      else await actor.update({ name: data.name, [`flags.${MODULE_ID}.==${flag}`]: data });
    }
    for (const a of actors()) if (removed.has(dataOf(a).id)) await a.delete();
    // Ainda sem migrar: o que saiu da lista não pode voltar pela configuração.
    const raw = old();
    if (!raw.migrado && raw.list?.some(x => removed.has(x.id))) await game.settings.set(MODULE_ID, setting, { ...raw, list: raw.list.filter(x => !removed.has(x.id)) });
  }
  // Uma gravação por vez: duas ações juntas criariam o mesmo ator duas vezes.
  let queue = Promise.resolve();
  const enqueue = fn => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };
  /** Recebe a lista inteira; compara com a de agora e grava só o que mudou, para não desfazer outra ação na fila. */
  const save = next => {
    const now = new Map(list().map(x => [x.id, x])), wanted = next.map(normalize), ids = new Set(wanted.map(x => x.id));
    const changed = wanted.filter(x => !same(now.get(x.id), x)), removed = new Set([...now.keys()].filter(id => !ids.has(id)));
    return enqueue(() => write(changed, removed));
  };

  /** O ator criado pela janela do Foundry (lugares/criar.js) vira o domínio ou negócio. */
  const draft = id => { const a = game.actors.get(id); if (a?.flags?.[MODULE_ID]?.novo !== flag) throw new Error('Essa ficha já foi concluída ou apagada.'); return a; };
  const found = (id, data) => enqueue(() => draft(id).update({ name: data.name, [`flags.${MODULE_ID}.==${flag}`]: data, [`flags.${MODULE_ID}.-=novo`]: null }));

  /**
   * Mestre ativo: passa a lista antiga para atores, uma vez. Devolve quantos criou. Roda no `ready`, depois do
   * homebrew. Vai a entrada como foi salva, e não a normalizada: `normalize` tira construções e ativos desconhecidos.
   */
  const migrate = () => enqueue(async () => {
    const raw = old();
    if (!isActiveGM() || raw.migrado || !Array.isArray(raw.list) || !raw.list.length) return 0;
    const missing = raw.list.filter(x => x?.id && !actorOf(x.id));
    for (const data of missing) await create({ ...data, name: normalize(data).name });
    await game.settings.set(MODULE_ID, setting, { ...raw, migrado: Date.now() });
    if (missing.length) ui.notifications.info(`T20 Toolkit: ${label} agora são fichas na aba Atores (${missing.length}).`);
    return missing.length;
  });

  /** Ganchos (no `setup`). */
  function install() {
    SCREENS.set(flag, open);
    // Duplicar o ator na lista faz outro domínio, com id próprio. A cópia num compêndio guarda o id original.
    Hooks.on('preCreateActor', actor => {
      const data = dataOf(actor);
      if (!actor.pack && data?.id && actorOf(data.id)) actor.updateSource({ flags: { [MODULE_ID]: { [flag]: { id: foundry.utils.randomID() } } } });
    });
    for (const hook of ['createActor', 'updateActor']) Hooks.on(hook, actor => { if (dataOf(actor)) onChange(null); });
    Hooks.on('deleteActor', actor => { if (dataOf(actor)) onChange(read(actor)); });
  }

  return { visible, save, actorOf, migrate, install, draft, found };
}

/** Abre a ficha do sistema de uma base (descrição, efeitos), no lugar da tela do Toolkit. */
export function openSystemSheet(actor) {
  const Sheet = Object.values(CONFIG.Actor.sheetClasses[actor.type] ?? {}).find(s => s.id.startsWith('tormenta20.'))?.cls;
  if (!Sheet) throw new Error(`Ficha do sistema não encontrada para ${actor.name}.`);
  const sheet = Object.values(actor.apps ?? {}).find(app => app instanceof Sheet) ?? new Sheet(actor, { editable: actor.isOwner });
  return sheet.render(true);
}

/**
 * Clicar no ator (base, domínio ou negócio) abre a ficha dele no Toolkit, uma janela por ator (lugares/ficha.js). É o padrão de todas as bases, também das que já
 * existiam. Sem o Toolkit, o Foundry volta sozinho para a ficha do sistema.
 */
export function registerPlaceSheet() {
  const Base = foundry.applications.api.DocumentSheetV2;
  class LugarSheet extends Base {
    async render() {
      const actor = this.document, flags = actor.flags?.[MODULE_ID] ?? {};
      // Base de compêndio não está no mundo: a tela não a encontraria.
      if (actor.type === 'bases' && !game.actors.has(actor.id)) { openSystemSheet(actor); return this; }
      const flag = [...SCREENS.keys()].find(k => flags[k]?.id), novo = { negocio: 'negocios', dominio: 'dominios' }[flags.novo];
      if (novo && !flag && actor.testUserPermission(game.user, 'OBSERVER')) await game.t20Toolkit[novo].open({ draftId: actor.id });
      else if (actor.type !== 'bases' && !flag) ui.notifications.warn(`${actor.name} não é um domínio nem um negócio do Toolkit.`);
      else if (!actor.testUserPermission(game.user, 'OBSERVER')) ui.notifications.warn(`Você não tem permissão para ver ${actor.name}.`);
      else if (actor.type === 'bases') await game.t20Toolkit.bases.open({ baseId: actor.id });
      else await SCREENS.get(flag)(flags[flag].id);
      return this;
    }
  }
  const Actors = foundry.documents.collections.Actors;
  Actors.registerSheet(MODULE_ID, LugarSheet, { types: ['simple'], makeDefault: false, label: 'Domínio ou negócio (T20 Toolkit)' });
  Actors.registerSheet(MODULE_ID, LugarSheet, { types: ['bases'], makeDefault: true, label: 'Base (T20 Toolkit)' });
  return LugarSheet;
}
