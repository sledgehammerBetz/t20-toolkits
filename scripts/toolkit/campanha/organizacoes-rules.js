/**
 * Organizações (Dragão Brasil #216 p. 80–92 e #217 p. 55–62, em teste) — regras puras: fundação, influência, tamanho,
 * manutenção, agentes e ações entre aventuras.
 */
const o = Object.freeze;
const int = v => Math.floor(Number(v)) || 0;
export const BOOK = 'Dragão Brasil #216 p. 80';

/** `test`: perícia de fundação e das ações; `skills`: onde o líder pode pôr o +1. */
export const SCOPES = o({
  arcana: o({ label: 'Arcana', test: 'mist', skills: o(['mist']) }), aristocratica: o({ label: 'Aristocrática', test: 'nobr', skills: o(['dipl', 'nobr']) }),
  aventuresca: o({ label: 'Aventuresca', test: 'sobr', skills: o(['fort', 'refl', 'vont']) }), cavaleiresca: o({ label: 'Cavaleiresca', test: 'guer', skills: o(['dipl', 'guer']) }),
  criminosa: o({ label: 'Criminosa', test: 'ladi', skills: o(['furt', 'ladi']) }), profissional: o({ label: 'Profissional', test: 'ofic', skills: o(['alfa', 'alqu', 'arme', 'arte', 'cozi', 'enge']) }),
  religiosa: o({ label: 'Religiosa', test: 'reli', skills: o(['reli']) })
});
export const INFLUENCE = o([o(['Local', 0]), o(['Territorial', 1]), o(['Nacional', 2]), o(['Regional', 4]), o(['Global', Infinity])]);
export const FOUND = o({ one: o({ cost: 1000, dc: 20 }), group: o({ cost: 3000, dc: 25 }) });
export const maxAgents = size => 3 * (Math.min(7, Math.max(1, int(size))) - 1);

const G = (id, label, cost, text, extra = {}) => o({ id, label, cost, text, ...extra });
/** `size`, `scope`, `needs`: pré-requisitos. `per`: 'sessao' ou 'aventura'; `one`: só um membro por vez; `passive`: efeito fixo. */
export const AGENTS = o([
  G('arautos', 'Arautos', 750, '+1 em Diplomacia com quem aprecia a organização; +2 com outros membros.'),
  G('armeiros', 'Armeiros', 1000, 'Emprestam um item por membro, até o dinheiro inicial do nível ou T$ 2.000. Devolver no fim da aventura ou pagar.', { per: 'aventura' }),
  G('artesaos', 'Artesãos', 750, 'No início da aventura, uma melhoria temporária num item, até o fim dela.', { per: 'aventura' }),
  G('assassinos', 'Assassinos', 1500, 'Uma encomenda contra alvo três ND abaixo do seu nível. Resposta em 1d4 dias.', { per: 'sessao', scope: 'criminosa', needs: 'bandoleiros' }),
  G('assistentes', 'Assistentes', 300, 'Parceiro ajudante, iniciante a mestre conforme quantas vezes foram arregimentados.', { per: 'aventura', stack: 3 }),
  G('auxiliares', 'Auxiliares', 750, '+1 no Ofício do escopo e nada de penalidade por falta de instrumento.', { scope: 'profissional', passive: true }),
  G('bandoleiros', 'Bandoleiros', 1000, 'Ao falhar em Enganação, Furtividade ou Ladinagem, faz o teste de novo.', { per: 'sessao' }),
  G('burocratas', 'Burocratas', 1000, 'Uma audiência com o líder local.', { per: 'aventura' }),
  G('caravaneiros', 'Caravaneiros', 500, 'Transporte terrestre ou marinho e comida de graça entre assentamentos.', { size: 5 }),
  G('cavalaricos', 'Cavalariços', 750, 'Parceiro cavalo de guerra iniciante. Perdeu: paga outro e fica uma aventura sem.'),
  G('conjuradores', 'Conjuradores', 2500, 'Lança a magia de 1º círculo escolhida: Misticismo ou Religião CD 20 + PM.', { per: 'cena', scope: ['arcana', 'religiosa'] }),
  G('contrabandistas', 'Contrabandistas', 500, 'Compra itens de comércio proibido pelo preço normal, sem testes.'),
  G('espioes', 'Espiões', 1000, '+5 num teste de Enganação, Investigação, Jogatina, Ladinagem ou Nobreza, ou +2 em todos de um teste estendido.', { per: 'sessao' }),
  G('estrategistas', 'Estrategistas', 1500, 'Sucesso automático em um teste de Guerra para analisar terreno ou tática.', { per: 'aventura' }),
  G('gerentes', 'Gerentes', 1000, 'Empréstimo até o dinheiro inicial do nível, a devolver no fim da aventura.', { per: 'aventura' }),
  G('medicos', 'Médicos', 1750, 'O excedente de uma cura vira PV temporários.', { per: 'aventura', size: 3 }),
  G('mensageiros', 'Mensageiros', 1250, 'Uma perícia de Carisma escolhida vale no lugar das outras de Carisma.'),
  G('mercadores', 'Mercadores', 1500, 'A manutenção conta um tamanho a menos.'),
  G('negociantes', 'Negociantes', 750, 'Membros vendem itens 10% mais caro, não cumulativo com barganha.'),
  G('patronos', 'Patronos', 1250, 'Recursos para um trabalho e +2 num teste dele; 25% do que render volta ao patrono.', { per: 'aventura', scope: 'profissional' }),
  G('pesquisadores', 'Pesquisadores', 1500, 'Sucesso automático para identificar uma criatura ou item mágico.', { per: 'sessao', scope: ['arcana', 'religiosa'] }),
  G('reforcos', 'Reforços', 1000, 'Cinco capangas iniciantes num combate: deslocamento 9 m, Defesa 16, dano 1d6+1 de corte cada.', { per: 'sessao', one: true }),
  G('socorristas', 'Socorristas', 1750, 'Resgatam quem foi preso, caiu ou morreu. Caídos acordam em 1d6 dias com 1 PV.', { per: 'aventura', one: true }),
  G('taverneiros', 'Taverneiros', 1250, 'Descanso um passo melhor e refeições comuns de graça na área de influência.', { size: 3 })
]);
export const agentOf = id => AGENTS.find(a => a.id === id) ?? null;

