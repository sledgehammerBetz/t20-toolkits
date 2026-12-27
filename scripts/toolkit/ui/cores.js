/**
 * Cores do Toolkit: tabelas dos presets e a conta da Minha paleta. Puro, sem Foundry.
 * Valores das coleções "T20 Paleta", "T20 Livros" e "T20 Romances" do Figma. Esta é a única cópia: o
 * theme-controller põe o preset escolhido na página com paletteCSS() (toolkit-theme.css só guarda o Tormenta20,
 * usado enquanto o módulo carrega).
 */

/** Ordem das cores em cada linha das tabelas abaixo. */
export const TOKENS = Object.freeze([
  'bg-window', 'bg-surface', 'bg-surface-alt', 'bg-selected', 'text-primary', 'text-secondary', 'text-on-accent',
  'border-subtle', 'border-strong', 'accent', 'accent-soft', 'success', 'warning', 'error', 'gold'
]);
const parse = row => Object.freeze(Object.fromEntries(row.split(' ').map((hex, i) => [TOKENS[i], hex])));
const P = (light, dark) => Object.freeze({ light: parse(light), dark: parse(dark) });

/** Presets (os 19 do painel) e pontos de partida da Minha paleta (rubro, arcano, floresta e wynlla). */
export const PALETTES = Object.freeze({
  foundry: P('#efeef6 #e5dae7 #d7cad8 #d9c2bc #171528 #534f72 #ffffff #cac8da #7d799b #8d520d #e4d8d1 #24633f #804a15 #a62336 #6a520e', '#0b0a13 #302831 #3f373e #5a4133 #efe6d8 #a7a19d #0b0a13 #29272d #787376 #ee9b3a #38271b #5cd69c #f3a35b #f48090 #f6ba52'),
  tormenta20: P('#f7eef1 #efd9e0 #e2c5cf #b9bcc6 #27111a #67515a #ffffff #d4c8cc #89797f #0e5f74 #d2d7dd #256242 #7b4714 #a12132 #6b540f', '#1f0c18 #451a2e #53283c #4f485c #f1e4ea #af9aa3 #1f0c18 #43313c #806f79 #6ed8ed #2c2d3a #81cfa6 #eab27b #eca2ac #ebcc70'),
  ameacas: P('#f6efe8 #ecdccd #dfcab6 #d7b69d #271911 #63554d #ffffff #d3cbc3 #867b74 #933e06 #e6d3c4 #256242 #7b4714 #a12132 #6b540f', '#1a100b #43261a #513327 #6e4329 #f1e9e4 #afa29a #1a100b #3f3530 #7f7671 #f89e59 #3e2717 #81cfa6 #eab27b #eca2ac #ebcc70'),
  atlas: P('#f5efe3 #eadfc9 #ddcfb4 #babfa9 #271b11 #63574d #ffffff #d2cbbf #867d72 #225945 #d3d7ca #266443 #7b4714 #a12132 #6b540f', '#1a120c #3b2a1b #493727 #634a2b #f1eae4 #aea298 #1a120c #3f3731 #7f7872 #e0b05c #3a2b19 #81cfa6 #eab27b #eca2ac #ebcc70'),
  bestiario: P('#eef4f1 #d9e8e3 #c7dad4 #a9ccc5 #112723 #4c615e #ffffff #c8d1ce #748380 #137265 #d8e7e3 #266443 #7b4714 #a12132 #6b540f', '#07201f #12403f #1f4e4c #29665c #e4f1ef #a6b9b6 #07201f #2d4442 #768987 #73deb7 #183e37 #81cfa6 #eab27b #eca2ac #ebcc70'),
  deuses: P('#f8eff4 #f0dce7 #e4cad8 #dab0c7 #271121 #6a5364 #ffffff #d4c9d0 #897984 #952360 #e8cedc #266443 #7b4714 #a12132 #6b540f', '#1f1022 #43233f #50304c #6d3d5e #f1e4ee #b39eae #1f1022 #433445 #827482 #f490c2 #41243c #81cfa6 #eab27b #eca2ac #ebcc70'),
  valkaria: P('#f4eee6 #ddd8ea #d0cbdc #ceb9c2 #2b2236 #5a555c #ffffff #dad3cf #847878 #8e442e #e2cdc2 #24633f #804a15 #a62336 #6a520e', '#17151f #353049 #443f57 #5b4450 #eee8f2 #b1adb5 #17151f #33303a #7f7b89 #e38a6b #402c2e #5cd69c #f3a35b #f592a1 #f2c66b'),
  rubi: P('#f7eeef #ecd5d6 #e0c2c4 #daa7b0 #2b1215 #6c4b50 #ffffff #dac8ca #967175 #a21637 #e9cbd2 #235f3c #7c4814 #9e2233 #664e0d', '#240b0e #5a1e22 #662e31 #7a4231 #f6e4df #b8a8a7 #240b0e #3f2729 #957475 #ebc367 #4c3020 #5cd69c #f3a35b #f58e9d #f5ce69'),
  guerra: P('#f5f3f0 #e7e5da #dbd8c7 #c3c5ac #23211b #625c4b #ffffff #d7d4cb #8a8169 #4f5f1c #dadbce #276a43 #894f16 #b3263a #73590f', '#22201a #48442f #55513c #685d3c #ece6d3 #c7c4bc #22201a #3c3a32 #959084 #d9b568 #473e2a #64d8a1 #f5b67c #f8b3bd #ecc66a'),
  dragoes: P('#eef3f7 #d5e5ec #c2d6e0 #a5c2d3 #12202b #4b5e6c #ffffff #c8d2da #6d8393 #0b5583 #cadae4 #266741 #854d15 #ab2437 #6f550e', '#0d2130 #1c4a60 #2c576c #4b5758 #e4f1f7 #bdc7cc #0d2130 #293c4a #7e95a5 #f59e60 #3b3532 #6cdaa6 #f6b881 #f8b3bd #f9b966'),
  fim: P('#f5f0f2 #e7dadd #dac8cc #dbb5b4 #211c1f #625159 #ffffff #d5cdd1 #8d7681 #aa210e #e9cfce #235f3c #7c4814 #a22235 #6a520e', '#181416 #3a272b #49363a #65302e #f2e6e3 #aba3a2 #181416 #342f31 #7d7474 #ff5d47 #46201d #5cd69c #f3a35b #f48494 #ff9452'),
  fulgor: P('#efeef7 #dad5ec #c9c2e0 #beaeda #15122b #514d6f #ffffff #cac8da #797599 #6733a3 #d9d0ea #225b3a #784513 #9e2233 #664e0d', '#17142f #372a61 #45396d #614c5a #eceafb #aeadbd #17142f #33304a #7e7a99 #f5c542 #433733 #5cd69c #f3a35b #f592a1 #face56'),
  inimigo: P('#f9eeea #f3d8d0 #e7c3b9 #e1aaa3 #271411 #64514f #ffffff #d5c9c5 #887875 #a81a15 #ecccc8 #246040 #7b4714 #a12132 #69520f', '#260a08 #5a1712 #67261f #804520 #f1e6e4 #b3a19e #260a08 #492f2d #897674 #fad84c #482b13 #81cfa6 #eab27b #eca2ac #ebcc70'),
  cranio: P('#f6efea #ecdbd1 #dec8bb #bebabe #271611 #64534f #ffffff #d3cac5 #867a75 #2d5180 #d6d6d9 #256242 #7b4714 #a12132 #6b540f', '#1b1214 #43292a #513636 #564d57 #f1e7e4 #b5a5a1 #1b1214 #3f3637 #827878 #94bfe6 #2e2e36 #81cfa6 #eab27b #eca2ac #ebcc70'),
  terceiro: P('#f7eeed #ecd6d5 #dec0c0 #ceabad #271113 #634d4f #ffffff #d4c8c8 #877777 #702330 #e1cecf #245e3f #7b4714 #9f2131 #644f0e', '#180a0c #3c171b #4a2428 #673939 #f1e4e5 #aa9294 #180a0c #3d2f31 #776a6b #eea496 #3a2322 #81cfa6 #eab27b #eca2ac #ebcc70'),
  joia: P('#eef1f8 #d8dff0 #c6cfe5 #acb8d6 #111827 #525968 #ffffff #c8ccd4 #777c87 #1f3d84 #cdd4e5 #266443 #7b4714 #a12132 #6b540f', '#0c1226 #1f2b52 #2c3961 #394e7a #e4e8f1 #9ea4b3 #0c1226 #313649 #727785 #8cbef8 #202e48 #81cfa6 #eab27b #eca2ac #ebcc70'),
  flecha: P('#f6efe4 #eadcc6 #dccbb0 #d2b29c #271811 #63544d #ffffff #d3cac0 #867b72 #842b15 #e4d0c3 #256242 #7b4714 #a12132 #6b540f', '#1c0d0a #401a14 #4f271f #674234 #f1e8e4 #aa9992 #1c0d0a #40322f #7a6d6a #e1c298 #3c2a21 #81cfa6 #eab27b #eca2ac #ebcc70'),
  labirinto: P('#f1f0f6 #dfdcea #cfcadf #c5bbb4 #151127 #58546b #ffffff #cccad3 #7c7a88 #72510b #ddd7d0 #256242 #7b4714 #a12132 #6b540f', '#14122a #2b2850 #38355e #5a4e59 #e7e4f1 #a4a1b5 #14122a #38364c #777588 #eec877 #372f36 #81cfa6 #eab27b #eca2ac #ebcc70'),
  raposa: P('#f3f2ec #e1dfd3 #d1cebf #cfb2aa #272711 #595946 #ffffff #d0cfc7 #7f7e6f #95232a #e4d1cd #256242 #7b4714 #a12132 #6b540f', '#17191a #363a38 #434744 #64524f #f1f1e4 #b5b5a1 #17191a #3c3e3c #84857f #f79e97 #3b2e2e #81cfa6 #eab27b #eca2ac #ebcc70'),
  rubro: P('#efe6d8 #f7f2ea #e2d8ca #ebd2cf #191813 #5a4e44 #ffffff #cbbfaf #8c7f70 #a41d2c #f0dada #256344 #805311 #aa2b38 #785b19', '#0b0a13 #17161f #22212b #3a2329 #efe6d8 #9f8475 #1d1217 #34333c #656370 #ea7480 #33222a #93d2b1 #eac177 #ffa1a8 #e3c16f'),
  arcano: P('#efe6d8 #f7f2ea #e2d8ca #d6ddf0 #191813 #5a4e44 #ffffff #cbbfaf #8c7f70 #2f4fa8 #dce2f3 #256344 #805311 #aa2b38 #785b19', '#0b0a13 #17161f #22212b #262d45 #efe6d8 #9f8475 #1d1217 #34333c #656370 #8fa8f0 #222839 #93d2b1 #eac177 #ffa1a8 #e3c16f'),
  floresta: P('#efe6d8 #f7f2ea #e2d8ca #d3e4d7 #191813 #5a4e44 #ffffff #cbbfaf #8c7f70 #2e6b3a #dceadf #256344 #805311 #aa2b38 #785b19', '#0b0a13 #17161f #22212b #23382a #efe6d8 #9f8475 #1d1217 #34333c #656370 #8fcf9c #1f2e24 #93d2b1 #eac177 #ffa1a8 #e3c16f'),
  wynlla: P('#f3f2f6 #e0e1ee #cfd1e4 #b7bdd9 #111627 #555a6d #ffffff #cdcdd3 #7b7d88 #374d95 #d5d8e6 #266443 #7b4714 #a12132 #6b540f', '#141a2e #2a3558 #374265 #5a5a61 #e4e7f1 #acb0be #141a2e #373d4f #7c8190 #f1ce7e #37373b #81cfa6 #eab27b #eca2ac #ebcc70')
});

