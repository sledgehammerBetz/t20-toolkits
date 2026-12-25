/**
 * Poderes concedidos de cada deus maior, montados na hora a partir dos compêndios ativos e dos itens do mundo.
 * Funções puras: recebem a lista de poderes já indexada ({ key, name, tipo, subtipo, ... }).
 *
 * - A tabela do livro (GRANTED_POWERS) vem primeiro, na ordem do livro.
 * - Depois entram os outros poderes do tipo "concedido" cujo subtipo aponta para o deus:
 *     · pelo nome do deus (Suplementos de Arton grava "Kallyadranoch, Megalokk");
 *     · pelo domínio (o sistema grava "Natureza", "Guerra, Justiça"...; Deuses de Arton usa "Honra" e "Ambição").
 *   Assim poderes de suplementos, de módulos novos e os criados pelo mestre (com o deus ou o domínio no subtipo)
 *   aparecem sem mexer no código.
 */
import { fold } from './t20.js';
import { GRANTED_POWERS, POWER_ALIASES } from '../usurpador/usurpador-rules.js';

/** Panteão antigo (A Libertação de Valkaria p. 12 a 14, Guerra Artoniana p. 12 e 13): só com a época da campanha. */
const PAST_POWERS = Object.freeze({
  'Glórienn': ['Arquearia de Outrora', 'Beleza Protetora', 'Centelha Mágica', 'Esgrima do Povo Ancestral', 'Vingança Élfica'],
  'Keenn': ['Aura Bélica', 'Coragem Total', 'Cura Desafiadora', 'Desprezar Cura', 'Fúria Divina', 'Sede de Batalha'],
  'Ragnar': ['Arma de Morte', 'Carícia Sombria', 'Fúria Divina', 'Olhar Amedrontador', 'Rejeição Divina', 'Toque da Ruína'],
  'Tauron': ['Coragem Total', 'Fúria Divina', 'Legião Tapistana', 'Músculos Divinos', 'Proteger os Fracos', 'Sangue de Ferro']
});

export const MAJOR_GODS = Object.freeze(Object.keys(GRANTED_POWERS));

/** Domínios que o sistema usa no subtipo dos poderes concedidos → deus maior. */
export const GOD_DOMAINS = Object.freeze({
  ambicao: 'Valkaria', caos: 'Nimb', conhecimento: 'Tanna-Toh', dragoes: 'Kallyadranoch', goblinoides: 'Thwor',
  guerra: 'Arsenal', honra: 'Lin-Wu', justica: 'Khalmyr', loucura: 'Aharadak', magia: 'Wynna', mares: 'Oceano',
  monstros: 'Megalokk', natureza: 'Allihanna', paz: 'Marah', ressurreicao: 'Thyatis', samurai: 'Lin-Wu', sol: 'Azgher',
  tormenta: 'Aharadak', traicao: 'Sszzaas', trapaca: 'Hyninn', trevas: 'Tenebra', vida: 'Lena'
});

const GOD_BY_KEY = new Map([...MAJOR_GODS, ...Object.keys(PAST_POWERS)].map(g => [fold(g), g]));

/** Deuses maiores indicados pelo subtipo do poder ("Goblinóides e Monstros" → Thwor, Megalokk). */
export function powerGods(subtipo) {
  const out = [];
  for (const part of fold(subtipo).split(/\s*(?:,|;|\/|\be\b)\s*/)) {
    const god = GOD_BY_KEY.get(part) ?? GOD_DOMAINS[part];
    if (god && !out.includes(god)) out.push(god);
  }
  return out;
}

/** Poder do índice com o nome do livro (ou o apelido usado no compêndio do sistema). */
function bookPower(name, byKey) {
  return byKey.get(fold(POWER_ALIASES[name] ?? name)) ?? byKey.get(fold(name)) ?? null;
}

/**
 * Poderes concedidos do deus: os do livro (na ordem do livro) e depois os dos outros compêndios e do mundo, em ordem alfabética.
 * @param {string} god
 * @param {Array<{key:string, name:string, tipo?:string, subtipo?:string}>} powers  índice (já só concedidos, ou todos os poderes)
 * @param {{book?:boolean}} [opts]  book: false devolve só os encontrados nos compêndios (sem itens faltando)
 * @returns {Array<{name:string, found:object|null, book:boolean}>}
 */
export function grantedPowersOf(god, powers = [], { book = true } = {}) {
  const granted = powers.filter(p => !p.tipo || p.tipo === 'concedido');
  const byKey = new Map();
  for (const p of granted) if (!byKey.has(p.key)) byKey.set(p.key, p);
  const out = [];
  const seen = new Set();
  for (const name of GRANTED_POWERS[god] ?? PAST_POWERS[god] ?? []) {
    const found = bookPower(name, byKey);
    const key = found?.key ?? fold(name);
    if (seen.has(key)) continue;
    seen.add(key);
    if (found || book) out.push({ name: found?.name ?? name, found, book: true });
  }
  const extra = [];
  for (const p of granted) {
    if (seen.has(p.key) || !powerGods(p.subtipo).includes(god)) continue;
    seen.add(p.key);
    extra.push({ name: p.name, found: p, book: false });
  }
  extra.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return [...out, ...extra];
}
