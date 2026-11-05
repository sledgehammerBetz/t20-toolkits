/**
 * Classificação e filtros de magia: casos de regressão das funções puras que leem o texto da magia (tipo, execução,
 * alcance, duração, resistência; função, elemento, condições e alvos; aprimoramentos; combinações de filtros).
 * Não precisam de ficha nem de compêndio. Cada caso devolve `true` ou o par [valor, esperado].
 * Antes ficavam dentro dos próprios módulos (funções run*SelfTest), que iam no pacote sem ninguém chamar.
 * `MAGIAS_CASES` não depende do Foundry: o Node roda os mesmos casos passando os módulos em `m`.
 */
import { tk } from '../helpers.js';

export const MAGIAS_MODULES = Object.freeze({
  meta: 'core/spells/spell-metadata.js',
  sem: 'core/spells/spell-semantics.js',
  parsers: 'core/spells/enhancement-parsers.js',
  content: 'core/spells/enhancement-content.js',
  combos: 'core/spells/filter-combinations.js'
});

/** Aprimoramentos de exemplo: custo na flag, truque, custo no nome e um efeito que não é aprimoramento. */
const SAMPLE_EFFECTS = [
  {
    name: '+2 PM',
    flags: { tormenta20: { custo: 2, onuse: true } },
    description: '<p>Muda o alcance para <strong>longo</strong>.</p>',
    changes: [{ key: 'system.alcance', mode: 5, value: 'long' }]
  },
  { name: 'Truque: muda a duração para 1 rodada.', changes: [] },
  { name: '+3 PM: aumenta o dano em +2d6.', changes: [] },
  { name: 'Efeito passivo que não é aprimoramento', changes: [] }
];

/** Magias de exemplo para as combinações de filtros (dano na base; fogo e aliado nos aprimoramentos). */
const BASE = { semantics: { functions: ['damage'], elements: [] } };
const SINGLE = { ...BASE, enhancementSemantics: [{ profile: { functions: [], elements: ['fire'], targetRelations: ['ally'] } }] };
const SPLIT = { ...BASE, enhancementSemantics: [{ profile: { elements: ['fire'] } }, { profile: { targetRelations: ['ally'] } }] };
const SAME = { ...BASE, enhancementSemantics: [{ profile: { elements: ['fire'], targetRelations: ['ally'] } }] };
const baseMatches = sem => (spell, category, value) => sem.semanticProfileMatches(spell?.semantics, category, value);

