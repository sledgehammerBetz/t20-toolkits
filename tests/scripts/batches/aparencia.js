/**
 * Cores e cabeçalhos: presets, Minha paleta, troca dos presets antigos e cabeçalho próprio (ui/cores.js,
 * ui/theme-controller.js e ui/cabecalho.js). Só regras puras: as configurações são de mentira, nada é gravado no mundo.
 */
import { tk } from '../helpers.js';

/** `game` de mentira, com as configurações num objeto. */
const fakeGame = store => ({ settings: { get: (_m, key) => store[key], set: async (_m, key, value) => { store[key] = value; } } });

export function aparenciaBatch(context) {
  const { describe, it, assert, before } = context;

  describe('Cores e cabeçalhos', function () {
    let C, T, H;
    before(async () => {
      [C, T, H] = await Promise.all([tk('ui/cores.js'), tk('ui/theme-controller.js'), tk('ui/cabecalho.js')]);
    });

    it('19 cores, cada uma com 15 tons no claro e no escuro e um desenho que existe', () => {
      assert.equal(T.TOOLKIT_PRESETS.length, 19);
      const drawings = H.HEADER_CHOICES.map(c => c.id);
      for (const { id } of T.TOOLKIT_PRESETS) {
        for (const mode of ['light', 'dark']) {
          for (const k of C.TOKENS) assert.match(C.PALETTES[id][mode][k], /^#[0-9a-f]{6}$/, `${id} ${mode} ${k}`);
        }
        assert.include(drawings, T.presetDrawing(id, null), id);
      }
    });

    it('todo desenho tem arquivo', async () => {
      for (const { id } of H.HEADER_DRAWINGS) {
        const res = await fetch(`/modules/t20-toolkit/icons/cabecalhos/${id}.svg`);
        assert.isTrue(res.ok, id);
      }
    });

    it('Tormenta20 é o padrão, e a folha de estilo traz os mesmos valores', async () => {
      assert.equal(T.getToolkitPreset({ gameRef: fakeGame({}) }), 'tormenta20');
      assert.equal(T.resolvePreset('não existe'), 'tormenta20');
      const css = await (await fetch('/modules/t20-toolkit/styles/toolkit-theme.css')).text();
      const { light, dark } = C.PALETTES.tormenta20;
      for (const k of C.TOKENS) assert.include(css, `--t20-${k}: light-dark(${light[k]}, ${dark[k]})`, k);
    });

    it('Rubro, Arcano e Floresta gravados viram Minha paleta com as mesmas cores', async () => {
      for (const id of ['rubro', 'arcano', 'floresta']) {
        const store = { preset: id };
        const gameRef = fakeGame(store);
        assert.equal(T.getToolkitPreset({ gameRef }), 'minha', `${id} antes da troca`);
        assert.isTrue(await T.migrateOldPreset({ gameRef }));
        assert.equal(store.preset, 'minha');
        const tokens = C.paletteTokens(store.minhaPaleta);
        for (const mode of ['light', 'dark']) for (const k of C.TOKENS) assert.equal(tokens[mode][k], C.PALETTES[id][mode][k], `${id} ${mode} ${k}`);
        assert.isFalse(await T.migrateOldPreset({ gameRef }), 'só uma vez');
      }
    });

    it('paletas montadas passam no contraste, até com cores difíceis', () => {
      const colors = ['#000000', '#ffffff', '#808080', '#ff0000', '#ffff00', '#00ff00', '#0000ff', '#3b5b66', '#c4a1ff'];
      for (const bg of colors) for (const accent of colors) {
        const tokens = C.paletteTokens({ bg, accent, base: null });
        assert.deepEqual(C.contrastFailures(tokens), [], `${bg} com ${accent}`);
      }
    });

    it('cabeçalho: imagem do personagem, depois a de todas as janelas, depois o desenho', () => {
      const one = H.normalizeImage({ src: 'um.webp', y: 500, zoom: 5, veil: 10 });
      assert.deepEqual(one, { src: 'um.webp', y: 100, zoom: 100, veil: C.MIN_VEIL }, 'ajustes dentro dos limites');
      const all = H.normalizeImage({ src: 'todas.webp' });
      let h = H.normalizeHeader(null);
      assert.equal(H.resolveHeader(h, 'a', 'mapa').drawing, 'mapa', 'sem escolha, o desenho da cor');
      assert.isNull(H.resolveHeader({ ...h, desenho: 'nenhum' }, 'a', 'mapa').drawing);
      h = H.withImage(H.withImage(h, all), one, { actorId: 'a' });
      assert.equal(H.resolveHeader(h, 'a', 'mapa').image.src, 'um.webp');
      assert.equal(H.resolveHeader(h, 'b', 'mapa').image.src, 'todas.webp');
      h = H.withoutImage(h, 'a');
      assert.equal(H.resolveHeader(h, 'a', 'mapa').image.src, 'todas.webp', 'tirar a do personagem mostra a geral');
      h = H.withoutImage(h, 'a');
      assert.equal(H.resolveHeader(h, 'a', 'mapa').drawing, 'mapa');
    });

    it('endereço da imagem entra escapado', () => {
      const html = H.headerInner({ image: H.normalizeImage({ src: 'x" onerror="alert(1)' }) });
      assert.notInclude(html, '" onerror="');
    });

    it('véu nunca abaixo do mínimo, e destaque tirado da imagem', () => {
      for (const { id } of T.TOOLKIT_PRESETS) assert.isAtLeast(C.minVeil(C.PALETTES[id]), C.MIN_VEIL, id);
      const pixels = new Uint8ClampedArray(4 * 100);
      for (let i = 0; i < 100; i++) pixels.set(i < 80 ? [40, 30, 70, 255] : [240, 150, 40, 255], i * 4);
      const { accent } = C.pickColors(pixels);
      const [r, , b] = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
      assert.isAbove(r, b, 'o laranja, não o fundo roxo');
    });
  });
}
