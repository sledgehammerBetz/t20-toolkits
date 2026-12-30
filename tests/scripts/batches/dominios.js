/**
 * Domínios (Heróis de Arton, p. 314–327): 80 construções, terreno, governar (exemplo do livro: 2 → 3 com CD 26 e
 * 15 LO), pré-requisitos, batalha simplificada (exemplo do livro), eventos, impostos e manutenção, ações por turno,
 * benefícios na ficha do regente (e de quem o mestre indicar), domínio místico com PM = nível².
 * Personagens: Regente (nobre 1, para ter PV e PM) com T$ 12.000 e Nobreza treinada; Conselheira do grupo. As configurações `grupo` e
 * `dominios` voltam ao que eram no fim.
 */
import { tk, makeActor, classData, cleanup, openApp, waitFor, wait } from '../helpers.js';

export function dominiosBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Domínios', function () {
    this.timeout(60000);
    let R, A, regente, conselheira, savedGroup, savedDom, id;
    const perc = a => Number(a.system.pericias.perc.value);
    const pmMax = a => Number(a.system.attributes.pm.max);
    const has = (a, key) => ([...a.effects].find(e => e.flags?.['t20-toolkit']?.estruturas)?.flags['t20-toolkit'].estruturas ?? []).includes(key);
    const dom = () => A.getDomain(id);
    const rejects = async (promise, re) => {
      let error = null;
      try { await promise; } catch (e) { error = e; }
      assert.ok(error, 'devia ter dado erro');
      assert.match(error.message, re);
    };

    before(async () => {
      R = await tk('dominios/dominios-rules.js');
      A = await tk('dominios/dominios-actions.js');
      savedGroup = game.settings.get('t20-toolkit', 'grupo');
      savedDom = game.settings.get('t20-toolkit', 'dominios');
      await game.settings.set('t20-toolkit', 'dominios', {});
      regente = await makeActor('Regente', { attrs: { int: 2, car: 2 }, system: { pericias: { nobr: { treinado: true } }, dinheiro: { tp: 12000, tc: 0, to: 0 } }, items: [classData('Nobre', 1)] });
      conselheira = await makeActor('Conselheira', { attrs: { sab: 2 } });
      await game.settings.set('t20-toolkit', 'grupo', { name: '[Teste] Grupo', members: [regente.id, conselheira.id] });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'dominios', savedDom ?? {});
      await game.settings.set('t20-toolkit', 'grupo', savedGroup ?? {});
      await cleanup();
    });

    /* ---------- regras ---------- */

    it('80 construções em cinco grupos, todas com pré-requisitos válidos', () => {
      assert.equal(R.CONSTRUCOES_LIVRO.length, 80);
      const by = R.CONSTRUCOES_LIVRO.reduce((m, c) => ({ ...m, [c.skill]: (m[c.skill] ?? 0) + 1 }), {});
      assert.deepEqual(by, { nobr: 40, guer: 10, enga: 10, reli: 10, mist: 10 });
      for (const c of R.CONSTRUCOES) for (const n of c.needs) assert.ok(R.construcaoOf(n), `${c.id} → ${n}`);
      assert.equal(R.UNIDADES.length, 7);
      assert.equal(R.EVENTOS.reduce((s, e) => s + e.to - e.from + 1, 0), 100, 'Tabela 4-13 cobre o d% inteiro');
    });

    it('terreno, governar (exemplo do livro), limite de construções e pré-requisitos', () => {
      const d = R.normalizeDomain({ id: 'x', level: 2, terrain: 'planicie' });
      assert.include(R.governCost(d), { level: 3, cost: 15, dc: 26 });
      assert.equal(R.maxLevel(d), 6);
      assert.equal(R.maxLevel({ ...d, terrain: 'montanha', river: true }), 4, 'montanha 3 + rio');
      assert.equal(R.maxLevel({ ...d, terrain: 'floresta', racial: true }), 6);
      assert.isNull(R.governCost({ ...d, terrain: 'subterraneo' }), 'subterrâneo para no 2');
      assert.equal(R.maxBuildings(d), 6);
      assert.equal(R.buildCost({ cost: 4 }, true), 3, 'Âmago de Escultor: 20% a menos, para baixo');
      assert.equal(R.buildCost({ cost: 1 }, true), 1);
      assert.match(R.canBuild(d, 'castelo').reason, /Forte/);
      assert.match(R.canBuild(d, 'mina').reason, /montanha/);
      assert.isTrue(R.canBuild({ ...d, buildings: ['povoado-afastado'] }, 'mina').ok, 'povoado afastado libera um terreno');
      assert.isFalse(R.canBuild({ ...d, buildings: ['povoado-afastado'], offTerrain: 'madeireira' }, 'mina').ok);
      assert.match(R.canBuild({ ...d, mystic: true }, 'forte').reason, /místico/);
      assert.equal(R.fortification({ buildings: ['forte', 'castelo', 'palicada'] }), 7);
    });

    it('batalha simplificada (exemplo do livro), resultados e popularidade', () => {
      // Duas milícias (Poder 2) e paliçada (+2) contra saqueadores com Poder 5: atacantes +3, defensor +2.
      const d = R.normalizeDomain({ id: 'x', level: 3, units: { milicia: 2 }, buildings: ['palicada'] });
      assert.deepEqual(R.battleMods({ power: R.armyPower(d), enemyPower: 5, fort: R.fortification(d) }), { regentBonus: 2, enemyBonus: 3 });
      assert.equal(R.battleOutcome(10).name, 'Vitória total');
      assert.equal(R.battleOutcome(0).units, '1d3');
      assert.isTrue(R.battleOutcome(-10).level);
      assert.deepEqual(R.shiftPopularity({ popularity: 0, revolt: false }, -1), { popularity: 0, revolt: true });
      assert.deepEqual(R.shiftPopularity({ popularity: 0, revolt: true }, 1), { popularity: 1, revolt: false });
      assert.equal(R.eventByRoll(95 + R.eventRollMod({ buildings: ['mina'] })).id, 'nenhum', 'mina −20%: 95 vira 75');
      assert.equal(R.eventByRoll(-5).id, 'dragao', 'abaixo de 1 vale 1');
      assert.equal(R.taxFormula({ ...d, revolt: true }, 'altos'), '0');
      assert.equal(R.taxFormula({ ...d, mystic: true }), '3');
      assert.equal(R.upkeepOf({ ...d, corte: 'comum' }).total, 3.5);
    });

    it('benefícios: fixos, Oficina nos Ofícios, Mosteiro só divino, Pátio, místico com PM = nível²', () => {
      const d = R.normalizeDomain({ id: 'x', regentId: 'r', level: 3, mystic: true, buildings: ['torre-de-vigia', 'mosteiro', 'patio-de-treinamento', 'oficina'], assign: { oficina: 'o' } });
      const sum = who => R.domainBenefits(d, who).changes.reduce((m, c) => ({ ...m, [c.key]: (m[c.key] ?? 0) + Number(c.value) }), {});
      const r = sum({ id: 'r', divine: true, craftSkills: ['arte'] });
      assert.equal(r['system.pericias.perc.bonus'], 2);
      assert.equal(r['system.attributes.pm.bonus.total'], 12, 'Mosteiro +3 e místico 3² = 9');
      assert.equal(r['system.modificadores.ataque.geral'], 1);
      assert.isUndefined(r['system.pericias.arte.bonus'], 'a oficina foi para outra pessoa');
      assert.equal(sum({ id: 'o', craftSkills: ['arte'] })['system.pericias.arte.bonus'], 2);
    });

    /* ---------- no Foundry ---------- */

    it('criar paga mesmo na falha; o domínio nasce no nível 1 com corte inexistente e popularidade tolerada', async () => {
      const payer = { kind: 'actor', id: regente.id };
      const fail = await A.runOp('create', { name: '[Teste] Pedravale', regentId: regente.id, success: false, payer });
      assert.isFalse(fail.ok);
      assert.equal(regente.system.dinheiro.tp, 7000);
      const ok = await A.runOp('create', { name: '[Teste] Pedravale', regentId: regente.id, terrain: 'planicie', success: true, payer });
      id = ok.id;
      assert.equal(regente.system.dinheiro.tp, 2000);
      assert.include(dom(), { level: 1, corte: 'inexistente', popularity: 2, treasury: 0 });
      assert.equal(R.actionMod(dom()).total, -2, 'corte inexistente');
    });

    it('finanças, construir com LO e benefício na ficha; duas ações por turno', async () => {
      const p0 = perc(regente);
      const f = await A.runOp('finance', { id, direction: 'toLO', amount: 2, wallet: { kind: 'actor', id: regente.id }, success: true });
      assert.equal(f.treasury, 2);
      assert.equal(regente.system.dinheiro.tp, 0);
      const b = await A.runOp('build', { id, building: 'torre-de-vigia', success: true });
      assert.isTrue(b.ok);
      assert.equal(dom().treasury, 0);
      await waitFor(() => perc(regente) === p0 + 2, { what: '+2 em Percepção' });
      assert.isTrue(has(regente, `dominio:${id}`));
      await rejects(A.runOp('festival', { id, success: true }), /Sem ações|tesouro/);
    });

    it('impostos, manutenção da corte sem dinheiro e fim do turno com monstro sem resolver', async () => {
      await A.runOp('patch', { id, data: { level: 3, corte: 'comum', treasury: 0, units: { milicia: 2 }, buildings: ['torre-de-vigia', 'campo-de-treinamento'], events: [{ id: 'monstro', key: 'm1' }] } });
      const t = await A.runOp('taxes', { id, level: 'altos', rolls: { tax: 2 } });
      assert.equal(t.income, 2);
      assert.include(dom().turn, { income: 2 }, 'o turno guarda o que entrou, para o painel');
      assert.equal(dom().corte, 'pobre', 'sem os 3 LO a corte cai');
      assert.equal(dom().turn.mod, -5);
      assert.equal(dom().units.milicia, 2, 'sobrou para as milícias (0,25 cada)');
      assert.equal(dom().popularity, 1, 'impostos altos');
      await rejects(A.runOp('taxes', { id, level: 'baixos' }), /já foram/);
      const e = await A.runOp('endTurn', { id, rolls: { building: 'campo-de-treinamento' } });
      assert.equal(e.turn, dom().turn.n);
      assert.equal(dom().popularity, 0);
      assert.notInclude(dom().buildings, 'campo-de-treinamento');
      assert.equal(dom().turn.mod, 0, 'o −5 só vale naquele turno');
    });

    it('evento, convocar camponeses, batalha e revolta', async () => {
      await A.runOp('patch', { id, data: { treasury: 10, popularity: 1, units: { milicia: 2 }, buildings: ['torre-de-vigia', 'palicada'] } });
      const ev = await A.runOp('event', { id, roll: 65, rolls: { power: 5, leader: 12 } });
      assert.equal(ev.event, 'saqueadores');
      const levy = await A.runOp('levy', { id, rolls: { units: 4 } });
      assert.equal(levy.units, 4);
      assert.isTrue(levy.revolt === false && levy.popularity === 0);
      const key = dom().events[0].key;
      const fight = await A.runOp('battle', { id, key, regentTest: 30, enemyRoll: 1 });
      // Poder 2 + 4 × 0,5 = 4 contra 5: inimigo +1; regente 30 + 2 (paliçada) contra 1 + 12 + 1.
      assert.equal(fight.regent, 32);
      assert.equal(fight.enemy, 14);
      assert.isTrue(fight.win);
      assert.lengthOf(dom().events, 0);
      const ext = await A.runOp('extort', { id, success: true, rolls: { gain: 5 } });
      assert.isTrue(ext.revolt, 'abaixo de odiado começa a revolta');
      await A.runOp('endTurn', { id, rolls: { revolt: 'palicada' } });
      assert.notInclude(dom().buildings, 'palicada', 'a revolta destrói uma construção');
      assert.isUndefined(dom().units.camponeses, 'os camponeses voltam para casa');
    });

    it('governar uma vez por turno e construção para outro personagem (Domínios e o Grupo)', async () => {
      await A.runOp('patch', { id, data: { treasury: 40, level: 2, revolt: false, popularity: 2 } });
      const g = await A.runOp('govern', { id, success: true });
      assert.include(g, { ok: true, cost: 15, level: 3 });
      await rejects(A.runOp('govern', { id, success: true }), /uma vez por turno/);
      const p0 = perc(conselheira);
      await A.runOp('assign', { id, building: 'torre-de-vigia', actorId: conselheira.id });
      await waitFor(() => perc(conselheira) === p0 + 2, { what: 'a torre de vigia para a conselheira' });
      await waitFor(() => !has(regente, `dominio:${id}`), { what: 'o regente sem a torre' });
    });

    it('domínio místico dá PM = nível² ao regente; apagar tira os benefícios', async () => {
      const pm0 = pmMax(regente);
      const m = await A.runOp('create', { name: '[Teste] Torre', regentId: regente.id, terrain: 'montanha', mystic: true, free: true, level: 2 });
      await waitFor(() => pmMax(regente) === pm0 + 4, { what: '+4 PM' });
      await rejects(A.runOp('build', { id: m.id, building: 'forte', success: true, free: true }), /místico/);
      await A.runOp('remove', { id: m.id });
      await A.runOp('remove', { id });
      await waitFor(() => pmMax(regente) === pm0 && !has(conselheira, `dominio:${id}`), { what: 'os efeitos saírem' });
    });

    /* ---------- janela ---------- */

    it('janela: lista, turno e novo domínio', async () => {
      const r = await A.runOp('create', { name: '[Teste] Vale', regentId: regente.id, free: true, level: 3, corte: 'rica', treasury: 20 });
      const app = await openApp(() => game.t20Toolkit.dominios.open({ actor: regente, id: r.id }), { selector: '.t20tk-dominios' });
      assert.ok(app.element.querySelector('.t20tk-dm-map'), 'mapa na aba Turno');
      assert.ok(app.element.querySelector('[data-action="rollEvent"]'), 'o passo seguinte é o evento');
      app.element.querySelector('.t20tk-es-tabs [data-tab="construcoes"]').click();
      await wait(200);
      app.element.querySelector('[data-action="lot"][data-building="fazenda"]').click();
      await wait(200);
      assert.ok(app.element.querySelector('[data-action="build"][data-building="fazenda"]:not([disabled])'), 'construir fica no painel');
      app.element.querySelector('.t20tk-es-tabs [data-tab="tropas"]').click();
      await wait(200);
      assert.equal(app.element.querySelectorAll('.t20tk-dm-unit').length, 6);
      app.element.querySelector('.t20tk-es-tabs [data-tab="batalhas"]').click();
      await wait(200);
      assert.ok(app.element.querySelector('.t20tk-dm-scale'));
      await app.close();
      const nova = await openApp(() => game.t20Toolkit.dominios.open({ actor: regente, nova: true }), { selector: '.t20tk-dominios' });
      assert.ok(nova.element.querySelector('[data-action="create"]'));
      await nova.close();
      await A.runOp('remove', { id: r.id });
    });
  });
}
