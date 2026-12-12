import { $, html, setHtml } from '../../lib/dom.js';
import { todayVN, addDays, formatDateStr } from '../../lib/dates.js';
import { formatVND } from '../../lib/format.js';
import { mountReminderSummary } from '../customers/reminder-view.js';
import { icon } from '../../lib/ui.js';
import { dashboardStats, dashboardWeek, dashboardAttendance, missingAttendanceEmployees, dashboardPayroll } from './logic.js';

export function renderHome(root, { signal }={}) {
  setHtml(root,html`<section class="home-dashboard">
    <div class="flex items-center justify-between gap-2"><div><h2 class="font-semibold text-fg">Tổng quan hôm nay</h2><p class="text-xs text-muted" data-home-date></p></div><button class="btn-icon" type="button" data-home-refresh aria-label="Làm mới tổng quan">${icon('refresh')}</button></div>
    <div data-home-stats aria-live="polite"></div>
    <div class="card p-3 space-y-2"><div class="flex items-center justify-between gap-2"><h2 class="font-semibold text-fg">Doanh thu 7 ngày</h2><a class="text-sm text-accent-ink" href="#/bao-cao">Báo cáo ›</a></div><div data-home-week></div></div>
    <div class="space-y-2"><h2 class="font-semibold text-fg">Việc cần xử lý</h2><div data-reminders></div><div data-home-tasks class="grid grid-cols-1 gap-2 sm:grid-cols-2"></div><div data-v4-tasks class="grid grid-cols-1 gap-2 sm:grid-cols-2"></div></div>
  </section>`);
  const section=$('section',root),stats=$('[data-home-stats]',section),week=$('[data-home-week]',section),tasks=$('[data-home-tasks]',section),refresh=$('[data-home-refresh]',section),dateLabel=$('[data-home-date]',section);
  const reminder=$('[data-reminders]',section),v4=$('[data-v4-tasks]',section);
  void mountReminderSummary(reminder);
  let seq=0;
  const live=()=>section.isConnected&&!signal?.aborted;
  const card=(label,value,sub,cls,href)=>html`<a href="${href}" class="card p-3 min-w-0"><p class="text-xs text-muted">${label}</p><p class="mt-1 break-words text-lg font-bold tabular-nums ${cls}">${value}</p><p class="text-xs text-muted">${sub}</p></a>`;
  const task=(label,sub,cls,href,glyph)=>html`<a href="${href}" class="card home-reminder"><span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-ink">${icon(glyph)}</span><span class="min-w-0 flex-1"><strong class="block text-sm text-fg">${label}</strong><span class="block text-xs ${cls}">${sub}</span></span><span class="text-accent-ink" aria-hidden="true">›</span></a>`;
  const failed=()=>html`<p class="text-sm text-bad">Chưa tải được dữ liệu. Bấm làm mới để thử lại.</p>`;
  const pending=()=>html`<p class="text-sm text-muted">Đang tải số liệu…</p>`;
  async function load(){
    if(!live())return;
    const id=++seq,today=todayVN();
    dateLabel.textContent=formatDateStr(today);
    refresh.disabled=true;
    setHtml(stats,pending());setHtml(week,pending());setHtml(tasks,pending());setHtml(v4,pending());
    const current=()=>live()&&seq===id;
    try{
      const [{reportOverview},payroll]=await Promise.all([import('../reports/api.js'),import('../payroll/api.js')]);
      if(!current())return;
      const jobs=[
        import('../v4/api.js').then(async v=>{const [p,r]=await Promise.allSettled([v.getPayrollReminder(),v.listRecurring()]);if(!current())return;const pay=p.status==='fulfilled'?p.value:null,expenses=r.status==='fulfilled'?r.value:null,due=expenses?.filter(t=>t.active&&t.next_due<=today).length;setHtml(v4,html`${task('Lịch chốt lương',!pay?'Chưa kiểm tra được':!pay.day?'Chưa bật lịch nhắc':pay.count?pay.count+' người chưa chốt đến '+formatDateStr(pay.due):'Không có kỳ đến hạn chưa chốt',pay&&!pay.count?'text-muted':'text-warn','#/luong','calendar')}${task('Chi phí định kỳ',!expenses?'Chưa kiểm tra được':due?due+' lịch đến hạn':'Không có lịch đến hạn',due?'text-warn':'text-muted','#/chi-phi/dinh-ky','wallet')}`);}).catch(()=>{if(current())setHtml(v4,failed());}),
        Promise.resolve().then(()=>reportOverview({from:today,to:today,includePayroll:true})).then(dashboardStats).then(s=>{if(current())setHtml(stats,html`<div class="grid grid-cols-2 gap-2 lg:grid-cols-4">${card('Doanh thu',formatVND(s.revenue),s.orderCount+' đơn','text-good','#/bao-cao')}${card('Tiền đã thu',formatVND(s.collected),'Bán hàng + thu nợ','text-accent-ink','#/bao-cao')}${card('Chi phí',formatVND(s.expenses),'Gồm lương đã chi','text-warn','#/bao-cao')}${card('Công nợ phải thu',formatVND(s.receivable),'Tổng số dư nợ dương','text-bad','#/khach-hang')}</div>`);}).catch(()=>{if(current())setHtml(stats,failed());}),
        Promise.resolve().then(()=>reportOverview({from:addDays(today,-6),to:today,includePayroll:false})).then(r=>dashboardWeek(r,today)).then(rows=>{if(current())setHtml(week,html`<div class="space-y-2" aria-label="Doanh thu 7 ngày">${rows.map(r=>html`<div class="flex items-center gap-2 text-xs"><span class="w-10 shrink-0 text-muted">${r.label}</span><span class="h-3 min-w-0 flex-1 rounded-full bg-fg/5"><span class="block h-full rounded-full bg-accent" style="width:${r.height}%"></span></span><span class="w-28 shrink-0 text-right tabular-nums">${formatVND(r.revenue)}</span></div>`)}</div>`);}).catch(()=>{if(current())setHtml(week,failed());}),
        Promise.allSettled([Promise.all([payroll.listEmployees(),payroll.listAttendance(today,today),payroll.salaryLocks(today,today)]).then(args=>({...dashboardAttendance(...args,today),names:missingAttendanceEmployees(...args,today).map(e=>e.name)})),payroll.payrollPreview(today).then(dashboardPayroll)]).then(([a,p])=>{if(!current())return;setHtml(tasks,html`${task('Chấm công hôm nay',a.status==='fulfilled'?(a.value.missing?a.value.missing+' / '+a.value.active+' nhân viên chưa chấm'+(a.value.names.length?' · '+a.value.names.slice(0,3).join(', ')+(a.value.names.length>3?'…':''):''):'Không còn ô cần chấm'):'Chưa kiểm tra được',a.status==='fulfilled'&&!a.value.missing?'text-good':'text-warn','#/cham-cong','calendar')}${task('Bảng lương',p.status==='fulfilled'?(p.value?p.value+' người có kỳ chưa chốt':'Không có kỳ chưa chốt'):'Chưa kiểm tra được',p.status==='fulfilled'&&!p.value?'text-good':'text-warn','#/luong','cash')}`);})
      ];
      await Promise.allSettled(jobs);
    }catch{if(current()){setHtml(stats,failed());setHtml(week,failed());setHtml(tasks,failed());setHtml(v4,failed());}}
    finally{if(current())refresh.disabled=false;}
  }
  refresh.addEventListener('click',()=>{reminder.dispatchEvent(new Event('reminder-refresh'));void load();});
  const onVisible=()=>{if(!document.hidden&&live())void load();};
  document.addEventListener('visibilitychange',onVisible);
  signal?.addEventListener('abort',()=>{seq++;document.removeEventListener('visibilitychange',onVisible);},{once:true});
  void load();
}
