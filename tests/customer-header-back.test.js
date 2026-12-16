import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('customer and order detail share one header back link with correct destination',async()=>{
 const shell=await readFile(new URL('../src/modules/layout/shell.js',import.meta.url),'utf8');
 const detail=await readFile(new URL('../src/modules/customers/detail-view.js',import.meta.url),'utf8');
 const order=await readFile(new URL('../src/modules/orders/detail-view.js',import.meta.url),'utf8');
 assert.match(shell,/<a href="#\/khach-hang"[^>]*data-header-back[^>]*>[\s\S]*?<\/a>\s*<div class="header-title-group[^"]*">\s*<h1 class="app-page-title/);
 assert.match(shell,/route.path === '\/khach-hang\/:id' \|\| route.path === '\/khach-hang\/:id\/:tab'/);
 assert.match(shell,/const orderDetail = route.path === '\/don-hang\/:id'/);
 assert.match(shell,/const hasBack = customerProfile \|\| orderDetail/);
 assert.match(shell,/backEl.setAttribute\('href', orderDetail \? '#\/don-hang' : '#\/khach-hang'\)/);
 assert.match(shell,/backEl.hidden = !hasBack/);
 assert.match(shell,/logoEl.classList.toggle\('hidden', hasBack\)/);
 assert.doesNotMatch(detail,/‹ Danh sách khách/);
 assert.doesNotMatch(order,/‹ Danh sách đơn/);
});
