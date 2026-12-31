/**
 * Grupo — janela do Toolkit.
 * Membros (cartões com retrato, PV, PM, Defesa e as melhores perícias), Perícias (o melhor do grupo em cada uma),
 * Estoque (moedas e itens em comum) e Tesouro (Tabela 8-1 por ND, entregue no estoque ou numa ficha).
 */
import { ROLES, GOALS } from './papeis-rules.js';
import { signed as sign } from '../core/util.js';
import { roleOf, goalOf, chooseRole, openGoal } from './papeis-actions.js';
import { bondsOf, heroOf, openBonds, openHero, openReputation, reputationList, startSession } from '../dragao/opcionais-actions.js';
import { indoleOf, indoleSession, openIndole, rewardRoleplay } from '../dragao/indole-actions.js';
import { INDOLES, maxIndole } from '../dragao/indole-rules.js';
import { basePoolNow, drawBasePM, leaderId, openLeader } from '../campanha/campanha-actions.js';
import { intensity, maxHeroPoints, reputationTier, MOTIVATIONS } from '../dragao/opcionais-rules.js';
import { getTableRules } from '../core/table-rules.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { actorLevel, escapeHtml, fold } from '../core/t20.js';
import { searchWords, matchesWords } from '../core/search.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { selectBox, settingRow, textBox } from '../ui/ajustes.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { toolkitDialog } from '../ui/dialog.js';
import { sectionHead, plural } from '../ui/components.js';
import { formatTC, formatCoins, coinsOf, totalTC, toTC } from '../core/wallet.js';
import { PHYSICAL_TYPES } from '../loja/loja-rules.js';
import { NDS, KINDS, TESOURO_POR_CENA, treasureTotals } from './tesouro-rules.js';
import { AXES, bondGraph } from './lacos-rules.js';
import { ROLL_MODES } from './teste-rules.js';
import { VITALS_MODES, vitalsView, normalizeVitals } from './entrega-rules.js';
import { getBooks, setBooks, availableBooks } from './tesouro-livros.js';
import { TreasureSteps } from './tesouro-passo.js';
import { groupFolder } from './pasta.js';
import {
  getGroup, setGroup, groupMembers, getStash, createStash, addMember, removeMember, playerCharacters, isMember,
  memberCard, skillTable, actorBonds, saveBond, groupLevel, stash, splitCoins, requestSplit, rollTreasure, postTreasure, deliverTreasure, entryLabel,
  transfer, restGroup, groupSkills, requestTest
} from './grupo-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['membros', 'Membros', 'users'], ['pericias', 'Perícias', 'target'], ['estoque', 'Estoque', 'backpack'], ['lacos', 'Laços', 'link'], ['tesouro', 'Tesouro', 'coins']];
/** Herói de cada aba (Figma); Membros usa o nome do grupo. */
const HEROES = {
  pericias: { title: 'Perícias do grupo', subtitle: 'Quem tem o melhor bônus em cada perícia, para escolher quem rola.' },
  estoque: { title: 'Estoque do grupo', subtitle: 'Itens e dinheiro em comum; quem pega fica registrado.' },
  lacos: { title: 'Laços', subtitle: 'Relações entre os membros, com o que cada um sente pelo outro.' },
  tesouro: { title: 'Tesouro', subtitle: 'Role o tesouro pelo ND (Tabela 8-1) e reparta entre o grupo.' }
};
/** Ícone da perícia pelo atributo-chave (Figma: halter, pena, livro, olho, coroa). */
const ABL_ICO = { for: 'str', con: 'str', des: 'dex', int: 'int', sab: 'eye', car: 'crown' };
/** Ícone de cada sentimento (Figma): estrela e menos, escudo e alerta, coração e caveira. */
const FEEL_ICO = { respeito: { pos: 'star', neg: 'minus' }, confianca: { pos: 'shield', neg: 'alert' }, afeto: { pos: 'heart', neg: 'skull' } };
const SKILL_FILTERS = [['todas', 'Todas'], ['treinadas', 'Só treinadas'], ['oficios', 'Ofícios']];
const joinNames = n => (n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] ?? '');
const isOficio = r => /^of[ií]cio/i.test(r.label);

const stashItems = s => [...(s?.items ?? [])].filter(i => PHYSICAL_TYPES.includes(i.type));

/** Condições do personagem (efeitos de status ativos), com nome e ícone do Foundry. */
function conditionsOf(actor) {
  const list = globalThis.CONFIG?.statusEffects ?? [];
  return [...(actor?.statuses ?? [])].map(id => {
    const s = list.find(e => e.id === id);
    const name = s?.name ? (game.i18n?.localize?.(s.name) ?? s.name) : id;
    return { id, name, img: s?.img ?? s?.icon ?? '' };
  });
}

/** Linha de valor do retrato (PV 38 /52). */
const statRow = (label, kind, value, max = null) => `<span class="t20tk-gr-val" data-kind="${kind}"><small>${label}</small><b>${escapeHtml(String(value))}</b>${max != null ? `<i>/${escapeHtml(String(max))}</i>` : ''}</span>`;

/**
 * Retrato do Figma (Grupo › Membros): arte à esquerda e, ao lado, nome, selo raça · classe, valores, barra de PV e
 * condições. Três por linha, para o grupo caber sem rolar.
 */
function portraitHTML(actor, c, { self = false, mode = 'all', gm = false } = {}) {
  const full = gm || c.owner;
  const pv = vitalsView('PV', c.pv, mode, full), pm = vitalsView('PM', c.pm, mode, full);
  // Caído e a barra só com o que a mesa deixa ver: sem PV visível, nada denuncia o PV do colega.
  const fallen = pv.show !== 'none' && c.pv.max > 0 && c.pv.value <= 0;
  const pct = pv.show === 'full' ? (c.pv.max > 0 ? c.pv.value / c.pv.max : 1) : (pv.pct ?? 100) / 100;
  const tone = pct <= 0.25 ? 'error' : pct <= 0.5 ? 'warning' : 'ok';
  const badge = [c.race, c.classes].filter(Boolean).join(' · ') || 'sem classe';
  const rows = [
    pv.show === 'full' ? statRow('PV', 'pv', c.pv.value, c.pv.max) : pv.show === 'word' ? statRow('PV', 'pv', pv.text) : '',
    pm.show === 'full' ? statRow('PM', 'pm', c.pm.value, c.pm.max) : pm.show === 'word' ? statRow('PM', 'pm', pm.text) : '',
    statRow('DEF', 'def', c.defesa),
    full ? statRow('T$', 'money', formatTC(c.money).replace(/^T\$\s*/, '')) : ''
  ].join('');
  const conds = conditionsOf(actor);
  const shown = conds.slice(0, 4);
  const more = conds.length - shown.length;
  const condHTML = conds.length
    ? `${shown.map(x => `<span class="t20tk-gr-cond" data-tooltip="${escapeHtml(x.name)}" aria-label="${escapeHtml(x.name)}">${x.img ? `<img src="${escapeHtml(x.img)}" alt="">` : ico('alert')}</span>`).join('')}${more > 0 ? `<span class="t20tk-gr-cond is-more" data-tooltip="${escapeHtml(conds.slice(4).map(x => x.name).join(', '))}">+${more}</span>` : ''}`
    : '<small class="t20tk-gr-nocond">sem condições</small>';
  const showBar = pv.show === 'full' || pv.show === 'bar';
  const label = `${c.name}, ${badge}${pv.show === 'full' ? `, PV ${c.pv.value} de ${c.pv.max}` : pv.show === 'word' ? `, ${pv.text}` : ''}`;
  const img = c.img && !c.img.includes('mystery-man')
    ? `<img class="t20tk-gr-art" src="${escapeHtml(c.img)}" alt="">`
    : `<span class="t20tk-gr-art t20tk-gr-initial" aria-hidden="true">${escapeHtml((c.name || '?').trim().charAt(0).toUpperCase())}</span>`;
  return `<article class="t20tk-gr-card t20tk-gr-portrait-card${self ? ' is-self' : ''}${fallen ? ' is-fallen' : ''}" data-id="${c.id}">
    <button type="button" class="t20tk-gr-portrait" data-action="openActor" data-id="${c.id}" aria-label="${escapeHtml(label)}" title="Abrir ficha · Shift+clique seleciona o token">${img}</button>
    <header class="t20tk-gr-head"><h3 title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</h3><span class="t20tk-gr-badge" title="${escapeHtml(badge)}">${escapeHtml(badge)}</span></header>
    ${self ? `<span class="t20tk-gr-you">${ico('user')}VOCÊ</span>` : fallen ? '<span class="t20tk-gr-you is-fallen">CAÍDO</span>' : ''}
    <div class="t20tk-gr-vals">${rows}</div>
    ${showBar ? `<span class="t20tk-gr-hp" role="meter" aria-label="PV" aria-valuemin="0" ${pv.show === 'full' ? `aria-valuemax="${c.pv.max}" aria-valuenow="${Math.max(0, c.pv.value)}"` : `aria-valuemax="100" aria-valuenow="${Math.max(0, Math.min(100, Math.round(pct * 100)))}" aria-valuetext="${Math.max(0, Math.min(100, Math.round(pct * 100)))}%"`} data-tone="${tone}"><i style="width:${Math.max(0, Math.min(100, Math.round(pct * 100)))}%"></i></span>` : ''}
    <div class="t20tk-gr-conds">${condHTML}</div>
    ${gm ? `<button type="button" class="t20tk-gr-remove" data-action="removeMember" data-id="${c.id}" data-tooltip="Tirar do grupo" aria-label="Tirar ${escapeHtml(c.name)} do grupo">${ico('x')}</button>` : ''}
  </article>`;
}

