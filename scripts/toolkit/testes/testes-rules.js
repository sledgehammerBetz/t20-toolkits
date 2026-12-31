/**
 * Testes de perícia e atributo (fase 1 do roadmap de automações) — regras puras, testáveis em Node.
 *
 * 1. Teste de resistência pedido aos alvos: lê a resistência do item usado ("Reflexos reduz à metade"), acha a CD
 *    como o sistema 1.5.015 calcula e guarda um pedido no cartão do Toolkit, com o resultado de cada alvo.
 * 2. O resultado vira consequência: falhou = dano inteiro e efeitos do cartão; passou = metade, nada ou parcial.
 * 3. Teste oposto (Enganação × Intuição, Furtividade × Percepção, manobras): maior resultado vence; empate, maior
 *    bônus; bônus igual, rolam de novo (JdA, Testes).
 * 4. Capangas falham automaticamente em testes opostos e também nos de resistência (Supremo Tribunal Regreiro,
 *    DB #219 p. 14). Capanga = marca `flags.t20-toolkit.capanga` na ficha ou "capanga" no nome do token/ficha.
 *
 * Os ganchos ficam em testes/testes-actions.js. Campos do sistema conferidos no Tormenta20 1.5.015:
 * - item.system.resistencia = { txt, pericia, atributo, bonus } (dataModel/item/item.mjs); a CD não é campo salvo:
 *   prepareFinalAttributes calcula `cd` = 10 + metade do nível + atributo + bônus (NPC: system.attributes.cd).
 * - Rótulo "Resistência: <txt> (CD n)" no cabeçalho do cartão de magia e poder (documents/item.mjs).
 */

/** Perícias de resistência (system.pericias). */
export const SAVES = Object.freeze({ fort: 'Fortitude', refl: 'Reflexos', vont: 'Vontade' });

/** O que acontece quando o alvo passa, pelo texto da resistência. */
export const SAVE_EFFECTS = Object.freeze({
  anula: 'Passou: não sofre nada.',
  metade: 'Passou: sofre metade do dano e nenhum efeito.',
  parcial: 'Passou: sofre o efeito parcial da descrição (o mestre aplica).',
  desacredita: 'Passou: desacredita a ilusão.',
  especial: 'Veja a descrição: o mestre decide o que acontece.'
});

/** Ganchos que esta fase dispara (prefixo t20Toolkit.). */
export const TEST_EVENTS = Object.freeze({
  saveRequest: 'Um pedido de resistência foi posto no chat (cliente de quem usou o item).',
  saveResult: 'Um alvo rolou a resistência pedida (só no mestre ativo, que grava).',
  saveApplied: 'A consequência de uma resistência foi aplicada (só no mestre ativo).',
  opposedResult: 'Um teste oposto terminou com vencedor (só no mestre ativo).'
});

const fold = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const int = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : null; };
const positive = v => { const n = int(v); return n && n > 0 ? n : null; };

const SKILL_WORDS = [
  ['fort', /\bfort(?:itude)?\b/],
  ['refl', /\b(?:ref(?:l(?:exos?)?)?|relfexos)\b/],
  ['vont', /\bvon(?:t(?:ade)?)?\b/]
];

/**
 * Lê a resistência de um item. `txt` como o sistema guarda ("Reflexos reduz à metade", "Vontade anula",
 * "Fortitude parcial"); `pericia` (campo do sistema, quase sempre vazio) manda quando vem preenchido.
 * Devolve { key, label, effect, text } ou null quando não há teste de resistência.
 */
export function parseSave(txt, pericia = '') {
  const text = String(txt ?? '').trim();
  const f = fold(text);
  if (!f || /^(?:nenhuma|nenhum|nao|sem)\b/.test(f)) return null;
  let key = SAVES[pericia] ? pericia : null;
  let at = 0;
  if (!key) {
    let best = null;
    for (const [k, re] of SKILL_WORDS) {
      const m = f.match(re);
      if (m && (best === null || m.index < best.index)) best = { key: k, index: m.index };
    }
    if (!best) return null;
    key = best.key;
    at = best.index;
  }
  const rest = f.slice(at);
  let effect = 'especial';
  if (/metade/.test(rest)) effect = 'metade';
  else if (/\b(?:anula|evita|nega)\b/.test(rest)) effect = 'anula';
  else if (/\bparcial\b/.test(rest)) effect = 'parcial';
  else if (/\bdesacredita\b/.test(rest)) effect = 'desacredita';
  return { key, label: SAVES[key], effect, text };
}

