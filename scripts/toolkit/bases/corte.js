/** Base em corte (Figma, Bases · Cômodos): a casa vista de lado, com um cômodo por janela, as mobílias e quem dorme neles. */
import { escapeHtml } from '../core/t20.js';
import { formatTC } from '../core/wallet.js';
import { ico } from '../ui/frame.js';
import { comodoOf } from './bases-rules.js';

const ICON = {
  adega: 'flask', 'ala-dos-criados': 'users', armorial: 'swords', biblioteca: 'book2', calabouco: 'lock', 'camara-de-meditacao': 'moon', 'casa-da-guarda': 'shield', chapelaria: 'crown',
  cozinha: 'flame', despensa: 'package', 'domo-protetor': 'shield', enfermaria: 'heart', estabulo: 'paw', estufa: 'sun', 'gabinete-mistico': 'wand', forjaria: 'hammer', ginasio: 'str', guarita: 'shield',
  'jardim-ornamental': 'sun', 'laboratorio-arcano': 'flask', lavanderia: 'refresh', memorial: 'star', observatorio: 'eye', 'oficina-de-trabalho': 'hammer', oratorio: 'sun', tabernaculo: 'sun',
  'patio-de-treinamento': 'target', 'quarto-do-capitao': 'moon', sacada: 'home', 'sala-de-estar': 'home', 'sala-de-guerra': 'swords', 'sala-de-jogos': 'dice', 'sala-de-mapas': 'map', 'sala-do-tesouro': 'coins',
  'salao-de-baile': 'star', sauna: 'flame', 'sistema-de-seguranca': 'lock', 'sala-de-perigo': 'alert', suite: 'moon', tablado: 'star', vergel: 'sun'
};
export const roomIcon = id => ICON[id] ?? 'home';
const face = a => `<span class="t20tk-bc-face" title="${escapeHtml(a.name)}">${a.img ? `<img src="${escapeHtml(a.img)}" alt="${escapeHtml(a.name)}">` : ico('user')}</span>`;
const WINDOW = '<i class="t20tk-bc-window" aria-hidden="true"></i>';

/**
 * `state`: cômodos e mobílias da base; `slots`: quantos a base pode ter; `residents`: quem mora; `picked`: cômodo aberto no painel;
 * `build`: { cost, dc } de um cômodo novo, ou null se quem olha não pode construir; `repair(room)` → preço em TC, ou null.
 */
export function cutawayHTML({ state, slots, residents = [], picked = '', build = null, repair = () => null }) {
  const byId = new Map(residents.map(r => [r.id, r]));
  const rooms = state.rooms.map(r => {
    const fur = state.furniture.filter(f => f.room === r.uid).map(f => f.name), sleep = (r.occupants ?? []).map(id => byId.get(id)).filter(Boolean), cost = r.damaged ? repair(r) : null;
    return `<li class="t20tk-bc-room${r.damaged ? ' is-broken' : ''}${r.uid === picked ? ' is-on' : ''}">
      <button type="button" class="t20tk-bc-pick" data-action="pickRoom" data-id="${r.uid}" aria-pressed="${r.uid === picked}"><b>${escapeHtml(r.name)}</b><small>${escapeHtml(r.damaged ? 'Danificado: sem efeito' : comodoOf(r.id)?.short ?? 'Cômodo do mestre')}</small></button>
      <span class="t20tk-bc-art" aria-hidden="true">${ico(roomIcon(r.id))}</span>${WINDOW}${r.damaged ? '<svg class="t20tk-bc-crack" viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true"><path d="M8 0 20 22 10 40 26 58 16 78 28 100" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' : ''}
      <span class="t20tk-bc-foot">${sleep.map(face).join('')}${cost !== null ? `<button type="button" class="t20tk-ui-button" data-action="repair" data-id="${r.uid}">Reparar (${escapeHtml(formatTC(cost))})</button>` : fur.length ? `<span>${ico('package')}${escapeHtml(fur.join(', '))}</span>` : ''}</span></li>`;
  });
  const left = Math.max(0, slots - state.rooms.length);
  for (let i = 0; i < left; i++) rooms.push(i === 0 && build
    ? `<li class="t20tk-bc-room is-empty"><button type="button" class="t20tk-bc-pick" data-action="goBuild">${ico('plus')}<b>Construir cômodo</b><small>${escapeHtml(build.cost)} · CD ${build.dc}</small></button></li>`
    : `<li class="t20tk-bc-room is-empty"><span class="t20tk-bc-pick"><small>Espaço livre</small></span></li>`);
  const outside = state.furniture.filter(f => f.room === 'exterior').map(f => f.name);
  return `<div class="t20tk-bc"><div class="t20tk-bc-house"><div class="t20tk-bc-roof" aria-hidden="true"><svg viewBox="0 0 100 12" preserveAspectRatio="none"><path d="M5 12 50 0 95 12Z"/></svg><span>${ico('castle')}</span></div><ol class="t20tk-bc-rooms">${rooms.join('')}</ol></div>
    <p class="t20tk-bc-ground"><b>Moram aqui</b>${residents.length ? residents.map(face).join('') : '<span>ninguém ainda</span>'}${outside.length ? `<span>Lado de fora: ${escapeHtml(outside.join(', '))}</span>` : ''}</p></div>`;
}
