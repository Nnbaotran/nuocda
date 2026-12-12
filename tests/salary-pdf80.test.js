import test from 'node:test';
import assert from 'node:assert/strict';
import {jpegPagesToPDF,downloadPersonSalaryPDF,downloadSalaryPDF} from '../src/modules/payroll/salary-pdf.js';
test('PDF page width is physically 80 mm and legacy A4 default is unchanged',async()=>{
 const jpeg=new Uint8Array([255,216,255,217]);
 const p=await jpegPagesToPDF([jpeg],640,1280,{pageWidth:80*72/25.4,pageHeight:160*72/25.4}).text();
 const m=p.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);assert.ok(m);assert.ok(Math.abs(Number(m[1])*25.4/72-80)<1e-8);
 assert.match(await jpegPagesToPDF([jpeg],1240,1754).text(),/\/MediaBox \[0 0 595\.28 841\.89\]/);
});
test('personal receipt excludes other employee, handles corrections and voids; total remains A4',async()=>{
 const old={document:globalThis.document,create:URL.createObjectURL,revoke:URL.revokeObjectURL,timeout:globalThis.setTimeout};
 let blob,words=[],name;
 const canvas={getContext:()=>({fillRect(){},fillText(s){words.push(String(s));}}),toBlob(fn){fn(new Blob([new Uint8Array([255,216,255,217])]));}};
 const a={click(){name=this.download;},remove(){}};
 globalThis.document={createElement:k=>k==='canvas'?canvas:a,body:{append(){}}};URL.createObjectURL=b=>{blob=b;return 'blob:fixture'};URL.revokeObjectURL=()=>{};globalThis.setTimeout=()=>0;
 try{
 const payout={employee_id:'a',paid_amount:8000000,net_pay:8000000,carry_out:0,snapshot:{employee_name:'Fixture A',salary_type:'monthly',salary_amount:10000000,period_start:'2026-11-11',period_end:'2026-12-10',work_units:30,base_pay:10000000,bonus:0,penalty:0,advance_amount:2000000,carry_in:0,net_pay:8000000,payout_rounding:'nearest1000_v1'},salary_corrections:[]};
 const batch={id:'fixture-batch',paid_on:'2026-12-12',period_end:'2026-12-10',salary_payouts:[payout,{...payout,employee_id:'b',snapshot:{...payout.snapshot,employee_name:'PRIVATE B'}}]};
 for(const b of [batch,{...batch,voided_at:'2026-12-12',salary_payouts:[{...payout,salary_corrections:[{old_units:0,new_units:1,delta_amount:333000,exact_delta_amount:333333}]},batch.salary_payouts[1]]}]){
 words=[];await downloadPersonSalaryPDF(b,'a');const m=(await blob.text()).match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);assert.ok(Math.abs(Number(m[1])*25.4/72-80)<1e-8);assert.ok(name.includes('80mm'));assert.ok(!words.some(x=>x.includes('PRIVATE B')));
 }
 await downloadSalaryPDF(batch);assert.match(await blob.text(),/\/MediaBox \[0 0 595\.28 841\.89\]/);
 }finally{globalThis.document=old.document;URL.createObjectURL=old.create;URL.revokeObjectURL=old.revoke;globalThis.setTimeout=old.timeout;}
});
