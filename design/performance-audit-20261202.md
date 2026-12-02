# Nuocda performance pass 1
Baseline cc1f92e1a4bb67587a0d5e65f12f353537b95e61. AutoTax Skill Pack read at f7bc0b85f40be531806ac999f62d099ae10ecf4d: clean-code, performance, memory, network, render, runtime profiler, storage, scheduler, regression, atomic. Adapt techniques only, not AutoTax business rules.
- Orders: render one responsive layout, not two; listener released on route exit.
- Reports: dispose chart before replacement/exit, rAF coalesce pointer/resize, skip same index/width, no spread of full values.
- Read freshness: generation guard for orders, expenses, payroll, ledger, attendance, reports; no cached money balances. Single customer debt query.
- Cache: in-flight coalescing, rejection identity, clear on session, invalidate after writes. Reminder badge checks ordinary navigation at most once per 30s after success, immediate refresh on mutation/visibility/notification pages; list remains live.
- Reuse date formatters. Range no-op suppression. Restrict SW cleanup to app-owned cache.
- No schema change, no transaction change, no new dependency, no AutoTax repo edits. Real browser heap/INP/FPS, offline update, end-to-end transaction regressions NOT_RUN. No production release until review.
