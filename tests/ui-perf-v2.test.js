import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountMonthPicker } from '../src/modules/payroll/month-picker.js';
import { bindPriceTable } from '../src/modules/customers/price-table.js';
import { recoveryLink } from '../src/lib/router.js';

test('month picker keeps one DOM mount and two handlers during 200 changes', () => {
  const nodes=Object.fromEntries(['[data-month]','[data-prev]','[data-next]'].map(key=>[key,{
    listeners:[],addEventListener(name,fn){this.listeners.push(fn);}
  }]));
  let mounts=0,changes=0;
  const container={set innerHTML(value){mounts++;},querySelector(key){return nodes[key];}};
  const picker=mountMonthPicker(container,{value:'2000-06',onChange:()=>changes++});
  for(let i=0;i<100;i++){
    nodes['[data-prev]'].listeners[0]();
    nodes['[data-next]'].listeners[0]();
  }
  assert.equal(mounts,1);
  assert.equal(changes,200);
  assert.equal(picker.get(),'2000-06');
  assert.equal(nodes['[data-prev]'].listeners.length,1);
  assert.equal(nodes['[data-next]'].listeners.length,1);
});

test('price edits change one row, retain dirty count and refresh programmatic edits',()=>{
  const inputs=Array.from({length:100},(_,i)=>{
    const badge={classList:{toggle(){}}};
    const data={original:'10',default:'10',priceFor:String(i)};
    let value='10';
    return {dataset:data,reads:0,get value(){this.reads++;return value;},set value(v){value=v;},
      classList:{toggle(){}},closest(){return {querySelector:()=>badge};},
      addEventListener(name,fn){this.handler=fn;}};
  });
  const container={querySelectorAll(key){return key==='[data-price-for]'?inputs:[];}};
  let dirty=-1;
  const ctl=bindPriceTable(container,n=>dirty=n);
  for(const input of inputs)input.reads=0;
  inputs[3].value='20';inputs[3].handler();
  assert.equal(inputs.reduce((n,i)=>n+i.reads,0),1);assert.equal(dirty,1);
  inputs[4].value='30';inputs[4].handler();assert.equal(dirty,2);
  inputs[3].value='10';inputs[3].handler();assert.equal(dirty,1);
  inputs[4].value='10';ctl.refresh();assert.equal(dirty,0);
});

test('recovery hash parser stays separate from business routes',()=>{
  assert.equal(recoveryLink('#/luong'),null);
  assert.deepEqual(recoveryLink('#type=recovery&access_token=test&refresh_token=fixture'),{access_token:'test',refresh_token:'fixture'});
  assert.deepEqual(recoveryLink('#error_code=expired'),{});
});
