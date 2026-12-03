// Chọn tháng: ‹ Tháng 11/2026 › (không cho đi quá tháng hiện tại).
import { todayVN } from '../../lib/dates.js';
import { $, html, setHtml } from '../../lib/dom.js';
import { monthLabel, shiftMonth } from './logic.js';

export function currentMonth() {
  return todayVN().slice(0, 7);
}

export function mountMonthPicker(container, { value = currentMonth(), onChange }) {
  let ym = value;
  setHtml(container, html`<div class="flex items-center gap-2">
    <button type="button" class="btn-icon border border-fg/10" data-prev aria-label="Tháng trước">‹</button>
    <p class="min-w-36 flex-1 text-center text-lg font-semibold text-fg" data-month></p>
    <button type="button" class="btn-icon border border-fg/10 disabled:opacity-30" data-next aria-label="Tháng sau">›</button>
  </div>`);
  const label = $('[data-month]', container), prev = $('[data-prev]', container), next = $('[data-next]', container);
  function paint() { label.textContent = monthLabel(ym); next.disabled = ym >= currentMonth(); }
  function go(n) {
    const value = shiftMonth(ym, n);
    if (value > currentMonth()) return;
    ym = value; paint(); onChange?.(ym);
  }
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  paint();
  return { get: () => ym };
}
