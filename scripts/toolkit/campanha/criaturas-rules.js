/**
 * Personagens licantropos e vampiros, Masaru, aço sillariano e kum'shrak — regras puras.
 * Bestiário de Arton p. 109–111 e 162–163; Dragão Brasil #197 p. 27; Coração de Rubi p. 67; Revista T20 #26 p. 17–18;
 * Guia de NPCs p. 34; Maldição do Menestrel, Dragão Brasil #206 p. 47.
 */
const o = Object.freeze;
const int = v => Math.floor(Number(v)) || 0;
const A = (key, value, mode = 2) => o({ key, value: String(value), mode });
const claws = (name, dice, type, crit = 2) => o({ name, dice, type, crit });

/* ---------- licantropos ---------- */

/** Formas. `speed`: deslocamento novo; `weapons`: armas naturais; `hybrid`: guarda o equipamento com os efeitos. */
export const FORMS = o({
  hibrida: o({ label: 'Forma híbrida', changes: o([A('system.atributos.for.bonus', 2)]), weapons: o([claws('Mordida', '1d6', 'perfuracao'), claws('Garra', '1d6', 'corte'), claws('Garra', '1d6', 'corte')]), text: '+2 em Força, mordida e duas garras. Ao agredir com outra arma, 1 PM por ataque extra com a mordida e 1 PM com uma garra livre. O equipamento vestido some, mas mantém os efeitos.' }),
  lobo: o({ label: 'Forma de lobo', speed: 15, changes: o([A('system.atributos.for.bonus', 2)]), weapons: o([claws('Mordida', '1d6', 'perfuracao')]), text: '+2 em Força, mordida e deslocamento 15 m. Acertou a mordida: pode derrubar como ação livre.' })
});
export const LYCAN = o({ pm: 3, dc: 25, step: 5, book: 'Bestiário de Arton p. 109' });
/** Teste de Vontade para não se transformar: +5 por teste, −5 no teste de quem participou da violência. */
export const lycanDC = tests => LYCAN.dc + LYCAN.step * Math.max(0, int(tests));
/** Um d20 por teste, ou o melhor de dois com Controlar Licantropia. Devolve { ok, tests }: falhar volta a CD para 25. */
export function lycanNight({ rolls = [10], bonus = 0, joined = false, tests = 0 }) {
  const total = Math.max(...rolls) + int(bonus) - (joined ? 5 : 0), dc = lycanDC(tests), ok = total >= dc;
  return { total, dc, ok, tests: ok ? int(tests) + 1 : 0 };
}
/** Aversão a mitral: +1 de dano por dado. */
export const mitralExtra = dice => Math.max(0, int(dice));

/* ---------- vampiros ---------- */

export const BLESSINGS = o(['Cura Acelerada', 'Dominação Vampírica', 'Drenar Sangue', 'Forma de Lobo', 'Forma de Morcego', 'Garras', 'Manto das Sombras', 'Passo Vampírico', 'Predador Sorrateiro', 'Presença Majestosa', 'Resiliência Sombria']);
const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const KEYS = BLESSINGS.map(fold);
/** Quantas bênçãos vampíricas a ficha tem (pelo nome dos poderes). Mínimo 1. */
export const blessingCount = names => Math.max(1, new Set(names.map(fold).map(n => n.replace(/^bencao vampirica:?\s*/, '')).filter(n => KEYS.includes(n))).size);
/** Dias entre refeições: sete, menos um por bênção além da primeira, no mínimo um. */
export const thirstDays = n => Math.max(1, 7 - (Math.max(1, int(n)) - 1));
export const DIET = o({
  humanoide: o({ label: 'Humanoide', text: 'Alimento normal: sem benefício nem penalidade.' }),
  animal: o({ label: 'Animal', text: 'Fica fraco até beber de outro tipo de criatura.' }),
  espirito: o({ label: 'Espírito', text: 'Por um dia, +2 PM por patamar do espírito e +2 na CD das habilidades mágicas.' }),
  monstro: o({ label: 'Monstro', text: 'Por um dia, +1 em Força e −2 nas perícias de Carisma, menos Intimidação.' })
});
export function dietChanges(kind, tier = 1) {
  if (kind === 'espirito') return [A('system.attributes.pm.bonus.total', 2 * Math.max(1, int(tier))), A('system.attributes.cd', 2)];
  if (kind === 'monstro') return [A('system.atributos.for.bonus', 1), ...['ades', 'atua', 'dipl', 'enga', 'joga'].map(k => A(`system.pericias.${k}.bonus`, -2))];
  return [];
}
/** Doses que uma vítima aguenta por semana. */
export const doseLimit = size => ({ min: 1, peq: 1, med: 2, gra: 2, eno: 5, col: 5 }[size] ?? 2);
/** Condição pela dose número `n` da semana; '' se ainda não passou do limite. */
export const doseHarm = (n, size) => ['', 'fatigado', 'exausto', 'inconsciente', 'morto'][Math.min(4, Math.max(0, int(n) - doseLimit(size)))];

/* ---------- Masaru ---------- */