export function normalizeOrg(raw = {}) {
  const scopes = (raw.scopes ?? []).filter(s => SCOPES[s?.id]).map(s => ({ id: s.id, skill: SCOPES[s.id].skills.includes(s.skill) ? s.skill : SCOPES[s.id].skills[0] }));
  const size = Math.min(7, Math.max(1, int(raw.size) || 1));
  return {
    id: String(raw.id ?? ''), name: String(raw.name ?? '').trim() || 'Organização', leaders: [...new Set(raw.leaders ?? [])], members: [...new Set([...(raw.leaders ?? []), ...(raw.members ?? [])])],
    scopes: scopes.length ? scopes : [{ id: 'aventuresca', skill: 'fort' }], influence: Math.min(4, Math.max(0, int(raw.influence))), size,
    agents: (raw.agents ?? []).filter(a => agentOf(a?.id)).map(a => ({ id: a.id, level: Math.max(1, int(a.level) || 1), note: String(a.note ?? '') })),
    active: raw.active !== false, owes: !!raw.owes, done: (raw.done ?? []).map(String), uses: { ...(raw.uses ?? {}) }, motto: String(raw.motto ?? '')
  };
}
export const hasAgent = (org, id) => org.agents.some(a => a.id === id);
export const agentCount = org => org.agents.reduce((n, a) => n + a.level, 0);
/** Manutenção de uma aventura: T$ 900 + 300 por tamanho além do primeiro. */
export const upkeep = org => 900 + 300 * (Math.max(1, org.size - (hasAgent(org, 'mercadores') ? 1 : 0)) - 1);
/** Início da aventura. `paid`: pagou o que devia. Quem não paga perde os benefícios e deve o dobro na próxima. */
export const dueNow = org => upkeep(org) * (org.owes ? 2 : 1);
export const newAdventure = (org, paid) => ({ ...org, active: !!paid, owes: !paid, uses: {}, done: [] });

