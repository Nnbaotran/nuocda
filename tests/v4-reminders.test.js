import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dashboardAttendance,missingAttendanceEmployees} from '../src/modules/home/logic.js';
test('attendance reminder lists only active, unrecorded, unlocked employees',()=>{
 const people=[{id:'a',name:'A',is_active:true},{id:'b',name:'B',is_active:true},{id:'c',name:'C',is_active:true},{id:'d',name:'D',is_active:false},{id:'e',name:'E',is_active:true}];
 const attendance=[{employee_id:'a',work_date:'2026-12-12',units:0},{employee_id:'e',work_date:'2026-12-11',units:1}];
 const locks=[{employee_id:'b',period_end:'2026-12-12'}];
 assert.deepEqual(missingAttendanceEmployees(people,attendance,locks,'2026-12-12').map(x=>x.name),['C','E']);
 assert.deepEqual(dashboardAttendance(people,attendance,locks,'2026-12-12'),{active:4,missing:2});
});
