// Cache only non-financial lists; clear on session changes.
const store = new Map();
export const LIST_TTL = 30_000;
export function cached(key, ttlMs, load) {
  const now = Date.now();
  for (const [k, e] of store) if (!e.pending && now - e.at >= e.ttl) store.delete(k);
  const hit = store.get(key);
  if (hit && (hit.pending || Date.now() - hit.at < ttlMs)) return hit.promise;
  const entry = { pending: true, at: 0, ttl: ttlMs, promise: null };
  entry.promise = Promise.resolve().then(load).then(value => {
    entry.pending = false;
    entry.at = Date.now();
    if (store.get(key) === entry && ttlMs<=0) store.delete(key);
    if (store.get(key) === entry) {
      const settled = [...store].filter(([, e]) => !e.pending);
      for (const [k] of settled.slice(0, Math.max(0, settled.length - 32))) store.delete(k);
    }
    return value;
  }, err => {
    if (store.get(key) === entry) store.delete(key);
    throw err;
  });
  store.set(key, entry);
  return entry.promise;
}
export function invalidate(...keys) { for (const k of keys) store.delete(k); }
export function invalidatePrefix(prefix){for(const key of store.keys())if(key.startsWith(prefix))store.delete(key);}
export function clearCache() { store.clear(); }

// Scope only supersedable, read-only requests. Never use for transaction writes or shared cache loaders.
export function latestRead(parent) {
  let active;
  const cancel = () => { active?.abort(); active = undefined; };
  parent?.addEventListener('abort', cancel, { once: true });
  return {
    begin() {
      cancel();
      active = new AbortController();
      if (parent?.aborted) active.abort();
      return active.signal;
    },
    cancel,
  };
}
