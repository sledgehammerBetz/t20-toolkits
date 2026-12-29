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

    it('o livro é o mesmo com páginas e jeitos de escrever diferentes', async () => {
      const K = await tk('core/books.js');
      for (const [text, name] of [['T20 - Heróis de Arton (pág. 227)', 'Heróis de Arton'], ['Tormenta20 — Edição Jogo do Ano, p. 160', 'Jogo do Ano'], ['Dragão Brasil #219 (pág. 102)', 'Dragão Brasil'],
        ['Fim dos Tempos Arco 2', 'Fim dos Tempos Arco 2'], ['Marca pag T20, 001', ''], ['', '']]) assert.equal(K.bookName(text), name, text);
      const list = [{ book: 'T20 - Heróis de Arton (pág. 1)' }, { book: 'Heróis de Arton, p. 9' }, { book: '', packLabel: 'Poções' }];
      assert.deepEqual(K.bookList(list), [{ name: 'Heróis de Arton', count: 2 }, { name: 'Poções', count: 1 }]);
      assert.include(K.bookOptions(list, 'Atlas'), 'selected>Atlas (0)', 'o livro escolhido não some do menu');
    });

    it('Loja: livro e ordem por preço, também durante a busca', async () => {
      const L = await tk('loja/loja-rules.js');
      const goods = [['Espada curta', 1000, 'T20 - Heróis de Arton (pág. 1)'], ['Espada', 500, 'Tormenta20 — Edição Jogo do Ano, p. 2'], ['Adaga', 200, 'Tormenta20 — Edição Jogo do Ano, p. 3']]
        .map(([name, price, book]) => ({ name, key: fold(name), price, book, category: 'armas' }));
      const list = f => L.filterShopGoods(goods, f).map(g => g.name);
      assert.deepEqual(list({ book: 'Jogo do Ano' }), ['Espada', 'Adaga']);
      assert.deepEqual(list({ sort: 'barato' }), ['Adaga', 'Espada', 'Espada curta']);
      assert.deepEqual(list({ query: 'espada' }), ['Espada', 'Espada curta']);
      assert.deepEqual(list({ query: 'espada', sort: 'caro' }), ['Espada curta', 'Espada']);
    });

    it('Encontros: a busca lê o subtipo e o livro', async () => {
      const E = await tk('encontros/encontros-actions.js');
      const list = [{ name: 'Ogro', key: 'ogro', nd: '3', subtypeLabels: ['Gigante'], source: 'Ameaças' }, { name: 'Capitão', key: 'capitao', nd: '3', subtypeLabels: ['Humano'], source: 'Dramatis Arton', fonte: 'Guia de NPCs, p. 5' }];
      const hits = text => E.filterThreats(list, { text }).map(t => t.name);
      assert.deepEqual(hits('gigante'), ['Ogro']);
      assert.deepEqual(hits('npcs guia'), ['Capitão']);
      assert.deepEqual(hits('capitao humano'), ['Capitão']);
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
