/**
 * Testes de perícia e atributo (fase 1): resistência pedida aos alvos com a CD do item, consequência (dano inteiro,
 * metade, efeitos) e teste oposto (empate pelo bônus, rolar de novo).
 * Personagem: Maga 6 com Int 4 (CD 10 + 3 + 4 = 17). Alvos: dois NPCs na cena com 40 PV.
 */
import { makeActor, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function testesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Testes de perícia e atributo', function () {
    this.timeout(40000);
    let R, A, socket, maga, npcs = [], tokens = [], saved = {};

    before(async () => {
      R = await tk('testes/testes-rules.js');
      A = await tk('testes/testes-actions.js');
      socket = await tk('core/socket.js');
      for (const k of [A.SETTING_SAVES, A.SETTING_APPLY, A.SETTING_NPC]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, A.SETTING_SAVES, 'auto');
      await game.settings.set(MODULE_ID, A.SETTING_APPLY, 'auto');
      await game.settings.set(MODULE_ID, A.SETTING_NPC, false);
      maga = await makeActor('Maga', { attrs: { int: 4 } });
      await maga.createEmbeddedDocuments('Item', [{ name: 'Explosão de Teste', type: 'poder', system: { resistencia: { txt: 'Reflexos reduz à metade', atributo: 'int', bonus: 0 } } }]);
      for (const name of ['[Teste] Goblin A', '[Teste] Goblin B']) {
        const npc = await Actor.create({ name, type: 'npc', folder: maga.folder?.id });
        await npc.update({ 'system.attributes.pv.max': 40, 'system.attributes.pv.value': 40 });
        npcs.push(npc);
      }
      if (canvas?.scene) {
        const docs = await Promise.all([maga, ...npcs].map((a, i) => a.getTokenDocument({ x: 100 + i * 200, y: 100, actorLink: true })));
        tokens = await canvas.scene.createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      if (tokens.length && canvas?.scene) await canvas.scene.deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => canvas.scene.tokens.has(id)));
      for (const t of game.user.targets) t.setTarget(false, { releaseOthers: false });
      await cleanup();
    });

    it('lê a resistência, a CD e a consequência (regras puras)', () => {
      assert.deepInclude(R.parseSave('Reflexos reduz à metade'), { key: 'refl', effect: 'metade' });
      assert.deepInclude(R.parseSave('Vontade anula'), { key: 'vont', effect: 'anula' });
      assert.isNull(R.parseSave('Nenhuma'));
      assert.strictEqual(R.saveDC({ save: { atributo: 'int', bonus: 2 }, caster: { type: 'character', nivel: 6, atributos: { int: 4 } } }), 19);
      // A CD escrita no cartão (com aprimoramentos e bônus) vale mais que a CD de origem guardada no itemData.
      const card = '<p>Magia Pungente (CD +2)</p><b>Resistência:</b> Vontade anula (CD 35); ';
      assert.strictEqual(R.saveDC({ save: { txt: 'Vontade anula', cd: 28 }, content: card }), 35);
      assert.strictEqual(R.saveDC({ save: { txt: 'Vontade anula', cd: 28 }, content: '<p>sem CD</p>' }), 28);
      assert.isTrue(R.saveVerdict(5, 30, 20));
      assert.strictEqual(R.consequence('metade', true, { hasDamage: true }).damage, 0.5);
      assert.strictEqual(R.resolveOpposed({ total: 10, bonus: 3 }, { total: 10, bonus: 5 }), 'b');
    });

    it('cartão do item com resistência vira pedido; quem falha leva o dano inteiro, quem passa, metade', async function () {
      if (!canvas?.scene || tokens.length < 3) this.skip();
      const item = maga.items.getName('Explosão de Teste');
      // A ordem dos tokens criados não é garantida: os alvos são os tokens dos NPCs.
      const [ta, tb] = tokens.filter(t => t.actor?.type === 'npc');
      canvas.tokens.get(ta.id)?.setTarget(true, { releaseOthers: true });
      canvas.tokens.get(tb.id)?.setTarget(true, { releaseOthers: false });
      const dano = await new Roll('10[fogo]', {}, { type: 'damage' }).evaluate();
      const before = game.messages.size;
      // O mesmo formato do cartão do sistema: data-item-id, flags tormenta20.itemData e a rolagem de dano.
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: maga }), rolls: [dano],
        content: `<div class="tormenta20 chat-card item-card" data-actor-id="${maga.id}" data-item-id="${item.id}">${item.name}</div>`,
        flags: { tormenta20: { itemData: item.system.toObject(), effects: [] } }
      });
      const card = await waitFor(() => game.messages.contents.slice(before).find(m => m.flags?.[MODULE_ID]?.[A.SAVE_FLAG]), { what: 'o cartão do pedido' });
      const req = A.saveRequestOf(card);
      assert.strictEqual(req.key, 'refl');
      assert.strictEqual(req.cd, 10 + Math.floor((Number(maga.system.attributes.nivel?.value) || 0) / 2) + 4);
      assert.sameMembers(req.targets.map(t => t.id), [ta.id, tb.id]);
      assert.strictEqual(req.damage.total, 10);
      const pv = a => Number(a.system.attributes.pv.value);
      const ga = ta.actor, gb = tb.actor;
      const pa = pv(ga), pb = pv(gb);
      await socket.gmCall('testes.resultado', { messageId: card.id, targetId: ta.id, total: 2, natural: 2 });
      await socket.gmCall('testes.resultado', { messageId: card.id, targetId: tb.id, total: 40, natural: 15 });
      await waitFor(() => pv(ga) === pa - 10 && pv(gb) === pb - 5, { what: 'o dano inteiro e a metade' });
      const done = A.saveRequestOf(game.messages.get(card.id));
      assert.isFalse(done.results[ta.id].passed);
      assert.isTrue(done.results[tb.id].passed);
      assert.isOk(done.results[ta.id].applied);
      // Rolar de novo um alvo já aplicado é recusado.
      let refused = false;
      try { await socket.gmCall('testes.resultado', { messageId: card.id, targetId: ta.id, total: 30, natural: 15 }); } catch { refused = true; }
      assert.isTrue(refused);
    });

    it('teste oposto: empate com o mesmo bônus pede nova rolagem; depois, vence o maior', async () => {
      const msg = await A.requestOpposed({ actor: maga, target: npcs[0], skill: 'enga', targetSkill: 'intu' });
      const id = msg.id;
      await socket.gmCall('testes.oposto', { messageId: id, which: 'a', total: 12, bonus: 3 });
      await socket.gmCall('testes.oposto', { messageId: id, which: 'b', total: 12, bonus: 3 });
      let t = A.opposedOf(game.messages.get(id));
      assert.strictEqual(t.round, 2);
      assert.isNull(t.winner);
      await socket.gmCall('testes.oposto', { messageId: id, which: 'a', total: 9, bonus: 3 });
      await socket.gmCall('testes.oposto', { messageId: id, which: 'b', total: 14, bonus: 1 });
      t = A.opposedOf(game.messages.get(id));
      assert.strictEqual(t.winner, 'b');
    });
  });
}
