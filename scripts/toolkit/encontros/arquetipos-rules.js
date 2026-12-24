/**
 * Arquétipos de Chefe Final do Bestiário de Arton (p. 175–182), regras puras. O Rei da Arena (Ameaças de Arton) fica
 * em encontros-rules.js. Nos textos, `{a/b/c/d}` é o valor por patamar: iniciante, veterano, campeão e lenda.
 *
 * - Mestre da Fonte: uma fonte de poder e uma emanação, vencida em três estágios antes do confronto.
 * - Vilão Modular: três a cinco partes, cada uma com 40% dos PV do chefe e um turno próprio; o chefe não dobra os PV.
 */
import { tier, byTier } from './encontros-rules.js';

export const ARCHETYPES = Object.freeze([
  { id: 'arena', name: 'Rei da Arena', book: 'AdA p. 368' },
  { id: 'fonte', name: 'Mestre da Fonte', book: 'Bestiário p. 175' },
  { id: 'modular', name: 'Vilão Modular', book: 'Bestiário p. 179' }
]);

/** CD dos testes contra a fonte, a emanação e as partes. */
export const archetypeDC = nd => [15, 25, 30, 35][Math.min(3, tier(nd))];
/** Troca cada `{a/b/c/d}` pelo valor do patamar. */
export const fill = (text, nd) => String(text ?? '').replace(/\{([^{}]*\/[^{}]*)\}/g, (_, v) => byTier(v, nd));

/* ---------- Mestre da Fonte ---------- */

/** `skills`: teste estendido de 3 sucessos para desabilitar, cada teste uma ação completa. */
export const FONTES = Object.freeze([
  { id: 'engenhoca', name: 'Engenhoca Alimentadora', text: 'Objeto com Defesa e resistências do chefe −10, {25/100/250/400} PV, RD {0/5/10/20}, imune a psíquico e veneno. Ação completa e Ladinagem ou Ofício (engenhoqueiro): se passar, ela perde PV igual ao resultado. Desabilitada com 0 PV.' },
  { id: 'fluxo', name: 'Fluxo Divino', skills: ['reli', 'vont'], text: '3 sucessos em Religião ou Vontade. Devotos da divindade têm +5 ou −5, a critério do mestre. Canalizar Energia com {1/2/4/5} PM vale um sucesso, uma vez por cena.' },
  { id: 'furia', name: 'Fúria dos Ermos', skills: ['ades', 'sobr'], text: '3 sucessos em Adestramento ou Sobrevivência. Empatia Selvagem dá +5.' },
  { id: 'labirinto', name: 'Labirinto da Mente', skills: ['dipl', 'intu'], text: '3 sucessos em Diplomacia ou Intuição. Cada condição mental ou de medo diferente causada nele vale um sucesso.' },
  { id: 'ruptura', name: 'Ruptura Planar', skills: ['conh', 'mist'], text: '3 sucessos em Conhecimento ou Misticismo. Tranca Arcana, Dissipar Magia, Selo de Mana, Campo Antimagia ou Buraco Negro, lançada no teste, soma o custo básico em PM.' },
  { id: 'vitimas', name: 'Vítimas Inconscientes', skills: ['cura', 'inve'], text: '3 sucessos em Cura ou Investigação. Curar {10/30/60/100} PV vale um sucesso; causar {5/15/30/50} de dano também, mas mata vítimas.' }
]);

/**
 * Cada estágio: `save` (um pedido de resistência, com dano e condição), `extended` (teste estendido em grupo) ou
 * só `text`, quando cada personagem faz vários testes. `resist`: a perícia escolhida para a tempestade.
 */
