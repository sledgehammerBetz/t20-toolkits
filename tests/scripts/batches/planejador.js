/**
 * Planejador: ordem da criação, escolhas da raça (Moreau da Raposa), Ofícios citados em poderes e Familiar.
 * As etapas são conferidas pela própria janela, clicando como o jogador faria.
 * Também: rolagens no menu suspenso, Kobolds e Kallyanach (AdA p. 151 e 183), Diferentão, deuses menores e Presente de Wynlla.
 */
import { tk, makeActor, cleanup, openApp, clickAndRender, waitFor, wait, compendiumItem, itemData, classData } from '../helpers.js';

const RAPOSA = 'Moreau - Herança da Raposa';

export function planejadorBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Planejador: criação do Moreau da Raposa', function () {
    this.timeout(60000);
    let app, actor, skillAbl;
    const steps = () => [...app.element.querySelectorAll('[data-action=wzStep]')].map(b => b.dataset.step);
    const chips = slot => [...app.element.querySelectorAll(`[data-action=wzChoice][data-ability="esperteza vulpina"][data-slot="${slot}"]`)];

    before(async () => {
      ({ skillAbl } = await tk('planner/creation-view.js'));
      actor = await makeActor('Moreau da Raposa');
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const race = await compendiumItem(RAPOSA, { type: 'race' });
      // A criação começa pela Classe: vai para a Raça antes de escolher.
      await clickAndRender(app, '[data-action=wzStep][data-step=race]');
      await clickAndRender(app, `[data-action=wzSelect][data-value="${race.uuid}"]`);
      await clickAndRender(app, '[data-action=wzStep][data-step=raceChoices]');
      await waitFor(() => chips(0).length, { what: 'as perícias da Esperteza Vulpina' });
    });
    after(async () => { await app?.close(); await cleanup(); });

    it('ordem: Classe → Raça → Escolhas da raça → Idade → Origem → Complicação → Divindade → Atributos → Perícias → … → Equipamento → Resumo', () => {
      const s = steps().filter((v, i, a) => a.indexOf(v) === i);
      const order = ['class', 'race', 'raceChoices', 'age', 'origin', 'complication', 'god', 'attributes', 'skills', 'spells', 'gear', 'summary'].filter(x => s.includes(x));
      assert.deepEqual(s.filter(x => order.includes(x)), order);
      assert.includeMembers(s, ['race', 'raceChoices', 'class', 'origin', 'attributes', 'skills', 'summary']);
    });

    it('Esperteza Vulpina só lista perícias de Inteligência ou Carisma', () => {
      const keys = chips(0).map(c => c.dataset.value);
      assert.isAbove(keys.length, 5);
      const wrong = keys.filter(k => !['int', 'car'].includes(skillAbl(k)));
      assert.deepEqual(wrong, [], 'perícias de outro atributo apareceram');
      assert.notInclude(keys, 'luta');
      assert.include(keys, 'dipl');
      assert.include(keys, 'conh');
    });

    it('Ofícios citados em poderes aparecem (Ofício: Escriba)', () => {
      assert.include(chips(0).map(c => c.dataset.value), 'ofx_escriba');
    });

    it('a mesma perícia não pode ser escolhida nas duas vagas', async () => {
      await clickAndRender(app, '[data-action=wzChoice][data-ability="esperteza vulpina"][data-slot="0"][data-value=conh]');
      const twin = chips(1).find(c => c.dataset.value === 'conh');
      assert.isTrue(twin.disabled, 'Conhecimento ficou liberado na segunda vaga');
      // O rascunho é gravado na ficha um pouco depois do clique.
      const picks = await waitFor(() => actor.getFlag('t20-toolkit', 'plan.creation.raceChoices')?.['esperteza vulpina'], { what: 'a escolha ser gravada' });
      assert.equal(picks?.[0]?.value, 'conh');
    });

    it('repetição gravada por fora aparece como problema', async () => {
      const { raceAbilityChoices, raceChoiceProblems } = await tk('planner/race-choices.js');
      const choices = raceAbilityChoices(['Esperteza Vulpina']);
      const same = { 'esperteza vulpina': { 0: { value: 'conh' }, 1: { value: 'conh' } } };
      const diff = { 'esperteza vulpina': { 0: { value: 'conh' }, 1: { value: 'dipl' } } };
      assert.include(raceChoiceProblems(choices, same), 'Esperteza Vulpina: escolhas repetidas');
      assert.deepEqual(raceChoiceProblems(choices, diff), []);
    });
  });

  describe('Planejador: Familiar do Arcanista', function () {
    this.timeout(30000);
    let PC, idx;

    before(async () => {
      PC = await tk('planner/power-choices.js');
      const { fold } = await tk('core/t20.js');
      const powers = [];
      for (const p of game.packs.filter(p => p.documentName === 'Item')) {
        for (const e of p.index) if (e.type === 'poder') powers.push({ uuid: e.uuid, name: e.name, key: fold(e.name), packLabel: p.title });
      }
      idx = { powers, powerByUuid: new Map(powers.map(p => [p.uuid, p])) };
    });

    it('o poder Familiar pede qual animal', () => {
      const spec = PC.powerChoice({ name: 'Familiar' });
      assert.equal(spec?.kind, 'variant');
    });

    it('a escolha lista os dez familiares básicos', () => {
      const labels = PC.powerChoiceOptions(PC.powerChoice({ name: 'Familiar' }), idx).map(o => o.label);
      assert.includeMembers(labels, ['Borboleta', 'Cobra', 'Coruja', 'Corvo', 'Falcão', 'Gato', 'Lagarto', 'Morcego', 'Rato', 'Sapo']);
    });

    it('os itens de cada familiar saem da lista de poderes quando o Familiar está nela', () => {
      const gato = idx.powers.find(p => p.key === 'familiar gato');
      const familiar = idx.powers.find(p => p.key === 'familiar');
      assert.isTrue(PC.isChoiceVariant(gato, [familiar, gato]));
      assert.isFalse(PC.isChoiceVariant(familiar, [familiar, gato]));
    });
  });
  describe('Planejador: Kobolds na criação (AdA p. 183)', function () {
    this.timeout(60000);
    let app, actor;
    const tile = name => [...app.element.querySelectorAll('[data-action=wzPool][data-pool=talentos]:not([data-add])')].find(b => b.querySelector('b')?.textContent.startsWith(name));

    before(async () => {
      actor = await makeActor('Kobolds');
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const race = await compendiumItem('Kobolds', { type: 'race' });
      // A criação começa pela Classe: vai para a Raça antes de escolher.
      await clickAndRender(app, '[data-action=wzStep][data-step=race]');
      await clickAndRender(app, `[data-action=wzSelect][data-value="${race.uuid}"]`);
      await clickAndRender(app, '[data-action=wzStep][data-step=raceChoices]');
      await waitFor(() => tile('Organizadinhos'), { what: 'os Talentos do Bando' });
    });
    after(async () => { await app?.close(); await cleanup(); });

    it('Os do Fundo pede Organizadinhos e Tática de Enxame pede Amontoados', async () => {
      assert.isTrue(tile('Os do Fundo').disabled, 'Os do Fundo liberado sem Organizadinhos');
      assert.isTrue(tile('Tática de Enxame').disabled, 'Tática de Enxame liberada sem Amontoados');
      await clickAndRender(app, `[data-action=wzPool][data-value="${tile('Organizadinhos').dataset.value}"]`);
      await waitFor(() => !tile('Os do Fundo').disabled, { what: 'Os do Fundo ser liberado' });
    });

    it('Armadilha Terrível pode ser escolhida duas vezes, cada uma com a sua magia', async () => {
      await clickAndRender(app, `[data-action=wzPool][data-value="${tile('Organizadinhos').dataset.value}"]`); // tira
      const trap = tile('Armadilha Terrível');
      await clickAndRender(app, `[data-action=wzPool][data-value="${trap.dataset.value}"]:not([data-add])`);
      await clickAndRender(app, `[data-action=wzPool][data-value="${trap.dataset.value}"][data-add]`);
      const pool = await waitFor(() => { const l = actor.getFlag('t20-toolkit', 'plan.creation.racePool')?.talentos; return l?.length === 2 && l; }, { what: 'as duas cópias gravadas' });
      assert.equal(pool[0], pool[1]);
      const boxes = [...app.element.querySelectorAll('.t20tk-wz-box header b')].map(b => b.textContent);
      assert.include(boxes, 'Armadilha Terrível (2ª)');
    });
  });

  describe('Planejador: atributo mínimo dos poderes na compra de pontos', function () {
    this.timeout(30000);
    let CR, CV, PR, TR;
    const forte = { uuid: 'Teste.forte', name: 'Golpe Forte', key: 'golpe forte', tipo: 'geral', subtipo: 'combate', description: '<p><b>Pré-requisitos:</b> For 2, treinado em Luta.</p>' };
    const sabio = { uuid: 'Teste.sabio', name: 'Olhar Sábio', key: 'olhar sabio', tipo: 'geral', subtipo: 'destino', description: '<p><b>Pré-requisito:</b> Sab 1 ou Int 1.</p>' };
    const idx = { powers: [forte, sabio], powerByUuid: new Map([forte, sabio].map(p => [p.uuid, p])), races: [], classes: [] };
    before(async () => {
      CR = await tk('planner/creation-rules.js');
      CV = await tk('planner/creation-view.js');
      PR = await tk('planner/planner-rules.js');
      TR = await tk('core/table-rules.js');
    });

    it('lê só os atributos sozinhos do pré-requisito ("ou" fica com o jogador)', () => {
      assert.deepEqual(CR.attributeRequirements('For 2, treinado em Luta'), [{ attr: 'for', min: 2 }]);
      assert.deepEqual(CR.attributeRequirements('Sab 1 ou Int 1'), []);
      assert.deepEqual(CR.attributeRequirements('Des 1 e Int 1'), [{ attr: 'des', min: 1 }, { attr: 'int', min: 1 }]);
    });

    it('o piso desconta os bônus e guarda o maior mínimo', () => {
      const f = CR.attributeFloors([{ attr: 'for', min: 1, power: 'A' }, { attr: 'for', min: 2, power: 'B' }], { for: 1 });
      assert.deepEqual(f.for, { min: 2, base: 1, powers: ['B'] });
    });

    it('sobe a base até o piso sem mexer no resto; acima de +4 é impossível', () => {
      const r = CR.applyFloors({ for: 0, des: 3 }, { for: { min: 2, base: 2, powers: [] }, des: { min: 1, base: 1, powers: [] } });
      assert.equal(r.base.for, 2);
      assert.equal(r.base.des, 3);
      assert.deepEqual(r.raised, ['for']);
      assert.deepEqual(CR.applyFloors({}, { int: { min: 5, base: 5, powers: [] } }).impossible, ['int']);
    });

    it('com o poder escolhido a compra gasta os pontos; sem ele volta o valor gravado', () => {
      const cr = { method: 'points', base: { for: 0, des: 3, con: 2, int: 2, sab: 1, car: 1 }, complicationPower: forte.uuid };
      const floors = CV.powerFloors(idx, cr);
      assert.equal(floors.for.base, 2);
      const base = CV.baseAttributes(cr, undefined, floors);
      assert.equal(base.for, 2);
      assert.equal(CR.validatePoints(base).left, -2, 'For 2 custa 2 pontos a mais');
      assert.equal(CV.baseAttributes({ ...cr, complicationPower: null }, undefined, CV.powerFloors(idx, { ...cr, complicationPower: null })).for, 0);
    });

    it('a tela mostra o mínimo, trava o ▼ no piso e avisa que estourou', () => {
      const cr = { method: 'points', base: { for: 0, des: 3, con: 2, int: 2, sab: 1, car: 1 }, complicationPower: forte.uuid };
      const div = document.createElement('div');
      div.innerHTML = CV.renderAttributes(cr, TR.getTableRules(), null, { attrs: {} }, {}, { floors: CV.powerFloors(idx, cr) });
      if (!div.querySelector('[data-action=attrStep][data-attr=for]')) return; // mesa sem compra de pontos
      assert.isTrue(div.querySelector('[data-action=attrStep][data-attr=for][data-delta="-1"]').disabled);
      assert.include(div.textContent, 'Golpe Forte pede For 2');
      assert.include(div.querySelector('.t20tk-bz-warn')?.textContent ?? '', 'baixe outro atributo');
    });

    it('poder novo com atributo baixo não fica bloqueado se a compra ainda chega lá', () => {
      const ctx = { attributes: { for: 0 }, attributeMax: { for: 4 }, classLevels: {}, totalLevel: 1, powers: new Set(), skills: new Set(['luta']), knownPowerNames: new Set() };
      assert.equal(PR.evaluatePrerequisites('For 2, treinado em Luta', ctx).status, 'ok');
      assert.equal(PR.evaluatePrerequisites('For 5', ctx).status, 'missing');
      assert.equal(PR.evaluatePrerequisites('For 2', { ...ctx, attributeMax: null }).status, 'missing');
    });

    it('"For 1 ou Des 1": o jogador escolhe e a compra sobe o escolhido', () => {
      assert.deepEqual(CR.attributeChoices('Sab 1 ou Int 1, treinado em Luta'), [{ i: 0, text: 'Sab 1 ou Int 1', alts: [{ attr: 'sab', min: 1 }, { attr: 'int', min: 1 }] }]);
      assert.deepEqual(CR.attributeChoices('For 1 ou treinado em Luta'), [], 'alternativa que não é atributo fica de fora');
      const cr = { method: 'points', base: {}, complicationPower: sabio.uuid };
      const [ch] = CV.powerFloorChoices(idx, cr);
      assert.equal(ch.pick, '');
      assert.notProperty(CV.powerFloors(idx, cr), 'int');
      const floors = CV.powerFloors(idx, { ...cr, orAttr: { [ch.id]: 'int' } });
      assert.equal(floors.int.min, 1);
      assert.deepEqual(floors.int.powers, ['Olhar Sábio']);
    });

    it('bônus que já entra antes da distribuição diz quantos pontos economiza', () => {
      assert.include(CV.floorBonusNote({ min: 3, base: 2 }), 'economiza 2 pontos'); // +3 custaria 4, +2 custa 2
      assert.include(CV.floorBonusNote({ min: 1, base: -1 }), 'sem gastar ponto');
      assert.equal(CV.floorBonusNote({ min: 2, base: 2 }), '');
    });

    it('rolagem: o menor resultado que cumpre vai para o atributo pedido', () => {
      const values = [3, 2, 1, 1, 0, -1];
      const next = CR.placeRollsForFloors(values, { for: 2, des: 0, con: 1, int: 3, sab: 4, car: 5 }, { int: { base: 2 } });
      assert.equal(values[next.int], 2, 'pega o +2, não gasta o +3');
      assert.equal(new Set(Object.values(next)).size, 6, 'cada resultado uma vez');
      assert.equal(next.des, 0, 'quem não foi mexido continua igual');
    });
  });

  describe('Planejador: o mesmo poder em dois níveis', function () {
    this.timeout(30000);
    let LV;
    const poder = (uuid, name, description = '') => ({ uuid, name, key: name.toLowerCase(), tipo: 'geral', description });
    const powers = [poder('a', 'Esquiva'), poder('b', 'Vitalidade'), poder('r', 'Truque', '<p>Você pode escolher este poder outras vezes.</p>'),
      poder('f', 'Foco em Arma'), poder('aum', 'Aumento de Atributo (Força)')];
    const fake = (plan, { owned = [], levels = [2, 3, 4] } = {}) => ({
      actor: { items: [], getFlag: () => null }, ownsPower: n => owned.includes(n),
      index: { powers, powerByUuid: new Map(powers.map(p => [p.uuid, p])) },
      ctxData: { current: 1, plan, timeline: [{ level: 1, done: true, cls: 'Guerreiro', classLevel: 1 }, ...levels.map(level => ({ level, done: false, cls: 'Guerreiro', classLevel: level }))] },
    });
    const slotOf = async n => (await tk('planner/planner-rules.js')).gainsAt('Guerreiro', n).gains.find(g => g.kind === 'power').id;
    let s2, s3;
    before(async () => { LV = await tk('planner/level-view.js'); s2 = await slotOf(2); s3 = await slotOf(3); });
    const pick = (a, b) => ({ 2: { cls: 'Guerreiro', picks: { [s2]: a } }, 3: { cls: 'Guerreiro', picks: { [s3]: b } } });

    it('a repetida é a do nível mais alto, e a lista de poderes diz em que nível ele já está', () => {
      const app = fake(pick('a', 'a'));
      assert.deepEqual(LV.repeatedPicks(app, 2), []);
      assert.deepEqual(LV.repeatedPicks(app, 3).map(x => [x.p.name, x.where]), [['Esquiva', 'no 2º nível do plano']]);
      assert.equal(LV.plannedAt(app, powers[0], 4, 'power-0'), 2);
      assert.equal(LV.plannedAt(fake(pick('a', 'b')), powers[0], 2, s2), 0, 'a própria vaga não conta');
    });

    it('poder que já está na ficha também trava; os que podem repetir, não', () => {
      assert.equal(LV.repeatedPicks(fake(pick('a', 'b'), { owned: ['Esquiva'] }), 2)[0]?.where, 'na ficha');
      for (const u of ['r', 'f', 'aum']) assert.deepEqual(LV.repeatedPicks(fake(pick(u, u), { owned: powers.map(p => p.name) }), 3), [], u);
    });

    it('escolha guardada numa vaga que não existe mais não trava', () => {
      const app = fake({ 2: { cls: 'Guerreiro', picks: { 'power-99': 'a' } }, 3: { cls: 'Guerreiro', picks: { [s3]: 'a' } } });
      assert.deepEqual(LV.repeatedPicks(app, 3), []);
    });
  });

  describe('Planejador: vagas do plano, retreino e escolha interna', function () {
    this.timeout(90000);
    after(cleanup);

    it('trocar a classe de um nível do meio leva a escolha para a vaga nova do nível seguinte', async () => {
      const { fitPicks } = await tk('planner/planner-rules.js');
      const gains = [{ id: 'ability-0', kind: 'ability' }, { id: 'power-1', kind: 'power' }];
      assert.deepEqual(fitPicks({ cls: 'X', picks: { 'power-0': 'a' }, sub: { 'power-0': 'Arco' } }, gains), { cls: 'X', picks: { 'power-1': 'a' }, sub: { 'power-1': 'Arco' } });
      assert.deepEqual(fitPicks({ picks: { 'power-0': 'a', 'power-1': 'b' } }, gains).picks, { 'power-1': 'b' }, 'vaga ocupada: a escolha sem lugar sai');
      assert.deepEqual(fitPicks({ picks: { 'power-0': 'a', 'power-1': null } }, gains).picks, { 'power-1': null }, 'vaga esvaziada pelo jogador fica vazia');
      const same = { picks: { 'power-1': 'b', 'via-cavaleiro': 'c' } };
      assert.strictEqual(fitPicks(same, gains), same);
    });

    it('níveis de classe na época do nível, pelo histórico', async () => {
      const { classesAtLevel } = await tk('planner/retrain-view.js');
      const h = { 1: { cls: 'Guerreiro' }, 2: { cls: 'Guerreiro' }, 3: { cls: 'Ladino' } };
      assert.deepEqual(classesAtLevel(h, 2), { guerreiro: 2 });
      assert.deepEqual(classesAtLevel(h, 3), { guerreiro: 2, ladino: 1 });
      assert.isNull(classesAtLevel({ 2: { cls: 'Guerreiro' } }, 2), 'falta registro: vale a ficha de hoje');
    });

    it('retreino: o familiar antigo sai junto, e o poder novo leva a escolha', async () => {
      const gato = await compendiumItem('Familiar Gato'), arma = await compendiumItem('Foco em Arma');
      const actor = await makeActor('Arcanista do retreino', { items: [classData('Arcanista', 2), itemData('Caminho do Arcanista: Bruxo'),
        itemData('Familiar', { patch: { 'flags.t20-toolkit.plannerLevel': 2 } }), itemData('Familiar Gato', { patch: { 'flags.t20-toolkit.plannerLevel': 2 } })] });
      const app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const familiar = actor.items.find(i => i.name === 'Familiar'), idx = app.index;
      const uuidOf = n => idx.powers.find(p => p.key === n).uuid;
      await familiar.setFlag('t20-toolkit', 'choice', uuidOf('familiar gato'));
      assert.isOk(gato && arma);
      const rules = await tk('core/table-rules.js'), saved = rules.getTableRules().retrain;
      await game.settings.set('t20-toolkit', 'tableRules', { ...rules.getTableRules(), retrain: 'free' });
      const orig = foundry.applications.api.DialogV2.confirm;
      let asked = '';
      foundry.applications.api.DialogV2.confirm = async o => { asked = o.content; return { choice: 'Arco Longo' }; };
      try {
        const { RETRAIN_ACTIONS } = await tk('planner/retrain-view.js');
        app.selected = 2;
        await app.render();
        await RETRAIN_ACTIONS.rtPick.call(app, null, { dataset: { gain: familiar.id, value: uuidOf('foco em arma') } });
        assert.include(asked, '<select name="choice">');
        const names = actor.items.map(i => i.name);
        assert.notInclude(names, 'Familiar');
        assert.notInclude(names, 'Familiar Gato', 'a variante sai com o poder');
        assert.equal(actor.items.find(i => i.name === 'Foco em Arma')?.getFlag('t20-toolkit', 'choice'), 'Arco Longo');
      } finally {
        foundry.applications.api.DialogV2.confirm = orig;
        await game.settings.set('t20-toolkit', 'tableRules', { ...rules.getTableRules(), retrain: saved });
        await app.close();
      }
    });

    it('criação: clicar na raça já escolhida não apaga as escolhas dela', async () => {
      const actor = await makeActor('Criação que não apaga');
      const app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      const { readCreation } = await tk('planner/creation-view.js');
      const race = app.index.races.find(r => r.key === 'humano');
      const { WIZARD_ACTIONS } = await tk('planner/creation-wizard.js');
      const select = () => WIZARD_ACTIONS.wzSelect.call(app, null, { dataset: { kind: 'race', value: race.uuid } });
      await select();
      const { draftUpdate, flushDraft } = await tk('planner/plan-draft.js');
      draftUpdate(app, { 'flags.t20-toolkit.plan.creation.raceChoices.versatil.0.value': 'atua' });
      await flushDraft(actor);
      await select();
      await flushDraft(actor);
      assert.equal(readCreation(actor).raceChoices?.versatil?.[0]?.value, 'atua');
      await app.close();
    });

    it('clique duplo em "Adicionar à ficha" (Ganhos extras) cria o poder uma vez', async () => {
      const actor = await makeActor('Ganho extra em dobro', { items: [classData('Guerreiro', 1)] });
      const app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      app.page = 'extra';
      app.extra = { type: 'geral', value: app.index.powers.find(p => p.key === 'vitalidade').uuid, sub: '', reason: '' };
      await app.render();
      const add = await waitFor(() => app.element.querySelector('[data-action="addExtra"]:not([disabled])'), { what: 'o botão Adicionar à ficha' });
      add.click();
      add.click();
      await waitFor(() => (actor.getFlag('t20-toolkit', 'extraGains') ?? []).length, { what: 'o ganho registrado' });
      await wait(600);
      assert.lengthOf(actor.items.filter(i => i.name === 'Vitalidade'), 1);
      assert.lengthOf(actor.getFlag('t20-toolkit', 'extraGains'), 1);
      await app.close();
    });
  });

  describe('Planejador: pré-requisito cumprido em nível anterior', function () {
    this.timeout(30000);
    let PR, LV;
    const ctx = { attributes: { for: 0 }, classLevels: {}, totalLevel: 3, powers: new Set(), skills: new Set(), knownPowerNames: new Set(['ataque poderoso']) };
    const app = { ctxData: { timeline: [{ level: 1, done: true }, { level: 2, done: false }, { level: 3, done: false }] } };
    const p = text => ({ tipo: 'geral', subtipo: 'combate', description: `<p>Pré-requisito: ${text}.</p>` });
    before(async () => { PR = await tk('planner/planner-rules.js'); LV = await tk('planner/level-view.js'); });

    it('separa o que se resolve antes (poder, perícia, atributo) do que não (nível, raça, magia)', () => {
      assert.equal(PR.partKind('Ataque Poderoso'), 'power');
      assert.equal(PR.partKind('treinado em Luta'), 'skill');
      assert.equal(PR.partKind('For 2'), 'attr');
      assert.equal(PR.partKind('6º nível de Guerreiro'), 'level');
      assert.equal(PR.partKind('Raça: Anão'), 'race');
      assert.equal(PR.partKind('6º nível de Guerreiro ou For 2'), 'attr');
    });

    it('pode escolher se há nível livre antes para cumprir; atributo conta um Aumento por ponto', () => {
      assert.equal(LV.prereqBlock(app, p('Ataque Poderoso'), ctx, 3), '');
      assert.include(LV.prereqBlock(app, p('Ataque Poderoso'), ctx, 2), 'não há nível anterior');
      assert.include(LV.prereqBlock(app, p('For 2'), ctx, 3), 'precisa de 2 escolha(s)');
      assert.include(LV.prereqBlock(app, p('6º nível de Guerreiro'), { ...ctx, classLevels: { guerreiro: 2 } }, 3), 'pede 6º nível de Guerreiro');
    });
  });

  describe('Ficha: poderes repetidos', function () {
    let D;
    const texto = 'Voc&ecirc; pode escolher este poder v&aacute;rias vezes, mas apenas uma vez por patamar para um mesmo atributo.';
    const poder = (name, t = 0, { value = '', choice } = {}) => ({ type: 'poder', name, _stats: { createdTime: t }, system: { description: { value } }, flags: choice ? { 't20-toolkit': { choice } } : {} });
    const classe = (name, niveis) => ({ type: 'classe', name, system: { niveis } });
    const aumentos = n => Array.from({ length: n }, (_, i) => poder('Aumento de Atributo (Força)', i + 1, { value: texto }));
    before(async () => { D = await tk('planner/duplicates.js'); });

    it('Aumento de Atributo no mesmo atributo: um por patamar não é cópia', () => {
      assert.equal(D.duplicateCount([classe('Arcanista', 4), ...aumentos(1)]), 0);
      assert.equal(D.duplicateCount([classe('Arcanista', 5), ...aumentos(2)]), 0);
      assert.equal(D.duplicateCount([classe('Arcanista', 20), ...aumentos(4)]), 0);
      assert.equal(D.duplicateCount([classe('Arcanista', 4), poder('Aumento de Atributo (Força)'), poder('Aumento de Atributo (Destreza)')]), 0);
      assert.equal(D.duplicateCount(aumentos(3)), 0, 'sem classe não dá para saber');
      const [g] = D.findDuplicates([classe('Arcanista', 5), ...aumentos(3)]);
      assert.deepEqual([g.kept, g.extra.map(i => i._stats.createdTime)], [2, [3]], 'passou do limite: sai só o mais novo');
    });

    it('poder que se repete só é cópia com a mesma escolha gravada; os outros continuam contando', () => {
      const value = 'Voc&ecirc; pode escolher este poder quantas vezes quiser.';
      assert.equal(D.duplicateCount([poder('Conhecimento Mágico', 1, { value }), poder('Conhecimento Mágico', 2, { value })]), 0);
      assert.equal(D.duplicateCount([poder('Foco em Arma', 1, { value, choice: 'a' }), poder('Foco em Arma', 2, { value, choice: 'b' })]), 0);
      assert.equal(D.duplicateCount([poder('Foco em Arma', 1, { value, choice: 'a' }), poder('Foco em Arma', 2, { value, choice: 'a' })]), 1);
      assert.equal(D.duplicateCount([poder('Ataque Poderoso', 1), poder('Ataque Poderoso', 2)]), 1);
      assert.equal(D.duplicateCount([classe('Arcanista', 5), classe('Arcanista', 5)]), 1);
    });
  });

  describe('Planejador: leitura dos pré-requisitos', function () {
    this.timeout(30000);
    let PR, P;
    before(async () => { PR = await tk('planner/planner-rules.js'); P = await tk('core/prerequisites.js'); });
    const known = new Set(['bater e correr', 'ambidestria (cacador)', 'ambidestria (guerreiro)', 'caminho do arcanista: mago', 'caminho do arcanista: bruxo', 'estilo desarmado', 'briga',
      'foco em arma', 'carapaca', 'brado: assombroso', 'estou bem, pessoal!', 'dobra elemental: ar', 'dobra elemental: fogo', 'externo: conhecimento', 'garras']);
    const ctx = (o = {}) => ({ attributes: {}, classLevels: {}, totalLevel: 5, powers: new Set(), skills: new Set(['luta', 'vontade', 'oficio alquimista']), knownPowerNames: known, maxCircle: 0, casters: [], owned: [], race: 'Hynne', god: '', ...o });
    const status = (text, o) => PR.evaluatePrerequisites(text, ctx(o)).status;
    const texts = text => P.splitPrerequisites(text, n => known.has(n.toLowerCase())).map(x => x.text);

    it('acha o texto em qualquer grafia, sem link do Foundry nem o parágrafo seguinte', () => {
      assert.equal(P.prerequisiteText('<p>Texto. <strong>Pré-requisitos</strong>: Des 1, Esquiva</p><p>Outra coisa.</p>'), 'Des 1, Esquiva');
      assert.equal(P.prerequisiteText('<p>Pré-requisito: @UUID[Compendium.a.b.Item.c]{Golpe}, 5º nível de guerreiro.</p>'), 'Golpe, 5º nível de guerreiro');
      assert.equal(P.prerequisiteText('<p>Requisitos: treinado em Luta.</p>'), 'treinado em Luta');
      assert.equal(P.prerequisiteText('<p>Pré-requisito: Golpe (veja p. 270), gastar T$ 100.000. Fim.</p>'), 'Golpe (veja p. 270), gastar T$ 100.000');
      assert.equal(P.prerequisiteText('<p>Escolha um poder cujos pré-requisitos cumpra.</p>'), '');
      assert.equal(P.withoutPrerequisites('Você ataca. Pré-requisitos : For 2.'), 'Você ataca.');
    });

    it('separa as partes: listas de perícia, nomes com "e" ou vírgula, parênteses', () => {
      assert.deepEqual(texts('treinado em Atletismo, Conhecimento e Vontade'), ['treinado em Atletismo', 'treinado em Conhecimento', 'treinado em Vontade']);
      assert.deepEqual(texts('Bater e Correr, 5º nível de guerreiro'), ['Bater e Correr', '5º nível de guerreiro']);
      assert.deepEqual(texts('Estou Bem, Pessoal!, Des 1'), ['Estou Bem, Pessoal!', 'Des 1']);
      assert.deepEqual(texts('Foco em Arma (adaga, clava ou lança), Luta Suja'), ['Foco em Arma (adaga, clava ou lança)', 'Luta Suja']);
      assert.deepEqual(texts('10º nível de samurai, arma ancestral profana ou sagrada'), ['10º nível de samurai', 'arma ancestral profana ou sagrada']);
      assert.deepEqual(texts('eiradaan, qareen ou sílfide'), ['eiradaan, qareen ou sílfide']);
    });

    it('perícia não treinada é "não cumpre"; com perícia por escolher é "conferir"', () => {
      assert.equal(status('treinado em Luta e Vontade'), 'ok');
      assert.equal(status('treinado em Luta e Cura'), 'missing');
      assert.equal(status('treinado em Cura ou Luta'), 'ok');
      assert.equal(status('treinado em Cura', { skillsPending: true }), 'review');
      assert.equal(status('treinado em Ofício (alquimia)'), 'ok');
      assert.equal(status('treinado na perícia escolhida'), 'review');
    });

    it('acha o poder com a classe ou o caminho no nome', () => {
      assert.equal(status('Ambidestria'), 'missing');
      assert.equal(status('Ambidestria', { powers: new Set(['ambidestria (guerreiro)']) }), 'ok');
      assert.equal(status('Bruxo ou Mago', { powers: new Set(['caminho do arcanista: mago']) }), 'ok');
      assert.equal(status('Estilo Desarmado (ou Briga)', { powers: new Set(['briga']) }), 'ok');
      assert.equal(status('Foco em Arma (espada longa)'), 'missing');
      assert.equal(status('Foco em Arma (espada longa)', { powers: new Set(['foco em arma']) }), 'review', 'qual arma o jogador confere');
      assert.equal(status('dobra de ar ou de fogo', { powers: new Set(['dobra elemental: fogo']) }), 'ok');
      assert.equal(status('garras'), 'review', 'minúscula não é nome de poder');
    });

    it('devoção, raça, conjuração, atributo e proficiência', () => {
      assert.equal(status('devoto de Marah', { god: 'Marah' }), 'ok');
      assert.equal(status('devoto de um deus maior', { god: 'Nimb' }), 'ok');
      assert.equal(status('devoto de Marah'), 'missing');
      assert.equal(status('devoto de Marah', { god: undefined }), 'review', 'criação sem deus escolhido');
      assert.equal(status('não ser devoto de Megalokk, Sszzaas ou Tenebra', { god: 'Marah' }), 'ok');
      assert.equal(status('não ser devoto de Megalokk, Sszzaas ou Tenebra', { god: 'Tenebra' }), 'missing');
      assert.equal(status('hynne'), 'ok');
      assert.equal(status('medusa'), 'missing');
      const mago = { maxCircle: 2, casters: [{ tradition: 'arc', maxCircle: 2 }] };
      assert.equal(status('lançar magias arcanas de 2º círculo', mago), 'ok');
      assert.equal(status('lançar magias divinas de 2º círculo', mago), 'missing');
      assert.equal(status('Força 4', { attributes: { for: 4 } }), 'ok');
      assert.equal(status('Car –1 ou menor', { attributes: { car: 1 } }), 'missing');
      assert.equal(status('proficiência com escudos', { proficiencies: new Set(['esc']) }), 'ok');
      assert.equal(status('proficiência com escudos'), 'review', 'a ficha pode não ter a proficiência marcada');
    });

    it('conta os poderes de uma distinção, da Tormenta e de uma família', () => {
      const owned = [{ key: 'carapaca', tipo: 'geral', subtipo: 'Tormenta' }, { key: 'brado: assombroso', tipo: 'classe', subtipo: 'barbaro' }, { key: 'a', tipo: 'distincao', subtipo: 'Bufão' }];
      assert.equal(status('um poder da Tormenta', { owned }), 'ok');
      const two = PR.evaluatePrerequisites('três outros poderes da Tormenta', ctx({ owned }));
      assert.equal(two.status, 'missing');
      assert.equal(PR.missingParts(two).steps, 2);
      assert.equal(status('outro poder de brado', { owned }), 'ok');
      const power = { key: 'z', name: 'Z', tipo: 'distincao', subtipo: 'bufão', description: '<p>Pré-requisito: dois outros poderes da distinção.</p>' };
      assert.equal(PR.evaluatePower(power, ctx({ owned })).status, 'missing');
      assert.equal(PR.evaluatePower(power, ctx({ owned: [...owned, { key: 'b', tipo: 'distincao', subtipo: 'Bufão' }] })).status, 'ok');
    });

    it('poder de um deus só pede a devoção que está no nome', () => {
      const p = { key: 'autoridade eclesiastica (marah)', name: 'Autoridade Eclesiástica (Marah)', tipo: 'classe', subtipo: 'clerigo/frade', description: '' };
      assert.equal(PR.evaluatePower(p, ctx({ god: 'Marah' })).status, 'ok');
      assert.equal(PR.evaluatePower(p, ctx({ god: 'Nimb' })).status, 'missing');
    });
  });

  describe('Ficha: aviso de pré-requisito perdido', function () {
    this.timeout(30000);
    let actor, PW;
    before(async () => { PW = await tk('planner/prereq-watch.js'); });
    after(async () => { await cleanup(); });

    it('compara antes e depois: só avisa o que passou a faltar', () => {
      const before = new Map([['a', { name: 'A', parts: [] }]]);
      const after = new Map([['a', { name: 'A', parts: [] }], ['b', { name: 'B', parts: ['For 2'] }]]);
      assert.deepEqual(PW.newlyUnmet(before, after).map(x => x.name), ['B']);
    });

    it('os nomes do índice básico são os mesmos do Planejador (sem baixar os compêndios)', async () => {
      const S = await tk('core/spell-index.js');
      const names = new Set(S.powerNames().map(p => p.key));
      const missing = (await S.getPlannerIndex()).powers.filter(p => !names.has(p.key)).map(p => p.name);
      assert.deepEqual(missing, []);
    });

    it('baixar a Força abaixo do pedido posta o aviso no chat', async () => {
      actor = await makeActor('Pré-requisito perdido', { attrs: { for: 3 } });
      await actor.createEmbeddedDocuments('Item', [{ name: 'Golpe de Teste', type: 'poder', system: { tipo: 'geral', subtipo: 'combate', description: { value: '<p><b>Pré-requisito:</b> For 2.</p>' } } }]);
      const index = await (await tk('core/spell-index.js')).getPlannerIndex();
      assert.equal(PW.unmetPowers(actor, index).size, 0);
      const since = Date.now();
      await actor.update({ 'system.atributos.for.base': 0 });
      const msg = await waitFor(() => game.messages.contents.find(m => m.timestamp >= since && m.content.includes('Pré-requisito perdido') && m.content.includes('Golpe de Teste')), { what: 'o aviso no chat' });
      assert.include(msg.content, 'For 2');
      await msg.delete();
    });
  });

  describe('Planejador: opções da criação', function () {
    this.timeout(30000);
    let CV, RC, G, MG, O;
    before(async () => {
      CV = await tk('planner/creation-view.js');
      RC = await tk('planner/race-choices.js');
      G = await tk('core/gods.js');
      MG = await tk('core/minor-gods.js');
      O = await tk('planner/origins.js');
    });

    it('rolagens 4d6, 3d6 e Nimb ficam num botão "Rolagem" com menu suspenso', () => {
      const html = CV.methodPicker(['points', 'roll', 'classic', 'nimb'], 'classic', {});
      const div = document.createElement('div'); div.innerHTML = html;
      assert.deepEqual([...div.querySelectorAll('input[name=method]')].map(i => i.nextElementSibling.textContent), ['Pontos', 'Rolagem']);
      assert.deepEqual([...div.querySelectorAll('select option')].map(o => o.value), ['roll', 'classic', 'nimb']);
      assert.equal(div.querySelector('select').value, 'classic');
      // com uma rolagem só, não há menu
      div.innerHTML = CV.methodPicker(['points', 'roll'], 'roll', {});
      assert.isNull(div.querySelector('select'));
    });

    it('Diferentão: só poder de outra classe', () => {
      const [c] = RC.raceAbilityChoices(['Diferentão']);
      assert.equal(c.slots[0].via, 'diferentao');
    });

    it('Prática Arcana repetida pede magias diferentes', () => {
      const ch = RC.raceAbilityChoices(['Prática Arcana', 'Prática Arcana']);
      assert.deepEqual(ch.map(c => c.key), ['pratica arcana', 'pratica arcana~2']);
      const same = { 'pratica arcana': { 0: { value: 'x' } }, 'pratica arcana~2': { 0: { value: 'x' } } };
      assert.lengthOf(RC.raceChoiceProblems(ch, same), 1);
    });

    it('Devoções Abertas não tira a lista do druida e do paladino (STR DB #217, JdA p. 96)', () => {
      const chk = (god, race, cls, openDevotions) => G.devotionCheck({ god, race, classes: [{ name: cls }], rules: { openDevotions } }).level;
      for (const mode of ['off', 'race', 'class', 'both']) {
        assert.equal(chk('Nimb', 'Humano', 'Paladino', mode), 'block', `paladino de Nimb (${mode})`);
        assert.equal(chk('Khalmyr', 'Elfo', 'Druida', mode), 'block', `druida de Khalmyr (${mode})`);
        assert.equal(chk('Akok', 'Anão', 'Paladino', mode), 'block', `deus menor sem paladino (${mode})`);
      }
      assert.equal(chk('Khalmyr', 'Elfo', 'Paladino', 'both'), 'ok');
      assert.equal(chk('Nimb', 'Anão', 'Guerreiro', 'both'), 'ok', 'quem não é druida nem paladino segue qualquer deus');
      assert.equal(chk('Nimb', 'Anão', 'Guerreiro', 'off'), 'block');
    });

    it('devotos de Kallyanach e Kobolds (AdA)', () => {
      const ok = (god, race) => G.devotionCheck({ god, race, classes: [{ name: 'Nobre' }] }).level;
      assert.equal(ok('Wynna', 'Kallyanach'), 'ok');
      assert.equal(ok('Tenebra', 'Kobolds'), 'ok');
    });

    it('devotos das raças de Ameaças e Bestiário de Arton e do Danim', () => {
      const lv = (god, race, cls = 'Nobre') => G.devotionCheck({ god, race, classes: [{ name: cls }] }).level;
      assert.equal(lv('Megalokk', 'Orc'), 'ok');
      assert.equal(lv('Khalmyr', 'Bugbear', 'Bardo'), 'block', 'raça com lista conhecida fora da lista do deus');
      assert.equal(lv('Lin-Wu', 'Tengu'), 'ok');
      assert.equal(lv('Oceano', 'Elfo-do-Mar'), 'ok');
      assert.equal(lv('Sszzaas', 'Nagah (Fêmea)'), 'ok', 'variante no nome do item');
      assert.equal(lv('Marah', 'Elfo-do-Gelo'), 'ok');
      assert.equal(lv('Thyatis', 'Salamandra'), 'ok');
      assert.equal(lv('Wynna', 'Danim'), 'ok');
      assert.equal(lv('Lena', 'Meio-Orc'), 'ok', 'Meio-Orc: qualquer deus');
      assert.equal(lv('Khalmyr', 'Moreau - Herança da Raposa'), 'ok', 'Moreau: qualquer deus');
      assert.equal(lv('Marah', 'Finntroll'), 'ok', 'finntroll jogador rejeita o Império Trollkyrka');
      assert.equal(lv('Khalmyr', 'Mashin', 'Bardo'), 'warn', 'raça sem linha de devotos continua a critério do mestre');
      assert.equal(lv('Beluhga', 'Elfo-do-Gelo'), 'ok', 'deus menor citado pela raça');
      assert.equal(lv('Sckhar', 'Salamandra'), 'ok');
    });

    it('Frade: qualquer deus, obrigatório, e dois poderes concedidos', () => {
      const frade = [{ name: 'Frade' }];
      assert.equal(G.mustBeDevout(frade), 'Frade');
      assert.equal(G.grantedPowerCount('Azgher', frade), 2);
      assert.equal(G.grantedPowerCount('Azgher', [{ name: 'Guerreiro' }]), 1);
      assert.equal(G.devotionCheck({ god: 'Khalmyr', race: 'Goblin', classes: frade }).level, 'ok');
    });

    it('deuses menores: 63 deuses (Guia + Gwendolynn, Mauziell e Tibar), um poder, devotos do livro', () => {
      assert.lengthOf(MG.MINOR_GODS, 63);
      const chk0 = (god, race, cls) => G.devotionCheck({ god, race, classes: [{ name: cls }] }).level;
      assert.equal(chk0('Tibar', 'Nagah (Macho)', 'Lutador'), 'ok');
      assert.equal(chk0('Mauziell', 'Orc', 'Cavaleiro'), 'ok');
      assert.equal(chk0('Gwendolynn', 'Anão', 'Paladino'), 'ok');
      assert.equal(chk0('Tibar', 'Anão', 'Paladino'), 'block');
      const chk = (god, race, cls) => G.devotionCheck({ god, race, classes: [{ name: cls }] }).level;
      assert.equal(chk('Akok', 'Kobolds', 'Nobre'), 'ok');
      assert.equal(chk('Akok', 'Anão', 'Nobre'), 'block');
      assert.equal(chk('Akok', 'Anão', 'Clérigo'), 'ok');
      assert.equal(chk('Akok', 'Anão', 'Paladino'), 'block');
      assert.equal(G.grantedPowerCount('Akok', [{ name: 'Clérigo' }]), 1);
      assert.equal(MG.minorGodPm(MG.minorGod('Sckhar'), 20), 6);
      assert.equal(G.minorDevoteePm('Akok', [{ name: 'Clérigo' }], 9), 4, '1 + status 3');
      assert.equal(G.minorDevoteePm('Akok', [{ name: 'Guerreiro' }], 9), 0, 'só classes divinas');
      const missing = MG.MINOR_GODS.filter(g => !game.packs.some(p => p.documentName === 'Item' && p.index.some(e => e.type === 'poder' && e.name === g.power)));
      // Liberdade Irrestrita (Gwendolynn, Deuses de Arton p. 231) ainda não está na Biblioteca: o Planejador esconde a deusa até lá.
      assert.deepEqual(missing.map(g => g.power).filter(p => p !== 'Liberdade Irrestrita'), [], 'poder concedido fora dos compêndios');
    });

    it('Presente de Wynlla entra nas origens de quem é nativo de Wynlla', () => {
      assert.deepEqual(O.regionalPowersFor('Acólito', 'Wynlla').map(r => r.name), ['Presente de Wynlla']);
      assert.deepEqual(O.regionalPowersFor('Acólito', 'Deheon'), []);
      assert.deepEqual(O.regionalPowersFor('Amnésico', 'Wynlla'), []);
      const d = O.regionalPowerData(O.REGIONAL_POWERS[0]);
      assert.equal(d.system.tipo, 'geral');
      assert.include(d.system.description.value, 'Pré-requisito');
    });
  });

  describe('Planejador: poderes concedidos dos compêndios e do mundo', function () {
    this.timeout(60000);
    let GP, SI, app, actor, item;
    const WORLD = 'Brinde de Teste do Toolkit';
    before(async () => {
      GP = await tk('core/granted-powers.js');
      SI = await tk('core/spell-index.js');
      item = await Item.create({ name: WORLD, type: 'poder', system: { tipo: 'concedido', subtipo: 'Valkaria', description: { value: '<p>Poder de teste.</p>' } } });
    });
    after(async () => { await app?.close(); await item?.delete(); await cleanup(); });

    it('domínios do sistema reproduzem a tabela do livro', async () => {
      const { powers } = await SI.getPlannerIndex();
      const core = powers.filter(p => p.tipo === 'concedido' && p.uuid.startsWith('Compendium.tormenta20.'));
      const wrong = [];
      for (const god of GP.MAJOR_GODS) {
        const book = GP.grantedPowersOf(god, core).filter(p => p.book);
        if (book.some(p => !p.found)) wrong.push(`${god}: falta ${book.filter(p => !p.found).map(p => p.name).join(', ')}`);
        const extra = GP.grantedPowersOf(god, core).filter(p => !p.book);
        if (extra.length) wrong.push(`${god}: sobra ${extra.map(p => p.name).join(', ')}`);
      }
      assert.deepEqual(wrong, []);
    });

    it('subtipo com deus ou domínio: "Goblinóides e Monstros", "Tanna-toh", "Honra"', () => {
      assert.deepEqual(GP.powerGods('Goblinóides e Monstros'), ['Thwor', 'Megalokk']);
      assert.deepEqual(GP.powerGods('Kallyadranoch, Megalokk, Thwor'), ['Kallyadranoch', 'Megalokk', 'Thwor']);
      assert.deepEqual(GP.powerGods('Tanna-toh'), ['Tanna-Toh']);
      assert.deepEqual(GP.powerGods('Honra'), ['Lin-Wu']);
      assert.deepEqual(GP.powerGods('Mauziell, a Deusa das Avós'), []);
    });

    it('Deuses de Arton entram na lista de cada deus, sem repetir', async () => {
      const { powers } = await SI.getPlannerIndex();
      const names = god => GP.grantedPowersOf(god, powers, { book: false }).map(p => p.name);
      assert.include(names('Allihanna'), 'Espírito Animal');
      assert.lengthOf(names('Allihanna').filter(n => n === 'O Sol Que Nos Aquece'), 1);
      assert.include(names('Azgher'), 'O Sol Que Nos Aquece');
      assert.include(names('Lin-Wu'), 'Exaltar Honra');
      assert.include(names('Valkaria'), 'Convicção Ambiciosa');
      assert.includeMembers(names('Thwor'), ['Terror Profundo', 'Ushultt', 'Tropas Goblinóides']);
      assert.include(names('Azgher'), 'Inimigo das Trevas');
    });

    it('poder criado no mundo entra na lista do deus (índice e Usurpador)', async () => {
      const { powers } = await SI.getPlannerIndex();
      assert.include(GP.grantedPowersOf('Valkaria', powers).map(p => p.name), WORLD);
      assert.include(GP.grantedPowersOf('Valkaria', await SI.getGrantedPowerIndex()).map(p => p.name), WORLD);
      assert.notInclude(GP.grantedPowersOf('Khalmyr', powers).map(p => p.name), WORLD);
    });

    it('etapa Divindade mostra os poderes de Arton e do mundo', async () => {
      actor = await makeActor('Devoto de Valkaria');
      app = await openApp(() => game.t20Toolkit.planner.open({ actor }));
      await clickAndRender(app, '[data-action=wzStep][data-step=god]');
      await clickAndRender(app, '[data-action=wzSelect][data-kind=god][data-value="Valkaria"]');
      await waitFor(() => app.element.querySelector('[data-action=wzGodPower]'), { what: 'os poderes de Valkaria' });
      const tiles = [...app.element.querySelectorAll('[data-action=wzGodPower] b')].map(b => b.textContent);
      assert.includeMembers(tiles, ['Almejar o Impossível', 'Armas da Ambição', 'Coragem Total', 'Liberdade Divina', 'Convicção Ambiciosa', WORLD]);
      assert.isBelow(tiles.indexOf('Liberdade Divina'), tiles.indexOf('Convicção Ambiciosa'), 'os do livro vêm primeiro');
    });
  });

  describe('Planejador: poderes de distinção dos compêndios e do mundo', function () {
    this.timeout(60000);
    let SI, D, item;
    const WORLD = 'Golpe de Teste do Toolkit';
    const find = (powers, name) => powers.filter(p => p.name === name);
    before(async () => {
      SI = await tk('core/spell-index.js');
      D = await tk('core/distinctions.js');
      item = await Item.create({ name: WORLD, type: 'poder', system: { tipo: 'distincao', subtipo: 'Gigante Furioso', description: { value: '<p>Poder de teste.</p>' } } });
    });
    after(async () => { await item?.delete(); await cleanup(); });

    it('Fúria dos Gigantes (Gigante Furioso) é distinção, do sistema e do Suplementos', async () => {
      const { powers } = await SI.getPlannerIndex();
      const furia = find(powers, 'Fúria dos Gigantes');
      assert.isAtLeast(furia.length, 1);
      assert.isTrue(furia.every(p => p.tipo === 'distincao' && p.subtipo === 'gigante furioso'));
    });

    it('poderes gravados como gerais nos compêndios de distinção viram distinção pela marca ou pelo pré-requisito', () => {
      const hints = D.distinctionHints([
        { tipo: 'distincao', subtipo: 'gigante furioso', key: 'desprezar os pequenos (marca)', description: '' },
        { tipo: 'distincao', subtipo: 'carteador', key: 'resultado destinado', description: '<p>Pré-requisitos: Jogo Perigoso, 17º nível de personagem</p>' }
      ]);
      assert.deepEqual(D.distinctionPackTipo({ key: 'arremesso de rochas', subtipo: 'gigante furioso' }, hints), { tipo: 'distincao', subtipo: 'gigante furioso' });
      assert.deepEqual(D.distinctionPackTipo({ key: 'jogo perigoso', subtipo: '' }, hints), { tipo: 'distincao', subtipo: 'carteador' });
      assert.equal(D.distinctionPackTipo({ key: 'inovacao: tambor (arma)', subtipo: 'inovacao' }, hints).tipo, 'opcao');
      assert.equal(D.distinctionPackTipo({ key: 'golpe da mesa', subtipo: '' }, hints, { official: false }).tipo, 'geral', 'homebrew não reconhecido continua geral');
      assert.isTrue(D.isOfficialPack({ collection: 'suplementos-de-arton.distincoes' }));
      assert.isFalse(D.isOfficialPack({ collection: 'world.distincoes-da-mesa' }));
      const comFlag = { modules: new Map([['meu-suplemento', { id: 'meu-suplemento', active: true, flags: { 't20-toolkit': { suplementos: true } } }]]) };
      assert.isTrue(D.isOfficialPack({ collection: 'meu-suplemento.distincoes' }, comFlag), 'modulo marcado pela flag conta como suplemento');
      assert.isFalse(D.isOfficialPack({ collection: 'meu-suplemento.distincoes' }, { modules: new Map() }), 'sem a flag nao conta');
      assert.isTrue(D.isOfficialPack({ collection: 'suplementos-de-arton.distincoes' }, { modules: new Map() }), 'id antigo continua valendo');
      assert.isTrue(D.isDistinctionPack({ collection: 'tormenta20.poderes-distincao' }));
      assert.isTrue(D.isDistinctionPack({ collection: 'world.minhas-coisas', metadata: { label: 'Distinções da Mesa' } }));
      assert.isFalse(D.isDistinctionPack({ collection: 'tormenta20.poderes' }));
    });

    it('Suplementos de Arton: Arremesso de Rochas, Infantaria Arcana e Jogo Perigoso entram; inovações e implantes saem dos gerais', async function () {
      const { powers } = await SI.getPlannerIndex();
      const S = await tk('core/supplements.js');
      const dist = S.supplementPack('distincoes');
      if (!dist) this.skip();
      const sup = name => find(powers, name).filter(p => p.uuid.includes(dist.collection));
      for (const [name, sub] of [['Arremesso de Rochas', 'gigante furioso'], ['Infantaria Arcana', 'mago de batalha de wynlla'], ['Jogo Perigoso', 'carteador']]) {
        assert.deepInclude(sup(name).map(p => ({ tipo: p.tipo, subtipo: p.subtipo })), { tipo: 'distincao', subtipo: sub }, name);
      }
      const general = powers.filter(p => p.tipo === 'geral').map(p => p.name);
      assert.notInclude(general, 'Inovação: Tambor (Arma)');
      assert.notInclude(general, 'Implante: Garras');
    });

    it('poder de distinção criado no mundo entra na lista', async () => {
      const { powers } = await SI.getPlannerIndex();
      assert.deepInclude(find(powers, WORLD).map(p => ({ tipo: p.tipo, subtipo: p.subtipo, world: p.world })), { tipo: 'distincao', subtipo: 'gigante furioso', world: true });
    });
  });

  describe('Planejador: Biblioteca de Arton', function () {
    this.timeout(60000);
    let SI, S, P, R;
    before(async () => {
      SI = await tk('core/spell-index.js');
      S = await tk('core/supplements.js');
      ({ PROGRESSION: P } = await tk('planner/progression.js'));
      R = await tk('planner/planner-rules.js');
    });

    it('reconhece a Biblioteca pelo id, mesmo sem a flag no module.json', async () => {
      const D = await tk('core/distinctions.js');
      assert.include(S.SUPPLEMENT_IDS, 'biblioteca-de-arton');
      assert.equal(S.SUPPLEMENT_IDS[0], 'biblioteca-de-arton', 'a Biblioteca vem antes do Suplementos');
      assert.isTrue(D.isOfficialPack({ collection: 'biblioteca-de-arton.distincoes' }, { modules: new Map() }));
    });

    it('com a Biblioteca ativa, os compêndios dela são os usados', function () {
      if (!game.modules.get('biblioteca-de-arton')?.active) this.skip();
      assert.equal(S.supplementIds()[0], 'biblioteca-de-arton');
      for (const name of ['herois-de-arton', 'ameacas-de-arton', 'deuses-de-arton', 'atlas-de-arton']) {
        assert.equal(S.supplementPack(name)?.collection, `biblioteca-de-arton.${name}`, name);
      }
    });

    it('toda classe, habilidade e caminho do Planejador existe nos compêndios', async function () {
      if (!game.modules.get('biblioteca-de-arton')?.active) this.skip();
      const { powers, classes } = await SI.getPlannerIndex();
      const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const missing = [];
      for (const [cls, def] of Object.entries(P)) {
        if (!classes.some(c => c.key === fold(cls))) missing.push(`classe ${cls}`);
        for (const lv of Object.keys(def.levels)) for (const g of R.gainsAt(cls, Number(lv)).gains) {
          if (g.kind === 'ability' && !powers.some(p => p.key === fold(g.item))) missing.push(`${cls} ${lv}: ${g.item}`);
          if (g.kind === 'path') for (const o of g.options) if (!powers.some(p => p.name === o)) missing.push(`${cls} ${lv}: ${o}`);
        }
      }
      assert.deepEqual([...new Set(missing)], []);
    });

    it('Necrologia no 3º, 8º, 13º e 18º nível (Heróis de Arton p. 35)', () => {
      const at = lv => R.gainsAt('Necromante', lv).gains.some(g => g.item === 'Necrologia');
      assert.deepEqual([3, 7, 8, 11, 13, 15, 18].map(at), [true, false, true, false, true, false, true]);
    });

    it('Treinador ganha poder de treinador no 10º nível (Heróis de Arton p. 18)', () => {
      const g = R.gainsAt('Treinador', 10).gains;
      assert.isTrue(g.some(x => x.kind === 'power' && x.powerClass === 'treinador'));
      assert.include(g.find(x => x.item === 'Melhor Amigo').label, '5 truques');
    });

    it('Ventanista conjura encantamento e ilusão (Truques do Ofício, Heróis de Arton p. 44)', async () => {
      const C = await tk('core/caster-rules.js');
      assert.deepEqual([1, 6, 10, 14].map(lv => R.gainsAt('Ventanista', lv).gains.find(g => g.kind === 'spells')?.circle), [1, 2, 3, 4]);
      const [p] = C.buildCasterProfiles({ classes: [{ name: 'Ventanista', level: 6 }] });
      assert.equal(p.key, 'int');
      assert.equal(p.maxCircle, 2);
      assert.equal(p.known, 5);
      assert.equal(C.evaluateForProfile({ circle: 2, type: 'arc', school: 'ilu' }, p).status, 'allowed');
      assert.equal(C.evaluateForProfile({ circle: 1, type: 'arc', school: 'evo' }, p).status, 'blocked');
    });

    it('poder de clérigo ou frade serve às duas classes (Deuses de Arton)', async () => {
      const C = await tk('core/class-levels.js');
      assert.deepEqual(C.powerClassKeys('Clérigo/Frade'), ['clerigo', 'frade']);
      assert.isTrue(C.isPowerOfClass('clerigo/frade', 'frade'));
      assert.isFalse(C.isPowerOfClass('clerigo/frade', 'druida'));
      const level = classLevels => R.evaluatePrerequisites('5º nível de clérigo ou frade', { classLevels, totalLevel: 20, powers: new Set(), skills: new Set(), attributes: {}, knownPowerNames: new Set() }).status;
      assert.equal(level({ clerigo: 5 }), 'ok');
      assert.equal(level({ frade: 5 }), 'ok');
      assert.equal(level({ frade: 4 }), 'missing');
    });

    it('raças escritas de outro jeito no subtipo: Vampiro, suraggel e Moreau', () => {
      const ok = (sub, race) => R.racePowerOk(sub, race);
      assert.isTrue(ok('Raça (Vampiro)', 'Vampiro'));
      assert.isFalse(ok('Raça (Vampiro)', 'Humano'));
      assert.isTrue(ok('Suraggel', 'Aggelus'));
      assert.isTrue(ok('Suraggel', 'Sulfure'));
      assert.isFalse(ok('Suraggel', 'Humano'));
      assert.isTrue(ok('Moreau do Lobo', 'Moreau - Herança do Lobo'));
    });

    it('afinidades, bênçãos e idade não aparecem como poder geral', async () => {
      const { LOOSE_SUBTYPES } = await tk('core/distinctions.js');
      const { powers } = await SI.getPlannerIndex();
      assert.deepEqual(powers.filter(p => p.tipo === 'geral' && LOOSE_SUBTYPES.includes(p.subtipo)).map(p => p.name), []);
    });

    it('habilidades iguais às do sistema ligam ao item do sistema (Biblioteca 2.2.0)', () => {
      const items = cls => Object.values(P[cls].levels).flatMap(r => r.gains).map(g => g.item).filter(Boolean);
      assert.includeMembers(items('Ventanista'), ['Evasão (Bucaneiro)', 'Esquiva Sobrenatural (Ladino)', 'Evasão Aprimorada (Ladino)']);
      assert.includeMembers(items('Ermitão'), ['Devoto Fiel (Druida)', 'Magias (Druida)']);
      assert.include(items('Frade'), 'Magias (Clérigo)');
    });

    it('origens: Barão Arruinado é de Trebuck; regionais da DB só com o poder no compêndio', async () => {
      const O = await tk('planner/origins.js');
      assert.equal(O.ORIGINS.find(o => o.name === 'Barão Arruinado').region, 'Trebuck');
      const verdugo = O.ORIGINS.find(o => o.name === 'Verdugo da Morte');
      assert.equal(verdugo.region, 'Ubani');
      assert.isFalse(O.originAvailable(verdugo, []));
      assert.isTrue(O.originAvailable(verdugo, [{ tipo: 'origem', key: 'verdugo da morte' }]));
      if (game.modules.get('biblioteca-de-arton')?.active) {
        const { powers } = await SI.getPlannerIndex();
        assert.lengthOf(O.ORIGINS.filter(o => o.needsPack && O.originAvailable(o, powers)), 7);
      }
    });

    it('habilidades de criatura (Dramatis Arton, Bestiário) ficam fora das listas de personagem', async () => {
      const SI = await tk('core/spell-index.js');
      assert.isTrue(SI.isCreaturePack({ collection: 'dramatis-arton.habilidades-do-bestiario' }));
      assert.isTrue(SI.isCreaturePack({ collection: 'bestiario-de-arton.habilidades-do-bestiario' }));
      assert.isFalse(SI.isCreaturePack({ collection: 'tormenta20.habilidades-de-criaturas' }));
      const { powers, gear } = await SI.getPlannerIndex();
      assert.isFalse([...powers, ...gear].some(p => p.uuid.includes('.habilidades-do-bestiario.')));
    });

    it('Toris aceita caçadores (classe), não como raça (Guia de Deuses Menores)', async () => {
      const { minorGod } = await tk('core/minor-gods.js');
      const t = minorGod('Toris');
      assert.include(t.classes, 'Caçador');
      assert.deepEqual(t.races, []);
    });

    it('Místico segue a Dragão Brasil #233 (a versão da Biblioteca)', () => {
      const items = lv => R.gainsAt('Místico', lv).gains.filter(g => g.kind === 'ability').map(g => g.item);
      assert.includeMembers(items(1), ['Afinidade Elemental', 'Combate Elemental']);
      assert.include(items(3), 'Moldar Elemento');
      assert.deepEqual(R.gainsAt('Místico', 6).gains.find(g => g.kind === 'path')?.options, ['Afinidade Expandida', 'Afinidade Concentrada']);
      assert.notInclude(items(1), 'Ataque Elemental');
    });
  });
}
