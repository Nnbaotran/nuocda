import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardStats, dashboardWeek, dashboardAttendance, dashboardPayroll } from '../src/modules/home/logic.js';
test('dashboard counts actual receipts, payroll expenses and positive debts without netting customer credits',()=>{
  assert.deepEqual(dashboardStats({summary:{revenue:'1000',collected:800,expenses:200,payroll:300,order_count:2},by_customer:[{debt:900},{debt:-400}]}),{revenue:1000,collected:800,expenses:500,receivable:900,orderCount:2});
});
test('dashboard rejects missing or invalid report amounts',()=>{
  assert.throws(()=>dashboardStats({summary:{revenue:null},by_customer:[]}));
});
test('7-day series crosses month/year, includes missing and zero days, scales bars',()=>{
  const rows=dashboardWeek({granularity:'day',series:[{key:'2026-12-31',revenue:500},{key:'2027-01-01',revenue:1000}]},'2027-01-02');
  assert.equal(rows.length,7);assert.equal(rows[0].key,'2026-12-27');assert.equal(rows[4].height,50);assert.equal(rows[5].height,100);assert.equal(rows[6].height,0);
  assert.equal(dashboardWeek({granularity:'day',series:[]},'2027-01-02').every(r=>r.height===0),true);
});
test('attendance excludes inactive staff, explicitly marked absences and already locked days',()=>{
  const employees=['a','b','c','d','e'].map(id=>({id,is_active:id!=='e'}));
  assert.deepEqual(dashboardAttendance(employees,[{employee_id:'a',work_date:'2026-12-12',units:0},{employee_id:'b',work_date:'2026-12-11',units:1}],[{employee_id:'c',period_end:'2026-12-12'}],'2026-12-12'),{active:4,missing:2});
});
test('payroll reminder counts eligible open periods only',()=>{
  assert.equal(dashboardPayroll([{can_close:true},{can_close:false},{can_close:true}]),2);
});
