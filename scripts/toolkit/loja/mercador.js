/** Mercador e comparação da Loja (Figma, Loja): quem atende, com imagem e fala do mestre, e o item escolhido contra o que está em uso. */
import { escapeHtml } from '../core/t20.js';
import { formatTC } from '../core/wallet.js';
import { ico } from '../ui/frame.js';
import { isEquipped } from '../melhorias/acessorios.js';

export const hasMerchant = shop => !!(shop.merchantName || shop.merchantImg || shop.merchantLine);

export function merchantHTML(shop, { barganha = null } = {}) {
  if (!hasMerchant(shop)) return '';
  return `<aside class="t20tk-lm" aria-label="Quem atende"><span class="t20tk-lm-img">${shop.merchantImg ? `<img src="${escapeHtml(shop.merchantImg)}" alt="">` : ico('store')}</span>
    <div class="t20tk-lm-text"><h3>${escapeHtml(shop.merchantName || shop.name)}</h3>${shop.merchantRole ? `<p>${escapeHtml(shop.merchantRole)}</p>` : ''}${shop.merchantLine ? `<blockquote>“${escapeHtml(shop.merchantLine)}”</blockquote>` : ''}
    ${barganha?.pct ? `<p class="t20tk-lm-deal">${ico('dice')}<b>Barganha: −${barganha.pct}%</b><small>Diplomacia ${barganha.total}</small></p>` : ''}</div></aside>`;
}

const RANGE = { '': 0, corpo: 0, curto: 1, medio: 2, longo: 3 };
const RANGE_LABEL = { '': 'corpo a corpo', corpo: 'corpo a corpo', curto: 'curto', medio: 'médio', longo: 'longo' };
const dice = item => String((item?.system?.rolls ?? []).find(r => r.type === 'dano')?.parts?.find(p => /\d*d\d+/i.test(p?.[0] ?? ''))?.[0] ?? '');
const mean = text => { const m = /(\d*)d(\d+)/i.exec(text); return m ? (Number(m[1]) || 1) * (Number(m[2]) + 1) / 2 : 0; };

/** Linhas da comparação: [{ label, value, was, better }] (better: 1 melhor, −1 pior, 0 igual ou sem com quem comparar). */
export function compareItems(item, worn) {
  const s = item?.system ?? {}, w = worn?.system ?? null, sign = n => Math.sign(n) || 0;
  const row = (label, value, was, diff) => ({ label, value, was: w ? was : null, better: w ? sign(diff) : 0 });
  if (item?.type === 'arma') {
    const m = x => Number(x?.criticoM) || 20, x = v => Number(v?.criticoX) || 2, r = v => (String(v?.alcance ?? '') in RANGE ? String(v?.alcance ?? '') : '');
    return [
      row('Dano', dice(item) || '—', dice(worn) || '—', mean(dice(item)) - mean(dice(worn))),
      row('Margem de crítico', m(s) < 20 ? `${m(s)} a 20` : '20', m(w) < 20 ? `${m(w)} a 20` : '20', m(w) - m(s)),
      row('Multiplicador', `×${x(s)}`, `×${x(w)}`, x(s) - x(w)),
      row('Alcance', RANGE_LABEL[r(s)], RANGE_LABEL[r(w)], RANGE[r(s)] - RANGE[r(w)])
    ];
  }
  const a = v => Number(v?.armadura?.value) || 0, p = v => -Math.abs(Number(v?.armadura?.penalidade) || 0);
  if (item?.type === 'equipamento' && a(s)) return [row('Defesa', `+${a(s)}`, `+${a(w)}`, a(s) - a(w)), row('Penalidade', String(p(s)), String(p(w)), p(s) - p(w))];
  return [];
}

/** O que está em uso para comparar: arma equipada (ou a primeira); armadura ou escudo do mesmo tipo. */
export function wornFor(actor, item) {
  const list = [...(actor?.items ?? [])].filter(i => i.type === item?.type && (item.type === 'arma' || (i.system?.tipo === item.system?.tipo && Number(i.system?.armadura?.value) > 0)));
  return list.find(isEquipped) ?? null;
}

export function detailHTML(entry, doc, actor, { price, act = '', icon = 'package' }) {
  if (!entry) return '';
  const worn = doc ? wornFor(actor, doc) : null, rows = doc ? compareItems(doc, worn) : [];
  const text = String(doc?.system?.description?.value ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return `<section class="t20tk-ld" aria-label="Item escolhido"><span class="t20tk-ld-art">${entry.img && !/item-bag|mystery/.test(entry.img) ? `<img src="${escapeHtml(entry.img)}" alt="">` : ico(icon)}</span>
    <div class="t20tk-ld-text"><h3>${escapeHtml(entry.name)}</h3><p>${escapeHtml([entry.qty > 1 ? `pacote com ${entry.qty}` : '', entry.book || entry.packLabel, price === null ? '' : formatTC(price)].filter(Boolean).join(' · '))}</p>
    ${rows.length ? `<table><caption>${worn ? `Comparado com ${escapeHtml(worn.name)}, em uso` : 'Nada do mesmo tipo em uso para comparar'}</caption><tbody>${rows.map(r => `<tr><th>${r.label}</th><td><b>${escapeHtml(r.value)}</b></td><td>${r.was === null ? '' : `era ${escapeHtml(r.was)}`}</td><td data-better="${r.better}">${r.better > 0 ? 'melhor' : r.better < 0 ? 'pior' : ''}</td></tr>`).join('')}</tbody></table>` : text ? `<p class="t20tk-ld-desc">${escapeHtml(text.length > 320 ? `${text.slice(0, 320)}…` : text)}</p>` : ''}
    <div class="t20tk-ld-act">${act}<button type="button" class="t20tk-bz-link" data-action="pickGood" data-uuid="">Fechar</button></div></div></section>`;
}
