import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('advance date and deletion are routed to owner RPC, locked effective dates protected',async()=>{
 const view=await readFile(new URL('../src/modules/payroll/payroll-view.js',import.meta.url),'utf8'),api=await readFile(new URL('../src/modules/payroll/api.js',import.meta.url),'utf8');
 assert.match(view,/type="date" name="paid_on"/);assert.match(view,/submitted\.paidOn!==paidOn/);assert.match(view,/recordAdvance\(employee,amount,id,paidOn\)/);assert.match(view,/locked\(a.employee_id,a.effective_date\)/);assert.match(view,/data-del-advance=/);assert.match(view,/await deleteAdvance\(a.id\)/);assert.match(api,/rpc\('record_salary_advance_on'/);assert.match(api,/rpc\('delete_salary_advance'/);
});
