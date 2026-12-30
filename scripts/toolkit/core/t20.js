/**
 * Leitura da ficha do Tormenta20 1.5.015.
 * Todos os campos usados aqui foram conferidos no código-fonte do sistema. Não adicione campos sem conferir.
 */

export const SPELL_TYPES = Object.freeze({ arc: 'Arcana', div: 'Divina', uni: 'Universal', eng: 'Engenhoca', sim: 'Simulacro' });
export const SPELL_SCHOOLS = Object.freeze({
  abj: 'Abjuração', adv: 'Adivinhação', con: 'Convocação', enc: 'Encantamento',
  evo: 'Evocação', ilu: 'Ilusão', nec: 'Necromancia', tra: 'Transmutação'
});

/** Normaliza texto para comparação (sem acento, minúsculo). */
export function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** O círculo vem como string "2" nos compêndios e número na ficha. */
export function spellCircle(itemOrIndex) {
  const n = Number(itemOrIndex?.system?.circulo);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** Itens `classe` da ficha. `system.niveis` é o nível naquela classe. */
export function actorClasses(actor) {
  const out = [];
  for (const item of actor?.items ?? []) {
    if (item.type !== 'classe') continue;
    out.push({ id: item.id, name: item.name, key: fold(item.name), level: Math.max(1, parseInt(item.system?.niveis) || 1), initial: !!item.system?.inicial, item });
  }
  return out;
}

/** Defesa da ficha, ou null se não há. Quando a soma dá 0 (inconsciente, por exemplo), o sistema grava NaN: vale 0. */
export function defenseOf(actor) {
  const v = actor?.system?.attributes?.defesa?.value;
  return v === undefined || v === null || v === '' ? null : Number(v) || 0;
}

/** Nível total: o sistema calcula em `actor.nivel` somando as classes. */
export function actorLevel(actor) {
  if (Number.isFinite(actor?.nivel)) return actor.nivel;
  return actorClasses(actor).reduce((sum, c) => sum + c.level, 0);
}

export function actorPowers(actor) {
  return [...(actor?.items ?? [])].filter(i => i.type === 'poder');
}

/**
 * Raça da ficha, para procurar palavras nela: o texto livre (NPCs; vazio nos personagens) e o nome do item de raça.
 */
export function raceText(actor) {
  return [actor?.system?.detalhes?.raca, ...[...(actor?.items ?? [])].filter(i => i.type === 'race').map(i => i.name)].filter(Boolean).join(', ');
}

/**
 * Cria itens na ficha e equipa os que vêm com `equipado`: o sistema desequipa toda arma e todo equipamento ao criar.
 * A ordem do que volta não é garantida pelo Foundry: procure pelo nome, tipo ou flag, nunca pela posição.
 */
export async function createItems(actor, items) {
  const made = await actor.createEmbeddedDocuments('Item', items);
  const worn = new Map(items.filter(d => d.system?.equipado).map(d => [`${d.type}|${d.name}`, d.system.equipado]));
  const wear = made.filter(i => worn.has(`${i.type}|${i.name}`));
  if (wear.length) await actor.updateEmbeddedDocuments('Item', wear.map(i => ({ _id: i.id, 'system.equipado': worn.get(`${i.type}|${i.name}`) })));
  return made;
}

export function hasPower(actor, name) {
  const wanted = fold(name);
  return actorPowers(actor).some(p => fold(p.name) === wanted);
}

/**
 * Caminho do Arcanista pelo poder na ficha: "Caminho do Arcanista: Mago".
 * Retorna 'mago' | 'feiticeiro' | 'bruxo' | null, e a lista completa se houver conflito.
 */
export function arcanistPaths(actor) {
  const found = new Set();
  for (const p of actorPowers(actor)) {
    const m = fold(p.name).match(/^caminho do arcanista\s*:\s*(mago|feiticeiro|bruxo)\b/);
    if (m) found.add(m[1]);
  }
  return [...found];
}

/** Magias da ficha, com nome normalizado e origem no compêndio quando houver. */
export function actorSpells(actor) {
  const out = [];
  for (const item of actor?.items ?? []) {
    if (item.type !== 'magia') continue;
    out.push({
      id: item.id, name: item.name, key: fold(item.name),
      circle: spellCircle(item), type: item.system?.tipo, school: item.system?.escola,
      prepared: !!item.system?.preparada,
      sourceUuid: item._stats?.compendiumSource ?? item.flags?.core?.sourceId ?? null,
      learnedBy: item.flags?.['t20-toolkit']?.learnedBy ?? null,
      item
    });
  }
  return out;
}

export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Grava uma flag trocando o valor inteiro. `setFlag` funde objetos: uma chave que saiu do valor novo continuaria
 * gravada (contador de outra cena, efeito tirado de um golpe). O operador "==" do Foundry 13 troca em vez de fundir.
 */
export const replaceFlag = (doc, scope, key, value) => doc.update({ [`flags.${scope}.==${key}`]: value });

/**
 * Mensagem feita pelo próprio Toolkit (os cartões dele), e não um cartão do sistema que o Toolkit só carimbou com os
 * alvos, o ataque ou a conjuração (core/events.js, ataques, magias). As automações que leem cartões do sistema pulam
 * só as do Toolkit.
 */
export function isToolkitMessage(message, moduleId = 't20-toolkit') {
  if (!message?.flags?.[moduleId]) return false;
  const t20 = message.flags?.tormenta20 ?? {};
  return !(t20.itemData || 'rollTotal' in t20);
}

/**
 * O que a janela de uso mudou no item, para guardar no cartão. `system` é o item já modificado (instância do sistema).
 * O sistema grava no cartão só os dados de ORIGEM: duração, resistência, crítico, execução e dano mudados por
 * aprimoramentos e poderes se perdem. O custo fica de fora de propósito.
 */
export function useData(system) {
  const src = system?._source ?? {}, copy = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const out = {};
  for (const k of ['alcance', 'alvo', 'area', 'criticoM', 'criticoX']) if (system?.[k] !== undefined) out[k] = copy(system[k]);
  if (system?.duracao) out.duracao = copy(system.duracao);
  if (system?.resistencia) {
    out.resistencia = copy(system.resistencia);
    // A perícia de origem não vale para um teste trocado ("muda a resistência para Fortitude parcial").
    if (fold(out.resistencia.txt) !== fold(src.resistencia?.txt)) out.resistencia.pericia = '';
  }
  if (system?.ativacao) out.execucao = system.ativacao.execucao ?? '';
  if (Array.isArray(system?.rolls)) out.rolls = system.rolls.map(r => copy(r?.toObject ? r.toObject(false) : r));
  return out;
}

/** Dados do item como foi usado: o `itemData` do cartão com o que a janela de uso mudou. O custo é o de origem. */
export function usedData(message, moduleId = 't20-toolkit') {
  const base = message?.flags?.tormenta20?.itemData, use = message?.flags?.[moduleId]?.uso;
  if (!base || !use) return base;
  const { execucao, ...rest } = use;
  return { ...base, ...rest, ...(execucao === undefined ? {} : { ativacao: { ...(base.ativacao ?? {}), execucao } }) };
}

/** Item da ficha usado numa mensagem do sistema (o cartão do item traz `data-item-id`). */
export function messageItem(actor, message) {
  const id = String(message?.content ?? '').match(/data-item-id="([^"]+)"/)?.[1];
  return id ? actor?.items?.get?.(id) ?? null : null;
}

