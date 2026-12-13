// Bounded in-memory incremental snapshots; every read revalidated. Never persisted.
const MAX_ROWS=1000,MAX_CHARS=262144,TTL=300000;
const snapshots=new Map(),epochs=new Map();let generation=0;
const epoch=key=>epochs.get(key)??0;
export function invalidateDelta(key){epochs.set(key,epoch(key)+1);const old=snapshots.get(key);if(old)old.previewValid=false;}
export function clearDelta(){generation++;snapshots.clear();epochs.clear();}
function prior(key,owner,now=Date.now()){
 const old=snapshots.get(key);
 if(!owner||!old||old.owner!==owner||now<old.at||now-old.at>=TTL){snapshots.delete(key);return null;}
 return old;
}
export function deltaPreview(key,owner){const old=prior(key,owner);return old?.previewValid?old.rows.slice(0,40).map(r=>({name:r.name,unit:r.unit})):null;}
export function mergeDelta(old,response){
 if(!response||!Array.isArray(response.ids)||!Array.isArray(response.changed))throw Error('Dữ liệu đồng bộ không hợp lệ');
 const ids=response.ids;if(new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'))throw Error('Danh sách mã không hợp lệ');
 const wanted=new Set(ids),rows=new Map((old??[]).map(r=>[r.id,r])),changed=new Set();
 for(const x of response.changed){
  if(!x?.row||typeof x.row.id!=='string'||!wanted.has(x.row.id)||changed.has(x.row.id)||typeof x.version!=='string'||!/^([a-f0-9]{64})$/.test(x.version))throw Error('Phiên bản dữ liệu không hợp lệ');
  changed.add(x.row.id);rows.set(x.row.id,{...x.row,_v8:x.version});
 }
 return ids.map(id=>{const row=rows.get(id);if(!row)throw Error('Thiếu dữ liệu đồng bộ');return row;});
}
export async function syncDelta(key,owner,getOwner,request){
 const g=generation,e=epoch(key),old=prior(key,owner);
 const known=Object.fromEntries((old?.rows??[]).map(r=>[r.id,r._v8]));
 const response=await request(known);
 if(g!==generation||e!==epoch(key)||(owner&&getOwner()!==owner))throw Error('Phiên hoặc danh sách đã thay đổi. Tải lại.');
 const rows=mergeDelta(old?.rows,response);
 if(owner&&rows.length<=MAX_ROWS&&JSON.stringify(rows).length<=MAX_CHARS)snapshots.set(key,{owner,at:Date.now(),rows,previewValid:true});
 else snapshots.delete(key);
 return rows.map(({_v8,...row})=>({...row,...(Array.isArray(row.reminder_days)?{reminder_days:[...row.reminder_days]}:{})}));
}
