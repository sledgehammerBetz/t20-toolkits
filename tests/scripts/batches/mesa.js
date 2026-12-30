/**
 * Mesa: rerolar e inserir resultado pelo chat (com recálculo do dano quando o crítico muda), cartão de dano,
 * cura e mana com Desfazer, prévia da janela de uso, régua de alcance, metade do custo (Alta Arcana) e a janela de uso
 * (Manobra, Flanqueando, Dano máximo e mínimo, Escolher 0/10/20).
 * Personagem: For 2, Espada Longa (1d8, crítico 19).
 */
import { tk, makeActor, itemData, cleanup, waitFor } from '../helpers.js';

const pv = actor => actor.system.attributes.pv.value;
const lastMesaCard = actor => game.messages.contents.findLast(m => m.speaker?.actor === actor.id && m.flags?.['t20-toolkit']?.mesa?.undo);

export function mesaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Mesa', function () {
    this.timeout(30000);
    let R, A, T, J, JR, P, T20, guerreiro, espada, saved;

    before(async () => {
      R = await tk('mesa/mesa-rules.js');
      A = await tk('mesa/mesa-actions.js');
      T = await tk('core/table-rules.js');
      T20 = await tk('core/t20.js');
      J = await tk('mesa/janela.js');
      JR = await tk('mesa/janela-rules.js');
      P = await tk('poderes/poderes-rules.js');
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
      // Refazer: aplica o dano de novo sobre o valor de agora.
      assert.deepEqual(R.redoUpdate(diff, R.poolSnapshot({ pv: { value: 32, temp: 5, min: -10, max: 40 }, pm: { value: 10, temp: 0, min: 0, max: 12 } })),
        { 'system.attributes.pv.value': 29, 'system.attributes.pv.temp': 0 });
      assert.isTrue(R.touchesPools({ 'system.attributes.pm.value': 3 }));
      assert.isFalse(R.touchesPools({ system: { attributes: { pv: { max: 50 } } } }));
    });

    it('regras: marca de rolagem alterada e área ajustável', () => {
      const changed = R.changedRolls([
        { kind: 'reroll', index: 0, from: 12, to: 18, damage: { title: 'Dano', index: 1, from: 7, to: 13 } },
        { kind: 'insert', index: 0, from: 18, to: 20 },
        { kind: 'reroll', from: 3, to: 4 }
      ]);
      assert.deepEqual([...changed.entries()], [[0, 12], [1, 7]], 'guarda o primeiro resultado de cada rolagem; linha sem índice fica de fora');
      assert.equal(R.resizedArea({ t: 'circle', distance: 6 }, 1, 1.5), 7.5);
      assert.equal(R.resizedArea({ t: 'circle', distance: 1.5 }, -1, 1.5), 1.5, 'nunca abaixo de um quadrado');
      assert.closeTo(R.resizedArea({ t: 'rect', distance: 6 }, 1, 1.5), 6 + 1.5 * Math.SQRT2, 0.01);
      assert.isTrue(T.normalizeRules({}).areaResize);
      assert.isFalse(T.normalizeRules({ areaResize: false }).areaResize);
    });

    it('rerolar: troca a rolagem, mantém a margem de crítico e anota na mensagem', async () => {
      const message = await espada.roll({ configureDialog: false });
      assert.ok(message, 'mensagem do ataque');
      const i = message.rolls.findIndex(r => r.options?.type === 'attack');
      assert.isAtLeast(i, 0);
      const margin = message.rolls[i].dice[0].options.critical;
      const original = message.rolls[i].total;   // a mensagem é atualizada no lugar: guardar antes
      const out = await A.changeRoll(message, i, { show3d: false });
      const fresh = game.messages.get(message.id);
      assert.equal(fresh.rolls[i].dice[0].options.critical, margin);
      assert.equal(fresh.rolls[i].total, out.roll.total);
      assert.equal(fresh.flags['t20-toolkit'].mesa.history.at(-1).kind, 'reroll');
      assert.equal(fresh.flags['t20-toolkit'].mesa.history.at(-1).index, i);
      // Marca: a rolagem alterada mostra o resultado original riscado.
      const html = await fresh.renderHTML();
      const holder = () => html.querySelectorAll('.dice-roll')[i];
      if (!holder()?.querySelector('.t20tk-mesa-old')) A.markChangedRolls(fresh, html);
      assert.isTrue(holder().classList.contains('t20tk-mesa-changed'));
      assert.equal(holder().querySelector('.t20tk-mesa-old')?.textContent, String(original));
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

    it('dano refeito no crítico mantém os bônus e o multiplicador da janela de uso', async () => {
      const { usedData } = await tk('core/t20.js');
      const [ef] = await espada.createEmbeddedDocuments('ActiveEffect', [{
        name: 'Golpe de Teste', transfer: false, disabled: false,
        changes: [{ key: 'criticoX', mode: 2, value: '1' }, { key: 'dano', mode: 2, value: '7' }],
        flags: { tormenta20: { onuse: true, self: true, attack: true, custo: '0' } }
      }]);
      try {
        const message = await espada.roll({ configureDialog: false });
        const i = message.rolls.findIndex(r => r.options?.type === 'attack');
        const dmg = () => game.messages.get(message.id).rolls.find(r => r.options?.type === 'damage');
        assert.strictEqual(Number(usedData(message).criticoX), Number(espada.system.criticoX) + 1);
        await A.changeRoll(message, i, { values: [[1]], show3d: false });
        const dice = dmg().dice[0].number;
        assert.include(dmg().formula, '7');
        await A.changeRoll(game.messages.get(message.id), i, { values: [[20]], show3d: false });
        assert.include(dmg().formula, '7', 'o bônus de dano da janela continua');
        assert.equal(dmg().dice[0].number, dice * (Number(espada.system.criticoX) + 1), 'multiplicador com o +1 da janela');
      } finally { await ef.delete(); }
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
      // Refazer aplica o dano de novo, dentro dos limites da ficha (o ator de teste sem classe tem PV mínimo 0);
      // depois, dá para desfazer outra vez.
      assert.isTrue(await A.redoMessage(game.messages.get(card.id)));
      const lo = Number(guerreiro.system.attributes.pv.min);
      const redoneTo = Number.isFinite(lo) ? Math.max(lo, start - 7) : start - 7;
      assert.equal(pv(guerreiro), redoneTo);
      const redone = game.messages.get(card.id).flags['t20-toolkit'].mesa.undo;
      assert.notOk(redone.done);
      assert.equal(redone.redone, game.user.name);
      assert.isFalse(await A.redoMessage(game.messages.get(card.id)), 'não refaz o que não foi desfeito');
      const html = await game.messages.get(card.id).renderHTML();
      assert.ok(html.querySelector('[data-t20tk-mesa="undo"]'), 'o cartão volta a ter Desfazer');
      assert.isTrue(await A.undoMessage(game.messages.get(card.id)));
      assert.equal(pv(guerreiro), start);
      const html2 = await game.messages.get(card.id).renderHTML();
      assert.ok(html2.querySelector('[data-t20tk-mesa="redo"]'), 'desfeito mostra Refazer');
    });

    it('área ajustável: Alt + roda muda o tamanho do molde em posicionamento', async function () {
      const Cls = game.tormenta20?.canvas?.AbilityTemplate;
      if (!Cls || !canvas?.ready || !canvas.scene) this.skip();
      const preview = Cls.fromItem({ system: { area: 'esfera de 6m de raio', alcance: '' }, actor: null });
      assert.ok(preview, 'molde do sistema');
      await preview.draw();
      canvas.templates.preview.addChild(preview);
      try {
        assert.equal(A.areaPreview(), preview);
        const start = preview.document.distance;
        const wheel = (deltaY, altKey) => canvas.app.view.dispatchEvent(new WheelEvent('wheel', { deltaY, altKey, bubbles: true, cancelable: true }));
        wheel(-100, true);
        assert.equal(preview.document.distance, start + canvas.dimensions.distance, 'Alt + roda para cima aumenta');
        wheel(100, true);
        wheel(100, true);
        assert.equal(preview.document.distance, start - canvas.dimensions.distance);
        await T.setTableRules({ areaResize: false });
        wheel(-100, true);
        assert.equal(preview.document.distance, start - canvas.dimensions.distance, 'desligado não muda');
      } finally {
        await T.setTableRules({ areaResize: true });
        canvas.templates.preview.removeChild(preview);
        preview.destroy({ children: true });
      }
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
      assert.isTrue(T20.usedAsTruque('magia', [{ cost: 'Truque' }]));
      assert.isFalse(T20.usedAsTruque('magia', [{ cost: -1 }]), '-1 é redução de PM (Harmonizado)');
      assert.isFalse(T20.usedAsTruque('magia', [{ cost: '' }, { cost: 2 }]));
      assert.isTrue(R.isHalfCostChange({ key: 'custo', value: '/2' }));
    });

    it('custo de um uso: o cartão guarda o custo de origem, as opções entram na conta', () => {
      const cartao = (custo, ...costs) => ({ flags: { tormenta20: { itemData: { ativacao: { custo } }, onUseEffects: costs.map(cost => ({ cost })) } } });
      const magia = custo => ({ type: 'magia', system: { ativacao: { custo } } });
      assert.equal(T20.usedCost(cartao(6, 4, ''), magia(6)), 10, '6 PM + aprimoramento de 4; a Alta Arcana não custa');
      assert.equal(T20.usedCost(cartao(6, '2', -1)), 7, 'sem o item, vale o custo do cartão');
      assert.equal(T20.usedCost(cartao(1, -1), magia(1)), 1, 'no mínimo 1 PM');
      assert.equal(T20.usedCost(cartao(0), magia(0)), 0);
      assert.equal(T20.usedCost(cartao(3, 'Truque'), magia(3)), 0);
      const actor = { system: { modificadores: { custoPM: 0 } } };
      const alta = { name: 'Alta Arcana', changes: [{ key: 'custo', value: '/2' }] };
      const uso = cartao(6, 4, '');
      uso.flags.tormenta20.onUseEffects[1].description = 'Alta Arcana';
      assert.equal(A.halfCostRefundFor(actor, { ...magia(6), validOnUseEffects: [alta] }, uso), 5, 'metade de 10, não de 6');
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
        // O aviso vem logo depois do PM: espera por ele também.
        await waitFor(() => game.messages.contents.findLast(m => m.flags?.['t20-toolkit']?.mesa?.halfCost === 3), { what: 'o aviso no chat' });
        // Com um aprimoramento de 4 PM: o sistema gasta 10, voltam 5.
        await magia.createEmbeddedDocuments('ActiveEffect', [{ name: 'Aprimoramento de teste', disabled: false, changes: [], flags: { tormenta20: { onuse: true, self: true, spell: true, custo: '4' } } }]);
        await mago.update({ 'system.attributes.pm.value': 20 });
        await magia.roll({ configureDialog: false });
        await waitFor(() => game.messages.contents.findLast(m => m.flags?.['t20-toolkit']?.mesa?.halfCost === 5), { what: 'PM devolvidos sobre o custo total' });
        await waitFor(() => mago.system.attributes.pm.value === 15, { what: 'PM finais (20 - 5)' });
      } finally {
        await game.settings.set('tormenta20', 'automaticManaSpend', auto);
      }
    });

    it('janela: modificador de manobra e alcance pelo tamanho (JdA Tabela 1-21)', () => {
      assert.deepEqual(['min', 'peq', 'med', 'gra', 'eno', 'col'].map(JR.maneuverModifier), [-5, -2, 0, 2, 5, 10]);
      assert.deepEqual(['med', 'gra', 'eno', 'col'].map(JR.naturalReach), [1, 2, 3, 6]);
      assert.equal(JR.weaponReach('med', { propriedades: { alo: true } }), 2, 'arma alongada dobra o alcance');
    });

    it('janela: quem pode flanquear (JdA p. 239)', () => {
      const melee = { proposito: 'corpo-a-corpo' };
      assert.isTrue(JR.canFlankWith({ type: 'arma', name: 'Espada Longa', system: melee }));
      assert.isFalse(JR.canFlankWith({ type: 'arma', name: 'Arco Longo', system: { proposito: 'disparo' } }), 'à distância não');
      assert.isFalse(JR.canFlankWith({ type: 'arma', name: 'Ataque Desarmado', system: melee }), 'desarmado não');
      assert.isTrue(JR.canFlankWith({ type: 'arma', name: 'Ataque Desarmado', system: melee }, ['Briga']), 'desarmado com Briga');
      assert.isTrue(JR.canFlankWith({ type: 'arma', name: 'Ataque Desarmado', system: melee }, ['Estilo Desarmado']));
    });

    it('janela: geometria do flanco', () => {
      const sq = (x, y, w = 1, h = 1) => ({ x, y, w, h });
      const alvo = sq(5, 5);
      const f = (a, b, extra = {}) => JR.flanksWith({ attacker: a, ally: b, target: alvo, ...extra });
      assert.isTrue(f(sq(4, 5), sq(6, 5)), 'lados opostos');
      assert.isTrue(f(sq(4, 4), sq(6, 6)), 'cantos opostos');
      assert.isFalse(f(sq(4, 5), sq(5, 4)), 'lados vizinhos');
      assert.isFalse(f(sq(4, 4), sq(4, 6)), 'mesmo lado');
      assert.isFalse(f(sq(4, 5), sq(8, 5)), 'aliado longe demais');
      assert.isTrue(f(sq(3, 5), sq(6, 5), { attackerReach: 2 }), 'atacante com alcance 2');
      const grande = sq(5, 5, 2, 2);
      assert.isTrue(JR.flanksWith({ attacker: sq(4, 5), ally: sq(7, 6), target: grande }), 'alvo Grande, lados opostos');
      assert.isFalse(JR.flanksWith({ attacker: sq(4, 5), ally: sq(5, 7), target: grande }), 'alvo Grande, lados vizinhos');
    });

    it('janela: Ataque Furtivo conta o flanco', () => {
      assert.isTrue(P.decide('furtivo', { targets: [{ id: 'a', flanqueado: true }] }).check);
      assert.isFalse(P.decide('furtivo', { targets: [{ id: 'a' }] }).check);
    });

    it('janela: Escolher troca o d20 da fórmula (JdA p. 221)', () => {
      assert.equal(JR.takeFormula('1d20 + 8', 10), '10 + 8');
      assert.equal(JR.takeFormula('2d20kh + 5', 20), '20 + 5');
      assert.equal(JR.takeFormula('1d20 + 8', 0), '8');
      assert.isNull(JR.takeFormula('1d8 + 2', 10));
      assert.equal(JR.parseTake('10'), 10);
      assert.isNull(JR.parseTake(''));
      assert.isNull(JR.parseTake('15'));
    });

    it('janela: efeitos do Toolkit na ficha (uma vez só, manobra pelo tamanho)', async () => {
      const made = await J.ensureToolEffects(guerreiro, ['flanco', 'manobra', 'max', 'min']);
      assert.hasAllKeys(made, ['flanco', 'manobra', 'max', 'min']);
      assert.isTrue(made.flanco.disabled, 'desligado: a janela marca quando vale');
      await J.ensureToolEffects(guerreiro, ['flanco', 'manobra', 'max', 'min']);
      assert.lengthOf(J.toolEffects(guerreiro), 4, 'não duplica');
      await guerreiro.update({ 'system.tracos.tamanho': 'gra' });
      const again = await J.ensureToolEffects(guerreiro, ['manobra']);
      assert.equal(again.manobra.changes[0].value, '2', 'Grande: +2 na manobra');
      await guerreiro.update({ 'system.tracos.tamanho': 'med' });
      const kinds = JR.relevantKinds(espada, { rules: T.getTableRules() });
      assert.deepEqual(kinds, { flanco: true, manobra: true, mira: false, miraCabeca: false, max: true, min: true });
    });

    it('janela: o sistema aplica Flanqueando (+2) e Dano máximo e mínimo', async () => {
      const fx = await J.ensureToolEffects(guerreiro, ['flanco', 'max', 'min']);
      const base = await A.previewFor(espada, {});
      const flank = await A.previewFor(espada, { [`aprs.${fx.flanco.id}.aplica`]: true, [`aprs.${fx.flanco.id}.custo`]: '0' });
      assert.notEqual(flank.attack.formula, base.attack.formula, 'o +2 entra no ataque');
      const max = await A.previewFor(espada, { [`aprs.${fx.max.id}.aplica`]: true, [`aprs.${fx.max.id}.custo`]: '0' });
      const [, hi] = base.damage[0].range.split('–').map(Number);
      assert.equal(max.damage[0].range, String(hi), 'sempre o máximo');
      const min = await A.previewFor(espada, { [`aprs.${fx.min.id}.aplica`]: true, [`aprs.${fx.min.id}.custo`]: '0' });
      const [lo] = base.damage[0].range.split('–').map(Number);
      assert.equal(min.damage[0].range, String(lo), 'sempre o mínimo');
    });

    it('janela: Escolher 10 num teste de Luta', async () => {
      const message = await guerreiro.rollPericia('luta', { event: { shiftKey: true } });
      const msg = message?.rolls ? message : game.messages.contents.findLast(m => m.speaker?.actor === guerreiro.id && m.rolls?.length);
      assert.ok(msg, 'mensagem do teste');
      const roll = msg.rolls.find(r => r.dice?.some(d => Number(d.faces) === 20));
      const d20 = roll.dice.find(d => Number(d.faces) === 20).total;
      const bonus = roll.total - d20;
      assert.isTrue(await J.applyTake(msg, 10));
      const fresh = game.messages.get(msg.id);
      const now = fresh.rolls.find(r => r.options?.type === roll.options?.type) ?? fresh.rolls[0];
      assert.equal(now.total, 10 + bonus);
      assert.isFalse(now.dice.some(d => Number(d.faces) === 20), 'sem d20: sem crítico nem falha');
      assert.equal(fresh.flags['t20-toolkit'].mesa.history.at(-1).kind, 'take');
    });

    it('régua de alcance instalada', () => {
      assert.isTrue(!!CONFIG.Canvas.rulerClass.t20tkRange);
    });
  });
}
