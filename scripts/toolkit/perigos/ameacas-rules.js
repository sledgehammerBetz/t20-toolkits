/**
 * Perigos de Ameaças de Arton (p. 195, 197 e 358–362) — regras puras: armadilhas, ambiente, fenômenos rubros, doenças e
 * maldições. Mesmo formato de perigos-rules.js, que junta tudo, e mais:
 * - `cond` com duas condições separadas por espaço ('alquebrado fatigado');
 * - `pass`: { cond, duracao, damage } de quem passa; `fail`: { damage, floor } de quem falha (`floor`: PV máximos depois);
 * - `random`: sorteia uma condição por criatura; `each`: chance (%) de cada criatura ser atingida;
 * - `lasts`: por quanto tempo repetir; `table`: outros perigos sorteados; `check`: teste de perícia no lugar da resistência;
 * - `curse`: maldição { changes, atr, turns, daily, remove }, que vira um efeito na ficha.
 */
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return Object.freeze(o); };
const save = key => (cd, effect = 'anula') => ({ key, cd, effect });
const refl = save('refl'), fort = save('fort'), vont = save('vont');
const METAL = 'Molhado ou de armadura de metal: −5 no teste.';

export const THREAT_TRAPS = deep([
  { id: 'gaiola', label: 'Armadilha de Gaiola', nd: '1/2', find: 20, disarm: 25, note: 'Prende uma criatura num quadrado de 1,5 m. Abrir: Força ou Ladinagem CD 25. Grades: RD 10, 60 PV.' },
  { id: 'runa-aceleracao', label: 'Runa de Aceleração', nd: '1', save: fort(20, 'metade'), find: 20, disarm: 20, magic: true, note: 'Alcance curto. Arremessa 9 m na direção do movimento; quem passa, 4,5 m. Bater em algo sólido: 1d6 de impacto a cada 1,5 m percorrido (dispare Queda com essa distância).' },
  { id: 'gas-putrido', label: 'Gás Pútrido', nd: '2', save: fort(20, 'parcial'), cond: 'enjoado', duracao: 'cena', pass: { cond: 'enjoado', duracao: '1d4 rodadas' }, find: 25, disarm: 25, note: 'Alcance curto. Quem passa fica enjoado por 1d4 rodadas.' },
  { id: 'piso', label: 'Piso Eletrificado', nd: '2', damage: '6d6[eletricidade]', save: fort(20, 'metade'), find: 25, disarm: 20, note: `Quadrado de 3 m. ${METAL}` },
  { id: 'jato', label: 'Jato de Chamas', nd: '3', damage: '6d6[fogo]', save: refl(25, 'metade'), cond: 'emchamas', duracao: 'permanente', find: 25, disarm: 25, note: 'Linha de 6 m.' },
  { id: 'oxxdon', label: 'Extrato de Oxxdon', nd: '5', save: refl(25), find: 20, disarm: 20, note: 'Nuvem de 3 m de raio. Quem falha perde os objetos de metal. Construto de metal: perde 4d12 PV e fica exausto até ser reparado (Fortitude CD 25: metade e fatigado).' },
  { id: 'mina', label: 'Mina Terrestre', nd: '5', damage: '12d6[impacto]', save: refl(25), find: 25, disarm: 25, note: 'Esfera de 3 m.' },
  { id: 'runa-teletransporte', label: 'Runa de Teletransporte', nd: '5', save: vont(20), find: 25, disarm: 20, magic: true, note: 'Uma criatura a até 3 m vai parar numa superfície sólida e livre em alcance médio.' },
  { id: 'simbolo-anulacao', label: 'Símbolo da Anulação', nd: '5', save: vont(25), find: 25, disarm: 20, magic: true, note: 'Alcance curto. Magias são dissipadas e itens mágicos ficam mundanos por 1d6 rodadas.' },
  { id: 'gorgona', label: 'Estátua de Górgona', nd: '9', save: refl(25), cond: 'petrificado', duracao: 'permanente', find: 25, disarm: 25, note: 'Cone de 9 m.' },
  { id: 'runa-desintegracao', label: 'Runa de Desintegração', nd: '10', save: fort(30, 'parcial'), fail: { damage: '10d12[essencia]' }, pass: { damage: '2d12[essencia]' }, find: 30, disarm: 30, magic: true, note: 'Uma criatura em alcance curto. Falhou: 10d12; passou: 2d12. Com 0 PV ou menos, vira pó.' },
  { id: 'sussurro', label: 'Sussurro de Sszzaas', nd: '13', save: vont(30), find: 30, disarm: 30, magic: true, note: 'Uma criatura em alcance curto só faz ações hostis contra os aliados. Novo teste no fim de cada rodada encerra. Encantamento.' }
]);

