import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('customer profile back is directly before title, scoped to both profile routes, and old body link removed',async()=>{
 const shell=await readFile(new URL('../src/modules/layout/shell.js',import.meta.url),'utf8');
 const detail=await readFile(new URL('../src/modules/customers/detail-view.js',import.meta.url),'utf8');
 assert.match(shell,/<a href="#\/khach-hang"[^>]*data-header-back[^>]*>[\s\S]*?<\/a>\s*<h1 class="app-page-title/);
 assert.match(shell,/route.path === '\/khach-hang\/:id' \|\| route.path === '\/khach-hang\/:id\/:tab'/);
 assert.match(shell,/backEl.hidden = !customerProfile/);
 assert.match(shell,/logoEl.classList.toggle\('hidden', customerProfile\)/);
 assert.doesNotMatch(detail,/‹ Danh sách khách/);
});