/** [grupo, nome, m => true | [valor, esperado]] */
export const MAGIAS_CASES = [
  ['Metadados', 'tipo arcana', ({ meta }) => [meta.spellTypeFromSystem({ tipo: 'Arcana' }), 'arc']],
  ['Metadados', 'tipo divino booleano', ({ meta }) => [meta.spellTypeFromSystem({ divina: true }), 'div']],
  ['Metadados', 'execução movimento', ({ meta }) => [meta.eng4ExecutionKey('Movimento'), 'move']],
  ['Metadados', 'rótulo execução', ({ meta }) => [meta.eng4ExecutionLabel('reaction'), 'Reação']],
  ['Metadados', 'alcance médio', ({ meta }) => [meta.eng4RangeKey('Médio'), 'medium']],
  ['Metadados', 'rótulo alcance', ({ meta }) => [meta.eng4RangeLabel('long'), 'Longo']],
  ['Metadados', 'resistência com bônus', ({ meta }) => [meta.resistanceText({ resistencia: { pericia: 'fort', bonus: 2 } }), 'Fortitude +2']],
  ['Metadados', 'chave de resistência', ({ meta }) => [meta.resistanceSkillKey({ resistencia: { txt: 'Vontade anula' } }), 'von']],
  ['Metadados', 'duração um dia', ({ meta }) => [meta.durationText({ duracao: { value: 1, units: 'day' } }), '1 dia']],
  ['Metadados', 'duração em rodadas', ({ meta }) => [meta.eng4DurationKey('1d4 rodadas'), 'round']],

  ['Leitura dos aprimoramentos', 'alcance: médio -> longo', ({ parsers }) => [parsers.eng5RangeKeyFromText('muda o alcance de médio para longo'), 'long']],
  ['Leitura dos aprimoramentos', 'alcance: curto -> médio', ({ parsers }) => [parsers.eng5RangeKeyFromText('o alcance passa a médio'), 'medium']],
  ['Leitura dos aprimoramentos', 'alcance: pessoal', ({ parsers }) => [parsers.eng5RangeKeyFromText('muda o alcance para pessoal'), 'self']],
  ['Leitura dos aprimoramentos', 'execução: movimento', ({ parsers }) => [parsers.eng5ExecutionKeyFromText('muda a execução para ação de movimento'), 'move']],
  ['Leitura dos aprimoramentos', 'execução: reação', ({ parsers }) => [parsers.eng5ExecutionKeyFromText('a execução passa a reação'), 'reaction']],
  ['Leitura dos aprimoramentos', 'duração: cena', ({ parsers }) => [parsers.eng5DurationKeyFromText('muda a duração para cena'), 'scene']],
  ['Leitura dos aprimoramentos', 'duração: sustentada', ({ parsers }) => [parsers.eng5DurationKeyFromText('a duração passa a sustentada'), 'sustained']],
  ['Leitura dos aprimoramentos', 'resistência: Vontade', ({ parsers }) => [parsers.eng5ResistanceKeyFromText('Vontade anula'), 'von']],
  ['Leitura dos aprimoramentos', 'resistência removida', ({ parsers }) => [parsers.eng5ResistanceRemoved('muda a resistência para nenhuma'), true]],
  ['Leitura dos aprimoramentos', 'chave relevante', ({ parsers }) => [parsers.eng5RelevantChangeKey('system.alcance'), true]],

  ['Aprimoramentos', 'quantidade', ({ content }) => [content.extractEnhancements(SAMPLE_EFFECTS).length, 3]],
  ['Aprimoramentos', 'custo via flag', ({ content }) => { const x = content.extractEnhancements(SAMPLE_EFFECTS); return [x[1]?.cost ?? x[0]?.cost, 2]; }],
  ['Aprimoramentos', 'truque custo zero', ({ content }) => content.extractEnhancements(SAMPLE_EFFECTS).some(e => e.cost === 0 && /truque/i.test(e.text))],
  ['Aprimoramentos', 'custo via nome', ({ content }) => content.extractEnhancements(SAMPLE_EFFECTS).some(e => e.cost === 3)],
  ['Aprimoramentos', 'descrição do +2 PM', ({ content }) => content.extractEnhancements(SAMPLE_EFFECTS).some(e => e.cost === 2 && /alcance para longo/i.test(e.text))],
  ['Aprimoramentos', 'texto simples de HTML', ({ content }) => [content.htmlToPlainText('<p>Olá <strong>Arton</strong></p>'), 'Olá Arton']],
  ['Aprimoramentos', 'UUID em texto vira rótulo', ({ content }) => [content.htmlToPlainText('Falha: @UUID[JournalEntry.abc.JournalEntryPage.def]{Abalado}.'), 'Falha: Abalado.']],

  ['Combinações de filtros', 'sem critérios não conflita', ({ combos }) => combos.validateFilterCombination({}).valid],
  ['Combinações de filtros', 'condição não + tipo conflita', ({ combos }) => !combos.validateFilterCombination({ conditionPresence: 'no', conditionType: 'abalado' }).valid],
  ['Combinações de filtros', 'resistência não + tipo conflita', ({ combos }) => !combos.validateFilterCombination({ resistance: 'no', resistanceType: 'fort' }).valid],
  ['Combinações de filtros', 'condição sim + tipo é válida', ({ combos }) => combos.validateFilterCombination({ conditionPresence: 'yes', conditionType: 'abalado' }).valid],
  ['Combinações de filtros', 'resistência sim + tipo é válida', ({ combos }) => combos.validateFilterCombination({ resistance: 'yes', resistanceType: 'fort' }).valid],
  ['Combinações de filtros', 'condição não sem tipo é válida', ({ combos }) => combos.validateFilterCombination({ conditionPresence: 'no' }).valid],
  ['Combinações de filtros', 'tipo condição sem presença é válido', ({ combos }) => combos.validateFilterCombination({ conditionType: 'lento' }).valid],
  ['Combinações de filtros', 'resistência não isolada é válida', ({ combos }) => combos.validateFilterCombination({ resistance: 'no' }).valid],
  ['Combinações de filtros', 'função dano e elemento fogo são compatíveis', ({ combos }) => combos.validateFilterCombination({ function: 'damage', element: 'fire' }).valid],
  ['Combinações de filtros', 'duas contradições geram duas ocorrências', ({ combos }) => [combos.validateFilterCombination({ conditionPresence: 'no', conditionType: 'lento', resistance: 'no', resistanceType: 'ref' }).conflicts.length, 2]],
  ['Combinações de filtros', 'conflitos informam campos e mensagens', ({ combos }) => combos.validateFilterCombination({ conditionPresence: 'no', conditionType: 'lento' }).conflicts[0].message.includes('condição')],
  ['Combinações de filtros', 'base dano + aprimoramento fogo dispensa alerta', ({ combos, sem }) => [combos.assessEnhancementEvidence(SINGLE, { function: 'damage', element: 'fire' }, baseMatches(sem)).status, 'single-or-base']],
  ['Combinações de filtros', 'dois critérios no mesmo aprimoramento', ({ combos, sem }) => [combos.assessEnhancementEvidence(SAME, { element: 'fire', targetRelation: 'ally' }, baseMatches(sem)).status, 'same-enhancement']],
  ['Combinações de filtros', 'dois critérios em aprimoramentos distintos', ({ combos, sem }) => [combos.assessEnhancementEvidence(SPLIT, { element: 'fire', targetRelation: 'ally' }, baseMatches(sem)).status, 'multiple-enhancements']],
  ['Combinações de filtros', 'critério indisponível não presume incompatibilidade', ({ combos, sem }) => [combos.assessEnhancementEvidence(SPLIT, { element: 'cold', targetRelation: 'ally' }, baseMatches(sem)).status, 'unresolved']],
  ['Combinações de filtros', 'dois aprimoramentos mais função base ainda separados', ({ combos, sem }) => [combos.assessEnhancementEvidence(SPLIT, { function: 'damage', element: 'fire', targetRelation: 'ally' }, baseMatches(sem)).status, 'multiple-enhancements']],
  ['Combinações de filtros', 'perfil sem evidência não causa crash', ({ combos, sem }) => [combos.assessEnhancementEvidence(null, { element: 'fire', targetRelation: 'ally' }, baseMatches(sem)).status, 'unresolved']],
  ['Combinações de filtros', 'sem aprimoramentos não há conflito presumido', ({ combos, sem }) => [combos.assessEnhancementEvidence({}, {}, baseMatches(sem)).status, 'single-or-base']],
  ['Combinações de filtros', 'a ausência de categoria não integra dependências', ({ combos, sem }) => [combos.assessEnhancementEvidence(SPLIT, { element: 'fire', targetRelation: '' }, baseMatches(sem)).categories.length, 1]],

  ['Semântica', 'fogo utilitário reconhece elemento sem inventar dano', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você controla uma chama e pode movê-la.' });
    return p.elements.includes('fire') && !p.functions.includes('damage');
  }],
  ['Semântica', 'dano de fogo reconhece função e elemento', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Uma explosão causa 6d6 pontos de dano de fogo.' });
    return p.elements.includes('fire') && p.functions.includes('damage');
  }],
  ['Semântica', 'atributo mental não vira elemento psíquico', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recebe +2 em um atributo mental.' });
    return !p.elements.includes('psychic');
  }],
  ['Semântica', 'sombra comum não vira automaticamente Trevas', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você cria uma sombra ilusória que acompanha o alvo.' });
    return !p.elements.includes('darkness');
  }],
  ['Semântica', 'cura de PV é reconhecida', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recupera 2d8+2 PV.' });
    return p.functions.includes('healing');
  }],
  ['Semântica', 'PV temporários são defesa e não cura', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recebe 20 PV temporários.' });
    return p.functions.includes('defense')
      && p.defenses.includes('temporary-hp')
      && !p.functions.includes('healing');
  }],
  ['Semântica', 'bônus de Defesa é buff defensivo', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recebe +5 na Defesa.' });
    return p.functions.includes('buff')
      && p.functions.includes('defense')
      && p.defenses.includes('defense');
  }],
  ['Semântica', 'RD é reconhecida como proteção', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você recebe RD 10.' });
    return p.defenses.includes('damage-reduction');
  }],
  ['Semântica', 'movimentação reconhece teleporte', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você se teletransporta para um espaço em alcance médio.' });
    return p.functions.includes('movement');
  }],
  ['Semântica', 'invocação reconhece criatura conjurada', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você invoca um espírito para auxiliá-lo.' });
    return p.functions.includes('summon');
  }],
  ['Semântica', 'condição causada é detectada', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Se falhar, o alvo fica abalado por 1 rodada.' });
    return p.conditions.includes('abalado') && p.functions.includes('debuff');
  }],
  ['Semântica', 'remoção de condição não é confundida com causar', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você remove a condição fatigado do alvo.' });
    return !p.conditions.includes('fatigado');
  }],
  ['Semântica', 'condição incapacitante também é controle', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo fica paralisado por 1 rodada.' });
    return p.conditions.includes('paralisado') && p.functions.includes('control');
  }],
  ['Semântica', 'animal também conta como criatura', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: '1 animal' });
    return p.targetTypes.includes('animal') && p.targetTypes.includes('creature');
  }],
  ['Semântica', 'alvo único é reconhecido', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: '1 criatura' });
    return p.targetCount.category === 'one' && p.targetCount.value === 1;
  }],
  ['Semântica', 'criatura genérica é relação qualquer criatura', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: '1 criatura' });
    return p.targetRelations.includes('any-creature')
      && !p.targetRelations.includes('ally')
      && !p.targetRelations.includes('enemy');
  }],
  ['Semântica', 'aliado é reconhecido como relação de alvo', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: 'até 3 aliados' });
    return p.targetRelations.includes('ally')
      && !p.targetRelations.includes('any-creature');
  }],
  ['Semântica', 'inimigos são reconhecidos como relação de alvo', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: 'inimigos no alcance' });
    return p.targetRelations.includes('enemy');
  }],
  ['Semântica', 'você é reconhecido como relação própria', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: 'você' });
    return p.targetRelations.includes('self');
  }],
  ['Semântica', 'contagem exata preserva valor e categoria', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: '6 criaturas' });
    return p.targetCount.category === 'three-plus' && p.targetCount.value === 6;
  }],
  ['Semântica', 'até dez alvos preserva valor e categoria', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: 'até 10 criaturas' });
    return p.targetCount.category === 'up-to' && p.targetCount.value === 10;
  }],
  ['Semântica', 'área sem alvo usa categoria área', ({ sem }) => {
    const p = sem.buildSemanticProfile({ area: 'esfera com 6m de raio' });
    return p.targetCount.category === 'area';
  }],
  ['Semântica', 'descrição de área pode distinguir aliados', ({ sem }) => {
    const p = sem.buildSemanticProfile({
      area: 'esfera com 9m de raio',
      descriptionText: 'Aliados na área recebem +5 na Defesa.'
    });
    return p.targetRelations.includes('ally') && !p.targetRelations.includes('enemy');
  }],
  ['Semântica', 'descrição de área pode distinguir aliados e inimigos', ({ sem }) => {
    const p = sem.buildSemanticProfile({
      area: 'esfera com 9m de raio',
      descriptionText: 'Aliados na área recebem +5 na Defesa. Inimigos na área ficam lentos.'
    });
    return p.targetRelations.includes('ally') && p.targetRelations.includes('enemy');
  }],
  ['Semântica', 'menção incidental a aliado não vira relação de alvo', ({ sem }) => {
    const p = sem.buildSemanticProfile({
      target: '1 criatura',
      descriptionText: 'Você reconhece se a criatura possui aliados próximos.'
    });
    return p.targetRelations.includes('any-creature') && !p.targetRelations.includes('ally');
  }],
  ['Semântica', 'absorção de dano é tratada como proteção', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Uma película protetora absorve 20 pontos de dano.' });
    return p.functions.includes('defense') && p.defenses.includes('damage-reduction');
  }],
  ['Semântica', 'aprimoramento preserva custo e semântica', ({ sem }) => {
    const [entry] = sem.buildEnhancementSemanticEntries([{
      text: 'Muda o alvo para animais e humanoides escolhidos.',
      searchText: '+2 PM: muda o alvo para animais e humanoides escolhidos.',
      cost: 2,
      changes: []
    }]);
    return entry.cost === 2
      && entry.profile.targetTypes.includes('animal')
      && entry.profile.targetTypes.includes('humanoid')
      && entry.profile.targetRelations.includes('any-creature');
  }],
  ['Semântica', 'negação explícita não causa condição', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo não fica abalado ao ser atingido.' });
    return !p.conditions.includes('abalado') && !p.functions.includes('debuff');
  }],
  ['Semântica', 'bônus contra condição não aplica condição', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'A criatura recebe bônus nos testes contra a condição paralisado.' });
    return !p.conditions.includes('paralisado') && !p.functions.includes('control');
  }],
  ['Semântica', 'menção de condição numa frase e aplicação em outra', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Remove a condição fatigado. Em seguida o inimigo fica abalado.' });
    return !p.conditions.includes('fatigado') && p.conditions.includes('abalado');
  }],
  ['Semântica', 'cura e PV temporários podem coexistir', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'A magia cura 2d8 PV e concede 10 PV temporários.' });
    return p.functions.includes('healing') && p.functions.includes('defense') && p.defenses.includes('temporary-hp');
  }],
  ['Semântica', 'rolagem de dano concedida não é dano direto', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recebe +2 nas rolagens de dano.' });
    return p.functions.includes('buff') && !p.functions.includes('damage');
  }],
  ['Semântica', 'proteção por RD não inflige dano', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você recebe RD 10 e ignora 10 pontos de dano.' });
    return p.functions.includes('defense') && !p.functions.includes('damage');
  }],
  ['Semântica', 'redução de RD alheia não concede RD', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo perde RD 10.' });
    return !p.defenses.includes('damage-reduction');
  }],
  ['Semântica', 'ignorar imunidade não concede imunidade', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Seus ataques ignoram imunidade a fogo.' });
    return !p.defenses.includes('immunity');
  }],
  ['Semântica', 'invocar uma palavra não invoca criatura', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você invoca o nome de uma divindade e recebe +2 em testes.' });
    return !p.functions.includes('summon');
  }],
  ['Semântica', '1 criatura por nível usa contagem variável', ({ sem }) => {
    const p = sem.buildSemanticProfile({ target: '1 criatura por nível' });
    return p.targetCount.category === 'variable';
  }],
  ['Semântica', 'aprimoramento narrativo não altera tipo/quantidade de alvo', ({ sem }) => {
    const [entry] = sem.buildEnhancementSemanticEntries([{ text: '+2 PM: você protege uma criatura de dano de frio.', cost: 2 }]);
    return entry.profile.targetTypes.length === 0
      && !entry.profile.targetCount.category
      && entry.profile.elements.includes('cold');
  }],
  ['Semântica', 'aprimoramento com mudança explícita classifica alvo e contagem', ({ sem }) => {
    const [entry] = sem.buildEnhancementSemanticEntries([{ text: '+2 PM: muda o alvo para até 3 aliados.', cost: 2 }]);
    return entry.profile.targetRelations.includes('ally')
      && entry.profile.targetCount.category === 'up-to' && entry.profile.targetCount.value === 3;
  }],
  ['Semântica', 'dano estruturado continua tendo prioridade', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Uma explosão de impacto.', rolls: [{ type: 'dano' }] });
    return p.functions.includes('damage');
  }],
  ['Semântica', 'negativa de dano não cria função ofensiva', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Esta barreira não causa dano de fogo.' });
    return p.elements.includes('fire') && !p.functions.includes('damage');
  }],
  ['Semântica', 'bônus de resistência seguido de redução não apaga o benefício', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'O alvo recebe resistência a fogo +5, mas perde resistência a frio.' });
    return p.defenses.includes('effect-resistance') && p.functions.includes('defense');
  }],
  ['Semântica', 'invocação plural numérica é reconhecida', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você invoca 6 mortos-vivos que lutam por você.' });
    return p.functions.includes('summon');
  }],
  ['Semântica', 'aprimoramento que altera quantidade gera contagem adequada', ({ sem }) => {
    const [entry] = sem.buildEnhancementSemanticEntries([{ text: '+3 PM: muda o número de alvos para até 6.', cost: 3 }]);
    return entry.profile.targetCount.category === 'up-to' && entry.profile.targetCount.value === 6;
  }],
  ['Semântica', 'palavras maiores não contam como condições', ({ sem }) => {
    const p = sem.buildSemanticProfile({ descriptionText: 'Você recebe +2 em um talento especial.' });
    return !p.conditions.includes('lento');
  }],
];

/** Roda um caso: devolve { ok, actual, expected }. */
export function runMagiasCase(fn, m) {
  const r = fn(m);
  return Array.isArray(r) ? { ok: Object.is(r[0], r[1]), actual: r[0], expected: r[1] } : { ok: r === true, actual: r, expected: true };
}

export function magiasBatch(context) {
  const { describe, it, assert, before } = context;

  describe('Classificação e filtros de magia', function () {
    const m = {};
    before(async () => {
      for (const [key, path] of Object.entries(MAGIAS_MODULES)) m[key] = await tk(path);
    });

    for (const group of [...new Set(MAGIAS_CASES.map(c => c[0]))]) {
      describe(group, () => {
        for (const [, name, fn] of MAGIAS_CASES.filter(c => c[0] === group)) {
          it(name, () => {
            const r = runMagiasCase(fn, m);
            assert.isTrue(r.ok, `esperado ${JSON.stringify(r.expected)}, veio ${JSON.stringify(r.actual)}`);
          });
        }
      });
    }
  });
}
