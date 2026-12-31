/**
 * Níveis já aplicados: o que entrou na ficha em cada nível e o Retreino (regra da mesa).
 * Retreino = trocar um poder escolhido num nível por outro. O Planejador apaga o item antigo,
 * cria o novo (marcado com o mesmo nível) e avisa se algum poder da ficha dependia do antigo.
 * Registro: flags['t20-toolkit'].retrain = { usedAt } e flags['t20-toolkit'].retrains = [{ level, from, to, by, at }].
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml, fold, plainText } from '../core/t20.js';
import { searchWords, matchesWords, sortByRelevance, recordText } from '../core/search.js';
import { bookOf } from '../core/books.js';
import { prerequisiteText, evaluatePower, isRepeatable } from './planner-rules.js';
import { getTableRules, retrainStatus } from '../core/table-rules.js';
import { distinctionChoices } from '../distincoes/distincoes-rules.js';
import { postCard } from '../ui/chat.js';
import { powerClassKeys } from '../core/class-levels.js';
import { powerCard, chipRow, toggleRow, bf, bookField, catOf, aumentoAttr, aumentoBloqueio, choiceTaken, GENERAL_CATS } from './level-view.js';
import { powerChoice, powerChoiceLabel, choiceSelect, writeChoice } from './power-choices.js';
import { skillLabels } from './creation-view.js';
import { canRedo } from './retro-view.js';
import { toolkitDialog } from '../ui/dialog.js';

const SWAPPABLE = ['classe', 'geral', 'distincao', 'concedido', 'origem'];
const TIPO_LABEL = { classe: 'Poder de classe', geral: 'Poder geral', distincao: 'Distinção', concedido: 'Poder concedido', origem: 'Poder de origem', ability: 'Habilidade de classe', racial: 'Habilidade racial', complicacao: 'Complicação' };
const strip = html => plainText(html);

const levelOf = item => Number(item?.flags?.[MODULE_ID]?.plannerLevel) || 0;
const isSwappable = item => item?.type === 'poder' && SWAPPABLE.includes(item.system?.tipo);

export function retrainState(app) {
  const c = app.ctxData;
  const usedAt = Number(app.actor?.getFlag?.(MODULE_ID, 'retrain')?.usedAt) || 0;
  return retrainStatus(getTableRules(), { level: c.current, usedAt, isGM: !!game.user?.isGM });
}

/** Itens que entraram na ficha no nível N (marcados pelo Planejador ou listados no histórico). */
function itemsAt(app, level) {
  const h = app.ctxData.history[level] ?? {};
  const ids = new Set(h.created ?? []);
  return [...(app.actor?.items ?? [])].filter(i => ids.has(i.id) || levelOf(i) === level);
}

/* ---------- página de um nível já aplicado ---------- */

