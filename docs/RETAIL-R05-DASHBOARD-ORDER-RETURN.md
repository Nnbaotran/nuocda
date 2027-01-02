# Retail R05 — Tổng quan và quay lại đúng nơi sửa đơn

Base production: 1b96d45e99b4e73c1a2e6620da4614734766a98f, Cloudflare Pages deployment 52f99fe3-8ccf-4b42-acb0-4e8de6196bd8. No database or migration changes. No actual records read or written during QA.

- Open from Công nợ: explicit hash route includes customer and order; successful detail/date edit navigates back to that customer's Công nợ, not the Orders list. Open from Đơn hàng (or recent orders): returns to Đơn hàng. Wrong customer ID falls back safely; save errors stay in editor. Header back is contextual. No new external redirect.
- Dashboard: four existing factual KPI measures, bounded 7-day/current/previous month chart, daily/weekday grouping, top ten products (revenue/quantity) and customers (revenue), debt notifications, true cashbook totals, existing attendance/payroll/recurring reminders, ten recent active orders. Blue Lệ Xuân branding retained. No unsupported returns, inventory or hourly metrics fabricated. Responsive: chart may scroll inside its container on narrow mobile. Both root and /v2 share the same source.
- QA: `npm test` 134/134; fixture-only build passed. `CHROMIUM_PATH=/tmp/chromium node docs/qa-dashboard-order-return.cjs` PASS 12 browser scenarios: 320/390/1280/1920 pixels and both entry points; period, chart, ranking, cashbook; debt→save after reload, orders→save, save failure stays, debt→edit day. All HTTP calls mocked, non-local network blocked.
- Release requires Owner approval; hold live deployment until approved.
