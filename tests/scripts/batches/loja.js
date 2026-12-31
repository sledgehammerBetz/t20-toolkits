/**
 * Loja: vitrine, balcão (compra e venda), barganha e troco.
 * Barganha (Diplomacia, diário "Perícias" do sistema): 10% se passar, 20% se passar por 10 ou mais, ofensa se falhar
 * por 5 ou mais. Negociação (JdA p. 93) e Comerciante (JdA p. 69): vende 10% mais caro, não soma com barganha.
 * Contatos no Submundo (JdA p. 73): −20% em itens mundanos, poções e pergaminhos, não soma com barganha.
 * Magias como pergaminho ou poção: T$ 30 × PM² (JdA p. 333), aprimoramentos somam no PM da poção.
 * Itens superiores e encantados (JdA p. 164–167 e 334): preço do item + melhorias + material + encantos; aprimorar paga a diferença.
 * Troco realista (Regras da mesa): prata abaixo do limiar de ouro, ouro a partir dele. Monitor de dinheiro: cartão ao mestre.
 * Personagem: Car 2, Diplomacia treinada, Negociação, 2 TO e uma Espada curta.
 */
import { tk, makeActor, itemData, cleanup, openApp, waitFor } from '../helpers.js';

export function lojaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Loja', function () {
    this.timeout(30000);
    let R, A, W, M, T, mercador, saved, savedRules;

    before(async () => {
      R = await tk('loja/loja-rules.js');
      A = await tk('loja/loja-actions.js');
      W = await tk('core/wallet.js');
      M = await tk('core/money-monitor.js');
      T = await tk('core/table-rules.js');
      saved = game.settings.get('t20-toolkit', 'loja');
      savedRules = game.settings.get('t20-toolkit', 'tableRules');
      mercador = await makeActor('Mercador', {
        attrs: { car: 2 },
        system: { pericias: { dipl: { treinado: true } }, dinheiro: { to: 2, tp: 0, tc: 0 } },
        items: [itemData('Negociação'), itemData('Espada curta', { type: 'arma' })]
      });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'loja', saved ?? {});
      await game.settings.set('t20-toolkit', 'tableRules', savedRules ?? {});
      await cleanup();
    });

    it('catálogo: categorias, preço e pacote de Flechas', async () => {
      const cat = await A.getShopCatalog({ refresh: true });
      const by = n => cat.find(r => r.name === n && r.core);
      assert.include(by('Espada curta'), { category: 'armas', price: 10 });
      assert.include(by('Flechas'), { category: 'municao', qty: 20 });
      assert.include(by('Bomba'), { category: 'alquimia', mundane: true });
      assert.isTrue(cat.every(r => r.price > 0));
      const magic = cat.find(r => r.category === 'magicos');
      if (magic) assert.isFalse(magic.mundane);
    });

    it('serviços não são equipamento, e item mágico fora da pasta de mágicos é reconhecido', async () => {
      const { looksMagic } = await tk('core/spell-index.js');
      assert.deepInclude(R.classifyItem({ type: 'equipamento', system: { tipo: 'acessorio' } }, 'servicos'), { category: 'servicos', magic: false, mundane: false });
      assert.isTrue(looksMagic({ type: 'equipamento', system: { tipo: 'acessorio', description: { value: '<p>Acessório menor.</p>' } } }));
      assert.isTrue(looksMagic({ type: 'arma', system: { preco: 20000 } }));
      assert.isTrue(looksMagic({ type: 'arma', system: { preco: 10, upgrades: { encanto1: 'defending' } } }));
      assert.isFalse(looksMagic({ type: 'arma', system: { preco: 1500 } }));
      assert.isFalse(looksMagic({ type: 'equipamento', system: { tipo: 'acessorio', description: { value: '<p>Uma corda.</p>' } } }));
    });

    it('preços: % da loja na compra e metade na venda', () => {
      const shop = R.normalizeShop({ price: 150, sell: 50 });
      assert.equal(R.buyUnitTC(10, shop), 150);
      assert.equal(R.sellUnitTC(10, shop), 50);
      assert.equal(R.sellUnitTC(0.5, shop), 2);
    });

    it('procurar itens raros: CD de Investigação (Atlas de Arton p. 169)', async () => {
      const L = await tk('loja/loja-rules.js');
      const magic = { type: 'equipamento', tipo: 'acessorio', category: 'magicos' };
      assert.deepEqual([4500, 25500, 30000].map(price => L.searchDC({ ...magic, price })), [30, 35, 40]);
      assert.equal(L.searchDC({ name: 'Pistola', type: 'arma', proficiencia: 'fogo', category: 'armas' }), 20);
      assert.equal(L.searchDC({ name: 'Corda', category: 'aventura' }), 0);
      assert.isFalse(L.normalizeShop({}).search, 'desligado de início');
      assert.equal(L.normalizeShop({ sector: 'xx' }).sector, '');
      assert.equal(L.searchDC({ category: 'pocoes' }, 'magus'), 25, 'Uma Visita a Vectora p. 9');
      assert.deepEqual(['mucro', 'numen', 'avaris'].map(k => L.sectorBonus(k, { type: 'arma', category: 'magicos' })), [5, -5, 0]);
      assert.deepEqual([30, 34, 35, 45, 90].map(t => L.priceDie(t, 30)), [10, 10, 8, 4, 4]);
      assert.deepEqual([1, 4, 10].map(L.pricePct), [-30, 0, 60]);
    });

    it('barganha: 10%, 20%, ofensa e empate', () => {
      assert.include(R.barganhaResult({ total: 15, willTotal: 14 }), { pct: 10, offended: false });
      assert.include(R.barganhaResult({ total: 24, willTotal: 14 }), { pct: 20 });
      assert.include(R.barganhaResult({ total: 9, willTotal: 14 }), { pct: 0, offended: true });
      assert.include(R.barganhaResult({ total: 12, willTotal: 14 }), { pct: 0, offended: false });
      assert.equal(R.barganhaResult({ total: 14, bonus: 6, willTotal: 14, willBonus: 2 }).pct, 10);
      assert.include(R.barganhaResult({ total: 24, willTotal: 14, intense: true }), { pct: 30, cheated: false }, 'barganha intensa');
      assert.include(R.barganhaResult({ total: 9, willTotal: 14, intense: true }), { pct: 0, offended: false, cheated: true });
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

    it('poderes de compra: Principado soma com barganha; Smokestone, Quebra-galho e Autoridade valem o melhor', () => {
      const R0 = R.traderPerks(['Fornecedor de Smokestone', 'Quebra-galho', 'Autoridade Eclesiástica'], { smokestoneActive: true, quebraGalho: true, origin: 'Membro do Principado', principadoActive: true, god: 'Wynna', temple: 'wynna' });
      assert.include(R0, { smokestone: 20, principado: 10, quebraGalho: true, autoridade: true, autoridadeScrolls: true });
      assert.isFalse(R.traderPerks(['Autoridade Eclesiástica'], { god: 'Lena', temple: 'Wynna' }).autoridade);
      const tag = e => R.buyTags(e);
      assert.include(tag({ type: 'arma', proficiencia: 'fogo', category: 'armas', name: 'Pistola' }), { firearm: true, used: true });
      assert.include(tag({ type: 'consumivel', category: 'municao', name: 'Balas' }), { firearm: true });
      assert.include(tag({ type: 'consumivel', category: 'municao', name: 'Flechas' }), { firearm: false });
      assert.include(tag({ category: 'armas', name: 'Espada longa', forge: {} }), { used: false });
      assert.include(tag({ category: 'pocoes', tipo: 'scroll', name: 'Pergaminho' }), { scroll: true, potion: false, used: false });
      const lines = [
        { side: 'buy', unitTC: 100, qty: 1, ...tag({ type: 'arma', proficiencia: 'fogo', category: 'armas', name: 'Pistola', forge: {} }) },
        { side: 'buy', unitTC: 100, qty: 1, ...tag({ category: 'aventura', name: 'Corda' }) },
        { side: 'buy', unitTC: 100, qty: 1, ...tag({ category: 'alquimia', name: 'Bomba' }) },
        { side: 'buy', unitTC: 100, qty: 1, mundane: false, ...tag({ category: 'magicos', name: 'Anel' }) }
      ];
      const r = R.settle(lines, { barganha: 20, perks: R0 });
      assert.deepEqual(r.lines.map(l => l.total), [70, 50, 50, 70], 'Pistola superior: barganha+Principado 30% > Smokestone 20%; Corda usada; Bomba no templo; Anel 30%');
      assert.deepEqual(r.lines.map(l => !!l.used), [false, true, false, false]);
      const solo = R.settle(lines.slice(0, 1), { barganha: 0, perks: { ...R0, principado: 0 } });
      assert.equal(solo.lines[0].total, 80, 'sem barganha, Smokestone dá 20%');
    });

    it('ajuste manual e barra de porcentagens: soma por cima de barganha e poderes', () => {
      const perks = R.traderPerks(['Negociação'], { origin: 'Membro do Principado', principadoActive: true });
      const lines = [{ side: 'buy', unitTC: 100, qty: 1, mundane: true }, { side: 'sell', unitTC: 100, qty: 1 }];
      const r = R.settle(lines, { barganha: 10, perks, buyAdj: -5, sellAdj: 10 });
      assert.deepEqual(r.lines.map(l => l.total), [75, 120], 'compra: barganha 10 + Principado 10 + ajuste 5; venda: barganha (empata com Negociação) 10 + ajuste 10');
      assert.deepEqual(r.lines.map(R.lineAdjText), ['−25% barganha + Membro do Principado + ajuste', '+20% barganha + ajuste']);
      assert.equal(R.settle([lines[0]], { buyAdj: 20 }).lines[0].total, 120, 'ajuste positivo encarece');
      assert.equal(R.lineAdjText(R.settle([lines[0]], { buyAdj: 20 }).lines[0]), '+20% ajuste');
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const rates = R.shopRates(shop, { barganha: 10, perks, buyAdj: -5, sellAdj: 10 });
      assert.include(rates, { buy: 75, sell: 60 });
      assert.include(R.shopRates(shop, { perks: { nato: 70 } }), { buy: 100, sell: 70 });
    });


    it('Bazar, Forjaria e Empório: lidos de negócios e domínios, valem o melhor (Empório no superior mais caro)', async () => {
      const savedBiz = game.settings.get('t20-toolkit', 'negocios'), savedDom = game.settings.get('t20-toolkit', 'dominios');
      try {
        const dono = await makeActor('Dono de Bazar', {});
        await game.settings.set('t20-toolkit', 'negocios', { list: [{ id: 'tk-n1', name: 'Mercearia', ownerId: dono.id, level: 2, assets: ['bazar', 'forjaria'] }] });
        await game.settings.set('t20-toolkit', 'dominios', { list: [{ id: 'tk-d1', name: 'Vila', regentId: dono.id, level: 1, buildings: ['bazar', 'emporio'] }] });
        const st = A.priceStructures(dono);
        assert.include(st, { bazar: true, forjaria: true, emporio: true });
        const perks = A.traderInfo(dono, { emporioActive: true }).perks;
        assert.include(perks, { bazar: 10, forjaria: 20, emporio: true });
        const tag = e => R.buyTags(e);
        const lines = [
          { side: 'buy', unitTC: 100, qty: 1, ...tag({ category: 'aventura', name: 'Corda' }) },
          { side: 'buy', unitTC: 1000, qty: 1, ...tag({ category: 'armas', name: 'Espada', forge: { pick: { enchants: [] } } }) },
          { side: 'buy', unitTC: 400, qty: 1, ...tag({ category: 'armas', name: 'Adaga', forge: { pick: { enchants: [] } } }) },
          { side: 'sell', unitTC: 100, qty: 1, plain: true }
        ];
        const r = R.settle(lines, { barganha: 0, perks });
        assert.deepEqual(r.lines.map(l => l.total), [90, 800, 320, 110]);
        assert.deepEqual(r.lines.map(l => l.why), ['Bazar', 'Forjaria', 'Forjaria', 'Bazar']);
        const noForja = R.settle(lines, { barganha: 0, perks: { ...perks, forjaria: 0 } });
        assert.deepEqual(noForja.lines.map(l => l.why), ['Bazar', 'Empório', '', 'Bazar'], 'Empório só no superior mais caro');
        assert.equal(R.settle(lines, { barganha: 20, perks }).lines[0].why, 'barganha', 'barganha 20% vence o Bazar');
      } finally {
        await game.settings.set('t20-toolkit', 'negocios', savedBiz ?? {});
        await game.settings.set('t20-toolkit', 'dominios', savedDom ?? {});
      }
    });


    it('venda em base pequena: mostra o % nominal e mantém o motivo; vitrine sabe o que é arma de fogo', async () => {
      const perks = R.traderPerks(['Negociação']);
      const small = R.settle([{ side: 'sell', unitTC: 15, qty: 1 }], { barganha: 0, perks }).lines[0];
      assert.include(small, { total: 16, pct: 10, why: 'Negociação' });
      const tiny = R.settle([{ side: 'sell', unitTC: 5, qty: 1 }], { barganha: 0, perks }).lines[0];
      assert.include(tiny, { total: 5, pct: 10, why: 'Negociação' }, 'o floor não apaga o motivo');
      const goods = await A.getShopCatalog();
      const gun = goods.find(r => r.core && r.proficiencia === 'fogo');
      const doc = await fromUuid(gun.uuid);
      const st = A.toStock(doc);
      assert.equal(st.proficiencia, 'fogo');
      assert.isTrue(R.buyTags(A.stockEntry(R.normalizeStock([st])[0])).firearm);
      const old = { ...st }; delete old.proficiencia;
      await A.setShop({ mode: 'vitrine', stock: [old] });
      const shown = await A.shopGoods();
      assert.isTrue(R.buyTags(shown.find(e => e.uuid === gun.uuid)).firearm, 'vitrine antiga: lê do catálogo');
      await A.setShop({ mode: 'catalogo', stock: [] });
    });


    it('Negociante Nato: 60% com 20, +10% a cada 10, até 100%; não soma com barganha', () => {
      assert.deepEqual([19, 20, 29, 30, 45, 70].map(R.natoPct), [0, 60, 60, 70, 80, 100]);
      const perks = R.traderPerks(['Negociante Nato', 'Negociação'], { nato: 70 });
      const line = { side: 'sell', unitTC: 50, listTC: 100, qty: 2 };
      assert.equal(R.settle([line], { barganha: 0, perks }).lines[0].total, 140);
      assert.equal(R.settle([line], { barganha: 20, perks: { ...perks, nato: 60 } }).lines[0].total, 120, 'barganha 20% sobre 50% = 60%, empata com Nato 60%');
      assert.equal(R.settle([line], { barganha: 0, perks: { ...perks, nato: 0 } }).lines[0].total, 110);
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

    it('compra uma Espada curta (T$ 10) com 9 T$ e 1 TO', async () => {
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada curta' && r.core);
      assert.ok(await A.checkout(mercador, { buy: { [espada.uuid]: 1 }, sell: {} }, { shop, goods }));
      assert.equal(A.traderInfo(mercador).money, 90);
      assert.equal(mercador.items.filter(i => i.name === 'Espada curta').length, 2);
    });

    it('venda com Negociação: metade do preço +10%, e o item sai da ficha', async () => {
      const shop = R.normalizeShop({ price: 100, sell: 50 });
      const espada = mercador.items.find(i => i.name === 'Espada curta');
      const done = await A.checkout(mercador, { buy: {}, sell: { [espada.id]: 1 } }, { shop, goods: [] });
      assert.equal(done.result.sell, 55);
      assert.equal(A.traderInfo(mercador).money, 145);
      assert.equal(mercador.items.filter(i => i.name === 'Espada curta').length, 1);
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

    it('Quebra-galho: Corda usada pela metade, não empilha com a nova e não aparece em Vender', async () => {
      const pivete = await makeActor('Pivete', { system: { dinheiro: { to: 10, tp: 0, tc: 0 } }, items: [itemData('Quebra-galho')] });
      const shop = R.normalizeShop({});
      const goods = await A.getShopCatalog();
      const item = goods.find(r => r.core && r.category === 'aventura' && r.qty === 1 && r.price >= 1 && r.price <= 10);
      const done = await A.checkout(pivete, { buy: { [item.uuid]: 1 }, sell: {} }, { shop, goods, quebraGalho: true });
      assert.equal(done.result.buy, Math.ceil(R.buyUnitTC(item.price, shop) / 2));
      assert.equal(done.result.lines[0].why, 'Quebra-galho');
      const bought = pivete.items.find(i => i.name === item.name);
      assert.isTrue(bought.flags['t20-toolkit'].bought.used);
      assert.notOk(A.sellable(pivete, shop).some(r => r.item.id === bought.id));
      const full = await A.checkout(pivete, { buy: { [item.uuid]: 1 }, sell: {} }, { shop, goods });
      assert.equal(full.result.buy, R.buyUnitTC(item.price, shop), 'sem marcar, preço cheio');
      assert.ok(A.sellable(pivete, shop).some(r => r.item.name === item.name), 'o item novo se revende');
    });


    it('sem dinheiro, nada muda', async () => {
      const shop = R.normalizeShop({ price: 1000 });
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada curta' && r.core);
      const before = A.traderInfo(mercador).coins;
      const items = mercador.items.size;
      assert.isNull(await A.checkout(mercador, { buy: { [espada.uuid]: 2 }, sell: {} }, { shop, goods }));
      assert.deepEqual(A.traderInfo(mercador).coins, before);
      assert.equal(mercador.items.size, items);
    });

    it('vitrine do mestre: só os itens escolhidos, sem itens mágicos se a loja não vende', async () => {
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada curta' && r.core);
      const doc = await fromUuid(espada.uuid);
      await A.setShop({ mode: 'vitrine', stock: [A.toStock(doc)], magic: false });
      const shown = await A.shopGoods();
      assert.deepEqual(shown.map(r => r.name), ['Espada curta']);
      assert.equal(shown[0].category, 'armas');
    });

    it('troco realista: prata abaixo do limiar, ouro a partir dele, menor troco', () => {
      const lim = 1000 * 10;
      // T$ 10 com 1 TO e 9 T$ (sem cobre): a prata não fecha a conta sem troco, então usa 1 TO.
      assert.deepEqual(W.payCoinsReal({ to: 1, tp: 9, tc: 0 }, 100, lim).paid, { tc: 0, tp: 0, to: 1 });
      // T$ 5 com 3 TO e 20 T$: só prata, sem troco.
      assert.deepEqual(W.payCoinsReal({ to: 3, tp: 20, tc: 0 }, 50, lim), { coins: { tc: 0, tp: 15, to: 3 }, paid: { tc: 0, tp: 5, to: 0 }, change: { tc: 0, tp: 0, to: 0 } });
      // T$ 0,5 com 1 T$ e 10 TC: paga com cobre (sem troco) em vez de dar a prata.
      assert.deepEqual(W.payCoinsReal({ to: 0, tp: 1, tc: 10 }, 5, lim).paid, { tc: 5, tp: 0, to: 0 });
      // T$ 1.250 com 200 TO e 2.000 T$: acima do limiar, 125 TO.
      assert.deepEqual(W.payCoinsReal({ to: 200, tp: 2000, tc: 0 }, 12500, lim).paid, { tc: 0, tp: 0, to: 125 });
      // T$ 1.255 só com ouro: 126 TO e troco de 5 T$.
      assert.deepEqual(W.payCoinsReal({ to: 130, tp: 0, tc: 0 }, 12550, lim).change, { tc: 0, tp: 5, to: 0 });
      // Abaixo do limiar, T$ 900 com 10 TO e 900 T$: só prata.
      assert.deepEqual(W.payCoinsReal({ to: 10, tp: 900, tc: 0 }, 9000, lim).paid, { tc: 0, tp: 900, to: 0 });
      assert.isNull(W.payCoinsReal({ to: 0, tp: 0, tc: 0 }, 1, lim));
      // Troco pequeno de 1 TO vira prata e cobre.
      assert.deepEqual(W.payCoinsReal({ to: 1, tp: 0, tc: 0 }, 3, lim).change, { tc: 7, tp: 9, to: 0 });
      // Receber: ouro só a partir do limiar.
      assert.deepEqual(W.addCoinsReal({}, 500, lim), { tc: 0, tp: 50, to: 0 });
      assert.deepEqual(W.addCoinsReal({}, 12345, lim), { tc: 5, tp: 4, to: 123 });
      assert.include(T.normalizeRules({}), { realChange: true, goldThreshold: 1000, moneyMonitor: 'off' });
      assert.equal(T.normalizeRules({ moneyMonitor: 'x', goldThreshold: -5 }).moneyMonitor, 'off');
      assert.equal(T.normalizeRules({ goldThreshold: -5 }).goldThreshold, 0);
    });

    it('troco realista na Loja: o cartão mostra as moedas entregues e o troco', async () => {
      await T.setTableRules({ realChange: true, goldThreshold: 1000 });
      const cliente = await makeActor('Cliente', { system: { dinheiro: { to: 2, tp: 3, tc: 0 } } });
      const shop = R.normalizeShop({ price: 100 });
      const goods = await A.getShopCatalog();
      const flechas = goods.find(r => r.name === 'Flechas' && r.core);
      const done = await A.checkout(cliente, { buy: { [flechas.uuid]: 1 }, sell: {} }, { shop, goods });
      assert.deepEqual(done.paid, { tc: 0, tp: 1, to: 0 }, 'T$ 1 sai da prata, sem mexer no ouro');
      assert.deepEqual(A.traderInfo(cliente).coins, { tc: 0, tp: 2, to: 2 });
      await T.setTableRules({ realChange: false });
      const espada = goods.find(r => r.name === 'Espada curta' && r.core);
      await cliente.update({ 'system.dinheiro.tc': 50 });
      await A.checkout(cliente, { buy: { [espada.uuid]: 1 }, sell: {} }, { shop, goods });
      assert.deepEqual(A.traderInfo(cliente).coins, { tc: 0, tp: 7, to: 1 }, 'sem o troco realista, paga do cobre para o ouro');
      await T.setTableRules({ realChange: true });
    });

    it('monitor de dinheiro: avisa o mestre, junta mudanças seguidas e ignora a Loja', async () => {
      assert.isFalse(M.shouldAnnounce({ mode: 'off' }));
      assert.isTrue(M.shouldAnnounce({ mode: 'players', byGM: false }));
      assert.isFalse(M.shouldAnnounce({ mode: 'players', byGM: true }));
      assert.isTrue(M.shouldAnnounce({ mode: 'all', byGM: true }));
      assert.isFalse(M.shouldAnnounce({ mode: 'all', byGM: true, option: true }));
      assert.equal(M.formatDelta(M.moneyDelta({ to: 1, tp: 5 }, { to: 3, tp: 0 })), '+2 TO, −5 T$');
      const rico = await makeActor('Monitorado', { system: { dinheiro: { to: 0, tp: 10, tc: 0 } } });
      await new Promise(r => setTimeout(r, 200));
      await T.setTableRules({ moneyMonitor: 'all' });
      const cards = () => game.messages.contents.filter(m => m.flags?.['t20-toolkit']?.moneyMonitor?.actor === rico.uuid);
      await rico.update({ 'system.dinheiro.tp': 15 });
      await rico.update({ 'system.dinheiro.to': 2 });
      await waitFor(() => cards().length, { what: 'o cartão do monitor', timeout: 8000 });
      assert.equal(cards().length, 1, 'duas mudanças seguidas, um cartão');
      assert.deepEqual(cards()[0].flags['t20-toolkit'].moneyMonitor.before, { to: 0, tp: 10, tc: 0, tl: 0 });
      assert.include(cards()[0].content, '+2 TO, +5 T$');
      assert.isTrue(cards()[0].whisper.length > 0);
      const goods = await A.getShopCatalog();
      const flechas = goods.find(r => r.name === 'Flechas' && r.core);
      await A.checkout(rico, { buy: { [flechas.uuid]: 1 }, sell: {} }, { shop: R.normalizeShop({}), goods });
      await new Promise(r => setTimeout(r, M.GROUP_MS + 500));
      assert.equal(cards().length, 1, 'a compra da Loja já tem o próprio cartão');
      await T.setTableRules({ moneyMonitor: 'off' });
    });

    it('magias: filtros de tipo, escola e círculo, com as universais em arcanas e divinas', () => {
      const list = [['Bola de Fogo', 'arc', 'evo', 2], ['Bênção', 'div', 'enc', 1], ['Luz', 'uni', 'evo', 1]].map(([key, type, school, circle]) => ({ key: key.toLowerCase(), type, school, circle }));
      const keys = f => R.filterShopSpells(list, f).map(s => s.key);
      assert.deepEqual(keys({}), ['bola de fogo', 'bênção', 'luz']);
      assert.deepEqual(keys({ type: 'arc' }), ['bola de fogo', 'luz']);
      assert.deepEqual(keys({ type: 'div' }), ['bênção', 'luz']);
      assert.deepEqual(keys({ school: 'evo', circle: 1 }), ['luz']);
      assert.deepEqual(keys({ type: 'div', school: 'evo', query: 'fogo' }), []);
    });

    it('magias: pergaminho e poção a T$ 30 × PM², aprimoramentos e círculo da loja', async () => {
      const fake = { uuid: 'Teste.X', name: 'Magia Teste', img: '', system: { circulo: 2, ativacao: { custo: 3 }, alvo: '1 criatura' },
        effects: [{ _id: 'a1', name: 'Aumenta', flags: { tormenta20: { onuse: true, custo: '2', aumenta: true } } }] };
      assert.include(R.spellOffer(fake, 'pergaminho'), { price: 270, category: 'pocoes', mundane: true, name: 'Pergaminho de Magia Teste' });
      const p = R.spellOffer(fake, 'pocao', { a1: 2 });
      assert.include(p, { price: 30 * 49, pm: 7, name: 'Poção de Magia Teste (7 PM)', uuid: 'magia|pocao|a1x2|Teste.X' });
      assert.isNull(R.spellOffer({ ...fake, system: { circulo: 1 } }, 'pocao'), 'sem alvo nem área, não vira poção');
      assert.isTrue((await A.shopSpells(R.normalizeShop({ spellCircle: 1 }))).every(s => (s.circle ?? 1) <= 1));
      assert.isEmpty(await A.shopSpells(R.normalizeShop({ potions: false })));
      const cura = (await A.shopSpells(R.normalizeShop({}))).find(s => s.name === 'Curar Ferimentos');
      assert.ok(cura, 'Curar Ferimentos está à venda');
      const aprendiz = await makeActor('Aprendiz', { system: { dinheiro: { to: 0, tp: 100, tc: 0 } } });
      const cart = { buy: {}, sell: {}, spell: {} };
      await A.addSpellToCart(cart, cura.uuid, 'pergaminho');
      await A.addSpellToCart(cart, cura.uuid, 'pergaminho');
      await A.addSpellToCart(cart, cura.uuid, 'pocao');
      assert.equal(Object.keys(cart.buy).length, 2);
      const done = await A.checkout(aprendiz, cart, { shop: R.normalizeShop({}), goods: [] });
      assert.equal(done.result.buy, 900, 'três itens de 1 PM a T$ 30');
      const scroll = aprendiz.items.find(i => i.system.tipo === 'scroll');
      assert.include({ name: scroll?.name, qtd: scroll?.system.qtd, preco: scroll?.system.preco }, { name: 'Pergaminho de Curar Ferimentos', qtd: 2, preco: 30 });
      assert.ok(aprendiz.items.find(i => i.system.tipo === 'potion'), 'a poção entrou na ficha');
      assert.equal(A.traderInfo(aprendiz).money, 100);
    });

    it('itens superiores e encantados: preço do livro, encantos só onde vende mágicos, aprimorar paga a diferença', async () => {
      const espadaE = { uuid: 'E', name: 'Espada curta', price: 10, type: 'arma', tipo: '', category: 'armas', mundane: true, qty: 1 };
      const sup = R.forgeOffer(espadaE, { upgrades: ['accurate'] });
      assert.include(sup, { price: 310, mundane: true, category: 'armas', name: 'Espada curta (Certeira)' });
      const mag = R.forgeOffer(espadaE, { upgrades: ['accurate'], enchants: ['x'] });
      assert.include(mag, { price: 18310, mundane: false, category: 'magicos' });
      assert.isNull(R.forgeOffer(espadaE, {}), 'sem escolha, não é superior');
      assert.isNull(R.forgeOffer({ ...espadaE, category: 'magicos' }, { upgrades: ['accurate'] }), 'item mágico específico fica de fora');
      assert.match(R.shopForgeProblems(R.normalizeShop({ magic: false }), 'arma', { enchants: ['x'] }).join(' '), /não vende itens mágicos/);
      assert.isEmpty(R.shopForgeProblems(R.normalizeShop({ magic: true }), 'arma', { enchants: ['x'] }));
      assert.match(R.shopForgeProblems(R.normalizeShop({}), 'arma', { upgrades: ['pungent'] }).join(' '), /exige/);
      assert.include(R.upgradeQuote({ cat: 'arma', before: { upgrades: ['accurate'] }, add: { upgrades: ['cruel'] }, basePrice: 10 }), { price: 3010, oldPrice: 310, diff: 2700 });
      assert.isNull(R.upgradeQuote({ cat: 'arma', before: { upgrades: ['accurate'] }, add: { upgrades: ['accurate'] }, basePrice: 10 }));

      const shop = R.normalizeShop({ superior: true });
      const ferreira = await makeActor('Freguesa', { system: { dinheiro: { to: 500, tp: 0, tc: 0 } } });
      const goods = await A.getShopCatalog();
      const espada = goods.find(r => r.name === 'Espada curta' && r.core);
      const cart = { buy: {}, sell: {}, spell: {}, forge: {}, upgrade: {} };
      assert.ok(await A.addForgeToCart(cart, espada, { upgrades: ['accurate'] }, shop));
      assert.isNull(await A.addForgeToCart({ buy: {} }, espada, { enchants: ['x'] }, R.normalizeShop({ magic: false })));
      const done = await A.checkout(ferreira, cart, { shop, goods });
      assert.equal(done.result.buy, 3100);
      const item = ferreira.items.find(i => i.name === 'Espada curta');
      assert.equal(item.system.upgrades.melhoria1, 'accurate');
      assert.equal(item.system.preco, 310);
      assert.equal(item.flags['t20-toolkit'].basePrice, 10);

      const cart2 = { buy: {}, sell: {}, spell: {}, forge: {}, upgrade: {} };
      const add = await A.addUpgradeToCart(ferreira, cart2, item.id, { upgrades: ['cruel'] }, shop);
      assert.ok(add.key, add.problems?.join(' '));
      const up = await A.checkout(ferreira, cart2, { shop, goods });
      assert.equal(up.result.buy, 27000, 'paga só a diferença: T$ 3.010 − T$ 310');
      const after = ferreira.items.get(item.id);
      assert.deepEqual([after.system.upgrades.melhoria1, after.system.upgrades.melhoria2], ['accurate', 'cruel']);
      assert.equal(after.system.preco, 3010);
      assert.equal(A.traderInfo(ferreira).money, 50000 - 3100 - 27000);
      assert.match((await A.addUpgradeToCart(ferreira, { buy: {} }, item.id, { upgrades: ['pungent', 'atrocious', 'balanced'] }, shop)).problems?.join(' ') ?? '', /até 4|melhoria/);
    });

    it('a janela abre em todas as abas', async () => {
      const L = await tk('loja/loja-app.js');
      const app = await openApp(() => L.openLoja({ actor: mercador }));
      for (const view of ['magias', 'aprimorar', 'vender', 'balcao', 'mestre', 'vitrine']) {
        app.ui.view = view;
        await app.render();
        await waitFor(() => app.element.querySelector(`[data-view="${view}"][aria-pressed="true"]`), { what: `a aba ${view}` });
      }
      const shopBefore = A.getShop().barganha;
      app.ui.view = 'mestre';
      await app.render();
      try {
        const names = [...app.element.querySelectorAll('[data-loja-settings] [name]')].map(x => x.name);
        for (const k of ['name', 'mode', 'price', 'sell', 'will', 'temple', 'barganha', 'intense', 'search', 'sector', 'potions', 'magic', 'spells', 'spellCircle', 'superior', 'merchantName', 'merchantRole', 'merchantLine']) assert.include(names, k);
        app.element.querySelector('[data-loja-settings] [name="barganha"]').click();
        await waitFor(() => A.getShop().barganha === !shopBefore, { what: 'a chave da barganha' });
        app.element.querySelector('[data-action="gmPart"][data-part="vitrine"]').click();
        await waitFor(() => app.element.querySelector('[data-loja-drop]'), { what: 'a vitrine' });
      } finally { await A.setShop({ barganha: shopBefore }); }
      await app.close();
    });
  });
}
