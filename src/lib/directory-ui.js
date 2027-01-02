import { html } from './dom.js';

export function directoryStat(label,value,detail='',tone='') {
  return html`<div class="directory-stat"><span class="directory-stat-label">${label}</span><strong class="directory-stat-value ${tone}">${value??'—'}</strong>${detail?html`<span class="directory-stat-detail">${detail}</span>`:''}</div>`;
}
export function directoryPager(p) {
  return html`<button class="btn-secondary" data-dir-page-to="first" aria-label="Trang đầu" ${p.page===1?'disabled':''}>«</button><button class="btn-secondary" data-dir-page="-1" ${p.page===1?'disabled':''}>‹ Trước</button><span class="directory-page-number">${p.page} / ${p.pages}</span><button class="btn-secondary" data-dir-page="1" ${p.page===p.pages?'disabled':''}>Sau ›</button><button class="btn-secondary" data-dir-page-to="last" aria-label="Trang cuối" ${p.page===p.pages?'disabled':''}>»</button>`;
}
export function directoryPageTarget(button,p) {
  if(!button||button.disabled)return p.page;
  if(button.dataset.dirPageTo==='first')return 1;
  if(button.dataset.dirPageTo==='last')return p.pages;
  const delta=Number(button.dataset.dirPage);
  return Number.isFinite(delta)?Math.max(1,Math.min(p.pages,p.page+delta)):p.page;
}
export function nameInitials(name) {
  return String(name??'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(s=>Array.from(s)[0].toUpperCase()).join('')||'–';
}
