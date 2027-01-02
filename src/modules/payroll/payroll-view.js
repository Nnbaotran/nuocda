// Per-person payroll; server snapshots and atomic write authority.
import {formatDateStr,isDateStr,todayVN} from '../../lib/dates.js';
import {setDateValue,validateDateFields} from '../../lib/date-input.js';
import {$,$$,html,setHtml} from '../../lib/dom.js';
import {downloadText} from '../../lib/download.js';
import {formatQty,formatVND} from '../../lib/format.js';
import {bindMoneyInputs,confirmDialog,emptyState,errorState,icon,loadingState,moneyValue,openModal,promptReason,showFieldErrors,toast} from '../../lib/ui.js';
import {settlePayroll,recordAdvance,deleteAdvance,payrollWorkspace,listSalaryHistory,salaryCorrectionCells,correctSalaryDays,voidSalaryBatch,deleteVoidedSalaryBatch,createAdjustment,deleteAdjustment,listEmployees} from './api.js';
import {correctedSalary,correctionGridTotals,daysInMonth,monthLabel,monthRange,payrollCashTotal,roundedPayrollNet,SALARY_TYPES,toCSV} from './logic.js';
import {currentMonth,mountMonthPicker} from './month-picker.js';

export function renderAdvances(root, context={}) { return renderPayroll(root,{...context,advancesOnly:true}); }
export function renderPayroll(root,{signal,advancesOnly=false}={}) {
 const desktop=window.matchMedia('(min-width:768px)');
 const state={ym:currentMonth(),closeDate:todayVN(),rows:[],adjustments:[],advances:[],locks:[],selected:new Set(),busy:false,ready:false};
 const active=()=>!signal?.aborted&&root.isConnected;
 setHtml(root,html`<section class="space-y-3"><div class="card p-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]" data-cutoff-panel><label class="sr-only sm:not-sr-only sm:whitespace-nowrap text-sm font-medium" for="payroll-close-date">Ngày chốt lương</label><input class="input min-w-0" id="payroll-close-date" aria-label="Ngày chốt lương" data-close-date type="date" value="${state.closeDate}" max="${todayVN()}" required/><button class="btn-secondary whitespace-nowrap px-3 text-xs sm:text-sm" aria-label="Lịch nhắc chốt lương" data-payroll-reminder><span class="sm:hidden">Lịch nhắc</span><span class="hidden sm:inline">Lịch nhắc chốt lương</span></button></div><div data-body>${loadingState(3)}</div></section>`);
 const section=$('section',root),body=$('[data-body]',section),cutoffPanel=$('[data-cutoff-panel]',section),dateInput=$('[data-close-date]',section),dateDisplay=$('#payroll-close-date-display',section);
 if(advancesOnly)cutoffPanel.style.display='none';
 $('[data-payroll-reminder]',section).addEventListener('click',async e=>{const b=e.currentTarget;if(b.disabled)return;b.disabled=true;try{const {openPayrollReminder}=await import('../v4/payroll-reminder.js');if(active())await openPayrollReminder();}catch(err){toast(err.message,'error');}finally{b.disabled=false;}});
 let loadId=0;
 async function load(){
   if(!active())return;
   const id=++loadId,ym=state.ym,closeDate=state.closeDate,{from,to}=monthRange(ym);
   state.ready=false;state.selected.clear();setHtml(body,loadingState(3));
   try{
     const {rows,adjustments,advances,locks}=await payrollWorkspace(closeDate,from,to);
     if(!active()||id!==loadId)return;
     Object.assign(state,{rows,adjustments,advances,locks,ready:true});draw();
   }catch(err){if(active()&&id===loadId)setHtml(body,errorState(err.message,load));}
 }
 const chosen=()=>state.rows.filter(r=>r.can_close&&state.selected.has(r.employee_id));
 const locked=(id,date)=>state.locks.some(x=>x.employee_id===id&&date<=x.period_end);
 const sum=(rows,key)=>rows.reduce((a,r)=>a+Number(r[key]??0),0);
 const check=r=>html`<input type="checkbox" class="size-5 shrink-0 accent-accent" data-select="${r.employee_id}" aria-label="Chọn ${r.employee_name}" ${state.selected.has(r.employee_id)?'checked':''} ${r.can_close?'':'disabled'}/>`;
 const period=r=>!r.period_start?'Chưa phát sinh kỳ lương':r.can_close?`${formatDateStr(r.period_start)} – ${formatDateStr(r.period_end)}`:Number(r.carry_in)<0?'Đã chốt · Dư âm chuyển kỳ':'Không có kỳ chưa chốt đến ngày này';
 const money=(n)=>html`<span class="whitespace-nowrap tabular-nums ${Number(n)<0?'text-bad':'text-accent-ink'}">${formatVND(n)}</span>`;
 // The rounded amount is the settlement authority; exact amount is reference only.
 const netMoney=(n,exact=n,rounded=roundedPayrollNet(n))=>html`<span class="inline-flex flex-col items-end whitespace-nowrap leading-tight"><span class="text-xl font-bold tabular-nums">${money(rounded)}</span><span class="text-good text-[10px] font-normal">Thực tế : ${formatVND(exact)}</span></span>`;
 const advanceList=()=>html`<div class="space-y-2"><h3 class="font-semibold">Ứng lương trong tháng</h3>${!state.advances.length?html`<p class="text-sm text-muted">Chưa có khoản ứng.</p>`:html`<ul class="divide-y divide-fg/5 rounded-2xl bg-surface">${state.advances.map(a=>html`<li class="flex items-center gap-2 px-3 py-2"><span class="min-w-0 flex-1">${a.employees?.name??''}<span class="block text-xs text-muted">${formatDateStr(a.paid_on)}${a.effective_date!==a.paid_on?' · trừ từ '+formatDateStr(a.effective_date):''}</span></span><strong>${money(a.amount)}</strong>${locked(a.employee_id,a.effective_date)?html`<span class="text-xs text-muted">Đã chốt</span>`:html`<button type="button" class="btn-icon text-bad" data-del-advance="${a.id}" aria-label="Xoá khoản ứng">${icon('trash')}</button>`}</li>`)}</ul>`}</div>`;
 function drawAdvances(){
   setHtml(body,html`<div class="space-y-3"><div class="card p-3 flex flex-wrap items-center justify-between gap-3"><div><p class="text-sm text-muted">Tổng các khoản ứng trong ${monthLabel(state.ym)}</p><strong class="text-xl font-bold tabular-nums">${formatVND(sum(state.advances,'amount'))}</strong><p class="text-xs text-muted">${state.advances.length} khoản ứng</p></div><button class="btn-primary" data-advance>${icon('plus','size-4')} Ứng tiền</button></div><div class="card p-3"><div data-picker></div></div><div class="card p-3">${advanceList()}</div></div>`);
   mountMonthPicker($('[data-picker]',body),{value:state.ym,onChange:ym=>{state.ym=ym;void load();}});
 }
 function draw(){
   if(!active()||!state.ready)return;
   if(advancesOnly){drawAdvances();return;}
   const rows=state.rows;
   setHtml(body,html`<div class="space-y-3">
    <div class="card payroll-summary p-3">
     <div class="min-w-0"><p class="text-xs text-muted">Tổng tiền chi trả lương cho nhân viên · đến ${formatDateStr(state.closeDate)}</p><p class="text-2xl font-bold tabular-nums">${money(payrollCashTotal(rows.filter(r=>r.can_close)))}</p><p class="text-xs text-muted" data-selected-total></p></div>
     <div class="payroll-actions">
      <button class="btn-secondary" data-advance>Ứng lương</button>
      <button class="btn-secondary" data-history>Xem lại</button>
      <button class="btn-secondary" data-export>Xuất CSV</button>
      <button class="btn-primary" data-close disabled>Chốt lương</button>
     </div>
    </div>
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-5 accent-accent" data-all-select/> Chọn tất cả nhân viên chưa chốt</label>
    ${!rows.length?emptyState('Chưa có nhân viên trong kỳ này'):!desktop.matches?html`<ul class="space-y-2">
      ${rows.map(r=>html`<li class="card p-3">
       <div class="flex items-center gap-2">${check(r)}<span class="min-w-0 flex-1 font-bold">${r.employee_name}</span>${netMoney(r.net_pay)}</div>
       <p class="mt-1 text-xs text-muted">${period(r)} · ${formatQty(r.work_units)} công</p>
       <p class="text-xs text-muted">${SALARY_TYPES[r.salary_type].label} ${formatVND(r.salary_amount)}${r.salary_type==='monthly'?' · chia 30 công':''}</p>
       <div class="mt-2 grid grid-cols-3 gap-1 text-xs">
        <div><p class="text-muted">Theo công</p>${money(r.base_pay)}</div><div><p class="text-muted">Thưởng / phạt</p>${money(Number(r.bonus)-Number(r.penalty))}</div><div><p class="text-muted">Ứng / nợ cũ</p>${money(-Number(r.advance_amount)+Number(r.carry_in))}</div>
       </div></li>`)}
    </ul>`:html`<div class="table-wrap"><table class="table"><thead><tr><th>Chọn</th><th>Nhân viên / kỳ</th><th>Công</th><th class="text-right">Theo công</th><th class="text-right">Thưởng</th><th class="text-right">Phạt</th><th class="text-right">Ứng lương</th><th class="text-right">Số dư trước</th><th class="text-right">Thực lĩnh</th></tr></thead><tbody>
     ${rows.map(r=>html`<tr><td>${check(r)}</td><td class="font-medium">${r.employee_name}<span class="block text-xs text-muted">${period(r)}</span></td><td>${formatQty(r.work_units)}</td><td class="text-right">${money(r.base_pay)}</td><td class="text-right">${money(r.bonus)}</td><td class="text-right">${money(r.penalty)}</td><td class="text-right">${money(r.advance_amount)}</td><td class="text-right">${money(r.carry_in)}</td><td class="text-right font-bold">${netMoney(r.net_pay)}</td></tr>`)}
    </tbody></table></div>`}
    <div class="card p-3 space-y-2"><p class="text-xs text-muted">Tháng xem thưởng/phạt và ứng lương (không giới hạn kỳ chốt lương)</p><div data-picker></div></div>
    <div class="space-y-2"><div class="flex items-center justify-between"><h3 class="font-semibold">Thưởng / phạt trong tháng</h3><button class="btn-secondary" data-add-adj>${icon('plus','size-4')} Thêm</button></div>
     ${!state.adjustments.length?html`<p class="text-sm text-muted">Chưa có khoản thưởng/phạt.</p>`:html`<ul class="divide-y divide-fg/5 rounded-2xl bg-surface">${state.adjustments.map(a=>html`<li class="flex items-center gap-2 px-3 py-2"><div class="min-w-0 flex-1"><p class="font-medium">${a.employees?.name??''}</p><p class="text-xs text-muted">${formatDateStr(a.adj_date)} · ${a.reason}</p></div>${money(a.kind==='bonus'?a.amount:-Number(a.amount))}${locked(a.employee_id,a.adj_date)?html`<span class="text-xs text-muted">Đã chốt</span>`:html`<button class="btn-icon" data-del-adj="${a.id}" aria-label="Xóa khoản">${icon('trash')}</button>`}</li>`)}</ul>`}
    </div>
    ${advanceList()}
   </div>`);
   mountMonthPicker($('[data-picker]',body),{value:state.ym,onChange:ym=>{state.ym=ym;void load();}});
   syncSelection();
 }
 function syncSelection(){
   dateInput.disabled=state.busy;
   if(dateDisplay)dateDisplay.disabled=state.busy;
   dateInput.max=todayVN();
   const rows=chosen(),eligible=new Set(state.rows.filter(r=>r.can_close).map(r=>r.employee_id));
   const all=$('[data-all-select]',body);
   if(all){all.checked=eligible.size>0&&rows.length===eligible.size;all.indeterminate=rows.length>0&&!all.checked;all.disabled=!eligible.size||state.busy;}
   const btn=$('[data-close]',body);if(btn)btn.disabled=!rows.length||state.busy;
   for(const input of $$('[data-select]',body)){input.checked=state.selected.has(input.dataset.select);input.disabled=state.busy||!eligible.has(input.dataset.select);}
   const total=$('[data-selected-total]',body);
   if(total)total.textContent=`Đã chọn ${rows.length} người · Chi ${formatVND(payrollCashTotal(rows))} · Nợ chuyển kỳ ${formatVND(rows.reduce((s,r)=>s+Math.min(0,roundedPayrollNet(r.net_pay)),0))}`;
 }
 const refreshDateLimit=()=>{dateInput.max=todayVN();};
 dateInput.addEventListener('focus',refreshDateLimit);
 dateDisplay?.addEventListener('focus',refreshDateLimit);
 dateInput.addEventListener('change',()=>{
   const next=dateInput.value;
   if(state.busy||!isDateStr(next)||next>todayVN()){
     setDateValue(dateInput,state.closeDate);
     if(!state.busy)toast('Chọn ngày chốt hợp lệ, không sau hôm nay.','error');
     return;
   }
   if(next===state.closeDate)return;
   state.closeDate=next;
   void load();
 });
 body.addEventListener('change',e=>{
   if(state.busy){syncSelection();return;}
   if(e.target.matches('[data-all-select]')){state.selected=new Set(e.target.checked?state.rows.filter(r=>r.can_close).map(r=>r.employee_id):[]);}
   else if(e.target.matches('[data-select]')){if(e.target.checked)state.selected.add(e.target.dataset.select);else state.selected.delete(e.target.dataset.select);}
   syncSelection();
 });
 async function closeSelected(){
   if(state.busy)return;
   if(!validateDateFields(cutoffPanel)||dateInput.value!==state.closeDate)return toast('Chọn và kiểm tra lại ngày chốt lương.','error');
   const rows=chosen(),date=state.closeDate,id=crypto.randomUUID();
   if(!rows.length)return;
   state.busy=true;syncSelection();
   try{
     const cash=payrollCashTotal(rows);
     const carry=rows.reduce((s,r)=>s+Math.min(0,roundedPayrollNet(r.net_pay)),0);
     if(!(await confirmDialog({title:'Chốt lương',message:`Chốt ${rows.length} người đến ${formatDateStr(rows[0].period_end)}. Tiền trả ${formatVND(cash)}, số dư âm chuyển kỳ ${formatVND(carry)}. Kỳ lương tính riêng từng nhân viên, từ ngày tiếp theo sau lần chốt gần nhất hoặc ngày bắt đầu phát sinh lương đến ngày chốt đã chọn. Ngày chi tiền vẫn ghi nhận theo ngày thực tế thao tác. Xác nhận đã trả tiền thực tế cho người có lương dương?`,confirmLabel:'Xác nhận đã trả',danger:false})))return;
     if(!active()||!state.ready||state.closeDate!==date)return;
     if(date>todayVN()||rows.some(r=>r.period_end!==date)){toast('Ngày chốt đã thay đổi. Vui lòng kiểm tra lại bảng lương.','error');await load();return;}
     await settlePayroll(date,rows,id);toast('Đã lưu phiếu chốt lương');await load();
   }catch(err){toast(err.message,'error');await load();}
   finally{state.busy=false;if(active())syncSelection();}
 }
 async function openAdvance(){
   const emps=(await listEmployees()).filter(e=>e.is_active);
   if(!active()||!emps.length)return;
   const id=crypto.randomUUID();let submitted=null;
   const {el}=openModal({title:'Ứng lương',submitLabel:'Ứng tiền',compact:true,autoFocus:false,
     body:html`<div class="space-y-3"><label class="block text-sm">Nhân viên<select class="input" name="employee_id">${emps.map(e=>html`<option value="${e.id}">${e.name}</option>`)}</select></label><label class="block text-sm">Ngày ứng<input class="input" type="date" name="paid_on" value="${todayVN()}" min="2000-01-01" max="${todayVN()}" required/></label><label class="block text-sm">Số tiền ứng<input class="input text-right" name="amount" data-money inputmode="numeric" required/></label><p class="text-xs text-muted">Tiền ứng sẽ khấu trừ vào kỳ lương chưa chốt. Ứng sau khi đã chốt hôm nay sẽ tính từ ngày mai.</p></div>`,
     onSubmit:async form=>{const employee=form.elements.employee_id.value,amount=moneyValue(form.elements.amount),paidOn=form.elements.paid_on.value;if(!isDateStr(paidOn)||paidOn<'2000-01-01'||paidOn>todayVN())throw Error('Ngày ứng không hợp lệ');if(!Number.isSafeInteger(amount)||amount<=0||amount>10000000000)throw new Error('Nhập số tiền hợp lệ');if(submitted&&(submitted.employee!==employee||submitted.amount!==amount||submitted.paidOn!==paidOn))throw new Error('Yêu cầu trước chưa rõ kết quả. Đóng và kiểm tra lịch sử trước khi nhập khác.');submitted={employee,amount,paidOn};await recordAdvance(employee,amount,id,paidOn);state.ym=paidOn.slice(0,7);toast('Đã ghi nhận ứng lương');void load();}
   });bindMoneyInputs(el);
 }
 async function openHistory(){
   const {el}=openModal({title:'Lịch sử chốt lương',wide:true,body:html`<div data-history-body>${loadingState(2)}</div>`});
   const panel=$('[data-history-body]',el);let page=0,rows=[],total=0,seq=0,busy=false;
   const periodTitle=b=>{
     const starts=b.salary_payouts.map(p=>p.period_start??p.snapshot?.period_start).filter(Boolean).sort();
     return 'Kỳ lương '+formatDateStr(starts[0]??b.period_end)+' - '+formatDateStr(b.period_end);
   };
   function openDetails(batch){
     const {el:detail}=openModal({title:periodTitle(batch),wide:true,body:html`<div class="space-y-3">
       <p class="text-sm text-muted">Ngày chi: ${formatDateStr(batch.paid_on)} · ${batch.salary_payouts.length} người · Chi ${formatVND(sum(batch.salary_payouts,'paid_amount'))}</p>
       ${batch.voided_at?html`<p class="text-sm text-bad">Đã hủy · ${batch.void_reason}</p>`:''}
       <div class="space-y-2">${batch.salary_payouts.map(p=>{const c=correctedSalary(p);return html`<div class="flex items-center justify-between gap-2 border-b border-fg/10 pb-2 text-sm"><div class="min-w-0 flex-1"><p>${p.snapshot.employee_name}</p><p class="text-xs text-muted">${formatDateStr(p.period_start??p.snapshot.period_start)} – ${formatDateStr(p.period_end??p.snapshot.period_end)}</p><p class="text-xs text-muted">Công: ${formatQty(c.units)}${p.salary_corrections?.length?' (gốc '+formatQty(p.snapshot.work_units)+') · Điều chỉnh '+formatVND(c.delta):''}</p></div><span>${p.snapshot.payout_rounding==='nearest1000_v1'?netMoney(c.net,c.exactNet,c.net):money(c.net)}<span class="block text-xs text-muted">Đã trả ${formatVND(p.paid_amount)}</span><button type="button" class="btn-secondary mt-1" data-person-pdf="${p.employee_id}">PDF riêng</button></span></div>`;})}</div>
       <button class="btn-secondary w-full" data-detail-pdf>Tải PDF</button>
     </div>`});
     detail.addEventListener('click',async e=>{const b=e.target.closest('[data-person-pdf]');if(!b||b.disabled)return;b.disabled=true;try{const {downloadPersonSalaryPDF}=await import('./salary-pdf.js');await downloadPersonSalaryPDF(batch,b.dataset.personPdf);}catch(err){toast(err.message,'error');}finally{b.disabled=false;}});
     const pdf=$('[data-detail-pdf]',detail);
     pdf.addEventListener('click',async()=>{if(pdf.disabled)return;pdf.disabled=true;try{const {downloadSalaryPDF}=await import('./salary-pdf.js');await downloadSalaryPDF(batch);}catch(err){toast(err.message,'error');}finally{pdf.disabled=false;}});
   }
   async function refresh(){
     const id=++seq;setHtml(panel,loadingState(2));
     try{
       const data=await listSalaryHistory(page);
       if(!panel.isConnected||id!==seq)return;
       rows=data.rows;total=data.total;
       if(page>0&&page*20>=total){page=Math.max(0,Math.ceil(total/20)-1);await refresh();return;}
       setHtml(panel,html`<div class="space-y-2">${!rows.length?emptyState('Chưa có phiếu chốt lương'):rows.map(b=>html`<div class="card p-3 flex flex-wrap items-center justify-between gap-2">
         <div class="min-w-0 flex-1"><p class="font-semibold text-sm">${periodTitle(b)}</p><p class="text-xs text-muted">${b.salary_payouts.length} người · Chi ${formatVND(sum(b.salary_payouts,'paid_amount'))} ${b.voided_at?html`<span class="text-bad">· Đã hủy</span>`:''}</p></div>
         <div class="flex shrink-0 gap-1"><button class="btn-secondary px-3" data-view="${b.id}">Xem</button><button class="btn-secondary px-3" data-correct="${b.id}" ${b.voided_at?'disabled':''}>Sửa</button><button class="btn-secondary text-bad px-3" data-delete="${b.id}" ${!b.voided_at&&b.salary_payouts.some(p=>p.salary_corrections?.length)?'disabled':''}>Xóa</button></div>
       </div>`)}<div class="flex items-center justify-center gap-2"><button class="btn-secondary" data-history-page="-1" ${!page?'disabled':''}>Trước</button><span>${page+1}/${Math.max(1,Math.ceil(total/20))}</span><button class="btn-secondary" data-history-page="1" ${(page+1)*20>=total?'disabled':''}>Sau</button></div></div>`);
     }catch(err){if(panel.isConnected&&id===seq)setHtml(panel,errorState(err.message,refresh));}
   }
   panel.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled||busy)return;try{
     if(b.dataset.historyPage){page+=Number(b.dataset.historyPage);await refresh();}
     else if(b.dataset.view){const batch=rows.find(x=>x.id===b.dataset.view);if(batch)openDetails(batch);}
     else if(b.dataset.correct){
       busy=true;b.disabled=true;
       const batch=rows.find(x=>x.id===b.dataset.correct);
       if(!batch||batch.voided_at)return;
       const cells=await salaryCorrectionCells(batch.id);
       if(!panel.isConnected||!cells.length)return;
       const months=[...new Set(cells.map(c=>c.work_date.slice(0,7)))].sort();
       const payouts=[...batch.salary_payouts].sort((a,b)=>a.snapshot.employee_name.localeCompare(b.snapshot.employee_name,'vi'));
       const byKey=new Map(cells.map(c=>[c.employee_id+'|'+c.work_date,c]));
       const pending=new Map(),id=crypto.randomUUID();let submitted=null,ym=months.at(-1);
       const {el:edit}=openModal({title:'Sửa bảng công đã chốt',submitLabel:'Lưu',wide:true,
        body:html`<div class="space-y-3"><p class="text-xs text-muted">Tích ngày đi làm còn thiếu hoặc bỏ tích ngày sai. Chỉ sửa trong kỳ của từng nhân viên; nửa công và công đặc biệt giữ nguyên.</p><label class="block text-sm">Tháng<select class="input" name="month">${months.map(m=>html`<option value="${m}" ${m===ym?'selected':''}>${monthLabel(m)}</option>`)}</select></label><div data-correction-grid></div><p data-correction-total class="text-sm font-medium"></p><p class="text-xs text-muted">Chênh lệch cộng/trừ kỳ lương tiếp theo. Bảng chấm công đọc lại số công mới nhưng vẫn khóa ngày đã chốt.</p></div>`,
        onSubmit:async()=>{const changes=[...pending.values()].sort((a,b)=>(a.employee_id+a.work_date).localeCompare(b.employee_id+b.work_date));if(!changes.length)throw new Error('Chưa chọn ngày thay đổi');const next=JSON.stringify(changes);if(submitted&&submitted!==next)throw new Error('Yêu cầu trước chưa rõ kết quả. Mở lại lịch sử trước khi sửa khác.');submitted=next;await correctSalaryDays(batch.id,changes,id);toast('Đã lưu và cập nhật bảng công');void refresh();void load();}
       });
       const grid=$('[data-correction-grid]',edit),total=$('[data-correction-total]',edit);
       function drawGrid(){
        const days=Array.from({length:daysInMonth(ym)},(_,i)=>ym+'-'+String(i+1).padStart(2,'0'));
        const totals=correctionGridTotals(payouts,cells,[...pending.values()]);
        setHtml(grid,html`<div class="overflow-x-auto rounded-xl border border-fg/10"><table class="border-separate border-spacing-0 text-xs"><thead><tr><th class="sticky left-0 z-10 bg-surface px-2 py-2 text-left">Nhân viên</th>${days.map(d=>html`<th class="min-w-8 px-1 py-2">${d.slice(8)}</th>`)}<th class="sticky right-0 bg-surface px-2">Công</th></tr></thead><tbody>${payouts.map(p=>html`<tr><th class="sticky left-0 z-10 bg-surface px-2 py-2 text-left whitespace-nowrap">${p.snapshot.employee_name}</th>${days.map(d=>{const key=p.employee_id+'|'+d,c=byKey.get(key),change=pending.get(key),u=Number(change?.new_units??c?.units??0);return html`<td class="border-t border-fg/5 p-1 text-center">${!c?html`<span class="text-muted">—</span>`:u!==0&&u!==1?html`<span title="Công đặc biệt – giữ nguyên">${formatQty(u)}</span>`:html`<input type="checkbox" class="size-5 accent-accent" data-day-key="${key}" aria-label="${p.snapshot.employee_name} ${formatDateStr(d)}" ${u===1?'checked':''}/>`}</td>`;})}<td class="sticky right-0 bg-surface px-2 text-right whitespace-nowrap">${formatQty(totals.byEmployee[p.employee_id]?.months[ym]?.units??0)}</td></tr>`)}</tbody></table></div>`);
        total.textContent='Đã sửa '+pending.size+' ngày · Chênh lệch '+formatVND(totals.delta);
       }
       $('[name=month]',edit).addEventListener('change',e=>{ym=e.target.value;drawGrid();});
       grid.addEventListener('change',e=>{const key=e.target.dataset.dayKey,c=byKey.get(key);if(!c||submitted)return;const next=e.target.checked?1:0;if(next===Number(c.units))pending.delete(key);else pending.set(key,{employee_id:c.employee_id,work_date:c.work_date,old_units:Number(c.units),new_units:next});drawGrid();});
       drawGrid();
     }
     else if(b.dataset.delete){
       busy=true;b.disabled=true;
       const batch=rows.find(x=>x.id===b.dataset.delete);
       if(!batch)return;
       if(batch.voided_at){
         if(!await confirmDialog({title:'Xóa phiếu đã hủy',message:'Xóa phiếu này khỏi lịch sử chốt lương? Dấu vết kiểm toán vẫn được giữ; không thay đổi bảng công hoặc số tiền đã chốt hợp lệ.',confirmLabel:'Xóa'}))return;
         await deleteVoidedSalaryBatch(batch.id);toast('Đã xóa phiếu khỏi lịch sử');
       }else{
         const reason=await promptReason({title:'Hủy phiếu chốt lương',message:'Phiếu còn hiệu lực. Chỉ hủy khi phiếu ghi sai hoặc tiền đã được hoàn trả. Hủy sẽ mở lại kỳ và tính lại số dư; sau đó có thể xóa phiếu khỏi lịch sử.',confirmLabel:'Hủy phiếu',placeholder:'Lý do bắt buộc'});
         if(reason===null)return;if(!reason)throw new Error('Cần nhập lý do hủy');
         await voidSalaryBatch(batch.id,reason);toast('Đã hủy phiếu. Có thể xóa khỏi lịch sử.');void load();
       }
       await refresh();
     }
   }catch(err){toast(err.message,'error');}finally{busy=false;b.disabled=false;}});
   await refresh();
 }
  async function openAdjustment() {
    let emps;
    try {
      emps = await listEmployees();
    } catch (err) {
      return toast(err.message, 'error');
    }
    const active = emps.filter((e) => e.is_active);
    if (!active.length) return toast('Chưa có nhân viên đang làm', 'error');
    const ym=state.ym;
    const { from, to } = monthRange(ym);
    const today = todayVN();
    const defDate = today >= from && today <= to ? today : to;
    const { el } = openModal({
      title: `Thêm thưởng / phạt – ${monthLabel(state.ym)}`,
      submitLabel: 'Lưu',
      body: html`<div class="space-y-4">
        <div>
          <label class="field-label" for="adj-emp">Nhân viên *</label>
          <select class="input" id="adj-emp" name="employee_id">${active.map((e) => html`<option value="${e.id}">${e.name}</option>`)}</select>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <label class="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-fg/10 bg-fg/[0.03] px-3 has-[:checked]:border-emerald-400/50 has-[:checked]:bg-emerald-500/10">
            <input type="radio" name="kind" value="bonus" class="accent-emerald-400" checked /> Thưởng</label>
          <label class="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-fg/10 bg-fg/[0.03] px-3 has-[:checked]:border-rose-400/50 has-[:checked]:bg-rose-500/10">
            <input type="radio" name="kind" value="penalty" class="accent-rose-400" /> Phạt</label>
        </div>
        <div>
          <label class="field-label" for="adj-amount">Số tiền (₫) *</label>
          <input class="input text-right text-lg font-semibold tabular-nums" id="adj-amount" name="amount" data-money inputmode="numeric" />
          <p class="field-error hidden" data-error-for="amount"></p>
        </div>
        <div>
          <label class="field-label" for="adj-date">Ngày *</label>
          <input class="input" id="adj-date" name="adj_date" type="date" value="${defDate}" min="${from}" max="${today<to?today:to}" />
          <p class="field-error hidden" data-error-for="adj_date"></p>
        </div>
        <div>
          <label class="field-label" for="adj-reason">Lý do *</label>
          <input class="input" id="adj-reason" name="reason" maxlength="300" placeholder="VD: đi trễ, làm thêm ca…" />
          <p class="field-error hidden" data-error-for="reason"></p>
        </div>
      </div>`,
      onSubmit: async (form) => {
        const f = form.elements;
        const amount = moneyValue(f.amount);
        const errors = {};
        if (!amount || amount <= 0) errors.amount = 'Nhập số tiền lớn hơn 0';
        if (!f.adj_date.value || f.adj_date.value < from || f.adj_date.value > to || f.adj_date.value > today) errors.adj_date = `Chọn ngày trong ${monthLabel(ym).toLowerCase()}`;
        if (!f.reason.value.trim()) errors.reason = 'Vui lòng ghi lý do';
        showFieldErrors(form, errors);
        if (Object.keys(errors).length) return false;
        await createAdjustment({ employee_id: f.employee_id.value, kind: f.kind.value, amount, adj_date: f.adj_date.value, reason: f.reason.value.trim() });
        toast(f.kind.value === 'bonus' ? 'Đã thêm thưởng' : 'Đã thêm phạt');
        load();
      },
    });
    bindMoneyInputs(el);
  }


 function exportCSV(){
   const rows=chosen().length?chosen():state.rows;
   downloadText('bang-luong-'+state.closeDate+'.csv',toCSV(rows,[{key:'employee_name',label:'Nhân viên'},{key:'period_start',label:'Từ ngày'},{key:'period_end',label:'Đến ngày'},{key:'work_units',label:'Công'},{key:'base_pay',label:'Lương theo công'},{key:'bonus',label:'Thưởng'},{key:'penalty',label:'Phạt'},{key:'advance_amount',label:'Ứng'},{key:'carry_in',label:'Số dư trước'},{value:r=>roundedPayrollNet(r.net_pay),label:'Thực lĩnh'},{key:'net_pay',label:'Thực tế (tham khảo)'}]));
 }
 section.addEventListener('click',async ev=>{
   const b=ev.target.closest('button');if(!b||b.disabled||state.busy)return;
   try{if(b.matches('[data-export]'))exportCSV();else if(b.matches('[data-close]'))await closeSelected();else if(b.matches('[data-advance]'))await openAdvance();else if(b.matches('[data-history]'))await openHistory();else if(b.matches('[data-add-adj]'))await openAdjustment();else if(b.dataset.delAdvance){const a=state.advances.find(x=>x.id===b.dataset.delAdvance);if(!a||locked(a.employee_id,a.effective_date))return;b.disabled=true;try{if(await confirmDialog({title:'Xoá khoản ứng lương',message:`Xoá khoản ứng ${formatVND(a.amount)} ngày ${formatDateStr(a.paid_on)} của ${a.employees?.name??''}? Bảng lương và sổ quỹ sẽ được tính lại.`,confirmLabel:'Xoá'})){await deleteAdvance(a.id);toast('Đã xoá khoản ứng lương');await load();}}finally{b.disabled=false;}}else if(b.dataset.delAdj){if(await confirmDialog({title:'Xóa thưởng/phạt',message:'Xóa khoản này?',confirmLabel:'Xóa'})){await deleteAdjustment(b.dataset.delAdj);void load();}}}catch(err){toast(err.message,'error');}
 });
 const onResize=()=>draw();desktop.addEventListener('change',onResize);signal?.addEventListener('abort',()=>desktop.removeEventListener('change',onResize),{once:true});
 void load();
}
