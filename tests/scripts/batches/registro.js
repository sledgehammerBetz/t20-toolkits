/**
 * Poderes: usos limitados e registro declarativo (Fase 3). Limite lido do texto ("uma vez por cena"), contado quando o
 * cartão do poder chega, corrigido no painel, trocado pela flag do item; registro com Sede Sanguinária (crítico em
 * fúria), condição que falta, entrada nova do mestre, janela do Primeiro Sangue; cartão do sistema carimbado pelo
 * Toolkit continua sendo lido pelas automações de poderes.
 * Personagem: Bárbaro 3 com Sede Sanguinária e um poder "uma vez por cena".
 */
import { makeActor, classData, addItems, cleanup, tk, waitFor } from '../helpers.js';

const MODULE_ID = 't20-toolkit';
const simplePower = (name, description = '') => ({ name, type: 'poder', system: { tipo: 'geral', description: { value: description } } });

export function registroBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Poderes: usos e registro', function () {
    this.timeout(30000);
    let R, G, T, barbaro, limitado, saved = {};
    const pv = a => Number(a.system.attributes.pv.value);

    before(async () => {
      R = await tk('poderes/registro-rules.js');
      G = await tk('poderes/registro.js');
      T = await tk('core/t20.js');
      saved[G.SETTING_USES] = game.settings.get(MODULE_ID, G.SETTING_USES);
      await game.settings.set(MODULE_ID, G.SETTING_USES, 'contar');
      barbaro = await makeActor('Bárbaro da Fase 3', { attrs: { for: 3, con: 2 }, items: [classData('Bárbaro', 3)] });
      await addItems(barbaro, [
        simplePower('Grito de Teste', '<p>Uma vez por cena, você pode soltar um grito.</p>'),
        simplePower('Sede Sanguinária'),
        simplePower('Primeiro Sangue')
      ]);
      // A ordem devolvida nem sempre é a pedida: procura pelo nome.
      limitado = barbaro.items.getName('Grito de Teste');
    });
    after(async () => {
      for (const [k, v] of Object.entries(saved)) await game.settings.set(MODULE_ID, k, v);
      await G.unregisterEntry('teste-nota').catch(() => null);
      await cleanup();
    });

    it('limite lido do texto e entradas do registro (regras puras)', () => {
      assert.deepEqual(R.parseUseLimit('Duas vezes por dia, você pode...'), { max: 2, per: 'dia' });
      assert.deepEqual(R.parseUseLimit('Uma vez por rodada'), { max: 1, per: 'rodada' });
      assert.isNull(R.parseUseLimit('uma vez por aventura'));
      // Limite de cada alvo não é limite do poder.
      assert.isNull(R.parseUseLimit('Se ele falhar, fica atordoado por uma rodada (apenas uma vez por cena).'));
      assert.isNull(R.parseUseLimit('Você só pode usar este poder uma vez por dia numa mesma criatura.'));
      assert.isNull(R.parseUseLimit('Uma mesma criatura só pode receber os benefícios da mesma missa uma vez por dia.'));
      assert.isNull(R.parseUseLimit('Uma vez por rodada por aliado, você pode gastar 3 PM.'));
      assert.deepEqual(R.parseUseLimit('O alvo fica atordoado (apenas uma vez por cena). Você só pode usar este poder uma vez por rodada.'), { max: 1, per: 'rodada' });
      assert.lengthOf(R.firing(R.BUILTIN, { trigger: 'critico', powers: ['Sede Sanguinária'], ctx: { inFury: true } }), 1);
      assert.lengthOf(R.firing(R.BUILTIN, { trigger: 'critico', powers: ['Sede Sanguinária'], ctx: { inFury: false } }), 0);
      assert.throws(() => R.normalizeEntry({ id: 'x', poder: 'X', gatilho: 'nunca', efeito: { tipo: 'nota' } }));
    });

    it('uso "uma vez por cena": o cartão do poder conta; corrigir libera; a flag do item troca o limite', async () => {
      const state = G.useState(barbaro, limitado);
      assert.include(state, { max: 1, per: 'cena', used: 0, left: 1 });
      const message = await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: barbaro }),
        content: `<div class="tormenta20 chat-card item-card" data-actor-id="${barbaro.id}" data-item-id="${limitado.id}">${limitado.name}</div>`,
        flags: { tormenta20: { itemData: limitado.system.toObject() } }
      });
      await waitFor(() => G.useState(barbaro, limitado).used === 1, { what: 'o uso contado' });
      await waitFor(() => game.messages.get(message.id).flags[MODULE_ID]?.usoPoder?.used === 1, { what: 'o uso anotado no cartão' });
      assert.strictEqual(G.useState(barbaro, limitado).left, 0);
      await G.setUsed(barbaro, limitado, 0);
      assert.strictEqual(G.useState(barbaro, limitado).left, 1);
      await G.setLimit(limitado, { max: 2, per: 'dia' });
      assert.include(G.useState(barbaro, barbaro.items.get(limitado.id)), { max: 2, per: 'dia', source: 'ficha' });
      await G.setLimit(barbaro.items.get(limitado.id), false);
      assert.isNull(G.limitOf(barbaro.items.get(limitado.id)));
    });

    it('Sede Sanguinária pelo registro: crítico em fúria recupera 10 PV e 2 PM; fora da fúria, nada', async () => {
      await barbaro.update({ 'system.attributes.pv.value': 1, 'system.attributes.pm.value': 0 });
      assert.lengthOf(await G.fireTrigger('critico', barbaro, { post: false }), 0, 'sem fúria');
      assert.strictEqual(pv(barbaro), 1);
      await barbaro.createEmbeddedDocuments('ActiveEffect', [{ name: 'Fúria', changes: [], flags: { tormenta20: { onuse: false } } }]);
      const lines = await G.fireTrigger('critico', barbaro, { post: false });
      assert.lengthOf(lines, 1);
      assert.strictEqual(pv(barbaro), Math.min(11, Number(barbaro.system.attributes.pv.max)));
    });

    it('entrada nova do registro dispara no gatilho; a janela do Primeiro Sangue vem do registro', async () => {
      await G.registerEntry({ id: 'teste-nota', poder: 'Grito de Teste', gatilho: 'inicioTurno', efeito: { tipo: 'nota', texto: 'lembrete' } });
      const lines = await G.fireTrigger('inicioTurno', barbaro, { post: false });
      assert.deepEqual(lines, [['Grito de Teste', 'lembrete']]);
      await G.unregisterEntry('teste-nota');
      assert.lengthOf(await G.fireTrigger('inicioTurno', barbaro, { post: false }), 0);
      const win = R.windowEntries(G.registryEntries(), barbaro.items.filter(i => i.type === 'poder').map(i => i.name));
      assert.isTrue(win.some(e => e.id === 'primeiro-sangue'));
      assert.isFalse(R.conditionsHold(win[0], { round: 2 }).ok);
    });

    it('cartão do sistema com carimbo do Toolkit não conta como cartão do Toolkit', () => {
      assert.isFalse(T.isToolkitMessage({ flags: { tormenta20: { itemData: {} }, [MODULE_ID]: { targets: ['x'], ataque: {} } } }));
      assert.isFalse(T.isToolkitMessage({ flags: { tormenta20: { rollTotal: 12 }, [MODULE_ID]: { roll: { kind: 'pericia' } } } }));
      assert.isTrue(T.isToolkitMessage({ flags: { [MODULE_ID]: { saveRequest: {} } } }));
      assert.isFalse(T.isToolkitMessage({ flags: {} }));
    });
  });
}
