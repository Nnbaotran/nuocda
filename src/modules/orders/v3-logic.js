// FIFO estimate: payments are not allocated to individual orders in the original ledger.
export function ageDebt(entries,asOf){
 const buckets=[0,0,0,0,0];let paid=0,total=0;const charges=[];
 for(const e of entries){
  const inc=Number(e.increase),dec=Number(e.decrease);
  if(!Number.isSafeInteger(inc)||!Number.isSafeInteger(dec)||inc<0||dec<0)throw Error('Số liệu tuổi nợ không hợp lệ');
  if(!e.date){if(inc||dec)throw Error('Có khoản công nợ chưa có ngày');continue;}
  if(e.date>asOf)continue;
  total+=inc-dec;paid+=dec;if(inc)charges.push({date:e.date,amount:inc});
 }
 charges.sort((a,b)=>a.date.localeCompare(b.date));
 for(const c of charges){const used=Math.min(paid,c.amount);paid-=used;const remaining=c.amount-used;if(!remaining)continue;
  const days=Math.floor((Date.parse(asOf)-Date.parse(c.date))/86400000);
  if(!Number.isFinite(days)||days<0)throw Error('Ngày công nợ không hợp lệ');
  const i=days<=7?0:days<=15?1:days<=30?2:days<=60?3:4;buckets[i]+=remaining;
 }
 if(buckets.reduce((a,b)=>a+b,0)!==Math.max(total,0))throw Error('Tuổi nợ không khớp số dư');
 return {buckets,total:Math.max(total,0),credit:Math.max(-total,0)};
}
export function copyOrderItems(items,rows){
 const map=new Map(rows.filter(r=>r.is_active).map(r=>[r.product_id,r]));
 return items.map(i=>{const r=map.get(i.product_id);if(!r)throw Error('Có sản phẩm đã ẩn hoặc ngừng bán. Không thể nhân bản toàn bộ đơn.');return {product_id:i.product_id,quantity:Number(i.quantity),unit_price:Number(r.price)};});
}
export function validateDraftItems(items,rows){
 const map=new Map(rows.filter(r=>r.is_active).map(r=>[r.product_id,r]));
 if(items.some(i=>!map.has(i.product_id)))throw Error('Đơn nháp có sản phẩm đã ẩn hoặc ngừng bán. Hãy bỏ nháp hoặc bật lại sản phẩm.');
 return items;
}
