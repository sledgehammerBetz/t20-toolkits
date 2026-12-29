/** Diário da campanha (Figma): sessões, pessoas, lugares e pendências. Funções puras. */
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const list = v => (Array.isArray(v) ? v : []);
const count = v => Math.max(0, Math.floor(Number(v) || 0));

export const RELATIONS = Object.freeze({ aliado: 'Aliança', neutro: 'Neutra', inimigo: 'Inimizade', misterio: 'Mistério' });
export const RELATION_ICON = Object.freeze({ aliado: 'user', neutro: 'user', inimigo: 'skull', misterio: 'eye' });
/** O que o Toolkit anota sozinho. `trip`: "3 de 5". `xp`: ganho por personagem; `coins`: tesouro em TC. */
const normalizeAuto = (a = {}) => ({
  fights: count(a?.fights), buys: count(a?.buys), masses: count(a?.masses), level: count(a?.level), days: count(a?.days), coins: count(a?.coins),
  trip: str(a?.trip, 20), xp: Object.fromEntries(Object.entries(a?.xp ?? {}).map(([k, v]) => [k, count(v)]))
});

export function normalizeDiary(raw) {
  return {
    sessions: list(raw?.sessions).filter(s => s?.id).map((s, i) => ({ id: String(s.id), n: count(s.n) || i + 1, at: Number(s.at) || 0, title: str(s.title, 80), text: str(s.text, 4000), chapter: str(s.chapter, 40), present: list(s.present).map(String), auto: normalizeAuto(s.auto) })).sort((a, b) => a.n - b.n),
    people: list(raw?.people).filter(p => p?.id && str(p.name)).map(p => ({
      id: String(p.id), kind: p.kind === 'lugar' ? 'lugar' : 'pessoa', name: str(p.name, 80), relation: RELATIONS[p.relation] ? p.relation : 'neutro', role: str(p.role, 40), place: str(p.place, 80),
      text: str(p.text, 1000), session: String(p.session ?? ''), hidden: !!p.hidden
    })),
    todo: list(raw?.todo).filter(t => t?.id && str(t.text)).map(t => ({ id: String(t.id), text: str(t.text), done: !!t.done, session: String(t.session ?? ''), person: String(t.person ?? '') }))
  };
}
export const current = d => d.sessions.at(-1) ?? null;
/** O que o usuário pode ver: escondidos, só o mestre. */
export const visiblePeople = (d, gm) => d.people.filter(p => gm || !p.hidden);
/** Pendências à vista: as de alguém escondido somem com a pessoa. */
export const visibleTodo = (d, gm) => (gm ? d.todo : d.todo.filter(t => !d.people.find(p => p.id === t.person)?.hidden));

