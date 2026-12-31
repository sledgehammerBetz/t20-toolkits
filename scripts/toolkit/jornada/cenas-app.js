/**
 * Cenas de aventura: a escolha das cenas que não são um combate comum (batalha em massa, viagem, perseguição, navios...).
 * Diz quando usar cada uma, já traz os heróis marcados e retoma o que está em andamento. Só o mestre abre.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { sceneHead } from '../ui/cenas.js';
import { castRows } from '../mestre/mestre-actions.js';
import { liveBattles } from '../campanha/batalha-actions.js';
import { currentTrip, runningHazards } from '../viagem/viagem-actions.js';
import { COMPLEX } from '../perigos/complexos-rules.js';
import { SCENES, SCENE_GROUPS, defaultCast, sceneInfo, sceneMissing } from './cenas-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const ID = 't20tk-cenas';

const tool = id => async uuids => (await import('../mestre/ferramentas-actions.js')).openTools(uuids, id);
/** O que cada cartão começa. */
const START = {
  batalha: async uuids => (await import('../campanha/batalha-app.js')).openBatalha({ uuids, nova: true }),
  naval: tool('naval'), arena: tool('arena'), proprio: tool('criador'),
  viagem: async uuids => (await import('../viagem/viagem-app.js')).openViagem({ uuids, tab: 'viagem' }),
  acampamento: async () => (await import('../viagem/viagem-app.js')).openViagem({ tab: 'acampamento' }),
  perseguicao: async uuids => (await import('../perigos/perigos-actions.js')).setupChase(uuids),
  masmorra: async uuids => (await import('../perigos/masmorra-actions.js')).startDungeon(uuids),
  cartas: async uuids => (await import('../perigos/cartas-actions.js')).openCards(uuids),
  complexo: async uuids => (await import('../viagem/viagem-app.js')).openViagem({ uuids, tab: 'perigos', list: 'Complexos' }),
  estendido: async uuids => (await import('../perigos/estendido-actions.js')).setupExtended(uuids)
};

