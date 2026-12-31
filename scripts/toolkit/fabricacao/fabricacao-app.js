/**
 * Fabricação — janela do Toolkit.
 * Receitas: comidas, preparados alquímicos, catalisadores e venenos dos compêndios, com o teste de Ofício,
 * a matéria-prima (um terço do preço) e o tempo (JdA, Ofício).
 * Poções e pergaminhos: as magias da ficha viram itens de uso único (JdA p. 333): preço 30 × PM², CD 20 + PM.
 * Refeições: comidas da ficha, comer (refeição do dia, efeito de 1 dia) e encerrar o dia.
 * Trabalho: sustento, apresentação e apostas (JdA, Ofício, Atuação e Jogatina).
 * Lista: vários itens a fabricar de uma vez, com custo, tempo, CD e chance de cada um somados; um cartão no fim.
 */
import { watchActor } from '../ui/live-refresh.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { escapeHtml, fold, hasPower, actorLevel } from '../core/t20.js';
import { searchWords, matchesWords, sortByRelevance } from '../core/search.js';
import { bookOf, bookList, bookOptions } from '../core/books.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { cardHTML, metric } from '../ui/components.js';
import { formatTC, toTC } from '../core/wallet.js';
import { getTableRules } from '../core/table-rules.js';
import { KINDS, CRAFT_SKILLS, canFast, craftTime, recipeCost, magicMaterialCost, foodBenefit, benefitLines } from './fabricacao-rules.js';
import { getRecipeCatalog, crafterInfo, tableRecipe, craftRecipe, spellRecipes, sheetFoods, eatFood, psicografia, activeFood, clearFood, planLine, planSummary, craftPlan } from './fabricacao-actions.js';
import { MODULE_ID } from '../../constants.js';
import { signed as sign } from '../core/util.js';
import { CATEGORIES, FORGE_SKILLS, ENCHANT_TIER, forgeCategory, currentUpgrades, upgradeLimit, enchantLimit, canForgeCommon } from './forja-rules.js';
import { forgeInfo, sheetForgeables, getForgeCatalog, forgeItem, artistOfArms, repairItem, upgradeLabel, enchantLabel, isSpecificMagic } from './forja-actions.js';
import { damageOf, damageItem, DAMAGE_LABELS } from './avaria-actions.js';
import { BETS, VENUES, GAMBLES, TITLE_GOLD, WYRT } from './trabalho-rules.js';
import { LIFESTYLES, TRAINING_COST, trainingDC, questDC } from './entreaventuras-rules.js';
import { OVERCOME_LEVEL } from '../dragao/indole-rules.js';
import { divineOf, statusNow, ascendQuest, giftQuest, rollChallenge, editDivine } from '../devocao/ascensao-actions.js';
import { NATURES, giftOf, giftSlots } from '../devocao/ascensao-rules.js';
import { payLifestyle, train, quest, trainedBenefits, openComplications, overcomeComplication } from './entreaventuras-actions.js';
import { ACTIVITIES, activityChoices, doActivity } from '../campanha/campanha-actions.js';
import { TREATS, STAYS, FARES, HEALER_PRICE, serviceQuote } from './servicos-rules.js';
import { hireService } from './servicos-actions.js';
import { helpList, runHelp } from './ajudas-actions.js';
import { livingSkills, hasSkillTools, showSkill, betSkill, workLiving, workShow, workBet, workWyrt, thiefSkill, workThief, workGamble, workWealth, workTitle, wealthLevel, titleLevel, usedThisAdventure, resetAdventure } from './trabalho-actions.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const VIEWS = [['receitas', 'Receitas'], ['magicos', 'Poções e pergaminhos'], ['forja', 'Forja'], ['lista', 'Lista'], ['refeicoes', 'Refeições'], ['trabalho', 'Trabalho']];
const RECIPE_KINDS = Object.values(KINDS).filter(k => !k.magic);