export const THREAT_HAZARDS = deep([
  { id: 'ar-saturado', label: 'Ar saturado', per: 'dia', track: { key: 'fort', cd: 15, step: 0, stages: [{ cond: 'alquebrado fatigado' }], hold: true }, note: 'Calor e frio causam +1d6 de dano, e o descanso fica uma categoria pior. Metabolismo.' },
  { id: 'dejetos', label: 'Dejetos alquímicos', damage: '4d4[acido]', save: fort(20, 'metade'), random: ['abalado', 'alquebrado', 'cego', 'enjoado', 'fatigado', 'lento'], duracao: '1 dia', note: 'Quem falha sofre também uma condição sorteada, por um dia.' },
  { id: 'eletricidade', label: 'Eletricidade (rodada)', damage: '2d6x[eletricidade]', save: fort(20, 'metade'), cond: 'atordoado', duracao: '1 rodada', note: `Cada 6 rola mais um dado. ${METAL}` },
  { id: 'lodo', label: 'Lodo negro (rodada)', save: fort(35, 'parcial'), pass: { damage: '10d12[perda]' }, fail: { damage: '10d12[perda]', floor: -10 }, note: 'Quem passa perde 10d12 PV; quem falha, isso ou fica com −10 PV, o que for pior. Imersão total mata.' },
  { id: 'rio-congelado', label: 'Rio congelado', check: { key: 'acro', cd: 15 }, note: 'À metade do deslocamento não há teste. CD 15 ao andar normal, correr ou investir; ao sofrer dano no gelo, a CD é o dano. Quem falha escorrega ou afunda.' },
  { id: 'rio-agua', label: 'Rio congelado: na água (rodada)', damage: '2d4[frio]', note: 'Atletismo CD 15 e uma ação de movimento para sair pelo buraco; quem falha é arrastado para baixo do gelo. Abrir um buraco: 20 de dano. Fora da água, vale o Frio até se aquecer.' }
]);

