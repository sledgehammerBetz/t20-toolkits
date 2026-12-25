/**
 * Ataques e dano por alvo (Fase 1 do roadmap de automações) — regras puras, sem Foundry: testáveis em Node.
 * Os ganchos que usam estas regras estão em ataques-actions.js.
 *
 * - Acerto: o ataque acerta quando o total iguala ou passa a Defesa do alvo (JdA, Capítulo 5: Combate).
 *   O d20 na margem de ameaça do item é crítico quando o ataque acerta; o sistema já rola o dano multiplicado.
 * - Dano estimado: refaz a conta de Actor#applyDamageV2 do sistema 1.5.015 (RD geral, RD por tipo, imunidade,
 *   vulnerabilidade ×1,5, dano por dado, RD ignorada pela rolagem) só para mostrar no cartão. Quem aplica é o sistema.
 * - Queda: com 0 PV ou menos o personagem fica inconsciente e sangrando. Estabiliza quando passa no teste de
 *   Constituição do Sangrando (CD 15), quando alguém passa em Cura (CD 15) ou com qualquer cura de 1 PV ou mais; se
 *   perder mais PV, volta a sangrar. Chegar ao mínimo de PV do sistema (−metade dos PV máximos, `attributes.pv.min`)
 *   é a morte. NPCs seguem a opção da mesa.
 */

/** Ganchos desta fase (todos com o prefixo `t20Toolkit.`). */
export const ATTACK_EVENTS = Object.freeze({
  attackResolved: 'Um cartão de ataque ganhou o resultado por alvo (todos os clientes). writer = autor da mensagem.',
  damageApplied: 'O dano (ou a cura) de um cartão foi aplicado num alvo (cliente do mestre que aplicou). writer = true.',
  downed: 'Um personagem caiu a 0 PV ou menos, morreu, voltou a ter PV, estabilizou com cura ou voltou a sangrar (cliente que mudou os PV). state: caido|morto|recuperou|estabilizou|sangrando. writer = true.'
});

/** Multiplicadores dos botões do cartão (os mesmos do sistema: dano, dobro, metade, cura). */
export const MULTIPLIERS = Object.freeze([
  Object.freeze({ mult: 1, label: 'Dano', title: 'Aplicar o dano' }),
  Object.freeze({ mult: 0.5, label: '½', title: 'Aplicar metade do dano' }),
  Object.freeze({ mult: 2, label: '2×', title: 'Aplicar o dano em dobro' }),
  Object.freeze({ mult: -1, label: 'Cura', title: 'Aplicar como cura' })
]);

const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
const finite = v => Number.isFinite(num(v));

/** Texto do multiplicador ("inteiro", "metade", "dobro", "cura"). */
export function multLabel(mult) {
  const m = Number(mult);
  if (m === 1) return 'inteiro';
  if (m === 0.5) return 'metade';
  if (m === 2) return 'dobro';
  if (m < 0) return 'cura';
  return `×${m}`;
}

/**
 * Resultado do ataque contra uma Defesa.
 * @param {{ total, natural, critical, fumble }} attack  leitura do d20 (core/events-rules.js d20Info + total)
 * @param {number} defesa
 * @returns {{ hit: boolean|null, critical: boolean, threat: boolean, fumble: boolean, margin: number|null }}
 *   hit null quando falta o total ou a Defesa.
 */
export function hitVerdict(attack, defesa) {
  const total = num(attack?.total), d = num(defesa);
  const threat = !!attack?.critical;
  const fumble = !!attack?.fumble;
  if (!Number.isFinite(total) || !Number.isFinite(d)) return { hit: null, critical: false, threat, fumble, margin: null };
  const hit = total >= d;
  return { hit, critical: hit && threat, threat, fumble, margin: total - d };
}

/** Texto curto do resultado ("acertou", "crítico", "errou"). */
export function verdictText(v) {
  if (!v || v.hit === null) return 'sem Defesa';
  if (v.falha) return 'errou pela chance de falha';
  if (v.critical) return v.anulado ? 'crítico sem dano adicional' : 'crítico';
  return v.hit ? 'acertou' : 'errou';
}

/** Estado visual do resultado (para data-state). */
export const verdictState = v => (!v || v.hit === null ? 'done' : v.critical ? 'crit' : v.hit ? 'pass' : 'fail');

