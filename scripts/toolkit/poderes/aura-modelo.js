/**
 * Modelo de Aura — ganchos no Foundry.
 * Na janela de um efeito ativo, a seção "Aura (T20 Toolkit)" pede o raio e quem é afetado. Com raio, o efeito
 * ligado na ficha vira fonte: o mestre põe uma cópia (as mesmas mudanças) em cada token dentro do raio e tira
 * quando sai, a cada movimento, token criado ou apagado e efeito ligado, desligado ou mudado.
 * Regras em aura-modelo-rules.js.
 */
import { MODULE_ID } from '../../constants.js';
import { escapeHtml } from '../core/t20.js';
import { isActiveGM } from '../core/socket.js';
import { enabled } from './poderes-actions.js';
import { tokenDistance } from './aura-actions.js';
import { FLAG, WHO, modelConfig, planModels, changesSig } from './aura-modelo-rules.js';

const COPY = 'auraCopia';
const copyFlag = e => e?.flags?.[MODULE_ID]?.[COPY] ?? null;
const configOf = e => modelConfig(e?.flags?.[MODULE_ID]?.[FLAG]);

/** Efeitos-aura ligados de uma ficha (não as cópias, não os efeitos de uso). */
export const modelSources = actor => [...(actor?.effects ?? [])].filter(e => !e.disabled && !e.flags?.tormenta20?.onuse && !copyFlag(e) && configOf(e).enabled);

/** Grava a configuração (a janela do efeito faz o mesmo pelo formulário). */
export const setAuraModel = (effect, { radius = 0, who = 'aliados' } = {}) => effect.update({ [`flags.${MODULE_ID}.${FLAG}`]: { radius: Number(radius) || 0, who } });

const changesOf = s => s.outros ?? s.effect.changes;
const keyOf = s => `${s.token}.${s.effect.id}`;

function copyData(s) {
  return {
    name: `${s.effect.name} (${s.tokenName})`, img: s.effect.img || 'icons/svg/aura.svg', type: 'base', disabled: false, transfer: false,
    origin: s.actorUuid, description: `Dentro da aura de ${s.tokenName} (${s.radius} m).`,
    changes: changesOf(s).map(c => ({ key: c.key, mode: c.mode, value: c.value, priority: c.priority })),
    flags: { [MODULE_ID]: { [COPY]: { key: keyOf(s), sig: changesSig(changesOf(s)) } } }
  };
}

/** Recalcula as cópias na cena. Só o mestre grava. */
export async function syncModels(scene = canvas?.scene) {
  if (!game.user?.isGM || !scene || !enabled()) return;
  const tokens = [...scene.tokens].filter(t => t.actor);
  const sources = tokens.flatMap(t => modelSources(t.actor).map(effect => ({
    token: t.id, tokenName: t.name, actorUuid: t.actor.uuid, disposition: t.disposition, effect, name: effect.name, ...configOf(effect)
  })));
  const plan = planModels(sources, tokens.map(t => ({ id: t.id, disposition: t.disposition })), (a, b) => tokenDistance(scene.tokens.get(a), scene.tokens.get(b)));
  for (const t of tokens) {
    const wanted = new Map((plan.get(t.id) ?? []).map(s => [keyOf(s), s]));
    const existing = [...t.actor.effects].filter(e => copyFlag(e));
    const remove = existing.filter(e => { const w = wanted.get(copyFlag(e).key); return !w || copyFlag(e).sig !== changesSig(changesOf(w)); }).map(e => e.id);
    const keep = new Set(existing.filter(e => !remove.includes(e.id)).map(e => copyFlag(e).key));
    const add = [...wanted].filter(([k]) => !keep.has(k)).map(([, s]) => copyData(s));
    if (remove.length) await t.actor.deleteEmbeddedDocuments('ActiveEffect', remove);
    if (add.length) await t.actor.createEmbeddedDocuments('ActiveEffect', add);
  }
}

let timer = null;
export function queueModels() {
  if (!isActiveGM()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncModels().catch(error => console.error('[T20 Toolkit] Modelo de Aura:', error)), 250);
}

/* ---------- janela do efeito ---------- */

function onRenderConfig(app, html) {
  const effect = app?.document;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!effect || effect.flags?.tormenta20?.onuse || copyFlag(effect) || !root?.querySelector) return;
  if (root.querySelector('.t20tk-aura-modelo')) return;
  const tab = root.querySelector('section[data-tab="details"]') ?? root.querySelector('form') ?? root;
  const c = configOf(effect);
  const base = `flags.${MODULE_ID}.${FLAG}`;
  const opts = Object.entries(WHO).map(([k, v]) => `<option value="${k}" ${k === c.who ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');
  tab.insertAdjacentHTML('beforeend', `<fieldset class="t20tk-aura-modelo"><legend>Aura (T20 Toolkit)</legend>
    <div class="form-group"><label>Raio (m)</label><div class="form-fields"><input type="number" name="${base}.radius" min="0" step="1.5" value="${c.radius || ''}" placeholder="0 = não é aura"></div></div>
    <div class="form-group"><label>Afeta</label><div class="form-fields"><select name="${base}.who">${opts}</select></div></div>
    <p class="hint">Com raio, enquanto o efeito estiver ligado, quem estiver dentro recebe as mesmas mudanças (o dono já tem este efeito). A mesma aura de duas fontes não acumula.</p>
  </fieldset>`);
}

let installed = false;
export function installAuraModelo() {
  if (installed) return;
  installed = true;
  Hooks.on('renderActiveEffectConfig', onRenderConfig);
  Hooks.on('canvasReady', queueModels);
  Hooks.on('updateToken', (doc, change) => { if ('x' in change || 'y' in change || 'disposition' in change || 'hidden' in change) queueModels(); });
  Hooks.on('createToken', queueModels);
  Hooks.on('deleteToken', queueModels);
  const relevant = (e, change) => configOf(e).enabled || foundry.utils.hasProperty(change ?? {}, `flags.${MODULE_ID}.${FLAG}`);
  Hooks.on('createActiveEffect', e => { if (relevant(e)) queueModels(); });
  Hooks.on('updateActiveEffect', (e, change) => { if (relevant(e, change)) queueModels(); });
  Hooks.on('deleteActiveEffect', e => { if (relevant(e)) queueModels(); });
}
