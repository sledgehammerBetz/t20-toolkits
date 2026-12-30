/**
 * Visual do Figma no chat (página "Chat"): liga e desliga pela configuração e segue a cor do preset.
 */
import { tk, makeActor, itemData, cleanup, waitFor } from '../helpers.js';

export function chatBatch(context) {
  const { describe, it, assert, before, after } = context;

  describe('Visual do chat', function () {
    this.timeout(20000);
    let S, enabled, preset;
    before(async () => {
      S = await tk('ui/chat-skin.js');
      enabled = game.settings.get('t20-toolkit', 'chatVisual');
      preset = game.settings.get('t20-toolkit', 'preset');
    });
    after(async () => {
      await game.settings.set('t20-toolkit', 'chatVisual', enabled);
      await game.settings.set('t20-toolkit', 'preset', preset);
      await cleanup();
    });

    it('configuração liga e desliga a classe no body', async () => {
      await game.settings.set('t20-toolkit', 'chatVisual', false);
      assert.isFalse(document.body.classList.contains('t20tk-chat-skin'));
      await game.settings.set('t20-toolkit', 'chatVisual', true);
      assert.isTrue(document.body.classList.contains('t20tk-chat-skin'));
    });

    it('cor de destaque segue o preset (modo claro)', async () => {
      const { chatCard } = await tk('ui/chat.js');
      const box = document.createElement('div');
      box.innerHTML = chatCard({ tool: 'mesa', title: 'X' });
      document.body.append(box);
      try {
        const header = box.querySelector('.t20tk-chat header');
        await game.settings.set('t20-toolkit', 'preset', 'joia');
        assert.equal(document.body.dataset.t20tkPreset, 'joia');
        assert.equal(getComputedStyle(header).borderBottomColor, 'rgb(31, 61, 132)', 'A Joia da Alma no claro (#1f3d84)');
        await game.settings.set('t20-toolkit', 'preset', 'tormenta20');
        assert.equal(getComputedStyle(header).borderBottomColor, 'rgb(14, 95, 116)', 'Tormenta20 no claro (#0e5f74)');
      } finally { box.remove(); }
    });

    it('cartões do Toolkit mantêm o tom de sucesso, aviso e erro', async () => {
      const { chatCard } = await tk('ui/chat.js');
      const box = document.createElement('div');
      box.innerHTML = chatCard({ tool: 'mesa', title: 'X', tone: 'success' }) + chatCard({ tool: 'mesa', title: 'Y' });
      document.body.append(box);
      try {
        const [ok, info] = box.querySelectorAll('.t20tk-chat header');
        assert.notEqual(getComputedStyle(ok).borderBottomColor, getComputedStyle(info).borderBottomColor, 'sucesso não vira a cor do preset');
        assert.equal(getComputedStyle(info).borderBottomColor, 'rgb(14, 95, 116)', 'info segue o preset (Tormenta20)');
      } finally { box.remove(); }
    });

    it('cartão de ataque do sistema: total em quadro e botões de dano visíveis', async () => {
      const actor = await makeActor('Chat', { attrs: { for: 2 }, items: [itemData('Espada Longa', { type: 'arma' })] });
      const before = new Set(game.messages.keys());
      await actor.items.find(i => i.type === 'arma').roll({ configureDialog: false });
      const msg = await waitFor(() => game.messages.contents.find(m => !before.has(m.id) && m.content?.includes('chat-card')), { what: 'o cartão de ataque' });
      const pop = new foundry.applications.sidebar.apps.ChatPopout({ message: msg });
      await pop.render(true);
      try {
        const card = await waitFor(() => pop.element?.querySelector('.tormenta20.chat-card'), { what: 'o cartão no chat' });
        const total = card.querySelector('.dice-total');
        assert.equal(getComputedStyle(total).borderTopStyle, 'solid', 'total num quadro');
        const btn = card.querySelector('.dice-btn');
        assert.ok(btn, 'cartão com botões de dano');
        assert.equal(getComputedStyle(btn).visibility, 'visible', 'botões de dano sempre à mostra');
        assert.equal(getComputedStyle(card.querySelector('.card-header img')).borderTopLeftRadius, '999px');
        S.paintChatSkin({ enabled: false });
        assert.notEqual(getComputedStyle(card.querySelector('.card-header img')).borderTopLeftRadius, '999px', 'desligado volta ao sistema');
      } finally {
        S.paintChatSkin();
        await pop.close({ animate: false });
      }
    });
  });
}
