/**
 * Configuração guiada: rascunho, perfis de desempenho, estilos de criação e gravação no mundo.
 * Restaura Regras da mesa e as configurações tocadas no fim.
 */
import { tk, waitFor } from '../helpers.js';

const KEYS = ['tableRules', 'powerAutomation', 'directUse', 'grimorioGuard', 'grimorioPerda', 'setupDone'];

export function setupBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Configuração guiada', function () {
    this.timeout(20000);
    let S, R, saved;

    before(async () => {
      S = await tk('core/setup-rules.js');
      R = await tk('regras/regras-app.js');
      saved = Object.fromEntries(KEYS.map(k => [k, game.settings.get('t20-toolkit', k)]));
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set('t20-toolkit', k, v);
      foundry.applications.instances.get('t20tk-regras')?.close();
    });

    it('só avançar não muda nada', () => {
      const cur = R.currentSetupValues();
      const { rules, settings } = S.buildSetupPatch(S.initialDraft(cur));
      for (const [k, v] of Object.entries(settings)) assert.deepEqual(v, game.settings.get('t20-toolkit', k), k);
      const tr = game.settings.get('t20-toolkit', 'tableRules');
      for (const [k, v] of Object.entries(rules)) assert.deepEqual(v, R.currentSetupValues()[k] ?? tr[k], k);
    });

    it('toda opção tem etiqueta de impacto e o porquê', () => {
      for (const o of S.SETUP_OPTIONS) {
        assert.include(['baixo', 'medio', 'alto'], o.impact, o.key);
        assert.isAbove(o.why.length, 10, o.key);
        assert.isTrue(o.options.some(x => x.value === o.default), `${o.key}: padrão entre as opções`);
        assert.isTrue(o.options.some(x => x.value === o.light), `${o.key}: perfil Leve entre as opções`);
      }
    });

    it('perfil Leve desliga o que tem impacto médio ou alto', () => {
      const v = S.profileValues('leve');
      for (const o of S.SETUP_OPTIONS.filter(x => x.impact !== 'baixo')) assert.oneOf(v[o.key], [false, 'off'], o.key);
      assert.equal(S.overallImpact(v), 'baixo');
      assert.equal(S.overallImpact(S.profileValues('completo')), 'alto');
    });

    it('salvar grava Regras da mesa, as configurações e marca como feita', async () => {
      await game.settings.set('t20-toolkit', 'setupDone', '');
      const draft = { step: 3, preset: 'herois', values: S.profileValues('leve') };
      await R.applySetup(draft);
      const rules = game.settings.get('t20-toolkit', 'tableRules');
      assert.include(rules, { openRaces: true, openDevotions: 'both', complications: true, distinctions: true, damageUndo: false, usePreview: false });
      assert.isTrue(rules.ages.herois);
      assert.isFalse(game.settings.get('t20-toolkit', 'powerAutomation'));
      assert.equal(game.settings.get('t20-toolkit', 'setupDone'), game.t20Toolkit.version);
      assert.isFalse(S.shouldAutoOpen({ done: game.settings.get('t20-toolkit', 'setupDone'), isGM: true, isActiveGM: true }));
    });

    it('a janela abre nos quatro passos e no painel com as etiquetas', async () => {
      const app = await R.openRegras({ setup: true });
      for (let i = 0; i < S.SETUP_STEPS.length; i++) {
        app.setup.step = i;
        await app.render({ force: true });
        assert.exists(app.element.querySelector('.t20tk-setup-nav'), `passo ${i}`);
      }
      app.setup = null;
      await app.render({ force: true });
      assert.isAtLeast(app.element.querySelectorAll('.t20tk-impact').length, S.SETUP_OPTIONS.length);
      await app.close();
    });

    it('Regras da mesa: assuntos, busca e a chave que liga', async () => {
      assert.deepEqual(R.firstSentence('Ver p. 281 do livro. <b>Um:</b> dois.'), ['Ver p. 281 do livro.', '<b>Um:</b> dois.']);
      assert.deepEqual(R.firstSentence('<b>Só. Isto</b> aqui'), ['<b>Só. Isto</b> aqui', '']);
      const app = await R.openRegras(), q = s => app.element.querySelector(s), T = await tk('core/table-rules.js'), before = T.getTableRules().openRaces;
      const shown = () => [...app.element.querySelectorAll('.t20tk-rx-rule')].filter(x => x.offsetParent).map(x => x.dataset.rule);
      try {
        q('[data-action="topic"][data-topic="criacao"]').click();
        await waitFor(() => shown().includes('openRaces') && !shown().includes('fumbles'), { what: 'o assunto Personagens' });
        q('[data-rule="openRaces"] [role="switch"]').click();
        await waitFor(() => T.getTableRules().openRaces === !before, { what: 'a regra mudar' });
        const find = q('[name="busca"]');
        find.value = 'falhas criticas';
        find.dispatchEvent(new Event('input', { bubbles: true }));
        assert.include(shown(), 'fumbles', 'a busca acha em qualquer assunto e sem acento');
        assert.notInclude(shown(), 'openRaces');
      } finally { await T.setTableRules({ openRaces: before }); await app.close(); }
    });
  });
}
