/**
 * Viagem e perigos: a jornada pelos ermos, os perigos em andamento e o acampamento numa janela para o grupo todo.
 * Abre pela janela Grupo e, para o mestre, pelo Painel do Mestre (aba Perigos). O estado fica nos cartões do chat.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { chanceOf } from '../core/skill-test.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { toolkitDialog } from '../ui/dialog.js';
import { button, kvList, note, primary, sceneHead, segments, sideHead } from '../ui/cenas.js';
import { pressCard } from '../mestre/cartao-acoes.js';
import { WEATHER } from '../mestre/cenario-rules.js';
import { currentDC, failures, playedThisRound, roundOf, successes } from '../perigos/estendido-rules.js';
import { editExtended, rollExtended } from '../perigos/estendido-actions.js';
import { COMPLEX, actionsOf } from '../perigos/complexos-rules.js';
import { actComplex, closeRound, endComplex } from '../perigos/complexos-actions.js';
import { GROUPS } from '../perigos/perigos-rules.js';
import { CAMP, CAMP_COST, CAMP_DC } from '../dragao/cenas-rules.js';
import { startCamp } from '../dragao/cenas-actions.js';
import { groupMembers } from '../grupo/grupo-actions.js';
import { ATTR_ICON } from '../barra/barra-rules.js';
import { DISTANCES, TERRAIN_NAMES, arrival, campCount, missing, normalizeTrip, pathOf, skillCards, tripTitle } from './viagem-rules.js';
import { askTrip, callPlayers, currentCamp, currentTrip, nextDay, runningHazards, useComplex, useHazard } from './viagem-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const ID = 't20tk-viagem';
const TABS = [['viagem', 'Viagem', 'map'], ['perigos', 'Perigos', 'skull'], ['acampamento', 'Acampamento', 'flame']];
const LISTS = [['Armadilhas', 'target'], ['Ambiente', 'flame'], ['Área de Tormenta', 'zap'], ['Doenças', 'flask'], ['Maldições', 'moon'], ['Complexos', 'skull']];
const CAMP_ICON = { cacar: 'target', barricadas: 'hammer', feras: 'paw', vigia: 'eye', artilharia: 'target', infantaria: 'swords' };
const SAVE = { refl: 'Reflexos', fort: 'Fortitude', vont: 'Vontade' };
const ENDED = { sucesso: 'O grupo chegou.', falha: 'Três falhas: o grupo chega exausto.', encerrado: 'O mestre encerrou a viagem.' };
const ACTOR_KEYS = { for: 'Força', des: 'Destreza', int: 'Inteligência' };
const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const actorOf = uuid => { const d = globalThis.fromUuidSync?.(uuid); return d?.actor ?? (d?.system ? d : null); };
const br = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

export class ViagemApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-viagem-app'], tag: 'section',
    window: { title: 'Viagem e perigos', icon: 'fa-solid fa-map', resizable: true }, position: { width: 1200, height: 840 },
    actions: {
      openTab: ViagemApp.#onTab, list: ViagemApp.#onList, pick: ViagemApp.#onPick, allSkills: ViagemApp.#onAll, roll: single(ViagemApp.#onRoll),
      start: single(ViagemApp.#onStart), march: single(ViagemApp.#onMarch), undo: single(ViagemApp.#onUndo), endTrip: single(ViagemApp.#onEndTrip), camp: ViagemApp.#onCampTab,
      use: single(ViagemApp.#onUse), act: single(ViagemApp.#onAct), ask: single(ViagemApp.#onAsk), endHazard: single(ViagemApp.#onEndHazard), resolve: single(ViagemApp.#onResolve), hazard: ViagemApp.#onPickHazard,
      makeCamp: single(ViagemApp.#onMakeCamp), activity: ViagemApp.#onActivity, rollCamp: single(ViagemApp.#onRollCamp), night: single(ViagemApp.#onNight), endCamp: single(ViagemApp.#onEndCamp),
      t20nav: onNavigate, theme: onTheme, openSheet: ViagemApp.#onOpenSheet
    }
  };

  constructor({ actor = null, tab = 'viagem', marked = [], ...options } = {}) {
    super(options);
    this.actor = actor;
    this.marked = marked;
    this.ui = { tab, list: 'Armadilhas', skill: null, all: false, who: null, hazard: null, activity: null };
    this._hooks = [];
  }

  /** De quem é a vez: a pessoa escolhida, o personagem do usuário ou o primeiro que ele controla e ainda não rolou. */
  #who(list, done = () => false) {
    const mine = list.map(p => ({ ...p, actor: actorOf(p.uuid) })).filter(p => p.actor?.isOwner);
    return { mine, now: mine.find(p => p.uuid === this.ui.who) ?? mine.find(p => p.actor.id === game.user.character?.id && !done(p.uuid)) ?? mine.find(p => !done(p.uuid)) ?? mine[0] ?? null };
  }
  #whoSelect(mine, now) {
    return mine.length < 2 ? '' : `<label class="t20tk-vg-as">Quem age <select name="who">${mine.map(p => `<option value="${escapeHtml(p.uuid)}"${p === now ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></label>`;
  }

  async _renderHTML() {
    const gm = !!game.user?.isGM, trip = currentTrip(), t = trip?.t ?? null, info = normalizeTrip(t?.trip) ?? null;
    const view = this.ui.tab === 'perigos' ? this.#hazards(gm) : this.ui.tab === 'acampamento' ? this.#camp(gm, info) : this.#trip(gm, trip, info);
    const about = !t ? 'Atravesse os ermos, enfrente perigos e monte acampamento.' : t.ended ? ENDED[t.ended]
      : `Viagem ${(DISTANCES[t.need] ?? '').toLowerCase()} · ${TERRAIN_NAMES[t.cd] ?? `CD ${t.cd}`}${info.weather ? ` · ${WEATHER[info.weather]?.label ?? info.weather}` : ''}. O grupo precisa de ${t.need} sucessos antes de ${t.maxFails} falhas.`;
    const me = gm ? null : this.actor ?? game.user.character;
    const tabs = `<div class="t20tk-es-tabs t20tk-vg-tabs" role="tablist">${TABS.map(([id, label, icon]) => `<button type="button" role="tab" data-action="openTab" data-tab="${id}" aria-pressed="${this.ui.tab === id}" aria-selected="${this.ui.tab === id}">${ico(icon)}${label}</button>`).join('')}</div>`;
    const body = `<div class="t20tk-cn-body">${tabs}${view.main}</div>`;
    return toolFrame({
      tool: 'viagem', extra: 't20tk-eng t20tk-cn t20tk-viagem', actor: me ?? false, eyebrow: '', title: t ? tripTitle(info) : 'Viagem e perigos', subtitle: escapeHtml(view.subtitle ?? about),
      stats: [{ ico: 'moon', label: 'Dias', value: info ? (info.days ? `${Math.min(info.day, info.days)}/${info.days}` : info.day) : 0 }, { ico: 'check', label: 'Sucessos', value: t ? `${successes(t)}/${t.need}` : 0 }, { ico: 'skull', label: 'Falhas', value: t ? `${failures(t)}/${t.maxFails}` : 0 }]
    }, view.side ? `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${body}</div><aside class="t20tk-gr-side t20tk-vg-side" data-region="side">${view.side}</aside></div>` : `<div class="t20tk-gr-col">${body}</div>`);
  }

  /* ---------- viagem ---------- */

  #trip(gm, trip, info) {
    if (!trip) return { main: `<section class="t20tk-vg-empty"><span>${ico('map')}</span><b>Nenhuma viagem em andamento</b><p>${gm ? 'Escolha a distância e o terreno. O Toolkit conta os sucessos e as falhas do grupo.' : 'Quando o mestre começar uma viagem, ela aparece aqui.'}</p>${gm ? `<button type="button" class="t20tk-ui-button t20tk-gr-split-all" data-action="start">${ico('plus')} Começar viagem</button>` : ''}</section>` };
    const { t } = trip, dc = currentDC(t), done = uuid => playedThisRound(t, uuid);
    const { mine, now } = this.#who(t.actors, done);
    const waiting = t.actors.filter(a => !done(a.uuid)), path = pathOf({ ...t, trip: info }, now && !done(now.uuid) ? `Vez de ${now.name}` : waiting[0] ? `Vez de ${waiting[0].name}` : '');
    const fails = t.log.filter(e => !e.passed), last = fails.at(-1);
    const road = `<section class="t20tk-vg-road"><ol style="--n:${path.length}">${path.map((p, i) => `<li class="${p.state ? `is-${p.state}` : ''}${path[i + 1]?.state ? ' is-on' : ''}"${p.state === 'now' ? ' aria-current="step"' : ''}><i>${ico(p.icon)}</i><b>${escapeHtml(p.label)}</b><small>${escapeHtml(p.sub)}</small></li>`).join('')}</ol>
      <p class="t20tk-vg-fails"><b>Falhas</b>${Array.from({ length: t.maxFails }, (_, i) => `<i class="${i < fails.length ? 'is-on' : ''}">${i < fails.length ? ico('skull') : ''}</i>`).join('')}<span>${last ? `${escapeHtml(`${last.label} de ${last.name} tirou ${last.total}.`)}${last.lost ? ` Todos perderam ${last.lost} PV.` : ''}` : 'Nenhuma até agora.'}</span></p></section>`;
    let turn = '', action = '';
    if (!t.ended && now) {
      const played = done(now.uuid) && !gm, cards = skillCards(t, sheetSkills(now.actor), dc, { all: this.ui.all });
      const pick = cards.free.find(s => s.key === this.ui.skill) ?? cards.free[0] ?? null;
      const card = s => `<button type="button" class="t20tk-vg-skill" data-action="pick" data-key="${escapeHtml(s.key)}" aria-pressed="${s === pick}"${played ? ' disabled' : ''}>${ico(s.repeat ? 'refresh' : ATTR_ICON[now.actor.system?.pericias?.[s.key]?.atributo] ?? 'dice')}<span><b>${escapeHtml(s.label)}</b><small>${s.chance}% de chance${s.repeat ? ' · pode repetir' : ''}</small></span><em>${signed(s.value)}</em></button>`;
      const used = s => `<div class="t20tk-vg-skill is-used">${ico('lock')}<span><b>${escapeHtml(s.label)}</b><small>Já usada por ${escapeHtml(s.by.uuid === now.uuid ? (gm ? now.name : 'você') : s.by.name)}</small></span></div>`;
      turn = `${sceneHead('', gm || mine.length > 1 ? `Vez de ${now.name}` : 'Sua vez', `${roundOf(t)}ª rodada · CD ${dc}`)}${this.#whoSelect(mine, now)}
        ${played ? note('Você já fez o teste desta rodada. Espere os outros.') : ''}<div class="t20tk-vg-skills">${cards.free.map(card).join('')}${cards.used.map(used).join('')}</div>
        <p class="t20tk-vg-hint">Cada perícia só vale uma vez para o grupo. Sobrevivência pode repetir. ${cards.more > 0 || this.ui.all ? `<button type="button" class="t20tk-bz-link" data-action="allSkills">${this.ui.all ? 'Ver só as melhores' : `Ver mais ${cards.more}`}</button>` : ''}</p>`;
      action = primary({ icon: 'dice', text: pick ? `Rolar ${pick.label}` : 'Nenhuma perícia livre', disabled: played || !pick, data: { 'data-action': 'roll', 'data-key': pick?.key ?? '', 'data-uuid': now.uuid } });
    }
    const log = `${sceneHead('', 'Registro', `${t.log.length} teste${t.log.length === 1 ? '' : 's'}`)}${t.log.length ? `<ul class="t20tk-vg-log">${[...t.log].reverse().map(e => `<li data-ok="${e.passed}">${ico(e.passed ? 'check' : 'x')}<b>${escapeHtml(e.name)}</b><span>${escapeHtml(e.label)}</span><small>${e.total} contra CD ${e.cd}</small><em>${e.passed ? 'Sucesso' : 'Falha'}</em></li>`).join('')}</ul>` : note('Ninguém rolou ainda.')}`;
    const w = WEATHER[info.weather];
    const side = `${sideHead('map', 'Viagem')}${kvList([
      { ico: 'map', label: 'Distância', value: `${DISTANCES[t.need] ?? 'Outra'}, ${t.need} sucessos` }, { ico: 'target', label: 'Terreno', value: `${TERRAIN_NAMES[t.cd] ?? 'Outro'}, CD ${t.cd}` }, { ico: 'moon', label: 'Clima', value: w?.label ?? 'Bom tempo' },
      { ico: 'clock', label: 'Ritmo', value: info.perDay ? `${br(info.perDay)} km por dia` : '' }, { ico: 'home', label: 'Chegada', value: t.ended ? '' : arrival(info) }])}
      <p class="t20tk-vg-box" data-tone="warn">${ico('alert')}<span>Cada falha tira ${escapeHtml(t.damage || 'nada')} PV de todos. Com três, cada um perde 1 PM máximo por nível até o fim da aventura.</span></p>
      ${w ? `<p class="t20tk-vg-box">${ico('moon')}<span>${escapeHtml(`${w.label}: ${[w.perc ? `${w.perc} em Percepção` : '', w.noRanged ? 'ataques à distância impossíveis' : w.ranged ? `${w.ranged} em ataques à distância` : '', 'metade do ritmo'].filter(Boolean).join(', ')}.`.replace(/ -/g, ' −'))}</span></p>` : ''}
      <div class="t20tk-gr-side-fill"></div>
      ${gm ? `<div class="t20tk-gr-pair">${t.log.length ? button({ icon: 'undo', text: 'Tirar o último', data: { 'data-action': 'undo' }, title: 'Tira o último teste anotado' }) : ''}${t.ended ? '' : button({ icon: 'x', text: 'Encerrar', data: { 'data-action': 'endTrip' } })}</div>` : ''}
      ${t.ended ? (gm ? primary({ icon: 'plus', text: 'Começar outra viagem', data: { 'data-action': 'start' } }) : '')
        : `<div class="t20tk-gr-pair">${gm ? button({ icon: 'clock', text: 'Marcha forçada', data: { 'data-action': 'march' }, title: 'O dobro da distância por hora. Cada um testa Fortitude.' }) : ''}${button({ icon: 'flame', text: 'Acampar', data: { 'data-action': 'camp' } })}</div>${action}`}`;
    const left = missing(t);
    return { main: `${sceneHead('', 'Caminho', t.ended ? ENDED[t.ended] : `${left === 1 ? 'Falta 1 sucesso' : `Faltam ${left} sucessos`} para chegar`)}${road}${turn}${log}`, side };
  }

  /* ---------- perigos ---------- */

  #hazards(gm) {
    const live = runningHazards(), cur = live.find(x => x.message.id === this.ui.hazard) ?? live[0] ?? null;
    const roundText = s => `Rodada ${s.round + 1}${s.limit ? ` de ${Math.max(s.limit, s.round + 1)}` : ''}`;
    const block = ({ message, state }) => {
      const def = COMPLEX[state.id], goal = state.id === 'avalanche' ? 5 : def.wins ? state.need : 0;
      const rows = state.parts.map(p => {
        const did = state.pending.filter(r => r.uuid === p.uuid), r = did.at(-1), a = r && def.actions.find(x => x.id === r.action), actor = actorOf(p.uuid);
        const free = !p.out && !p.skip && (p.block || did.length < actionsOf(state, p.uuid));
        const skill = r?.key ? ACTOR_KEYS[r.key] ?? (actor ? sheetSkills(actor).find(s => s.key === r.key)?.label : '') ?? r.key : '';
        const result = p.out || p.skip ? '' : !r ? 'Falta agir' : a?.tests?.length ? `${r.total}${skill ? ` em ${skill}` : ''}` : 'Pronto';
        const to = r?.target ? state.parts.find(x => x.uuid === r.target)?.name : '';
        return `<li>${ico(p.out ? 'skull' : r ? 'check' : 'clock')}<b>${escapeHtml(p.name)}</b><span>${escapeHtml(p.out || (p.skip ? 'Perde a ação' : a ? `${a.label}${to && r.target !== p.uuid ? `: ${to}` : ''}` : ''))}</span>
          ${free && actor?.isOwner ? button({ icon: 'dice', text: 'Agir', data: { 'data-action': 'act', 'data-id': message.id, 'data-uuid': p.uuid } }) : `<small>${escapeHtml(result)}</small>`}
          ${goal ? `${segments(goal, p.wins, { tone: 'gold', label: `${p.wins} de ${goal}` })}<em>${p.wins} de ${goal}</em>` : ''}</li>`;
      }).join('');
      return `<section class="t20tk-vg-live"${cur?.message === message ? ' data-on' : ''}><header>${ico('skull')}<button type="button" data-action="hazard" data-id="${message.id}"><b>${escapeHtml(def.label)}</b></button><small>Perigo complexo · ND ${escapeHtml(String(def.nd))}</small></header><ul>${rows}</ul></section>`;
    };
    let pool = '';
    if (gm) {
      const rows = this.ui.list === 'Complexos' ? Object.entries(COMPLEX).map(([id, d]) => ({ id, label: d.label, nd: d.nd, text: d.goal, complex: true })).sort((a, b) => a.nd - b.nd)
        : GROUPS.find(([g]) => g === this.ui.list)[1].map(h => {
          const save = h.save ?? (h.track ? { key: h.track.key, cd: h.track.cd } : null);
          return { id: h.id, label: h.label, nd: h.nd, text: [h.via ?? '', (h.damage ?? '').replace(/\[(\w+)\]/g, ''), save ? `${SAVE[save.key] ?? save.key} CD ${save.cd}${save.effect === 'metade' ? ' reduz à metade' : ''}` : '', h.per ? `um teste por ${h.per}` : '', h.note ?? ''].filter(Boolean).join(' · '), side: h.find ? `Achar CD ${h.find} · Desarmar CD ${h.disarm}` : '' };
        });
      const total = GROUPS.reduce((n, [, l]) => n + l.length, 0) + Object.keys(COMPLEX).length;
      pool = `${sceneHead('', 'Usar um perigo', `${total} perigos`)}<div class="t20tk-es-tabs t20tk-vg-tabs" role="group" aria-label="Tipo de perigo">${LISTS.map(([id, icon]) => `<button type="button" data-action="list" data-list="${id}" aria-pressed="${this.ui.list === id}">${ico(icon)}${id}</button>`).join('')}</div>
        <ul class="t20tk-vg-pool" data-region="pool">${rows.map(r => `<li>${r.nd !== undefined ? `<i>ND ${escapeHtml(String(r.nd))}</i>` : ''}<span><b>${escapeHtml(r.label)}</b><small>${escapeHtml(r.text)}</small></span>${r.side ? `<em>${escapeHtml(r.side)}</em>` : ''}${button({ icon: 'plus', text: 'Usar', data: { 'data-action': 'use', 'data-id': r.id, 'data-complex': r.complex || null }, title: `Usar ${r.label}` })}</li>`).join('')}</ul>`;
    }
    const main = `${sceneHead('', 'Em andamento', cur ? roundText(cur.state) : '')}${live.length ? live.map(block).join('') : note(gm ? 'Nenhum perigo complexo em andamento. Escolha um abaixo.' : 'Nenhum perigo em andamento.')}${pool}`;
    if (!cur) return { main };
    const def = COMPLEX[cur.state.id], s = cur.state, wait = s.parts.filter(p => !p.out && !p.skip && !s.pending.some(r => r.uuid === p.uuid));
    return {
      main,
      side: `${sideHead('skull', def.label)}${kvList([{ ico: 'skull', label: 'Nível de desafio', value: def.nd }, { ico: 'clock', label: 'Rodada', value: roundText(s).replace('Rodada ', '') }, s.wave ? { ico: 'alert', label: 'Ondas', value: `CD ${s.wave}` } : null,
        ...def.actions.filter(a => a.cd).slice(0, 8).map(a => ({ ico: 'right', label: a.label, value: `CD ${a.cd}` }))])}
        <p class="t20tk-vg-box" data-tone="warn">${ico('alert')}<span>${escapeHtml(def.goal)}</span></p>
        ${wait.length ? `<p class="t20tk-vg-box">${ico('clock')}<span>${escapeHtml(wait.map(p => p.name).join(', '))} ainda não ${wait.length === 1 ? 'agiu' : 'agiram'}. Quem não rola não age nesta rodada.</span></p>` : ''}<div class="t20tk-gr-side-fill"></div>
        ${gm ? `<div class="t20tk-gr-pair">${button({ icon: 'dice', text: 'Pedir testes', disabled: !wait.length, data: { 'data-action': 'ask', 'data-id': cur.message.id }, title: 'Abre esta tela para quem ainda não agiu.' })}${button({ icon: 'x', text: 'Encerrar', data: { 'data-action': 'endHazard', 'data-id': cur.message.id } })}</div>${primary({ icon: 'check', text: `Resolver rodada ${s.round + 1}`, data: { 'data-action': 'resolve', 'data-id': cur.message.id } })}` : ''}`
    };
  }

  /* ---------- acampamento ---------- */

  #camp(gm, info) {
    const camp = currentCamp(), subtitle = `${info ? `Noite do ${info.day}º dia. ` : ''}Cada personagem pode melhorar o acampamento com uma atividade.`;
    if (!camp) return { subtitle, main: `<section class="t20tk-vg-empty"><span>${ico('flame')}</span><b>Nenhum acampamento montado</b><p>${gm ? 'Monte o acampamento para o grupo escolher as atividades da noite.' : 'O mestre monta o acampamento quando o grupo parar.'}</p>${gm ? `<button type="button" class="t20tk-ui-button t20tk-gr-split-all" data-action="makeCamp">${ico('flame')} Montar acampamento</button>` : ''}</section>` };
    const team = groupMembers().map(a => ({ uuid: a.uuid, name: a.name })), log = camp.state.who ?? [], did = uuid => log.some(w => w.uuid === uuid);
    const { mine, now } = this.#who(team, did), skills = now ? sheetSkills(now.actor) : [];
    const best = c => skills.filter(s => c.skills.includes(s.key) || (c.skills.includes('ofic') && /^of[ií]cio/i.test(s.label))).sort((a, b) => b.value - a.value)[0] ?? null;
    const pick = CAMP.find(c => c.id === this.ui.activity) ?? CAMP.find(c => c.id === 'infantaria'), locked = !now || (did(now.uuid) && !gm);
    const cards = CAMP.map(c => { const s = best(c); return `<button type="button" class="t20tk-vg-act" data-action="activity" data-id="${c.id}" aria-pressed="${c === pick}"${locked ? ' disabled' : ''}><b>${ico(CAMP_ICON[c.id])}${escapeHtml(c.label)}</b><small>${s ? `${escapeHtml(s.label)} ${signed(s.value)} · ${chanceOf(CAMP_DC, s.value)}%` : 'Sem a perícia'}</small><span>${escapeHtml(c.text(1).replace(/^./, x => x.toUpperCase()))}</span></button>`; }).join('');
    const rows = team.flatMap(p => { const list = log.filter(w => w.uuid === p.uuid); return list.length ? list : [p]; });
    const label = id => CAMP.find(c => c.id === id)?.label ?? '', s = pick && best(pick);
    return {
      subtitle,
      main: `${sceneHead('', gm || mine.length > 1 ? `Atividade de ${now?.name ?? 'ninguém'}` : 'Sua atividade', `Teste CD ${CAMP_DC} · a cada 10 acima, um passo melhor`)}${this.#whoSelect(mine, now)}<div class="t20tk-vg-acts">${cards}</div>
        ${sceneHead('', 'Grupo', campCount(team.filter(p => did(p.uuid)).length, team.length))}<ul class="t20tk-vg-log">${rows.map(w => `<li${w.id ? ` data-ok="${!!w.text}"` : ''}>${ico(!w.id ? 'clock' : w.text ? 'check' : 'x')}<b>${escapeHtml(w.name)}</b><span>${escapeHtml(label(w.id))}</span><small>${w.id ? escapeHtml(`${w.total}: ${w.text || 'sem efeito'}`) : 'Falta rolar'}</small></li>`).join('')}</ul>`,
      side: `${sideHead('flame', 'Acampamento')}${kvList([{ ico: 'coins', label: 'Custo por atividade', value: `T$ ${CAMP_COST.toLocaleString('pt-BR')}` }, { ico: 'target', label: 'Dificuldade', value: `CD ${CAMP_DC}` }, { ico: 'users', label: 'Personagens', value: team.length }])}
        <p class="t20tk-vg-box" data-tone="warn">${ico('alert')}<span>Cada atividade custa T$ ${CAMP_COST.toLocaleString('pt-BR')} e 8 horas. Quem falha perde os dois. (Revista T20 #17 p. 9)</span></p><div class="t20tk-gr-side-fill"></div>
        ${gm ? `<div class="t20tk-gr-pair">${info ? button({ icon: 'moon', text: 'Passar a noite', data: { 'data-action': 'night' } }) : ''}${button({ icon: 'x', text: 'Desfazer', data: { 'data-action': 'endCamp' }, title: 'Desfaz o acampamento' })}</div>` : ''}
        ${button({ icon: 'left', text: 'Voltar para a viagem', data: { 'data-action': 'openTab', 'data-tab': 'viagem' } })}
        ${primary({ icon: 'dice', text: s ? `Rolar ${s.label}` : 'Sem a perícia', disabled: locked || !s, data: { 'data-action': 'rollCamp', 'data-id': pick?.id, 'data-uuid': now?.uuid } })}`
    };
  }

  /* ---------- janela ---------- */

  _replaceHTML(result, content) {
    replaceKeepingPlace(content, result);
    if (this._wired) return;
    this._wired = true;
    content.addEventListener('change', ev => { if (ev.target.name === 'who') { Object.assign(this.ui, { who: ev.target.value, skill: null }); this.render(); } });
  }
  _onRender(...args) {
    super._onRender?.(...args);
    if (this._hooks.length) return;
    const soon = () => { clearTimeout(this._timer); this._timer = setTimeout(() => { if (this.rendered) this.render(); }, 80); };
    const mine = m => { if (m?.flags?.[MODULE_ID]) soon(); };
    this._hooks = [['createChatMessage', mine], ['updateChatMessage', mine], ['deleteChatMessage', mine], ['updateActor', soon]].map(([h, fn]) => [h, Hooks.on(h, fn)]);
  }
  _onClose(options) {
    clearTimeout(this._timer);
    for (const [h, id] of this._hooks) Hooks.off(h, id);
    this._hooks = [];
    super._onClose?.(options);
  }
  async #run(fn, target = null) {
    if (this._busy) return null;
    this._busy = true;
    if (target) target.disabled = true;
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Viagem:', error); ui.notifications.error(`Viagem: ${error.message}`); return null; }
    finally { this._busy = false; if (this.rendered) this.render(); }
  }
  #confirm(title, text) { return toolkitDialog().confirm({ window: { title }, content: `<p>${text}</p>`, rejectClose: false }); }

  static #onTab(_ev, b) { this.ui.tab = b.dataset.tab; this.render(); }
  static #onCampTab() { this.ui.tab = 'acampamento'; this.render(); }
  static #onList(_ev, b) { this.ui.list = b.dataset.list; this.render(); }
  static #onPick(_ev, b) { this.ui.skill = b.dataset.key; this.render(); }
  static #onAll() { this.ui.all = !this.ui.all; this.render(); }
  static #onActivity(_ev, b) { this.ui.activity = b.dataset.id; this.render(); }
  static #onPickHazard(_ev, b) { this.ui.hazard = b.dataset.id; this.render(); }
  static #onOpenSheet() { (this.actor ?? game.user.character)?.sheet?.render(true); }
  static #onStart(_ev, b) { return this.#run(async () => { if (await askTrip(this.marked)) { this.marked = []; Object.assign(this.ui, { skill: null, who: null }); } }, b); }
  static #onRoll(ev, b) { return this.#run(async () => { const r = await rollExtended(currentTrip().message, b.dataset.uuid, { key: b.dataset.key, event: ev }); if (r) Object.assign(this.ui, { skill: null, who: null }); }, b); }
  static #onUndo(_ev, b) { return this.#run(() => editExtended(currentTrip().message, { desfazer: true }), b); }
  static #onEndTrip(_ev, b) { return this.#run(async () => { if (await this.#confirm('Encerrar viagem', 'Encerrar a viagem sem resultado?')) await editExtended(currentTrip().message, { encerrar: true }); }, b); }
  static #onMarch(_ev, b) { return this.#run(() => useHazard('marcha'), b); }
  static #onUse(_ev, b) { return this.#run(() => ('complex' in b.dataset ? useComplex(b.dataset.id, this.marked) : useHazard(b.dataset.id)), b); }
  static #onAct(_ev, b) { return this.#run(() => actComplex(game.messages.get(b.dataset.id), b.dataset.uuid), b); }
  static #onResolve(_ev, b) { return this.#run(() => closeRound(game.messages.get(b.dataset.id)), b); }
  static #onEndHazard(_ev, b) { return this.#run(async () => { if (await this.#confirm('Encerrar perigo', 'Encerrar o perigo sem resultado?')) await endComplex(game.messages.get(b.dataset.id)); }, b); }
  static #onAsk(_ev, b) {
    const s = runningHazards().find(x => x.message.id === b.dataset.id)?.state;
    if (!s) return;
    const n = callPlayers(s.parts.filter(p => !p.out && !p.skip && !s.pending.some(r => r.uuid === p.uuid)).map(p => p.uuid), 'perigos');
    ui.notifications.info(n ? `Tela aberta para ${n} jogador${n === 1 ? '' : 'es'}.` : 'Nenhum jogador conectado controla quem falta agir.');
  }
  static #onMakeCamp(_ev, b) { return this.#run(async () => { await startCamp(); callPlayers(groupMembers().map(a => a.uuid), 'acampamento'); }, b); }
  static #onRollCamp(_ev, b) { return this.#run(async () => { if (await pressCard(currentCamp().message, b.dataset.id, { actor: actorOf(b.dataset.uuid) })) Object.assign(this.ui, { who: null }); }, b); }
  static #onEndCamp(_ev, b) { return this.#run(async () => { if (await this.#confirm('Desfazer acampamento', 'Desfazer o acampamento?')) await pressCard(currentCamp().message, 'fim'); }, b); }
  static #onNight(_ev, b) {
    return this.#run(async () => {
      if (!await nextDay(currentTrip().message)) return;
      const camp = currentCamp();
      if (camp) await pressCard(camp.message, 'fim');
      this.ui.tab = 'viagem';
    }, b);
  }
}

export async function openViagem({ actor = null, tab = null, uuids = [], list = null } = {}) {
  const old = foundry.applications.instances.get(ID);
  if (old) {
    if (tab) old.ui.tab = tab;
    if (list) old.ui.list = list;
    if (uuids.length) old.marked = uuids;
    if (actor) old.actor = actor;
    if (old.rendered) old.render();
    return reopen(old);
  }
  const app = new ViagemApp({ actor, tab: tab ?? 'viagem', marked: uuids, ...hostedWide() });
  if (list) app.ui.list = list;
  return present(app);
}
