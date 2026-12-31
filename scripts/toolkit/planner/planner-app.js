/**
 * Planejador de Personagem (fase 1: subir de nível e planejar níveis futuros).
 * Plano:    flags['t20-toolkit'].plan.levels[N] = { cls, picks: { [gainId]: uuid } }
 * Histórico: flags['t20-toolkit'].history[N] = { classId, classCreated, created: [itemIds], cls } (retro: true = registro de nível feito fora; ver retro-view.js)
 * Aplicar um nível: sobe system.niveis da classe (ou cria a classe), adiciona as habilidades
 * do nível pela tabela do livro e os poderes escolhidos. PV/PM o próprio sistema recalcula.
 */
import { planFlag, draftUpdate, flushDraft, isOwnDraft } from './plan-draft.js';
import { watchActor, batch, COMBAT_PATHS } from '../ui/live-refresh.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, actorClasses, arcanistPaths, actorLevel } from '../core/t20.js';
import { buildCasterProfiles, spellKeyData } from '../core/caster-rules.js';
import { getPlannerIndex } from '../core/spell-index.js';
import { classLevelMap, grantedAbilityKeys, CROSS_CLASS_SOURCES, isPowerOfClass } from '../core/class-levels.js';
import { crossClassExtra } from '../core/caster-context.js';
import { viaSlots, viaFlag, viaCtx, isAlmaLivrePick, almaLivre } from './cross-class.js';
import { devotionCheck, mustBeDevout } from '../core/gods.js';
import { classInfo, gainsAt, buildTimeline, fitPicks, evaluatePower, excludedPower } from './planner-rules.js';
import { sheetFacts, skillName } from './prereq-context.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { postCard } from '../ui/chat.js';
import { plural } from '../ui/components.js';
import { getTableRules } from '../core/table-rules.js';
import { distinctionChoices } from '../distincoes/distincoes-rules.js';
import { skillLabels, actorHasSkill } from './creation-view.js';
import { trainSkillsUpdate } from './skill-plan.js';
import { applyCreation, rollCreationAttributes, undoCreation, stepCreationAttribute, readCreation } from './creation-view.js';
import { withCustomCreations } from './custom-creations.js';
import { renderWizard, bindWizard, WIZARD_ACTIONS } from './creation-wizard.js';
import { renderLevelEditor, bindLevelEditor, LEVEL_ACTIONS, renderExtraPage, aumentoAttr, intSkillGain, missingChoices, levelUnmet, repeatedPicks } from './level-view.js';
import { powerChoice, powerChoiceLabel, writeChoice } from './power-choices.js';
import { scalingFor, applyScaling, undoScaling } from './scaling.js';
import { renderDoneLevel, RETRAIN_ACTIONS } from './retrain-view.js';
import { renderRetroLevel, renderRetroPage, bindRetro, looseItems, unrecordedLevels, RETRO_ACTIONS } from './retro-view.js';
import { renderPlanSheet, planSheetFoot, nextPreview, PLAN_SHEET_ACTIONS } from './plan-sheet-view.js';
import { levelMoment } from '../momentos/momentos.js';
import { toolkitDialog } from '../ui/dialog.js';

/** Ações que gravam várias vezes: a janela redesenha uma vez no fim. */
const inBatch = fn => function (event, target) { return batch(this, async () => { await flushDraft(this.actor); return fn.call(this, event, target); }); };

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
/** Nomes de todos os poderes do índice (só leitura), montados uma vez por índice e não a cada conferência. */
const powerKeys = new WeakMap();
const powerKeysOf = index => {
  let keys = powerKeys.get(index);
  if (!keys) powerKeys.set(index, keys = new Set(index.powers.map(p => p.key)));
  return keys;
};

