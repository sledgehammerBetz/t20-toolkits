/**
 * Camada de eventos (Fase 0): leitura das rolagens, portão de uso de item, usos por cena/dia, fim de cena
 * (Toolkit e botão do sistema), virada do dia, descanso e turnos do combate.
 * Personagem: Aventureira com Reflexos e um poder sem rolagem; NPC na cena com um efeito "até o fim da cena".
 */
import { makeActor, cleanup, tk, waitFor, wait } from '../helpers.js';

const MODULE_ID = 't20-toolkit';

/** Espera o próximo `t20Toolkit.<nome>` que passe no filtro. */
function nextEvent(name, test = () => true, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const id = Hooks.on(`t20Toolkit.${name}`, payload => {
      if (!test(payload)) return;
      Hooks.off(`t20Toolkit.${name}`, id);
      clearTimeout(timer);
      resolve(payload);
    });
    const timer = setTimeout(() => { Hooks.off(`t20Toolkit.${name}`, id); reject(new Error(`t20Toolkit.${name} não chegou`)); }, timeout);
  });
}

/** Junta os eventos de um nome enquanto `fn` roda (mais uma folga para os ganchos chegarem). */
async function collect(names, fn, settle = 400) {
  const got = [];
  const ids = names.map(n => [n, Hooks.on(`t20Toolkit.${n}`, p => got.push(p))]);
  try { await fn(); await wait(settle); }
  finally { for (const [n, id] of ids) Hooks.off(`t20Toolkit.${n}`, id); }
  return got;
}