/* ---------- dano ---------- */

/** Tipos que o sistema trata como cura ou ganho (não sofrem RD). */
export const HEAL_TYPES = Object.freeze(['curapv', 'curatpv', 'curapm', 'curatpm']);

/**
 * Parcelas de uma rolagem de dano, agrupadas pelo tipo (flavor do termo), como o applyDamageV2 do sistema.
 * `terms`: termos de Roll (ou JSON) — { operator?, total, options: { flavor }, faces, number }.
 * Termos sem tipo herdam o tipo do primeiro termo e, sem ele, `fallback` ("dano": RD geral).
 * @returns {{ [tipo]: { value, porDado } }}
 */
export function damageParts(terms = [], fallback = 'dano') {
  const out = {};
  const firstFlavor = terms?.[0]?.options?.flavor ?? terms?.[0]?.flavor;
  let last = '+';
  for (const t of terms ?? []) {
    if (t?.operator) { last = t.operator; continue; }
    const total = Number(t?.total);
    if (!Number.isFinite(total)) continue;
    const flavor = t?.options?.flavor ?? t?.flavor ?? firstFlavor ?? fallback;
    out[flavor] ??= { value: 0, porDado: 0 };
    out[flavor].value += last === '+' ? total : -total;
    if (t?.faces) out[flavor].porDado += Number(t.number) || 0;
  }
  return out;
}

/** A rolagem é só de cura ou ganho de PV/PM? */
export const isHealing = parts => {
  const keys = Object.keys(parts ?? {});
  return keys.length > 0 && keys.every(k => HEAL_TYPES.includes(k));
};

/**
 * Estimativa do que o applyDamageV2 do sistema faria com estas parcelas (só para mostrar; não grava nada).
 * @param {object} parts         saída de damageParts (pode juntar várias rolagens com mergeParts)
 * @param {number} mult          multiplicador (negativo = cura)
 * @param {object} resistencias  actor.system.tracos.resistencias ({ dano: { value }, fogo: { value, imunidade, vulnerabilidade, danoPorDado, excecao } })
 * @param {number} [rdIgnorada]  roll.options.rd (RD que a rolagem ignora)
 * @returns {{ damage, loss, heal, rd, immune: string[], vulnerable: string[], raw }}
 *   damage: PV perdidos por dano depois da RD; loss: perda de PV (sem RD); heal: PV curados; raw: dano antes da RD.
 */
export function estimateDamage(parts = {}, mult = 1, resistencias = {}, rdIgnorada = 0) {
  const rds = {};
  for (const [k, v] of Object.entries(resistencias ?? {})) rds[k] = { ...(v ?? {}), value: Number(v?.value) || 0 };
  const rdsEx = Object.entries(rds).filter(([, v]) => v.excecao).map(([, v]) => Number(v.excecao) || 0);
  const exKeys = new Set(Object.entries(rds).filter(([, v]) => v.excecao).map(([k]) => k));
  const m = Number(mult) || 0;
  const res = { damage: 0, loss: 0, heal: 0, rd: 0, immune: [], vulnerable: [], raw: 0 };
  let ignore = Math.abs(Number(rdIgnorada) || 0);
  const ignoreFor = key => {
    if (!ignore || !rds[key]) return;
    const rd = rds[key].value;
    rds[key].value = Math.max(rd - ignore, 0);
    ignore = Math.max(ignore - rd, 0);
  };
  const p = { ...parts };
  for (const k of HEAL_TYPES) {
    if (!p[k]) continue;
    if (k === 'curapv') res.heal += p[k].value * Math.abs(m || 1);
    delete p[k];
  }
  if (p.perda) {
    if (m > 0) res.loss += p.perda.value * m;
    else res.heal += p.perda.value;
    delete p.perda;
  }
  ignoreFor('dano');
  let total = 0;
  const general = rds.dano?.value || 0;
  if (general && m > 0) { total -= general; res.rd += general; }
  for (const [type, dmg] of Object.entries(p)) {
    let value = dmg.value;
    let rd = 0;
    if (type !== 'dano') { ignoreFor(type); rd = Number(rds[type]?.value ?? 0); }
    if (rdsEx.length && !exKeys.has(type)) rd += rdsEx[0];
    if (m > 0) {
      if (rds[type]?.imunidade) { value = 0; res.immune.push(type); }
      else if (rds[type]?.vulnerabilidade) { value = Math.floor(value * 1.5); res.vulnerable.push(type); }
      else if (rds[type]?.danoPorDado) value += dmg.porDado;
      res.raw += Math.max(dmg.value * m, 0);
      const after = Math.max(value * m - rd, 0);
      res.rd += Math.min(rd, Math.max(value * m, 0));
      total += after;
    } else res.heal += value;
  }
  res.damage = Math.max(Math.floor(total), 0);
  res.loss = Math.floor(res.loss);
  res.heal = Math.floor(res.heal);
  return res;
}

