/**
 * Painel de automações — regras puras (sem Foundry).
 * Lê os contadores que as automações guardam na ficha (flags do Toolkit) e monta as linhas do painel:
 * o que vale agora, com uma linha de ajuda por automação, e o que dá para corrigir ou encerrar.
 * Cada linha tem uma chave (`key`) que diz onde gravar: "poderes.sangue", "combo.<token>", "venenos.<id>",
 * "efeito.<id>", etc. `editState` aplica a correção num estado e devolve o novo.
 */

export const HELP = Object.freeze({
  devocao: 'Violar as Obrigações & Restrições zera os PM e prende a recuperação até o dia seguinte; de novo na mesma aventura, até uma penitência de T$ 100 por nível ou uma missão sagrada (JdA p. 96 e 122).',
  poderes: 'Marca da Presa, Sangue dos Inimigos, Sanguinário, Sequência de Golpes e Estudar o Adversário: valem até a cena ou o combate mudar. Corrija um número se a mesa decidiu diferente.',
  combo: 'Combinações do Lutador: contagem por oponente; zera se passar uma rodada sem acertar uma Combinação nele.',
  golpe: 'Golpe Pessoal: PM gastos na rodada (limite por rodada), PM do Sifão na cena e acertos do Sequencial.',
  venenos: 'Venenos com perda de PV por rodada: rodadas que faltam. Zerar encerra o veneno; curar a condição envenenado encerra todos.',
  efeitos: 'Efeitos temporários que o Toolkit pôs na ficha (Combinações, Baluarte, auras, Golpe Pessoal). Encerrar apaga o efeito.',
  magias: 'Magias com duração que este personagem lançou. Encerrar apaga os efeitos e o molde da magia em todos os alvos. Sustentadas pedem 1 PM no início de cada turno.',
  usos: 'Poderes com limite por rodada, cena ou dia: usos gastos no período atual. Zera sozinho quando o período muda; troque o número para corrigir.'
});

const num = v => Math.max(0, Math.floor(Number(v) || 0));

/** Efeito temporário do Toolkit (não os efeitos de uso fixos dos poderes e da janela). */
export function isTempEffect(e, moduleId = 't20-toolkit') {
  const f = e?.flags?.[moduleId] ?? {};
  if (f.poder || f.janela) return false;
  return !!(f.expira || f.combo || f.baluarte || f.aura || f.auraCopia);
}

/**
 * Linhas do painel.
 * @param {object} o
 *   poderes, combo, golpe: estados já lidos (frescos para a cena atual); venenos: lista ativa
 *   effects: [{ id, name, flags, disabled }]; name(id): nome de um token pelo id; item(id): nome de um item
 * @returns {Array<{ id, title, help, rows: Array<{ key, label, value, number?:boolean, clear?:string }> }>}
 */
