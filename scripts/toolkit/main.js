import { registerAtalhosSettings, installAtalhos } from './atalhos/atalhos-actions.js';
import { registerAtoresSettings, installAtoresBloco } from './atalhos/atores-bloco.js';
import { registerFichaBotoesSetting, installFichaBotoes } from './atalhos/ficha-botoes.js';
import { registerPlaceSheet } from './core/actor-store.js';
import { TOOLKIT_FEATURES } from './features.js';
import { MODULE_ID } from '../constants.js';
import { readGrimorio } from './grimorio/grimorio-state.js';
import { RegrasApp, openRegras, registerSetupSetting, maybeOpenSetup } from './regras/regras-app.js';
import { registerTableRulesSetting, getTableRules } from './core/table-rules.js';
import { registerCastingGuardSetting, installCastingGuard } from './grimorio/casting-guard.js';
import { casterContext } from './core/caster-context.js';
import { installToolkitSheetButton } from './sheet-button.js';
import { registerDirectUseSetting, installDirectUse } from './engenhocas/direct-use.js';
import { registerPoderesSetting } from './poderes/poderes-actions.js';
import { registerLojaSetting } from './loja/loja-actions.js';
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

import { renderToolkitHub } from './ui/hub-view.js';
import { createApi } from './api.js';
import { registerSingleWindowSetting } from './ui/shell-app.js';
import { registerChatSkinSetting, paintChatSkin } from './ui/chat-skin.js';
import { registerToolkitThemeSetting, getToolkitTheme, setToolkitTheme, getToolkitPreset, setToolkitPreset, openAppearance } from './ui/theme-controller.js';
import { installErrorLog, registerBetaSettings, openReport, diagnostics, errorLog, betaWelcome } from './beta.js';

/**
 * As janelas só são carregadas quando alguém abre a ferramenta: quem entra no mundo baixa só o necessário
 * para os botões, as configurações e os ganchos da ficha.
 */
const lazy = (path, name) => (...args) => import(path).then(m => m[name](...args));
const openGrimorio = lazy('./grimorio/grimorio-app.js', 'openGrimorio');
const openEscriba = lazy('./escriba/escriba-app.js', 'openEscriba');
const openUsurpador = lazy('./usurpador/usurpador-app.js', 'openUsurpador');
const openPlanner = lazy('./planner/planner-app.js', 'openPlanner');
const openBuscador = lazy('./buscador/buscador-app.js', 'openBuscador');
const openEngenhocas = lazy('./engenhocas/engenhocas-app.js', 'openEngenhocas');
const openFabricacao = lazy('./fabricacao/fabricacao-app.js', 'openFabricacao');
const openGolpe = lazy('./golpe/golpe-app.js', 'openGolpe');
const openLoja = lazy('./loja/loja-app.js', 'openLoja');
const openGrupo = lazy('./grupo/grupo-app.js', 'openGrupo');
const openNegocios = lazy('./negocios/negocios-app.js', 'openNegocios');
const openDominios = lazy('./dominios/dominios-app.js', 'openDominios');
const openBases = lazy('./bases/bases-app.js', 'openBases');
const openEncontros = lazy('./encontros/encontros-app.js', 'openEncontros');
const openHomebrew = lazy('./homebrew/homebrew-app.js', 'openHomebrew');
const openPainel = lazy('./poderes/painel-app.js', 'openPainel');
const openMestre = lazy('./mestre/mestre-app.js', 'openMestre');
const openMissas = lazy('./missas/missas-app.js', 'openMissas');
const reloadCompendiums = () => Promise.all([
  import('./core/spells/spell-catalog.js').then(m => m.getSpellCatalog({ refresh: true })),
  import('./core/spell-index.js').then(m => m.refreshCompendiumIndex())
]);
export { renderToolkitHub };

function asRoot(element) {
  if (element?.querySelector) return element;
  if (element?.[0]?.querySelector) return element[0];
  return null;
}

