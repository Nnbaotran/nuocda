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
