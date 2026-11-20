/**
 * Poderes de reação e janela de uso pelo registro: gatilho lido do texto dos poderes de Reação; sofrer dano pergunta
 * o Rolamento Defensivo e "Usar" gasta os PM e devolve metade do dano; um ataque corpo a corpo pergunta a reação de
 * "quando sofre um ataque corpo a corpo"; "Agora não" fecha sem rolar; a flag do item desliga a pergunta; as decisões
 * da janela de uso são entradas do registro (e uma entrada com ativo: false desliga uma delas).
 * Personagens: "Esquivador" com Rolamento Defensivo (compêndio) e um poder de reação de teste; um NPC atacante.
 */
import { makeActor, itemData, addItems, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function reacoesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Poderes: reações e janela de uso', function () {
    this.timeout(40000);
    let R, RR, X, G, heroi, npc, rolamento, bloqueio, tokens = [], saved = {};
    const scene = () => canvas?.scene ?? game.scenes.viewed ?? null;
    const pv = a => Number(a.system.attributes.pv.value);
    const pm = a => Number(a.system.attributes.pm.value);
    const promptsFor = item => X.openPrompts().filter(p => p.itemId === item.id);

    before(async () => {
      R = await tk('poderes/registro-rules.js');
      RR = await tk('poderes/reacoes-rules.js');
      X = await tk('poderes/reacoes.js');
      G = await tk('poderes/registro.js');
      for (const k of [X.SETTING_REACTIONS, X.SETTING_REACTION_TIME, G.SETTING_USES]) saved[k] = game.settings.get(MODULE_ID, k);
      // "mestre": a pergunta abre aqui mesmo, mesmo com um jogador dono conectado.
      await game.settings.set(MODULE_ID, X.SETTING_REACTIONS, 'mestre');
      await game.settings.set(MODULE_ID, X.SETTING_REACTION_TIME, 60);
      await game.settings.set(MODULE_ID, G.SETTING_USES, 'contar');
      heroi = await makeActor('Esquivador das Reações');
      await heroi.update({ 'system.attributes.pv.max': 40, 'system.attributes.pv.value': 40, 'system.attributes.pm.max': 10, 'system.attributes.pm.value': 10 });
      await addItems(heroi, [
        await itemData('Rolamento Defensivo', { type: 'poder' }),
        { name: 'Bloqueio de Teste', type: 'poder', system: { tipo: 'geral', ativacao: { execucao: 'reaction', custo: 0 }, description: { value: '<p>Quando sofre um ataque corpo a corpo, você pode erguer o braço.</p>' } } }
      ]);
      rolamento = heroi.items.getName('Rolamento Defensivo');
      bloqueio = heroi.items.getName('Bloqueio de Teste');
      npc = await Actor.create({ name: '[Teste] Atacante das Reações', type: 'npc', folder: heroi.folder?.id });
      if (scene()) {
        const docs = await Promise.all([heroi, npc].map((a, i) => a.getTokenDocument({ x: 100 + i * 100, y: 500, actorLink: true, disposition: i ? -1 : 1 })));
        tokens = await scene().createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      for (const p of X.openPrompts()) await X.answerPrompt(p.id, 'nao');
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      await G.unregisterEntry('janela-furtivo').catch(() => null);
      try { if (tokens.length && scene()) await scene().deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => scene().tokens.has(id))); }
      catch (error) { if (canvas?.ready) throw error; }
      const cards = game.messages.filter(m => m.flags?.[MODULE_ID]?.reacao || m.flags?.[MODULE_ID]?.testeReacao);
      if (cards.length) await ChatMessage.deleteDocuments(cards.map(m => m.id));
      await cleanup();
    });

    it('gatilho lido do texto, alcance, metade do dano e decisões no registro (regras puras)', () => {
      assert.include(RR.parseReaction('Sempre que sofre dano, você pode gastar 2 PM para reduzir esse dano à metade.'), { gatilho: 'danoSofrido', reduzir: 'metade' });
      assert.include(RR.parseReaction('Quando sofre um ataque corpo a corpo, você pode...'), { gatilho: 'atacado', corpo: true });
      assert.include(RR.parseReaction('quando uma criatura erra um ataque corpo a corpo contra você'), { gatilho: 'errou' });
      assert.include(RR.parseReaction('quando um oponente em alcance curto acerta um ataque em você ou em um de seus aliados'), { gatilho: 'aliadoAtingido', alcance: 9 });
      assert.include(RR.parseReaction('Uma vez por cena, quando seus pontos de vida forem reduzidos a 0'), { gatilho: 'queda' });
      assert.isNull(RR.parseReaction('quando um inimigo adjacente sofre dano de um de seus aliados'));
      const e = RR.reactionOf({ name: 'Esquiva Técnica', execucao: 'reaction', description: 'quando sofre um ataque corpo a corpo' });
      assert.isTrue(RR.reactionApplies(e.reacao, { trigger: 'atacado', melee: null }));
      assert.isFalse(RR.reactionApplies(e.reacao, { trigger: 'atacado', melee: false }), 'à distância não vale');
      assert.isNull(RR.reactionOf({ name: 'X', execucao: 'standard', description: 'quando sofre dano' }), 'só poderes de Reação');
      assert.isNull(RR.reactionOf({ name: 'X', execucao: 'reaction', description: 'quando sofre dano', flag: false }));
      assert.strictEqual(RR.reductionAmount('metade', 11), 5);
      assert.strictEqual(RR.reductionAmount(3, 2), 2);
      assert.strictEqual(R.windowEntryFor(R.BUILTIN, { kind: 'furtivo', itemType: 'arma' })?.id, 'janela-furtivo');
      assert.isNull(R.windowEntryFor(R.BUILTIN, { kind: 'furtivo', itemType: 'magia' }));
      assert.strictEqual(R.windowEntryFor(R.BUILTIN, { kind: 'primeiro', effectName: 'Primeiro Sangue', itemType: 'arma' })?.id, 'primeiro-sangue');
      assert.throws(() => R.normalizeEntry({ id: 'x', poder: 'X', janela: { decisao: 'nenhuma' } }), /decisão desconhecida/);
    });

    it('a ficha mostra as reações; sofrer dano pergunta o Rolamento Defensivo e "Usar" gasta 2 PM e devolve metade', async () => {
      const list = X.actorReactions(heroi);
      assert.include(list.map(r => r.entry.reacao.gatilho), 'danoSofrido');
      assert.include(list.map(r => r.entry.reacao.gatilho), 'atacado');
      await heroi.update({ 'system.attributes.pv.value': 30 });
      await waitFor(() => promptsFor(rolamento).length === 1, { what: 'a pergunta do Rolamento Defensivo' });
      const p = promptsFor(rolamento)[0];
      assert.strictEqual(p.loss, 10);
      assert.match(p.ask, /metade/);
      const r = await X.answerPrompt(p.id, 'usar', { dialog: false });
      assert.deepEqual(r, { used: true, reduced: 5 });
      await waitFor(() => pv(heroi) === 35, { what: 'metade do dano de volta' });
      // O sistema gasta os PM sem esperar (e só com "gastar PM automaticamente" ligado).
      const custo = game.settings.get('tormenta20', 'automaticManaSpend') ? Number(rolamento.system.ativacao?.custo) || 0 : 0;
      await waitFor(() => pm(heroi) === 10 - custo, { what: 'os PM do poder' });
      assert.lengthOf(promptsFor(rolamento), 0, 'a pergunta fechou (e os PV que voltaram não perguntam de novo)');
    });

    it('ataque corpo a corpo: pergunta a reação de "quando sofre um ataque"; "Agora não" fecha sem rolar', async function () {
      const target = tokens.find(t => t.actorId === heroi.id);
      if (!target) this.skip();
      const before = game.messages.size;
      const ataque = await new Roll('1d20 + 5', {}, { type: 'attack' }).evaluate();
      ataque.dice[0].results = [{ result: 10, active: true }];
      ataque._total = ataque._evaluateTotal();
      const rows = [{ id: target.id, uuid: target.uuid, name: target.name, actor: heroi.uuid, player: true, defesa: 12 }];
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: npc }), rolls: [ataque], content: '<p>Ataque de teste</p>',
        flags: { [MODULE_ID]: { ataque: { targets: rows }, testeReacao: true } }
      });
      await waitFor(() => promptsFor(bloqueio).length === 1, { what: 'a pergunta do Bloqueio de Teste' });
      const p = promptsFor(bloqueio)[0];
      assert.strictEqual(p.trigger, 'atacado');
      assert.include(p.what, npc.name);
      assert.lengthOf(promptsFor(rolamento), 0, 'o Rolamento é de dano, não de ataque');
      const r = await X.answerPrompt(p.id, 'nao');
      assert.deepEqual(r, { used: false });
      assert.lengthOf(promptsFor(bloqueio), 0);
      assert.strictEqual(game.messages.size, before + 1, 'nada rolado');
    });

    it('a flag do item desliga a pergunta; o mestre pergunta à mão pela API', async () => {
      await game.t20Toolkit.poderes.reacao(heroi, 'Rolamento Defensivo', false);
      assert.notInclude(X.actorReactions(heroi).map(r => r.item.id), rolamento.id);
      const none = await game.t20Toolkit.poderes.reagir(heroi, { trigger: 'danoSofrido', loss: 4, ref: 'teste-1' });
      assert.lengthOf(none, 0);
      await game.t20Toolkit.poderes.reacao(heroi, 'Rolamento Defensivo', null);
      const asked = await game.t20Toolkit.poderes.reagir(heroi, { trigger: 'danoSofrido', loss: 4, ref: 'teste-2' });
      assert.lengthOf(asked, 1);
      await X.answerPrompt(asked[0].id, 'nao');
      const lista = await game.t20Toolkit.poderes.reacoes(heroi);
      assert.isTrue(lista.some(r => r.item === 'Rolamento Defensivo' && r.gatilho === 'danoSofrido'));
    });

    it('poderes de Reação do compêndio: todos com entrada (catálogo ou texto); lembretes não perguntam (regras puras)', async () => {
      const C = await tk('poderes/reacoes-catalogo.js');
      const semEntrada = [];
      for (const pack of game.packs.filter(p => p.documentName === 'Item' && p.metadata.name !== 'magias')) {
        for (const d of await pack.getDocuments()) {
          if (d.system?.ativacao?.execucao !== 'reaction') continue;
          const cat = R.BUILTIN.find(e => e.reacao && e.poderes.some(n => R.fold(n) === R.fold(d.name)));
          if (!cat && !RR.reactionOf({ name: d.name, execucao: 'reaction', description: d.system.description?.value })) semEntrada.push(d.name);
        }
      }
      assert.deepEqual(semEntrada, [], 'poderes de Reação sem entrada');
      assert.isAbove(C.REACTION_CATALOG.length, 50);
      const golpe = R.BUILTIN.find(e => e.id === 'reacao-golpe-baixo');
      const soco = RR.weaponTraits({ name: 'Ataque Desarmado', type: 'arma', system: { proposito: 'corpo-a-corpo' } });
      const espada = RR.weaponTraits({ name: 'Espada Longa', type: 'arma', system: { proposito: 'corpo-a-corpo' } });
      assert.isTrue(RR.reactionApplies(golpe.reacao, { trigger: 'acerto', arma: soco }));
      assert.isFalse(RR.reactionApplies(golpe.reacao, { trigger: 'acerto', arma: espada }), 'só desarmado');
      const evasao = R.BUILTIN.find(e => e.id === 'reacao-evasao');
      assert.isTrue(RR.reactionApplies(evasao.reacao, { trigger: 'resistencia', teste: 'refl', passed: true }));
      assert.isFalse(RR.reactionApplies(evasao.reacao, { trigger: 'resistencia', teste: 'refl', passed: false }));
      assert.isFalse(RR.reactionApplies(evasao.reacao, { trigger: 'resistencia', teste: 'fort', passed: true }));
      const luz = R.BUILTIN.find(e => e.id === 'reacao-luz-purificadora');
      assert.isTrue(RR.reactionApplies(luz.reacao, { trigger: 'usouPoder', poder: 'Golpe Divino' }));
      const lembrete = R.BUILTIN.find(e => e.id === 'reacao-ataque-reflexo');
      assert.strictEqual(lembrete.reacao.gatilho, 'manual');
      assert.isFalse(RR.reactionApplies(lembrete.reacao, { trigger: 'manual' }), 'lembrete nunca pergunta');
      assert.strictEqual(RR.reductionAmount(R.BUILTIN.find(e => e.id === 'reacao-instante-estoico').reacao.reduzir, 14), 10);
    });

    it('catálogo na ficha: Golpe Baixo pergunta no acerto desarmado; o lembrete aparece na lista e não pergunta', async () => {
      await addItems(heroi, [await itemData('Golpe Baixo', { type: 'poder' }), await itemData('Ataque Reflexo', { type: 'poder' })]);
      const golpe = heroi.items.getName('Golpe Baixo');
      const lista = await game.t20Toolkit.poderes.reacoes(heroi);
      assert.isTrue(lista.some(r => r.item === 'Golpe Baixo' && r.gatilho === 'acerto'));
      assert.isTrue(lista.some(r => r.item === 'Ataque Reflexo' && r.gatilho === 'manual' && /alcance/.test(r.texto)));
      const soco = RR.weaponTraits({ name: 'Ataque Desarmado', type: 'arma', system: { proposito: 'corpo-a-corpo' } });
      const nada = await game.t20Toolkit.poderes.reagir(heroi, { trigger: 'acerto', arma: RR.weaponTraits({ name: 'Espada Longa', type: 'arma', system: {} }), ref: 'teste-3' });
      assert.notInclude(nada.map(p => p.itemId), golpe.id, 'com espada não pergunta');
      const asked = await game.t20Toolkit.poderes.reagir(heroi, { trigger: 'acerto', arma: soco, victim: npc.name, ref: 'teste-4' });
      const p = asked.find(a => a.itemId === golpe.id);
      assert.ok(p, 'perguntou o Golpe Baixo');
      assert.match(p.ask, /Fortitude/);
      await X.answerPrompt(p.id, 'nao');
      const manual = await game.t20Toolkit.poderes.reagir(heroi, { trigger: 'manual', ref: 'teste-5' });
      assert.lengthOf(manual, 0);
    });

    it('decisões da janela de uso vêm do registro; ativo: false desliga uma', async () => {
      const ids = G.registryEntries().map(e => e.id);
      for (const k of Object.keys(R.DECISIONS)) assert.include(ids, `janela-${k}`);
      await G.registerEntry({ id: 'janela-furtivo', ativo: false });
      assert.notInclude(G.registryEntries().map(e => e.id), 'janela-furtivo');
      assert.include(G.registryEntries({ desligadas: true }).map(e => e.id), 'janela-furtivo');
      await G.unregisterEntry('janela-furtivo');
      assert.include(G.registryEntries().map(e => e.id), 'janela-furtivo');
    });
  });
}
