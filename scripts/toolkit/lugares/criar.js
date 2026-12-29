/**
 * Base, Negócio e Domínio na janela "Criar ator" do Foundry, junto de Personagem e NPC.
 *
 * Negócio e Domínio não são tipos de ator (um tipo do módulo sumiria da lista com ele desligado): são opções a mais
 * no campo de tipo, com o valor `simple` e o que são num campo escondido. O ator nasce com `flags.t20-toolkit.novo` e
 * a ficha dele pede o que falta (dono, tipo, quem paga e o teste); concluído, o mesmo ator vira a base, o negócio ou
 * o domínio. A mesma janela traz um lugar exportado de outro mundo.
 */
import { MODULE_ID } from '../../constants.js';
import { SHEET_ID } from '../core/actor-store.js';
import { inGroupFolder } from '../grupo/pasta.js';

export const DRAFT_FLAG = 'novo';
const FIELD = `flags.${MODULE_ID}.${DRAFT_FLAG}`;
/** Opções da janela: `type` = tipo do ator no sistema. */
export const LUGARES = Object.freeze({
  bases: { label: 'Base', type: 'bases', img: 'icons/svg/castle.svg' },
  negocio: { label: 'Negócio', type: 'simple', img: 'icons/svg/item-bag.svg' },
  dominio: { label: 'Domínio', type: 'simple', img: 'icons/svg/castle.svg' }
});
const log = error => console.error('[T20 Toolkit] Criar ator:', error);

/** O que este ator ainda vai virar: 'bases', 'negocio', 'dominio' ou null. */
export const draftKind = actor => { const kind = actor?.flags?.[MODULE_ID]?.[DRAFT_FLAG]; return LUGARES[kind]?.type === actor?.type ? kind : null; };

// O que a pessoa escolheu na última janela, caso o Foundry não repasse o campo escondido.
let asked = null;

/** Nome de quem fica com o campo em branco, numerado como o Foundry faz: "Domínio", "Domínio (2)"… */
export function defaultName(kind) {
  const { label } = LUGARES[kind], taken = new Set(game.actors.map(a => a.name));
  let name = label;
  for (let i = 2; taken.has(name); i++) name = `${label} (${i})`;
  return name;
}

/** Põe as opções na janela de criar ator. Devolve se era ela. */
export function decorateCreateDialog(app, root) {
  const select = root?.querySelector?.('select[name="type"]');
  const values = [...(select?.options ?? [])].map(o => o.value);
  if (!values.includes('character') || !values.includes('bases') || root.querySelector(`[name="${FIELD}"]`)) return false;
  const base = [...select.options].find(o => o.value === 'bases');
  base.dataset.lugar = 'bases';
  let last = base;
  for (const kind of ['negocio', 'dominio']) {
    const o = document.createElement('option');
    o.value = LUGARES[kind].type;
    o.textContent = LUGARES[kind].label;
    o.dataset.lugar = kind;
    last.after(o);
    last = o;
  }
  const hidden = document.createElement('input');
  hidden.type = 'hidden';
  hidden.name = FIELD;
  select.after(hidden);
  const form = select.closest('form') ?? root, name = form.querySelector('input[name="name"]'), original = name?.placeholder ?? '';
  let ours = null;
  const hint = () => {
    const kind = hidden.disabled ? null : hidden.value;
    if (!name) return;
    if (kind) name.placeholder = ours = defaultName(kind);
    else if (ours !== null && name.placeholder === ours) { name.placeholder = original; ours = null; }
  };
  const picked = () => {
    const kind = select.selectedOptions[0]?.dataset.lugar ?? '';
    hidden.value = kind;
    hidden.disabled = !kind; // campo desligado não vai no formulário
    hint();
    setTimeout(hint); // o Foundry também troca a sugestão ao mudar o tipo, com o nome do tipo do sistema
  };
  select.addEventListener('change', picked);
  picked();
  form.addEventListener('click', ev => {
    if (!ev.target.closest?.('button[type="submit"], button[data-action="ok"]')) return;
    if (name && !hidden.disabled && !name.value.trim()) name.value = defaultName(hidden.value);
    asked = { kind: hidden.disabled ? null : hidden.value, type: select.value, at: Date.now() };
  }, true);
  if (game.user?.isGM) {
    const box = document.createElement('div');
    box.className = 't20tk-criar-import';
    box.innerHTML = '<button type="button"><i class="fa-solid fa-file-import" inert></i> Importar base, negócio ou domínio de um arquivo</button>';
    box.firstElementChild.addEventListener('click', async ev => {
      ev.preventDefault();
      ev.stopPropagation();
      try { (await import('./ficha.js')).pickFile(() => app.close()); } catch (error) { log(error); }
    });
    (select.closest('.form-group') ?? select).after(box);
  }
  app.setPosition?.({ height: 'auto' });
  return true;
}

/** Dados com que o rascunho nasce. */
function prepare(actor, data) {
  let kind = draftKind(actor);
  if (!kind && asked?.kind && asked.type === actor.type && Date.now() - asked.at < 5000) kind = asked.kind;
  asked = null;
  if (!kind) return;
  const flags = { [MODULE_ID]: { [DRAFT_FLAG]: kind } };
  if (LUGARES[kind].type === 'simple') flags.core = { sheetClass: SHEET_ID };
  actor.updateSource({
    flags, ...(data?.img ? {} : { img: LUGARES[kind].img }), ...(data?.folder ? {} : inGroupFolder()),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }
  });
}

let installed = false;
export function installCriar() {
  if (installed) return;
  installed = true;
  for (const hook of ['renderDialogV2', 'renderDialog']) Hooks.on(hook, (app, html) => { try { decorateCreateDialog(app, html?.querySelector ? html : html?.[0]); } catch (error) { log(error); } });
  Hooks.on('preCreateActor', (actor, data) => { try { if (!actor.pack) prepare(actor, data); } catch (error) { log(error); } });
}
