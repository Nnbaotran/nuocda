import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ageDebt,copyOrderItems} from '../src/modules/orders/v3-logic.js';
test('FIFO consumes oldest debts and preserves total',()=>{const a=ageDebt([{date:'2026-10-01',increase:100,decrease:0},{date:'2026-12-05',increase:200,decrease:0},{date:'2026-12-10',increase:0,decrease:150}],'2026-12-12');assert.deepEqual(a.buckets,[150,0,0,0,0]);assert.equal(a.total,150);});
test('FIFO prepayment and future entries',()=>{const a=ageDebt([{date:'2026-11-01',increase:0,decrease:150},{date:'2026-12-01',increase:100,decrease:0},{date:'2026-12-13',increase:999,decrease:0}],'2026-12-12');assert.equal(a.total,0);assert.equal(a.credit,50);});
test('age boundary buckets',()=>{const a=ageDebt(['2026-12-05','2026-12-04','2026-11-26','2026-11-11','2026-10-12'].map(date=>({date,increase:1,decrease:0})),'2026-12-12');assert.deepEqual(a.buckets,[1,1,1,1,1]);});
test('copy reprices without payment and rejects unavailable products',()=>{const i=[{product_id:'a',quantity:2,unit_price:9}],r=[{product_id:'a',is_active:true,price:12}];assert.deepEqual(copyOrderItems(i,r),[{product_id:'a',quantity:2,unit_price:12}]);assert.throws(()=>copyOrderItems(i,[]));});
test('undated debt is not silently discarded',()=>{assert.throws(()=>ageDebt([{date:null,increase:1,decrease:0}],'2026-12-12'));});
test('retired draft feature has no frontend entry points',async()=>{const {readFile}=await import('node:fs/promises');for(const path of ['src/routes.js','src/modules/orders/pos.js','src/modules/orders/pos-view.js','src/modules/orders/list-view.js']){const source=await readFile(new URL('../'+path,import.meta.url),'utf8');assert.doesNotMatch(source,/don-nhap|onDraftSave|onDraftDiscard|hasDraft|order_draft_/);}});