export const EMANACOES = Object.freeze([
  {
    id: 'campo', name: 'Campo Repulsor',
    benefit: '+5 na Defesa. Uma vez por rodada, Campo de Força sem gastar PM (limite de PM igual ao ND). Ataques à distância contra o chefe sofrem −5 e causam metade do dano. Quem avança até ele se move à metade.',
    stages: [
      { save: { key: 'fort', effect: 'metade' }, damage: '{1d6/2d6/3d6/5d6}', cond: 'lento', text: 'Lento até desabilitar a fonte (passar evita).' },
      { extended: { skills: ['atle', 'fort'], need: 3, damage: '{1d4/2d4/3d4/5d4}' }, text: 'Quem está lento sofre −2. Salto Dimensional ou Teletransporte vale um sucesso, uma vez. Falha total: −2 em todos os testes.' },
      { text: 'Cada personagem faz dois testes diferentes entre Acrobacia, Atletismo, Fortitude e Reflexos. Cada falha: {1d6/2d6/3d6/5d6} de dano e perde um item empunhado ou vestido até o fim da cena.' }
    ]
  },
  {
    id: 'profanacao', name: 'Profanação Mefítica', loss: true,
    benefit: 'Imunidade a trevas e veneno. Quem sofre dano do chefe ou falha numa resistência dele sofre −1 cumulativo em todos os testes.',
    stages: [
      { save: { key: 'fort', effect: 'metade' }, damage: '{1d4/2d4/3d4/5d4}', cond: 'enjoado', text: 'Enjoado (passar evita).' },
      { extended: { skills: ['reli', 'vont'], need: 3 }, text: 'Quem está enjoado sofre −2. Consagrar e Purificação valem um sucesso, uma vez cada. Cada falha: todos perdem {1/2/5/10} PV máximos. Falha total: curas têm metade do efeito. Conta como maldição.' },
      { text: 'Cada personagem faz três testes de Fortitude ou Religião. Falhas: uma, fraco; duas, debilitado; três, debilitado e vulnerável. Conta como doença.' }
    ]
  },
  {
    id: 'tempestade', name: 'Tempestade Energética', energy: true,
    benefit: 'Inimigos na área sofrem −5 em Percepção, em concentração e em ataques à distância. Uma vez por rodada, como ação livre, um raio em alcance médio: {3d6/6d6/9d6/12d6} (Reflexos reduz à metade).',
    stages: [
      { save: { key: 'resist', effect: 'anula' }, text: 'Quem falha fica vulnerável ao dano da tempestade; quem era imune perde a imunidade.' },
      { extended: { skills: ['acro', 'atle', 'resist'], need: 5, damage: '{1d6/2d6/3d6/5d6}' }, text: 'Resistência a Energia dá +5 nos testes do estágio às criaturas afetadas.' },
      { text: 'Cada personagem faz três testes da resistência da tempestade. Com duas falhas ou mais, fica enredado e sofre −5 em resistência contra dano desse tipo.' }
    ]
  },
  {
    id: 'vortice', name: 'Vórtice de Mana',
    benefit: 'As habilidades do chefe custam −1 PM. No início de cada turno dele no confronto final, cada personagem perde {1d4/1d4/2d4/2d4} PM; cada 4 nos dados devolve 10 PV ao chefe.',
    stages: [
      { extended: { skills: ['mist', 'vont'], need: 3 }, text: 'Cada falha: todos perdem {1/2/3/5} PM.' },
      { save: { key: 'vont', effect: 'anula' }, cond: 'alquebrado', text: 'Pode ser Misticismo no lugar de Vontade. Quem falha fica alquebrado.' },
      { text: 'Cada personagem faz três testes de Misticismo ou Vontade. Com duas falhas ou mais, sempre que gasta ou perde PM perde a mesma quantidade de PV.' }
    ]
  }
]);
export const RESISTS = Object.freeze([['fort', 'Fortitude'], ['refl', 'Reflexos'], ['vont', 'Vontade']]);

/** Condição de cada emanação para o pedido de resistência (perigos sem lugar na lista do painel). */
export const EMANATION_HAZARDS = Object.freeze(EMANACOES.flatMap(e => e.stages.filter(s => s.cond)
  .map(s => Object.freeze({ id: `emanacao-${e.id}`, label: e.name, cond: s.cond, duracao: 'permanente' }))));

