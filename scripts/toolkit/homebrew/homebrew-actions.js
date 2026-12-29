/**
 * Homebrew do mestre — setting de mundo `homebrew` e ligação com os catálogos das ferramentas.
 *
 * Ao carregar o mundo e a cada mudança, as entradas do mestre entram em COMODOS/MOBILIAS (Bases), CONSTRUCOES
 * (Domínios) e ATIVOS (Negócios); os tesouros entram na rolagem do Grupo e dos Encontros; melhorias e encantos entram
 * nas listas da aba de melhorias do item (CONFIG.T20) e na Forja. Só o mestre grava.
 * Depois de uma mudança, o mestre refaz o efeito "Estruturas" de todos os personagens (os bônus podem ter mudado).
 */
import { MODULE_ID, MODULE_VERSION } from '../../constants.js';
import { isActiveGM } from '../core/socket.js';
import { setHomebrewBases } from '../bases/bases-rules.js';
import { setHomebrewAtivos } from '../negocios/negocios-rules.js';
import { setHomebrewConstrucoes } from '../dominios/dominios-rules.js';
import { setHomebrewUpgrades } from '../fabricacao/forja-rules.js';
import { applyItemHomebrew } from '../melhorias/melhorias-rules.js';
import {
  normalizeHomebrew, upsertEntry, removeEntry, mergeHomebrew, exportData, toComodo, toMobilia, toConstrucao, toAtivo, treasuresFor
} from './homebrew-rules.js';

export const SETTING = 'homebrew';
const APPS = ['t20tk-homebrew', 't20tk-bases', 't20tk-negocios', 't20tk-dominios', 't20tk-grupo'];

export function registerHomebrewSetting() {
  game.settings.register(MODULE_ID, SETTING, {
    name: 'Homebrew do mestre', hint: 'Cômodos, mobílias, construções, ativos, tesouros, melhorias e encantos criados pelo mestre (janela Homebrew do Toolkit).',
    scope: 'world', config: false, type: Object, default: {},
    onChange: value => { applyHomebrew(value); afterChange(); }
  });
  applyHomebrew(readSetting());
}

function readSetting() {
  try { return game.settings.get(MODULE_ID, SETTING) ?? {}; } catch { return {}; }
}

/** Homebrew atual, normalizado. */
export const getHomebrew = () => normalizeHomebrew(readSetting());

/** Põe as entradas do mestre nos catálogos das ferramentas. */
export function applyHomebrew(raw = readSetting()) {
  const hb = normalizeHomebrew(raw);
  setHomebrewBases({ comodos: hb.comodos.map(toComodo), mobilias: hb.mobilias.map(toMobilia) });
  setHomebrewConstrucoes(hb.construcoes.map(toConstrucao));
  setHomebrewAtivos(hb.ativos.map(toAtivo));
  setHomebrewUpgrades(applyItemHomebrew(globalThis.CONFIG?.T20, hb));
  return hb;
}

let timer = null;
function afterChange() {
  for (const app of foundry.applications.instances.values()) if ((APPS.some(id => app.id === id || app.id?.startsWith?.(`${id}-`)) || app.id?.startsWith?.('t20tk-fabricacao-')) && app.rendered) app.render();
  if (!isActiveGM()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const { syncStructures } = await import('../core/structures.js');
      await syncStructures(game.actors.filter(a => a.type === 'character').map(a => a.id));
    } catch (e) { console.error('[T20 Toolkit] Homebrew: refazer estruturas', e); }
  }, 300);
}

function assertGM() { if (!game.user?.isGM) throw new Error('Só o mestre cria homebrew.'); }

async function save(data) {
  assertGM();
  const hb = normalizeHomebrew(data);
  await game.settings.set(MODULE_ID, SETTING, hb);
  return applyHomebrew(hb);
}

/** Cria ou edita uma entrada. Devolve a entrada salva (com id). */
export async function saveEntry(kind, raw) {
  assertGM();
  const { data, entry } = upsertEntry(getHomebrew(), kind, raw);
  await save(data);
  return entry;
}

export async function deleteEntry(kind, id) {
  assertGM();
  return save(removeEntry(getHomebrew(), kind, id));
}

/** Junta um arquivo exportado (mesmo id troca, o resto soma). */
export async function importHomebrew(json) {
  assertGM();
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (!data || typeof data !== 'object') throw new Error('Arquivo inválido.');
  return save(mergeHomebrew(getHomebrew(), data));
}

export const exportHomebrew = () => exportData(getHomebrew(), MODULE_VERSION);

/** Tesouros do mestre que valem no ND. */
export const treasuresForNd = nd => treasuresFor(getHomebrew().tesouros, nd);
