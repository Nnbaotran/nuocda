import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pageSlice} from '../src/lib/list-page.js';
test('debt list defaults to five and toggles ten without changing snapshot totals',async()=>{
 const s=await readFile(new URL('../src/modules/customers/debt-tab.js',import.meta.url),'utf8');
 assert.match(s,/page=1,pageSize=5/);assert.match(s,/pageSlice\(l.rows,page,pageSize\)/);
 assert.match(s,/pageSize=pageSize===5\?10:5;page=1;drawRows\(\)/);
 assert.ok(s.indexOf('Thống kê sản phẩm trong kỳ')<s.indexOf('data-ledger-list'));
 const rows=Array.from({length:13},(_,i)=>({balance:i}));
 for(const size of [5,10])assert.deepEqual(Array.from({length:Math.ceil(rows.length/size)},(_,i)=>pageSlice(rows,i+1,size).rows).flat(),rows);
});
test('payment occupies sixth reminder cell and fetches current balance only on demand',async()=>{
 const s=await readFile(new URL('../src/modules/customers/debt-tab.js',import.meta.url),'utf8');
 assert.doesNotMatch(s,/Công nợ hiện tại|data-balance|loadBalance\(/);
 assert.match(s,/data-age><\/div>\s*<button[^>]*data-pay>[^\n]*Khách thanh toán nợ/);
 assert.match(s,/await customerBalances\(customer.id\);if\(!panel.isConnected\)return;balance=current.get\(customer.id\)\?\?0;openPayment\(\)/);
 assert.match(s,/data-edit-opening/);assert.match(s,/downloadDebtReminderPDF\(customer,s\)/);
});
