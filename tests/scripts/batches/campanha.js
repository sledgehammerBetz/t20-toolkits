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

    it('época da campanha: Keenn entra e Arsenal sai', async () => {
      const G = await tk('core/gods.js'), P = await tk('core/granted-powers.js'), rules = { epoch: 'guerra' };
      const gods = G.godsOfEpoch(P.MAJOR_GODS, rules);
      assert.include(gods, 'Keenn');
      assert.notInclude(gods, 'Arsenal');
      assert.equal(G.devotionCheck({ god: 'Glórienn', race: 'Humano', rules: { epoch: 'libertacao' } }).level, 'block');
    });
  });
}