export function eventosBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Camada de eventos', function () {
    this.timeout(40000);
    let R, ev, ana, npc, tokens = [];
    // A cena vista (o canvas pode estar desligado; os documentos da cena bastam).
    const scene = () => canvas?.scene ?? game.scenes.viewed ?? null;
    // O token do NPC pelo ator: a ordem que createEmbeddedDocuments devolve não é garantida.
    const npcToken = () => scene()?.tokens.find(t => t.actorId === npc.id) ?? null;

    before(async () => {
      R = await tk('core/events-rules.js');
      ev = await tk('core/events.js');
      ana = await makeActor('Aventureira');
      await ana.createEmbeddedDocuments('Item', [{ name: 'Poder de Teste', type: 'poder', system: {} }]);
      npc = await Actor.create({ name: '[Teste] Capanga', type: 'npc', folder: ana.folder?.id });
      if (scene()) {
        const docs = await Promise.all([ana, npc].map(a => a.getTokenDocument({ x: 100, y: 100 })));
        tokens = await scene().createEmbeddedDocuments('Token', docs.map(d => d.toObject()));
      }
    });
    after(async () => {
      // Sem canvas (aba em segundo plano) o Foundry apaga o token e depois tropeça na área de transferência do canvas.
      try { if (tokens.length && scene()) await scene().deleteEmbeddedDocuments('Token', tokens.map(t => t.id).filter(id => scene().tokens.has(id))); }
      catch (error) { if (canvas?.ready) throw error; }
      await cleanup();
    });

    it('classifica ataque, crítico, dano, magia e resistência (regras puras)', () => {
      const d20 = (v, o = {}) => ({ faces: 20, options: o, results: [{ result: v, active: true }] });
      const atk = R.classifyMessage({ t20: { itemData: {} }, itemType: 'arma', rolls: [{ options: { type: 'attack' }, total: 25, dice: [d20(19, { critical: 19 })] }, { options: { type: 'damage' }, total: 8, dice: [] }] });
      assert.deepEqual(atk.kinds, ['ataque', 'dano', 'item']);
      assert.isTrue(atk.attack.critical);
      assert.strictEqual(atk.damage.total, 8);
      assert.strictEqual(R.classifyMessage({ t20: { itemData: {} }, itemType: 'magia' }).kind, 'magia');
      assert.strictEqual(R.classifyMessage({ t20: { rollTotal: 9 }, tk: { roll: { kind: 'pericia', key: 'vont' } }, rolls: [{ total: 9 }] }).kind, 'resistencia');
      assert.isNull(R.classifyMessage({}));
      assert.isFalse(R.turnTransition({ round: 2, turn: 0, combatantId: 'a' }, { round: 1, turn: 1, combatantId: 'b' }).forward);
      assert.strictEqual(R.daysCrossed(86399, 86400), 1);
    });

    it('teste de Reflexos chega como resistência, com a chave e os alvos gravados na mensagem', async () => {
      if (npcToken()) canvas?.tokens?.get(npcToken().id)?.setTarget(true, { releaseOthers: true });
      // Pula a janela de aprimoramentos: com UsageConfig "default" o Shift pula; nos outros modos, sem Shift.
      const shiftKey = game.settings.get('tormenta20', 'UsageConfig') === 'default';
      const got = nextEvent('roll', p => p.actor?.id === ana.id);
      await ana.rollPericia('refl', { event: { shiftKey } });
      const p = await got;
      assert.strictEqual(p.kind, 'resistencia');
      assert.strictEqual(p.key, 'refl');
      assert.isTrue(p.writer);
      assert.isNumber(p.total);
      assert.deepEqual(p.message.flags[MODULE_ID].roll, { kind: 'pericia', key: 'refl' });
      if (canvas?.ready && npcToken()) assert.deepEqual(p.targets, [npcToken().uuid]);
      assert.strictEqual(ev.readMessage(p.message), ev.readMessage(p.message), 'lido uma vez e guardado');
      const viaApi = await game.t20Toolkit.eventos.ler(p.message);
      assert.strictEqual(viaApi.key, 'refl');
      if (npcToken()) canvas?.tokens?.get(npcToken().id)?.setTarget(false);
    });

    it('preUseItem cancela o uso antes da janela; sem cancelar, o cartão do poder vira evento', async () => {
      const item = ana.items.getName('Poder de Teste');
      const before = game.messages.size;
      const id = Hooks.on('t20Toolkit.preUseItem', i => (i.id === item.id ? false : undefined));
      try { assert.isUndefined(await item.roll({ configureDialog: false })); }
      finally { Hooks.off('t20Toolkit.preUseItem', id); }
      assert.strictEqual(game.messages.size, before, 'nenhuma mensagem');
      ev.registerUseGate('teste-eventos', async i => i.id !== item.id);
      try { assert.isUndefined(await item.roll({ configureDialog: false })); }
      finally { ev.registerUseGate('teste-eventos', () => true); }
      const got = nextEvent('roll', p => p.item?.id === item.id);
      await item.roll({ configureDialog: false });
      const p = await got;
      assert.strictEqual(p.kind, 'poder');
    });

    it('usos por cena: o segundo é recusado e o fim da cena (Toolkit) zera; NPC perde o efeito de cena', async function () {
      if (!scene()) this.skip();
      const r1 = await game.t20Toolkit.usos.usar(ana, 'teste', { per: 'cena', max: 1 });
      const r2 = await game.t20Toolkit.usos.usar(ana, 'teste', { per: 'cena', max: 1 });
      assert.isTrue(r1.ok);
      assert.isFalse(r2.ok);
      const tokenActor = npcToken().actor;
      await tokenActor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Fúria de Teste', flags: { tormenta20: { durationScene: true } } }]);
      const cena = ev.clock().cena;
      const got = nextEvent('sceneEnd');
      await game.t20Toolkit.eventos.encerrarCena();
      const p = await got;
      assert.strictEqual(p.source, 'toolkit');
      assert.strictEqual(p.scene, cena);
      await waitFor(() => ev.clock().cena === cena + 1, { what: 'o relógio da cena avançar' });
      assert.isFalse(npcToken().actor.effects.some(e => e.name === 'Fúria de Teste'));
      assert.strictEqual(await game.t20Toolkit.usos.restam(ana, 'teste', { per: 'cena', max: 1 }), 1);
    });

    it('botão "Terminar Cena" do sistema: o Toolkit reconhece o cartão e limpa os NPCs', async function () {
      if (!scene()) this.skip();
      const tokenActor = npcToken().actor;
      await tokenActor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Fúria de Teste', flags: { tormenta20: { durationScene: true } } }]);
      const got = nextEvent('sceneEnd');
      // O mesmo cartão que apps/time-segment.mjs posta.
      await ChatMessage.create({ content: `<div class='tormenta20 chat-card item-card'><header class='card-header flexrow'><h3 class="item-name"><i class="fa-solid fa-clapperboard" style=""></i> Cena Finalizada</h3></header><div class='card-content'>A cena atual foi terminada pelo mestre.</div></div>` });
      const p = await got;
      assert.strictEqual(p.source, 'sistema');
      // Relê o ator do token: o ator sintético pode ser refeito quando o delta do token muda.
      await waitFor(() => !npcToken().actor.effects.some(e => e.name === 'Fúria de Teste'), { what: 'o efeito do NPC sair' });
    });

    it('passar um dia dispara dayPass; voltar o relógio não', async () => {
      const got = nextEvent('dayPass');
      await game.t20Toolkit.eventos.passarDias(1);
      const p = await got;
      assert.strictEqual(p.days, 1);
      const back = await collect(['dayPass'], () => game.time.advance(-86400));
      assert.lengthOf(back, 0);
    });

    it('descanso do sistema dispara rest com a condição', async () => {
      const got = nextEvent('rest', p => p.actor?.id === ana.id);
      await ana.descanso(2, 0, 0, false, false, false);
      const p = await got;
      assert.strictEqual(p.condicao, 'confortavel');
      assert.isTrue(p.writer);
    });

    it('turnos: início, fim, rodada nova; voltar um turno não dispara; apagar o combate dispara combatEnd', async function () {
      if (!scene()) this.skip();
      const combat = await Combat.create({ scene: scene().id, active: true });
      try {
        await combat.createEmbeddedDocuments('Combatant', tokens.map((t, i) => ({ tokenId: t.id, sceneId: scene().id, actorId: t.actorId, initiative: 20 - i })));
        const start = await collect(['turnStart', 'turnEnd', 'roundStart'], () => combat.startCombat());
        assert.deepEqual(start.map(p => p.event), ['roundStart', 'turnStart']);
        assert.isTrue(start[1].writer);
        const next = await collect(['turnStart', 'turnEnd', 'roundStart'], () => combat.nextTurn());
        assert.deepEqual(next.map(p => p.event), ['turnEnd', 'turnStart']);
        assert.notStrictEqual(next[0].combatant.id, next[1].combatant.id);
        const round = await collect(['turnStart', 'turnEnd', 'roundStart'], () => combat.nextRound());
        assert.deepEqual(round.map(p => p.event), ['turnEnd', 'roundStart', 'turnStart']);
        assert.strictEqual(round[1].round, 2);
        assert.strictEqual(ev.clock().rodada, 2);
        const back = await collect(['turnStart', 'turnEnd', 'roundStart'], () => combat.previousTurn());
        assert.lengthOf(back, 0);
      } finally {
        const end = await collect(['combatEnd'], () => combat.delete());
        assert.lengthOf(end, 1);
      }
    });

    it('API lista os ganchos e o registro guarda os últimos eventos', async () => {
      const lista = await game.t20Toolkit.eventos.lista();
      assert.includeMembers(lista.map(l => l.gancho), ['t20Toolkit.roll', 't20Toolkit.turnStart', 't20Toolkit.sceneEnd', 't20Toolkit.dayPass', 't20Toolkit.preUseItem']);
      assert.isAbove((await game.t20Toolkit.eventos.registro()).length, 0);
    });
  });
}
