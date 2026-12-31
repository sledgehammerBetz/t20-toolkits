/**
 * Criação do personagem em etapas (estilo do PF2e Leveler):
 * etapas à esquerda com ✔, filtros e "selecionado" no meio, lista com Selecionar à direita, Voltar/Próximo embaixo.
 * Os dados ficam em flags['t20-toolkit'].plan.creation (veja creation-view.js); o estado da tela fica em app.wizard.
 * As peças da tela ficam em creation-parts.js e o conteúdo de cada etapa em creation-steps.js.
 */
import { draftUpdate } from './plan-draft.js';
import { escapeHtml } from '../core/t20.js';
import { ATTRS, placeRollsForFloors } from './creation-rules.js';
import { customPowerUuid, customItemUuid, nextId } from './custom-creations.js';
import { grantedPowerCount } from '../core/gods.js';
import { hasOriginSpell } from './origins.js';
import { getTableRules } from '../core/table-rules.js';
import { toggleSkill } from './skill-plan.js';
import {
  readCreation, raceInfo, creationSkills, creationIssues, ageFor, originSlots, originSlot, slotPaths, otherAttributes, powerFloors, powerFloorChoices,
  currentMethod, rollsFor, fxUuids, loadAttrEffects, devotionContext, renderAttributes, renderAge
} from './creation-view.js';
import { stepGear, stepSpells, creationSpellProfile, bumpBuy } from './creation-extras.js';
import { startingMoney, startingSlots } from './starting-gear.js';
import { FLAG, set, drop, wizardState, card, fstate, oneFilter, bookFilter, inBook, clearBtn, split } from './creation-parts.js';
import {
  steps, stepRace, ensureSpells, stepRaceChoices, stepOrigin, stepClass, stepSkills, stepComplication, stepGod, stepSummary, valueAt, renderPicker
} from './creation-steps.js';

/* ---------- moldura do assistente ---------- */

/** Componentes do assistente para as etapas de creation-extras.js. */
const extrasUi = Object.freeze({ card: o => card(o), split: (a, b) => split(a, b), oneFilter: (...a) => oneFilter(...a), fstate: (...a) => fstate(...a), bookFilter: (...a) => bookFilter(...a), inBook: (...a) => inBook(...a), clearBtn: (...a) => clearBtn(...a), q: k => wizardStateQ(k) });
let currentWizardApp = null;
const wizardStateQ = k => (currentWizardApp ? wizardState(currentWizardApp).q[k] ?? '' : '');

