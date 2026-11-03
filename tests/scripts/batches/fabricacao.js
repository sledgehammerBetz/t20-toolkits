/**
 * Fabricação: comidas e alquímicos (parte a; JdA, Ofício (Fabricar) e Alimentação, p. 162) e poções e pergaminhos
 * (parte b; JdA p. 333: preço 30 × PM², CD 20 + PM).
 * Personagens: Inventor 1 com Int 3, treinado em Ofício (alquimista) e Ofício (cozinheiro), com Mestre Cuca e T$ 200;
 * Arcanista (Mago) 5 com Ofício (escriba) e Ofício (alquimista), Escrever Pergaminho, Tinta do Mago e Preparar Poção.
 */
import { tk, makeActor, addItems, classData, itemData, spellData, cleanup, openApp, compendiumItem, waitFor } from '../helpers.js';

export function fabricacaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Fabricação', function () {
    this.timeout(30000);
    let R, A, W, cook, mage;

    before(async () => {
      R = await tk('fabricacao/fabricacao-rules.js');
      A = await tk('fabricacao/fabricacao-actions.js');
      W = await tk('core/wallet.js');
      cook = await makeActor('Cozinheiro', {
        attrs: { int: 3 },
        system: { pericias: { alqu: { treinado: true }, cozi: { treinado: true } }, dinheiro: { tp: 200 } },
        items: [classData('Inventor', 1), itemData('Mestre Cuca')]
      });
      mage = await makeActor('Mago escriba', {
        attrs: { int: 4 },
        system: {
          pericias: { alqu: { treinado: true }, ofi1: { label: 'Ofício (escriba)', custom: true, atributo: 'int', st: true, treinado: true } },
          dinheiro: { tp: 2000 }
        },
        items: [classData('Arcanista', 5), itemData('Caminho do Arcanista: Mago'), itemData('Escrever Pergaminho'), itemData('Tinta do Mago'),
          itemData('Preparar Poção'), spellData('Curar Ferimentos'), spellData('Bola de Fogo'), spellData('Erupção Glacial'), spellData('Armadura Arcana')]
      });
    });
    after(cleanup);

    it('carteira: paga com cobre, prata e ouro e devolve o troco', () => {
      assert.deepEqual(W.payCoins({ tc: 0, tp: 0, to: 2 }, 167), { tc: 3, tp: 3, to: 0 });
      assert.isNull(W.payCoins({ tc: 0, tp: 1, to: 0 }, 11));
    });

    it('lê os itens do sistema: CD, tipo e matéria-prima', async () => {
      const cat = await A.getRecipeCatalog({ refresh: true });
      const by = n => cat.find(r => r.name === n && r.core);
      assert.include(by('Bomba'), { kind: 'preparado', skill: 'alqu', dc: 15 });
      assert.include(by('Saco de Sal'), { kind: 'catalisador', dc: 15 });
      assert.include(by('Peçonha Comum'), { kind: 'veneno', dc: 20 });
      assert.include(by('Beladona'), { kind: 'veneno', dc: 25 });
      assert.include(by('Batata Ambiciosa'), { kind: 'prato', skill: 'cozi' });
      assert.equal(R.materialCost(50), 167);
    });

    it('teste: duas unidades e sem instrumentos dão −5 cada', async () => {
      const cat = await A.getRecipeCatalog();
      const bomba = cat.find(r => r.name === 'Bomba' && r.core);
      const base = A.craftTest(cook, bomba, { units: 1, tools: true });
      const worse = A.craftTest(cook, bomba, { units: 2, tools: false });
      assert.equal(base.bonus - worse.bonus, 10);
    });

    it('comer Macarrão de Mineiro feito com Mestre Cuca: +6 PV temporários e refeição do dia', async () => {
      const src = await compendiumItem('Macarrão de Mineiro', { type: 'consumivel' });
      const recipe = (await A.getRecipeCatalog()).find(r => r.uuid === src.uuid);
      const data = A.craftedItemData(game.items.fromCompendium(src), recipe, { mestreCuca: true });
      const [item] = await addItems(cook, [data]);
      await A.eatFood(cook, item);
      await waitFor(() => A.activeFood(cook).length, { what: 'a refeição do dia' });
      assert.equal(cook.system.attributes.pv.temp, 6);
      const fx = A.activeFood(cook)[0];
      assert.equal(fx.duration.seconds, 86400);
    });

    it('Prato do Aventureiro soma +1 PV por nível no descanso e só uma vez', async () => {
      await A.clearFood(cook, { silent: true });
      const src = await compendiumItem('Prato do Aventureiro', { type: 'consumivel' });
      const [item] = await addItems(cook, [game.items.fromCompendium(src)]);
      await A.eatFood(cook, item);
      await waitFor(() => A.activeFood(cook).length, { what: 'a refeição do dia' });
      await cook.update({ 'system.attributes.pv.value': 1 });
      await cook.descanso(1, 0, 0, false, false, false);
      assert.equal(cook.system.attributes.pv.value, 1 + 2, 'nível 1: 1 do descanso normal + 1 do prato');
      assert.isTrue(!!A.activeFood(cook)[0].flags['t20-toolkit'].food.restUsed);
    });

    it('a janela abre sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: cook }));
      assert.match(app.element.textContent, /Bomba/);
      await app.close();
    });

    it('poções e pergaminhos: preço 30 × PM² e CD 20 + PM (JdA p. 333)', () => {
      assert.equal(R.magicPrice(1), 30);
      assert.equal(R.magicDC(1), 21);
      assert.equal(R.magicPrice(6), 1080);
      assert.equal(R.magicDC(6), 26);
    });

    it('poderes da ficha: Escrever Pergaminho + Tinta do Mago (metade) e Preparar Poção (até 2º círculo)', () => {
      const info = A.crafterInfo(mage);
      assert.include(info.rights, { scroll: true, scrollHalf: true, potionCircle: 2 });
      assert.equal(info.skills.escr?.key, 'ofi1', 'Ofício (escriba) é a perícia personalizada');
      const by = n => A.spellRecipes(mage, info).find(e => e.spell.name === n);
      const cura = by('Curar Ferimentos');
      assert.isTrue(cura.scroll.ok && cura.potion.ok);
      assert.include(cura.scroll.recipe, { kind: 'pergaminho', dc: 21, price: 30, skill: 'escr' });
      assert.equal(R.magicMaterialCost(cura.scroll.recipe, { rights: info.rights }), 50, 'T$ 10 de matéria-prima, pela metade');
      const bola = by('Bola de Fogo');
      assert.isTrue(bola.potion.ok, 'Bola de Fogo é de 2º círculo');
      assert.equal(bola.potion.recipe.kindLabel, 'Granada', 'magia de área vira granada');
      assert.isTrue(bola.scroll.ok);
      assert.isFalse(by('Erupção Glacial').potion.ok, 'Preparar Poção só vai até o 2º círculo');
    });

    it('teste do pergaminho usa Ofício (escriba)', () => {
      const cura = A.spellRecipes(mage).find(e => e.spell.name === 'Curar Ferimentos');
      const test = A.craftTest(mage, cura.scroll.recipe, {});
      assert.equal(test.skill.key, 'ofi1');
      assert.equal(test.dc, 21);
    });

    it('poção com aprimoramento: PM, preço e CD sobem; dano somado à rolagem', () => {
      const spell = mage.items.find(i => i.name === 'Curar Ferimentos');
      const aug = R.spellAugments(spell.effects).find(a => a.repeat);
      assert.ok(aug, 'Curar Ferimentos tem aprimoramento que aumenta a cura');
      const recipe = R.magicRecipe(spell, 'pocao', { chosen: { [aug.id]: 1 } });
      assert.include(recipe, { pm: 1 + aug.cost, price: R.magicPrice(1 + aug.cost), dc: R.magicDC(1 + aug.cost) });
      const data = A.magicItemData(spell, recipe, { units: 1, actorName: mage.name });
      assert.equal(data.type, 'consumivel');
      assert.equal(data.system.tipo, 'potion');
      assert.equal(data.system.ativacao.custo, 0);
      assert.equal(data.flags.core.sourceId, spell.uuid);
      assert.match(data.system.rolls.find(r => r.type === 'dano').parts[0][0], /\+1d8\+1$/);
      assert.isFalse(data.effects.some(e => e.flags?.tormenta20?.onuse && Number(e.flags.tormenta20.custo) > 0), 'poção não fica com aprimoramento a pagar');
    });

    it('pergaminho na ficha: tipo scroll, custo 0 e aprimoramentos para quem ativar', async () => {
      const spell = mage.items.find(i => i.name === 'Curar Ferimentos');
      const recipe = R.magicRecipe(spell, 'pergaminho');
      const [item] = await addItems(mage, [A.magicItemData(spell, recipe, { actorName: mage.name })]);
      assert.equal(item.name, 'Pergaminho de Curar Ferimentos');
      assert.equal(item.system.tipo, 'scroll');
      assert.equal(item.system.preco, 30);
      assert.isTrue(item.effects.some(e => e.flags?.tormenta20?.onuse && Number(e.flags.tormenta20.custo) > 0));
    });

    it('a aba de poções e pergaminhos abre sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: mage, view: 'magicos' }));
      assert.match(app.element.textContent, /Curar Ferimentos/);
      assert.match(app.element.textContent, /Granada/);
      await app.close();
    });
  });
}
