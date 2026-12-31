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
      assert.isFalse(R.hasSave({ txt: 'Veja texto' }), 'sem teste que dê para pedir, o dano fica no cartão');
      assert.isTrue(R.hasSave({ txt: 'Relfexos parcial' }), 'erro de digitação do compêndio (Erupção Glacial)');
      assert.strictEqual(R.saveDC({ save: { atributo: 'int', bonus: 2 }, caster: { type: 'character', nivel: 6, atributos: { int: 4 } } }), 19);
      const semAtributo = { save: { atributo: '', bonus: 0 }, caster: { type: 'character', nivel: 5, atributos: { car: 4 } } };
      assert.isNotOk(R.saveDC(semAtributo), 'sem atributo nem atributo-chave não dá para saber');
      assert.strictEqual(R.saveDC({ ...semAtributo, caster: { ...semAtributo.caster, key: 'car' } }), 16, 'magia sem atributo usa o atributo-chave da ficha');
      // A CD escrita no cartão (com aprimoramentos e bônus) vale mais que a CD de origem guardada no itemData.
      const card = '<p>Magia Pungente (CD +2)</p><b>Resistência:</b> Vontade anula (CD 35); ';
      assert.strictEqual(R.saveDC({ save: { txt: 'Vontade anula', cd: 28 }, content: card }), 35);
      assert.strictEqual(R.saveDC({ save: { txt: 'Vontade anula', cd: 28 }, content: '<p>sem CD</p>' }), 28);
      assert.isTrue(R.saveVerdict(5, 30, 20));
      assert.strictEqual(R.consequence('metade', true, { hasDamage: true }).damage, 0.5);
      assert.strictEqual(R.resolveOpposed({ total: 10, bonus: 3 }, { total: 10, bonus: 5 }), 'b');
    });

    it('capangas falham automaticamente em resistência e teste oposto (STR DB #219 p. 14)', () => {
      assert.isTrue(R.isMinion({ name: 'Capanga do Barão' }));
      assert.isTrue(R.isMinion({ name: 'Turba de Camponeses (Capangas)' }));
      assert.isFalse(R.isMinion({ name: 'Bandido' }));
      assert.isFalse(R.isMinion({ name: 'Capanga', flag: false }), 'a marca da ficha manda');
      assert.isTrue(R.isMinion({ name: 'Guarda', flag: true }));
      assert.isFalse(R.saveVerdict(40, 15, 20, { autoFail: true }), 'nem 20 natural salva');
      const req = R.normalizeSaveRequest({ key: 'refl', cd: 15, targets: [{ id: 't1', autoFail: true }, { id: 't2' }], results: { t1: { total: 30 }, t2: { total: 30 } } });
      assert.isFalse(req.results.t1.passed);
      assert.isTrue(req.results.t2.passed);
      const op = R.normalizeOpposed({ a: { name: 'Ladina', skill: 'enga' }, b: { name: 'Capanga', skill: 'intu', autoFail: true } });
      assert.strictEqual(op.winner, 'a', 'capanga perde sem rolar');
      assert.isNull(R.normalizeOpposed({ a: { autoFail: true }, b: { autoFail: true } }).winner, 'dois capangas rolam normalmente');
    });

    it('o que a janela de uso muda no item (duração e resistência) vale para o Toolkit', async () => {
      const { usedData } = await tk('core/t20.js');
      const [magia] = await maga.createEmbeddedDocuments('Item', [{
        name: 'Magia Mudada de Teste', type: 'magia',
        system: { ativacao: { custo: 1, execucao: 'action' }, duracao: { units: 'inst', value: 0 }, resistencia: { txt: 'Reflexos anula', atributo: 'int', bonus: 0 } },
        effects: [{
          name: 'muda a duração para cena e a resistência para Fortitude parcial', transfer: false, disabled: false,
          changes: [{ key: 'duracao', mode: 5, value: 'cena' }, { key: 'resistencia', mode: 5, value: 'Fortitude parcial' }, { key: 'execucao', mode: 5, value: 'Movimento' }],
          flags: { tormenta20: { onuse: true, self: true, spell: true, custo: '1' } }
        }]
      }]);
      await maga.update({ 'system.attributes.pm.value': 10 });
      const message = await magia.roll({ configureDialog: false });
      const used = usedData(message);
      assert.strictEqual(message.flags.tormenta20.itemData.duracao.units, 'inst', 'o sistema grava a duração de origem');
      assert.strictEqual(used.duracao.units, 'scene');
      assert.strictEqual(used.ativacao.execucao, 'move');
      assert.strictEqual(Number(used.ativacao.custo), 1, 'o custo continua o de origem');
      const { readMessage } = await tk('core/events.js');
      assert.deepInclude(A.buildSaveRequest(readMessage(message), { targets: [] }), { key: 'fort', effect: 'parcial' });
      // O pedido sai sozinho do cartão: apagar para não confundir o teste seguinte.
      const request = await waitFor(() => game.messages.contents.find(m => m.flags?.[MODULE_ID]?.[A.SAVE_FLAG]?.origin === message.id), { what: 'o pedido de resistência' });
      await ChatMessage.deleteDocuments([request.id, message.id]);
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

    it('manobras: tamanho, distância do empurrão e condição de cada uma (JdA p. 106 e 234)', () => {
      const t = R.normalizeOpposed({ maneuver: 'derrubar', a: { name: 'A', mod: 2 }, b: { name: 'B', mod: -5 }, results: { a: { total: 20 }, b: { total: 14 } } });
      assert.equal(t.a.mod, 2);
      assert.equal(t.b.mod, -5);
      assert.include(R.opposedOutcome(t), { on: 'b', apply: 'caido' });
      assert.match(R.opposedOutcome(t).text, /empurrado 1,5 m/);
      assert.match(R.maneuverOutcome('empurrar', 'a', 11).text, /4,5 m/);
      assert.include(R.maneuverOutcome('soltar', 'a', 1), { on: 'a', remove: 'agarrado' });
      assert.isNull(R.maneuverOutcome('agarrar', 'b', -3).on);
      // Poder, arma e tamanho somam; poderes da Tormenta contam de dois em dois.
      const bonus = R.maneuverBonus('derrubar', { size: 2, powers: [{ name: 'Derrubar Aprimorado' }], weapon: { name: 'Chicote', balanced: true } });
      assert.equal(bonus.mod, 8);
      assert.match(bonus.follow, /ataque extra/);
      const rubros = ['Mãos Membranosas', 'Antenas', 'Carapaça'].map(name => ({ name, tormenta: true }));
      assert.equal(R.maneuverBonus('agarrar', { powers: rubros }).mod, 2);
      assert.equal(R.maneuverBonus('derrubar', { powers: rubros }).mod, 0);
      assert.equal(R.maneuverBonus('agarrar', { role: 'b', powers: [{ name: 'Desejo de Liberdade' }] }).mod, 5);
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
