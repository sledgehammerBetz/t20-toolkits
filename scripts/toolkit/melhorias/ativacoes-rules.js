/**
 * Encantos de armadura, escudo e esotérico que se ativam (funções puras). Textos das dicas do sistema 1.5.015 (JdA,
 * encantos de armadura) e dos itens da Biblioteca (Heróis de Arton).
 *
 * Campos: pm; acao (texto); por ('rodada' | 'cena': limite de usos); dura (texto de duração, como o das condições);
 * changes/flags (efeito em quem ativa); temp (PV temporários); magia (põe a magia na ficha); area { metros, key, status,
 * dura } (inimigos no alcance fazem o teste contra a CD); dano (fórmula contra os alvos marcados); custo ('magia': pergunta
 * quantos PM); porCirculo (PM por círculo: pergunta o círculo); sustenta (PM por turno); levanta (só com 0 PV ou menos: os
 * PV com que fica); faz ('encadear' | 'injetar': ação própria em ativacoes.js).
 */
const ch = (key, value, mode = 2) => ({ key, value: String(value), mode, priority: 0 });
const A = o => Object.freeze({ pm: 0, acao: '', por: '', dura: '', changes: [], ...o });

export const ACTIVATIONS = Object.freeze({
  winged: A({ label: 'Abrir as asas', pm: 2, sustenta: 1, changes: [ch('system.attributes.movement.fly.base', 12, 4)], note: 'Voo 12m. 1 PM no início de cada turno seu para manter.' }),
  animated: A({ label: 'Soltar o escudo no ar', pm: 1, acao: 'movimento', dura: 'cena', so: ['escudo'], note: 'O escudo flutua: mesma Defesa e as duas mãos livres até o fim da cena.' }),
  frightful: A({ label: 'Onda de medo', pm: 2, acao: 'movimento', area: { metros: 9, key: 'vont', status: 'abalado', dura: 'cena' }, note: 'Inimigos em alcance curto: Vontade (CD Car) ou abalados até o fim da cena.' }),
  hypnotic: A({ label: 'Luzes hipnóticas', pm: 3, acao: 'padrão', area: { metros: 9, key: 'vont', status: 'fascinado', dura: '1d6 rodadas' }, note: 'Inimigos em alcance curto: Vontade (CD Car) ou fascinados por 1d6 rodadas.' }),
  blinding: A({ label: 'Clarão', pm: 2, acao: 'movimento', area: { metros: 9, key: 'refl', status: 'cego', dura: '1 rodada' }, note: 'Inimigos em alcance curto: Reflexos (CD Car) ou cegos por 1 rodada.' }),
  caustic: A({ label: 'Gotejar ácido', pm: 2, acao: 'movimento', dura: 'cena', changes: [ch('dano', '1d4[acido]')], uso: { attack: true }, note: 'Seus ataques causam +1d4 de ácido até o fim da cena (já vem marcado ao atacar).' }),
  frost: A({ label: 'Cobrir-se de gelo', pm: 2, acao: 'movimento', temp: 10, note: '10 PV temporários até o fim da cena.' }),
  incandescent: A({ label: 'Emitir labaredas', pm: 2, acao: 'movimento', dura: 'cena', flags: { labaredas: '1d6[fogo]' }, note: 'No início de cada turno seu, 1d6 de fogo em todas as criaturas adjacentes.' }),
  lightning: A({ label: 'Arcos voltaicos', pm: 2, acao: 'movimento', dura: 'cena', flags: { retaliar: '2d6[eletricidade]' }, note: 'Quem atacar você em corpo a corpo sofre 2d6 de eletricidade.' }),
  illusory: A({ label: 'Disfarçar o item', pm: 1, acao: 'movimento', dura: 'permanente', note: 'O item parece uma roupa comum. Visão da Verdade o revela.' }),
  zealous: A({ label: 'Tomar o ataque no lugar do aliado', pm: 1, por: 'rodada', note: 'Aliado adjacente alvo de um ataque: você vira o alvo.' }),
  reflecting: A({ label: 'Refletir a magia', custo: 'magia', por: 'rodada', note: 'PM igual ao custo da magia: ela volta ao conjurador, com os mesmos efeitos e CD.' }),
  ghostly: A({ label: 'Manto de Sombras', magia: 'Manto de Sombras', note: 'Põe a magia na sua ficha, para lançar pelo sistema.' }),
  'bib-anulador': A({ label: 'Anular a magia', porCirculo: 3, por: 'rodada', note: 'Você é alvo de uma magia: 3 PM por círculo dela para anulá-la.' }),
  'bib-estigio': A({ label: 'Ficar com 1 PV', pm: 5, por: 'cena', levanta: 1, note: 'Reduzido a 0 PV ou menos: em vez disso, você fica com 1 PV.' }),
  'bib-reforjado': A({ label: 'Forçar nova rolagem de ataque', por: 'cena', note: 'O inimigo rola de novo o ataque que acabou de fazer contra você.' }),
  'bib-usado': A({ label: 'Rolar de novo o 1 natural', por: 'dia', note: 'Teste de perícia com o item que deu 1 natural: role de novo.' }),
  'bib-prudente': A({ label: 'Falha crítica com duas rolagens', por: 'dia', note: 'Regra opcional Falhas Críticas: role duas vezes na Tabela 4-6 e escolha.' }),
  'bib-brasonado': A({ label: 'Trocar a Diplomacia', por: 'cena', note: 'Primeiro teste de Diplomacia da cena para mudar atitude: use a perícia em que o item dá bônus, com quem admira ostentação.' }),
  'bib-injetora': A({ label: 'Carregar ou ingerir a dose', faz: 'injetar', note: 'Cabe 1 dose de preparado ou poção. Carregar: ação completa. Ingerir: ação de movimento.' }),
  'bib-encadeado': A({ label: 'Saltar para outro inimigo', por: 'cena', faz: 'encadear', note: 'Sua magia reduziu um inimigo a 0 PV: marque outro no alcance dela. Ele sofre metade do dano, com a mesma resistência.' }),
  'bib-arboreo': A({ label: 'Controlar Plantas', magia: 'Controlar Plantas' }),
  'bib-geomantico': A({ label: 'Controlar Terra', magia: 'Controlar Terra' }),
  'bib-luminescente': A({ label: 'Luz', magia: 'Luz' }),
  'bib-reanimador': A({ label: 'Curar Ferimentos', magia: 'Curar Ferimentos' }),
  'bib-sombria': A({ label: 'Escuridão', magia: 'Escuridão' }),
  'bib-reflexiva': A({ label: 'Refletir a magia', custo: 'magia', por: 'rodada', note: 'PM igual ao círculo da magia: ela volta ao conjurador, com os mesmos efeitos e CD.' }),
  'bib-etereo': A({ label: 'Ficar incorpóreo', pm: 3, por: 'cena', dura: '1 rodada', changes: [ch('flags.t20-toolkit.def.incorporeo', 1, 5)], note: 'Ignora ataques e efeitos não mágicos por 1 rodada.' }),
  'bib-vortice': A({ label: 'Redemoinho', pm: 1, puxa: { key: 'fort' }, note: 'Uma criatura marcada em alcance curto: Fortitude (CD For) ou é puxada até ficar adjacente a você.' }),
  'bib-replicante': A({ label: 'Devolver com os espinhos', pm: 1, dano: '2d6', devolve: true, note: 'Atingido em corpo a corpo: marque o atacante. Ele sofre 2d6 e você recupera o mesmo valor do dano sofrido.' }),
  'bib-gargula': A({ label: 'Convocar a gárgula', pm: 2, parceiro: 'combatente', note: 'Parceiro combatente iniciante até o fim da cena.' }),
  'bib-egide': A({ label: 'Ignorar o dano à distância', pm: 3, por: 'cena', desfaz: true, note: 'Depois de sofrer dano de um ataque à distância: use o Desfazer do cartão de dano.' }),
  thorny: A({ label: 'Espinhos no agarrão', dano: '@for[perfuracao]', so: ['leve', 'pesada'], note: 'A criatura marcada sofre perfuração igual à sua Força. Pela manobra Agarrar do Toolkit isto já é automático; use o botão só no agarrão feito por fora dela.' })
});

