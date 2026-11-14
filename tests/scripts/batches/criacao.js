/**
 * Criação e níveis (item 8 do plano Hayd): equipamento inicial com compra pelo dinheiro inicial (JdA p. 140),
 * magias dentro do assistente, habilidades que crescem com o nível (Ataque Furtivo, Fúria, Ataque Especial)
 * e a origem dos poderes na ficha.
 */
import { tk, makeActor, cleanup, openApp, clickAndRender, waitFor, compendiumItem, itemData, classData, addItems } from '../helpers.js';

export function criacaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Criação: regras do equipamento inicial', function () {
    let G;
    before(async () => { G = await tk('planner/starting-gear.js'); });

    it('Guerreiro: kit, arma simples e marcial, armadura com brunea e escudo leve', () => {
      const s = G.startingSlots('Guerreiro');
      assert.deepEqual(s.map(x => x.id), ['kit0', 'kit1', 'kit2', 'simples', 'marcial', 'armadura', 'escudo']);
      assert.include(s.find(x => x.id === 'armadura').options, 'Brunea');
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
      const chip = await waitFor(() => app.element.querySelector('[data-action=wzGearSlot][data-slot=simples]'), { what: 'as armas simples' });
      await clickAndRender(app, `[data-action=wzGearSlot][data-slot=simples][data-value="${chip.dataset.value}"]`);
      await waitFor(() => cr().gear?.slots?.simples === chip.dataset.value, { what: 'a arma ser gravada' });
      await draft('gear.money', 14);
      await waitFor(() => app.element.querySelector('[data-action=wzSelect][data-kind=gearBuy]:not([disabled])'), { what: 'a loja liberar' });
      assert.notExists(app.element.querySelector('[data-action=wzGearSlot][data-slot=armadura]'), 'arcanista com armadura');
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
      const names = actor.items.map(i => i.name);
      assert.includeMembers(names, ['Saco de Dormir', 'Traje de viajante']);
      assert.isAtLeast(names.filter(n => n === 'Mochila').length, 2, 'a mochila do kit e a comprada');
      const spent = Math.round(mochila.price * 10);
      const left = X.leftoverCoins(140 - spent);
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
}
