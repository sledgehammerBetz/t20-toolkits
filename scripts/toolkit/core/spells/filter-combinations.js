/**
 * Coerência entre critérios de filtro e procedência dos aprimoramentos.
 *
 * Não pressupõe que aprimoramentos independentes sejam cumuláveis: isso
 * depende das regras e da redação específica da magia. A análise sinaliza
 * apenas incerteza, sem ocultar resultados potencialmente válidos.
 */
import { semanticProfileMatches } from "./spell-semantics.js";

export const COMPOSABLE_SEMANTIC_FILTERS = Object.freeze([
  "function", "element", "conditionPresence", "conditionType",
  "targetType", "targetRelation", "targetCount", "defenseType"
]);

/** Combinações logicamente impossíveis, mesmo com aprimoramentos. */
export function validateFilterCombination(filters = {}) {
  const conflicts = [];
  if (filters.conditionPresence === "no" && filters.conditionType) {
    conflicts.push({
      code: "condition-presence-type",
      fields: ["conditionPresence", "conditionType"],
      message: "'Não causa condição' não pode ser combinado com uma condição causada específica."
    });
  }
  if (filters.resistance === "no" && filters.resistanceType) {
    conflicts.push({
      code: "resistance-presence-type",
      fields: ["resistance", "resistanceType"],
      message: "'Sem resistência' não pode ser combinado com um tipo de teste de resistência."
    });
  }
  return { valid: conflicts.length === 0, conflicts };
}

/**
 * Identifica quando filtros positivos dependem de aprimoramentos DISTINTOS.
 * Isso não implica incompatibilidade: os dois podem, ou não, ser combináveis.
 */
export function assessEnhancementEvidence(spell, filters = {}, baseMatches = () => false) {
  const needed = COMPOSABLE_SEMANTIC_FILTERS.filter(category =>
    filters[category]
    && !(category === "conditionPresence" && filters[category] === "no")
    && !baseMatches(spell, category, filters[category])
  );
  if (needed.length < 2) return { status: "single-or-base", categories: needed };

  const entries = Array.isArray(spell?.enhancementSemantics)
    ? spell.enhancementSemantics.filter(entry => entry?.profile)
    : [];
  if (!entries.length) return { status: "unresolved", categories: needed };

  const matched = category => entries.filter(entry =>
    semanticProfileMatches(entry.profile, category, filters[category])
  );
  if (!needed.every(category => matched(category).length)) {
    return { status: "unresolved", categories: needed };
  }
  const combined = entries.some(entry => needed.every(category =>
    semanticProfileMatches(entry.profile, category, filters[category])
  ));
  return {
    status: combined ? "same-enhancement" : "multiple-enhancements",
    categories: needed
  };
}
