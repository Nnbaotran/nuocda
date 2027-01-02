// Trang Nhân viên: danh sách để chấm công & tính lương (nhân viên KHÔNG có tài khoản đăng nhập).
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { todayVN } from '../../lib/dates.js';
import { pageSlice } from '../../lib/list-page.js';
import { directoryStat, directoryPager, directoryPageTarget, nameInitials } from '../../lib/directory-ui.js';
import { formatVND, groupThousands, parseMoney } from '../../lib/format.js';
import { bindMoneyInputs, confirmDialog, emptyState, errorState, icon, loadingState, openModal, showFieldErrors, toast } from '../../lib/ui.js';
import { createEmployee, deleteEmployee, listEmployees, updateEmployee, attendanceWorkspace, payrollWorkspace } from './api.js';
import { searchKey } from '../customers/logic.js';
import { ATT_STATUS, SALARY_TYPES, validateEmployee, employeeDirectoryStats, roundedPayrollNet } from './logic.js';

export function renderEmployees(root, { signal } = {}) {
  const desktop=window.matchMedia('(min-width: 768px)');
  const state={items:[],status:'active',query:'',page:1,size:15,ready:false,records:null,payroll:null};
  const statuses=[['all','Tất cả'],['active','Đang làm việc'],['inactive','Đã nghỉ']];
  const money=n=>n==null?'—':formatVND(n);
  setHtml(root,html`<section class="directory-workbench employee-directory">
    <div class="card directory-kpis" data-directory-stats aria-live="polite"></div>
    <div class="card directory-panel">
      <div class="directory-tabs" role="group" aria-label="Trạng thái nhân viên">${statuses.map(([value,label])=>html`<button type="button" data-status-tab="${value}" aria-pressed="${value===state.status}">${label}<span data-tab-count="${value}">—</span></button>`)}</div>
      <div class="directory-toolbar"><label class="directory-search"><span>${icon('search','size-5')}</span><input type="search" class="input" data-search placeholder="Tìm tên, SĐT, chức vụ…" aria-label="Tìm nhân viên"/></label><a class="btn-secondary" href="#/cham-cong">Chấm công</a><a class="btn-secondary" href="#/luong">Bảng lương</a><button type="button" class="btn-icon" data-refresh title="Làm mới" aria-label="Làm mới">${icon('refresh','size-4')}</button><button type="button" class="btn-primary directory-create" data-add aria-label="Thêm nhân viên">${icon('plus','size-4')} <span class="directory-create-full">Thêm nhân viên</span><span class="directory-create-short" aria-hidden="true">Thêm</span></button></div>
      <div class="directory-list" data-list>${loadingState()}</div>
      <div class="directory-footer"><label>Hiển thị <select class="input" data-size aria-label="Số nhân viên mỗi trang"><option>15</option><option>30</option><option>40</option></select> người</label><div class="directory-pager" data-pager></div><span class="directory-result-count" data-count></span></div>
    </div>
  </section>`);
  const section=$('section',root),listEl=$('[data-list]',section),stats=$('[data-directory-stats]',section),pager=$('[data-pager]',section);
  const active=()=>!signal?.aborted&&root.isConnected;
  let requestId=0,shownPage=pageSlice([],1,15),today=todayVN();
  const scheduleDraw=frameTask(root,draw,signal);
  function drawStats(){
    const s=employeeDirectoryStats(state.items,state.records,state.payroll,today);
    setHtml(stats,html`${directoryStat('Nhân viên',state.ready?s.count:null,state.ready?s.active+' đang làm việc':'')}${directoryStat('Chấm công hôm nay',s.recorded==null?null:s.recorded+' / '+s.active,'Số người đã ghi nhận','text-accent-ink')}${directoryStat('Lương dự kiến phải trả',money(s.payable),'Kỳ chưa chốt','text-warn')}${directoryStat('Ứng lương kỳ mở',money(s.advance),'Theo bảng lương','text-accent-ink')}`);
  }
  async function load(){
    if(!active())return;
    const id=++requestId,current=()=>active()&&id===requestId;today=todayVN();Object.assign(state,{ready:false,records:null,payroll:null});
    scheduleDraw.cancel();drawStats();setHtml(listEl,loadingState());setHtml(pager,'');$('[data-count]',section).textContent='';
    const attendance=attendanceWorkspace(today,today).then(value=>({value}),error=>({error}));
    const payroll=payrollWorkspace(today,today.slice(0,7)+'-01',today).then(value=>({value}),error=>({error}));
    try{
      const items=await listEmployees();if(!current())return;state.items=items;state.ready=true;draw();
      await Promise.all([
        attendance.then(r=>{if(current()){state.records=Array.isArray(r.value?.recs)?r.value.recs:null;draw();}}),
        payroll.then(r=>{if(current()){state.payroll=Array.isArray(r.value?.rows)?r.value.rows:null;draw();}}),
      ]);
    }catch(err){if(current())setHtml(listEl,errorState(err.message,load));}
  }
  function draw(){
    if(!active()||!state.ready)return;drawStats();
    for(const [v] of statuses){$('[data-tab-count="'+v+'"]',section).textContent=String(state.items.filter(e=>v==='all'||(v==='active')===e.is_active).length);$('[data-status-tab="'+v+'"]',section).setAttribute('aria-pressed',String(state.status===v));}
    const q=searchKey(state.query).trim(),rows=state.items.filter(e=>(state.status==='all'||(state.status==='active')===e.is_active)&&(!q||searchKey([e.name,e.phone,e.position].join(' ')).includes(q)));
    shownPage=pageSlice(rows,state.page,state.size);state.page=shownPage.page;setHtml(pager,directoryPager(shownPage));$('[data-count]',section).textContent=rows.length+' người';
    if(!state.items.length)return setHtml(listEl,emptyState('Chưa có nhân viên nào',html`<button class="btn-primary" data-add>${icon('plus','size-4')} Thêm nhân viên đầu tiên</button>`));
    if(!rows.length)return setHtml(listEl,emptyState('Không có nhân viên phù hợp'));
    const attendance=new Map((state.records??[]).filter(r=>r.work_date===today).map(r=>[r.employee_id,r]));
    const payroll=new Map((state.payroll??[]).filter(r=>r.can_close).map(r=>[r.employee_id,r]));
    const att=e=>!e.is_active?'—':state.records?(ATT_STATUS[attendance.get(e.id)?.status]?.label??(attendance.has(e.id)?'Đã chấm':'Chưa chấm')):'—';
    const net=e=>state.payroll?money(payroll.has(e.id)?roundedPayrollNet(payroll.get(e.id).net_pay):0):'—';
    const actions=e=>html`<div class="directory-actions"><button type="button" class="btn-secondary" data-edit="${e.id}" title="Sửa ${e.name}" aria-label="Sửa ${e.name}">${icon('edit','size-4')} <span class="directory-edit-label">Sửa</span></button><button type="button" class="btn-icon hover:text-bad" data-delete="${e.id}" aria-label="Xoá ${e.name}" title="Xoá ${e.name}">${icon('trash','size-4')}</button></div>`;
    if(!desktop.matches){setHtml(listEl,html`<ul class="directory-mobile-list">${shownPage.rows.map(e=>html`<li class="card employee-card directory-mobile-card"><span class="directory-avatar">${nameInitials(e.name)}</span><span class="min-w-0 flex-1"><strong class="block text-fg">${e.name}</strong><span class="block text-xs text-muted">${[e.position,e.phone].filter(Boolean).join(' · ')||'Chưa có chức vụ'}</span><span class="block text-sm font-semibold text-accent-ink">${formatVND(e.salary_amount)} <span class="text-xs text-muted">${SALARY_TYPES[e.salary_type]?.unit??''}</span></span><span class="text-xs text-muted">${e.is_active?att(e):'Nghỉ việc'}</span></span>${actions(e)}</li>`)}</ul>`);return;}
    setHtml(listEl,html`<div class="directory-table-scroll"><table class="table directory-table"><thead><tr><th>Nhân viên</th><th>Chức vụ</th><th>Số điện thoại</th><th class="text-right">Mức lương</th><th>Chấm công hôm nay</th><th class="text-right">Lương kỳ mở</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${shownPage.rows.map(e=>html`<tr><td><div class="directory-person"><span class="directory-avatar">${nameInitials(e.name)}</span><strong>${e.name}</strong></div></td><td>${e.position||'—'}</td><td>${e.phone||'—'}</td><td class="text-right tabular-nums"><strong>${formatVND(e.salary_amount)}</strong><span class="block text-xs text-muted">${SALARY_TYPES[e.salary_type]?.unit??''}</span></td><td>${att(e)}</td><td class="text-right tabular-nums">${net(e)}</td><td><span class="${e.is_active?'badge-green':'badge-gray'}">${e.is_active?'Đang làm việc':'Nghỉ việc'}</span></td><td>${actions(e)}</td></tr>`)}</tbody></table></div>`);
  }

  function openForm(emp) {
    const editing = Boolean(emp);
    const e = emp ?? { name: '', phone: '', position: '', salary_type: 'monthly', salary_amount: 0, note: '', is_active: true };
    const { el } = openModal({
      title: editing ? 'Sửa nhân viên' : 'Thêm nhân viên',
      compact: true, wide: true,
      submitLabel: editing ? 'Lưu thay đổi' : 'Thêm nhân viên',
      body: html`<div class="employee-form grid grid-cols-2 gap-2">
        <div class="col-span-2">
          <label class="field-label" for="ef-name">Họ tên *</label>
          <input class="input" id="ef-name" name="name" maxlength="100" value="${e.name}" required />
          <p class="field-error hidden" data-error-for="name"></p>
        </div>
        <div class="contents">
          <div>
            <label class="field-label" for="ef-pos">Chức vụ</label>
            <input class="input" id="ef-pos" name="position" maxlength="60" value="${e.position}" placeholder="VD: Giao hàng" />
            <p class="field-error hidden" data-error-for="position"></p>
          </div>
          <div>
            <label class="field-label" for="ef-phone">Số điện thoại</label>
            <input class="input" id="ef-phone" name="phone" type="tel" inputmode="tel" maxlength="20" value="${e.phone}" />
            <p class="field-error hidden" data-error-for="phone"></p>
          </div>
        </div>
        <fieldset class="col-span-2">
          <legend class="field-label">Cách trả lương *</legend>
          <div class="grid grid-cols-2 gap-2">
            ${Object.entries(SALARY_TYPES).map(([k, t]) => html`<label class="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-fg/10 bg-fg/[0.03] px-3 has-[:checked]:border-accent/50 has-[:checked]:bg-accent/10">
              <input type="radio" name="salary_type" value="${k}" class="accent-accent" ${e.salary_type === k ? 'checked' : ''} /> ${t.label}
            </label>`)}
          </div>
        </fieldset>
        <div class="col-span-2">
          <label class="field-label" for="ef-salary">Mức lương (₫) *</label>
          <input class="input text-right text-lg font-semibold tabular-nums" id="ef-salary" name="salary_amount" data-money inputmode="numeric" value="${groupThousands(e.salary_amount)}" />
          <p class="mt-1 text-xs text-subtle">Lương tháng ÷ số ngày tháng × số công.</p>
          <p class="field-error hidden" data-error-for="salary_amount"></p>
        </div>
        <div class="col-span-2">
          <label class="field-label" for="ef-note">Ghi chú</label>
          <input class="input" id="ef-note" name="note" maxlength="300" value="${e.note}" />
          <p class="field-error hidden" data-error-for="note"></p>
        </div>
        <label class="col-span-2 flex min-h-10 cursor-pointer items-center gap-3 rounded-xl border border-fg/10 bg-fg/[0.03] px-3">
          <input type="checkbox" name="is_active" class="size-5 accent-accent" ${e.is_active ? 'checked' : ''} /> Đang làm việc
        </label>
      </div>`,
      onSubmit: async (form) => {
        const f = form.elements;
        const { ok, value, errors } = validateEmployee(
          { name: f.name.value, phone: f.phone.value, position: f.position.value, salary_type: f.salary_type.value, salary_amount: f.salary_amount.value, note: f.note.value, is_active: f.is_active.checked },
          parseMoney,
        );
        showFieldErrors(form, errors);
        if (!ok) return false;
        if (editing) await updateEmployee(e.id, value);
        else await createEmployee(value);
        toast(editing ? 'Đã lưu nhân viên' : 'Đã thêm nhân viên');
        load();
      },
    });
    bindMoneyInputs(el);
  }

  async function remove(emp) {
    if (!(await confirmDialog({ title: 'Xoá nhân viên', message: `Xoá "${emp.name}"? Nếu người này đã có chấm công, hãy sửa và bỏ tích "Đang làm việc" thay vì xoá.`, confirmLabel: 'Xoá' }))) return;
    try {
      await deleteEmployee(emp.id);
      toast('Đã xoá nhân viên');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  section.addEventListener('click',ev=>{
    const b=ev.target.closest('button');if(!b)return;
    if(b.matches('[data-dir-page],[data-dir-page-to]')){state.page=directoryPageTarget(b,shownPage);draw();return;}
    if(b.dataset.statusTab){state.status=b.dataset.statusTab;state.page=1;draw();return;}
    if(b.matches('[data-refresh]')){void load();return;}
    if(b.matches('[data-add]'))openForm(null);
    if(b.dataset.edit){const item=state.items.find(x=>x.id===b.dataset.edit);if(item)openForm(item);}
    if(b.dataset.delete){const item=state.items.find(x=>x.id===b.dataset.delete);if(item)void remove(item);}
  });
  $('[data-search]',section).addEventListener('input',e=>{state.query=e.target.value;state.page=1;scheduleDraw();});
  $('[data-size]',section).addEventListener('change',e=>{state.size=Number(e.target.value);state.page=1;draw();});
  desktop.addEventListener('change',draw);signal?.addEventListener('abort',()=>desktop.removeEventListener('change',draw),{once:true});
  load();
}
