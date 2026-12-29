/** Barra do personagem na tela (funções puras): espaços, sugestão inicial e o texto de cada um. */
import { fold } from '../core/t20.js';

export const SLOTS = 8;
const TYPES = ['arma', 'poder', 'magia', 'consumivel', 'equipamento', 'tesouro'];

/** Espaços guardados: 8, cada um { type: 'item'|'skill', id } ou null. */
export function normalizeSlots(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: SLOTS }, (_, i) => {
    const s = list[i];
    return s && ['item', 'skill'].includes(s.type) && s.id ? { type: s.type, id: String(s.id) } : null;
  });
}

/** Primeira montagem: armas equipadas, favoritos e as perícias treinadas mais altas, sempre com o último espaço livre. */
export function suggestSlots({ items = [], skills = {} } = {}) {
  const out = [], add = (type, id) => { if (out.length < SLOTS - 1 && !out.some(s => s.type === type && s.id === id)) out.push({ type, id }); };
  for (const i of items.filter(x => x.type === 'arma').sort((a, b) => Number(!!b.equipped) - Number(!!a.equipped)).slice(0, 2)) add('item', i.id);
  for (const i of items.filter(x => x.favorite && TYPES.includes(x.type)).slice(0, 4)) add('item', i.id);
  for (const [k] of Object.entries(skills).filter(([, s]) => s?.treinado).sort((a, b) => (Number(b[1].value) || 0) - (Number(a[1].value) || 0)).slice(0, 3)) add('skill', k);
  return normalizeSlots(out);
}

/** Ícone da perícia pelo atributo dela. */
export const ATTR_ICON = Object.freeze({ for: 'str', des: 'dex', con: 'heart', int: 'int', sab: 'eye', car: 'sun' });

/** Resistências, na ordem da ficha. */
export function saves(pericias = {}) {
  const find = name => Object.entries(pericias).find(([k, s]) => k === name.slice(0, 4) || fold(s?.label ?? '').startsWith(name))?.[1];
  return [['Fort', 'fortitude', 'str'], ['Ref', 'reflexos', 'dex'], ['Von', 'vontade', 'eye']].map(([label, name, icon]) => ({ label, icon, key: name.slice(0, 4), value: Number(find(name)?.value) || 0 }));
}

export const signed = n => (Number(n) > 0 ? `+${n}` : Number(n) < 0 ? `−${Math.abs(n)}` : '0');