export function agentProblem(org, id) {
  const a = agentOf(id), now = org.agents.find(x => x.id === id);
  if (!a) return 'Agente desconhecido.';
  if (now && now.level >= (a.stack ?? 1)) return `${a.label}: já arregimentados.`;
  if (agentCount(org) >= maxAgents(org.size)) return `O tamanho ${org.size} comporta ${maxAgents(org.size)} agentes.`;
  if (a.size && org.size < a.size) return `${a.label}: precisa de tamanho ${a.size}.`;
  if (a.scope && !org.scopes.some(s => [].concat(a.scope).includes(s.id))) return `${a.label}: precisa ser organização ${[].concat(a.scope).map(s => SCOPES[s].label.toLowerCase()).join(' ou ')}.`;
  if (a.needs && !hasAgent(org, a.needs)) return `${a.label}: precisa antes de ${agentOf(a.needs).label}.`;
  return '';
}
/** CD, custo em T$ e perícias de uma ação. `x`: agente, no arregimentar. */
export function orgAction(org, action, x = '') {
  const test = SCOPES[org.scopes[0].id].test;
  if (action === 'arregimentar') return { skills: [test], dc: 20 + maxAgents(org.size), cost: agentOf(x)?.cost ?? 0, problem: agentProblem(org, x) };
  const used = org.done.includes(action) ? 'Essa ação já foi feita neste intervalo entre aventuras.' : '';
  if (action === 'convocar') return { skills: [test], dc: 20 + 2 * (org.size + 1), cost: 1000 * (org.size + 1), problem: used || (org.size >= 7 ? 'Já está no maior tamanho.' : '') };
  if (action === 'expandir') return { skills: ['dipl', 'enga'], dc: 20 + org.size, cost: 2 * upkeep(org), problem: used || (org.influence >= 4 ? 'A influência já é global.' : '') };
  if (action === 'mudar') return { skills: ['dipl', 'enga'], dc: 20 + org.size, cost: 0, problem: org.done.includes('expandir') ? 'Já expandiu ou mudou a sede neste intervalo.' : '' };
  if (action === 'reformar') return { skills: [test], dc: 20 + agentCount(org), cost: (org.leaders.length > 1 ? FOUND.group.cost : FOUND.one.cost) / 2, problem: used || (org.scopes.some(s => s.id === x) ? 'A organização já tem esse escopo.' : '') };
  throw new Error(`Ação desconhecida: ${action}.`);
}
export function applyOrg(org, action, x = '', extra = {}) {
  const n = structuredClone(org);
  if (action === 'arregimentar') { const a = n.agents.find(y => y.id === x); if (a) a.level += 1; else n.agents.push({ id: x, level: 1, note: String(extra.note ?? '') }); return n; }
  n.done = [...n.done, action === 'mudar' ? 'expandir' : action];
  if (action === 'convocar') n.size += 1;
  if (action === 'expandir') n.influence += 1;
  if (action === 'reformar') n.scopes.push({ id: x, skill: extra.skill ?? SCOPES[x].skills[0] });
  return n;
}
/** Bônus fixos de um personagem: { perícia: +n }. Os benefícios somam entre si (não com bases, domínios e negócios). */
export function orgBonus(org, actorId) {
  const out = {}, add = (k, v) => { out[k] = (out[k] ?? 0) + v; };
  if (!org.active || !org.members.includes(actorId)) return out;
  if (org.leaders.includes(actorId)) for (const s of org.scopes) add(s.skill, 1);
  if (hasAgent(org, 'auxiliares')) for (const s of org.scopes) if (s.id === 'profissional') add(s.skill, 1);
  return out;
}
export const useKey = (id, actorId) => (agentOf(id)?.one ? id : `${id}:${actorId}`);
export const usedAgent = (org, id, actorId) => !!org.uses[useKey(id, actorId)];
/** Sessão nova: libera o que é por sessão. */
export const newSession = org => ({ ...org, uses: Object.fromEntries(Object.entries(org.uses).filter(([k]) => agentOf(k.split(':')[0])?.per === 'aventura')) });

const E = (name, scope, influence, size, agents) => o({ name, scopes: o([o({ id: scope })]), influence, size, agents: o(agents.split(' ').filter(Boolean).map(id => o({ id }))) });
/** Exemplos da DB #217 p. 55–62. */
export const EXAMPLES = o([
  E('Cascos Sangrentos', 'religiosa', 2, 1, ''), E('Ordem da Nova Alvorada', 'arcana', 1, 2, 'cavalaricos conjuradores estrategistas'),
  E('Guilda Ametista', 'aventuresca', 3, 3, 'artesaos espioes gerentes medicos socorristas taverneiros'),
  E('Guilda dos Mineradores de Yuvalin', 'profissional', 2, 4, 'assassinos auxiliares bandoleiros burocratas contrabandistas espioes gerentes negociantes patronos'),
  E('Lança de Sckharshantallas', 'cavaleiresca', 3, 5, 'arautos armeiros artesaos cavalaricos estrategistas medicos reforcos'),
  E('Guilda de Ladrões de Thartann', 'criminosa', 4, 6, 'artesaos assassinos assistentes bandoleiros burocratas caravaneiros contrabandistas espioes gerentes mensageiros mercadores negociantes patronos')
]);
