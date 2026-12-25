/** Configurações de mundo das regras de campanha. Ficam à parte porque são registradas no `init`. */
import { MODULE_ID } from '../../constants.js';

export const COUNTERS_SETTING = 'contadores';
export const BASE_POOL_SETTING = 'pmDaBase';
export const LEADER_SETTING = 'liderDoGrupo';
export const ORGS_SETTING = 'organizacoes';
export const CUSTOM_HAZARDS = 'perigosProprios';
export const CITY_SETTING = 'candehssa';

export function registerCampanhaSettings() {
  game.settings.register(MODULE_ID, COUNTERS_SETTING, { name: 'Contadores da aventura', scope: 'world', config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, BASE_POOL_SETTING, { name: 'PM da base', scope: 'world', config: false, type: Object, default: {} });
  game.settings.register(MODULE_ID, LEADER_SETTING, { name: 'Líder do grupo', scope: 'world', config: false, type: String, default: '' });
  game.settings.register(MODULE_ID, ORGS_SETTING, { name: 'Organizações', scope: 'world', config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, CUSTOM_HAZARDS, { name: 'Perigos próprios', scope: 'world', config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, CITY_SETTING, { name: 'Candeh’ssa', scope: 'world', config: false, type: Object, default: {} });
}
