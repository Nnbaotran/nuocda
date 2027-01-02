import { $,html,setHtml } from '../../lib/dom.js';
import { todayVN,formatDateStr,isDateStr,presetRange } from '../../lib/dates.js';
import { setDateValue } from '../../lib/date-input.js';
import { directoryStat,directoryPager,directoryPageTarget } from '../../lib/directory-ui.js';
import { searchKey } from '../customers/logic.js';
import { EXPENSE_CATEGORIES,validateExpense } from '../reports/logic.js';
import { createExpense } from '../expenses/api.js';
import { voucherContent,cashbookPageRows } from './logic.js';
import { formatVND,formatSignedVND,parseMoney } from '../../lib/format.js';
import { bindMoneyInputs,openModal,promptReason,toast,loadingState,errorState,emptyState,statCard,icon } from '../../lib/ui.js';
import { cashOverview,setOpening,editOpening,classify,addMovement,editMovement,voidMovement } from './api.js';

const accounts={cash:'Tiền mặt',bank:'Ngân hàng',unassigned:'Chưa phân loại'};
const types={sale:'Bán hàng',debt:'Thu nợ',expense:'Chi phí',advance:'Ứng lương',salary:'Chốt lương',legacy_salary:'Lương lịch sử',manual_in:'Thu khác',manual_out:'Chi khác',manual_transfer:'Chuyển quỹ (đi)',manual_transfer_in:'Chuyển quỹ (đến)'};
const options=()=>html`<option value="cash">Tiền mặt</option><option value="bank">Ngân hàng</option>`;
export function renderCashbook(root,{signal}={}){
 const today=todayVN();let from=today.slice(0,7)+'-01',to=today,page=0,seq=0,data=null,busy=false,shownPage={page:1,pages:1},filterState={query:'',kind:'all',account:'all'};
 const desktop=window.matchMedia('(min-width:768px)');
 setHtml(root,html`<section class="directory-workbench cashbook-workbench">
  <div class="directory-top"><p class="text-sm text-muted">Theo dõi tiền mặt, ngân hàng và thu chi</p><div class="cashbook-top-actions"><button class="btn-secondary" data-new="transfer" disabled>Chuyển quỹ</button><button class="btn-secondary" data-new="out" disabled>${icon('receipt','size-4')} Phiếu chi</button><button class="btn-primary" data-new="in" disabled>${icon('plus','size-4')} Phiếu thu</button></div></div>
  <div class="card directory-kpis" data-cash-stats></div><div class="card cashbook-balance" data-balance></div>
  <div class="card directory-panel">
   <div class="directory-tabs" role="group" aria-label="Loại giao dịch trang đang xem">${[['all','Tất cả'],['in','Phiếu thu'],['out','Phiếu chi'],['transfer','Chuyển quỹ']].map(([v,label])=>html`<button type="button" data-cash-kind="${v}" aria-pressed="${v==='all'}">${label}</button>`)}</div>
   <div class="directory-toolbar cashbook-toolbar"><label class="directory-search"><span>${icon('search','size-5')}</span><input class="input" data-search type="search" placeholder="Tìm trong trang đang xem…" aria-label="Tìm giao dịch trên trang"/></label><select class="input" data-cash-period aria-label="Khoảng thời gian"><option value="month">Tháng này</option><option value="today">Hôm nay</option><option value="7d">7 ngày</option><option value="lastmonth">Tháng trước</option><option value="custom">Tùy chọn</option></select><select class="input" data-cash-account aria-label="Lọc quỹ trang đang xem"><option value="all">Mọi hình thức</option><option value="cash">Tiền mặt</option><option value="bank">Ngân hàng</option><option value="unassigned">Chưa phân loại</option></select><button class="btn-secondary" data-cash-dates aria-expanded="false">Chọn ngày</button></div>
   <div class="directory-filter-panel" data-date-panel hidden><label>Từ ngày<input class="input" type="date" data-from value="${from}" max="${today}" required/></label><label>Đến ngày<input class="input" type="date" data-to value="${to}" max="${today}" required/></label><button class="btn-secondary" data-filter>Áp dụng</button></div>
   <p class="cashbook-scope-note text-xs text-muted">Tổng thu/chi là toàn kỳ. Tìm kiếm và loại giao dịch chỉ lọc trong 50 dòng của trang đang xem. Giao dịch từ bán hàng, chi phí và lương được cập nhật tự động.</p>
   <div class="directory-list" data-content>${loadingState(2)}</div>
   <div class="directory-footer"><span class="text-sm text-muted">50 giao dịch/trang</span><div class="directory-pager" data-cash-pager></div><span data-cash-count class="directory-result-count"></span></div>
  </div>
 </section>`);
 const section=$('section',root),content=$('[data-content]',section),stats=$('[data-cash-stats]',section),balanceEl=$('[data-balance]',section),datePanel=$('[data-date-panel]',section),dateToggle=$('[data-cash-dates]',section),periodSel=$('[data-cash-period]',section);
 const live=()=>section.isConnected&&!signal?.aborted;
 const moneyOrDash=v=>v==null?'—':formatVND(v);
 function enableActions(){for(const b of section.querySelectorAll('[data-new]'))b.disabled=!data||(b.dataset.new!=='out'&&!data.opening);}
 async function load(){
  if(!live())return;
  const n=++seq;data=null;enableActions();setHtml(content,loadingState(2));setHtml(stats,html`${directoryStat('Số dư thiết lập','—')}${directoryStat('Thu trong kỳ','—')}${directoryStat('Chi trong kỳ','—')}${directoryStat('Quỹ đã phân loại','—')}`);setHtml(balanceEl,loadingState(1));setHtml($('[data-cash-pager]',section),'');
  try{const d=await cashOverview(from,to,page);if(!live()||n!==seq)return;data=d;if(page>0&&page*50>=d.count){page=Math.max(0,Math.ceil(d.count/50)-1);return load();}draw();}
  catch(e){if(live()&&n===seq)setHtml(content,errorState(e.message,load));}
 }
 function draw(){
  const d=data,b=d.balances,t=d.totals;
  setHtml(stats,html`${directoryStat('Số dư thiết lập',d.opening?formatVND(Number(d.opening.cash)+Number(d.opening.bank)):'—',d.opening?'Ngày '+formatDateStr(d.opening.start_on):'Chưa thiết lập')}${directoryStat('Thu trong kỳ',formatVND(t.in),'Không gồm chuyển quỹ','text-good')}${directoryStat('Chi trong kỳ',formatVND(t.out),'Không gồm chuyển quỹ','text-bad')}${directoryStat('Quỹ đã phân loại',b?formatVND(Number(b.cash)+Number(b.bank)):'—','Đến '+formatDateStr(to),'text-accent-ink')}`);
  setHtml(balanceEl,html`<div class="cashbook-balance-main"><div class="cashbook-balance-heading"><h2>Số dư quỹ đến ${formatDateStr(to)}</h2><span class="text-xs text-muted">Thu − chi trong kỳ: ${formatSignedVND(t.net)}</span></div>
   ${!d.opening?html`<p class="text-sm text-muted">Chưa có số dư đầu kỳ. Nhập số dư thực tế trước ngày theo dõi, không tự mặc định 0.</p>`:!b?html`<p class="text-sm text-muted">Khoảng này trước ngày bắt đầu ${formatDateStr(d.opening.start_on)}.</p>`:html`<div class="cashbook-accounts"><div><span>Tiền mặt</span><strong>${formatVND(b.cash)}</strong></div><div><span>Ngân hàng</span><strong>${formatVND(b.bank)}</strong></div><div><span>Chưa phân loại</span><strong class="${Number(b.unassigned_count)?'text-warn':'text-good'}">${b.unassigned_count} giao dịch</strong></div></div>${Number(b.unassigned_count)?html`<p class="text-xs text-warn">Thu − chi chưa phân loại: ${formatSignedVND(b.unassigned_net)}. Số dư quỹ còn tạm tính.</p>`:html`<p class="text-xs text-good">Đã phân loại hết kể từ ngày bắt đầu, chưa đối chiếu sao kê.</p>`}`}
   </div><div class="cashbook-balance-actions"><button class="btn-secondary" data-opening>${d.opening?'Sửa số dư đầu kỳ':'Thiết lập số dư'}</button><a class="btn-secondary" href="#/chi-phi">Quản lý chi phí</a><a class="btn-secondary" href="#/chi-phi/dinh-ky">Chi phí định kỳ</a></div>`);
  enableActions();drawRows();
 }
 const actionButtons=(r,i)=>r.kind.startsWith('manual_')?html`<div class="directory-actions"><button class="btn-secondary" data-edit="${i}">Sửa</button><button class="btn-icon text-bad" data-void="${i}" aria-label="Hủy giao dịch" title="Hủy giao dịch">${icon('trash','size-4')}</button></div>`:html`<button class="btn-secondary" data-classify="${i}">${r.account==='unassigned'?'Chọn quỹ':'Đổi quỹ'}</button>`;
 function rowLabel(r){if(r.kind!=='expense')return r.label;const parts=String(r.label??'').split(' · ');if(parts[0]==='Chi phí'&&EXPENSE_CATEGORIES[parts[1]])parts[1]=EXPENSE_CATEGORIES[parts[1]];return parts.join(' · ');}
 function drawRows(){
  if(!data||!live())return;
  const d=data,rows=cashbookPageRows(d.rows,filterState,searchKey);
  for(const b of section.querySelectorAll('[data-cash-kind]'))b.setAttribute('aria-pressed',String(b.dataset.cashKind===filterState.kind));
  shownPage={page:page+1,pages:Math.max(1,Math.ceil(d.count/50))};setHtml($('[data-cash-pager]',section),directoryPager(shownPage));$('[data-cash-count]',section).textContent=rows.length+' / '+d.rows.length+' dòng · '+d.count+' toàn kỳ';
  if(!rows.length)return setHtml(content,emptyState('Không có giao dịch phù hợp trong trang này'));
  if(!desktop.matches)return setHtml(content,html`<ul class="directory-mobile-list">${rows.map(({r,i})=>html`<li class="card cashbook-mobile-card"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><strong class="block break-words">${rowLabel(r)}</strong><p class="text-xs text-muted">${formatDateStr(r.event_date)} · ${types[r.kind]??r.kind}</p><p class="text-xs ${r.account==='unassigned'?'text-warn':'text-muted'}">${accounts[r.account]}</p></div><strong class="tabular-nums ${r.amount<0?'text-bad':'text-good'}">${formatSignedVND(r.amount)}</strong></div><div class="flex justify-end">${actionButtons(r,i)}</div></li>`)}</ul>`);
  setHtml(content,html`<div class="directory-table-scroll"><table class="table directory-table"><thead><tr><th>Ngày</th><th>Nội dung</th><th>Loại giao dịch</th><th>Hình thức</th><th class="text-right">Thu</th><th class="text-right">Chi</th><th>Thao tác</th></tr></thead><tbody>${rows.map(({r,i})=>html`<tr><td>${formatDateStr(r.event_date)}</td><td class="directory-wrap font-medium">${rowLabel(r)}</td><td>${types[r.kind]??r.kind}</td><td class="${r.account==='unassigned'?'text-warn':''}">${accounts[r.account]}</td><td class="text-right text-good tabular-nums font-semibold">${r.amount>0?formatVND(r.amount):'—'}</td><td class="text-right text-bad tabular-nums font-semibold">${r.amount<0?formatVND(-r.amount):'—'}</td><td>${actionButtons(r,i)}</td></tr>`)}</tbody></table></div>`);
 }
 const money=(v,allowZero=false)=>{const n=parseMoney(v);if(n===null||n<(allowZero?0:1))throw Error('Nhập số tiền hợp lệ');return n;};
 function opening(){
  const old=data.opening;
  const {el}=openModal({title:old?'Sửa số dư đầu kỳ':'Số dư đầu kỳ',submitLabel:'Lưu số dư',body:html`<div class="space-y-3"><p class="text-sm text-warn">Nhập số dư ngay trước các giao dịch của ngày bắt đầu. ${old?'Sửa sẽ tính lại số dư quỹ, không thay đổi doanh thu hay giao dịch nguồn.':''}</p><label class="block text-sm">Ngày bắt đầu<input class="input" type="date" name="date" value="${old?.start_on??todayVN()}" max="${todayVN()}" required/></label><label class="block text-sm">Tiền mặt<input class="input" name="cash" data-money inputmode="numeric" value="${old?.cash??''}" required/></label><label class="block text-sm">Ngân hàng<input class="input" name="bank" data-money inputmode="numeric" value="${old?.bank??''}" required/></label></div>`,onSubmit:async f=>{const args=[f.elements.date.value,money(f.elements.cash.value,true),money(f.elements.bank.value,true)];if(old)await editOpening(old,...args);else await setOpening(...args);toast('Đã lưu số dư đầu kỳ');if(live())void load();}});bindMoneyInputs(el);
 }
 function movement(kind,old=null){
  const id=old?.source_id??crypto.randomUUID(),start=data.opening.start_on;let sent=null;
  const {el}=openModal({title:(old?'Sửa ':'Tạo ')+(kind==='transfer'?'chuyển quỹ':kind==='in'?'phiếu thu':'phiếu chi khác'),submitLabel:old?'Lưu thay đổi':'Ghi sổ',body:html`<div class="space-y-3"><p class="text-sm text-warn">${kind==='transfer'?'Chuyển sang quỹ còn lại, không tính doanh thu/chi phí.':'Chỉ nhập khoản ngoài nghiệp vụ đã có. Không nhập lại tiền bán hàng, thu nợ, chi phí hoặc lương.'}</p><label class="block text-sm">Ngày<input class="input" type="date" name="date" value="${old?.event_date??todayVN()}" min="${start}" max="${todayVN()}" required/></label><label class="block text-sm">${kind==='transfer'?'Quỹ chuyển đi':'Quỹ'}<select class="input" name="account">${options()}</select></label><label class="block text-sm">Số tiền<input class="input" name="amount" data-money inputmode="numeric" value="${old?Math.abs(Number(old.amount)):''}" required/></label><label class="block text-sm">Nội dung<input class="input" name="note" maxlength="300" value="${old?.label??''}" required/></label></div>`,onSubmit:async f=>{const date=f.elements.date.value,account=f.elements.account.value,amount=money(f.elements.amount.value),note=f.elements.note.value.trim();const args=[id,date,kind,account,amount,note],fingerprint=JSON.stringify(args);if(sent&&sent!==fingerprint)throw Error('Yêu cầu trước chưa rõ kết quả. Kiểm tra lại lịch sử.');sent=fingerprint;if(old)await editMovement(old,date,account,amount,note);else await addMovement(...args);toast('Đã lưu sổ quỹ');if(live())void load();}});if(old)$('select',el).value=old.account;el.classList.add('cashbook-side-modal');bindMoneyInputs(el);
 }
 // New expense voucher uses existing expense insert and cash allocation. One write only:
 // if allocation fails, retain the expense and surface the unclassified item, never duplicate.
 function newOut(){
  const id=crypto.randomUUID(),start=data?.opening?.start_on??null;let sent=null,businessAttempted=false;
  const {el}=openModal({title:'Tạo phiếu chi',submitLabel:'Lưu phiếu',autoFocus:false,body:html`<div class="space-y-3"><label class="block text-sm">Số tiền<input class="input text-right" name="amount" data-money inputmode="numeric" required/></label><label class="block text-sm">Nội dung<select class="input" name="category" required><option value="">Chọn nội dung</option>${Object.entries(EXPENSE_CATEGORIES).map(([k,v])=>html`<option value="${k}">${v}</option>`)}</select></label><label class="block text-sm" data-other hidden>Nội dung khác<input class="input" name="custom" maxlength="300"/></label><label class="block text-sm">Hình thức<select class="input" name="account">${options()}</select></label><label class="block text-sm">Ngày<input class="input" type="date" name="date" value="${todayVN()}" max="${todayVN()}" required/></label><label class="block text-sm">Ghi chú<input class="input" name="note" maxlength="300"/></label><label class="flex items-start gap-2 text-sm"><input type="checkbox" class="size-5 accent-accent" name="business" checked ${start?'':'disabled'}/> Tính vào chi phí kinh doanh (báo cáo lãi/lỗ)</label><p class="text-xs text-muted">Bỏ chọn nếu là khoản chi ngoài nghiệp vụ. Không nhập lại tiền lương hoặc chi phí đã ghi. ${start?'':'Thiết lập số dư trước khi ghi chi khác.'}</p></div>`,onSubmit:async form=>{
    const f=form.elements,amount=money(f.amount.value),date=f.date.value,account=f.account.value,category=f.category.value,business=f.business.checked,note=voucherContent({category,custom:f.custom.value,note:f.note.value,business});
    if(!isDateStr(date)||date>todayVN())throw Error('Chọn ngày hợp lệ');
    if(!business&&(!start||date<start))throw Error('Ngày chi khác phải từ ngày bắt đầu quỹ');
    const fingerprint=JSON.stringify([date,amount,account,category,business,note]);if(sent&&sent!==fingerprint)throw Error('Yêu cầu trước chưa rõ kết quả. Kiểm tra lại sổ quỹ.');
    if(business){
      const v=validateExpense({expense_date:date,category,amount:String(amount),note},todayVN());if(!v.ok)throw Error(Object.values(v.errors)[0]);
      if(businessAttempted)throw Error('Kiểm tra lại sổ quỹ trước khi ghi phiếu chi mới.');
      sent=fingerprint;businessAttempted=true;
      try{await createExpense({...v.value,id});}catch(err){throw Error('Chưa xác nhận được phiếu chi. Đóng và kiểm tra Sổ quỹ trước khi nhập lại. '+err.message);}
      try{await classify({kind:'expense',source_id:id,event_date:date,amount:-amount},account);toast('Đã lưu phiếu chi kinh doanh');}catch{toast('Đã ghi chi phí nhưng chưa phân loại quỹ; chọn quỹ ở dòng mới, không ghi lại.','error');}
    }else{sent=fingerprint;await addMovement(id,date,'out',account,amount,note);toast('Đã ghi phiếu chi khác');}
    if(live())void load();
  }});el.classList.add('cashbook-side-modal');bindMoneyInputs(el);
  const category=$('[name=category]',el),extra=$('[data-other]',el),custom=$('[name=custom]',el);
  category.addEventListener('change',()=>{extra.hidden=category.value!=='other';custom.required=category.value==='other';});
 }
 section.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled||busy)return;
  if(b.matches('[data-cash-dates]')){datePanel.hidden=!datePanel.hidden;dateToggle.setAttribute('aria-expanded',String(!datePanel.hidden));return;}
  if(b.matches('[data-filter]')){const f=$('[data-from]',section).value,t=$('[data-to]',section).value;if(!isDateStr(f)||!isDateStr(t)||f>t||t>todayVN()||(Date.parse(t)-Date.parse(f))/86400000>366)return toast('Chọn khoảng ngày hợp lệ (tối đa 367 ngày)','error');from=f;to=t;periodSel.value='custom';page=0;return load();}
  if(!data)return;
  if(b.dataset.cashKind){filterState.kind=b.dataset.cashKind;return drawRows();}
  if(b.matches('[data-dir-page],[data-dir-page-to]')){page=directoryPageTarget(b,shownPage)-1;return load();}
  if(b.hasAttribute('data-opening'))return opening();
  if(b.dataset.new==='out')return newOut();
  if(b.dataset.new&&data.opening)return movement(b.dataset.new);
  if(b.dataset.edit!==undefined){const row=data.rows[Number(b.dataset.edit)];if(!row?.kind.startsWith('manual_'))return;const old=row.kind==='manual_transfer_in'?{...row,kind:'manual_transfer',account:row.account==='cash'?'bank':'cash',amount:-Number(row.amount)}:row;return movement(old.kind.replace('manual_',''),old);}
  if(b.dataset.page){page+=Number(b.dataset.page);return load();}
  if(b.dataset.classify!==undefined){const r=data.rows[Number(b.dataset.classify)];if(!r)return;const {el}=openModal({title:'Phân loại giao dịch',submitLabel:'Lưu',body:html`<div class="space-y-2"><p>${r.label} · ${formatSignedVND(r.amount)}</p><label class="block text-sm">Quỹ<select class="input" name="account"><option value="">Chọn quỹ</option>${options()}</select></label></div>`,onSubmit:async f=>{await classify(r,f.elements.account.value);toast('Đã phân loại');if(live())void load();}});$('select',el).value=r.account==='unassigned'?'':r.account;return;}
  if(b.dataset.void!==undefined){const r=data.rows[Number(b.dataset.void)];if(!r)return;busy=true;try{const reason=await promptReason({title:'Hủy giao dịch sổ quỹ',message:'Hủy giao dịch nhập riêng; chuyển quỹ sẽ hủy cả hai vế.',confirmLabel:'Hủy giao dịch',placeholder:'Lý do bắt buộc'});if(reason===null)return;if(!reason)throw Error('Nhập lý do hủy');await voidMovement(r.source_id,reason);toast('Đã hủy giao dịch');if(live())await load();}catch(err){toast(err.message,'error');}finally{busy=false;}}
 });
 periodSel.addEventListener('change',()=>{if(periodSel.value==='custom'){datePanel.hidden=false;dateToggle.setAttribute('aria-expanded','true');return;}const range=presetRange(periodSel.value,todayVN());from=range.from;to=range.to;setDateValue($('[data-from]',section),from);setDateValue($('[data-to]',section),to);page=0;void load();});
 $('[data-search]',section).addEventListener('input',e=>{filterState.query=e.target.value;drawRows();});
 $('[data-cash-account]',section).addEventListener('change',e=>{filterState.account=e.target.value;drawRows();});
 desktop.addEventListener('change',drawRows);signal?.addEventListener('abort',()=>desktop.removeEventListener('change',drawRows),{once:true});
 void load();
}
