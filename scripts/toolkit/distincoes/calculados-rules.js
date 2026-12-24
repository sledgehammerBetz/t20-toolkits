/** Efeitos do sistema que dependem da ficha (ver calculados-actions.js) — regras puras. */
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const DAMAGE_CHOICES = Object.freeze({ acido: 'ácido (terra)', eletricidade: 'eletricidade (ar)', fogo: 'fogo', frio: 'frio (água)', luz: 'luz', trevas: 'trevas' });
const FOUR = ['acido', 'eletricidade', 'fogo', 'frio'];
/** Poderes do sistema que pedem um tipo de dano e chegam sem ele. */
const CHOICES = Object.freeze({
  'resistencia elemental': { types: [...FOUR, 'luz', 'trevas'], text: 'Resistência 10 a um tipo de dano, conforme a ascendência do qareen.' },
  'linhagem draconica basica': { types: FOUR, text: 'Tipo de dano da sua linhagem: resistência 5 contra ele.' },
  'fonte elemental': { types: FOUR, text: 'Espírito elemental do golem: imunidade a esse tipo de dano.', immune: true }
});

/** O que falta escolher neste poder ou null. */
export function choiceOf(item) {
  const def = item?.type === 'poder' ? CHOICES[fold(item.name)] : null;
  if (!def || item.flags?.['t20-toolkit']?.tipoEscolhido) return null;
  const blank = [...(item.effects ?? [])].some(e => (e.changes ?? []).some(c => c.key.includes('???')));
  const filled = [...(item.effects ?? [])].some(e => (e.changes ?? []).some(c => /resistencias\.\w+\./.test(c.key)));
  return blank || (def.immune && !filled) ? def : null;
}

/** Efeitos do item com o tipo no lugar do ???; `created`: efeito novo da imunidade do golem. */
export function filledEffects(item, choice, tipo) {
  const effects = [...(item.effects ?? [])].map(e => (e.toObject ? e.toObject() : JSON.parse(JSON.stringify(e))))
    .filter(e => (e.changes ?? []).some(c => c.key.includes('???')))
    // O da linhagem vinha sem passar para a ficha: a resistência nunca valia.
    .map(e => ({ ...e, transfer: true, changes: e.changes.map(c => ({ ...c, key: c.key.replace('???', tipo) })) }));
  const created = choice.immune ? {
    name: item.name, type: 'base', transfer: true, disabled: false, flags: { tormenta20: { onuse: false, durationScene: false } },
    changes: [{ key: `system.tracos.resistencias.${tipo}.imunidade`, mode: 5, value: 'true', priority: null }]
  } : null;
  return { effects, created };
}

/** Quanto falta para o valor chegar a `goal` (nunca tira). */
export const missingTo = (goal, value) => Math.max(0, goal - (Number(value) || 0));

/** Efeito da Blindagem do inventor (soma a Inteligência na Defesa). */
export const needsHeavyArmor = e => fold(e?.name) === 'blindagem' && [...(e.changes ?? [])].some(c => c.key === 'system.attributes.defesa.bonus');
