import test from 'node:test';
import assert from 'node:assert/strict';
import { cached, invalidate, clearCache } from '../src/lib/cache.js';
test('pending reads deduplicate even if TTL elapsed', async () => {
  clearCache(); let calls = 0, release;
  const a = cached('a', 0, () => { calls++; return new Promise(r => { release = r; }); });
  const b = cached('a', 0, () => { calls++; });
  assert.equal(a,b); await Promise.resolve(); release(42); assert.equal(await b,42); assert.equal(calls,1);
});
test('old rejection cannot erase newer entry after invalidation', async () => {
  clearCache(); let reject;
  const a = cached('a', 30000, () => new Promise((_,r) => { reject = r; }));
  await Promise.resolve(); invalidate('a');
  const b = cached('a',30000,()=>7); reject(new Error('old')); await assert.rejects(a);
  assert.equal(await b,7); assert.equal(await cached('a',30000,()=>9),7);
});
test('session clear drops cached list', async () => {
  clearCache(); await cached('a',30000,()=>1); clearCache(); assert.equal(await cached('a',30000,()=>2),2);
});
