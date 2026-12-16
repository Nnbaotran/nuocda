import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('embedded customer POS uses compact tiles while standalone POS sizing and product controls remain',async()=>{
 const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8');
 const pos=await readFile(new URL('../src/modules/orders/pos.js',import.meta.url),'utf8');
 const detail=await readFile(new URL('../src/modules/customers/detail-view.js',import.meta.url),'utf8');
 assert.match(css,/\.customer-profile \.pos-product-grid \.pos-tile\s*\{\s*min-height:6rem;/);
 assert.match(css,/\.customer-profile \.pos-product-grid \.pos-tile\s*\{\s*min-height:clamp\(6\.5rem, calc\(\(100dvh - var\(--app-page-top\) - 19rem\) \/ 2\), 8\.5rem\);/);
 assert.match(css,/\.pos-product-grid \.pos-tile \{ min-height:clamp\(7rem, calc\(\(100dvh - var\(--app-page-top\) - 10rem\) \/ 2\), 19rem\); \}/);
 assert.match(detail,/class="customer-profile space-y-2"/);
 assert.match(pos,/data-badge=/);assert.match(pos,/data-price=/);assert.match(pos,/data-pay="full"/);
 assert.match(pos,/data-pay="debt"/);assert.match(pos,/data-pay="partial"/);
});
