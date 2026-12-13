import test from 'node:test';
import assert from 'node:assert/strict';
import {createHomeTaskCache,TASK_TTL} from '../src/lib/home-task-cache.js';
import {createReminderRead} from '../src/lib/reminder-read.js';
test('ECO attendance and debt do not reread on navigation or time expiry, only invalidation/day/manual',async()=>{
 let now=100,reads=0;const c=createHomeTaskCache({now:()=>now}),debt=createReminderRead({ttl:Infinity,now:()=>now}),load=async()=>++reads;
 assert.equal(await c.read('attendance','o','d',load),1);
 assert.deepEqual(await debt.read('o:d',async()=>[await load()]),[2]);
 now+=TASK_TTL*4;
 assert.equal(await c.read('attendance','o','d',load),1);assert.deepEqual(await debt.read('o:d',async()=>[await load()]),[2]);
 c.invalidate('attendance');debt.invalidate();assert.equal(await c.read('attendance','o','d',load),3);assert.deepEqual(await debt.read('o:d',async()=>[await load()]),[4]);
 assert.equal(await c.read('attendance','o','d2',load),5);assert.equal(await c.read('attendance','o','d2',load,{force:true}),6);
});
test('ECO payroll and schedule expire at exactly 30 minutes and independently',async()=>{
 let now=0,n=0;const c=createHomeTaskCache({now:()=>now}),load=async()=>++n;
 assert.equal(await c.read('payroll','o','d',load),1);assert.equal(await c.read('schedule','o','d',load),2);
 now=TASK_TTL-1;assert.equal(await c.read('payroll','o','d',load),1);assert.equal(await c.read('schedule','o','d',load),2);
 now++;assert.equal(await c.read('payroll','o','d',load),3);assert.equal(await c.read('schedule','o','d',load),4);
 c.invalidate('schedule');assert.equal(await c.read('payroll','o','d',load),3);assert.equal(await c.read('schedule','o','d',load),5);
});
test('ECO session and invalidation block late responses; pending reads coalesce',async()=>{
 const c=createHomeTaskCache();let release,n=0;const load=()=>{n++;return new Promise(r=>release=r)};
 const a=c.read('attendance','o','d',load),b=c.read('attendance','o','d',load);await Promise.resolve();assert.equal(n,1);
 c.clear();release(1);await Promise.all([assert.rejects(a),assert.rejects(b)]);
 assert.equal(await c.read('attendance','other','d',async()=>2),2);
});
test('ECO schedule tracks actual expiry after remount, not mount time',async()=>{let now=100;const c=createHomeTaskCache({now:()=>now});await c.read('payroll','o','d',async()=>1);now+=10000;await c.read('schedule','o','d',async()=>2);assert.equal(c.nextDelay('o','d'),TASK_TTL-10000);now+=TASK_TTL-10000;await c.read('payroll','o','d',async()=>3);assert.equal(c.nextDelay('o','d'),10000);});
