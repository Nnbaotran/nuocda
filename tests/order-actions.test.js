import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('order detail has four compact actions in requested order; active delete still cancels',async()=>{
 const source=await readFile(new URL('../src/modules/orders/detail-view.js',import.meta.url),'utf8');
 const block=source.match(/<div class="mt-3 grid grid-cols-4[^"]*" data-order-actions>([\s\S]*?)<\/div>/)?.[1];
 assert.ok(block);
 assert.deepEqual([...block.matchAll(/<(?:a|button)\b[^>]*>([^<]+)<\/(?:a|button)>/g)].map(m=>m[1]),['Sao chép đơn','Sửa ngày lập','Sửa chi tiết','Xoá đơn']);
 assert.match(block,/data-edit-day>Sửa ngày lập/);
 assert.match(block,/data-edit>Sửa chi tiết/);
 assert.match(block,/data-cancel>Xoá đơn/);
 assert.doesNotMatch(block,/data-delete/);
 assert.match(source,/data-delete>\$\{icon/);
});
