/**
 * Automações de poderes (Marca da Presa, Inimigo de, Espreitar, Tiro de Abate, Ataque Furtivo, Sangue dos Inimigos,
 * Sede Sanguinária, Sanguinário, Sequência de Golpes, Estudar o Adversário, Primeiro Sangue), auras, Combinações do Lutador e Baluarte.
 * Personagem: Bárbaro 3 com Sangue dos Inimigos, Marca da Presa e Espada Longa; os poderes de Heróis de Arton
 * entram como poderes simples com o mesmo nome (o suplemento pode não estar no mundo de teste).
 * Os alvos são passados direto às funções (o teste não depende de tokens no mapa).
 */
import { tk, makeActor, classData, itemData, addItems, cleanup, waitFor, wait, openApp } from '../helpers.js';

const simplePower = name => ({ name, type: 'poder', system: { tipo: 'geral' } });

/** Cria os tokens e devolve na ordem pedida (o Foundry não garante a ordem do retorno). */
async function createTokens(scene, data) {
  const created = await scene.createEmbeddedDocuments('Token', data);
  return data.map(d => created.find(t => t.name === d.name));
}

/** Abre a janela de ataque do sistema, lê o campo do efeito e fecha sem atacar. */
async function dialogField(weapon, effect) {
  let seen = null;
  const hook = Hooks.on('renderAbilityUseDialog', (app, html) => {
    // O sistema rola uma cópia da arma sem id: reconhece pelo nome e pela ficha.
    if (app.item?.name !== weapon.name || app.item?.actor !== weapon.actor) return;
    const root = html?.[0] ?? html;
    // O Toolkit decide de forma assíncrona: espera um pouco antes de ler.
    setTimeout(() => {
      const input = root.querySelector(`input[name="aprs.${effect.id}.aplica"]`);
      seen = { found: !!input, checked: !!input?.checked, disabled: !!input?.disabled };
      app.close();
    }, 300);
  });
  try { weapon.roll(); await waitFor(() => seen, { what: 'a janela de ataque' }); }
  finally { Hooks.off('renderAbilityUseDialog', hook); }
  return seen;
}

