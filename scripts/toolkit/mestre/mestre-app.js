/**
 * Painel do Mestre — janela do Toolkit (Fase 4 do roadmap de automações).
 * PV, PM, Defesa e condições de todos na cena (e do grupo fora dela), com dano, cura, PM e condição em lote,
 * botões de ritmo (Encerrar cena, Descanso, Passar dia), pedido de teste, fila de pedidos dos jogadores, registro do
 * combate e Desfazer geral. Ações em mestre-actions.js; regras em mestre-rules.js. Só o mestre abre.
 */
import { escapeHtml } from '../core/t20.js';
import { postCard } from '../ui/chat.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hosted, present } from '../ui/shell-app.js';
import { clock, endScene, passDays } from '../core/events.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { SYSTEM_CONDITIONS } from '../condicoes/condicoes-rules.js';
import { ROLL_MODES } from '../grupo/teste-rules.js';
import {
  panelRows, renameTokens, applyBatch, conditionBatch, requestBatchTest, restBatch, pendingQueue, runQueue, runAllQueues,
  historyList, undoLast, combatLog, REFRESH_HOOK
} from './mestre-actions.js';
import { GROUPS, hazard } from '../perigos/perigos-rules.js';
import { triggerHazard, endHazard, activeHazards, setupChase } from '../perigos/perigos-actions.js';
import { setupExtended } from '../perigos/estendido-actions.js';
import { setupComplex } from '../perigos/complexos-actions.js';
import { openStrangeItems } from './itens-actions.js';
import { PLACES } from './lugares-rules.js';
import { currentPlace, setPlace } from './lugares-actions.js';
import { startDungeon } from '../perigos/masmorra-actions.js';
import { PLOTS, drawAdventure } from './aventura-rules.js';
import { BOOK as TABLES_BOOK, TABLES, drawTable } from './tabelas-rules.js';
import { openCards } from '../perigos/cartas-actions.js';
import { counterList, changeCounter, counterSession, openCounter } from '../campanha/campanha-actions.js';
import { openBattle } from '../campanha/batalha-actions.js';
import { openTools } from './ferramentas-actions.js';
import { NAME_TABLES, GENDERS, DIFFICULTIES, rollNames } from './nomes-rules.js';
import { PANEL_FILTERS, BATCH_MODES, filterRows, hpTone, clockText, combatLine } from './mestre-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
export const APP_ID = 't20tk-mestre';

/** Abas da coluna da direita. */
const TABS = [['cena', 'Cena'], ['perigos', 'Perigos'], ['preparacao', 'Preparação']];
const SAVES = [['fort', 'Fortitude'], ['refl', 'Reflexos'], ['vont', 'Vontade']];
const sel = (value, current) => (String(value) === String(current) ? 'selected' : '');
const time = at => { try { return new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

function damageTypes() {
  const types = globalThis.CONFIG?.T20?.damageTypes ?? {};
  return Object.entries(types).map(([key, v]) => [key, game.i18n?.localize?.(typeof v === 'string' ? v : v?.label ?? key) ?? key]);
}

function conditionChoices() {
  return SYSTEM_CONDITIONS.map(id => {
    const s = CONFIG.statusEffects?.find?.(e => e.id === id);
    return s ? [id, game.i18n?.localize?.(s.name ?? s.label ?? id) ?? id] : null;
  }).filter(Boolean).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
}

function skillChoices(rows) {
  const out = new Map(SAVES);
  for (const r of rows) {
    if (r.kind !== 'character') continue;
    const actor = globalThis.fromUuidSync?.(r.actorUuid);
    for (const s of sheetSkills(actor)) if (!out.has(s.key)) out.set(s.key, s.label);
  }
  const [saves, rest] = [[...out].filter(([k]) => SAVES.some(s => s[0] === k)), [...out].filter(([k]) => !SAVES.some(s => s[0] === k))];
  return [...saves, ...rest.sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))];
}

