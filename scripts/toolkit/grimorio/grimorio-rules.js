/**
 * Regras do Grimório do Mago (JdA p. 37): estudar o grimório por 1 hora, uma vez por dia,
 * e memorizar metade (para baixo) das magias que conhece. Só pode lançar magias memorizadas.
 * Funções puras — sem Foundry.
 */
import { escapeHtml } from '../core/t20.js';

/**
 * Origens de magia que são do Mago: aprendidas como Arcanista ou copiadas com Escriba Arcano. Sem registro (magias
 * adicionadas antes de o Toolkit marcar a origem) também entra.
 */
const MAGO_SOURCES = new Set([null, undefined, '', 'arcanista', 'escriba']);

/** É magia do Mago? `learnedBy` vem de flags['t20-toolkit'].learnedBy. */
export const isMagoSpell = (type, learnedBy) =>
  ((type === 'arc' || type === 'uni') && MAGO_SOURCES.has(learnedBy))
  // Divinas aprendidas como Arcanista (Teurgista Místico, Linhagem Abençoada...) também são magias do Mago.
  || (type === 'div' && (learnedBy === 'arcanista' || learnedBy === 'escriba'));

/**
 * Magias que entram na conta do Mago: arcanas e universais aprendidas como Arcanista (ou copiadas).
 * Magias de raça, de poderes ou de outra classe não são magias do Mago e não entram (JdA p. 171).
 */
export function magoSpells(spells) {
  return spells.filter(s => isMagoSpell(s.type, s.learnedBy));
}

export function memorizationLimit(knownCount) {
  return Math.floor(knownCount / 2);
}

/** Chave do dia no calendário do mundo: "ano-dia". */
export function dayKey(components, worldTime = 0) {
  if (components && Number.isFinite(components.year) && Number.isFinite(components.day)) return `${components.year}-${components.day}`;
  return `d${Math.floor((worldTime || 0) / 86400)}`;
}

/* ---------- o grimório como item (JdA p. 37) ---------- */

/**
 * "Caso não possa estudar (por não ter tempo, por ter perdido o grimório...), não poderá trocar suas magias memorizadas.
 * Um grimório tem as mesmas estatísticas de um foco e pode ser recuperado da mesma forma." O foco (Bruxo): RD 10, PV iguais
 * à metade dos do personagem, restaurado quando ele recupera PM por descanso, e uma semana de trabalho e T$ 100 para recuperar.
 * FAQ p. 9: recuperado, o Mago mantém as magias que conhecia; destruído, ele não fica atordoado como o Bruxo.
 */
export const GRIMORIO_RD = 10;
export const GRIMORIO_RECOVERY = Object.freeze({ days: 7, tibares: 100 });

export const GRIMORIO_LOSS_TEXT = Object.freeze({
  perdido: 'O grimório não está no inventário.',
  destruido: 'O grimório foi destruído.'
});

/** Estados: 'nunca' (ficha sem grimório ligado ainda), 'ok', 'danificado', 'destruido', 'perdido'. */
export function grimorioStatus({ item = null, linked = false }) {
  if (!item) return linked ? 'perdido' : 'nunca';
  const max = Number(item.pv?.max) || 0, value = Number(item.pv?.value) || 0;
  if (max > 0 && value <= 0) return 'destruido';
  return value < max ? 'danificado' : 'ok';
}

/** Fichas antigas, sem grimório ligado, seguem estudando como antes. */
export const canStudyWith = status => !(status in GRIMORIO_LOSS_TEXT);

export const grimorioPvMax = actorPvMax => Math.max(1, Math.floor((Number(actorPvMax) || 0) / 2));

/** PV do grimório quando o máximo do personagem muda: o dano sofrido continua, e destruído continua destruído. */
export function fitPv(pv, max) {
  const oldMax = Number(pv?.max) || 0, value = Number(pv?.value) || 0;
  if (!oldMax) return { value: max, max };
  if (value <= 0) return { value: 0, max };
  return { value: Math.max(1, Math.min(max, max - (oldMax - value))), max };
}

/** Dano no grimório, já descontada a RD 10. */
export function damageGrimorio(pv, amount) {
  const dealt = Math.max(0, Math.floor(Number(amount) || 0) - GRIMORIO_RD);
  return { dealt, value: Math.max(0, (Number(pv?.value) || 0) - dealt) };
}

/** Magias escritas no grimório: as do Mago, em ordem de círculo e nome. Fica gravada no item, para outro mago copiar. */
export function grimorioContents(known) {
  return known.map(s => ({ key: s.key, name: s.name, circle: s.circle ?? null, uuid: s.sourceUuid ?? null }))
    .sort((a, b) => (a.circle ?? 0) - (b.circle ?? 0) || a.name.localeCompare(b.name, 'pt-BR'));
}

const CONTENTS_BLOCK = /<section class="t20tk-grimorio-magias">[\s\S]*?<\/section>/g;

/** Descrição do item com a lista das magias. O que o jogador escreveu na descrição fica. */
export function describeContents(description, contents) {
  const circles = [...new Set(contents.map(s => s.circle))];
  const lines = circles.map(c => `<p><strong>${c ? `${c}º círculo` : 'Sem círculo'}:</strong> ${contents.filter(s => s.circle === c).map(s => escapeHtml(s.name)).join(', ')}.</p>`);
  const block = `<section class="t20tk-grimorio-magias">${lines.join('') || '<p>Nenhuma magia escrita.</p>'}</section>`;
  return `${String(description ?? '').replace(CONTENTS_BLOCK, '')}${block}`;
}

/**
 * Valida uma seleção de estudo.
 * @returns {{ok:boolean, errors:string[]}}
 */
export function validateStudy({ selectedIds, known, lastStudyDay, today, isGM = false, grimorio = 'ok' }) {
  const errors = [];
  if (!canStudyWith(grimorio) && !isGM) errors.push(`${GRIMORIO_LOSS_TEXT[grimorio]} Sem ele, o Mago não troca as magias memorizadas.`);
  const limit = memorizationLimit(known.length);
  const knownIds = new Set(known.map(s => s.id));
  if (selectedIds.some(id => !knownIds.has(id))) errors.push('Há magias selecionadas que não estão mais na ficha.');
  if (selectedIds.length > limit) errors.push(`Você conhece ${known.length} magias e pode memorizar ${limit}.`);
  if (lastStudyDay && lastStudyDay === today && !isGM) errors.push('Você já estudou o grimório hoje. O Mago só pode memorizar uma vez por dia.');
  return { ok: errors.length === 0, errors, limit };
}
