import test from 'node:test';
import assert from 'node:assert/strict';
import {pageSlice} from '../src/lib/list-page.js';
import {buildLedger} from '../src/modules/orders/logic.js';
test('debt pagination is 10 rows, running balances retain preceding pages',()=>{
 const l=buildLedger(100,Array.from({length:23},(_,i)=>({id:String(i),kind:i===11?'payment':'order',increase:i===11?0:10,decrease:i===11?5:0})));
 const a=pageSlice(l.rows,1,10),b=pageSlice(l.rows,2,10),c=pageSlice(l.rows,3,10);
 assert.equal(a.rows.length,10);assert.equal(b.rows.length,10);assert.equal(c.rows.length,3);
 assert.equal(b.rows[0].balance,210);assert.equal(l.closing,315);assert.deepEqual([...a.rows,...b.rows,...c.rows],l.rows);
});
test('retired operations route and live modules are gone',async()=>{
 const {readFile,access}=await import('node:fs/promises');
 assert.doesNotMatch(await readFile(new URL('../src/routes.js',import.meta.url),'utf8'),/modules\/operations|\/san-xuat/);
 for(const p of ['api','logic','view'])await assert.rejects(access(new URL('../src/modules/operations/'+p+'.js',import.meta.url)));
});
