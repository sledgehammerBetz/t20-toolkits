/**
 * Golpe Pessoal (Guerreiro, JdA p. 65–66; novos efeitos em Heróis de Arton p. 68).
 * Personagem: Guerreiro 5 com For 3, Golpe Pessoal e Espada Longa.
 * Confere o custo, o efeito de uso na janela de ataque do sistema (dano, margem, 2d20, PM gastos),
 * Sacrifício, o bloqueio do Perto da Morte, o limite de PM por rodada, Distante, Amplo e Atordoante.
 */
import { tk, makeActor, classData, itemData, cleanup, openApp, waitFor, wait } from '../helpers.js';

/** Abre a janela de ataque do sistema, marca o golpe e clica em usar. Devolve a mensagem do sistema. */
async function attackWith(actor, weapon, effect, { use = true } = {}) {
  let seen = null;
  const hook = Hooks.on('renderAbilityUseDialog', (app, html) => {
    // O sistema rola uma cópia da arma sem id: reconhece pelo nome e pela ficha.
    if (app.item?.name !== weapon.name || app.item?.actor !== actor) return;
    const root = html?.[0] ?? html;
    const input = root.querySelector(`input[name="aprs.${effect.id}.aplica"]`);
    seen = { found: !!input, disabled: !!input?.disabled };
    if (input && !input.disabled && use) input.checked = true;
    setTimeout(() => {
      if (use && !input?.disabled) root.closest('.app, .application')?.querySelector('[data-button="use"]')?.click();
      else app.close();
    }, 50);
  });
  const before = new Set(game.messages.keys());
  const attack = () => game.messages.contents.find(m => !before.has(m.id) && m.rolls?.length);
  try { await weapon.roll(); }
  finally { Hooks.off('renderAbilityUseDialog', hook); }
  // Depois do ataque vêm o cartão do golpe e os de dano da Mesa: a mensagem do sistema é a que tem rolagens.
  if (use && !seen?.disabled) await waitFor(attack, { what: 'a mensagem do ataque' });
  return { seen, message: attack() };
}

