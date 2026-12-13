import { db, throwFriendly } from '../../lib/supabase.js';
import { currentProfile } from '../auth/session.js';
import { invalidatePrefix } from '../../lib/cache.js';

// Share only concurrent requests for the same session/profile.
let pending;
let generation = 0;
export function invalidateDebtReminders() {
  generation++;
  pending = undefined;
  invalidatePrefix('balance:');
}
export function notifyDebtChanged() {
  invalidateDebtReminders();
  window.dispatchEvent(new Event('debt-reminders-change'));
}
export function listDueReminders() {
  const key = currentProfile()?.id;
  if (!key) return Promise.resolve([]);
  if (pending?.key === key) return pending.promise;
  const version = generation;
  const request = { key };
  request.promise = (async () => {
    const sb = await db();
    const { data, error } = await sb.rpc('due_debt_reminders');
    if (error) throwFriendly(error, 'Không tải được thông báo công nợ');
    if (version !== generation || currentProfile()?.id !== key) return [];
    return data ?? [];
  })().finally(() => { if (pending === request) pending = undefined; });
  pending = request;
  return request.promise;
}
