/**
 * Buscas e filtros comuns: busca por palavras, ordem pelo nome, texto dos poderes sem HTML, tradição das magias,
 * condições reconhecidas no texto e o aviso do Buscador quando as caixas escondem o que a busca achou.
 * Personagens: Arcanista (Mago) de 1º nível.
 */
import { tk, makeActor, classData, itemData, cleanup, openApp, waitFor } from '../helpers.js';

export function buscaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Buscas e filtros', function () {
    this.timeout(30000);
    let B, F, spells, fold;
    const names = state => F.filterSpells(spells, state).results.map(r => r.spell.name);
    const spell = name => spells.find(s => s.name === name);

    before(async () => {
      B = await tk('core/search.js');
      F = await tk('core/spells/spell-filter.js');
      ({ fold } = await tk('core/t20.js'));
      ({ spells } = await (await tk('core/spells/spell-catalog.js')).getSpellCatalog());
    });
    after(cleanup);

    it('acha as palavras em qualquer ordem, sem acento', () => {
      const has = (q, name) => B.matchesWords(B.searchWords(q), fold(name));
      assert.isTrue(has('poção cura', 'Poção de Curar Ferimentos'));
      assert.isTrue(has('longa  ESPADA', 'Espada longa'));
      assert.isTrue(has('', 'Adaga'));
      assert.isFalse(has('armadura couro', 'Armadura acolchoada'));
    });

    it('nome igual, que começa e que contém a busca vêm nessa ordem; empates ficam como estavam', () => {
      const list = ['Anular a Luz', 'Consagrar', 'Luz Divina', 'Abençoar', 'Luz'].map(name => ({ key: fold(name) }));
      assert.deepEqual(B.sortByRelevance(list, 'luz').map(x => x.key), ['luz', 'luz divina', 'anular a luz', 'consagrar', 'abencoar']);
    });

    it('o texto dos poderes é lido sem HTML, com os acentos e o nome dos links', () => {
      const text = B.recordText({ key: 'x', description: '<p><strong>For&ccedil;a</strong> e @UUID[Compendium.a.b.Item.c]{Per&iacute;cia}</p>' });
      assert.include(text, 'forca e pericia');
      assert.notInclude(text, 'strong');
      assert.notInclude(text, 'compendium');
    });

    it('Buscador: a magia com o nome procurado vem primeiro', () => {
      assert.equal(names({ query: 'voo' })[0], 'Voo');
      assert.equal(names({ query: 'luz' })[0], 'Luz');
      assert.include(names({ query: 'fogo bola' }), 'Bola de Fogo');
    });

    it('uma ordem escolhida é respeitada durante a busca', () => {
      const costs = F.filterSpells(spells, { query: 'luz', sort: 'pmDesc' }).results.map(r => r.spell.cost);
      assert.deepEqual(costs, [...costs].sort((a, b) => b - a));
    });

    it('magias universais entram em Arcana e em Divina; "Universal" mostra só elas', () => {
      const uni = names({ type: 'uni' });
      assert.isNotEmpty(uni);
      assert.includeMembers(names({ type: 'arc' }), uni);
      assert.includeMembers(names({ type: 'div' }), uni);
      assert.isTrue(F.filterSpells(spells, { type: 'uni' }).results.every(r => r.spell.type === 'uni'));
    });

    it('condições e cura reconhecidas no texto das magias', () => {
      for (const [name, condition] of [['Sono', 'inconsciente'], ['Leque Cromático', 'atordoado'], ['Tentáculos de Trevas', 'agarrado'], ['Amarras Etéreas', 'agarrado'], ['Amedrontar', 'apavorado']]) {
        const s = spell(name);
        if (s) assert.include(s.semantics.conditions, condition, name);
      }
      assert.include(spell('Curar Ferimentos').semantics.functions, 'healing');
      assert.notInclude(spell('Infligir Ferimentos').semantics.functions, 'healing', 'só cura mortos-vivos');
      const sopro = spell('Sopro da Salvação');
      if (sopro) assert.include(sopro.semantics.functions, 'healing');
    });

    it('opção que só existe por aprimoramento avisa no rótulo', () => {
      const options = F.filterOptions(spells);
      for (const o of options.conditionType.filter(x => /só com aprimoramento/.test(x.label))) {
        assert.isEmpty(names({ conditionType: o.value }));
        assert.isNotEmpty(names({ conditionType: o.value, useEnhancements: true }));
      }
      for (const o of options.application) assert.isNotEmpty(names({ application: o.value }), o.label);
    });

    it('o painel diz por que os filtros se contradizem', async () => {
      const { spellFilterPanel } = await tk('ui/spell-filter-panel.js');
      const state = { ...F.EMPTY_FILTERS, resistance: 'no', resistanceType: 'ref' };
      assert.include(spellFilterPanel(state, F.filterOptions(spells)), 't20tk-sf-error');
      assert.notInclude(spellFilterPanel(F.EMPTY_FILTERS, F.filterOptions(spells)), 't20tk-sf-error');
    });

    it('Buscador: magia oculta por "Só o que posso aprender" é avisada e pode ser mostrada', async () => {
      const mago = await makeActor('Mago da busca', { attrs: { int: 4 }, items: [classData('Arcanista', 1), itemData('Caminho do Arcanista: Mago')] });
      const app = await openApp(() => game.t20Toolkit.buscador.open({ actor: mago }), { selector: '[data-sf-query]' });
      const input = app.element.querySelector('[data-sf-query]');
      input.value = 'Bola de Fogo';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const button = await waitFor(() => app.element.querySelector('[data-action="showHidden"]'), { what: 'o aviso das magias ocultas' });
      button.click();
      await waitFor(() => [...app.element.querySelectorAll('.t20tk-cn-spell b')].some(b => /^Bola de Fogo(?! Flamejante)/.test(b.textContent)), { what: 'a magia aparecer' });
      await app.close();
    });
  });
}
