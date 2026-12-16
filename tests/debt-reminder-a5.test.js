import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reminderData,downloadDebtReminderPDF,A5_WIDTH,A5_HEIGHT,ROWS_PER_PAGE} from '../src/modules/customers/debt-pdf.js';
const fixture=(n=3,closing=4000)=>({range:{from:'2026-12-01',to:'2026-12-16'},products:Array.from({length:n},(_,i)=>({product_name:'Đá '+i,unit:'bao',quantity:2,total:1000})),orderCount:7,salesTotal:n*1000,ledger:{opening:closing-3000,increase:5000,decrease:2000,closing,rows:[]}});
test('A5 debt reminder uses whole product snapshot, distinguishes sales and closing balance',()=>{
 const d=reminderData(fixture());assert.equal(d.sales,3000);assert.equal(d.closing,4000);assert.equal(d.rows.length,3);assert.equal(d.orders,7);
 assert.throws(()=>reminderData({...fixture(),salesTotal:1}));assert.throws(()=>reminderData({...fixture(),ledger:{...fixture().ledger,closing:1}}));
});
test('A5 PDF: exact portrait size, logo upper right, two signatures on final page, no row truncation',async()=>{
 const prev={document:globalThis.document,Image:globalThis.Image,create:URL.createObjectURL,revoke:URL.revokeObjectURL,timeout:globalThis.setTimeout};
 const words=[],images=[];let blob,name;
 const canvas={getContext:()=>({fillRect(){},fillText(s,x,y){words.push({s:String(s),x,y});},drawImage(img,x,y,w,h){images.push({src:img.src,x,y,w,h});}}),toBlob(fn){fn(new Blob([new Uint8Array([255,216,255,217])]));}};
 globalThis.Image=class{set src(v){this.path=v;this.onload();}get src(){return this.path;}};
 const a={click(){name=this.download;},remove(){}};globalThis.document={createElement:k=>k==='canvas'?canvas:a,body:{append(){}}};URL.createObjectURL=b=>{blob=b;return 'blob:fixture'};URL.revokeObjectURL=()=>{};globalThis.setTimeout=()=>0;
 try{
 await downloadDebtReminderPDF({name:'Khách thử'},fixture(ROWS_PER_PAGE+1));
 const raw=await blob.text(),m=raw.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);assert.ok(m);assert.ok(Math.abs(Number(m[1])-A5_WIDTH)<1e-8);assert.ok(Math.abs(Number(m[2])-A5_HEIGHT)<1e-8);assert.match(raw,/\/Count 2 /);assert.match(name,/_A5\.pdf$/);
 assert.equal(images.length,2);assert.ok(images.every(i=>i.src==='/assets/logo-v5.svg'&&i.x>1000&&i.y<100));
 assert.equal(words.filter(w=>w.s==='Đại diện Hãng đá Lệ Xuân').length,1);assert.equal(words.filter(w=>w.s==='Đại diện khách hàng').length,1);
 assert.ok(words.some(w=>w.s==='Đá '+ROWS_PER_PAGE));assert.ok(words.some(w=>w.s==='CÒN NỢ CUỐI KỲ'));
 words.length=0;await downloadDebtReminderPDF({name:'Khách thử'},fixture(ROWS_PER_PAGE,-1000));assert.ok(words.some(w=>w.s==='KHÁCH TRẢ DƯ CUỐI KỲ'));assert.ok(words.every(w=>w.y<1680));
 }finally{globalThis.document=prev.document;globalThis.Image=prev.Image;URL.createObjectURL=prev.create;URL.revokeObjectURL=prev.revoke;globalThis.setTimeout=prev.timeout;}
});
test('only one PDF button remains, inside product statistics',async()=>{
 const src=await readFile(new URL('../src/modules/customers/debt-tab.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/data-debt-pdf|Tải PDF đối chiếu công nợ/);assert.match(src,/Thống kê sản phẩm trong kỳ[^\n]*data-reminder-pdf>Xuất PDF/);assert.match(src,/downloadDebtReminderPDF\(customer,s\)/);
});
