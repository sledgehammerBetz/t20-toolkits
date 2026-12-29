/**
 * Ameaça estudada: janela do grupo, teste para identificar a criatura e, para o mestre, "O que X descobriu?".
 * O que o grupo sabe fica no ator da ameaça na aba Atores (vale para todos os tokens dela) e só o mestre grava.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { gmCall, registerGmAction } from '../core/socket.js';
import { sheetSkills } from '../core/sheet-skills.js';
import { chatFlavor, postCard } from '../ui/chat.js';
import { toolkitDialog } from '../ui/dialog.js';
import { ico } from '../ui/frame.js';
import { askForm, registerTool, selectField } from '../mestre/ferramentas-actions.js';
import { boardOf, lastLine, normalizeStudy, recalled, studyDC, traitsOf } from './estudo-rules.js';
import { lifeWord } from './faixa-rules.js';

const FLAG = 'estudo';
const KIND = { hum: 'Humanoide', mon: 'Monstro', ani: 'Animal', esp: 'Espírito', mor: 'Morto-vivo', con: 'Construto' };
const SKILLS = ['mist', 'reli', 'sobr', 'conh', 'guer', 'inve'];
const log = error => console.error('[T20 Toolkit] Ameaça estudada:', error);

/** Onde fica guardado: o ator da aba Atores; sem ele, o próprio token. */
const holder = actor => game.actors?.get(actor?.id) ?? actor;
export const studyOf = actor => normalizeStudy(holder(actor)?.flags?.[MODULE_ID]?.[FLAG]);
const condName = id => { const n = (CONFIG.statusEffects ?? []).find?.(s => s.id === id)?.name ?? id; return game.i18n?.localize?.(n) ?? n; };
const traits = actor => traitsOf({
  resist: actor?.system?.tracos?.resistencias ?? {}, conditions: [...(actor?.system?.tracos?.ic?.value ?? [])].map(condName),
  items: [...(actor?.items ?? [])].map(i => ({ id: i.id, name: i.name, type: i.type }))
});
const portrait = actor => `<span class="t20tk-es-face">${actor.img && !/mystery-man/.test(actor.img) ? `<img src="${escapeHtml(actor.img)}" alt="">` : ico('skull')}</span>`;

function studyHTML(actor) {
  const s = studyOf(actor), pv = actor.system?.attributes?.pv ?? {}, w = lifeWord(pv.value, pv.max), nd = actor.system?.attributes?.nd;
  const left = traits(actor).filter(t => !s.known.some(k => k.id === t.id)).length;
  // Quantas faltam não aparece para os jogadores: no máximo dois espaços fechados.
  const locked = Array.from({ length: Math.min(2, left) }, () => `<li class="is-locked">${ico('lock')}<div><b>Ainda não descoberto</b><p>Um novo teste pode revelar.</p></div></li>`).join('');
  return `<div class="t20tk-es"><header>${portrait(actor)}<div><h3>${escapeHtml(actor.name)}</h3><p>${escapeHtml([KIND[actor.system?.detalhes?.tipo], nd !== undefined && nd !== '' ? `ND ${nd}` : ''].filter(Boolean).join(' · '))}</p>
      <span class="t20tk-fx-life" data-tone="${w.tone}">${ico('heart')}${w.label}</span></div><span class="t20tk-es-count"><b>${s.known.length}</b>${s.known.length === 1 ? 'descoberta' : 'descobertas'}</span></header>
    <h4>Resistências e fraquezas</h4><ul class="t20tk-es-board">${boardOf(s.known).map(x => `<li${x.value ? ' class="is-known"' : ''}>${x.label}<b>${escapeHtml(x.value || '?')}</b></li>`).join('')}</ul>
    <h4>O que o grupo sabe</h4><ul class="t20tk-es-known">${s.known.map(k => `<li>${ico('check')}<div><b>${escapeHtml(k.title)}</b><p>${escapeHtml(k.text ?? '')}${k.by ? ` Lembrado por ${escapeHtml(k.by)}${k.when ? `, ${escapeHtml(k.when)}` : ''}.` : ''}</p></div></li>`).join('')}${locked}</ul>
    ${!s.known.length && !left ? '<p class="hint">A ficha desta ameaça não tem características para descobrir.</p>' : ''}
    ${s.last ? `<p class="t20tk-es-last">${ico('dice')}${escapeHtml(lastLine(s.last))}</p>` : ''}</div>`;
}

