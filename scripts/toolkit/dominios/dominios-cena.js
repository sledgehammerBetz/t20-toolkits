/**
 * Domínios — o mapa do domínio (lotes, cerca, estrada) e o quadro da batalha. Só monta HTML a partir das regras:
 * quem abre a janela e trata os cliques é dominios-app.js.
 */
import { escapeHtml } from '../core/t20.js';
import { ico } from '../ui/frame.js';
import { attrs } from '../ui/cenas.js';
import { UNIDADES, construcaoOf, terrenoOf, unidadeOf, eventoOf, fortification, maxBuildings, commonBuildings, isUnique, has, armyPower, battleOutcome } from './dominios-rules.js';

/** Número em português: 5,25. */
export const lo = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
/** Fórmula com o sinal de menos tipográfico. */
export const dice = f => String(f).replace(/-/g, '−');

const GROUP_ICON = { nobr: 'home', guer: 'swords', enga: 'moon', reli: 'sun', mist: 'wand' };
const ICONS = {
  adega: 'flask', aqueduto: 'refresh', 'banhos-publicos': 'refresh', biblioteca: 'book2', universidade: 'book2', botica: 'flask', 'cabana-de-caca': 'target',
  cadafalso: 'skull', 'campo-de-treinamento': 'swords', 'corte-de-lei': 'crown', curtume: 'shield', estatua: 'star', estrada: 'map', estalagem: 'moon', fazenda: 'package',
  celeiro: 'package', moinho: 'refresh', feira: 'store', mercado: 'store', forja: 'hammer', forte: 'castle', armorial: 'shield', castelo: 'castle', 'ordem-de-cavalaria': 'swords',
  'sala-do-trono': 'crown', madeireira: 'package', masmorra: 'lock', mina: 'hammer', 'obra-de-arte': 'palette', oficina: 'hammer', 'sede-de-guilda': 'users', palacio: 'crown',
  palicada: 'shield', muralha: 'shield', 'poco-de-piche': 'flame', porto: 'export', docas: 'export', 'povoado-afastado': 'map', 'torre-de-vigia': 'eye',
  'pista-de-arquearia': 'target', 'sala-de-mapas': 'map', 'torre-de-guarnicao': 'shield', 'posto-de-pedagio': 'coins',
  bazar: 'store', caravancara: 'backpack', emporio: 'store', esconderijo: 'skull', taverna: 'flame', 'antro-de-jogatina': 'dice', 'arena-clandestina': 'swords', palco: 'star',
  santuario: 'star', 'circulo-de-pedras': 'target', relicario: 'sun', 'estante-de-pergaminhos': 'scroll', 'poco-de-adivinhacao': 'eye', 'pedra-de-maldicoes': 'skull', 'sala-de-meditacao': 'moon',
  'guilda-dos-arqueiros': 'target', 'restaurante-barril-de-fogo': 'flame', 'a-torre-de-loras': 'castle', 'estabulo-dos-cavalaricos': 'home', 'templo-biblioteca-de-tibar': 'sun',
  'orquestra-vazia': 'star', 'filial-do-presunto': 'store', 'a-guarda-de-karst': 'shield', 'capela-da-guerra': 'swords', 'pier-dos-piratas': 'export', 'exclave-kovith': 'hammer',
  'arena-arcana': 'zap', 'circulo-de-poder': 'target', 'linhas-misticas': 'zap'
};
export const buildingIcon = c => ICONS[c?.id] ?? GROUP_ICON[c?.skill] ?? 'home';
export const UNIT_ICON = { camponeses: 'users', milicia: 'swords', bandidos: 'skull', guardas: 'shield', arqueiros: 'target', caes: 'zap', cavaleiros: 'crown' };

