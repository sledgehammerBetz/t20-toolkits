/**
 * Poderes de distinção do compêndio do sistema (tormenta20.poderes-distincao, 1.5.015) — regras puras, sem Foundry.
 *
 * O compêndio traz os poderes da edição original (Tormenta20: Distinções). Alguns efeitos não batem com o texto do
 * próprio item: bônus um ponto menor, chave que não existe, efeito temporário que fica ligado para sempre.
 * `FIXES` lista cada correção pela marca do erro (nome do poder, distinção, chave e valor errados). Sem a marca o item
 * não muda: poderes da Biblioteca de Arton, das versões do Jogo do Ano e itens já arrumados pelo mestre ficam como estão.
 */
import { fold } from '../core/t20.js';

/** Aumente quando `FIXES` ganhar correções: as fichas já conferidas são conferidas de novo. */
export const FIX_VERSION = 1;

const ONUSE = Object.freeze({
  onuse: true, self: false, attack: false, skill: false, ability: false, power: false, spell: false, consumable: false, equipment: false,
  items: '', aumenta: false, custo: '', durationScene: false
});
const SAVES = ['fort', 'refl', 'vont'];
const bonus = k => `system.pericias.${k}.bonus`;
/** Troca o valor (e, com `to`, a chave ou o modo) de uma mudança que tenha exatamente `key` e `value`. */
const change = (key, value, to) => ({ op: 'mudanca', key, value, to: typeof to === 'string' ? { value: to } : to });
const changes = (keys, value, to) => keys.map(k => change(k, value, to));
/** Soma uma mudança ao efeito `effect`, se ele ainda não mexe nessa chave com esse valor. */
const add = (effect, key, value, mode = 2) => ({ op: 'soma', effect, change: { key, mode, value, priority: null } });
/** Troca campos de um efeito que esteja como em `when`. */
const set = (effect, when, to) => ({ op: 'efeito', effect, when, to });
/**
 * Bônus nos três testes de resistência que se marca na janela do teste: a janela soma todas as mudanças do efeito, seja
 * qual for a perícia, então três linhas dariam o bônus triplicado. Vira uma linha só, no teste (`roll`).
 */
const oneSave = (effect, value, result) => ({ op: 'resistencia', effect, value, result });
/** Efeito temporário que passava para a ficha e ficava sempre ligado. */
const temporary = effect => set(effect, { transfer: true, onuse: false }, { transfer: false });
/** Custo e execução em branco no item, escritos no texto. */
const use = (custo, execucao = null) => ({ op: 'uso', custo, execucao });
/** Efeito que falta (o item não tem nenhum com essa chave). */
const create = (name, list, flags = null) => ({ op: 'novo', name, changes: list.map(([key, value, mode = 2]) => ({ key, mode, value, priority: null })), flags });

const fix = (power, sub, text, ...ops) => Object.freeze({ power, sub, text, ops: Object.freeze(ops.flat()) });

