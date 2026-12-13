# V8 Instant Load
- Products and customers: authoritative server ID list and SHA-256 fingerprints of projected rows; only changed rows returned, removed IDs dropped. No new DB table/trigger; server scans current rows, not a WAL-based feed. Memory-only snapshots, 5 min, max 1000 rows / 262144 JSON characters per list. Every read revalidates. No stored financial snapshot on disk. V7 IndexedDB catalog labels retained.
- Preview only product/customer names (and product units), maximum 40, shown as stale and non-interactive until server returns. Logout clears caches; old pending reads rejected after clear/invalidation.
- Attendance 3 requests to 1; payroll 4 to 1; order detail 3 to 1. Same canonical calculations and read fields; invoker RLS. No change to financial writers, PDF 80mm, drafts, auth policy, billing.
- Full transactional delta sync, measured cold/warm latency, real mobile RAM and IndexedDB behavior remain unverified. No new service or dependency.
