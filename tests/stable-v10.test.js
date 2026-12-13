import test from 'node:test';
import assert from 'node:assert/strict';
import {createReminderRead} from '../src/lib/reminder-read.js';
import {mergeDelta,syncDelta,deltaPreview,clearDelta,invalidateDelta} from '../src/lib/delta-list.js';
import {matchPath} from '../src/lib/router.js';
import {routeTiming} from '../src/lib/route-timing.js';
test('V9 navigation reminders reuse a short-lived response; explicit refresh and expiry read again',async()=>{
 let clock=100,reads=0;const r=createReminderRead({now:()=>clock});const load=async()=>[++reads];
 assert.deepEqual(await r.read('a',load),[1]);assert.deepEqual(await r.read('a',load),[1]);
 assert.deepEqual(await r.read('a',load,{force:true}),[2]);clock+=15000;assert.deepEqual(await r.read('a',load),[3]);r.invalidate();assert.deepEqual(await r.read('a',load),[4]);
});
test('V9 reminder dedup and invalidation reject old response',async()=>{
 let release;const r=createReminderRead();const first=r.read('a',()=>new Promise(x=>release=x));assert.equal(first,r.read('a',()=>[],{force:true}));await Promise.resolve();r.invalidate();const second=r.read('b',()=>[2]);release([1]);assert.deepEqual(await first,[]);assert.deepEqual(await second,[2]);
});
test('V10 modified list cannot show obsolete preview and nested reminder arrays are isolated',async()=>{
 clearDelta();const owner=()=> 'o',v='a'.repeat(64);const r=await syncDelta('customers','o',owner,async()=>({ids:['1'],changed:[{row:{id:'1',name:'A',reminder_days:[3,9]},version:v}]}));
 r[0].reminder_days.push(31);invalidateDelta('customers');assert.equal(deltaPreview('customers','o'),null);
 const next=await syncDelta('customers','o',owner,async known=>{assert.equal(known['1'],v);return{ids:['1'],changed:[]};});assert.deepEqual(next[0].reminder_days,[3,9]);assert.equal(deltaPreview('customers','o')[0].name,'A');
});
test('V10 malformed encoded route fails safely',()=>{assert.equal(matchPath('/khach-hang/:id','/khach-hang/%ZZ'),null);assert.deepEqual(matchPath('/khach-hang/:id','/khach-hang/a%20b'),{id:'a b'});});
test('V9 timing replaces previous measure and accepts only known phases',()=>{let now=10,events=[];const c={now:()=>now,clearMeasures:k=>events.push(k),measure:(k,v)=>events.push([k,v])};const end=routeTiming('/khach-hang/:id',c);now=12;end('shell');end('private');assert.equal(events.length,2);assert.deepEqual(events[1],['nuocda:route:/khach-hang/:id:shell',{start:10,end:12}]);});
