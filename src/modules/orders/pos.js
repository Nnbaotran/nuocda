// Màn hình bán hàng kiểu POS — dùng chung cho LÊN ĐƠN MỚI và SỬA ĐƠN.
// Thiết kế cho người lớn tuổi / ít dùng công nghệ:
// Chọn hàng và phương thức thanh toán cùng màn hình; nhập trả một phần khi cần, rồi xác nhận.
//   - Nút cao ≥ 56px, chữ to, tiền hiện rất to; bấm ô sản phẩm = thêm 1 (rung nhẹ trên Android)
//   - Mọi thao tác chọn hàng nằm trên chính ô hàng: số tròn xanh = nhập số lượng, cây bút = sửa giá
//   - Không phải gõ bàn phím: có bàn phím số to ngay trên màn hình
//   - Màu theo việc: xanh lá = đồng ý/trả tiền, vàng = ghi nợ, xanh lam = trả một phần, đỏ = xoá
// Chỉ vẽ lại phần thay đổi (ô được bấm, giỏ hàng, thanh tổng tiền), không vẽ lại cả trang.
import { validateDateFields } from '../../lib/date-input.js';
import { fromLocalInputVN, toLocalInputVN } from '../../lib/dates.js';
import { $, $$, html, setHtml } from '../../lib/dom.js';
import { formatQty, formatVND } from '../../lib/format.js';
import { confirmDialog, icon, openModal, toast } from '../../lib/ui.js';
import { lineTotal } from './logic.js';
import {
  addOne, cartCount, cartItems, cartLines, cartTotal, createCart,
  keypadPress, keypadValue, quickAmounts, setPrice, setQty,
} from './pos-logic.js';

const buzz = () => navigator.vibrate?.(12);
const KEYS = { money: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'], qty: ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'] };

/** Bàn phím số to (hộp thoại). Trả về Promise<số | null>. */
export function openKeypad({ title, sub = '', mode = 'money', value = '' }) {
  return new Promise((resolve) => {
    let v = mode === 'qty' ? formatQty(value || '') : value ? String(value) : '';
    if (v === '0') v = '';
    let fresh = true; // gõ số đầu tiên sẽ thay cả số đang hiện, không nối thêm
    let done = false;
    const show = () => (mode === 'money' ? (v ? formatVND(keypadValue(v)) : '0 ₫') : v || '0');
    const { el } = openModal({
      title,
      onClose: () => { if (!done) resolve(null); },
      submitLabel: 'Xong',
      body: html`<div class="space-y-3">
        ${sub ? html`<p class="text-lg text-muted">${sub}</p>` : ''}
        <div class="pos-display" data-kp-display aria-live="polite">${show()}</div>
        <div class="grid grid-cols-3 gap-2">
          ${KEYS[mode].map((k) => html`<button type="button" class="pos-key" data-key="${k}" aria-label="${k === '⌫' ? 'Xoá 1 số' : k}">${k}</button>`)}
        </div>
        <button type="button" class="pos-btn min-h-12 text-lg" data-key="C">Xoá hết số</button>
      </div>`,
      onSubmit: () => {
        done = true;
        resolve(keypadValue(v));
      },
    });
    el.querySelector('.modal-panel').classList.add('md:max-w-sm');
    el.addEventListener('click', (e) => {
      const k = e.target.closest('[data-key]')?.dataset.key;
      if (!k) return;
      if (fresh && /^\d$/.test(k)) v = '';
      fresh = false;
      v = keypadPress(v, k, mode);
      buzz();
      el.querySelector('[data-kp-display]').textContent = show();
    });
  });
}

/**
 * container: nơi vẽ. Tham số:
 *  customer {id, name}, balance (nợ hiện tại, tuỳ chọn), rows [{product_id, name, unit, price, is_active}]
 *  mode 'create' | 'edit', initial { items, paid, note, orderDate } (khi sửa đơn)
 *  onSave({items, paid, note, orderDate}) -> Promise<{id, code, total, paid}>
 *  onDone(result) (sửa đơn: đóng hộp thoại), onViewOrder(id), onChangeCustomer() (tuỳ chọn)
 *  fixedBar: thanh tổng tiền dính đáy màn hình (trang) hay dính đáy khung (hộp thoại)
 */
