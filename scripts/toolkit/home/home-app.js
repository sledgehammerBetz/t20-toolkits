/**
 * Início = painel do personagem.
 * Mostra o personagem (PV, PM, classes, devoção), o que está pendente em cada ferramenta com um botão
 * que leva direto à solução, e as ferramentas que fazem sentido para ele. Sem personagem: escolha um dos seus.
 * Só lê a ficha; nada aqui altera dados.
 */
import { watchActor } from '../ui/live-refresh.js';
import { MODULE_ID, MODULE_VERSION } from '../../constants.js';
import { openReport } from '../beta.js';
import { escapeHtml, fold, actorClasses, actorSpells, arcanistPaths } from '../core/t20.js';
import { toolFrame, onNavigate, onTheme, reopen, ico, toolInfo } from '../ui/frame.js';
import { coinsOf, totalTC, formatTC } from '../core/wallet.js';
import { hosted, present, isHosted } from '../ui/shell-app.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { TOOLKIT_FEATURES } from '../features.js';
import { plural } from '../ui/components.js';
import { buildCasterProfiles, learningCapacity, applySpellPowers } from '../core/caster-rules.js';
import { crossClassExtra, spellPowers } from '../core/caster-context.js';
import { buildTimeline, gainsAt } from '../planner/planner-rules.js';
import { getTableRules, retrainStatus } from '../core/table-rules.js';
import { engenhocaState, isEngenhoca, isInventorClass } from '../engenhocas/engenhocas-rules.js';
import { dayKey } from '../grimorio/grimorio-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const TOOL_OF = { leveler: 'planner' };

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const today = () => dayKey(globalThis.game?.time?.components, globalThis.game?.time?.worldTime);