export const FIXES = Object.freeze([
  fix('Combate Aéreo', 'Aeronauta Goblin', 'bônus começa em +1',
    changes(['system.modificadores.ataque.cac', 'system.modificadores.ataque.ad', 'dano', 'cd'], '(@AeronautaGoblin2*1)', '1+(@AeronautaGoblin2*1)')),
  fix('Cabeça nas Nuvens', 'Aeronauta Goblin', 'não vale para Luta e Pontaria',
    change('system.modificadores.pericias.geral', '2+(@AeronautaGoblin2*1)', { key: 'system.modificadores.pericias.semataque' })),
  fix('Já Vi de Tudo', 'Andarilho do Horizonte', 'o bônus cresce com os outros poderes da distinção',
    changes(['conh', 'fort'].map(bonus), '2', '2+(@AndarilhodoHorizonte2*1)')),
  fix('Domínio de Terreno: Subterrâneo', 'Andarilho do Horizonte', 'visão no escuro',
    create('Visão no escuro', [['system.attributes.sentidos.value', 'escuro']])),
  fix('Domínio de Terreno: Deserto', 'Andarilho do Horizonte', 'imune também a exausto',
    add('Imunidade à fadiga', 'system.tracos.ic.value', 'exausto')),
  fix('Guarda Mágica', 'Arcano de Guerra', 'só contra magia: o bônus é marcado na janela do teste de resistência',
    set('Guarda Mágica', { transfer: true, onuse: false }, { disabled: true, flags: { ...ONUSE, skill: true }, rounds: null }),
    oneSave('Guarda Mágica', '2+(@ArcanodeGuerra2*1)', '2+(@ArcanodeGuerra2*1)')),
  fix('Atrás das Linhas Inimigas', 'Cavaleiro do Corvo', 'imune também a exausto',
    add('Atrás das Linhas Inimigas', 'system.tracos.ic.value', 'exausto')),
  fix('Ferramenta de Morte', 'Cavaleiro do Corvo', 'o efeito só entra ao usar o poder', temporary('Ferramenta de Morte')),
  fix('Coração Duro', 'Chapeu Preto', 'Vontade começa em +2', change(bonus('vont'), '1', '2')),
  fix('Rápido ou Morto', 'Chapeu Preto', 'Iniciativa começa em +2 e o deslocamento cresce',
    change(bonus('inic'), '1', '2'), change('system.attributes.movement.walk.bonus', '1.5', '1.5+(@ChapeuPreto2*1.5)')),
  fix('Dance!', 'Chapeu Preto', 'o efeito só entra ao usar o poder', temporary('Dance!')),
  fix('Bastião da Realidade', 'Guardião da Realidade', 'bônus começa em +2 (a janela do teste somava três vezes)',
    oneSave('Bastião da Realidade', '1+(@GuardiaodaRealidade2*1)', '2+(@GuardiaodaRealidade2*1)')),
  fix('Sorriso Protetor da Magia', 'Inquisidor da Magia', 'bônus começa em +2; a resistência a magia aparece na janela do teste',
    changes(['ades', 'atua', 'dipl', 'enga', 'inti', 'joga'].map(bonus), '1+(@InquisidordaMagia2*1)', '2+(@InquisidordaMagia2*1)'),
    oneSave('Novo Efeito', '1+(@InquisidordaMagia2*1)', '2+(@InquisidordaMagia2*1)'),
    set('Novo Efeito', { transfer: false, onuse: true }, { name: 'Sorriso Protetor: resistência a magia', transfer: true, disabled: true, flags: { skill: true } })),
  fix('Golpe Purificador', 'Inquisidor da Magia', 'custa 2 PM', use(2)),
  fix('Pira da Inquisição', 'Inquisidor da Magia', 'custa 3 PM', use(3)),
  fix('Refletir Magia', 'Inquisidor da Magia', 'reação, 6 PM', use(6, 'reaction')),
  fix('Use Seu Poder Para o Bem', 'Inquisidor da Magia', 'ação padrão, 3 PM', use(3, 'action')),
  fix('Saúde Perfeita', 'Médico Ateu', '+5 PV e +1 PM por poder da distinção; imune também a exausto',
    add('Saúde Perfeita', 'system.attributes.pv.bonus.total', '@MedicoAteu*5'), add('Saúde Perfeita', 'system.attributes.pm.bonus.total', '@MedicoAteu'),
    add('Saúde Perfeita', 'system.tracos.ic.value', 'exausto')),
  fix('Medicina Avançada', 'Médico Ateu', 'Cura passa a usar Inteligência',
    change('system.pericia.atributo', '@int', { key: 'system.pericias.cura.atributo', value: 'int', mode: 5 })),
  fix('Acompanhamento Médico', 'Médico Ateu', '+5 PV por poder da distinção nos pacientes',
    add('Acompanhamento Médico', 'system.attributes.pv.bonus.total', '@MedicoAteu*5')),
  fix('Sorriso Trágico', 'Menestrel Maldito', 'bônus começa em +2', changes(['dipl', 'enga'].map(bonus), '(@MenestrelMaldito2*1)', '2+(@MenestrelMaldito2*1)')),
  fix('Técnica Endiabrada', 'Menestrel Maldito', 'bônus começa em +1', change(bonus('atua'), '(@MenestrelMaldito2*1)', '1+(@MenestrelMaldito2*1)')),
  fix('Música: Nota Azul', 'Menestrel Maldito', 'ação padrão, 1 PM', use(1, 'action')),
  fix('Emular a Calmaria', 'Presa de Coral', '+2, sem Luta e Pontaria, e só ao usar o poder',
    change('system.modificadores.pericias.geral', '1+(@PresadeCoral2*1)', { key: 'system.modificadores.pericias.semataque', value: '2+(@PresadeCoral2*1)' }), temporary('Emular a Calmaria')),
  fix('Salto Oceânico', 'Presa de Coral', 'deslocamento de natação 9 m',
    change('system.attribute.movement.swim', '9', { key: 'system.attributes.movement.swim.base', mode: 5 })),
  fix('Manobra Maremoto', 'Presa de Coral', 'os 4 PM eram cobrados duas vezes; o bônus é no dano; o efeito só entra ao usar o poder',
    set('Novo Efeito', { onuse: true, custo: '4' }, { flags: { custo: '' } }), change('ataque', '(@PresadeCoral2*1)', { key: 'dano' }),
    change('ataque', '0', { key: 'dano' }), temporary('Manobra Maremoto')),
  fix('Mobilidade Urbana', 'Vigilante Mascarado', 'bônus começa em +2',
    changes(['system.attributes.defesa.bonus', ...['acro', 'atle', 'inve', 'perc', 'sobr'].map(bonus)], '1+(@VigilanteMascarado2*1)', '2+(@VigilanteMascarado2*1)')),
  fix('Traje das Sombras', 'Vigilante Mascarado', '+2, e mais +1 a cada dois outros poderes',
    changes(['furt', 'inti'].map(bonus), '1+(@VigilanteMascarado)', '2+(@VigilanteMascarado2*1)')),
  fix('Cavaleiro das Trevas', 'Vigilante Mascarado', 'visão no escuro',
    change('system.tracos.ic.value', 'escuro', { key: 'system.attributes.sentidos.value' })),
  fix('Punir os Culpados', 'Vigilante Mascarado', 'o efeito só entra ao usar o poder', temporary('Punir os Culpados')),
  fix('Ao Por do Sol', 'Xerife do Sol', 'o efeito só entra ao usar o poder', temporary('Ao Por do Sol')),
  fix('Caçador de Bandidos', 'Xerife do Sol', 'não vale para Luta e Pontaria',
    change('system.modificadores.pericias.geral', '(@XerifedoSol2*1)', { key: 'system.modificadores.pericias.semataque' }),
    change('system.modificadores.pericias.geral', '2', { key: 'system.modificadores.pericias.semataque' }))
]);

