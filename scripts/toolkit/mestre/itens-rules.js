/**
 * Itens inteligentes (Heróis de Arton p. 269–270) e itens amaldiçoados (p. 271–273). Regras puras, sem Foundry.
 */
import { rollToValue } from '../core/table-rules.js';

export const BOOK = Object.freeze({ inteligente: 'Heróis de Arton p. 269', maldicao: 'Heróis de Arton p. 271' });
export const TIERS = Object.freeze({
  menor: Object.freeze({ label: 'Menor', level: 9, ego: 5 }), medio: Object.freeze({ label: 'Médio', level: 13, ego: 10 }),
  maior: Object.freeze({ label: 'Maior', level: 17, ego: 15 }), artefato: Object.freeze({ label: 'Artefato', level: 20, ego: 20 })
});

const at = (table, n) => table.find(([max]) => n <= max)?.[1] ?? table.at(-1)[1];
/** Tabela 3-13, três rolagens separadas: atributos, sentidos e comunicação, e quantos poderes. */
const MODS = [[25, [-1, 0, -2]], [50, [0, 1, -1]], [75, [1, 2, 0]], [90, [2, 3, 1]], [100, [3, 4, 2]]];
const SENSES = [[50, 'visão e audição normais'], [75, 'visão no escuro'], [90, 'percepção às cegas (curto)'], [100, 'percepção às cegas (médio)']];
const SPEECH = [[50, ['empatia', 0]], [90, ['fala', 1]], [100, ['telepatia', 2]]];
const COUNTS = [[25, [1, 0]], [50, [2, 0]], [75, [2, 1]], [90, [3, 1]], [100, [3, 2]]];
const cast = name => `lança ${name}`, skills = names => `treinado em ${names}`;
/** Tabela 3-14. */
export const MINOR = Object.freeze([[10, cast('Adaga Mental')], [15, cast('Bênção (só no usuário)')], [19, cast('Compreensão')], [22, cast('Controlar Plantas')], [26, cast('Criar Ilusão')],
  [31, cast('Disfarce Ilusório')], [33, cast('Escuridão')], [36, cast('Hipnotismo')], [40, cast('Visão Mística')], [45, cast('Vitalidade Fantasma')], [55, skills('Conhecimento e Religião')],
  [65, skills('Diplomacia e Nobreza')], [75, skills('Enganação e Jogatina')], [80, skills('Intimidação e Sobrevivência')], [90, skills('Intuição e Percepção')], [100, skills('Misticismo')]]);
export const MAJOR = Object.freeze([[8, cast('Augúrio')], [14, cast('Campo de Força')], [20, cast('Círculo da Justiça')], [26, cast('Condição')], [31, cast('Controlar Fogo')], [40, cast('Curar Ferimentos')],
  [45, cast('Desespero Esmagador')], [50, cast('Globo da Verdade de Gwen')], [55, cast('Ligação Telepática')], [60, cast('Localização')], [65, cast('Purificação')], [75, cast('Raio Solar')],
  [80, cast('Soco de Arsenal')], [85, cast('Sopro das Uivantes')], [90, cast('Velocidade')], [100, '+1 em um atributo do usuário']]);
const ATTRS = ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma'];

/** Sorteia um item inteligente. `die(lados)` devolve 1 a `lados`. Poder repetido é rolado de novo. */
export function smartItem(tier, die) {
  const t = TIERS[tier];
  if (!t) throw new Error(`Categoria desconhecida: ${tier}. Use: ${Object.keys(TIERS).join(', ')}.`);
  const mods = at(MODS, die(100));
  const attrs = mods.map(m => rollToValue(die(6) + die(6) + die(6)) + m);
  const senses = at(SENSES, die(100)), [speech, speechEgo] = at(SPEECH, die(100)), [minor, major] = at(COUNTS, die(100));
  const powers = [];
  const draw = (table, n) => { for (let got = 0, tries = 0; got < n && tries < 500; tries++) { const p = at(table, die(100)); if (!powers.includes(p)) { powers.push(p); got++; } } };
  draw(MINOR, minor);
  draw(MAJOR, major);
  const sum = attrs.reduce((a, b) => a + b, 0);
  return {
    tier, label: t.label, level: t.level, int: attrs[0], sab: attrs[1], car: attrs[2], senses, speech,
    powers: powers.map(p => (p.startsWith('+1') ? `+1 em ${ATTRS[die(6) - 1]} do usuário` : p)),
    pm: Math.max(0, t.level + sum), ego: t.ego + sum + minor + major * 2 + speechEgo
  };
}

/**
 * Maldições: `kind` arma ou outro (armaduras, escudos e acessórios). `changes`: a parte que vira efeito no portador;
 * `slots`: espaços a mais. O resto o mestre lembra pelo cartão.
 */