/** Pendências e resumo do personagem (função pura sobre o ator). */
export function homeSummary(actor, { rules = getTableRules(), isGM = false, day = today() } = {}) {
  const classes = actorClasses(actor);
  const level = classes.reduce((s, c) => s + c.level, 0);
  const items = [...(actor?.items ?? [])];
  const todo = [];
  const info = [];
  const relevant = new Set(['leveler', 'buscador', 'loja', 'grupo']);

  // Planejador
  const plan = actor?.getFlag?.(MODULE_ID, 'plan')?.levels ?? {};
  if (level === 0) todo.push({ tone: 'warn', tool: 'leveler', text: 'O personagem ainda não foi criado.', action: 'Criar personagem' });
  else if (level < 20) {
    const next = level + 1;
    const row = buildTimeline(classes.map(c => ({ name: c.name, level: c.level })), plan).find(r => r.level === next);
    if (!row?.cls) todo.push({ tone: 'info', tool: 'leveler', text: `${next}º nível ainda sem plano.`, action: 'Planejar' });
    else {
      const g = gainsAt(row.cls, row.classLevel);
      const missing = g.gains.filter(x => ['power', 'path'].includes(x.kind) && !plan[next]?.picks?.[x.id]);
      if (missing.length) todo.push({ tone: 'warn', tool: 'leveler', text: `${next}º nível (${row.cls} ${row.classLevel}): falta escolher ${missing.map(x => x.label).join(', ')}.`, action: 'Escolher' });
      else info.push({ tool: 'leveler', text: `${next}º nível planejado: ${row.cls} ${row.classLevel}. Pronto para aplicar quando subir.` });
    }
  }
  const rt = retrainStatus(rules, { level, usedAt: num(actor?.getFlag?.(MODULE_ID, 'retrain')?.usedAt), isGM });
  if (level > 0 && rt.allowed && rules.retrain === 'levelUp') info.push({ tool: 'leveler', text: 'Retreino disponível neste nível (uma troca).' });
  const extras = actor?.getFlag?.(MODULE_ID, 'extraGains') ?? [];
  if (extras.length) info.push({ tool: 'leveler', text: `${plural(extras.length, 'ganho fora da progressão registrado', 'ganhos fora da progressão registrados')}.` });

  // Magias
  const known = actorSpells(actor);
  const profiles = applySpellPowers(buildCasterProfiles({ classes, arcanistPaths: arcanistPaths(actor), extra: crossClassExtra(actor, classes), god: actor?.system?.detalhes?.divindade }), spellPowers(actor), known);
  const casters = profiles.filter(p => p.maxCircle > 0 && p.id !== 'usurpador');
  if (casters.length) {
    const cap = learningCapacity(casters, known);
    if (cap.remaining > 0) todo.push({ tone: 'warn', tool: 'buscador', text: `Pode aprender ${plural(cap.remaining, 'magia nova', 'magias novas')} (até ${Math.max(...casters.map(p => p.maxCircle))}º círculo).`, action: 'Escolher magias' });
    else info.push({ tool: 'buscador', text: `${plural(cap.current, 'magia conhecida', 'magias conhecidas', 'Nenhuma magia conhecida')}${cap.extra ? ` (${plural(cap.extra, 'copiada', 'copiadas')} com Escriba Arcano)` : ''}.` });
  }

  // Grimório (Mago)
  if (arcanistPaths(actor).includes('mago')) {
    relevant.add('grimorio'); relevant.add('escriba');
    const g = actor?.getFlag?.(MODULE_ID, 'grimorio') ?? {};
    const prepared = known.filter(s => s.prepared).length;
    if (g.lastStudyDay !== day) todo.push({ tone: 'info', tool: 'grimorio', text: `Ainda não estudou hoje (${plural(prepared, 'magia memorizada', 'magias memorizadas', 'nenhuma magia memorizada')} de ontem).`, action: 'Estudar' });
    else info.push({ tool: 'grimorio', text: `Estudou hoje: ${plural(prepared, 'magia memorizada', 'magias memorizadas', 'nenhuma magia memorizada')}.` });
  }
  if (items.some(i => i.type === 'poder' && fold(i.name) === 'escriba arcano')) relevant.add('escriba');

  // Usurpador
  const usurp = profiles.find(p => p.id === 'usurpador');
  if (usurp) {
    relevant.add('usurpador');
    const cap = actor?.getFlag?.(MODULE_ID, 'usurpador')?.capture;
    if (usurp.level >= 4) {
      if (cap?.day === day && cap.power) info.push({ tool: 'usurpador', text: `Poder Capturado hoje: ${cap.power} (${cap.god}).` });
      else todo.push({ tone: 'info', tool: 'usurpador', text: 'Nenhum poder capturado hoje.', action: 'Capturar' });
    }
  }

  // Engenhocas
  const engs = items.filter(i => { try { return isEngenhoca(i); } catch { return false; } });
  // Alquimista (variante) só entra com o poder Engenhoqueiro: a variante não se dedica a engenhocas.
  // Engenhoqueiro pego por poder de outra classe (Alma Livre, Diferentão...) também conta.
  const engenhoqueiro = items.find(i => i.type === 'poder' && fold(i.name) === 'engenhoqueiro');
  // Sem o poder Engenhoqueiro não se fabrica engenhoca (JdA p. 68), nem sendo Inventor.
  const inventor = !!engenhoqueiro && (classes.some(c => isInventorClass(c.name)) || !!engenhoqueiro.flags?.[MODULE_ID]?.via);
  if (engs.length || inventor) {
    relevant.add('engenhocas');
    const jammed = engs.filter(i => { try { return engenhocaState(i).jammed; } catch { return false; } });
    if (jammed.length) todo.push({ tone: 'warn', tool: 'engenhocas', text: `${plural(jammed.length, 'engenhoca enguiçada', 'engenhocas enguiçadas')}: ${jammed.map(i => i.name).join(', ')}.`, action: 'Consertar' });
    else if (engs.length) info.push({ tool: 'engenhocas', text: `${plural(engs.length, 'engenhoca pronta', 'engenhocas prontas')}.` });
    else todo.push({ tone: 'info', tool: 'engenhocas', text: 'Inventor sem engenhocas ainda.', action: 'Fabricar' });
  }

  // Fabricação: quem é treinado em Ofício (alquimista ou cozinheiro), fabrica poções ou pergaminhos, ou tem refeição do dia.
  const magicCrafter = ['escrever pergaminho', 'tinta do mago', 'preparar pocao', 'alquimista iniciado', 'caldeirao do bruxo'].some(n => [...(actor?.items ?? [])].some(i => i.type === 'poder' && fold(i.name) === n));
  const crafts = [...['alqu', 'cozi'].filter(k => actor?.system?.pericias?.[k]?.treinado), ...(magicCrafter ? ['magia'] : [])];
  const meals = [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.food?.day).map(e => e.flags[MODULE_ID].food.name);
  if (crafts.length || meals.length) relevant.add('fabricacao');
  if (meals.length) info.push({ tool: 'fabricacao', text: `Refeição do dia: ${[...new Set(meals)].join(', ')}.` });

  // Golpe Pessoal (Guerreiro)
  const golpes = items.filter(i => i.type === 'poder' && fold(i.name).startsWith('golpe pessoal'));
  if (golpes.length) {
    relevant.add('golpe');
    const built = golpes.filter(i => i.flags?.[MODULE_ID]?.golpe?.name);
    if (built.length < golpes.length) todo.push({ tone: 'info', tool: 'golpe', text: `${golpes.length - built.length} Golpe Pessoal ainda não montado.`, action: 'Montar' });
    else info.push({ tool: 'golpe', text: `Golpe Pessoal: ${built.map(i => i.flags[MODULE_ID].golpe.name).join(', ')}.` });
  }

  // Missas (Clérigo): poderes "Missa: …" na ficha; as que valem hoje aparecem como lembrete.
  const missaPowers = items.filter(i => i.type === 'poder' && /^missa\s*:/.test(fold(i.name)));
  const missasHoje = [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.missa?.id).map(e => e.flags[MODULE_ID].missa.name);
  if (missaPowers.length) relevant.add('missas');
  if (missasHoje.length) info.push({ tool: 'missas', text: `Missas de hoje: ${[...new Set(missasHoje)].join(', ')}.` });
  else if (missaPowers.length) todo.push({ tone: 'info', tool: 'missas', text: `${missaPowers.length} poder${missaPowers.length > 1 ? 'es' : ''} de Missa. Celebre antes da aventura.`, action: 'Celebrar' });

  // Melhor amigo (Treinador): a ficha dele, ligada por flag.
  if (classes.some(c => c.key === 'treinador')) {
    relevant.add('amigo');
    const pals = [...(globalThis.game?.actors ?? [])].filter(a => a.flags?.[MODULE_ID]?.amigo?.treinador === actor.uuid);
    if (pals.length) info.push({ tool: 'amigo', text: `Melhor amigo: ${pals.map(a => a.name).join(', ')}.` });
    else todo.push({ tone: 'info', tool: 'amigo', text: 'O melhor amigo ainda não tem ficha.', action: 'Criar' });
  }

  const sys = actor?.system ?? {};
  return {
    level, classes, todo, info, relevant,
    race: items.find(i => i.type === 'race')?.name ?? '',
    origin: sys.detalhes?.origem ?? '',
    god: sys.detalhes?.divindade ?? '',
    pv: { value: num(sys.attributes?.pv?.value), max: num(sys.attributes?.pv?.max), temp: num(sys.attributes?.pv?.temp) },
    pm: { value: num(sys.attributes?.pm?.value), max: num(sys.attributes?.pm?.max) },
    attrs: Object.fromEntries(['for', 'des', 'con', 'int', 'sab', 'car'].map(k => [k, num(sys.atributos?.[k]?.value)]))
  };
}

