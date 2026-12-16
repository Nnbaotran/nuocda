// Hồ sơ khách: thông tin + 3 thẻ (Cấu hình sản phẩm & giá bán | Bán hàng | Công nợ).
import { $, html, setHtml } from '../../lib/dom.js';
import { confirmDialog, errorState, loadingState, toast } from '../../lib/ui.js';
import { deleteCustomer, getCustomer, loadCustomerWorkspace, saveCustomerPrices, setProductVisibility, updateCustomer } from './api.js';
import { openEditCustomer } from './forms.js';
import { buildPriceRows, diffPrices } from './logic.js';
import { bindPriceTable, priceTable, readPriceEdits, showPriceErrors } from './price-table.js';

// id thẻ cũng là phần cuối địa chỉ: #/khach-hang/<mã>/ban-hang
const TABS = [
  { id: 'gia-ban', label: 'Giá bán' },
  { id: 'ban-hang', label: 'Bán hàng' },
  { id: 'cong-no', label: 'Công nợ' },
];

export function renderCustomerDetail(root, { params, signal, setHeader }) {
  const id = params.id;
  const state = { customer: null, rows: [], tab: TABS.some((t) => t.id === params.tab) ? params.tab : 'gia-ban', dirty: 0 };

  setHtml(root, html`<section class="customer-profile space-y-2">
    <div data-body>${loadingState(2)}</div>
  </section>`);
  const section = $('section', root);
  const body = $('[data-body]', section);

  let requestId = 0;
  async function load() {
    if (signal?.aborted || !root.isConnected) return;
    const seq = ++requestId;
    const needsPrices = state.tab !== 'cong-no';
    setHtml(body, loadingState(2));
    try {
      const {customer,products=[],prices=[]}=needsPrices?await loadCustomerWorkspace(id):{customer:await getCustomer(id)};
      if (signal?.aborted || !root.isConnected || seq !== requestId) return;
      state.customer = customer;
      state.rows = needsPrices ? buildPriceRows(products, prices) : [];
      state.pricesLoaded = needsPrices;
      state.dirty = 0;
      draw({ freshPrices: needsPrices });
    } catch (err) {
      if (!signal?.aborted && root.isConnected && seq === requestId) setHtml(body, errorState(err.message, load));
    }
  }

  function profileInfo(c) {
    const hasDetails=Boolean(c.phone||c.address||c.note);
    return html`<div class="${hasDetails?'card p-3':'px-1 xl:hidden'}">
      <div class="flex flex-wrap items-center gap-2 text-xs text-muted xl:hidden">
        <span>Nhắc: ${c.reminder_days?.length?c.reminder_days.join(', '):'Chưa bật'}</span>
        <span class="${c.is_active?'badge-green':'badge-gray'}">${c.is_active?'Đang giao dịch':'Ngừng giao dịch'}</span>
      </div>
      ${hasDetails?html`<div class="space-y-0.5 text-sm text-muted">
        ${c.phone?html`<p><a class="text-accent-ink hover:underline" href="tel:${c.phone.replace(/[^0-9+]/g,'')}">${c.phone}</a></p>`:''}
        ${c.address?html`<p>${c.address}</p>`:''}
        ${c.note?html`<p class="text-subtle italic">${c.note}</p>`:''}
      </div>`:''}
    </div>`;
  }

  function tabPanel() {
    if (state.tab === 'gia-ban') {
      return html`<div class="space-y-2">
        <div data-prices>${priceTable(state.rows, { editable: true, visibility: true })}</div>
        <div class="sticky bottom-20 z-10 hidden md:bottom-4" data-savebar>
          <div class="flex items-center gap-3 rounded-2xl border border-accent/30 bg-field p-3 shadow-sm">
            <p class="flex-1 text-sm text-accent-ink" data-dirty-text></p>
            <button class="btn-secondary" data-undo>Hoàn tác</button>
            <button class="btn-primary" data-save>Lưu giá</button>
          </div>
        </div>
      </div>`;
    }
    return ''; // thẻ Bán hàng / Công nợ được vẽ sau (xem draw)
  }

  function draw({ freshPrices = false } = {}) {
    const c = state.customer;
    setHeader?.(`Hồ sơ của ${c.name}`, null, { reminder: c.reminder_days?.length ? c.reminder_days.join(", ") : "Chưa bật", active: c.is_active, edit: editProfile, remove: deleteProfile });
    setHtml(body, html`<div class="space-y-2">
      ${profileInfo(c)}
      <div class="flex items-stretch gap-1 rounded-2xl border border-fg/10 bg-surface/70 p-1">
      <div class="flex min-w-0 flex-1 gap-1" role="tablist" aria-label="Thẻ hồ sơ khách">
        ${TABS.map((t) => html`<button role="tab" class="min-h-11 min-w-0 flex-1 rounded-xl text-xs sm:text-sm font-medium transition ${t.id === state.tab ? 'bg-gradient-to-r from-accent/15 to-accent/5 text-fg ring-1 ring-accent/30' : 'text-muted hover:text-fg'}" aria-selected="${t.id === state.tab ? 'true' : 'false'}" data-tab="${t.id}">${t.label}</button>`)}
      </div>
      <button type="button" class="min-h-11 shrink-0 max-w-[34%] rounded-xl border border-fg/10 px-2 text-xs sm:text-sm font-medium leading-tight hover:bg-fg/5 ${c.is_active?'text-bad':'text-good'}" data-toggle>${c.is_active ? 'Ngừng giao dịch' : 'Giao dịch lại'}</button>
      </div>
      <div role="tabpanel" data-panel>${tabPanel()}</div>
    </div>`);
    const panel = $('[data-panel]', body);
    if (state.tab === 'gia-ban') bindPrices();
    else mountTab(panel, c, state.tab, freshPrices);
  }

  async function mountTab(panel, c, tab, freshPrices) {
    const active = () => !signal?.aborted && panel.isConnected && state.tab === tab;
    setHtml(panel, loadingState(2));
    try {
      if (tab === 'ban-hang') {
        const { mountCreatePos } = await import('../orders/pos-view.js');
        if (!active()) return;
        // Reuse the immediately preceding successful load only; normal tab switches
        // still read authoritative current prices before creating an order.
        await mountCreatePos(panel, c.id, { allowChangeCustomer: false, signal,
          initialData: freshPrices ? { customer: c, rows: state.rows } : undefined });
      } else {
        const { renderDebtTab } = await import('./debt-tab.js');
        if (active()) renderDebtTab(panel, { customer: c });
      }
    } catch (err) {
      if (active()) setHtml(panel, errorState(err.message, () => mountTab(panel, c, tab, false)));
    }
  }

  function bindPrices() {
    const box = $('[data-prices]', body);
    const bar = $('[data-savebar]', body);
    bindPriceTable(box, (n) => {
      state.dirty = n;
      bar.classList.toggle('hidden', n === 0);
      $('[data-dirty-text]', bar).textContent = `Đã sửa ${n} giá, chưa lưu`;
    });
    $('[data-undo]', bar).addEventListener('click', () => {
      state.dirty = 0;
      draw();
    });
    $('[data-save]', bar).addEventListener('click', async (e) => {
      const { ok, errors, changes } = diffPrices(state.rows, readPriceEdits(box));
      showPriceErrors(box, errors);
      if (!ok) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Đang lưu…';
      try {
        await saveCustomerPrices(id, changes);
        toast('Đã lưu bảng giá');
        await load();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Lưu giá';
      }
    });
  }

  async function leaveDirtyOk() {
    if (!state.dirty) return true;
    return confirmDialog({ title: 'Giá chưa lưu', message: 'Bạn đã sửa giá nhưng chưa bấm Lưu. Bỏ các thay đổi này?', confirmLabel: 'Bỏ thay đổi' });
  }

  const live=()=>!signal?.aborted&&root.isConnected;
  function editProfile() {
    if(live()&&state.customer)openEditCustomer(state.customer,load);
  }
  let deleting=false;
  async function deleteProfile() {
    if(!live()||!state.customer||deleting)return;
    deleting=true;
    const c=state.customer;
    try {
      if (!(await confirmDialog({ title: 'Xoá hồ sơ khách', message: `Xoá hẳn hồ sơ "${c.name}" và bảng giá riêng? Không khôi phục được. Nếu chỉ tạm ngưng, hãy chọn "Ngừng giao dịch".`, confirmLabel: 'Xoá hẳn' }))) return;
      if(!live())return;
      try {
        await deleteCustomer(c.id);
        toast('Đã xoá hồ sơ khách');
        if(live())location.hash = '#/khach-hang';
      } catch (err) {
        toast(err.message, 'error');
      }
    } finally { deleting=false; }
  }

  section.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !state.customer) return;
    const c = state.customer;
    if (b.dataset.visibility) {
      const row=state.rows.find(r=>r.product_id===b.dataset.visibility);
      if(!row || b.disabled) return;
      const visible=row.visible_in_pos===false;
      b.disabled=true;
      try { await setProductVisibility(id,row.product_id,visible); row.visible_in_pos=visible; b.setAttribute('aria-pressed',String(visible)); b.textContent=visible?'Hiện':'Ẩn'; }
      catch(err){toast(err.message,'error');} finally {b.disabled=false;}
    } else if (b.dataset.tab && b.dataset.tab !== state.tab) {
      if (!(await leaveDirtyOk()) || signal?.aborted || !root.isConnected) return;
      state.tab = b.dataset.tab;
      state.dirty = 0;
      history.replaceState(null, '', `#/khach-hang/${id}/${state.tab}`);
      if (state.tab !== 'cong-no' && !state.pricesLoaded) await load();
      else draw();
    } else if (b.matches('[data-toggle]')) {
      const stop = c.is_active;
      if (!(await confirmDialog({ title: stop ? 'Ngừng giao dịch' : 'Giao dịch lại', message: stop ? `Ngừng giao dịch với "${c.name}"? Hồ sơ, giá và lịch sử vẫn được giữ.` : `Cho "${c.name}" giao dịch lại?`, confirmLabel: 'Đồng ý', danger: stop }))) return;
      try {
        await updateCustomer(c.id, { is_active: !stop });
        toast(stop ? 'Đã ngừng giao dịch' : 'Đã cho giao dịch lại');
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  load();
}