/** Fenômenos rubros: a cada hora em área de Tormenta. O primeiro sorteia; os outros dá para repetir a cada rodada. */
export const RED_PHENOMENA = deep([
  { id: 'rubro', label: 'Fenômeno rubro (sorteio por hora)', table: true, note: 'Conhecimento ou Sobrevivência CD 35: identifica e tem 1 rodada para se preparar. Ignoram imunidades que não sejam contra a Tormenta.' },
  { id: 'rubro-neblina', label: 'Neblina venenosa (rodada)', damage: '8d4[perda]', lasts: '2d4 rodadas', note: 'Camuflagem leve a 1,5 m e total além disso. Itens expostos ficam avariados. A perda continua por 1 rodada depois de sair. Vento forte dispersa.' },
  { id: 'rubro-labaredas', label: 'Labaredas infernais (rodada)', damage: '5d6[fogo] + 5d6[trevas]', save: refl(35, 'metade'), each: 50, lasts: '1d4 rodadas, além desta', note: '50% de chance de atingir cada um.' },
  { id: 'rubro-chuva', label: 'Chuva ácida (rodada)', damage: '4d8[acido]', lasts: '2d4 rodadas', note: 'O dano continua por 1 rodada depois de se abrigar.' },
  { id: 'rubro-temperatura', label: 'Temperaturas implacáveis', per: 'minuto', track: { key: 'fort', cd: 25, step: 1, damage: '2d6[fogo] + 2d6[frio]' }, lasts: '2d4 minutos', note: 'O dano só se cura no fim do fenômeno.' },
  { id: 'rubro-raio', label: 'Tempestade elétrica (rodada)', damage: '10d8[acido] + 10d8[eletricidade]', save: refl(35, 'metade'), one: true, manaOn: 8, lasts: '2d4 rodadas', note: 'Atinge um personagem aleatório.' },
  { id: 'rubro-pesadelos', label: 'Pesadelos reais', per: 'turno', track: { key: 'vont', cd: 35, step: 0, entry: 'apavorado', damage: '6d8[psiquico]', pm: '1d6', cure: 2 }, note: 'Acaba com dois testes seguidos. Medo.' }
]);
const PHENOMENA = Object.freeze({ 2: 'rubro-neblina', 3: 'rubro-labaredas', 4: 'rubro-chuva', 5: 'rubro-temperatura', 6: 'rubro-raio', 7: 'rubro-pesadelos' });

/** Sorteio do fenômeno: 1 no d8 são dois, com 1d6+1. `d(n)`: dado de n lados. Devolve ids ([]: nenhum). */
export function redPhenomena(d) {
  const n = d(8);
  return (n === 1 ? [d(6) + 1, d(6) + 1] : [n]).map(x => PHENOMENA[x]).filter(Boolean);
}

const disease = (id, label, via, cd, stages, extra = {}) => ({ id: `doenca-${id}`, label, via, per: 'dia', disease: true, track: { key: 'fort', cd, step: 0, stages, cure: 2, ...extra } });
const cond = (id, note = '') => ({ cond: id, ...(note ? { note } : {}) });
const attribute = name => ({ note: `Perde 1 de ${name} para sempre (só uma vez por doença).` });
const HELD = 'Os PM e PV perdidos só voltam depois da cura.';
export const THREAT_DISEASES = deep([
  disease('alergia', 'Alergia elemental', 'Contato e ingestão', 25, [{ note: 'Vulnerável ao tipo de energia.' }, { note: 'E perde 1 PM quando sofre dano desse tipo.' }, { note: 'E sofre uma condição com esse dano. Ácido: vulnerável; eletricidade: ofuscado; fogo: em chamas; frio: lento; luz: cego; trevas: recupera metade dos PV.' }]),
  disease('descompressao', 'Descompressão etérea', 'Contato', 20, [cond('esmorecido'), { pm: '2d10', note: 'Esses PM só voltam depois da cura.' }]),
  disease('carnical', 'Febre do carniçal', 'Contato', 15, [cond('fraco'), cond('enjoado'), { note: 'A doença mata. Volta como carniçal na próxima meia-noite.' }]),
  disease('necrotica', 'Febre necrótica', 'Contato', 20, [cond('fraco'), cond('debilitado'), { note: 'A doença mata. Vira zumbi em três dias.' }]),
  disease('fluxo', 'Gripe do fluxo', 'Inalação', 25, [cond('esmorecido'), { note: 'Não pode sustentar magias até a cura.' }, attribute('Sabedoria')]),
  disease('escarlate', 'Infecção escarlate', 'Contato', 20, [{ damage: '1d12[perda]' }, { damage: '2d12[perda]' }, attribute('Carisma'), { note: 'A doença mata. Volta como infecto no dia seguinte.' }]),
  disease('nausea', 'Náusea antinatural', 'Contato', 25, [{ damage: '1d12[perda]', pm: '1d4', note: HELD }, { damage: '2d12[perda]', pm: '2d4', note: HELD }, { note: 'Expele um enxame infernal, e a doença recomeça.' }], { loop: true }),
  disease('mumia', 'Podridão da múmia', 'Contato', 20, [cond('lento'), cond('fatigado'), cond('exausto'), attribute('Constituição'), { note: 'A doença mata.' }], { magicOnly: true }),
  disease('praga', 'Praga Coral', 'Contato e inalação', 35, [cond('fraco'), cond('debilitado'), cond('debilitado', 'Perde 1 de Força, Constituição e Carisma (cumulativo; só Desejo ou Intervenção Divina devolvem). Atributo em −5: vira um monstro.')], { magicOnly: true, cureNote: 'nenhuma conhecida; passar só segura a doença naquele dia' }),
  disease('pulmao', 'Pulmão em brasa', 'Inalação', 20, [cond('fatigado'), cond('exausto'), { note: 'Morre numa explosão: 6d6 de fogo em todos a até 3 m.' }]),
  disease('rinite', 'Rinite feérica', 'Inalação', 20, [{ note: 'Vulnerável a magia.' }, cond('alquebrado', 'E vulnerável a magia.'), cond('alquebrado', 'E vulnerável a magia. Efeito mágico deixa enjoado por 1 rodada.')]),
  disease('tremedeira', 'Tremedeira desastrada', 'Inalação', 20, [cond('fatigado'), cond('exausto'), cond('exausto', 'A cada ataque, 1 em 1d4 deixa a arma cair.')])
]);