export class HomeApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-home-app'],
    tag: 'section',
    window: { title: 'T20 Toolkit', icon: 'fa-solid fa-dungeon', resizable: true },
    position: { width: 940, height: 700 },
    actions: {
      t20nav: onNavigate,
      theme: onTheme,
      openSheet: HomeApp.#onOpenSheet,
      openTool: HomeApp.#onOpenTool,
      pickActor: HomeApp.#onPickActor,
      report: HomeApp.#onReport
    }
  };

  constructor({ actor = null, ...options } = {}) {
    super({ id: `t20tk-home-${actor?.id ?? 'livre'}`, ...options });
    this.actor = actor;
    this._hooks = [];
  }

  get title() { return this.actor ? `T20 Toolkit — ${this.actor.name}` : 'T20 Toolkit'; }

  async _prepareContext() {
    this.summary = this.actor ? homeSummary(this.actor, { isGM: !!game.user?.isGM }) : null;
    return {};
  }

  async _renderHTML() {
    const s = this.summary;
    const coins = this.actor ? totalTC(coinsOf(this.actor)) : 0;
    const frame = {
      tool: 'hub', extra: 't20tk-home', actor: this.actor, who: s ? `Nível ${s.level}` : '', eyebrow: 'Início',
      title: this.actor ? this.actor.name : 'Ferramentas de Arton',
      subtitle: this.actor ? escapeHtml([s.classes.map(c => `${c.name} ${c.level}`).join(' / ') || 'Sem classe', s.race, s.origin].filter(Boolean).join(' · ')) : 'Escolha um personagem para ver o painel dele.',
      chips: s ? [
        s.god ? { ico: 'sun', text: `Devoto de ${s.god}` } : null,
        s.todo.length ? { ico: 'bell', text: `${s.todo.length} pendência${s.todo.length > 1 ? 's' : ''}` } : { ico: 'check', text: 'Nada pendente' }
      ].filter(Boolean) : [],
      stats: s ? [
        { ico: 'heart', label: 'PV', value: `${s.pv.value}/${s.pv.max}` },
        { ico: 'mana', label: 'PM', value: `${s.pm.value}/${s.pm.max}` },
        { ico: 'coins', label: 'Tibares', value: formatTC(coins).replace(/^T\$\s*/, ''), tone: 'gold' },
        { ico: 'up', label: 'Nível', value: s.level }
      ] : []
    };
    const main = this.actor ? this.#renderActor(s) : this.#renderPicker();
    return toolFrame(frame, `<div class="t20tk-home-body">
      <div class="t20tk-home-main">${main}</div>
      <aside class="t20tk-home-side">${this.#renderSide(s)}</aside>
    </div>`);
  }

  /** Título de seção do Figma: ícone dourado, Cinzel e um filete até a borda. */
  #section(icon, title, count = '') {
    return `<header class="t20tk-home-sec">${ico(icon)}<h3>${escapeHtml(title)}</h3><span class="t20tk-home-rule"></span>${count !== '' ? `<small>${count}</small>` : ''}</header>`;
  }

  #toolIco(id) { return toolInfo(TOOL_OF[id] ?? id)?.ico ?? 'home'; }

  #renderPicker() {
    const mine = [...(game.actors ?? [])].filter(a => a.type === 'character' && a.isOwner).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const cards = mine.map(a => {
      const cls = actorClasses(a).map(c => `${c.name} ${c.level}`).join(' / ') || 'sem classe';
      return `<li><button type="button" class="t20tk-home-pick" data-action="pickActor" data-id="${a.id}"><img src="${escapeHtml(a.img)}" alt=""><span><b>${escapeHtml(a.name)}</b><small>${escapeHtml(cls)}</small></span></button></li>`;
    }).join('');
    return `${this.#section('users', 'Seus personagens', mine.length || '')}
      ${mine.length ? `<ul class="t20tk-home-picks">${cards}</ul>` : '<p class="t20tk-bz-note">Você não tem personagens. Crie um na aba Atores e abra o Toolkit pela ficha.</p>'}
      ${this.#renderTools(new Set())}`;
  }

  #renderActor(s) {
    const toolName = id => toolInfo(TOOL_OF[id] ?? id)?.label ?? TOOLKIT_FEATURES.find(f => f.id === id)?.title ?? id;
    const card = t => `<article class="t20tk-home-cont" data-tone="${t.tone ?? 'info'}">
        <header><span class="t20tk-home-tile">${ico(this.#toolIco(t.tool))}</span><span class="t20tk-home-cont-name"><b>${escapeHtml(toolName(t.tool))}</b></span>${t.tone === 'warn' ? `<span class="t20tk-home-tag">${ico('alert')}Pendente</span>` : ''}</header>
        <p>${escapeHtml(t.text)}</p>
        ${t.action ? `<button type="button" class="t20tk-home-go" data-action="openTool" data-tool="${t.tool}">→ ${escapeHtml(t.action)}</button>` : ''}
      </article>`;
    const items = [...s.todo, ...s.info];
    const cont = items.length
      ? `<div class="t20tk-home-conts">${items.map(card).join('')}</div>`
      : '<p class="t20tk-home-clear">✔ Nada pendente. Bom jogo!</p>';
    return `${this.#section('clock', 'Continuar', s.todo.length ? `${s.todo.length} pendente${s.todo.length > 1 ? 's' : ''}` : '')}${cont}
      ${this.#renderTools(s.relevant)}`;
  }

  #renderTools(relevant) {
    const tool = f => `<button type="button" class="t20tk-home-tool" data-action="openTool" data-tool="${f.id}" title="${escapeHtml(f.description)}"><span class="t20tk-home-tile">${ico(this.#toolIco(f.id))}</span><span><b>${escapeHtml(toolInfo(TOOL_OF[f.id] ?? f.id)?.label ?? f.title)}</b><small>${escapeHtml(f.short ?? '')}</small></span></button>`;
    const avail = TOOLKIT_FEATURES.filter(f => ['available', 'preview'].includes(f.status) && (!['regras', 'homebrew', 'encontros'].includes(f.id) || game.user?.isGM));
    const ordered = [...avail.filter(f => relevant.has(f.id)), ...avail.filter(f => !relevant.has(f.id))];
    return `${this.#section('star', 'Todas as ferramentas', ordered.length)}
      <div class="t20tk-home-tools">${ordered.map(tool).join('')}</div>`;
  }

  /** Painel à direita: o personagem e a beta (Figma "Início" > painel). */
  #renderSide(s) {
    const row = (icon, k, v) => `<li>${ico(icon)}<span>${escapeHtml(k)}</span><b>${escapeHtml(String(v))}</b></li>`;
    const who = s ? `${this.#section('user', 'Personagem')}
      <ul class="t20tk-home-rows">
        ${row('swords', 'Classe', s.classes.map(c => `${c.name} ${c.level}`).join(' / ') || '—')}
        ${row('users', 'Raça', s.race || '—')}
        ${row('book2', 'Origem', s.origin || '—')}
        ${row('sun', 'Divindade', s.god || '—')}
      </ul>
      <div class="t20tk-home-attrs">${Object.entries(s.attrs).map(([k, v]) => `<span><small>${k.toUpperCase()}</small><b>${v >= 0 ? '+' : ''}${v}</b></span>`).join('')}</div>
      <button type="button" class="t20tk-home-go" data-action="openSheet">→ Abrir ficha</button>` : '';
    const url = (() => { try { return String(game.settings.get(MODULE_ID, 'feedbackUrl') || ''); } catch { return ''; } })();
    const link = /^https?:\/\//i.test(url) ? `<a class="t20tk-home-go" href="${escapeHtml(url)}" target="_blank" rel="noopener">→ Abrir canal da beta</a>` : '';
    return `${who}<span class="t20tk-nav-fill"></span>
      <div class="t20tk-home-beta">
        <button type="button" class="t20tk-home-report" data-action="report">${ico('alert')}Relatar problema da beta</button>${link}
        <ul class="t20tk-home-rows">${row('gear', 'Versão', MODULE_VERSION)}${row('book2', 'Tormenta20', game.system?.version ?? '?')}</ul>
      </div>`;
  }

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onFirstRender() {
    watchActor(this);
  }

  _onClose(options) {
    for (const [hook, id] of this._hooks) Hooks.off(hook, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  static async #onOpenTool(event, target) {
    const id = target.dataset.tool;
    const api = game.t20Toolkit;
    const key = TOOL_OF[id] ?? id;
    try { await api?.[key]?.open?.({ actor: this.actor }); } catch (error) {
      console.error(`[T20 Toolkit] Falha ao abrir ${id}:`, error);
      ui.notifications?.error?.(`T20 Toolkit: não foi possível abrir ${id}.`);
    }
  }

  static async #onPickActor(event, target) {
    const actor = game.actors?.get(target.dataset.id);
    if (!actor) return;
    // Na janela única, a troca já fecha esta; em janelas separadas, fecha antes de abrir a outra.
    if (!isHosted(this)) await this.close();
    await openHome({ actor });
  }

  static async #onReport() { await openReport({ actor: this.actor }); }

  static #onOpenSheet() { this.actor?.sheet?.render(true); }
}

export async function openHome({ actor = null } = {}) {
  actor ??= globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? game.user?.character ?? null;
  const id = `t20tk-home-${actor?.id ?? 'livre'}`;
  const existing = foundry.applications.instances.get(id);
  if (existing) return reopen(existing);
  const app = new HomeApp({ actor, ...hosted() });
  await present(app);
  return app;
}
