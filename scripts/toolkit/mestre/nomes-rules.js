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

/** Mais nomes, sem coluna de gênero (Heróis de Arton p. 96–97): entram quando o gênero é "Qualquer". */
export const MORE_NAMES = Object.freeze({
  humano: list('Hekker Dinlana Mouvo Khalmyrian Pidder Baziare Vikkander Andara Darezio Natuwa Orsen Kevan Tariana Valk Ergol Rilena Neria Vosser Zilth Xandara Belazio Egriana Molden Nilga Phadra Riales Portina Holdavir Yohll Astri Merthik Zasdre Agnigg Shivar'),
  anao: list('Bobrum Arthoram Dharumm Dharva Khodharann Thyrmah Movadhimm Kharadhan Vosthanum Dhenomm Khetradann Vorthrerem Theratra Mondhom Dhozardhum Hiradramm Ghoridri Mondharum Dhervadhara Heredrimatrim Dhorelonn Khedrurenn Thovattor Mortherimm Vothramin Gaudrimm Darandor Vormmir Dondarann Thammira Gadhara Rhommar Drovathir Bovidharimm'),
  dahllan: list('Calixta Tulipa Briara Nalia Íris Lily Suyane Rennia Asteria Dahl Ione Estrelícia Fresia Ianth Gardenia Ninfania Zandedia Dianthia Calen Neruma Flora Gerbera Hortensia Ixare Choe Trelitzia Echaea Alpinia Limeria Crisântemo Ergilla Hedera Ocarya Lisana'),
  elfo: list('Assalan Dandalla Thissalorian Yollaria Mivandre Aerillodala Phasdalian Govandar Morvalane Cissalia Erhamadoren Tallamasser Nielerendalan Yavallan Manalliare Ellanva Gillianare Narallandan Ansalloron Ollarandhan Gandolarane Glorillaniavar Nidallarian Denore Allava Ceris Mantalla Dallantalla Talleslena Allarandre Vallissaris Nillandra Missariel Yanara'),
  goblin: list('Molon Kralik Tarak Blakon Xismo Zakor Takor Tuzu Tapak Kinika Tavog Golak Bogg Zitt Vulma Karcar Gogola Gork Pakkug Dondon Raska Digg Pottak Kazunk Bink Fahuk Matran Xesto Kovvo Badum Geria Kekke Orgg Nithuk'),
  hynne: list('Dulla Donatto Minna Colita Melano Ortho Guévio Lelia Diggo Bolim Everla Nando Moringa Basil Tenga Malvio Tom Dida Gelisa Binoto Tutu Lanito Aggario Prilla Poltan Bilda Moira Vanne Gombo Erdesta Lazzo Pimb Orrs Ollir'),
  minotauro: list('Caius Lorcus Crassis Tissius Mantorio Astilus Khoskar Blarandus Taelio Cradus Zhabur Halssinos Ianaris Iosalis Tarkan Erius Eradorio Ocretio Maxandus Issius Lekariu Pallis Ghandor Quindalio Spurtius Pondus Sarius Tenalidis Lortamus Gaellio Daxidus Flanattus Maxxius Avenius'),
  qareen: list('Narav Quedan Sarid Ahtan Alzon Maquet Arid Bihalla Tahid Ubb Rahllira Jehel Murad Zilla Hesan Pharid Narud Suhed Dazalid Zorima Quotora Ynari Jolid Tazif Palan Zaldonay Alnari Jeddar Ishazar Belnira Haddan Olara Persite Razzi')
});

export const GENDERS = Object.freeze({ '': 'Qualquer', f: 'Feminino', m: 'Masculino' });

/** Todos os nomes possíveis de uma raça e coluna ('' = as duas; coluna que não existe cai na outra). */
export function namePool(race, gender = '') {
  const t = NAME_TABLES[race] ?? NAME_TABLES.humano;
  if (t.nouns) return t.nouns.flatMap(([noun, g]) => t.epithets.map(([f, m]) => `${noun} ${g === 'm' ? m ?? f : f}`));
  return gender && t[gender] ? [...t[gender]] : [...new Set([...(t.f ?? []), ...(t.m ?? []), ...(MORE_NAMES[race] ?? [])])];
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
