/** O que a ficha já tem, no formato que a checagem de pré-requisitos lê (planner/prereq-rules.js). */
import { fold, actorSpells } from '../core/t20.js';

const norm = v => fold(v).replace(/[^a-z0-9º ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Nome de uma perícia como os pré-requisitos comparam: "Ofício: Alquimista" → "oficio alquimista". */
export const skillName = label => norm(globalThis.game?.i18n?.localize?.(label) ?? label);

/**
 * @returns {{ skills:Set<string>, god:string, proficiencies:Set<string>, spells:Set<string>, owned:{key:string,tipo:string,subtipo:string}[] }}
 */
export function sheetFacts(actor) {
  const sys = actor?.system ?? {};
  const skills = new Set();
  for (const [key, sk] of Object.entries(sys.pericias ?? {})) {
    if (sk?.treinado) skills.add(skillName(sk.label || globalThis.CONFIG?.T20?.pericias?.[key]?.label || key));
  }
  return {
    skills,
    god: sys.detalhes?.divindade ?? '',
    proficiencies: new Set([...(sys.tracos?.profArmas?.value ?? []), ...(sys.tracos?.profArmaduras?.value ?? [])]),
    spells: new Set(actorSpells(actor).map(s => s.key)),
    owned: [...(actor?.items ?? [])].filter(i => i.type === 'poder').map(i => ({ key: fold(i.name), tipo: i.system?.tipo ?? '', subtipo: i.system?.subtipo ?? '' }))
  };
}