/** Junta as parcelas de várias rolagens de dano do mesmo cartão. */
export function mergeParts(list = []) {
  const out = {};
  for (const parts of list) {
    for (const [k, v] of Object.entries(parts ?? {})) {
      out[k] ??= { value: 0, porDado: 0 };
      out[k].value += Number(v.value) || 0;
      out[k].porDado += Number(v.porDado) || 0;
    }
  }
  return out;
}

/** Texto curto da estimativa: "−7 PV (RD 5)", "+8 PV", "imune". */
export function estimateText(e) {
  if (!e) return '';
  if (e.missed) return 'errou';
  if (e.heal > 0 && !e.damage && !e.loss) return `+${e.heal} PV`;
  const lost = (e.damage || 0) + (e.loss || 0);
  if (!lost && e.immune.length) return 'imune';
  const notes = [];
  if (e.rd > 0) notes.push(`RD ${e.rd}`);
  if (e.immune.length) notes.push(`imune a ${e.immune.join(', ')}`);
  if (e.vulnerable.length) notes.push(`vulnerável a ${e.vulnerable.join(', ')}`);
  return `−${lost} PV${notes.length ? ` (${notes.join(', ')})` : ''}`;
}

/* ---------- cartão ---------- */

/**
 * Dados do cartão de ataque gravados na mensagem por quem rolou (`flags.t20-toolkit.ataque`).
 * Os totais não ficam aqui: são lidos das rolagens da mensagem (a Mesa pode rerolar).
 */
export function normalizeAttackCard(raw = {}) {
  const targets = (Array.isArray(raw.targets) ? raw.targets : []).filter(t => t && t.id).map(t => ({
    id: String(t.id), uuid: String(t.uuid ?? ''), name: String(t.name ?? ''), actor: String(t.actor ?? ''),
    player: !!t.player, defesa: finite(t.defesa) ? Number(t.defesa) : null, ...(t.ajuste ? { ajuste: String(t.ajuste) } : {})
  }));
  const applied = {};
  for (const [id, a] of Object.entries(raw.applied ?? {})) {
    if (!a || !Number.isFinite(Number(a.mult))) continue;
    applied[id] = { mult: Number(a.mult), by: a.by ? String(a.by) : '', lost: finite(a.lost) ? Number(a.lost) : null, ...(a.notes?.length ? { notes: a.notes.map(String) } : {}) };
  }
  const chances = {};
  for (const [id, c] of Object.entries(raw.chances ?? {})) if (c && targets.some(t => t.id === id)) chances[id] = { falhas: c.falhas ?? [], falhou: !!c.falhou, fort: c.fort ?? null };
  return { targets, applied, save: !!raw.save, ...(Object.keys(chances).length ? { chances } : {}) };
}

/** Marca o alvo como aplicado. */
export function withApplied(card, targetId, entry) {
  const c = normalizeAttackCard(card);
  if (!c.targets.some(t => t.id === targetId)) throw new Error('Alvo fora do cartão.');
  return normalizeAttackCard({ ...c, applied: { ...c.applied, [targetId]: entry } });
}

/**
 * Linhas por alvo: resultado do ataque (quando há ataque) e se já foi aplicado.
 * `attack`: { total, natural, critical, fumble } ou null (item sem ataque: dano direto, cura).
 */
