// A5 portrait. Day/product/price groups come from the same authoritative period snapshot.
import {jpegPagesToPDF} from '../payroll/salary-pdf.js';
import {formatDateStr,todayVN} from '../../lib/dates.js';
import {formatVND,formatSignedVND,formatQty,groupThousands} from '../../lib/format.js';
export const A5_WIDTH=148*72/25.4,A5_HEIGHT=210*72/25.4;
export const MAX_COLUMNS=5;
function money(v){const n=Number(v);if(v==null||!Number.isSafeInteger(n))throw Error('Số tiền không hợp lệ');return n;}
function units(v){const n=Number(v),h=Math.round(n*100);if(v==null||!Number.isFinite(n)||n<0||!Number.isSafeInteger(h)||Math.abs(h-n*100)>0.001)throw Error('Số lượng không hợp lệ');return h;}
const marker=i=>i<20?String.fromCodePoint(0x2460+i):'['+(i+1)+']';
const key=r=>JSON.stringify([r.product_id??null,String(r.product_name??''),String(r.unit??'')]);
export function reminderData(snapshot){
 const {ledger,range,products,daily,orderCount,salesTotal}=snapshot??{};
 if(!ledger||!range||!Array.isArray(products)||!Array.isArray(daily))throw Error('Chưa có dữ liệu chi tiết. Bấm làm mới trước khi xuất PDF.');
 const columns=products.map(r=>({key:key(r),name:String(r.product_name??''),unit:String(r.unit??''),qty:units(r.quantity),total:money(r.total),prices:new Map(),sum:0,amount:0}));
 const byKey=new Map(columns.map(c=>[c.key,c])),days=new Map();
 if(byKey.size!==columns.length)throw Error('Sản phẩm bị trùng');
 for(const r of daily){
  const c=byKey.get(key(r)),day=String(r.sale_day??''),q=units(r.quantity),amount=money(r.total),price=money(r.unit_price);
  if(!c||!/^\d{4}-\d{2}-\d{2}$/.test(day)||(range.from&&day<range.from)||(range.to&&day>range.to)||amount<0||price<0)throw Error('Chi tiết bán hàng không hợp lệ');
  if(!days.has(day))days.set(day,new Map());const row=days.get(day);if(!row.has(c.key))row.set(c.key,new Map());const byPrice=row.get(c.key);byPrice.set(price,(byPrice.get(price)??0)+q);
  c.sum+=q;c.amount+=amount;const p=c.prices.get(price)??{qty:0,total:0};p.qty+=q;p.total+=amount;c.prices.set(price,p);
 }
 const opening=money(ledger.opening),increase=money(ledger.increase),decrease=money(ledger.decrease),closing=money(ledger.closing),sales=money(salesTotal),orders=money(orderCount);
 if(opening+increase-decrease!==closing||columns.reduce((a,c)=>a+c.total,0)!==sales||columns.some(c=>c.sum!==c.qty||c.amount!==c.total)||orders<0||sales<0||increase<0||decrease<0)throw Error('Số liệu chưa khớp. Bấm làm mới trước khi xuất PDF.');
 for(const c of columns){
  const sorted=[...c.prices.keys()].sort((a,b)=>a-b);
  c.markers=new Map(sorted.map((price,i)=>[price,sorted.length>1?marker(i):'']));
 }
 const lines=columns.flatMap(c=>Array.from(c.markers,([price,mark])=>{const p=c.prices.get(price);return {name:c.name,unit:c.unit,price,mark,qty:p.qty,total:p.total,rounded:((BigInt(p.qty)*BigInt(price)+50n)/100n)!==BigInt(p.total)};}));
 const adjustments=[['Nợ đầu kỳ',opening],['Chênh lệch phát sinh nợ so với tiền hàng',increase-sales],['Phát sinh giảm nợ',-decrease]].filter(x=>x[1]!==0);
 return {columns,days:[...days].sort(([a],[b])=>a.localeCompare(b)),lines,range,closing,sales,adjustments};
}
// Keep price and quantity together, with exactly one space before the marker.
export function dailyCellParts(col,row){
 const values=row.get(col.key);if(!values)return ['-'];
 return [...col.markers].filter(([price])=>values.has(price)).map(([price,mark])=>formatQty(values.get(price)/100)+(mark?' '+mark:''));
}
function loadLogo(){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Không tải được logo. Vui lòng thử lại.'));img.src='/assets/logo-debt.svg';});}
export async function downloadDebtReminderPDF(customer,snapshot){
 const d=reminderData(snapshot),logo=await loadLogo(),width=1184,height=1680,pages=[];
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const c=canvas.getContext('2d');if(!c)throw Error('Thiết bị không hỗ trợ PDF');
 const ink='#111111',muted='#444444',L=60,R=1124,W=1064;
 const text=(s,x,y,size=30,bold=false,align='left',max=W,color=ink)=>{c.font=(bold?'bold ':'')+size+'px Arial,sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(String(s),x,y,max);};
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 const rule=y=>rect(L,y,W,1,'#b0b0b0');
 const period=(formatDateStr(d.range.from)||'Từ đầu')+' – '+(formatDateStr(d.range.to)||'Tất cả');
 let y=0;
 function begin(){rect(0,0,width,height,'#ffffff');c.drawImage(logo,1018,42,106,106);text('HÃNG ĐÁ LỆ XUÂN',L,88,36,true,'left',930);text('PHIẾU BÁO TIỀN NỢ',L,142,42,true,'left',930);rule(177);text('Khách hàng: '+customer.name,L,229,34,true);text('Kỳ: '+period,L,274,28,false,'left',W,muted);y=309;}
 async function flush(){const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));if(!blob)throw Error('Không tạo được PDF');pages.push(new Uint8Array(await blob.arrayBuffer()));}
 async function need(h){if(y+h>1590){await flush();begin();}}
 const groups=[];for(let i=0;i<d.columns.length;i+=MAX_COLUMNS)groups.push(d.columns.slice(i,i+MAX_COLUMNS));
 const qty=q=>formatQty(q/100);
 function tableHead(cols){const dw=242,cw=(W-dw)/cols.length;rule(y);text('Ngày',L+12,y+38,29,true,'left',dw-24);cols.forEach((col,i)=>{const x=L+dw+(i+1)*cw-12;const label=d.columns.filter(k=>k.name===col.name).length>1?col.name+' ('+col.unit+')':col.name;text(label,x,y+38,28,true,'right',cw-24);});y+=58;rule(y);}
 function wrapCell(parts,max){
  c.font='28px Arial,sans-serif';const lines=[];let line='';
  for(const part of parts){
   const next=line?line+' + '+part:part;
   if(line&&c.measureText(next).width>max){lines.push(line);line='+ '+part;}else line=next;
  }
  if(line)lines.push(line);return lines;
 }
 function tableRow(label,cols,cells,total=false){
  const dw=242,cw=(W-dw)/cols.length;
  if(total)rule(y);
  text(label,L+12,y+33,28,total,'left',dw-24);
  cells.forEach((lines,i)=>lines.forEach((v,j)=>text(v,L+dw+(i+1)*cw-12,y+33+j*34,28,total,'right',cw-24)));
  y+=48+34*(Math.max(1,...cells.map(v=>v.length))-1);rule(y);
 }
 async function dailyRow(day,cols,row){
  const cw=(W-242)/cols.length;
  const cells=cols.map(col=>wrapCell(dailyCellParts(col,row),cw-24));
  const n=Math.max(...cells.map(v=>v.length)),height=48+34*(n-1);
  // Keep normal rows together; unusually many price groups can continue on another page.
  if(y+height+48>1590&&y>367){await flush();begin();tableHead(cols);}
  let offset=0;
  while(offset<n){
   const capacity=1+Math.floor((1590-y-48)/34);
   if(capacity<1){await flush();begin();tableHead(cols);continue;}
   const take=Math.min(capacity,n-offset);
   tableRow(formatDateStr(day),cols,cells.map(v=>v.slice(offset,offset+take)));
   offset+=take;
   if(offset<n){await flush();begin();tableHead(cols);}
  }
 }
 try{
  begin();
  if(!groups.length){text('Không có sản phẩm bán trong kỳ.',L,y+34,28);y+=65;}
  for(let gi=0;gi<groups.length;gi++){
   const cols=groups[gi];if(gi){await flush();begin();}
   tableHead(cols);
   for(const [day,row] of d.days){
    await dailyRow(day,cols,row);
   }
   if(y+48>1590){await flush();begin();tableHead(cols);}
   tableRow('Tổng',cols,cols.map(col=>[qty(col.qty)]),true);
  }
  y+=32;
  for(const line of d.lines){
   await need(78);text(line.name+(line.mark?' '+line.mark:''),L,y+34,30,false,'left',350);text(qty(line.qty)+' × '+groupThousands(line.price)+' = '+formatVND(line.total),R,y+34,30,false,'right',690);y+=48;
   if(line.rounded){text('(Thành tiền làm tròn theo từng dòng đơn)',L,y+22,22,false,'left',W,muted);y+=30;}
  }
  for(const [label,value] of d.adjustments){await need(48);text(label,L,y+31,25,false,'left',660);text(formatSignedVND(value),R,y+31,28,false,'right',380);y+=48;}
  await need(100);y+=10;rule(y);text(d.closing<0?'Khách trả dư':'Tổng nợ',L,y+64,38,true,'left',510);text(formatVND(Math.abs(d.closing)),R,y+64,40,true,'right',500);await flush();
 }finally{canvas.width=canvas.height=0;}
 const blob=jpegPagesToPDF(pages,width,height,{pageWidth:A5_WIDTH,pageHeight:A5_HEIGHT}),url=URL.createObjectURL(blob),a=document.createElement('a');
 const name=String(customer.name??'Khach').normalize('NFC').replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,64);
 a.href=url;a.download='Phieu_bao_tien_no_'+name+'_'+(d.range.to??todayVN())+'_A5.pdf';
 try{document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