let open = null;
/** Janela "Ameaça estudada", para o grupo e para o mestre. */
export async function openStudy(actor) {
  if (!actor) throw new Error('Escolha uma ameaça.');
  const gm = !!game.user?.isGM;
  const buttons = [{ action: 'test', label: 'Fazer o teste', icon: 'fa-solid fa-dice-d20', default: true, callback: () => ({ test: true }) }];
  if (gm) buttons.push({ action: 'reveal', label: 'Revelar sem teste', icon: 'fa-solid fa-eye', callback: () => ({ reveal: true }) });
  const act = await toolkitDialog().wait({
    window: { title: 'Ameaça estudada', icon: 'fa-solid fa-book-open' }, position: { width: 560 }, content: `<div data-study>${studyHTML(actor)}</div>`, rejectClose: false, buttons,
    render: (_e, dialog) => { open = { actor, el: dialog.element }; }
  });
  open = null;
  if (act?.test) return testStudy(actor);
  if (act?.reveal && gm) return reveal(actor, { who: '', count: 0 });
}
const redraw = doc => {
  if (!open || holder(open.actor)?.id !== doc.id) return;
  const box = open.el?.querySelector('[data-study]');
  if (box) box.innerHTML = studyHTML(open.actor);
};

/** Quem faz o teste: os personagens que o usuário controla; o mestre pode usar qualquer personagem. */
function studiers() {
  const mine = game.actors.filter(a => a.type === 'character' && a.isOwner);
  const main = game.user.character;
  return main ? [main, ...mine.filter(a => a !== main)] : mine;
}
async function testStudy(threat) {
  const who = studiers();
  if (!who.length) throw new Error('Você não controla nenhum personagem.');
  const base = sheetSkills(who[0]), known = SKILLS.map(k => base.find(s => s.key === k)).filter(Boolean);
  const skills = [...known, ...base.filter(s => !known.includes(s))].map(s => [s.key, s.label]);
  const v = await askForm(`Identificar ${threat.name}`, `${selectField('who', 'Quem', who.map(a => [a.id, a.name]))}${selectField('skill', 'Perícia', skills, 'mist', 'O mestre diz qual perícia serve para esta criatura.')}`, 'Rolar');
  if (!v) return null;
  const actor = game.actors.get(v.who), skill = sheetSkills(actor).find(s => s.key === v.skill);
  if (!skill) throw new Error('Essa perícia não está na ficha.');
  const roll = await actor.rollPericia(skill.key, { message: false, event: { shiftKey: false } });
  if (!roll) return null;
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: chatFlavor({ tool: 'mestre', title: `Identificar ${threat.name}`, result: skill.label }) });
  return gmCall('combate.estudar', { threat: threat.uuid, uuid: actor.uuid, skill: skill.label, total: roll.total });
}

async function gmStudy({ threat, uuid, skill, total }, user) {
  const actor = await fromUuid(uuid), target = await fromUuid(threat);
  if (!actor || !target) throw new Error('Personagem ou ameaça não encontrados.');
  if (!user?.isGM && !actor.testUserPermission(user, 'OWNER')) throw new Error('Você não controla esse personagem.');
  const t = Number(total);
  if (!Number.isFinite(t)) throw new Error('Resultado inválido.');
  const dc = studyDC(target.system?.attributes?.nd), count = recalled(t, dc);
  const last = { who: actor.name, skill: String(skill ?? ''), total: t, dc, count };
  if (!count) {
    await holder(target).update({ [`flags.${MODULE_ID}.${FLAG}`]: { ...studyOf(target), last } });
    await postCard(null, { tool: 'mestre', title: target.name, subtitle: 'Ameaça estudada', tone: 'warning', note: `${actor.name} não lembrou nada.` });
    return { count };
  }
  // A resposta ao jogador não espera o mestre escolher.
  reveal(target, { who: actor.name, count, last }).catch(error => { log(error); ui.notifications.error(error.message); });
  return { count };
}

