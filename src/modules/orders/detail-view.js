// Chi tiết đơn: các dòng hàng, tổng/đã trả/còn nợ, Sửa đơn, Huỷ đơn, lịch sử sửa/huỷ.
import { orderReturnHref } from '../../lib/order-navigation.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { todayVN,toLocalInputVN,isDateStr } from '../../lib/dates.js';
import { formatDateTime, formatQty, formatVND } from '../../lib/format.js';
import { confirmDialog, errorState, icon, loadingState, openModal, promptReason, toast } from '../../lib/ui.js';
import { getCustomerPrices } from '../customers/api.js';
import { buildPriceRows } from '../customers/logic.js';
import { listProducts } from '../products/api.js';
import { cancelOrder, deleteCancelledOrder, getOrder, updateOrder, changeOrderDay } from './api.js';
import { mountPos } from './pos.js';
import { cancelResultText, ORDER_STATUS } from './logic.js';


function describeLog(log) {
  if (log.action === 'cancel') {
    return `Huỷ đơn${log.changes?.reason ? ` – lý do: ${log.changes.reason}` : ''}`;
  }
  const b = log.changes?.before ?? {};
  const a = log.changes?.after ?? {};
  const parts = [];
  if (b.total !== a.total) parts.push(`tổng ${formatVND(b.total)} → ${formatVND(a.total)}`);
  if (b.paid !== a.paid) parts.push(`đã trả ${formatVND(b.paid)} → ${formatVND(a.paid)}`);
  const items = (x) => (x.items ?? []).map((i) => `${i.product_name} ${formatQty(i.quantity)}×${formatVND(i.unit_price)}`).join(', ');
  if (items(b) !== items(a)) parts.push(`hàng: ${items(b)} → ${items(a)}`);
  if (b.order_date !== a.order_date) parts.push(`ngày đơn ${formatDateTime(b.order_date)} → ${formatDateTime(a.order_date)}`);
  if ((b.note ?? '') !== (a.note ?? '')) parts.push('đổi ghi chú');
  return `Sửa đơn: ${parts.join('; ') || 'không đổi số liệu'}`;
}

