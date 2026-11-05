/**
 * Grupo: membros, perícias do grupo, estoque comum (moedas e itens), divisão do dinheiro, transferência entre fichas,
 * descanso e pedido de teste do mestre (com a janela na tela do jogador), e tesouro por ND.
 * Tesouro: Tabela 8-1 (JdA p. 328–329), riquezas 8-2 (p. 330), diversos e equipamento 8-3/8-4 (p. 331),
 * melhorias 8-5 (p. 332) com preço da Tabela 3-7 (p. 164), encantos com preço da Tabela 8-7 (p. 334).
 * Personagens: Ladina com Furtividade treinada e T$ 50; Guerreiro com Atletismo treinado, 3 TO e 5 Tochas.
 */
import { tk, makeActor, itemData, cleanup, openApp, clickAndRender } from '../helpers.js';

/** Dados de mentira: devolve os valores na ordem e reclama se acabarem. */
function fakeDeps(values, { lookup = null, draw = null } = {}) {
  const queue = [...values];
  return {
    calls: [],
    roll: async f => {
      if (!queue.length) throw new Error(`Faltou valor para ${f}`);
      return queue.shift();
    },
    lookup: lookup ?? (async name => ({ uuid: `X.${name}`, name, img: '', price: 10, type: 'arma', tipo: '' })),
    draw: draw ?? (async table => ({ d: 50, uuid: `T.${table}`, name: `${table} (item)` }))
  };
}

