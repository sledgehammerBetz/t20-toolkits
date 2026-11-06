/**
 * Homebrew do mestre: entradas próprias nos catálogos de Bases, Negócios, Domínios e no tesouro do Grupo.
 * Confere que os catálogos do livro continuam do mesmo tamanho, que o cômodo, a mobília, o ativo e a construção do
 * mestre seguem as regras de lá (pré-requisitos, custo, efeito "Estruturas" na ficha), que apagar tira o efeito,
 * exportar/importar e a janela.
 * Personagem: Mestra de Obras (Misticismo treinado). O setting `homebrew`, `grupo`, `negocios` e `dominios` voltam
 * ao que eram no fim.
 */
import { tk, makeActor, classData, cleanup, openApp, waitFor, wait } from '../helpers.js';

export function homebrewBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Homebrew do mestre', function () {
    this.timeout(60000);
    let H, HA, B, BA, N, NA, D, DA, T, mestra, saved;
    const skill = (a, k) => Number(a.system.pericias[k].value);
    const pm = a => Number(a.system.attributes.pm.max);

    before(async () => {
      H = await tk('homebrew/homebrew-rules.js');
      HA = await tk('homebrew/homebrew-actions.js');
      B = await tk('bases/bases-rules.js');
      BA = await tk('bases/bases-actions.js');
      N = await tk('negocios/negocios-rules.js');
      NA = await tk('negocios/negocios-actions.js');
      D = await tk('dominios/dominios-rules.js');
      DA = await tk('dominios/dominios-actions.js');
      T = await tk('grupo/tesouro-rules.js');
      saved = Object.fromEntries(['homebrew', 'grupo', 'negocios', 'dominios'].map(k => [k, game.settings.get('t20-toolkit', k)]));
      await game.settings.set('t20-toolkit', 'homebrew', {});
      await game.settings.set('t20-toolkit', 'negocios', {});
      await game.settings.set('t20-toolkit', 'dominios', {});
      // Com classe: sem nível o sistema não calcula PV/PM e o +2 PM do cristal não aparece no máximo.
      mestra = await makeActor('Mestra de Obras', { attrs: { int: 2, sab: 2 }, system: { pericias: { mist: { treinado: true } } }, items: [classData('Inventor', 1)] });
      await game.settings.set('t20-toolkit', 'grupo', { name: '[Teste] Grupo', members: [mestra.id] });
    });
    after(async () => {
      for (const b of game.actors.filter(a => a.type === 'bases' && a.name.startsWith('[Teste] '))) await b.delete();
      for (const [k, v] of Object.entries(saved)) await game.settings.set('t20-toolkit', k, v ?? {});
      await cleanup();
    });

    /* ---------- regras ---------- */

    it('ids, resumo automático, bônus fora da lista e faixa de ND', () => {
      let { data, entry } = H.upsertEntry({}, 'comodos', { name: 'Sala de Runas', bonuses: [{ target: 'pericia', skill: 'mist', value: 2 }, { target: 'pm', value: 1 }, { target: 'xx', value: 3 }] });
      assert.equal(entry.id, 'hb-sala-de-runas');
      assert.equal(entry.short, '+2 em Misticismo, +1 PM');
      assert.lengthOf(entry.bonuses, 2, 'alvo desconhecido some');
      ({ data } = H.upsertEntry(data, 'comodos', { name: 'Sala de Runas' }));
      assert.equal(data.comodos[1].id, 'hb-sala-de-runas-2');
      const t = H.normalizeEntry('tesouros', { name: 'X', ndMin: '5', ndMax: '1/2' });
      assert.equal(t.ndMax, '5');
      assert.isNull(H.normalizeEntry('ativos', { name: '  ' }));
      for (const k of Object.keys(H.SKILLS)) assert.ok(CONFIG.T20.pericias[k], `perícia ${k} existe no sistema`);
    });

    it('tesouro do mestre: sai pela chance, com valor ou item ligado', async () => {
      const seq = [31, 40, 7, 99];
      const deps = { roll: async f => (f === '1d100' ? seq.shift() ?? 100 : 1), lookup: async () => null, draw: async () => ({ d: 1, text: 'x' }) };
      const homebrew = [{ id: 'hb-a', name: 'Moeda de Khalmyr', value: 50, chance: 10 }, { id: 'hb-b', name: 'Nunca', value: 1, chance: 5 }];
      const r = await T.rollTreasure({ nd: '1/4', homebrew }, deps);
      const extra = r.rolls.filter(x => x.text.startsWith('Tesouro do mestre'));
      assert.lengthOf(extra, 1);
      assert.deepInclude(extra[0].entries[0], { kind: 'proprio', name: 'Moeda de Khalmyr', value: 50 });
      assert.equal(T.treasureTotals(r).items, 1);
      assert.lengthOf(H.treasuresFor([{ ndMin: '3', ndMax: '5' }], '2'), 0);
      assert.lengthOf(H.treasuresFor([{ ndMin: '3', ndMax: '5' }], '5'), 1);
    });

    /* ---------- no Foundry ---------- */

    it('entradas entram nos catálogos; os do livro não mudam', async () => {
      await HA.saveEntry('comodos', { name: 'Sala de Runas', porte: 'mod', rooms: ['gabinete-mistico'], cost: 2000, bonuses: [{ target: 'pericia', skill: 'mist', value: 2 }] });
      await HA.saveEntry('mobilias', { name: 'Cristal Cantante', price: 500, rooms: ['hb-sala-de-runas'], bonuses: [{ target: 'pm', value: 2 }] });
      await HA.saveEntry('ativos', { name: 'Destilaria', level: 1, bonuses: [{ target: 'pericia', skill: 'vont', value: 1 }], reminder: 'Uma dose por aventura.' });
      await HA.saveEntry('construcoes', { name: 'Torre de Runas', skill: 'mist', cost: 0, income: '1d4', bonuses: [{ target: 'pericia', skill: 'inti', value: 2 }] });
      await HA.saveEntry('tesouros', { name: 'Moeda de Khalmyr', value: 50, ndMin: '1', ndMax: '5', chance: 25 });
      assert.equal(B.COMODOS.length, B.COMODOS_LIVRO.length + 1);
      assert.equal(B.MOBILIAS.length, B.MOBILIAS_LIVRO.length + 1);
      assert.equal(N.ATIVOS.length, N.ATIVOS_LIVRO.length + 1);
      assert.equal(D.CONSTRUCOES.length, D.CONSTRUCOES_LIVRO.length + 1);
      assert.isTrue(B.comodoOf('hb-sala-de-runas').homebrew);
      assert.lengthOf(HA.treasuresForNd('3'), 1);
      assert.lengthOf(HA.treasuresForNd('6'), 0);
    });

    it('cômodo e mobília do mestre: pré-requisitos e bônus no residente', async () => {
      const r = await BA.runOp('create', { name: '[Teste] Oficina Rúnica', tipo: 'residencia', porte: 'min', mode: 'receber', residents: [mestra.id] });
      const base = game.actors.get(r.baseId);
      assert.isFalse(B.canBuildRoom(BA.stateOf(base), 'hb-sala-de-runas').ok, 'porte mínimo');
      await base.update({ 'system.porte': 'mod' });
      assert.match(B.canBuildRoom(BA.stateOf(base), 'hb-sala-de-runas').reason, /Gabinete Místico/);
      const m0 = skill(mestra, 'mist');
      await BA.runOp('buildRoom', { baseId: base.id, comodo: 'gabinete-mistico', free: true });
      const room = await BA.runOp('buildRoom', { baseId: base.id, comodo: 'hb-sala-de-runas', free: true });
      await waitFor(() => skill(mestra, 'mist') === m0 + 3, { what: '+1 do gabinete e +2 da sala de runas' });
      const p0 = pm(mestra);
      const f = await BA.runOp('buyFurniture', { baseId: base.id, mobilia: 'hb-cristal-cantante', free: true, room: room.itemId });
      assert.isTrue(f.ok);
      assert.equal(f.placed, room.itemId, 'instalada na sala de runas');
      await waitFor(() => pm(mestra) === p0 + 2, { what: '+2 PM do cristal' });
      await HA.deleteEntry('mobilias', 'hb-cristal-cantante');
      await waitFor(() => pm(mestra) === p0, { what: 'apagar a mobília tira o efeito' });
      await base.delete();
      await waitFor(() => skill(mestra, 'mist') === m0, { what: 'o efeito sumir com a base' });
    });

    it('ativo e construção do mestre: benefício e rendimento', async () => {
      const v0 = skill(mestra, 'vont');
      const nb = await NA.runOp('create', { name: '[Teste] Alambique', ownerId: mestra.id, asset: 'hb-destilaria', success: true, free: true });
      assert.isTrue(nb.ok);
      await waitFor(() => skill(mestra, 'vont') === v0 + 1, { what: '+1 em Vontade' });
      await NA.runOp('remove', { id: nb.id });
      const i0 = skill(mestra, 'inti');
      const dm = await DA.runOp('create', { name: '[Teste] Runária', regentId: mestra.id, terrain: 'planicie', success: true, free: true });
      const b = await DA.runOp('build', { id: dm.id, building: 'hb-torre-de-runas', success: true, free: true });
      assert.isTrue(b.ok);
      await waitFor(() => skill(mestra, 'inti') === i0 + 2, { what: '+2 em Intimidação' });
      const d = DA.getDomain(dm.id);
      assert.deepInclude(D.buildingIncome(d), { id: 'hb-torre-de-runas', name: 'Torre de Runas', formula: '1d4' });
      await DA.runOp('remove', { id: dm.id });
      await waitFor(() => skill(mestra, 'inti') === i0, { what: 'apagar o domínio tira o efeito' });
    });

    it('exportar e importar (mesmo id troca, o resto soma)', async () => {
      const file = HA.exportHomebrew();
      assert.equal(file.format, 't20-toolkit-homebrew');
      assert.lengthOf(file.comodos, 1);
      await HA.importHomebrew(JSON.stringify({ comodos: [{ ...file.comodos[0], name: 'Sala de Runas Maior' }], ativos: [{ name: 'Estufa de Ervas' }] }));
      const hb = HA.getHomebrew();
      assert.lengthOf(hb.comodos, 1);
      assert.equal(hb.comodos[0].name, 'Sala de Runas Maior');
      assert.lengthOf(hb.ativos, 2);
    });

    it('janela: abas, editar e salvar', async () => {
      const app = await openApp(() => game.t20Toolkit.homebrew.open({ kind: 'comodos' }), { selector: '.t20tk-homebrew' });
      for (const k of H.KINDS) {
        app.element.querySelector(`[data-action="view"][data-view="${k}"]`).click();
        await wait(150);
        assert.equal(app.ui.kind, k);
        assert.ok(app.element.querySelector('.t20tk-hb-form'));
      }
      app.element.querySelector('[data-action="view"][data-view="ativos"]').click();
      await wait(150);
      app.element.querySelector('[data-action="edit"]').click();
      await wait(150);
      app.element.querySelector('input[name="name"]').value = 'Destilaria Real';
      app.element.querySelector('[data-action="addBonus"]').click();
      await wait(150);
      app.element.querySelector('[data-action="save"]').click();
      await waitFor(() => HA.getHomebrew().ativos.some(a => a.name === 'Destilaria Real' && a.bonuses.length === 2), { what: 'salvar pela janela' });
      await app.close();
    });
  });
}