/** Estágio 1 a 3 pronto para postar: valores do patamar e a resistência escolhida no lugar de `resist`. */
export function stagePlan(emanacao, n, { nd, resist = 'refl', energia = '' } = {}) {
  const e = EMANACOES.find(x => x.id === emanacao);
  const s = e?.stages[n - 1];
  if (!s) return null;
  const key = k => (k === 'resist' ? resist : k);
  const type = e.loss ? 'perda' : energia;
  const dice = d => (d ? fill(d, nd) : '');
  return {
    title: `${e.name}: estágio ${n}`, cd: archetypeDC(nd), text: fill(s.text, nd), type,
    save: s.save ? { key: key(s.save.key), effect: s.save.effect, damage: dice(s.damage), hazard: s.cond ? `emanacao-${e.id}` : '' } : null,
    extended: s.extended ? { skills: [...new Set(s.extended.skills.map(key))], need: s.extended.need, damage: dice(s.extended.damage) } : null
  };
}

/* ---------- Vilão Modular ---------- */

/** `turn: false`: não dá turno extra. `def`: a parte tem Defesa própria. `max`: quantas vezes pode ser escolhida. */
export const PARTES = Object.freeze([
  { id: 'aparato', name: 'Aparato Sensorial', text: ['+5 em Percepção e percepção às cegas em alcance médio.', 'Antecipar Ameaça (movimento): +5 na Defesa e em resistência contra uma criatura em alcance médio até o próximo turno da parte.', 'Travar Mira (padrão): contra uma criatura em alcance médio, até o próximo turno da parte, o chefe rola dois dados nos ataques e usa o melhor, e o alvo rola dois nas resistências contra ele e usa o pior.'] },
  { id: 'asas', name: 'Asas', text: ['Voo com o dobro do deslocamento, no mínimo 15m.', 'Bater Asas (padrão, recarga padrão): cone de 9m como Sopro das Uivantes, sem gastar PM; empurra criaturas menores que o chefe.', 'Investida Alada (completa): investida voando, {+1d8/+2d6/+2d8/+2d12} de dano, e segue se movendo.', 'Movimentar-se (movimento): percorre o deslocamento de voo.'] },
  { id: 'blindagem', name: 'Blindagem Reforçada', turn: false, def: 5, save: 5, rd: 5, pv: 2, text: ['+5 na Defesa, em resistência e na RD da parte, e o dobro dos PV. Não dá turno extra.'] },
  { id: 'braco', name: 'Braço Adicional', max: 2, text: ['Empunha um item de uma mão a mais (com duas partes assim, um de duas mãos).', 'Ataque Extra (padrão): um ataque com a arma da parte.', 'Manipular Item (movimento).'] },
  { id: 'propulsor', name: 'Conjunto Propulsor', text: ['Ignora terreno difícil e +6m em todos os deslocamentos.', 'Atropelamento (completa): até o dobro do deslocamento, passando por inimigos menores; {2d6/2d8/3d10/4d12} de dano e caído (Reflexos reduz à metade e evita).', 'Investida Agressiva (completa): investida com {+2d8/+2d10/+2d12/+4d12} de dano.', 'Movimentar-se (movimento).'] },
  { id: 'disparador', name: 'Disparador Acoplado', text: ['Rola dois dados nos ataques à distância e usa o melhor.', 'Acumular Munição (movimento): o próximo disparo da parte causa mais dois dados.', 'Disparo Explosivo (completa, recarga movimento): esfera de 6m em alcance médio, {2d6/4d6/6d6/10d6} (Reflexos reduz à metade).', 'Disparo Unificado (padrão): alcance médio, {2d8/4d8/6d8/10d8} e caído (Reflexos reduz à metade e evita).'] },
  { id: 'emaranhado', name: 'Emaranhado Tentacular', text: ['Terreno difícil a até 9m do chefe.', 'Agarrar Aprimorado (movimento): agarra em alcance curto, até {1/2/3/4} criatura(s) ao mesmo tempo.', 'Arremesso Tentacular (padrão): arremessa quem já começou o turno agarrado 1d6 × 1,5m; fica caído e sofre 1d6 de impacto a cada 1,5m se bater em algo.'] },
  { id: 'escudo', name: 'Escudo Mental', text: ['+5 em Vontade e imunidade a efeitos mentais e dano psíquico.', 'Erguer Defesas (reação, uma vez por rodada): rola dois dados em Vontade e usa o melhor; se passar, acumula uma carga.', 'Rajada Mental (padrão, recarga movimento): Adaga Mental em alcance médio sem gastar PM, +2d6 por carga gasta.'] },
  { id: 'aura', name: 'Gerador de Aura', text: ['Camuflagem leve para todos a até 9m; o chefe enxerga normalmente.', 'Pulso Agressivo (padrão): {2d6/4d6/6d6/10d6} em todos os inimigos na aura (Fortitude, Reflexos ou Vontade reduz à metade).'] },
  { id: 'matriz', name: 'Matriz Regeneradora', text: ['Rola dois dados em Fortitude e usa o melhor.', 'Curar-se (padrão): uma parte não desabilitada recupera {10/25/50/100} PV.', 'Recuperar-se (movimento): refaz a resistência contra uma condição.'] },
  { id: 'oubliette', name: 'Oubliette Portátil', text: ['Ataques contra a parte têm 25% de chance de acertar uma criatura engolida; aceitar −5 no ataque evita.', 'Engolir (padrão): quem está dentro sofre {2d6/2d8/4d6/4d12} no início de cada turno da parte e escapa causando {10/25/50/75} de dano ao interior (Defesa {10/15/20/25}, RD 0). Até {1/2/3/4} criatura(s).'] },
  { id: 'projetor', name: 'Projetor Sonoro', text: ['Inimigos a até 30m ficam surdos.', 'Pulso Sônico (padrão, recarga movimento): Despedaçar em alcance curto sem gastar PM.', 'Ruptura Sonora (padrão): uma criatura em alcance curto perde {1d4/1d6/2d4/2d6} PM (Vontade reduz à metade).'] },
  { id: 'reflexos', name: 'Reflexos Defensivos', def: 5, text: ['+5 na Defesa da parte.', 'O chefe tem Evasão e não pode ser flanqueado.', 'Manobra Defensiva (reação, uma vez por rodada): o atacante rola dois dados e usa o pior.', 'Posicionar-se (movimento): até 6m, passando por inimigos como terreno difícil.'] }
]);
export const PARTS_MIN = 3, PARTS_MAX = 5;

