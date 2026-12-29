/**
 * Ferramentas do Mestre (Fase 4): lote de dano, cura e PM com RD por tipo; condição em lote; Desfazer geral de PV e
 * efeitos; fila de pedidos de um jogador (executar e recusar); registro do combate e resumo no fim; a janela abre e
 * lista os tokens da cena.
 * Personagens: uma Aventureira e um NPC "Brutamontes" com token na cena vista.
 */
import { makeActor, cleanup, tk, waitFor, openApp, wait } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function mestreBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Ferramentas do Mestre', function () {
    this.timeout(60000);
    let R, M, socket, ana, npc, jogador = null, criado = false, tokens = [], saved = {};
    const scene = () => canvas?.scene ?? game.scenes.viewed ?? null;
    const tokenOf = actor => scene()?.tokens.find(t => t.actorId === actor.id) ?? null;
    const pv = a => Number(a.system.attributes.pv.value);
    const pm = a => Number(a.system.attributes.pm.value);

    before(async () => {
      R = await tk('mestre/mestre-rules.js');
      M = await tk('mestre/mestre-actions.js');
      socket = await tk('core/socket.js');
      for (const k of [M.SETTING_LOG, M.SETTING_HISTORY, M.SETTING_QUEUE]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, M.SETTING_LOG, 'mestre');
      await game.settings.set(MODULE_ID, M.SETTING_HISTORY, true);
      await game.settings.set(MODULE_ID, M.SETTING_QUEUE, 'perguntar');
      ana = await makeActor('Aventureira do Painel');
      npc = await Actor.create({ name: '[Teste] Brutamontes do Painel', type: 'npc', folder: ana.folder?.id });
      await npc.update({ 'system.attributes.pv.max': 60, 'system.attributes.pv.value': 60, 'system.attributes.pm.max': 10, 'system.attributes.pm.value': 10 });
      if (scene()) {
        const docs = await Promise.all([ana, npc].map((a, i) => a.getTokenDocument({ x: 100 + i * 200, y: 300, actorLink: true })));
        tokens = await scene().createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
      jogador = game.users.find(u => !u.isGM && u.name === '[Teste] Jogador do Painel') ?? null;
      if (!jogador) { jogador = await User.create({ name: '[Teste] Jogador do Painel', role: CONST.USER_ROLES.PLAYER }); criado = true; }
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      for (const c of game.combats.filter(c => c.combatants.some(x => [ana?.id, npc?.id].includes(x.actorId)))) await c.delete();
      foundry.applications.instances.get('t20tk-mestre')?.close();
      try { if (tokens.length && scene()) await scene().deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => scene().tokens.has(id))); }
      catch (error) { if (canvas?.ready) throw error; }
      if (criado) await jogador?.delete().catch(() => null);
      else await jogador?.unsetFlag(MODULE_ID, socket.QUEUE_FLAG).catch(() => null);
      const cards = game.messages.filter(m => m.flags?.[MODULE_ID]?.filaResultado || m.flags?.[MODULE_ID]?.resumoCombate);
      if (cards.length) await ChatMessage.deleteDocuments(cards.map(m => m.id));
      M.clearHistory();
      await cleanup();
    });

    it('fila, registro do combate, histórico e fórmula do lote (regras puras)', () => {
      let q = R.enqueue([], { id: 'a', action: 'grupo.stash', payload: { op: 'take' }, at: 1 });
      q = R.enqueue(q, { id: 'b', action: 'testes.resultado', at: 2 });
      assert.deepEqual(q.map(e => e.id), ['a', 'b']);
      assert.throws(() => R.enqueue(q, { id: 'c', action: 'eventos.usar' }), /não pode esperar/);
      assert.deepEqual(R.dequeue(q, ['a']).map(e => e.id), ['b']);
      let l = R.logPool(null, 'k', 'Kalmar', { pv: { value: -7, temp: -2 }, pm: { value: -3, temp: 0 } });
      l = R.logDealt(l, 'g', 'Goblin', 5);
      l = R.logDown(l, 'k', 'Kalmar');
      const rows = R.combatRows(l);
      assert.strictEqual(rows[0].nome, 'Goblin');
      assert.include(rows[1], { danoSofrido: 9, pmGasto: 3, quedas: 1 });
      let h = R.pushHistory([], { type: 'pool', name: 'A', diff: { pv: { value: -5 } } }, { user: 'u', at: 1000 });
      h = R.pushHistory(h, { type: 'effectCreated', name: 'A', effectName: 'Abalado' }, { user: 'u', at: 2000 });
      h = R.pushHistory(h, { type: 'pool', name: 'B', diff: { pm: { value: 2 } } }, { user: 'u', at: 6000 });
      assert.lengthOf(h, 2, 'o que vem junto vira um Desfazer só');
      assert.strictEqual(R.historyText(h[0]), 'A −5 PV; A: +Abalado');
      assert.strictEqual(R.damageFormula('12', 'fogo'), '12[fogo]');
      assert.strictEqual(R.damageFormula('2d6+3', 'fogo'), '(2d6+3)[fogo]');
      assert.throws(() => R.damageFormula('1; alert(1)'));
    });

    it('lote: dano com RD do tipo, metade, cura e PM; Desfazer geral devolve o PV', async () => {
      M.clearHistory();
      await npc.update({ 'system.tracos.resistencias.fogo.base': 3 });
      const uuid = tokenOf(npc)?.uuid ?? npc.uuid;
      await M.applyBatch([uuid], { modo: 'dano', valor: '10', tipo: 'fogo' });
      await waitFor(() => pv(npc) === 53, { what: '10 de fogo menos RD 3' });
      await M.applyBatch([uuid], { modo: 'metade', valor: '10' });
      await waitFor(() => pv(npc) === 48, { what: 'metade de 10' });
      await M.applyBatch([uuid], { modo: 'cura', valor: '4' });
      await waitFor(() => pv(npc) === 52, { what: 'a cura' });
      await M.applyBatch([uuid], { modo: 'pmMenos', valor: '3' });
      await waitFor(() => pm(npc) === 7, { what: 'os PM gastos' });
      await wait(1700); // fora da janela de agrupamento
      await M.applyBatch([uuid], { modo: 'dano', valor: '20' });
      await waitFor(() => pv(npc) === 32, { what: 'o dano de 20' });
      await waitFor(() => M.historyList()[0]?.text?.includes('−20 PV'), { what: 'o dano anotado no histórico' });
      const r = await M.undoLast();
      assert.include(r.text, '−20 PV');
      await waitFor(() => pv(npc) === 52, { what: 'o Desfazer geral' });
      assert.isOk(M.historyList()[0].done, 'marcado como desfeito');
      await npc.update({ 'system.tracos.resistencias.fogo.base': 0 });
    });

    it('condição em lote e Desfazer geral tira o efeito', async () => {
      M.clearHistory();
      const uuids = [tokenOf(npc)?.uuid ?? npc.uuid, tokenOf(ana)?.uuid ?? ana.uuid];
      const n = await M.conditionBatch(uuids, 'abalado', { duracao: 'cena' });
      assert.strictEqual(n, 2);
      assert.isTrue(npc.statuses.has('abalado') && ana.statuses.has('abalado'));
      await waitFor(() => M.historyList().length >= 1, { what: 'o efeito anotado' });
      await M.undoLast();
      await waitFor(() => !npc.statuses.has('abalado') && !ana.statuses.has('abalado'), { what: 'o Desfazer tirar as duas condições' });
    });

    it('fila: pedido de jogador sem mestre roda como ele quando o mestre executa; recusar não roda', async () => {
      const calls = [];
      R.allowQueue('t20tk.testeFila', 'Pedido de teste');
      (await tk('core/socket.js')).registerGmAction('t20tk.testeFila', (payload, user) => { calls.push({ payload, user: user.id }); return true; });
      let q = R.enqueue([], { id: 'p1', action: 't20tk.testeFila', payload: { n: 1 }, at: Date.now() });
      q = R.enqueue(q, { id: 'p2', action: 't20tk.testeFila', payload: { n: 2 }, at: Date.now() + 1 });
      await jogador.update({ [`flags.${MODULE_ID}.${socket.QUEUE_FLAG}`]: q });
      assert.deepEqual(M.pendingQueue().filter(e => e.userId === jogador.id).map(e => e.id), ['p1', 'p2']);
      const ok = await M.runQueue(jogador.id, ['p1']);
      assert.deepEqual(ok.map(r => r.ok), [true]);
      assert.deepEqual(calls, [{ payload: { n: 1 }, user: jogador.id }]);
      const no = await M.runQueue(jogador.id, ['p2'], { recusar: true });
      assert.isTrue(no[0].refused);
      assert.lengthOf(calls, 1, 'recusado não roda');
      assert.lengthOf(M.pendingQueue().filter(e => e.userId === jogador.id), 0, 'fila vazia');
      await waitFor(() => game.messages.filter(m => m.flags?.[MODULE_ID]?.filaResultado).length >= 2, { what: 'os cartões do resultado' });
      assert.isTrue(new socket.QueuedRequest({ label: 'x' }).queued);
    });

    it('perigos: queda, fome que se agrava e encerrar', async () => {
      const P = await tk('perigos/perigos-actions.js');
      const R2 = await tk('perigos/perigos-rules.js');
      const pv = Number(ana.system.attributes.pv.value);
      await P.triggerHazard([ana.uuid], 'queda', { metros: 3 });
      assert.isBelow(Number(ana.system.attributes.pv.value), pv);
      assert.strictEqual(R2.fallDice(300), 40);
      const fome = R2.hazard('fome');
      const one = R2.nextTrack(fome, null, false);
      assert.strictEqual(one.effect.cond, 'fatigado');
      assert.strictEqual(R2.nextTrack(fome, one.state, false).clear, 'fatigado');
      await ana.update({ 'flags.t20-toolkit.perigos.fome': one.state });
      assert.lengthOf(P.activeHazards(ana), 1);
      assert.strictEqual(await P.endHazard([ana.uuid], 'fome'), 1);
      assert.lengthOf(P.activeHazards(ana), 0);
    });

    it('Ameaças de Arton: perigos com id único e os 10 perigos complexos começam', async () => {
      const P = await tk('perigos/perigos-rules.js'), T = await tk('perigos/complexos-ameacas-rules.js');
      const ids = P.HAZARDS.map(h => h.id);
      assert.lengthOf(new Set(ids), ids.length);
      const C = await tk('perigos/complexos-actions.js');
      for (const id of Object.keys(T.THREATS)) {
        const message = await C.startComplexHazard([ana.uuid], id);
        assert.isOk(C.complexOf(message), id);
        await message.delete();
      }
    });

    it('lugar da cena: magia em caos arcano, Vectora, Salistick e Galrasia', async function () {
      const L = await tk('mestre/lugares-rules.js'), A = await tk('mestre/lugares-actions.js');
      assert.strictEqual(L.placeSpell('caos', { type: 'arc', cost: 3 }).cd, 28);
      assert.isNull(L.placeSpell('caos', { type: 'div' }));
      assert.strictEqual(L.placeSpell('vectora', { school: 'enc', cost: 1 }).cd, 26);
      assert.strictEqual(L.placeSpell('salistick', { type: 'div' }).pm, 1);
      assert.strictEqual(L.placeSpell('galrasia', { negative: true, cost: 3 }).cd, 23);
      if (!game.scenes.viewed && !game.scenes.active) this.skip();
      const before = A.currentPlace();
      await A.setPlace('galrasia');
      assert.strictEqual(A.currentPlace(), 'galrasia');
      await A.setPlace(before);
    });

    it('item avariado: −5, destruído na segunda vez e restaurado', async () => {
      const V = await tk('fabricacao/avaria-actions.js');
      const [arma] = await ana.createEmbeddedDocuments('Item', [{ name: '[Teste] Espada avariada', type: 'arma' }]);
      assert.strictEqual(await V.damageItem(arma), 'avariado');
      assert.strictEqual(arma.effects.contents[0].changes[0].value, '-5');
      assert.strictEqual(await V.damageItem(arma), 'destruido');
      assert.strictEqual(arma.effects.size, 0);
      assert.isTrue(await V.restoreItem(arma));
      assert.strictEqual(V.damageOf(arma), '');
      await arma.delete();
      const M2 = await tk('combate/ameacas-morte.js');
      assert.strictEqual(M2.threatFate('lackey', 2), 'morto');
      assert.strictEqual(M2.threatFate('solo', 2), 'vivo');
    });

    it('nomes: sorteio por raça sem repetir e token de NPC renomeado', async function () {
      const N = await tk('mestre/nomes-rules.js');
      const five = N.rollNames('goblin', { gender: 'f', count: 5 });
      assert.lengthOf(new Set(five), 5);
      assert.isTrue(five.every(n => N.NAME_TABLES.goblin.f.includes(n)));
      assert.include(N.namePool('lefou'), 'Furacão Eterno');
      assert.include(N.namePool('lefou'), 'Estrela da Perdição');
      if (!tokenOf(npc) || !tokenOf(ana)) this.skip();
      const token = tokenOf(npc), before = token.name;
      const out = await M.renameTokens([token.uuid, tokenOf(ana).uuid], { raca: 'anao' });
      assert.lengthOf(out, 1, 'personagem não muda de nome');
      assert.include(N.namePool('anao'), token.name);
      await token.update({ name: before });
    });

    it('teste estendido: anota os testes, sobe a CD, tira PV de quem falha e fecha', async () => {
      const E = await tk('perigos/estendido-actions.js');
      const message = await E.startExtended([ana.uuid], { title: 'Travessia', cd: 1, need: 2, skills: ['sobr'], step: 50, damage: '1', maxFails: 2 });
      const send = total => socket.gmCall('mestre.estendido', { messageId: message.id, uuid: ana.uuid, key: 'sobr', total });
      const pv = Number(ana.system.attributes.pv.value);
      assert.isTrue((await send(10)).passed, 'CD 1');
      assert.isFalse((await send(10)).passed, 'CD 51');
      assert.strictEqual(Number(ana.system.attributes.pv.value), pv - 1);
      assert.strictEqual((await send(10)).ended, 'falha');
      assert.strictEqual(E.extendedOf(message).log.length, 3);
      await E.editExtended(message, { desfazer: true });
      assert.strictEqual(E.extendedOf(message).ended, '');
      const R3 = await tk('perigos/estendido-rules.js');
      const open = R3.recordTest(R3.normalizeExtended({ open: true, cd: 5, need: 3, actors: [{ uuid: 'a' }] }), { uuid: 'a', key: 'luta', total: 9 });
      assert.match(R3.skillBlock(open, 'luta'), /já foi usada/);
    });

    it('perigo complexo: anota a ação, fecha a rodada e tira PV; jornada fere todos', async () => {
      const C = await tk('perigos/complexos-actions.js');
      const message = await C.startComplexHazard([ana.uuid], 'sala');
      const act = total => socket.gmCall('mestre.complexo', { messageId: message.id, uuid: ana.uuid, action: 'porta', total, natural: 10 });
      const pv = Number(ana.system.attributes.pv.value);
      for (let i = 0; i < 3; i++) { await act(30); await C.closeRound(message); }
      assert.strictEqual(C.complexOf(message).ended, 'sucesso', 'três sucessos derrubam a porta');
      assert.strictEqual(Number(ana.system.attributes.pv.value), pv);
      const R4 = await tk('perigos/complexos-rules.js');
      let s = R4.startComplex('avalanche', [{ uuid: 'a', name: 'A' }]), out;
      for (let i = 0; i < 5; i++) { out = R4.resolveRound(s); s = out.state; }
      assert.deepEqual(out.effects.map(e => e.damage ?? e.cond), ['16d6', 'imovel']);
      const R3 = await tk('perigos/estendido-rules.js');
      const trip = R3.normalizeExtended({ ...R3.journeyTest({ need: 5, cd: 20 }), log: [{ key: 'sobr', passed: true }, { key: 'luta', passed: true }] });
      assert.strictEqual(R3.skillBlock(trip, 'sobr'), '');
      assert.match(R3.skillBlock(trip, 'luta'), /já foi usada/);
    });

    it('aventura: o enredo sai com as cartas que ele pede, sem repetir', async () => {
      const A = await tk('mestre/aventura-rules.js');
      const a = A.drawAdventure('resgate');
      assert.deepEqual(a.cards.slice(1).map(c => c.type), ['local', 'local', 'ameaca', 'ameaca', 'ameaca', 'ameaca']);
      assert.lengthOf(new Set(a.cards.map(c => c.card)), a.cards.length);
    });

    it('registro do combate: soma dano e cura por personagem e posta o resumo no fim', async function () {
      if (!scene() || !tokenOf(npc) || !tokenOf(ana)) this.skip();
      await npc.update({ 'system.attributes.pv.value': 60 });
      const combat = await Combat.create({ scene: scene().id, active: true });
      await combat.createEmbeddedDocuments('Combatant', [
        { tokenId: tokenOf(ana).id, sceneId: scene().id, actorId: ana.id, initiative: 20 },
        { tokenId: tokenOf(npc).id, sceneId: scene().id, actorId: npc.id, initiative: 10 }
      ]);
      await combat.startCombat();
      await M.applyBatch([tokenOf(npc).uuid], { modo: 'dano', valor: '9' });
      await M.applyBatch([tokenOf(npc).uuid], { modo: 'cura', valor: '2' });
      await waitFor(() => M.combatLog(combat)?.linhas.find(r => r.nome === npc.name)?.cura === 2, { what: 'o registro do combate' });
      assert.include(M.combatLog(combat).linhas.find(r => r.nome === npc.name), { danoSofrido: 9, cura: 2 });
      const before = game.messages.filter(m => m.flags?.[MODULE_ID]?.resumoCombate).length;
      await combat.delete();
      await waitFor(() => game.messages.filter(m => m.flags?.[MODULE_ID]?.resumoCombate).length > before, { what: 'o resumo do combate' });
      const card = game.messages.filter(m => m.flags?.[MODULE_ID]?.resumoCombate).at(-1);
      assert.isTrue(card.whisper.length > 0, 'só para o mestre');
      assert.include(card.content, 'sofreu 9');
    });

    it('Uma Visita a Vectora: opções dos testes, resultado e perdas na ficha', async () => {
      const V = await tk('mestre/vectora-rules.js'), X = await tk('mestre/vectora-actions.js');
      assert.lengthOf(V.ENCOUNTERS, 20);
      const team = [{ uuid: 'a', name: 'A', caster: false, skills: [{ key: 'luta', label: 'Luta', value: 12 }, { key: 'mist', label: 'Misticismo', value: 20 }, { key: 'pont', label: 'Pontaria', value: 9 }] }];
      assert.deepEqual(V.incursionOptions(V.INCURSIONS.catedral.tests[1], team).map(o => [o.key, o.bonus]), [['pont', 9], ['luta', 7]], 'sem magia, sem Misticismo');
      assert.deepEqual([0, 2, 3, 4, 5].map(w => V.incursionResult('garganta', w).loot), [0, 0, 11, 11, 13]);
      assert.include(V.arenaTest(12), { cd: 32, need: 5, damage: '6d12' });
      const r = await X.runIncursion([npc.uuid], 'garganta');
      const hurt = npc.effects.find(e => e.flags?.[MODULE_ID]?.vectora === 'garganta');
      assert.equal(!!hurt, r.wins < 5);
      if (hurt) await hurt.delete();
    });

    it('a janela abre, lista a cena e marca todos', async function () {
      const app = await openApp(() => game.t20Toolkit.mestre.open(), { selector: '.t20tk-mestre' });
      try {
        const rows = [...app.element.querySelectorAll('.t20tk-ms-row')];
        if (scene() && tokenOf(npc)) assert.isTrue(rows.some(r => r.dataset.uuid === tokenOf(npc).uuid), 'o NPC da cena aparece');
        app.element.querySelector('[data-action="selectAll"]').click();
        await waitFor(() => app.selected.size === rows.length && app.element.querySelectorAll('[data-pick]:checked').length === rows.length, { what: 'todos marcados' });
        assert.isFalse(app.element.querySelector('[data-action="batch"][data-mode="dano"]').disabled);
        const parts = () => [...app.element.querySelectorAll('[data-ms]')].map(s => s.dataset.ms);
        assert.include(parts(), 'lote');
        app.element.querySelector('[data-action="tab"][data-tab="perigos"]').click();
        await waitFor(() => parts().includes('perigos') && !parts().includes('lote'), { what: 'a aba Perigos' });
        app.element.querySelector('[data-action="tab"][data-tab="preparacao"]').click();
        await waitFor(() => parts().includes('nomes') && parts().includes('tabelas'), { what: 'a aba Preparação' });
        assert.strictEqual(app.selected.size, rows.length, 'trocar de aba não desmarca ninguém');
      } finally { await app.close(); }
    });

    it('botões na ficha: só o que o personagem usa, sem duplicar, em janela própria', async () => {
      const F = await tk('atalhos/ficha-botoes.js'), H = await tk('home/home-app.js');
      const shown = game.settings.get(MODULE_ID, F.SETTING_SHEET);
      const has = id => ana.sheet.element?.[0]?.querySelector(`[data-fb="${id}"]`);
      try {
        await game.settings.set(MODULE_ID, F.SETTING_SHEET, true);
        await ana.sheet.render(true);
        await waitFor(() => has('planner') && has('loja'), { what: 'os botões na ficha' });
        assert.isNull(has('golpe'), 'sem Golpe Pessoal, sem botão');
        F.decorateSheet(ana, ana.sheet.element[0], H.homeSummary(ana));
        assert.lengthOf(ana.sheet.element[0].querySelectorAll('[data-fb="planner"]'), 1, 'redesenhar não duplica');
        await foundry.applications.instances.get(`t20tk-loja-${ana.id}`)?.close();
        has('loja').click();
        const loja = () => foundry.applications.instances.get(`t20tk-loja-${ana.id}`);
        await waitFor(() => loja()?.element?.classList.contains('t20tk-alone'), { what: 'a Loja em janela própria' });
        await loja().close();
      } finally {
        await ana.sheet.close();
        await game.settings.set(MODULE_ID, F.SETTING_SHEET, shown);
      }
    });

    it('o botão Toolkit abre o menu pequeno, só com o que o personagem usa', async () => {
      const full = game.settings.get(MODULE_ID, 'painelCompleto');
      const menu = () => foundry.applications.instances.get(`t20tk-menu-${ana.id}`), loja = () => foundry.applications.instances.get(`t20tk-loja-${ana.id}`);
      try {
        await game.settings.set(MODULE_ID, 'painelCompleto', false);
        await loja()?.close();
        await game.t20Toolkit.open({ actor: ana });
        const keys = [...menu().element.querySelectorAll('[data-tool]')].map(b => b.dataset.tool);
        assert.includeMembers(keys, ['planner', 'loja', 'automacoes']);
        for (const id of ['mestre', 'homebrew', 'grupo', 'golpe']) assert.notInclude(keys, id);
        menu().element.querySelector('[data-tool="loja"]').click();
        await waitFor(() => loja()?.element?.classList.contains('t20tk-alone') && !menu(), { what: 'a Loja em janela própria e o menu fechado' });
      } finally {
        await loja()?.close();
        await menu()?.close();
        await game.settings.set(MODULE_ID, 'painelCompleto', full);
      }
    });

    it('com o painel completo: de fora, janela própria; clicando dentro do painel, fica nele', async () => {
      const full = game.settings.get(MODULE_ID, 'painelCompleto');
      await game.settings.set(MODULE_ID, 'painelCompleto', true);
      const api = game.t20Toolkit, id = `t20tk-loja-${ana.id}`;
      const loja = () => foundry.applications.instances.get(id);
      const panel = () => foundry.applications.instances.get('t20tk-janela');
      const press = el => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      try {
        press(document.body);
        await loja()?.close();
        await api.loja.open({ actor: ana });
        assert.isTrue(loja().element.classList.contains('t20tk-alone'), 'de fora: janela própria');
        await loja().close();
        await api.open({ actor: ana });
        await waitFor(() => panel()?.rendered, { what: 'o painel' });
        const item = panel().element.querySelector('[data-tool="loja"]');
        press(item);
        item.click();
        await waitFor(() => loja()?.element && panel().element.contains(loja().element), { what: 'a Loja dentro do painel' });
        press(document.body);
        await api.loja.open({ actor: ana });
        assert.isTrue(loja().element.classList.contains('t20tk-alone'), 'pedida de fora, sai do painel');
      } finally {
        press(document.body);
        await loja()?.close();
        await panel()?.close();
        await game.settings.set(MODULE_ID, 'painelCompleto', full);
      }
    });

    it('pasta do grupo: quem está na pasta é membro; ligar traz os de antes e desligar não perde ninguém', async () => {
      const P = await tk('atalhos/grupo-pasta.js'), F = await tk('grupo/pasta.js'), G = await tk('grupo/grupo-actions.js');
      const old = F.groupFolder(), home = ana.folder?.id ?? null, raw = game.settings.get(MODULE_ID, 'grupo');
      let folder = null, bia = null;
      try {
        if (old) await old.update({ [`flags.${MODULE_ID}.grupo`]: false });
        // Direto na configuração e sem estoque: nada do grupo de verdade do mundo muda de pasta.
        await game.settings.set(MODULE_ID, 'grupo', { members: [ana.id] });
        bia = await makeActor('Novata da Pasta');
        folder = await Folder.create({ name: '[Teste] Pasta do grupo', type: 'Actor' });
        await P.linkFolder(folder.id);
        await waitFor(() => ana.folder?.id === folder.id, { what: 'quem já era membro na pasta' });
        await bia.update({ folder: folder.id });
        assert.sameMembers(G.getGroup().members, [ana.id, bia.id], 'arrastar para a pasta põe no grupo');
        await G.removeMember(bia.id);
        assert.isNull(bia.folder, 'tirar do grupo tira da pasta');
        const root = document.createElement('div');
        root.innerHTML = `<li data-folder-id="${folder.id}"><header class="folder-header"></header></li>`;
        P.decorateDirectory(root);
        P.decorateDirectory(root);
        assert.lengthOf(root.querySelectorAll('.t20tk-gp'), 1, 'redesenhar não duplica');
        await P.linkFolder('');
        await waitFor(() => !F.groupFolder() && G.getGroup().members.join() === ana.id, { what: 'os membros salvos sem a pasta' });
      } finally {
        await ana.update({ folder: home });
        await folder?.delete();
        await bia?.delete();
        await game.settings.set(MODULE_ID, 'grupo', raw ?? {});
        if (old) await old.update({ [`flags.${MODULE_ID}.grupo`]: true });
        await wait(300);
        await game.settings.set(MODULE_ID, 'grupo', raw ?? {});
      }
    });

    it('domínio e negócio são atores: a lista antiga vira ator uma vez, renomear e duplicar valem', async () => {
      const D = await tk('dominios/dominios-actions.js'), S = await tk('core/actor-store.js');
      const saved = game.settings.get(MODULE_ID, 'dominios');
      const mine = () => D.getDomains().filter(d => d.regentId === ana.id);
      const actorsOf = () => game.actors.filter(a => a.flags?.[MODULE_ID]?.dominio?.regentId === ana.id);
      try {
        await game.settings.set(MODULE_ID, 'dominios', { list: [{ id: 'tk-antigo', name: '[Teste] Vale', regentId: ana.id, level: 2, treasury: 7, buildings: ['nao-existe'] }] });
        assert.lengthOf(mine(), 1, 'antes de converter, a tela já mostra');
        assert.strictEqual(await D.migrateDomains(), 1);
        assert.strictEqual(await D.migrateDomains(), 0, 'só uma vez');
        const [actor] = actorsOf();
        assert.lengthOf(mine(), 1);
        assert.include(mine()[0], { id: 'tk-antigo', level: 2, treasury: 7 });
        assert.deepEqual(actor.flags[MODULE_ID].dominio.buildings, ['nao-existe'], 'nada do que estava salvo se perde');
        assert.lengthOf(game.settings.get(MODULE_ID, 'dominios').list, 1, 'a lista antiga fica de cópia');
        assert.strictEqual(actor.getFlag('core', 'sheetClass'), S.SHEET_ID);
        await actor.update({ name: '[Teste] Vale Novo' });
        assert.strictEqual(mine()[0].name, '[Teste] Vale Novo');
        await D.runOp('patch', { id: 'tk-antigo', data: { treasury: 9 } });
        assert.strictEqual(D.getDomain('tk-antigo').treasury, 9);
        await actor.clone({}, { save: true });
        assert.lengthOf(new Set(mine().map(d => d.id)), 2, 'a cópia é outro domínio');
        await D.runOp('remove', { id: 'tk-antigo' });
        assert.isNull(D.getDomain('tk-antigo'), 'apagado não volta pela lista antiga');
      } finally {
        for (const a of actorsOf()) await a.delete();
        await game.settings.set(MODULE_ID, 'dominios', saved ?? {});
      }
    });

    it('atalhos: botões no mapa, menu do token e rastreador de combate', async () => {
      const A = await tk('atalhos/atalhos-actions.js'), AR = await tk('atalhos/atalhos-rules.js');
      const one = { actor: { uuid: 'a' } };
      assert.lengthOf(AR.batchTargets([one, { actor: { uuid: 'a' } }, { actor: null }, { actor: { uuid: 'b' } }]), 2, 'uma vez por ficha');
      const keys = [A.SETTING_MAP, A.SETTING_TOKEN, A.SETTING_TRACKER], old = keys.map(k => game.settings.get(MODULE_ID, k));
      try {
        for (const k of keys) await game.settings.set(MODULE_ID, k, true);
        const controls = { tokens: { tools: { select: { order: 1 } } } };
        assert.strictEqual(A.addMapButtons(controls), 4);
        assert.isAbove(controls.tokens.tools['t20tk-mestre'].order, 1);
        for (const d of AR.DESTINOS) assert.isTrue(game.keybindings.actions.has(`${MODULE_ID}.abrir-${d.id}`), d.id);
        M.clearHistory();
        await npc.update({ 'system.attributes.pv.value': 40 });
        const root = document.createElement('div');
        root.innerHTML = '<ol class="combat-tracker"></ol>';
        await waitFor(() => M.historyList().length, { what: 'a mudança no histórico' });
        A.decorateCombat(root, null);
        A.decorateCombat(root, null);
        assert.lengthOf(root.querySelectorAll('.t20tk-trk'), 1, 'redesenhar não duplica');
        root.querySelector('[data-t20tk-trk="undo"]').click();
        await waitFor(() => pv(npc) !== 40, { what: 'o Desfazer do rastreador' });
        const token = tokenOf(npc)?.object;
        if (token) {
          const hud = document.createElement('div');
          hud.innerHTML = '<div class="col left"></div>';
          A.decorateTokenHud({ object: token }, hud);
          hud.querySelector('.t20tk-hud-toggle').click();
          const before = pv(npc), input = hud.querySelector('[data-t20tk-valor]');
          input.value = '5';
          input.dispatchEvent(new Event('input'));
          hud.querySelector('[data-t20tk-hud="dano"]').click();
          await waitFor(() => pv(npc) === before - 5, { what: 'o dano pelo menu do token' });
        }
      } finally { for (const [i, k] of keys.entries()) await game.settings.set(MODULE_ID, k, old[i]); }
    });
  });
}
