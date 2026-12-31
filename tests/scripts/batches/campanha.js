/**
 * Regras de campanha das Jornadas Heroicas: contadores da aventura, atividades na cidade, grupo unido, batalhas e
 * época da campanha.
 */
import { tk, makeActor, cleanup, openApp, waitFor } from '../helpers.js';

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

    it('batalha: Lobos Solitários guarda a posição de cada herói de uma rodada para a outra', async () => {
      const outro = await makeActor('Batedor'), TR = await tk('core/table-rules.js'), old = TR.getTableRules().battleLone;
      await TR.setTableRules({ battleLone: true });
      const message = await B.startBattle([ana.uuid, outro.uuid], { limit: 99 });
      try {
        await B.battleEvent(message, { pos: { [ana.uuid]: 0, [outro.uuid]: 2 } });
        assert.equal(BR.positionText(B.battleOf(message)), 'Acampamento e Front');
        await B.battleRound(message, { groups: [{}, {}] });
        const s = B.battleOf(message);
        assert.equal(s.round, 2);
        assert.deepEqual([BR.positionOf(s, ana.uuid), BR.positionOf(s, outro.uuid)], [0, 2]);
        await B.battleEvent(message, { pos: { [ana.uuid]: 1, [outro.uuid]: 3 } });
        assert.equal(BR.positionText(B.battleOf(message)), 'Retaguarda e Atrás das linhas inimigas');
      } finally { await message.delete(); await TR.setTableRules({ battleLone: old }); }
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

    it('batalha: a chance de cada rodada segue a diferença de Guerra', () => {
      assert.deepEqual(BR.roundOdds(0), { win: 48, tie: 5, lose: 48 });
      assert.equal(BR.roundOdds(20).win, 100);
      assert.equal(BR.roundOdds(-20).win, 0);
    });

    it('batalha: do começo ao fim pela janela', async () => {
      const app = await openApp(() => B.openBattle([ana.uuid]), { selector: '.t20tk-bt' });
      const q = s => app.element.querySelector(s), type = (name, value) => { const f = q(`[name="${name}"]`); if (f.type === 'checkbox') f.checked = value; else f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); };
      try {
        assert.equal(q(`[data-action="hero"][data-uuid="${ana.uuid}"]`)?.getAttribute('aria-pressed'), 'true', 'a heroína já vem marcada');
        q('[data-action="size"][data-size="escaramuca"]').click();
        await waitFor(() => q('[data-size="escaramuca"][aria-pressed="true"]'), { what: 'o tamanho escolhido' });
        q('[data-action="factor"][data-side="aliados"][data-factor="numero"][data-value="10"]').click();
        await waitFor(() => q('[data-side="aliados"][data-factor="numero"][data-value="10"][aria-pressed="true"]'), { what: 'a vantagem escolhida' });
        type('aliados.guerra', '90');
        type('inimigos.nome', 'Puristas');
        assert.include(q('[data-bt-odds]').textContent, '100%', 'o resumo muda ao digitar');
        q('[data-action="begin"]').click();
        await waitFor(() => q('.t20tk-bt-track'), { what: 'a escolha da posição' });
        const message = app.message, state = () => B.battleOf(message);
        assert.include(state(), { size: 'escaramuca' });
        assert.include(state().aliados, { guerra: 90, mod: 10 });
        assert.isTrue(q('[data-pos="3"]').disabled, 'só avança uma posição por rodada');
        q('[data-action="place"][data-pos="2"]').click();
        await waitFor(() => q('[data-pos="2"][aria-pressed="true"]'), { what: 'a posição escolhida' });
        q('[data-action="draw"]').click();
        await waitFor(() => q('.t20tk-bt-event'), { what: 'o evento' });
        assert.equal(state().pos, 2);
        type('banner', true);
        assert.match(q('[data-bt-bonus]').textContent, /\+[2-9]/, 'o estandarte já conta no bônus');
        q('[data-action="endRound"]').click();
        await waitFor(() => q('.t20tk-bt-end'), { what: 'o fim' });
        assert.include(q('.t20tk-bt-end').textContent, 'Vitória: Aliados');
        await message.delete();
      } finally { await app.close(); }
    });

    it('Cenas de aventura: todas têm destino, dizem quando usar e retomam a batalha', async () => {
      const S = await tk('jornada/cenas-rules.js');
      for (const x of S.SCENES) assert.isTrue(S.SCENE_GROUPS.some(g => g.id === x.group) && !!x.when && !!x.gives, x.id);
      assert.equal(S.sceneMissing('batalha', 0), '');
      assert.match(S.sceneMissing('perseguicao', 1), /2 participantes/);
      const rows = [{ uuid: 'a', kind: 'character', player: true }, { uuid: 'b', kind: 'character' }, { uuid: 'c', kind: 'npc' }];
      assert.deepEqual(S.defaultCast(rows), ['a']);
      assert.deepEqual(S.defaultCast(rows, ['c', 'z']), ['c']);
      const message = await B.startBattle([ana.uuid], { title: 'Batalha de teste' });
      const app = await openApp(() => game.t20Toolkit.cenas.open(), { selector: '.t20tk-jo' });
      try {
        assert.lengthOf(app.element.querySelectorAll('[data-action="startScene"]'), S.SCENES.length);
        app.element.querySelector(`[data-action="resume"][data-id="${message.id}"]`).click();
        const battle = await waitFor(() => { const w = foundry.applications.instances.get('t20tk-batalha'); return w?.rendered && w.messageId === message.id ? w : null; }, { what: 'a batalha retomada' });
        await battle.close();
      } finally { await app.close(); await message.delete(); }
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
