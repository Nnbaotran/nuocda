# Dashboard reminder ECO
Owner directive: 30-minute cadence except debt and attendance event-only. RAM-only per account/day, no persistence or migration.
- Debt: first read; reuse until sales/payment/debt/reminder-setting change, date/session change or manual refresh. Header and page share the reader; navigation/focus no forced read.
- Attendance: first read then after successful attendance write/delete, roster or salary lock/correction/void change; date/session/manual reset. Only summarized count/names cached.
- Payroll and schedule: 30-minute TTL; specific salary/config/recurring mutations invalidate affected summaries. Attendance alone invalidates only attendance. Dashboard timer schedules the nearest 30-minute cache expiry or VN midnight while visible (cancel on hidden/route exit); no background polling. Explicit refresh reads all five. Other devices may remain stale until manual refresh/day/new session (attendance/debt); no realtime subscription.
- Transaction views remain authoritative. No financial writer, RLS, PDF or schema changes. First read uses four reminder endpoints instead of three because payroll and attendance lifetimes differ.
