/**
 * Mesa: rerolar e inserir resultado pelo chat (com recálculo do dano quando o crítico muda), cartão de dano,
 * cura e mana com Desfazer, prévia da janela de uso, régua de alcance e metade do custo (Alta Arcana).
 * Personagem: For 2, Espada Longa (1d8, crítico 19).
 */
import { tk, makeActor, itemData, cleanup, waitFor } from '../helpers.js';

const pv = actor => actor.system.attributes.pv.value;
const lastMesaCard = actor => game.messages.contents.findLast(m => m.speaker?.actor === actor.id && m.flags?.['t20-toolkit']?.mesa?.undo);

export function mesaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Mesa', function () {
    this.timeout(30000);
    let R, A, T, guerreiro, espada, saved;

    before(async () => {
      R = await tk('mesa/mesa-rules.js');
      A = await tk('mesa/mesa-actions.js');
      T = await tk('core/table-rules.js');
      saved = game.settings.get('t20-toolkit', 'tableRules');
      await T.setTableRules({ rerollMode: 'own', damageUndo: true, usePreview: true });
      guerreiro = await makeActor('Mesa', { attrs: { for: 2 }, items: [itemData('Espada Longa', { type: 'arma' })] });
      espada = guerreiro.items.find(i => i.type === 'arma');
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'tableRules', saved ?? {});
      await cleanup();
    });

    it('regras: padrões da Mesa e valores inválidos', () => {
      assert.include(T.normalizeRules({}), { rerollMode: 'own', damageUndo: true, usePreview: true, rangeRuler: false, halfCostFix: true });
      assert.equal(T.normalizeRules({ rerollMode: 'xyz' }).rerollMode, 'own');
      assert.equal(T.normalizeRules({ rerollMode: 'gm' }).rerollMode, 'gm');
    });

    it('regras: valores digitados, régua e Desfazer', () => {
      assert.deepEqual(R.parseDieValues('3, 17', { faces: 20, count: 2 }).values, [3, 17]);
      assert.isFalse(R.parseDieValues('21', { faces: 20, count: 1 }).ok);
      assert.isFalse(R.parseDieValues('1 2', { faces: 6, count: 1 }).ok);
      assert.equal(R.pathSquares([{ i: 0, j: 0 }, { i: 3, j: 3 }]), 3);
      assert.equal(R.pathSquares([{ i: 0, j: 0 }, { i: 2, j: 5 }, { i: 2, j: 6 }]), 6);
      const before = R.poolSnapshot({ pv: { value: 30, temp: 5, min: -10, max: 40 }, pm: { value: 10, temp: 0, min: 0, max: 12 } });
      const after = R.poolSnapshot({ pv: { value: 27, temp: 0, min: -10, max: 40 }, pm: { value: 10, temp: 0, min: 0, max: 12 } });
      const diff = R.poolDiff(before, after);
      assert.deepEqual(diff.pv, { value: -3, temp: -5 });
      assert.equal(R.diffTitle(diff), 'sofreu 8 de dano');
      // Depois do dano, o personagem curou 2: o Desfazer devolve só o dano, sobre o valor de agora.
      const now = R.poolSnapshot({ pv: { value: 29, temp: 0, min: -10, max: 40 }, pm: { value: 10, temp: 0, min: 0, max: 12 } });
      assert.deepEqual(R.undoUpdate(diff, now), { 'system.attributes.pv.value': 32, 'system.attributes.pv.temp': 5 });
      assert.isTrue(R.touchesPools({ 'system.attributes.pm.value': 3 }));
      assert.isFalse(R.touchesPools({ system: { attributes: { pv: { max: 50 } } } }));
    });

    it('rerolar: troca a rolagem, mantém a margem de crítico e anota na mensagem', async () => {
      const message = await espada.roll({ configureDialog: false });
      assert.ok(message, 'mensagem do ataque');
      const i = message.rolls.findIndex(r => r.options?.type === 'attack');
      assert.isAtLeast(i, 0);
      const margin = message.rolls[i].dice[0].options.critical;
      const out = await A.changeRoll(message, i, { show3d: false });
      const fresh = game.messages.get(message.id);
      assert.equal(fresh.rolls[i].dice[0].options.critical, margin);
      assert.equal(fresh.rolls[i].total, out.roll.total);
      assert.equal(fresh.flags['t20-toolkit'].mesa.history.at(-1).kind, 'reroll');
    });

    it('inserir resultado: 19 vira crítico e o dano é rolado de novo com o dado dobrado', async () => {
      const message = await espada.roll({ configureDialog: false });
      const i = message.rolls.findIndex(r => r.options?.type === 'attack');
      await A.changeRoll(message, i, { values: [[1]], show3d: false });
      let m = game.messages.get(message.id);
      const dmg = () => m.rolls.find(r => r.options?.type === 'damage');
      assert.equal(m.rolls[i].dice[0].total, 1);
      const normalDice = dmg().dice[0].number;
      await A.changeRoll(m, i, { values: [[19]], show3d: false });
      m = game.messages.get(message.id);
      assert.isTrue(R.d20Status(m.rolls[i]).critical);
      assert.equal(dmg().dice[0].number, normalDice * 2);
      assert.isTrue(m.flags['t20-toolkit'].mesa.history.at(-1).critical);
      await A.changeRoll(m, i, { values: [[5]], show3d: false });
      m = game.messages.get(message.id);
      assert.equal(dmg().dice[0].number, normalDice);
      assert.include(m.content, String(m.rolls[i].total));
    });

    it('dano com Desfazer: cartão com antes e depois, Desfazer devolve os PV', async () => {
      await guerreiro.update({ 'system.attributes.pv.value': guerreiro.system.attributes.pv.max });
      const start = pv(guerreiro);
      await guerreiro.update({ 'system.attributes.pv.value': start - 7 });
      const card = await waitFor(() => { const c = lastMesaCard(guerreiro); return c?.content.includes('sofreu 7 de dano') && c; }, { what: 'o cartão de dano' });
      await A.undoMessage(card);
      assert.equal(pv(guerreiro), start);
      assert.ok(game.messages.get(card.id).flags['t20-toolkit'].mesa.undo.done);
      assert.isFalse(await A.undoMessage(game.messages.get(card.id)), 'não desfaz duas vezes');
    });

    it('Desfazer desligado: nenhum cartão', async () => {
      await T.setTableRules({ damageUndo: false });
      await new Promise(r => { setTimeout(r, 300); });
      const count = game.messages.size;
      await guerreiro.update({ 'system.attributes.pv.value': pv(guerreiro) - 1 });
      await new Promise(r => { setTimeout(r, 300); });
      assert.equal(game.messages.size, count);
      await T.setTableRules({ damageUndo: true });
    });

    it('prévia: ataque e dano da Espada Longa, com bônus da janela', async () => {
      const p = await A.previewFor(espada, {});
      assert.match(p.attack.formula, /^1d20/);
      assert.equal(p.attack.crit, '19');
      assert.lengthOf(p.damage, 1);
      assert.match(p.damage[0].formula, /1d8/);
      assert.match(p.damage[0].crit.formula, /2d8/);
      const withBonus = await A.previewFor(espada, { bonusdano: '+5' });
      const [lo] = p.damage[0].range.split('–').map(Number);
      const [lo2] = withBonus.damage[0].range.split('–').map(Number);
      assert.equal(lo2, lo + 5);
    });

    it('metade do custo: conta do que devolver', () => {
      assert.equal(R.halfCostRefund({ custo: 6, baseCusto: 6 }), 3);
      assert.equal(R.halfCostRefund({ custo: 5, baseCusto: 3 }), 3, '5 PM viram 2');
      assert.equal(R.halfCostRefund({ custo: 6, baseCusto: 6, custoPM: 1 }), 4, 'custoPM entra antes da metade');
      assert.equal(R.halfCostRefund({ custo: 1, baseCusto: 1 }), 0, 'nunca abaixo de 1 PM');
      assert.equal(R.halfCostRefund({ custo: 0, baseCusto: 0 }), 0, 'sem custo, nada gasto');
      assert.equal(R.halfCostRefund({ custo: 6, baseCusto: 6, truque: true }), 0);
      assert.isTrue(R.usedAsTruque('magia', [{ cost: -1 }]));
      assert.isFalse(R.usedAsTruque('magia', [{ cost: '' }, { cost: 2 }]));
      assert.isTrue(R.isHalfCostChange({ key: 'custo', value: '/2' }));
    });

    it('metade do custo: Alta Arcana gasta só a metade de uma magia de 6 PM', async () => {
      const auto = game.settings.get('tormenta20', 'automaticManaSpend');
      await game.settings.set('tormenta20', 'automaticManaSpend', true);
      await T.setTableRules({ halfCostFix: true });
      try {
        const mago = await makeActor('Mesa Arcanista', { items: [
          itemData('Alta Arcana', { type: 'poder' }),
          itemData('Armadura Arcana', { type: 'magia', patch: { 'system.ativacao.custo': 6 } })
        ] });
        const efeito = mago.effects.find(e => e.name === 'Alta Arcana');
        assert.ok(efeito, 'efeito da Alta Arcana na ficha');
        await efeito.update({ disabled: false });
        await mago.update({ 'system.attributes.pm.max': 20, 'system.attributes.pm.value': 20, 'system.attributes.pm.temp': 0 });
        const magia = mago.items.find(i => i.type === 'magia');
        const message = await magia.roll({ configureDialog: false });
        assert.ok(message, 'cartão da magia');
        assert.lengthOf(A.halfCostEffects(magia, message), 1);
        await waitFor(() => mago.system.attributes.pm.value === 17, { what: 'PM devolvidos (20 - 3)' });
        assert.ok(game.messages.contents.findLast(m => m.flags?.['t20-toolkit']?.mesa?.halfCost === 3), 'aviso no chat');
      } finally {
        await game.settings.set('tormenta20', 'automaticManaSpend', auto);
      }
    });

    it('régua de alcance instalada', () => {
      assert.isTrue(!!CONFIG.Canvas.rulerClass.t20tkRange);
    });
  });
}
