/**
 * Perigos — regras puras: armadilhas, ambiente e doenças (JdA p. 267 e 317–319).
 *
 * Cada perigo é um objeto:
 * - `save`: { key, cd, effect } da resistência ('metade' ou 'anula'); sem `save`, acontece direto;
 * - `damage`: fórmula com o tipo entre colchetes (`perda` = perda de PV, que ignora RD);
 * - `cond`/`duracao`: condição de quem falha; `note`: o que fica com o mestre.
 * - Ameaças de Arton (ameacas-rules.js) acrescenta campos, explicados lá.
 * - `track`: o perigo se repete (por dia, rodada...) e o progresso fica na ficha (ver nextTrack).
 */
import { EVENTS } from './divinos-rules.js';
import { THREAT_EVENTS } from './complexos-ameacas-rules.js';
import { EMANATION_HAZARDS } from '../encontros/arquetipos-rules.js';
import { THREAT_TRAPS, THREAT_HAZARDS, THREAT_DISEASES, RED_PHENOMENA, CURSES } from './ameacas-rules.js';

const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };
const refl = (cd, effect = 'anula') => ({ key: 'refl', cd, effect });
const fort = (cd, effect = 'anula') => ({ key: 'fort', cd, effect });
const vont = cd => ({ key: 'vont', cd, effect: 'anula' });

