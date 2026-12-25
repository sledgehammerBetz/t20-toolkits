/**
 * Uma Visita a Vectora (regras puras): encontro do dia (p. 37), as três incursões resolvidas em cinco testes
 * (Milícia p. 29, Catedral Invertida p. 35, Garganta do Caos p. 36), o torneio do Circo da Verdade (p. 19) e a
 * audiência com o Conselho (p. 29).
 */

/** Tabela 1d20. `nd`: 0 quando não há combate. */
export const ENCOUNTERS = Object.freeze([
  { name: 'Dia ruim no mercado', nd: 0, text: '−2 em Investigação para achar itens, e tudo custa 20% a mais.' },
  { name: 'Golem descontrolado', nd: 15, text: 'Golem de ferro superior (Ameaças de Arton p. 130).' },
  { name: 'Perdidos', nd: 0, text: 'O grupo gasta o dia andando a esmo. Investigação ou Sobrevivência CD 30 evita.' },
  { name: 'Punguista', nd: 7, text: 'Um personagem faz Percepção contra CD 2d20+10. Se falhar, perde metade do dinheiro ou um item.' },
  { name: 'Gigante bêbado', nd: 13, text: 'Gigante bicéfalo (Ameaças de Arton p. 308).' },
  { name: 'Magia descontrolada', nd: 0, text: 'Volta à superfície ou fica preso num campo de força por uma rodada de exploração. Reflexos CD 30 evita.' },
  { name: 'Comida ruim', nd: 3, text: 'Prato de T$ 10 de um diabrete disfarçado. Quem prova perde uma rodada de exploração e fica enjoado pelo dia (Fortitude CD 30: só enjoado).' },
  { name: 'Cultistas', nd: 12, text: 'Cultista de Sszzaas (Ameaças de Arton p. 327) e nagah retalhador (p. 333).' },
  { name: 'Acidente', nd: 6, text: '12d6+12 de dano, metade impacto e metade ácido. Reflexos CD 30 reduz à metade, ou proteger transeuntes com Fortitude CD 30.' },
  { name: 'Carruagem desgovernada', nd: 5, text: '8d6+8 de impacto. Reflexos CD 25 reduz à metade, ou acalmar as feras com Adestramento CD 25.' },
  { name: 'Guardas pedem ajuda', nd: 11, text: 'Bando de pamgras (Ameaças de Arton p. 98).' },
  { name: 'Bardo irritante', nd: 0, text: 'Pipín segue o grupo: −1d10 em testes de perícia até ser expulso.' },
  { name: 'Diabo', nd: 10, text: 'Jhumariel (Deuses de Arton p. 255).' },
  { name: 'Maldição', nd: 10, text: 'Um orel lança Rogar Maldição no grupo (Vontade CD 44 evita) e some.' },
  { name: 'Aventureiros fanfarrões', nd: 10, text: 'Os Três Estrondosos desafiam o grupo: teste estendido aberto, CD 3d20, 3 sucessos. Vencendo, eles treinam o grupo em uma semana e de graça.' },
  { name: 'Dia bom no mercado', nd: 0, text: '+2 em Investigação para achar itens, e tudo custa 20% a menos.' },
  { name: 'Tesouro', nd: 0, text: 'Um item caído na rua: escolha ou role na coluna de itens do ND do grupo.' },
  { name: 'Comida boa', nd: 0, text: 'Efeitos do banquete de heróis (Heróis de Arton p. 306).' },
  { name: 'Sábio', nd: 0, text: 'Um extraplanar tira dúvidas, como pela magia Lendas e Histórias.' },
  { name: 'VIP', nd: 0, text: 'Uma pessoa famosa passa, cercada de guardas.' }
].map(Object.freeze));

const s = (key, pen = 0) => Object.freeze({ key, pen });
/**
 * Incursões: `tests` são as opções de cada um dos cinco testes (com a penalidade); `mist` só vale para quem lança
 * magias ofensivas. `disaster`/`defeat`: dados que descem dos PV e PM máximos. `loot`: ND do tesouro [3 ou 4, 5].
 */
