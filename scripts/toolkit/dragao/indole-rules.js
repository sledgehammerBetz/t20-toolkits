/**
 * Índole (Dragão Brasil #193 p. 34–38), regra opcional: reserva de pontos de quem age conforme a visão de mundo do
 * personagem. Superação de complicação (Heróis de Arton p. 287; saiu antes na DB #206), epitáfio (DB #174 p. 40) e PM por interpretação (DB #164 p. 24).
 * Funções puras, sem Foundry.
 */
import { tier } from './opcionais-rules.js';

export const BOOK = Object.freeze({
  indole: 'Dragão Brasil 193 p. 34–38', superacao: 'Heróis de Arton p. 287', epitafio: 'Dragão Brasil 174 p. 40–41', interpretacao: 'Dragão Brasil 164 p. 24'
});

/** `penal`: [valor, ...perícias] que o tabu tira na ficha. O resto do tabu é da mesa. */
const I = (label, tabu, violacoes, virtudes, especial, penal = null) => Object.freeze({ label, tabu, violacoes, virtudes, especial, penal });
export const INDOLES = Object.freeze({
  akzath: I('Akzath', 'Nunca repete um teste nem rola de novo um dado de dano. Só pode ser devoto de Thwor.',
    ['Impedir uma mudança, mesmo para pior.', 'Agir contra o Mundo Como Deve Ser e seus defensores.', 'Escolher 0, 10 ou 20 num teste.'],
    ['Tirar exatamente a CD num teste, sem gastar Akzath.', 'Falhar num teste relevante com modificador maior que as penalidades.', 'Passar num teste relevante com penalidade maior que o modificador.'],
    'Num teste, joga o dado sem bônus nem penalidade: se o resultado for igual ou menor que os pontos gastos, passa e recupera os pontos gastos +1.'),
  bravura: I('Bravura', 'Sob efeito de medo, não pode se afastar da fonte: se for se mover, tem de se aproximar.',
    ['Recusar o pedido de ajuda de um inocente.', 'Recuar ou fugir de uma ameaça.', 'Roubar, matar ou fazer mal a um inocente.'],
    ['Salvar a vida de um inocente ou companheiro.', 'Completar uma aventura sem receber recompensa.', 'Poupar a vida de um inimigo ou rival.'],
    'Se não estiver com medo, dá imunidade a medo até o fim da cena a quem escolher em alcance curto, incluindo você.'),
  honra: I('Honra', '−2 em Enganação, Furtividade e Ladinagem.',
    ['Atacar um adversário indefeso ou rendido.', 'Abandonar ou trair companheiros.', 'Desobedecer a seu superior, mestre ou senhor.'],
    ['Arriscar a vida por um inocente, pela honra ou pelo clã.', 'Poupar a vida de um inimigo por compaixão.', 'Honrar uma dívida antiga ou devolver um favor.'],
    'Ao morrer, continua vivo até o fim da cena, imune a inconsciente, e escolhe um inimigo. Se não o derrotar na cena, abandona a Honra para sempre ou comete seppuku.', [-2, 'enga', 'furt', 'ladi']),
  instinto: I('Instinto', '−5 em Guerra, Jogatina e Pilotagem. Só pode ser devoto de Allihanna, Megalokk ou Oceano.',
    ['Caçar ou desmatar por outro motivo que não a subsistência.', 'Usar uma engenhoca.', 'Morar numa metrópole.'],
    ['Ajudar ou salvar uma forma de vida não humanoide.', 'Descobrir algo relevante por meio da natureza.', 'Decidir pelo instinto em vez da lógica mais óbvia.'],
    'Num descanso ao relento, melhora a condição do descanso do grupo em um passo, e cada ponto gasto conta como 1 nível a mais na recuperação de PV e PM.', [-5, 'guer', 'joga', 'pilo']),
  lamento: I('Lamento', '−2 em Diplomacia e Vontade. Não pode ser devoto.',
    ['Aceitar elogios ou gestos de afeto.', 'Aceitar de bom grado os louros de uma vitória.', 'Permitir-se sorrir.'],
    ['Contar a tragédia da sua perda aos companheiros.', 'Afogar as mágoas numa atividade prazerosa.', 'Debulhar-se em lágrimas.'],
    'Ao ser alvo de um efeito de encantamento, evita o efeito.', [-2, 'dipl', 'vont']),
  liberdade: I('Liberdade', '−5 na manobra agarrar contra criaturas inteligentes. Não aprende nem lança magias que causem agarrado, enredado, imóvel ou paralisado.',
    ['Prender alguém contra a vontade.', 'Coagir alguém, por magia, coerção ou força.', 'Omitir-se quando outra pessoa faz isso.'],
    ['Opor-se a figuras autoritárias.', 'Infringir uma lei, ordem ou norma injusta.', 'Defender o direito de outros agirem conforme as próprias virtudes.'],
    'Fica imune a agarrado, enredado, imóvel e paralisado até o fim da cena.'),
  teimosia: I('Teimosia', 'Quando recebe ajuda num teste, sofre −1 para cada +1 que receberia.',
    ['Mudar de ideia depois de decidir.', 'Reconhecer um erro ou pedir desculpas.', 'Dizer que se arrepende.'],
    ['Continuar discutindo mesmo convencido de que está errado.', 'Reclamar do resultado de uma ação até os outros perderem a paciência.', 'Continuar reclamando depois disso.'],
    'Num teste, passa automaticamente. Com o máximo de pontos, é obrigado a fazer isso no próximo teste.')
});
export const INDOLE_PM = '1d4';