/** Armadilhas: `find` e `disarm` são as CD de Investigação e Ladinagem. */
export const TRAPS = deep([
  { id: 'agulha', label: 'Agulha Envenenada', nd: '1/4', damage: '1[perfuracao] + 1d12[perda]', save: refl(20), find: 25, disarm: 20 },
  { id: 'arame', label: 'Arame Farpado', nd: '1/4', damage: '1d6[corte] + 2[corte]', find: 10, disarm: 20, note: 'Conta como terreno difícil.' },
  { id: 'fosso', label: 'Fosso Camuflado', nd: '1/4', damage: '2d6[impacto]', save: refl(20), find: 20, disarm: 20, note: 'Atletismo CD 20 para escalar de volta.' },
  { id: 'rede', label: 'Rede', nd: '1/4', save: refl(20), cond: 'agarrado', find: 20, disarm: 20, note: 'Ação completa e Acrobacia CD 20 para escapar.' },
  { id: 'virote', label: 'Virote', nd: '1/4', damage: '1d10[perfuracao] + 2[perfuracao]', save: refl(20), find: 25, disarm: 20 },
  { id: 'fosso-profundo', label: 'Fosso Profundo', nd: '1/2', damage: '4d6[impacto]', save: refl(20), find: 20, disarm: 20, note: 'Atletismo CD 20 para escalar de volta.' },
  { id: 'lamina', label: 'Lâmina na Parede', nd: '1/2', damage: '2d6[corte] + 5[corte]', save: refl(20), find: 25, disarm: 20 },
  { id: 'bloco', label: 'Bloco de Pedra', nd: '1', damage: '6d6[impacto]', save: refl(20), find: 20, disarm: 20 },
  { id: 'pendulo', label: 'Pêndulo de Teto', nd: '1', damage: '1d12[corte] + 10[corte]', save: refl(25), find: 25, disarm: 20 },
  { id: 'estacas', label: 'Fosso com Estacas', nd: '2', damage: '6d6[impacto] + 2d4[perfuracao] + 5[perfuracao]', save: refl(20), find: 20, disarm: 20, note: 'Atletismo CD 20 para escalar de volta.' },
  { id: 'runa', label: 'Runa de Proteção', nd: '2', damage: '6d6[fogo]', save: refl(20, 'metade'), find: 25, disarm: 25, magic: true, note: 'Pega todos a até 3 m. Quem ativou não tem direito ao teste. O dano também pode ser de ácido, eletricidade, frio, luz ou trevas.' },
  { id: 'simbolo-medo', label: 'Símbolo do Medo', nd: '2', save: vont(20), cond: 'abalado', duracao: 'cena', find: 25, disarm: 25, magic: true, note: 'Alcance curto.' },
  { id: 'estatua', label: 'Estátua Executora', nd: '3', damage: '1d12[corte] + 10[corte]', times: 2, save: refl(25), find: 20, disarm: 20, note: 'Dois golpes, um teste para cada.' },
  { id: 'gas', label: 'Gás Venenoso', nd: '3', damage: '1d12[perda]', save: fort(20, 'metade'), find: 25, disarm: 25, note: 'Dura 2d4 rodadas: dispare de novo a cada rodada.' },
  { id: 'simbolo-sono', label: 'Símbolo do Sono', nd: '3', save: vont(20), cond: 'inconsciente', duracao: 'cena', maxLevel: 8, find: 25, disarm: 25, magic: true, note: 'Alcance curto; só criaturas com 8 níveis ou menos.' },
  { id: 'parede', label: 'Parede Instável', nd: '4', damage: '8d6[impacto]', save: refl(25, 'metade'), find: 20, disarm: 20, note: 'Quadrado de 3 m de lado.' },
  { id: 'simbolo-dor', label: 'Símbolo da Dor', nd: '4', save: fort(25), tests: -5, find: 30, disarm: 30, magic: true, note: 'Alcance curto; −5 em todos os testes até o fim da cena.' },
  { id: 'bruma', label: 'Bruma da Insanidade', nd: '5', save: fort(20), cond: 'confuso', duracao: 'cena', find: 25, disarm: 25, note: 'Cubo de 6 m de lado.' },
  { id: 'simbolo-atordoamento', label: 'Símbolo do Atordoamento', nd: '5', save: fort(25), cond: 'atordoado', duracao: '1d6 rodadas', find: 30, disarm: 30, magic: true, note: 'Alcance curto.' },
  { id: 'desabamento', label: 'Desabamento do Teto', nd: '6', damage: '15d6[impacto]', save: refl(30, 'metade'), find: 25, disarm: 25, note: 'Quadrado de 6 m de lado.' },
  { id: 'simbolo-insanidade', label: 'Símbolo da Insanidade', nd: '6', save: vont(25), cond: 'confuso', duracao: 'permanente', find: 30, disarm: 30, magic: true, note: 'Alcance curto; permanente.' },
  { id: 'abismo', label: 'Abismo da Morte', nd: '8', damage: '20d6[impacto] + 2d8[perfuracao] + 10[perfuracao]', save: refl(30), find: 30, disarm: 30, note: 'Quadrado de 6 m de lado. Atletismo CD 25 para escalar de volta.' },
  { id: 'simbolo-morte', label: 'Símbolo da Morte', nd: '8', save: fort(30), death: '10d6[trevas]', find: 30, disarm: 30, magic: true, note: 'Alcance curto. Falhou: −1 PV. Passou: 10d6 de trevas.' }
]);