/** O que o item ativa: [{ key, ...ACTIVATIONS[key] }]. */
export const activationsFor = (cat, { upgrades = [], enchants = [] } = {}) => [...enchants, ...upgrades]
  .filter(k => ACTIVATIONS[k] && (!ACTIVATIONS[k].so || ACTIVATIONS[k].so.includes(cat)) && (k !== 'frost' && k !== 'thorny' || ['leve', 'pesada', 'escudo'].includes(cat)))
  .map(k => ({ key: k, ...ACTIVATIONS[k] }));

/** CD do encanto: a base da ficha (10 + metade do nível) + o atributo. */
export const enchantDC = (base, attr) => (Number(base) || 10) + (Number(attr) || 0);

/** Pena de kraken na armadura: quem erra em corpo a corpo perde PV. */
export const krakenLoss = items => items.reduce((n, i) => n + (i.material !== 'kraken-feather' ? 0 : i.cat === 'pesada' ? 10 : ['leve', 'escudo'].includes(i.cat) ? 5 : 0), 0);

/**
 * Pena de kraken na arma: no crítico o dano da arma sobe dois passos antes de multiplicar. `base`: dado da arma ("1d8"),
 * `rolled`: dados já multiplicados na rolagem. Devolve a fórmula nova, ou '' se não há passo acima.
 */