/** Partes válidas: até cinco, sem repetir além do permitido. */
export function cleanParts(ids = []) {
  const out = [];
  for (const id of ids) {
    const p = PARTES.find(x => x.id === id);
    if (p && out.length < PARTS_MAX && out.filter(x => x === id).length < (p.max ?? 1)) out.push(id);
  }
  return out;
}

/** Fichas das partes: { id, name, pv, def, save, rd, turn } (bônus somados aos valores do chefe). */
export function partsPlan(ids, pv) {
  const base = Math.max(1, Math.floor((Number(pv) || 0) * 0.4));
  const list = cleanParts(ids);
  return list.map((id, i) => {
    const p = PARTES.find(x => x.id === id);
    const nth = list.slice(0, i + 1).filter(x => x === id).length;
    return { id, name: list.filter(x => x === id).length > 1 ? `${p.name} ${nth}` : p.name, pv: base * (p.pv ?? 1), def: p.def ?? 0, save: p.save ?? 0, rd: p.rd ?? 0, turn: p.turn !== false };
  });
}

/** Iniciativa de cada parte com turno: a do chefe −5, −10... na ordem escolhida. Sem turno: null. */
export function partInitiatives(boss, turns) {
  let n = 0;
  return turns.map(t => (t ? boss - 5 * (n += 1) : null));
}

/** Escolhas de Chefe Final limpas. Sem arquétipo, ou desconhecido, vale o Rei da Arena. */
export function normalizeArchetype(chefe = {}) {
  const pick = (list, id) => (list.some(x => x.id === id) ? id : '');
  const arquetipo = pick(ARCHETYPES, chefe?.arquetipo) || 'arena';
  if (arquetipo === 'fonte') return { arquetipo, fonte: pick(FONTES, chefe.fonte), emanacao: pick(EMANACOES, chefe.emanacao) };
  if (arquetipo === 'modular') return { arquetipo, partes: cleanParts(chefe.partes) };
  return { arquetipo };
}
