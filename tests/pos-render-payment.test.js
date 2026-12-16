import test from 'node:test';
import assert from 'node:assert/strict';
import {mountPos} from '../src/modules/orders/pos.js';

// Exercise the real controller with the small subset of DOM used by POS.
// Template evaluation is real, so a missing function in any step fails here.
function fixture(mode='create',external=false){
 const map=new Map(), saved=[];let moved=null;
 const isAction=s=>['[data-cart-count]','[data-cart-total]','[data-act="partial-ok"]'].includes(s);
 const actionNodes=new Set();
 const node=()=>({textContent:'',disabled:false,dataset:{},classList:{toggle(){}},querySelector(s){return map.get(s)??null;}});
 const root={isConnected:true,contains:b=>!external||!actionNodes.has(b),closest:()=>null,querySelector:s=>external&&moved&&isAction(s)?null:map.get(s)??null,querySelectorAll:s=>s==='[data-tile]'?[map.get('tile')]:s==='[data-pay]'&&!(external&&moved)?['full','debt','partial'].map(k=>map.get(k)):[],set innerHTML(v){
  map.clear();actionNodes.clear();moved=null;this.markup=v;
  for(const k of ['[data-cart-count]','[data-cart-total]','[data-clear]','[data-badge]','[data-price-text]','[data-unit-text]','[data-paid-display]','[data-remain]','[data-act="partial-ok"]'])map.set(k,node());
  const tile=node();tile.dataset.tile='ice';map.set('tile',tile);
  for(const k of ['full','debt','partial']){const b=node();b.dataset.pay=k;map.set(k,b);actionNodes.add(b);}
  if(v.includes('data-pos-actions'))map.set('[data-pos-actions]',node());
 }};
 const host={contains:b=>actionNodes.has(b),replaceChildren(...children){moved=children[0]??null;},querySelector:s=>moved&&isAction(s)?map.get(s)??null:null,querySelectorAll:s=>moved&&s==='[data-pay]'?['full','debt','partial'].map(k=>map.get(k)):[]};
 mountPos(root,{customer:{name:'QA'},rows:[{product_id:'ice',name:'Đá',unit:'bao',price:100000,is_active:true}],mode,fixedBar:!external,actionHost:external?host:null,initial:mode==='edit'?{items:[{product_id:'ice',quantity:1,unit_price:100000}],paid:20000}:{},onSave:async p=>{saved.push(p);return {id:'o',code:'QA',total:100000,paid:p.paid};}});
 const click=async dataset=>{const action=external&&(dataset.pay||['partial-ok','save','back-pay'].includes(dataset.act));const b={dataset,disabled:false};if(action)actionNodes.add(b);return (action?host:root).onclick({target:{closest:()=>b}});};
 return {root,map,saved,click,host,hasFooter:()=>!!moved};
}
test('POS actual render and click path: partial payment, keypad, quick amount, confirm and save',async()=>{
 const prev={navigator:globalThis.navigator,window:globalThis.window,document:globalThis.document,crypto:globalThis.crypto};
 const descriptors=Object.fromEntries(Object.keys(prev).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  for(const [k,v] of Object.entries({navigator:{vibrate(){}},window:{scrollTo(){}},document:{},crypto:{randomUUID:()=> 'qa-id'}}))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
  const f=fixture();await f.click({tile:'ice'});await f.click({pay:'partial'});
  assert.match(f.root.markup,/Khách trả bao nhiêu/);assert.ok(!f.root.markup.includes('pos-edit-partial'));assert.match(f.root.markup,/data-pkey="000"/);
  assert.equal(f.map.get('[data-act="partial-ok"]').disabled,true);
  for(const k of ['3','0','000'])await f.click({pkey:k});
  assert.equal(f.map.get('[data-remain]').textContent,'Ghi nợ: 70.000 ₫');
  assert.equal(f.map.get('[data-act="partial-ok"]').disabled,false);
  await f.click({amount:'50000'});assert.equal(f.map.get('[data-remain]').textContent,'Ghi nợ: 50.000 ₫');
  await f.click({act:'partial-ok'});assert.match(f.root.markup,/50.000 ₫/);assert.match(f.root.markup,/Trả một phần/);
  await f.click({act:'save'});assert.equal(f.saved.length,1);assert.equal(f.saved[0].paid,50000);
  for(const [pay,expected] of [['full',100000],['debt',0]]){const x=fixture();await x.click({tile:'ice'});await x.click({pay});assert.match(x.root.markup,/pos-confirm/);assert.match(x.root.markup,pay==='debt'?/Lưu ghi nợ/:/Khách trả đủ/);await x.click({act:'save'});assert.equal(x.saved[0].paid,expected);}
  const edit=fixture('edit');await edit.click({pay:'partial'});assert.equal(edit.map.get('[data-paid-display]').textContent,'20.000 ₫');
  for(const [pay,expected] of [['full',100000],['debt',0],['partial',20000]]){
   const e=fixture('edit',true);assert.ok(e.hasFooter());await e.click({pay});assert.ok(e.hasFooter());
   assert.match(e.root.markup,pay==='partial'?/pos-edit-partial/:/pos-confirm/);
   if(pay==='partial'){assert.equal(e.map.get('[data-paid-display]').textContent,'20.000 ₫');await e.click({act:'partial-ok'});assert.ok(e.hasFooter());}
   assert.match(e.root.markup,/Lưu thay đổi/);await e.click({act:'save'});assert.equal(e.saved.length,1);assert.equal(e.saved[0].paid,expected);
  }
 }finally{for(const k of Object.keys(prev)){if(descriptors[k])Object.defineProperty(globalThis,k,descriptors[k]);else delete globalThis[k];}}
});
