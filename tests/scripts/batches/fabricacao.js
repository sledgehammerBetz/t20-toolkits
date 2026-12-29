/**
 * Fabricação: comidas e alquímicos (parte a; JdA, Ofício (Fabricar) e Alimentação, p. 162) e poções e pergaminhos
 * (parte b; JdA p. 333: preço 30 × PM², CD 20 + PM) e a lista de fabricação (vários itens, um cartão).
 * Personagens: Inventor 1 com Int 3, treinado em Ofício (alquimista) e Ofício (cozinheiro), com Mestre Cuca e T$ 200;
 * Arcanista (Mago) 5 com Ofício (escriba) e Ofício (alquimista), Escrever Pergaminho, Tinta do Mago e Preparar Poção;
 * Inventor 8 com Fabricar Item Superior e Ofício (armeiro) (forja, partes c e d; JdA p. 164–167 e 334).
 */
import { tk, makeActor, addItems, classData, itemData, spellData, cleanup, openApp, compendiumItem, waitFor } from '../helpers.js';

export function fabricacaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Fabricação', function () {
    this.timeout(30000);
    let R, A, W, F, Fo, cook, mage;

    before(async () => {
      R = await tk('fabricacao/fabricacao-rules.js');
      A = await tk('fabricacao/fabricacao-actions.js');
      W = await tk('core/wallet.js');
      F = await tk('fabricacao/forja-rules.js');
      Fo = await tk('fabricacao/forja-actions.js');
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

    it('Psicografia monta a lista de magias divinas', async () => {
      const cleric = await makeActor('Clérigo escriba', { items: [classData('Clérigo', 5), itemData('Psicografia')] });
      const app = A.psicografia(cleric);
      const dialog = await waitFor(() => [...foundry.applications.instances.values()].find(a => a.title === 'Psicografia'), { what: 'a janela Psicografia' });
      assert.isAbove(dialog.element.querySelectorAll('select[name="magia"] option').length, 0);
      await dialog.close();
      assert.isNull(await app);
    });

    it('tempo entre aventuras: CD, benefícios e resultado da busca', async () => {
      const E = await tk('fabricacao/entreaventuras-rules.js');
      assert.strictEqual(E.trainingDC(5), 12);
      assert.strictEqual(E.questDC(5, true), 27);
      assert.deepEqual(E.trainingChoices(4, ['pv']).map(c => c[0]), ['pm', 'habilidade']);
      assert.deepEqual(E.questOutcome(2, true), { got: true, rewards: 2, punishments: 0 });
    });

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

    it('condição de descanso: golem fica em normal, Estoico sobe uma categoria, cuidados são +1 PV por nível', async () => {
      const rest = async (powers, ...args) => {
        const actor = await makeActor('Descanso', { items: [await classData('Inventor', 7), ...(await Promise.all(powers.map(p => itemData(p, { type: 'poder' }))))] });
        await actor.update({ 'system.attributes.pv.value': 1, 'system.attributes.pm.value': 0 });
        const text = await actor.descanso(...args);
        return { pv: actor.system.attributes.pv.value - 1, pm: actor.system.attributes.pm.value, text, actor };
      };
      const plain = await rest([], 0.5, 0, 0, true, false, false);
      assert.deepEqual([plain.pv, plain.pm], [10, 3], 'ruim com cuidados prolongados: 0,5 + 1 PV por nível');
      const stoic = await rest(['Estoico'], 1, 0, 0, false, false, false);
      assert.deepEqual([stoic.pv, stoic.pm], [14, 14], 'normal vira confortável');
      assert.match(stoic.text, /Estoico/);
      const golem = await rest(['Criatura Artificial', 'Estoico'], 0.5, 0, 0, false, false, false);
      assert.deepEqual([golem.pv, golem.pm], [7, 7], 'golem: sempre normal');
      const src = await compendiumItem('Prato do Aventureiro', { type: 'consumivel' });
      const [dish] = await addItems(golem.actor, [game.items.fromCompendium(src)]);
      await A.eatFood(golem.actor, dish);
      assert.lengthOf(A.activeFood(golem.actor), 0, 'golem não se beneficia de alimentação');
    });

    it('serviços: a estadia cobra e descansa; dormir de armadura pesada deixa fatigado', async () => {
      const S = await tk('fabricacao/servicos-actions.js');
      const guest = await makeActor('Hóspede', { system: { dinheiro: { tp: 100 } }, items: [await classData('Inventor', 4)] });
      const plate = await compendiumItem('Brunea', { type: 'equipamento' });
      await guest.update({ 'system.attributes.pv.value': 1 });
      await S.hireService(guest, 'stay', { stay: 'confortavel' });
      assert.equal(guest.system.attributes.pv.value, 1 + 8);
      assert.equal(W.totalTC(W.coinsOf(guest)), 960);
      assert.isFalse(guest.statuses.has('fatigado'));
      const [armor] = await addItems(guest, [game.items.fromCompendium(plate)]);
      await armor.update({ 'system.equipado': true, 'system.equipado2.slot': 1 });
      await guest.descanso(1, 0, 0, false, false, false);
      assert.isTrue(guest.statuses.has('fatigado'));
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

    it('pratos especiais: 1 hora, até cinco pratos com −5, Gororoba e Água no Feijão (JdA p. 90, 95 e 162)', async () => {
      const cat = await A.getRecipeCatalog();
      const prato = cat.find(r => r.kind === 'prato' && r.core && r.priced);
      assert.equal(R.craftTime(prato), '1 hora');
      const one = A.craftTest(cook, prato, { units: 1, tools: true });
      const five = A.craftTest(cook, prato, { units: 5, tools: true });
      assert.equal(one.bonus - five.bonus, 5);
      assert.deepEqual(F.mealBatch(5, { feijao: true }), { penalty: 0, paidUnits: 1 });
      assert.deepEqual(F.mealBatch(2, { gororoba: true }), { penalty: 0, paidUnits: 2 });
    });

    it('forja: preço, matéria-prima e CD de itens superiores e encantados (JdA p. 167 e 334)', () => {
      const none = { upgrades: [], material: '', enchants: [] };
      const two = F.forgeQuote({ basePrice: 500, cat: 'leve', baseDC: 15, after: { ...none, upgrades: ['adjusted', 'reinforced'] } });
      assert.include(two, { price: 3500, dc: 25, time: '1 mês' });
      assert.equal(two.cost, 11667, 'T$ 1.166 e uns trocados');
      const third = F.forgeQuote({ basePrice: 500, cat: 'leve', baseDC: 15, before: { ...none, upgrades: ['adjusted', 'reinforced'] }, after: { ...none, upgrades: ['adjusted', 'reinforced', 'polished'] } });
      assert.equal(third.cost, 20000, 'um terço da diferença: T$ 2.000');
      const magic = F.forgeQuote({ basePrice: 15, cat: 'arma', baseDC: 20, after: { ...none, enchants: ['flaming'] } });
      assert.include(magic, { price: 18015, cost: 60050, dc: 30, pm: 1, tier: 'menor' });
      const max = F.forgeQuote({ basePrice: 15, cat: 'arma', baseDC: 20, after: { upgrades: ['accurate', 'pungent', 'cruel', 'atrocious'], material: '', enchants: ['keen', 'flaming', 'frost'] } });
      assert.include(max, { price: 90015, dc: 60, pm: 3 });
      assert.isNotEmpty(F.forgeProblems('arma', { ...none, upgrades: ['pungent'] }), 'Pungente exige Certeira');
      assert.isNotEmpty(F.forgeProblems('arma', { ...none, upgrades: ['massive', 'precise'] }), 'Maciça e Precisa não andam juntas');
    });

    it('forja: Inventor 8 fabrica três melhorias e nenhum encanto; a espada recebe melhorias e efeitos do sistema', async () => {
      const smith = await makeActor('Ferreiro', {
        attrs: { int: 4 },
        system: { pericias: { arme: { treinado: true } }, dinheiro: { to: 100 } },
        items: [classData('Inventor', 8), itemData('Fabricar Item Superior')]
      });
      const info = Fo.forgeInfo(smith);
      assert.equal(F.upgradeLimit(info.rights, 'arma'), 3);
      assert.equal(F.enchantLimit(info.rights).max, 0);
      const src = await compendiumItem('Espada Longa', { type: 'arma' });
      const [sword] = await addItems(smith, [game.items.fromCompendium(src)]);
      const plan = Fo.forgePlan(info, { item: sword }, { upgrades: ['accurate', 'cruel'], material: '', enchants: [] });
      assert.isEmpty(plan.problems);
      assert.equal(plan.test.skill.key, 'arme');
      assert.equal(plan.test.dc, 30, 'arma marcial (20) + duas melhorias (+10)');
      await Fo.applyForge(sword, { before: plan.before, after: plan.after, price: plan.quote.price, basePrice: 15, actorName: smith.name });
      assert.equal(sword.system.upgrades.melhoria1, 'accurate');
      assert.equal(sword.system.upgrades.melhoria2, 'cruel');
      assert.equal(sword.system.preco, 3015);
      assert.isTrue(sword.effects.some(e => e.flags?.tormenta20?.upgrade === 'accurate'), 'efeito Certeira do sistema');
      assert.equal(Fo.baseItemPrice(sword), 15);
      const tooMany = Fo.forgePlan(info, { item: sword }, { upgrades: ['accurate', 'cruel', 'balanced', 'massive'], material: '', enchants: [] });
      assert.isNotEmpty(tooMany.problems, 'quarta melhoria passa do limite');
    });

    it('forja: encantar sacrifica PM e destruir o item devolve', async () => {
      const smith = game.actors.find(a => a.name.endsWith('Ferreiro'));
      const sword = smith.items.find(i => i.type === 'arma');
      const max = Number(smith.system.attributes.pm.max);
      await smith.createEmbeddedDocuments('ActiveEffect', [Fo.sacrificeEffect({ item: sword, pm: 1, actor: smith })]);
      await waitFor(() => Number(smith.system.attributes.pm.max) === max - 1, { what: 'o PM máximo diminuir' });
      await sword.delete();
      await waitFor(() => Number(smith.system.attributes.pm.max) === max, { what: 'o PM voltar' });
    });

    it('forja: Gênio Inovador faz a quinta melhoria, guardada no item mesmo sem campo no sistema', async () => {
      const rights = F.forgeRights({ powers: [{ name: 'Fabricar Item Superior' }, { name: 'Gênio Inovador' }], inventorLevel: 17 });
      assert.equal(F.upgradeLimit(rights, 'arma'), 5);
      const smith = game.actors.find(a => a.name.endsWith('Ferreiro'));
      const src = await compendiumItem('Espada Longa', { type: 'arma' });
      const [sword] = await addItems(smith, [game.items.fromCompendium(src)]);
      const none = { upgrades: [], material: '', enchants: [] };
      const five = { ...none, upgrades: ['accurate', 'pungent', 'cruel', 'atrocious', 'balanced'] };
      assert.isEmpty(F.forgeProblems('arma', five, { upgradeMax: 5 }));
      await Fo.applyForge(sword, { before: none, after: five, price: 18015, basePrice: 15, actorName: smith.name });
      assert.equal(sword.system.upgrades.melhoria4, 'atrocious');
      assert.deepEqual(F.currentUpgrades(sword).upgrades, five.upgrades, 'a quinta vem da marca do Toolkit');
      assert.equal(Fo.baseItemPrice(sword), 15);
      await sword.delete();
    });

    it('a aba Forja abre sem erro', async () => {
      const smith = game.actors.find(a => a.name.endsWith('Ferreiro'));
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: smith, view: 'forja' }));
      assert.match(app.element.textContent, /Fabricar Item Superior \(até 3\)/);
      assert.match(app.element.textContent, /Forjar item novo/);
      await app.close();
    });

    it('lista: totais de custo, tempo e sucessos esperados; Escolher 10 quando basta', () => {
      const t = R.planTotals([{ cost: 100, hours: 8, chance: 100 }, { cost: 50, hours: 1, chance: 50 }, { cost: 0, hours: 8, chance: 25 }]);
      assert.deepInclude(t, { cost: 150, hours: 17, days: 2, rest: 1, expected: 1.8 });
      assert.equal(R.planTimeText(t), '2 dias e 1 hora de trabalho');
      assert.equal(R.planSeconds(t), 2 * 86400 + 3600, 'dois dias inteiros e uma hora no relógio do mundo');
      assert.equal(R.planTimeText({ days: 0, rest: 0 }), 'sem tempo');
      assert.equal(R.planHours({ kind: 'prato' }), 1);
      assert.equal(R.planHours({ kind: 'preparado' }), 8);
      assert.equal(R.planTake(20, 10), 'ten');
      assert.equal(R.planTake(21, 10), 'roll');
    });

    it('lista: o mago fabrica dois pergaminhos de uma vez, paga a matéria-prima e recebe um cartão', async () => {
      const cura = mage.items.find(i => i.name === 'Curar Ferimentos');
      const entries = [{ spellId: cura.id, kind: 'pergaminho' }, { spellId: cura.id, kind: 'pergaminho' }];
      const line = A.planLine(mage, entries[0]);
      assert.include(line, { ok: true, cost: 50, hours: 8 });
      assert.equal(line.test.dc, 21);
      const before = W.totalTC(W.coinsOf(mage));
      const count = () => Number(mage.items.find(i => i.name === 'Pergaminho de Curar Ferimentos')?.system?.qtd) || 0;
      const had = count();
      const msgs = game.messages.size;
      const r = await A.craftPlan(mage, entries, { recipes: [] });
      assert.ok(r, 'a lista foi fabricada');
      assert.equal(r.cost, 100);
      assert.equal(W.totalTC(W.coinsOf(mage)), before - 100, 'pagou T$ 10 de matéria-prima');
      assert.equal(r.done.length + r.failed.length, 2);
      assert.equal(count() - had, r.done.length, 'os pergaminhos feitos empilham');
      const card = game.messages.contents.slice(msgs).find(m => /Lista de fabricação/.test(m.content));
      assert.ok(card, 'um cartão com a lista');
    });

    it('a aba Lista abre sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: mage, view: 'lista' }));
      assert.match(app.element.textContent, /A lista está vazia/);
      const cura = mage.items.find(i => i.name === 'Curar Ferimentos');
      app.plan.push({ spellId: cura.id, kind: 'pergaminho', two: false });
      await app.render();
      assert.match(app.element.textContent, /Fabricar tudo/);
      assert.match(app.element.textContent, /1 dia de trabalho/);
      await app.close();
    });

    it('Fabricação acelerada: −5 desce um degrau de tempo, só com a regra ligada (Tormenta20 1ª edição, p. 121)', async () => {
      const TR = await tk('core/table-rules.js');
      assert.isFalse(TR.normalizeRules({}).fastCraft, 'desligada por padrão');
      const FR = await tk('fabricacao/fabricacao-rules.js');
      assert.isFalse(FR.isCraftable('Sangue do Dragão-Rei'), 'item da Dragão Brasil sem fabricação');
      assert.isTrue(FR.isCraftable('Bomba'));
      const bomba = (await A.getRecipeCatalog()).find(r => r.name === 'Bomba' && r.core);
      assert.equal(R.craftTime(bomba, { fast: true }), '1 hora');
      assert.equal(A.craftTest(cook, bomba, {}).bonus - A.craftTest(cook, bomba, { fast: true }).bonus, 5);
      const info = A.crafterInfo(cook);
      const off = A.planLine(cook, { uuid: bomba.uuid, fast: true }, { recipes: [bomba], info: { ...info, fastCraft: false } });
      const on = A.planLine(cook, { uuid: bomba.uuid, fast: true }, { recipes: [bomba], info: { ...info, fastCraft: true } });
      assert.equal(off.hours, 8);
      assert.equal(on.hours, 1);
      const none = { upgrades: [], material: '', enchants: [] };
      assert.equal(F.forgeQuote({ basePrice: 15, cat: 'arma', after: none, fast: true }).time, '1 dia');
      assert.equal(F.forgeQuote({ basePrice: 15, cat: 'arma', after: { ...none, upgrades: ['cruel'] }, fast: true }).time, '1 semana');
    });

    it('forja: treinado no Ofício fabrica o item comum sem poder; consertar custa um décimo do preço', async () => {
      const smith = await makeActor('Armeiro comum', { system: { pericias: { arme: { treinado: true } } }, items: [classData('Guerreiro', 1)] });
      const info = Fo.forgeInfo(smith);
      assert.isTrue(F.canForgeCommon(info.trained, 'arma'));
      assert.isFalse(F.canForgeCommon(info.trained, 'traje'));
      const src = { entry: { cat: 'arma', price: 15, dc: 20, name: 'Espada Longa' } };
      assert.isEmpty(Fo.forgePlan(info, src, { upgrades: [], material: '', enchants: [] }).problems);
      assert.isNotEmpty(Fo.forgePlan(info, src, { upgrades: ['cruel'], material: '', enchants: [] }).problems);
      const [sword] = await addItems(smith, [game.items.fromCompendium(await compendiumItem('Espada Longa', { type: 'arma' }))]);
      assert.include(Fo.repairPlan(info, sword), { dc: 20, cost: 15 });
    });

    it('trabalho: sustento, apresentação e apostas pelas tabelas do livro (JdA p. 116, 120 e 122)', async () => {
      const T = await tk('fabricacao/trabalho-rules.js');
      assert.deepEqual([14, 15, 20].map(T.livingGain), [0, 1, 6]);
      assert.deepEqual([19, 20, 25].map(T.showDice), [0, 1, 2]);
      assert.equal(T.showGain(7, 'ruim'), 35);
      assert.deepEqual([9, 10, 15, 20, 30, 40].map(T.betMultiplier), [0, 0.5, 1, 2, 3, 5]);
      assert.include(T.betResult(7, 12), { paid: 70, back: 35, net: -35 });
      assert.deepEqual([14, 15, 20].map(T.thiefGain), [0, 2, 12], 'Punguista: o dobro');
      assert.deepEqual(T.GAMBLES.slice(0, 5).map(g => [g.stake, g.dc]), [[100, 15], [200, 20], [400, 25], [800, 30], [1600, 35]]);
      assert.deepEqual([19, 20, 24, 25, 40].map(t => T.wyrtTrick('blefar', t)), [-5, 2, 2, 3, 6], 'Uma Visita a Vectora p. 34');
      assert.deepEqual([24, 25].map(t => T.wyrtTrick('trapacear', t)), [0, 10]);
      assert.deepEqual([24, 25, 34, 35].map(t => T.wyrtNet(t, 25)), [-1, 1, 1, 4]);
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: cook, view: 'trabalho' }));
      assert.match(app.element.textContent, /Trabalhar uma semana/);
      await app.close();
    });

    it('a aba de poções e pergaminhos abre sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.fabricacao.open({ actor: mage, view: 'magicos' }));
      assert.match(app.element.textContent, /Curar Ferimentos/);
      assert.match(app.element.textContent, /Granada/);
      await app.close();
    });
  });
}
