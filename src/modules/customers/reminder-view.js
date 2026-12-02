import { html, setHtml } from '../../lib/dom.js';
import { formatVND } from '../../lib/format.js';
import { icon, loadingState, errorState } from '../../lib/ui.js';
import { listDueReminders } from './reminders.js';

const versions = new WeakMap();
async function mount(root, summary) {
  const version = (versions.get(root) ?? 0) + 1;
  versions.set(root, version);
  setHtml(root, loadingState(1));
  try {
    const rows = await listDueReminders();
    if (!root.isConnected || versions.get(root) !== version) return;
    const visible = summary ? rows.slice(0, 3) : rows;
    setHtml(root, html`<section class="card space-y-3">
      <div class="flex items-center gap-3">
        <span class="grid size-11 place-items-center rounded-2xl bg-accent/10 text-accent-ink">${icon('bell')}</span>
        <div class="min-w-0 flex-1"><h2 class="font-bold text-fg">Nhắc công nợ hôm nay</h2><p class="text-sm text-muted">${rows.length} khách đến lịch nhắc</p></div>
        ${summary ? html`<a class="btn-secondary" href="#/thong-bao">Xem tất cả</a>` : html`<button class="btn-icon" data-refresh aria-label="Làm mới">${icon('refresh')}</button>`}
      </div>
      ${rows.length ? html`<ul class="divide-y divide-fg/10">${visible.map(row => html`<li><a class="flex min-h-14 items-center gap-3 py-3" href="#/khach-hang/${row.customer_id}/cong-no"><span class="min-w-0 flex-1"><strong class="block text-fg">${row.name}</strong><span class="text-xs text-muted">Đến lịch nhắc · Xem công nợ</span></span><strong class="shrink-0 text-warn tabular-nums">${formatVND(row.balance)}</strong></a></li>`)}</ul>` : html`<p class="rounded-2xl bg-good/5 p-3 text-sm text-good">Không có khách còn nợ đến lịch nhắc hôm nay.</p>`}
    </section>`);
    root.querySelector('[data-refresh]')?.addEventListener('click', () => mount(root, summary));
  } catch (err) {
    if (root.isConnected && versions.get(root) === version) setHtml(root, errorState(err.message, () => mount(root, summary)));
  }
}
function bind(root, summary) {
  root.dataset.reminderRefresh = '';
  root.addEventListener('reminder-refresh', () => mount(root, summary));
  return mount(root, summary);
}
export function mountReminderSummary(root) { return bind(root, true); }
export function renderReminderPage(root) { return bind(root, false); }