/** Perigos do ambiente. `meters`: o dano depende da altura informada. */
export const HAZARDS = deep([
  { id: 'acido', label: 'Ácido (rodada)', damage: '1d6[acido]' },
  { id: 'acido-imersao', label: 'Ácido, imersão total (rodada)', damage: '10d6[acido]', note: 'O dano persiste por mais uma rodada depois de sair.' },
  { id: 'areia', label: 'Areia movediça', cond: 'agarrado', duracao: 'permanente', note: 'Sobrevivência CD 25 nota antes. Uma rodada inteira agarrado e submerge (Sufocamento). Escapar: ação completa e Atletismo CD 25; falhar por 5 ou mais deixa fatigado.' },
  { id: 'fogo', label: 'Fogo', save: refl(15), cond: 'emchamas', duracao: 'permanente', note: 'Ação padrão ou imersão em água apaga.' },
  { id: 'lava', label: 'Lava (rodada)', damage: '2d6[fogo]' },
  { id: 'lava-imersao', label: 'Lava, imersão total (rodada)', damage: '20d6[fogo]', note: 'O dano persiste por mais uma rodada depois de sair.' },
  { id: 'queda', label: 'Queda', meters: 'fall' },
  { id: 'queda-agua', label: 'Queda na água', meters: 'water' },
  { id: 'objeto', label: 'Objeto pesado', meters: 'object', note: 'Pedra, baú, barril.' },
  { id: 'objeto-muito', label: 'Objeto muito pesado', meters: 'heavy', note: 'Rocha, altar, carroça: o dobro do dano.' },
  { id: 'granizo', label: 'Granizo (rodada)', damage: '1[impacto]', note: 'E os efeitos de chuva.' },
  { id: 'raio', label: 'Tempestade: raio', damage: '8d10[eletricidade]', one: true, chance: 10, note: '10% de chance por rodada, numa criatura aleatória entre as marcadas.' },
  { id: 'furacao', label: 'Furacão (rodada)', damage: '(1d4)d6[impacto]', save: fort(15), cond: 'caido', maxSize: 'med', note: 'Criaturas Médias ou menores: arrastadas 1,5 m na direção do vento por dado de dano.' },
  { id: 'tornado', label: 'Tornado (rodada)', damage: '(1d12)d6[impacto]', save: fort(25), cond: 'caido', maxSize: 'gra', note: 'Criaturas Grandes ou menores: arrastadas 1,5 m em direção aleatória por dado de dano.' },
  { id: 'fome', label: 'Fome e sede', per: 'dia', track: { key: 'fort', cd: 15, step: 1, stages: [{ cond: 'fatigado' }, { cond: 'exausto' }, { cond: 'inconsciente' }, { note: 'A quarta falha é letal.' }], hold: true }, note: 'Depois do primeiro dia sem comida ou água. Só comida e bebida curam.' },
  { id: 'sono', label: 'Sem dormir', per: 'dia', track: { key: 'fort', cd: 15, step: 1, stages: [{ cond: 'fatigado' }, { cond: 'exausto' }, { cond: 'inconsciente' }], hold: true, stack: true }, note: 'Depois da primeira noite. Inconsciente só acorda após dormir oito horas.' },
  { id: 'altitude', label: 'Altitude', per: 'dia', track: { key: 'fort', cd: 15, step: 1, stages: [{ cond: 'fatigado' }, { cond: 'exausto' }], hold: true, stack: true }, note: 'Até descer da montanha.' },
  { id: 'calor', label: 'Calor', per: 'dia', track: { key: 'fort', cd: 15, step: 1, damage: '1d6[fogo]' }, note: 'Acima de 50 °C; acima de 60 °C, um teste por minuto. O dano só se cura fora do calor.' },
  { id: 'frio', label: 'Frio', per: 'dia', track: { key: 'fort', cd: 15, step: 1, damage: '1d6[frio]' }, note: 'Abaixo de −10 °C; abaixo de −20 °C, um teste por minuto. O dano só se cura fora do frio.' },
  { id: 'marcha', label: 'Marcha forçada', per: 'hora', track: { key: 'fort', cd: 15, step: 1, damage: '1d6[perda]' }, note: 'O dobro da distância por hora.' },
  { id: 'fumaca', label: 'Fumaça', per: 'turno', track: { key: 'fort', cd: 10, step: 1, damage: '1d6[perda]', damageFrom: 2, failNote: 'Perde o turno tossindo.' }, note: 'Também dá camuflagem leve a quem está dentro.' },
  { id: 'sufocamento', label: 'Sufocamento', per: 'rodada', track: { key: 'fort', cd: 15, step: 1, stages: [{ cond: 'inconsciente' }], damage: '1d6[perda]', hold: true, locked: true }, note: 'Depois de 1 + Constituição rodadas sem respirar.' },
  { id: 'tormenta', label: 'Área de Tormenta', per: 'dia', track: { key: 'vont', cd: 25, step: 2, entry: 'frustrado', stages: [{ cond: 'esmorecido' }, { cond: 'confuso' }, { note: 'Completamente insano: decisão do mestre.' }] }, immune: ['lefeu', 'lefou'], note: 'Habilidades custam +2 PM, itens encantados perdem um encanto e o descanso rende metade.' }
]);

