# V9 / V10 scoped release
Baseline V8 9736e801b4ddd0484d5bc18a8f2dd9686dd77d78, 91/91 tests, Cloudflare deployment de1a43ec-1c28-476f-89d2-03b88c681f68.
- PostgreSQL pg_stat_statements observed: report_overview 102 calls mean 25.69ms max 97.73ms; due_debt_reminders 580 calls mean 9.51ms max 164.08ms. These are database execution times, not mobile latency.
- Home week: only seven-day revenue, index-friendly timestamp predicates and one grouped scan, no unnecessary full report. Today report remains canonical.
- Reminder navigation cache 15s RAM only, max 1000 results, explicit refresh and mutation invalidation, force on actual reminder page. Not used for financial writes.
- Cache zero-TTL resolved entries removed immediately; list preview invalidated after edit, reminder arrays isolated from cached rows.
- Session epoch checks reject obsolete verification/login responses, logout clears UI immediately, watcher not duplicated. Malformed URI falls back to home.
- Browser Performance measures: DevTools console `performance.getEntriesByType('measure').filter(x=>x.name.startsWith('nuocda:route:')).map(x=>({name:x.name,ms:x.duration}))`. Route pattern only; last shell/render measure per route, no telemetry. Render return is not necessarily full data completion. Use Network timing and screenshots for actual content readiness. No background polling added.
- Rollback: use Cloudflare prior successful deployment above; SQL migration is additive and V8 never invokes it. Revert commit normally (no force push). No production data restore.
- Remaining: full mobile CPU/RAM and latency benchmark, independent database restore, full dependency lockfile (registry unavailable in local runtime), comprehensive dynamic dead-code audit. No claim of zero lag or full source freeze. No paid service.

- Read-only QA: eight overlapping 7-day windows match report_overview series exactly; authenticated owner and non-owner checks PASS. One EXPLAIN ANALYZE comparison: 10.241 ms / 1922 shared hits vs 2.620 ms / 547 shared hits; JSON text 850 vs 293 bytes. Single comparison, not a browser benchmark or statistical guarantee. Initial migration candidate failed on reserved alias day; corrected to sale_day before deployment.
