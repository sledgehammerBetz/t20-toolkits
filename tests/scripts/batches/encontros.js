/**
 * Encontros: ND do encontro (Ameaças de Arton p. 9), XP (Tormenta20 JdA p. 326), tesouro (JdA p. 327),
 * Chefe Final (AdA p. 368) e Bando (AdA p. 388, Tabela 2-3 p. 382–384), montador por estrutura e a janela.
 * Ameaças de exemplo: "[Teste] Aquin'ne" (lacaio ND 2, Pequeno, 14 PV, ataque +13 com 2d4+6, como o exemplo do
 * cardume de aquin'ne do livro) e "[Teste] Ogro" (solo ND 5, 200 PV, 12 PM).
 */
import { tk, makeActor, cleanup, openApp, wait } from '../helpers.js';

/** Ficha de NPC na pasta de testes. */
async function makeNpc(name, { nd, role, size = 'med', pv, pm = 0, def = 10, cd = 10, attrs = {}, items = [] }) {
  const folder = game.folders.find(f => f.type === 'Actor' && f.name === 'Testes automáticos')
    ?? await Folder.create({ name: 'Testes automáticos', type: 'Actor' });
  const atributos = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, { base: v }]));
  const actor = await Actor.create({
    name: `[Teste] ${name}`, type: 'npc', folder: folder.id,
    system: {
      atributos,
      attributes: { nd, cd, pv: { value: pv, max: pv }, pm: { value: pm, max: pm }, defesa: { base: def } },
      detalhes: { role, tipo: 'esp', tesouro: 'Padrão.' }, tracos: { tamanho: size }
    },
    items
  });
  // Por update: na criação, `pericias: { fort: … }` apagaria as outras perícias da ficha.
  await actor.update({ 'system.pericias.fort.treinado': true });
  return actor;
}

const weapon = (name, dano, bonus = '0') => ({
  name, type: 'arma', img: 'icons/svg/sword.svg',
  system: { rolls: [
    { name: 'Ataque', key: 'ataque0', type: 'ataque', parts: [['1d20', '', ''], ['luta', '', ''], [bonus, '', '']], versatil: '' },
    { name: 'Dano', key: 'dano1', type: 'dano', parts: [[dano, 'corte', ''], ['', '', '']], versatil: '' }
  ] }
});

