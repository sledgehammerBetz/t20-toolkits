/**
 * Nomes aleatórios por raça — regras puras. Tabelas do Escudo do Mestre de Tormenta20 (edição original), que o Jogo do
 * Ano não repete. `f` e `m` são as duas colunas; raça com uma coluna só usa a que tem (dahllan e minotauro).
 */
const list = s => Object.freeze(s.split(' '));

export const NAME_TABLES = Object.freeze({
  humano: { label: 'Humano', f: list('Alysia Avelin Braya Catryn Darna Elenya Emeria Glenda Gylda Isolda Jeanne Kiara Kathelyn Linette Lora Malin Merewyn Rianna Tedwyn Tila'), m: list('Aldor Aran Beren Cyriac Darik Dravor Drystan Eldred Ghart Gryffen Jarad Holdred Khellus Pelim Nalan Radan Thedon Thulin Varn Warin') },
  anao: { label: 'Anão', f: list('Artrudda Burgala Dorotha Durdala Gardrina Ragardda Thratilga Thorkala Thundrila Urdresia'), m: list('Arduramm Bartarinn Doragramm Dastoroc Gardrumm Guldaramm Hortroc Kradug Khovarinn Thardaramm') },
  dahllan: { label: 'Dahllan', f: list('Aster Azalia Celandine Dhala Galya Lhyria Lura Tulipa Tyka Violeta') },
  elfo: { label: 'Elfo', f: list('Allora Auruel Calaena Eloen Faunalyn Kethryllia Laurena Merethy Thassalya Yathanallia'), m: list('Avoldar Ellandor Felarin Glorandal Farandhil Kirrion Lurienthel Myrthallar Thassarion Zharian') },
  goblin: { label: 'Goblin', f: list('Ashi Floba Grin Iga Mikhi Prixa Pylda Shug Sizz Vruga'), m: list('Ark Barg Buduc Crag Krig Rasg Tabo Ulerc Vrix Vrug') },
  hynne: { label: 'Hynne', f: list('Arabella Ghyla Joly Lili Lobelia Malva Prinna Nyra'), m: list('Arno Flippo Glepin Guido Haldo Meric Pippo Saruc') },
  // Lefou: um substantivo e um adjetivo, cada um com a sua rolagem.
  lefou: { label: 'Lefou', nouns: Object.freeze([['Alma', 'f'], ['Eco', 'm'], ['Estrela', 'f'], ['Fulgor', 'm'], ['Furacão', 'm'], ['Sol', 'm'], ['Tempestade', 'f'], ['Tremor', 'm'], ['Uivo', 'm'], ['Zênite', 'm']]),
    epithets: Object.freeze([['Afiada', 'Afiado'], ['Cadavérica', 'Cadavérico'], ['da Perdição'], ['do Ocaso'], ['Eterna', 'Eterno'], ['Herege'], ['Imortal'], ['Maldita', 'Maldito'], ['Rubra', 'Rubro'], ['Serrilhada', 'Serrilhado']]) },
  minotauro: { label: 'Minotauro', m: list('Asterius Aulus Caelus Glabus Jartus Kargan Orgun Tiberius Tyraxus Vobius') },
  qareen: { label: 'Qareen', f: list('Aliyah Batuhla Hanifa Jahira Lalyla Mhyla Nirad Safirah Sahla Zakiya'), m: list('Ahad Barakat Dawud Hossam Jaffah Kirud Nizur Sulid Tariq Wassim') },
  sereia: { label: 'Sereia/Tritão', f: list('Alda Darya Layna Meri Murgen Nerissa Onna Sedna'), m: list('Alon Dalax Kairus Malik Nereus Octopian Orin Tempestus') },
  silfide: { label: 'Sílfide', f: list('Céu Bedra Flama Gerânia Liri Luriel Marly Pétala'), m: list('Cecil Burble Flax Ginko Novus Olmo Pingo Rolyn') },
  trog: { label: 'Trog', f: list('Arxsa Bakzha Chask Darsza Jacha Shuruh Thuji Urla'), m: list('Atszo Bhaz Crosk Drurg Glulg Orzok Qrux Truusz') }
});

export const GENDERS = Object.freeze({ '': 'Qualquer', f: 'Feminino', m: 'Masculino' });

/** Todos os nomes possíveis de uma raça e coluna ('' = as duas; coluna que não existe cai na outra). */
export function namePool(race, gender = '') {
  const t = NAME_TABLES[race] ?? NAME_TABLES.humano;
  if (t.nouns) return t.nouns.flatMap(([noun, g]) => t.epithets.map(([f, m]) => `${noun} ${g === 'm' ? m ?? f : f}`));
  return gender && t[gender] ? [...t[gender]] : [...(t.f ?? []), ...(t.m ?? [])];
}

/** `count` nomes sorteados, sem repetir enquanto houver, fora os de `used`. `random`: () => [0, 1). */
export function rollNames(race, { gender = '', count = 1, used = [], random = Math.random } = {}) {
  const all = namePool(race, gender);
  const taken = new Set(used);
  let pool = all.filter(n => !taken.has(n));
  const out = [];
  while (out.length < count) {
    if (!pool.length) pool = all.filter(n => !out.includes(n) || out.length >= all.length);
    out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return out;
}

/** Tabela 5-1 do Jogo do Ano: dificuldades. */
export const DIFFICULTIES = Object.freeze([[5, 'Fácil'], [10, 'Média'], [15, 'Difícil'], [20, 'Desafiadora'], [25, 'Formidável'], [30, 'Heroica'], [40, 'Quase impossível']]);