/** "O que X descobriu?": o mestre marca até `count` características (sem limite quando revela sem teste). */
async function reveal(threat, { who, count, last = null }) {
  const s = studyOf(threat), all = traits(threat).filter(t => !s.known.some(k => k.id === t.id));
  const max = count ? Math.min(count, all.length) : all.length;
  if (!all.length) {
    if (last) await holder(threat).update({ [`flags.${MODULE_ID}.${FLAG}`]: { ...s, last } });
    return void ui.notifications.info(`O grupo já sabe tudo o que a ficha de ${threat.name} tem.`);
  }
  const content = `<div class="t20tk-es-pick"><p><span>${count ? `Passou por ${last.total - last.dc}: escolha ${max}.` : 'Escolha o que o grupo passa a saber.'}</span><b data-n></b></p>
    ${all.map(t => `<label class="t20tk-ask-card"><input type="checkbox" name="t" value="${escapeHtml(t.id)}"><span><b>${escapeHtml(t.title)}</b><small>${escapeHtml(t.hint)}</small></span></label>`).join('')}
    ${count ? `<button type="button" data-random><i class="fa-solid fa-dice" inert></i> Escolher por mim</button>` : ''}</div>`;
  const ids = await toolkitDialog().wait({
    window: { title: who ? `O que ${who} descobriu?` : `Revelar ${threat.name}`, icon: 'fa-solid fa-eye' }, position: { width: 380 }, content, rejectClose: false,
    buttons: [{ action: 'ok', label: 'Revelar', icon: 'fa-solid fa-eye', default: true, callback: (_e, b) => [...b.form.querySelectorAll('[name=t]:checked')].map(x => x.value) }],
    render: (_e, dialog) => {
      const root = dialog.element, boxes = [...root.querySelectorAll('[name=t]')], ok = root.querySelector('[data-action=ok]');
      const sync = () => {
        const n = boxes.filter(b => b.checked).length;
        for (const b of boxes) b.disabled = !b.checked && n >= max;
        root.querySelector('[data-n]').textContent = `${n} de ${max}`;
        if (ok) ok.disabled = !n;
      };
      root.addEventListener('change', sync);
      root.querySelector('[data-random]')?.addEventListener('click', () => {
        const mix = boxes.map(b => [Math.random(), b]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        mix.forEach((b, i) => { b.checked = i < max; });
        sync();
      });
      sync();
    }
  });
  if (!Array.isArray(ids) || !ids.length) return;
  const when = game.combat?.started ? `rodada ${game.combat.round}` : '';
  const fresh = all.filter(t => ids.includes(t.id)).map(({ id, title, text, types }) => ({ id, title, text, types, by: who, when }));
  // Relê: outra pessoa pode ter descoberto algo enquanto a janela estava aberta.
  const now = studyOf(threat), known = [...now.known, ...fresh.filter(f => !now.known.some(k => k.id === f.id))];
  await holder(threat).update({ [`flags.${MODULE_ID}.${FLAG}`]: { known, last: last ? { ...last, count: fresh.length } : now.last } });
  await postCard(null, { tool: 'mestre', title: threat.name, subtitle: 'Ameaça estudada', tone: 'success', items: fresh.map(f => ({ name: f.title, note: f.text })), itemsTitle: who ? `${who} lembrou` : 'O grupo descobriu' });
}

/** Token do mapa marcado como alvo (jogador) ou selecionado (mestre). */
export function studyTarget() {
  const t = [...(game.user?.targets ?? [])][0] ?? (canvas?.tokens?.controlled ?? []).find(x => x.actor?.type === 'npc');
  if (!t?.actor) throw new Error('Marque a ameaça como alvo no mapa.');
  return openStudy(t.actor);
}

let installed = false;
export function installEstudo() {
  if (installed) return;
  installed = true;
  registerGmAction('combate.estudar', gmStudy);
  registerTool({ id: 'estudo', group: 'Combate', label: 'Ameaça estudada', book: 'CD 15 + ND', hint: 'O que o grupo já lembrou da criatura marcada como alvo, com o teste para identificar.', run: () => studyTarget() });
  Hooks.on('updateActor', redraw);
}