export function encontrosBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Encontros', function () {
    this.timeout(60000);
    let R, A, aquin, ogro, saved, created = [];

    before(async () => {
      R = await tk('encontros/encontros-rules.js');
      A = await tk('encontros/encontros-actions.js');
      saved = game.settings.get('t20-toolkit', 'encontros');
      aquin = await makeNpc("Aquin'ne", { nd: '2', role: 'lackey', size: 'peq', pv: 14, def: 17, cd: 16, attrs: { for: 0, con: 2 }, items: [weapon('Tentáculo hídrico', '2d4+6', '6')] });
      ogro = await makeNpc('Ogro', { nd: '5', role: 'solo', size: 'gra', pv: 200, pm: 12, def: 24, attrs: { for: 5 }, items: [weapon('Tacape', '2d8+12')] });
    });
    after(async () => {
      if (created.length) await Actor.deleteDocuments(created.map(a => a.id).filter(id => game.actors.get(id)));
      const root = game.folders.find(f => f.type === 'Actor' && f.name === 'Encontros' && !f.folder);
      const test = root ? game.folders.filter(f => f.folder?.id === root.id && f.name.startsWith('[Teste]')) : [];
      for (const f of test) await f.delete({ deleteSubfolders: true, deleteContents: true });
      await game.settings.set('t20-toolkit', 'encontros', saved ?? {});
      foundry.applications.instances.get('t20tk-encontros')?.close();
      await cleanup();
    });

    /* ---------- regras ---------- */

    it('ND: frações, S e S+, patamares', () => {
      assert.equal(R.ndValue('1/4'), 0.25);
      assert.equal(R.ndValue('S+'), 20);
      assert.isNull(R.ndValue('???'));
      assert.equal(R.ndLabel(0.75), '3/4');
      assert.deepEqual(['4', '5', '10', '11', '17', 'S'].map(R.tier), [0, 1, 1, 2, 3, 4]);
    });

    it('ND do encontro: exemplos do livro (AdA p. 9)', () => {
      const nd = list => R.encounterNd(list).nd;
      assert.equal(nd([{ nd: 0.25, qty: 4 }]), 1, 'quatro ND 1/4');
      assert.equal(nd([{ nd: 0.5, qty: 2 }]), 1, 'dois ND 1/2');
      assert.equal(nd([{ nd: 1, qty: 2 }]), 3, 'dois ND 1');
      assert.equal(nd([{ nd: 5, qty: 4 }]), 9, 'quatro ND 5');
      assert.equal(nd([{ nd: 5, qty: 3 }]), 7, 'três só dobram uma vez');
      assert.equal(nd([{ nd: 7, qty: 1 }, { nd: 6, qty: 1 }, { nd: 5, qty: 1 }, { nd: 3, qty: 1 }]), 8, 'centurião, governador, decúria e minauro');
      assert.equal(nd([{ nd: 1, qty: 2 }, { nd: 3, qty: 1 }]), 5, 'grupos que ficam iguais se juntam de novo');
      assert.equal(nd([{ nd: 10, qty: 1 }, { nd: 6, qty: 1 }]), 10, '4 ou mais abaixo não soma');
    });

    it('dificuldade pelo nível do grupo', () => {
      assert.equal(R.difficulty(5, 5).id, 'equilibrado');
      assert.equal(R.difficulty(7, 5).id, 'dificil');
      assert.equal(R.difficulty(1, 6).id, 'irrelevante');
    });

    it('XP: ND × 1.000 ÷ personagens, irrelevante, empate e derrota (JdA p. 326)', () => {
      const e = [{ name: 'Ogro', nd: '5', qty: 1 }];
      assert.equal(R.encounterXp(e, { level: 5, characters: 4 }).each, 1250);
      assert.equal(R.encounterXp(e, { level: 10, characters: 4 }).total, 0, 'ND 5 abaixo do nível');
      assert.equal(R.encounterXp(e, { level: 5, characters: 4, outcome: 'empate' }).total, 2500);
      assert.equal(R.encounterXp(e, { level: 5, characters: 4, outcome: 'derrota' }).total, 1250);
      assert.equal(R.encounterXp([{ name: 'Goblin', nd: '1/4', qty: 4 }], { level: 1, characters: 4 }).total, 1000);
      assert.equal(R.encounterXp([{ name: 'Ogro', nd: '5', qty: 1, chefe: {} }], { level: 5, characters: 1 }).total, 7000, 'chefe final ND +2');
    });

    it('tesouro: categoria e tesouro especial lidos do texto da ficha', () => {
      assert.deepEqual(R.treasureKind('Nenhum.'), { kind: 'nenhum', extra: '' });
      assert.deepEqual(R.treasureKind('Dobro e 4 peças de couro de dragão (CD 26 para extrair).'), { kind: 'dobro', extra: '4 peças de couro de dragão (CD 26 para extrair)' });
      assert.deepEqual(R.treasureKind('Padrão mais adaga da Tormenta.'), { kind: 'padrao', extra: 'adaga da Tormenta' });
      assert.equal(R.treasureKind('1d4 doses de veneno de aranha gigante.').kind, 'nenhum');
      assert.equal(R.treasureKind('').kind, 'padrao');
      assert.deepEqual(R.treasureKind('Triplo mais 10 peças de couro de dragão (CD 35 para extrair)'), { kind: 'triplo', extra: '10 peças de couro de dragão (CD 35 para extrair)' });
      const reqs = R.treasureRequests([{ name: 'Goblin', nd: '1/2', qty: 3, kind: 'metade' }, { name: 'Lobo', nd: '1', qty: 1, kind: 'nenhum' }, { name: 'Ogro', nd: '5', qty: 1, kind: 'padrao', chefe: {} }]);
      assert.deepEqual(reqs.map(r => [r.nd, r.kind, r.count]), [['1/2', 'metade', 3], ['7', 'padrao', 1]]);
      assert.deepEqual(R.treasureRequests([], { mode: 'encontro', encounter: 6 }).map(r => [r.nd, r.kind, r.count]), [['6', 'padrao', 1]]);
      assert.deepEqual(R.treasureRequests([], { mode: 'encontro', encounter: 0 }), []);
    });

    it('pelo ND do encontro, recursos naturais e dado de encontro (AdA p. 376, 401 e 422)', () => {
      const e = [{ name: 'Goblin', nd: '1/4', qty: 4, kind: 'metade' }, { name: 'Ogro', nd: '5', qty: 1, kind: 'dobro' }];
      assert.equal(R.encounterXp(e, { mode: 'encontro', encounter: 6, characters: 4 }).each, 1500);
      assert.deepEqual(R.treasureRequests(e, { mode: 'encontro', encounter: 6 }).map(r => [r.nd, r.kind, r.count]), [['6', 'dobro', 1]], 'categoria da criatura de maior ND');
      const r = R.naturalResource({ tipo: 'ani', nd: '7', size: 'eno' }, 1);
      assert.deepEqual([r.id, r.qty, r.value, r.cd], ['carapaca', 2, 100, 22]);
      assert.isNull(R.naturalResource({ size: 'min' }, 1));
      const dice = [19, 34];
      assert.include(R.randomEncounter({ misses: 1, level: 6 }, () => dice.shift()), { hit: true, d100: 34, result: 64 });
      assert.isFalse(R.randomEncounter({ misses: 0 }, () => 19).hit);
    });

    it('montador: sem papel só na falta de outra, regra antiga só pela fonte, bando pronto não vira bando', () => {
      const solo = { uuid: 'a', name: 'Ogro', nd: '5', role: 'solo' }, vago = { uuid: 'b', name: 'Sem papel', nd: '5', role: '' };
      for (const r of [0, 0.5, 0.99]) assert.equal(R.suggest('solo', 5, [vago, solo], () => r)[0].uuid, 'a');
      assert.equal(R.suggest('solo', 5, [vago], () => 0)[0].uuid, 'b');
      const velha = { ...solo, uuid: 'c', antiga: true };
      assert.deepEqual(R.suggestPool([solo, velha]).map(t => t.uuid), ['a']);
      assert.lengthOf(R.suggestPool([solo, velha], 'Regra antiga'), 2);
      assert.isTrue(R.isBandoSheet('humano, bando'));
      assert.isTrue(R.isBandoSheet('', [{ name: 'Bando' }]));
      assert.isFalse(R.isBandoSheet('goblin', [{ name: 'Bandoleira de Poções' }]));
      const lacaio = { uuid: 'd', name: 'Goblin', nd: '2', role: 'lackey' };
      assert.deepEqual(R.suggest('bando', 5, [{ ...lacaio, pronto: true }], () => 0), []);
      assert.equal(R.suggest('bando', 5, [lacaio], () => 0)[0].bando.nd, '5');
      const t = A.toThreat({ name: 'X', system: { detalhes: { raca: 'bando' } } }, { uuid: 'Compendium.dramatis-arton.regra-antiga.Actor.x', source: 'Regra antiga' });
      assert.include(t, { pronto: true, antiga: true });
      assert.lengthOf(A.filterThreats([{ ...solo, key: 'ogro' }, { ...vago, key: 'sem papel' }], { role: 'sem' }), 1);
    });

    it('ficha sem ND no fim da lista e fora dos filtros de ND; livro e página da ficha', () => {
      const t = A.toThreat({ name: 'Rival Espelho', system: { attributes: { nd: '???' } }, flags: { 'dramatis-arton': { fonte: 'Só Aventuras (pág. 86)' } } }, { uuid: 'x', source: 'Aventuras' });
      assert.equal(t.fonte, 'Só Aventuras (pág. 86)');
      assert.equal(R.entryOf(t).fonte, t.fonte);
      assert.lengthOf(A.filterThreats([t], {}), 1);
      assert.lengthOf(A.filterThreats([t], { ndMin: '1/4' }), 0);
      assert.lengthOf(A.filterThreats([t], { ndMax: '20' }), 0);
    });

    it('ficha sem ND: o ND dado no encontro vale para a ficha criada e para o Bando', async () => {
      const semNd = await makeNpc('Sem ND', { nd: '—', role: 'lackey', pv: 14 });
      const { actor } = await A.actorFor({ uuid: semNd.uuid, name: semNd.name, nd: '2', role: 'lackey', qty: 1, bando: { nd: '5', comp: 'dez' } });
      created.push(actor);
      assert.equal(actor.system.attributes.nd, '5');
      assert.equal(semNd.system.attributes.nd, '—', 'a original não muda');
    });

    it('encontro salvo com ficha de um compêndio que saiu do mundo: acha pelo id, depois pelo nome', async () => {
      const list = async () => [
        { uuid: 'Actor.w', key: 'ogro', nd: '5' },
        { uuid: 'Compendium.dramatis-arton.x.Actor.n1', key: 'ogro', nd: '7' },
        { uuid: 'Compendium.dramatis-arton.x.Actor.n2', key: 'ogro', nd: '5' },
        { uuid: 'Compendium.dramatis-arton.y.Actor.velho', key: 'outro nome', nd: '5' }
      ];
      const find = async u => (u.startsWith('Compendium.dramatis-arton.') ? { uuid: u } : null);
      const go = e => A.threatDoc(e, { find, list });
      const old = id => `Compendium.bestiario-de-arton.criaturas.Actor.${id}`;
      assert.deepEqual(await go({ uuid: old('velho'), name: 'Ogro', nd: '5' }), { doc: { uuid: 'Compendium.dramatis-arton.y.Actor.velho' }, moved: true });
      assert.equal((await go({ uuid: old('zzz'), name: 'Ogro', nd: '5' })).doc.uuid, 'Compendium.dramatis-arton.x.Actor.n2');
      assert.isNull((await go({ uuid: old('zzz'), name: 'Nada', nd: '5' })).doc);
      assert.isNull((await go({ uuid: 'Actor.apagado', name: 'Ogro', nd: '5' })).doc, 'ficha do mundo apagada não é trocada');
      assert.isFalse((await go({ uuid: 'Compendium.dramatis-arton.x.Actor.n1', name: 'Ogro', nd: '7' })).moved);
    });

    it('Bando numa ficha que já é bando: fica como está, com aviso', async () => {
      const pronto = await makeNpc('Turba', { nd: '4', role: 'lackey', pv: 50, items: [{ name: 'Bando', type: 'poder', system: { tipo: 'racial' } }] });
      const { actor, notes } = await A.actorFor({ uuid: pronto.uuid, name: 'Turba', nd: '4', role: 'lackey', qty: 1, bando: { nd: '7', comp: 'dez' } });
      created.push(actor);
      assert.equal(actor.system.attributes.nd, '4');
      assert.notMatch(actor.name, /^Bando de /);
      assert.isTrue(notes.some(n => /já é um bando/.test(n)));
    });

    it('Chefe Final: PV ×2, PM +2/ND, RD por patamar, ND +2 só para recompensa', () => {
      assert.deepEqual(R.chefePlan({ nd: '1/2', pv: 10 }), { pvMax: 20, pmAdd: 0, rd: 0, rewardNd: 2, tier: 0 });
      const p = R.chefePlan({ nd: '12', pv: 600, pm: 30 });
      assert.include(p, { pvMax: 1200, pmAdd: 24, rd: 10, rewardNd: 14 });
      assert.equal(R.chefePlan({ nd: '18', pv: 1 }).rd, 20);
      assert.deepEqual([2, 5, 11, 17].map(n => R.recursosFor(String(n))), [2, 4, 6, 8]);
      assert.equal(R.byTier('1d6/2d6/4d6/8d6', '7'), '2d6');
      assert.equal(R.encounterNdOf({ nd: '5', chefe: {} }), 5, 'o ND do encontro não muda');
    });

    it('Bando: cardume de aquin\'ne do livro (ND 2 → 5, ataque +19, dano 4d4+12, Médio)', () => {
      const p = R.bandoPlan({ nd: '2', role: 'lackey', size: 'peq', pv: 14, def: 18, cd: 16, saves: { fort: 12, ref: 7, von: 3 } }, { nd: '5', comp: 'dez' });
      assert.equal(13 + p.atkDelta, 19);
      assert.equal(p.size, 'med');
      assert.equal(p.pv, 40);
      assert.equal(p.damage, 2);
      assert.equal(R.multiplyFormula('2d4+6', p.damage), '4d4+12');
      assert.equal(R.multiplyFormula('1d8+@for+3', 4), '4d8+@for+12');
      assert.throws(() => R.bandoPlan({ nd: '5', role: 'solo', size: 'med', pv: 1, saves: {} }, { nd: '5' }));
      assert.equal(R.bandoDefaultNd('2', 'cem'), '9');
      assert.equal(R.sizeUp('gra', 3), 'col', 'no máximo Colossal');
    });

    it('montador por estrutura: toda sugestão bate o ND alvo', () => {
      const pool = [
        { uuid: 'a', name: 'Goblin', nd: '1/2', role: 'lackey' }, { uuid: 'b', name: 'Orc', nd: '1', role: 'lackey' },
        { uuid: 'c', name: 'Lobo', nd: '2', role: 'lackey' }, { uuid: 'd', name: 'Xamã', nd: '4', role: 'special' },
        { uuid: 'e', name: 'Ogro', nd: '5', role: 'solo' }, { uuid: 'f', name: 'Dragão', nd: '3', role: 'solo' }
      ];
      let seed = 0.37;
      const rng = () => (seed = (seed * 9301 + 0.49297) % 1);
      for (const s of R.STRUCTURES.filter(x => !x.parts)) {
        const list = R.suggest(s.id, 5, pool, rng);
        assert.isAbove(list.length, 0, s.id);
        assert.equal(R.encounterNd(list.map(e => ({ nd: R.encounterNdOf(e), qty: e.qty }))).nd, 5, s.id);
      }
      // Com ameaças de todo ND e papel, todas as estruturas fecham o alvo (as de bando precisam de ND 4 ou mais).
      const full = R.ND_ROWS.filter(r => r !== 'S' && r !== 'S+').flatMap(nd => ['solo', 'lackey', 'special'].map(role => ({ uuid: `${role}${nd}`, name: `${role} ${nd}`, nd, role })));
      assert.isAtLeast(R.STRUCTURES.length, 36);
      for (const target of [8, 12, 18]) for (const s of R.STRUCTURES) {
        const list = R.suggest(s.id, target, full, rng);
        assert.isAbove(list.length, 0, `${s.id} ND ${target}`);
        assert.equal(Math.floor(R.encounterNd(list.map(e => ({ nd: R.encounterNdOf(e), qty: e.qty }))).nd), target, `${s.id} ND ${target}`);
        for (const [i, part] of (s.parts ?? []).entries()) {
          if (part.chefe) assert.ok(list[i].chefe, `${s.id}: chefe`);
          if (part.bando) assert.equal(list[i].bando?.comp, part.bando, `${s.id}: bando`);
          if (!part.bando) assert.equal(list[i].role, part.role, `${s.id}: papel da parte ${i}`);
        }
      }
      assert.isTrue(R.suggest('chefe', 5, pool, rng)[0].chefe !== null);
      assert.deepEqual(R.suggest('solo', 9, pool, rng), []);
    });

    it('ambiente e subtipos: natação, voo e o texto livre do subtipo', () => {
      assert.deepEqual(R.subtypesOf('Morto-vivo, Humano / bando'), ['morto-vivo', 'humano']);
      assert.deepEqual(R.subtypesOf(''), []);
      assert.deepEqual(R.subtypesOf('Humana, deusa menor'), ['humano', 'deus menor']);
      const pares = ['humano', 'Humana', 'humano, humana'].map(raca => A.toThreat({ name: 'X', system: { detalhes: { raca } } }, { uuid: 'x', source: '' }));
      assert.deepEqual(R.subtypeOptions(pares), [{ id: 'humano', label: 'humano/humana', count: 3 }]);
      assert.deepEqual(pares[1].subtypeLabels, ['Humana'], 'a lista mostra como está na ficha');
      assert.equal(R.moveMeters({ base: 12, bonus: [] }), 12);
      assert.equal(R.moveMeters(9), 9);
      assert.isTrue(R.fitsEnvironment({ swim: true }, 'aquatico'));
      assert.isFalse(R.fitsEnvironment({ swim: false, fly: true }, 'aquatico'));
      assert.isTrue(R.fitsEnvironment({}, ''));
      const list = [{ subtypes: ['dragao'], subtypeLabels: ['dragão'] }, { subtypes: ['dragao'], subtypeLabels: ['Dragão'] }, { subtypes: ['elfo'], subtypeLabels: ['elfo'] }];
      assert.deepEqual(R.subtypeOptions(list), [{ id: 'dragao', label: 'dragão', count: 2 }]);
    });

    /* ---------- fichas ---------- */

    it('ficha do Chefe Final: PV, PM, RD, Maior que a Morte e Rei da Arena', async () => {
      const { actor, notes } = await A.actorFor({ uuid: ogro.uuid, name: ogro.name, nd: '5', qty: 1, chefe: { arena: 'templo', recursos: ['fonte', 'torreta'] } });
      created.push(actor);
      assert.match(actor.name, /Chefe Final/);
      assert.equal(actor.system.attributes.pv.max, 400);
      assert.equal(actor.system.attributes.pm.max, 22);
      assert.equal(actor.system.tracos.resistencias.dano.base, 5);
      assert.isTrue(actor.items.some(i => /maior que a morte/i.test(i.name)));
      const arena = actor.items.find(i => i.name.startsWith('Rei da Arena'));
      assert.ok(arena);
      assert.include(arena.system.description.value, 'Cura acelerada 10');
      assert.deepEqual(actor.getFlag('t20-toolkit', 'chefe'), { arena: 'templo', recursos: ['fonte', 'torreta'], rewardNd: 7 });
      assert.isAbove(notes.length, 0);
    });

    it('Mestre da Fonte: estágios por patamar, cartões e fonte desabilitada', async () => {
      const Q = await tk('encontros/arquetipos-rules.js');
      const X = await tk('encontros/arquetipos-actions.js');
      assert.deepEqual(Q.stagePlan('campo', 1, { nd: '5' }).save, { key: 'fort', effect: 'metade', damage: '2d6', hazard: 'emanacao-campo' });
      assert.deepEqual(Q.stagePlan('tempestade', 2, { nd: '12', resist: 'fort' }).extended, { skills: ['acro', 'atle', 'fort'], need: 5, damage: '3d6' });
      const boss = await A.makeChefe(ogro, { arquetipo: 'fonte', fonte: 'fluxo', emanacao: 'vortice' });
      created.push(boss);
      assert.equal(boss.system.attributes.pv.max, 400);
      assert.include(boss.items.find(i => i.name === 'Mestre da Fonte: Vórtice de Mana').system.description.value, 'CD 25');
      const before = game.messages.size;
      await X.postStage(boss, 1, { alvos: [ogro.uuid] });
      const test = [...game.messages].slice(before).find(m => m.flags?.['t20-toolkit']?.estendido);
      assert.equal(test.flags['t20-toolkit'].estendido.cd, 25);
      await X.toggleSource(boss, true);
      assert.isTrue(boss.getFlag('t20-toolkit', 'chefe').desabilitada);
    });

    it('Vilão Modular: PV sem dobrar, fichas das partes, iniciativa e parte que cai', async () => {
      const Q = await tk('encontros/arquetipos-rules.js');
      assert.deepEqual(Q.partInitiatives(27, [true, false, true, true]), [22, null, 17, 12], 'exemplo do livro; a blindagem não tem turno');
      let err = null;
      try { await A.makeChefe(ogro, { arquetipo: 'modular', partes: ['asas'] }); } catch (e) { err = e; }
      assert.match(err?.message ?? '', /3 a 5 partes/);
      const boss = await A.makeChefe(ogro, { arquetipo: 'modular', partes: ['asas', 'blindagem', 'braco', 'braco'] });
      const parts = game.actors.filter(a => a.getFlag('t20-toolkit', 'parte')?.chefe === boss.id);
      created.push(boss, ...parts);
      assert.equal(boss.system.attributes.pv.max, 200);
      assert.equal(boss.getFlag('t20-toolkit', 'chefe').rewardNd, 8);
      assert.sameMembers(parts.map(p => p.system.attributes.pv.max), [80, 160, 80, 80]);
      const combat = await Combat.create({});
      try {
        const turn = parts.filter(p => p.getFlag('t20-toolkit', 'parte').turno);
        const list = await combat.createEmbeddedDocuments('Combatant', [boss, ...turn].map(a => ({ actorId: a.id })));
        const chief = list.find(c => c.actorId === boss.id), others = list.filter(c => c !== chief); // o Foundry pode devolver em outra ordem
        await chief.update({ initiative: 27 });
        for (let i = 0; i < 30 && others.some(c => c.initiative === null); i++) await wait(100);
        assert.sameMembers(others.map(c => c.initiative), [22, 17, 12]);
        await turn[0].update({ 'system.attributes.pv.value': 0 });
        await wait(300);
        assert.isTrue(turn[0].getFlag('t20-toolkit', 'parte').desabilitada);
        assert.isTrue(combat.combatants.find(c => c.actorId === turn[0].id).defeated);
      } finally { await combat.delete(); }
    });

    it('ficha do Bando: ND, tamanho, PV, Defesa, CD, ataque, dano e resistências', async () => {
      const before = aquin.system.pericias.fort.value;
      const { actor } = await A.actorFor({ uuid: aquin.uuid, name: aquin.name, nd: '2', role: 'lackey', qty: 1, bando: { nd: '5', comp: 'dez' } });
      created.push(actor);
      await wait(100);
      assert.match(actor.name, /^Bando de /);
      assert.equal(actor.system.attributes.nd, '5');
      assert.equal(actor.system.tracos.tamanho, 'med');
      assert.equal(actor.system.attributes.pv.max, 40);
      assert.equal(actor.system.attributes.defesa.base, 17 + 5);
      assert.equal(actor.system.attributes.cd, 16 + 4);
      const w = actor.items.find(i => i.name === 'Tentáculo hídrico');
      assert.equal(w.system.rolls.find(r => r.type === 'dano').parts[0][0], '4d4+12');
      const atk = w.system.rolls.find(r => r.type === 'ataque');
      const total = actor.system.pericias.luta.value + Number(atk.parts[2][0]);
      const baseTotal = aquin.system.pericias.luta.value + 6;
      assert.equal(total - baseTotal, 6, 'ataque sobe o mesmo que a Tabela 2-3 (14 → 20)');
      const cat = R.saveCategory(R.paramsRow('lackey', '2'), before);
      assert.equal(actor.system.pericias.fort.value - before, R.paramsRow('lackey', '5')[cat] - R.paramsRow('lackey', '2')[cat]);
      assert.isTrue(actor.items.some(i => i.name === 'Bando'));
      assert.equal(actor.prototypeToken.width, 1);
    });

    it('Bando e Maior que a morte: Dramatis Arton primeiro, depois o Bestiário antigo', async () => {
      const pack = (id, rows) => [id, { getIndex: async () => rows, getDocument: async _id => ({ pack: id, _id }) }];
      const dramatis = pack('dramatis-arton.habilidades-do-bestiario', [{ _id: 'outro', name: 'Bando' }, { _id: 'ncgWwovDjtNag7OG', name: 'Bando' }, { _id: 'lHnXVBHFQvgsYJnZ', name: 'Maior que a Morte' }]);
      const antigo = pack('bestiario-de-arton.habilidades-do-bestiario', [{ _id: 'b', name: 'Bando' }, { _id: 'm', name: 'Maior que a Morte' }]);
      const both = new Map([antigo, dramatis]);
      assert.deepEqual(await A.findAbility('Bando', both), { pack: dramatis[0], _id: 'ncgWwovDjtNag7OG' });
      assert.deepEqual(await A.findAbility('Maior que a morte', both), { pack: dramatis[0], _id: 'lHnXVBHFQvgsYJnZ' });
      assert.deepEqual(await A.findAbility('Bando', new Map([antigo])), { pack: antigo[0], _id: 'b' });
      const outroId = pack(dramatis[0], [{ _id: 'x', name: 'Bando' }]);
      assert.equal((await A.findAbility('Bando', new Map([outroId])))._id, 'x', 'sem o id, vale o nome');
      assert.isNull(await A.findAbility('Bando', new Map()));
    });

    it('Chefe Final pelo menu do ator: cópia na mesma pasta, original igual, recursos até o limite', async () => {
      const pvBefore = ogro.system.attributes.pv.max;
      const boss = await A.makeChefe(ogro, { arena: 'templo', recursos: ['fonte', 'torreta', 'selo', 'linhas', 'orbe'] });
      try {
        assert.notEqual(boss.id, ogro.id);
        assert.equal(boss.folder?.id ?? null, ogro.folder?.id ?? null);
        assert.equal(boss.name, `${ogro.name} (Chefe Final)`);
        assert.equal(boss.system.attributes.pv.max, pvBefore * 2);
        assert.equal(ogro.system.attributes.pv.max, pvBefore, 'a ficha original mudou');
        assert.equal(boss.getFlag('t20-toolkit', 'chefe').recursos.length, R.recursosFor('5'));
        assert.isTrue(boss.items.some(i => i.name.startsWith('Rei da Arena: Templo')));
        let err = null;
        try { await A.makeChefe(boss); } catch (e) { err = e; }
        assert.match(err?.message ?? '', /já é um Chefe Final/);
        const options = [];
        Hooks.callAll('getActorContextOptions', null, options);
        const item = options.find(o => o.t20tkChefe);
        assert.ok(item, 'sem o item no menu do ator');
        assert.isTrue(item.condition({ dataset: { entryId: ogro.id } }));
        assert.isFalse(item.condition({ dataset: { entryId: boss.id } }), 'chefe de novo no menu');
      } finally { await boss.delete(); }
    });

    it('ficha do mundo sem ajustes é reaproveitada', async () => {
      const { actor } = await A.actorFor({ uuid: ogro.uuid, name: ogro.name, nd: '5', qty: 2 });
      assert.equal(actor.id, ogro.id);
    });

    it('índice: fichas de NPC do mundo e compêndios, as sem ND no fim', async () => {
      A.invalidateThreats();
      const list = await A.threatIndex();
      assert.isTrue(list.some(t => t.uuid === ogro.uuid && t.role === 'solo' && t.nd === '5'));
      assert.isTrue(list.every(t => t.nd !== ''));
      const firstNone = list.findIndex(t => R.ndValue(t.nd) === null);
      assert.isTrue(firstNone < 0 || list.slice(firstNone).every(t => R.ndValue(t.nd) === null));
      const hits = A.filterThreats(list, { text: 'ogro', ndMin: '5', ndMax: '5', role: 'solo' });
      assert.isTrue(hits.some(t => t.uuid === ogro.uuid));
      const swimmers = A.filterThreats(list, { env: 'aquatico' });
      assert.isAbove(swimmers.length, 0, 'nenhuma ameaça que nada nos compêndios');
      assert.isTrue(swimmers.every(t => t.swim));
      assert.isTrue(A.filterThreats(list, { env: 'aereo' }).every(t => t.fly));
      const sub = R.subtypeOptions(list)[0];
      if (sub) assert.isTrue(A.filterThreats(list, { subtipo: sub.id }).every(t => t.subtypes.includes(sub.id)));
    });

    it('tesouro do encontro: uma rolagem em cada coluna por criatura, com o nome', async () => {
      const r = await A.rollEncounterTreasure([{ name: 'Ogro', nd: '5', qty: 2, kind: 'padrao', tesouro: 'Padrão mais um dente.' }, { name: 'Lobo', nd: '1', qty: 1, kind: 'nenhum' }]);
      const creature = r.rolls.filter(x => x.text.startsWith('Ogro'));
      assert.equal(creature.length, 4);
      assert.isTrue(r.rolls.some(x => x.entries.some(e => e.kind === 'text' && e.name.includes('um dente'))));
    });

    it('XP para os membros', async () => {
      const pc = await makeActor('Aventureira');
      const xp = await A.awardXp([{ name: 'Ogro', nd: '5', qty: 1 }], { level: 5, members: [pc] });
      assert.equal(xp.each, 5000);
      assert.equal(pc.system.attributes.nivel.xp.value, 5000);
    });

    it('salvar e apagar encontros', async () => {
      const row = await A.saveEncounter({ name: '[Teste] Emboscada', entries: [{ uuid: ogro.uuid, name: 'Ogro', nd: '5', qty: 1 }], level: 5, characters: 4 });
      assert.isTrue(A.getStore().saved.some(s => s.id === row.id));
      await A.deleteEncounter(row.id);
      assert.isFalse(A.getStore().saved.some(s => s.id === row.id));
    });

    it('colocar na cena: tokens escondidos e combate', async function () {
      if (!canvas?.scene) this.skip();
      const before = canvas.scene.tokens.size;
      const done = await A.placeEncounter([{ uuid: aquin.uuid, name: aquin.name, nd: '2', role: 'lackey', qty: 3 }], { name: '[Teste] Cena', hidden: true, combat: false });
      assert.equal(done.tokens, 3);
      const tokens = canvas.scene.tokens.filter(t => t.actorId === aquin.id);
      assert.isTrue(tokens.every(t => t.hidden));
      assert.equal(canvas.scene.tokens.size - before, 3);
      await canvas.scene.deleteEmbeddedDocuments('Token', tokens.map(t => t.id));
    });

    /* ---------- outra raça ---------- */

    it('outra raça: ajustes do Guia de NPCs (p. 67–68)', async () => {
      const RR = await tk('encontros/raca-rules.js');
      assert.equal(RR.raceOfSheet('Humano')?.id, 'humano');
      assert.equal(RR.raceOfSheet('hobgoblin'), null, 'hobgoblin não é goblin');
      assert.equal(RR.racePlan('anao', { nd: '3' }).pv, 6);
      assert.equal(RR.racePlan('anao', { nd: '1/2' }).pv, 1);
      assert.deepEqual(RR.racePlan('humano', { nd: '1', fromId: 'goblin' }).atr, { des: -1, car: 1 }, 'humano só tira a raça antiga');
      assert.equal(RR.addFlat('1d8+10', 1), '1d8+11');
      assert.equal(RR.addFlat('1d6+1', -1), '1d6');
      assert.equal(RR.axeDamage('1d8+3'), '1d10+3');
      assert.equal(RR.axeDamage('4d6+20'), '4d6+20', 'arma aumentada fica com os dados dela');

      const guard = await makeNpc('Guarda', { nd: '1', role: 'solo', pv: 20, def: 12, attrs: { for: 2, des: 1, con: 1, sab: 0, car: 0 }, items: [weapon('Maça', '1d8+5')] });
      await guard.update({ 'system.detalhes.tipo': 'hum', 'system.detalhes.raca': 'humano' });
      const RA = await tk('encontros/raca-actions.js');
      const v = (a, k) => a.system.pericias[k].value;
      const goblin = await RA.makeRace(guard, { id: 'goblin' });
      assert.equal(goblin.system.attributes.defesa.value, guard.system.attributes.defesa.value + 1);
      assert.deepEqual(['fort', 'refl', 'inic'].map(k => v(goblin, k) - v(guard, k)), [2, 1, 1]);
      assert.equal(goblin.system.tracos.tamanho, 'peq');
      assert.ok(goblin.system.attributes.sentidos.value.has('escuro'));
      const back = await RA.makeRace(goblin, { id: 'humano' });
      assert.equal(back.system.attributes.defesa.value, guard.system.attributes.defesa.value);
      assert.deepEqual(['fort', 'refl', 'inic', 'luta'].map(k => v(back, k) - v(guard, k)), [0, 0, 0, 0]);

      const mino = await RA.makeRace(guard, { id: 'minotauro' });
      assert.equal(v(mino, 'luta') - v(guard, 'luta'), 1);
      assert.equal(v(mino, 'vont') - v(guard, 'vont'), -1);
      assert.equal(mino.items.getName('Maça').system.rolls[1].parts[0][0], '1d8+6');
      assert.ok(mino.items.getName('Chifres'));
      assert.equal(guard.items.getName('Maça').system.rolls[1].parts[0][0], '1d8+5', 'a original não muda');
      await Actor.deleteDocuments([guard, goblin, back, mino].map(a => a.id));
    });

    /* ---------- janela ---------- */

    it('janela: lista, ND do encontro, Chefe e Bando, salvos', async () => {
      const app = await openApp(() => game.t20Toolkit.encontros.open(), { selector: '.t20tk-en-cols' });
      app.enc.entries = [R.entryOf({ uuid: ogro.uuid, name: 'Ogro', nd: '5', role: 'solo' }), R.entryOf({ uuid: aquin.uuid, name: "Aquin'ne", nd: '2', role: 'lackey' }, 4)];
      app.enc.level = 5;
      await app.render();
      await wait(200);
      // O ND do encontro fica no herói (Figma); o painel mostra dificuldade e XP por personagem.
      const metric = [...app.element.querySelectorAll('.t20tk-hero-stat')].find(m => m.querySelector('small')?.textContent.trim() === 'ND');
      assert.equal(metric.querySelector('b').textContent.trim(), '7', 'quatro ND 2 formam ND 6; o ogro (ND 5) soma +1');
      app.element.querySelector('[data-action="toggleChefe"][data-idx="0"]').click();
      await wait(200);
      assert.ok(app.element.querySelector('[data-en-chefe] select[name="arena"]'));
      app.element.querySelector('[data-action="toggleBando"][data-idx="1"]').click();
      await wait(200);
      assert.ok(app.element.querySelector('[data-en-bando] select[name="bandoNd"]'));
      assert.isAtLeast(app.element.querySelectorAll('[name="structure"] optgroup').length, 5);
      assert.ok(app.element.querySelector('[data-en-filters] select[name="env"]'));
      assert.ok(app.element.querySelector('[data-en-filters] select[name="subtipo"]'));
      app.element.querySelector('[data-action="view"][data-view="salvos"]').click();
      await wait(200);
      assert.ok(app.element.querySelector('.t20tk-bz-empty, .t20tk-bz-list'));
      await app.close();
    });
  });
}
