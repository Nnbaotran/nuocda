import { db, throwFriendly } from '../../lib/supabase.js';

// Share only concurrent requests, never retain a stale balance after payment.
let pending;
export function listDueReminders() {
  if (!pending) pending = (async () => {
    const sb = await db();
    const { data, error } = await sb.rpc('due_debt_reminders');
    if (error) throwFriendly(error, 'Không tải được thông báo công nợ');
    return data ?? [];
  })().finally(() => { pending = undefined; });
  return pending;
}
