// Trang Đơn hàng: lọc theo ngày/khoảng ngày, khách, trạng thái. Bấm đơn -> chi tiết.
import { $, html, setHtml } from '../../lib/dom.js';
import { formatDateTime, formatVND } from '../../lib/format.js';
import { mountRangeFilter } from '../../lib/range-filter.js';
import { emptyState, errorState, icon, loadingState } from '../../lib/ui.js';
import { listCustomers } from '../customers/api.js';
import { listOrdersPage } from './api.js';
import { ORDER_STATUS, orderPageTotals } from './logic.js';

export function renderOrders(root, { signal } = {}) {
  const desktop = window.matchMedia('(min-width: 768px)');
  let loadId = 0, ready = false, searchTimer;
  const state = { range: null, customerId: '', status: 'all', search: '', customers: [], orders: [], page: 1, size: 10, total: 0 };

  setHtml(
    root,
    html`<section class="retail-compact-orders retail-order-workbench">
      <div class="retail-order-toolbar">
        <form class="retail-order-search" data-search-form role="search"><label class="sr-only" for="order-code-search">Tìm mã đơn hàng</label>${icon('search','size-5')}<input id="order-code-search" type="search" class="input" data-search maxlength="80" placeholder="Tìm theo mã đơn hàng…" autocomplete="off"/><button class="btn-secondary" type="submit">Tìm</button></form>
        <button class="btn-secondary retail-filter-toggle" data-filter-toggle type="button" aria-expanded="false" aria-controls="order-filters">${icon('menu','size-4')} Bộ lọc</button>
        <a class="btn-primary retail-order-create" href="#/ban-hang">${icon('plus','size-4')} Bán hàng</a>
      </div>
      <aside class="card retail-order-sidebar" id="order-filters" data-filter-panel>
        <div class="retail-filter-head"><h2>Bộ lọc đơn hàng</h2><button type="button" class="text-accent-ink text-sm" data-reset-filter>Đặt lại</button></div>
        <div class="retail-filter-section"><h3>Thời gian</h3><div data-range></div></div>
        <div class="retail-order-filters">
          <label class="retail-filter-section"><span>Khách hàng</span><select class="input" data-customer aria-label="Lọc theo khách"><option value="">Tất cả khách</option></select></label>
          <label class="retail-filter-section"><span>Trạng thái</span><select class="input" data-status aria-label="Lọc trạng thái"><option value="all">Mọi trạng thái</option><option value="active">Hiệu lực</option><option value="cancelled">Đã huỷ</option></select></label>
        </div>
      </aside>
      <div class="retail-order-results"><div data-list>${loadingState()}</div>
        <div class="retail-order-footer"><div class="retail-order-page-size"><label class="flex items-center gap-2 text-sm text-muted">Hiển thị <select class="input w-auto" data-size aria-label="Số đơn mỗi trang"><option>10</option><option>20</option><option>30</option></select> đơn</label><span class="text-xs text-muted" data-count></span></div><div class="retail-order-pager" data-pager></div></div>
      </div>
    </section>`,
  );
  const section = $('section', root);
  const listEl = $('[data-list]', section);
  const custSel = $('[data-customer]', section), searchInput=$('[data-search]',section), statusSel=$('[data-status]',section), toggle=$('[data-filter-toggle]',section), panel=$('[data-filter-panel]',section);

  async function loadCustomers() {
    try {
      state.customers = await listCustomers();
      if (!root.isConnected) return;
      for (const c of state.customers) custSel.add(new Option(c.name, c.id));
    } catch {
      /* lọc theo khách không bắt buộc */
    }
  }

  async function load() {
    const id = ++loadId;
    ready = false;
    setHtml($('[data-pager]', section), '');
    $('[data-count]', section).textContent = '';
    setHtml(listEl, loadingState());
    try {
      const { rows, total } = await listOrdersPage({ from: state.range.from, to: state.range.to, customerId: state.customerId || null, status: state.status, search: state.search, page: state.page, size: state.size });
      if (id !== loadId || !root.isConnected || signal?.aborted) return;
      state.total = total;
      if (state.page > Math.max(1, Math.ceil(total / state.size))) { state.page = Math.max(1, Math.ceil(total / state.size)); return load(); }
      state.orders = rows;
      ready = true;
      draw();
    } catch (err) {
      if (id === loadId && root.isConnected) setHtml(listEl, errorState(err.message, load));
    }
  }

  function draw() {
    const rows = state.orders;
    const pages = Math.max(1, Math.ceil(state.total / state.size));
    $('[data-count]', section).textContent = `${state.total} đơn`;
    setHtml($('[data-pager]', section), state.total ? html`<button class="btn-secondary" data-page-to="first" aria-label="Trang đầu" title="Trang đầu" ${state.page <= 1 ? 'disabled' : ''}>«</button><button class="btn-secondary" data-page="-1" ${state.page <= 1 ? 'disabled' : ''}>‹ Trước</button><span class="text-sm tabular-nums">${state.page} / ${pages}</span><button class="btn-secondary" data-page="1" ${state.page >= pages ? 'disabled' : ''}>Sau ›</button><button class="btn-secondary" data-page-to="last" aria-label="Trang cuối" title="Trang cuối" ${state.page >= pages ? 'disabled' : ''}>»</button>` : '');
    if (!rows.length) return setHtml(listEl, emptyState('Không có đơn nào trong khoảng này'));
    const debtOf = (o) => (o.status === 'active' ? o.total - o.paid : 0);
    const subtotal=orderPageTotals(rows);
    const badge = (o) => html`<span class="${ORDER_STATUS[o.status].badge}">${ORDER_STATUS[o.status].label}</span>`;
    setHtml(
      listEl,
      html`${!desktop.matches ? html`<ul class="space-y-2">
        ${rows.map(
          (o) => html`<li><a href="#/don-hang/${o.id}" class="card card-hover block p-3 ${o.status === 'cancelled' ? 'opacity-60' : ''}">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-fg">${o.code}</span>${badge(o)}
            </div>
            <p class="mt-0.5 truncate text-sm text-fg-2">${o.customers?.name ?? ''}</p>
            <div class="mt-1 flex items-end justify-between gap-2">
              <span class="text-xs text-subtle">${formatDateTime(o.order_date)}</span>
              <span class="text-right">
                <span class="block font-semibold tabular-nums ${o.status === 'cancelled' ? 'text-subtle line-through' : 'text-accent-ink'}">${formatVND(o.total)}</span>
                ${debtOf(o) > 0 ? html`<span class="block text-xs text-warn">Ghi nợ ${formatVND(debtOf(o))}</span>` : ''}
              </span>
            </div>
          </a></li>`,
        )}
      </ul>` : html`<div class="retail-order-table table-wrap overflow-x-auto">
        <table class="table">
          <thead><tr><th>Mã đơn</th><th>Ngày giờ</th><th>Khách</th><th class="text-right">Tổng tiền</th><th class="text-right">Đã trả</th><th class="text-right" title="Phần chưa trả lúc mua; khách trả nợ sau đó xem ở thẻ Công nợ">Ghi nợ</th><th>Trạng thái</th></tr></thead>
          <tbody>
            <tr class="retail-order-subtotal"><td colspan="3">Tổng trang · ${subtotal.count} đơn hiệu lực</td><td class="text-right tabular-nums">${formatVND(subtotal.total)}</td><td class="text-right tabular-nums">${formatVND(subtotal.paid)}</td><td class="text-right tabular-nums">${formatVND(subtotal.debt)}</td><td></td></tr>
            ${rows.map(
              (o) => html`<tr class="cursor-pointer ${o.status === 'cancelled' ? 'opacity-60 line-through' : ''}" data-href="#/don-hang/${o.id}">
                <td><a class="font-semibold text-fg hover:underline" href="#/don-hang/${o.id}">${o.code}</a></td>
                <td class="text-muted">${formatDateTime(o.order_date)}</td>
                <td>${o.customers?.name ?? ''}</td>
                <td class="text-right font-semibold text-accent-ink tabular-nums">${formatVND(o.total)}</td>
                <td class="text-right tabular-nums">${formatVND(o.paid)}</td>
                <td class="text-right tabular-nums ${debtOf(o) > 0 ? 'text-warn' : 'text-subtle'}">${formatVND(debtOf(o))}</td>
                <td>${badge(o)}</td>
              </tr>`,
            )}
          </tbody>
        </table>
      </div>`}`,
    );
  }

  const redrawLayout = () => { if (ready && root.isConnected) draw(); };
  desktop.addEventListener('change', redrawLayout);
  signal?.addEventListener('abort', () => {clearTimeout(searchTimer);desktop.removeEventListener('change', redrawLayout);}, { once: true });
  function applySearch(){clearTimeout(searchTimer);if(!root.isConnected||signal?.aborted)return;const value=searchInput.value.trim().slice(0,80);if(value===state.search)return;state.search=value;state.page=1;void load();}
  searchInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(applySearch,250);});
  $('[data-search-form]',section).addEventListener('submit',e=>{e.preventDefault();applySearch();});
  toggle.addEventListener('click',()=>{const expanded=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(expanded));panel.toggleAttribute('data-expanded',expanded);});
  section.addEventListener('click', (e) => {
    const endButton=e.target.closest('[data-page-to]');
    if(endButton&&!endButton.disabled&&ready){state.page=endButton.dataset.pageTo==='first'?1:Math.max(1,Math.ceil(state.total/state.size));void load();return;}
    const pageButton = e.target.closest('[data-page]');
    if (pageButton && !pageButton.disabled && ready) { state.page += Number(pageButton.dataset.page); void load(); return; }
    const tr = e.target.closest('tr[data-href]');
    if (tr && !e.target.closest('a')) location.hash = tr.dataset.href;
  });
  custSel.addEventListener('change', () => {
    state.customerId = custSel.value;
    state.page = 1;
    load();
  });
  statusSel.addEventListener('change', (e) => {
    state.status = e.target.value;
    state.page = 1;
    load();
  });

  $('[data-size]', section).addEventListener('change', e => { state.size = Number(e.target.value); state.page = 1; void load(); });
  const filter = mountRangeFilter($('[data-range]', section), {
    initial: 'today',
    onChange: (r) => {
      state.range = r;
      state.page = 1;
      load();
    },
  });
  state.range = filter.get();
  $('[data-reset-filter]',section).addEventListener('click',()=>{
    clearTimeout(searchTimer);searchInput.value='';custSel.value='';statusSel.value='all';
    state.search='';state.customerId='';state.status='all';state.page=1;
    if(filter.get().preset!=='today')$('[data-preset="today"]',section).click();else void load();
  });
  loadCustomers();
  load();
}