const SYSTEM_PACK = 'tormenta20.poderes-distincao';
const clean = v => String(v ?? '').replace(/\s+/g, '');
const flagsOf = e => e?.flags?.tormenta20 ?? {};

/** O item pode ter vindo do compêndio do sistema? Só um item com origem em outro compêndio é descartado. */
export function fromSystemPack(source) {
  const s = String(source ?? '');
  return !s.startsWith('Compendium.') || s.startsWith(`Compendium.${SYSTEM_PACK}.`);
}

/** Correção que cabe a este poder ou null. `item`: { name, type, system, source }. */
export function fixFor({ name = '', type = 'poder', system = {}, source = '' } = {}) {
  if (type !== 'poder' || !fromSystemPack(source)) return null;
  const key = fold(name), sub = fold(system.subtipo ?? '');
  return FIXES.find(f => fold(f.power) === key && fold(f.sub) === sub) ?? null;
}

function matches(effect, when) {
  const f = flagsOf(effect);
  return Object.entries(when).every(([k, v]) => {
    if (k === 'transfer') return !!effect.transfer === v;
    if (k === 'onuse') return !!f.onuse === v;
    return clean(f[k]) === clean(v);
  });
}

/**
 * Aplica a correção aos dados de um poder, sem mudar o que recebeu.
 * @param {{name, type, system, source, effects: object[]}} item  effects em dados simples (toObject)
 * @returns {{fix, effects, touched:number[], created:object[], system:object|null}|null}  null = nada a corrigir;
 *   touched: posições dos efeitos mudados; created: efeitos novos; system: { custo?, execucao? } de ativação
 */
