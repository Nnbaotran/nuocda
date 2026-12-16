// Danh sách hồ sơ khách (chỉ Chủ). Bấm vào khách -> mở hồ sơ 3 thẻ.
import { $, frameTask, html, setHtml } from '../../lib/dom.js';
import { emptyState, errorState, icon, loadingState } from '../../lib/ui.js';
import { formatVND } from '../../lib/format.js';
import {pageSlice,pageControls} from '../../lib/list-page.js';
import {deltaPreview} from '../../lib/delta-list.js';
import {verifiedOwnerId} from '../auth/session.js';
import { customerBalances } from '../orders/api.js';
import { listCustomers } from './api.js';
import { openCreateCustomer } from './forms.js';
import { customerMatcher } from './logic.js';

function debtTag(b) {
  if (b > 0) return html`<span class="text-right text-xs"><span class="block text-subtle">Còn nợ</span><span class="font-semibold text-warn tabular-nums">${formatVND(b)}</span></span>`;
  if (b < 0) return html`<span class="text-right text-xs"><span class="block text-subtle">Trả dư</span><span class="font-semibold text-good tabular-nums">${formatVND(-b)}</span></span>`;
  return '';
}

export function renderCustomers(root, { signal } = {}) {
  const state = { items: [], balances: null, balanceFailed: false, query: '', status: 'active', page:1 };
  setHtml(
    root,
    html`<section class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-0 flex-1 basis-56">
          <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle">${icon('search', 'size-4')}</span>
          <input class="input pl-9" type="search" placeholder="Tìm tên, SĐT, địa chỉ…" data-search aria-label="Tìm khách" />
        </div>
        <select class="input w-auto" data-status aria-label="Lọc trạng thái">
          <option value="active">Đang giao dịch</option>
          <option value="inactive">Ngừng giao dịch</option>
          <option value="all">Tất cả</option>
        </select>
        <button class="btn-primary" data-add>${icon('plus', 'size-4')} Thêm khách</button>
      </div>
      <div data-list>${loadingState()}</div>
    </section>`,
  );
  const section = $('section', root);
  const listEl = $('[data-list]', section);

  let requestId = 0;
  const active = () => !signal?.aborted && root.isConnected;
  const scheduleDraw = frameTask(root, draw, signal);
  async function load() {
    if (!active()) return;
    const id = ++requestId;
    scheduleDraw.cancel();
    const preview=deltaPreview('customers',verifiedOwnerId());
    setHtml(listEl,preview?.length?html`<div class="card space-y-2"><p class="text-xs text-muted">Danh sách đã xem · Đang xác minh dữ liệu mới</p>${preview.map(r=>html`<p class="text-sm">${r.name}</p>`)}</div>`:loadingState());
    try {
      const debtRequest=customerBalances().then(value=>({value}),error=>({error}));
      const items = await listCustomers();
      if (!active() || id !== requestId) return;
      state.items = items;
      state.balances = null;state.balanceFailed=false;
      draw();
      const result=await debtRequest;if(!active()||id!==requestId)return;
      state.balances=result.value??null;state.balanceFailed=Boolean(result.error);draw();
    } catch (err) {
      if (active() && id === requestId) setHtml(listEl, errorState(err.message, load));
    }
  }

  function draw() {
    if (!active()) return;
    if (!state.items.length) {
      return setHtml(listEl, emptyState('Chưa có hồ sơ khách nào', html`<button class="btn-primary" data-add>${icon('plus', 'size-4')} Thêm khách đầu tiên</button>`));
    }
    const matches = customerMatcher(state.query);
    const rows = state.items.filter(
      (c) => (state.status === 'all' || (state.status === 'active') === c.is_active) && matches(c),
    );
    if (!rows.length) return setHtml(listEl, emptyState('Không có khách phù hợp bộ lọc'));
    const p=pageSlice(rows,state.page);state.page=p.page;
    setHtml(
      listEl,
      html`<p class="mb-2 text-xs text-subtle">${rows.length} khách</p>
      <ul class="grid gap-3 md:grid-cols-2">
        ${p.rows.map(
          (c) => html`<li>
            <a href="#/khach-hang/${c.id}" class="card card-hover flex items-center gap-3">
              <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 font-semibold text-fg">
                ${c.name.trim().charAt(0).toUpperCase()}
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold text-fg">${c.name}</span>
                <span class="block truncate text-xs text-subtle">${[c.phone, c.address].filter(Boolean).join(' · ') || 'Chưa có SĐT, địa chỉ'}</span>
              </span>
              ${state.balances?debtTag(state.balances.get(c.id)??0):html`<span class="text-xs text-muted">${state.balanceFailed?'Chưa tải nợ':'Đang tải nợ…'}</span>`}
              ${c.is_active ? '' : html`<span class="badge-gray">Ngừng</span>`}
              <span class="text-faint" aria-hidden="true">›</span>
            </a>
          </li>`,
        )}
      </ul>${pageControls(p)}`,
    );
  }

  section.addEventListener('click', (e) => {
    const page=e.target.closest('[data-page]');if(page&&!page.disabled){state.page+=Number(page.dataset.page);draw();listEl.scrollIntoView({block:'start'});return;}
    if (e.target.closest('[data-add]')) openCreateCustomer((id) => (location.hash = `#/khach-hang/${id}`));
  });
  $('[data-search]', section).addEventListener('input', (e) => {
    state.query = e.target.value;state.page=1;
    scheduleDraw();
  });
  $('[data-status]', section).addEventListener('change', (e) => {
    state.status = e.target.value;state.page=1;
    scheduleDraw();
  });
  load();
}
