/**
 * Magias e PM (Fase 3): custo com aprimoramentos e limite por magia, área (tokens dentro do molde e alvos gravados no
 * cartão), efeitos aplicados nos alvos com o id da conjuração, conjurações ativas (Encerrar apaga os efeitos),
 * sustentadas (Pagar 1 PM, Encerrar, o aviso do sistema dá lugar ao cartão) e o Painel de Automações.
 * Conjurador: Arcanista 3 com 6 PM. Alvos: dois NPCs na cena, um perto e um longe.
 * Os cartões são montados como o sistema faz (o navegador de teste pode estar sem o mapa desenhado).
 */
import { makeActor, classData, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function conjuracaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Magias e PM', function () {
    this.timeout(40000);
    let R, M, P, maga, spell, sust, npcs = [], tokens = [], templates = [], saved = {};
    const pm = a => Number(a.system.attributes.pm.value);
    const scene = () => canvas?.scene ?? game.scenes.viewed;

    /** Cartão de item como o do sistema, com efeitos e os alvos gravados. */
    const castCard = (item, { effects = [], targets = [], rolls = [] } = {}) => ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: maga }), rolls,
      content: `<div class="tormenta20 chat-card item-card" data-actor-id="${maga.id}" data-item-id="${item.id}">${item.name}</div>`,
      flags: { tormenta20: { itemData: item.system.toObject(), effects }, [MODULE_ID]: { targets } }
    });

    before(async () => {
      R = await tk('magias/magias-rules.js');
      M = await tk('magias/magias-actions.js');
      P = await tk('poderes/painel-app.js');
      for (const k of [M.SETTING_PM, M.SETTING_AREA, M.SETTING_SUSTAIN, M.SETTING_EFFECTS]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, M.SETTING_SUSTAIN, 'cartao');
      await game.settings.set(MODULE_ID, M.SETTING_EFFECTS, true);
      await game.settings.set(MODULE_ID, M.SETTING_AREA, 'todos');
      maga = await makeActor('Maga da Fase 3', { attrs: { int: 3 }, items: [classData('Arcanista', 3)] });
      await maga.update({ 'system.attributes.pm.value': 6 });
      const created = await maga.createEmbeddedDocuments('Item', [
        { name: 'Teia de Teste', type: 'magia', system: { ativacao: { custo: 1 }, duracao: { units: 'round', value: 2 } } },
        { name: 'Chama Sustentada de Teste', type: 'magia', system: { ativacao: { custo: 1 }, duracao: { units: 'sust', value: 0 } } }
      ]);
      // A ordem devolvida nem sempre é a pedida: procura pelo nome.
      spell = created.find(i => i.name === 'Teia de Teste');
      sust = created.find(i => i.name === 'Chama Sustentada de Teste');
      for (const name of ['[Teste] Goblin Perto', '[Teste] Goblin Longe']) npcs.push(await Actor.create({ name, type: 'npc', folder: maga.folder?.id }));
      const s = scene();
      if (s) {
        const size = Number(s.grid.size) || 100;
        const docs = await Promise.all(npcs.map((a, i) => a.getTokenDocument({ x: size * (5 + i * 10), y: size * 5, actorLink: true })));
        tokens = await s.createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      const s = scene();
      try { if (templates.length && s) await s.deleteEmbeddedDocuments('MeasuredTemplate', templates.map(t => t.id).filter(id => s.templates.has(id))); }
      catch (error) { console.warn('[T20 Toolkit] Teste de magias: apagar moldes', error); }
      try { if (tokens.length && s) await s.deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => s.tokens.has(id))); }
      catch (error) { console.warn('[T20 Toolkit] Teste de magias: apagar tokens', error); }
      await cleanup();
    });

    it('custo com aprimoramentos, truque, metade e limite pelo nível (regras puras)', () => {
      assert.strictEqual(R.castCost({ base: 3, rows: [{ cost: '2', qty: 2 }], custoPM: 1 }).total, 8);
      assert.isTrue(R.castCost({ base: 1, rows: [{ cost: 'T', qty: 1 }] }).truque);
      assert.strictEqual(R.castCost({ base: 5, half: true }).total, 2);
      // Celebrar Ritual: T$ 10 por PM, limite dobrado; na regra opcional da 1ª edição, metade dos PM.
      assert.deepEqual(R.ritualPlan({ cost: 16 }), { pm: 16, tibares: 160 });
      assert.deepEqual(R.ritualPlan({ cost: 16, half: true }), { pm: 8, tibares: 160 });
      assert.isTrue(R.ritualCheck({ cost: 16, pm: 20, limit: 8, tibares: 160 }).ok);
      assert.isTrue(R.ritualCheck({ cost: 17, pm: 20, limit: 8 }).over);
      assert.isTrue(R.ritualCheck({ cost: 16, pm: 20, limit: 8, tibares: 100 }).poor);
      const c = R.pmCheck({ cost: 4, pm: 6, limit: 3 });
      assert.isTrue(c.over && !c.short && !c.ok);
      // Ameaças: limite de PM padrão = ND (fracionário vira 1); sem ND, sem limite.
      assert.strictEqual(R.pmLimit({ type: 'npc', level: 9 }), null);
      assert.strictEqual(R.pmLimit({ type: 'npc', nd: 7 }), 7);
      assert.strictEqual(R.pmLimit({ type: 'npc', nd: '1/2' }), 1);
      assert.strictEqual(R.pmLimit({ type: 'npc', nd: 'S+' }), 20);
      assert.include(R.pmCheck({ cost: 8, pm: 20, limit: 7, basis: R.limitBasis('npc') }).text, 'o ND');
      // Limite escrito na habilidade Magias vale mais que o ND (Ameaças de Arton p. 19).
      assert.strictEqual(R.writtenPmLimit('<p>Lança magias arcanas (CD 55, limite de PM 20).</p>'), 20);
      assert.isNull(R.writtenPmLimit('Aumenta seu limite de PM em +2.'));
      assert.strictEqual(R.pmLimit({ type: 'npc', nd: 7, written: 20 }), 20);
      assert.strictEqual(R.pmLimit({ type: 'npc', nd: 12, written: 9 }), 9);
      assert.strictEqual(R.pmLimit({ type: 'character', level: 5, written: 20 }), 5, 'personagem usa o nível');
      assert.include(R.limitBasis('npc', 20), 'Magias');
      // Só uma magia sustentada por vez (habilidades sustentadas não entram).
      const ativas = { a: { id: 'a', sustained: true, start: { tempo: 1 } }, b: { id: 'b', sustained: false, start: { tempo: 2 } }, c: { id: 'c', sustained: true, start: { tempo: 3 } } };
      assert.deepEqual(R.sustainedToReplace(ativas, 'c').map(x => x.id), ['a']);
      const circle = { t: 'circle', x: 0, y: 0, distance: 3 };
      assert.isTrue(R.tokenInTemplate(circle, { x: 100, y: -50, width: 1, height: 1 }, { size: 100, distance: 1.5 }));
      assert.isFalse(R.tokenInTemplate(circle, { x: 300, y: -50, width: 1, height: 1 }, { size: 100, distance: 1.5 }));
      const rec = R.castingRecord({ id: 'a', duracao: { units: 'round', value: 1 }, now: { combate: 'c', rodada: 1, turno: 2, cena: 1 } });
      assert.isFalse(R.castingExpired(rec, { combate: 'c', rodada: 2, turno: 1, cena: 1 }));
      assert.isTrue(R.castingExpired(rec, { combate: 'c', rodada: 2, turno: 2, cena: 1 }));
    });

    it('PM da ficha: o custo passa do limite (nível 3) e dos PM', () => {
      assert.isTrue(M.checkCost(maga, 3).ok);
      const r = M.checkCost(maga, 5);
      assert.isTrue(r.over, 'limite 3 por magia no nível 3');
      assert.strictEqual(r.limit, 3);
      const s = M.checkCost(maga, 7);
      if (game.settings.get('tormenta20', 'automaticManaSpend')) assert.isTrue(s.short, 'só 6 PM');
    });

    it('ameaça: o limite de PM por magia é o ND', async () => {
      const ameaca = npcs[0];
      const nd0 = ameaca.system.attributes.nd;
      try {
        await ameaca.update({ 'system.attributes.nd': 4 });
        const r = M.checkCost(ameaca, 5);
        assert.strictEqual(r.limit, 4);
        assert.isTrue(r.over, 'ND 4: limite 4 PM');
        assert.isFalse(M.checkCost(ameaca, 4).over);
      } finally { await ameaca.update({ 'system.attributes.nd': nd0 }); }
    });

    it('área: só o token dentro do molde entra, e os alvos vão para o cartão', async function () {
      const s = scene();
      if (tokens.length < 2 || !s) this.skip();
      const [perto, longe] = npcs.map(n => tokens.find(t => t.actorId === n.id));
      const size = Number(s.grid.size) || 100;
      let tpl;
      try {
        [tpl] = await s.createEmbeddedDocuments('MeasuredTemplate', [{ t: 'circle', x: perto.x + size / 2, y: perto.y + size / 2, distance: 3, user: game.user.id }]);
      } catch (error) { console.warn(error); this.skip(); }
      templates.push(tpl);
      const inside = M.tokensInTemplate(tpl).map(t => t.id);
      assert.include(inside, perto.id);
      assert.notInclude(inside, longe.id);
      const message = await castCard(spell);
      const n = await M.retargetFromArea(message, M.tokensInTemplate(tpl), tpl);
      assert.isAtLeast(n, 1);
      assert.include(game.messages.get(message.id).flags[MODULE_ID].targets, perto.uuid);
    });

    it('magia com duração: cartão e efeitos levam o id; aplicar nos alvos; Encerrar apaga tudo', async function () {
      const [perto] = npcs.map(n => tokens.find(t => t.actorId === n.id));
      if (!perto) this.skip();
      const effects = [[{ name: 'Preso na Teia de Teste', img: 'icons/svg/net.svg', changes: [], duration: { rounds: 2 }, flags: { tormenta20: { onuse: false } } }]];
      const message = await castCard(spell, { effects, targets: [perto.uuid] });
      const castId = message.flags[MODULE_ID][M.CAST_FLAG];
      assert.isString(castId, 'o cartão ganhou o id da conjuração');
      assert.strictEqual(message.flags.tormenta20.effects[0][0].flags[MODULE_ID][M.CAST_FLAG], castId);
      await waitFor(() => M.activeCastings(maga).some(c => c.id === castId), { what: 'o registro na ficha de quem lançou' });
      const n = await M.applyEffectsToTargets(message.id);
      assert.strictEqual(n, 1);
      const target = perto.actor;
      await waitFor(() => target.effects.some(e => e.flags?.[MODULE_ID]?.[M.CAST_FLAG] === castId), { what: 'o efeito no alvo' });
      assert.strictEqual(await M.applyEffectsToTargets(message.id), 0, 'não aplica duas vezes');
      const sections = P.sectionsFor(maga);
      assert.isTrue(sections.some(x => x.id === 'magias' && x.rows.some(r => r.key === `magia.${castId}`)), 'Painel lista a magia');
      await M.endCasting(maga, castId);
      await waitFor(() => !target.effects.some(e => e.flags?.[MODULE_ID]?.[M.CAST_FLAG] === castId), { what: 'o efeito sair do alvo' });
      assert.isFalse(M.activeCastings(maga).some(c => c.id === castId));
    });

    it('sustentada: Pagar 1 PM gasta e marca; Encerrar tira; o aviso do sistema não aparece', async () => {
      const message = await castCard(sust);
      const castId = message.flags[MODULE_ID][M.CAST_FLAG];
      await waitFor(() => M.activeCastings(maga).some(c => c.id === castId && c.sustained), { what: 'a sustentada na ficha' });
      assert.isTrue(M.sustainedOf(maga).some(i => i.id === castId));
      const card = await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: maga }), content: '<div class="t20tk-sust"></div>',
        flags: { [MODULE_ID]: { [M.SUSTAIN_FLAG]: { actor: maga.uuid, name: maga.name, round: 1, items: [{ id: castId, name: sust.name }] } } }
      });
      const before = pm(maga);
      assert.strictEqual(await M.sustain(card.id, castId, 'pagar'), 'paid');
      await waitFor(() => pm(maga) === before - 1, { what: '1 PM gasto' });
      assert.strictEqual(M.sustainCardOf(game.messages.get(card.id)).items[0].state, 'paid');
      assert.strictEqual(await M.sustain(card.id, castId, 'pagar'), 'paid', 'não cobra duas vezes');
      assert.strictEqual(pm(maga), before - 1);
      const card2 = await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: maga }), content: '<div class="t20tk-sust"></div>',
        flags: { [MODULE_ID]: { [M.SUSTAIN_FLAG]: { actor: maga.uuid, name: maga.name, round: 2, items: [{ id: castId, name: sust.name }] } } }
      });
      assert.strictEqual(await M.sustain(card2.id, castId, 'encerrar'), 'ended');
      await waitFor(() => !M.activeCastings(maga).some(c => c.id === castId), { what: 'a sustentada encerrada' });
      const reminder = await ChatMessage.create({ content: 'Sustentar Magia' });
      assert.notOk(reminder, 'o aviso do sistema dá lugar ao cartão do Toolkit');
    });

    it('só uma magia sustentada: lançar outra encerra a anterior', async () => {
      const first = await castCard(sust);
      const id1 = first.flags[MODULE_ID][M.CAST_FLAG];
      await waitFor(() => M.activeCastings(maga).some(c => c.id === id1), { what: 'a primeira sustentada na ficha' });
      const second = await castCard(sust);
      const id2 = second.flags[MODULE_ID][M.CAST_FLAG];
      await waitFor(() => M.activeCastings(maga).some(c => c.id === id2), { what: 'a segunda sustentada na ficha' });
      await waitFor(() => !M.activeCastings(maga).some(c => c.id === id1), { what: 'a primeira encerrar' });
      assert.deepEqual(M.activeCastings(maga).filter(c => c.sustained).map(c => c.id), [id2]);
      await M.endCasting(maga, id2);
      await waitFor(() => !M.activeCastings(maga).some(c => c.id === id2), { what: 'limpar a segunda' });
    });

    it('conjurar em dificuldade: CD por condição e armadura, e o cartão dos testes (JdA p. 170–171)', async () => {
      const D = await tk('magias/dificil-rules.js');
      const A = await tk('magias/dificil-actions.js');
      assert.deepEqual(D.castChecks({ cost: 3, statuses: ['caido'] }).map(c => [c.skill, c.dc]), [['vont', 18]]);
      assert.deepEqual(D.castChecks({ cost: 3, statuses: ['caido', 'agarrado'] }).map(c => c.dc), [23], 'vale só a pior condição');
      assert.deepEqual(D.castChecks({ cost: 1, arcane: true, armor: 'pesada', penalty: 5 }).map(c => [c.skill, c.dc, c.mod]), [['mist', 21, -5]]);
      assert.isEmpty(D.castChecks({ cost: 1, arcane: true, armor: 'leve', bard: true }), 'bardo de armadura leve');
      assert.isEmpty(D.castChecks({ cost: 1, arcane: true, armor: 'pesada', exempt: true }));
      await maga.toggleStatusEffect('caido', { active: true });
      try {
        const card = await A.askCastChecks(maga, spell, { flags: { tormenta20: { itemData: { ativacao: { custo: 1 } } } } });
        assert.exists(card, 'caída: o cartão sai');
        const next = await A.rollCastCheck(card.id, 'concentracao', { shiftKey: true });
        assert.include(['perdida', 'lancada'], D.castOutcome(next));
      } finally { await maga.toggleStatusEffect('caido', { active: false }); }
    });

    it('Painel de Automações abre com a ficha', async () => {
      const app = await P.openPainel({ actor: maga });
      await waitFor(() => app.rendered, { what: 'o painel' });
      await app.close();
    });
  });
}
