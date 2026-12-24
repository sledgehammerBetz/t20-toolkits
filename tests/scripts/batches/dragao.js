/**
 * Dragão Brasil: regras opcionais (iniciativa simplificada, sucesso custoso, pontos heroicos, vínculos, reputação),
 * condições novas, tabelas de improviso, masmorra de cartas, Oráculo dos Deuses e classes variantes.
 */
import { tk, makeActor, cleanup, wait } from '../helpers.js';

export function dragaoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Dragão Brasil', function () {
    this.timeout(60000);
    let T, O, A, C, S, K, KA, R, saved, savedRep, bia;
    before(async () => {
      T = await tk('core/table-rules.js');
      O = await tk('dragao/opcionais-rules.js');
      A = await tk('dragao/opcionais-actions.js');
      C = await tk('condicoes/condicoes-db.js');
      S = await tk('mestre/tabelas-rules.js');
      K = await tk('perigos/cartas-rules.js');
      KA = await tk('perigos/cartas-actions.js');
      R = await tk('poderes/aura-rules.js');
      saved = T.getTableRules();
      savedRep = A.reputationList();
      await T.setTableRules({ simpleInitiative: true, heroPoints: true, bonds: true, reputation: true, costlySuccess: 'flat' });
      bia = await makeActor('Teste Dragão Brasil', { attrs: { des: 2 } });
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'reputacao', savedRep);
      await T.setTableRules(saved);
      await cleanup();
    });

    it('iniciativa simplificada: valor fixo ao entrar no combate, personagem antes no empate', async () => {
      const combat = await Combat.create({});
      try {
        const [c] = await combat.createEmbeddedDocuments('Combatant', [{ actorId: bia.id }]);
        const want = O.initiativeValue({ bonus: bia.system.pericias.inic.value, des: bia.system.atributos.des.value });
        assert.equal(Math.floor(c.initiative), want);
        assert.isAbove(c.initiative, want, 'desempate a favor do personagem');
      } finally { await combat.delete(); }
    });

    it('sucesso custoso: só até 5 de diferença; o custo cresce por patamar se a mesa quiser', () => {
      assert.isTrue(O.costlyFits(15, 20));
      assert.isFalse(O.costlyFits(14, 20));
      assert.isFalse(O.costlyFits(20, 20));
      assert.deepEqual([1, 5, 11, 17].map(l => O.costlyCost(l, 'tier')), [3, 4, 5, 6]);
    });

    it('pontos heroicos, vínculos e reputação ficam gravados', async () => {
      const before = A.heroOf(bia).ph;
      await A.heroGain(bia, 'mestre', { quiet: true });
      assert.equal(A.heroOf(bia).ph, before + 1);
      const bonds = await A.setBonds(bia, [{ nome: 'Valeska', emocoes: 'Fé, Medo, Honra' }]);
      assert.equal(O.intensity(bonds[0]), O.maxIntensity(1), 'limite do patamar');
      const list = await A.addReputation('Ordem de teste', { valor: 12 });
      assert.equal(O.reputationTier(list.find(r => r.alvo === 'Ordem de teste').valor).label, 'Respeitado');
    });

    it('condições novas: 21, com reações', () => {
      assert.lengthOf(C.DB_CONDITIONS, 21);
      assert.deepEqual(C.reactionOf('molhado', ['emchamas']), { remove: ['emchamas', 'molhado'], add: null });
      assert.equal(C.secondOf('eletrificado').add, 'eletrizado');
    });

    it('tabelas de improviso sorteiam sempre um resultado', async () => {
      for (const id of ['nome', ...Object.keys(S.TABLES)]) assert.isNotEmpty((await game.t20Toolkit.mestre.tabela(id)).text, id);
    });

    it('masmorra de cartas: corredor, câmara e a bênção do Oráculo que sai ao encerrar', async () => {
      const message = await KA.startCards([bia.uuid], { naipes: ['paus'], camaras: 6 });
      await KA.cardStep(message, 'corredor');
      const s = await KA.cardStep(message, 'camara');
      assert.equal(s.found, 1);
      assert.lengthOf(s.log, 2);
      for (const god of Object.keys(K.ORACLE)) for (const mode of ['bencao', 'aprimorada', 'maldicao']) {
        for (const [key] of K.oracleEffect(god, mode).changes) assert.isTrue(foundry.utils.hasProperty(bia, key.replace(/\.(bonus|temp)$/, '')) || key.startsWith('system.modificadores'), `${god}: ${key}`);
      }
      await KA.cardStep(message, 'encerrar');
      await wait(100);
      assert.isFalse([...bia.effects].some(e => e.flags?.['t20-toolkit']?.oraculo));
    });

    it('Aura de Cura fere mortos-vivos e osteon', () => {
      assert.isTrue(R.healHurts({ tipo: 'mor' }));
      assert.isTrue(R.healHurts({ tipo: 'hum', race: 'osteon' }));
      assert.isFalse(R.healHurts({ tipo: 'hum', race: 'humano' }));
    });
  });
}
