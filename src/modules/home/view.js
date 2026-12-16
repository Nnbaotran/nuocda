import { latestRead } from '../../lib/cache.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { todayVN, formatDateStr, addDays } from '../../lib/dates.js';
import { formatVND } from '../../lib/format.js';
import { mountReminderSummary } from '../customers/reminder-view.js';
import { icon } from '../../lib/ui.js';
import {reportOverview} from '../reports/api.js';
import {homeAttendance,homePayroll,homeSchedule,homeWeek,nextHomeTaskDelay} from './api.js';
import { dashboardStats, dashboardWeek } from './logic.js';

export function renderHome(root, { signal }={}) {
  setHtml(root,html`<section class="home-dashboard">
    <div class="flex items-center justify-between gap-2"><div><h2 class="font-semibold text-fg">Tổng quan hôm nay</h2><p class="text-xs text-muted" data-home-date></p></div><button class="btn-icon" type="button" data-home-refresh aria-label="Làm mới tổng quan">${icon('refresh')}</button></div>
    <div data-home-stats aria-live="polite"></div>
    <div class="card p-3 space-y-2"><div class="flex items-center justify-between gap-2"><h2 class="font-semibold text-fg">Doanh thu 7 ngày</h2><a class="text-sm text-accent-ink" href="#/bao-cao">Báo cáo ›</a></div><div data-home-week></div></div>
    <div class="space-y-2"><h2 class="font-semibold text-fg">Việc cần xử lý</h2><div data-reminders></div><div class="grid grid-cols-1 gap-2 sm:grid-cols-2"><div data-attendance-task></div><div data-payroll-task></div></div><div data-v4-tasks class="grid grid-cols-1 gap-2 sm:grid-cols-2"></div></div>
  </section>`);
  const section=$('section',root),stats=$('[data-home-stats]',section),week=$('[data-home-week]',section),attendance=$('[data-attendance-task]',section),payroll=$('[data-payroll-task]',section),refresh=$('[data-home-refresh]',section),dateLabel=$('[data-home-date]',section);
  const reminder=$('[data-reminders]',section),v4=$('[data-v4-tasks]',section);
  void mountReminderSummary(reminder);
  let seq=0,taskSeq=0,shownDay=todayVN(),timer;
  const reads=latestRead(signal);
  const live=()=>section.isConnected&&!signal?.aborted;
  const card=(label,value,sub,cls,href)=>html`<a href="${href}" class="card p-3 min-w-0"><p class="text-xs text-muted">${label}</p><p class="mt-1 break-words text-lg font-bold tabular-nums ${cls}">${value}</p><p class="text-xs text-muted">${sub}</p></a>`;
  const task=(label,sub,cls,href,glyph)=>html`<a href="${href}" class="card home-reminder"><span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-ink">${icon(glyph)}</span><span class="min-w-0 flex-1"><strong class="block text-sm text-fg">${label}</strong><span class="block text-xs ${cls}">${sub}</span></span><span class="text-accent-ink" aria-hidden="true">›</span></a>`;
  const failed=()=>html`<p class="text-sm text-bad">Chưa tải được dữ liệu. Bấm làm mới để thử lại.</p>`;
  const pending=()=>html`<p class="text-sm text-muted">Đang tải số liệu…</p>`;
  function scheduleNext(){
    clearTimeout(timer);if(!live()||document.hidden)return;
    const day=todayVN(),midnight=Date.parse(addDays(day,1)+'T00:00:00+07:00')-Date.now();
    timer=setTimeout(()=>{if(!live()||document.hidden)return;if(todayVN()!==shownDay){void load();}else void loadTasks();reminder.dispatchEvent(new Event('reminder-check'));},Math.max(1000,Math.min(nextHomeTaskDelay(day),midnight)));
  }
  async function loadTasks(force=false){
    if(!live())return;
    const id=++taskSeq,today=todayVN(),current=()=>live()&&taskSeq===id;
    if(today!==shownDay){shownDay=today;for(const el of [attendance,payroll,v4])setHtml(el,pending());}
    for(const el of [attendance,payroll,v4])if(!el.firstElementChild)setHtml(el,pending());
    await Promise.allSettled([
        homeSchedule(today,force).then(({pay,due})=>{if(!current())return;setHtml(v4,html`${task('Lịch chốt lương',!pay.day?'Chưa bật lịch nhắc':pay.count?pay.count+' người chưa chốt đến '+formatDateStr(pay.due):'Không có kỳ đến hạn chưa chốt',!pay.count?'text-muted':'text-warn','#/luong','calendar')}${task('Chi phí định kỳ',due?due+' lịch đến hạn':'Không có lịch đến hạn',due?'text-warn':'text-muted','#/chi-phi/dinh-ky','wallet')}`);}).catch(()=>{if(current())setHtml(v4,failed());}),
        homeAttendance(today,force).then(a=>{if(!current())return;const names=a.names;setHtml(attendance,task('Chấm công hôm nay',a.missing?a.missing+' / '+a.active+' nhân viên chưa chấm'+(names.length?' · '+names.slice(0,3).join(', ')+(names.length>3?'…':''):''):'Không còn ô cần chấm',a.missing?'text-warn':'text-good','#/cham-cong','calendar'));}).catch(()=>{if(current())setHtml(attendance,failed());}),
        homePayroll(today,force).then(count=>{if(current())setHtml(payroll,task('Bảng lương',count?count+' người có kỳ chưa chốt':'Không có kỳ chưa chốt',count?'text-warn':'text-good','#/luong','cash'));}).catch(()=>{if(current())setHtml(payroll,failed());})
    ]);
    if(current())scheduleNext();
  }
  async function load(force=false){
    if(!live())return;
    const id=++seq,today=todayVN(),readSignal=reads.begin();
    dateLabel.textContent=formatDateStr(today);
    refresh.disabled=true;
    setHtml(stats,pending());setHtml(week,pending());
    const current=()=>live()&&seq===id&&!readSignal.aborted;
    try{
      const jobs=[
        loadTasks(force),
        Promise.resolve().then(()=>reportOverview({from:today,to:today,includePayroll:true,signal:readSignal})).then(dashboardStats).then(s=>{if(current())setHtml(stats,html`<div class="grid grid-cols-2 gap-2 lg:grid-cols-4">${card('Doanh thu',formatVND(s.revenue),s.orderCount+' đơn','text-good','#/bao-cao')}${card('Tiền đã thu',formatVND(s.collected),'Bán hàng + thu nợ','text-accent-ink','#/bao-cao')}${card('Chi phí',formatVND(s.expenses),'Gồm lương đã chi','text-warn','#/bao-cao')}${card('Công nợ phải thu',formatVND(s.receivable),'Tổng số dư nợ dương','text-bad','#/khach-hang')}</div>`);}).catch(()=>{if(current())setHtml(stats,failed());}),
        homeWeek(today,readSignal).then(r=>dashboardWeek(r,today)).then(rows=>{if(current())setHtml(week,html`<div class="space-y-2" aria-label="Doanh thu 7 ngày">${rows.map(r=>html`<div class="flex items-center gap-2 text-xs"><span class="w-10 shrink-0 text-muted">${r.label}</span><span class="h-3 min-w-0 flex-1 rounded-full bg-fg/5"><span class="block h-full rounded-full bg-accent" style="width:${r.height}%"></span></span><span class="w-28 shrink-0 text-right tabular-nums">${formatVND(r.revenue)}</span></div>`)}</div>`);}).catch(()=>{if(current())setHtml(week,failed());}),

      ];
      await Promise.allSettled(jobs);
    }catch{if(current()){setHtml(stats,failed());setHtml(week,failed());}}
    finally{if(current())refresh.disabled=false;}
  }
  refresh.addEventListener('click',()=>{reminder.dispatchEvent(new Event('reminder-refresh'));void load(true);});
  const onVisible=()=>{if(document.hidden){clearTimeout(timer);return;}if(live()&&!refresh.disabled)void load();};
  document.addEventListener('visibilitychange',onVisible);
  signal?.addEventListener('abort',()=>{seq++;taskSeq++;clearTimeout(timer);document.removeEventListener('visibilitychange',onVisible);},{once:true});
  void load();
}
