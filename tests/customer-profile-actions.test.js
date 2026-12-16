import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('customer actions are next to bell, cleared on route changes, toggle outside tablist',async()=>{
 const shell=await readFile(new URL('../src/modules/layout/shell.js',import.meta.url),'utf8');
 const detail=await readFile(new URL('../src/modules/customers/detail-view.js',import.meta.url),'utf8');
 assert.match(shell,/data-profile-actions>[\s\S]*?data-profile-edit[\s\S]*?data-profile-delete[\s\S]*?<\/div>\s*<a href="#\/thong-bao"/);
 assert.match(shell,/profileEdit.onclick = hasProfileActions \? meta.edit : null/);
 assert.match(shell,/profileDelete.onclick = hasProfileActions \? meta.remove : null/);
 assert.match(shell,/setHeader\(route.label, null\)/);
 assert.match(detail,/edit: editProfile, remove: deleteProfile/);
 assert.match(detail,/role="tablist"[\s\S]*?<\/div>\s*<button[^>]*data-toggle>/);
 assert.doesNotMatch(detail,/data-edit>.*Sửa|data-delete aria-label/);
 assert.match(detail,/await deleteCustomer\(c.id\)/);
 assert.match(detail,/await updateCustomer\(c.id, \{ is_active: !stop \}\)/);
});

test('customer status lives once in header after title, without reminder text',async()=>{
 const shell=await readFile(new URL('../src/modules/layout/shell.js',import.meta.url),'utf8');
 const detail=await readFile(new URL('../src/modules/customers/detail-view.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(shell,/<h1[^>]*data-page-title[^>]*>[\s\S]*?<\/h1>\s*<div class="header-customer-meta hidden" data-header-meta>/);
 assert.match(shell,/if \(meta\) setHtml\(metaEl, html`<span[^>]*>[\s\S]*?Đang giao dịch[\s\S]*?<\/span>`\);/);
 assert.doesNotMatch(shell,/header-reminder|meta\.reminder|Nhắc:/);
 assert.doesNotMatch(css,/\.header-reminder/);
 assert.doesNotMatch(detail,/Nhắc:|Đang giao dịch/);
 assert.doesNotMatch(css,/\.app-header\.has-profile-actions \.header-customer-meta\s*\{\s*display:none/);
});

test('debt reminder heading reflects selected as-of date and preserves FIFO calculation without explanatory line',async()=>{
 const debt=await readFile(new URL('../src/modules/customers/debt-tab.js',import.meta.url),'utf8');
 assert.match(debt,/Nhắc nợ vào ngày <span data-age-date>/);
 assert.match(debt,/data-age-date.*textContent=formatDateStr\(asOf\)/);
 assert.doesNotMatch(debt,/Tuổi nợ đến/);
 assert.doesNotMatch(debt,/Ước tính theo quy ước trả nợ cũ trước/);
 assert.match(debt,/ageDebt\(full.entries,asOf\)/);
});
