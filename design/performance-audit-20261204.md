# Smooth Engine v2 — 2026-12-04

Scope: Nước Đá Lệ Xuân frontend only; no AutoTax repository writes, no SQL changes.
Baseline: 6696f54e9485e20cc1cd9a1dfb51143256609211, tree 3b332d0eb8d9bc1326df8e7dcea26458f05c5c6d.
AI Memory snapshot: fef9ed316bb3f079d53ed266f697973dfa39a59d. Read README, roadmap, upstream lock and nine custom SKILL.md (clean-code, performance, render, memory, scheduler, network, storage, runtime profiler, regression). Applicable techniques only; no installation or new runtime engine.
Inventory: 54 src files (293865 source bytes), index.html, SW/build/manifest/headers, 12 existing tests enumerated. Reviewed runtime paths and targeted imports/listeners; historical migration/rollback scripts and images not modified or exhaustively reviewed.

First commit 7c3c4c3b03d7b992aee651d35642df7a3840e025:
- Lazy recovery module, POS and debt tab. Fresh immediately preceding price/profile snapshot only; normal POS re-entry still reads authoritative data. Removed sales-tab pass-through.
- Month picker mounts once; reports retain summary when switching panel; price edits update one row; payroll eligibility set; common date filter CSS.
- Connector-executed source-based checks: 20/20 including 200 month changes with one mount, 100 price rows with one parse per edit, hidden POS products excluded, fresh snapshot reuse, normal POS reads, detached POS guard, lazy imports, CSS and payroll structural checks. These are mocks/static, not browser metrics.
- Cloudflare branch preview success: https://09df9775.nuocda.pages.dev.

Second commit: remove superseded unpaged orders reader (internal app consumers use listOrdersPage; reviewed order/detail/POS/customer debt/list/report/expense paths and order tests); share filters with range recovery, retain exact 10/20/30 query contract. Add persistent UI regression tests.

No data/cache deletion, dependency changes, Auth/session contract changes, payroll writes or migration changes. DNS to github.com failed from isolated container, so local checkout/full npm suite and real browser profiling NOT_RUN. No claim of heap/CPU/FPS reduction. Production main not changed in this task. Rollback: keep baseline main; discard candidate branch. Before release: verify actual Chrome, mobile/PWA layout, reset flow, POS prices, payroll selection and report panel/CSV; compare heap, long tasks and CPU on same fixtures.

Second commit source-based page query mocks: 4/4 PASS (10/20/30 and out-of-range count recovery).
