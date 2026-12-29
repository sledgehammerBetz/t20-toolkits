/**
 * Melhor amigo do Treinador (Heróis de Arton p. 17 a 21) — regras puras, sem Foundry.
 *
 * O amigo tem ficha própria (`character`) com a classe "Melhor Amigo", o poder do tipo e os truques, todos da Biblioteca
 * de Arton: PV, perícias, atributos e metade do nível na Defesa já saem desses itens. Aqui fica o que depende do
 * treinador: quantos truques, pré-requisitos, nível usado, Carisma na Defesa e nas CDs e o bônus de parceiro.
 */
import { fold } from '../core/t20.js';

const int = v => Math.floor(Number(v) || 0);
export const BOOK = 'Heróis de Arton p. 20';
export const TRAINER = 'treinador';
export const FRIEND_CLASS = Object.freeze({ id: 'KakJdIEaLVDK8cci', name: 'Melhor Amigo', type: 'classe' });
export const INTENSIVE = Object.freeze({ id: '8bltq4sFbr7V0psn', name: 'Treino Intensivo (Melhor Amigo)', type: 'poder' });

/** `creature`: chave do tipo de criatura do sistema. `itemId`: poder do tipo no compêndio Heróis de Arton. */
export const TYPES = Object.freeze({
  animal: { label: 'Animal', itemId: 'XkldgGq0BBXziobr', creature: 'ani', text: '+1 em Força, Destreza e Sabedoria, faro, visão na penumbra, treinado em Percepção e Sobrevivência e +1 na margem de ameaça das armas naturais.' },
  construto: { label: 'Construto', itemId: 'ej8EjdEvTBSbVdAJ', creature: 'con', text: '+2 em Constituição, visão no escuro e imunidade a cansaço, metabolismo e veneno. Ofício (artesão) no lugar de Cura.' },
  espirito: { label: 'Espírito', itemId: 'oC06zMFqAewzRLj9', creature: 'esp', text: '+1 em Sabedoria e Carisma e uma forma incorpórea Minúscula que voa 9m.' },
  monstro: { label: 'Monstro', itemId: 'R4AgIOYM4v9w4abS', creature: 'mon', text: '+1 em Força e Destreza, visão no escuro e uma segunda arma natural (ataque extra por 1 PM).' },
  mortovivo: { label: 'Morto-Vivo', itemId: 'TgnP9tUsVFA4sc73', creature: 'mor', text: '+2 em Constituição, visão no escuro e imunidade a cansaço, metabolismo, trevas e veneno. Luz fere, trevas curam.' }
});
export const SIZES = Object.freeze({ peq: 'Pequeno', med: 'Médio', gra: 'Grande' });
export const TOKEN_SIZE = Object.freeze({ peq: 1, med: 1, gra: 2, eno: 3 });
export const SKILLS = Object.freeze({ acro: 'Acrobacia', atle: 'Atletismo', fort: 'Fortitude', furt: 'Furtividade', luta: 'Luta', perc: 'Percepção', pont: 'Pontaria', refl: 'Reflexos', sobr: 'Sobrevivência', vont: 'Vontade' });
export const SKILL_COUNT = 3;
export const DAMAGE = Object.freeze({ corte: 'Corte', impacto: 'Impacto', perfuracao: 'Perfuração' });
export const BREATHS = Object.freeze({ acido: 'Ácido', fogo: 'Fogo', frio: 'Frio', eletricidade: 'Eletricidade' });
export const ATTRS = Object.freeze({ for: 'Força', des: 'Destreza', con: 'Constituição', sab: 'Sabedoria', car: 'Carisma' });
export const MANEUVERS = Object.freeze(['agarrar', 'derrubar', 'desarmar', 'empurrar', 'quebrar']);

/**
 * Truques. `need`: { types, level (de treinador), size, tricks, weapons (armas naturais), creation (só ao criar) }.
 * `max`: vezes que dá para pegar ('patamar' = uma por patamar). `choice`: o que perguntar ao aprender.
 */
