/** Apresentação do Hub. Sem side-effects, importação nem alteração de ficha. */
import { TOOLKIT_FEATURES } from '../features.js';
import { getToolkitTheme, themeClasses, themeAttrs } from './theme-controller.js';
import { escapeHtml as esc } from '../core/t20.js';
import { menuItems, TOOLS, ico } from './frame.js';

const statusLabel = Object.freeze({available:'Disponível',preview:'Prévia funcional',planned:'Em desenvolvimento'});
/** Ordem, grupos e ícones vêm de TOOLS (frame.js), a mesma lista do menu lateral. */
const featureOf = t => t.feature ?? t.id;
const supportedActions = Object.freeze({leveler:'Abrir Planejador',engenhocas:'Abrir Engenhocas',grimorio:'Abrir Grimório',buscador:'Abrir Buscador',escriba:'Abrir Escriba',usurpador:'Abrir Usurpador',fabricacao:'Abrir Fabricação',golpe:'Abrir Golpe Pessoal',missas:'Abrir Missas',amigo:'Abrir Melhor Amigo',automacoes:'Abrir Automações',mestre:'Abrir Painel do Mestre',loja:'Abrir Loja',grupo:'Abrir Grupo',bases:'Abrir Bases',negocios:'Abrir Negócios',dominios:'Abrir Domínios',encontros:'Abrir Encontros',homebrew:'Abrir Homebrew',regras:'Abrir Regras da mesa'});
const featureById=(features,id)=>features.find(f=>f?.id===id);

export function orderedToolkitFeatures(features=TOOLKIT_FEATURES) {
  if (!Array.isArray(features)) return [];
  const order = TOOLS.filter(t=>t.id!=='hub').map(featureOf);
  return [...features].sort((a,b)=>{
    const ia=order.indexOf(a.id),ib=order.indexOf(b.id);
    return (ia<0?99:ia)-(ib<0?99:ib);
  });
}

function card(f) {
  const id=esc(f.id),active=['available','preview'].includes(f.status);
  const extras=active&&f.id==='engenhocas'
    ? `<div class="t20tk-ui-card__actions"><button type="button" class="t20tk-ui-button" data-toolkit-action="activator">Bancada</button><button type="button" class="t20tk-ui-button" data-toolkit-action="creator">Oficina</button><button type="button" class="t20tk-ui-button" data-toolkit-action="apparatus">Aparatos</button></div>` : '';
  const open=active&&supportedActions[f.id]
    ? `<button type="button" class="t20tk-ui-card__open" data-toolkit-action="${id}" title="${esc(f.description)}"><span><b>${esc(f.title)}</b><small>${esc(f.short??f.description)}</small></span><span class="t20tk-ui-card__arrow" aria-hidden="true">→</span></button>`
    : `<div class="t20tk-ui-card__open is-off"><span><b>${esc(f.title)}</b><small>${esc(statusLabel[f.status]||statusLabel.planned)}</small></span></div>`;
  return `<article class="t20tk-ui-card" data-toolkit-feature="${id}"><div class="t20tk-ui-card__stripe" aria-hidden="true"></div><div class="t20tk-ui-card__body">${open}${extras}</div></article>`;
}

function nav(features,{isGM}={}) {
  const sections=[];
  for(const {tool:t,head,name} of menuItems({isGM})) {
    const id=featureOf(t),hub=id==='hub';
    const title=hub?name:featureById(features,id)?.title;
    if(!title) continue;
    if(head||!sections.length) sections.push({label:head,items:[]});
    const enabled=hub||['available','preview'].includes(featureById(features,id)?.status);
    sections.at(-1).items.push(`<button type="button" class="t20tk-ui-navitem${hub?' is-current':''}" data-toolkit-nav="${esc(id)}" title="${esc(title)}" aria-label="${esc(title)}" ${hub?'aria-current="page"':''} ${enabled?'':'disabled aria-disabled="true"'}>${ico(t.ico,'t20tk-ui-navicon')}<span class="t20tk-ui-navtext">${esc(name)}</span></button>`);
  }
  return sections.map(g=>`<section class="t20tk-ui-navgroup"${g.label?` aria-label="${esc(g.label)}"`:''}>${g.label?`<p class="t20tk-ui-navheading">${esc(g.label)}</p>`:''}${g.items.join('')}</section>`).join('');
}

/** Tema: o do Foundry, ou o escolhido no botão de tema das ferramentas. */
export function renderToolkitHub(features=TOOLKIT_FEATURES,{theme=getToolkitTheme(),isGM=!!globalThis.game?.user?.isGM}={}) {
  const safeFeatures=orderedToolkitFeatures(features);
  return `<section class="t20tk-shell t20tk-hub ${themeClasses(theme)}" ${themeAttrs(theme)} aria-label="T20 Toolkit">
    <aside class="t20tk-ui-sidebar"><div class="t20tk-ui-brand"><strong>T20 TOOLKIT</strong><small>FERRAMENTAS DE ARTON</small></div>
    <nav class="t20tk-ui-navigation" aria-label="Ferramentas do Toolkit">${nav(safeFeatures,{isGM})}</nav></aside>
    <div class="t20tk-ui-workspace"><header class="t20tk-ui-toolbar"><span>T20 Toolkit <i>/</i> Início</span>
    </header><div class="t20tk-ui-content"><div class="t20tk-ui-intro"><p class="t20tk-ui-eyebrow">INÍCIO</p><h2>Ferramentas de Arton</h2><p>Uma instalação, ferramentas independentes. Abra pela ficha para usar com um personagem.</p></div>
    <div class="t20tk-ui-grid">${safeFeatures.map(card).join('')}</div>
    <aside class="t20tk-ui-notice"><strong>Regras da mesa</strong><p>As ferramentas avisam quando algo foge da regra; o mestre sempre pode liberar. Abra pela ficha (botão Toolkit) para usar com um personagem.</p></aside>
    </div></div></section>`;
}