export function fixPower(item) {
  const f = fixFor(item);
  if (!f) return null;
  const effects = JSON.parse(JSON.stringify(item.effects ?? []));
  const touched = new Set();
  const created = [];
  let system = null;
  for (const op of f.ops) {
    if (op.op === 'mudanca') {
      effects.forEach((e, i) => {
        const c = (e.changes ?? []).find(x => x.key === op.key && clean(x.value) === clean(op.value));
        if (!c) return;
        Object.assign(c, op.to);
        touched.add(i);
      });
    } else if (op.op === 'soma') {
      effects.forEach((e, i) => {
        if (fold(e.name) !== fold(op.effect)) return;
        if ((e.changes ?? []).some(c => c.key === op.change.key && clean(c.value) === clean(op.change.value))) return;
        e.changes = [...(e.changes ?? []), { ...op.change }];
        touched.add(i);
      });
    } else if (op.op === 'efeito') {
      effects.forEach((e, i) => {
        if (fold(e.name) !== fold(op.effect) || !matches(e, op.when)) return;
        const { flags, rounds, ...rest } = op.to;
        Object.assign(e, rest);
        if (flags) e.flags = { ...e.flags, tormenta20: { ...flagsOf(e), ...flags } };
        if (rounds !== undefined) e.duration = { ...e.duration, rounds };
        touched.add(i);
      });
    } else if (op.op === 'resistencia') {
      effects.forEach((e, i) => {
        const list = e.changes ?? [];
        if (fold(e.name) !== fold(op.effect) || list.length !== SAVES.length) return;
        if (!SAVES.every(k => list.some(c => c.key === bonus(k) && clean(c.value) === clean(op.value)))) return;
        e.changes = [{ key: 'roll', mode: 2, value: op.result, priority: 0 }];
        touched.add(i);
      });
    } else if (op.op === 'novo') {
      const keys = op.changes.map(c => c.key);
      if (effects.some(e => (e.changes ?? []).some(c => keys.includes(c.key)))) continue;
      created.push({ name: op.name, type: 'base', transfer: true, disabled: false, changes: op.changes.map(c => ({ ...c })), flags: { tormenta20: { onuse: false, durationScene: false, ...op.flags } } });
    } else if (op.op === 'uso') {
      const at = item.system?.ativacao ?? {};
      if (Number(at.custo) || String(at.execucao ?? '')) continue;
      system = { custo: op.custo, ...(op.execucao ? { execucao: op.execucao } : {}) };
    }
  }
  if (!touched.size && !created.length && !system) return null;
  return { fix: f, effects, touched: [...touched], created, system };
}

/* ---------- distinções da edição original ---------- */

/** Nome da distinção na edição original (subtipo no compêndio do sistema) → nomes na versão atual. */
export const CURRENT_NAMES = Object.freeze({
  'arqueiro arcano': ['arqueiro de lenorienn'],
  'medico ateu': ['medico de salistick'],
  'inquisidor da magia': ['inquisidor de wynna'],
  'arcano de guerra': ['mago de batalha', 'mago de batalha de wynlla'],
  'xerife do sol': ['xerife de azgher'],
  'chapeu preto': ['chapeu-preto'],
  'aeronauta goblin': ['aeronauta']
});

const dash = s => fold(s).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();

/** O registro do índice vem do compêndio de distinções do sistema (edição original). */
export const isOriginalPower = p => p?.tipo === 'distincao' && String(p.uuid ?? '').startsWith(`Compendium.${SYSTEM_PACK}.`);

/**
 * Poderes de distinção para escolher. Com a versão atual de uma distinção nos compêndios, os poderes da edição original
 * dela saem da lista; `originals: true` (regra da mesa) mostra as duas. Sem versão atual, a original continua.
 */
export function distinctionChoices(powers = [], { originals = false } = {}) {
  const list = powers.filter(p => p.tipo === 'distincao');
  if (originals) return list;
  const current = new Set(list.filter(p => !isOriginalPower(p) && !p.world).map(p => dash(p.subtipo)));
  return list.filter(p => {
    if (!isOriginalPower(p)) return true;
    const sub = fold(p.subtipo);
    return ![sub, ...(CURRENT_NAMES[sub] ?? [])].some(n => current.has(dash(n)));
  });
}