export function golpeBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Golpe Pessoal', function () {
    this.timeout(30000);
    let R, A, guerreiro, golpe, espada, autoMana;

    before(async () => {
      R = await tk('golpe/golpe-rules.js');
      A = await tk('golpe/golpe-actions.js');
      // Sem "gastar PM automaticamente" o sistema só mostra o custo no chat.
      autoMana = game.settings.get('tormenta20', 'automaticManaSpend');
      await game.settings.set('tormenta20', 'automaticManaSpend', true);
      guerreiro = await makeActor('Guerreiro', {
        attrs: { for: 3 },
        items: [classData('Guerreiro', 5), itemData('Golpe Pessoal', { type: 'poder' }), itemData('Espada Longa', { type: 'arma' })]
      });
      await guerreiro.update({ 'system.attributes.pm.value': guerreiro.system.attributes.pm.max, 'system.attributes.pv.value': guerreiro.system.attributes.pv.max });
      golpe = guerreiro.items.find(i => i.type === 'poder' && i.name === 'Golpe Pessoal');
      espada = guerreiro.items.find(i => i.type === 'arma');
    });
    after(async () => {
      await game.settings.set('tormenta20', 'automaticManaSpend', autoMana);
      await cleanup();
    });

    it('custo: soma dos efeitos, Letal duas vezes, Conjurador com a magia e mínimo 1 PM', () => {
      const b = { name: 'X', picks: { brutal: 1, elemental: 2, letal: 2, preciso: 1, sacrificio: 1, conjurador: 1 }, elements: ['fogo', 'frio'], spell: { name: 'Raio', circle: 2 } };
      assert.equal(R.golpeCost(b).total, 1 + 4 + 4 + 1 - 2 + (3 + 1));
      assert.equal(R.golpeCost({ picks: { lento: 1 } }).total, 1);
      assert.equal(R.golpeCost({ picks: { brutal: 1, amplo: 1 }, tomo: true }).total, 2);
      assert.include(R.golpeChanges(b).map(c => c.value), '-5');
    });

    it('não salva sem arma, e Ricocheteante só com arma de arremesso', async () => {
      const problems = R.golpeProblems({ name: 'X', picks: { brutal: 1 } }, { weapons: A.sheetWeapons(guerreiro) });
      assert.isNotEmpty(problems);
      const rico = R.golpeProblems({ name: 'X', picks: { ricocheteante: 1 }, weapons: [espada.name] }, { weapons: A.sheetWeapons(guerreiro) });
      assert.include(rico.join(' '), 'arremesso');
    });

    it('salvar cria o efeito de uso só para a arma escolhida, com o custo', async () => {
      await A.saveGolpe(guerreiro, golpe, { name: 'Lâmina do Trovão', weapons: [espada.name], picks: { brutal: 1, elemental: 1, letal: 1, preciso: 1, sacrificio: 1 }, elements: ['eletricidade'] });
      const [fx] = A.golpeEffects(guerreiro, golpe.id);
      assert.ok(fx, 'efeito no personagem');
      assert.equal(fx.name, 'Golpe Pessoal: Lâmina do Trovão');
      assert.include(fx.flags.tormenta20, { onuse: true, attack: true, custo: '4', items: espada.name });
      assert.isTrue(fx.disabled);
    });

    it('janela de ataque: o golpe aparece, gasta os PM, soma o dano, rola 2d20 e tira 10 PV', async () => {
      const [fx] = A.golpeEffects(guerreiro, golpe.id);
      const pm = guerreiro.system.attributes.pm.value;
      const pv = guerreiro.system.attributes.pv.value;
      const { seen, message } = await attackWith(guerreiro, espada, fx);
      assert.isTrue(seen?.found, 'golpe na janela de ataque');
      const formulas = (message.rolls ?? []).map(r => r.formula).join(' | ');
      assert.include(formulas, '2d20kh');
      assert.include(formulas, '2d6');
      await waitFor(() => guerreiro.system.attributes.pm.value === pm - 4, { what: 'gastar 4 PM' });
      await waitFor(() => guerreiro.system.attributes.pv.value === pv - 10, { what: 'Sacrifício tirar 10 PV' });
    });

    it('Perto da Morte: bloqueado com mais de um quarto dos PV', async () => {
      await A.saveGolpe(guerreiro, golpe, { name: 'Último Suspiro', weapons: [espada.name], picks: { brutal: 1, perto: 1 } });
      assert.deepEqual(A.readBuild(golpe).picks, { brutal: 1, perto: 1 }, 'os efeitos tirados na edição saem do golpe gravado');
      await guerreiro.update({ 'system.attributes.pv.value': guerreiro.system.attributes.pv.max });
      const [fx] = A.golpeEffects(guerreiro, golpe.id);
      assert.include(A.blockReason(guerreiro, fx), 'Perto da Morte');
      const { seen } = await attackWith(guerreiro, espada, fx, { use: false });
      assert.isTrue(seen?.disabled, 'caixa desligada na janela de ataque');
      await guerreiro.update({ 'system.attributes.pv.value': 1 });
      assert.equal(A.blockReason(guerreiro, fx), '');
    });

    it('limite de PM por rodada: o nível', () => {
      assert.include(R.roundLimitBlock({ spent: 4, cost: 2, limit: 5 }), 'Limite');
      assert.equal(R.roundLimitBlock({ spent: 3, cost: 2, limit: 5 }), '');
    });

    it('apagar o poder apaga o efeito de uso', async () => {
      const extra = (await guerreiro.createEmbeddedDocuments('Item', [await itemData('Golpe Pessoal', { type: 'poder' })]))[0];
      await A.saveGolpe(guerreiro, extra, { name: 'Segundo', picks: { qualquer: 1, brutal: 1 } });
      assert.lengthOf(A.golpeEffects(guerreiro, extra.id), 1);
      await extra.delete();
      await waitFor(() => !A.golpeEffects(guerreiro, extra.id).length, { what: 'o efeito sumir' });
    });

    it('regras: Distante, Amplo, CD do Atordoante e duração por turno', async () => {
      assert.deepEqual(R.distanteRange(''), { from: 'corpo a corpo', to: 'curto (9 m)' });
      assert.equal(R.distanteRange('medium').to, 'longo (90 m)');
      assert.equal(R.distanteRange('long').to, 'longo (90 m)');
      const h = R.amploHits(17, [{ name: 'A', defesa: 15 }, { name: 'B', defesa: 18 }, { name: 'C' }]);
      assert.deepEqual([h.hit.map(c => c.name), h.miss.map(c => c.name), h.unknown.map(c => c.name)], [['A'], ['B'], ['C']]);
      assert.equal(R.atordoanteCD({ cd: 12, forca: 3 }), 15);
      const E = await tk('core/expiry.js');
      const start = E.untilNext({ combat: 'c', round: 2, turn: 1 }, 'start');
      const end = E.untilNext({ combat: 'c', round: 2, turn: 1 }, 'end');
      assert.isTrue(E.isExpired(start, { combat: 'c', round: 3, turn: 1 }));
      assert.isFalse(E.isExpired(end, { combat: 'c', round: 3, turn: 1 }));
      assert.isTrue(E.isExpired(end, { combat: 'c', round: 3, turn: 2 }));
      assert.isTrue(E.isExpired(end, { combat: 'outro', round: 1, turn: 0 }));
    });

    it('Atordoante: falhou fica atordoado, e só uma vez por cena', async () => {
      const alvo = await makeActor('Alvo do golpe');
      const scene = await Scene.create({ name: '[Teste] Atordoante', width: 1000, height: 1000, grid: { size: 100, distance: 1.5 } });
      try {
        const [tok] = await scene.createEmbeddedDocuments('Token', [{ name: 'Alvo', actorId: alvo.id, actorLink: true, x: 0, y: 0 }]);
        const r = await A.resolveAtordoante(tok.uuid, guerreiro.uuid, 99);
        assert.isFalse(r.passed);
        await waitFor(() => alvo.statuses.has('atordoado'), { what: 'atordoado' });
        assert.ok(alvo.getFlag('t20-toolkit', 'atordoadoCena'), 'marcado na cena');
      } finally { await scene.delete(); }
    });

    it('a janela abre e mostra os efeitos', async () => {
      const { openGolpe } = await tk('golpe/golpe-app.js');
      const app = await openApp(() => openGolpe({ actor: guerreiro }));
      await wait(100);
      assert.ok(app.element.querySelector('.t20tk-golpe-tile'));
      app.element.querySelector('[data-action="showAll"]').click();
      await waitFor(() => app.element.textContent.includes('Sifão'), { what: 'todos os efeitos' });
      await app.close();
    });
  });
}