/** O item pede um teste que o Toolkit sabe rolar? "nenhuma" e "veja texto" não pedem: o dano e os efeitos ficam no cartão. */
export const hasSave = save => !!parseSave(save?.txt, save?.pericia);

/** "(CD 17)" escrito no cartão do sistema. Com `txt`, só vale o "(CD n)" logo depois do texto da resistência. */
export function dcFromText(content, txt = '') {
  const text = String(content ?? '');
  if (txt) {
    const escaped = String(txt).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const m = text.match(new RegExp(`${escaped}\\s*\\(\\s*CD\\s*(\\d+)\\s*\\)`, 'i'));
    return m ? positive(m[1]) : null;
  }
  const m = text.match(/\(\s*CD\s*(\d+)\s*\)/i);
  return m ? positive(m[1]) : null;
}

/**
 * CD da resistência:
 * 0. "Vontade anula (CD n)" escrito no cartão: é a CD final, com aprimoramentos e bônus da janela de uso (Cajado
 *    Arcano, Magia Pungente...). O `itemData` da mensagem guarda os dados de origem do item, sem esses bônus.
 * Depois, na ordem em que o sistema decide (dataModel/item/item.mjs, prepareFinalAttributes):
 * 1. `save.cd` já calculado, quando a mensagem trouxe; 2. NPC: CD da ficha; 3. 10 + metade do nível + atributo
 * + bônus; 4. qualquer "(CD n)" do texto do cartão.
 * @param {object} o
 * @param {object} [o.save]   system.resistencia do item (flags.tormenta20.itemData)
 * @param {object} [o.caster] { type, cd, nivel, key, atributos: { for: n, ... } }; `key` = atributo-chave da ficha,
 *   usado quando a magia não diz o dela (as da Biblioteca vêm sem atributo)
 * @param {string} [o.content] HTML do cartão
 */
export function saveDC({ save = {}, caster = {}, content = '' } = {}) {
  const shown = save?.txt ? dcFromText(content, save.txt) : null;
  if (shown) return shown;
  const ready = positive(save?.cd);
  if (ready) return ready;
  if (caster?.type === 'npc' && positive(caster.cd)) return positive(caster.cd);
  const atr = save?.atributo || caster?.key;
  if (atr && caster?.atributos && Number.isFinite(Number(caster.atributos[atr]))) {
    return 10 + Math.floor((Number(caster.nivel) || 0) / 2) + Number(caster.atributos[atr]) + (Number(save.bonus) || 0);
  }
  return dcFromText(content);
}

/**
 * É capanga? A marca da ficha manda (true/false); sem marca, "capanga"/"capangas" no nome.
 * Capangas falham automaticamente em testes opostos e de resistência (STR, DB #219 p. 14).
 */
export function isMinion({ name = '', flag = null } = {}) {
  if (flag === true || flag === false) return flag;
  return /(^|[^\p{L}])capangas?([^\p{L}]|$)/iu.test(String(name ?? ''));
}

/** Passou? Capanga sempre falha; 20 natural sempre passa e 1 natural sempre falha (JdA, Testes). Sem CD: null. */
export function saveVerdict(total, cd, natural = null, { autoFail = false } = {}) {
  if (autoFail) return false;
  if (!positive(cd)) return null;
  if (Number(natural) === 20) return true;
  if (Number(natural) === 1) return false;
  return Number(total) >= positive(cd);
}

/**
 * Consequência do resultado. `damage`: multiplicador do dano (1, 0,5 ou 0; null = o mestre escolhe);
 * `effects`: aplicar os efeitos do cartão (null = o mestre escolhe).
 */
export function consequence(effect, passed, { hasDamage = false, hasEffects = false } = {}) {
  if (passed === null || passed === undefined) return { damage: null, effects: null, label: 'Sem CD: o mestre decide.' };
  if (!passed) {
    return { damage: hasDamage ? 1 : 0, effects: hasEffects, label: hasDamage && hasEffects ? 'Falhou: dano inteiro e efeitos.' : hasDamage ? 'Falhou: dano inteiro.' : hasEffects ? 'Falhou: sofre os efeitos.' : 'Falhou.' };
  }
  if (effect === 'metade') return { damage: hasDamage ? 0.5 : 0, effects: false, label: hasDamage ? 'Passou: metade do dano.' : 'Passou: nenhum efeito.' };
  if (effect === 'anula' || effect === 'desacredita') return { damage: 0, effects: false, label: effect === 'anula' ? 'Passou: anula.' : 'Passou: desacredita.' };
  if (effect === 'parcial') return { damage: null, effects: false, label: 'Passou: efeito parcial (veja a descrição).' };
  return { damage: null, effects: null, label: 'Passou: veja a descrição.' };
}

