/**
 * Missas: regras puras (custo, limite, dobro, PV/PM temporários), celebrar (efeitos de um dia, T$, 1x/dia por Missa),
 * fim do dia (efeitos saem e os PV temporários dados voltam), Superar as Limitações (+1d6 no d20) e Desfazer.
 * Personagens: Clérigo 5 (Sab 3) com quatro poderes de Missa e T$ 200; um guerreiro como participante.
 */
import { makeActor, classData, addItems, cleanup, tk, waitFor, openApp } from '../helpers.js';

const MODULE_ID = 't20-toolkit';
const power = name => ({ name, type: 'poder', system: { tipo: 'classe', subtipo: 'Clérigo', description: { value: '' } } });

export function missasBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Missas', function () {
    this.timeout(30000);
    let R, A, E, W, clerigo, guerreiro, saved = {};
    const temp = a => Number(a.system.attributes.pv.temp) || 0;
    const tempPM = a => Number(a.system.attributes.pm.temp) || 0;
    const money = a => W.totalTC(W.coinsOf(a));

    before(async () => {
      R = await tk('missas/missas-rules.js');
      A = await tk('missas/missas-actions.js');
      E = await tk('core/events.js');
      W = await tk('core/wallet.js');
      for (const k of [A.SETTING_PAY, A.SETTING_TIME]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, A.SETTING_PAY, true);
      await game.settings.set(MODULE_ID, A.SETTING_TIME, false);
      clerigo = await makeActor('Clérigo das Missas', { attrs: { sab: 3 }, items: [classData('Clérigo', 5)], system: { dinheiro: { tp: 200 } } });
      await addItems(clerigo, [power('Missa: Bênção da Vida'), power('Missa: Chamado às Armas'), power('Missa: Elevação do Espírito'), power('Missa: Superar as Limitações')]);
      guerreiro = await makeActor('Guerreiro da Missa', { attrs: { for: 3 }, items: [classData('Guerreiro', 3)] });
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      await cleanup();
    });

    it('custo, limite de pessoas e dobro (regras puras)', () => {
      assert.equal(R.missaCost(3), 75);
      assert.equal(R.maxParticipants({ sab: 3 }), 4);
      assert.equal(R.maxParticipants({ sab: 3, master: true }), 40);
      assert.equal(R.boostFactor({ master: true, cathedral: true }), 3);
      const b = R.missaBenefit('bencao', { level: 5, sab: 3, factor: 2 });
      assert.equal(b.pv, 16);
      assert.deepEqual(R.missaBenefit('chamado', { factor: 2 }).changes.map(c => c.value), ['2', '2']);
      assert.equal(R.missaBenefit('superar', { factor: 2 }).uses, 2);
      assert.equal(R.missaOfPower('Missa: Escudo Divino')?.id, 'escudo');
      const p = R.planMissa({ missas: ['bencao'], participants: [{ id: 'a', name: 'A', blocked: ['bencao'] }], celebrant: { level: 5, sab: 3 } });
      assert.isFalse(p.ok, 'quem já recebeu a Missa hoje fica de fora');
      assert.deepEqual(R.tempGain(3, 8), { next: 8, added: 5 });
      assert.equal(R.tempLoss(10, 5), 5);
    });

    it('o celebrante conhece as Missas da ficha', async () => {
      const info = await A.celebrantInfo(clerigo);
      const known = info.known.filter(k => k.known).map(k => k.missa.id).sort();
      assert.deepEqual(known, ['bencao', 'chamado', 'elevacao', 'superar']);
      assert.equal(info.max, 4);
    });

    it('Usurpador: Missa com Carisma (Heróis de Arton p. 41)', async () => {
      assert.equal(R.missaAttribute({ classes: [{ key: 'clerigo', level: 5 }] }).key, 'sab');
      assert.deepEqual(R.missaAttribute({ classes: [{ key: 'usurpador', level: 5 }] }).options, ['car']);
      const multi = [{ key: 'clerigo', level: 2 }, { key: 'usurpador', level: 5 }];
      assert.equal(R.missaAttribute({ classes: multi }).key, 'car', 'com as duas classes, o padrão é a de mais níveis');
      assert.equal(R.missaAttribute({ classes: multi, choice: 'sab' }).key, 'sab', 'e o jogador pode trocar');
      const usurpador = await makeActor('Usurpador das Missas', { attrs: { sab: 0, car: 4 }, items: [classData('Usurpador', 5)] });
      await addItems(usurpador, [power('Missa: Bênção da Vida'), power('Missa: Elevação do Espírito')]);
      const info = await A.celebrantInfo(usurpador);
      assert.equal(info.attr, 'car');
      assert.equal(info.sab, 4);
      assert.equal(info.max, 5, '1 + Carisma pessoas');
      const plan = A.buildPlan(info, { missas: ['bencao', 'elevacao'], participants: [{ uuid: usurpador.uuid, name: usurpador.name }] });
      assert.equal(plan.people[0].pv, info.level + 4, 'Bênção da Vida: nível + Carisma');
      assert.equal(plan.people[0].pm, 4, 'Elevação do Espírito: Carisma');
    });

    it('a janela abre com as Missas e os participantes, e fecha sem erro', async () => {
      const app = await openApp(() => game.t20Toolkit.missas.open({ actor: clerigo, pick: 'bencao' }), { selector: '.t20tk-missa-pick' });
      assert.isAtLeast(app.element.querySelectorAll('.t20tk-missa-pick').length, 4);
      assert.ok(app.element.querySelector('.t20tk-missa-people'));
      await app.close();
      assert.lengthOf(app._hooks, 0, 'os ganchos da janela saem ao fechar');
    });

    it('celebrar: efeitos de um dia, PV/PM temporários, T$ e uma vez por dia', async () => {
      const before = money(clerigo);
      const r = await A.celebrate(clerigo, { missas: ['bencao', 'chamado', 'elevacao', 'superar'], participants: [clerigo.uuid, guerreiro.uuid] });
      assert.isFalse(r.queued);
      await waitFor(() => A.missaEffects(guerreiro).length === 4, { what: 'efeitos da Missa no guerreiro' });
      assert.equal(temp(guerreiro), 8, 'Bênção da Vida: nível 5 + Sab 3');
      assert.equal(tempPM(guerreiro), 3, 'Elevação do Espírito: Sab 3');
      const dia = E.clock().dia;
      for (const { effect } of A.missaEffects(guerreiro)) assert.equal(effect.flags[MODULE_ID].expiraDia, dia + 1);
      assert.equal(before - money(clerigo), 1000, '4 Missas × T$ 25 = T$ 100 (1000 TC)');
      const message = r.message;
      assert.ok(message?.flags?.[MODULE_ID]?.missa, 'cartão da Missa no chat');
      // A mesma Missa de novo no mesmo dia: o guerreiro já recebeu tudo.
      let erro = null;
      try { await A.celebrate(clerigo, { missas: ['bencao'], participants: [guerreiro.uuid] }); } catch (e) { erro = e; }
      assert.match(erro?.message ?? '', /já receberam/);
    });

    it('Superar as Limitações: +1d6 no teste de d20 e gasta o uso', async () => {
      const roll = await new Roll('1d20 + 2').evaluate();
      const message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: guerreiro }), flavor: 'Teste da Missa' });
      const out = await A.superar(message.id);
      assert.isAtLeast(out.d6, 1); assert.isAtMost(out.d6, 6);
      const fresh = game.messages.get(message.id);
      assert.equal(fresh.rolls[0].total, roll.total + out.d6);
      assert.equal(out.left, 0);
      let erro = null;
      try { await A.superar(message.id); } catch (e) { erro = e; }
      assert.ok(erro, 'o mesmo teste não recebe +1d6 duas vezes');
    });

    it('Desfazer: tira os efeitos, os PV/PM temporários e devolve os T$', async () => {
      const message = game.messages.contents.filter(m => m.flags?.[MODULE_ID]?.missa).at(-1);
      const before = money(clerigo);
      await A.undoMissa(message.id);
      await waitFor(() => !A.missaEffects(guerreiro).length, { what: 'efeitos da Missa saírem' });
      await waitFor(() => temp(guerreiro) === 0 && tempPM(guerreiro) === 0, { what: 'PV/PM temporários voltarem' });
      assert.equal(money(clerigo) - before, 1000);
      assert.ok(game.messages.get(message.id).flags[MODULE_ID].missa.done);
    });

    it('fim do dia: os efeitos saem e os PV temporários dados também', async () => {
      await A.celebrate(clerigo, { missas: ['bencao'], participants: [guerreiro.uuid] });
      await waitFor(() => temp(guerreiro) === 8, { what: 'Bênção da Vida' });
      await E.passDays(1);
      await waitFor(() => !A.missaEffects(guerreiro).length, { what: 'a Missa acabar no dia seguinte' });
      await waitFor(() => temp(guerreiro) === 0, { what: 'os PV temporários saírem' });
    });
  });
}
