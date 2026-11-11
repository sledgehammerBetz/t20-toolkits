/**
 * Laços entre personagens (inspirados nos vínculos do Fabula Ultima). Só narrativos: não dão bônus em testes
 * (decidido com o usuário em 31/10/2026).
 *
 * Cada personagem guarda os próprios laços em `flags.t20-toolkit.lacos`:
 *   [{ to: actorId, feelings: { respeito, confianca, afeto }, note }]
 * Cada eixo tem um lado positivo, um negativo ou nada ('' ). Um laço sem sentimento e sem nota não é guardado.
 * Funções puras: dados, tom do laço e o desenho do gráfico de rede.
 */

export const AXES = Object.freeze([
  Object.freeze({ id: 'respeito', pos: 'Admiração', neg: 'Inferioridade' }),
  Object.freeze({ id: 'confianca', pos: 'Lealdade', neg: 'Desconfiança' }),
  Object.freeze({ id: 'afeto', pos: 'Afeto', neg: 'Ódio' })
]);
const AXIS_IDS = AXES.map(a => a.id);
const SIDES = ['pos', 'neg'];

/** Laço válido ou null. */
export function normalizeBond(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.to !== 'string' || !raw.to) return null;
  const feelings = {};
  for (const id of AXIS_IDS) {
    const v = raw.feelings?.[id];
    if (SIDES.includes(v)) feelings[id] = v;
  }
  const note = String(raw.note ?? '').trim().slice(0, 300);
  if (!Object.keys(feelings).length && !note) return null;
  return { to: raw.to, feelings, note };
}

/** Lista de laços sem repetição de destino (vale o último) e sem laço consigo mesmo. */
export function normalizeBonds(list, selfId = null) {
  const out = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const b = normalizeBond(raw);
    if (b && b.to !== selfId) out.set(b.to, b);
  }
  return [...out.values()];
}

/** Troca (ou apaga) o laço com `to`. */
export function setBond(list, to, patch, selfId = null) {
  const current = normalizeBonds(list, selfId);
  const old = current.find(b => b.to === to) ?? { to, feelings: {}, note: '' };
  const next = { to, feelings: { ...old.feelings, ...(patch.feelings ?? {}) }, note: patch.note ?? old.note };
  for (const id of AXIS_IDS) if (!SIDES.includes(next.feelings[id])) delete next.feelings[id];
  return normalizeBonds([...current.filter(b => b.to !== to), next], selfId);
}

/** Nomes dos sentimentos do laço: ["Admiração", "Ódio"]. */
export const feelingLabels = bond => AXES.filter(a => bond?.feelings?.[a.id]).map(a => a[bond.feelings[a.id]]);

/** Tom do laço para a cor: 'pos' | 'neg' | 'mix' | 'none'. */
export function bondTone(bond) {
  const v = Object.values(bond?.feelings ?? {});
  if (!v.length) return 'none';
  if (v.every(x => x === 'pos')) return 'pos';
  if (v.every(x => x === 'neg')) return 'neg';
  return 'mix';
}

/**
 * Gráfico de rede: membros num círculo e uma seta para cada laço.
 * `members`: [{ id, name, img, bonds }]. Devolve { size, r, nodes: [{ id, name, img, x, y }], edges: [{ from, to, x1, y1, x2, y2, tone, labels, note, mutual }] }.
 */
export function bondGraph(members, { size = 420, nodeR = 32, extras = [], extraR = 18 } = {}) {
  const n = members.length;
  const c = size / 2;
  // Com aliados (NPCs e facções), os membros vão para um anel interno e os aliados para o de fora.
  const outer = c - extraR - 26;
  const ring = n <= 1 ? 0 : extras.length ? Math.round(outer * 0.58) : c - nodeR - 14;
  const nodes = members.map((m, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
    return { id: m.id, name: m.name, img: m.img, r: nodeR, x: Math.round(c + ring * Math.cos(a)), y: Math.round(c + ring * Math.sin(a)) };
  });
  extras.forEach((m, i) => {
    const a = -Math.PI / 2 + Math.PI / Math.max(2, extras.length) + (2 * Math.PI * i) / extras.length;
    nodes.push({ id: m.id, name: m.name, img: m.img, r: extraR, extra: true, x: Math.round(c + outer * Math.cos(a)), y: Math.round(c + outer * Math.sin(a)) });
  });
  const at = new Map(nodes.map(p => [p.id, p]));
  const has = (from, to) => members.find(m => m.id === from)?.bonds?.some(b => b.to === to);
  const edges = [];
  for (const m of members) {
    for (const b of m.bonds ?? []) {
      const p = at.get(m.id), q = at.get(b.to);
      if (!p || !q) continue;
      const dx = q.x - p.x, dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const mutual = !!has(b.to, m.id);
      // Laços nos dois sentidos ficam lado a lado, um pouco afastados do centro da linha.
      const off = mutual ? 6 : 0;
      const ox = -uy * off, oy = ux * off;
      edges.push({
        from: m.id, to: b.to, tone: bondTone(b), labels: feelingLabels(b), note: b.note, mutual,
        feelings: { ...b.feelings },
        x1: Math.round(p.x + ux * (p.r + 2) + ox), y1: Math.round(p.y + uy * (p.r + 2) + oy),
        x2: Math.round(q.x - ux * (q.r + 8) + ox), y2: Math.round(q.y - uy * (q.r + 8) + oy)
      });
    }
  }
  return { size, r: nodeR, nodes, edges };
}
