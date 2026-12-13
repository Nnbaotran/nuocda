import {html} from './dom.js';
// Bound DOM size without truncating the data searched.
export function pageSlice(rows,page,size=40){
 const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.max(1,Math.min(pages,Number.isInteger(page)?page:1));
 return {rows:rows.slice((current-1)*size,current*size),page:current,pages,total:rows.length};
}

export function pageControls(p){return p.pages>1?html`<div class="flex items-center justify-between gap-2"><button class="btn-secondary" data-page="-1" ${p.page===1?'disabled':''}>‹ Trước</button><span class="text-sm tabular-nums">${p.page} / ${p.pages}</span><button class="btn-secondary" data-page="1" ${p.page===p.pages?'disabled':''}>Sau ›</button></div>`:'';}