export function targetRows(card, attack = null) {
  const c = normalizeAttackCard(card);
  return c.targets.map(t => {
    const chance = c.chances?.[t.id] ?? null;
    let verdict = attack ? hitVerdict(attack, t.defesa) : null;
    // Chance de falha (camuflagem, matéria vermelha): o ataque que acertaria erra.
    if (verdict && verdict.hit !== false && chance?.falhou) verdict = { ...verdict, hit: false, critical: false, falha: true };
    if (verdict?.critical && chance?.fort?.ok) verdict = { ...verdict, anulado: true };
    return { ...t, verdict, applied: c.applied[t.id] ?? null, chance };
  });
}

/** Quem recebe o "Aplicar em todos": com ataque, quem foi acertado; sem ataque, todos. Pula os já aplicados. */
export function pendingHits(card, attack = null) {
  return targetRows(card, attack).filter(r => !r.applied && (attack ? r.verdict?.hit === true : !r.chance?.falhou)).map(r => r.id);
}

/** Contagem para a linha de resumo. */
export function summarizeAttack(card, attack = null) {
  const rows = targetRows(card, attack);
  const hits = rows.filter(r => r.verdict?.hit === true).length;
  const misses = rows.filter(r => r.verdict?.hit === false).length;
  return { total: rows.length, hits, misses, crits: rows.filter(r => r.verdict?.critical).length, applied: rows.filter(r => r.applied).length };
}

/* ---------- queda a 0 PV ---------- */

/** O que fazer com um NPC que cai: "morto" (padrão de muitas mesas), "personagem" (mesma regra) ou "nada". */
export const NPC_DOWN_MODES = Object.freeze({ morto: 'Morre a 0 PV', personagem: 'Mesma regra dos personagens', nada: 'Nada' });

/**
 * Mudança de estado ao mudar os PV.
 * - caido: chegou a 0 PV ou menos → inconsciente e sangrando.
 * - morto: chegou ao mínimo de PV do sistema (NPC com a opção "morto": a 0 PV).
 * - recuperou: voltou a ter mais de 0 PV → tira inconsciente e sangrando.
 * - estabilizou: ainda com 0 PV ou menos, recebeu cura de 1 PV ou mais → tira o sangrando (continua inconsciente).
 * - sangrando: estável com 0 PV ou menos, perdeu mais PV → volta a sangrar.
 * - desmaiou: 0 PV ou menos só por causa de dano não letal → inconsciente, sem sangrar nem morrer (JdA p. 236).
 * @param {{ before, after, min, npc, npcMode, softBefore, softAfter }} s  PV antes e depois, mínimo de PV do sistema
 *   (negativo), é NPC?, e quanto dos PV perdidos foi não letal antes e depois
 * @returns {null | { state: 'caido'|'desmaiou'|'morto'|'recuperou'|'estabilizou'|'sangrando', add: string[], remove: string[] }}
 */
export function downTransition({ before, after, min = null, npc = false, npcMode = 'morto', softBefore = 0, softAfter = 0 } = {}) {
  const pvB = Number(before), pvA = Number(after);
  // Sangrar e morrer contam só o dano letal; ficar inconsciente conta tudo.
  const b = pvB + (Number(softBefore) || 0), a = pvA + (Number(softAfter) || 0);
  if (!Number.isFinite(b) || !Number.isFinite(a) || (a === b && pvA === pvB)) return null;
  const mode = npc ? npcMode : 'personagem';
  if (mode === 'nada') return null;
  const deathAt = mode === 'morto' ? 0 : (finite(min) && Number(min) < 0 ? Number(min) : null);
  if (pvA > 0 && pvB <= 0) return { state: 'recuperou', add: [], remove: ['sangrando', 'inconsciente'] };
  if (pvA <= 0 && a > 0) return pvB > 0 ? { state: 'desmaiou', add: ['inconsciente'], remove: [] } : b <= 0 ? { state: 'estabilizou', add: [], remove: ['sangrando'] } : null;
  if (deathAt !== null && a <= deathAt) return b > deathAt ? { state: 'morto', add: ['morto'], remove: ['sangrando'] } : null;
  if (mode === 'personagem' && a <= 0 && b > 0) return { state: 'caido', add: ['inconsciente', 'sangrando'], remove: [] };
  if (mode === 'personagem' && a <= 0 && b <= 0 && a !== b && (deathAt === null || b > deathAt)) {
    return a > b ? { state: 'estabilizou', add: [], remove: ['sangrando'] } : { state: 'sangrando', add: ['sangrando'], remove: [] };
  }
  return null;
}
