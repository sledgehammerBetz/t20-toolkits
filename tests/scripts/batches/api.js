/**
 * API para macros (`game.t20Toolkit`): nomes antigos continuam, personagem por nome/id/token, carteira em T$,
 * teste de perícia, resumo de encontro e a ajuda gerada da mesma tabela.
 * Personagem: Comerciante com 1 TO, 5 T$ e 3 TC.
 */
import { makeActor, cleanup, waitFor } from '../helpers.js';

export function apiBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('API para macros', function () {
    this.timeout(30000);
    let api, ana;
    const rejects = async (promise, re) => {
      let error = null;
      try { await promise; } catch (e) { error = e; }
      assert.ok(error, 'devia ter dado erro');
      assert.match(error.message, re);
    };

    before(async () => {
      api = game.t20Toolkit;
      ana = await makeActor('Comerciante', { system: { dinheiro: { to: 1, tp: 5, tc: 3 } } });
    });
    after(cleanup);

    it('os nomes antigos continuam lá', () => {
      for (const p of ['open', 'home.open', 'planner.open', 'leveler.open', 'buscador.open', 'buscador.index', 'grimorio.read', 'engenhocas.activate', 'engenhocas.list', 'grupo.rollTreasure', 'grupo.requestTest', 'regras.setup', 'regras.get', 'theme.set', 'report', 'diagnostics', 'errors']) {
        assert.isFunction(p.split('.').reduce((o, k) => o?.[k], api), p);
      }
      // A constante do código acompanha o module.json (o pacote.sh troca as duas no lançamento).
      assert.strictEqual(api.version, game.modules.get('t20-toolkit').version);
      assert.isTrue(Object.isFrozen(api) && Object.isFrozen(api.carteira));
    });

    it('Aparência: preset e modo por usuário, aplicados na hora nas janelas abertas', async () => {
      const oldPreset = game.settings.get('t20-toolkit', 'preset');
      const oldMode = game.settings.get('t20-toolkit', 'theme');
      const accent = el => { const b = el.querySelector('[data-t20-preset][aria-pressed="true"]'); b.style.transition = 'none'; return getComputedStyle(b).borderTopColor; }; // o preset escolhido tem borda --t20-accent
      let panel;
      try {
        assert.strictEqual(game.settings.settings.get('t20-toolkit.preset').scope, 'user');
        assert.lengthOf(Object.keys(game.settings.settings.get('t20-toolkit.preset').choices), 20, '19 cores e a Minha paleta');
        await rejects(api.theme.setPreset('neon'), /Preset desconhecido/);
        await api.theme.setPreset('joia');
        await api.theme.set('light');
        panel = await api.theme.panel();
        await waitFor(() => panel.element?.querySelector('.t20tk-appearance'), { what: 'o painel Aparência' });
        let shell = panel.element.querySelector('.t20tk-appearance');
        assert.strictEqual(shell.dataset.preset, 'joia');
        await waitFor(() => accent(shell) === 'rgb(31, 61, 132)', { what: 'a cor da Joia (a borda muda com transição)' });
        assert.lengthOf(shell.querySelectorAll('[data-t20-preset]'), 20);
        shell.querySelector('[data-t20-preset="fim"]').click();
        await waitFor(() => api.theme.preset() === 'fim' && shell.dataset.preset === 'fim', { what: 'o preset Fim dos Tempos' });
        shell.querySelector('[data-t20-mode="dark"]').click();
        const cur = () => panel.element.querySelector(".t20tk-appearance");
        await waitFor(() => cur()?.classList.contains("theme-dark") && cur().querySelector("[data-t20-mode=\"dark\"]")?.getAttribute("aria-pressed") === "true", { what: "o modo escuro" });
        shell = cur();
        await waitFor(() => accent(cur()) === 'rgb(255, 93, 71)', { what: 'a cor do Fim dos Tempos (a borda muda com transição)' });
        assert.strictEqual(shell.querySelector('[data-t20-mode="dark"]').getAttribute('aria-pressed'), 'true');
      } finally {
        await panel?.close();
        await api.theme.setPreset(oldPreset);
        await api.theme.set(oldMode);
      }
    });

    it('Aparência: a Cinzel embutida carrega para os títulos', async () => {
      const faces = await document.fonts.load('700 16px "T20 Cinzel"');
      assert.isAbove(faces.length, 0, 'a fonte T20 Cinzel não carregou');
      assert.isTrue(document.fonts.check('700 16px "T20 Cinzel"'));
    });

    it('acha o personagem por ficha, id, UUID e nome', () => {
      for (const ref of [ana, ana.id, ana.uuid, ana.name]) assert.equal(api.actor(ref), ana);
      assert.throws(() => api.actor('[Teste] Ninguém'), /não encontrado/);
    });

    it('carteira em T$: lê, paga com troco, recebe e recusa sem dinheiro', async () => {
      const w = await api.carteira.get(ana.name);
      assert.equal(w.totalTC, 153);
      assert.equal(w.tibares, 15.3);
      assert.isTrue(await api.carteira.canAfford(ana, 15.3));
      assert.isFalse(await api.carteira.canAfford(ana, 15.4));
      const paid = await api.carteira.pay(ana, 12.5);
      assert.equal(paid.totalTC, 28);
      assert.deepEqual([ana.system.dinheiro.to, ana.system.dinheiro.tp, ana.system.dinheiro.tc], [0, 2, 8]);
      const got = await api.carteira.receive(ana.id, 10);
      assert.equal(got.totalTC, 128);
      await rejects(api.carteira.pay(ana, 1000), /não tem/);
      assert.equal(await api.carteira.format(16.5), 'T$ 16,5');
    });

    it('teste de perícia sem pedido rola e dá o veredito', async () => {
      const r = await api.grupo.rollTest(ana, 'luta', { cd: 1 });
      assert.isNumber(r.total);
      assert.isTrue(r.passed);
    });

    it('resumo de encontro: ND, dificuldade e XP', async () => {
      const s = await api.encontros.summary([{ name: 'Goblin', nd: '1/2', qty: 2 }, { name: 'Ogro', nd: '3', qty: 1 }], { level: 3, characters: 4 });
      assert.isNumber(s.nd);
      assert.isString(s.ndLabel);
      assert.ok(s.difficulty);
      assert.equal(s.xp.total, 4000);
      assert.equal(s.xp.each, 1000);
    });

    it('ajuda lista tudo e filtra', () => {
      const all = api.help();
      assert.ok(all.some(r => r.chamada === 'game.t20Toolkit.carteira.pay'));
      assert.ok(api.help('carteira').every(r => /carteira/i.test(r.chamada + r.ajuda)));
    });
  });
}
