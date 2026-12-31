/**
 * Ficha modular (Figma, página "Ficha"): layout em abas e seções, poderes agrupados por nível, tipo, ação ou pastas,
 * favoritos, painel Personalizar e a ficha aberta de verdade num Guerreiro 5.
 */
import { tk, makeActor, classData, cleanup, waitFor, wait } from '../helpers.js';

const SHEET = 't20-toolkit.T20ToolkitFicha';
const power = (name, { tipo = 'classe', execucao = '', custo = 0, level = 0, pasta = '' } = {}) => ({
  name, type: 'poder',
  system: { tipo, ativacao: { execucao, custo }, description: { value: `<p>${name} faz algo. Segunda frase.</p>` } },
  flags: { 't20-toolkit': { ...(level ? { plannerLevel: level } : {}), ...(pasta ? { pasta } : {}) } }
});

export function fichaBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Ficha modular: regras', function () {
    let R;
    before(async () => { R = await tk('ficha/ficha-rules.js'); });

    it('layout do Figma: Resumo, Poderes, Magias, Inventário, Diário e Efeitos; Proficiências no Inventário', () => {
      const tabs = R.layoutTabs(R.DEFAULT_LAYOUT);
      assert.deepEqual(tabs.map(t => t.id), ['resumo', 'poderes', 'magias', 'inventario', 'diario', 'efeitos']);
      assert.deepEqual(tabs[0].sections, ['atributos', 'favoritos', 'pericias']);
      assert.deepEqual(tabs.find(t => t.id === 'inventario').sections, ['inventario', 'proficiencias']);
    });

    it('layout salvo incompleto ou estragado é completado e corrigido', () => {
      const l = R.normalizeLayout({ blocks: [{ id: 'diario', mode: 'secao', host: 'nao-existe' }, { id: 'xyz' }, { id: 'diario' }], grouping: 'zzz', density: 'compacta' });
      assert.equal(l.blocks[0].id, 'diario');
      assert.equal(l.blocks[0].host, 'resumo', 'aba inexistente volta para o Resumo');
      assert.equal(l.blocks.length, R.FICHA_BLOCKS.length, 'blocos que faltam entram e repetidos saem');
      assert.equal(l.grouping, 'acao');
      assert.equal(l.density, 'compacta');
    });

    it('virar seção devolve ao Resumo o que estava dentro; mover reordena', () => {
      let l = R.setBlockMode(R.DEFAULT_LAYOUT, 'inventario', 'secao');
      assert.equal(l.blocks.find(b => b.id === 'proficiencias').host, 'resumo');
      assert.notInclude(R.layoutTabs(l).map(t => t.id), 'inventario');
      l = R.setBlockMode(l, 'pericias', 'aba');
      assert.include(R.layoutTabs(l).map(t => t.id), 'pericias');
      l = R.setBlockHost(l, 'atributos', 'pericias');
      assert.include(R.layoutTabs(l).find(t => t.id === 'pericias').sections, 'atributos');
      l = R.moveBlock(l, 'efeitos', 'atributos');
      assert.equal(l.blocks[0].id, 'efeitos');
    });

    it('poderes agrupados por ação (Passivo por último), tipo, nível e pastas', () => {
      const ps = [power('A', { execucao: 'action', level: 5 }), power('B', { execucao: 'free', level: 1 }), power('C', { tipo: 'geral' }), power('D', { execucao: 'reaction', pasta: 'Combate' })]
        .map(p => ({ ...p, _id: p.name }));
      const acao = R.groupPowers(ps, 'acao');
      assert.deepEqual(acao.map(g => g.label), ['Ação padrão', 'Livre', 'Reação', 'Passivo']);
      const tipo = R.groupPowers(ps, 'tipo');
      assert.deepEqual(tipo.map(g => g.id), ['classe', 'geral']);
      const nivel = R.groupPowers(ps, 'nivel', { level: p => p.flags['t20-toolkit'].plannerLevel ?? 0 });
      assert.deepEqual(nivel.map(g => g.label), ['1º nível', '5º nível', 'Sem nível registrado']);
      const pastas = R.groupPowers(ps, 'pastas', { folder: p => R.powerFolder(p, 't20-toolkit'), folders: ['Vazia'] });
      assert.deepEqual(pastas.map(g => g.label), ['Combate', 'Vazia', R.NO_FOLDER]);
      assert.equal(pastas.find(g => g.id === 'Vazia').items.length, 0, 'pasta criada à mão aparece vazia');
    });

    it('renomear e apagar pastas', () => {
      const l = R.normalizeLayout({ folders: ['A', 'B', 'C'] });
      assert.deepEqual(R.renameFolder(l, 'B', 'Combate').folders, ['A', 'Combate', 'C'], 'mesmo lugar');
      assert.deepEqual(R.renameFolder(l, 'Só nos poderes', 'D').folders, ['A', 'B', 'C', 'D'], 'pasta que só vinha dos poderes entra na lista');
      assert.deepEqual(R.removeFolder(l, 'B').folders, ['A', 'C']);
      assert.equal(R.folderName('  Novo  ', ['A']), 'Novo');
      assert.isNull(R.folderName('A', ['A', 'B'], 'B'), 'nome de outra pasta');
      assert.equal(R.folderName('B', ['A', 'B'], 'B'), 'B', 'o próprio nome vale');
      assert.isNull(R.folderName(R.NO_FOLDER, []));
      assert.isNull(R.folderName('   ', []));
    });

    it('descrição curta, barra e cor', () => {
      assert.equal(R.shortDescription('<p>+4 no ataque. Outra coisa.</p>'), '+4 no ataque.');
      assert.equal(R.barPct(38, 52), 73);
      assert.equal(R.barPct(60, 52), 100);
      assert.equal(R.barPct(5, 0), 0);
    });

    it('painel lateral (Direção B): Atributos, Perícias e Favoritos do Resumo; a aba Resumo some só se não sobrar nada', () => {
      assert.deepEqual(R.sideBlocks(R.DEFAULT_LAYOUT), { ids: ['atributos', 'favoritos', 'pericias'], only: true });
      const com = R.setBlockHost(R.DEFAULT_LAYOUT, 'proficiencias', 'resumo');
      assert.deepEqual(R.sideBlocks(com), { ids: ['atributos', 'favoritos', 'pericias'], only: false });
      const pericias = R.setBlockMode(R.DEFAULT_LAYOUT, 'pericias', 'aba');
      assert.deepEqual(R.sideBlocks(pericias).ids, ['atributos', 'favoritos'], 'Perícias como aba sai do painel');
    });

    it('por ação: o que gasta PM sem ter ação própria fica num grupo antes dos passivos', () => {
      const p = (name, custo) => ({ name, system: { ativacao: { execucao: 'passive', custo } } });
      assert.deepEqual(R.groupPowers([p('Esquiva', 0), p('Ataque Especial', 1)], 'acao').map(g => [g.id, g.items.length]), [['custo', 1], ['passive', 1]]);
    });

    it('topo da aba Magias: CD = 10 + metade do nível + atributo-chave; limite = nível', () => {
      assert.deepEqual(R.spellCasting({ nivel: 5, key: 'sab', atributos: { sab: { value: 3 } } }), { key: 'sab', cd: 15, limit: 5 });
      assert.isNull(R.spellCasting({ nivel: 5, key: '', atributos: { sab: { value: 3 } } }), 'sem atributo-chave');
    });

    it('dano e cura rápidos: lê "−7"/"+5", temporários saem primeiro e a cura para no máximo', () => {
      assert.equal(R.parseQuick('−7'), -7);
      assert.equal(R.parseQuick(' +5 '), 5);
      assert.isNull(R.parseQuick('abc'));
      assert.isNull(R.parseQuick('0'));
      assert.deepEqual(R.applyQuick({ value: 45, max: 52, temp: 3 }, -7), { value: 41, temp: 0 });
      assert.deepEqual(R.applyQuick({ value: 50, max: 52 }, 5), { value: 52, temp: 0 });
      assert.deepEqual(R.applyQuick({ value: 60, max: 52 }, 5), { value: 60, temp: 0 }, 'acima do máximo não perde');
      assert.equal(R.quickText({ label: 'PV', delta: -7, from: 45, to: 38 }), '−7 PV (45 → 38)');
    });

    it('usos: selo "restam/máximo por período" e aviso quando esgota', () => {
      assert.equal(R.usesBadge({ max: 1, per: 'cena', left: 1 }), '1/1 por cena');
      assert.equal(R.usesBadge({ max: 1, per: 'rodada', left: 0 }), '0/1 por rodada');
      assert.equal(R.usesNote({ max: 1, per: 'rodada', left: 1 }), '');
      assert.equal(R.usesNote({ max: 1, per: 'rodada', left: 0 }), 'Já usado nesta rodada. Volta na próxima rodada.');
    });

    it('custo real ao lançar: soma os aprimoramentos e para no limite por magia', () => {
      const upgrades = [{ id: 'a', name: 'mais uma arma', cost: '2', repeat: true }, { id: 'b', name: 'luz', cost: '1', repeat: false }];
      const zero = R.spellPlan({ base: 3, upgrades, limit: 5 });
      assert.equal(zero.total, 3);
      assert.isFalse(zero.picked);
      assert.equal(zero.note, '');
      const um = R.spellPlan({ base: 3, upgrades, picks: { a: 1 }, limit: 5 });
      assert.equal(um.total, 5);
      assert.isFalse(um.upgrades[0].add, 'no limite o + apaga');
      assert.include(um.note, 'Total 5 PM de 5 PM');
      const b = R.spellPlan({ base: 3, upgrades, picks: { b: 3 }, limit: 10 });
      assert.equal(b.upgrades[1].qty, 1, 'aprimoramento sem repetição fica em ×1');
      assert.isTrue(b.upgrades[1].max);
      assert.equal(R.effectDuration({ rounds: 2 }), '2 rodadas');
      assert.equal(R.effectDuration({ scene: true }), 'cena');
    });
  });

  describe('Ficha modular: ficha aberta', function () {
    this.timeout(40000);
    let actor, sheet, prefs;
    const root = () => sheet.element?.[0]?.querySelector('.t20tk-ficha');
    const rerender = async (fn) => {
      const before = root();
      await fn();
      await waitFor(() => root() && root() !== before, { what: 'a ficha redesenhar' });
      await wait(100);
    };

    before(async () => {
      prefs = foundry.utils.deepClone(game.settings.get('t20-toolkit', 'fichaPrefs'));
      await game.settings.set('t20-toolkit', 'fichaPrefs', {});
      actor = await makeActor('Ficha modular', {
        attrs: { for: 4, con: 3 },
        items: [classData('Guerreiro', 5),
          power('Golpe de Teste', { execucao: 'action', custo: 2, level: 5 }),
          power('Ímpeto de Teste', { execucao: 'free', custo: 1, level: 3 }),
          power('Vitalidade de Teste', { tipo: 'geral', level: 1 })]
      });
      await actor.setFlag('core', 'sheetClass', SHEET);
      sheet = actor.sheet;
      await sheet._render(true);
      await waitFor(() => root(), { what: 'a ficha modular abrir' });
    });
    after(async () => {
      await sheet?.close({ animate: false });
      await game.settings.set('t20-toolkit', 'fichaPrefs', prefs ?? {});
      await cleanup();
    });

    it('fica registrada como ficha a mais, sem virar padrão', () => {
      const entry = CONFIG.Actor.sheetClasses.character[SHEET];
      assert.ok(entry, 'ficha registrada');
      // Só é a padrão se o mundo escolheu (Configurar fichas); o registro não a impõe.
      const escolhida = game.settings.get('core', 'sheetClasses')?.Actor?.character === SHEET;
      assert.equal(!!entry.default, escolhida);
      assert.equal(sheet.constructor.name, 'T20ToolkitFicha');
    });

    it('cabeçalho: nome, PV/PM, Defesa, Desloc. e Nível', () => {
      const r = root();
      assert.include(r.querySelector('.t20tk-fc-name').textContent, 'Ficha modular');
      assert.include(r.querySelector('.t20tk-fc-sub').textContent, 'Guerreiro 5');
      assert.ok(r.querySelector('input[name="system.attributes.pv.value"]'), 'PV editável');
      assert.equal(r.querySelectorAll('.t20tk-fc-stats .t20tk-fc-stat').length, 3);
      assert.equal(r.querySelector('.t20tk-fc-stats .t20tk-fc-stat:last-child b').textContent.trim(), '5');
      assert.ok(r.querySelector('.t20tk-fc-side .t20tk-fc-header'), 'cabeçalho dentro do painel lateral');
    });

    it('abas do layout padrão e Resumo com atributos e perícias treinadas', () => {
      const r = root();
      assert.deepEqual([...r.querySelectorAll('.t20tk-fc-tab')].map(a => a.dataset.tab), ['resumo', 'poderes', 'magias', 'inventario', 'diario', 'efeitos']);
      assert.equal(r.querySelectorAll('[data-tab="resumo"] .t20tk-fc-attr').length, 6);
      assert.equal(r.querySelector('[data-fc="attr"][data-key="for"] b').textContent, '+4');
      assert.ok(r.querySelector('[data-tab="inventario"] [data-fc-block="proficiencias"]'), 'Proficiências dentro do Inventário');
    });

    it('painel lateral acima de 1080px: Atributos no painel, aba Resumo escondida e outra aba ativa', async () => {
      sheet.setPosition({ width: 1200 });
      await wait(200);
      const r = root();
      assert.equal(r.querySelectorAll('.t20tk-fc-side .t20tk-fc-attr').length, 6);
      assert.deepEqual([...r.querySelectorAll('.t20tk-fc-side .t20tk-fc-save')].map(b => b.dataset.key), ['fort', 'refl', 'vont'], 'as três resistências à mão, com treino ou sem');
      const resumo = r.querySelector('.t20tk-fc-tab[data-tab="resumo"]');
      assert.isTrue(resumo.classList.contains('is-side-only'));
      assert.equal(getComputedStyle(resumo).display, 'none');
      assert.notEqual(sheet._tabs[0].active, 'resumo', 'a aba ativa passou para uma visível');
      assert.equal(r.querySelector('.t20tk-fc-tab[data-tab="poderes"] .t20tk-fc-tab-count')?.textContent, '3', 'contador de poderes');
      sheet.setPosition({ width: 820 });
      await wait(200);
      assert.notEqual(getComputedStyle(resumo).display, 'none', 'no tablet a aba Resumo volta');
      assert.equal(getComputedStyle(r.querySelector('.t20tk-fc-side [data-fc-block="pericias"]')).display, 'none', 'perícias saem do cabeçalho');
      sheet.setPosition({ width: 1200 });
    });

    it('Poderes por ação: Usar só nos ativos, custo em PM e nível do Planejador', () => {
      const r = root();
      const groups = [...r.querySelectorAll('[data-fc-block="poderes"] .t20tk-fc-group')].map(g => g.dataset.fcGroup);
      assert.deepEqual(groups, ['action', 'free', 'passive']);
      const golpe = [...r.querySelectorAll('.t20tk-fc-row')].find(li => li.textContent.includes('Golpe de Teste'));
      assert.ok(golpe.querySelector('[data-fc="use"]'));
      assert.include(golpe.textContent, '2 PM');
      assert.include(golpe.textContent, 'Nv 5');
      const vit = [...r.querySelectorAll('.t20tk-fc-row')].find(li => li.textContent.includes('Vitalidade de Teste'));
      assert.isNull(vit.querySelector('[data-fc="use"]'), 'passivo sem Usar');
    });

    it('filtro esconde de verdade as linhas que não batem', () => {
      const r = root();
      const input = r.querySelector('[data-fc="filter"][data-key="poderes"]');
      input.value = 'golpe';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const rows = [...r.querySelectorAll('[data-fc-block="poderes"] .t20tk-fc-row')];
      const shown = rows.filter(li => getComputedStyle(li).display !== 'none').map(li => li.querySelector('.t20tk-fc-row-name').textContent);
      assert.deepEqual(shown, ['Golpe de Teste']);
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      assert.equal(rows.filter(li => getComputedStyle(li).display !== 'none').length, 3);
    });

    it('texto do poder entra limpo (sem scripts nem eventos)', async () => {
      const V = await tk('ficha/ficha-view.js');
      const html = V.safeHtml('<p>Ok <img src="x" onerror="alert(1)"><script>alert(2)</script></p>');
      assert.notInclude(html, 'onerror');
      assert.notInclude(html, '<script');
      assert.include(html, 'Ok');
    });

    it('trocar o agrupamento grava o layout do usuário e redesenha', async () => {
      await rerender(() => root().querySelector('[data-fc="group"][data-value="tipo"]').click());
      assert.equal(game.settings.get('t20-toolkit', 'fichaPrefs').atores[actor.id].grouping, 'tipo');
      assert.deepEqual([...root().querySelectorAll('[data-fc-block="poderes"] .t20tk-fc-group')].map(g => g.dataset.fcGroup), ['classe', 'geral']);
    });

    it('favoritar põe o poder no Resumo', async () => {
      const row = [...root().querySelectorAll('[data-fc-block="poderes"] .t20tk-fc-row')].find(li => li.textContent.includes('Golpe de Teste'));
      await rerender(() => row.querySelector('[data-fc="fav"]').click());
      assert.isTrue(actor.items.getName('Golpe de Teste').getFlag('tormenta20', 'favorito'));
      assert.include(root().querySelector('[data-fc-block="favoritos"]').textContent, 'Golpe de Teste');
    });

    it('pastas: poder com pasta e pasta vazia aparecem', async () => {
      await actor.items.getName('Ímpeto de Teste').setFlag('t20-toolkit', 'pasta', 'Combate');
      const l = game.settings.get('t20-toolkit', 'fichaPrefs').atores[actor.id];
      const P = await tk('ficha/ficha-sheet.js');
      await rerender(() => P.saveFichaLayout(actor.id, { ...l, grouping: 'pastas', folders: ['Vazia'] }).then(() => sheet.render()));
      const groups = [...root().querySelectorAll('[data-fc-folder]')].map(g => g.dataset.fcFolder);
      assert.includeMembers(groups, ['Combate', 'Vazia', 'Sem pasta']);
      const tools = id => root().querySelector(`[data-fc-folder="${id}"] .t20tk-fc-group-bar`);
      for (const id of ['Combate', 'Vazia']) {
        assert.ok(tools(id).querySelector('[data-fc="rename-folder"]'), `renomear em ${id}`);
        assert.ok(tools(id).querySelector('[data-fc="delete-folder"]'), `apagar em ${id}`);
      }
      assert.isNull(tools('Sem pasta').querySelector('[data-fc="delete-folder"]'), '"Sem pasta" não se apaga');
    });

    it('trocar um poder de pasta não volta a ficha para o topo', async () => {
      // A aba (.tab) é que rola: o CSS do sistema lhe dá overflow.
      const body = () => root().querySelector('.t20tk-fc-pane.active');
      // Poderes a mais para a aba rolar (a janela não encolhe abaixo da altura mínima do sistema).
      const extras = await actor.createEmbeddedDocuments('Item', Array.from({ length: 20 }, (_, i) => power(`Extra de Teste ${i}`)));
      try {
        await waitFor(() => root()?.querySelectorAll('.t20tk-fc-row').length >= 23, { what: 'os poderes a mais aparecerem' });
        sheet._tabs[0].activate('poderes');
        // Meio do caminho: a lista muda de altura ao trocar o poder de pasta, e o fim da rolagem muda junto.
        body().scrollTop = Math.floor((body().scrollHeight - body().clientHeight) / 2);
        const top = body().scrollTop;
        assert.isAbove(top, 0, 'ficha rolável');
        await rerender(() => actor.items.getName('Golpe de Teste').setFlag('t20-toolkit', 'pasta', 'Vazia'));
        await new Promise(r => setTimeout(r, 100)); // requestAnimationFrame não corre com a aba do navegador escondida
        assert.equal(body().scrollTop, top);
      } finally {
        await actor.deleteEmbeddedDocuments('Item', extras.map(i => i.id));
      }
    });

    it('Personalizar: Perícias como aba própria e densidade compacta', async () => {
      root().querySelector('[data-fc="panel-close"]'); // painel existe
      sheet._fcTogglePanel(true);
      assert.isFalse(root().querySelector('.t20tk-fc-panel').hidden);
      await rerender(() => root().querySelector('[data-fc-lblock="pericias"] [data-fc="block-mode"][data-value="aba"]').click());
      assert.ok(root().querySelector('.t20tk-fc-tab[data-tab="pericias"]'));
      assert.isFalse(root().querySelector('.t20tk-fc-panel').hidden, 'painel continua aberto depois de redesenhar');
      await rerender(() => root().querySelector('[data-fc="density"][data-value="compacta"]').click());
      assert.isTrue(root().classList.contains('is-compacta'));
      await rerender(() => root().querySelector('[data-fc="layout-reset"]').click());
      assert.isNull(root().querySelector('.t20tk-fc-tab[data-tab="pericias"]'));
    });

    it('partes do sistema usam as cores do preset, sem o fundo bege da ficha do Tormenta20', () => {
      const bege = 'rgb(201, 199, 184)';
      for (const sel of ['.t20tk-fc-legacy .item-list', '.t20tk-fc-legacy .currency-item', 'ul.t20tk-fc-rows']) {
        const el = root().querySelector(sel);
        assert.ok(el, sel);
        assert.notEqual(getComputedStyle(el).backgroundColor, bege, sel);
      }
    });

    it('modo de edição mostra os campos do sistema e volta', async () => {
      await rerender(() => root().querySelector('[data-fc="edit"]').click());
      assert.isNull(root().querySelector('.t20tk-fc-header'), 'o cabeçalho do sistema entra no lugar do da ficha, sem duplicar');
      assert.ok(root().querySelector('.t20tk-fc-editheader input[name="name"]'), 'nome editável');
      assert.ok(root().querySelector('input[name="system.atributos.for.base"]'), 'atributo base editável');
      await rerender(() => root().querySelector('[data-fc="edit"]').click());
      assert.isNull(root().querySelector('.t20tk-fc-editheader'));
    });

    it('modo de edição salva em personagem sem retrato (a inicial não vira caminho de imagem)', async () => {
      const antes = sheet.actor.name, img = sheet.actor.img;
      await rerender(() => root().querySelector('[data-fc="edit"]').click());
      assert.isNull(root().querySelector('.t20tk-fc-avatar[data-edit]'), 'o retrato do Toolkit não entra no envio do formulário');
      assert.equal(sheet._getSubmitData().img, img, 'a imagem enviada é a do cabeçalho do sistema');
      root().querySelector('.t20tk-fc-editheader input[name="name"]').value = `${antes} II`;
      await rerender(() => root().querySelector('[data-fc="edit"]').click());
      assert.equal(sheet.actor.name, `${antes} II`, 'Concluir gravou o nome');
      assert.equal(sheet.actor.img, img);
      await sheet.actor.update({ name: antes });
    });

    it('PV digitado no cabeçalho vai para a ficha', async () => {
      const input = root().querySelector('input[name="system.attributes.pv.value"]');
      input.value = '7';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => actor.system.attributes.pv.value === 7, { what: 'o PV salvar' });
    });

    it('Dano e Cura rápidos sob a barra, com "Último" e Desfazer', async () => {
      await actor.update({ 'system.attributes.pv.value': 20, 'system.attributes.pv.temp': 0 });
      await wait(100);
      const input = () => root().querySelector('[data-fc-quick="pv"]');
      assert.ok(input(), 'campo rápido de PV');
      assert.notOk(input().name, 'o campo rápido não é campo do formulário');
      input().value = '7';
      root().querySelector('[data-fc="quick"][data-key="pv"][data-dir="-1"]').click();
      await waitFor(() => actor.system.attributes.pv.value === 13, { what: 'o dano entrar' });
      await waitFor(() => root()?.querySelector('.t20tk-fc-last'), { what: 'a linha Último' });
      assert.include(root().querySelector('.t20tk-fc-last').textContent, '−7 PV (20 → 13)');
      root().querySelector('[data-fc="quick-undo"]').click();
      await waitFor(() => actor.system.attributes.pv.value === 20, { what: 'o Desfazer' });
    });

    it('Condições no painel: aparecem com × e "+ Condição"', async () => {
      const { applyCondition } = await tk('condicoes/condicoes-actions.js');
      await rerender(() => applyCondition(actor, 'abalado'));
      const chip = [...root().querySelectorAll('.t20tk-fc-side .t20tk-fc-cond')].find(c => c.querySelector('[data-key="abalado"]'));
      assert.ok(chip, 'selo de Abalado no painel');
      assert.ok(chip.classList.contains('is-bad'));
      assert.ok(root().querySelector('[data-fc="cond-add"]'), 'botão + Condição');
      await rerender(async () => chip.querySelector('[data-fc="cond-remove"]').click());
      await waitFor(() => !actor.statuses.has('abalado'), { what: 'tirar Abalado' });
    });
  });
}
