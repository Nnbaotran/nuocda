import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {bindModalViewport} from '../src/lib/modal-viewport.js';
function fixture(){
 const target=()=>({handlers:new Map(),addEventListener(k,f){this.handlers.set(k,f);},removeEventListener(k,f){if(this.handlers.get(k)===f)this.handlers.delete(k);},fire(k){this.handlers.get(k)?.();}});
 const vv=Object.assign(target(),{width:390,height:844,offsetTop:0,offsetLeft:0});let id=0;const frames=new Map();const host=Object.assign(target(),{visualViewport:vv,requestAnimationFrame(f){frames.set(++id,f);return id;},cancelAnimationFrame(i){frames.delete(i);}});
 return {vv,host,frames,el:{style:{}},flush(){const list=[...frames.values()];frames.clear();list.forEach(f=>f());}};
}
test('modal follows mobile keyboard, panning and rotation; coalesces and removes listeners',()=>{
 const f=fixture(),stop=bindModalViewport(f.el,f.host);
 assert.equal(f.el.style.height,'844px');Object.assign(f.vv,{height:360,offsetTop:120});f.vv.fire('resize');f.vv.fire('scroll');f.host.fire('resize');assert.equal(f.frames.size,1);f.flush();
 assert.equal(f.el.style.height,'360px');assert.equal(f.el.style.top,'120px');assert.equal(f.el.style.bottom,'auto');
 Object.assign(f.vv,{height:844,offsetTop:0,width:390});f.vv.fire('resize');f.flush();assert.equal(f.el.style.height,'844px');assert.equal(f.el.style.top,'0px');
 f.vv.fire('scroll');stop();stop();assert.equal(f.frames.size,0);assert.equal(f.vv.handlers.size,0);assert.equal(f.host.handlers.size,0);
});
test('invalid viewport samples and missing API leave CSS fallback intact',()=>{
 const f=fixture();f.vv.height=0;const stop=bindModalViewport(f.el,f.host);assert.deepEqual(f.el.style,{});f.vv.height=300;f.vv.fire('resize');f.flush();assert.equal(f.el.style.height,'300px');stop();assert.doesNotThrow(()=>bindModalViewport({style:{}},{})());
});
test('date edit and cancellation reason do not automatically open keyboard; modal body scrolls and footer stays visible',async()=>{
 const ui=await readFile(new URL('../src/lib/ui.js',import.meta.url),'utf8'),css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8'),order=await readFile(new URL('../src/modules/orders/detail-view.js',import.meta.url),'utf8');
 assert.match(ui,/unbindViewport=bindModalViewport\(el\)/);assert.match(ui,/unbindViewport\(\);/);assert.match(ui,/autoFocus \? \(\$\('input,select,textarea', el\) \?\? form\) : form/);assert.match(ui,/compact: true, autoFocus: false/);
 assert.match(order,/submitLabel:'Lưu ngày',compact:true,autoFocus:false/);assert.match(order,/await changeOrderDay\(o.id,o.order_date,day\)/);assert.match(order,/await promptReason\(/);
 assert.match(css,/max-height: min\(100%, calc\(100dvh - var\(--app-safe-top\)\)\)/);assert.match(css,/\.modal-panel > \.overflow-y-auto \{ flex: 1 1 auto; min-height: 0/);assert.match(css,/\.modal-panel > footer, \.modal-panel > \.form-error \{ flex-shrink: 0/);
});
