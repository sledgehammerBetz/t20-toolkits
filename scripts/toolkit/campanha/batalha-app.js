/**
 * Batalha em massa: a batalha da Guerra Artoniana (Apêndice B) numa janela que diz o que fazer a cada passo.
 * Montagem (quem está lá, tamanho, os dois exércitos), rodada em três passos e o fim com as baixas. O estado fica no cartão
 * do chat (batalha-actions.js); a janela só o mostra e chama as mesmas ações. O jogador vê o placar e o evento, sem botões.
 */
import { escapeHtml } from '../core/t20.js';
import { replaceKeepingPlace } from '../ui/render.js';
import { toolFrame, onNavigate, onTheme, single, reopen, ico } from '../ui/frame.js';
import { hostedWide, present } from '../ui/shell-app.js';
import { disclosure } from '../ui/components.js';
import { button, kvList, note, primary, sceneHead, sideHead, stepper } from '../ui/cenas.js';
import { selectBox, settingRow, switchBox, textBox, unitField } from '../ui/ajustes.js';
import { getTableRules } from '../core/table-rules.js';
import { castRows } from '../mestre/mestre-actions.js';
import { defaultCast } from '../jornada/cenas-rules.js';
import { battleEvent, battleOf, battleRound, endBattle, liveBattles, startBattle, warOf } from './batalha-actions.js';
import { BOOK, EVENTS, FACTORS, POSITIONS, SIZES, armyDie, casualties, enemyOf, factorTotal, heroBonus, loneBonus, parseArmy, positionOf, positionText, reachable, roundOdds } from './batalha-rules.js';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const ID = 't20tk-batalha';
const SIDES = [['aliados', 'O lado dos heróis', 'Aliados', 'shield'], ['inimigos', 'O lado inimigo', 'Inimigos', 'skull']];
/** O que muda para o grupo em cada posição, em português comum. */
const PLACE = ['Longe da luta. Chance de curar e de levar ordens.', 'Perto do comando. Tarefas de apoio e alguma luta.', 'No meio da luta. Mais dano causado e sofrido.', 'O maior risco. É onde se acha o general inimigo.'];
/** Como se resolve um evento de ataque (p. 373); os de defesa já dizem no próprio texto. */
const ATTACK = 'Sem Iniciativa: cada herói tem uma rodada para atacar ou usar habilidades. A cada erro, ele sofre o dano do inimigo.';
const ATTACK_TWO = 'Sem Iniciativa: cada herói tem uma rodada para atacar ou usar habilidades. A cada erro, ele sofre o dobro do dano do inimigo.';
const signed = n => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const num = v => Math.trunc(Number(v) || 0);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const actorOf = uuid => { const d = globalThis.fromUuidSync?.(uuid); return d?.actor ?? (d?.system ? d : null); };
const face = (img, name) => (img && !img.includes('mystery-man') ? `<img src="${escapeHtml(img)}" alt="">` : `<i>${escapeHtml(name.charAt(0).toUpperCase())}</i>`);
const blankSide = war => ({ nome: '', guerra: war, fatores: {}, moral: 0, pontos: 0 });
const eventOf = id => EVENTS.find(e => e.id === id) ?? null;

