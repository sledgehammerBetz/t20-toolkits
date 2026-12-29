/**
 * PV e PM temporários: regras puras (fica o maior, vencer sem devolver o gasto), conceder pelo núcleo, o sistema
 * gastando os temporários primeiro (dano e PM), vencer por cena, por efeito e por aventura, a cura "temporários"
 * do sistema sem acumular, fontes saindo quando o temporário zera e o "+N" da ficha com as fontes.
 */
import { makeActor, classData, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function temporariosBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('PV e PM temporários', function () {
    this.timeout(30000);
    let R, T, actor, saved = {};
    const temp = (a, p = 'pv') => Number(a.system.attributes[p].temp) || 0;
    const value = (a, p = 'pv') => Number(a.system.attributes[p].value) || 0;
    const fontes = a => Object.keys(a.flags?.[MODULE_ID]?.temporarios?.fontes ?? {});
    const reset = async () => { await actor.update({ 'system.attributes.pv.temp': 0, 'system.attributes.pm.temp': 0 }); await T.clearTemp(actor); };

    before(async () => {
      R = await tk('core/temporarios-rules.js');
      T = await tk('core/temporarios.js');
      for (const k of [T.SETTING_AUTO, T.SETTING_DEFAULT]) saved[k] = game.settings.get(MODULE_ID, k);
      await game.settings.set(MODULE_ID, T.SETTING_AUTO, true);
      await game.settings.set(MODULE_ID, T.SETTING_DEFAULT, 'cena');
      actor = await makeActor('Guerreiro dos Temporários', { attrs: { con: 2 }, items: [classData('Guerreiro', 5)] });
      await actor.update({ 'system.attributes.pv.value': 30, 'system.attributes.pm.value': 10 });
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      await cleanup();
    });

    it('regras puras: fica o maior, vencer não devolve o gasto, soma só consigo mesma', () => {
      const a = R.grantPlan({ pv: 3 }, {}, { id: 'missa', nome: 'Missa', pv: 8, expira: 'efeito', efeito: 'E1' });
      assert.deepEqual(a.next, { pv: 8 });
      assert.equal(a.added.pv, 5);
      const f = { [a.key]: a.source };
      const b = R.grantPlan({ pv: 8 }, f, { id: 'drenar', nome: 'Drenar', pv: 5, expira: 'cena' });
      assert.deepEqual(b.next, {}, 'menor que o atual: não muda');
      f[b.key] = b.source;
      assert.deepEqual(R.expirePlan({ pv: 8 }, f, R.expiresBy('efeito', { efeito: 'E1' })).next, { pv: 5 }, 'cai para a maior fonte restante');
      assert.deepEqual(R.expirePlan({ pv: 3 }, f, R.expiresBy('efeito', { efeito: 'E1' })).next, {}, 'o que já foi gasto não volta');
      assert.deepEqual(R.expirePlan({ pv: 20 }, f, R.expiresBy('tudo')).next, {}, 'valor de fora das fontes fica');
      const s1 = R.grantPlan({ pm: 2 }, {}, { id: 'sifao', pm: 2, soma: true });
      assert.deepEqual(s1.next, { pm: 4 });
      assert.equal(R.nonStacking(8, 13, 5), 8, 'cura temporária menor que o atual');
      assert.equal(R.nonStacking(3, 13, 10), 10, 'cura temporária maior');
      assert.deepEqual(R.prunePlan({ pv: 0, pm: 2 }, { a: { id: 'a', pv: 3 }, b: { id: 'b', pv: 2, pm: 2 } }).remove, ['a']);
    });

    it('conceder não acumula e anota a fonte', async () => {
      await reset();
      await T.grantTemp(actor, { id: 'teste-a', nome: 'Fonte A', pv: 8, expira: 'manual' });
      await T.grantTemp(actor, { id: 'teste-b', nome: 'Fonte B', pv: 5, pm: 3, expira: 'cena' });
      assert.equal(temp(actor), 8, 'fica o maior');
      assert.equal(temp(actor, 'pm'), 3);
      assert.sameMembers(fontes(actor), ['teste-a', 'teste-b']);
      const lines = T.tempLines(actor);
      assert.match(lines.pv[0], /Fonte A: 8/);
      assert.lengthOf(lines.pm, 1);
    });

    it('o sistema gasta os temporários primeiro (dano e PM)', async () => {
      const pv = value(actor), pm = value(actor, 'pm');
      await actor.applyDamage(5);
      assert.equal(temp(actor), 3);
      assert.equal(value(actor), pv, 'PV normais intactos');
      await actor.spendMana(2);
      assert.equal(temp(actor, 'pm'), 1);
      assert.equal(value(actor, 'pm'), pm);
    });

    it('fim da cena: só as fontes de cena vencem, e sem devolver o gasto', async () => {
      await reset();
      await T.grantTemp(actor, { id: 'longa', nome: 'Longa', pv: 6, expira: 'manual' });
      await T.grantTemp(actor, { id: 'cena', nome: 'Cena', pv: 10, pm: 2, expira: 'cena' });
      assert.equal(temp(actor), 10);
      await T.sweepTemp('cena');
      await waitFor(() => temp(actor) === 6, { what: 'cair para a fonte que sobrou' });
      assert.equal(temp(actor, 'pm'), 0);
      assert.deepEqual(fontes(actor), ['longa']);
    });

    it('efeito apagado leva os temporários presos a ele', async () => {
      await reset();
      const [fx] = await actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Efeito de teste', img: 'icons/svg/aura.svg', changes: [] }]);
      await T.grantTemp(actor, { id: `fx:${fx.id}`, nome: 'Efeito de teste', pv: 7, expira: 'efeito', efeito: fx.id });
      assert.equal(temp(actor), 7);
      await fx.delete();
      await waitFor(() => temp(actor) === 0, { what: 'os temporários do efeito saírem' });
      assert.lengthOf(fontes(actor), 0);
    });

    it('cura "PV temporários" do sistema não acumula e vira fonte', async () => {
      await reset();
      await T.grantTemp(actor, { id: 'base', nome: 'Base', pv: 8, expira: 'manual' });
      await actor.applyDamageV2(await new Roll('5[curatpv]').evaluate(), -1);
      assert.equal(temp(actor), 8, 'menor que o atual: fica 8 (o sistema daria 13)');
      await actor.applyDamageV2(await new Roll('12[curatpv]').evaluate(), -1);
      assert.equal(temp(actor), 12);
      assert.isTrue(fontes(actor).some(k => k.startsWith('cura')), 'a cura anotada como fonte');
    });

    it('temporário zerado: as fontes daquele recurso saem', async () => {
      await reset();
      await T.grantTemp(actor, { id: 'z', nome: 'Z', pv: 4, expira: 'manual' });
      await actor.applyDamage(10);
      await waitFor(() => !fontes(actor).includes('z'), { what: 'a fonte sair' });
      assert.equal(temp(actor), 0);
    });

    it('fim da aventura e limpar', async () => {
      await reset();
      await T.grantTemp(actor, { id: 'ala-dos-criados', nome: 'Ala dos Criados', pm: 4, expira: 'aventura' });
      await T.grantTemp(actor, { id: 'x', nome: 'X', pv: 3, expira: 'manual' });
      await game.t20Toolkit.temporarios.fimDaAventura();
      await waitFor(() => temp(actor, 'pm') === 0, { what: 'Ala dos Criados vencer' });
      assert.equal(temp(actor), 3);
      await game.t20Toolkit.temporarios.limpar(actor, 'pv');
      assert.equal(temp(actor), 0);
      assert.lengthOf(fontes(actor), 0);
    });

    it('token sem vínculo de uma cena que não está aberta também vence', async () => {
      const { unlinkedActors, someEffect } = await tk('core/scene-actors.js');
      const scene = await Scene.create({ name: '[Teste] Temporários', width: 1000, height: 1000, grid: { size: 100, distance: 1.5 } });
      try {
        const [com, sem] = await scene.createEmbeddedDocuments('Token', [
          { name: 'Com temporário', actorId: actor.id, actorLink: false, x: 0, y: 0 },
          { name: 'Sem temporário', actorId: actor.id, actorLink: false, x: 100, y: 0 }
        ]);
        await T.grantTemp(com.actor, { id: 'token', nome: 'Token', pv: 6, expira: 'cena' });
        await com.actor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Efeito do token', img: 'icons/svg/aura.svg' }]);
        assert.isTrue(someEffect(com._source.delta, e => e.name === 'Efeito do token'), 'o efeito aparece nos dados gravados do token');
        assert.isFalse(someEffect(sem._source.delta, e => e.name === 'Efeito do token'));
        assert.isTrue(unlinkedActors(d => someEffect(d, e => e.name === 'Efeito do token')).has(com.actor));
        await T.sweepTemp('cena');
        assert.equal(temp(com.actor), 0, 'venceu no fim da cena');
      } finally { await scene.delete(); }
    });

    it('a ficha mostra o "+N" com as fontes e o botão de limpar', async () => {
      const V = await tk('ficha/ficha-view.js');
      const html = V.headerHTML({ actor: { name: 'X' }, system: { attributes: { pv: { value: 1, max: 2, temp: 3 }, pm: { value: 1, max: 1, temp: 0 } } } },
        { temps: { pv: ['Missa: 3, enquanto o efeito durar'], pm: [], clearable: true } });
      assert.include(html, 't20tk-fc-temp-clear');
      assert.include(html, 'Missa: 3');
      assert.notInclude(html, 'data-key="pm"', 'sem temporário, sem botão');
    });
  });
}
