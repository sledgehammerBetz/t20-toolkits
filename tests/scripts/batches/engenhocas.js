/**
 * Engenhocas (JdA p. 68-70; HdA p. 70, 158, 159 e 236): círculo, custo, CD, limite, fabricação, teste de ativação,
 * gambiarras (Aprimorar Bugiganga) e Autômato Engenhocado.
 * Personagem: Inventor 1 com Int 4, Engenhoqueiro e Engenhosidade (Inventor), treinado em Ofício (engenhoqueiro).
 */
import { tk, makeActor, addItems, classData, itemData, cleanup, openApp, clickAndRender, waitFor, compendiumItem } from '../helpers.js';

export function engenhocasBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Engenhocas', function () {
    this.timeout(30000);
    let R, A, inventor;

    before(async () => {
      R = await tk('engenhocas/engenhocas-rules.js');
      A = await tk('engenhocas/engenhocas-actions.js');
      inventor = await makeActor('Inventor', {
        attrs: { int: 4 },
        system: { pericias: { enge: { treinado: true } } },
        items: [classData('Inventor', 1), itemData('Engenhoqueiro'), itemData('Engenhosidade (Inventor)')]
      });
    });
    after(cleanup);

    it('círculo máximo: 1º até o 5º nível, 2º no 6º e +1 a cada 4 níveis', () => {
      assert.deepEqual([1, 5, 6, 9, 10, 14, 18, 20].map(R.maxCircle), [1, 1, 2, 2, 3, 4, 5, 5]);
    });

    it('fabricar: T$ 100 × PM, CD 20 + PM, uma semana', () => {
      const c = R.craftCheck({ circle: 2, type: 'arc' }, { inventorLevel: 6, owned: 0, limit: 4 });
      assert.include(c, { ok: true, pm: 3, dc: 23, price: 300 });
      assert.equal(R.craftTime(), '1 semana');
    });

    it('Engenhocaria Goblinoide: metade do preço e 1 dia', () => {
      assert.equal(R.craftPrice(3, { goblinoide: true }), 150);
      assert.equal(R.craftTime({ goblinoide: true }), '1 dia');
    });

    it('lê a ficha do Inventor: nível, círculo e limite pela Inteligência', () => {
      const inv = A.actorInventor(inventor);
      assert.include(inv, { level: 1, maxCircle: 1, engenhoqueiro: true, limit: 4, int: 4 });
    });

    it('Manutenção Eficiente soma +3 no limite', async () => {
      const [p] = await addItems(inventor, [itemData('Manutenção Eficiente')]);
      assert.equal(A.actorInventor(inventor).limit, 7);
      await inventor.deleteEmbeddedDocuments('Item', [p.id]);
    });

    it('não fabrica magia acima do círculo nem passa do limite', () => {
      assert.isFalse(R.craftCheck({ circle: 3, type: 'arc' }, { inventorLevel: 1, owned: 0, limit: 4 }).ok);
      assert.isFalse(R.craftCheck({ circle: 1, type: 'arc' }, { inventorLevel: 1, owned: 4, limit: 4 }).ok);
    });

    let eng;
    it('fabrica Armadura Arcana (sem teste e sem custo) e a ficha passa a ter a engenhoca', async () => {
      const spell = await compendiumItem('Armadura Arcana', { type: 'magia' });
      eng = await A.craftEngenhoca(inventor, { uuid: spell.uuid, roll: false, pay: false });
      assert.ok(eng, 'engenhoca criada');
      assert.isTrue(R.isEngenhoca(eng));
      assert.lengthOf(A.actorEngenhocas(inventor), 1);
      assert.equal(R.limitCount(A.actorEngenhocas(inventor)), 1);
    });

    it('CD de ativação: 15 + PM, +5 por ativação no mesmo dia, +1 por PM de aprimoramento', () => {
      const st = R.engenhocaState(eng);
      assert.equal(R.activationDC(st).dc, 16);
      assert.equal(R.activationDC({ ...st, usesToday: 2 }).dc, 26);
      assert.equal(R.activationDC(st, { upgradePM: 2 }).dc, 18);
    });

    it('Restaurar uma engenhoca só: zera as ativações de hoje e conserta', async () => {
      assert.isFalse(R.needsReset(R.engenhocaState(eng)));
      await eng.update({ [`flags.${R.FLAG_SCOPE}.${R.FLAG_KEY}.usesToday`]: 2, [`flags.${R.FLAG_SCOPE}.${R.FLAG_KEY}.jammed`]: true });
      assert.isTrue(R.needsReset(R.engenhocaState(eng)));
      await A.resetEngenhoca(eng);
      const st = R.engenhocaState(eng);
      assert.equal(st.usesToday, 0);
      assert.isFalse(st.jammed);
      assert.equal(R.activationDC(st).dc, 16);
    });

    it('Desfazer quebra: volta ao estado de antes do teste e devolve os PM', async () => {
      const before = R.undoSnapshot(R.engenhocaState(eng));
      assert.deepEqual(R.undoPatch(before), { usesToday: 0, jammed: false, refrigerationUsedToday: false, supressorScene: null, automatoRound: null, lastResult: 'undone' });
      await eng.update({ [`flags.${R.FLAG_SCOPE}.${R.FLAG_KEY}.usesToday`]: 1, [`flags.${R.FLAG_SCOPE}.${R.FLAG_KEY}.jammed`]: true, [`flags.${R.FLAG_SCOPE}.${R.FLAG_KEY}.automatoRound`]: 'c:1' });
      const after = R.undoSnapshot(R.engenhocaState(eng));
      assert.match(R.undoBlocker({ ...R.engenhocaState(eng), usesToday: 2 }, after), /mudou depois/, 'ativação posterior bloqueia o desfazer');
      const max = Number(inventor.system.attributes.pm.max) || 0;
      await inventor.update({ 'system.attributes.pm.value': 0 });
      const { MODULE_ID } = await tk('../constants.js');
      const msg = await ChatMessage.create({ content: 'teste', flags: { [MODULE_ID]: { engenhoca: { undo: { item: eng.uuid, before, after, pm: 1 } } } } });
      try {
        assert.isTrue(await A.undoActivationFailure(msg));
        const st = R.engenhocaState(eng);
        assert.equal(st.usesToday, 0);
        assert.isFalse(st.jammed);
        assert.isNull(st.automatoRound, 'Autômato liberado na rodada');
        assert.equal(Number(inventor.system.attributes.pm.value), Math.min(max, 1));
        assert.ok(msg.flags[MODULE_ID].engenhoca.undo.done, 'cartão marcado como desfeito');
        assert.isFalse(await A.undoActivationFailure(msg), 'não desfaz duas vezes');
      } finally { await msg.delete(); }
    });

    it('Engenhosidade soma a Inteligência no teste (resolve @int com os dados da ficha)', () => {
      const inv = A.actorInventor(inventor);
      const st = R.engenhocaState(eng);
      const base = A.activationTest(inventor, st, inv, { skill: R.SKILL_KEY, fx: {}, text: {} });
      const fx = base.effects.find(e => /engenhosidade/i.test(e.name));
      assert.ok(fx, 'Engenhosidade aparece entre os efeitos do teste');
      const on = A.activationTest(inventor, st, inv, { skill: R.SKILL_KEY, fx: { [fx.id]: 1 }, text: {} });
      assert.equal(on.bonus - base.bonus, 4, 'Int 4 entra no bônus');
      assert.equal(on.pmCost - base.pmCost, fx.cost, 'paga o custo do efeito');
    });

    it('Gambiarras: pede Aprimorar Bugiganga, uma por poder da distinção, iguais não acumulam, T$ 100', async () => {
      assert.include(A.actorInventor(inventor), { bugiganga: false });
      const powers = await addItems(inventor, [
        { name: 'Aprimorar Bugiganga', type: 'poder', system: { tipo: 'distincao', subtipo: 'Engenhoqueiro Goblin' } },
        { name: 'Engenhocaria Goblinoide (Marca)', type: 'poder', system: { tipo: 'distincao', subtipo: 'Engenhoqueiro Goblin' } }
      ]);
      const inv = A.actorInventor(inventor);
      assert.include(inv, { bugiganga: true, bugigangaSlots: 2 });
      await inventor.update({ 'system.dinheiro.tp': 250 });
      await A.installGambiarra(inventor, eng, 'etiqueta');
      assert.deepEqual(R.engenhocaState(eng).gambiarras, ['etiqueta']);
      assert.equal(inventor.system.dinheiro.tp, 150);
      assert.match(R.gambiarraBlocker(R.engenhocaState(eng), 'etiqueta', inv), /não se acumulam/);
      // Só ouro na ficha: T$ 120 em 12 TO pagam os T$ 100 (antes só as moedas de prata contavam).
      const W = await tk('core/wallet.js');
      await inventor.update({ 'system.dinheiro.tp': 0, 'system.dinheiro.tc': 0, 'system.dinheiro.to': 12 });
      await A.installGambiarra(inventor, eng, 'bobina');
      assert.equal(W.totalTC(W.coinsOf(inventor)), 200, 'sobram T$ 20 depois de pagar com ouro');
      const st = R.engenhocaState(eng);
      assert.match(R.gambiarraBlocker(st, 'bateria', inv), /uma por poder/);
      assert.equal(R.autoFailMax(st), 3, 'duas gambiarras: falha com 1, 2 ou 3');
      const gx = R.gambiarraEffect(st, { etiqueta: 6 });
      assert.equal(R.activationDC(st, { etiqueta: -gx.dc }).dc, 10, 'Etiqueta tira o 1d10 rolado da CD');
      assert.equal(R.stepFormulaDice('2d8+2'), '2d10+2', 'Bobina: dados um passo maiores');
      await A.removeGambiarra(eng, 'bobina');
      assert.deepEqual(R.engenhocaState(eng).gambiarras, ['etiqueta']);
      await inventor.deleteEmbeddedDocuments('Item', powers.map(p => p.id));
    });

    it('Autômato Engenhocado: só alvo 1 criatura ou objeto, ou área; uma vez por rodada', () => {
      assert.isTrue(R.automatoFits({ alvo: '1 criatura ou objeto' }));
      assert.isTrue(R.automatoFits({ area: 'cone de 9m' }));
      assert.isFalse(R.automatoFits({ alvo: 'você' }), 'Armadura Arcana (pessoal) não serve');
      const st = R.engenhocaState(eng);
      assert.match(R.coupleBlocker(st, { kind: 'automato', used: 0 }, { automatoEng: true }), /alvo 1 criatura/);
      assert.match(R.automatoBlocker('c:2', 'c:2'), /já ativado/);
      assert.equal(R.automatoBlocker('c:1', 'c:2'), '');
    });

    it('a janela abre para o Inventor sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.engenhocas.open({ actor: inventor }));
      assert.match(app.element.textContent, /Armadura Arcana/);
      await app.close();
    });

    it('bancada: a CD e a chance da mesa são as da regra; Oficina mostra a planta da magia escolhida', async () => {
      const app = await openApp(() => game.t20Toolkit.engenhocas.open({ actor: inventor, view: 'bancada' }));
      const inv = A.actorInventor(inventor), item = inventor.items.get(app.ui.item), st = R.engenhocaState(item);
      const { dc } = R.activationDC(st, { personalizado: inv.personalizado });
      assert.equal(app.element.querySelector('.t20tk-eg-sum .is-total b').textContent, String(dc));
      assert.equal(app.element.querySelector('.t20tk-eg-heart img')?.getAttribute('src'), item.img, 'a mesa mostra a imagem da engenhoca');
      if (!st.jammed) assert.equal(app.element.querySelector('.t20tk-eg-odds > strong').textContent, `${A.activationOdds(inventor, st, inv).chance(dc)}%`);
      await clickAndRender(app, '[data-view="oficina"]');
      app.element.querySelector('.t20tk-cn-spell').click();
      await waitFor(() => app.element.querySelector('.t20tk-eg-plan'), { what: 'a planta' });
      assert.isOk(app.element.querySelector('.t20tk-eg-base img'), 'a planta mostra a imagem da magia');
      await clickAndRender(app, '[data-view="aparatos"]');
      assert.lengthOf(app.element.querySelectorAll('.t20tk-cn-card[data-type]'), R.APARATOS.length);
      await app.close();
    });
  });
}
