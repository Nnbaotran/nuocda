// Trang Bán hàng: (1) chọn khách bằng danh sách chữ to  ->  (2) màn hình POS của khách đó.
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { formatVND } from '../../lib/format.js';
import { confirmDialog,emptyState, errorState, icon, loadingState,toast } from '../../lib/ui.js';
import { getCustomer, getCustomerPrices, listCustomers } from '../customers/api.js';
import { buildPriceRows, matchCustomer } from '../customers/logic.js';
import { listProducts } from '../products/api.js';
import { getOrder, customerBalances } from './api.js';
import { getDraft,saveDraft,discardDraft,createOnce } from './draft-api.js';
import { copyOrderItems,validateDraftItems } from './v3-logic.js';
import { mountPos } from './pos.js';

/** #/ban-hang — chọn khách */
export async function renderPosPickCustomer(root, { signal } = {}) {
  setHtml(root, html`<section class="mx-auto max-w-2xl space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-2xl font-bold text-fg">Bán cho khách nào?</h2><a class="btn-secondary" href="#/don-nhap">Đơn nháp</a></div>
    <label class="relative block">
      <span class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-subtle">${icon('search', 'size-6')}</span>
      <input class="input min-h-14 pl-12 text-xl" type="search" data-q placeholder="Gõ tên hoặc số điện thoại…" aria-label="Tìm khách" />
    </label>
    <div data-list>${loadingState(4)}</div>
  </section>`);
  const section = $('section', root);
  const list = $('[data-list]', section);
  let customers = [];
  let balances = new Map();

  function draw(q = '') {
    if (signal?.aborted || !root.isConnected) return;
    const rows = customers.filter((c) => c.is_active && matchCustomer(c, q));
    if (!customers.length) {
      return setHtml(list, emptyState('Chưa có khách nào', html`<a class="btn-primary" href="#/khach-hang">${icon('plus', 'size-4')} Thêm khách</a>`));
    }
    if (!rows.length) return setHtml(list, emptyState('Không tìm thấy khách. Kiểm tra lại tên hoặc số điện thoại.'));
    setHtml(list, html`<ul class="space-y-3">
      ${rows.map((c) => {
        const b = balances.get(c.id) ?? 0;
        return html`<li><a href="#/ban-hang/${c.id}" class="card card-hover flex min-h-20 items-center gap-4 p-4">
          <span class="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent/10 text-2xl font-black text-accent-ink">${c.name.trim().charAt(0).toUpperCase()}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xl font-bold text-fg">${c.name}</span>
            <span class="block truncate text-base text-muted">${c.phone || c.address || ' '}</span>
          </span>
          ${b > 0 ? html`<span class="text-right"><span class="block text-sm text-muted">Đang nợ</span><span class="text-lg font-bold text-warn tabular-nums">${formatVND(b)}</span></span>` : ''}
          <span class="text-3xl text-faint" aria-hidden="true">›</span>
        </a></li>`;
      })}
    </ul>`);
  }

  try {
    [customers, balances] = await Promise.all([listCustomers(), customerBalances()]);
    if (signal?.aborted || !root.isConnected) return;
    const input = $('[data-q]', section);
    const scheduleDraw = frameTask(root, () => draw(input.value), signal);
    draw(input.value);
    input.addEventListener('input', scheduleDraw);
  } catch (err) {
    if (!signal?.aborted && root.isConnected) setHtml(list, errorState(err.message, () => renderPosPickCustomer(root, { signal })));
  }
}

/** POS chỉ tải hồ sơ, sản phẩm và giá; không tải sổ công nợ khi đã bỏ thẻ khách. */
function visibleRows(rows) {
  return rows.filter(r => r.visible_in_pos !== false).map(({product_id,name,unit,is_active,price}) => ({product_id,name,unit,is_active,price}));
}

export async function loadPosData(customerId) {
  const [customer, products, prices] = await Promise.all([
    getCustomer(customerId),
    listProducts(),
    getCustomerPrices(customerId),
  ]);
  const rows = visibleRows(buildPriceRows(products, prices));
  return { customer, rows };
}