export function poderesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Automações de poderes', function () {
    this.timeout(30000);
    let R, A, barbaro, espada;

    before(async () => {
      R = await tk('poderes/poderes-rules.js');
      A = await tk('poderes/poderes-actions.js');
      barbaro = await makeActor('Bárbaro', {
        attrs: { for: 3 },
        items: [classData('Bárbaro', 3), itemData('Sangue dos Inimigos', { type: 'poder' }), itemData('Marca da Presa', { type: 'poder' }), itemData('Espada Longa', { type: 'arma' })]
      });
      espada = barbaro.items.find(i => i.type === 'arma');
    });
    after(cleanup);

    it('regras: Inimigo de lê tipos e raças, crítico respeita a margem e o dado descartado', () => {
      assert.deepEqual(R.parseInimigo('Inimigo de Mortos-Vivos').types, ['mor']);
      assert.isTrue(R.inimigoMatches('Inimigo de Orcs e Gnolls', { tipo: 'hum', raca: 'Gnoll' }));
      assert.isFalse(R.inimigoMatches('Inimigo de Monstros', { tipo: 'ani' }));
      assert.isTrue(R.isCriticalRoll({ dice: [{ faces: 20, options: { critical: 19 }, results: [{ result: 19, active: true }] }] }));
      assert.isFalse(R.isCriticalRoll({ dice: [{ faces: 20, options: { critical: 20 }, results: [{ result: 20, active: false }, { result: 4, active: true }] }] }));
    });

    it('Sangue dos Inimigos: bloqueado fora da fúria e sem acúmulo', async () => {
      const effect = barbaro.effects.find(e => R.effectKind(e.name) === 'sangue');
      assert.ok(effect, 'o efeito do sistema passou para a ficha');
      assert.isTrue(A.decideFor(barbaro, effect, { targets: [] }).disable);
      const seen = await dialogField(espada, effect);
      assert.isTrue(seen.found && seen.disabled && !seen.checked);
    });

    it('Sangue dos Inimigos: acumula até o nível e marca a janela em fúria', async () => {
      const effect = barbaro.effects.find(e => R.effectKind(e.name) === 'sangue');
      for (let i = 0; i < 5; i++) await A.gainSangue(barbaro);
      assert.equal(A.readState(barbaro).sangue, 3);
      assert.equal(barbaro.effects.get(effect.id).changes.find(c => c.key === 'ataque').value, '3');
      await barbaro.createEmbeddedDocuments('ActiveEffect', [{ name: 'Fúria', img: 'icons/svg/aura.svg', changes: [], flags: { tormenta20: { durationScene: true } } }]);
      assert.isTrue(A.inFury(barbaro));
      const d = A.decideFor(barbaro, barbaro.effects.get(effect.id), { targets: [] });
      assert.isTrue(d.check);
      assert.equal(d.value, 3);
      const seen = await dialogField(espada, effect);
      assert.isTrue(seen.checked && !seen.disabled);
    });

    it('Marca da Presa: guarda a presa e só marca o bônus contra ela', async () => {
      const marca = barbaro.items.find(i => i.name === 'Marca da Presa');
      const presa = { id: 'tokPresa', name: 'Presa', defesa: 15 };
      const lines = await A.afterUse(barbaro, { content: `<div data-item-id="${marca.id}"></div>`, rolls: [], flags: {} }, { targets: [presa] });
      assert.include(lines[0][1], 'Presa');
      assert.deepEqual(A.readState(barbaro).marca.targets, ['tokPresa']);
      const fake = { name: 'Marca da Presa (Dano)', origin: '' };
      assert.isTrue(A.decideFor(barbaro, fake, { targets: [presa] }).check);
      assert.isFalse(A.decideFor(barbaro, fake, { targets: [{ id: 'outro', name: 'Outro' }] }).check);
    });

    it('Estudar o Adversário: o ataque errado soma +2 contra aquele alvo', async () => {
      await addItems(barbaro, [simplePower('Estudar o Adversário')]);
      const alvo = { id: 'tokAlvo', name: 'Alvo', defesa: 18 };
      const message = { content: `<div data-item-id="${espada.id}"></div>`, flags: {}, rolls: [{ options: { type: 'attack' }, total: 9, dice: [{ faces: 20, options: { critical: 19 }, results: [{ result: 3, active: true }] }] }] };
      await A.afterUse(barbaro, message, { targets: [alvo] });
      assert.equal(A.readState(barbaro).estudar.tokAlvo, 1);
      const d = R.decide('estudar', { targets: [alvo], state: A.readState(barbaro) });
      assert.equal(d.value, 1);
      assert.equal(R.decide('estudar', { targets: [{ id: 'x', name: 'X' }], state: A.readState(barbaro) }).value, 0);
    });

    it('ameaça de crítico que erra a Defesa não é acerto; 20 natural acerta e 1 natural erra', () => {
      assert.isTrue(R.missed(17, 25, 19));
      assert.isFalse(R.missed(17, 25, 20));
      assert.isTrue(R.missed(30, 15, 1));
      assert.isFalse(R.missed(30, 15));
      assert.isNull(R.missed(30, null, 10));
    });

    it('Primeiro Sangue: o Toolkit põe o efeito de uso e tira junto com o poder', async () => {
      const [power] = await addItems(barbaro, [simplePower('Primeiro Sangue')]);
      const effect = await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'primeiro'), { what: 'o efeito do Primeiro Sangue' });
      // Vale em qualquer rolagem de dano da 1ª rodada, inclusive magias e habilidades (STR, DB #224 p. 15).
      assert.isTrue(effect.flags.tormenta20.attack && effect.flags.tormenta20.spell && effect.flags.tormenta20.power);
      assert.deepEqual(effect.changes.map(c => c.key), ['ataque', 'passos']);
      // Efeito de versão antiga (só ataque) é corrigido ao conferir a ficha.
      assert.isFalse(R.powerEffectTargetsMatch('primeiro', { attack: true }));
      await effect.update({ 'flags.tormenta20.spell': false, 'flags.tormenta20.power': false });
      await A.ensurePowerEffects(barbaro);
      assert.isTrue(barbaro.effects.get(effect.id).flags.tormenta20.spell, 'efeito antigo passa a valer em magias');
      assert.isTrue(R.decide('primeiro', { round: 2 }).disable);
      await power.delete();
      await waitFor(() => !barbaro.effects.some(e => e.flags?.['t20-toolkit']?.poder === 'primeiro'), { what: 'o efeito sair' });
      await wait(50);
    });

    it('Sanguinário: o Toolkit põe o efeito de dano e os acúmulos param na Força', async () => {
      await addItems(barbaro, [simplePower('Sanguinário')]);
      const effect = await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'sanguinario'), { what: 'o efeito do Sanguinário' });
      assert.isTrue(effect.flags.tormenta20.attack && effect.flags.tormenta20.spell);
      assert.isTrue(R.decide('sanguinario', { state: A.readState(barbaro), str: 3 }).disable, 'sem acúmulo fica bloqueado');
      for (let i = 0; i < 5; i++) await A.gainSanguinario(barbaro);
      assert.equal(A.readState(barbaro).sanguinario, 3, 'Força 3');
      assert.equal(R.decide('sanguinario', { state: A.readState(barbaro), str: 3 }).value, 3);
      assert.isTrue(R.sanguinarioTriggers(10) && !R.sanguinarioTriggers(9));
      await A.syncPowerEffect(barbaro.effects.get(effect.id), 3);
      assert.equal(barbaro.effects.get(effect.id).changes[0].value, '3');
    });

    it('Sequência de Golpes: soma contra a mesma criatura no mesmo turno, até a Força', async () => {
      await addItems(barbaro, [simplePower('Sequência de Golpes')]);
      await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'sequencia'), { what: 'o efeito da Sequência de Golpes' });
      let seq = null;
      for (let i = 0; i < 4; i++) seq = R.nextSequencia(seq, { turnKey: 'c:1:0', target: 'tokA', str: 3 });
      assert.equal(seq.n, 3);
      assert.equal(R.decide('sequencia', { targets: [{ id: 'tokA' }], state: { sequencia: seq }, turnKey: 'c:1:0', str: 3 }).value, 3);
      assert.isFalse(R.decide('sequencia', { targets: [{ id: 'tokB' }], state: { sequencia: seq }, turnKey: 'c:1:0', str: 3 }).check, 'outra criatura');
      assert.isTrue(R.decide('sequencia', { targets: [{ id: 'tokA' }], state: { sequencia: seq }, turnKey: 'c:1:1', str: 3 }).disable, 'outro turno');
      assert.equal(R.nextSequencia(seq, { turnKey: 'c:1:0', target: 'tokB', str: 3 }).n, 1);
    });

    it('Sede Sanguinária: recupera 10 PV e 2 PM sem passar do máximo', async () => {
      const max = Number(barbaro.system.attributes.pv.max);
      await barbaro.update({ 'system.attributes.pv.value': 1, 'system.attributes.pm.value': 0 });
      const g = await A.sedeSanguinaria(barbaro);
      assert.equal(barbaro.system.attributes.pv.value, Math.min(11, max));
      assert.equal(g.pm, Math.min(2, Number(barbaro.system.attributes.pm.max)));
      await barbaro.update({ 'system.attributes.pv.value': max });
      assert.equal((await A.sedeSanguinaria(barbaro)).pv, 0, 'no máximo não cura');
    });

    it('Espreitar: lembra os PM a mais da marca e só vale contra a presa; o efeito do compêndio fica bloqueado', async () => {
      await addItems(barbaro, [simplePower('Espreitar')]);
      await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'espreitar'), { what: 'o efeito do Espreitar' });
      const mine = barbaro.effects.find(e => e.flags['t20-toolkit']?.poder === 'espreitar');
      assert.isTrue(mine.flags.tormenta20.skill);
      const marca = barbaro.items.find(i => i.name === 'Marca da Presa');
      const presa = { id: 'tokPresa', name: 'Presa', defesa: 15 };
      const flags = { tormenta20: { onUseEffects: [{ description: 'Aumenta o Dano', qty: 2 }, { description: 'Marca da Presa Inimigo', qty: 1 }] } };
      await A.afterUse(barbaro, { content: `<div data-item-id="${marca.id}"></div>`, rolls: [], flags }, { targets: [presa] });
      const st = A.readState(barbaro);
      assert.equal(st.marca.aumentos, 2);
      assert.isTrue(st.marca.dobrado);
      assert.equal(R.decide('espreitar', { targets: [presa], state: st }).value, 6, '(1 + 2) × 2');
      assert.isFalse(R.decide('espreitar', { targets: [{ id: 'outro' }], state: st }).check);
      assert.isTrue(R.decide('espreitar-sistema', {}).disable);
    });

    it('Tiro de Abate: efeito de +2 e margem, bloqueado com arma corpo a corpo', async () => {
      await addItems(barbaro, [simplePower('Tiro de Abate')]);
      const effect = await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'abate'), { what: 'o efeito do Tiro de Abate' });
      assert.deepEqual(effect.changes.map(c => c.key), ['ataque', 'criticoM']);
      assert.deepEqual(R.powerEffectData('abate', { value: '1d8' }).changes.map(c => c.key), ['ataque', 'criticoM', 'danoMultiplicavel']);
      assert.isTrue(R.decide('abate', { ranged: true, roundKey: 'c:1', turnKey: 'c:1:0', state: { abate: 'c:1:0' } }).check);
      const seen = await dialogField(espada, effect);
      assert.isTrue(seen.found && seen.disabled, 'espada longa é corpo a corpo');
      const power = barbaro.items.find(i => i.name === 'Tiro de Abate');
      await power.delete();
      await waitFor(() => !barbaro.effects.some(e => e.flags?.['t20-toolkit']?.poder === 'abate'), { what: 'o efeito sair' });
    });
  });

  describe('Seta Infalível de Talude', function () {
    this.timeout(30000);
    let SR, S, mago, alvo, outro;
    before(async () => {
      SR = await tk('poderes/seta-rules.js');
      S = await tk('poderes/seta.js');
      mago = await makeActor('Mago das setas');
      alvo = await makeActor('Alvo das setas');
      outro = await makeActor('Outro alvo das setas');
      for (const a of [alvo, outro]) await a.update({ 'system.attributes.pv.max': 40, 'system.attributes.pv.value': 40 });
    });
    after(cleanup);

    it('regras: cada dado é uma seta (dado + 1) e o bônus vai em uma seta só', () => {
      const roll = { total: 9, dice: [{ faces: 4, results: [{ result: 3, active: true }, { result: 1, active: true }] }] };
      const r = SR.arrowsFrom(roll);
      assert.deepEqual(r.arrows.map(a => a.value), [4, 2]);
      assert.equal(r.extra, 3, '9 − (4 + 2): bônus de dano da magia');
      assert.deepEqual(SR.defaultAssignment(3, 2), [0, 1, 0]);
      assert.deepEqual(SR.damagePerTarget(r, [0, 1], 2), [7, 2]);
      assert.deepEqual(SR.damagePerTarget(r, [1, 1], 2), [0, 9], 'concentradas num alvo');
      assert.isTrue(SR.isSeta({ type: 'magia', name: 'Seta Infalível de Talude' }));
      assert.isFalse(SR.isSeta({ type: 'poder', name: 'Seta Infalível' }));
    });

    it('cartão: distribui em rodízio e aplica o dano de essência em cada alvo', async () => {
      const roll = await new Roll('2d4[essencia]+2').evaluate();
      const data = S.setaData(roll, [{ uuid: alvo.uuid, name: alvo.name }, { uuid: outro.uuid, name: outro.name }]);
      assert.equal(data.type, 'essencia');
      assert.deepEqual(data.assign, [0, 1]);
      const message = await S.postSetaCard(mago, data);
      const [a, b] = data.arrows.map(x => x.value);
      await S.applySeta(message);
      assert.equal(alvo.system.attributes.pv.value, 40 - a);
      assert.equal(outro.system.attributes.pv.value, 40 - b);
      assert.isTrue(message.getFlag('t20-toolkit', 'seta').applied);
      assert.deepEqual(await S.applySeta(message), [], 'não aplica duas vezes');
    });
  });

  describe('Venenos de perda recorrente', function () {
    this.timeout(30000);
    let VR, V, vitima, imune;
    const pv = a => Number(a.system.attributes.pv.value);
    before(async () => {
      VR = await tk('poderes/veneno-rules.js');
      V = await tk('poderes/veneno.js');
      vitima = await makeActor('Vítima do veneno');
      imune = await makeActor('Imune ao veneno');
      for (const a of [vitima, imune]) await a.update({ 'system.attributes.pv.max': 200, 'system.attributes.pv.value': 200 });
      await imune.update({ 'system.tracos.ic.value': ['envenenado'] });
    });
    after(cleanup);

    it('regras: catálogo do livro, imunidade e rodadas que se acumulam', () => {
      assert.equal(VR.poisonByName('Peçonha Potente').formula, '2d12');
      assert.equal(VR.poisonByName('Pó de Lich').rounds, 5);
      assert.isNull(VR.poisonByName('Peçonha Comum'), 'perda instantânea fica com o sistema');
      assert.isTrue(VR.isImmune(new Set(['veneno'])));
      const t = VR.tick([{ id: 'a', rounds: 2 }, { id: 'b', rounds: 1 }]);
      assert.equal(t.roll.length, 2);
      assert.deepEqual(t.keep.map(v => [v.id, v.rounds]), [['a', 1]]);
    });

    it('falhou: perde na hora, fica envenenado e perde de novo no turno; curar encerra', async () => {
      const before = pv(vitima);
      const r = await V.applyPoison(vitima, 'Peçonha Concentrada', true);
      assert.isAtLeast(r.lost, 1);
      assert.equal(pv(vitima), before - r.lost);
      assert.equal(r.rounds, 2);
      await waitFor(() => vitima.statuses.has('envenenado'), { what: 'a condição envenenado' });
      await V.applyPoison(vitima, 'Cicuta', true);
      assert.equal(V.activePoisons(vitima).length, 2, 'venenos se acumulam');
      const mid = pv(vitima);
      const lines = await V.poisonTurn(vitima);
      assert.equal(lines.length, 2);
      assert.isBelow(pv(vitima), mid);
      await V.poisonTurn(vitima);
      assert.equal(V.activePoisons(vitima).length, 0);
      await waitFor(() => !vitima.statuses.has('envenenado'), { what: 'a condição sair' });
      await V.applyPoison(vitima, 'Cicuta', true);
      await waitFor(() => vitima.statuses.has('envenenado'), { what: 'envenenado de novo' });
      await vitima.toggleStatusEffect('envenenado', { active: false });
      await waitFor(() => !V.activePoisons(vitima).length, { what: 'curar limpar os venenos' });
    });

    it('Seiva Necrótica e Peçonha Anciã (Heróis p. 235, Ameaças p. 397); a anciã ignora imunidade', async () => {
      assert.equal(VR.poisonByName('Seiva Necrótica').formula, '2d6');
      assert.equal(VR.poisonByName('Peçonha Anciã').formula, '3d12');
      assert.isFalse(VR.isImmune(new Set(['veneno']), VR.poisonByName('Peçonha Anciã')));
      const r = await V.applyPoison(imune, 'Peçonha Anciã', false);
      assert.notOk(r.immune);
      assert.isBelow(pv(imune), 200);
      await imune.update({ 'system.attributes.pv.value': 200 });
    });

    it('passou perde uma vez; imune não sofre nada', async () => {
      const before = pv(vitima);
      const r = await V.applyPoison(vitima, 'Névoa Tóxica', false);
      assert.equal(pv(vitima), before - r.lost);
      assert.equal(V.activePoisons(vitima).length, 0);
      const i = await V.applyPoison(imune, 'Pó de Lich', true);
      assert.isTrue(i.immune);
      assert.equal(pv(imune), 200);
    });
  });

  describe('Modelo de Aura', function () {
    this.timeout(30000);
    let MR, M, dono, perto, longe, inimigo, scene, tokDono, tokPerto, tokLonge, tokInimigo, effect;
    const copies = actor => actor.effects.filter(e => e.flags?.['t20-toolkit']?.auraCopia);

    before(async () => {
      MR = await tk('poderes/aura-modelo-rules.js');
      M = await tk('poderes/aura-modelo.js');
      dono = await makeActor('Dono da aura');
      perto = await makeActor('Aliado na aura');
      longe = await makeActor('Aliado fora da aura');
      inimigo = await makeActor('Inimigo na aura');
      // Grade de 100 px = 1,5 m: 300 px = 4,5 m.
      scene = await Scene.create({ name: '[Teste] Modelo de Aura', width: 3000, height: 1000, grid: { size: 100, distance: 1.5 } });
      const made = await scene.createEmbeddedDocuments('Token', [
        { name: 'Dono', actorId: dono.id, actorLink: true, x: 0, y: 0, disposition: 1 },
        { name: 'Perto', actorId: perto.id, actorLink: true, x: 300, y: 0, disposition: 1 },
        { name: 'Longe', actorId: longe.id, actorLink: true, x: 1500, y: 0, disposition: 1 },
        { name: 'Inimigo', actorId: inimigo.id, actorLink: true, x: 0, y: 300, disposition: -1 }
      ]);
      [tokDono, tokPerto, tokLonge, tokInimigo] = ['Dono', 'Perto', 'Longe', 'Inimigo'].map(n => made.find(t => t.name === n));
      [effect] = await dono.createEmbeddedDocuments('ActiveEffect', [{ name: 'Estandarte', img: 'icons/svg/aura.svg', changes: [{ key: 'system.attributes.defesa.bonus', mode: 2, value: '2' }] }]);
      await M.setAuraModel(effect, { radius: 9, who: 'aliados' });
    });
    after(async () => { await scene?.delete(); await cleanup(); });

    it('regras: raio 0 não é aura; aliados, inimigos e todos', () => {
      assert.isFalse(MR.modelConfig({ radius: 0 }).enabled);
      assert.equal(MR.modelConfig({ radius: 9, who: 'x' }).who, 'aliados');
      assert.isTrue(MR.affects('aliados', 1, 1) && !MR.affects('aliados', 1, -1));
      assert.isTrue(MR.affects('inimigos', 1, -1) && !MR.affects('inimigos', 1, 0), 'neutro não é inimigo');
      assert.isTrue(MR.affects('todos', 1, -1));
      const plan = MR.planModels([{ token: 'a', disposition: 1, radius: 9, who: 'aliados', name: 'X' }, { token: 'b', disposition: 1, radius: 9, who: 'aliados', name: 'X' }],
        [{ id: 'c', disposition: 1 }], () => 3);
      assert.lengthOf(plan.get('c'), 1, 'mesma aura não acumula');
    });

    it('a cópia vai só para o aliado dentro do raio e acompanha a configuração', async () => {
      await M.syncModels(scene);
      assert.lengthOf(copies(perto), 1);
      assert.equal(copies(perto)[0].changes[0].value, '2');
      assert.lengthOf(copies(longe), 0);
      assert.lengthOf(copies(inimigo), 0);
      assert.lengthOf(copies(dono), 0, 'o dono já tem o próprio efeito');
      await M.setAuraModel(dono.effects.get(effect.id), { radius: 9, who: 'inimigos' });
      await M.syncModels(scene);
      assert.lengthOf(copies(perto), 0);
      assert.lengthOf(copies(inimigo), 1);
    });

    it('mudança no efeito recria a cópia; desligar tira', async () => {
      await dono.effects.get(effect.id).update({ changes: [{ key: 'system.attributes.defesa.bonus', mode: 2, value: '3' }] });
      await M.syncModels(scene);
      assert.equal(copies(inimigo)[0].changes[0].value, '3');
      await dono.effects.get(effect.id).update({ disabled: true });
      await M.syncModels(scene);
      assert.lengthOf(copies(inimigo), 0);
    });
  });

  describe('Painel de automações', function () {
    this.timeout(30000);
    let PR, PA, A, V, ator;
    before(async () => {
      PR = await tk('poderes/painel-rules.js');
      PA = await tk('poderes/painel-app.js');
      A = await tk('poderes/poderes-actions.js');
      V = await tk('poderes/veneno.js');
      ator = await makeActor('Dono dos contadores');
      await ator.update({ 'system.attributes.pv.max': 100, 'system.attributes.pv.value': 100 });
    });
    after(cleanup);

    it('regras: seções, correção de número e venenos', () => {
      const secs = PR.panelSections({ poderes: { sangue: 2, estudar: { t1: 1 }, marca: { targets: ['t1'], aumentos: 1 } }, venenos: [{ id: 'v', name: 'Cicuta', formula: '1d12', rounds: 2 }],
        effects: [{ id: 'e1', name: 'Um-Dois', flags: { 't20-toolkit': { combo: true } } }, { id: 'e2', name: 'Espreitar', flags: { 't20-toolkit': { poder: 'espreitar' } } }], name: () => 'Goblin' });
      assert.deepEqual(secs.map(s => s.id), ['poderes', 'venenos', 'efeitos']);
      assert.lengthOf(secs.find(s => s.id === 'efeitos').rows, 1, 'efeito de uso fixo não entra');
      assert.isTrue(secs.every(s => s.help));
      assert.equal(PR.editState({ sangue: 3 }, 'sangue', '1').sangue, 1);
      assert.notProperty(PR.editState({ marca: { targets: ['a'] } }, 'marca', null), 'marca');
      assert.equal(PR.editState({}, 'estudar.t2', 2).estudar.t2, 2);
      assert.deepEqual(PR.editPoisons([{ id: 'v', rounds: 2 }], 'v', 0), []);
      assert.equal(PR.editPoisons([{ id: 'v', rounds: 2 }], 'v', 5)[0].rounds, 5);
    });

    it('na ficha: o estado de outra cena não volta, e esquecer a presa ou zerar o Golpe apaga de verdade', async () => {
      const raw = () => ator.getFlag('t20-toolkit', 'poderesState') ?? {};
      await A.writeState(ator, { key: 'cena:antiga', marca: { targets: ['t1'], aumentos: 1 }, sangue: 3, estudar: { t1: 2 } });
      await A.writeState(ator, { key: A.sceneKey(), estudar: { t9: 1 } });
      assert.deepEqual(raw(), { key: A.sceneKey(), estudar: { t9: 1 } }, 'presa, Sangue e Estudar da cena antiga saem da ficha');
      await A.writeState(ator, { ...A.readState(ator), marca: { targets: ['t9'] }, furtivo: 'c:1' });
      await PA.applyPanelEdit(ator, 'poderes.marca', null);
      await PA.applyPanelEdit(ator, 'poderes.furtivo', null);
      await PA.applyPanelEdit(ator, 'poderes.estudar.t9', null);
      assert.notProperty(raw(), 'marca');
      assert.notProperty(raw(), 'furtivo');
      assert.notProperty(raw().estudar ?? {}, 't9');
      await ator.setFlag('t20-toolkit', 'golpeState', { round: { key: 'c:1', spent: 4 }, sifao: { key: A.sceneKey(), gained: 2 } });
      await PA.applyPanelEdit(ator, 'golpe.round', null);
      assert.notProperty(ator.getFlag('t20-toolkit', 'golpeState'), 'round');
      assert.equal(ator.getFlag('t20-toolkit', 'golpeState').sifao.gained, 2, 'o resto do Golpe fica');
      await ator.unsetFlag('t20-toolkit', 'golpeState');
      await A.writeState(ator, { key: A.sceneKey() });
    });

    it('na ficha: corrige um acúmulo, encerra veneno e efeito temporário, e a janela abre', async () => {
      await A.writeState(ator, { ...A.readState(ator), sanguinario: 3 });
      assert.include(PA.sectionsFor(ator).find(s => s.id === 'poderes').rows.map(r => r.key), 'poderes.sanguinario');
      await PA.applyPanelEdit(ator, 'poderes.sanguinario', 1);
      assert.equal(A.readState(ator).sanguinario, 1);
      await V.applyPoison(ator, 'Cicuta', true);
      const [v] = V.activePoisons(ator);
      await PA.applyPanelEdit(ator, `venenos.${v.id}`, null);
      assert.lengthOf(V.activePoisons(ator), 0);
      await waitFor(() => !ator.statuses.has('envenenado'), { what: 'a condição sair' });
      const [fx] = await ator.createEmbeddedDocuments('ActiveEffect', [{ name: '[Teste] Combinação', img: 'icons/svg/aura.svg', changes: [], flags: { 't20-toolkit': { combo: true } } }]);
      assert.include(PA.sectionsFor(ator).find(s => s.id === 'efeitos').rows.map(r => r.key), `efeito.${fx.id}`);
      await PA.applyPanelEdit(ator, `efeito.${fx.id}`, null);
      assert.isUndefined(ator.effects.get(fx.id));
      const app = await openApp(() => game.t20Toolkit.automacoes.open({ actor: ator }), { selector: '.t20tk-painel' });
      assert.ok([...app.element.querySelectorAll('.t20tk-au-row')].some(li => li.dataset.sel.includes('poderes.sanguinario')));
      await app.close();
    });
  });

  describe('Aura Sagrada', function () {
    this.timeout(30000);
    let AU, paladino, perto, longe, scene, tokP, tokPerto, tokLonge;
    const mirrors = actor => actor.effects.filter(e => e.flags?.['t20-toolkit']?.aura);

    before(async () => {
      AU = await tk('poderes/aura-actions.js');
      paladino = await makeActor('Paladino', {
        attrs: { car: 3 },
        items: [classData('Paladino', 18), itemData('Aura Sagrada', { type: 'poder' }), itemData('Aura de Cura', { type: 'poder' }), itemData('Aura de Invencibilidade', { type: 'poder' })]
      });
      perto = await makeActor('Aliado perto');
      longe = await makeActor('Aliado longe');
      for (const a of [perto, longe]) await a.update({ 'system.attributes.pv.value': 10, 'system.attributes.pv.max': 10 });
      // Cena só de teste, sem abrir no mapa: grade de 100 px = 1,5 m.
      scene = await Scene.create({ name: '[Teste] Aura', width: 3000, height: 1000, grid: { size: 100, distance: 1.5 } });
      [tokP, tokPerto, tokLonge] = await createTokens(scene, [
        { name: 'Paladino', actorId: paladino.id, actorLink: true, x: 0, y: 0, disposition: 1 },
        { name: 'Perto', actorId: perto.id, actorLink: true, x: 300, y: 0, disposition: 1 },
        { name: 'Longe', actorId: longe.id, actorLink: true, x: 1500, y: 0, disposition: 1 }
      ]);
      const power = paladino.items.find(i => i.name === 'Aura Sagrada');
      await paladino.createEmbeddedDocuments('ActiveEffect', [{ name: 'Aura Sagrada', img: 'icons/svg/aura.svg', origin: power.uuid, changes: [], flags: { tormenta20: { durationScene: true } } }]);
    });
    after(async () => { await scene?.delete(); await cleanup(); });

    it('a cópia vai só para o aliado dentro de 9 m, com o Carisma do paladino', async () => {
      assert.isTrue(AU.auraActive(paladino));
      assert.closeTo(AU.tokenDistance(tokP, tokPerto), 4.5, 0.01);
      await AU.syncAuras(scene);
      assert.lengthOf(mirrors(perto), 1);
      assert.equal(mirrors(perto)[0].changes[0].value, '3');
      assert.lengthOf(mirrors(longe), 0);
      assert.lengthOf(mirrors(paladino), 0);
    });

    it('acompanha o movimento e some quando a aura acaba', async () => {
      await tokLonge.update({ x: 600 });
      await AU.syncAuras(scene);
      assert.lengthOf(mirrors(longe), 1);
      await tokLonge.update({ x: 2500 });
      await AU.syncAuras(scene);
      assert.lengthOf(mirrors(longe), 0);
    });

    it('Aura de Cura: o cartão do turno traz o paladino e o aliado na aura', () => {
      const source = AU.auraSources(scene).find(s => s.id === tokP.id);
      const d = AU.turnCardData(source);
      assert.equal(d.amount, 8);
      assert.sameMembers(d.heal.map(t => t.id), [tokP.id, tokPerto.id]);
    });

    it('Aura de Invencibilidade: o primeiro dano da cena no aliado é ignorado', async () => {
      assert.isTrue(AU.invencivelNow(perto));
      await perto.update({ 'system.attributes.pv.value': 4 });
      assert.equal(perto.system.attributes.pv.value, 10);
      await perto.update({ 'system.attributes.pv.value': 4 });
      assert.equal(perto.system.attributes.pv.value, 4);
    });

    it('sem a aura, as cópias saem', async () => {
      const aura = paladino.effects.find(e => e.name === 'Aura Sagrada');
      await aura.delete();
      await AU.syncAuras(scene);
      assert.lengthOf(mirrors(perto), 0);
    });
  });

  describe('Auras dos devotos', function () {
    this.timeout(30000);
    let D, devoto, inimigo, longe, aliado, scene, tokD, tokI, tokL, tokA;

    before(async () => {
      D = await tk('poderes/aura-devoto.js');
      devoto = await makeActor('Devoto', {
        attrs: { car: 3 },
        items: [classData('Clérigo', 4), itemData('Aura de Medo', { type: 'poder' }), itemData('Aura de Paz', { type: 'poder' }), itemData('Aura Restauradora', { type: 'poder' })]
      });
      inimigo = await makeActor('Inimigo perto');
      longe = await makeActor('Inimigo longe');
      aliado = await makeActor('Aliado');
      scene = await Scene.create({ name: '[Teste] Aura devoto', width: 3000, height: 1000, grid: { size: 100, distance: 1.5 } });
      [tokD, tokI, tokL, tokA] = await createTokens(scene, [
        { name: 'Devoto', actorId: devoto.id, actorLink: true, x: 0, y: 0, disposition: 1 },
        { name: 'Inimigo', actorId: inimigo.id, actorLink: true, x: 300, y: 0, disposition: -1 },
        { name: 'Longe', actorId: longe.id, actorLink: true, x: 2000, y: 0, disposition: -1 },
        { name: 'Aliado', actorId: aliado.id, actorLink: true, x: 200, y: 0, disposition: 1 }
      ]);
    });
    after(async () => { await scene?.delete(); await cleanup(); });

    it('CD do poder: 10 + metade do nível + Carisma', () => {
      assert.equal(D.cdFor(devoto, 'medo'), 15);
    });

    it('Aura de Medo: usar o poder liga a aura, e só o inimigo dentro de 9 m testa, uma vez', async () => {
      await D.activateDevoto(devoto, 'medo');
      await D.activateDevoto(devoto, 'medo');
      assert.lengthOf(devoto.effects.filter(e => e.name === 'Aura de Medo'), 1, 'não duplica');
      assert.isTrue(D.devotoActive(devoto, 'medo'));
      await D.syncMedo(scene);
      const effect = devoto.effects.find(e => e.name === 'Aura de Medo');
      assert.deepEqual(effect.getFlag('t20-toolkit', 'testados'), [tokI.id]);
      const card = game.messages.contents.at(-1);
      assert.include(card.content, 'Vontade CD 15');
      await D.syncMedo(scene);
      assert.deepEqual(effect.getFlag('t20-toolkit', 'testados'), [tokI.id], 'não pede de novo');
    });

    it('teste de Vontade: falhou fica abalado; passou fica imune por um dia', async () => {
      const fail = await D.resolveSave('medo', tokI.uuid, devoto.uuid, 99);
      assert.isFalse(fail.passed);
      assert.isTrue(inimigo.statuses.has('abalado'));
      const pass = await D.resolveSave('medo', tokL.uuid, devoto.uuid, -99);
      assert.isTrue(pass.passed);
      const imm = D.immuneOf(longe);
      assert.equal(imm[`medo:${devoto.id}`], (game.time.worldTime || 0) + 86400);
      await tokL.update({ x: 400 });
      await D.syncMedo(scene);
      assert.notInclude(devoto.effects.find(e => e.name === 'Aura de Medo').getFlag('t20-toolkit', 'testados'), tokL.id, 'imune não testa');
    });

    it('Aura de Paz: protege o devoto do inimigo dentro da aura, não de quem está imune', async () => {
      assert.lengthOf(D.pazGuards(inimigo, tokI, [tokD]), 0, 'sem a aura ligada');
      await D.activateDevoto(devoto, 'paz');
      assert.deepEqual(D.pazGuards(inimigo, tokI, [tokD]).map(t => t.id), [tokD.id]);
      assert.lengthOf(D.pazGuards(aliado, tokA, [tokD]), 0, 'aliado não');
      await D.resolveSave('paz', tokI.uuid, devoto.uuid, -99); // o inimigo está abalado (−2): CD 1 às vezes falha
      assert.lengthOf(D.pazGuards(inimigo, tokI, [tokD]), 0, 'imune por um dia');
    });

    it('Aura Restauradora: vale para o devoto e para o aliado a até 9 m', async () => {
      assert.deepEqual(D.restauradoras(devoto, tokD).map(a => a.id), [devoto.id]);
      assert.deepEqual(D.restauradoras(aliado, tokA).map(a => a.id), [devoto.id]);
      await tokA.update({ x: 2500 });
      assert.lengthOf(D.restauradoras(aliado, tokA), 0);
    });
  });
  describe('Combinações do Lutador', function () {
    this.timeout(30000);
    let C, X, lutador, alvo, scene, tokX, desarmado, espada;

    /** Poder com o efeito de uso como o do suplemento (o mundo de teste pode não ter Heróis de Arton). */
    const comboPower = (name, effects) => ({
      name, type: 'poder', system: { tipo: 'classe' },
      effects: effects.map(([ename, changes = [], extra = {}]) => ({
        name: ename, type: 'base', disabled: true, transfer: true, changes,
        flags: { tormenta20: { onuse: true, self: false, attack: true, skill: false, ability: false, power: false, spell: false, consumable: false, aumenta: false, custo: '1', items: '', durationScene: false, ...extra } }
      }))
    });
    const fakeAttack = (item, desc, total) => ({
      content: `<div data-item-id="${item.id}"></div>`, flags: { tormenta20: { onUseEffects: [{ description: desc, cost: 1, qty: 1 }] } },
      rolls: [{ options: { type: 'attack' }, total, dice: [{ faces: 20, results: [{ result: 10, active: true }] }] }]
    });

    before(async () => {
      C = await tk('poderes/combinacoes-rules.js');
      X = await tk('poderes/combinacoes.js');
      lutador = await makeActor('Lutador', {
        items: [
          classData('Lutador', 3), itemData('Ataque desarmado', { type: 'arma' }), itemData('Espada Longa', { type: 'arma' }),
          comboPower('Combinação: Boca do Estômago', [['Combinação: Boca do Estômago']]),
          comboPower('Combinação: Chute Circular', [['Combinação: Chute Circular'], ['Chute Circular: Causa +1d6 pontos de dano para cada ponto em sua contagem de combinações.', [{ key: 'dano', mode: 2, value: '1d6', priority: null }], { aumenta: true, custo: '' }]]),
          simplePower('Mestre das Combinações')
        ]
      });
      alvo = await makeActor('Saco de pancadas');
      desarmado = lutador.items.find(i => i.type === 'arma' && /desarmad/i.test(i.name));
      espada = lutador.items.find(i => i.type === 'arma' && i !== desarmado);
      scene = await Scene.create({ name: '[Teste] Combinações', width: 1000, height: 1000, grid: { size: 100, distance: 1.5 } });
      [, tokX] = await createTokens(scene, [
        { name: 'Lutador', actorId: lutador.id, actorLink: true, x: 0, y: 0, disposition: 1 },
        { name: 'Saco', actorId: alvo.id, actorLink: true, x: 100, y: 0, disposition: -1 }
      ]);
    });
    after(async () => { await scene?.delete(); await cleanup(); });

    it('regras: nomes do suplemento, contagem, Mestre das Combinações e duração', () => {
      assert.deepEqual(C.comboKind('Combinação: Boca do Estômago'), { id: 'estomago', role: 'base' });
      assert.deepEqual(C.comboKind('Chute Circular: Causa +1d6 pontos de dano'), { id: 'circular', role: 'count' });
      assert.deepEqual(C.comboKind('Um-Dois: ataca de vários lados'), { id: 'umdois', role: 'base' });
      assert.deepEqual(C.combosUsed(['Combinação: Quebra-guarda', 'Ataque Furtivo']), ['quebra']);
      let e = C.comboHit(null, 'estomago', { round: 1 });
      assert.equal(e.count, 1);
      e = C.comboHit(e, 'estomago', { round: 2, mestre: true });
      assert.equal(e.count, 2, 'a mesma Combinação soma +1 mesmo com Mestre');
      e = C.comboHit(e, 'circular', { round: 2, mestre: true });
      assert.equal(e.count, 4, 'Combinação diferente soma +2');
      assert.equal(C.comboCount(e, 3), 4);
      assert.equal(C.comboCount(e, 4), 0, 'uma rodada inteira sem acerto zera');
      assert.isTrue(C.comboDecide('estomago', { unarmed: false }).disable);
      assert.isTrue(C.comboDecide('estomago', { used: true }).disable);
      const until = C.untilNextTurnEnd({ combat: 'c', round: 2, turn: 1 });
      assert.isFalse(C.expired(until, { combat: 'c', round: 3, turn: 1 }));
      assert.isTrue(C.expired(until, { combat: 'c', round: 3, turn: 2 }));
      assert.isTrue(C.expired(until, { combat: 'c', round: 4, turn: 0 }));
    });

    it('acerto soma a contagem contra o alvo e deixa o oponente enjoado', async () => {
      const t = { id: tokX.id, uuid: tokX.uuid, name: 'Saco', defesa: 10 };
      const lines = await X.afterCombo(lutador, fakeAttack(desarmado, 'Combinação: Boca do Estômago', 30), { targets: [t] });
      assert.match(lines[0][1], /contagem 2/, 'primeiro acerto com Mestre das Combinações: +2');
      assert.equal(X.countAgainst(lutador, tokX.id), 2);
      await waitFor(() => alvo.statuses.has('enjoado'), { what: 'enjoado no alvo' });
      const miss = await X.afterCombo(lutador, fakeAttack(desarmado, 'Combinação: Chute Circular', 1), { targets: [t] });
      assert.match(miss[0][1], /errou/);
      assert.equal(X.countAgainst(lutador, tokX.id), 2, 'errar não muda a contagem');
    });

    it('janela: Combinação bloqueada na arma e liberada no ataque desarmado', async () => {
      const effect = lutador.effects.find(e => e.name === 'Combinação: Boca do Estômago');
      assert.ok(effect, 'o efeito passou para a ficha');
      const onSword = await dialogField(espada, effect);
      assert.isTrue(onSword.found && onSword.disabled, 'espada não');
      const unarmed = await dialogField(desarmado, effect);
      assert.isTrue(unarmed.found && !unarmed.disabled, 'desarmado sim');
    });
  });
  describe('Baluarte', function () {
    this.timeout(30000);
    let B, BR, cavaleiro, perto, longe, inimigo, scene, tokC;
    const fakeUse = (item, used = []) => ({
      content: `<div data-item-id="${item.id}"></div>`,
      flags: { tormenta20: {
        onUseEffects: used.map(d => ({ description: d, cost: 2, qty: 1 })),
        effects: [[{ name: 'Baluarte', type: 'base', img: 'icons/svg/shield.svg', disabled: false, duration: { rounds: 1 },
          changes: [{ key: 'system.attributes.defesa.bonus', mode: 2, value: 4, priority: null }, { key: 'system.modificadores.pericias.resistencia', mode: 2, value: 4, priority: null }],
          flags: { tormenta20: { onuse: false } } }]]
      } }
    });

    before(async () => {
      BR = await tk('poderes/baluarte-rules.js');
      B = await tk('poderes/baluarte.js');
      cavaleiro = await makeActor('Cavaleiro', { items: [classData('Cavaleiro', 7), itemData('Baluarte', { type: 'poder' })] });
      perto = await makeActor('Aliado adjacente');
      longe = await makeActor('Aliado a 6 m');
      inimigo = await makeActor('Inimigo adjacente');
      scene = await Scene.create({ name: '[Teste] Baluarte', width: 2000, height: 1000, grid: { size: 100, distance: 1.5 } });
      [tokC] = await createTokens(scene, [
        { name: 'Cavaleiro', actorId: cavaleiro.id, actorLink: true, x: 0, y: 0, disposition: 1 },
        { name: 'Perto', actorId: perto.id, actorLink: true, x: 100, y: 100, disposition: 1 },
        { name: 'Longe', actorId: longe.id, actorLink: true, x: 400, y: 0, disposition: 1 },
        { name: 'Inimigo', actorId: inimigo.id, actorLink: true, x: 0, y: 100, disposition: -1 }
      ]);
    });
    after(async () => { await scene?.delete(); await cleanup(); });

    it('regras: aumentos a cada quatro níveis e aliados no 7º e no 15º', () => {
      assert.equal(BR.maxAumentos(4), 0);
      assert.equal(BR.maxAumentos(5), 1);
      assert.equal(BR.maxAumentos(17), 4);
      assert.isTrue(BR.baluarteDecide('adjacentes', 6).disable);
      assert.isNull(BR.baluarteDecide('adjacentes', 7));
      assert.isTrue(BR.baluarteDecide('curto', 14).disable);
      assert.equal(BR.baluarteKind('afeta aliados em alcance curto'), 'curto');
      assert.equal(BR.allyReach(['adjacentes', 'curto']), 'curto');
      const until = BR.untilNextTurnStart({ combat: 'c', round: 2, turn: 1 });
      assert.isFalse(BR.startedNextTurn(until, { combat: 'c', round: 3, turn: 0 }));
      assert.isTrue(BR.startedNextTurn(until, { combat: 'c', round: 3, turn: 1 }));
      assert.equal(B.baluarteLevel(cavaleiro), 7);
    });

    it('Obrigações & Restrições: zera os PM, prende a recuperação e a segunda pede penitência (JdA p. 96)', async () => {
      const D = await tk('devocao/devocao-rules.js');
      const A = await tk('devocao/devocao-actions.js');
      assert.equal(D.kallyOffering(3, 4), 80);
      assert.equal(D.kallyOffering(3, 4, { half: true }), 200);
      assert.isTrue(D.sceneOmen('Aharadak').hits(3));
      assert.isFalse(D.sceneOmen('Nimb').hits(3));
      const god = cavaleiro.system.detalhes.divindade ?? '';
      await cavaleiro.update({ 'system.detalhes.divindade': 'Khalmyr', 'system.attributes.pm.value': 3 });
      try {
        assert.equal((await A.violate(cavaleiro, { ask: false })).ate, 'dia');
        await cavaleiro.update({ 'system.attributes.pm.value': 2 });
        assert.equal(Number(cavaleiro.system.attributes.pm.value), 0, 'PM presos');
        assert.equal((await A.violate(cavaleiro, { ask: false })).ate, 'penitencia');
        await A.releasePm(cavaleiro);
        await cavaleiro.update({ 'system.attributes.pm.value': 2 });
        assert.equal(Number(cavaleiro.system.attributes.pm.value), 2);
      } finally { await cavaleiro.update({ 'system.detalhes.divindade': god, 'flags.t20-toolkit.-=aventura': null }); }
    });

    it('sem a opção de aliados: só o cavaleiro recebe', async () => {
      const item = cavaleiro.items.find(i => i.type === 'poder');
      await B.afterBaluarte(cavaleiro, fakeUse(item), { token: tokC });
      assert.ok(cavaleiro.effects.find(e => e.name === 'Baluarte' && e.flags?.['t20-toolkit']?.baluarte));
      assert.notOk(perto.effects.find(e => e.flags?.['t20-toolkit']?.baluarte));
    });

    it('aliados adjacentes: só o aliado encostado, não o inimigo nem o de longe', async () => {
      const item = cavaleiro.items.find(i => i.type === 'poder');
      const lines = await B.afterBaluarte(cavaleiro, fakeUse(item, ['afeta aliados adjacentes']), { token: tokC });
      assert.match(lines.at(-1)[1], /Perto/);
      const e = perto.effects.find(x => x.flags?.['t20-toolkit']?.baluarte);
      assert.ok(e, 'aliado adjacente recebe');
      assert.equal(String(e.changes.find(c => c.key === 'system.attributes.defesa.bonus').value), '4');
      assert.notOk(longe.effects.find(x => x.flags?.['t20-toolkit']?.baluarte), 'o de longe não');
      assert.notOk(inimigo.effects.find(x => x.flags?.['t20-toolkit']?.baluarte), 'inimigo não');
      assert.lengthOf(cavaleiro.effects.filter(x => x.flags?.['t20-toolkit']?.baluarte), 1, 'o novo substitui o anterior');
    });

    it('alcance curto: o aliado a 6 m também recebe', async () => {
      const item = cavaleiro.items.find(i => i.type === 'poder');
      await B.afterBaluarte(cavaleiro, fakeUse(item, ['afeta aliados em alcance curto']), { token: tokC });
      assert.ok(longe.effects.find(x => x.flags?.['t20-toolkit']?.baluarte));
      assert.lengthOf(perto.effects.filter(x => x.flags?.['t20-toolkit']?.baluarte), 1);
    });
  });
}
