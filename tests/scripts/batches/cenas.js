/**
 * Mais ferramentas do Painel do Mestre: clima, licantropo, vampiro, reações ameaçadoras, perigo próprio, organizações,
 * Candeh'ssa, alinhamento, marcos e os cartões de ação.
 */
import { tk, makeActor, cleanup } from '../helpers.js';

export function cenasBatch(context) {
  const { describe, it, assert, before, after } = context;
  const M = 't20-toolkit';

  describe('Mais ferramentas do mestre', function () {
    this.timeout(60000);
    let T, F, saved, world, ana, bia, messages;
    const KEYS = ['organizacoes', 'perigosProprios', 'candehssa'];
    before(async () => {
      T = await tk('core/table-rules.js');
      F = await tk('mestre/ferramentas-actions.js');
      saved = T.getTableRules();
      world = Object.fromEntries(KEYS.map(k => [k, foundry.utils.deepClone(game.settings.get(M, k))]));
      messages = new Set(game.messages.map(m => m.id));
      await T.setTableRules({ ...saved, zones: true, alignment: true, milestones: true, battleAverage: true, battleLone: true, itemDC: true });
      ana = await makeActor('Teste Cenas A', { attrs: { for: 2, sab: 1 } });
      bia = await makeActor('Teste Cenas B', { attrs: { des: 2 } });
    });
    after(async () => {
      for (const k of KEYS) await game.settings.set(M, k, world[k]);
      await T.setTableRules(saved);
      await ChatMessage.deleteDocuments(game.messages.filter(m => !messages.has(m.id)).map(m => m.id));
      await cleanup();
    });

    it('lista: as ferramentas das regras ligadas aparecem', () => {
      const ids = F.toolList().map(t => t.id);
      for (const id of ['clima', 'viagem', 'arena', 'wyrt', 'naval', 'zonas', 'alinhamento', 'marco', 'reacoes', 'criador', 'organizacoes', 'candehssa', 'licantropo', 'vampiro', 'dano-medio', 'cobertura']) assert.include(ids, id);
    });

    it('licantropo: a forma híbrida dá Força e armas naturais, e voltar tira tudo', async () => {
      const C = await tk('campanha/criaturas-actions.js'), before = ana.system.atributos.for.value, items = ana.items.size;
      await C.takeForm(ana, 'hibrida', { forced: true });
      assert.equal(ana.system.atributos.for.value, before + 2);
      assert.equal(ana.items.size, items + 3);
      await C.revertForm(ana);
      assert.equal(ana.system.atributos.for.value, before);
      assert.equal(ana.items.size, items);
    });

    it('vampiro: sangue animal deixa fraco e o humanoide tira', async () => {
      const C = await tk('campanha/criaturas-actions.js');
      await C.feed(bia, 'animal');
      assert.isTrue(bia.statuses.has('fraco'));
      await C.feed(bia, 'humanoide');
      assert.isFalse(bia.statuses.has('fraco'));
    });

    it('reações: a Cauda-Chicote gravada com número em vez da perícia é consertada', async () => {
      const R = await tk('mestre/reacoes-ameaca.js'), data = R.reactionItem(bia, 'cauda');
      data.system.rolls[0].parts = [['1d20', '', ''], ['16', '', '']];
      const [old] = await bia.createEmbeddedDocuments('Item', [data]);
      assert.isAtLeast(await R.fixOldReactions(), 1);
      assert.oneOf(bia.items.get(old.id)._source.system.rolls[0].parts[1][0], ['luta', 'pont']);
      await bia.deleteEmbeddedDocuments('Item', [old.id]);
    });

    it('reações: entram na ficha uma vez só', async () => {
      const R = await tk('mestre/reacoes-ameaca.js');
      await R.addReactions([ana.uuid], ['castigo', 'cauda']);
      await R.addReactions([ana.uuid], ['castigo']);
      assert.equal(ana.items.filter(i => i.name.includes('(Reação)')).length, 2);
      const cauda = ana.items.find(i => i.name.startsWith('Cauda-Chicote'));
      assert.oneOf(cauda.system.rolls[0].parts[1][0], ['luta', 'pont'], 'a perícia, não o número');
    });

    it('perigo próprio: guarda, começa e tem botões no cartão', async () => {
      const P = await tk('perigos/criador-actions.js');
      await P.saveHazard({ name: 'Perigo de teste', nd: 1, need: 3, actions: [{ label: 'Correr', skill: 'atle' }], harm: { damage: '1d6', type: 'fogo' } });
      assert.isOk(P.customHazards().find(h => h.name === 'Perigo de teste'));
      const message = await P.runHazard([ana.uuid, bia.uuid], 'Perigo de teste');
      const html = await message.renderHTML();
      assert.isAbove(html.querySelectorAll('button').length, 0);
    });

    it('cartões: arena, Wyrt e testes úteis aparecem com botões', async () => {
      const C = await tk('dragao/cenas-actions.js'), uuids = [ana.uuid, bia.uuid];
      await ana.update({ 'system.attributes.pm.value': ana.system.attributes.pm.max });
      for (const message of [await C.startArena(uuids), await C.startWyrt(uuids), await C.postChecks([{ skill: 'atle', cd: 15, action: 'movimento', text: 'abre a porta' }])]) {
        const html = await message.renderHTML();
        assert.isAbove(html.querySelectorAll('button').length, 0);
      }
    });

    it('organização: o líder recebe +1 e perde quando não paga', async () => {
      const O = await tk('campanha/organizacoes-actions.js'), before = ana.system.pericias.guer.value;
      const org = await O.saveOrg({ name: 'Ordem de teste', leaders: [ana.id], scopes: [{ id: 'cavaleiresca', skill: 'guer' }] });
      assert.equal(ana.system.pericias.guer.value, before + 1);
      await O.payUpkeep(org.id, false);
      assert.equal(ana.system.pericias.guer.value, before);
      await O.removeOrg(org.id);
      assert.isUndefined(O.orgList().find(x => x.id === org.id));
    });

    it('Candeh’ssa: afinidade ativa e honraria entram na ficha; duas ações por visita', async () => {
      const C = await tk('campanha/candehssa-actions.js');
      await game.settings.set(M, 'candehssa', { access: ['churrascaria'] });
      const perc = ana.system.pericias.perc.value, fort = ana.system.pericias.fort.value;
      await C.interact(ana, 'aaliyah', true);
      await C.setBenefactor(ana, 'aaliyah');
      assert.equal(ana.system.pericias.perc.value, perc + 2);
      await C.takeHonor(ana, 'churrascaria');
      assert.equal(ana.system.pericias.fort.value, fort + 2);
      await C.interact(ana, 'aaliyah');
      let error = null;
      await C.interact(ana, 'aaliyah').catch(e => { error = e; });
      assert.isOk(error, 'terceira ação');
      await C.newVisit();
      assert.equal(ana.system.pericias.fort.value, fort);
    });

    it('Candeh’ssa: todas as chaves de efeito existem na ficha', async () => {
      const R = await tk('campanha/candehssa-rules.js');
      const keys = [...R.NPCS.flatMap(n => R.npcChanges(n.id, 2, 1)), ...Object.values(R.PLACES).flatMap(p => p.changes?.() ?? [])].map(([k]) => k);
      for (const key of keys) assert.isTrue(foundry.utils.hasProperty(ana, key.replace(/\.(bonus|total)$/, '')), key);
    });

    it('alinhamento e marcos', async () => {
      const C = await tk('dragao/cenas-actions.js'), E = await tk('encontros/encontros-actions.js');
      await C.addDeed(ana, 'leal');
      assert.equal(await C.addDeed(ana, 'leal'), 'LN (2, 0)');
      let error = null;
      await E.awardXp([], { members: [ana] }).catch(e => { error = e; });
      assert.isOk(error, 'com marcos, encontro não dá XP');
    });

    it('batalha: Lobos Solitários sorteia um evento por posição', async () => {
      const B = await tk('campanha/batalha-actions.js');
      const message = await B.startBattle([ana.uuid, bia.uuid], { size: 'pequena', aliados: { guerra: 5 }, inimigos: { guerra: 5 } });
      const state = await B.battleEvent(message, { pos: { [ana.uuid]: 0, [bia.uuid]: 2 } });
      assert.equal(state.groups.length, 2);
      const next = await B.battleRound(message, { groups: [{}, {}] });
      assert.equal(next.groups.length, 0);
    });

    it('cobertura leve liga e desliga', async () => {
      const P = await tk('combate/posicao-actions.js'), def = ana.system.attributes.defesa.value;
      await P.toggleCover(ana, true);
      assert.equal(ana.system.attributes.defesa.value, def + 5);
      await P.toggleCover(ana, false);
      assert.equal(ana.system.attributes.defesa.value, def);
    });
  });
}