/** Vẽ POS lên đơn mới (dùng ở trang Bán hàng và thẻ Bán hàng trong hồ sơ khách). */
export async function mountCreatePos(container, customerId, { allowChangeCustomer = true, setHeader, signal, initialData, copyId } = {}) {
  setHtml(container, loadingState(4));
  try {
    const { customer, rows } = initialData?.customer.id === customerId
      ? { customer: initialData.customer, rows: visibleRows(initialData.rows) }
      : await loadPosData(customerId);
    if (signal?.aborted || !container.isConnected) return;
    if (!customer.is_active) {
      return setHtml(container, html`<div class="card py-10 text-center text-xl text-muted">Khách <strong class="text-fg">${customer.name}</strong> đang ngừng giao dịch.<br />
        <a class="mt-4 inline-block text-accent-ink underline" href="#/khach-hang/${customer.id}">Mở hồ sơ để cho giao dịch lại</a></div>`);
    }
    let draft=await getDraft(customerId);
    if(signal?.aborted||!container.isConnected)return;
    if(copyId&&draft){
      setHtml(container,html`<div class="card space-y-3"><p>Khách đang có đơn nháp. Mở hoặc bỏ nháp trước khi nhân bản để không ghi đè.</p><a class="btn-primary" href="#/ban-hang/${customerId}">Mở đơn nháp</a></div>`);return;
    }
    let initial={};
    if(copyId){
      const source=await getOrder(copyId);
      if(source.customer_id!==customerId||source.status!=='active')throw Error('Đơn không thuộc khách này hoặc đã hủy');
      initial={items:copyOrderItems(source.items,rows)};
      if(!signal?.aborted&&container.isConnected)toast('Đã sao chép số lượng, dùng giá hiện tại. Chọn lại thanh toán.');
    }else if(draft){
      try{initial={items:validateDraftItems(draft.items,rows),note:draft.note,hasDraft:true};}
      catch(err){
        setHtml(container,html`<div class="card space-y-3"><p>${err.message}</p><button class="btn-secondary" data-discard-invalid>Bỏ đơn nháp</button></div>`);
        $('[data-discard-invalid]',container).onclick=async e=>{
          const b=e.currentTarget;if(b.disabled)return;b.disabled=true;
          try{if(!await confirmDialog({title:'Bỏ đơn nháp?',message:'Đơn nháp sẽ bị xóa.',confirmLabel:'Bỏ nháp'}))return;await discardDraft(customerId,draft.revision);if(container.isConnected&&!signal?.aborted)await mountCreatePos(container,customerId,{allowChangeCustomer,setHeader,signal});}catch(e){toast(e.message,'error');}finally{b.disabled=false;}
        };return;
      }
    }
    if(signal?.aborted||!container.isConnected)return;
    let pendingDraft=null;
    const pos = mountPos(container, {
      customer,
      rows,
      mode: 'create',
      initial,
      onDraftSave:async(items,note)=>{
        const fingerprint=JSON.stringify([items,note]);
        if(pendingDraft&&pendingDraft.fingerprint!==fingerprint)throw Error('Lần lưu nháp trước chưa rõ kết quả. Tải lại trước khi sửa.');
        pendingDraft??={fingerprint,revision:crypto.randomUUID()};
        draft=await saveDraft(customerId,draft?.revision??null,pendingDraft.revision,items,note);pendingDraft=null;
      },
      onDraftDiscard:async()=>{if(pendingDraft)throw Error('Tải lại để kiểm tra lần lưu nháp trước');if(draft)await discardDraft(customerId,draft.revision);draft=null;},
      onSave: async (payload) => {if(pendingDraft)throw Error('Lưu lại nháp hoặc tải lại trước khi ghi đơn');const result=await createOnce(customerId,draft?.revision??null,payload.request,payload);draft=null;return result;},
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