export function renderDoneLevel(app) {
  const c = app.ctxData;
  const level = app.selected;
  if (app.browse && app.browse.level === level && app.browse.kind === 'retrain') return renderRetrainBrowser(app);
  app.browse = null;
  const h = c.history[level];
  const st = retrainState(app);
  const can = st.allowed && app.actor?.isOwner;
  const items = itemsAt(app, level);
  const cls = h?.cls ? `${h.cls}${h.classLevel ? ` ${h.classLevel}º` : ''}` : '';
  const row = item => {
    const tipo = item.system?.tipo;
    const label = item.type === 'poder' ? (TIPO_LABEL[tipo] ?? 'Poder') : item.type === 'classe' ? 'Classe' : item.type === 'race' ? 'Raça' : item.type === 'magia' ? 'Magia' : 'Item';
    const from = item.flags?.[MODULE_ID]?.retrainedFrom;
    return `<div class="t20tk-lv-gain" data-kind="${isSwappable(item) ? 'power' : 'ability'}">
      ${item.img ? `<img src="${escapeHtml(item.img)}" alt="">` : '<span class="t20tk-wz-noimg"><i class="fa-solid fa-diamond" inert></i></span>'}
      <span><small>${escapeHtml(label)}</small><b>${escapeHtml(item.name)}</b>${from ? `<em>retreinado (antes: ${escapeHtml(from)})</em>` : ''}</span>
      ${isSwappable(item) && can ? `<button type="button" class="t20tk-ui-button" data-action="rtBrowse" data-item="${item.id}">Retreinar…</button>` : ''}
    </div>`;
  };
  const gained = items.length
    ? `<div class="t20tk-lv-gains">${items.map(row).join('')}</div>`
    : `<p class="t20tk-bz-note">${h ? 'Nenhum item registrado neste nível (só o nível da classe).' : 'Este nível foi feito fora do Planejador: os itens dele não estão registrados. Use "Outros poderes da ficha" abaixo para retreinar.'}</p>`;

  // poderes da ficha sem nível registrado (fichas antigas / adicionados à mão)
  const loose = [...(app.actor?.items ?? [])].filter(i => isSwappable(i) && !levelOf(i) && !Object.values(c.history).some(x => (x.created ?? []).includes(i.id)));
  const others = can && loose.length ? `<details class="t20tk-disclosure t20tk-wz-box" data-key="rt-loose"><summary>Outros poderes da ficha <span class="t20tk-count">${loose.length}</span></summary>
    <div class="t20tk-disclosure-body"><p class="t20tk-bz-note">Poderes sem nível registrado (vindos de antes do Planejador ou adicionados pela ficha). Retreinar aqui conta como troca no ${level}º nível.</p>
    <div class="t20tk-lv-gains">${loose.map(row).join('')}</div></div></details>` : '';

  const log = (app.actor?.getFlag?.(MODULE_ID, 'retrains') ?? []).filter(r => r.level === level);
  const logHtml = log.length ? `<ul class="t20tk-rt-log">${log.map(r => `<li><b>${escapeHtml(r.from)}</b> → <b>${escapeHtml(r.to)}</b> <small>no ${r.at}º nível${r.by ? ` · ${escapeHtml(r.by)}` : ''}</small></li>`).join('')}</ul>` : '';

  const canUndo = level === c.current && h && !h.retro;
  const redo = app.actor?.isOwner && canRedo(c, level);
  const footer = `<footer class="t20tk-wz-foot t20tk-lv-foot">
    ${canUndo ? `<button type="button" class="t20tk-ui-button" data-action="undo" data-level="${level}">Desfazer este nível</button>` : redo ? `<button type="button" class="t20tk-ui-button" data-action="rtrUndo" data-level="${level}">Refazer registro</button>` : '<span></span>'}
    ${c.current < 20 ? `<button type="button" class="t20tk-ui-button t20tk-ui-button--primary" data-action="pickLevel" data-level="${c.current + 1}">Ir para o ${c.current + 1}º nível →</button>` : '<span></span>'}
  </footer>`;

  return `<div class="t20tk-lv-page">
    <h3 class="t20tk-lv-title">${level}º nível de personagem <span class="t20tk-rt-badge">na ficha</span></h3>
    <section class="t20tk-wz-box"><header><b>${h?.creation ? 'Criação do personagem' : cls ? `${escapeHtml(cls)}` : 'O que entrou neste nível'}</b><small>${canUndo ? 'Último nível aplicado: dá para desfazer.' : h?.retro ? 'Registrado depois: o nível foi feito fora do Planejador.' : 'Itens adicionados à ficha neste nível.'}</small></header>${gained}</section>
    <section class="t20tk-wz-box t20tk-rt"><header><b>Retreino</b><small>${escapeHtml(st.reason)}</small></header>
      ${st.allowed ? '<p class="t20tk-bz-note">Clique em <b>Retreinar…</b> num poder para trocá-lo por outro que você cumpra os pré-requisitos neste nível.</p>' : `<p class="t20tk-bz-note">${st.mode === 'off' ? 'O mestre pode ligar o retreino nas Regras da mesa (Progressão → Retreino).' : ''}</p>`}
      ${logHtml}</section>
    ${others}
  </div>${footer}`;
}

/* ---------- escolher o substituto ---------- */

function poolFor(app, old) {
  const tipo = old.system?.tipo;
  const P = app.index.powers;
  if (tipo === 'concedido') return P.filter(p => p.tipo === 'concedido');
  if (tipo === 'origem') return P.filter(p => p.tipo === 'origem');
  const classKeys = new Set(app.ctxData.classes.map(x => x.key));
  const rules = getTableRules();
  const distinctions = new Set(rules.distinctions ? distinctionChoices(P, { originals: rules.oldDistinctions }) : []);
  return P.filter(p => (p.tipo === 'classe' && powerClassKeys(p.subtipo).some(k => k === 'geral' || classKeys.has(k))) || p.tipo === 'geral' || distinctions.has(p));
}

/** Níveis de classe que o personagem tinha no nível `level`, pelo histórico ({ guerreiro: 3 }). null se falta registro. */
export function classesAtLevel(history, level) {
  const out = {};
  for (let l = 1; l <= level; l++) {
    const cls = fold(history?.[l]?.cls ?? '');
    if (!cls) return null;
    out[cls] = (out[cls] ?? 0) + 1;
  }
  return out;
}

/** Nível em que o poder antigo entrou: é nele que o novo tem de caber. */
const swapLevel = (app, old) => levelOf(old) || app.selected;

/** Por que o poder novo não cabe no lugar do antigo ('' = cabe). Mesmo limite de Aumento de Atributo da subida de nível. */
function swapBlock(app, old, p) {
  const a = aumentoAttr(p.name);
  if (!a) return '';
  if (app.actor?.getFlag?.(MODULE_ID, 'creationRules')?.noPhysicalIncrease && ['for', 'des', 'con'].includes(a)) return 'idade: sem atributo físico';
  return aumentoBloqueio(app, a, swapLevel(app, old));
}