const curse = (id, label, kind, text, extra = {}) => Object.freeze({ id, label, kind, text, ...extra });
export const CURSES = Object.freeze([
  curse('acalentadora', 'Acalentadora', 'arma', 'Acertar um inimigo com uma condição negativa remove essa condição.'),
  curse('avarenta', 'Avarenta', 'arma', 'O dano causado cai para o múltiplo de 10 mais próximo, para baixo.'),
  curse('bailarina', 'Bailarina', 'arma', 'Mover-se em combate exige Atuação (CD 10 + nível), e o deslocamento cai à metade.'),
  curse('carente', 'Carente', 'todos', 'Mesmo com Purificação, o item volta em 1d4 rodadas. Lendas e Histórias revela como se livrar dele.'),
  curse('frustrante', 'Frustrante', 'arma', 'Errar um ataque deixa frustrado e depois esmorecido. Só um crítico com a arma tira cada condição.'),
  curse('hesitante', 'Hesitante', 'arma', 'Um crítico precisa ser confirmado com outro ataque; se errar, vira acerto normal.'),
  curse('indecisa', 'Indecisa', 'arma', 'Com mais de um inimigo, o alvo da rodada é sorteado.'),
  curse('isenta', 'Isenta', 'arma', 'Toda condição negativa causada a um inimigo também atinge o portador.'),
  curse('mendicante', 'Mendicante', 'arma', 'Cada ataque custa T$ 1, ou 1 TO se usar uma habilidade com a arma.'),
  curse('preguicosa', 'Preguiçosa', 'arma', 'Só ataca em rodadas alternadas, e nas outras não há outro tipo de ataque.'),
  curse('procriatura', 'Pró-Criatura', 'arma', 'Contra um tipo de criatura, o dano vira cura.'),
  curse('pueril', 'Pueril ou Idosa', 'arma', 'A cada combate, o portador rejuvenesce ou envelhece um ano.'),
  curse('temeraria', 'Temerária', 'arma', '−2 na Defesa.', { changes: [['system.attributes.defesa.bonus', -2]] }),
  curse('tragica', 'Trágica', 'arma', 'Nas falhas críticas, role duas vezes e o mestre fica com a pior. Sem essa regra na mesa, vale para o portador.'),
  curse('vaidosa', 'Vaidosa', 'arma', 'Uma hora de bajulação por dia, ou o portador não ataca de forma alguma.'),
  curse('amargo', 'Amargo', 'outro', 'Vontade CD 20 para usar item ingerido e, a cada dia, para se alimentar.'),
  curse('antipatico', 'Antipático', 'outro', 'NPCs que o conhecem têm atitude uma categoria pior.'),
  curse('cetico', 'Cético', 'outro', 'Lançar magia exige Misticismo ou Religião contra a CD dela; se falhar, os PM se perdem.'),
  curse('conspurcador', 'Conspurcador', 'outro', 'Consumíveis de magia divina que ele toca perdem as propriedades.'),
  curse('desastrado', 'Desastrado', 'outro', 'Mover-se em combate exige Acrobacia (CD 10 + nível) para não cair.'),
  curse('desengoncado', 'Desengonçado', 'outro', 'Ocupa 2 espaços a mais.', { slots: 2 }),
  curse('desleixado', 'Desleixado', 'outro', '−5 em perícias baseadas em Carisma.', { changes: [['system.modificadores.pericias.atr.car', -5]] }),
  curse('docontra', 'Do Contra', 'outro', 'Precisa resistir às magias dos aliados (Vontade), sem falhar de propósito.'),
  curse('esfomeado', 'Esfomeado', 'outro', 'Come o dobro por dia e gasta duas unidades de cada item ingerido.'),
  curse('exaustivo', 'Exaustivo', 'outro', 'Habilidades custam +1 PM.', { changes: [['system.modificadores.custoPM', 1]] }),
  curse('fotofobico', 'Fotofóbico', 'outro', 'Fica ofuscado em iluminação normal e não enxerga melhor no escuro.'),
  curse('ignorante', 'Ignorante', 'outro', 'Todo teste exige antes um teste de Inteligência (CD 10 + nível).'),
  curse('maroto', 'Maroto', 'outro', 'O item sacado é sorteado entre os que carrega.'),
  curse('modesto', 'Modesto', 'outro', 'Na perícia de maior bônus (menos Luta e Pontaria), role dois dados e use o pior.'),
  curse('perdulario', 'Perdulário', 'outro', 'Perde 10% do dinheiro por semana ou, sem dinheiro, um item.'),
  curse('surrupiado', 'Surrupiado', 'outro', 'Parece roubado de alguém importante do lugar.')
]);
export const MAX_CURSES = 3;
/** Maldições que cabem no item (arma, ou armadura, escudo e acessório). */
export const cursesFor = type => CURSES.filter(c => c.kind === 'todos' || c.kind === (type === 'arma' ? 'arma' : 'outro'));