/** Truque como o sistema decide: magia com um aprimoramento de custo não numérico (aí não gasta PM). -1 é desconto. */
export const usedAsTruque = (type, onUseEffects = []) => type === 'magia'
  && onUseEffects.some(e => e?.cost !== '' && e?.cost !== undefined && !Number.isFinite(Number(e.cost)));

/**
 * PM de um uso com as opções marcadas, sem o mínimo de 1 e sem o modificador da ficha. O sistema soma as opções só no
 * item que ele usa na hora; o `itemData` gravado no cartão traz o custo de origem. Por isso a conta é refeita com as
 * opções do cartão (o `cost` delas já vem multiplicado pela quantidade).
 */
export function summedCost(message, item = null) {
  const t20 = message?.flags?.tormenta20 ?? {};
  const base = Number(item?.system?.ativacao?.custo ?? t20.itemData?.ativacao?.custo) || 0;
  return (t20.onUseEffects ?? []).reduce((sum, e) => sum + (Number(e?.cost) || 0), base);
}

/** PM que o sistema cobra por um uso, sem o modificador da ficha: no mínimo 1 quando há custo, 0 no truque. */
export function usedCost(message, item = null) {
  const t20 = message?.flags?.tormenta20 ?? {};
  const base = Number(item?.system?.ativacao?.custo ?? t20.itemData?.ativacao?.custo) || 0, total = summedCost(message, item);
  if (usedAsTruque(item?.type, t20.onUseEffects) || !(base > 0 || total > 0)) return 0;
  return Math.max(1, total);
}

/** Perícia treinada cujo nome contém o texto (ex.: Ofício "escriba"). Perícias de ofício extras são criadas pelo usuário. */
export function trainedSkillMatching(actor, text) {
  const wanted = fold(text);
  for (const [key, skill] of Object.entries(actor?.system?.pericias ?? {})) {
    const label = fold(skill?.label ?? '');
    if ((label.includes(wanted) || key.includes(wanted)) && skill?.treinado) return { key, label: skill.label };
  }
  return null;
}

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', deg: 'º', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  agrave: 'à', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', times: '×' };
/** HTML → texto simples (tira tags, decodifica entidades como &ecirc;). */
export function plainText(html) {
  return String(html ?? '').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/\s+/g, ' ').trim();
}
