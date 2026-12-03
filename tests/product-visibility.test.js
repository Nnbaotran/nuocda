import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPriceRows,diffPrices} from '../src/modules/customers/logic.js';
test('visibility defaults to true, keeps customer price, isolates customer',()=>{
 const p=[{id:'a',name:'A',price:10,is_active:true},{id:'b',name:'B',price:20,is_active:true}];
 const a=buildPriceRows(p,[{product_id:'a',price:15,visible_in_pos:false}]);
 assert.equal(a[0].visible_in_pos,false);assert.equal(a[0].price,15);
 assert.equal(a[1].visible_in_pos,true);
 assert.equal(buildPriceRows(p,[])[0].visible_in_pos,true);
 assert.deepEqual(diffPrices(a,{a:'16'}).changes[0],{product_id:'a',price:16});
});