const disease = (id, label, via, cd, stages, extra = {}) => ({ id: `doenca-${id}`, label, via, per: 'dia', disease: true, track: { key: 'fort', cd, step: 0, stages, cure: 2, ...extra } });
const cond = id => ({ cond: id });
const lose = damage => ({ damage: `${damage}[perda]` });
const DEATH = { note: 'A doença mata.' };
/** Doenças (JdA p. 318). `stages`: efeitos progressivos; `cure`: testes seguidos para se curar. */
export const DISEASES = deep([
  disease('calafrio', 'Calafrio diabólico', 'Contato', 25, [cond('fraco'), cond('debilitado'), cond('inconsciente'), DEATH]),
  disease('riso', 'Febre do riso', 'Inalação', 20, [cond('frustrado'), cond('esmorecido'), { cond: 'confuso', note: 'Confuso a cada início de cena.' }]),
  disease('mental', 'Febre mental', 'Inalação', 20, [cond('frustrado'), cond('esmorecido'), cond('alquebrado')]),
  disease('esgoto', 'Infecção do esgoto', 'Contato', 15, [cond('fraco'), cond('debilitado')]),
  disease('maldicao', 'Maldição pegajosa', 'Contato', 20, [lose('1d12'), lose('2d12'), lose('4d12')], { cure: 3 }),
  disease('molestia', 'Moléstia demoníaca', 'Contato', 20, [lose('1d12'), lose('2d12'), { note: 'Perde 1 de Constituição para sempre (só uma vez por doença).' }, DEATH]),
  disease('tremores', 'Tremores', 'Contato', 15, [cond('vulneravel')]),
  disease('variola', 'Varíola', 'Inalação', 20, [cond('enjoado'), cond('debilitado'), { note: 'Perde 1 de Carisma para sempre (só uma vez por doença).' }, DEATH])
]);

