/**
 * Melhorias e encantos no item (fase a): preço acompanha a aba de melhorias (JdA p. 164–167 e 334), quadro na aba do
 * sistema, gravação com a automação desligada e melhorias/encantos do mestre (Homebrew) nas listas do sistema e na Forja.
 * Personagem: Armeiro com uma Espada Longa (T$ 15) e um Couro Batido. `tableRules` e `homebrew` voltam ao que eram no fim.
 */
import { tk, makeActor, addItems, compendiumItem, classData, spellData, cleanup, waitFor } from '../helpers.js';

export function melhoriasBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Melhorias e encantos', function () {
    this.timeout(60000);
    let M, MA, Fr, Fo, TR, smith, sword, saved;
    const none = { upgrades: [], material: '', enchants: [] };
    const price = () => Number(sword.system.preco);

    before(async () => {
      M = await tk('melhorias/melhorias-rules.js');
      MA = await tk('melhorias/melhorias-actions.js');
      Fr = await tk('fabricacao/forja-rules.js');
      Fo = await tk('fabricacao/forja-actions.js');
      TR = await tk('core/table-rules.js');
      saved = Object.fromEntries(['homebrew', 'tableRules'].map(k => [k, game.settings.get('t20-toolkit', k)]));
      await TR.setTableRules({ upgradePrice: true });
      smith = await makeActor('Armeiro', {});
      const src = await compendiumItem('Espada Longa', { type: 'arma' });
      [sword] = await addItems(smith, [game.items.fromCompendium(src)]);
    });
    after(async () => {
      for (const app of foundry.applications.instances.values()) if (app.document?.parent === smith) await app.close?.();
      for (const w of Object.values(ui.windows ?? {})) if (w.document?.parent === smith) await w.close?.();
      for (const [k, v] of Object.entries(saved)) await game.settings.set('t20-toolkit', k, v ?? {});
      await cleanup();
    });

    it('conta do preço: base, melhorias, material e encantos (Tabelas 3-7, 3-9 e 8-7)', () => {
      const one = M.repriceUpgrades({ cat: 'arma', price: 15, before: none, after: { ...none, upgrades: ['accurate'] } });
      assert.include(one, { base: 15, price: 315 });
      const back = M.repriceUpgrades({ cat: 'arma', price: 315, before: { ...none, upgrades: ['accurate'] }, after: none });
      assert.include(back, { base: 15, price: 15 }, 'sem preço base guardado, deduz do preço atual');
      const b = M.priceBreakdown({ cat: 'leve', base: 500, state: { upgrades: ['specialmaterial', 'adjusted'], material: 'mithril', enchants: ['blessed'] } });
      assert.equal(b.total, 500 + 3000 + 1500 + 18000);
      assert.include(b, { dc: 20, pm: 1, tier: 'menor' });
      assert.deepEqual(M.mergedUpgrades({ melhoria1: 'a' }, { 'system.upgrades.melhoria2': 'b', name: 'x' }), { melhoria1: 'a', melhoria2: 'b' });
    });

    it('limite de itens mágicos (1ª edição): contam armadura, escudo e acessório equipados, não armas', () => {
      const eq = (type, on, enchant) => ({ type, system: { equipado: on, upgrades: enchant ? { encanto1: 'protection' } : {} } });
      const items = [eq('equipamento', 1, true), eq('equipamento', 1, false), eq('equipamento', 0, true), eq('arma', 1, true)];
      assert.lengthOf(MA.magicWorn({ items }), 1);
    });

    it('Polida: o efeito só fica ligado na primeira rodada (JdA p. 166)', async () => {
      const [armor] = await addItems(smith, [{ name: '[Teste] Couro Polido', type: 'equipamento', system: { tipo: 'leve' } }]);
      const [fx] = await armor.createEmbeddedDocuments('ActiveEffect', [{ name: 'Polida', flags: { tormenta20: { upgrade: 'polished' } } }]);
      assert.isTrue(fx.disabled, 'fora de combate nasce desligado');
      await MA.syncPolished([smith], 1);
      assert.isFalse(fx.disabled);
      await MA.syncPolished([smith], 2);
      assert.isTrue(fx.disabled);
    });

    it('trocar melhorias, material e encantos refaz o preço e guarda o preço base', async () => {
      assert.equal(price(), 15);
      await sword.update({ 'system.upgrades.melhoria1': 'accurate' });
      assert.equal(price(), 315);
      assert.equal(sword.flags['t20-toolkit'].basePrice, 15);
      await sword.update({ 'system.upgrades.melhoria2': 'specialmaterial', 'system.upgrades.material': 'mithril' });
      assert.equal(price(), 15 + 3000 + 1500, 'duas melhorias + Mitral para arma');
      await sword.update({ 'system.upgrades.encanto1': 'flaming' });
      assert.equal(price(), 15 + 3000 + 1500 + 18000);
      await sword.update({ system: { upgrades: { melhoria1: '', melhoria2: '', material: '', encanto1: '' } } });
      assert.equal(price(), 15, 'sem nada volta ao preço base');
    });

    it('preço base editável; mudança que já traz o preço (Forja) e regra desligada não são refeitas', async () => {
      await MA.setBasePrice(sword, 100);
      assert.equal(price(), 100);
      await sword.update({ 'system.upgrades.melhoria1': 'cruel' });
      assert.equal(price(), 400);
      await sword.update({ 'system.upgrades.melhoria2': 'balanced', 'system.preco': 999 });
      assert.equal(price(), 999, 'o preço da mudança vale');
      await TR.setTableRules({ upgradePrice: false });
      await sword.update({ 'system.upgrades.melhoria2': '' });
      assert.equal(price(), 999, 'regra desligada: o preço não muda');
      await TR.setTableRules({ upgradePrice: true });
      await MA.applyUpgradePrice(sword);
      assert.equal(price(), 400, 'botão "Usar": base 100 + uma melhoria');
      await sword.update({ 'system.upgrades.melhoria1': '' });
      await MA.setBasePrice(sword, 15);
    });

    it('a aba de melhorias ganha o quadro e grava as escolhas com a automação desligada', async () => {
      await sword.update({ 'system.enableAutoUpgrades': false });
      await sword.sheet.render(true);
      const box = () => sword.sheet.element?.[0]?.querySelector?.('.tab.enhancements [data-t20tk-mel]') ?? sword.sheet.element?.querySelector?.('.tab.enhancements [data-t20tk-mel]');
      await waitFor(() => box(), { what: 'o quadro na aba de melhorias' });
      assert.include(box().textContent, 'Preço base');
      const root = box().closest('.tab.enhancements');
      const sel = root.querySelector('select.updateUpgrades[data-name="system.upgrades.melhoria1"]');
      assert.ok(sel, 'campo da primeira melhoria');
      sel.value = 'accurate';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => sword.system.upgrades.melhoria1 === 'accurate', { what: 'gravar a melhoria' });
      await waitFor(() => price() === 315, { what: 'o preço novo' });
      await waitFor(() => box()?.textContent.includes('315'), { what: 'o quadro redesenhado' });
      await sword.sheet.close({ animate: false });
      await sword.update({ 'system.upgrades.melhoria1': '', 'system.enableAutoUpgrades': true });
    });

    it('item mágico pronto: o encanto que já vem no item não soma de novo', () => {
      const D = 'system.attributes.defesa.bonus';
      const def = [{ key: D, mode: 2, value: '2' }];
      assert.isEmpty(M.withoutBuiltIn(def, { effects: [{ changes: [{ key: D, mode: 2, value: '2' }] }] }), 'Defensor já no efeito do escudo');
      assert.lengthOf(M.withoutBuiltIn(def, { effects: [{ disabled: true, changes: [{ key: D, mode: 2, value: '2' }] }] }), 1, 'efeito desligado não conta');
      assert.lengthOf(M.withoutBuiltIn(def, {}), 1, 'sem bônus próprio, o encanto entra');
    });

    it('encantos de bônus fixo: regras (o maior bônus do item vale; Ameaçadora duplica a margem)', () => {
      const w = M.enchantChanges('arma', ['formidable', 'magnificent', 'flaming', 'keen', 'bane'], { crit: 19 });
      assert.deepEqual(w.use.map(c => [c.key, c.value]), [['ataque', '4'], ['dano', '4'], ['dano', '1d6[fogo]'], ['criticoM', '-2']]);
      assert.isEmpty(w.actor);
      const s = M.enchantChanges('escudo', ['defending', 'guardian', 'invulnerable', 'opaque']);
      assert.deepEqual(s.actor.map(c => [c.key, c.value]).slice(0, 2), [['system.attributes.defesa.bonus', '4'], ['system.tracos.resistencias.dano.value', '2']]);
      assert.equal(s.actor.filter(c => c.value === '10').length, 4, 'Opaco: RD 10 de ácido, eletricidade, fogo e frio');
      assert.equal(M.enchantChanges('pesada', ['invulnerable']).actor[0].value, '5', 'Invulnerável: RD 5 em armadura');
      assert.deepEqual(M.enchantChanges('arma', ['formidable', 'energy']).use.map(c => c.value), ['4', '2', '20', 'essencia'], 'Energética: ataque +4; dano +2 da Formidável, todo ele de essência');
      assert.deepEqual(M.materialChanges('arma', 'mithril').use.map(c => [c.key, c.value]), [['criticoM', '-1']], 'Mitral: margem +1 (p. 167)');
      assert.equal(M.materialChanges('pesada', 'adamant').actor[0].value, '5', 'Adamante: RD 5 em armadura pesada (p. 166)');
      assert.equal(M.materialChanges('escudo', 'everlasting-ice').actor[0].value, '5', 'Gelo eterno: redução de fogo 5 no escudo');
      assert.equal(M.materialChanges('leve', 'red-matter').actor.length, 5, 'Matéria vermelha: −2 nas perícias de Carisma menos Intimidação');
    });

    it('encantos viram efeitos: na arma (uso) e na armadura (ficha); tirar apaga', async () => {
      await sword.update({ 'system.enableAutoUpgrades': true, 'system.upgrades.encanto1': 'formidable', 'system.upgrades.encanto2': 'flaming' });
      await waitFor(() => sword.effects.some(e => e.flags?.['t20-toolkit']?.encantos === 'uso'), { what: 'o efeito dos encantos na arma' });
      const fx = sword.effects.find(e => e.flags['t20-toolkit'].encantos === 'uso');
      assert.isTrue(fx.flags.tormenta20.onuse);
      assert.deepEqual(fx.changes.map(c => [c.key, c.value]), [['ataque', '2'], ['dano', '2'], ['dano', '1d6[fogo]']]);
      assert.isTrue(MA.enchantEffectsInSync(sword));
      const src = await compendiumItem('Couro Batido', { type: 'equipamento' });
      const [armor] = await addItems(smith, [game.items.fromCompendium(src)]);
      await armor.update({ 'system.equipado': true });
      const def0 = Number(smith.system.attributes.defesa.value);
      await armor.update({ 'system.upgrades.encanto1': 'defending' });
      await waitFor(() => smith.effects.some(e => e.flags?.['t20-toolkit']?.encantos === 'ficha' && e.origin === armor.uuid), { what: 'o efeito do Defensor na ficha' });
      if (!armor.areEffectsSuppressed) await waitFor(() => Number(smith.system.attributes.defesa.value) === def0 + 2, { what: 'Defesa +2' });
      await armor.update({ 'system.upgrades.melhoria1': 'specialmaterial', 'system.upgrades.material': 'adamant' });
      await waitFor(() => smith.effects.find(e => e.flags?.['t20-toolkit']?.encantos === 'ficha')?.changes.length === 2, { what: 'Defensor e Adamante no mesmo efeito' });
      await armor.update({ 'system.upgrades.encanto1': '', 'system.upgrades.melhoria1': '', 'system.upgrades.material': '' });
      await waitFor(() => !smith.effects.some(e => e.flags?.['t20-toolkit']?.encantos === 'ficha'), { what: 'tirar o efeito da ficha' });
      assert.equal(Number(smith.system.attributes.defesa.value), def0);
      await sword.update({ 'system.enableAutoUpgrades': false });
      await waitFor(() => !sword.effects.some(e => e.flags?.['t20-toolkit']?.encantos), { what: 'automação desligada tira o efeito' });
      await sword.update({ 'system.enableAutoUpgrades': true, 'system.upgrades.encanto1': '', 'system.upgrades.encanto2': '' });
      await MA.setBasePrice(sword, 15);
    });

    it('materiais do JdA (p. 166–167): Aço-rubi, Adamante na arma, Madeira Tollon, Mitral e esotéricos', () => {
      const key = list => list.map(c => [c.key, c.value, c.mode]);
      assert.deepEqual(key(M.materialChanges('arma', 'ruby-steel').use), [['ignoraRD', '10', 2]], 'Aço-rubi: ignora 10 de RD');
      assert.deepEqual(key(M.materialChanges('arma', 'adamant').use), [['passos', '1', 0]], 'Adamante: +1 passo de dano');
      const tollon = M.materialChanges('arma', 'dark-wood').options;
      assert.deepEqual(tollon.map(o => [o.custo, o.spell]), [['-1', false]], 'Madeira Tollon: −1 PM, como a Harmonizada');
      assert.deepEqual(M.materialChanges('esoterico', 'mithril').options.map(o => [o.custo, o.changes[0].key, o.changes[0].value]), [['2', 'cd', '2']], 'Mitral: +2 PM, CD +2');
      assert.deepEqual(M.materialChanges('esoterico', 'adamant').options.map(o => [o.custo, o.changes[0].value]), [['1', 'r1']], 'Adamante: +1 PM, rola de novo os 1');
      assert.isTrue(M.materialChanges('esoterico', 'ruby-steel').options[0].spell);
      assert.deepEqual(M.materialItemPatch('pesada', 'mithril', { espacos: 5, penalidade: -5, maxAtr: 0 }), { espacos: 4, penalidade: -3, maxAtr: 2 });
      assert.deepEqual(M.materialItemPatch('escudo', 'mithril', { espacos: 1, penalidade: -1 }), { penalidade: 0 }, 'mínimo 1 espaço; penalidade não passa de 0');
      assert.deepEqual(M.materialItemPatch('leve', 'adamant', { espacos: 2, penalidade: -1 }), {});
      assert.lengthOf(M.materialNotes('pesada', 'red-matter'), 1);
      assert.deepEqual(M.chatEnchantActions([], { material: 'red-matter' }).map(a => a.action), ['perderpv']);
      assert.isNotEmpty(Fr.forgeProblems('arma', { upgrades: ['specialmaterial'], material: 'dark-wood', enchants: [] }, { itemName: 'Espada longa' }));
      assert.isEmpty(Fr.forgeProblems('arma', { upgrades: ['specialmaterial'], material: 'dark-wood', enchants: [] }, { itemName: 'Arco longo' }));
    });

    it('Mitral muda o próprio item e volta ao tirar; esotérico ganha a opção ao lançar', async () => {
      const src = await compendiumItem('Cota de Malha', { type: 'equipamento' });
      const [mail] = await addItems(smith, [game.items.fromCompendium(src)]);
      await mail.update({ 'system.enableAutoUpgrades': true });
      const orig = { espacos: mail.system.espacos, penalidade: mail.system.armadura.penalidade, maxAtr: mail.system.armadura.maxAtr };
      await mail.update({ 'system.upgrades.melhoria1': 'specialmaterial', 'system.upgrades.material': 'mithril' });
      await waitFor(() => mail.flags?.['t20-toolkit']?.materialBase, { what: 'Mitral guardar os valores do item' });
      assert.equal(mail.system.espacos, Math.max(1, orig.espacos - 1));
      assert.equal(mail.system.armadura.penalidade, Math.min(0, -Math.abs(orig.penalidade) + 2));
      assert.equal(mail.system.armadura.maxAtr, Math.max(orig.maxAtr, 2));
      assert.isTrue(MA.enchantEffectsInSync(mail));
      await mail.update({ 'system.upgrades.melhoria1': '', 'system.upgrades.material': '' });
      await waitFor(() => !mail.flags?.['t20-toolkit']?.materialBase, { what: 'tirar o Mitral' });
      assert.deepEqual({ espacos: mail.system.espacos, penalidade: mail.system.armadura.penalidade, maxAtr: mail.system.armadura.maxAtr }, orig);
      await mail.delete();
      const wand = await compendiumItem('Varinha Arcana', { type: 'equipamento' });
      const [eso] = await addItems(smith, [game.items.fromCompendium(wand)]);
      await eso.update({ 'system.enableAutoUpgrades': true, 'system.upgrades.melhoria1': 'specialmaterial', 'system.upgrades.material': 'mithril' });
      await waitFor(() => eso.effects.some(e => e.flags?.['t20-toolkit']?.encantos === 'opcao-mitral'), { what: 'a opção do Mitral no esotérico' });
      const fx = eso.effects.find(e => e.flags?.['t20-toolkit']?.encantos === 'opcao-mitral');
      assert.include(fx.flags.tormenta20, { onuse: true, spell: true, custo: '2' });
      await eso.update({ 'system.upgrades.melhoria1': '', 'system.upgrades.material': '' });
      await waitFor(() => !eso.effects.some(e => e.flags?.['t20-toolkit']?.encantos?.startsWith?.('opcao-')), { what: 'tirar a opção' });
      await eso.delete();
    });

    it('encantos no chat: Flamejante paga 2 PM, rola 6d6 e aplica metade; Sanguinária deixa sangrando', async () => {
      const C = await tk('melhorias/encantos-chat.js');
      assert.deepEqual(M.chatEnchantActions(['flaming', 'draining', 'bloodthirsty']).map(a => a.action), ['bola', 'sangrar'], 'Drenante só no crítico');
      assert.include(M.chatEnchantActions(['draining'], { crit: true }).map(a => a.action), 'drenar');
      assert.equal(M.forDesCD({ cd: 12, forca: 3, des: 1 }), 15);
      const caster = await makeActor('Espadachim flamejante', { attrs: { for: 3 }, items: [classData('Guerreiro', 3)] });
      await caster.update({ 'system.attributes.pm.value': 5 });
      const foe = await makeActor('Alvo de treino', { items: [classData('Guerreiro', 5)] });
      // PV cheios: com PV 0, o mínimo da ficha corta o dano e a conta da metade não fecha.
      await foe.update({ 'system.attributes.pv.value': Number(foe.system.attributes.pv.max) });
      const pv0 = Number(foe.system.attributes.pv.value);
      const data = {
        actorUuid: caster.uuid, itemName: 'Espada flamejante', crit: false, cd: 15, attack: 20, targets: [{ uuid: foe.uuid, name: foe.name }],
        actions: [{ key: 'flaming', action: 'bola', label: 'Flamejante', state: 'open', total: null, targets: [] },
          { key: 'bloodthirsty', action: 'sangrar', label: 'Sanguinária', state: 'open', total: null, targets: [] }]
      };
      const msg = await C.postEncantoCard(caster, data);
      const bola = await C.rollEncanto(msg, 'bola');
      assert.equal(Number(caster.system.attributes.pm.value), 3, '2 PM gastos');
      assert.isAtLeast(bola.total, 6);
      await C.applyEncanto(msg, 'bola', { half: true });
      await waitFor(() => Number(foe.system.attributes.pv.value) < pv0 || Math.floor(bola.total / 2) === 0, { what: 'o dano da bola de fogo' });
      assert.equal(pv0 - Number(foe.system.attributes.pv.value), Math.floor(bola.total / 2), 'metade, passou no Reflexos');
      await C.applyEncanto(msg, 'sangrar');
      await waitFor(() => foe.statuses.has('sangrando'), { what: 'sangrando' });
      assert.equal(msg.getFlag('t20-toolkit', 'encantoAcoes').actions.every(a => a.state === 'done'), true);
    });

    it('Dançarina sustentada (1 PM por turno, cai sem pagar) e Conjuradora guarda a magia pagando o custo', async () => {
      const C = await tk('melhorias/encantos-chat.js');
      assert.equal(M.danceUpkeep({}, 't1'), 'ask');
      assert.equal(M.danceUpkeep({ prompt: 't1', paid: 't1' }, 't2'), 'ask');
      assert.equal(M.danceUpkeep({ prompt: 't1', paid: null }, 't2'), 'drop');
      assert.equal(M.danceUpkeep({ prompt: 't2' }, 't2'), 'skip');
      const dancer = await makeActor('Dançarino', { items: [classData('Guerreiro', 3)] });
      await dancer.update({ 'system.attributes.pm.value': 5 });
      const src = await compendiumItem('Espada Longa', { type: 'arma' });
      const [blade] = await addItems(dancer, [game.items.fromCompendium(src)]);
      await blade.update({ 'system.upgrades.encanto1': 'dancing', 'system.upgrades.encanto2': 'caster' });
      const msg = await C.postEncantoCard(dancer, {
        actorUuid: dancer.uuid, itemUuid: blade.uuid, itemName: blade.name, crit: false, cd: 10, attack: 15, targets: [],
        actions: [{ key: 'dancing', action: 'dancar', label: 'Dançarina', state: 'open', total: null, targets: [] }]
      });
      await C.rollEncanto(msg, 'dancar');
      assert.equal(Number(dancer.system.attributes.pm.value), 4, '1 PM para fazer dançar');
      const fx = () => dancer.effects.find(e => e.flags?.['t20-toolkit']?.danca);
      assert.ok(fx(), 'efeito da arma dançarina');
      await C.danceTurn(dancer, 'k1');
      const card = game.messages.contents.findLast(m => m.flags?.['t20-toolkit']?.dancaManter);
      assert.ok(card, 'cartão de manutenção');
      await C.danceAnswer(card, 'manter');
      assert.equal(Number(dancer.system.attributes.pm.value), 3, '1 PM para manter');
      await C.danceTurn(dancer, 'k2');
      assert.ok(fx(), 'pagou o turno anterior: continua');
      await C.danceTurn(dancer, 'k3');
      assert.notOk(fx(), 'não pagou: a arma caiu');
      const spell = (await addItems(dancer, [spellData('Bola de Fogo')]))[0];
      await dancer.update({ 'system.attributes.pm.value': 10 });
      const stored = await C.storeSpell(blade, spell);
      assert.equal(stored.name, 'Bola de Fogo');
      assert.equal(Number(dancer.system.attributes.pm.value), 10 - stored.pm, 'paga o custo ao guardar');
      assert.equal(C.storedSpell(blade).uuid, spell.uuid);
      assert.include(M.chatEnchantActions(['caster'], { stored: true }).map(a => a.action), 'soltar');
      assert.isNull(await C.storeSpell(blade, spell), 'uma por vez');
      await C.clearStored(blade);
      assert.isNull(C.storedSpell(blade));
    });

    it('melhoria e encanto do mestre: listas do sistema, efeito automático, Forja e preço', async () => {
      const H = await tk('homebrew/homebrew-actions.js');
      await game.settings.set('t20-toolkit', 'homebrew', {
        melhorias: [{ name: 'Rúnica', cats: ['arma'], bonuses: [{ target: 'ataqueArma', value: 1 }, { target: 'margem', value: 1 }] }],
        encantos: [{ name: 'Brilhante', cats: ['armadura'], bonuses: [{ target: 'pericia', skill: 'dipl', value: 2 }], reminder: 'Brilha como uma tocha.' }]
      });
      await waitFor(() => CONFIG.T20.weaponUpgrades['hb-runica'], { what: 'a melhoria do mestre na lista' });
      assert.equal(H.getHomebrew().melhorias[0].id, 'hb-runica');
      assert.equal(CONFIG.T20.armorEnchantments['hb-brilhante'], 'Brilhante');
      assert.notExists(CONFIG.T20.shieldEnchantments['hb-brilhante'], 'só armaduras');
      const fx = CONFIG.T20.upgrades.weapon['hb-runica'];
      assert.deepEqual(fx.changes.map(c => [c.key, c.value]), [['ataque', '1'], ['criticoM', '-1']]);
      assert.isTrue(fx.flags.tormenta20.onuse);
      assert.isTrue(CONFIG.T20.upgrades.armor.leve['hb-brilhante'].transfer);
      assert.include(Fr.upgradesFor('arma').map(u => u.key), 'hb-runica');
      assert.notInclude(Fr.upgradesFor('leve').map(u => u.key), 'hb-runica');
      assert.include(Fo.enchantsFor('leve').map(e => e.key), 'hb-brilhante');
      await sword.update({ 'system.upgrades.melhoria1': 'hb-runica', 'system.enableAutoUpgrades': true });
      assert.equal(price(), 315, 'conta como uma melhoria');
      assert.equal(await Fo.addUpgradeEffects(sword, ['hb-runica']), 1);
      assert.isTrue(sword.effects.some(e => e.flags?.tormenta20?.upgrade === 'hb-runica'), 'efeito no uso da arma');
      await game.settings.set('t20-toolkit', 'homebrew', {});
      await waitFor(() => !CONFIG.T20.weaponUpgrades['hb-runica'], { what: 'tirar a melhoria do mestre' });
      assert.notExists(CONFIG.T20.upgrades.weapon['hb-runica']);
      assert.notInclude(Fr.upgradesFor('arma').map(u => u.key), 'hb-runica');
    });
  describe('Forja: materiais e melhorias de suplemento', function () {
    this.timeout(60000);
    let Fr, MR, CR;
    before(async () => {
      Fr = await tk('fabricacao/forja-rules.js');
      MR = await tk('melhorias/melhorias-rules.js');
      CR = await tk('melhorias/compendio-rules.js');
    });

    it('Penetrante, Potencializador e Multifuncional (chaves do sistema 1.5.015)', () => {
      assert.include(Fr.upgradesFor('arma').map(u => u.key), 'penetrating');
      assert.include(Fr.upgradesFor('esoterico').map(u => u.key), 'enhancer');
      assert.include(Fr.upgradesFor('traje').map(u => u.key), 'multifunctional');
      for (const k of ['penetrating', 'enhancer', 'multifunctional']) assert.exists(CONFIG.T20.weaponUpgrades[k] ?? CONFIG.T20.esotericUpgrades[k] ?? CONFIG.T20.toolUpgrades[k], k);
    });

    it('materiais do Ameaças: preço, "não é vendido" e efeitos fixos', () => {
      for (const k of Object.keys(Fr.MATERIALS)) assert.exists(CONFIG.T20.specialMaterials[k], `chave ${k} no sistema`);
      assert.equal(Fr.materialPrice('silver', 'esoterico'), 400);
      assert.equal(Fr.materialPrice('iron-coral', 'pesada'), 3000);
      assert.isNull(Fr.materialPrice('dragon-leather', 'arma'));
      assert.isTrue(Fr.materialNotSold('razza-chitin', 'pesada'));
      assert.equal(Fr.materialPriceLabel('razza-chitin', 'pesada'), 'não é vendido (3 peças)');
      assert.equal(Fr.forgeQuote({ basePrice: 100, cat: 'pesada', after: { upgrades: ['specialmaterial'], material: 'razza-chitin', enchants: [] } }).price, 400);
      const r = MR.materialChanges('pesada', 'razza-chitin');
      assert.deepEqual(r.actor.map(c => [c.key, c.value]), [['system.pericias.perc.bonus', '5'], ['system.attributes.defesa.bonus', '2']]);
      assert.deepEqual(MR.materialChanges('leve', 'iron-coral').actor.map(c => c.value), ['5']);
      // O resto do Ameaças (p. 399–401) e do JdA p. 312.
      assert.deepEqual(MR.materialChanges('arma', 'razza-chitin').use.map(c => [c.key, c.value, c.mode]), [['dano', 'x', 0]], 'Quitina razza: dados no máximo explodem');
      assert.deepEqual(MR.materialChanges('arma', 'kaiju-plating').use.map(c => c.key), ['passos'], 'Couraça de kaiju: +1 passo');
      assert.equal(MR.materialChanges('pesada', 'kaiju-plating').actor[0].value, '20');
      assert.deepEqual(MR.materialChanges('arma', 'sun-crystal').use.map(c => c.value), ['2[fogo]']);
      const dragon = MR.materialChanges('escudo', 'dragon-leather', { breath: 'fogo' }).actor.map(c => [c.key, c.value]);
      assert.deepEqual(dragon, [['system.attributes.defesa.bonus', '1'], ['system.tracos.resistencias.fogo.value', '10']], 'Couro de dragão: Defesa +1 e redução 10 do sopro');
      assert.lengthOf(MR.materialChanges('escudo', 'dragon-leather').actor, 1, 'sem o sopro escolhido, só a Defesa');
      assert.deepEqual(MR.materialChanges('esoterico', 'dragon-leather').options.map(o => [o.custo, o.changes[0].value]), [['1', 'd*1']]);
      assert.deepEqual(MR.materialChanges('arma', 'silver').options.map(o => [o.spell, o.changes[0].value]), [[false, '2']], 'Prata: opção contra espíritos e mortos-vivos');
      assert.deepEqual(MR.materialChanges('esoterico', 'iron-coral').options.map(o => o.changes[0].value), ['r1']);
      assert.deepEqual(MR.materialItemPatch('pesada', 'monster-hull', { espacos: 5, penalidade: -5, maxAtr: 0 }), { penalidade: -4, maxAtr: 1 }, 'Casco de monstro: penalidade −1 e Destreza 1');
      for (const k of ['kraken-feather', 'rainbow-metal', 'monster-hull']) assert.isNotEmpty(MR.materialNotes('arma', k), `lembrete de ${k}`);
    });

    it('materiais que o sistema não tem (Revista T20, Bestiário, DB, Só Aventuras) entram na aba e na Forja', async () => {
      const A = await tk('melhorias/compendio-actions.js');
      A.addExtraMaterials();
      for (const k of ['bib-aco-sillariano', 'bib-vidro-selentino', 'bib-tixonessica', 'bib-carapaca-de-ankthyr', 'bib-vitarium']) assert.exists(CONFIG.T20.specialMaterials[k], k);
      assert.equal(Fr.materialPrice('bib-tixonessica', 'traje'), 7000);
      assert.isNull(Fr.materialPrice('bib-tixonessica', 'arma'));
      assert.deepEqual(Fr.forgeProblems('traje', { upgrades: ['specialmaterial'], material: 'bib-tixonessica', enchants: [] }), []);
      assert.isTrue(Fr.materialNotSold('bib-aco-sillariano', 'arma'));
      assert.deepEqual(MR.materialChanges('pesada', 'bib-carapaca-de-ankthyr').actor.map(c => c.value), ['2']);
      assert.deepEqual(MR.materialChanges('leve', 'bib-cera-de-abelha-grifo').actor.map(c => [c.key, c.value, c.mode]), [['system.pericias.furt.pda', 'false', 5]], 'Cera de abelha-grifo: Furtividade sem penalidade');
      assert.isTrue(MR.materialChanges('arma', 'bib-vidro-selentino').options[0].skill, 'Vidro selentino: opção em Enganação');
      for (const k of ['bib-hajalbar', 'bib-fio-de-aco', 'bib-goradio']) assert.isNotEmpty(MR.materialNotes('arma', k), `lembrete de ${k}`);
    });

    it('lê melhorias e encantos do texto da Biblioteca', () => {
      const farpada = CR.parseCompendiumAugment({ name: 'Farpada (melhoria)', system: { description: { value: '<p><strong>Melhoria para armas de corte ou perfuração.</strong> Fica sangrando. Pré-requisito: cruel.</p><p><em>Nova melhoria.</em></p>' } } });
      assert.equal(farpada.id, 'bib-farpada');
      assert.deepEqual(farpada.cats, ['arma']);
      assert.deepEqual(farpada.requires.all, ['cruel']);
      const punhal = CR.parseCompendiumAugment({ name: 'Punhal (melhoria de munição)', system: { description: { value: '<p><strong>Melhoria para munições (flechas ou virotes).</strong> x</p>' } } });
      assert.deepInclude(punhal, { id: 'bib-punhal', name: 'Punhal', cats: ['arma'] });
      assert.deepEqual(CR.parseCompendiumAugment({ name: 'Abafador (encanto)', system: { description: { value: '<p><strong>Encanto para esotéricos.</strong> x</p>' } } }).cats, ['esoterico']);
      assert.deepEqual(CR.parseCompendiumAugment({ name: 'Ligeiro (encanto)', system: { description: { value: '<p><strong>Encanto para acessórios.</strong> x</p>' } } }).cats, ['acessorio']);
      const req = CR.resolveRequires(CR.parseRequires('banhado a ouro ou cravejado de gemas'), [{ key: 'golden', label: 'Banhado a Ouro' }, { key: 'gems', label: 'Cravejado de Gemas' }]);
      assert.deepEqual(req.oneOf, ['golden', 'gems']);
      assert.equal(CR.missingRequirement('bib-x', req, ['bib-x'], k => k), 'bib-x exige golden ou gems.');
    });

    it('melhorias e encantos da Biblioteca com botão: quem tem e em que item', async () => {
      const AR = await tk('melhorias/ativacoes-rules.js'), E = await tk('melhorias/efeitos-rules.js');
      const keys = (cat, st) => AR.activationsFor(cat, st).map(a => a.key);
      assert.deepEqual(keys('pesada', { upgrades: ['bib-reforjado', 'bib-injetora', 'bib-prudente'], enchants: ['bib-anulador', 'bib-estigio'] }), ['bib-anulador', 'bib-estigio', 'bib-reforjado', 'bib-injetora', 'bib-prudente']);
      assert.include(AR.ACTIVATIONS['bib-estigio'], { pm: 5, por: 'cena', levanta: 1 });
      assert.include(AR.ACTIVATIONS['bib-anulador'], { porCirculo: 3, por: 'rodada' });
      assert.equal(E.itemUpgradePatch('acessorio', { enchants: ['bib-compacto'] }, { espacos: 2 }).espacos, 0, 'Compacto');
      const bonus = upgrades => E.fixedUpgradeChanges('enhanced', { skill: 'cura', upgrades })[0].value;
      assert.deepEqual([[], ['bib-magistral'], ['bib-magistral', 'bib-obra-prima']].map(bonus), ['1', '2', '3']);
    });

    it('Estígio: só com 0 PV ou menos, gasta 5 PM, deixa com 1 PV e vale uma vez por cena', async () => {
      const AT = await tk('melhorias/ativacoes.js');
      const actor = await makeActor('Estígio', { items: [classData('Guerreiro', 5)] });
      const [armor] = await addItems(actor, [{ name: 'Couro Estígio', type: 'equipamento', system: { tipo: 'leve', equipado: 1, enableAutoUpgrades: true, upgrades: { encanto1: 'bib-estigio' } } }]);
      await actor.update({ 'system.attributes.pm.value': 10, 'system.attributes.pv.value': 5 });
      assert.isFalse(await AT.activateEnchant(armor, 'bib-estigio'), 'ainda de pé');
      const pm = Number(actor.system.attributes.pm.value);
      await actor.update({ 'system.attributes.pv.value': 0 });
      assert.isTrue(await AT.activateEnchant(armor, 'bib-estigio'));
      assert.equal(actor.system.attributes.pv.value, 1);
      assert.equal(actor.system.attributes.pm.value, pm - 5);
      await actor.update({ 'system.attributes.pv.value': 0 });
      assert.isFalse(await AT.activateEnchant(armor, 'bib-estigio'), 'segunda vez na cena');
    });

    it('Injetora guarda uma dose e a devolve pronta para usar', async () => {
      const J = await tk('melhorias/injetora.js');
      const actor = await makeActor('Injetora', {});
      const [armor, potion] = await addItems(actor, [{ name: 'Couro', type: 'equipamento', system: { tipo: 'leve', equipado: 1 } }, { name: 'Bálsamo', type: 'consumivel', system: { tipo: 'potion', qtd: 2 } }]);
      await J.loadInjector(armor, potion);
      assert.equal(J.injectorDose(armor).name, 'Bálsamo');
      assert.equal(Number(potion.system.qtd), 1);
      const item = await J.takeInjectorDose(armor);
      assert.equal(item.id, potion.id);
      assert.equal(Number(potion.system.qtd), 2);
      assert.isNull(J.injectorDose(armor));
    });

    it('Medalhão de Lena cura 100 PV ao cair, uma vez por dia (JdA p. 345); demora de uso é lida do texto', async () => {
      const L = await tk('melhorias/acessorios.js');
      const actor = await Actor.create({ name: 'Teste Lena', type: 'character' });
      try {
        await actor.createEmbeddedDocuments('Item', [{ name: 'Medalhão de Lena', type: 'equipamento', system: { equipado: 1 } }]);
        const max = actor.system.attributes.pv.max;
        await actor.update({ 'system.attributes.pv.value': max });
        assert.isNull(await L.lenaRescue(actor, max), 'sem queda não há uso');
        assert.equal(L.wearDelay('Você recebe +5 PM (somente após um dia de uso).'), 'dia');
        assert.equal(L.wearDelay('Os efeitos só se ativam após uma semana de uso.'), 'semana');
        assert.equal(L.wearDelay('Só funciona uma vez por dia.'), '');
      } finally { await actor.delete(); }
    });

    it('com a Biblioteca ativa, as melhorias e encantos de Heróis entram na aba e na Forja', async function () {
      if (!game.modules.get('biblioteca-de-arton')?.active) this.skip();
      const A = await tk('melhorias/compendio-actions.js');
      const n = await A.loadCompendiumAugments();
      assert.isAtLeast(n, 60);
      assert.exists(CONFIG.T20.weaponUpgrades['bib-farpada']);
      assert.exists(CONFIG.T20.weaponEnchantments['bib-alvorada']);
      assert.exists(CONFIG.T20.armorEnchantments['bib-egide']);
      assert.lengthOf(Fr.compendiumEnchantsFor('esoterico'), 26, 'encantos para esotéricos de Heróis p. 260');
      assert.includeMembers(Fr.compendiumEnchantsFor('traje').map(e => e.key), ['bib-aconchegante', 'bib-compacto', 'bib-ligeiro']);
      assert.include(Fr.forgeProblems('arma', { upgrades: ['bib-farpada'], material: '', enchants: [] }).join(' '), 'Farpada exige');
      assert.deepEqual(Fr.forgeProblems('arma', { upgrades: ['bib-farpada', 'cruel'], material: '', enchants: [] }), []);
    });

    it('encantos para esotéricos e acessórios (Heróis p. 260 e 262) ficam só na Forja, com preço de item mágico', () => {
      const parse = (name, alvo, extra = '') => CR.parseCompendiumAugment({ name: `${name} (encanto)`, system: { description: { value: `<p><strong>Encanto para ${alvo}.</strong> x${extra}</p>` } } });
      const T20 = { weaponEnchantments: {} };
      const out = MR.applyCompendiumAugments(T20, [parse('Bélico', 'esotéricos'), parse('Implacável', 'esotéricos', ' Pré-requisito: outro encanto.'), parse('Ajudante', 'acessórios'), parse('Ligeiro', 'acessórios')]);
      assert.notExists(T20.esotericEnchantments, 'o sistema não tem lista de encantos de esotérico');
      Fr.setCompendiumEnchants(out.forgeEnchants);
      Fr.setCompendiumEnchantRequires(out.enchantRequires);
      try {
        assert.sameMembers(Fr.compendiumEnchantsFor('esoterico').map(e => e.key), ['bib-belico', 'bib-implacavel']);
        assert.sameMembers(Fr.compendiumEnchantsFor('ferramenta').map(e => e.key), ['bib-ajudante', 'bib-ligeiro']);
        assert.sameMembers(Fr.compendiumEnchantsFor('traje').map(e => e.key), ['bib-ligeiro'], 'Ajudante é só para ferramenta');
        assert.deepEqual(Fr.forgeProblems('esoterico', { upgrades: [], material: '', enchants: ['bib-belico'] }), []);
        assert.include(Fr.forgeProblems('esoterico', { upgrades: [], material: '', enchants: ['bib-implacavel'] }).join(' '), 'exige outr');
        const q = Fr.forgeQuote({ basePrice: 100, cat: 'esoterico', baseDC: 20, after: { upgrades: [], material: '', enchants: ['bib-belico'] } });
        assert.equal(q.price, 18100);
        assert.equal(q.dc, 30);
        assert.equal(q.pm, 1);
      } finally {
        Fr.setCompendiumEnchants([]);
        Fr.setCompendiumEnchantRequires({});
      }
    });
  });
  });
}
