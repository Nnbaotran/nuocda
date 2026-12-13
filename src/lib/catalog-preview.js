// Read-only catalog labels, not business/financial snapshots. Never cache prices, notes or customer data.
const DB='lexuan-catalog-v7',STORE='preview',TTL=86400000,MAX=300;
let generation=0;
export function catalogLabels(rows){
 return Array.isArray(rows)?rows.slice(0,MAX).filter(r=>r&&typeof r.name==='string'&&typeof r.unit==='string').map(r=>({name:r.name.slice(0,160),unit:r.unit.slice(0,40)})):[];
}
function open(){
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB)return reject(Error('No IndexedDB'));
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};
  let blocked=false;req.onsuccess=()=>{if(blocked)req.result.close();else resolve(req.result);};req.onerror=()=>reject(req.error);req.onblocked=()=>{blocked=true;reject(Error('Blocked'));};
 });
}
async function tx(mode,action){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const t=db.transaction(STORE,mode),r=action(t.objectStore(STORE));
  t.oncomplete=()=>resolve(r?.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
 });}finally{db.close();}
}
export async function readCatalogPreview(owner){
 const g=generation;
 if(!owner)return null;
 try{const row=await tx('readonly',s=>s.get('catalog'));if(g!==generation||row?.owner!==owner||!Number.isFinite(row.at)||Date.now()<row.at||Date.now()-row.at>=TTL)return null;return catalogLabels(row.rows);}
 catch{return null;}
}
export async function writeCatalogPreview(owner,rows){
 if(!owner)return;const g=generation,value={owner,at:Date.now(),rows:catalogLabels(rows)};
 try{await tx('readwrite',s=>g===generation?s.put(value,'catalog'):null);}catch{}
}
export async function clearCatalogPreview(){
 generation++;
 try{await tx('readwrite',s=>s.clear());}catch{}
}