/** Uma única navegação, com comandos para as funcionalidades internas já implementadas. */
export function bindToolkitHub(root,{ actor=null, services={} }={}) {
  const element=asRoot(root);
  const shell=element?.matches?.('.t20tk-shell')?element:element?.querySelector?.('.t20tk-shell');
  if (!shell) return false;
  const actions={
    engenhocas:()=>openEngenhocas({actor}),
    creator:()=>openEngenhocas({actor,view:'oficina'}),
    activator:()=>openEngenhocas({actor,view:'bancada'}),
    apparatus:()=>openEngenhocas({actor,view:'aparatos'}),
    buscador:()=> (services.openBrowser??openBuscador)({actor}),
    grimorio:()=> (services.openGrimorio??openGrimorio)({actor}),
    escriba:()=> openEscriba({actor}),
    usurpador:()=> openUsurpador({actor}),
    leveler:()=> (services.openLeveler??openPlanner)({actor}),
    fabricacao:()=> openFabricacao({actor}),
    golpe:()=> openGolpe({actor}),
    missas:()=> openMissas({actor}),
    loja:()=> openLoja({actor}),
    grupo:()=> openGrupo({actor}),
    bases:()=> openBases({actor}),
    negocios:()=> openNegocios({actor}),
    dominios:()=> openDominios({actor}),
    encontros:()=> openEncontros({actor}),
    regras:()=> openRegras({actor}),
    homebrew:()=> openHomebrew({actor}),
    automacoes:()=> openPainel({actor}),
    mestre:()=> openMestre({actor})
  };
  const onError=(action,error)=>{
    console.error(`[T20 Toolkit] Falha ao abrir ${action}:`,error);
    globalThis.ui?.notifications?.error?.(`T20 Toolkit: não foi possível abrir ${action}. Veja F12.`);
  };
  for(const button of shell.querySelectorAll('[data-toolkit-action],[data-toolkit-nav]')) {
    const action=button.dataset.toolkitAction??button.dataset.toolkitNav;
    if(action==='hub'||button.disabled) continue;
    if(typeof actions[action]!=='function') continue;
    button.addEventListener('click',()=>{
      try {Promise.resolve(actions[action]()).catch(error=>onError(action,error));}
      catch(error){onError(action,error);}
    });
  }
  return true;
}

export async function openToolkitHub({
  actor=null,
  DialogClass=globalThis.foundry?.applications?.api?.DialogV2
}={}) {
  if (!DialogClass?.wait) throw new Error('DialogV2 indisponível: necessário Foundry V13.');
  return DialogClass.wait({
    window:{title:'T20 Toolkit — Ferramentas de Arton',resizable:true},
    position:{width:1050,height:'auto'},
    content:renderToolkitHub(TOOLKIT_FEATURES),
    buttons:[{action:'close',label:'Fechar',default:true,callback:()=>null}],
    render:(_event,app)=>{
      const root=asRoot(app?.element)??asRoot(_event?.target)??asRoot(_event?.currentTarget);
      bindToolkitHub(root,{actor});
    }
  });
}