export class PlannerApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-planner-app'],
    tag: 'section',
    window: { title: 'Planejador de Personagem', icon: 'fa-solid fa-route', resizable: true },
    position: { width: 1040, height: 760 },
    actions: {
      pickLevel: PlannerApp.#onPickLevel,
      apply: single(inBatch(PlannerApp.#onApply)),
      undo: single(inBatch(PlannerApp.#onUndo)),
      clearLevel: PlannerApp.#onClearLevel,
      rollAttributes: single(PlannerApp.#onRollAttributes),
      attrStep: PlannerApp.#onAttrStep,
      addExtra: single(inBatch(PlannerApp.#onAddExtra)),
      removeExtra: single(inBatch(PlannerApp.#onRemoveExtra)),
      applyCreation: single(inBatch(PlannerApp.#onApplyCreation)),
      openBuscador: PlannerApp.#onOpenBuscador,
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: PlannerApp.#onOpenSheet,
      ...WIZARD_ACTIONS,
      ...LEVEL_ACTIONS,
      ...RETRAIN_ACTIONS,
      ...RETRO_ACTIONS,
      ...PLAN_SHEET_ACTIONS
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-planner-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.selected = null;
    this._hooks = [];
  }

  get title() { return this.actor ? `Planejador — ${this.actor.name}` : 'Planejador de Personagem'; }

  /* ---------- dados ---------- */

  async _prepareContext() {
    // Criações próprias (raça, poderes, itens) entram no índice desta janela como se viessem do compêndio.
    this.baseIndex ??= await getPlannerIndex();
    this.index = withCustomCreations(this.baseIndex, readCreation(this.actor));
    const actor = this.actor;
    const classes = actorClasses(actor);
    const current = classes.reduce((s, c) => s + c.level, 0);
    const pf = planFlag(actor);
    const plan = { ...pf.levels };
    const retro = pf.retro ?? {};
    const history = actor?.getFlag?.(MODULE_ID, 'history') ?? {};
    const timeline = buildTimeline(classes.map(c => ({ name: c.name, level: c.level })), plan);
    for (const row of timeline) {
      if (row.done || !row.cls) continue;
      const { gains } = gainsAt(row.cls, row.classLevel);
      if (gains.length) plan[row.level] = fitPicks(plan[row.level], gains);
      // Perícia por Inteligência só vale enquanto o Aumento de Inteligência está no nível.
      const e = plan[row.level];
      if (e.intSkills?.length && !Object.values(e.picks ?? {}).some(u => aumentoAttr(this.index.powerByUuid.get(u)?.name ?? '') === 'int')) plan[row.level] = { ...e, intSkills: [] };
    }
    // Níveis já aplicados também podem ser abertos (ver o que entrou e retreinar).
    if (this.selected === null || !(this.selected >= 1 && this.selected <= 20)) this.selected = Math.min(current + 1, 20);
    const lastApplied = Math.max(0, ...Object.keys(history).map(Number).filter(n => n <= current));
    this.ctxData = { classes, current, plan, retro, history, timeline, lastApplied };
    return this.ctxData;
  }

  /**
   * Contexto de pré-requisitos no nível de personagem `level` (ficha + o que foi planejado antes).
   * `classesThen` ({ classe: nível }): no retreino, os níveis de classe que o personagem tinha naquele nível.
   */
  prereqContext(level, { classesThen = null } = {}) {
    const c = this.ctxData;
    const actor = this.actor;
    const own = classesThen ?? Object.fromEntries(c.classes.map(x => [x.key, x.level]));
    const facts = sheetFacts(actor);
    const { skills, owned } = facts;
    const powers = new Set(owned.map(p => p.key));
    // Perícia que ainda falta escolher (ficha sem criação, Treinamento em Perícia ou Inteligência no plano): conferir, não "falta".
    let skillsPending = !c.current;
    for (const row of c.timeline) {
      if (row.done || row.level > level || !row.cls) continue;
      own[fold(row.cls)] = row.classLevel;
      const { gains } = gainsAt(row.cls, row.classLevel);
      const same = row.level === level;
      for (const [id, uuid] of Object.entries(c.plan[row.level]?.picks ?? {})) {
        // Do próprio nível só vale o caminho da classe (Montaria, no 5º de cavaleiro): os poderes são escolhidos ao mesmo tempo.
        const pw = same && !gains.some(g => g.id === id && g.kind === 'path') ? null : this.index.powerByUuid.get(uuid);
        if (!pw) continue;
        powers.add(pw.key);
        owned.push(pw);
        if (pw.key === 'treinamento em pericia') skillsPending = true;
      }
      // As habilidades fixas do nível entram junto com ele e já contam, como o próprio nível.
      for (const g of gains) if (g.kind === 'ability') powers.add(fold(g.item));
    }
    // Perícias de Inteligência planejadas em níveis anteriores também contam.
    for (const row of c.timeline) {
      if (row.done || row.level >= level) continue;
      for (const key of c.plan[row.level]?.intSkills ?? []) {
        skills.add(skillName(globalThis.CONFIG?.T20?.pericias?.[key]?.label ?? skillLabels()[key] ?? key));
      }
    }
    const attributes = Object.fromEntries(Object.entries(actor?.system?.atributos ?? {}).map(([k, v]) => [k, Number(v?.value) || 0]));
    // Aumento de Atributo planejado em níveis anteriores já conta para os pré-requisitos.
    for (const row of c.timeline) {
      if (row.done || row.level >= level) continue;
      for (const uuid of Object.values(c.plan[row.level]?.picks ?? {})) {
        const a = aumentoAttr(this.index.powerByUuid.get(uuid)?.name ?? '');
        if (a) attributes[a] = (attributes[a] ?? 0) + 1;
        if (a === 'int' && !c.plan[row.level]?.intSkills?.length) skillsPending = true;
      }
    }
    // Variantes contam como a classe básica (HA p. 21); poderes que dão habilidades de outra classe contam como tê-las.
    const ownClasses = Object.entries(own).map(([name, lv]) => ({ name, level: lv }));
    const classLevels = classLevelMap(ownClasses);
    for (const k of grantedAbilityKeys([...powers])) powers.add(k);
    const profiles = buildCasterProfiles({ classes: ownClasses, arcanistPaths: arcanistPaths(actor), extra: crossClassExtra(actor, ownClasses), god: actor?.system?.detalhes?.divindade });
    return {
      ...facts, god: facts.god || (c.current ? '' : undefined), skillsPending, casters: profiles,
      attributes, classLevels, ownClasses: Object.keys(own), totalLevel: level, powers, maxCircle: Math.max(0, ...profiles.map(p => p.maxCircle)),
      race: [...(actor?.items ?? [])].find(i => i.type === 'race')?.name ?? '',
      knownPowerNames: powerKeysOf(this.index)
    };
  }

  /** Poderes que podem ocupar "Poder de <classe>": da classe indicada na tabela + gerais. */
  powerOptions(cls, powerClass) {
    const key = fold(powerClass || cls);
    return {
      // "Aumento de Atributo" é poder de classe com subtipo "Geral": vale para qualquer classe.
      cls: this.index.powers.filter(p => p.tipo === 'classe' && (isPowerOfClass(p.subtipo, key) || p.subtipo === 'geral') && !excludedPower(cls, p.key)),
      general: this.index.powers.filter(p => p.tipo === 'geral'),
      distinction: getTableRules().distinctions ? distinctionChoices(this.index.powers, { originals: getTableRules().oldDistinctions }) : []
    };
  }

  /** Habilidade de classe pelo nome: primeiro na própria classe, depois na classe básica da variante. */
  findAbility(cls, name) {
    const keys = [fold(cls), fold(classInfo(cls)?.variantOf ?? '')].filter(Boolean);
    for (const k of keys) {
      const hit = this.index.powers.find(p => p.tipo === 'ability' && p.key === fold(name) && p.subtipo === k);
      if (hit) return hit;
    }
    return this.index.powers.find(p => p.tipo === 'ability' && p.key === fold(name)) ?? null;
  }

  ownsPower(name) {
    return [...(this.actor?.items ?? [])].some(i => i.type === 'poder' && fold(i.name) === fold(name));
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const c = this.ctxData;
    const who = this.actor ? `Nível ${c.current}${c.classes.length ? ' · ' + c.classes.map(x => `${escapeHtml(x.name)} ${x.level}`).join(' / ') : ''}` : '';
    const frame = { tool: 'planner', extra: 't20tk-pl', actor: this.actor, who, eyebrow: 'Personagem', title: 'Planejador', subtitle: c?.current ? 'Planeje os próximos níveis e aplique um por vez.' : 'Crie o personagem do zero e planeje os próximos níveis.' };
    if (!this.actor) return toolFrame(frame, '<p class="t20tk-bz-empty">Abra pela ficha do personagem para criar e planejar os níveis.</p>');
    // Herói do Figma: retrato no anel, nome, etiquetas (raça, origem, devoção, classes, plano) e PV, PM, Defesa e níveis.
    const a = this.actor;
    const sys = a.system ?? {};
    const race = a.items.find(i => i.type === 'race')?.name;
    const origin = a.items.find(i => i.type === 'origem' || i.type === 'origin')?.name;
    const god = sys.detalhes?.divindade;
    const planned = Object.keys(c.plan ?? {}).filter(k => Number(k) > c.current).length;
    const top = Math.max(c.current, ...Object.keys(c.plan ?? {}).map(Number).filter(n => n > 0));
    frame.title = a.name.replace(/^\[[^\]]*\]\s*/, '');
    frame.eyebrow = 'Planejador';
    frame.portrait = a.img && !a.img.includes('mystery-man') ? a.img : '';
    frame.chips = [race ? { ico: 'user', text: race } : null, origin ? { ico: 'star', text: origin } : null, god ? { ico: 'sun', text: `Devoto de ${god}` } : null,
      ...c.classes.map(x => ({ ico: 'swords', text: `${x.name} ${x.level}` })), top > c.current ? { ico: 'up', text: `Plano até o ${top}` } : null].filter(Boolean);
    frame.stats = [
      { ico: 'heart', label: 'PV', value: Number(sys.attributes?.pv?.max) || 0 },
      { ico: 'mana', label: 'PM', value: Number(sys.attributes?.pm?.max) || 0 },
      { ico: 'shield', label: 'Defesa', value: Number(sys.attributes?.defesa?.value) || 0 },
      { ico: 'scroll', label: 'Níveis', value: `${c.current + planned}/20`, tone: 'gold' }
    ];
    if (this.#creating()) return toolFrame({ ...frame, extra: 't20tk-pl t20tk-pl--wz' }, renderWizard(this));
    const nav = this.#renderLevelNav();
    // Figma: os botões do rodapé de cada página (Aplicar, Registrar, Desfazer…) vão para o fim do painel Prévia.
    let editor = this.#renderEditor();
    let actions = this.page === 'folha' ? planSheetFoot(this) : '';
    // Qualquer <footer> com a classe t20tk-lv-foot, com outras classes ou atributos em qualquer ordem.
    editor = editor.replace(/<footer\b[^>]*\bt20tk-lv-foot\b[^>]*>([\s\S]*?)<\/footer>/, (m, inner) => { actions = inner; return ''; });
    // A Folha do plano já é a lista dos níveis: sem a Jornada ao lado.
    return toolFrame({ ...frame, extra: 't20tk-pl t20tk-pl--wz' }, `<div class="t20tk-wz t20tk-pl3${this.page === 'folha' ? ' is-sheet' : ''}">
      <nav class="t20tk-wz-nav" aria-label="Jornada"><p class="t20tk-wz-navtitle">${ico('map')}Jornada</p><ol class="t20tk-lv-nav">${nav}</ol>${this.#renderRetroNav()}${this.#renderExtraNav()}</nav>
      <section class="t20tk-wz-main">${this.#renderTabs()}<div class="t20tk-wz-body t20tk-pl-editor">${editor}</div></section>
      <aside class="t20tk-gr-side t20tk-pl-side">${this.#renderSide()}${actions ? `<span class="t20tk-gr-tabsfill"></span><div class="t20tk-pl-actions">${actions}</div>` : ''}</aside>
    </div>`);
  }

  /** Abas do Figma (Subir de nível, Criar personagem, Retreino, Registro retroativo) e as setas de nível. */
  #renderTabs() {
    const c = this.ctxData;
    const sel = this.selected;
    const row = c.timeline.find(r => r.level === sel);
    const active = this.page === 'retro' || (row?.done && !c.history[sel]) ? 'retro' : this.page === 'extra' ? 'extra' : this.page === 'folha' ? 'folha' : row?.done ? 'retreino' : 'subir';
    const next = Math.min(20, c.current + 1);
    const hasRetro = !!(looseItems(this).length || unrecordedLevels(c).length);
    const tab = (id, label, icon, attrs, off = false) => `<button type="button" role="tab" ${attrs} aria-pressed="${active === id}" ${off ? 'disabled' : ''}>${ico(icon)}${label}</button>`;
    const prev = sel > 1 ? `<button type="button" class="t20tk-ui-button t20tk-eng-new" data-action="pickLevel" data-level="${sel - 1}">${ico('left')}Nível ${sel - 1}</button>` : '';
    const after = sel < 20 ? `<button type="button" class="t20tk-ui-button t20tk-eng-new" data-action="pickLevel" data-level="${sel + 1}">${ico('right')}Nível ${sel + 1}</button>` : '';
    return `<div class="t20tk-gr-tabsrow t20tk-pl-tabs"><div class="t20tk-es-tabs" role="tablist">
        ${tab('subir', 'Subir de nível', 'up', `data-action="pickLevel" data-level="${next}"`, c.current >= 20)}
        ${tab('folha', 'Folha do plano', 'scroll', 'data-action="psPage"')}
        ${tab('criar', 'Criar personagem', 'user', 'data-action="pickLevel" data-level="1"', c.current > 0)}
        ${tab('retreino', 'Retreino', 'refresh', `data-action="pickLevel" data-level="${Math.max(1, c.current)}"`, c.current < 1)}
        ${tab('retro', 'Registro retroativo', 'clock', 'data-action="rtrPage"', !hasRetro)}
      </div><span class="t20tk-gr-tabsfill"></span>${this.page ? '' : `${prev}${after}`}</div>`;
  }

  /** Painel Prévia (Figma): PV, PM e Defesa, atributos e avisos dos níveis que ainda pedem escolha. */
  #renderSide() {
    const sys = this.actor.system ?? {};
    // Figma: PV e PM de hoje → no próximo nível, com o quanto sobe; sem próximo nível, o valor atual.
    const next = nextPreview(this);
    const bar = (icon, label, v, max, tone, to = null) => `<div class="t20tk-grim-bar t20tk-pl-bar" data-tone="${tone}"><span>${ico(icon)}<b>${label}</b><b>${to ? `${max} → ${to}<small class="t20tk-pl-up">+${to - max}</small>` : `${v}${max ? ` / ${max}` : ''}`}</b></span><i><em style="width:${to ? Math.round((max / to) * 100) : max ? Math.min(100, Math.round((v / max) * 100)) : 100}%"></em>${to ? `<em class="is-gain" style="width:${100 - Math.round((max / to) * 100)}%"></em>` : ''}</i></div>`;
    const pv = sys.attributes?.pv ?? {}, pm = sys.attributes?.pm ?? {};
    const ATTR = [['for', 'FOR', 'str'], ['des', 'DES', 'dex'], ['con', 'CON', 'heart'], ['int', 'INT', 'int'], ['sab', 'SAB', 'eye'], ['car', 'CAR', 'crown']];
    const attrs = ATTR.map(([k, l, i]) => {
      const v = Number(sys.atributos?.[k]?.value ?? sys.atributos?.[k]?.mod ?? 0) || 0;
      const up = next?.attr[k];
      return `<span class="t20tk-pl-attr${up ? ' is-up' : ''}">${ico(i)}<b>${v >= 0 ? '+' : ''}${v}</b><small>${l}</small>${up ? `<small class="t20tk-pl-upnote">+1 no nv ${up}</small>` : ''}</span>`;
    }).join('');
    const missing = this._navMissing ?? [];
    const avisos = missing.length
      ? `<div class="t20tk-pl-missing">${ico('alert')}<p><b>${missing.length === 1 ? `Nível ${missing[0]}` : plural(missing.length, 'nível', 'níveis')}</b> ainda ${missing.length === 1 ? 'pede' : 'pedem'} escolha ou registro${missing.length > 1 ? `: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : '.'}` : '.'}</p>
        ${missing[0] === this.selected ? '' : `<button type="button" class="t20tk-ui-button" data-action="pickLevel" data-level="${missing[0]}">Ir para o nível ${missing[0]}</button>`}</div>`
      : `<p class="t20tk-gr-callout t20tk-golpe-ok">${ico('check')}Nenhuma escolha pendente no plano.</p>`;
    // O que falta vem primeiro; sem pendência, o aviso de que está tudo certo fica no fim.
    return `${missing.length ? avisos : ''}<h4 class="t20tk-gr-sidehead t20tk-pl-head">${ico('star')}Prévia</h4>
      ${bar('heart', 'PV', Number(pv.value) || 0, Number(pv.max) || 0, 'pv', next?.planned ? next.pv : null)}
      ${bar('mana', 'PM', Number(pm.value) || 0, Number(pm.max) || 0, 'pm', next?.planned && next.pm > (Number(pm.max) || 0) ? next.pm : null)}
      ${bar('shield', 'Defesa', Number(sys.attributes?.defesa?.value) || 0, 0, 'def')}
      <h4 class="t20tk-gr-sidehead t20tk-pl-head">${ico('dice')}Atributos</h4>
      <div class="t20tk-pl-attrs">${attrs}</div>
      <button type="button" class="t20tk-ui-button t20tk-pl-src" data-action="psSources">${ico('sliders')}Atributos por fonte</button>
      ${missing.length ? '' : avisos}`;
  }

  #creating() { return this.selected === 1 && this.ctxData.current === 0; }

  /** Lista de níveis à esquerda (estilo PF2e Leveler): número, classe, o que ganha e se falta escolha. */
  #renderLevelNav() {
    const c = this.ctxData;
    const KIND = { power: 'Poder', path: 'Caminho', ability: 'Habilidade', spells: 'Magias', note: 'Nota' };
    this._navMissing = []; // níveis que pedem escolha ou registro (para os avisos da Prévia)
    return c.timeline.map(r => {
      const sel = r.level === this.selected && !this.page;
      const hist = c.history[r.level];
      const creation = r.level === 1 && c.current === 0;
      let title, sub = '', status = '';
      if (r.done && !hist) { const d = c.retro[r.level]; title = d?.cls ? `${d.cls} ?` : 'Na ficha'; sub = 'sem registro · dizer de onde veio'; status = 'missing'; }
      else if (r.done) { title = hist?.creation ? 'Criação' : hist?.cls ? `${hist.cls}${hist.classLevel ? ` ${hist.classLevel}` : ''}` : 'Na ficha'; sub = hist?.creation && hist?.cls ? `${hist.cls} · na ficha` : hist?.retro ? 'na ficha · registrado' : 'na ficha'; status = 'done'; }
      else if (creation) { title = 'Criação'; sub = 'raça, origem, classe…'; status = 'next'; }
      else if (r.cls) {
        const g = gainsAt(r.cls, r.classLevel);
        title = `${r.cls} ${r.classLevel}`;
        sub = [...new Set(g.gains.map(x => KIND[x.kind]).filter(Boolean))].join(', ') || 'só o nível';
        const picks = c.plan[r.level]?.picks ?? {};
        const ig = intSkillGain(this, r.level);
        const missing = g.gains.some(x => ['power', 'path'].includes(x.kind) && !picks[x.id]) || ig.picks.length < ig.want
          || viaSlots(this, r.level, r, c.plan[r.level]).some(x => !picks[x.id])
          || missingChoices(this, r.level, [...g.gains, ...viaSlots(this, r.level, r, c.plan[r.level])]).length > 0
          || levelUnmet(this, r.level).length > 0 || repeatedPicks(this, r.level).length > 0;
        status = missing ? 'missing' : 'ok';
      } else { title = 'Sem classe'; sub = r.level === c.current + 1 ? 'próximo nível' : 'sem plano'; status = r.level === c.current + 1 ? 'next' : 'empty'; }
      if (status === 'missing') this._navMissing.push(r.level);
      return `<li><button type="button" data-action="pickLevel" data-level="${r.level}" aria-current="${sel ? 'step' : 'false'}" data-state="${status}" title="${escapeHtml(`${title}: ${sub}`)}">
        <span class="t20tk-wz-dot">${String(r.level).padStart(2, '0')}</span><span class="t20tk-lv-copy"><b>${escapeHtml(title)}</b><small>${escapeHtml(sub)}</small></span><i class="t20tk-lv-status" data-state="${status}"></i></button></li>`;
    }).join('');
  }

  /** Registro retroativo: aparece enquanto houver nível sem registro ou poder da ficha sem origem. */
  #renderRetroNav() {
    const c = this.ctxData;
    const n = looseItems(this).length;
    if (!n && !unrecordedLevels(c).length) return '';
    return `<button type="button" class="t20tk-wz-navlink t20tk-xg-nav ${this.page === 'retro' ? 'is-on' : ''}" data-action="rtrPage">⟲ De onde veio${n ? ` <span class="t20tk-count">${n}</span>` : ''}</button>`;
  }

  #renderExtraNav() {
    if (getTableRules().extraGains === 'off') return '';
    const n = (this.actor.getFlag(MODULE_ID, 'extraGains') ?? []).length;
    return `<button type="button" class="t20tk-wz-navlink t20tk-xg-nav ${this.page === 'extra' ? 'is-on' : ''}" data-action="lvExtraPage">★ Ganhos extras${n ? ` <span class="t20tk-count">${n}</span>` : ''}</button>`;
  }

  #renderEditor() {
    if (this.page === 'folha') return renderPlanSheet(this);
    if (this.page === 'extra') return renderExtraPage(this);
    if (this.page === 'retro') return renderRetroPage(this);
    const c = this.ctxData;
    const level = this.selected;
    const row = c.timeline.find(r => r.level === level);
    if (!row) return '';
    if (level === 1 && c.current === 0) return '';
    if (row.done && !c.history[level]) return renderRetroLevel(this);
    if (row.done) return renderDoneLevel(this);
    return renderLevelEditor(this);
  }

  devotionNoteHtml(clsName) { return this.#devotionNote(clsName); }

  /* ---------- ganhos fora da progressão (regra da mesa) ---------- */

  canExtraGain() {
    const mode = getTableRules().extraGains;
    return mode === 'all' ? !!this.actor?.isOwner : mode === 'gm' ? !!game.user?.isGM : false;
  }

  /** Ao entrar numa classe nova: devoção obrigatória (clérigo, druida, paladino) ou proibida (usurpador). */
  #devotionNote(clsName) {
    const god = this.actor.system?.detalhes?.divindade ?? '';
    const race = this.actor.items.find(i => i.type === 'race')?.name ?? '';
    const classes = [...actorClasses(this.actor).map(c => c.name), clsName].map(n => ({ name: n, variantOf: classInfo(n)?.variantOf ?? null }));
    const required = mustBeDevout([{ name: clsName, variantOf: classInfo(clsName)?.variantOf ?? null }]);
    if (fold(clsName) === 'usurpador' && god) return `<p class="t20tk-bz-warn">Usurpador não pode ter devoção: o personagem é devoto de ${escapeHtml(god)}.</p>`;
    if (required && !god) return `<p class="t20tk-bz-warn">${escapeHtml(required)} precisa ser devoto: escolha um deus na ficha (campo Divindade) e um poder concedido.</p>`;
    if (god && required) {
      const r = devotionCheck({ god, race, classes, rules: getTableRules() });
      if (r.level === 'block') return `<p class="t20tk-bz-warn">${escapeHtml(r.reason)}</p>`;
    }
    return '';
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    const root = this.element;
    if (this.#creating()) { bindWizard(this, root); return; }
    bindLevelEditor(this, root);
    bindRetro(this, root);
    root.querySelector('[aria-pressed="true"][data-action="pickLevel"]')?.scrollIntoView?.({ block: 'nearest' });
  }

  _onFirstRender() {
    // O rascunho do próprio Planejador já foi desenhado na hora do clique (plan-draft.js).
    watchActor(this, { ignore: COMBAT_PATHS, skip: (hook, doc, changed, options, userId) => hook === 'updateActor' && isOwnDraft(options, userId) });
  }

  _onClose(options) {
    flushDraft(this.actor);
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  async #clear(level) {
    await draftUpdate(this, { [`flags.${MODULE_ID}.plan.levels.-=${level}`]: null });
  }

  /* ---------- ações ---------- */

  static async #onAddExtra() {
    if (!this.canExtraGain()) return;
    const actor = this.actor;
    const x = this.extra ?? {};
    const reason = this.element.querySelector('input[name="extraReason"]')?.value ?? x.reason ?? '';
    const KIND = { geral: 'Poder geral', classe: 'Poder de classe', concedido: 'Poder concedido', distincao: 'Poder de distinção', origem: 'Poder de origem', complicacao: 'Complicação', pericia: 'Perícia treinada', atributo: '+1 em atributo' };
    const level = actorClasses(actor).reduce((s, c) => s + c.level, 0);
    let entry = null;
    const update = {};
    if (x.type === 'pericia') {
      const labels = skillLabels();
      const label = labels[x.value] ?? x.value;
      const tr = trainSkillsUpdate(actor.system?.pericias ?? {}, [x.value], labels);
      Object.assign(update, tr.update);
      entry = { type: 'pericia', key: tr.trained[0] ?? x.value, label, ...(tr.created.length ? { created: true } : {}) };
    } else if (x.type === 'atributo') {
      const cur = Number(actor.system?.atributos?.[x.value]?.base) || 0;
      update[`system.atributos.${x.value}.base`] = cur + 1;
      entry = { type: 'atributo', key: x.value, label: `+1 em ${x.value.toUpperCase()}` };
    } else {
      const doc = await fromUuid(x.value);
      if (!doc) return;
      const data = game.items.fromCompendium(doc);
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.extraGain`, true);
      if (doc.type === 'magia') {
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.learnedBy`, 'poder'); // não é magia de classe
        foundry.utils.mergeObject(data, spellKeyData(actor.system?.attributes?.conjuracao));
      }
      // Escolha dentro do poder (Familiar → qual animal...): mesma regra da página do nível.
      const spec = powerChoice(this.index.powerByUuid.get(x.value));
      const choice = spec && x.sub ? { value: x.sub, label: powerChoiceLabel(spec, x.sub, this.index, skillLabels()) } : null;
      if (choice) writeChoice(data, choice, MODULE_ID);
      const variantDoc = choice && spec.kind === 'variant' ? await fromUuid(choice.value) : null;
      let variantId = null;
      if (variantDoc) {
        const vd = game.items.fromCompendium(variantDoc);
        foundry.utils.setProperty(vd, `flags.${MODULE_ID}.extraGain`, true);
        [{ id: variantId }] = await actor.createEmbeddedDocuments('Item', [vd]);
      }
      // Poder de outra classe dado por um poder da ficha (Cavaleiro Sagrado, Diferentão...): guarda a fonte.
      const def = x.type === 'classe' && x.via ? CROSS_CLASS_SOURCES[x.via] : null;
      if (def) foundry.utils.setProperty(data, `flags.${MODULE_ID}.via`, viaFlag(def, { subtipo: doc.system?.subtipo }));
      const [item] = await actor.createEmbeddedDocuments('Item', [data]);
      const name = choice ? `${doc.name} (${choice.label})` : doc.name;
      entry = { type: x.type, itemId: item?.id, ...(variantId ? { variantId } : {}), label: def ? `${name} (por ${def.name})` : name, img: doc.img };
    }
    entry = { ...entry, kindLabel: KIND[x.type], reason, level, by: game.user?.name ?? '' };
    const list = [...(actor.getFlag(MODULE_ID, 'extraGains') ?? []), entry];
    await actor.update({ ...update, [`flags.${MODULE_ID}.extraGains`]: list });
    await postCard(actor, { tool: 'planner', tone: 'success', title: 'Ganho fora da progressão', subtitle: `${actor.name} · ${KIND[x.type]}`, items: [{ name: entry.label, img: entry.img }], note: reason ? `Motivo: ${reason}` : '' });
    this.extra = { type: x.type, value: '', sub: '', reason: '' };
    this.render();
  }

  static async #onRemoveExtra(event, target) {
    if (!this.canExtraGain()) return;
    const actor = this.actor;
    const list = [...(actor.getFlag(MODULE_ID, 'extraGains') ?? [])];
    const [g] = list.splice(Number(target.dataset.index), 1);
    if (!g) return;
    const update = { [`flags.${MODULE_ID}.extraGains`]: list };
    // Registrado retroativamente: o item já estava na ficha antes; só perde a marca de ganho extra.
    if (g.retro) {
      const item = g.itemId ? actor.items.get(g.itemId) : null;
      await Promise.all([item?.update({ [`flags.${MODULE_ID}.-=source`]: null, [`flags.${MODULE_ID}.-=extraGain`]: null }), actor.update(update)]);
      return this.render();
    }
    if (g.type === 'pericia') update[g.created ? `system.pericias.-=${g.key}` : `system.pericias.${g.key}.treinado`] = g.created ? null : false;
    if (g.type === 'atributo') update[`system.atributos.${g.key}.base`] = (Number(actor.system?.atributos?.[g.key]?.base) || 0) - 1;
    await Promise.all([g.itemId ? actor.items.get(g.itemId)?.delete() : null, g.variantId ? actor.items.get(g.variantId)?.delete() : null, actor.update(update)]);
    this.render();
  }

  static #onPickLevel(event, target) { this.selected = Number(target.dataset.level); this.browse = null; this.page = null; this.render(); }

  /** Aplica o nível planejado (o botão do cartão de subida de nível no chat). Pede a mesma confirmação da janela. */
  applyLevel(level) { return batch(this, async () => { await flushDraft(this.actor); return PlannerApp.#onApply.call(this, null, { dataset: { level: String(level) } }); }); }

  static async #onClearLevel(event, target) { await this.#clear(Number(target.dataset.level)); }

  static async #onApply(event, target) {
    const actor = this.actor;
    const c = this.ctxData;
    const level = Number(target.dataset.level);
    if (!actor?.isOwner || level !== c.current + 1) return;
    const row = c.timeline.find(r => r.level === level);
    const entry = c.plan[level] ?? {};
    const g = gainsAt(row.cls, row.classLevel);
    const slots = viaSlots(this, level, row, entry);
    const missing = [...g.gains, ...slots].filter(x => (x.kind === 'power' || x.kind === 'path') && !entry.picks?.[x.id]).map(x => x.label);
    const ig = intSkillGain(this, level);
    if (ig.picks.length < ig.want) missing.push(`${ig.want - ig.picks.length} perícia(s) por Inteligência`);
    missing.push(...missingChoices(this, level, [...g.gains, ...slots]));
    const summary = [];
    const ctx = this.prereqContext(level);
    // Poder de outra classe: nível efetivo da fonte (vaga extra) ou da Alma Livre (vaga normal).
    const viaOf = {};
    for (const x of slots) { const p = this.index.powerByUuid.get(entry.picks?.[x.id]); if (p) viaOf[x.id] = { def: x.def, p }; }
    for (const x of g.gains) {
      const p = x.kind === 'power' ? this.index.powerByUuid.get(entry.picks?.[x.id]) : null;
      if (p && isAlmaLivrePick(this, ctx, p, x.powerClass || row.cls)) viaOf[x.id] = { def: almaLivre, p };
    }
    const slotIds = new Set([...g.gains, ...slots].map(x => x.id)); // vaga de fonte removida deixa escolha órfã no plano
    const unmet = Object.entries(entry.picks ?? {}).filter(([gid, u]) => u && slotIds.has(gid)).map(([gid, u]) => [gid, this.index.powerByUuid.get(u)])
      .filter(([gid, p]) => p && evaluatePower(p, viaOf[gid] ? viaCtx(ctx, viaOf[gid].def, p) : ctx).status === 'missing')
      .map(([, p]) => p);
    // Pré-requisito que falta tem de ser cumprido antes (poder, perícia ou Aumento em nível anterior).
    if (unmet.length) return ui.notifications.warn(`Antes do ${level}º nível, cumpra os pré-requisitos de: ${unmet.map(p => p.name).join(', ')}.`);
    const again = repeatedPicks(this, level);
    if (again.length) return ui.notifications.warn(`Troque antes o poder repetido: ${again.map(x => `${x.p.name} já está ${x.where}`).join(', ')}.`);
    const ok = await toolkitDialog().confirm({
      window: { title: `Aplicar ${level}º nível` },
      content: `<p>Subir <b>${escapeHtml(actor.name)}</b> para o ${level}º nível como <b>${escapeHtml(row.cls)} ${row.classLevel}</b>?</p>
        ${missing.length ? `<p>Ainda sem escolha: ${missing.map(x => escapeHtml(x)).join(', ')}. Você pode adicionar depois pela ficha.</p>` : ''}`,
      rejectClose: false
    });
    // A mesma janela pode ter sido confirmada duas vezes: só vale se a ficha ainda está no nível anterior.
    if (!ok || actorLevel(actor) + 1 !== level) return;
    const created = [];
    let classId = null, classCreated = false, scaled = [], saved = false;
    try {
      // 1) Classe
      const existing = c.classes.find(x => fold(x.name) === fold(row.cls));
      if (existing) {
        await existing.item.update({ 'system.niveis': existing.level + 1 });
        classId = existing.id;
      } else {
        const ref = this.index.classes.find(x => x.key === fold(row.cls));
        if (!ref) throw new Error(`Classe ${row.cls} não encontrada nos compêndios.`);
        const data = game.items.fromCompendium(await fromUuid(ref.uuid));
        foundry.utils.setProperty(data, 'system.niveis', 1);
        foundry.utils.setProperty(data, 'system.inicial', c.classes.length === 0);
        const [cls] = await actor.createEmbeddedDocuments('Item', [data]);
        classId = cls.id; classCreated = true;
      }
      summary.push(`${row.cls} ${row.classLevel}`);
      // 2) Habilidades do nível e escolhas
      const uuids = [];
      for (const gain of [...g.gains, ...slots]) {
        let uuid = null;
        if (gain.kind === 'ability' && !this.ownsPower(gain.item)) uuid = this.findAbility(row.cls, gain.item)?.uuid;
        if ((gain.kind === 'power' || gain.kind === 'path') && entry.picks?.[gain.id]) uuid = entry.picks[gain.id];
        if (!uuid) continue;
        // Escolha dentro do poder (Familiar → qual animal, Foco em Arma → qual arma...)
        const spec = gain.kind === 'power' ? powerChoice(this.index.powerByUuid.get(uuid)) : null;
        const sub = spec ? entry.sub?.[gain.id] ?? '' : '';
        const choice = sub ? { value: sub, label: powerChoiceLabel(spec, sub, this.index, skillLabels()) } : null;
        uuids.push({ uuid, via: viaOf[gain.id] ? viaFlag(viaOf[gain.id].def, viaOf[gain.id].p) : null, choice });
        if (choice && spec.kind === 'variant') uuids.push({ uuid: sub, via: null, choice: null });
      }
      const choiceName = d => { const v = d.flags?.[MODULE_ID]?.choice; return v ? `${d.name} (${uuids.find(u => u.choice?.value === v)?.choice?.label ?? v})` : d.name; };
      const toCreate = (await Promise.all(uuids.map(async u => [await fromUuid(u.uuid), u]))).filter(([doc]) => doc).map(([doc, { via, choice }]) => {
        const data = game.items.fromCompendium(doc);
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.plannerLevel`, level);
        if (via) foundry.utils.setProperty(data, `flags.${MODULE_ID}.via`, via);
        if (choice) writeChoice(data, choice, MODULE_ID);
        return data;
      });
      if (toCreate.length) {
        const docs = await actor.createEmbeddedDocuments('Item', toCreate);
        created.push(...docs.map(d => d.id));
        summary.push(...docs.map(choiceName));
      }
      // 2b) Habilidades que crescem com o nível (Ataque Furtivo +2d6, Fúria +3…): troca o valor no item que já existe.
      const scaling = scalingFor(actor, row.cls, row.classLevel);
      scaled = await applyScaling(scaling);
      for (const s of scaling) summary.push(s.patch.changed ? `${s.item.name}: ${s.step.from.at(-1)} → ${s.step.to}` : `${s.item.name}: ajuste à mão para ${s.step.to}`);
      // 3) Perícias novas pelo Aumento de Atributo (Inteligência)
      const labels = skillLabels();
      const newSkills = ig.picks.filter(k => !actorHasSkill(actor, k, labels));
      if (newSkills.length) summary.push(...newSkills.map(k => `Treinado em ${labels[k] ?? k}`));
      const tr = trainSkillsUpdate(actor.system?.pericias ?? {}, newSkills, labels);
      const trained = tr.trained;
      await actor.update({
        ...tr.update,
        [`flags.${MODULE_ID}.history.${level}`]: { cls: row.cls, classLevel: row.classLevel, classId, classCreated, created, trained, customSkills: tr.created, scaled },
        [`flags.${MODULE_ID}.plan.levels.-=${level}`]: null
      });
      saved = true;
      const createdDocs = created.map(id => actor.items.get(id)).filter(Boolean);
      await postCard(actor, {
        flags: levelMoment(actor, level, `${row.cls} ${row.classLevel}`),
        tool: 'planner', tone: 'success', title: `${level}º nível`, subtitle: `${actor.name} · ${row.cls} ${row.classLevel}`,
        itemsTitle: 'Adicionado à ficha', items: [...createdDocs.map(d => ({ name: choiceName(d), img: d.img })), ...scaling.map(s => ({ name: s.patch.changed ? `${s.item.name}: ${s.step.from.at(-1)} → ${s.step.to}` : `${s.item.name}: ${s.step.to} (ajuste à mão)`, img: s.item.img })), ...newSkills.map(k => ({ name: `Treinado em ${labels[k] ?? k}` }))],
        note: g.gains.some(x => x.kind === 'spells') ? 'Escolha as magias novas no Buscador.' : ''
      });
      this.selected = Math.min(level + 1, 20);
      if (g.gains.some(x => x.kind === 'spells')) game.t20Toolkit?.buscador?.open({ actor, closeWhenDone: true });
    } catch (error) {
      console.error('[T20 Toolkit] Planejador:', error);
      if (saved) { ui.notifications.warn(`O nível foi aplicado, mas o cartão no chat falhou: ${error.message}`); return; }
      // Parou no meio: volta a ficha, senão ela ficaria com o nível e sem como desfazer.
      try {
        await undoScaling(actor, scaled);
        const ids = [...created, ...(classCreated ? [classId] : [])].filter(id => actor.items.get(id));
        if (ids.length) await actor.deleteEmbeddedDocuments('Item', ids);
        const cls = classCreated ? null : actor.items.get(classId);
        if (cls) await cls.update({ 'system.niveis': row.classLevel - 1 });
      } catch (undoError) { console.error('[T20 Toolkit] Planejador:', undoError); }
      ui.notifications.error(`Não foi possível aplicar o nível: ${error.message}`);
    }
  }

  static async #onUndo(event, target) {
    const actor = this.actor;
    const level = Number(target.dataset.level);
    const h = this.ctxData.history[level];
    if (!h || !actor?.isOwner) return;
    const ok = await toolkitDialog().confirm({
      window: { title: `Desfazer ${level}º nível` },
      content: h.creation ? '<p>Desfazer a criação? Remove raça, classe e poderes adicionados e volta atributos e perícias.</p>' : `<p>Remover os itens adicionados no ${level}º nível e voltar ${escapeHtml(h.cls)} um nível?</p>`,
      rejectClose: false
    });
    // Confirmado duas vezes: o histórico deste nível já saiu, então não há mais nada para desfazer.
    if (!ok || !actor.getFlag(MODULE_ID, 'history')?.[level]) return;
    if (h.creation) {
      await undoCreation(actor, h, { [`flags.${MODULE_ID}.history.-=${level}`]: null });
      this.selected = 1;
      return;
    }
    const ids = (h.created ?? []).filter(id => actor.items.get(id));
    if (h.classCreated && actor.items.get(h.classId)) ids.push(h.classId);
    const cls = h.classCreated ? null : actor.items.get(h.classId);
    await undoScaling(actor, h.scaled ?? []);
    await Promise.all([
      ids.length ? actor.deleteEmbeddedDocuments('Item', ids) : null,
      cls ? cls.update({ 'system.niveis': Math.max(1, (parseInt(cls.system.niveis) || 1) - 1) }) : null,
      actor.update({ ...Object.fromEntries((h.trained ?? []).map(k => (h.customSkills ?? []).includes(k) ? [`system.pericias.-=${k}`, null] : [`system.pericias.${k}.treinado`, false])), [`flags.${MODULE_ID}.history.-=${level}`]: null })
    ]);
    this.selected = level;
  }

  static async #onRollAttributes() { await flushDraft(this.actor); await rollCreationAttributes(this.actor); }

  static async #onApplyCreation() {
    await applyCreation(this);
    this.selected = 2;
  }

  static #onOpenBuscador() { game.t20Toolkit?.buscador?.open({ actor: this.actor }); }
  static async #onAttrStep(event, target) { await stepCreationAttribute(this, target.dataset.attr, target.dataset.delta); }
  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openPlanner({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-planner-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new PlannerApp({ actor, ...hostedWide() });
  await present(app);
  return app;
}