export function mountPos(container, opts) {
  const { customer, rows, mode = 'create', initial = {}, onSave, onDone, onViewOrder, onChangeCustomer, fixedBar = true, onDraftSave, onDraftDiscard } = opts;
  const st = {
    step: 'pick',
    cart: createCart(initial.items ?? []),
    pay: null, // 'full' | 'debt' | 'partial'
    paidText: '',
    paid: 0,
    note: initial.note ?? '',
    orderDate: initial.orderDate ?? null,
    result: null,
    saving: false,
    error: '',
    request: null,
    hasDraft: Boolean(initial.hasDraft),
  };
  if (mode === 'edit' && initial.items) {
    const t = cartTotal(st.cart);
    st.pay = initial.paid >= t ? 'full' : initial.paid > 0 ? 'partial' : 'debt';
    st.paid = initial.paid;
    st.paidText = initial.paid ? String(initial.paid) : '';
  }
  const rowById = new Map(rows.map(r => [r.product_id, r]));
  const priceOf = id => rowById.get(id)?.price ?? 0;
  let tileRefs = new Map(), pickBar = null;
  const total = () => cartTotal(st.cart);
  const paidNow = () => (st.pay === 'full' ? total() : st.pay === 'debt' ? 0 : st.paid);

  // ---------- Khung chung ----------
  const head = (n, text) => html`<h3 class="flex items-center gap-3 text-xl font-bold text-fg">
    <span class="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-lg text-white">${n}</span>${text}</h3>`;
  // Thanh ghim đáy chứa nút chính của từng bước (luôn thấy, không phải kéo xuống)
  const barCls = () => `${fixedBar
    ? 'pos-dock fixed z-20'
    : 'sticky bottom-0 z-10 -mx-5 -mb-4'} border-t border-fg/10 bg-surface px-3 py-2 shadow-[0_-5px_16px_var(--c-shadow)]`;
  const actionBar = (inner) => html`<div class="${barCls()}"><div class="mx-auto flex max-w-xl items-center gap-3">${inner}</div></div>`;
  const pad = () => (fixedBar ? 'pos-page-space' : 'pb-4');

  function render() {
    if (st.step === 'pick') return renderPick();
    if (st.step === 'partial') return renderPartial();
    if (st.step === 'confirm') return renderConfirm();
    return renderDone();
  }

  // ---------- ① Chọn hàng ----------
  // Tất cả thao tác nằm ngay trên ô hàng: bấm ô = thêm 1, bấm số tròn = nhập số lượng, bấm bút = sửa giá.
  function renderPick() {
    const active = rows.filter((r) => r.is_active || st.cart.has(r.product_id));
    setHtml(
      container,
      html`<div class="space-y-3 ${pad()}">
        <section class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-bold text-fg">Chọn hàng</h2>
            <button type="button" class="hidden min-h-11 shrink-0 rounded-xl px-3 text-base font-semibold text-bad hover:bg-rose-500/10" data-act="clear" data-clear>${icon('trash', 'size-5 inline')} Xoá hết</button>
          </div>
          ${onDraftSave?html`<div class="flex flex-wrap gap-2"><button type="button" class="btn-secondary" data-act="draft" data-draft-save>Lưu nháp</button>${st.hasDraft?html`<button type="button" class="btn-secondary" data-act="discard-draft">Bỏ nháp</button>`:''}</div>${st.hasDraft?html`<p class="text-xs text-muted">Đang có đơn nháp. Bấm Lưu nháp để cập nhật hoặc chọn thanh toán để ghi đơn.</p>`:''}`:''}
          <p class="text-xs text-muted">Chạm để thêm 1 · Số tròn: số lượng · Bút: giá bán</p>
          ${active.length
            ? html`<div class="pos-product-grid">
                ${active.map((r) => html`<div class="pos-tile" data-tile="${r.product_id}" role="button" tabindex="0" aria-label="Thêm 1 ${r.unit} ${r.name}">
                  <button type="button" class="pos-badge hidden" data-badge="${r.product_id}" aria-label="Nhập số lượng ${r.name}"></button>
                  <span class="pr-7 text-base leading-tight font-bold text-fg md:text-lg">${r.name}</span>
                  <span>
                    <span class="flex w-full items-center justify-between gap-2">
                      <span class="text-base font-semibold text-accent-ink tabular-nums" data-price-text>${formatVND(r.price)}</span>
                      <button type="button" class="pos-pen" data-price="${r.product_id}" aria-label="Sửa giá ${r.name}">${icon('edit', 'size-5')}</button>
                    </span>
                    <span class="block text-xs text-muted" data-unit-text>mỗi ${r.unit}</span>
                  </span>
                </div>`)}
              </div>`
            : html`<p class="card text-lg text-muted">Chưa có sản phẩm đang bán. Thêm ở mục Sản phẩm.</p>`}
        </section>
        <div class="${barCls()}" data-bar>
          <div class="mx-auto flex max-w-5xl flex-col gap-2 md:flex-row md:items-center">
            <div class="min-w-0 flex-1 flex items-baseline justify-between gap-2 md:block">
              <p class="text-xs text-muted" data-cart-count>Tổng tiền</p>
              <p class="min-w-0 break-words text-2xl font-black text-fg tabular-nums" data-cart-total aria-live="polite">0 ₫</p>
            </div>
            <div class="grid grid-cols-3 gap-1.5 sm:gap-2 md:min-w-[24rem]">
              <button type="button" class="pos-pay" data-pay="full">Khách trả đủ</button>
              <button type="button" class="pos-pay" data-pay="debt">Ghi nợ hết</button>
              <button type="button" class="pos-pay" data-pay="partial">Trả một phần</button>
            </div>
          </div>
        </div>
      </div>`,
    );
    tileRefs = new Map($$('[data-tile]', container).map(tile => [tile.dataset.tile, {
      tile, badge: $('[data-badge]', tile), price: $('[data-price-text]', tile), unit: $('[data-unit-text]', tile),
    }]));
    pickBar = { count: $('[data-cart-count]', container), total: $('[data-cart-total]', container),
      buttons: $$('[data-pay]', container), clear: $('[data-clear]', container) };
    refreshPick();
  }

  function refreshPick(changedId) {
    if (st.step !== 'pick' || !pickBar) return;
    const entries = changedId ? [[changedId, tileRefs.get(changedId)]] : tileRefs;
    for (const [id, refs] of entries) {
      if (!refs) continue;
      const item = st.cart.get(id), row = rowById.get(id);
      refs.tile.dataset.inCart = item ? 'true' : 'false';
      refs.badge.classList.toggle('hidden', !item);
      refs.badge.textContent = item ? formatQty(item.qty) : '';
      const custom = item && item.price !== row.price;
      refs.price.textContent = formatVND(item?.price ?? row.price);
      refs.unit.textContent = custom ? `mỗi ${row.unit} · giá sửa` : `mỗi ${row.unit}`;
      refs.unit.classList.toggle('text-warn', !!custom);
      refs.unit.classList.toggle('text-muted', !custom);
    }
    const t = total(), count = cartCount(st.cart);
    pickBar.clear?.classList.toggle('hidden', !count);
    const draftButton=$('[data-draft-save]',container);if(draftButton)draftButton.disabled=!count||Boolean(st.request);
    pickBar.count.textContent = count ? `Tổng tiền (${count} loại hàng)` : 'Tổng tiền';
    pickBar.total.textContent = formatVND(t);
    for (const button of pickBar.buttons) button.disabled = !count || (button.dataset.pay === 'partial' && t <= 0);
  }

  // ---------- ②b Trả một phần: nhập số tiền ----------
  function renderPartial() {
    const t = total();
    const chips = quickAmounts(t);
    setHtml(
      container,
      html`<div class="mx-auto max-w-xl space-y-4 ${pad()}">
        ${head(2, 'Khách trả bao nhiêu?')}
        <p class="text-lg text-muted">Tổng đơn <strong class="text-fg">${formatVND(t)}</strong></p>
        <div class="pos-display" data-paid-display></div>
        <p class="text-xl font-semibold" data-remain></p>
        ${chips.length ? html`<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          ${chips.map((a) => html`<button type="button" class="pos-btn min-h-14 text-lg" data-amount="${a}">${formatVND(a)}</button>`)}
        </div>` : ''}
        <div class="grid grid-cols-3 gap-2">
          ${KEYS.money.map((k) => html`<button type="button" class="pos-key" data-pkey="${k}" aria-label="${k === '⌫' ? 'Xoá 1 số' : k}">${keyLabel(k)}</button>`)}
        </div>
        ${actionBar(html`<button type="button" class="pos-btn w-auto px-4" data-act="back-pay" aria-label="Quay lại">${icon('back', 'size-6')}</button>
          <button type="button" class="btn-success flex-1" data-act="partial-ok">Tiếp tục ${icon('back', 'size-6 rotate-180')}</button>`)}
      </div>`,
    );
    refreshPartial();
  }

  function refreshPartial() {
    const t = total();
    const v = keypadValue(st.paidText);
    $('[data-paid-display]', container).textContent = formatVND(v);
    const r = $('[data-remain]', container);
    const ok = v > 0 && v < t;
    r.className = `text-xl font-semibold ${ok ? 'text-warn' : 'text-bad'}`;
    r.textContent = v <= 0 ? 'Bấm số tiền khách trả' : v >= t ? 'Số tiền phải nhỏ hơn tổng đơn (trả đủ thì chọn "Khách trả đủ")' : `Ghi nợ: ${formatVND(t - v)}`;
    $('[data-act="partial-ok"]', container).disabled = !ok;
  }

  // ---------- ③ Xác nhận ----------
  function renderConfirm() {
    const t = total();
    const paid = paidNow();
    const lines = cartLines(st.cart, rows);
    const payText = { full: 'Khách trả đủ', debt: 'Ghi nợ hết', partial: 'Trả một phần' }[st.pay];
    setHtml(
      container,
      html`<div class="mx-auto max-w-xl space-y-5 ${pad()}">
        ${head(3, 'Kiểm tra lại rồi bấm Lưu')}
        <div class="card space-y-3 p-5">
          <p class="text-lg text-muted">Khách: <strong class="text-2xl text-fg">${customer.name}</strong></p>
          <ul class="divide-y divide-fg/10 border-y border-fg/10">
            ${lines.map((l) => html`<li class="flex items-baseline justify-between gap-3 py-3">
              <span class="text-lg text-fg"><strong>${l.name}</strong><br /><span class="text-base text-muted">${formatQty(l.qty)} ${l.unit} × ${formatVND(l.price)}</span></span>
              <span class="text-xl font-bold whitespace-nowrap text-fg tabular-nums">${formatVND(l.total)}</span>
            </li>`)}
          </ul>
          <div class="flex items-baseline justify-between"><span class="text-xl text-fg-2">Tổng tiền</span><span class="text-4xl font-black whitespace-nowrap text-fg tabular-nums">${formatVND(t)}</span></div>
          <p class="text-lg text-muted">${payText}</p>
          <div class="flex items-baseline justify-between gap-3 text-xl"><span class="text-fg-2">Khách trả</span><span class="font-bold whitespace-nowrap text-good tabular-nums">${formatVND(paid)}</span></div>
          <div class="flex items-baseline justify-between gap-3 text-xl"><span class="text-fg-2">Ghi nợ</span><span class="font-bold whitespace-nowrap tabular-nums ${t - paid > 0 ? 'text-warn' : 'text-muted'}">${formatVND(t - paid)}</span></div>
        </div>
        <details class="card" ${st.note ? 'open' : ''}>
          <summary class="min-h-11 cursor-pointer list-none py-2 text-lg font-semibold text-accent-ink select-none">＋ Ghi chú / đổi ngày giờ đơn</summary>
          <div class="mt-3 space-y-3">
            <label class="block text-base text-fg-2">Ghi chú
              <input class="input mt-1 text-lg" data-note maxlength="500" value="${st.note}" placeholder="VD: giao trước 6 giờ" /></label>
            <label class="block text-base text-fg-2">Ngày giờ đơn
              <input class="input mt-1 text-lg" type="datetime-local" data-date value="${toLocalInputVN(st.orderDate ?? new Date())}" max="${toLocalInputVN(new Date())}" /></label>
          </div>
        </details>
        ${onDraftSave?html`<button type="button" class="btn-secondary w-full" data-act="draft" ${st.saving||st.request?'disabled':''}>Lưu nháp (chưa ghi nhận tiền)</button>`:''}
        <p class="form-error text-lg ${st.error ? '' : 'hidden'}" data-error>${st.error}</p>
        ${actionBar(html`<button type="button" class="pos-btn w-auto px-4" data-act="back-pay" aria-label="Quay lại" ${st.saving ? 'disabled' : ''}>${icon('back', 'size-6')}</button>
          <button type="button" class="btn-success flex-1 text-2xl" data-act="save" ${st.saving ? 'disabled' : ''}>
            ${icon('check', 'size-7')} ${st.saving ? 'Đang lưu…' : mode === 'edit' ? 'Lưu thay đổi' : 'Lưu đơn'}</button>`)}
      </div>`,
    );
  }

  // ---------- ④ Xong ----------
  function renderDone() {
    const r = st.result;
    const debt = r.total - r.paid;
    setHtml(
      container,
      html`<div class="mx-auto max-w-xl space-y-5 py-4 text-center">
        <div class="mx-auto grid size-24 place-items-center rounded-full bg-emerald-500/15 text-good ring-8 ring-emerald-500/10">${icon('check', 'size-14')}</div>
        <p class="text-3xl font-black text-fg">Đã lưu đơn</p>
        <p class="text-2xl font-bold text-accent-ink">${r.code}</p>
        <div class="card space-y-2 text-left">
          <p class="flex justify-between text-xl"><span class="text-fg-2">Khách</span><strong class="text-fg">${customer.name}</strong></p>
          <p class="flex justify-between text-xl"><span class="text-fg-2">Tổng tiền</span><strong class="text-fg tabular-nums">${formatVND(r.total)}</strong></p>
          <p class="flex justify-between text-xl"><span class="text-fg-2">Ghi nợ</span><strong class="tabular-nums ${debt > 0 ? 'text-warn' : 'text-good'}">${formatVND(debt)}</strong></p>
        </div>
        <button type="button" class="btn-success min-h-20 text-2xl" data-act="new">${icon('plus', 'size-7')} Bán đơn mới cho ${customer.name}</button>
        <button type="button" class="btn-info" data-act="view">Xem đơn vừa lưu</button>
        ${onChangeCustomer ? html`<button type="button" class="pos-btn" data-act="change-customer">Bán cho khách khác</button>` : ''}
      </div>`,
    );
  }

  async function save() {
    if (st.saving || !cartCount(st.cart) || st.step !== 'confirm' || !validateDateFields(container)) return;
    st.note = $('[data-note]', container)?.value.trim() ?? st.note;
    const d = $('[data-date]', container)?.value;
    st.orderDate = (d ? fromLocalInputVN(d) : st.orderDate) ?? new Date().toISOString();
    if(mode==='create')st.request ??= crypto.randomUUID();
    st.saving = true;
    st.error = '';
    renderConfirm();
    try {
      const result = await onSave({ items: cartItems(st.cart), paid: paidNow(), note: st.note, orderDate: st.orderDate, request: st.request });
      st.saving = false;
      if (mode === 'edit') return onDone?.(result);
      st.result = result;
      st.hasDraft=false;
      st.step = 'done';
      render();
      window.scrollTo({ top: 0 });
    } catch (err) {
      st.saving = false;
      st.error = err.message;
      renderConfirm();
    }
  }

  function go(step) {
    if (step !== 'pick') { tileRefs.clear(); pickBar = null; }
    st.step = step;
    render();
    (fixedBar ? window : container.closest('.overflow-y-auto') ?? window).scrollTo?.({ top: 0 });
  }

  async function changeCustomer() {
    if (!onChangeCustomer || st.saving || !container.isConnected) return;
    if (st.step !== 'done' && cartCount(st.cart) && !(await confirmDialog({ title: 'Đổi khách?', message: 'Đơn đang chọn chưa lưu. Bạn muốn bỏ đơn này để chọn khách khác?', confirmLabel: 'Đổi khách' }))) return;
    if (container.isConnected && !st.saving) return onChangeCustomer();
  }

  // ---------- Một bộ bắt sự kiện cho cả màn hình (gán onclick để không bị gắn trùng) ----------
  container.onclick = async (e) => {
    const b = e.target.closest('button, [data-tile]');
    if (!b || b.disabled || st.saving || !container.contains(b)) return;
    const d = b.dataset;
    if (d.tile) {
      addOne(st.cart, d.tile, priceOf(d.tile));
      buzz();
      return refreshPick(d.tile);
    }
    if (d.badge) {
      const row = rowById.get(d.badge);
      const q = await openKeypad({ title: `Số lượng ${row.name}`, sub: `Tính theo ${row.unit}. Bấm 0 rồi Xong để bỏ hàng này khỏi đơn.`, mode: 'qty', value: st.cart.get(d.badge)?.qty });
      if (q !== null && container.isConnected && st.step === 'pick') { setQty(st.cart, d.badge, q, row.price); refreshPick(d.badge); }
      return;
    }
    if (d.price) {
      const row = rowById.get(d.price);
      const p = await openKeypad({ title: `Giá ${row.name} cho đơn này`, sub: `Giá thường: ${formatVND(row.price)} mỗi ${row.unit}`, mode: 'money', value: st.cart.get(d.price)?.price ?? row.price });
      if (p !== null && container.isConnected && st.step === 'pick') {
        if (!st.cart.has(d.price)) addOne(st.cart, d.price, row.price); // sửa giá = bán hàng này, mặc định 1
        setPrice(st.cart, d.price, p);
        refreshPick(d.price);
      }
      return;
    }
    if (d.pay) {
      if (st.step !== 'pick' || !cartCount(st.cart) || (d.pay === 'partial' && total() <= 0)) return;
      st.pay = d.pay;
      if (d.pay === 'partial') { st.paidText = st.paid > 0 && st.paid < total() ? String(st.paid) : ''; return go('partial'); }
      return go('confirm');
    }
    if (d.pkey) { st.paidText = keypadPress(st.paidText, d.pkey, 'money'); buzz(); return refreshPartial(); }
    if (d.amount) { st.paidText = d.amount; buzz(); return refreshPartial(); }
    switch (d.act) {
      case 'clear':
        if (await confirmDialog({ title: 'Xoá hết hàng đã chọn?', message: 'Bỏ toàn bộ hàng trong đơn đang lên.', confirmLabel: 'Xoá hết' })) {
          st.cart.clear();
          refreshPick();
        }
        return;
      case 'back-pick': return go('pick');
      case 'back-pay':
        if (st.step === 'confirm') {
          st.note = $('[data-note]', container)?.value.trim() ?? st.note;
          const d = $('[data-date]', container)?.value;
          if (d) st.orderDate = fromLocalInputVN(d) ?? st.orderDate;
        }
        return go('pick');
      case 'partial-ok':
        st.paid = keypadValue(st.paidText);
        return go('confirm');
      case 'draft':
        if(!onDraftSave||!cartCount(st.cart)||st.request)return toast('Chưa có hàng hoặc yêu cầu lưu đơn chưa rõ kết quả.','error');
        if(st.step==='confirm'&&!validateDateFields(container))return;
        st.note=$('[data-note]',container)?.value.trim()??st.note;
        const draftDate=$('[data-date]',container)?.value;
        if(draftDate)st.orderDate=fromLocalInputVN(draftDate)??st.orderDate;
        st.saving=true;
        try{await onDraftSave(cartItems(st.cart),st.note);st.hasDraft=true;toast('Đã lưu nháp, chưa ghi nhận tiền');}
        catch(err){toast(err.message,'error');}finally{st.saving=false;if(container.isConnected)render();}
        return;
      case 'discard-draft':
        if(!onDraftDiscard||st.request||!st.hasDraft)return;
        st.saving=true;
        try{
          if(!await confirmDialog({title:'Bỏ đơn nháp?',message:'Xóa đơn nháp và giỏ hàng đang chọn. Không ảnh hưởng công nợ.',confirmLabel:'Bỏ nháp'}))return;
          await onDraftDiscard();st.hasDraft=false;st.cart.clear();st.note='';st.orderDate=null;st.pay=null;st.paid=0;st.paidText='';if(container.isConnected)go('pick');
        }catch(err){toast(err.message,'error');}finally{st.saving=false;}
        return;
      case 'save': return save();
      case 'new':
        st.cart.clear(); st.pay = null; st.paid = 0; st.paidText = ''; st.note = ''; st.orderDate = null; st.result = null; st.request = null;
        return go('pick');
      case 'view': return onViewOrder?.(st.result.id);
      case 'change-customer': return changeCustomer();
      default:
    }
  };

  // Bàn phím: Enter/Space trên ô hàng = bấm ô
  container.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tile = e.target.closest?.('[data-tile]');
    if (!tile || e.target.closest('button')) return;
    e.preventDefault();
    tile.click();
  };

  render();
  return { lineTotal, changeCustomer };
}
