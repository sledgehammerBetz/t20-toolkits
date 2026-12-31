/**
 * Regras de campanha das Jornadas Heroicas: contadores da aventura, atividades na cidade, grupo unido, batalhas e
 * época da campanha.
 */
import { tk, makeActor, cleanup } from '../helpers.js';

export function campanhaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Jornadas Heroicas', function () {
    this.timeout(60000);
    let T, C, R, B, BR, saved, savedCounters, ana;
    before(async () => {
      T = await tk('core/table-rules.js');
      C = await tk('campanha/campanha-actions.js');
      R = await tk('campanha/campanha-rules.js');
      B = await tk('campanha/batalha-actions.js');
      BR = await tk('campanha/batalha-rules.js');
      saved = T.getTableRules();
      savedCounters = game.settings.get('t20-toolkit', 'contadores');
      await T.setTableRules({ ...saved, cityActivities: true, groupUnity: true });
      ana = await makeActor('Teste Jornadas', { attrs: { con: 1 } });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'contadores', savedCounters);
      await T.setTableRules(saved);
      await cleanup();
    });

    it('contador: cria, muda, para em zero e apaga', async () => {
      const list = await C.addCounter({ ...R.LAW_AND_ORDER, nome: 'Contador de teste', valor: 2, publico: false });
      const { id } = list.at(-1), now = () => C.counterList().find(c => c.id === id);
      await C.changeCounter(id, -5);
      assert.equal(now().valor, 0);
      await C.removeCounter(id);
      assert.isUndefined(now());
    });

    it('atividade: cobra, dá o bônus até o fim da aventura e só uma por dia', async () => {
      await ana.update({ 'system.dinheiro.tp': 500 });
      const before = ana.system.atributos.con.value;
      await C.doActivity(ana, 'hynne', { free: true });
      assert.equal(ana.system.atributos.con.value, before + 2);
      let error = null;
      await C.doActivity(ana, 'corrida', { free: true }).catch(e => { error = e; });
      assert.isOk(error, 'segunda no mesmo dia');
      await (await tk('fabricacao/entreaventuras-actions.js')).clearPunishments(ana);
      assert.equal(ana.system.atributos.con.value, before);
    });

    it('atividades: todas as chaves existem na ficha', () => {
      for (const id of Object.keys(R.ACTIVITIES)) for (const [key] of R.activityChanges(id, R.activityPicks(id)[0])) {
        assert.isTrue(foundry.utils.hasProperty(ana, key.replace(/\.bonus$/, '')), `${id}: ${key}`);
      }
    });

    it('batalha: evento, rodada e pontos de vitória', async () => {
      const message = await B.startBattle([ana.uuid], { size: 'escaramuca', aliados: { guerra: 100 }, inimigos: { guerra: 0 } });
      const drawn = await B.battleEvent(message, { pos: 1 });
      assert.isTrue(BR.EVENTS.some(e => e.id === drawn.event));
      const s = await B.battleRound(message, { damage: 0 });
      assert.isAtLeast(s.aliados.pontos, 10);
      assert.match(s.ended, /destruído/);
      await message.delete();
    });

    it('batalha: tabela do exército, pontos iniciais e bônus de uma rodada', async () => {
      const message = await B.startBattle([ana.uuid], { limit: 15, exercito: '1d6 | Inimigo | Def\n1-5 | Goblin | 13 | Fort +2 | Adagas +7\n6 | Sargento | 24', aliados: { guerra: 50 }, inimigos: { guerra: 0, pontos: -1 } });
      const drawn = await B.battleEvent(message, { pos: 1 });
      assert.equal(BR.armyDie(drawn.exercito), 6);
      assert.equal(!!BR.enemyOf(drawn, drawn.enemy), BR.needsEnemy(drawn.event));
      const s = await B.battleRound(message, { damage: 0, foeMod: '1d6+200' });
      assert.equal(s.aliados.pontos, 0, 'o bônus da rodada virou o teste');
      assert.isAtLeast(s.inimigos.pontos, 14);
      assert.equal(s.inimigos.guerra, 0, 'não fica para a próxima');
      await message.delete();
    });

    it('batalha: desistência encerra com as baixas', async () => {
      const message = await B.startBattle([ana.uuid], { inimigos: { nome: 'Puristas' }, aliados: { pontos: 4 } }), before = game.messages.size;
      const s = await B.endBattle(message, 'inimigos');
      assert.match(s.ended, /Puristas: o exército desistiu/);
      assert.equal(game.messages.size, before + 1);
      assert.include(game.messages.contents.at(-1).content, '20% de baixas');
      await message.delete();
    });

    it('batalha: Lobos Solitários movem a posição mostrada; a tabela com furo avisa', () => {
      const s = BR.normalizeBattle({ uuids: ['a', 'b'] });
      assert.equal(BR.positionText(BR.drawLoneEvents(s, { where: { a: 2, b: 2 }, naturals: [10] })), 'Front');
      assert.equal(BR.positionText(BR.drawLoneEvents(s, { where: { a: 0, b: 2 }, naturals: [10, 10] })), 'Acampamento e Front');
      assert.throws(() => BR.parseArmy('1 | Goblin\n3 | Sargento'), /pulam/);
    });

    it('dano médio: o crítico só multiplica o dado da arma', () => {
      assert.equal(BR.averageDamage('2d10+25', 3), 55);
      assert.equal(BR.averageDamage('1d8+3+1d6[fogo]', 2), 14);
      assert.equal(BR.averageDamage('1d8+3+1d6[danoMultiplicavel]', 2), 17);
    });

    it('época da campanha: Keenn entra e Arsenal sai', async () => {
      const G = await tk('core/gods.js'), P = await tk('core/granted-powers.js'), rules = { epoch: 'guerra' };
      const gods = G.godsOfEpoch(P.MAJOR_GODS, rules);
      assert.include(gods, 'Keenn');
      assert.notInclude(gods, 'Arsenal');
      assert.equal(G.devotionCheck({ god: 'Glórienn', race: 'Humano', rules: { epoch: 'libertacao' } }).level, 'block');
    });
  });
}
