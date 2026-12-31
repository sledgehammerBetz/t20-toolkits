/**
 * Grupo: membros, perícias do grupo, estoque comum (moedas e itens), divisão do dinheiro, transferência entre fichas,
 * descanso e pedido de teste do mestre (com a janela na tela do jogador), e tesouro por ND.
 * Tesouro: Tabela 8-1 (JdA p. 328–329), riquezas 8-2 (p. 330), diversos e equipamento 8-3/8-4 (p. 331),
 * melhorias 8-5 (p. 332) com preço da Tabela 3-7 (p. 164), encantos com preço da Tabela 8-7 (p. 334).
 * Personagens: Ladina com Furtividade treinada e T$ 50; Guerreiro com Atletismo treinado, 3 TO e 5 Tochas.
 */
import { tk, makeActor, itemData, cleanup, openApp, clickAndRender, waitFor } from '../helpers.js';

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

    it('Triplo rola três vezes em cada coluna', async () => {
      const r = await R.rollTreasure({ nd: '1/4', kind: 'triplo' }, fakeDeps([1, 1, 1, 1, 1, 1]));
      assert.equal(r.rolls.length, 6);
      assert.isTrue(R.KINDS.some(k => k.id === 'triplo'));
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
      assert.isAbove(e3.priceAdd, 3000, 'soma o preço do material (Tabela 3-9)');
      // Os seis materiais da tabela têm chave no sistema (Aço-rubi, Gelo eterno, Madeira Tollon e Matéria vermelha saíam sem).
      for (const [name, key] of R.MATERIALS) assert.exists(CONFIG.T20.specialMaterials[key], name);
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

    it('livros: itens de outros livros só entram nas Tabelas 8-3 e 8-4 quando ligados, um número a mais cada', async () => {
      assert.equal(R.extraSlot({ type: 'arma', system: { preco: 10 } }, 'HdA - Itens/Armas/Marciais'), 'arma');
      assert.isNull(R.extraSlot({ type: 'arma', system: { preco: 10 } }, 'HdA - Itens Mágicos/Armas Específicas'), 'mágico entrou');
      assert.isNull(R.extraSlot({ type: 'arma', system: { preco: 0 } }, 'HdA - Itens/Armas'), 'sem preço entrou');
      assert.equal(R.extraSlot({ type: 'equipamento', system: { tipo: 'escudo', preco: 5 } }, 'HdA - Itens/Armaduras e Escudos'), 'armadura');
      assert.isNull(R.extraSlot({ type: 'equipamento', system: { tipo: 'leve', preco: 5 } }, 'HdA - Itens/Vestuário'), 'Tonsura não é armadura');
      assert.equal(R.extraSlot({ type: 'equipamento', system: { tipo: 'traje', preco: 5 } }, 'HdA - Itens/Vestuário'), 'diverso');
      assert.equal(R.extraSlot({ type: 'equipamento', system: { tipo: 'esoterico', preco: 5 } }, 'Ameaças - Itens/Esotéricos'), 'esoterico');
      assert.equal(R.extraSlot({ type: 'consumivel', system: { tipo: 'ammo', preco: 5 } }, 'HdA - Itens/Armas/Munições'), 'arma');
      assert.isNull(R.extraSlot({ type: 'consumivel', system: { tipo: 'food', preco: 5 } }, 'DdA - Alimentação'), 'comida entrou');
      assert.isNull(R.extraSlot({ type: 'equipamento', system: { tipo: 'acessorio', preco: 5 } }, 'DdA - Itens Litúrgicos/Acessórios'), 'litúrgico entrou');
      for (const path of ['HdA - Itens/Serviços', 'HdA - Itens/Veículos', 'HdA - Itens/Aparatos', 'DB - Itens/Divinas Organizações']) assert.isNull(R.extraSlot({ type: 'equipamento', system: { tipo: 'traje', preco: 5 } }, path), `${path} entrou`);
      assert.includeMembers(R.BOOKS.map(b => b.pack), ['bestiario-de-arton', 'uma-visita-a-vectora', 'so-aventuras', 'revista-tormenta20', 'dragao-brasil']);
      const extras = { diverso: [{ name: 'Estetoscópio', uuid: 'U.estet', book: 'Heróis de Arton' }], arma: [], armadura: [], esoterico: [] };
      assert.equal(R.extraDie(extras, 'diverso'), 101);
      assert.equal(R.extraDie(null, 'arma'), 100);
      assert.equal(R.extraPick('diverso', 1, extras).name, 'Ácido');
      assert.equal(R.extraPick('diverso', 101, extras).uuid, 'U.estet');
      const formulas = [];
      const deps = { ...fakeDeps([101]), extras, lookup: async (name, o) => ({ uuid: o?.uuid ?? `X.${name}`, name, img: '', price: 30, type: 'tesouro' }) };
      const roll = deps.roll;
      deps.roll = async (f, label) => { formulas.push([f, label]); return roll(f); };
      const [e] = await R.resolveItem('Diverso', deps);
      assert.equal(e.uuid, 'U.estet');
      assert.equal(e.book, 'Heróis de Arton');
      assert.deepEqual(formulas, [['1d101', 'Item diverso (Tabela 8-3)']]);
      const plain = await R.resolveItem('Diverso', fakeDeps([1]));
      assert.equal(plain[0].name, 'Ácido');
    });

    it('livros: itens comuns do Suplementos de Arton, sem os mágicos; o mestre liga e desliga', async function () {
      const L = await tk('grupo/tesouro-livros.js');
      const saved = game.settings.get('t20-toolkit', 'tesouroLivros');
      const S = await tk('core/supplements.js');
      if (!S.supplementPack('herois-de-arton')) this.skip();
      try {
        assert.deepEqual(L.getBooks(), L.normalizeBooks(saved));
        await L.setBooks({ herois: true });
        assert.isTrue(L.getBooks().herois);
        const ex = await L.treasureExtras(L.getBooks(), { coreNames: R.tableItemNames() });
        const names = slot => ex[slot].map(x => x.name);
        assert.include(names('arma'), 'Adaga Oposta');
        assert.notInclude(names('arma'), 'Espada do Guardião', 'arma mágica entrou');
        assert.include(names('armadura'), 'Broquel');
        assert.include(names('diverso'), 'Estetoscópio');
        assert.notInclude(names('diverso'), 'Elixir da eternidade', 'acessório mágico entrou');
        assert.isTrue(ex.arma.every(x => x.book === 'Heróis de Arton'));
        for (const nd of ['1', '4', '9']) await A.rollTreasure({ nd, kind: 'dobro' });
      } finally { await game.settings.set('t20-toolkit', 'tesouroLivros', saved ?? {}); }
    });

    it('passo a passo: cada dado espera alguém rolar, na ordem, com o nome da tabela; cancelar para tudo', async () => {
      const P = await tk('grupo/tesouro-passo.js');
      const before = new Set(game.messages.map(m => m.id));
      try {
        const st = new P.TreasureSteps({});
        const running = A.rollTreasure({ nd: '1', kind: 'padrao', roll: st.roll, bonus: 0 });
        let result = null;
        running.then(r => { result = r; });
        for (let guard = 0; !result && guard < 40; guard++) {
          await waitFor(() => st.pending || result, { what: 'o próximo dado' });
          if (st.pending) await st.rollHere();
        }
        st.close();
        assert.ok(result, 'o tesouro não terminou');
        assert.match(st.steps[0].label, /^Dinheiro \(Tabela 8-1, ND 1\)/);
        const itens = st.steps.findIndex(x => /^Itens \(Tabela 8-1, ND 1\)/.test(x.label));
        assert.isAbove(itens, 0, 'o dado dos Itens vem depois do Dinheiro (e das moedas, se saíram)');
        assert.equal(result.rolls[0].d, st.steps[0].total);
        assert.equal(st.steps[0].by, game.user.name);

        const remote = new P.TreasureSteps({ userId: 'jogadorTeste0001' });
        const r2 = remote.roll('1d100', 'Dinheiro');
        const stepId = remote.pending.stepId;
        remote.receive(stepId, { author: { id: 'outroJogador0001' }, rolls: [{ formula: '1d100', total: 7 }] });
        assert.ok(remote.pending, 'aceitou a rolagem de outro jogador');
        remote.receive(stepId, { author: { id: 'jogadorTeste0001' }, rolls: [{ formula: '1d20', total: 7 }] });
        assert.ok(remote.pending, 'aceitou outra fórmula');
        remote.receive(stepId, { author: { id: 'jogadorTeste0001' }, rolls: [{ formula: '1d100', total: 42 }] });
        assert.equal(await r2, 42);
        remote.close();

        const c = new P.TreasureSteps({});
        const r3 = A.rollTreasure({ nd: '2', roll: c.roll, bonus: 0 });
        await waitFor(() => c.pending, { what: 'o primeiro dado' });
        c.close({ cancel: true });
        let err = null;
        try { await r3; } catch (e) { err = e; }
        assert.match(err?.message ?? '', /cancelado/);
      } finally {
        const mine = game.messages.filter(m => !before.has(m.id) && String(m.flavor ?? '').startsWith('Tesouro — ')).map(m => m.id);
        if (mine.length) await ChatMessage.deleteDocuments(mine);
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

    it('colegas e entrega: o que se vê de PV e PM, quando a entrega pede aceite', async () => {
      const E = await tk('grupo/entrega-rules.js');
      const pv = { value: 12, max: 30 };
      assert.deepEqual(E.vitalsView('PV', pv, 'status', true), { show: 'full', pct: 40, text: '12/30' }, 'dono e mestre veem tudo');
      assert.deepEqual(E.vitalsView('PV', pv, 'bars', false), { show: 'bar', pct: 40, text: '' });
      assert.equal(E.vitalsView('PV', pv, 'status', false).text, 'Muito ferido');
      assert.equal(E.vitalsView('PV', pv, 'none', false).show, 'none');
      assert.equal(E.vitalsView('PV', pv, 'xyz', false).show, 'full', 'valor estranho vira Números');
      assert.deepEqual(['PV', 'PV', 'PV', 'PV'].map((k, i) => E.vitalsWord(k, [{ value: 30, max: 30 }, { value: 20, max: 30 }, { value: 5, max: 30 }, { value: 0, max: 30 }][i])),
        ['Ileso', 'Ferido', 'Muito ferido', 'Caído']);
      assert.equal(E.vitalsWord('PM', { value: 0, max: 10 }), 'Sem PM');
      assert.isFalse(E.needsAcceptance({ confirm: false, receivers: ['b'], giver: 'a' }));
      assert.isTrue(E.needsAcceptance({ confirm: true, receivers: ['b'], giver: 'a' }));
      assert.isFalse(E.needsAcceptance({ confirm: true, receivers: ['a'], giver: 'a' }), 'a ficha é do próprio jogador');
      assert.isFalse(E.needsAcceptance({ confirm: true, receivers: ['b'], giver: 'a', stash: true }), 'estoque recebe direto');
      assert.isFalse(E.needsAcceptance({ confirm: true, receivers: [], giver: 'a' }), 'ficha sem jogador recebe direto');
      assert.isNull(E.normalizeOffer({ fromId: 'x', toId: 'y', by: 'u', tc: 0 }), 'sem item e sem dinheiro');
      const offer = E.normalizeOffer({ fromId: 'x', toId: 'y', by: 'u', tc: 25 });
      assert.deepEqual(E.offerRights(offer, { userId: 'u' }), { accept: false, decline: true }, 'quem entrega só cancela');
      assert.deepEqual(E.offerRights(offer, { userId: 'v', ownsTarget: true }), { accept: true, decline: true });
      assert.deepEqual(E.offerRights({ ...offer, state: 'accepted' }, { isGM: true }), { accept: false, decline: false });
      assert.include(A.normalizeGroup({}), { vitals: 'all', confirmGive: false });
      assert.include(A.normalizeGroup({ vitals: 'bars', confirmGive: 1 }), { vitals: 'bars', confirmGive: true });
    });

    it('entrega com aceite: nada sai da ficha até aceitar; recusar não mexe em nada', async () => {
      const [l, g] = [A.memberCard(ladina).money, A.memberCard(guerreiro).money];
      const out = await A.offerTransfer({ fromId: ladina.id, toId: guerreiro.id, tc: 10 });
      assert.isTrue(out.pending);
      const msg = await waitFor(() => game.messages.contents.findLast(m => A.offerOf(m)?.fromId === ladina.id && A.offerOf(m)?.state === 'pending'), { what: 'o cartão da oferta' });
      assert.deepEqual([A.memberCard(ladina).money, A.memberCard(guerreiro).money], [l, g], 'ainda não mexeu');
      const html = await msg.renderHTML();
      assert.ok(html.querySelector('[data-t20tk-offer="accept"]'), 'mestre vê Aceitar');
      await A.answerOffer(msg.id, true);
      assert.deepEqual([A.memberCard(ladina).money, A.memberCard(guerreiro).money], [l - 10, g + 10]);
      assert.equal(A.offerOf(game.messages.get(msg.id)).state, 'accepted');
      let error = null;
      try { await A.answerOffer(msg.id, true); } catch (e) { error = e; }
      assert.match(error?.message ?? '', /já foi resolvida/);
      const tocha = ladina.items.find(i => i.name === 'Tocha');
      const qtd = tocha.system.qtd;
      await A.offerTransfer({ fromId: ladina.id, toId: guerreiro.id, itemId: tocha.id, qty: 1 });
      const msg2 = await waitFor(() => game.messages.contents.findLast(m => A.offerOf(m)?.itemId === tocha.id && A.offerOf(m)?.state === 'pending'), { what: 'a oferta do item' });
      await A.answerOffer(msg2.id, false);
      assert.equal(ladina.items.get(tocha.id).system.qtd, qtd, 'recusada: a tocha fica');
      assert.equal(A.offerOf(game.messages.get(msg2.id)).state, 'declined');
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
        assert.ok(app.element.querySelector('[name="stepMode"]'), 'sem a escolha do passo a passo');
        await clickAndRender(app, '[data-action="rollTreasure"]', { timeout: 15000 });
        assert.ok(app.treasure, 'tesouro não rolou');
        app.ui.stepMode = 'passo';
        app.ui.stepUser = '';
        await app.render();
        assert.ok(app.element.querySelector('[name="stepUser"]'), 'sem a escolha de quem rola');
        await new Promise(done => { setTimeout(done, 600); }); // clique seguido no mesmo botão conta como clique duplo (single, ui/frame.js)
        app.element.querySelector('[data-action="rollTreasure"]').click();
        await waitFor(() => app.element.querySelector('[data-action="rollStep"]'), { what: 'o botão Rolar do passo a passo' });
        await clickAndRender(app, '[data-action="cancelSteps"]');
        await waitFor(() => !app.steps, { what: 'o fim do passo a passo' });
      } finally { await app.close(); }
    });
  });
}
