import { latestRead } from '../../lib/cache.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { todayVN, formatDateStr, addDays, presetRange } from '../../lib/dates.js';
import { formatVND, formatQty, formatDateTime } from '../../lib/format.js';
import { mountReminderSummary } from '../customers/reminder-view.js';
import { icon } from '../../lib/ui.js';
import {reportOverview} from '../reports/api.js';
import {homeAttendance,homePayroll,homeSchedule,nextHomeTaskDelay} from './api.js';
import { dashboardStats, dashboardPeriodRows, dashboardRanking, dashboardDebt } from './logic.js';
import { listOrdersPage } from '../orders/api.js';
import { cashOverview } from '../cashbook/api.js';
import { compactVND, niceTicks } from '../reports/logic.js';

export function renderHome(root, { signal }={}) {
  setHtml(root,html`<section class="home-dashboard home-retail-dashboard">
    <div class="home-dashboard-heading"><div><p class="text-sm text-muted" data-home-date></p></div><button class="btn-icon" type="button" data-home-refresh aria-label="Làm mới tổng quan" title="Làm mới tổng quan">${icon('refresh')}</button></div>
    <div class="home-main-column">
      <div class="card home-today-panel"><h2>Kết quả bán hàng hôm nay</h2><div data-home-stats aria-live="polite"></div></div>
      <div class="card home-revenue-panel">
        <div class="home-panel-head"><h2><span>Doanh thu</span> <strong class="home-chart-total" data-home-total>—</strong></h2><select class="input home-period-select" data-home-period aria-label="Khoảng doanh thu"><option value="month">Tháng này</option><option value="7d">7 ngày qua</option><option value="lastmonth">Tháng trước</option></select></div>
        <div class="home-chart-tabs" aria-label="Nhóm biểu đồ"><button data-home-group="day" aria-pressed="true">Theo ngày</button><button data-home-group="weekday" aria-pressed="false">Theo thứ</button><a href="#/bao-cao">Báo cáo ›</a></div>
        <div data-home-week aria-live="polite"></div>
      </div>
      <div class="home-rank-grid">
        <div class="card home-rank-panel"><div class="home-panel-head"><h2>Top 10 hàng bán chạy</h2><select data-home-product-metric class="input" aria-label="Xếp hạng sản phẩm"><option value="revenue">Theo doanh thu</option><option value="quantity">Theo số lượng</option></select></div><div data-home-products></div></div>
        <div class="card home-rank-panel"><div class="home-panel-head"><h2>Top 10 khách mua nhiều nhất</h2></div><div data-home-customers></div></div>
      </div>
    </div>
    <aside class="card home-activity-panel">
      <h2>Thông báo</h2><div data-home-notice></div><div data-home-cash></div>
      <div class="home-notice-stack"><div data-reminders></div><div data-attendance-task></div><div data-payroll-task></div><div data-v4-tasks></div></div>
      <div class="home-panel-head home-activity-head"><h2>Đơn hàng gần đây</h2><a href="#/don-hang" class="text-sm text-accent-ink">Xem tất cả ›</a></div>
      <div data-home-recent aria-live="polite"></div>
    </aside>
  </section>`);
  const section=$('section',root),stats=$('[data-home-stats]',section),week=$('[data-home-week]',section),attendance=$('[data-attendance-task]',section),payroll=$('[data-payroll-task]',section),refresh=$('[data-home-refresh]',section),dateLabel=$('[data-home-date]',section);
  const reminder=$('[data-reminders]',section),v4=$('[data-v4-tasks]',section),notice=$('[data-home-notice]',section),cash=$('[data-home-cash]',section),recent=$('[data-home-recent]',section),period=$('[data-home-period]',section),chartTotal=$('[data-home-total]',section),products=$('[data-home-products]',section),customers=$('[data-home-customers]',section),productMetric=$('[data-home-product-metric]',section);
  let selectedGroup='day',periodData=null,periodSeq=0,lastChartSize='';
  void mountReminderSummary(reminder);
  let seq=0,taskSeq=0,shownDay=todayVN(),timer;
  const reads=latestRead(signal), periodReads=latestRead(signal);
  const live=()=>section.isConnected&&!signal?.aborted;
  const card=(label,value,sub,cls,href,glyph)=>html`<a href="${href}" class="home-metric"><span class="home-metric-icon ${cls}">${icon(glyph)}</span><span class="min-w-0"><span class="home-metric-label">${label}</span><strong class="home-metric-value ${cls}">${value}</strong><span class="home-metric-sub">${sub}</span></span></a>`;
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
  // Fixed physical chart height: period length changes only bar width, not layout.
  const chartSize=()=>({
    available:Math.max(260,Math.floor(week.clientWidth)),
    height:Number.parseFloat(getComputedStyle(week).getPropertyValue('--home-chart-height'))||242,
  });
  function drawChart(){
    if(!periodData||!live())return;
    const {data,range}=periodData,rows=dashboardPeriodRows(data,range,selectedGroup);
    const ticks=niceTicks(0,Math.max(0,...rows.map(r=>r.revenue))),max=Math.max(1,ticks.at(-1));
    const {available,height}=chartSize();lastChartSize=available+':'+height;
    const width=Math.max(available,rows.length*20+56),left=44,right=12,top=10,bottom=28,innerW=width-left-right,innerH=height-top-bottom,step=innerW/Math.max(rows.length,1),bar=Math.min(36,step*.72);
    const every=Math.max(1,Math.ceil(42/step));
    setHtml(chartTotal,formatVND(dashboardStats(data).revenue));
    setHtml(week,html`<div class="home-chart-scroll" tabindex="0" aria-label="Biểu đồ có thể cuộn ngang"><svg class="home-chart" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="width:${width}px;height:${height}px" role="img" aria-label="Doanh thu ${selectedGroup==='day'?'theo ngày':'theo thứ trong tuần'}">
      ${ticks.map(t=>{const y=top+innerH*(1-t/max);return html`<line x1="${left}" x2="${width-right}" y1="${y}" y2="${y}" class="home-chart-grid"/><text x="${left-8}" y="${y+4}" text-anchor="end" class="home-chart-label">${compactVND(t)}</text>`;})}
      ${rows.map((r,i)=>{const x=left+step*(i+.5),h=innerH*Math.max(0,r.revenue)/max;return html`<g><title>${r.label}: ${formatVND(r.revenue)}</title><rect x="${x-bar/2}" y="${top+innerH-h}" width="${bar}" height="${h}" rx="2" class="home-chart-bar"/>${i===rows.length-1||(i%every===0&&(rows.length-1-i>=every||i===0))?html`<text x="${x}" y="${height-13}" text-anchor="middle" class="home-chart-label">${r.label}</text>`:''}</g>`;})}
    </svg></div><p class="home-chart-hint">Vuốt ngang để xem thêm ngày</p><p class="home-chart-legend"><span></span> Doanh thu đơn còn hiệu lực · ${formatDateStr(range.from)} – ${formatDateStr(range.to)}</p>`);
  }
  function drawRanking(el,rows,metric,customer=false){
    const ranked=dashboardRanking(rows,metric),max=Math.max(1,...ranked.map(r=>r.value));
    setHtml(el,ranked.length?html`<div class="home-rank-list">${ranked.map(r=>html`<div class="home-rank-row"><span class="home-rank-name">${customer?html`<a href="#/khach-hang/${encodeURIComponent(r.id)}/cong-no">${r.name}</a>`:r.name}</span><div class="home-rank-line"><span class="home-rank-track"><span style="width:${r.value/max*100}%"></span></span><strong>${metric==='quantity'?formatQty(r.value)+' '+(r.unit??''):formatVND(r.value)}</strong></div></div>`)}</div>`:html`<p class="text-sm text-muted py-4">Chưa có doanh thu trong kỳ.</p>`);
  }
  function drawRanks(){if(periodData){drawRanking(products,periodData.data.by_product,productMetric.value);drawRanking(customers,periodData.data.by_customer,'revenue',true);}}
  async function loadPeriod(){
    if(!live())return;
    const id=++periodSeq,range=presetRange(period.value,todayVN()),readSignal=periodReads.begin();
    periodData=null;chartTotal.textContent='—';for(const el of [week,products,customers])setHtml(el,pending());
    const ok=()=>live()&&periodSeq===id&&!readSignal.aborted;
    try{
      const data=await reportOverview({...range,includePayroll:false,signal:readSignal});
      if(!ok())return;
      periodData={data,range};drawChart();drawRanks();
    }catch{if(ok()){periodData=null;for(const el of [week,products,customers])setHtml(el,failed());}}
  }
  async function load(force=false){
    if(!live())return;
    const id=++seq,today=todayVN(),readSignal=reads.begin();
    dateLabel.textContent=formatDateStr(today);
    refresh.disabled=true;
    for(const el of [stats,notice,cash,recent])setHtml(el,pending());
    const current=()=>live()&&seq===id&&!readSignal.aborted;
    try{
      const jobs=[
        loadTasks(force),loadPeriod(),
        reportOverview({from:today,to:today,includePayroll:true,signal:readSignal}).then(data=>{
          if(!current())return;const s=dashboardStats(data),debt=dashboardDebt(data);
          setHtml(stats,html`<div class="home-metrics">${card('Doanh thu',formatVND(s.revenue),s.orderCount+' đơn hàng','text-good','#/bao-cao','cash')}${card('Tiền đã thu',formatVND(s.collected),'Bán hàng + thu nợ','text-accent-ink','#/bao-cao','wallet')}${card('Chi phí',formatVND(s.expenses),'Gồm lương đã chi','text-warn','#/bao-cao','receipt')}${card('Công nợ phải thu',formatVND(s.receivable),'Tổng dư nợ dương','text-bad','#/khach-hang','users')}</div>`);
          setHtml(notice,html`${task('Khách hàng đang nợ',debt.count+' khách · '+formatVND(debt.total),debt.count?'text-warn':'text-good','#/khach-hang','users')}`);
        }).catch(()=>{if(current()){setHtml(stats,failed());setHtml(notice,failed());}}),
        cashOverview(today,today,0).then(({totals})=>{if(current())setHtml(cash,task('Sổ quỹ hôm nay','Thu '+formatVND(totals.in)+' · Chi '+formatVND(totals.out),'text-muted','#/so-quy','wallet'));}).catch(()=>{if(current())setHtml(cash,failed());}),
        listOrdersPage({status:'active',page:1,size:10}).then(({rows})=>{if(current())setHtml(recent,rows.length?html`<div class="home-recent-list">${rows.map(o=>html`<a href="#/don-hang/${encodeURIComponent(o.id)}" class="home-recent-row"><span class="home-recent-icon">${icon('receipt')}</span><span class="min-w-0 flex-1"><strong class="block text-fg">${o.customers?.name??'Khách hàng'}</strong><span class="block text-sm">Đơn ${o.code} · <b>${formatVND(o.total)}</b></span><span class="text-xs text-muted">${formatDateTime(o.order_date)}</span></span></a>`)}</div>`:html`<p class="text-sm text-muted py-3">Chưa có đơn hàng.</p>`);}).catch(()=>{if(current())setHtml(recent,failed());}),
      ];
      await Promise.allSettled(jobs);
    }catch{if(current()){setHtml(stats,failed());setHtml(notice,failed());setHtml(cash,failed());setHtml(recent,failed());}}
    finally{if(current())refresh.disabled=false;}
  }
  // Resize in-place without fetching data again; ignore height-only observer notifications.
  const resizeChart=()=>{if(!periodData||!live())return;const {available,height}=chartSize();if(lastChartSize!==available+':'+height)drawChart();};
  const chartObserver=typeof ResizeObserver==='function'?new ResizeObserver(resizeChart):null;
  chartObserver?.observe(week);
  if(!chartObserver)window.addEventListener('resize',resizeChart);
  period.addEventListener('change',()=>void loadPeriod());
  productMetric.addEventListener('change',drawRanks);
  for(const button of section.querySelectorAll('[data-home-group]'))button.addEventListener('click',()=>{
    selectedGroup=button.dataset.homeGroup;for(const b of section.querySelectorAll('[data-home-group]'))b.setAttribute('aria-pressed',String(b===button));drawChart();
  });
  refresh.addEventListener('click',()=>{reminder.dispatchEvent(new Event('reminder-refresh'));void load(true);});
  const onVisible=()=>{if(document.hidden){clearTimeout(timer);return;}if(live()&&!refresh.disabled)void load();};
  document.addEventListener('visibilitychange',onVisible);
  signal?.addEventListener('abort',()=>{seq++;taskSeq++;periodSeq++;chartObserver?.disconnect();window.removeEventListener('resize',resizeChart);clearTimeout(timer);document.removeEventListener('visibilitychange',onVisible);},{once:true});
  void load();
}
