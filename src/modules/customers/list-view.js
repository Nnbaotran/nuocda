// Customer directory: same profiles, sales data, and debt ledger; table on desktop, cards on touch.
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { emptyState, errorState, icon, loadingState } from '../../lib/ui.js';
import { formatVND } from '../../lib/format.js';
import { todayVN } from '../../lib/dates.js';
import { latestRead } from '../../lib/cache.js';
import { pageSlice } from '../../lib/list-page.js';
import { directoryStat, directoryPager, directoryPageTarget, nameInitials } from '../../lib/directory-ui.js';
import { deltaPreview } from '../../lib/delta-list.js';
import { verifiedOwnerId } from '../auth/session.js';
import { customerBalances } from '../orders/api.js';
import { reportOverview } from '../reports/api.js';
import { listCustomers } from './api.js';
import { openCreateCustomer } from './forms.js';
import { customerMatcher, customerDirectoryStats } from './logic.js';

const statuses=[['all','Tất cả'],['active','Đang giao dịch'],['inactive','Ngừng giao dịch']];
const money=n=>n==null?'—':formatVND(n);
function debtTag(b) {
  if(b==null)return html`<span class="text-xs text-muted">—</span>`;
  return html`<span class="font-semibold tabular-nums ${b>0?'text-warn':b<0?'text-good':'text-muted'}">${formatVND(Math.abs(b))}${b<0?html` <span class="text-xs">trả dư</span>`:''}</span>`;
}
export function renderCustomers(root,{signal}={}) {
  const desktop=window.matchMedia('(min-width: 768px)');
  const state={items:[],balances:null,sales:null,balanceFailed:false,salesFailed:false,query:'',status:'active',debt:'all',page:1,size:15,ready:false};
  setHtml(root,html`<section class="directory-workbench customer-directory">
    <div class="card directory-kpis" data-directory-stats aria-live="polite"></div>
    <div class="card directory-panel">
      <div class="directory-tabs" role="group" aria-label="Trạng thái khách hàng">${statuses.map(([value,label])=>html`<button type="button" data-status-tab="${value}" aria-pressed="${value===state.status}">${label}<span data-tab-count="${value}">—</span></button>`)}</div>
      <div class="directory-toolbar"><label class="directory-search"><span>${icon('search','size-5')}</span><input class="input" type="search" placeholder="Tìm tên, SĐT, địa chỉ…" data-search aria-label="Tìm khách"/></label><button type="button" class="btn-secondary" data-filter-toggle aria-expanded="false" aria-controls="customer-directory-filters">${icon('menu','size-4')} Bộ lọc</button><button type="button" class="btn-icon" data-refresh title="Làm mới" aria-label="Làm mới">${icon('refresh','size-4')}</button><button type="button" class="btn-primary directory-create" data-add aria-label="Thêm khách hàng">${icon('plus','size-4')} <span class="directory-create-full">Thêm khách hàng</span><span class="directory-create-short" aria-hidden="true">Thêm</span></button></div>
      <div id="customer-directory-filters" class="directory-filter-panel" data-filter-panel hidden><label>Công nợ<select class="input" data-debt aria-label="Lọc công nợ"><option value="all">Tất cả</option><option value="due">Còn nợ</option><option value="credit">Trả dư</option><option value="zero">Hết nợ</option></select></label><button type="button" class="btn-secondary" data-reset>Đặt lại</button></div>
      <div class="directory-list" data-list>${loadingState()}</div>
      <div class="directory-footer"><label>Hiển thị <select class="input" data-size aria-label="Số khách mỗi trang"><option>15</option><option>30</option><option>40</option></select> khách</label><div class="directory-pager" data-pager></div><span class="directory-result-count" data-count></span></div>
    </div>
  </section>`);
  const section=$('section',root),listEl=$('[data-list]',section),statsEl=$('[data-directory-stats]',section),pager=$('[data-pager]',section);
  const active=()=>!signal?.aborted&&root.isConnected;
  const reads=latestRead(signal),scheduleDraw=frameTask(root,draw,signal);
  let requestId=0,shownPage=pageSlice([],1,15);
  const balance=c=>state.balances?.has(c.id)?state.balances.get(c.id):null;
  const sales=c=>state.sales?state.sales.get(c.id)??0:null;
  function drawStats(){
    const s=customerDirectoryStats(state.items,state.balances,state.sales),loaded=state.ready;
    setHtml(statsEl,html`${directoryStat('Khách hàng',loaded?s.count:null,loaded?s.active+' đang giao dịch':'')}${directoryStat('Đang nợ',money(s.debt),s.debtCount==null?(state.balanceFailed?'Chưa tải đủ công nợ':'Đang tải…'):s.debtCount+' khách','text-warn')}${directoryStat('Tổng bán',money(s.sold),state.salesFailed?'Chưa tải được doanh thu':'Đơn còn hiệu lực','text-accent-ink')}${directoryStat('Khách trả dư',money(s.credit),'Không bù trừ với nợ','text-good')}`);
  }
  async function load(){
    if(!active())return;
    const id=++requestId,readSignal=reads.begin(),current=()=>active()&&id===requestId&&!readSignal.aborted;
    scheduleDraw.cancel();Object.assign(state,{ready:false,balances:null,sales:null,balanceFailed:false,salesFailed:false});
    drawStats();setHtml(pager,'');$('[data-count]',section).textContent='';
    const preview=deltaPreview('customers',verifiedOwnerId());
    setHtml(listEl,preview?.length?html`<div class="p-3"><p class="text-xs text-muted">Danh sách đã xem · Đang xác minh</p>${preview.map(r=>html`<p class="text-sm">${r.name}</p>`)}</div>`:loadingState());
    const debtRequest=customerBalances().then(value=>({value}),error=>({error}));
    const salesRequest=reportOverview({from:null,to:todayVN(),includePayroll:false,signal:readSignal}).then(value=>({value}),error=>({error}));
    try {
      const items=await listCustomers();if(!current())return;state.items=items;state.ready=true;draw();
      await Promise.all([
        debtRequest.then(r=>{if(!current())return;state.balances=r.value??null;state.balanceFailed=Boolean(r.error)||!items.every(c=>state.balances?.has(c.id));draw();}),
        salesRequest.then(r=>{if(!current())return;try{if(r.error||!Array.isArray(r.value?.by_customer))throw Error('Báo cáo không khả dụng');const map=new Map(r.value.by_customer.map(c=>{const n=Number(c.revenue);if(!Number.isSafeInteger(n)||n<0||c.revenue==null)throw Error('Doanh thu không hợp lệ');return [c.id,n]}));state.sales=map;}catch{state.salesFailed=true;}draw();}),
      ]);
    }catch(err){if(current())setHtml(listEl,errorState(err.message,load));}
  }
  function draw(){
    if(!active()||!state.ready)return;drawStats();
    for(const [v] of statuses){$('[data-tab-count="'+v+'"]',section).textContent=String(state.items.filter(c=>v==='all'||(v==='active')===c.is_active).length);$('[data-status-tab="'+v+'"]',section).setAttribute('aria-pressed',String(state.status===v));}
    const matches=customerMatcher(state.query);
    const rows=state.items.filter(c=>{
      if(!(state.status==='all'||(state.status==='active')===c.is_active)||!matches(c))return false;
      if(state.debt==='all')return true;
      const b=balance(c);return b!=null&&(state.debt==='due'?b>0:state.debt==='credit'?b<0:b===0);
    });
    shownPage=pageSlice(rows,state.page,state.size);state.page=shownPage.page;
    setHtml(pager,directoryPager(shownPage));$('[data-count]',section).textContent=rows.length+' khách';
    if(!state.items.length)return setHtml(listEl,emptyState('Chưa có hồ sơ khách nào',html`<button class="btn-primary" data-add>${icon('plus','size-4')} Thêm khách đầu tiên</button>`));
    if(!rows.length)return setHtml(listEl,emptyState(state.debt!=='all'&&!state.balances?'Chưa tải được công nợ':'Không có khách phù hợp bộ lọc'));
    if(!desktop.matches){
      setHtml(listEl,html`<ul class="directory-mobile-list">${shownPage.rows.map(c=>html`<li><a href="#/khach-hang/${encodeURIComponent(c.id)}" class="card directory-mobile-card"><span class="directory-avatar">${nameInitials(c.name)}</span><span class="min-w-0 flex-1"><strong class="block text-fg">${c.name}</strong><span class="block text-xs text-muted">${[c.phone,c.address].filter(Boolean).join(' · ')||'Chưa có liên hệ'}</span><span class="text-xs text-muted">Tổng bán: ${money(sales(c))}</span></span><span class="text-right"><span class="block text-xs text-muted">Công nợ</span>${debtTag(balance(c))}${c.is_active?'':html`<span class="badge-gray block">Ngừng</span>`}</span></a></li>`)}</ul>`);
      return;
    }
    setHtml(listEl,html`<div class="directory-table-scroll"><table class="table directory-table"><thead><tr><th>Tên khách hàng</th><th>Điện thoại</th><th>Địa chỉ</th><th>Trạng thái</th><th class="text-right">Tổng bán</th><th class="text-right">Nợ hiện tại</th></tr></thead><tbody>${shownPage.rows.map(c=>html`<tr data-href="#/khach-hang/${encodeURIComponent(c.id)}" class="cursor-pointer"><td><a class="directory-person" href="#/khach-hang/${encodeURIComponent(c.id)}"><span class="directory-avatar">${nameInitials(c.name)}</span><strong>${c.name}</strong></a></td><td>${c.phone||'—'}</td><td class="directory-wrap">${c.address||'—'}</td><td><span class="${c.is_active?'badge-green':'badge-gray'}">${c.is_active?'Đang giao dịch':'Ngừng'}</span></td><td class="text-right font-semibold tabular-nums">${money(sales(c))}</td><td class="text-right"><a href="#/khach-hang/${encodeURIComponent(c.id)}/cong-no" title="Mở công nợ">${debtTag(balance(c))}</a></td></tr>`)}</tbody></table></div>`);
  }
  const filter=$('[data-filter-toggle]',section),filterPanel=$('[data-filter-panel]',section),deb=$('[data-debt]',section),query=$('[data-search]',section);
  section.addEventListener('click',e=>{
    const page=e.target.closest('[data-dir-page],[data-dir-page-to]');if(page){state.page=directoryPageTarget(page,shownPage);draw();return;}
    const tab=e.target.closest('[data-status-tab]');if(tab){state.status=tab.dataset.statusTab;state.page=1;draw();return;}
    if(e.target.closest('[data-add]')){openCreateCustomer(id=>location.hash='#/khach-hang/'+encodeURIComponent(id));return;}
    if(e.target.closest('[data-refresh]')){void load();return;}
    if(e.target.closest('[data-reset]')){query.value='';deb.value='all';Object.assign(state,{query:'',status:'active',debt:'all',page:1});draw();return;}
    const tr=e.target.closest('tr[data-href]');if(tr&&!e.target.closest('a'))location.hash=tr.dataset.href;
  });
  filter.addEventListener('click',()=>{filterPanel.hidden=!filterPanel.hidden;filter.setAttribute('aria-expanded',String(!filterPanel.hidden));});
  query.addEventListener('input',()=>{state.query=query.value;state.page=1;scheduleDraw();});
  deb.addEventListener('change',()=>{state.debt=deb.value;state.page=1;draw();});
  $('[data-size]',section).addEventListener('change',e=>{state.size=Number(e.target.value);state.page=1;draw();});
  desktop.addEventListener('change',draw);signal?.addEventListener('abort',()=>desktop.removeEventListener('change',draw),{once:true});
  load();
}