export class GrupoApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: 't20tk-grupo',
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-grupo-app'],
    tag: 'section',
    window: { title: 'Grupo', icon: 'fa-solid fa-people-group', resizable: true },
    position: { width: 980, height: 780 },
    actions: {
      view: GrupoApp.#onView,
      addPlayers: GrupoApp.#onAddPlayers,
      removeMember: GrupoApp.#onRemoveMember,
      createStash: single(GrupoApp.#onCreateStash),
      openActor: GrupoApp.#onOpenActor,
      refresh: GrupoApp.#onRefresh,
      skillFilter: GrupoApp.#onSkillFilter,
      stashFilter: GrupoApp.#onStashFilter,
      pickBond: GrupoApp.#onPickBond,
      bondZoom: GrupoApp.#onBondZoom,
      bondNpcs: GrupoApp.#onBondNpcs,
      editBond: single(GrupoApp.#onEditBond),
      removeBond: single(GrupoApp.#onRemoveBond),
      newBond: single(GrupoApp.#onNewBond),
      skillSort: GrupoApp.#onSkillSort,
      rowTest: single(GrupoApp.#onRowTest),
      coins: single(GrupoApp.#onCoins),
      split: single(GrupoApp.#onSplit),
      store: single(GrupoApp.#onStore),
      take: single(GrupoApp.#onTake),
      rollTreasure: single(GrupoApp.#onRollTreasure),
      pickChoice: GrupoApp.#onPickChoice,
      rollStep: GrupoApp.#onRollStep,
      cancelSteps: GrupoApp.#onCancelSteps,
      deliver: single(GrupoApp.#onDeliver),
      rest: single(GrupoApp.#onRest),
      requestTest: single(GrupoApp.#onRequestTest),
      give: single(GrupoApp.#onGive),
      giveCoins: single(GrupoApp.#onGiveCoins),
      t20nav: onNavigate,
      theme: onTheme,
      role: GrupoApp.#onRole,
      goal: GrupoApp.#onGoal,
      hero: GrupoApp.#onHero,
      dbBonds: GrupoApp.#onDbBonds,
      heroSession: single(GrupoApp.#onHeroSession),
      reputation: GrupoApp.#onReputation,
      leader: GrupoApp.#onLeader,
      basePM: GrupoApp.#onBasePM,
      indole: GrupoApp.#onIndole,
      indoleSession: single(GrupoApp.#onIndoleSession),
      roleplay: GrupoApp.#onRoleplay,
      openSheet: GrupoApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super(options);
    this.actor = actor;
    this.ui = { view: view ?? 'membros', coins: 0, nd: '1', kind: 'padrao', count: 1, testSkill: '', testCd: '', testWho: null, testSecret: false, testMode: 'publicroll', giveTo: '', stepMode: 'auto', stepUser: '' };
    this.steps = null;
    this.treasure = null;
    this.delivered = null;
    this._hooks = [];
  }

  get title() { return `Grupo — ${getGroup().name}`; }

  /* ---------- render ---------- */

  async _renderHTML() {
    const group = getGroup();
    const members = groupMembers(group);
    const vitalsLabel = VITALS_MODES.find(m => m.value === group.vitals)?.label ?? '';
    const out = this.ui.view === 'pericias' ? this.#renderSkills(members)
      : this.ui.view === 'estoque' ? this.#renderStash(group, members)
        : this.ui.view === 'tesouro' ? this.#renderTreasure(members)
          : this.ui.view === 'lacos' ? this.#renderBonds(members)
          : this.#renderMembers(group, members);
    const right = this.ui.view === 'pericias' ? this.#skillTools()
      : typeof out === 'object' ? out.chips ?? ''
        : vitalsLabel ? `<span class="t20tk-gr-chip" title="O mestre muda isto em Configurar grupo">${ico('eye')}PV e PM dos colegas: ${escapeHtml(vitalsLabel.toLowerCase())}</span>` : '';
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${VIEWS.map(([id, label, icon]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}" aria-selected="${this.ui.view === id}">${ico(icon)}${label}${id === 'membros' ? ` <span class="t20tk-count">${members.length}</span>` : ''}</button>`).join('')}</div>
      <span class="t20tk-gr-tabsfill"></span>${right}</div>`;
    // Viagem e Diário ficam na segunda linha do cabeçalho, com quem age (Figma): a linha das abas cabe inteira.
    const buttons = `<button type="button" class="t20tk-place-btn" data-action="t20nav" data-tool="viagem">${ico('map')}Viagem e perigos</button><button type="button" class="t20tk-place-btn" data-action="t20nav" data-tool="diario">${ico('pencil')}Diário da campanha</button>`;
    // Abas com painel à direita (Figma: 330 de largura, do topo ao rodapé): as abas ficam na coluna do conteúdo.
    const content = typeof out === 'object'
      ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${tabs}${out.main}</div><aside class="t20tk-gr-side">${out.side}</aside></div>`
      : `${tabs}${out}`;
    // Herói do Figma: etiquetas (membros e mestre) e números (caixa comum, estoque, PV somados).
    const s = getStash(group);
    const gmUser = [...(game.users ?? [])].find(u => u.isGM && u.active) ?? [...(game.users ?? [])].find(u => u.isGM);
    const seeAll = !!game.user?.isGM || normalizeVitals(group.vitals) === 'all';
    const pv = members.reduce((acc, m) => { const p = m.system?.attributes?.pv ?? {}; acc.v += Number(p.value) || 0; acc.m += Number(p.max) || 0; return acc; }, { v: 0, m: 0 });
    const stats = s ? [{ ico: 'coins', label: 'Comum', value: formatTC(totalTC(coinsOf(s))), tone: 'gold' }, { ico: 'package', label: 'Estoque', value: stashItems(s).length }] : [];
    if (members.length && seeAll) stats.push({ ico: 'heart', label: 'PV do grupo', value: `${pv.v}/${pv.m}` });
    const hero = HEROES[this.ui.view] ?? { title: group.name, subtitle: 'Cartões dos personagens, o melhor do grupo em cada perícia, estoque comum e tesouro.' };
    const heroStats = this.ui.view === 'pericias'
      ? [{ ico: 'users', label: 'Membros', value: members.length }, { ico: 'target', label: 'Perícias', value: members.length ? skillTable(members).length : 0 }]
      : typeof out === 'object' && out.stats ? out.stats
      : this.ui.view === 'estoque' && s
        ? [{ ico: 'backpack', label: 'Itens', value: stashItems(s).length }, { ico: 'coins', label: 'Caixa', value: formatTC(totalTC(coinsOf(s))), tone: 'gold' }]
        : stats;
    return toolFrame({
      tool: 'grupo', extra: 't20tk-eng t20tk-grupo', actor: this.actor, who: this.actor && !isMember(this.actor, group) ? 'fora do grupo' : '',
      eyebrow: 'Grupo', title: hero.title,
      subtitle: hero.subtitle,
      stats: heroStats, buttons,
      chips: HEROES[this.ui.view] ? [] : [{ ico: 'users', text: `${members.length} ${members.length === 1 ? 'personagem' : 'personagens'}` }, gmUser ? { ico: 'crown', text: `Mestre: ${gmUser.name}` } : null].filter(Boolean)
    }, content);
  }

  #folderOptions() {
    const now = groupFolder()?.id ?? '';
    const list = game.folders.filter(f => f.type === 'Actor').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return [['', 'Nenhuma'], ...list.map(f => [f.id, f.name]), ...(now ? [] : [['nova', 'Criar uma pasta nova']])]
      .map(([id, name]) => `<option value="${id}" ${id === now ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('');
  }

  #renderMembers(group, members) {
    const gm = !!game.user?.isGM;
    const gmBar = gm ? `<details class="t20tk-gr-config"${members.length ? '' : ' open'}><summary>${ico('gear')}Configurar grupo e ações do mestre</summary><section class="t20tk-fab-section t20tk-gr-gm" data-grupo-settings>
      <div class="t20tk-aj-list">
        ${settingRow({ icon: 'users', label: 'Nome do grupo', control: textBox({ name: 'name', value: group.name, label: 'Nome do grupo' }) })}
        ${settingRow({ icon: 'heart', label: 'O que cada um vê dos colegas', help: 'PV e PM nas fichas dos outros. Da própria ficha, o jogador vê tudo.', control: selectBox({ name: 'vitals', label: 'PV e PM dos colegas', value: group.vitals, options: VITALS_MODES.map(m => [m.value, m.label]) }) })}
        ${settingRow({ icon: 'handshake', label: 'Entregar itens a outro jogador', help: 'Com aceite, nada sai da ficha até quem recebe clicar em Aceitar no chat.', control: selectBox({ name: 'confirmGive', label: 'Entrega entre jogadores', value: String(!!group.confirmGive), options: [['false', 'Vai direto'], ['true', 'Quem recebe aceita']] }) })}
        ${settingRow({ icon: 'package', label: 'Pasta do grupo na aba Atores', help: 'Quem está na pasta é membro: arraste para dentro ou para fora. Ao escolher, quem já está no grupo e o estoque vão para ela.', control: `<select name="folder" aria-label="Pasta do grupo na aba Atores">${this.#folderOptions()}</select>` })}
      </div>
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button${members.length ? '' : ' t20tk-ui-button--primary'}" data-action="addPlayers"><i class="fa-solid fa-user-plus" inert></i> Adicionar os personagens dos jogadores</button>
        ${getStash(group) ? '' : '<button type="button" class="t20tk-ui-button" data-action="createStash"><i class="fa-solid fa-box-archive" inert></i> Criar estoque</button>'}
      </div>
      <div class="t20tk-loja-drop" data-grupo-drop><i class="fa-solid fa-arrow-down" inert></i> Arraste personagens para cá</div>
    </section>${members.length ? this.#renderGmTools(members) : ''}</details>` : '';
    // Os lugares do grupo abrem daqui, cada um na janela dele.
    if (!members.length) return `<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">${gm ? 'Nenhum personagem no grupo. Adicione os personagens dos jogadores ou arraste fichas.' : 'O mestre ainda não montou o grupo.'}</p></div>${gmBar}`;
    const cards = members.map(m => portraitHTML(m, memberCard(m), { self: this.actor?.id === m.id, mode: group.vitals, gm }));
    const level = groupLevel(members);
    const s = getStash(group);
    const foot = `<footer class="t20tk-gr-foot">
      <span class="t20tk-gr-foot-lead">Nível do grupo ${level} · ${members.length} ${members.length === 1 ? 'membro' : 'membros'}</span><span class="t20tk-gr-foot-fill"></span>
      ${s ? `<span class="t20tk-gr-foot-kpi" data-tone="gold">${ico('coins')}<small>Caixa</small><b>${escapeHtml(formatTC(totalTC(coinsOf(s))))}</b></span>
      <span class="t20tk-gr-foot-kpi">${ico('backpack')}<small>Estoque</small><b>${plural(stashItems(s).length, 'item', 'itens')}</b></span>` : ''}
      <span class="t20tk-gr-foot-fill"></span>
      ${gm ? `<button type="button" class="t20tk-ui-button" data-action="rest">${ico('moon')}Descanso do grupo</button>` : ''}
      <button type="button" class="t20tk-ui-button" data-action="refresh">${ico('refresh')}Atualizar</button>
      ${gm ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="addPlayers" title="Põe no grupo o personagem de cada jogador. Para outra ficha, arraste-a para a linha de retratos.">${ico('plus')}Adicionar personagens dos jogadores</button>` : ''}
    </footer>`;
    return `<div class="t20tk-gr-portraits" data-grupo-drop-row>${cards.join('')}</div>${foot}${this.#renderRoles(members)}${this.#renderDragao(members)}${gmBar}`;
  }

  /** Papéis e objetivos heroicos (regras opcionais): uma linha por membro, com os botões de quem controla a ficha. */
  #renderRoles(members) {
    const rules = getTableRules();
    if (!rules.groupRoles && !rules.heroicGoals) return '';
    const rows = members.map(m => {
      const goal = rules.heroicGoals ? goalOf(m) : null;
      const text = [
        rules.groupRoles ? ROLES[roleOf(m)]?.label ?? 'sem papel' : '',
        rules.heroicGoals ? (goal ? `${GOALS[goal.tipo].label}${goal.texto ? `: ${goal.texto}` : ''}${goal.estado !== 'ativo' ? ` (${goal.estado === 'concluido' ? 'concluído' : 'abandonado'})` : goal.usado ? ' (benefício usado)' : ''}` : 'sem objetivo') : ''
      ].filter(Boolean).join(' · ');
      const button = (action, label) => (m.isOwner ? `<button type="button" class="t20tk-ui-button" data-action="${action}" data-id="${m.id}">${label}</button>` : '');
      return `<li><span><b>${escapeHtml(m.name)}</b><small>${escapeHtml(text)}</small></span><span>${rules.groupRoles ? button('role', 'Papel…') : ''} ${rules.heroicGoals ? button('goal', 'Objetivo…') : ''}</span></li>`;
    });
    return `<section class="t20tk-fab-section">${sectionHead('star', [rules.groupRoles ? 'Papéis' : '', rules.heroicGoals ? 'Objetivos heroicos' : ''].filter(Boolean).join(' e '))}<ol class="t20tk-ms-mini">${rows.join('')}</ol></section>`;
  }

  /** Pontos heroicos, vínculos e reputação (regras opcionais da Dragão Brasil). */
  #renderDragao(members) {
    const rules = getTableRules(), gm = !!game.user?.isGM;
    let out = '';
    if (rules.heroPoints || rules.bonds) {
      const rows = members.map(m => {
        const hero = rules.heroPoints ? heroOf(m) : null;
        const text = [
          hero ? `${hero.ph} de ${maxHeroPoints(actorLevel(m))} PH${hero.motivacao ? ` (${MOTIVATIONS[hero.motivacao][0]})` : ''}` : '',
          rules.bonds ? bondsOf(m).map(b => `${b.nome} ${intensity(b)}`).join(', ') || 'sem vínculos' : ''
        ].filter(Boolean).join(' · ');
        const button = (action, label) => (m.isOwner ? `<button type="button" class="t20tk-ui-button" data-action="${action}" data-id="${m.id}">${label}</button>` : '');
        return `<li><span><b>${escapeHtml(m.name)}</b><small>${escapeHtml(text)}</small></span><span>${rules.heroPoints ? button('hero', 'Heroicos…') : ''} ${rules.bonds ? button('dbBonds', 'Vínculos…') : ''}</span></li>`;
      });
      out += `<section class="t20tk-fab-section">${sectionHead('star', [rules.heroPoints ? 'Pontos heroicos' : '', rules.bonds ? 'Vínculos' : ''].filter(Boolean).join(' e '))}<ol class="t20tk-ms-mini">${rows.join('')}</ol>${rules.heroPoints && gm ? `<div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="heroSession">Sessão nova: 1 PH para cada</button></div>` : ''}</section>`;
    }
    if (rules.indole || (rules.roleplayPM && gm)) {
      const rows = members.map(m => {
        const s = indoleOf(m), button = (action, label) => `<button type="button" class="t20tk-ui-button" data-action="${action}" data-id="${m.id}">${label}</button>`;
        const text = !rules.indole ? '' : s.id ? `${INDOLES[s.id].label}: ${s.pontos} de ${maxIndole(actorLevel(m))}${s.violou ? ' (violou)' : ''}` : 'sem índole';
        return `<li><span><b>${escapeHtml(m.name)}</b><small>${escapeHtml(text)}</small></span><span>${rules.indole && m.isOwner ? button('indole', 'Índole…') : ''} ${rules.roleplayPM && gm ? button('roleplay', '+1 PM') : ''}</span></li>`;
      });
      out += `<section class="t20tk-fab-section">${sectionHead('star', [rules.indole ? 'Índole' : '', rules.roleplayPM && gm ? 'PM por interpretação' : ''].filter(Boolean).join(' e '))}<ol class="t20tk-ms-mini">${rows.join('')}</ol>${rules.indole && gm ? '<div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="indoleSession">Sessão nova da índole</button></div>' : ''}</section>`;
    }
    if (rules.groupUnity) {
      const lead = members.find(m => m.id === leaderId()), pool = basePoolNow();
      const mine = members.filter(m => m.isOwner).map(m => `<button type="button" class="t20tk-ui-button" data-action="basePM" data-id="${m.id}" ${pool.left ? '' : 'disabled'}>${escapeHtml(m.name)}: usar PM da base…</button>`).join('');
      out += `<section class="t20tk-fab-section">${sectionHead('star', 'Grupo unido')}<p class="t20tk-bz-note">Líder: <b>${escapeHtml(lead?.name ?? 'nenhum')}</b>. Base: <b>${pool.left} de ${pool.pool} PM</b>, só para quem está nela. Ajudar outro membro vale +1 a mais.</p>
        <div class="t20tk-wz-chips">${gm ? '<button type="button" class="t20tk-ui-button" data-action="leader">Líder…</button>' : ''}${mine}</div></section>`;
    }
    if (rules.reputation) {
      const rows = reputationList().map(r => {
        const t = reputationTier(r.valor, r.hostil);
        return `<li><span><b>${escapeHtml(r.alvo)}</b><small>${r.valor} · ${t.label} · ${t.attitude}</small></span><span>${gm ? `<button type="button" class="t20tk-ui-button" data-action="reputation" data-id="${escapeHtml(r.id)}">Mudar…</button>` : ''}</span></li>`;
      });
      out += `<section class="t20tk-fab-section">${sectionHead('star', 'Reputação')}${rows.length ? `<ol class="t20tk-ms-mini">${rows.join('')}</ol>` : '<p class="t20tk-bz-note">Nenhum alvo registrado.</p>'}${gm ? '<div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="reputation">Novo alvo…</button></div>' : ''}</section>`;
    }
    return out;
  }

  /** Mestre: descanso do grupo e pedido de teste de perícia. */
  #renderGmTools(members) {
    const skills = groupSkills(members);
    if (!skills.some(sk => sk.key === this.ui.testSkill)) this.ui.testSkill = skills.find(sk => sk.key === 'perc')?.key ?? skills[0]?.key ?? '';
    const who = new Set(this.ui.testWho ?? members.map(m => m.id));
    return `<section class="t20tk-fab-section t20tk-gr-gm" data-grupo-gmtools>
      ${sectionHead('crown', 'Ações do mestre')}
      <div class="t20tk-wz-chips">
        <button type="button" class="t20tk-ui-button" data-action="rest"><i class="fa-solid fa-bed" inert></i> Descanso do grupo</button>
        <span class="t20tk-bz-note">Abre o descanso do sistema com os ${members.length} membros (condição, PV e PM extras, cuidados).</span>
      </div>
      <div class="t20tk-loja-grid">
        <label class="t20tk-pl-field">Perícia <select name="testSkill">${skills.map(sk => `<option value="${escapeHtml(sk.key)}" ${sk.key === this.ui.testSkill ? 'selected' : ''}>${escapeHtml(sk.label)}</option>`).join('')}</select></label>
        <label class="t20tk-pl-field">CD (opcional) <input type="number" name="testCd" min="0" step="1" value="${escapeHtml(this.ui.testCd)}" placeholder="—"></label>
        <label class="t20tk-pl-field">Quem vê a rolagem <select name="testMode">${ROLL_MODES.map(m => `<option value="${m.value}" ${m.value === this.ui.testMode ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}</select></label>
      </div>
      <div class="t20tk-wz-chips"><label class="t20tk-bz-check"><input type="checkbox" name="testSecret" ${this.ui.testSecret ? 'checked' : ''}> CD secreta (os jogadores não veem a CD nem se passaram)</label></div>
      <div class="t20tk-wz-chips">${members.map(m => `<label class="t20tk-bz-check"><input type="checkbox" name="testWho" value="${m.id}" ${who.has(m.id) ? 'checked' : ''}> ${escapeHtml(m.name)}</label>`).join('')}</div>
      <div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="requestTest"><i class="fa-solid fa-dice-d20" inert></i> Pedir teste</button></div>
    </section>`;
  }

  #renderBonds(members) {
    if (members.length < 2) return '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Laços precisam de dois personagens ou NPCs: com um membro só, ainda não há com quem criar laço.</p></div>';
    const memberIds = new Set(members.map(m => m.id));
    const withNpcs = this.ui.bondNpcs !== false;
    // Aliados: NPCs e facções (fichas de fora do grupo) que algum membro tem como laço.
    // Jogador só vê aliados que pode ver no diretório (vilão secreto fica de fora).
    const visible = id => { const a = game.actors.get(id); return !!a && (game.user?.isGM || a.testUserPermission?.(game.user, 'LIMITED')); };
    const extraIds = withNpcs ? [...new Set(members.flatMap(m => actorBonds(m).map(b => b.to)))].filter(id => !memberIds.has(id) && visible(id)) : [];
    const extras = extraIds.map(id => { const a = game.actors.get(id); return { id, name: a.name, img: a.img }; });
    const known = new Set([...memberIds, ...extraIds]);
    const data = members.map(m => ({ id: m.id, name: m.name, img: m.img, bonds: actorBonds(m).filter(b => known.has(b.to)) }));
    const g = bondGraph(data, { size: 600, nodeR: 28, extraR: 20, extras });
    const actorName = id => (game.actors.get(id)?.name ?? '').replace(/^\[[^\]]*\]\s*/, '');
    const short = id => actorName(id).split(' ')[0];
    const key = e => `${e.from}:${e.to}`;
    if (this.ui.bond && !g.edges.some(e => key(e) === this.ui.bond)) this.ui.bond = null;
    const feel = (e, a) => ({ a, side: e.feelings?.[a.id] });
    const vb = this.ui.bondView ?? [0, 0, g.size, g.size];
    const edgeSVG = e => {
      const fs = AXES.map(a => feel(e, a)).filter(f => f.side);
      const mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2;
      const dx = e.x2 - e.x1, dy = e.y2 - e.y1, len = Math.hypot(dx, dy) || 1;
      const icons = fs.map((f, i) => {
        const t = (i - (fs.length - 1) / 2) * 20;
        const x = mx + (dx / len) * t, y = my + (dy / len) * t;
        return `<g class="t20tk-gr-feel is-${f.side}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8"/><foreignObject x="${(x - 5).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="10" height="10">${ico(FEEL_ICO[f.a.id][f.side])}</foreignObject></g>`;
      }).join('');
      const sel = key(e) === this.ui.bond;
      return `<g class="t20tk-gr-link${sel ? ' is-selected' : ''}" data-action="pickBond" data-bond="${key(e)}" tabindex="0" role="button" aria-label="${escapeHtml(`${actorName(e.from)} para ${actorName(e.to)}: ${e.labels.join(', ') || 'laço'}`)}">
        <line class="t20tk-gr-hit" x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}"/>
        <line class="t20tk-gr-edge is-${e.tone}" x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}"/>${icons}</g>`;
    };
    const nodeSVG = n => {
      const label = (n.extra ? actorName(n.id) : short(n.id)) || n.name;
      const w = Math.max(40, label.length * 7 + 14);
      const art = n.img && !n.img.includes('mystery-man');
      return `<g class="t20tk-gr-node${n.extra ? ' is-extra' : ''}${this.actor?.id === n.id ? ' is-self' : ''}" data-id="${n.id}"><title>${escapeHtml(n.name)}</title>
        <circle class="t20tk-gr-ring" cx="${n.x}" cy="${n.y}" r="${n.r + 2}"/>
        ${art ? `<image href="${escapeHtml(n.img)}" x="${n.x - n.r}" y="${n.y - n.r}" width="${n.r * 2}" height="${n.r * 2}" clip-path="url(#t20tk-clip-${n.id})" preserveAspectRatio="xMidYMin slice"/>` : `<foreignObject x="${n.x - 9}" y="${n.y - 9}" width="18" height="18">${ico(n.extra ? 'users' : 'user')}</foreignObject>`}
        <rect class="t20tk-gr-tag" x="${n.x - w / 2}" y="${n.y + n.r + 6}" width="${w}" height="16" rx="3"/><text x="${n.x}" y="${n.y + n.r + 17.5}">${escapeHtml(label)}</text></g>`;
    };
    const svg = `<svg class="t20tk-gr-graph" viewBox="${vb.join(' ')}" data-size="${g.size}" role="img" aria-label="Laços do grupo">
      <defs>${g.nodes.map(n => `<clipPath id="t20tk-clip-${n.id}"><circle cx="${n.x}" cy="${n.y}" r="${n.r}"/></clipPath>`).join('')}</defs>
      ${g.edges.map(edgeSVG).join('')}${g.nodes.map(nodeSVG).join('')}
    </svg>`;
    const graph = `<div class="t20tk-gr-graph-wrap" data-lacos-graph>${svg}
      <p class="t20tk-gr-graph-hint">Arraste para mover · roda do mouse para aproximar · clique numa linha para ver o laço</p>
      <span class="t20tk-gr-zoom"><button type="button" data-action="bondZoom" data-zoom="in" data-tooltip="Aproximar" aria-label="Aproximar">${ico('plus')}</button><button type="button" data-action="bondZoom" data-zoom="out" data-tooltip="Afastar" aria-label="Afastar">${ico('minus')}</button><button type="button" data-action="bondZoom" data-zoom="reset" data-tooltip="Voltar ao tamanho original" aria-label="Voltar ao tamanho original">${ico('refresh')}</button></span></div>`;
    // Editor dos laços de quem abriu a janela (membro dono da ficha).
    const me = this.actor;
    let editor = '';
    if (me?.isOwner && memberIds.has(me.id)) {
      const mine = actorBonds(me);
      const targets = [...members.filter(m => m.id !== me.id), ...extraIds.map(id => game.actors.get(id)).filter(a => mine.some(b => b.to === a.id))];
      if (this.ui.bondExtra && !targets.some(t => t.id === this.ui.bondExtra) && game.actors.get(this.ui.bondExtra)) targets.push(game.actors.get(this.ui.bondExtra));
      const npcs = [...(game.actors ?? [])].filter(a => !memberIds.has(a.id) && !targets.some(t => t.id === a.id) && a.id !== me.id && a.testUserPermission?.(game.user, 'LIMITED')).sort((x, y) => x.name.localeCompare(y.name, 'pt-BR'));
      editor = `<details class="t20tk-gr-config t20tk-gr-bond-editor" data-lacos-editor${this.ui.bondEdit ? ' open' : ''}><summary>${ico('link')}Laços de ${escapeHtml(me.name)}</summary>
        <ol class="t20tk-gr-bond-edit">${targets.map(m => {
          const b = mine.find(x => x.to === m.id) ?? { feelings: {}, note: '' };
          const sel = a => `<label class="t20tk-pl-field">${a.pos} / ${a.neg}<select name="${a.id}"><option value="">—</option><option value="pos" ${b.feelings[a.id] === 'pos' ? 'selected' : ''}>${a.pos}</option><option value="neg" ${b.feelings[a.id] === 'neg' ? 'selected' : ''}>${a.neg}</option></select></label>`;
          return `<li data-lacos-to="${m.id}"${this.ui.bondEdit === m.id ? ' class="is-focus"' : ''}><span class="t20tk-gr-bond-who"><img src="${escapeHtml(m.img)}" alt=""> ${escapeHtml(m.name)}</span>${AXES.map(sel).join('')}<label class="t20tk-pl-field t20tk-gr-bond-note">Nota <input type="text" name="note" maxlength="300" value="${escapeHtml(b.note)}" placeholder="Por quê?"></label></li>`;
        }).join('')}</ol>
        ${npcs.length ? `<label class="t20tk-pl-field t20tk-gr-bond-npc">Laço com NPC ou facção <select name="bondExtra"><option value="">Escolha uma ficha…</option>${npcs.map(a => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('')}</select></label>` : ''}
      </details>`;
    }
    // Painel: o laço escolhido, a legenda e Novo laço.
    const picked = g.edges.find(e => key(e) === this.ui.bond);
    const chips = e => AXES.map(a => feel(e, a)).filter(f => f.side).map(f => `<span class="t20tk-gr-fchip is-${f.side}">${ico(FEEL_ICO[f.a.id][f.side])}${escapeHtml(f.a[f.side])}</span>`).join('');
    const av = id => { const a = game.actors.get(id); return a?.img ? `<img class="t20tk-gr-bav" src="${escapeHtml(a.img)}" alt="">` : `<span class="t20tk-gr-bav">${ico('user')}</span>`; };
    const TONE = { pos: 'positivo', neg: 'negativo', mix: 'misto', none: 'sem sentimento' };
    let detail = '<p class="t20tk-bz-note">Clique numa linha do gráfico para ver o laço.</p>';
    if (picked) {
      const back = g.edges.find(e => e.from === picked.to && e.to === picked.from);
      const owner = game.actors.get(picked.from)?.isOwner;
      detail = `<div class="t20tk-gr-bhead">${av(picked.from)}${ico('right', 't20tk-gr-barrow')}${av(picked.to)}<span><b>${escapeHtml(short(picked.from))} → ${escapeHtml(short(picked.to))}</b><small data-tone="${picked.tone}">${TONE[picked.tone]}</small></span></div>
        <div class="t20tk-gr-fchips">${chips(picked) || '<span class="t20tk-bz-note">Sem sentimento marcado.</span>'}</div>
        ${picked.note ? `<blockquote class="t20tk-gr-bnote">“${escapeHtml(picked.note)}”</blockquote>` : ''}
        <p class="t20tk-gr-back">${back ? `De volta: ${escapeHtml(short(back.from))} → ${escapeHtml(short(back.to))} ${chips(back)}` : `De volta: ${escapeHtml(short(picked.to))} ainda não tem laço com ${escapeHtml(short(picked.from))}.`}</p>
        ${owner ? `<div class="t20tk-gr-pair"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="editBond" data-to="${picked.to}" data-from="${picked.from}">${ico('sliders')}Editar laço</button><button type="button" class="t20tk-ui-button" data-action="removeBond" data-to="${picked.to}" data-from="${picked.from}">${ico('trash')}Remover</button></div>` : ''}`;
    }
    const legendPair = a => `<li><span class="t20tk-gr-fchip is-pos">${ico(FEEL_ICO[a.id].pos)}${a.pos}</span>ou<span class="t20tk-gr-fchip is-neg">${ico(FEEL_ICO[a.id].neg)}${a.neg}</span></li>`;
    const canNew = !!(me?.isOwner && memberIds.has(me.id));
    const side = `<h4 class="t20tk-gr-sidehead">${ico('link')}Laço</h4>${detail}
      <h4 class="t20tk-gr-sidehead">${ico('eye')}Legenda</h4>
      <ul class="t20tk-gr-tones"><li class="is-pos">Positivo</li><li class="is-neg">Negativo</li><li class="is-mix">Misto</li></ul>
      <ul class="t20tk-gr-pairs">${AXES.map(legendPair).join('')}</ul>
      <p class="t20tk-gr-callout">${ico('book2')}Laços são narrativos: não dão bônus em testes.</p>
      <span class="t20tk-gr-tabsfill"></span>
      ${canNew ? `<button type="button" class="t20tk-ui-button t20tk-gr-new" data-action="newBond">${ico('plus')}Novo laço</button>` : ''}`;
    const toggles = `<span class="t20tk-gr-filters">${[[false, 'Só o grupo', ''], [true, 'Com NPCs e facções', 'check']].map(([v, label, icon]) => `<button type="button" class="t20tk-gr-filter" data-action="bondNpcs" data-npcs="${v}" aria-pressed="${withNpcs === v}">${icon ? ico(icon) : ''}${label}</button>`).join('')}</span>`;
    return { main: `${graph}${editor}`, side, chips: toggles, stats: [{ ico: 'link', label: 'Laços', value: g.edges.length }, { ico: 'heart', label: 'Aliados', value: extras.length }] };
  }

  /** Busca e filtros da aba Perícias, à direita das abas (Figma). */
  #skillTools() {
    const f = this.ui.skillFilter ?? 'todas';
    return `<label class="t20tk-gr-search">${ico('search')}<input type="search" name="skillSearch" placeholder="Buscar perícia…" value="${escapeHtml(this.ui.skillSearch ?? '')}" aria-label="Buscar perícia"></label>
      ${SKILL_FILTERS.map(([id, label]) => `<button type="button" class="t20tk-gr-filter" data-action="skillFilter" data-filter="${id}" aria-pressed="${f === id}">${label}</button>`).join('')}`;
  }

  #renderSkills(members) {
    if (!members.length) return '<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Nenhum personagem no grupo.</p></div>';
    const cfg = globalThis.CONFIG?.T20?.pericias ?? {};
    const gm = !!game.user?.isGM;
    const filter = this.ui.skillFilter ?? 'todas';
    const sort = this.ui.skillSort ?? { by: 'label', dir: 1 };
    let rows = skillTable(members);
    if (filter === 'treinadas') rows = rows.filter(r => r.values.some(v => v.trained));
    const valueOf = (r, id) => r.values.find(x => x.id === id)?.value ?? -Infinity;
    const cmp = sort.by === 'label' ? (a, b) => a.label.localeCompare(b.label, 'pt-BR')
      : sort.by === 'best' ? (a, b) => (a.best?.value ?? -99) - (b.best?.value ?? -99) || a.label.localeCompare(b.label, 'pt-BR')
        : (a, b) => valueOf(a, sort.by) - valueOf(b, sort.by) || a.label.localeCompare(b.label, 'pt-BR');
    rows = [...rows].sort((a, b) => sort.dir * cmp(a, b));
    const name = id => (members.find(m => m.id === id)?.name ?? '').replace(/^\[[^\]]*\]\s*/, '').split(' ')[0];
    const arrow = by => (sort.by === by ? ico('up', sort.dir > 0 ? 't20tk-gr-sort' : 't20tk-gr-sort is-desc') : '');
    const th = (by, label, extra = '') => `<th scope="col"${sort.by === by ? ` aria-sort="${sort.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button" class="t20tk-gr-th" data-action="skillSort" data-by="${by}">${extra}${label}${arrow(by)}</button></th>`;
    const head = members.map(m => th(m.id, escapeHtml(name(m.id)), `<img class="t20tk-gr-av" src="${escapeHtml(m.img)}" alt="">`)).join('');
    const row = r => {
      const meta = cfg[r.key] ?? {};
      const ties = r.best ? r.values.filter(v => v.value === r.best.value) : [];
      const best = r.best ? `${escapeHtml(joinNames(ties.map(v => name(v.id))))} <b>${sign(r.best.value)}</b>` : '—';
      const cells = members.map(m => {
        const v = r.values.find(x => x.id === m.id);
        if (!v || (meta.trainedOnly && !v.trained)) return '<td class="is-none">—</td>';
        return `<td class="${v.value === r.best?.value ? 'is-best' : ''}${v.trained ? ' is-trained' : ''}">${sign(v.value)}</td>`;
      }).join('');
      const label = r.label;
      return `<tr data-skill="${escapeHtml(r.key)}" data-label="${escapeHtml(fold(label))}"><th scope="row">${ico(ABL_ICO[meta.abl] ?? 'target')}${escapeHtml(label)}</th><td class="t20tk-gr-best">${best}</td>${cells}<td class="t20tk-gr-rowact">${gm ? `<button type="button" class="t20tk-gr-ask" data-action="rowTest" data-skill="${escapeHtml(r.key)}" aria-label="Pedir teste de ${escapeHtml(label)}" title="Pede a todos os membros, sem CD e com a rolagem à vista. Para CD secreta, use as ações do mestre em Membros.">${ico('dice')}<span>Pedir teste</span></button>` : ''}</td></tr>`;
    };
    const main = rows.filter(r => !isOficio(r)), crafts = rows.filter(isOficio);
    const span = members.length + 3;
    const body = `${filter === 'oficios' ? '' : main.map(row).join('')}${crafts.length ? `<tr class="t20tk-gr-sect"><th colspan="${span}">${ico('minus')}Ofícios (${crafts.length})</th></tr>${crafts.map(row).join('')}` : ''}`;
    return `<div class="t20tk-gr-legend-row"><span class="t20tk-gr-key is-best"></span>Maior bônus do grupo (empates também)<b>+8</b>treinada<span>+3</span>sem treino<span>—</span>não pode usar<span class="t20tk-gr-tabsfill"></span><small>Clique no cabeçalho para ordenar${gm ? ' · o dado pede o teste' : ''}</small></div>
      <div class="t20tk-gr-table-wrap"><table class="t20tk-gr-table"><thead><tr>${th('label', 'Perícia')}${th('best', 'Melhor')}${head}<th scope="col" class="t20tk-gr-rowact"></th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  #renderStash(group, members) {
    const s = getStash(group);
    if (!s) return `<p class="t20tk-bz-empty">O grupo ainda não tem estoque.${game.user?.isGM ? ' <button type="button" class="t20tk-ui-button" data-action="createStash">Criar estoque</button>' : ' Peça ao mestre para criar.'}</p>`;
    const a = this.actor;
    const canUse = !!a?.isOwner;
    const sc = coinsOf(s);
    const qtyInput = (it, side) => {
      const q = Number(it.system?.qtd) || 1;
      return q > 1 ? `<input type="number" class="t20tk-loja-qty" min="1" max="${q}" step="1" value="${q}" data-grupo-qty="${side}-${it.id}" aria-label="Quantidade">` : '';
    };
    const filter = this.ui.stashFilter ?? 'tudo';
    const pass = it => filter === 'tudo' || (filter === 'consumiveis' ? it.type === 'consumivel' : it.type === 'arma');
    const itemIco = it => ({ arma: 'swords', armadura: 'shield', consumivel: 'flask', tesouro: 'coins' }[it.type] ?? 'package');
    /** Linha do Figma: ícone em quadro, nome com a quantidade, uma linha de detalhe, preço e botões. */
    const row = (it, buttons, meta) => {
      const q = Number(it.system?.qtd) || 1;
      const price = Number(it.system?.preco) || 0;
      return `<li class="t20tk-gr-item" data-type="${escapeHtml(it.type)}">
        <span class="t20tk-gr-item-ico">${it.img && !/item-bag|mystery/.test(it.img) ? `<img src="${escapeHtml(it.img)}" alt="">` : ico(itemIco(it))}</span>
        <span class="t20tk-gr-item-text"><b>${escapeHtml(it.name)}${q > 1 ? ` <span class="t20tk-gr-qty">×${q}</span>` : ''}</b><small>${meta}</small></span>
        ${price ? `<span class="t20tk-gr-price">${ico('coins')}T$ ${price.toLocaleString('pt-BR')}</span>` : ''}
        <span class="t20tk-gr-item-act">${buttons}</span></li>`;
    };
    const stashList = [...s.items].filter(i => PHYSICAL_TYPES.includes(i.type)).sort((x, y) => x.name.localeCompare(y.name, 'pt-BR'));
    const shown = stashList.filter(pass);
    const listHTML = shown.length ? `<ol class="t20tk-gr-items">${shown.map(it => row(it,
      canUse ? `${qtyInput(it, 'take')}<button type="button" class="t20tk-ui-button" data-action="take" data-id="${it.id}">${ico('backpack')}Pegar</button>` : '',
      `${ico('package')}No estoque do grupo`)).join('')}</ol>` : `<p class="t20tk-bz-empty">${stashList.length ? 'Nada com esse filtro.' : 'Estoque vazio. Guarde itens da ficha na lista abaixo ou arraste para cá.'}</p>`;
    const others = canUse ? members.filter(m => m.id !== a.id) : [];
    if (!others.some(m => m.id === this.ui.giveTo)) this.ui.giveTo = others[0]?.id ?? '';
    const mine = canUse ? [...a.items].filter(i => PHYSICAL_TYPES.includes(i.type)).sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')) : [];
    const mineHTML = canUse ? `<section class="t20tk-gr-mine" data-grupo-give><h4 class="t20tk-gr-sectitle">${ico('user')}Com ${escapeHtml(a.name)} <span class="t20tk-count">${mine.length}</span></h4>
      ${mine.some(pass) ? `<ol class="t20tk-gr-items">${mine.filter(pass).map(it => row(it,
        `${qtyInput(it, 'store')}<button type="button" class="t20tk-ui-button" data-action="store" data-id="${it.id}">${ico('package')}Guardar</button>${others.length ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--outline" data-action="give" data-id="${it.id}" title="Entregar a quem está escolhido no painel">${ico('right')}Dar a…</button>` : ''}`,
        `${ico('user')}${it.system?.equipado ? 'Equipado' : 'Na ficha'}`)).join('')}</ol>` : `<p class="t20tk-bz-empty">${mine.length ? 'Nada com esse filtro.' : 'Nada para guardar.'}</p>`}</section>` : '';
    const chips = `<span class="t20tk-gr-filters">${[['tudo', 'Tudo', 'checkc'], ['consumiveis', 'Consumíveis', 'flask'], ['armas', 'Armas', 'swords']].map(([id, label, icon]) => `<button type="button" class="t20tk-gr-filter" data-action="stashFilter" data-filter="${id}" aria-pressed="${filter === id}">${ico(icon)}${label}</button>`).join('')}</span>`;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const side = `<h4 class="t20tk-gr-sidehead">${ico('coins')}Caixa do grupo</h4>
      <ul class="t20tk-gr-kv">${kv('coins', 'Saldo', escapeHtml(formatTC(totalTC(sc))), 'gold')}${kv('package', 'Moedas', escapeHtml(formatCoins(sc)))}${a ? kv('user', escapeHtml(a.name), escapeHtml(formatCoins(coinsOf(a)))) : ''}</ul>
      ${canUse ? `<label class="t20tk-gr-coinfield">T$ <input type="number" name="coins" min="0" step="0.1" value="${this.ui.coins || ''}" placeholder="0"></label>
      <div class="t20tk-gr-pair"><button type="button" class="t20tk-ui-button" data-action="coins" data-dir="deposit">${ico('plus')}Guardar moedas</button><button type="button" class="t20tk-ui-button" data-action="coins" data-dir="withdraw">${ico('minus')}Pegar moedas</button></div>` : '<p class="t20tk-bz-note">Abra pela ficha de um membro para guardar e pegar.</p>'}
      ${others.length ? `<h4 class="t20tk-gr-sidehead">${ico('users')}Dar a um membro</h4>
      <ul class="t20tk-gr-kv"><li>${ico('user')}<span>Para</span><select name="giveTo" aria-label="Para quem">${others.map(m => `<option value="${m.id}" ${m.id === this.ui.giveTo ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')}</select></li>${kv('check', 'Entrega', group.confirmGive ? 'com aceite no chat' : 'direta', 'accent')}</ul>
      <div class="t20tk-gr-pair"><button type="button" class="t20tk-ui-button" data-action="giveCoins">${ico('coins')}Dar moedas</button></div>
      <p class="t20tk-bz-note">Para dar um item, use Dar a… na linha dele.</p>` : ''}
      <h4 class="t20tk-gr-sidehead">${ico('package')}Guardar</h4>
      <p class="t20tk-bz-note">Use Guardar na linha do item da sua ficha.</p>
      <span class="t20tk-gr-tabsfill"></span>
      <button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="split" ${members.length && totalTC(sc) >= members.length ? '' : 'disabled'}>${ico('coins')}Dividir entre todos</button>`;
    return { main: `${listHTML}${mineHTML}`, side, chips };
  }

  /**
   * Tesouro (Figma): etapas ND → Rolar → Repartir, o resultado em linhas e um painel com a rolagem, os livros,
   * o destino, a divisão e Entregar.
   */
  #renderTreasure(members) {
    const lvl = groupLevel(members);
    const gm = !!game.user?.isGM;
    const t = this.steps ? null : this.treasure;
    const totals = t ? treasureTotals(t) : null;
    const stage = this.delivered ? 3 : t ? 2 : this.steps ? 1 : 0;
    const step = (i, label, icon) => `<span class="t20tk-gr-stage${stage > i ? ' is-done' : stage === i ? ' is-now' : ''}"><i>${stage > i ? ico('check') : ico(icon)}</i>${label}</span>`;
    const stepper = `<div class="t20tk-gr-stages">${step(0, `ND ${escapeHtml(this.ui.nd)}`, 'skull')}<span class="t20tk-gr-stage-line"></span>${step(1, 'Rolar', 'dice')}<span class="t20tk-gr-stage-line"></span>${step(2, 'Repartir', 'users')}</div>`;
    // Resultado: uma linha por entrada (dinheiro, riqueza, item, escolha 2D, texto).
    const stashName = getStash()?.name;
    const rowIco = e => ({ coins: 'coins', riqueza: 'star', item: 'wand', proprio: 'package', choice: 'dice', text: 'scroll' }[e.kind] ?? 'package');
    const value = e => (e.kind === 'coins' ? formatTC(e.tc) : e.kind === 'riqueza' ? formatTC(e.value * 10) : e.kind === 'proprio' && e.value ? formatTC(e.value * 10) : '');
    const title = e => (e.kind === 'coins' ? 'Dinheiro' : e.kind === 'riqueza' ? `Riqueza ${e.tier === 'media' ? 'média' : e.tier}` : e.kind === 'choice' ? 'Escolha um (2D)' : entryLabel(e));
    const rows = t ? t.rolls.flatMap((r, ri) => {
      const meta = `${ico('dice')}${r.column === 'dinheiro' ? 'Dinheiro' : 'Itens'} · d% ${r.d}: ${escapeHtml(r.text)}`;
      if (!r.entries.length) return [`<li class="t20tk-gr-item is-text"><span class="t20tk-gr-item-ico">${ico('minus')}</span><span class="t20tk-gr-item-text"><b>Nada</b><small>${meta}</small></span></li>`];
      return r.entries.map((e, ei) => {
        const pick = e.kind === 'choice' ? `<span class="t20tk-gr-picks">${e.options.map((o, oi) => `<button type="button" class="t20tk-gr-filter" data-action="pickChoice" data-roll="${ri}" data-entry="${ei}" data-pick="${oi}" aria-pressed="${e.pick === oi}" ${this.delivered ? 'disabled' : ''}>${escapeHtml(entryLabel(o))}</button>`).join('')}</span>` : '';
        const v = value(e);
        return `<li class="t20tk-gr-item${e.kind === 'coins' ? ' is-lead' : ''}${e.kind === 'text' ? ' is-text' : ''}"><span class="t20tk-gr-item-ico">${ico(rowIco(e))}</span>
          <span class="t20tk-gr-item-text"><b>${escapeHtml(title(e))}</b><small>${e.kind === 'coins' ? `${ico('dice')}${escapeHtml(entryLabel(e))}` : meta}</small>${pick}</span>
          ${v ? `<span class="t20tk-gr-price">${ico('coins')}${escapeHtml(v)}</span>` : ''}</li>`;
      });
    }) : [];
    const result = t ? `<ol class="t20tk-gr-items">${rows.join('')}</ol>
      ${this.delivered ? `<p class="t20tk-gr-done">${ico('checkc')}Entregue a ${escapeHtml(this.delivered.target)}.${this.delivered.texts.length ? ` Sem item no compêndio (anote à mão): ${escapeHtml(this.delivered.texts.join(', '))}.` : ''}</p>` : ''}`
      : this.steps ? '' : `<div class="t20tk-gr-empty"><p class="t20tk-bz-empty">Escolha o ND e o tipo no painel e role o tesouro. Tabela 8-1 (JdA p. 328): uma rolagem na coluna Dinheiro e outra na coluna Itens por criatura.${lvl ? ` Tesouro médio por cena para um grupo de nível ${lvl}: ${formatTC((TESOURO_POR_CENA[Math.min(20, lvl)] ?? 0) * 10)} (Tabela 8-6).` : ''}</p></div>`;
    // Painel.
    const radio = (name, v, label, on) => `<label class="t20tk-gr-radio"><input type="radio" name="${name}" value="${escapeHtml(v)}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${v}</b></li>`;
    const users = gm ? [...game.users].filter(u => !u.isGM) : [];
    const roll = `<h4 class="t20tk-gr-sidehead">${ico('dice')}Rolagem</h4>
      <ul class="t20tk-gr-kv">
        <li>${ico('skull')}<span>ND</span><select name="nd" aria-label="ND">${NDS.map(n => `<option value="${n}" ${this.ui.nd === n ? 'selected' : ''}>${n}</option>`).join('')}</select></li>
        <li>${ico('target')}<span>Tipo</span><select name="kind" aria-label="Tipo de tesouro">${KINDS.map(k => `<option value="${k.id}" ${this.ui.kind === k.id ? 'selected' : ''}>${k.label}</option>`).join('')}</select></li>
        <li>${ico('users')}<span>Criaturas</span><input type="number" name="count" aria-label="Criaturas" min="1" max="20" step="1" value="${this.ui.count}"></li>
      </ul>
      ${gm ? `<p class="t20tk-gr-sublabel">Como rolar</p><div class="t20tk-gr-radios">${radio('stepMode', 'auto', 'Tudo de uma vez', this.ui.stepMode !== 'passo')}${radio('stepMode', 'passo', 'Passo a passo', this.ui.stepMode === 'passo')}</div>
      ${this.ui.stepMode === 'passo' ? `<p class="t20tk-gr-sublabel">Quem rola</p><div class="t20tk-gr-radios">${radio('stepUser', '', 'Mestre', !this.ui.stepUser)}${users.map(u => radio('stepUser', u.id, `${escapeHtml(u.character?.name?.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0] ?? u.name)}${u.active ? '' : ' (fora)'}`, this.ui.stepUser === u.id)).join('')}</div>` : ''}` : ''}
      <button type="button" class="t20tk-ui-button" data-action="rollTreasure" ${this.steps ? 'disabled' : ''}>${ico('dice')}${t ? 'Rolar de novo' : 'Rolar tesouro'}</button>`;
    const have = gm ? availableBooks() : [];
    const on = gm ? getBooks() : {};
    const books = have.length ? `<div data-grupo-books><h4 class="t20tk-gr-sidehead">${ico('book2')}Livros no tesouro</h4>
      <div class="t20tk-gr-radios">${have.map(b => `<label class="t20tk-gr-radio" title="Ligado, cada item comum do livro ganha um número a mais no dado das Tabelas 8-3 e 8-4."><input type="checkbox" name="book" value="${b.id}" ${on[b.id] ? 'checked' : ''}><span>${escapeHtml(b.label)}</span></label>`).join('')}</div></div>` : '';
    const dest = this.ui.dest === 'actor' && this.actor?.isOwner ? 'actor' : stashName ? 'stash' : 'actor';
    const destHTML = `<h4 class="t20tk-gr-sidehead">${ico('package')}Destino</h4><div class="t20tk-gr-radios">${stashName ? radio('dest', 'stash', 'Estoque do grupo', dest === 'stash') : ''}${this.actor?.isOwner ? radio('dest', 'actor', escapeHtml(this.actor.name.replace(/^\[[^\]]*\]\s*/, '')), dest === 'actor') : ''}</div>`;
    const division = totals ? `<h4 class="t20tk-gr-sidehead">${ico('coins')}Divisão</h4><ul class="t20tk-gr-kv">${kv('users', 'Por membro', members.length ? escapeHtml(formatTC(Math.floor(totals.coinsTC / members.length))) : '—', 'gold')}${kv('star', 'Riquezas', totals.riquezas ? escapeHtml(formatTC(totals.riquezas * 10)) : '—')}${kv('wand', 'Itens', `${totals.items} a entregar`)}</ul>` : '';
    const canDeliver = t && !this.delivered && (dest === 'stash' ? !!stashName : !!this.actor?.isOwner);
    const side = `<div class="t20tk-gr-sidebox" data-grupo-treasure>${roll}</div>${books}${t ? `<div data-grupo-treasure>${destHTML}</div>` : ''}${division}
      <span class="t20tk-gr-tabsfill"></span>
      ${t && !this.delivered ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary t20tk-gr-split-all" data-action="deliver" data-to="${dest}" ${canDeliver ? '' : 'disabled'}>${ico('check')}${dest === 'stash' ? 'Guardar no estoque' : `Dar a ${escapeHtml(this.actor?.name ?? '')}`}</button>` : ''}
      ${this.steps ? `<button type="button" class="t20tk-ui-button t20tk-gr-cancel" data-action="cancelSteps">${ico('x')}Cancelar passo a passo</button>` : ''}`;
    return { main: `${stepper}${this.#renderSteps()}${result}`, side, stats: [{ ico: 'skull', label: 'ND', value: this.ui.nd }, ...(totals ? [{ ico: 'coins', label: 'Rolado', value: formatTC(totals.coinsTC + totals.riquezas * 10), tone: 'gold' }] : [])] };
  }

  /** Passo a passo em andamento: o que já saiu e o dado da vez. */
  #renderSteps() {
    const st = this.steps;
    if (!st) return '';
    const done = st.steps.map(x => `<li class="t20tk-gr-item"><span class="t20tk-gr-item-ico">${ico('check')}</span><span class="t20tk-gr-item-text"><b>${escapeHtml(x.label)}</b><small>${ico('dice')}${escapeHtml(x.formula)} · ${escapeHtml(x.by)}</small></span><span class="t20tk-gr-price">${x.total}</span></li>`).join('');
    const p = st.pending;
    const now = p ? `<li class="t20tk-gr-item is-lead"><span class="t20tk-gr-item-ico">${ico('dice')}</span><span class="t20tk-gr-item-text"><b>Agora: ${escapeHtml(p.label)}</b><small>${escapeHtml(p.formula)}${st.user ? ` · esperando ${escapeHtml(st.rollerName)} rolar` : ''}</small></span>
        <span class="t20tk-gr-item-act"><button type="button" class="t20tk-ui-button" data-action="rollStep">${ico('dice')}${st.user ? 'Rolar no lugar' : 'Rolar'}</button></span></li>`
      : `<li class="t20tk-gr-item"><span class="t20tk-gr-item-text"><small>Montando o tesouro…</small></span></li>`;
    return `<section class="t20tk-gr-steps" data-grupo-steps><h4 class="t20tk-gr-sectitle">${ico('dice')}Passo a passo <span class="t20tk-count">${st.steps.length}</span></h4><ol class="t20tk-gr-items">${done}${now}</ol></section>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const el = this.element;
    // Busca de perícia: só esconde linhas, sem redesenhar (mantém o foco no campo).
    const search = el.querySelector('input[name="skillSearch"]');
    const applySearch = () => {
      const words = searchWords(this.ui.skillSearch);
      el.querySelectorAll('.t20tk-gr-table tbody tr[data-label]').forEach(tr => { tr.hidden = !matchesWords(words, tr.dataset.label); });
    };
    search?.addEventListener('input', ev => { this.ui.skillSearch = ev.target.value; applySearch(); });
    applySearch();
    // Laços: roda do mouse aproxima, arrastar move; Enter numa linha abre o laço.
    const svg = el.querySelector('[data-lacos-graph] svg');
    if (svg) {
      const toSvg = ev => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
      svg.addEventListener('wheel', ev => { ev.preventDefault(); const p = toSvg(ev); this.#zoomBonds(svg, ev.deltaY < 0 ? 0.88 : 1.14, p.x, p.y); }, { passive: false });
      let drag = null;
      svg.addEventListener('pointerdown', ev => { if (ev.target.closest('.t20tk-gr-link')) return; drag = { x: ev.clientX, y: ev.clientY, view: [...(this.ui.bondView ?? [0, 0, Number(svg.dataset.size), Number(svg.dataset.size)])] }; svg.setPointerCapture(ev.pointerId); });
      svg.addEventListener('pointermove', ev => {
        if (!drag) return;
        // viewBox com 'meet': a escala é a do lado que limita (largura ou altura).
        const k = Math.max(drag.view[2] / (svg.clientWidth || 1), drag.view[3] / (svg.clientHeight || 1));
        this.ui.bondView = [drag.view[0] - (ev.clientX - drag.x) * k, drag.view[1] - (ev.clientY - drag.y) * k, drag.view[2], drag.view[3]];
        svg.setAttribute('viewBox', this.ui.bondView.join(' '));
      });
      svg.addEventListener('pointerup', () => { drag = null; });
      svg.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.closest('.t20tk-gr-link')) ev.target.closest('.t20tk-gr-link').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    }
    el.querySelector('select[name="bondExtra"]')?.addEventListener('change', ev => { if (ev.target.value) { this.ui.bondExtra = ev.target.value; this.ui.bondEdit = ev.target.value; this.render(); } });
    el.querySelector('[data-lacos-editor]')?.addEventListener('change', async ev => {
      const row = ev.target.closest('[data-lacos-to]');
      if (!row || !this.actor) return;
      const feelings = Object.fromEntries(AXES.map(a => [a.id, row.querySelector(`[name="${a.id}"]`)?.value ?? '']));
      const note = row.querySelector('[name="note"]')?.value ?? '';
      await this.#run(() => saveBond(this.actor, row.dataset.lacosTo, { feelings, note }));
    });
    el.querySelector('[data-grupo-settings]')?.addEventListener('change', async ev => {
      if (ev.target.name === 'name') await setGroup({ name: ev.target.value });
      else if (ev.target.name === 'vitals') await setGroup({ vitals: ev.target.value });
      else if (ev.target.name === 'folder') await this.#run(async () => (await import('../atalhos/grupo-pasta.js')).linkFolder(ev.target.value));
      else if (ev.target.name === 'confirmGive') await setGroup({ confirmGive: ev.target.value === 'true' });
    });
    el.querySelectorAll('[data-grupo-treasure]').forEach(box => box.addEventListener('change', ev => {
      const t = ev.target;
      if (t.name === 'count') this.ui.count = Math.max(1, Math.min(20, Math.floor(Number(t.value) || 1)));
      else if (t.name) this.ui[t.name] = t.value;
      if (['stepMode', 'stepUser', 'dest', 'nd'].includes(t.name)) this.render();
    }));
    el.querySelector('[data-grupo-books]')?.addEventListener('change', async ev => {
      const t = ev.target;
      if (t.name === 'book') await this.#run(() => setBooks({ [t.value]: t.checked }));
    });
    el.querySelector('[data-grupo-gmtools]')?.addEventListener('change', ev => {
      const t = ev.target;
      if (t.name === 'testSkill') this.ui.testSkill = t.value;
      else if (t.name === 'testCd') this.ui.testCd = t.value;
      else if (t.name === 'testMode') this.ui.testMode = t.value;
      else if (t.name === 'testSecret') this.ui.testSecret = t.checked;
      else if (t.name === 'testWho') this.ui.testWho = [...el.querySelectorAll('[name="testWho"]:checked')].map(i => i.value);
    });
    el.querySelector('select[name="giveTo"]')?.addEventListener('change', ev => { this.ui.giveTo = ev.target.value; });
    el.querySelector('input[name="coins"]')?.addEventListener('change', ev => { this.ui.coins = Math.max(0, Number(ev.target.value) || 0); });
    // Arrastar ficha de personagem: na área da configuração ou direto na linha de retratos (só o mestre).
    if (game.user?.isGM) for (const drop of el.querySelectorAll('[data-grupo-drop], [data-grupo-drop-row]')) {
      drop.addEventListener('dragover', ev => { ev.preventDefault(); drop.classList.add('is-over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
      drop.addEventListener('drop', async ev => {
        ev.preventDefault();
        drop.classList.remove('is-over');
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        if (data?.type !== 'Actor' || !data.uuid) return;
        const actor = await fromUuid(data.uuid);
        try { await addMember(actor); } catch (e) { ui.notifications.warn(e.message); }
      });
    }
  }

  _onFirstRender() {
    const relevant = doc => {
      const actor = doc?.documentName === 'Actor' ? doc : doc?.parent?.documentName === 'Actor' ? doc.parent : null;
      if (!actor) return false;
      const g = getGroup();
      return g.members.includes(actor.id) || g.stashId === actor.id || this.actor?.id === actor.id;
    };
    let timer = null;
    const refresh = doc => { if (!relevant(doc)) return; clearTimeout(timer); timer = setTimeout(() => this.rendered && this.render(), 100); };
    for (const hook of ['updateActor', 'createItem', 'deleteItem', 'updateItem']) this._hooks.push([hook, Hooks.on(hook, refresh)]);
  }

  _onClose(options) {
    this.steps?.close({ cancel: true });
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  async #run(fn) {
    try { return await fn(); }
    catch (error) {
      if (error?.cancelled) { ui.notifications.info(`Grupo: ${error.message}`); return null; }
      console.error('[T20 Toolkit] Grupo:', error); ui.notifications.error(`Grupo: ${error.message}`); return null;
    }
  }

  static #onView(event, target) { this.ui.view = target.dataset.view; this.render(); }

  static async #onAddPlayers() {
    const list = playerCharacters();
    if (!list.length) return ui.notifications.info('Nenhum jogador tem personagem atribuído.');
    const g = getGroup();
    await setGroup({ members: [...g.members, ...list.map(a => a.id)] });
  }

  /** Tirar do grupo (M3, Figma: Diálogos · Mestre e mundo, 274:264): mexe no mundo, então pede confirmação. */
  static async #onRemoveMember(event, target) {
    const id = target.dataset.id;
    const name = game.actors?.get(id)?.name?.replace(/^\[[^\]]*\]\s*/, '') ?? 'este personagem';
    const ok = await toolkitDialog().confirm({
      window: { title: 'Tirar do grupo', icon: 'fa-solid fa-users' },
      content: `<p>Tirar ${escapeHtml(name)} do grupo? A ficha continua no mundo, e você pode pôr de volta em Membros · Adicionar.</p>`,
      yes: { label: 'Tirar do grupo', icon: 'fa-solid fa-user-minus', default: true },
      no: { label: 'Cancelar' },
      rejectClose: false
    });
    if (ok) await removeMember(id);
  }
  static async #onCreateStash() { await this.#run(() => createStash()); this.render(); }

  static #onOpenActor(event, target) {
    const a = game.actors.get(target.dataset.id);
    // Shift+clique: seleciona o token na cena em vez de abrir a ficha.
    if (event?.shiftKey) {
      const t = a?.getActiveTokens?.()[0];
      if (t && (t.isOwner || game.user?.isGM)) { t.control({ releaseOthers: true }); return; }
    }
    if (a?.testUserPermission(game.user, 'LIMITED')) a.sheet?.render(true);
  }

  static #onRefresh() { return this.render(); }

  static #onSkillFilter(event, target) { this.ui.skillFilter = target.dataset.filter; this.render(); }
  static #onStashFilter(event, target) { this.ui.stashFilter = target.dataset.filter; this.render(); }

  /* Laços */
  static #onPickBond(event, target) { this.ui.bond = this.ui.bond === target.dataset.bond ? null : target.dataset.bond; this.render(); }
  static #onBondNpcs(event, target) { this.ui.bondNpcs = target.dataset.npcs === 'true'; this.ui.bondView = null; this.render(); }
  static #onBondZoom(event, target) {
    const svg = this.element.querySelector('[data-lacos-graph] svg');
    if (!svg) return;
    if (target.dataset.zoom === 'reset') { this.ui.bondView = null; return this.render(); }
    this.#zoomBonds(svg, target.dataset.zoom === 'in' ? 0.8 : 1.25);
  }
  static #onEditBond(event, target) {
    if (this.actor?.id !== target.dataset.from) {
      const a = game.actors.get(target.dataset.from);
      if (a?.isOwner) this.actor = a;
    }
    this.ui.bondEdit = target.dataset.to;
    this.ui.bondExtra = target.dataset.to;
    this.render().then(() => this.element?.querySelector(`[data-lacos-to="${target.dataset.to}"]`)?.scrollIntoView({ block: 'center' }));
  }
  static async #onRemoveBond(event, target) {
    const a = game.actors.get(target.dataset.from);
    const empty = Object.fromEntries(AXES.map(x => [x.id, '']));
    await this.#run(() => saveBond(a, target.dataset.to, { feelings: empty, note: '' }));
    this.ui.bond = null;
    this.render();
  }
  static #onNewBond() {
    this.ui.bondEdit = this.ui.bondEdit || true;
    this.render().then(() => this.element?.querySelector('[data-lacos-editor]')?.scrollIntoView({ block: 'start' }));
  }

  /** Aproxima (f < 1) ou afasta (f > 1) o gráfico em torno de um ponto (centro, ou o mouse). */
  #zoomBonds(svg, f, cx = null, cy = null) {
    const size = Number(svg.dataset.size) || 600;
    const [x, y, w, h] = (this.ui.bondView ?? [0, 0, size, size]).map(Number);
    const nw = Math.min(size * 2, Math.max(size / 4, w * f)), nh = nw * (h / w);
    const px = cx ?? x + w / 2, py = cy ?? y + h / 2;
    this.ui.bondView = [px - (px - x) * (nw / w), py - (py - y) * (nh / h), nw, nh].map(v => Math.round(v * 10) / 10);
    svg.setAttribute('viewBox', this.ui.bondView.join(' '));
  }

  static #onSkillSort(event, target) {
    const by = target.dataset.by;
    const cur = this.ui.skillSort ?? { by: 'label', dir: 1 };
    // Perícia começa em A→Z; números começam do maior.
    this.ui.skillSort = cur.by === by ? { by, dir: -cur.dir } : { by, dir: by === 'label' ? 1 : -1 };
    this.render();
  }

  /** "Pedir teste" na linha: pedido simples, sem CD, para todos os membros e com a rolagem à vista. CD secreta e quem rola ficam nas ações do mestre (Membros). */
  static async #onRowTest(event, target) {
    const ids = groupMembers().map(m => m.id);
    await this.#run(() => requestTest({ skill: target.dataset.skill, cd: '', actorIds: ids, secret: false, rollMode: 'publicroll' }));
  }

  static async #onCoins(event, target) {
    if (!this.actor) return;
    const input = this.element.querySelector('input[name="coins"]');
    const tc = toTC(Number(input?.value) || this.ui.coins);
    if (!(tc > 0)) return ui.notifications.info('Informe quanto em T$.');
    this.ui.coins = 0;
    await this.#run(() => stash({ op: target.dataset.dir, actorId: this.actor.id, tc }));
    this.render();
  }

  static async #onSplit() {
    const done = await this.#run(() => (game.user.isGM ? splitCoins() : requestSplit()));
    if (done) ui.notifications.info(done.share ? `Cada membro recebeu ${formatTC(done.share)}.` : 'Não há dinheiro suficiente para dividir.');
  }

  #qty(side, id) {
    const q = this.element.querySelector(`[data-grupo-qty="${side}-${id}"]`);
    return q ? Math.max(1, Math.floor(Number(q.value) || 1)) : null;
  }

  static async #onStore(event, target) {
    if (!this.actor) return;
    await this.#run(() => stash({ op: 'store', actorId: this.actor.id, itemId: target.dataset.id, qty: this.#qty('store', target.dataset.id) }));
  }

  static async #onTake(event, target) {
    if (!this.actor) return;
    await this.#run(() => stash({ op: 'take', actorId: this.actor.id, itemId: target.dataset.id, qty: this.#qty('take', target.dataset.id) }));
  }

  static async #onRollTreasure(event, target) {
    if (this.steps) return;
    target.disabled = true;
    const step = game.user?.isGM && this.ui.stepMode === 'passo';
    if (step) {
      this.treasure = null;
      this.steps = new TreasureSteps({ userId: this.ui.stepUser || null, onChange: () => { if (this.rendered) this.render(); } });
      this.render();
    }
    const steps = this.steps;
    const r = await this.#run(() => rollTreasure({ nd: this.ui.nd, kind: this.ui.kind, count: this.ui.count, ...(step ? { roll: steps.roll } : {}) }));
    if (step) { this.steps = null; steps.close(); }
    if (r) {
      this.treasure = r;
      this.delivered = null;
      await this.#run(() => postTreasure(r, { actor: this.actor }));
    }
    this.render();
  }

  static async #onRollStep(event, target) {
    target.disabled = true;
    await this.#run(() => this.steps?.rollHere());
  }

  static #onCancelSteps() { this.steps?.close({ cancel: true }); }

  static #onPickChoice(event, target) {
    const e = this.treasure?.rolls?.[Number(target.dataset.roll)]?.entries?.[Number(target.dataset.entry)];
    if (e?.kind === 'choice') e.pick = Number(target.dataset.pick);
    this.render();
  }

  static async #onDeliver(event, target) {
    if (!this.treasure || this.delivered) return;
    target.disabled = true;
    const done = await this.#run(() => deliverTreasure(this.treasure, { actor: target.dataset.to === 'actor' ? this.actor : null }));
    if (done) this.delivered = done;
    this.render();
  }

  static async #onRole(event, target) {
    const taken = groupMembers().filter(m => m.id !== target.dataset.id).map(roleOf);
    await this.#run(() => chooseRole(game.actors.get(target.dataset.id), { taken }));
  }

  static async #onGoal(event, target) { await this.#run(() => openGoal(game.actors.get(target.dataset.id))); }

  static async #onHero(event, target) { await this.#run(() => openHero(game.actors.get(target.dataset.id))); this.render(); }
  static async #onDbBonds(event, target) { await this.#run(() => openBonds(game.actors.get(target.dataset.id))); this.render(); }
  static async #onHeroSession() { await this.#run(() => startSession()); this.render(); }
  static async #onIndole(event, target) { await this.#run(() => openIndole(game.actors.get(target.dataset.id))); this.render(); }
  static async #onLeader() { await this.#run(() => openLeader()); this.render(); }
  static async #onBasePM(_e, target) {
    const actor = game.actors.get(target.dataset.id), pool = basePoolNow();
    const n = await toolkitDialog().prompt({
      window: { title: `PM da base: ${actor?.name ?? ''}` }, content: `<div class="form-group"><label>PM</label><input type="number" name="n" min="1" max="${pool.left}" value="1"></div><p class="hint">Restam ${pool.left}.</p>`,
      ok: { label: 'Usar', callback: (_ev, button) => Number(button.form.elements.n.value) || 0 }, rejectClose: false
    });
    if (n) await this.#run(() => drawBasePM(actor, n));
    this.render();
  }
  static async #onIndoleSession() { await this.#run(() => indoleSession()); this.render(); }
  static async #onRoleplay(event, target) { await this.#run(() => rewardRoleplay(game.actors.get(target.dataset.id))); }
  static async #onReputation(event, target) { await this.#run(() => openReputation(target.dataset.id ?? '')); this.render(); }

  static async #onRest() { await this.#run(() => restGroup()); }

  static async #onRequestTest() {
    const ids = this.ui.testWho ?? groupMembers().map(m => m.id);
    await this.#run(() => requestTest({ skill: this.ui.testSkill, cd: this.ui.testCd, actorIds: ids, secret: this.ui.testSecret, rollMode: this.ui.testMode }));
  }

  static async #onGive(event, target) {
    if (!this.actor || !this.ui.giveTo) return;
    const out = await this.#run(() => transfer({ fromId: this.actor.id, toId: this.ui.giveTo, itemId: target.dataset.id, qty: this.#qty('store', target.dataset.id) }));
    if (out?.pending) ui.notifications.info(`Grupo: oferta enviada (${out.label}). Espere o aceite no chat.`);
  }

  static async #onGiveCoins() {
    if (!this.actor || !this.ui.giveTo) return;
    const input = this.element.querySelector('input[name="coins"]');
    const tc = toTC(Number(input?.value) || this.ui.coins);
    if (!(tc > 0)) return ui.notifications.info('Informe quanto em T$ no campo acima.');
    this.ui.coins = 0;
    const out = await this.#run(() => transfer({ fromId: this.actor.id, toId: this.ui.giveTo, tc }));
    if (out?.pending) ui.notifications.info(`Grupo: oferta enviada (${out.label}). Espere o aceite no chat.`);
    this.render();
  }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openGrupo({ actor = null, view = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const existing = foundry.applications.instances.get('t20tk-grupo');
  if (existing) {
    if (actor) existing.actor = actor;
    if (view) existing.ui.view = view;
    if (existing.rendered) { existing.render(); return reopen(existing); }
    return reopen(existing);
  }
  const app = new GrupoApp({ actor, view, ...hostedWide() });
  await present(app);
  return app;
}
