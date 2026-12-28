// Trang Bán hàng: (1) chọn khách bằng danh sách chữ to  ->  (2) màn hình POS của khách đó.
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { formatVND } from '../../lib/format.js';
import {pageSlice,pageControls} from '../../lib/list-page.js';
import { emptyState, errorState, icon, loadingState,toast } from '../../lib/ui.js';
import { loadCustomerWorkspace, listCustomers } from '../customers/api.js';
import { buildPriceRows, customerMatcher } from '../customers/logic.js';
import { getOrder, customerBalances } from './api.js';
import { createOnce } from './create-once-api.js';
import { copyOrderItems } from './v3-logic.js';
import { mountPos } from './pos.js';

/** #/ban-hang — chọn khách */
export async function renderPosPickCustomer(root, { signal } = {}) {
  setHtml(root, html`<section class="pos-customer-picker mx-auto max-w-2xl space-y-3">
    <h2 class="text-xl font-semibold text-fg">Bán cho khách nào?</h2>
    <label class="relative block">
      <span class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-subtle">${icon('search', 'size-6')}</span>
      <input class="input min-h-12 pl-12 text-base" type="search" data-q placeholder="Gõ tên hoặc số điện thoại…" aria-label="Tìm khách" />
    </label>
    <div data-list>${loadingState(4)}</div>
  </section>`);
  const section = $('section', root);
  const list = $('[data-list]', section);
  let customers = [],page=1;
  let balances = null, balanceFailed = false;

  function draw(q = '') {
    if (signal?.aborted || !root.isConnected) return;
    const matches = customerMatcher(q);
    const rows = customers.filter((c) => c.is_active && matches(c));
    if (!customers.length) {
      return setHtml(list, emptyState('Chưa có khách nào', html`<a class="btn-primary" href="#/khach-hang">${icon('plus', 'size-4')} Thêm khách</a>`));
    }
    if (!rows.length) return setHtml(list, emptyState('Không tìm thấy khách. Kiểm tra lại tên hoặc số điện thoại.'));
    const p=pageSlice(rows,page);page=p.page;
    setHtml(list, html`<ul class="pos-customer-grid space-y-2">
      ${p.rows.map((c) => {
        const b = balances?.get(c.id);
        return html`<li><a href="#/ban-hang/${c.id}" class="pos-customer-card card card-hover flex min-h-16 items-center gap-3 p-3">
          <span class="pos-customer-avatar grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-lg font-semibold text-accent-ink">${c.name.trim().charAt(0).toUpperCase()}</span>
          <span class="pos-customer-info min-w-0 flex-1">
            <span class="block truncate text-base font-semibold text-fg">${c.name}</span>
            <span class="block truncate text-sm text-muted">${c.phone || c.address || ' '}</span>
          </span>
          ${balances===null ? html`<span class="pos-customer-debt text-xs text-muted">${balanceFailed?'Chưa tải nợ':'Đang tải nợ…'}</span>` : b > 0 ? html`<span class="pos-customer-debt text-right"><span class="block text-sm text-muted">Đang nợ</span><span class="text-lg font-bold text-warn tabular-nums">${formatVND(b)}</span></span>` : ''}
          <span class="pos-customer-arrow text-xl text-faint" aria-hidden="true">›</span>
        </a></li>`;
      })}
    </ul>${pageControls(p)}`);
  }

  try {
    const debtRequest=customerBalances().then(value=>({value}),error=>({error}));
    customers = await listCustomers();
    if (signal?.aborted || !root.isConnected) return;
    const input = $('[data-q]', section);
    const scheduleDraw = frameTask(root, () => draw(input.value), signal);
    draw(input.value);
    input.addEventListener('input',()=>{page=1;scheduleDraw();});
    list.addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b&&!b.disabled){page+=Number(b.dataset.page);draw(input.value);list.scrollIntoView({block:'start'});}});
    const result=await debtRequest;if(signal?.aborted||!root.isConnected)return;
    balances=result.value??null;balanceFailed=Boolean(result.error);scheduleDraw();
  } catch (err) {
    if (!signal?.aborted && root.isConnected) setHtml(list, errorState(err.message, () => renderPosPickCustomer(root, { signal })));
  }
}

/** POS chỉ tải hồ sơ, sản phẩm và giá; không tải sổ công nợ khi đã bỏ thẻ khách. */
function visibleRows(rows) {
  return rows.filter(r => r.visible_in_pos !== false).map(({product_id,name,unit,is_active,price}) => ({product_id,name,unit,is_active,price}));
}

async function loadPosData(customerId) {
  const {customer,products,prices}=await loadCustomerWorkspace(customerId);
  const rows = visibleRows(buildPriceRows(products, prices));
  return { customer, rows };
}

/** Vẽ POS lên đơn mới (dùng ở trang Bán hàng và thẻ Bán hàng trong hồ sơ khách). */
export async function mountCreatePos(container, customerId, { allowChangeCustomer = true, setHeader, signal, initialData, copyId } = {}) {
  setHtml(container, loadingState(4));
  try {
    const [workspace,source]=await Promise.all([
      initialData?.customer.id===customerId?{customer:initialData.customer,rows:visibleRows(initialData.rows)}:loadPosData(customerId),
      copyId?getOrder(copyId):null
    ]);
    const {customer,rows}=workspace;
    if (signal?.aborted || !container.isConnected) return;
    if (!customer.is_active) {
      return setHtml(container, html`<div class="card py-10 text-center text-xl text-muted">Khách <strong class="text-fg">${customer.name}</strong> đang ngừng giao dịch.<br />
        <a class="mt-4 inline-block text-accent-ink underline" href="#/khach-hang/${customer.id}">Mở hồ sơ để cho giao dịch lại</a></div>`);
    }
    let initial={};
    if(copyId){
      if(source.customer_id!==customerId||source.status!=='active')throw Error('Đơn không thuộc khách này hoặc đã hủy');
      initial={items:copyOrderItems(source.items,rows)};
      if(!signal?.aborted&&container.isConnected)toast('Đã sao chép số lượng, dùng giá hiện tại. Chọn lại thanh toán.');
    }
    if(signal?.aborted||!container.isConnected)return;
    const pos = mountPos(container, {
      customer,
      rows,
      mode: 'create',
      initial,
      onSave: async (payload) => createOnce(customerId,payload.request,payload),
      onViewOrder: (id) => (location.hash = `#/don-hang/${id}`),
      onChangeCustomer: allowChangeCustomer ? () => (location.hash = '#/ban-hang') : null,
    });
    setHeader?.(`Lên đơn cho ${customer.name}`, allowChangeCustomer ? pos.changeCustomer : null);
  } catch (err) {
    if (!signal?.aborted && container.isConnected) setHtml(container, errorState(err.message, () => mountCreatePos(container, customerId, { allowChangeCustomer, setHeader, signal, copyId })));
  }
}

/** #/ban-hang/:id */
export function renderPosPage(root, { params, setHeader, signal }) {
  return mountCreatePos(root, params.id, { setHeader, signal,copyId:params.copyId });
}
