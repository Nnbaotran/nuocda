// Trang Báo cáo (chỉ Chủ): thẻ tổng quan + 3 góc nhìn (tổng toàn bộ, theo khách, theo sản phẩm), xuất CSV.
import { latestRead } from '../../lib/cache.js';
import { formatDateStr } from '../../lib/dates.js';
import { $, $$, html, setHtml } from '../../lib/dom.js';
import { downloadText } from '../../lib/download.js';
import { formatQty, formatSignedVND, formatVND } from '../../lib/format.js';
import { mountRangeFilter } from '../../lib/range-filter.js';
import { emptyState, errorState, loadingState, statCard, icon } from '../../lib/ui.js';
import { monthLabel, toCSV } from '../payroll/logic.js';
import { reportOverview } from './api.js';
import { mountLineChart } from './chart.js';
import { bucketLabel, reportFinanceSummary } from './logic.js';

const TABS = [
  { id: 'total', label: 'Tổng toàn bộ' },
  { id: 'customers', label: 'Theo khách' },
  { id: 'products', label: 'Theo sản phẩm' },
];

export function renderReports(root, { signal } = {}) {
  let chart = null, loadId = 0;
  const reads = latestRead(signal);
  const destroyChart = () => { chart?.destroy(); chart = null; };
  signal?.addEventListener('abort', destroyChart, { once: true });
  const state = { range: null, includePayroll: true, tab: 'total', data: null, asTable: false };
  setHtml(
    root,
    html`<section class="retail-compact-report retail-business-report">
      <div class="card report-controls"><div data-range></div>
      <label class="retail-payroll-filter flex min-h-11 items-center gap-2 text-sm text-fg-2">
        <input type="checkbox" class="size-5 accent-accent" data-payroll checked /> Tính lương đã chi (gồm ứng lương) vào chi phí
      </label></div>
      <div data-body>${loadingState(3)}</div>
    </section>`,
  );
  const section = $('section', root);
  const body = $('[data-body]', section);

  async function load() {
    if (signal?.aborted || !root.isConnected) return;
    const id = ++loadId, readSignal = reads.begin();
    destroyChart();
    setHtml(body, loadingState(3));
    try {
      const data = await reportOverview({ from: state.range.from, to: state.range.to, includePayroll: state.includePayroll, signal: readSignal });
      if (readSignal.aborted || id !== loadId || !root.isConnected) return;
      state.data = data;
      draw();
    } catch (err) {
      if (!readSignal.aborted && id === loadId && root.isConnected) setHtml(body, errorState(err.message, load));
    }
  }

  const tabClass = on => `min-h-11 flex-1 rounded-xl text-sm font-medium transition ${on ? 'bg-accent/10 text-fg ring-1 ring-accent/30' : 'text-muted hover:text-fg'}`;
  function draw() {
    const d = state.data;
    const s = d.summary;
    const finance=reportFinanceSummary(d),cost=finance.total;
    const open = state.includePayroll ? s.payroll_open_months : [];
    setHtml(
      body,
      html`<div class="retail-report-content space-y-4">
        <p class="retail-report-period text-xs text-subtle">Từ ${formatDateStr(d.range.from)} đến ${formatDateStr(d.range.to)}</p>
        <div class="retail-report-summary grid grid-cols-2 gap-3 lg:grid-cols-4">
          ${statCard('Doanh thu', formatVND(s.revenue), { sub: `${s.order_count} đơn · đã thu ${formatVND(s.collected)}` })}
          ${statCard('Chi phí', formatVND(cost), { sub: state.includePayroll ? `chi ${formatVND(s.expenses)} + lương ${formatVND(s.payroll)}` : 'chưa gồm lương' })}
          ${statCard('Lợi nhuận', formatSignedVND(s.profit), { sub: finance.margin==null?'Doanh thu − chi phí':'Biên '+finance.margin.toFixed(1).replace('.',',')+'% · Doanh thu − chi phí', cls: s.profit < 0 ? 'text-bad' : 'text-good' })}
          ${statCard('Công nợ ròng', formatSignedVND(s.receivable), { sub: 'Phải thu '+formatVND(finance.due)+' · Trả dư '+formatVND(finance.credit), cls: 'text-warn' })}
        </div>
        ${open.length
          ? html`<p class="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-warn">
              Lương ${open.map((m) => monthLabel(m).toLowerCase()).join(', ')} còn kỳ chưa chốt; chi phí chỉ gồm các khoản lương đã chi.</p>`
          : ''}
        <div class="retail-report-tabs flex gap-1 rounded-2xl border border-fg/10 bg-surface/70 p-1" role="tablist">
          ${TABS.map((t) => html`<button role="tab" data-tab="${t.id}" aria-selected="${t.id === state.tab ? 'true' : 'false'}"
            class="${tabClass(t.id === state.tab)}">${t.label}</button>`)}
        </div>
        <div class="retail-report-panel" data-panel></div>
      </div>`,
    );
    drawPanel();
  }

  function drawPanel() {
    if (signal?.aborted || !root.isConnected || !state.data) return;
    const panel = $('[data-panel]', body);
    if (!panel) return;
    destroyChart();
    for (const b of $$('.retail-report-tabs [data-tab]', body)) {
      const on = b.dataset.tab === state.tab;
      b.setAttribute('aria-selected', String(on));
      b.className = tabClass(on);
    }
    if (state.tab === 'total') drawTotal(panel);
    else if (state.tab === 'customers') drawCustomers(panel);
    else drawProducts(panel);
  }

  function exportBtn(kind) {
    return html`<button class="btn-secondary min-h-10" data-export="${kind}">Xuất CSV</button>`;
  }

  function drawTotal(panel) {
    const d=state.data,f=reportFinanceSummary(d),series=d.series.map(p=>({...p,cost:Number(p.expenses)+Number(p.payroll)})),long=k=>bucketLabel(k,true);
    const top=[...d.by_product].filter(p=>Number(p.revenue)>0).sort((a,b)=>Number(b.revenue)-Number(a.revenue)).slice(0,5),topMax=Math.max(1,...top.map(p=>Number(p.revenue))),maxDebt=Math.max(1,f.due,f.credit);
    const percent=n=>n==null?'—':n.toFixed(1).replace('.',',')+'%';
    const splitOK=f.total>0&&f.expensesPct!=null;
    const bar=(label,value,max,cls)=>html`<div class="report-mini-bar"><div><span>${label}</span><strong>${formatVND(value)}</strong></div><div class="report-track"><span class="${cls}" style="width:${value/max*100}%"></span></div></div>`;
    setHtml(panel,html`<div class="retail-report-details report-overview-grid">
      <section class="card report-visual-card report-trend-card">
        <div class="report-panel-title"><h2>${icon('chart','size-4')} Doanh thu và Chi phí <span class="text-xs text-muted">(${d.granularity==='day'?'theo ngày':'theo tháng'})</span></h2><div class="report-panel-actions"><button class="btn-secondary" data-toggle-table>${state.asTable?'Xem biểu đồ':'Xem bảng'}</button>${exportBtn('total')}</div></div>
        ${state.asTable?html`<div class="table-wrap overflow-x-auto"><table class="table"><thead><tr><th>${d.granularity==='day'?'Ngày':'Tháng'}</th><th class="text-right">Doanh thu</th><th class="text-right">Chi phí</th><th class="text-right">Lợi nhuận</th></tr></thead><tbody>${series.map(p=>html`<tr><td>${long(p.key)}</td><td class="text-right tabular-nums">${formatVND(p.revenue)}</td><td class="text-right tabular-nums">${formatVND(p.cost)}</td><td class="text-right tabular-nums ${p.profit<0?'text-bad':''}">${formatSignedVND(p.profit)}</td></tr>`)}</tbody></table></div>`:html`<p class="text-xs text-muted">Chạm hoặc rê chuột để xem số liệu từng mốc.</p><div data-chart></div>`}
      </section>
      <section class="card report-visual-card">
        <div class="report-panel-title"><h2>${icon('chart','size-4')} Cơ cấu chi phí trong kỳ</h2><span class="text-xs text-muted">${formatDateStr(d.range.from)} – ${formatDateStr(d.range.to)}</span></div>
        <div class="report-cost-body"><div class="report-donut" role="img" aria-label="Chi phí hoạt động ${percent(f.expensesPct)}, lương ${percent(f.payrollPct)}" style="--report-expense-pct:${(f.expensesPct??0)}%;--report-donut-color:${splitOK?'#1557a2':'#e6edf4'};--report-payroll-color:${splitOK?'#e18a36':'#e6edf4'}"><div><span>Tổng chi</span><strong>${formatVND(f.total)}</strong></div></div><div class="report-cost-legend">
          <div class="report-cost-item"><span class="report-dot report-expense"></span><div class="min-w-0"><span>Chi phí hoạt động</span><strong>${formatVND(f.expenses)} <small>(${percent(f.expensesPct)})</small></strong></div></div>
          <div class="report-cost-item"><span class="report-dot report-payroll"></span><div class="min-w-0"><span>Lương đã chi ${state.includePayroll?'':'(đang loại trừ)'}</span><strong>${formatVND(f.payroll)} <small>(${percent(f.payrollPct)})</small></strong></div></div>
        </div></div>
      </section>
      <section class="card report-visual-card"><div class="report-panel-title"><h2>${icon('wallet','size-4')} Theo dõi công nợ</h2><button class="btn-secondary" data-tab="customers">Theo khách ›</button></div>
        ${bar('Phải thu · '+f.dueCount+' khách',f.due,maxDebt,'report-expense')}${bar('Khách trả dư',f.credit,maxDebt,'report-payroll')}
        <div class="report-debt-net"><span>Số dư công nợ ròng</span><strong class="${f.net>=0?'text-warn':'text-good'}">${formatSignedVND(f.net)}</strong></div><p class="text-xs text-muted">Tính đến ${formatDateStr(d.range.to)}; khoản trả dư không được tính như nợ.</p>
      </section>
      <section class="card report-visual-card"><div class="report-panel-title"><h2>${icon('box','size-4')} Top sản phẩm trong kỳ</h2><button class="btn-secondary" data-tab="products">Chi tiết ›</button></div>${top.length?html`<div class="report-top-list">${top.map(p=>bar(p.name,Number(p.revenue),topMax,'report-expense'))}</div>`:html`<p class="text-sm text-muted">Chưa có sản phẩm bán trong kỳ.</p>`}</section>
    </div>`);
    const chartEl=$('[data-chart]',panel);
    if(chartEl)chart=mountLineChart(chartEl,{series:[{key:'revenue',label:'Doanh thu'},{key:'cost',label:'Chi phí'},{key:'profit',label:'Lợi nhuận'}],points:series,label:k=>bucketLabel(k),longLabel:long,height:208});
  }

  function drawCustomers(panel) {
    const rows = state.data.by_customer;
    if (!rows.length) return setHtml(panel, emptyState('Không có khách nào phát sinh trong khoảng này'));
    setHtml(panel, html`<div class="retail-report-details space-y-3">
      <div class="flex justify-end">${exportBtn('customers')}</div>
      <div class="table-wrap overflow-x-auto"><table class="table">
        <thead><tr><th>Khách</th><th class="text-right">Số đơn</th><th class="text-right">Doanh thu</th><th class="text-right">Đã thu</th><th class="text-right">Còn nợ</th></tr></thead>
        <tbody>${rows.map((c) => html`<tr>
          <td><a class="font-medium text-fg hover:underline" href="#/khach-hang/${c.id}/cong-no">${c.name}</a></td>
          <td class="text-right tabular-nums">${c.order_count}</td>
          <td class="text-right font-semibold tabular-nums">${formatVND(c.revenue)}</td>
          <td class="text-right tabular-nums">${formatVND(c.collected)}</td>
          <td class="text-right tabular-nums ${c.debt > 0 ? 'text-warn' : c.debt < 0 ? 'text-good' : 'text-subtle'}">${formatSignedVND(c.debt)}</td>
        </tr>`)}</tbody>
      </table></div>
      <p class="text-xs text-subtle">Còn nợ tính đến ${formatDateStr(state.data.range.to)}; số âm là khách trả dư.</p>
    </div>`);
  }

  function drawProducts(panel) {
    const rows = state.data.by_product;
    if (!rows.length) return setHtml(panel, emptyState('Chưa bán sản phẩm nào trong khoảng này'));
    const total = rows.reduce((s, r) => s + Number(r.revenue), 0);
    setHtml(panel, html`<div class="retail-report-details space-y-3">
      <div class="flex justify-end">${exportBtn('products')}</div>
      <div class="table-wrap overflow-x-auto"><table class="table">
        <thead><tr><th>Sản phẩm</th><th class="text-right">Số lượng bán</th><th class="text-right">Doanh thu</th><th class="text-right">Tỷ trọng</th></tr></thead>
        <tbody>${rows.map((p) => html`<tr>
          <td class="font-medium text-fg">${p.name}</td>
          <td class="text-right tabular-nums">${formatQty(p.quantity)} <span class="text-xs text-subtle">${p.unit}</span></td>
          <td class="text-right font-semibold tabular-nums">${formatVND(p.revenue)}</td>
          <td class="text-right text-muted tabular-nums">${String(total ? Math.round((p.revenue / total) * 1000) / 10 : 0).replace('.', ',')}%</td>
        </tr>`)}</tbody>
      </table></div>
    </div>`);
  }

  function exportCSV(kind) {
    const d = state.data;
    const suffix = `${d.range.from}_${d.range.to}`;
    if (kind === 'total') {
      const csv = toCSV(d.series, [
        { label: d.granularity === 'day' ? 'Ngày' : 'Tháng', value: (p) => bucketLabel(p.key, true) },
        { key: 'revenue', label: 'Doanh thu' },
        { key: 'expenses', label: 'Chi phí' },
        { key: 'payroll', label: 'Lương' },
        { key: 'profit', label: 'Lợi nhuận' },
      ]);
      downloadText(`bao-cao-tong_${suffix}.csv`, csv);
    } else if (kind === 'customers') {
      const csv = toCSV(d.by_customer, [
        { key: 'name', label: 'Khách' },
        { key: 'order_count', label: 'Số đơn' },
        { key: 'revenue', label: 'Doanh thu' },
        { key: 'collected', label: 'Đã thu' },
        { key: 'debt', label: 'Còn nợ' },
      ]);
      downloadText(`bao-cao-theo-khach_${suffix}.csv`, csv);
    } else {
      const csv = toCSV(d.by_product, [
        { key: 'name', label: 'Sản phẩm' },
        { key: 'unit', label: 'Đơn vị' },
        { label: 'Số lượng', value: (p) => formatQty(p.quantity) },
        { key: 'revenue', label: 'Doanh thu' },
      ]);
      downloadText(`bao-cao-theo-san-pham_${suffix}.csv`, csv);
    }
  }

  section.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || !state.data) return;
    if (b.dataset.tab && b.dataset.tab !== state.tab) {
      state.tab = b.dataset.tab;
      drawPanel();
    } else if (b.matches('[data-toggle-table]')) {
      state.asTable = !state.asTable;
      drawPanel();
    } else if (b.dataset.export) exportCSV(b.dataset.export);
  });
  $('[data-payroll]', section).addEventListener('change', (ev) => {
    state.includePayroll = ev.target.checked;
    load();
  });
  const filter = mountRangeFilter($('[data-range]', section), { initial: 'month', onChange: (r) => { state.range = r; load(); } });
  state.range = filter.get();
  load();
}