export function renderOrderDetail(root, { params, signal }) {
  const id = params.id;
  let order = null;
  const returnAfterSave = () => {
    if (root.isConnected && !signal?.aborted) location.hash = orderReturnHref(params, order.customer_id);
  };

  setHtml(root, html`<section class="space-y-4">
    <div data-body>${loadingState(3)}</div>
  </section>`);
  const section = $('section', root);
  const body = $('[data-body]', section);

  let requestId = 0;
  async function load() {
    if (signal?.aborted || !root.isConnected) return;
    const seq = ++requestId;
    setHtml(body, loadingState(3));
    try {
      const items = await getOrder(id);
      if (signal?.aborted || !root.isConnected || seq !== requestId) return;
      order = items;
      draw();
    } catch (err) {
      if (!signal?.aborted && root.isConnected && seq === requestId) setHtml(body, errorState(err.message, load));
    }
  }

  function draw() {
    const o = order;
    const active = o.status === 'active';
    const debt = active ? o.total - o.paid : 0;
    setHtml(
      body,
      html`<div class="space-y-4">
        <div class="card">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="text-xl font-bold text-fg">${o.code}</h2>
              <p class="text-sm text-muted">${formatDateTime(o.order_date)}</p>
              <a class="mt-1 inline-block text-accent-ink hover:underline" href="#/khach-hang/${o.customer_id}/cong-no">${o.customers?.name ?? ''}</a>
            </div>
            <span class="${ORDER_STATUS[o.status].badge}">${ORDER_STATUS[o.status].label}</span>
          </div>
          ${!active ? html`<p class="mt-3 rounded-xl bg-fg/5 px-3 py-2 text-sm text-fg-2">Đã huỷ lúc ${formatDateTime(o.cancelled_at)}${o.cancel_reason ? ` – ${o.cancel_reason}` : ''}. Đơn không còn tính vào doanh thu và công nợ.</p>` : ''}
          ${o.note ? html`<p class="mt-3 text-sm text-muted italic">${o.note}</p>` : ''}
          ${active
            ? html`<div class="mt-3 grid grid-cols-4 gap-1.5 sm:gap-2" data-order-actions>
                <a class="btn-secondary min-w-0 px-1 text-center text-[11px] leading-tight sm:px-3 sm:text-sm" href="#/ban-hang/${o.customer_id}/sao-chep/${o.id}">Sao chép đơn</a>
                <button class="btn-secondary min-w-0 px-1 text-center text-[11px] leading-tight sm:px-3 sm:text-sm" data-edit-day>Sửa ngày lập</button>
                <button class="btn-secondary min-w-0 px-1 text-center text-[11px] leading-tight sm:px-3 sm:text-sm" data-edit>Sửa chi tiết</button>
                <button class="btn-secondary min-w-0 px-1 text-center text-[11px] leading-tight text-bad hover:text-bad sm:px-3 sm:text-sm" data-cancel>Xoá đơn</button>
              </div>`
            : html`<div class="mt-4">
                <button class="btn-danger w-full" data-delete>${icon('trash', 'size-4')} Xoá khỏi lịch sử đơn hàng</button>
              </div>`}
        </div>

        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Sản phẩm</th><th class="text-right">SL</th><th class="text-right">Đơn giá</th><th class="text-right">Thành tiền</th></tr></thead>
            <tbody>
              ${o.items.map((i) => html`<tr>
                <td class="font-medium text-fg">${i.product_name} <span class="text-xs text-subtle">/ ${i.unit}</span></td>
                <td class="text-right tabular-nums">${formatQty(i.quantity)}</td>
                <td class="text-right tabular-nums">${formatVND(i.unit_price)}</td>
                <td class="text-right font-semibold tabular-nums">${formatVND(i.line_total)}</td>
              </tr>`)}
            </tbody>
          </table>
        </div>

        <div class="card space-y-2">
          <div class="flex justify-between"><span class="text-muted">Tổng tiền</span><span class="text-lg font-bold text-fg tabular-nums">${formatVND(o.total)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Khách đã trả lúc mua</span><span class="tabular-nums">${formatVND(o.paid)}</span></div>
          <div class="flex justify-between"><span class="text-muted">Ghi nợ</span><span class="font-semibold tabular-nums ${debt > 0 ? 'text-warn' : 'text-good'}">${formatVND(debt)}</span></div>
          <p class="text-xs text-subtle">Khách trả nợ sau đó được ghi chung ở thẻ "Công nợ" của khách.</p>
        </div>

        ${o.logs.length
          ? html`<div class="card">
              <h3 class="mb-2 font-semibold text-fg">Lịch sử thay đổi</h3>
              <ul class="space-y-2 text-sm">
                ${o.logs.map((l) => html`<li class="border-l-2 border-accent/40 pl-3">
                  <p class="text-xs text-subtle">${formatDateTime(l.created_at)}</p>
                  <p class="text-fg-2">${describeLog(l)}</p>
                </li>`)}
              </ul>
            </div>`
          : ''}
      </div>`,
    );
  }

  async function openEdit() {
    let rows;
    try {
      const [products, prices] = await Promise.all([listProducts(), getCustomerPrices(order.customer_id)]);
      const inOrder = new Set(order.items.map((i) => i.product_id));
      rows = buildPriceRows(products, prices)
        .filter((r) => (r.is_active && r.visible_in_pos !== false) || inOrder.has(r.product_id))
        .map((r) => ({ product_id: r.product_id, name: r.name, unit: r.unit, is_active: r.is_active, price: r.price }));
    } catch (err) {
      return toast(err.message, 'error');
    }
    const { el, close } = openModal({ title: `Sửa đơn ${order.code}`, wide: true, autoFocus: false, body: html`<div data-editor></div>` });
    $('.modal-panel', el).classList.add('pos-editor-panel');
    const footer = $('footer', el);
    footer.className = 'pos-editor-footer';
    footer.replaceChildren(); // POS owns actions, outside the scrollable modal body.
    mountPos($('[data-editor]', el), {
      customer: { id: order.customer_id, name: order.customers?.name ?? '' },
      rows,
      mode: 'edit',
      fixedBar: false,
      actionHost: footer,
      initial: {
        items: order.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price })),
        paid: order.paid,
        note: order.note,
        orderDate: order.order_date,
      },
      onSave: ({ items, paid, note, orderDate }) => updateOrder({ orderId: order.id, items, paid, note, orderDate }),
      onDone: () => {
        toast('Đã lưu thay đổi của đơn');
        close();
        returnAfterSave();
      },
    });
  }

  function openEditDay(){
    const o=order,original=toLocalInputVN(o.order_date).slice(0,10),today=todayVN();
    openModal({title:'Đổi ngày lập đơn '+o.code,submitLabel:'Lưu ngày',compact:true,autoFocus:false,body:html`<div class="space-y-3"><label class="block text-sm">Ngày lập đơn<input class="input" name="day" type="date" value="${original}" max="${today}" required/></label><p class="text-xs text-muted">Giữ nguyên mã đơn, giờ lập, hàng hóa, giá và tiền đã trả. Công nợ, doanh thu và Sổ quỹ sẽ chuyển theo ngày mới. Phiếu thu nợ riêng giữ nguyên ngày thu.</p></div>`,onSubmit:async f=>{const day=f.elements.day.value;if(!isDateStr(day)||day>today)throw Error('Ngày lập đơn không hợp lệ');if(day===original)return;await changeOrderDay(o.id,o.order_date,day);toast('Đã đổi ngày lập đơn');returnAfterSave();}});
  }

  async function onCancel() {
    const reason = await promptReason({
      title: `Huỷ đơn ${order.code}`,
      message: `Đơn ${formatVND(order.total)} sẽ bị loại khỏi doanh thu và công nợ. Tiền khách đã trả cho đơn này cũng huỷ theo`
        + `${order.paid ? ` (${formatVND(order.paid)} trả lúc mua)` : ''}; nếu khách đã trả nợ dư thì phiếu thu gần nhất cũng huỷ phần dư. Đơn vẫn xem lại được.`,
      confirmLabel: 'Huỷ đơn',
    });
    if (reason === null) return;
    try {
      const res = await cancelOrder(order.id, reason);
      toast(cancelResultText(order.code, res));
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function onDelete() {
    const ok = await confirmDialog({
      title: `Xoá đơn ${order.code}`,
      message: 'Đơn đã huỷ sẽ bị xoá hẳn khỏi lịch sử đơn hàng, không khôi phục được. Doanh thu và công nợ không thay đổi (đơn huỷ vốn không được tính).',
      confirmLabel: 'Xoá hẳn',
    });
    if (!ok) return;
    try {
      await deleteCancelledOrder(order.id);
      toast(`Đã xoá đơn ${order.code}`);
      location.hash = '#/don-hang';
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  section.addEventListener('click', (e) => {
    if (!order) return;
    if (e.target.closest('[data-delete]')) onDelete();
    if (e.target.closest('[data-edit]')) openEdit();
    if (e.target.closest('[data-edit-day]')) openEditDay();
    if (e.target.closest('[data-cancel]')) onCancel();
  });

  load();
}