export function grupoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Grupo', function () {
    this.timeout(60000);
    let R, A, ladina, guerreiro, saved;

    before(async () => {
      R = await tk('grupo/tesouro-rules.js');
      A = await tk('grupo/grupo-actions.js');
      saved = game.settings.get('t20-toolkit', 'grupo');
      await game.settings.set('t20-toolkit', 'grupo', {});
      ladina = await makeActor('Ladina', { attrs: { des: 3 }, system: { pericias: { furt: { treinado: true } }, dinheiro: { tp: 50, tc: 0, to: 0 } } });
      guerreiro = await makeActor('Guerreiro', {
        attrs: { for: 3 }, system: { pericias: { atle: { treinado: true } }, dinheiro: { to: 3, tp: 0, tc: 0 } },
        items: [itemData('Tocha', { patch: { 'system.qtd': 5 } })]
      });
    });
    after(async () => {
      const stash = A.getStash();
      if (stash?.name.startsWith('[Teste] ')) await stash.delete();
      await game.settings.set('t20-toolkit', 'grupo', saved ?? {});
      await cleanup();
    });

    /* ---------- regras ---------- */

    it('Tabela 8-1: toda linha de todo ND tem um resultado conhecido', () => {
      for (const nd of R.NDS) for (let d = 1; d <= 100; d++) {
        R.parseMoney(R.moneyResult(nd, d));
        R.parseItem(R.itemResult(nd, d));
      }
      assert.equal(R.moneyResult('1/4', 31), '1d6x10 TC');
      assert.equal(R.itemResult(4, 56), '1 poção+%');
      assert.equal(R.itemResult(20, 100), 'Mágico (maior)2D');
      assert.deepEqual(R.parseMoney('2d6+1x100 T$'), { type: 'coins', formula: '(2d6+1)*100', currency: 'T$', perUnit: 10 });
      assert.include(R.parseMoney('1d3+1 riquezas maiores+%'), { count: '1d3+1', tier: 'maior', bonus: 20 });
      assert.include(R.parseItem('Superior (2 melhorias)2D'), { type: 'superior', upgrades: 2, twoDice: true });
      assert.include(R.parseItem('Mágico (médio)'), { type: 'magico', tier: 'medio', twoDice: false });
    });

    it('dinheiro: moedas, Metade, riqueza com +20% (no máximo 100)', async () => {
      // ND 1/4, d% 31 → 1d6x10 TC; o 1d6x10 rola 40 → 40 TC. Itens d% 1 → nada.
      let r = await R.rollTreasure({ nd: '1/4' }, fakeDeps([31, 40, 1]));
      assert.deepEqual(R.treasureTotals(r), { coinsTC: 40, riquezas: 0, items: 0 });
      // Metade: 1d4x100 TC = 300 → 150 TC.
      r = await R.rollTreasure({ nd: '1/4', kind: 'metade' }, fakeDeps([80, 300, 1]));
      assert.equal(R.treasureTotals(r).coinsTC, 150);
      // ND 4, d% 85 → 1 riqueza menor+%: d% 90 + 20 = 100 → 4d10x100; valor 2200.
      r = await R.rollTreasure({ nd: 4 }, fakeDeps([85, 1, 90, 2200, 1]));
      const riq = R.finalEntries(r).find(e => e.kind === 'riqueza');
      assert.include(riq, { tier: 'menor', d: 100, value: 2200 });
      assert.equal(R.riquezaRow('maior', 3).value, '1d6x100');
    });

    it('Dobro rola duas vezes em cada coluna; Nenhum não rola', async () => {
      const r = await R.rollTreasure({ nd: '1/4', kind: 'dobro' }, fakeDeps([1, 1, 1, 1]));
      assert.equal(r.rolls.length, 4);
      const none = await R.rollTreasure({ nd: 10, kind: 'nenhum' }, fakeDeps([]));
      assert.equal(none.rolls.length, 0);
    });

    it('superior: Pungente (duas melhorias) não cabe em item de uma melhoria; preço da Tabela 3-7', async () => {
      // tipo 1d6 = 1 (arma); item d% 39 (Espada longa); melhoria d% 95 (Pungente, não cabe) → 20 (Certeira).
      const deps = fakeDeps([1, 39, 95, 20]);
      const [e] = await R.resolveItem('Superior (1 melhoria)', deps);
      assert.include(e, { name: 'Espada longa', superior: 1, priceAdd: 300 });
      assert.deepEqual(e.upgrades, { melhoria1: 'accurate' });
      // Duas melhorias: Pungente ocupa as duas; preço +3.000.
      const [e2] = await R.resolveItem('Superior (2 melhorias)', fakeDeps([1, 39, 95]));
      assert.deepEqual(e2.upgrades, { melhoria1: 'pungent' });
      assert.equal(e2.priceAdd, 3000);
      // Repetida rola de novo; material especial rola o material (2 = adamante).
      const [e3] = await R.resolveItem('Superior (2 melhorias)', fakeDeps([4, 1, 41, 2, 41, 52]));
      assert.deepEqual(e3.upgrades, { melhoria1: 'specialmaterial', melhoria2: 'polished', material: 'adamant' });
      assert.match(e3.labels[0], /Adamante/);
    });

    it('2D: dois tipos diferentes viram uma escolha', async () => {
      // d6 = 1 (arma) e 6 (esotérico); arma d% 1 (Adaga); esotérico d% 100 (Varinha arcana).
      const [c] = await R.resolveItem('Equipamento2D', fakeDeps([1, 6, 1, 100]));
      assert.equal(c.kind, 'choice');
      assert.deepEqual(c.options.map(o => o.name), ['Adaga', 'Varinha arcana']);
      const [same] = await R.resolveItem('Equipamento2D', fakeDeps([2, 3, 1]));
      assert.equal(same.name, 'Adaga');
    });

    it('mágico: encantos por categoria, "conta como dois" e item específico', async () => {
      const texts = ['Magnífica (Conta como dois encantos)', 'Flamejante', 'Formidável'];
      const draw = async () => ({ d: 1, text: texts.shift() });
      // d6 = 1 (arma), d% 39 (Espada longa), médio = dois encantos: Magnífica ocupa os dois.
      const [m] = await R.resolveItem('Mágico (médio)', fakeDeps([1, 39], { draw }));
      assert.deepEqual(m.enchantments, ['Magnífica']);
      assert.equal(m.priceAdd, 36000);
      const spec = ['Arma específica'];
      const drawSpec = async table => (spec.length ? { d: 95, text: spec.shift() } : { d: 7, uuid: `T.${table}`, name: 'Espada Baronial' });
      const [s] = await R.resolveItem('Mágico (menor)', fakeDeps([2, 39], { draw: drawSpec }));
      assert.include(s, { name: 'Espada Baronial', specific: true });
    });

    it('compêndios: todos os itens das Tabelas 8-3 e 8-4 existem', async () => {
      const missing = [];
      for (const name of R.tableItemNames()) if (!(await A.lookupItem(name))) missing.push(name);
      assert.deepEqual(missing, []);
    });

    it('tabelas do sistema: poção com item e encanto em texto', async () => {
      const p = await A.drawSystemTable('Poções', 20);
      assert.isAtLeast(p.d, 21);
      assert.ok(p.uuid, 'poção sem item');
      const e = await A.drawSystemTable('03 Armas Mágicas');
      assert.isString(e.text);
      assert.isAbove(e.text.length, 2);
    });

    it('tesouro de verdade: ND 1 a 20 rola sem erro', async () => {
      for (const nd of R.NDS) {
        const r = await A.rollTreasure({ nd, kind: 'dobro' });
        assert.equal(r.rolls.length, 4);
      }
    });

    /* ---------- grupo ---------- */

    it('membros e perícias: o melhor do grupo em cada perícia', async () => {
      await A.addMember(ladina);
      await A.addMember(guerreiro);
      await A.addMember(guerreiro);
      assert.deepEqual(A.getGroup().members, [ladina.id, guerreiro.id]);
      const rows = A.skillTable(A.groupMembers());
      const furt = rows.find(r => r.key === 'furt');
      const atle = rows.find(r => r.key === 'atle');
      assert.equal(furt.best.id, ladina.id);
      assert.equal(atle.best.id, guerreiro.id);
      const card = A.memberCard(guerreiro);
      assert.lengthOf(card.top, 4);
      assert.equal(card.money, 300);
    });

    it('estoque: moedas e itens entre a ficha e o estoque', async () => {
      const stash = await A.createStash({ name: '[Teste] Estoque' });
      assert.equal(stash.type, 'simple');
      assert.equal(A.getGroup().stashId, stash.id);
      await A.stash({ op: 'deposit', actorId: guerreiro.id, tc: 150 });
      assert.equal(A.memberCard(guerreiro).money, 150);
      assert.equal(stash.system.dinheiro.tp, 15);
      await A.stash({ op: 'withdraw', actorId: ladina.id, tc: 50 });
      assert.equal(A.memberCard(ladina).money, 550);
      const tocha = guerreiro.items.find(i => i.name === 'Tocha');
      await A.stash({ op: 'store', actorId: guerreiro.id, itemId: tocha.id, qty: 2 });
      assert.equal(guerreiro.items.get(tocha.id).system.qtd, 3);
      const stored = stash.items.find(i => i.name === 'Tocha');
      assert.equal(stored.system.qtd, 2);
      await A.stash({ op: 'take', actorId: ladina.id, itemId: stored.id });
      assert.equal(ladina.items.find(i => i.name === 'Tocha').system.qtd, 2);
      assert.isUndefined(stash.items.find(i => i.name === 'Tocha'));
    });

    it('dividir: partes iguais, o resto fica no estoque', async () => {
      const stash = A.getStash();
      await stash.update({ 'system.dinheiro.tp': 0, 'system.dinheiro.tc': 5, 'system.dinheiro.to': 1 });
      const before = [A.memberCard(ladina).money, A.memberCard(guerreiro).money];
      const r = await A.splitCoins();
      assert.deepEqual(r, { share: 52, members: 2, left: 1 });
      assert.deepEqual([A.memberCard(ladina).money, A.memberCard(guerreiro).money], [before[0] + 52, before[1] + 52]);
      assert.equal(stash.system.dinheiro.tc + stash.system.dinheiro.tp * 10 + stash.system.dinheiro.to * 100, 1);
    });

    it('transferência: item com quantidade e moedas direto de uma ficha para outra', async () => {
      const tocha = ladina.items.find(i => i.name === 'Tocha');
      const before = guerreiro.items.find(i => i.name === 'Tocha')?.system.qtd ?? 0;
      await A.transfer({ fromId: ladina.id, toId: guerreiro.id, itemId: tocha.id, qty: 1 });
      assert.equal(ladina.items.get(tocha.id).system.qtd, 1);
      assert.equal(guerreiro.items.find(i => i.name === 'Tocha').system.qtd, before + 1, 'empilha na tocha que ele já tinha');
      const [l, g] = [A.memberCard(ladina).money, A.memberCard(guerreiro).money];
      await A.transfer({ fromId: ladina.id, toId: guerreiro.id, tc: 25 });
      assert.deepEqual([A.memberCard(ladina).money, A.memberCard(guerreiro).money], [l - 25, g + 25]);
      let error = null;
      try { await A.transfer({ fromId: ladina.id, toId: guerreiro.id, tc: 999999 }); } catch (e) { error = e; }
      assert.match(error?.message ?? '', /não tem/);
    });

    it('mestre: pedido de teste com um botão por personagem e descanso pelo sistema', async () => {
      const skills = A.groupSkills([ladina, guerreiro]);
      assert.ok(skills.some(sk => sk.key === 'furt'));
      const msg = await A.requestTest({ skill: 'furt', cd: 15, actorIds: [ladina.id, guerreiro.id] });
      assert.include(msg.content, 'CD 15');
      assert.equal((msg.content.match(/data-t20tk-grupo-test="furt"/g) ?? []).length, 2);
      await msg.delete();
      assert.ok(globalThis.tormenta20?.applications?.RestConfigDialog, 'janela de descanso do sistema');
    });

    it('teste na tela do jogador: regras do pedido, CD secreta, quem recebe a janela', async () => {
      const T = await tk('grupo/teste-rules.js');
      let r = T.normalizeRequest({ skill: 'perc', cd: '15', secret: true, rollMode: 'xx', actors: ['a', 'b', 'a'] });
      assert.deepEqual(r, { skill: 'perc', label: 'perc', cd: 15, secret: true, rollMode: 'publicroll', actors: ['a', 'b'], results: {} });
      assert.isFalse(T.normalizeRequest({ secret: true }).secret, 'sem CD não há CD secreta');
      r = T.withResult(r, 'a', 17, 'u1');
      assert.deepEqual(r.results.a, { total: 17, passed: true, userId: 'u1' });
      assert.throws(() => T.withResult(r, 'z', 3));
      assert.include(T.summarize(r), { passed: 1, failed: 0, complete: false });
      assert.deepEqual(T.visibleResult(r, 'a'), { total: 17, passed: null }, 'jogador não vê o veredito com CD secreta');
      assert.deepEqual(T.visibleResult(r, 'a', { isGM: true }), { total: 17, passed: true });
      assert.equal(T.cdText(r), 'CD secreta');
      const blind = T.normalizeRequest({ ...r, secret: false, rollMode: 'blindroll' });
      assert.deepEqual(T.visibleResult(blind, 'a'), { total: null, passed: true }, 'às cegas o jogador não vê o total');
      const users = [{ id: 'u1', active: true }, { id: 'u2', active: false }, { id: 'gm', active: true, isGM: true }, { id: 'u3', active: true }];
      const own = { u1: ['a', 'b'], u2: ['b'], gm: ['a', 'b'], u3: ['b'] };
      assert.deepEqual(T.recipients(r, users, [{ id: 'a' }, { id: 'b' }], (u, x) => own[u.id].includes(x.id)), { u1: ['b'], u3: ['b'] }, 'só jogadores conectados com personagem que falta rolar');
    });

    it('teste na tela do jogador: cartão guarda o pedido, anota o resultado e abre a janela', async () => {
      const P = await tk('grupo/teste-pedido.js');
      const msg = await A.requestTest({ skill: 'furt', cd: 12, secret: true, rollMode: 'gmroll', actorIds: [ladina.id, guerreiro.id] });
      try {
        const req = A.requestOf(msg);
        assert.include(req, { skill: 'furt', cd: 12, secret: true, rollMode: 'gmroll' });
        assert.notInclude(msg.content, 'CD 12', 'CD secreta não vai no texto do cartão');
        assert.include(msg.content, 'CD secreta');
        const res = await A.recordResult({ messageId: msg.id, actorId: ladina.id, total: 14 });
        assert.deepEqual(res, { total: 14, passed: true });
        assert.include(A.requestOf(game.messages.get(msg.id)).results[ladina.id], { total: 14, passed: true });
        const el = document.createElement('div');
        el.innerHTML = game.messages.get(msg.id).content;
        Hooks.callAll('renderChatMessageHTML', game.messages.get(msg.id), el, {});
        assert.match(el.querySelector(`[data-test-status="${ladina.id}"]`).textContent, /14 · passou/);
        assert.match(el.querySelector(`[data-test-status="${guerreiro.id}"]`).textContent, /falta rolar/);
        const app = await openApp(() => P.openTestPrompt(msg.id));
        try {
          assert.equal(app.element.querySelectorAll('[data-action="rollTest"]').length, 1, 'só o Guerreiro falta rolar');
          assert.include(app.element.textContent, 'Furtividade');
        } finally { await app.close(); }
      } finally { await msg.delete(); }
    });

    it('entregar tesouro: moedas, riqueza e espada superior com melhorias no estoque', async () => {
      const espada = await A.lookupItem('Espada longa');
      const result = {
        nd: '5', kind: 'padrao', count: 1, rolls: [
          { column: 'dinheiro', d: 70, text: '3d4x10 TO', entries: [{ kind: 'coins', tc: 3000, amount: 30, currency: 'TO' }] },
          { column: 'itens', d: 95, text: 'Superior (2 melhorias)', entries: [{ kind: 'item', uuid: espada.uuid, name: espada.name, img: espada.img, price: espada.price, type: 'arma', superior: 2, upgrades: { melhoria1: 'accurate', melhoria2: 'cruel' }, labels: ['Certeira', 'Cruel'], priceAdd: 3000 }] },
          { column: 'dinheiro', d: 99, text: '1 riqueza média', entries: [{ kind: 'riqueza', tier: 'media', d: 30, value: 140, examples: 'ametista' }] }
        ]
      };
      const stash = A.getStash();
      const money = () => stash.system.dinheiro.tc + stash.system.dinheiro.tp * 10 + stash.system.dinheiro.to * 100;
      const before = money();
      const done = await A.deliverTreasure(result);
      assert.include(done, { tc: 3000, items: 2 });
      assert.equal(money(), before + 3000);
      const sup = stash.items.find(i => i.name.startsWith('Espada Longa superior') || i.name.startsWith('Espada longa superior'));
      assert.ok(sup, 'espada superior não chegou');
      assert.equal(sup.system.upgrades.melhoria1, 'accurate');
      assert.equal(sup.system.upgrades.melhoria2, 'cruel');
      assert.equal(sup.system.preco, espada.price + 3000);
      assert.isTrue(sup.effects.some(e => e.flags?.tormenta20?.upgrade === 'accurate'));
      const riq = stash.items.find(i => i.type === 'tesouro' && i.name.startsWith('Riqueza'));
      assert.equal(riq.system.preco, 140);
    });

    it('laços: só narrativos, um por destino, apagados quando ficam vazios', async () => {
      const L = await tk('grupo/lacos-rules.js');
      let list = L.setBond([], 'b', { feelings: { afeto: 'pos', respeito: 'neg' }, note: ' amigos ' }, 'a');
      assert.deepEqual(list, [{ to: 'b', feelings: { respeito: 'neg', afeto: 'pos' }, note: 'amigos' }]);
      assert.equal(L.bondTone(list[0]), 'mix');
      assert.deepEqual(L.feelingLabels(list[0]), ['Inferioridade', 'Afeto']);
      list = L.setBond(list, 'b', { feelings: { afeto: '', respeito: '' }, note: '' }, 'a');
      assert.deepEqual(list, []);
      assert.deepEqual(L.setBond([], 'a', { note: 'eu mesmo' }, 'a'), []);
      const g = L.bondGraph([{ id: 'a', bonds: [{ to: 'b', feelings: { afeto: 'pos' } }] }, { id: 'b', bonds: [{ to: 'a', feelings: { afeto: 'neg' } }] }, { id: 'c', bonds: [] }]);
      assert.lengthOf(g.nodes, 3);
      assert.deepEqual(g.edges.map(e => [e.tone, e.mutual]), [['pos', true], ['neg', true]]);
      await A.saveBond(ladina, guerreiro.id, { feelings: { confianca: 'pos' }, note: 'salvou minha vida' });
      assert.deepEqual(A.actorBonds(ladina), [{ to: guerreiro.id, feelings: { confianca: 'pos' }, note: 'salvou minha vida' }]);
    });

    it('janela: abas Membros, Perícias, Estoque, Laços e Tesouro', async () => {
      const G = await tk('grupo/grupo-app.js');
      const app = await openApp(() => G.openGrupo({ actor: guerreiro }));
      try {
        assert.equal(app.element.querySelectorAll('.t20tk-gr-card').length, 2);
        assert.ok(app.element.querySelector('[data-action="rest"]'), 'descanso do grupo na aba do mestre');
        assert.ok(app.element.querySelector('[data-action="requestTest"]'), 'pedido de teste na aba do mestre');
        await clickAndRender(app, '[data-action="view"][data-view="pericias"]');
        assert.ok(app.element.querySelector('.t20tk-gr-table td.is-best'));
        await clickAndRender(app, '[data-action="view"][data-view="estoque"]');
        assert.ok(app.element.querySelector('[data-action="split"]'));
        await clickAndRender(app, '[data-action="view"][data-view="lacos"]');
        assert.ok(app.element.querySelector('.t20tk-gr-edge.is-pos'), 'seta do laço não apareceu');
        assert.ok(app.element.querySelector('[data-lacos-to]'), 'editor de laços não apareceu');
        await clickAndRender(app, '[data-action="view"][data-view="tesouro"]');
        await clickAndRender(app, '[data-action="rollTreasure"]', { timeout: 15000 });
        assert.ok(app.treasure, 'tesouro não rolou');
      } finally { await app.close(); }
    });
  });
}