export class BatalhaApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID, classes: ['t20tk-app', 't20tk-buscador-app', 't20tk-batalha-app'], tag: 'section',
    window: { title: 'Batalha em massa', icon: 'fa-solid fa-flag', resizable: true }, position: { width: 1160, height: 840 },
    actions: {
      hero: BatalhaApp.#onHero, npcs: BatalhaApp.#onNpcs, size: BatalhaApp.#onSize, factor: BatalhaApp.#onFactor, begin: single(BatalhaApp.#onBegin),
      place: BatalhaApp.#onPlace, draw: single(BatalhaApp.#onDraw), endRound: single(BatalhaApp.#onEndRound), quit: single(BatalhaApp.#onQuit), another: BatalhaApp.#onAnother,
      t20nav: onNavigate, theme: onTheme
    }
  };

  constructor({ uuids = [], id = null, ...options } = {}) {
    super(options);
    this.marked = uuids;
    this.messageId = id;
    this.reset();
    this._hooks = [];
  }

  /** Montagem em branco. A Guerra dos aliados fica null até alguém digitar: vale a melhor do grupo. */
  reset() {
    this.cast = null;
    this.npcs = false;
    this.draft = { title: '', size: 'media', limit: 10, exercito: '', aliados: blankSide(null), inimigos: blankSide(10) };
    this.clearRound();
  }
  clearRound() { this.round = { pos: null, where: {}, extra: 0, answers: {}, banner: null, allyMod: '', foeMod: '' }; }

  get message() { return this.messageId ? game.messages.get(this.messageId) ?? null : null; }

  async _renderHTML() {
    const s = battleOf(this.message), gm = !!game.user?.isGM;
    if (!s && !gm) return this.#frame({ title: 'Batalha em massa', subtitle: 'O mestre ainda não começou a batalha.' }, `<div class="t20tk-gr-col"><div class="t20tk-cn-body">${note('Quando a batalha começar, o cartão no chat tem o botão Abrir batalha.')}</div></div>`);
    if (!s) return this.#setup();
    if (this._seen !== `${s.round}.${s.event}`) { if (this._round !== s.round || !s.event) this.clearRound(); this._seen = `${s.round}.${s.event}`; this._round = s.round; }
    return this.#battle(s, gm);
  }
  #frame(head, html) { return toolFrame({ tool: 'batalha', extra: 't20tk-eng t20tk-cn t20tk-jo t20tk-bt', actor: false, ...head }, html); }

  /* ---------- montagem ---------- */

  async #setup() {
    const { rows, marked } = await castRows(this.marked), known = new Set(rows.map(r => r.uuid)), d = this.draft;
    const cast = this._cast = new Set(this.cast ? [...this.cast].filter(u => known.has(u)) : defaultCast(rows, marked));
    const npcs = rows.filter(r => r.kind !== 'character'), shown = rows.filter(r => r.kind === 'character' || this.npcs || cast.has(r.uuid));
    const wars = rows.filter(r => cast.has(r.uuid)).map(r => ({ name: r.name, war: warOf(actorOf(r.uuid)) })).sort((a, b) => b.war - a.war);
    this._best = wars[0] ?? null;
    const heroes = shown.map(r => `<button type="button" class="t20tk-jo-hero" data-action="hero" data-uuid="${escapeHtml(r.uuid)}" aria-pressed="${cast.has(r.uuid)}">${face(r.img, r.name)}<b>${escapeHtml(r.name)}</b>${cast.has(r.uuid) ? ico('check') : ''}</button>`).join('');
    const sizes = Object.entries(SIZES).map(([k, x]) => {
      const [, name, men] = /^(.*?) \((.*)\)$/.exec(x.label) ?? [null, x.label, ''];
      return `<button type="button" class="t20tk-bt-size" data-action="size" data-size="${k}" aria-pressed="${d.size === k}"><b>${escapeHtml(name.replace(/^Batalha /, '').replace(/^./, c => c.toUpperCase()))}</b><span>${escapeHtml(men)}${/\d$/.test(men) ? ' soldados' : ''}</span><small>Testes CD ${x.cd}</small></button>`;
    }).join('');
    const side = ([k, title, name, icon]) => {
      const x = d[k], war = x.guerra ?? this._best?.war ?? 0, pick = f => num(x.fatores[f]);
      const chips = (f, g) => `<div class="t20tk-bt-factor"><span>${escapeHtml(g.label)}</span><div>${[[0, 'não'], ...g.options].map(([v, t]) => `<button type="button" class="t20tk-cn-chip" data-action="factor" data-side="${k}" data-factor="${f}" data-value="${v}" aria-pressed="${pick(f) === v}">${escapeHtml(t)}${v ? ` <em>+${v}</em>` : ''}</button>`).join('')}</div></div>`;
      const help = k === 'aliados' ? (this._best ? `A perícia Guerra de quem comanda. A maior entre os heróis é a de ${this._best.name} (${signed(this._best.war)}).` : 'A perícia Guerra de quem comanda este exército.') : 'A perícia Guerra de quem comanda este exército.';
      return `<section class="t20tk-bt-army" data-side="${k}"><header>${ico(icon)}<b>${escapeHtml(title)}</b></header>
        <label class="t20tk-bt-field"><span>Nome do exército</span>${textBox({ name: `${k}.nome`, value: x.nome, placeholder: name, label: `Nome do exército: ${name}` })}</label>
        <label class="t20tk-bt-field"><span>Guerra do general</span>${unitField({ name: `${k}.guerra`, value: war, label: `Guerra do general: ${name}` })}<small>${escapeHtml(help)}</small></label>
        <p class="t20tk-bt-sub">O que este exército tem a favor?</p>${Object.entries(FACTORS).map(([f, g]) => chips(f, g)).join('')}</section>`;
    };
    const more = disclosure('Mais opções', `<div class="t20tk-aj-list">
        ${settingRow({ icon: 'star', label: 'Pontos para vencer', help: `Ganha quem chegar primeiro. O livro usa 10. Para variar com o tamanho: ${Object.values(SIZES).map(s => s.limit).join(', ')}.`, control: unitField({ name: 'limit', value: d.limit, min: 1, unit: 'pontos', label: 'Pontos para vencer' }) })}
        ${SIDES.map(([k, , name]) => settingRow({ icon: 'flame', label: `Moral: ${d[k].nome || name}`, help: 'Discurso antes da luta. Atuação CD 20 dá +1, e mais 1 a cada 5 acima. Falhar por 5 ou mais dá −2.', control: unitField({ name: `${k}.moral`, value: d[k].moral, label: `Moral: ${name}` }) })).join('')}
        ${SIDES.map(([k, , name]) => settingRow({ icon: 'plus', label: `Já começa com pontos: ${d[k].nome || name}`, help: 'Use quando algo antes da batalha já deu vantagem a um lado.', control: unitField({ name: `${k}.pontos`, value: d[k].pontos, unit: 'pontos', label: `Pontos no início: ${name}` }) })).join('')}
        ${settingRow({ icon: 'skull', label: 'Quem os heróis enfrentam', help: 'Cole a tabela de inimigos da aventura, uma linha para cada um: Nome | Defesa | Resistências | Ataque. O Toolkit sorteia um a cada luta.', wide: true, control: `<textarea name="exercito" rows="5" aria-label="Tabela de inimigos do exército" placeholder="Soldado | 18 | Fort +5, Ref +3, Von +2 | Espada +10 (1d8+5)">${escapeHtml(d.exercito)}</textarea>` })}
      </div>`);
    const main = `${sceneHead('users', '1. Quem está na batalha', cast.size ? plural(cast.size, 'herói', 'heróis') : 'ninguém escolhido')}
      <div class="t20tk-jo-cast">${heroes || note('Sem personagens no Grupo nem na cena. A batalha funciona assim mesmo, só com os generais.')}${npcs.length ? `<button type="button" class="t20tk-bz-link" data-action="npcs">${this.npcs ? 'Esconder NPCs da cena' : `Mostrar ${plural(npcs.length, 'NPC', 'NPCs')} da cena`}</button>` : ''}</div>
      ${sceneHead('swords', '2. Tamanho da batalha', 'soldados somando os dois lados')}<div class="t20tk-bt-sizes">${sizes}</div>
      ${sceneHead('shield', '3. Os dois exércitos')}<div class="t20tk-bt-armies">${SIDES.map(side).join('')}</div>
      ${more}`;
    const aside = `${sideHead('swords', 'Como está a disputa')}<div data-bt-odds>${this.#oddsHTML()}</div>
      ${primary({ icon: 'swords', text: 'Começar a batalha', data: { 'data-action': 'begin' } })}
      ${sideHead('book2', 'Como funciona')}<ol class="t20tk-bt-how"><li>Cada rodada vale 30 minutos. O grupo escolhe onde ficar.</li><li>O Toolkit sorteia o que acontece com os heróis ali.</li><li>Quanto melhor eles se saem, maior o bônus do general deles.</li><li>Os generais rolam Guerra. Quem vence ganha pontos.</li><li>O primeiro a chegar ao limite destrói o outro exército.</li></ol>${note(BOOK)}`;
    return this.#frame({ title: 'Batalha em massa', subtitle: 'Diga quem luta e a força de cada lado. Depois é só seguir os passos de cada rodada.' },
      `<div class="t20tk-gr-split" data-region="montar"><div class="t20tk-gr-col"><div class="t20tk-cn-body"><label class="t20tk-bt-name"><span>Nome da batalha</span>${textBox({ name: 'title', value: d.title, placeholder: 'Batalha', label: 'Nome da batalha' })}</label>${main}</div></div><aside class="t20tk-gr-side">${aside}</aside></div>`);
  }

  /** Bônus fixo de cada general com o que está preenchido. */
  #total(k) { const x = this.draft[k]; return num(x.guerra ?? (k === 'aliados' ? this._best?.war : 0)) + factorTotal(x.fatores) + num(x.moral); }
  #oddsHTML() {
    const a = this.#total('aliados'), b = this.#total('inimigos'), o = roundOdds(a - b);
    const word = o.win >= 65 ? 'Os heróis têm boa vantagem.' : o.win >= 55 ? 'Os heróis têm pequena vantagem.' : o.win > 40 ? 'Disputa equilibrada.' : o.win > 25 ? 'O inimigo tem vantagem. Os heróis precisam ajudar o general.' : 'O inimigo é muito mais forte. Sem a ajuda dos heróis, a batalha está perdida.';
    return `<div class="t20tk-bt-odds"><span><b>${signed(a)}</b><small>${escapeHtml(this.draft.aliados.nome || 'Aliados')}</small></span><i>contra</i><span><b>${signed(b)}</b><small>${escapeHtml(this.draft.inimigos.nome || 'Inimigos')}</small></span></div>
      <div class="t20tk-bt-meter" role="img" aria-label="Chance de os aliados vencerem a rodada: ${o.win}%"><i style="width:${o.win}%"></i></div>
      <p class="t20tk-bt-word"><b>${o.win}%</b> de chance por rodada, sem a ajuda dos heróis. ${word}</p>`;
  }

  /* ---------- batalha em andamento ---------- */

  #battle(s, gm) {
    // Passo novo, área nova: a janela volta ao topo em vez de guardar a rolagem do passo anterior.
    const step = s.ended ? 'fim' : `${s.round}-${s.event || 'posicao'}`;
    const last = s.log.at(-1) ?? '';
    const bar = ([k, , , icon]) => {
      const x = s[k], pct = Math.max(0, Math.min(100, x.pontos / s.limit * 100));
      return `<div class="t20tk-bt-score" data-side="${k}">${ico(icon)}<span><b>${escapeHtml(x.nome)}</b><span class="t20tk-bt-bar" role="meter" aria-label="Pontos: ${escapeHtml(x.nome)}" aria-valuemin="0" aria-valuemax="${s.limit}" aria-valuenow="${x.pontos}"><i style="width:${pct}%"></i></span>${s.fuga === k ? '<small data-tone="warn">Começou a fugir: perde se continuar 5 pontos atrás</small>' : ''}</span><strong>${x.pontos}<small>/${s.limit}</small></strong></div>`;
    };
    const board = `<div class="t20tk-bt-board">${SIDES.map(bar).join('')}</div>`;
    const steps = s.ended ? '' : stepper([{ label: 'Escolher a posição', ico: 'map', state: s.event ? 'done' : 'now' }, { label: 'Os heróis agem', ico: 'swords', state: s.event ? 'now' : '' }, { label: 'Os generais rolam', ico: 'dice', state: '' }], 'Passos da rodada');
    const body = s.ended ? this.#endHTML(s, gm) : s.event ? this.#eventHTML(s, gm) : this.#placeHTML(s, gm);
    const log = s.log.length ? `${sideHead('clock', 'Rodadas')}<ol class="t20tk-bt-log">${s.log.slice(-8).reverse().map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ol>` : '';
    const facts = kvList([{ ico: 'swords', label: 'Tamanho', value: SIZES[s.size].label.replace(/ \(.*/, '') }, { ico: 'dice', label: 'Dificuldade dos testes', value: `CD ${SIZES[s.size].cd}` }, { ico: 'map', label: 'Os heróis estão em', value: positionText(s) }, { ico: 'star', label: 'Estandarte', value: s.banner ? 'com um herói (+2)' : '' },
      ...(gm ? SIDES.map(([k]) => ({ ico: 'crown', label: `General: ${s[k].nome}`, value: signed(s[k].guerra + s[k].mod) })) : [])]);
    const aside = `${sideHead('book2', 'A batalha')}${facts}${log}${gm && !s.ended ? `${sideHead('x', 'Parar antes do fim')}${button({ text: 'Encerrar a batalha', icon: 'x', data: { 'data-action': 'quit' } })}` : ''}${note(BOOK)}`;
    return this.#frame({
      title: s.title, subtitle: s.ended ? 'A batalha acabou.' : 'Siga os passos. Cada rodada vale 30 minutos de batalha.',
      chips: [], stats: s.ended ? [] : [{ ico: 'clock', label: 'Rodada', value: s.round, tone: 'gold' }]
    }, `<div class="t20tk-gr-split" data-region="${step}"><div class="t20tk-gr-col" data-region="miolo-${step}"><div class="t20tk-cn-body">${board}${steps}${last && !s.event && !s.ended ? `<p class="t20tk-bt-last">${ico('dice')}${escapeHtml(last)}</p>` : ''}${body}</div></div><aside class="t20tk-gr-side">${aside}</aside></div>`);
  }

  /** Cada herói numa posição: regra opcional Lobos Solitários. */
  #lone(s) { return !!getTableRules().battleLone && s.uuids.length > 1; }
  #placeHTML(s, gm) {
    const pos = this.round.pos ?? s.pos, can = reachable(s.pos), extra = this.round.extra;
    if (!gm) return `${sceneHead('map', 'Onde o grupo vai ficar?')}${note('Combinem a posição e digam ao mestre.')}${this.#tracks(s, pos, can, false)}`;
    const lone = this.#lone(s);
    const who = lone ? `<div class="t20tk-aj-list">${s.uuids.map(u => settingRow({ icon: 'user', label: actorOf(u)?.name ?? 'Herói', help: `Está em: ${POSITIONS[positionOf(s, u)].label}`, control: selectBox({ name: `where.${u}`, label: `Posição de ${actorOf(u)?.name ?? 'Herói'}`, value: this.round.where[u] ?? positionOf(s, u), options: reachable(positionOf(s, u)).map(p => [p, POSITIONS[p].label]) }) })).join('')}</div>${note('Lobos Solitários está ligada: cada herói escolhe a própria posição, e cada posição ocupada tem um evento.')}` : this.#tracks(s, pos, can, true);
    const more = lone ? '' : disclosure('Posicionamento avançado (opcional)', `${note(`Um herói que passe em Guerra CD ${SIZES[s.size].cd} pode empurrar o sorteio para um lado ou para o outro.`)}<div class="t20tk-cn-chips" role="group" aria-label="Ajuste do sorteio">${[[0, 'Sem ajuste'], [2, '+2, mais luta'], [-2, '−2, mais apoio']].map(([v, l]) => `<button type="button" class="t20tk-cn-chip" data-action="place" data-extra="${v}" aria-pressed="${extra === v}">${l}</button>`).join('')}</div>`);
    return `${sceneHead('map', 'Onde o grupo vai ficar?', lone ? '' : 'avança ou recua uma posição por rodada')}${who}${more}
      <div class="t20tk-bt-go">${primary({ icon: 'dice', text: 'Sortear o que acontece', data: { 'data-action': 'draw' } })}<small>O mestre rola 1d20 com o bônus da posição.</small></div>`;
  }
  #tracks(s, pos, can, act) {
    return `<div class="t20tk-bt-track">${POSITIONS.map((p, i) => `<button type="button" data-action="place" data-pos="${i}" aria-pressed="${i === pos}" ${act && can.includes(i) ? '' : 'disabled'}><b>${escapeHtml(p.label)}</b><span>${PLACE[i]}</span><small>${i === s.pos ? 'O grupo está aqui' : can.includes(i) ? (i > s.pos ? 'Avançar' : 'Recuar') : 'Longe demais agora'}${p.mod ? ` · ${signed(p.mod)} no sorteio` : ''}</small></button>`).join('')}</div>`;
  }

  #groups(s) { return s.groups.length ? s.groups : [{ pos: s.pos, event: s.event, uuids: s.uuids, enemy: s.enemy }]; }
  #eventHTML(s, gm) {
    const per = SIZES[s.size].per, cd = SIZES[s.size].cd, groups = this.#groups(s), banner = this.round.banner ?? s.banner;
    const card = (g, i) => {
      const e = eventOf(g.event), a = this.round.answers[i] ?? {}, foe = g.enemy ? enemyOf(s, g.enemy) : null, n = k => `${i}.${k}`;
      const stats = foe && gm ? [foe.defesa && `Defesa ${foe.defesa}`, foe.resistencias, foe.ataque].filter(Boolean) : [];
      const asks = !gm ? '' : [
        e.fight ? settingRow({ icon: 'swords', label: e.leader ? 'Dano nos soldados' : 'Dano que o grupo causou', help: `Some o dano de todos. A cada ${per}, o general ganha +1.`, control: unitField({ name: n('damage'), value: a.damage ?? 0, min: 0, unit: 'de dano', label: 'Dano que o grupo causou' }) }) : '',
        e.leader ? settingRow({ icon: 'target', label: 'Dano no oficial inimigo', help: 'Este dano conta em dobro.', control: unitField({ name: n('leader'), value: a.leader ?? 0, min: 0, unit: 'de dano', label: 'Dano no oficial inimigo' }) }) : '',
        e.captain ? settingRow({ icon: 'skull', label: 'Dano que o oficial causou nos heróis', help: 'É descontado do dano do grupo.', control: unitField({ name: n('lost'), value: a.lost ?? 0, min: 0, unit: 'de dano', label: 'Dano que o oficial causou' }) }) : '',
        e.test ? settingRow({ icon: 'dice', label: `Alguém passou no teste CD ${cd}?`, help: 'Se passou, o general ganha +2.', control: switchBox({ name: n('passed'), on: !!a.passed, label: 'Passou no teste' }) }) : '',
        e.general ? settingRow({ icon: 'crown', label: 'Derrotaram o general inimigo?', help: 'Vale 1d4+1 pontos, e o substituto é pior.', control: switchBox({ name: n('killed'), on: !!a.killed, label: 'Derrotaram o general inimigo' }) }) : ''
      ].join('');
      const who = groups.length > 1 ? `<p class="t20tk-bt-who">${ico('map')}${escapeHtml(POSITIONS[g.pos].label)}: ${escapeHtml(g.uuids.map(u => actorOf(u)?.name ?? 'Herói').join(', '))}</p>` : '';
      return `<article class="t20tk-bt-event">${who}<header><b>${escapeHtml(e.label)}</b><em>${escapeHtml(e.how)}</em></header><p>${escapeHtml(e.text)}</p>${e.how.startsWith('Atacar') ? `<p class="t20tk-bt-rule">${escapeHtml(e.how.includes('dois') ? ATTACK_TWO : ATTACK)}</p>` : ''}
        ${foe ? `<div class="t20tk-bt-foe">${ico('skull')}<span><b>${escapeHtml(foe.nome)}</b>${stats.map(x => `<small>${escapeHtml(x)}</small>`).join('')}</span></div>` : ''}
        ${asks ? `<div class="t20tk-aj-list">${asks}</div>` : ''}</article>`;
    };
    const fight = groups.some(g => eventOf(g.event).fight);
    const tips = `<p class="t20tk-bt-tip">${ico('book2')}Na batalha, um efeito que dura uma cena vale só esta rodada. Efeitos mais curtos custam +1 PM.${fight ? ' Magia em área conta uma vez e meia o dano.' : ''}</p>`;
    if (!gm) return `${sceneHead('swords', 'O que está acontecendo')}${groups.map(card).join('')}${tips}`;
    const close = `<div class="t20tk-aj-list">${settingRow({ icon: 'star', label: 'Um herói segura um estandarte?', help: 'Dá +2 ao general, mas ataques e magias contra quem segura ficam 5 pontos mais fortes.', control: switchBox({ name: 'banner', on: banner, label: 'Um herói segura um estandarte' }) })}</div>
      ${disclosure('Bônus só desta rodada (opcional)', `<div class="t20tk-aj-list">${[['allyMod', 'aliados'], ['foeMod', 'inimigos']].map(([k, side]) => settingRow({ icon: 'plus', label: s[side].nome, help: 'Um reforço, uma emboscada, um ritual. Aceita número ou dado: 5, −5, 1d6.', control: textBox({ name: k, value: this.round[k], placeholder: '0', label: `Bônus desta rodada: ${s[side].nome}` }) })).join('')}</div>`)}`;
    return `${sceneHead('swords', 'O que está acontecendo', 'resolva na mesa e anote aqui')}${groups.map(card).join('')}${close}${tips}
      <div class="t20tk-bt-go"><p data-bt-bonus>${this.#bonusHTML(s)}</p>${primary({ icon: 'dice', text: 'Rolar os generais e fechar a rodada', data: { 'data-action': 'endRound' } })}</div>`;
  }
  #answers(s) { return this.#groups(s).map((_g, i) => { const a = this.round.answers[i] ?? {}; return { damage: num(a.damage), leader: num(a.leader), lost: num(a.lost), passed: !!a.passed, killed: !!a.killed }; }); }
  #bonusHTML(s) {
    const list = this.#answers(s), banner = this.round.banner ?? s.banner;
    const n = s.groups.length > 1 ? loneBonus(s, list, banner) : heroBonus(s, { ...list[0], banner });
    return n ? `Os heróis dão <b>${signed(n)}</b> ao general.` : 'Os heróis ainda não ajudam o general nesta rodada.';
  }

  #endHTML(s, gm) {
    const lost = casualties(s), ahead = s.aliados.pontos === s.inimigos.pontos ? null : s.aliados.pontos > s.inimigos.pontos ? 'aliados' : 'inimigos';
    const loser = SIDES.find(([k]) => s.ended.startsWith(`${s[k].nome}:`))?.[0], won = loser ? (loser === 'aliados' ? 'inimigos' : 'aliados') : ahead;
    const box = ([k]) => `<div class="t20tk-bt-loss"><b>${lost[k]}%</b><span>${escapeHtml(s[k].nome)}</span><small>de baixas, metade feridos</small></div>`;
    return `<div class="t20tk-bt-end" data-won="${won ?? ''}">${ico(won === 'inimigos' ? 'skull' : 'crown')}<b>${escapeHtml(loser ? `Vitória: ${s[won].nome}` : 'Batalha encerrada')}</b><span>${escapeHtml(s.ended)}</span></div>
      <div class="t20tk-bt-losses">${SIDES.map(box).join('')}</div>
      ${sceneHead('star', 'E agora?')}<ul class="t20tk-bt-next"><li>Vitória dá tesouro e XP como um combate, pelo ND médio dos inimigos.</li><li>Quem estava no exército derrotado se defende contra dois inimigos para escapar.</li></ul>
      ${gm ? `<div class="t20tk-bt-go">${button({ icon: 'swords', text: 'Montar outra batalha', data: { 'data-action': 'another' } })}${button({ icon: 'skull', text: 'Dar XP e tesouro em Encontros', data: { 'data-action': 't20nav', 'data-tool': 'encontros' } })}</div>` : ''}`;
  }

  /* ---------- janela ---------- */

  _replaceHTML(result, content) { replaceKeepingPlace(content, result); }

  _onRender(...args) {
    super._onRender?.(...args);
    // Digitar só atualiza o resumo: redesenhar a janela aqui faria o clique seguinte cair num botão que já saiu.
    for (const field of this.element.querySelectorAll('.t20tk-shell :is(input, select, textarea)[name]')) field.addEventListener('input', () => this.#type(field));
    if (this._hooks.length) return;
    const soon = () => { clearTimeout(this._timer); this._timer = setTimeout(() => { if (this.rendered) this.render(); }, 100); };
    const mine = m => { if (m?.id === this.messageId) soon(); };
    this._hooks = [['updateChatMessage', mine], ['deleteChatMessage', mine]].map(([h, fn]) => [h, Hooks.on(h, fn)]);
  }
  _onClose(options) {
    clearTimeout(this._timer);
    for (const [h, id] of this._hooks) Hooks.off(h, id);
    this._hooks = [];
    super._onClose?.(options);
  }

  #type(field) {
    const value = field.type === 'checkbox' ? field.checked : field.value, name = field.name, s = battleOf(this.message);
    if (s) {
      if (name.startsWith('where.')) this.round.where[name.slice(6)] = Number(value);
      else if (/^\d+\./.test(name)) { const [i, k] = name.split('.'); this.round.answers[i] = { ...(this.round.answers[i] ?? {}), [k]: value }; }
      else this.round[name] = value;
      const box = this.element.querySelector('[data-bt-bonus]');
      if (box) box.innerHTML = this.#bonusHTML(s);
      return;
    }
    const [k, key] = name.split('.');
    if (key) this.draft[k][key] = value; else this.draft[k] = value;
    const box = this.element.querySelector('[data-bt-odds]');
    if (box) box.innerHTML = this.#oddsHTML();
  }
  async #run(fn) {
    try { return await fn(); }
    catch (error) { console.error('[T20 Toolkit] Batalha:', error); ui.notifications.error(error.message); return null; }
    finally { if (this.rendered) this.render(); }
  }

  static #onHero(_ev, b) {
    const cast = new Set(this._cast);
    if (!cast.delete(b.dataset.uuid)) cast.add(b.dataset.uuid);
    this.cast = cast;
    this.render();
  }
  static #onNpcs() { this.npcs = !this.npcs; this.render(); }
  static #onSize(_ev, b) { this.draft.size = b.dataset.size; this.render(); }
  static #onFactor(_ev, b) { this.draft[b.dataset.side].fatores[b.dataset.factor] = Number(b.dataset.value); this.render(); }
  static #onPlace(_ev, b) { if (b.dataset.pos !== undefined) this.round.pos = Number(b.dataset.pos); else this.round.extra = Number(b.dataset.extra); this.render(); }
  static #onBegin() {
    return this.#run(async () => {
      const d = this.draft;
      parseArmy(d.exercito); // tabela com erro avisa antes de postar o cartão
      const side = k => ({ nome: d[k].nome, guerra: num(d[k].guerra ?? this._best?.war), mod: factorTotal(d[k].fatores) + num(d[k].moral), pontos: num(d[k].pontos) });
      const message = await startBattle([...this._cast], { title: d.title, size: d.size, limit: d.limit, exercito: d.exercito, aliados: side('aliados'), inimigos: side('inimigos') });
      this.messageId = message.id;
      this.reset();
    });
  }
  static #onDraw() {
    return this.#run(() => {
      const s = battleOf(this.message);
      return battleEvent(this.message, this.#lone(s) ? { pos: Object.fromEntries(s.uuids.map(u => [u, this.round.where[u] ?? positionOf(s, u)])) } : { pos: this.round.pos ?? s.pos, extra: this.round.extra });
    });
  }
  static #onEndRound() {
    return this.#run(() => {
      const s = battleOf(this.message), banner = this.round.banner ?? s.banner, list = this.#answers(s).map(a => ({ ...a, banner })), once = { allyMod: this.round.allyMod, foeMod: this.round.foeMod };
      return battleRound(this.message, list.length > 1 ? { groups: list, ...once } : { ...list[0], ...once });
    });
  }
  static #onQuit() { return this.#run(() => endBattle(this.message)); }
  static #onAnother() { this.messageId = null; this.reset(); this.render(); }
}

/**
 * Abre a janela. Sem `id` nem `nova`, mostra a batalha em andamento; sem nenhuma, o mestre monta uma.
 * `uuids`: quem já vem marcado na montagem.
 */
export async function openBatalha({ uuids = [], id = null, nova = false } = {}) {
  const target = id ?? (nova ? null : liveBattles()[0]?.message.id ?? null), old = foundry.applications.instances.get(ID);
  if (old) {
    old.messageId = target;
    if (uuids.length) { old.marked = uuids; old.cast = null; }
    if (old.rendered) old.render();
    return reopen(old);
  }
  return present(new BatalhaApp({ uuids, id: target, ...hostedWide() }));
}
