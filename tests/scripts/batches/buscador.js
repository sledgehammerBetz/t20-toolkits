/**
 * Buscador de Magias: capacidade da classe e magias da outra tradição (JdA p. 36-37, 135 e 171).
 * Personagens: Arcanista (Mago) com Teurgista Místico; o mesmo com Conhecimento Mágico; Mago de 5º nível.
 */
import { tk, makeActor, addItems, classData, itemData, spellData, cleanup, openApp, waitFor } from '../helpers.js';

export function buscadorBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Buscador de Magias', function () {
    this.timeout(30000);
    let ctxOf, evaluateSpell, mago;
    const spell = async name => {
      const d = await itemData(name, { type: 'magia' });
      return { name, circle: Number(d.system.circulo), type: d.system.tipo, school: d.system.escola };
    };

    before(async () => {
      ({ casterContext: ctxOf } = await tk('core/caster-context.js'));
      ({ evaluateSpell } = await tk('core/caster-rules.js'));
      mago = await makeActor('Arcanista Teurgista', {
        attrs: { int: 4 },
        items: [classData('Arcanista', 1), itemData('Caminho do Arcanista: Mago'), itemData('Teurgista Místico')]
      });
    });
    after(cleanup);

    it('Mago de 1º nível conhece 4 magias e lança até o 1º círculo', () => {
      const { profiles, capacity } = ctxOf(mago);
      assert.lengthOf(profiles, 1);
      assert.equal(profiles[0].label, 'Arcanista (Mago)');
      assert.equal(profiles[0].maxCircle, 1);
      assert.equal(capacity.allowed, 4);
    });

    it('Bola de Fogo (2º círculo) fica fora para o 1º nível', async () => {
      const r = evaluateSpell(await spell('Bola de Fogo'), ctxOf(mago).profiles);
      assert.equal(r.status, 'blocked');
    });

    it('Teurgista Místico libera uma divina de 1º círculo', async () => {
      const r = evaluateSpell(await spell('Curar Ferimentos'), ctxOf(mago).profiles);
      assert.equal(r.status, 'allowed');
      assert.equal(r.grant, 'Teurgista Místico');
    });

    it('depois de aprender uma divina de 1º, as outras divinas de 1º voltam a ficar fora', async () => {
      await addItems(mago, [spellData('Curar Ferimentos', 'arcanista')]);
      const r = evaluateSpell(await spell('Escudo da Fé'), ctxOf(mago).profiles);
      assert.equal(r.status, 'blocked');
      const arc = evaluateSpell(await spell('Seta Infalível'), ctxOf(mago).profiles);
      assert.equal(arc.status, 'allowed', 'arcanas de 1º continuam liberadas');
    });

    it('a divina aprendida pelo Teurgista conta como magia da classe', () => {
      const { capacity } = ctxOf(mago);
      assert.equal(capacity.current, 1);
      assert.equal(capacity.remaining, 3);
    });

    it('magias de raça e de ganhos extras de poderes ficam fora da conta', async () => {
      const [a, b] = await addItems(mago, [spellData('Sono', 'raca'), spellData('Luz', 'poder')]);
      const { capacity } = ctxOf(mago);
      assert.equal(capacity.current, 1, 'só a magia da classe conta');
      await mago.deleteEmbeddedDocuments('Item', [a.id, b.id]);
    });

    it('magias copiadas com Escriba Arcano entram no total', async () => {
      const [c] = await addItems(mago, [spellData('Armadura Arcana', 'escriba')]);
      const { capacity } = ctxOf(mago);
      assert.equal(capacity.allowed, 5, '4 do Mago + 1 copiada');
      assert.equal(capacity.current, 2);
      await mago.deleteEmbeddedDocuments('Item', [c.id]);
    });

    it('Conhecimento Mágico (Arcanista) soma +2 na capacidade da classe', async () => {
      const [p] = await addItems(mago, [itemData('Conhecimento Mágico (Arcanista)')]);
      assert.equal(ctxOf(mago).capacity.allowed, 6);
      await mago.deleteEmbeddedDocuments('Item', [p.id]);
    });

    it('Mago de 5º nível: 2º círculo e 9 magias (4 + 1 por nível + 1 por círculo novo)', async () => {
      const m5 = await makeActor('Mago nível 5', { attrs: { int: 4 }, items: [classData('Arcanista', 5), itemData('Caminho do Arcanista: Mago')] });
      const { profiles } = ctxOf(m5);
      assert.equal(profiles[0].maxCircle, 2);
      assert.equal(profiles[0].known, 9);
    });

    it('a janela abre para o Arcanista sem erro', async () => {
      const api = game.t20Toolkit.buscador;
      const app = await openApp(() => api.open({ actor: mago }));
      await waitFor(() => /Arcanista/.test(app.element.textContent), { what: 'o cartão da classe' });
      for (const row of app.element.querySelectorAll('.t20tk-cn-spell')) assert.match(row.querySelector('.t20tk-cn-type')?.title ?? '', /^(Arcana|Divina|Universal)$/, 'cada magia mostra o tipo');
      app.element.querySelector('.t20tk-cn-spell').click();
      await waitFor(() => app.element.querySelector('.t20tk-cn-spellcard'), { what: 'a carta da magia' });
      assert.isAbove(app.element.querySelectorAll('.t20tk-cn-group').length, 0, 'a lista vem em grupos');
      const row = app.element.querySelector('.t20tk-cn-spell.is-selected');
      const { img } = await fromUuid(row.dataset.uuid);
      assert.equal(row.querySelector('.t20tk-cn-tile img')?.getAttribute('src'), img, 'a linha mostra a imagem da magia');
      assert.equal(app.element.querySelector('.t20tk-cn-art img')?.getAttribute('src'), img, 'a carta mostra a imagem da magia');
      await app.close();
    });

    it('atributo-chave: lido do texto do poder, e a magia com outro atributo aparece para acertar', async () => {
      const C = await tk('core/caster-rules.js');
      assert.deepEqual(C.keysFromText('Sono(atributo-chave Carisma). Caso aprenda'), ['car']);
      assert.deepEqual(C.keysFromText('(atributo-chave Intelig&ecirc;ncia ou Carisma, a sua escolha)'), ['int', 'car']);
      assert.deepEqual(C.keysFromText('usar For&ccedil;a como atributo-chave de Intimida&ccedil;&atilde;o (em vez de Carisma)'), []);
      assert.equal(C.bestKey(['int', 'car'], { int: 1, car: 4 }), 'car');
      const feit = [{ id: 'arcanista', key: 'car' }];
      const magia = o => ({ id: 'x', name: 'Bola de Fogo', learnedBy: 'arcanista', key: 'int', save: true, ...o });
      assert.deepEqual(C.wrongKeySpells([magia()], feit), [{ id: 'x', name: 'Bola de Fogo', from: 'int', to: 'car' }]);
      for (const ok of [{ key: 'car' }, { save: false }, { learnedBy: 'raca' }, { learnedBy: null }]) assert.lengthOf(C.wrongKeySpells([magia(ok)], feit), 0, JSON.stringify(ok));
    });

    it('Feiticeiro aprende pelo Buscador com a CD de Carisma; magia antiga errada é acertada pelo botão', async () => {
      const f = await makeActor('Feiticeiro da CD', { attrs: { int: 1, car: 4 }, items: [classData('Arcanista', 5), itemData('Caminho do Arcanista: Feiticeiro')] });
      const [old] = await addItems(f, [itemData('Sono', { type: 'magia', patch: { 'flags.t20-toolkit.learnedBy': 'arcanista', 'system.resistencia.atributo': 'int' } })]);
      const app = await openApp(() => game.t20Toolkit.buscador.open({ actor: f }));
      const fix = await waitFor(() => app.element.querySelector('[data-action="fixKeys"]'), { what: 'o aviso do atributo-chave' });
      fix.click();
      await waitFor(() => f.items.get(old.id).system.resistencia.atributo === 'car', { what: 'o atributo acertado' });
      await waitFor(() => !app.element.querySelector('[data-action="fixKeys"]'), { what: 'o aviso sair' });
      app.filters.query = 'Bola de Fogo';
      await app.render();
      const add = await waitFor(() => app.element.querySelector('[data-action="add"]'), { what: 'o botão Adicionar' });
      add.click();
      add.click();
      const spell = await waitFor(() => f.items.find(i => i.name === 'Bola de Fogo'), { what: 'a magia na ficha' });
      assert.equal(spell.system.resistencia.atributo, 'car');
      assert.equal(f.items.filter(i => i.name === 'Bola de Fogo').length, 1, 'clique duplo adiciona uma vez');
      await app.close();
    });

    it('Escriba Arcano: a página tem uma linha por PM da magia na mesa', async () => {
      const app = await openApp(() => game.t20Toolkit.escriba.open({ actor: mago }));
      await waitFor(() => app.element.querySelector('.t20tk-ec-lines'), { what: 'a página' });
      assert.lengthOf(app.element.querySelectorAll('.t20tk-ec-lines li'), 1, '1º círculo: 1 PM');
      assert.isOk(app.element.querySelector('.t20tk-ec-source img'), 'a mesa mostra a imagem da magia');
      await app.close();
    });
  });
}
