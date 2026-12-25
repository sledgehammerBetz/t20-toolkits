/**
 * Condições (Fase 2): duração lida do texto, aplicar com duração em rodadas e dias, imunidade do sistema e
 * temporária, durações que acabam sozinhas e o cartão do início do turno (Em Chamas aplica a rolagem do sistema,
 * Sangrando pede Constituição CD 15, Confuso rola a tabela).
 * Personagem: Aventureira. NPC na cena com 40 PV.
 */
import { makeActor, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function condicoesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Condições', function () {
    this.timeout(60000);
    let R, A, socket, ev, ana, npc, tokens = [], saved = {};
    const scene = () => canvas?.scene ?? game.scenes.viewed ?? null;
    const tokenOf = actor => scene()?.tokens.find(t => t.actorId === actor.id) ?? null;
    const pv = a => Number(a.system.attributes.pv.value);

    /** Combate com a Aventureira (age primeiro) e o NPC. */
    async function makeCombat() {
      const combat = await Combat.create({ scene: scene().id, active: true });
      await combat.createEmbeddedDocuments('Combatant', [
        { tokenId: tokenOf(ana).id, sceneId: scene().id, actorId: ana.id, initiative: 20 },
        { tokenId: tokenOf(npc).id, sceneId: scene().id, actorId: npc.id, initiative: 10 }
      ]);
      await combat.startCombat();
      return combat;
    }

    before(async () => {
      R = await tk('condicoes/condicoes-rules.js');
      A = await tk('condicoes/condicoes-actions.js');
      socket = await tk('core/socket.js');
      ev = await tk('core/events.js');
      for (const k of [A.SETTING_TURN, A.SETTING_DAMAGE, A.SETTING_DURATION]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, A.SETTING_TURN, 'auto');
      await game.settings.set(MODULE_ID, A.SETTING_DAMAGE, 'botao');
      await game.settings.set(MODULE_ID, A.SETTING_DURATION, true);
      ana = await makeActor('Aventureira');
      npc = await Actor.create({ name: '[Teste] Brutamontes', type: 'npc', folder: ana.folder?.id });
      await npc.update({ 'system.attributes.pv.max': 40, 'system.attributes.pv.value': 40 });
      if (scene()) {
        const docs = await Promise.all([ana, npc].map((a, i) => a.getTokenDocument({ x: 100 + i * 200, y: 100, actorLink: true })));
        tokens = await scene().createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      for (const c of game.combats.filter(c => c.combatants.some(x => [ana?.id, npc?.id].includes(x.actorId)))) await c.delete();
      try { if (tokens.length && scene()) await scene().deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => scene().tokens.has(id))); }
      catch (error) { if (canvas?.ready) throw error; }
      await cleanup();
    });

    it('lê durações, confere fim de duração e a tabela do Confuso (regras puras)', () => {
      assert.deepEqual(R.parseDuration('1d4 rodadas'), { type: 'rodadas', formula: '1d4' });
      assert.deepEqual(R.parseDuration('1 dia'), { type: 'dia', n: 1 });
      assert.deepEqual(R.parseDuration('cena'), { type: 'cena' });
      assert.deepEqual(R.parseDuration('até o fim do seu próximo turno'), { type: 'turno', at: 'end' });
      assert.isNull(R.parseDuration('quando a lua cair'));
      const d = { combat: 'c', rounds: 1, turns: 0, startRound: 1, startTurn: 1 };
      assert.isFalse(R.durationExpired(d, { combat: 'c', round: 2, turn: 0 }));
      assert.isTrue(R.durationExpired(d, { combat: 'c', round: 2, turn: 1 }));
      assert.isFalse(R.durationExpired({ rounds: 999, combat: 'c', startRound: 1 }, { combat: 'c', round: 50 }), '999 rodadas do sistema = sem duração');
      assert.isTrue(R.confusedResult(6).ends);
      assert.isFalse(R.confusedResult(2).ends);
      assert.isTrue(R.confusedResult(1).direction, '1: direção sorteada no 1d8');
      assert.deepEqual(R.TURN_RULES.sangrando.test, { kind: 'atributo', key: 'con', label: 'Constituição', cd: 15 });
      assert.deepEqual(R.TURN_RULES.sangrando.stabilize, { kind: 'pericia', key: 'cura', label: 'Cura', cd: 15 });
      assert.lengthOf(R.SYSTEM_CONDITIONS, 38);
      for (const id of Object.keys(R.TURN_RULES).filter(k => k !== 'eletrificado')) assert.isOk(CONFIG.statusEffects.find(s => s.id === id), `${id} existe no sistema`);
    });

    it('imunidade do sistema e imunidade temporária (por cena) barram a condição', async () => {
      await npc.update({ 'system.tracos.ic.value': ['medo'] });
      const r = await game.t20Toolkit.condicoes.aplicar(npc, 'abalado');
      assert.strictEqual(r.immune, 'sistema');
      await npc.update({ 'system.tracos.ic.value': [] });
      await game.t20Toolkit.condicoes.imunizar(npc, 'abalado', { per: 'cena' });
      assert.isTrue(await game.t20Toolkit.condicoes.imune(npc, 'abalado'));
      assert.strictEqual((await game.t20Toolkit.condicoes.aplicar(npc, 'abalado')).immune, 'temporaria');
      await ev.endScene();
      await waitFor(async () => !(await game.t20Toolkit.condicoes.imune(npc, 'abalado')), { what: 'a cena nova zerar a imunidade' });
      const ok = await game.t20Toolkit.condicoes.aplicar(npc, 'abalado');
      assert.isTrue(ok.applied);
      assert.isTrue(npc.statuses.has('abalado'));
      assert.strictEqual(await game.t20Toolkit.condicoes.remover(npc, 'abalado'), 1);
      assert.isFalse(npc.statuses.has('abalado'));
    });

    it('condição de 1 dia acaba quando passa o dia', async () => {
      const r = await game.t20Toolkit.condicoes.aplicar(npc, 'fatigado', { duracao: '1 dia' });
      assert.isTrue(r.applied);
      const effect = npc.effects.find(e => e.statuses.has('fatigado'));
      assert.strictEqual(effect.getFlag(MODULE_ID, A.DAY_FLAG), ev.clock().dia + 1);
      assert.isFalse(effect.getFlag('tormenta20', 'durationScene'));
      await ev.passDays(1);
      await waitFor(() => !npc.effects.some(e => e.statuses.has('fatigado')), { what: 'o fatigado sair no dia seguinte' });
    });

    it('condição de 1 rodada no combate acaba no mesmo ponto da rodada seguinte', async function () {
      if (!scene() || tokens.length < 2) this.skip();
      const combat = await makeCombat();
      try {
        const r = await game.t20Toolkit.condicoes.aplicar(npc, 'vulneravel', { duracao: '1 rodada' });
        assert.isTrue(r.applied);
        const effect = npc.effects.find(e => e.statuses.has('vulneravel'));
        assert.strictEqual(effect.duration.rounds, 1);
        assert.strictEqual(effect._source.duration.combat, combat.id);
        await combat.nextTurn();
        await new Promise(res => { setTimeout(res, 600); });
        assert.isTrue(npc.effects.some(e => e.statuses.has('vulneravel')), 'ainda na rodada 1');
        await combat.nextTurn();
        await waitFor(() => !npc.effects.some(e => e.statuses.has('vulneravel')), { what: 'o vulnerável sair na rodada 2' });
        // Efeito criado à mão com rodadas ganha o início do combate.
        const [manual] = await npc.createEmbeddedDocuments('ActiveEffect', [{ name: '[Teste] Bênção curta', duration: { rounds: 2 } }]);
        assert.strictEqual(manual._source.duration.startRound, combat.round);
        // "Até o início do seu próximo turno" usa a marca de core/expiry.js.
        await game.t20Toolkit.condicoes.aplicar(npc, 'desprevenido', { duracao: 'até o início do seu próximo turno', turnoDe: ana });
        assert.isOk(npc.effects.find(e => e.statuses.has('desprevenido'))?.getFlag(MODULE_ID, 'expira'));
      } finally { await combat.delete(); }
      await waitFor(() => !npc.effects.some(e => e.name === '[Teste] Bênção curta'), { what: 'o fim do combate apagar o efeito de rodadas' });
    });

    it('início do turno: Em Chamas aplica a rolagem do sistema, Sangrando pede Constituição, Confuso rola a tabela', async function () {
      if (!scene() || tokens.length < 2) this.skip();
      await npc.update({ 'system.attributes.pv.value': 40 });
      for (const id of ['emchamas', 'sangrando', 'confuso']) await npc.toggleStatusEffect(id, { active: true });
      const combat = await makeCombat();
      try {
        const before = game.messages.size;
        await combat.nextTurn();
        const card = await waitFor(() => game.messages.contents.slice(before).find(m => A.turnCardOf(m)?.actor === npc.uuid), { what: 'o cartão do início do turno' });
        const c = A.turnCardOf(card);
        assert.sameMembers(c.items.map(i => i.id), ['emchamas', 'sangrando', 'confuso']);
        const conf = c.items.find(i => i.id === 'confuso');
        assert.isAtLeast(conf.result.n, 1);
        assert.strictEqual(conf.done === 'acabou', conf.result.n === 6);
        // Em Chamas: a rolagem do sistema (combat.mjs) é a que vale.
        const sys = await waitFor(() => game.messages.contents.slice(before).find(m => m.rolls?.[0]?.options?.flavor === 'Em Chamas'), { what: 'a rolagem de Em Chamas do sistema' });
        const p0 = pv(npc);
        const res = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'emchamas', action: 'dano' });
        assert.strictEqual(res.roll, sys.id, 'usou a rolagem do sistema, sem rolar outra');
        assert.isFalse(res.rolled);
        assert.strictEqual(pv(npc), p0 - sys.rolls[0].total);
        // Sangrando: passou no teste, estanca.
        const r2 = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'sangrando', action: 'teste', total: 18, natural: 12 });
        assert.strictEqual(r2.done, 'passou');
        await waitFor(() => !npc.statuses.has('sangrando'), { what: 'o sangrando sair' });
        const done = A.turnCardOf(game.messages.get(card.id));
        assert.strictEqual(done.items.find(i => i.id === 'emchamas').done, 'dano');
        // Apagar o fogo tira a condição.
        await game.t20Toolkit.condicoes.remover(npc, 'emchamas');
        assert.isFalse(npc.statuses.has('emchamas'));
      } finally {
        await combat.delete();
        for (const id of ['emchamas', 'sangrando', 'confuso']) if (npc.statuses.has(id)) await npc.toggleStatusEffect(id, { active: false });
      }
    });

    it('Sangrando: quem falha perde a rolagem do sistema e continua sangrando', async function () {
      if (!scene() || tokens.length < 2) this.skip();
      await npc.update({ 'system.attributes.pv.value': 40 });
      await npc.toggleStatusEffect('sangrando', { active: true });
      const combat = await makeCombat();
      try {
        const before = game.messages.size;
        await combat.nextTurn();
        const card = await waitFor(() => game.messages.contents.slice(before).find(m => A.turnCardOf(m)?.actor === npc.uuid), { what: 'o cartão do início do turno' });
        const sys = await waitFor(() => game.messages.contents.slice(before).find(m => m.rolls?.[0]?.options?.flavor === 'Sangrando'), { what: 'a rolagem de Sangrando do sistema' });
        const r = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'sangrando', action: 'teste', total: 3, natural: 3 });
        assert.strictEqual(r.done, 'falhou');
        assert.strictEqual(pv(npc), 40 - sys.rolls[0].total);
        assert.isTrue(npc.statuses.has('sangrando'));
        const again = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'sangrando', action: 'teste', total: 30, natural: 15 });
        assert.strictEqual(again.done, 'falhou', 'o mesmo turno não resolve duas vezes');
      } finally {
        await combat.delete();
        if (npc.statuses.has('sangrando')) await npc.toggleStatusEffect('sangrando', { active: false });
      }
    });

    it('Sangrando: Cura (CD 15) de outra criatura estabiliza; falhar não muda nada', async function () {
      if (!scene() || tokens.length < 2) this.skip();
      await npc.update({ 'system.attributes.pv.value': 40 });
      await npc.toggleStatusEffect('sangrando', { active: true });
      const combat = await makeCombat();
      try {
        const before = game.messages.size;
        await combat.nextTurn();
        const card = await waitFor(() => game.messages.contents.slice(before).find(m => A.turnCardOf(m)?.actor === npc.uuid), { what: 'o cartão do início do turno' });
        const miss = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'sangrando', action: 'cura', total: 9, natural: 9, healer: ana.uuid });
        assert.isTrue(miss.failed);
        assert.isTrue(npc.statuses.has('sangrando'), 'falhou na Cura: continua sangrando');
        assert.isNull(A.turnCardOf(game.messages.get(card.id)).items.find(i => i.id === 'sangrando').done, 'dá para tentar de novo');
        const hit = await socket.gmCall('condicoes.turno', { messageId: card.id, id: 'sangrando', action: 'cura', total: 16, natural: 11, healer: ana.uuid });
        assert.strictEqual(hit.done, 'estabilizou');
        await waitFor(() => !npc.statuses.has('sangrando'), { what: 'a Cura estancar' });
        assert.strictEqual(A.turnCardOf(game.messages.get(card.id)).items.find(i => i.id === 'sangrando').done, 'estabilizou');
      } finally {
        await combat.delete();
        if (npc.statuses.has('sangrando')) await npc.toggleStatusEffect('sangrando', { active: false });
      }
    });

    it('efeito sem a marca do sistema: o novo já nasce com ela; o antigo é corrigido', async () => {
      const [e] = await npc.createEmbeddedDocuments('ActiveEffect', [{ name: '[Teste] Sem marca' }]);
      assert.isOk(e._source.flags?.tormenta20, 'efeito novo ganha flags.tormenta20');
      await e.update({ 'flags.-=tormenta20': null });
      assert.notOk(npc.effects.get(e.id)._source.flags?.tormenta20);
      assert.isAtLeast(await A.fixMissingSystemFlags(), 1);
      assert.isOk(npc.effects.get(e.id)._source.flags?.tormenta20);
      await e.delete();
    });

    it('API lista as condições de turno e os ganchos', async () => {
      assert.includeMembers((await game.t20Toolkit.condicoes.turno()).map(t => t.id), ['emchamas', 'sangrando', 'confuso']);
      assert.includeMembers((await game.t20Toolkit.condicoes.eventos()).map(e => e.gancho), ['t20Toolkit.conditionApplied', 't20Toolkit.effectsExpired']);
    });
  });
}