/** 3 pontos no patamar iniciante, 4 veterano, 5 campeão, 6 lenda. */
export const maxIndole = level => 2 + tier(level);
const int = v => Math.trunc(Number(v) || 0);

export function normalizeIndole(raw = {}, level = 1) {
  const id = INDOLES[raw?.id] ? raw.id : '';
  return { id, pontos: id ? Math.max(0, Math.min(maxIndole(level), int(raw?.pontos))) : 0, violou: id ? Math.max(0, int(raw?.violou)) : 0 };
}
/** Virtude: +1 ponto. Depois de uma violação, nada até a próxima sessão. */
export function gainIndole(state, level) {
  if (!state.id) return { state, gained: 0, reason: 'escolha a índole primeiro.' };
  if (state.violou) return { state, gained: 0, reason: 'violou a índole: sem pontos até a próxima sessão.' };
  if (state.pontos >= maxIndole(level)) return { state, gained: 0, reason: 'já está no máximo.' };
  return { state: { ...state, pontos: state.pontos + 1 }, gained: 1, reason: '' };
}
/** Violação: perde os pontos; da segunda na mesma sessão em diante, perde também todos os PM. */
export const violateIndole = state => ({ state: { ...state, pontos: 0, violou: state.violou + 1 }, losePM: state.violou > 0 });
/** Gasta 1 ponto, ou todos com `all`. null se não tem. */
export function spendIndole(state, all = false) {
  if (!state.pontos) return null;
  return { state: { ...state, pontos: all ? 0 : state.pontos - 1 }, spent: all ? state.pontos : 1 };
}
export const sessionIndole = state => ({ ...state, violou: 0 });
/** Akzath: o d20 puro contra os pontos gastos. */
export const akzathTest = (natural, spent, level) => (natural <= spent ? { ok: true, back: Math.min(maxIndole(level), spent + 1) } : { ok: false, back: 0 });
export const tabooChanges = id => { const p = INDOLES[id]?.penal; return p ? p.slice(1).map(s => [`system.pericias.${s}.bonus`, p[0]]) : []; };

/* ---------- superação ---------- */

export const OVERCOME_LEVEL = 11;
export const overcomeProblem = ({ level = 0, complications = 0 } = {}) => (level < OVERCOME_LEVEL ? `só a partir do ${OVERCOME_LEVEL}º nível.` : !complications ? 'nenhuma complicação na ficha.' : '');
