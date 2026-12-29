/**
 * Resumo do personagem: quais ferramentas fazem sentido para ele e o que está pendente em cada uma.
 * Alimenta os botões da ficha (atalhos/ficha-botoes.js). Só lê a ficha; nada aqui altera dados.
 */
import { MODULE_ID } from '../../constants.js';
import { fold, actorClasses, actorSpells, arcanistPaths } from '../core/t20.js';
import { plural } from '../ui/components.js';
import { buildCasterProfiles, learningCapacity, applySpellPowers } from '../core/caster-rules.js';
import { crossClassExtra, spellPowers } from '../core/caster-context.js';
import { buildTimeline, gainsAt } from '../planner/planner-rules.js';
import { getTableRules, retrainStatus } from '../core/table-rules.js';
import { engenhocaState, isEngenhoca, isInventorClass } from '../engenhocas/engenhocas-rules.js';
import { dayKey, canStudyWith, GRIMORIO_LOSS_TEXT } from '../grimorio/grimorio-rules.js';
import { studyState } from '../grimorio/grimorio-item.js';


const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const today = () => dayKey(globalThis.game?.time?.components, globalThis.game?.time?.worldTime);

/** Pendências e resumo do personagem (função pura sobre o ator). */
export function homeSummary(actor, { rules = getTableRules(), isGM = false, day = today() } = {}) {
  const classes = actorClasses(actor);
  const level = classes.reduce((s, c) => s + c.level, 0);
  const items = [...(actor?.items ?? [])];
  const todo = [];
  const info = [];
  const relevant = new Set(['leveler', 'buscador', 'loja', 'grupo', 'parceiros']);

  // Planejador
  const plan = actor?.getFlag?.(MODULE_ID, 'plan')?.levels ?? {};
  if (level === 0) todo.push({ tone: 'warn', tool: 'leveler', text: 'O personagem ainda não foi criado.', action: 'Criar personagem' });
  else if (level < 20) {
    const next = level + 1;
    const row = buildTimeline(classes.map(c => ({ name: c.name, level: c.level })), plan).find(r => r.level === next);
    if (!row?.cls) todo.push({ tone: 'info', tool: 'leveler', text: `${next}º nível ainda sem plano.`, action: 'Planejar' });
    else {
      const g = gainsAt(row.cls, row.classLevel);
      const missing = g.gains.filter(x => ['power', 'path'].includes(x.kind) && !plan[next]?.picks?.[x.id]);
      if (missing.length) todo.push({ tone: 'warn', tool: 'leveler', text: `${next}º nível (${row.cls} ${row.classLevel}): falta escolher ${missing.map(x => x.label).join(', ')}.`, action: 'Escolher' });
      else info.push({ tool: 'leveler', text: `${next}º nível planejado: ${row.cls} ${row.classLevel}. Pronto para aplicar quando subir.` });
    }
  }
  const rt = retrainStatus(rules, { level, usedAt: num(actor?.getFlag?.(MODULE_ID, 'retrain')?.usedAt), isGM });
  if (level > 0 && rt.allowed && rules.retrain === 'levelUp') info.push({ tool: 'leveler', text: 'Retreino disponível neste nível (uma troca).' });
  const extras = actor?.getFlag?.(MODULE_ID, 'extraGains') ?? [];
  if (extras.length) info.push({ tool: 'leveler', text: `${plural(extras.length, 'ganho fora da progressão registrado', 'ganhos fora da progressão registrados')}.` });

  // Magias
  const known = actorSpells(actor);
  const profiles = applySpellPowers(buildCasterProfiles({ classes, arcanistPaths: arcanistPaths(actor), extra: crossClassExtra(actor, classes), god: actor?.system?.detalhes?.divindade }), spellPowers(actor), known);
  const casters = profiles.filter(p => p.maxCircle > 0 && p.id !== 'usurpador');
  if (casters.length) {
    const cap = learningCapacity(casters, known);
    if (cap.remaining > 0) todo.push({ tone: 'warn', tool: 'buscador', text: `Pode aprender ${plural(cap.remaining, 'magia nova', 'magias novas')} (até ${Math.max(...casters.map(p => p.maxCircle))}º círculo).`, action: 'Escolher magias' });
    else info.push({ tool: 'buscador', text: `${plural(cap.current, 'magia conhecida', 'magias conhecidas', 'Nenhuma magia conhecida')}${cap.extra ? ` (${plural(cap.extra, 'copiada', 'copiadas')} com Escriba Arcano)` : ''}.` });
  }

  // Grimório (Mago)
  if (arcanistPaths(actor).includes('mago')) {
    relevant.add('grimorio'); relevant.add('escriba');
    const g = actor?.getFlag?.(MODULE_ID, 'grimorio') ?? {};
    const prepared = known.filter(s => s.prepared).length;
    const book = studyState(actor);
    if (!canStudyWith(book)) todo.push({ tone: 'warn', tool: 'grimorio', text: `${GRIMORIO_LOSS_TEXT[book]} Não dá para trocar as magias memorizadas.`, action: 'Recuperar' });
    else if (g.lastStudyDay !== day) todo.push({ tone: 'info', tool: 'grimorio', text: `Ainda não estudou hoje (${plural(prepared, 'magia memorizada', 'magias memorizadas', 'nenhuma magia memorizada')} de ontem).`, action: 'Estudar' });
    else info.push({ tool: 'grimorio', text: `Estudou hoje: ${plural(prepared, 'magia memorizada', 'magias memorizadas', 'nenhuma magia memorizada')}.` });
  }
  if (items.some(i => i.type === 'poder' && fold(i.name) === 'escriba arcano')) relevant.add('escriba');

  // Usurpador
  const usurp = profiles.find(p => p.id === 'usurpador');
  if (usurp) {
    relevant.add('usurpador');
    const cap = actor?.getFlag?.(MODULE_ID, 'usurpador')?.capture;
    if (usurp.level >= 4) {
      if (cap?.day === day && cap.power) info.push({ tool: 'usurpador', text: `Poder Capturado hoje: ${cap.power} (${cap.god}).` });
      else todo.push({ tone: 'info', tool: 'usurpador', text: 'Nenhum poder capturado hoje.', action: 'Capturar' });
    }
  }

  // Engenhocas
  const engs = items.filter(i => { try { return isEngenhoca(i); } catch { return false; } });
  // Alquimista (variante) só entra com o poder Engenhoqueiro: a variante não se dedica a engenhocas.
  // Engenhoqueiro pego por poder de outra classe (Alma Livre, Diferentão...) também conta.
  const engenhoqueiro = items.find(i => i.type === 'poder' && fold(i.name) === 'engenhoqueiro');
  // Sem o poder Engenhoqueiro não se fabrica engenhoca (JdA p. 68), nem sendo Inventor.
  const inventor = !!engenhoqueiro && (classes.some(c => isInventorClass(c.name)) || !!engenhoqueiro.flags?.[MODULE_ID]?.via);
  if (engs.length || inventor) {
    relevant.add('engenhocas');
    const jammed = engs.filter(i => { try { return engenhocaState(i).jammed; } catch { return false; } });
    if (jammed.length) todo.push({ tone: 'warn', tool: 'engenhocas', text: `${plural(jammed.length, 'engenhoca enguiçada', 'engenhocas enguiçadas')}: ${jammed.map(i => i.name).join(', ')}.`, action: 'Consertar' });
    else if (engs.length) info.push({ tool: 'engenhocas', text: `${plural(engs.length, 'engenhoca pronta', 'engenhocas prontas')}.` });
    else todo.push({ tone: 'info', tool: 'engenhocas', text: 'Inventor sem engenhocas ainda.', action: 'Fabricar' });
  }

  // Fabricação: quem é treinado em Ofício (alquimista ou cozinheiro), fabrica poções ou pergaminhos, ou tem refeição do dia.
  const magicCrafter = ['escrever pergaminho', 'tinta do mago', 'preparar pocao', 'alquimista iniciado', 'caldeirao do bruxo'].some(n => [...(actor?.items ?? [])].some(i => i.type === 'poder' && fold(i.name) === n));
  const crafts = [...['alqu', 'cozi'].filter(k => actor?.system?.pericias?.[k]?.treinado), ...(magicCrafter ? ['magia'] : [])];
  const meals = [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.food?.day).map(e => e.flags[MODULE_ID].food.name);
  if (crafts.length || meals.length) relevant.add('fabricacao');
  if (meals.length) info.push({ tool: 'fabricacao', text: `Refeição do dia: ${[...new Set(meals)].join(', ')}.` });

  // Golpe Pessoal (Guerreiro)
  const golpes = items.filter(i => i.type === 'poder' && fold(i.name).startsWith('golpe pessoal'));
  if (golpes.length) {
    relevant.add('golpe');
    const built = golpes.filter(i => i.flags?.[MODULE_ID]?.golpe?.name);
    if (built.length < golpes.length) todo.push({ tone: 'info', tool: 'golpe', text: `${golpes.length - built.length} Golpe Pessoal ainda não montado.`, action: 'Montar' });
    else info.push({ tool: 'golpe', text: `Golpe Pessoal: ${built.map(i => i.flags[MODULE_ID].golpe.name).join(', ')}.` });
  }

  // Missas (Clérigo): poderes "Missa: …" na ficha; as que valem hoje aparecem como lembrete.
  const missaPowers = items.filter(i => i.type === 'poder' && /^missa\s*:/.test(fold(i.name)));
  const missasHoje = [...(actor?.effects ?? [])].filter(e => e.flags?.[MODULE_ID]?.missa?.id).map(e => e.flags[MODULE_ID].missa.name);
  if (missaPowers.length) relevant.add('missas');
  if (missasHoje.length) info.push({ tool: 'missas', text: `Missas de hoje: ${[...new Set(missasHoje)].join(', ')}.` });
  else if (missaPowers.length) todo.push({ tone: 'info', tool: 'missas', text: `${missaPowers.length} poder${missaPowers.length > 1 ? 'es' : ''} de Missa. Celebre antes da aventura.`, action: 'Celebrar' });

  // Melhor amigo (Treinador): a ficha dele, ligada por flag.
  if (classes.some(c => c.key === 'treinador')) {
    relevant.add('amigo');
    const pals = [...(globalThis.game?.actors ?? [])].filter(a => a.flags?.[MODULE_ID]?.amigo?.treinador === actor.uuid);
    if (pals.length) info.push({ tool: 'amigo', text: `Melhor amigo: ${pals.map(a => a.name).join(', ')}.` });
    else todo.push({ tone: 'info', tool: 'amigo', text: 'O melhor amigo ainda não tem ficha.', action: 'Criar' });
  }

  const sys = actor?.system ?? {};
  return {
    level, classes, todo, info, relevant,
    race: items.find(i => i.type === 'race')?.name ?? '',
    origin: sys.detalhes?.origem ?? '',
    god: sys.detalhes?.divindade ?? '',
    pv: { value: num(sys.attributes?.pv?.value), max: num(sys.attributes?.pv?.max), temp: num(sys.attributes?.pv?.temp) },
    pm: { value: num(sys.attributes?.pm?.value), max: num(sys.attributes?.pm?.max) },
    attrs: Object.fromEntries(['for', 'des', 'con', 'int', 'sab', 'car'].map(k => [k, num(sys.atributos?.[k]?.value)]))
  };
}
