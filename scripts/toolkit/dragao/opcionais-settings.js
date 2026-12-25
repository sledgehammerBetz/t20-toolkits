/** Configuração de mundo das regras opcionais da Dragão Brasil. Fica à parte porque é registrada no `init`. */
import { MODULE_ID } from '../../constants.js';

export const REPUTATION_SETTING = 'reputacao';

export function registerOpcionaisSettings() {
  game.settings.register(MODULE_ID, REPUTATION_SETTING, { name: 'Reputação do grupo', scope: 'world', config: false, type: Array, default: [] });
}