export class FabricacaoApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-fabricacao-app'],
    tag: 'section',
    window: { title: 'Fabricação', icon: 'fa-solid fa-mortar-pestle', resizable: true },
    position: { width: 920, height: 740 },
    actions: {
      view: FabricacaoApp.#onView,
      kind: FabricacaoApp.#onKind,
      craft: single(FabricacaoApp.#onCraft),
      craftSpell: single(FabricacaoApp.#onCraftSpell),
      psico: single(FabricacaoApp.#onPsico),
      forge: single(FabricacaoApp.#onForge),
      artist: single(FabricacaoApp.#onArtist),
      repair: single(FabricacaoApp.#onRepair),
      damageItem: single(FabricacaoApp.#onDamageItem),
      work: single(FabricacaoApp.#onWork),
      forgeCat: FabricacaoApp.#onForgeCat,
      eat: single(FabricacaoApp.#onEat),
      endFood: single(FabricacaoApp.#onEndFood),
      newDay: single(FabricacaoApp.#onNewDay),
      planAdd: FabricacaoApp.#onPlanAdd,
      planRemove: FabricacaoApp.#onPlanRemove,
      planTwo: FabricacaoApp.#onPlanTwo,
      planFast: FabricacaoApp.#onPlanFast,
      planClear: FabricacaoApp.#onPlanClear,
      planCraft: single(FabricacaoApp.#onPlanCraft),
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: FabricacaoApp.#onOpenSheet
    }
  };

  constructor({ actor = null, view = null, ...options } = {}) {
    super({ id: `t20tk-fabricacao-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this.ui = { view: view ?? 'receitas', kind: '', book: '', query: '', forgeCat: '', forgeBook: '', forgeQuery: '' };
    this.recipes = null;
    this.forgeCatalog = null;
    this.plan = [];
    this.workOpts = { living: '', take: 'roll', venue: 'comum', bet: 'comum', wyrt: 'salao', trick: '', gamble: '0', advance: false, life: 'medio', activity: 'aula', activityPick: '', shared: false, attr: 'for', paid: false, first: '', second: '', bold: false, bonus: 0, stay: 'comum', care: false, fare: 'terrestre', km: 10, pm: 1, treat: 'banho' };
    this.planOpts = { pay: true, advance: false };
    this._hooks = [];
  }

  get title() { return this.actor ? `Fabricação — ${this.actor.name}` : 'Fabricação'; }

  async _prepareContext() {
    this.recipes ??= await getRecipeCatalog();
    if (this.ui.view === 'forja') this.forgeCatalog ??= await getForgeCatalog();
    return {};
  }

  /* ---------- dados ---------- */

  rows() {
    const words = searchWords(this.ui.query);
    return sortByRelevance((this.recipes ?? []).filter(r => (!this.ui.kind || r.kind === this.ui.kind) && (!this.ui.book || bookOf(r) === this.ui.book) && (!words.length || matchesWords(words, r.key, fold(r.book), fold(r.packLabel)))), this.ui.query);
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const info = this.actor ? crafterInfo(this.actor) : null;
    const ICO = { receitas: 'flask', magicos: 'scroll', forja: 'hammer', lista: 'checkc', refeicoes: 'flame', trabalho: 'coins' };
    const tabs = `<div class="t20tk-gr-tabsrow"><div class="t20tk-es-tabs" role="tablist">${VIEWS.map(([id, label]) => `<button type="button" role="tab" data-action="view" data-view="${id}" aria-pressed="${this.ui.view === id}">${ico(ICO[id] ?? 'flask')}${label}${id === 'lista' && this.plan.length ? ` <span class="t20tk-count">${this.plan.length}</span>` : ''}${id === 'refeicoes' && this.actor ? ` <span class="t20tk-count">${activeFood(this.actor).filter(e => e.flags?.[MODULE_ID]?.food?.day).length}</span>` : ''}</button>`).join('')}</div><span class="t20tk-gr-tabsfill"></span>
      ${this.ui.view === 'refeicoes' && this.actor ? `<button type="button" class="t20tk-ui-button t20tk-eng-new" data-action="newDay" title="Encerra as refeições do dia">${ico('sun')}Novo dia</button>` : ''}</div>`;
    const body = this.ui.view === 'lista' ? this.#renderPlan(info) : this.ui.view === 'refeicoes' ? this.#renderMeals() : this.ui.view === 'trabalho' ? this.#renderWork() : this.ui.view === 'magicos' ? this.#renderMagic(info) : this.ui.view === 'forja' ? this.#renderForge() : this.#renderRecipes(info);
    const frame = {
      tool: 'fabricacao', extra: 't20tk-eng t20tk-fab', actor: this.actor, who: '',
      eyebrow: 'Ofício', title: 'Fabricação',
      subtitle: 'Teste de Ofício, matéria-prima e tempo. O item vai para a ficha quando der certo.'
    };
    if (info) {
      const fed = activeFood(this.actor).some(e => e.flags?.[MODULE_ID]?.food?.day);
      frame.stats = [{ ico: 'flask', label: 'Receitas', value: (this.recipes ?? []).length }, { ico: 'clock', label: 'Na lista', value: this.plan.length }, { ico: 'star', label: 'Refeição', value: fed ? 'Ativa' : '—' }];
      const best = ['cozi', 'alqu', 'escr'].map(k => [k, info.skills[k]]).filter(([, s]) => s).sort((a, b) => b[1].value - a[1].value)[0];
      frame.chips = [{ ico: 'user', text: this.actor.name.replace(/^\[[^\]]*\]\s*/, '').split(' ')[0] }, best ? { ico: 'flask', text: `${CRAFT_SKILLS[best[0]].label ?? 'Ofício'} ${sign(best[1].value)}` } : null, { ico: 'coins', text: formatTC(info.money) }].filter(Boolean);
    }
    // Sem ficha, cada aba já diz para abrir pela ficha: sem painel, para o aviso não se repetir.
    if (!info) return toolFrame(frame, `${tabs}${body}`);
    return toolFrame(frame, `<div class="t20tk-gr-split"><div class="t20tk-gr-col">${tabs}${body}</div><aside class="t20tk-gr-side">${this.#renderStatus(info)}</aside></div>`);
  }

  /** Painel Ofício (Figma): perícias de Ofício, instrumentos, dinheiro, PM e os poderes que mudam a fabricação. */
  #renderStatus(info) {
    if (!info) return `<h4 class="t20tk-gr-sidehead">${ico('flask')}Ofício</h4><p class="t20tk-bz-note">Abra pela ficha para fabricar e comer.</p>`;
    const skill = k => {
      const s = info.skills[k];
      return s ? `${sign(s.value)}${s.trained ? '' : ' (não treinado)'}` : '—';
    };
    const tools = ['cozi', 'alqu', 'escr'].filter(k => info.tools[k]).map(k => CRAFT_SKILLS[k].short);
    const kv = (icon, k, v, tone = '') => `<li>${ico(icon)}<span>${k}</span><b${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(v)}</b></li>`;
    const perks = [info.mestreCuca ? 'Mestre Cuca: +1 nos bônus numéricos das comidas que você faz.' : '', info.instavel ? 'Catalisador Instável: preparados e poções na hora, por 3 PM.' : '', info.sintese ? 'Síntese Rápida: o dobro de doses de alquímicos e poções.' : ''].filter(Boolean);
    return `<h4 class="t20tk-gr-sidehead">${ico('flask')}Ofício</h4>
      <ul class="t20tk-gr-kv">${kv('flame', 'Ofício (cozinheiro)', skill('cozi'))}${kv('flask', 'Ofício (alquimista)', skill('alqu'))}${kv('scroll', 'Ofício (escriba)', skill('escr'))}${kv('hammer', 'Instrumentos', tools.length ? tools.join(', ') : 'nenhum')}${kv('coins', 'Dinheiro', formatTC(info.money), 'gold')}${kv('mana', 'PM', String(info.pm))}</ul>
      ${perks.map(p => `<p class="t20tk-gr-callout">${ico('star')}${escapeHtml(p)}</p>`).join('')}
      <p class="t20tk-bz-note">Na linha de cada receita: Fabricar… faz o teste de Ofício e paga a matéria-prima (um terço do preço); Lista junta várias para fazer de uma vez.</p>`;
  }

  /** Menu "Livro" das Receitas e da Forja. */
  #bookPick(key, list) {
    const cur = this.ui[key] ?? '';
    return cur || bookList(list).length > 1 ? `<label class="t20tk-loja-pick">Livro <select name="fab-${key}" data-fab-book="${key}">${bookOptions(list, cur)}</select></label>` : '';
  }

  #renderRecipes(info) {
    const counts = Object.fromEntries(RECIPE_KINDS.map(k => [k.id, (this.recipes ?? []).filter(r => r.kind === k.id).length]));
    const chip = (value, label, n = null) => `<button type="button" class="t20tk-chip ${this.ui.kind === value ? 'is-on' : ''}" data-action="kind" data-value="${value}">${escapeHtml(label)}${n !== null ? ` <span class="t20tk-count">${n}</span>` : ''}</button>`;
    const filters = `<section class="t20tk-bz-filters">
      <label class="t20tk-search"><span aria-hidden="true"><i class="fa-solid fa-magnifying-glass" inert></i></span><input type="search" data-fab-query value="${escapeHtml(this.ui.query)}" placeholder="Buscar pelo nome ou livro…" aria-label="Buscar receita"></label>
      <div class="t20tk-chips" role="group" aria-label="Tipo">${chip('', 'Todos')}${RECIPE_KINDS.map(k => chip(k.id, k.plural, counts[k.id])).join('')}</div>
      ${this.#bookPick('book', this.recipes)}
      <span class="t20tk-bz-count" data-fab-count>${this.rows().length} receitas</span>
    </section>`;
    return `${filters}<ol class="t20tk-bz-list" data-region="results">${this.#renderRows(info)}</ol>`;
  }

  #renderRows(info = this.actor ? crafterInfo(this.actor) : null) {
    const rows = this.rows();
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhuma receita encontrada.</li>';
    const gm = !!game.user?.isGM;
    return rows.map(base => {
      const r = tableRecipe(base, info);
      const cost = recipeCost(r);
      const skill = info?.skills?.[r.skill];
      const trained = !!skill?.trained || r.substitutes.length > 0;
      const status = !r.priced ? 'review' : trained ? 'allowed' : 'blocked';
      const benefit = r.kind === 'prato' ? benefitLines(foodBenefit(r.description, { mestreCuca: info?.mestreCuca })) : [];
      const sub = !r.priced ? 'Sem preço no compêndio: combine o custo com o mestre.' : !trained && info ? `Precisa de ${CRAFT_SKILLS[r.skill].label} treinado.` : benefit.join('; ');
      const canClick = this.actor?.isOwner && (r.priced || gm);
      return cardHTML({
        img: r.img, status, name: r.name,
        metaHtml: `${escapeHtml(r.kindLabel)} • ${escapeHtml(CRAFT_SKILLS[r.skill].short)} • <b>CD ${r.dc}</b> • matéria-prima <b>${escapeHtml(r.priced ? formatTC(cost) : '—')}</b> • ${craftTime(r)}`,
        sub, source: r.book || r.packLabel,
        side: `<span class="t20tk-pill">${escapeHtml(r.priced ? `T$ ${r.price.toLocaleString('pt-BR')}` : 'sem preço')}</span>${canClick ? `<button type="button" class="t20tk-ui-button ${status === 'allowed' ? 't20tk-ui-button--primary' : ''}" data-action="craft" data-uuid="${escapeHtml(r.uuid)}">Fabricar…</button><button type="button" class="t20tk-ui-button" data-action="planAdd" data-uuid="${escapeHtml(r.uuid)}" title="Pôr na lista de fabricação"><i class="fa-solid fa-list-check" inert></i> Lista</button>` : ''}`
      });
    }).join('');
  }

  #renderMagic(info) {
    if (!this.actor || !info) return '<p class="t20tk-bz-empty">Abra pela ficha para fabricar poções e pergaminhos.</p>';
    const { rights } = info;
    const gm = !!game.user?.isGM;
    const who = [
      rights.scroll ? `Pergaminhos: ${rights.sources.scroll.join(' e ')}${rights.scrollHalf ? ' (matéria-prima pela metade)' : ''}` : 'Pergaminhos: precisa de Escrever Pergaminho',
      rights.potionCircle ? `Poções até o ${rights.potionCircle}º círculo: ${rights.sources.potion.join(', ')}` : 'Poções: precisa de Preparar Poção ou Alquimista Iniciado'
    ];
    let head = `<p class="t20tk-bz-note">${escapeHtml(who.join(' · '))}. Preço T$ 30 × PM², CD 20 + PM, matéria-prima um terço do preço, um dia. Poções aceitam aprimoramentos ao fabricar; pergaminhos, ao ativar.</p>`;
    const psico = rights.psicografia && this.actor.isOwner ? `<div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="psico">Psicografia: magia divina que não conheço (até o ${rights.divineCircle}º círculo)…</button></div>` : '';
    const list = spellRecipes(this.actor, info);
    head += psico;
    if (!list.length) return `${head}<p class="t20tk-bz-empty">Nenhuma magia na ficha. Poções e pergaminhos usam magias (ou fórmulas) que você conhece.</p>`;
    const line = o => {
      const r = o.recipe;
      return `${escapeHtml(r.kind === 'pergaminho' ? 'Pergaminho' : r.kindLabel)} <b>CD ${r.dc}</b> · T$ ${r.price.toLocaleString('pt-BR')} · matéria-prima <b>${escapeHtml(formatTC(magicMaterialCost(r, { rights })))}</b>${o.ok ? '' : ` <small>(${escapeHtml(o.reason)})</small>`}`;
    };
    const button = (o, kind, label) => (this.actor.isOwner && (o.ok || gm)
      ? `<button type="button" class="t20tk-ui-button ${o.ok ? 't20tk-ui-button--primary' : ''}" data-action="craftSpell" data-id="${escapeHtml(o.recipe.spellId)}" data-kind="${kind}"${o.ok ? '' : ' title="Só o mestre pode fabricar sem o poder"'}>${label}</button>` : '');
    return `${head}<ol class="t20tk-bz-list t20tk-fab-magic" data-region="results">${list.map(({ spell, scroll, potion, drink }) => cardHTML({
      img: spell.img, status: scroll.ok || potion.ok ? 'allowed' : 'blocked', name: spell.name,
      metaHtml: `${Number(spell.system?.circulo) || 1}º círculo • ${scroll.recipe.basePM} PM`,
      metaExtra: `<span class="t20tk-card-sub">${line(scroll)}</span><span class="t20tk-card-sub">${line(potion)}</span>${spell.system?.source ? `<span class="t20tk-card-source">${escapeHtml(spell.system.source)}</span>` : ''}`,
      side: `${button(scroll, 'pergaminho', '<i class="fa-solid fa-scroll" inert></i> Pergaminho…')}${button(potion, 'pocao', '<i class="fa-solid fa-flask-vial" inert></i> Poção…')}${rights.zelador ? button(drink, 'bebida', '<i class="fa-solid fa-wine-glass" inert></i> Bebida…') : ''}${this.actor.isOwner ? `${scroll.ok || gm ? `<button type="button" class="t20tk-ui-button" data-action="planAdd" data-id="${escapeHtml(spell.id)}" data-kind="pergaminho" title="Pergaminho na lista de fabricação"><i class="fa-solid fa-list-check" inert></i> Pergaminho</button>` : ''}${potion.ok || gm ? `<button type="button" class="t20tk-ui-button" data-action="planAdd" data-id="${escapeHtml(spell.id)}" data-kind="pocao" title="Poção na lista (sem aprimoramentos)"><i class="fa-solid fa-list-check" inert></i> Poção</button>` : ''}` : ''}`
    })).join('')}</ol>`;
  }

  forgeRows() {
    const words = searchWords(this.ui.forgeQuery);
    return sortByRelevance((this.forgeCatalog ?? []).filter(r => (!this.ui.forgeCat || r.cat === this.ui.forgeCat) && (!this.ui.forgeBook || bookOf(r) === this.ui.forgeBook) && (!words.length || matchesWords(words, r.key, fold(r.book), fold(r.packLabel)))), this.ui.forgeQuery);
  }

  #renderForgeRows(f = this.actor ? forgeInfo(this.actor) : null) {
    const rows = this.forgeRows();
    if (!rows.length) return '<li class="t20tk-bz-empty">Nenhum item encontrado.</li>';
    const gm = !!game.user?.isGM;
    return rows.slice(0, 200).map(r => {
      const max = f ? upgradeLimit(f.rights, r.cat) : 0;
      const special = max > 0 || (f && enchantLimit(f.rights).max > 0 && CATEGORIES[r.cat].enchant);
      const ok = special || canForgeCommon(f?.trained, r.cat);
      const can = this.actor?.isOwner && (ok || gm);
      return cardHTML({
        img: r.img, status: ok ? 'allowed' : 'blocked', name: r.name,
        metaHtml: `${escapeHtml(CATEGORIES[r.cat].label)} • ${escapeHtml(CATEGORIES[r.cat].skill === 'arme' ? 'armeiro' : CATEGORIES[r.cat].skill === 'arte' ? 'artesão' : 'alfaiate')} • <b>CD ${r.dc}</b>`,
        sub: special ? `Até ${max} melhoria(s)` : ok ? 'Item comum, sem melhorias' : `Precisa de ${FORGE_SKILLS[CATEGORIES[r.cat].skill]} treinado.`, source: r.book || r.packLabel,
        side: `<span class="t20tk-pill">T$ ${r.price.toLocaleString('pt-BR')}</span>${can ? `<button type="button" class="t20tk-ui-button ${ok ? 't20tk-ui-button--primary' : ''}" data-action="forge" data-uuid="${escapeHtml(r.uuid)}">Forjar…</button>` : ''}`
      });
    }).join('') + (rows.length > 200 ? `<li class="t20tk-bz-empty">Mais ${rows.length - 200} itens: refine a busca.</li>` : '');
  }

  #renderForge() {
    if (!this.actor) return '<p class="t20tk-bz-empty">Abra pela ficha para forjar.</p>';
    const f = forgeInfo(this.actor);
    const { rights } = f;
    const sources = [
      rights.superior.length ? `Melhorias: ${rights.superior.map(s => `${s.label} (até ${s.max})`).join(', ')}${rights.genio ? ', Gênio Inovador (+1 gratuita)' : ''}` : 'Melhorias: precisa de Fabricar Item Superior',
      rights.magic.length ? `Encantos: ${rights.magic.map(m => `${m.label} (itens ${ENCHANT_TIER[m.max]}${m.onlyExisting ? ', só itens que você já tem' : ''})`).join(', ')}` : 'Encantos: precisa de Fabricar Item Mágico'
    ];
    const head = `<p class="t20tk-bz-note">${escapeHtml(sources.join(' · '))}. Melhorias: +T$ 300 / 3.000 / 9.000 / 18.000 e CD +5 a +20; encantos: +T$ 18.000 / 36.000 / 72.000, CD +10 a +20 e 1 a 3 PM sacrificados. Um mês de trabalho.</p>`;
    const own = sheetForgeables(this.actor);
    const ownList = own.length ? `<ol class="t20tk-bz-list">${own.map(item => {
      const cat = forgeCategory(item);
      const st = currentUpgrades(item);
      const lines = [st.upgrades.length ? `Melhorias: ${st.upgrades.map(k => upgradeLabel(cat, k)).join(', ')}` : '', st.enchants.length ? `Encantos: ${st.enchants.map(k => enchantLabel(cat, k)).join(', ')}` : ''].filter(Boolean);
      const specific = isSpecificMagic(item);
      return cardHTML({
        img: item.img, status: 'allowed', name: item.name,
        meta: `${CATEGORIES[cat].label}${st.enchants.length ? ` · item mágico ${ENCHANT_TIER[Math.min(3, st.enchants.length)]}` : st.upgrades.length ? ' · superior' : ''}${specific ? ' · específico' : ''}${damageOf(item) ? ` · ${DAMAGE_LABELS[damageOf(item)].toLowerCase()}` : ''}`,
        sub: lines.join(' · ') || 'Sem melhorias.',
        side: this.actor.isOwner ? `<button type="button" class="t20tk-ui-button" data-action="forge" data-id="${item.id}">Aprimorar…</button>${rights.artista && cat === 'arma' ? `<button type="button" class="t20tk-ui-button" data-action="artist" data-id="${item.id}" title="1 semana, T$ 100: arma mágica com uma melhoria fora do limite (Guia de Deuses Menores p. 38)">Artista das Armas…</button>` : ''}<button type="button" class="t20tk-ui-button" data-action="repair" data-id="${item.id}" title="Item avariado ou destruído: 1 hora e um décimo do preço">Consertar…</button>${damageOf(item) === 'destruido' ? '' : `<button type="button" class="t20tk-ui-button" data-action="damageItem" data-id="${item.id}" title="−5 nos testes ou na Defesa; avariar de novo destrói (Ameaças de Arton p. 375)">${damageOf(item) ? 'Destruir' : 'Avariar'}</button>`}` : ''
      });
    }).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhuma arma, armadura, escudo, esotérico, ferramenta ou vestuário na ficha.</p>';
    const counts = Object.fromEntries(Object.keys(CATEGORIES).map(k => [k, (this.forgeCatalog ?? []).filter(r => r.cat === k).length]));
    const chip = (value, label, n = null) => `<button type="button" class="t20tk-chip ${this.ui.forgeCat === value ? 'is-on' : ''}" data-action="forgeCat" data-value="${value}">${escapeHtml(label)}${n !== null ? ` <span class="t20tk-count">${n}</span>` : ''}</button>`;
    const filters = `<section class="t20tk-bz-filters">
      <label class="t20tk-search"><span aria-hidden="true"><i class="fa-solid fa-magnifying-glass" inert></i></span><input type="search" data-forge-query value="${escapeHtml(this.ui.forgeQuery)}" placeholder="Buscar pelo nome ou livro…" aria-label="Buscar item"></label>
      <div class="t20tk-chips" role="group" aria-label="Tipo">${chip('', 'Todos')}${Object.values(CATEGORIES).map(c => chip(c.id, c.label, counts[c.id])).join('')}</div>
      ${this.#bookPick('forgeBook', this.forgeCatalog)}
      <span class="t20tk-bz-count" data-forge-count>${this.forgeRows().length} itens</span>
    </section>`;
    return `${head}<section class="t20tk-fab-section"><h3>Itens da ficha</h3>${ownList}</section>
      <section class="t20tk-fab-section"><h3>Forjar item novo</h3>${filters}<ol class="t20tk-bz-list" data-region="forge-results">${this.#renderForgeRows(f)}</ol></section>`;
  }

  /* ---------- lista ---------- */

  planLines(info) {
    return this.plan.map((e, i) => ({ i, line: planLine(this.actor, e, { recipes: this.recipes ?? [], info }) })).filter(x => x.line);
  }

  #renderPlan(info) {
    if (!this.actor || !info) return '<p class="t20tk-bz-empty">Abra pela ficha para planejar.</p>';
    const head = '<p class="t20tk-bz-note">Monte a lista com o botão <b>Lista</b> em Receitas e em Poções e pergaminhos. Cada item tem o próprio teste: Escolher 10 quando já basta, senão rola. A matéria-prima é paga antes e se perde na falha. Poções entram sem aprimoramentos (para escolher, use Poção…).</p>';
    const rows = this.planLines(info);
    if (!rows.length) return `${head}<p class="t20tk-bz-empty">A lista está vazia.</p>`;
    const gm = !!game.user?.isGM;
    const sum = planSummary(rows.map(r => r.line).filter(l => l.ok || gm));
    const list = rows.map(({ i, line: l }) => cardHTML({
      img: l.recipe.img, status: l.ok ? (l.chance >= 100 ? 'allowed' : 'review') : 'blocked', name: `${l.units > 1 ? `${l.units}× ` : ''}${l.recipe.name}`,
      metaHtml: `${escapeHtml(l.recipe.kindLabel)} • <b>CD ${l.test.dc}</b> • ${escapeHtml(l.test.skill.label)} ${escapeHtml(sign(l.test.bonus))} • ${l.take === 'ten' ? 'Escolher 10' : 'rolar'} (${l.chance}%) • matéria-prima <b>${escapeHtml(formatTC(l.cost))}</b> • ${l.hours === 1 ? '1 hora' : '1 dia'}${l.fast ? ' (tempo menor, −5)' : ''}`,
      sub: l.reason,
      side: `${l.recipe.kind === 'prato' ? '' : `<button type="button" class="t20tk-ui-button ${l.units > 1 ? 't20tk-ui-button--primary' : ''}" data-action="planTwo" data-index="${i}" title="Duas unidades no mesmo tempo, com −5 no teste">2×</button>`}${info.fastCraft && canFast(l.recipe) ? `<button type="button" class="t20tk-ui-button ${l.fast ? 't20tk-ui-button--primary' : ''}" data-action="planFast" data-index="${i}" title="Uma hora em vez de um dia, com −5 no teste (Fabricação acelerada)">1 h</button>` : ''}<button type="button" class="t20tk-ui-button" data-action="planRemove" data-index="${i}" aria-label="Tirar da lista"><i class="fa-solid fa-xmark" inert></i></button>`
    })).join('');
    const short = this.planOpts.pay && sum.cost > info.money;
    return `${head}<ol class="t20tk-bz-list">${list}</ol>
      <section class="t20tk-fab-section">
        <div class="t20tk-metrics">
          ${metric('Matéria-prima', formatTC(sum.cost))}
          ${metric('Tempo', sum.text)}
          ${metric('Sucessos esperados', `${sum.expected} de ${rows.filter(r => r.line.ok || gm).length}`)}
          ${metric('Dinheiro', formatTC(info.money))}
        </div>
        ${short ? `<p class="t20tk-bz-warn">Faltam ${escapeHtml(formatTC(sum.cost - info.money))} para a matéria-prima.</p>` : ''}
        <div class="t20tk-wz-chips" data-plan-opts>
          <label class="t20tk-bz-check"><input type="checkbox" name="pay" ${this.planOpts.pay ? 'checked' : ''}> Descontar a matéria-prima do dinheiro</label>
          ${gm ? `<label class="t20tk-bz-check"><input type="checkbox" name="advance" ${this.planOpts.advance ? 'checked' : ''}> Avançar o relógio do mundo pelo tempo total</label>` : ''}
        </div>
        <div class="t20tk-wz-chips">
          <button type="button" class="t20tk-ui-button" data-action="planClear">Esvaziar</button>
          <button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="planCraft" ${short ? 'disabled' : ''}><i class="fa-solid fa-hammer" inert></i> Fabricar tudo</button>
        </div>
      </section>`;
  }

  #renderMeals() {
    if (!this.actor) return '<p class="t20tk-bz-empty">Abra pela ficha.</p>';
    const now = game.time?.worldTime ?? 0;
    const fx = activeFood(this.actor).filter(e => e.flags?.[MODULE_ID]?.food?.day);
    const left = until => {
      const h = Math.max(0, Math.ceil((Number(until) - now) / 3600));
      return h >= 24 ? '1 dia' : `${h} h`;
    };
    const today = fx.length ? `<ol class="t20tk-bz-list">${fx.map(e => {
      const f = e.flags[MODULE_ID].food;
      const lines = [f.tempPV ? `+${f.tempPV} PV temporários` : '', f.tempPM ? `+${f.tempPM} PM temporários` : '', f.restPV && !f.restUsed ? `+${f.restPV} PV/nível no próximo descanso` : '', f.restPM && !f.restUsed ? `+${f.restPM} PM/nível no próximo descanso` : '', f.restUsed ? 'bônus de descanso já usado' : ''].filter(Boolean);
      return cardHTML({ img: e.img, name: f.name, meta: `Refeição do dia · resta ${left(f.until)}`, sub: lines.join('; ') || 'Efeito descrito no texto do prato.', side: `<button type="button" class="t20tk-ui-button" data-action="endFood" data-id="${e.id}">Encerrar</button>` });
    }).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhuma refeição especial hoje.</p>';
    const foods = sheetFoods(this.actor);
    const pantry = foods.length ? `<ol class="t20tk-bz-list">${foods.map(({ item, benefit, special, mestreCuca }) => cardHTML({
      img: item.img, status: special ? 'allowed' : 'review', name: item.name,
      meta: `${Number(item.system?.qtd) || 0} unidade(s)${mestreCuca ? ' · Mestre Cuca' : ''}${item.flags?.[MODULE_ID]?.crafted?.tempero ? ' · Tempero especial' : ''}${special ? ' · prato especial' : ''}`,
      sub: benefitLines(benefit).join('; '),
      side: this.actor.isOwner ? `<button type="button" class="t20tk-ui-button ${special ? 't20tk-ui-button--primary' : ''}" data-action="eat" data-id="${item.id}">Comer</button>` : ''
    })).join('')}</ol>` : '<p class="t20tk-bz-empty">Nenhuma comida no inventário. Fabrique uma em Receitas ou compre.</p>';
    return `<section class="t20tk-fab-section"><h3>Hoje</h3>${today}</section>
      <section class="t20tk-fab-section"><h3>No inventário</h3>${pantry}
      <p class="t20tk-bz-note">Os benefícios de um prato especial duram um dia. Prato do Aventureiro e Sopa de Peixe somam no próximo descanso do sistema; o bônus em teste (Batata Ambiciosa) aparece desmarcado na janela de rolagem.</p></section>`;
  }

  /* ---------- trabalho ---------- */

  #renderWork() {
    if (!this.actor) return '<p class="t20tk-bz-empty">Abra pela ficha para trabalhar.</p>';
    const o = this.workOpts;
    const gm = !!game.user?.isGM;
    const own = !!this.actor.isOwner;
    const select = (name, list, value) => `<select name="${name}">${list.map(([v, label]) => `<option value="${escapeHtml(v)}" ${v === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;
    const button = (kind, label, ok) => `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="work" data-kind="${kind}" ${own && ok ? '' : 'disabled'}>${label}</button>`;
    const block = (title, text, fields, foot) => `<section class="t20tk-fab-section"><h3>${title}</h3><p class="t20tk-bz-note">${text}</p>${fields}<div class="t20tk-wz-chips">${foot}</div></section>`;
    const living = livingSkills(this.actor);
    const chosen = living.find(s => s.key === o.living) ?? living[0];
    const show = showSkill(this.actor), bet = betSkill(this.actor);
    const line = s => (s ? `${escapeHtml(s.label)} ${sign(s.value)}${s.trained ? '' : ' (não treinado)'}` : 'Perícia não encontrada na ficha');
    const noTools = chosen?.craft && !hasSkillTools(this.actor, chosen);
    return `<div data-work-opts>
      <div class="t20tk-wz-chips"><label class="t20tk-pl-field">Sustento e apresentação ${select('take', [['roll', 'Rolar'], ['ten', 'Escolher 10']], o.take)}</label>
        ${gm ? `<label class="t20tk-bz-check"><input type="checkbox" name="advance" ${o.advance ? 'checked' : ''}> Avançar o relógio do mundo</label>` : ''}</div>
      ${block('Sustento', 'Uma semana de trabalho, CD 15: T$ 1, mais T$ 1 por ponto acima da CD (JdA p. 122). Adestramento, Cura e Sobrevivência dependem do mestre.',
        living.length ? `<label class="t20tk-pl-field">Perícia ${select('living', living.map(s => [s.key, `${s.label} ${sign(s.value)}`]), chosen.key)}</label>${noTools ? '<p class="t20tk-bz-warn">Não achei os instrumentos deste Ofício na ficha: −5 no teste.</p>' : ''}` : '<p class="t20tk-bz-warn">Nenhum Ofício treinado na ficha.</p>',
        button('living', 'Trabalhar uma semana', living.length))}
      ${block('Apresentação', 'Um dia, CD 20: T$ 1d6, mais T$ 1d6 para cada 5 pontos acima da CD (JdA p. 116).',
        `<p class="t20tk-bz-meta">${line(show)}</p><label class="t20tk-pl-field">Lugar ${select('venue', VENUES.map(v => [v.id, v.label]), o.venue)}</label>`,
        button('show', 'Apresentar-se', show?.trained || (gm && show)))}
      ${block('Apostar', 'Uma noite de jogatina. Total 9 ou menos perde tudo; 10 a 14, metade; 15 a 19 empata; 20, o dobro; 30, o triplo; 40, o quíntuplo da aposta (JdA p. 120).',
        `<p class="t20tk-bz-meta">${line(bet)}</p><label class="t20tk-pl-field">Mesa ${select('bet', BETS.map(b => [b.id, `${b.label} (T$ ${b.formula.replace(' * 1000', ' × 1.000')})`]), o.bet)}</label>`,
        button('bet', 'Apostar', bet?.trained || (gm && bet)))}
      ${block('Noite de wyrt', 'Na Véu Escarlate, em Vectora: passou, ganha a aposta; por 10 ou mais, quatro vezes; falhou, perde. Blefar dá +2 ou mais (ou −5), trapacear dá +10 (Uma Visita a Vectora p. 34).',
        `<p class="t20tk-bz-meta">${line(bet)}</p><label class="t20tk-pl-field">Mesa ${select('wyrt', WYRT.map(w => [w.id, `${w.label} (${w.text})`]), o.wyrt)}</label><label class="t20tk-pl-field">Truque ${select('trick', [['', 'nenhum'], ['blefar', 'Blefar (Enganação CD 20)'], ['trapacear', 'Trapacear (Ladinagem CD 25)']], o.trick)}</label>`,
        button('wyrt', 'Jogar', bet?.trained || (gm && bet)))}
      ${this.#renderWorkPowers({ block, button, select, line, bet, gm })}
      ${helpList(this.actor).map(h => block(escapeHtml(h.title), escapeHtml(h.text), '', h.buttons.map(([id, label, ok]) => button(`help:${id}`, escapeHtml(label), ok)).join(''))).join('')}
      ${this.#renderServices({ block, button, select })}
      ${this.#renderDowntime({ block, button, select })}
    </div>`;
  }

  /** Serviços da Tabela 3-6: estadia com o descanso, condução, curandeiro e magia encomendada. */
  #renderServices({ block, button, select }) {
    const o = this.workOpts;
    const price = kind => formatTC(toTC(serviceQuote(kind, o).price));
    return block('Estadia', 'Paga a noite e já faz o descanso do sistema na condição dela (JdA p. 163).',
      `<label class="t20tk-pl-field">Quarto ${select('stay', STAYS.map(s => [s.id, s.label]), o.stay)}</label><label class="t20tk-bz-check"><input type="checkbox" name="care" ${o.care ? 'checked' : ''}> Curandeiro: cuidados prolongados (T$ ${HEALER_PRICE})</label>`, button('stay', `Pagar ${price('stay')} e dormir`, true))
      + block('Viagem e mensagens', 'Preço por quilômetro. O balão pode cair: 1 chance em 20 a cada 100 km.',
        `<label class="t20tk-pl-field">Serviço ${select('fare', FARES.map(f => [f.id, f.label]), o.fare)}</label><label class="t20tk-pl-field">Quilômetros <input type="number" name="km" min="1" value="${escapeHtml(o.km)}"></label>`, button('fare', `Pagar ${price('fare')}`, true))
      + block('Curandeiro e magia encomendada', 'Curandeiro: tratamento de doença ou veneno. Magia: T$ 10 vezes o quadrado dos PM, já com aprimoramentos. Achar quem lance o 4º círculo ou mais depende do mestre.',
        `<label class="t20tk-pl-field">PM da magia <input type="number" name="pm" min="1" value="${escapeHtml(o.pm)}"></label>`, `${button('healer', `Curandeiro (${price('healer')})`, true)}${button('spell', `Magia (${price('spell')})`, true)}`)
      + block('Pequenos luxos', `${escapeHtml(TREATS.find(t => t.id === o.treat)?.text ?? '')} (${o.treat === 'cerimonia' || o.treat === 'sacramento' ? 'Deuses de Arton p. 54' : 'Heróis de Arton p. 239'})`,
        `<label class="t20tk-pl-field">Serviço ${select('treat', TREATS.map(t => [t.id, t.label]), o.treat)}</label>`, button('treat', `Pagar ${price('treat')}`, true));
  }

  /** Custo de vida, treinamento e busca: uma ação por mês. */
  /** Atividades na cidade (regra opcional): uma por dia, com o bônus até o fim da aventura. */
  #activityBlock({ block, button, select, check }) {
    const o = this.workOpts, x = ACTIVITIES[o.activity], picks = activityChoices(this.actor, o.activity);
    return block('Atividade na cidade', `Oito horas, uma por dia, com um bônus até o fim da aventura. ${escapeHtml(x.text ?? '')} (Fim dos Tempos, Arco 2 p. 76)`,
      `<label class="t20tk-pl-field">Atividade ${select('activity', Object.entries(ACTIVITIES).map(([k, a]) => [k, `${a.label}${a.cost ? ` (T$ ${a.cost})` : ''}`]), o.activity)}</label>
      ${picks.length ? `<label class="t20tk-pl-field">Perícia (+2) ${select('activityPick', picks, o.activityPick)}</label>` : ''}${check('shared', 'Junto de outro personagem: o contador da aventura já foi gasto')}`, button('activity', 'Fazer a atividade', true));
  }

  #renderDowntime({ block, button, select }) {
    const a = this.actor, o = this.workOpts, level = actorLevel(a);
    const check = (name, label) => `<label class="t20tk-bz-check"><input type="checkbox" name="${name}" ${o[name] ? 'checked' : ''}> ${label}</label>`;
    const attrs = Object.keys(CONFIG.T20?.atributos ?? {}).map(k => [k, `${game.i18n.localize(CONFIG.T20.atributos[k])} ${sign(Number(a.system?.atributos?.[k]?.value) || 0)}`]);
    const skills = sheetSkills(a).map(s => [s.key, `${s.label} ${sign(s.value)}`]);
    o.first ||= skills[0]?.[0] ?? '';
    o.second ||= skills[0]?.[0] ?? '';
    const have = trainedBenefits(a).length;
    return block('Custo de vida', 'Um mês de moradia, comida, roupas e transporte. Define a condição de descanso padrão (JdA p. 277).',
      `<label class="t20tk-pl-field">Padrão ${select('life', LIFESTYLES.map(l => [l.id, `${l.label} (T$ ${l.cost}, descanso em condição ${l.rest})`]), o.life)}</label>`, button('life', 'Pagar o mês', true))
      + block('Treinamento', `Um mês. Três testes do atributo, CD ${trainingDC(level)}: com dois sucessos, recebe um benefício do próximo nível, que sai ao subir de nível (JdA p. 277).`,
        `<label class="t20tk-pl-field">Atributo ${select('attr', attrs, o.attr)}</label>${check('paid', `Treino pago (T$ ${TRAINING_COST * level}, se o mestre cobrar)`)}${have ? `<p class="t20tk-bz-meta">${have} benefício${have === 1 ? '' : 's'} neste nível.</p>` : ''}`, button('train', 'Treinar', attrs.length))
      + (getTableRules().cityActivities ? this.#activityBlock({ block, button, select, check }) : '')
      + (getTableRules().overcome && level >= OVERCOME_LEVEL && openComplications(a).length ? block('Superar complicação', `Um mês, T$ ${TRAINING_COST * level} e os testes do treinamento, com o atributo escolhido acima. Pede também uma ação marcante em jogo, combinada com o mestre (Heróis de Arton p. 287).`,
        `<label class="t20tk-pl-field">Complicação ${select('complication', openComplications(a).map(i => [i.id, i.name]), o.complication)}</label>`, button('overcome', 'Superar', attrs.length)) : '')
      + block('Busca', `Um mês. A perícia do jogador, a do mestre e uma da tabela, CD ${questDC(level, o.bold)}: dois sucessos conseguem o objetivo; três rendem mais; nenhum traz um castigo (JdA p. 278).`,
        `<label class="t20tk-pl-field">Perícia do jogador ${select('first', skills, o.first)}</label><label class="t20tk-pl-field">Perícia do mestre ${select('second', skills, o.second)}</label>
        <label class="t20tk-pl-field">Bônus por boa ideia <input type="number" name="bonus" min="0" max="5" value="${Number(o.bonus) || 0}"></label>${check('bold', 'Busca ousada (+5 na CD, uma recompensa a mais)')}`, button('quest', 'Fazer a busca', skills.length))
      + (getTableRules().playMinorGod ? block('Deus menor', 'Buscas com as perícias escolhidas acima: duas recompensas sobem o status divino, e cada recompensa rende uma dádiva. O desafio divino vem no início de cada tempo entre aventuras (Deuses de Arton p. 233).', this.#divineText(), this.#divineButtons(button)) : '');
  }

  #divineText() {
    const s = divineOf(this.actor);
    if (!s) return '<p class="t20tk-bz-meta">Depois de um feito que faça outros verem o personagem como sagrado, comece por aqui.</p>';
    const now = statusNow(this.actor);
    const gifts = s.dadivas.map(d => giftOf(d.id).label).join(', ');
    return `<p class="t20tk-bz-meta">${escapeHtml([s.conceito || 'Sem conceito', NATURES.find(([k]) => k === s.natureza)[1], s.guardiao ? 'guardião divino' : ''].filter(Boolean).join(' · '))}. Status divino <b>${s.status}</b>${now < s.status ? ` (vale ${now} nesta aventura)` : ''}, ${s.recompensas} de 2 recompensas para o próximo.${s.status ? ` Dádivas: ${escapeHtml(gifts || 'nenhuma')}; pode receber mais ${giftSlots(s)}.` : ''}</p>`;
  }

  #divineButtons(button) {
    const s = divineOf(this.actor);
    return `${button('divineEdit', s ? 'Editar' : 'Começar a ascensão', true)}${s ? `${button('divineStatus', 'Busca de fiéis', s.status < 5)}${button('divineGift', 'Busca de dádivas', giftSlots(s) > 0)}${button('divineChallenge', 'Desafio divino', s.status > 0)}` : ''}`;
  }

  /** Poderes que rendem dinheiro: só aparecem para quem tem. */
  #renderWorkPowers({ block, button, select, line, bet, gm }) {
    const a = this.actor;
    const thief = thiefSkill(a), wealth = wealthLevel(a), title = titleLevel(a);
    const out = [];
    if (thief) out.push(block('Punguista', 'Um dia de furtos, Ladinagem CD 15: o dobro do sustento. Na falha, pode haver problemas com a lei (JdA p. 89).', `<p class="t20tk-bz-meta">${line(thief)}</p>`, button('thief', 'Passar o dia furtando', true)));
    if (bet && hasPower(a, 'Apostador')) out.push(block('Apostador', 'Um dia numa mesa de valor alto. Passou na CD, ganha o valor; falhou, perde o mesmo valor (JdA p. 47).',
      `<p class="t20tk-bz-meta">${line(bet)}</p><label class="t20tk-pl-field">Mesa ${select('gamble', GAMBLES.map(g => [g.id, `T$ ${g.stake.toLocaleString('pt-BR')} (CD ${g.dc})`]), this.workOpts.gamble)}</label>`, button('gamble', 'Jogar o dia todo', true)));
    const used = id => usedThisAdventure(a, id);
    if (wealth) out.push(block('Riqueza', 'Uma vez por aventura: 1d20 + Carisma + nível de nobre em Tibares de ouro, se a família ou os negócios alcançam você (JdA p. 80).', used('riqueza') ? '<p class="t20tk-bz-meta">Já usada nesta aventura.</p>' : '', button('wealth', 'Receber', !used('riqueza'))));
    if (title) out.push(block('Título', `No início de cada aventura: ${TITLE_GOLD * title} TO de rendimentos, ou a ajuda de um parceiro veterano (JdA p. 55 e 80).`, used('titulo') ? '<p class="t20tk-bz-meta">Já recebido nesta aventura.</p>' : '', button('title', 'Receber', !used('titulo'))));
    if (gm && (used('riqueza') || used('titulo'))) out.push(`<div class="t20tk-wz-chips"><button type="button" class="t20tk-ui-button" data-action="work" data-kind="adventure">Aventura nova: liberar de novo</button></div>`);
    return out.join('');
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender() {
    this.element.querySelector('[data-work-opts]')?.addEventListener('change', ev => {
      const el = ev.target;
      if (el.name in this.workOpts) { this.workOpts[el.name] = el.type === 'checkbox' ? el.checked : el.value; this.render(); }
    });
    this.element.querySelector('[data-plan-opts]')?.addEventListener('change', ev => {
      if (ev.target.name in this.planOpts) { this.planOpts[ev.target.name] = ev.target.checked; this.render(); }
    });
    this.element.querySelectorAll('[data-fab-book]').forEach(s => s.addEventListener('change', () => { this.ui[s.dataset.fabBook] = s.value; this.render(); }));
    const forgeInput = this.element.querySelector('[data-forge-query]');
    let forgeTimer = null;
    forgeInput?.addEventListener('input', ev => {
      clearTimeout(forgeTimer);
      forgeTimer = setTimeout(() => {
        this.ui.forgeQuery = ev.target.value;
        const list = this.element.querySelector('[data-region="forge-results"]');
        if (list) list.innerHTML = this.#renderForgeRows();
        const count = this.element.querySelector('[data-forge-count]');
        if (count) count.textContent = `${this.forgeRows().length} itens`;
      }, 150);
    });
    const input = this.element.querySelector('[data-fab-query]');
    let timer = null;
    input?.addEventListener('input', ev => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.ui.query = ev.target.value;
        const list = this.element.querySelector('[data-region="results"]');
        if (list) list.innerHTML = this.#renderRows();
        const count = this.element.querySelector('[data-fab-count]');
        if (count) count.textContent = `${this.rows().length} receitas`;
      }, 150);
    });
  }

  _onFirstRender() {
    watchActor(this, { hooks: ['createItem', 'deleteItem', 'updateItem', 'updateActor', 'createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect'], ignore: ['system.attributes.pv'] });
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static #onView(event, target) { this.ui.view = target.dataset.view; this.render(); }
  static #onKind(event, target) { this.ui.kind = target.dataset.value; this.render(); }
  static #onForgeCat(event, target) { this.ui.forgeCat = target.dataset.value; this.render(); }

  static async #onForge(event, target) {
    if (!this.actor) return ui.notifications.warn('Abra a Fabricação pela ficha do personagem.');
    const item = target.dataset.id ? this.actor.items.get(target.dataset.id) : null;
    const entry = item ? null : this.forgeCatalog?.find(r => r.uuid === target.dataset.uuid);
    if (!item && !entry) return;
    try { await forgeItem(this.actor, item ? { item } : { entry }); }
    catch (error) {
      console.error('[T20 Toolkit] Forja:', error);
      ui.notifications.error(`Não foi possível forjar: ${error.message}`);
    }
  }

  static async #onDamageItem(event, target) {
    const item = this.actor?.items.get(target.dataset.id);
    if (!item) return;
    try { await damageItem(item); await this.render(); }
    catch (error) {
      console.error('[T20 Toolkit] Avaria:', error);
      ui.notifications.error(`Não foi possível avariar: ${error.message}`);
    }
  }

  static async #onRepair(event, target) {
    const item = this.actor?.items.get(target.dataset.id);
    if (!item) return;
    try { await repairItem(this.actor, item); await this.render(); }
    catch (error) {
      console.error('[T20 Toolkit] Conserto:', error);
      ui.notifications.error(`Não foi possível consertar: ${error.message}`);
    }
  }

  static async #onWork(event, target) {
    if (!this.actor) return;
    const o = this.workOpts;
    target.disabled = true;
    try {
      if (target.dataset.kind.startsWith('help:')) await runHelp(this.actor, target.dataset.kind.slice(5));
      else if (target.dataset.kind === 'living') await workLiving(this.actor, { key: o.living, take: o.take, advance: o.advance });
      else if (target.dataset.kind === 'show') await workShow(this.actor, { venue: o.venue, take: o.take, advance: o.advance });
      else if (target.dataset.kind === 'thief') await workThief(this.actor, { take: o.take, advance: o.advance });
      else if (target.dataset.kind === 'gamble') await workGamble(this.actor, { table: o.gamble, advance: o.advance });
      else if (target.dataset.kind === 'wyrt') await workWyrt(this.actor, { table: o.wyrt, trick: o.trick });
      else if (target.dataset.kind === 'wealth') await workWealth(this.actor);
      else if (target.dataset.kind === 'title') await workTitle(this.actor);
      else if (['stay', 'fare', 'healer', 'spell', 'treat'].includes(target.dataset.kind)) await hireService(this.actor, target.dataset.kind, o);
      else if (target.dataset.kind === 'life') await payLifestyle(this.actor, o.life);
      else if (target.dataset.kind === 'activity') await doActivity(this.actor, o.activity, { pick: o.activityPick, free: o.shared });
      else if (target.dataset.kind === 'train') await train(this.actor, { attr: o.attr, paid: o.paid, advance: o.advance });
      else if (target.dataset.kind === 'overcome') await overcomeComplication(this.actor, o.complication, { attr: o.attr, advance: o.advance });
      else if (target.dataset.kind === 'quest') await quest(this.actor, { first: o.first, second: o.second, bold: o.bold, bonus: o.bonus, advance: o.advance });
      else if (target.dataset.kind === 'divineEdit') await editDivine(this.actor);
      else if (target.dataset.kind === 'divineStatus') await ascendQuest(this.actor, o);
      else if (target.dataset.kind === 'divineGift') await giftQuest(this.actor, o);
      else if (target.dataset.kind === 'divineChallenge') await rollChallenge(this.actor, o);
      else if (target.dataset.kind === 'adventure') await resetAdventure(this.actor);
      else await workBet(this.actor, { bet: o.bet });
    } catch (error) {
      console.error('[T20 Toolkit] Trabalho:', error);
      ui.notifications.error(`Não foi possível trabalhar: ${error.message}`);
    }
    this.render();
  }

  static async #onCraft(event, target) {
    if (!this.actor) return ui.notifications.warn('Abra a Fabricação pela ficha do personagem.');
    const recipe = this.recipes?.find(r => r.uuid === target.dataset.uuid);
    if (!recipe) return;
    try { await craftRecipe(this.actor, recipe); }
    catch (error) {
      console.error('[T20 Toolkit] Fabricação:', error);
      ui.notifications.error(`Não foi possível fabricar: ${error.message}`);
    }
  }

  static async #onCraftSpell(event, target) {
    if (!this.actor) return;
    const entry = spellRecipes(this.actor).find(e => e.spell.id === target.dataset.id);
    if (!entry) return;
    const recipe = target.dataset.kind === 'bebida' ? entry.drink.recipe : target.dataset.kind === 'pocao' ? entry.potion.recipe : entry.scroll.recipe;
    try { await craftRecipe(this.actor, recipe, { spell: entry.spell }); }
    catch (error) {
      console.error('[T20 Toolkit] Fabricação:', error);
      ui.notifications.error(`Não foi possível fabricar: ${error.message}`);
    }
  }

  static async #onArtist(event, target) {
    const item = this.actor?.items.get(target.dataset.id);
    if (!item) return;
    try { await artistOfArms(this.actor, item); this.render(); }
    catch (error) { console.error('[T20 Toolkit] Artista das Armas:', error); ui.notifications.error(`Não foi possível infundir: ${error.message}`); }
  }

  /** Psicografia (Deuses de Arton p. 40): escolhe a magia divina no compêndio e fabrica o pergaminho. */
  static async #onPsico() {
    if (this.actor) await psicografia(this.actor).catch(error => ui.notifications.error(`Não foi possível fabricar: ${error.message}`));
  }

  static async #onEat(event, target) {
    const item = this.actor?.items.get(target.dataset.id);
    if (item) await eatFood(this.actor, item);
  }

  static async #onEndFood(event, target) {
    const effect = this.actor?.effects.get(target.dataset.id);
    if (!effect) return;
    const name = effect.flags?.[MODULE_ID]?.food?.name;
    const ids = this.actor.effects.filter(e => e.flags?.[MODULE_ID]?.food?.name === name).map(e => e.id);
    await this.actor.deleteEmbeddedDocuments('ActiveEffect', ids);
  }

  static #onPlanAdd(event, target) {
    if (!this.actor) return ui.notifications.warn('Abra a Fabricação pela ficha do personagem.');
    const { uuid, id, kind } = target.dataset;
    this.plan.push(id ? { spellId: id, kind, two: false } : { uuid, two: false });
    ui.notifications.info(`Na lista: ${this.plan.length} item(ns).`);
    this.render();
  }
  static #onPlanRemove(event, target) { this.plan.splice(Number(target.dataset.index), 1); this.render(); }
  static #onPlanTwo(event, target) { const e = this.plan[Number(target.dataset.index)]; if (e) e.two = !e.two; this.render(); }
  static #onPlanFast(event, target) { const e = this.plan[Number(target.dataset.index)]; if (e) e.fast = !e.fast; this.render(); }
  static #onPlanClear() { this.plan = []; this.render(); }

  static async #onPlanCraft(event, target) {
    if (!this.actor || !this.plan.length) return;
    target.disabled = true;
    try {
      const r = await craftPlan(this.actor, this.plan, { recipes: this.recipes, pay: this.planOpts.pay, advance: this.planOpts.advance });
      if (r) this.plan = r.skipped.map(l => l.entry);
    } catch (error) {
      console.error('[T20 Toolkit] Fabricação:', error);
      ui.notifications.error(`Não foi possível fabricar a lista: ${error.message}`);
    }
    this.render();
  }

  static async #onNewDay() { if (this.actor) await clearFood(this.actor); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openFabricacao({ actor = null, view = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-fabricacao-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) {
    if (view) existing.ui.view = view;
    return reopen(existing);
  }
  const app = new FabricacaoApp({ actor, view, ...hostedWide() });
  await present(app);
  return app;
}