const FARMS = ['fazenda', 'celeiro', 'moinho', 'adega', 'madeireira', 'cabana-de-caca', 'mina'];
const SHOPS = ['feira', 'mercado', 'bazar', 'emporio', 'porto', 'docas', 'caravancara', 'taverna', 'botica', 'restaurante-barril-de-fogo', 'filial-do-presunto', 'pier-dos-piratas'];
/** Telhado do lote: diz o tipo da construção antes de ler o nome. */
export function roofOf(c) {
  if (!c) return 'casa';
  if (SHOPS.includes(c.id)) return 'toldo';
  if (FARMS.includes(c.id)) return 'arco';
  if (c.skill === 'reli' || c.id === 'templo-biblioteca-de-tibar') return 'templo';
  if (c.skill === 'mist' || c.id === 'a-torre-de-loras') return 'torre';
  if (c.skill === 'guer' || c.recruit || ['forte', 'castelo', 'palicada', 'muralha', 'torre-de-vigia', 'masmorra', 'guilda-dos-arqueiros', 'a-guarda-de-karst', 'capela-da-guerra'].includes(c.id)) return 'ameias';
  return 'casa';
}

/** Linha de baixo do lote: tropas, o que rendeu neste turno ou para quem vale. `person(id)` devolve o nome. */
function lotStatus(d, c, person) {
  if (c.recruit) return { text: `${d.units[c.recruit] ?? 0} em serviço` };
  const gain = d.turn.gains?.[c.id];
  if (gain !== undefined) return { text: `${gain >= 0 ? '+' : '−'}${lo(Math.abs(gain))} LO neste turno`, tone: gain > 0 ? 'pos' : '' };
  if (c.council) return { text: 'Para quem administra' };
  const who = person(c.id);
  if (!who) return null;
  if (c.changes.length || c.dynamic || c.choice) return { text: `Na ficha de ${who}` };
  return c.reminder ? { text: `Para ${who}` } : null;
}

/**
 * Mapa do domínio. `select`: os lotes são botões (aba Construções); `sel`: construção escolhida (já erguida ou a erguer);
 * `mine`: quem olha manda no domínio; `compact`: junta os lotes livres que sobram depois da última linha.
 */
