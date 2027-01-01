/**
 * Bases (Heróis de Arton, p. 244–251): Tabela 3-6 contra os valores do sistema, pré-requisitos e limite de cômodos,
 * segurança (tipo, guarita, casa da guarda, quarto do capitão, gárgula, máximo 20), invasores, mobílias por cômodo,
 * suíte só para quem dorme nela e o efeito "Estruturas" na ficha dos residentes.
 * Personagens: Nobre com T$ 2.000 (Nobreza treinada) e Guerreira (guerreira 1, para ter PV e PM) sem dinheiro; as bases se chamam "[Teste] …".
 */
import { tk, makeActor, classData, cleanup, openApp, waitFor, wait } from '../helpers.js';

export function basesBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Bases', function () {
    this.timeout(60000);
    let R, A, nobre, guerreira;
    const effectOf = (actor, base) => actor.effects.find(e => (e.flags?.['t20-toolkit']?.estruturas ?? []).includes(`base:${base.id}`));
    const skill = (actor, key) => Number(actor.system.pericias[key].value);
    const rejects = async (promise, re) => {
      let error = null;
      try { await promise; } catch (e) { error = e; }
      assert.ok(error, 'devia ter dado erro');
      assert.match(error.message, re);
    };

    before(async () => {
      R = await tk('bases/bases-rules.js');
      A = await tk('bases/bases-actions.js');
      nobre = await makeActor('Nobre', { attrs: { int: 2, car: 3 }, system: { pericias: { nobr: { treinado: true } }, dinheiro: { tp: 2000, tc: 0, to: 0 } } });
      guerreira = await makeActor('Guerreira', { attrs: { for: 3, con: 2 }, system: { dinheiro: { tp: 0, tc: 0, to: 0 } }, items: [classData('Guerreiro', 1)] });
    });
    after(async () => {
      for (const b of game.actors.filter(a => a.type === 'bases' && a.name.startsWith('[Teste] '))) await b.delete();
      await cleanup();
    });

    it('clicar na base abre a ficha dela no Toolkit, como domínio e negócio; Ficha do sistema abre a do sistema', async () => {
      const base = await Actor.create({ name: '[Teste] Base do clique', type: 'bases' });
      const app = () => foundry.applications.instances.get(`t20tk-bases-${base.id}`);
      try {
        await base.sheet.render(true);
        await waitFor(() => app()?.rendered && app().base?.id === base.id, { what: 'a tela da base' });
        app().element.querySelector('[data-action="placeSystem"]').click();
        await waitFor(() => Object.values(base.apps).some(a => a.rendered && a.constructor.name.includes('Bases')), { what: 'a ficha do sistema' });
      } finally {
        await app()?.close();
        for (const a of Object.values(base.apps)) await a.close();
        await base.delete();
      }
    });

    it('Criar ator: a janela oferece Base, Negócio e Domínio, e o ator novo vira a base', async () => {
      Actor.implementation.createDialog({ name: '[Teste] Pela janela' }).catch(() => null);
      const select = await waitFor(() => document.querySelector('dialog option[data-lugar="negocio"], .application option[data-lugar="negocio"]')?.closest('select'), { what: 'as opções na janela' });
      assert.deepEqual([...select.options].filter(o => o.dataset.lugar).map(o => o.dataset.lugar), ['bases', 'negocio', 'dominio']);
      select.selectedIndex = [...select.options].findIndex(o => o.dataset.lugar === 'negocio');
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const form = select.closest('form');
      assert.match(form.querySelector('[name="name"]').placeholder, /^Negócio( \(\d+\))?$/, 'nome padrão');
      form.querySelector('[name="name"]').value = '[Teste] Pela janela';
      form.querySelector('button[data-action="ok"], button[type="submit"]').click();
      const made = await waitFor(() => game.actors.getName('[Teste] Pela janela'), { what: 'o ator' });
      try {
        assert.equal(made.type, 'simple');
        assert.equal(made.getFlag('t20-toolkit', 'novo'), 'negocio');
        const app = await waitFor(() => { const a = foundry.applications.instances.get(`t20tk-negocios-${made.id}`); return a?.rendered && a; }, { what: 'a ficha abrir' });
        assert.ok(app.element.querySelector('[data-action="create"]'));
        await app.close();
      } finally { await made.delete(); }
      const base = await Actor.create({ name: '[Teste] Rascunho', type: 'bases', flags: { 't20-toolkit': { novo: 'bases' } } });
      assert.notInclude(A.visibleBases().map(b => b.id), base.id, 'incompleta não conta como base');
      await A.runOp('create', { draftId: base.id, name: base.name, tipo: 'residencia', porte: 'bas', mode: 'receber', residents: [nobre.id] });
      assert.isUndefined(base.getFlag('t20-toolkit', 'novo'));
      assert.equal(base.system.porte, 'bas');
    });

    it('exportar e importar: a base volta com cômodos, residentes pelo nome e os nomes anotados', async () => {
      const L = await tk('lugares/vinculos.js');
      const r = await A.runOp('create', { name: '[Teste] Viagem', tipo: 'residencia', porte: 'bas', mode: 'receber', residents: [nobre.id] });
      const base = game.actors.get(r.baseId);
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'suite', free: true });
      await L.syncLinks(base);
      assert.equal(base.getFlag('t20-toolkit', 'vinculos').pessoas[nobre.id], nobre.name);
      // Como se viesse de outro mundo: o id do residente não existe aqui.
      const file = JSON.parse(JSON.stringify(base.toCompendium(null)).replaceAll(nobre.id, 'idDeOutroMundo00'));
      file.flags['t20-toolkit'].vinculos.mundo = 'outro';
      const copy = await L.importPlace(JSON.stringify(file));
      assert.notEqual(copy.id, base.id);
      assert.deepEqual(A.residentIds(copy), [nobre.id], 'residente achado pelo nome');
      assert.equal(copy.items.filter(i => i.type === 'comodo').length, 1);
      assert.lengthOf(L.missingLinks(copy), 0);
    });

    it('importar pelo Foundry: Importar dados por cima da ficha nova traz a base', async () => {
      const L = await tk('lugares/vinculos.js');
      const r = await A.runOp('create', { name: '[Teste] De fora', tipo: 'residencia', porte: 'bas', mode: 'receber', residents: [nobre.id] });
      const base = game.actors.get(r.baseId);
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'suite', free: true });
      const file = JSON.stringify(base.toCompendium(null));
      const blank = await Actor.create({ name: '[Teste] Rascunho importado', type: 'bases', flags: { 't20-toolkit': { novo: 'bases' } } });
      await blank.importFromJSON(file);
      assert.isUndefined(blank.getFlag('t20-toolkit', 'novo'), 'deixa de ser rascunho');
      assert.equal(blank.name, '[Teste] De fora');
      assert.equal(L.placeKind(blank), 'bases');
      assert.equal(blank.system.porte, 'bas');
      assert.equal(blank.items.filter(i => i.type === 'comodo').length, 1);
      // Negócio e domínio são atores `simple`: tudo o que são está nas marcas do Toolkit.
      const shop = await Actor.create({ name: '[Teste] Negócio novo', type: 'simple', flags: { 't20-toolkit': { novo: 'negocio' } } });
      const from = await Actor.create({ name: '[Teste] Negócio pronto', type: 'simple', flags: { 't20-toolkit': { negocio: { id: 'testeimportado00', name: '[Teste] Negócio pronto' } } } });
      await shop.importFromJSON(JSON.stringify(from.toCompendium(null)));
      assert.equal(L.placeKind(shop), 'negocio');
      assert.isUndefined(shop.getFlag('t20-toolkit', 'novo'));
    });

    /* ---------- regras ---------- */

    it('Tabela 3-6 bate com o sistema (manutenção e cômodos por porte)', () => {
      for (const p of R.PORTES) {
        assert.equal(CONFIG.T20.maintenanceCost[p.id], p.upkeep, `manutenção ${p.label}`);
        assert.equal(CONFIG.T20.roomsNumber[p.id], p.rooms, `cômodos ${p.label}`);
        assert.ok(CONFIG.T20.porteType[p.id], `porte ${p.id} existe no sistema`);
      }
      assert.equal(R.COMODOS_LIVRO.length, 41, 'Tabela 3-7');
      assert.equal(R.MOBILIAS_LIVRO.length, 25, 'Tabela 3-8');
      assert.deepEqual(R.upgradeCost(R.baseState({ porte: 'min' })), { porte: 'mod', label: 'Modesta', cost: 2000, dc: 23 });
    });

    it('cômodos: limite do porte, repetidos e pré-requisitos', () => {
      const min = R.baseState({ porte: 'min' });
      assert.isFalse(R.canBuildRoom(min, 'biblioteca').ok, 'base mínima não tem cômodos');
      const s = R.baseState({ porte: 'mod', rooms: [{ uid: 'a', id: 'biblioteca', name: 'Biblioteca' }] });
      assert.isFalse(R.canBuildRoom(s, 'biblioteca').ok, 'repetido');
      assert.isFalse(R.canBuildRoom(s, 'ala-dos-criados').ok, 'precisa de formidável');
      assert.isFalse(R.canBuildRoom(s, 'suite').ok, 'precisa de básica');
      assert.isFalse(R.canBuildRoom(s, 'tabernaculo').ok, 'precisa de oratório');
      assert.isTrue(R.canBuildRoom(s, 'oratorio').ok);
      assert.equal(R.roomDC('mod'), 23);
      const bas = R.baseState({ porte: 'bas', rooms: [{ uid: 's', id: 'suite', name: 'Suíte' }] });
      assert.isTrue(R.canBuildRoom(bas, 'suite').ok, 'suíte pode repetir');
      assert.equal(R.roomLimit({ ...bas, extraRooms: 1 }), R.maxRooms(bas) + 1, 'Âmago de Escultor');
      assert.equal(R.sculptorPrice(1000, true), 800);
    });

    it('segurança: tipo, guarita, casa da guarda, capitão, gárgula e teto 20; invasores', () => {
      const s = R.baseState({
        porte: 'gra', tipo: 'Fortificação',
        rooms: ['guarita', 'casa-da-guarda', 'quarto-do-capitao', 'sistema-de-seguranca'].map(id => ({ uid: id, id, name: id })),
        furniture: [{ uid: 'g', id: 'gargula-animada', name: 'Gárgula', room: 'exterior' }]
      });
      const sec = R.security(s);
      assert.equal(sec.raw, 5 + 4 + 4 + 2 + 4 + 2);
      assert.equal(sec.total, 20);
      assert.deepEqual(R.invaderPenalty(12, 9), { penalty: 3, blocked: false });
      assert.deepEqual(R.invaderPenalty(12, 7), { penalty: 5, blocked: true });
      assert.deepEqual(R.invaderPenalty(4, 6), { penalty: 0, blocked: false });
      assert.equal(R.gargoyleLimit(s), 2, 'grandiosa: duas acima de básica');
    });

    it('mobílias: uma por cômodo, três na sala de estar, efeito depende do cômodo', () => {
      const s = R.baseState({
        porte: 'bas',
        rooms: [{ uid: 'e', id: 'sala-de-estar', name: 'Sala de Estar' }, { uid: 'b', id: 'biblioteca', name: 'Biblioteca' }, { uid: 'g', id: 'sala-de-guerra', name: 'Sala de Guerra' }],
        furniture: [
          { uid: '1', id: 'bar', name: 'Bar', room: 'e' }, { uid: '2', id: 'armadura-decorativa', name: 'Armadura', room: 'e' },
          { uid: '3', id: 'reliquia-abencoada', name: 'Relíquia', room: 'e' }, { uid: '4', id: 'idolo-dourado', name: 'Ídolo', room: 'g', choice: 'inic' },
          { uid: '5', id: 'bau-reforcado', name: 'Baú', room: null }
        ]
      });
      assert.isFalse(R.canInstall(s, '5', 'e').ok, 'sala de estar cheia e baú só na despensa');
      assert.isFalse(R.canInstall(s, '5', 'b').ok, 'baú não funciona na biblioteca');
      const fx = Object.fromEntries(R.mergeChanges(R.residentBenefits(s, 'x').changes).map(c => [c.key, c.value]));
      assert.equal(fx['system.attributes.pm.bonus.total'], '1', 'bar');
      assert.equal(fx['system.attributes.defesa.bonus'], '1', 'armadura decorativa');
      assert.equal(fx['system.modificadores.pericias.resistencia'], '1', 'relíquia na sala de estar');
      assert.equal(fx['system.pericias.inic.bonus'], '2', 'sala de guerra +1 e ídolo +1 na Iniciativa');
      assert.equal(fx['system.pericias.guer.bonus'], '1');
      assert.equal(fx['system.pericias.conh.bonus'], '1', 'biblioteca');
    });

    it('suíte e colchão só para quem dorme nela; cômodo danificado não vale', () => {
      const s = R.baseState({
        porte: 'bas', tipo: 'residencia',
        rooms: [{ uid: 's', id: 'suite', name: 'Suíte', occupants: ['a'] }, { uid: 'b', id: 'biblioteca', name: 'Biblioteca', damaged: true }],
        furniture: [{ uid: 'c', id: 'colchao-de-penas-exoticas', name: 'Colchão', room: 's' }]
      });
      const pv = id => Number(R.mergeChanges(R.residentBenefits(s, id).changes).find(c => c.key === 'system.attributes.pv.bonus.total')?.value ?? 0);
      assert.equal(pv('a'), 9, 'residência 3 + suíte 3 + colchão 3');
      assert.equal(pv('b'), 3, 'só a residência');
      assert.isFalse(R.residentBenefits(s, 'a').changes.some(c => c.key === 'system.pericias.conh.bonus'), 'biblioteca danificada');
    });

    /* ---------- no Foundry ---------- */

    it('construir paga T$ 1.000 mesmo na falha; no sucesso cria a base mínima com o residente', async () => {
      const payer = { kind: 'actor', id: nobre.id };
      const fail = await A.runOp('create', { name: '[Teste] Ruína', tipo: 'residencia', mode: 'construir', success: false, payer, residents: [nobre.id] });
      assert.isFalse(fail.ok);
      assert.equal(nobre.system.dinheiro.tp, 1000);
      assert.isFalse(game.actors.some(a => a.name === '[Teste] Ruína'));
      const ok = await A.runOp('create', { name: '[Teste] Casa', tipo: 'residencia', mode: 'construir', success: true, payer, residents: [nobre.id] });
      assert.isTrue(ok.ok);
      assert.equal(nobre.system.dinheiro.tp, 0);
      const base = game.actors.get(ok.baseId);
      assert.equal(base.type, 'bases');
      assert.equal(base.system.porte, 'min');
      assert.equal(base.system.tipo, 'Residência');
      assert.include([...base.system.residentes], nobre.id);
      const fx = await waitFor(() => effectOf(nobre, base), { what: 'o efeito da base' });
      assert.include(fx.changes.map(c => c.key), 'system.attributes.pv.bonus.total');
      await rejects(A.runOp('create', { name: '[Teste] X', tipo: 'residencia', mode: 'construir', payer, residents: [nobre.id] }), /não tem/);
    });

    it('recompensa do mestre, cômodos e mobílias aplicam na ficha; sair da base tira o efeito', async () => {
      const conh = skill(guerreira, 'conh');
      const def = Number(guerreira.system.attributes.defesa.value);
      const r = await A.runOp('create', { name: '[Teste] Torre', tipo: 'fortificacao', porte: 'bas', mode: 'receber', residents: [guerreira.id] });
      const base = game.actors.get(r.baseId);
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'biblioteca', free: true });
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'guarita', free: true });
      await waitFor(() => skill(guerreira, 'conh') === conh + 1, { what: '+1 em Conhecimento' });
      assert.equal(Number(guerreira.system.attributes.defesa.value), def + 1, 'Fortificação dá +1 na Defesa');
      assert.equal(base.system.seguranca.total, 9, 'Fortificação 5 + guarita 4');
      // Suíte: só quem dorme nela ganha PV.
      const suite = await A.runOp('buildRoom', { baseId: base.id, comodo: 'suite', free: true });
      const pv = Number(guerreira.system.attributes.pv.max);
      await A.runOp('occupants', { baseId: base.id, itemId: suite.itemId, occupants: [guerreira.id] });
      await waitFor(() => Number(guerreira.system.attributes.pv.max) === pv + 3, { what: '+3 PV da suíte' });
      const bar = await A.runOp('buyFurniture', { baseId: base.id, mobilia: 'bar', free: true });
      await rejects(A.runOp('install', { baseId: base.id, itemId: bar.itemId, room: 'exterior' }), /dentro de um cômodo/);
      const pm = Number(guerreira.system.attributes.pm.max);
      await A.runOp('install', { baseId: base.id, itemId: bar.itemId, room: suite.itemId });
      await waitFor(() => Number(guerreira.system.attributes.pm.max) === pm + 1, { what: '+1 PM do bar' });
      // Danificar a biblioteca tira o bônus; reparar devolve.
      const bib = base.items.find(i => i.name === 'Biblioteca');
      await A.runOp('damage', { baseId: base.id, itemId: bib.id });
      await waitFor(() => skill(guerreira, 'conh') === conh, { what: 'biblioteca danificada sem bônus' });
      await A.runOp('repair', { baseId: base.id, itemId: bib.id, free: true });
      await waitFor(() => skill(guerreira, 'conh') === conh + 1, { what: 'biblioteca reparada' });
      // Sair da base.
      await A.runOp('residents', { baseId: base.id, remove: [guerreira.id] });
      await waitFor(() => !effectOf(guerreira, base), { what: 'o efeito sumir' });
      assert.lengthOf(base.items.get(suite.itemId).flags['t20-toolkit'].ocupantes, 0, 'saiu da suíte também');
    });

    it('ampliar, reformar, início da aventura (manutenção ou cômodo danificado) e empreendimento', async () => {
      await nobre.update({ 'system.dinheiro.tp': 5000 });
      const r = await A.runOp('create', { name: '[Teste] Loja', tipo: 'empreendimento', mode: 'receber', residents: [nobre.id] });
      const base = game.actors.get(r.baseId);
      const payer = { kind: 'actor', id: nobre.id };
      await A.runOp('upgrade', { baseId: base.id, success: true, payer });
      assert.equal(base.system.porte, 'mod');
      assert.equal(nobre.system.dinheiro.tp, 3000);
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'adega', success: true, payer });
      assert.equal(nobre.system.dinheiro.tp, 2000);
      const pay = await A.runOp('adventureStart', { baseId: base.id, pay: true, payer });
      assert.equal(pay.upkeep, 300);
      assert.equal(nobre.system.dinheiro.tp, 1700);
      const skip = await A.runOp('adventureStart', { baseId: base.id, pay: false });
      assert.equal(skip.damaged, 'Adega');
      assert.isTrue(base.items.find(i => i.name === 'Adega').flags['t20-toolkit'].danificado);
      const inc = await A.runOp('income', { baseId: base.id, total: 15, managed: true, receiver: payer });
      assert.equal(inc.to, 30);
      assert.equal(nobre.system.dinheiro.tp, 2000, '30 TO = T$ 300 (a carteira credita em prata)');
      await A.runOp('reform', { baseId: base.id, tipo: 'esconderijo', success: true, payer });
      assert.equal(base.system.tipo, 'Esconderijo');
      assert.equal(nobre.system.dinheiro.tp, 1500, 'reforma: metade do custo de construção');
      await rejects(A.runOp('income', { baseId: base.id, total: 10, receiver: payer }), /Empreendimento/);
    });

    it('Sala do Tesouro: +5% no tesouro do grupo; apagar a base tira os efeitos', async () => {
      const r = await A.runOp('create', { name: '[Teste] Cofre', tipo: 'residencia', porte: 'mod', mode: 'receber', residents: [guerreira.id] });
      const base = game.actors.get(r.baseId);
      await A.runOp('buildRoom', { baseId: base.id, comodo: 'sala-do-tesouro', free: true });
      assert.equal(A.groupTreasureBonus([guerreira]), 5);
      assert.equal(A.groupTreasureBonus([nobre]), 0);
      const G = await tk('grupo/grupo-actions.js');
      const rolls = [];
      const res = await G.rollTreasure({ nd: '1/4', bonus: 5 }, { roll: async f => { rolls.push(f); return f === '1d100' ? 98 : 1; }, lookup: async () => null, draw: async () => ({ d: 1 }) });
      assert.equal(res.bonus, 5);
      assert.equal(res.rolls[0].d, 100, 'd% 98 + 5 fica em 100');
      await waitFor(() => effectOf(guerreira, base), { what: 'o efeito da base' });
      await base.delete();
      await waitFor(() => !guerreira.effects.some(e => (e.flags?.['t20-toolkit']?.estruturas ?? []).includes(`base:${r.baseId}`)), { what: 'o efeito sumir com a base' });
    });

    /* ---------- janela ---------- */

    it('teste na tela do jogador: o mestre espera a rolagem do jogador; sem jogador, rola aqui', async () => {
      const RR = await tk('core/remote-roll.js');
      assert.equal(RR.rollResultText({ label: 'Nobreza', dc: 20 }, 22), 'Nobreza contra CD 20: sucesso');
      assert.equal(RR.rollResultText({ label: 'Inteligência + 3 (cômodos)', unit: 'TO' }, 14), 'Inteligência + 3 (cômodos): 14 TO');
      const owns = id => ({ testUserPermission: u => u.id !== 'x' && id === 'n' });
      const users = [
        { id: 'g', name: 'Mestre', active: true, isGM: true },
        { id: 'p1', name: 'Ana', active: true, isGM: false, character: { id: 'outro' } },
        { id: 'p2', name: 'Bia', active: true, isGM: false, character: { id: 'n' } },
        { id: 'p3', name: 'Caio', active: false, isGM: false, character: { id: 'n' } }
      ];
      assert.equal(RR.pickRoller({ id: 'n', ...owns('n') }, users)?.name, 'Bia', 'o jogador cujo personagem é este');
      assert.isNull(RR.pickRoller({ id: 'z', ...owns('z') }, users), 'sem dono conectado');
      // Sem jogador: rola aqui mesmo, com o cartão de sempre.
      const here = await RR.rollAsOwner(nobre, { formula: '1d20 + 5', tool: 'bases', title: 'Teste', label: 'Nobreza', dc: 1 }, { roller: null });
      assert.isAtLeast(here.total, 6);
      assert.isTrue(here.success);
      // Com jogador: manda o pedido e espera a mensagem do jogador escolhido, com a mesma fórmula.
      const sent = [];
      const player = { id: 'p2', name: 'Bia' };
      const pending = RR.rollAsOwner(nobre, { formula: '1d20 + 5', tool: 'bases', title: 'Teste', label: 'Nobreza', dc: 20 }, { roller: player, send: (action, payload, to) => sent.push({ action, payload, to }) });
      await waitFor(() => sent.length, { what: 'o pedido ao jogador' });
      assert.deepEqual(sent[0].to, ['p2']);
      assert.equal(sent[0].action, 'core.rollPrompt');
      const id = sent[0].payload.id;
      assert.isFalse(RR.receiveRemoteRoll(id, { author: { id: 'p1' }, rolls: [{ formula: '1d20 + 5', total: 25 }] }), 'outro jogador não vale');
      assert.isFalse(RR.receiveRemoteRoll(id, { author: { id: 'p2' }, rolls: [{ formula: '1d20 + 9', total: 25 }] }), 'outra fórmula não vale');
      assert.isTrue(RR.receiveRemoteRoll(id, { author: { id: 'p2' }, rolls: [{ formula: '1d20+5', total: 21 }] }));
      assert.deepEqual(await pending, { total: 21, success: true, by: 'Bia' });
      // O jogador não respondeu a tempo: o mestre rola e o pedido some da tela do jogador.
      const late = [];
      const out = await RR.rollAsOwner(nobre, { formula: '1d20', tool: 'bases', title: 'Teste', label: 'Nobreza', dc: 0 }, { roller: player, wait: 50, send: (action, payload) => late.push(action) });
      assert.deepEqual(late, ['core.rollPrompt', 'core.rollPromptDone']);
      assert.isAtLeast(out.total, 1);
      assert.lengthOf(RR.waitingRolls(), 0);
    });

    it('bases de aventura: Torre dos Libertadores e Residência Paterfax', async () => {
      await rejects(A.runOp('create', { name: '[Teste] T', tipo: 'torre-dos-libertadores', mode: 'construir', residents: [nobre.id] }), /recompensa/);
      const pv = Number(guerreira.system.attributes.pv.max), defesa = Number(guerreira.system.attributes.defesa.value);
      const t = game.actors.get((await A.runOp('create', { name: '[Teste] Torre', tipo: 'torre-dos-libertadores', mode: 'receber', residents: [nobre.id, guerreira.id] })).baseId);
      const state = A.stateOf(t);
      assert.deepEqual(state.rooms.map(r => r.id).sort(), ['cristal-dimensional', 'quarto-adicional', 'runa-de-levitacao', 'suite']);
      assert.equal(R.maxRooms(state), 16);
      assert.equal(R.upkeepFor(state), 800);
      assert.equal(R.security(state).total, 17);
      assert.isNull(R.upgradeCost(state));
      await waitFor(() => Number(guerreira.system.attributes.pv.max) === pv + 3, { what: 'a suíte para todos' });
      assert.equal(Number(guerreira.system.attributes.defesa.value), defesa, 'o +5 só vale dentro da torre: é lembrete');
      await rejects(A.runOp('reform', { baseId: t.id, tipo: 'movel', success: true, free: true }), /especial/);
      assert.match((await A.runOp('buildRoom', { baseId: t.id, comodo: 'quarto-adicional', free: true })).name, /2$/);
      await t.delete();
      await waitFor(() => Number(guerreira.system.attributes.pv.max) === pv, { what: 'a suíte sair' });
      const p = game.actors.get((await A.runOp('create', { name: '[Teste] Paterfax', tipo: 'residencia-paterfax', mode: 'receber', residents: [nobre.id, guerreira.id] })).baseId);
      assert.equal(R.upkeepFor(A.stateOf(p)), 0);
      assert.match(R.canBuildRoom(A.stateOf(p), 'runa-de-levitacao').reason, /Torre/);
      const max = Math.floor((Number(nobre.system.attributes.pm.max) + Number(guerreira.system.attributes.pm.max)) / 2) + 5;
      assert.deepEqual(A.poolOf(p), { max, value: max });
      await A.runOp('pool', { baseId: p.id, spend: 3 });
      assert.equal(A.poolOf(p).value, max - 3);
      await A.runOp('pool', { baseId: p.id, spend: -1 });
      assert.equal(A.poolOf(p).value, max - 2);
      await rejects(A.runOp('pool', { baseId: p.id, spend: 99 }), /só/);
      await p.delete();
    });

    it('cômodo solto na ficha do sistema perde os efeitos que o Toolkit já dá, e guarda os de uso', async () => {
      const r = await A.runOp('create', { name: '[Teste] Solta', tipo: 'residencia', porte: 'bas', mode: 'receber', residents: [nobre.id] });
      const base = game.actors.get(r.baseId);
      const conh = skill(nobre, 'conh');
      const [room] = await base.createEmbeddedDocuments('Item', [{ name: 'Biblioteca', type: 'comodo', effects: [
        { name: 'Passivo', changes: [{ key: 'system.pericias.conh.bonus', mode: 2, value: '1' }] },
        { name: 'De uso', disabled: true, changes: [{ key: 'roll', mode: 2, value: '2' }], flags: { tormenta20: { onuse: true } } }
      ] }]);
      await waitFor(() => base.items.get(room.id).effects.size === 1, { what: 'o efeito repetido sair' });
      assert.equal([...base.items.get(room.id).effects][0].name, 'De uso');
      await waitFor(() => skill(nobre, 'conh') === conh + 1, { what: '+1 uma vez só' });
      await base.delete();
    });

    it('janela: cômodos com residentes e efeitos, mobílias e, à parte, nova base', async () => {
      const r = await A.runOp('create', { name: '[Teste] Janela', tipo: 'residencia', porte: 'bas', mode: 'receber', residents: [nobre.id] });
      const app = await openApp(() => game.t20Toolkit.bases.open({ actor: nobre, baseId: r.baseId }), { selector: '.t20tk-bases' });
      assert.equal(app.ui.view, 'comodos', 'abre nos cômodos');
      assert.ok(app.element.querySelector('.t20tk-gr-side [data-action="moveOut"]'), 'quem mora na base fica no painel');
      assert.ok(app.element.querySelector('[data-action="reform"]'), 'entre aventuras na mesma aba');
      for (const view of ['mobilias', 'comodos']) {
        app.element.querySelector(`[data-action="view"][data-view="${view}"]`).click();
        await wait(200);
        assert.equal(app.ui.view, view);
      }
      assert.isAtLeast(app.element.querySelectorAll('[data-action="build"]').length, 41);
      await app.close();
      const nova = await openApp(() => game.t20Toolkit.bases.open({ nova: true }), { selector: '.t20tk-bases' });
      assert.ok(nova.element.querySelector('[data-action="create"]'));
      await nova.close();
    });
  });
}