export function renderWizard(app) {
  currentWizardApp = app;
  const rules = getTableRules();
  const cr = readCreation(app.actor);
  const info = raceInfo(app.index, cr);
  const w = wizardState(app);
  const list = steps(app, cr, rules, info);
  if (!list.some(s => s.id === w.step)) w.step = list[0].id;
  // "Ainda falta" segue a ordem das etapas.
  const order = id => { const n = list.findIndex(s => s.id === id); return n < 0 ? list.length : n; };
  const issues = creationIssues(app, cr).sort((a, b) => order(a.step) - order(b.step));
  // Etapas opcionais (idade, complicação, divindade) só ficam ✔ depois de visitadas ou preenchidas.
  const OPTIONAL = { age: () => cr.ageRule || cr.age, complication: () => cr.complication, god: () => cr.god, gear: () => false };
  const doneOf = id => !issues.some(i => i.step === id) && (!OPTIONAL[id] || !!cr.seen?.[id] || !!OPTIONAL[id]());
  const age = ageFor(cr, rules);
  const i = list.findIndex(s => s.id === w.step);
  const nav = list.map((s, n) => {
    const done = s.id !== 'summary' && doneOf(s.id);
    return `<li><button type="button" data-action="wzStep" data-step="${s.id}" aria-current="${s.id === w.step ? 'step' : 'false'}" data-done="${done}"><span class="t20tk-wz-dot">${done ? '✔' : n + 1}</span>${escapeHtml(s.label)}</button></li>`;
  }).join('');
  const titles = { race: 'Raça', raceChoices: 'Escolhas da raça', age: 'Idade', attributes: 'Atributos', origin: 'Origem', class: 'Classe', skills: 'Perícias', complication: 'Complicação', god: 'Divindade', spells: 'Magias', gear: 'Equipamento inicial', summary: 'Resumo' };
  if (w.pick && w.pick.step !== w.step) w.pick = null;
  const bodyOf = {
    race: () => stepRace(app, cr, rules, info),
    raceChoices: () => stepRaceChoices(app, cr, rules, info),
    age: () => `<div class="t20tk-wz-page">${renderAge(cr, rules, app.index, age).replace(/name="adultPower"/, 'name="adultPower" data-wzcheck="adultPower"')}</div>`,
    attributes: () => `<div class="t20tk-wz-page">${renderAttributes(cr, rules, info.race, age, info.attrBonus, (() => { const other = otherAttributes(app.index, cr, rules, info); return { info, other, floors: powerFloors(app.index, cr, rules, info, other), floorChoices: powerFloorChoices(app.index, cr, rules, info) }; })()).replace(/name="method"/g, 'name="method" data-wzmethod')}</div>`,
    origin: () => stepOrigin(app, cr, rules, info),
    class: () => stepClass(app, cr, rules),
    skills: () => stepSkills(app, cr, rules, info),
    spells: () => stepSpells(app, cr, w.spells, extrasUi),
    gear: () => stepGear(app, cr, age, extrasUi),
    complication: () => stepComplication(app, cr),
    god: () => stepGod(app, cr, rules),
    summary: () => stepSummary(app, cr, rules, info, issues)
  }[w.step];
  const body = w.pick?.step === w.step ? renderPicker(app, cr) : bodyOf();
  const prev = list[i - 1], next = list[i + 1];
  const stepIssues = issues.filter(x => x.step === w.step);
  return `<div class="t20tk-wz">
    <nav class="t20tk-wz-nav" aria-label="Etapas da criação"><p class="t20tk-wz-navtitle">Criação</p><ol>${nav}</ol><button type="button" class="t20tk-wz-navlink" data-action="pickLevel" data-level="2">Planejar níveis 2–20 →</button></nav>
    <section class="t20tk-wz-main">
      <header class="t20tk-wz-head"><h3>${titles[w.step]}</h3>${age.levels && w.step === 'summary' ? `<span class="t20tk-bz-warn">Começa com ${age.levels} nível(is) a mais: suba-os no Planejador depois.</span>` : ''}${stepIssues.length && w.step !== 'summary' ? `<span class="t20tk-wz-missing">Falta: ${stepIssues.map(x => escapeHtml(x.text)).join('; ')}</span>` : ''}</header>
      <div class="t20tk-wz-body">${body}</div>
      <footer class="t20tk-wz-foot">
        ${prev ? `<button type="button" class="t20tk-ui-button" data-action="wzStep" data-step="${prev.id}">← Voltar</button>` : '<span></span>'}
        ${next ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="wzStep" data-step="${next.id}">Próximo →</button>`
          : `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="applyCreation" ${app.actor.isOwner ? '' : 'disabled'}>${issues.length ? 'Criar mesmo assim' : 'Criar personagem'}</button>`}
      </footer>
    </section>
  </div>`;
}

/* ---------- ações (this = PlannerApp) ---------- */

async function patch(app, obj) { await set(app, obj); }

/** Carrega os efeitos de atributo dos poderes escolhidos (origem, raça…) e redesenha se algo mudou. */
async function refreshAttrEffects(app) {
  const cr = readCreation(app.actor);
  if (await loadAttrEffects(fxUuids(app.index, cr, getTableRules()))) app.render();
}

export const WIZARD_ACTIONS = {
  /** Rolagem: põe o melhor resultado onde os pré-requisitos dos poderes pedem. */
  async wzFloorRolls() {
    const rules = getTableRules();
    const cr = readCreation(this.actor);
    const method = currentMethod(cr, rules);
    const rolls = rollsFor(cr, method);
    if (!rolls.length || ['points', 'valkaria'].includes(method)) return;
    const next = placeRollsForFloors(rolls.map(r => r.value), cr.assign ?? {}, powerFloors(this.index, cr, rules));
    return patch(this, Object.fromEntries(ATTRS.map(a => [`assign.${a}`, next[a] ?? ''])));
  },
  async wzAttrPick(event, target) {
    const { src, value } = target.dataset;
    const cr = readCreation(this.actor);
    if (src === 'dyn') {
      const info = raceInfo(this.index, cr);
      const cur = [...info.dyn.picks];
      const next = cur.includes(value) ? cur.filter(a => a !== value) : (cur.length < info.dyn.want ? [...cur, value] : cur);
      return patch(this, { 'raceDyn.picks': next });
    }
    if (src === 'slot') {
      const path = `raceChoices.${target.dataset.ability}.${target.dataset.slot}.value`;
      const cur = cr.raceChoices?.[target.dataset.ability]?.[Number(target.dataset.slot)]?.value;
      return patch(this, { [path]: cur === value ? '' : value });
    }
    if (src === 'or') {
      const key = target.dataset.key;
      return patch(this, { [`orAttr.${key}`]: cr.orAttr?.[key] === value ? '' : value });
    }
    if (src === 'origin') {
      const key = target.dataset.key;
      return patch(this, { [`originAttr.${key}`]: cr.originAttr?.[key] === value ? '' : value });
    }
  },
  async wzDynMode(event, target) { await patch(this, { 'raceDyn.mode': target.dataset.value, 'raceDyn.picks': [] }); },
  async wzVAssign(event, target) {
    const i = target.dataset.die;
    const cr = readCreation(this.actor);
    await patch(this, { [`vAssign.${i}`]: cr.vAssign?.[i] === target.dataset.value ? '' : target.dataset.value });
  },
  async wzStep(event, target) {
    const w = wizardState(this);
    const leaving = w.step;
    w.step = target.dataset.step;
    if (leaving && leaving !== w.step && !readCreation(this.actor).seen?.[leaving]) await draftUpdate(this, { [`${FLAG}.seen.${leaving}`]: true });
    if (['raceChoices', 'spells'].includes(w.step) || (['origin', 'summary'].includes(w.step) && hasOriginSpell(readCreation(this.actor)))) await ensureSpells(this);
    this.render();
    if (['attributes', 'skills', 'summary'].includes(w.step)) refreshAttrEffects(this);
  },
  async wzSelect(event, target) {
    const { kind, value } = target.dataset;
    const w = wizardState(this);
    if (kind === 'pick') {
      const path = w.pick?.path;
      w.pick = null;
      if (path) await patch(this, { [path]: value });
      this.render();
      return refreshAttrEffects(this);
    }
    if (kind === 'gearSlot') {
      const slot = this.gearSlot;
      if (!slot) return this.render();
      const cr = readCreation(this.actor);
      await patch(this, { [`gear.slots.${slot}`]: value });
      // Abre a próxima vaga que falta; sem nenhuma, volta às compras.
      const cls = this.index.classes.find(c => c.uuid === cr.cls);
      const done = { ...(cr.gear?.slots ?? {}), [slot]: value };
      this.gearSlot = (cls ? startingSlots(cls.name) : []).find(s => (s.kind === 'weapon' || s.kind === 'armor') && !done[s.id])?.id ?? null;
      return this.render();
    }
    if (kind === 'gearBuy') {
      return patch(this, { 'gear.buy': bumpBuy(readCreation(this.actor), value, 1) });
    }
    if (kind === 'spellPick') return toggleSpellPick(this, value);
    // Clicar em "Selecionado" abre os detalhes sem apagar o que já foi escolhido dentro dela.
    const now = readCreation(this.actor);
    const cur = kind === 'race' ? now.race : kind === 'class' ? now.cls : kind === 'god' ? now.god : kind.startsWith('origin:') ? foundry.utils.getProperty(now, slotPaths(Number(kind.split(':')[1])).origin) : null;
    if (cur && cur === value) { w.view[kind.split(':')[0]] = 'detail'; return this.render(); }
    if (kind === 'race') await patch(this, { race: value, '-=raceMap': null, '-=raceChoices': null, '-=racePool': null });
    else if (kind === 'class') await patch(this, { cls: value, path: '', '-=classOneOf': null, classCraft: '', '-=skillPicks': null, complication: '', complicationPower: '', '-=spells': null, [drop('gear.slots')]: null });
    else if (kind === 'god') await patch(this, { god: value, godPower: '', godPower2: '' });
    else if (kind === 'complication') {
      const changed = readCreation(this.actor).complication !== value;
      await patch(this, changed ? { complication: value, complicationPower: '' } : { complication: value });
      w.view.comp = 'detail';
      return this.render();
    } else if (kind === 'complicationPower') {
      await patch(this, { complicationPower: value });
      w.view.compPower = 'detail';
      return this.render();
    } else if (kind.startsWith('origin:')) {
      const P = slotPaths(Number(kind.split(':')[1]));
      await patch(this, { [P.origin]: value, [P.picks]: [], [drop(P.items)]: null, [P.choice]: '' });
    }
    const v = kind.split(':')[0];
    w.view[v] = 'detail';
    this.render();
  },
  async wzClear(event, target) {
    const { kind } = target.dataset;
    if (kind === 'race') await patch(this, { race: '', '-=raceChoices': null, '-=racePool': null });
    else if (kind === 'class') await patch(this, { cls: '', path: '', '-=skillPicks': null });
    else if (kind === 'god') await patch(this, { god: '', godPower: '', godPower2: '' });
    else if (kind === 'complication') { await patch(this, { complication: '', complicationPower: '' }); wizardState(this).view.comp = 'list'; wizardState(this).compTab = 'comp'; return this.render(); }
    else if (kind === 'complicationPower') { await patch(this, { complicationPower: '' }); wizardState(this).view.compPower = 'list'; return this.render(); }
    else if (kind.startsWith('origin:')) { const P = slotPaths(Number(kind.split(':')[1])); await patch(this, { [P.origin]: '', [P.picks]: [], [drop(P.items)]: null, [P.choice]: '' }); }
    wizardState(this).view[kind.split(':')[0]] = 'list';
    this.render();
  },
  wzView(event, target) { wizardState(this).view[target.dataset.kind] = target.dataset.value; this.render(); },
  wzSource(event, target) { wizardState(this).src[target.dataset.kind] = target.dataset.value; wizardState(this).view[target.dataset.kind] = 'list'; this.render(); },
  wzFilterToggle(event, target) {
    const { kind, key, value } = target.dataset;
    const st = fstate(this, kind);
    const set = new Set(st[key] ?? []);
    set.has(value) ? set.delete(value) : set.add(value);
    st[key] = [...set];
    wizardState(this).view[kind] = 'list';
    this.render();
  },
  wzFilterMode(event, target) { fstate(this, target.dataset.kind)[`${target.dataset.key}Mode`] = target.dataset.value; this.render(); },
  wzFilterOne(event, target) {
    const { kind, key, value } = target.dataset;
    const st = fstate(this, kind);
    st[key] = value;
    // Na escolha de poder, a categoria só existe nos gerais: vale o último filtro escolhido.
    if (kind === 'pick' && key === 'cat' && value) { if (st.kind !== 'geral') st.kind = ''; st.cls = ''; }
    if (kind === 'pick' && value && ((key === 'kind' && value !== 'geral') || key === 'cls')) st.cat = '';
    wizardState(this).view[kind] = 'list';
    this.render();
  },
  wzFilterClear(event, target) { const w = wizardState(this); const k = target.dataset.kind; w.f[k] = {}; w.q[k] = ''; w.src[k] = ''; this.render(); },
  wzCompTab(event, target) { wizardState(this).compTab = target.dataset.value; this.render(); },
  async wzPickOpen(event, target) {
    const w = wizardState(this);
    const { path, pool, title, type, school, names } = target.dataset;
    if (pool === 'spell') await ensureSpells(this);
    w.pick = { step: w.step, path, pool, title, type, school, names };
    w.f.pick = {};
    w.q.pick = '';
    this.render();
  },
  wzPickBack() { wizardState(this).pick = null; this.render(); },
  async wzPickClear() { const w = wizardState(this); const path = w.pick?.path; w.pick = null; if (path) await patch(this, { [path]: '' }); this.render(); },
  /** Chips que gravam um campo (no lugar dos menus suspensos). Clicar no escolhido limpa. */
  async wzSet(event, target) {
    const { field, value } = target.dataset;
    const cr = readCreation(this.actor);
    const cur = valueAt(cr, field);
    const v = target.dataset.num ? Number(value) : value;
    const same = String(cur ?? '') === String(value);
    const special = {
      ageRule: () => patch(this, { ageRule: value, age: 'jovem', ageComps: [], adultPower: false, agePower: '' }),
      age: () => patch(this, { age: value, ageComps: [], adultPower: false }),
      // Deixar de ser nativo tira os poderes regionais escolhidos nas origens.
      homeland: () => {
        const upd = { homeland: same ? '' : value };
        for (const k of originSlots(cr, getTableRules(), raceInfo(this.index, cr).noOrigin)) {
          const picks = originSlot(cr, k).picks ?? [];
          if (picks.some(x => x.startsWith('regional:'))) upd[slotPaths(k).picks] = picks.filter(x => !x.startsWith('regional:'));
        }
        return patch(this, upd);
      }
    };
    if (special[field]) return special[field]();
    await patch(this, { [field]: same ? '' : v });
  },
  async wzAgeComp(event, target) {
    const age = ageFor(readCreation(this.actor), getTableRules());
    const cur = (readCreation(this.actor).ageComps ?? []).filter(Boolean);
    const v = target.dataset.value;
    const next = cur.includes(v) ? cur.filter(x => x !== v) : (cur.length < age.complications ? [...cur, v] : cur);
    await patch(this, { ageComps: next });
  },
  /** Origem própria: tipo do benefício (perícia, poder ou poder único). Trocar o tipo limpa o valor. */
  async wzCustomKind(event, target) {
    const { path, value } = target.dataset;
    const cur = valueAt(readCreation(this.actor), path) ?? {};
    await patch(this, { [path]: cur.kind === value ? { kind: '' } : { kind: value, value: '', name: cur.name ?? '', text: cur.text ?? '' } });
  },
  wzSlot(event, target) { wizardState(this).slot = Number(target.dataset.value); this.render(); },
  /** Poder concedido: alterna; com dois (clérigo, druida, paladino) preenche a vaga livre. */
  async wzGodPower(event, target) {
    const cr = readCreation(this.actor);
    const v = target.dataset.value;
    const want = grantedPowerCount(cr.god, devotionContext(this, cr).classes);
    if (cr.godPower === v) return patch(this, { godPower: cr.godPower2 ?? '', godPower2: '' });
    if (cr.godPower2 === v) return patch(this, { godPower2: '' });
    if (!cr.godPower || want < 2) return patch(this, { godPower: v, godPower2: want < 2 ? '' : (cr.godPower2 ?? '') });
    return patch(this, { godPower2: v });
  },
  async wzField(event, target) {
    const { field, value } = target.dataset;
    const cur = readCreation(this.actor)[field];
    await patch(this, { [field]: cur === value ? '' : value });
  },
  async wzRaceMap(event, target) { await patch(this, { [`raceMap.${target.dataset.index}`]: target.dataset.value }); },
  async wzOneOf(event, target) { await patch(this, { [`classOneOf.${target.dataset.index}`]: target.dataset.value }); },
  async wzSkill(event, target) {
    const cr = readCreation(this.actor);
    const sk = creationSkills(this.index, cr, getTableRules(), raceInfo(this.index, cr));
    await patch(this, { skillPicks: toggleSkill(sk.plan, target.dataset.value) });
  },
  async wzOriginPick(event, target) {
    const k = Number(target.dataset.slot);
    const P = slotPaths(k);
    const cur = new Set(originSlot(readCreation(this.actor), k).picks);
    cur.has(target.dataset.value) ? cur.delete(target.dataset.value) : cur.add(target.dataset.value);
    await patch(this, { [P.picks]: [...cur] });
  },
  async wzPool(event, target) {
    const { pool, value, add } = target.dataset;
    const cur = [...(readCreation(this.actor).racePool?.[pool] ?? [])];
    const i = cur.lastIndexOf(value);
    if (add) cur.push(value);           // opção repetível (Prática Arcana, Armadilha Terrível)
    else if (i >= 0) cur.splice(i, 1);  // tira uma cópia
    else cur.push(value);
    await patch(this, { [`racePool.${pool}`]: cur });
  },
  async wzChoice(event, target) {
    const { ability, slot, value } = target.dataset;
    const cur = readCreation(this.actor).raceChoices?.[ability]?.[slot]?.value;
    await patch(this, { [`raceChoices.${ability}.${slot}.value`]: cur === value ? '' : value });
  },
  async wzChoiceMode(event, target) {
    const { ability, slot, value } = target.dataset;
    await patch(this, { [`raceChoices.${ability}.${slot}`]: { mode: value, value: '' } });
  },
  /* Equipamento inicial */
  /** Cria um poder próprio e já o põe na vaga aberta na lista (o editor aparece no topo). */
  async wzCustomPower(event, target) {
    const w = wizardState(this);
    // Da lista de poderes (vaga aberta) ou de um botão com a vaga no próprio botão (poder extra da complicação).
    const pk = w.pick ?? (target?.dataset?.path ? { path: target.dataset.path, pool: target.dataset.pool } : null);
    if (!pk?.path) return;
    const cr = readCreation(this.actor);
    const id = nextId(cr.customPowers);
    const kind = { combate: 'geral:combate', tormenta: 'geral:tormenta', origem: 'origem:', concedido: 'concedido:' }[pk.pool] ?? 'geral:destino';
    await patch(this, { [`customPowers.${id}`]: { kind, name: '', text: '', prereq: '', step: w.step }, [pk.path]: customPowerUuid(id) });
  },
  /** Cria um item próprio, põe 1 no carrinho e abre o editor dele no painel da direita. */
  async wzCustomItem() {
    const cr = readCreation(this.actor);
    const id = nextId(cr.customItems);
    this.gearSlot = `custom:${id}`;
    await patch(this, { [`customItems.${id}`]: { name: '', type: 'equipamento', price: 0, text: '' }, 'gear.buy': [...bumpBuy(cr, customItemUuid(id), 1)] });
  },
  async wzCustomItemDel(event, target) {
    const id = target.dataset.id;
    const cr = readCreation(this.actor);
    this.gearSlot = null;
    await patch(this, { [`customItems.-=${id}`]: null, 'gear.buy': bumpBuy(cr, customItemUuid(id), -999) });
  },
  /** Abre (ou fecha, com data-slot vazio) a lista de opções de uma vaga do equipamento inicial. */
  wzGearOpen(event, target) { this.gearSlot = target.dataset.slot || null; this.render(); },
  async wzGearSlot(event, target) {
    const { slot, value } = target.dataset;
    const cur = readCreation(this.actor).gear?.slots?.[slot];
    await patch(this, { [`gear.slots.${slot}`]: cur === value ? '' : value });
  },
  async wzGearBuy(event, target) {
    const { value, delta } = target.dataset;
    await patch(this, { 'gear.buy': bumpBuy(readCreation(this.actor), value, Number(delta)) });
  },
  async wzGearRoll() {
    const formula = startingMoney(1);
    const roll = await new Roll(String(formula)).evaluate();
    await roll.toMessage?.({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), flavor: 'Dinheiro inicial (T$ 4d6)' });
    await patch(this, { 'gear.money': roll.total });
  },
  /* Magias */
  async wzSpellPick(event, target) { await toggleSpellPick(this, target.dataset.value); },
  async wzSpellSchool(event, target) {
    const cur = new Set(readCreation(this.actor).spells?.schools ?? []);
    const v = target.dataset.value;
    cur.has(v) ? cur.delete(v) : cur.add(v);
    // Trocar as escolas pode deixar magias fora da lista: as escolhidas ficam e a etapa avisa.
    await patch(this, { 'spells.schools': [...cur] });
  }
};

async function toggleSpellPick(app, value) {
  const cr = readCreation(app.actor);
  const cur = [...(cr.spells?.picks ?? [])];
  const i = cur.indexOf(value);
  if (i >= 0) cur.splice(i, 1);
  else {
    const profile = creationSpellProfile(app.index, cr);
    if (profile && cur.length >= profile.known) return ui.notifications.warn(`Já escolheu ${profile.known} magias. Tire uma para trocar.`);
    cur.push(value);
  }
  await patch(app, { 'spells.picks': cur });
}

/** Campos de formulário do assistente (chamado no _onRender). */
export function bindWizard(app, root) {
  let timer = null;
  root.querySelectorAll('[data-wzq]').forEach(input => input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { wizardState(app).q[input.dataset.wzq] = input.value; wizardState(app).view[input.dataset.wzq] = 'list'; app.render(); }, 150);
  }));
  root.querySelectorAll('[data-wzbook]').forEach(el => el.addEventListener('change', () => { fstate(app, el.dataset.wzbook).book = el.value; wizardState(app).view[el.dataset.wzbook] = 'list'; app.render(); }));
  root.querySelectorAll('input[data-wzmethod], select[data-wzmethod]').forEach(r => r.addEventListener('change', () => patch(app, { method: r.value, '-=assign': null })));
  // Textos da origem própria: grava ao sair do campo (change), não a cada tecla.
  root.querySelectorAll('[data-wzinput]').forEach(el => el.addEventListener('change', () => patch(app, { [el.dataset.wzinput]: el.value })));
  root.querySelectorAll('input[data-wzcheck]').forEach(cb => cb.addEventListener('change', () => patch(app, { [cb.dataset.wzcheck]: cb.checked })));
}