const skills = (keys, value) => keys.map(key => ({ key: `system.pericias.${key}.bonus`, value }));
/** Maldições. Sem `save`, recai direto. A CD de referência é a de quem lançou (criatura) ou a que o mestre escolher. */
export const CURSES = deep([
  { id: 'maldicao-licantropia', label: 'Licantropia', save: fort(22), askCd: true, curse: { text: 'Só humanoides. Ao presenciar violência física, transforma-se na noite seguinte e caça até o amanhecer, sem lembrar de nada. Quem sabe da maldição pode resistir: dispare Licantropia (noite) no Painel do Mestre.', remove: 'Purificação com o aprimoramento que dissipa efeitos, ou outro efeito que remova maldições (Bestiário de Arton p. 109).' }, note: 'Mordida de licantropo. CD da ficha do lobisomem.' },
  { id: 'licantropia-noite', label: 'Licantropia (noite)', per: 'dia', track: { key: 'vont', cd: 25, step: 5, stages: [{ note: 'Transforma-se esta noite e caça até o amanhecer.' }], reset: true }, note: 'Depois de presenciar violência. Quem atacou ou foi atacado sofre −5 no teste. Falhar volta a CD para 25.' },
  { id: 'maldicao-teriantropia', label: 'Teriantropia', save: fort(16), askCd: true, curse: { text: 'Só humanoides, pela mordida de um teriantropo. Guepardomen e selakomem: transforma-se em noite de lua cheia e volta ao amanhecer. Ratosomem: fica na forma híbrida e volta a ser humano sob o sol, sem lembrar do que fez. Para lembrar do que fez transformado: Vontade CD 30 (devoto de Tenebra, +5). Reconhecer a maldição sem ver a mudança: Religião CD 30.', remove: 'Purificação com +7 PM (Dragão Brasil #197 p. 27).' } },
  { id: 'maldicao-conhecimento', label: 'Conhecimento Proibido', save: vont(25), askCd: true, cond: 'confuso', duracao: 'cena', curse: { daily: ['Sabedoria', 'Carisma'], text: 'Perde 1 de Sabedoria ou Carisma por dia, para sempre. Em −5, vira um monstro.', remove: 'ritual de um clérigo de Tanna-Toh com Dispersar as Trevas e T$ 1.000.' } },
  { id: 'maldicao-allihanna', label: 'Fúria de Allihanna', save: vont(25), askCd: true, curse: { text: 'Animais e devotos de Allihanna são hostis e recebem +5 em testes e dano contra a vítima. Ambientes naturais: terreno difícil, −5 em Acrobacia e Atletismo e descanso dois níveis pior.', remove: 'perdão de um clérigo ou druida de Allihanna que lance magias de 4º círculo.' } },
  { id: 'maldicao-bardo', label: 'Maldição do Bardo', save: vont(25), askCd: true, curse: { atr: true, text: 'Todos os atributos valem 0 para perícias (já descontado na ficha) e para a CD das habilidades (desconte à mão).', remove: 'vencer a alma do bardo em dois de três testes opostos de Atuação, uma tentativa por aventura.' } },
  { id: 'maldicao-mortuaria', label: 'Mortuária', save: vont(25), askCd: true, curse: { changes: [{ key: 'system.tracos.resistencias.trevas.vulnerabilidade', value: 'true', mode: 5 }, { key: 'system.tracos.resistencias.trevas.imunidade', value: 'false', mode: 5 }, { key: 'system.tracos.resistencias.trevas.base', value: '0', mode: 5 }], text: 'Vulnerável a trevas, no lugar de qualquer imunidade ou redução. Trevas não curam mais.', remove: 'destruir a mortalha, ou Dispersar as Trevas sobre os restos do dono da tumba (ritual de 1 hora, T$ 1.000).' } },
  { id: 'maldicao-tibar', label: 'Toque de Tibar', save: vont(25), askCd: true, curse: { changes: [{ key: 'system.modificadores.ataque.geral', value: '-2' }, { key: 'system.modificadores.dano.geral', value: '-2' }], armor: -2, text: 'O que veste ou empunha vira pirita: −2 em ataque e dano com armas, −2 na Defesa por armadura e por escudo, −2 nos testes com itens gerais (este à mão).', remove: 'reparar o crime contra Tibar.' } },
  { id: 'maldicao-hyninn', label: 'Lágrimas de Hyninn', curse: { changes: skills(['acro', 'enga', 'furt', 'ladi'], '-10'), text: 'Não consegue mentir. −10 em Acrobacia, Enganação, Furtividade e Ladinagem.', remove: 'Rito de Penitência por um clérigo de Khalmyr, com prova de arrependimento.' } },
  { id: 'maldicao-caos', label: 'Maldição do Caos', curse: { turns: ['esmorecido', 'doente', 'debilitado lento', 'cego'], text: 'Efeito de Rogar Maldição sorteado em 1d4; sorteie de novo a cada aventura.', remove: 'Rito de Penitência por um clérigo de Nimb. Ou não.' } }
]);
/** O que cada resultado da Maldição do Caos quer dizer. */
export const CHAOS = Object.freeze(['Debilidade: esmorecido, não fala nem lança magias.', 'Doença: contrai uma doença escolhida pelo mestre, já na primeira etapa.', 'Fraqueza: debilitado e lento.', 'Isolamento: perde um dos sentidos, escolhido pelo mestre (cego por padrão).']);

/**
 * Mudanças que a maldição põe na ficha. `atributos`: { for: 3, ... }; `armor`/`shield`: usa armadura, escudo.
 * Na Maldição do Bardo cada atributo é descontado das perícias dele (quem tem atributo negativo ganha).
 */
export function curseChanges(h, { atributos = {}, armor = false, shield = false } = {}) {
  const c = h.curse, out = (c.changes ?? []).map(x => ({ mode: 2, ...x }));
  if (c.atr) for (const [k, v] of Object.entries(atributos)) if (Number(v)) out.push({ key: `system.modificadores.pericias.atr.${k}`, mode: 2, value: String(-Number(v)) });
  const pieces = (armor ? 1 : 0) + (shield ? 1 : 0);
  if (c.armor && pieces) out.push({ key: 'system.attributes.defesa.bonus', mode: 2, value: String(c.armor * pieces) });
  return out;
}
