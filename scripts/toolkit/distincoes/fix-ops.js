/**
 * Operações das correções de itens do compêndio do sistema (aplicadas por `fixPower`, em distincoes-rules.js).
 */
/** Campos de um efeito marcado na janela. */
export const FLAGS_ONUSE = Object.freeze({
  onuse: true, self: false, attack: false, skill: false, ability: false, power: false, spell: false, consumable: false, equipment: false,
  items: '', aumenta: false, custo: '', durationScene: false
});
export const SAVES = ['fort', 'refl', 'vont'];
export const bonus = k => `system.pericias.${k}.bonus`;
/** Troca o valor (e, com `to`, a chave ou o modo) de uma mudança que tenha exatamente `key` e `value`. */
export const change = (key, value, to) => ({ op: 'mudanca', key, value, to: typeof to === 'string' ? { value: to } : to });
export const changes = (keys, value, to) => keys.map(k => change(k, value, to));
/** Soma uma mudança ao efeito `effect`, se ele ainda não mexe nessa chave com esse valor. */
export const add = (effect, key, value, mode = 2) => ({ op: 'soma', effect, change: { key, mode, value, priority: null } });
/** Troca campos de um efeito que esteja como em `when`. */
export const set = (effect, when, to) => ({ op: 'efeito', effect, when, to });
/**
 * Bônus nos três testes de resistência que se marca na janela do teste: a janela soma todas as mudanças do efeito, seja
 * qual for a perícia, então três linhas dariam o bônus triplicado. Vira uma linha só, no teste (`roll`).
 */
export const oneSave = (effect, value, result) => ({ op: 'resistencia', effect, value, result });
/** Efeito temporário que passava para a ficha e ficava sempre ligado. */
export const temporary = effect => set(effect, { transfer: true, onuse: false }, { transfer: false });
/** Custo e execução em branco no item, escritos no texto. */
export const use = (custo, execucao = null) => ({ op: 'uso', custo, execucao });
/** Efeito que falta (o item não tem nenhum com essa chave). */
export const create = (name, list, flags = null) => ({ op: 'novo', name, changes: list.map(([key, value, mode = 2]) => ({ key, mode, value, priority: null })), flags });

/** Opção que falta e que mexe numa chave que outro efeito já usa: reconhecida pelo nome. */
export const option = (name, list, flags = null) => ({ ...create(name, list, flags), byName: true });
/** Rolagens do item, se ele não tem nenhuma. */
export const rolls = list => ({ op: 'rolagens', list });

/** Uma correção: { name, type, pack, text, sub? } e as operações, na ordem. */
export const fix = (data, ...ops) => Object.freeze({ ...data, ops: Object.freeze(ops.flat()) });

/* ---------- por id do efeito (magias: o nome do efeito é o texto inteiro do aprimoramento) ---------- */

/** Custo em PM de um aprimoramento, se ainda for `from`. */
export const cost = (id, from, to, name = null) => ({ op: 'custo', id, from, to, name });
/** Troca uma mudança [chave, modo, valor] por nenhuma ou por várias. */
export const swap = (id, from, ...to) => ({ op: 'troca', id, from, to });
/** Soma uma mudança que falta. */
export const more = (id, key, value, mode = 2) => ({ op: 'mais', id, change: { key, mode, value, priority: null } });
/** Fórmula da rolagem base do item. */
export const roll = (from, to) => ({ op: 'rolagem', from, to });
/** Troca [fórmula, tipo] da parte `index` da rolagem de ataque ou de dano. */
export const part = (type, index, from, to) => ({ op: 'parte', type, index, from, to });