/** Sessões da mais nova para a mais antiga, juntas por capítulo seguido: [{ chapter, sessions }]. */
export function chapters(d) {
  const out = [];
  for (const s of [...d.sessions].reverse()) {
    if (out.length && out.at(-1).chapter === s.chapter) out.at(-1).sessions.push(s); else out.push({ chapter: s.chapter, sessions: [s] });
  }
  return out;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** Etiquetas da sessão: [{ icon, text }]. `money(tc)` escreve o tesouro. */
export function sessionTags(d, s, { gm = false, money = tc => `${tc} TC` } = {}) {
  const a = s.auto, met = visiblePeople(d, gm).filter(p => p.session === s.id), open = visibleTodo(d, gm).some(t => !t.done && t.session === s.id);
  return [
    a.trip ? { icon: 'map', text: `Viagem ${a.trip}` } : null, a.days ? { icon: 'moon', text: plural(a.days, 'dia', 'dias') } : null, a.fights ? { icon: 'swords', text: plural(a.fights, 'combate', 'combates') } : null,
    a.level ? { icon: 'crown', text: `Nível ${a.level}` } : null, a.coins ? { icon: 'coins', text: money(a.coins) } : null, a.buys ? { icon: 'store', text: plural(a.buys, 'compra', 'compras') } : null,
    a.masses ? { icon: 'star', text: plural(a.masses, 'missa', 'missas') } : null,
    met.filter(p => p.kind === 'pessoa').length ? { icon: 'users', text: plural(met.filter(p => p.kind === 'pessoa').length, 'pessoa nova', 'pessoas novas') } : null,
    ...met.filter(p => p.kind === 'lugar').slice(0, 2).map(p => ({ icon: 'home', text: p.name })), open ? { icon: 'clock', text: 'Pendente' } : null
  ].filter(Boolean);
}
export const xpOf = s => Math.max(0, ...Object.values(s.auto.xp));
/** Em quantas sessões o nome aparece no título ou no resumo, contando a em que foi conhecida. */
const fold = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const appearsIn = (d, p) => d.sessions.filter(s => s.id === p.session || fold(`${s.title} ${s.text}`).includes(fold(p.name))).length;

/** Soma o que aconteceu na sessão em andamento. `add`: { fights: 1 }, { xp: { id: 100 } }, { trip: '3 de 5' }, { level: 5 }. */
export function addAuto(d, add = {}) {
  const s = current(d);
  if (!s) return d;
  const a = { ...s.auto, xp: { ...s.auto.xp } };
  for (const [k, v] of Object.entries(add)) {
    if (k === 'trip') a.trip = str(v, 20);
    else if (k === 'level') a.level = Math.max(a.level, count(v));
    else if (k === 'xp') for (const [id, n] of Object.entries(v ?? {})) a.xp[id] = (a.xp[id] ?? 0) + count(n);
    else if (k in a) a[k] += count(v);
  }
  return { ...d, sessions: d.sessions.map(x => (x === s ? { ...s, auto: a } : x)) };
}

const put = (rows, row) => (rows.some(r => r.id === row.id) ? rows.map(r => (r.id === row.id ? { ...r, ...row } : r)) : [...rows, row]);
/** Muda o diário. `gm`: só o mestre começa sessão, esconde e apaga pessoas e sessões. */
export function applyOp(prev, op, { gm = false, id = '', now = 0 } = {}) {
  const d = normalizeDiary(prev), need = ok => { if (!ok) throw new Error('Só o mestre faz isso.'); };
  const p = op?.data ?? {};
  switch (op?.type) {
    case 'start': {
      need(gm);
      const last = current(d);
      return normalizeDiary({ ...d, sessions: [...d.sessions, { id, n: (last?.n ?? 0) + 1, at: now, title: p.title, chapter: str(p.chapter) || last?.chapter || '', present: p.present }] });
    }
    case 'session': {
      const s = d.sessions.find(x => x.id === p.id);
      if (!s) throw new Error('Sessão não encontrada.');
      const allowed = gm ? ['title', 'text', 'chapter', 'present', 'at'] : ['title', 'text'];
      return normalizeDiary({ ...d, sessions: put(d.sessions, { id: s.id, ...Object.fromEntries(allowed.filter(k => k in p).map(k => [k, p[k]])) }) });
    }
    case 'dropSession': need(gm); return { ...d, sessions: d.sessions.filter(s => s.id !== p.id) };
    case 'person': {
      const old = d.people.find(x => x.id === p.id);
      if (old?.hidden) need(gm);
      if (!str(p.name)) throw new Error('Escreva um nome.');
      return normalizeDiary({ ...d, people: put(d.people, { ...(old ?? { id, session: current(d)?.id ?? '' }), ...p, id: old?.id ?? id, hidden: gm ? !!p.hidden : false }) });
    }
    case 'dropPerson': need(gm); return { ...d, people: d.people.filter(x => x.id !== p.id), todo: d.todo.map(t => (t.person === p.id ? { ...t, person: '' } : t)) };
    case 'todo': if (!str(p.text)) throw new Error('Escreva a pendência.'); return normalizeDiary({ ...d, todo: [...d.todo, { id, text: p.text, session: p.session ?? current(d)?.id ?? '', person: p.person ?? '' }] });
    case 'check': return { ...d, todo: d.todo.map(t => (t.id === p.id ? { ...t, done: !!p.done } : t)) };
    case 'dropTodo': return { ...d, todo: d.todo.filter(t => t.id !== p.id) };
    case 'auto': return addAuto(d, p);
    default: throw new Error('Mudança desconhecida no diário.');
  }
}