const T = (id, name, itemId, text, need = {}, extra = {}) => Object.freeze({ id, name, itemId, text, need: Object.freeze(need), max: 1, choice: '', ...extra });
export const TRICKS = Object.freeze([
  T('alado', 'Alado', 'uU53i90PBWjifSsX', 'Deslocamento de voo 15m.', { tricks: ['asas'], level: 5 }),
  T('amigao', 'Amigão', 'fObrbQNLmrh0jm0B', '+1 em Força e tamanho Enorme: o dano das armas naturais sobe um passo.', { size: 'gra', level: 7 }),
  T('feroz', 'Amigo Feroz', '5HsORH6WjpsN2KLy', '+2 em ataques e na margem de ameaça das armas naturais; o dano sobe um passo.'),
  T('protetor', 'Amigo Protetor', '6BNRYUKQEv9chMYc', 'Você sofre dano com ele em alcance curto: 2 PM e metade do dano vai para ele.'),
  T('veterano', 'Amigo Veterano', '7x1FS6mCW2Yf4Mfw', 'Vira um parceiro veterano do tipo dele.', { level: 5 }),
  T('mestre', 'Amigo Mestre', 'Fb5ou7vlhvLJuTUn', 'Vira um parceiro mestre do tipo dele.', { tricks: ['veterano'], level: 11 }),
  T('anatomia', 'Anatomia Humanoide', 'kQQgxi1Jc9YRBe1Z', 'Forma humanoide, Int –2, sem arma natural inicial; armas simples, armaduras leves, dois itens empunhados e um vestido a mais.', { types: ['construto', 'mortovivo'], creation: true }),
  T('arma', 'Arma Natural Adicional', 'vM6Z7OxSNKzsYqUr', 'Mais uma arma natural: ataque extra com ela por 1 PM ao agredir com outra.', { types: ['animal', 'monstro'] }, { choice: 'arma' }),
  T('asas', 'Asas', 'zEEayc2ZwhHEDrZq', 'Paira a 1,5m do chão com 12m; 1 PM por rodada para voar 12m.'),
  T('bote', 'Bote', 'FRLyyQdt6fCVn3FL', 'Na investida, ataca com todas as armas naturais contra o mesmo alvo.', { weapons: 2 }),
  T('condicionamento', 'Condicionamento Especial', 'dr6OZsIUUwg7L7bD', '+2 em um atributo e +1 em outro, exceto Inteligência.', {}, { max: 'patamar', choice: 'atributos' }),
  T('deslocamento', 'Deslocamento Especial', 'HEEyWD8cYVvB7TrI', 'Escalada ou natação igual ao deslocamento base.', {}, { max: 2, choice: 'deslocamento' }),
  T('magia', 'Magia Inata', 'Iw1bdgE6Ze6JwL74', 'Aprende uma magia de 1º círculo, arcana ou divina (CD pelo seu Carisma).', { types: ['espirito'] }, { max: Infinity, choice: 'magia' }),
  T('manobra', 'Manobra Ensaiada', 'vtyVYDJQhe5w1eZu', '+2 para uma manobra e, uma vez por rodada ao acertar com arma natural, 1 PM para fazê-la como ação livre.', {}, { choice: 'manobra' }),
  T('reanimacao', 'Reanimação Sombria', 'qx1ah03MQcEiOBGv', 'Uma vez por cena, a 0 PV ou menos, volta com metade dos PV por 3 PM por patamar.', { types: ['mortovivo'] }),
  T('rd', 'Redução de Dano', 'JBrl06X6R2RGLmar', 'Redução de dano 5.', { level: 5 }),
  T('sopro', 'Sopro', 'ypopQS4TPs6K4WHA', 'Cone de 6m, 2d8 por PM (até o seu Carisma), Reflexos reduz à metade.', { types: ['construto', 'espirito', 'monstro'] }, { choice: 'sopro' }),
  T('taticas', 'Táticas de Matilha', 'bPj6oXdOuMYi9XxI', 'Flanqueando, +2 extra em ataque e dano. Se você flanqueia com ele, também recebe.'),
  T('companhia', 'Treinamento de Companhia', 'Cv3rip1IaeXugMNQ', 'Uma ação de movimento a mais por turno, só para se deslocar.', { types: ['animal'] }),
  T('defensivo', 'Treinamento Defensivo', 'L4wGUxvje7AW8Gbl', 'Soma o nível inteiro na Defesa, em vez de metade.'),
  T('marcial', 'Treinamento Marcial', 'mUfisPKvbadfeJCm', '+2 em ataque e dano, +1 por patamar acima de iniciante.'),
  T('veloz', 'Veloz', 'J6RQrbPBLz0ThFjS', '+2 na Defesa, +3m nos deslocamentos e treinado em Atletismo (ou +2, se já for).')
]);
export const trickById = id => TRICKS.find(t => t.id === id) ?? null;
/** Truque de um item da ficha pelo nome: "Sopro", "Sopro (fogo)", "Manobra Ensaiada: derrubar". */
export function trickOfName(name) {
  const n = fold(name);
  return TRICKS.find(t => { const k = fold(t.name); return n === k || n.startsWith(`${k} (`) || n.startsWith(`${k}:`); }) ?? null;
}

/** 1 a 4: iniciante, veterano (5), campeão (11), lenda (17). */
export const tier = level => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

