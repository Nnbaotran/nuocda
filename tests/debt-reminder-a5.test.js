import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reminderData,downloadDebtReminderPDF,A5_WIDTH,A5_HEIGHT,MAX_COLUMNS} from '../src/modules/customers/debt-pdf.js';
const fixture=(n=3,closing=n*1000)=>({range:{from:'2026-12-01',to:'2026-12-16'},products:Array.from({length:n},(_,i)=>({product_id:String(i),product_name:'Đá '+i,unit:'bao',quantity:2,total:1000})),daily:Array.from({length:n},(_,i)=>({product_id:String(i),product_name:'Đá '+i,unit:'bao',quantity:2,total:1000,unit_price:500,sale_day:i%2?'2026-12-11':'2026-12-10'})),orderCount:n,salesTotal:n*1000,ledger:{opening:closing-n*1000,increase:n*1000,decrease:0,closing,rows:[]}});
test('daily totals, missing cells, actual prices and debt reconcile',()=>{
 const d=reminderData(fixture());assert.equal(d.sales,3000);assert.equal(d.closing,3000);assert.equal(d.columns.length,3);assert.equal(d.days.length,2);assert.equal(d.days[0][1].has(d.columns[1].key),false);assert.equal(d.lines[0].price,500);
 assert.throws(()=>reminderData({...fixture(),daily:[]}));assert.throws(()=>reminderData({...fixture(),salesTotal:1}));
 const f=fixture(1);f.daily=[{...f.daily[0],quantity:1,unit_price:400,total:400},{...f.daily[0],quantity:1,unit_price:600,total:600}];const x=reminderData(f);assert.equal(x.lines.length,2);assert.equal(x.columns[0].qty,200);assert.equal(x.lines.reduce((a,r)=>a+r.total,0),1000);
 assert.deepEqual(reminderData(fixture(3,2000)).adjustments,[['Nợ đầu kỳ',-1000]]);
});
test('A5 exact portrait, dynamic product columns, no signatures/footer, transparent-logo asset',async()=>{
 const prev={document:globalThis.document,Image:globalThis.Image,create:URL.createObjectURL,revoke:URL.revokeObjectURL,timeout:globalThis.setTimeout};
 const words=[],images=[],fills=[];let blob,name;
 const canvas={getContext:()=>({fillRect(x,y,w,h){fills.push({color:this.fillStyle,w,h});},fillText(s,x,y){words.push({s:String(s),x,y,align:this.textAlign,color:this.fillStyle});},drawImage(img,x,y){images.push({src:img.src,x,y});}}),toBlob(fn){fn(new Blob([new Uint8Array([255,216,255,217])]));}};
 globalThis.Image=class{set src(v){this.path=v;this.onload();}get src(){return this.path;}};
 const a={click(){name=this.download;},remove(){}};globalThis.document={createElement:k=>k==='canvas'?canvas:a,body:{append(){}}};URL.createObjectURL=b=>{blob=b;return 'blob:fixture'};URL.revokeObjectURL=()=>{};globalThis.setTimeout=()=>0;
 try{await downloadDebtReminderPDF({name:'Khách thử'},fixture(MAX_COLUMNS+1));const raw=await blob.text(),m=raw.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);assert.ok(m);assert.ok(Math.abs(Number(m[1])-A5_WIDTH)<1e-8);assert.ok(Math.abs(Number(m[2])-A5_HEIGHT)<1e-8);assert.match(raw,/\/Count 2 /);assert.match(name,/_A5\.pdf$/);
 assert.ok(images.every(i=>i.src==='/assets/logo-debt.svg'&&i.x>1000&&i.y<100));assert.ok(words.some(w=>w.s==='Đá '+MAX_COLUMNS));assert.ok(words.some(w=>w.s==='-'));assert.ok(words.some(w=>w.s==='Tổng nợ'));assert.ok(words.every(w=>w.y<1680));assert.ok(!words.some(w=>/Đại diện|Ngày xuất|Phiếu đối chiếu/.test(w.s)));
 assert.ok(words.some(w=>w.s==='Đá 0'&&w.x===60&&w.align==='left'));assert.ok(words.some(w=>w.s==='2 × 500 = 1.000 ₫'&&w.x===1124&&w.align==='right'));assert.ok(!words.some(w=>w.s.startsWith('Đá 0 :')));assert.ok(fills.every(f=>f.color==='#ffffff'||(f.color==='#b0b0b0'&&f.h===1)));assert.ok(words.every(w=>['#111111','#444444'].includes(w.color)));words.length=0;await downloadDebtReminderPDF({name:'Khách thử'},fixture(1,-1000));assert.ok(words.some(w=>w.s==='Khách trả dư'));
 }finally{globalThis.document=prev.document;globalThis.Image=prev.Image;URL.createObjectURL=prev.create;URL.revokeObjectURL=prev.revoke;globalThis.setTimeout=prev.timeout;}
});
test('single export button and no FIFO explanatory text',async()=>{const s=await readFile(new URL('../src/modules/customers/debt-tab.js',import.meta.url),'utf8');assert.doesNotMatch(s,/data-debt-pdf|Ước tính theo quy ước trả nợ cũ trước/);assert.match(s,/Thống kê sản phẩm trong kỳ[^\n]*data-reminder-pdf>Xuất PDF/);assert.match(s,/daily:data.daily/);assert.match(s,/downloadDebtReminderPDF\(customer,s\)/);});
