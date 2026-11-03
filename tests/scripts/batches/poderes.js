/**
 * Automações de poderes (Marca da Presa, Inimigo de, Ataque Furtivo, Sangue dos Inimigos,
 * Estudar o Adversário, Primeiro Sangue).
 * Personagem: Bárbaro 3 com Sangue dos Inimigos, Marca da Presa e Espada Longa; os poderes de Heróis de Arton
 * entram como poderes simples com o mesmo nome (o suplemento pode não estar no mundo de teste).
 * Os alvos são passados direto às funções (o teste não depende de tokens no mapa).
 */
import { tk, makeActor, classData, itemData, addItems, cleanup, waitFor, wait } from '../helpers.js';

const simplePower = name => ({ name, type: 'poder', system: { tipo: 'geral' } });

/** Abre a janela de ataque do sistema, lê o campo do efeito e fecha sem atacar. */
async function dialogField(weapon, effect) {
  let seen = null;
  const hook = Hooks.on('renderAbilityUseDialog', (app, html) => {
    if (app.item?.id !== weapon.id) return;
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

    it('Primeiro Sangue: o Toolkit põe o efeito de uso e tira junto com o poder', async () => {
      const [power] = await addItems(barbaro, [simplePower('Primeiro Sangue')]);
      const effect = await waitFor(() => barbaro.effects.find(e => e.flags?.['t20-toolkit']?.poder === 'primeiro'), { what: 'o efeito do Primeiro Sangue' });
      assert.isTrue(effect.flags.tormenta20.attack);
      assert.deepEqual(effect.changes.map(c => c.key), ['ataque', 'passos']);
      assert.isTrue(R.decide('primeiro', { round: 2 }).disable);
      await power.delete();
      await waitFor(() => !barbaro.effects.some(e => e.flags?.['t20-toolkit']?.poder === 'primeiro'), { what: 'o efeito sair' });
      await wait(50);
    });
  });
}
