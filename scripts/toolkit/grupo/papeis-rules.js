/**
 * Papéis no grupo (Heróis de Arton p. 294–295) e Objetivos heroicos (p. 292–293). Regras opcionais, puras, sem Foundry.
 * Cada mudança é [chave, valor], somada como efeito ativo na ficha.
 */
export const BOOK = Object.freeze({ papeis: 'Heróis de Arton p. 294', objetivos: 'Heróis de Arton p. 292' });

const skill = (key, v = 1) => [`system.pericias.${key}.bonus`, v];
/** Papéis do jogador na mesa e o bônus do personagem. Ninguém tem mais de um. */
export const ROLES = Object.freeze({
  advogado: Object.freeze({ label: 'Advogado', task: 'Ajuda a mesa com as regras.', bonus: '+1 PM', changes: [['system.attributes.pm.bonus.total', 1]] }),
  arquivista: Object.freeze({ label: 'Arquivista', task: 'Anota nomes, lugares e acontecimentos.', bonus: '+1 em Diplomacia', changes: [skill('dipl')] }),
  bibliotecario: Object.freeze({ label: 'Bibliotecário', task: 'Guarda o que o grupo sabe do cenário.', bonus: '+1 em Conhecimento', changes: [skill('conh')] }),
  cartografo: Object.freeze({ label: 'Cartógrafo', task: 'Mapeia o terreno.', bonus: '+1 em Sobrevivência', changes: [skill('sobr')] }),
  enfermeiro: Object.freeze({ label: 'Enfermeiro', task: 'Controla PV, condições e suprimentos de cura.', bonus: '+1 em Cura', changes: [skill('cura')] }),
  estrategista: Object.freeze({ label: 'Estrategista', task: 'Controla a iniciativa e os efeitos em combate.', bonus: '+1 em Guerra', changes: [skill('guer')] }),
  teratologo: Object.freeze({ label: 'Teratólogo', task: 'Anota o que se sabe das criaturas.', bonus: '+1 em Misticismo', changes: [skill('mist')] }),
  tesoureiro: Object.freeze({ label: 'Tesoureiro', task: 'Controla o tesouro.', bonus: '+1 em Nobreza ou em um Ofício', choose: true, changes: [skill('nobr')] }),
  xerife: Object.freeze({ label: 'Xerife', task: 'Ajuda o mestre a manter o jogo andando.', bonus: '+1 em Iniciativa', changes: [skill('inic')] })
});

/** Mudanças do papel. `pick`: perícia escolhida pelo tesoureiro (Nobreza, a padrão, ou um Ofício). */
export function roleChanges(id, pick = '') {
  const role = ROLES[id];
  if (!role) return [];
  return role.choose && pick ? [skill(pick)] : role.changes;
}

/**
 * Objetivos heroicos. `benefit`: numa cena ligada ao objetivo, uma vez por aventura, até o fim da cena.
 * `penalty`: condição se a cena terminou mais longe do objetivo, até o fim da aventura, mesmo imune.
 */
const goal = (label, text, benefit, penalty, conclusion) => Object.freeze({ label, text, benefit: Object.freeze(benefit), penalty, conclusion });
export const GOALS = Object.freeze({
  desafio: goal('Desafio', 'Fazer algo só porque é muito difícil.', { text: '+2d4 PM temporários', pm: '2d4' }, 'fatigado', '+1 em dois atributos diferentes.'),
  descoberta: goal('Descoberta', 'Aprender, formular uma teoria ou desvendar um mistério.', { text: '+2 em testes de Inteligência e perícias baseadas nela', changes: [['system.modificadores.pericias.atr.int', 2]], note: 'Some +2 também no teste de Inteligência puro.' }, 'frustrado', '+1 em Inteligência e um poder geral.'),
  lideranca: goal('Liderança', 'Conquistar uma posição de destaque.', { text: '+2 em testes de Carisma e perícias baseadas nele', changes: [['system.modificadores.pericias.atr.car', 2]], note: 'Some +2 também no teste de Carisma puro.' }, 'alquebrado', '+1 em Carisma e uma estrutura ou benefício equivalente.'),
  obra: goal('Obra', 'Construir algo monumental.', { text: '+2 em testes de resistência e 1d4 PM temporários', pm: '1d4', changes: [['system.modificadores.pericias.resistencia', 2]] }, 'abalado', '+1 em Constituição e os benefícios da obra.'),
  riqueza: goal('Riqueza', 'Juntar uma fortuna em tibares.', { text: 'custo em PM das habilidades −1', onuse: [], custo: '-1', kinds: ['spell', 'power', 'attack'], note: 'O desconto aparece desmarcado na janela de uso: marque ao usar uma habilidade com custo em PM.' }, 'alquebrado', 'Uma habilidade custa −2 PM.'),
  salvacao: goal('Salvação', 'Ajudar ou resgatar alguém.', { text: '+2 na Defesa', changes: [['system.attributes.defesa.bonus', 2]] }, 'vulneravel', '+2 na Defesa e em testes de resistência e um parceiro mestre.'),
  vinganca: goal('Vingança', 'Punir quem lhe fez um grande mal.', { text: '+5 em uma rolagem de dano por rodada', onuse: [['dano', 5]], kinds: ['attack'], note: 'O bônus aparece desmarcado na janela do ataque: marque uma vez por rodada.' }, 'fraco', '+1 em Força e um poder de combate.')
});

/** Objetivo guardado na ficha: { tipo, texto, usado, penalidade, estado: 'ativo'|'concluido'|'abandonado' }. */
export function normalizeGoal(raw) {
  if (!GOALS[raw?.tipo]) return null;
  return {
    tipo: raw.tipo, texto: String(raw.texto ?? '').trim(), usado: !!raw.usado, penalidade: !!raw.penalidade,
    estado: ['concluido', 'abandonado'].includes(raw.estado) ? raw.estado : 'ativo'
  };
}
/** Pode receber o benefício agora? Devolve '' ou o motivo. */
export function benefitBlock(g) {
  if (!g) return 'Este personagem não tem objetivo heroico.';
  if (g.estado !== 'ativo') return 'O objetivo já terminou.';
  return g.usado ? 'O benefício já foi usado nesta aventura.' : '';
}
/** Nova aventura: libera o benefício e tira a penalidade. */
export const newAdventure = g => (g ? { ...g, usado: false, penalidade: false } : null);