/** Fundo de pergaminho do Foundry no modo claro (a cor do fundo destes já é a do pergaminho). */
const PARCHMENT = new Set(['rubro', 'arcano', 'floresta']);

/* ---------------------------------------------------------------------- */
/*  Contas de cor                                                         */
/* ---------------------------------------------------------------------- */

/** '#ABC', 'abc123' ou '#abc123' → '#aabbcc' minúsculo; null se não for uma cor. */
export function normalizeHex(value) {
  let s = String(value ?? '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) s = [...s].map(c => c + c).join('');
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const toHex = channels => `#${channels.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/** Matiz 0–360, saturação e luminosidade 0–100. */
export function hexToHsl(hex) {
  const [r, g, b] = rgb(hex).map(c => c / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
export function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return toHex([f(0), f(8), f(4)].map(c => c * 255));
}
/** Matiz 0–360, saturação e valor 0–100 (quadro de cor da Minha paleta). */
export function hexToHsv(hex) {
  const [r, g, b] = rgb(hex).map(c => c / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  return [hexToHsl(hex)[0], max ? d / max * 100 : 0, max * 100];
}
export function hsvToHex(h, s, v) {
  s /= 100; v /= 100;
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return toHex([f(5), f(3), f(1)].map(c => c * 255));
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map(c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Contraste WCAG entre duas cores (1 a 21). */
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** `part` (0–1) de `top` sobre `base`. */
export const mix = (base, top, part) => { const a = rgb(base), b = rgb(top); return toHex(a.map((c, i) => c + (b[i] - c) * part)); };

const passes = (hex, backs, min) => backs.every(b => contrast(hex, b) >= min);
/** Clareia (dir 1) ou escurece (dir -1) até passar no contraste com todos os fundos. */
function push(hex, backs, min, dir) {
  if (passes(hex, backs, min)) return hex;
  const [h, s, l] = hexToHsl(hex);
  for (let x = l + dir; x > 0 && x < 100; x += dir) {
    const c = hslToHex(h, s, x);
    if (passes(c, backs, min)) return c;
  }
  return dir > 0 ? '#ffffff' : '#000000';
}

/* ---------------------------------------------------------------------- */
/*  Minha paleta                                                          */
/* ---------------------------------------------------------------------- */

/** Pontos de partida. rubro, arcano e floresta eram presets: quem usava um deles passa a usar a Minha paleta igual. */
export const PALETTE_STARTS = Object.freeze([
  { id: 'rubro', label: 'Rubro', drawing: 'rubro' },
  { id: 'arcano', label: 'Arcano', drawing: 'arcano' },
  { id: 'floresta', label: 'Floresta', drawing: 'floresta' },
  { id: 'wynlla', label: 'As Torres de Wynlla', drawing: 'torres' }
]);
export const LEGACY_PRESETS = Object.freeze(['rubro', 'arcano', 'floresta']);
/** Exemplo mostrado nas amostras enquanto o usuário não montou a dele. */
export const SAMPLE_PALETTE = Object.freeze({ bg: '#3b5b66', accent: '#c4a1ff', base: null });

/** Paleta que começa igual a um preset: enquanto `base` valer, os fundos e textos são os dele. */
export const paletteFrom = id => PALETTES[id] ? { bg: PALETTES[id].dark['bg-surface'], accent: PALETTES[id].dark.accent, base: id } : null;

/** Paleta guardada: { bg, accent, base }, ou null se não houver duas cores válidas. */
export function normalizePalette(raw) {
  const bg = normalizeHex(raw?.bg), accent = normalizeHex(raw?.accent);
  return bg && accent ? { bg, accent, base: Object.hasOwn(PALETTES, raw.base ?? '') ? raw.base : null } : null;
}

/** Luminosidade dos três fundos (Figma, 24/12/2026). */
const LIGHT = { dark: { win: 8, sur: 18, alt: 23 }, light: { win: 95.5, sur: 89, alt: 82 } };
const STATE = {
  dark: { success: '#81cfa6', warning: '#eab27b', error: '#eca2ac', gold: '#ebcc70' },
  light: { success: '#266443', warning: '#7b4714', error: '#a12132', gold: '#6b540f' }
};

function backgrounds(bg, mode) {
  const dark = mode === 'dark', dir = dark ? 1 : -1;
  const [h, s] = hexToHsl(bg);
  const sat = Math.min(s * 0.75, 60);
  const L = LIGHT[mode];
  const win = hslToHex(h, sat, L.win), sur = hslToHex(h, sat, L.sur), alt = hslToHex(h, sat * 0.9, L.alt);
  const backs = [win, sur, alt];
  const text = push(hslToHex(h, Math.min(s * 1.1, dark ? 30 : 40), dark ? 92.7 : 11.2), backs, 7, dir);
  const out = {
    'bg-window': win, 'bg-surface': sur, 'bg-surface-alt': alt, 'text-primary': text,
    'text-secondary': push(hslToHex(h, Math.min(s * 0.5, 15), dark ? 65 : 34.5), backs, 4.5, dir),
    'border-subtle': mix(win, text, 0.17), 'border-strong': push(mix(win, text, dark ? 0.47 : 0.54), [win], 3, dir)
  };
  for (const [key, hex] of Object.entries(STATE[mode])) out[key] = push(hex, backs, 4.5, dir);
  return out;
}

/** Destaque e o que depende dele, sobre fundos já prontos. */
function accents(accent, base, mode) {
  const dark = mode === 'dark';
  const win = base['bg-window'], sur = base['bg-surface'], text = base['text-primary'];
  const on = dark ? win : '#ffffff';
  const backs = [win, sur, base['bg-surface-alt'], on];
  let start = accent;
  if (!dark && !passes(accent, backs, 4.5)) { const [h, s, l] = hexToHsl(accent); start = hslToHex(h, Math.min(s, 70), l); }
  const color = push(start, backs, 4.5, dark ? 1 : -1);
  // O item escolhido leva texto e ícone por cima: menos destaque no fundo até os dois passarem.
  let part = 0.24;
  while (part > 0.04 && !(contrast(text, mix(sur, color, part)) >= 4.5 && contrast(color, mix(sur, color, part)) >= 3)) part -= 0.02;
  return { accent: color, 'text-on-accent': on, 'accent-soft': mix(win, color, 0.16), 'bg-selected': mix(sur, color, part) };
}

/** As 15 cores no claro e no escuro, a partir de { bg, accent, base }. */
export function paletteTokens(palette) {
  const start = palette.base ? paletteFrom(palette.base) : null;
  const out = {};
  for (const mode of ['light', 'dark']) {
    if (start && start.accent === palette.accent) { out[mode] = { ...PALETTES[palette.base][mode] }; continue; }
    const back = start ? { ...PALETTES[palette.base][mode] } : backgrounds(palette.bg, mode);
    out[mode] = { ...back, ...accents(palette.accent, back, mode) };
  }
  return out;
}

/** O que a conta mudou no destaque, para avisar: { dark: 'clareou'|'escureceu'|null, light: … }. */
export function accentShift(palette, tokens = paletteTokens(palette)) {
  const l = hex => hexToHsl(hex)[2];
  const from = l(palette.accent);
  const say = to => Math.abs(to - from) < 1 ? null : to > from ? 'clareou' : 'escureceu';
  // Base intacta: as duas cores foram desenhadas à mão, não houve conta.
  if (palette.base && paletteFrom(palette.base).accent === palette.accent) return { dark: null, light: null };
  return { dark: say(l(tokens.dark.accent)), light: say(l(tokens.light.accent)) };
}

/** Pares que a leitura exige (texto 4,5:1; borda forte e item escolhido 3:1). Devolve os que falham. */
export function contrastFailures(tokens) {
  const bad = [];
  for (const mode of ['light', 'dark']) {
    const t = tokens[mode];
    const need = (fg, bg, min) => { const c = contrast(t[fg], t[bg]); if (c < min) bad.push({ mode, fg, bg, min, contrast: c }); };
    for (const bg of ['bg-window', 'bg-surface', 'bg-surface-alt', 'bg-selected']) need('text-primary', bg, 4.5);
    for (const fg of ['text-secondary', 'accent', 'success', 'warning', 'error', 'gold']) for (const bg of ['bg-window', 'bg-surface', 'bg-surface-alt']) need(fg, bg, 4.5);
    need('text-on-accent', 'accent', 4.5);
    need('border-strong', 'bg-window', 3);
    need('accent', 'bg-selected', 3);
  }
  return bad;
}

/** Declarações --t20-* com as duas cores de cada token; o tema da janela escolhe qual vale. */
export const tokenDecls = tokens => TOKENS.map(k => `--t20-${k}: light-dark(${tokens.light[k]}, ${tokens.dark[k]});`).join(' ');

/** Folha da paleta em uso: janelas, ficha e chat. */
export function paletteCSS(tokens, { base = null } = {}) {
  const css = `.t20tk-shell, .t20tk-ficha, :is(.chat-message, .t20tk-chat) { ${tokenDecls(tokens)} }`;
  const parchment = PARCHMENT.has(base) ? '\n:is(.t20tk-shell, .t20tk-ficha).theme-light { background-image: url("ui/parchment.jpg"); background-repeat: repeat; }' : '';
  return css + parchment;
}

/* ---------------------------------------------------------------------- */
/*  Imagem do jogador                                                     */
/* ---------------------------------------------------------------------- */

export const MIN_VEIL = 83;
/** Menor véu (%) que mantém o nome em 4,5:1 sobre qualquer imagem, do preto ao branco, nos dois modos. */
export function minVeil(tokens) {
  for (let v = MIN_VEIL; v < 100; v++) {
    const ok = ['light', 'dark'].every(m => ['#000000', '#ffffff'].every(px => contrast(tokens[m]['text-primary'], mix(px, tokens[m]['bg-surface'], v / 100)) >= 4.5));
    if (ok) return v;
  }
  return 100;
}

/** Fundo (a cor que mais aparece) e destaque (a mais viva, de outro matiz se houver) dos pixels RGBA de uma imagem. */
export function pickColors(data) {
  const bins = Array.from({ length: 24 }, () => ({ n: 0, vivid: 0, sum: [0, 0, 0], vsum: [0, 0, 0] }));
  const gray = { n: 0, sum: [0, 0, 0] };
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const px = [data[i], data[i + 1], data[i + 2]];
    const [h, s, l] = hexToHsl(toHex(px));
    const vivid = (s / 100) * (1 - Math.abs(l / 50 - 1));
    const bin = vivid < 0.08 ? gray : bins[Math.floor(h / 15) % 24];
    bin.n++;
    px.forEach((c, k) => { bin.sum[k] += c; });
    if (bin === gray) continue;
    bin.vivid += vivid ** 2;
    px.forEach((c, k) => { bin.vsum[k] += c * vivid ** 2; });
  }
  const colored = bins.map((b, i) => ({ ...b, i })).filter(b => b.n);
  if (!colored.length && !gray.n) return null;
  const most = [...colored, { ...gray, i: null }].sort((a, b) => b.n - a.n)[0];
  const bg = toHex(most.sum.map(c => c / most.n));
  const vivid = colored.sort((a, b) => b.vivid - a.vivid);
  if (!vivid.length) return { bg, accent: null };
  const far = b => most.i === null || Math.min(Math.abs(b.i - most.i), 24 - Math.abs(b.i - most.i)) >= 2;
  const pick = vivid.find(b => far(b) && b.vivid >= vivid[0].vivid * 0.15) ?? vivid[0];
  return { bg, accent: toHex(pick.vsum.map(c => c / pick.vivid)) };
}
