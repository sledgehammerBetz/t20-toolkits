/**
 * Negócios (Fim dos Tempos, p. 309–312): 45 ativos, pré-requisitos, subir de nível (exemplo do livro: 3 → 4 com
 * CD 28 e T$ 4.000; Escritório e Estúdio), rendimento (Empório em TO), Cassino, Espionagem Industrial, benefícios
 * para o dono e o grupo, quem está longe, e estruturas que não se acumulam (base + negócio = o maior).
 * Personagens: Mercadora com T$ 3.000 e Nobreza treinada; Sócio do grupo. A configuração `grupo` e `negocios` volta
 * ao que era no fim.
 */
import { tk, makeActor, cleanup, openApp, waitFor, wait } from '../helpers.js';

export function negociosBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Negócios', function () {
    this.timeout(60000);
    let R, A, mercadora, socio, savedGroup, savedBiz;
    const conh = a => Number(a.system.pericias.conh.value);
    const has = (a, key) => (a.effects.find(e => e.flags?.['t20-toolkit']?.estruturas)?.flags['t20-toolkit'].estruturas ?? []).includes(key);
    const rejects = async (promise, re) => {
      let error = null;
      try { await promise; } catch (e) { error = e; }
      assert.ok(error, 'devia ter dado erro');
      assert.match(error.message, re);
    };

    before(async () => {
      R = await tk('negocios/negocios-rules.js');
      A = await tk('negocios/negocios-actions.js');
      savedGroup = game.settings.get('t20-toolkit', 'grupo');
      savedBiz = game.settings.get('t20-toolkit', 'negocios');
      await game.settings.set('t20-toolkit', 'negocios', {});
      mercadora = await makeActor('Mercadora', { attrs: { int: 2, car: 2 }, system: { pericias: { nobr: { treinado: true } }, dinheiro: { tp: 3000, tc: 0, to: 0 } } });
      socio = await makeActor('Sócio', { attrs: { for: 2 } });
      await game.settings.set('t20-toolkit', 'grupo', { name: '[Teste] Grupo', members: [mercadora.id, socio.id] });
    });
    after(async () => {
      for (const b of game.actors.filter(a => a.type === 'bases' && a.name.startsWith('[Teste] '))) await b.delete();
      await game.settings.set('t20-toolkit', 'negocios', savedBiz ?? {});
      await game.settings.set('t20-toolkit', 'grupo', savedGroup ?? {});
      await cleanup();
    });

    /* ---------- regras ---------- */

    it('45 ativos, pré-requisitos e custo para subir (exemplo do livro)', () => {
      assert.equal(R.ATIVOS_LIVRO.length, 45);
      const b = R.normalizeBusiness({ id: 'x', level: 3, assets: ['bazar', 'botica', 'oficina'] });
      assert.deepEqual(R.levelUpCost(b), { level: 4, cost: 4000, dc: 28 });
      assert.deepEqual(R.levelUpCost({ ...b, assets: ['escritorio', 'estudio'] }), { level: 4, cost: 2000, dc: 23 });
      const novo = R.normalizeBusiness({ id: 'y', level: 1, assets: [] });
      assert.isFalse(R.canTakeAsset(novo, 'alfaiataria').ok, 'precisa de Oficina');
      assert.isFalse(R.canTakeAsset(novo, 'academia').ok, 'nível 7');
      assert.isFalse(R.canTakeAsset(novo, 'propaganda').ok, 'nível 2');
      assert.isTrue(R.canTakeAsset(b, 'alfaiataria').ok);
      assert.isFalse(R.canTakeAsset(b, 'laboratorio-secreto', { level: 5 }).ok, 'precisa de Fachada');
    });

    it('rendimento, Empório, Cassino e Mercado Multinivelado', () => {
      const b = R.normalizeBusiness({ id: 'x', level: 5, assets: ['bazar'] });
      assert.include(R.incomeOf(b), { tibares: 500, currency: 'T$' });
      assert.include(R.incomeOf(b, 18), { tibares: 900, tested: true }, 'teste 18 × 10 × 5');
      const e = { ...b, assets: ['bazar', 'emporio'] };
      assert.include(R.incomeOf(e), { amount: 500, currency: 'TO', tibares: 5000 });
      assert.deepEqual(R.gambleOf({ level: 3 }, 4), { win: true, to: 90, tibares: 900 });
      assert.deepEqual(R.gambleOf({ level: 3 }, 5), { win: false, to: -45, tibares: -450 });
      assert.equal(R.recruitIncome({ level: 3 }, 5), 900, 'multiplicador até o nível');
    });

    it('benefícios: fixos, Oficina nos Ofícios, Altar só divino, Marah por patamar, Propaganda e Espionagem', () => {
      const b = R.normalizeBusiness({ id: 'x', level: 6, assets: ['livraria', 'oficina', 'altar', 'salao-de-marah', 'propaganda', 'espionagem-industrial'], choices: { propaganda: 'enga', 'espionagem-industrial': 'botica' } });
      const fx = who => Object.fromEntries(R.businessBenefits(b, who).changes.reduce((m, c) => m.set(c.key, (m.get(c.key) ?? 0) + Number(c.value)), new Map()));
      const arcano = fx({ arcane: true, level: 11, craftSkills: ['arte'] });
      assert.equal(arcano['system.pericias.conh.bonus'], 1);
      assert.equal(arcano['system.pericias.arte.bonus'], 1);
      assert.equal(arcano['system.pericias.enga.bonus'], 1);
      assert.equal(arcano['system.pericias.fort.bonus'], 1, 'Botica copiada');
      assert.equal(arcano['system.attributes.pm.bonus.total'], 3, 'Marah no patamar campeão; Altar não vale');
      assert.equal(fx({ divine: true, level: 1 })['system.attributes.pm.bonus.total'], 3, 'Altar +2 e Marah +1');
    });

    /* ---------- no Foundry ---------- */

    it('abrir paga mesmo na falha; o dono e o grupo recebem; quem está longe não', async () => {
      const payer = { kind: 'actor', id: mercadora.id };
      const fail = await A.runOp('create', { name: '[Teste] Banca', ownerId: mercadora.id, asset: 'livraria', success: false, payer });
      assert.isFalse(fail.ok);
      assert.equal(mercadora.system.dinheiro.tp, 2000);
      const c0 = conh(socio);
      const ok = await A.runOp('create', { name: '[Teste] Livros', ownerId: mercadora.id, asset: 'livraria', success: true, payer });
      assert.isTrue(ok.ok);
      assert.equal(mercadora.system.dinheiro.tp, 1000);
      await waitFor(() => conh(socio) === c0 + 1, { what: '+1 em Conhecimento no sócio' });
      assert.isTrue(has(mercadora, `negocio:${ok.id}`));
      await A.runOp('away', { id: ok.id, actorId: socio.id, away: true });
      await waitFor(() => conh(socio) === c0, { what: 'o sócio longe perder o bônus' });
      await A.runOp('away', { id: ok.id, actorId: socio.id, away: false });
      await waitFor(() => conh(socio) === c0 + 1, { what: 'o sócio de volta' });
      await rejects(A.runOp('addAsset', { id: ok.id, asset: 'botica' }), /Sem vaga/);
    });

    it('subir de nível com ativo novo, rendimento e Cassino com dívida', async () => {
      const b = A.getBusinesses().find(x => x.name === '[Teste] Livros');
      const payer = { kind: 'actor', id: mercadora.id };
      await rejects(A.runOp('levelUp', { id: b.id, asset: 'alfaiataria', success: true, payer }), /Oficina/);
      await mercadora.update({ 'system.dinheiro.tp': 2000 });
      const up = await A.runOp('levelUp', { id: b.id, asset: 'cassino', success: true, payer });
      assert.equal(up.level, 2);
      assert.equal(mercadora.system.dinheiro.tp, 0, 'T$ 1.000 × 2');
      const inc = await A.runOp('income', { id: b.id });
      assert.equal(inc.tibares, 200);
      assert.equal(mercadora.system.dinheiro.tp, 200);
      // Perde TO 20 (T$ 200) e fica sem nada; perde de novo e fica devendo; ganha TO 40 e paga a dívida.
      let g = await A.runOp('gamble', { id: b.id, die: 1 });
      assert.include(g, { paid: 200, debt: 0 });
      g = await A.runOp('gamble', { id: b.id, die: 3 });
      assert.include(g, { paid: 0, debt: 200 });
      g = await A.runOp('gamble', { id: b.id, die: 2 });
      assert.include(g, { received: 200, debt: 0 });
      assert.equal(mercadora.system.dinheiro.tp, 200);
      // Diário: abriu, subiu, rendeu e apostou, mais novo primeiro.
      const lines = R.logLines(A.getBusiness(b.id)).map(l => l.text);
      assert.match(lines[0], /^Cassino \(2\): ganhou T\$ 400/);
      assert.isTrue(lines.some(t => /^Rendeu 200 T\$ para /.test(t)), 'rendimento');
      assert.isTrue(lines.some(t => /^Subiu para o nível 2 .*Cassino/.test(t)), 'nível e ativo');
      assert.match(lines.at(-1), /^Aberto/);
    });

    it('diário: guarda as últimas linhas, mais novo no fim', () => {
      let b = R.normalizeBusiness({ id: 'x', name: 'X' });
      assert.deepEqual(b.log, []);
      for (let i = 0; i < R.LOG_MAX + 5; i++) b = R.withLog(b, `linha ${i}`, { at: i + 1, user: 'Mestre' });
      b = R.normalizeBusiness(b);
      assert.lengthOf(b.log, R.LOG_MAX);
      assert.equal(b.log.at(-1).text, `linha ${R.LOG_MAX + 4}`);
      assert.equal(R.logLines(b)[0].text, `linha ${R.LOG_MAX + 4}`);
      assert.lengthOf(R.normalizeLog([{ text: '' }, null, { text: 'ok' }]), 1);
    });

    it('estruturas não se acumulam: base com biblioteca + livraria = +1; base Empreendimento vira negócio', async () => {
      const B = await tk('bases/bases-actions.js');
      const c0 = conh(socio);
      const r = await B.runOp('create', { name: '[Teste] Sede', tipo: 'empreendimento', porte: 'mod', mode: 'receber', residents: [socio.id] });
      await B.runOp('buildRoom', { baseId: r.baseId, comodo: 'biblioteca', free: true });
      await waitFor(() => has(socio, `base:${r.baseId}`), { what: 'a base no efeito' });
      assert.equal(conh(socio), c0, 'a livraria já dava +1; a biblioteca não soma');
      const nb = await A.runOp('create', { ownerId: socio.id, baseId: r.baseId });
      assert.isTrue(nb.ok);
      assert.equal(A.linkedBusiness(r.baseId)?.id, nb.id);
      await rejects(A.runOp('create', { ownerId: socio.id, baseId: r.baseId }), /já é um negócio/);
    });

    it('fechar o negócio tira os benefícios', async () => {
      const b = A.getBusinesses().find(x => x.name === '[Teste] Livros');
      await A.runOp('remove', { id: b.id });
      await waitFor(() => !has(mercadora, `negocio:${b.id}`), { what: 'o efeito sair' });
    });

    /* ---------- janela ---------- */

    it('janela: lista, detalhes e novo negócio', async () => {
      const app = await openApp(() => game.t20Toolkit.negocios.open({ actor: mercadora }), { selector: '.t20tk-negocios' });
      assert.ok(app.element.querySelector('.t20tk-ng-side'));
      const shops = app.element.querySelectorAll('.t20tk-ng-shop');
      assert.equal(shops.length, app.business.level, 'uma vitrine por nível, com ativo ou livre');
      await app.close();
      const nova = await openApp(() => game.t20Toolkit.negocios.open({ actor: mercadora, nova: true }), { selector: '.t20tk-negocios' });
      nova.element.querySelector('.t20tk-cn-card[data-asset="livraria"]').click();
      await wait(200);
      assert.equal(nova.ui.asset, 'livraria', 'o cartão escolhe o primeiro ativo');
      assert.ok(nova.element.querySelector('[data-action="create"]'));
      await nova.close();
    });
  });
}