export const MASARU = o({
  book: 'Coração de Rubi p. 67',
  levels: o(['iniciante', 'veterano', 'mestre']),
  text: o(['+2 em ataques corpo a corpo.', 'Também: uma vez por rodada, +3d6 de eletricidade, fogo ou frio num ataque corpo a corpo.', 'Também: uma vez por cena, um mahou-jutsu.']),
  tasks: o(['', 'Conversar sobre a Tormenta; contar sobre quem perdeu; treinar com ele em Ozora.', 'Aprender mahou-jutsu; achar uma relíquia de Tamu-ra.']),
  jutsu: o({
    espirito: 'Forma Espiritual: invisível e incorpóreo por 1d6 rodadas', corpo: 'Integridade Corporal: recupera 6d8 PV',
    mente: 'Mente Ausente: imune a confusão e +2 em ataques e Vontade até o fim da cena', toque: 'Toque Paralisante: ao acertar, Fortitude (CD Sab) ou paralisado por 1d4 rodadas'
  })
});

/* ---------- aço sillariano ---------- */

export const SHARDS = 10;
const Q = (id, label, text, extra = {}) => o({ id, label, text, many: true, ...extra });
/** `per(n)`: texto com a qualidade comprada n vezes. `use`: efeito para marcar na janela de uso. */
export const QUALITIES = o([
  Q('absorcao', 'Absorção', n => `Uma vez por cena, ao causar dano: recupera ${n} PM.`),
  Q('arma', 'Arma', n => `Dano ${n} passo${n > 1 ? 's' : ''} maior.`, { weapon: true, use: n => [['passos', n]] }),
  Q('defesa', 'Defesa', n => `+${2 * n} na Defesa.`),
  Q('guarda', 'Guarda', n => `+2 em resistência e, ${n} vez${n > 1 ? 'es' : ''} por cena, ignora a Teofagia.`, { saves: n => (n ? 2 : 0) }),
  Q('impedimento', 'Impedimento', n => `${n} vez${n > 1 ? 'es' : ''} por cena, a criatura rola de novo um teste de resistência.`),
  Q('magia', 'Magia', () => '+5 na CD das habilidades mágicas.', { many: false }),
  Q('mente', 'Mente', n => `+${2 * n} em perícias, menos ataque e resistência.`, { skills: n => 2 * n }),
  Q('perseguidora', 'Perseguidora', n => `+${2 * n} em ataques, e a imunidade a críticos e furtivos só reduz à metade.`, { weapon: true, use: n => [['ataque', 2 * n]] }),
  Q('potencia', 'Potência', () => '−1 PM no custo das habilidades.', { many: false }),
  Q('resistencia', 'Resistência', () => 'RD 5 contra o dano delas.', { many: false }),
  Q('antidevoto', 'Antidevoto', () => 'Vale também contra aspectos, qareen, suraggel e devotos.', { many: false })
]);
/** Limpa a escolha { id: vezes }: tira as que não cabem no item e as repetidas que não acumulam. */
export function cleanQualities(raw = {}, isWeapon = false) {
  return Object.fromEntries(QUALITIES.map(q => [q.id, q.weapon && !isWeapon ? 0 : Math.min(q.many ? 99 : 1, Math.max(0, int(raw?.[q.id])))]).filter(([, n]) => n));
}
export const shardCost = q => SHARDS * Object.values(q).reduce((s, n) => s + n, 0);
/** `target`: { raca/tipo e divindade em texto }. A criatura conta como divina? */
export function isDivine({ tipo = '', nome = '', raca = '', deus = '' } = {}, antidevout = false) {
  const text = fold(`${tipo} ${nome} ${raca}`);
  if (/\b(abissal|celestial|genio|avatar|fullgori?|deus|deusa|demonio|diabo|anjo)\b/.test(text)) return true;
  return !!antidevout && (/\b(aspecto|qareen|suraggel|aggelus|sulfure)\b/.test(text) || !!fold(deus));
}

/* ---------- kum'shrak ---------- */

export const KUM = o({ book: 'Guia de NPCs p. 34', own: o({ eviscerador: 'Eviscerador: sangrando (Fortitude CD For evita)', necrotico: 'Necrótico: fraco (Fortitude CD For evita)', peconhento: 'Peçonhento: perde 1d6 PV por veneno' }) });
export function kumStage(kills) {
  const k = Math.max(0, int(kills));
  let ups = 0;
  for (let n = 10; n <= k && ups < 4; n *= 2) ups += 1;
  const form = k >= 5 ? 'machado' : k >= 1 ? 'clava' : 'osso';
  return { kills: k, form, upgrades: ups, next: k < 1 ? 1 : k < 5 ? 5 : ups < 4 ? 10 * 2 ** ups : 0, label: { osso: 'osso (arma improvisada)', clava: 'clava', machado: 'machado de batalha' }[form] };
}

/* ---------- Maldição do Menestrel ---------- */

export const MINSTREL = o({ dc: 15, rounds: 3, book: 'Dragão Brasil #206 p. 47' });
/** Início de turno com 0 PV ou menos. `count`: rodadas nesta cena. Na terceira, morre para sempre. */
export const minstrelRound = count => { const n = int(count) + 1; return { count: n, dies: n >= MINSTREL.rounds }; };
