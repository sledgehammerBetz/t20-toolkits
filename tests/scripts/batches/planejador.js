/**
 * Planejador: ordem da criação, escolhas da raça (Moreau da Raposa), Ofícios citados em poderes e Familiar.
 * As etapas são conferidas pela própria janela, clicando como o jogador faria.
 * Também: rolagens no menu suspenso, Kobolds e Kallyanach (AdA p. 151 e 183), Diferentão, deuses menores e Presente de Wynlla.
 */
import { tk, makeActor, cleanup, openApp, clickAndRender, waitFor, compendiumItem } from '../helpers.js';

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
      await clickAndRender(app, `[data-action=wzSelect][data-value="${race.uuid}"]`);
      await clickAndRender(app, '[data-action=wzStep][data-step=raceChoices]');
      await waitFor(() => chips(0).length, { what: 'as perícias da Esperteza Vulpina' });
    });
    after(async () => { await app?.close(); await cleanup(); });

    it('ordem: Raça → Escolhas da raça → Idade → Classe → Origem → Atributos → Perícias → … → Resumo', () => {
      const s = steps().filter((v, i, a) => a.indexOf(v) === i);
      const order = ['race', 'raceChoices', 'age', 'class', 'origin', 'attributes', 'skills', 'god', 'summary'].filter(x => s.includes(x));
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

    it('devotos de Kallyanach e Kobolds (AdA)', () => {
      const ok = (god, race) => G.devotionCheck({ god, race, classes: [{ name: 'Nobre' }] }).level;
      assert.equal(ok('Wynna', 'Kallyanach'), 'ok');
      assert.equal(ok('Tenebra', 'Kobolds'), 'ok');
    });

    it('deuses menores: 60 deuses, um poder, devotos do livro', () => {
      assert.lengthOf(MG.MINOR_GODS, 60);
      const chk = (god, race, cls) => G.devotionCheck({ god, race, classes: [{ name: cls }] }).level;
      assert.equal(chk('Akok', 'Kobolds', 'Nobre'), 'ok');
      assert.equal(chk('Akok', 'Anão', 'Nobre'), 'block');
      assert.equal(chk('Akok', 'Anão', 'Clérigo'), 'ok');
      assert.equal(chk('Akok', 'Anão', 'Paladino'), 'block');
      assert.equal(G.grantedPowerCount('Akok', [{ name: 'Clérigo' }]), 1);
      assert.equal(MG.minorGodPm(MG.minorGod('Sckhar'), 20), 6);
      const missing = MG.MINOR_GODS.filter(g => !game.packs.some(p => p.documentName === 'Item' && p.index.some(e => e.type === 'poder' && e.name === g.power)));
      assert.deepEqual(missing.map(g => g.power), [], 'poder concedido fora dos compêndios');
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
      assert.isTrue(D.isDistinctionPack({ collection: 'tormenta20.poderes-distincao' }));
      assert.isTrue(D.isDistinctionPack({ collection: 'world.minhas-coisas', metadata: { label: 'Distinções da Mesa' } }));
      assert.isFalse(D.isDistinctionPack({ collection: 'tormenta20.poderes' }));
    });

    it('Suplementos de Arton: Arremesso de Rochas, Infantaria Arcana e Jogo Perigoso entram; inovações e implantes saem dos gerais', async function () {
      const { powers } = await SI.getPlannerIndex();
      if (!game.packs.get('suplementos-de-arton.distincoes')) this.skip();
      const sup = name => find(powers, name).filter(p => p.uuid.includes('suplementos-de-arton.distincoes'));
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
}
