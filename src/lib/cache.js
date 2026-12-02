// Cache only non-financial lists; clear on session changes.
const store = new Map();
export const LIST_TTL = 30_000;
export function cached(key, ttlMs, load) {
  const hit = store.get(key);
  if (hit && (hit.pending || Date.now() - hit.at < ttlMs)) return hit.promise;
  const entry = { pending: true, at: 0, promise: null };
  entry.promise = Promise.resolve().then(load).then(value => {
    entry.pending = false;
    entry.at = Date.now();
    return value;
  }, err => {
    if (store.get(key) === entry) store.delete(key);
    throw err;
  });
  store.set(key, entry);
  return entry.promise;
}
export function invalidate(...keys) { for (const k of keys) store.delete(k); }
export function clearCache() { store.clear(); }
