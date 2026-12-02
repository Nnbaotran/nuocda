import { html, setHtml } from '../../lib/dom.js';
import { mountReminderSummary } from '../customers/reminder-view.js';
import { icon } from '../../lib/ui.js';

export function renderHome(root, { routes }) {
  const shortcuts = routes.filter((r) => r.path !== '/' && r.path !== '/thong-bao' && !r.primary);
  setHtml(
    root,
    html`<section class="home-dashboard">
      <div data-reminders></div>
      <a href="#/ban-hang" class="btn-success home-sale">${icon('cart', 'home-sale-icon')} BÁN HÀNG</a>
      <div class="home-shortcuts">
        ${shortcuts.map(
          (r) => html`<a href="#${r.path}" class="card card-hover home-shortcut">
            <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/8 text-accent-ink">${icon(r.icon)}</span>
            <span class="min-w-0 font-semibold leading-tight text-fg">${r.label}</span>
          </a>`,
        )}
      </div>
    </section>`,
  );
  void mountReminderSummary(root.querySelector('[data-reminders]'));
}
