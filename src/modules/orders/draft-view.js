import { $,html,setHtml } from '../../lib/dom.js';
import { formatDateTime } from '../../lib/format.js';
import { errorState,emptyState,loadingState,confirmDialog,toast } from '../../lib/ui.js';
import { listDrafts,discardDraft } from './draft-api.js';
export async function renderDrafts(root,{signal}={}){
 setHtml(root,html`<section class="space-y-3"><a href="#/don-hang" class="btn-secondary">‹ Đơn hàng</a><p class="text-sm text-muted">Đơn nháp chưa tính doanh thu, công nợ hay sổ quỹ.</p><div data-list></div></section>`);
 const section=$('section',root),list=$('[data-list]',section);let seq=0,busy=false,rows=[];
 const live=()=>section.isConnected&&!signal?.aborted;
 async function load(){const n=++seq;rows=[];setHtml(list,loadingState());try{const result=await listDrafts();if(!live()||n!==seq)return;rows=result;
 setHtml(list,rows.length?html`<div class="space-y-2">${rows.map(r=>html`<div class="card flex flex-wrap items-center gap-2"><div class="min-w-0 flex-1"><strong>${r.name}</strong><p class="text-xs text-muted">${r.count} mặt hàng · ${formatDateTime(r.updated_at)}</p></div>${r.is_active?html`<a class="btn-primary" href="#/ban-hang/${r.customer_id}">Mở</a>`:''}<button class="btn-secondary text-bad" data-remove="${r.customer_id}">Bỏ nháp</button></div>`)}</div>`:emptyState('Chưa có đơn nháp'));}catch(e){if(live()&&n===seq)setHtml(list,errorState(e.message,load));}}
 section.addEventListener('click',async e=>{const b=e.target.closest('[data-remove]');if(!b||busy)return;const d=rows.find(r=>r.customer_id===b.dataset.remove);if(!d)return;busy=true;try{if(!await confirmDialog({title:'Bỏ đơn nháp?',message:'Xóa đơn nháp này, không ảnh hưởng số liệu đã ghi nhận.',confirmLabel:'Bỏ nháp'}))return;await discardDraft(d.customer_id,d.revision);if(live())await load();}catch(e){toast(e.message,'error');}finally{busy=false;}});
 await load();
}
