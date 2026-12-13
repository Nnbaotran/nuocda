// Short navigation-only reuse; a forced read bypasses settled cache, never duplicates pending reads.
export function createReminderRead({ttl=15000,now=()=>Date.now()}={}){
 let generation=0,pending=null,settled=null;
 function invalidate(){generation++;pending=null;settled=null;}
 function read(key,load,{force=false,isCurrent=()=>true}={}){
  if(!key)return Promise.resolve([]);
  if(pending?.key===key)return pending.promise;
  const time=now();
  if(!force&&settled?.key===key&&time>=settled.at&&time-settled.at<ttl&&isCurrent())return Promise.resolve(settled.rows);
  const version=generation,request={key};
  request.promise=Promise.resolve().then(load).then(rows=>{
   if(version!==generation||!isCurrent())return [];
   if(pending===request&&Array.isArray(rows)&&rows.length<=1000)settled={key,at:now(),rows};
   return rows;
  }).finally(()=>{if(pending===request)pending=null;});
  pending=request;return request.promise;
 }
 function remaining(key){const time=now();return settled?.key===key&&time>=settled.at?Math.max(0,ttl-(time-settled.at)):0;}
 return {read,invalidate,remaining};
}