export function krakenDice(base, rolled, tables = [], steps = 2) {
  const row = tables.find(t => t.includes(base));
  const n = Number(/^(\d+)d/.exec(base)?.[1]) || 0;
  if (!row || !n) return '';
  const next = row[Math.min(row.length - 1, row.indexOf(base) + steps)];
  const m = /^(\d+)d(\d+)$/.exec(next);
  return !m || next === base ? '' : `${Number(m[1]) * Math.max(1, Math.round(rolled / n))}d${m[2]}`;
}

/**
 * Bônus de resistência que dependem da origem do efeito (magia, necromancia, veneno...). Itens não acumulam entre si: vale
 * o melhor item (JdA p. 226); no mesmo item, o material soma com o melhor encanto (p. 166 e 334). `items`: [{ cat, material, enchants }].
 */
export function saveBonuses(items = [], { tags = [], types = [], key = '' } = {}) {
  const magic = tags.some(t => ['magico', 'arcano', 'divino'].includes(t));
  let best = {}, top = [];
  const total = l => l.reduce((n, b) => n + b.value, 0);
  const add = (group, value, label) => { if (value > (best[group]?.value ?? 0)) best[group] = { value, label }; };
  let two = false;
  for (const i of items) {
    best = {};
    const armor = ['leve', 'pesada', 'escudo'].includes(i.cat), has = k => (i.enchants ?? []).includes(k);
    if (armor && magic && has('abascanth')) add('encanto', 5, 'Abascanto');
    if (armor && tags.includes('necromancia') && has('blessed')) add('encanto', 5, 'Abençoado');
    if (armor && tags.includes('divino') && has('bib-arboreo')) add('encanto', 5, 'Arbóreo');
    if (armor && key === 'fort' && tags.includes('veneno') && has('bib-esmerico')) add('encanto', 5, 'Esmérico');
    if (armor && (tags.includes('necromancia') || tags.includes('veneno')) && has('bib-pristino')) add('encanto', 5, 'Prístino');
    if (armor && (tags.includes('medo') || tags.includes('mental')) && has('bib-purificador')) add('encanto', 5, 'Purificador');
    if (magic && i.material === 'dark-wood' && ['escudo', 'esoterico'].includes(i.cat)) add(`tollon-${i.cat}`, 2, 'Madeira Tollon');
    if (magic && armor && i.material === 'dragon-leather') add(`dragao-${i.cat === 'escudo' ? 'escudo' : 'armadura'}`, i.cat === 'pesada' ? 5 : 2, 'Couro de dragão');
    if (armor && types.includes('frio') && i.material === 'sun-crystal') two = true;
    if (total(Object.values(best)) > total(top)) top = Object.values(best);
  }
  return { bonus: top, dois: two };
}