/** Truques pela Tabela 1-1 (2, e mais um a cada três níveis) e pelo Treino Intensivo (+1, e +1 no 11º). */
export function trickLimit(level, { intensive = false } = {}) {
  const l = int(level);
  if (l < 1) return 0;
  return 2 + Math.floor((l - 1) / 3) + (intensive ? 1 + (l >= 11 ? 1 : 0) : 0);
}

/**
 * Vagas de truque de um amigo. Ensinar Truque dá truques a mais, divididos entre os amigos (até um por patamar em cada):
 * `taught` = quantos poderes o treinador tem, `others` = [{ known, base }] dos outros amigos.
 */
export function trickSlots({ level, known = 0, intensive = false, taught = 0, others = [] }) {
  const base = trickLimit(level, { intensive });
  const usedByOthers = others.reduce((n, o) => n + Math.max(0, int(o.known) - int(o.base)), 0);
  const extra = Math.min(tier(level), Math.max(0, int(taught) - usedByOthers));
  return { base, extra, max: base + extra, left: base + extra - int(known) };
}

/** O que falta para aprender o truque (lista vazia = pode). `level`: nível de treinador. */
export function trickMissing(trick, { level = 0, type = '', size = '', known = [], weapons = 0, creating = false } = {}) {
  const n = trick.need, out = [], count = known.filter(k => k === trick.id).length;
  const max = trick.max === 'patamar' ? tier(level) : trick.max;
  if (count >= max) out.push(trick.max === 'patamar' ? 'uma vez por patamar' : 'já aprendeu');
  if (n.types && !n.types.includes(type)) out.push(`tipo ${n.types.map(t => TYPES[t].label.toLowerCase()).join(' ou ')}`);
  if (n.level && level < n.level) out.push(`${n.level}º nível de treinador`);
  if (n.size && size !== n.size) out.push(`tamanho ${SIZES[n.size]}`);
  for (const t of n.tricks ?? []) if (!known.includes(t)) out.push(trickById(t).name);
  if (n.weapons && weapons < n.weapons) out.push(`${n.weapons} armas naturais`);
  if (n.creation && !creating) out.push('só na criação');
  return out;
}

/** Nível que o amigo usa: o de treinador ou, com Treinador Eclético, o de personagem. */
export const friendLevel = ({ trainerLevel, totalLevel, eclectic = false }) => Math.max(1, Math.min(20, int(eclectic ? totalLevel : trainerLevel)));
/** Quantos amigos o treinador pode ter. */
export const maxFriends = ({ trainerLevel, numbers = false }) => (trainerLevel > 0 ? 1 + (numbers ? 1 : 0) : 0);
/** Nível do parceiro pelos truques. */
export const partnerLevel = known => (known.includes('mestre') ? 'mestre' : known.includes('veterano') ? 'veterano' : 'iniciante');
/**
 * Bônus gravado na resistência de um item do amigo para a CD sair pelo treinador: o sistema soma
 * 10 + metade do nível da ficha + atributo da ficha + bônus.
 */
export const dcBonus = ({ trainerLevel, trainerCar, friendLevel: fl, friendCar }) => (Math.floor(int(trainerLevel) / 2) + int(trainerCar)) - (Math.floor(int(fl) / 2) + int(friendCar));

/** Problemas nas escolhas da criação (lista vazia = pronto). */
export function creationProblems({ name = '', type = '', size = '', skills = [], tricks = [] } = {}, { level = 1, max = 2 } = {}) {
  const out = [];
  if (!String(name).trim()) out.push('Dê um nome ao amigo.');
  if (!TYPES[type]) out.push('Escolha o tipo.');
  if (!SIZES[size]) out.push('Escolha o tamanho.');
  const s = [...new Set(skills)].filter(k => SKILLS[k]);
  if (s.length !== SKILL_COUNT || s.length !== skills.length) out.push(`Escolha ${SKILL_COUNT} perícias.`);
  if (tricks.length > max) out.push(`Só ${max} truques.`);
  const known = [];
  for (const id of tricks) {
    const t = trickById(id);
    if (!t) { out.push(`Truque desconhecido: ${id}.`); continue; }
    const miss = trickMissing(t, { level, type, size, known, weapons: naturalWeapons(type, tricks), creating: true });
    if (miss.length) out.push(`${t.name}: ${miss.join(', ')}.`);
    known.push(id);
  }
  return out;
}
/** Armas naturais: uma inicial (menos com Anatomia Humanoide), a segunda do monstro e a do truque. */
export const naturalWeapons = (type, tricks = []) => (tricks.includes('anatomia') ? 0 : 1) + (type === 'monstro' ? 1 : 0) + (tricks.includes('arma') ? 1 : 0);

/** Amigo Protetor: quanto volta para o treinador e quanto vai para o amigo (a metade, arredondada para baixo). */
export const protectorSplit = loss => { const n = Math.floor(Math.max(0, int(loss)) / 2); return { back: n, friend: n }; };