export class MestreApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-mestre-app'],
    tag: 'section',
    window: { title: 'Painel do Mestre', icon: 'fa-solid fa-crown', resizable: true },
    position: { width: 1180, height: 820 },
    actions: {
      t20nav: onNavigate, theme: onTheme,
      filter: MestreApp.#onFilter, openTab: MestreApp.#onTab, selectAll: MestreApp.#onSelectAll, selectNone: MestreApp.#onSelectNone, selectCanvas: MestreApp.#onSelectCanvas,
      openRow: MestreApp.#onOpenRow, batch: single(MestreApp.#onBatch), condition: single(MestreApp.#onCondition), test: single(MestreApp.#onTest),
      endScene: single(MestreApp.#onEndScene), rest: single(MestreApp.#onRest), passDays: single(MestreApp.#onPassDays),
      runQueue: single(MestreApp.#onRunQueue), refuseQueue: single(MestreApp.#onRefuseQueue), runAll: single(MestreApp.#onRunAll),
      hazard: single(MestreApp.#onHazard), endHazard: single(MestreApp.#onEndHazard), chase: single(MestreApp.#onChase), complex: single(MestreApp.#onComplex), dungeon: single(MestreApp.#onDungeon), strangeItems: single(MestreApp.#onStrangeItems), tools: single(MestreApp.#onTools), vectora: single(MestreApp.#onVectora), journey: single(MestreApp.#onJourney), extended: single(MestreApp.#onExtended),
      adventure: MestreApp.#onAdventure, adventureChat: single(MestreApp.#onAdventureChat), cards: single(MestreApp.#onCards), battle: single(MestreApp.#onBattle), counter: single(MestreApp.#onCounter), counterStep: MestreApp.#onCounterStep, counterSession: single(MestreApp.#onCounterSession), table: MestreApp.#onTable, tableChat: single(MestreApp.#onTableChat), names: MestreApp.#onNames, rename: single(MestreApp.#onRename),
      gmTool: (event, target) => game.t20Toolkit[target.dataset.tool].open(),
      undo: single(MestreApp.#onUndo), removeCond: single(MestreApp.#onRemoveCond)
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this._hooks = [];
    this.selected = new Set();
    this.ui = { aba: 'cena', filter: 'todos', valor: '', tipo: '', cond: 'abalado', duracao: '', skill: 'fort', cd: '', secret: false, rollMode: 'publicroll', dias: 1, perigo: 'agulha', metros: 3, perigoCd: '', nomeRaca: 'humano', nomeGenero: '', enredo: '', tabela: 'nome' };
    this.names = [];
    this.adventure = null;
    this.tables = [];
  }

  async _renderHTML() {
    const all = await panelRows();
    const rows = filterRows(all, this.ui.filter);
    const known = new Set(all.map(r => r.uuid));
    for (const u of [...this.selected]) if (!known.has(u)) this.selected.delete(u);
    this._rows = rows;
    const c = clock();
    const queue = pendingQueue();
    const hist = historyList();
    const fight = combatLog();
    const chosen = [...this.selected].length;

    const cond = x => `<button type="button" class="t20tk-ms-cond" data-action="removeCond" data-uuid="${escapeHtml(x.uuid)}" data-id="${escapeHtml(x.id)}" data-tooltip="${escapeHtml(`${x.name} · clique para tirar`)}" aria-label="Tirar ${escapeHtml(x.name)}">${x.img ? `<img src="${escapeHtml(x.img)}" alt="">` : ico('alert')}</button>`;
    const bar = (label, p, tone) => `<span class="t20tk-ms-pool" data-pool="${label}"><small>${label}</small><b>${p.value}${p.temp ? `<em>+${p.temp}</em>` : ''}</b><span class="t20tk-ms-of">/ ${p.max}</span>${tone ? `<span class="t20tk-ms-bar" data-tone="${tone}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${p.max}" aria-valuenow="${Math.max(0, p.value)}"><i style="width:${p.max > 0 ? Math.max(0, Math.min(100, Math.round(p.value / p.max * 100))) : 0}%"></i></span>` : ''}</span>`;
    const rowHTML = r => {
      const tone = hpTone(r.pv.value, r.pv.max);
      const tags = [r.kind === 'character' ? (r.player ? 'PJ' : 'Personagem') : 'NPC', r.inCombat ? 'combate' : '', r.hidden ? 'oculto' : '', r.offScene ? 'fora da cena' : ''].filter(Boolean);
      const img = r.img && !r.img.includes('mystery-man') ? `<img src="${escapeHtml(r.img)}" alt="">` : `<span>${escapeHtml(r.name.charAt(0).toUpperCase())}</span>`;
      return `<li class="t20tk-ms-row${this.selected.has(r.uuid) ? ' is-on' : ''}${tone === 'down' ? ' is-down' : ''}" data-uuid="${escapeHtml(r.uuid)}">
        <label class="t20tk-ms-pick"><input type="checkbox" data-pick="${escapeHtml(r.uuid)}" ${this.selected.has(r.uuid) ? 'checked' : ''} aria-label="Marcar ${escapeHtml(r.name)}"></label>
        <button type="button" class="t20tk-ms-avatar" data-action="openRow" data-uuid="${escapeHtml(r.uuid)}" data-tooltip="Abrir ficha" aria-label="Abrir a ficha de ${escapeHtml(r.name)}">${img}</button>
        <span class="t20tk-ms-who"><b title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</b><small>${tags.map(t => `<span class="t20tk-ms-tag">${escapeHtml(t)}</span>`).join('')}</small></span>
        ${bar('PV', r.pv, tone)}${bar('PM', r.pm, r.pm.max > 0 ? 'pm' : null)}
        <span class="t20tk-ms-def" data-tooltip="Defesa">${ico('shield')}<b>${r.defesa}</b></span>
        <span class="t20tk-ms-conds">${r.conds.length ? r.conds.map(x => cond({ ...x, uuid: r.uuid })).join('') : '<small class="t20tk-ms-none">—</small>'}</span>
      </li>`;
    };

    const filters = Object.entries(PANEL_FILTERS).map(([k, label]) => `<button type="button" class="t20tk-ms-chip" data-action="filter" data-filter="${k}" aria-pressed="${this.ui.filter === k}">${escapeHtml(label)}</button>`).join('');
    const list = rows.length ? `<ol class="t20tk-ms-list">${rows.map(rowHTML).join('')}</ol>`
      : '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhuma criatura aqui. Abra uma cena com tokens ou monte o Grupo.</p></div>';
    const main = `<div class="t20tk-ms-toolbar">
        <span class="t20tk-ms-chips" role="group" aria-label="Filtro">${filters}</span>
        <span class="t20tk-ms-fill"></span>
        <button type="button" class="t20tk-ui-button" data-action="selectCanvas" data-tooltip="Marca os tokens selecionados e os alvos do mapa">${ico('target')}Do mapa</button>
        <button type="button" class="t20tk-ui-button" data-action="selectAll">${ico('checkc')}Todos</button>
        <button type="button" class="t20tk-ui-button" data-action="selectNone">${ico('x')}Nenhum</button>
      </div>${list}`;

    const modeBtn = (k, extra = '') => `<button type="button" class="t20tk-ui-button${extra}" data-action="batch" data-mode="${k}" ${chosen ? '' : 'disabled'}>${escapeHtml(BATCH_MODES[k].label)}</button>`;
    const queueHTML = queue.length ? `<section class="t20tk-ms-sect" data-ms="fila"><h4 class="t20tk-gr-sidehead">${ico('bell')}Pedidos sem mestre (${queue.length})</h4>
        <ol class="t20tk-ms-mini">${queue.map(e => `<li><span><b>${escapeHtml(e.label)}</b><small>${escapeHtml(e.userName)} · ${time(e.at)}</small></span>
          <button type="button" class="t20tk-ui-button" data-action="runQueue" data-user="${e.userId}" data-id="${escapeHtml(e.id)}">${ico('check')}Fazer</button>
          <button type="button" class="t20tk-ui-button" data-action="refuseQueue" data-user="${e.userId}" data-id="${escapeHtml(e.id)}" aria-label="Recusar">${ico('x')}</button></li>`).join('')}</ol>
        <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="runAll">${ico('checkc')}Fazer todos</button></section>` : '';
    const fightHTML = fight && game.combat?.started ? `<section class="t20tk-ms-sect" data-ms="combate"><h4 class="t20tk-gr-sidehead">${ico('swords')}Registro do combate · rodada ${fight.rodadas}</h4>
        ${fight.linhas.length ? `<ol class="t20tk-ms-mini">${fight.linhas.map(r => `<li><span><b>${escapeHtml(r.nome)}</b><small>${escapeHtml(combatLine(r))}</small></span></li>`).join('')}</ol>` : '<p class="t20tk-bz-note">Nada ainda. Dano, curas, PM e quedas aparecem aqui.</p>'}</section>` : '';
    const histHTML = `<section class="t20tk-ms-sect" data-ms="desfazer"><h4 class="t20tk-gr-sidehead">${ico('undo')}Desfazer</h4>
        ${hist.length ? `<ol class="t20tk-ms-mini">${hist.slice(0, 6).map(h => `<li class="${h.done ? 'is-done' : ''}"><span><b>${escapeHtml(h.text || 'mudança')}</b><small>${escapeHtml(h.userName)} · ${time(h.at)}${h.done ? ` · desfeito por ${escapeHtml(h.done)}` : ''}</small></span>
          ${h.done ? '' : `<button type="button" class="t20tk-ui-button" data-action="undo" data-id="${escapeHtml(h.id)}">${ico('undo')}Desfazer</button>`}</li>`).join('')}</ol>` : '<p class="t20tk-bz-note">As mudanças de PV, PM e efeitos desta sessão aparecem aqui.</p>'}</section>`;

    // Pedidos dos jogadores e "Mais ferramentas" ficam em cima das abas; o resto só aparece na aba dele.
    const tools = `<section class="t20tk-ms-sect" data-ms="ferramentas"><button type="button" class="t20tk-ui-button t20tk-ms-tools" data-action="tools" data-tooltip="Clima, viagem, arena, navios, reações, perigos próprios, organizações e outras regras de uso raro">${ico('gear')}Mais ferramentas</button><div class="t20tk-ms-more"><button type="button" class="t20tk-ui-button" data-action="gmTool" data-tool="loja">${ico('store')}Loja</button><button type="button" class="t20tk-ui-button" data-action="gmTool" data-tool="homebrew">${ico('hammer')}Homebrew</button><button type="button" class="t20tk-ui-button" data-action="gmTool" data-tool="regras">${ico('sliders')}Regras da mesa</button></div></section>`;
    const tabs = `<div class="t20tk-ms-tabs" role="group" aria-label="Ferramentas do painel">${TABS.map(([k, label]) => `<button type="button" class="t20tk-ms-chip" data-action="openTab" data-tab="${k}" aria-pressed="${this.ui.aba === k}">${label}</button>`).join('')}</div>`;
    const sceneHTML = () => `
      <section class="t20tk-ms-sect" data-ms="ritmo"><h4 class="t20tk-gr-sidehead">${ico('clock')}Ritmo · ${escapeHtml(clockText(c))}</h4>
        <div class="t20tk-ms-btns">
          <button type="button" class="t20tk-ui-button" data-action="endScene" data-tooltip="Tira os efeitos de cena de todos e zera os usos por cena">${ico('star')}Encerrar cena</button>
          <button type="button" class="t20tk-ui-button" data-action="rest" data-tooltip="Descanso do sistema com os personagens marcados (sem marcados: o grupo)">${ico('moon')}Descanso</button>
        </div>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Dias <input type="number" name="dias" min="1" step="1" value="${escapeHtml(this.ui.dias)}"></label>
          <button type="button" class="t20tk-ui-button" data-action="passDays">${ico('sun')}Passar ${Number(this.ui.dias) === 1 ? 'o dia' : 'os dias'}</button></div>
      </section>
      <section class="t20tk-ms-sect" data-ms="lote"><h4 class="t20tk-gr-sidehead">${ico('heart')}Em lote · ${chosen} marcad${chosen === 1 ? 'o' : 'os'}</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Valor <input type="text" name="valor" value="${escapeHtml(this.ui.valor)}" placeholder="12 ou 2d6+3" inputmode="numeric"></label>
          <label class="t20tk-ms-field">Tipo <select name="tipo"><option value="">Dano comum</option>${damageTypes().map(([k, l]) => `<option value="${escapeHtml(k)}" ${sel(k, this.ui.tipo)}>${escapeHtml(l)}</option>`).join('')}</select></label></div>
        <div class="t20tk-ms-btns">${modeBtn('dano', ' t20tk-ui-button--primary')}${modeBtn('metade')}${modeBtn('dobro')}${modeBtn('cura')}</div>
        <div class="t20tk-ms-btns">${modeBtn('pmMenos')}${modeBtn('pmMais')}</div>
        <p class="t20tk-bz-note">Uma rolagem só para todos. O sistema desconta RD, imunidade e vulnerabilidade do tipo.</p>
      </section>
      <section class="t20tk-ms-sect" data-ms="condicao"><h4 class="t20tk-gr-sidehead">${ico('alert')}Condição</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Condição <select name="cond">${conditionChoices().map(([k, l]) => `<option value="${k}" ${sel(k, this.ui.cond)}>${escapeHtml(l)}</option>`).join('')}</select></label>
          <label class="t20tk-ms-field">Duração <input type="text" name="duracao" value="${escapeHtml(this.ui.duracao)}" placeholder="cena, 1d4 rodadas, 1 dia"></label></div>
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button" data-action="condition" data-acao="aplicar" ${chosen ? '' : 'disabled'}>${ico('plus')}Aplicar</button>
          <button type="button" class="t20tk-ui-button" data-action="condition" data-acao="remover" ${chosen ? '' : 'disabled'}>${ico('minus')}Tirar</button></div>
      </section>
      <section class="t20tk-ms-sect" data-ms="teste"><h4 class="t20tk-gr-sidehead">${ico('dice')}Pedir teste</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Perícia <select name="skill">${skillChoices(all).map(([k, l]) => `<option value="${escapeHtml(k)}" ${sel(k, this.ui.skill)}>${escapeHtml(l)}</option>`).join('')}</select></label>
          <label class="t20tk-ms-field">CD <input type="number" name="cd" min="0" step="1" value="${escapeHtml(this.ui.cd)}" placeholder="—" list="t20tk-ms-cds"></label>
          <datalist id="t20tk-ms-cds">${DIFFICULTIES.map(([cd, label]) => `<option value="${cd}" label="${label}"></option>`).join('')}</datalist></div>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Quem vê <select name="rollMode">${ROLL_MODES.map(m => `<option value="${m.value}" ${sel(m.value, this.ui.rollMode)}>${escapeHtml(m.label)}</option>`).join('')}</select></label>
          <label class="t20tk-bz-check"><input type="checkbox" name="secret" ${this.ui.secret ? 'checked' : ''}> CD secreta</label></div>
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="test" ${chosen ? '' : 'disabled'}>${ico('dice')}Pedir aos marcados</button>
          <button type="button" class="t20tk-ui-button" data-action="extended" ${chosen ? '' : 'disabled'} data-tooltip="Vários sucessos antes de três falhas (JdA p. 222)">${ico('target')}Teste estendido</button></div>
      </section>
      ${fightHTML}${histHTML}`;
    const body = this.ui.aba === 'perigos' ? this.#hazardHTML(all, chosen)
      : this.ui.aba === 'preparacao' ? `${this.#namesHTML(chosen)}${this.#countersHTML()}${this.#adventureHTML()}${this.#tablesHTML()}`
        : sceneHTML();
    const side = `${queueHTML}${tools}${tabs}${body}`;

    const inScene = all.filter(r => !r.offScene).length;
    return toolFrame({
      tool: 'mestre', extra: 't20tk-eng t20tk-mestre', actor: false, eyebrow: 'Mestre', title: 'Painel do Mestre',
      subtitle: 'Todos da cena num lugar só: dano, cura e condições em lote, ritmo da campanha, pedidos dos jogadores e Desfazer.',
      chips: [{ ico: 'map', text: viewedSceneName() }, { ico: 'clock', text: clockText(c) }],
      stats: [{ ico: 'users', label: 'Na cena', value: inScene }, { ico: 'checkc', label: 'Marcados', value: chosen }, { ico: 'bell', label: 'Pedidos', value: queue.length, tone: queue.length ? 'gold' : '' }]
    }, `<div class="t20tk-gr-split"><div class="t20tk-gr-col t20tk-ms-col">${main}</div><aside class="t20tk-gr-side t20tk-ms-side">${side}</aside></div>`);
  }

  /** Armadilhas, ambiente, doenças e perseguição para os marcados. */
  #hazardHTML(all, chosen) {
    const h = hazard(this.ui.perigo) ?? GROUPS[0][1][0];
    const save = h.save ?? (h.track ? { key: h.track.key, cd: h.track.cd } : null);
    const saveName = save ? SAVES.find(([k]) => k === save.key)[1] : '';
    const facts = [
      h.nd ? `ND ${h.nd}` : '', h.check ? `Acrobacia CD ${h.check.cd}` : save ? `${saveName} CD ${save.cd}${h.track?.step ? ` (+${h.track.step} por teste anterior)` : ''}` : 'Sem teste', h.via ?? '', h.per ? `um teste por ${h.per}` : '',
      h.find ? `Investigação CD ${h.find}, Ladinagem CD ${h.disarm}` : '', h.magic ? 'mágica' : ''
    ].filter(Boolean).join(' · ');
    const option = x => `<option value="${x.id}" ${sel(x.id, h.id)}>${escapeHtml(x.label)}${x.nd ? ` (ND ${x.nd})` : ''}</option>`;
    const running = all.flatMap(r => {
      const doc = globalThis.fromUuidSync?.(r.uuid);
      return activeHazards(doc?.documentName === 'Actor' ? doc : doc?.actor).map(x => ({ ...x, uuid: r.uuid, name: r.name }));
    });
    return `<section class="t20tk-ms-sect" data-ms="perigos"><h4 class="t20tk-gr-sidehead">${ico('flame')}Perigos</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Perigo <select name="perigo">${GROUPS.map(([label, list]) => `<optgroup label="${label}">${list.map(option).join('')}</optgroup>`).join('')}</select></label>
          ${h.meters ? `<label class="t20tk-ms-field">Altura (m) <input type="number" name="metros" min="1.5" step="1.5" value="${escapeHtml(this.ui.metros)}"></label>` : ''}
          ${h.askCd ? `<label class="t20tk-ms-field">CD <input type="number" name="perigoCd" min="1" placeholder="${h.save.cd}" value="${escapeHtml(this.ui.perigoCd)}"></label>` : ''}</div>
        <p class="t20tk-bz-note">${escapeHtml([facts, h.note ?? '', h.curse ? `${h.curse.text} Remover: ${h.curse.remove}` : ''].filter(Boolean).join('. '))}</p>
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="hazard" ${chosen ? '' : 'disabled'}>${ico('flame')}Disparar nos marcados</button></div>
        <h5 class="t20tk-ms-sub">Montar uma cena</h5>
        <div class="t20tk-ms-btns is-pairs"><button type="button" class="t20tk-ui-button" data-action="chase" ${chosen > 1 ? '' : 'disabled'} data-tooltip="Monta uma perseguição com os marcados">${ico('target')}Perseguição</button>
          <button type="button" class="t20tk-ui-button" data-action="battle" ${chosen ? '' : 'disabled'} data-tooltip="Exércitos em rodadas de 30 minutos, com os marcados como heróis (Guerra Artoniana p. 370)">${ico('swords')}Batalha</button>
          <button type="button" class="t20tk-ui-button" data-action="complex" ${chosen ? '' : 'disabled'} data-tooltip="Avalanche, naufrágio, briga de taverna, labirinto e outros, por rodadas (JdA p. 319, Deuses de Arton p. 316, Ameaças de Arton p. 363)">${ico('flame')}Perigo complexo</button>
          <button type="button" class="t20tk-ui-button" data-action="journey" data-tooltip="Jornada, perigos em andamento e acampamento numa janela. Com marcados, a viagem já começa com eles (JdA p. 320)">${ico('map')}Viagem e perigos</button></div>
        <h5 class="t20tk-ms-sub">Sortear</h5>
        <div class="t20tk-ms-btns is-pairs"><button type="button" class="t20tk-ui-button" data-action="dungeon" ${chosen ? '' : 'disabled'} data-tooltip="Dado de encontro, barulho, segmentos de tempo e noite de sono (Heróis de Arton p. 310)">${ico('map')}Masmorra</button>
          <button type="button" class="t20tk-ui-button" data-action="cards" data-tooltip="Corredores e câmaras sorteados com cartas, e o Oráculo dos Deuses (Dragão Brasil 224 e 225)">${ico('map')}Masmorra de cartas</button>
          <button type="button" class="t20tk-ui-button" data-action="strangeItems" data-tooltip="Sorteia um item inteligente ou amaldiçoa um item dos marcados (Heróis de Arton p. 269 e 271)">${ico('star')}Itens estranhos</button></div>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field" data-tooltip="Atlas de Arton: o lugar vale para magias e descanso nesta cena">Lugar da cena <select name="lugar"><option value="">Comum</option>${Object.entries(PLACES).map(([k, x]) => `<option value="${k}" ${sel(k, currentPlace())}>${escapeHtml(x.label)}</option>`).join('')}</select></label>${currentPlace() === 'vectora' ? `<button type="button" class="t20tk-ui-button" data-action="vectora" data-tooltip="Encontro do dia, incursões, torneio e audiência (Uma Visita a Vectora)">${ico('map')}Visita a Vectora</button>` : ''}</div>
        ${currentPlace() ? `<p class="t20tk-bz-note">${escapeHtml(PLACES[currentPlace()].text)}</p>` : ''}
        ${running.length ? `<ol class="t20tk-ms-mini">${running.map(x => `<li><span><b>${escapeHtml(x.name)}</b><small>${escapeHtml(x.text)}</small></span>
          <button type="button" class="t20tk-ui-button" data-action="endHazard" data-uuid="${escapeHtml(x.uuid)}" data-id="${x.id}" data-tooltip="Acabou: tira o andamento e as condições dele">${ico('check')}Encerrar</button></li>`).join('')}</ol>` : ''}
      </section>`;
  }

  /** Nomes por raça para NPCs improvisados. */
  #namesHTML(chosen) {
    const races = Object.entries(NAME_TABLES).map(([k, t]) => `<option value="${k}" ${sel(k, this.ui.nomeRaca)}>${escapeHtml(t.label)}</option>`).join('');
    const genders = Object.entries(GENDERS).map(([k, l]) => `<option value="${k}" ${sel(k, this.ui.nomeGenero)}>${escapeHtml(l)}</option>`).join('');
    return `<section class="t20tk-ms-sect" data-ms="nomes"><h4 class="t20tk-gr-sidehead">${ico('dice')}Nomes</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Raça <select name="nomeRaca">${races}</select></label>
          <label class="t20tk-ms-field">Gênero <select name="nomeGenero">${genders}</select></label></div>
        ${this.names.length ? `<p class="t20tk-bz-meta">${this.names.map(escapeHtml).join(', ')}</p>` : ''}
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button" data-action="names">${ico('dice')}Sortear</button>
          <button type="button" class="t20tk-ui-button" data-action="rename" ${chosen ? '' : 'disabled'} data-tooltip="Cada token de NPC marcado recebe um nome sorteado">${ico('check')}Dar aos marcados</button></div>
      </section>`;
  }

  /** Enredo e cartas sorteadas (Baralho de Aventuras). */
  #adventureHTML() {
    const a = this.adventure;
    return `<section class="t20tk-ms-sect" data-ms="aventura"><h4 class="t20tk-gr-sidehead">${ico('book2')}Aventura</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field">Enredo <select name="enredo"><option value="">Sortear</option>${Object.entries(PLOTS).map(([k, p]) => `<option value="${k}" ${sel(k, this.ui.enredo)}>${escapeHtml(p.label)}</option>`).join('')}</select></label></div>
        ${a ? `<p class="t20tk-bz-meta"><b>${escapeHtml(a.label)}.</b> ${escapeHtml([a.text, a.note].filter(Boolean).join(' '))}</p>
        <ol class="t20tk-ms-mini">${a.cards.map(c => `<li><span><b>${escapeHtml(c.card)}</b><small>${escapeHtml(`${c.typeLabel} · ${c.role}`)}</small></span></li>`).join('')}</ol>` : ''}
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button" data-action="adventure">${ico('dice')}Sortear</button>
          <button type="button" class="t20tk-ui-button" data-action="adventureChat" ${a ? '' : 'disabled'} data-tooltip="Só o mestre vê">${ico('check')}Mandar ao chat</button></div>
      </section>`;
  }

  /** Contadores da aventura (modelo: Lei & Ordem, de Fim dos Tempos). */
  #countersHTML() {
    const list = counterList();
    const step = (c, n) => `<button type="button" class="t20tk-ui-button" data-action="counterStep" data-id="${escapeHtml(c.id)}" data-step="${n}" aria-label="${escapeHtml(c.nome)}: ${n > 0 ? 'mais' : 'menos'} 1">${ico(n > 0 ? 'plus' : 'minus')}</button>`;
    return `<section class="t20tk-ms-sect" data-ms="contadores"><h4 class="t20tk-gr-sidehead">${ico('clock')}Contadores</h4>
        ${list.length ? `<ol class="t20tk-ms-mini">${list.map(c => `<li><span><b>${escapeHtml(c.nome)}: ${c.valor}</b><small>${escapeHtml([c.publico ? '' : 'secreto', c.sessao ? `${c.sessao > 0 ? '+' : '−'}${Math.abs(c.sessao)} por sessão` : '', c.nota].filter(Boolean).join(' · '))}</small></span>
          <span>${step(c, -1)}${step(c, 1)}<button type="button" class="t20tk-ui-button" data-action="counter" data-id="${escapeHtml(c.id)}">Editar…</button></span></li>`).join('')}</ol>` : ''}
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button" data-action="counter" data-tooltip="Um valor que sobe e desce ao longo da aventura, como Lei &amp; Ordem (Fim dos Tempos, Arco 2 p. 74)">${ico('plus')}Contador novo</button>
          ${list.some(c => c.sessao) ? `<button type="button" class="t20tk-ui-button" data-action="counterSession">${ico('clock')}Sessão nova</button>` : ''}</div>
      </section>`;
  }

  /** Tabelas para improvisar (Dragão Brasil 218): os últimos sorteios ficam na lista. */
  #tablesHTML() {
    return `<section class="t20tk-ms-sect" data-ms="tabelas"><h4 class="t20tk-gr-sidehead">${ico('dice')}Improviso</h4>
        <div class="t20tk-ms-btns"><label class="t20tk-ms-field" data-tooltip="${TABLES_BOOK}, Heróis de Arton p. 98–100 e Deuses de Arton p. 309 e 312">Tabela <select name="tabela"><option value="nome">Nome de taverna</option>${Object.entries(TABLES).map(([k, t]) => `<option value="${k}" ${sel(k, this.ui.tabela)}>${escapeHtml(t.label)}</option>`).join('')}</select></label></div>
        ${this.tables.length ? `<ol class="t20tk-ms-mini">${this.tables.map(t => `<li><span><b>${escapeHtml(t.label)}</b><small>${escapeHtml(t.text)}</small></span></li>`).join('')}</ol>` : ''}
        <div class="t20tk-ms-btns"><button type="button" class="t20tk-ui-button" data-action="table">${ico('dice')}Sortear</button>
          <button type="button" class="t20tk-ui-button" data-action="tableChat" ${this.tables.length ? '' : 'disabled'} data-tooltip="Só o mestre vê">${ico('check')}Mandar ao chat</button></div>
      </section>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender() {
    const el = this.element;
    for (const box of el.querySelectorAll('[data-pick]')) {
      box.addEventListener('change', () => {
        if (box.checked) this.selected.add(box.dataset.pick); else this.selected.delete(box.dataset.pick);
        this.render();
      });
    }
    for (const input of el.querySelectorAll('.t20tk-ms-side [name]')) {
      const save = () => { this.ui[input.name] = input.type === 'checkbox' ? input.checked : input.value; };
      input.addEventListener('input', save);
      if (input.name === 'lugar') { input.addEventListener('change', () => setPlace(input.value).then(() => this.render()).catch(error => ui.notifications.error(error.message))); continue; }
      input.addEventListener('change', () => { save(); if (['dias', 'perigo'].includes(input.name)) this.render(); });
    }
  }

  _onFirstRender() {
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => { timer = null; if (this.rendered) this.render(); }, 200); };
    for (const hook of [REFRESH_HOOK, 'updateActor', 'updateActorDelta', 'createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect', 'createToken', 'deleteToken', 'updateToken', 'createCombatant', 'deleteCombatant', 'updateCombat', 'deleteCombat', 'canvasReady', 'updateWorldTime']) {
      this._hooks.push([hook, Hooks.on(hook, soon)]);
    }
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks ?? []) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  async #run(fn, ok = null) {
    try {
      const r = await fn();
      if (ok) ui.notifications.info(typeof ok === 'function' ? ok(r) : ok);
      return r;
    } catch (error) { ui.notifications.warn(error.message); return null; }
    finally { if (this.rendered) this.render(); }
  }

  static #onFilter(_e, target) { this.ui.filter = target.dataset.filter; this.render(); }
  static #onTab(_e, target) { this.ui.aba = target.dataset.tab; this.render(); }
  static #onSelectAll() { for (const r of this._rows ?? []) this.selected.add(r.uuid); this.render(); }
  static #onSelectNone() { this.selected.clear(); this.render(); }
  static #onSelectCanvas() {
    const docs = [...(canvas?.tokens?.controlled ?? []), ...(game.user?.targets ?? [])].map(t => t.document?.uuid).filter(Boolean);
    const known = new Map((this._rows ?? []).map(r => [r.uuid, r]));
    // Ficha ligada aparece uma vez, pelo primeiro token: casa pela ficha também.
    for (const uuid of docs) {
      if (known.has(uuid)) { this.selected.add(uuid); continue; }
      const actor = globalThis.fromUuidSync?.(uuid)?.actor;
      const row = (this._rows ?? []).find(r => r.actorUuid === actor?.uuid);
      if (row) this.selected.add(row.uuid);
    }
    if (!docs.length) ui.notifications.info('Selecione tokens ou marque alvos no mapa.');
    this.render();
  }
  static async #onOpenRow(_e, target) {
    const doc = await fromUuid(target.dataset.uuid);
    (doc?.actor ?? doc)?.sheet?.render(true);
  }
  static #onBatch(_e, target) {
    const modo = target.dataset.mode;
    return this.#run(() => applyBatch([...this.selected], { modo, valor: this.ui.valor, tipo: this.ui.tipo }),
      r => `${BATCH_MODES[modo].label}: ${r.total} em ${r.count} criatura${r.count === 1 ? '' : 's'}.`);
  }
  static #onCondition(_e, target) {
    return this.#run(() => conditionBatch([...this.selected], this.ui.cond, { acao: target.dataset.acao, duracao: this.ui.duracao }),
      n => `${target.dataset.acao === 'remover' ? 'Tirada de' : 'Aplicada em'} ${n} criatura${n === 1 ? '' : 's'}.`);
  }
  static #onRemoveCond(_e, target) {
    return this.#run(() => conditionBatch([target.dataset.uuid], target.dataset.id, { acao: 'remover' }));
  }
  static #onTest() {
    return this.#run(() => requestBatchTest([...this.selected], { skill: this.ui.skill, cd: this.ui.cd, secret: this.ui.secret, rollMode: this.ui.rollMode }),
      r => `Teste pedido a ${r.count}${r.skipped ? ` (${r.skipped} NPC sem ficha própria ficou de fora)` : ''}.`);
  }
  static #onHazard() {
    return this.#run(() => triggerHazard([...this.selected], this.ui.perigo, { metros: this.ui.metros, cd: hazard(this.ui.perigo)?.askCd ? Number(this.ui.perigoCd) || 0 : 0 }),
      r => `${hazard(this.ui.perigo).label}: ${r.count} atingido${r.count === 1 ? '' : 's'}.${r.skipped.length ? ` De fora: ${r.skipped.join(', ')}.` : ''}`);
  }
  static #onEndHazard(_e, target) { return this.#run(() => endHazard([target.dataset.uuid], target.dataset.id)); }
  static #onNames() { this.names = rollNames(this.ui.nomeRaca, { gender: this.ui.nomeGenero, count: 5 }); this.render(); }
  static #onRename() {
    return this.#run(() => renameTokens([...this.selected], { raca: this.ui.nomeRaca, genero: this.ui.nomeGenero }),
      r => (r.length ? r.map(x => `${x.antes}: ${x.nome}`).join(' · ') : 'Nenhum token de NPC entre os marcados.'));
  }
  static #onExtended() { return this.#run(() => setupExtended([...this.selected])); }
  static #onAdventure() { this.adventure = drawAdventure(this.ui.enredo); this.render(); }
  static #onBattle() { return this.#run(() => openBattle([...this.selected])); }
  static #onCounter(_e, target) { return this.#run(() => openCounter(target.dataset.id ?? '')); }
  static #onCounterStep(_e, target) { return this.#run(() => changeCounter(target.dataset.id, Number(target.dataset.step))); }
  static #onCounterSession() { return this.#run(() => counterSession()); }
  static #onCards() { return this.#run(() => openCards([...this.selected])); }
  static #onTable() { this.tables = [drawTable(this.ui.tabela || 'nome'), ...this.tables].slice(0, 5); this.render(); }
  static #onTableChat() { return this.#run(() => postCard(null, { whisper: 'gm', tool: 'mestre', title: 'Improviso', items: this.tables.map(t => ({ name: t.label, note: t.text })), note: [...new Set(this.tables.map(t => t.book ?? TABLES_BOOK))].join('; ') })); }
  static #onAdventureChat() {
    const a = this.adventure;
    return a ? this.#run(() => postCard(null, { whisper: 'gm', tool: 'mestre', title: `Aventura: ${a.label}`, items: a.cards.map(c => ({ name: c.card, note: `${c.typeLabel} · ${c.role}` })), note: [a.text, a.note].filter(Boolean).join(' ') })) : null;
  }
  static #onComplex() { return this.#run(() => setupComplex([...this.selected])); }
  static #onStrangeItems() { return this.#run(() => openStrangeItems([...this.selected])); }
  static #onVectora() { return this.#run(async () => (await import('./vectora-actions.js')).openVectora([...this.selected])); }
  static #onTools() { return this.#run(() => openTools([...this.selected])); }
  static #onDungeon() { return this.#run(() => startDungeon([...this.selected])); }
  static #onJourney() { return this.#run(async () => (await import('../viagem/viagem-app.js')).openViagem({ uuids: [...this.selected] })); }
  static #onChase() { return this.#run(() => setupChase([...this.selected])); }
  static #onEndScene() { return this.#run(() => endScene(), 'Cena encerrada.'); }
  static #onRest() { return this.#run(() => restBatch([...this.selected])); }
  static #onPassDays() {
    const n = Math.max(1, Math.floor(Number(this.ui.dias) || 1));
    return this.#run(() => passDays(n), `${n} dia${n === 1 ? '' : 's'} passado${n === 1 ? '' : 's'}.`);
  }
  static #onRunQueue(_e, target) { return this.#run(() => runQueue(target.dataset.user, [target.dataset.id])); }
  static #onRefuseQueue(_e, target) { return this.#run(() => runQueue(target.dataset.user, [target.dataset.id], { recusar: true })); }
  static #onRunAll() { return this.#run(() => runAllQueues(), n => `${n} pedido${n === 1 ? '' : 's'} feito${n === 1 ? '' : 's'}.`); }
  static #onUndo(_e, target) { return this.#run(() => undoLast(target.dataset.id), r => `Desfeito: ${r.text || 'mudança'}.`); }
}

function viewedSceneName() {
  return (globalThis.canvas?.scene ?? game.scenes?.viewed)?.name ?? 'sem cena';
}

export async function openMestre({ actor = null } = {}) {
  if (!game.user?.isGM) throw new Error('T20 Toolkit: o Painel do Mestre é só do mestre.');
  const existing = foundry.applications.instances.get(APP_ID);
  if (existing) { existing.render(); return reopen(existing); }
  const app = new MestreApp({ actor, ...hosted() });
  await present(app);
  return app;
}
