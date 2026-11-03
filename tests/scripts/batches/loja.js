/**
 * Loja: vitrine, balcão (compra e venda), barganha e troco.
 * Barganha (Diplomacia, diário "Perícias" do sistema): 10% se passar, 20% se passar por 10 ou mais, ofensa se falhar
 * por 5 ou mais. Negociação (JdA p. 93) e Comerciante (JdA p. 69): vende 10% mais caro, não soma com barganha.
 * Contatos no Submundo (JdA p. 73): −20% em itens mundanos, poções e pergaminhos, não soma com barganha.
 * Personagem: Car 2, Diplomacia treinada, Negociação, 2 TO e uma Espada Curta.
 */
import { tk, makeActor, itemData, cleanup, openApp, waitFor } from '../helpers.js';

export function lojaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Loja', function () {
    this.timeout(30000);
    let R, A, mercador, saved;

    before(async () => {
      R = await tk('loja/loja-rules.js');
      A = await tk('loja/loja-actions.js');
      saved = game.settings.get('t20-toolkit', 'loja');
      mercador = await makeActor('Mercador', {
        attrs: { car: 2 },
        system: { pericias: { dipl: { treinado: true } }, dinheiro: { to: 2, tp: 0, tc: 0 } },
        items: [itemData('Negociação'), itemData('Espada Curta', { type: 'arma' })]
      });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'loja', saved ?? {});
      await cleanup();
    });

    it('catálogo: categorias, preço e pacote de Flechas', async () => {
      const cat = await A.getShopCatalog({ refresh: true });
      const by = n => cat.find(r => r.name === n && r.core);
      assert.include(by('Espada Curta'), { category: 'armas', price: 10 });
      assert.include(by('Flechas'), { category: 'municao', qty: 20 });
      assert.include(by('Bomba'), { category: 'alquimia', mundane: true });
      assert.isTrue(cat.every(r => r.price > 0));
      const magic = cat.find(r => r.category === 'magicos');
      if (magic) assert.isFalse(magic.mundane);
    });

    it('preços: % da loja na compra e metade na venda', () => {
      const shop = R.normalizeShop({ price: 150, sell: 50 });
      assert.equal(R.buyUnitTC(10, shop), 150);
      assert.equal(R.sellUnitTC(10, shop), 50);
      assert.equal(R.sellUnitTC(0.5, shop), 2);
    });

    it('barganha: 10%, 20%, ofensa e empate', () => {
      assert.include(R.barganhaResult({ total: 15, willTotal: 14 }), { pct: 10, offended: false });
      assert.include(R.barganhaResult({ total: 24, willTotal: 14 }), { pct: 20 });
      assert.include(R.barganhaResult({ total: 9, willTotal: 14 }), { pct: 0, offended: true });
      assert.include(R.barganhaResult({ total: 12, willTotal: 14 }), { pct: 0, offended: false });
      assert.equal(R.barganhaResult({ total: 14, bonus: 6, willTotal: 14, willBonus: 2 }).pct, 10);
      assert.equal(R.barganhaResult({ total: 14, bonus: 2, willTotal: 14, willBonus: 2 }).pct, 0);
    });

    it('ajustes não se somam: vale o melhor para o personagem', () => {
      const perks = R.traderPerks(['Negociação', 'Contatos no Submundo'], { contactsActive: true });
      assert.include(perks, { sellBonus: 10, contacts: 20 });
      const lines = [
        { side: 'buy', unitTC: 100, qty: 1, mundane: true },
        { side: 'buy', unitTC: 100, qty: 1, mundane: false },
        { side: 'sell', unitTC: 100, qty: 1 }
      ];
      const plain = R.settle(lines, { barganha: 0, perks });
      assert.deepEqual(plain.lines.map(l => l.total), [80, 100, 110]);
      const barg = R.settle(lines, { barganha: 20, perks });
      assert.deepEqual(barg.lines.map(l => l.total), [80, 80, 120]);
      assert.equal(barg.net, 40);
    });

    it('compra com troco: 1 TO paga as Flechas (T$ 1) e volta 9 T$', async () => {
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const goods = await A.getShopCatalog();
      const flechas = goods.find(r => r.name === 'Flechas' && r.core);
      const done = await A.checkout(mercador, { buy: { [flechas.uuid]: 1 }, sell: {} }, { shop, goods });
      assert.ok(done);
      assert.deepEqual(A.traderInfo(mercador).coins, { tc: 0, tp: 9, to: 1 });
      assert.equal(mercador.items.find(i => i.name === 'Flechas')?.system.qtd, 20);
    });

    it('compra uma Espada Curta (T$ 10) com 9 T$ e 1 TO', async () => {
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada Curta' && r.core);
      assert.ok(await A.checkout(mercador, { buy: { [espada.uuid]: 1 }, sell: {} }, { shop, goods }));
      assert.equal(A.traderInfo(mercador).money, 90);
      assert.equal(mercador.items.filter(i => i.name === 'Espada Curta').length, 2);
    });

    it('venda com Negociação: metade do preço +10%, e o item sai da ficha', async () => {
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const espada = mercador.items.find(i => i.name === 'Espada Curta');
      const done = await A.checkout(mercador, { buy: {}, sell: { [espada.id]: 1 } }, { shop, goods: [] });
      assert.equal(done.result.sell, 55);
      assert.equal(A.traderInfo(mercador).money, 145);
      assert.equal(mercador.items.filter(i => i.name === 'Espada Curta').length, 1);
    });

    it('Flechas: o segundo pacote empilha e vende em pacotes de 20', async () => {
      const shop = R.normalizeShop({});
      const goods = await A.getShopCatalog();
      const flechas = goods.find(r => r.name === 'Flechas' && r.core);
      await A.checkout(mercador, { buy: { [flechas.uuid]: 1 }, sell: {} }, { shop, goods });
      const stack = mercador.items.filter(i => i.name === 'Flechas');
      assert.equal(stack.length, 1);
      assert.equal(stack[0].system.qtd, 40);
      assert.equal(A.sellable(mercador, shop).find(r => r.item.id === stack[0].id).units, 2);
    });

    it('sem dinheiro, nada muda', async () => {
      const shop = R.normalizeShop({ price: 1000 });
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada Curta' && r.core);
      const before = A.traderInfo(mercador).coins;
      const items = mercador.items.size;
      assert.isNull(await A.checkout(mercador, { buy: { [espada.uuid]: 2 }, sell: {} }, { shop, goods }));
      assert.deepEqual(A.traderInfo(mercador).coins, before);
      assert.equal(mercador.items.size, items);
    });

    it('vitrine do mestre: só os itens escolhidos, sem itens mágicos se a loja não vende', async () => {
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada Curta' && r.core);
      const doc = await fromUuid(espada.uuid);
      await A.setShop({ mode: 'vitrine', stock: [A.toStock(doc)], magic: false });
      const shown = await A.shopGoods();
      assert.deepEqual(shown.map(r => r.name), ['Espada Curta']);
      assert.equal(shown[0].category, 'armas');
    });

    it('a janela abre nas quatro abas', async () => {
      const L = await tk('loja/loja-app.js');
      const app = await openApp(() => L.openLoja({ actor: mercador }));
      for (const view of ['vender', 'balcao', 'mestre', 'vitrine']) {
        app.ui.view = view;
        await app.render();
        await waitFor(() => app.element.querySelector(`[data-view="${view}"][aria-pressed="true"]`), { what: `a aba ${view}` });
      }
      await app.close();
    });
  });
}