function retrainContext(app, old) {
  const ctx = app.prereqContext(app.selected, { classesThen: classesAtLevel(app.ctxData.history, app.selected) });
  ctx.powers = new Set([...ctx.powers].filter(k => k !== fold(old.name)));
  ctx.owned = ctx.owned.filter(p => p.key !== fold(old.name));
  return ctx;
}

function renderRetrainBrowser(app) {
  const b = app.browse;
  const old = app.actor.items.get(b.item);
  if (!old) { app.browse = null; return renderDoneLevel(app); }
  const f = bf(app);
  const words = searchWords(f.q);
  const ctx = retrainContext(app, old);
  const groupOf = p => (p.tipo === 'classe' ? 'classe' : p.tipo);
  const pool = poolFor(app, old);
  const found = sortByRelevance(pool.filter(p => (fold(p.name) !== fold(old.name) || powerChoice(p)?.distinct)
    && (!f.group || groupOf(p) === f.group)
    && (!words.length || matchesWords(words, recordText(p)))
    && (!f.cat || (p.tipo === 'geral' && catOf(p) === f.cat))
    && (!f.book || bookOf(p) === f.book)
    && (!f.hideOwned || aumentoAttr(p.name) || isRepeatable(p.description) || !app.ownsPower(p.name))
    && !(fold(p.name) === 'aumento de atributo' && pool.some(x => aumentoAttr(x.name)))), f.q);
  const rows = f.eligible ? found.filter(p => evaluatePower(p, ctx).status !== 'missing') : found;
  const hidden = found.length - rows.length;
  const groups = ['classe', 'geral', 'distincao'].includes(old.system?.tipo)
    ? chipRow('Grupo', 'group', [['', 'Todos'], ['classe', 'De classe'], ['geral', 'Gerais'], ...(getTableRules().distinctions ? [['distincao', 'Distinções']] : [])], f.group) : '';
  const filters = `${groups}${chipRow('Categoria (poderes gerais)', 'cat', [['', 'Todas'], ...GENERAL_CATS], f.cat)}${bookField(pool, f.book)}${toggleRow('Só os que cumpro (pré-requisitos)', 'eligible', f.eligible)}${toggleRow('Ocultar os que já tenho', 'hideOwned', f.hideOwned)}`;
  const list = rows.map(p => { const why = swapBlock(app, old, p); return powerCard(app, p, ctx, { action: 'rtPick', gain: old.id, taken: !!why, takenLabel: why }); }).join('');
  return `<div class="t20tk-lv-browser">
    <header class="t20tk-lv-bhead"><button type="button" class="t20tk-ui-button" data-action="lvBack">← Voltar ao ${app.selected}º nível</button><h3>Retreinar ${escapeHtml(old.name)}</h3></header>
    <p class="t20tk-bz-note t20tk-rt-old">Sai da ficha: <b>${escapeHtml(old.name)}</b> <small>${escapeHtml(strip(old.system?.description?.value).slice(0, 140))}…</small></p>
    <div class="t20tk-wz-split">
      <aside class="t20tk-wz-filters">
        <label class="t20tk-wz-field"><span>Buscar</span><input type="search" name="lvq" data-lvq value="${escapeHtml(f.q)}" placeholder="Nome ou texto…"></label>
        ${filters}
        <button type="button" class="t20tk-bz-link t20tk-wz-clear" data-action="lvFilterClear">Limpar filtros</button>
      </aside>
      <div class="t20tk-wz-results"><header class="t20tk-wz-listhead"><span>${rows.length} resultado(s)${hidden ? ` · ${hidden} oculto(s) por pré-requisitos` : ''}</span></header><ul class="t20tk-wz-list">${list || '<li class="t20tk-bz-empty">Nada com esses filtros. Tente desligar "Só os que cumpro".</li>'}</ul></div>
    </div></div>`;
}

/** Poderes da ficha cujo pré-requisito cita o poder `name`. */
export function dependentsOf(items, name) {
  const key = fold(name);
  return [...items].filter(i => i.type === 'poder' && fold(i.name) !== key && fold(prerequisiteText(i.system?.description?.value)).includes(key)).map(i => i.name);
}

/** Itens que entraram pela escolha interna do poder (Familiar → Familiar Gato): saem com ele. */
function variantOf(actor, old, index) {
  const value = old.flags?.[MODULE_ID]?.choice;
  if (!value || powerChoice(old)?.kind !== 'variant') return [];
  const name = fold(index.powerByUuid.get(value)?.name ?? '');
  const own = [...actor.items].filter(i => i.type === 'poder' && i.id !== old.id && fold(i.name) === name);
  return own.slice(0, 1);
}

