/**
 * Jogando como um deus menor (Deuses de Arton p. 233–237). Regras puras.
 *
 * Um feito em jogo e duas recompensas de busca dão o status divino 1; mais duas, o próximo. Cada recompensa de uma busca
 * por dádivas dá uma dádiva, até o dobro do status divino. No início de cada tempo entre aventuras, 1d10 + status diz o
 * desafio divino. As recompensas dessas buscas não dão outro benefício.
 *
 * Estado: { conceito, natureza, guardiao, status, recompensas, dadivas: [{ id, key? }] }.
 */
import { fold } from '../core/t20.js';

export const BOOK = 'Deuses de Arton p. 233';
export const MAX_STATUS = 5;
export const REWARDS_PER_STATUS = 2;
export const NATURES = Object.freeze([['mortal', 'Mortal ascendido'], ['conceito', 'Conceito vivo'], ['primordial', 'Entidade primordial'], ['dragao', 'Dragão-Real'], ['item', 'Item desperto']]);
const BODY = Object.freeze(['mortal', 'primordial', 'dragao']);

/** `pick`: o que se escolhe ('pericia' ou 'atributo'); `many`: pode repetir; `changes(status, key)`: efeito na ficha. */
const gift = (id, label, text, extra = {}) => Object.freeze({ id, label, text, ...extra });
export const GIFTS = Object.freeze([
  gift('conhecimento', 'Ampliar Conhecimento', 'Treinado em até três perícias do seu conceito: marque na ficha.', { nature: ['conceito'] }),
  gift('aprimoramento', 'Aprimoramento Divino', '+1 em um atributo.', { status: 2, pick: 'atributo', changes: (s, k) => [[`system.atributos.${k}.bonus`, 1]] }),
  gift('aptidao', 'Aptidão Divina', '+5 em uma perícia do seu conceito, menos Luta e Pontaria.', { nature: BODY, pick: 'pericia', many: true, changes: (s, k) => [[`system.pericias.${k}.bonus`, 5]] }),
  gift('clero', 'Clero', 'Um sacerdote parceiro: adepto, magivocador ou médico, com +2 em Religião e em outra perícia. Veterano no status 3, mestre no 5.', { needs: ['paroquia'] }),
  gift('defesa', 'Defesa Divina', '+2 na Defesa.', { changes: () => [['system.attributes.defesa.bonus', 2]] }),
  gift('essencia', 'Essência Divina', '+1 PM por status divino.', { changes: s => [['system.attributes.pm.bonus.total', s]] }),
  gift('imortal', 'Imortal', 'Imune a cansaço, efeitos metabólicos e veneno; não envelhece até morrer.', { needs: ['semi'] }),
  gift('intuicao', 'Intuição Divina', 'Soma o status divino em Intuição. Surpreendido, teste de Intuição (pressentimento) para ignorar.', { changes: s => [['system.pericias.intu.bonus', s]] }),
  gift('manifestacao', 'Manifestação Divina', '1 PM e ação de movimento: +5 em um teste de perícia, ou +1 numa perícia pela cena.'),
  gift('milagre', 'Milagre', 'Aprende uma magia divina de 1º círculo (Sab). Cada repetição sobe um círculo, até o status divino.', { many: true }),
  gift('paladino', 'Paladino Único', 'O paladino da sua fé como parceiro. Veterano no status 4, mestre no 5.'),
  gift('paroquia', 'Paróquia', 'Devotos fervorosos como parceiro, e descanso uma categoria melhor. Veteranos no status 2, mestres no 3.'),
  gift('presenca', 'Presença Divina', '+5 em Diplomacia e Intimidação contra devotos e treinados em Religião.'),
  gift('resiliencia', 'Resiliência Divina', '+2 em testes de resistência.', { changes: () => [['system.modificadores.pericias.resistencia', 2]] }),
  gift('semi', 'Semi-imortal', 'Soma o status divino em resistência contra cansaço, efeitos metabólicos e veneno.', { nature: BODY }),
  gift('vigor', 'Vigor Divino', '+10 PV por status divino.', { changes: s => [['system.attributes.pv.bonus.total', 10 * s]] })
]);
export const giftOf = id => GIFTS.find(g => g.id === id) ?? null;