export const INCURSIONS = Object.freeze({
  milicia: Object.freeze({
    name: 'Serviço para a Milícia', page: 29, cd: 25, loot: [5, 7], disaster: ['2d8', '2d4'], defeat: ['1d8', '1d4'], cond: '',
    extra: 'Cada um perde um item sorteado do inventário.', tests: [[s('acro'), s('atle', -5)], [s('dipl', -5), s('inti')], [s('guer', -5), s('inve')], [s('intu'), s('perc', -5)], [s('luta'), s('mist'), s('pont')]]
  }),
  catedral: Object.freeze({
    name: 'Catedral Invertida', page: 35, cd: 30, loot: [8, 10], disaster: ['2d10', '2d6'], defeat: ['1d10', '1d6'], cond: 'abalado', extra: '',
    tests: [[s('atle', -5), s('ladi')], [s('luta', -5), s('mist'), s('pont')], [s('vont')], [s('conh'), s('perc', -5)], [s('inve', -5), s('reli')]]
  }),
  garganta: Object.freeze({
    name: 'Garganta do Caos', page: 36, cd: 35, loot: [11, 13], disaster: ['2d12', '2d8'], defeat: ['1d12', '1d8'], cond: 'fraco', extra: '',
    tests: [[s('acro'), s('atle', -5)], [s('luta'), s('mist'), s('pont', -5)], [s('fort')], [s('perc', -5), s('sobr')], [s('refl')]]
  })
});

/** Resultado pelos sucessos: 0–1 desastre, 2 derrota, 3–4 vitória (com as perdas da derrota), 5 triunfo. */
export function incursionResult(id, wins) {
  const def = INCURSIONS[id];
  if (!def) return null;
  if (wins <= 1) return { label: 'Desastre', loss: def.disaster, cond: def.cond, extra: def.extra, loot: 0 };
  if (wins === 2) return { label: 'Derrota', loss: def.defeat, cond: '', extra: '', loot: 0 };
  if (wins < 5) return { label: 'Vitória', loss: def.defeat, cond: '', extra: '', loot: def.loot[0] };
  return { label: 'Triunfo', loss: null, cond: '', extra: '', loot: def.loot[1] };
}

/**
 * Opções de um teste, da maior para a menor chance: [{ uuid, name, key, label, bonus }].
 * `team`: [{ uuid, name, caster, skills: [{ key, label, value }] }].
 */
export const incursionOptions = (test, team) => team.flatMap(p => test.flatMap(o => {
  const skill = p.skills.find(x => x.key === o.key);
  return skill && (o.key !== 'mist' || p.caster) ? [{ uuid: p.uuid, name: p.name, key: o.key, label: skill.label, bonus: skill.value + o.pen }] : [];
})).sort((a, b) => b.bonus - a.bonus);

/** Luta no Circo da Verdade: teste estendido aberto. `level`: nível do personagem. */
export const arenaTest = level => {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  const tier = l < 5 ? 1 : l < 11 ? 2 : l < 17 ? 3 : 4;
  return { title: 'Circo da Verdade', cd: 20 + l, step: 2, need: 5, damage: `${2 * tier}d12`, damageType: 'perda' };
};
/** Estadia (p. 8): taxa por dia de quem não mora lá, e a multa de quem é pego sem os papéis. */
export const STAY = Object.freeze({ day: 10, fine: 300, cd: 25, skills: Object.freeze(['enga', 'furt']) });
export function stayCost(days = 1, { caught = false } = {}) { return STAY.day * Math.max(1, Math.floor(Number(days) || 1)) + (caught ? STAY.fine : 0); }

/** Rodadas de exploração (p. 7): três por dia. `spend`: rodadas gastas. Devolve { dia, rodada, novos: dias que viraram }. */
export function exploreClock({ dia = 1, rodada = 1 } = {}, spend = 1) {
  const n = (Math.max(1, dia) - 1) * 3 + (Math.min(3, Math.max(1, rodada)) - 1) + Math.max(0, Math.floor(spend));
  const next = { dia: Math.floor(n / 3) + 1, rodada: (n % 3) + 1 };
  return { ...next, novos: next.dia - Math.max(1, dia) };
}

/** Audiência com Lorde Vectorius (p. 17): três testes, com perícias diferentes nos dois primeiros. */
export const VECTORIUS = Object.freeze({ price: 5000, steps: Object.freeze([Object.freeze({ cd: 40, label: 'Guichê' }), Object.freeze({ cd: 50, label: 'Atrair o interesse' }), Object.freeze({ opposed: 46, label: 'Mostrar visão' })]) });

/** Invadir as alas restritas do Castelo Vectorius (p. 17): teste estendido aberto. */
export const vaultTest = () => ({ title: 'Alas restritas do Castelo Vectorius', cd: 35, step: 2, need: 3 });

export const councilTest = () => ({ title: 'Audiência com o Conselho', cd: 30, step: 2, need: 5 });
