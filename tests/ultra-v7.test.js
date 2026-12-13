import test from 'node:test';
import assert from 'node:assert/strict';
import {cached,clearCache,invalidatePrefix} from '../src/lib/cache.js';
import {catalogLabels,readCatalogPreview,writeCatalogPreview,clearCatalogPreview} from '../src/lib/catalog-preview.js';
import {pageSlice} from '../src/lib/list-page.js';
import {lazy} from '../src/lib/lazy-route.js';
test('V7 preload shares a single module load and does not render abandoned route',async()=>{
 let loads=0,renders=0;const route=lazy(async()=>{loads++;return {view:()=>++renders}},'view');
 const pre=route.preload();await route({}, {signal:{aborted:true}});await pre;
 assert.equal(loads,1);assert.equal(renders,0);await route({},{});assert.equal(renders,1);
});
test('V7 failed module preload can retry',async()=>{let n=0;const route=lazy(async()=>{if(++n===1)throw Error('offline');return{view:()=>42}},'view');await assert.rejects(route.preload());assert.equal(await route({},{}),42);});
test('V7 financial pending reads deduplicate but are never retained as fresh',async()=>{
 clearCache();let n=0;const get=()=>cached('balance:*',0,()=>++n);
 assert.equal(get(),get());assert.equal(await get(),1);assert.equal(await get(),2);
});
test('V7 prefix invalidation preserves unrelated cache and rejects reuse of old pending entries',async()=>{
 clearCache();let release;const old=cached('balance:*',0,()=>new Promise(r=>release=r));await Promise.resolve();
 await cached('products',30000,()=>3);invalidatePrefix('balance:');assert.equal(await cached('balance:*',0,()=>7),7);release(5);assert.equal(await old,5);assert.equal(await cached('products',30000,()=>9),3);
});
test('V7 catalog preview excludes prices, private notes, customer and employee data and bounds rows',()=>{
 const rows=Array.from({length:400},()=>({name:'Đá cây',unit:'cây',price:5000,note:'secret',customer_id:'x'}));
 assert.equal(catalogLabels(rows).length,300);assert.deepEqual(catalogLabels(rows)[0],{name:'Đá cây',unit:'cây'});
});
test('V7 unavailable IndexedDB is harmless',async()=>{if(!globalThis.indexedDB){assert.equal(await readCatalogPreview('owner'),null);await writeCatalogPreview('owner',[]);await clearCatalogPreview();}});
test('V7 list renders at most 40 rows and covers every filtered result',()=>{const all=Array.from({length:101},(_,i)=>i);assert.equal(pageSlice(all,1).rows.length,40);assert.deepEqual([1,2,3].flatMap(p=>pageSlice(all,p).rows),all);assert.equal(pageSlice(all,999).page,3);assert.equal(pageSlice([],2).page,1);});
