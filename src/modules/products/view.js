// Màn hình Sản phẩm: Chủ thêm/sửa/xoá/ngừng bán; Nhân viên chỉ xem.
import { UNIT_SUGGESTIONS } from '../../config.js';
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { formatVND, groupThousands } from '../../lib/format.js';
import {
  bindMoneyInputs,
  confirmDialog,
  emptyState,
  errorState,
  icon,
  loadingState,
  openModal,
  showFieldErrors,
  toast,
} from '../../lib/ui.js';
import { isOwner, verifiedOwnerId } from '../auth/session.js';
import { readCatalogPreview, writeCatalogPreview } from '../../lib/catalog-preview.js';
import {deltaPreview} from '../../lib/delta-list.js';
import { createProduct, deleteProduct, listProducts, updateProduct } from './api.js';
import { PRODUCT_LIMITS, validateProduct } from './validate.js';

export function renderProducts(root, { signal } = {}) {
  const owner = isOwner();
  const state = { items: [], query: '', status: 'all' };

  setHtml(
    root,
    html`<section class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-0 flex-1 basis-56">
          <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle">${icon('search', 'size-4')}</span>
          <input class="input pl-9" type="search" placeholder="Tìm theo tên hoặc mã…" data-search aria-label="Tìm sản phẩm" />
        </div>
        <select class="input w-auto" data-status aria-label="Lọc trạng thái">
          <option value="all">Tất cả</option>
          <option value="active">Đang bán</option>
          <option value="inactive">Ngừng bán</option>
        </select>
        ${owner ? html`<button class="btn-primary" data-add>${icon('plus', 'size-4')} Thêm sản phẩm</button>` : ''}
      </div>
      <div data-list>${loadingState()}</div>
    </section>`,
  );

  // Gắn sự kiện vào <section> (bị thay mới mỗi lần mở trang) để không bị gắn trùng.
  const section = $('section', root);
  const listEl = $('[data-list]', section);

  let requestId = 0, confirmed=false;
  const active = () => !signal?.aborted && root.isConnected;
  const scheduleDraw = frameTask(root, draw, signal);
  const desktop = window.matchMedia('(min-width: 768px)');
  desktop.addEventListener('change', scheduleDraw, { signal });
  async function load() {
    if (!active()) return;
    const id = ++requestId;
    scheduleDraw.cancel();
    confirmed=false;setHtml(listEl, loadingState());
    const ownerId=verifiedOwnerId();let settled=false;
    const quick=deltaPreview('products',ownerId);
    if(quick?.length)setHtml(listEl,html`<div class="card space-y-2"><p class="text-xs text-muted">Danh mục đã lưu · Đang xác minh dữ liệu mới</p>${quick.map(p=>html`<p class="text-sm">${p.name} · ${p.unit}</p>`)}</div>`);
    // Preview contains only labels and units; never pass it to edit/checkout.
    if(ownerId&&!quick?.length)void readCatalogPreview(ownerId).then(rows=>{
      if(!settled&&active()&&id===requestId&&verifiedOwnerId()===ownerId&&rows?.length)setHtml(listEl,html`<div class="card space-y-2"><p class="text-xs text-muted">Danh mục đã lưu · Đang xác minh dữ liệu mới</p>${rows.map(p=>html`<p class="text-sm">${p.name} · ${p.unit}</p>`)}</div>`);
    });
    try {
      const items = await listProducts();
      settled=true;
      if (!active() || id !== requestId) return;
      state.items = items;confirmed=true;
      const verified=verifiedOwnerId();if(verified)void writeCatalogPreview(verified,items);
      draw();
    } catch (err) {
      settled=true;
      if (active() && id === requestId) setHtml(listEl, errorState(err.message, load));
    }
  }

  function filtered() {
    const q = state.query.trim().toLowerCase();
    return state.items.filter((p) => {
      if (state.status === 'active' && !p.is_active) return false;
      if (state.status === 'inactive' && p.is_active) return false;
      return !q || p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q);
    });
  }

  const statusBadge = (p) => (p.is_active ? html`<span class="badge-green">Đang bán</span>` : html`<span class="badge-gray">Ngừng bán</span>`);
  const actions = (p) =>
    owner
      ? html`<div class="flex justify-end gap-1">
          <button class="btn-icon" data-edit="${p.id}" aria-label="Sửa ${p.name}">${icon('edit')}</button>
          <button class="btn-icon hover:text-bad" data-delete="${p.id}" aria-label="Xoá ${p.name}">${icon('trash')}</button>
        </div>`
      : '';

  function draw() {
    if (!active()||!confirmed) return;
    const rows = filtered();
    if (state.items.length === 0) {
      return setHtml(
        listEl,
        emptyState('Chưa có sản phẩm nào', owner ? html`<button class="btn-primary" data-add>${icon('plus', 'size-4')} Thêm sản phẩm đầu tiên</button>` : ''),
      );
    }
    if (rows.length === 0) return setHtml(listEl, emptyState('Không có sản phẩm phù hợp bộ lọc'));

    setHtml(
      listEl,
      html`<p class="mb-2 text-xs text-subtle">${rows.length} sản phẩm</p>
        ${!desktop.matches ? html`<ul class="space-y-3">
          ${rows.map(
            (p) => html`<li class="card">
              <div class="flex items-start gap-3">
                <div class="min-w-0 flex-1">
                  <p class="truncate font-semibold text-fg">${p.name}</p>
                  <p class="text-xs text-subtle">${p.sku || 'Chưa có mã'} · ${p.unit}</p>
                </div>
                ${statusBadge(p)}
              </div>
              <div class="mt-3 flex items-center justify-between gap-3">
                <p class="text-lg font-semibold text-accent-ink">${formatVND(p.price)}<span class="text-xs font-normal text-subtle"> / ${p.unit}</span></p>
                ${actions(p)}
              </div>
              ${p.note ? html`<p class="mt-2 text-sm text-muted">${p.note}</p>` : ''}
            </li>`,
          )}
        </ul>` : html`<div class="table-wrap">
          <table class="table">
            <thead><tr><th>Mã</th><th>Tên sản phẩm</th><th>Đơn vị</th><th class="text-right">Giá mặc định</th><th>Trạng thái</th><th>Ghi chú</th>${owner ? html`<th></th>` : ''}</tr></thead>
            <tbody>
              ${rows.map(
                (p) => html`<tr>
                  <td class="text-muted">${p.sku || '—'}</td>
                  <td class="font-medium text-fg">${p.name}</td>
                  <td>${p.unit}</td>
                  <td class="text-right font-semibold text-accent-ink tabular-nums">${formatVND(p.price)}</td>
                  <td>${statusBadge(p)}</td>
                  <td class="max-w-56 truncate text-muted" title="${p.note}">${p.note || '—'}</td>
                  ${owner ? html`<td>${actions(p)}</td>` : ''}
                </tr>`,
              )}
            </tbody>
          </table>
        </div>`}`,
    );
  }

  function openForm(product) {
    const editing = Boolean(product);
    const p = product ?? { name: '', sku: '', unit: 'cây', price: 0, note: '', is_active: true };
    const { el } = openModal({
      title: editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm',
      submitLabel: editing ? 'Lưu thay đổi' : 'Thêm sản phẩm',
      body: html`<div class="space-y-4">
        <div>
          <label class="field-label" for="pf-name">Tên sản phẩm *</label>
          <input class="input" id="pf-name" name="name" maxlength="${PRODUCT_LIMITS.nameMax}" value="${p.name}" required />
          <p class="field-error hidden" data-error-for="name"></p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="field-label" for="pf-sku">Mã (SKU)</label>
            <input class="input uppercase" id="pf-sku" name="sku" maxlength="${PRODUCT_LIMITS.skuMax}" value="${p.sku ?? ''}" placeholder="VD: DA-CAY" autocapitalize="characters" />
            <p class="field-error hidden" data-error-for="sku"></p>
          </div>
          <div>
            <label class="field-label" for="pf-unit">Đơn vị tính *</label>
            <input class="input" id="pf-unit" name="unit" list="pf-units" maxlength="${PRODUCT_LIMITS.unitMax}" value="${p.unit}" required />
            <datalist id="pf-units">${UNIT_SUGGESTIONS.map((u) => html`<option value="${u}"></option>`)}</datalist>
            <p class="field-error hidden" data-error-for="unit"></p>
          </div>
        </div>
        <div>
          <label class="field-label" for="pf-price">Giá mặc định (₫) *</label>
          <input class="input text-right text-lg font-semibold tabular-nums" id="pf-price" name="price" inputmode="numeric" data-money value="${groupThousands(p.price)}" required />
          <p class="field-error hidden" data-error-for="price"></p>
        </div>
        <div>
          <label class="field-label" for="pf-note">Ghi chú</label>
          <textarea class="input" id="pf-note" name="note" rows="2" maxlength="${PRODUCT_LIMITS.noteMax}">${p.note ?? ''}</textarea>
          <p class="field-error hidden" data-error-for="note"></p>
        </div>
        <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-fg/10 bg-fg/[0.03] px-3">
          <input type="checkbox" name="is_active" class="size-5 accent-accent" ${p.is_active ? 'checked' : ''} />
          <span>Đang bán</span>
        </label>
      </div>`,
      onSubmit: async (form) => {
        const f = form.elements;
        const { ok, value, errors } = validateProduct({
          name: f.name.value,
          sku: f.sku.value,
          unit: f.unit.value,
          price: f.price.value,
          note: f.note.value,
          is_active: f.is_active.checked,
        });
        showFieldErrors(form, errors);
        if (!ok) return false;
        if (editing) await updateProduct(p.id, value);
        else await createProduct(value);
        toast(editing ? 'Đã lưu sản phẩm' : 'Đã thêm sản phẩm');
        load();
      },
    });
    bindMoneyInputs(el);
  }

  async function remove(product) {
    const ok = await confirmDialog({
      title: 'Xoá sản phẩm',
      message: `Xoá "${product.name}"? Nếu chỉ tạm thời không bán, nên chọn "Ngừng bán" thay vì xoá.`,
      confirmLabel: 'Xoá',
    });
    if (!ok) return;
    try {
      await deleteProduct(product.id);
      toast('Đã xoá sản phẩm');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  section.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || !owner) return;
    if(!confirmed&&!t.matches('[data-add]'))return;
    if (t.matches('[data-add]')) openForm(null);
    const editId = t.dataset.edit;
    const delId = t.dataset.delete;
    if (editId) openForm(state.items.find((x) => x.id === editId));
    if (delId) remove(state.items.find((x) => x.id === delId));
  });
  $('[data-search]', section).addEventListener('input', (e) => {
    state.query = e.target.value;
    scheduleDraw();
  });
  $('[data-status]', section).addEventListener('change', (e) => {
    state.status = e.target.value;
    scheduleDraw();
  });

  load();
}