export function panelSections({ poderes = {}, combo = {}, golpe = {}, golpeKeys = {}, venenos = [], effects = [], magias = [], usos = [], devocao = [], name = id => id, item = id => id, moduleId = 't20-toolkit' } = {}) {
  const out = [];
  const m = magias.map(x => ({ key: `magia.${x.id}`, label: x.name, value: x.duracao || 'ativa', clear: 'Encerrar' }));
  if (m.length) out.push({ id: 'magias', title: 'Magias ativas', help: HELP.magias, rows: m });
  const u = usos.map(x => ({ key: `uso.${x.id}`, label: `${x.name} (${x.max} por ${x.per})`, value: num(x.used), number: true }));
  if (u.length) out.push({ id: 'usos', title: 'Usos limitados', help: HELP.usos, rows: u });
  if (devocao.length) out.push({ id: 'devocao', title: 'Devoção', help: HELP.devocao, rows: devocao });
  const p = [];
  if (poderes.marca?.targets?.length) {
    p.push({ key: 'poderes.marca', label: 'Marca da Presa', value: poderes.marca.targets.map(name).join(', '), clear: 'Esquecer a presa' });
    p.push({ key: 'poderes.marca.aumentos', label: 'PM a mais na marca (Espreitar)', value: num(poderes.marca.aumentos), number: true });
  }
  if (poderes.sangue !== undefined) p.push({ key: 'poderes.sangue', label: 'Sangue dos Inimigos', value: num(poderes.sangue), number: true });
  if (poderes.sanguinario !== undefined) p.push({ key: 'poderes.sanguinario', label: 'Sanguinário', value: num(poderes.sanguinario), number: true });
  if (poderes.sequencia?.n) p.push({ key: 'poderes.sequencia.n', label: `Sequência de Golpes (contra ${name(poderes.sequencia.target)})`, value: num(poderes.sequencia.n), number: true });
  for (const [id, n] of Object.entries(poderes.estudar ?? {})) p.push({ key: `poderes.estudar.${id}`, label: `Estudar o Adversário (contra ${name(id)})`, value: num(n), number: true });
  if (poderes.furtivo) p.push({ key: 'poderes.furtivo', label: 'Ataque Furtivo', value: 'já usado nesta rodada', clear: 'Liberar' });
  if (poderes.abate) p.push({ key: 'poderes.abate', label: 'Tiro de Abate', value: 'mirou neste turno', clear: 'Tirar' });
  if (p.length) out.push({ id: 'poderes', title: 'Poderes', help: HELP.poderes, rows: p });

  const c = Object.entries(combo.targets ?? {}).filter(([, e]) => num(e?.count)).map(([id, e]) => ({ key: `combo.targets.${id}.count`, label: `Contagem contra ${name(id)}`, value: num(e.count), number: true }));
  if (c.length) out.push({ id: 'combo', title: 'Combinações', help: HELP.combo, rows: c });

  const g = [];
  if (golpe.round && golpe.round.key === golpeKeys.round) g.push({ key: 'golpe.round', label: 'PM do Golpe nesta rodada', value: num(golpe.round.spent), clear: 'Zerar' });
  if (golpe.sifao && golpe.sifao.key === golpeKeys.scene) g.push({ key: 'golpe.sifao', label: 'Sifão: PM ganhos na cena', value: num(golpe.sifao.gained), clear: 'Zerar' });
  for (const [id, s] of Object.entries(golpe.seq ?? {})) if (s?.key === golpeKeys.scene && num(s.hits)) g.push({ key: `golpe.seq.${id}`, label: `Sequencial (${item(id)})`, value: `${num(s.hits)} acerto(s)`, clear: 'Zerar' });
  if (g.length) out.push({ id: 'golpe', title: 'Golpe Pessoal', help: HELP.golpe, rows: g });

  const v = venenos.map(x => ({ key: `venenos.${x.id}`, label: `${x.name} (${x.formula})`, value: num(x.rounds), number: true, clear: 'Encerrar' }));
  if (v.length) out.push({ id: 'venenos', title: 'Venenos', help: HELP.venenos, rows: v });

  const e = effects.filter(x => isTempEffect(x, moduleId)).map(x => ({ key: `efeito.${x.id}`, label: x.name, value: x.disabled ? 'desligado' : 'ativo', clear: 'Encerrar' }));
  if (e.length) out.push({ id: 'efeitos', title: 'Efeitos temporários', help: HELP.efeitos, rows: e });
  return out;
}

/**
 * Corrige um estado. `path` sem o prefixo do grupo ("sangue", "marca", "estudar.tok1", "targets.tok1.count").
 * `value` null apaga; número vira inteiro ≥ 0. Devolve um estado novo.
 */
export function editState(state, path, value) {
  const s = structuredClone(state ?? {});
  const parts = String(path).split('.').filter(Boolean);
  if (!parts.length) return s;
  let node = s;
  for (const k of parts.slice(0, -1)) {
    if (!node[k] || typeof node[k] !== 'object') node[k] = {};
    node = node[k];
  }
  const last = parts.at(-1);
  if (value === null || value === undefined) delete node[last];
  else node[last] = num(value);
  return s;
}

/** Venenos depois de corrigir as rodadas de um (0 ou null tira da lista). */
export function editPoisons(list = [], id, rounds) {
  const n = rounds === null || rounds === undefined ? 0 : num(rounds);
  return n ? list.map(v => (v.id === id ? { ...v, rounds: n } : v)) : list.filter(v => v.id !== id);
}
