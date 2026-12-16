import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPos} from '../src/modules/orders/pos.js';

// Exercise the real controller with the small subset of DOM used by POS.
// Template evaluation is real, so a missing function in any step fails here.
function fixture(mode='create'){
 const map=new Map(), saved=[];
 const node=()=>({textContent:'',disabled:false,dataset:{},classList:{toggle(){}},querySelector(s){return map.get(s)??null;}});
 const root={isConnected:true,contains:()=>true,closest:()=>null,querySelector:s=>map.get(s)??null,querySelectorAll:s=>s==='[data-tile]'?[map.get('tile')]:s==='[data-pay]'?['full','debt','partial'].map(k=>map.get(k)):[],set innerHTML(v){
  map.clear();this.markup=v;
  for(const k of ['[data-cart-count]','[data-cart-total]','[data-clear]','[data-badge]','[data-price-text]','[data-unit-text]','[data-paid-display]','[data-remain]','[data-act="partial-ok"]'])map.set(k,node());
  const tile=node();tile.dataset.tile='ice';map.set('tile',tile);
  for(const k of ['full','debt','partial']){const b=node();b.dataset.pay=k;map.set(k,b);}
 }};
 mountPos(root,{customer:{name:'QA'},rows:[{product_id:'ice',name:'Đá',unit:'bao',price:100000,is_active:true}],mode,initial:mode==='edit'?{items:[{product_id:'ice',quantity:1,unit_price:100000}],paid:20000}:{},onSave:async p=>{saved.push(p);return {id:'o',code:'QA',total:100000,paid:p.paid};}});
 const click=async dataset=>root.onclick({target:{closest:()=>({dataset,disabled:false})}});
 return {root,map,saved,click};
}
test('POS actual render and click path: partial payment, keypad, quick amount, confirm and save',async()=>{
 const prev={navigator:globalThis.navigator,window:globalThis.window,document:globalThis.document,crypto:globalThis.crypto};
 const descriptors=Object.fromEntries(Object.keys(prev).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  for(const [k,v] of Object.entries({navigator:{vibrate(){}},window:{scrollTo(){}},document:{},crypto:{randomUUID:()=> 'qa-id'}}))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
  const f=fixture();await f.click({tile:'ice'});await f.click({pay:'partial'});
  assert.match(f.root.markup,/Khách trả bao nhiêu/);assert.match(f.root.markup,/data-pkey="000"/);
  assert.equal(f.map.get('[data-act="partial-ok"]').disabled,true);
  for(const k of ['3','0','000'])await f.click({pkey:k});
  assert.equal(f.map.get('[data-remain]').textContent,'Ghi nợ: 70.000 ₫');
  assert.equal(f.map.get('[data-act="partial-ok"]').disabled,false);
  await f.click({amount:'50000'});assert.equal(f.map.get('[data-remain]').textContent,'Ghi nợ: 50.000 ₫');
  await f.click({act:'partial-ok'});assert.match(f.root.markup,/50.000 ₫/);assert.match(f.root.markup,/Trả một phần/);
  await f.click({act:'save'});assert.equal(f.saved.length,1);assert.equal(f.saved[0].paid,50000);
  for(const [pay,expected] of [['full',100000],['debt',0]]){const x=fixture();await x.click({tile:'ice'});await x.click({pay});await x.click({act:'save'});assert.equal(x.saved[0].paid,expected);}
  const edit=fixture('edit');await edit.click({pay:'partial'});assert.equal(edit.map.get('[data-paid-display]').textContent,'20.000 ₫');
 }finally{for(const k of Object.keys(prev)){if(descriptors[k])Object.defineProperty(globalThis,k,descriptors[k]);else delete globalThis[k];}}
});
