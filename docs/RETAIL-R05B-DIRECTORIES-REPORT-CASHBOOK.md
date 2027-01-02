# Hãng đá Lệ Xuân — R05B candidate, 2027-01-02

Status: QA PASS with synthetic data; WAIT Owner deployment approval and real-device/real-account acceptance.

## Scope
- Customer directory: real customer counts, active status, debt/credits and sales; search, filters, paging, responsive list/card views.
- Employee directory: real attendance/payroll/advance summaries, search, paging; collapsible employee navigation with four existing workflows (Danh sách, Chấm công, Bảng lương, Ứng lương).
- Reports: period presets and existing report/API, revenue/expenses/profit/debt KPI, fixed revenue chart, expense breakdown, customer debt and top product panels. Payroll toggle retains current semantics.
- Cashbook: period summaries, receipt/payment/transfer tabs, page-local search and account filter (50 server rows/page, explicitly labeled), side drawer and mobile modal. Financial totals are period totals, not filtered-page totals.
- Remove Chi phí from primary navigation. Preserve expense records, edit and recurring workflows via Sổ quỹ. New Phiếu chi uses existing expense category list; choose Khác to enter custom content. Business expenses use existing expense insertion and cash allocation exactly once, with failure disclosure; ordinary other payment uses existing cashbook movement only. No data deletion, schema/RPC migration, or change to financial calculation backend.
- Shared source for / and /v2, responsive desktop/mobile and standalone PWA.

## Baseline
Production source 0fdd73939d6079afb996b9b95b0eccf7d734f942
Production deployment 30de3cef-4db1-47cf-bad9-5e549e5f7daa
Corresponding local baseline 9d12bf9f3e553b6869f65d207fea0b7da00fbff6
Baseline tree 06d3badca253cb7144c784b0385f9aa21d201ac7

## QA
- Node tests: 142/142 PASS, zero failed/skipped.
- Fixture build: PASS (all 75 modules bundled).
- Chromium synthetic-data browser suite: 62/62 PASS across / and /v2, 320–1920 px; all four directory routes, reporting, cashbook voucher/category/duplicate-write regression, dashboard, order navigation, simulated standalone mobile PWA, and actual local service worker offline shell for both entry paths.
- No production requests or customer data used in tests. Genuine handset installation/owner account and production acceptance: NOT_RUN.
- No merge, deployment, paid service, or production database change.
