/**
 * Janelas de diálogo do Toolkit (confirmar, perguntar, testes): DialogV2 com o visual das outras janelas.
 * As classes t20tk-shell t20tk-dialog ligam as cores e o layout de styles/toolkit-engenhocas.css, e o tema
 * (claro/escuro e preset) é pintado a cada render. wait/confirm/prompt de DialogV2 criam `new this()`,
 * então toolkitDialog().confirm(...) já sai com o visual do Toolkit.
 */
import { getToolkitTheme, paintTheme } from './theme-controller.js';

let cached = null;

/** Subclasse de DialogV2 com o visual do Toolkit (criada na primeira chamada, quando o Foundry já carregou). */
export function toolkitDialog() {
  const Base = globalThis.foundry?.applications?.api?.DialogV2;
  if (!Base) return Base;
  if (cached?.base === Base) return cached.cls;
  class ToolkitDialog extends Base {
    static DEFAULT_OPTIONS = { classes: ['t20tk-shell', 't20tk-dialog'] };

    /**
     * DialogV2 troca um retorno null do botão pelo nome da ação ("cancel"), e quem chamou recebia um texto no lugar
     * de null (Cancelar dava erro). Aqui volta o que o próprio botão devolveu.
     */
    static async wait(options = {}) {
      const result = await super.wait(options);
      const buttons = Array.isArray(options.buttons) ? options.buttons : [];
      const button = typeof result === 'string' ? buttons.find(b => b.action === result && typeof b.callback === 'function') : null;
      return button ? null : result;
    }

    /** "Sim" e "Não" também quando o Foundry está em outro idioma: as perguntas do Toolkit são em português. */
    static confirm({ yes = {}, no = {}, ...options } = {}) {
      return super.confirm({ yes: { label: 'Sim', ...yes }, no: { label: 'Não', ...no }, ...options });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      paintTheme(getToolkitTheme());
    }
  }
  cached = { base: Base, cls: ToolkitDialog };
  return ToolkitDialog;
}
