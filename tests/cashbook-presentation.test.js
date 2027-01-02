import assert from 'node:assert/strict';
import {test} from 'node:test';
import {voucherContent,cashbookPageRows} from '../src/modules/cashbook/logic.js';
test('voucher category uses existing business category; other requires own content',()=>{
 assert.equal(voucherContent({category:'electricity',note:'Tháng 1',business:true}),'Tháng 1');
 assert.equal(voucherContent({category:'electricity',note:'Tháng 1',business:false}),'Điện · Tháng 1');
 assert.equal(voucherContent({category:'other',custom:'Tiền thuê',note:'Tháng 1',business:true}),'Tiền thuê · Tháng 1');
 assert.throws(()=>voucherContent({category:'other',custom:'',business:true}));
 assert.throws(()=>voucherContent({category:'unknown',business:true}));
});
test('cashbook page filter keeps original row indices and excludes transfer legs from receipts/payments',()=>{
 let rows=[{kind:'manual_transfer_in',amount:10,account:'bank',label:'Chuyển'},{kind:'expense',amount:-20,account:'cash',label:'Chi phí · electricity'},{kind:'sale',amount:30,account:'cash',label:'Bán hàng'}];
 assert.deepEqual(cashbookPageRows(rows,{kind:'out'},s=>s.toLowerCase()).map(x=>x.i),[1]);
 assert.deepEqual(cashbookPageRows(rows,{kind:'in'},s=>s.toLowerCase()).map(x=>x.i),[2]);
 assert.deepEqual(cashbookPageRows(rows,{query:'Điện'},s=>s.toLowerCase()).map(x=>x.i),[1]);
 assert.deepEqual(cashbookPageRows(rows,{kind:'transfer'},s=>s.toLowerCase()).map(x=>x.i),[0]);
});
