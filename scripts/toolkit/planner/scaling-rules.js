/**
 * Habilidades de classe que crescem com o nível (Ataque Furtivo +2d6, Fúria +3, Golpe Divino +2d8…). Funções puras.
 * A tabela de progressão repete a habilidade com o valor novo no rótulo; a ficha guarda o valor num rolamento do item
 * (system.rolls, ex.: Ataque Furtivo "1d6") ou nas mudanças dos efeitos (Fúria "2", Marca da Presa "1d4").
 * Ao subir de nível, o valor antigo é trocado pelo novo onde aparecer igual. Efeitos de aprimoramento
 * (custo em PM ou "aumenta") ficam como estão: valem por uso, não pelo nível.
 * Fórmulas que já leem o nível (@nvl, Esquiva Sagaz, Redução de Dano) não casam com nenhum valor antigo e ficam como estão.
 */

/** Valor do rótulo: "Ataque furtivo +2d6" → "2d6"; "Fúria +3" → "3"; "Cura pelas mãos (2d8+2 PV)" → "2d8+2". */
export function labelValue(label = '') {
  const s = String(label);
  const dice = s.match(/(\d+d\d+(?:\s*\+\s*\d+)?)/i);
  if (dice) return dice[1].replace(/\s+/g, '');
  const num = s.match(/[+–-]\s*(\d+)\b/) ?? s.match(/\b(\d+)\b/);
  return num ? num[1] : null;
}

const isDice = v => /^\d+d\d+(\+\d+)?$/i.test(String(v));
const sameKind = (a, b) => isDice(a) === isDice(b);

/**
 * Escada de valores da habilidade na classe, do menor nível para o maior.
 * @param {{level:number,label:string}[]} entries  ganhos da mesma habilidade (kind ability, mesmo item)
 */
export function scalingLadder(entries = []) {
  return entries
    .map(e => ({ level: Number(e.level), value: labelValue(e.label) }))
    .filter(e => e.value)
    .sort((a, b) => a.level - b.level);
}

/** Valor novo e valores antigos para o nível de classe `classLevel`. Null se a habilidade não cresce nesse nível. */
export function scalingStep(ladder, classLevel) {
  const i = ladder.findIndex(e => e.level === Number(classLevel));
  if (i <= 0) return null;
  const to = ladder[i].value;
  const from = [...new Set(ladder.slice(0, i).map(e => e.value).filter(v => v !== to && sameKind(v, to)))];
  return from.length ? { to, from } : null;
}

/**
 * Onde cada habilidade guarda o valor (conferido nos itens do sistema 1.5.015).
 * rolls: troca no rolamento do item; effects: nomes dos efeitos a trocar ('*' = todos, inclusive os de aprimoramento,
 * como o Ataque Especial, cujo bônus fica nos três efeitos de uso). Sem entrada: só valores em dados, nos rolamentos e nos efeitos que não são aprimoramento.
 */
export const SCALING_TARGETS = Object.freeze({
  'ataque furtivo': { rolls: true, effects: [] },
  'furia': { rolls: false, effects: ['Fúria'] },
  'marca da presa': { rolls: false, effects: ['Marca da Presa (Dano)'] },
  'golpe divino': { rolls: true, effects: ['Golpe Divino'] },
  'ataque especial': { rolls: false, effects: '*', split: true },
  'duelo': { rolls: false, effects: ['Duelo'] },
  'inspiracao': { rolls: false, effects: ['Inspiração'] },
  'palavras afiadas': { rolls: true, effects: [] },
  'cura pelas maos': { rolls: true, effects: [] }
});

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const isAugment = ef => !!ef?.flags?.tormenta20?.aumenta;

function targetFor(name) {
  return SCALING_TARGETS[fold(name)] ?? { rolls: true, effects: null, diceOnly: true };
}

/**
 * Mudanças para o item da ficha.
 * @param {{name?:string, system?:{rolls?:any[]}, effects?:any[]}} item  dados do item (toObject)
 * @param {{to:string, from:string[]}} step
 * @returns {{rolls?:any[], effects?:{_id:string, changes:any[]}[], changed:number, before:{rolls?:any[], effects?:{_id:string, changes:any[]}[]}}}
 */
export function scalingPatch(item, step) {
  const out = { changed: 0, before: {} };
  if (!item || !step) return out;
  const target = targetFor(item.name);
  // Sem entrada na tabela, só troca dados ("1d8" → "2d8"): um número solto pode ser outra coisa.
  if (target.diceOnly && !isDice(step.to)) return out;
  const norm = v => String(v ?? '').replace(/\s+/g, '').toLowerCase();
  const from = new Set(step.from.map(norm));
  const hit = v => from.has(norm(v));
  if (target.rolls) {
    const rolls = item.system?.rolls ?? [];
    let rollsChanged = false;
    const newRolls = rolls.map(r => ({
      ...r,
      parts: (r.parts ?? []).map(p => {
        if (Array.isArray(p) && hit(p[0])) { rollsChanged = true; out.changed++; return [step.to, ...p.slice(1)]; }
        return p;
      })
    }));
    if (rollsChanged) { out.rolls = newRolls; out.before.rolls = rolls; }
  }
  const effects = [];
  const before = [];
  const nums = step.from.map(Number).filter(n => Number.isFinite(n) && n > 0);
  const toNum = Number(step.to);
  for (const ef of item.effects ?? []) {
    if (target.effects === null ? isAugment(ef) : target.effects !== '*' && !target.effects.includes(ef.name)) continue;
    let touched = false;
    let changes = (ef.changes ?? []).map(c => {
      if (Number(c.mode) === 2 && hit(c.value)) { touched = true; out.changed++; return { ...c, value: step.to }; }
      return c;
    });
    // Bônus dividido entre ataque e dano (Ataque Especial +4 = +2/+2): a soma casa com o valor antigo.
    if (!touched && target.split && Number.isFinite(toNum)) {
      const vals = (ef.changes ?? []).map(c => Number(c.value));
      const sum = vals.reduce((s, v) => s + v, 0);
      const f = nums.find(n => n === sum);
      if (f && vals.every(Number.isFinite) && (ef.changes ?? []).every(c => Number(c.mode) === 2)) {
        changes = ef.changes.map(c => ({ ...c, value: String(Math.round(Number(c.value) * toNum / f)) }));
        touched = true; out.changed += changes.length;
      }
    }
    if (touched) { effects.push({ _id: ef._id, changes }); before.push({ _id: ef._id, changes: ef.changes }); }
  }
  if (effects.length) { out.effects = effects; out.before.effects = before; }
  return out;
}
