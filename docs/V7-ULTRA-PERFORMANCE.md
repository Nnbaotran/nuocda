# V7 — Ultra Performance (scope 1)
- Customer profile / POS: one security-invoker read RPC instead of three parallel requests, same authoritative fields and pricing logic. Copy order loads concurrently.
- Route module warm on user intent (pointer/focus), memoized import; no data prefetch, no route keep-alive, no draft. Save-data/2G skips warming.
- Deduplicate only in-flight debt balance requests. Mutation and session changes invalidate them. No stale settled balances.
- IndexedDB holds at most 300 product name/unit labels for 24 hours, owner-bound, after verified profile, no prices/notes/customer/employee/financial data. Preview read-only; fresh product data required for editing. Session change clears preview; no offline writes.
- Remove route/tab fades, duplicate reduced-motion rules, extra blur and shadow. Static service worker prioritizes current generation, old assets fallback on missing/failed fetch. No API caching.
- This is scoped optimization, not proof of <0.5s or lower RAM. Full repo dead code audit, pagination, native mobile benchmark and incremental sync of transactional data require separate evidence. No paid services.

- Customer and POS selection lists render at most 40 rows/page, search covers all loaded rows. Scanned all 67 JS files plus entry HTML for selected legacy tokens; removed unused btn-warning, badge-violet, fade-in, duplicate reduced-motion rules and animated skeleton. Simplified card shadow. Not a complete semantic dead-code proof.

- Dashboard: 8 requests (excluding debt reminder) reduced to 4. Report today/week remain independent; work tasks and schedule grouped into two invoker RPCs. Canonical financial functions unchanged. Shared pagination renderer avoids duplicate HTML.
