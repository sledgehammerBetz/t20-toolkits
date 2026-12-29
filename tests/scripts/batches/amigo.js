/**
 * Melhor amigo do Treinador (Heróis de Arton): regras puras, criar a ficha, acompanhar nível e Carisma, PM do
 * treinador, parceiro, truques, Direcionar, Amigo Protetor e o treinador atordoado quando o amigo morre.
 * Precisa da Biblioteca de Arton; sem ela, só as regras puras rodam.
 */
import { makeActor, classData, addItems, cleanup, tk, waitFor, wait, openApp } from '../helpers.js';

const MODULE_ID = 't20-toolkit';
const power = name => ({ name, type: 'poder', system: { tipo: 'classe', subtipo: 'Treinador', description: { value: '' } } });

export function amigoBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Melhor amigo', function () {
    this.timeout(40000);
    let R, A, G, treinador, amigo;
    const pv = a => Number(a.system.attributes.pv.value), pm = a => Number(a.system.attributes.pm.value);
    const partner = () => [...treinador.effects].filter(e => e.flags?.[MODULE_ID]?.amigoParceiro);
    const draft = { name: 'Trovão', type: 'monstro', size: 'gra', damage: 'corte', partner: 'guardiao', skills: ['fort', 'luta', 'refl'], tricks: ['sopro', 'feroz', 'protetor'], choices: { sopro: { energia: 'fogo' } } };

    before(async function () {
      R = await tk('amigo/amigo-rules.js');
      A = await tk('amigo/amigo-actions.js');
      G = await tk('core/socket.js');
      if (!A.heroPack()) return;
      treinador = await makeActor('Treinadora', { attrs: { car: 3 }, items: [await classData('Treinador', 5)] });
      await addItems(treinador, [power('Petisco Merecido')]);
      await treinador.update({ 'system.attributes.pm.value': 12, 'system.attributes.pv.value': 10 });
      amigo = await fromUuid(await G.gmCall('amigo.criar', { trainer: treinador.uuid, draft }));
      await waitFor(() => partner().length > 0, { what: 'o bônus de parceiro' });
    });
    after(cleanup);
    const need = ctx => { if (!amigo) ctx.skip(); };

    it('truques por nível, pré-requisitos e CD (regras puras)', () => {
      assert.deepEqual([1, 4, 7, 20].map(l => R.trickLimit(l)), [2, 3, 4, 8]);
      assert.equal(R.trickLimit(11, { intensive: true }), 7);
      assert.include(R.trickMissing(R.trickById('mestre'), { level: 11 }), 'Amigo Veterano');
      assert.include(R.trickMissing(R.trickById('anatomia'), { level: 5, type: 'construto' }), 'só na criação');
      assert.equal(R.dcBonus({ trainerLevel: 5, trainerCar: 3, friendLevel: 5, friendCar: 0 }), 3);
      assert.deepEqual(R.protectorSplit(9), { back: 4, friend: 4 });
      assert.equal(R.trickOfName('Sopro (fogo)')?.id, 'sopro');
    });

    it('a ficha nasce com nível, atributos e PV certos', function () {
      need(this);
      assert.equal(amigo.system.attributes.nivel.value, 5);
      assert.deepEqual(['for', 'des', 'con', 'sab', 'int'].map(k => amigo.system.atributos[k].value), [2, 2, 1, 1, -4]);
      assert.equal(amigo.system.attributes.pv.max, 37);
      assert.equal(pv(amigo), 37);
      assert.lengthOf(A.weaponsOf(amigo), 2);
    });

    it('mostra e gasta os PM do treinador', async function () {
      need(this);
      const antes = pm(treinador);
      assert.equal(pm(amigo), antes);
      await amigo.spendMana(2, 0, false);
      assert.equal(pm(treinador), antes - 2);
      assert.equal(pm(amigo), antes - 2);
    });

    it('acompanha o nível do treinador', async function () {
      need(this);
      await treinador.items.find(i => i.type === 'classe').update({ 'system.niveis': 7 });
      await waitFor(() => amigo.system.attributes.nivel.value === 7, { what: 'o amigo subir de nível' });
    });

    it('longe, o bônus de parceiro sai', async function () {
      need(this);
      await A.setNear(amigo, false);
      await waitFor(() => partner().length === 0, { what: 'o bônus sair' });
      await A.setNear(amigo, true);
      await waitFor(() => partner().length > 0, { what: 'o bônus voltar' });
    });

    it('aprender e esquecer um truque', async function () {
      need(this);
      const con = amigo.system.atributos.con.value;
      const item = await A.learnTrick(amigo, 'condicionamento', { force: true, choice: { dois: 'con', um: 'for' } });
      await waitFor(() => amigo.system.atributos.con.value === con + 2, { what: '+2 em Constituição' });
      await A.forgetTrick(amigo, item.id);
      await waitFor(() => amigo.system.atributos.con.value === con, { what: 'a Constituição voltar' });
    });

    it('Direcionar e Amigo Protetor gastam os PM do treinador', async function () {
      need(this);
      await treinador.update({ 'system.attributes.pm.value': 12, 'system.attributes.pv.value': 10 });
      await A.direct(amigo, { attack: true });
      assert.equal(pm(treinador), 10);
      const antes = pv(amigo);
      await A.react({ kind: 'protetor', friend: amigo.uuid, loss: 9 });
      assert.equal(pm(treinador), 8);
      assert.equal(pv(treinador), 14);
      assert.equal(pv(amigo), antes - 4);
    });

    it('a janela abre com o amigo', async function () {
      need(this);
      const { openAmigo } = await tk('amigo/amigo-app.js');
      const app = await openApp(() => openAmigo({ actor: amigo }));
      assert.equal(app.actor.id, treinador.id);
      assert.ok(app.element.querySelector('[data-action="palDirect"]'));
      await app.close();
    });

    it('o amigo morre e o treinador fica atordoado', async function () {
      need(this);
      await amigo.toggleStatusEffect('morto', { active: true });
      await waitFor(() => treinador.statuses.has('atordoado'), { what: 'o treinador atordoado' });
      await wait(300);
      assert.lengthOf(partner(), 0);
    });
  });
}