export class CenasApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-cenas-app'], tag: 'section',
    window: { title: 'Cenas de aventura', icon: 'fa-solid fa-flag', resizable: true }, position: { width: 1100, height: 820 },
    actions: {
      hero: CenasApp.#onHero, npcs: CenasApp.#onNpcs, startScene: single(CenasApp.#onStart), resume: single(CenasApp.#onResume),
      t20nav: onNavigate, theme: onTheme
    }
  };

  constructor({ uuids = [], ...options } = {}) {
    super(options);
    this.marked = uuids;
    this.cast = null; // null: ainda não mexeu, vale a escolha automática
    this.npcs = false;
    this._hooks = [];
  }

  async _renderHTML() {
    const { rows, marked } = await castRows(this.marked);
    const known = new Set(rows.map(r => r.uuid));
    const cast = new Set(this.cast ? [...this.cast].filter(u => known.has(u)) : defaultCast(rows, marked));
    this._cast = cast;
    const npcs = rows.filter(r => r.kind !== 'character');
    const shown = rows.filter(r => r.kind === 'character' || this.npcs || cast.has(r.uuid));
    const hero = r => `<button type="button" class="t20tk-jo-hero" data-action="hero" data-uuid="${escapeHtml(r.uuid)}" aria-pressed="${cast.has(r.uuid)}">
        ${r.img && !r.img.includes('mystery-man') ? `<img src="${escapeHtml(r.img)}" alt="">` : `<i>${escapeHtml(r.name.charAt(0).toUpperCase())}</i>`}<b>${escapeHtml(r.name)}</b>${cast.has(r.uuid) ? ico('check') : ''}</button>`;
    const heroes = `${sceneHead('users', 'Quem participa', cast.size ? `${cast.size} escolhido${cast.size === 1 ? '' : 's'}` : 'ninguém escolhido')}
      ${shown.length || npcs.length ? `<div class="t20tk-jo-cast">${shown.map(hero).join('')}${npcs.length ? `<button type="button" class="t20tk-bz-link" data-action="npcs">${this.npcs ? 'Esconder NPCs da cena' : `Mostrar ${npcs.length} NPC${npcs.length === 1 ? '' : 's'} da cena`}</button>` : ''}</div>`
        : `<div class="t20tk-jo-none"><p>Os personagens dos jogadores aparecem aqui quando estão no Grupo ou têm token na cena.</p><button type="button" class="t20tk-ui-button" data-action="t20nav" data-tool="grupo">${ico('users')}Montar o Grupo</button></div>`}`;
    const live = [
      ...liveBattles().map(x => ({ ico: 'swords', id: x.message.id, kind: 'batalha', name: x.state.title, text: `Rodada ${x.state.round} · ${x.state.aliados.nome} ${x.state.aliados.pontos} a ${x.state.inimigos.pontos} ${x.state.inimigos.nome}` })),
      ...(currentTrip() && !currentTrip().t.ended ? [{ ico: 'map', id: '', kind: 'viagem', name: 'Viagem', text: 'O grupo ainda está na estrada.' }] : []),
      ...runningHazards().map(x => ({ ico: 'skull', id: x.message.id, kind: 'perigos', name: COMPLEX[x.state.id]?.label ?? 'Perigo', text: `Rodada ${x.state.round + 1}` }))
    ];
    const running = live.length ? `${sceneHead('clock', 'Em andamento')}<div class="t20tk-jo-live">${live.map(x => `<button type="button" data-action="resume" data-kind="${x.kind}" data-id="${x.id}">${ico(x.ico)}<span><b>${escapeHtml(x.name)}</b><small>${escapeHtml(x.text)}</small></span><em>Continuar</em></button>`).join('')}</div>` : '';
    const card = x => {
      const miss = sceneMissing(x.id, cast.size);
      return `<button type="button" class="t20tk-jo-scene${x.big ? ' is-big' : ''}" data-action="startScene" data-id="${x.id}"${miss ? ' data-miss' : ''}>
        <span class="t20tk-jo-ico">${ico(x.ico)}</span>
        <span class="t20tk-jo-text"><b>${escapeHtml(x.label)}</b><span>${escapeHtml(x.when)}</span><small>${escapeHtml(x.gives)}</small></span>
        <span class="t20tk-jo-foot">${miss ? `<em>${escapeHtml(miss)}</em>` : '<strong>Começar</strong>'}<small>${escapeHtml(x.book)}</small></span></button>`;
    };
    const groups = SCENE_GROUPS.map(g => `${sceneHead('', g.label)}<div class="t20tk-jo-grid">${SCENES.filter(x => x.group === g.id).map(card).join('')}</div>`).join('');
    return toolFrame({
      tool: 'cenas', extra: 't20tk-eng t20tk-cn t20tk-jo', actor: false, title: 'Cenas de aventura',
      subtitle: 'Escolha o que vai acontecer. O Toolkit cuida das regras e conduz rodada por rodada.'
    }, `<div class="t20tk-gr-col"><div class="t20tk-cn-body">${running}${heroes}${groups}</div></div>`);
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }
  _onRender(...args) {
    super._onRender?.(...args);
    if (this._hooks.length) return;
    const soon = () => { clearTimeout(this._timer); this._timer = setTimeout(() => { if (this.rendered) this.render(); }, 150); };
    const mine = m => { if (m?.flags?.[MODULE_ID]) soon(); };
    this._hooks = [['createChatMessage', mine], ['updateChatMessage', mine], ['deleteChatMessage', mine], ['createToken', soon], ['deleteToken', soon], ['canvasReady', soon]].map(([h, fn]) => [h, Hooks.on(h, fn)]);
  }
  _onClose(options) {
    clearTimeout(this._timer);
    for (const [h, id] of this._hooks) Hooks.off(h, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static #onHero(_ev, b) {
    const cast = new Set(this._cast);
    if (!cast.delete(b.dataset.uuid)) cast.add(b.dataset.uuid);
    this.cast = cast;
    this.render();
  }
  static #onNpcs() { this.npcs = !this.npcs; this.render(); }
  static async #onStart(_ev, b) {
    const id = b.dataset.id, uuids = [...(this._cast ?? [])], miss = sceneMissing(id, uuids.length);
    if (miss) { ui.notifications.info(`${sceneInfo(id).label}: ${miss.charAt(0).toLowerCase()}${miss.slice(1)}, no alto da janela.`); return; }
    try { await START[id](uuids); }
    catch (error) { console.error('[T20 Toolkit] Cenas de aventura:', error); ui.notifications.warn(error.message); }
  }
  static async #onResume(_ev, b) {
    const { kind, id } = b.dataset;
    if (kind === 'batalha') return (await import('../campanha/batalha-app.js')).openBatalha({ id });
    return (await import('../viagem/viagem-app.js')).openViagem({ tab: kind });
  }
}

export async function openCenas({ uuids = [] } = {}) {
  if (!game.user?.isGM) throw new Error('T20 Toolkit: as Cenas de aventura são só do mestre.');
  const old = foundry.applications.instances.get(ID);
  if (old) {
    if (uuids.length) { old.marked = uuids; old.cast = null; }
    if (old.rendered) old.render();
    return reopen(old);
  }
  return present(new CenasApp({ uuids, ...hostedWide() }));
}
