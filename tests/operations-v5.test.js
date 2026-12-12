import assert from 'node:assert/strict';
import {test} from 'node:test';
import {productionStats,quantity} from '../src/modules/operations/logic.js';
test('production quantity and waste retain precision',()=>{assert.equal(productionStats('10,5','0.125').usable,10.375);assert.equal(productionStats('0','0').rate,0);assert.equal(quantity('1,25'),1.25);});
test('invalid production inputs are rejected',()=>{for(const args of [['1','2'],['1.0001','0'],['-1','0'],['','0']])assert.throws(()=>productionStats(...args));});
