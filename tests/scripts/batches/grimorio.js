/**
 * Grimório do Mago (JdA p. 37): memoriza metade das magias do Mago, uma vez por dia.
 * Só entram magias aprendidas como Arcanista ou copiadas (JdA p. 171); raça, poderes e outra classe ficam fora.
 */
import { tk, waitFor, addItems, makeActor, classData, itemData, spellData, cleanup, openApp } from '../helpers.js';

export function grimorioBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Grimório do Mago', function () {
    this.timeout(30000);
    let rules, actorSpells, mago;

    before(async () => {
      rules = await tk('grimorio/grimorio-rules.js');
      ({ actorSpells } = await tk('core/t20.js'));
      mago = await makeActor('Mago com Grimório', {
        attrs: { int: 4 },
        items: [
          classData('Arcanista', 3), itemData('Caminho do Arcanista: Mago'), itemData('Teurgista Místico'),
          spellData('Seta Infalível', 'arcanista'), spellData('Armadura Arcana', 'arcanista'), spellData('Sono', 'arcanista'),
          spellData('Curar Ferimentos', 'arcanista'), // divina pelo Teurgista: é magia do Mago
          spellData('Luz'),                           // sem registro (ficha antiga): conta
          spellData('Escudo da Fé', 'poder'),         // ganho extra de poder: fora
          spellData('Bola de Fogo', 'escriba')        // copiada: conta
        ]
      });
    });
    after(cleanup);

    const magoNames = () => rules.magoSpells(actorSpells(mago)).map(s => s.name).sort();

    it('conta arcanas, a divina do Teurgista, a sem registro e a copiada', () => {
      assert.deepEqual(magoNames(), ['Armadura Arcana', 'Bola de Fogo', 'Curar Ferimentos', 'Luz', 'Seta Infalível', 'Sono'].sort());
    });

    it('magia de ganho extra de poder não é magia do Mago', () => {
      assert.notInclude(magoNames(), 'Escudo da Fé');
    });

    it('magia de raça e de outra classe não entram', () => {
      assert.isFalse(rules.isMagoSpell('arc', 'raca'));
      assert.isFalse(rules.isMagoSpell('div', 'clerigo'));
      assert.isFalse(rules.isMagoSpell('arc', 'poder:arcanista'));
    });

    it('limite de memorização é metade, para baixo', () => {
      assert.equal(rules.memorizationLimit(6), 3);
      assert.equal(rules.memorizationLimit(7), 3);
      assert.equal(rules.memorizationLimit(1), 0);
    });

    it('não estuda duas vezes no mesmo dia (o mestre pode)', () => {
      const known = rules.magoSpells(actorSpells(mago));
      const ids = known.slice(0, 2).map(s => s.id);
      assert.isTrue(rules.validateStudy({ selectedIds: ids, known, lastStudyDay: '1-1', today: '1-2' }).ok);
      assert.isFalse(rules.validateStudy({ selectedIds: ids, known, lastStudyDay: '1-2', today: '1-2' }).ok);
      assert.isTrue(rules.validateStudy({ selectedIds: ids, known, lastStudyDay: '1-2', today: '1-2', isGM: true }).ok);
    });

    it('não memoriza mais que o limite', () => {
      const known = rules.magoSpells(actorSpells(mago));
      const r = rules.validateStudy({ selectedIds: known.slice(0, 4).map(s => s.id), known, lastStudyDay: null, today: '1-1' });
      assert.isFalse(r.ok);
      assert.equal(r.limit, 3);
    });

    it('PV do grimório: metade dos do Mago, RD 10, e o dano continua quando o máximo muda', () => {
      assert.equal(rules.grimorioPvMax(21), 10);
      assert.deepEqual(rules.damageGrimorio({ value: 10, max: 10 }, 14), { dealt: 4, value: 6 });
      assert.deepEqual(rules.damageGrimorio({ value: 10, max: 10 }, 9), { dealt: 0, value: 10 });
      assert.deepEqual(rules.fitPv({ value: 6, max: 10 }, 15), { value: 11, max: 15 });
      assert.deepEqual(rules.fitPv({ value: 0, max: 10 }, 15), { value: 0, max: 15 });
    });

    it('sem o grimório não estuda (o mestre pode); ficha antiga sem item estuda', () => {
      const base = { selectedIds: [], known: [], lastStudyDay: null, today: '1-1' };
      assert.isFalse(rules.validateStudy({ ...base, grimorio: 'perdido' }).ok);
      assert.isFalse(rules.validateStudy({ ...base, grimorio: 'destruido' }).ok);
      assert.isTrue(rules.validateStudy({ ...base, grimorio: 'perdido', isGM: true }).ok);
      for (const grimorio of ['ok', 'danificado', 'nunca']) assert.isTrue(rules.validateStudy({ ...base, grimorio }).ok, grimorio);
    });

    it('a descrição do item troca a lista e mantém o texto do jogador', () => {
      const a = rules.describeContents('<p>Capa de couro.</p>', [{ name: 'Luz', circle: 1 }]);
      const b = rules.describeContents(a, [{ name: 'Sono', circle: 1 }]);
      assert.include(b, 'Capa de couro.');
      assert.include(b, 'Sono');
      assert.notInclude(b, 'Luz');
    });

    it('o item entra com o poder, acompanha as magias, se perde, é recuperado e serve de fonte para outro mago', async () => {
      const state = await tk('grimorio/grimorio-state.js');
      const book = await tk('grimorio/grimorio-item.js');
      const own = () => state.ownGrimorio(mago);
      const names = () => state.grimorioData(own())?.magias.map(s => s.name) ?? [];
      await waitFor(() => own() && names().length === 6, { what: 'o grimório no inventário' });
      assert.equal(mago.items.filter(i => state.isGrimorioItem(i)).length, 1);

      const [nova] = await addItems(mago, [spellData('Névoa', 'escriba')]);
      await waitFor(() => names().includes('Névoa'), { what: 'a magia copiada no grimório' });
      await nova.delete();
      await waitFor(() => !names().includes('Névoa'), { what: 'a magia sair do grimório' });

      await book.applyDamage(mago, 9999);
      assert.equal(state.grimorioState(mago), 'destruido');
      await book.recoverGrimorio(mago);
      assert.equal(state.grimorioState(mago), 'ok');

      const outro = await makeActor('Outro Mago', { attrs: { int: 3 }, items: [classData('Arcanista', 3), itemData('Caminho do Arcanista: Mago')] });
      await waitFor(() => state.ownGrimorio(outro), { what: 'o grimório do outro mago' });
      const taken = own().toObject();
      await own().delete();
      assert.equal(state.grimorioState(mago), 'perdido');
      await outro.createEmbeddedDocuments('Item', [taken]);
      const source = state.otherGrimorios(outro).find(b => b.where === 'no inventário');
      assert.equal(source?.spells.length, 6);
      assert.equal(state.grimorioState(outro), 'ok', 'o grimório alheio não toma o lugar do próprio');

      const app = await openApp(() => game.t20Toolkit.escriba.open({ actor: outro }));
      app.view.tab = 'grimoire';
      await app.render({ force: true });
      assert.equal(app.element.querySelectorAll('.t20tk-cn-spells > .t20tk-cn-spell').length, 6);
      await app.close();

      await book.recoverGrimorio(mago);
      assert.equal(state.grimorioState(mago), 'ok');
      assert.equal(names().length, 6);
    });

    it('a janela abre para o Mago sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.grimorio.open({ actor: mago }));
      assert.match(app.element.textContent, /memoriz/i);
      const known = [...app.element.querySelectorAll('.t20tk-cn-tome, .t20tk-grim-row')];
      assert.isAbove(known.length, 0);
      for (const el of known) assert.equal(el.querySelector('.t20tk-cn-tome-top > img, .t20tk-cn-tile > img')?.getAttribute('src'), mago.items.get(el.querySelector('input[name="memorize"]').value).img);
      await app.close();
    });

    it('Escriba Arcano: a janela abre e o dinheiro conta ouro, prata e cobre', async () => {
      await mago.update({ 'system.dinheiro.to': 30, 'system.dinheiro.tp': 5, 'system.dinheiro.tc': 0 });
      const app = await openApp(() => game.t20Toolkit.escriba.open({ actor: mago }));
      assert.equal(app.ctxData.wallet, 3050, '30 TO e 5 T$ em TC');
      assert.match(app.element.textContent, /T\$ 305/);
      await app.close();
    });
  });
}