const byName = list => Object.freeze([...list].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')));
const ndOf = h => (h.nd.includes('/') ? 1 / Number(h.nd.split('/')[1]) : Number(h.nd));
export const GROUPS = Object.freeze([
  ['Armadilhas', Object.freeze([...TRAPS, ...THREAT_TRAPS].sort((a, b) => ndOf(a) - ndOf(b) || a.label.localeCompare(b.label, 'pt-BR')))],
  ['Ambiente', Object.freeze([...HAZARDS, ...THREAT_HAZARDS])], ['Área de Tormenta', RED_PHENOMENA],
  ['Doenças', byName([...DISEASES, ...THREAT_DISEASES])], ['Maldições', CURSES]
]);
/** Os eventos dos perigos complexos divinos não aparecem na lista do painel: quem dispara é o cartão do perigo. */
const ALL = new Map([...GROUPS.flatMap(([, list]) => list), ...EVENTS, ...THREAT_EVENTS, ...EMANATION_HAZARDS].map(h => [h.id, h]));

/** Etapas da fome na 1ª edição (p. 303): fraco e debilitado no lugar de fatigado e exausto. */
const OLD_HUNGER = deep([{ cond: 'fraco' }, { cond: 'debilitado' }, { cond: 'inconsciente' }, { note: 'A quarta falha é letal.' }]);

/** Perigo pelo id; `oldHunger` troca as etapas da fome (regra da mesa). */
export function hazard(id, { oldHunger = false } = {}) {
  const h = ALL.get(id) ?? null;
  return h && id === 'fome' && oldHunger ? { ...h, track: { ...h.track, stages: OLD_HUNGER } } : h;
}

/** Dados de queda: 1d6 a cada 1,5 m, até 40d6. Na água, 6 m a menos; objeto muito pesado, o dobro. */
export function fallDice(meters, kind = 'fall') {
  const m = Math.max(0, Number(String(meters).replace(',', '.')) || 0);
  const dice = Math.min(40, Math.floor((m + 1e-6) / 1.5));
  if (kind === 'water') return Math.max(0, dice - 4);
  return kind === 'heavy' ? dice * 2 : dice;
}

/** Progresso limpo de um perigo que se repete. */
export function trackState(raw = {}) {
  const n = v => Math.max(0, Math.floor(Number(v) || 0));
  return { testes: n(raw?.testes), etapa: n(raw?.etapa), falhas: n(raw?.falhas), passes: n(raw?.passes), cond: typeof raw?.cond === 'string' ? raw.cond : '', entrada: typeof raw?.entrada === 'string' ? raw.entrada : '' };
}

/** CD do próximo teste. */
export const trackDC = (h, state = {}) => h.track.cd + h.track.step * trackState(state).testes;

/**
 * Resultado de um teste do perigo. Devolve { state, effect: { cond, damage, pm, notes }, cured, clear }.
 * - `clear`: a condição da etapa anterior sai (foi trocada por outra, ou o dia passou sem efeito);
 * - `has(id)`: a ficha já tem a condição (perigos com `stack` partem dela: quem já estava fatigado fica exausto).
 */
export function nextTrack(h, raw, passed, { has = () => false } = {}) {
  const t = h.track;
  const s = trackState(raw);
  const stages = t.stages ?? [];
  if (t.loop && s.etapa >= stages.length) s.etapa = 0; // a doença recomeça
  const next = { ...s, testes: s.testes + 1, falhas: passed ? 0 : s.falhas + 1, passes: passed ? s.passes + 1 : 0 };
  if (t.cure && !t.magicOnly && passed && next.passes >= t.cure) return { state: null, effect: { cond: '', damage: '', pm: '', notes: [] }, cured: true, clear: s.cond };
  if (passed) next.etapa = t.hold || t.magicOnly ? s.etapa : h.disease ? Math.max(0, s.etapa - 1) : 0;
  else {
    let etapa = s.etapa;
    if (t.stack) while (etapa < stages.length - 1 && stages[etapa].cond && has(stages[etapa].cond)) etapa = Math.max(etapa + 1, s.etapa);
    next.etapa = Math.min(stages.length, etapa + 1);
  }
  // Quem passa numa doença progressiva sofre o efeito anterior; nos outros perigos, passar não causa nada.
  const stage = (!passed || h.disease) && next.etapa ? stages[next.etapa - 1] : null;
  const notes = [stage?.note, !passed ? t.failNote : ''].filter(Boolean);
  const damage = stage?.damage ?? (!passed && t.damage && next.falhas >= (t.damageFrom ?? 1) ? t.damage : '');
  const pm = stage?.pm ?? (!passed && t.pm ? t.pm : '');
  const kept = passed && t.hold;
  next.cond = kept ? s.cond : stage?.cond ?? (t.hold ? s.cond : '');
  // Falhar recomeça a conta (licantropia: a CD volta à inicial).
  return { state: t.reset && !passed ? null : next, effect: { cond: stage?.cond ?? '', damage, pm, notes }, cured: false, clear: !kept && s.cond && (s.cond !== next.cond || h.disease) ? s.cond : '' };
}

/** Linha do andamento: "Fome e sede: 2 testes, exausto". */
export function trackText(h, raw) {
  const s = trackState(raw);
  const parts = [h.disease ? (s.etapa ? `etapa ${s.etapa}` : 'contaminado') : `${s.testes} teste${s.testes === 1 ? '' : 's'}`];
  if (h.track.magicOnly) parts.push('passar não cura');
  else if (h.track.cure && s.passes) parts.push(`${s.passes} de ${h.track.cure} testes seguidos para ${h.disease ? 'curar' : 'encerrar'}`);
  if (!h.disease && s.etapa) parts.push(`etapa ${s.etapa}`);
  if (!h.track.locked || !s.etapa) parts.push(`próxima CD ${trackDC(h, s)}`);
  return `${h.label}: ${parts.join(', ')}`;
}
