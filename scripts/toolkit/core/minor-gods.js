/**
 * Deuses menores (Guia de Deuses Menores, Suplementos de Arton). Funções puras.
 * GdDM p. 3: todos aceitam clérigos e frades; druidas e paladinos só quando aparecem na lista de devotos.
 * Cada deus menor oferece um único poder concedido; para quem teria dois (classes divinas), o segundo vira
 * PM adicionais = 1 + status divino, limitados pelo nível. Conjuradores divinos devotos só lançam magias até
 * o círculo máximo que o deus oferece.
 * `races`/`classes` como no livro (raças no plural); `any` = "Devotos: quaisquer".
 * Além do Guia: Gwendolynn, Mauziell e Tibar (Deuses de Arton p. 231–233), e as raças do Bestiário de Arton que citam
 * deuses menores na linha "Devotos" (Elfo-do-Gelo p. 62, Lâmia p. 101, Manotauro p. 113, Salamandra p. 151), somadas
 * às listas do Guia.
 */
import { fold } from './t20.js';

export const MINOR_GODS = Object.freeze([
  { name: "A Espada-Deus", status: 1, races: ["Anões", "Elfos", "Minotauros"], classes: ["Bárbaro", "Caçador", "Cavaleiro", "Guerreiro"], power: "Espadachim Divino" },
  { name: "Akok", title: "Deus dos Lobos", status: 3, races: ["Centauros", "Dahllan", "Elfos", "Gnolls", "Goblins", "Kobolds"], classes: ["Bárbaro", "Caçador", "Druida", "Guerreiro", "Ladino", "Lutador", "Treinador"], power: "Espírito da Alcateia" },
  { name: "Altair", title: "Deus das Montanhas", status: 2, races: ["Anões", "Minotauros", "Naidoras", "Trogs"], classes: ["Bárbaro", "Caçador", "Druida", "Guerreiro", "Lutador"], power: "Liberdade das Montanhas" },
  { name: "Anilatir", title: "Deusa da Inspiração", status: 3, any: true, power: "Inspiração Concedida" },
  { name: "Apis", title: "Deusa das Abelhas", status: 3, races: ["Dahllan", "Hobgoblins", "Kobolds", "Sílfides", "Trogs"], classes: ["Bárbaro", "Caçador", "Druida"], power: "Chamado da Colmeia" },
  { name: "Artaphan", title: "Deus da Amizade", status: 2, races: ["Gnolls", "Goblins", "Hynne", "Qareen", "Sílfides"], classes: ["Bardo", "Cavaleiro", "Nobre", "Treinador", "Paladino"], power: "Poder da Amizade" },
  { name: "Ayllana", title: "Deusa das Sereias", status: 3, races: ["Qareen", "Sereias/tritões"], classes: ["Arcanista", "Bardo", "Bucaneiro"], power: "Canção dos Mares" },
  { name: "Beluhga", title: "Dragoa-Rainha do Gelo", status: 4, races: ["Anões", "Hynne", "Galokk", "Golens", "Kallyanach", "Minotauros", "Ogros", "Elfos-do-gelo"], classes: ["Bárbaro", "Caçador", "Druida", "Guerreiro", "Paladino"], power: "Bênção do Frio" },
  { name: "Benthos", title: "Dragão-Rei dos Mares", status: 4, races: ["Elfos-do-mar", "Kallyanach", "Sereias/tritões", "Tabrachi"], classes: ["Bucaneiro", "Caçador", "Druida", "Guerreiro", "Ladino"], power: "Investida Tempestade" },
  { name: "Betsumial", title: "Deus dos Vigias", status: 1, races: ["Anões", "Elfos", "Hynne", "Kliren", "Naidoras"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Cavaleiro", "Guerreiro", "Ladino", "Paladino"], power: "Olhos do Vigia" },
  { name: "Blinar", title: "Deus das Máscaras", status: 2, races: ["Goblins", "Hynne", "Medusas", "Osteon", "Sílfides", "Sulfure"], classes: ["Bardo", "Bucaneiro", "Ladino", "Nobre"], power: "Máscara Mística" },
  { name: "Caerdellach", title: "Deus dos Unicórnios", status: 3, races: ["Aggelus", "Centauros", "Dahllan", "Eiradaan", "Elfos", "Meios-elfos", "Sílfides"], classes: ["Cavaleiro", "Druida", "Treinador", "Paladino"], power: "Pureza Corporal" },
  { name: "Canastra", title: "Deus das Armadilhas", status: 2, races: ["Finntroll", "Gnolls", "Goblins", "Harpias", "Hynne", "Kliren", "Kobolds", "Nezumi", "Sílfides", "Trogs", "Lâmias"], classes: ["Bardo", "Caçador", "Inventor", "Ladino"], power: "Dom de Armadilheiro" },
  { name: "Canora", title: "Deusa da Canção", status: 2, races: ["Anões", "Elfos", "Harpias", "Hynne", "Qareen", "Sátiros", "Sereias/tritões", "Sílfides"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Nobre", "Paladino"], power: "Canção Divina" },
  { name: "Cette", title: "Deus dos Arqueiros", status: 3, races: ["Elfos", "Medusas", "Naidoras"], classes: ["Caçador", "Inventor", "Guerreiro", "Nobre", "Paladino"], power: "Disparo Sublime" },
  { name: "Champarr", title: "Deus dos Jogos", status: 3, races: ["Anões", "Elfos", "Hynne", "Sátiros", "Sílfides"], classes: ["Bardo", "Bucaneiro", "Guerreiro", "Ladino", "Lutador", "Nobre"], power: "Jogada Decisiva" },
  { name: "Dahriol", title: "Deus dos Selos", status: 1, races: ["Anões", "Elfos", "Qareen"], classes: ["Arcanista", "Bardo", "Cavaleiro", "Guerreiro", "Nobre", "Paladino"], power: "Selo Impedidor" },
  { name: "Drumak", title: "Deus do Duelo", status: 1, any: true, note: "Quaisquer \"combatentes\": a critério do mestre, quem usa o combate físico como tática principal (GdDM, Drumak).", power: "Um Contra Um" },
  { name: "Dunsark", title: "Deus dos Mercenários", status: 2, races: ["Gnolls", "Goblins", "Kobolds", "Lefou", "Nezumi", "Orcs", "Osteon", "Suraggel", "Trogs"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Guerreiro", "Ladino", "Lutador", "Nobre"], power: "Armas e Espólios" },
  { name: "Elrophin", title: "Deus da Vaidade", status: 3, races: ["Elfos", "Goblins", "Medusas", "Minauros", "Minotauros", "Naidoras", "Qareen", "Suraggel", "Tabrachi"], classes: ["Bardo", "Bucaneiro", "Cavaleiro", "Guerreiro", "Lutador", "Nobre"], power: "Vanglória" },
  { name: "Escamandra", title: "Deusa da Permanência", status: 1, races: ["Anões", "Centauros", "Elfos", "Golens", "Medusas", "Osteon"], classes: ["Arcanista", "Bárbaro", "Caçador", "Cavaleiro", "Druida", "Nobre"], power: "Olhar Atordoante" },
  { name: "Esmeralda", title: "Deusa das Joias", status: 2, races: ["Anões", "Elfos", "Qareen", "Sílfides"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Inventor", "Ladino", "Nobre"], power: "Toque de Esmeralda" },
  { name: "Garanaam", title: "Deus das Charadas", status: 2, races: ["Goblins", "Kliren", "Qareen"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Inventor", "Ladino"], power: "Na Ponta da Língua" },
  { name: "Garth", title: "Deus da Pólvora", status: 2, races: ["Anões", "Goblins", "Hobgoblins", "Kliren", "Meios-orcs", "Minauros", "Osteon", "Sulfure"], classes: ["Bucaneiro", "Caçador", "Inventor", "Ladino"], power: "Pólvora Sagrada" },
  { name: "Goharom", title: "Deus dos Machados", status: 4, races: ["Anões", "Galokk", "Trogs"], classes: ["Bárbaro", "Caçador", "Cavaleiro", "Guerreiro", "Inventor"], power: "Amor ao Machado" },
  { name: "Granto", title: "Deus dos Escultores", status: 4, races: ["Anões", "Golens", "Kliren", "Qareen"], classes: ["Bárbaro", "Cavaleiro", "Guerreiro", "Inventor", "Lutador", "Nobre"], power: "Âmago de Escultor" },
  { name: "Gratissa", title: "Deusa da Hospitalidade", status: 2, races: ["Anões", "Centauros", "Elfos", "Hynne", "Minotauros", "Qareen"], classes: ["Bardo", "Bucaneiro", "Caçador", "Druida", "Nobre", "Paladino"], power: "Igual ao Lar" },
  { name: "Gwendolynn", title: "Deusa da Liberdade", status: 3, races: ["Dahllan", "Duendes", "Elfos", "Elfos-do-mar", "Eiradaan", "Galokk", "Goblins", "Lefou", "Minotauros", "Qareen", "Kliren", "Sátiros", "Sílfides", "Velocis"], classes: ["Bardo", "Bucaneiro", "Inventor", "Ladino", "Paladino"], power: "Liberdade Irrestrita", source: "Deuses de Arton p. 231" },
  { name: "Hippion", title: "Deus dos Cavalos", status: 4, races: ["Aggelus", "Centauros", "Eiradaan", "Manotauros"], classes: ["Bárbaro", "Caçador", "Cavaleiro", "Druida", "Guerreiro", "Nobre", "Treinador", "Paladino"], power: "Ginete Altivo" },
  { name: "Hurlaagh", title: "Deus dos Hobgoblins", status: 3, races: ["Goblins", "Hobgoblins", "Minotauros", "Orcs"], classes: ["Bárbaro", "Caçador", "Cavaleiro", "Guerreiro"], power: "Selvageria Marcial" },
  { name: "Hydora", title: "Dragão-Rei das Nuvens", status: 4, races: ["Elfos", "Kallyanach", "Kliren", "Naidoras", "Qareen", "Sílfides", "Suraggel", "Tengu"], classes: ["Arcanista", "Bardo", "Caçador", "Cavaleiro", "Guerreiro", "Inventor"], power: "Alcançar os Céus" },
  { name: "Inghlblhpholstgt", title: "a Grande Divindade Anfíbia", status: 3, races: ["Dahllan", "Goblins", "Lefou", "Sereias/tritões", "Tabrachi", "Trogs"], classes: ["Arcanista", "Bárbaro", "Caçador", "Druida", "Ladino", "Treinador"], power: "Salto Anurídeo" },
  { name: "Irione", title: "Deus da Sedução", status: 3, races: ["Elfos", "Harpias", "Medusas", "Nagahs", "Naidoras", "Sereias/tritões", "Sílfides", "Suraggel", "Lâmias"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Ladino", "Lutador", "Nobre"], power: "Fisgar Corações" },
  { name: "Jandra", title: "Deusa das Boas Maneiras", status: 2, races: ["Aggelus", "Anões", "Elfos", "Golens", "Hynne", "Minotauros"], classes: ["Bardo", "Cavaleiro", "Nobre"], power: "Etiqueta à Toda Hora" },
  { name: "Klangor", title: "Deus das Armaduras", status: 4, races: ["Aggelus", "Anões", "Salamandras"], classes: ["Cavaleiro", "Guerreiro", "Inventor", "Paladino"], power: "Manutenção Sagrada" },
  { name: "Kurur Lianth", title: "Deus Vulcão de Khubar", status: 1, races: ["Qareen", "Suraggel", "Trogs", "Salamandras"], classes: ["Bárbaro", "Bardo", "Druida", "Guerreiro", "Lutador"], power: "Alma em Erupção" },
  { name: "Laan", title: "Deus das Viagens", status: 3, races: ["Goblins", "Golens", "Kliren", "Lefou", "Naidoras"], classes: ["Bardo", "Bucaneiro", "Caçador", "Guerreiro", "Paladino"], power: "Pé na Estrada" },
  { name: "Lamashtu", title: "Deusa da Matança", status: 4, races: ["Medusas", "Minotauros", "Osteon", "Sulfure", "Trogs", "Manotauros"], classes: ["Bárbaro", "Bucaneiro", "Guerreiro", "Ladino", "Lutador", "Nobre"], power: "Furacão de Lâminas" },
  { name: "Lupan", title: "Deus dos Caçadores", status: 2, races: ["Dahllan", "Elfos", "Medusas", "Sereias/tritões", "Trogs"], classes: ["Bárbaro", "Caçador", "Druida", "Ladino", "Treinador"], power: "Passo do Caçador" },
  { name: "Luvithy", title: "Deusa da Peste", status: 2, races: ["Dahllan", "Kobolds", "Nezumi", "Orcs", "Osteon", "Sulfure", "Trogs"], classes: ["Arcanista", "Bárbaro", "Caçador", "Druida", "Guerreiro", "Ladino"], power: "Toque Pestilento" },
  { name: "Marina", title: "Deusa dos Marinheiros", status: 3, races: ["Elfos", "Elfos-do-mar", "Hynne", "Kappa", "Minotauros", "Qareen", "Sereias/tritões"], classes: ["Arcanista", "Bárbaro", "Bucaneiro", "Caçador", "Druida", "Ladino"], power: "Mar Aberto" },
  { name: "Mauziell", title: "Deusa das Avós", status: 4, races: ["Anões", "Centauros", "Duendes", "Elfos", "Gnolls", "Lefou", "Qareen", "Hynne", "Sátiros", "Tengu"], classes: ["Arcanista", "Bardo", "Caçador", "Cavaleiro", "Guerreiro", "Nobre", "Paladino"], power: "Guardei para Você", source: "Deuses de Arton p. 231–233" },
  { name: "Mzzileyn", title: "Dragão-Rei das Trevas", status: 3, races: ["Finntroll", "Gnolls", "Goblins", "Kallyanach", "Nagah", "Tengu"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Ladino"], power: "Sombras Venenosas" },
  { name: "Nerelim", title: "Deusa da Água Doce", status: 2, races: ["Elfos", "Elfos-do-mar", "Hynne", "Kappa", "Minotauros", "Qareen", "Sereias/tritões"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Druida", "Treinador"], power: "Água da Vida" },
  { name: "Neruíte", title: "Deusa do Sono", status: 2, races: ["Aggelus", "Elfos", "Qareen", "Sereias/tritões", "Sílfides"], classes: ["Arcanista", "Bardo", "Caçador", "Nobre"], power: "Sono Reparador" },
  { name: "O Deus Cristal de Urielka", status: 1, races: ["Aggelus", "Elfos", "Hynne", "Qareen"], classes: ["Bardo", "Caçador", "Cavaleiro", "Nobre", "Paladino"], power: "Conjurar Cristal" },
  { name: "O Deus das Cidades", status: 4, races: ["Anões", "Elfos", "Goblins", "Hynne", "Kliren", "Minotauros"], classes: ["Arcanista", "Bardo", "Inventor", "Ladino", "Lutador", "Nobre"], power: "Manha da Cidade" },
  { name: "O Deus do Medo", status: 4, races: ["Bugbears", "Lefou", "Minotauros", "Medusas", "Osteon", "Sulfure", "Trogs", "Voracis", "Manotauros"], classes: ["Arcanista", "Bárbaro", "Bardo", "Bucaneiro", "Guerreiro", "Ladino", "Lutador"], power: "Medo Verdadeiro" },
  { name: "Piscigeros", title: "Deus dos Homens-Peixes", status: 1, races: ["Dahllan", "Elfos-do-mar", "Hynne", "Kappa", "Minotauros", "Sereias/tritões"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Druida", "Treinador"], power: "Bolha Hídrica" },
  { name: "Rhond", title: "Deus das Armas", status: 3, races: ["Anões", "Elfos", "Golens", "Minotauros", "Salamandras"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Cavaleiro", "Guerreiro", "Inventor", "Nobre"], power: "Artista das Armas" },
  { name: "Sartan", title: "Deus da Desolação", status: 4, any: true, power: "Inimigo dos Deuses" },
  { name: "Sckhar", title: "Dragão-Rei do Fogo", status: 5, races: ["Elfos", "Kallyanach", "Meios-elfos", "Salamandras"], classes: ["Arcanista", "Bardo", "Cavaleiro", "Nobre", "Treinador"], power: "Ego" },
  { name: "Sunnary", title: "Deusa da Culinária", status: 2, races: ["Aggelus", "Anões", "Elfos", "Hynne", "Qareen"], classes: ["Bardo", "Druida", "Nobre", "Paladino"], power: "Alimento da Alma" },
  { name: "Tamagrah", title: "Deus da Ilha Viva", status: 3, races: ["Anões", "Dahllan", "Elfos", "Hynne", "Sílfides"], classes: ["Bárbaro", "Bucaneiro", "Caçador", "Druida", "Treinador"], power: "Casco de Tartaruga" },
  { name: "Teldiskan", title: "Gigante Máximo", status: 1, races: ["Dahllan", "Gnolls", "Harpias", "Hynne", "Kallyanach", "Medusas", "Ogros", "Trogs"], classes: ["Bárbaro", "Caçador", "Druida", "Lutador"], power: "Despertar do Gigante" },
  { name: "Tessalus", title: "Deus dos Elfos-do-Mar", status: 3, races: ["Elfos-do-mar", "Qareen"], classes: ["Bárbaro", "Bucaneiro", "Caçador"], power: "Arsenal do Oceano" },
  { name: "Tibar", title: "Deus do Comércio", status: 5, races: ["Anões", "Elfos", "Golens", "Hynne", "Kallyanach", "Kliren", "Minotauros", "Nagahs", "Qareen"], classes: ["Arcanista", "Bardo", "Bucaneiro", "Caçador", "Guerreiro", "Inventor", "Nobre"], power: "Incentivador da Economia", source: "Deuses de Arton p. 233" },
  { name: "Toris", title: "Deusa de Jallar", status: 1, races: [], classes: ["Caçador", "Cavaleiro", "Guerreiro", "Ladino", "Nobre", "Paladino"], power: "Véu de Toris" },
  { name: "Tukala", title: "Deusa dos Texugos Alados", status: 1, races: ["Duendes", "Goblins", "Kobolds", "Sílfides"], classes: ["Bárbaro", "Bardo", "Caçador", "Druida", "Inventor", "Treinador"], power: "Revoada de Texugos" },
  { name: "Ur", title: "Deus dos Carvalhos", status: 3, races: ["Anões", "Dahllan", "Eiradaan", "Elfos", "Sílfides"], classes: ["Bárbaro", "Caçador", "Druida"], power: "Trilhas das Árvores Antigas" },
  { name: "Yasshara", title: "Deusa da Opressão", status: 3, races: ["Anões", "Elfos", "Finntroll", "Minotauros"], classes: ["Cavaleiro", "Guerreiro", "Nobre"], power: "Oprimir Escolhas" },
  { name: "Zadbblein", title: "Dragoa-Rainha das Florestas", status: 4, races: ["Centauros", "Dahllan", "Eiradaan", "Elfos", "Kallyanach", "Sátiros", "Tabrachi", "Trogs"], classes: ["Arcanista", "Bárbaro", "Caçador", "Druida", "Guerreiro", "Treinador"], power: "Natureza Gloriosa" },
  { name: "Zakharov", title: "Deus da Bravura", status: 4, races: ["Anões", "Centauros", "Golens", "Minotauros", "Trogs"], classes: ["Bárbaro", "Cavaleiro", "Guerreiro", "Lutador", "Paladino"], power: "Irmão da Coragem" }
].map(g => Object.freeze(g)));

const BY_NAME = new Map(MINOR_GODS.map(g => [fold(g.name), g]));

/** Deus menor pelo nome (como gravado em `system.detalhes.divindade`). */
export const minorGod = name => BY_NAME.get(fold(name ?? '')) ?? null;

/** Nome de exibição: "Akok, Deus dos Lobos". */
export const minorGodLabel = g => (g.title ? `${g.name}, ${g.title}` : g.name);

/**
 * Raça no singular e sem acento, para comparar com a lista do livro ("anões" = "Anão", "sereias/tritões" = "Sereia/Tritão").
 * Variante no nome do item não conta: "Moreau - Herança da Raposa" = "Moreau", "Nagah (Fêmea)" = "Nagah".
 */
function raceForms(name) {
  return fold(name).replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '').split('/').map(part => part.split('-').map(w => w.replace(/oes$/, 'ao').replace(/ens$/, 'em').replace(/s$/, '')).join('-').trim());
}

/** A raça está numa lista de raças do livro (singular ou plural)? */
export function raceInList(race, list = []) {
  if (!race) return false;
  const mine = new Set(raceForms(race));
  return list.some(r => raceForms(r).some(f => mine.has(f)));
}

/** PM do segundo poder concedido para classes divinas (GdDM p. 3): 1 + status, limitado pelo nível. */
export const minorGodPm = (g, level = 1) => Math.min(1 + (Number(g?.status) || 0), Math.max(1, Number(level) || 1));
