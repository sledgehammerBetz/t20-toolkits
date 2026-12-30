/**
 * Combate avançado e campanha avançada (Heróis de Arton cap. 4): efeitos críticos, falhas críticas, morte alternativa,
 * lesões, Desafiando a Morte, ataques de oportunidade, masmorra, papéis, objetivos heroicos, culinária, itens
 * inteligentes e amaldiçoados, pequenos luxos e estilos de jogo.
 * Personagem: Con 2. As regras da mesa voltam ao que eram no fim.
 */
import { tk, makeActor, classData, cleanup } from '../helpers.js';

const last = flag => game.messages.contents.findLast(m => m.flags?.['t20-toolkit']?.[flag]);

export function combateBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Combate avançado', function () {
    this.timeout(30000);
    let C, CA, M, MA, O, D, DA, P, PA, K, T, bia, saved;

    before(async () => {
      [C, CA, M, MA, O, D, DA, P, PA, K, T] = await Promise.all(['combate/criticos-rules.js', 'combate/criticos-actions.js', 'combate/morte-rules.js', 'combate/morte-actions.js',
        'combate/oportunidade-rules.js', 'perigos/masmorra-rules.js', 'perigos/masmorra-actions.js', 'grupo/papeis-rules.js', 'grupo/papeis-actions.js', 'fabricacao/culinaria-rules.js', 'core/table-rules.js'].map(tk));
      saved = game.settings.get('t20-toolkit', T.TABLE_RULES_SETTING);
      bia = await makeActor('Bia', { attrs: { con: 2 }, items: [classData('Guerreiro', 1)], system: { attributes: { pv: { value: 20, max: 20 } } } });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', T.TABLE_RULES_SETTING, saved);
      await cleanup();
    });

    it('contador de ações: marca, troca, devolve e recomeça na rodada seguinte', async () => {
      const [A, AA] = await Promise.all(['combate/acoes-rules.js', 'combate/acoes-actions.js'].map(tk));
      await T.setTableRules({ actionCounter: true });
      const combat = await Combat.create({ scene: null });
      try {
        await combat.createEmbeddedDocuments('Combatant', [{ actorId: bia.id, initiative: 10 }]);
        await combat.startCombat();
        const c = combat.combatant, used = () => AA.turnActions(c).s.filter(x => x.on).map(A.slotLabel).join();
        await AA.markAction(c, 'attack');
        await AA.markAction(c, 'attack');
        assert.equal(used(), 'Padrão', 'dois ataques, uma ação');
        await AA.markAction(c, 'move');
        assert.equal(used(), 'Padrão,Movimento');
        const row = document.createElement('ol');
        row.innerHTML = `<li data-combatant-id="${c.id}"><div class="token-name"></div></li>`;
        AA.decorateTracker(row, combat);
        assert.lengthOf([...row.querySelectorAll('[aria-pressed="true"]')], 2);
        await combat.nextRound();
        assert.equal(used(), '', 'rodada nova');
      } finally { await combat.delete(); }
    });

    it('tabelas: 100 falhas críticas e efeito em toda combinação', () => {
      assert.lengthOf(C.FUMBLES, 100);
      for (let n = 1; n <= 100; n++) assert.ok(C.fumbleAt(n)?.text, `falha ${n}`);
      for (const col of Object.keys(C.DAMAGE_COLUMNS)) for (const part of Object.keys(C.PARTS)) for (let r = 0; r <= 5; r++) assert.isNotEmpty(C.critEffects(col, part, r), `${col} ${part} ${r}`);
      assert.isNull(C.resolveCritical({ crit: true }), 'crítico comum, sem a regra e sem mirar');
    });

    it('cartões de crítico e de falha crítica', async () => {
      const crit = await CA.postCritical(bia, { mirar: 'braco', tipos: ['corte'], mult: 3 });
      assert.equal(CA.hitCardOf(crit).rows[0].part, 'braco');
      const fumble = await CA.postFumble(bia, 50);
      assert.equal(CA.hitCardOf(fumble).rows[0].lines[0].n, 50);
    });

    it('morte: CD e resultados da tabela', () => {
      const s = M.fallDown(M.dyingState({}, 1));
      assert.equal(M.deathDC(s), 10);
      assert.equal(M.deathDC({ ...M.fallDown(s), testes: 2 }), 16);
      assert.deepEqual([0, 5, 9, 10, 15].map(n => M.deathOutcome(n, 10)), ['morre', 'lesao', 'continua', 'estavel', 'acorda']);
      assert.equal(M.dyingState({ cena: 1, quedas: 3 }, 2).quedas, 0, 'cena nova zera');
    });

    it('morte alternativa: para em 0 PV, cai inconsciente e o dano pede o teste', async () => {
      await T.setTableRules({ altDeath: true, injuries: 'lesao', defyDeath: false });
      await bia.update({ 'system.attributes.pv.value': 0 }, { [MA.OPT]: true });
      assert.isTrue(await MA.onDown(bia, { before: 8, after: -3 }));
      assert.equal(bia.system.attributes.pv.value, 0);
      assert.isTrue(bia.statuses.has('inconsciente'));
      assert.isTrue(await MA.onDown(bia, { before: 0, after: -3 }));
      assert.equal(last('morteCartao').flags['t20-toolkit'].morteCartao.cd, 10);
    });

    it('lesões: −2 por lesão, e a noite recupera', async () => {
      const base = bia.system.pericias.atle.value;
      await MA.setInjuries(bia, 2);
      assert.equal(bia.system.pericias.atle.value, base - 4);
      assert.equal(bia.effects.filter(e => e.flags['t20-toolkit']?.lesoes).length, 1, 'um efeito só, com contador');
      await MA.setInjuries(bia, M.healInjuries(MA.injuriesOf(bia), { care: true }));
      assert.equal(MA.injuriesOf(bia), 0);
      assert.equal(bia.system.pericias.atle.value, base);
    });

    it('Desafiando a Morte: fora da cena, ou +2 no limite de PM', async () => {
      await T.setTableRules({ altDeath: false, injuries: 'off', defyDeath: true });
      assert.isTrue(await MA.onDown(bia, { before: 5, after: -20, dead: true }));
      assert.isFalse(bia.statuses.has('morto'), 'não morre');
      assert.equal(MA.defyLimit(bia), 0);
      await MA.defyDeath(bia);
      assert.equal(MA.defyLimit(bia), 2);
    });

    it('oportunidade: quem provoca, alcance e usos', () => {
      assert.equal(O.provokes({ type: 'arma', system: { proposito: 'disparo' } }), 'distancia');
      assert.equal(O.provokes({ type: 'arma', system: { proposito: 'disparo' } }, ['Disparo Preciso']), '');
      assert.equal(O.provokes({ type: 'magia', system: { ativacao: { execucao: 'reaction' } } }), '');
      const sq = (x, y) => ({ x, y, w: 1, h: 1 }), enemy = [{ id: 'a', rect: sq(5, 5), reach: 1 }];
      assert.lengthOf(O.threatsAt(sq(6, 6), enemy), 1);
      assert.lengthOf(O.threatsAt(sq(7, 6), enemy), 0);
      assert.lengthOf(O.threatsLeft([sq(6, 6), sq(7, 6), sq(8, 6)], enemy), 1, 'saiu');
      assert.lengthOf(O.threatsLeft([sq(8, 6), sq(7, 6), sq(6, 6)], enemy), 0, 'só entrou');
      assert.deepEqual([4, 5, 11, 17].map(nd => O.attacksPerRound({ type: 'npc', nd })), [1, 2, 3, 4]);
    });

    it('masmorra: dado, tempo e cartão', async () => {
      assert.deepEqual(Object.keys(D.NOISES).map(D.noiseDie), [8, 6, 4, 3]);
      assert.equal(D.nightDie({ openings: 3 }), 3);
      const message = await DA.startDungeon([bia.uuid]);
      await DA.dungeonStep(message, { op: 'barulho', id: 'barulhento' });
      await DA.dungeonStep(message, { op: 'entrar' });
      const s = await DA.dungeonStep(message, { op: 'tempo', id: 'muitoLonga' });
      assert.equal(s.noise, 'padrao', 'volta ao padrão');
      assert.equal(s.due, 1, 'seis segmentos: uma cena');
    });

    it('papel: um por personagem, com o bônus na ficha', async () => {
      await T.setTableRules({ groupRoles: true, heroicGoals: true });
      const base = bia.system.pericias.inic.value;
      await PA.setRole(bia, 'xerife');
      assert.equal(bia.system.pericias.inic.value, base + 1);
      await PA.setRole(bia, 'advogado');
      assert.equal(bia.system.pericias.inic.value, base);
      await PA.setRole(bia, '');
      assert.equal(PA.roleOf(bia), '');
    });

    it('objetivo heroico: benefício uma vez por aventura e penalidade até o fim dela', async () => {
      // Os testes de morte a deixaram inconsciente: com Defesa 0, o sistema grava NaN.
      await bia.deleteEmbeddedDocuments('ActiveEffect', bia.effects.map(e => e.id));
      const base = bia.system.attributes.defesa.value;
      await PA.setGoal(bia, { tipo: 'salvacao', texto: 'Libertar o irmão' });
      await PA.goalBenefit(bia);
      assert.equal(bia.system.attributes.defesa.value, base + 2);
      assert.include(P.benefitBlock(PA.goalOf(bia)), 'já foi usado');
      await PA.goalPenalty(bia);
      assert.isTrue(bia.statuses.has('vulneravel'));
      await PA.endGoalAdventure(bia);
      assert.isFalse(bia.statuses.has('vulneravel'));
      assert.equal(P.benefitBlock(PA.goalOf(bia)), '');
    });

    it('itens inteligentes, maldições e estilos de jogo', async () => {
      const I = await tk('mestre/itens-rules.js'), X = await tk('mestre/itens-actions.js');
      const high = I.smartItem('artefato', n => n);
      assert.deepEqual([high.int, high.sab, high.car], [7, 8, 6], '18 dá +4');
      assert.equal(high.ego, 50, '20 + 21 dos atributos + 3 menores + 2 maiores (4) + telepatia (2)');
      const [sword] = await bia.createEmbeddedDocuments('Item', [{ name: 'Espada Estranha', type: 'arma' }]);
      await sword.update({ 'system.equipado': 1 });
      const base = bia.system.attributes.defesa.value;
      await X.curseItem(sword, 'temeraria');
      assert.equal(bia.system.attributes.defesa.value, base - 2);
      await X.liftCurses(sword);
      assert.equal(bia.system.attributes.defesa.value, base);
      assert.isTrue(T.stylePatch('tatica').rules.opportunity);
      assert.throws(() => T.stylePatch('outro'));
    });

    it('deus menor: recompensas, dádivas e efeito na ficha', async () => {
      const A = await tk('devocao/ascensao-rules.js'), X = await tk('devocao/ascensao-actions.js');
      const up = A.addRewards(A.normalizeDivine({ recompensas: 1 }), 2);
      assert.deepEqual([up.status, up.recompensas], [1, 1]);
      assert.match(A.giftBlock(up, 'aprimoramento'), /status divino 2/);
      assert.match(A.giftBlock({ ...up, natureza: 'item' }, 'semi'), /Só para/);
      assert.equal(A.divineChallenge(19).id, 'maldicao');
      assert.equal(A.foreignGod('Bofetada de Nimb', 'Khalmyr', ['Nimb', 'Khalmyr']), 'Nimb');
      assert.equal(A.foreignGod('Bofetada de Nimb', 'Nimb', ['Nimb', 'Khalmyr']), '');
      const base = bia.system.attributes.defesa.value;
      await X.saveDivine(bia, { status: 1, dadivas: [{ id: 'defesa' }] });
      assert.equal(bia.system.attributes.defesa.value, base + 2);
      await X.saveDivine(bia, { status: 0, dadivas: [] });
      assert.equal(bia.system.attributes.defesa.value, base);
    });

    it('perigos complexos divinos: evento, abrigo e perdões', async () => {
      const R = await tk('perigos/complexos-rules.js');
      let s = R.beginRound(R.startComplex('vento', [{ uuid: 'a', name: 'A' }], { d6: 4 }), () => 1).state;
      assert.equal(s.limit, 6);
      s = R.resolveRound(R.addPick(s, { uuid: 'a', action: 'abrigar', key: 'sobr', total: 25, natural: 10 })).state;
      assert.equal(R.beginRound(s, () => 1).effects[0].cd, 17, 'CD 22, com +5 do abrigo');
      s = R.startComplex('cataclismo', [{ uuid: 'a', name: 'A' }, { uuid: 'b', name: 'B' }], { d6: 3 });
      s = R.addPick(s, { uuid: 'a', action: 'aplacar', key: 'luta', total: 55, natural: 10 });
      assert.throws(() => R.addPick(s, { uuid: 'b', action: 'aplacar', key: 'luta', total: 55, natural: 10 }), /já foi usada/);
      assert.equal(R.resolveRound(s).state.pardons, 1);
    });

    it('pequenos luxos: preço e PM da ópera', async () => {
      const S = await tk('fabricacao/servicos-rules.js');
      assert.deepEqual(S.TREATS.map(t => S.serviceQuote('treat', { treat: t.id }).price), [10, 20, 300, 30, 200, 150, 20, 50]);
    });

    it('culinária: custo, CD, tempero e bônus fixos do prato', () => {
      const r = K.dishRecipe({ kind: 'prato', name: 'Assado de Carnes', price: 60, dc: 15 }, { spice: true });
      assert.deepEqual([r.dc, r.material, r.group], [30, 156, true]);
      assert.equal(K.dishChanges('Bolo de Cenoura', { plus: 1 })[0].value, '3');
      assert.equal(K.dishOf('Batata Ambiciosa').dc, 15, 'nome do sistema');
      assert.equal(K.spiceBenefit({ tempPV: 10 }).tempPV, 15);
    });
  });
}
