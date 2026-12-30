/**
 * Distinções: correções dos poderes do compêndio do sistema (ao entrar na ficha e nas fichas antigas), versões de um
 * mesmo poder nas reações e a regra opcional das distinções da edição original.
 */
import { tk, makeActor, classData, itemData, addItems, cleanup } from '../helpers.js';

const PACK = 'tormenta20.poderes-distincao';
const power = name => itemData(name, { pack: PACK });

export function distincoesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Distinções', function () {
    this.timeout(60000);
    let D, A, RR, RG, C, X, heroi;
    before(async () => {
      D = await tk('distincoes/distincoes-rules.js');
      A = await tk('distincoes/distincoes-actions.js');
      RR = await tk('poderes/reacoes-rules.js');
      RG = await tk('poderes/registro-rules.js');
      C = await tk('poderes/reacoes-catalogo.js');
      X = await tk('poderes/reacoes.js');
      heroi = await makeActor('Teste Distinções', { attrs: { int: 3, sab: 0 }, items: [classData('Guerreiro', 5)] });
    });
    after(cleanup);

    it('cada correção acha o erro no compêndio do sistema e não se repete', async () => {
      const docs = await game.packs.get(PACK).getDocuments();
      const found = new Set();
      for (const d of docs) {
        const data = { name: d.name, type: d.type, system: d.system.toObject?.() ?? d.system, source: d.uuid, effects: d.effects.map(e => e.toObject()) };
        const r = D.fixPower(data);
        if (!r) continue;
        found.add(r.fix.power);
        const again = D.fixPower({ ...data, effects: [...r.effects, ...r.created], system: { ...data.system, ativacao: { ...data.system.ativacao, ...r.system } } });
        assert.isNull(again, `${d.name} corrigido duas vezes`);
      }
      assert.deepEqual(D.FIXES.map(f => f.power).filter(p => !found.has(p)), [], 'correções sem alvo');
    });

    it('Livro Básico: cada correção de poder, magia, item, poção e parceiro acha o erro e não se repete', async () => {
      const found = new Set();
      for (const pack of new Set(D.BOOK_FIXES.map(f => f.pack))) {
        for (const d of await game.packs.get(pack).getDocuments()) {
          const src = d.toObject();
          const data = { name: d.name, type: d.type, system: src.system, source: d.uuid, effects: src.effects };
          const r = D.fixPower(data);
          if (!r) continue;
          found.add(r.fix);
          const system = foundry.utils.mergeObject(foundry.utils.deepClone(src.system), { ...(r.system ? { ativacao: r.system } : {}), ...(r.rolls ? { rolls: r.rolls } : {}) });
          assert.isNull(D.fixPower({ ...data, effects: [...r.effects, ...r.created], system }), `${d.name} corrigido duas vezes`);
        }
      }
      assert.deepEqual(D.BOOK_FIXES.filter(f => !found.has(f)).map(f => f.name), [], 'correções sem alvo');
    });

    it('magia, item mágico e raça entram na ficha já corrigidos', async () => {
      const raio = await itemData('Relâmpago', { pack: 'tormenta20.magias' });
      const anel = await itemData('Anel da Vitalidade', { pack: 'tormenta20.equipamentos-magicos' });
      const espada = await itemData('Vingadora Sagrada', { pack: 'tormenta20.equipamentos-magicos' });
      const [r, a, e] = await addItems(heroi, [raio, anel, espada]);
      assert.isTrue(r.effects.some(x => x.changes.some(c => c.key === 'dano' && c.mode === 5 && c.value === '6d6')));
      assert.isTrue(a.effects.some(x => x.changes.some(c => c.key === 'system.attributes.pv.bonus.total' && c.value === '10')));
      assert.equal(e._source.system.rolls.find(x => x.type === 'dano').parts[0][1], 'corte');
      const mino = await itemData('Minotauro', { pack: 'tormenta20.racas' });
      assert.deepEqual(D.raceFix({ ...mino, source: '' })?.to, { des: 0, con: 1 });
    });

    it('item de outro compêndio ou de outra distinção não muda', async () => {
      const data = await power('Coração Duro');
      assert.isNull(D.fixPower({ ...data, source: 'Compendium.biblioteca-de-arton.distincoes.Item.x' }));
      assert.isNull(D.fixPower({ ...data, source: '', system: { ...data.system, subtipo: 'Chapéu-Preto' } }));
    });

    it('bônus de resistência marcado na janela é uma linha só (a janela somaria as três)', async () => {
      for (const n of ['Bastião da Realidade', 'Guarda Mágica', 'Sorriso Protetor da Magia']) {
        const r = D.fixPower(await power(n));
        const e = r.effects.find(x => x.flags?.tormenta20?.onuse);
        assert.deepEqual(e.changes.map(c => c.key), ['roll'], n);
        assert.isTrue(e.transfer && e.flags.tormenta20.skill, n);
      }
    });

    it('ao entrar na ficha: Medicina Avançada usa Int na Cura; Ferramenta de Morte não fica ligada', async () => {
      const [med] = await addItems(heroi, [await power('Medicina Avançada'), await power('Ferramenta de Morte')]);
      assert.equal(heroi.system.pericias.cura.atributo, 'int');
      assert.equal(med.flags['t20-toolkit'].distincaoCorrigida, D.FIX_VERSION);
      const arma = heroi.items.getName('Ferramenta de Morte');
      assert.isFalse(arma.effects.getName('Ferramenta de Morte').transfer);
      assert.notInclude(heroi.effects.map(e => e.name), 'Ferramenta de Morte');
    });

    it('ficha antiga: corrige o item e a cópia do efeito na ficha, uma vez só', async () => {
      const data = await power('Coração Duro');
      // Entra já marcado, para simular a ficha de antes da correção.
      foundry.utils.setProperty(data, 'flags.t20-toolkit.distincaoCorrigida', 99);
      const [item] = await addItems(heroi, [data]);
      const copies = () => heroi.effects.filter(e => String(e.origin).endsWith(`Item.${item.id}`));
      const n = copies().length;
      const was = heroi.system.pericias.vont.value;
      await item.unsetFlag('t20-toolkit', 'distincaoCorrigida');
      const out = await A.repairActor(heroi);
      assert.deepEqual(out.map(r => r.item), ['Coração Duro']);
      assert.lengthOf(copies(), n, 'troca a cópia, não soma outra');
      assert.equal(heroi.system.pericias.vont.value, was + 1);
      assert.lengthOf(await A.repairActor(heroi), 0);
    });

    it('reações: a versão do poder vem do texto; Intimidar a Morte reduz pelo teste', async () => {
      const of = n => RG.BUILTIN.find(e => e.reacao && e.poderes.includes(n));
      const flecha = of('Flecha Fantasma');
      assert.match(RR.versionedReaction(flecha, 'ignora cobertura leve e 20 pontos da redução de dano', C.REACTION_VERSIONS).reacao.pergunta, /2 PM/);
      assert.strictEqual(RR.versionedReaction(flecha, 'gastar 4 PM para deixar sua flecha etérea', C.REACTION_VERSIONS), flecha);
      assert.equal(RR.versionedReaction(of('Herói da Realidade'), 'Você projeta uma aura de realidade constante', C.REACTION_VERSIONS).reacao.gatilho, 'manual');
      assert.equal(RR.reductionSkill(of('Intimidar a Morte').reacao.reduzir), 'inti');
      const dom = of('Dom da Vontade').reacao;
      assert.isTrue(RR.reactionApplies(dom, { trigger: 'resistencia', teste: 'vont', passed: true }));
      assert.isFalse(RR.reactionApplies(dom, { trigger: 'resistencia', teste: 'fort', passed: true }));
      assert.isFalse(RR.reactionApplies(of('Golpe Tempestuoso').reacao, { trigger: 'acerto', melee: false }), 'só corpo a corpo');
      const [item] = await addItems(heroi, [await power('Intimidar a Morte')]);
      const max = heroi.system.attributes.pv.max;
      await heroi.update({ 'system.attributes.pv.value': max - 1, 'system.attributes.pm.value': heroi.system.attributes.pm.max });
      const r = await X.useReaction({ actorUuid: heroi.uuid, itemId: item.id, trigger: 'danoSofrido', loss: 1 }, { dialog: false });
      assert.isTrue(r.used);
      assert.isAtMost(r.reduced, 1, 'nunca devolve mais do que o dano');
    });

    it('Planejador: com a versão atual, a original sai da lista, a não ser com a regra opcional', async () => {
      const p = (subtipo, pack) => ({ tipo: 'distincao', subtipo, uuid: `Compendium.${pack}.Item.${subtipo}` });
      const list = [p('chapeu preto', PACK), p('vigilante mascarado', PACK), p('chapeu-preto', 'biblioteca-de-arton.distincoes')];
      assert.deepEqual(D.distinctionChoices(list).map(x => x.subtipo), ['vigilante mascarado', 'chapeu-preto']);
      assert.lengthOf(D.distinctionChoices(list, { originals: true }), 3);
      const T = await tk('core/table-rules.js');
      assert.isFalse(T.normalizeRules({}).oldDistinctions, 'desligada por padrão');
    });
  });
}
