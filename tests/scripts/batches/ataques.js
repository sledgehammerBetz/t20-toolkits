/**
 * Ataques e dano por alvo (Fase 1): acerto contra a Defesa de cada alvo, crítico, dano aplicado pelo sistema
 * (RD por tipo) a partir do cartão, "Aplicar nos que acertaram" e queda a 0 PV.
 * Atacante: personagem de teste. Alvos: dois NPCs com 30 PV, Defesa 15 e 25; o primeiro tem RD 2.
 */
import { makeActor, classData, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function ataquesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Ataques e dano por alvo', function () {
    this.timeout(40000);
    let R, A, socket, heroi, npcs = [], tokens = [], saved = {};
    const pv = a => Number(a.system.attributes.pv.value);

    before(async () => {
      R = await tk('ataques/ataques-rules.js');
      A = await tk('ataques/ataques-actions.js');
      socket = await tk('core/socket.js');
      for (const k of [A.SETTING_ON, A.SETTING_APPLY, A.SETTING_DOWN, A.SETTING_NPC]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, A.SETTING_ON, 'auto');
      await game.settings.set(MODULE_ID, A.SETTING_APPLY, 'botao');
      await game.settings.set(MODULE_ID, A.SETTING_DOWN, true);
      await game.settings.set(MODULE_ID, A.SETTING_NPC, 'morto');
      heroi = await makeActor('Guerreira', { attrs: { for: 3, con: 2 }, items: [classData('Guerreiro', 3)] });
      await heroi.createEmbeddedDocuments('Item', [{ name: 'Espada de Teste', type: 'arma' }]);
      for (const [name, rd] of [['[Teste] Orc A', 2], ['[Teste] Orc B', 0]]) {
        const npc = await Actor.create({ name, type: 'npc', folder: heroi.folder?.id });
        await npc.update({ 'system.attributes.pv.max': 30, 'system.attributes.pv.value': 30, 'system.tracos.resistencias.dano.base': rd });
        npcs.push(npc);
      }
      const scene = canvas?.scene ?? game.scenes.viewed;
      if (scene) {
        const docs = await Promise.all(npcs.map((a, i) => a.getTokenDocument({ x: 100 + i * 200, y: 300, actorLink: true })));
        tokens = await scene.createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      const scene = canvas?.scene ?? game.scenes.viewed;
      // Sem o mapa desenhado, apagar o token dá erro na camada do canvas depois de apagar: não impede a limpeza.
      try { if (tokens.length && scene) await scene.deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => scene.tokens.has(id))); }
      catch (error) { console.warn('[T20 Toolkit] Teste de ataques: apagar tokens', error); }
      await cleanup();
    });

    it('acerto, crítico, RD e queda (regras puras)', () => {
      assert.isTrue(R.hitVerdict({ total: 15 }, 15).hit);
      assert.isFalse(R.hitVerdict({ total: 14 }, 15).hit);
      assert.isTrue(R.hitVerdict({ total: 22, critical: true }, 15).critical);
      assert.isFalse(R.hitVerdict({ total: 12, critical: true }, 15).critical);
      const parts = R.damageParts([{ total: 7, faces: 8, number: 1, options: { flavor: 'corte' } }, { operator: '+' }, { total: 3, options: {} }]);
      assert.strictEqual(R.estimateDamage(parts, 1, { dano: { value: 2 } }).damage, 8);
      assert.strictEqual(R.estimateDamage(parts, 1, { corte: { value: 0, imunidade: true } }).damage, 0);
      assert.strictEqual(R.estimateDamage(parts, 0.5, {}).damage, 5);
      assert.strictEqual(R.downTransition({ before: 3, after: 0, min: -10 }).state, 'caido');
      assert.strictEqual(R.downTransition({ before: -2, after: -10, min: -10 }).state, 'morto');
      assert.strictEqual(R.downTransition({ before: 3, after: 0, npc: true, npcMode: 'morto' }).state, 'morto');
      // Livro: a 0 PV ou menos, qualquer cura de 1+ PV estabiliza; estável, perder mais PV faz voltar a sangrar.
      assert.deepEqual(R.downTransition({ before: -4, after: -1, min: -10 }), { state: 'estabilizou', add: [], remove: ['sangrando'] });
      assert.deepEqual(R.downTransition({ before: -1, after: -3, min: -10 }), { state: 'sangrando', add: ['sangrando'], remove: [] });
      assert.isNull(R.downTransition({ before: -12, after: -14, min: -10 }), 'já morto: nada muda');
      assert.isNull(R.downTransition({ before: -1, after: -3, npc: true, npcMode: 'morto' }));
    });

    it('cartão por alvo: acerta a Defesa 15, erra a 25; o dano sai pelo sistema com a RD', async function () {
      if (tokens.length < 2) this.skip();
      // A ordem dos tokens criados não é garantida: cada um é achado pelo ator.
      const [ta, tb] = npcs.map(n => tokens.find(t => t.actorId === n.id));
      if (!ta || !tb) this.skip();
      const item = heroi.items.getName('Espada de Teste');
      const ataque = await new Roll('1d20 + 9', {}, { type: 'attack' }).evaluate();
      ataque.dice[0].results = [{ result: 10, active: true }];
      ataque._total = ataque._evaluateTotal();
      const dano = await new Roll('10[corte]', {}, { type: 'damage' }).evaluate();
      // A Defesa vale a gravada no cartão na hora da rolagem (15 e 25), não a de agora.
      const rows = [[ta, 15], [tb, 25]].map(([t, defesa]) => ({ id: t.id, uuid: t.uuid, name: t.name, actor: t.actor.uuid, player: false, defesa }));
      // Mesmo formato do cartão do sistema; os alvos vão prontos (o navegador de teste pode estar sem o mapa desenhado).
      const message = await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: heroi }), rolls: [ataque, dano],
        content: `<div class="tormenta20 chat-card item-card" data-actor-id="${heroi.id}" data-item-id="${item.id}">${item.name}</div>`,
        flags: { tormenta20: { itemData: item.system.toObject() }, [MODULE_ID]: { [A.ATTACK_FLAG]: { targets: rows } } }
      });
      const result = A.attackResult(message);
      assert.strictEqual(ataque.total, 19);
      assert.isTrue(result.find(r => r.id === ta.id).verdict.hit);
      assert.isFalse(result.find(r => r.id === tb.id).verdict.hit);
      assert.strictEqual(A.estimateFor(message, ta.actor, 1).damage, 8);
      const pa = pv(ta.actor), pb = pv(tb.actor);
      const n = await A.applyHits(message.id);
      assert.strictEqual(n, 1);
      await waitFor(() => pv(ta.actor) === pa - 8, { what: 'o dano com a RD 2' });
      assert.strictEqual(pv(tb.actor), pb);
      const card = A.attackCardOf(game.messages.get(message.id));
      assert.strictEqual(card.applied[ta.id].lost, 8);
      // Aplicar de novo o mesmo alvo não repete o dano.
      await socket.gmCall('ataques.aplicar', { messageId: message.id, targetId: ta.id, mult: 1 });
      assert.strictEqual(pv(ta.actor), pa - 8);
      // Metade no que errou, pelo botão.
      await A.applyToTarget(message.id, tb.id, 0.5);
      await waitFor(() => pv(tb.actor) === pb - 5, { what: 'a metade do dano' });
    });

    it('NPC a 0 PV morre; personagem a 0 PV fica inconsciente e sangrando, no mínimo morre', async function () {
      const orc = npcs[0];
      await orc.update({ 'system.attributes.pv.value': 0 });
      await waitFor(() => orc.statuses.has('morto'), { what: 'o NPC morto' });
      await heroi.update({ 'system.attributes.pv.value': 1 });
      await heroi.update({ 'system.attributes.pv.value': 0 });
      await waitFor(() => heroi.statuses.has('inconsciente') && heroi.statuses.has('sangrando'), { what: 'inconsciente e sangrando' });
      const min = Number(heroi.system.attributes.pv.min);
      if (!(min < 0)) this.skip();
      // Cura de 1 PV ainda a 0 PV ou menos: estabiliza (sai o sangrando, continua inconsciente).
      await heroi.update({ 'system.attributes.pv.value': -3 });
      await heroi.update({ 'system.attributes.pv.value': -2 });
      await waitFor(() => !heroi.statuses.has('sangrando'), { what: 'a cura estabilizar' });
      assert.isTrue(heroi.statuses.has('inconsciente'), 'estável continua inconsciente');
      // Estável, perder mais PV faz voltar a sangrar.
      await heroi.update({ 'system.attributes.pv.value': -4 });
      await waitFor(() => heroi.statuses.has('sangrando'), { what: 'voltar a sangrar' });
      await heroi.update({ 'system.attributes.pv.value': min });
      await waitFor(() => heroi.statuses.has('morto'), { what: 'o personagem morto' });
      await heroi.update({ 'system.attributes.pv.value': 5 });
      await waitFor(() => !heroi.statuses.has('sangrando') && !heroi.statuses.has('inconsciente'), { what: 'voltar a ter PV' });
    });
  });
}