export function normalizeDivine(raw = {}) {
  const n = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  return {
    conceito: String(raw?.conceito ?? '').trim(), natureza: NATURES.some(([k]) => k === raw?.natureza) ? raw.natureza : 'mortal', guardiao: !!raw?.guardiao,
    status: n(raw?.status, MAX_STATUS), recompensas: n(raw?.recompensas, REWARDS_PER_STATUS - 1),
    dadivas: (Array.isArray(raw?.dadivas) ? raw.dadivas : []).filter(g => giftOf(g?.id)).map(g => ({ id: g.id, ...(g.key ? { key: String(g.key) } : {}) }))
  };
}

/** Recompensas da busca da ascensão: a cada duas, um ponto de status. No máximo, param de contar. */
export function addRewards(state, n) {
  const total = state.recompensas + Math.max(0, n), gained = Math.min(MAX_STATUS - state.status, Math.floor(total / REWARDS_PER_STATUS));
  const status = state.status + gained;
  return { ...state, status, recompensas: status >= MAX_STATUS ? 0 : total - gained * REWARDS_PER_STATUS };
}

export const giftSlots = state => Math.max(0, state.status * 2 - state.dadivas.length);

/** Por que a dádiva não pode ser escolhida, ou ''. */
export function giftBlock(state, id) {
  const g = giftOf(id);
  if (!g) return 'Dádiva desconhecida.';
  const has = x => state.dadivas.some(d => d.id === x);
  if (!giftSlots(state)) return 'Já tem o máximo de dádivas para o status divino.';
  if (has(id) && !g.many) return 'Já tem esta dádiva.';
  if (g.status && state.status < g.status) return `Precisa de status divino ${g.status}.`;
  if (g.nature && !g.nature.includes(state.natureza)) return `Só para ${g.nature.map(n => NATURES.find(([k]) => k === n)[1].toLowerCase()).join(', ')}.`;
  const missing = (g.needs ?? []).find(x => !has(x));
  return missing ? `Precisa de ${giftOf(missing).label}.` : '';
}

/** Mudanças do efeito das dádivas, com o status dado (os Inquisidores tiram 1). */
export const giftChanges = (state, status = state.status) => state.dadivas.flatMap(d => { const g = giftOf(d.id); return g.changes && (!g.pick || d.key) ? g.changes(status, d.key) : []; }).filter(([, v]) => v);

/** Desafio divino de 1d10 + status. */
export function divineChallenge(total) {
  if (total <= 6) return { id: 'nenhum', label: 'Nenhum desafio', text: 'Os fiéis estão satisfeitos.' };
  if (total <= 8) return { id: 'suplicas', label: 'Súplicas dos fiéis', text: 'Falhou no teste: −1 PM máximo por nível na próxima aventura.' };
  return {
    9: { id: 'ladainha', label: 'Ladainha incessante', text: 'Fatigado pela próxima aventura, mesmo imune.' },
    10: { id: 'reza', label: 'Reza torta', text: 'Frustrado pela próxima aventura, mesmo imune.' },
    11: { id: 'inquisidores', label: 'Inquisidores', text: 'Status divino 1 menor na próxima aventura.' },
    12: { id: 'visita', label: 'Visita extraplanar', text: 'Um espírito de ND igual ao do grupo aparece na próxima aventura para atrapalhar.' },
    13: { id: 'interferencia', label: 'Interferência pessoal', text: 'Um item mágico seu, ao acaso, é destruído.' }
  }[total] ?? { id: 'maldicao', label: 'Maldição de deus maior', text: 'Três testes, como numa busca: falhou em algum, perde 1 de status divino e fica alquebrado na próxima aventura.' };
}
export const supplicationDC = status => 20 + 2 * status;

/* ---------- magia com o nome de outro deus (regra opcional, p. 64) ---------- */

/** Deus maior citado no nome da magia que não é o do personagem; '' se nenhum, ou se o dele também está no nome. */
export function foreignGod(spell, god, gods) {
  if (!fold(god)) return '';
  const words = new Set(fold(spell).split(/[^a-z-]+/));
  const named = gods.filter(g => words.has(fold(g)));
  return named.some(g => fold(g) === fold(god)) ? '' : named[0] ?? '';
}
