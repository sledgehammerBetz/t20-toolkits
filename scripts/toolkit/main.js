import { registerAtalhosSettings, installAtalhos } from './atalhos/atalhos-actions.js';
import { installGrupoPasta } from './atalhos/grupo-pasta.js';
import { installCriar } from './lugares/criar.js';
import { registerFichaBotoesSetting, installFichaBotoes } from './atalhos/ficha-botoes.js';
import { registerPlaceSheet } from './core/actor-store.js';
import { TOOLKIT_FEATURES } from './features.js';
import { MODULE_ID } from '../constants.js';
import { readGrimorio } from './grimorio/grimorio-state.js';
import { RegrasApp, openRegras, registerSetupSetting, maybeOpenSetup } from './regras/regras-app.js';
import { registerTableRulesSetting, getTableRules } from './core/table-rules.js';
import { registerCastingGuardSetting, installCastingGuard } from './grimorio/casting-guard.js';
import { registerGrimorioItemSetting, installGrimorioItem } from './grimorio/grimorio-item.js';
import { casterContext } from './core/caster-context.js';
import { installToolkitSheetButton } from './sheet-button.js';
import { registerDirectUseSetting, installDirectUse } from './engenhocas/direct-use.js';
import { registerPoderesSetting } from './poderes/poderes-actions.js';
import { registerLojaSetting } from './loja/loja-actions.js';
import { registerBarra, installBarra } from './barra/barra.js';
import { registerDiario, installDiario } from './diario/diario-actions.js';
import { registerFaixa, installFaixa } from './combate/faixa.js';
import { registerGrupoSetting } from './grupo/grupo-actions.js';
import { registerEncontrosSetting } from './encontros/encontros-actions.js';
import { registerBasesActions } from './bases/bases-actions.js';
import { registerNegociosSetting, migrateBusinesses } from './negocios/negocios-actions.js';
import { registerDominiosSetting, migrateDomains } from './dominios/dominios-actions.js';
import { registerHomebrewSetting, applyHomebrew } from './homebrew/homebrew-actions.js';
import { installSocket } from './core/socket.js';
import { registerEventsSettings, installEvents } from './core/events.js';
import { registerOpcionaisSettings } from './dragao/opcionais-settings.js';
import { registerCampanhaSettings } from './campanha/campanha-settings.js';
import { registerTestesSettings, installTestes } from './testes/testes-actions.js';
import { registerCondicoesSettings, installCondicoes } from './condicoes/condicoes-actions.js';
import { installAcumulo } from './combate/acumulo-actions.js';
import { installEncouracado } from './distincoes/encouracado.js';
import { registerDanoSettings, installDano } from './combate/dano-actions.js';
import { registerAtaquesSettings, installAtaques } from './ataques/ataques-actions.js';
import { registerMagiasSettings, installMagias } from './magias/magias-actions.js';
import { registerRegistroSettings } from './poderes/registro.js';
import { registerMestreSettings, installMestre } from './mestre/mestre-actions.js';
import { registerMissasSettings, installMissas } from './missas/missas-actions.js';
import { registerTemporariosSettings, installTemporarios } from './core/temporarios.js';
import { registerOriginTagSetting, installOriginTags } from './planner/origin-tags.js';
import { registerFichaSettings, registerFichaSheet } from './ficha/ficha-sheet.js';
import { migrateLegacyWorldSettings, LEGACY_MODULE_ID } from './core/settings-migration.js';

import { createApi } from './api.js';
import { registerChatSkinSetting, paintChatSkin } from './ui/chat-skin.js';
import { registerToolkitThemeSetting, getToolkitTheme, setToolkitTheme, getToolkitPreset, setToolkitPreset, openAppearance, migrateOldPreset, paintTheme } from './ui/theme-controller.js';
import { installErrorLog, registerBetaSettings, openReport, diagnostics, errorLog, betaWelcome } from './beta.js';

