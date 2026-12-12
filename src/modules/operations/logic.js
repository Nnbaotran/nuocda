export function quantity(value){
 const s=String(value??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d{1,3})?$/.test(s))throw Error('Nhập số lượng (tối đa 3 chữ số thập phân)');
 const n=Number(s);if(!Number.isFinite(n)||n>100000000)throw Error('Số lượng quá lớn');return n;
}
export function productionStats(produced,waste){
 const p=quantity(produced),w=quantity(waste);if(w>p)throw Error('Hao hụt không được lớn hơn sản lượng');
 return {produced:p,waste:w,usable:Math.round((p-w)*1000)/1000,rate:p?100*w/p:0};
}
export const TRIP_LABELS={planned:'Chờ giao',on_route:'Đang giao',delivered:'Đã giao',cancelled:'Đã hủy'};
