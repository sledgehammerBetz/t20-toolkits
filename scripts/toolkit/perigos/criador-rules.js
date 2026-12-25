/**
 * Criador de perigos complexos (Dragão Brasil #207 p. 75–79) — regras puras. Um perigo próprio: ações com perícia e CD,
 * quantos sucessos resolvem, quantas rodadas dura e o que acontece no fim de cada rodada.
 */
const o = Object.freeze;
const int = v => Math.floor(Number(v)) || 0;
export const BOOK = 'Dragão Brasil #207 p. 75';
export const tierOf = nd => (int(nd) >= 17 ? 4 : int(nd) >= 11 ? 3 : int(nd) >= 5 ? 2 : 1);
/** CD base das ações: 20 no iniciante e +5 por patamar. ±5 para as mais fáceis ou difíceis. */
export const baseDC = nd => 15 + 5 * tierOf(nd);
export const COMPLEXITY = o({ 3: 'Baixa: 3 sucessos', 5: 'Média: 5 sucessos', 7: 'Alta: 7 sucessos' });
/** Perda de PM: 2d4 por patamar. */
export const manaLoss = nd => `${2 * tierOf(nd)}d4`;
export const EFFECTS = o({
  sucesso: 'Conta um sucesso (dois se passar por 10)', grupo: 'Conta um sucesso para si e para um aliado', cuidado: 'Conta um sucesso e evita o efeito desta rodada', proteger: 'Protege todos do efeito desta rodada',
  ajudar: 'Próximo teste de todos com +2', nada: 'O mestre decide'
});
export const MODES = o({ cada: 'Cada um por si', grupo: 'O grupo soma junto' });

export function normalizeHazard(raw = {}) {
  const nd = Math.max(0, int(raw.nd));
  const actions = (raw.actions ?? []).map(a => ({ label: String(a?.label ?? '').trim(), skill: String(a?.skill ?? ''), cd: Math.max(1, int(a?.cd) || baseDC(nd)), effect: EFFECTS[a?.effect] ? a.effect : 'sucesso' })).filter(a => a.label && a.skill);
  return {
    name: String(raw.name ?? '').trim() || 'Perigo', nd, goal: String(raw.goal ?? '').trim(), mode: MODES[raw.mode] ? raw.mode : 'cada', need: Math.max(1, int(raw.need) || 5), limit: Math.max(0, int(raw.limit)), actions,
    harm: { damage: String(raw.harm?.damage ?? '').trim(), type: String(raw.harm?.type ?? ''), pm: String(raw.harm?.pm ?? '').trim(), save: ['fort', 'refl', 'vont'].includes(raw.harm?.save) ? raw.harm.save : '', cd: Math.max(1, int(raw.harm?.cd) || baseDC(nd)), cond: String(raw.harm?.cond ?? '') },
    failText: String(raw.failText ?? '').trim()
  };
}
export const hazardProblem = h => (!h.actions.length ? 'O perigo precisa de pelo menos uma ação com nome e perícia.' : !h.actions.some(a => ['sucesso', 'grupo', 'cuidado'].includes(a.effect)) ? 'Nenhuma ação conta sucessos.' : '');

export const startHazard = (raw, parts) => ({ ...normalizeHazard(raw), round: 1, wins: 0, aid: 0, shield: false, parts: parts.map(p => ({ uuid: p.uuid, name: p.name, wins: 0, out: '', acted: false, safe: false })) });
const inside = s => s.parts.filter(p => !p.out);
const finish = (s, lines) => {
  if (s.mode === 'grupo' ? s.wins >= s.need : !inside(s).length) { s.ended = `${s.name}: vencido.`; lines.push('Objetivo cumprido.'); }
  return { state: s, lines };
};
/** Um personagem faz a ação `i`. `ally`: uuid de quem recebe o sucesso extra. */
export function hazardAct(state, { uuid, i, total, ally = '' }) {
  const s = structuredClone(state), p = s.parts.find(x => x.uuid === uuid), a = s.actions[i], lines = [];
  if (!p || p.out) throw new Error('Esse personagem não está mais no perigo.');
  if (p.acted) throw new Error(`${p.name} já agiu nesta rodada.`);
  const value = int(total) + s.aid, ok = value >= a.cd;
  p.acted = true;
  lines.push(`${p.name}, ${a.label}: ${value} contra CD ${a.cd}, ${ok ? 'passou' : 'falhou'}.`);
  if (!ok) return { state: s, lines };
  const win = (x, n) => { if (!x) return; if (s.mode === 'grupo') s.wins += n; else { x.wins += n; if (x.wins >= s.need) { x.out = 'conseguiu'; lines.push(`${x.name} conseguiu.`); } } };
  if (a.effect === 'sucesso') win(p, value >= a.cd + 10 ? 2 : 1);
  if (a.effect === 'grupo') { win(p, 1); win(s.parts.find(x => x.uuid === ally && !x.out && x !== p) ?? (s.mode === 'cada' ? inside(s).filter(x => x !== p).sort((x, y) => x.wins - y.wins)[0] : p), 1); }
  if (a.effect === 'cuidado') { win(p, 1); p.safe = true; }
  if (a.effect === 'proteger') s.shield = true;
  if (a.effect === 'ajudar') s.nextAid = 2;
  return finish(s, lines);
}
/** Fecha a rodada. `hurt`: uuids que sofrem o efeito. */
export function hazardRound(state) {
  const s = structuredClone(state), lines = [], hurt = s.shield ? [] : inside(s).filter(p => !p.safe).map(p => p.uuid);
  if (s.shield) lines.push('Todos protegidos nesta rodada.');
  if (s.limit && s.round >= s.limit) { s.ended = `${s.name}: o tempo acabou.${s.failText ? ` ${s.failText}` : ''}`; }
  s.round += 1; s.shield = false; s.aid = s.nextAid ?? 0; s.nextAid = 0;
  for (const p of s.parts) Object.assign(p, { acted: false, safe: false });
  return { state: s, lines, hurt };
}