// As janelas só são carregadas quando alguém abre a ferramenta (api.js): quem entra no mundo baixa só o necessário.
const reloadCompendiums = () => Promise.all([
  import('./core/spells/spell-catalog.js').then(m => m.getSpellCatalog({ refresh: true })),
  import('./core/spell-index.js').then(m => m.refreshCompendiumIndex())
]);
/** Botão nas Configurações do módulo que só chama uma função. O Foundry pede uma classe de janela. */
const launcher = open => class extends foundry.applications.api.ApplicationV2 {
  async render() { await open(); return this; }
};

if (globalThis.Hooks?.once) {
  installErrorLog();
  Hooks.once('init',()=>{
    registerBetaSettings();
    registerToolkitThemeSetting();
    registerChatSkinSetting();
    registerEventsSettings();
    registerTestesSettings();
    registerCondicoesSettings();
    registerDanoSettings();
    registerAtaquesSettings();
    registerMagiasSettings();
    registerRegistroSettings();
    registerMestreSettings();
    registerAtalhosSettings();
    registerFichaBotoesSetting();
    registerMissasSettings();
    registerTemporariosSettings();
    registerCastingGuardSetting();
    registerGrimorioItemSetting();
    registerTableRulesSetting();
    registerOpcionaisSettings();
    registerCampanhaSettings();
    registerSetupSetting();
    registerDirectUseSetting();
    registerPoderesSetting();
    registerLojaSetting();
    registerGrupoSetting();
    registerEncontrosSetting();
    registerBasesActions();
    registerNegociosSetting();
    registerDominiosSetting();
    registerHomebrewSetting();
    registerOriginTagSetting();
    registerFichaSettings();
    registerBarra();
    registerFaixa();
    registerDiario();
    game.settings.registerMenu?.(MODULE_ID, 'tableRulesMenu', { name: 'Regras da mesa', label: 'Abrir Regras da mesa', hint: 'Regras opcionais dos livros e homebrews (atributos, raças e devoções abertas, complicações, idade, origens, distinções) e ferramentas de Mesa (rerolar, Desfazer dano, prévia, régua de alcance).', icon: 'fa-solid fa-scale-balanced', type: RegrasApp, restricted: true });
    game.settings.registerMenu?.(MODULE_ID, 'appearanceMenu', { name: 'Aparência do Toolkit', label: 'Abrir Aparência', hint: 'Cores, modo claro ou escuro e tamanho das janelas. Também fica na paleta do cabeçalho de cada ferramenta.', icon: 'fa-solid fa-palette', type: launcher(openAppearance), restricted: false });
    game.settings.registerMenu?.(MODULE_ID, 'reportMenu', { name: 'Relatar problema', label: 'Relatar problema', hint: 'Monta o relato com as versões, os módulos ativos e os erros recentes, pronto para copiar.', icon: 'fa-solid fa-triangle-exclamation', type: launcher(openReport), restricted: false });
    globalThis.game.t20Toolkit=createApi({
      features:TOOLKIT_FEATURES, casterContext, reloadCompendiums, readGrimorio,
      openRegras, setupRegras:()=>openRegras({setup:true}), getTableRules:()=>getTableRules(),
      getToolkitTheme, setToolkitTheme, getToolkitPreset, setToolkitPreset, openAppearance, openReport, diagnostics:(o={})=>diagnostics(o), errorLog
    });
    installToolkitSheetButton(game.t20Toolkit);
  });
  Hooks.once('setup',()=>{
    // Eventos primeiro: o portão de uso de item (Item#roll) e as leituras do chat valem para tudo que vem depois.
    installEvents(); installCastingGuard(); installDirectUse();
    try { installGrimorioItem(); } catch(error) { console.error('[T20 Toolkit] Grimório:',error); }
    try { installTestes(); } catch(error) { console.error('[T20 Toolkit] Testes:',error); }
    try { installCondicoes(); } catch(error) { console.error('[T20 Toolkit] Condições:',error); }
    try { installEncouracado(); } catch(error) { console.error('[T20 Toolkit] Encouraçado:',error); }
    try { installAcumulo(); } catch(error) { console.error('[T20 Toolkit] Acúmulo:',error); }
    try { installDano(); } catch(error) { console.error('[T20 Toolkit] Dano:',error); }
    try { installAtaques(); } catch(error) { console.error('[T20 Toolkit] Ataques:',error); }
    try { installMagias(); } catch(error) { console.error('[T20 Toolkit] Magias:',error); }
    try { installMestre(); } catch(error) { console.error('[T20 Toolkit] Painel do Mestre:',error); }
    try { installFichaBotoes(); } catch(error) { console.error('[T20 Toolkit] Botões na ficha:',error); }
    try { installCriar(); } catch(error) { console.error('[T20 Toolkit] Criar ator:',error); }
    try { installGrupoPasta(); } catch(error) { console.error('[T20 Toolkit] Pasta do grupo:',error); }
    try { installAtalhos(); } catch(error) { console.error('[T20 Toolkit] Atalhos:',error); }
    try { installMissas(); } catch(error) { console.error('[T20 Toolkit] Missas:',error); }
    try { installTemporarios(); } catch(error) { console.error('[T20 Toolkit] Temporários:',error); }
    import('./fabricacao/fabricacao-actions.js').then(m=>m.installFabricacao()).catch(error=>console.error('[T20 Toolkit] Fabricação:',error));
    import('./fabricacao/forja-actions.js').then(m=>m.installForja()).catch(error=>console.error('[T20 Toolkit] Forja:',error));
    import('./mestre/lugares-actions.js').then(m=>m.installLugares()).catch(error=>console.error('[T20 Toolkit] Lugares:',error));
    import('./devocao/ascensao-actions.js').then(m=>m.installAscensao()).catch(error=>console.error('[T20 Toolkit] Ascensão:',error));
    import('./devocao/devocao-actions.js').then(m=>m.installDevocao()).catch(error=>console.error('[T20 Toolkit] Devoção:',error));
    import('./perigos/perigos-actions.js').then(m=>m.installPerigos()).catch(error=>console.error('[T20 Toolkit] Perigos:',error));
    import('./fabricacao/ajudas-actions.js').then(m=>m.installAjudas()).catch(error=>console.error('[T20 Toolkit] Ajudas entre aventuras:',error));
    import('./fabricacao/entreaventuras-actions.js').then(m=>m.installEntreAventuras()).catch(error=>console.error('[T20 Toolkit] Tempo entre aventuras:',error));
    import('./melhorias/melhorias-actions.js').then(m=>m.installMelhorias()).catch(error=>console.error('[T20 Toolkit] Melhorias:',error));
    import('./mestre/maldicoes-actions.js').then(m=>m.installMaldicoes()).catch(error=>console.error('[T20 Toolkit] Maldições:',error));
    import('./combate/dano-ferramentas.js').then(m=>m.installDanoFerramentas()).catch(error=>console.error('[T20 Toolkit] Defesas:',error));
    import('./golpe/golpe-actions.js').then(m=>m.installGolpe()).catch(error=>console.error('[T20 Toolkit] Golpe Pessoal:',error));
    import('./poderes/poderes-actions.js').then(m=>m.installPoderes()).catch(error=>console.error('[T20 Toolkit] Poderes:',error));
    import('./distincoes/distincoes-actions.js').then(m=>m.installDistincoes()).catch(error=>console.error('[T20 Toolkit] Distinções:',error));
    import('./poderes/efeitos-actions.js').then(m=>m.installEfeitosAutomaticos()).catch(error=>console.error('[T20 Toolkit] Poderes automáticos:',error));
    import('./amigo/amigo-actions.js').then(m=>m.installAmigo()).catch(error=>console.error('[T20 Toolkit] Melhor amigo:',error));
    import('./poderes/grupo-actions.js').then(m=>m.installPoderesGrupo()).catch(error=>console.error('[T20 Toolkit] Poderes de grupo:',error));
    import('./distincoes/calculados-actions.js').then(m=>m.installCalculados()).catch(error=>console.error('[T20 Toolkit] Efeitos calculados:',error));
    import('./mesa/mesa-actions.js').then(m=>m.installMesa()).catch(error=>console.error('[T20 Toolkit] Mesa:',error));
    import('./negocios/negocios-actions.js').then(m=>m.installNegocios()).catch(error=>console.error('[T20 Toolkit] Negócios:',error));
    import('./dominios/dominios-actions.js').then(m=>m.installDominios()).catch(error=>console.error('[T20 Toolkit] Domínios:',error));
    import('./core/library-items.js').then(m=>m.installLibrary()).catch(error=>console.error('[T20 Toolkit] Biblioteca:',error));
    import('./bases/bases-actions.js').then(m=>m.installBases()).catch(error=>console.error('[T20 Toolkit] Bases:',error));
    import('./combate/criticos-actions.js').then(m=>m.installCriticos()).catch(error=>console.error('[T20 Toolkit] Críticos:',error));
    try { installBarra(); } catch(error) { console.error('[T20 Toolkit] Barra do personagem:',error); }
    try { installDiario(); } catch(error) { console.error('[T20 Toolkit] Diário:',error); }
    try { installFaixa(); } catch(error) { console.error('[T20 Toolkit] Faixa do combate:',error); }
    import('./viagem/viagem-actions.js').then(m=>m.installViagem()).catch(error=>console.error('[T20 Toolkit] Viagem:',error));
    import('./combate/estudo.js').then(m=>m.installEstudo()).catch(error=>console.error('[T20 Toolkit] Ameaça estudada:',error));
    import('./momentos/momentos.js').then(m=>m.installMomentos()).catch(error=>console.error('[T20 Toolkit] Momentos:',error));
    import('./combate/morte-actions.js').then(m=>m.installMorte()).catch(error=>console.error('[T20 Toolkit] Morte:',error));
    import('./combate/posicao-actions.js').then(m=>m.installPosicao()).catch(error=>console.error('[T20 Toolkit] Posição em combate:',error));
    import('./mestre/cenario-actions.js').then(m=>m.installCenario()).catch(error=>console.error('[T20 Toolkit] Cenário:',error));
    import('./mestre/cartao-acoes.js').then(m=>m.installCartaoAcoes()).catch(error=>console.error('[T20 Toolkit] Cartões de cena:',error));
    import('./dragao/cenas-actions.js').then(m=>m.installCenasDB()).catch(error=>console.error('[T20 Toolkit] Cenas:',error));
    import('./campanha/criaturas-actions.js').then(m=>m.installCriaturas()).catch(error=>console.error('[T20 Toolkit] Licantropos e vampiros:',error));
    import('./mestre/reacoes-ameaca.js').then(m=>m.installReacoesAmeaca()).catch(error=>console.error('[T20 Toolkit] Reações ameaçadoras:',error));
    import('./perigos/criador-actions.js').then(m=>m.installCriador()).catch(error=>console.error('[T20 Toolkit] Criador de perigos:',error));
    import('./campanha/organizacoes-actions.js').then(m=>m.installOrganizacoes()).catch(error=>console.error('[T20 Toolkit] Organizações:',error));
    import('./campanha/candehssa-actions.js').then(m=>m.installCandehssa()).catch(error=>console.error('[T20 Toolkit] Candeh’ssa:',error));
    import('./combate/acoes-actions.js').then(m=>m.installAcoes()).catch(error=>console.error('[T20 Toolkit] Ações do turno:',error));
    import('./combate/oportunidade-actions.js').then(m=>m.installOportunidade()).catch(error=>console.error('[T20 Toolkit] Ataque de oportunidade:',error));
    import('./core/money-monitor.js').then(m=>m.installMoneyMonitor()).catch(error=>console.error('[T20 Toolkit] Monitor de dinheiro:',error));
    import('./condicoes/condicoes-db-actions.js').then(m=>m.installCondicoesDB()).catch(error=>console.error('[T20 Toolkit] Condições da Dragão Brasil:',error));
    import('./dragao/opcionais-actions.js').then(m=>m.installOpcionaisDB()).catch(error=>console.error('[T20 Toolkit] Dragão Brasil:',error));
    import('./dragao/indole-actions.js').then(m=>m.installIndole()).catch(error=>console.error('[T20 Toolkit] Índole:',error));
    import('./campanha/campanha-actions.js').then(m=>m.installCampanha()).catch(error=>console.error('[T20 Toolkit] Campanha:',error));
    import('./campanha/batalha-actions.js').then(m=>m.installBatalha()).catch(error=>console.error('[T20 Toolkit] Batalha:',error));
    import('./encontros/encontros-actions.js').then(m=>m.installEncontros()).catch(error=>console.error('[T20 Toolkit] Encontros:',error));
    installOriginTags();
    import('./planner/library-items.js').then(m=>m.installAgeItems()).catch(error=>console.error('[T20 Toolkit] Itens de idade:',error));
    import('./planner/prereq-watch.js').then(m=>m.installPrereqWatch()).catch(error=>console.error('[T20 Toolkit] Pré-requisitos perdidos:',error));
    try { registerPlaceSheet(); } catch(error) { console.error('[T20 Toolkit] Ficha de domínio e negócio:',error); }
    try { registerFichaSheet(); } catch(error) { console.error('[T20 Toolkit] Ficha modular:',error); }
  });
  Hooks.once('ready',async()=>{
    installSocket();
    try { await migrateOldPreset(); paintTheme(getToolkitTheme()); } catch(error) { console.warn('[T20 Toolkit] Cores:',error); }
    try { paintChatSkin(); } catch(error) { console.warn('[T20 Toolkit] Visual do chat:',error); }
    try { applyHomebrew(); } catch(error) { console.warn('[T20 Toolkit] Homebrew:',error); }
    // Domínios e negócios antigos viram atores. Depois do homebrew, que traz construções e ativos próprios.
    try { await migrateDomains(); await migrateBusinesses(); (await import('./lugares/vinculos.js')).installLinks(); } catch(error) { console.error('[T20 Toolkit] Domínios e negócios em atores:',error); }
    // Materiais que o sistema não tem e melhorias e encantos da Biblioteca de Arton (Heróis, Deuses, Vectora) na aba do item e na Forja.
    import('./melhorias/compendio-actions.js').then(m=>{ m.addExtraMaterials(); return m.loadCompendiumAugments(); }).catch(error=>console.warn('[T20 Toolkit] Melhorias dos compêndios:',error));
    try {
      const m=await migrateLegacyWorldSettings();
      if (m.copied?.length) console.info('[T20 Toolkit] Preferências antigas copiadas:',m.copied);
    } catch(error) { console.warn('[T20 Toolkit] Migração de preferências:',error); }
    if (game.modules?.get?.(LEGACY_MODULE_ID)?.active) ui.notifications?.warn?.('T20 Toolkit: desative o módulo T20 Engenhocas original; as Engenhocas agora fazem parte do Toolkit.');
    if (game.system?.id === 'tormenta20' && game.system.version && game.system.version !== '1.5.015') console.warn(`[T20 Toolkit] Testado no Tormenta20 1.5.015; este mundo usa ${game.system.version}.`);
    Hooks.callAll('t20ToolkitReady',game.t20Toolkit);
    await betaWelcome();
    try { await maybeOpenSetup(); } catch(error) { console.warn('[T20 Toolkit] Configuração guiada:',error); }
  });
}
