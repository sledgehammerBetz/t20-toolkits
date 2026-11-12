/**
 * Visual do Figma (página "Chat") nos cartões de item do Tormenta20 e nos cartões do Toolkit: cabeçalho com ícone
 * redondo e título em Cinzel, rolagens com o total num quadro, botões de dano no padrão das janelas.
 * Só CSS (styles/toolkit-chat.css, sob body.t20tk-chat-skin); escolha de cada usuário. A cor de destaque segue o
 * preset do Toolkit (o pergaminho do chat é sempre claro, então vale a cor do modo claro).
 */
import { MODULE_ID } from '../../constants.js';
import { TOOLKIT_PRESETS, getToolkitPreset } from './theme-controller.js';

export const CHAT_SKIN_SETTING = 'chatVisual';
const BODY_CLASS = 't20tk-chat-skin';

export function chatSkinEnabled({ gameRef = globalThis.game } = {}) {
  try { return gameRef?.settings?.get?.(MODULE_ID, CHAT_SKIN_SETTING) !== false; } catch { return true; }
}

/** Liga ou desliga o visual e passa a cor do preset para o chat. */
export function paintChatSkin({ doc = globalThis.document, enabled = chatSkinEnabled(), preset = getToolkitPreset() } = {}) {
  const body = doc?.body;
  if (!body) return false;
  body.classList.toggle(BODY_CLASS, !!enabled);
  const p = TOOLKIT_PRESETS.find(x => x.id === preset) ?? TOOLKIT_PRESETS[0];
  body.style.setProperty('--t20tk-chat-accent', p.swatch[0]);
  return !!enabled;
}

export function registerChatSkinSetting({ gameRef = globalThis.game } = {}) {
  gameRef?.settings?.register?.(MODULE_ID, CHAT_SKIN_SETTING, {
    name: 'Visual do Toolkit no chat',
    hint: 'Cartões de ataque, magia e poder do sistema e os do Toolkit no desenho do Toolkit (cor do preset escolhido em Aparência). Escolha de cada usuário.',
    scope: 'client', config: true, type: Boolean, default: true,
    onChange: value => paintChatSkin({ enabled: value })
  });
}
