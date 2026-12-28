// Trang Đơn hàng: lọc theo ngày/khoảng ngày, khách, trạng thái. Bấm đơn -> chi tiết.
import { $, html, setHtml } from '../../lib/dom.js';
import { formatDateTime, formatVND } from '../../lib/format.js';
import { mountRangeFilter } from '../../lib/range-filter.js';
import { emptyState, errorState, loadingState } from '../../lib/ui.js';
import { listCustomers } from '../customers/api.js';
import { listOrdersPage } from './api.js';
import { ORDER_STATUS } from './logic.js';

export function renderOrders(root, { signal } = {}) {
  const desktop = window.matchMedia('(min-width: 768px)');
  let loadId = 0, ready = false;
  const state = { range: null, customerId: '', status: 'all', customers: [], orders: [], page: 1, size: 10, total: 0 };

  setHtml(
    root,
    html`<section class="retail-compact-orders space-y-4">
      <div data-range></div>
      <div class="retail-order-filters grid grid-cols-2 gap-2">
        <select class="input" data-customer aria-label="Lọc theo khách"><option value="">Tất cả khách</option></select>
        <select class="input" data-status aria-label="Lọc trạng thái">
          <option value="all">Mọi trạng thái</option>
          <option value="active">Hiệu lực</option>
          <option value="cancelled">Đã huỷ</option>
        </select>
      </div>
      <div class="retail-order-page-size flex items-center justify-between gap-2"><label class="flex items-center gap-2 text-sm text-muted">Số đơn/trang <select class="input w-auto" data-size><option>10</option><option>20</option><option>30</option></select></label><span class="text-xs text-muted" data-count></span></div>
      <div data-list>${loadingState()}</div>
      <div class="flex items-center justify-center gap-3" data-pager></div>
    </section>`,
  );
  const section = $('section', root);
  const listEl = $('[data-list]', section);
  const custSel = $('[data-customer]', section);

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
      const { rows, total } = await listOrdersPage({ from: state.range.from, to: state.range.to, customerId: state.customerId || null, status: state.status, page: state.page, size: state.size });
      if (id !== loadId || !root.isConnected) return;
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
    setHtml($('[data-pager]', section), state.total ? html`<button class="btn-secondary" data-page="-1" ${state.page <= 1 ? 'disabled' : ''}>‹ Trước</button><span class="text-sm tabular-nums">${state.page} / ${pages}</span><button class="btn-secondary" data-page="1" ${state.page >= pages ? 'disabled' : ''}>Sau ›</button>` : '');
    if (!rows.length) return setHtml(listEl, emptyState('Không có đơn nào trong khoảng này'));
    const debtOf = (o) => (o.status === 'active' ? o.total - o.paid : 0);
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
  signal?.addEventListener('abort', () => desktop.removeEventListener('change', redrawLayout), { once: true });
  section.addEventListener('click', (e) => {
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
  $('[data-status]', section).addEventListener('change', (e) => {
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
  loadCustomers();
  load();
}
