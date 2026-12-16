import test from 'node:test';
import assert from 'node:assert/strict';
import { cached, invalidate, clearCache, latestRead } from '../src/lib/cache.js';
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
test('settled cache bounded to 32 keys without dropping pending reads', async()=>{
 clearCache();let release;const pending=cached('pending',30000,()=>new Promise(r=>release=r));await Promise.resolve();
 for(let i=0;i<40;i++)await cached('key-'+i,30000,()=>i);
 assert.equal(cached('pending',30000,()=>-1),pending);release(99);assert.equal(await pending,99);
 assert.equal(await cached('key-39',30000,()=>-1),39);assert.equal(await cached('key-0',30000,()=>100),100);
});

test('latest read cancels obsolete request and route teardown', () => {
 const route=new AbortController(),reads=latestRead(route.signal);
 const first=reads.begin(),second=reads.begin();
 assert.equal(first.aborted,true);assert.equal(second.aborted,false);
 route.abort();assert.equal(second.aborted,true);assert.equal(reads.begin().aborted,true);
});
test('latest read scopes are isolated; explicit cancel does not block future reads',()=>{
 const a=latestRead(),b=latestRead(),x=a.begin(),y=b.begin();
 a.cancel();assert.equal(x.aborted,true);assert.equal(y.aborted,false);assert.equal(a.begin().aborted,false);
});
