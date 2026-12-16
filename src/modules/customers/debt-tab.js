// Thẻ "Công nợ": nợ đầu kỳ, phát sinh tăng (đơn ghi nợ), phát sinh giảm (khách trả), nợ cuối kỳ
// theo khoảng ngày; ghi nhận khách trả nợ; huỷ phiếu thu nhập nhầm.
import { formatDateStr, todayVN } from '../../lib/dates.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { formatSignedVND, formatVND, formatQty, groupThousands } from '../../lib/format.js';
import {pageSlice,pageControls} from '../../lib/list-page.js';
import { mountRangeFilter } from '../../lib/range-filter.js';
import { bindMoneyInputs, emptyState, statCard, errorState, icon, loadingState, moneyValue, openModal, promptReason, showFieldErrors, toast } from '../../lib/ui.js';
import { cancelPayment, customerBalances, customerLedger, customerDebtWorkspace, recordPayment } from '../orders/api.js';
import { ageDebt } from '../orders/v3-logic.js';
import { balanceLabel, buildLedger } from '../orders/logic.js';
import { setOpeningDebt } from './api.js';
import { openingDebtFields, readOpeningDebt } from './forms.js';

export function renderDebtTab(panel, { customer }) {
  let range = null;
  let balance = 0;
  let snapshot=null,page=1,pageSize=5;

  setHtml(
    panel,
    html`<div class="space-y-4">
      <div data-range></div>
      <div class="card space-y-2">
        <h3 class="font-semibold">Nhắc nợ vào ngày <span data-age-date></span></h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <div class="contents" data-age></div>
          <button type="button" class="btn-primary min-h-14 w-full self-stretch" data-pay>${icon('wallet', 'size-4')} Khách thanh toán nợ</button>
        </div>
        <p class="text-xs text-muted">Ước tính theo quy ước trả nợ cũ trước (FIFO), không phải hạn thanh toán.</p>
        <div class="flex items-center justify-between gap-2 border-t border-fg/10 pt-2 text-sm">
          <span class="text-muted">Nợ cũ: <strong class="text-fg tabular-nums" data-opening-amt></strong></span>
          <button class="font-medium text-accent-ink hover:underline" data-edit-opening>Sửa nợ cũ</button>
        </div>
      </div>
      <div data-ledger>${loadingState(3)}</div>
    </div>`,
  );
  const ledgerEl = $('[data-ledger]', panel);
  const showOpening = () => {
    const a = Number(customer.opening_debt) || 0;
    $('[data-opening-amt]', panel).textContent = a
      ? `${formatVND(a)}${customer.opening_debt_date ? ` (đến ${formatDateStr(customer.opening_debt_date)})` : ''}`
      : 'Không có';
  };
  showOpening();

  let requestId = 0;
  async function loadLedger() {
    const id = ++requestId;
    snapshot=null;page=1;setHtml($('[data-age]',panel),loadingState(1));
    setHtml(ledgerEl, loadingState(3));
    const asOf=range.to??todayVN();
    $('[data-age-date]',panel).textContent=formatDateStr(asOf);
    const selected=customerDebtWorkspace(customer.id,range.from,range.to);
    const fullRequest=(range.from===null&&range.to===asOf?selected:customerLedger(customer.id,null,asOf)).then(value=>({value}),error=>({error}));
    try {
      const data = await selected;
      if (id !== requestId || !ledgerEl.isConnected) return;
      const l=buildLedger(data.opening,data.entries);snapshot={ledger:l,range:{...range},products:data.products,orderCount:data.order_count,salesTotal:data.sales_total};drawLedger();
      try{const result=await fullRequest;if(result.error)throw result.error;const full=result.value;if(id!==requestId||!ledgerEl.isConnected)return;const a=ageDebt(full.entries,asOf);if(a.total!==Math.max(l.closing,0)||a.credit!==Math.max(-l.closing,0))throw Error('Số liệu đã thay đổi, tải lại để đối chiếu');
      setHtml($('[data-age]',panel),html`${['0–7 ngày','8–15 ngày','16–30 ngày','31–60 ngày','Trên 60 ngày'].map((label,i)=>statCard(label,formatVND(a.buckets[i])))}`);}catch(e){if(id===requestId&&ledgerEl.isConnected)setHtml($('[data-age]',panel),errorState(e.message,loadLedger));}
    } catch (err) {
      if (id === requestId && ledgerEl.isConnected) {setHtml(ledgerEl, errorState(err.message, loadLedger));setHtml($('[data-age]',panel),'');}
    }
  }

  function drawLedger() {
    if(!snapshot)return;
    const {ledger:l,products,orderCount,salesTotal}=snapshot;
    setHtml(
      ledgerEl,
      html`<div class="space-y-4">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
          ${statCard('Nợ đầu kỳ', formatSignedVND(l.opening))}
          ${statCard('Phát sinh tăng', `+${formatVND(l.increase)}`, { cls: 'text-warn' })}
          ${statCard('Phát sinh giảm', `−${formatVND(l.decrease)}`, { cls: 'text-good' })}
          ${statCard('Nợ cuối kỳ', formatSignedVND(l.closing), { cls: l.closing > 0 ? 'text-warn' : 'text-good' })}
        </div>
        <div class="card space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="min-w-0 flex-1 font-semibold">Thống kê sản phẩm trong kỳ</h3><div class="flex flex-wrap items-center gap-2"><span class="text-xs text-muted">${orderCount} đơn còn hiệu lực</span><button class="btn-secondary min-h-9 px-3 text-xs sm:text-sm" data-reminder-pdf>Xuất PDF</button></div></div>
          ${products.length?html`<div class="divide-y divide-fg/10">${products.map(r=>html`<div class="flex items-start justify-between gap-3 py-3"><div class="min-w-0"><p class="font-medium break-words">${r.product_name}</p><p class="text-sm text-muted tabular-nums">${formatQty(r.quantity)} ${r.unit}</p></div><strong class="shrink-0 tabular-nums text-right">${formatVND(r.total)}</strong></div>`)}</div><div class="flex justify-between gap-3 border-t border-fg/10 pt-3 font-semibold"><span>Tổng tiền hàng</span><span class="tabular-nums text-right">${formatVND(salesTotal)}</span></div>`:emptyState('Không có sản phẩm bán trong kỳ')}
          <p class="text-xs text-muted">Tính toàn bộ đơn còn hiệu lực trong khoảng ngày, kể cả đơn đã trả đủ; không phụ thuộc trang đang xem.</p>
        </div>
        <div data-ledger-list></div>
      </div>`,
    );
    drawRows();
  }

  function drawRows(){
    if(!snapshot)return;
    const l=snapshot.ledger,p=pageSlice(l.rows,page,pageSize);page=p.page;
    setHtml($('[data-ledger-list]',ledgerEl),html`<div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="font-semibold">Danh sách đơn và thu nợ</h3><button type="button" class="btn-secondary min-h-9 px-3 text-xs sm:text-sm" data-page-size>Xem ${pageSize===5?10:5} dòng/trang</button></div>
        ${l.rows.length === 0
          ? emptyState('Không có phát sinh trong khoảng ngày này')
          : html`<ul class="divide-y divide-fg/5 overflow-hidden rounded-2xl border border-fg/10 bg-surface/70">
              ${p.rows.map(
                (r) => html`<li class="flex items-start gap-3 px-4 py-3">
                  <div class="min-w-0 flex-1">
                    <p class="text-xs text-subtle">${formatDateStr(r.date)}</p>
                    ${r.kind === 'opening'
                      ? html`<p class="font-medium text-fg">Nợ cũ</p><p class="text-xs text-subtle">Khách nợ từ trước khi dùng app</p>`
                      : r.kind === 'order'
                      ? html`<p class="font-medium text-fg">Đơn <a class="text-accent-ink hover:underline" href="#/don-hang/${r.id}">${r.code}</a></p>
                          <p class="text-xs text-subtle">Tổng ${formatVND(r.total)} · đã trả ${formatVND(r.paid)}</p>`
                      : html`<p class="font-medium text-fg">Khách trả nợ</p>
                          ${r.note ? html`<p class="text-xs text-subtle">${r.note}</p>` : ''}`}
                  </div>
                  <div class="text-right">
                    <p class="font-semibold tabular-nums ${r.increase ? 'text-warn' : 'text-good'}">
                      ${r.increase ? `+${formatVND(r.increase)}` : `−${formatVND(r.decrease)}`}
                    </p>
                    <p class="text-xs text-subtle tabular-nums">Dư: ${formatSignedVND(r.balance)}</p>
                    ${r.kind === 'payment' ? html`<button class="mt-1 text-xs text-bad hover:underline" data-cancel-pay="${r.id}" data-amount="${r.decrease}">Huỷ phiếu</button>` : ''}
                  </div>
                </li>`,
              )}
            </ul>`}
        ${pageControls(p)}
      </div>`);
  }

  function openPayment() {
    const today = todayVN();
    const { el } = openModal({
      title: 'Ghi nhận khách trả nợ',
      submitLabel: 'Lưu',
      body: html`<div class="space-y-4">
        <p class="text-sm text-muted">${customer.name} – ${balanceLabel(balance).text}</p>
        <div>
          <label class="field-label" for="pay-amount">Số tiền trả (₫) *</label>
          <div class="flex gap-2">
            <input class="input flex-1 text-right text-lg font-semibold tabular-nums" id="pay-amount" name="amount" data-money inputmode="numeric" required />
            ${balance > 0 ? html`<button type="button" class="btn-secondary" data-all>Trả hết</button>` : ''}
          </div>
          <p class="field-error hidden" data-error-for="amount"></p>
        </div>
        <div>
          <label class="field-label" for="pay-date">Ngày trả</label>
          <input class="input" id="pay-date" name="paidOn" type="date" value="${today}" max="${today}" />
          <p class="field-error hidden" data-error-for="paidOn"></p>
        </div>
        <div>
          <label class="field-label" for="pay-note">Ghi chú</label>
          <input class="input" id="pay-note" name="note" maxlength="300" placeholder="VD: chuyển khoản, tiền mặt…" />
        </div>
      </div>`,
      onSubmit: async (form) => {
        const amount = moneyValue(form.elements.amount);
        const paidOn = form.elements.paidOn.value;
        const errors = {};
        if (!amount || amount <= 0) errors.amount = 'Nhập số tiền lớn hơn 0';
        else if (amount > balance) errors.amount = `Lớn hơn số nợ hiện tại (${formatVND(Math.max(balance, 0))})`;
        if (!paidOn || paidOn > today) errors.paidOn = 'Chọn ngày, không được ở tương lai';
        showFieldErrors(form, errors);
        if (Object.keys(errors).length) return false;
        await recordPayment({ customerId: customer.id, amount, paidOn, note: form.elements.note.value.trim() });
        toast(`Đã ghi nhận khách trả ${formatVND(amount)}`);
        refreshAll();
      },
    });
    bindMoneyInputs(el);
    el.querySelector('[data-all]')?.addEventListener('click', () => {
      el.querySelector('[name=amount]').value = groupThousands(balance);
    });
  }

  async function onCancelPayment(id, amount) {
    const reason = await promptReason({
      title: 'Huỷ phiếu thu',
      message: `Huỷ khoản khách trả ${formatVND(amount)}? Số này sẽ được cộng lại vào công nợ của khách.`,
      confirmLabel: 'Huỷ phiếu thu',
    });
    if (reason === null) return;
    try {
      await cancelPayment(id, reason);
      toast('Đã huỷ phiếu thu');
      refreshAll();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function openEditOpening() {
    const { el } = openModal({
      title: 'Sửa nợ cũ',
      submitLabel: 'Lưu',
      body: html`<div class="space-y-3">
        <p class="text-sm text-muted">${customer.name}. Nợ cũ là số khách còn nợ từ trước khi dùng app (không tính các đơn trong app).</p>
        ${openingDebtFields(Number(customer.opening_debt) || 0, customer.opening_debt_date)}
      </div>`,
      onSubmit: async (form) => {
        const { errors, amount, date } = readOpeningDebt(form);
        showFieldErrors(form, errors);
        if (Object.keys(errors).length) return false;
        await setOpeningDebt(customer.id, amount, date);
        customer.opening_debt = amount;
        customer.opening_debt_date = date;
        showOpening();
        toast(amount ? `Đã lưu nợ cũ ${formatVND(amount)}` : 'Đã bỏ nợ cũ');
        refreshAll();
      },
    });
    bindMoneyInputs(el);
  }

  function refreshAll() {
    loadLedger();
  }

  panel.addEventListener('click', async (e) => {
    const size=e.target.closest('[data-page-size]');if(size&&ledgerEl.contains(size)&&snapshot){pageSize=pageSize===5?10:5;page=1;drawRows();return;}
    const pager=e.target.closest('[data-page]');if(pager&&ledgerEl.contains(pager)&&!pager.disabled&&snapshot){page+=Number(pager.dataset.page);drawRows();$('[data-ledger-list]',ledgerEl).scrollIntoView?.({block:'start'});return;}
    const pdf=e.target.closest('[data-reminder-pdf]');
    if(pdf){
      if(!snapshot||pdf.disabled)return;
      const s=snapshot;pdf.disabled=true;
      try{const {downloadDebtReminderPDF}=await import('./debt-pdf.js');if(panel.isConnected&&s===snapshot)await downloadDebtReminderPDF(customer,s);}
      catch(err){toast(err.message,'error');}finally{pdf.disabled=false;}return;
    }
    const pay=e.target.closest('[data-pay]');
    if(pay){
      if(pay.disabled)return;pay.disabled=true;
      try{const current=await customerBalances(customer.id);if(!panel.isConnected)return;balance=current.get(customer.id)??0;openPayment();}
      catch(err){if(panel.isConnected)toast(err.message,'error');}finally{pay.disabled=false;}
      return;
    }
    if (e.target.closest('[data-edit-opening]')) openEditOpening();
    const c = e.target.closest('[data-cancel-pay]');
    if (c) onCancelPayment(c.dataset.cancelPay, Number(c.dataset.amount));
  });

  const filter = mountRangeFilter($('[data-range]', panel), {
    initial: 'month',
    onChange: (r) => {
      range = r;
      loadLedger();
    },
  });
  range = filter.get();
  refreshAll();
}
