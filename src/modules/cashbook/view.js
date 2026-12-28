import { $,html,setHtml } from '../../lib/dom.js';
import { todayVN,formatDateStr,isDateStr } from '../../lib/dates.js';
import { formatVND,formatSignedVND,parseMoney } from '../../lib/format.js';
import { bindMoneyInputs,openModal,promptReason,toast,loadingState,errorState,emptyState,statCard } from '../../lib/ui.js';
import { cashOverview,setOpening,editOpening,classify,addMovement,editMovement,voidMovement } from './api.js';

const accounts={cash:'Tiền mặt',bank:'Ngân hàng',unassigned:'Chưa phân loại'};
const types={sale:'Bán hàng',debt:'Thu nợ',expense:'Chi phí',advance:'Ứng lương',salary:'Chốt lương',legacy_salary:'Lương lịch sử',manual_in:'Thu khác',manual_out:'Chi khác',manual_transfer:'Chuyển quỹ (đi)',manual_transfer_in:'Chuyển quỹ (đến)'};
const options=()=>html`<option value="cash">Tiền mặt</option><option value="bank">Ngân hàng</option>`;
export function renderCashbook(root,{signal}={}){
 const today=todayVN();let from=today.slice(0,7)+'-01',to=today,page=0,seq=0,data=null,busy=false;
 setHtml(root,html`<section class="space-y-3"><div class="card p-3 space-y-2"><div class="grid grid-cols-2 gap-2"><label class="text-sm">Từ ngày<input class="input" type="date" data-from value="${from}" max="${today}" required/></label><label class="text-sm">Đến ngày<input class="input" type="date" data-to value="${to}" max="${today}" required/></label></div><button class="btn-secondary w-full" data-filter>Áp dụng / Làm mới</button></div><div data-content>${loadingState(2)}</div></section>`);
 const section=$('section',root),content=$('[data-content]',section);
 const live=()=>section.isConnected&&!signal?.aborted;
 async function load(){
  const n=++seq;data=null;setHtml(content,loadingState(2));
  try{const d=await cashOverview(from,to,page);if(!live()||n!==seq)return;data=d;if(page>0&&page*50>=d.count){page=Math.max(0,Math.ceil(d.count/50)-1);return load();}draw();}
  catch(e){if(live()&&n===seq)setHtml(content,errorState(e.message,load));}
 }
 function draw(){
  const d=data,b=d.balances,t=d.totals;
  setHtml(content,html`<div class="space-y-3">
   <div class="grid grid-cols-2 gap-2">${statCard('Tổng thu',formatVND(t.in),{cls:'text-good'})}${statCard('Tổng chi',formatVND(t.out),{cls:'text-bad'})}${statCard('Thu − chi',formatSignedVND(t.net))}${statCard('Chưa phân loại',String(t.unassigned_count),{sub:'Giao dịch trong khoảng'})}</div>
   <div class="card space-y-2"><h2 class="font-semibold">Số dư quỹ đến ${formatDateStr(to)}</h2>
    ${!d.opening?html`<p class="text-sm text-muted">Chưa có số dư đầu kỳ. Nhập số dư thực tế trước ngày bắt đầu theo dõi, không tự mặc định bằng 0.</p><button class="btn-primary w-full" data-opening>Thiết lập số dư đầu kỳ</button>`:!b?html`<p class="text-sm text-muted">Khoảng này trước ngày bắt đầu ${formatDateStr(d.opening.start_on)}.</p>`:html`<div class="grid grid-cols-2 gap-2">${statCard('Tiền mặt',formatVND(b.cash))}${statCard('Ngân hàng',formatVND(b.bank))}</div><p class="text-xs text-muted">Từ ${formatDateStr(d.opening.start_on)} · Tổng theo dữ liệu đã phân loại: ${formatVND(Number(b.cash)+Number(b.bank))}</p>${Number(b.unassigned_count)?html`<p class="text-sm text-warn">${b.unassigned_count} giao dịch chưa phân loại · Thu − chi ${formatSignedVND(b.unassigned_net)}. Số dư quỹ còn tạm tính.</p>`:html`<p class="text-xs text-good">Đã phân loại hết giao dịch kể từ ngày bắt đầu (chưa đối chiếu sao kê).</p>`}`}
    ${d.opening?html`<div class="grid grid-cols-2 gap-2"><button class="btn-secondary col-span-2" data-opening>Sửa số dư đầu kỳ</button><button class="btn-secondary" data-new="in">Thu khác</button><button class="btn-secondary" data-new="out">Chi khác</button><button class="btn-primary col-span-2" data-new="transfer">Chuyển tiền giữa quỹ</button></div>`:''}
   </div>
   <div class="card p-3 space-y-2"><h2 class="font-semibold">Giao dịch (${d.count})</h2><p class="text-xs text-muted">Đơn hàng, thu nợ, chi phí và lương tự cập nhật theo dữ liệu nguồn. Muốn sửa số tiền, sửa tại nghiệp vụ gốc.</p>
   ${!d.rows.length?emptyState('Không có giao dịch'):html`<ul class="cashbook-transactions divide-y divide-fg/10">${d.rows.map((r,i)=>html`<li class="py-3 space-y-1"><div class="flex items-start justify-between gap-2"><div class="min-w-0 flex-1"><p class="font-medium break-words">${r.label}</p><p class="text-xs text-muted">${formatDateStr(r.event_date)} · ${types[r.kind]}</p></div><strong class="shrink-0 tabular-nums ${r.amount<0?'text-bad':'text-good'}">${formatSignedVND(r.amount)}</strong></div><div class="flex items-center justify-between gap-2"><span class="text-xs ${r.account==='unassigned'?'text-warn':'text-muted'}">${accounts[r.account]}</span>${r.kind.startsWith('manual_')?html`<div class="flex gap-2"><button class="btn-secondary" data-edit="${i}">Sửa</button><button class="btn-secondary text-bad" data-void="${i}">Hủy</button></div>`:html`<button class="btn-secondary" data-classify="${i}">${r.account==='unassigned'?'Chọn quỹ':'Đổi quỹ'}</button>`}</div></li>`)}</ul>`}
   <div class="flex items-center justify-between"><button class="btn-secondary" data-page="-1" ${page===0?'disabled':''}>Trước</button><span class="text-sm">${page+1}/${Math.max(1,Math.ceil(d.count/50))}</span><button class="btn-secondary" data-page="1" ${(page+1)*50>=d.count?'disabled':''}>Sau</button></div></div></div>`);
 }
 const money=(v,allowZero=false)=>{const n=parseMoney(v);if(n===null||n<(allowZero?0:1))throw Error('Nhập số tiền hợp lệ');return n;};
 function opening(){
  const old=data.opening;
  const {el}=openModal({title:old?'Sửa số dư đầu kỳ':'Số dư đầu kỳ',submitLabel:'Lưu số dư',body:html`<div class="space-y-3"><p class="text-sm text-warn">Nhập số dư ngay trước các giao dịch của ngày bắt đầu. ${old?'Sửa sẽ tính lại số dư quỹ, không thay đổi doanh thu hay giao dịch nguồn.':''}</p><label class="block text-sm">Ngày bắt đầu<input class="input" type="date" name="date" value="${old?.start_on??todayVN()}" max="${todayVN()}" required/></label><label class="block text-sm">Tiền mặt<input class="input" name="cash" data-money inputmode="numeric" value="${old?.cash??''}" required/></label><label class="block text-sm">Ngân hàng<input class="input" name="bank" data-money inputmode="numeric" value="${old?.bank??''}" required/></label></div>`,onSubmit:async f=>{const args=[f.elements.date.value,money(f.elements.cash.value,true),money(f.elements.bank.value,true)];if(old)await editOpening(old,...args);else await setOpening(...args);toast('Đã lưu số dư đầu kỳ');if(live())void load();}});bindMoneyInputs(el);
 }
 function movement(kind,old=null){
  const id=old?.source_id??crypto.randomUUID(),start=data.opening.start_on;let sent=null;
  const {el}=openModal({title:(old?'Sửa ':'')+(kind==='transfer'?'chuyển quỹ':kind==='in'?'thu khác':'chi khác'),submitLabel:old?'Lưu thay đổi':'Ghi sổ',body:html`<div class="space-y-3"><p class="text-sm text-warn">${kind==='transfer'?'Chuyển sang quỹ còn lại, không tính doanh thu/chi phí.':'Chỉ nhập khoản ngoài nghiệp vụ đã có. Không nhập lại tiền bán hàng, thu nợ, chi phí hoặc lương.'}</p><label class="block text-sm">Ngày<input class="input" type="date" name="date" value="${old?.event_date??todayVN()}" min="${start}" max="${todayVN()}" required/></label><label class="block text-sm">${kind==='transfer'?'Quỹ chuyển đi':'Quỹ'}<select class="input" name="account">${options()}</select></label><label class="block text-sm">Số tiền<input class="input" name="amount" data-money inputmode="numeric" value="${old?Math.abs(Number(old.amount)):''}" required/></label><label class="block text-sm">Nội dung<input class="input" name="note" maxlength="300" value="${old?.label??''}" required/></label></div>`,onSubmit:async f=>{const date=f.elements.date.value,account=f.elements.account.value,amount=money(f.elements.amount.value),note=f.elements.note.value.trim();const args=[id,date,kind,account,amount,note],fingerprint=JSON.stringify(args);if(sent&&sent!==fingerprint)throw Error('Yêu cầu trước chưa rõ kết quả. Kiểm tra lại lịch sử.');sent=fingerprint;if(old)await editMovement(old,date,account,amount,note);else await addMovement(...args);toast('Đã lưu sổ quỹ');if(live())void load();}});if(old)$('select',el).value=old.account;bindMoneyInputs(el);
 }
 section.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled||busy)return;
  if(b.matches('[data-filter]')){const f=$('[data-from]',section).value,t=$('[data-to]',section).value;if(!isDateStr(f)||!isDateStr(t)||f>t||t>todayVN()||(Date.parse(t)-Date.parse(f))/86400000>366)return toast('Chọn khoảng ngày hợp lệ (tối đa 367 ngày)','error');from=f;to=t;page=0;return load();}
  if(!data)return;
  if(b.hasAttribute('data-opening'))return opening();
  if(b.dataset.new)return movement(b.dataset.new);
  if(b.dataset.edit!==undefined){const row=data.rows[Number(b.dataset.edit)];if(!row?.kind.startsWith('manual_'))return;const old=row.kind==='manual_transfer_in'?{...row,kind:'manual_transfer',account:row.account==='cash'?'bank':'cash',amount:-Number(row.amount)}:row;return movement(old.kind.replace('manual_',''),old);}
  if(b.dataset.page){page+=Number(b.dataset.page);return load();}
  if(b.dataset.classify!==undefined){const r=data.rows[Number(b.dataset.classify)];if(!r)return;const {el}=openModal({title:'Phân loại giao dịch',submitLabel:'Lưu',body:html`<div class="space-y-2"><p>${r.label} · ${formatSignedVND(r.amount)}</p><label class="block text-sm">Quỹ<select class="input" name="account"><option value="">Chọn quỹ</option>${options()}</select></label></div>`,onSubmit:async f=>{await classify(r,f.elements.account.value);toast('Đã phân loại');if(live())void load();}});$('select',el).value=r.account==='unassigned'?'':r.account;return;}
  if(b.dataset.void!==undefined){const r=data.rows[Number(b.dataset.void)];if(!r)return;busy=true;try{const reason=await promptReason({title:'Hủy giao dịch sổ quỹ',message:'Hủy giao dịch nhập riêng; chuyển quỹ sẽ hủy cả hai vế.',confirmLabel:'Hủy giao dịch',placeholder:'Lý do bắt buộc'});if(reason===null)return;if(!reason)throw Error('Nhập lý do hủy');await voidMovement(r.source_id,reason);toast('Đã hủy giao dịch');if(live())await load();}catch(err){toast(err.message,'error');}finally{busy=false;}}
 });
 void load();
}
