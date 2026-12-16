import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('edit order modal keeps 44px keypad targets and clips rounded footer, without changing standalone POS',async()=>{
 const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8'),detail=await readFile(new URL('../src/modules/orders/detail-view.js',import.meta.url),'utf8');
 assert.match(detail,/classList.add\('pos-editor-panel'\)/);
 assert.match(css,/\.modal-panel\.pos-editor-panel \{ overflow:hidden; border-radius:1.25rem; \}/);
 assert.match(css,/\.pos-edit-partial \.pos-key \{ min-height:2.75rem/);
 assert.match(css,/\.pos-editor-panel > \.overflow-y-auto \{ max-height:none/);
 assert.match(css,/\.pos-editor-footer \{ flex:0 0 auto/);
 assert.match(css,/\.pos-confirm-line \{ padding:.375rem 0/);
 assert.match(css,/\.pos-confirm-money \{ font-size:.9375rem/);
 assert.doesNotMatch(css,/\.pos-edit-confirm/);
});