if (globalThis.Hooks?.once) {
  installErrorLog();
  Hooks.once('init',()=>{
    registerBetaSettings();
    registerToolkitThemeSetting();
    registerSingleWindowSetting();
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
    registerAtoresSettings();
    registerFichaBotoesSetting();
    registerMissasSettings();
    registerTemporariosSettings();
    registerCastingGuardSetting();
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
    game.settings.registerMenu?.(MODULE_ID, 'tableRulesMenu', { name: 'Regras da mesa', label: 'Abrir Regras da mesa', hint: 'Regras opcionais dos livros e homebrews (atributos, raças e devoções abertas, complicações, idade, origens, distinções) e ferramentas de Mesa (rerolar, Desfazer dano, prévia, régua de alcance).', icon: 'fa-solid fa-scale-balanced', type: RegrasApp, restricted: true });
    globalThis.game.t20Toolkit=createApi({
      features:TOOLKIT_FEATURES, openToolkitHub, casterContext, reloadCompendiums, readGrimorio,
      openRegras, setupRegras:()=>openRegras({setup:true}), getTableRules:()=>getTableRules(),
      getToolkitTheme, setToolkitTheme, getToolkitPreset, setToolkitPreset, openAppearance, openReport, diagnostics:(o={})=>diagnostics(o), errorLog
    });
    game.settings.register(MODULE_ID,'toolkitSheetButton',{
      name:'Exibir atalho Toolkit na ficha',
      hint:'Exibe o botão único do Toolkit na ficha, incluindo a ferramenta Engenhocas.',
      scope:'world',config:true,type:Boolean,default:true,requiresReload:true
    });
    installToolkitSheetButton(game.t20Toolkit);
  });
  Hooks.once('setup',()=>{
    // Eventos primeiro: o portão de uso de item (Item#roll) e as leituras do chat valem para tudo que vem depois.
    installEvents(); installCastingGuard(); installDirectUse();
    try { installTestes(); } catch(error) { console.error('[T20 Toolkit] Testes:',error); }
    try { installCondicoes(); } catch(error) { console.error('[T20 Toolkit] Condições:',error); }
    try { installAcumulo(); } catch(error) { console.error('[T20 Toolkit] Acúmulo:',error); }
    try { installDano(); } catch(error) { console.error('[T20 Toolkit] Dano:',error); }
    try { installAtaques(); } catch(error) { console.error('[T20 Toolkit] Ataques:',error); }
    try { installMagias(); } catch(error) { console.error('[T20 Toolkit] Magias:',error); }
    try { installMestre(); } catch(error) { console.error('[T20 Toolkit] Painel do Mestre:',error); }
    try { installFichaBotoes(); } catch(error) { console.error('[T20 Toolkit] Botões na ficha:',error); }
    try { installAtoresBloco(); } catch(error) { console.error('[T20 Toolkit] Bloco do grupo:',error); }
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
    import('./poderes/grupo-actions.js').then(m=>m.installPoderesGrupo()).catch(error=>console.error('[T20 Toolkit] Poderes de grupo:',error));
    import('./distincoes/calculados-actions.js').then(m=>m.installCalculados()).catch(error=>console.error('[T20 Toolkit] Efeitos calculados:',error));
    import('./mesa/mesa-actions.js').then(m=>m.installMesa()).catch(error=>console.error('[T20 Toolkit] Mesa:',error));
    import('./negocios/negocios-actions.js').then(m=>m.installNegocios()).catch(error=>console.error('[T20 Toolkit] Negócios:',error));
    import('./dominios/dominios-actions.js').then(m=>m.installDominios()).catch(error=>console.error('[T20 Toolkit] Domínios:',error));
    import('./bases/bases-actions.js').then(m=>m.installBases()).catch(error=>console.error('[T20 Toolkit] Bases:',error));
    import('./combate/criticos-actions.js').then(m=>m.installCriticos()).catch(error=>console.error('[T20 Toolkit] Críticos:',error));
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
    import('./planner/prereq-watch.js').then(m=>m.installPrereqWatch()).catch(error=>console.error('[T20 Toolkit] Pré-requisitos perdidos:',error));
    try { registerPlaceSheet(); } catch(error) { console.error('[T20 Toolkit] Ficha de domínio e negócio:',error); }
    try { registerFichaSheet(); } catch(error) { console.error('[T20 Toolkit] Ficha modular:',error); }
  });
  Hooks.once('ready',async()=>{
    installSocket();
    try { paintChatSkin(); } catch(error) { console.warn('[T20 Toolkit] Visual do chat:',error); }
    try { applyHomebrew(); } catch(error) { console.warn('[T20 Toolkit] Homebrew:',error); }
    // Domínios e negócios antigos viram atores. Depois do homebrew, que traz construções e ativos próprios.
    try { await migrateDomains(); await migrateBusinesses(); } catch(error) { console.error('[T20 Toolkit] Domínios e negócios em atores:',error); }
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