export function mapHTML(d, { person = () => '', select = false, sel = '', next = null, compact = false, extraLots = 0, garrison = true, upkeep = 0, mine = true } = {}) {
  const cols = d.mystic ? 3 : 4;
  const max = maxBuildings(d) + extraLots;
  const chosen = construcaoOf(sel);
  const ghost = chosen && !chosen.unique && !has(d, sel) ? chosen : null;
  const common = commonBuildings(d).length, unique = d.buildings.length - common;
  const lots = [...d.buildings].sort((a, b) => isUnique(a) - isUnique(b)).map(id => {
    const c = construcaoOf(id);
    const st = lotStatus(d, c, person);
    const tag = select ? 'button' : 'div';
    return `<${tag}${select ? ' type="button"' : ''} class="t20tk-dm-lot${c.unique ? ' is-unique' : ''}"${attrs(select ? { 'data-action': 'lot', 'data-building': id, 'aria-pressed': String(sel === id) } : {})}>
      <i class="t20tk-dm-roof" data-roof="${roofOf(c)}" aria-hidden="true"></i>
      <span class="t20tk-dm-lot-body"><b>${ico(buildingIcon(c))}<span>${escapeHtml(c.name)}</span></b><span>${escapeHtml(c.short)}</span>${st ? `<small${st.tone ? ` data-tone="${st.tone}"` : ''}>${escapeHtml(st.text)}</small>` : ''}</span>
    </${tag}>`;
  });
  const free = Math.max(0, max - common);
  const row = (cols - (d.buildings.length % cols)) % cols || cols;
  const shown = compact ? Math.min(free, row) : free;
  for (let i = 0; i < shown; i++) {
    const here = i === 0 && ghost;
    const rest = compact && i === shown - 1 ? free - shown : 0;
    const label = here ? `${ghost.name} aqui` : rest ? `+${rest + 1} lotes livres` : 'Lote livre';
    lots.push(`<button type="button" class="t20tk-dm-lot is-free${here ? ' is-here' : ''}"${attrs({ 'data-action': 'lot', 'data-building': '', disabled: !mine })}>${ico('plus')}<b>${escapeHtml(label)}</b></button>`);
  }
  const fort = fortification(d);
  const wall = has(d, 'muralha') ? 'muralha' : has(d, 'palicada') ? 'palicada' : d.mystic ? 'mistica' : 'aberta';
  const walls = ['castelo', 'muralha', 'forte', 'palicada'].filter(id => has(d, id) && !(id === 'forte' && has(d, 'castelo')) && !(id === 'palicada' && has(d, 'muralha'))).map(id => construcaoOf(id).name);
  const threats = d.events.map(e => {
    const ev = eventoOf(e.id);
    return ev.battle
      ? `<button type="button" class="t20tk-dm-threat" data-action="openTab" data-tab="batalhas">${ico('skull')}${escapeHtml(ev.name)} na estrada · Poder ${lo(e.power)}</button>`
      : `<span class="t20tk-dm-threat" data-tone="warn">${ico('alert')}${escapeHtml(ev.name)}</span>`;
  }).join('');
  const troops = UNIDADES.filter(u => d.units[u.id]).map(u => `<span class="t20tk-dm-troop">${ico(UNIT_ICON[u.id])}${escapeHtml(u.name)} × ${d.units[u.id]}</span>`).join('');
  return `<section class="t20tk-dm-map${d.mystic ? ' is-mystic' : ''}" aria-label="Mapa do domínio">
    ${d.mystic ? '' : '<svg class="t20tk-dm-sky" viewBox="0 0 824 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H824V12C700 40 560 34 430 26C290 18 150 10 0 38Z"/></svg>'}
    <header class="t20tk-dm-maphead"><b>${escapeHtml(terrenoOf(d.terrain).name)}${d.river ? ' com rio ou mar' : ''} · ${common} de ${max} construções${unique ? ` e ${unique} ${unique === 1 ? 'única' : 'únicas'}` : ''}</b><span>${next ? `O nível ${next} abre mais 3 lotes` : 'Nível máximo desta terra'}</span></header>
    ${threats ? `<div class="t20tk-dm-threats">${threats}</div>` : ''}
    <div class="t20tk-dm-land">${d.mystic ? '' : '<i class="t20tk-dm-road" aria-hidden="true"></i>'}
      ${fort ? `<span class="t20tk-dm-fort">${ico('shield')}${escapeHtml(walls.join(' e '))}: Fortificação +${fort}</span>` : ''}
      <div class="t20tk-dm-lots" data-wall="${wall}">${lots.join('')}</div></div>
    ${garrison && !d.mystic ? `<footer class="t20tk-dm-garrison">${ico('shield')}<b>Guarnição: Poder ${lo(armyPower(d))}</b>${troops || '<span class="t20tk-dm-none">sem tropas</span>'}<span class="t20tk-dm-upkeep">Manutenção: ${lo(upkeep)} LO por turno</span></footer>` : ''}
  </section>`;
}

