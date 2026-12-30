/**
 * Dano por acerto (RD, os dois tipos de imunidade, fortificação), durações variadas e os efeitos dos encantos, das
 * inovações e das maldições. Personagem com 100 PV.
 */
import { makeActor, addItems, classData, cleanup, tk, wait, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

export function danoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Dano, defesas e encantos', function () {
    this.timeout(60000);
    let D, C, M, X, E, I, ana, saved;
    const pv = () => Number(ana.system.attributes.pv.value);
    const reset = () => ana.update({ 'system.attributes.pv.value': 100, 'system.attributes.pv.temp': 0 });
    const roll = f => new Roll(f, {}, { type: 'damage' }).evaluate();
    // Cair e levantar mexem nas condições por conta própria: espera assentar antes de apagar o que sobrou.
    const clear = async () => { await wait(400); await ana.deleteEmbeddedDocuments('ActiveEffect', ana.effects.map(e => e.id)); };
    const armor = async upgrades => {
      const [item] = await addItems(ana, [{ name: 'Peça de Teste', type: 'equipamento', system: { tipo: 'pesada', equipado: 1, equipado2: { slot: 1, type: 'body' }, enableAutoUpgrades: true, upgrades } }]);
      await M.syncEnchantEffects(item);
      return item;
    };

    before(async () => {
      D = await tk('combate/dano-actions.js');
      C = await tk('condicoes/condicoes-actions.js');
      M = await tk('melhorias/melhorias-actions.js');
      X = await tk('melhorias/ativacoes.js');
      E = await tk('melhorias/efeitos-rules.js');
      I = await tk('mestre/itens-actions.js');
      saved = game.settings.get(MODULE_ID, D.SETTING_DAMAGE);
      await game.settings.set(MODULE_ID, D.SETTING_DAMAGE, true);
      ana = await makeActor('Blindada', { attrs: { for: 3, con: 2, car: 2 }, items: [classData('Guerreiro', 20)] }); // PV e PM máximos de verdade
      await ana.update({ 'system.attributes.pv.value': 100, 'system.attributes.pm.value': 20 });
    });
    after(async () => { await game.settings.set(MODULE_ID, D.SETTING_DAMAGE, saved); await cleanup(); });

    it('ignorar o dano de fogo zera só o dano; ignorar fogo também impede ficar em chamas', async () => {
      await D.setDefenses(ana, { semDano: ['fogo'], ignora: [] });
      await reset();
      await ana.applyDamageV2(await roll('10[fogo]'), 1);
      assert.equal(pv(), 100);
      assert.isTrue((await C.applyCondition(ana, 'emchamas')).applied);
      await C.removeCondition(ana, 'emchamas');
      await D.setDefenses(ana, { semDano: [], ignora: ['fogo'] });
      assert.isFalse((await C.applyCondition(ana, 'emchamas')).applied);
      await D.setDefenses(ana, { ignora: [] });
    });

    it('duas rolagens do mesmo acerto descontam a RD uma vez só', async () => {
      await ana.update({ 'system.tracos.resistencias.dano.base': 5 });
      await reset();
      const rd = Number(ana.system.tracos.resistencias.dano.value);
      await D.applyRolls(ana, [await roll('10[corte]'), await roll('10[corte]')], 1, { chance: null });
      assert.equal(pv(), 100 - (20 - rd));
      await ana.update({ 'system.tracos.resistencias.dano.base': 0 });
    });

    it('durações: 3 rodadas, 2 cenas e troca depois de aplicada', async () => {
      await C.applyCondition(ana, 'abalado', { duracao: '3 rodadas' });
      assert.match(C.remainingOf(ana.effects.find(e => e.statuses.has('abalado'))), /3 rodadas/);
      await C.setEffectDuration(ana, 'abalado', '2 cenas');
      assert.match(C.remainingOf(ana.effects.find(e => e.statuses.has('abalado'))), /cena/);
      await clear();
    });

    it('armadura: Fortificado soma nas defesas; Gélido dá 10 PV temporários por 2 PM', async () => {
      const item = await armor({ encanto1: 'ortification', encanto2: 'frost' });
      assert.include(D.defenseLines(ana).map(l => l.join(' ')).join('|'), '50%');
      await ana.update({ 'system.attributes.pm.value': 20 });
      const pm = Number(ana.system.attributes.pm.value);
      assert.isTrue(await X.activateEnchant(item, 'frost'));
      assert.equal(Number(ana.system.attributes.pv.temp), 10);
      assert.equal(Number(ana.system.attributes.pm.value) + Number(ana.system.attributes.pm.temp || 0), pm - 2);
      await item.delete();
      await reset();
    });

    it('arma: Anticriatura e Destruidora viram opções dela, e somem com o encanto', async () => {
      const [arma] = await addItems(ana, [{ name: 'Lâmina de Teste', type: 'arma', system: { equipado: 1, enableAutoUpgrades: true, upgrades: { encanto1: 'bane', encanto2: 'destructive' } } }]);
      await M.syncEnchantEffects(arma);
      const kinds = () => arma.effects.map(e => e.flags[MODULE_ID]?.encantos).filter(Boolean);
      assert.includeMembers(kinds(), ['enc-bane', 'enc-destructive']);
      assert.isTrue(M.enchantEffectsInSync(arma));
      await arma.update({ 'system.upgrades.encanto1': '' });
      await waitFor(() => !kinds().includes('enc-bane'), { what: 'opção sair' });
      await arma.delete();
    });

    it('Delicada muda o limite de Destreza do item, e volta ao tirar', async () => {
      const item = await armor({ melhoria1: 'delicate' });
      const max = Number(item.system.armadura.maxAtr);
      assert.isAtLeast(max, 1);
      await item.update({ 'system.upgrades.melhoria1': '' });
      await waitFor(() => Number(item.system.armadura.maxAtr) === max - 1, { what: 'limite voltar' });
      await item.delete();
    });

    it('maldição Avarenta corta o dano para o múltiplo de 10', async () => {
      const [arma] = await addItems(ana, [{ name: 'Cobiça', type: 'arma' }]);
      await I.curseItem(arma, 'avarenta');
      const r = await roll('17[corte]');
      r.options.t20tk = { ...D.attackContext(ana, arma), k: foundry.utils.randomID() };
      assert.equal(D.previewRolls(ana, [r], 1).damage, 10);
      await arma.delete();
    });

    it('acúmulo do livro: chance de falha até 75% e o melhor item de fortificação', async () => {
      const R = await tk('combate/dano-rules.js');
      const d = R.readDefenses({ manual: { falha: 60, camuflagem: 'total' } });
      assert.equal(R.missChances(d)[0].value, 75);
      const gear = (cat, enchants, material = '') => ({ type: 'equipamento', name: cat, equipped: true, cat, enchants, material });
      assert.equal(R.fortTotal(R.readDefenses({ items: [gear('pesada', ['ortification']), gear('escudo', ['ortification'])] })), 50);
      assert.equal(R.fortTotal(R.readDefenses({ items: [gear('pesada', [], 'ruby-steel'), gear('escudo', [], 'ruby-steel')] })), 75);
    });

    it('dois itens iguais: na ficha vale o melhor, e sem o item volta', async () => {
      const saved = foundry.utils.deepClone(game.settings.get(MODULE_ID, 'tableRules'));
      try {
        await game.settings.set(MODULE_ID, 'tableRules', { ...saved, itemStack: true });
        const rd = () => Number(ana.system.tracos.resistencias.dano.value);
        const before = rd(), a = await armor({ material: 'adamant', encanto1: 'invulnerable' });
        const [b] = await addItems(ana, [{ name: 'Broquel de Teste', type: 'equipamento', system: { tipo: 'escudo', equipado: 1, equipado2: { slot: 2, type: 'hand' }, enableAutoUpgrades: true, upgrades: { encanto1: 'invulnerable' } } }]);
        await M.syncEnchantEffects(b);
        assert.equal(rd(), before + 10, 'adamante 5 + Invulnerável 5; os 2 do escudo não somam');
        await a.delete();
        await waitFor(() => rd() === before + 2, { what: 'sobrar a RD do escudo' });
        await b.delete();
      } finally { await game.settings.set(MODULE_ID, 'tableRules', saved); }
    });

    it('Rubis da Virtude acumulam; Encouraçado e Encastelado crescem com os outros poderes', async () => {
      const A = await tk('combate/acumulo-rules.js'), E = await tk('distincoes/encouracado.js');
      assert.isTrue(A.alwaysStacks({ name: 'Rubi da Virtude' }));
      assert.isFalse(A.alwaysStacks({ name: 'Anel da Proteção' }));
      const D = 'system.attributes.defesa.bonus', R = 'system.tracos.resistencias.dano.bonus';
      const p = (name, key, value, requires = true) => ({ name, requires, effects: [{ changes: [{ key, value }] }] });
      const all = [p('Encouraçado', D, '2', false), p('Fanático', D, '2'), p('Inexpugnável', D, '2'), p('Encastelado', R, '2')];
      assert.deepEqual(E.encouracadoMissing(all), { [D]: 2, [R]: 2 }, 'Defesa +8 e RD 4');
      assert.deepEqual(E.encouracadoMissing(all.slice(0, 3)), {}, 'os itens já trazem tudo');
      assert.deepEqual(E.encouracadoMissing(all, [{ name: 'Encouraçado (ajuste da mesa)', changes: [{ key: D, value: '2' }] }]), { [R]: 2 }, 'o ajuste feito à mão conta');
    });

    it('reduções de PM: só a maior, com mínimo de 1 PM', async () => {
      const A = await tk('combate/acumulo-rules.js');
      assert.equal(A.bestDiscount({ costs: [3, -1, -1], single: false }), -1);
      assert.equal(A.bestDiscount({ base: 1, costs: [-1] }), 0);
      assert.equal(A.discountDebt({ custo: 1, costs: [3, -1, -1], single: false }), 1);
    });

    it('Injeção alquímica: carrega duas doses, gasta o item e devolve ao tirar', async () => {
      const J = await tk('melhorias/injecao.js');
      const [arma, acido] = await addItems(ana, [
        { name: 'Punhal de Teste', type: 'arma', system: { equipado: 1, enableAutoUpgrades: true, upgrades: { melhoria1: 'injection' } } },
        { name: 'Ácido', type: 'consumivel', system: { qtd: 3, rolls: [{ name: 'Dano', key: 'dano0', type: 'dano', parts: [['2d4', 'acido', '']], versatil: '' }] } }
      ]);
      await J.loadDose(arma, acido);
      await J.loadDose(arma, acido);
      assert.equal(Number(acido.system.qtd), 1);
      let erro = null;
      try { await J.loadDose(arma, acido); } catch (e) { erro = e; }
      assert.isNotNull(erro, 'só cabem duas');
      assert.equal((await J.takeDose(arma)).tipo, 'acido');
      await J.unloadDoses(arma);
      assert.equal(Number(acido.system.qtd), 2);
      await ana.deleteEmbeddedDocuments('Item', [arma.id, acido.id]);
    });

    it('dano não letal derruba sem sangrar, e a cura o recupera primeiro', async () => {
      await reset();
      const soft = await roll('100[impacto]');
      soft.options.t20tk = { k: foundry.utils.randomID(), naoletal: true, tags: ['naoletal'] };
      await D.applyRolls(ana, [soft], 1, { chance: null });
      assert.isAtMost(pv(), 0);
      assert.equal(D.nonLethalOf(ana), 100 - pv());
      await waitFor(() => ana.statuses.has('inconsciente'), { what: 'ficar inconsciente' });
      assert.isFalse(ana.statuses.has('sangrando'));
      await ana.update({ 'system.attributes.pv.value': pv() + 30 });
      assert.equal(D.nonLethalOf(ana), 100 - pv());
      await reset();
      assert.equal(D.nonLethalOf(ana), 0);
      await clear();
    });

    it('inovações: limite de quatro e só armas de fogo', () => {
      const known = ['a', 'b', 'c', 'd', 'e'].map(k => ({ key: k, label: k, cat: 'arma', req: '' }));
      assert.lengthOf(E.innovationProblems('arma', ['a', 'b'], known), 0);
      assert.isNotEmpty(E.innovationProblems('arma', ['a', 'b', 'c', 'd', 'e'], known));
      assert.isNotEmpty(E.innovationProblems('arma', ['a'], known, { fogo: false }));
    });
  });
}