/* ---------- ações (this = PlannerApp) ---------- */

export const RETRAIN_ACTIONS = {
  rtBrowse(event, target) {
    if (!retrainState(this).allowed) return;
    this.browse = { kind: 'retrain', item: target.dataset.item, level: this.selected };
    this.bf = { q: '', group: '', cat: '', book: '', eligible: true, hideOwned: true };
    this.render();
  },
  async rtPick(event, target) {
    const actor = this.actor;
    const st = retrainState(this);
    if (!actor?.isOwner || !st.allowed) return;
    const old = actor.items.get(target.dataset.gain);
    const ref = this.index.powerByUuid.get(target.dataset.value);
    if (!old || !ref) return;
    const level = this.selected;
    const why = swapBlock(this, old, ref);
    if (why) return ui.notifications.warn(`${ref.name}: ${why}.`);
    const deps = dependentsOf(actor.items, old.name);
    const spec = powerChoice(ref);
    const field = spec ? choiceSelect(ref, 'choice', this.index, skillLabels(), choiceTaken(this, ref, null, null)) : '';
    const ev = evaluatePower(ref, retrainContext(this, old));
    const ok = await toolkitDialog().confirm({
      window: { title: 'Retreino' },
      content: `<p>Trocar <b>${escapeHtml(old.name)}</b> por <b>${escapeHtml(ref.name)}</b> (${level}º nível)?</p>
        ${ev.status === 'missing' ? '<p><b>O novo poder não cumpre os pré-requisitos.</b> Confirme com o mestre.</p>' : ''}
        ${deps.length ? `<p><b>Atenção:</b> estes poderes da ficha citam ${escapeHtml(old.name)} como pré-requisito: ${deps.map(escapeHtml).join(', ')}.</p>` : ''}
        ${field}
        ${st.mode === 'levelUp' && !game.user?.isGM ? '<p>Esta é a sua troca deste nível.</p>' : ''}`,
      yes: { callback: (_ev, button) => ({ choice: button.form?.elements?.choice?.value ?? '' }) },
      rejectClose: false
    });
    if (!ok || !actor.items.get(old.id)) return;
    try {
      const doc = await fromUuid(ref.uuid);
      if (!doc) throw new Error('Poder não encontrado no compêndio.');
      const data = game.items.fromCompendium(doc);
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.plannerLevel`, levelOf(old) || level);
      foundry.utils.setProperty(data, `flags.${MODULE_ID}.retrainedFrom`, old.name);
      const choice = spec && ok.choice ? { value: ok.choice, label: powerChoiceLabel(spec, ok.choice, this.index, skillLabels()) } : null;
      if (choice) writeChoice(data, choice, MODULE_ID);
      const items = [data];
      // Familiar e afins: a escolha é outro item, que entra junto (e o do poder antigo sai junto).
      if (choice && spec.kind === 'variant') {
        const v = await fromUuid(choice.value);
        if (v) items.push(foundry.utils.mergeObject(game.items.fromCompendium(v), { flags: { [MODULE_ID]: { plannerLevel: levelOf(old) || level } } }));
      }
      const made = await actor.createEmbeddedDocuments('Item', items);
      const item = made.find(i => i.name === data.name) ?? made[0];
      const oldId = old.id, oldName = old.name, gone = [oldId, ...variantOf(actor, old, this.index).map(i => i.id)];
      const c = this.ctxData;
      const hLevel = Object.entries(c.history).find(([, x]) => (x.created ?? []).includes(oldId))?.[0];
      const patch = {};
      if (hLevel) patch[`flags.${MODULE_ID}.history.${hLevel}.created`] = [...c.history[hLevel].created.filter(id => !gone.includes(id)), ...made.map(i => i.id)];
      if (st.mode === 'levelUp' && !game.user?.isGM) patch[`flags.${MODULE_ID}.retrain.usedAt`] = c.current;
      patch[`flags.${MODULE_ID}.retrains`] = [...(actor.getFlag(MODULE_ID, 'retrains') ?? []), { level, from: oldName, to: item.name, by: game.user?.name ?? '', at: c.current }];
      await Promise.all([actor.deleteEmbeddedDocuments('Item', gone), actor.update(patch)]);
      this.browse = null;
      await postCard(actor, { tool: 'planner', tone: 'success', title: 'Retreino', subtitle: `${actor.name} · ${level}º nível`, rows: [['Saiu', oldName], ['Entrou', choice ? `${item.name} (${choice.label})` : item.name]], note: deps.length ? `Confira: ${deps.join(', ')} dependia de ${oldName}.` : '' });
      this.render();
    } catch (error) {
      console.error('[T20 Toolkit] Retreino:', error);
      ui.notifications.error(`Não foi possível retreinar: ${error.message}`);
    }
  }
};