/** Barra de Poder: um trecho por tropa e a linha do inimigo. */
export function powerBar(d, foe = null) {
  const power = armyPower(d);
  const total = Math.max(power, foe?.power ?? 0, 1) * 1.15;
  const units = UNIDADES.filter(u => d.units[u.id]).map(u => ({ u, p: d.units[u.id] * u.power }));
  const line = foe ? foe.power / total * 100 : 0;
  return `<section class="t20tk-dm-power"><header>${ico('shield')}<b>Poder ${lo(power)}</b>${foe ? `<span data-tone="${power >= foe.power ? 'pos' : 'neg'}">${escapeHtml(foe.name)}: Poder ${lo(foe.power)}. ${power === foe.power ? 'Igual ao seu.' : power > foe.power ? `Você tem ${lo(power - foe.power)} a mais.` : `Faltam ${lo(foe.power - power)}.`}</span>` : '<span>Nenhuma batalha à vista</span>'}</header>
    <div class="t20tk-dm-powerbar" aria-hidden="true">${units.map(({ u, p }) => `<i style="width:${(p / total * 100).toFixed(2)}%" data-unit="${u.id}"></i>`).join('')}${foe ? `<u style="left:${line.toFixed(2)}%"></u>` : ''}</div>
    <p class="t20tk-dm-powerkey">${units.map(({ u, p }) => `<span data-unit="${u.id}">${escapeHtml(u.name)}: ${lo(p)} de Poder</span>`).join('') || '<span>Sem tropas ainda.</span>'}${foe ? `<span data-unit="foe">Linha vermelha: Poder ${lo(foe.power)}</span>` : ''}</p></section>`;
}

/** Faixas do resultado da batalha, da pior para a melhor. */
const TIERS = [[-10, '−10 ou menos'], [-9, '−9 a −5'], [-4, '−4 a −1'], [0, '0 a 4'], [5, '5 a 9'], [10, '10 ou mais']];
const TIER_TONE = ['neg', 'neg', 'warn', 'warn', 'pos', 'pos'];

/** Escala do resultado; `last` = { name, regent, enemy, text } marca onde caiu a última batalha. */
export function battleScale(last = null) {
  const margin = last ? last.regent - last.enemy : null;
  const at = margin === null ? -1 : margin <= -10 ? 0 : margin <= -5 ? 1 : margin < 0 ? 2 : margin < 5 ? 3 : margin < 10 ? 4 : 5;
  return `<section class="t20tk-dm-scale"><b>Resultado pela diferença entre os testes</b>
    <ol>${TIERS.map(([m, range], i) => `<li data-tone="${TIER_TONE[i]}"${i === at ? ' class="is-here" aria-current="true"' : ''}>${i === at ? `<em>${last.regent} contra ${last.enemy}: ${margin >= 0 ? '+' : '−'}${Math.abs(margin)}</em>` : ''}<i aria-hidden="true"></i><strong>${battleOutcome(m).name}</strong><small>${range}</small></li>`).join('')}</ol>
    ${last ? `<p><b>${escapeHtml(last.name)}.</b> ${escapeHtml(last.text)}</p>` : ''}</section>`;
}

/** Quadro dos dois lados: { name, sub, power, img, units: [texto], roll, parts }. */
export function versusHTML(you, foe) {
  const half = (s, cls) => `<div class="t20tk-dm-half ${cls}">
    ${s.img ? `<img src="${escapeHtml(s.img)}" alt="">` : `<span class="t20tk-dm-foeico">${ico('skull')}</span>`}
    <div class="t20tk-dm-half-text"><h4>${escapeHtml(s.name)}</h4><span>${escapeHtml(s.sub)}</span><strong>${escapeHtml(s.power)}</strong><small>Poder</small>${s.units.map(u => `<span>${escapeHtml(u)}</span>`).join('')}</div>
    <footer><b>${escapeHtml(s.roll)}</b><small>${escapeHtml(s.parts)}</small></footer></div>`;
  return `<section class="t20tk-dm-versus">${half(you, 'is-you')}${half(foe, 'is-foe')}<i class="t20tk-dm-vs" aria-hidden="true">${ico('swords')}</i></section>`;
}

/** Construções que pedem esta para recrutar (nome e custo do que falta). */
export function unitNeeds(d, unitId) {
  const missing = [];
  const walk = id => { const c = construcaoOf(id); if (!c || has(d, id) || missing.includes(c)) return; for (const n of c.needs) walk(n); missing.push(c); };
  const u = unidadeOf(unitId);
  if (u?.building) walk(u.building);
  return missing;
}

