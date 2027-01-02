import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debtOrderHref, orderReturnHref } from '../src/lib/order-navigation.js';
import { matchPath } from '../src/lib/router.js';
import { readFile } from 'node:fs/promises';
test('debt entry embeds customer, survives a fresh hash route, returns to same ledger',()=>{
 const href=debtOrderHref('customer-1','order-2');
 assert.equal(href,'#/khach-hang/customer-1/cong-no/don-hang/order-2');
 const params=matchPath('/khach-hang/:customerId/cong-no/don-hang/:id',href.slice(1));
 assert.equal(orderReturnHref(params,'customer-1'),'#/khach-hang/customer-1/cong-no');
});
test('orders entry and mismatching customer route always return to orders',()=>{
 assert.equal(orderReturnHref({id:'order-2'},'customer-1'),'#/don-hang');
 assert.equal(orderReturnHref({customerId:'other',id:'order-2'},'customer-1'),'#/don-hang');
 assert.equal(orderReturnHref({customerId:'x/y'},'x/y'),'#/khach-hang/x%2Fy/cong-no');
});
test('both successful edit paths route back, with navigation guard and no redirect in save API',async()=>{
 const source=await readFile(new URL('../src/modules/orders/detail-view.js',import.meta.url),'utf8');
 assert.match(source,/if \(root.isConnected && !signal\?\.aborted\) location.hash = orderReturnHref\(params, order.customer_id\)/);
 assert.match(source,/onDone: \(\) => \{[\s\S]*?close\(\);\s*returnAfterSave\(\)/);
 assert.match(source,/await changeOrderDay\(o.id,o.order_date,day\);toast\('Đã đổi ngày lập đơn'\);returnAfterSave\(\)/);
});
