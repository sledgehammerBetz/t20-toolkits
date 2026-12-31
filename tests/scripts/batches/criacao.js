/**
 * Criação e níveis (item 8 do plano Hayd): equipamento inicial com compra pelo dinheiro inicial (JdA p. 140),
 * magias dentro do assistente, habilidades que crescem com o nível (Ataque Furtivo, Fúria, Ataque Especial)
 * e a origem dos poderes na ficha.
 */
import { tk, makeActor, cleanup, openApp, clickAndRender, waitFor, compendiumItem, itemData, classData, addItems } from '../helpers.js';

export function criacaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Criação: origens de benefício fixo', function () {
    it('Sábio Matemático ensina as duas magias; com "ou" nada entra sozinho', async () => {
      const O = await tk('planner/origins.js');
      const [a, b] = ['lAsj1NrA2J6GbvDi', 'dvq8aLolbWGm7E2Z'].map(id => `Compendium.tormenta20.magias.Item.${id}`);
      const text = j => `<p>Além disso, aprende e pode lançar @UUID[${a}]{Concentração de Combate} ${j} @UUID[${b}]{Orientação}.</p>`;
      assert.deepEqual(O.originSpells(text('e')), [a, b]);
      assert.isEmpty(O.originSpells(text('ou')));
    });

    it('Futura Lenda: só poderes da própria classe; Estudante da Academia escolhe magia', async () => {
      const O = await tk('planner/origins.js'), C = await tk('planner/cross-class.js');
      const p = (subtipo, key = 'x') => ({ tipo: 'classe', subtipo, key });
      assert.isTrue(C.ownClassPower('Guerreiro', p('guerreiro')));
      assert.isTrue(C.ownClassPower('Guerreiro', p('geral', 'aumento de atributo (forca)')));
      assert.isFalse(C.ownClassPower('Guerreiro', p('mago')));
      assert.isFalse(C.ownClassPower('Guerreiro', { tipo: 'geral', subtipo: 'combate', key: 'x' }));
      assert.isTrue(O.hasOriginSpell({ origin: 'Soldado', extraOrigins: { 1: { origin: 'Estudante da Academia' } } }));
      assert.isFalse(O.hasOriginSpell({ origin: 'Futura Lenda' }));
    });

    it('Cosmopolita e Estandarte Vivo escolhem o poder na criação; Samurai recebe o Código', async () => {
      const O = await tk('planner/origins.js'), R = await tk('planner/race-choices.js'), P = await tk('planner/planner-rules.js');
      const pool = name => R.powerGroupFilter(O.ORIGIN_POWER_CHOICE[name]);
      assert.isTrue(pool('Cosmopolita')({ tipo: 'classe', subtipo: 'Guerreiro' }));
      assert.isTrue(pool('Estandarte Vivo')({ tipo: 'geral', subtipo: 'tormenta' }));
      assert.isFalse(pool('Estandarte Vivo')({ tipo: 'geral', subtipo: 'magia' }));
      assert.include(P.gainsAt('Samurai', 1).gains.map(g => g.item), 'Código do Samurai');
    });
  });

  describe('Criação: regras do equipamento inicial', function () {
    let G;
    before(async () => { G = await tk('planner/starting-gear.js'); });

    it('Guerreiro: kit, arma simples e marcial, armadura com brunea e escudo leve', () => {
      const s = G.startingSlots('Guerreiro');
      assert.deepEqual(s.map(x => x.id), ['kit0', 'kit1', 'kit2', 'simples', 'marcial', 'armadura', 'escudo']);
      assert.include(s.find(x => x.id === 'armadura').options, 'Brunea');
    });

    it('arma inicial: item mágico não aparece, e o que ficou num rascunho antigo conta como não escolhido', async () => {
      const O = await tk('planner/origin-items.js'), X = await tk('planner/creation-extras.js'), V = await tk('planner/creation-view.js');
      const arma = (name, extra = {}) => ({ uuid: `u.${name}`, name, key: name.toLowerCase(), type: 'arma', prof: 'marcial', pack: 'x.itens', price: 10, ...extra });
      const idx = { gear: [arma('Espada longa'), arma('Espada Lendária', { magic: true }), arma('Necroespada', { price: 0 }), arma('Arma Própria')] };
      const slot = G.startingSlots('Guerreiro').find(s => s.id === 'marcial');
      assert.deepEqual(O.weaponOptions(idx.gear, slot).map(g => g.name), ['Espada longa', 'Arma Própria']);
      const cr = uuid => ({ gear: { slots: { marcial: uuid } } });
      assert.equal(X.gearSlotPick(idx, cr('u.Espada longa'), slot), 'u.Espada longa');
      assert.equal(X.gearSlotPick(idx, cr('u.Espada Lendária'), slot), '');
      const entry = O.ORIGIN_ITEMS.Soldado.find(e => e.weapon);
      assert.equal(V.originItemPick(idx.gear, { items: { i0: 'u.Espada longa' } }, entry, 'i0'), 'u.Espada longa');
      assert.equal(V.originItemPick(idx.gear, { items: { i0: 'u.Espada Lendária' } }, entry, 'i0'), '');
    });

    it('nos compêndios instalados, nenhuma arma inicial é mágica', async () => {
      const { getPlannerIndex } = await tk('core/spell-index.js'), X = await tk('planner/creation-extras.js');
      const idx = await getPlannerIndex();
      for (const slot of G.startingSlots('Guerreiro').filter(s => s.kind === 'weapon')) {
        const opts = X.gearSlotOptions(idx, slot);
        assert.isAbove(opts.length, 5, `poucas opções em ${slot.id}`);
        assert.deepEqual(opts.filter(g => g.magic).map(g => g.name), [], slot.id);
      }
    });

    it('Arcanista começa sem armadura; Clérigo sem arma marcial, com brunea e escudo', () => {
      assert.deepEqual(G.startingSlots('Arcanista').map(x => x.id), ['kit0', 'kit1', 'kit2', 'simples']);
      const c = G.startingSlots('Clérigo').map(x => x.id);
      assert.notInclude(c, 'marcial');
      assert.includeMembers(c, ['armadura', 'escudo']);
      assert.notInclude(G.startingSlots('Ladino').find(x => x.id === 'armadura').options, 'Brunea');
    });

    it('Tabela 3-1: 4d6 no 1º nível, T$ 2.000 no 5º, T$ 260.000 no 20º', () => {
      assert.equal(G.startingMoney(1), '4d6');
      assert.equal(G.startingMoney(5), 2000);
      assert.equal(G.startingMoney(20), 260000);
    });

    it('nível inicial da campanha (Regras da mesa) mais os níveis da idade decidem o dinheiro', async () => {
      const X = await tk('planner/creation-extras.js');
      assert.equal(X.startLevel({ levels: 0 }, { startLevel: 1 }), 1);
      assert.equal(X.startLevel({ levels: 1 }, { startLevel: 5 }), 6);
      assert.equal(X.startLevel({ levels: 3 }, { startLevel: 20 }), 20);
      const TR = await tk('core/table-rules.js');
      assert.equal(TR.normalizeRules({ startLevel: 7 }).startLevel, 7);
      assert.equal(TR.normalizeRules({ startLevel: 99 }).startLevel, 20);
      assert.equal(TR.normalizeRules({}).startLevel, 1);
    });

    it('pontos da compra e origens por personagem aceitam o número que a mesa quiser', async () => {
      const TR = await tk('core/table-rules.js');
      for (const n of [0, 7, 25, 60]) assert.equal(TR.normalizeRules({ pointBudget: n }).pointBudget, n);
      for (const n of [1, 4, 12]) assert.equal(TR.normalizeRules({ originsCount: n }).originsCount, n);
      assert.include(TR.normalizeRules({}), { pointBudget: 10, originsCount: 1 });
      assert.include(TR.normalizeRules({ pointBudget: '', originsCount: 'x' }), { pointBudget: 10, originsCount: 1 });
      assert.include(TR.normalizeRules({ pointBudget: -3, originsCount: 0 }), { pointBudget: 0, originsCount: 1 });
    });

    it('orçamento acima do que a compra gasta não trava a criação', async () => {
      const CR = await tk('planner/creation-rules.js');
      for (let n = 0; n <= 37; n++) assert.equal(CR.spendTarget(n), n);
      assert.equal(CR.spendTarget(41), 39);
      assert.equal(CR.spendTarget(100), 42);
      const all4 = { for: 4, des: 4, con: 4, int: 4, sab: 4, car: 4 };
      assert.isTrue(CR.validatePoints(all4, 100).ok);
      assert.isFalse(CR.validatePoints({ ...all4, car: 3 }, 100).ok);
    });

    it('De onde veio: todas as fontes, Alma Livre quando está na ficha e texto livre', async () => {
      const RV = await tk('planner/retro-view.js');
      const poder = (id, name, tipo) => ({ id, name, type: 'poder', system: { tipo, subtipo: '' }, flags: {} });
      const items = [poder('a', 'Alma Livre', 'geral'), poder('b', 'Cegueira', 'complicacao')];
      const actor = { isOwner: true, items, getFlag: () => [] };
      const app = { actor, ctxData: { current: 0, history: {}, classes: [] }, rtrSrc: { a: 'item' }, rtrText: { a: 'Anel do mestre' } };
      const div = document.createElement('div');
      div.innerHTML = RV.renderRetroPage(app);
      const values = [...div.querySelectorAll('[data-action=rtrSource][data-item=a]')].map(b => b.dataset.value);
      assert.deepEqual(values, ['raca', 'origem', 'classe', 'devocao', 'distincao', 'complicacao', 'idade', 'poder', 'item', 'treino', 'via:alma livre', 'extra', 'outro']);
      assert.equal(div.querySelector('[data-rtrtext=a]').value, 'Anel do mestre');
      assert.isNull(div.querySelector('[data-rtrtext=b]'));
      assert.equal(RV.suggestedSource(items[1]), 'complicacao');
    });

    it('carrinho: soma em TC, acusa estouro e devolve a sobra em moedas', () => {
      const s = G.cartSummary([{ price: 10, qty: 1 }, { price: 0.5, qty: 3 }], 14);
      assert.equal(s.spentTC, 115);
      assert.isTrue(s.ok);
      assert.deepEqual(G.leftoverCoins(s.leftTC), { tp: 2, tc: 5 });
      assert.isFalse(G.cartSummary([{ price: 35, qty: 1 }], 14).ok);
    });

    it('os itens do kit existem no compêndio do sistema', async () => {
      for (const n of [...G.KIT_ITEMS, ...G.LIGHT_ARMORS, G.HEAVY_START, G.START_SHIELD]) assert.ok(await compendiumItem(n), n);
    });
  });

  describe('Criação: idade e Aspirante a herói pela Biblioteca de Arton', function () {
    this.timeout(60000);
    let L, app;
    const creation = { method: 'points', base: { for: 2, des: 1, con: 2, int: 0, sab: 1, car: 0 }, ageRule: 'jda', age: 'velho', origin: 'Aspirante a herói', originAttr: { 'Aspirante a herói': 'con' }, seen: { gear: true } };
    before(async () => { L = await tk('planner/library-items.js'); });
    after(async () => { await app?.close(); await cleanup(); });

    it('o bônus entra uma vez só, no item ou na base, e conta nos atributos finais', async () => {
      const cls = await compendiumItem('Guerreiro', { type: 'classe' });
      const actor = await makeActor('Aspirante velho');
      await actor.update({ 'flags.t20-toolkit.plan.creation': { ...creation, cls: cls.uuid } });
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const { applyCreation } = await tk('planner/creation-view.js');
      const orig = foundry.applications.api.DialogV2.confirm;
      foundry.applications.api.DialogV2.confirm = async () => true;
      try { await applyCreation(app); } finally { foundry.applications.api.DialogV2.confirm = orig; }
      const want = { for: -1, des: -2, con: 0, int: 2, sab: 3, car: 2 };
      const values = () => Object.fromEntries(Object.keys(want).map(a => [a, actor.system.atributos[a].value]));
      await waitFor(() => Object.keys(want).every(a => values()[a] === want[a]), { what: 'os atributos finais' }).catch(() => {});
      assert.deepEqual(values(), want);
      const hasItem = !!await L.ageItemData('jda', 'velho');
      assert.equal(actor.items.some(i => L.ageOfItem(i)?.band === 'velho'), hasItem);
      assert.equal(actor.system.atributos.int.base, hasItem ? 0 : 2);
    });

    it('ficha antiga, com a idade na base: soltar o item não soma duas vezes', async function () {
      const data = await L.ageItemData('jda', 'maduro');
      if (!data) return this.skip();
      const actor = await makeActor('Maduro antigo', { attrs: { for: -1, des: -1, con: -1, int: 1, sab: 1, car: 1 }, flags: { 't20-toolkit': { creationRules: { ageRule: 'jda', age: 'maduro' } } } });
      await addItems(actor, [data]);
      await waitFor(() => actor.system.atributos.int.base === 0, { what: 'a idade sair da base' });
      assert.deepEqual(['for', 'des', 'con', 'int', 'sab', 'car'].map(a => actor.system.atributos[a].value), [-1, -1, -1, 1, 1, 1]);
    });
  });

  describe('Criação: etapas Magias e Equipamento no assistente', function () {
    this.timeout(90000);
    let app, actor;
    const steps = () => [...app.element.querySelectorAll('[data-action=wzStep]')].map(b => b.dataset.step);
    let readCreation, draftUpdate, flushDraft;
    const cr = () => readCreation(actor);
    const draft = async (path, value) => { draftUpdate(app, { [`flags.t20-toolkit.plan.creation.${path}`]: value }); await flushDraft(actor); app.render(); };

    before(async () => {
      ({ readCreation } = await tk('planner/creation-view.js'));
      ({ draftUpdate, flushDraft } = await tk('planner/plan-draft.js'));
      actor = await makeActor('Arcanista da criação');
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const cls = await compendiumItem('Arcanista', { type: 'classe' });
      await clickAndRender(app, '[data-action=wzStep][data-step=class]');
      await clickAndRender(app, `[data-action=wzSelect][data-kind=class][data-value="${cls.uuid}"]`);
      await waitFor(() => cr().cls === cls.uuid, { what: 'a classe ser gravada' });
    });
    after(async () => { await app?.close(); await cleanup(); });

    it('Arcanista ganha a etapa Magias; a ordem é Perícias → Magias → Equipamento', () => {
      const s = steps().filter((v, i, a) => a.indexOf(v) === i);
      assert.include(s, 'spells');
      assert.isBelow(s.indexOf('skills'), s.indexOf('spells'));
      assert.isBelow(s.indexOf('spells'), s.indexOf('gear'));
    });

    it('Mago aprende 4 magias de 1º círculo; a lista só tem 1º círculo arcano ou universal', async () => {
      const path = await compendiumItem('Caminho do Arcanista: Mago');
      await draft('path', path.uuid);
      const X = await tk('planner/creation-extras.js');
      const { getSpellIndex } = await tk('core/spell-index.js');
      const idx = app.index;
      const profile = X.creationSpellProfile(idx, cr());
      assert.equal(profile.known, 4);
      const pool = X.creationSpellPool((await getSpellIndex()).spells, profile);
      assert.isAbove(pool.length, 10);
      assert.deepEqual(pool.filter(s => s.circle !== 1 || s.type === 'div'), []);
    });

    it('trocar de origem ou de classe apaga os itens e o equipamento escolhidos antes', async () => {
      const { WIZARD_ACTIONS } = await tk('planner/creation-wizard.js');
      const state = foundry.utils.deepClone(cr());
      await draft('originItems', { i0: 'Compendium.teste.Item.a' });
      await draft('gear.slots', { marcial: 'Compendium.teste.Item.b' });
      await WIZARD_ACTIONS.wzSelect.call(app, null, { dataset: { kind: 'origin:0', value: 'Acólito' } });
      await flushDraft(actor);
      assert.equal(cr().origin, 'Acólito');
      assert.isEmpty(cr().originItems ?? {}, 'os itens escolhidos na origem anterior saem');
      await WIZARD_ACTIONS.wzSelect.call(app, null, { dataset: { kind: 'class', value: state.cls } });
      await flushDraft(actor);
      assert.isNotEmpty(cr().gear?.slots ?? {}, 'clicar na classe já escolhida não apaga nada');
      await WIZARD_ACTIONS.wzSelect.call(app, null, { dataset: { kind: 'class', value: app.index.classes.find(c => c.key === 'guerreiro').uuid } });
      await flushDraft(actor);
      assert.isEmpty(cr().gear?.slots ?? {}, 'as armas e a armadura da classe anterior saem');
      // Volta o rascunho como estava, para as etapas seguintes.
      await actor.update({ 'flags.t20-toolkit.plan.==creation': state });
      app.render();
    });

    it('escolher magias na etapa grava a escolha e respeita o limite', async () => {
      await clickAndRender(app, '[data-action=wzStep][data-step=spells]');
      const buttons = await waitFor(() => { const b = [...app.element.querySelectorAll('[data-action=wzSelect][data-kind=spellPick]')]; return b.length > 5 && b; }, { what: 'a lista de magias' });
      const uuids = buttons.slice(0, 4).map(b => b.dataset.value);
      for (const u of uuids) await clickAndRender(app, `[data-action=wzSelect][data-kind=spellPick][data-value="${u}"]`);
      await waitFor(() => (cr().spells?.picks ?? []).length === 4, { what: 'as 4 magias serem gravadas' });
      const fifth = app.element.querySelector(`[data-action=wzSelect][data-kind=spellPick]:not([data-value="${uuids.join('"]):not([data-value="')}"])`);
      assert.isTrue(fifth?.disabled, 'a quinta magia ficou liberada');
    });

    it('Equipamento: escolhas de arma simples e o dinheiro de 4d6 ficam gravados', async () => {
      await clickAndRender(app, '[data-action=wzStep][data-step=gear]');
      await waitFor(() => app.element.querySelector('[data-action=wzGearOpen][data-slot=simples]'), { what: 'o cartão das armas simples' });
      await clickAndRender(app, '[data-action=wzGearOpen][data-slot=simples]');
      const chip = await waitFor(() => app.element.querySelector('[data-action=wzSelect][data-kind=gearSlot]'), { what: 'as armas simples no painel' });
      await clickAndRender(app, `[data-action=wzSelect][data-kind=gearSlot][data-value="${chip.dataset.value}"]`);
      await waitFor(() => cr().gear?.slots?.simples === chip.dataset.value, { what: 'a arma ser gravada' });
      await draft('gear.money', 14);
      await waitFor(() => app.element.querySelector('[data-action=wzSelect][data-kind=gearBuy]:not([disabled])'), { what: 'a loja liberar' });
      assert.notExists(app.element.querySelector('[data-action=wzGearOpen][data-slot=armadura]'), 'arcanista com armadura');
      assert.notExists(app.element.querySelector('[data-action=wzSelect][data-kind=gearSlot]'), 'sem vaga faltando, volta às compras');
    });

    it('Criar personagem: magias com learnedBy, kit na ficha e sobra do dinheiro', async () => {
      const X = await tk('planner/creation-extras.js');
      const mochila = app.index.gear.find(g => g.key === 'mochila');
      await draft('gear.buy', [{ u: mochila.uuid, n: 1 }]);
      await clickAndRender(app, '[data-action=wzStep][data-step=summary]');
      const { applyCreation } = await tk('planner/creation-view.js');
      const orig = foundry.applications.api.DialogV2.confirm;
      foundry.applications.api.DialogV2.confirm = async () => true;
      try { await applyCreation(app); } finally { foundry.applications.api.DialogV2.confirm = orig; }
      const spells = actor.items.filter(i => i.type === 'magia');
      assert.equal(spells.length, 4);
      assert.isTrue(spells.every(s => s.getFlag('t20-toolkit', 'learnedBy') === 'arcanista'));
      assert.isTrue(spells.every(s => s.system.resistencia.atributo === 'int'), 'a CD usa o atributo-chave da classe');
      const names = actor.items.map(i => i.name);
      assert.includeMembers(names, ['Saco de Dormir', 'Traje de viajante']);
      assert.isAtLeast(names.filter(n => n === 'Mochila').length, 2, 'a mochila do kit e a comprada');
      const spent = Math.round(mochila.price * 10);
      // Com "Nível inicial da campanha" acima do 1º, o dinheiro é o da Tabela 3-1 em vez dos T$ 14 sorteados.
      const fixed = (await tk('planner/starting-gear.js')).startingMoney(X.startLevel({}));
      const left = X.leftoverCoins((typeof fixed === 'number' ? fixed * 10 : 140) - spent);
      assert.equal(actor.system.dinheiro.tp, left.tp);
      assert.equal(actor.system.dinheiro.tc ?? 0, left.tc);
    });
  });

  describe('Níveis: habilidades que crescem com o nível', function () {
    this.timeout(60000);
    let S, R, actor;
    before(async () => {
      S = await tk('planner/scaling.js');
      R = await tk('planner/scaling-rules.js');
      actor = await makeActor('Ladino 3', { items: [classData('Ladino', 2), itemData('Ataque Furtivo', { pack: 'tormenta20.poderes' }), itemData('Fúria', { pack: 'tormenta20.poderes' }), itemData('Ataque Especial', { pack: 'tormenta20.poderes' })] });
    });
    after(cleanup);

    it('regras: valor do rótulo e escada da classe', () => {
      assert.equal(R.labelValue('Ataque furtivo +2d6'), '2d6');
      assert.equal(R.labelValue('Cura pelas mãos (2d8+2 PV)'), '2d8+2');
      assert.equal(R.labelValue('Fúria +3'), '3');
      assert.deepEqual(R.scalingStep(S.abilityLadder('Ladino', 'Ataque Furtivo'), 3), { to: '2d6', from: ['1d6'] });
      assert.isNull(R.scalingStep(S.abilityLadder('Ladino', 'Ataque Furtivo'), 2));
    });

    it('Ladino 3: Ataque Furtivo vai de 1d6 para 2d6 e o Desfazer volta', async () => {
      const entries = S.scalingFor(actor, 'Ladino', 3);
      const af = entries.find(e => e.item.name === 'Ataque Furtivo');
      assert.ok(af, 'sem mudança para o Ataque Furtivo');
      const undo = await S.applyScaling(entries);
      const item = actor.items.getName('Ataque Furtivo');
      assert.equal(item.system.rolls.find(r => r.type === 'dano').parts[0][0], '2d6');
      await S.undoScaling(actor, undo);
      assert.equal(actor.items.getName('Ataque Furtivo').system.rolls.find(r => r.type === 'dano').parts[0][0], '1d6');
    });

    it('Bárbaro 6: Fúria +2 vira +3 só no efeito da Fúria (o aprimoramento fica em +1)', async () => {
      const [entry] = S.scalingFor(actor, 'Bárbaro', 6).filter(e => e.item.name === 'Fúria');
      assert.ok(entry);
      await S.applyScaling([entry]);
      const item = actor.items.getName('Fúria');
      assert.deepEqual(item.effects.getName('Fúria').changes.map(c => c.value), ['3', '3']);
      assert.isTrue(item.effects.contents.filter(e => e.name !== 'Fúria').every(e => e.changes.every(c => c.value === '1')));
    });

    it('Guerreiro 5: Ataque Especial +4 vira +8, e o dividido +2/+2 vira +4/+4', async () => {
      const [entry] = S.scalingFor(actor, 'Guerreiro', 5).filter(e => e.item.name === 'Ataque Especial');
      await S.applyScaling([entry]);
      const item = actor.items.getName('Ataque Especial');
      assert.deepEqual(item.effects.getName('Ataque Especial - Ataque').changes.map(c => c.value), ['8']);
      assert.deepEqual(item.effects.getName('Ataque Especial - Ataque e Dano').changes.map(c => c.value), ['4', '4']);
    });
  });

  describe('Ficha: origem dos poderes', function () {
    this.timeout(30000);
    let actor, sheet;
    before(async () => {
      actor = await makeActor('Origem dos poderes', { items: [classData('Ladino', 3)] });
      await addItems(actor, [itemData('Ataque Furtivo', { pack: 'tormenta20.poderes', patch: { 'flags.t20-toolkit.plannerLevel': 2 } })]);
      await actor.update({ 'flags.t20-toolkit.history.2': { cls: 'Ladino', classLevel: 2 } });
    });
    after(async () => { await sheet?.close({ animate: false }); await cleanup(); });

    it('regra: texto e dica com nível, classe e fonte', async () => {
      const { originTag } = await tk('planner/origin-tags.js');
      assert.deepEqual(originTag({ plannerLevel: 3, via: { source: 'Diferentão' } }, { 3: { cls: 'Ladino', classLevel: 2 } }), { text: '3º · Ladino', tip: 'Ganho no 3º nível (Ladino 2), por Diferentão', level: 3 });
      assert.isNull(originTag({}, {}));
    });

    it('a ficha do sistema mostra a etiqueta "2º · Ladino" no poder', async () => {
      // O mundo pode ter outra ficha como padrão (a modular, por exemplo): este teste é o da ficha do sistema.
      await actor.setFlag('core', 'sheetClass', 'tormenta20.ActorSheetT20Character');
      sheet = actor.sheet;
      await sheet.render(true);
      const tag = await waitFor(() => sheet.element?.[0]?.querySelector?.(`li.item[data-item-id="${actor.items.getName('Ataque Furtivo').id}"] .t20tk-origin-tag`), { what: 'a etiqueta na ficha' });
      assert.equal(tag.textContent, '2º · Ladino');
    });
  });

  describe('Criação: criações próprias (raça, divindade, poder e item)', function () {
    this.timeout(60000);
    let CC, actor, app;
    const creation = {
      race: '@custom:race',
      customRace: { name: 'Povo das Marés', attrs: { des: 2, sab: 1, car: -1 }, abilities: { 0: { name: 'Respirar na Água', text: 'Respira debaixo d’água.' } }, text: 'Vivem no litoral.' },
      god: '@custom:god', customGod: { name: 'Ondina', energy: 'positiva', text: 'Proteger o mar.' },
      godPower: '@custom:power:0',
      customPowers: { 0: { kind: 'concedido:', name: 'Bênção das Ondas', text: '+2 em Atletismo para nadar.', prereq: '' }, 1: { kind: 'geral:destino', name: 'Sorte de Marinheiro', text: 'Uma vez por aventura, rola de novo um teste no mar.' } },
      customItems: { 0: { name: 'Arpão de osso', type: 'arma', price: 5, text: '1d8 perfuração.' } },
      complication: '@custom:complication', customComplication: { name: 'Medo do Mar Aberto', text: '−2 em todos os testes longe da costa.' },
      complicationPower: '@custom:power:1',
      gear: { money: 14, buy: [{ u: '@custom:item:0', n: 1 }] }
    };
    before(async () => { CC = await tk('planner/custom-creations.js'); });
    after(async () => { await app?.close(); await cleanup(); });

    it('entram no índice como se viessem do compêndio, sem mexer no índice base', async () => {
      const base = await (await tk('core/spell-index.js')).getPlannerIndex();
      const idx = CC.withCustomCreations(base, creation);
      assert.notStrictEqual(idx, base);
      assert.equal(idx.races.find(r => r.uuid === '@custom:race').atributos.des, 2);
      assert.equal(idx.powerByUuid.get('@custom:power:0').tipo, 'concedido');
      assert.equal(idx.powerByUuid.get('@custom:raceability:0').tipo, 'racial');
      assert.equal(idx.gear.find(g => g.uuid === '@custom:item:0').price, 5);
      assert.isUndefined(base.powerByUuid.get('@custom:power:0'));
      assert.strictEqual(CC.withCustomCreations(base, {}), base, 'sem criação própria, o mesmo índice');
      assert.equal(CC.godName(creation), 'Ondina');
    });

    it('acusa nome e texto que faltam', () => {
      const issues = CC.customIssues({ race: '@custom:race', customRace: {}, god: '@custom:god', customPowers: { 0: { kind: 'geral:combate', step: 'complication' } } }, new Set(['@custom:power:0']));
      assert.deepEqual(issues.map(i => i.step), ['race', 'race', 'god', 'complication']);
      assert.deepEqual(CC.customIssues({ complication: '@custom:complication', customComplication: { name: 'X' } }).map(i => i.text), ['nome e efeito da complicação própria']);
      const base = { powers: [], powerByUuid: new Map(), races: [], gear: [] };
      const comp = CC.withCustomCreations(base, { complication: '@custom:complication', customComplication: { name: 'Medo', text: 'a' } }).powerByUuid.get('@custom:complication');
      assert.equal(comp.tipo, 'complicacao');
    });

    it('criar o personagem põe a raça, a habilidade, o poder, o item e a divindade na ficha', async () => {
      actor = await makeActor('Criações próprias');
      const base = await (await tk('core/spell-index.js')).getPlannerIndex();
      const cls = base.classes.find(c => c.key === 'nobre') ?? base.classes[0];
      await actor.update({ 'flags.t20-toolkit.plan.creation': { ...creation, cls: cls.uuid, seen: { gear: true } } });
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const { applyCreation } = await tk('planner/creation-view.js');
      const orig = foundry.applications.api.DialogV2.confirm;
      foundry.applications.api.DialogV2.confirm = async () => true;
      const T = await tk('core/table-rules.js'), rules = game.settings.get('t20-toolkit', T.TABLE_RULES_SETTING);
      await T.setTableRules({ complications: true });
      try { await applyCreation(app); } finally {
        foundry.applications.api.DialogV2.confirm = orig;
        await game.settings.set('t20-toolkit', T.TABLE_RULES_SETTING, rules);
      }
      const race = actor.items.find(i => i.type === 'race');
      assert.equal(race?.name, 'Povo das Marés');
      assert.equal(actor.system.atributos.des.racial, 2);
      assert.includeMembers(actor.items.map(i => i.name), ['Respirar na Água', 'Bênção das Ondas', 'Arpão de osso']);
      assert.equal(actor.system.detalhes.divindade, 'Ondina');
      assert.include(actor.items.map(i => i.name), 'Sorte de Marinheiro', 'o poder extra da complicação, próprio');
      assert.include(actor.items.map(i => i.name), 'Medo do Mar Aberto');
    });
  });
}