/** Precisa de botão do mestre? (quando a consequência não é automática ou não há nada a aplicar). */
export const needsChoice = c => c.damage === null || c.effects === null;
export const nothingToApply = c => c.damage === 0 && c.effects === false;

/* ---------- pedido de resistência (flags.t20-toolkit.saveRequest) ---------- */

const str = v => (typeof v === 'string' ? v : '');

/**
 * Pedido limpo. Resultados por id do token (uuid tem pontos e não serve de chave de flag).
 * { key, label, effect, text, cd, item (uuid), itemName, source (uuid de quem usou), sourceName,
 *   origin (id da mensagem do item, de onde saem o dano e os efeitos), damage: { total } | null, effects (quantos),
 *   hazard (id de perigos/perigos-rules.js; a condição de quem falha fica com perigos-actions.js),
 *   targets: [{ id, uuid, name, actor, img, player }], results: { [id]: { total, natural, passed, userId, applied } } }
 */
export function normalizeSaveRequest(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const key = SAVES[r.key] ? r.key : 'refl';
  const effect = SAVE_EFFECTS[r.effect] ? r.effect : 'especial';
  const cd = positive(r.cd);
  const seen = new Set();
  const targets = [];
  for (const t of Array.isArray(r.targets) ? r.targets : []) {
    const id = str(t?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    targets.push({ id, uuid: str(t.uuid), name: str(t.name) || '?', actor: str(t.actor), img: str(t.img), player: !!t.player, autoFail: !!t.autoFail });
  }
  const results = {};
  for (const [id, res] of Object.entries(r.results && typeof r.results === 'object' ? r.results : {})) {
    if (!seen.has(id) || !res || !Number.isFinite(Number(res.total))) continue;
    const natural = int(res.natural);
    const applied = res.applied && typeof res.applied === 'object'
      ? { damage: Number.isFinite(Number(res.applied.damage)) ? Number(res.applied.damage) : 0, effects: !!res.applied.effects }
      : null;
    const autoFail = targets.find(t => t.id === id)?.autoFail ?? false;
    results[id] = { total: Number(res.total), natural, passed: saveVerdict(res.total, cd, natural, { autoFail }), userId: str(res.userId) || null, applied };
  }
  return {
    key, label: SAVES[key], effect, text: str(r.text), cd,
    item: str(r.item), itemName: str(r.itemName), source: str(r.source), sourceName: str(r.sourceName), origin: str(r.origin),
    damage: r.damage && typeof r.damage === 'object' ? { total: Number(r.damage.total) || 0 } : null,
    effects: Math.max(0, int(r.effects) || 0), hazard: str(r.hazard),
    targets, results
  };
}

/** Grava o resultado de um alvo (trocar o resultado já gravado zera o que foi aplicado). */
export function withSaveResult(request, targetId, { total, natural = null, userId = null } = {}) {
  const r = normalizeSaveRequest(request);
  if (!r.targets.some(t => t.id === targetId)) throw new Error('Esse alvo não está no pedido.');
  if (!Number.isFinite(Number(total))) throw new Error('Resultado inválido.');
  if (r.results[targetId]?.applied) throw new Error('A consequência desse alvo já foi aplicada.');
  return normalizeSaveRequest({ ...r, results: { ...r.results, [targetId]: { total: Number(total), natural, userId } } });
}

/** Marca o que foi aplicado num alvo. */
export function withApplied(request, targetId, { damage = 0, effects = false } = {}) {
  const r = normalizeSaveRequest(request);
  const res = r.results[targetId];
  if (!res) throw new Error('Esse alvo ainda não rolou.');
  return normalizeSaveRequest({ ...r, results: { ...r.results, [targetId]: { ...res, applied: { damage: Number(damage) || 0, effects: !!effects } } } });
}

/** Quem rolou, quem falta, quem passou e quem já recebeu a consequência. */
export function summarizeSave(request) {
  const r = normalizeSaveRequest(request);
  const done = r.targets.filter(t => r.results[t.id]).map(t => t.id);
  const pending = r.targets.filter(t => !r.results[t.id]).map(t => t.id);
  const passed = done.filter(id => r.results[id].passed === true).length;
  const failed = done.filter(id => r.results[id].passed === false).length;
  const unapplied = done.filter(id => !r.results[id].applied);
  return { done, pending, passed, failed, unapplied, complete: !pending.length };
}

/** Consequência de um alvo já rolado (ou null). */
export function targetConsequence(request, targetId) {
  const r = normalizeSaveRequest(request);
  const res = r.results[targetId];
  if (!res) return null;
  return consequence(r.effect, res.passed, { hasDamage: !!r.damage, hasEffects: r.effects > 0 });
}

/** Texto do dano a aplicar: "metade (7)" a partir do total rolado (o sistema ainda desconta a RD). */
export function damageText(total, mult) {
  const t = Number(total) || 0;
  if (mult === 1) return `dano inteiro (${t})`;
  if (mult === 0.5) return `metade (${Math.floor(t / 2)})`;
  return 'sem dano';
}

/* ---------- teste oposto (flags.t20-toolkit.opposedTest) ---------- */

/** Pares comuns (o primeiro testa, o segundo resiste). `aOr` e `bOr`: o lado usa esta perícia quando ela é maior. */
export const OPPOSED_PAIRS = Object.freeze([
  Object.freeze({ id: 'enganar', label: 'Enganação × Intuição', a: 'enga', b: 'intu' }),
  Object.freeze({ id: 'esconder', label: 'Furtividade × Percepção', a: 'furt', b: 'perc' }),
  Object.freeze({ id: 'intimidar', label: 'Intimidação × Vontade', a: 'inti', b: 'vont' }),
  Object.freeze({ id: 'manobra', label: 'Manobra: Luta × Luta', a: 'luta', b: 'luta', maneuver: 'manobra' }),
  Object.freeze({ id: 'agarrar', label: 'Soltar-se: Luta × Luta', a: 'luta', b: 'luta', maneuver: 'soltar' }),
  Object.freeze({ id: 'passar', label: 'Passar por inimigo: Acrobacia × Luta', a: 'acro', b: 'luta' }),
  Object.freeze({ id: 'escalar', label: 'Escalar criatura: Acrobacia ou Atletismo × Reflexos', a: 'acro', aOr: 'atle', b: 'refl' }),
  Object.freeze({ id: 'disfarce', label: 'Disfarce: Enganação × Percepção', a: 'enga', b: 'perc' }),
  Object.freeze({ id: 'fintar', label: 'Fintar: Enganação × Reflexos', a: 'enga', b: 'refl' }),
  Object.freeze({ id: 'impressionar', label: 'Impressionar: Atuação × Vontade', a: 'atua', b: 'vont' }),
  Object.freeze({ id: 'atitude', label: 'Mudar atitude: Diplomacia × Vontade', a: 'dipl', b: 'vont' }),
  Object.freeze({ id: 'ocultar', label: 'Ocultar: Ladinagem × Percepção', a: 'ladi', b: 'perc' }),
  Object.freeze({ id: 'contramagica', label: 'Contramágica (Dissipar Magia): Misticismo × Misticismo ou Vontade', a: 'mist', b: 'mist', bOr: 'vont' })
]);

/**
 * Manobras de combate (JdA p. 233–234): teste de Luta oposto, e cada lado soma o modificador de tamanho (Tabela 1-21,
 * p. 106). `apply`/`remove`: condição que entra ou sai do alvo (em `soltar`, de quem testa) quando o lado A vence.
 * Os bônus de tamanho, poder e arma saem de `maneuverBonus`; o resto (Foco em Arma, arma mágica) entra na janela da rolagem.
 */
export const MANEUVERS = Object.freeze({
  agarrar: Object.freeze({ label: 'Agarrar', apply: 'agarrado', hint: 'ataque desarmado ou arma natural' }),
  derrubar: Object.freeze({ label: 'Derrubar', apply: 'caido' }),
  desarmar: Object.freeze({ label: 'Desarmar' }),
  empurrar: Object.freeze({ label: 'Empurrar' }),
  quebrar: Object.freeze({ label: 'Quebrar' }),
  atropelar: Object.freeze({ label: 'Atropelar', apply: 'caido' }),
  soltar: Object.freeze({ label: 'Soltar-se', remove: 'agarrado' }),
  manobra: Object.freeze({ label: 'Manobra' })
});

/** Armas do livro com +2 numa manobra (JdA p. 146–149). Vale o começo do nome ("Chicote certeiro"). */
const VERSATILE = Object.freeze({
  chicote: ['derrubar', 'desarmar'], 'corrente de espinhos': ['derrubar', 'desarmar'], mangual: ['desarmar'], tridente: ['derrubar']
});
const IMPROVED = Object.freeze({
  derrubar: ['derrubar aprimorado', 'Derrubar Aprimorado', 'gaste 1 PM para um ataque extra contra o alvo.'],
  desarmar: ['desarmar aprimorado', 'Desarmar Aprimorado', 'gaste 1 PM para arremessar a arma longe (1d8 para a direção, 1d6 quadrados).'],
  quebrar: ['quebrar aprimorado', 'Quebrar Aprimorado', 'se a arma quebrar, gaste 1 PM para um ataque extra contra quem a usa.']
});

/**
 * Bônus de um lado numa manobra: { mod, parts: [{ label, value }], follow }. `role`: 'a' (quem testa) ou 'b'.
 * `powers`: [{ name, tormenta }]; `weapon`: { name, balanced } da arma usada (só do lado A). `size`: modificador de tamanho.
 * `destructive`: a arma tem Destruidora (JdA p. 335); `slick`: armadura ou escudo Escorregadio (JdA p. 338).
 * `thorny`: Força de quem veste armadura Espinhosa (0 sem ela): fere quem agarra ou é agarrado (JdA p. 165).
 * `follow`: o que o poder "Aprimorado" deixa fazer depois de vencer.
 */
export function maneuverBonus(id, { role = 'a', size = 0, powers = [], weapon = null, thorny = 0, slick = false } = {}) {
  const parts = [];
  const add = (label, value) => { if (value) parts.push({ label, value }); };
  const have = name => powers.some(p => fold(p.name).trim() === name);
  // "+1, mais +1 para cada dois outros poderes da Tormenta".
  const rubra = 1 + Math.floor(Math.max(0, powers.filter(p => p.tormenta).length - 1) / 2);
  const attacking = role === 'a' && id !== 'soltar';
  const grapple = id === 'agarrar' || id === 'soltar';
  let follow = '';
  add('tamanho', int(size) || 0);
  const [key, label, after] = IMPROVED[id] ?? [];
  if (attacking && key && have(key)) { add(label, 2); follow = `${label}: ${after}`; }
  if (attacking && weapon && !grapple) {
    if (weapon.balanced) add('Equilibrada', 2);
    if (weapon.wire) add('Fio-de-aço', 2);
    if (weapon.destructive && id === 'quebrar') add('Destruidora', 2);
    const name = fold(weapon.name).trim();
    const versatile = Object.keys(VERSATILE).find(k => name.startsWith(k));
    if (versatile && VERSATILE[versatile].includes(id)) add('arma versátil', 2);
  }
  const holding = id === 'agarrar' ? role === 'a' : id === 'soltar' && role === 'b';
  if (holding && have('maos membranosas')) add('Mãos Membranosas', rubra);
  const resisting = id === 'soltar' ? role === 'a' : role === 'b';
  if (resisting && grapple && have('desejo de liberdade')) add('Desejo de Liberdade', 5);
  if (resisting && grapple && slick) add('Escorregadio', 10);
  if (resisting && have('legiao aberrante')) add('Legião Aberrante', rubra);
  if (id === 'agarrar' && thorny > 0) follow = `Armadura Espinhosa: ${int(thorny)} de dano de perfuração no outro agora e no início de cada turno de quem a veste, enquanto durar.`;
  return { mod: parts.reduce((s, p) => s + p.value, 0), parts, follow };
}

const meters = n => `${n.toLocaleString('pt-BR')} m`;

/**
 * O que acontece no fim de uma manobra: { text, on: 'a'|'b'|null, apply, remove }.
 * `diff`: total de quem testou menos o do oponente (null quando um capanga perdeu sem rolar).
 */
export function maneuverOutcome(id, winner, diff = null) {
  const m = MANEUVERS[id];
  if (!m || !winner) return null;
  const none = { on: null, apply: '', remove: '' };
  if (winner !== 'a') return { ...none, text: id === 'atropelar' ? 'O alvo continua de pé e detém o avanço.' : id === 'soltar' ? 'Continua agarrado.' : 'A manobra falhou.' };
  const by5 = Math.max(0, Math.floor((Number(diff) || 0) / 5));
  const text = {
    agarrar: 'O alvo fica agarrado: desprevenido, imóvel, −2 no ataque e só ataca com armas leves.',
    derrubar: `O alvo fica caído${by5 ? ` e é empurrado ${meters(1.5)} na direção escolhida` : ''}.`,
    desarmar: `O item cai no chão${by5 ? ` e vai parar a ${meters(1.5)}, na direção escolhida` : ', no lugar do alvo'}.`,
    empurrar: `O alvo é empurrado ${meters(1.5 * (1 + by5))}. Com uma ação de movimento, dá para avançar junto.`,
    quebrar: 'O ataque atinge o item: role o dano e desconte a RD do objeto (JdA p. 239).',
    atropelar: 'O alvo fica caído e o avanço continua.',
    soltar: 'Soltou-se: não está mais agarrado.',
    manobra: 'A manobra deu certo.'
  }[id];
  return { text, on: m.apply ? 'b' : m.remove ? 'a' : null, apply: m.apply ?? '', remove: m.remove ?? '' };
}

/** Fim da manobra de um teste oposto já normalizado (ou null). */
export function opposedOutcome(test) {
  if (!test?.maneuver || !test.winner) return null;
  const { a, b } = test.results;
  const out = maneuverOutcome(test.maneuver, test.winner, a && b ? a.total - b.total : null);
  return test.follow && test.winner === 'a' ? { ...out, text: `${out.text} ${test.follow}` } : out;
}

/**
 * Quem vence um teste oposto. Lados { total, bonus }. Maior total; empate, maior bônus; igual, 'reroll'.
 * `autoFail` num lado (capangas, "falham automaticamente em testes opostos") perde sempre.
 */
export function resolveOpposed(a = {}, b = {}) {
  if (a.autoFail && !b.autoFail) return 'b';
  if (b.autoFail && !a.autoFail) return 'a';
  const ta = Number(a.total), tb = Number(b.total);
  if (ta !== tb) return ta > tb ? 'a' : 'b';
  const ba = Number(a.bonus) || 0, bb = Number(b.bonus) || 0;
  if (ba !== bb) return ba > bb ? 'a' : 'b';
  return 'reroll';
}

const side = s => ({
  name: str(s?.name) || '?', uuid: str(s?.uuid), skill: str(s?.skill), label: str(s?.label) || str(s?.skill),
  img: str(s?.img), player: !!s?.player, autoFail: !!s?.autoFail, mod: int(s?.mod) || 0, modText: str(s?.modText)
});
const sideResult = v => (v && Number.isFinite(Number(v.total)) ? { total: Number(v.total), bonus: Number(v.bonus) || 0, userId: str(v.userId) || null } : null);

/** Teste oposto limpo: { title, a, b, results: { a, b }, round, winner, maneuver, follow, applied } (`mod` do lado: bônus da manobra; `modText`: de onde vem). Um lado capanga (`autoFail`) perde já na criação. */
export function normalizeOpposed(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const results = { a: sideResult(r.results?.a), b: sideResult(r.results?.b) };
  const round = Math.max(1, int(r.round) || 1);
  const a = side(r.a), b = side(r.b);
  let winner = null;
  if (a.autoFail !== b.autoFail) winner = a.autoFail ? 'b' : 'a';   // capanga perde sem rolar
  else if (results.a && results.b) {
    const w = resolveOpposed(results.a, results.b);
    winner = w === 'reroll' ? null : w;
  }
  return { title: str(r.title), a, b, results, round, winner, ties: Math.max(0, int(r.ties) || 0), maneuver: MANEUVERS[r.maneuver] ? r.maneuver : '', follow: str(r.follow), applied: !!r.applied };
}

/**
 * Grava o resultado de um lado. Quando os dois rolaram e houve empate total, zera os dois e conta a rodada
 * (rolam de novo).
 */
export function withOpposedResult(test, which, { total, bonus = 0, userId = null } = {}) {
  if (which !== 'a' && which !== 'b') throw new Error('Lado inválido.');
  const t = normalizeOpposed(test);
  if (t.winner) throw new Error('Esse teste oposto já terminou.');
  if (t.results[which]) throw new Error('Esse lado já rolou.');
  if (!Number.isFinite(Number(total))) throw new Error('Resultado inválido.');
  const results = { ...t.results, [which]: { total: Number(total), bonus: Number(bonus) || 0, userId } };
  if (results.a && results.b && resolveOpposed(results.a, results.b) === 'reroll') {
    return normalizeOpposed({ ...t, results: { a: null, b: null }, round: t.round + 1, ties: t.ties + 1 });
  }
  return normalizeOpposed({ ...t, results });
}
